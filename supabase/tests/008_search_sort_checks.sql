-- 电创导航 · 成员社区
-- supabase/tests/008_search_sort_checks.sql
-- 依据：S109 后端口径统一（0030_wiki_search_sort.sql）、docs/contracts/wiki-consolidation.md。
--
-- 用法（dev）：
--   supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/tests/008_search_sort_checks.sql
-- 性质：单事务自造夹具 + 断言 + rollback —— 真库真执行，**不留任何数据**。
-- 覆盖：多词 AND（跨字段）、作者昵称、tags、site_name、why 命中、p_sort 两态、
--       键集分页不重复不遗漏、计数与列表口径一致、本人列表口径、RLS（authenticated/anon）、
--       旧口径（type/tag/author）不回归、空/全空白 q 不过滤。
-- 隔离：夹具标题/标签统一 `dc-test` 前缀，与 dev 长期种子（`dc-seed-*`）互不干扰。

begin;

-- ---------------------------------------------------------------------------
-- 一、目录断言：新签名存在、旧签名已回收、索引就位
-- ---------------------------------------------------------------------------
do $$
declare
  v_count integer;
begin
  if to_regprocedure('public.posts_search_match(text,text,jsonb,text,text)') is null then
    raise exception 'FAIL: 缺少 5 参 posts_search_match';
  end if;
  if to_regprocedure('public.posts_search_match(text,text,jsonb,text)') is not null then
    raise exception 'FAIL: 旧 4 参 posts_search_match 仍然存在（PostgREST 会二义）';
  end if;
  if to_regprocedure('public.posts_list_published(text,text[],text,text,uuid,timestamptz,uuid,int,text)') is null then
    raise exception 'FAIL: 缺少 9 参 posts_list_published（含 p_sort）';
  end if;
  if to_regprocedure('public.posts_list_published(text,text[],text,text,uuid,timestamptz,uuid,int)') is not null then
    raise exception 'FAIL: 旧 8 参 posts_list_published 仍然存在';
  end if;

  select count(*) into v_count
    from pg_indexes
   where schemaname = 'public'
     and indexname in (
       'profiles_nickname_trgm_idx',
       'posts_site_name_trgm_idx',
       'posts_why_trgm_idx',
       'posts_published_updated_keyset_idx'
     );
  if v_count <> 4 then
    raise exception 'FAIL: 0030 新增索引应为 4 个，实际 %', v_count;
  end if;

  if not has_function_privilege('anon', 'public.posts_list_published(text,text[],text,text,uuid,timestamptz,uuid,int,text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.posts_search_match(text,text,jsonb,text,text)', 'EXECUTE')
     or not has_function_privilege('anon', 'public.posts_count_published(text,text[],text,text,uuid)', 'EXECUTE') then
    raise exception 'FAIL: 公开读函数应授 anon/authenticated（§B 规则 7 口径）';
  end if;
  if has_function_privilege('anon', 'public.posts_list_mine(text,text[],text,timestamptz,uuid,int)', 'EXECUTE')
     or has_function_privilege('anon', 'public.posts_count_mine(text,text[],text)', 'EXECUTE') then
    raise exception 'FAIL: 本人列表/计数不应对 anon 授权';
  end if;

  raise notice 'PASS: 0030 目录断言（新签名 + 旧签名回收 + 索引 + 授权）';
end;
$$;

-- ---------------------------------------------------------------------------
-- 二、夹具（dc-test-*，全部随事务回滚）
-- ---------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email)
values
  ('00000000-0000-0000-0000-000000000000', '9d000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'dc-test-a@example.invalid'),
  ('00000000-0000-0000-0000-000000000000', '9d000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'dc-test-b@example.invalid'),
  ('00000000-0000-0000-0000-000000000000', '9d000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'dc-test-r@example.invalid');

insert into public.profiles (id, status, nickname, approved_at)
values
  ('9d000000-0000-4000-8000-000000000001', 'approved', 'dc-test-搜索甲', now()),
  ('9d000000-0000-4000-8000-000000000002', 'approved', 'dc-test-搜索乙', now()),
  ('9d000000-0000-4000-8000-000000000003', 'approved', 'dc-test-阅读者', now());

-- P1：title 有「电源」、body 有「滤波器」、tags 双标签
insert into public.posts (id, author_id, type, title, summary, details, status, published_at, updated_at)
values
  ('9d000000-0000-4000-8000-000000000101', '9d000000-0000-4000-8000-000000000001',
   'board', 'dc-test 电源滤波电路记录', 'dc-test 电源设计摘要',
   '{"function_desc":"dc-test 电源与滤波整板记录","tags":["电源","滤波器"]}'::jsonb,
   'published', now() - interval '10 days', now() - interval '2 days'),
  -- P2：只有「电源」
  ('9d000000-0000-4000-8000-000000000102', '9d000000-0000-4000-8000-000000000001',
   'other', 'dc-test 仅电源', 'dc-test 摘要二',
   '{"body":"dc-test 电源部分记录","tags":["电源"]}'::jsonb,
   'published', now() - interval '9 days', now() - interval '1 days'),
  -- P3：site，site_name 含「在线计算」、why 含「电源」「参考站点」
  ('9d000000-0000-4000-8000-000000000103', '9d000000-0000-4000-8000-000000000001',
   'site', 'dc-test 站点推荐', 'dc-test 摘要三',
   '{"site_name":"dc-test 滤波器在线计算","site_url":"https://example.com/dc-test","why":"dc-test 电源设计参考站点"}'::jsonb,
   'published', now() - interval '8 days', now() - interval '3 days'),
  -- P4：只有「滤波器」
  ('9d000000-0000-4000-8000-000000000104', '9d000000-0000-4000-8000-000000000001',
   'other', 'dc-test 分词跨字段', 'dc-test 摘要四',
   '{"body":"dc-test 滤波器与地平面记录"}'::jsonb,
   'published', now() - interval '7 days', now() - interval '4 days'),
  -- P5：草稿（含三个 token，仅本人列表可出现）
  ('9d000000-0000-4000-8000-000000000105', '9d000000-0000-4000-8000-000000000001',
   'other', 'dc-test 草稿', 'dc-test 摘要五',
   '{"body":"dc-test 电源滤波器草稿"}'::jsonb,
   'draft', null, now() - interval '5 hours'),
  -- P6：作者乙，title 含「滤波器」
  ('9d000000-0000-4000-8000-000000000106', '9d000000-0000-4000-8000-000000000002',
   'other', 'dc-test 乙的滤波器笔记', 'dc-test 摘要六',
   '{"body":"dc-test 滤波器记录"}'::jsonb,
   'published', now() - interval '6 days', now() - interval '5 days'),
  -- P7：仅 tags 命中唯一串
  ('9d000000-0000-4000-8000-000000000107', '9d000000-0000-4000-8000-000000000001',
   'other', 'dc-test 标签唯一', 'dc-test 摘要七',
   '{"body":"dc-test 无其他关键词","tags":["dc-test-标签唯一"]}'::jsonb,
   'published', now() - interval '5 days', now() - interval '6 hours'),
  -- P8：隐藏（公开列表与本人列表都不应出现在他人视角）
  ('9d000000-0000-4000-8000-000000000108', '9d000000-0000-4000-8000-000000000001',
   'other', 'dc-test 隐藏', 'dc-test 摘要八',
   '{"body":"dc-test 电源滤波器隐藏"}'::jsonb,
   'hidden', now() - interval '4 days', now() - interval '1 hours');

-- ---------------------------------------------------------------------------
-- 三、行为断言（postgres 属主执行，测函数口径；RLS 见第四节）
-- ---------------------------------------------------------------------------
do $$
declare
  v_ids uuid[];
  v_count bigint;
  v_matrix bigint;
  v_sort text;
  v_at timestamptz;
  v_id uuid;
  v_n bigint;
  v_last_at timestamptz;
  v_last_id uuid;
  r record;
begin
  -- 1) 多词 AND（跨字段）：dc-test + 电源 + 滤波器 → P1（title/body）与 P3（why + site_name）
  select array_agg(t.id order by t.id) into v_ids
    from public.posts_list_published(p_q => 'dc-test 电源 滤波器', p_limit => 50) t;
  if v_ids is distinct from array[
       '9d000000-0000-4000-8000-000000000101',
       '9d000000-0000-4000-8000-000000000103'
     ]::uuid[] then
    raise exception 'FAIL: 多词 AND 命中集合不符：%', v_ids;
  end if;

  -- 2) 作者昵称命中：dc-test + 搜索甲 → 甲的全部已发布夹具（P1,P2,P3,P4,P7）
  select array_agg(t.id order by t.id) into v_ids
    from public.posts_list_published(p_q => 'dc-test 搜索甲', p_limit => 50) t;
  if v_ids is distinct from array[
       '9d000000-0000-4000-8000-000000000101',
       '9d000000-0000-4000-8000-000000000102',
       '9d000000-0000-4000-8000-000000000103',
       '9d000000-0000-4000-8000-000000000104',
       '9d000000-0000-4000-8000-000000000107'
     ]::uuid[] then
    raise exception 'FAIL: 作者昵称命中不符：%', v_ids;
  end if;

  -- 3) 昵称 + 关键词组合（多词 AND 跨「作者昵称」与「正文」）：乙 + 滤波器 → P6
  select array_agg(t.id order by t.id) into v_ids
    from public.posts_list_published(p_q => 'dc-test 搜索乙 滤波器', p_limit => 50) t;
  if v_ids is distinct from array['9d000000-0000-4000-8000-000000000106']::uuid[] then
    raise exception 'FAIL: 昵称+关键词组合不符：%', v_ids;
  end if;

  -- 4) tags 命中（正文不含该串）：P7
  select array_agg(t.id order by t.id) into v_ids
    from public.posts_list_published(p_q => 'dc-test dc-test-标签唯一', p_limit => 50) t;
  if v_ids is distinct from array['9d000000-0000-4000-8000-000000000107']::uuid[] then
    raise exception 'FAIL: tags 命中不符：%', v_ids;
  end if;

  -- 5) site_name 命中；why 命中
  select array_agg(t.id order by t.id) into v_ids
    from public.posts_list_published(p_q => 'dc-test 在线计算', p_limit => 50) t;
  if v_ids is distinct from array['9d000000-0000-4000-8000-000000000103']::uuid[] then
    raise exception 'FAIL: site_name 命中不符：%', v_ids;
  end if;
  select array_agg(t.id order by t.id) into v_ids
    from public.posts_list_published(p_q => 'dc-test 参考站点', p_limit => 50) t;
  if v_ids is distinct from array['9d000000-0000-4000-8000-000000000103']::uuid[] then
    raise exception 'FAIL: why 命中不符：%', v_ids;
  end if;

  -- 6) AND 语义负例：dc-test + 电源 + 在线计算 → 只有 P3（P1 无「在线计算」）
  select array_agg(t.id order by t.id) into v_ids
    from public.posts_list_published(p_q => 'dc-test 电源 在线计算', p_limit => 50) t;
  if v_ids is distinct from array['9d000000-0000-4000-8000-000000000103']::uuid[] then
    raise exception 'FAIL: AND 负例不符：%', v_ids;
  end if;

  -- 7) 列表 / 计数 / 矩阵口径一致
  select array_agg(t.id order by t.id) into v_ids
    from public.posts_list_published(p_q => 'dc-test 电源 滤波器', p_limit => 50) t;
  v_count := public.posts_count_published(p_q => 'dc-test 电源 滤波器');
  if v_count <> coalesce(array_length(v_ids, 1), 0) then
    raise exception 'FAIL: count(% ) 与列表长度(%) 不一致', v_count, array_length(v_ids, 1);
  end if;
  select coalesce(sum(t.n), 0) into v_matrix
    from public.posts_counts_published(p_q => 'dc-test 电源 滤波器') t;
  if v_matrix <> v_count then
    raise exception 'FAIL: counts 矩阵 Σ(%) 与 count(%) 不一致', v_matrix, v_count;
  end if;

  -- 8) p_sort 两态：键集分页 2 条/页 → 5 条无重复无遗漏；首行按对应排序字段最新
  if (select t.id from public.posts_list_published(p_author => '9d000000-0000-4000-8000-000000000001', p_limit => 1) t) is distinct from '9d000000-0000-4000-8000-000000000107'::uuid then
    raise exception 'FAIL: 默认 p_sort 排序首行应为 published_at 最新的 P7';
  end if;
  for v_sort in select unnest(array['published', 'updated']) loop
    v_at := null; v_id := null; v_ids := '{}'::uuid[];
    loop
      v_n := 0; v_last_at := null; v_last_id := null;
      for r in select t.published_at, t.updated_at, t.id
                 from public.posts_list_published(
                        p_author => '9d000000-0000-4000-8000-000000000001',
                        p_cursor_published => v_at, p_cursor_id => v_id,
                        p_limit => 2, p_sort => v_sort
                      ) t
      loop
        v_ids := v_ids || r.id;
        v_n := v_n + 1;
        v_last_at := case when v_sort = 'updated' then r.updated_at else r.published_at end;
        v_last_id := r.id;
      end loop;
      exit when v_n = 0;
      v_at := v_last_at; v_id := v_last_id;
    end loop;
    select count(*), count(distinct x) into v_n, v_count from unnest(v_ids) as x;
    if v_n <> 5 or v_count <> 5 then
      raise exception 'FAIL: p_sort=% 分页应取到 5 条且无重复，实际 %/%', v_sort, v_n, v_count;
    end if;
  end loop;

  -- 9) p_sort='updated' 首行应为 updated_at 最新的 P7（6 小时前）
  if (select t.id from public.posts_list_published(
            p_author => '9d000000-0000-4000-8000-000000000001',
            p_limit => 1, p_sort => 'updated') t) is distinct from '9d000000-0000-4000-8000-000000000107'::uuid then
    raise exception 'FAIL: p_sort=updated 首行不符';
  end if;

  -- 10) 非法 p_sort → VALIDATION_FAILED
  begin
    perform * from public.posts_list_published(p_sort => 'bad', p_limit => 1);
    raise exception 'FAIL: 非法 p_sort 未被拒绝';
  exception
    when others then
      if sqlerrm <> 'VALIDATION_FAILED' then raise; end if;
  end;

  -- 11) 旧口径不回归：p_type / p_tag / p_author
  select array_agg(t.id order by t.id) into v_ids
    from public.posts_list_published(p_type => 'site', p_q => 'dc-test', p_limit => 50) t;
  if v_ids is distinct from array['9d000000-0000-4000-8000-000000000103']::uuid[] then
    raise exception 'FAIL: p_type 过滤回归：%', v_ids;
  end if;
  select array_agg(t.id order by t.id) into v_ids
    from public.posts_list_published(p_tag => 'dc-test-标签唯一', p_limit => 50) t;
  if v_ids is distinct from array['9d000000-0000-4000-8000-000000000107']::uuid[] then
    raise exception 'FAIL: p_tag 过滤回归：%', v_ids;
  end if;
  select array_agg(t.id order by t.id) into v_ids
    from public.posts_list_published(p_author => '9d000000-0000-4000-8000-000000000002', p_q => 'dc-test', p_limit => 50) t;
  if v_ids is distinct from array['9d000000-0000-4000-8000-000000000106']::uuid[] then
    raise exception 'FAIL: p_author 过滤回归：%', v_ids;
  end if;

  -- 12) 空 / 全空白 q 视为不过滤
  select count(*) into v_n from public.posts_list_published(
    p_author => '9d000000-0000-4000-8000-000000000001', p_q => '   ', p_limit => 50) t;
  if v_n <> 5 then
    raise exception 'FAIL: 全空白 q 应等价于不过滤（应 5 条，实际 %）', v_n;
  end if;

  raise notice 'PASS: 008 搜索（多词/昵称/tags/site_name/why）与排序（published|updated）口径断言';
end;
$$;

-- ---------------------------------------------------------------------------
-- 四、RLS 视角：authenticated 读者只见 published；anon 只能读到公开内容
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"9d000000-0000-4000-8000-000000000003","role":"authenticated","app_metadata":{}}',
  true
);

do $$
declare
  v_ids uuid[];
begin
  select array_agg(t.id order by t.id) into v_ids
    from public.posts_list_published(p_q => 'dc-test', p_limit => 50) t;
  if v_ids is distinct from array[
       '9d000000-0000-4000-8000-000000000101',
       '9d000000-0000-4000-8000-000000000102',
       '9d000000-0000-4000-8000-000000000103',
       '9d000000-0000-4000-8000-000000000104',
       '9d000000-0000-4000-8000-000000000106',
       '9d000000-0000-4000-8000-000000000107'
     ]::uuid[] then
    raise exception 'FAIL: authenticated 读者可见集合不符（草稿/隐藏不应出现）：%', v_ids;
  end if;
  raise notice 'PASS: RLS authenticated 读者（仅 published）';
end;
$$;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

do $$
declare
  v_n bigint;
begin
  select count(*) into v_n from public.posts_list_published(p_q => 'dc-test', p_limit => 50) t;
  if v_n <> 6 then
    raise exception 'FAIL: anon 公开列表应 6 条，实际 %', v_n;
  end if;
  begin
    perform * from public.posts_list_mine(p_limit => 1);
    raise exception 'FAIL: anon 不应能调用 posts_list_mine';
  exception
    when insufficient_privilege then null;
  end;
  raise notice 'PASS: RLS anon（公开读 6 条；本人列表无执行权）';
end;
$$;

reset role;

rollback;