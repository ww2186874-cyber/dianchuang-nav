-- 电创导航 · 成员社区
-- 0018_attachment_formats.sql
-- 依据：验收反馈「模型分类需要更多附件格式」+ docs/contracts/maintenance.md §C（本轮 S62）
--
-- 目标：帖子附件（kind='post_file'）支持 CAD/3D 打印/压缩包格式，单文件上限 50 → 100 MiB。
--   * 新增扩展名 → MIME 配对（DB 层与 _shared/attachment_policy.ts、前端 accept 三层一致）：
--       stl            model/stl
--       step / stp     application/step
--       iges / igs     model/iges
--       3mf            model/3mf
--       amf            application/x-amf
--       obj            model/obj
--       fcstd          application/x-freecad
--       scad           text/plain
--       gcode          text/plain
--       7z             application/x-7z-compressed
--     原有 jpg/jpeg/png/webp/pdf/zip 五档保持不变。
--   * attachments_size_range：1..104857600（100 MiB）；头像 2 MiB 约束（attachments_avatar_size）不动。
--
-- 回滚（down）：重建 0005 的 attachments_object_key_format / attachments_mime_type_check /
--   attachments_ext_matches_mime / attachments_size_range 四条约束（先删除新约束）。
--   回滚后：新格式附件行会违反约束（需先清理），新上传被 DB 拒绝。
--
-- 应用（dev）：supabase db query --remote=dlveuxllnuydzlpmzcqn --yes -f supabase/migrations/0018_attachment_formats.sql
-- 仅 dev（dianchuang-community-dev）；不碰生产、不改 Edge _shared。

alter table public.attachments drop constraint if exists attachments_object_key_format;
alter table public.attachments drop constraint if exists attachments_mime_type_check;
alter table public.attachments drop constraint if exists attachments_ext_matches_mime;
alter table public.attachments drop constraint if exists attachments_size_range;

-- 对象键格式：u/<owner uuid>/<attachment uuid>.<ext>
alter table public.attachments
  add constraint attachments_object_key_format
  check (object_key ~ '^u/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|pdf|zip|stl|step|stp|iges|igs|3mf|amf|obj|fcstd|scad|gcode|7z)$');

alter table public.attachments
  add constraint attachments_mime_type_check
  check (mime_type in (
    'image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/zip',
    'model/stl', 'application/step', 'model/iges', 'model/3mf', 'application/x-amf',
    'model/obj', 'application/x-freecad', 'text/plain', 'application/x-7z-compressed'
  ));

-- 对象键后缀与 MIME 必须一致（多对一：step/stp→application/step；iges/igs→model/iges；scad/gcode→text/plain）
alter table public.attachments
  add constraint attachments_ext_matches_mime
  check (
    (object_key ~ '\.(jpg|jpeg)$' and mime_type = 'image/jpeg')
    or (object_key ~ '\.png$' and mime_type = 'image/png')
    or (object_key ~ '\.webp$' and mime_type = 'image/webp')
    or (object_key ~ '\.pdf$' and mime_type = 'application/pdf')
    or (object_key ~ '\.zip$' and mime_type = 'application/zip')
    or (object_key ~ '\.stl$' and mime_type = 'model/stl')
    or (object_key ~ '\.(step|stp)$' and mime_type = 'application/step')
    or (object_key ~ '\.(iges|igs)$' and mime_type = 'model/iges')
    or (object_key ~ '\.3mf$' and mime_type = 'model/3mf')
    or (object_key ~ '\.amf$' and mime_type = 'application/x-amf')
    or (object_key ~ '\.obj$' and mime_type = 'model/obj')
    or (object_key ~ '\.fcstd$' and mime_type = 'application/x-freecad')
    or (object_key ~ '\.(scad|gcode)$' and mime_type = 'text/plain')
    or (object_key ~ '\.7z$' and mime_type = 'application/x-7z-compressed')
  );

-- 单文件上限 100 MiB（帖子附件）；头像另受 attachments_avatar_size 2 MiB 约束
alter table public.attachments
  add constraint attachments_size_range
  check (size_bytes between 1 and 104857600);