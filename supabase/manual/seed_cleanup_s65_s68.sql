-- 电创导航 · 测试种子清理（S65 模型 10 条 + S68 其他 10 条 + S69 工具 1 条 + 种子账号）
-- 依据：docs/contracts/maintenance.md K7 / S65 / S68 / S87
--
-- 用法（**需用户明确口令后才执行**；本文件只是备好的脚本，不要自动跑）：
--   supabase db query --remote=dlveuxllnuydzlpmzcqn --yes -f supabase/manual/seed_cleanup_s65_s68.sql
--
-- 覆盖范围：
--   * 账号 `联调测试M-9c58e3`（id 73e52077-e02a-423b-b142-8f3819c186f6）及其
--     21 条【示例】帖（10 条 model + 10 条 other + 1 条 tool）与全部附件行；
--   * 附件 OSS 对象不在此 SQL 内联删除（本轮 5 个对象）：行删除后成为孤儿，
--     由 `cleanup-uploads`（`cleanup-uploads-orphans` cron `:35`）收敛，
--     如需立即清对象可在同一会话调 upload-cancel / cleanup-uploads。
--
-- 顺序（S87 修正：原顺序会被两处 DB 守卫拦下）：
--   1. 工具帖先转 draft —— 否则 `_tool_attachment_guard()`（0022）在附件离开 ready 时
--      对「已发布 tool 帖」抛 TOOL_HTML_REQUIRED；
--   2. 附件标记 deleted 且 quota_settled=false —— `prevent_unsafe_post_delete()/profile`
--      （0005）要求删帖/删成员前已无 status<>'deleted' 的附件；
--      `attachments_settled_flag` 约束要求 deleted 行 quota_settled=false；
--   3. 再删 comments（作者=该账号）→ posts（级联清该帖评论；已核实他人评论 0）→ attachments 行；
--   4. 最后 profile_private → profiles → auth.identities → auth.users。

begin;

-- 1. 解除工具帖的「必须恰有 1 个 ready HTML 附件」约束（draft 不检查）
update public.posts
   set status = 'draft'
 where author_id = '73e52077-e02a-423b-b142-8f3819c186f6'
   and type = 'tool'
   and status = 'published';

-- 2. 附件进入 deleted（满足删帖/删成员前置）
update public.attachments
   set status = 'deleted',
       quota_settled = false
 where owner_id = '73e52077-e02a-423b-b142-8f3819c186f6';

-- 3. 内容行
delete from public.comments
 where author_id = '73e52077-e02a-423b-b142-8f3819c186f6';

delete from public.posts
 where author_id = '73e52077-e02a-423b-b142-8f3819c186f6';

delete from public.attachments
 where owner_id = '73e52077-e02a-423b-b142-8f3819c186f6';

-- 4. 账号
delete from public.profile_private
 where user_id = '73e52077-e02a-423b-b142-8f3819c186f6';

delete from public.profiles
 where id = '73e52077-e02a-423b-b142-8f3819c186f6';

delete from auth.identities
 where user_id = '73e52077-e02a-423b-b142-8f3819c186f6';

delete from auth.users
 where id = '73e52077-e02a-423b-b142-8f3819c186f6';

-- 复核：四项都应为 0
select
  (select count(*) from public.posts where author_id = '73e52077-e02a-423b-b142-8f3819c186f6') as posts,
  (select count(*) from public.attachments where owner_id = '73e52077-e02a-423b-b142-8f3819c186f6') as attachments,
  (select count(*) from public.profiles where id = '73e52077-e02a-423b-b142-8f3819c186f6') as profiles,
  (select count(*) from auth.users where id = '73e52077-e02a-423b-b142-8f3819c186f6') as users;

commit;