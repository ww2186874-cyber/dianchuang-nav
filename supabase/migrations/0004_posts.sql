-- 电创导航 · 成员社区
-- 0004_posts.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §2.3、§7.2、§7.5、§7.7、§8.4、§9.2
--
-- 四种内容统一表：board / driver / route / site；类型详情放 details(jsonb)。
-- 公开前审核被明确禁止：status 只有 draft / published / hidden，
-- 不得出现 pending / reviewing / queued 等公开前审核状态。

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  summary text,
  details jsonb not null default '{}'::jsonb,
  status text not null default 'draft',
  is_featured boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint posts_type_check
    check (type in ('board', 'driver', 'route', 'site')),
  constraint posts_title_length
    check (char_length(title) between 4 and 80),
  constraint posts_summary_length
    check (summary is null or char_length(summary) <= 300),
  constraint posts_status_check
    check (status in ('draft', 'published', 'hidden')),
  -- published 必须有发布时间
  constraint posts_published_at_required
    check (status <> 'published' or published_at is not null),
  -- 只有已发布内容可被精选
  constraint posts_featured_requires_published
    check (is_featured = false or status = 'published'),
  -- details 必须是 JSON 对象且 ≤ 8 KiB（服务端另有键级白名单校验，见 §7.7）
  constraint posts_details_object
    check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 8192)
);

alter table public.posts enable row level security;

-- 公开列表：仅已发布，按发布时间倒序
create index posts_feed
  on public.posts (published_at desc)
  where status = 'published';

-- 分类列表：类型 + 发布时间倒序
create index posts_feed_type
  on public.posts (type, published_at desc)
  where status = 'published';

-- 社区精选：仅已发布且 is_featured
create index posts_featured
  on public.posts (published_at desc)
  where status = 'published' and is_featured;

-- 我的内容：作者 + 最近更新
create index posts_author
  on public.posts (author_id, updated_at desc);

create trigger posts_set_updated_at
  before update on public.posts
  for each row execute function public.set_updated_at();

comment on table public.posts is '四种社区内容；客户端只能建/改 draft（列权限 + RLS），状态迁移与已发布编辑只经 Edge Function。';
comment on column public.posts.status is 'draft/published/hidden；无公开前审核状态；客户端不可直接 UPDATE 本列。';
comment on column public.posts.is_featured is '社区精选标记；不回写 data/links.js；客户端不可直接修改。';
comment on column public.posts.details is '类型详情 JSON（≤8KiB，对象）；键级白名单由服务端校验。';
