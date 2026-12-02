-- 电创导航 · 成员社区
-- supabase/tests/006_reports_appeals_checks.sql
-- 依据：S100「治理：举报 / 申诉全链路」，0028_reports_appeals.sql。
--
-- 用法（dev）：
--   supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/tests/006_reports_appeals_checks.sql
-- 性质：单事务自造夹具 + 断言 + rollback —— 真库真执行，但**不留任何数据**，
--       跑完 dev 基线与跑前一致（dc-test-* 只存在于本事务内）。
-- 覆盖：目录断言（表/列/约束/RLS 策略/授权/RPC 签名）、状态机、唯一约束、
--       联动 hide/unhide、RLS 拦截面（本人 / 他人 / 管理员 / 未获批）。
-- 说明：RPC 由 postgres（属主）调用，被测的是 RPC 内部逻辑；
--       RLS 一节显式 SET LOCAL ROLE + request.jwt.claims，测客户端角色真实拦截面。

begin;

-- ---------------------------------------------------------------------------
-- 一、目录断言
-- ---------------------------------------------------------------------------
do $$
declare
  v_oid oid;
  v_proc oid;
  v_def text;
  v_check text;
  v_config text[];
  v_policy record;
  v_count integer;
  v_expected text[];
begin
  if to_regclass('public.reports') is null or to_regclass('public.appeals') is null then
    raise exception 'FAIL: 缺少 public.reports / public.appeals';
  end if;

  select array_agg(column_name::text order by column_name) into v_expected
  from information_schema.columns
  where table_schema = 'public' and table_name = 'reports';
  if v_expected is distinct from array[
    'created_at', 'detail', 'handle_note', 'id', 'reason', 'reporter_id',
    'resolved_at', 'resolved_by', 'status', 'target_id', 'target_type'
  ]::text[] then
    raise exception 'FAIL: reports 列集合不符：%', v_expected;
  end if;

  select array_agg(column_name::text order by column_name) into v_expected
  from information_schema.columns
  where table_schema = 'public' and table_name = 'appeals';
  if v_expected is distinct from array[
    'appellant_id', 'created_at', 'id', 'note', 'reason', 'reviewed_at',
    'reviewed_by', 'status', 'target_id', 'target_type'
  ]::text[] then
    raise exception 'FAIL: appeals 列集合不符：%', v_expected;
  end if;

  -- RPC 签名 + security definer + search_path + jsonb + 执行权限
  foreach v_def in array array[
    'public.report_create(uuid,text,uuid,text,text)',
    'public.report_review(uuid,uuid,text,text,text)',
    'public.appeal_create(uuid,text,uuid,text)',
    'public.appeal_review(uuid,uuid,text,text,text)',
    'public.admin_dashboard_counts(uuid)'
  ]
  loop
    v_proc := to_regprocedure(v_def)::oid;
    if v_proc is null then
      raise exception 'FAIL: 缺少 RPC %', v_def;
    end if;
    if not exists (select 1 from pg_proc where oid = v_proc and prosecdef) then
      raise exception 'FAIL: % 必须 security definer', v_def;
    end if;
    select proconfig into v_config from pg_proc where oid = v_proc;
    if not (coalesce(v_config, array[]::text[]) @> array['search_path=public, pg_temp']) then
      raise exception 'FAIL: % 必须固定 search_path=public, pg_temp', v_def;
    end if;
    if not exists (select 1 from pg_proc where oid = v_proc and prorettype = 'jsonb'::regtype) then
      raise exception 'FAIL: % 必须返回 jsonb', v_def;
    end if;
    if has_function_privilege('anon', v_proc, 'EXECUTE') then
      raise exception 'FAIL: anon 不应能执行 %', v_def;
    end if;
    if has_function_privilege('authenticated', v_proc, 'EXECUTE') then
      raise exception 'FAIL: authenticated 不应能执行 %', v_def;
    end if;
    if not has_function_privilege('service_role', v_proc, 'EXECUTE') then
      raise exception 'FAIL: service_role 应能执行 %', v_def;
    end if;
  end loop;

  select prosrc into v_def from pg_proc
  where oid = to_regprocedure('public.report_create(uuid,text,uuid,text,text)')::oid;
  if position('_content_require_actor_approved' in v_def) = 0 then
    raise exception 'FAIL: report_create 缺少 approved 实时复核';
  end if;
  if position('reports_reporter_target_unique' in v_def) > 0 then
    raise exception 'FAIL: report_create 不应依赖约束名（用 unique_violation 兜底即可）';
  end if;

  select prosrc into v_def from pg_proc
  where oid = to_regprocedure('public.report_review(uuid,uuid,text,text,text)')::oid;
  if position('_content_require_admin' in v_def) = 0
     or position('admin_moderate' in v_def) = 0 then
    raise exception 'FAIL: report_review 缺少管理员复核或 hide 联动';
  end if;
  if position('report_uphold' in v_def) = 0 or position('report_dismiss' in v_def) = 0 then
    raise exception 'FAIL: report_review 缺少 report_uphold / report_dismiss 审计';
  end if;

  select prosrc into v_def from pg_proc
  where oid = to_regprocedure('public.appeal_create(uuid,text,uuid,text)')::oid;
  if position('_content_require_actor_approved' in v_def) = 0
     or position('''hidden''' in v_def) = 0 then
    raise exception 'FAIL: appeal_create 缺少 approved 复核或 hidden 前置条件';
  end if;

  select prosrc into v_def from pg_proc
  where oid = to_regprocedure('public.appeal_review(uuid,uuid,text,text,text)')::oid;
  if position('_content_require_admin' in v_def) = 0
     or position('admin_moderate' in v_def) = 0 then
    raise exception 'FAIL: appeal_review 缺少管理员复核或 restore 联动';
  end if;
  if position('appeal_approve' in v_def) = 0 or position('appeal_reject' in v_def) = 0 then
    raise exception 'FAIL: appeal_review 缺少 appeal_approve / appeal_reject 审计';
  end if;

  select prosrc into v_def from pg_proc
  where oid = to_regprocedure('public.admin_dashboard_counts(uuid)')::oid;
  if position('reports_pending' in v_def) = 0
     or position('appeals_pending' in v_def) = 0 then
    raise exception 'FAIL: admin_dashboard_counts 未含 reports_pending / appeals_pending';
  end if;

  -- 唯一约束
  select count(*) into v_count
  from pg_constraint c
  where c.conrelid = 'public.reports'::regclass
    and c.conname = 'reports_reporter_target_unique' and c.contype = 'u';
  if v_count <> 1 then
    raise exception 'FAIL: 缺少 reports_reporter_target_unique';
  end if;
  select count(*) into v_count
  from pg_constraint c
  where c.conrelid = 'public.appeals'::regclass
    and c.conname = 'appeals_target_unique' and c.contype = 'u';
  if v_count <> 1 then
    raise exception 'FAIL: 缺少 appeals_target_unique';
  end if;

  -- 审计枚举已扩展
  select pg_get_constraintdef(c.oid) into v_check
  from pg_constraint c
  where c.conrelid = 'public.admin_actions'::regclass
    and c.conname = 'admin_actions_action_check';
  if v_check is null
     or position('report_uphold' in v_check) = 0
     or position('report_dismiss' in v_check) = 0
     or position('appeal_approve' in v_check) = 0
     or position('appeal_reject' in v_check) = 0 then
    raise exception 'FAIL: admin_actions_action_check 未扩展举报/申诉动作';
  end if;

  select pg_get_constraintdef(c.oid) into v_check
  from pg_constraint c
  where c.conrelid = 'public.admin_actions'::regclass
    and c.conname = 'admin_actions_target_type_check';
  if v_check is null
     or position('report' in v_check) = 0
     or position('appeal' in v_check) = 0 then
    raise exception 'FAIL: admin_actions_target_type_check 未扩展 report / appeal';
  end if;

  -- RLS 策略：本人 insert/select + 管理员 all，各 3 条
  select count(*) into v_count
  from pg_policies
  where schemaname = 'public' and tablename = 'reports';
  if v_count <> 3 then
    raise exception 'FAIL: reports 应有 3 条 RLS 策略，实际 %', v_count;
  end if;
  select count(*) into v_count
  from pg_policies
  where schemaname = 'public' and tablename = 'appeals';
  if v_count <> 3 then
    raise exception 'FAIL: appeals 应有 3 条 RLS 策略，实际 %', v_count;
  end if;
  for v_policy in
    select policyname, cmd, roles::text[] as roles
    from pg_policies
    where schemaname = 'public' and tablename in ('reports', 'appeals')
  loop
    if v_policy.roles <> array['authenticated']::text[] then
      raise exception 'FAIL: 策略 % 只应授 authenticated：%', v_policy.policyname, v_policy.roles;
    end if;
    if v_policy.policyname not in (
      'reports_insert_own', 'reports_select_own', 'reports_admin_all',
      'appeals_insert_own', 'appeals_select_own', 'appeals_admin_all'
    ) then
      raise exception 'FAIL: 意外策略名 %', v_policy.policyname;
    end if;
  end loop;

  -- 授权面
  if has_table_privilege('anon', 'public.reports', 'SELECT')
     or has_table_privilege('anon', 'public.appeals', 'SELECT') then
    raise exception 'FAIL: anon 不应有 reports/appeals 任何表权限';
  end if;
  if not has_column_privilege('authenticated', 'public.reports', 'reporter_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.reports', 'status', 'UPDATE') then
    raise exception 'FAIL: authenticated 缺少 reports 的 insert/update 列权限';
  end if;
  if not has_column_privilege('authenticated', 'public.appeals', 'appellant_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.appeals', 'note', 'UPDATE') then
    raise exception 'FAIL: authenticated 缺少 appeals 的 insert/update 列权限';
  end if;
  if not has_table_privilege('service_role', 'public.reports', 'SELECT')
     or not has_table_privilege('service_role', 'public.appeals', 'SELECT') then
    raise exception 'FAIL: service_role 缺少 reports/appeals 读权限';
  end if;

  raise notice 'PASS: 0028 目录断言通过（2 表 + 6 策略 + 5 RPC + 审计枚举）';
end;
$$;

-- ---------------------------------------------------------------------------
-- 二、夹具（dc-test-*，全部随事务回滚）
-- ---------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data)
values
  ('00000000-0000-0000-0000-000000000000',
   '9f000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
   'dc-test-reporter@example.invalid', '{}'::jsonb),
  ('00000000-0000-0000-0000-000000000000',
   '9f000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated',
   'dc-test-author@example.invalid', '{}'::jsonb),
  ('00000000-0000-0000-0000-000000000000',
   '9f000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated',
   'dc-test-admin@example.invalid', '{"role":"admin"}'::jsonb),
  ('00000000-0000-0000-0000-000000000000',
   '9f000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated',
   'dc-test-other@example.invalid', '{}'::jsonb),
  ('00000000-0000-0000-0000-000000000000',
   '9f000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated',
   'dc-test-pending@example.invalid', '{}'::jsonb);

insert into public.profiles (id, status, nickname, approved_at)
values
  ('9f000000-0000-4000-8000-000000000001', 'approved', 'dc-test-reporter', now()),
  ('9f000000-0000-4000-8000-000000000002', 'approved', 'dc-test-author', now()),
  ('9f000000-0000-4000-8000-000000000003', 'approved', 'dc-test-admin', now()),
  ('9f000000-0000-4000-8000-000000000004', 'approved', 'dc-test-other', now()),
  ('9f000000-0000-4000-8000-000000000005', 'pending', 'dc-test-pending', null);

insert into public.posts (id, author_id, type, title, details, status, published_at)
values
  ('9f000000-0000-4000-8000-000000000010',
   '9f000000-0000-4000-8000-000000000002', 'board', 'dc-test 举报目标板卡',
   '{"function_desc":"dc-test"}'::jsonb, 'published', now()),
  ('9f000000-0000-4000-8000-000000000011',
   '9f000000-0000-4000-8000-000000000002', 'route', 'dc-test 申诉目标路线',
   '{"body":"dc-test 路线正文"}'::jsonb, 'published', now());

insert into public.comments (id, post_id, author_id, body, status)
values
  ('9f000000-0000-4000-8000-000000000020',
   '9f000000-0000-4000-8000-000000000010',
   '9f000000-0000-4000-8000-000000000002', 'dc-test 被举报评论', 'published');

-- ---------------------------------------------------------------------------
-- 三、状态机 / 唯一约束 / 联动 hide·unhide
-- ---------------------------------------------------------------------------
do $$
declare
  v_report1 uuid;
  v_report2 uuid;
  v_appeal1 uuid;
  v_appeal2 uuid;
  v_result jsonb;
  v_status text;
  v_count integer;
  v_base_reports integer;
  v_base_appeals integer;
begin
  /* S104 起 dev 有长期种子数据（dc-seed-*）：看板计数按「本测试相对基线的增量」断言。 */
  v_result := public.admin_dashboard_counts('9f000000-0000-4000-8000-000000000003');
  v_base_reports := (v_result ->> 'reports_pending')::integer;
  v_base_appeals := (v_result ->> 'appeals_pending')::integer;

  -- 1) 举报创建
  v_result := public.report_create(
    '9f000000-0000-4000-8000-000000000001', 'post',
    '9f000000-0000-4000-8000-000000000010', 'spam', '加我微信领资料'
  );
  v_report1 := (v_result ->> 'report_id')::uuid;
  if v_result ->> 'status' <> 'pending' then
    raise exception 'FAIL: report_create 应返回 pending';
  end if;

  -- 2) 同一人同一目标重复举报 → STATE_CONFLICT
  begin
    perform public.report_create(
      '9f000000-0000-4000-8000-000000000001', 'post',
      '9f000000-0000-4000-8000-000000000010', 'spam', null
    );
    raise exception 'FAIL: 重复举报未被拒绝';
  exception
    when others then
      if sqlerrm <> 'STATE_CONFLICT' then raise; end if;
  end;

  -- 3) 举报自己的内容 → FORBIDDEN
  begin
    perform public.report_create(
      '9f000000-0000-4000-8000-000000000002', 'post',
      '9f000000-0000-4000-8000-000000000010', 'spam', null
    );
    raise exception 'FAIL: 自举报未被拒绝';
  exception
    when others then
      if sqlerrm <> 'FORBIDDEN' then raise; end if;
  end;

  -- 4) 评论举报（他人）
  v_result := public.report_create(
    '9f000000-0000-4000-8000-000000000004', 'comment',
    '9f000000-0000-4000-8000-000000000020', 'inappropriate', null
  );
  v_report2 := (v_result ->> 'report_id')::uuid;

  -- 5) 非管理员不能处理举报
  begin
    perform public.report_review(
      '9f000000-0000-4000-8000-000000000001', v_report1, 'uphold', 'x', 'req-006'
    );
    raise exception 'FAIL: 非管理员处理举报未被拒绝';
  exception
    when others then
      if sqlerrm <> 'FORBIDDEN' then raise; end if;
  end;

  -- 6) 看板计数：本测试新增 2 条待处理举报（相对基线）
  v_result := public.admin_dashboard_counts('9f000000-0000-4000-8000-000000000003');
  if (v_result ->> 'reports_pending')::integer <> v_base_reports + 2 then
    raise exception 'FAIL: reports_pending 应比基线多 2（基线 %，实际 %）',
      v_base_reports, v_result ->> 'reports_pending';
  end if;
  if (v_result ->> 'appeals_pending')::integer <> v_base_appeals then
    raise exception 'FAIL: appeals_pending 应等于基线（%）', v_base_appeals;
  end if;

  -- 7) uphold → resolved 且联动隐藏帖子
  v_result := public.report_review(
    '9f000000-0000-4000-8000-000000000003', v_report1, 'uphold', '确认违规内容', 'req-006'
  );
  if v_result ->> 'status' <> 'resolved' or (v_result ->> 'hidden')::boolean is not true then
    raise exception 'FAIL: uphold 应 resolved 且 hidden=true：%', v_result;
  end if;
  select status into v_status from public.posts
  where id = '9f000000-0000-4000-8000-000000000010';
  if v_status <> 'hidden' then
    raise exception 'FAIL: uphold 后帖子应为 hidden，实际 %', v_status;
  end if;
  select count(*) into v_count from public.admin_actions
  where target_id = '9f000000-0000-4000-8000-000000000010'
    and action = 'post_hide' and actor_user_id = '9f000000-0000-4000-8000-000000000003';
  if v_count <> 1 then
    raise exception 'FAIL: uphold 未联动 post_hide 审计';
  end if;
  select count(*) into v_count from public.admin_actions
  where target_id = v_report1 and target_type = 'report' and action = 'report_uphold';
  if v_count <> 1 then
    raise exception 'FAIL: 缺少 report_uphold 审计';
  end if;

  -- 8) 已处理举报不可重复处理 → STATE_CONFLICT
  begin
    perform public.report_review(
      '9f000000-0000-4000-8000-000000000003', v_report1, 'dismiss', 'x', 'req-006'
    );
    raise exception 'FAIL: 重复处理举报未被拒绝';
  exception
    when others then
      if sqlerrm <> 'STATE_CONFLICT' then raise; end if;
  end;

  -- 9) 已隐藏内容不能再被举报 → NOT_FOUND
  begin
    perform public.report_create(
      '9f000000-0000-4000-8000-000000000004', 'post',
      '9f000000-0000-4000-8000-000000000010', 'spam', null
    );
    raise exception 'FAIL: 隐藏内容举报未被拒绝';
  exception
    when others then
      if sqlerrm <> 'NOT_FOUND' then raise; end if;
  end;

  -- 10) dismiss → rejected，内容不受影响
  v_result := public.report_review(
    '9f000000-0000-4000-8000-000000000003', v_report2, 'dismiss', '举报不成立', 'req-006'
  );
  if v_result ->> 'status' <> 'rejected' or (v_result ->> 'hidden')::boolean is not false then
    raise exception 'FAIL: dismiss 应 rejected 且 hidden=false：%', v_result;
  end if;
  select status into v_status from public.comments
  where id = '9f000000-0000-4000-8000-000000000020';
  if v_status <> 'published' then
    raise exception 'FAIL: dismiss 不应改动评论状态';
  end if;

  -- 11) 申诉：仅被隐藏内容作者
  begin
    perform public.appeal_create(
      '9f000000-0000-4000-8000-000000000001', 'post',
      '9f000000-0000-4000-8000-000000000010', '不是我发的'
    );
    raise exception 'FAIL: 非作者申诉未被拒绝';
  exception
    when others then
      if sqlerrm <> 'FORBIDDEN' then raise; end if;
  end;

  -- 12) 未隐藏内容不能申诉 → STATE_CONFLICT
  begin
    perform public.appeal_create(
      '9f000000-0000-4000-8000-000000000002', 'post',
      '9f000000-0000-4000-8000-000000000011', '先占位'
    );
    raise exception 'FAIL: 公开内容申诉未被拒绝';
  exception
    when others then
      if sqlerrm <> 'STATE_CONFLICT' then raise; end if;
  end;

  v_result := public.appeal_create(
    '9f000000-0000-4000-8000-000000000002', 'post',
    '9f000000-0000-4000-8000-000000000010', '内容合规，请恢复'
  );
  v_appeal1 := (v_result ->> 'appeal_id')::uuid;

  -- 13) 每目标一申诉 → STATE_CONFLICT
  begin
    perform public.appeal_create(
      '9f000000-0000-4000-8000-000000000002', 'post',
      '9f000000-0000-4000-8000-000000000010', '再来一次'
    );
    raise exception 'FAIL: 重复申诉未被拒绝';
  exception
    when others then
      if sqlerrm <> 'STATE_CONFLICT' then raise; end if;
  end;

  -- 14) 看板：本测试新增 1 条待处理申诉（相对基线）
  v_result := public.admin_dashboard_counts('9f000000-0000-4000-8000-000000000003');
  if (v_result ->> 'appeals_pending')::integer <> v_base_appeals + 1 then
    raise exception 'FAIL: appeals_pending 应比基线多 1（基线 %，实际 %）',
      v_base_appeals, v_result ->> 'appeals_pending';
  end if;

  -- 15) reject → rejected，内容维持隐藏
  v_result := public.appeal_review(
    '9f000000-0000-4000-8000-000000000003', v_appeal1, 'reject', '维持隐藏', 'req-006'
  );
  if v_result ->> 'status' <> 'rejected' then
    raise exception 'FAIL: appeal reject 应 rejected：%', v_result;
  end if;
  select status into v_status from public.posts
  where id = '9f000000-0000-4000-8000-000000000010';
  if v_status <> 'hidden' then
    raise exception 'FAIL: 申诉驳回不应恢复内容';
  end if;
  select count(*) into v_count from public.admin_actions
  where target_id = v_appeal1 and target_type = 'appeal' and action = 'appeal_reject';
  if v_count <> 1 then
    raise exception 'FAIL: 缺少 appeal_reject 审计';
  end if;

  -- 16) approve → approved 且联动恢复
  perform public.admin_moderate(
    '9f000000-0000-4000-8000-000000000003', 'post',
    '9f000000-0000-4000-8000-000000000011', 'hide', 'dc-test 隐藏', 'req-006'
  );
  v_result := public.appeal_create(
    '9f000000-0000-4000-8000-000000000002', 'post',
    '9f000000-0000-4000-8000-000000000011', '请恢复该路线'
  );
  v_appeal2 := (v_result ->> 'appeal_id')::uuid;

  v_result := public.appeal_review(
    '9f000000-0000-4000-8000-000000000003', v_appeal2, 'approve', '内容合规，恢复', 'req-006'
  );
  if v_result ->> 'status' <> 'approved' or (v_result ->> 'restored')::boolean is not true then
    raise exception 'FAIL: appeal approve 应 approved 且 restored=true：%', v_result;
  end if;
  select status into v_status from public.posts
  where id = '9f000000-0000-4000-8000-000000000011';
  if v_status <> 'published' then
    raise exception 'FAIL: approve 后内容应恢复 published，实际 %', v_status;
  end if;
  select count(*) into v_count from public.admin_actions
  where target_id = '9f000000-0000-4000-8000-000000000011'
    and action = 'post_restore' and actor_user_id = '9f000000-0000-4000-8000-000000000003';
  if v_count <> 1 then
    raise exception 'FAIL: approve 未联动 post_restore 审计';
  end if;
  select count(*) into v_count from public.admin_actions
  where target_id = v_appeal2 and target_type = 'appeal' and action = 'appeal_approve';
  if v_count <> 1 then
    raise exception 'FAIL: 缺少 appeal_approve 审计';
  end if;

  -- 17) 全部处置后回到基线
  v_result := public.admin_dashboard_counts('9f000000-0000-4000-8000-000000000003');
  if (v_result ->> 'reports_pending')::integer <> v_base_reports
     or (v_result ->> 'appeals_pending')::integer <> v_base_appeals then
    raise exception 'FAIL: 处置后看板应回到基线（reports %/% appeals %/%）：%',
      v_base_reports, v_result ->> 'reports_pending',
      v_base_appeals, v_result ->> 'appeals_pending', v_result;
  end if;

  raise notice 'PASS: 0028 状态机 / 唯一约束 / hide·unhide 联动断言通过';
end;
$$;

-- ---------------------------------------------------------------------------
-- 四、RLS 拦截面（客户端角色真实生效）
-- ---------------------------------------------------------------------------
-- 4.1 举报人：只看自己的举报；可再提交一条自己的；不能替别人提交
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"9f000000-0000-4000-8000-000000000001","role":"authenticated","app_metadata":{}}',
  true
);

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.reports;
  if v_count <> 1 then
    raise exception 'FAIL: 举报人应只看到自己的 1 条举报，实际 %', v_count;
  end if;

  insert into public.reports (reporter_id, target_type, target_id, reason, detail)
  values (
    '9f000000-0000-4000-8000-000000000001', 'comment',
    '9f000000-0000-4000-8000-000000000020', 'other', 'dc-test RLS 自举报'
  );

  begin
    insert into public.reports (reporter_id, target_type, target_id, reason)
    values (
      '9f000000-0000-4000-8000-000000000002', 'comment',
      '9f000000-0000-4000-8000-000000000020', 'spam'
    );
    raise exception 'FAIL: 替他人提交举报未被 RLS 拒绝';
  exception
    when insufficient_privilege then null;
  end;

  -- 申诉：不能以他人身份插入
  begin
    insert into public.appeals (appellant_id, target_type, target_id, reason)
    values (
      '9f000000-0000-4000-8000-000000000002', 'post',
      '9f000000-0000-4000-8000-000000000010', '不是我发的'
    );
    raise exception 'FAIL: 替他人提交申诉未被 RLS 拒绝';
  exception
    when insufficient_privilege then null;
  end;

  raise notice 'PASS: RLS 举报人（insert+select_own）断言通过';
end;
$$;

-- 4.2 其他成员：看不到别人的举报
select set_config(
  'request.jwt.claims',
  '{"sub":"9f000000-0000-4000-8000-000000000004","role":"authenticated","app_metadata":{}}',
  true
);

do $$
declare
  v_count integer;
begin
  select count(*) into v_count from public.reports where reporter_id = '9f000000-0000-4000-8000-000000000001';
  if v_count <> 0 then
    raise exception 'FAIL: 其他成员看到了他人的举报';
  end if;
  select count(*) into v_count from public.appeals;
  if v_count <> 0 then
    raise exception 'FAIL: 其他成员看到了他人的申诉';
  end if;
  raise notice 'PASS: RLS 他人不可见断言通过';
end;
$$;

-- 4.3 未获批成员：无任何举报/申诉写入面
select set_config(
  'request.jwt.claims',
  '{"sub":"9f000000-0000-4000-8000-000000000005","role":"authenticated","app_metadata":{}}',
  true
);

do $$
begin
  begin
    insert into public.reports (reporter_id, target_type, target_id, reason)
    values (
      '9f000000-0000-4000-8000-000000000005', 'post',
      '9f000000-0000-4000-8000-000000000011', 'spam'
    );
    raise exception 'FAIL: 未获批成员举报未被 RLS 拒绝';
  exception
    when insufficient_privilege then null;
  end;
  raise notice 'PASS: RLS 未获批成员拦截断言通过';
end;
$$;

-- 4.4 管理员：可见全部并可按列权限处理
select set_config(
  'request.jwt.claims',
  '{"sub":"9f000000-0000-4000-8000-000000000003","role":"authenticated","app_metadata":{"role":"admin"}}',
  true
);

do $$
declare
  v_reports integer;
  v_appeals integer;
  v_updated integer;
  v_handle text;
begin
  /* S104 起 dev 有长期种子数据（dc-seed-*）：管理员看全表的断言限定在本测试夹具范围内，
     不依赖「库中只有本测试数据」的干净基线。 */
  select count(*) into v_reports from public.reports
  where reporter_id in (
    '9f000000-0000-4000-8000-000000000001',
    '9f000000-0000-4000-8000-000000000004'
  );
  if v_reports <> 3 then
    raise exception 'FAIL: 管理员应看到本测试的 3 条举报（含 4.1 的 RLS 自举报），实际 %', v_reports;
  end if;
  select count(*) into v_appeals from public.appeals
  where appellant_id = '9f000000-0000-4000-8000-000000000002';
  if v_appeals <> 2 then
    raise exception 'FAIL: 管理员应看到本测试的 2 条申诉，实际 %', v_appeals;
  end if;

  update public.reports set handle_note = 'dc-test 管理员复核'
  where status = 'resolved' and reporter_id = '9f000000-0000-4000-8000-000000000001';
  get diagnostics v_updated = row_count;
  if v_updated <> 1 then
    raise exception 'FAIL: 管理员 RLS 更新举报应命中 1 行，实际 %', v_updated;
  end if;
  select handle_note into v_handle from public.reports
  where status = 'resolved' and reporter_id = '9f000000-0000-4000-8000-000000000001';
  if v_handle <> 'dc-test 管理员复核' then
    raise exception 'FAIL: 管理员更新未生效';
  end if;

  raise notice 'PASS: RLS 管理员 all+update 断言通过';
end;
$$;

reset role;

rollback;