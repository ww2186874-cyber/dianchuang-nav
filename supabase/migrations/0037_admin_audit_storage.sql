-- 电创导航 · 成员社区
-- 0037_admin_audit_storage.sql
-- 依据：T22 余项（审计日志 + 附件/存储管理，仅后端）；spec §10/§12.2.1；S145。
--
-- 变更（仅新增 2 个只读 RPC，不改表）：
--   1. admin_audit_log：admin_actions 列表（actor/nickname/action/target/reason/request/created_at），
--      metadata 在数据库内按 action 白名单键 + 标量值脱敏；脱敏边界绝不返回
--      object_key / signed_url / token / 私密字段；action_filter 可筛；分页 ≤200。
--   2. admin_storage_stats：每成员 quota used/reserved、附件按 status/kind 计数与字节、
--      ready+verified=false 降级计数/字节、总计。
--   3. 两者 security definer + 固定 search_path；EXECUTE 仅 service_role（§B.7）。
--   附件列表本身由 admin-read 直读 attachments 白名单字段（不含 object_key），本迁移不建列表 RPC。
--
-- 回滚（down）：
--   drop function if exists public.admin_audit_log(uuid, text, integer, integer);
--   drop function if exists public.admin_storage_stats(uuid);
--   无表/索引变更。
--
-- 应用（dev）：supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/migrations/0037_admin_audit_storage.sql
-- 行为断言：supabase/tests/015_admin_audit_storage_checks.sql

begin;

-- ---------------------------------------------------------------------------
-- 1. 审计日志：metadata 按 action 类型白名单（仅标量值），绝不返回 object_key/URL/token。
-- ---------------------------------------------------------------------------
create or replace function public.admin_audit_log(
  p_actor_id uuid,
  p_action text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  id bigint,
  actor_user_id uuid,
  actor_nickname text,
  action text,
  target_type text,
  target_id uuid,
  reason text,
  request_id text,
  created_at timestamptz,
  metadata jsonb
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_action text;
  v_limit integer;
  v_offset integer;
  v_actions text[] := array[
    'account_approve', 'account_reject', 'account_disable', 'account_enable',
    'account_delete', 'password_reset_link', 'post_hide', 'post_restore',
    'post_feature', 'post_unfeature', 'post_delete', 'comment_hide',
    'comment_restore', 'comment_delete', 'attachment_delete', 'cleanup_run',
    'report_uphold', 'report_dismiss', 'appeal_approve', 'appeal_reject'
  ];
begin
  perform public._content_require_admin(p_actor_id);

  v_action := nullif(btrim(p_action), '');
  if v_action = 'all' then
    v_action := null;
  end if;
  if v_action is not null and not (v_action = any(v_actions)) then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_limit := p_limit;
  if p_offset is null or p_offset < 0 then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_offset := p_offset;

  return query
    select a.id,
           a.actor_user_id,
           pr.nickname as actor_nickname,
           a.action,
           a.target_type,
           a.target_id,
           a.reason,
           a.request_id,
           a.created_at,
           coalesce((
             select jsonb_object_agg(e.key, e.value)
             from jsonb_each(coalesce(a.metadata, '{}'::jsonb)) e
             where e.key = any(
               case a.action
                 when 'account_approve' then array['from_status','to_status','source','granted_role']
                 when 'account_reject' then array['from_status','to_status']
                 when 'account_disable' then array['from_status','to_status']
                 when 'account_enable' then array['from_status','to_status']
                 when 'account_delete' then array['removed_objects']
                 when 'password_reset_link' then array[]::text[]
                 when 'post_hide' then array['from_status','to_status','from_featured','to_featured']
                 when 'post_restore' then array['from_status','to_status','from_featured','to_featured']
                 when 'post_feature' then array['from_status','to_status','from_featured','to_featured']
                 when 'post_unfeature' then array['from_status','to_status','from_featured','to_featured']
                 when 'post_delete' then array['from_status','to_status','from_featured','to_featured','hard_delete','attachments_removed']
                 when 'comment_hide' then array['from_status','to_status']
                 when 'comment_restore' then array['from_status','to_status']
                 when 'comment_delete' then array['from_status','to_status']
                 when 'attachment_delete' then array['kind','size_bytes','post_id','from_status','to_status','quota_released']
                 when 'cleanup_run' then array['mode','scanned','deleted','failed','error']
                 when 'report_uphold' then array['target_type','target_id','reason','hidden']
                 when 'report_dismiss' then array['target_type','target_id','reason','hidden']
                 when 'appeal_approve' then array['target_type','target_id','restored']
                 when 'appeal_reject' then array['target_type','target_id','restored']
                 else array[]::text[]
               end
             )
             and jsonb_typeof(e.value) in ('string', 'number', 'boolean')
           ), '{}'::jsonb) as metadata
      from public.admin_actions a
      left join public.profiles pr on pr.id = a.actor_user_id
     where (v_action is null or a.action = v_action)
     order by a.created_at desc, a.id desc
     limit v_limit
     offset v_offset;
end;
$$;

revoke all on function public.admin_audit_log(uuid, text, integer, integer) from public;
revoke all on function public.admin_audit_log(uuid, text, integer, integer) from anon, authenticated;
grant execute on function public.admin_audit_log(uuid, text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 2. 存储统计：每成员 quota + 附件 status/kind 计数/字节 + ready 降级计数 + 总计。
-- ---------------------------------------------------------------------------
create or replace function public.admin_storage_stats(p_actor_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
begin
  perform public._content_require_admin(p_actor_id);

  select jsonb_build_object(
    'totals', jsonb_build_object(
      'members', (select count(*) from public.profiles),
      'attachments', (select count(*) from public.attachments),
      'bytes', (select coalesce(sum(size_bytes), 0) from public.attachments),
      'quota_bytes_used', (select coalesce(sum(quota_bytes_used), 0) from public.profiles),
      'quota_reserved_bytes', (select coalesce(sum(quota_reserved_bytes), 0) from public.profiles),
      'degraded_count', (
        select count(*) from public.attachments
        where status = 'ready' and verified = false
      ),
      'degraded_bytes', (
        select coalesce(sum(size_bytes), 0) from public.attachments
        where status = 'ready' and verified = false
      )
    ),
    'by_status', coalesce((
      select jsonb_agg(jsonb_build_object(
        'status', s.status, 'count', s.n, 'bytes', s.bytes
      ) order by s.status)
      from (
        select status, count(*)::bigint as n, coalesce(sum(size_bytes), 0)::bigint as bytes
        from public.attachments group by status
      ) s
    ), '[]'::jsonb),
    'by_kind', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', k.kind, 'count', k.n, 'bytes', k.bytes
      ) order by k.kind)
      from (
        select kind, count(*)::bigint as n, coalesce(sum(size_bytes), 0)::bigint as bytes
        from public.attachments group by kind
      ) k
    ), '[]'::jsonb),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', p.id,
        'nickname', p.nickname,
        'status', p.status,
        'quota_bytes_used', p.quota_bytes_used,
        'quota_reserved_bytes', p.quota_reserved_bytes,
        'quota_limit', 524288000,
        'attachment_count', coalesce(a.n, 0),
        'attachment_bytes', coalesce(a.bytes, 0)
      ) order by p.id)
      from public.profiles p
      left join (
        select owner_id, count(*)::bigint as n, coalesce(sum(size_bytes), 0)::bigint as bytes
        from public.attachments group by owner_id
      ) a on a.owner_id = p.id
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.admin_storage_stats(uuid) from public;
revoke all on function public.admin_storage_stats(uuid) from anon, authenticated;
grant execute on function public.admin_storage_stats(uuid) to service_role;

comment on function public.admin_audit_log(uuid, text, integer, integer)
is '管理员审计日志（仅 service_role）：metadata 按 action 白名单键 + 标量值脱敏；action_filter 可选；limit≤200。';
comment on function public.admin_storage_stats(uuid)
is '管理员存储统计（仅 service_role）：每成员 quota、附件 status/kind 计数/字节、ready 降级计数、总计；不含 object_key。';

notify pgrst, 'reload schema';

commit;