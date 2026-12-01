// 电创导航 · 成员社区 Edge Functions
// admin-content-write：管理员内容写操作（软删除 / 批量隐藏）。
// 单条隐藏/恢复/精选仍走 admin-moderate；本函数只补 admin-moderate 未覆盖的写路径。
// 状态变化 + admin_actions 全部由 0026 的 public.admin_content_* 事务 RPC 完成。
// 依据：S83「管理台重构」、docs/contracts/member-community.md §7.9、§9.2、§12.2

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
import { validateAdminContentWriteInput } from "../_shared/validate.ts";

interface DeleteRpcResult {
  status?: unknown;
  changed?: unknown;
}

interface BulkHideRpcResult {
  hidden?: unknown;
  skipped?: unknown;
}

export async function handleAdminContentWrite(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const admin = await requireAdmin(req);
    const input = validateAdminContentWriteInput(await parseJsonObject(req));

    await enforceUserRateLimit("admin-content-write", admin.user.id, 120, 3_600);

    if (input.action === "delete") {
      const result = await dbRpc<DeleteRpcResult>("admin_content_delete", {
        p_actor_id: admin.user.id,
        p_post_id: input.postIds[0],
        p_reason: input.reason,
        p_request_id: requestId,
      });
      if (result?.status !== "deleted") throw new AppError("UPSTREAM_ERROR");
      return jsonSuccess(
        { status: "deleted", changed: result.changed === true },
        requestId,
        req,
      );
    }

    const result = await dbRpc<BulkHideRpcResult>("admin_content_bulk_hide", {
      p_actor_id: admin.user.id,
      p_post_ids: input.postIds,
      p_reason: input.reason,
      p_request_id: requestId,
    });
    if (
      typeof result?.hidden !== "number" || !Number.isInteger(result.hidden) ||
      typeof result?.skipped !== "number" || !Number.isInteger(result.skipped)
    ) {
      throw new AppError("UPSTREAM_ERROR");
    }
    return jsonSuccess(
      { hidden: result.hidden, skipped: result.skipped },
      requestId,
      req,
    );
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

Deno.serve(handleAdminContentWrite);