// 电创导航 · 成员社区 Edge Functions
// admin-password-reset：管理员四重实时校验 → Auth Admin generateLink(recovery)。
// 恢复链接只在本次响应中展示：不写数据库、不写审计 metadata、不写日志。
// 依据：docs/contracts/member-community.md v1.2.0 §7.9、§10.4、§12.2 #14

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
import {
  generateRecoveryLink,
  getAuthAdminUser,
} from "../_shared/admin_auth.ts";
import { dbInsertRow } from "../_shared/store.ts";
import { enforceUserRateLimit } from "../_shared/ratelimit.ts";
import {
  buildPasswordResetResponse,
  validateAdminPasswordResetInput,
} from "../_shared/stage3_validate.ts";

export async function handleAdminPasswordReset(
  req: Request,
): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const admin = await requireAdmin(req);
    const input = validateAdminPasswordResetInput(await parseJsonObject(req));
    await enforceUserRateLimit(
      "admin-password-reset",
      admin.user.id,
      120,
      3_600,
    );

    const target = await getAuthAdminUser(input.targetUserId);
    if (!target || typeof target.email !== "string" || !target.email) {
      throw new AppError("NOT_FOUND");
    }

    const { actionLink } = await generateRecoveryLink(
      target.email,
      input.redirectTo,
    );

    // 只记录动作与目标；链接本身不落库、不进 metadata。
    await dbInsertRow("admin_actions", {
      actor_user_id: admin.user.id,
      action: "password_reset_link",
      target_type: "profile",
      target_id: input.targetUserId,
      request_id: requestId,
      reason: null,
    }, "id");

    return jsonSuccess(
      buildPasswordResetResponse(actionLink),
      requestId,
      req,
    );
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

Deno.serve(handleAdminPasswordReset);