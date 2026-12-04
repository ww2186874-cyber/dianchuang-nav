// 电创导航 · 成员社区 Edge Functions
// admin-read：管理员只读数据，字段白名单 + 分页 ≤200 + no-store/Vary。
// 依据：docs/contracts/member-community.md §7.9、§12.2 #11、§12.2.1、S83 管理台。
//
// 只返回契约白名单字段；application_detail 含真名/学号/备注/联系方式；
// account_history 只额外返回 apply_note 摘要（列表用，真名/学号仍只在详情）；
// 其他 action 不返回私密字段，任何 action 都不返回 attachments.object_key。
// S83 新增：dashboard_counts（RPC 精确计数）、account_history（搜索/筛选/分页）、
// admin_content（内容搜索/类型/状态/排序/分页 + 作者昵称 + 封面 id）。
// S100 新增：reports / appeals（举报、申诉列表：状态筛选 + 分页 + 举报人/申诉人昵称
// + 目标摘要；不返回私密字段），dashboard_counts 增 reports_pending / appeals_pending。
// S141 新增：hidden_comments（隐藏评论列表：帖子标题/状态 + 作者昵称 + 分页），
// dashboard_counts 增 hidden_comments；不返回 email/私密字段。
// S145 新增：audit_log（metadata 按 action 白名单脱敏）、storage_stats（quota/附件聚合）、
// attachments（白名单附件列表，不含 object_key；删除复用 admin-moderate attachment delete）。

import {
  enforceAllowedOrigin,
  getRequestId,
  handlePreflight,
  jsonError,
  jsonSuccess,
  parseJsonObject,
  requirePost,
} from "../_shared/http.ts";
import { requireAdmin } from "../_shared/auth.ts";
import { dbRpc, dbSelect, dbSelectOne } from "../_shared/db.ts";
import { enforceUserRateLimit } from "../_shared/ratelimit.ts";
import {
  ADMIN_CONTENT_TYPES,
  validateAdminReadInput,
  type AdminReadInput,
} from "../_shared/validate.ts";
import { AppError } from "../_shared/errors.ts";

const QUOTA_LIMIT = 524_288_000;

interface ProfileRow {
  id: string;
  nickname: string | null;
  status: string;
  created_at: string;
  approved_at: string | null;
}

interface PrivateRow {
  real_name: string | null;
  student_id: string | null;
  apply_note: string | null;
  contact: string | null;
}

interface QuotaRow {
  id: string;
  nickname: string | null;
  status: string;
  quota_bytes_used: number;
  quota_reserved_bytes: number;
}

interface AttachmentRow {
  id: string;
  post_id: string | null;
  kind: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  status: string;
}

interface AuditLogRow {
  id: number;
  actor_user_id: string | null;
  actor_nickname: string | null;
  action: string;
  target_type: string;
  target_id: string;
  reason: string | null;
  request_id: string | null;
  created_at: string;
  metadata: Record<string, unknown>;
}

interface AdminAttachmentRow {
  id: string;
  post_id: string | null;
  owner_id: string;
  kind: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  status: string;
  verified: boolean;
  verification_method: string | null;
  created_at: string;
}

export async function handleAdminRead(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const admin = await requireAdmin(req);
    const input = validateAdminReadInput(await parseJsonObject(req));
    await enforceUserRateLimit("admin-read", admin.user.id, 120, 3_600);

    switch (input.action) {
      case "pending_applications":
        return jsonSuccess(await pendingApplications(input), requestId, req);
      case "application_detail":
        return jsonSuccess(await applicationDetail(input), requestId, req);
      case "audit":
        return jsonSuccess(await auditRows(input), requestId, req);
      case "member_quota":
        return jsonSuccess(await memberQuota(input), requestId, req);
      case "hidden_content":
        return jsonSuccess(await hiddenContent(input), requestId, req);
      case "hidden_comments":
        return jsonSuccess(await hiddenComments(input), requestId, req);
      case "dashboard_counts":
        return jsonSuccess(await dashboardCounts(admin.user.id), requestId, req);
      case "account_history":
        return jsonSuccess(await accountHistory(input), requestId, req);
      case "admin_content":
        return jsonSuccess(await adminContent(input), requestId, req);
      case "reports":
        return jsonSuccess(await adminReports(input), requestId, req);
      case "appeals":
        return jsonSuccess(await adminAppeals(input), requestId, req);
      case "audit_log":
        return jsonSuccess(await auditLog(admin.user.id, input), requestId, req);
      case "storage_stats":
        return jsonSuccess(await storageStats(admin.user.id), requestId, req);
      case "attachments":
        return jsonSuccess(await adminAttachments(input), requestId, req);
      default:
        throw new AppError("VALIDATION_FAILED");
    }
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

async function pendingApplications(input: AdminReadInput) {
  const rows = await dbSelect<{
    id: string;
    nickname: string | null;
    status: string;
    created_at: string;
  }>("profiles", {
    select: "id,nickname,status,created_at",
    filters: { status: "eq.pending" },
    order: "created_at.asc",
    limit: input.limit,
    offset: input.offset,
  });

  return rows.map((row) => ({
    user_id: row.id,
    nickname: row.nickname,
    status: row.status,
    created_at: row.created_at,
  }));
}

async function applicationDetail(input: AdminReadInput) {
  if (!input.targetUserId) throw new AppError("VALIDATION_FAILED");

  const profile = await dbSelectOne<ProfileRow>("profiles", {
    select: "id,nickname,status,created_at,approved_at",
    filters: { id: `eq.${input.targetUserId}` },
  });
  if (!profile) throw new AppError("NOT_FOUND");

  const privateRow = await dbSelectOne<PrivateRow>("profile_private", {
    select: "real_name,student_id,apply_note,contact",
    filters: { user_id: `eq.${input.targetUserId}` },
  });

  return {
    user_id: profile.id,
    nickname: profile.nickname,
    status: profile.status,
    created_at: profile.created_at,
    approved_at: profile.approved_at,
    real_name: privateRow?.real_name ?? null,
    student_id: privateRow?.student_id ?? null,
    apply_note: privateRow?.apply_note ?? null,
    contact: privateRow?.contact ?? null,
  };
}

async function auditRows(input: AdminReadInput) {
  return await dbSelect<{
    id: number;
    actor_user_id: string | null;
    action: string;
    target_type: string;
    target_id: string;
    reason: string | null;
    request_id: string | null;
    created_at: string;
    metadata: Record<string, unknown>;
  }>("admin_actions", {
    select:
      "id,actor_user_id,action,target_type,target_id,reason,request_id,created_at,metadata",
    order: "created_at.desc",
    limit: input.limit,
    offset: input.offset,
  });
}

async function memberQuota(input: AdminReadInput) {
  if (input.targetUserId) {
    const row = await dbSelectOne<QuotaRow>("profiles", {
      select: "id,nickname,status,quota_bytes_used,quota_reserved_bytes",
      filters: { id: `eq.${input.targetUserId}` },
    });
    if (!row) throw new AppError("NOT_FOUND");
    return [mapQuota(row)];
  }

  const rows = await dbSelect<QuotaRow>("profiles", {
    select: "id,nickname,status,quota_bytes_used,quota_reserved_bytes",
    order: "id.asc",
    limit: input.limit,
    offset: input.offset,
  });
  return rows.map(mapQuota);
}

function mapQuota(row: QuotaRow) {
  return {
    user_id: row.id,
    nickname: row.nickname,
    status: row.status,
    quota_bytes_used: row.quota_bytes_used,
    quota_reserved_bytes: row.quota_reserved_bytes,
    quota_limit: QUOTA_LIMIT,
  };
}

async function hiddenComments(input: AdminReadInput) {
  const rows = await dbSelect<{
    id: string;
    post_id: string;
    author_id: string;
    body: string;
    status: string;
    created_at: string;
    updated_at: string;
  }>("comments", {
    select: "id,post_id,author_id,body,status,created_at,updated_at",
    filters: { status: "eq.hidden" },
    order: "updated_at.desc,id.asc",
    limit: input.limit + 1,
    offset: input.offset,
  });

  const hasMore = rows.length > input.limit;
  const page = rows.slice(0, input.limit);
  const postIds = [...new Set(page.map((row) => row.post_id))];
  const authorIds = [...new Set(page.map((row) => row.author_id))];

  const posts = postIds.length === 0 ? [] : await dbSelect<{
    id: string;
    title: string;
    status: string;
  }>("posts", {
    select: "id,title,status",
    filters: { id: `in.(${postIds.join(",")})` },
    limit: postIds.length,
    offset: 0,
  });
  const authors = authorIds.length === 0 ? [] : await dbSelect<{
    id: string;
    nickname: string | null;
  }>("profiles", {
    select: "id,nickname",
    filters: { id: `in.(${authorIds.join(",")})` },
    limit: authorIds.length,
    offset: 0,
  });
  const postMap = new Map(posts.map((row) => [row.id, row]));
  const authorMap = new Map(authors.map((row) => [row.id, row.nickname]));

  return {
    comments: page.map((row) => ({
      id: row.id,
      post_id: row.post_id,
      post_title: postMap.get(row.post_id)?.title ?? null,
      post_status: postMap.get(row.post_id)?.status ?? null,
      author_id: row.author_id,
      author_nickname: authorMap.get(row.author_id) ?? null,
      body: row.body,
      status: row.status,
      created_at: row.created_at,
      updated_at: row.updated_at,
    })),
    has_more: hasMore,
  };
}

async function hiddenContent(input: AdminReadInput) {
  // 三个集合共用一个 limit 预算，避免一次返回 >200 条；每类至少 1 条。
  const perTypeLimit = Math.max(1, Math.floor(input.limit / 3));

  const posts = await dbSelect<{
    id: string;
    type: string;
    title: string;
    status: string;
    author_id: string;
    is_featured: boolean;
    updated_at: string;
  }>("posts", {
    select: "id,type,title,status,author_id,is_featured,updated_at",
    filters: { status: "eq.hidden" },
    order: "updated_at.desc",
    limit: perTypeLimit,
    offset: input.offset,
  });

  const comments = await dbSelect<{
    id: string;
    post_id: string;
    author_id: string;
    body: string;
    status: string;
    created_at: string;
  }>("comments", {
    select: "id,post_id,author_id,body,status,created_at",
    filters: { status: "eq.hidden" },
    order: "created_at.desc",
    limit: perTypeLimit,
    offset: input.offset,
  });

  // 非公开/待处理的附件；不返回 object_key。
  const nonReadyAttachments = await dbSelect<AttachmentRow>("attachments", {
    select: "id,post_id,kind,file_name,mime_type,size_bytes,status",
    filters: {
      status: "in.(reserved,uploading,verifying,deleting,failed)",
    },
    order: "id.asc",
    limit: perTypeLimit,
    offset: input.offset,
  });

  // 隐藏帖子下的 ready 附件也应让管理员看到，便于处置。
  const hiddenPostIds = posts.map((post) => post.id);
  const hiddenPostAttachments = hiddenPostIds.length === 0
    ? []
    : await dbSelect<AttachmentRow>("attachments", {
      select: "id,post_id,kind,file_name,mime_type,size_bytes,status",
      filters: { post_id: `in.(${hiddenPostIds.join(",")})` },
      order: "id.asc",
      limit: perTypeLimit,
      offset: input.offset,
    });

  const merged = new Map<string, AttachmentRow>();
  for (const row of [...nonReadyAttachments, ...hiddenPostAttachments]) {
    merged.set(row.id, row);
  }
  const attachments = [...merged.values()].slice(0, perTypeLimit);

  return { posts, comments, attachments };
}

async function dashboardCounts(actorId: string) {
  const raw = await dbRpc<Record<string, unknown>>("admin_dashboard_counts", {
    p_actor_id: actorId,
  });
  const source = (raw && typeof raw === "object") ? raw : {};
  return {
    pending: toCount(source.pending),
    hidden: toCount(source.hidden),
    featured: toCount(source.featured),
    total: toCount(source.total),
    reports_pending: toCount(source.reports_pending),
    appeals_pending: toCount(source.appeals_pending),
    hidden_comments: toCount(source.hidden_comments),
  };
}

async function auditLog(actorId: string, input: AdminReadInput) {
  const rpcLimit = Math.min(input.limit + 1, 200);
  const rows = await dbRpc<AuditLogRow[]>("admin_audit_log", {
    p_actor_id: actorId,
    p_action: input.auditAction ?? null,
    p_limit: rpcLimit,
    p_offset: input.offset,
  });
  if (!Array.isArray(rows)) throw new AppError("UPSTREAM_ERROR");
  const hasMore = rows.length > input.limit;
  return {
    rows: rows.slice(0, input.limit).map((row) => ({
      id: row.id,
      actor_user_id: row.actor_user_id,
      actor_nickname: row.actor_nickname,
      action: row.action,
      target_type: row.target_type,
      target_id: row.target_id,
      reason: row.reason,
      request_id: row.request_id,
      created_at: row.created_at,
      metadata: row.metadata ?? {},
    })),
    has_more: hasMore,
  };
}

async function storageStats(actorId: string) {
  const raw = await dbRpc<Record<string, unknown>>("admin_storage_stats", {
    p_actor_id: actorId,
  });
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new AppError("UPSTREAM_ERROR");
  }
  return raw;
}

async function adminAttachments(input: AdminReadInput) {
  const filters: Record<string, string> = {};
  if (input.attachmentStatus && input.attachmentStatus !== "all") {
    filters.status = `eq.${input.attachmentStatus}`;
  }
  if (input.kind) filters.kind = `eq.${input.kind}`;
  if (input.authorId) filters.owner_id = `eq.${input.authorId}`;

  const rows = await dbSelect<AdminAttachmentRow>("attachments", {
    select:
      "id,post_id,owner_id,kind,file_name,mime_type,size_bytes,status,verified,verification_method,created_at",
    filters,
    order: "created_at.desc,id.asc",
    limit: Math.min(input.limit + 1, 200),
    offset: input.offset,
  });
  const hasMore = rows.length > input.limit;
  return {
    attachments: rows.slice(0, input.limit).map((row) => ({
      id: row.id,
      post_id: row.post_id,
      author_id: row.owner_id,
      kind: row.kind,
      file_name: row.file_name,
      mime_type: row.mime_type,
      size_bytes: row.size_bytes,
      status: row.status,
      verified: row.verified,
      verification_method: row.verification_method,
      created_at: row.created_at,
    })),
    has_more: hasMore,
  };
}

function toCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : 0;
}

/* 管理台搜索词：去掉会破坏 PostgREST or= 解析的字符，限制长度。 */
function sanitizeSearch(value: string | undefined): string {
  if (!value) return "";
  return value
    .replace(/[%(),"\\*]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
}

interface AccountRow {
  id: string;
  nickname: string | null;
  status: string;
  created_at: string;
  approved_at: string | null;
}

interface PrivateNoteRow {
  user_id: string;
  apply_note: string | null;
}

async function accountHistory(input: AdminReadInput) {
  const status = input.status === "all" ? "all" : (input.status || "pending");
  const q = sanitizeSearch(input.q);

  let matchedIds: string[] = [];
  if (q) {
    const matched = await dbSelect<{ user_id: string }>("profile_private", {
      select: "user_id",
      filters: {
        or: `(real_name.ilike.*${q}*,student_id.ilike.*${q}*)`,
      },
      limit: 200,
      offset: 0,
    });
    matchedIds = matched.map((row) => row.user_id);
  }

  const filters: Record<string, string> = {};
  if (status !== "all") filters.status = `eq.${status}`;
  if (q) {
    const ors = [`nickname.ilike.*${q}*`];
    if (matchedIds.length > 0) {
      ors.push(`id.in.(${matchedIds.join(",")})`);
    }
    filters.or = `(${ors.join(",")})`;
  }

  const rows = await dbSelect<AccountRow>("profiles", {
    select: "id,nickname,status,created_at,approved_at",
    filters,
    order: status === "pending" ? "created_at.asc" : "created_at.desc",
    limit: input.limit + 1,
    offset: input.offset,
  });

  const hasMore = rows.length > input.limit;
  const page = rows.slice(0, input.limit);
  const ids = page.map((row) => row.id);
  const notes = ids.length === 0 ? [] : await dbSelect<PrivateNoteRow>(
    "profile_private",
    {
      select: "user_id,apply_note",
      filters: { user_id: `in.(${ids.join(",")})` },
      limit: ids.length,
      offset: 0,
    },
  );
  const noteMap = new Map(notes.map((row) => [row.user_id, row.apply_note]));

  return {
    rows: page.map((row) => ({
      user_id: row.id,
      nickname: row.nickname,
      status: row.status,
      created_at: row.created_at,
      approved_at: row.approved_at,
      apply_note: noteMap.get(row.id) ?? null,
    })),
    has_more: hasMore,
  };
}

interface ContentRow {
  id: string;
  type: string;
  title: string;
  status: string;
  is_featured: boolean;
  author_id: string;
  details: unknown;
  updated_at: string;
  published_at: string | null;
}

interface AuthorRow {
  id: string;
  nickname: string | null;
}

async function adminContent(input: AdminReadInput) {
  const status = input.status || "all";
  const type = input.type || "";
  const q = sanitizeSearch(input.q);
  const order = input.sort === "updated_asc" ? "updated_at.asc" : "updated_at.desc";

  let authorIds: string[] = [];
  if (q) {
    const authors = await dbSelect<{ id: string }>("profiles", {
      select: "id",
      filters: { nickname: `ilike.*${q}*` },
      limit: 200,
      offset: 0,
    });
    authorIds = authors.map((row) => row.id);
  }

  const filters: Record<string, string> = {};
  if (status === "featured") {
    filters.status = "eq.published";
    filters.is_featured = "eq.true";
  } else if (status === "published" || status === "hidden") {
    filters.status = `eq.${status}`;
  } else {
    filters.status = "in.(published,hidden)";
  }
  if (type && (ADMIN_CONTENT_TYPES as readonly string[]).indexOf(type) >= 0) {
    filters.type = `eq.${type}`;
  }
  if (q) {
    const ors = [`title.ilike.*${q}*`];
    if (authorIds.length > 0) {
      ors.push(`author_id.in.(${authorIds.join(",")})`);
    }
    filters.or = `(${ors.join(",")})`;
  }

  const rows = await dbSelect<ContentRow>("posts", {
    select:
      "id,type,title,status,is_featured,author_id,details,updated_at,published_at",
    filters,
    order,
    limit: input.limit + 1,
    offset: input.offset,
  });

  const hasMore = rows.length > input.limit;
  const page = rows.slice(0, input.limit);
  const ids = page.map((row) => row.author_id);
  const authors = ids.length === 0 ? [] : await dbSelect<AuthorRow>("profiles", {
    select: "id,nickname",
    filters: { id: `in.(${ids.join(",")})` },
    limit: ids.length,
    offset: 0,
  });
  const authorMap = new Map(authors.map((row) => [row.id, row.nickname]));

  return {
    rows: page.map((row) => ({
      id: row.id,
      type: row.type,
      title: row.title,
      status: row.status,
      is_featured: !!row.is_featured,
      author: {
        id: row.author_id,
        nickname: authorMap.get(row.author_id) ?? null,
      },
      cover_attachment_id: coverIdOf(row.details),
      updated_at: row.updated_at,
      published_at: row.published_at,
    })),
    has_more: hasMore,
  };
}

function coverIdOf(details: unknown): string | null {
  if (!details || typeof details !== "object") return null;
  const list = (details as { image_ids?: unknown }).image_ids;
  if (!Array.isArray(list) || list.length === 0) return null;
  const first = list[0];
  if (typeof first !== "string") return null;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(first)
    ? first
    : null;
}

interface ReportRow {
  id: string;
  reporter_id: string;
  target_type: string;
  target_id: string;
  reason: string;
  detail: string | null;
  status: string;
  created_at: string;
  resolved_at: string | null;
  handle_note: string | null;
}

interface AppealRow {
  id: string;
  appellant_id: string;
  target_type: string;
  target_id: string;
  reason: string;
  status: string;
  created_at: string;
  reviewed_at: string | null;
  note: string | null;
}

interface TargetRef {
  target_type: string;
  target_id: string;
}

interface TargetSummary {
  id: string;
  type: string;
  label: string | null;
  status: string | null;
}

interface NickRow {
  id: string;
  nickname: string | null;
}

const TARGET_LABEL_MAX = 60;

function truncateLabel(value: string): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length > TARGET_LABEL_MAX
    ? `${text.slice(0, TARGET_LABEL_MAX)}…`
    : text;
}

/* 举报/申诉目标的摘要（帖子标题或评论节选 + 当前状态）；目标已被删除时返回空摘要。 */
async function targetSummaries(
  refs: TargetRef[],
): Promise<Map<string, TargetSummary>> {
  const postIds = [
    ...new Set(refs.filter((r) => r.target_type === "post").map((r) => r.target_id)),
  ];
  const commentIds = [
    ...new Set(
      refs.filter((r) => r.target_type === "comment").map((r) => r.target_id),
    ),
  ];
  const map = new Map<string, TargetSummary>();

  if (postIds.length > 0) {
    const posts = await dbSelect<{ id: string; title: string; status: string }>(
      "posts",
      {
        select: "id,title,status",
        filters: { id: `in.(${postIds.join(",")})` },
        limit: postIds.length,
        offset: 0,
      },
    );
    for (const post of posts) {
      map.set(`post:${post.id}`, {
        id: post.id,
        type: "post",
        label: truncateLabel(post.title),
        status: post.status,
      });
    }
  }

  if (commentIds.length > 0) {
    const comments = await dbSelect<
      { id: string; body: string; status: string }
    >("comments", {
      select: "id,body,status",
      filters: { id: `in.(${commentIds.join(",")})` },
      limit: commentIds.length,
      offset: 0,
    });
    for (const comment of comments) {
      map.set(`comment:${comment.id}`, {
        id: comment.id,
        type: "comment",
        label: truncateLabel(comment.body),
        status: comment.status,
      });
    }
  }

  return map;
}

async function nicknameMap(ids: string[]): Promise<Map<string, string | null>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await dbSelect<NickRow>("profiles", {
    select: "id,nickname",
    filters: { id: `in.(${unique.join(",")})` },
    limit: unique.length,
    offset: 0,
  });
  return new Map(rows.map((row) => [row.id, row.nickname]));
}

function targetOf(
  map: Map<string, TargetSummary>,
  ref: TargetRef,
): TargetSummary {
  return map.get(`${ref.target_type}:${ref.target_id}`) ?? {
    id: ref.target_id,
    type: ref.target_type,
    label: null,
    status: null,
  };
}

async function adminReports(input: AdminReadInput) {
  const status = input.status || "pending";
  const filters: Record<string, string> = {};
  if (status !== "all") filters.status = `eq.${status}`;

  const rows = await dbSelect<ReportRow>("reports", {
    select:
      "id,reporter_id,target_type,target_id,reason,detail,status,created_at,resolved_at,handle_note",
    filters,
    order: "created_at.desc",
    limit: input.limit + 1,
    offset: input.offset,
  });

  const hasMore = rows.length > input.limit;
  const page = rows.slice(0, input.limit);
  const targets = await targetSummaries(page);
  const names = await nicknameMap(page.map((row) => row.reporter_id));

  return {
    rows: page.map((row) => ({
      id: row.id,
      reason: row.reason,
      detail: row.detail,
      status: row.status,
      created_at: row.created_at,
      resolved_at: row.resolved_at,
      handle_note: row.handle_note,
      reporter: {
        id: row.reporter_id,
        nickname: names.get(row.reporter_id) ?? null,
      },
      target: targetOf(targets, row),
    })),
    has_more: hasMore,
  };
}

async function adminAppeals(input: AdminReadInput) {
  const status = input.status || "pending";
  const filters: Record<string, string> = {};
  if (status !== "all") filters.status = `eq.${status}`;

  const rows = await dbSelect<AppealRow>("appeals", {
    select:
      "id,appellant_id,target_type,target_id,reason,status,created_at,reviewed_at,note",
    filters,
    order: "created_at.desc",
    limit: input.limit + 1,
    offset: input.offset,
  });

  const hasMore = rows.length > input.limit;
  const page = rows.slice(0, input.limit);
  const targets = await targetSummaries(page);
  const names = await nicknameMap(page.map((row) => row.appellant_id));

  return {
    rows: page.map((row) => ({
      id: row.id,
      reason: row.reason,
      status: row.status,
      created_at: row.created_at,
      reviewed_at: row.reviewed_at,
      note: row.note,
      appellant: {
        id: row.appellant_id,
        nickname: names.get(row.appellant_id) ?? null,
      },
      target: targetOf(targets, row),
    })),
    has_more: hasMore,
  };
}

Deno.serve(handleAdminRead);
