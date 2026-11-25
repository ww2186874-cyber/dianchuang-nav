-- 电创导航 · 成员社区
-- 0006_comments.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §7.2、§7.8、§8.4、§9.4
--
-- 平铺单层评论：没有 parent_id，不做嵌套/楼中楼。
-- 状态只有 published / hidden；发布即公开，无“审核中”。
-- 客户端不直接 insert（创建经 comment-create 函数），仅获准 delete 自己的评论。

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  status text not null default 'published',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint comments_body_length
    check (char_length(body) between 1 and 2000),
  constraint comments_status_check
    check (status in ('published', 'hidden'))
);

alter table public.comments enable row level security;

-- 帖子详情页公开评论（仅 published）
create index comments_post
  on public.comments (post_id, created_at)
  where status = 'published';

-- 我的评论
create index comments_author
  on public.comments (author_id, created_at desc);

create trigger comments_set_updated_at
  before update on public.comments
  for each row execute function public.set_updated_at();

comment on table public.comments is '平铺评论；发布即公开；作者停用后其评论按 profiles.status 自动不可见。';
comment on column public.comments.status is 'published/hidden；无审核中状态；客户端不能 insert/update，只能删除自己的评论。';
