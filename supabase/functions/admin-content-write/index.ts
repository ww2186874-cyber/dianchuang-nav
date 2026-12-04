// 电创导航 · 成员社区 Edge Functions
// admin-content-write：管理员内容写操作（软删除 / 批量隐藏 / S140 硬删除 purge）。
// 单条隐藏/恢复/精选仍走 admin-moderate；本函数补 admin-moderate 未覆盖的写路径。
// 状态变化 + admin_actions 由 0026 的 admin_content_* / 0034 的 purge RPC 完成。
// 依据：S83「管理台重构」、docs/contracts/member-community.md §7.9、§9.2、§11.6、§12.2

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
import { dbSelectAll } from "../_shared/read_all.ts";
import { deleteObject, getOssConfig } from "../_shared/oss.ts";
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

interface PurgeBeginResult {
  status?: unknown;
  changed?: unknown;
  from_status?: unknown;
}

interface AttachmentRow {
  id: string;
  owner_id: string;
  object_key: string;
  status: string;
}

interface AttachmentFinishResult {
  status?: unknown;
  changed?: unknown;
}

interface PurgeFinishResult {
  status?: unknown;
  changed?: unknown;
  attachments_removed?: unknown;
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

    // T21：硬删除帖子（保留 admin_actions；附件对象逐个删除后释放配额并写 attachment_delete）。
    if (input.action === "purge") {
      const postId = input.postIds[0];
      const begin = await dbRpc<PurgeBeginResult>("admin_post_purge_begin", {
        p_actor_id: admin.user.id,
        p_post_id: postId,
        p_reason: input.reason,
        p_request_id: requestId,
      });
      if (begin?.status !== "deleted") throw new AppError("UPSTREAM_ERROR");

      const attachments = await dbSelectAll<AttachmentRow>("attachments", {
        select: "id,owner_id,object_key,status",
        filters: { post_id: `eq.${postId}`, status: "neq.deleted" },
        order: "id.asc",
      });
      const oss = attachments.length > 0 ? getOssConfig() : null;
      let removedObjects = 0;

      for (const attachment of attachments) {
        if (!oss) throw new AppError("INTERNAL");
        try {
          await deleteObject(oss, attachment.object_key);
        } catch {
          throw new AppError("UPSTREAM_ERROR");
        }
        const finish = await dbRpc<AttachmentFinishResult>(
          "admin_attachment_finish_delete",
          {
            p_actor_id: admin.user.id,
            p_attachment_id: attachment.id,
            p_reason: input.reason,
            p_request_id: requestId,
          },
        );
        if (finish?.status !== "deleted") {
          throw new AppError("UPSTREAM_ERROR");
        }
        removedObjects += 1;
      }

      const finishPost = await dbRpc<PurgeFinishResult>(
        "admin_post_purge_finish",
        {
          p_actor_id: admin.user.id,
          p_post_id: postId,
          p_reason: input.reason,
          p_request_id: requestId,
          p_from_status: typeof begin.from_status === "string"
            ? begin.from_status
            : null,
        },
      );
      if (finishPost?.status !== "deleted") {
        throw new AppError("UPSTREAM_ERROR");
      }

      return jsonSuccess({
        status: "deleted",
        changed: finishPost.changed === true,
        removed_objects: removedObjects,
        attachments_removed:
          typeof finishPost.attachments_removed === "number"
            ? finishPost.attachments_removed
            : removedObjects,
      }, requestId, req);
    }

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