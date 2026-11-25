// 电创导航 · 成员社区 Edge Functions
// post-update-published：本人 approved 编辑自己的 published 内容。
// 业务校验/写入/附件关联检查全部由 0014 的 public.post_update_published(...) RPC 完成。
// 本阶段无 OSS：帖子存在未删除附件且关联变化时，RPC 返回 STATE_CONFLICT。
// 依据：docs/contracts/member-community.md v1.2.0 §9.2、§11.6、§12.2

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
import { validatePostUpdateInput } from "../_shared/validate.ts";

interface UpdateRpcResult {
  status?: unknown;
  updated_at?: unknown;
}

export async function handlePostUpdatePublished(
  req: Request,
): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const { user } = await requireUser(req);
    const input = validatePostUpdateInput(await parseJsonObject(req));

    await enforceUserRateLimit("post-update-published", user.id, 30, 3_600);

    const result = await dbRpc<UpdateRpcResult>("post_update_published", {
      p_actor_id: user.id,
      p_post_id: input.postId,
      p_title: input.title,
      p_summary: input.summary,
      p_details: input.details,
      p_attachment_ids: input.attachmentIds,
    });

    if (result?.status !== "published") {
      throw new AppError("UPSTREAM_ERROR");
    }

    return jsonSuccess({
      status: "published",
      updated_at: result.updated_at ?? null,
    }, requestId, req);
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

Deno.serve(handlePostUpdatePublished);