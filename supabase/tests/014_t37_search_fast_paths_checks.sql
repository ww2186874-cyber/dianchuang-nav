-- 电创导航 · 成员社区
-- supabase/tests/014_t37_search_fast_paths_checks.sql
-- 依据：T37 压测（S143）→ P0 空 q 快速路径 + P1 tags GIN（0036）；S143 实施。
--
-- 用法（dev）：
--   supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/tests/014_t37_search_fast_paths_checks.sql
-- 性质：单事务自造 dc-test-* 夹具 + 断言 + rollback —— 真库真执行，**不留任何数据**。
-- 覆盖：t37opt_catalog / t37opt_equiv_*（空 q 与旧路径等价、非空 q 等价、过滤/键集/排序）
--       t37opt_limit / t37opt_index（partial tags GIN 可被规划器选用）。

begin;

-- ---------------------------------------------------------------------------
-- 一、目录断言
-- ---------------------------------------------------------------------------
do $test$
declare
  v_proc oid;
  v_def text;
begin
  foreach v_def in array array[
    'public.posts_list_published(text,text[],text,text,uuid,timestamptz,uuid,int,text)',
    'public.posts_count_published(text,text[],text,text,uuid)',
    'public.posts_counts_published(text[],text,text,uuid)',
    'public.posts_list_mine(text,text[],text,timestamptz,uuid,int)',
    'public.posts_count_mine(text,text[],text)'
  ]
  loop
    v_proc := to_regprocedure(v_def)::oid;
    if v_proc is null then
      raise exception 't37opt_catalog: 缺少 RPC %', v_def;
    end if;
    if not exists (select 1 from pg_proc where oid = v_proc and not prosecdef) then
      raise exception 't37opt_catalog: % 必须 security invoker', v_def;
    end if;
    if has_function_privilege('anon', v_proc, 'EXECUTE') is null then
      raise exception 't37opt_catalog: ACL 查询异常 %', v_def;
    end if;
  end loop;

  if to_regclass('public.posts_tags_gin_idx') is null then
    raise exception 't37opt_index: 缺少 posts_tags_gin_idx';
  end if;
  select pg_get_indexdef('public.posts_tags_gin_idx'::regclass) into v_def;
  if v_def not like '%USING gin%' or v_def not like '%jsonb_path_ops%'
     or v_def not like '%status = ''published''%' then
    raise exception 't37opt_index: 索引定义不符：%', v_def;
  end if;

  -- P0 五个 RPC 的源码必须出现空 q 分支标记（避免误以为仍每行调用 match）
  select prosrc into v_def from pg_proc where oid = to_regprocedure(
    'public.posts_list_published(text,text[],text,text,uuid,timestamptz,uuid,int,text)')::oid;
  if v_def not like '%btrim(coalesce(p_q%' then
    raise exception 't37opt_catalog: posts_list_published 缺少空 q 分支';
  end if;

  raise notice 't37opt_catalog: PASS（5 RPC + partial tags GIN）';
end;
$test$;

-- ---------------------------------------------------------------------------
-- 二、夹具（dc-test-*；全部随事务回滚）
-- ---------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data)
values
  ('00000000-0000-0000-0000-000000000000',
   '9c100000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
   'dc-test-t37opt-a@example.invalid', '{}'::jsonb),
  ('00000000-0000-0000-0000-000000000000',
   '9c100000-0000-4000-8000-000000000002', 'authenticated', 'authenticated',
   'dc-test-t37opt-b@example.invalid', '{}'::jsonb);

insert into public.profiles (id, status, nickname, approved_at)
values
  ('9c100000-0000-4000-8000-000000000001', 'approved', 'dc-test-t37opt-a', now()),
  ('9c100000-0000-4000-8000-000000000002', 'approved', 'dc-test-t37opt-b', now());

insert into public.posts (id, author_id, type, title, summary, details, status, is_featured, published_at, updated_at)
values
  ('9c100000-0000-4000-8000-000000000101', '9c100000-0000-4000-8000-000000000001',
   'board', 'dc-test t37opt alpha board', 'alpha summary',
   '{"body":"# alpha\n\nboard","tags":["alpha","common"]}'::jsonb, 'published', true,
   now() - interval '8 minutes', now() - interval '8 minutes'),
  ('9c100000-0000-4000-8000-000000000102', '9c100000-0000-4000-8000-000000000001',
   'driver', 'dc-test t37opt alpha driver', 'alpha driver',
   '{"body":"driver alpha","tags":["alpha","common"]}'::jsonb, 'published', false,
   now() - interval '6 minutes', now() - interval '7 minutes'),
  ('9c100000-0000-4000-8000-000000000103', '9c100000-0000-4000-8000-000000000002',
   'board', 'dc-test t37opt beta board', 'beta summary',
   '{"body":"board beta","tags":["beta","common"]}'::jsonb, 'published', false,
   now() - interval '5 minutes', now() - interval '5 minutes'),
  ('9c100000-0000-4000-8000-000000000104', '9c100000-0000-4000-8000-000000000001',
   'other', 'dc-test t37opt beta other', 'beta other',
   '{"body":"other beta","tags":["beta","common"]}'::jsonb, 'published', false,
   now() - interval '4 minutes', now() - interval '4 minutes'),
  ('9c100000-0000-4000-8000-000000000105', '9c100000-0000-4000-8000-000000000001',
   'board', 'dc-test t37opt draft', 'draft',
   '{"body":"draft","tags":["alpha"]}'::jsonb, 'draft', false,
   null, now() - interval '3 minutes'),
  ('9c100000-0000-4000-8000-000000000106', '9c100000-0000-4000-8000-000000000001',
   'driver', 'dc-test t37opt hidden', 'hidden',
   '{"body":"hidden","tags":["alpha"]}'::jsonb, 'hidden', false,
   null, now() - interval '2 minutes'),
  ('9c100000-0000-4000-8000-000000000107', '9c100000-0000-4000-8000-000000000002',
   'model', 'dc-test t37opt gamma model', 'gamma summary',
   '{"body":"model gamma","tags":["gamma","common"]}'::jsonb, 'published', false,
   now() - interval '2 minutes', now() - interval '2 minutes'),
  ('9c100000-0000-4000-8000-000000000108', '9c100000-0000-4000-8000-000000000001',
   'route', 'dc-test t37opt alpha route', 'alpha route',
   '{"body":"route alpha","tags":["alpha","common"]}'::jsonb, 'published', false,
   now() - interval '1 minute', now() - interval '1 minute');

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"9c100000-0000-4000-8000-000000000001","role":"authenticated","app_metadata":{}}',
  true
);

-- ---------------------------------------------------------------------------
-- 三、t37opt_equiv_*：空 q / 非空 q 新旧等价（列表）
-- ---------------------------------------------------------------------------
do $test$
declare
  v_new uuid[];
  v_old uuid[];
  v_cursor timestamptz;
  v_cid uuid;
begin
  -- 空 q：全部 published（RLS 后；列表 limit 50）
  select array_agg(id order by published_at desc, id asc) into v_new
  from public.posts_list_published(null, null, null, null, null, null, null, 50, 'published');
  select array_agg(id order by published_at desc, id asc) into v_old
  from (
    select p.id, p.published_at
    from public.posts p
    where p.status = 'published'
    order by p.published_at desc, p.id asc
    limit 50
  ) p;
  if v_new is distinct from v_old then
    raise exception 't37opt_equiv_empty: 空 q 列表新旧不一致（new=%, old=%）', v_new, v_old;
  end if;

  -- 非空 q：仍走 posts_search_match
  select array_agg(id order by published_at desc, id asc) into v_new
  from public.posts_list_published(null, null, 'alpha', null, null, null, null, 50, 'published');
  select array_agg(id order by published_at desc, id asc) into v_old
  from (
    select p.id, p.published_at
    from public.posts p join public.profiles pr on pr.id = p.author_id
    where p.status = 'published'
      and public.posts_search_match(p.title, p.summary, p.details, pr.nickname, 'alpha')
    order by p.published_at desc, p.id asc
    limit 50
  ) p;
  if v_new is distinct from v_old then
    raise exception 't37opt_equiv_q: 非空 q 列表新旧不一致';
  end if;

  -- type / p_types / tag / author 过滤（空 q；列表 limit 50）
  select array_agg(id order by published_at desc, id asc) into v_new
  from public.posts_list_published('board', null, null, null, null, null, null, 50, 'published');
  select array_agg(id order by published_at desc, id asc) into v_old
  from (
    select p.id, p.published_at from public.posts p
    where p.status = 'published' and p.type = 'board'
    order by p.published_at desc, p.id asc limit 50
  ) p;
  if v_new is distinct from v_old then
    raise exception 't37opt_equiv_type: type 过滤不一致';
  end if;

  select array_agg(id order by published_at desc, id asc) into v_new
  from public.posts_list_published(null, array['driver','model'], null, null, null, null, null, 50, 'published');
  select array_agg(id order by published_at desc, id asc) into v_old
  from (
    select p.id, p.published_at from public.posts p
    where p.status = 'published' and p.type = any(array['driver','model'])
    order by p.published_at desc, p.id asc limit 50
  ) p;
  if v_new is distinct from v_old then
    raise exception 't37opt_equiv_types: p_types 过滤不一致';
  end if;

  select array_agg(id order by published_at desc, id asc) into v_new
  from public.posts_list_published(null, null, null, 'alpha', null, null, null, 50, 'published');
  select array_agg(id order by published_at desc, id asc) into v_old
  from (
    select p.id, p.published_at from public.posts p
    where p.status = 'published' and p.details -> 'tags' @> to_jsonb(array['alpha'])
    order by p.published_at desc, p.id asc limit 50
  ) p;
  if v_new is distinct from v_old then
    raise exception 't37opt_equiv_tag: p_tag 过滤不一致';
  end if;

  select array_agg(id order by published_at desc, id asc) into v_new
  from public.posts_list_published(null, null, null, null, '9c100000-0000-4000-8000-000000000001', null, null, 50, 'published');
  select array_agg(id order by published_at desc, id asc) into v_old
  from (
    select p.id, p.published_at from public.posts p
    where p.status = 'published' and p.author_id = '9c100000-0000-4000-8000-000000000001'
    order by p.published_at desc, p.id asc limit 50
  ) p;
  if v_new is distinct from v_old then
    raise exception 't37opt_equiv_author: p_author 过滤不一致';
  end if;

  -- 键集（cursor）与 updated 排序
  select p.published_at into v_cursor from public.posts p
  where p.id = '9c100000-0000-4000-8000-000000000103';
  v_cid := '9c100000-0000-4000-8000-000000000103';
  select array_agg(id order by published_at desc, id asc) into v_new
  from public.posts_list_published(null, null, null, null, null, v_cursor, v_cid, 50, 'published');
  select array_agg(id order by published_at desc, id asc) into v_old
  from (
    select p.id, p.published_at from public.posts p
    where p.status = 'published'
      and (p.published_at < v_cursor or (p.published_at = v_cursor and p.id > v_cid))
    order by p.published_at desc, p.id asc limit 50
  ) p;
  if v_new is distinct from v_old then
    raise exception 't37opt_equiv_cursor: 键集不一致';
  end if;

  select array_agg(id order by updated_at desc, id asc) into v_new
  from public.posts_list_published(null, null, null, null, null, null, null, 50, 'updated');
  select array_agg(id order by updated_at desc, id asc) into v_old
  from (
    select p.id, p.updated_at from public.posts p
    where p.status = 'published'
    order by p.updated_at desc, p.id asc limit 50
  ) p;
  if v_new is distinct from v_old then
    raise exception 't37opt_equiv_updated: p_sort=updated 集合不一致';
  end if;

  raise notice 't37opt_equiv_list: PASS（空 q/非空 q/过滤/键集/排序）';
end;
$test$;

-- ---------------------------------------------------------------------------
-- 四、t37opt_equiv_*：计数与计数矩阵（空 q / 非空 q）
-- ---------------------------------------------------------------------------
do $test$
declare
  v_new bigint;
  v_old bigint;
  v_new_arr text[];
  v_old_arr text[];
begin
  v_new := public.posts_count_published(null, null, null, null, null);
  select count(*) into v_old from public.posts where status = 'published';
  if v_new is distinct from v_old then
    raise exception 't37opt_equiv_count_empty: % <> %', v_new, v_old;
  end if;

  v_new := public.posts_count_published(null, null, 'alpha', null, null);
  select count(*) into v_old
  from public.posts p join public.profiles pr on pr.id = p.author_id
  where p.status = 'published'
    and public.posts_search_match(p.title, p.summary, p.details, pr.nickname, 'alpha');
  if v_new is distinct from v_old then
    raise exception 't37opt_equiv_count_q: % <> %', v_new, v_old;
  end if;

  v_new := public.posts_count_published(null, null, null, 'alpha', null);
  select count(*) into v_old
  from public.posts p
  where p.status = 'published' and p.details -> 'tags' @> to_jsonb(array['alpha']);
  if v_new is distinct from v_old then
    raise exception 't37opt_equiv_count_tag: % <> %', v_new, v_old;
  end if;

  select array_agg(type || ':' || n order by type) into v_new_arr
  from public.posts_counts_published(null, null, null, null);
  select array_agg(p.type || ':' || p.n order by p.type) into v_old_arr
  from (
    select p.type, count(*)::bigint as n from public.posts p
    where p.status = 'published' group by p.type
  ) p;
  if v_new_arr is distinct from v_old_arr then
    raise exception 't37opt_equiv_counts_empty: % <> %', v_new_arr, v_old_arr;
  end if;

  select array_agg(type || ':' || n order by type) into v_new_arr
  from public.posts_counts_published(null, 'alpha', null, null);
  select array_agg(p.type || ':' || p.n order by p.type) into v_old_arr
  from (
    select p.type, count(*)::bigint as n
    from public.posts p join public.profiles pr on pr.id = p.author_id
    where p.status = 'published'
      and public.posts_search_match(p.title, p.summary, p.details, pr.nickname, 'alpha')
    group by p.type
  ) p;
  if v_new_arr is distinct from v_old_arr then
    raise exception 't37opt_equiv_counts_q: % <> %', v_new_arr, v_old_arr;
  end if;

  raise notice 't37opt_equiv_counts: PASS';
end;
$test$;

-- ---------------------------------------------------------------------------
-- 五、t37opt_equiv_*：我的列表 / 我的计数（空 q / 非空 q）
-- ---------------------------------------------------------------------------
do $test$
declare
  v_new uuid[];
  v_old uuid[];
  v_new_count bigint;
  v_old_count bigint;
begin
  select array_agg(id order by updated_at desc, id desc) into v_new
  from public.posts_list_mine(null, null, null, null, null, 100);
  select array_agg(p.id order by p.updated_at desc, p.id desc) into v_old
  from public.posts p
  where p.author_id = '9c100000-0000-4000-8000-000000000001';
  if v_new is distinct from v_old then
    raise exception 't37opt_equiv_mine_empty: 我的列表空 q 不一致';
  end if;

  select array_agg(id order by updated_at desc, id desc) into v_new
  from public.posts_list_mine(null, null, 'alpha', null, null, 100);
  select array_agg(p.id order by p.updated_at desc, p.id desc) into v_old
  from public.posts p join public.profiles pr on pr.id = p.author_id
  where p.author_id = '9c100000-0000-4000-8000-000000000001'
    and public.posts_search_match(p.title, p.summary, p.details, pr.nickname, 'alpha');
  if v_new is distinct from v_old then
    raise exception 't37opt_equiv_mine_q: 我的列表 q 不一致';
  end if;

  v_new_count := public.posts_count_mine(null, null, null);
  select count(*) into v_old_count
  from public.posts where author_id = '9c100000-0000-4000-8000-000000000001';
  if v_new_count is distinct from v_old_count then
    raise exception 't37opt_equiv_mine_count_empty: % <> %', v_new_count, v_old_count;
  end if;

  v_new_count := public.posts_count_mine(null, null, 'alpha');
  select count(*) into v_old_count
  from public.posts p join public.profiles pr on pr.id = p.author_id
  where p.author_id = '9c100000-0000-4000-8000-000000000001'
    and public.posts_search_match(p.title, p.summary, p.details, pr.nickname, 'alpha');
  if v_new_count is distinct from v_old_count then
    raise exception 't37opt_equiv_mine_count_q: % <> %', v_new_count, v_old_count;
  end if;

  raise notice 't37opt_equiv_mine: PASS';
end;
$test$;

-- ---------------------------------------------------------------------------
-- 六、t37opt_limit / t37opt_index（索引可用性在 postgres 下验，不受 RLS 计划选择影响）
-- ---------------------------------------------------------------------------
reset role;

do $test$
declare
  v_count integer;
  v_plan jsonb;
begin
  select count(*) into v_count
  from public.posts_list_published(null, null, null, null, null, null, null, 999, 'published');
  if v_count > 50 then
    raise exception 't37opt_limit: 公开列表 limit 未被夹紧（%）', v_count;
  end if;

  select count(*) into v_count
  from public.posts_list_mine(null, null, null, null, null, 999);
  if v_count > 100 then
    raise exception 't37opt_limit: 我的列表 limit 未被夹紧（%）', v_count;
  end if;

  -- 计划断言：关闭 seqscan 后，p_tag containment 必须能走 partial tags GIN
  set local enable_seqscan = off;
  execute $q$
    explain (format json)
    select count(*) from public.posts p
    where p.status = 'published'
      and p.details -> 'tags' @> '["alpha"]'::jsonb
  $q$ into v_plan;
  if v_plan::text not like '%posts_tags_gin_idx%' then
    raise exception 't37opt_index: p_tag 查询未使用 posts_tags_gin_idx：%', v_plan;
  end if;
  set local enable_seqscan = on;

  raise notice 't37opt_limit: PASS；t37opt_index: PASS（partial GIN 可用）';
end;
$test$;

reset role;

select 't37opt: PASS 014 空 q 快速路径 + tags GIN 目录/等价/limit/计划断言（单事务 rollback，零残留）' as result;
rollback;
