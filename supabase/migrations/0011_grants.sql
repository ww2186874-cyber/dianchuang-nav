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
