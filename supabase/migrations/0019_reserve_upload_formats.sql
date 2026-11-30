-- 电创导航 · 成员社区
-- 0019_reserve_upload_formats.sql
-- 依据：S62 附件多格式扩容（配合 0018）——reserve_upload 曾是第三道白名单（DB 内硬编码），
-- 必须同步，否则 upload-init 对新格式/更大文件返回 FILE_TYPE_UNSUPPORTED / FILE_TOO_LARGE。
--
-- 变更（只动白名单与大小上限，事务与配额逻辑逐字不变）：
--   * p_size_bytes 上限 52_428_800 → 104_857_600（100 MiB）；
--   * p_mime_type 白名单 5 档 → 14 档（与 0018 的 attachments_mime_type_check、
--     _shared/attachment_policy.ts UPLOAD_MIME_TYPES 三层一致）。
--
-- 回滚（down）：重新执行 supabase/migrations/0012_quota_functions.sql 中 reserve_upload 段。
-- 应用（dev）：supabase db query --remote=dlveuxllnuydzlpmzcqn --yes -f supabase/migrations/0019_reserve_upload_formats.sql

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
  if p_size_bytes > 104857600 then
    raise exception 'FILE_TOO_LARGE';
  end if;
  if p_kind = 'avatar' and p_size_bytes > 2097152 then
    raise exception 'FILE_TOO_LARGE';
  end if;

  if p_mime_type is null
     or p_mime_type not in (
       'image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/zip',
       'model/stl', 'application/step', 'model/iges', 'model/3mf', 'application/x-amf',
       'model/obj', 'application/x-freecad', 'text/plain', 'application/x-7z-compressed'
     ) then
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