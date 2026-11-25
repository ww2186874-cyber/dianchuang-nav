// 电创导航 · 成员社区 Edge Functions
// post-mutation：本人 approved 的 draft→published / published→draft 撤回。
// 业务状态迁移全部由 0014 的 public.post_mutation(...) 事务 RPC 完成。
// 依据：docs/contracts/member-community.md v1.2.0 §9.2、§10.4、§12.2
//
// Edge 只负责 JWT、输入、限流、CORS、统一错误；不写 posts、不做人工预审。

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
import { validatePostMutationInput } from "../_shared/validate.ts";

interface MutationRpcResult {
  status?: unknown;
  published_at?: unknown;
}

export async function handlePostMutation(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const { user } = await requireUser(req);
    const input = validatePostMutationInput(await parseJsonObject(req));

    await enforceUserRateLimit("post-mutation", user.id, 20, 3_600);

    const result = await dbRpc<MutationRpcResult>("post_mutation", {
      p_actor_id: user.id,
      p_post_id: input.postId,
      p_action: input.action,
    });

    const expected = input.action === "publish" ? "published" : "draft";
    if (result?.status !== expected) throw new AppError("UPSTREAM_ERROR");

    return jsonSuccess({
      status: result.status,
      published_at: result.published_at ?? null,
    }, requestId, req);
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

Deno.serve(handlePostMutation);