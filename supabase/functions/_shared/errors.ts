// 电创导航 · 成员社区 Edge Functions
// 运行时来源：Supabase Edge Runtime（Deno）内置 Web API；本模块不依赖 npm/JSR 包。
// 依据：docs/contracts/member-community.md §12.1、§12.4、§13
//
// 统一错误模型：客户端只收到 { error: { code, message, request_id } }；
// message 固定为短中文，不包含栈、SQL、表名、密钥或私密字段。

export const ERROR_SPECS = {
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

export type ErrorCode = keyof typeof ERROR_SPECS;

export class AppError extends Error {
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

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(ERROR_SPECS, value);
}

/** 把未知异常收敛为 AppError；未知异常一律 INTERNAL，避免泄露内部信息。 */
export function asAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  return new AppError("INTERNAL");
}

export function errorSpec(code: ErrorCode): { status: number; message: string } {
  return ERROR_SPECS[code];
}
