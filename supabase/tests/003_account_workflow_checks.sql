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
