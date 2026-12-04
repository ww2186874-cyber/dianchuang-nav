-- 电创导航 · 成员社区
-- 0035_governance_comments.sql
-- 依据：docs/contracts/member-community.md §7.8、§7.10、§9.2、§10、§12.2/§12.2.1/§12.5；
--       maintenance G.2 T25（看板「已隐藏」只计帖子）、T42（owner 被隐藏评论缺入口）；S141。
--
-- 变更（仅新增/替换 RPC 与索引，不改表）：
--   1. admin_dashboard_counts 增 hidden_comments（与既有 hidden 帖子计数并列，旧字段语义不变）。
--   2. 新增 comments_list_mine：本人评论列表（含 hidden），带所属帖 id/标题/状态与本人申诉状态；
--      security invoker + RLS comments_select_own；键集 (created_at, id) + limit ≤100，与 posts_list_mine 口径一致。
--   3. 新增索引：comments_author_keyset_idx、comments_hidden_keyset_idx（服务端列表/看板计数）。
--   4. 0028 的 appeal_create 已支持 comment 目标（owner + 仅 hidden + 每目标唯一），本迁移不改其实现；
--      T42 的后端缺口仅是「我的评论」列表能力。
--
-- 回滚（down）：
--   drop function if exists public.comments_list_mine(text, timestamptz, uuid, int);
--   drop index if exists public.comments_hidden_keyset_idx;
--   drop index if exists public.comments_author_keyset_idx;
--   -- admin_dashboard_counts 回滚为 0028 版本（去掉 hidden_comments 字段；旧字段语义不变）：
--   create or replace function public.admin_dashboard_counts(p_actor_id uuid) returns jsonb ...（见 0028_reports_appeals.sql §10）
--   注意：回滚前确认前端不再读 hidden_comments；索引可安全重放。
--
-- 应用（dev）：supabase db query --remote=wkmhpfcsgixhxoabhwns --yes -f supabase/migrations/0035_governance_comments.sql
-- 行为断言：supabase/tests/013_governance_comments_checks.sql

begin;

-- ---------------------------------------------------------------------------
-- 1. 列表/看板索引
-- ---------------------------------------------------------------------------
create index if not exists comments_author_keyset_idx
  on public.comments (author_id, created_at desc, id desc);

create index if not exists comments_hidden_keyset_idx
  on public.comments (updated_at desc, id asc)
  where status = 'hidden';

-- ---------------------------------------------------------------------------
-- 2. 看板计数：hidden 帖子 + hidden_comments 评论（旧字段不变）
-- ---------------------------------------------------------------------------
create or replace function public.admin_dashboard_counts(p_actor_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_pending integer;
  v_hidden integer;
  v_hidden_comments integer;
  v_featured integer;
  v_total integer;
  v_reports_pending integer;
  v_appeals_pending integer;
begin
  perform public._content_require_admin(p_actor_id);

  select count(*) into v_pending
  from public.profiles
  where status = 'pending';

  select count(*) into v_hidden
  from public.posts
  where status = 'hidden';

  select count(*) into v_hidden_comments
  from public.comments
  where status = 'hidden';

  select count(*) into v_featured
  from public.posts
  where status = 'published' and is_featured;

  select count(*) into v_total
  from public.posts
  where status in ('published', 'hidden');

  select count(*) into v_reports_pending
  from public.reports
  where status = 'pending';

  select count(*) into v_appeals_pending
  from public.appeals
  where status = 'pending';

  return jsonb_build_object(
    'pending', v_pending,
    'hidden', v_hidden,
    'hidden_comments', v_hidden_comments,
    'featured', v_featured,
    'total', v_total,
    'reports_pending', v_reports_pending,
    'appeals_pending', v_appeals_pending
  );
end;
$$;

revoke all on function public.admin_dashboard_counts(uuid) from public;
revoke all on function public.admin_dashboard_counts(uuid) from anon, authenticated;
grant execute on function public.admin_dashboard_counts(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 3. 我的评论：本人（含 hidden）+ 所属帖标题/状态 + 本人申诉状态
--    安全：security invoker；RLS comments_select_own / appeals_select_own 生效；
--    帖子标题受 posts RLS 约束（若帖子对调用者不可见，post_title/post_status 为 null）。
--    不返回 updated_at：0011 对 authenticated 的 comments 列授权未含该列，避免扩大列权限。
-- ---------------------------------------------------------------------------
drop function if exists public.comments_list_mine(text, timestamptz, uuid, int);

create or replace function public.comments_list_mine(
  p_status text default null,
  p_cursor_created timestamptz default null,
  p_cursor_id uuid default null,
  p_limit int default 20
)
returns table (
  id uuid,
  post_id uuid,
  post_title text,
  post_status text,
  body text,
  status text,
  created_at timestamptz,
  appeal_status text
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  select c.id,
         c.post_id,
         p.title as post_title,
         p.status as post_status,
         c.body,
         c.status,
         c.created_at,
         (
           select a.status
           from public.appeals a
           where a.target_type = 'comment'
             and a.target_id = c.id
             and a.appellant_id = auth.uid()
           limit 1
         ) as appeal_status
    from public.comments c
    left join public.posts p on p.id = c.post_id
   where c.author_id = auth.uid()
     and (
       p_status is null
       or (p_status in ('published', 'hidden') and c.status = p_status)
     )
     and (
       p_cursor_created is null
       or (c.created_at, c.id) < (
         p_cursor_created,
         coalesce(p_cursor_id, '00000000-0000-0000-0000-000000000000'::uuid)
       )
     )
   order by c.created_at desc, c.id desc
   limit greatest(1, least(coalesce(p_limit, 20), 100));
$$;

revoke all on function public.comments_list_mine(text, timestamptz, uuid, int) from public;
revoke all on function public.comments_list_mine(text, timestamptz, uuid, int) from anon;
grant execute on function public.comments_list_mine(text, timestamptz, uuid, int) to authenticated, service_role;

comment on function public.comments_list_mine(text, timestamptz, uuid, int)
is '本人评论列表（含 hidden；RLS comments_select_own；键集 created_at+id；limit ≤100）；带帖子标题/状态与本人申诉状态。';
comment on function public.admin_dashboard_counts(uuid)
is '管理台计数：pending/hidden/hidden_comments/featured/total/reports_pending/appeals_pending；service_role only。';

notify pgrst, 'reload schema';

commit;