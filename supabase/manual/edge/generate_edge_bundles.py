#!/usr/bin/env python3
"""生成 Supabase Dashboard 单文件 Edge Function。

生产源仍是 supabase/functions/；本脚本只把固定顺序的共享模块内联成
supabase/manual/edge/<function>.index.ts，避免 Dashboard 新建多个 _shared 文件。

运行：
    python supabase/manual/edge/generate_edge_bundles.py

生成物不要手改；修改生产源后重跑本脚本，再运行 static_checks.py。
"""

from __future__ import annotations

import re
from pathlib import Path

EDGE_DIR = Path(__file__).resolve().parent
PROJECT = EDGE_DIR.parents[2]  # .../supabase/manual/edge -> project root
FUNCTIONS = PROJECT / "supabase" / "functions"

# 固定顺序：被依赖模块必须在依赖者之前。
SHARED_MODULES = [
    "errors",
    "cors",
    "config",
    "db",
    "http",
    "auth",
    "validate",
    "ratelimit",
]

TARGETS: dict[str, dict[str, str]] = {
    "account-apply.index.ts": {
        "function_name": "account-apply",
        "index": "account-apply/index.ts",
    },
    "admin-review.index.ts": {
        "function_name": "admin-review",
        "index": "admin-review/index.ts",
    },
    "admin-read.index.ts": {
        "function_name": "admin-read",
        "index": "admin-read/index.ts",
    },    "post-mutation.index.ts": {
        "function_name": "post-mutation",
        "index": "post-mutation/index.ts",
    },
    "post-update-published.index.ts": {
        "function_name": "post-update-published",
        "index": "post-update-published/index.ts",
    },
    "comment-create.index.ts": {
        "function_name": "comment-create",
        "index": "comment-create/index.ts",
    },
    "admin-moderate.index.ts": {
        "function_name": "admin-moderate",
        "index": "admin-moderate/index.ts",
    },
}

_IMPORT_RE = re.compile(
    r'^import[\s\S]*?from\s+["\'][^"\']+["\'];?\s*\n',
    re.MULTILINE,
)
_FROM_RE = re.compile(r'from\s+["\']([^"\']+)["\']')
_EXPORT_RE = re.compile(r"^export\s+", re.MULTILINE)


def source_path(relative: str) -> Path:
    path = FUNCTIONS / relative
    if not path.is_file():
        raise FileNotFoundError(f"生产源不存在: {path}")
    return path


def module_name(import_path: str) -> str:
    name = Path(import_path).name
    if not name.endswith(".ts"):
        raise ValueError(f"不支持的 import：{import_path}")
    return name[:-3]


def strip_to_body(relative: str, current_module: str | None) -> str:
    """读取生产源，校验 import 只指向固定共享模块，去掉 import/export。"""
    raw = source_path(relative).read_text(encoding="utf-8")
    import_paths = _FROM_RE.findall(raw)
    import_statements = len(re.findall(r"^import\b", raw, re.MULTILINE))

    if import_statements != len(import_paths):
        raise ValueError(f"{relative}: import 解析数量不一致")

    known = set(SHARED_MODULES)
    if current_module is not None:
        known.add(current_module)

    for imported in import_paths:
        name = module_name(imported)
        if name not in known:
            raise ValueError(f"{relative}: 未知/外部 import {imported}")
        if current_module is not None and name != current_module:
            current_index = SHARED_MODULES.index(current_module)
            imported_index = SHARED_MODULES.index(name)
            if imported_index >= current_index:
                raise ValueError(
                    f"{relative}: 依赖顺序错误 {name} 必须在 {current_module} 之前",
                )

    body, removed = _IMPORT_RE.subn("", raw)
    if removed != import_statements:
        raise ValueError(f"{relative}: import 删除数量不一致")

    body = _EXPORT_RE.sub("", body)
    if re.search(r"^\s*import\b", body, re.MULTILINE):
        raise ValueError(f"{relative}: 仍残留 import")
    if re.search(r'from\s+["\'](?:\.|\.\.)/', body):
        raise ValueError(f"{relative}: 仍残留相对路径 import")

    return body.rstrip() + "\n"


def build_bundle(output_name: str) -> str:
    target = TARGETS[output_name]
    function_name = target["function_name"]
    index_relative = target["index"]

    header_sources = [
        "supabase/functions/" + index_relative,
    ] + [
        f"supabase/functions/_shared/{name}.ts"
        for name in SHARED_MODULES
    ]

    lines = [
        "// ---------------------------------------------------------------------------",
        "// GENERATED FILE — DO NOT EDIT.",
        f"// Supabase Dashboard single-file Edge Function: {function_name}",
        "// Generated from:",
    ]
    lines.extend(f"//   {source}" for source in header_sources)
    lines.extend([
        "// Regenerate: python supabase/manual/edge/generate_edge_bundles.py",
        "// Contract: docs/contracts/member-community.md v1.1.4",
        f"// Dashboard Function name: {function_name}; Verify JWT: enabled.",
        "// No relative imports or shared runtime files are required by this file.",
        "// ---------------------------------------------------------------------------",
        "",
    ])

    blocks: list[str] = ["\n".join(lines).rstrip()]

    for name in SHARED_MODULES:
        relative = f"_shared/{name}.ts"
        blocks.append(
            f"// ===== inlined from supabase/functions/{relative} =====",
        )
        blocks.append(strip_to_body(relative, name))

    blocks.append(
        f"// ===== inlined from supabase/functions/{index_relative} =====",
    )
    blocks.append(strip_to_body(index_relative, None))

    return "\n\n".join(block.rstrip() for block in blocks) + "\n"


def build_all() -> dict[str, str]:
    return {name: build_bundle(name) for name in TARGETS}


def main() -> int:
    EDGE_DIR.mkdir(parents=True, exist_ok=True)
    for name, content in build_all().items():
        path = EDGE_DIR / name
        path.write_bytes(content.encode("utf-8"))
        print(f"{path.relative_to(PROJECT)}  {len(content.splitlines())} lines  {len(content.encode('utf-8'))} bytes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
