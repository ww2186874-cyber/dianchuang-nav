// 电创导航 · 成员社区 Edge Functions
// 只限服务端的 Auth Admin API 调用（account-delete / admin-password-reset）。
// service_role 只从环境变量读取；不返回/记录邮箱、令牌、恢复链接。

import { AppError } from "./errors.ts";
import { getSupabaseConfig } from "./config.ts";

export interface AdminAuthUser {
  id: string;
  email?: string | null;
  app_metadata?: Record<string, unknown> | null;
}

export async function getAuthAdminUser(
  userId: string,
): Promise<AdminAuthUser | null> {
  const res = await fetch(
    `${getSupabaseConfig().url}/auth/v1/admin/users/${userId}`,
    { method: "GET", headers: serviceHeaders() },
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new AppError("UPSTREAM_ERROR");
  const payload = await res.json() as { user?: AdminAuthUser } | AdminAuthUser;
  const user = "user" in payload && payload.user ? payload.user : payload;
  if (!user || typeof (user as AdminAuthUser).id !== "string") {
    throw new AppError("UPSTREAM_ERROR");
  }
  return user as AdminAuthUser;
}

export async function generateRecoveryLink(
  email: string,
  redirectTo?: string,
): Promise<{ actionLink: string }> {
  const res = await fetch(
    `${getSupabaseConfig().url}/auth/v1/admin/generate_link`,
    {
      method: "POST",
      headers: {
        ...serviceHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        type: "recovery",
        email,
        // T55 实证：Auth 只认顶层 redirect_to；options.redirectTo 会被忽略。
        ...(redirectTo ? { redirect_to: redirectTo } : {}),
      }),
    },
  );
  if (res.status === 404) throw new AppError("NOT_FOUND");
  if (!res.ok) throw new AppError("UPSTREAM_ERROR");
  const payload = await res.json() as { action_link?: unknown };
  if (typeof payload.action_link !== "string" || !payload.action_link) {
    throw new AppError("UPSTREAM_ERROR");
  }
  return { actionLink: payload.action_link };
}

/** true = 已删除；false = Auth 用户本就不存在。 */
export async function deleteAuthAdminUser(userId: string): Promise<boolean> {
  const res = await fetch(
    `${getSupabaseConfig().url}/auth/v1/admin/users/${userId}`,
    { method: "DELETE", headers: serviceHeaders() },
  );
  if (res.status === 404) return false;
  if (!res.ok) throw new AppError("UPSTREAM_ERROR");
  return true;
}

export function isAdminMetadata(user: AdminAuthUser | null): boolean {
  return user?.app_metadata?.["role"] === "admin";
}

function serviceHeaders(): Record<string, string> {
  const { serviceRoleKey } = getSupabaseConfig();
  return {
    "apikey": serviceRoleKey,
    "Authorization": `Bearer ${serviceRoleKey}`,
    "Accept": "application/json",
  };
}