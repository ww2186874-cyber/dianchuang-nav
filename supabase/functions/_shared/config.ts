// 电创导航 · 成员社区 Edge Functions
// 环境变量读取：仅服务端；绝不把值写入响应或日志。
// 运行时来源：Supabase Edge Runtime 自动注入的 SUPABASE_* secrets。
//
// 需要的变量：
//   SUPABASE_URL
//   SUPABASE_ANON_KEY
//   SUPABASE_SERVICE_ROLE_KEY
//   COMMUNITY_ALLOWED_ORIGINS（逗号分隔，精确 https origin）

import { AppError } from "./errors.ts";

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

let cached: SupabaseConfig | null = null;

export function getSupabaseConfig(): SupabaseConfig {
  if (cached) return cached;

  const url = requireEnv("SUPABASE_URL").replace(/\/+$/, "");
  const anonKey = requireEnv("SUPABASE_ANON_KEY");
  const serviceRoleKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");

  try {
    const parsed = new URL(url);
    const localHttp = parsed.protocol === "http:" &&
      ["localhost", "127.0.0.1", "kong", "host.docker.internal"].includes(
        parsed.hostname,
      );
    if (parsed.protocol !== "https:" && !localHttp) throw new Error("bad scheme");
  } catch {
    throw new AppError("INTERNAL");
  }

  cached = { url, anonKey, serviceRoleKey };
  return cached;
}

function requireEnv(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new AppError("INTERNAL");
  return value;
}
