-- 电创导航 · 成员社区
-- 0010_rls_policies.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §8.1、§8.2、§8.4、§9
--
-- 本迁移逐条实现 §8.4 的策略清单；RLS 已在 0002–0008 建表时开启。
-- 重要边界：
--   * 不建任何管理员 RLS 策略：管理读只经后续 admin-read（service role + 字段白名单），
--     管理写只经 admin-review / admin-moderate 等 Edge Function；
--     profile_private 也不建管理员策略。
--   * posts 不建 DELETE 策略；attachments 与 profile_private 不建写策略；
--     comments 只建“本人删除”策略，不建 INSERT/UPDATE 策略。
--   * “未获批登录态无额外权限”：匿名可读公开内容；
--     持有效 JWT 但 pending/rejected/disabled/deleting 的账号不会因此获得额外公开读权限。

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

-- 公开资料：仅 approved 且昵称非空；匿名/获批成员可读。
create policy profiles_select_public
  on public.profiles
  for select
  to anon, authenticated
  using (
    status = 'approved'
    and nickname is not null
    and public.can_read_public_content()
  );

-- 本人读自己的申请状态/资料（含 pending/rejected/disabled/deleting）。
create policy profiles_select_self
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid());

-- 本人改允许的公开字段；可改列由 0011 列权限限制为 nickname/bio/direction/homepage_url。
-- 不能改 status / quota / avatar_attachment_id（列权限不授予）。
create policy profiles_update_self
  on public.profiles
  for update
  to authenticated
  using (id = auth.uid() and public.is_approved_member())
  with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- profile_private（只建本人读；管理员不建策略）
-- ---------------------------------------------------------------------------

create policy private_select_self
  on public.profile_private
  for select
  to authenticated
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- posts
-- ---------------------------------------------------------------------------

-- 已发布内容：匿名/获批成员可读，且作者必须仍为 approved（第二道防线）。
create policy posts_select_published
  on public.posts
  for select
  to anon, authenticated
  using (
    status = 'published'
    and public.can_read_public_content()
    and exists (
      select 1
      from public.profiles au
      where au.id = author_id
        and au.status = 'approved'
    )
  );

-- 本人内容（含草稿/隐藏）；停用后 is_approved_member() 为 false，本人也看不到草稿。
create policy posts_select_own
  on public.posts
  for select
  to authenticated
  using (author_id = auth.uid() and public.is_approved_member());

-- 建草稿：作者必须是本人、状态只能是 draft、本人必须已获批。
create policy posts_insert_draft
  on public.posts
  for insert
  to authenticated
  with check (
    author_id = auth.uid()
    and status = 'draft'
    and public.is_approved_member()
  );

-- 改草稿：只能改自己的 draft；with check 保证不能把 status 改成非 draft。
-- 另由 0011 列权限只授予 title/summary/details 的 UPDATE，客户端不能改 status。
create policy posts_update_draft
  on public.posts
  for update
  to authenticated
  using (
    author_id = auth.uid()
    and status = 'draft'
    and public.is_approved_member()
  )
  with check (
    author_id = auth.uid()
    and status = 'draft'
  );

-- ---------------------------------------------------------------------------
-- attachments
-- ---------------------------------------------------------------------------

-- 公开附件元数据：ready 且（已发布帖的 post_file，或 approved 成员的头像）。
-- 不返回 object_key（0011 不授权该列）。
create policy attachments_select_public
  on public.attachments
  for select
  to anon, authenticated
  using (
    status = 'ready'
    and public.can_read_public_content()
    and (
      (
        kind = 'post_file'
        and exists (
          select 1
          from public.posts p
          where p.id = post_id
            and p.status = 'published'
        )
      )
      or (
        kind = 'avatar'
        and exists (
          select 1
          from public.profiles pr
          where pr.id = owner_id
            and pr.status = 'approved'
        )
      )
    )
  );

-- 本人全部附件（含草稿附件）；停用后不可见。
create policy attachments_select_own
  on public.attachments
  for select
  to authenticated
  using (owner_id = auth.uid() and public.is_approved_member());

-- 不建 INSERT/UPDATE/DELETE 策略：上传、核验、结算、删除全部经 Edge Function。
-- 客户端也不能直接删 posts（无 DELETE 策略 + 0011 不授权 DELETE）。

-- ---------------------------------------------------------------------------
-- comments
-- ---------------------------------------------------------------------------

-- 已发布评论：帖子仍 published，且评论作者仍 approved（停用后自动不可见）。
create policy comments_select_published
  on public.comments
  for select
  to anon, authenticated
  using (
    status = 'published'
    and public.can_read_public_content()
    and exists (
      select 1
      from public.posts p
      where p.id = post_id
        and p.status = 'published'
    )
    and exists (
      select 1
      from public.profiles au
      where au.id = author_id
        and au.status = 'approved'
    )
  );

-- 本人评论（含 hidden）；停用后本人也不可读。
create policy comments_select_own
  on public.comments
  for select
  to authenticated
  using (author_id = auth.uid() and public.is_approved_member());

-- 删自己的评论：需要仍已获批；停用后只能由管理员经 admin-moderate 删除。
create policy comments_delete_own
  on public.comments
  for delete
  to authenticated
  using (author_id = auth.uid() and public.is_approved_member());

-- ---------------------------------------------------------------------------
-- admin_actions / rate_counters
-- ---------------------------------------------------------------------------

-- 两表已开启 RLS，且故意不建任何策略：默认拒绝；只有 service role（bypassrls）可访问。
-- 管理读统一经 admin-read；限流只经 consume_rate_limit（service_role）。
