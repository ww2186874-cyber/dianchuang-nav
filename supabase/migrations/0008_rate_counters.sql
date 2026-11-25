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
