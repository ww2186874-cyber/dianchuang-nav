-- 电创导航 · 成员社区（community）
-- 0001_init_helpers.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §5.2、§7.2、§7.12
--
-- 状态：SQL 草案（2026-11-24 编写），尚未在任何真实 Supabase 实例执行；
--       本轮只做静态检查，不代表已验证。
--
-- 约定：
--   1. 业务对象位于 public schema；扩展安装到 Supabase 自带的 extensions schema。
--   2. 所有 security definer 函数固定 search_path = public, pg_temp，并 schema 限定对象。
--   3. 所有函数创建后先 revoke PUBLIC，再按 §7.12 的 EXECUTE 矩阵显式授权。
--   4. 本迁移按 §7.2 早于 0002_profiles：is_approved_member() 因此使用 plpgsql。
--      SQL 函数会在创建时解析函数体，此时 public.profiles 尚不存在；plpgsql 首次调用才解析。
--      函数体只在 profiles 建好后才可能被调用（策略在 0010 创建）。
--   5. 本文件不创建任何管理员种子或提权函数（首个管理员见 §7.9，一次性控制台操作）。

create extension if not exists pgcrypto with schema extensions;

-- updated_at 统一维护；不需要任何客户端 EXECUTE 权限。
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- 当前 JWT 对应的账号是否已获批。
-- 只读 auth.uid() 与 public.profiles.status，返回布尔，不外泄行数据。
-- security definer 的原因：策略中查询 profiles 会触发 RLS 递归，必需由表属主执行。
create or replace function public.is_approved_member()
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_approved boolean;
begin
  if auth.uid() is null then
    return false;
  end if;

  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.status = 'approved'
  ) into v_approved;

  return coalesce(v_approved, false);
end;
$$;

-- 管理员身份只来自 Auth 的 app_metadata.role（服务端可写，用户不可自改）。
-- 数据库侧仅作兜底判定，当前不用于任何 RLS 策略；管理端点还必须在服务端实时校验
-- 本人 profiles.status='approved'（§7.9），不能只信 JWT 内的旧声明。
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

-- 公开内容阅读判定：匿名（anon）可读；已登录但未获批的账号不获得额外读权限。
create or replace function public.can_read_public_content()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(auth.role() = 'anon', false) or public.is_approved_member();
$$;

-- EXECUTE 授权基线（§7.12）：先回收 PUBLIC / 各角色，再显式授予。
revoke all on function public.set_updated_at() from public;
revoke all on function public.set_updated_at() from anon, authenticated, service_role;

revoke all on function public.is_approved_member() from public;
revoke all on function public.is_approved_member() from anon, authenticated, service_role;
grant execute on function public.is_approved_member() to anon, authenticated, service_role;

revoke all on function public.is_admin() from public;
revoke all on function public.is_admin() from anon, authenticated, service_role;
grant execute on function public.is_admin() to anon, authenticated, service_role;

revoke all on function public.can_read_public_content() from public;
revoke all on function public.can_read_public_content() from anon, authenticated, service_role;
grant execute on function public.can_read_public_content() to anon, authenticated, service_role;

comment on function public.is_approved_member() is '账号是否为 approved；只读 auth.uid() 与 profiles.status，返回布尔。';
comment on function public.is_admin() is '是否为管理员：仅读 auth.jwt().app_metadata.role；管理端点仍须实时校验本人 profiles.status=approved。';
comment on function public.can_read_public_content() is '匿名或已获批成员可读公开内容；待审/拒绝/停用/注销中登录态无额外读权限。';
