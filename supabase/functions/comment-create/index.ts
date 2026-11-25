// 电创导航 · 成员社区 Edge Functions
// comment-create：approved 成员对当前 published 且作者 approved 的帖子发布平铺评论。
// 状态/作者/父子关系校验与写入全部由 0014 的 public.comment_create(...) RPC 完成。
// 依据：docs/contracts/member-community.md v1.2.0 §7.8、§9.4、§12.2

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
import { dbRpc } from "../_shared/db.ts";
import { enforceUserRateLimit } from "../_shared/ratelimit.ts";
import { validateCommentCreateInput } from "../_shared/validate.ts";

interface CommentRpcResult {
  comment?: {
    id?: unknown;
    created_at?: unknown;
  } | null;
}

export async function handleCommentCreate(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const { user } = await requireUser(req);
    const input = validateCommentCreateInput(await parseJsonObject(req));

    // 每小时 10 次/天 100 次；只按用户维度，不使用原始 IP。
    await enforceUserRateLimit("comment-create-minute", user.id, 10, 60);
    await enforceUserRateLimit("comment-create-day", user.id, 100, 86_400);

    const result = await dbRpc<CommentRpcResult>("comment_create", {
      p_actor_id: user.id,
      p_post_id: input.postId,
      p_body: input.body,
    });

    const comment = result?.comment;
    if (!comment || typeof comment.id !== "string") {
      throw new AppError("UPSTREAM_ERROR");
    }

    return jsonSuccess({
      comment: {
        id: comment.id,
        created_at: comment.created_at ?? null,
      },
    }, requestId, req);
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

Deno.serve(handleCommentCreate);