-- S114 · nina · Align the Markdown block budget and color pairs with rich-detail §2.
-- Down: in a transaction, restore only public._content_markdown_ok(text) from
-- 0031_rich_detail_backend.sql at 859dd46 and reapply the explicit revokes below.
-- Leave the 0031 table CHECK and its other functions in place.
begin;

create or replace function public._content_markdown_ok(p_body text)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_lines text[];
  v_line text;
  v_rest text;
  v_in_fence boolean := false;
  v_lang text;
  v_links integer := 0;
  v_images integer := 0;
  v_blocks integer := 0;
  v_open_token text;
  v_m text[];
  v_token text;
  v_slash text;
begin
  if p_body is null then
    return true;
  end if;
  if char_length(p_body) > 8000 then
    return false;
  end if;
  -- 原始 HTML 一律禁止（与 _content_text_ok 同口径）；`>` 只允许出现在引用行首（`> `）
  if position('<' in p_body) > 0 then
    return false;
  end if;

  v_lines := string_to_array(p_body, E'\n');
  if coalesce(array_length(v_lines, 1), 0) > 400 then
    return false;
  end if;

  foreach v_line in array v_lines loop
    if v_in_fence then
      if v_line ~ '^```[ \t]*$' then
        v_in_fence := false;
      end if;
      continue;
    end if;

    -- Count the opening line of each fence with the other structural blocks.
    if v_line ~ '^(#{2,4} |[-*] |[0-9]{1,3}\. |[ \t]*> |```[a-z]*[ \t]*$)' then
      v_blocks := v_blocks + 1;
      if v_blocks > 120 then
        return false;
      end if;
    end if;

    if v_line ~ '^```[a-z]*[ \t]*$' then
      v_lang := substring(v_line from '^```([a-z]*)');
      if v_lang <> '' and v_lang not in ('c','cpp','py','js','bash','text','ini') then
        return false;
      end if;
      v_in_fence := true;
      continue;
    end if;

    if position('>' in v_line) > 0 and v_line !~ '^[ \t]*> ' then
      return false;
    end if;

    -- 插图：![alt ≤100](attachment:<uuid>)
    for v_m in select regexp_matches(
                 v_line,
                 '!\[[^\]\n]{0,100}\]\(attachment:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\)',
                 'g')
    loop
      v_images := v_images + 1;
    end loop;
    if v_images > 9 then
      return false;
    end if;

    -- 去掉插图后扫链接：只允许 https://，且不得残留任何 ](
    v_rest := regexp_replace(
      v_line,
      '!\[[^\]\n]{0,100}\]\(attachment:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\)',
      '', 'g');
    for v_m in select regexp_matches(v_rest, '\[[^\]\n]{0,120}\]\(([^)\n]*)\)', 'g')
    loop
      if v_m[1] !~ '^https://[^[:space:]<>"()]+$' then
        return false;
      end if;
      v_links := v_links + 1;
    end loop;
    if v_links > 10 then
      return false;
    end if;
    v_rest := regexp_replace(v_rest, '\[[^\]\n]{0,120}\]\([^)\n]*\)', '', 'g');
    if position('](' in v_rest) > 0 then
      return false;
    end if;

    -- 颜色：{token}…{/token}，白名单 + 单行配对 + 不嵌套
    for v_m in select regexp_matches(v_line, '\{(/?)([a-z][a-z0-9-]*)\}', 'g')
    loop
      v_slash := v_m[1];
      v_token := v_m[2];
      if v_token not in ('accent','muted','warn','ok','code') then
        return false;
      end if;
      if v_slash = '' then
        if v_open_token is not null then
          return false;
        end if;
        v_open_token := v_token;
      else
        if v_open_token is distinct from v_token then
          return false;
        end if;
        v_open_token := null;
      end if;
    end loop;
    if v_open_token is not null then
      return false;
    end if;
  end loop;

  if v_in_fence then
    return false;
  end if;
  return true;
end;
$$;

revoke all on function public._content_markdown_ok(text) from public;
revoke all on function public._content_markdown_ok(text) from anon, authenticated, service_role;

commit;
