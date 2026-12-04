// 电创导航 · 成员社区 Edge Functions
// upload-complete：条件更新取得核验权 → HEAD Content-Length → magic bytes（ZIP 尾部窗口）
// → 写正式 verified/verification_method → commit_upload 结算。
// 失败时删对象、释放预留并返回 UPLOAD_VERIFY_FAILED。
// 依据：docs/contracts/member-community.md v1.2.0 §9.3、§11.2、§11.3、§12.2 #8；S137 / T16

import { AppError } from "../_shared/errors.ts";
import {
  isMagicBytesValid,
  type UploadMimeType,
  ZIP_TAIL_WINDOW_BYTES,
} from "../_shared/attachment_policy.ts";
import {
  deleteObject,
  getOssConfig,
  headObject,
  readRange,
  type OssConfig,
} from "../_shared/oss.ts";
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
import { dbUpdateRows } from "../_shared/store.ts";
import { enforceUserRateLimit } from "../_shared/ratelimit.ts";
import {
  accountStatusError,
  validateAttachmentIdInput,
} from "../_shared/stage3_validate.ts";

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
  quota_settled: boolean;
  status: string;
  verified?: boolean;
  verification_method?: string | null;
}

interface CommitRpcResult {
  attachment?: AttachmentRow;
  replaced_avatar_ids?: unknown;
}

const HEAD_PROBE_TIMEOUT_MS = 5_000;
const RANGE_TIMEOUT_MS = 5_000;

export async function handleUploadComplete(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const { user } = await requireUser(req);
    const input = validateAttachmentIdInput(await parseJsonObject(req));

    const profile = await dbSelectOne<ProfileRow>("profiles", {
      select: "id,status",
      filters: { id: `eq.${user.id}` },
    });
    if (!profile) throw new AppError("FORBIDDEN");
    const statusError = accountStatusError(profile.status);
    if (statusError) throw new AppError(statusError);

    await enforceUserRateLimit("upload-complete", user.id, 60, 3_600);

    // OSS 配置缺失必须在取得核验权之前失败，避免行卡在 verifying。
    const oss = getOssConfig();

    const updated = await dbUpdateRows<AttachmentRow>("attachments", {
      id: `eq.${input.attachmentId}`,
      owner_id: `eq.${user.id}`,
      status: "eq.uploading",
    }, { status: "verifying" }, [
      "id",
      "owner_id",
      "post_id",
      "kind",
      "object_key",
      "file_name",
      "mime_type",
      "size_bytes",
      "quota_settled",
      "status",
    ].join(","));

    let attachment: AttachmentRow;
    if (updated.length === 1) {
      attachment = updated[0];
    } else {
      const current = await dbSelectOne<AttachmentRow>("attachments", {
        select:
          "id,owner_id,post_id,kind,object_key,file_name,mime_type,size_bytes,quota_settled,status,verified",
        filters: {
          id: `eq.${input.attachmentId}`,
          owner_id: `eq.${user.id}`,
        },
      });
      if (!current) throw new AppError("NOT_FOUND");
      if (current.status === "ready") {
        return jsonSuccess({
          status: "ready",
          size_bytes: current.size_bytes,
          mime_type: current.mime_type,
          verified: current.verified === true,
        }, requestId, req);
      }
      throw new AppError("STATE_CONFLICT");
    }

    let headBytes = new Uint8Array();
    let tailBytes = new Uint8Array();
    let verified = true;
    try {
            const head = await headObject(
        oss,
        attachment.object_key,
        HEAD_PROBE_TIMEOUT_MS,
      );
      if (!head || head.contentLength !== attachment.size_bytes) {
        await failVerification(oss, attachment, user.id);
        throw new AppError("UPLOAD_VERIFY_FAILED");
      }

      headBytes = await readRange(
        oss,
        attachment.object_key,
        "bytes=0-1023",
        RANGE_TIMEOUT_MS,
      ) ?? new Uint8Array();
      if (!headBytes.length) {
        await failVerification(oss, attachment, user.id);
        throw new AppError("UPLOAD_VERIFY_FAILED");
      }

      /* ZIP 容器类（zip / 3mf / fcstd / zip 版 amf）需要尾部窗口复核 EOCD */
      if (
        attachment.mime_type === "application/zip" ||
        attachment.mime_type === "model/3mf" ||
        attachment.mime_type === "application/x-freecad" ||
        attachment.mime_type === "application/x-amf"
      ) {
        tailBytes = await readRange(
          oss,
          attachment.object_key,
          `bytes=-${ZIP_TAIL_WINDOW_BYTES}`,
          RANGE_TIMEOUT_MS,
        ) ?? new Uint8Array();
      }

      if (
        !isMagicBytesValid(
          attachment.mime_type as UploadMimeType,
          headBytes,
          tailBytes,
          attachment.size_bytes,
        )
      ) {
        await failVerification(oss, attachment, user.id);
        throw new AppError("UPLOAD_VERIFY_FAILED");
      }
    } catch (error) {
      if (error instanceof AppError && error.code === "UPLOAD_VERIFY_FAILED") {
        throw error;
      }
      // 跨国 HEAD/小 Range 超时或网络错误：PostPolicy 已锁定 key/size/content-type，
      // 降级为 ready + 未二次校验；绝不跳过客户端已真实 201 上传的前提。
      verified = false;
    }

    // 正式核验标记：取得核验权后、结算前写入。ready 行因此必有 verification_method；
    // K6 已接受边界保留：HEAD/Range 网络抖动时 verified=false + degraded_upstream，仍按
    // PostPolicy 锁定的 key/size/Content-Type 放行，不再借用 declared_sha256 哨兵。
    const marked = await dbUpdateRows<{ id: string }>("attachments", {
      id: `eq.${attachment.id}`,
      owner_id: `eq.${user.id}`,
      status: "eq.verifying",
    }, {
      verified,
      verification_method: verified ? "head_range" : "degraded_upstream",
    }, "id");
    if (marked.length !== 1) throw new AppError("STATE_CONFLICT");

    const committed = await dbRpc<CommitRpcResult>("commit_upload", {
      p_attachment_id: attachment.id,
      p_owner_id: user.id,
    });
    const ready = committed?.attachment;
    if (!ready || ready.status !== "ready" || !ready.quota_settled) {
      throw new AppError("INTERNAL");
    }

    // 头像替换：旧对象先删、再结算 deleting→deleted；失败留给 cleanup 重试。
    await cleanupReplacedAvatars(committed, user.id, oss);

    return jsonSuccess({
      status: "ready",
      size_bytes: ready.size_bytes,
      mime_type: ready.mime_type,
      verified: typeof ready.verified === "boolean" ? ready.verified : verified,
    }, requestId, req);
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

async function failVerification(
  oss: OssConfig,
  attachment: AttachmentRow,
  userId: string,
): Promise<void> {
  try {
    await deleteObject(oss, attachment.object_key);
  } catch {
    // 删除失败时保留 failed 行与对象键，cleanup 会重试。
  }
  await releaseFailed(attachment, userId);
}

async function releaseFailed(
  attachment: AttachmentRow,
  userId: string,
): Promise<void> {
  await dbRpc("release_upload", {
    p_attachment_id: attachment.id,
    p_owner_id: userId,
    p_target_status: "failed",
  });
}

async function cleanupReplacedAvatars(
  committed: CommitRpcResult,
  userId: string,
  oss: OssConfig,
): Promise<void> {
  const ids = Array.isArray(committed.replaced_avatar_ids)
    ? committed.replaced_avatar_ids.filter((value): value is string =>
      typeof value === "string"
    )
    : [];

  for (const id of ids) {
    try {
      const row = await dbSelectOne<{
        id: string;
        object_key: string;
        status: string;
      }>("attachments", {
        select: "id,object_key,status",
        filters: { id: `eq.${id}`, owner_id: `eq.${userId}` },
      });
      if (!row || row.status !== "deleting") continue;
      await deleteObject(oss, row.object_key);
      await dbRpc("release_upload", {
        p_attachment_id: row.id,
        p_owner_id: userId,
        p_target_status: "deleted",
      });
    } catch {
      // 保持 deleting，由 cleanup 重试；不阻塞新头像已成功的结果。
    }
  }
}

Deno.serve(handleUploadComplete);
