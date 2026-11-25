// ---------------------------------------------------------------------------
// GENERATED FILE — DO NOT EDIT.
// Supabase Dashboard single-file Edge Function: admin-read
// Generated from:
//   supabase/functions/admin-read/index.ts
//   supabase/functions/_shared/errors.ts
//   supabase/functions/_shared/cors.ts
//   supabase/functions/_shared/config.ts
//   supabase/functions/_shared/db.ts
//   supabase/functions/_shared/http.ts
//   supabase/functions/_shared/auth.ts
//   supabase/functions/_shared/validate.ts
//   supabase/functions/_shared/ratelimit.ts
// Regenerate: python supabase/manual/edge/generate_edge_bundles.py
// Contract: docs/contracts/member-community.md v1.1.4
// Dashboard Function name: admin-read; Verify JWT: enabled.
// No relative imports or shared runtime files are required by this file.
// ---------------------------------------------------------------------------

// ===== inlined from supabase/functions/_shared/errors.ts =====

// 电创导航 · 成员社区 Edge Functions
// 运行时来源：Supabase Edge Runtime（Deno）内置 Web API；本模块不依赖 npm/JSR 包。
// 依据：docs/contracts/member-community.md §12.1、§12.4、§13
//
// 统一错误模型：客户端只收到 { error: { code, message, request_id } }；
// message 固定为短中文，不包含栈、SQL、表名、密钥或私密字段。

const ERROR_SPECS = {
  VALIDATION_FAILED: { status: 400, message: "请求参数不合法" },
  UNAUTHENTICATED: { status: 401, message: "请先登录" },
  ACCOUNT_PENDING: { status: 403, message: "账号等待管理员审批" },
  ACCOUNT_REJECTED: { status: 403, message: "申请未通过" },
  ACCOUNT_DISABLED: { status: 403, message: "账号已停用，请联系管理员" },
  ACCOUNT_DELETING: { status: 403, message: "账号正在删除" },
  FORBIDDEN: { status: 403, message: "没有权限" },
  NOT_FOUND: { status: 404, message: "内容不存在或不可见" },
  STATE_CONFLICT: { status: 409, message: "当前状态不允许该操作" },
  FILE_TOO_LARGE: { status: 413, message: "文件超过大小限制" },
  FILE_TYPE_UNSUPPORTED: { status: 415, message: "不支持的文件类型" },
  QUOTA_EXCEEDED: { status: 409, message: "配额不足" },
  UPLOAD_VERIFY_FAILED: { status: 422, message: "上传核验失败" },
  RATE_LIMITED: { status: 429, message: "请求过于频繁，请稍后再试" },
  INTERNAL: { status: 500, message: "服务器内部错误" },
  UPSTREAM_ERROR: { status: 502, message: "上游服务暂时不可用" },
} as const;

type ErrorCode = keyof typeof ERROR_SPECS;

class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly retryAfterSeconds?: number;

  constructor(
    code: ErrorCode,
    options?: { retryAfterSeconds?: number },
  ) {
    // 只保留内部 code；message 不进入响应，也不写日志。
    super(code);
    this.name = "AppError";
    this.code = code;
    this.status = ERROR_SPECS[code].status;
    this.retryAfterSeconds = options?.retryAfterSeconds;
  }
}

function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(ERROR_SPECS, value);
}

/** 把未知异常收敛为 AppError；未知异常一律 INTERNAL，避免泄露内部信息。 */
function asAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  return new AppError("INTERNAL");
}

function errorSpec(code: ErrorCode): { status: number; message: string } {
  return ERROR_SPECS[code];
}

// ===== inlined from supabase/functions/_shared/cors.ts =====

// 电创导航 · 成员社区 Edge Functions
// CORS：精确 origin；生产只允许 HTTPS；仅当显式配置 127.0.0.1/localhost:8123
// 时允许本地 HTTP 静态联调。不使用 *，不隐式允许其他 localhost。
// 运行时来源：Supabase Edge Runtime 内置 URL/Headers/Response；无 npm/JSR 依赖。

const CORS_ALLOWED_METHODS = "POST, OPTIONS";
const CORS_ALLOWED_HEADERS =
  "authorization, apikey, content-type, x-request-id, x-client-info, x-supabase-api-version";
const CORS_EXPOSED_HEADERS = "x-request-id";
const CORS_MAX_AGE_SECONDS = "600";

/**
 * 从 COMMUNITY_ALLOWED_ORIGINS 解析；逗号分隔，精确 origin。
 * 允许 https origin；仅显式列出的 http://127.0.0.1:8123 与
 * http://localhost:8123 例外，用于本地静态联调。尾部 "/" 会归一化；
 * 带路径/查询/凭据的条目直接丢弃。
 */
function normalizeAllowedOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  const result: string[] = [];
  for (const part of raw.split(",")) {
    const normalized = normalizeOrigin(part.trim());
    if (normalized && !result.includes(normalized)) result.push(normalized);
  }
  return result;
}

function normalizeOrigin(value: string): string | null {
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

function isOriginAllowed(
  origin: string | null,
  allowedOrigins: readonly string[],
): boolean {
  if (!origin) return false;
  return allowedOrigins.includes(origin);
}

function buildCorsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": CORS_ALLOWED_METHODS,
    "Access-Control-Allow-Headers": CORS_ALLOWED_HEADERS,
    "Access-Control-Expose-Headers": CORS_EXPOSED_HEADERS,
    "Access-Control-Max-Age": CORS_MAX_AGE_SECONDS,
    "Vary": "Origin",
  };
}

// ===== inlined from supabase/functions/_shared/config.ts =====

// 电创导航 · 成员社区 Edge Functions
// 环境变量读取：仅服务端；绝不把值写入响应或日志。
// 运行时来源：Supabase Edge Runtime 自动注入的 SUPABASE_* secrets。
//
// 需要的变量：
//   SUPABASE_URL
//   SUPABASE_ANON_KEY
//   SUPABASE_SERVICE_ROLE_KEY
//   COMMUNITY_ALLOWED_ORIGINS（逗号分隔，精确 https origin）

interface SupabaseConfig {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
}

let cached: SupabaseConfig | null = null;

function getSupabaseConfig(): SupabaseConfig {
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

// ===== inlined from supabase/functions/_shared/db.ts =====

// 电创导航 · 成员社区 Edge Functions
// PostgREST / RPC 的最小客户端；只用 Web API fetch，不引入 Supabase SDK/npm。
// 运行时来源：Supabase Edge Runtime 的 fetch + Supabase PostgREST。
// 所有调用都使用 service role（仅服务端环境变量），不记录请求体/响应体。

interface SelectOptions {
  select: string;
  filters?: Record<string, string>;
  order?: string;
  limit?: number;
  offset?: number;
}

const TABLE_PATTERN = /^[a-z][a-z0-9_]*$/;
const RPC_PATTERN = /^[a-z][a-z0-9_]*$/;

async function dbSelect<T>(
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

async function dbSelectOne<T>(
  table: string,
  options: Omit<SelectOptions, "limit">,
): Promise<T | null> {
  const rows = await dbSelect<T>(table, { ...options, limit: 1 });
  return rows[0] ?? null;
}

async function dbRpc<T>(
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

// ===== inlined from supabase/functions/_shared/http.ts =====

// 电创导航 · 成员社区 Edge Functions
// 统一 HTTP/CORS/JSON 处理；运行时来源：Supabase Edge Runtime（Deno）Web API。
// 依据：docs/contracts/member-community.md §12.1、§13
//
// 安全约定：
//   * 只允许 COMMUNITY_ALLOWED_ORIGINS 中精确的 https origin；无 Origin（curl/服务端）不放 CORS 头但可处理；
//   * 所有响应 no-store，Vary: Authorization, Origin；错误 message 固定，不回显异常/栈/SQL；
//   * 请求体上限 16 KiB，必须是 JSON 对象；不记录 Authorization 或申请资料。

const MAX_BODY_BYTES = 16_384;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,64}$/;

function getRequestId(req: Request): string {
  const provided = req.headers.get("x-request-id")?.trim();
  if (provided && REQUEST_ID_PATTERN.test(provided)) return provided;
  return crypto.randomUUID();
}

function getAllowedOrigins(): string[] {
  return normalizeAllowedOrigins(Deno.env.get("COMMUNITY_ALLOWED_ORIGINS"));
}

function getOrigin(req: Request): string | null {
  return req.headers.get("origin");
}

/**
 * 预检：
 *   * 无 Origin：204（非浏览器调用，不需要 CORS 头）；
 *   * 允许 Origin：204 + CORS；
 *   * 不允许 Origin：403 JSON（不带 Access-Control-Allow-Origin，浏览器会拦截）。
 * 非 OPTIONS 返回 null，由调用方继续处理。
 */
function handlePreflight(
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
function enforceAllowedOrigin(req: Request): void {
  const origin = getOrigin(req);
  if (origin && !isOriginAllowed(origin, getAllowedOrigins())) {
    throw new AppError("FORBIDDEN");
  }
}

function requirePost(req: Request): void {
  if (req.method !== "POST") throw new AppError("VALIDATION_FAILED");
}

async function parseJsonObject(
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

function jsonSuccess(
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

function jsonError(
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

// ===== inlined from supabase/functions/_shared/auth.ts =====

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

interface AuthUser {
  id: string;
  email?: string | null;
  app_metadata?: Record<string, unknown> | null;
}

interface AuthenticatedUser {
  user: AuthUser;
  token: string;
}

function getBearerToken(req: Request): string {
  const header = req.headers.get("authorization")?.trim() ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) {
    throw new AppError("UNAUTHENTICATED");
  }
  const token = header.slice("bearer ".length).trim();
  if (!token) throw new AppError("UNAUTHENTICATED");
  return token;
}

async function fetchAuthUser(token: string): Promise<AuthUser> {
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

async function requireUser(req: Request): Promise<AuthenticatedUser> {
  const token = getBearerToken(req);
  const user = await fetchAuthUser(token);
  return { user, token };
}

async function requireAdmin(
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

function isAdminUser(user: AuthUser): boolean {
  return user.app_metadata?.["role"] === "admin";
}

// ===== inlined from supabase/functions/_shared/validate.ts =====

// 电创导航 · 成员社区 Edge Functions
// 输入校验：只做长度/类型/格式检查，不回显用户输入；运行时来源：标准 ECMAScript。
// 依据：docs/contracts/member-community.md §7.4、§10.2、§10.3、§12.2、§12.2.1

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STUDENT_ID_PATTERN = /^[A-Za-z0-9]{4,20}$/;

type ReviewDecision = "approve" | "reject" | "disable" | "enable";
type AdminReadAction =
  | "pending_applications"
  | "application_detail"
  | "audit"
  | "member_quota"
  | "hidden_content";

interface ApplyInput {
  nickname: string;
  realName: string;
  studentId: string;
  applyNote?: string | null;
  contact?: string | null;
  applyNoteProvided: boolean;
  contactProvided: boolean;
}

interface AdminReviewInput {
  targetUserId: string;
  decision: ReviewDecision;
  reason?: string | null;
}

interface AdminReadInput {
  action: AdminReadAction;
  targetUserId?: string;
  limit: number;
  offset: number;
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

function validateApplyInput(
  body: Record<string, unknown>,
): ApplyInput {
  const nickname = requiredTrimmedString(body.nickname, 2, 24);
  const realName = requiredTrimmedString(body.real_name, 2, 40);
  const studentId = requiredTrimmedString(body.student_id, 4, 20);
  if (!STUDENT_ID_PATTERN.test(studentId)) {
    throw new AppError("VALIDATION_FAILED");
  }

  return {
    nickname,
    realName,
    studentId,
    applyNote: optionalTrimmedString(body.apply_note, 500, true),
    contact: optionalTrimmedString(body.contact, 120, true),
    applyNoteProvided: Object.prototype.hasOwnProperty.call(body, "apply_note"),
    contactProvided: Object.prototype.hasOwnProperty.call(body, "contact"),
  };
}

function validateAdminReviewInput(
  body: Record<string, unknown>,
): AdminReviewInput {
  const targetUserId = body.target_user_id;
  if (!isUuid(targetUserId)) throw new AppError("VALIDATION_FAILED");

  const decision = body.decision;
  if (
    decision !== "approve" && decision !== "reject" &&
    decision !== "disable" && decision !== "enable"
  ) {
    throw new AppError("VALIDATION_FAILED");
  }

  const reason = optionalTrimmedString(body.reason, 500, false);
  if (
    (decision === "reject" || decision === "disable" ||
      decision === "enable") && !reason
  ) {
    // 与 RPC 的实际动作要求一致；approve 仍可省略。
    throw new AppError("VALIDATION_FAILED");
  }
  return { targetUserId, decision: decision as ReviewDecision, reason };
}


type PostMutationAction = "publish" | "withdraw";
type ModerateTargetType = "post" | "comment";
type ModerateAction = "hide" | "restore" | "feature" | "unfeature";

interface PostMutationInput {
  postId: string;
  action: PostMutationAction;
}

interface PostUpdatePublishedInput {
  postId: string;
  title: string;
  summary: string | null;
  details: Record<string, unknown>;
  attachmentIds: string[];
}

interface CommentCreateInput {
  postId: string;
  body: string;
}

interface AdminModerateInput {
  targetType: ModerateTargetType;
  targetId: string;
  action: ModerateAction;
  reason: string;
}

function validatePostMutationInput(
  body: Record<string, unknown>,
): PostMutationInput {
  const postId = body.post_id;
  if (!isUuid(postId)) throw new AppError("VALIDATION_FAILED");
  if (body.action !== "publish" && body.action !== "withdraw") {
    throw new AppError("VALIDATION_FAILED");
  }
  return { postId, action: body.action };
}

function validatePostUpdateInput(
  body: Record<string, unknown>,
): PostUpdatePublishedInput {
  const postId = body.post_id;
  if (!isUuid(postId)) throw new AppError("VALIDATION_FAILED");
  const title = requiredTrimmedString(body.title, 4, 80);
  const summary = optionalTrimmedString(body.summary, 300, true) ?? null;
  if (
    !body.details || typeof body.details !== "object" ||
    Array.isArray(body.details)
  ) {
    throw new AppError("VALIDATION_FAILED");
  }
  const rawIds = body.attachment_ids;
  if (rawIds !== undefined && !Array.isArray(rawIds)) {
    throw new AppError("VALIDATION_FAILED");
  }
  const ids = rawIds ?? [];
  if (ids.length > 50) throw new AppError("VALIDATION_FAILED");
  const attachmentIds: string[] = [];
  const seen = new Set<string>();
  for (const value of ids) {
    if (!isUuid(value) || seen.has(value)) {
      throw new AppError("VALIDATION_FAILED");
    }
    seen.add(value);
    attachmentIds.push(value);
  }
  return {
    postId,
    title,
    summary,
    details: body.details as Record<string, unknown>,
    attachmentIds,
  };
}

function validateCommentCreateInput(
  body: Record<string, unknown>,
): CommentCreateInput {
  const postId = body.post_id;
  if (!isUuid(postId)) throw new AppError("VALIDATION_FAILED");
  const text = typeof body.body === "string" ? body.body : "";
  const trimmed = text.trim();
  if (trimmed.length < 1 || trimmed.length > 2000) {
    throw new AppError("VALIDATION_FAILED");
  }
  if (trimmed.includes("<") || trimmed.includes(">")) {
    throw new AppError("VALIDATION_FAILED");
  }
  return { postId, body: trimmed };
}

function validateAdminModerateInput(
  body: Record<string, unknown>,
): AdminModerateInput {
  const targetType = body.target_type;
  if (targetType !== "post" && targetType !== "comment") {
    throw new AppError("VALIDATION_FAILED");
  }
  const targetId = body.target_id;
  if (!isUuid(targetId)) throw new AppError("VALIDATION_FAILED");
  const action = body.action;
  if (
    action !== "hide" && action !== "restore" &&
    action !== "feature" && action !== "unfeature"
  ) {
    throw new AppError("VALIDATION_FAILED");
  }
  if (
    (action === "feature" || action === "unfeature") &&
    targetType !== "post"
  ) {
    throw new AppError("VALIDATION_FAILED");
  }
  const reason = requiredTrimmedString(body.reason, 1, 500);
  return { targetType, targetId, action, reason };
}

function validateAdminReadInput(
  body: Record<string, unknown>,
): AdminReadInput {
  const action = body.action;
  if (
    action !== "pending_applications" &&
    action !== "application_detail" &&
    action !== "audit" &&
    action !== "member_quota" &&
    action !== "hidden_content"
  ) {
    throw new AppError("VALIDATION_FAILED");
  }

  let targetUserId: string | undefined;
  if (body.target_user_id !== undefined && body.target_user_id !== null) {
    if (!isUuid(body.target_user_id)) throw new AppError("VALIDATION_FAILED");
    targetUserId = body.target_user_id as string;
  }

  if (action === "application_detail" && !targetUserId) {
    throw new AppError("VALIDATION_FAILED");
  }

  return {
    action: action as AdminReadAction,
    targetUserId,
    limit: parseLimit(body.limit),
    offset: parseOffset(body.offset),
  };
}

function requiredTrimmedString(
  value: unknown,
  min: number,
  max: number,
): string {
  if (typeof value !== "string") throw new AppError("VALIDATION_FAILED");
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw new AppError("VALIDATION_FAILED");
  }
  return trimmed;
}

/**
 * undefined = 请求未提供该字段；null = 明确清空/空串。
 * 这样调用方可以区分“未提供”和“显式清空”。
 */
function optionalTrimmedString(
  value: unknown,
  max: number,
  emptyAsNull: boolean,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") throw new AppError("VALIDATION_FAILED");
  const trimmed = value.trim();
  if (trimmed.length === 0) return emptyAsNull ? null : null;
  if (trimmed.length > max) throw new AppError("VALIDATION_FAILED");
  return trimmed;
}

function parseLimit(value: unknown): number {
  if (value === undefined || value === null) return 50;
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new AppError("VALIDATION_FAILED");
  }
  if (value < 1 || value > 200) throw new AppError("VALIDATION_FAILED");
  return value;
}

function parseOffset(value: unknown): number {
  if (value === undefined || value === null) return 0;
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new AppError("VALIDATION_FAILED");
  }
  if (value < 0 || value > 1_000_000) throw new AppError("VALIDATION_FAILED");
  return value;
}

// ===== inlined from supabase/functions/_shared/ratelimit.ts =====

// 电创导航 · 成员社区 Edge Functions
// 限流：只使用用户维度（不存原始 IP）；调用数据库 consume_rate_limit(service_role only)。
// 依据：docs/contracts/member-community.md §7.11、§11.7
//
// 键格式：<rule>:user:<uid>；不传 IP、不写日志。

const RULE_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;

async function enforceUserRateLimit(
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

// ===== inlined from supabase/functions/admin-read/index.ts =====

// 电创导航 · 成员社区 Edge Functions
// admin-read：管理员只读数据，字段白名单 + 分页 ≤200 + no-store/Vary。
// 依据：docs/contracts/member-community.md §7.9、§12.2 #11、§12.2.1
//
// 只返回契约白名单字段；application_detail 才含真名/学号/备注/联系方式；
// 其他 action 不返回私密字段，任何 action 都不返回 attachments.object_key。

const QUOTA_LIMIT = 524_288_000;

interface ProfileRow {
  id: string;
  nickname: string | null;
  status: string;
  created_at: string;
  approved_at: string | null;
}

interface PrivateRow {
  real_name: string | null;
  student_id: string | null;
  apply_note: string | null;
  contact: string | null;
}

interface QuotaRow {
  id: string;
  nickname: string | null;
  status: string;
  quota_bytes_used: number;
  quota_reserved_bytes: number;
}

interface AttachmentRow {
  id: string;
  post_id: string | null;
  kind: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  status: string;
}

async function handleAdminRead(req: Request): Promise<Response> {
  const requestId = getRequestId(req);

  try {
    const preflight = handlePreflight(req, requestId);
    if (preflight) return preflight;

    enforceAllowedOrigin(req);
    requirePost(req);

    const admin = await requireAdmin(req);
    const input = validateAdminReadInput(await parseJsonObject(req));
    await enforceUserRateLimit("admin-read", admin.user.id, 120, 3_600);

    switch (input.action) {
      case "pending_applications":
        return jsonSuccess(await pendingApplications(input), requestId, req);
      case "application_detail":
        return jsonSuccess(await applicationDetail(input), requestId, req);
      case "audit":
        return jsonSuccess(await auditRows(input), requestId, req);
      case "member_quota":
        return jsonSuccess(await memberQuota(input), requestId, req);
      case "hidden_content":
        return jsonSuccess(await hiddenContent(input), requestId, req);
      default:
        throw new AppError("VALIDATION_FAILED");
    }
  } catch (error) {
    return jsonError(error, requestId, req);
  }
}

async function pendingApplications(input: AdminReadInput) {
  const rows = await dbSelect<{
    id: string;
    nickname: string | null;
    status: string;
    created_at: string;
  }>("profiles", {
    select: "id,nickname,status,created_at",
    filters: { status: "eq.pending" },
    order: "created_at.asc",
    limit: input.limit,
    offset: input.offset,
  });

  return rows.map((row) => ({
    user_id: row.id,
    nickname: row.nickname,
    status: row.status,
    created_at: row.created_at,
  }));
}

async function applicationDetail(input: AdminReadInput) {
  if (!input.targetUserId) throw new AppError("VALIDATION_FAILED");

  const profile = await dbSelectOne<ProfileRow>("profiles", {
    select: "id,nickname,status,created_at,approved_at",
    filters: { id: `eq.${input.targetUserId}` },
  });
  if (!profile) throw new AppError("NOT_FOUND");

  const privateRow = await dbSelectOne<PrivateRow>("profile_private", {
    select: "real_name,student_id,apply_note,contact",
    filters: { user_id: `eq.${input.targetUserId}` },
  });

  return {
    user_id: profile.id,
    nickname: profile.nickname,
    status: profile.status,
    created_at: profile.created_at,
    approved_at: profile.approved_at,
    real_name: privateRow?.real_name ?? null,
    student_id: privateRow?.student_id ?? null,
    apply_note: privateRow?.apply_note ?? null,
    contact: privateRow?.contact ?? null,
  };
}

async function auditRows(input: AdminReadInput) {
  return await dbSelect<{
    id: number;
    actor_user_id: string | null;
    action: string;
    target_type: string;
    target_id: string;
    reason: string | null;
    request_id: string | null;
    created_at: string;
    metadata: Record<string, unknown>;
  }>("admin_actions", {
    select:
      "id,actor_user_id,action,target_type,target_id,reason,request_id,created_at,metadata",
    order: "created_at.desc",
    limit: input.limit,
    offset: input.offset,
  });
}

async function memberQuota(input: AdminReadInput) {
  if (input.targetUserId) {
    const row = await dbSelectOne<QuotaRow>("profiles", {
      select: "id,nickname,status,quota_bytes_used,quota_reserved_bytes",
      filters: { id: `eq.${input.targetUserId}` },
    });
    if (!row) throw new AppError("NOT_FOUND");
    return [mapQuota(row)];
  }

  const rows = await dbSelect<QuotaRow>("profiles", {
    select: "id,nickname,status,quota_bytes_used,quota_reserved_bytes",
    order: "id.asc",
    limit: input.limit,
    offset: input.offset,
  });
  return rows.map(mapQuota);
}

function mapQuota(row: QuotaRow) {
  return {
    user_id: row.id,
    nickname: row.nickname,
    status: row.status,
    quota_bytes_used: row.quota_bytes_used,
    quota_reserved_bytes: row.quota_reserved_bytes,
    quota_limit: QUOTA_LIMIT,
  };
}

async function hiddenContent(input: AdminReadInput) {
  // 三个集合共用一个 limit 预算，避免一次返回 >200 条；每类至少 1 条。
  const perTypeLimit = Math.max(1, Math.floor(input.limit / 3));

  const posts = await dbSelect<{
    id: string;
    type: string;
    title: string;
    status: string;
    author_id: string;
    is_featured: boolean;
    updated_at: string;
  }>("posts", {
    select: "id,type,title,status,author_id,is_featured,updated_at",
    filters: { status: "eq.hidden" },
    order: "updated_at.desc",
    limit: perTypeLimit,
    offset: input.offset,
  });

  const comments = await dbSelect<{
    id: string;
    post_id: string;
    author_id: string;
    body: string;
    status: string;
    created_at: string;
  }>("comments", {
    select: "id,post_id,author_id,body,status,created_at",
    filters: { status: "eq.hidden" },
    order: "created_at.desc",
    limit: perTypeLimit,
    offset: input.offset,
  });

  // 非公开/待处理的附件；不返回 object_key。
  const nonReadyAttachments = await dbSelect<AttachmentRow>("attachments", {
    select: "id,post_id,kind,file_name,mime_type,size_bytes,status",
    filters: {
      status: "in.(reserved,uploading,verifying,deleting,failed)",
    },
    order: "id.asc",
    limit: perTypeLimit,
    offset: input.offset,
  });

  // 隐藏帖子下的 ready 附件也应让管理员看到，便于处置。
  const hiddenPostIds = posts.map((post) => post.id);
  const hiddenPostAttachments = hiddenPostIds.length === 0
    ? []
    : await dbSelect<AttachmentRow>("attachments", {
      select: "id,post_id,kind,file_name,mime_type,size_bytes,status",
      filters: { post_id: `in.(${hiddenPostIds.join(",")})` },
      order: "id.asc",
      limit: perTypeLimit,
      offset: input.offset,
    });

  const merged = new Map<string, AttachmentRow>();
  for (const row of [...nonReadyAttachments, ...hiddenPostAttachments]) {
    merged.set(row.id, row);
  }
  const attachments = [...merged.values()].slice(0, perTypeLimit);

  return { posts, comments, attachments };
}

Deno.serve(handleAdminRead);
