// 电创导航 · 成员社区 Edge Functions
// admin-review：管理员实时鉴权后，业务写操作全部由 0013 的 public.admin_review(...)
// 事务 RPC 一次完成（状态 + posts + admin_actions 原子提交）。
// 依据：docs/contracts/member-community.md v1.1.4 §7.9、§9.1、§10.3、§12.2 #12
//
// Edge 仍负责：JWT/Auth 用户校验、管理员四重实时校验、输入/限流/CORS/统一错误；
// 数据库 RPC 再独立校验 actor Auth 用户、app_metadata admin、actor profile approved，
// 并用全局 advisory xact lock 串行化最后管理员计数与状态变更。
// 不再使用 Auth Admin API 列表计数或多次 PostgREST 写操作。

import { AppError } from "../_shared/errors.ts";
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
import { dbRpc } from "../_shared/db.ts";
import { enforceUserRateLimit } from "../_shared/ratelimit.ts";
import {
  validateAdminReviewInput,
  type ReviewDecision,
} from "../_shared/validate.ts";

interface ReviewRpcResult {
  status?: unknown;
}

export async function handleAdminReview(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const admin = await requireAdmin(req);
    const input = validateAdminReviewInput(await parseJsonObject(req));

    await enforceUserRateLimit("admin-review", admin.user.id, 120, 3_600);

    // 单次 RPC；数据库函数在同一事务内完成状态机、posts 副作用与审计。
    const result = await dbRpc<ReviewRpcResult>("admin_review", {
      p_actor_id: admin.user.id,
      p_target_user_id: input.targetUserId,
      p_decision: input.decision,
      p_reason: input.reason ?? null,
      p_request_id: requestId,
    });

    if (!isExpectedStatus(input.decision, result?.status)) {
      throw new AppError("UPSTREAM_ERROR");
    }

    return jsonSuccess({ status: result.status }, requestId, req);
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

function isExpectedStatus(
  decision: ReviewDecision,
  status: unknown,
): status is "approved" | "rejected" | "disabled" {
  if (decision === "approve" || decision === "enable") {
    return status === "approved";
  }
  if (decision === "reject") return status === "rejected";
  return status === "disabled";
}

Deno.serve(handleAdminReview);
