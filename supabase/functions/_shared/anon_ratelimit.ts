// 电创导航 · 成员社区 Edge Functions
// 匿名下载限流：原始 IP 不落库；只写 HMAC-SHA256(salt, ip) 前 16 字节的 hex。
// 单独成文件，避免改动既有 ratelimit.ts / 已生成的 7 个 Dashboard bundle。
// 依据：docs/contracts/member-community.md v1.2.0 §7.11、§11.7、§14.6

import { AppError } from "./errors.ts";
import { dbRpc } from "./db.ts";

const RULE_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;

export async function enforceAnonymousRateLimit(
  rule: string,
  ip: string | null,
  limit: number,
  windowSeconds: number,
): Promise<void> {
  if (!RULE_PATTERN.test(rule)) throw new AppError("INTERNAL");
  if (!Number.isInteger(limit) || limit < 1) throw new AppError("INTERNAL");
  if (!Number.isInteger(windowSeconds) || windowSeconds < 1) {
    throw new AppError("INTERNAL");
  }

  const salt = Deno.env.get("RATE_LIMIT_SALT")?.trim();
  if (!salt) throw new AppError("INTERNAL");

  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(salt),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      keyMaterial,
      encoder.encode(ip ?? "unknown"),
    ),
  );
  const suffix = Array.from(digest.slice(0, 16))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  const key = `${rule}:ip:${suffix}`;
  if (key.length > 120) throw new AppError("INTERNAL");

  const current = await dbRpc<number | null>("consume_rate_limit", {
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });

  if (current === null) {
    throw new AppError("RATE_LIMITED", { retryAfterSeconds: windowSeconds });
  }
  if (typeof current !== "number") {
    throw new AppError("UPSTREAM_ERROR");
  }
}