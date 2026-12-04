-- 电创导航 · 成员社区
-- 0036_t37_search_fast_paths.sql
-- 依据：T37 万级行压测（S143）→ lead 批准 P0 空 q 快速路径 + P1 tags GIN；S143 实施。
--
-- 变更：
--   1. P0：5 个列表/计数 RPC 在 q 为 null/空白时走独立分支，完全跳过
--      posts_search_match；type/tag/author/键集/limit/状态语义保持不变。
--      - posts_list_published（公开列表）
--      - posts_count_published（公开计数）
--      - posts_counts_published（公开类型矩阵计数）
--      - posts_list_mine（本人列表）
--      - posts_count_mine（本人计数）
--   2. P1：posts_tags_gin_idx，表达式 (details -> 'tags') jsonb_path_ops，
--      **partial where status='published'**（p_tag 只用于公开列表/计数；partial 更小）。
--      公开 RLS 路径 10k 实测仍选 seq（无实测收益）；索引保留为能力，数据增长后
--      规划器可能选用，drop 属小改。服务 p_tag 的 jsonb containment 过滤；
--      不改变自由词 tags 搜索（仍走 match 全扫）。
--   3. 非空 q 分支保持 0030/0031 原逻辑；空 q 分支结果与旧路径等价（014 断言）。
--
-- 回滚（down，仅 dev）：
--   drop index if exists public.posts_tags_gin_idx;
--   -- 恢复 5 个 RPC 的旧定义：重新应用 0030_wiki_search_sort.sql（计数）
--   -- 与 0031_rich_detail_backend.sql（列表；注意 0031 会重建列表函数）。
--   无表结构变更；P1 索引可安全 drop。
--
-- 应用（dev）：supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/migrations/0036_t37_search_fast_paths.sql
-- 行为断言：supabase/tests/014_t37_search_fast_paths_checks.sql

begin;

-- ---------------------------------------------------------------------------
-- P1：tags 精确过滤 GIN（jsonb_path_ops；partial published；公开 RLS 10k 未选用，保留为能力）
-- ---------------------------------------------------------------------------
drop index if exists public.posts_tags_gin_idx;

create index posts_tags_gin_idx
  on public.posts using gin ((details -> 'tags') jsonb_path_ops)
  where status = 'published';

-- ---------------------------------------------------------------------------
-- P0-1：公开列表（空 q 分支不调用 posts_search_match）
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

  -- P0：空 q 快速路径（与旧路径结果等价；不调用 posts_search_match）
  if btrim(coalesce(p_q, '')) = '' then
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
    return;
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

-- ---------------------------------------------------------------------------
-- P0-2：公开计数（空 q 分支不调用 posts_search_match）
-- ---------------------------------------------------------------------------
create or replace function public.posts_count_published(
  p_type text default null,
  p_types text[] default null,
  p_q text default null,
  p_tag text default null,
  p_author uuid default null
) returns bigint
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
begin
  if btrim(coalesce(p_q, '')) = '' then
    return (
      select count(*)::bigint
        from public.posts p
       where p.status = 'published'
         and (p_type is null or p.type = p_type)
         and (p_types is null or p.type = any(p_types))
         and (p_author is null or p.author_id = p_author)
         and (p_tag is null or p.details -> 'tags' @> to_jsonb(array[p_tag]))
    );
  end if;

  return (
    select count(*)::bigint
      from public.posts p
      join public.profiles pr on pr.id = p.author_id
     where p.status = 'published'
       and (p_type is null or p.type = p_type)
       and (p_types is null or p.type = any(p_types))
       and (p_author is null or p.author_id = p_author)
       and (p_tag is null or p.details -> 'tags' @> to_jsonb(array[p_tag]))
       and public.posts_search_match(p.title, p.summary, p.details, pr.nickname, p_q)
  );
end;
$$;

revoke all on function public.posts_count_published(text, text[], text, text, uuid) from public;
grant execute on function public.posts_count_published(text, text[], text, text, uuid)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- P0-3：公开类型矩阵计数（空 q 分支不调用 posts_search_match）
-- ---------------------------------------------------------------------------
create or replace function public.posts_counts_published(
  p_types text[] default null,
  p_q text default null,
  p_tag text default null,
  p_author uuid default null
) returns table (type text, n bigint)
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
begin
  if btrim(coalesce(p_q, '')) = '' then
    return query
      select p.type, count(*)::bigint as n
        from public.posts p
       where p.status = 'published'
         and (p_types is null or p.type = any(p_types))
         and (p_author is null or p.author_id = p_author)
         and (p_tag is null or p.details -> 'tags' @> to_jsonb(array[p_tag]))
       group by p.type;
    return;
  end if;

  return query
    select p.type, count(*)::bigint as n
      from public.posts p
      join public.profiles pr on pr.id = p.author_id
     where p.status = 'published'
       and (p_types is null or p.type = any(p_types))
       and (p_author is null or p.author_id = p_author)
       and (p_tag is null or p.details -> 'tags' @> to_jsonb(array[p_tag]))
       and public.posts_search_match(p.title, p.summary, p.details, pr.nickname, p_q)
     group by p.type;
end;
$$;

revoke all on function public.posts_counts_published(text[], text, text, uuid) from public;
grant execute on function public.posts_counts_published(text[], text, text, uuid)
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- P0-4：本人列表（空 q 分支不调用 posts_search_match）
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
  if btrim(coalesce(p_q, '')) = '' then
    return query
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
         and (p_cursor_updated is null
              or (p.updated_at, p.id) < (p_cursor_updated, coalesce(p_cursor_id, '00000000-0000-0000-0000-000000000000'::uuid)))
       order by p.updated_at desc, p.id desc
       limit greatest(1, least(coalesce(p_limit, 20), 100));
    return;
  end if;

  return query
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
end;
$$;

revoke all on function public.posts_list_mine(text, text[], text, timestamptz, uuid, int) from public;
revoke all on function public.posts_list_mine(text, text[], text, timestamptz, uuid, int) from anon;
grant execute on function public.posts_list_mine(text, text[], text, timestamptz, uuid, int)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- P0-5：本人计数（空 q 分支不调用 posts_search_match）
-- ---------------------------------------------------------------------------
create or replace function public.posts_count_mine(
  p_status text default null,
  p_types text[] default null,
  p_q text default null
) returns bigint
language plpgsql
stable
security invoker
set search_path = public, pg_temp
as $$
begin
  if btrim(coalesce(p_q, '')) = '' then
    return (
      select count(*)::bigint
        from public.posts p
       where p.author_id = auth.uid()
         and (p_status is null or p.status = p_status)
         and (p_types is null or p.type = any(p_types))
    );
  end if;

  return (
    select count(*)::bigint
      from public.posts p
      join public.profiles pr on pr.id = p.author_id
     where p.author_id = auth.uid()
       and (p_status is null or p.status = p_status)
       and (p_types is null or p.type = any(p_types))
       and public.posts_search_match(p.title, p.summary, p.details, pr.nickname, p_q)
  );
end;
$$;

revoke all on function public.posts_count_mine(text, text[], text) from public;
revoke all on function public.posts_count_mine(text, text[], text) from anon;
grant execute on function public.posts_count_mine(text, text[], text)
  to authenticated, service_role;

comment on index public.posts_tags_gin_idx
  is 'P1 T37：posts.details->tags 的 GIN jsonb_path_ops（partial status=published）；服务 p_tag containment，不加速自由词搜索。';
comment on function public.posts_list_published(text, text[], text, text, uuid, timestamptz, uuid, int, text)
  is '公开列表；P0 空 q 分支跳过 posts_search_match；type/tag/author/键集/limit 语义不变。';
comment on function public.posts_count_published(text, text[], text, text, uuid)
  is '公开计数；P0 空 q 分支跳过 posts_search_match；其余过滤不变。';
comment on function public.posts_counts_published(text[], text, text, uuid)
  is '公开类型矩阵计数；P0 空 q 分支跳过 posts_search_match。';
comment on function public.posts_list_mine(text, text[], text, timestamptz, uuid, int)
  is '本人列表；P0 空 q 分支跳过 posts_search_match；状态/类型/键集/limit 语义不变。';
comment on function public.posts_count_mine(text, text[], text)
  is '本人计数；P0 空 q 分支跳过 posts_search_match。';

notify pgrst, 'reload schema';

commit;