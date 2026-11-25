-- 电创导航 · 成员社区
-- supabase/manual/001_initial_install.sql
--
-- ⚠️  生成文件，请勿手改。
-- 来源（逐字合并，顺序固定）：
--   supabase/migrations/0001_init_helpers.sql … 0012_quota_functions.sql
--   supabase/tests/001_schema_contract_checks.sql
-- 依据：docs/contracts/member-community.md v1.1.2；生成日期：2026-11-24；
-- 本机无 PostgreSQL/Supabase CLI/Docker，SQL 尚未实际执行。
--
-- 用法：
--   1) 仅用于空的 Supabase 测试项目（不要用正式项目）；
--   2) SQL Editor 一次性执行本文件；或 psql -v ON_ERROR_STOP=1 -f supabase/manual/001_initial_install.sql；
--   3) 开头预检 7 表 / 11 函数 / 13 策略 / admin_actions_id_seq 均不存在，任一存在即中止；
--   4) 显式 BEGIN；按 0001→0012 原文合并，再执行 001 的全部目录级断言；
--   5) 全部成功才执行事务内 NOTIFY pgrst,'reload schema' 与 COMMIT；任何错误使事务中止、不提交；
--   6) 不包含 tests/002 的角色/事务测试；不含真实数据、密钥、云资源。
--
-- 注意：本脚本只使用一次性的空测试库；失败后请新建/重建测试项目，不要在半套状态上重跑。

-- ---------------------------------------------------------------------------
-- 预检：空库门禁（不得用 IF NOT EXISTS 吞掉半套状态）
-- ---------------------------------------------------------------------------
do $$
declare
  v_existing text;
begin
  select string_agg(t.name, ', ' order by t.name)
    into v_existing
  from (values
    ('profiles'), ('profile_private'), ('posts'), ('attachments'),
    ('comments'), ('admin_actions'), ('rate_counters')
  ) as t(name)
  where to_regclass('public.' || t.name) is not null;

  if v_existing is not null then
    raise exception '安装中止：已存在表 %。本脚本要求空测试库，不得在半套状态上继续。', v_existing;
  end if;

  select string_agg(distinct p.proname::text, ', ' order by p.proname::text)
    into v_existing
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in (
      'set_updated_at', 'is_approved_member', 'is_admin', 'can_read_public_content',
      'get_my_quota', 'consume_rate_limit', 'reserve_upload', 'commit_upload', 'release_upload',
      'prevent_unsafe_post_delete', 'prevent_unsafe_profile_delete'
    );

  if v_existing is not null then
    raise exception '安装中止：已存在函数 %。请使用空测试库或先人工清理。', v_existing;
  end if;

  select string_agg(p.policyname::text, ', ' order by p.policyname::text)
    into v_existing
  from pg_policies p
  where p.schemaname = 'public'
    and p.policyname in (
      'profiles_select_public', 'profiles_select_self', 'profiles_update_self',
      'private_select_self',
      'posts_select_published', 'posts_select_own', 'posts_insert_draft', 'posts_update_draft',
      'attachments_select_public', 'attachments_select_own',
      'comments_select_published', 'comments_select_own', 'comments_delete_own'
    );

  if v_existing is not null then
    raise exception '安装中止：已存在策略 %。请使用空测试库或先人工清理。', v_existing;
  end if;

  if to_regclass('public.admin_actions_id_seq') is not null then
    raise exception '安装中止：已存在 admin_actions_id_seq。请使用空测试库或先人工清理。';
  end if;
end $$;

begin;

-- ============================================================================
-- source: supabase/migrations/0001_init_helpers.sql（逐字复制，勿手改；修改源文件后重新生成）
-- ============================================================================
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

-- ============================================================================
-- source: supabase/migrations/0002_profiles.sql（逐字复制，勿手改；修改源文件后重新生成）
-- ============================================================================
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

-- ============================================================================
-- source: supabase/migrations/0003_profile_private.sql（逐字复制，勿手改；修改源文件后重新生成）
-- ============================================================================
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

-- ============================================================================
-- source: supabase/migrations/0004_posts.sql（逐字复制，勿手改；修改源文件后重新生成）
-- ============================================================================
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

-- ============================================================================
-- source: supabase/migrations/0005_attachments.sql（逐字复制，勿手改；修改源文件后重新生成）
-- ============================================================================
-- 电创导航 · 成员社区
-- 0005_attachments.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §7.2、§7.6、§9.3、§11.1、§11.5、§11.6
--
-- 附件元数据公开（就绪后按 RLS），对象本体只存私有 OSS，不在此表。
-- 对象键只由服务端生成：u/<owner_uuid>/<attachment_uuid>.<ext>；客户端不得传入可写键。
-- 配额口径：
--   * size_bytes 单文件 1..52428800（50 MiB）；
--   * kind='avatar' 额外 ≤2097152（2 MiB，第一版技术默认，计入 500 MiB）；
--   * quota_settled=true 表示该行 size_bytes 已计入 profiles.quota_bytes_used，
--     删除结算时只对 true 的行扣一次；只允许 ready / deleting 行为 true。
-- 删除兜底：posts/profiles 的 BEFORE DELETE 触发器在仍有非 deleted 附件时拒绝删除，
-- 防止级联删除 attachments 行导致 object_key 丢失、OSS 对象无法定位。

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid references public.posts(id) on delete cascade,
  kind text not null,
  object_key text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null,
  quota_settled boolean not null default false,
  status text not null default 'reserved',
  upload_expires_at timestamptz,
  declared_sha256 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint attachments_kind_check
    check (kind in ('post_file', 'avatar')),
  -- 对象键格式：u/<owner uuid>/<attachment uuid>.<ext>
  constraint attachments_object_key_format
    check (object_key ~ '^u/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|pdf|zip)$'),
  -- 对象键第一段必须等于 owner_id，禁止把对象挂到其他成员前缀
  constraint attachments_object_key_owner
    check (
      split_part(object_key, '/', 1) = 'u'
      and split_part(object_key, '/', 2) = owner_id::text
    ),
  constraint attachments_file_name_length
    check (char_length(file_name) between 1 and 200),
  -- 原始文件名不得含路径分隔符（/ 或 \）；用 position + chr(92) 避免正则转义歧义
  constraint attachments_file_name_no_path
    check (position('/' in file_name) = 0 and position(chr(92) in file_name) = 0),
  constraint attachments_mime_type_check
    check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/zip')),
  constraint attachments_size_range
    check (size_bytes between 1 and 52428800),
  constraint attachments_status_check
    check (status in ('reserved', 'uploading', 'verifying', 'ready', 'failed', 'deleting', 'deleted')),
  -- 仅记录，服务端不复核，不作为安全依据
  constraint attachments_declared_sha256_format
    check (declared_sha256 is null or declared_sha256 ~ '^[0-9a-f]{64}$'),
  -- 头像必须不挂帖；帖子附件必须挂帖
  constraint attachments_kind_post
    check (
      (kind = 'avatar' and post_id is null)
      or (kind = 'post_file' and post_id is not null)
    ),
  -- 头像 2 MiB 技术默认
  constraint attachments_avatar_size
    check (kind <> 'avatar' or size_bytes <= 2097152),
  -- 对象键后缀与 MIME 必须一致
  constraint attachments_ext_matches_mime
    check (
      (object_key ~ '\.(jpg|jpeg)$' and mime_type = 'image/jpeg')
      or (object_key ~ '\.png$' and mime_type = 'image/png')
      or (object_key ~ '\.webp$' and mime_type = 'image/webp')
      or (object_key ~ '\.pdf$' and mime_type = 'application/pdf')
      or (object_key ~ '\.zip$' and mime_type = 'application/zip')
    ),
  -- 只有“已计入且尚未扣回”的行可为 true，防止 failed/deleted 行被误扣
  constraint attachments_settled_flag
    check (quota_settled = false or status in ('ready', 'deleting'))
);

alter table public.attachments enable row level security;

-- 只约束“可见头像”：reserved/uploading/verifying/deleting/failed 不参与，避免替换头像被旧行卡住。
create unique index attachments_one_ready_avatar
  on public.attachments (owner_id)
  where kind = 'avatar' and status = 'ready';

-- 帖子详情页附件列表（仅 ready）
create index attachments_post_ready
  on public.attachments (post_id, created_at)
  where status = 'ready';

create index attachments_owner_status
  on public.attachments (owner_id, status);

-- 清理：超时 reservation / 上传中
create index attachments_cleanup
  on public.attachments (status, upload_expires_at);

-- 清理：deleting / failed 重试
create index attachments_deleting
  on public.attachments (status, updated_at);

create trigger attachments_set_updated_at
  before update on public.attachments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 数据库防误删兜底（§7.2 / §11.6）
--   * security invoker：触发器以执行删除的角色权限运行，不使用 definer 提权；
--   * fixed search_path，只由 BEFORE DELETE 触发器调用，不向任何角色授 EXECUTE；
--   * posts：仍有 status<>'deleted' 的附件时拒绝删帖；
--   * profiles：仍有 status<>'deleted' 的附件时拒绝删成员（注销/级联同受此约束）。
--   * Auth 删除 auth.users 时，FK 级联以引用表 owner 身份执行，触发器随之以 owner 执行；
--     因此注销级联也能看到 attachments（该行为仍需在测试项目实测，本机未执行）。
--   全部附件进入 deleted 后，正常 post-delete / account-delete 流程才可删行；
--   此时 deleted 附件行可随 posts/profiles 级联清除（不承诺永久保留）。
-- ---------------------------------------------------------------------------
create or replace function public.prevent_unsafe_post_delete()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if exists (
    select 1
    from public.attachments a
    where a.post_id = old.id
      and a.status <> 'deleted'
  ) then
    raise exception 'STATE_CONFLICT';
  end if;
  return old;
end;
$$;

create or replace function public.prevent_unsafe_profile_delete()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if exists (
    select 1
    from public.attachments a
    where a.owner_id = old.id
      and a.status <> 'deleted'
  ) then
    raise exception 'STATE_CONFLICT';
  end if;
  return old;
end;
$$;

revoke all on function public.prevent_unsafe_post_delete() from public;
revoke all on function public.prevent_unsafe_post_delete() from anon, authenticated, service_role;
revoke all on function public.prevent_unsafe_profile_delete() from public;
revoke all on function public.prevent_unsafe_profile_delete() from anon, authenticated, service_role;

create trigger posts_prevent_unsafe_delete
  before delete on public.posts
  for each row execute function public.prevent_unsafe_post_delete();

create trigger profiles_prevent_unsafe_delete
  before delete on public.profiles
  for each row execute function public.prevent_unsafe_profile_delete();

comment on function public.prevent_unsafe_post_delete() is 'BEFORE DELETE posts 兜底：仍有非 deleted 附件时拒绝删除，防止级联丢 object_key；仅触发器调用。';
comment on function public.prevent_unsafe_profile_delete() is 'BEFORE DELETE profiles 兜底：仍有非 deleted 附件时拒绝删除，防止注销流程级联丢 object_key；仅触发器调用。';

comment on table public.attachments is '附件元数据；对象键不授权客户端读取，对象本体只在私有 OSS，经签名 URL 下载。';
comment on column public.attachments.object_key is '服务端生成的对象键；不授权客户端 select；删除前必须保留到 OSS 对象删除成功。';
comment on column public.attachments.quota_settled is 'true 表示 size_bytes 已计入 profiles.quota_bytes_used；只允许 ready/deleting 为 true，删除结算时只扣一次。';
comment on column public.attachments.status is 'reserved/uploading/verifying/ready/failed/deleting/deleted；无 uploaded 过渡态；客户端无写权限。';
comment on column public.attachments.upload_expires_at is 'reservation 超时时间（默认 now()+20min）；ready 后清空。';

-- ============================================================================
-- source: supabase/migrations/0006_comments.sql（逐字复制，勿手改；修改源文件后重新生成）
-- ============================================================================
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

-- ============================================================================
-- source: supabase/migrations/0007_admin_actions.sql（逐字复制，勿手改；修改源文件后重新生成）
-- ============================================================================
-- 电创导航 · 成员社区
-- 0007_admin_actions.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §7.2、§7.10、§8.4、§15.4
--
-- 审计表 append-only：不建 RLS 策略、不授予任何客户端表/列权限（0011 统一 revoke），
-- 只允许 service role 写入；读取只经后续 admin-read 服务端函数（字段白名单 + 分页）。
-- 禁止写入：真实姓名、学号、联系方式、令牌、签名 URL、AK、完整文件内容；
-- reason 与 metadata 同样禁止（§7.10 / §15.4）。

create table public.admin_actions (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id uuid not null,
  reason text,
  request_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),

  constraint admin_actions_action_check
    check (action in (
      'account_approve',
      'account_reject',
      'account_disable',
      'account_enable',
      'account_delete',
      'password_reset_link',
      'post_hide',
      'post_restore',
      'post_feature',
      'post_unfeature',
      'post_delete',
      'comment_hide',
      'comment_restore',
      'comment_delete',
      'attachment_delete',
      'cleanup_run'
    )),
  constraint admin_actions_target_type_check
    check (target_type in ('profile', 'post', 'comment', 'attachment', 'system')),
  constraint admin_actions_reason_length
    check (reason is null or char_length(reason) <= 500),
  constraint admin_actions_request_id_length
    check (request_id is null or char_length(request_id) <= 64),
  constraint admin_actions_metadata_object
    check (jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 4096)
);

alter table public.admin_actions enable row level security;

-- 某目标的审计时间线
create index admin_actions_target
  on public.admin_actions (target_type, target_id, created_at desc);

-- 某管理员的操作时间线
create index admin_actions_actor
  on public.admin_actions (actor_user_id, created_at desc);

-- 按动作类型筛选
create index admin_actions_action
  on public.admin_actions (action, created_at desc);

comment on table public.admin_actions is '管理审计（append-only）；无 RLS 策略，客户端无任何权限，只经 admin-read 读取、service role 写入。';
comment on column public.admin_actions.metadata is '仅放非敏感上下文（如 from_status/to_status、被删附件数量）；禁止真名/学号/联系方式/令牌/签名 URL。';
comment on column public.admin_actions.reason is '管理动作原因；只写行为类别与必要上下文，禁止私密字段。';

-- ============================================================================
-- source: supabase/migrations/0008_rate_counters.sql（逐字复制，勿手改；修改源文件后重新生成）
-- ============================================================================
-- 电创导航 · 成员社区
-- 0008_rate_counters.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §7.2、§7.11、§7.12、§11.7
--
-- 限流计数表 + 原子递增函数。
--   * 复合主键 (key, window_start) 依赖冲突串行化，同一窗口并发不会超发；
--   * 首次命中从 1 开始，语义是“恰好允许 p_limit 次，第 p_limit+1 次拒绝”；
--   * key 由 Edge Function 计算（如 <rule>:<dimension>、IP 经 HMAC 后的窗口键），
--     原始 IP 不入库、不写日志；
--   * 函数只授 service_role；清理由后续 0013_cleanup_cron.sql 的 purge_rate_counters() 负责，
--     0013 与 purge_rate_counters() 顺延到 Edge/OSS/Vault 就绪后的阶段 3。

create table public.rate_counters (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 0,

  constraint rate_counters_pkey
    primary key (key, window_start),
  constraint rate_counters_key_length
    check (char_length(key) <= 120),
  constraint rate_counters_count_nonneg
    check (count >= 0)
);

alter table public.rate_counters enable row level security;

-- 供 0013 清理窗口键（delete ... where window_start < now() - interval '30 days'）
create index rate_counters_window_start
  on public.rate_counters (window_start);

-- 原子消耗一次配额：返回本次计数；返回 NULL 表示第 p_limit+1 次、已超限。
-- 并发：INSERT ... ON CONFLICT DO UPDATE 由主键冲突串行化；
--       WHERE 不成立时语句不更新、RETURNING 无行，因此不会误放行。
create or replace function public.consume_rate_limit(
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_window_start timestamptz;
  v_count integer;
begin
  if p_key is null or char_length(p_key) < 1 or char_length(p_key) > 120 then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_limit is null or p_limit < 1 then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_window_seconds is null or p_window_seconds < 1 then
    raise exception 'VALIDATION_FAILED';
  end if;

  -- 窗口按秒对齐：floor(epoch / 窗口秒) * 窗口秒
  v_window_start := to_timestamp(
    (floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds)::double precision
  );

  v_count := null;

  insert into public.rate_counters (key, window_start, count)
  values (p_key, v_window_start, 1)
  on conflict (key, window_start) do update
    set count = rate_counters.count + 1
    where rate_counters.count < p_limit
  returning count into v_count;

  return v_count;
end;
$$;

revoke all on function public.consume_rate_limit(text, integer, integer) from public;
revoke all on function public.consume_rate_limit(text, integer, integer) from anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;

comment on table public.rate_counters is '限流计数（不用于审计、不做长期保留）；无 RLS 策略，客户端无权限。';
comment on column public.rate_counters.key is '窗口键，形如 <rule>:<dimension>；IP 维度只存 HMAC 后的值，不存原始 IP。';
comment on function public.consume_rate_limit(text, integer, integer) is '原子限流（service_role only）：首次从 1 开始，允许恰好 p_limit 次，第 p_limit+1 次返回 NULL。';

-- ============================================================================
-- source: supabase/migrations/0009_profile_avatar_fk.sql（逐字复制，勿手改；修改源文件后重新生成）
-- ============================================================================
-- 电创导航 · 成员社区
-- 0009_profile_avatar_fk.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §7.2、§7.3、§9.3
--
-- 解决 profiles <-> attachments 双向引用：
--   * 0002 建 profiles 时不带头像列；
--   * 0005 建 attachments(owner_id -> profiles.id)；
--   * 本迁移最后用 ALTER TABLE 补 profiles.avatar_attachment_id -> attachments(id)。
-- 外键只保证引用有效；头像必须为 kind='avatar' 且 status='ready' 由 upload-complete
-- 的事务与 attachments_one_ready_avatar 唯一索引共同保证（数据库不加跨表 CHECK）。

alter table public.profiles
  add column avatar_attachment_id uuid null
    references public.attachments(id) on delete set null;

comment on column public.profiles.avatar_attachment_id is '头像附件；必须 kind=avatar 且 status=ready，由 upload-complete 事务保证；附件删除时置 NULL。';

-- ============================================================================
-- source: supabase/migrations/0010_rls_policies.sql（逐字复制，勿手改；修改源文件后重新生成）
-- ============================================================================
-- 电创导航 · 成员社区
-- 0010_rls_policies.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §8.1、§8.2、§8.4、§9
--
-- 本迁移逐条实现 §8.4 的策略清单；RLS 已在 0002–0008 建表时开启。
-- 重要边界：
--   * 不建任何管理员 RLS 策略：管理读只经后续 admin-read（service role + 字段白名单），
--     管理写只经 admin-review / admin-moderate 等 Edge Function；
--     profile_private 也不建管理员策略。
--   * posts 不建 DELETE 策略；attachments 与 profile_private 不建写策略；
--     comments 只建“本人删除”策略，不建 INSERT/UPDATE 策略。
--   * “未获批登录态无额外权限”：匿名可读公开内容；
--     持有效 JWT 但 pending/rejected/disabled/deleting 的账号不会因此获得额外公开读权限。

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

-- 公开资料：仅 approved 且昵称非空；匿名/获批成员可读。
create policy profiles_select_public
  on public.profiles
  for select
  to anon, authenticated
  using (
    status = 'approved'
    and nickname is not null
    and public.can_read_public_content()
  );

-- 本人读自己的申请状态/资料（含 pending/rejected/disabled/deleting）。
create policy profiles_select_self
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid());

-- 本人改允许的公开字段；可改列由 0011 列权限限制为 nickname/bio/direction/homepage_url。
-- 不能改 status / quota / avatar_attachment_id（列权限不授予）。
create policy profiles_update_self
  on public.profiles
  for update
  to authenticated
  using (id = auth.uid() and public.is_approved_member())
  with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- profile_private（只建本人读；管理员不建策略）
-- ---------------------------------------------------------------------------

create policy private_select_self
  on public.profile_private
  for select
  to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- posts
-- ---------------------------------------------------------------------------

-- 已发布内容：匿名/获批成员可读，且作者必须仍为 approved（第二道防线）。
create policy posts_select_published
  on public.posts
  for select
  to anon, authenticated
  using (
    status = 'published'
    and public.can_read_public_content()
    and exists (
      select 1
      from public.profiles au
      where au.id = author_id
        and au.status = 'approved'
    )
  );

-- 本人内容（含草稿/隐藏）；停用后 is_approved_member() 为 false，本人也看不到草稿。
create policy posts_select_own
  on public.posts
  for select
  to authenticated
  using (author_id = auth.uid() and public.is_approved_member());

-- 建草稿：作者必须是本人、状态只能是 draft、本人必须已获批。
create policy posts_insert_draft
  on public.posts
  for insert
  to authenticated
  with check (
    author_id = auth.uid()
    and status = 'draft'
    and public.is_approved_member()
  );

-- 改草稿：只能改自己的 draft；with check 保证不能把 status 改成非 draft。
-- 另由 0011 列权限只授予 title/summary/details 的 UPDATE，客户端不能改 status。
create policy posts_update_draft
  on public.posts
  for update
  to authenticated
  using (
    author_id = auth.uid()
    and status = 'draft'
    and public.is_approved_member()
  )
  with check (
    author_id = auth.uid()
    and status = 'draft'
  );

-- ---------------------------------------------------------------------------
-- attachments
-- ---------------------------------------------------------------------------

-- 公开附件元数据：ready 且（已发布帖的 post_file，或 approved 成员的头像）。
-- 不返回 object_key（0011 不授权该列）。
create policy attachments_select_public
  on public.attachments
  for select
  to anon, authenticated
  using (
    status = 'ready'
    and public.can_read_public_content()
    and (
      (
        kind = 'post_file'
        and exists (
          select 1
          from public.posts p
          where p.id = post_id
            and p.status = 'published'
        )
      )
      or (
        kind = 'avatar'
        and exists (
          select 1
          from public.profiles pr
          where pr.id = owner_id
            and pr.status = 'approved'
        )
      )
    )
  );

-- 本人全部附件（含草稿附件）；停用后不可见。
create policy attachments_select_own
  on public.attachments
  for select
  to authenticated
  using (owner_id = auth.uid() and public.is_approved_member());

-- 不建 INSERT/UPDATE/DELETE 策略：上传、核验、结算、删除全部经 Edge Function。
-- 客户端也不能直接删 posts（无 DELETE 策略 + 0011 不授权 DELETE）。

-- ---------------------------------------------------------------------------
-- comments
-- ---------------------------------------------------------------------------

-- 已发布评论：帖子仍 published，且评论作者仍 approved（停用后自动不可见）。
create policy comments_select_published
  on public.comments
  for select
  to anon, authenticated
  using (
    status = 'published'
    and public.can_read_public_content()
    and exists (
      select 1
      from public.posts p
      where p.id = post_id
        and p.status = 'published'
    )
    and exists (
      select 1
      from public.profiles au
      where au.id = author_id
        and au.status = 'approved'
    )
  );

-- 本人评论（含 hidden）；停用后本人也不可读。
create policy comments_select_own
  on public.comments
  for select
  to authenticated
  using (author_id = auth.uid() and public.is_approved_member());

-- 删自己的评论：需要仍已获批；停用后只能由管理员经 admin-moderate 删除。
create policy comments_delete_own
  on public.comments
  for delete
  to authenticated
  using (author_id = auth.uid() and public.is_approved_member());

-- ---------------------------------------------------------------------------
-- admin_actions / rate_counters
-- ---------------------------------------------------------------------------

-- 两表已开启 RLS，且故意不建任何策略：默认拒绝；只有 service role（bypassrls）可访问。
-- 管理读统一经 admin-read；限流只经 consume_rate_limit（service_role）。

-- ============================================================================
-- source: supabase/migrations/0011_grants.sql（逐字复制，勿手改；修改源文件后重新生成）
-- ============================================================================
-- 电创导航 · 成员社区
-- 0011_grants.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §8.5、§8.6、§12.3
--
-- 先 revoke all 再按需授权，保证默认最小权限。
-- 客户端角色只有以下能力：
--   * profiles：读公开列；本人可改 nickname/bio/direction/homepage_url；
--   * posts：读公开列；本人可建 draft（author_id/type/title/summary/details/status）
--            与改 draft 的 title/summary/details；没有 DELETE；
--   * attachments：只读元数据列（不含 object_key/quota_settled/upload_expires_at 等）；
--   * comments：只读；本人可 DELETE 自己的评论；没有 INSERT/UPDATE；
--   * profile_private：仅 authenticated 读列（RLS 只允许本人）；
--   * admin_actions / rate_counters：无任何权限。
-- 配额列不授权给任何客户端角色，只经 rpc/get_my_quota 返回本人。
-- 查询一律使用显式列清单（§12.3），不要 select=*，避免未来加列时默认泄露。
-- service_role 不依赖项目默认权限：七表显式授予所需 DML；admin_actions 只
-- select/insert（对 service_role 也 append-only），并单独授予 identity 序列权限。

revoke all on table public.profiles from anon, authenticated;
revoke all on table public.profile_private from anon, authenticated;
revoke all on table public.posts from anon, authenticated;
revoke all on table public.attachments from anon, authenticated;
revoke all on table public.comments from anon, authenticated;
revoke all on table public.admin_actions from anon, authenticated;
revoke all on table public.rate_counters from anon, authenticated;
revoke all on sequence public.admin_actions_id_seq from anon, authenticated;

-- profiles
grant select (id, nickname, avatar_attachment_id, bio, direction, homepage_url, status, created_at)
  on public.profiles to anon;

grant select (id, nickname, avatar_attachment_id, bio, direction, homepage_url, status, created_at)
  on public.profiles to authenticated;

grant update (nickname, bio, direction, homepage_url)
  on public.profiles to authenticated;

-- profile_private（RLS：仅本人；无管理员策略）
grant select (user_id, real_name, student_id, apply_note, contact, created_at, updated_at)
  on public.profile_private to authenticated;

-- posts
grant select (id, author_id, type, title, summary, details, status, is_featured, published_at, created_at, updated_at)
  on public.posts to anon;

grant select (id, author_id, type, title, summary, details, status, is_featured, published_at, created_at, updated_at)
  on public.posts to authenticated;

grant insert (author_id, type, title, summary, details, status)
  on public.posts to authenticated;

grant update (title, summary, details)
  on public.posts to authenticated;

-- attachments（无 insert/update/delete；object_key/quota_settled/upload_expires_at/declared_sha256 不授权）
grant select (id, owner_id, post_id, kind, file_name, mime_type, size_bytes, status, created_at)
  on public.attachments to anon;

grant select (id, owner_id, post_id, kind, file_name, mime_type, size_bytes, status, created_at)
  on public.attachments to authenticated;

-- comments（无 insert/update；delete 仅本人且已获批，由 RLS 限定）
grant select (id, post_id, author_id, body, status, created_at)
  on public.comments to anon;

grant select (id, post_id, author_id, body, status, created_at)
  on public.comments to authenticated;

grant delete on table public.comments to authenticated;

-- ---------------------------------------------------------------------------
-- service_role：显式授权，不依赖项目/默认权限
-- ---------------------------------------------------------------------------
-- 六张业务表所需的 DML（函数内部以属主执行，不依赖这些授权；Edge 直连查询/管理操作需要）。
revoke all on table public.profiles from service_role;
grant select, insert, update, delete on table public.profiles to service_role;

revoke all on table public.profile_private from service_role;
grant select, insert, update, delete on table public.profile_private to service_role;

revoke all on table public.posts from service_role;
grant select, insert, update, delete on table public.posts to service_role;

revoke all on table public.attachments from service_role;
grant select, insert, update, delete on table public.attachments to service_role;

revoke all on table public.comments from service_role;
grant select, insert, update, delete on table public.comments to service_role;

revoke all on table public.rate_counters from service_role;
grant select, insert, update, delete on table public.rate_counters to service_role;

-- 审计表对 service_role 也 append-only：只能读与插入，撤销 UPDATE/DELETE。
revoke all on table public.admin_actions from service_role;
grant select, insert on table public.admin_actions to service_role;

-- admin_actions.id 为 identity；插入需要序列权限。
revoke all on sequence public.admin_actions_id_seq from service_role;
grant usage, select on sequence public.admin_actions_id_seq to service_role;

-- admin_actions / rate_counters：不授予 anon/authenticated 任何表或列权限。

-- ============================================================================
-- source: supabase/migrations/0012_quota_functions.sql（逐字复制，勿手改；修改源文件后重新生成）
-- ============================================================================
-- 电创导航 · 成员社区
-- 0012_quota_functions.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §5.2、§7.12、§9.3、§11.2、§11.5、§11.6
--
-- 配额预留 / 结算 / 释放的 security definer 函数 + get_my_quota()。
--   * EXECUTE 矩阵（§7.12）：
--       get_my_quota()                    -> authenticated, service_role
--       reserve/commit/release_upload()   -> service_role only
--   * 三个配额函数只由 Edge Function 用 service role 调用；客户端不能直接改配额或预留。
--   * 所有函数 revoke PUBLIC 后再显式 grant；search_path 固定为 public, pg_temp。
--   * 业务异常用固定消息标记（VALIDATION_FAILED / FORBIDDEN / NOT_FOUND / STATE_CONFLICT /
--     QUOTA_EXCEEDED / FILE_TOO_LARGE / FILE_TYPE_UNSUPPORTED / INTERNAL）。
--     Edge Function 必须把它们映射为 §13 错误码，禁止把数据库原始消息/表名回传客户端。
--   * 本文件不提供任何管理员种子或提权函数。
--
-- 契约签名（v1.1.2 §7.12.1）：
--   get_my_quota() returns table (used bigint, reserved bigint, "limit" bigint)
--   reserve_upload(uuid, uuid, text, text, text, text, bigint, text) returns jsonb
--     -> { attachment: <attachments row>, quota: {used, reserved, limit} }
--   commit_upload(uuid, uuid) returns jsonb
--     -> { attachment: <attachments row>, quota: {...}, replaced_avatar_ids: [uuid] }
--   release_upload(uuid, uuid, text default 'failed') returns jsonb
--     -> { attachment: <attachments row>, quota: {...} }
--     p_target_status ∈ failed / deleting / deleted
--   * 重签：Edge 读取同一 attachment_id 行（status='uploading' 且未超时）重新生成 PostPolicy，
--     不得再次调用 reserve_upload，避免重复预留。

-- ---------------------------------------------------------------------------
-- 本人配额查询（auth.uid() 为空时返回空结果，由调用方映射 UNAUTHENTICATED）
-- ---------------------------------------------------------------------------
create or replace function public.get_my_quota()
returns table (used bigint, reserved bigint, "limit" bigint)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return;
  end if;

  return query
    select p.quota_bytes_used,
           p.quota_reserved_bytes,
           524288000::bigint
    from public.profiles p
    where p.id = v_uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- 预留：upload-init 的服务端事务（§11.2 第 1 步）
--   先 insert reservation，再锁 profiles 行，校验 used + reserved + size <= 500MiB，
--   然后 reserved += size、attachments.status = uploading。
--   配额不足直接抛 QUOTA_EXCEEDED，整个事务回滚（不会留下 reservation）。
-- ---------------------------------------------------------------------------
create or replace function public.reserve_upload(
  p_owner_id uuid,
  p_post_id uuid,
  p_kind text,
  p_object_key text,
  p_file_name text,
  p_mime_type text,
  p_size_bytes bigint,
  p_declared_sha256 text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c_quota_limit constant bigint := 524288000;
  v_attachment public.attachments;
  v_used bigint;
  v_reserved bigint;
begin
  if p_owner_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;

  -- 只允许 approved 成员预留
  if not exists (
    select 1
    from public.profiles p
    where p.id = p_owner_id
      and p.status = 'approved'
  ) then
    raise exception 'FORBIDDEN';
  end if;

  if p_kind is null or p_kind not in ('post_file', 'avatar') then
    raise exception 'VALIDATION_FAILED';
  end if;

  if p_size_bytes is null or p_size_bytes < 1 then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_size_bytes > 52428800 then
    raise exception 'FILE_TOO_LARGE';
  end if;
  if p_kind = 'avatar' and p_size_bytes > 2097152 then
    raise exception 'FILE_TOO_LARGE';
  end if;

  if p_mime_type is null
     or p_mime_type not in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/zip') then
    raise exception 'FILE_TYPE_UNSUPPORTED';
  end if;

  -- 归属：post_file 必须属于本人，且帖子处于 draft/published；头像不挂帖。
  if p_kind = 'post_file' then
    if p_post_id is null then
      raise exception 'VALIDATION_FAILED';
    end if;
    if not exists (
      select 1
      from public.posts po
      where po.id = p_post_id
        and po.author_id = p_owner_id
        and po.status in ('draft', 'published')
    ) then
      raise exception 'FORBIDDEN';
    end if;
  elsif p_post_id is not null then
    raise exception 'VALIDATION_FAILED';
  end if;

  insert into public.attachments (
    owner_id,
    post_id,
    kind,
    object_key,
    file_name,
    mime_type,
    size_bytes,
    quota_settled,
    status,
    upload_expires_at,
    declared_sha256
  ) values (
    p_owner_id,
    p_post_id,
    p_kind,
    p_object_key,
    p_file_name,
    p_mime_type,
    p_size_bytes,
    false,
    'reserved',
    now() + interval '20 minutes',
    p_declared_sha256
  )
  returning * into v_attachment;

  select p.quota_bytes_used, p.quota_reserved_bytes
    into v_used, v_reserved
  from public.profiles p
  where p.id = p_owner_id
  for update;

  if not found then
    -- 并发注销导致 profiles 行消失；抛错使整个事务回滚，不留下 reservation
    raise exception 'NOT_FOUND';
  end if;

  if v_used + v_reserved + p_size_bytes > c_quota_limit then
    raise exception 'QUOTA_EXCEEDED';
  end if;

  update public.profiles
    set quota_reserved_bytes = quota_reserved_bytes + p_size_bytes
    where id = p_owner_id;

  update public.attachments
    set status = 'uploading'
    where id = v_attachment.id
    returning * into v_attachment;

  return jsonb_build_object(
    'attachment', to_jsonb(v_attachment),
    'quota', jsonb_build_object(
      'used', v_used,
      'reserved', v_reserved + p_size_bytes,
      'limit', c_quota_limit
    )
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 结算：upload-complete 在 HEAD/Range 核验通过后调用（§11.2 第 3 步）
--   * 契约要求 Edge 在 HEAD/Range **之前**先做 `uploading -> verifying` 条件更新取得核验权；
--     本函数以 verifying 为正常输入。为防服务端漏做该步，也允许直接以 uploading 调用，
--     并在本事务内原子取得核验权（兜底）；两种路径都只会有一个事务完成结算。
--   * 先锁 profiles 行，再锁 attachments 行（与 §9.3 头像替换顺序一致）；
--   * 锁 profiles 后要求 status='approved'：disabled/deleting 账号不能完成上传或换头像；
--     清理/释放走 release_upload，不受此限制，保证注销与停用流程仍可收尾；
--   * 已 ready 幂等返回，不重复扣配额；
--   * 原子取得核验权 uploading -> verifying 后才允许结算；
--   * 头像：先把旧 ready 头像置 deleting（保留 quota_settled=true，待对象删除后
--     由 release_upload(..., 'deleted') 扣减），再把新头像置 ready 并写 profiles.avatar_attachment_id；
--   * 结算时 reserved -= size、used += size、quota_settled=true，全程同一事务。
-- 返回值 replaced_avatar_ids 供 Edge 在提交后删除旧 OSS 对象。
-- ---------------------------------------------------------------------------
create or replace function public.commit_upload(
  p_attachment_id uuid,
  p_owner_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c_quota_limit constant bigint := 524288000;
  v_attachment public.attachments;
  v_old_avatar_ids uuid[] := '{}'::uuid[];
  v_owner_status text;
  v_used bigint;
  v_reserved bigint;
begin
  if p_attachment_id is null or p_owner_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;

  select p.status, p.quota_bytes_used, p.quota_reserved_bytes
    into v_owner_status, v_used, v_reserved
  from public.profiles p
  where p.id = p_owner_id
  for update;

  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if v_owner_status <> 'approved' then
    raise exception 'FORBIDDEN';
  end if;

  select *
    into v_attachment
  from public.attachments a
  where a.id = p_attachment_id
    and a.owner_id = p_owner_id
  for update;

  if not found then
    raise exception 'NOT_FOUND';
  end if;

  -- 幂等：已 ready 直接返回，不重复扣减/计入
  if v_attachment.status = 'ready' then
    if not v_attachment.quota_settled then
      raise exception 'INTERNAL';
    end if;
    return jsonb_build_object(
      'attachment', to_jsonb(v_attachment),
      'quota', jsonb_build_object('used', v_used, 'reserved', v_reserved, 'limit', c_quota_limit),
      'replaced_avatar_ids', to_jsonb(v_old_avatar_ids)
    );
  end if;

  if v_attachment.status not in ('uploading', 'verifying') then
    raise exception 'STATE_CONFLICT';
  end if;

  -- 取得唯一核验权
  update public.attachments
    set status = 'verifying'
    where id = v_attachment.id
      and status in ('uploading', 'verifying')
    returning * into v_attachment;

  if not found then
    raise exception 'STATE_CONFLICT';
  end if;

  if v_attachment.quota_settled then
    raise exception 'INTERNAL';
  end if;

  -- 头像替换：旧 ready 头像先置 deleting（quota_settled 保持 true）
  if v_attachment.kind = 'avatar' then
    with replaced as (
      update public.attachments
        set status = 'deleting'
        where owner_id = p_owner_id
          and kind = 'avatar'
          and status = 'ready'
          and id <> v_attachment.id
        returning id
    )
    select coalesce(array_agg(id), '{}'::uuid[])
      into v_old_avatar_ids
    from replaced;
  end if;

  if v_reserved < v_attachment.size_bytes then
    raise exception 'INTERNAL';
  end if;

  -- 结算：reserved -> used；带上限条件，失败则整体回滚
  update public.profiles
    set quota_reserved_bytes = quota_reserved_bytes - v_attachment.size_bytes,
        quota_bytes_used = quota_bytes_used + v_attachment.size_bytes
    where id = p_owner_id
      and quota_reserved_bytes >= v_attachment.size_bytes;

  if not found then
    raise exception 'INTERNAL';
  end if;

  update public.attachments
    set status = 'ready',
        quota_settled = true,
        upload_expires_at = null
    where id = v_attachment.id
      and status = 'verifying'
    returning * into v_attachment;

  if not found then
    raise exception 'STATE_CONFLICT';
  end if;

  if v_attachment.kind = 'avatar' then
    update public.profiles
      set avatar_attachment_id = v_attachment.id
      where id = p_owner_id;
  end if;

  select p.quota_bytes_used, p.quota_reserved_bytes
    into v_used, v_reserved
  from public.profiles p
  where p.id = p_owner_id;

  return jsonb_build_object(
    'attachment', to_jsonb(v_attachment),
    'quota', jsonb_build_object('used', v_used, 'reserved', v_reserved, 'limit', c_quota_limit),
    'replaced_avatar_ids', to_jsonb(v_old_avatar_ids)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 释放：取消/失败/删除闭环中的配额结算（§9.3、§11.6）
--   p_target_status 语义：
--     'failed'   ：reserved/uploading/verifying -> failed，reserved -= size（不碰 used）；
--     'deleting' ：ready -> deleting，保留 quota_settled，暂不扣 used（先删 OSS 对象）；
--     'deleted'  ：deleting -> deleted（quota_settled=true 时 used -= size 且只扣一次）；
--                  failed -> deleted（从不扣 used）；reserved/uploading/verifying -> deleted
--                  （释放预留、不扣 used）；已 deleted 幂等返回。
--   * 禁止从 ready 直接置 deleted（必须先经 deleting，保证对象删除成功后才扣 used）。
--   * 扣减用 `where quota_bytes_used >= size` 守卫；无返回即整体回滚并抛 INTERNAL，
--     由 Edge 写审计，绝不留下“对象已删、配额未扣”的不一致。
-- ---------------------------------------------------------------------------
create or replace function public.release_upload(
  p_attachment_id uuid,
  p_owner_id uuid,
  p_target_status text default 'failed'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c_quota_limit constant bigint := 524288000;
  v_attachment public.attachments;
  v_used bigint;
  v_reserved bigint;
begin
  if p_attachment_id is null or p_owner_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_target_status is null
     or p_target_status not in ('failed', 'deleting', 'deleted') then
    raise exception 'VALIDATION_FAILED';
  end if;

  select p.quota_bytes_used, p.quota_reserved_bytes
    into v_used, v_reserved
  from public.profiles p
  where p.id = p_owner_id
  for update;

  if not found then
    raise exception 'NOT_FOUND';
  end if;

  select *
    into v_attachment
  from public.attachments a
  where a.id = p_attachment_id
    and a.owner_id = p_owner_id
  for update;

  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if v_attachment.status = 'deleted' then
    -- 幂等：已删除，不再改配额
    null;
  elsif p_target_status = 'deleting' then
    -- ready -> deleting：保留 quota_settled=true，等待对象删除后结算
    if v_attachment.status = 'deleting' then
      null;
    elsif v_attachment.status = 'ready' then
      update public.attachments
        set status = 'deleting'
        where id = v_attachment.id
        returning * into v_attachment;
    else
      raise exception 'STATE_CONFLICT';
    end if;
  elsif v_attachment.status in ('reserved', 'uploading', 'verifying') then
    -- 释放预留（从未计入 used，不扣 used）
    if v_attachment.quota_settled then
      raise exception 'INTERNAL';
    end if;

    update public.profiles
      set quota_reserved_bytes = quota_reserved_bytes - v_attachment.size_bytes
      where id = p_owner_id
        and quota_reserved_bytes >= v_attachment.size_bytes;

    if not found then
      raise exception 'INTERNAL';
    end if;

    update public.attachments
      set status = p_target_status,
          upload_expires_at = null
      where id = v_attachment.id
      returning * into v_attachment;
  elsif v_attachment.status = 'failed' then
    -- 从 failed 直接置 deleted（quota_settled=false，不扣 used）
    if p_target_status = 'deleted' then
      update public.attachments
        set status = 'deleted'
        where id = v_attachment.id
        returning * into v_attachment;
    end if;
  elsif v_attachment.status = 'deleting' then
    if p_target_status <> 'deleted' then
      raise exception 'STATE_CONFLICT';
    end if;

    if v_attachment.quota_settled then
      update public.profiles
        set quota_bytes_used = quota_bytes_used - v_attachment.size_bytes
        where id = p_owner_id
          and quota_bytes_used >= v_attachment.size_bytes;

      if not found then
        raise exception 'INTERNAL';
      end if;
    end if;

    update public.attachments
      set status = 'deleted',
          quota_settled = false
      where id = v_attachment.id
      returning * into v_attachment;
  else
    -- ready 必须先经 deleting；其他未列状态一律冲突
    raise exception 'STATE_CONFLICT';
  end if;

  select p.quota_bytes_used, p.quota_reserved_bytes
    into v_used, v_reserved
  from public.profiles p
  where p.id = p_owner_id;

  return jsonb_build_object(
    'attachment', to_jsonb(v_attachment),
    'quota', jsonb_build_object('used', v_used, 'reserved', v_reserved, 'limit', c_quota_limit)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- EXECUTE 授权（§7.12）
-- ---------------------------------------------------------------------------
revoke all on function public.get_my_quota() from public;
revoke all on function public.get_my_quota() from anon, authenticated;
grant execute on function public.get_my_quota() to authenticated, service_role;

revoke all on function public.reserve_upload(uuid, uuid, text, text, text, text, bigint, text) from public;
revoke all on function public.reserve_upload(uuid, uuid, text, text, text, text, bigint, text) from anon, authenticated;
grant execute on function public.reserve_upload(uuid, uuid, text, text, text, text, bigint, text) to service_role;

revoke all on function public.commit_upload(uuid, uuid) from public;
revoke all on function public.commit_upload(uuid, uuid) from anon, authenticated;
grant execute on function public.commit_upload(uuid, uuid) to service_role;

revoke all on function public.release_upload(uuid, uuid, text) from public;
revoke all on function public.release_upload(uuid, uuid, text) from anon, authenticated;
grant execute on function public.release_upload(uuid, uuid, text) to service_role;

comment on function public.get_my_quota() is '只按 auth.uid() 返回本人 {used,reserved,limit=524288000}；未登录/未建档返回空结果；anon 不授执行。';
comment on function public.reserve_upload(uuid, uuid, text, text, text, text, bigint, text) is '配额预留（service_role only）：insert reservation -> 锁 profiles -> 校验 500MiB -> reserved+=size -> status=uploading。';
comment on function public.commit_upload(uuid, uuid) is '上传结算（service_role only）：锁 profiles 后要求 owner approved；取得核验权、头像替换、reserved->used、quota_settled=true；已 ready 幂等。';
comment on function public.release_upload(uuid, uuid, text) is '配额释放（service_role only）：failed/deleting/deleted 三态闭环；used 只对 quota_settled=true 扣一次。';

-- ============================================================================
-- source: supabase/tests/001_schema_contract_checks.sql（逐字复制，勿手改；修改源文件后重新生成）
-- ============================================================================
-- 电创导航 · 成员社区
-- supabase/tests/001_schema_contract_checks.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §7、§8、§9.3、§11
--
-- 用法：在已按 0001 → 0012 顺序应用迁移的 Supabase 测试库中执行本脚本
--       （SQL Editor 或 psql -f；本脚本不使用 pgTAP，`supabase test db` 不适用）。
-- 性质：只读系统目录与权限函数，不写业务数据；任一检查失败会 raise exception 并中止。
-- 状态：本轮未在任何真实实例执行（本机无 PostgreSQL/Supabase CLI/Docker），
--       该脚本是留给阶段 2 测试项目的可执行验收脚本，不代表已验证。
--
-- 覆盖：
--   1. 7 张表存在且全部启用 RLS；
--   2. 契约点名的 CHECK/唯一约束（含 object_key owner 校验）、索引存在；
--   3. §8.4 策略名、命令、数量与“无管理员策略/无 posts DELETE 策略”；
--   4. 函数存在、security definer/invoker 标志、fixed search_path、PUBLIC 无 EXECUTE；
--   5. §7.12 的 anon/authenticated/service_role 执行矩阵；
--   6. §8.5 列权限（配额列/object_key/status 等不授权）与危险授权 absence；
--   7. service_role 七表显式 DML；admin_actions 对 service_role 也 append-only；
--   8. 双向引用（0009 后置头像外键）、级联动作、updated_at/防误删触发器、identity、无 parent_id/is_admin 列；
--   9. 关键状态约束定义（无 pending/reviewing/uploaded；50MiB/500MiB/2MiB；quota_settled 守卫；commit 要求 approved）。

-- ---------------------------------------------------------------------------
-- 1. 表与 RLS
-- ---------------------------------------------------------------------------
do $$
declare
  v_missing text;
begin
  select string_agg(t.name, ', ' order by t.name)
    into v_missing
  from (values
    ('profiles'), ('profile_private'), ('posts'), ('attachments'),
    ('comments'), ('admin_actions'), ('rate_counters')
  ) as t(name)
  where to_regclass('public.' || t.name) is null;

  if v_missing is not null then
    raise exception '契约检查失败：缺少表 %', v_missing;
  end if;

  select string_agg(t.name, ', ' order by t.name)
    into v_missing
  from (values
    ('profiles'), ('profile_private'), ('posts'), ('attachments'),
    ('comments'), ('admin_actions'), ('rate_counters')
  ) as t(name)
  join pg_class c on c.oid = to_regclass('public.' || t.name)
  where not c.relrowsecurity;

  if v_missing is not null then
    raise exception '契约检查失败：未启用 RLS 的表 %', v_missing;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. 约束与索引
-- ---------------------------------------------------------------------------
do $$
declare
  v_missing text;
begin
  select string_agg(e.tbl || '.' || e.conname, ', ' order by e.tbl, e.conname)
    into v_missing
  from (values
    ('profiles', 'profiles_status_check'),
    ('profiles', 'profiles_nickname_length'),
    ('profiles', 'profiles_bio_length'),
    ('profiles', 'profiles_direction_length'),
    ('profiles', 'profiles_homepage_scheme'),
    ('profiles', 'profiles_quota_cap'),
    ('profiles', 'profiles_status_approved_fields'),
    ('profile_private', 'profile_private_real_name_length'),
    ('profile_private', 'profile_private_student_id_format'),
    ('profile_private', 'profile_private_apply_note_length'),
    ('profile_private', 'profile_private_contact_length'),
    ('posts', 'posts_type_check'),
    ('posts', 'posts_title_length'),
    ('posts', 'posts_summary_length'),
    ('posts', 'posts_status_check'),
    ('posts', 'posts_published_at_required'),
    ('posts', 'posts_featured_requires_published'),
    ('posts', 'posts_details_object'),
    ('attachments', 'attachments_kind_check'),
    ('attachments', 'attachments_object_key_format'),
    ('attachments', 'attachments_object_key_owner'),
    ('attachments', 'attachments_object_key_key'),
    ('attachments', 'attachments_file_name_no_path'),
    ('attachments', 'attachments_mime_type_check'),
    ('attachments', 'attachments_size_range'),
    ('attachments', 'attachments_status_check'),
    ('attachments', 'attachments_kind_post'),
    ('attachments', 'attachments_avatar_size'),
    ('attachments', 'attachments_ext_matches_mime'),
    ('attachments', 'attachments_settled_flag'),
    ('comments', 'comments_body_length'),
    ('comments', 'comments_status_check'),
    ('admin_actions', 'admin_actions_action_check'),
    ('admin_actions', 'admin_actions_target_type_check'),
    ('admin_actions', 'admin_actions_reason_length'),
    ('admin_actions', 'admin_actions_request_id_length'),
    ('admin_actions', 'admin_actions_metadata_object'),
    ('rate_counters', 'rate_counters_pkey'),
    ('rate_counters', 'rate_counters_key_length'),
    ('rate_counters', 'rate_counters_count_nonneg')
  ) as e(tbl, conname)
  where not exists (
    select 1
    from pg_constraint c
    where c.conrelid = to_regclass('public.' || e.tbl)
      and c.conname = e.conname
  );

  if v_missing is not null then
    raise exception '契约检查失败：缺少约束 %', v_missing;
  end if;

  select string_agg(e.idx, ', ' order by e.idx)
    into v_missing
  from (values
    ('profiles_nickname_ci'),
    ('profiles_status_created'),
    ('posts_feed'),
    ('posts_feed_type'),
    ('posts_featured'),
    ('posts_author'),
    ('attachments_one_ready_avatar'),
    ('attachments_post_ready'),
    ('attachments_owner_status'),
    ('attachments_cleanup'),
    ('attachments_deleting'),
    ('comments_post'),
    ('comments_author'),
    ('admin_actions_target'),
    ('admin_actions_actor'),
    ('admin_actions_action'),
    ('rate_counters_window_start')
  ) as e(idx)
  where not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = e.idx
      and c.relkind = 'i'
  );

  if v_missing is not null then
    raise exception '契约检查失败：缺少索引 %', v_missing;
  end if;

  select string_agg(e.idx, ', ' order by e.idx)
    into v_missing
  from (values
    ('profiles_nickname_ci', true),
    ('attachments_one_ready_avatar', true),
    ('posts_feed', false),
    ('posts_feed_type', false),
    ('attachments_post_ready', false)
  ) as e(idx, uniq)
  where not exists (
    select 1
    from pg_index i
    join pg_class c on c.oid = i.indexrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = e.idx
      and i.indisunique = e.uniq
  );

  if v_missing is not null then
    raise exception '契约检查失败：索引唯一性不符 %', v_missing;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. RLS 策略：名称、命令、数量
-- ---------------------------------------------------------------------------
do $$
declare
  v_missing text;
begin
  select string_agg(e.tbl || '.' || e.pol, ', ' order by e.tbl, e.pol)
    into v_missing
  from (values
    ('profiles', 'profiles_select_public', 'SELECT'),
    ('profiles', 'profiles_select_self', 'SELECT'),
    ('profiles', 'profiles_update_self', 'UPDATE'),
    ('profile_private', 'private_select_self', 'SELECT'),
    ('posts', 'posts_select_published', 'SELECT'),
    ('posts', 'posts_select_own', 'SELECT'),
    ('posts', 'posts_insert_draft', 'INSERT'),
    ('posts', 'posts_update_draft', 'UPDATE'),
    ('attachments', 'attachments_select_public', 'SELECT'),
    ('attachments', 'attachments_select_own', 'SELECT'),
    ('comments', 'comments_select_published', 'SELECT'),
    ('comments', 'comments_select_own', 'SELECT'),
    ('comments', 'comments_delete_own', 'DELETE')
  ) as e(tbl, pol, cmd)
  where not exists (
    select 1
    from pg_policies p
    where p.schemaname = 'public'
      and p.tablename = e.tbl
      and p.policyname = e.pol
      and p.cmd = e.cmd
  );

  if v_missing is not null then
    raise exception '契约检查失败：缺少策略 %', v_missing;
  end if;

  select string_agg(
           e.tbl || '=' || coalesce(p.cnt, 0)::text || '（期望 ' || e.expected::text || '）',
           ', ' order by e.tbl
         )
    into v_missing
  from (values
    ('profiles', 3),
    ('profile_private', 1),
    ('posts', 4),
    ('attachments', 2),
    ('comments', 3),
    ('admin_actions', 0),
    ('rate_counters', 0)
  ) as e(tbl, expected)
  left join (
    select tablename, count(*)::integer as cnt
    from pg_policies
    where schemaname = 'public'
    group by tablename
  ) p on p.tablename = e.tbl
  where coalesce(p.cnt, 0) <> e.expected;

  if v_missing is not null then
    raise exception '契约检查失败：策略数量不符 %', v_missing;
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'posts' and cmd = 'DELETE'
  ) then
    raise exception '契约检查失败：posts 不应存在 DELETE 策略（客户端不能删帖）';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename in ('admin_actions', 'rate_counters')
  ) then
    raise exception '契约检查失败：admin_actions/rate_counters 不应存在任何策略（默认拒绝）';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. 函数：存在、security definer/invoker、fixed search_path、PUBLIC 无 EXECUTE
-- ---------------------------------------------------------------------------
do $$
declare
  v_missing text;
begin
  select string_agg(e.sig, ', ' order by e.sig)
    into v_missing
  from (values
    ('set_updated_at()', false),
    ('is_approved_member()', true),
    ('is_admin()', true),
    ('can_read_public_content()', true),
    ('get_my_quota()', true),
    ('consume_rate_limit(text,integer,integer)', true),
    ('reserve_upload(uuid,uuid,text,text,text,text,bigint,text)', true),
    ('commit_upload(uuid,uuid)', true),
    ('release_upload(uuid,uuid,text)', true),
    ('prevent_unsafe_post_delete()', false),
    ('prevent_unsafe_profile_delete()', false)
  ) as e(sig, secdef)
  where not exists (
    select 1
    from pg_proc p
    where p.oid = to_regprocedure('public.' || e.sig)
      and p.prosecdef = e.secdef
  );

  if v_missing is not null then
    raise exception '契约检查失败：缺少函数或 security definer/invoker 标志不符 %', v_missing;
  end if;

  -- 本项目的所有函数（含触发器函数）都必须固定 search_path
  select string_agg(p.oid::regprocedure::text, ', ' order by p.oid::regprocedure::text)
    into v_missing
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in (
      'set_updated_at', 'is_approved_member', 'is_admin', 'can_read_public_content',
      'get_my_quota', 'consume_rate_limit', 'reserve_upload', 'commit_upload', 'release_upload',
      'prevent_unsafe_post_delete', 'prevent_unsafe_profile_delete'
    )
    and (
      p.proconfig is null
      or not exists (
        select 1 from unnest(p.proconfig) cfg
        where cfg like 'search_path=%'
      )
    );

  if v_missing is not null then
    raise exception '契约检查失败：函数缺少 fixed search_path %', v_missing;
  end if;

  select string_agg(p.oid::regprocedure::text, ', ' order by p.oid::regprocedure::text)
    into v_missing
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in (
      'set_updated_at', 'is_approved_member', 'is_admin', 'can_read_public_content',
      'get_my_quota', 'consume_rate_limit', 'reserve_upload', 'commit_upload', 'release_upload',
      'prevent_unsafe_post_delete', 'prevent_unsafe_profile_delete'
    )
    and (
      p.proacl is null
      or exists (
        select 1 from aclexplode(p.proacl) acl
        where acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
      )
    );

  if v_missing is not null then
    raise exception '契约检查失败：PUBLIC 仍可执行函数 %', v_missing;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 5. §7.12 EXECUTE 矩阵
-- ---------------------------------------------------------------------------
do $$
declare
  v_fn text;
begin
  foreach v_fn in array array[
    'public.is_approved_member()',
    'public.is_admin()',
    'public.can_read_public_content()'
  ] loop
    if not has_function_privilege('anon', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：anon 缺少执行权 %', v_fn;
    end if;
    if not has_function_privilege('authenticated', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：authenticated 缺少执行权 %', v_fn;
    end if;
    if not has_function_privilege('service_role', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：service_role 缺少执行权 %', v_fn;
    end if;
  end loop;

  foreach v_fn in array array[
    'public.reserve_upload(uuid,uuid,text,text,text,text,bigint,text)',
    'public.commit_upload(uuid,uuid)',
    'public.release_upload(uuid,uuid,text)',
    'public.consume_rate_limit(text,integer,integer)'
  ] loop
    if has_function_privilege('anon', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：anon 不应执行 %', v_fn;
    end if;
    if has_function_privilege('authenticated', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：authenticated 不应执行 %', v_fn;
    end if;
    if not has_function_privilege('service_role', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：service_role 缺少执行权 %', v_fn;
    end if;
  end loop;

  if has_function_privilege('anon', 'public.get_my_quota()', 'EXECUTE') then
    raise exception '契约检查失败：anon 不应执行 get_my_quota()';
  end if;
  if not has_function_privilege('authenticated', 'public.get_my_quota()', 'EXECUTE') then
    raise exception '契约检查失败：authenticated 应可执行 get_my_quota()';
  end if;
  if not has_function_privilege('service_role', 'public.get_my_quota()', 'EXECUTE') then
    raise exception '契约检查失败：service_role 应可执行 get_my_quota()';
  end if;

  -- 触发器函数（set_updated_at / 防误删）仅由触发器调用，任何角色都不需要 EXECUTE
  foreach v_fn in array array[
    'public.set_updated_at()',
    'public.prevent_unsafe_post_delete()',
    'public.prevent_unsafe_profile_delete()'
  ] loop
    if has_function_privilege('anon', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：anon 不应执行 %', v_fn;
    end if;
    if has_function_privilege('authenticated', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：authenticated 不应执行 %', v_fn;
    end if;
    if has_function_privilege('service_role', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：service_role 不应直接执行触发器函数 %', v_fn;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 6. §8.5 列权限与危险授权 absence
-- ---------------------------------------------------------------------------
do $$
begin
  -- profiles：公开列可读；配额/审批时间/状态不可由客户端改
  if not has_column_privilege('anon', 'public.profiles', 'nickname', 'SELECT') then
    raise exception '契约检查失败：anon 应可读 profiles.nickname';
  end if;
  if has_column_privilege('anon', 'public.profiles', 'quota_bytes_used', 'SELECT') then
    raise exception '契约检查失败：anon 不应读 quota_bytes_used';
  end if;
  if has_any_column_privilege('anon', 'public.profiles', 'UPDATE') then
    raise exception '契约检查失败：anon 不应有 profiles UPDATE';
  end if;
  if has_table_privilege('authenticated', 'public.profiles', 'INSERT') then
    raise exception '契约检查失败：authenticated 不应 INSERT profiles';
  end if;
  if not has_column_privilege('authenticated', 'public.profiles', 'nickname', 'UPDATE') then
    raise exception '契约检查失败：authenticated 应可改 profiles.nickname';
  end if;
  if has_column_privilege('authenticated', 'public.profiles', 'status', 'UPDATE') then
    raise exception '契约检查失败：authenticated 不应改 profiles.status';
  end if;
  if has_column_privilege('authenticated', 'public.profiles', 'avatar_attachment_id', 'UPDATE') then
    raise exception '契约检查失败：authenticated 不应改 profiles.avatar_attachment_id';
  end if;
  if has_column_privilege('authenticated', 'public.profiles', 'quota_bytes_used', 'SELECT') then
    raise exception '契约检查失败：authenticated 不应读 quota_bytes_used';
  end if;
  if has_column_privilege('authenticated', 'public.profiles', 'approved_at', 'SELECT') then
    raise exception '契约检查失败：authenticated 不应读 profiles.approved_at';
  end if;
  if has_table_privilege('authenticated', 'public.profiles', 'DELETE') then
    raise exception '契约检查失败：authenticated 不应 DELETE profiles';
  end if;

  -- profile_private：anon 完全不可读；authenticated 只有列级 SELECT
  if has_table_privilege('anon', 'public.profile_private', 'SELECT')
     or has_any_column_privilege('anon', 'public.profile_private', 'SELECT') then
    raise exception '契约检查失败：anon 不应读 profile_private';
  end if;
  if not has_column_privilege('authenticated', 'public.profile_private', 'real_name', 'SELECT') then
    raise exception '契约检查失败：authenticated 应可读本人 profile_private 列';
  end if;
  if has_table_privilege('authenticated', 'public.profile_private', 'UPDATE')
     or has_any_column_privilege('authenticated', 'public.profile_private', 'INSERT') then
    raise exception '契约检查失败：authenticated 不应写 profile_private';
  end if;

  -- posts：可建/改草稿；不可改 status/published_at/is_featured；不可删
  if not has_column_privilege('anon', 'public.posts', 'title', 'SELECT') then
    raise exception '契约检查失败：anon 应可读 posts.title';
  end if;
  if has_any_column_privilege('anon', 'public.posts', 'INSERT') then
    raise exception '契约检查失败：anon 不应 INSERT posts';
  end if;
  if not has_column_privilege('authenticated', 'public.posts', 'title', 'UPDATE') then
    raise exception '契约检查失败：authenticated 应可改 posts.title';
  end if;
  if has_column_privilege('authenticated', 'public.posts', 'status', 'UPDATE') then
    raise exception '契约检查失败：authenticated 不应改 posts.status';
  end if;
  if has_column_privilege('authenticated', 'public.posts', 'published_at', 'UPDATE') then
    raise exception '契约检查失败：authenticated 不应改 posts.published_at';
  end if;
  if has_column_privilege('authenticated', 'public.posts', 'is_featured', 'UPDATE') then
    raise exception '契约检查失败：authenticated 不应改 posts.is_featured';
  end if;
  if not has_column_privilege('authenticated', 'public.posts', 'author_id', 'INSERT') then
    raise exception '契约检查失败：authenticated 应可 INSERT posts.author_id';
  end if;
  if has_table_privilege('authenticated', 'public.posts', 'DELETE') then
    raise exception '契约检查失败：authenticated 不应 DELETE posts';
  end if;

  -- attachments：只读元数据列；object_key/quota_settled 不授权；无写权限
  if not has_column_privilege('anon', 'public.attachments', 'file_name', 'SELECT') then
    raise exception '契约检查失败：anon 应可读 attachments.file_name';
  end if;
  if has_column_privilege('anon', 'public.attachments', 'object_key', 'SELECT')
     or has_column_privilege('authenticated', 'public.attachments', 'object_key', 'SELECT') then
    raise exception '契约检查失败：attachments.object_key 不应授权客户端';
  end if;
  if has_column_privilege('authenticated', 'public.attachments', 'quota_settled', 'SELECT') then
    raise exception '契约检查失败：attachments.quota_settled 不应授权客户端';
  end if;
  if has_table_privilege('authenticated', 'public.attachments', 'INSERT')
     or has_any_column_privilege('authenticated', 'public.attachments', 'UPDATE')
     or has_table_privilege('authenticated', 'public.attachments', 'DELETE') then
    raise exception '契约检查失败：authenticated 不应写 attachments';
  end if;

  -- comments：可读 + 本人的 DELETE；不可 insert/update
  if not has_column_privilege('anon', 'public.comments', 'body', 'SELECT') then
    raise exception '契约检查失败：anon 应可读 comments.body';
  end if;
  if not has_table_privilege('authenticated', 'public.comments', 'DELETE') then
    raise exception '契约检查失败：authenticated 应可 DELETE 自己的评论（RLS 限定）';
  end if;
  if has_table_privilege('authenticated', 'public.comments', 'INSERT')
     or has_any_column_privilege('authenticated', 'public.comments', 'UPDATE') then
    raise exception '契约检查失败：authenticated 不应 INSERT/UPDATE comments';
  end if;

  -- admin_actions / rate_counters：客户端完全无权限
  if has_any_column_privilege('anon', 'public.admin_actions', 'SELECT')
     or has_any_column_privilege('authenticated', 'public.admin_actions', 'SELECT') then
    raise exception '契约检查失败：admin_actions 不应授权客户端';
  end if;
  if has_any_column_privilege('anon', 'public.rate_counters', 'SELECT')
     or has_any_column_privilege('authenticated', 'public.rate_counters', 'SELECT') then
    raise exception '契约检查失败：rate_counters 不应授权客户端';
  end if;
  if has_table_privilege('authenticated', 'public.admin_actions', 'INSERT')
     or has_table_privilege('authenticated', 'public.rate_counters', 'INSERT') then
    raise exception '契约检查失败：authenticated 不应写审计/限流表';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 6b. v1.1.2：service_role 七表显式 DML；admin_actions 对 service_role 也 append-only
-- ---------------------------------------------------------------------------
do $$
declare
  v_tbl text;
begin
  foreach v_tbl in array array[
    'profiles', 'profile_private', 'posts', 'attachments', 'comments', 'rate_counters'
  ] loop
    if not has_table_privilege('service_role', 'public.' || v_tbl, 'SELECT')
       or not has_table_privilege('service_role', 'public.' || v_tbl, 'INSERT')
       or not has_table_privilege('service_role', 'public.' || v_tbl, 'UPDATE')
       or not has_table_privilege('service_role', 'public.' || v_tbl, 'DELETE') then
      raise exception '契约检查失败：service_role 缺少 %.所需 DML', v_tbl;
    end if;
  end loop;

  -- 审计 append-only：service_role 只能 select/insert
  if not has_table_privilege('service_role', 'public.admin_actions', 'SELECT')
     or not has_table_privilege('service_role', 'public.admin_actions', 'INSERT') then
    raise exception '契约检查失败：service_role 应可 SELECT/INSERT admin_actions';
  end if;
  if has_table_privilege('service_role', 'public.admin_actions', 'UPDATE')
     or has_table_privilege('service_role', 'public.admin_actions', 'DELETE')
     or has_table_privilege('service_role', 'public.admin_actions', 'TRUNCATE') then
    raise exception '契约检查失败：admin_actions 对 service_role 也必须 append-only';
  end if;

  -- identity 序列：插入需要 USAGE，读取 nextval 需要 SELECT
  if not has_sequence_privilege('service_role', 'public.admin_actions_id_seq', 'USAGE')
     or not has_sequence_privilege('service_role', 'public.admin_actions_id_seq', 'SELECT') then
    raise exception '契约检查失败：service_role 缺少 admin_actions_id_seq 权限';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 7. 双向引用、级联动作、触发器、identity、禁止列
-- ---------------------------------------------------------------------------
do $$
declare
  v_missing text;
begin
  -- 0009 后置外键：profiles.avatar_attachment_id -> attachments，ON DELETE SET NULL
  if not exists (
    select 1
    from pg_constraint c
    where c.conrelid = 'public.profiles'::regclass
      and c.contype = 'f'
      and c.confrelid = 'public.attachments'::regclass
      and c.confdeltype = 'n'
      and pg_get_constraintdef(c.oid) like '%avatar_attachment_id%'
  ) then
    raise exception '契约检查失败：缺少 0009 后置头像外键，或删除动作不是 SET NULL';
  end if;

  -- attachments.owner_id -> profiles ON DELETE CASCADE
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.attachments'::regclass
      and conname = 'attachments_owner_id_fkey'
      and confrelid = 'public.profiles'::regclass
      and confdeltype = 'c'
  ) then
    raise exception '契约检查失败：attachments.owner_id 外键/级联不符';
  end if;

  -- attachments.post_id -> posts ON DELETE CASCADE
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.attachments'::regclass
      and conname = 'attachments_post_id_fkey'
      and confrelid = 'public.posts'::regclass
      and confdeltype = 'c'
  ) then
    raise exception '契约检查失败：attachments.post_id 外键/级联不符';
  end if;

  -- comments.post_id / comments.author_id -> 级联
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.comments'::regclass
      and conname = 'comments_post_id_fkey'
      and confrelid = 'public.posts'::regclass
      and confdeltype = 'c'
  ) then
    raise exception '契约检查失败：comments.post_id 外键/级联不符';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.comments'::regclass
      and conname = 'comments_author_id_fkey'
      and confrelid = 'public.profiles'::regclass
      and confdeltype = 'c'
  ) then
    raise exception '契约检查失败：comments.author_id 外键/级联不符';
  end if;

  -- profiles.id / profile_private.user_id -> auth.users 级联
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_id_fkey'
      and confrelid = 'auth.users'::regclass
      and confdeltype = 'c'
  ) then
    raise exception '契约检查失败：profiles.id 外键/级联不符';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profile_private'::regclass
      and conname = 'profile_private_user_id_fkey'
      and confrelid = 'auth.users'::regclass
      and confdeltype = 'c'
  ) then
    raise exception '契约检查失败：profile_private.user_id 外键/级联不符';
  end if;

  -- admin_actions.actor_user_id -> auth.users ON DELETE SET NULL
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.admin_actions'::regclass
      and conname = 'admin_actions_actor_user_id_fkey'
      and confrelid = 'auth.users'::regclass
      and confdeltype = 'n'
  ) then
    raise exception '契约检查失败：admin_actions.actor_user_id 外键/删除动作不符';
  end if;

  -- updated_at + 防误删触发器
  select string_agg(e.tbl || '.' || e.trg, ', ' order by e.tbl)
    into v_missing
  from (values
    ('profiles', 'profiles_set_updated_at'),
    ('profiles', 'profiles_prevent_unsafe_delete'),
    ('profile_private', 'profile_private_set_updated_at'),
    ('posts', 'posts_set_updated_at'),
    ('posts', 'posts_prevent_unsafe_delete'),
    ('attachments', 'attachments_set_updated_at'),
    ('comments', 'comments_set_updated_at')
  ) as e(tbl, trg)
  where not exists (
    select 1
    from pg_trigger t
    where t.tgrelid = to_regclass('public.' || e.tbl)
      and t.tgname = e.trg
      and not t.tgisinternal
      and t.tgenabled <> 'D'
  );

  if v_missing is not null then
    raise exception '契约检查失败：缺少 updated_at/防误删触发器 %', v_missing;
  end if;

  -- 头像列可空
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'avatar_attachment_id'
      and is_nullable = 'YES'
  ) then
    raise exception '契约检查失败：profiles.avatar_attachment_id 缺失或不是可空';
  end if;

  -- 管理员身份不得是 profiles 字段
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'is_admin'
  ) then
    raise exception '契约检查失败：profiles 不应存在 is_admin 列（管理员只来自 app_metadata）';
  end if;

  -- 评论必须平铺：不得有 parent_id
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'comments'
      and column_name = 'parent_id'
  ) then
    raise exception '契约检查失败：comments 不应存在 parent_id（第一版不做嵌套评论）';
  end if;

  -- admin_actions.id 必须是 identity
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'admin_actions'
      and column_name = 'id'
      and is_identity = 'YES'
  ) then
    raise exception '契约检查失败：admin_actions.id 应为 identity';
  end if;

  -- rate_counters 复合主键 (key, window_start)
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.rate_counters'::regclass
      and contype = 'p'
      and pg_get_constraintdef(oid) like '%key%'
      and pg_get_constraintdef(oid) like '%window_start%'
  ) then
    raise exception '契约检查失败：rate_counters 复合主键不符';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 8. 关键状态/配额约束的定义
-- ---------------------------------------------------------------------------
do $$
declare
  v_def text;
  v_action text;
begin
  -- posts.status 不得包含公开前审核状态
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.posts'::regclass and conname = 'posts_status_check';

  if v_def is null then
    raise exception '契约检查失败：缺少 posts_status_check';
  end if;
  if v_def ~* '(pending|reviewing|queued)' then
    raise exception '契约检查失败：posts.status 不得包含公开前审核状态：%', v_def;
  end if;
  if strpos(v_def, 'draft') = 0 or strpos(v_def, 'published') = 0 or strpos(v_def, 'hidden') = 0 then
    raise exception '契约检查失败：posts.status 枚举不完整：%', v_def;
  end if;

  -- comments.status 同样无审核中
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.comments'::regclass and conname = 'comments_status_check';

  if v_def is null or v_def ~* '(pending|reviewing|queued)' then
    raise exception '契约检查失败：comments.status 不应包含审核中状态：%', v_def;
  end if;
  if strpos(v_def, 'published') = 0 or strpos(v_def, 'hidden') = 0 then
    raise exception '契约检查失败：comments.status 枚举不完整：%', v_def;
  end if;

  -- 500 MiB 配额硬上限
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.profiles'::regclass and conname = 'profiles_quota_cap';

  if v_def is null or strpos(v_def, '524288000') = 0 then
    raise exception '契约检查失败：profiles_quota_cap 缺少 524288000：%', v_def;
  end if;

  -- details 对象 + 8 KiB
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.posts'::regclass and conname = 'posts_details_object';

  if v_def is null or strpos(v_def, 'jsonb_typeof') = 0 or strpos(v_def, '8192') = 0 then
    raise exception '契约检查失败：posts_details_object 不符：%', v_def;
  end if;

  -- published 必须有 published_at
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.posts'::regclass and conname = 'posts_published_at_required';

  if v_def is null or strpos(v_def, 'published_at') = 0 or strpos(v_def, 'published') = 0 then
    raise exception '契约检查失败：posts_published_at_required 不符：%', v_def;
  end if;

  -- 精选必须仍是 published
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.posts'::regclass and conname = 'posts_featured_requires_published';

  if v_def is null or strpos(v_def, 'is_featured') = 0 or strpos(v_def, 'published') = 0 then
    raise exception '契约检查失败：posts_featured_requires_published 不符：%', v_def;
  end if;

  -- 单文件 50 MiB / 头像 2 MiB
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass and conname = 'attachments_size_range';

  if v_def is null or strpos(v_def, '52428800') = 0 then
    raise exception '契约检查失败：attachments_size_range 缺少 52428800：%', v_def;
  end if;

  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass and conname = 'attachments_avatar_size';

  if v_def is null or strpos(v_def, '2097152') = 0 then
    raise exception '契约检查失败：attachments_avatar_size 缺少 2097152：%', v_def;
  end if;

  -- quota_settled 只允许 ready/deleting
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass and conname = 'attachments_settled_flag';

  if v_def is null or strpos(v_def, 'ready') = 0 or strpos(v_def, 'deleting') = 0 then
    raise exception '契约检查失败：attachments_settled_flag 不符：%', v_def;
  end if;

  -- 状态枚举：v1.1.2 移除 uploaded 死角
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass and conname = 'attachments_status_check';

  if v_def is null or strpos(v_def, 'uploaded') > 0 then
    raise exception '契约检查失败：attachments.status 不应包含 uploaded：%', v_def;
  end if;
  if strpos(v_def, 'reserved') = 0 or strpos(v_def, 'deleted') = 0 then
    raise exception '契约检查失败：attachments.status 枚举不完整：%', v_def;
  end if;

  -- 对象键第一段必须等于 owner_id
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass and conname = 'attachments_object_key_owner';

  if v_def is null
     or strpos(v_def, 'split_part') = 0
     or strpos(v_def, 'owner_id') = 0 then
    raise exception '契约检查失败：attachments_object_key_owner 不符：%', v_def;
  end if;

  -- 扩展名与 MIME 一致
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass and conname = 'attachments_ext_matches_mime';

  if v_def is null or strpos(v_def, 'image/jpeg') = 0 or strpos(v_def, 'application/zip') = 0 then
    raise exception '契约检查失败：attachments_ext_matches_mime 不符：%', v_def;
  end if;

  -- 头像/帖子附件归属
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass and conname = 'attachments_kind_post';

  if v_def is null
     or strpos(v_def, 'avatar') = 0
     or strpos(v_def, 'post_file') = 0
     or strpos(v_def, 'post_id') = 0 then
    raise exception '契约检查失败：attachments_kind_post 不符：%', v_def;
  end if;

  -- approved 必须有昵称与 approved_at
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.profiles'::regclass and conname = 'profiles_status_approved_fields';

  if v_def is null or strpos(v_def, 'approved_at') = 0 or strpos(v_def, 'nickname') = 0 then
    raise exception '契约检查失败：profiles_status_approved_fields 不符：%', v_def;
  end if;

  -- 学号格式
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.profile_private'::regclass and conname = 'profile_private_student_id_format';

  if v_def is null or strpos(v_def, 'A-Za-z0-9') = 0 then
    raise exception '契约检查失败：profile_private_student_id_format 不符：%', v_def;
  end if;

  -- 审计动作枚举 16 项
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.admin_actions'::regclass and conname = 'admin_actions_action_check';

  if v_def is null then
    raise exception '契约检查失败：缺少 admin_actions_action_check';
  end if;

  foreach v_action in array array[
    'account_approve', 'account_reject', 'account_disable', 'account_enable',
    'account_delete', 'password_reset_link',
    'post_hide', 'post_restore', 'post_feature', 'post_unfeature', 'post_delete',
    'comment_hide', 'comment_restore', 'comment_delete',
    'attachment_delete', 'cleanup_run'
  ] loop
    if strpos(v_def, v_action) = 0 then
      raise exception '契约检查失败：admin_actions.action 缺少 %', v_action;
    end if;
  end loop;

  -- 部分唯一索引/关键谓词
  select pg_get_indexdef('public.profiles_nickname_ci'::regclass) into v_def;
  if v_def is null
     or strpos(v_def, 'lower(nickname)') = 0
     or strpos(v_def, 'status = ''approved''') = 0 then
    raise exception '契约检查失败：profiles_nickname_ci 不是 approved 的 lower(nickname) 唯一索引：%', v_def;
  end if;

  select pg_get_indexdef('public.attachments_one_ready_avatar'::regclass) into v_def;
  if v_def is null
     or strpos(v_def, 'kind = ''avatar''') = 0
     or strpos(v_def, 'status = ''ready''') = 0 then
    raise exception '契约检查失败：attachments_one_ready_avatar 谓词不符：%', v_def;
  end if;

  select pg_get_indexdef('public.posts_feed'::regclass) into v_def;
  if v_def is null or strpos(v_def, 'status = ''published''') = 0 then
    raise exception '契约检查失败：posts_feed 不是 published 的部分索引：%', v_def;
  end if;

  select pg_get_indexdef('public.posts_featured'::regclass) into v_def;
  if v_def is null or strpos(v_def, 'is_featured') = 0 then
    raise exception '契约检查失败：posts_featured 谓词不符：%', v_def;
  end if;

  -- v1.1.2：commit_upload 在结算前要求 owner approved（静态检查函数定义；
  -- 真实停用/注销账号行为需要 Auth fixture，留待阶段 2/5 实测）
  select pg_get_functiondef('public.commit_upload(uuid,uuid)'::regprocedure) into v_def;
  if v_def is null
     or strpos(v_def, 'approved') = 0
     or strpos(v_def, 'FORBIDDEN') = 0 then
    raise exception '契约检查失败：commit_upload 缺少 owner approved 校验：%', v_def;
  end if;
end $$;

do $$
begin
  raise notice '001_schema_contract_checks (v1.1.2): 全部目录级检查通过（SQL 行为/RLS 实测仍需阶段 2 测试项目执行）';
end $$;

-- ---------------------------------------------------------------------------
-- 事务内 NOTIFY：仅在 COMMIT 成功后投递，要求 PostgREST 重新加载 schema
-- ---------------------------------------------------------------------------
notify pgrst, 'reload schema';

commit;
