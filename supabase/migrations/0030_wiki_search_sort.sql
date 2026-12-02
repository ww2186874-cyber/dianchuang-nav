-- 0030_wiki_search_sort.sql
-- 依据：S109「资源库口径统一」后端口径；S110 前端实现依据 docs/contracts/wiki-consolidation.md。
--
-- 变更（只动查询口径，不改表结构 / RLS / 返回形状 / 限流）：
--   1. posts_search_match 由 4 参扩为 5 参（新增作者昵称），并升级为「多词 AND」：
--      p_q 按空白切分为 token，**每个 token 都要命中**（AND），每个 token 在
--      title / summary / details.body / details.site_name / details.why / tags / 作者昵称 中任一命中（OR）。
--      空/全空白 p_q 视为不过滤。旧 4 参签名显式 drop（0027 的列表/计数函数是唯一调用点）。
--   2. posts_list_published 增 p_sort（'published' | 'updated'，默认 'published' 保持现状）；
--      p_cursor_published 在 p_sort='updated' 时承载 updated_at 游标（键集 (sort_at, id)，id 升序）。
--      旧 8 参签名显式 drop，避免同名重载在 PostgREST 里二义。
--   3. 计数函数（posts_count_published / posts_counts_published / posts_count_mine / posts_list_mine）
--      共用同一 match 口径（含作者昵称与多词 AND），保证「列表 = 计数 = 分页」一致。
--   4. 索引：profiles.nickname trgm、details.site_name / details.why trgm、published×(updated_at,id) 键集。
--      tags 的 token 子串匹配**不建索引**（jsonb 数组无 substring GIN 路径），10k 行内接受；
--      与 0027 的「1–2 字中文 trgm 退化」一并记入 maintenance T37。
--   5. 授权按 §B 规则 7：新签名函数显式 revoke PUBLIC 后重新 grant（公开读需 anon/authenticated）。
--
-- 性能口径（10k 行，估算；以 EXPLAIN 实测为准，本轮未压测）：
--   * 单 token：trgm GIN 可覆盖 title/summary/body/site_name/why/昵称，命中率低时走位图索引；
--   * 多 token：每个 token 仍可走同一批索引，再做位图 AND；tags 命中走 posts 主表扫描残余；
--   * p_sort='updated' 走 posts_published_updated_keyset_idx（partial，仅 published）。
--
-- 回滚（down）：
--   drop function if exists public.posts_list_published(text,text[],text,text,uuid,timestamptz,uuid,int,text);
--   drop function if exists public.posts_search_match(text,text,jsonb,text,text);
--   -- 再按 0027 原文重建 4 参 posts_search_match 与 8 参 posts_list_published，
--   -- 并重建 posts_count_published / posts_counts_published / posts_list_mine / posts_count_mine；
--   drop index if exists public.profiles_nickname_trgm_idx;
--   drop index if exists public.posts_site_name_trgm_idx;
--   drop index if exists public.posts_why_trgm_idx;
--   drop index if exists public.posts_published_updated_keyset_idx;
--
-- 应用（dev）：supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/migrations/0030_wiki_search_sort.sql
-- 行为断言：supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/tests/008_search_sort_checks.sql

-- ---------------------------------------------------------------------------
-- 0. 旧签名回收（新函数是新签名，不 drop 会留下 PostgREST 二义的重载）
-- ---------------------------------------------------------------------------
drop function if exists public.posts_list_published(text, text[], text, text, uuid, timestamptz, uuid, int);
drop function if exists public.posts_search_match(text, text, jsonb, text);

-- ---------------------------------------------------------------------------
-- 1. 关键词匹配：多词 AND + 作者昵称 / tags / site_name / why
-- ---------------------------------------------------------------------------
create or replace function public.posts_search_match(
  p_title text,
  p_summary text,
  p_details jsonb,
  p_author_nickname text,
  p_q text
) returns boolean
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with tokens as (
    select btrim(x) as token
      from unnest(regexp_split_to_array(coalesce(p_q, ''), '\s+')) as x
     where btrim(x) <> ''
  )
  select not exists (select 1 from tokens)
      or not exists (
           select 1
             from tokens t
            where not (
                    coalesce(p_title, '') ilike '%' || t.token || '%'
                 or coalesce(p_summary, '') ilike '%' || t.token || '%'
                 or coalesce(p_details ->> 'body', '') ilike '%' || t.token || '%'
                 or coalesce(p_details ->> 'site_name', '') ilike '%' || t.token || '%'
                 or coalesce(p_details ->> 'why', '') ilike '%' || t.token || '%'
                 or coalesce(p_author_nickname, '') ilike '%' || t.token || '%'
                 or exists (
                      select 1
                        from jsonb_array_elements_text(
                               case when jsonb_typeof(p_details -> 'tags') = 'array'
                                    then p_details -> 'tags'
                                    else '[]'::jsonb end
                             ) as tag
                       where tag ilike '%' || t.token || '%'
                    )
                 )
         );
$$;

revoke all on function public.posts_search_match(text, text, jsonb, text, text) from public;
revoke all on function public.posts_search_match(text, text, jsonb, text, text) from anon, authenticated;
grant execute on function public.posts_search_match(text, text, jsonb, text, text)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. 搜索/键集索引
-- ---------------------------------------------------------------------------
create index if not exists profiles_nickname_trgm_idx
  on public.profiles using gin (nickname extensions.gin_trgm_ops);
create index if not exists posts_site_name_trgm_idx
  on public.posts using gin (coalesce(details ->> 'site_name', '') extensions.gin_trgm_ops);
create index if not exists posts_why_trgm_idx
  on public.posts using gin (coalesce(details ->> 'why', '') extensions.gin_trgm_ops);
create index if not exists posts_published_updated_keyset_idx
  on public.posts (updated_at desc, id desc) where status = 'published';

-- ---------------------------------------------------------------------------
-- 3. 公开列表：p_sort 两态 + 统一 match + 键集分页
--    p_sort='published'（默认）：键集 (published_at, id)，与 0027 完全一致；
--    p_sort='updated'          ：键集 (updated_at, id)，游标值仍走 p_cursor_published。
-- ---------------------------------------------------------------------------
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
  comment_count bigint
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
    select s.id, s.type, s.title, s.summary, s.details, s.is_featured, s.author_id,
           s.published_at, s.updated_at,
           jsonb_build_object(
             'id', s.author_id,
             'nickname', s.author_nickname,
             'avatar_attachment_id', s.author_avatar_id
           ) as author,
           (select count(c.id) from public.comments c
             where c.post_id = s.id and c.status = 'published') as comment_count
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

-- ---------------------------------------------------------------------------
-- 4. 公开计数（同一 match 口径：含昵称、多词 AND）
-- ---------------------------------------------------------------------------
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
    join public.profiles pr on pr.id = p.author_id
   where p.status = 'published'
     and (p_type is null or p.type = p_type)
     and (p_types is null or p.type = any(p_types))
     and (p_author is null or p.author_id = p_author)
     and (p_tag is null or p.details -> 'tags' @> to_jsonb(array[p_tag]))
     and public.posts_search_match(p.title, p.summary, p.details, pr.nickname, p_q);
$$;

revoke all on function public.posts_count_published(text, text[], text, text, uuid) from public;
grant execute on function public.posts_count_published(text, text[], text, text, uuid)
  to anon, authenticated, service_role;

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
    join public.profiles pr on pr.id = p.author_id
   where p.status = 'published'
     and (p_types is null or p.type = any(p_types))
     and (p_author is null or p.author_id = p_author)
     and (p_tag is null or p.details -> 'tags' @> to_jsonb(array[p_tag]))
     and public.posts_search_match(p.title, p.summary, p.details, pr.nickname, p_q)
   group by p.type;
$$;

revoke all on function public.posts_counts_published(text[], text, text, uuid) from public;
grant execute on function public.posts_counts_published(text[], text, text, uuid)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. 本人列表 / 计数（同一 match 口径）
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
    join public.profiles pr on pr.id = p.author_id
   where p.author_id = auth.uid()
     and (p_status is null or p.status = p_status)
     and (p_types is null or p.type = any(p_types))
     and public.posts_search_match(p.title, p.summary, p.details, pr.nickname, p_q);
$$;

revoke all on function public.posts_count_mine(text, text[], text) from public;
revoke all on function public.posts_count_mine(text, text[], text) from anon;
grant execute on function public.posts_count_mine(text, text[], text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. 注释（口径写进库内，便于后续轮检索）
-- ---------------------------------------------------------------------------
comment on function public.posts_search_match(text, text, jsonb, text, text)
  is '关键词匹配（多词 AND）：空 q 不过滤；token 逐个 AND，字段 title/summary/details.body/site_name/why/tags/作者昵称 OR；0030 起。';
comment on function public.posts_list_published(text, text[], text, text, uuid, timestamptz, uuid, int, text)
  is '公开列表（published；键集分页；p_sort=published|updated，默认 published）；p_cursor_published 在 updated 态承载 updated_at；RLS 生效；limit ≤50。';
comment on function public.posts_count_published(text, text[], text, text, uuid)
  is '公开计数（与列表同一 match 口径：多词 AND + 昵称/tags/site_name/why）；0030 起。';
comment on function public.posts_counts_published(text[], text, text, uuid)
  is '公开计数矩阵（按类型；同一 match 口径）；前端「全部 = Σ类型」。';
comment on function public.posts_count_mine(text, text[], text)
  is '本人计数（状态/多类型/同一 match 口径）。';