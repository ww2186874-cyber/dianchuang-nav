// 电创导航 · 成员社区 Edge Functions
// admin-moderate：管理员实时四重校验后，hide/restore/feature/unfeature；
// 目标 post/comment/attachment；S140 起新增 attachment delete（C12：删对象+释放配额+审计）。
// 状态变化 + admin_actions 由 0014 的 admin_moderate / 0034 的附件删除 RPC 完成。
// 依据：docs/contracts/member-community.md v1.2.0 §7.9、§9.2、§11.6、§12.2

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
import { deleteObject, getOssConfig } from "../_shared/oss.ts";
import { enforceUserRateLimit } from "../_shared/ratelimit.ts";
import { validateAdminModerateInput } from "../_shared/validate.ts";

interface ModerateRpcResult {
  status?: unknown;
}

interface AttachmentBeginResult {
  status?: unknown;
  changed?: unknown;
  object_key?: unknown;
}

interface AttachmentFinishResult {
  status?: unknown;
  changed?: unknown;
  quota_released?: unknown;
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

    // C12：管理员删单个附件（含已发布帖附件/头像）。OSS 对象删除后才结算配额并写审计；
    // 中途失败保留 deleting，重试会重新走 begin→delete→finish（404 视为已删）。
    if (input.targetType === "attachment" && input.action === "delete") {
      const oss = getOssConfig();
      const begin = await dbRpc<AttachmentBeginResult>(
        "admin_attachment_begin_delete",
        {
          p_actor_id: admin.user.id,
          p_attachment_id: input.targetId,
          p_reason: input.reason,
          p_request_id: requestId,
        },
      );
      if (begin?.status === "deleted") {
        return jsonSuccess({
          status: "deleted",
          changed: false,
          removed_objects: 0,
          quota_released: false,
        }, requestId, req);
      }
      if (begin?.status !== "deleting" || typeof begin.object_key !== "string") {
        throw new AppError("UPSTREAM_ERROR");
      }

      try {
        await deleteObject(oss, begin.object_key);
      } catch {
        throw new AppError("UPSTREAM_ERROR");
      }

      const finish = await dbRpc<AttachmentFinishResult>(
        "admin_attachment_finish_delete",
        {
          p_actor_id: admin.user.id,
          p_attachment_id: input.targetId,
          p_reason: input.reason,
          p_request_id: requestId,
        },
      );
      if (finish?.status !== "deleted") {
        throw new AppError("UPSTREAM_ERROR");
      }

      return jsonSuccess({
        status: "deleted",
        changed: finish.changed === true,
        removed_objects: 1,
        quota_released: finish.quota_released === true,
      }, requestId, req);
    }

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