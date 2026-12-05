#!/usr/bin/env python3
"""电创导航 · 社区 Edge Functions / 0013 静态检查（不联网、不需要凭据/Deno/Postgres）。

运行：python supabase/functions/tests/static_checks.py
退出码 0 = 全部通过；1 = 有不一致。只读取仓库文件，不连接任何云服务。
"""

from __future__ import annotations

import re
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]  # supabase/functions
SUPABASE = ROOT.parent
PROJECT = SUPABASE.parent
ALLOWED_DIRS = {
    "_shared",
    "account-apply",
    "admin-review",
    "admin-read",
    "post-mutation",
    "post-update-published",
    "comment-create",
    "admin-moderate",
    "admin-content-write",
    "report-create",
    "report-review",
    "appeal-create",
    "appeal-review",
    "upload-init",
    "upload-complete",
    "upload-cancel",
    "attachment-download-url",
    "post-delete",
    "account-delete",
    "cleanup-uploads",
    "admin-password-reset",
    "tests",
}
STAGE3_FUNCTIONS = [
    "upload-init",
    "upload-complete",
    "upload-cancel",
    "attachment-download-url",
    "post-delete",
    "account-delete",
    "cleanup-uploads",
    "admin-password-reset",
]
VERIFY_JWT_FALSE = {"attachment-download-url", "cleanup-uploads"}
STAGE3_WRITE_FILES = {
    "_shared/store.ts",
    "upload-complete/index.ts",
    "post-delete/index.ts",
    "account-delete/index.ts",
    "cleanup-uploads/index.ts",
    "admin-password-reset/index.ts",
}
EXPECTED_FUNCTIONS = {
    "account-apply",
    "admin-review",
    "admin-read",
    "post-mutation",
    "post-update-published",
    "comment-create",
    "admin-moderate",
    "admin-content-write",
    "report-create",
    "report-review",
    "appeal-create",
    "appeal-review",
    *STAGE3_FUNCTIONS,
}
REQUIRED = [
    "_shared/errors.ts",
    "_shared/cors.ts",
    "_shared/http.ts",
    "_shared/config.ts",
    "_shared/db.ts",
    "_shared/auth.ts",
    "_shared/validate.ts",
    "_shared/ratelimit.ts",
    "_shared/store.ts",
    "_shared/read_all.ts",
    "_shared/anon_ratelimit.ts",
    "_shared/oss.ts",
    "_shared/attachment_policy.ts",
    "_shared/stage3_validate.ts",
    "_shared/security.ts",
    "_shared/optional_auth.ts",
    "_shared/admin_auth.ts",
    "account-apply/index.ts",
    "admin-review/index.ts",
    "admin-read/index.ts",
    "admin-content-write/index.ts",
    "report-create/index.ts",
    "report-review/index.ts",
    "appeal-create/index.ts",
    "appeal-review/index.ts",
    "tests/index_test.ts",
    "tests/pure_cases.ts",
    "tests/policy_spec.ts",
    "tests/run_pure_cases.ts",
    "tests/http_smoke.example.ts",
    "tests/README.md",
    *[f"{name}/index.ts" for name in STAGE3_FUNCTIONS],
]
ERROR_CODES = [
    "VALIDATION_FAILED", "UNAUTHENTICATED", "ACCOUNT_PENDING",
    "ACCOUNT_REJECTED", "ACCOUNT_DISABLED", "ACCOUNT_DELETING",
    "FORBIDDEN", "NOT_FOUND", "STATE_CONFLICT", "FILE_TOO_LARGE",
    "FILE_TYPE_UNSUPPORTED", "QUOTA_EXCEEDED", "UPLOAD_VERIFY_FAILED",
    "RATE_LIMITED", "INTERNAL", "UPSTREAM_ERROR",
]

fails: list[str] = []


def fail(message: str) -> None:
    fails.append(message)


def text(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def code_only(value: str) -> str:
    return "\n".join(
        line for line in value.splitlines() if not line.strip().startswith("//")
    )


def main() -> int:
    for rel in REQUIRED:
        if not (ROOT / rel).is_file():
            fail(f"missing file: {rel}")

    for child in ROOT.iterdir():
        if child.is_dir() and child.name not in ALLOWED_DIRS:
            fail(f"unexpected directory: {child.name}")
        if child.is_file():
            fail(f"unexpected file at functions root: {child.name}")

    # 旧的非事务实现必须移除，避免被误用。
    for obsolete in ("_shared/admins.ts", "_shared/policy.ts", "_shared/audit.ts"):
        if (ROOT / obsolete).exists():
            fail(f"obsolete non-transactional module still present: {obsolete}")

    production = [p for p in ROOT.rglob("*.ts") if "tests" not in p.parts]
    for path in production:
        rel = path.relative_to(ROOT).as_posix()
        t = path.read_text(encoding="utf-8")

        if re.search(r'from\s+["\'](?:npm:|jsr:|https?://)', t):
            fail(f"external module import: {rel}")
        for imported in re.findall(r'from\s+["\']([^"\']+)["\']', t):
            if not imported.startswith("."):
                fail(f"non-relative import in {rel}: {imported}")
        if "console." in t:
            fail(f"console logging in production file: {rel}")
        if re.search(r'select\s*:\s*["\']\*["\']', t):
            fail(f"select=* pattern: {rel}")
        if re.search(r'Access-Control-Allow-Origin["\']?\s*[:=]\s*["\']\*', t):
            fail(f"wildcard CORS: {rel}")
        if re.search(r"\bdelete\s+from\b", t, re.I):
            fail(f"direct SQL delete text: {rel}")
        # 阶段 2 的本地 INSERT/PATCH 便捷封装仍然禁止；阶段 3 的统一写路径
        # 只允许通过 _shared/store.ts 的显式函数。
        if "dbInsert(" in t or "dbPatch(" in t:
            fail(f"legacy local DB write helper: {rel}")
        if "/rest/v1/" in t and rel not in ("_shared/db.ts", "_shared/store.ts"):
            fail(f"direct PostgREST access outside db/store: {rel}")
        if re.search(r"\bdb(?:InsertRow|UpdateRows|DeleteRows)\b", t) and \
                rel not in STAGE3_WRITE_FILES:
            fail(f"Stage-3 DB write helper used outside allowlist: {rel}")

    for name in EXPECTED_FUNCTIONS:
        index = f"{name}/index.ts"
        index_text = text(index)
        if "Deno.serve(" not in index_text:
            fail(f"{index} does not call Deno.serve")
        for helper in ("jsonSuccess", "jsonError", "handlePreflight"):
            if helper not in index_text:
                fail(f"{index} missing unified HTTP helper {helper}")

    for name in STAGE3_FUNCTIONS:
        index_text = text(f"{name}/index.ts")
        for code in re.findall(r'AppError\("([A-Z_]+)"\)', index_text):
            if code not in ERROR_CODES:
                fail(f"{name}/index.ts uses unknown error code {code}")

    errors = text("_shared/errors.ts")
    for code in ERROR_CODES:
        if code not in errors:
            fail(f"error code missing: {code}")

    http = text("_shared/http.ts")
    if "Cache-Control" not in http or "no-store" not in http:
        fail("http.ts missing no-store")
    if "Vary" not in http or "Authorization" not in http:
        fail("http.ts missing Vary Authorization")
    if "Retry-After" not in http:
        fail("http.ts missing Retry-After")

    auth = text("_shared/auth.ts")
    for token in ("/auth/v1/user", "app_metadata", "profiles"):
        if token not in auth:
            fail(f"auth.ts missing {token}")
    if "/auth/v1/admin/users" in auth or "listAuthUsers" in auth:
        fail("auth.ts still contains Auth Admin API list/get logic")

    db = text("_shared/db.ts")
    if "isErrorCode" not in db or 'body as { message?: unknown }' not in db:
        fail("db.ts does not map DB error tokens")
    if "UPSTREAM_ERROR" not in db:
        fail("db.ts missing generic upstream mapping")

    admin_read = text("admin-read/index.ts")
    admin_read_code = code_only(admin_read)
    for field in (
        "pending_applications", "application_detail", "audit", "member_quota",
        "hidden_content", "hidden_comments", "dashboard_counts", "account_history", "admin_content",
        "audit_log", "storage_stats", "attachments",
        "real_name", "student_id", "quota_limit",
    ):
        if field not in admin_read_code:
            fail(f"admin-read missing {field}")
    if "object_key" in admin_read_code:
        fail("admin-read contains object_key")
    if "email" in admin_read_code.lower():
        fail("admin-read contains email")

    admin_review = text("admin-review/index.ts")
    if 'dbRpc<ReviewRpcResult>("admin_review"' not in admin_review:
        fail("admin-review does not call admin_review RPC")
    for forbidden in ("dbPatch(", "dbInsert(", "writeAdminAction(", "listAuthUsers", "/auth/v1/admin/users"):
        if forbidden in admin_review:
            fail(f"admin-review still contains local write/Admin API logic: {forbidden}")
    if "requireAdmin" not in admin_review or "enforceUserRateLimit" not in admin_review:
        fail("admin-review missing Edge auth/rate checks")

    account_apply = text("account-apply/index.ts")
    if 'dbRpc<ApplyRpcResult>("account_apply"' not in account_apply:
        fail("account-apply does not call account_apply RPC")
    for forbidden in ("dbPatch(", "dbInsert(", "profile_private"):
        if forbidden in code_only(account_apply):
            fail(f"account-apply still contains local DB write logic: {forbidden}")
    if "requireUser" not in account_apply or "enforceUserRateLimit" not in account_apply:
        fail("account-apply missing Edge auth/rate checks")

    # 0013 migration / 003 test / manual 003 必须存在且一一对应。
    migration_path = SUPABASE / "migrations" / "0013_account_workflows.sql"
    test_path = SUPABASE / "tests" / "003_account_workflow_checks.sql"
    manual_path = SUPABASE / "manual" / "003_account_workflows.sql"
    for path in (migration_path, test_path, manual_path):
        if not path.is_file():
            fail(f"missing SQL file: {path.relative_to(PROJECT).as_posix()}")
            continue

    migration = read(migration_path)
    test_sql = read(test_path)
    manual = read(manual_path)

    for token in (
        "create or replace function public.account_apply",
        "create or replace function public.admin_review",
        "security definer",
        "set search_path = public, pg_temp",
        "pg_advisory_xact_lock",
        "auth.users",
        "raw_app_meta_data",
        "admin_actions",
        "public.posts",
        "grant execute",
        "service_role",
        "revoke all",
    ):
        if token not in migration:
            fail(f"0013 migration missing {token}")
    for forbidden in ("create table", "alter table", "drop table"):
        if forbidden in migration.lower():
            fail(f"0013 migration must not contain {forbidden}")

    if "to_regprocedure" not in test_sql:
        fail("003 checks missing function signature checks")
    for token in ("account_apply", "admin_review", "admin_actions", "raw_app_meta_data"):
        if token not in test_sql:
            fail(f"003 checks missing {token}")

    if migration not in manual:
        fail("manual 003 does not contain the exact 0013 migration text")
    if test_sql not in manual:
        fail("manual 003 does not contain the exact 003 checks text")
    if "begin;" not in manual or "commit;" not in manual:
        fail("manual 003 is not a single begin/commit transaction")
    if "notify pgrst, 'reload schema'" not in manual:
        fail("manual 003 missing PostgREST schema reload")
    if "001_initial_install" in manual:
        fail("manual 003 must not include the initial installer")

    # 0014 内容事务 RPC / 004 检查 / manual 004
    migration4 = SUPABASE / "migrations" / "0014_content_workflows.sql"
    test4 = SUPABASE / "tests" / "004_content_workflow_checks.sql"
    manual4 = SUPABASE / "manual" / "004_content_workflows.sql"
    for path in (migration4, test4, manual4):
        if not path.is_file():
            fail(f"missing SQL file: {path.relative_to(PROJECT).as_posix()}")
            continue
    if migration4.is_file() and test4.is_file() and manual4.is_file():
        sql4 = read(migration4)
        t4 = read(test4)
        m4 = read(manual4)
        for token in (
            "create or replace function public.post_mutation",
            "create or replace function public.post_update_published",
            "create or replace function public.comment_create",
            "create or replace function public.admin_moderate",
            "create or replace function public._content_details_valid",
            "security definer",
            "set search_path = public, pg_temp",
            "pg_advisory_xact_lock",
            "raw_app_meta_data",
            "admin_actions",
            "attachments",
            "published_at",
            "is_featured",
            "grant execute",
            "service_role",
            "revoke all",
        ):
            if token not in sql4:
                fail(f"0014 migration missing {token}")
        for forbidden in ("create table", "alter table", "drop table", "create or replace function public.post_delete"):
            if forbidden in sql4.lower():
                fail(f"0014 migration must not contain {forbidden}")
        for token in (
            "to_regprocedure", "post_mutation", "post_update_published",
            "comment_create", "admin_moderate", "admin_actions",
            "raw_app_meta_data", "has_function_privilege",
        ):
            if token not in t4:
                fail(f"004 checks missing {token}")
        if sql4 not in m4:
            fail("manual 004 does not contain exact 0014 migration")
        if t4 not in m4:
            fail("manual 004 does not contain exact 004 checks")
        for token in ("begin;", "commit;", "notify pgrst, 'reload schema'", "post_mutation"):
            if token not in m4:
                fail(f"manual 004 missing {token}")
        if "to_regprocedure('public.post_mutation(uuid,uuid,text)') is not null" not in m4:
            fail("manual 004 missing idempotent precheck")
        if "001_initial_install" in m4:
            fail("manual 004 must not include initial installer")
    # -----------------------------------------------------------------------
    # S100 治理：0028 举报/申诉（表 + RLS + RPC）/ 006 行为断言 / 四 Edge 函数
    # -----------------------------------------------------------------------
    migration28 = SUPABASE / "migrations" / "0028_reports_appeals.sql"
    test6 = SUPABASE / "tests" / "006_reports_appeals_checks.sql"
    for path in (migration28, test6):
        if not path.is_file():
            fail(f"missing SQL file: {path.relative_to(PROJECT).as_posix()}")

    if migration28.is_file() and test6.is_file():
        sql28 = read(migration28)
        t6 = read(test6)
        for token in (
            "create table public.reports",
            "create table public.appeals",
            "create policy reports_insert_own",
            "create policy reports_select_own",
            "create policy reports_admin_all",
            "create policy appeals_insert_own",
            "create policy appeals_select_own",
            "create policy appeals_admin_all",
            "reports_reporter_target_unique",
            "appeals_target_unique",
            "create or replace function public.report_create",
            "create or replace function public.report_review",
            "create or replace function public.appeal_create",
            "create or replace function public.appeal_review",
            "create or replace function public.admin_dashboard_counts",
            "security definer",
            "set search_path = public, pg_temp",
            "pg_advisory_xact_lock",
            "admin_moderate",
            "grant execute",
            "service_role",
            "revoke all",
            "reports_pending",
            "appeals_pending",
        ):
            if token not in sql28:
                fail(f"0028 migration missing {token}")
        if "alter table public.admin_actions" not in sql28:
            fail("0028 migration must extend admin_actions constraints")
        # 回滚注释里允许出现 down 语句；只扫描可执行行。
        sql28_code = "\n".join(
            line for line in sql28.splitlines()
            if not line.strip().startswith("--")
        )
        for forbidden in ("drop table", "delete from"):
            if forbidden in sql28_code.lower():
                fail(f"0028 migration must not contain {forbidden}")
        for token in (
            "to_regprocedure",
            "report_create",
            "report_review",
            "appeal_create",
            "appeal_review",
            "admin_moderate",
            "reports_reporter_target_unique",
            "appeals_target_unique",
            "has_column_privilege",
            "pg_policies",
            "set local role authenticated",
            "request.jwt.claims",
            "reports_pending",
        ):
            if token not in t6:
                fail(f"006 checks missing {token}")
        if "begin;" not in t6 or "rollback;" not in t6 or "commit;" in t6:
            fail("006 checks must be a single begin/rollback transaction (no residue)")
        if "insert into auth.users" not in t6:
            fail("006 checks must seed in-transaction test users for the state machine")

    gov_functions = {
        "report-create/index.ts": (
            'dbRpc<ReportCreateRpcResult>("report_create"',
            r'enforceUserRateLimit\(\s*"report-create",\s*user\.user\.id,\s*20,\s*3_600',
            ("requireUser", "validateReportCreateInput"),
        ),
        "report-review/index.ts": (
            'dbRpc<ReportReviewRpcResult>("report_review"',
            r'enforceUserRateLimit\(\s*"report-review",\s*admin\.user\.id,\s*120,\s*3_600',
            ("requireAdmin", "validateReportReviewInput"),
        ),
        "appeal-create/index.ts": (
            'dbRpc<AppealCreateRpcResult>("appeal_create"',
            r'enforceUserRateLimit\(\s*"appeal-create",\s*user\.user\.id,\s*10,\s*3_600',
            ("requireUser", "validateAppealCreateInput"),
        ),
        "appeal-review/index.ts": (
            'dbRpc<AppealReviewRpcResult>("appeal_review"',
            r'enforceUserRateLimit\(\s*"appeal-review",\s*admin\.user\.id,\s*120,\s*3_600',
            ("requireAdmin", "validateAppealReviewInput"),
        ),
    }
    for rel, (rpc_call, rate_pattern, needles) in gov_functions.items():
        body = text(rel)
        if rpc_call not in body:
            fail(f"{rel} missing RPC {rpc_call}")
        if not re.search(rate_pattern, body):
            fail(f"{rel} missing rate-limit pattern {rate_pattern}")
        for needle in needles:
            if needle not in body:
                fail(f"{rel} missing {needle}")

    admin_read_body = text("admin-read/index.ts")
    for token in (
        'case "reports"',
        'case "appeals"',
        "adminReports",
        "adminAppeals",
        "reports_pending",
        "appeals_pending",
        "targetSummaries",
    ):
        if token not in admin_read_body:
            fail(f"admin-read missing S100 token {token}")

    validate_body = text("_shared/validate.ts")
    for token in (
        "validateReportCreateInput",
        "validateReportReviewInput",
        "validateAppealCreateInput",
        "validateAppealReviewInput",
        "REPORT_REASONS",
        '"reports"',
        '"appeals"',
        '"hidden_comments"',
    ):
        if token not in validate_body:
            fail(f"_shared/validate.ts missing S100 token {token}")

    # -----------------------------------------------------------------------
    # S102（T40）：0029 配额删除兜底触发器 / 007 行为断言
    # -----------------------------------------------------------------------
    migration29 = SUPABASE / "migrations" / "0029_quota_delete_fallback.sql"
    test7 = SUPABASE / "tests" / "007_quota_fallback_checks.sql"
    for path in (migration29, test7):
        if not path.is_file():
            fail(f"missing SQL file: {path.relative_to(PROJECT).as_posix()}")

    if migration29.is_file() and test7.is_file():
        sql29 = read(migration29)
        t7 = read(test7)
        for token in (
            "create or replace function public.refund_attachment_quota_on_delete",
            "after delete on public.attachments",
            "for each row execute function public.refund_attachment_quota_on_delete",
            "old.quota_settled",
            "greatest(0",
            "old.size_bytes",
            "security definer",
            "set search_path = public, pg_temp",
            "revoke all",
            "anon, authenticated, service_role",
        ):
            if token not in sql29:
                fail(f"0029 migration missing {token}")
        # 迁移本身不得删业务行（兜底只回退配额）；注释里的 down 语句不计。
        sql29_code = "\n".join(
            line for line in sql29.splitlines()
            if not line.strip().startswith("--")
        )
        if "delete from" in sql29_code.lower():
            fail("0029 migration must not delete business rows")
        for token in (
            "to_regprocedure",
            "attachments_refund_quota_on_delete",
            "quota_settled",
            "release_upload",
            "greatest",
            "STATE_CONFLICT",
            "attachments_settled_flag",
            "prosecdef",
        ):
            if token not in t7:
                fail(f"007 checks missing {token}")
        if "begin;" not in t7 or "rollback;" not in t7 or "commit;" in t7:
            fail("007 checks must be a single begin/rollback transaction (no residue)")

    # 旧命名的 cleanup 文件不得存在；阶段 3 只允许 0015_cleanup_cron.sql。
    for forbidden_file in (
        SUPABASE / "migrations" / "0014_cleanup_cron.sql",
        SUPABASE / "migrations" / "0013_cleanup_cron.sql",
        SUPABASE / "manual" / "0014_cleanup_cron.sql",
    ):
        if forbidden_file.exists():
            fail(f"legacy cleanup file must not exist: {forbidden_file.name}")

    # -----------------------------------------------------------------------
    # 阶段 3：8 个 Edge 函数、config.toml verify_jwt、0015 cleanup cron
    # -----------------------------------------------------------------------
    download = text("attachment-download-url/index.ts")
    download_code = code_only(download)
    if "DOWNLOAD_URL_TTL_SECONDS" not in download:
        fail("attachment-download-url missing DOWNLOAD_URL_TTL_SECONDS")
    for field in ("expires_at", "filename", "content_type", "disposition"):
        if field not in download_code:
            fail(f"attachment-download-url missing response field {field}")
    download_response = download_code.split("return jsonSuccess(", 1)[-1].split(
        "}, requestId",
        1,
    )[0]
    if "object_key" in download_response:
        fail("attachment-download-url returns object_key")
    if "OSSAccessKeyId" in download_response or \
            "access_key_secret" in download_response:
        fail("attachment-download-url exposes OSS AK fields")

    stage3_validate = text("_shared/stage3_validate.ts")
    if "DOWNLOAD_URL_TTL_SECONDS = 120" not in stage3_validate:
        fail("download URL TTL must be exactly 120 seconds")
    for needle in (
        "PASSWORD_RESET_REDIRECTS",
        "https://ww2186874-cyber.github.io/dianchuang-nav/community/reset.html",
        "http://127.0.0.1:8123/community/reset.html",
        "redirect_to",
    ):
        if needle not in stage3_validate:
            fail(f"stage3_validate missing T55 marker {needle}")

    cleanup = text("cleanup-uploads/index.ts")
    if "constantTimeEqual" not in cleanup:
        fail("cleanup-uploads must use constant-time token comparison")
    if "x-cleanup-token" not in cleanup and "CLEANUP_TOKEN_HEADER" not in cleanup:
        fail("cleanup-uploads missing x-cleanup-token header")
    if "requireAdmin" not in cleanup:
        fail("cleanup-uploads missing admin JWT fallback")
    if "MAX_ORPHAN_SCAN_KEYS" not in cleanup or "MAX_ORPHAN_DELETES_PER_RUN" not in cleanup:
        fail("cleanup-uploads missing per-run listing/deletion budget")
    if "ORPHAN_FIRST_PAGE_KEYS = 100" not in cleanup:
        fail("cleanup-uploads must use a small first orphan page for cold start")
    if "ORPHAN_LIST_TIMEOUT_MS = 8_000" not in cleanup or "ORPHAN_LIST_ATTEMPTS = 2" not in cleanup:
        fail("cleanup-uploads must keep extended cold-start listing timeout/retry")
    if "listObjectKeysPage" not in cleanup or "listAllObjectKeys" in cleanup:
        fail("cleanup-uploads should page OSS list locally, not use the fixed 2.5s helper")
    if "errorCode" not in cleanup or "error: errorCode" not in cleanup:
        fail("cleanup_run should record failure reason")
    if "dbSelect<AttachmentRow>" not in cleanup:
        fail("cleanup-uploads should use bounded dbSelect for stale rows")

    stage3_rate_limits = {
        "upload-init/index.ts": [
            r'enforceUserRateLimit\(\s*"upload-init",\s*user\.id,\s*30,\s*3_600',
            r'enforceUserRateLimit\(\s*"upload-init-daily",\s*user\.id,\s*200,\s*86_400',
        ],
        "upload-complete/index.ts": [
            r'enforceUserRateLimit\(\s*"upload-complete",\s*user\.id,\s*60,\s*3_600',
        ],
        "attachment-download-url/index.ts": [
            r'enforceUserRateLimit\(\s*"attachment-download",\s*viewer\.id,\s*60,\s*3_600',
            r'enforceAnonymousRateLimit\(\s*"attachment-download-anon",\s*getClientIp\(req\),\s*20,\s*3_600',
        ],
        "post-delete/index.ts": [
            r'enforceUserRateLimit\(\s*"post-delete",\s*user\.id,\s*30,\s*3_600',
            r'enforceUserRateLimit\(\s*"post-delete-daily",\s*user\.id,\s*200,\s*86_400',
        ],
        "account-delete/index.ts": [
            r'enforceUserRateLimit\(\s*"account-delete",\s*user\.id,\s*3,\s*86_400',
            r'enforceUserRateLimit\(\s*"account-delete-admin",\s*user\.id,\s*120,\s*3_600',
        ],
        "admin-password-reset/index.ts": [
            r'enforceUserRateLimit\(\s*"admin-password-reset",\s*admin\.user\.id,\s*120,\s*3_600',
        ],
    }
    for rel, patterns in stage3_rate_limits.items():
        body = text(rel)
        for pattern in patterns:
            if not re.search(pattern, body):
                fail(f"{rel} missing rate-limit pattern {pattern}")

    upload_complete = text("upload-complete/index.ts")
    upload_complete_code = code_only(upload_complete)
    for needle in [
        "HEAD_PROBE_TIMEOUT_MS = 5_000",
        "RANGE_TIMEOUT_MS = 5_000",
        "verification_method",
        '"head_range"',
        '"degraded_upstream"',
        "verified",
    ]:
        if needle not in upload_complete_code:
            fail(f"upload-complete missing formal verification marker {needle}")
    if "headObject(" not in upload_complete_code or "readRange(" not in upload_complete_code:
        fail("upload-complete must still try HEAD/Range verification first")
    if "UNVERIFIED_SHA256" in upload_complete_code or "declared_sha256" in upload_complete_code:
        fail("upload-complete must not use the legacy declared_sha256 sentinel")
    marker_pos = upload_complete_code.find('verification_method: verified ? "head_range"')
    commit_pos = upload_complete_code.find('"commit_upload"')
    if marker_pos < 0 or commit_pos < 0 or marker_pos > commit_pos:
        fail("upload-complete must persist verification marker before commit_upload settlement")
    if "console.error(" in upload_complete_code:
        fail("upload-complete must not keep debug stage logs")

    # S140：管理员删附件（C12）/ 硬删帖（T21）——Edge 必须走 OSS 删除 + RPC 结算，不得裸删行。
    admin_moderate = text("admin-moderate/index.ts")
    for needle in (
        "admin_attachment_begin_delete",
        "admin_attachment_finish_delete",
        "deleteObject",
        "getOssConfig",
    ):
        if needle not in admin_moderate:
            fail(f"admin-moderate missing attachment delete marker {needle}")
    admin_content_write = text("admin-content-write/index.ts")
    for needle in (
        "admin_post_purge_begin",
        "admin_post_purge_finish",
        "admin_attachment_finish_delete",
        "deleteObject",
    ):
        if needle not in admin_content_write:
            fail(f"admin-content-write missing purge marker {needle}")
    migration34 = SUPABASE / "migrations" / "0034_admin_purge_attachment.sql"
    if not migration34.is_file():
        fail("missing migration 0034_admin_purge_attachment.sql")
    else:
        sql34 = read(migration34)
        for needle in (
            "admin_attachment_begin_delete",
            "admin_attachment_finish_delete",
            "admin_post_purge_begin",
            "admin_post_purge_finish",
            "release_upload",
            "admin_actions",
            "attachment_delete",
            "post_delete",
            "revoke all",
            "grant execute",
            "service_role",
        ):
            if needle not in sql34:
                fail(f"0034 migration missing {needle}")

    # S141：T25 隐藏评论看板/列表 + T42 我的评论/评论申诉。
    if "hidden_comments" not in admin_read:
        fail("admin-read missing hidden_comments action")
    if "hiddenComments" not in admin_read:
        fail("admin-read missing hiddenComments handler")
    if '"hidden_comments"' not in text("_shared/validate.ts"):
        fail("validate missing hidden_comments action")
    migration35 = SUPABASE / "migrations" / "0035_governance_comments.sql"
    test13 = SUPABASE / "tests" / "013_governance_comments_checks.sql"
    for path in (migration35, test13):
        if not path.is_file():
            fail(f"missing S141 SQL file: {path.relative_to(PROJECT).as_posix()}")
    if migration35.is_file():
        sql35 = read(migration35)
        for needle in (
            "comments_list_mine",
            "hidden_comments",
            "comments_hidden_keyset_idx",
            "security invoker",
            "revoke all",
            "grant execute",
            "service_role",
        ):
            if needle not in sql35:
                fail(f"0035 migration missing {needle}")
    if test13.is_file():
        t13 = read(test13)
        for needle in ("t25_", "t42_", "comments_list_mine", "hidden_comments", "appeal_create"):
            if needle not in t13:
                fail(f"013 checks missing {needle}")

    # S143：T37 优化 P0 空 q 快速路径 + P1 partial tags GIN。
    migration36 = SUPABASE / "migrations" / "0036_t37_search_fast_paths.sql"
    test14 = SUPABASE / "tests" / "014_t37_search_fast_paths_checks.sql"
    for path in (migration36, test14):
        if not path.is_file():
            fail(f"missing S143 SQL file: {path.relative_to(PROJECT).as_posix()}")
    if migration36.is_file():
        sql36 = read(migration36)
        for needle in (
            "posts_tags_gin_idx",
            "jsonb_path_ops",
            "status = 'published'",
            "btrim(coalesce(p_q, '')) = ''",
            "posts_list_published",
            "posts_count_published",
            "posts_counts_published",
            "posts_list_mine",
            "posts_count_mine",
            "revoke all",
            "grant execute",
            "service_role",
        ):
            if needle not in sql36:
                fail(f"0036 migration missing {needle}")
    if test14.is_file():
        t14 = read(test14)
        for needle in ("t37opt_", "posts_tags_gin_idx", "btrim(coalesce(p_q", "jsonb_path_ops"):
            if needle not in t14:
                fail(f"014 checks missing {needle}")

    # S145：T22 审计日志 + 存储统计后端（0037 + 015）。
    migration37 = SUPABASE / "migrations" / "0037_admin_audit_storage.sql"
    test15 = SUPABASE / "tests" / "015_admin_audit_storage_checks.sql"
    for path in (migration37, test15):
        if not path.is_file():
            fail(f"missing S145 SQL file: {path.relative_to(PROJECT).as_posix()}")
    if migration37.is_file():
        sql37 = read(migration37)
        for needle in (
            "admin_audit_log",
            "admin_storage_stats",
            "security definer",
            "search_path = public, pg_temp",
            "jsonb_object_agg",
            "signed_url",
            "object_key",
            "revoke all",
            "grant execute",
            "service_role",
        ):
            if needle not in sql37:
                fail(f"0037 migration missing {needle}")
    if test15.is_file():
        t15 = read(test15)
        for needle in (
            "t22_", "admin_audit_log", "admin_storage_stats",
            "signed_url", "object_key", "quota_bytes_used",
        ):
            if needle not in t15:
                fail(f"015 checks missing {needle}")

    stage3_required_rpcs = {
        "upload-init/index.ts": ("reserve_upload",),
        "upload-complete/index.ts": ("commit_upload",),
        "upload-cancel/index.ts": ("release_upload",),
        "post-delete/index.ts": ("release_upload",),
        "account-delete/index.ts": ("release_upload",),
        "cleanup-uploads/index.ts": ("release_upload",),
    }
    for rel, rpc_names in stage3_required_rpcs.items():
        body = text(rel)
        for rpc_name in rpc_names:
            if f'"{rpc_name}"' not in body:
                fail(f"{rel} missing RPC {rpc_name}")

    account_delete = text("account-delete/index.ts")
    if 'status: "deleting"' not in account_delete:
        fail("account-delete missing deleting intermediate state")
    if "releaseUploadOrUpstream" not in account_delete:
        fail("account-delete missing release_upload → UPSTREAM_ERROR mapping")

    reset = text("admin-password-reset/index.ts")
    reset_code = code_only(reset)
    if 'action: "password_reset_link"' not in reset_code:
        fail("admin-password-reset missing audit action")
    insert_match = re.search(
        r'dbInsertRow\(\s*"admin_actions",\s*\{(.*?)\}\s*,\s*"id"\)',
        reset_code,
        re.S,
    )
    if not insert_match:
        fail("admin-password-reset audit insert shape not recognized")
    else:
        db_body = insert_match.group(1).lower()
        if re.search(r"(?:^|[\s,{])link\s*:", db_body) or \
                re.search(r"(?:^|[\s,{])metadata\s*:", db_body):
            fail("admin-password-reset persists link/metadata")
    if "action_link" in reset_code:
        fail("admin-password-reset should reference actionLink, not raw action_link")
    if "input.redirectTo" not in reset_code:
        fail("admin-password-reset must pass optional redirectTo")
    admin_auth = text("_shared/admin_auth.ts")
    if "redirect_to: redirectTo" not in admin_auth:
        fail("generateRecoveryLink must use top-level redirect_to")
    if "options" in admin_auth and "redirectTo" in admin_auth:
        # 注释可说明 options 被忽略；实现不得把 options.redirectTo 作为请求体。
        if "options: { redirectTo" in admin_auth:
            fail("generateRecoveryLink must not send options.redirectTo")

    config_path = SUPABASE / "config.toml"
    if not config_path.is_file():
        fail("missing supabase/config.toml")
    else:
        config_text = read(config_path)
        try:
            config = tomllib.loads(config_text)
        except tomllib.TOMLDecodeError as error:
            fail(f"invalid supabase/config.toml: {error}")
            config = {}
        functions_cfg = config.get("functions", {})
        configured = set(functions_cfg)
        if configured != EXPECTED_FUNCTIONS:
            fail(
                "config.toml functions mismatch: "
                f"missing={sorted(EXPECTED_FUNCTIONS - configured)} "
                f"extra={sorted(configured - EXPECTED_FUNCTIONS)}",
            )
        for name in EXPECTED_FUNCTIONS:
            entry = functions_cfg.get(name, {})
            expected = name not in VERIFY_JWT_FALSE
            if entry.get("verify_jwt") is not expected:
                fail(f"config.toml verify_jwt mismatch for {name}")
        auth_cfg = config.get("auth", {})
        site_url = auth_cfg.get("site_url")
        if site_url not in ("http://127.0.0.1:8123", "http://localhost:8123"):
            fail("config.toml auth.site_url must be a loopback 8123 origin")
        redirects = set(auth_cfg.get("additional_redirect_urls", []))
        for origin in ("http://127.0.0.1:8123", "http://localhost:8123"):
            if origin not in redirects:
                fail(f"config.toml missing loopback redirect {origin}")
        if re.search(r"eyJ[A-Za-z0-9_-]{10,}", config_text):
            fail("config.toml contains JWT-like literal")
        if re.search(r"(?:AKIA|LTAI)[A-Za-z0-9]{12,}", config_text):
            fail("config.toml contains cloud AK literal")

    cleanup_sql_path = SUPABASE / "migrations" / "0015_cleanup_cron.sql"
    if not cleanup_sql_path.is_file():
        fail("missing migration 0015_cleanup_cron.sql")
    else:
        cleanup_sql = read(cleanup_sql_path)
        for token in (
            "create extension if not exists pg_cron;",
            "create extension if not exists pg_net;",
            "create or replace function public.purge_rate_counters()",
            "security definer",
            "set search_path = public, pg_temp",
            "revoke all",
            "grant execute",
            "service_role",
            "cron.schedule",
            "vault.decrypted_secrets",
            "cleanup-uploads",
            "'5 * * * *'",
            "'35 * * * *'",
            "mode', 'expired'",
            "mode', 'orphans'",
            "timeout_milliseconds := 30000",
        ):
            if token not in cleanup_sql:
                fail(f"0015 migration missing {token}")
        if re.search(r"eyJ[A-Za-z0-9_-]{10,}", cleanup_sql):
            fail("0015 migration contains JWT-like literal")
        if re.search(r"(?:AKIA|LTAI)[A-Za-z0-9]{12,}", cleanup_sql):
            fail("0015 migration contains cloud AK literal")
        if re.search(r"\b[0-9a-fA-F]{40,}\b", cleanup_sql):
            fail("0015 migration contains secret-like hex literal")
        for match in re.finditer(r"vault\.create_secret\((.*?)\)", cleanup_sql, re.S):
            if "<" not in match.group(1):
                fail("0015 vault.create_secret must use placeholders, not real values")
        if "cleanup-uploads" not in cleanup_sql:
            fail("0015 migration does not schedule cleanup-uploads")

    contract_path = PROJECT / "docs" / "contracts" / "member-community-spec.md"
    if not contract_path.is_file():
        fail("missing contract: docs/contracts/member-community-spec.md")
    else:
        contract = read(contract_path)
        for token in (
            "v1.2.0",
            "0013_account_workflows.sql",
            "0014_content_workflows.sql",
            "manual/003_account_workflows.sql",
            "manual/004_content_workflows.sql",
            "account_apply()",
            "admin_review()",
            "post_mutation()",
            "post_update_published()",
            "comment_create()",
            "admin_moderate()",
        ):
            if token not in contract:
                fail(f"contract missing {token}")

    # 敏感值/真实数据扫描（允许占位符与全零测试 UUID）
    for path in ROOT.rglob("*.ts"):
        rel = path.relative_to(ROOT).as_posix()
        t = path.read_text(encoding="utf-8")
        if re.search(r"eyJ[A-Za-z0-9_-]{10,}", t):
            fail(f"JWT-like value: {rel}")
        if re.search(r"(?:AKIA|LTAI)[A-Za-z0-9]{12,}", t):
            fail(f"cloud access key-like value: {rel}")
        if re.search(r"service_role\s*[:=]\s*['\"][^<]", t):
            fail(f"service role value literal: {rel}")
        if re.search(r"password\s*[:=]\s*['\"][^<]", t, re.I):
            fail(f"password value literal: {rel}")
        if re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", t):
            fail(f"email-like literal: {rel}")
        for match in re.finditer(
            r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b",
            t,
            re.I,
        ):
            value = match.group(0).lower()
            if value != "00000000-0000-0000-0000-000000000001":
                fail(f"non-placeholder UUID literal: {rel}: {value}")

    if fails:
        print("FAILURES:")
        for item in fails:
            print(" *", item)
        return 1

    print(
        f"PASS: static checks over {len(production)} production TS files, "
        "0013/003/manual and tests"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
