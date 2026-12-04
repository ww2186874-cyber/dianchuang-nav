-- 电创导航 · 成员社区
-- supabase/tests/007_quota_fallback_checks.sql
-- 依据：S102 / T40，0029_quota_delete_fallback.sql。
--
-- 用法（dev）：
--   supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/tests/007_quota_fallback_checks.sql
-- 性质：单事务自造夹具 + 断言 + rollback —— 真库真执行，**不留任何数据**。
-- 覆盖：目录断言（触发器形态/函数属性/授权）、直删 settled 行回退、
--       未结算行不回退、正常 release 路径不双扣、防误删守卫与级联路径、漂移保护。
-- 说明：RPC 与触发器由 postgres（属主）执行；被测语义是「used 只对 settled 行扣一次」。

begin;

-- ---------------------------------------------------------------------------
-- 一、目录断言
-- ---------------------------------------------------------------------------
do $$
declare
  v_func oid;
  v_config text[];
  v_def text;
  v_token text;
  v_tgtype smallint;
  v_tgenabled "char";
begin
  v_func := to_regprocedure(
    'public.refund_attachment_quota_on_delete()'
  )::oid;
  if v_func is null then
    raise exception 'FAIL: 缺少 public.refund_attachment_quota_on_delete()';
  end if;
  if not exists (
    select 1 from pg_proc where oid = v_func and prosecdef
  ) then
    raise exception 'FAIL: 回退函数必须 security definer（需写 profiles.quota_bytes_used）';
  end if;
  select proconfig into v_config from pg_proc where oid = v_func;
  if not (coalesce(v_config, array[]::text[]) @> array['search_path=public, pg_temp']) then
    raise exception 'FAIL: 回退函数必须固定 search_path=public, pg_temp';
  end if;
  if not exists (
    select 1 from pg_proc where oid = v_func and prorettype = 'trigger'::regtype
  ) then
    raise exception 'FAIL: 回退函数必须是 trigger 返回类型';
  end if;
  select prosrc into v_def from pg_proc where oid = v_func;
  foreach v_token in array array[
    'quota_settled', 'quota_bytes_used', 'greatest(0', 'old.size_bytes'
  ]
  loop
    if position(v_token in v_def) = 0 then
      raise exception 'FAIL: 回退函数缺少 %', v_token;
    end if;
  end loop;
  if has_function_privilege('anon', v_func, 'EXECUTE')
     or has_function_privilege('authenticated', v_func, 'EXECUTE')
     or has_function_privilege('service_role', v_func, 'EXECUTE') then
    raise exception 'FAIL: 回退函数不应向任何角色授 EXECUTE（仅触发器调用）';
  end if;

  select t.tgtype, t.tgenabled into v_tgtype, v_tgenabled
  from pg_trigger t
  where t.tgrelid = 'public.attachments'::regclass
    and t.tgname = 'attachments_refund_quota_on_delete'
    and not t.tgisinternal;
  if not found then
    raise exception 'FAIL: 缺少 attachments_refund_quota_on_delete 触发器';
  end if;
  -- tgtype: 1=ROW, 2=BEFORE, 4=INSERT, 8=DELETE, 16=UPDATE, 32=TRUNCATE, 64=INSTEAD
  if v_tgtype <> (1 | 8) then
    raise exception 'FAIL: 触发器必须是 AFTER DELETE FOR EACH ROW，实际 tgtype=%', v_tgtype;
  end if;
  if v_tgenabled <> 'O' then
    raise exception 'FAIL: 触发器必须处于启用（O）状态，实际 %', v_tgenabled;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.attachments'::regclass
      and conname = 'attachments_settled_flag'
  ) then
    raise exception 'FAIL: 缺少 attachments_settled_flag（settled 只在 ready/deleting）';
  end if;

  raise notice 'PASS: 0029 目录断言通过（触发器形态 + security definer + 无 EXECUTE 授权）';
end;
$$;

-- ---------------------------------------------------------------------------
-- 二、夹具（dc-test-*，全部随事务回滚）
-- ---------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email)
values (
  '00000000-0000-0000-0000-000000000000',
  '9a000000-0000-4000-8000-000000000001',
  'authenticated', 'authenticated', 'dc-test-quota@example.invalid'
);

insert into public.profiles (id, status, nickname, approved_at, quota_bytes_used)
values (
  '9a000000-0000-4000-8000-000000000001', 'approved', 'dc-test-quota', now(), 1000
);

insert into public.posts (id, author_id, type, title, details, status, published_at)
values (
  '9a000000-0000-4000-8000-000000000010',
  '9a000000-0000-4000-8000-000000000001', 'board', 'dc-test 配额兜底板卡',
  '{"function_desc":"dc-test"}'::jsonb, 'published', now()
);

-- A1：已结算（used 已含 1000）
insert into public.attachments (
  id, owner_id, post_id, kind, object_key, file_name, mime_type,
  size_bytes, quota_settled, status, verified, verification_method
) values (
  '9a000000-0000-4000-8000-000000000101',
  '9a000000-0000-4000-8000-000000000001',
  '9a000000-0000-4000-8000-000000000010', 'post_file',
  'u/9a000000-0000-4000-8000-000000000001/9a000000-0000-4000-8000-000000000101.pdf',
  'dc-test-a1.pdf', 'application/pdf', 1000, true, 'ready',
  true, 'head_range'
);

-- ---------------------------------------------------------------------------
-- 三、行为断言：直删回退 / 不回退 / 不双扣 / 守卫与级联 / 漂移保护
-- ---------------------------------------------------------------------------
do $$
declare
  v_used bigint;
  v_status text;
  v_settled boolean;
  v_count integer;
begin
  /* 1) 直删已结算行 → used 扣回 1000 */
  delete from public.attachments
  where id = '9a000000-0000-4000-8000-000000000101';
  select quota_bytes_used into v_used from public.profiles
  where id = '9a000000-0000-4000-8000-000000000001';
  if v_used <> 0 then
    raise exception 'FAIL: 直删已结算行后 used 应为 0，实际 %', v_used;
  end if;

  /* 2) 直删未结算行（settled=false）→ 不回退 used */
  update public.profiles set quota_bytes_used = 800
  where id = '9a000000-0000-4000-8000-000000000001';
  insert into public.attachments (
    id, owner_id, post_id, kind, object_key, file_name, mime_type,
    size_bytes, quota_settled, status, verified, verification_method
  ) values (
    '9a000000-0000-4000-8000-000000000102',
    '9a000000-0000-4000-8000-000000000001',
    '9a000000-0000-4000-8000-000000000010', 'post_file',
    'u/9a000000-0000-4000-8000-000000000001/9a000000-0000-4000-8000-000000000102.pdf',
    'dc-test-a2.pdf', 'application/pdf', 500, false, 'ready',
    true, 'head_range'
  );
  delete from public.attachments
  where id = '9a000000-0000-4000-8000-000000000102';
  select quota_bytes_used into v_used from public.profiles
  where id = '9a000000-0000-4000-8000-000000000001';
  if v_used <> 800 then
    raise exception 'FAIL: 未结算行被删不应改 used，实际 %', v_used;
  end if;

  /* 3) 正常 release 路径不双扣：deleting→deleted 已置 settled=false，再物理删行不回退 */
  insert into public.attachments (
    id, owner_id, post_id, kind, object_key, file_name, mime_type,
    size_bytes, quota_settled, status, verified, verification_method
  ) values (
    '9a000000-0000-4000-8000-000000000103',
    '9a000000-0000-4000-8000-000000000001',
    '9a000000-0000-4000-8000-000000000010', 'post_file',
    'u/9a000000-0000-4000-8000-000000000001/9a000000-0000-4000-8000-000000000103.pdf',
    'dc-test-a3.pdf', 'application/pdf', 400, true, 'ready',
    true, 'head_range'
  );
  update public.profiles set quota_bytes_used = 1200
  where id = '9a000000-0000-4000-8000-000000000001';

  perform public.release_upload(
    '9a000000-0000-4000-8000-000000000103',
    '9a000000-0000-4000-8000-000000000001',
    'deleting'
  );
  select status, quota_settled into v_status, v_settled
  from public.attachments where id = '9a000000-0000-4000-8000-000000000103';
  if v_status <> 'deleting' or v_settled is not true then
    raise exception 'FAIL: deleting 阶段应保留 settled=true（实际 status=% settled=%）', v_status, v_settled;
  end if;

  perform public.release_upload(
    '9a000000-0000-4000-8000-000000000103',
    '9a000000-0000-4000-8000-000000000001',
    'deleted'
  );
  select quota_bytes_used into v_used from public.profiles
  where id = '9a000000-0000-4000-8000-000000000001';
  if v_used <> 800 then
    raise exception 'FAIL: release_upload 结算后 used 应为 800，实际 %', v_used;
  end if;
  select quota_settled into v_settled
  from public.attachments where id = '9a000000-0000-4000-8000-000000000103';
  if v_settled is not false then
    raise exception 'FAIL: release_upload 结算后 settled 应复位为 false';
  end if;

  delete from public.attachments
  where id = '9a000000-0000-4000-8000-000000000103';
  select quota_bytes_used into v_used from public.profiles
  where id = '9a000000-0000-4000-8000-000000000001';
  if v_used <> 800 then
    raise exception 'FAIL: 正常释放后再删行发生双扣（used=%）', v_used;
  end if;

  /* 4) 防误删守卫：仍有非 deleted 附件时拒绝删帖；收尾后级联删除不回退 used */
  insert into public.attachments (
    id, owner_id, post_id, kind, object_key, file_name, mime_type,
    size_bytes, quota_settled, status, verified, verification_method
  ) values (
    '9a000000-0000-4000-8000-000000000104',
    '9a000000-0000-4000-8000-000000000001',
    '9a000000-0000-4000-8000-000000000010', 'post_file',
    'u/9a000000-0000-4000-8000-000000000001/9a000000-0000-4000-8000-000000000104.pdf',
    'dc-test-a4.pdf', 'application/pdf', 300, true, 'ready',
    true, 'head_range'
  );
  update public.profiles set quota_bytes_used = 1100
  where id = '9a000000-0000-4000-8000-000000000001';

  begin
    delete from public.posts where id = '9a000000-0000-4000-8000-000000000010';
    raise exception 'FAIL: 仍有非 deleted 附件时删帖未被拒绝';
  exception
    when others then
      if sqlerrm <> 'STATE_CONFLICT' then raise; end if;
  end;

  perform public.release_upload(
    '9a000000-0000-4000-8000-000000000104',
    '9a000000-0000-4000-8000-000000000001',
    'deleting'
  );
  perform public.release_upload(
    '9a000000-0000-4000-8000-000000000104',
    '9a000000-0000-4000-8000-000000000001',
    'deleted'
  );
  select quota_bytes_used into v_used from public.profiles
  where id = '9a000000-0000-4000-8000-000000000001';
  if v_used <> 800 then
    raise exception 'FAIL: A4 结算后 used 应为 800，实际 %', v_used;
  end if;

  delete from public.posts where id = '9a000000-0000-4000-8000-000000000010';
  select count(*) into v_count from public.attachments
  where post_id = '9a000000-0000-4000-8000-000000000010';
  if v_count <> 0 then
    raise exception 'FAIL: 删帖后附件行应级联清除，剩余 %', v_count;
  end if;
  select quota_bytes_used into v_used from public.profiles
  where id = '9a000000-0000-4000-8000-000000000001';
  if v_used <> 800 then
    raise exception 'FAIL: 级联删除已结算行（settled=false）不应改 used，实际 %', v_used;
  end if;

  /* 5) 漂移保护：used 小于被删行 size 时不破 quota_bytes_used >= 0 */
  update public.profiles set quota_bytes_used = 100
  where id = '9a000000-0000-4000-8000-000000000001';
  insert into public.attachments (
    id, owner_id, post_id, kind, object_key, file_name, mime_type,
    size_bytes, quota_settled, status, verified, verification_method
  ) values (
    '9a000000-0000-4000-8000-000000000105',
    '9a000000-0000-4000-8000-000000000001', null, 'avatar',
    'u/9a000000-0000-4000-8000-000000000001/9a000000-0000-4000-8000-000000000105.png',
    'dc-test-a5.png', 'image/png', 500, true, 'ready',
    true, 'head_range'
  );
  delete from public.attachments
  where id = '9a000000-0000-4000-8000-000000000105';
  select quota_bytes_used into v_used from public.profiles
  where id = '9a000000-0000-4000-8000-000000000001';
  if v_used <> 0 then
    raise exception 'FAIL: 漂移保护应归零（greatest 0），实际 %', v_used;
  end if;

  raise notice 'PASS: 0029 配额回退行为断言通过（直删/未结算/不双扣/守卫/漂移）';
end;
$$;

rollback;