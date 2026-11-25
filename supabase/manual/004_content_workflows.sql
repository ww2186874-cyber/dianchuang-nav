-- 电创导航 · 成员社区
-- supabase/manual/004_content_workflows.sql
-- 适用：已成功应用 0001 → 0013、尚未应用 0014 的 dev/测试项目。
-- 内容：仅 0014_content_workflows.sql + tests/004_content_workflow_checks.sql；
--       不包含初始安装器、001/002/003 测试、cleanup cron、OSS 或附件上传。
-- 性质：单事务；任一预检/函数/目录检查失败则不会提交。成功后才 NOTIFY + COMMIT。
-- 运行：把本文件整体粘贴到 Supabase SQL Editor 执行（不要分段执行）。
-- 结果：新增内容工作流 RPC 并校验目录；不创建表、不改 RLS/配额、不写业务/审计数据。
-- 说明：这是草案脚本，本轮未在真实实例执行；执行前先确认 0001–0013 已安装。
begin;

-- 预检：0013 已安装；本阶段 0014 RPC 尚不存在，避免重复执行。
do $$
begin
  if to_regprocedure('public.account_apply(uuid,text,text,text,text,text,boolean,boolean)') is null then
    raise exception 'FAIL: 0013 未安装，请先运行 manual/003';
  end if;
  if to_regprocedure('public.admin_review(uuid,uuid,text,text,text)') is null then
    raise exception 'FAIL: 0013 未安装，请先运行 manual/003';
  end if;
  if to_regprocedure('public.post_mutation(uuid,uuid,text)') is not null then
    raise exception 'FAIL: post_mutation 已存在，疑似已应用 0014';
  end if;
  if to_regprocedure('public.post_update_published(uuid,uuid,text,text,jsonb,uuid[])') is not null then
    raise exception 'FAIL: post_update_published 已存在，疑似已应用 0014';
  end if;
  if to_regprocedure('public.comment_create(uuid,uuid,text)') is not null then
    raise exception 'FAIL: comment_create 已存在，疑似已应用 0014';
  end if;
  if to_regprocedure('public.admin_moderate(uuid,text,uuid,text,text,text)') is not null then
    raise exception 'FAIL: admin_moderate 已存在，疑似已应用 0014';
  end if;
end $$;
-- 电创导航 · 成员社区
-- 0014_content_workflows.sql
-- 依据：docs/contracts/member-community.md v1.2.0 §7.7、§7.8、§7.9、§9.2、§10.4、§12.2
--
-- 本阶段只做“无 OSS 的文字与链接内容发布”：
--   * post_mutation(publish/withdraw)
--   * post_update_published
--   * comment_create
--   * admin_moderate(hide/restore/feature/unfeature；post/comment)
-- 不实现 post-delete / attachment / OSS / cleanup；cleanup 顺延 0015。
--
-- 所有事务写均在一个 security definer RPC 内完成：
--   * 固定 search_path = public, pg_temp；
--   * 内部复核 Auth 用户、app_metadata、profiles.status；
--   * post/comment 状态、审计 admin_actions 与业务写同事务；
--   * 使用行锁 / 全局 advisory xact lock 防竞态；
--   * 只授 service_role EXECUTE，客户端不能直接调用。
-- 本文件不改表、RLS、配额或已有 0001–0013 函数。

-- ---------------------------------------------------------------------------
-- 纯内容校验 helpers（仅由下面 RPC 调用；不向客户端授权）
-- ---------------------------------------------------------------------------
create or replace function public._content_text_ok(
  p_text text,
  p_min integer,
  p_max integer
)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
begin
  return p_text is not null
    and char_length(btrim(p_text)) >= p_min
    and char_length(p_text) <= p_max
    and position('<' in p_text) = 0
    and position('>' in p_text) = 0;
end;
$$;

create or replace function public._content_https_ok(p_url text)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
begin
  return p_url is not null
    and char_length(p_url) <= 2048
    and p_url ~ '^https://[^[:space:]]+$'
    and position('<' in p_url) = 0
    and position('>' in p_url) = 0;
end;
$$;

create or replace function public._content_uuid_text_ok(p_value text)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
begin
  return p_value is not null and p_value ~
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
end;
$$;

create or replace function public._content_string_array_ok(
  p_value jsonb,
  p_min_items integer,
  p_max_items integer,
  p_item_max integer
)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_item jsonb;
  v_text text;
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    return false;
  end if;
  if jsonb_typeof(p_value) <> 'array'
     or jsonb_array_length(p_value) < p_min_items
     or jsonb_array_length(p_value) > p_max_items then
    return false;
  end if;
  for v_item in select value from jsonb_array_elements(p_value)
  loop
    if jsonb_typeof(v_item) <> 'string' then
      return false;
    end if;
    v_text := v_item #>> '{}';
    if not public._content_text_ok(v_text, 1, p_item_max) then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

create or replace function public._content_url_array_ok(
  p_value jsonb,
  p_max_items integer
)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_item jsonb;
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    return true;
  end if;
  if jsonb_typeof(p_value) <> 'array'
     or jsonb_array_length(p_value) > p_max_items then
    return false;
  end if;
  for v_item in select value from jsonb_array_elements(p_value)
  loop
    if jsonb_typeof(v_item) <> 'string'
       or not public._content_https_ok(v_item #>> '{}') then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

create or replace function public._content_tags_ok(p_value jsonb)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then
    return true;
  end if;
  return public._content_string_array_ok(p_value, 0, 8, 20);
end;
$$;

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
  v_item jsonb;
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
      'difficulty','stages','weeks','prereq','resource_urls','tags',
      'cover_attachment_id'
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
    v_text := p_details ->> 'difficulty';
    if v_text is null or v_text not in ('beginner','intermediate','advanced') then
      return false;
    end if;
    if not public._content_string_array_ok(p_details -> 'stages', 2, 20, 80) then
      return false;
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

-- 附件关联校验：每个 id 必须属于本帖、本人、post_file、ready。
create or replace function public._content_attachment_ids_valid(
  p_post_id uuid,
  p_owner_id uuid,
  p_ids uuid[]
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_item uuid;
begin
  if coalesce(cardinality(p_ids), 0) = 0 then
    return true;
  end if;
  foreach v_item in array p_ids
  loop
    if not exists (
      select 1
      from public.attachments a
      where a.id = v_item
        and a.post_id = p_post_id
        and a.owner_id = p_owner_id
        and a.kind = 'post_file'
        and a.status = 'ready'
    ) then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

-- 封面必须属于本帖、本人、图片且 ready；无 cover 时返回 true。
create or replace function public._content_cover_ok(
  p_post_id uuid,
  p_owner_id uuid,
  p_details jsonb
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_cover uuid;
begin
  if p_details is null or not (p_details ? 'cover_attachment_id')
     or jsonb_typeof(p_details -> 'cover_attachment_id') = 'null' then
    return true;
  end if;
  v_cover := (p_details ->> 'cover_attachment_id')::uuid;
  return exists (
    select 1
    from public.attachments a
    where a.id = v_cover
      and a.post_id = p_post_id
      and a.owner_id = p_owner_id
      and a.kind = 'post_file'
      and a.status = 'ready'
      and a.mime_type like 'image/%'
  );
end;
$$;

-- driver 必须有 repo_url 或本帖的 ready ZIP；本阶段无 OSS，但仍保留未来兼容。
create or replace function public._content_driver_source_ok(
  p_post_id uuid,
  p_owner_id uuid,
  p_type text,
  p_details jsonb
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if p_type <> 'driver' then
    return true;
  end if;
  if p_details ->> 'repo_url' is not null
     and btrim(p_details ->> 'repo_url') <> '' then
    return true;
  end if;
  return exists (
    select 1
    from public.attachments a
    where a.post_id = p_post_id
      and a.owner_id = p_owner_id
      and a.kind = 'post_file'
      and a.status = 'ready'
      and (a.mime_type = 'application/zip' or a.file_name ilike '%.zip')
  );
end;
$$;

-- DB 内独立复核账号 approved。错误 token 由 Edge dbRpc 映射。
create or replace function public._content_require_actor_approved(p_actor_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
begin
  if p_actor_id is null then
    raise exception 'UNAUTHENTICATED';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_actor_id) then
    raise exception 'UNAUTHENTICATED';
  end if;
  select p.status into v_status
  from public.profiles p
  where p.id = p_actor_id;
  if not found then
    raise exception 'FORBIDDEN';
  end if;
  if v_status = 'pending' then
    raise exception 'ACCOUNT_PENDING';
  elsif v_status = 'rejected' then
    raise exception 'ACCOUNT_REJECTED';
  elsif v_status = 'disabled' then
    raise exception 'ACCOUNT_DISABLED';
  elsif v_status = 'deleting' then
    raise exception 'ACCOUNT_DELETING';
  elsif v_status <> 'approved' then
    raise exception 'FORBIDDEN';
  end if;
end;
$$;

-- 管理员四重校验：Auth 用户存在 + app_metadata.role=admin + profile approved。
create or replace function public._content_require_admin(p_actor_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
  v_status text;
begin
  if p_actor_id is null then
    raise exception 'FORBIDDEN';
  end if;
  select coalesce(u.raw_app_meta_data ->> 'role', '')
    into v_role
  from auth.users u
  where u.id = p_actor_id;
  if not found or v_role <> 'admin' then
    raise exception 'FORBIDDEN';
  end if;
  select p.status into v_status
  from public.profiles p
  where p.id = p_actor_id;
  if not found or v_status <> 'approved' then
    raise exception 'FORBIDDEN';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 发布 / 撤回（无人工预审；无 OSS）
-- ---------------------------------------------------------------------------
create or replace function public.post_mutation(
  p_actor_id uuid,
  p_post_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_post public.posts%rowtype;
  v_published_at timestamptz;
begin
  if p_post_id is null or p_action is null
     or p_action not in ('publish','withdraw') then
    raise exception 'VALIDATION_FAILED';
  end if;

  perform public._content_require_actor_approved(p_actor_id);

  select * into v_post
  from public.posts
  where id = p_post_id
  for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_post.author_id <> p_actor_id then
    raise exception 'FORBIDDEN';
  end if;

  if p_action = 'publish' then
    if v_post.status = 'published' then
      return jsonb_build_object(
        'status', 'published',
        'published_at', v_post.published_at
      );
    end if;
    if v_post.status = 'hidden' then
      raise exception 'STATE_CONFLICT';
    end if;
    if v_post.status <> 'draft' then
      raise exception 'STATE_CONFLICT';
    end if;
    if not public._content_details_valid(v_post.type, v_post.details) then
      raise exception 'VALIDATION_FAILED';
    end if;
    if not public._content_text_ok(v_post.title, 4, 80) then
      raise exception 'VALIDATION_FAILED';
    end if;
    if v_post.summary is not null
       and not public._content_text_ok(v_post.summary, 0, 300) then
      raise exception 'VALIDATION_FAILED';
    end if;
    if not public._content_driver_source_ok(
      v_post.id, p_actor_id, v_post.type, v_post.details
    ) then
      raise exception 'VALIDATION_FAILED';
    end if;
    if not public._content_cover_ok(
      v_post.id, p_actor_id, v_post.details
    ) then
      raise exception 'VALIDATION_FAILED';
    end if;
    if exists (
      select 1 from public.attachments a
      where a.post_id = v_post.id
        and a.status not in ('ready','deleted')
    ) then
      raise exception 'STATE_CONFLICT';
    end if;
    if exists (
      select 1 from public.attachments a
      where a.post_id = v_post.id
        and a.status = 'ready'
        and (a.owner_id <> p_actor_id or a.kind <> 'post_file')
    ) then
      raise exception 'STATE_CONFLICT';
    end if;

    update public.posts
      set status = 'published',
          published_at = coalesce(published_at, now())
    where id = p_post_id
    returning published_at into v_published_at;

    return jsonb_build_object(
      'status', 'published',
      'published_at', v_published_at
    );
  end if;

  -- withdraw
  if v_post.status = 'draft' then
    return jsonb_build_object('status', 'draft');
  end if;
  if v_post.status = 'hidden' then
    raise exception 'STATE_CONFLICT';
  end if;
  if v_post.status <> 'published' then
    raise exception 'STATE_CONFLICT';
  end if;
  update public.posts
    set status = 'draft',
        published_at = null,
        is_featured = false
  where id = p_post_id;
  return jsonb_build_object('status', 'draft');
end;
$$;

-- ---------------------------------------------------------------------------
-- 已发布编辑（仅本人 approved；附件关联不丢）
-- ---------------------------------------------------------------------------
create or replace function public.post_update_published(
  p_actor_id uuid,
  p_post_id uuid,
  p_title text,
  p_summary text,
  p_details jsonb,
  p_attachment_ids uuid[] default '{}'::uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_post public.posts%rowtype;
  v_title text;
  v_summary text;
  v_ids uuid[];
  v_current uuid[];
  v_requested uuid[];
  v_updated_at timestamptz;
begin
  if p_post_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_title := btrim(p_title);
  if not public._content_text_ok(v_title, 4, 80) then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_summary := nullif(btrim(p_summary), '');
  if v_summary is not null
     and not public._content_text_ok(v_summary, 0, 300) then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_details is null or jsonb_typeof(p_details) <> 'object'
     or pg_column_size(p_details) > 8192 then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_ids := coalesce(p_attachment_ids, '{}'::uuid[]);
  if cardinality(v_ids) <> (
    select count(distinct x) from unnest(v_ids) as x
  ) then
    raise exception 'VALIDATION_FAILED';
  end if;

  perform public._content_require_actor_approved(p_actor_id);

  select * into v_post
  from public.posts
  where id = p_post_id
  for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_post.author_id <> p_actor_id then
    raise exception 'FORBIDDEN';
  end if;
  if v_post.status <> 'published' then
    raise exception 'STATE_CONFLICT';
  end if;

  if not public._content_details_valid(v_post.type, p_details) then
    raise exception 'VALIDATION_FAILED';
  end if;

  select coalesce(array_agg(a.id order by a.id), '{}'::uuid[])
    into v_current
  from public.attachments a
  where a.post_id = p_post_id
    and a.status <> 'deleted';

  select coalesce(array_agg(x order by x), '{}'::uuid[])
    into v_requested
  from unnest(v_ids) as x;

  -- 有未删除附件时，任何关联变化都必须拒绝：本阶段无 OSS，不能安全删对象/回退配额。
  if cardinality(v_current) > 0 and v_current <> v_requested then
    raise exception 'STATE_CONFLICT';
  end if;
  if not public._content_attachment_ids_valid(p_post_id, p_actor_id, v_ids) then
    raise exception 'VALIDATION_FAILED';
  end if;
  if not public._content_cover_ok(p_post_id, p_actor_id, p_details) then
    raise exception 'VALIDATION_FAILED';
  end if;
  if not public._content_driver_source_ok(
    p_post_id, p_actor_id, v_post.type, p_details
  ) then
    raise exception 'VALIDATION_FAILED';
  end if;

  if exists (
    select 1 from public.attachments a
    where a.post_id = p_post_id
      and a.status <> 'deleted'
      and a.status <> 'ready'
  ) then
    raise exception 'STATE_CONFLICT';
  end if;

  update public.posts
    set title = v_title,
        summary = v_summary,
        details = p_details
  where id = p_post_id
  returning updated_at into v_updated_at;

  return jsonb_build_object(
    'status', 'published',
    'updated_at', v_updated_at
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 评论创建：目标 published 且作者 approved；直接 published
-- ---------------------------------------------------------------------------
create or replace function public.comment_create(
  p_actor_id uuid,
  p_post_id uuid,
  p_body text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_post public.posts%rowtype;
  v_body text;
  v_author_status text;
  v_comment public.comments%rowtype;
begin
  if p_post_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_body := btrim(p_body);
  if not public._content_text_ok(v_body, 1, 2000) then
    raise exception 'VALIDATION_FAILED';
  end if;

  perform public._content_require_actor_approved(p_actor_id);

  select * into v_post
  from public.posts
  where id = p_post_id
  for share;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_post.status <> 'published' then
    raise exception 'STATE_CONFLICT';
  end if;
  select p.status into v_author_status
  from public.profiles p
  where p.id = v_post.author_id;
  if not found or v_author_status <> 'approved' then
    raise exception 'STATE_CONFLICT';
  end if;

  insert into public.comments (post_id, author_id, body, status)
  values (p_post_id, p_actor_id, v_body, 'published')
  returning * into v_comment;

  return jsonb_build_object(
    'comment', jsonb_build_object(
      'id', v_comment.id,
      'created_at', v_comment.created_at
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 管理员审核内容（本阶段 hide/restore/feature/unfeature；post/comment）
-- ---------------------------------------------------------------------------
create or replace function public.admin_moderate(
  p_actor_id uuid,
  p_target_type text,
  p_target_id uuid,
  p_action text,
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
  v_comment public.comments%rowtype;
  v_new_status text;
  v_new_featured boolean;
  v_action_name text;
  v_from_status text;
  v_from_featured boolean;
  v_changed boolean := false;
begin
  if p_target_type is null or p_target_type not in ('post','comment') then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_target_id is null or p_action is null
     or p_action not in ('hide','restore','feature','unfeature') then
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

  -- 管理动作串行化；目标行随后锁定。
  perform pg_advisory_xact_lock(
    hashtextextended('admin_review:global', 0)
  );
  perform public._content_require_admin(p_actor_id);

  if p_target_type = 'post' then
    select * into v_post
    from public.posts
    where id = p_target_id
    for update;
    if not found then
      raise exception 'NOT_FOUND';
    end if;

    v_from_status := v_post.status;
    v_from_featured := v_post.is_featured;
    v_new_status := v_post.status;
    v_new_featured := v_post.is_featured;

    if p_action = 'hide' then
      if v_post.status = 'draft' then
        raise exception 'STATE_CONFLICT';
      elsif v_post.status = 'published' then
        v_new_status := 'hidden';
        v_new_featured := false;
        v_action_name := 'post_hide';
        v_changed := true;
      end if;
    elsif p_action = 'restore' then
      if v_post.status = 'draft' then
        raise exception 'STATE_CONFLICT';
      elsif v_post.status = 'hidden' then
        v_new_status := 'published';
        v_action_name := 'post_restore';
        v_changed := true;
      end if;
    elsif p_action = 'feature' then
      if v_post.status <> 'published' then
        raise exception 'STATE_CONFLICT';
      elsif not v_post.is_featured then
        v_new_featured := true;
        v_action_name := 'post_feature';
        v_changed := true;
      end if;
    elsif p_action = 'unfeature' then
      if v_post.is_featured then
        if v_post.status <> 'published' then
          raise exception 'STATE_CONFLICT';
        end if;
        v_new_featured := false;
        v_action_name := 'post_unfeature';
        v_changed := true;
      end if;
    end if;

    if v_changed then
      update public.posts
        set status = v_new_status,
            is_featured = v_new_featured,
            published_at = case
              when v_new_status = 'published'
                then coalesce(published_at, now())
              else published_at
            end
      where id = p_target_id;
    end if;

    if v_changed then
      insert into public.admin_actions (
        actor_user_id, action, target_type, target_id, reason, request_id, metadata
      ) values (
        p_actor_id, v_action_name, 'post', p_target_id, v_reason, v_request_id,
        jsonb_build_object(
          'from_status', v_from_status,
          'to_status', v_new_status,
          'from_featured', v_from_featured,
          'to_featured', v_new_featured
        )
      );
    end if;

    return jsonb_build_object('status', v_new_status);
  end if;

  -- comment：只允许 hide/restore
  if p_action = 'feature' or p_action = 'unfeature' then
    raise exception 'VALIDATION_FAILED';
  end if;
  select * into v_comment
  from public.comments
  where id = p_target_id
  for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;

  v_from_status := v_comment.status;
  v_new_status := v_comment.status;

  if p_action = 'hide' then
    if v_comment.status = 'published' then
      v_new_status := 'hidden';
      v_action_name := 'comment_hide';
      v_changed := true;
    end if;
  elsif p_action = 'restore' then
    if v_comment.status = 'hidden' then
      v_new_status := 'published';
      v_action_name := 'comment_restore';
      v_changed := true;
    end if;
  end if;

  if v_changed then
    update public.comments
      set status = v_new_status
    where id = p_target_id;
    insert into public.admin_actions (
      actor_user_id, action, target_type, target_id, reason, request_id, metadata
    ) values (
      p_actor_id, v_action_name, 'comment', p_target_id, v_reason, v_request_id,
      jsonb_build_object(
        'from_status', v_from_status,
        'to_status', v_new_status
      )
    );
  end if;

  return jsonb_build_object('status', v_new_status);
end;
$$;

-- ---------------------------------------------------------------------------
-- EXECUTE：四个业务 RPC 只授 service_role；helpers 不授客户端
-- ---------------------------------------------------------------------------
revoke all on function public.post_mutation(uuid, uuid, text) from public;
revoke all on function public.post_mutation(uuid, uuid, text) from anon, authenticated;
grant execute on function public.post_mutation(uuid, uuid, text) to service_role;

revoke all on function public.post_update_published(
  uuid, uuid, text, text, jsonb, uuid[]
) from public;
revoke all on function public.post_update_published(
  uuid, uuid, text, text, jsonb, uuid[]
) from anon, authenticated;
grant execute on function public.post_update_published(
  uuid, uuid, text, text, jsonb, uuid[]
) to service_role;

revoke all on function public.comment_create(uuid, uuid, text) from public;
revoke all on function public.comment_create(uuid, uuid, text) from anon, authenticated;
grant execute on function public.comment_create(uuid, uuid, text) to service_role;

revoke all on function public.admin_moderate(
  uuid, text, uuid, text, text, text
) from public;
revoke all on function public.admin_moderate(
  uuid, text, uuid, text, text, text
) from anon, authenticated;
grant execute on function public.admin_moderate(
  uuid, text, uuid, text, text, text
) to service_role;

revoke all on function public._content_text_ok(text, integer, integer) from public;
revoke all on function public._content_https_ok(text) from public;
revoke all on function public._content_uuid_text_ok(text) from public;
revoke all on function public._content_string_array_ok(jsonb, integer, integer, integer) from public;
revoke all on function public._content_url_array_ok(jsonb, integer) from public;
revoke all on function public._content_tags_ok(jsonb) from public;
revoke all on function public._content_details_valid(text, jsonb) from public;
revoke all on function public._content_attachment_ids_valid(uuid, uuid, uuid[]) from public;
revoke all on function public._content_cover_ok(uuid, uuid, jsonb) from public;
revoke all on function public._content_driver_source_ok(uuid, uuid, text, jsonb) from public;
revoke all on function public._content_require_actor_approved(uuid) from public;
revoke all on function public._content_require_admin(uuid) from public;
revoke all on function public._content_text_ok(text, integer, integer) from anon, authenticated, service_role;
revoke all on function public._content_https_ok(text) from anon, authenticated, service_role;
revoke all on function public._content_uuid_text_ok(text) from anon, authenticated, service_role;
revoke all on function public._content_string_array_ok(jsonb, integer, integer, integer) from anon, authenticated, service_role;
revoke all on function public._content_url_array_ok(jsonb, integer) from anon, authenticated, service_role;
revoke all on function public._content_tags_ok(jsonb) from anon, authenticated, service_role;
revoke all on function public._content_details_valid(text, jsonb) from anon, authenticated, service_role;
revoke all on function public._content_attachment_ids_valid(uuid, uuid, uuid[]) from anon, authenticated, service_role;
revoke all on function public._content_cover_ok(uuid, uuid, jsonb) from anon, authenticated, service_role;
revoke all on function public._content_driver_source_ok(uuid, uuid, text, jsonb) from anon, authenticated, service_role;
revoke all on function public._content_require_actor_approved(uuid) from anon, authenticated, service_role;
revoke all on function public._content_require_admin(uuid) from anon, authenticated, service_role;

comment on function public.post_mutation(uuid, uuid, text)
is '本人 approved 发布/撤回事务 RPC（service_role only）；无人工预审；附件关联只做兼容校验。';
comment on function public.post_update_published(uuid, uuid, text, text, jsonb, uuid[])
is '本人 approved 编辑已发布内容（service_role only）；附件关联变化安全返回 STATE_CONFLICT。';
comment on function public.comment_create(uuid, uuid, text)
is 'approved 成员对 published 且作者 approved 的帖子直接发布平铺评论（service_role only）。';
comment on function public.admin_moderate(uuid, text, uuid, text, text, text)
is '管理员 hide/restore/feature/unfeature 事务 RPC（service_role only）；状态+admin_actions 同事务。';

-- 电创导航 · 成员社区
-- supabase/tests/004_content_workflow_checks.sql
-- 依据：docs/contracts/member-community.md v1.2.0 §7.7、§9.2、§12.2
--
-- 用法：在已应用 0001 → 0014 的测试库中执行；或作为 manual/004 的一部分。
-- 性质：只读系统目录，不创建 Auth 用户、不写 posts/comments/admin_actions。
-- 不验证真实发布/评论/管理员 HTTP；真实 Postgres/HTTP 未执行。

do $$
declare
  v_post_mutation oid;
  v_post_update oid;
  v_comment_create oid;
  v_admin_moderate oid;
  v_oid oid;
  v_def text;
  v_config text[];
  v_token text;
begin
  v_post_mutation := to_regprocedure(
    'public.post_mutation(uuid,uuid,text)'
  )::oid;
  v_post_update := to_regprocedure(
    'public.post_update_published(uuid,uuid,text,text,jsonb,uuid[])'
  )::oid;
  v_comment_create := to_regprocedure(
    'public.comment_create(uuid,uuid,text)'
  )::oid;
  v_admin_moderate := to_regprocedure(
    'public.admin_moderate(uuid,text,uuid,text,text,text)'
  )::oid;

  if v_post_mutation is null then
    raise exception 'FAIL: 缺少 public.post_mutation(uuid,uuid,text)';
  end if;
  if v_post_update is null then
    raise exception 'FAIL: 缺少 public.post_update_published(uuid,uuid,text,text,jsonb,uuid[])';
  end if;
  if v_comment_create is null then
    raise exception 'FAIL: 缺少 public.comment_create(uuid,uuid,text)';
  end if;
  if v_admin_moderate is null then
    raise exception 'FAIL: 缺少 public.admin_moderate(uuid,text,uuid,text,text,text)';
  end if;

  foreach v_oid in array array[
    v_post_mutation, v_post_update, v_comment_create, v_admin_moderate
  ]
  loop
    if not exists (select 1 from pg_proc where oid = v_oid and prosecdef) then
      raise exception 'FAIL: 0014 RPC 必须 security definer';
    end if;
    select proconfig into v_config from pg_proc where oid = v_oid;
    if not (coalesce(v_config, array[]::text[]) @> array['search_path=public, pg_temp']) then
      raise exception 'FAIL: 0014 RPC 必须固定 search_path=public, pg_temp';
    end if;
    if has_function_privilege('anon', v_oid, 'EXECUTE') then
      raise exception 'FAIL: anon 不应能执行 0014 RPC';
    end if;
    if has_function_privilege('authenticated', v_oid, 'EXECUTE') then
      raise exception 'FAIL: authenticated 不应能执行 0014 RPC';
    end if;
    if not has_function_privilege('service_role', v_oid, 'EXECUTE') then
      raise exception 'FAIL: service_role 应能执行 0014 RPC';
    end if;
    if not exists (select 1 from pg_proc where oid = v_oid and prorettype = 'jsonb'::regtype) then
      raise exception 'FAIL: 0014 RPC 必须返回 jsonb';
    end if;
  end loop;

  select prosrc into v_def from pg_proc where oid = v_post_mutation;
  for v_token in select unnest(array[
    'publish', 'withdraw', 'attachments', 'published_at', 'FORBIDDEN',
    'STATE_CONFLICT', 'VALIDATION_FAILED'
  ])
  loop
    if position(v_token in v_def) = 0 then
      raise exception 'FAIL: post_mutation 缺少关键实现标记 %', v_token;
    end if;
  end loop;

  select prosrc into v_def from pg_proc where oid = v_post_update;
  for v_token in select unnest(array[
    'p_attachment_ids', 'attachments', 'STATE_CONFLICT',
    'author_id', 'updated_at', 'details'
  ])
  loop
    if position(v_token in v_def) = 0 then
      raise exception 'FAIL: post_update_published 缺少关键实现标记 %', v_token;
    end if;
  end loop;

  select prosrc into v_def from pg_proc where oid = v_comment_create;
  for v_token in select unnest(array[
    'comments', 'published', 'profiles', 'author_id', 'created_at'
  ])
  loop
    if position(v_token in v_def) = 0 then
      raise exception 'FAIL: comment_create 缺少关键实现标记 %', v_token;
    end if;
  end loop;

  select prosrc into v_def from pg_proc where oid = v_admin_moderate;
  for v_token in select unnest(array[
    'admin_actions', 'post_hide', 'post_restore', 'post_feature',
    'post_unfeature', 'comment_hide', 'comment_restore',
    'is_featured', 'pg_advisory_xact_lock'
  ])
  loop
    if position(v_token in v_def) = 0 then
      raise exception 'FAIL: admin_moderate 缺少关键实现标记 %', v_token;
    end if;
  end loop;

  if not exists (
    select 1 from pg_proc
    where proname = '_content_require_admin'
      and prosrc like '%raw_app_meta_data%'
  ) then
    raise exception 'FAIL: 0014 管理员 helper 未复核 app_metadata';
  end if;

  -- 本阶段明确不实现删除/附件写入/OSS/cleanup。
  if to_regprocedure('public.post_delete(uuid,uuid)') is not null then
    raise exception 'FAIL: 本阶段不应存在 post_delete';
  end if;
end $$;

-- 目录检查通过后才提交；任何失败保持未提交/回滚。
notify pgrst, 'reload schema';
commit;
