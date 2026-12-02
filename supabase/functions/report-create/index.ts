// 电创导航 · 成员社区 Edge Functions
// report-create：approved 成员举报公开帖 / 评论（每人每目标一条）。
// 状态与去重全部由 0028 的 public.report_create(...) 事务 RPC 完成。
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
import { requireUser } from "../_shared/auth.ts";
import { dbRpc } from "../_shared/db.ts";
import { enforceUserRateLimit } from "../_shared/ratelimit.ts";
import { validateReportCreateInput } from "../_shared/validate.ts";

interface ReportCreateRpcResult {
  report_id?: unknown;
  status?: unknown;
}

export async function handleReportCreate(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const user = await requireUser(req);
    const input = validateReportCreateInput(await parseJsonObject(req));

    await enforceUserRateLimit("report-create", user.user.id, 20, 3_600);

    const result = await dbRpc<ReportCreateRpcResult>("report_create", {
      p_reporter_id: user.user.id,
      p_target_type: input.targetType,
      p_target_id: input.targetId,
      p_reason: input.reason,
      p_detail: input.detail,
    });

    if (
      typeof result?.report_id !== "string" || result.status !== "pending"
    ) {
      throw new AppError("UPSTREAM_ERROR");
    }

    return jsonSuccess(
      { report_id: result.report_id, status: "pending" },
      requestId,
      req,
    );
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

Deno.serve(handleReportCreate);