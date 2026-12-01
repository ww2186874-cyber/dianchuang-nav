-- 0026_admin_console.sql
-- 依据：S83「管理台重构」——账号审批历史 / 内容管理 / 看板计数。
--
-- 变更：
--   1. posts.status 允许 'deleted'（管理员软删除：行与审计保留，附件/OSS 不动）。
--   2. admin_content_delete：管理员软删除单帖（写 admin_actions post_delete）。
--   3. admin_content_bulk_hide：管理员批量隐藏帖子（逐条写 post_hide 审计）。
--   4. admin_dashboard_counts：待审批 / 已隐藏 / 精选 / 内容总数（published+hidden）。
--
-- 边界（记入维护台账）：
--   * 删除为软删除，不删附件行、不删 OSS 对象；硬删除与附件清理另立项。
--   * 作者仍可在 RLS posts_select_own 下读到自己的 deleted 行；前端成员列表已过滤。
--
-- 回滚（down）：
--   drop function public.admin_dashboard_counts(uuid);
--   drop function public.admin_content_bulk_hide(uuid, uuid[], text, text);
--   drop function public.admin_content_delete(uuid, uuid, text, text);
--   alter table public.posts drop constraint posts_status_check;
--   alter table public.posts add constraint posts_status_check
--     check (status in ('draft', 'published', 'hidden'));
--   说明：回滚前必须先把 status='deleted' 的行恢复为 'hidden'，否则加回约束会失败。
--
-- 应用（dev，prod==dev）：supabase db query --remote=dlveuxllnuydzlpmzcqn --yes -f supabase/migrations/0026_admin_console.sql

alter table public.posts drop constraint if exists posts_status_check;

alter table public.posts
  add constraint posts_status_check
  check (status in ('draft', 'published', 'hidden', 'deleted'));

-- ---------------------------------------------------------------------------
-- 管理员软删除单帖
-- ---------------------------------------------------------------------------
create or replace function public.admin_content_delete(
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

  perform pg_advisory_xact_lock(
    hashtextextended('admin_review:global', 0)
  );
  perform public._content_require_admin(p_actor_id);

  select * into v_post
  from public.posts
  where id = p_post_id
  for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if v_post.status = 'deleted' then
    return jsonb_build_object('status', 'deleted', 'changed', false);
  end if;

  update public.posts
    set status = 'deleted',
        is_featured = false
  where id = p_post_id;

  insert into public.admin_actions (
    actor_user_id, action, target_type, target_id, reason, request_id, metadata
  ) values (
    p_actor_id, 'post_delete', 'post', p_post_id, v_reason, v_request_id,
    jsonb_build_object(
      'from_status', v_post.status,
      'to_status', 'deleted',
      'from_featured', v_post.is_featured,
      'to_featured', false
    )
  );

  return jsonb_build_object('status', 'deleted', 'changed', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- 管理员批量隐藏（最多 50 条；逐条审计）
-- ---------------------------------------------------------------------------
create or replace function public.admin_content_bulk_hide(
  p_actor_id uuid,
  p_post_ids uuid[],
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
  v_ids uuid[];
  v_id uuid;
  v_post public.posts%rowtype;
  v_hidden integer := 0;
  v_skipped integer := 0;
begin
  if p_post_ids is null or array_length(p_post_ids, 1) is null
     or array_length(p_post_ids, 1) < 1
     or array_length(p_post_ids, 1) > 50 then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_ids := array(select distinct unnest(p_post_ids));
  if array_length(v_ids, 1) is null or array_length(v_ids, 1) > 50 then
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

  perform pg_advisory_xact_lock(
    hashtextextended('admin_review:global', 0)
  );
  perform public._content_require_admin(p_actor_id);

  foreach v_id in array v_ids loop
    select * into v_post
    from public.posts
    where id = v_id
    for update;
    if not found then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    if v_post.status <> 'published' then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    update public.posts
      set status = 'hidden',
          is_featured = false
    where id = v_id;
    v_hidden := v_hidden + 1;

    insert into public.admin_actions (
      actor_user_id, action, target_type, target_id, reason, request_id, metadata
    ) values (
      p_actor_id, 'post_hide', 'post', v_id, v_reason, v_request_id,
      jsonb_build_object(
        'from_status', v_post.status,
        'to_status', 'hidden',
        'from_featured', v_post.is_featured,
        'to_featured', false,
        'batch', true
      )
    );
  end loop;

  return jsonb_build_object('hidden', v_hidden, 'skipped', v_skipped);
end;
$$;

-- ---------------------------------------------------------------------------
-- 管理台看板计数
-- ---------------------------------------------------------------------------
create or replace function public.admin_dashboard_counts(p_actor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pending integer;
  v_hidden integer;
  v_featured integer;
  v_total integer;
begin
  perform public._content_require_admin(p_actor_id);

  select count(*) into v_pending
  from public.profiles
  where status = 'pending';

  select count(*) into v_hidden
  from public.posts
  where status = 'hidden';

  select count(*) into v_featured
  from public.posts
  where status = 'published' and is_featured;

  select count(*) into v_total
  from public.posts
  where status in ('published', 'hidden');

  return jsonb_build_object(
    'pending', v_pending,
    'hidden', v_hidden,
    'featured', v_featured,
    'total', v_total
  );
end;
$$;

revoke all on function public.admin_content_delete(uuid, uuid, text, text) from public;
revoke all on function public.admin_content_delete(uuid, uuid, text, text) from anon, authenticated;
grant execute on function public.admin_content_delete(uuid, uuid, text, text) to service_role;

revoke all on function public.admin_content_bulk_hide(uuid, uuid[], text, text) from public;
revoke all on function public.admin_content_bulk_hide(uuid, uuid[], text, text) from anon, authenticated;
grant execute on function public.admin_content_bulk_hide(uuid, uuid[], text, text) to service_role;

revoke all on function public.admin_dashboard_counts(uuid) from public;
revoke all on function public.admin_dashboard_counts(uuid) from anon, authenticated;
grant execute on function public.admin_dashboard_counts(uuid) to service_role;