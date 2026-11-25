-- 电创导航 · 成员社区
-- 0003_profile_private.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §7.2、§7.4、§8.2、§8.4、§8.5、§15.3
--
-- 私密表：真实姓名、学号、申请备注、联系方式。
--   * 只建“本人可读”RLS 策略（0010 的 private_select_self）；
--   * 不建管理员 RLS 策略，管理员读取后续只经 admin-read（service role + 字段白名单）；
--   * 客户端没有 insert/update 权限，写入只经 account-apply / 管理员函数（服务端）；
--   * 私密字段不得出现在公开视图、公开 API、审计 metadata、错误 message 或日志。

create table public.profile_private (
  user_id uuid primary key references auth.users(id) on delete cascade,
  real_name text not null,
  student_id text not null,
  apply_note text,
  contact text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint profile_private_real_name_length
    check (char_length(real_name) between 2 and 40),
  constraint profile_private_student_id_format
    check (student_id ~ '^[A-Za-z0-9]{4,20}$'),
  constraint profile_private_apply_note_length
    check (apply_note is null or char_length(apply_note) <= 500),
  constraint profile_private_contact_length
    check (contact is null or char_length(contact) <= 120)
);

alter table public.profile_private enable row level security;

create trigger profile_private_set_updated_at
  before update on public.profile_private
  for each row execute function public.set_updated_at();

comment on table public.profile_private is '私密申请资料（真名/学号/备注/联系方式）；仅本人 RLS 可读，管理员只经 admin-read 服务端函数读取。';
comment on column public.profile_private.real_name is '真实姓名，禁止公开、禁止写入日志/审计 metadata/错误信息。';
comment on column public.profile_private.student_id is '学号，禁止公开、禁止用于展示/排序/搜索。';
comment on column public.profile_private.contact is '联系方式（用于线下转交密码重置链接），禁止公开。';
