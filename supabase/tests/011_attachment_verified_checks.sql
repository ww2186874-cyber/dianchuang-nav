-- 电创导航 · 成员社区
-- supabase/tests/011_attachment_verified_checks.sql
-- 依据：S137 / T16，0033_attachment_verified_columns.sql。
--
-- 用法（dev）：
--   supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/tests/011_attachment_verified_checks.sql
-- 性质：单事务自造 dc-test-* 夹具 + 断言 + rollback —— 真库真执行，**不留任何数据**。
-- 覆盖：目录断言（列/默认值/约束/回填不变量）、commit_upload 前写正式列后结算保留、
--       降级行（verified=false + degraded_upstream）允许 ready、非法组合被 CHECK 拒绝、
--       declared_sha256 仅声明语义（64×0 不再有特殊含义）。

begin;

-- ---------------------------------------------------------------------------
-- 一、目录断言
-- ---------------------------------------------------------------------------
do $test$
declare
  v_missing text;
  v_def text;
  v_count integer;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'attachments'
      and column_name = 'verified' and data_type = 'boolean'
      and is_nullable = 'NO' and column_default = 'false'
  ) then
    raise exception 'FAIL 011: attachments.verified 应为 boolean not null default false';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'attachments'
      and column_name = 'verification_method' and data_type = 'text'
      and is_nullable = 'YES' and column_default is null
  ) then
    raise exception 'FAIL 011: attachments.verification_method 应为可空 text、无默认值';
  end if;

  select string_agg(e.conname, ', ' order by e.conname)
    into v_missing
  from (values
    ('attachments_verification_method_check'),
    ('attachments_verification_consistent'),
    ('attachments_ready_verification')
  ) as e(conname)
  where not exists (
    select 1 from pg_constraint c
    where c.conrelid = 'public.attachments'::regclass
      and c.conname = e.conname
  );
  if v_missing is not null then
    raise exception 'FAIL 011: 缺少约束 %', v_missing;
  end if;

  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass
    and conname = 'attachments_verification_consistent';
  if v_def is null
     or position('head_range' in v_def) = 0
     or position('degraded_upstream' in v_def) = 0 then
    raise exception 'FAIL 011: 一致性约束未限定 head_range/degraded_upstream：%', v_def;
  end if;

  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass
    and conname = 'attachments_ready_verification';
  if v_def is null or position('status <> ''ready''' in v_def) = 0 then
    raise exception 'FAIL 011: ready 行必须有 verification_method：%', v_def;
  end if;

  select count(*) into v_count
  from public.attachments
  where status = 'ready' and verification_method is null;
  if v_count <> 0 then
    raise exception 'FAIL 011: 存量 ready 行仍有 % 条缺少 verification_method（回填失败）', v_count;
  end if;

  raise notice 'PASS 011: 列/默认值/约束/回填不变量通过';
end;
$test$;

-- ---------------------------------------------------------------------------
-- 二、夹具（dc-test-*，全部随事务回滚）
-- ---------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email)
values (
  '00000000-0000-0000-0000-000000000000',
  '9b000000-0000-4000-8000-000000000001',
  'authenticated', 'authenticated', 'dc-test-verified@example.invalid'
);

insert into public.profiles (id, status, nickname, approved_at, quota_bytes_used, quota_reserved_bytes)
values (
  '9b000000-0000-4000-8000-000000000001',
  'approved', 'dc-test-verified', now(), 0, 1000
);

insert into public.posts (id, author_id, type, title, details, status)
values (
  '9b000000-0000-4000-8000-000000000010',
  '9b000000-0000-4000-8000-000000000001',
  'other', 'dc-test 0033 附件核验', '{"body":"dc-test"}'::jsonb, 'draft'
);

insert into public.attachments (
  id, owner_id, post_id, kind, object_key, file_name, mime_type,
  size_bytes, quota_settled, status
) values (
  '9b000000-0000-4000-8000-000000000101',
  '9b000000-0000-4000-8000-000000000001',
  '9b000000-0000-4000-8000-000000000010', 'post_file',
  'u/9b000000-0000-4000-8000-000000000001/9b000000-0000-4000-8000-000000000101.pdf',
  'dc-test-verified.pdf', 'application/pdf', 1000, false, 'uploading'
);

-- ---------------------------------------------------------------------------
-- 三、行为断言
-- ---------------------------------------------------------------------------
do $test$
declare
  v_row public.attachments;
  v_used bigint;
  v_reserved bigint;
  v_caught boolean;
begin
  /* 1) 正常核验路径：verifying 时写正式列 → commit_upload → ready 保留列值 */
  update public.attachments
    set status = 'verifying'
    where id = '9b000000-0000-4000-8000-000000000101';
  update public.attachments
    set verified = true, verification_method = 'head_range'
    where id = '9b000000-0000-4000-8000-000000000101'
      and status = 'verifying';

  perform public.commit_upload(
    '9b000000-0000-4000-8000-000000000101',
    '9b000000-0000-4000-8000-000000000001'
  );

  select * into v_row from public.attachments
  where id = '9b000000-0000-4000-8000-000000000101';
  if v_row.status <> 'ready' or not v_row.quota_settled then
    raise exception 'FAIL 011: commit_upload 后应 ready + quota_settled，实际 % / %',
      v_row.status, v_row.quota_settled;
  end if;
  if v_row.verified is not true or v_row.verification_method <> 'head_range' then
    raise exception 'FAIL 011: commit 后正式列丢失（verified=%, method=%）',
      v_row.verified, v_row.verification_method;
  end if;
  select quota_bytes_used, quota_reserved_bytes into v_used, v_reserved
  from public.profiles where id = '9b000000-0000-4000-8000-000000000001';
  if v_used <> 1000 or v_reserved <> 0 then
    raise exception 'FAIL 011: 配额结算不符（used=%, reserved=%）', v_used, v_reserved;
  end if;

  /* 2) K6 降级路径：verified=false + degraded_upstream 允许 ready */
  update public.profiles set quota_reserved_bytes = 500
  where id = '9b000000-0000-4000-8000-000000000001';
  insert into public.attachments (
    id, owner_id, post_id, kind, object_key, file_name, mime_type,
    size_bytes, quota_settled, status
  ) values (
    '9b000000-0000-4000-8000-000000000102',
    '9b000000-0000-4000-8000-000000000001',
    '9b000000-0000-4000-8000-000000000010', 'post_file',
    'u/9b000000-0000-4000-8000-000000000001/9b000000-0000-4000-8000-000000000102.pdf',
    'dc-test-degraded.pdf', 'application/pdf', 500, false, 'uploading'
  );
  update public.attachments set status = 'verifying'
  where id = '9b000000-0000-4000-8000-000000000102';
  update public.attachments
    set verified = false, verification_method = 'degraded_upstream'
    where id = '9b000000-0000-4000-8000-000000000102'
      and status = 'verifying';
  perform public.commit_upload(
    '9b000000-0000-4000-8000-000000000102',
    '9b000000-0000-4000-8000-000000000001'
  );
  select * into v_row from public.attachments
  where id = '9b000000-0000-4000-8000-000000000102';
  if v_row.status <> 'ready' or v_row.verified is not false
     or v_row.verification_method <> 'degraded_upstream' then
    raise exception 'FAIL 011: K6 降级行未按正式列落 ready（status=%, verified=%, method=%）',
      v_row.status, v_row.verified, v_row.verification_method;
  end if;

  /* 3) 非法组合全部被 CHECK 拒绝 */
  v_caught := false;
  begin
    insert into public.attachments (
      id, owner_id, post_id, kind, object_key, file_name, mime_type,
      size_bytes, quota_settled, status
    ) values (
      '9b000000-0000-4000-8000-000000000201',
      '9b000000-0000-4000-8000-000000000001',
      '9b000000-0000-4000-8000-000000000010', 'post_file',
      'u/9b000000-0000-4000-8000-000000000001/9b000000-0000-4000-8000-000000000201.pdf',
      'dc-test-invalid-ready.pdf', 'application/pdf', 10, false, 'ready'
    );
  exception when check_violation then v_caught := true;
  end;
  if not v_caught then
    raise exception 'FAIL 011: ready 行缺 verification_method 未被拒绝';
  end if;

  v_caught := false;
  begin
    insert into public.attachments (
      id, owner_id, post_id, kind, object_key, file_name, mime_type,
      size_bytes, quota_settled, status, verified, verification_method
    ) values (
      '9b000000-0000-4000-8000-000000000202',
      '9b000000-0000-4000-8000-000000000001',
      '9b000000-0000-4000-8000-000000000010', 'post_file',
      'u/9b000000-0000-4000-8000-000000000001/9b000000-0000-4000-8000-000000000202.pdf',
      'dc-test-invalid-verified.pdf', 'application/pdf', 10, false, 'ready',
      true, 'degraded_upstream'
    );
  exception when check_violation then v_caught := true;
  end;
  if not v_caught then
    raise exception 'FAIL 011: verified=true + degraded_upstream 未被拒绝';
  end if;

  v_caught := false;
  begin
    insert into public.attachments (
      id, owner_id, post_id, kind, object_key, file_name, mime_type,
      size_bytes, quota_settled, status, verified, verification_method
    ) values (
      '9b000000-0000-4000-8000-000000000203',
      '9b000000-0000-4000-8000-000000000001',
      '9b000000-0000-4000-8000-000000000010', 'post_file',
      'u/9b000000-0000-4000-8000-000000000001/9b000000-0000-4000-8000-000000000203.pdf',
      'dc-test-invalid-flag.pdf', 'application/pdf', 10, false, 'ready',
      false, 'head_range'
    );
  exception when check_violation then v_caught := true;
  end;
  if not v_caught then
    raise exception 'FAIL 011: verified=false + head_range 未被拒绝';
  end if;

  v_caught := false;
  begin
    insert into public.attachments (
      id, owner_id, post_id, kind, object_key, file_name, mime_type,
      size_bytes, quota_settled, status, verified, verification_method
    ) values (
      '9b000000-0000-4000-8000-000000000204',
      '9b000000-0000-4000-8000-000000000001',
      '9b000000-0000-4000-8000-000000000010', 'post_file',
      'u/9b000000-0000-4000-8000-000000000001/9b000000-0000-4000-8000-000000000204.pdf',
      'dc-test-invalid-method.pdf', 'application/pdf', 10, false, 'ready',
      true, 'bogus'
    );
  exception when check_violation then v_caught := true;
  end;
  if not v_caught then
    raise exception 'FAIL 011: 非法 verification_method 未被拒绝';
  end if;

  /* 4) 未完成行默认 false/null；declared_sha256 仍可作为纯声明保存 */
  insert into public.attachments (
    id, owner_id, post_id, kind, object_key, file_name, mime_type,
    size_bytes, quota_settled, status, declared_sha256
  ) values (
    '9b000000-0000-4000-8000-000000000301',
    '9b000000-0000-4000-8000-000000000001',
    '9b000000-0000-4000-8000-000000000010', 'post_file',
    'u/9b000000-0000-4000-8000-000000000001/9b000000-0000-4000-8000-000000000301.pdf',
    'dc-test-declared.pdf', 'application/pdf', 10, false, 'reserved',
    repeat('0', 64)
  );
  select * into v_row from public.attachments
  where id = '9b000000-0000-4000-8000-000000000301';
  if v_row.verified is not false or v_row.verification_method is not null then
    raise exception 'FAIL 011: 未完成行默认值应为 false/null，实际 % / %',
      v_row.verified, v_row.verification_method;
  end if;
  if v_row.declared_sha256 <> repeat('0', 64) then
    raise exception 'FAIL 011: declared_sha256 声明值未被原样保存';
  end if;

  /* 声明语义与核验状态相互独立：同一行可声明 64×0 并正常核验通过 */
  update public.attachments
    set status = 'ready', verified = true, verification_method = 'head_range'
    where id = '9b000000-0000-4000-8000-000000000301';
  select * into v_row from public.attachments
  where id = '9b000000-0000-4000-8000-000000000301';
  if v_row.verified is not true or v_row.verification_method <> 'head_range' then
    raise exception 'FAIL 011: 声明值不应被当作校验状态';
  end if;

  raise notice 'PASS 011: 正式列结算/降级/非法组合/声明独立性行为断言通过';
end;
$test$;

select 'PASS 011: 0033 目录与行为断言全部通过（单事务 rollback，零残留）' as result;
rollback;