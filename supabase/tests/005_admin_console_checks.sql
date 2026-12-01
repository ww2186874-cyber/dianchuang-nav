-- 电创导航 · 成员社区
-- supabase/tests/005_admin_console_checks.sql
-- 依据：S83「管理台重构」，0026_admin_console.sql。
--
-- 用法：在已应用 0001 → 0026 的库执行：
--   supabase db query --remote=dlveuxllnuydzlpmzcqn --read-only -f supabase/tests/005_admin_console_checks.sql
-- 性质：只读系统目录断言，不写业务表、不创建 Auth 用户。
-- 行为级验证（看板计数 / 软删除 / 批量隐藏）由 S83 真实浏览器 + 真实 Edge 链路承担。

do $$
declare
  v_delete oid;
  v_bulk oid;
  v_counts oid;
  v_oid oid;
  v_def text;
  v_config text[];
  v_check text;
begin
  v_delete := to_regprocedure(
    'public.admin_content_delete(uuid,uuid,text,text)'
  )::oid;
  v_bulk := to_regprocedure(
    'public.admin_content_bulk_hide(uuid,uuid[],text,text)'
  )::oid;
  v_counts := to_regprocedure(
    'public.admin_dashboard_counts(uuid)'
  )::oid;

  if v_delete is null then
    raise exception 'FAIL: 缺少 public.admin_content_delete(uuid,uuid,text,text)';
  end if;
  if v_bulk is null then
    raise exception 'FAIL: 缺少 public.admin_content_bulk_hide(uuid,uuid[],text,text)';
  end if;
  if v_counts is null then
    raise exception 'FAIL: 缺少 public.admin_dashboard_counts(uuid)';
  end if;

  foreach v_oid in array array[v_delete, v_bulk, v_counts]
  loop
    if not exists (select 1 from pg_proc where oid = v_oid and prosecdef) then
      raise exception 'FAIL: 0026 RPC 必须 security definer';
    end if;
    select proconfig into v_config from pg_proc where oid = v_oid;
    if not (coalesce(v_config, array[]::text[]) @> array['search_path=public, pg_temp']) then
      raise exception 'FAIL: 0026 RPC 必须固定 search_path=public, pg_temp';
    end if;
    if has_function_privilege('anon', v_oid, 'EXECUTE') then
      raise exception 'FAIL: anon 不应能执行 0026 RPC';
    end if;
    if has_function_privilege('authenticated', v_oid, 'EXECUTE') then
      raise exception 'FAIL: authenticated 不应能执行 0026 RPC';
    end if;
    if not has_function_privilege('service_role', v_oid, 'EXECUTE') then
      raise exception 'FAIL: service_role 应能执行 0026 RPC';
    end if;
    if not exists (select 1 from pg_proc where oid = v_oid and prorettype = 'jsonb'::regtype) then
      raise exception 'FAIL: 0026 RPC 必须返回 jsonb';
    end if;
  end loop;

  select prosrc into v_def from pg_proc where oid = v_delete;
  if position('_content_require_admin' in v_def) = 0 then
    raise exception 'FAIL: admin_content_delete 缺少管理员实时复核';
  end if;
  if position('post_delete' in v_def) = 0 then
    raise exception 'FAIL: admin_content_delete 缺少 post_delete 审计';
  end if;

  select prosrc into v_def from pg_proc where oid = v_bulk;
  if position('_content_require_admin' in v_def) = 0 then
    raise exception 'FAIL: admin_content_bulk_hide 缺少管理员实时复核';
  end if;
  if position('post_hide' in v_def) = 0 then
    raise exception 'FAIL: admin_content_bulk_hide 缺少 post_hide 审计';
  end if;

  select prosrc into v_def from pg_proc where oid = v_counts;
  if position('_content_require_admin' in v_def) = 0 then
    raise exception 'FAIL: admin_dashboard_counts 缺少管理员实时复核';
  end if;

  select pg_get_constraintdef(c.oid) into v_check
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public' and t.relname = 'posts'
    and c.conname = 'posts_status_check';

  if v_check is null or position('deleted' in v_check) = 0 then
    raise exception 'FAIL: posts_status_check 未允许 deleted';
  end if;

  raise notice 'PASS: 0026 目录断言通过（3 RPC + deleted 状态）';
end;
$$;