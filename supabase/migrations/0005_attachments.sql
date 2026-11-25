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
