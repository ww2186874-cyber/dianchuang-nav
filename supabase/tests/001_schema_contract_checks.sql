-- 电创导航 · 成员社区
-- supabase/tests/001_schema_contract_checks.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §7、§8、§9.3、§11
--
-- 用法：在已按 0001 → 0012 顺序应用迁移的 Supabase 测试库中执行本脚本
--       （SQL Editor 或 psql -f；本脚本不使用 pgTAP，`supabase test db` 不适用）。
-- 性质：只读系统目录与权限函数，不写业务数据；任一检查失败会 raise exception 并中止。
-- 状态：本轮未在任何真实实例执行（本机无 PostgreSQL/Supabase CLI/Docker），
--       该脚本是留给阶段 2 测试项目的可执行验收脚本，不代表已验证。
--
-- 覆盖：
--   1. 7 张表存在且全部启用 RLS；
--   2. 契约点名的 CHECK/唯一约束（含 object_key owner 校验）、索引存在；
--   3. §8.4 策略名、命令、数量与“无管理员策略/无 posts DELETE 策略”；
--   4. 函数存在、security definer/invoker 标志、fixed search_path、PUBLIC 无 EXECUTE；
--   5. §7.12 的 anon/authenticated/service_role 执行矩阵；
--   6. §8.5 列权限（配额列/object_key/status 等不授权）与危险授权 absence；
--   7. service_role 七表显式 DML；admin_actions 对 service_role 也 append-only；
--   8. 双向引用（0009 后置头像外键）、级联动作、updated_at/防误删触发器、identity、无 parent_id/is_admin 列；
--   9. 关键状态约束定义（无 pending/reviewing/uploaded；50MiB/500MiB/2MiB；quota_settled 守卫；commit 要求 approved）。

-- ---------------------------------------------------------------------------
-- 1. 表与 RLS
-- ---------------------------------------------------------------------------
do $$
declare
  v_missing text;
begin
  select string_agg(t.name, ', ' order by t.name)
    into v_missing
  from (values
    ('profiles'), ('profile_private'), ('posts'), ('attachments'),
    ('comments'), ('admin_actions'), ('rate_counters')
  ) as t(name)
  where to_regclass('public.' || t.name) is null;

  if v_missing is not null then
    raise exception '契约检查失败：缺少表 %', v_missing;
  end if;

  select string_agg(t.name, ', ' order by t.name)
    into v_missing
  from (values
    ('profiles'), ('profile_private'), ('posts'), ('attachments'),
    ('comments'), ('admin_actions'), ('rate_counters')
  ) as t(name)
  join pg_class c on c.oid = to_regclass('public.' || t.name)
  where not c.relrowsecurity;

  if v_missing is not null then
    raise exception '契约检查失败：未启用 RLS 的表 %', v_missing;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. 约束与索引
-- ---------------------------------------------------------------------------
do $$
declare
  v_missing text;
begin
  select string_agg(e.tbl || '.' || e.conname, ', ' order by e.tbl, e.conname)
    into v_missing
  from (values
    ('profiles', 'profiles_status_check'),
    ('profiles', 'profiles_nickname_length'),
    ('profiles', 'profiles_bio_length'),
    ('profiles', 'profiles_direction_length'),
    ('profiles', 'profiles_homepage_scheme'),
    ('profiles', 'profiles_quota_cap'),
    ('profiles', 'profiles_status_approved_fields'),
    ('profile_private', 'profile_private_real_name_length'),
    ('profile_private', 'profile_private_student_id_format'),
    ('profile_private', 'profile_private_apply_note_length'),
    ('profile_private', 'profile_private_contact_length'),
    ('posts', 'posts_type_check'),
    ('posts', 'posts_title_length'),
    ('posts', 'posts_summary_length'),
    ('posts', 'posts_status_check'),
    ('posts', 'posts_published_at_required'),
    ('posts', 'posts_featured_requires_published'),
    ('posts', 'posts_details_object'),
    ('attachments', 'attachments_kind_check'),
    ('attachments', 'attachments_object_key_format'),
    ('attachments', 'attachments_object_key_owner'),
    ('attachments', 'attachments_object_key_key'),
    ('attachments', 'attachments_file_name_no_path'),
    ('attachments', 'attachments_mime_type_check'),
    ('attachments', 'attachments_size_range'),
    ('attachments', 'attachments_status_check'),
    ('attachments', 'attachments_kind_post'),
    ('attachments', 'attachments_avatar_size'),
    ('attachments', 'attachments_ext_matches_mime'),
    ('attachments', 'attachments_settled_flag'),
    ('comments', 'comments_body_length'),
    ('comments', 'comments_status_check'),
    ('admin_actions', 'admin_actions_action_check'),
    ('admin_actions', 'admin_actions_target_type_check'),
    ('admin_actions', 'admin_actions_reason_length'),
    ('admin_actions', 'admin_actions_request_id_length'),
    ('admin_actions', 'admin_actions_metadata_object'),
    ('rate_counters', 'rate_counters_pkey'),
    ('rate_counters', 'rate_counters_key_length'),
    ('rate_counters', 'rate_counters_count_nonneg')
  ) as e(tbl, conname)
  where not exists (
    select 1
    from pg_constraint c
    where c.conrelid = to_regclass('public.' || e.tbl)
      and c.conname = e.conname
  );

  if v_missing is not null then
    raise exception '契约检查失败：缺少约束 %', v_missing;
  end if;

  select string_agg(e.idx, ', ' order by e.idx)
    into v_missing
  from (values
    ('profiles_nickname_ci'),
    ('profiles_status_created'),
    ('posts_feed'),
    ('posts_feed_type'),
    ('posts_featured'),
    ('posts_author'),
    ('attachments_one_ready_avatar'),
    ('attachments_post_ready'),
    ('attachments_owner_status'),
    ('attachments_cleanup'),
    ('attachments_deleting'),
    ('comments_post'),
    ('comments_author'),
    ('admin_actions_target'),
    ('admin_actions_actor'),
    ('admin_actions_action'),
    ('rate_counters_window_start')
  ) as e(idx)
  where not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = e.idx
      and c.relkind = 'i'
  );

  if v_missing is not null then
    raise exception '契约检查失败：缺少索引 %', v_missing;
  end if;

  select string_agg(e.idx, ', ' order by e.idx)
    into v_missing
  from (values
    ('profiles_nickname_ci', true),
    ('attachments_one_ready_avatar', true),
    ('posts_feed', false),
    ('posts_feed_type', false),
    ('attachments_post_ready', false)
  ) as e(idx, uniq)
  where not exists (
    select 1
    from pg_index i
    join pg_class c on c.oid = i.indexrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = e.idx
      and i.indisunique = e.uniq
  );

  if v_missing is not null then
    raise exception '契约检查失败：索引唯一性不符 %', v_missing;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. RLS 策略：名称、命令、数量
-- ---------------------------------------------------------------------------
do $$
declare
  v_missing text;
begin
  select string_agg(e.tbl || '.' || e.pol, ', ' order by e.tbl, e.pol)
    into v_missing
  from (values
    ('profiles', 'profiles_select_public', 'SELECT'),
    ('profiles', 'profiles_select_self', 'SELECT'),
    ('profiles', 'profiles_update_self', 'UPDATE'),
    ('profile_private', 'private_select_self', 'SELECT'),
    ('posts', 'posts_select_published', 'SELECT'),
    ('posts', 'posts_select_own', 'SELECT'),
    ('posts', 'posts_insert_draft', 'INSERT'),
    ('posts', 'posts_update_draft', 'UPDATE'),
    ('attachments', 'attachments_select_public', 'SELECT'),
    ('attachments', 'attachments_select_own', 'SELECT'),
    ('comments', 'comments_select_published', 'SELECT'),
    ('comments', 'comments_select_own', 'SELECT'),
    ('comments', 'comments_delete_own', 'DELETE')
  ) as e(tbl, pol, cmd)
  where not exists (
    select 1
    from pg_policies p
    where p.schemaname = 'public'
      and p.tablename = e.tbl
      and p.policyname = e.pol
      and p.cmd = e.cmd
  );

  if v_missing is not null then
    raise exception '契约检查失败：缺少策略 %', v_missing;
  end if;

  select string_agg(
           e.tbl || '=' || coalesce(p.cnt, 0)::text || '（期望 ' || e.expected::text || '）',
           ', ' order by e.tbl
         )
    into v_missing
  from (values
    ('profiles', 3),
    ('profile_private', 1),
    ('posts', 4),
    ('attachments', 2),
    ('comments', 3),
    ('admin_actions', 0),
    ('rate_counters', 0)
  ) as e(tbl, expected)
  left join (
    select tablename, count(*)::integer as cnt
    from pg_policies
    where schemaname = 'public'
    group by tablename
  ) p on p.tablename = e.tbl
  where coalesce(p.cnt, 0) <> e.expected;

  if v_missing is not null then
    raise exception '契约检查失败：策略数量不符 %', v_missing;
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'posts' and cmd = 'DELETE'
  ) then
    raise exception '契约检查失败：posts 不应存在 DELETE 策略（客户端不能删帖）';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename in ('admin_actions', 'rate_counters')
  ) then
    raise exception '契约检查失败：admin_actions/rate_counters 不应存在任何策略（默认拒绝）';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. 函数：存在、security definer/invoker、fixed search_path、PUBLIC 无 EXECUTE
-- ---------------------------------------------------------------------------
do $$
declare
  v_missing text;
begin
  select string_agg(e.sig, ', ' order by e.sig)
    into v_missing
  from (values
    ('set_updated_at()', false),
    ('is_approved_member()', true),
    ('is_admin()', true),
    ('can_read_public_content()', true),
    ('get_my_quota()', true),
    ('consume_rate_limit(text,integer,integer)', true),
    ('reserve_upload(uuid,uuid,text,text,text,text,bigint,text)', true),
    ('commit_upload(uuid,uuid)', true),
    ('release_upload(uuid,uuid,text)', true),
    ('prevent_unsafe_post_delete()', false),
    ('prevent_unsafe_profile_delete()', false)
  ) as e(sig, secdef)
  where not exists (
    select 1
    from pg_proc p
    where p.oid = to_regprocedure('public.' || e.sig)
      and p.prosecdef = e.secdef
  );

  if v_missing is not null then
    raise exception '契约检查失败：缺少函数或 security definer/invoker 标志不符 %', v_missing;
  end if;

  -- 本项目的所有函数（含触发器函数）都必须固定 search_path
  select string_agg(p.oid::regprocedure::text, ', ' order by p.oid::regprocedure::text)
    into v_missing
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in (
      'set_updated_at', 'is_approved_member', 'is_admin', 'can_read_public_content',
      'get_my_quota', 'consume_rate_limit', 'reserve_upload', 'commit_upload', 'release_upload',
      'prevent_unsafe_post_delete', 'prevent_unsafe_profile_delete'
    )
    and (
      p.proconfig is null
      or not exists (
        select 1 from unnest(p.proconfig) cfg
        where cfg like 'search_path=%'
      )
    );

  if v_missing is not null then
    raise exception '契约检查失败：函数缺少 fixed search_path %', v_missing;
  end if;

  select string_agg(p.oid::regprocedure::text, ', ' order by p.oid::regprocedure::text)
    into v_missing
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in (
      'set_updated_at', 'is_approved_member', 'is_admin', 'can_read_public_content',
      'get_my_quota', 'consume_rate_limit', 'reserve_upload', 'commit_upload', 'release_upload',
      'prevent_unsafe_post_delete', 'prevent_unsafe_profile_delete'
    )
    and (
      p.proacl is null
      or exists (
        select 1 from aclexplode(p.proacl) acl
        where acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
      )
    );

  if v_missing is not null then
    raise exception '契约检查失败：PUBLIC 仍可执行函数 %', v_missing;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 5. §7.12 EXECUTE 矩阵
-- ---------------------------------------------------------------------------
do $$
declare
  v_fn text;
begin
  foreach v_fn in array array[
    'public.is_approved_member()',
    'public.is_admin()',
    'public.can_read_public_content()'
  ] loop
    if not has_function_privilege('anon', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：anon 缺少执行权 %', v_fn;
    end if;
    if not has_function_privilege('authenticated', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：authenticated 缺少执行权 %', v_fn;
    end if;
    if not has_function_privilege('service_role', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：service_role 缺少执行权 %', v_fn;
    end if;
  end loop;

  foreach v_fn in array array[
    'public.reserve_upload(uuid,uuid,text,text,text,text,bigint,text)',
    'public.commit_upload(uuid,uuid)',
    'public.release_upload(uuid,uuid,text)',
    'public.consume_rate_limit(text,integer,integer)'
  ] loop
    if has_function_privilege('anon', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：anon 不应执行 %', v_fn;
    end if;
    if has_function_privilege('authenticated', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：authenticated 不应执行 %', v_fn;
    end if;
    if not has_function_privilege('service_role', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：service_role 缺少执行权 %', v_fn;
    end if;
  end loop;

  if has_function_privilege('anon', 'public.get_my_quota()', 'EXECUTE') then
    raise exception '契约检查失败：anon 不应执行 get_my_quota()';
  end if;
  if not has_function_privilege('authenticated', 'public.get_my_quota()', 'EXECUTE') then
    raise exception '契约检查失败：authenticated 应可执行 get_my_quota()';
  end if;
  if not has_function_privilege('service_role', 'public.get_my_quota()', 'EXECUTE') then
    raise exception '契约检查失败：service_role 应可执行 get_my_quota()';
  end if;

  -- 触发器函数（set_updated_at / 防误删）仅由触发器调用，任何角色都不需要 EXECUTE
  foreach v_fn in array array[
    'public.set_updated_at()',
    'public.prevent_unsafe_post_delete()',
    'public.prevent_unsafe_profile_delete()'
  ] loop
    if has_function_privilege('anon', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：anon 不应执行 %', v_fn;
    end if;
    if has_function_privilege('authenticated', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：authenticated 不应执行 %', v_fn;
    end if;
    if has_function_privilege('service_role', v_fn, 'EXECUTE') then
      raise exception '契约检查失败：service_role 不应直接执行触发器函数 %', v_fn;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 6. §8.5 列权限与危险授权 absence
-- ---------------------------------------------------------------------------
do $$
begin
  -- profiles：公开列可读；配额/审批时间/状态不可由客户端改
  if not has_column_privilege('anon', 'public.profiles', 'nickname', 'SELECT') then
    raise exception '契约检查失败：anon 应可读 profiles.nickname';
  end if;
  if has_column_privilege('anon', 'public.profiles', 'quota_bytes_used', 'SELECT') then
    raise exception '契约检查失败：anon 不应读 quota_bytes_used';
  end if;
  if has_any_column_privilege('anon', 'public.profiles', 'UPDATE') then
    raise exception '契约检查失败：anon 不应有 profiles UPDATE';
  end if;
  if has_table_privilege('authenticated', 'public.profiles', 'INSERT') then
    raise exception '契约检查失败：authenticated 不应 INSERT profiles';
  end if;
  if not has_column_privilege('authenticated', 'public.profiles', 'nickname', 'UPDATE') then
    raise exception '契约检查失败：authenticated 应可改 profiles.nickname';
  end if;
  if has_column_privilege('authenticated', 'public.profiles', 'status', 'UPDATE') then
    raise exception '契约检查失败：authenticated 不应改 profiles.status';
  end if;
  if has_column_privilege('authenticated', 'public.profiles', 'avatar_attachment_id', 'UPDATE') then
    raise exception '契约检查失败：authenticated 不应改 profiles.avatar_attachment_id';
  end if;
  if has_column_privilege('authenticated', 'public.profiles', 'quota_bytes_used', 'SELECT') then
    raise exception '契约检查失败：authenticated 不应读 quota_bytes_used';
  end if;
  if has_column_privilege('authenticated', 'public.profiles', 'approved_at', 'SELECT') then
    raise exception '契约检查失败：authenticated 不应读 profiles.approved_at';
  end if;
  if has_table_privilege('authenticated', 'public.profiles', 'DELETE') then
    raise exception '契约检查失败：authenticated 不应 DELETE profiles';
  end if;

  -- profile_private：anon 完全不可读；authenticated 只有列级 SELECT
  if has_table_privilege('anon', 'public.profile_private', 'SELECT')
     or has_any_column_privilege('anon', 'public.profile_private', 'SELECT') then
    raise exception '契约检查失败：anon 不应读 profile_private';
  end if;
  if not has_column_privilege('authenticated', 'public.profile_private', 'real_name', 'SELECT') then
    raise exception '契约检查失败：authenticated 应可读本人 profile_private 列';
  end if;
  if has_table_privilege('authenticated', 'public.profile_private', 'UPDATE')
     or has_any_column_privilege('authenticated', 'public.profile_private', 'INSERT') then
    raise exception '契约检查失败：authenticated 不应写 profile_private';
  end if;

  -- posts：可建/改草稿；不可改 status/published_at/is_featured；不可删
  if not has_column_privilege('anon', 'public.posts', 'title', 'SELECT') then
    raise exception '契约检查失败：anon 应可读 posts.title';
  end if;
  if has_any_column_privilege('anon', 'public.posts', 'INSERT') then
    raise exception '契约检查失败：anon 不应 INSERT posts';
  end if;
  if not has_column_privilege('authenticated', 'public.posts', 'title', 'UPDATE') then
    raise exception '契约检查失败：authenticated 应可改 posts.title';
  end if;
  if has_column_privilege('authenticated', 'public.posts', 'status', 'UPDATE') then
    raise exception '契约检查失败：authenticated 不应改 posts.status';
  end if;
  if has_column_privilege('authenticated', 'public.posts', 'published_at', 'UPDATE') then
    raise exception '契约检查失败：authenticated 不应改 posts.published_at';
  end if;
  if has_column_privilege('authenticated', 'public.posts', 'is_featured', 'UPDATE') then
    raise exception '契约检查失败：authenticated 不应改 posts.is_featured';
  end if;
  if not has_column_privilege('authenticated', 'public.posts', 'author_id', 'INSERT') then
    raise exception '契约检查失败：authenticated 应可 INSERT posts.author_id';
  end if;
  if has_table_privilege('authenticated', 'public.posts', 'DELETE') then
    raise exception '契约检查失败：authenticated 不应 DELETE posts';
  end if;

  -- attachments：只读元数据列；object_key/quota_settled 不授权；无写权限
  if not has_column_privilege('anon', 'public.attachments', 'file_name', 'SELECT') then
    raise exception '契约检查失败：anon 应可读 attachments.file_name';
  end if;
  if has_column_privilege('anon', 'public.attachments', 'object_key', 'SELECT')
     or has_column_privilege('authenticated', 'public.attachments', 'object_key', 'SELECT') then
    raise exception '契约检查失败：attachments.object_key 不应授权客户端';
  end if;
  if has_column_privilege('authenticated', 'public.attachments', 'quota_settled', 'SELECT') then
    raise exception '契约检查失败：attachments.quota_settled 不应授权客户端';
  end if;
  if has_table_privilege('authenticated', 'public.attachments', 'INSERT')
     or has_any_column_privilege('authenticated', 'public.attachments', 'UPDATE')
     or has_table_privilege('authenticated', 'public.attachments', 'DELETE') then
    raise exception '契约检查失败：authenticated 不应写 attachments';
  end if;

  -- comments：可读 + 本人的 DELETE；不可 insert/update
  if not has_column_privilege('anon', 'public.comments', 'body', 'SELECT') then
    raise exception '契约检查失败：anon 应可读 comments.body';
  end if;
  if not has_table_privilege('authenticated', 'public.comments', 'DELETE') then
    raise exception '契约检查失败：authenticated 应可 DELETE 自己的评论（RLS 限定）';
  end if;
  if has_table_privilege('authenticated', 'public.comments', 'INSERT')
     or has_any_column_privilege('authenticated', 'public.comments', 'UPDATE') then
    raise exception '契约检查失败：authenticated 不应 INSERT/UPDATE comments';
  end if;

  -- admin_actions / rate_counters：客户端完全无权限
  if has_any_column_privilege('anon', 'public.admin_actions', 'SELECT')
     or has_any_column_privilege('authenticated', 'public.admin_actions', 'SELECT') then
    raise exception '契约检查失败：admin_actions 不应授权客户端';
  end if;
  if has_any_column_privilege('anon', 'public.rate_counters', 'SELECT')
     or has_any_column_privilege('authenticated', 'public.rate_counters', 'SELECT') then
    raise exception '契约检查失败：rate_counters 不应授权客户端';
  end if;
  if has_table_privilege('authenticated', 'public.admin_actions', 'INSERT')
     or has_table_privilege('authenticated', 'public.rate_counters', 'INSERT') then
    raise exception '契约检查失败：authenticated 不应写审计/限流表';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 6b. v1.1.2：service_role 七表显式 DML；admin_actions 对 service_role 也 append-only
-- ---------------------------------------------------------------------------
do $$
declare
  v_tbl text;
begin
  foreach v_tbl in array array[
    'profiles', 'profile_private', 'posts', 'attachments', 'comments', 'rate_counters'
  ] loop
    if not has_table_privilege('service_role', 'public.' || v_tbl, 'SELECT')
       or not has_table_privilege('service_role', 'public.' || v_tbl, 'INSERT')
       or not has_table_privilege('service_role', 'public.' || v_tbl, 'UPDATE')
       or not has_table_privilege('service_role', 'public.' || v_tbl, 'DELETE') then
      raise exception '契约检查失败：service_role 缺少 %.所需 DML', v_tbl;
    end if;
  end loop;

  -- 审计 append-only：service_role 只能 select/insert
  if not has_table_privilege('service_role', 'public.admin_actions', 'SELECT')
     or not has_table_privilege('service_role', 'public.admin_actions', 'INSERT') then
    raise exception '契约检查失败：service_role 应可 SELECT/INSERT admin_actions';
  end if;
  if has_table_privilege('service_role', 'public.admin_actions', 'UPDATE')
     or has_table_privilege('service_role', 'public.admin_actions', 'DELETE')
     or has_table_privilege('service_role', 'public.admin_actions', 'TRUNCATE') then
    raise exception '契约检查失败：admin_actions 对 service_role 也必须 append-only';
  end if;

  -- identity 序列：插入需要 USAGE，读取 nextval 需要 SELECT
  if not has_sequence_privilege('service_role', 'public.admin_actions_id_seq', 'USAGE')
     or not has_sequence_privilege('service_role', 'public.admin_actions_id_seq', 'SELECT') then
    raise exception '契约检查失败：service_role 缺少 admin_actions_id_seq 权限';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 7. 双向引用、级联动作、触发器、identity、禁止列
-- ---------------------------------------------------------------------------
do $$
declare
  v_missing text;
begin
  -- 0009 后置外键：profiles.avatar_attachment_id -> attachments，ON DELETE SET NULL
  if not exists (
    select 1
    from pg_constraint c
    where c.conrelid = 'public.profiles'::regclass
      and c.contype = 'f'
      and c.confrelid = 'public.attachments'::regclass
      and c.confdeltype = 'n'
      and pg_get_constraintdef(c.oid) like '%avatar_attachment_id%'
  ) then
    raise exception '契约检查失败：缺少 0009 后置头像外键，或删除动作不是 SET NULL';
  end if;

  -- attachments.owner_id -> profiles ON DELETE CASCADE
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.attachments'::regclass
      and conname = 'attachments_owner_id_fkey'
      and confrelid = 'public.profiles'::regclass
      and confdeltype = 'c'
  ) then
    raise exception '契约检查失败：attachments.owner_id 外键/级联不符';
  end if;

  -- attachments.post_id -> posts ON DELETE CASCADE
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.attachments'::regclass
      and conname = 'attachments_post_id_fkey'
      and confrelid = 'public.posts'::regclass
      and confdeltype = 'c'
  ) then
    raise exception '契约检查失败：attachments.post_id 外键/级联不符';
  end if;

  -- comments.post_id / comments.author_id -> 级联
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.comments'::regclass
      and conname = 'comments_post_id_fkey'
      and confrelid = 'public.posts'::regclass
      and confdeltype = 'c'
  ) then
    raise exception '契约检查失败：comments.post_id 外键/级联不符';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.comments'::regclass
      and conname = 'comments_author_id_fkey'
      and confrelid = 'public.profiles'::regclass
      and confdeltype = 'c'
  ) then
    raise exception '契约检查失败：comments.author_id 外键/级联不符';
  end if;

  -- profiles.id / profile_private.user_id -> auth.users 级联
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_id_fkey'
      and confrelid = 'auth.users'::regclass
      and confdeltype = 'c'
  ) then
    raise exception '契约检查失败：profiles.id 外键/级联不符';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profile_private'::regclass
      and conname = 'profile_private_user_id_fkey'
      and confrelid = 'auth.users'::regclass
      and confdeltype = 'c'
  ) then
    raise exception '契约检查失败：profile_private.user_id 外键/级联不符';
  end if;

  -- admin_actions.actor_user_id -> auth.users ON DELETE SET NULL
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.admin_actions'::regclass
      and conname = 'admin_actions_actor_user_id_fkey'
      and confrelid = 'auth.users'::regclass
      and confdeltype = 'n'
  ) then
    raise exception '契约检查失败：admin_actions.actor_user_id 外键/删除动作不符';
  end if;

  -- updated_at + 防误删触发器
  select string_agg(e.tbl || '.' || e.trg, ', ' order by e.tbl)
    into v_missing
  from (values
    ('profiles', 'profiles_set_updated_at'),
    ('profiles', 'profiles_prevent_unsafe_delete'),
    ('profile_private', 'profile_private_set_updated_at'),
    ('posts', 'posts_set_updated_at'),
    ('posts', 'posts_prevent_unsafe_delete'),
    ('attachments', 'attachments_set_updated_at'),
    ('comments', 'comments_set_updated_at')
  ) as e(tbl, trg)
  where not exists (
    select 1
    from pg_trigger t
    where t.tgrelid = to_regclass('public.' || e.tbl)
      and t.tgname = e.trg
      and not t.tgisinternal
      and t.tgenabled <> 'D'
  );

  if v_missing is not null then
    raise exception '契约检查失败：缺少 updated_at/防误删触发器 %', v_missing;
  end if;

  -- 头像列可空
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'avatar_attachment_id'
      and is_nullable = 'YES'
  ) then
    raise exception '契约检查失败：profiles.avatar_attachment_id 缺失或不是可空';
  end if;

  -- 管理员身份不得是 profiles 字段
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'is_admin'
  ) then
    raise exception '契约检查失败：profiles 不应存在 is_admin 列（管理员只来自 app_metadata）';
  end if;

  -- 评论必须平铺：不得有 parent_id
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'comments'
      and column_name = 'parent_id'
  ) then
    raise exception '契约检查失败：comments 不应存在 parent_id（第一版不做嵌套评论）';
  end if;

  -- admin_actions.id 必须是 identity
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'admin_actions'
      and column_name = 'id'
      and is_identity = 'YES'
  ) then
    raise exception '契约检查失败：admin_actions.id 应为 identity';
  end if;

  -- rate_counters 复合主键 (key, window_start)
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.rate_counters'::regclass
      and contype = 'p'
      and pg_get_constraintdef(oid) like '%key%'
      and pg_get_constraintdef(oid) like '%window_start%'
  ) then
    raise exception '契约检查失败：rate_counters 复合主键不符';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 8. 关键状态/配额约束的定义
-- ---------------------------------------------------------------------------
do $$
declare
  v_def text;
  v_action text;
begin
  -- posts.status 不得包含公开前审核状态
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.posts'::regclass and conname = 'posts_status_check';

  if v_def is null then
    raise exception '契约检查失败：缺少 posts_status_check';
  end if;
  if v_def ~* '(pending|reviewing|queued)' then
    raise exception '契约检查失败：posts.status 不得包含公开前审核状态：%', v_def;
  end if;
  if strpos(v_def, 'draft') = 0 or strpos(v_def, 'published') = 0 or strpos(v_def, 'hidden') = 0 then
    raise exception '契约检查失败：posts.status 枚举不完整：%', v_def;
  end if;

  -- comments.status 同样无审核中
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.comments'::regclass and conname = 'comments_status_check';

  if v_def is null or v_def ~* '(pending|reviewing|queued)' then
    raise exception '契约检查失败：comments.status 不应包含审核中状态：%', v_def;
  end if;
  if strpos(v_def, 'published') = 0 or strpos(v_def, 'hidden') = 0 then
    raise exception '契约检查失败：comments.status 枚举不完整：%', v_def;
  end if;

  -- 500 MiB 配额硬上限
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.profiles'::regclass and conname = 'profiles_quota_cap';

  if v_def is null or strpos(v_def, '524288000') = 0 then
    raise exception '契约检查失败：profiles_quota_cap 缺少 524288000：%', v_def;
  end if;

  -- details 对象 + 8 KiB
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.posts'::regclass and conname = 'posts_details_object';

  if v_def is null or strpos(v_def, 'jsonb_typeof') = 0 or strpos(v_def, '32768') = 0 then
    raise exception '契约检查失败：posts_details_object 不符（S112 起预算应为 32768）：%', v_def;
  end if;

  -- published 必须有 published_at
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.posts'::regclass and conname = 'posts_published_at_required';

  if v_def is null or strpos(v_def, 'published_at') = 0 or strpos(v_def, 'published') = 0 then
    raise exception '契约检查失败：posts_published_at_required 不符：%', v_def;
  end if;

  -- 精选必须仍是 published
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.posts'::regclass and conname = 'posts_featured_requires_published';

  if v_def is null or strpos(v_def, 'is_featured') = 0 or strpos(v_def, 'published') = 0 then
    raise exception '契约检查失败：posts_featured_requires_published 不符：%', v_def;
  end if;

  -- 单文件 50 MiB / 头像 2 MiB
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass and conname = 'attachments_size_range';

  if v_def is null or strpos(v_def, '104857600') = 0 then
    raise exception '契约检查失败：attachments_size_range 缺少 104857600：%', v_def;
  end if;

  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass and conname = 'attachments_avatar_size';

  if v_def is null or strpos(v_def, '2097152') = 0 then
    raise exception '契约检查失败：attachments_avatar_size 缺少 2097152：%', v_def;
  end if;

  -- quota_settled 只允许 ready/deleting
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass and conname = 'attachments_settled_flag';

  if v_def is null or strpos(v_def, 'ready') = 0 or strpos(v_def, 'deleting') = 0 then
    raise exception '契约检查失败：attachments_settled_flag 不符：%', v_def;
  end if;

  -- 状态枚举：v1.1.2 移除 uploaded 死角
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass and conname = 'attachments_status_check';

  if v_def is null or strpos(v_def, 'uploaded') > 0 then
    raise exception '契约检查失败：attachments.status 不应包含 uploaded：%', v_def;
  end if;
  if strpos(v_def, 'reserved') = 0 or strpos(v_def, 'deleted') = 0 then
    raise exception '契约检查失败：attachments.status 枚举不完整：%', v_def;
  end if;

  -- 对象键第一段必须等于 owner_id
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass and conname = 'attachments_object_key_owner';

  if v_def is null
     or strpos(v_def, 'split_part') = 0
     or strpos(v_def, 'owner_id') = 0 then
    raise exception '契约检查失败：attachments_object_key_owner 不符：%', v_def;
  end if;

  -- 扩展名与 MIME 一致
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass and conname = 'attachments_ext_matches_mime';

  if v_def is null or strpos(v_def, 'image/jpeg') = 0 or strpos(v_def, 'application/zip') = 0 then
    raise exception '契约检查失败：attachments_ext_matches_mime 不符：%', v_def;
  end if;

  -- 头像/帖子附件归属
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.attachments'::regclass and conname = 'attachments_kind_post';

  if v_def is null
     or strpos(v_def, 'avatar') = 0
     or strpos(v_def, 'post_file') = 0
     or strpos(v_def, 'post_id') = 0 then
    raise exception '契约检查失败：attachments_kind_post 不符：%', v_def;
  end if;

  -- approved 必须有昵称与 approved_at
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.profiles'::regclass and conname = 'profiles_status_approved_fields';

  if v_def is null or strpos(v_def, 'approved_at') = 0 or strpos(v_def, 'nickname') = 0 then
    raise exception '契约检查失败：profiles_status_approved_fields 不符：%', v_def;
  end if;

  -- 学号格式
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.profile_private'::regclass and conname = 'profile_private_student_id_format';

  if v_def is null or strpos(v_def, 'A-Za-z0-9') = 0 then
    raise exception '契约检查失败：profile_private_student_id_format 不符：%', v_def;
  end if;

  -- 审计动作枚举 16 项
  select pg_get_constraintdef(oid) into v_def
  from pg_constraint
  where conrelid = 'public.admin_actions'::regclass and conname = 'admin_actions_action_check';

  if v_def is null then
    raise exception '契约检查失败：缺少 admin_actions_action_check';
  end if;

  foreach v_action in array array[
    'account_approve', 'account_reject', 'account_disable', 'account_enable',
    'account_delete', 'password_reset_link',
    'post_hide', 'post_restore', 'post_feature', 'post_unfeature', 'post_delete',
    'comment_hide', 'comment_restore', 'comment_delete',
    'attachment_delete', 'cleanup_run'
  ] loop
    if strpos(v_def, v_action) = 0 then
      raise exception '契约检查失败：admin_actions.action 缺少 %', v_action;
    end if;
  end loop;

  -- 部分唯一索引/关键谓词
  select pg_get_indexdef('public.profiles_nickname_ci'::regclass) into v_def;
  if v_def is null
     or strpos(v_def, 'lower(nickname)') = 0
     or strpos(v_def, 'status = ''approved''') = 0 then
    raise exception '契约检查失败：profiles_nickname_ci 不是 approved 的 lower(nickname) 唯一索引：%', v_def;
  end if;

  select pg_get_indexdef('public.attachments_one_ready_avatar'::regclass) into v_def;
  if v_def is null
     or strpos(v_def, 'kind = ''avatar''') = 0
     or strpos(v_def, 'status = ''ready''') = 0 then
    raise exception '契约检查失败：attachments_one_ready_avatar 谓词不符：%', v_def;
  end if;

  select pg_get_indexdef('public.posts_feed'::regclass) into v_def;
  if v_def is null or strpos(v_def, 'status = ''published''') = 0 then
    raise exception '契约检查失败：posts_feed 不是 published 的部分索引：%', v_def;
  end if;

  select pg_get_indexdef('public.posts_featured'::regclass) into v_def;
  if v_def is null or strpos(v_def, 'is_featured') = 0 then
    raise exception '契约检查失败：posts_featured 谓词不符：%', v_def;
  end if;

  -- v1.1.2：commit_upload 在结算前要求 owner approved（静态检查函数定义；
  -- 真实停用/注销账号行为需要 Auth fixture，留待阶段 2/5 实测）
  select pg_get_functiondef('public.commit_upload(uuid,uuid)'::regprocedure) into v_def;
  if v_def is null
     or strpos(v_def, 'approved') = 0
     or strpos(v_def, 'FORBIDDEN') = 0 then
    raise exception '契约检查失败：commit_upload 缺少 owner approved 校验：%', v_def;
  end if;
end $$;

do $$
begin
  raise notice '001_schema_contract_checks (v1.1.2): 全部目录级检查通过（SQL 行为/RLS 实测仍需阶段 2 测试项目执行）';
end $$;
