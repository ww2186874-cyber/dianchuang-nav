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
