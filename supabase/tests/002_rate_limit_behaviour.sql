-- 电创导航 · 成员社区
-- supabase/tests/002_rate_limit_behaviour.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §7.11、§7.12、§8.1、§8.5、§11.5
--
-- 用法：在已按 0001 → 0012 顺序应用迁移的 Supabase 测试库中执行
--       （SQL Editor 或 psql -f；本脚本不使用 pgTAP，`supabase test db` 不适用），
--       以能 SET ROLE 的角色运行（例如 postgres/SQL Editor 默认角色）。
-- 性质：整个脚本在事务内运行并以 ROLLBACK 结束，不创建 Auth 用户、不写入持久数据、
--       不连接任何云端实例。本版为 2026-11-24 dev 项目失败后的行数断言修正；
--       修正版已在 dev 项目复跑成功（用户确认 Success. No rows returned）。
--
-- 覆盖：
--   1. anon：三个布尔判定函数可执行且语义正确；公开列可读；私密/审计表不可读；
--      配额/限流/管理函数无 EXECUTE 权限；
--   2. authenticated（未获批、未建档）：无额外公开读权限；get_my_quota 返回空；
--      配额列不可读；不能改 status/配额、不能删帖；建草稿被拒绝；
--   3. service_role：consume_rate_limit 首次从 1 开始、恰好允许 p_limit 次、
--      第 p_limit+1 次返回 NULL；同一 key/window 只留 1 行且 count=p_limit；
--      不同 key/window 参数独立成行。
-- 说明：完整的 RLS 读写行为（approve/disable/作者过滤等）需要 Auth 测试用户与
--       测试项目 fixture，属于阶段 2/5 的验收，不在本脚本伪造。

begin;

-- ---------------------------------------------------------------------------
-- 1. anon
-- ---------------------------------------------------------------------------
-- 先由高权限会话写入 JWT claims，再切换角色，避免依赖 anon 能否设置自定义 GUC。
set local request.jwt.claim.role = 'anon';
set local request.jwt.claims = '{"role":"anon"}';
set local role anon;

do $$
begin
  if public.is_approved_member() then
    raise exception 'FAIL: anon 的 is_approved_member() 应为 false';
  end if;
  if public.is_admin() then
    raise exception 'FAIL: anon 的 is_admin() 应为 false';
  end if;
  if public.can_read_public_content() is not true then
    raise exception 'FAIL: anon 的 can_read_public_content() 应为 true';
  end if;

  -- 公开列可读（RLS 过滤后可能为空，这里只验证列权限与策略可求值）
  perform p.id, p.nickname from public.profiles p limit 1;
  perform po.id, po.title from public.posts po limit 1;
  perform a.id, a.file_name from public.attachments a limit 1;
  perform c.id, c.body from public.comments c limit 1;

  -- 私密表 / 审计表不可读
  begin
    perform 1 from public.profile_private limit 1;
    raise exception 'FAIL: anon 读取了 profile_private';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform 1 from public.admin_actions limit 1;
    raise exception 'FAIL: anon 读取了 admin_actions';
  exception when insufficient_privilege then
    null;
  end;

  -- 配额 / 上传 / 限流函数不可执行
  begin
    perform public.get_my_quota();
    raise exception 'FAIL: anon 执行了 get_my_quota()';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.reserve_upload(
      '00000000-0000-0000-0000-000000000000'::uuid,
      '00000000-0000-0000-0000-000000000000'::uuid,
      'post_file'::text,
      'u/00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-000000000000.png'::text,
      'test.png'::text,
      'image/png'::text,
      1::bigint,
      null::text
    );
    raise exception 'FAIL: anon 执行了 reserve_upload()';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.commit_upload(
      '00000000-0000-0000-0000-000000000000'::uuid,
      '00000000-0000-0000-0000-000000000000'::uuid
    );
    raise exception 'FAIL: anon 执行了 commit_upload()';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.release_upload(
      '00000000-0000-0000-0000-000000000000'::uuid,
      '00000000-0000-0000-0000-000000000000'::uuid,
      'failed'::text
    );
    raise exception 'FAIL: anon 执行了 release_upload()';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.consume_rate_limit('test:anon'::text, 1, 60);
    raise exception 'FAIL: anon 执行了 consume_rate_limit()';
  exception when insufficient_privilege then
    null;
  end;
end $$;

-- ---------------------------------------------------------------------------
-- 2. authenticated（未获批、未建档）
-- ---------------------------------------------------------------------------
reset role;
set local request.jwt.claim.role = 'authenticated';
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
set local role authenticated;

do $$
declare
  v_count integer;
begin
  if auth.uid() is distinct from '00000000-0000-0000-0000-000000000001'::uuid then
    raise exception 'FAIL: auth.uid() 未读到测试 claims';
  end if;
  if public.is_approved_member() then
    raise exception 'FAIL: 未建档的 authenticated 不应被判为 approved';
  end if;
  if public.is_admin() then
    raise exception 'FAIL: 普通 authenticated 不应被判为 admin';
  end if;
  if public.can_read_public_content() is not false then
    raise exception 'FAIL: 未获批登录态不应获得公开读权限（§8.1/§8.2 阅读语义）';
  end if;

  -- 未建档：本人配额查询返回空结果（不是报错，也不返回他人数据）
  -- 同时校验返回列名契约：used / reserved / limit
  perform q.used, q.reserved, q."limit" from public.get_my_quota() q;
  select count(*) into v_count from public.get_my_quota();
  if v_count <> 0 then
    raise exception 'FAIL: 未建档用户的 get_my_quota() 应返回空结果，实际 % 行', v_count;
  end if;

  -- 配额列不可读
  begin
    perform p.quota_bytes_used from public.profiles p limit 1;
    raise exception 'FAIL: authenticated 读取了 profiles.quota_bytes_used';
  exception when insufficient_privilege then
    null;
  end;

  -- 不能直接发布 / 删帖 / 改配额
  begin
    update public.posts set status = 'published' where false;
    raise exception 'FAIL: authenticated 有 posts.status 的 UPDATE 权限';
  exception when insufficient_privilege then
    null;
  end;

  begin
    delete from public.posts where false;
    raise exception 'FAIL: authenticated 有 posts 的 DELETE 权限';
  exception when insufficient_privilege then
    null;
  end;

  begin
    update public.profiles set quota_bytes_used = 0 where false;
    raise exception 'FAIL: authenticated 有 profiles.quota_bytes_used 的 UPDATE 权限';
  exception when insufficient_privilege then
    null;
  end;

  -- 未获批账号建草稿必须被 RLS WITH CHECK 拒绝（SQLSTATE 42501）。
  -- 若 RLS 放行，则只会在外键处失败；这里故意不捕获外键错误，避免掩盖 RLS 缺陷。
  begin
    insert into public.posts (author_id, type, title, status)
    values (auth.uid(), 'board', 'RLS 测试草稿', 'draft');
    raise exception 'FAIL: 未获批 authenticated 建草稿成功';
  exception when insufficient_privilege then
    null;
  end;

  -- 上传/配额函数不可执行
  begin
    perform public.reserve_upload(
      auth.uid(),
      null::uuid,
      'avatar'::text,
      'u/00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000000.png'::text,
      'avatar.png'::text,
      'image/png'::text,
      1::bigint,
      null::text
    );
    raise exception 'FAIL: authenticated 执行了 reserve_upload()';
  exception when insufficient_privilege then
    null;
  end;
end $$;

-- ---------------------------------------------------------------------------
-- 3. service_role：限流 off-by-one 与并发语义（单事务内串行调用）
-- ---------------------------------------------------------------------------
reset role;
set local request.jwt.claim.role = 'service_role';
set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;

do $$
declare
  v_key text := 'test:' || replace(gen_random_uuid()::text, '-', '');
  v_key2 text := 'test2:' || replace(gen_random_uuid()::text, '-', '');
  v_first integer;
  v_second integer;
  v_third integer;
  v_other integer;
  v_rows integer;
  v_count integer;
  v_window timestamptz;
  v_expected_window timestamptz;
begin
  v_first := public.consume_rate_limit(v_key, 2, 60);
  v_second := public.consume_rate_limit(v_key, 2, 60);
  v_third := public.consume_rate_limit(v_key, 2, 60);

  if v_first is distinct from 1 then
    raise exception 'FAIL: 首次限流计数应为 1，实际 %', v_first;
  end if;
  if v_second is distinct from 2 then
    raise exception 'FAIL: 第二次限流计数应为 2，实际 %', v_second;
  end if;
  if v_third is not null then
    raise exception 'FAIL: 第 3 次应超限并返回 NULL，实际 %', v_third;
  end if;

  -- 修正根因：0.8 计的是“行数”，不是 count 列的值。
  -- 同一 key + 同一 60s 窗口（同一事务内 now() 固定）三次调用应只命中 1 行，
  -- 该行 count=2；不是 2 行。不同窗口由主键 (key, window_start) 各自成行。
  select count(*) into v_rows
  from public.rate_counters rc
  where rc.key = v_key;

  if v_rows <> 1 then
    raise exception 'FAIL: 同一 key/同一窗口应只有 1 行计数，实际 % 行', v_rows;
  end if;

  select rc.count, rc.window_start
    into v_count, v_window
  from public.rate_counters rc
  where rc.key = v_key;

  if v_count is distinct from 2 then
    raise exception 'FAIL: 窗口行的 count 应为 2，实际 %', v_count;
  end if;

  v_expected_window := to_timestamp(
    (floor(extract(epoch from now()) / 60) * 60)::double precision
  );

  if v_window is distinct from v_expected_window then
    raise exception 'FAIL: window_start 未按 60s 对齐，实际 %，期望 %', v_window, v_expected_window;
  end if;

  -- 另一个 key + 90s 窗口：独立成行、首次从 1 开始，覆盖不同窗口参数的计数。
  v_other := public.consume_rate_limit(v_key2, 1, 90);

  if v_other is distinct from 1 then
    raise exception 'FAIL: 不同 key/90s 窗口首次计数应为 1，实际 %', v_other;
  end if;

  select count(*) into v_rows
  from public.rate_counters rc
  where rc.key = v_key2;

  if v_rows <> 1 then
    raise exception 'FAIL: 不同 key/90s 窗口应只有 1 行，实际 % 行', v_rows;
  end if;

  select rc.count, rc.window_start
    into v_count, v_window
  from public.rate_counters rc
  where rc.key = v_key2;

  if v_count is distinct from 1 then
    raise exception 'FAIL: 不同 key/90s 窗口 count 应为 1，实际 %', v_count;
  end if;

  v_expected_window := to_timestamp(
    (floor(extract(epoch from now()) / 90) * 90)::double precision
  );

  if v_window is distinct from v_expected_window then
    raise exception 'FAIL: 90s window_start 未按窗口对齐，实际 %，期望 %', v_window, v_expected_window;
  end if;

  -- 同一 key 的不同 window_start 由 PK(key, window_start) 各自成行；
  -- 单事务内 now() 固定，无法合法推进到下一窗口，故不在本脚本伪造跨窗口调用。
end $$;

rollback;

do $$
begin
  raise notice '002_rate_limit_behaviour: 通过（事务已回滚，未写入持久数据）';
end $$;
