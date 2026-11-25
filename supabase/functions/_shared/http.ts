// 电创导航 · 成员社区 Edge Functions
// 统一 HTTP/CORS/JSON 处理；运行时来源：Supabase Edge Runtime（Deno）Web API。
// 依据：docs/contracts/member-community.md §12.1、§13
//
// 安全约定：
//   * 只允许 COMMUNITY_ALLOWED_ORIGINS 中精确的 https origin；无 Origin（curl/服务端）不放 CORS 头但可处理；
//   * 所有响应 no-store，Vary: Authorization, Origin；错误 message 固定，不回显异常/栈/SQL；
//   * 请求体上限 16 KiB，必须是 JSON 对象；不记录 Authorization 或申请资料。

import { AppError, asAppError, errorSpec } from "./errors.ts";
import {
  buildCorsHeaders,
  isOriginAllowed,
  normalizeAllowedOrigins,
} from "./cors.ts";

const MAX_BODY_BYTES = 16_384;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,64}$/;

export function getRequestId(req: Request): string {
  const provided = req.headers.get("x-request-id")?.trim();
  if (provided && REQUEST_ID_PATTERN.test(provided)) return provided;
  return crypto.randomUUID();
}

export function getAllowedOrigins(): string[] {
  return normalizeAllowedOrigins(Deno.env.get("COMMUNITY_ALLOWED_ORIGINS"));
}

export function getOrigin(req: Request): string | null {
  return req.headers.get("origin");
}

/**
 * 预检：
 *   * 无 Origin：204（非浏览器调用，不需要 CORS 头）；
 *   * 允许 Origin：204 + CORS；
 *   * 不允许 Origin：403 JSON（不带 Access-Control-Allow-Origin，浏览器会拦截）。
 * 非 OPTIONS 返回 null，由调用方继续处理。
 */
export function handlePreflight(
  req: Request,
  requestId: string,
): Response | null {
  if (req.method !== "OPTIONS") return null;

  const origin = getOrigin(req);
  if (!origin) {
    return new Response(null, {
      status: 204,
      headers: { "Cache-Control": "no-store", "Vary": "Origin" },
    });
  }

  if (!isOriginAllowed(origin, getAllowedOrigins())) {
    return jsonError(new AppError("FORBIDDEN"), requestId, req);
  }

  return new Response(null, {
    status: 204,
    headers: {
      ...buildCorsHeaders(origin),
      "Cache-Control": "no-store",
    },
  });
}

/** 实际请求：Origin 存在但不在白名单 → FORBIDDEN；无 Origin 允许（服务端调用）。 */
export function enforceAllowedOrigin(req: Request): void {
  const origin = getOrigin(req);
  if (origin && !isOriginAllowed(origin, getAllowedOrigins())) {
    throw new AppError("FORBIDDEN");
  }
}

export function requirePost(req: Request): void {
  if (req.method !== "POST") throw new AppError("VALIDATION_FAILED");
}

export async function parseJsonObject(
  req: Request,
): Promise<Record<string, unknown>> {
  const contentType = req.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("application/json")) {
    throw new AppError("VALIDATION_FAILED");
  }

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    throw new AppError("VALIDATION_FAILED");
  }

  const raw = await req.text();
  if (!raw) throw new AppError("VALIDATION_FAILED");

  const bytes = new TextEncoder().encode(raw).byteLength;
  if (bytes > MAX_BODY_BYTES) throw new AppError("VALIDATION_FAILED");

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new AppError("VALIDATION_FAILED");
  }

  if (
    !parsed || typeof parsed !== "object" || Array.isArray(parsed)
  ) {
    throw new AppError("VALIDATION_FAILED");
  }

  return parsed as Record<string, unknown>;
}

export function jsonSuccess(
  data: unknown,
  requestId: string,
  req?: Request,
): Response {
  return new Response(
    JSON.stringify({ ok: true, data, request_id: requestId }),
    {
      status: 200,
      headers: baseHeaders(requestId, req),
    },
  );
}

export function jsonError(
  error: unknown,
  requestId: string,
  req?: Request,
): Response {
  const appError = asAppError(error);
  const spec = errorSpec(appError.code);
  const headers = baseHeaders(requestId, req);
  if (appError.code === "RATE_LIMITED") {
    headers.set(
      "Retry-After",
      String(appError.retryAfterSeconds ?? 60),
    );
  }

  return new Response(
    JSON.stringify({
      error: {
        code: appError.code,
        message: spec.message,
        request_id: requestId,
      },
    }),
    { status: spec.status, headers },
  );
}

function baseHeaders(requestId: string, req?: Request): Headers {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Authorization, Origin",
    "X-Request-Id": requestId,
    "X-Content-Type-Options": "nosniff",
  });

  const origin = req ? getOrigin(req) : null;
  if (origin && isOriginAllowed(origin, getAllowedOrigins())) {
    for (const [key, value] of Object.entries(buildCorsHeaders(origin))) {
      headers.set(key, value);
    }
    // 保留 Authorization 维度，避免私密响应被共享缓存。
    headers.set("Vary", "Authorization, Origin");
  }

  return headers;
}
