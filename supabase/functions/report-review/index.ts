// 电创导航 · 成员社区 Edge Functions
// report-review：管理员处理举报。dismiss → rejected；uphold → resolved 且联动
// 现有 hide 流程隐藏内容（post/comment 状态与 post_hide/comment_hide 审计同事务）。
// 状态变化 + 审计全部由 0028 的 public.report_review(...) 事务 RPC 完成。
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
import { validateReportReviewInput } from "../_shared/validate.ts";

interface ReportReviewRpcResult {
  status?: unknown;
  hidden?: unknown;
}

export async function handleReportReview(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const admin = await requireAdmin(req);
    const input = validateReportReviewInput(await parseJsonObject(req));

    await enforceUserRateLimit("report-review", admin.user.id, 120, 3_600);

    const result = await dbRpc<ReportReviewRpcResult>("report_review", {
      p_actor_id: admin.user.id,
      p_report_id: input.reportId,
      p_action: input.action,
      p_note: input.note,
      p_request_id: requestId,
    });

    if (
      (result?.status !== "resolved" && result?.status !== "rejected") ||
      typeof result.hidden !== "boolean"
    ) {
      throw new AppError("UPSTREAM_ERROR");
    }

    return jsonSuccess(
      { status: result.status, hidden: result.hidden },
      requestId,
      req,
    );
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

Deno.serve(handleReportReview);