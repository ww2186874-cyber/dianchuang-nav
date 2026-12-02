-- 0028_reports_appeals.sql
-- 依据：S100「治理：举报 / 申诉全链路」。
--
-- 变更：
--   1. admin_actions 的动作/目标类型枚举补 report_* / appeal_* 与 report / appeal。
--   2. reports：举报（post/comment 多态目标；每人每目标一条；pending/resolved/rejected）。
--   3. appeals：申诉（仅被隐藏内容的作者；每目标一条；pending/approved/rejected）。
--   4. RLS：举报人 / 申诉人 insert + select_own；管理员 all（读列表与处理）。
--   5. RPC：report_create / report_review / appeal_create / appeal_review（service_role only）。
--   6. admin_dashboard_counts 增 reports_pending / appeals_pending（看板计数）。
--   7. admin-read 的列表读取走 service_role 直读（actions reports / appeals）。
--
-- 边界：
--   * 举报/申诉的写入与处理只经 Edge（report-create / report-review / appeal-create /
--     appeal-review），RPC 只授 service_role；客户端列权限 + RLS 只是第二道防线。
--   * uphold 联动 0014 的 admin_moderate('hide')、approve 联动 admin_moderate('restore')：
--     目标已隐藏/已恢复/已删除时返回 STATE_CONFLICT / NOT_FOUND，处理动作仍落状态，
--     不阻断举报/申诉的最终处置（内容状态由既有 hide/restore 流程与审计负责）。
--   * 举报/申诉本身不做物理删除；处理结果保留 handle_note / note 作为处置说明。
--
-- 回滚（down）：
--   drop function public.appeal_review(uuid, uuid, text, text, text);
--   drop function public.appeal_create(uuid, text, uuid, text);
--   drop function public.report_review(uuid, uuid, text, text, text);
--   drop function public.report_create(uuid, text, uuid, text, text);
--   create or replace function public.admin_dashboard_counts(p_actor_id uuid) ... -- 恢复 0026 版本
--   drop table public.appeals;
--   drop table public.reports;
--   alter table public.admin_actions drop constraint admin_actions_action_check;
--   alter table public.admin_actions drop constraint admin_actions_target_type_check;
--   -- 再按 0007 原文重建两个 check 约束
--
-- 应用（dev）：supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/migrations/0028_reports_appeals.sql
-- 行为断言：supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/tests/006_reports_appeals_checks.sql

-- ---------------------------------------------------------------------------
-- 1. 审计枚举：举报 / 申诉动作与目标类型
-- ---------------------------------------------------------------------------
alter table public.admin_actions drop constraint if exists admin_actions_action_check;

alter table public.admin_actions
  add constraint admin_actions_action_check
  check (action in (
    'account_approve',
    'account_reject',
    'account_disable',
    'account_enable',
    'account_delete',
    'password_reset_link',
    'post_hide',
    'post_restore',
    'post_feature',
    'post_unfeature',
    'post_delete',
    'comment_hide',
    'comment_restore',
    'comment_delete',
    'attachment_delete',
    'cleanup_run',
    'report_uphold',
    'report_dismiss',
    'appeal_approve',
    'appeal_reject'
  ));

alter table public.admin_actions drop constraint if exists admin_actions_target_type_check;

alter table public.admin_actions
  add constraint admin_actions_target_type_check
  check (target_type in (
    'profile', 'post', 'comment', 'attachment', 'system', 'report', 'appeal'
  ));

-- ---------------------------------------------------------------------------
-- 2. 举报表
-- ---------------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null,
  target_id uuid not null,
  reason text not null,
  detail text,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  handle_note text,

  constraint reports_target_type_check
    check (target_type in ('post', 'comment')),
  constraint reports_reason_check
    check (reason in ('spam', 'plagiarism', 'inappropriate', 'other')),
  constraint reports_detail_length
    check (detail is null or char_length(detail) between 1 and 200),
  constraint reports_status_check
    check (status in ('pending', 'resolved', 'rejected')),
  constraint reports_handle_note_length
    check (handle_note is null or char_length(handle_note) between 1 and 500),
  -- 处置字段与状态一致：pending 时必须有空处置字段
  constraint reports_resolution_consistent
    check ((status = 'pending') = (resolved_at is null and resolved_by is null)),
  -- 每人每目标一举报
  constraint reports_reporter_target_unique
    unique (reporter_id, target_type, target_id)
);

alter table public.reports enable row level security;

create index reports_pending
  on public.reports (created_at desc)
  where status = 'pending';

create index reports_target
  on public.reports (target_type, target_id, created_at desc);

create index reports_reporter
  on public.reports (reporter_id, created_at desc);

comment on table public.reports is '内容举报；每人每目标一条；写入只经 report-create、处理只经 report-review（service_role only）。';
comment on column public.reports.detail is '举报补充说明（≤200 字），可空。';
comment on column public.reports.handle_note is '管理员处置说明（≤500 字）；dismiss/uphold 必填。';

-- ---------------------------------------------------------------------------
-- 3. 申诉表
-- ---------------------------------------------------------------------------
create table public.appeals (
  id uuid primary key default gen_random_uuid(),
  appellant_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null,
  target_id uuid not null,
  reason text not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  note text,

  constraint appeals_target_type_check
    check (target_type in ('post', 'comment')),
  constraint appeals_reason_length
    check (char_length(reason) between 1 and 500),
  constraint appeals_status_check
    check (status in ('pending', 'approved', 'rejected')),
  constraint appeals_note_length
    check (note is null or char_length(note) between 1 and 500),
  constraint appeals_review_consistent
    check ((status = 'pending') = (reviewed_at is null and reviewed_by is null)),
  -- 每目标一申诉
  constraint appeals_target_unique
    unique (target_type, target_id)
);

alter table public.appeals enable row level security;

create index appeals_pending
  on public.appeals (created_at desc)
  where status = 'pending';

create index appeals_appellant
  on public.appeals (appellant_id, created_at desc);

comment on table public.appeals is '被隐藏内容的作者申诉；每目标一条；写入只经 appeal-create、处理只经 appeal-review（service_role only）。';
comment on column public.appeals.reason is '申诉理由（≤500 字），必填。';
comment on column public.appeals.note is '管理员处理说明（≤500 字），必填。';

-- ---------------------------------------------------------------------------
-- 4. RLS：本人 insert/select_own，管理员 all
--    （管理台读列表仍走 admin-read 的 service_role 直读；本组策略是第二道防线）
-- ---------------------------------------------------------------------------
create policy reports_insert_own
  on public.reports
  for insert
  to authenticated
  with check (
    reporter_id = auth.uid()
    and status = 'pending'
    and resolved_by is null
    and resolved_at is null
    and public.is_approved_member()
  );

create policy reports_select_own
  on public.reports
  for select
  to authenticated
  using (reporter_id = auth.uid());

create policy reports_admin_all
  on public.reports
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy appeals_insert_own
  on public.appeals
  for insert
  to authenticated
  with check (
    appellant_id = auth.uid()
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and public.is_approved_member()
  );

create policy appeals_select_own
  on public.appeals
  for select
  to authenticated
  using (appellant_id = auth.uid());

create policy appeals_admin_all
  on public.appeals
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- 5. 权限：客户端只拿最小列；service_role 拿 DML
-- ---------------------------------------------------------------------------
revoke all on table public.reports from anon, authenticated;
revoke all on table public.appeals from anon, authenticated;

grant select (
  id, reporter_id, target_type, target_id, reason, detail, status, created_at,
  resolved_at, handle_note
) on public.reports to authenticated;

grant insert (reporter_id, target_type, target_id, reason, detail)
  on public.reports to authenticated;

-- 管理员处理列（RLS reports_admin_all 再限定为 is_admin()；客户端常规路径仍走 Edge）
grant update (status, resolved_by, resolved_at, handle_note)
  on public.reports to authenticated;

grant select (
  id, appellant_id, target_type, target_id, reason, status, created_at,
  reviewed_at, note
) on public.appeals to authenticated;

grant insert (appellant_id, target_type, target_id, reason)
  on public.appeals to authenticated;

-- 管理员处理列（RLS appeals_admin_all 再限定为 is_admin()）
grant update (status, reviewed_by, reviewed_at, note)
  on public.appeals to authenticated;

revoke all on table public.reports from service_role;
grant select, insert, update, delete on table public.reports to service_role;

revoke all on table public.appeals from service_role;
grant select, insert, update, delete on table public.appeals to service_role;

-- ---------------------------------------------------------------------------
-- 6. 举报写入：approved 成员对公开可见内容提交（每人每目标一条）
-- ---------------------------------------------------------------------------
create or replace function public.report_create(
  p_reporter_id uuid,
  p_target_type text,
  p_target_id uuid,
  p_reason text,
  p_detail text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_detail text;
  v_author uuid;
  v_report_id uuid;
begin
  if p_target_type is null or p_target_type not in ('post', 'comment') then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_target_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_reason is null
     or p_reason not in ('spam', 'plagiarism', 'inappropriate', 'other') then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_detail := nullif(btrim(coalesce(p_detail, '')), '');
  if v_detail is not null and char_length(v_detail) > 200 then
    raise exception 'VALIDATION_FAILED';
  end if;

  perform public._content_require_actor_approved(p_reporter_id);

  -- 目标必须公开可见（隐藏/草稿/已删除一律 NOT_FOUND），且不能举报自己的内容。
  if p_target_type = 'post' then
    select p.author_id into v_author
    from public.posts p
    where p.id = p_target_id
      and p.status = 'published';
  else
    select c.author_id into v_author
    from public.comments c
    join public.posts p on p.id = c.post_id
    where c.id = p_target_id
      and c.status = 'published'
      and p.status = 'published';
  end if;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_author = p_reporter_id then
    raise exception 'FORBIDDEN';
  end if;

  begin
    insert into public.reports (
      reporter_id, target_type, target_id, reason, detail
    ) values (
      p_reporter_id, p_target_type, p_target_id, p_reason, v_detail
    )
    returning id into v_report_id;
  exception
    when unique_violation then
      raise exception 'STATE_CONFLICT';
  end;

  return jsonb_build_object('report_id', v_report_id, 'status', 'pending');
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. 举报处理：dismiss→rejected；uphold→resolved 并联动 hide
-- ---------------------------------------------------------------------------
create or replace function public.report_review(
  p_actor_id uuid,
  p_report_id uuid,
  p_action text,
  p_note text default null,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_note text;
  v_request_id text;
  v_report public.reports%rowtype;
  v_status text;
  v_action_name text;
  v_hidden boolean := false;
begin
  if p_report_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_action is null or p_action not in ('dismiss', 'uphold') then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_note := nullif(btrim(p_note), '');
  if v_note is null or char_length(v_note) > 500 then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_request_id := nullif(btrim(p_request_id), '');
  if v_request_id is not null and char_length(v_request_id) > 64 then
    raise exception 'VALIDATION_FAILED';
  end if;

  -- 与 admin_moderate 共用同一把管理动作锁，避免与内容管理并发交叉。
  perform pg_advisory_xact_lock(
    hashtextextended('admin_review:global', 0)
  );
  perform public._content_require_admin(p_actor_id);

  select * into v_report
  from public.reports
  where id = p_report_id
  for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_report.status <> 'pending' then
    raise exception 'STATE_CONFLICT';
  end if;

  if p_action = 'uphold' then
    v_status := 'resolved';
    v_action_name := 'report_uphold';
    -- 联动既有 hide 流程：状态迁移 + post_hide/comment_hide 审计同事务。
    -- 目标已隐藏/草稿/已删除（STATE_CONFLICT / NOT_FOUND）不阻断举报处置。
    begin
      perform public.admin_moderate(
        p_actor_id, v_report.target_type, v_report.target_id, 'hide',
        v_note, v_request_id
      );
      v_hidden := true;
    exception
      when others then
        if sqlerrm not in ('STATE_CONFLICT', 'NOT_FOUND') then
          raise;
        end if;
    end;
  else
    v_status := 'rejected';
    v_action_name := 'report_dismiss';
  end if;

  update public.reports
    set status = v_status,
        resolved_by = p_actor_id,
        resolved_at = now(),
        handle_note = v_note
  where id = p_report_id;

  insert into public.admin_actions (
    actor_user_id, action, target_type, target_id, reason, request_id, metadata
  ) values (
    p_actor_id, v_action_name, 'report', p_report_id, v_note, v_request_id,
    jsonb_build_object(
      'target_type', v_report.target_type,
      'target_id', v_report.target_id,
      'reason', v_report.reason,
      'hidden', v_hidden
    )
  );

  return jsonb_build_object('status', v_status, 'hidden', v_hidden);
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. 申诉写入：仅被隐藏内容的本作者，每目标一条
-- ---------------------------------------------------------------------------
create or replace function public.appeal_create(
  p_appellant_id uuid,
  p_target_type text,
  p_target_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_reason text;
  v_owner uuid;
  v_status text;
  v_appeal_id uuid;
begin
  if p_target_type is null or p_target_type not in ('post', 'comment') then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_target_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_reason := nullif(btrim(p_reason), '');
  if v_reason is null or char_length(v_reason) > 500 then
    raise exception 'VALIDATION_FAILED';
  end if;

  perform public._content_require_actor_approved(p_appellant_id);

  if p_target_type = 'post' then
    select p.author_id, p.status into v_owner, v_status
    from public.posts p
    where p.id = p_target_id;
  else
    select c.author_id, c.status into v_owner, v_status
    from public.comments c
    where c.id = p_target_id;
  end if;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_owner <> p_appellant_id then
    raise exception 'FORBIDDEN';
  end if;
  if v_status <> 'hidden' then
    raise exception 'STATE_CONFLICT';
  end if;

  begin
    insert into public.appeals (
      appellant_id, target_type, target_id, reason
    ) values (
      p_appellant_id, p_target_type, p_target_id, v_reason
    )
    returning id into v_appeal_id;
  exception
    when unique_violation then
      raise exception 'STATE_CONFLICT';
  end;

  return jsonb_build_object('appeal_id', v_appeal_id, 'status', 'pending');
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. 申诉处理：approve→approved 并联动 restore；reject→rejected 维持隐藏
-- ---------------------------------------------------------------------------
create or replace function public.appeal_review(
  p_actor_id uuid,
  p_appeal_id uuid,
  p_action text,
  p_note text default null,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_note text;
  v_request_id text;
  v_appeal public.appeals%rowtype;
  v_status text;
  v_action_name text;
  v_restored boolean := false;
begin
  if p_appeal_id is null then
    raise exception 'VALIDATION_FAILED';
  end if;
  if p_action is null or p_action not in ('approve', 'reject') then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_note := nullif(btrim(p_note), '');
  if v_note is null or char_length(v_note) > 500 then
    raise exception 'VALIDATION_FAILED';
  end if;
  v_request_id := nullif(btrim(p_request_id), '');
  if v_request_id is not null and char_length(v_request_id) > 64 then
    raise exception 'VALIDATION_FAILED';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('admin_review:global', 0)
  );
  perform public._content_require_admin(p_actor_id);

  select * into v_appeal
  from public.appeals
  where id = p_appeal_id
  for update;
  if not found then
    raise exception 'NOT_FOUND';
  end if;
  if v_appeal.status <> 'pending' then
    raise exception 'STATE_CONFLICT';
  end if;

  if p_action = 'approve' then
    v_status := 'approved';
    v_action_name := 'appeal_approve';
    -- 联动既有 restore 流程：已恢复（STATE_CONFLICT）/已删除（NOT_FOUND）不阻断申诉处置。
    begin
      perform public.admin_moderate(
        p_actor_id, v_appeal.target_type, v_appeal.target_id, 'restore',
        v_note, v_request_id
      );
      v_restored := true;
    exception
      when others then
        if sqlerrm not in ('STATE_CONFLICT', 'NOT_FOUND') then
          raise;
        end if;
    end;
  else
    v_status := 'rejected';
    v_action_name := 'appeal_reject';
  end if;

  update public.appeals
    set status = v_status,
        reviewed_by = p_actor_id,
        reviewed_at = now(),
        note = v_note
  where id = p_appeal_id;

  insert into public.admin_actions (
    actor_user_id, action, target_type, target_id, reason, request_id, metadata
  ) values (
    p_actor_id, v_action_name, 'appeal', p_appeal_id, v_note, v_request_id,
    jsonb_build_object(
      'target_type', v_appeal.target_type,
      'target_id', v_appeal.target_id,
      'restored', v_restored
    )
  );

  return jsonb_build_object('status', v_status, 'restored', v_restored);
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. 看板计数：新增待处理举报 / 待处理申诉（其余口径与 0026 一致）
-- ---------------------------------------------------------------------------
create or replace function public.admin_dashboard_counts(p_actor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pending integer;
  v_hidden integer;
  v_featured integer;
  v_total integer;
  v_reports_pending integer;
  v_appeals_pending integer;
begin
  perform public._content_require_admin(p_actor_id);

  select count(*) into v_pending
  from public.profiles
  where status = 'pending';

  select count(*) into v_hidden
  from public.posts
  where status = 'hidden';

  select count(*) into v_featured
  from public.posts
  where status = 'published' and is_featured;

  select count(*) into v_total
  from public.posts
  where status in ('published', 'hidden');

  select count(*) into v_reports_pending
  from public.reports
  where status = 'pending';

  select count(*) into v_appeals_pending
  from public.appeals
  where status = 'pending';

  return jsonb_build_object(
    'pending', v_pending,
    'hidden', v_hidden,
    'featured', v_featured,
    'total', v_total,
    'reports_pending', v_reports_pending,
    'appeals_pending', v_appeals_pending
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 11. EXECUTE：四个业务 RPC 只授 service_role
-- ---------------------------------------------------------------------------
revoke all on function public.report_create(
  uuid, text, uuid, text, text
) from public;
revoke all on function public.report_create(
  uuid, text, uuid, text, text
) from anon, authenticated;
grant execute on function public.report_create(
  uuid, text, uuid, text, text
) to service_role;

revoke all on function public.report_review(
  uuid, uuid, text, text, text
) from public;
revoke all on function public.report_review(
  uuid, uuid, text, text, text
) from anon, authenticated;
grant execute on function public.report_review(
  uuid, uuid, text, text, text
) to service_role;

revoke all on function public.appeal_create(
  uuid, text, uuid, text
) from public;
revoke all on function public.appeal_create(
  uuid, text, uuid, text
) from anon, authenticated;
grant execute on function public.appeal_create(
  uuid, text, uuid, text
) to service_role;

revoke all on function public.appeal_review(
  uuid, uuid, text, text, text
) from public;
revoke all on function public.appeal_review(
  uuid, uuid, text, text, text
) from anon, authenticated;
grant execute on function public.appeal_review(
  uuid, uuid, text, text, text
) to service_role;

revoke all on function public.admin_dashboard_counts(uuid) from public;
revoke all on function public.admin_dashboard_counts(uuid) from anon, authenticated;
grant execute on function public.admin_dashboard_counts(uuid) to service_role;

comment on function public.report_create(uuid, text, uuid, text, text)
is 'approved 成员举报公开帖/评论（service_role only）；每人每目标一条。';
comment on function public.report_review(uuid, uuid, text, text, text)
is '管理员处理举报（service_role only）：dismiss→rejected；uphold→resolved 且联动 admin_moderate(hide)。';
comment on function public.appeal_create(uuid, text, uuid, text)
is '被隐藏内容作者申诉（service_role only）；每目标一条。';
comment on function public.appeal_review(uuid, uuid, text, text, text)
is '管理员处理申诉（service_role only）：approve→approved 且联动 admin_moderate(restore)；reject→rejected。';
comment on function public.admin_dashboard_counts(uuid)
is '管理台看板计数（0028 起含 reports_pending / appeals_pending）。';