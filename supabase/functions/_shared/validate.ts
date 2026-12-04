// 电创导航 · 成员社区 Edge Functions
// 输入校验：只做长度/类型/格式检查，不回显用户输入；运行时来源：标准 ECMAScript。
// 依据：docs/contracts/member-community.md §7.4、§10.2、§10.3、§12.2、§12.2.1

import { AppError } from "./errors.ts";
import { checkMarkdownDetails } from "./markdown.ts";

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const STUDENT_ID_PATTERN = /^[A-Za-z0-9]{4,20}$/;

export type ReviewDecision = "approve" | "reject" | "disable" | "enable";
export type AdminReadAction =
  | "pending_applications"
  | "application_detail"
  | "audit"
  | "member_quota"
  | "hidden_content"
  | "hidden_comments"
  | "dashboard_counts"
  | "account_history"
  | "admin_content"
  | "reports"
  | "appeals"
  | "audit_log"
  | "storage_stats"
  | "attachments";

export type AdminAttachmentStatus =
  | "all"
  | "reserved"
  | "uploading"
  | "verifying"
  | "ready"
  | "failed"
  | "deleting"
  | "deleted";
export type AdminAttachmentKind = "post_file" | "avatar";
export const ADMIN_AUDIT_ACTIONS = [
  "account_approve",
  "account_reject",
  "account_disable",
  "account_enable",
  "account_delete",
  "password_reset_link",
  "post_hide",
  "post_restore",
  "post_feature",
  "post_unfeature",
  "post_delete",
  "comment_hide",
  "comment_restore",
  "comment_delete",
  "attachment_delete",
  "cleanup_run",
  "report_uphold",
  "report_dismiss",
  "appeal_approve",
  "appeal_reject",
] as const;

export type AdminAccountStatus = "pending" | "approved" | "rejected" | "all";
export type AdminContentStatus = "all" | "published" | "hidden" | "featured";
export type AdminContentSort = "updated_desc" | "updated_asc";
export const ADMIN_CONTENT_TYPES = [
  "board",
  "driver",
  "model",
  "tool",
  "other",
  "route",
  "site",
] as const;

export interface ApplyInput {
  nickname: string;
  realName: string;
  studentId: string;
  applyNote?: string | null;
  contact?: string | null;
  applyNoteProvided: boolean;
  contactProvided: boolean;
}

export interface AdminReviewInput {
  targetUserId: string;
  decision: ReviewDecision;
  reason?: string | null;
}

export interface AdminReadInput {
  action: AdminReadAction;
  targetUserId?: string;
  auditAction?: string;
  attachmentStatus?: AdminAttachmentStatus;
  kind?: AdminAttachmentKind;
  authorId?: string;
  limit: number;
  offset: number;
  status?: AdminAccountStatus | AdminContentStatus;
  q?: string;
  type?: string;
  sort?: AdminContentSort;
}

export type AdminContentWriteAction = "delete" | "bulk_hide" | "purge";

export interface AdminContentWriteInput {
  action: AdminContentWriteAction;
  postIds: string[];
  reason: string;
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function validateApplyInput(
  body: Record<string, unknown>,
): ApplyInput {
  const nickname = requiredTrimmedString(body.nickname, 2, 24);
  const realName = requiredTrimmedString(body.real_name, 2, 40);
  const studentId = requiredTrimmedString(body.student_id, 4, 20);
  if (!STUDENT_ID_PATTERN.test(studentId)) {
    throw new AppError("VALIDATION_FAILED");
  }

  return {
    nickname,
    realName,
    studentId,
    applyNote: optionalTrimmedString(body.apply_note, 500, true),
    contact: optionalTrimmedString(body.contact, 120, true),
    applyNoteProvided: Object.prototype.hasOwnProperty.call(body, "apply_note"),
    contactProvided: Object.prototype.hasOwnProperty.call(body, "contact"),
  };
}

export function validateAdminReviewInput(
  body: Record<string, unknown>,
): AdminReviewInput {
  const targetUserId = body.target_user_id;
  if (!isUuid(targetUserId)) throw new AppError("VALIDATION_FAILED");

  const decision = body.decision;
  if (
    decision !== "approve" && decision !== "reject" &&
    decision !== "disable" && decision !== "enable"
  ) {
    throw new AppError("VALIDATION_FAILED");
  }

  const reason = optionalTrimmedString(body.reason, 500, false);
  if (
    (decision === "reject" || decision === "disable" ||
      decision === "enable") && !reason
  ) {
    // 与 RPC 的实际动作要求一致；approve 仍可省略。
    throw new AppError("VALIDATION_FAILED");
  }
  return { targetUserId, decision: decision as ReviewDecision, reason };
}


export type PostMutationAction = "publish" | "withdraw";
export type ModerateTargetType = "post" | "comment" | "attachment";
export type ModerateAction = "hide" | "restore" | "feature" | "unfeature" | "delete";

export interface PostMutationInput {
  postId: string;
  action: PostMutationAction;
}

export interface PostUpdatePublishedInput {
  postId: string;
  title: string;
  summary: string | null;
  details: Record<string, unknown>;
  attachmentIds: string[];
}

export interface CommentCreateInput {
  postId: string;
  body: string;
}

export interface AdminModerateInput {
  targetType: ModerateTargetType;
  targetId: string;
  action: ModerateAction;
  reason: string;
}

export function validatePostMutationInput(
  body: Record<string, unknown>,
): PostMutationInput {
  const postId = body.post_id;
  if (!isUuid(postId)) throw new AppError("VALIDATION_FAILED");
  if (body.action !== "publish" && body.action !== "withdraw") {
    throw new AppError("VALIDATION_FAILED");
  }
  return { postId, action: body.action };
}

export function validatePostUpdateInput(
  body: Record<string, unknown>,
): PostUpdatePublishedInput {
  const postId = body.post_id;
  if (!isUuid(postId)) throw new AppError("VALIDATION_FAILED");
  const title = requiredTrimmedString(body.title, 4, 80);
  const summary = optionalTrimmedString(body.summary, 300, true) ?? null;
  if (
    !body.details || typeof body.details !== "object" ||
    Array.isArray(body.details)
  ) {
    throw new AppError("VALIDATION_FAILED");
  }
  /* S112：富文本正文预校验（Markdown 子集 + details 32KB 预算）。
     与 DB 的 _content_markdown_ok / posts_details_object 同口径；DB 仍是权威。 */
  const markdown = checkMarkdownDetails(body.details as Record<string, unknown>);
  if (!markdown.ok) throw new AppError("VALIDATION_FAILED");
  const rawIds = body.attachment_ids;
  if (rawIds !== undefined && !Array.isArray(rawIds)) {
    throw new AppError("VALIDATION_FAILED");
  }
  const ids = rawIds ?? [];
  if (ids.length > 50) throw new AppError("VALIDATION_FAILED");
  const attachmentIds: string[] = [];
  const seen = new Set<string>();
  for (const value of ids) {
    if (!isUuid(value) || seen.has(value)) {
      throw new AppError("VALIDATION_FAILED");
    }
    seen.add(value);
    attachmentIds.push(value);
  }
  return {
    postId,
    title,
    summary,
    details: body.details as Record<string, unknown>,
    attachmentIds,
  };
}

export function validateCommentCreateInput(
  body: Record<string, unknown>,
): CommentCreateInput {
  const postId = body.post_id;
  if (!isUuid(postId)) throw new AppError("VALIDATION_FAILED");
  const text = typeof body.body === "string" ? body.body : "";
  const trimmed = text.trim();
  if (trimmed.length < 1 || trimmed.length > 2000) {
    throw new AppError("VALIDATION_FAILED");
  }
  if (trimmed.includes("<") || trimmed.includes(">")) {
    throw new AppError("VALIDATION_FAILED");
  }
  return { postId, body: trimmed };
}

export function validateAdminModerateInput(
  body: Record<string, unknown>,
): AdminModerateInput {
  const targetType = body.target_type;
  if (
    targetType !== "post" && targetType !== "comment" &&
    targetType !== "attachment"
  ) {
    throw new AppError("VALIDATION_FAILED");
  }
  const targetId = body.target_id;
  if (!isUuid(targetId)) throw new AppError("VALIDATION_FAILED");
  const action = body.action;
  if (
    action !== "hide" && action !== "restore" &&
    action !== "feature" && action !== "unfeature" &&
    action !== "delete"
  ) {
    throw new AppError("VALIDATION_FAILED");
  }
  if (targetType === "attachment") {
    if (action !== "delete") throw new AppError("VALIDATION_FAILED");
  } else if (action === "delete") {
    throw new AppError("VALIDATION_FAILED");
  }
  if (
    (action === "feature" || action === "unfeature") &&
    targetType !== "post"
  ) {
    throw new AppError("VALIDATION_FAILED");
  }
  const reason = requiredTrimmedString(body.reason, 1, 500);
  return { targetType, targetId, action, reason };
}

// ── S100 治理：举报 / 申诉 ──
export type ReportReason = "spam" | "plagiarism" | "inappropriate" | "other";
export type ReportReviewAction = "dismiss" | "uphold";
export type AppealReviewAction = "approve" | "reject";

export interface ReportCreateInput {
  targetType: ModerateTargetType;
  targetId: string;
  reason: ReportReason;
  detail: string | null;
}

export interface ReportReviewInput {
  reportId: string;
  action: ReportReviewAction;
  note: string;
}

export interface AppealCreateInput {
  targetType: ModerateTargetType;
  targetId: string;
  reason: string;
}

export interface AppealReviewInput {
  appealId: string;
  action: AppealReviewAction;
  note: string;
}

export const REPORT_REASONS = [
  "spam",
  "plagiarism",
  "inappropriate",
  "other",
] as const;

export function validateReportCreateInput(
  body: Record<string, unknown>,
): ReportCreateInput {
  const targetType = body.target_type;
  if (targetType !== "post" && targetType !== "comment") {
    throw new AppError("VALIDATION_FAILED");
  }
  if (!isUuid(body.target_id)) throw new AppError("VALIDATION_FAILED");
  const reason = body.reason;
  if (
    typeof reason !== "string" ||
    (REPORT_REASONS as readonly string[]).indexOf(reason) < 0
  ) {
    throw new AppError("VALIDATION_FAILED");
  }
  // detail 选填：缺省/空串归一为 null；≤200 字。
  return {
    targetType,
    targetId: body.target_id as string,
    reason: reason as ReportReason,
    detail: optionalTrimmedString(body.detail, 200, true),
  };
}

export function validateReportReviewInput(
  body: Record<string, unknown>,
): ReportReviewInput {
  if (!isUuid(body.report_id)) throw new AppError("VALIDATION_FAILED");
  const action = body.action;
  if (action !== "dismiss" && action !== "uphold") {
    throw new AppError("VALIDATION_FAILED");
  }
  const note = requiredTrimmedString(body.note, 1, 500);
  return { reportId: body.report_id as string, action, note };
}

export function validateAppealCreateInput(
  body: Record<string, unknown>,
): AppealCreateInput {
  const targetType = body.target_type;
  if (targetType !== "post" && targetType !== "comment") {
    throw new AppError("VALIDATION_FAILED");
  }
  if (!isUuid(body.target_id)) throw new AppError("VALIDATION_FAILED");
  const reason = requiredTrimmedString(body.reason, 1, 500);
  return { targetType, targetId: body.target_id as string, reason };
}

export function validateAppealReviewInput(
  body: Record<string, unknown>,
): AppealReviewInput {
  if (!isUuid(body.appeal_id)) throw new AppError("VALIDATION_FAILED");
  const action = body.action;
  if (action !== "approve" && action !== "reject") {
    throw new AppError("VALIDATION_FAILED");
  }
  const note = requiredTrimmedString(body.note, 1, 500);
  return { appealId: body.appeal_id as string, action, note };
}

export function validateAdminReadInput(
  body: Record<string, unknown>,
): AdminReadInput {
  const action = body.action;
  if (
    action !== "pending_applications" &&
    action !== "application_detail" &&
    action !== "audit" &&
    action !== "member_quota" &&
    action !== "hidden_content" &&
    action !== "hidden_comments" &&
    action !== "dashboard_counts" &&
    action !== "account_history" &&
    action !== "admin_content" &&
    action !== "reports" &&
    action !== "appeals" &&
    action !== "audit_log" &&
    action !== "storage_stats" &&
    action !== "attachments"
  ) {
    throw new AppError("VALIDATION_FAILED");
  }

  let targetUserId: string | undefined;
  if (body.target_user_id !== undefined && body.target_user_id !== null) {
    if (!isUuid(body.target_user_id)) throw new AppError("VALIDATION_FAILED");
    targetUserId = body.target_user_id as string;
  }

  let authorId: string | undefined;
  if (body.author_id !== undefined && body.author_id !== null) {
    if (!isUuid(body.author_id)) throw new AppError("VALIDATION_FAILED");
    authorId = body.author_id as string;
  }

  if (action === "application_detail" && !targetUserId) {
    throw new AppError("VALIDATION_FAILED");
  }

  const q = optionalTrimmedString(body.q, 40, true) ?? undefined;
  const status = optionalTrimmedString(body.status, 20, true) ?? undefined;
  const type = optionalTrimmedString(body.type, 20, true) ?? undefined;
  const sort = optionalTrimmedString(body.sort, 20, true) ?? undefined;
  const auditAction = optionalTrimmedString(body.action_filter, 32, true) ??
    undefined;
  const kind = optionalTrimmedString(body.kind, 20, true) ?? undefined;

  if (action === "audit_log") {
    if (typeof body.action_filter !== "undefined" && body.action_filter !== null &&
        auditAction === undefined) {
      throw new AppError("VALIDATION_FAILED");
    }
    if (
      status !== undefined || q !== undefined || type !== undefined ||
      sort !== undefined || kind !== undefined || authorId !== undefined ||
      targetUserId !== undefined
    ) {
      throw new AppError("VALIDATION_FAILED");
    }
    if (auditAction !== undefined && auditAction !== "all" &&
        (ADMIN_AUDIT_ACTIONS as readonly string[]).indexOf(auditAction) < 0) {
      throw new AppError("VALIDATION_FAILED");
    }
    return {
      action,
      targetUserId,
      auditAction,
      limit: parseLimit(body.limit),
      offset: parseOffset(body.offset),
      status: undefined,
      q: undefined,
      type: undefined,
      sort: undefined,
    };
  }

  if (action === "attachments") {
    const allowedStatus = [
      "all", "reserved", "uploading", "verifying", "ready", "failed",
      "deleting", "deleted",
    ];
    if (status !== undefined && allowedStatus.indexOf(status) < 0) {
      throw new AppError("VALIDATION_FAILED");
    }
    if (kind !== undefined && kind !== "post_file" && kind !== "avatar") {
      throw new AppError("VALIDATION_FAILED");
    }
    if (
      q !== undefined || type !== undefined || sort !== undefined ||
      auditAction !== undefined || targetUserId !== undefined
    ) {
      throw new AppError("VALIDATION_FAILED");
    }
    return {
      action,
      targetUserId: undefined,
      authorId,
      attachmentStatus: status as AdminAttachmentStatus | undefined,
      kind: kind as AdminAttachmentKind | undefined,
      limit: parseLimit(body.limit),
      offset: parseOffset(body.offset),
      status: undefined,
      q: undefined,
      type: undefined,
      sort: undefined,
    };
  }

  if (action === "storage_stats") {
    if (
      status !== undefined || q !== undefined || type !== undefined ||
      sort !== undefined || kind !== undefined || authorId !== undefined ||
      auditAction !== undefined || targetUserId !== undefined
    ) {
      throw new AppError("VALIDATION_FAILED");
    }
    return {
      action,
      limit: parseLimit(body.limit),
      offset: parseOffset(body.offset),
      status: undefined,
      q: undefined,
      type: undefined,
      sort: undefined,
    };
  }

  if (action === "account_history") {
    const allowedStatus = ["pending", "approved", "rejected", "all"];
    if (status !== undefined && allowedStatus.indexOf(status) < 0) {
      throw new AppError("VALIDATION_FAILED");
    }
  } else if (action === "admin_content") {
    const allowedStatus = ["all", "published", "hidden", "featured"];
    if (status !== undefined && allowedStatus.indexOf(status) < 0) {
      throw new AppError("VALIDATION_FAILED");
    }
    if (
      type !== undefined && type !== "" &&
      (ADMIN_CONTENT_TYPES as readonly string[]).indexOf(type) < 0
    ) {
      throw new AppError("VALIDATION_FAILED");
    }
    if (sort !== undefined && sort !== "updated_desc" && sort !== "updated_asc") {
      throw new AppError("VALIDATION_FAILED");
    }
  } else if (action === "reports" || action === "appeals") {
    // 举报状态：pending/resolved/rejected；申诉状态：pending/approved/rejected。
    const allowedStatus = action === "reports"
      ? ["pending", "resolved", "rejected", "all"]
      : ["pending", "approved", "rejected", "all"];
    if (status !== undefined && allowedStatus.indexOf(status) < 0) {
      throw new AppError("VALIDATION_FAILED");
    }
    if (q !== undefined || type !== undefined || sort !== undefined) {
      throw new AppError("VALIDATION_FAILED");
    }
  } else if (
    status !== undefined || q !== undefined || type !== undefined ||
    sort !== undefined || kind !== undefined || authorId !== undefined ||
    auditAction !== undefined
  ) {
    // 其余 action 不接受筛选参数，避免静默忽略调用方误传的字段。
    throw new AppError("VALIDATION_FAILED");
  }

  return {
    action: action as AdminReadAction,
    targetUserId,
    authorId,
    limit: parseLimit(body.limit),
    offset: parseOffset(body.offset),
    status: status as AdminReadInput["status"],
    q,
    type,
    sort: sort as AdminContentSort | undefined,
  };
}

export function validateAdminContentWriteInput(
  body: Record<string, unknown>,
): AdminContentWriteInput {
  const action = body.action;
  if (action !== "delete" && action !== "bulk_hide" && action !== "purge") {
    throw new AppError("VALIDATION_FAILED");
  }

  const ids: string[] = [];
  if (action === "delete" || action === "purge") {
    if (!isUuid(body.post_id)) throw new AppError("VALIDATION_FAILED");
    ids.push(body.post_id as string);
  } else {
    const raw = body.post_ids;
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 50) {
      throw new AppError("VALIDATION_FAILED");
    }
    const seen = new Set<string>();
    for (const value of raw) {
      if (!isUuid(value) || seen.has(value)) {
        throw new AppError("VALIDATION_FAILED");
      }
      seen.add(value);
      ids.push(value);
    }
  }

  const reason = requiredTrimmedString(body.reason, 1, 500);
  return { action, postIds: ids, reason };
}

function requiredTrimmedString(
  value: unknown,
  min: number,
  max: number,
): string {
  if (typeof value !== "string") throw new AppError("VALIDATION_FAILED");
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new AppError("VALIDATION_FAILED");
  }
  return trimmed;
}

/**
 * undefined = 请求未提供该字段；null = 明确清空/空串。
 * 这样调用方可以区分“未提供”和“显式清空”。
 */
function optionalTrimmedString(
  value: unknown,
  max: number,
  emptyAsNull: boolean,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") throw new AppError("VALIDATION_FAILED");
  const trimmed = value.trim();
  if (trimmed.length === 0) return emptyAsNull ? null : null;
  if (trimmed.length > max) throw new AppError("VALIDATION_FAILED");
  return trimmed;
}

function parseLimit(value: unknown): number {
  if (value === undefined || value === null) return 50;
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new AppError("VALIDATION_FAILED");
  }
  if (value < 1 || value > 200) throw new AppError("VALIDATION_FAILED");
  return value;
}

function parseOffset(value: unknown): number {
  if (value === undefined || value === null) return 0;
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new AppError("VALIDATION_FAILED");
  }
  if (value < 0 || value > 1_000_000) throw new AppError("VALIDATION_FAILED");
  return value;
}
