-- 电创导航 · 成员社区
-- 0031_rich_detail_backend.sql
-- 依据：S112（task-58）富文本详情后端；lead 拍板「Markdown 子集字符串路线」；
--       契约 docs/contracts/rich-detail.md（S113/S60/S61/S62 唯一依据）。
--
-- 变更：
--   1. posts.details 字节预算 8192 → 32768（表级 CHECK，草稿同样生效）；body 字符上限 4000 → 8000。
--   2. 新增 Markdown 子集校验 _content_markdown_ok（行级：围栏/链接/插图/颜色/块数/行数/字节），
--      由 _content_details_valid 对含 body 的类型（route/model/other/tool）调用。
--   3. 新增 _content_markdown_plain（列表纯文本摘要 ≤200 字）与
--      _content_markdown_image_refs_ok（正文插图 attachment:<uuid> 必须是本帖+本人+ready+image 附件）。
--   4. post_mutation（发布）/ post_update_published 增加插图引用校验（DB 权威）。
--   5. 列表 RPC 增列 attachment_count / image_count，details.body 改为服务端纯文本摘要；
--      详情页仍走 REST select 取全量 body；搜索仍用 POSTS 全量 body（posts_search_match 未改）。
--   6. 授权按 §B 规则 7：新函数显式 revoke PUBLIC（内部校验函数不授任何客户端角色；
--      _content_markdown_plain 因被 invoker 列表函数调用而授予 anon/authenticated/service_role）。
--
-- 回滚（down）：
--   drop function if exists public.posts_list_published(text,text[],text,text,uuid,timestamptz,uuid,int,text);
--   drop function if exists public.posts_list_mine(text,text[],text,timestamptz,uuid,int);
--   -- 按 0030 原文重建两个列表函数（details 全量 body、无新列）；
--   -- 按 0014 原文重建 post_mutation / post_update_published；
--   -- 按 0025 原文重建 _content_details_valid（预算 8192、body 4000）；
--   drop function if exists public._content_markdown_image_refs_ok(uuid,uuid,text);
--   drop function if exists public._content_markdown_plain(text,integer);
--   drop function if exists public._content_markdown_ok(text);
--   alter table public.posts drop constraint if exists posts_details_size;
--   alter table public.posts drop constraint if exists posts_details_object;
--   alter table public.posts add constraint posts_details_object
--     check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 8192);
--   （注意：若库中已有 >8192B 的 details，回滚前必须先处理这些行，否则 CHECK 校验失败。）
--
-- 应用（dev）：supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/migrations/0031_rich_detail_backend.sql
-- 行为断言：supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/tests/009_rich_detail_checks.sql

begin;


-- ---------------------------------------------------------------------------
-- 1) details 字节预算 8192 → 32768（表级 CHECK，草稿同样生效）
--    依据（S112 实测）：2700 个汉字 × 3B ≈ 8.1 KB，8192 预算下 4000 字上限
--    实际只能写 ~2650 汉字；富文本（Markdown 子集）需要更长正文，故：
--      * 表 CHECK 与 _content_details_valid 同步放宽到 32768 B；
--      * body 字符上限 4000 → 8000（8000 × 3B = 24,000B，留 ~8.7KB 给
--        tags / resource_urls / image_ids / image_ids 等其它键）。
-- ---------------------------------------------------------------------------
alter table public.posts drop constraint if exists posts_details_object;
alter table public.posts
  add constraint posts_details_object
  check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 32768);

alter table public.posts drop constraint if exists posts_details_size;
alter table public.posts
  add constraint posts_details_size
  check (pg_column_size(details) <= 32768);

-- ---------------------------------------------------------------------------
-- 2) Markdown 子集校验（与服务端/客户端同口径；DB 为权威）
--    语法子集见 docs/contracts/rich-detail.md §2：
--      段落 / h2–h4 / 无序·有序列表 / 引用 / 代码围栏 /
--      加粗 **x** / 斜体 *x* / 行内代码 `x` / 链接 [t](https://…) /
--      插图 ![alt](attachment:<uuid>) / 颜色 {token}…{/token}
--    行级规则：围栏内不做行内解析；颜色区间不跨行且不嵌套。
-- ---------------------------------------------------------------------------
create or replace function public._content_markdown_ok(p_body text)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_lines text[];
  v_line text;
  v_rest text;
  v_in_fence boolean := false;
  v_lang text;
  v_links integer := 0;
  v_images integer := 0;
  v_blocks integer := 0;
  v_open integer := 0;
  v_m text[];
  v_token text;
  v_slash text;
begin
  if p_body is null then
    return true;
  end if;
  if char_length(p_body) > 8000 then
    return false;
  end if;
  -- 原始 HTML 一律禁止（与 _content_text_ok 同口径）；`>` 只允许出现在引用行首（`> `）
  if position('<' in p_body) > 0 then
    return false;
  end if;

  v_lines := string_to_array(p_body, E'\n');
  if coalesce(array_length(v_lines, 1), 0) > 400 then
    return false;
  end if;

  foreach v_line in array v_lines loop
    if v_in_fence then
      if v_line ~ '^```[ \t]*$' then
        v_in_fence := false;
      end if;
      continue;
    end if;

    if v_line ~ '^```[a-z]*[ \t]*$' then
      v_lang := substring(v_line from '^```([a-z]*)');
      if v_lang <> '' and v_lang not in ('c','cpp','py','js','bash','text','ini') then
        return false;
      end if;
      v_in_fence := true;
      v_blocks := v_blocks + 1;
      continue;
    end if;

    if position('>' in v_line) > 0 and v_line !~ '^[ \t]*> ' then
      return false;
    end if;

    if v_line ~ '^(#{2,4} |[-*] |[0-9]{1,3}\. |[ \t]*> )' then
      v_blocks := v_blocks + 1;
    end if;
    if v_blocks > 120 then
      return false;
    end if;

    -- 插图：![alt ≤100](attachment:<uuid>)
    for v_m in select regexp_matches(
                 v_line,
                 '!\[[^\]\n]{0,100}\]\(attachment:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\)',
                 'g')
    loop
      v_images := v_images + 1;
    end loop;
    if v_images > 9 then
      return false;
    end if;

    -- 去掉插图后扫链接：只允许 https://，且不得残留任何 ](
    v_rest := regexp_replace(
      v_line,
      '!\[[^\]\n]{0,100}\]\(attachment:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\)',
      '', 'g');
    for v_m in select regexp_matches(v_rest, '\[[^\]\n]{0,120}\]\(([^)\n]*)\)', 'g')
    loop
      if v_m[1] !~ '^https://[^[:space:]<>"()]+$' then
        return false;
      end if;
      v_links := v_links + 1;
    end loop;
    if v_links > 10 then
      return false;
    end if;
    v_rest := regexp_replace(v_rest, '\[[^\]\n]{0,120}\]\([^)\n]*\)', '', 'g');
    if position('](' in v_rest) > 0 then
      return false;
    end if;

    -- 颜色：{token}…{/token}，白名单 + 单行配对 + 不嵌套
    for v_m in select regexp_matches(v_line, '\{(/?)([a-z][a-z0-9-]*)\}', 'g')
    loop
      v_slash := v_m[1];
      v_token := v_m[2];
      if v_token not in ('accent','muted','warn','ok','code') then
        return false;
      end if;
      if v_slash = '' then
        v_open := v_open + 1;
        if v_open > 1 then
          return false;
        end if;
      else
        if v_open = 0 then
          return false;
        end if;
        v_open := v_open - 1;
      end if;
    end loop;
    if v_open <> 0 then
      return false;
    end if;
  end loop;

  if v_in_fence then
    return false;
  end if;
  return true;
end;
$$;

revoke all on function public._content_markdown_ok(text) from public;
revoke all on function public._content_markdown_ok(text) from anon, authenticated, service_role;

-- 正文专用：长度（0/1–8000 字）+ Markdown 子集语法（替代 _content_text_ok 的 <> 禁令，
-- 因为引用块 `> ` 需要放行；`<` 与行内 `>` 仍禁止）。
create or replace function public._content_markdown_body_ok(p_body text, p_min integer)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
begin
  if p_body is null then
    return coalesce(p_min, 0) = 0;
  end if;
  if char_length(btrim(p_body)) < coalesce(p_min, 0) or char_length(p_body) > 8000 then
    return false;
  end if;
  return public._content_markdown_ok(p_body);
end;
$$;

revoke all on function public._content_markdown_body_ok(text, integer) from public;
revoke all on function public._content_markdown_body_ok(text, integer) from anon, authenticated, service_role;

-- 列表用纯文本摘要：剥掉 Markdown 标记，保留可读文本，截断到 p_max 字。
create or replace function public._content_markdown_plain(p_body text, p_max integer)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  with src as (
    select coalesce(p_body, '') as body
  ), s1 as (
    select regexp_replace(body, '```[a-z]*', ' ', 'g') as v from src
  ), s2 as (
    select regexp_replace(v, '!\[([^\]\n]{0,100})\]\(attachment:[^)\n]*\)', '\1', 'g') as v from s1
  ), s3 as (
    select regexp_replace(v, '\[([^\]\n]{0,120})\]\([^)\n]*\)', '\1', 'g') as v from s2
  ), s4 as (
    select regexp_replace(v, '\{(/?)(accent|muted|warn|ok|code)\}', '', 'g') as v from s3
  ), s5 as (
    select regexp_replace(v, '^[ \t]*(#{2,4}|[-*]|[0-9]{1,3}\.|>)[ \t]+', '', 'gm') as v from s4
  ), s6 as (
    select replace(replace(replace(v, '**', ''), '`', ''), '*', '') as v from s5
  )
  select left(btrim(regexp_replace(v, '[ \t]+', ' ', 'g')), greatest(coalesce(p_max, 200), 0))
    from s6;
$$;

revoke all on function public._content_markdown_plain(text, integer) from public;
grant execute on function public._content_markdown_plain(text, integer)
  to anon, authenticated, service_role;

-- 正文插图引用校验：attachment:<uuid> 必须属于本帖 + 本人 + post_file + ready + 图片。
create or replace function public._content_markdown_image_refs_ok(
  p_post_id uuid,
  p_owner_id uuid,
  p_body text
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_m text[];
begin
  if p_body is null or p_body = '' then
    return true;
  end if;
  for v_m in select regexp_matches(
               p_body,
               'attachment:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})',
               'g')
  loop
    if not exists (
      select 1
        from public.attachments a
       where a.id = v_m[1]::uuid
         and a.post_id = p_post_id
         and a.owner_id = p_owner_id
         and a.kind = 'post_file'
         and a.status = 'ready'
         and a.mime_type like 'image/%'
    ) then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

revoke all on function public._content_markdown_image_refs_ok(uuid, uuid, text) from public;
revoke all on function public._content_markdown_image_refs_ok(uuid, uuid, text) from anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3) _content_details_valid：预算 32768 / body 8000 + Markdown 校验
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
     or pg_column_size(p_details) > 32768 then
    return false;
  end if;

  if p_type = 'board' then
    v_allowed := array['function_desc','main_chip','board_size','design_notes','repo_url','tags','cover_attachment_id','image_ids'];
  elsif p_type = 'driver' then
    v_allowed := array['platform','features','language','build_note','repo_url','tags','cover_attachment_id','image_ids'];
  elsif p_type = 'model' or p_type = 'other' or p_type = 'tool' then
    v_allowed := array['body','tags','resource_urls','cover_attachment_id','image_ids'];
  elsif p_type = 'route' then
    v_allowed := array['body','difficulty','stages','weeks','prereq','resource_urls','tags','cover_attachment_id'];
  elsif p_type = 'site' then
    v_allowed := array['site_name','site_url','why','tags','cover_attachment_id'];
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

  if p_details ? 'image_ids' and jsonb_typeof(p_details -> 'image_ids') <> 'null' then
    if not public._content_uuid_array_ok(p_details -> 'image_ids', 9) then
      return false;
    end if;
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
    -- 描述（features）必填；平台 / 芯片改为选填
    if not public._content_string_array_ok(p_details -> 'features', 1, 10, 60) then
      return false;
    end if;
    if p_details ? 'platform' and jsonb_typeof(p_details -> 'platform') <> 'null'
       and not public._content_text_ok(p_details ->> 'platform', 1, 40) then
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
       and not public._content_markdown_body_ok(p_details ->> 'body', 0) then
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

  -- model / other / tool：描述（body）必填
  if p_type = 'model' or p_type = 'other' or p_type = 'tool' then
    if not public._content_markdown_body_ok(p_details ->> 'body', 1) then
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
-- 4) post_mutation / post_update_published：发布与已发布编辑加插图引用校验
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
    if not public._content_markdown_image_refs_ok(
      v_post.id, p_actor_id, v_post.details ->> 'body'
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

revoke all on function public.post_mutation(uuid, uuid, text) from public;
revoke all on function public.post_mutation(uuid, uuid, text) from anon, authenticated;
grant execute on function public.post_mutation(uuid, uuid, text) to service_role;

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
  if not public._content_markdown_image_refs_ok(p_post_id, p_actor_id, p_details ->> 'body') then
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

revoke all on function public.post_update_published(uuid, uuid, text, text, jsonb, uuid[]) from public;
revoke all on function public.post_update_published(uuid, uuid, text, text, jsonb, uuid[]) from anon, authenticated;
grant execute on function public.post_update_published(uuid, uuid, text, text, jsonb, uuid[]) to service_role;

-- ---------------------------------------------------------------------------
-- 5) 列表 RPC：新列 attachment_count / image_count + body 改服务端纯文本摘要
--    * 返回形状：在 comment_count 之后追加 attachment_count、image_count（旧前端忽略新列）；
--    * details.body 替换为 _content_markdown_plain(..., 200) 的纯文本摘要（详情页仍走
--      REST select 取全量 body）；
--    * 计数定义：attachment_count = 本帖 ready post_file 附件数（含图片），
--      image_count = 其中 mime 为 image/% 的数（前端可用差值显示「文件」数）。
--    * 列表/计数/搜索仍共用 0030 的 posts_search_match（不改口径）。
-- ---------------------------------------------------------------------------
drop function if exists public.posts_list_published(text, text[], text, text, uuid, timestamptz, uuid, int, text);
drop function if exists public.posts_list_mine(text, text[], text, timestamptz, uuid, int);

create or replace function public.posts_list_published(
  p_type text default null,
  p_types text[] default null,
  p_q text default null,
  p_tag text default null,
  p_author uuid default null,
  p_cursor_published timestamptz default null,
  p_cursor_id uuid default null,
  p_limit int default 20,
  p_sort text default 'published'
) returns table (
  id uuid,
  type text,
  title text,
  summary text,
  details jsonb,
  is_featured boolean,
  author_id uuid,
  published_at timestamptz,
  updated_at timestamptz,
  author jsonb,
  comment_count bigint,
  attachment_count bigint,
  image_count bigint
)
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
begin
  if p_sort is null or p_sort not in ('published', 'updated') then
    raise exception 'VALIDATION_FAILED';
  end if;

  return query
    with src as (
      select p.id, p.type, p.title, p.summary, p.details, p.is_featured, p.author_id,
             p.published_at, p.updated_at,
             pr.nickname as author_nickname,
             pr.avatar_attachment_id as author_avatar_id,
             case when p_sort = 'updated' then p.updated_at else p.published_at end as sort_at
        from public.posts p
        join public.profiles pr on pr.id = p.author_id
       where p.status = 'published'
         and (p_type is null or p.type = p_type)
         and (p_types is null or p.type = any(p_types))
         and (p_author is null or p.author_id = p_author)
         and (p_tag is null or p.details -> 'tags' @> to_jsonb(array[p_tag]))
         and public.posts_search_match(p.title, p.summary, p.details, pr.nickname, p_q)
    )
    select s.id, s.type, s.title, s.summary,
           case when s.details ? 'body' and jsonb_typeof(s.details -> 'body') = 'string'
                then jsonb_set(s.details, '{body}',
                       to_jsonb(public._content_markdown_plain(s.details ->> 'body', 200)), false)
                else s.details end as details,
           s.is_featured, s.author_id, s.published_at, s.updated_at,
           jsonb_build_object(
             'id', s.author_id,
             'nickname', s.author_nickname,
             'avatar_attachment_id', s.author_avatar_id
           ) as author,
           (select count(c.id) from public.comments c
             where c.post_id = s.id and c.status = 'published') as comment_count,
           (select count(a.id) from public.attachments a
             where a.post_id = s.id and a.kind = 'post_file' and a.status = 'ready') as attachment_count,
           (select count(a.id) from public.attachments a
             where a.post_id = s.id and a.kind = 'post_file' and a.status = 'ready'
               and a.mime_type like 'image/%') as image_count
      from src s
     where (p_cursor_published is null
            or s.sort_at < p_cursor_published
            or (s.sort_at = p_cursor_published
                and s.id > coalesce(p_cursor_id, '00000000-0000-0000-0000-000000000000'::uuid)))
     order by s.sort_at desc, s.id asc
     limit greatest(1, least(coalesce(p_limit, 20), 50));
end;
$$;

revoke all on function public.posts_list_published(text, text[], text, text, uuid, timestamptz, uuid, int, text) from public;
revoke all on function public.posts_list_published(text, text[], text, text, uuid, timestamptz, uuid, int, text) from anon, authenticated;
grant execute on function public.posts_list_published(text, text[], text, text, uuid, timestamptz, uuid, int, text)
  to anon, authenticated, service_role;

create or replace function public.posts_list_mine(
  p_status text default null,
  p_types text[] default null,
  p_q text default null,
  p_cursor_updated timestamptz default null,
  p_cursor_id uuid default null,
  p_limit int default 20
) returns table (
  id uuid,
  type text,
  title text,
  summary text,
  details jsonb,
  status text,
  is_featured boolean,
  author_id uuid,
  published_at timestamptz,
  updated_at timestamptz,
  author jsonb,
  comment_count bigint,
  attachment_count bigint,
  image_count bigint
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select p.id, p.type, p.title, p.summary,
         case when p.details ? 'body' and jsonb_typeof(p.details -> 'body') = 'string'
              then jsonb_set(p.details, '{body}',
                     to_jsonb(public._content_markdown_plain(p.details ->> 'body', 200)), false)
              else p.details end as details,
         p.status, p.is_featured, p.author_id, p.published_at, p.updated_at,
         jsonb_build_object('id', pr.id, 'nickname', pr.nickname, 'avatar_attachment_id', pr.avatar_attachment_id) as author,
         (select count(c.id) from public.comments c where c.post_id = p.id and c.status = 'published') as comment_count,
         (select count(a.id) from public.attachments a
           where a.post_id = p.id and a.kind = 'post_file' and a.status = 'ready') as attachment_count,
         (select count(a.id) from public.attachments a
           where a.post_id = p.id and a.kind = 'post_file' and a.status = 'ready'
             and a.mime_type like 'image/%') as image_count
    from public.posts p
    join public.profiles pr on pr.id = p.author_id
   where p.author_id = auth.uid()
     and (p_status is null or p.status = p_status)
     and (p_types is null or p.type = any(p_types))
     and public.posts_search_match(p.title, p.summary, p.details, pr.nickname, p_q)
     and (p_cursor_updated is null
          or (p.updated_at, p.id) < (p_cursor_updated, coalesce(p_cursor_id, '00000000-0000-0000-0000-000000000000'::uuid)))
   order by p.updated_at desc, p.id desc
   limit greatest(1, least(coalesce(p_limit, 20), 100));
$$;

revoke all on function public.posts_list_mine(text, text[], text, timestamptz, uuid, int) from public;
revoke all on function public.posts_list_mine(text, text[], text, timestamptz, uuid, int) from anon;
grant execute on function public.posts_list_mine(text, text[], text, timestamptz, uuid, int)
  to authenticated, service_role;

comment on function public.posts_list_published(text, text[], text, text, uuid, timestamptz, uuid, int, text)
  is '公开列表（published；键集分页；p_sort=published|updated）；S112 起 details.body 为 ≤200 字纯文本摘要，另返回 attachment_count/image_count；RLS 生效；limit ≤50。';
comment on function public.posts_list_mine(text, text[], text, timestamptz, uuid, int)
  is '本人列表（全部状态；键集 updated_at+id）；S112 起 details.body 为 ≤200 字纯文本摘要，另返回 attachment_count/image_count。';

commit;
