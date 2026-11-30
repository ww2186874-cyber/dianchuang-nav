// 电创导航 · 成员社区 Edge Functions
// attachment-download-url：匿名可调用；函数内实时复核附件可见性并签发 120 秒单对象 URL。
// 不返回 object_key / AK Secret；不可见统一 NOT_FOUND（防枚举）。
// 依据：docs/contracts/member-community.md v1.2.0 §8.4、§12.1、§14.5

import { AppError } from "../_shared/errors.ts";
import {
  buildDownloadDisposition,
  isAttachmentDownloadAllowed,
} from "../_shared/attachment_policy.ts";
import {
  enforceAllowedOrigin,
  getRequestId,
  handlePreflight,
  jsonError,
  jsonSuccess,
  parseJsonObject,
  requirePost,
} from "../_shared/http.ts";
import { isAdminUser } from "../_shared/auth.ts";
import { optionalAuthUser } from "../_shared/optional_auth.ts";
import { dbSelectOne } from "../_shared/db.ts";
import { enforceUserRateLimit } from "../_shared/ratelimit.ts";
import { enforceAnonymousRateLimit } from "../_shared/anon_ratelimit.ts";
import { getClientIp } from "../_shared/security.ts";
import {
  validateAttachmentIdInput,
  DOWNLOAD_URL_TTL_SECONDS,
} from "../_shared/stage3_validate.ts";
import { getOssConfig, signDownloadUrl } from "../_shared/oss.ts";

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
}

interface ProfileRow {
  id: string;
  status: string;
}

interface PostRow {
  id: string;
  status: string;
  author_id: string;
}

export async function handleAttachmentDownloadUrl(
  req: Request,
): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const viewer = await optionalAuthUser(req);
    const input = validateAttachmentIdInput(await parseJsonObject(req));

    if (viewer) {
      await enforceUserRateLimit("attachment-download", viewer.id, 60, 3_600);
    } else {
      await enforceAnonymousRateLimit(
        "attachment-download-anon",
        getClientIp(req),
        20,
        3_600,
      );
    }

    const attachment = await dbSelectOne<AttachmentRow>("attachments", {
      select:
        "id,owner_id,post_id,kind,object_key,file_name,mime_type,size_bytes,status",
      filters: { id: `eq.${input.attachmentId}` },
    });
    if (!attachment) throw new AppError("NOT_FOUND");

    const owner = await dbSelectOne<ProfileRow>("profiles", {
      select: "id,status",
      filters: { id: `eq.${attachment.owner_id}` },
    });

    let postStatus: string | null = null;
    let postAuthorStatus: string | null = null;
    if (attachment.post_id) {
      const post = await dbSelectOne<PostRow>("posts", {
        select: "id,status,author_id",
        filters: { id: `eq.${attachment.post_id}` },
      });
      if (post) {
        postStatus = post.status;
        const author = await dbSelectOne<ProfileRow>("profiles", {
          select: "id,status",
          filters: { id: `eq.${post.author_id}` },
        });
        postAuthorStatus = author?.status ?? null;
      }
    }

    let viewerIsApprovedAdmin = false;
    if (viewer && isAdminUser(viewer)) {
      const viewerProfile = await dbSelectOne<ProfileRow>("profiles", {
        select: "id,status",
        filters: { id: `eq.${viewer.id}` },
      });
      viewerIsApprovedAdmin = viewerProfile?.status === "approved";
    }

    const allowed = isAttachmentDownloadAllowed({
      kind: attachment.kind as "post_file" | "avatar",
      status: attachment.status,
      ownerId: attachment.owner_id,
      ownerStatus: owner?.status ?? null,
      postStatus,
      postAuthorStatus,
      viewerId: viewer?.id ?? null,
      viewerIsApprovedAdmin,
    });
    if (!allowed) throw new AppError("NOT_FOUND");

    /* 工具 HTML：对象存储的 Content-Type 已由 PostPolicy 锁定为 text/html；
       OSS 对已设置 Content-Type 的对象拒绝 response-content-type 覆盖
       （实测 400 InvalidRequest: Can not override response header on content-type），
       因此这里只重签 disposition=inline，让浏览器内联渲染而不是下载。 */
    const isHtml = attachment.mime_type === "text/html";
    const disposition = isHtml
      ? "inline"
      : buildDownloadDisposition(attachment.mime_type, attachment.file_name);
    const signed = signDownloadUrl(getOssConfig(), {
      key: attachment.object_key,
      ttlSeconds: DOWNLOAD_URL_TTL_SECONDS,
      disposition,
    });

    return jsonSuccess({
      url: signed.url,
      expires_at: signed.expires_at,
      filename: attachment.file_name,
      content_type: attachment.mime_type,
      disposition,
    }, requestId, req);
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

Deno.serve(handleAttachmentDownloadUrl);