// 电创导航 · 成员社区 Edge Functions
// appeal-create：被隐藏内容（post / comment）的本作者提交申诉；每目标一条。
// 作者 / hidden 前置条件与去重全部由 0028 的 public.appeal_create(...) 事务 RPC 完成。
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
import { validateAppealCreateInput } from "../_shared/validate.ts";

interface AppealCreateRpcResult {
  appeal_id?: unknown;
  status?: unknown;
}

export async function handleAppealCreate(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const user = await requireUser(req);
    const input = validateAppealCreateInput(await parseJsonObject(req));

    await enforceUserRateLimit("appeal-create", user.user.id, 10, 3_600);

    const result = await dbRpc<AppealCreateRpcResult>("appeal_create", {
      p_appellant_id: user.user.id,
      p_target_type: input.targetType,
      p_target_id: input.targetId,
      p_reason: input.reason,
    });

    if (
      typeof result?.appeal_id !== "string" || result.status !== "pending"
    ) {
      throw new AppError("UPSTREAM_ERROR");
    }

    return jsonSuccess(
      { appeal_id: result.appeal_id, status: "pending" },
      requestId,
      req,
    );
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

Deno.serve(handleAppealCreate);