-- 电创导航 · 成员社区
-- 0015_cleanup_cron.sql
-- 依据：docs/contracts/member-community.md v1.2.0 §7.11、§7.12、§11.2、§12.2 #16、§14.3、§17 阶段 3
--
-- 阶段 3 的定时清理基线：
--   * pg_cron + pg_net 扩展；
--   * purge_rate_counters()：清理 30 天前的限流窗口；
--   * cleanup-uploads 的 cron.schedule 模板：每小时 :05 mode=expired、:35 mode=orphans，
--     两次均带 timeout_milliseconds := 30000；
--   * 令牌只存 Vault，模板本身不写任何真实 token/password。
--
-- 本文件不执行、不自动创建 Vault 条目；部署时先确认扩展可用，再按注释
-- 在 SQL Editor 中替换占位符并逐条执行。禁止把真实令牌提交进仓库。
--
-- 依赖前置：0008_rate_counters.sql 已安装；Edge secrets 已配置 CLEANUP_TOKEN、
-- OSS_*、SUPABASE_* 等；Edge 函数 cleanup-uploads 已部署且 verify_jwt=false。

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ---------------------------------------------------------------------------
-- 限流窗口清理（0015 本任务新增；security definer / 固定 search_path）
-- ---------------------------------------------------------------------------
create or replace function public.purge_rate_counters()
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_deleted bigint;
begin
  delete from public.rate_counters
  where window_start < now() - interval '30 days';

  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.purge_rate_counters() from public;
revoke all on function public.purge_rate_counters() from anon, authenticated;
grant execute on function public.purge_rate_counters() to service_role;

comment on function public.purge_rate_counters() is '清理 30 天前的 rate_counters 窗口；service_role only，由 pg_cron 调用。';

-- ---------------------------------------------------------------------------
-- Vault 令牌准备（只做示例与注释；不要提交真实值）
-- ---------------------------------------------------------------------------
-- 在 Supabase SQL Editor 中先创建两个 Vault secret，例如：
--   select vault.create_secret('https://<project-ref>.supabase.co',
--                              'community_project_url',
--                              '用于 cleanup-uploads 的项目 URL');
--   select vault.create_secret('<cleanup-token>',
--                              'cleanup_uploads_token',
--                              'cleanup-uploads 的 x-cleanup-token');
--
-- 注意：
--   * <project-ref> 与 <cleanup-token> 都是占位符，不写真实值；
--   * Edge Function 的 CLEANUP_TOKEN secret 必须与 Vault 中
--     cleanup_uploads_token 的值一致；
--   * 轮换时同时更新 Vault 与 Edge secret，旧令牌立即失效。

-- ---------------------------------------------------------------------------
-- 定时任务模板（未执行；确认 Vault secret 与函数部署后再取消注释）
-- ---------------------------------------------------------------------------
--
-- 每小时 :05 清理超时 reservation、failed/deleting（单轮预算，函数内部限流）。
-- select cron.schedule(
--   'cleanup-uploads-expired',
--   '5 * * * *',
--   $$
--   select net.http_post(
--     url := (
--       select decrypted_secret
--       from vault.decrypted_secrets
--       where name = 'community_project_url'
--     ) || '/functions/v1/cleanup-uploads',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'x-cleanup-token', (
--         select decrypted_secret
--         from vault.decrypted_secrets
--         where name = 'cleanup_uploads_token'
--       )
--     ),
--     body := jsonb_build_object('mode', 'expired'),
--     timeout_milliseconds := 30000
--   );
--   $$
-- );
--
-- 每小时 :35 做 u/ 前缀孤儿对象对账（单轮最多 1,000 个 key / 50 次删除）。
-- select cron.schedule(
--   'cleanup-uploads-orphans',
--   '35 * * * *',
--   $$
--   select net.http_post(
--     url := (
--       select decrypted_secret
--       from vault.decrypted_secrets
--       where name = 'community_project_url'
--     ) || '/functions/v1/cleanup-uploads',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'x-cleanup-token', (
--         select decrypted_secret
--         from vault.decrypted_secrets
--         where name = 'cleanup_uploads_token'
--       )
--     ),
--     body := jsonb_build_object('mode', 'orphans'),
--     timeout_milliseconds := 30000
--   );
--   $$
-- );
--
-- 每天清理一次过期限流窗口（时间避开整点清理）。
-- select cron.schedule(
--   'purge-rate-counters-daily',
--   '17 3 * * *',
--   $$
--   select public.purge_rate_counters();
--   $$
-- );
--
-- 运维核对（只读）：
--   select jobid, jobname, schedule, active from cron.job order by jobid;
--   select status, return_message, start_time from cron.job_run_details
--   order by start_time desc limit 20;

comment on extension pg_cron is '0015：Edge 清理与限流窗口清理由 pg_cron 调度；模板见本迁移注释。';
comment on extension pg_net is '0015：由 pg_cron 通过 pg_net 调用 cleanup-uploads。';