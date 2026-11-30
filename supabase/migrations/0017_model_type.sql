-- 电创导航 · 成员社区
-- 0017_model_type.sql
-- 依据：验收反馈「作品页新增模型分类」+ docs/contracts/maintenance.md §C（本轮 S62）
--
-- 目标：posts 新增 type = 'model'（3D 模型 / 打印件），并给 _content_details_valid 增 model 分支。
--   * posts_type_check：('board','driver','route','site','model')；
--   * model 允许键 = body / tags / cover_attachment_id / resource_urls；
--   * body：可选纯文本，0–4000 字（沿用 _content_text_ok：禁 < >，允许换行）；
--   * tags：沿用 _content_tags_ok；cover_attachment_id：沿用既有 UUID 校验；
--   * resource_urls：≤10 条、每条 https（沿用 _content_url_array_ok）。
--
-- 其余四个类型的分支逐字保留（0016 版本），函数权限不变（create or replace + 末尾 revoke/grant）。
--
-- 回滚（down）：drop constraint posts_type_check 后重建
--   check (type in ('board','driver','route','site'))；并重新执行 0016 的
--   public._content_details_valid 定义。回滚后：已写入的 model 行会违反类型约束（需先清理），
--   新提交 model 会被 VALIDATION_FAILED 拒绝。
--
-- 应用（dev）：supabase db query --remote=dlveuxllnuydzlpmzcqn --yes -f supabase/migrations/0017_model_type.sql
-- 仅 dev（dianchuang-community-dev）；不碰生产、不改 Edge _shared。

alter table public.posts drop constraint if exists posts_type_check;

alter table public.posts
  add constraint posts_type_check
  check (type in ('board', 'driver', 'route', 'site', 'model'));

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
  v_item jsonb;
begin
  if p_details is null or jsonb_typeof(p_details) <> 'object'
     or pg_column_size(p_details) > 8192 then
    return false;
  end if;

  if p_type = 'board' then
    v_allowed := array[
      'function_desc','main_chip','board_size','design_notes','repo_url',
      'tags','cover_attachment_id'
    ];
  elsif p_type = 'driver' then
    v_allowed := array[
      'platform','features','language','build_note','repo_url','tags',
      'cover_attachment_id'
    ];
  elsif p_type = 'route' then
    v_allowed := array[
      'body','difficulty','stages','weeks','prereq','resource_urls','tags',
      'cover_attachment_id'
    ];
  elsif p_type = 'model' then
    v_allowed := array[
      'body','tags','resource_urls','cover_attachment_id'
    ];
  elsif p_type = 'site' then
    v_allowed := array[
      'site_name','site_url','why','tags','cover_attachment_id'
    ];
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
    if not public._content_text_ok(p_details ->> 'platform', 1, 40) then
      return false;
    end if;
    if not public._content_string_array_ok(p_details -> 'features', 1, 10, 60) then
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
    -- 0016：正文可选（纯文本，≤4000 字，允许换行；沿用 _content_text_ok 不含 < > 的既有禁则）
    if p_details ? 'body' and jsonb_typeof(p_details -> 'body') <> 'null'
       and not public._content_text_ok(p_details ->> 'body', 0, 4000) then
      return false;
    end if;
    -- 0016：难度可选；存在时仍限三档
    if p_details ? 'difficulty' and jsonb_typeof(p_details -> 'difficulty') <> 'null' then
      v_text := p_details ->> 'difficulty';
      if v_text is null or v_text not in ('beginner','intermediate','advanced') then
        return false;
      end if;
    end if;
    -- 0016：阶段可选；存在时仍 2–20 条、每条 ≤80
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

  if p_type = 'model' then
    -- 正文可选纯文本（同 route 口径：允许换行，0–4000 字，禁 < >）
    if p_details ? 'body' and jsonb_typeof(p_details -> 'body') <> 'null'
       and not public._content_text_ok(p_details ->> 'body', 0, 4000) then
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