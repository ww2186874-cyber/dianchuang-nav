// 电创导航 · 成员社区 Edge Functions
// 阶段 3 的受控 PostgREST 写路径（service role）。
// 仅用于 Edge 无法用单次 RPC 收尾的流程：上传核验权、附件/帖子/账号删除、清理与审计。
// 不记录请求体/响应体；数据库异常只映射固定 token，外泄内容一律 UPSTREAM_ERROR。

import { AppError, isErrorCode } from "./errors.ts";
import { getSupabaseConfig } from "./config.ts";

type Filters = Record<string, string>;

const TABLE_PATTERN = /^[a-z][a-z0-9_]*$/;

export async function dbInsertRow<T>(
  table: string,
  body: Record<string, unknown>,
  select: string,
): Promise<T[]> {
  return await mutate<T>(table, "POST", null, body, select);
}

export async function dbUpdateRows<T>(
  table: string,
  filters: Filters,
  body: Record<string, unknown>,
  select: string,
): Promise<T[]> {
  return await mutate<T>(table, "PATCH", filters, body, select);
}

export async function dbDeleteRows<T>(
  table: string,
  filters: Filters,
  select: string,
): Promise<T[]> {
  return await mutate<T>(table, "DELETE", filters, null, select);
}

async function mutate<T>(
  table: string,
  method: "POST" | "PATCH" | "DELETE",
  filters: Filters | null,
  body: Record<string, unknown> | null,
  select: string,
): Promise<T[]> {
  if (!TABLE_PATTERN.test(table)) throw new AppError("INTERNAL");
  if (!select || select.includes("*")) throw new AppError("INTERNAL");
  if (method !== "POST" && (!filters || Object.keys(filters).length === 0)) {
    // 防止误删/误改全表。
    throw new AppError("INTERNAL");
  }

  const { url, serviceRoleKey } = getSupabaseConfig();
  const params = new URLSearchParams();
  params.set("select", select);
  for (const [key, value] of Object.entries(filters ?? {})) {
    params.set(key, value);
  }

  const headers: Record<string, string> = {
    "apikey": serviceRoleKey,
    "Authorization": `Bearer ${serviceRoleKey}`,
    "Accept": "application/json",
    "Prefer": "return=representation",
  };
  if (body !== null) headers["Content-Type"] = "application/json";

  const res = await fetch(`${url}/rest/v1/${table}?${params.toString()}`, {
    method,
    headers,
    body: body === null ? undefined : JSON.stringify(body),
  });

  if (!res.ok) {
    let payload: unknown = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }
    const message = payload && typeof payload === "object"
      ? (payload as { message?: unknown }).message
      : undefined;
    if (typeof message === "string" && isErrorCode(message)) {
      throw new AppError(message);
    }
    throw new AppError("UPSTREAM_ERROR");
  }

  const text = await res.text();
  if (!text) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new AppError("UPSTREAM_ERROR");
  }
  if (!Array.isArray(parsed)) throw new AppError("UPSTREAM_ERROR");
  return parsed as T[];
}