-- 电创导航 · 成员社区
-- 0034_admin_purge_attachment.sql
-- 依据：docs/contracts/member-community.md §7.9、§9.2、§11.6、§12.2；
--       maintenance G.2 T15（C12 管理员删附件）/ T21（硬删除与附件/OSS 清理）；S140。
--
-- 变更（仅新增 RPC，不改表结构）：
--   * admin_attachment_begin_delete / admin_attachment_finish_delete：
--       管理员删除单个附件（C12）：ready/failed/deleting → deleting → Edge 删 OSS 对象
--       → release_upload 置 deleted（配额按既有语义只扣一次）→ admin_actions(attachment_delete)。
--   * admin_post_purge_begin / admin_post_purge_finish：
--       管理员硬删除帖子（T21）：先把 posts.status 置 deleted、附件置 deleting（进行中上传拒绝），
--       Edge 逐附件删对象并走 attachment finish；全部 deleted 后物理删帖（防误删触发器放行），
--       审计保留 admin_actions(post_delete + 每附件 attachment_delete)。
--   * 所有 RPC security definer + 固定 search_path；EXECUTE 仅 service_role（§B.7 显式 revoke anon/authenticated）。
--   * 不物理删除单个附件的行（保留 deleted 行以便审计定位）；硬删帖时 deleted 附件行随帖级联清除。
--
-- 回滚（down）：
--   drop function if exists public.admin_attachment_begin_delete(uuid, uuid, text, text);
--   drop function if exists public.admin_attachment_finish_delete(uuid, uuid, text, text);
--   drop function if exists public.admin_post_purge_begin(uuid, uuid, text, text);
--   drop function if exists public.admin_post_purge_finish(uuid, uuid, text, text, text);
--   （已产生的 admin_actions / 已置 deleted 的附件行不回填；硬删帖不可恢复，回滚前须确认。）
--
-- 应用（dev）：supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/migrations/0034_admin_purge_attachment.sql
-- 行为断言：supabase/tests/012_admin_purge_checks.sql

begin;

-- ---------------------------------------------------------------------------
-- 附件删除：取得对象键 + 置 deleting
-- ---------------------------------------------------------------------------
create or replace function public.admin_attachment_begin_delete(
  p_actor_id uuid,
  p_attachment_id uuid,
  p_reason text default null,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text;
  v_request_id text;
  v_a public.attachments%rowtype;
  v_from text;
begin
  if p_attachment_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_reason := nullif(btrim(p_reason), '');
  if v_reason is null or char_length(v_reason) > 500 then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_request_id := nullif(btrim(p_request_id), '');
  if v_request_id is not null and char_length(v_request_id) > 64 then
    raise exception 'VALIDATION_FAILED';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('admin_review:global', 0));
  perform public._content_require_admin(p_actor_id);

  select * into v_a
  from public.attachments
  where id = p_attachment_id
  for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if v_a.status = 'deleted' then
    return jsonb_build_object('status', 'deleted', 'changed', false);
  end if;

  if v_a.status in ('reserved', 'uploading', 'verifying') then
    raise exception 'STATE_CONFLICT';
  end if;
  if v_a.status not in ('ready', 'failed', 'deleting') then
    raise exception 'STATE_CONFLICT';
  end if;

  v_from := v_a.status;
  if v_from <> 'deleting' then
    update public.attachments
      set status = 'deleting'
      where id = v_a.id;
  end if;

  return jsonb_build_object(
    'status', 'deleting',
    'changed', v_from <> 'deleting',
    'attachment_id', v_a.id,
    'owner_id', v_a.owner_id,
    'object_key', v_a.object_key,
    'kind', v_a.kind,
    'size_bytes', v_a.size_bytes,
    'quota_settled', v_a.quota_settled,
    'post_id', v_a.post_id,
    'from_status', v_from
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 附件删除：对象已删后结算配额 + 写审计（幂等）
-- ---------------------------------------------------------------------------
create or replace function public.admin_attachment_finish_delete(
  p_actor_id uuid,
  p_attachment_id uuid,
  p_reason text default null,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text;
  v_request_id text;
  v_a public.attachments%rowtype;
  v_result jsonb;
  v_status text;
  v_quota_released boolean;
begin
  if p_attachment_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_reason := nullif(btrim(p_reason), '');
  if v_reason is null or char_length(v_reason) > 500 then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_request_id := nullif(btrim(p_request_id), '');
  if v_request_id is not null and char_length(v_request_id) > 64 then
    raise exception 'VALIDATION_FAILED';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('admin_review:global', 0));
  perform public._content_require_admin(p_actor_id);

  -- 不先锁附件：release_upload 的顺序是 profiles → attachments，避免与用户释放路径死锁。
  select * into v_a
  from public.attachments
  where id = p_attachment_id;
  if not found then
    return jsonb_build_object('status', 'deleted', 'changed', false);
  end if;

  if v_a.status = 'deleted' then
    if v_a.kind = 'avatar' then
      update public.profiles
        set avatar_attachment_id = null
        where id = v_a.owner_id and avatar_attachment_id = v_a.id;
    end if;
    return jsonb_build_object('status', 'deleted', 'changed', false);
  end if;

  if v_a.status <> 'deleting' then
    raise exception 'STATE_CONFLICT';
  end if;

  v_quota_released := v_a.quota_settled;
  v_result := public.release_upload(v_a.id, v_a.owner_id, 'deleted');
  v_status := v_result #>> '{attachment,status}';
  if v_status is distinct from 'deleted' then
    raise exception 'INTERNAL';
  end if;

  if v_a.kind = 'avatar' then
    update public.profiles
      set avatar_attachment_id = null
      where id = v_a.owner_id and avatar_attachment_id = v_a.id;
  end if;

  insert into public.admin_actions (
    actor_user_id, action, target_type, target_id, reason, request_id, metadata
  ) values (
    p_actor_id, 'attachment_delete', 'attachment', v_a.id, v_reason, v_request_id,
    jsonb_build_object(
      'kind', v_a.kind,
      'size_bytes', v_a.size_bytes,
      'post_id', v_a.post_id,
      'from_status', 'deleting',
      'to_status', 'deleted',
      'quota_released', v_quota_released
    )
  );

  return jsonb_build_object(
    'status', 'deleted',
    'changed', true,
    'attachment_id', v_a.id,
    'quota_released', v_quota_released
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 帖子硬删除：置 deleted + 附件 deleting（进行中上传拒绝）
-- ---------------------------------------------------------------------------
create or replace function public.admin_post_purge_begin(
  p_actor_id uuid,
  p_post_id uuid,
  p_reason text default null,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text;
  v_request_id text;
  v_post public.posts%rowtype;
  v_from text;
  v_inflight integer;
  v_pending integer;
begin
  if p_post_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_reason := nullif(btrim(p_reason), '');
  if v_reason is null or char_length(v_reason) > 500 then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_request_id := nullif(btrim(p_request_id), '');
  if v_request_id is not null and char_length(v_request_id) > 64 then
    raise exception 'VALIDATION_FAILED';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('admin_review:global', 0));
  perform public._content_require_admin(p_actor_id);

  select * into v_post
  from public.posts
  where id = p_post_id
  for update;
  if not found then
    return jsonb_build_object(
      'status', 'deleted', 'changed', false,
      'post_id', p_post_id, 'attachments_pending', 0, 'from_status', null
    );
  end if;

  select count(*) into v_inflight
  from public.attachments
  where post_id = p_post_id
    and status in ('reserved', 'uploading', 'verifying');
  if v_inflight > 0 then
    raise exception 'STATE_CONFLICT';
  end if;

  v_from := v_post.status;
  update public.posts
    set status = 'deleted',
        is_featured = false
    where id = p_post_id;

  update public.attachments
    set status = 'deleting'
    where post_id = p_post_id
      and status in ('ready', 'failed');

  select count(*) into v_pending
  from public.attachments
  where post_id = p_post_id
    and status <> 'deleted';

  return jsonb_build_object(
    'status', 'deleted',
    'changed', v_from <> 'deleted',
    'post_id', p_post_id,
    'from_status', v_from,
    'attachments_pending', v_pending
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 帖子硬删除：全部附件 deleted 后物理删帖 + 写审计
-- ---------------------------------------------------------------------------
create or replace function public.admin_post_purge_finish(
  p_actor_id uuid,
  p_post_id uuid,
  p_reason text default null,
  p_request_id text default null,
  p_from_status text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text;
  v_request_id text;
  v_from text;
  v_post public.posts%rowtype;
  v_remaining integer;
  v_total integer;
begin
  if p_post_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_reason := nullif(btrim(p_reason), '');
  if v_reason is null or char_length(v_reason) > 500 then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_request_id := nullif(btrim(p_request_id), '');
  if v_request_id is not null and char_length(v_request_id) > 64 then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_from := nullif(btrim(p_from_status), '');
  if v_from is not null and char_length(v_from) > 20 then
    raise exception 'VALIDATION_FAILED';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('admin_review:global', 0));
  perform public._content_require_admin(p_actor_id);

  select * into v_post
  from public.posts
  where id = p_post_id
  for update;
  if not found then
    return jsonb_build_object('status', 'deleted', 'changed', false, 'attachments_removed', 0);
  end if;

  if v_post.status <> 'deleted' then
    raise exception 'STATE_CONFLICT';
  end if;

  select count(*) into v_remaining
  from public.attachments
  where post_id = p_post_id
    and status <> 'deleted';
  if v_remaining > 0 then
    raise exception 'STATE_CONFLICT';
  end if;

  select count(*) into v_total
  from public.attachments
  where post_id = p_post_id;

  delete from public.posts where id = p_post_id;

  insert into public.admin_actions (
    actor_user_id, action, target_type, target_id, reason, request_id, metadata
  ) values (
    p_actor_id, 'post_delete', 'post', p_post_id, v_reason, v_request_id,
    jsonb_build_object(
      'hard_delete', true,
      'from_status', coalesce(v_from, v_post.status),
      'to_status', 'deleted',
      'attachments_removed', v_total
    )
  );

  return jsonb_build_object(
    'status', 'deleted',
    'changed', true,
    'attachments_removed', v_total
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- EXECUTE：仅 service_role（§B.7；显式 revoke anon/authenticated）
-- ---------------------------------------------------------------------------
revoke all on function public.admin_attachment_begin_delete(uuid, uuid, text, text) from public;
revoke all on function public.admin_attachment_begin_delete(uuid, uuid, text, text) from anon, authenticated;
grant execute on function public.admin_attachment_begin_delete(uuid, uuid, text, text) to service_role;

revoke all on function public.admin_attachment_finish_delete(uuid, uuid, text, text) from public;
revoke all on function public.admin_attachment_finish_delete(uuid, uuid, text, text) from anon, authenticated;
grant execute on function public.admin_attachment_finish_delete(uuid, uuid, text, text) to service_role;

revoke all on function public.admin_post_purge_begin(uuid, uuid, text, text) from public;
revoke all on function public.admin_post_purge_begin(uuid, uuid, text, text) from anon, authenticated;
grant execute on function public.admin_post_purge_begin(uuid, uuid, text, text) to service_role;

revoke all on function public.admin_post_purge_finish(uuid, uuid, text, text, text) from public;
revoke all on function public.admin_post_purge_finish(uuid, uuid, text, text, text) from anon, authenticated;
grant execute on function public.admin_post_purge_finish(uuid, uuid, text, text, text) to service_role;

comment on function public.admin_attachment_begin_delete(uuid, uuid, text, text)
is 'C12 管理员删附件：置 deleting 并返回对象键；ready/failed/deleting 可进入，进行中上传 409。';
comment on function public.admin_attachment_finish_delete(uuid, uuid, text, text)
is 'C12 管理员删附件：对象删除后经 release_upload 结算（配额只扣一次）并写 attachment_delete 审计；幂等。';
comment on function public.admin_post_purge_begin(uuid, uuid, text, text)
is 'T21 硬删帖：置 posts.deleted + 附件 deleting；有 reserved/uploading/verifying 时 409。';
comment on function public.admin_post_purge_finish(uuid, uuid, text, text, text)
is 'T21 硬删帖：确认全部附件 deleted 后物理删帖并写 post_delete 审计；附件删除审计由 finish_delete 逐条写。';

notify pgrst, 'reload schema';

commit;