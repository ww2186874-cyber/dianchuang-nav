// 电创导航 · 成员社区 Edge Functions
// upload-init：获批成员校验 → 配额预留（0012 reserve_upload）→ OSS PostPolicy。
// 重签只读同一附件行，不重复调用 reserve_upload、不重复预留。
// 依据：docs/contracts/member-community.md v1.2.0 §7.12.1、§11.2、§12.2 #7、§14.4

import { AppError } from "../_shared/errors.ts";
import {
  buildObjectKey,
  type UploadMimeType,
  validateUploadInitInput,
} from "../_shared/attachment_policy.ts";
import { getOssConfig, createPostPolicy } from "../_shared/oss.ts";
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
import { enforceUserRateLimit } from "../_shared/ratelimit.ts";
import { accountStatusError } from "../_shared/stage3_validate.ts";

interface ProfileRow {
  id: string;
  status: string;
}

interface AttachmentRow {
  id: string;
  owner_id: string;
  post_id: string | null;
  kind: string;
  object_key: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  status: string;
  upload_expires_at: string | null;
}

interface ReserveRpcResult {
  attachment?: AttachmentRow;
}

export async function handleUploadInit(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const { user } = await requireUser(req);
    const input = validateUploadInitInput(await parseJsonObject(req));

    const profile = await dbSelectOne<ProfileRow>("profiles", {
      select: "id,status",
      filters: { id: `eq.${user.id}` },
    });
    if (!profile) throw new AppError("FORBIDDEN");
    const statusError = accountStatusError(profile.status);
    if (statusError) throw new AppError(statusError);

    await enforceUserRateLimit("upload-init", user.id, 30, 3_600);
    await enforceUserRateLimit("upload-init-daily", user.id, 200, 86_400);

    // 配置失败必须发生在预留之前，避免留下无 policy 的预留行。
    const oss = getOssConfig();

    let attachment: AttachmentRow;
    if (input.attachmentId) {
      const existing = await dbSelectOne<AttachmentRow>("attachments", {
        select:
          "id,owner_id,post_id,kind,object_key,file_name,mime_type,size_bytes,status,upload_expires_at",
        filters: {
          id: `eq.${input.attachmentId}`,
          owner_id: `eq.${user.id}`,
        },
      });
      if (!existing) throw new AppError("NOT_FOUND");
      if (
        existing.status !== "uploading" || !existing.upload_expires_at ||
        Date.parse(existing.upload_expires_at) <= Date.now()
      ) {
        throw new AppError("STATE_CONFLICT");
      }
      if (
        existing.kind !== input.kind || existing.post_id !== input.postId ||
        existing.mime_type !== input.mimeType ||
        existing.size_bytes !== input.sizeBytes ||
        existing.file_name !== input.fileName
      ) {
        throw new AppError("VALIDATION_FAILED");
      }
      attachment = existing;
    } else {
      // 0012 的 reserve_upload 不接受 attachment_id，行 ID 由数据库生成；
      // 对象键第二段使用服务端生成的不可猜 UUID（0005 仅约束第一段=owner）。
      // 因此不在这里回写 object_key，避免把预留与额外 DB 写拆成两步。
      const objectKey = buildObjectKey(
        user.id,
        crypto.randomUUID(),
        input.mimeType,
      );
      const reserved = await dbRpc<ReserveRpcResult>("reserve_upload", {
        p_owner_id: user.id,
        p_post_id: input.postId,
        p_kind: input.kind,
        p_object_key: objectKey,
        p_file_name: input.fileName,
        p_mime_type: input.mimeType,
        p_size_bytes: input.sizeBytes,
        p_declared_sha256: null,
      });
      if (!reserved?.attachment?.id || !reserved.attachment.object_key) {
        throw new AppError("UPSTREAM_ERROR");
      }
      attachment = reserved.attachment;
    }

    let policy: ReturnType<typeof createPostPolicy>;
    try {
      policy = createPostPolicy(
        oss,
        attachment.object_key,
        attachment.mime_type as UploadMimeType,
        attachment.size_bytes,
      );
    } catch (error) {
      if (!input.attachmentId) {
        try {
          await dbRpc("release_upload", {
            p_attachment_id: attachment.id,
            p_owner_id: user.id,
            p_target_status: "failed",
          });
        } catch {
          // 预留留待 cleanup 收敛，不把清理异常覆盖原始错误。
        }
      }
      throw error;
    }

    return jsonSuccess({
      attachment_id: attachment.id,
      object_key: attachment.object_key,
      upload: {
        host: policy.host,
        policy: policy.policy,
        OSSAccessKeyId: policy.OSSAccessKeyId,
        signature: policy.signature,
        key: policy.key,
        success_action_status: policy.success_action_status,
      },
      expires_at: policy.expires_at,
    }, requestId, req);
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

Deno.serve(handleUploadInit);