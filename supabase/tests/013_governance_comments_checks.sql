-- 电创导航 · 成员社区
-- supabase/tests/013_governance_comments_checks.sql
-- 依据：S141 / T25（看板 hidden_comments + 管理台隐藏评论入口）、T42（我的评论 + 评论申诉）；
--       0035_governance_comments.sql。
--
-- 用法（dev）：
--   supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/tests/013_governance_comments_checks.sql
-- 性质：单事务自造 dc-test-* 夹具 + 断言 + rollback —— 真库真执行，**不留任何数据**。
-- 覆盖：t25_*（dashboard hidden_comments、旧字段不变、计数与表一致）
--       t42_*（comments_list_mine 只读本人/含 hidden/键集/状态筛选/帖子标题/申诉状态；
--              appeal_create 仅 owner+hidden+唯一；appeal_review approve 恢复评论并写审计）。

begin;

-- ---------------------------------------------------------------------------
-- 一、目录断言
-- ---------------------------------------------------------------------------
do $test$
declare
  v_proc oid;
  v_config text[];
begin
  v_proc := to_regprocedure('public.comments_list_mine(text,timestamptz,uuid,int)')::oid;
  if v_proc is null then
    raise exception 't42_catalog: 缺少 comments_list_mine';
  end if;
  if exists (select 1 from pg_proc where oid = v_proc and prosecdef) then
    raise exception 't42_catalog: comments_list_mine 必须 security invoker';
  end if;
  select proconfig into v_config from pg_proc where oid = v_proc;
  if not (coalesce(v_config, array[]::text[]) @> array['search_path=public, pg_temp']) then
    raise exception 't42_catalog: comments_list_mine 必须固定 search_path';
  end if;
  if has_function_privilege('anon', v_proc, 'EXECUTE') then
    raise exception 't42_catalog: anon 不应执行 comments_list_mine';
  end if;
  if not has_function_privilege('authenticated', v_proc, 'EXECUTE')
     or not has_function_privilege('service_role', v_proc, 'EXECUTE') then
    raise exception 't42_catalog: authenticated/service_role 应能执行 comments_list_mine';
  end if;

  v_proc := to_regprocedure('public.admin_dashboard_counts(uuid)')::oid;
  if v_proc is null then
    raise exception 't25_catalog: 缺少 admin_dashboard_counts';
  end if;
  if not exists (select 1 from pg_proc where oid = v_proc and prosecdef) then
    raise exception 't25_catalog: admin_dashboard_counts 必须 security definer';
  end if;
  select proconfig into v_config from pg_proc where oid = v_proc;
  if not (coalesce(v_config, array[]::text[]) @> array['search_path=public, pg_temp']) then
    raise exception 't25_catalog: admin_dashboard_counts 必须固定 search_path';
  end if;
  if has_function_privilege('anon', v_proc, 'EXECUTE')
     or has_function_privilege('authenticated', v_proc, 'EXECUTE') then
    raise exception 't25_catalog: admin_dashboard_counts 仅 service_role 可执行';
  end if;
  if not exists (
    select 1 from pg_proc
    where oid = v_proc and prosrc like '%hidden_comments%'
  ) then
    raise exception 't25_catalog: admin_dashboard_counts 未包含 hidden_comments';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public' and indexname = 'comments_hidden_keyset_idx'
  ) or not exists (
    select 1 from pg_indexes
    where schemaname = 'public' and indexname = 'comments_author_keyset_idx'
  ) then
    raise exception 't25_t42_catalog: 缺少 comments 列表/看板索引';
  end if;

  raise notice 't25_t42_catalog: PASS（comments_list_mine + dashboard + 索引 + ACL）';
end;
$test$;

-- ---------------------------------------------------------------------------
-- 二、夹具（dc-test-*，全部随事务回滚）
-- ---------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data)
values
  ('00000000-0000-0000-0000-000000000000',
   '9d000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
   'dc-test-admin-t42@example.invalid', '{"role":"admin"}'::jsonb),
  ('00000000-0000-0000-0000-000000000000',
   '9d000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated',
   'dc-test-owner-t42@example.invalid', '{}'::jsonb),
  ('00000000-0000-0000-0000-000000000000',
   '9d000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated',
   'dc-test-other-t42@example.invalid', '{}'::jsonb);

insert into public.profiles (id, status, nickname, approved_at)
values
  ('9d000000-0000-4000-8000-000000000001', 'approved', 'dc-test-admin-t42', now()),
  ('9d000000-0000-4000-8000-000000000002', 'approved', 'dc-test-owner-t42', now()),
  ('9d000000-0000-4000-8000-000000000003', 'approved', 'dc-test-other-t42', now());

insert into public.posts (id, author_id, type, title, details, status, published_at)
values
  ('9d000000-0000-4000-8000-000000000010',
   '9d000000-0000-4000-8000-000000000002', 'other', 'dc-test t42 owner 帖',
   '{"body":"t42 owner"}'::jsonb, 'published', now()),
  ('9d000000-0000-4000-8000-000000000011',
   '9d000000-0000-4000-8000-000000000003', 'other', 'dc-test t42 other 帖',
   '{"body":"t42 other"}'::jsonb, 'published', now());

insert into public.comments (id, post_id, author_id, body, status, created_at)
values
  ('9d000000-0000-4000-8000-000000000101',
   '9d000000-0000-4000-8000-000000000010',
   '9d000000-0000-4000-8000-000000000002', 'dc-test t42 own published', 'published', now() - interval '4 minutes'),
  ('9d000000-0000-4000-8000-000000000102',
   '9d000000-0000-4000-8000-000000000010',
   '9d000000-0000-4000-8000-000000000002', 'dc-test t42 own hidden', 'hidden', now() - interval '3 minutes'),
  ('9d000000-0000-4000-8000-000000000103',
   '9d000000-0000-4000-8000-000000000010',
   '9d000000-0000-4000-8000-000000000003', 'dc-test t42 other hidden', 'hidden', now() - interval '2 minutes'),
  ('9d000000-0000-4000-8000-000000000104',
   '9d000000-0000-4000-8000-000000000011',
   '9d000000-0000-4000-8000-000000000002', 'dc-test t42 own hidden other post', 'hidden', now() - interval '1 minute'),
  ('9d000000-0000-4000-8000-000000000105',
   '9d000000-0000-4000-8000-000000000011',
   '9d000000-0000-4000-8000-000000000002', 'dc-test t42 own published other post', 'published', now());

-- ---------------------------------------------------------------------------
-- 三、t25_*：看板 hidden_comments（旧字段不变、计数与表一致）
-- ---------------------------------------------------------------------------
do $test$
declare
  v_counts jsonb;
  v_expected integer;
  v_hidden_posts integer;
  v_hidden_comments integer;
begin
  select count(*) into v_expected from public.comments where status = 'hidden';
  select count(*) into v_hidden_posts from public.posts where status = 'hidden';

  v_counts := public.admin_dashboard_counts('9d000000-0000-4000-8000-000000000001');
  v_hidden_comments := (v_counts ->> 'hidden_comments')::int;

  if v_hidden_comments <> v_expected then
    raise exception 't25_dashboard: hidden_comments 期望 %，实际 %', v_expected, v_hidden_comments;
  end if;
  if (v_counts ->> 'hidden')::int <> v_hidden_posts then
    raise exception 't25_dashboard: 旧 hidden 字段语义被改变';
  end if;
  if (v_counts ? 'reports_pending') is not true
     or (v_counts ? 'appeals_pending') is not true then
    raise exception 't25_dashboard: 旧举报/申诉计数字段缺失';
  end if;

  raise notice 't25_dashboard: PASS（hidden_comments=%）', v_hidden_comments;
end;
$test$;

-- ---------------------------------------------------------------------------
-- 四、t42_*：评论申诉的 owner/hidden/唯一约束（service 侧调用，下文 RLS 只读验证）
-- ---------------------------------------------------------------------------
do $test$
declare
  v_appeal jsonb;
begin
  -- owner + hidden → pending
  v_appeal := public.appeal_create(
    '9d000000-0000-4000-8000-000000000002', 'comment',
    '9d000000-0000-4000-8000-000000000102', 't42 申诉隐藏评论'
  );
  if v_appeal ->> 'status' <> 'pending' or v_appeal ->> 'appeal_id' is null then
    raise exception 't42_appeal_create: %', v_appeal;
  end if;

  -- 非 owner
  begin
    perform public.appeal_create(
      '9d000000-0000-4000-8000-000000000003', 'comment',
      '9d000000-0000-4000-8000-000000000102', 't42 越权申诉'
    );
    raise exception 't42_appeal_forbidden: 非 owner 申诉未被拒绝';
  exception when others then
    if sqlerrm <> 'FORBIDDEN' then raise; end if;
  end;

  -- 公开评论不可申诉
  begin
    perform public.appeal_create(
      '9d000000-0000-4000-8000-000000000002', 'comment',
      '9d000000-0000-4000-8000-000000000101', 't42 公开评论申诉'
    );
    raise exception 't42_appeal_published: 公开评论申诉未被拒绝';
  exception when others then
    if sqlerrm <> 'STATE_CONFLICT' then raise; end if;
  end;

  -- 同一目标仅一条
  begin
    perform public.appeal_create(
      '9d000000-0000-4000-8000-000000000002', 'comment',
      '9d000000-0000-4000-8000-000000000102', 't42 重复申诉'
    );
    raise exception 't42_appeal_duplicate: 重复申诉未被拒绝';
  exception when others then
    if sqlerrm <> 'STATE_CONFLICT' then raise; end if;
  end;

  raise notice 't42_appeal_create: PASS（owner/hidden/唯一）';
end;
$test$;

-- ---------------------------------------------------------------------------
-- 五、t42_*：我的评论列表（仅本人、含 hidden、键集、状态筛选、标题、申诉状态）
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"9d000000-0000-4000-8000-000000000002","role":"authenticated","app_metadata":{}}',
  true
);

do $test$
declare
  v_count integer;
  v_hidden_count integer;
  v_title text;
  v_status text;
  v_cursor_created timestamptz;
  v_cursor_id uuid;
  v_page2 integer;
  v_distinct integer;
  v_appeal_status text;
begin
  -- 本人共 4 条（含 2 hidden）；other 的 hidden 不可见
  select count(*) into v_count from public.comments_list_mine(null, null, null, 100);
  if v_count <> 4 then
    raise exception 't42_mine: 本人评论应 4 条，实际 %', v_count;
  end if;

  select count(*) into v_hidden_count
  from public.comments_list_mine('hidden', null, null, 100);
  if v_hidden_count <> 2 then
    raise exception 't42_mine_hidden: hidden 筛选应 2 条，实际 %', v_hidden_count;
  end if;

  select post_title, status into v_title, v_status
  from public.comments_list_mine(null, null, null, 100)
  where id = '9d000000-0000-4000-8000-000000000104';
  if v_title <> 'dc-test t42 other 帖' or v_status <> 'hidden' then
    raise exception 't42_mine_title: 帖子标题/状态不符（%, %）', v_title, v_status;
  end if;

  -- 键集分页：首页 2 条，取本页最后一条 (created_at, id) 作为下一页 cursor
  select created_at, id into v_cursor_created, v_cursor_id
  from public.comments_list_mine(null, null, null, 2)
  order by created_at asc
  limit 1;

  select count(*) into v_page2
  from public.comments_list_mine(null, v_cursor_created, v_cursor_id, 10);
  if v_page2 <> 2 then
    raise exception 't42_mine_keyset: 第二页应 2 条，实际 %', v_page2;
  end if;

  -- 两页并集 = 4、无重复
  select count(distinct id) into v_distinct from (
    select id from public.comments_list_mine(null, null, null, 2)
    union all
    select id from public.comments_list_mine(null, v_cursor_created, v_cursor_id, 10)
  ) s;
  if v_distinct <> 4 then
    raise exception 't42_mine_keyset: 并集应 4 条，实际 %', v_distinct;
  end if;

  -- 立申诉后 appeal_status=pending（本人可见）
  select appeal_status into v_appeal_status
  from public.comments_list_mine(null, null, null, 100)
  where id = '9d000000-0000-4000-8000-000000000102';
  if v_appeal_status <> 'pending' then
    raise exception 't42_mine_appeal: appeal_status 应 pending，实际 %', v_appeal_status;
  end if;

  raise notice 't42_mine: PASS（仅本人/含 hidden/键集/pending appeal）';
end;
$test$;

reset role;

-- ---------------------------------------------------------------------------
-- 六、t42_*：管理员批准评论申诉 → 评论恢复 + 审计闭环
-- ---------------------------------------------------------------------------
do $test$
declare
  v_appeal_id uuid;
  v_result jsonb;
  v_comment_status text;
  v_appeal_status text;
  v_audit integer;
  v_counts jsonb;
  v_hidden_before integer;
begin
  select id into v_appeal_id from public.appeals
  where target_type = 'comment'
    and target_id = '9d000000-0000-4000-8000-000000000102'
    and appellant_id = '9d000000-0000-4000-8000-000000000002';
  if v_appeal_id is null then
    raise exception 't42_approve: 找不到评论申诉';
  end if;

  select (public.admin_dashboard_counts('9d000000-0000-4000-8000-000000000001') ->> 'hidden_comments')::int
    into v_hidden_before;

  v_result := public.appeal_review(
    '9d000000-0000-4000-8000-000000000001', v_appeal_id, 'approve',
    't42 管理员批准', 't42-approve-1'
  );
  if v_result ->> 'status' <> 'approved' or (v_result ->> 'restored')::boolean is not true then
    raise exception 't42_approve: 申诉结果不符：%', v_result;
  end if;

  select status into v_comment_status from public.comments
  where id = '9d000000-0000-4000-8000-000000000102';
  select status into v_appeal_status from public.appeals where id = v_appeal_id;
  if v_comment_status <> 'published' or v_appeal_status <> 'approved' then
    raise exception 't42_approve: 评论/申诉状态不符（%, %）', v_comment_status, v_appeal_status;
  end if;

  select count(*) into v_audit from public.admin_actions
  where action = 'appeal_approve' and target_id = v_appeal_id;
  if v_audit <> 1 then
    raise exception 't42_audit: appeal_approve 应 1 条，实际 %', v_audit;
  end if;
  select count(*) into v_audit from public.admin_actions
  where action = 'comment_restore'
    and target_id = '9d000000-0000-4000-8000-000000000102';
  if v_audit <> 1 then
    raise exception 't42_audit: comment_restore 应 1 条，实际 %', v_audit;
  end if;

  v_counts := public.admin_dashboard_counts('9d000000-0000-4000-8000-000000000001');
  if (v_counts ->> 'hidden_comments')::int <> v_hidden_before - 1 then
    raise exception 't25_after_restore: hidden_comments 未随恢复减少';
  end if;

  raise notice 't42_approve: PASS（评论恢复 + appeal_approve/comment_restore 审计）';
end;
$test$;

-- 批准后 owner 再读「我的评论」：评论已 published，申诉状态 approved
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"9d000000-0000-4000-8000-000000000002","role":"authenticated","app_metadata":{}}',
  true
);

do $test$
declare
  v_status text;
  v_appeal_status text;
begin
  select status, appeal_status into v_status, v_appeal_status
  from public.comments_list_mine(null, null, null, 100)
  where id = '9d000000-0000-4000-8000-000000000102';
  if v_status <> 'published' or v_appeal_status <> 'approved' then
    raise exception 't42_after_approve: 我的评论状态/申诉不符（%, %）', v_status, v_appeal_status;
  end if;
  raise notice 't42_after_approve: PASS（published + appeal_status=approved）';
end;
$test$;

reset role;

select 't25_t42: PASS 013 看板隐藏评论 + 我的评论 + 评论申诉（单事务 rollback，零残留）' as result;
rollback;