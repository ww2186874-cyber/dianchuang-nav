// 电创导航 · 成员社区 Edge Functions
// account-apply：Auth signUp 后提交/重交申请；业务写操作全部由 0013 的
// public.account_apply(...) 事务 RPC 一次完成（profile+profile_private 原子）。
// 依据：docs/contracts/member-community.md v1.1.4 §9.1、§10.2、§12.2 #1
//
// Edge 仍负责：JWT/Auth 用户校验、输入长度/类型、限流、CORS、统一错误；
// 数据库 RPC 再独立校验 Auth 用户存在、状态分支、approved 不降级、昵称唯一。
// 私密字段只写 profile_private，不返回、不记录；昵称公开。

import { AppError } from "../_shared/errors.ts";
import {
  handlePreflight,
  getRequestId,
  enforceAllowedOrigin,
  jsonSuccess,
  jsonError,
  parseJsonObject,
  requirePost,
} from "../_shared/http.ts";
import { requireUser } from "../_shared/auth.ts";
import { dbRpc } from "../_shared/db.ts";
import { enforceUserRateLimit } from "../_shared/ratelimit.ts";
import { validateApplyInput } from "../_shared/validate.ts";

interface ApplyRpcResult {
  status?: unknown;
}

export async function handleAccountApply(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const { user } = await requireUser(req);
    const input = validateApplyInput(await parseJsonObject(req));

    await enforceUserRateLimit("account-apply", user.id, 3, 86_400);

    // 单次 RPC；数据库函数在同一事务内完成所有校验与写入。
    const result = await dbRpc<ApplyRpcResult>("account_apply", {
      p_user_id: user.id,
      p_nickname: input.nickname,
      p_real_name: input.realName,
      p_student_id: input.studentId,
      p_apply_note: input.applyNote ?? null,
      p_contact: input.contact ?? null,
      p_apply_note_provided: input.applyNoteProvided,
      p_contact_provided: input.contactProvided,
    });

    if (result?.status !== "pending" && result?.status !== "approved") {
      throw new AppError("UPSTREAM_ERROR");
    }

    return jsonSuccess({ status: result.status }, requestId, req);
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

Deno.serve(handleAccountApply);
