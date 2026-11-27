// 电创导航 · 成员社区 Edge Functions
// account-delete：本人注销 / 管理员代删；profiles.status='deleting' → 全部附件对象逐删
// → 全部 deleted 后才删 Auth 用户；失败保留 deleting 与 object_key 供重试。
// 依据：docs/contracts/member-community.md v1.2.0 §3.4、§7.9、§9.1、§11.6、§12.2 #15
//
// 说明：管理员目标是本端点的保守禁区。最后一名管理员保护要求同一事务内
// 全局 advisory lock + Auth/Profile 计数（§7.9）；当前阶段没有对应 RPC，
// 因此这里拒绝任何管理员账号注销，而不是用非原子计数冒险删掉最后管理员。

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
import { isAdminUser, requireAdmin, requireUser } from "../_shared/auth.ts";
import {
  deleteAuthAdminUser,
  getAuthAdminUser,
  isAdminMetadata,
} from "../_shared/admin_auth.ts";
import { dbRpc, dbSelectOne } from "../_shared/db.ts";
import { dbSelectAll } from "../_shared/read_all.ts";
import { dbDeleteRows, dbInsertRow, dbUpdateRows } from "../_shared/store.ts";
import { deleteObject, getOssConfig } from "../_shared/oss.ts";
import { enforceUserRateLimit } from "../_shared/ratelimit.ts";
import { validateAccountDeleteInput } from "../_shared/stage3_validate.ts";

interface ProfileRow {
  id: string;
  status: string;
}

interface AttachmentRow {
  id: string;
  object_key: string;
  status: string;
}

export async function handleAccountDelete(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const { user } = await requireUser(req);
    const input = validateAccountDeleteInput(await parseJsonObject(req));
    const targetUserId = input.targetUserId ?? user.id;
    const selfDelete = targetUserId === user.id;

    if (selfDelete) {
      if (isAdminUser(user)) throw new AppError("FORBIDDEN");
      await enforceUserRateLimit("account-delete", user.id, 3, 86_400);
    } else {
      await requireAdmin(req);
      await enforceUserRateLimit("account-delete-admin", user.id, 120, 3_600);
    }

    const targetAuth = selfDelete
      ? user
      : await getAuthAdminUser(targetUserId);
    if (!selfDelete && isAdminMetadata(targetAuth)) {
      throw new AppError("FORBIDDEN");
    }

    const profile = await dbSelectOne<ProfileRow>("profiles", {
      select: "id,status",
      filters: { id: `eq.${targetUserId}` },
    });

    if (!profile && !targetAuth) {
      return jsonSuccess(
        { status: "deleted", removed_objects: 0 },
        requestId,
        req,
      );
    }

    const existing = await dbSelectAll<AttachmentRow>("attachments", {
      select: "id,status,object_key",
      filters: {
        owner_id: `eq.${targetUserId}`,
        status: "neq.deleted",
      },
      order: "id.asc",
    });
    const oss = existing.length > 0 ? getOssConfig() : null;

    if (profile && profile.status !== "deleting") {
      await dbUpdateRows<ProfileRow>("profiles", {
        id: `eq.${targetUserId}`,
      }, { status: "deleting" }, "id,status");
    }

    // 进行中的上传先释放 reserved；随后统一置 deleting，保留 object_key 与
    // quota_settled 原值，待对象删除成功后再由 release_upload 结算。
    for (const attachment of existing) {
      if (
        attachment.status === "reserved" ||
        attachment.status === "uploading" ||
        attachment.status === "verifying"
      ) {
        await releaseUploadOrUpstream({
          attachmentId: attachment.id,
          ownerId: targetUserId,
          targetStatus: "failed",
        });
      }
    }

    const marked = await dbUpdateRows<AttachmentRow>("attachments", {
      owner_id: `eq.${targetUserId}`,
      status: "neq.deleted",
    }, {
      status: "deleting",
      upload_expires_at: null,
    }, "id,object_key,status");

    let removedObjects = 0;
    let failed = false;
    for (const attachment of marked) {
      try {
        if (!oss) throw new AppError("INTERNAL");
        await deleteObject(oss, attachment.object_key);
        removedObjects += 1;
        await dbRpc("release_upload", {
          p_attachment_id: attachment.id,
          p_owner_id: targetUserId,
          p_target_status: "deleted",
        });
      } catch {
        failed = true;
      }
    }

    if (failed) throw new AppError("UPSTREAM_ERROR");

    const remaining = await dbSelectAll<{ id: string }>("attachments", {
      select: "id",
      filters: {
        owner_id: `eq.${targetUserId}`,
        status: "neq.deleted",
      },
      order: "id.asc",
    });
    if (remaining.length > 0) throw new AppError("UPSTREAM_ERROR");

    const authDeleted = await deleteAuthAdminUser(targetUserId);
    if (!authDeleted && profile) {
      // Auth 已不存在但 profile 仍在：补做行删除（触发器会再次校验附件全 deleted）。
      await dbDeleteRows<{ id: string }>(
        "profiles",
        { id: `eq.${targetUserId}` },
        "id",
      );
    }

    await dbInsertRow("admin_actions", {
      actor_user_id: selfDelete ? null : user.id,
      action: "account_delete",
      target_type: "profile",
      target_id: targetUserId,
      request_id: requestId,
      reason: selfDelete ? "本人注销" : "管理员代删",
      metadata: { removed_objects: removedObjects },
    }, "id");

    return jsonSuccess({
      status: "deleted",
      removed_objects: removedObjects,
    }, requestId, req);
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

/**
 * 删除闭环中的配额/预留释放失败属于上游清理失败（§11.6），
 * 不把 DB 的 INTERNAL 直接回吐成 500；状态守卫冲突仍保留 409。
 */
async function releaseUploadOrUpstream(
  input: {
    attachmentId: string;
    ownerId: string;
    targetStatus: "failed" | "deleting" | "deleted";
  },
): Promise<void> {
  try {
    await dbRpc("release_upload", {
      p_attachment_id: input.attachmentId,
      p_owner_id: input.ownerId,
      p_target_status: input.targetStatus,
    });
  } catch (error) {
    if (error instanceof AppError && error.code === "INTERNAL") {
      throw new AppError("UPSTREAM_ERROR");
    }
    throw error;
  }
}

Deno.serve(handleAccountDelete);