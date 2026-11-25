#!/usr/bin/env python3
"""静态检查 + 重新生成比对：Dashboard 单文件 Edge Functions。

运行：
    python supabase/manual/edge/static_checks.py

不连接云、不需要 Postgres/Deno。发现任一生成文件被手改、缺少安全步骤或
出现相对 import/旧的非原子写路径时返回 1。
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import generate_edge_bundles as gen  # noqa: E402

EDGE_DIR = gen.EDGE_DIR
PROJECT = gen.PROJECT
EXPECTED_MODULES = gen.SHARED_MODULES
FUNCTION_ACTIONS = {
    "account-apply.index.ts": [
        "account_apply",
        "pending",
        "approved",
        "ACCOUNT_DISABLED",
        "ACCOUNT_DELETING",
        "p_apply_note_provided",
        "p_contact_provided",
    ],
    "admin-review.index.ts": [
        "admin_review",
        "approve",
        "reject",
        "disable",
        "enable",
        "VALIDATION_FAILED",
        "FORBIDDEN",
        "STATE_CONFLICT",
    ],
    "admin-read.index.ts": [
        "pending_applications",
        "application_detail",
        "audit",
        "member_quota",
        "hidden_content",
        "quota_limit",
        "real_name",
        "student_id",
    ],    "post-mutation.index.ts": [
        "post_mutation", "publish", "withdraw", "published_at", "p_actor_id",
        "post-mutation",
    ],
    "post-update-published.index.ts": [
        "post_update_published", "p_attachment_ids", "p_details",
        "updated_at", "STATE_CONFLICT",
    ],
    "comment-create.index.ts": [
        "comment_create", "p_body", "created_at", "comment-create",
    ],
    "admin-moderate.index.ts": [
        "admin_moderate", "target_type", "p_action", "reason",
        "request_id", "admin-moderate",
    ],
}
SENSITIVE_PATTERNS = [
    (r"eyJ[A-Za-z0-9_-]{10,}", "JWT-like value"),
    (r"(?:AKIA|LTAI)[A-Za-z0-9]{12,}", "cloud access key-like value"),
    (r"password\s*[:=]\s*['\"][^<]", "password value literal"),
    (r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", "email-like literal"),
    (r"service_role\s*[:=]\s*['\"][^<]", "service role value literal"),
]
FORBIDDEN = [
    (r"^\s*import\b", "relative/import statement"),
    (r'from\s+["\'](?:\.|\.\.)/', "relative import dependency"),
    (r'from\s+["\'][^"\']*_shared', "_shared import dependency"),
    (r"\brequire\s*\(", "CommonJS require"),
    (r"withSupabase", "Dashboard withSupabase template dependency"),
    (r"console\.", "console logging"),
    (r"select\s*[:=]\s*[\"']\*[\"']", "select=*"),
    (r"select\s*=\s*\*", "select=*"),
    (r"Access-Control-Allow-Origin[\"']?\s*[:=]\s*[\"']\*", "wildcard CORS"),
    (r"/auth/v1/admin/users", "Auth Admin API list/get"),
    (r"\blistAuthUsers\b", "Auth Admin API list"),
    (r"\bgetAuthUserById\b", "Auth Admin API get"),
    (r"\bcountApprovedAdmins\b", "Auth Admin API count"),
    (r"\bdbInsert\s*\(", "local INSERT path"),
    (r"\bdbPatch\s*\(", "local PATCH path"),
    (r"\bwriteAdminAction\s*\(", "local audit write path"),
    (r"object_key\s*[:=]", "attachment object_key exposure"),
]

fails: list[str] = []


def fail(msg: str) -> None:
    fails.append(msg)


def main() -> int:
    expected = gen.build_all()

    for name, content in expected.items():
        path = EDGE_DIR / name
        if not path.is_file():
            fail(f"missing generated file: {name}")
            continue
        actual = path.read_text(encoding="utf-8")
        if actual != content:
            fail(f"{name}: generated file differs from production sources; rerun generator")
            continue

        lines = actual.splitlines()
        print(f"{name}: {len(lines)} lines, {len(actual.encode('utf-8'))} bytes")
        if "GENERATED FILE — DO NOT EDIT" not in actual:
            fail(f"{name}: missing generated-file header")
        if "Dashboard Function name:" not in actual:
            fail(f"{name}: missing Dashboard function-name note")
        if "Verify JWT: enabled" not in actual:
            fail(f"{name}: missing Verify JWT note")
        if actual.count("Deno.serve(") != 1:
            fail(f"{name}: expected exactly one Deno.serve")
        if "Deno.env" not in actual:
            fail(f"{name}: missing Deno.env server-side config")
        if "Cache-Control" not in actual or "no-store" not in actual:
            fail(f"{name}: missing no-store")
        if "Vary" not in actual or "Authorization" not in actual:
            fail(f"{name}: missing Vary Authorization")
        if "Retry-After" not in actual:
            fail(f"{name}: missing Retry-After")

        for module in EXPECTED_MODULES:
            marker = f"// ===== inlined from supabase/functions/_shared/{module}.ts ====="
            if marker not in actual:
                fail(f"{name}: missing module marker {module}")
        index_marker = f"// ===== inlined from supabase/functions/{gen.TARGETS[name]['index']} ====="
        if index_marker not in actual:
            fail(f"{name}: missing index marker")

        for pattern, label in FORBIDDEN:
            if re.search(pattern, actual, re.MULTILINE):
                fail(f"{name}: forbidden {label}")

        for token in FUNCTION_ACTIONS[name]:
            if token not in actual:
                fail(f"{name}: missing action/field token {token}")

        if name == "admin-read.index.ts":
            code_only = "\n".join(
                line for line in actual.splitlines()
                if not line.strip().startswith("//")
            )
            if "object_key" in code_only:
                fail("admin-read.index.ts: object_key outside comments")

        for pattern, label in SENSITIVE_PATTERNS:
            if re.search(pattern, actual):
                fail(f"{name}: {label}")

    if fails:
        print("FAILURES:")
        for item in fails:
            print(" *", item)
        return 1

    print("PASS: generated bundles match production sources; static checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
