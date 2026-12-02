// 电创导航 · 成员社区
// 仅测试用的账号状态机镜像：用于 Node/Deno 纯逻辑用例，不进入 Edge 运行时。
// 运行时权威实现是 supabase/migrations/0013_account_workflows.sql 的事务 RPC。
// 依据：docs/contracts/member-community.md v1.1.4 §9.1、§10.2、§10.3、§12.2 #12

import type { ErrorCode } from "../_shared/errors.ts";
import type { AppealReviewAction, ReportReviewAction, ReviewDecision } from "../_shared/validate.ts";

export type AccountStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "disabled"
  | "deleting";

export interface ReviewContext {
  targetStatus: AccountStatus;
  targetIsAdmin: boolean;
  approvedAdminCount: number;
  isSelf: boolean;
}

export interface ReviewOutcome {
  /** 实际要执行的动作；幂等分支为空。 */
  action?: ReviewDecision;
  nextStatus?: AccountStatus;
  idempotent?: boolean;
  error?: ErrorCode;
}

export function accountApplyOutcome(
  current: AccountStatus | null,
): { status?: AccountStatus; error?: ErrorCode } {
  switch (current) {
    case null:
    case "pending":
    case "rejected":
      return { status: "pending" };
    case "approved":
      return { status: "approved" };
    case "disabled":
      return { error: "ACCOUNT_DISABLED" };
    case "deleting":
      return { error: "ACCOUNT_DELETING" };
    default:
      return { error: "INTERNAL" };
  }
}

export function isLastAdminBlocked(
  targetIsAdmin: boolean,
  targetStatus: AccountStatus,
  approvedAdminCount: number,
): boolean {
  return targetIsAdmin && targetStatus === "approved" &&
    approvedAdminCount <= 1;
}

export function reviewOutcome(
  decision: ReviewDecision,
  context: ReviewContext,
): ReviewOutcome {
  const { targetStatus, targetIsAdmin, approvedAdminCount, isSelf } = context;

  switch (decision) {
    case "approve":
      if (targetStatus === "approved") {
        return { idempotent: true, nextStatus: "approved" };
      }
      if (targetStatus === "pending") {
        return { action: "approve", nextStatus: "approved" };
      }
      return { error: "STATE_CONFLICT" };

    case "reject":
      // reject 只适用于 pending；管理员自己不得 reject 自己。
      if (isSelf) return { error: "FORBIDDEN" };
      if (targetStatus === "rejected") {
        return { idempotent: true, nextStatus: "rejected" };
      }
      if (targetStatus === "pending") {
        return { action: "reject", nextStatus: "rejected" };
      }
      // approved 不得走 reject（只能 disable）；disabled/deleting 也不可。
      return { error: "STATE_CONFLICT" };

    case "disable":
      if (targetStatus === "disabled") {
        return { idempotent: true, nextStatus: "disabled" };
      }
      if (targetStatus === "approved") {
        if (isLastAdminBlocked(targetIsAdmin, targetStatus, approvedAdminCount)) {
          return { error: "FORBIDDEN" };
        }
        return { action: "disable", nextStatus: "disabled" };
      }
      return { error: "STATE_CONFLICT" };

    case "enable":
      if (targetStatus === "approved") {
        return { idempotent: true, nextStatus: "approved" };
      }
      if (targetStatus === "disabled") {
        return { action: "enable", nextStatus: "approved" };
      }
      return { error: "STATE_CONFLICT" };

    default:
      return { error: "VALIDATION_FAILED" };
  }
}

// ── S100 治理：举报 / 申诉状态机镜像 ──
// 运行时权威实现是 0028_reports_appeals.sql 的 report_review / appeal_review；
// 这里只镜像「pending 才能处理 + 处理结果 + 是否联动 hide/restore」的判定。
export type ReportStatus = "pending" | "resolved" | "rejected";
export type AppealStatus = "pending" | "approved" | "rejected";
export type TargetStatus = "draft" | "published" | "hidden" | "deleted" | "missing";

export interface ReportReviewOutcome {
  status?: Exclude<ReportStatus, "pending">;
  hideTarget?: boolean;
  error?: ErrorCode;
}

export interface AppealReviewOutcome {
  status?: Exclude<AppealStatus, "pending">;
  restoreTarget?: boolean;
  error?: ErrorCode;
}

export function reportReviewOutcome(
  action: ReportReviewAction,
  current: ReportStatus,
  targetStatus: TargetStatus,
): ReportReviewOutcome {
  if (current !== "pending") return { error: "STATE_CONFLICT" };
  if (action === "uphold") {
    // 只有 published 目标真正会触发 hide；已隐藏/草稿/已删除/缺失（STATE_CONFLICT /
    // NOT_FOUND）由 RPC 容忍，举报本身仍落 resolved。
    return { status: "resolved", hideTarget: targetStatus === "published" };
  }
  return { status: "rejected", hideTarget: false };
}

export function appealReviewOutcome(
  action: AppealReviewAction,
  current: AppealStatus,
  targetStatus: TargetStatus,
): AppealReviewOutcome {
  if (current !== "pending") return { error: "STATE_CONFLICT" };
  if (action === "approve") {
    // 只有 hidden 目标真正会触发 restore；其余由 RPC 容忍，申诉本身仍落 approved。
    return { status: "approved", restoreTarget: targetStatus === "hidden" };
  }
  return { status: "rejected", restoreTarget: false };
}
