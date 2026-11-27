// 电创导航 · 成员社区 Edge Functions
// upload-cancel：附件所有者主动取消；先删对象（404 忽略）再释放/结算，幂等。
// ready 附件按 deleting → 删对象 → deleted 的删除不变量收尾，避免丢对象键或重复扣配额。
// 依据：docs/contracts/member-community.md v1.2.0 §9.3、§11.2 第 4 步、§12.2 #9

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
import { dbRpc, dbSelectOne } from "../_shared/db.ts";
import { deleteObject, getOssConfig } from "../_shared/oss.ts";
import { validateAttachmentIdInput } from "../_shared/stage3_validate.ts";

interface AttachmentRow {
  id: string;
  owner_id: string;
  object_key: string;
  status: string;
}

export async function handleUploadCancel(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const { user } = await requireUser(req);
    const input = validateAttachmentIdInput(await parseJsonObject(req));

    const attachment = await dbSelectOne<AttachmentRow>("attachments", {
      select: "id,owner_id,object_key,status",
      filters: {
        id: `eq.${input.attachmentId}`,
        owner_id: `eq.${user.id}`,
      },
    });
    if (!attachment) throw new AppError("NOT_FOUND");
    if (attachment.status === "deleted") {
      return jsonSuccess({ status: "deleted" }, requestId, req);
    }

    const oss = getOssConfig();

    if (attachment.status === "ready") {
      await dbRpc("release_upload", {
        p_attachment_id: attachment.id,
        p_owner_id: user.id,
        p_target_status: "deleting",
      });
      await deleteObject(oss, attachment.object_key);
      await dbRpc("release_upload", {
        p_attachment_id: attachment.id,
        p_owner_id: user.id,
        p_target_status: "deleted",
      });
    } else {
      await deleteObject(oss, attachment.object_key);
      await dbRpc("release_upload", {
        p_attachment_id: attachment.id,
        p_owner_id: user.id,
        p_target_status: "deleted",
      });
    }

    return jsonSuccess({ status: "deleted" }, requestId, req);
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

Deno.serve(handleUploadCancel);