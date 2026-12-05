// 电创导航 · 成员社区 Edge Functions
// 阶段 3 输入校验与账号状态映射；纯逻辑、无网络/数据库访问。
// 依据：docs/contracts/member-community.md v1.2.0 §9.1、§12.2、§13

import { AppError, type ErrorCode } from "./errors.ts";
import { isUuidText } from "./attachment_policy.ts";

export const DOWNLOAD_URL_TTL_SECONDS = 120;
export const PASSWORD_RESET_LINK_TTL_SECONDS = 3_600;
export const CLEANUP_TOKEN_HEADER = "x-cleanup-token";
export const ACCOUNT_DELETE_CONFIRM = "DELETE_MY_ACCOUNT";

// T55：恢复链接 redirect_to 的精确白名单（生产 Pages + 本地 dev 静态服务）。
// 不在表内的值一律拒绝；Auth 侧对未授权 URL 会静默回退 site_url，不能依赖它。
export const PASSWORD_RESET_REDIRECTS = [
  "https://ww2186874-cyber.github.io/dianchuang-nav/community/reset.html",
  "http://127.0.0.1:8123/community/reset.html",
] as const;

export interface AttachmentIdInput {
  attachmentId: string;
}

export function validateAttachmentIdInput(
  body: Record<string, unknown>,
): AttachmentIdInput {
  if (!isUuidText(body.attachment_id)) throw new AppError("VALIDATION_FAILED");
  return { attachmentId: body.attachment_id };
}

export interface PostDeleteInput {
  postId: string;
}

export function validatePostDeleteInput(
  body: Record<string, unknown>,
): PostDeleteInput {
  if (!isUuidText(body.post_id)) throw new AppError("VALIDATION_FAILED");
  return { postId: body.post_id };
}

export interface AccountDeleteInput {
  targetUserId: string | null;
  confirm: string;
}

export function validateAccountDeleteInput(
  body: Record<string, unknown>,
): AccountDeleteInput {
  if (body.confirm !== ACCOUNT_DELETE_CONFIRM) {
    throw new AppError("VALIDATION_FAILED");
  }
  let targetUserId: string | null = null;
  if (body.target_user_id !== undefined && body.target_user_id !== null) {
    if (!isUuidText(body.target_user_id)) {
      throw new AppError("VALIDATION_FAILED");
    }
    targetUserId = body.target_user_id;
  }
  return { targetUserId, confirm: body.confirm };
}

export type CleanupMode = "expired" | "orphans" | "all";

export interface CleanupInput {
  mode: CleanupMode;
}

export function validateCleanupInput(
  body: Record<string, unknown>,
): CleanupInput {
  const mode = body.mode;
  if (mode !== "expired" && mode !== "orphans" && mode !== "all") {
    throw new AppError("VALIDATION_FAILED");
  }
  return { mode };
}

export interface AdminPasswordResetInput {
  targetUserId: string;
  redirectTo?: string;
}

export function validateAdminPasswordResetInput(
  body: Record<string, unknown>,
): AdminPasswordResetInput {
  if (!isUuidText(body.target_user_id)) {
    throw new AppError("VALIDATION_FAILED");
  }
  const redirectTo = body.redirect_to;
  if (redirectTo !== undefined && redirectTo !== null) {
    if (
      typeof redirectTo !== "string" ||
      !PASSWORD_RESET_REDIRECTS.some((url) => url === redirectTo)
    ) {
      throw new AppError("VALIDATION_FAILED");
    }
  }
  return {
    targetUserId: body.target_user_id,
    redirectTo: redirectTo ?? undefined,
  };
}

/** pending/rejected/disabled/deleting 映射到 §13 的账号错误码。 */
export function accountStatusError(status: string | null): ErrorCode | null {
  switch (status) {
    case "pending":
      return "ACCOUNT_PENDING";
    case "rejected":
      return "ACCOUNT_REJECTED";
    case "disabled":
      return "ACCOUNT_DISABLED";
    case "deleting":
      return "ACCOUNT_DELETING";
    case "approved":
      return null;
    default:
      return "FORBIDDEN";
  }
}

/** 仅用于返回给管理员的展示时间；真实有效期由 Auth 的 OTP 配置决定。 */
export function passwordResetExpiresAt(
  now: Date = new Date(),
  ttlSeconds: number = PASSWORD_RESET_LINK_TTL_SECONDS,
): string {
  return new Date(now.getTime() + ttlSeconds * 1000).toISOString();
}

/** 纯函数：只组装一次性响应，不写库、不产生审计 metadata。 */
export function buildPasswordResetResponse(
  actionLink: string,
  now: Date = new Date(),
): { link: string; expires_at: string } {
  if (!actionLink) throw new AppError("UPSTREAM_ERROR");
  return {
    link: actionLink,
    expires_at: passwordResetExpiresAt(now),
  };
}