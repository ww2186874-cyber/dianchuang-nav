// 电创导航 · 成员社区 Edge Functions
// 限流：只使用用户维度（不存原始 IP）；调用数据库 consume_rate_limit(service_role only)。
// 依据：docs/contracts/member-community.md §7.11、§11.7
//
// 键格式：<rule>:user:<uid>；不传 IP、不写日志。

import { AppError } from "./errors.ts";
import { dbRpc } from "./db.ts";

const RULE_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;

export async function enforceUserRateLimit(
  rule: string,
  userId: string,
  limit: number,
  windowSeconds: number,
): Promise<void> {
  if (!RULE_PATTERN.test(rule)) throw new AppError("INTERNAL");
  if (!Number.isInteger(limit) || limit < 1) throw new AppError("INTERNAL");
  if (!Number.isInteger(windowSeconds) || windowSeconds < 1) {
    throw new AppError("INTERNAL");
  }

  const key = `${rule}:user:${userId}`;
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
