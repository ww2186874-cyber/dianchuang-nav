-- 电创导航 · 成员社区
-- 0022_tool_publish_guard.sql
-- 依据：S69「工具帖必须含且仅含 1 个 ready 的 HTML 附件」——DB 层兜底，任何客户端路径绕不过。
--
-- 规则：
--   * posts 在 status='published' 且 type='tool' 时（INSERT / UPDATE），
--     必须恰有 1 个 kind='post_file'、status='ready'、mime_type='text/html' 的附件；
--   * 草稿（draft）不检查；
--   * 额外：附件行被删除/改成非 html 时，若所属帖是已发布 tool 帖，同样拒绝（防移除唯一 html）。
--
-- 错误码：TOOL_HTML_REQUIRED（Edge / 前端映射为「工具帖需要 1 个 HTML 文件」）。
-- 回滚（down）：drop trigger tool_post_requires_html on public.posts;
--               drop trigger tool_attachment_guard on public.attachments;
--               drop function public._tool_post_requires_html(); drop function public._tool_attachment_guard();

create or replace function public._tool_post_requires_html()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ready_html integer;
begin
  if new.type = 'tool' and new.status = 'published' then
    select count(*) into v_ready_html
    from public.attachments a
    where a.post_id = new.id
      and a.kind = 'post_file'
      and a.status = 'ready'
      and a.mime_type = 'text/html';

    if v_ready_html <> 1 then
      raise exception 'TOOL_HTML_REQUIRED';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists tool_post_requires_html on public.posts;

create trigger tool_post_requires_html
  before insert or update of status, type on public.posts
  for each row execute function public._tool_post_requires_html();

-- 附件侧：已发布工具帖的 html 附件必须保持恰好 1 个 ready
create or replace function public._tool_attachment_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_post record;
  v_ready_html integer;
begin
  select po.id, po.type, po.status
    into v_post
  from public.posts po
  where po.id = coalesce(old.post_id, new.post_id);

  if found and v_post.type = 'tool' and v_post.status = 'published' then
    select count(*) into v_ready_html
    from public.attachments a
    where a.post_id = v_post.id
      and a.kind = 'post_file'
      and a.status = 'ready'
      and a.mime_type = 'text/html';

    if v_ready_html <> 1 then
      raise exception 'TOOL_HTML_REQUIRED';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists tool_attachment_guard on public.attachments;

create trigger tool_attachment_guard
  after delete or update of status, mime_type, post_id on public.attachments
  for each row execute function public._tool_attachment_guard();

revoke all on function public._tool_post_requires_html() from public;
revoke all on function public._tool_attachment_guard() from public;