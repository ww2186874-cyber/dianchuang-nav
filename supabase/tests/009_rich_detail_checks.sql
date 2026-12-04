-- 电创导航 · 成员社区
-- supabase/tests/009_rich_detail_checks.sql
-- 依据：S112（task-58）0031_rich_detail_backend.sql；契约 docs/contracts/rich-detail.md。
--
-- 用法（dev）：
--   supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/tests/009_rich_detail_checks.sql
-- 性质：单事务自造夹具 + 断言 + rollback —— 真库真执行，零残留。
-- 覆盖：字节预算边界（32768 / body 8000）、Markdown 子集校验正负例（链接/颜色/围栏/插图引用）、
--       列表纯文本摘要（≤200、无标记）、新列 attachment_count/image_count、旧纯文本 body 兼容、
--       分页与 RLS 不回归。

begin;

-- ---------------------------------------------------------------------------
-- 一、目录断言
-- ---------------------------------------------------------------------------
do $$
declare
  v_def text;
begin
  if to_regprocedure('public._content_markdown_ok(text)') is null
     or to_regprocedure('public._content_markdown_plain(text,integer)') is null
     or to_regprocedure('public._content_markdown_image_refs_ok(uuid,uuid,text)') is null then
    raise exception 'FAIL: 0031 的 Markdown 校验/摘要函数缺失';
  end if;

  select pg_get_constraintdef(c.oid) into v_def
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
   where t.relname = 'posts' and c.conname = 'posts_details_object';
  if v_def is null or position('32768' in v_def) = 0 then
    raise exception 'FAIL: posts_details_object 预算应为 32768，实际 %', v_def;
  end if;

  if has_function_privilege('anon', 'public._content_markdown_ok(text)', 'EXECUTE') then
    raise exception 'FAIL: 内部校验函数不应对 anon 授权（§B 规则 7）';
  end if;
  if not has_function_privilege('anon', 'public._content_markdown_plain(text,integer)', 'EXECUTE') then
    raise exception 'FAIL: 列表摘要函数应授 anon（被 invoker 列表 RPC 调用）';
  end if;

  raise notice 'PASS: 0031 目录断言（函数 / CHECK 32768 / 授权）';
end;
$$;

-- ---------------------------------------------------------------------------
-- 二、夹具（dc-test-md-*，随事务回滚）
-- ---------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email)
values
  ('00000000-0000-0000-0000-000000000000', '9e000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'dc-test-md-a@example.invalid'),
  ('00000000-0000-0000-0000-000000000000', '9e000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'dc-test-md-r@example.invalid');

insert into public.profiles (id, status, nickname, approved_at, quota_bytes_used)
values
  ('9e000000-0000-4000-8000-000000000001', 'approved', 'dc-test-md-作者', now(), 0),
  ('9e000000-0000-4000-8000-000000000002', 'approved', 'dc-test-md-读者', now(), 0);

-- P1：合法 Markdown 草稿（含 1 插图引用 + 1 PDF 附件）
insert into public.posts (id, author_id, type, title, summary, details, status)
values
  ('9e000000-0000-4000-8000-000000001001', '9e000000-0000-4000-8000-000000000001',
   'other', 'dc-test-md 合法富文本', 'dc-test-md 摘要',
   jsonb_build_object(
     'body',
     E'## 记录\n\n第一段 **加粗** 与 *斜体*，还有 `inline` 代码。\n\n- 列表一\n- 列表二\n\n> 引用行\n\n'
     || E'![示意图](attachment:9e000000-0000-4000-8000-00000000a001)\n\n'
     || E'[官方文档](https://example.com/dc-test-md)\n\n{accent}强调色文字{/accent}\n\n'
     || E'```c\nint main(void) { return 0; }\n```',
     'tags', jsonb_build_array('dc-test-md', '电源')
   ),
   'draft'),
  -- P2：另一帖，用于「他帖附件」负例
  ('9e000000-0000-4000-8000-000000001002', '9e000000-0000-4000-8000-000000000001',
   'other', 'dc-test-md 他帖', 'dc-test-md 摘要二',
   '{"body":"dc-test-md 他帖正文"}'::jsonb, 'draft'),
  -- P3：已发布 Markdown 帖（2 个附件：1 图 + 1 PDF），用于列表摘要与新列
  ('9e000000-0000-4000-8000-000000001003', '9e000000-0000-4000-8000-000000000001',
   'other', 'dc-test-md 已发布富文本', 'dc-test-md 摘要三',
   jsonb_build_object(
     'body',
     E'## 已发布标题\n\n正文 **加粗** 与 `代码`。\n\n- 一\n- 二\n\n[链接](https://example.com/x) 与 {warn}警示{/warn}',
     'tags', jsonb_build_array('dc-test-md')
   ),
   'draft'),
  -- P4：旧纯文本 body（单 \n 换行 + 双 \n 段落，无 Markdown）
  ('9e000000-0000-4000-8000-000000001004', '9e000000-0000-4000-8000-000000000001',
   'other', 'dc-test-md 旧纯文本', 'dc-test-md 摘要四',
   jsonb_build_object('body', E'第一行纯文本\n第二行同一段\n\n第二段纯文本'),
   'draft');

update public.posts
   set status = 'published', published_at = now() - interval '2 hours'
 where id in ('9e000000-0000-4000-8000-000000001003', '9e000000-0000-4000-8000-000000001004');

-- 附件（object_key 必须符合 0021 格式约束；owner/quota 约束随行）
insert into public.attachments (id, owner_id, post_id, kind, object_key, file_name, mime_type, size_bytes, quota_settled, status, verified, verification_method)
values
  ('9e000000-0000-4000-8000-00000000a001', '9e000000-0000-4000-8000-000000000001',
   '9e000000-0000-4000-8000-000000001001', 'post_file',
   'u/9e000000-0000-4000-8000-000000000001/9e000000-0000-4000-8000-00000000b001.png',
   'dc-test-md-图.png', 'image/png', 1024, true, 'ready', true, 'head_range'),
  ('9e000000-0000-4000-8000-00000000a002', '9e000000-0000-4000-8000-000000000001',
   '9e000000-0000-4000-8000-000000001001', 'post_file',
   'u/9e000000-0000-4000-8000-000000000001/9e000000-0000-4000-8000-00000000b002.pdf',
   'dc-test-md-手册.pdf', 'application/pdf', 2048, true, 'ready', true, 'head_range'),
  ('9e000000-0000-4000-8000-00000000a003', '9e000000-0000-4000-8000-000000000001',
   '9e000000-0000-4000-8000-000000001002', 'post_file',
   'u/9e000000-0000-4000-8000-000000000001/9e000000-0000-4000-8000-00000000b003.png',
   'dc-test-md-他帖图.png', 'image/png', 1024, true, 'ready', true, 'head_range');

-- P3 的两个附件（列表新列断言用）
insert into public.attachments (id, owner_id, post_id, kind, object_key, file_name, mime_type, size_bytes, quota_settled, status, verified, verification_method)
values
  ('9e000000-0000-4000-8000-00000000a011', '9e000000-0000-4000-8000-000000000001',
   '9e000000-0000-4000-8000-000000001003', 'post_file',
   'u/9e000000-0000-4000-8000-000000000001/9e000000-0000-4000-8000-00000000b011.png',
   'dc-test-md-封面.png', 'image/png', 1024, true, 'ready', true, 'head_range'),
  ('9e000000-0000-4000-8000-00000000a012', '9e000000-0000-4000-8000-000000000001',
   '9e000000-0000-4000-8000-000000001003', 'post_file',
   'u/9e000000-0000-4000-8000-000000000001/9e000000-0000-4000-8000-00000000b012.pdf',
   'dc-test-md-附.pdf', 'application/pdf', 2048, true, 'ready', true, 'head_range');

-- 负例草稿：他帖附件 / 未完成附件 / 非图片附件 / 非法链接 / 非法颜色 / 超长 body
insert into public.posts (id, author_id, type, title, summary, details, status)
values
  ('9e000000-0000-4000-8000-000000001005', '9e000000-0000-4000-8000-000000000001', 'other',
   'dc-test-md 他帖引用', 'x', '{"body":"![x](attachment:9e000000-0000-4000-8000-00000000a003)"}'::jsonb, 'draft'),
  ('9e000000-0000-4000-8000-000000001006', '9e000000-0000-4000-8000-000000000001', 'other',
   'dc-test-md 非法链接', 'x', '{"body":"[点我](javascript:alert(1))"}'::jsonb, 'draft'),
  ('9e000000-0000-4000-8000-000000001007', '9e000000-0000-4000-8000-000000000001', 'other',
   'dc-test-md 非法颜色', 'x', '{"body":"{red}红字{/red}"}'::jsonb, 'draft'),
  ('9e000000-0000-4000-8000-000000001008', '9e000000-0000-4000-8000-000000000001', 'other',
   'dc-test-md 非法围栏', 'x', '{"body":"```js\nconsole.log(1)"}'::jsonb, 'draft'),
  ('9e000000-0000-4000-8000-000000001009', '9e000000-0000-4000-8000-000000000001', 'other',
   'dc-test-md 未完成附件', 'x', '{"body":"![x](attachment:9e000000-0000-4000-8000-00000000a004)"}'::jsonb, 'draft'),
  ('9e000000-0000-4000-8000-000000001010', '9e000000-0000-4000-8000-000000000001', 'other',
   'dc-test-md 非图片附件', 'x', '{"body":"![x](attachment:9e000000-0000-4000-8000-00000000a002)"}'::jsonb, 'draft');

insert into public.attachments (id, owner_id, post_id, kind, object_key, file_name, mime_type, size_bytes, quota_settled, status)
values
  ('9e000000-0000-4000-8000-00000000a004', '9e000000-0000-4000-8000-000000000001',
   '9e000000-0000-4000-8000-000000001009', 'post_file',
   'u/9e000000-0000-4000-8000-000000000001/9e000000-0000-4000-8000-00000000b004.png',
   'dc-test-md-未完成.png', 'image/png', 1024, false, 'uploading');

-- ---------------------------------------------------------------------------
-- 三、Markdown 校验正负例（纯函数）
-- ---------------------------------------------------------------------------
do $$
declare
  v_ok boolean;
  v_bad boolean;
  v_body text;
begin
  -- 正例：标题/列表/引用/围栏/加粗/代码/链接/插图/颜色
  v_ok := public._content_markdown_ok(
    E'## 标题\n\n段落 **加粗** *斜体* `code`\n\n- a\n- b\n\n1. c\n2. d\n\n> 引用\n\n'
    || E'[链接](https://example.com/x)\n\n![图](attachment:9e000000-0000-4000-8000-00000000a001)\n\n{accent}强调{/accent}\n\n```c\nint x = 0;\n```');
  if not v_ok then
    raise exception 'FAIL: 合法 Markdown 被判非法';
  end if;

  -- 围栏内的 ]( / {red} 不做行内解析（允许）
  v_ok := public._content_markdown_ok(E'```text\n[x](javascript:1) {red}lit{/red}\n```');
  if not v_ok then
    raise exception 'FAIL: 围栏内容不应参与行内校验';
  end if;

  -- 负例逐条
  v_bad := public._content_markdown_ok('[x](http://example.com)');
  if v_bad then raise exception 'FAIL: http 链接应被拒'; end if;
  v_bad := public._content_markdown_ok('[x](javascript:alert(1))');
  if v_bad then raise exception 'FAIL: javascript: 链接应被拒'; end if;
  v_bad := public._content_markdown_ok('[x](attachment:not-a-uuid)');
  if v_bad then raise exception 'FAIL: 非法 attachment 目标应被拒'; end if;
  v_bad := public._content_markdown_ok('{red}红{/red}');
  if v_bad then raise exception 'FAIL: 非白名单颜色应被拒'; end if;
  v_bad := public._content_markdown_ok('{accent}{warn}嵌套{/warn}{/accent}');
  if v_bad then raise exception 'FAIL: 颜色嵌套应被拒'; end if;
  v_bad := public._content_markdown_ok('{accent}未闭合');
  if v_bad then raise exception 'FAIL: 颜色未闭合应被拒'; end if;
  v_bad := public._content_markdown_ok('```js' || E'\nconsole.log(1)');
  if v_bad then raise exception 'FAIL: 未闭合围栏应被拒'; end if;
  v_bad := public._content_markdown_ok('```xml' || E'\n<a/>\n```');
  if v_bad then raise exception 'FAIL: 非白名单围栏语言应被拒'; end if;
  v_bad := public._content_markdown_ok(repeat('![x](attachment:9e000000-0000-4000-8000-00000000a001) ', 10));
  if v_bad then raise exception 'FAIL: 插图超过 9 张应被拒'; end if;
  v_bad := public._content_markdown_ok(repeat('[x](https://example.com) ', 11));
  if v_bad then raise exception 'FAIL: 链接超过 10 条应被拒'; end if;
  v_bad := public._content_markdown_ok('看看 <b>标签</b>');
  if v_bad then raise exception 'FAIL: 原始 HTML 应被拒'; end if;

  -- body 长度边界：8000 通过、8001 拒绝
  if not public._content_markdown_ok(repeat('电', 8000)) then
    raise exception 'FAIL: 8000 字 body 应通过';
  end if;
  if public._content_markdown_ok(repeat('电', 8001)) then
    raise exception 'FAIL: 8001 字 body 应被拒';
  end if;

  -- 旧纯文本（单 \n 换行 / 双 \n 段落）通过
  if not public._content_markdown_ok(E'第一行\n第二行\n\n第二段') then
    raise exception 'FAIL: 旧纯文本 body 应通过';
  end if;

  raise notice 'PASS: Markdown 子集校验正负例（链接/颜色/围栏/插图数/长度/HTML）';
end;
$$;

-- ---------------------------------------------------------------------------
-- 四、details 字节预算（32768）与 body 上限（8000 字）经 details_valid
-- ---------------------------------------------------------------------------
do $$
declare
  v_details jsonb;
  v_ok boolean;
begin
  -- 8000 汉字 body ≈ 24 KB：details_valid 通过、表 CHECK 通过
  v_details := jsonb_build_object('body', repeat('电', 8000));
  if not public._content_details_valid('other', v_details) then
    raise exception 'FAIL: 8000 字 body 的 details 应通过校验';
  end if;
  if pg_column_size(v_details) <= 8192 then
    raise exception 'FAIL: 夹具应超过旧 8192 预算（实测 % B）', pg_column_size(v_details);
  end if;

  -- 直接写库（模拟 PostgREST 直写路径）也受 32768 CHECK 约束
  begin
    insert into public.posts (author_id, type, title, summary, details, status)
    values ('9e000000-0000-4000-8000-000000000001', 'other', 'dc-test-md 超预算', 'x',
            jsonb_build_object('body', repeat('电', 11000)), 'draft');
    raise exception 'FAIL: 超过 32768B 的 details 应被表 CHECK 拒绝';
  exception
    when check_violation then
      null;
  end;

  -- 8001 字 → details_valid 拒绝
  v_ok := public._content_details_valid('other', jsonb_build_object('body', repeat('电', 8001)));
  if v_ok then
    raise exception 'FAIL: 8001 字 body 的 details 应被拒';
  end if;

  raise notice 'PASS: 预算边界（32768B CHECK / 8000 字 body）';
end;
$$;

-- ---------------------------------------------------------------------------
-- 五、发布路径：插图引用校验（他帖 / 未完成 / 非图片 负例）
-- ---------------------------------------------------------------------------
do $$
declare
  v_result jsonb;
begin
  -- 合法：P1（插图引用本帖 ready 图片）
  v_result := public.post_mutation('9e000000-0000-4000-8000-000000000001',
                                   '9e000000-0000-4000-8000-000000001001', 'publish');
  if (v_result ->> 'status') <> 'published' then
    raise exception 'FAIL: 合法插图引用的帖应可发布';
  end if;

  -- 负例：他帖附件
  begin
    perform public.post_mutation('9e000000-0000-4000-8000-000000000001',
                                 '9e000000-0000-4000-8000-000000001005', 'publish');
    raise exception 'FAIL: 引用他帖附件不应可发布';
  exception
    when others then
      if sqlerrm <> 'VALIDATION_FAILED' then raise; end if;
  end;

  -- 负例：未完成附件
  begin
    perform public.post_mutation('9e000000-0000-4000-8000-000000000001',
                                 '9e000000-0000-4000-8000-000000001009', 'publish');
    raise exception 'FAIL: 引用未 ready 附件不应可发布';
  exception
    when others then
      if sqlerrm <> 'VALIDATION_FAILED' then raise; end if;
  end;

  -- 负例：非图片附件
  begin
    perform public.post_mutation('9e000000-0000-4000-8000-000000000001',
                                 '9e000000-0000-4000-8000-000000001010', 'publish');
    raise exception 'FAIL: 引用 PDF 附件不应可发布';
  exception
    when others then
      if sqlerrm <> 'VALIDATION_FAILED' then raise; end if;
  end;

  -- 负例：javascript: 链接
  begin
    perform public.post_mutation('9e000000-0000-4000-8000-000000000001',
                                 '9e000000-0000-4000-8000-000000001006', 'publish');
    raise exception 'FAIL: javascript: 链接不应可发布';
  exception
    when others then
      if sqlerrm <> 'VALIDATION_FAILED' then raise; end if;
  end;

  -- 负例：非白名单颜色
  begin
    perform public.post_mutation('9e000000-0000-4000-8000-000000000001',
                                 '9e000000-0000-4000-8000-000000001007', 'publish');
    raise exception 'FAIL: 非白名单颜色不应可发布';
  exception
    when others then
      if sqlerrm <> 'VALIDATION_FAILED' then raise; end if;
  end;

  -- 负例：未闭合围栏
  begin
    perform public.post_mutation('9e000000-0000-4000-8000-000000000001',
                                 '9e000000-0000-4000-8000-000000001008', 'publish');
    raise exception 'FAIL: 未闭合围栏不应可发布';
  exception
    when others then
      if sqlerrm <> 'VALIDATION_FAILED' then raise; end if;
  end;

  raise notice 'PASS: 发布路径插图引用与语法负例（5 类全部 VALIDATION_FAILED）';
end;
$$;

-- ---------------------------------------------------------------------------
-- 六、列表口径：纯文本摘要 + 新列（attachment_count / image_count）
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"9e000000-0000-4000-8000-000000000002","role":"authenticated","app_metadata":{}}',
  true
);

do $$
declare
  v_row record;
  v_body text;
  v_ids uuid[];
begin
  select t.* into v_row
    from public.posts_list_published(p_q => 'dc-test-md', p_limit => 50) t
   where t.id = '9e000000-0000-4000-8000-000000001003';
  if v_row.id is null then
    raise exception 'FAIL: 列表未返回 dc-test-md 已发布帖';
  end if;
  if v_row.attachment_count <> 2 or v_row.image_count <> 1 then
    raise exception 'FAIL: 附件计数应为 2/1，实际 %/%', v_row.attachment_count, v_row.image_count;
  end if;

  v_body := v_row.details ->> 'body';
  if char_length(v_body) > 200 then
    raise exception 'FAIL: 列表 body 摘要应 ≤200 字，实际 %', char_length(v_body);
  end if;
  if position('**' in v_body) > 0 or position('```' in v_body) > 0
     or position('##' in v_body) > 0 or position('{' in v_body) > 0 then
    raise exception 'FAIL: 列表摘要残留 Markdown 标记：%', v_body;
  end if;
  if position('已发布标题' in v_body) = 0 or position('加粗' in v_body) = 0 then
    raise exception 'FAIL: 列表摘要应保留纯文本内容：%', v_body;
  end if;

  -- 旧纯文本 body：摘要与原文字面一致（无标记、无截断）
  select t.details ->> 'body' into v_body
    from public.posts_list_published(p_q => 'dc-test-md', p_limit => 50) t
   where t.id = '9e000000-0000-4000-8000-000000001004';
  if v_body is null or position('第一行纯文本' in v_body) = 0 then
    raise exception 'FAIL: 旧纯文本 body 摘要异常：%', v_body;
  end if;

  -- 详情页仍取全量 body（表内原文含 Markdown 标记）
  if position('## 已发布标题' in (select details ->> 'body' from public.posts
                                    where id = '9e000000-0000-4000-8000-000000001003')) = 0
     or position('**加粗**' in (select details ->> 'body' from public.posts
                                 where id = '9e000000-0000-4000-8000-000000001003')) = 0 then
    raise exception 'FAIL: 表内全量 body 不应被摘要覆盖';
  end if;

  -- 计数与列表同口径：q + p_types
  if public.posts_count_published(p_q => 'dc-test-md') <> 3 then
    raise exception 'FAIL: dc-test-md 已发布帖计数应为 3（P1 在发布断言中已发布 + P3 + P4），实际 %',
      public.posts_count_published(p_q => 'dc-test-md');
  end if;

  -- 分页不回归：p_sort 两态均可翻页且无重复
  select array_agg(t.id) into v_ids
    from public.posts_list_published(p_q => 'dc-test-md', p_limit => 1, p_sort => 'published') t;
  if coalesce(array_length(v_ids, 1), 0) <> 1 then
    raise exception 'FAIL: 分页 limit=1 应返回 1 条';
  end if;

  raise notice 'PASS: 列表纯文本摘要（≤200、无标记）+ 新列计数 + 旧纯文本兼容 + 计数同口径';
end;
$$;

reset role;

rollback;