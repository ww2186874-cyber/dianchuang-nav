-- 电创导航 · 成员社区
-- supabase/tests/004_content_workflow_checks.sql
-- 依据：docs/contracts/member-community.md v1.2.0 §7.7、§9.2、§12.2
--
-- 用法：在已应用 0001 → 0014 的测试库中执行；或作为 manual/004 的一部分。
-- 性质：只读系统目录，不创建 Auth 用户、不写 posts/comments/admin_actions。
-- 不验证真实发布/评论/管理员 HTTP；真实 Postgres/HTTP 未执行。

do $$
declare
  v_post_mutation oid;
  v_post_update oid;
  v_comment_create oid;
  v_admin_moderate oid;
  v_oid oid;
  v_def text;
  v_config text[];
  v_token text;
begin
  v_post_mutation := to_regprocedure(
    'public.post_mutation(uuid,uuid,text)'
  )::oid;
  v_post_update := to_regprocedure(
    'public.post_update_published(uuid,uuid,text,text,jsonb,uuid[])'
  )::oid;
  v_comment_create := to_regprocedure(
    'public.comment_create(uuid,uuid,text)'
  )::oid;
  v_admin_moderate := to_regprocedure(
    'public.admin_moderate(uuid,text,uuid,text,text,text)'
  )::oid;

  if v_post_mutation is null then
    raise exception 'FAIL: 缺少 public.post_mutation(uuid,uuid,text)';
  end if;
  if v_post_update is null then
    raise exception 'FAIL: 缺少 public.post_update_published(uuid,uuid,text,text,jsonb,uuid[])';
  end if;
  if v_comment_create is null then
    raise exception 'FAIL: 缺少 public.comment_create(uuid,uuid,text)';
  end if;
  if v_admin_moderate is null then
    raise exception 'FAIL: 缺少 public.admin_moderate(uuid,text,uuid,text,text,text)';
  end if;

  foreach v_oid in array array[
    v_post_mutation, v_post_update, v_comment_create, v_admin_moderate
  ]
  loop
    if not exists (select 1 from pg_proc where oid = v_oid and prosecdef) then
      raise exception 'FAIL: 0014 RPC 必须 security definer';
    end if;
    select proconfig into v_config from pg_proc where oid = v_oid;
    if not (coalesce(v_config, array[]::text[]) @> array['search_path=public, pg_temp']) then
      raise exception 'FAIL: 0014 RPC 必须固定 search_path=public, pg_temp';
    end if;
    if has_function_privilege('anon', v_oid, 'EXECUTE') then
      raise exception 'FAIL: anon 不应能执行 0014 RPC';
    end if;
    if has_function_privilege('authenticated', v_oid, 'EXECUTE') then
      raise exception 'FAIL: authenticated 不应能执行 0014 RPC';
    end if;
    if not has_function_privilege('service_role', v_oid, 'EXECUTE') then
      raise exception 'FAIL: service_role 应能执行 0014 RPC';
    end if;
    if not exists (select 1 from pg_proc where oid = v_oid and prorettype = 'jsonb'::regtype) then
      raise exception 'FAIL: 0014 RPC 必须返回 jsonb';
    end if;
  end loop;

  select prosrc into v_def from pg_proc where oid = v_post_mutation;
  for v_token in select unnest(array[
    'publish', 'withdraw', 'attachments', 'published_at', 'FORBIDDEN',
    'STATE_CONFLICT', 'VALIDATION_FAILED'
  ])
  loop
    if position(v_token in v_def) = 0 then
      raise exception 'FAIL: post_mutation 缺少关键实现标记 %', v_token;
    end if;
  end loop;

  select prosrc into v_def from pg_proc where oid = v_post_update;
  for v_token in select unnest(array[
    'p_attachment_ids', 'attachments', 'STATE_CONFLICT',
    'author_id', 'updated_at', 'details'
  ])
  loop
    if position(v_token in v_def) = 0 then
      raise exception 'FAIL: post_update_published 缺少关键实现标记 %', v_token;
    end if;
  end loop;

  select prosrc into v_def from pg_proc where oid = v_comment_create;
  for v_token in select unnest(array[
    'comments', 'published', 'profiles', 'author_id', 'created_at'
  ])
  loop
    if position(v_token in v_def) = 0 then
      raise exception 'FAIL: comment_create 缺少关键实现标记 %', v_token;
    end if;
  end loop;

  select prosrc into v_def from pg_proc where oid = v_admin_moderate;
  for v_token in select unnest(array[
    'admin_actions', 'post_hide', 'post_restore', 'post_feature',
    'post_unfeature', 'comment_hide', 'comment_restore',
    'is_featured', 'pg_advisory_xact_lock'
  ])
  loop
    if position(v_token in v_def) = 0 then
      raise exception 'FAIL: admin_moderate 缺少关键实现标记 %', v_token;
    end if;
  end loop;

  if not exists (
    select 1 from pg_proc
    where proname = '_content_require_admin'
      and prosrc like '%raw_app_meta_data%'
  ) then
    raise exception 'FAIL: 0014 管理员 helper 未复核 app_metadata';
  end if;

  -- 本阶段明确不实现删除/附件写入/OSS/cleanup。
  if to_regprocedure('public.post_delete(uuid,uuid)') is not null then
    raise exception 'FAIL: 本阶段不应存在 post_delete';
  end if;
end $$;