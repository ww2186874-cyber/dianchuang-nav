// 电创导航 · 成员社区 Edge Functions
// post-delete：本人草稿删除；按 §11.6 先处理全部附件，最后删帖，不依赖级联。
// ready → deleting → 删对象 → deleted（配额只扣一次）；failed/deleting 可重试；进行中上传 409。
// 依据：docs/contracts/member-community.md v1.2.0 §9.2、§11.6、§12.2 #6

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
import { dbDeleteRows } from "../_shared/store.ts";
import { dbRpc, dbSelectOne } from "../_shared/db.ts";
import { dbSelectAll } from "../_shared/read_all.ts";
import { deleteObject, getOssConfig } from "../_shared/oss.ts";
import { enforceUserRateLimit } from "../_shared/ratelimit.ts";
import {
  accountStatusError,
  validatePostDeleteInput,
} from "../_shared/stage3_validate.ts";

interface ProfileRow {
  id: string;
  status: string;
}

interface PostRow {
  id: string;
  author_id: string;
  status: string;
}

interface AttachmentRow {
  id: string;
  status: string;
  object_key: string;
}

export async function handlePostDelete(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const { user } = await requireUser(req);
    const input = validatePostDeleteInput(await parseJsonObject(req));

    const profile = await dbSelectOne<ProfileRow>("profiles", {
      select: "id,status",
      filters: { id: `eq.${user.id}` },
    });
    if (!profile) throw new AppError("FORBIDDEN");
    const statusError = accountStatusError(profile.status);
    if (statusError) throw new AppError(statusError);

    await enforceUserRateLimit("post-delete", user.id, 30, 3_600);
    await enforceUserRateLimit("post-delete-daily", user.id, 200, 86_400);

    const post = await dbSelectOne<PostRow>("posts", {
      select: "id,author_id,status",
      filters: { id: `eq.${input.postId}` },
    });
    if (!post) {
      return jsonSuccess({ status: "deleted", removed_objects: 0 }, requestId, req);
    }
    if (post.author_id !== user.id) throw new AppError("FORBIDDEN");
    if (post.status !== "draft") throw new AppError("STATE_CONFLICT");

    const attachments = await dbSelectAll<AttachmentRow>("attachments", {
      select: "id,status,object_key",
      filters: { post_id: `eq.${input.postId}` },
      order: "id.asc",
    });

    if (
      attachments.some((row) =>
        row.status === "reserved" || row.status === "uploading" ||
        row.status === "verifying"
      )
    ) {
      throw new AppError("STATE_CONFLICT");
    }

    const oss = attachments.some((row) => row.status !== "deleted")
      ? getOssConfig()
      : null;
    let removedObjects = 0;
    let failed = false;

    for (const attachment of attachments) {
      if (attachment.status === "deleted") continue;
      try {
        if (attachment.status === "ready") {
          await dbRpc("release_upload", {
            p_attachment_id: attachment.id,
            p_owner_id: user.id,
            p_target_status: "deleting",
          });
        }
        if (!oss) throw new AppError("INTERNAL");
        await deleteObject(oss, attachment.object_key);
        removedObjects += 1;
        await dbRpc("release_upload", {
          p_attachment_id: attachment.id,
          p_owner_id: user.id,
          p_target_status: "deleted",
        });
      } catch (error) {
        if (error instanceof AppError && error.code === "INTERNAL") throw error;
        failed = true;
      }
    }

    if (failed) throw new AppError("UPSTREAM_ERROR");

    // 所有附件都已 deleted；条件删帖避免误删已并发发布的帖子。
    const deleted = await dbDeleteRows<{ id: string }>("posts", {
      id: `eq.${input.postId}`,
      status: "eq.draft",
    }, "id");

    if (deleted.length === 0) {
      const current = await dbSelectOne<PostRow>("posts", {
        select: "id,author_id,status",
        filters: { id: `eq.${input.postId}` },
      });
      if (!current) {
        return jsonSuccess(
          { status: "deleted", removed_objects: removedObjects },
          requestId,
          req,
        );
      }
      throw new AppError("STATE_CONFLICT");
    }

    return jsonSuccess(
      { status: "deleted", removed_objects: removedObjects },
      requestId,
      req,
    );
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

Deno.serve(handlePostDelete);