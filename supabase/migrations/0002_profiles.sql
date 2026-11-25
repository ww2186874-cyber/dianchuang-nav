-- 电创导航 · 成员社区
-- 0002_profiles.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §7.2、§7.3、§8.5、§11.5
--
-- 注意：
--   1. 本迁移按 §7.2 不创建 avatar_attachment_id；该列与后置外键在 0009 添加。
--   2. 首管理员种子不在此迁移实现（§7.9）：由项目所有者用一次性受控操作
--      （Auth Admin API / 控制台）创建 Auth 用户并设置 app_metadata.role='admin'，
--      再写 profiles(status='approved', nickname, approved_at) 与 profile_private。
--      迁移中不提供任何可被匿名或客户端调用的提权/种子函数。

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  status text not null default 'pending',
  nickname text,
  bio text,
  direction text,
  homepage_url text,
  quota_bytes_used bigint not null default 0,
  quota_reserved_bytes bigint not null default 0,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint profiles_status_check
    check (status in ('pending', 'approved', 'rejected', 'disabled', 'deleting')),
  constraint profiles_nickname_length
    check (nickname is null or char_length(nickname) between 2 and 24),
  constraint profiles_bio_length
    check (bio is null or char_length(bio) <= 200),
  constraint profiles_direction_length
    check (direction is null or char_length(direction) <= 40),
  constraint profiles_homepage_scheme
    check (homepage_url is null or homepage_url ~ '^https://'),
  constraint profiles_quota_used_nonneg
    check (quota_bytes_used >= 0),
  constraint profiles_quota_reserved_nonneg
    check (quota_reserved_bytes >= 0),
  -- 500 MiB 硬上限（数据库兜底，函数内另有行锁事务校验）
  constraint profiles_quota_cap
    check (quota_bytes_used + quota_reserved_bytes <= 524288000),
  -- approved 必须有公开昵称与审批时间
  constraint profiles_status_approved_fields
    check (status <> 'approved' or (nickname is not null and approved_at is not null))
);

alter table public.profiles enable row level security;

-- 获批成员的昵称大小写不敏感唯一；非 approved 行不参与唯一性约束。
create unique index profiles_nickname_ci
  on public.profiles (lower(nickname))
  where status = 'approved';

-- 管理面板待审批列表：按状态 + 申请时间倒序。
create index profiles_status_created
  on public.profiles (status, created_at desc);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

comment on table public.profiles is '成员公开资料；RLS 只向匿名/获批成员暴露 approved 行，非 approved 行仅本人可见。';
comment on column public.profiles.quota_bytes_used is '已结算占用字节（只含 quota_settled=true 的附件）；不授权客户端列权限，只经 get_my_quota() 返回本人。';
comment on column public.profiles.quota_reserved_bytes is '上传中的预留字节；不授权客户端列权限。';
comment on column public.profiles.approved_at is '审批通过时间；status=approved 时必须非空。';
comment on column public.profiles.status is '账号状态：pending/approved/rejected/disabled/deleting；无公开前审核状态。';
