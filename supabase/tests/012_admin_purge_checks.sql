-- 电创导航 · 成员社区
-- supabase/tests/012_admin_purge_checks.sql
-- 依据：S140 / T15（C12 管理员删附件）、T21（硬删除 + 附件/OSS 清理），0034_admin_purge_attachment.sql。
--
-- 用法（dev）：
--   supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/tests/012_admin_purge_checks.sql
-- 性质：单事务自造 dc-test-* 夹具 + 断言 + rollback —— 真库真执行，**不留任何数据**。
-- 覆盖：t15_*（附件 begin/finish、配额只扣一次、审计、幂等、in-progress 拒绝、头像指针清理）
--       t21_*（硬删帖 begin/finish、附件对象删除后的配额/审计、物理删帖、幂等、in-progress 拒绝）。

begin;

-- ---------------------------------------------------------------------------
-- 一、目录断言
-- ---------------------------------------------------------------------------
do $test$
declare
  v_def text;
  v_proc oid;
  v_config text[];
  v_count integer;
begin
  foreach v_def in array array[
    'public.admin_attachment_begin_delete(uuid,uuid,text,text)',
    'public.admin_attachment_finish_delete(uuid,uuid,text,text)',
    'public.admin_post_purge_begin(uuid,uuid,text,text)',
    'public.admin_post_purge_finish(uuid,uuid,text,text,text)'
  ]
  loop
    v_proc := to_regprocedure(v_def)::oid;
    if v_proc is null then
      raise exception 't15_t21_catalog: 缺少 RPC %', v_def;
    end if;
    if not exists (select 1 from pg_proc where oid = v_proc and prosecdef) then
      raise exception 't15_t21_catalog: % 必须 security definer', v_def;
    end if;
    select proconfig into v_config from pg_proc where oid = v_proc;
    if not (coalesce(v_config, array[]::text[]) @> array['search_path=public, pg_temp']) then
      raise exception 't15_t21_catalog: % 必须固定 search_path', v_def;
    end if;
    if not exists (select 1 from pg_proc where oid = v_proc and prorettype = 'jsonb'::regtype) then
      raise exception 't15_t21_catalog: % 必须返回 jsonb', v_def;
    end if;
    if has_function_privilege('anon', v_proc, 'EXECUTE')
       or has_function_privilege('authenticated', v_proc, 'EXECUTE') then
      raise exception 't15_t21_catalog: anon/authenticated 不应执行 %', v_def;
    end if;
    if not has_function_privilege('service_role', v_proc, 'EXECUTE') then
      raise exception 't15_t21_catalog: service_role 应能执行 %', v_def;
    end if;
  end loop;

  select count(*) into v_count
  from pg_constraint
  where conrelid = 'public.admin_actions'::regclass
    and conname = 'admin_actions_action_check'
    and pg_get_constraintdef(oid) like '%attachment_delete%'
    and pg_get_constraintdef(oid) like '%post_delete%';
  if v_count <> 1 then
    raise exception 't15_t21_catalog: admin_actions 缺少 attachment_delete/post_delete 枚举';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.attachments'::regclass
      and tgname = 'attachments_refund_quota_on_delete'
      and not tgisinternal
  ) then
    raise exception 't15_t21_catalog: 缺少 0029 配额回退触发器';
  end if;

  raise notice 't15_t21_catalog: PASS（RPC 4 个 + 授权 + 审计枚举 + 0029 触发器）';
end;
$test$;

-- ---------------------------------------------------------------------------
-- 二、夹具（dc-test-*，全部随事务回滚）
-- ---------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data)
values
  ('00000000-0000-0000-0000-000000000000',
   '9c000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
   'dc-test-admin-purge@example.invalid', '{"role":"admin"}'::jsonb),
  ('00000000-0000-0000-0000-000000000000',
   '9c000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated',
   'dc-test-owner-purge@example.invalid', '{}'::jsonb);

insert into public.profiles (id, status, nickname, approved_at, quota_bytes_used, quota_reserved_bytes)
values
  ('9c000000-0000-4000-8000-000000000001', 'approved', 'dc-test-admin-purge', now(), 0, 0),
  ('9c000000-0000-4000-8000-000000000002', 'approved', 'dc-test-owner-purge', now(), 2800, 50);

insert into public.posts (id, author_id, type, title, details, status, published_at)
values
  ('9c000000-0000-4000-8000-000000000010',
   '9c000000-0000-4000-8000-000000000002', 'other', 'dc-test t15 帖',
   '{"body":"t15"}'::jsonb, 'published', now()),
  ('9c000000-0000-4000-8000-000000000011',
   '9c000000-0000-4000-8000-000000000002', 'other', 'dc-test t21 帖',
   '{"body":"t21"}'::jsonb, 'published', now()),
  ('9c000000-0000-4000-8000-000000000012',
   '9c000000-0000-4000-8000-000000000002', 'other', 'dc-test t21 进行中',
   '{"body":"t21 inflight"}'::jsonb, 'published', now());

insert into public.attachments (
  id, owner_id, post_id, kind, object_key, file_name, mime_type,
  size_bytes, quota_settled, status, verified, verification_method
) values
  ('9c000000-0000-4000-8000-000000000101',
   '9c000000-0000-4000-8000-000000000002', '9c000000-0000-4000-8000-000000000010', 'post_file',
   'u/9c000000-0000-4000-8000-000000000002/9c000000-0000-4000-8000-000000000101.pdf',
   'dc-test-t15.pdf', 'application/pdf', 1000, true, 'ready', true, 'head_range'),
  ('9c000000-0000-4000-8000-000000000102',
   '9c000000-0000-4000-8000-000000000002', '9c000000-0000-4000-8000-000000000011', 'post_file',
   'u/9c000000-0000-4000-8000-000000000002/9c000000-0000-4000-8000-000000000102.pdf',
   'dc-test-t21-a.pdf', 'application/pdf', 800, true, 'ready', true, 'head_range'),
  ('9c000000-0000-4000-8000-000000000103',
   '9c000000-0000-4000-8000-000000000002', '9c000000-0000-4000-8000-000000000011', 'post_file',
   'u/9c000000-0000-4000-8000-000000000002/9c000000-0000-4000-8000-000000000103.png',
   'dc-test-t21-b.png', 'image/png', 700, true, 'ready', true, 'head_range'),
  ('9c000000-0000-4000-8000-000000000104',
   '9c000000-0000-4000-8000-000000000002', null, 'avatar',
   'u/9c000000-0000-4000-8000-000000000002/9c000000-0000-4000-8000-000000000104.png',
   'dc-test-avatar.png', 'image/png', 300, true, 'ready', true, 'head_range'),
  ('9c000000-0000-4000-8000-000000000105',
   '9c000000-0000-4000-8000-000000000002', '9c000000-0000-4000-8000-000000000012', 'post_file',
   'u/9c000000-0000-4000-8000-000000000002/9c000000-0000-4000-8000-000000000105.pdf',
   'dc-test-inflight.pdf', 'application/pdf', 50, false, 'uploading', false, null);

update public.profiles
  set avatar_attachment_id = '9c000000-0000-4000-8000-000000000104'
  where id = '9c000000-0000-4000-8000-000000000002';

-- ---------------------------------------------------------------------------
-- 三、t15_*：管理员删附件（C12）
-- ---------------------------------------------------------------------------
do $test$
declare
  v_begin jsonb;
  v_finish jsonb;
  v_status text;
  v_settled boolean;
  v_used bigint;
  v_audit integer;
  v_caught boolean;
begin
  -- 1) begin → deleting，保留 settled=true
  v_begin := public.admin_attachment_begin_delete(
    '9c000000-0000-4000-8000-000000000001',
    '9c000000-0000-4000-8000-000000000101',
    't15 删附件', 't15-req-1'
  );
  if v_begin ->> 'status' <> 'deleting' or (v_begin ->> 'changed')::boolean is not true then
    raise exception 't15_begin: 预期 deleting/changed=true，实际 %', v_begin;
  end if;
  if (v_begin ->> 'quota_settled')::boolean is not true or v_begin ->> 'object_key' is null then
    raise exception 't15_begin: object_key/settled 缺失：%', v_begin;
  end if;

  select status, quota_settled into v_status, v_settled
  from public.attachments where id = '9c000000-0000-4000-8000-000000000101';
  if v_status <> 'deleting' or v_settled is not true then
    raise exception 't15_begin: 行状态不符（%, %）', v_status, v_settled;
  end if;

  -- 2) 模拟 Edge 已删对象 → finish：deleted + used -= size + 一条审计
  v_finish := public.admin_attachment_finish_delete(
    '9c000000-0000-4000-8000-000000000001',
    '9c000000-0000-4000-8000-000000000101',
    't15 删附件', 't15-req-1'
  );
  if v_finish ->> 'status' <> 'deleted' or (v_finish ->> 'changed')::boolean is not true
     or (v_finish ->> 'quota_released')::boolean is not true then
    raise exception 't15_finish: 预期 deleted/changed/quota=true，实际 %', v_finish;
  end if;

  select status, quota_settled into v_status, v_settled
  from public.attachments where id = '9c000000-0000-4000-8000-000000000101';
  if v_status <> 'deleted' or v_settled is not false then
    raise exception 't15_finish: 行状态不符（%, %）', v_status, v_settled;
  end if;

  select quota_bytes_used into v_used from public.profiles
  where id = '9c000000-0000-4000-8000-000000000002';
  if v_used <> 1800 then
    raise exception 't15_finish: used 应 1800，实际 %', v_used;
  end if;

  select count(*) into v_audit from public.admin_actions
  where action = 'attachment_delete' and target_id = '9c000000-0000-4000-8000-000000000101';
  if v_audit <> 1 then
    raise exception 't15_audit: attachment_delete 应 1 条，实际 %', v_audit;
  end if;

  -- 3) 幂等 finish：不重复扣配额、不重复审计
  v_finish := public.admin_attachment_finish_delete(
    '9c000000-0000-4000-8000-000000000001',
    '9c000000-0000-4000-8000-000000000101',
    't15 删附件', 't15-req-1'
  );
  if (v_finish ->> 'changed')::boolean is not false then
    raise exception 't15_idempotent: 重复 finish 应 changed=false：%', v_finish;
  end if;
  select quota_bytes_used into v_used from public.profiles
  where id = '9c000000-0000-4000-8000-000000000002';
  select count(*) into v_audit from public.admin_actions
  where action = 'attachment_delete' and target_id = '9c000000-0000-4000-8000-000000000101';
  if v_used <> 1800 or v_audit <> 1 then
    raise exception 't15_idempotent: 配额/审计被重复（used=%, audit=%）', v_used, v_audit;
  end if;

  -- 4) 已删除行 begin → deleted/changed=false
  v_begin := public.admin_attachment_begin_delete(
    '9c000000-0000-4000-8000-000000000001',
    '9c000000-0000-4000-8000-000000000101',
    't15 删附件', 't15-req-1'
  );
  if v_begin ->> 'status' <> 'deleted' or (v_begin ->> 'changed')::boolean is not false then
    raise exception 't15_begin_deleted: %', v_begin;
  end if;

  -- 5) 进行中上传不得删（STATE_CONFLICT）
  v_caught := false;
  begin
    perform public.admin_attachment_begin_delete(
      '9c000000-0000-4000-8000-000000000001',
      '9c000000-0000-4000-8000-000000000105',
      't15 in-flight', 't15-req-2'
    );
  exception when others then
    if sqlerrm = 'STATE_CONFLICT' then v_caught := true; else raise; end if;
  end;
  if not v_caught then
    raise exception 't15_inflight: uploading 附件未被拒绝';
  end if;

  -- 6) 删头像时清空 profiles.avatar_attachment_id
  perform public.admin_attachment_begin_delete(
    '9c000000-0000-4000-8000-000000000001',
    '9c000000-0000-4000-8000-000000000104',
    't15 删头像', 't15-req-3'
  );
  perform public.admin_attachment_finish_delete(
    '9c000000-0000-4000-8000-000000000001',
    '9c000000-0000-4000-8000-000000000104',
    't15 删头像', 't15-req-3'
  );
  if exists (
    select 1 from public.profiles
    where id = '9c000000-0000-4000-8000-000000000002'
      and avatar_attachment_id is not null
  ) then
    raise exception 't15_avatar: 删除头像后指针未清空';
  end if;
  select quota_bytes_used into v_used from public.profiles
  where id = '9c000000-0000-4000-8000-000000000002';
  if v_used <> 1500 then
    raise exception 't15_avatar: 头像配额应释放到 1500，实际 %', v_used;
  end if;

  raise notice 't15_*: PASS（删附件/配额/审计/幂等/进行中拒绝/头像指针）';
end;
$test$;

-- ---------------------------------------------------------------------------
-- 四、t21_*：管理员硬删除帖子（T21）
-- ---------------------------------------------------------------------------
do $test$
declare
  v_begin jsonb;
  v_finish jsonb;
  v_post jsonb;
  v_used bigint;
  v_count integer;
  v_audit integer;
  v_caught boolean;
begin
  -- 1) begin：post deleted + 附件 deleting；有未完成附件时拒绝
  v_begin := public.admin_post_purge_begin(
    '9c000000-0000-4000-8000-000000000001',
    '9c000000-0000-4000-8000-000000000011',
    't21 硬删帖', 't21-req-1'
  );
  if v_begin ->> 'status' <> 'deleted' or (v_begin ->> 'changed')::boolean is not true
     or (v_begin ->> 'attachments_pending')::int <> 2 then
    raise exception 't21_begin: %', v_begin;
  end if;
  if (select status from public.posts where id = '9c000000-0000-4000-8000-000000000011') <> 'deleted' then
    raise exception 't21_begin: posts.status 未置 deleted';
  end if;
  select count(*) into v_count from public.attachments
  where post_id = '9c000000-0000-4000-8000-000000000011' and status <> 'deleting';
  if v_count <> 0 then
    raise exception 't21_begin: 附件未全部进入 deleting（剩余 %）', v_count;
  end if;

  -- 2) 附件未全部 deleted 时 finish 应 409
  v_caught := false;
  begin
    perform public.admin_post_purge_finish(
      '9c000000-0000-4000-8000-000000000001',
      '9c000000-0000-4000-8000-000000000011',
      't21 硬删帖', 't21-req-1', 'published'
    );
  exception when others then
    if sqlerrm = 'STATE_CONFLICT' then v_caught := true; else raise; end if;
  end;
  if not v_caught then
    raise exception 't21_finish_early: 附件未删完时未被拒绝';
  end if;

  -- 3) 模拟 Edge 逐附件删对象 → finish：配额逐条释放 + attachment_delete 审计
  foreach v_finish in array array[
    public.admin_attachment_finish_delete(
      '9c000000-0000-4000-8000-000000000001',
      '9c000000-0000-4000-8000-000000000102',
      't21 删附件', 't21-req-2'
    ),
    public.admin_attachment_finish_delete(
      '9c000000-0000-4000-8000-000000000001',
      '9c000000-0000-4000-8000-000000000103',
      't21 删附件', 't21-req-3'
    )
  ]
  loop
    if v_finish ->> 'status' <> 'deleted' or (v_finish ->> 'changed')::boolean is not true then
      raise exception 't21_attachment_finish: %', v_finish;
    end if;
  end loop;

  select quota_bytes_used into v_used from public.profiles
  where id = '9c000000-0000-4000-8000-000000000002';
  if v_used <> 0 then
    raise exception 't21_quota: 两附件释放后 used 应 0，实际 %', v_used;
  end if;

  -- 4) finish 物理删帖 + post_delete 审计（rollback 外不可恢复）
  v_post := public.admin_post_purge_finish(
    '9c000000-0000-4000-8000-000000000001',
    '9c000000-0000-4000-8000-000000000011',
    't21 硬删帖', 't21-req-1', 'published'
  );
  if v_post ->> 'status' <> 'deleted' or (v_post ->> 'changed')::boolean is not true
     or (v_post ->> 'attachments_removed')::int <> 2 then
    raise exception 't21_finish: %', v_post;
  end if;
  if exists (select 1 from public.posts where id = '9c000000-0000-4000-8000-000000000011') then
    raise exception 't21_finish: 帖子行未被物理删除';
  end if;
  if exists (select 1 from public.attachments where post_id = '9c000000-0000-4000-8000-000000000011') then
    raise exception 't21_finish: 附件行未被级联清除';
  end if;

  select count(*) into v_audit from public.admin_actions
  where action = 'post_delete' and target_id = '9c000000-0000-4000-8000-000000000011'
    and (metadata ->> 'hard_delete')::boolean is true;
  if v_audit <> 1 then
    raise exception 't21_audit: post_delete 应 1 条，实际 %', v_audit;
  end if;
  select count(*) into v_audit from public.admin_actions
  where action = 'attachment_delete'
    and target_id in (
      '9c000000-0000-4000-8000-000000000102',
      '9c000000-0000-4000-8000-000000000103'
    );
  if v_audit <> 2 then
    raise exception 't21_audit: attachment_delete 应 2 条，实际 %', v_audit;
  end if;

  -- 5) 幂等 finish：不重复审计/配额；帖子已不存在返回 changed=false
  v_post := public.admin_post_purge_finish(
    '9c000000-0000-4000-8000-000000000001',
    '9c000000-0000-4000-8000-000000000011',
    't21 硬删帖', 't21-req-1', 'published'
  );
  if (v_post ->> 'changed')::boolean is not false then
    raise exception 't21_idempotent: %', v_post;
  end if;
  select count(*) into v_audit from public.admin_actions
  where action = 'post_delete' and target_id = '9c000000-0000-4000-8000-000000000011';
  if v_audit <> 1 then
    raise exception 't21_idempotent: 审计被重复';
  end if;

  -- 6) 仍有进行中附件时 begin 拒绝，且不改变帖子状态
  v_caught := false;
  begin
    perform public.admin_post_purge_begin(
      '9c000000-0000-4000-8000-000000000001',
      '9c000000-0000-4000-8000-000000000012',
      't21 in-flight', 't21-req-4'
    );
  exception when others then
    if sqlerrm = 'STATE_CONFLICT' then v_caught := true; else raise; end if;
  end;
  if not v_caught then
    raise exception 't21_inflight: uploading 附件未被拒绝';
  end if;
  if (select status from public.posts where id = '9c000000-0000-4000-8000-000000000012') <> 'published' then
    raise exception 't21_inflight: 拒绝时帖子状态被改变';
  end if;

  raise notice 't21_*: PASS（硬删帖/对象后结算/审计保留/物理删帖/幂等/进行中拒绝）';
end;
$test$;

select 't15_t21: PASS 012 管理员删附件 + 硬删帖目录/行为断言（单事务 rollback，零残留）' as result;
rollback;