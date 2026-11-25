-- 电创导航 · 成员社区
-- 0007_admin_actions.sql
-- 依据：docs/contracts/member-community.md v1.1.2 §7.2、§7.10、§8.4、§15.4
--
-- 审计表 append-only：不建 RLS 策略、不授予任何客户端表/列权限（0011 统一 revoke），
-- 只允许 service role 写入；读取只经后续 admin-read 服务端函数（字段白名单 + 分页）。
-- 禁止写入：真实姓名、学号、联系方式、令牌、签名 URL、AK、完整文件内容；
-- reason 与 metadata 同样禁止（§7.10 / §15.4）。

create table public.admin_actions (
  id bigint generated always as identity primary key,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id uuid not null,
  reason text,
  request_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),

  constraint admin_actions_action_check
    check (action in (
      'account_approve',
      'account_reject',
      'account_disable',
      'account_enable',
      'account_delete',
      'password_reset_link',
      'post_hide',
      'post_restore',
      'post_feature',
      'post_unfeature',
      'post_delete',
      'comment_hide',
      'comment_restore',
      'comment_delete',
      'attachment_delete',
      'cleanup_run'
    )),
  constraint admin_actions_target_type_check
    check (target_type in ('profile', 'post', 'comment', 'attachment', 'system')),
  constraint admin_actions_reason_length
    check (reason is null or char_length(reason) <= 500),
  constraint admin_actions_request_id_length
    check (request_id is null or char_length(request_id) <= 64),
  constraint admin_actions_metadata_object
    check (jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 4096)
);

alter table public.admin_actions enable row level security;

-- 某目标的审计时间线
create index admin_actions_target
  on public.admin_actions (target_type, target_id, created_at desc);

-- 某管理员的操作时间线
create index admin_actions_actor
  on public.admin_actions (actor_user_id, created_at desc);

-- 按动作类型筛选
create index admin_actions_action
  on public.admin_actions (action, created_at desc);

comment on table public.admin_actions is '管理审计（append-only）；无 RLS 策略，客户端无任何权限，只经 admin-read 读取、service role 写入。';
comment on column public.admin_actions.metadata is '仅放非敏感上下文（如 from_status/to_status、被删附件数量）；禁止真名/学号/联系方式/令牌/签名 URL。';
comment on column public.admin_actions.reason is '管理动作原因；只写行为类别与必要上下文，禁止私密字段。';
