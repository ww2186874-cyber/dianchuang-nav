// 电创导航 · 成员社区 Edge Functions
// CORS：精确 origin；生产只允许 HTTPS；仅当显式配置 127.0.0.1/localhost:8123
// 时允许本地 HTTP 静态联调。不使用 *，不隐式允许其他 localhost。
// 运行时来源：Supabase Edge Runtime 内置 URL/Headers/Response；无 npm/JSR 依赖。

export const CORS_ALLOWED_METHODS = "POST, OPTIONS";
export const CORS_ALLOWED_HEADERS =
  "authorization, apikey, content-type, x-request-id, x-client-info, x-supabase-api-version";
export const CORS_EXPOSED_HEADERS = "x-request-id";
export const CORS_MAX_AGE_SECONDS = "600";

/**
 * 从 COMMUNITY_ALLOWED_ORIGINS 解析；逗号分隔，精确 origin。
 * 允许 https origin；仅显式列出的 http://127.0.0.1:8123 与
 * http://localhost:8123 例外，用于本地静态联调。尾部 "/" 会归一化；
 * 带路径/查询/凭据的条目直接丢弃。
 */
export function normalizeAllowedOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  const result: string[] = [];
  for (const part of raw.split(",")) {
    const normalized = normalizeOrigin(part.trim());
    if (normalized && !result.includes(normalized)) result.push(normalized);
  }
  return result;
}

export function normalizeOrigin(value: string): string | null {
  if (!value || value === "*" || value.includes("*")) return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  const loopbackDev = parsed.protocol === "http:" &&
    (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") &&
    parsed.port === "8123";
  if (parsed.protocol !== "https:" && !loopbackDev) return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.pathname !== "/" || parsed.search || parsed.hash) return null;
  return parsed.origin;
}

export function isOriginAllowed(
  origin: string | null,
  allowedOrigins: readonly string[],
): boolean {
  if (!origin) return false;
  return allowedOrigins.includes(origin);
}

export function buildCorsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": CORS_ALLOWED_METHODS,
    "Access-Control-Allow-Headers": CORS_ALLOWED_HEADERS,
    "Access-Control-Expose-Headers": CORS_EXPOSED_HEADERS,
    "Access-Control-Max-Age": CORS_MAX_AGE_SECONDS,
    "Vary": "Origin",
  };
}
