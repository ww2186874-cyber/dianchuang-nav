-- 电创导航 · 成员社区
-- 0027_list_pagination.sql
-- 依据：docs/contracts/member-community.md §7.12、§12.3；T34（公开 20 / 本人 100 截断）
--
-- 目的：把列表/计数/搜索从「客户端拉一批再截断」改为服务端分页（键集 cursor）、
--       服务端计数与服务端搜索；首屏成本恒定，几千条不坏。
--
-- 口径（与 S91 计数契约一致）：
--   * 公开列表 = status='published' 且 RLS 可读；类型/多类型/标签/作者/关键词均为服务端过滤；
--   * 本人列表 = 自己全部状态（published/draft/hidden）；RLS posts_select_own 生效；
--   * 计数：状态 ∩ 类型；「全部」= Σ 五类（函数给矩阵，前端求和）。
--
-- 安全：全部 security invoker（调用者权限，RLS 与列授权原样生效），
--       search_path 固定；limit 在函数内夹紧（公开 ≤50、本人 ≤100）。
--
-- 回滚（down）：
--   drop function if exists public.posts_list_published(text,text[],text,text,uuid,timestamptz,uuid,int);
--   drop function if exists public.posts_count_published(text,text[],text,text,uuid);
--   drop function if exists public.posts_counts_published(text[],text,text,uuid);
--   drop function if exists public.posts_list_mine(text,text[],text,timestamptz,uuid,int);
--   drop function if exists public.posts_count_mine(text,text[],text);
--   drop function if exists public.posts_counts_mine();
--   drop function if exists public.posts_search_match(text,text,jsonb,text);
--   drop index if exists public.posts_published_keyset_idx;
--   drop index if exists public.posts_updated_keyset_idx;
--   drop index if exists public.posts_author_updated_idx;
--   drop index if exists public.posts_title_trgm_idx;
--   drop index if exists public.posts_summary_trgm_idx;
--   drop index if exists public.posts_body_trgm_idx;
--   -- pg_trgm 扩展保持（无副作用；如需回收：drop extension if exists pg_trgm;）
--
-- 早期草稿签名（单 p_type text）在 dev 演练期存在过，先显式回收，避免同名重载残留：
drop function if exists public.posts_list_published(text, text, text, uuid, timestamptz, uuid, int);
drop function if exists public.posts_list_published(text, text, text, uuid, timestamptz, uuid, int);
drop function if exists public.posts_count_published(text, text, text, uuid);
drop function if exists public.posts_counts_published(text, text, uuid);
drop function if exists public.posts_list_mine(text, text, text, timestamptz, uuid, int);
drop function if exists public.posts_count_mine(text, text, text);

create extension if not exists pg_trgm with schema extensions;

-- 关键词匹配：标题 / 摘要 / 正文（details.body）；空串视为不过滤
create or replace function public.posts_search_match(
  p_title text,
  p_summary text,
  p_details jsonb,
  p_q text
) returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  select coalesce(btrim(p_q), '') = ''
      or coalesce(p_title, '') ilike '%' || btrim(p_q) || '%'
      or coalesce(p_summary, '') ilike '%' || btrim(p_q) || '%'
      or coalesce(p_details ->> 'body', '') ilike '%' || btrim(p_q) || '%';
$$;

revoke all on function public.posts_search_match(text, text, jsonb, text) from public;
grant execute on function public.posts_search_match(text, text, jsonb, text) to anon, authenticated, service_role;

-- 键集分页索引
create index if not exists posts_published_keyset_idx
  on public.posts (published_at desc, id desc) where status = 'published';
create index if not exists posts_updated_keyset_idx
  on public.posts (updated_at desc, id desc);
create index if not exists posts_author_updated_idx
  on public.posts (author_id, updated_at desc, id desc);

-- 搜索索引（pg_trgm）
create index if not exists posts_title_trgm_idx
  on public.posts using gin (title extensions.gin_trgm_ops);
create index if not exists posts_summary_trgm_idx
  on public.posts using gin (coalesce(summary, '') extensions.gin_trgm_ops);
create index if not exists posts_body_trgm_idx
  on public.posts using gin (coalesce(details ->> 'body', '') extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- 公开列表：published + 类型/多类型/标签/作者/关键词 + 键集分页（published_at, id）
-- ---------------------------------------------------------------------------
create or replace function public.posts_list_published(
  p_type text default null,
  p_types text[] default null,
  p_q text default null,
  p_tag text default null,
  p_author uuid default null,
  p_cursor_published timestamptz default null,
  p_cursor_id uuid default null,
  p_limit int default 20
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
  comment_count bigint
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select p.id, p.type, p.title, p.summary, p.details, p.is_featured, p.author_id,
         p.published_at, p.updated_at,
         jsonb_build_object('id', pr.id, 'nickname', pr.nickname, 'avatar_attachment_id', pr.avatar_attachment_id) as author,
         (select count(c.id) from public.comments c where c.post_id = p.id and c.status = 'published') as comment_count
    from public.posts p
    join public.profiles pr on pr.id = p.author_id
   where p.status = 'published'
     and (p_type is null or p.type = p_type)
     and (p_types is null or p.type = any(p_types))
     and (p_author is null or p.author_id = p_author)
     and (p_tag is null or p.details -> 'tags' @> to_jsonb(array[p_tag]))
     and public.posts_search_match(p.title, p.summary, p.details, p_q)
     and (p_cursor_published is null
          or p.published_at < p_cursor_published
          or (p.published_at = p_cursor_published and p.id > p_cursor_id))
   order by p.published_at desc, p.id asc
   limit greatest(1, least(coalesce(p_limit, 20), 50));
$$;

revoke all on function public.posts_list_published(text, text[], text, text, uuid, timestamptz, uuid, int) from public;
grant execute on function public.posts_list_published(text, text[], text, text, uuid, timestamptz, uuid, int) to anon, authenticated, service_role;

-- 公开计数：单一口径（类型/多类型可空=全部）
create or replace function public.posts_count_published(
  p_type text default null,
  p_types text[] default null,
  p_q text default null,
  p_tag text default null,
  p_author uuid default null
) returns bigint
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select count(*)::bigint
    from public.posts p
   where p.status = 'published'
     and (p_type is null or p.type = p_type)
     and (p_types is null or p.type = any(p_types))
     and (p_author is null or p.author_id = p_author)
     and (p_tag is null or p.details -> 'tags' @> to_jsonb(array[p_tag]))
     and public.posts_search_match(p.title, p.summary, p.details, p_q);
$$;

revoke all on function public.posts_count_published(text, text[], text, text, uuid) from public;
grant execute on function public.posts_count_published(text, text[], text, text, uuid) to anon, authenticated, service_role;

-- 公开计数矩阵：按类型分组（前端「全部 = Σ类型」）
create or replace function public.posts_counts_published(
  p_types text[] default null,
  p_q text default null,
  p_tag text default null,
  p_author uuid default null
) returns table (type text, n bigint)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select p.type, count(*)::bigint as n
    from public.posts p
   where p.status = 'published'
     and (p_types is null or p.type = any(p_types))
     and (p_author is null or p.author_id = p_author)
     and (p_tag is null or p.details -> 'tags' @> to_jsonb(array[p_tag]))
     and public.posts_search_match(p.title, p.summary, p.details, p_q)
   group by p.type;
$$;

revoke all on function public.posts_counts_published(text[], text, text, uuid) from public;
grant execute on function public.posts_counts_published(text[], text, text, uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 本人列表：全部状态（RLS posts_select_own），键集分页（updated_at, id）
-- ---------------------------------------------------------------------------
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
  comment_count bigint
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select p.id, p.type, p.title, p.summary, p.details, p.status, p.is_featured, p.author_id,
         p.published_at, p.updated_at,
         jsonb_build_object('id', pr.id, 'nickname', pr.nickname, 'avatar_attachment_id', pr.avatar_attachment_id) as author,
         (select count(c.id) from public.comments c where c.post_id = p.id and c.status = 'published') as comment_count
    from public.posts p
    join public.profiles pr on pr.id = p.author_id
   where p.author_id = auth.uid()
     and (p_status is null or p.status = p_status)
     and (p_types is null or p.type = any(p_types))
     and public.posts_search_match(p.title, p.summary, p.details, p_q)
     and (p_cursor_updated is null
          or (p.updated_at, p.id) < (p_cursor_updated, coalesce(p_cursor_id, '00000000-0000-0000-0000-000000000000'::uuid)))
   order by p.updated_at desc, p.id desc
   limit greatest(1, least(coalesce(p_limit, 20), 100));
$$;

revoke all on function public.posts_list_mine(text, text[], text, timestamptz, uuid, int) from public;
revoke all on function public.posts_list_mine(text, text[], text, timestamptz, uuid, int) from anon;
grant execute on function public.posts_list_mine(text, text[], text, timestamptz, uuid, int) to authenticated, service_role;

-- 本人计数：状态 × 类型矩阵（S91 口径：状态∩类型；全部 = Σ类型）
create or replace function public.posts_counts_mine()
returns table (status text, type text, n bigint)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select p.status, p.type, count(*)::bigint as n
    from public.posts p
   where p.author_id = auth.uid()
   group by p.status, p.type;
$$;

revoke all on function public.posts_counts_mine() from public;
revoke all on function public.posts_counts_mine() from anon;
grant execute on function public.posts_counts_mine() to authenticated, service_role;

-- 本人计数（状态/多类型/关键词过滤后的条数；用于状态行与搜索命中数）
create or replace function public.posts_count_mine(
  p_status text default null,
  p_types text[] default null,
  p_q text default null
) returns bigint
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select count(*)::bigint
    from public.posts p
   where p.author_id = auth.uid()
     and (p_status is null or p.status = p_status)
     and (p_types is null or p.type = any(p_types))
     and public.posts_search_match(p.title, p.summary, p.details, p_q);
$$;

revoke all on function public.posts_count_mine(text, text[], text) from public;
revoke all on function public.posts_count_mine(text, text[], text) from anon;
grant execute on function public.posts_count_mine(text, text[], text) to authenticated, service_role;

comment on function public.posts_list_published(text, text[], text, text, uuid, timestamptz, uuid, int)
  is '公开列表服务端分页（published；键集 published_at+id；limit ≤50）；RLS 生效。';
comment on function public.posts_counts_published(text[], text, text, uuid)
  is '公开计数矩阵（按类型；搜索/标签/作者过滤）；前端「全部 = Σ类型」。';
comment on function public.posts_list_mine(text, text[], text, timestamptz, uuid, int)
  is '本人列表服务端分页（全部状态；键集 updated_at+id；limit ≤100）；RLS posts_select_own 生效。';
comment on function public.posts_counts_mine()
  is '本人状态×类型计数矩阵（S91 口径）。';

