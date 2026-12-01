-- 电创导航 · 测试种子清理（S65 模型 10 条 + S68 其他 10 条 + S69 工具 1 条 + 种子账号）
-- 依据：docs/contracts/maintenance.md K7 / S65 / S68
--
-- 用法（**需用户明确口令后才执行**；本文件只是备好的脚本，不要自动跑）：
--   supabase db query --remote=dlveuxllnuydzlpmzcqn --yes -f supabase/manual/seed_cleanup_s65_s68.sql
--
-- 覆盖范围：
--   * 账号 `联调测试M-9c58e3`（id 73e52077-e02a-423b-b142-8f3819c186f6）及其
--     21 条【示例】帖（10 条 model + 10 条 other + 1 条 tool）与全部附件行；
--   * 附件 OSS 对象不在此 SQL 内联删除（本轮 5 个对象）：由 `cleanup-uploads`（预留过期 20 分钟 + 定时）收敛，
--     如需立即清对象可在同一会话调用 upload-cancel / cleanup-uploads。
--
-- 顺序：先删 attachments / posts（posts 不级联删 attachments 之外的账号数据），
-- 再删 profile_private → profiles → auth.identities → auth.users。

begin;

delete from public.attachments
 where owner_id = '73e52077-e02a-423b-b142-8f3819c186f6';

delete from public.comments
 where author_id = '73e52077-e02a-423b-b142-8f3819c186f6';

delete from public.posts
 where author_id = '73e52077-e02a-423b-b142-8f3819c186f6';

delete from public.profile_private
 where user_id = '73e52077-e02a-423b-b142-8f3819c186f6';

delete from public.profiles
 where id = '73e52077-e02a-423b-b142-8f3819c186f6';

delete from auth.identities
 where user_id = '73e52077-e02a-423b-b142-8f3819c186f6';

delete from auth.users
 where id = '73e52077-e02a-423b-b142-8f3819c186f6';

-- 复核：三项都应为 0
select
  (select count(*) from public.posts where author_id = '73e52077-e02a-423b-b142-8f3819c186f6') as posts,
  (select count(*) from public.attachments where owner_id = '73e52077-e02a-423b-b142-8f3819c186f6') as attachments,
  (select count(*) from auth.users where id = '73e52077-e02a-423b-b142-8f3819c186f6') as users;

commit;