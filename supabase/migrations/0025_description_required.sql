-- 0025_description_required.sql
-- 依据：S81「摘要并入描述 + 全类型描述统一 + 驱动减必填」。
--
-- 变更：_content_details_valid 对五个成员作品类型要求「描述」键非空
--   board: function_desc（1–300）
--   driver: features（1–10 条，每条 ≤60）
--   model / tool / other: body（1–4000）
-- 同时：driver 的 platform 由必填放开为选填（给了就 1–40 字），repo_url 保持选填 https。
-- route / site 不变。
--
-- 回滚（down）：重放 0024 的 _content_details_valid。
-- 应用（dev，prod==dev）：supabase db query --remote=dlveuxllnuydzlpmzcqn --yes -f supabase/migrations/0025_description_required.sql

create or replace function public._content_details_valid(
  p_type text,
  p_details jsonb
)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  v_allowed text[];
  v_key text;
  v_text text;
begin
  if p_details is null or jsonb_typeof(p_details) <> 'object'
     or pg_column_size(p_details) > 8192 then
    return false;
  end if;

  if p_type = 'board' then
    v_allowed := array['function_desc','main_chip','board_size','design_notes','repo_url','tags','cover_attachment_id','image_ids'];
  elsif p_type = 'driver' then
    v_allowed := array['platform','features','language','build_note','repo_url','tags','cover_attachment_id','image_ids'];
  elsif p_type = 'model' or p_type = 'other' or p_type = 'tool' then
    v_allowed := array['body','tags','resource_urls','cover_attachment_id','image_ids'];
  elsif p_type = 'route' then
    v_allowed := array['body','difficulty','stages','weeks','prereq','resource_urls','tags','cover_attachment_id'];
  elsif p_type = 'site' then
    v_allowed := array['site_name','site_url','why','tags','cover_attachment_id'];
  else
    return false;
  end if;

  for v_key in select key from jsonb_object_keys(p_details) as t(key)
  loop
    if not (v_key = any(v_allowed)) then
      return false;
    end if;
  end loop;

  if p_details ? 'cover_attachment_id'
     and jsonb_typeof(p_details -> 'cover_attachment_id') <> 'null' then
    if jsonb_typeof(p_details -> 'cover_attachment_id') <> 'string'
       or not public._content_uuid_text_ok(p_details ->> 'cover_attachment_id') then
      return false;
    end if;
  end if;

  if p_details ? 'tags' and not public._content_tags_ok(p_details -> 'tags') then
    return false;
  end if;

  if p_details ? 'image_ids' and jsonb_typeof(p_details -> 'image_ids') <> 'null' then
    if not public._content_uuid_array_ok(p_details -> 'image_ids', 9) then
      return false;
    end if;
  end if;

  if p_type = 'board' then
    if not public._content_text_ok(p_details ->> 'function_desc', 1, 300) then
      return false;
    end if;
    if p_details ? 'main_chip' and jsonb_typeof(p_details -> 'main_chip') <> 'null'
       and not public._content_text_ok(p_details ->> 'main_chip', 0, 40) then
      return false;
    end if;
    if p_details ? 'board_size' and jsonb_typeof(p_details -> 'board_size') <> 'null'
       and not public._content_text_ok(p_details ->> 'board_size', 0, 40) then
      return false;
    end if;
    if p_details ? 'design_notes' and jsonb_typeof(p_details -> 'design_notes') <> 'null'
       and not public._content_text_ok(p_details ->> 'design_notes', 0, 300) then
      return false;
    end if;
    if p_details ? 'repo_url' and jsonb_typeof(p_details -> 'repo_url') <> 'null'
       and not public._content_https_ok(p_details ->> 'repo_url') then
      return false;
    end if;
    return true;
  end if;

  if p_type = 'driver' then
    -- 描述（features）必填；平台 / 芯片改为选填
    if not public._content_string_array_ok(p_details -> 'features', 1, 10, 60) then
      return false;
    end if;
    if p_details ? 'platform' and jsonb_typeof(p_details -> 'platform') <> 'null'
       and not public._content_text_ok(p_details ->> 'platform', 1, 40) then
      return false;
    end if;
    if p_details ? 'language' and jsonb_typeof(p_details -> 'language') <> 'null'
       and not public._content_text_ok(p_details ->> 'language', 0, 20) then
      return false;
    end if;
    if p_details ? 'build_note' and jsonb_typeof(p_details -> 'build_note') <> 'null'
       and not public._content_text_ok(p_details ->> 'build_note', 0, 300) then
      return false;
    end if;
    if p_details ? 'repo_url' and jsonb_typeof(p_details -> 'repo_url') <> 'null'
       and not public._content_https_ok(p_details ->> 'repo_url') then
      return false;
    end if;
    return true;
  end if;

  if p_type = 'route' then
    if p_details ? 'body' and jsonb_typeof(p_details -> 'body') <> 'null'
       and not public._content_text_ok(p_details ->> 'body', 0, 4000) then
      return false;
    end if;
    if p_details ? 'difficulty' and jsonb_typeof(p_details -> 'difficulty') <> 'null' then
      v_text := p_details ->> 'difficulty';
      if v_text is null or v_text not in ('beginner','intermediate','advanced') then
        return false;
      end if;
    end if;
    if p_details ? 'stages' and jsonb_typeof(p_details -> 'stages') <> 'null' then
      if not public._content_string_array_ok(p_details -> 'stages', 2, 20, 80) then
        return false;
      end if;
    end if;
    if p_details ? 'weeks' and jsonb_typeof(p_details -> 'weeks') <> 'null' then
      if jsonb_typeof(p_details -> 'weeks') <> 'number' then
        return false;
      end if;
      v_text := p_details ->> 'weeks';
      if v_text !~ '^[0-9]+$' or v_text::integer < 1 or v_text::integer > 52 then
        return false;
      end if;
    end if;
    if p_details ? 'prereq' and jsonb_typeof(p_details -> 'prereq') <> 'null'
       and not public._content_text_ok(p_details ->> 'prereq', 0, 200) then
      return false;
    end if;
    if p_details ? 'resource_urls'
       and not public._content_url_array_ok(p_details -> 'resource_urls', 10) then
      return false;
    end if;
    return true;
  end if;

  -- model / other / tool：描述（body）必填
  if p_type = 'model' or p_type = 'other' or p_type = 'tool' then
    if not public._content_text_ok(p_details ->> 'body', 1, 4000) then
      return false;
    end if;
    if p_details ? 'resource_urls'
       and not public._content_url_array_ok(p_details -> 'resource_urls', 10) then
      return false;
    end if;
    return true;
  end if;

  -- site
  if not public._content_text_ok(p_details ->> 'site_name', 1, 60) then
    return false;
  end if;
  if not public._content_https_ok(p_details ->> 'site_url') then
    return false;
  end if;
  if not public._content_text_ok(p_details ->> 'why', 1, 300) then
    return false;
  end if;
  return true;
end;
$$;

revoke all on function public._content_details_valid(text, jsonb) from public;
revoke all on function public._content_details_valid(text, jsonb) from anon, authenticated, service_role;
-- 驱动「必须有源码来源」的前置放开：S81 起驱动只要求标题 + 描述，
-- repo_url 与附件均为选填，故该检查恒为通过（保留函数名以免 post_mutation 需改）。
create or replace function public._content_driver_source_ok(
  p_post_id uuid,
  p_owner_id uuid,
  p_type text,
  p_details jsonb
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  return true;
end;
$$;

revoke all on function public._content_driver_source_ok(uuid, uuid, text, jsonb) from public;
