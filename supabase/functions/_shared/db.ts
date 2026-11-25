// 电创导航 · 成员社区 Edge Functions
// PostgREST / RPC 的最小客户端；只用 Web API fetch，不引入 Supabase SDK/npm。
// 运行时来源：Supabase Edge Runtime 的 fetch + Supabase PostgREST。
// 所有调用都使用 service role（仅服务端环境变量），不记录请求体/响应体。

import { AppError, isErrorCode } from "./errors.ts";
import { getSupabaseConfig } from "./config.ts";

export interface SelectOptions {
  select: string;
  filters?: Record<string, string>;
  order?: string;
  limit?: number;
  offset?: number;
}

const TABLE_PATTERN = /^[a-z][a-z0-9_]*$/;
const RPC_PATTERN = /^[a-z][a-z0-9_]*$/;

export async function dbSelect<T>(
  table: string,
  options: SelectOptions,
): Promise<T[]> {
  const url = restUrl(table, options);
  const res = await fetch(url, {
    method: "GET",
    headers: serviceHeaders(),
  });
  if (!res.ok) throw new AppError("UPSTREAM_ERROR");
  const data = await res.json();
  if (!Array.isArray(data)) throw new AppError("UPSTREAM_ERROR");
  return data as T[];
}

export async function dbSelectOne<T>(
  table: string,
  options: Omit<SelectOptions, "limit">,
): Promise<T | null> {
  const rows = await dbSelect<T>(table, { ...options, limit: 1 });
  return rows[0] ?? null;
}

export async function dbRpc<T>(
  name: string,
  args: Record<string, unknown>,
): Promise<T> {
  if (!RPC_PATTERN.test(name)) throw new AppError("INTERNAL");
  const { url } = getSupabaseConfig();
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      ...serviceHeaders(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    // 数据库函数用固定错误码 token 作为 message；只映射已知 token，绝不回显 SQL/details。
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    const message = body && typeof body === "object"
      ? (body as { message?: unknown }).message
      : undefined;
    if (typeof message === "string" && isErrorCode(message)) {
      throw new AppError(message);
    }
    throw new AppError("UPSTREAM_ERROR");
  }
  const text = await res.text();
  if (!text) return null as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new AppError("UPSTREAM_ERROR");
  }
}

function restUrl(table: string, options: SelectOptions | null): string {
  if (!TABLE_PATTERN.test(table)) throw new AppError("INTERNAL");
  const { url } = getSupabaseConfig();
  const params = new URLSearchParams();
  if (options) {
    params.set("select", options.select);
    for (const [key, value] of Object.entries(options.filters ?? {})) {
      params.set(key, value);
    }
    if (options.order) params.set("order", options.order);
    if (options.limit !== undefined) params.set("limit", String(options.limit));
    if (options.offset !== undefined) {
      params.set("offset", String(options.offset));
    }
  }
  const qs = params.toString();
  return `${url}/rest/v1/${table}${qs ? `?${qs}` : ""}`;
}

function serviceHeaders(): Record<string, string> {
  const { serviceRoleKey } = getSupabaseConfig();
  return {
    "apikey": serviceRoleKey,
    "Authorization": `Bearer ${serviceRoleKey}`,
    "Accept": "application/json",
  };
}
