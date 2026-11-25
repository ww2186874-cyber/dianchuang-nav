// 电创导航 · 成员社区 Edge Functions
// admin-moderate：管理员实时四重校验后，hide/restore/feature/unfeature；
// 目标 post/comment；本阶段不实现 delete/attachment/OSS。
// 状态变化 + admin_actions 全部由 0014 的 public.admin_moderate(...) 事务 RPC 完成。
// 依据：docs/contracts/member-community.md v1.2.0 §7.9、§9.2、§12.2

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
import { validateAdminModerateInput } from "../_shared/validate.ts";

interface ModerateRpcResult {
  status?: unknown;
}

export async function handleAdminModerate(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const admin = await requireAdmin(req);
    const input = validateAdminModerateInput(await parseJsonObject(req));

    await enforceUserRateLimit("admin-moderate", admin.user.id, 120, 3_600);

    const result = await dbRpc<ModerateRpcResult>("admin_moderate", {
      p_actor_id: admin.user.id,
      p_target_type: input.targetType,
      p_target_id: input.targetId,
      p_action: input.action,
      p_reason: input.reason,
      p_request_id: requestId,
    });

    if (
      result?.status !== "published" &&
      result?.status !== "hidden" &&
      result?.status !== "draft"
    ) {
      throw new AppError("UPSTREAM_ERROR");
    }

    return jsonSuccess({ status: result.status }, requestId, req);
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

Deno.serve(handleAdminModerate);