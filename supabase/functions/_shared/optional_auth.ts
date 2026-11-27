// 电创导航 · 成员社区 Edge Functions
// 可选身份：attachment-download-url 的 verify_jwt=false，但登录用户仍按 uid 判定。
// 无 token / token 无效 / Auth 不可达时按匿名处理；不写日志。

import { fetchAuthUser, type AuthUser } from "./auth.ts";

export async function optionalAuthUser(req: Request): Promise<AuthUser | null> {
  const header = req.headers.get("authorization")?.trim() ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice("bearer ".length).trim();
  if (!token) return null;
  try {
    return await fetchAuthUser(token);
  } catch {
    return null;
  }
}