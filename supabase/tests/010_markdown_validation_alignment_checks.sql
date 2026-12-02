-- S114 · nina · Regression cases for 0032. No fixtures or persistent changes.
begin read only;

do $test$
declare
  test_record record;
  markdown_ok boolean;
  body_ok boolean;
begin
  for test_record in
    select * from (values
      ('color_mismatch', '{accent}a{/warn}', false),
      ('color_siblings', '{accent}a{/accent} {ok}b{/ok}', true),
      ('fence_over_budget', rtrim(repeat('```' || chr(10) || 'x' || chr(10) || '```' || chr(10), 121), chr(10)), false),
      ('fence_at_budget', rtrim(repeat('```' || chr(10) || 'x' || chr(10) || '```' || chr(10), 120), chr(10)), true),
      ('mixed_blocks_over_budget', repeat('## h' || chr(10), 120) || '```' || chr(10) || '```', false),
      ('color_nested', '{accent}{ok}b{/ok}{/accent}', false),
      ('color_unclosed', '{accent}a', false)
    ) as cases(name, body, expected)
  loop
    markdown_ok := public._content_markdown_ok(test_record.body);
    body_ok := public._content_markdown_body_ok(test_record.body, 1);
    if markdown_ok is distinct from test_record.expected or body_ok is distinct from test_record.expected then
      raise exception 'FAIL 010 %: expected %, markdown_ok %, body_ok %',
        test_record.name, test_record.expected, markdown_ok, body_ok;
    end if;
  end loop;
  if has_function_privilege('anon', 'public._content_markdown_ok(text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public._content_markdown_ok(text)', 'EXECUTE')
    or has_function_privilege('service_role', 'public._content_markdown_ok(text)', 'EXECUTE') then
    raise exception 'FAIL 010: internal function has an unexpected EXECUTE grant';
  end if;
end;
$test$;

select 'PASS 010: 7 cases through both DB functions and internal EXECUTE ACL' as result;
rollback;
