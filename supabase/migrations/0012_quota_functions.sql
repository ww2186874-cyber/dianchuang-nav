-- 电创导航 · 成员社区
-- 0012_quota_functions.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §5.2、§7.12、§9.3、§11.2、§11.5、§11.6
--
-- 配额预留 / 结算 / 释放的 security definer 函数 + get_my_quota()。
--   * EXECUTE 矩阵（§7.12）：
--       get_my_quota()                    -> authenticated, service_role
--       reserve/commit/release_upload()   -> service_role only
--   * 三个配额函数只由 Edge Function 用 service role 调用；客户端不能直接改配额或预留。
--   * 所有函数 revoke PUBLIC 后再显式 grant；search_path 固定为 public, pg_temp。
--   * 业务异常用固定消息标记（VALIDATION_FAILED / FORBIDDEN / NOT_FOUND / STATE_CONFLICT /
--     QUOTA_EXCEEDED / FILE_TOO_LARGE / FILE_TYPE_UNSUPPORTED / INTERNAL）。
--     Edge Function 必须把它们映射为 §13 错误码，禁止把数据库原始消息/表名回传客户端。
--   * 本文件不提供任何管理员种子或提权函数。
--
-- 契约签名（v1.1.2 §7.12.1）：
--   get_my_quota() returns table (used bigint, reserved bigint, "limit" bigint)
--   reserve_upload(uuid, uuid, text, text, text, text, bigint, text) returns jsonb
--     -> { attachment: <attachments row>, quota: {used, reserved, limit} }
--   commit_upload(uuid, uuid) returns jsonb
--     -> { attachment: <attachments row>, quota: {...}, replaced_avatar_ids: [uuid] }
--   release_upload(uuid, uuid, text default 'failed') returns jsonb
--     -> { attachment: <attachments row>, quota: {...} }
--     p_target_status ∈ failed / deleting / deleted
--   * 重签：Edge 读取同一 attachment_id 行（status='uploading' 且未超时）重新生成 PostPolicy，
--     不得再次调用 reserve_upload，避免重复预留。

-- ---------------------------------------------------------------------------
-- 本人配额查询（auth.uid() 为空时返回空结果，由调用方映射 UNAUTHENTICATED）
-- ---------------------------------------------------------------------------
create or replace function public.get_my_quota()
returns table (used bigint, reserved bigint, "limit" bigint)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return;
  end if;

  return query
    select p.quota_bytes_used,
           p.quota_reserved_bytes,
           524288000::bigint
    from public.profiles p
    where p.id = v_uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- 预留：upload-init 的服务端事务（§11.2 第 1 步）
--   先 insert reservation，再锁 profiles 行，校验 used + reserved + size <= 500MiB，
--   然后 reserved += size、attachments.status = uploading。
--   配额不足直接抛 QUOTA_EXCEEDED，整个事务回滚（不会留下 reservation）。
-- ---------------------------------------------------------------------------
create or replace function public.reserve_upload(
  p_owner_id uuid,
  p_post_id uuid,
  p_kind text,
  p_object_key text,
  p_file_name text,
  p_mime_type text,
  p_size_bytes bigint,
  p_declared_sha256 text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c_quota_limit constant bigint := 524288000;
  v_attachment public.attachments;
  v_used bigint;
  v_reserved bigint;
begin
  if p_owner_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;

  -- 只允许 approved 成员预留
  if not exists (
    select 1
    from public.profiles p
    where p.id = p_owner_id
      and p.status = 'approved'
  ) then
    raise exception 'FORBIDDEN';
  end if;

  if p_kind is null or p_kind not in ('post_file', 'avatar') then
    raise exception 'VALIDATION_FAILED';
  end if;

  if p_size_bytes is null or p_size_bytes < 1 then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_size_bytes > 52428800 then
    raise exception 'FILE_TOO_LARGE';
  end if;
  if p_kind = 'avatar' and p_size_bytes > 2097152 then
    raise exception 'FILE_TOO_LARGE';
  end if;

  if p_mime_type is null
     or p_mime_type not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/zip') then
    raise exception 'FILE_TYPE_UNSUPPORTED';
  end if;

  -- 归属：post_file 必须属于本人，且帖子处于 draft/published；头像不挂帖。
  if p_kind = 'post_file' then
    if p_post_id is null then
      raise exception 'VALIDATION_FAILED';
    end if;
    if not exists (
      select 1
      from public.posts po
      where po.id = p_post_id
        and po.author_id = p_owner_id
        and po.status in ('draft', 'published')
    ) then
      raise exception 'FORBIDDEN';
    end if;
  elsif p_post_id is not null then
    raise exception 'VALIDATION_FAILED';
  end if;

  insert into public.attachments (
    owner_id,
    post_id,
    kind,
    object_key,
    file_name,
    mime_type,
    size_bytes,
    quota_settled,
    status,
    upload_expires_at,
    declared_sha256
  ) values (
    p_owner_id,
    p_post_id,
    p_kind,
    p_object_key,
    p_file_name,
    p_mime_type,
    p_size_bytes,
    false,
    'reserved',
    now() + interval '20 minutes',
    p_declared_sha256
  )
  returning * into v_attachment;

  select p.quota_bytes_used, p.quota_reserved_bytes
    into v_used, v_reserved
  from public.profiles p
  where p.id = p_owner_id
  for update;

  if not found then
    -- 并发注销导致 profiles 行消失；抛错使整个事务回滚，不留下 reservation
    raise exception 'NOT_FOUND';
  end if;

  if v_used + v_reserved + p_size_bytes > c_quota_limit then
    raise exception 'QUOTA_EXCEEDED';
  end if;

  update public.profiles
    set quota_reserved_bytes = quota_reserved_bytes + p_size_bytes
    where id = p_owner_id;

  update public.attachments
    set status = 'uploading'
    where id = v_attachment.id
    returning * into v_attachment;

  return jsonb_build_object(
    'attachment', to_jsonb(v_attachment),
    'quota', jsonb_build_object(
      'used', v_used,
      'reserved', v_reserved + p_size_bytes,
      'limit', c_quota_limit
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 结算：upload-complete 在 HEAD/Range 核验通过后调用（§11.2 第 3 步）
--   * 契约要求 Edge 在 HEAD/Range **之前**先做 `uploading -> verifying` 条件更新取得核验权；
--     本函数以 verifying 为正常输入。为防服务端漏做该步，也允许直接以 uploading 调用，
--     并在本事务内原子取得核验权（兜底）；两种路径都只会有一个事务完成结算。
--   * 先锁 profiles 行，再锁 attachments 行（与 §9.3 头像替换顺序一致）；
--   * 锁 profiles 后要求 status='approved'：disabled/deleting 账号不能完成上传或换头像；
--     清理/释放走 release_upload，不受此限制，保证注销与停用流程仍可收尾；
--   * 已 ready 幂等返回，不重复扣配额；
--   * 原子取得核验权 uploading -> verifying 后才允许结算；
--   * 头像：先把旧 ready 头像置 deleting（保留 quota_settled=true，待对象删除后
--     由 release_upload(..., 'deleted') 扣减），再把新头像置 ready 并写 profiles.avatar_attachment_id；
--   * 结算时 reserved -= size、used += size、quota_settled=true，全程同一事务。
-- 返回值 replaced_avatar_ids 供 Edge 在提交后删除旧 OSS 对象。
-- ---------------------------------------------------------------------------
create or replace function public.commit_upload(
  p_attachment_id uuid,
  p_owner_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c_quota_limit constant bigint := 524288000;
  v_attachment public.attachments;
  v_old_avatar_ids uuid[] := '{}'::uuid[];
  v_owner_status text;
  v_used bigint;
  v_reserved bigint;
begin
  if p_attachment_id is null or p_owner_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;

  select p.status, p.quota_bytes_used, p.quota_reserved_bytes
    into v_owner_status, v_used, v_reserved
  from public.profiles p
  where p.id = p_owner_id
  for update;

  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if v_owner_status <> 'approved' then
    raise exception 'FORBIDDEN';
  end if;

  select *
    into v_attachment
  from public.attachments a
  where a.id = p_attachment_id
    and a.owner_id = p_owner_id
  for update;

  if not found then
    raise exception 'NOT_FOUND';
  end if;

  -- 幂等：已 ready 直接返回，不重复扣减/计入
  if v_attachment.status = 'ready' then
    if not v_attachment.quota_settled then
      raise exception 'INTERNAL';
    end if;
    return jsonb_build_object(
      'attachment', to_jsonb(v_attachment),
      'quota', jsonb_build_object('used', v_used, 'reserved', v_reserved, 'limit', c_quota_limit),
      'replaced_avatar_ids', to_jsonb(v_old_avatar_ids)
    );
  end if;

  if v_attachment.status not in ('uploading', 'verifying') then
    raise exception 'STATE_CONFLICT';
  end if;

  -- 取得唯一核验权
  update public.attachments
    set status = 'verifying'
    where id = v_attachment.id
      and status in ('uploading', 'verifying')
    returning * into v_attachment;

  if not found then
    raise exception 'STATE_CONFLICT';
  end if;

  if v_attachment.quota_settled then
    raise exception 'INTERNAL';
  end if;

  -- 头像替换：旧 ready 头像先置 deleting（quota_settled 保持 true）
  if v_attachment.kind = 'avatar' then
    with replaced as (
      update public.attachments
        set status = 'deleting'
        where owner_id = p_owner_id
          and kind = 'avatar'
          and status = 'ready'
          and id <> v_attachment.id
        returning id
    )
    select coalesce(array_agg(id), '{}'::uuid[])
      into v_old_avatar_ids
    from replaced;
  end if;

  if v_reserved < v_attachment.size_bytes then
    raise exception 'INTERNAL';
  end if;

  -- 结算：reserved -> used；带上限条件，失败则整体回滚
  update public.profiles
    set quota_reserved_bytes = quota_reserved_bytes - v_attachment.size_bytes,
        quota_bytes_used = quota_bytes_used + v_attachment.size_bytes
    where id = p_owner_id
      and quota_reserved_bytes >= v_attachment.size_bytes;

  if not found then
    raise exception 'INTERNAL';
  end if;

  update public.attachments
    set status = 'ready',
        quota_settled = true,
        upload_expires_at = null
    where id = v_attachment.id
      and status = 'verifying'
    returning * into v_attachment;

  if not found then
    raise exception 'STATE_CONFLICT';
  end if;

  if v_attachment.kind = 'avatar' then
    update public.profiles
      set avatar_attachment_id = v_attachment.id
      where id = p_owner_id;
  end if;

  select p.quota_bytes_used, p.quota_reserved_bytes
    into v_used, v_reserved
  from public.profiles p
  where p.id = p_owner_id;

  return jsonb_build_object(
    'attachment', to_jsonb(v_attachment),
    'quota', jsonb_build_object('used', v_used, 'reserved', v_reserved, 'limit', c_quota_limit),
    'replaced_avatar_ids', to_jsonb(v_old_avatar_ids)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 释放：取消/失败/删除闭环中的配额结算（§9.3、§11.6）
--   p_target_status 语义：
--     'failed'   ：reserved/uploading/verifying -> failed，reserved -= size（不碰 used）；
--     'deleting' ：ready -> deleting，保留 quota_settled，暂不扣 used（先删 OSS 对象）；
--     'deleted'  ：deleting -> deleted（quota_settled=true 时 used -= size 且只扣一次）；
--                  failed -> deleted（从不扣 used）；reserved/uploading/verifying -> deleted
--                  （释放预留、不扣 used）；已 deleted 幂等返回。
--   * 禁止从 ready 直接置 deleted（必须先经 deleting，保证对象删除成功后才扣 used）。
--   * 扣减用 `where quota_bytes_used >= size` 守卫；无返回即整体回滚并抛 INTERNAL，
--     由 Edge 写审计，绝不留下“对象已删、配额未扣”的不一致。
-- ---------------------------------------------------------------------------
create or replace function public.release_upload(
  p_attachment_id uuid,
  p_owner_id uuid,
  p_target_status text default 'failed'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c_quota_limit constant bigint := 524288000;
  v_attachment public.attachments;
  v_used bigint;
  v_reserved bigint;
begin
  if p_attachment_id is null or p_owner_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_target_status is null
     or p_target_status not in ('failed', 'deleting', 'deleted') then
    raise exception 'VALIDATION_FAILED';
  end if;

  select p.quota_bytes_used, p.quota_reserved_bytes
    into v_used, v_reserved
  from public.profiles p
  where p.id = p_owner_id
  for update;

  if not found then
    raise exception 'NOT_FOUND';
  end if;

  select *
    into v_attachment
  from public.attachments a
  where a.id = p_attachment_id
    and a.owner_id = p_owner_id
  for update;

  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if v_attachment.status = 'deleted' then
    -- 幂等：已删除，不再改配额
    null;
  elsif p_target_status = 'deleting' then
    -- ready -> deleting：保留 quota_settled=true，等待对象删除后结算
    if v_attachment.status = 'deleting' then
      null;
    elsif v_attachment.status = 'ready' then
      update public.attachments
        set status = 'deleting'
        where id = v_attachment.id
        returning * into v_attachment;
    else
      raise exception 'STATE_CONFLICT';
    end if;
  elsif v_attachment.status in ('reserved', 'uploading', 'verifying') then
    -- 释放预留（从未计入 used，不扣 used）
    if v_attachment.quota_settled then
      raise exception 'INTERNAL';
    end if;

    update public.profiles
      set quota_reserved_bytes = quota_reserved_bytes - v_attachment.size_bytes
      where id = p_owner_id
        and quota_reserved_bytes >= v_attachment.size_bytes;

    if not found then
      raise exception 'INTERNAL';
    end if;

    update public.attachments
      set status = p_target_status,
          upload_expires_at = null
      where id = v_attachment.id
      returning * into v_attachment;
  elsif v_attachment.status = 'failed' then
    -- 从 failed 直接置 deleted（quota_settled=false，不扣 used）
    if p_target_status = 'deleted' then
      update public.attachments
        set status = 'deleted'
        where id = v_attachment.id
        returning * into v_attachment;
    end if;
  elsif v_attachment.status = 'deleting' then
    if p_target_status <> 'deleted' then
      raise exception 'STATE_CONFLICT';
    end if;

    if v_attachment.quota_settled then
      update public.profiles
        set quota_bytes_used = quota_bytes_used - v_attachment.size_bytes
        where id = p_owner_id
          and quota_bytes_used >= v_attachment.size_bytes;

      if not found then
        raise exception 'INTERNAL';
      end if;
    end if;

    update public.attachments
      set status = 'deleted',
          quota_settled = false
      where id = v_attachment.id
      returning * into v_attachment;
  else
    -- ready 必须先经 deleting；其他未列状态一律冲突
    raise exception 'STATE_CONFLICT';
  end if;

  select p.quota_bytes_used, p.quota_reserved_bytes
    into v_used, v_reserved
  from public.profiles p
  where p.id = p_owner_id;

  return jsonb_build_object(
    'attachment', to_jsonb(v_attachment),
    'quota', jsonb_build_object('used', v_used, 'reserved', v_reserved, 'limit', c_quota_limit)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- EXECUTE 授权（§7.12）
-- ---------------------------------------------------------------------------
revoke all on function public.get_my_quota() from public;
revoke all on function public.get_my_quota() from anon, authenticated;
grant execute on function public.get_my_quota() to authenticated, service_role;

revoke all on function public.reserve_upload(uuid, uuid, text, text, text, text, bigint, text) from public;
revoke all on function public.reserve_upload(uuid, uuid, text, text, text, text, bigint, text) from anon, authenticated;
grant execute on function public.reserve_upload(uuid, uuid, text, text, text, text, bigint, text) to service_role;

revoke all on function public.commit_upload(uuid, uuid) from public;
revoke all on function public.commit_upload(uuid, uuid) from anon, authenticated;
grant execute on function public.commit_upload(uuid, uuid) to service_role;

revoke all on function public.release_upload(uuid, uuid, text) from public;
revoke all on function public.release_upload(uuid, uuid, text) from anon, authenticated;
grant execute on function public.release_upload(uuid, uuid, text) to service_role;

comment on function public.get_my_quota() is '只按 auth.uid() 返回本人 {used,reserved,limit=524288000}；未登录/未建档返回空结果；anon 不授执行。';
comment on function public.reserve_upload(uuid, uuid, text, text, text, text, bigint, text) is '配额预留（service_role only）：insert reservation -> 锁 profiles -> 校验 500MiB -> reserved+=size -> status=uploading。';
comment on function public.commit_upload(uuid, uuid) is '上传结算（service_role only）：锁 profiles 后要求 owner approved；取得核验权、头像替换、reserved->used、quota_settled=true；已 ready 幂等。';
comment on function public.release_upload(uuid, uuid, text) is '配额释放（service_role only）：failed/deleting/deleted 三态闭环；used 只对 quota_settled=true 扣一次。';
