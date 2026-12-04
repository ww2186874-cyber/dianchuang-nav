-- 电创导航 · 成员社区
-- 0033_attachment_verified_columns.sql
-- 依据：docs/contracts/member-community.md §7.6、§9.3、§11.2、§11.3；
--       docs/contracts/maintenance.md G.1 K6（网络抖动降级）与 G.2 T16 / T13；S137。
--
-- 变更（仅 dev；prod 属上线轮，须用户另行批准）：
--   * attachments 新增正式 verified / verification_method 列，替代
--     declared_sha256 = 64×0 的临时哨兵；declared_sha256 回归「仅客户端声明」语义。
--       语义：
--         verified=true  + verification_method='head_range'
--           → 服务端 HEAD + Range magic 全部完成并通过；
--         verified=false + verification_method='degraded_upstream'
--           → K6 已接受边界：HEAD/Range 网络抖动降级，PostPolicy 仍锁 key/size/Content-Type；
--         verified=false + verification_method=null
--           → 未完成核验（reserved/uploading/verifying/failed/deleted 的常态）。
--   * ready 行必须落 verification_method（upload-complete 在 commit_upload 前写正式列）。
--   * 存量回填：ready 行（含历史哨兵行）归位；哨兵 declared_sha256 置 NULL。
--   * 不新增/不改数据库函数，不涉及 EXECUTE 授权变更；upload-complete 改动见同轮 Edge。
--
-- 应用（dev only）：
--   supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/migrations/0033_attachment_verified_columns.sql
-- 应用后核对：supabase/tests/011_attachment_verified_checks.sql。
--
-- 回滚（down；需先停写上传，prod 回滚须用户另行批准）：
--   begin;
--   alter table public.attachments drop constraint if exists attachments_ready_verification;
--   alter table public.attachments drop constraint if exists attachments_verification_consistent;
--   alter table public.attachments drop constraint if exists attachments_verification_method_check;
--   alter table public.attachments drop column if exists verification_method;
--   alter table public.attachments drop column if exists verified;
--   -- declared_sha256 的 64×0 哨兵不回填（它本来就不是真实声明）；
--   -- 同时需把 upload-complete 回退部署到 0032 版本。
--   commit;

begin;

alter table public.attachments
  add column verified boolean not null default false,
  add column verification_method text;

-- 1) 历史哨兵行：K6 降级标记 → 正式降级语义；declared_sha256 清空
update public.attachments
set verified = false,
    verification_method = 'degraded_upstream'
where status = 'ready'
  and declared_sha256 = repeat('0', 64);

update public.attachments
set declared_sha256 = null
where declared_sha256 = repeat('0', 64);

-- 2) 其余 ready 行：历史上完整走 HEAD + Range 核验
update public.attachments
set verified = true,
    verification_method = 'head_range'
where status = 'ready'
  and verification_method is null;

-- 3) 约束：ready 行必须有方法；verified 与方法一一对应；未核验仅允许 false/null
alter table public.attachments
  add constraint attachments_verification_method_check
  check (
    verification_method is null
    or verification_method in ('head_range', 'degraded_upstream')
  );

alter table public.attachments
  add constraint attachments_verification_consistent
  check (
    (
      verified = false
      and (verification_method is null or verification_method = 'degraded_upstream')
    )
    or (
      verified = true
      and verification_method = 'head_range'
    )
  );

alter table public.attachments
  add constraint attachments_ready_verification
  check (status <> 'ready' or verification_method is not null);

comment on column public.attachments.verified is
  'true=服务端 HEAD+Range magic 已通过；false=未核验或 K6 网络抖动降级（配合 verification_method 判定）。';
comment on column public.attachments.verification_method is
  'head_range=完整核验通过；degraded_upstream=K6 已接受的上游抖动降级；null=未完成核验。ready 行不得为 null。';
comment on column public.attachments.declared_sha256 is
  '仅客户端声明的 SHA-256；服务端不复核、不作为安全依据，也不承载校验状态（历史 64×0 哨兵已清除）。';

-- 让 PostgREST 立即感知新列（Edge 以 PATCH 写正式列前需要 schema cache）。
notify pgrst, 'reload schema';

commit;