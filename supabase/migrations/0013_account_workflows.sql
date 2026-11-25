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
