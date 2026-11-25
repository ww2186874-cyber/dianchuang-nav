// 电创导航 · 成员社区 Edge Functions
// Auth/JWT 与管理端实时身份校验；只用 Web API fetch 调用 Supabase Auth。
// 运行时来源：Supabase Auth（GoTrue）HTTP API；service role 只从环境变量读取。
// 依据：docs/contracts/member-community.md §7.9、§10.2、§12.1
//
// 管理端点校验顺序（缺一不可）：
//   ① Bearer JWT 有效且未过期（由 Auth /user 校验）
//   ② Auth 用户仍存在（/user）
//   ③ app_metadata.role='admin'
//   ④ 本人 profiles.status='approved'
//   ⑤ 再调用 0013 的 admin_review 事务 RPC；DB 会再独立复核一次

import { AppError } from "./errors.ts";
import { getSupabaseConfig } from "./config.ts";
import { dbSelectOne } from "./db.ts";

export interface AuthUser {
  id: string;
  email?: string | null;
  app_metadata?: Record<string, unknown> | null;
}

export interface AuthenticatedUser {
  user: AuthUser;
  token: string;
}

export function getBearerToken(req: Request): string {
  const header = req.headers.get("authorization")?.trim() ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) {
    throw new AppError("UNAUTHENTICATED");
  }
  const token = header.slice("bearer ".length).trim();
  if (!token) throw new AppError("UNAUTHENTICATED");
  return token;
}

export async function fetchAuthUser(token: string): Promise<AuthUser> {
  const { url, anonKey } = getSupabaseConfig();
  const res = await fetch(`${url}/auth/v1/user`, {
    method: "GET",
    headers: {
      "apikey": anonKey,
      "Authorization": `Bearer ${token}`,
      "Accept": "application/json",
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new AppError("UNAUTHENTICATED");
  }
  if (!res.ok) throw new AppError("UPSTREAM_ERROR");

  const user = await res.json() as AuthUser;
  if (!user || typeof user.id !== "string" || !user.id) {
    throw new AppError("UNAUTHENTICATED");
  }
  return user;
}

export async function requireUser(req: Request): Promise<AuthenticatedUser> {
  const token = getBearerToken(req);
  const user = await fetchAuthUser(token);
  return { user, token };
}

export async function requireAdmin(
  req: Request,
): Promise<AuthenticatedUser & { profileStatus: "approved" }> {
  const authenticated = await requireUser(req);
  if (!isAdminUser(authenticated.user)) {
    throw new AppError("FORBIDDEN");
  }

  const profile = await dbSelectOne<{ id: string; status: string }>(
    "profiles",
    {
      select: "id,status",
      filters: { id: `eq.${authenticated.user.id}` },
    },
  );
  if (!profile || profile.status !== "approved") {
    throw new AppError("FORBIDDEN");
  }

  return { ...authenticated, profileStatus: "approved" };
}

export function isAdminUser(user: AuthUser): boolean {
  return user.app_metadata?.["role"] === "admin";
}
