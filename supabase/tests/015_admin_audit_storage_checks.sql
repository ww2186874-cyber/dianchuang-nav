-- 电创导航 · 成员社区
-- supabase/tests/015_admin_audit_storage_checks.sql
-- 依据：T22 余项（审计日志 + 附件/存储管理后端）；0037_admin_audit_storage.sql。
--
-- 用法（dev）：
--   supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/tests/015_admin_audit_storage_checks.sql
-- 性质：单事务自造 dc-test-* 夹具 + 断言 + rollback —— 真库真执行，**不留任何数据**。
-- 覆盖：t22_catalog / t22_audit_redaction（metadata 按 action 白名单、无 URL/token/object_key）
--       t22_audit_filter_pagination / t22_storage_stats（quota/status/kind/degraded/total）
--       t22_storage_no_object_key。

begin;

-- ---------------------------------------------------------------------------
-- 一、目录断言
-- ---------------------------------------------------------------------------
do $test$
declare
  v_proc oid;
  v_config text[];
begin
  foreach v_proc in array array[
    to_regprocedure('public.admin_audit_log(uuid,text,integer,integer)')::oid,
    to_regprocedure('public.admin_storage_stats(uuid)')::oid
  ]
  loop
    if v_proc is null then
      raise exception 't22_catalog: 缺少 0037 RPC';
    end if;
    if not exists (select 1 from pg_proc where oid = v_proc and prosecdef) then
      raise exception 't22_catalog: 0037 RPC 必须 security definer';
    end if;
    select proconfig into v_config from pg_proc where oid = v_proc;
    if not (coalesce(v_config, array[]::text[]) @> array['search_path=public, pg_temp']) then
      raise exception 't22_catalog: 0037 RPC 必须固定 search_path';
    end if;
    if has_function_privilege('anon', v_proc, 'EXECUTE')
       or has_function_privilege('authenticated', v_proc, 'EXECUTE') then
      raise exception 't22_catalog: 0037 RPC 不应授 anon/authenticated';
    end if;
    if not has_function_privilege('service_role', v_proc, 'EXECUTE') then
      raise exception 't22_catalog: 0037 RPC 应授 service_role';
    end if;
  end loop;

  raise notice 't22_catalog: PASS（audit_log + storage_stats，service_role only）';
end;
$test$;

-- ---------------------------------------------------------------------------
-- 二、夹具（dc-test-*；全部随事务回滚）
-- ---------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data)
values
  ('00000000-0000-0000-0000-000000000000',
   '9e200000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
   'dc-test-t22-admin@example.invalid', '{"role":"admin"}'::jsonb),
  ('00000000-0000-0000-0000-000000000000',
   '9e200000-0000-4000-8000-000000000002', 'authenticated', 'authenticated',
   'dc-test-t22-a@example.invalid', '{}'::jsonb),
  ('00000000-0000-0000-0000-000000000000',
   '9e200000-0000-4000-8000-000000000003', 'authenticated', 'authenticated',
   'dc-test-t22-b@example.invalid', '{}'::jsonb);

insert into public.profiles (id, status, nickname, approved_at, quota_bytes_used, quota_reserved_bytes)
values
  ('9e200000-0000-4000-8000-000000000001', 'approved', 'dc-test-t22-admin', now(), 0, 0),
  ('9e200000-0000-4000-8000-000000000002', 'approved', 'dc-test-t22-a', now(), 1000, 200),
  ('9e200000-0000-4000-8000-000000000003', 'approved', 'dc-test-t22-b', now(), 300, 0);

insert into public.posts (id, author_id, type, title, details, status, published_at, updated_at)
values
  ('9e200000-0000-4000-8000-000000000010',
   '9e200000-0000-4000-8000-000000000002', 'other', 'dc-test t22 A',
   '{"body":"t22 A"}'::jsonb, 'published', now() - interval '10 minutes', now() - interval '10 minutes'),
  ('9e200000-0000-4000-8000-000000000011',
   '9e200000-0000-4000-8000-000000000003', 'other', 'dc-test t22 B',
   '{"body":"t22 B"}'::jsonb, 'published', now() - interval '9 minutes', now() - interval '9 minutes');

insert into public.attachments (
  id, owner_id, post_id, kind, object_key, file_name, mime_type, size_bytes,
  quota_settled, status, verified, verification_method, created_at
) values
  ('9e200000-0000-4000-8000-000000000101',
   '9e200000-0000-4000-8000-000000000002', '9e200000-0000-4000-8000-000000000010',
   'post_file', 'u/9e200000-0000-4000-8000-000000000002/9e200000-0000-4000-8000-000000000101.pdf',
   'dc-test-t22-a.pdf', 'application/pdf', 1000, false, 'ready', true, 'head_range', now() - interval '8 minutes'),
  ('9e200000-0000-4000-8000-000000000102',
   '9e200000-0000-4000-8000-000000000002', '9e200000-0000-4000-8000-000000000010',
   'post_file', 'u/9e200000-0000-4000-8000-000000000002/9e200000-0000-4000-8000-000000000102.pdf',
   'dc-test-t22-a-failed.pdf', 'application/pdf', 200, false, 'failed', false, null, now() - interval '7 minutes'),
  ('9e200000-0000-4000-8000-000000000103',
   '9e200000-0000-4000-8000-000000000003', null,
   'avatar', 'u/9e200000-0000-4000-8000-000000000003/9e200000-0000-4000-8000-000000000103.png',
   'dc-test-t22-b-avatar.png', 'image/png', 300, false, 'ready', false, 'degraded_upstream', now() - interval '6 minutes');

insert into public.admin_actions (actor_user_id, action, target_type, target_id, reason, request_id, metadata, created_at)
values
  ('9e200000-0000-4000-8000-000000000001', 'account_approve', 'profile',
   '9e200000-0000-4000-8000-000000000002', 't22 审批', 't22-req-1',
   jsonb_build_object(
     'from_status', 'pending', 'to_status', 'approved',
     'source', 'manual_bootstrap', 'granted_role', 'admin',
     'signed_url', 'https://example.invalid/signed?token=SECRET',
     'token', 'SECRET_TOKEN', 'email', 'secret@example.invalid',
     'nested', jsonb_build_object('secret', 'NESTED_SECRET')
   ), now() - interval '5 minutes'),
  ('9e200000-0000-4000-8000-000000000001', 'post_hide', 'post',
   '9e200000-0000-4000-8000-000000000010', 't22 隐藏', 't22-req-2',
   jsonb_build_object(
     'from_status', 'published', 'to_status', 'hidden',
     'from_featured', false, 'to_featured', false,
     'object_key', 'u/secret/object.pdf',
     'signed_url', 'https://example.invalid/secret'
   ), now() - interval '4 minutes'),
  ('9e200000-0000-4000-8000-000000000001', 'attachment_delete', 'attachment',
   '9e200000-0000-4000-8000-000000000101', 't22 删附件', 't22-req-3',
   jsonb_build_object(
     'kind', 'post_file', 'size_bytes', 1000,
     'post_id', '9e200000-0000-4000-8000-000000000010',
     'from_status', 'deleting', 'to_status', 'deleted', 'quota_released', true,
     'object_key', 'u/secret/attachment.pdf',
     'token', 'SECRET_TOKEN'
   ), now() - interval '3 minutes'),
  ('9e200000-0000-4000-8000-000000000001', 'cleanup_run', 'system',
   '9e200000-0000-4000-8000-000000000099', null, 't22-req-4',
   jsonb_build_object(
     'mode', 'orphans', 'scanned', 3, 'deleted', 2, 'failed', 1,
     'error', 'UPSTREAM_ERROR',
     'object_key', 'u/secret/cleanup.pdf',
     'signed_url', 'https://example.invalid/cleanup'
   ), now() - interval '2 minutes'),
  ('9e200000-0000-4000-8000-000000000001', 'password_reset_link', 'profile',
   '9e200000-0000-4000-8000-000000000002', null, 't22-req-5',
   '{}'::jsonb, now() - interval '1 minute');

-- ---------------------------------------------------------------------------
-- 三、t22_audit_redaction：metadata 按 action 白名单 + 无敏感键/值
-- ---------------------------------------------------------------------------
do $test$
declare
  v_row record;
  v_count integer;
  v_meta_text text;
begin
  select * into v_row
  from public.admin_audit_log('9e200000-0000-4000-8000-000000000001', 'account_approve', 10, 0)
  where target_id = '9e200000-0000-4000-8000-000000000002';
  if not found then
    raise exception 't22_audit_redaction: 找不到 account_approve';
  end if;
  if not (v_row.metadata ? 'from_status') or not (v_row.metadata ? 'to_status')
     or not (v_row.metadata ? 'source') or not (v_row.metadata ? 'granted_role') then
    raise exception 't22_audit_redaction: account_approve 白名单键缺失：%', v_row.metadata;
  end if;
  if v_row.metadata ? 'signed_url' or v_row.metadata ? 'token'
     or v_row.metadata ? 'email' or v_row.metadata ? 'nested' then
    raise exception 't22_audit_redaction: account_approve 泄露敏感键：%', v_row.metadata;
  end if;

  select * into v_row
  from public.admin_audit_log('9e200000-0000-4000-8000-000000000001', 'post_hide', 10, 0)
  where target_id = '9e200000-0000-4000-8000-000000000010';
  if not found or v_row.metadata ? 'object_key' or v_row.metadata ? 'signed_url' then
    raise exception 't22_audit_redaction: post_hide 泄露/缺失';
  end if;

  select * into v_row
  from public.admin_audit_log('9e200000-0000-4000-8000-000000000001', 'attachment_delete', 10, 0)
  where target_id = '9e200000-0000-4000-8000-000000000101';
  if not found or v_row.metadata ? 'object_key' or v_row.metadata ? 'token' then
    raise exception 't22_audit_redaction: attachment_delete 泄露';
  end if;
  if not (v_row.metadata ? 'kind') or not (v_row.metadata ? 'quota_released') then
    raise exception 't22_audit_redaction: attachment_delete 白名单键缺失';
  end if;

  select * into v_row
  from public.admin_audit_log('9e200000-0000-4000-8000-000000000001', 'cleanup_run', 10, 0)
  where target_id = '9e200000-0000-4000-8000-000000000099';
  if not found or v_row.metadata ? 'object_key' or v_row.metadata ? 'signed_url' then
    raise exception 't22_audit_redaction: cleanup_run 泄露';
  end if;

  select * into v_row
  from public.admin_audit_log('9e200000-0000-4000-8000-000000000001', 'password_reset_link', 10, 0)
  where target_id = '9e200000-0000-4000-8000-000000000002';
  if not found or v_row.metadata <> '{}'::jsonb then
    raise exception 't22_audit_redaction: password_reset_link metadata 应空：%', v_row.metadata;
  end if;

  select count(*) into v_count
  from public.admin_audit_log('9e200000-0000-4000-8000-000000000001', 'all', 200, 0);
  if v_count < 5 then
    raise exception 't22_audit_redaction: all 行数不足（%）', v_count;
  end if;

  -- 所有行 metadata 文本不得出现敏感标记
  select string_agg(metadata::text, ' ') into v_meta_text
  from public.admin_audit_log('9e200000-0000-4000-8000-000000000001', 'all', 200, 0)
  where target_id in (
    '9e200000-0000-4000-8000-000000000002',
    '9e200000-0000-4000-8000-000000000010',
    '9e200000-0000-4000-8000-000000000101',
    '9e200000-0000-4000-8000-000000000099'
  );
  if v_meta_text like '%SECRET%' or v_meta_text like '%signed_url%'
     or v_meta_text like '%object_key%' or v_meta_text like '%token%' then
    raise exception 't22_audit_redaction: 输出含敏感标记';
  end if;

  raise notice 't22_audit_redaction: PASS';
end;
$test$;

-- ---------------------------------------------------------------------------
-- 四、t22_audit_filter_pagination：action 筛选、分页、非法参数
-- ---------------------------------------------------------------------------
do $test$
declare
  v_count integer;
  v_caught boolean;
begin
  select count(*) into v_count
  from public.admin_audit_log('9e200000-0000-4000-8000-000000000001', 'post_hide', 200, 0)
  where target_id = '9e200000-0000-4000-8000-000000000010';
  if v_count <> 1 then
    raise exception 't22_audit_filter: post_hide 筛选应命中 fixture 1，实际 %', v_count;
  end if;

  select count(*) into v_count
  from public.admin_audit_log('9e200000-0000-4000-8000-000000000001', 'all', 2, 0);
  if v_count <> 2 then
    raise exception 't22_audit_pagination: limit=2 应 2，实际 %', v_count;
  end if;
  select count(*) into v_count
  from public.admin_audit_log('9e200000-0000-4000-8000-000000000001', 'all', 2, 2);
  if v_count <> 2 then
    raise exception 't22_audit_pagination: offset=2 应 2，实际 %', v_count;
  end if;

  v_caught := false;
  begin
    perform public.admin_audit_log('9e200000-0000-4000-8000-000000000001', 'not_an_action', 10, 0);
  exception when others then
    if sqlerrm = 'VALIDATION_FAILED' then v_caught := true; else raise; end if;
  end;
  if not v_caught then
    raise exception 't22_audit_filter: 非法 action 未拒绝';
  end if;

  v_caught := false;
  begin
    perform public.admin_audit_log('9e200000-0000-4000-8000-000000000001', null, 0, 0);
  exception when others then
    if sqlerrm = 'VALIDATION_FAILED' then v_caught := true; else raise; end if;
  end;
  if not v_caught then
    raise exception 't22_audit_limit: limit=0 未拒绝';
  end if;

  raise notice 't22_audit_filter_pagination: PASS';
end;
$test$;

-- ---------------------------------------------------------------------------
-- 五、t22_storage_stats：quota/status/kind/degraded/total + 无 object_key
-- ---------------------------------------------------------------------------
do $test$
declare
  v_stats jsonb;
  v_n integer;
  v_member jsonb;
  v_text text;
begin
  v_stats := public.admin_storage_stats('9e200000-0000-4000-8000-000000000001');

  if (v_stats #>> '{totals,members}')::int <> (select count(*) from public.profiles) then
    raise exception 't22_storage_stats: members 总数不符';
  end if;
  if (v_stats #>> '{totals,attachments}')::int <> (select count(*) from public.attachments) then
    raise exception 't22_storage_stats: attachments 总数不符';
  end if;
  if (v_stats #>> '{totals,degraded_count}')::int <>
     (select count(*) from public.attachments where status='ready' and verified=false) then
    raise exception 't22_storage_stats: degraded_count 不符';
  end if;
  if (v_stats #>> '{totals,quota_bytes_used}')::bigint <>
     (select coalesce(sum(quota_bytes_used),0) from public.profiles) then
    raise exception 't22_storage_stats: quota used 不符';
  end if;

  if not exists (
    select 1 from jsonb_array_elements(v_stats -> 'by_status') s
    where s ->> 'status' = 'ready' and (s ->> 'count')::int >= 2
  ) then
    raise exception 't22_storage_stats: by_status ready 缺失';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(v_stats -> 'by_kind') k
    where k ->> 'kind' = 'avatar'
  ) then
    raise exception 't22_storage_stats: by_kind avatar 缺失';
  end if;

  select m into v_member
  from jsonb_array_elements(v_stats -> 'members') m
  where m ->> 'user_id' = '9e200000-0000-4000-8000-000000000002';
  if v_member is null
     or (v_member ->> 'quota_bytes_used')::bigint <> 1000
     or (v_member ->> 'quota_reserved_bytes')::bigint <> 200
     or (v_member ->> 'quota_limit')::bigint <> 524288000
     or (v_member ->> 'attachment_count')::int < 2 then
    raise exception 't22_storage_stats: 成员 quota/附件统计不符：%', v_member;
  end if;

  v_text := v_stats::text;
  if v_text like '%object_key%' or v_text like '%signed_url%' or v_text like '%token%' then
    raise exception 't22_storage_no_object_key: 统计含敏感标记';
  end if;

  raise notice 't22_storage_stats: PASS';
end;
$test$;

select 't22: PASS 015 审计日志脱敏/筛选分页 + 存储统计白名单（单事务 rollback，零残留）' as result;
rollback;