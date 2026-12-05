// 电创导航 · 成员社区 Edge Functions
// 不依赖数据库/网络的纯逻辑用例；可被 Deno tests 与 Node 24 type-stripping runner 复用。
// 覆盖：账号状态分支、审批状态机/最后管理员、输入校验、16 错误码、CORS 白名单。

import { AppError, ERROR_SPECS, asAppError } from "../_shared/errors.ts";
import {
  accountApplyOutcome,
  appealReviewOutcome,
  isLastAdminBlocked,
  reportReviewOutcome,
  reviewOutcome,
} from "./policy_spec.ts";
import {
  checkMarkdownBody,
} from "../_shared/markdown.ts";
import {
  validateAdminContentWriteInput,
  validateAdminReadInput,
  validateAdminReviewInput,
  validateAppealCreateInput,
  validateAppealReviewInput,
  validateApplyInput,
  validateReportCreateInput,
  validateReportReviewInput,
} from "../_shared/validate.ts";
import {
  buildCorsHeaders,
  isOriginAllowed,
  normalizeAllowedOrigins,
} from "../_shared/cors.ts";
import {
  buildDownloadDisposition,
  buildObjectKey,
  isAttachmentDownloadAllowed,
  isMagicBytesValid,
  MAX_AVATAR_BYTES,
  MAX_UPLOAD_BYTES,
  validateUploadInitInput,
} from "../_shared/attachment_policy.ts";
import {
  buildPostPolicy,
  createPostPolicy,
  hmacSha1Base64,
  resolveOssEndpoint,
  signDownloadUrl,
  type OssConfig,
} from "../_shared/oss.ts";
import { constantTimeEqual } from "../_shared/security.ts";
import {
  ACCOUNT_DELETE_CONFIRM,
  accountStatusError,
  buildPasswordResetResponse,
  DOWNLOAD_URL_TTL_SECONDS,
  PASSWORD_RESET_LINK_TTL_SECONDS,
  PASSWORD_RESET_REDIRECTS,
  validateAccountDeleteInput,
  validateAdminPasswordResetInput,
  validateAttachmentIdInput,
  validateCleanupInput,
  validatePostDeleteInput,
} from "../_shared/stage3_validate.ts";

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

  /* S83 管理台：账号历史 / 内容查询 / 看板计数 */
  const history = validateAdminReadInput({
    action: "account_history",
    status: "approved",
    q: " 张 ",
    limit: 20,
    offset: 0,
  });
  assert(
    history.action === "account_history" && history.status === "approved" &&
      history.q === "张",
    "account history input",
  );
  assert(
    validateAdminReadInput({ action: "dashboard_counts" }).action ===
      "dashboard_counts",
    "dashboard counts input",
  );
  const content = validateAdminReadInput({
    action: "admin_content",
    status: "featured",
    type: "board",
    sort: "updated_asc",
    q: "板",
  });
  assert(
    content.status === "featured" && content.type === "board" &&
      content.sort === "updated_asc",
    "admin content input",
  );
  assertCode(
    () =>
      validateAdminReadInput({ action: "account_history", status: "draft" }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () =>
      validateAdminReadInput({ action: "admin_content", type: "badge" }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateAdminReadInput({ action: "admin_content", sort: "oldest" }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateAdminReadInput({ action: "audit", q: "x" }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateAdminReadInput({ action: "account_history", limit: 0 }),
    "VALIDATION_FAILED",
  );

  const hiddenComments = validateAdminReadInput({
    action: "hidden_comments",
    limit: 20,
  });
  assert(hiddenComments.action === "hidden_comments", "hidden comments input");
  assertCode(
    () =>
      validateAdminReadInput({ action: "hidden_comments", status: "hidden" }),
    "VALIDATION_FAILED",
  );

  const auditLog = validateAdminReadInput({
    action: "audit_log",
    action_filter: "post_hide",
    limit: 20,
  });
  assert(
    auditLog.action === "audit_log" && auditLog.auditAction === "post_hide",
    "audit log input",
  );
  assertCode(
    () =>
      validateAdminReadInput({ action: "audit_log", action_filter: "not_an_action" }),
    "VALIDATION_FAILED",
  );

  const attachments = validateAdminReadInput({
    action: "attachments",
    status: "ready",
    kind: "post_file",
    author_id: "00000000-0000-0000-0000-000000000001",
  });
  assert(
    attachments.action === "attachments" &&
      attachments.attachmentStatus === "ready" &&
      attachments.kind === "post_file" &&
      attachments.authorId === "00000000-0000-0000-0000-000000000001",
    "attachments input",
  );
  assertCode(
    () => validateAdminReadInput({ action: "attachments", status: "bad" }),
    "VALIDATION_FAILED",
  );

  const storageStats = validateAdminReadInput({ action: "storage_stats" });
  assert(storageStats.action === "storage_stats", "storage stats input");
  assertCode(
    () => validateAdminReadInput({ action: "storage_stats", status: "ready" }),
    "VALIDATION_FAILED",
  );

  const writeDelete = validateAdminContentWriteInput({
    action: "delete",
    post_id: "00000000-0000-0000-0000-000000000001",
    reason: " 管理员删除内容 ",
  });
  assert(
    writeDelete.action === "delete" && writeDelete.postIds.length === 1 &&
      writeDelete.reason === "管理员删除内容",
    "content delete input",
  );
  const writeBulk = validateAdminContentWriteInput({
    action: "bulk_hide",
    post_ids: ["00000000-0000-0000-0000-000000000001"],
    reason: "批量隐藏",
  });
  assert(
    writeBulk.action === "bulk_hide" && writeBulk.postIds.length === 1,
    "content bulk hide input",
  );
  assertCode(
    () =>
      validateAdminContentWriteInput({
        action: "delete",
        post_id: "00000000-0000-0000-0000-000000000001",
      }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () =>
      validateAdminContentWriteInput({
        action: "bulk_hide",
        post_ids: [],
        reason: "批量隐藏",
      }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () =>
      validateAdminContentWriteInput({
        action: "bulk_hide",
        post_ids: [
          "00000000-0000-0000-0000-000000000001",
          "00000000-0000-0000-0000-000000000001",
        ],
        reason: "批量隐藏",
      }),
    "VALIDATION_FAILED",
  );
  const writePurge = validateAdminContentWriteInput({
    action: "purge",
    post_id: "00000000-0000-0000-0000-000000000001",
    reason: "硬删除",
  });
  assert(
    writePurge.action === "purge" && writePurge.postIds.length === 1 &&
      writePurge.reason === "硬删除",
    "content purge input",
  );
  assertCode(
    () =>
      validateAdminContentWriteInput({
        action: "purge",
        post_id: "00000000-0000-0000-0000-000000000001",
      }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () =>
      validateAdminContentWriteInput({
        action: "purge",
        post_ids: ["00000000-0000-0000-0000-000000000001"],
        reason: "硬删除",
      }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () =>
      validateAdminContentWriteInput({
        action: "archive",
        post_id: "00000000-0000-0000-0000-000000000001",
        reason: "x",
      }),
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

  /* S112：Markdown 子集预校验（与 DB _content_markdown_ok 同口径） */
  const mdOk = validatePostUpdateInput({
    post_id: postId,
    title: "测试标题",
    details: {
      body: "## 标题\n\n**加粗** *斜体* `code`\n\n- a\n- b\n\n> 引用\n\n"
        + "[链接](https://example.com/x)\n\n"
        + "![图](attachment:00000000-0000-0000-0000-000000000001)\n\n"
        + "{accent}强调{/accent}\n\n```c\nint x = 0;\n```",
    },
    attachment_ids: [],
  });
  assert(mdOk.details.body !== undefined, "markdown valid body passes");
  assert(checkMarkdownBody("普通文本\n第二行").ok, "plain text body ok");
  assert(checkMarkdownBody("```text\n[x](javascript:1) {red}\n```").ok, "fence content skipped");
  assertCode(
    () => validatePostUpdateInput({
      post_id: postId, title: "测试标题", details: { body: "[x](javascript:alert(1))" },
    }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validatePostUpdateInput({
      post_id: postId, title: "测试标题", details: { body: "![x](https://evil.example/x.png)" },
    }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validatePostUpdateInput({
      post_id: postId, title: "测试标题", details: { body: "{red}红{/red}" },
    }),
    "VALIDATION_FAILED",
  );
  /* S114 裁决用例：颜色开闭必须同一 token；同一行允许多个独立区间 */
  assert(
    !checkMarkdownBody("{accent}a{/warn}").ok,
    "markdown color open/close token mismatch rejected",
  );
  assert(
    checkMarkdownBody("{accent}a{/accent} {ok}b{/ok}").ok,
    "markdown color sibling ranges on one line accepted",
  );
  assertCode(
    () => validatePostUpdateInput({
      post_id: postId, title: "测试标题", details: { body: "```js\nconsole.log(1)" },
    }),
    "VALIDATION_FAILED",
  );
  /* S114 裁决用例：围栏开头计入 120 块预算（120 过、121 拒） */
  const fenceBody = (count: number): string =>
    Array.from({ length: count }, () => "```\nx\n```").join("\n");
  assert(
    !checkMarkdownBody(fenceBody(121)).ok,
    "markdown 121 fences exceed block budget",
  );
  assert(
    checkMarkdownBody(fenceBody(120)).ok,
    "markdown 120 fences at block budget",
  );
  assertCode(
    () => validatePostUpdateInput({
      post_id: postId, title: "测试标题", details: { body: "看看 <b>标签</b>" },
    }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validatePostUpdateInput({
      post_id: postId, title: "测试标题",
      details: { body: "![x](attachment:00000000-0000-0000-0000-000000000001)".repeat(10) },
    }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validatePostUpdateInput({
      post_id: postId, title: "测试标题", details: { body: "电".repeat(8001) },
    }),
    "VALIDATION_FAILED",
  );
  assert(
    checkMarkdownBody("[a](https://example.com/1) [b](https://example.com/2)").links === 2,
    "markdown link count",
  );
  assert(
    checkMarkdownBody("![x](attachment:00000000-0000-0000-0000-000000000001)").images === 1,
    "markdown image count",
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
  assert(
    validateAdminModerateInput({
      target_type: "attachment", target_id: postId, action: "delete",
      reason: "管理员删附件",
    }).action === "delete",
    "admin moderate attachment delete input",
  );
  assertCode(
    () => validateAdminModerateInput({
      target_type: "attachment", target_id: postId, action: "hide",
      reason: "测试",
    }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateAdminModerateInput({
      target_type: "comment", target_id: postId, action: "delete",
      reason: "测试",
    }),
    "VALIDATION_FAILED",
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

function bytes(values: readonly number[]): Uint8Array {
  return new Uint8Array(values);
}

const TEST_OWNER = "00000000-0000-0000-0000-000000000001";
const TEST_OBJECT = "00000000-0000-0000-0000-000000000001";

export function runStage3UploadValidationCases(): void {
  const base = {
    kind: "post_file",
    post_id: TEST_OBJECT,
    file_name: " 板卡资料.zip ",
    mime_type: "application/zip",
    size_bytes: 1024,
  };
  const parsed = validateUploadInitInput(base);
  assert(parsed.fileName === "板卡资料.zip", "file name trim");
  assert(parsed.postId === TEST_OBJECT, "post id retained");
  assert(parsed.attachmentId === null, "new upload has no attachment id");

  const avatar = validateUploadInitInput({
    kind: "avatar",
    file_name: "头像.png",
    mime_type: "image/png",
    size_bytes: MAX_AVATAR_BYTES,
  });
  assert(avatar.postId === null, "avatar has no post");
  assert(
    validateUploadInitInput({ ...base, size_bytes: MAX_UPLOAD_BYTES }).sizeBytes ===
      MAX_UPLOAD_BYTES,
    "50 MiB boundary accepted",
  );

  const sanitized = validateUploadInitInput({
    ...base,
    file_name: "../../目录/资料.zip",
  });
  assert(!sanitized.fileName.includes("/"), "slash removed");
  assert(!sanitized.fileName.includes("\\"), "backslash removed");

  assertCode(
    () => validateUploadInitInput({ ...base, size_bytes: MAX_UPLOAD_BYTES + 1 }),
    "FILE_TOO_LARGE",
  );
  assertCode(
    () =>
      validateUploadInitInput({
        kind: "avatar",
        file_name: "头像.png",
        mime_type: "image/png",
        size_bytes: MAX_AVATAR_BYTES + 1,
      }),
    "FILE_TOO_LARGE",
  );
  assertCode(
    () => validateUploadInitInput({ ...base, size_bytes: 0 }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateUploadInitInput({ ...base, size_bytes: 1.5 }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateUploadInitInput({ ...base, mime_type: "image/gif" }),
    "FILE_TYPE_UNSUPPORTED",
  );
  assertCode(
    () => validateUploadInitInput({ ...base, file_name: "资料.pdf" }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () =>
      validateUploadInitInput({
        ...base,
        file_name: ".pdf",
        mime_type: "image/png",
      }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () =>
      validateUploadInitInput({
        ...base,
        file_name: "无后缀",
        mime_type: "application/zip",
      }),
    "VALIDATION_FAILED",
  );
  assert(
    validateUploadInitInput({
      ...base,
      file_name: "资料.PDF",
      mime_type: "application/pdf",
    }).mimeType === "application/pdf",
    "case-insensitive PDF suffix",
  );
  assert(
    validateUploadInitInput({
      ...base,
      file_name: "照片.JPEG",
      mime_type: "image/jpeg",
    }).mimeType === "image/jpeg",
    "JPEG alias suffix",
  );
  assertCode(
    () => validateUploadInitInput({ ...base, file_name: "x".repeat(201) }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateUploadInitInput({ ...base, file_name: "   " }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () =>
      validateUploadInitInput({
        kind: "avatar",
        post_id: TEST_OBJECT,
        file_name: "头像.png",
        mime_type: "image/png",
        size_bytes: 10,
      }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateUploadInitInput({ ...base, post_id: null }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateUploadInitInput({ ...base, kind: "other" }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateUploadInitInput({ ...base, attachment_id: "not-a-uuid" }),
    "VALIDATION_FAILED",
  );

  assertCode(() => validateAttachmentIdInput({}), "VALIDATION_FAILED");
  assert(
    validateAttachmentIdInput({ attachment_id: TEST_OBJECT }).attachmentId ===
      TEST_OBJECT,
    "attachment id",
  );
  assertCode(() => validatePostDeleteInput({ post_id: "x" }), "VALIDATION_FAILED");
  assertCode(
    () => validateAdminPasswordResetInput({ target_user_id: "x" }),
    "VALIDATION_FAILED",
  );
  const resetNoRedirect = validateAdminPasswordResetInput({
    target_user_id: "00000000-0000-0000-0000-000000000001",
  });
  assert(resetNoRedirect.redirectTo === undefined, "reset without redirect_to");
  const resetDev = validateAdminPasswordResetInput({
    target_user_id: "00000000-0000-0000-0000-000000000001",
    redirect_to: PASSWORD_RESET_REDIRECTS[1],
  });
  assert(resetDev.redirectTo === PASSWORD_RESET_REDIRECTS[1], "reset dev redirect");
  const resetProd = validateAdminPasswordResetInput({
    target_user_id: "00000000-0000-0000-0000-000000000001",
    redirect_to: PASSWORD_RESET_REDIRECTS[0],
  });
  assert(resetProd.redirectTo === PASSWORD_RESET_REDIRECTS[0], "reset prod redirect");
  for (const bad of [
    "https://evil.example/community/reset.html",
    "http://127.0.0.1:8123/community/reset.html?x=1",
    "http://127.0.0.1:8123/community/reset.html#x",
  ]) {
    assertCode(
      () =>
        validateAdminPasswordResetInput({
          target_user_id: "00000000-0000-0000-0000-000000000001",
          redirect_to: bad,
        }),
      "VALIDATION_FAILED",
    );
  }
}

export function runStage3ObjectKeyCases(): void {
  const expectations: Array<[string, string]> = [
    ["image/jpeg", "jpg"],
    ["image/png", "png"],
    ["image/webp", "webp"],
    ["application/pdf", "pdf"],
    ["application/zip", "zip"],
  ];
  for (const [mime, extension] of expectations) {
    const key = buildObjectKey(
      TEST_OWNER,
      TEST_OBJECT,
      mime as Parameters<typeof buildObjectKey>[2],
    );
    assert(
      key === `u/${TEST_OWNER}/${TEST_OBJECT}.${extension}`,
      `object key for ${mime}`,
    );
    assert(
      /^u\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|pdf|zip)$/.test(key),
      "object key format",
    );
  }
  assertCode(
    () => buildObjectKey("not-a-uuid", TEST_OBJECT, "image/png"),
    "INTERNAL",
  );
}

export function runStage3MagicCases(): void {
  assert(
    isMagicBytesValid(
      "image/jpeg",
      bytes([0xff, 0xd8, 0xff, 0xe0, 0x00]),
    ),
    "jpeg magic",
  );
  assert(
    isMagicBytesValid(
      "image/png",
      bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
    ),
    "png magic",
  );
  assert(
    isMagicBytesValid(
      "image/webp",
      new TextEncoder().encode("RIFFxxxxWEBP"),
    ),
    "webp magic",
  );
  assert(
    isMagicBytesValid(
      "application/pdf",
      new TextEncoder().encode("\uFEFF  \n%PDF-1.7\n"),
    ),
    "pdf with BOM and leading whitespace",
  );
  assert(
    !isMagicBytesValid(
      "application/pdf",
      new TextEncoder().encode("not a pdf"),
    ),
    "pdf invalid",
  );

  const zipHead = bytes([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
  const eocd = bytes([0x50, 0x4b, 0x05, 0x06]);
  const tailWithComment = new Uint8Array(65_558);
  tailWithComment.set(eocd, 12);
  tailWithComment.set(new TextEncoder().encode("comment"), 34);
  assert(
    isMagicBytesValid("application/zip", zipHead, tailWithComment),
    "zip with 64 KiB window comment",
  );
  assert(
    isMagicBytesValid(
      "application/zip",
      bytes([0x50, 0x4b, 0x05, 0x06]),
      bytes([0x50, 0x4b, 0x05, 0x06, 0x00, 0x00]),
    ),
    "empty zip",
  );
  assert(
    isMagicBytesValid(
      "application/zip",
      zipHead,
      bytes([0x50, 0x4b, 0x06, 0x06, 0x00]),
    ),
    "zip64 eocd accepted",
  );
  assert(
    isMagicBytesValid(
      "application/zip",
      zipHead,
      bytes([0x50, 0x4b, 0x06, 0x07, 0x00]),
    ),
    "zip64 locator accepted",
  );
  assert(
    !isMagicBytesValid("application/zip", zipHead, new TextEncoder().encode("nope")),
    "zip missing eocd",
  );
  assert(
    !isMagicBytesValid(
      "application/zip",
      new TextEncoder().encode("PK\u0001\u0002"),
      bytes([0x50, 0x4b, 0x05, 0x06]),
    ),
    "zip bad head",
  );
}

const visibilityBase = {
  kind: "post_file" as const,
  status: "ready",
  ownerId: TEST_OWNER,
  ownerStatus: "approved",
  postStatus: "published",
  postAuthorStatus: "approved",
  viewerId: null,
  viewerIsApprovedAdmin: false,
};

export function runStage3VisibilityCases(): void {
  assert(
    isAttachmentDownloadAllowed(visibilityBase),
    "anonymous can download public post file",
  );
  assert(
    !isAttachmentDownloadAllowed({ ...visibilityBase, status: "uploading" }),
    "non-ready attachment hidden",
  );
  assert(
    !isAttachmentDownloadAllowed({ ...visibilityBase, postStatus: "draft" }),
    "draft post hidden from anonymous",
  );
  assert(
    isAttachmentDownloadAllowed({
      ...visibilityBase,
      postStatus: "draft",
      viewerId: TEST_OWNER,
    }),
    "owner can download own approved draft file",
  );
  assert(
    !isAttachmentDownloadAllowed({
      ...visibilityBase,
      postStatus: "draft",
      viewerId: TEST_OWNER,
      ownerStatus: "pending",
    }),
    "pending owner cannot sign draft file",
  );
  assert(
    !isAttachmentDownloadAllowed({ ...visibilityBase, postAuthorStatus: "disabled" }),
    "disabled author hides public file",
  );
  assert(
    isAttachmentDownloadAllowed({
      ...visibilityBase,
      postStatus: "hidden",
      viewerIsApprovedAdmin: true,
    }),
    "approved admin can review hidden post file",
  );
  assert(
    isAttachmentDownloadAllowed({
      ...visibilityBase,
      kind: "avatar",
      postStatus: null,
      postAuthorStatus: null,
    }),
    "approved owner avatar public",
  );
  assert(
    !isAttachmentDownloadAllowed({
      ...visibilityBase,
      kind: "avatar",
      ownerStatus: "deleting",
      postStatus: null,
      postAuthorStatus: null,
    }),
    "deleting owner avatar hidden",
  );
  assert(
    !isAttachmentDownloadAllowed({
      ...visibilityBase,
      kind: "avatar",
      ownerStatus: "pending",
      postStatus: null,
      postAuthorStatus: null,
      viewerIsApprovedAdmin: true,
    }),
    "avatar remains hidden even for admin when owner not approved",
  );

  assert(
    buildDownloadDisposition("application/pdf", "资料 1.pdf").startsWith(
      "attachment; filename*=UTF-8''",
    ),
    "pdf attachment disposition",
  );
  assert(
    buildDownloadDisposition("image/png", "头像.png").startsWith("inline;"),
    "image inline disposition",
  );
}

export function runStage3OssPolicyCases(): void {
  assert(
    hmacSha1Base64(
      "\u000b".repeat(20),
      "Hi There",
    ) === "thcxhlUFcmTii8C2+zeMjvFGvgA=",
    "RFC 2202 HMAC-SHA1 vector",
  );

  const expiry = new Date("2026-01-01T00:00:00.000Z");
  const policy = buildPostPolicy({
    bucket: "demo-bucket",
    key: `u/${TEST_OWNER}/${TEST_OBJECT}.zip`,
    mimeType: "application/zip",
    sizeBytes: MAX_UPLOAD_BYTES,
    accessKeyId: "test-access-key-id",
    accessKeySecret: "test-access-key-secret",
    expiresAt: expiry,
  });
  assert(policy.expiration === expiry.toISOString(), "policy expiration");
  const document = JSON.parse(atob(policy.policy)) as {
    expiration: string;
    conditions: unknown[];
  };
  assert(document.expiration === expiry.toISOString(), "encoded expiration");
  assert(Array.isArray(document.conditions), "policy conditions array");
  assert(
    (document.conditions[0] as { bucket?: string }).bucket === "demo-bucket",
    "policy locks bucket",
  );
  assert(
    (document.conditions[1] as { key?: string }).key ===
      `u/${TEST_OWNER}/${TEST_OBJECT}.zip`,
    "policy locks key",
  );
  assert(
    (document.conditions[2] as Record<string, string>)["Content-Type"] ===
      "application/zip",
    "policy locks Content-Type",
  );
  const lengthRange = document.conditions[3] as unknown[];
  assert(
    lengthRange[0] === "content-length-range" &&
      lengthRange[1] === MAX_UPLOAD_BYTES &&
      lengthRange[2] === MAX_UPLOAD_BYTES,
    "policy exact content-length-range",
  );
  assert(policy.signature.length === 28, "base64 HMAC-SHA1 signature length");

  const config: OssConfig = {
    bucket: "demo-bucket",
    accessKeyId: "test-access-key-id",
    accessKeySecret: "test-access-key-secret",
    host: "demo-bucket.oss-cn-hangzhou.aliyuncs.com",
    origin: "https://demo-bucket.oss-cn-hangzhou.aliyuncs.com",
    actionUrl: "https://demo-bucket.oss-cn-hangzhou.aliyuncs.com/",
  };

  const fullEndpoint = resolveOssEndpoint(
    "demo-bucket",
    "cn-hangzhou",
    "https://demo-bucket.oss-cn-hangzhou.aliyuncs.com/",
  );
  assert(
    fullEndpoint.host === "demo-bucket.oss-cn-hangzhou.aliyuncs.com",
    "full bucket endpoint host",
  );
  assert(
    fullEndpoint.actionUrl ===
      "https://demo-bucket.oss-cn-hangzhou.aliyuncs.com/",
    "full bucket endpoint action has trailing slash",
  );

  const regional = resolveOssEndpoint(
    "demo-bucket",
    "oss-cn-hangzhou",
    "https://oss-cn-hangzhou.aliyuncs.com",
  );
  assert(
    regional.host === "demo-bucket.oss-cn-hangzhou.aliyuncs.com",
    "regional endpoint gets bucket subdomain",
  );
  assert(
    regional.actionUrl === "https://demo-bucket.oss-cn-hangzhou.aliyuncs.com/",
    "regional endpoint action is bucket root",
  );
  assert(
    !regional.actionUrl.includes("demo-bucket/"),
    "action must not contain object path",
  );

  const custom = resolveOssEndpoint(
    "demo-bucket",
    "cn-hangzhou",
    "cdn.example.test",
  );
  assert(custom.actionUrl === "https://cdn.example.test/", "custom CNAME action");
  assertCode(
    () =>
      resolveOssEndpoint(
        "demo-bucket",
        "cn-hangzhou",
        "other-bucket.oss-cn-hangzhou.aliyuncs.com",
      ),
    "INTERNAL",
  );
  assertCode(
    () =>
      resolveOssEndpoint(
        "demo-bucket",
        "cn-hangzhou",
        "https://demo-bucket.oss-cn-hangzhou.aliyuncs.com/object/path",
      ),
    "INTERNAL",
  );

  const created = createPostPolicy(
    config,
    `u/${TEST_OWNER}/${TEST_OBJECT}.zip`,
    "application/zip",
    1024,
    expiry,
  );
  assert(
    created.expires_at ===
      new Date(expiry.getTime() + 300_000).toISOString(),
    "upload PostPolicy expires in about 5 minutes",
  );
  assert(
    created.host === "https://demo-bucket.oss-cn-hangzhou.aliyuncs.com/",
    "upload action is bucket root with trailing slash",
  );
  assert(!created.host.includes("u/"), "upload action excludes object path");
  assert(created.key.endsWith(".zip"), "upload policy key");
  assert(
    created.success_action_status === "201",
    "upload success status",
  );
  assert(created.OSSAccessKeyId === config.accessKeyId, "upload AK id");

  const now = new Date("2026-01-01T00:00:00.000Z");
  const signed = signDownloadUrl(config, {
    key: `u/${TEST_OWNER}/${TEST_OBJECT}.pdf`,
    ttlSeconds: DOWNLOAD_URL_TTL_SECONDS,
    disposition: buildDownloadDisposition("application/pdf", "资料.pdf"),
    now,
  });
  const expectedExpires = Math.floor(now.getTime() / 1000) +
    DOWNLOAD_URL_TTL_SECONDS;
  assert(
    signed.expires_at === new Date(expectedExpires * 1000).toISOString(),
    "download expires in 120 seconds",
  );
  assert(
    signed.url.includes(`Expires=${expectedExpires}`),
    "signed URL expiry parameter",
  );
  assert(
    signed.url.includes("response-content-disposition="),
    "signed URL response disposition",
  );
  assert(
    signed.url.includes("OSSAccessKeyId=test-access-key-id"),
    "signed URL carries only public access key id",
  );
  assert(
    !signed.url.includes(config.accessKeySecret),
    "signed URL excludes access key secret",
  );
}

export function runStage3AccountSecurityCases(): void {
  assert(
    constantTimeEqual("token-value", "token-value"),
    "constant time equal strings",
  );
  assert(
    !constantTimeEqual("token-value", "token-valuf"),
    "constant time detects difference",
  );
  assert(
    !constantTimeEqual("short", "a-longer-token"),
    "constant time detects length difference",
  );

  const selfDelete = validateAccountDeleteInput({
    confirm: ACCOUNT_DELETE_CONFIRM,
  });
  assert(selfDelete.targetUserId === null, "self delete target");
  const adminDelete = validateAccountDeleteInput({
    target_user_id: TEST_OBJECT,
    confirm: ACCOUNT_DELETE_CONFIRM,
  });
  assert(adminDelete.targetUserId === TEST_OBJECT, "admin delete target");
  assertCode(
    () => validateAccountDeleteInput({ confirm: "delete" }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateAccountDeleteInput({
      target_user_id: "not-a-uuid",
      confirm: ACCOUNT_DELETE_CONFIRM,
    }),
    "VALIDATION_FAILED",
  );

  assert(validateCleanupInput({ mode: "expired" }).mode === "expired", "cleanup mode");
  assertCode(() => validateCleanupInput({ mode: "everything" }), "VALIDATION_FAILED");

  assert(accountStatusError("pending") === "ACCOUNT_PENDING", "pending mapping");
  assert(accountStatusError("rejected") === "ACCOUNT_REJECTED", "rejected mapping");
  assert(accountStatusError("disabled") === "ACCOUNT_DISABLED", "disabled mapping");
  assert(accountStatusError("deleting") === "ACCOUNT_DELETING", "deleting mapping");
  assert(accountStatusError("approved") === null, "approved mapping");
  assert(accountStatusError(null) === "FORBIDDEN", "missing profile mapping");
  assert(DOWNLOAD_URL_TTL_SECONDS === 120, "download TTL is exactly 120 seconds");

  const now = new Date("2026-01-01T00:00:00.000Z");
  const reset = buildPasswordResetResponse("https://example.test/recovery?token=x", now);
  assert(
    Object.keys(reset).sort().join(",") === "expires_at,link",
    "password reset response has no metadata/write fields",
  );
  assert(
    reset.expires_at ===
      new Date(now.getTime() + PASSWORD_RESET_LINK_TTL_SECONDS * 1000).toISOString(),
    "password reset expiry is display-only",
  );
  assert(
    buildPasswordResetResponse("https://example.test/recovery?token=x", now).link ===
      reset.link,
    "password reset link returned only in response",
  );
  assertCode(
    () => buildPasswordResetResponse("", now),
    "UPSTREAM_ERROR",
  );
}

export function runGovernanceCases(): void {
  const uuid = "00000000-0000-0000-0000-000000000001";

  /* 举报输入：原因枚举 + detail ≤200 且空串归一 null */
  const report = validateReportCreateInput({
    target_type: "post",
    target_id: uuid,
    reason: "spam",
    detail: "  加我微信  ",
  });
  assert(
    report.reason === "spam" && report.detail === "加我微信" &&
      report.targetType === "post",
    "report create input",
  );
  assert(
    validateReportCreateInput({
      target_type: "comment",
      target_id: uuid,
      reason: "other",
      detail: "",
    }).detail === null,
    "report detail empty → null",
  );
  assertCode(
    () =>
      validateReportCreateInput({
        target_type: "post",
        target_id: uuid,
        reason: "bad",
      }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () =>
      validateReportCreateInput({
        target_type: "post",
        target_id: uuid,
        reason: "spam",
        detail: "x".repeat(201),
      }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () =>
      validateReportCreateInput({
        target_type: "user",
        target_id: uuid,
        reason: "spam",
      }),
    "VALIDATION_FAILED",
  );

  assert(
    validateReportReviewInput({
      report_id: uuid,
      action: "uphold",
      note: " 确认违规 ",
    }).note === "确认违规",
    "report review input",
  );
  assertCode(
    () =>
      validateReportReviewInput({ report_id: uuid, action: "hide", note: "x" }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateReportReviewInput({ report_id: uuid, action: "uphold" }),
    "VALIDATION_FAILED",
  );

  /* 申诉输入：理由必填 1–500 */
  assert(
    validateAppealCreateInput({
      target_type: "post",
      target_id: uuid,
      reason: " 误判 ",
    }).reason === "误判",
    "appeal create input",
  );
  assertCode(
    () =>
      validateAppealCreateInput({
        target_type: "post",
        target_id: uuid,
        reason: " ",
      }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () =>
      validateAppealCreateInput({
        target_type: "post",
        target_id: uuid,
        reason: "x".repeat(501),
      }),
    "VALIDATION_FAILED",
  );
  assert(
    validateAppealReviewInput({ appeal_id: uuid, action: "approve", note: "恢复" })
      .action === "approve",
    "appeal review input",
  );
  assertCode(
    () =>
      validateAppealReviewInput({ appeal_id: uuid, action: "uphold", note: "x" }),
    "VALIDATION_FAILED",
  );

  /* 管理台列表输入：reports / appeals 的状态枚举 */
  assert(
    validateAdminReadInput({ action: "reports", status: "resolved" }).action ===
      "reports",
    "admin reports read input",
  );
  assert(
    validateAdminReadInput({ action: "appeals", status: "approved" }).status ===
      "approved",
    "admin appeals read input",
  );
  assertCode(
    () => validateAdminReadInput({ action: "reports", status: "approved" }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateAdminReadInput({ action: "appeals", status: "resolved" }),
    "VALIDATION_FAILED",
  );
  assertCode(
    () => validateAdminReadInput({ action: "reports", q: "x" }),
    "VALIDATION_FAILED",
  );

  /* 状态机镜像：pending 才能处理；uphold/approve 才联动 hide/restore */
  const rUpheld = reportReviewOutcome("uphold", "pending", "published");
  assert(
    rUpheld.status === "resolved" && rUpheld.hideTarget === true,
    "uphold → resolved + hide",
  );
  const rUpholdHidden = reportReviewOutcome("uphold", "pending", "hidden");
  assert(
    rUpholdHidden.status === "resolved" && rUpholdHidden.hideTarget === false,
    "uphold on already hidden target still resolves",
  );
  assert(
    reportReviewOutcome("dismiss", "pending", "published").status === "rejected",
    "dismiss → rejected",
  );
  assert(
    reportReviewOutcome("uphold", "resolved", "published").error ===
      "STATE_CONFLICT",
    "processed report is not reviewable",
  );

  const aApproved = appealReviewOutcome("approve", "pending", "hidden");
  assert(
    aApproved.status === "approved" && aApproved.restoreTarget === true,
    "approve → approved + restore",
  );
  assert(
    appealReviewOutcome("approve", "pending", "published").restoreTarget === false,
    "approve on already published target still approves",
  );
  assert(
    appealReviewOutcome("reject", "pending", "hidden").status === "rejected",
    "reject → rejected",
  );
  assert(
    appealReviewOutcome("approve", "rejected", "hidden").error ===
      "STATE_CONFLICT",
    "processed appeal is not reviewable",
  );
}

export function runPureCases(): void {
  runPolicyCases();
  runValidationCases();
  runGovernanceCases();
  runErrorCases();
  runCorsCases();
  runStage3UploadValidationCases();
  runStage3ObjectKeyCases();
  runStage3MagicCases();
  runStage3VisibilityCases();
  runStage3OssPolicyCases();
  runStage3AccountSecurityCases();
}
