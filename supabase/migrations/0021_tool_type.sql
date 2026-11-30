-- 电创导航 · 成员社区
-- 0021_tool_type.sql
-- 依据：S69「工具」类（type=tool）+ 单文件 HTML 附件（docs/contracts/maintenance.md）
--
-- 变更：
--   * posts_type_check 增 'tool'；
--   * _content_details_valid 增 tool 分支（与 other 同口径：body ≤4000 纯文本 / tags / cover / resource_urls ≤10 https）；
--   * attachments 白名单增 .html ↔ text/html（只收 .html，不收 .htm）；
--   * attachments 增 html 专用大小上限 2 MiB（结构允许，用条件约束落库）；
--   * reserve_upload 白名单同步增 text/html（第四道闸，函数体其余逐字不变）。
--
-- 回滚（down）：重建 posts_type_check 去掉 'tool'、删 html 三个约束、按 0020 重放 _content_details_valid 与 0019 重放 reserve_upload。
-- 应用（dev，prod==dev）：supabase db query --remote=dlveuxllnuydzlpmzcqn --yes -f supabase/migrations/0021_tool_type.sql

-- ---------------------------------------------------------------------------
-- 1) 帖子类型
-- ---------------------------------------------------------------------------
alter table public.posts drop constraint if exists posts_type_check;

alter table public.posts
  add constraint posts_type_check
  check (type in ('board', 'driver', 'route', 'site', 'model', 'other', 'tool'));

-- ---------------------------------------------------------------------------
-- 2) 附件白名单（扩展名 / MIME / 配对），html 只收 .html
-- ---------------------------------------------------------------------------
alter table public.attachments drop constraint if exists attachments_object_key_format;
alter table public.attachments drop constraint if exists attachments_mime_type_check;
alter table public.attachments drop constraint if exists attachments_ext_matches_mime;
alter table public.attachments drop constraint if exists attachments_size_range;
alter table public.attachments drop constraint if exists attachments_html_size;

alter table public.attachments
  add constraint attachments_object_key_format
  check (object_key ~ '^u/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|pdf|zip|stl|step|stp|iges|igs|3mf|amf|obj|fcstd|scad|gcode|7z|html)$');

alter table public.attachments
  add constraint attachments_mime_type_check
  check (mime_type in (
    'image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/zip',
    'model/stl', 'application/step', 'model/iges', 'model/3mf', 'application/x-amf',
    'model/obj', 'application/x-freecad', 'text/plain', 'application/x-7z-compressed',
    'text/html'
  ));

alter table public.attachments
  add constraint attachments_ext_matches_mime
  check (
    (object_key ~ '\.(jpg|jpeg)$' and mime_type = 'image/jpeg')
    or (object_key ~ '\.png$' and mime_type = 'image/png')
    or (object_key ~ '\.webp$' and mime_type = 'image/webp')
    or (object_key ~ '\.pdf$' and mime_type = 'application/pdf')
    or (object_key ~ '\.zip$' and mime_type = 'application/zip')
    or (object_key ~ '\.stl$' and mime_type = 'model/stl')
    or (object_key ~ '\.(step|stp)$' and mime_type = 'application/step')
    or (object_key ~ '\.(iges|igs)$' and mime_type = 'model/iges')
    or (object_key ~ '\.3mf$' and mime_type = 'model/3mf')
    or (object_key ~ '\.amf$' and mime_type = 'application/x-amf')
    or (object_key ~ '\.obj$' and mime_type = 'model/obj')
    or (object_key ~ '\.fcstd$' and mime_type = 'application/x-freecad')
    or (object_key ~ '\.(scad|gcode)$' and mime_type = 'text/plain')
    or (object_key ~ '\.7z$' and mime_type = 'application/x-7z-compressed')
    or (object_key ~ '\.html$' and mime_type = 'text/html')
  );

alter table public.attachments
  add constraint attachments_size_range
  check (size_bytes between 1 and 104857600);

-- 工具 HTML 单文件 2 MiB（Edge policy 同值兜底；这里落库，避免绕过 Edge 写库超限）
alter table public.attachments
  add constraint attachments_html_size
  check (mime_type <> 'text/html' or size_bytes <= 2097152);

-- ---------------------------------------------------------------------------
-- 3) details 校验：tool 走 other 同款最简分支
-- ---------------------------------------------------------------------------
create or replace function public._content_details_valid(
  p_type text,
  p_details jsonb
)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_allowed text[];
  v_key text;
  v_text text;
begin
  if p_details is null or jsonb_typeof(p_details) <> 'object'
     or pg_column_size(p_details) > 8192 then
    return false;
  end if;

  if p_type = 'board' then
    v_allowed := array[
      'function_desc','main_chip','board_size','design_notes','repo_url',
      'tags','cover_attachment_id'
    ];
  elsif p_type = 'driver' then
    v_allowed := array[
      'platform','features','language','build_note','repo_url','tags',
      'cover_attachment_id'
    ];
  elsif p_type = 'route' then
    v_allowed := array[
      'body','difficulty','stages','weeks','prereq','resource_urls','tags',
      'cover_attachment_id'
    ];
  elsif p_type = 'model' or p_type = 'other' or p_type = 'tool' then
    v_allowed := array[
      'body','tags','resource_urls','cover_attachment_id'
    ];
  elsif p_type = 'site' then
    v_allowed := array[
      'site_name','site_url','why','tags','cover_attachment_id'
    ];
  else
    return false;
  end if;

  for v_key in select key from jsonb_object_keys(p_details) as t(key)
  loop
    if not (v_key = any(v_allowed)) then
      return false;
    end if;
  end loop;

  if p_details ? 'cover_attachment_id'
     and jsonb_typeof(p_details -> 'cover_attachment_id') <> 'null' then
    if jsonb_typeof(p_details -> 'cover_attachment_id') <> 'string'
       or not public._content_uuid_text_ok(p_details ->> 'cover_attachment_id') then
      return false;
    end if;
  end if;

  if p_details ? 'tags' and not public._content_tags_ok(p_details -> 'tags') then
    return false;
  end if;

  if p_type = 'board' then
    if not public._content_text_ok(p_details ->> 'function_desc', 1, 300) then
      return false;
    end if;
    if p_details ? 'main_chip' and jsonb_typeof(p_details -> 'main_chip') <> 'null'
       and not public._content_text_ok(p_details ->> 'main_chip', 0, 40) then
      return false;
    end if;
    if p_details ? 'board_size' and jsonb_typeof(p_details -> 'board_size') <> 'null'
       and not public._content_text_ok(p_details ->> 'board_size', 0, 40) then
      return false;
    end if;
    if p_details ? 'design_notes' and jsonb_typeof(p_details -> 'design_notes') <> 'null'
       and not public._content_text_ok(p_details ->> 'design_notes', 0, 300) then
      return false;
    end if;
    if p_details ? 'repo_url' and jsonb_typeof(p_details -> 'repo_url') <> 'null'
       and not public._content_https_ok(p_details ->> 'repo_url') then
      return false;
    end if;
    return true;
  end if;

  if p_type = 'driver' then
    if not public._content_text_ok(p_details ->> 'platform', 1, 40) then
      return false;
    end if;
    if not public._content_string_array_ok(p_details -> 'features', 1, 10, 60) then
      return false;
    end if;
    if p_details ? 'language' and jsonb_typeof(p_details -> 'language') <> 'null'
       and not public._content_text_ok(p_details ->> 'language', 0, 20) then
      return false;
    end if;
    if p_details ? 'build_note' and jsonb_typeof(p_details -> 'build_note') <> 'null'
       and not public._content_text_ok(p_details ->> 'build_note', 0, 300) then
      return false;
    end if;
    if p_details ? 'repo_url' and jsonb_typeof(p_details -> 'repo_url') <> 'null'
       and not public._content_https_ok(p_details ->> 'repo_url') then
      return false;
    end if;
    return true;
  end if;

  if p_type = 'route' then
    if p_details ? 'body' and jsonb_typeof(p_details -> 'body') <> 'null'
       and not public._content_text_ok(p_details ->> 'body', 0, 4000) then
      return false;
    end if;
    if p_details ? 'difficulty' and jsonb_typeof(p_details -> 'difficulty') <> 'null' then
      v_text := p_details ->> 'difficulty';
      if v_text is null or v_text not in ('beginner','intermediate','advanced') then
        return false;
      end if;
    end if;
    if p_details ? 'stages' and jsonb_typeof(p_details -> 'stages') <> 'null' then
      if not public._content_string_array_ok(p_details -> 'stages', 2, 20, 80) then
        return false;
      end if;
    end if;
    if p_details ? 'weeks' and jsonb_typeof(p_details -> 'weeks') <> 'null' then
      if jsonb_typeof(p_details -> 'weeks') <> 'number' then
        return false;
      end if;
      v_text := p_details ->> 'weeks';
      if v_text !~ '^[0-9]+$' or v_text::integer < 1 or v_text::integer > 52 then
        return false;
      end if;
    end if;
    if p_details ? 'prereq' and jsonb_typeof(p_details -> 'prereq') <> 'null'
       and not public._content_text_ok(p_details ->> 'prereq', 0, 200) then
      return false;
    end if;
    if p_details ? 'resource_urls'
       and not public._content_url_array_ok(p_details -> 'resource_urls', 10) then
      return false;
    end if;
    return true;
  end if;

  if p_type = 'model' or p_type = 'other' or p_type = 'tool' then
    if p_details ? 'body' and jsonb_typeof(p_details -> 'body') <> 'null'
       and not public._content_text_ok(p_details ->> 'body', 0, 4000) then
      return false;
    end if;
    if p_details ? 'resource_urls'
       and not public._content_url_array_ok(p_details -> 'resource_urls', 10) then
      return false;
    end if;
    return true;
  end if;

  -- site
  if not public._content_text_ok(p_details ->> 'site_name', 1, 60) then
    return false;
  end if;
  if not public._content_https_ok(p_details ->> 'site_url') then
    return false;
  end if;
  if not public._content_text_ok(p_details ->> 'why', 1, 300) then
    return false;
  end if;
  return true;
end;
$$;

revoke all on function public._content_details_valid(text, jsonb) from public;
revoke all on function public._content_details_valid(text, jsonb) from anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4) reserve_upload 白名单同步（第四道闸；其余逻辑逐字不变）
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
  if p_mime_type = 'text/html' and p_size_bytes > 2097152 then
    raise exception 'FILE_TOO_LARGE';
  end if;

  if p_mime_type is null
     or p_mime_type not in (
       'image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/zip',
       'model/stl', 'application/step', 'model/iges', 'model/3mf', 'application/x-amf',
       'model/obj', 'application/x-freecad', 'text/plain', 'application/x-7z-compressed',
       'text/html'
     ) then
    raise exception 'FILE_TYPE_UNSUPPORTED';
  end if;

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