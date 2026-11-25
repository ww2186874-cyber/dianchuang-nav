-- 电创导航 · 成员社区
-- supabase/manual/003_account_workflows.sql
-- 适用：已成功应用 0001 → 0012、尚未应用 0013 的 dev/测试项目。
-- 内容：仅 0013_account_workflows.sql + tests/003_account_workflow_checks.sql；
--       不包含初始安装器、001/002 测试、cleanup cron 或其他迁移。
-- 性质：单事务；任一预检/函数/目录检查失败则不会提交。成功后才 NOTIFY + COMMIT。
--
-- 运行：把本文件整体粘贴到 Supabase SQL Editor 执行（不要分段执行）。
-- 结果：函数已创建并校验；不会创建表、不会改 RLS/配额、不会写业务数据/审计数据。
-- 说明：这是草案脚本，本轮未在真实实例执行；执行前先确认 0001–0012 已安装。

begin;

-- ---------------------------------------------------------------------------
-- 预检：只针对 0001–0012 已安装的 dev；相关函数必须尚不存在
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.profiles') is null
     or to_regclass('public.profile_private') is null
     or to_regclass('public.posts') is null
     or to_regclass('public.admin_actions') is null then
    raise exception '预检失败：0001–0012 未完整安装（缺少 profiles/profile_private/posts/admin_actions）';
  end if;

  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('account_apply', 'admin_review')
  ) then
    raise exception '预检失败：account_apply/admin_review 已存在；不要重复应用 0013';
  end if;
end $$;

-- ===========================================================================
-- 0013_account_workflows.sql（与 supabase/migrations/0013_account_workflows.sql 内容一致）
-- ===========================================================================

-- 电创导航 · 成员社区
-- 0013_account_workflows.sql
-- 依据：docs/contracts/member-community.md v1.1.4 §7.9、§9.1、§10.2、§10.3、§12.2 #1/#12
--
-- 仅新增两个事务 RPC，不改表/RLS/配额：
--   * public.account_apply(...)  ：账号申请/重交，用户级 advisory xact lock，profile+profile_private 原子写；
--   * public.admin_review(...)   ：管理员审批，全局 advisory xact lock，状态+posts+admin_actions 同一事务。
-- 两者 security definer / 固定 search_path / revoke PUBLIC / 只授 service_role。
-- 备注/联系方式：p_apply_note_provided / p_contact_provided=false 时保留已有值
-- （无已有行则为 null）；仅 true 时覆盖为传入值（空串归一为 null，即显式清空）。
-- 不创建 0014_cleanup_cron.sql；清理任务顺延/改名见契约。

-- ---------------------------------------------------------------------------
-- 账号申请：原子覆盖无 profile / pending / rejected / approved；disabled/deleting 拒绝
-- ---------------------------------------------------------------------------
create or replace function public.account_apply(
  p_user_id uuid,
  p_nickname text,
  p_real_name text,
  p_student_id text,
  p_apply_note text default null,
  p_contact text default null,
  p_apply_note_provided boolean default false,
  p_contact_provided boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_nickname text;
  v_real_name text;
  v_student_id text;
  v_apply_note text;
  v_contact text;
  v_status text;
  v_existing_real_name text;
  v_existing_student_id text;
begin
  if p_user_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;

  -- DB 独立校验目标 Auth 用户存在；不止相信 Edge 传入的 uid。
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'NOT_FOUND';
  end if;

  v_nickname := btrim(p_nickname);
  v_real_name := btrim(p_real_name);
  v_student_id := btrim(p_student_id);

  if v_nickname is null or char_length(v_nickname) < 2 or char_length(v_nickname) > 24 then
    raise exception 'VALIDATION_FAILED';
  end if;
  if v_real_name is null or char_length(v_real_name) < 2 or char_length(v_real_name) > 40 then
    raise exception 'VALIDATION_FAILED';
  end if;
  if v_student_id is null or v_student_id !~ '^[A-Za-z0-9]{4,20}$' then
    raise exception 'VALIDATION_FAILED';
  end if;

  if p_apply_note_provided then
    v_apply_note := nullif(btrim(p_apply_note), '');
    if char_length(coalesce(v_apply_note, '')) > 500 then
      raise exception 'VALIDATION_FAILED';
    end if;
  else
    v_apply_note := null;
  end if;

  if p_contact_provided then
    v_contact := nullif(btrim(p_contact), '');
    if char_length(coalesce(v_contact, '')) > 120 then
      raise exception 'VALIDATION_FAILED';
    end if;
  else
    v_contact := null;
  end if;

  -- approved 昵称大小写不敏感唯一；pending 允许重名，但提交时先挡住已占用昵称。
  if exists (
    select 1
    from public.profiles p
    where p.status = 'approved'
      and lower(p.nickname) = lower(v_nickname)
      and p.id <> p_user_id
  ) then
    raise exception 'VALIDATION_FAILED';
  end if;

  -- 同一用户的申请串行化；事务结束自动释放。
  perform pg_advisory_xact_lock(
    hashtextextended('account_apply:' || p_user_id::text, 0)
  );

  select p.status
    into v_status
  from public.profiles p
  where p.id = p_user_id
  for update;

  if not found then
    v_status := null;
  end if;

  if v_status is null then
    insert into public.profiles (id, status, nickname)
    values (p_user_id, 'pending', v_nickname);

    insert into public.profile_private (
      user_id, real_name, student_id, apply_note, contact
    ) values (
      p_user_id, v_real_name, v_student_id, v_apply_note, v_contact
    )
    on conflict (user_id) do update
      set real_name = excluded.real_name,
          student_id = excluded.student_id,
          -- pending/rejected 也遵守 provided 标志：省略时保留原值，显式传入才覆盖/清空。
          apply_note = case
            when p_apply_note_provided then excluded.apply_note
            else profile_private.apply_note
          end,
          contact = case
            when p_contact_provided then excluded.contact
            else profile_private.contact
          end;

    return jsonb_build_object('status', 'pending');
  end if;

  if v_status = 'pending' then
    update public.profiles
      set nickname = v_nickname
    where id = p_user_id;

    insert into public.profile_private (
      user_id, real_name, student_id, apply_note, contact
    ) values (
      p_user_id, v_real_name, v_student_id, v_apply_note, v_contact
    )
    on conflict (user_id) do update
      set real_name = excluded.real_name,
          student_id = excluded.student_id,
          -- pending/rejected 也遵守 provided 标志：省略时保留原值，显式传入才覆盖/清空。
          apply_note = case
            when p_apply_note_provided then excluded.apply_note
            else profile_private.apply_note
          end,
          contact = case
            when p_contact_provided then excluded.contact
            else profile_private.contact
          end;

    return jsonb_build_object('status', 'pending');
  end if;

  if v_status = 'rejected' then
    update public.profiles
      set nickname = v_nickname,
          status = 'pending'
    where id = p_user_id;

    insert into public.profile_private (
      user_id, real_name, student_id, apply_note, contact
    ) values (
      p_user_id, v_real_name, v_student_id, v_apply_note, v_contact
    )
    on conflict (user_id) do update
      set real_name = excluded.real_name,
          student_id = excluded.student_id,
          -- pending/rejected 也遵守 provided 标志：省略时保留原值，显式传入才覆盖/清空。
          apply_note = case
            when p_apply_note_provided then excluded.apply_note
            else profile_private.apply_note
          end,
          contact = case
            when p_contact_provided then excluded.contact
            else profile_private.contact
          end;

    return jsonb_build_object('status', 'pending');
  end if;

  if v_status = 'approved' then
    -- approved 绝不降级；真名/学号不可被普通申请篡改。
    select pp.real_name, pp.student_id
      into v_existing_real_name, v_existing_student_id
    from public.profile_private pp
    where pp.user_id = p_user_id;

    if not found then
      raise exception 'INTERNAL';
    end if;
    if v_existing_real_name is distinct from v_real_name
       or v_existing_student_id is distinct from v_student_id then
      raise exception 'VALIDATION_FAILED';
    end if;

    update public.profiles
      set nickname = v_nickname
    where id = p_user_id;

    if p_apply_note_provided or p_contact_provided then
      update public.profile_private
        set apply_note = case
              when p_apply_note_provided then v_apply_note
              else apply_note
            end,
            contact = case
              when p_contact_provided then v_contact
              else contact
            end
      where user_id = p_user_id;
    end if;

    return jsonb_build_object('status', 'approved');
  end if;

  if v_status = 'disabled' then
    raise exception 'ACCOUNT_DISABLED';
  end if;
  if v_status = 'deleting' then
    raise exception 'ACCOUNT_DELETING';
  end if;

  raise exception 'INTERNAL';
exception
  when unique_violation then
    -- 并发下 approved 昵称唯一索引冲突；统一映射为契约错误码，整函数回滚。
    raise exception 'VALIDATION_FAILED';
end;
$$;

-- ---------------------------------------------------------------------------
-- 管理员审批：全局锁；四重校验；状态+posts+admin_actions 同一事务
-- decision ∈ approve / reject / disable / enable
-- ---------------------------------------------------------------------------
create or replace function public.admin_review(
  p_actor_id uuid,
  p_target_user_id uuid,
  p_decision text,
  p_reason text default null,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor_role text;
  v_actor_status text;
  v_target_is_admin boolean;
  v_target_status text;
  v_target_nickname text;
  v_target_approved_at timestamptz;
  v_private_real_name text;
  v_private_student_id text;
  v_admin_count bigint;
  v_reason text;
  v_request_id text;
  v_action text;
  v_new_status text;
begin
  if p_actor_id is null or p_target_user_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_decision is null
     or p_decision not in ('approve', 'reject', 'disable', 'enable') then
    raise exception 'VALIDATION_FAILED';
  end if;

  v_reason := nullif(btrim(p_reason), '');
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'VALIDATION_FAILED';
  end if;

  v_request_id := nullif(btrim(p_request_id), '');
  if v_request_id is not null and char_length(v_request_id) > 64 then
    raise exception 'VALIDATION_FAILED';
  end if;

  -- 所有审批串行化；这是最后管理员计数与状态变更处于同一 critical section 的关键。
  perform pg_advisory_xact_lock(
    hashtextextended('admin_review:global', 0)
  );

  -- ①/②/③/④：Auth 用户存在、app_metadata.role=admin、profile approved；DB 独立复核。
  select coalesce(u.raw_app_meta_data ->> 'role', '')
    into v_actor_role
  from auth.users u
  where u.id = p_actor_id;

  if not found or v_actor_role <> 'admin' then
    raise exception 'FORBIDDEN';
  end if;

  select p.status
    into v_actor_status
  from public.profiles p
  where p.id = p_actor_id;

  if not found or v_actor_status <> 'approved' then
    raise exception 'FORBIDDEN';
  end if;

  if p_actor_id = p_target_user_id and p_decision = 'reject' then
    raise exception 'FORBIDDEN';
  end if;

  if not exists (select 1 from auth.users u where u.id = p_target_user_id) then
    raise exception 'NOT_FOUND';
  end if;

  select coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin'
    into v_target_is_admin
  from auth.users u
  where u.id = p_target_user_id;

  select p.status, p.nickname, p.approved_at
    into v_target_status, v_target_nickname, v_target_approved_at
  from public.profiles p
  where p.id = p_target_user_id
  for update;

  if not found then
    raise exception 'NOT_FOUND';
  end if;

  select count(*)
    into v_admin_count
  from auth.users u
  join public.profiles p on p.id = u.id
  where coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin'
    and p.status = 'approved';

  if p_decision = 'approve' then
    if v_target_status = 'approved' then
      return jsonb_build_object('status', 'approved');
    end if;
    if v_target_status <> 'pending' then
      raise exception 'STATE_CONFLICT';
    end if;

    if v_target_nickname is null then
      raise exception 'VALIDATION_FAILED';
    end if;

    select pp.real_name, pp.student_id
      into v_private_real_name, v_private_student_id
    from public.profile_private pp
    where pp.user_id = p_target_user_id;

    if not found
       or v_private_real_name is null
       or v_private_student_id is null then
      raise exception 'VALIDATION_FAILED';
    end if;

    if exists (
      select 1
      from public.profiles p
      where p.status = 'approved'
        and lower(p.nickname) = lower(v_target_nickname)
        and p.id <> p_target_user_id
    ) then
      raise exception 'VALIDATION_FAILED';
    end if;

    update public.profiles
      set status = 'approved',
          approved_at = now()
    where id = p_target_user_id;

    v_action := 'account_approve';
    v_new_status := 'approved';

  elsif p_decision = 'reject' then
    if v_target_status = 'rejected' then
      return jsonb_build_object('status', 'rejected');
    end if;
    if v_target_status <> 'pending' then
      raise exception 'STATE_CONFLICT';
    end if;
    if v_reason is null then
      raise exception 'VALIDATION_FAILED';
    end if;

    update public.profiles
      set status = 'rejected'
    where id = p_target_user_id;

    v_action := 'account_reject';
    v_new_status := 'rejected';

  elsif p_decision = 'disable' then
    if v_target_status = 'disabled' then
      return jsonb_build_object('status', 'disabled');
    end if;
    if v_target_status <> 'approved' then
      raise exception 'STATE_CONFLICT';
    end if;
    if v_target_is_admin and v_admin_count <= 1 then
      raise exception 'FORBIDDEN';
    end if;
    if v_reason is null then
      raise exception 'VALIDATION_FAILED';
    end if;

    update public.profiles
      set status = 'disabled'
    where id = p_target_user_id;

    update public.posts
      set status = 'hidden',
          is_featured = false
    where author_id = p_target_user_id
      and status = 'published';

    v_action := 'account_disable';
    v_new_status := 'disabled';

  else
    -- enable
    if v_target_status = 'approved' then
      return jsonb_build_object('status', 'approved');
    end if;
    if v_target_status <> 'disabled' then
      raise exception 'STATE_CONFLICT';
    end if;
    if v_target_nickname is null then
      raise exception 'VALIDATION_FAILED';
    end if;
    if v_reason is null then
      raise exception 'VALIDATION_FAILED';
    end if;

    update public.profiles
      set status = 'approved',
          approved_at = coalesce(v_target_approved_at, now())
    where id = p_target_user_id;

    v_action := 'account_enable';
    v_new_status := 'approved';
  end if;

  -- 与状态变更同一事务；审计失败则整个函数回滚。
  insert into public.admin_actions (
    actor_user_id,
    action,
    target_type,
    target_id,
    reason,
    request_id,
    metadata
  ) values (
    p_actor_id,
    v_action,
    'profile',
    p_target_user_id,
    v_reason,
    v_request_id,
    jsonb_build_object(
      'from_status', v_target_status,
      'to_status', v_new_status
    )
  );

  return jsonb_build_object('status', v_new_status);
exception
  when unique_violation then
    -- 目标昵称被并发占用时回滚整个审批事务，Edge 映射为 VALIDATION_FAILED。
    raise exception 'VALIDATION_FAILED';
end;
$$;

-- ---------------------------------------------------------------------------
-- EXECUTE：只授 service_role；客户端/anon/authenticated 不可直接调用
-- ---------------------------------------------------------------------------
revoke all on function public.account_apply(
  uuid, text, text, text, text, text, boolean, boolean
) from public;
revoke all on function public.account_apply(
  uuid, text, text, text, text, text, boolean, boolean
) from anon, authenticated;
grant execute on function public.account_apply(
  uuid, text, text, text, text, text, boolean, boolean
) to service_role;

revoke all on function public.admin_review(
  uuid, uuid, text, text, text
) from public;
revoke all on function public.admin_review(
  uuid, uuid, text, text, text
) from anon, authenticated;
grant execute on function public.admin_review(
  uuid, uuid, text, text, text
) to service_role;

comment on function public.account_apply(
  uuid, text, text, text, text, text, boolean, boolean
) is '事务型账号申请（service_role only）：用户级 advisory 锁，profile+profile_private 原子写；approved 不降级。';

comment on function public.admin_review(
  uuid, uuid, text, text, text
) is '事务型管理员审批（service_role only）：全局 advisory 锁，四重校验，状态+posts+admin_actions 原子提交。';

-- ===========================================================================
-- 003_account_workflow_checks.sql（仅目录/权限/关键实现标记检查；不写业务数据）
-- ===========================================================================
-- 电创导航 · 成员社区
-- supabase/tests/003_account_workflow_checks.sql
-- 依据：docs/contracts/member-community.md v1.1.4 §7.9、§7.12、§10.2、§10.3
--
-- 用法：在已应用 0001 → 0013 的测试库中执行（SQL Editor / psql -f），
--       或作为 supabase/manual/003_account_workflows.sql 的一部分执行。
-- 性质：只读系统目录，不创建 Auth 用户、不写业务数据；任一检查失败 raise exception。
-- 本脚本不验证真实审批行为（需要 Auth fixture），只验证 RPC 签名/安全属性/关键实现标记。

do $$
declare
  v_account_oid oid;
  v_admin_oid oid;
  v_secdef boolean;
  v_rettype regtype;
  v_config text[];
  v_acl aclitem[];
  v_def text;
begin
  v_account_oid := to_regprocedure(
    'public.account_apply(uuid,text,text,text,text,text,boolean,boolean)'
  )::oid;
  v_admin_oid := to_regprocedure(
    'public.admin_review(uuid,uuid,text,text,text)'
  )::oid;

  if v_account_oid is null then
    raise exception 'FAIL: 缺少 public.account_apply(uuid,text,text,text,text,text,boolean,boolean)';
  end if;
  if v_admin_oid is null then
    raise exception 'FAIL: 缺少 public.admin_review(uuid,uuid,text,text,text)';
  end if;

  select p.prosecdef, p.prorettype, p.proconfig,
         coalesce(p.proacl, acldefault('f', p.proowner))
    into v_secdef, v_rettype, v_config, v_acl
  from pg_proc p
  where p.oid = v_account_oid;

  if not v_secdef then
    raise exception 'FAIL: account_apply 不是 security definer';
  end if;
  if v_rettype <> 'jsonb'::regtype then
    raise exception 'FAIL: account_apply 返回类型不是 jsonb';
  end if;
  if v_config is null
     or not (v_config @> array['search_path=public, pg_temp']) then
    raise exception 'FAIL: account_apply 未固定 search_path=public, pg_temp';
  end if;
  if exists (
    select 1 from aclexplode(v_acl) a
    where a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ) then
    raise exception 'FAIL: account_apply 仍向 PUBLIC 授予 EXECUTE';
  end if;
  if not has_function_privilege('service_role', v_account_oid, 'EXECUTE') then
    raise exception 'FAIL: account_apply 未授予 service_role EXECUTE';
  end if;
  if has_function_privilege('anon', v_account_oid, 'EXECUTE')
     or has_function_privilege('authenticated', v_account_oid, 'EXECUTE') then
    raise exception 'FAIL: account_apply 不应授予 anon/authenticated';
  end if;

  select p.prosecdef, p.prorettype, p.proconfig,
         coalesce(p.proacl, acldefault('f', p.proowner))
    into v_secdef, v_rettype, v_config, v_acl
  from pg_proc p
  where p.oid = v_admin_oid;

  if not v_secdef then
    raise exception 'FAIL: admin_review 不是 security definer';
  end if;
  if v_rettype <> 'jsonb'::regtype then
    raise exception 'FAIL: admin_review 返回类型不是 jsonb';
  end if;
  if v_config is null
     or not (v_config @> array['search_path=public, pg_temp']) then
    raise exception 'FAIL: admin_review 未固定 search_path=public, pg_temp';
  end if;
  if exists (
    select 1 from aclexplode(v_acl) a
    where a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ) then
    raise exception 'FAIL: admin_review 仍向 PUBLIC 授予 EXECUTE';
  end if;
  if not has_function_privilege('service_role', v_admin_oid, 'EXECUTE') then
    raise exception 'FAIL: admin_review 未授予 service_role EXECUTE';
  end if;
  if has_function_privilege('anon', v_admin_oid, 'EXECUTE')
     or has_function_privilege('authenticated', v_admin_oid, 'EXECUTE') then
    raise exception 'FAIL: admin_review 不应授予 anon/authenticated';
  end if;

  v_def := pg_get_functiondef(v_account_oid);
  if position('pg_advisory_xact_lock' in v_def) = 0 then
    raise exception 'FAIL: account_apply 缺少用户级 advisory xact lock';
  end if;
  if position('for update' in lower(v_def)) = 0 then
    raise exception 'FAIL: account_apply 缺少 profile 行锁';
  end if;
  if position('auth.users' in v_def) = 0 then
    raise exception 'FAIL: account_apply 未独立校验 auth.users';
  end if;
  if position('profile_private' in v_def) = 0 then
    raise exception 'FAIL: account_apply 未写 profile_private';
  end if;
  if position('ACCOUNT_DISABLED' in v_def) = 0
     or position('ACCOUNT_DELETING' in v_def) = 0 then
    raise exception 'FAIL: account_apply 缺少 disabled/deleting 错误码';
  end if;
  if position('jsonb_build_object' in v_def) = 0 then
    raise exception 'FAIL: account_apply 未返回明确 jsonb';
  end if;
  if position('unique_violation' in v_def) = 0 then
    raise exception 'FAIL: account_apply 未把并发昵称冲突映射为契约错误';
  end if;
  if position('profile_private.apply_note' in v_def) = 0
     or position('profile_private.contact' in v_def) = 0 then
    raise exception 'FAIL: account_apply 的 pending/rejected 未按 provided 标志保留备注/联系方式';
  end if;

  v_def := pg_get_functiondef(v_admin_oid);
  if position('pg_advisory_xact_lock' in v_def) = 0 then
    raise exception 'FAIL: admin_review 缺少全局 advisory xact lock';
  end if;
  if position('raw_app_meta_data' in v_def) = 0 then
    raise exception 'FAIL: admin_review 未校验 app_metadata admin';
  end if;
  if position('auth.users' in v_def) = 0 then
    raise exception 'FAIL: admin_review 未校验 Auth 用户存在';
  end if;
  if position('admin_actions' in v_def) = 0 then
    raise exception 'FAIL: admin_review 未写 admin_actions';
  end if;
  if position('v_admin_count' in v_def) = 0 then
    raise exception 'FAIL: admin_review 缺少最后管理员事务计数';
  end if;
  if position('public.posts' in v_def) = 0 then
    raise exception 'FAIL: admin_review 未在 disable 时更新 posts';
  end if;
  if position('FORBIDDEN' in v_def) = 0
     or position('STATE_CONFLICT' in v_def) = 0 then
    raise exception 'FAIL: admin_review 缺少 FORBIDDEN/STATE_CONFLICT';
  end if;
  if position('account_approve' in v_def) = 0
     or position('account_reject' in v_def) = 0
     or position('account_disable' in v_def) = 0
     or position('account_enable' in v_def) = 0 then
    raise exception 'FAIL: admin_review 缺少四种审计 action';
  end if;
  if position('jsonb_build_object' in v_def) = 0 then
    raise exception 'FAIL: admin_review 未返回明确 jsonb';
  end if;
  if position('unique_violation' in v_def) = 0 then
    raise exception 'FAIL: admin_review 未把并发昵称冲突映射为契约错误';
  end if;

  -- 默认参数/参数名检查：Edge 的 RPC 调用必须与签名一致。
  v_def := pg_get_function_arguments(v_account_oid);
  if position('p_apply_note_provided boolean' in v_def) = 0
     or position('p_contact_provided boolean' in v_def) = 0 then
    raise exception 'FAIL: account_apply 缺少 apply_note/contact provided 参数';
  end if;

  v_def := pg_get_function_arguments(v_admin_oid);
  if position('p_actor_id uuid' in v_def) = 0
     or position('p_target_user_id uuid' in v_def) = 0
     or position('p_decision text' in v_def) = 0 then
    raise exception 'FAIL: admin_review 参数签名不符';
  end if;
end $$;

-- 目录检查通过后才提交；任何失败保持未提交/回滚。
notify pgrst, 'reload schema';
commit;
