// 电创导航 · 成员社区 Edge Functions
// appeal-review：管理员处理申诉。approve → approved 且联动现有 restore 流程恢复内容；
// reject → rejected，内容维持隐藏。状态变化 + 审计由 0028 的
// public.appeal_review(...) 事务 RPC 完成。
// 依据：S100「治理：举报 / 申诉全链路」。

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
import { validateAppealReviewInput } from "../_shared/validate.ts";

interface AppealReviewRpcResult {
  status?: unknown;
  restored?: unknown;
}

export async function handleAppealReview(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const admin = await requireAdmin(req);
    const input = validateAppealReviewInput(await parseJsonObject(req));

    await enforceUserRateLimit("appeal-review", admin.user.id, 120, 3_600);

    const result = await dbRpc<AppealReviewRpcResult>("appeal_review", {
      p_actor_id: admin.user.id,
      p_appeal_id: input.appealId,
      p_action: input.action,
      p_note: input.note,
      p_request_id: requestId,
    });

    if (
      (result?.status !== "approved" && result?.status !== "rejected") ||
      typeof result.restored !== "boolean"
    ) {
      throw new AppError("UPSTREAM_ERROR");
    }

    return jsonSuccess(
      { status: result.status, restored: result.restored },
      requestId,
      req,
    );
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

Deno.serve(handleAppealReview);