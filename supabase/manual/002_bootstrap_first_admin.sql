-- 电创导航 · 成员社区
-- supabase/manual/002_bootstrap_first_admin.sql
-- 依据：docs/contracts/member-community.md v1.1.3 §7.9（首个管理员一次性种子）
--
-- ⚠️ 模板文件：请复制到 Supabase SQL Editor 后替换占位符再执行；
--    不要把替换后的真实邮箱/姓名/学号/联系方式保存回仓库。
--    本文件不包含密码、session token、真实 UUID 或任何真实个人资料。
--    状态：模板，尚未在真实项目执行；仅完成本地静态检查。
--
-- 使用前提：
--   1) 已在该 Supabase 项目的 Dashboard / Auth Admin API 创建 Auth 用户
--      （邮箱与密码由你本人在 Dashboard 设置；密码绝不写进本文件）。
--   2) 当前没有任何 approved 管理员；脚本会校验，有则中止。
--   3) 已在数据库执行 0001–0012（profiles、profile_private、admin_actions 等存在）。
--   4) 在 SQL Editor 以项目所有者/默认 postgres 身份整段执行；
--      psql 请使用 -v ON_ERROR_STOP=1。
--
-- 只需替换以下 4 个字段（不要把真实值保存回仓库）：
--   REPLACE_WITH_ADMIN_EMAIL       -> 已在 Dashboard/Auth Admin API 创建的 Auth 用户邮箱
--   REPLACE_WITH_ADMIN_NICKNAME    -> 2–24 字公开昵称（approved 下大小写不敏感唯一）
--   REPLACE_WITH_ADMIN_REAL_NAME   -> 2–40 字真实姓名（仅本人/管理员可见）
--   REPLACE_WITH_ADMIN_STUDENT_ID  -> 4–20 位字母或数字
--   实际替换位置仅为下方 DO 块 declare 段的 4 个变量默认值；上面的清单仅作说明，
--   不要用全局查找替换去改注释文字。
--
-- 行为：
--   * 单事务；任何错误、占位符未替换、已有 approved 管理员、Auth 用户不存在、
--     昵称冲突、资料不合法、自检失败 → 整体 ROLLBACK，不留下半套数据；
--   * 仅更新目标 Auth 用户的 raw_app_meta_data.role=admin（保留其他 app_metadata 键，
--     不动 raw_user_meta_data、邮箱、密码）；
--   * profiles：缺则创建 approved；存在则更新 status/nickname/approved_at，
--     绝不清空 quota_bytes_used/quota_reserved_bytes，也不改 bio/direction/homepage/avatar；
--     目标 profile 若已是 disabled/deleting，拒绝自动提升（需先人工处理）；
--   * profile_private：缺则创建，存在则更新 real_name/student_id，保留 apply_note/contact；
--   * admin_actions：写一条 account_approve 审计（enum 已允许），actor 留空表示
--     一次性种子、无既有管理员操作者；metadata 只含非敏感来源标识；
--   * 成功后只返回 user_id / nickname / status / role，不返回邮箱/真名/学号/联系方式；
--   * 不创建 function，不能被前端调用；不删除/停用任何其他管理员。
--
-- 执行成功后请重新登录/刷新会话，让新 JWT 带上 app_metadata.role=admin；
-- 之后审批其他成员必须走 admin-review，不要重复运行本脚本。

begin;

do $$
declare
  -- 只需替换以下 4 个占位符（区分大小写；替换后不要保留 REPLACE_WITH 字样）
  v_email      text := 'REPLACE_WITH_ADMIN_EMAIL';
  v_nickname   text := 'REPLACE_WITH_ADMIN_NICKNAME';
  v_real_name  text := 'REPLACE_WITH_ADMIN_REAL_NAME';
  v_student_id text := 'REPLACE_WITH_ADMIN_STUDENT_ID';

  v_user_id        uuid;
  v_user_count     bigint;
  v_admin_count    bigint;
  v_profile_status text;
  v_had_profile    boolean := false;
  v_used_before     bigint;
  v_reserved_before bigint;
  v_used_after      bigint;
  v_reserved_after  bigint;
begin
  -- 1) 占位符与格式校验（未替换就中止；不回显真实值）
  if position('REPLACE_WITH' in upper(v_email)) > 0
     or position('REPLACE_WITH' in upper(v_nickname)) > 0
     or position('REPLACE_WITH' in upper(v_real_name)) > 0
     or position('REPLACE_WITH' in upper(v_student_id)) > 0 then
    raise exception 'ABORT: 请先替换 REPLACE_WITH_ADMIN_* 占位符，不要执行未替换的模板';
  end if;

  if v_email <> btrim(v_email)
     or v_nickname <> btrim(v_nickname)
     or v_real_name <> btrim(v_real_name)
     or v_student_id <> btrim(v_student_id) then
    raise exception 'ABORT: 替换值首尾不要有空格';
  end if;

  if btrim(v_email) = '' or position('@' in v_email) = 0 then
    raise exception 'ABORT: admin email 不能为空且必须包含 @';
  end if;
  if char_length(v_nickname) < 2 or char_length(v_nickname) > 24 then
    raise exception 'ABORT: nickname 必须为 2–24 个字符';
  end if;
  if char_length(v_real_name) < 2 or char_length(v_real_name) > 40 then
    raise exception 'ABORT: real_name 必须为 2–40 个字符';
  end if;
  if v_student_id !~ '^[A-Za-z0-9]{4,20}$' then
    raise exception 'ABORT: student_id 必须为 4–20 位字母或数字';
  end if;

  -- 2) 串行化 + 仅允许“当前没有任何 approved 管理员”
  perform pg_advisory_xact_lock(hashtext('dianchuang_first_admin_bootstrap')::bigint);

  select count(*) into v_admin_count
  from auth.users u
  join public.profiles p on p.id = u.id
  where coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin'
    and p.status = 'approved';

  if v_admin_count > 0 then
    raise exception 'ABORT: 已存在 % 个 approved 管理员，拒绝执行首管理员种子', v_admin_count;
  end if;

  -- 3) 校验目标 Auth 用户存在且唯一（按邮箱精确匹配，忽略大小写）
  select count(*) into v_user_count
  from auth.users u
  where lower(coalesce(u.email, '')) = lower(btrim(v_email));

  if v_user_count = 0 then
    raise exception 'ABORT: 未找到该邮箱对应的 Auth 用户；请先在 Dashboard/Auth Admin API 创建';
  elsif v_user_count > 1 then
    raise exception 'ABORT: 该邮箱匹配到多个 Auth 用户，需人工处理';
  end if;

  select u.id into v_user_id
  from auth.users u
  where lower(coalesce(u.email, '')) = lower(btrim(v_email));

  if v_user_id is null then
    raise exception 'ABORT: 读取目标 Auth 用户失败，请重试';
  end if;

  -- 4) 记录目标 profile 的现状与配额；disabled/deleting 不允许被自动提升
  select p.status, p.quota_bytes_used, p.quota_reserved_bytes
    into v_profile_status, v_used_before, v_reserved_before
  from public.profiles p
  where p.id = v_user_id;

  if found then
    v_had_profile := true;
    if v_profile_status in ('disabled', 'deleting') then
      raise exception 'ABORT: 目标 profile 当前为 %，拒绝自动提升；请先人工处理', v_profile_status;
    end if;
  end if;

  -- 5) 昵称约束：2–24 且 approved 下大小写不敏感唯一
  if exists (
    select 1
    from public.profiles p
    where p.status = 'approved'
      and lower(p.nickname) = lower(v_nickname)
      and p.id <> v_user_id
  ) then
    raise exception 'ABORT: nickname 已被其他 approved 成员占用，请换一个';
  end if;

  -- 6) 设置 Auth app_metadata（服务端可写；用户不可自改）；保留其他键
  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
        || jsonb_build_object('role', 'admin'),
      updated_at = now()
  where id = v_user_id;

  if not found then
    raise exception 'ABORT: 更新 Auth 用户 app_metadata 失败';
  end if;

  -- 7) profiles：缺则创建 approved；存在则只更新状态/昵称/approved_at，
  --    不清空配额与其他公开资料。
  insert into public.profiles (id, status, nickname, approved_at)
  values (v_user_id, 'approved', v_nickname, now())
  on conflict (id) do update
    set status = 'approved',
        nickname = excluded.nickname,
        approved_at = excluded.approved_at;

  -- 8) profile_private：缺则创建必填资料；存在则更新真名/学号，保留备注/联系方式。
  insert into public.profile_private (user_id, real_name, student_id)
  values (v_user_id, v_real_name, v_student_id)
  on conflict (user_id) do update
    set real_name = excluded.real_name,
        student_id = excluded.student_id;

  -- 9) 审计：一次性种子无既有管理员操作者，actor 留空；不写任何私密字段。
  insert into public.admin_actions (
    actor_user_id,
    action,
    target_type,
    target_id,
    reason,
    request_id,
    metadata
  ) values (
    null,
    'account_approve',
    'profile',
    v_user_id,
    'manual first-admin bootstrap',
    'manual-bootstrap-first-admin',
    jsonb_build_object('source', 'manual_bootstrap', 'granted_role', 'admin')
  );

  -- 10) 成功后自检：角色、profile、私有资料、配额未被清空、审计、管理员计数
  if not exists (
    select 1
    from auth.users u
    where u.id = v_user_id
      and coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin'
  ) then
    raise exception 'ABORT: 自检失败：Auth app_metadata.role 不是 admin';
  end if;

  if not exists (
    select 1
    from public.profiles p
    where p.id = v_user_id
      and p.status = 'approved'
      and p.nickname = v_nickname
      and p.approved_at is not null
  ) then
    raise exception 'ABORT: 自检失败：profiles 未达到 approved/昵称/approved_at 要求';
  end if;

  if not exists (
    select 1
    from public.profile_private pp
    where pp.user_id = v_user_id
      and pp.real_name = v_real_name
      and pp.student_id = v_student_id
  ) then
    raise exception 'ABORT: 自检失败：profile_private 必填资料未写入';
  end if;

  if v_had_profile then
    select p.quota_bytes_used, p.quota_reserved_bytes
      into v_used_after, v_reserved_after
    from public.profiles p
    where p.id = v_user_id;

    if v_used_after is distinct from v_used_before
       or v_reserved_after is distinct from v_reserved_before then
      raise exception 'ABORT: 自检失败：已有 profile 的 quota 字段被改变';
    end if;
  end if;

  if not exists (
    select 1
    from public.admin_actions aa
    where aa.actor_user_id is null
      and aa.action = 'account_approve'
      and aa.target_type = 'profile'
      and aa.target_id = v_user_id
      and aa.request_id = 'manual-bootstrap-first-admin'
  ) then
    raise exception 'ABORT: 自检失败：未找到本次 bootstrap 审计记录';
  end if;

  select count(*) into v_admin_count
  from auth.users u
  join public.profiles p on p.id = u.id
  where coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin'
    and p.status = 'approved';

  if v_admin_count <> 1 then
    raise exception 'ABORT: 自检失败：approved 管理员数量为 %，期望 1', v_admin_count;
  end if;
end $$;

-- 11) 成功时只返回非敏感字段（不返回邮箱/真名/学号/联系方式）
select u.id as user_id,
       p.nickname,
       p.status,
       u.raw_app_meta_data ->> 'role' as "role"
from auth.users u
join public.profiles p on p.id = u.id
where coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin'
  and p.status = 'approved'
order by p.approved_at desc nulls last, u.id;

commit;
