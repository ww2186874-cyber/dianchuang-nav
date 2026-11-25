#!/usr/bin/env python3
"""电创导航 · 社区 Edge Functions / 0013 静态检查（不联网、不需要凭据/Deno/Postgres）。

运行：python supabase/functions/tests/static_checks.py
退出码 0 = 全部通过；1 = 有不一致。只读取仓库文件，不连接任何云服务。
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]  # supabase/functions
SUPABASE = ROOT.parent
PROJECT = SUPABASE.parent
ALLOWED_DIRS = {"_shared", "account-apply", "admin-review", "admin-read", "post-mutation", "post-update-published", "comment-create", "admin-moderate", "tests"}
REQUIRED = [
    "_shared/errors.ts",
    "_shared/cors.ts",
    "_shared/http.ts",
    "_shared/config.ts",
    "_shared/db.ts",
    "_shared/auth.ts",
    "_shared/validate.ts",
    "_shared/ratelimit.ts",
    "account-apply/index.ts",
    "admin-review/index.ts",
    "admin-read/index.ts",
    "tests/index_test.ts",
    "tests/pure_cases.ts",
    "tests/policy_spec.ts",
    "tests/run_pure_cases.ts",
    "tests/http_smoke.example.ts",
    "tests/README.md",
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
        if "console." in t:
            fail(f"console logging in production file: {rel}")
        if re.search(r'select\s*:\s*["\']\*["\']', t):
            fail(f"select=* pattern: {rel}")
        if re.search(r'Access-Control-Allow-Origin["\']?\s*[:=]\s*["\']\*', t):
            fail(f"wildcard CORS: {rel}")
        if re.search(r"\bdelete\s+from\b", t, re.I):
            fail(f"direct SQL delete text: {rel}")
        if "dbInsert(" in t or "dbPatch(" in t:
            fail(f"Edge must not write DB outside RPC: {rel}")

    for index in ("account-apply/index.ts", "admin-review/index.ts", "admin-read/index.ts", "post-mutation/index.ts", "post-update-published/index.ts", "comment-create/index.ts", "admin-moderate/index.ts"):
        if "Deno.serve(" not in text(index):
            fail(f"{index} does not call Deno.serve")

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
        "hidden_content", "real_name", "student_id", "quota_limit",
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
    # cleanup cron 顺延 0015；本任务不得创建 cleanup 文件。
    for forbidden_file in (
        SUPABASE / "migrations" / "0014_cleanup_cron.sql",
        SUPABASE / "migrations" / "0013_cleanup_cron.sql",
        SUPABASE / "manual" / "0014_cleanup_cron.sql",
    ):
        if forbidden_file.exists():
            fail(f"cleanup cron must not be created in this task: {forbidden_file.name}")

    contract_path = PROJECT / "docs" / "contracts" / "member-community.md"
    if not contract_path.is_file():
        fail("missing contract: docs/contracts/member-community.md")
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
