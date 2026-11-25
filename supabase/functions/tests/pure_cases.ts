// 电创导航 · 成员社区 Edge Functions
// 不依赖数据库/网络的纯逻辑用例；可被 Deno tests 与 Node 24 type-stripping runner 复用。
// 覆盖：账号状态分支、审批状态机/最后管理员、输入校验、16 错误码、CORS 白名单。

import { AppError, ERROR_SPECS, asAppError } from "../_shared/errors.ts";
import {
  accountApplyOutcome,
  isLastAdminBlocked,
  reviewOutcome,
} from "./policy_spec.ts";
import {
  validateAdminReadInput,
  validateAdminReviewInput,
  validateApplyInput,
} from "../_shared/validate.ts";
import {
  buildCorsHeaders,
  isOriginAllowed,
  normalizeAllowedOrigins,
} from "../_shared/cors.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertCode(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (error) {
    assert(error instanceof AppError, `expected AppError ${code}`);
    assert(error.code === code, `expected ${code}, got ${error.code}`);
    return;
  }
  throw new Error(`expected ${code}, no error thrown`);
}

export function runPolicyCases(): void {
  assert(accountApplyOutcome(null).status === "pending", "new -> pending");
  assert(accountApplyOutcome("pending").status === "pending", "pending stays");
  assert(accountApplyOutcome("rejected").status === "pending", "rejected retry");
  assert(accountApplyOutcome("approved").status === "approved", "approved stays");
  assert(
    accountApplyOutcome("disabled").error === "ACCOUNT_DISABLED",
    "disabled blocked",
  );
  assert(
    accountApplyOutcome("deleting").error === "ACCOUNT_DELETING",
    "deleting blocked",
  );

  const base = {
    targetStatus: "pending" as const,
    targetIsAdmin: false,
    approvedAdminCount: 0,
    isSelf: false,
  };

  assert(reviewOutcome("approve", base).action === "approve", "approve pending");
  assert(
    reviewOutcome("approve", { ...base, targetStatus: "approved" }).idempotent ===
      true,
    "approve idempotent",
  );
  assert(
    reviewOutcome("approve", { ...base, targetStatus: "rejected" }).error ===
      "STATE_CONFLICT",
    "approve rejected conflict",
  );

  assert(reviewOutcome("reject", base).action === "reject", "reject pending");
  assert(
    reviewOutcome("reject", { ...base, targetStatus: "rejected" }).idempotent ===
      true,
    "reject idempotent",
  );
  assert(
    reviewOutcome("reject", { ...base, targetStatus: "approved" }).error ===
      "STATE_CONFLICT",
    "approved cannot reject",
  );
  assert(
    reviewOutcome("reject", { ...base, isSelf: true }).error === "FORBIDDEN",
    "self reject forbidden",
  );

  assert(
    reviewOutcome("disable", {
      ...base,
      targetStatus: "approved",
      targetIsAdmin: true,
      approvedAdminCount: 2,
    }).action === "disable",
    "disable non-last admin",
  );
  assert(
    reviewOutcome("disable", {
      ...base,
      targetStatus: "approved",
      targetIsAdmin: true,
      approvedAdminCount: 1,
    }).error === "FORBIDDEN",
    "disable last admin",
  );
  assert(
    reviewOutcome("disable", {
      ...base,
      targetStatus: "approved",
      targetIsAdmin: false,
      approvedAdminCount: 0,
    }).action === "disable",
    "disable non-admin",
  );
  assert(
    reviewOutcome("disable", { ...base, targetStatus: "disabled" }).idempotent ===
      true,
    "disable idempotent",
  );
  assert(
    reviewOutcome("disable", base).error === "STATE_CONFLICT",
    "pending cannot disable",
  );

  assert(
    reviewOutcome("enable", { ...base, targetStatus: "disabled" }).action ===
      "enable",
    "enable disabled",
  );
  assert(
    reviewOutcome("enable", { ...base, targetStatus: "approved" }).idempotent ===
      true,
    "enable idempotent",
  );
  assert(
    reviewOutcome("enable", base).error === "STATE_CONFLICT",
    "pending cannot enable",
  );

  assert(isLastAdminBlocked(true, "approved", 1), "last admin true");
  assert(!isLastAdminBlocked(true, "approved", 2), "not last admin");
  assert(!isLastAdminBlocked(false, "approved", 0), "non-admin no block");
}

export function runValidationCases(): void {
  const valid = validateApplyInput({
    nickname: " 阿电 ",
    real_name: " 张同学 ",
    student_id: "A1234",
    apply_note: " 申请 ",
    contact: " 13800000000 ",
  });
  assert(valid.nickname === "阿电", "nickname trim");
  assert(valid.realName === "张同学", "real name trim");
  assert(valid.studentId === "A1234", "student id");
  assert(valid.applyNote === "申请", "note trim");
  assert(valid.contact === "13800000000", "contact trim");
  assert(valid.applyNoteProvided && valid.contactProvided, "provided flags");

  const withoutOptional = validateApplyInput({
    nickname: "阿电",
    real_name: "张同学",
    student_id: "A1234",
  });
  assert(
    !withoutOptional.applyNoteProvided && !withoutOptional.contactProvided,
    "absent optional flags",
  );

  assertCode(() => validateApplyInput({ nickname: "a" }), "VALIDATION_FAILED");
  assertCode(
    () =>
      validateApplyInput({
        nickname: "valid",
        real_name: "valid",
        student_id: "12",
      }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () =>
      validateApplyInput({
        nickname: "valid",
        real_name: "valid",
        student_id: "abc-123",
      }),
    "VALIDATION_FAILED",
  );

  const review = validateAdminReviewInput({
    target_user_id: "00000000-0000-0000-0000-000000000001",
    decision: "approve",
  });
  assert(review.decision === "approve", "review decision");
  assert(review.reason === undefined, "approve reason optional");
  assertCode(
    () =>
      validateAdminReviewInput({
        target_user_id: "not-a-uuid",
        decision: "approve",
      }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () =>
      validateAdminReviewInput({
        target_user_id: "00000000-0000-0000-0000-000000000001",
        decision: "delete",
      }),
    "VALIDATION_FAILED",
  );
  for (const decision of ["reject", "disable", "enable"] as const) {
    assertCode(
      () =>
        validateAdminReviewInput({
          target_user_id: "00000000-0000-0000-0000-000000000001",
          decision,
        }),
      "VALIDATION_FAILED",
    );
    assertCode(
      () =>
        validateAdminReviewInput({
          target_user_id: "00000000-0000-0000-0000-000000000001",
          decision,
          reason: "   ",
        }),
      "VALIDATION_FAILED",
    );
  }
  const withReason = validateAdminReviewInput({
    target_user_id: "00000000-0000-0000-0000-000000000001",
    decision: "reject",
    reason: " 原因 ",
  });
  assert(withReason.reason === "原因", "reason trim");

  const read = validateAdminReadInput({
    action: "member_quota",
    limit: 20,
    offset: 0,
  });
  assert(read.action === "member_quota" && read.limit === 20, "read input");
  assertCode(
    () => validateAdminReadInput({ action: "application_detail" }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateAdminReadInput({ action: "audit", limit: 201 }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateAdminReadInput({ action: "audit", offset: -1 }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateAdminReadInput({ action: "unknown" }),
    "VALIDATION_FAILED",
  );
}


export function runContentValidationCases(): void {
  const postId = "00000000-0000-0000-0000-000000000001";
  assert(
    validatePostMutationInput({ post_id: postId, action: "publish" }).action ===
      "publish",
    "post publish input",
  );
  assert(
    validatePostMutationInput({ post_id: postId, action: "withdraw" }).action ===
      "withdraw",
    "post withdraw input",
  );
  assertCode(
    () => validatePostMutationInput({ post_id: postId, action: "delete" }),
    "VALIDATION_FAILED",
  );

  const update = validatePostUpdateInput({
    post_id: postId,
    title: " 测试标题 ",
    summary: " 摘要 ",
    details: { platform: "esp32" },
    attachment_ids: [],
  });
  assert(update.title === "测试标题" && update.summary === "摘要", "post update trim");
  assertCode(
    () => validatePostUpdateInput({
      post_id: postId, title: "abc", details: {},
    }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validatePostUpdateInput({
      post_id: postId, title: "测试标题", details: {},
      attachment_ids: [postId, postId],
    }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validatePostUpdateInput({
      post_id: postId, title: "测试标题", details: [],
    }),
    "VALIDATION_FAILED",
  );

  assert(
    validateCommentCreateInput({ post_id: postId, body: " 一条评论 " }).body ===
      "一条评论",
    "comment trim",
  );
  assertCode(
    () => validateCommentCreateInput({ post_id: postId, body: " " }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateCommentCreateInput({ post_id: postId, body: "<b>x</b>" }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateCommentCreateInput({ post_id: postId, body: "x".repeat(2001) }),
    "VALIDATION_FAILED",
  );

  assert(
    validateAdminModerateInput({
      target_type: "post", target_id: postId, action: "hide", reason: "测试",
    }).action === "hide",
    "admin moderate input",
  );
  assertCode(
    () => validateAdminModerateInput({
      target_type: "comment", target_id: postId, action: "feature",
      reason: "测试",
    }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateAdminModerateInput({
      target_type: "post", target_id: postId, action: "hide",
    }),
    "VALIDATION_FAILED",
  );
}

export function runErrorCases(): void {
  const codes = Object.keys(ERROR_SPECS);
  assert(codes.length === 16, "16 error codes");
  assert(ERROR_SPECS.VALIDATION_FAILED.status === 400, "validation 400");
  assert(ERROR_SPECS.UNAUTHENTICATED.status === 401, "auth 401");
  assert(ERROR_SPECS.FORBIDDEN.status === 403, "forbidden 403");
  assert(ERROR_SPECS.NOT_FOUND.status === 404, "not found 404");
  assert(ERROR_SPECS.STATE_CONFLICT.status === 409, "conflict 409");
  assert(ERROR_SPECS.RATE_LIMITED.status === 429, "rate 429");
  assert(ERROR_SPECS.INTERNAL.status === 500, "internal 500");
  assert(ERROR_SPECS.UPSTREAM_ERROR.status === 502, "upstream 502");

  const unknown = asAppError(new Error("secret detail"));
  assert(unknown.code === "INTERNAL", "unknown normalized");
  const limited = new AppError("RATE_LIMITED", { retryAfterSeconds: 60 });
  assert(limited.status === 429 && limited.retryAfterSeconds === 60, "rate app error");
}

export function runCorsCases(): void {
  const origins = normalizeAllowedOrigins(
    "https://example.test/, https://example.test, http://127.0.0.1:8123/, http://localhost:8123, http://localhost:5173, http://127.0.0.1:8124, http://evil.local, *, https://example.test/path",
  );
  assert(origins.length === 3, "only https plus explicit loopback:8123 normalized");
  assert(origins[0] === "https://example.test", "https origin value");
  assert(origins.includes("http://127.0.0.1:8123"), "127 loopback:8123");
  assert(origins.includes("http://localhost:8123"), "localhost loopback:8123");
  assert(
    isOriginAllowed("https://example.test", origins),
    "allowed exact https origin",
  );
  assert(
    isOriginAllowed("http://127.0.0.1:8123", origins),
    "allowed explicit 127 loopback",
  );
  assert(
    isOriginAllowed("http://localhost:8123", origins),
    "allowed explicit localhost loopback",
  );
  assert(
    !isOriginAllowed("https://evil.example", origins),
    "reject other https origin",
  );
  assert(
    !isOriginAllowed("http://127.0.0.1:8124", origins),
    "reject loopback other port",
  );
  assert(
    !isOriginAllowed("http://localhost:5173", origins),
    "reject localhost other port",
  );
  assert(!isOriginAllowed(null, origins), "no origin not allowed for check");

  const headers = buildCorsHeaders("https://example.test");
  assert(
    headers["Access-Control-Allow-Origin"] === "https://example.test",
    "allow origin header",
  );
  assert(
    !headers["Access-Control-Allow-Origin"].includes("*"),
    "no wildcard",
  );
}

export function runPureCases(): void {
  runPolicyCases();
  runValidationCases();
  runErrorCases();
  runCorsCases();
}
