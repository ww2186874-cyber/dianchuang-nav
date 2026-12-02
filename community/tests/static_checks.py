#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""电创导航 · 成员社区 前端静态契约检查（第一版切片）。

检查项：
  A. 必需文件存在
  B. index.html：CSP 基线、仅本地资源、无 inline script/style、关键结构
  C. JS（api/app/config）：无 innerHTML/eval/远程依赖/localStorage 写私密/console 泄露
  D. config.js 占位符检测（不得含真实值/ service_role）
  E. CSS：无远程 url()、16px 输入、可见焦点、reduced-motion
  F. vendor：SHA256 与清单一致、MIT 许可、UMD 无 eval/new Function
  G. 敏感信息扫描（真实密钥模式）
  H. node --check 语法检查（若 node 可用）

不连接任何网络、不连接真实云。退出码 0=全部通过，1=有失败。
用法： python community/tests/static_checks.py
"""
import hashlib
import collections
import os
import re
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # community/
RESULTS = []


def check(name, ok, detail=""):
    RESULTS.append((name, bool(ok), detail))
    mark = "PASS" if ok else "FAIL"
    line = f"[{mark}] {name}"
    if detail and not ok:
        line += f" — {detail}"
    print(line)


def read(rel):
    p = os.path.join(ROOT, rel)
    with open(p, "r", encoding="utf-8") as f:
        return f.read()


def exists(rel):
    return os.path.isfile(os.path.join(ROOT, rel))

# R1：app.js 拆分清单（manifest 按序拼接；拆分前只有入口文件）
APP_JS_MANIFEST = ["assets/app.js", "assets/js/v111/base.js", "assets/js/v111/row.js", "assets/js/v111/markdown.js", "assets/js/v111/upload.js", "assets/js/v111/stores.js", "assets/js/v111/core.js", "assets/js/v111/account.js", "assets/js/v111/explore.js", "assets/js/v111/wiki.js", "assets/js/v111/media.js", "assets/js/v111/detail.js", "assets/js/v111/profile.js", "assets/js/v111/publish.js", "assets/js/v111/admin.js"]

# S97：community.css 已按域拆成 community/assets/css/ 下 17 段（2026-12-02）。
#   拆法是「按原单文件的连续行区间切分、不重排」：CSS_SEGMENTS 的顺序 ==
#   community/index.html 里 <link> 的顺序 == 级联顺序，因此拆分不改变任何两条
#   规则的相对顺序（这是级联等价的构造性保证，S97-1…6 校验结构与行守恒）。
CSS_SEGMENTS = [
    "base", "home", "explore", "detail",
    "wiki", "profile-base", "base-components", "upload-avatar",
    "status-apply", "admin-base", "dialog-toast", "responsive",
    "profile-overrides", "publish", "media-viewer", "member",
    "admin",
]
CSS_SEG_DIR = "assets/css"
CSS_SEG_TOTAL = 17


def css_path(name):
    return CSS_SEG_DIR + "/" + name + ".css"


def read_css_segment(name):
    """单段源码（含 2 行段头注释）。"""
    rel = css_path(name)
    return read(rel) if exists(rel) else ""


def css_segment_body(name):
    """单段正文（剥掉段头 2 行，恢复成拆分前的原始文本）。"""
    src = read_css_segment(name)
    if not src:
        return ""
    lines = src.split("\n")
    return "\n".join(lines[2:]) if len(lines) > 2 else ""


def read_css():
    """按 link 顺序拼接全部段 = 拆分前的 community.css 文本（段头注释已剥离）。"""
    return "".join(css_segment_body(n) for n in CSS_SEGMENTS)


def css_top_level_selectors(text):
    """轻量解析：返回顶层规则块的选择器（跳过注释/字符串/@规则），空白规范化。"""
    sels = []
    buf = []
    depth = 0
    i = 0
    n = len(text)
    while i < n:
        c = text[i]
        if c == "/" and text[i + 1:i + 2] == "*":
            j = text.find("*/", i + 2)
            i = n if j == -1 else j + 2
            continue
        if c in "\"'":
            q = c
            j = i + 1
            while j < n:
                if text[j] == "\\":
                    j += 2
                    continue
                if text[j] == q:
                    break
                j += 1
            i = j + 1
            continue
        if c == "{":
            if depth == 0:
                sel = " ".join("".join(buf).split())
                if sel and not sel.startswith("@"):
                    sels.append(sel)
            depth += 1
            buf = []
            i += 1
            continue
        if c == "}":
            depth = max(0, depth - 1)
            buf = []
            i += 1
            continue
        if depth == 0:
            buf.append(c)
        i += 1
    return sels


def css_braces_balanced(text):
    """顶层块是否配平（@media/@supports/@keyframes 不得被段边界拆断）。"""
    depth = 0
    i = 0
    n = len(text)
    while i < n:
        c = text[i]
        if c == "/" and text[i + 1:i + 2] == "*":
            j = text.find("*/", i + 2)
            i = n if j == -1 else j + 2
            continue
        if c in "\"'":
            q = c
            j = i + 1
            while j < n:
                if text[j] == "\\":
                    j += 2
                    continue
                if text[j] == q:
                    break
                j += 1
            i = j + 1
            continue
        if c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth < 0:
                return False
        i += 1
    return depth == 0


def read_app_js():
    parts = []
    for rel in APP_JS_MANIFEST:
        if exists(rel):
            parts.append(read(rel))
    return "\n".join(parts)


def read_module(name):
    """按模块名从 manifest 取单个模块源码（拆分后仍可做模块内切片断言）。"""
    rel = next((r for r in APP_JS_MANIFEST if r.endswith("/" + name + ".js")), "")
    return read(rel) if rel and exists(rel) else ""


def asset_version(html_src):
    # 资源版本唯一权威在 index.html 里；检查只解析、不硬编码具体数字
    m = re.search(r"assets/css/[a-z0-9-]+\.css\?v=(\d+)", html_src)
    return m.group(1) if m else ""


def strip_js_comments(src):
    # 去掉块注释与行注释（保守：不处理字符串内的 //，对本项目足够）
    src = re.sub(r"/\*.*?\*/", "", src, flags=re.S)
    src = re.sub(r"(?m)^\s*//.*$", "", src)
    src = re.sub(r"(?<![:\w])//[^\n]*$", "", src, flags=re.M)
    return src


def find_node():
    cand = shutil.which("node")
    if cand:
        return cand
    for p in [
        r"C:\Program Files\nodejs\node.exe",
        os.path.expanduser(r"~\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"),
    ]:
        if os.path.isfile(p):
            return p
    return None


def main():
    print("=" * 64)
    print("电创导航 · 成员社区 静态契约检查")
    print("=" * 64)

    # A. 必需文件
    required = [
        "index.html", "config.js", "config.example.js", "README.md",
        "assets/api.js", "assets/app.js",
        "vendor/supabase-js-2.119.2.min.js", "vendor/LICENSE.supabase-js.txt",
        "vendor/README.md", "vendor/SHA256SUMS.txt",
    ]
    missing = [r for r in required if not exists(r)]
    check("A 必需文件齐全", not missing, f"缺失 {missing}")

    html = read("index.html") if exists("index.html") else ""
    asset_v = asset_version(html)

    # A2. 根站结构：根 index 只跳社区；共享 data/tools 保留
    root_dir = os.path.dirname(ROOT)
    root_index_path = os.path.join(root_dir, "index.html")
    root_html = ""
    if os.path.isfile(root_index_path):
        with open(root_index_path, "r", encoding="utf-8") as f:
            root_html = f.read()
    check("A2 根 index 跳社区且共享资源保留",
          "meta http-equiv=\"refresh\"" in root_html
          and "url=./community/" in root_html
          and re.search(r"location\.replace\(['\"]\./community/['\"]\)", root_html)
          and all(x not in root_html for x in ["assets/style.css", "assets/app.js", "data/links.js", "?v="])
          and not os.path.isfile(os.path.join(root_dir, "assets", "style.css"))
          and not os.path.isfile(os.path.join(root_dir, "assets", "app.js"))
          and os.path.isfile(os.path.join(root_dir, "data", "links.js"))
          and os.path.isfile(os.path.join(root_dir, "tools", "esp32s3-pin-planner.html"))
          and os.path.isfile(os.path.join(root_dir, "tools", "mspm0-pin-planner.html")))

    # B. index.html
    csp = re.search(r'http-equiv="Content-Security-Policy"\s+content="([^"]+)"', html)
    csp_val = csp.group(1) if csp else ""
    check("B1 存在 meta CSP", bool(csp))
    check("B2 CSP script-src 'self' 且无 unsafe-inline/eval",
          "script-src 'self'" in csp_val and "unsafe-inline" not in csp_val and "unsafe-eval" not in csp_val,
          csp_val)
    check("B3 CSP 不含 frame-ancestors（不承诺点击劫持防护）", "frame-ancestors" not in csp_val)
    check("B4 CSP default-src 'none' / base-uri 'none' / object-src 'none'",
          "default-src 'none'" in csp_val and "base-uri 'none'" in csp_val and "object-src 'none'" in csp_val)

    # 资源引用必须本地相对路径
    refs = re.findall(r'(?:src|href)="([^"]+)"', html)
    remote_refs = [r for r in refs if re.match(r"^(https?:)?//", r)]
    # 允许 ../data/links.js 与 ../assets/* 只读复用；它们不以 // 或 http 开头
    check("B5 无远程 script/link 引用", not remote_refs, str(remote_refs))
    inline_scripts = re.findall(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", html, flags=re.S)
    inline_nonempty = [s for s in inline_scripts if s.strip()]
    check("B6 无 inline script", not inline_nonempty)
    check("B7 无 inline style 属性", not re.search(r'\sstyle="', html))
    for needle in ["vendor/supabase-js-2.119.2.min.js?v=", "config.js?v=", "../data/links.js?v=", "assets/api.js?v=", "assets/app.js?v=", "assets/css/base.css?v="]:
        check(f"B8 引用 {needle}", needle in html)
    check("B9 含静态 file:// 闸门 env-gate", 'id="env-gate"' in html)
    check("B10 应用外壳默认 hidden", 'id="app"' in html and re.search(r'id="app"[^>]*\bhidden\b', html))
    check("B11 lang/charset/viewport", 'lang="zh-CN"' in html and 'charset="utf-8"' in html and "viewport" in html)
    check("B12 含 noscript 说明", "<noscript>" in html)
    check(f"B13 community 静态资源 ?v={asset_v}（根页无 ?v）",
          bool(asset_v) and html.count(f"?v={asset_v}") >= 6 and re.search(r"\?v=(?:7|8|9|10|69)\b", html) is None,
          "community 资源版本与 index.html 声明值不一致或残留旧版本号")
    img_m = re.search(r"img-src\s+([^;]+)", csp_val)
    img_src = img_m.group(1).split() if img_m else []
    check("B14 CSP img-src 放行 OSS 桶与 blob:（头像/本地预览）",
          "blob:" in img_src and "https://dianchuang-nav-files.oss-cn-hangzhou.aliyuncs.com" in img_src,
          "img-src 未放行 OSS 桶或 blob:")

    # C. JS 安全（api.js + 入口与全部拆分模块）
    for rel in ["assets/api.js"] + APP_JS_MANIFEST:
        src = read(rel) if exists(rel) else ""
        code = strip_js_comments(src)
        check(f"C1 {rel} 无 innerHTML/insertAdjacentHTML/outerHTML/document.write",
              not re.search(r"innerHTML|insertAdjacentHTML|outerHTML|document\.write", code))
        check(f"C2 {rel} 无 eval/new Function", not re.search(r"\beval\s*\(|new\s+Function", code))
        # 远程依赖须指向真实域名（排除文案中的 "https://" 提示、正则字面量 https:\/\/ 与 SVG 命名空间）
        scan = code.replace('"http://www.w3.org/2000/svg"', '"svg-namespace"').replace("'http://www.w3.org/2000/svg'", "'svg-namespace'")
        check(f"C3 {rel} 无远程 URL/动态 import",
              not re.search(r"https?://[A-Za-z0-9._-]|import\s*\(\s*['\"]https?://", scan))
        check(f"C4 {rel} 无 localStorage/sessionStorage 写入",
              not re.search(r"(localStorage|sessionStorage)\s*\.\s*setItem", code))
        check(f"C5 {rel} 无 console.log/info/debug 泄露",
              not re.search(r"console\s*\.\s*(log|info|debug|warn)\s*\(", code))
        check(f"C6 {rel} 无 select=*", "select=*" not in code and 'select("*")' not in code and ".select('*')" not in code)

    # api.js 显式列
    api = read("assets/api.js") if exists("assets/api.js") else ""
    check("C7 api.js profiles 显式列（含 avatar_attachment_id）", 'select("id,status,nickname,avatar_attachment_id,created_at")' in api)
    check("C8 api.js profile_private 显式列", 'select("user_id,real_name,student_id,apply_note,contact")' in api)
    check("C9 api.js 使用 functions.invoke", "functions.invoke" in api)
    check("C10 api.js detectSessionInUrl=false", "detectSessionInUrl: false" in api)
    # 16 错误码覆盖
    codes = ["VALIDATION_FAILED", "UNAUTHENTICATED", "ACCOUNT_PENDING", "ACCOUNT_REJECTED",
             "ACCOUNT_DISABLED", "ACCOUNT_DELETING", "FORBIDDEN", "NOT_FOUND", "STATE_CONFLICT",
             "FILE_TOO_LARGE", "FILE_TYPE_UNSUPPORTED", "QUOTA_EXCEEDED", "UPLOAD_VERIFY_FAILED",
             "RATE_LIMITED", "INTERNAL", "UPSTREAM_ERROR"]
    missing_codes = [c for c in codes if c not in api]
    check("C11 api.js 覆盖 16 错误码", not missing_codes, str(missing_codes))

    # C12–C15. 列表评论数（P3）：嵌入评论行取数、只计公开评论、归一化、四处渲染共用口径
    check("C12 api.js 列表嵌入 comments(id)（PostgREST 聚合关闭，不得用 comments(count)）",
          "comments(id)" in strip_js_comments(api) and "comments(count)" not in strip_js_comments(api))
    check("C13 api.js 评论数只统计 published", 'eq("comments.status", "published")' in api)
    check("C14 api.js 嵌入行归一为 comment_count（不泄露原始嵌入对象）",
          "function commentCountOf" in api and "comment_count" in api and "delete row.comments" in api)
    app_js_c = read_app_js()
    chip_sites = app_js_c.count("commentCountChip(") + app_js_c.count("wikiCommentChip(")
    check("C15 评论数统一在共享行组件：成员行 commentCount>0 才渲染（0 不占位）",
          '" 条评论"' in app_js_c and 'var cc = Number(r.commentCount) || 0;' in app_js_c
          and 'if (cc > 0) {' in app_js_c and 'class: "comment-count"' in app_js_c)

# I. 管理台 S83：白卡 + 看板 + 账号审批 + 内容管理（危险操作确认/批量/深链）
    app_js = read_app_js()
    # R13 起管理台为独立模块：切片直接用模块源码（不再受拼接顺序影响）
    admin_block = read_module("admin")
    check("I1 管理台白卡 1100px 容器 + 看板计数（待审批/已隐藏/精选/内容总数）",
          "admin-page" in admin_block and "admin-card" in admin_block
          and "admin-stats" in admin_block and "内容总数" in admin_block
          and "Api.adminDashboardCounts()" in admin_block)
    check("I2 管理 tab 深链 ?tab=accounts|content 且刷新保持",
          'state.routeParams.tab === "content"' in admin_block
          and 'history.replaceState(null, "", "#/admin?tab=" + tab)' in admin_block
          and 'aTab !== "accounts" && aTab !== "content"' in app_js)
    check("I3 账号行含昵称/申请时间/备注摘要/状态徽章，搜索+状态筛选+分页",
          'class: "admin-row admin-account-row"' in admin_block
          and 'el("span", { class: "admin-date-prefix" }, "申请 ")' in admin_block
          and 'el("span", { class: "admin-date" }, fmtDate(row.created_at))' in admin_block
          and "admin-row-note" in admin_block
          and 'Api.adminRead("account_history"' in admin_block
          and "ADMIN_PAGE_SIZE" in admin_block and "admin-pager" in admin_block)
    check("I4 申请详情走正式 dialog（label/value 层级），批准正向、拒绝红描边",
          'adminDialog("申请详情"' in admin_block and "admin-kv" in admin_block
          and 'class: "btn btn-approve"' in admin_block
          and 'class: "btn btn-danger"' in admin_block)
    check("I5 拒绝二次确认必填原因，批准/拒绝后列表与计数自动刷新",
          "openAdminRejectDialog" in admin_block and "拒绝必须填写原因" in app_js
          and 'Api.adminReview(d.user_id, "reject", text)' in admin_block
          and "loadAdminAccounts(true);" in admin_block and "loadAdminCounts();" in admin_block)
    check("I6 批量选择 + 批量批准（确认弹窗）",
          'class: "admin-check"' in admin_block and "openAdminBatchApprove" in admin_block
          and 'title: "批量批准"' in admin_block and "确认批准选中的" in admin_block)
    check("I7 内容行=封面 48 + 标题 + 类型 + 作者 + 状态 + 更新时间 + 操作，搜索/类型/状态/排序/分页",
          'class: "admin-row admin-content-row"' in admin_block and "ADMIN_TYPE_LABEL" in admin_block
          and 'Api.adminRead("admin_content"' in admin_block
          and "admin-content-type" in admin_block and "admin-content-status" in admin_block
          and "admin-content-sort" in admin_block)
    check("I8 内容操作：隐藏需确认、恢复/精选直连、删除红危险+确认，危险操作收进「⋯」",
          'class: "icon-btn admin-more"' in admin_block
          and "openAdminHideDialog" in admin_block and "openAdminDeleteDialog" in admin_block
          and 'okLabel: "确认删除"' in admin_block
          and 'Api.adminContentWrite("delete"' in admin_block
          and 'runAdminModerate(row, "restore"' in admin_block)
    check("I9 内容批量隐藏（确认 + 必填原因）并刷新列表/计数",
          "openAdminBatchHide" in admin_block and 'Api.adminContentWrite("bulk_hide"' in admin_block
          and "确定隐藏选中的" in admin_block)
    check("I10 管理台加载骨架 + 居中空态 + aria-label 图标操作",
          "adminSkeleton" in admin_block and 'role: "status"' in admin_block
          and "adminEmpty" in admin_block and "p-empty is-centered" in admin_block
          and '"aria-label": "更多操作"' in admin_block)
    check("I11 管理详情缓存按 user_id，并在退出/重置时清空",
          "adminDetailCache = new Map()" in admin_block
          and "adminDetailInflight" in admin_block
          and "adminDetailCache.get(row.user_id)" in admin_block
          and "resetAdminState" in app_js)
    check("I12 管理台错误态可重试，且鉴权失败走统一登录处理",
          "errorBox(r.error, function () { loadAdminAccounts(); })" in admin_block
          and "errorBox(r.error, function () { loadAdminContent(); })" in admin_block
          and "maybeHandleAuthError" in admin_block)
    admin_css = read_css()
    check("S84-1 管理行内缩 + 明显 hover/选中 + 左侧红条",
          ".admin-rows > .admin-row { padding: 14px 12px; }" in admin_css
          and "margin: 0 8px; padding: 14px 12px;" in admin_css
          and "border-radius: 10px" in admin_css
          and ".admin-row:hover { background: var(--paper-3); }" in admin_css
          and ".admin-row.is-selected, .admin-row.is-selected:hover { background: var(--red-wash); }" in admin_css
          and ".admin-row::before" in admin_css and "background: var(--red);" in admin_css)
    check("S84-2 管理行内缩发丝线（不贴卡边）",
          ".admin-row::after" in admin_css
          and "left: 12px; right: 12px; bottom: 0;" in admin_css
          and ".admin-row:last-child::after { content: none; }" in admin_css)
    check("S84-3 触控目标：checkbox/文本操作/⋯/查看/刷新 ≥44px",
          ".admin-check-hit::before { content: \"\"; position: absolute; inset: -14px; }" in admin_css
          and ".admin-act {" in admin_css and "min-height: 44px" in admin_css
          and ".admin-more { width: 44px; height: 44px;" in admin_css
          and ".admin-view-btn {" in admin_css and "min-height: 44px" in admin_css
          and ".admin-refresh {" in admin_css and "width: 44px; height: 44px;" in admin_css)
    check("S84-4 账号/内容 toolbar 刷新按钮（图标 + aria-label + 重拉列表/看板）",
          "function adminRefreshBtn" in admin_block and '"aria-label": "刷新"' in admin_block
          and admin_block.count("adminRefreshBtn(") >= 2
          and "Promise.all([loadAdminAccounts(), loadAdminCounts()])" in admin_block
          and "Promise.all([loadAdminContent(), loadAdminCounts()])" in admin_block)
    check("S84-5 内容行类型 chip 按类型取色",
          'class: "type-chip admin-type-chip is-" + row.type' in admin_block
          and ".admin-type-chip.is-board { color: var(--red-deep); background: #fbeae6; }" in admin_css
          and ".admin-type-chip.is-driver { color: var(--olive-deep); background: #e8ede1; }" in admin_css
          and ".admin-type-chip.is-model { color: var(--steel); background: rgba(47, 86, 102, .08); }" in admin_css
          and ".admin-type-chip.is-tool { color: var(--amber); background: #f6ede0; }" in admin_css
          and ".admin-type-chip.is-other { color: var(--graphite); background: rgba(90, 95, 102, .08); }" in admin_css)
    check("S84-6 自定义下拉：listbox/option + aria + 键盘 + 点外关闭（无原生 select）",
          'role: "listbox"' in admin_block and 'role: "option"' in admin_block
          and '"aria-expanded": "false"' in admin_block and "aria-activedescendant" in admin_block
          and '"ArrowDown"' in admin_block and '"Escape"' in admin_block
          and "onDocClick" in admin_block and 'el("select"' not in admin_block
          and ".admin-dd-trigger {" in admin_css and "border-radius: 10px" in admin_css
          and ".admin-dd-menu {" in admin_css and "border-radius: 12px" in admin_css
          and "box-shadow: var(--card-shadow)" in admin_css
          and ".admin-dd-option.is-selected { background: var(--red-wash); color: var(--red-deep); }" in admin_css)
    check("S84-7 360 账号行徽章独立列 + 昵称截断",
          ".admin-account-row { grid-template-columns: 18px minmax(0, 1fr) auto auto; align-items: start; }" in admin_css
          and ".admin-account-badge { align-self: start; margin-top: 2px; white-space: nowrap; }" in admin_css
          and "statusBadge.classList.add(\"admin-account-badge\");" in admin_block)
    check("S84-8 360 管理 dialog footer 一行等宽",
          "#dlg.is-admin-dialog .dlg-foot {" in admin_css and "flex-wrap: nowrap;" in admin_css
          and "#dlg.is-admin-dialog .dlg-foot .btn {" in admin_css and "flex: 1 1 0;" in admin_css
          and "dlg.classList.add(\"is-admin-dialog\")" in admin_block)
    check("S84-9 账号/内容骨架 anatomy 区分",
          "adminSkeleton(5, false)" in admin_block and "adminSkeleton(5, true)" in admin_block
          and ".admin-sk-row.is-accounts { grid-template-columns: 18px minmax(0, 1fr) 80px; }" in admin_css)
    check("S84-10 管理台满框架宽（同 --page-max），不再 1100 窄列",
          ".admin-page { width: 100%; margin: 0; padding: 40px 0 96px; }" in admin_css
          and ".admin-page { max-width: 1100px" not in admin_css
          and ".admin-search { margin-top: 0; height: 44px; padding: 0 14px; flex: 1 1 360px; max-width: none; }" in admin_css)
    check("S84-11 宽屏内容列分布 + 下拉全局 Esc/触发按钮聚焦",
          "@media (min-width: 1280px)" in admin_css
          and "grid-template-columns: 72px 76px minmax(0, 240px) minmax(0, 1fr);" in admin_css
          and "function onDocKey" in admin_block
          and 'document.addEventListener("keydown", onDocKey, true)' in admin_block
          and "try { trigger.focus({ preventScroll: true }); }" in admin_block)
    check("I5b 状态页仍有 pending/rejected 预取提示与 privatePromise", "profileStatusHint" in app_js and "privatePromise" in app_js)
    check("I6b private 读取失败不渲染表单并提供重试", "appendPrivateLoadFailure" in app_js and "本次不能提交" in app_js and "重试读取" in app_js)
    handle_start = app_js.find("function handleAuthEvent")
    boot_start = app_js.find("async function boot")
    handle_block = app_js[handle_start:boot_start] if handle_start >= 0 and boot_start > handle_start else ""
    check("I7 同用户 auth 事件静默更新、不无条件重路由",
          "sameUser" in handle_block and "applySameUserSession" in handle_block and 'event === "SIGNED_IN"' in handle_block)
    check("I8 真正 SIGNED_OUT 跳登录并关闭管理态",
          'event === "SIGNED_OUT"' in handle_block and 'navigate("/login")' in handle_block and "closeAuthDialog" in handle_block)
    check("I9 不注册 focus/visibility 触发全量重绘",
          not re.search(r'addEventListener\(\s*["\'](?:focus["\']|visibilitychange)', app_js))

    # J. 管理初始鉴权、骨架与深链
    admin_fn = app_js.find("async function renderAdmin")
    admin_end2 = app_js.find("function renderAdminBody")
    admin_head_block = app_js[admin_fn:admin_end2] if admin_fn >= 0 and admin_end2 > admin_fn else ""
    check("J1 管理台先过 admin hint 与本人 approved 校验，再拉列表",
          "isAdminHint()" in admin_head_block and "await Api.getMyProfile()" in admin_head_block
          and "pr.data.status !== \"approved\"" in admin_head_block
          and "loadAdminCounts();" in admin_head_block
          and "renderAdminBody();" in admin_head_block)
    check("J2 详情按 user_id 内存缓存并在动作后失效/退出清空",
          "adminDetailCache" in app_js and "clearAdminDetailCache" in app_js
          and "adminDetailInflight" in app_js and "resetAdminState" in app_js)
    check("J3 列表加载先出骨架，失败给重试且保留当前筛选",
          "adminSkeleton(5, false)" in app_js and "adminSkeleton(6, adminState.tab === \"content\")" in app_js
          and "errorBox(r.error, function () { loadAdminAccounts(); })" in app_js)
    # K. 内容切片（v1.2.0）：公开读 / 四类型 / 评论 / 管理 / 资料编辑
    check("K1 api.js 内容函数齐全", all(f in api for f in [
        "listPublished", "getPost", "listComments", "getPublicProfile", "listMyPosts",
        "createDraft", "updateDraft", "updateMyProfile", "postMutation",
        "postUpdatePublished", "commentCreate", "adminModerate"]))
    check("K2 jsonb 标签包含用 JSON 字面量（非 Postgres 数组字面量）",
          'contains("details->tags", JSON.stringify(' in api)
    api_code = strip_js_comments(api)
    check("K3 公开读显式列 + 详情嵌入附件元数据（不含 object_key；列表不嵌避 N+1）",
          "author:profiles(" in api_code and "attachments(" in api_code and "MY_POST_DETAIL_COLS" in api_code
          and "object_key" not in api_code and "select(\"*\")" not in api_code)
    check("K4 app.js 新版公开/成员路由齐全", all(r in app_js for r in [
        '"/explore"', '"/wiki"', '"/k"', '"/p"', '"/u"', '"/me/new"', '"/me/edit"', '"/me/profile"']))
    check("K5 评论拒绝 < > 且 1–2000", 'indexOf("<")' in app_js and "2000" in app_js)
    check("K6 driver repo_url 改为选填（S81 用户调整：仅标题+描述必填）", 'optUrl("repo_url", false)' in app_js)
    check("K7 资料编辑走 updateMyProfile 而非 account-apply",
          "Api.updateMyProfile" in app_js and "不走 account-apply" in app_js)
    check("K8 撤回走 postMutation withdraw 并刷新探索/资源库", "postMutation(p.id, \"withdraw\")" in app_js
          and "invalidateExplore(); invalidateWiki(); toast(\"已撤回为草稿\")" in app_js)
    check("K9 管理 moderate reason 必填", "openModerateDialog" in app_js and "必须填写原因" in app_js)
    check("K10 精选与根 data/links.js 隔离说明", "data/links.js" in app_js)
    check("K11 附件上传 UI 真实接线（file input + upload 端点，无假上传）",
          'type: "file"' in app_js and "Api.uploadInit" in app_js and "Api.uploadToOss" in app_js
          and "attach-row" in app_js and "上传中" in app_js)
    idx = read("index.html") if exists("index.html") else ""
    check(f"K12 社区资源版本 v={asset_v}",
          bool(asset_v) and idx.count(f"?v={asset_v}") >= 6 and re.search(r"\?v=(?:7|8|9|10)\b", idx) is None)
    check("K14 探索卡片无重复标题/无摘要渲染",
          "cover-title" not in app_js and "cover-kicker" not in app_js
          and "exploreLastViewed" not in app_js
          and "feed-media" in app_js
          and "feed-summary" not in app_js.split("function exploreCard")[1].split("function exploreEmptyIcon")[0]
          and "card-cover" not in app_js
          and "成员分享" not in app_js.split("function exploreCard")[1].split("function exploreEmptyIcon")[0])
    check("K15a 探索卡片四边描边、非单边常驻",
          ".feed-item.is-viewed" not in read_css()
          and "outline: 1px solid var(--red)" in read_css()
          and "outline: 2px solid var(--red)" in read_css())

    check("K13 官方工具链接归一化 + 闸门无回环",
          "function resolveOfficialUrl" in app_js
          and 'return "../" + s' in app_js
          and "href: resolveOfficialUrl(it.url)" in app_js
          and 'href="../index.html"' not in html)
    check("K13 公开列表显式列含 details（真实文字/代码封面；契约 §12.3 登记项）",
          'POST_LIST_COLS = "id,type,title,summary,details,published_at,updated_at,is_featured,author_id,author:profiles' in api)

    # K14–K18：阶段 3 附件/头像前端接线
    oss_block = api[api.find("function uploadToOss"):api.find("window.CommunityApi")]
    check("K14 api.js 上传/下载/配额封装齐全",
          all(f in api for f in ["function uploadInit", "function uploadComplete", "function uploadCancel",
                                 "function downloadUrl", "function uploadToOss", "function getMyQuota"])
          and all(f in api for f in ["uploadInit:", "uploadComplete:", "uploadCancel:", "downloadUrl:",
                                     "uploadToOss:", "getMyQuota:"]))
    check("K15 OSS 直传仅 multipart 简单请求，不设自定义头",
          bool(oss_block) and "FormData" in oss_block and "setRequestHeader" not in oss_block
          and "x-oss" not in oss_block.lower() and "X-Request-Id" not in oss_block)
    check("K16 上传进度走 XHR，Content-Type 作为表单字段",
          "XMLHttpRequest" in api and 'xhr.upload.addEventListener("progress"' in api
          and 'fd.append("Content-Type"' in api)
    check("K17 附件组件含进度/取消/重试/上传中禁保存/已发布只读",
          all(s in app_js for s in ["attach-progress", "uploadCancel", "retryItem",
                                    "文件仍在上传", "attachmentReadonlyList", "readonly: !isDraft",
                                    "attachmentIds: attachments.readyIds()"]))
    check("K18 头像与配额：真实头像列 + 静默回退 + 统计带取已用空间",
          "avatar_attachment_id" in app_js and "resolveAvatarUrl" in app_js and "avatarEditor" in app_js
          and "Api.getMyQuota().then(" in app_js and '"data-stat": "quota"' in app_js
          and "getMyQuota" in api)
    check("K19 标题无效不建失败行/不发 upload-init（预检 + 聚焦标题）",
          "if (o.precheck && !o.precheck()) return;" in app_js
          and "form.focusTitle();" in app_js
          and "请先填写 4–80 字标题，再添加附件。" in app_js
          and "未拿到 post_id" in app_js and "dropItem(item);" in app_js)
    check("K20 探索缓存：TTL + 进入页刷新 + 写操作失效",
          "EXPLORE_CACHE_TTL" in app_js and "exploreCache.loadedAt" in app_js
          and "loadedAt = Date.now()" in app_js
          and 'prevRoute !== "/explore"' in app_js
          and app_js.count("invalidateExplore();") >= 5)
    check("K21 发布类型弹窗：两组四类 + 成员中心单入口",
          "PUBLISH_GROUPS" in app_js and "PUBLISH_TYPE_META" in app_js
          and "function openPublishDialog" in app_js and "publish-type-grid" in app_js
          and "function openPublishEntry" in app_js and "新建板卡" not in app_js)
    check("K22 头像菜单：我的主页=#/u/<自己>、管理台仅管理员、退出确认（分隔线按分组生成）",
          'addLink("我的主页", "#/u/" + encodeURIComponent(state.user.id), "menu-profile")' in app_js
          and "var groups = [];" in app_js
          and 'groups.forEach(function (group, i) {' in app_js
          and app_js.count('class: "menu-divider", role: "separator"') == 1
          and 'addButton("我的资料", openProfileDialog' not in app_js
          and 'addButton("退出登录", openLogoutConfirm' in app_js
          and 'if (isAdminHint()) adminGroup.push(addLink("管理台", "#/admin", "menu-admin"));' in app_js
          and 'addLink("账号与权限", "#/status")' not in app_js
          and "function openProfileDialog" in app_js and "function openLogoutConfirm" in app_js)
    check("K23 资源库成员缓存失效（发布/撤回/修改/管理后）",
          "function invalidateWiki" in app_js and "wikiCache.routes = null" in app_js
          and app_js.count("invalidateWiki();") >= 4)
    check("K24 页面白卡底座：主页/成员中心/资源库/详情 + 空态在卡内",
          ".page-card" in read_css() and ".section-card" in read_css()
          and all(x in app_js for x in ["page-card profile-header-card", "page-card profile-content-card",
              "me-gate page-card", "wiki-dir page-card", "wiki-main page-card", "detail-article page-card"])
          and "profile-content-card .profile-panel" in read_css())
    check("K25 主页：主行 6 类型（all/boards/drivers/models/tools/others）、本人 #/u 不重定向、管理台独立",
          'state.routeParams.redirect = "#/me"' not in app_js
          and '"管理台"' in app_js
          and 'var MAIN_TAB_KEYS = ["all", "boards", "drivers", "models", "tools", "others"];' in app_js
          and 'meTabs("admin")' not in app_js
          and 'items.push({ key: "admin"' not in app_js)
    me_start = app_js.find("async function renderMe")
    me_end = app_js.find("视图：新建 / 编辑内容", me_start if me_start >= 0 else 0)
    me_inline = app_js[me_start:me_end] if me_start >= 0 and me_end > me_start else ""
    me_inline_code = strip_js_comments(me_inline)
    check("K26 主页 owner 行动作走确认弹窗；无独立账号块/公开主页预览弹窗（S54 起）",
          "function ownerActions(p)" in app_js and "function ownerPublish(p)" in app_js
          and "function ownerWithdraw(p)" in app_js and "function ownerDelete(p)" in app_js
          and "openConfirmDialog" in app_js
          and "renderAccountSection" not in app_js and "me-account" not in app_js
          and "openPublicPreview" not in app_js)

    # L. 公开成员主页（契约 prototype-integration P1；08 最终视觉）
    user_start = app_js.find("视图：成员公开主页")
    user_end = app_js.find("视图：我的主页", user_start if user_start >= 0 else 0)
    user_block = app_js[user_start:user_end] if user_start >= 0 and user_end > user_start else ""
    user_code = strip_js_comments(user_block)
    check("L1 公开主页为 08 开放头部结构（member-head/avatar/main/name）",
          all(c in user_block for c in ['"member-head"', '"member-avatar"', '"member-main"', '"member-name"']))
    check("L2 公开主页只读公开列 + published 作品",
          bool(user_block) and "Api.getPublicProfile(id)" in user_block and "Api.listPublishedPage({ authorId: id" in user_block
          and "getMyPrivate" not in user_code and "profile_private" not in user_code
          and not re.search(r"\breal_name\b|\bstudent_id\b", user_code))
    check("L3 主页资源分享行统一走共享行组件（容器 .p-work-list/.p-route-list 不变）",
          "p-work-list" in app_js and "p-route-list" in app_js
          and "resourceRow(shareVM" in app_js and "function shareRow(" in app_js)
    check("L4 无内容时空态只留状态句（作品/草稿/隐藏/资源分享）",
          "还没有作品" in user_block and "还没有草稿" in user_block
          and "还没有隐藏内容" in user_block and "还没有资源分享" in user_block
          and "Api.listPublishedPage({ authorId: id" in user_block)
    check("L5 不可用状态统一措辞、不枚举个体状态",
          "该成员主页不可访问" in user_block and "未获批" not in user_code and "已停用" not in user_code)
    check("L6 空字段整块不渲染（无方向/无简介/无链接不占位）",
          'if (p.direction)' in user_block and 'if (p.bio)' in user_block and 'if (p.homepage_url)' in user_block)

    # N. 整体新版（首页/探索/资源库/导航），真实数据、无演示数据
    check("N1 首页/探索/资源库/资料详情渲染函数与路由接入",
          all(f in app_js for f in ["async function renderHome", "function renderExplore", "async function renderWiki", "function renderWikiDoc"])
          and all(r in app_js for r in ['"/explore": renderExplore', '"/wiki": renderWiki', '"/k": renderWikiDoc', '"/": renderHome']))
    check("N2 探索覆盖真实五类（board/driver/model/tool/other）且走公开列表",
          'var EXPLORE_TYPES = ["board", "driver", "model", "tool", "other"];' in app_js
          and 'var FEED_TYPE_LABEL = { board: "板卡", driver: "驱动", model: "模型", tool: "工具", other: "其他" };' in app_js
          and "EXPLORE_TYPES.indexOf(row.type) >= 0" in app_js
          and "EXPLORE_TYPES.forEach(function (t) {" in app_js)
    check("N3 探索/资源库无演示图片与演示数据引用",
          "demo-media" not in app_js and "links-data.js" not in app_js and "member-data.js" not in app_js
          and "dc-nav-demo-identity" not in strip_js_comments(app_js)
          and "演示身份" not in strip_js_comments(app_js))
    check("N4 资源库官方资料只读 NAV_DATA，不复制快照",
          "window.NAV_DATA" in app_js and "function navItemsOf(catId)" in app_js
          and app_js.count("wikiOfficialItems(") >= 2 and "navItemsOf(catId)" in app_js)
    check("N5 顶栏收敛为 首页/作品/资源/发布内容 + 真实头像菜单",
          '<a href="#/" data-nav="home">首页</a>' in html
          and '<a href="#/explore" data-nav="explore">作品</a>' in html
          and '<a href="#/wiki" data-nav="wiki">资源</a>' in html
          and 'class="btn-console" id="publish-top"' in html
          and 'class: "avatar-btn"' in app_js and 'class: "account-menu"' in app_js
          and '"/featured", label' not in app_js and 'label: "浏览"' not in app_js and 'label: "入口"' not in app_js)
    check("N6 旧浏览入口统一重定向到探索页（无第二套 UI）",
          'seg[0] === "browse" || seg[0] === "featured"' in app_js and "state.routeParams.legacy" in app_js
          and "async function renderBrowse" not in app_js and "async function renderFeatured" not in app_js)
    check("N7 探索卡片媒体位/无伪造计数",
          "function exploreCover" not in app_js and "card-cover" not in app_js
          and '"feed-media is-"' in app_js
          and 'createElement("img")' not in app_js
          and "aspect-ratio: 16 / 9" in read_css()
          and "条评论" not in app_js.split("function exploreCard")[1].split("function exploreEmptyIcon")[0])

    # P. 与 previews/06/07/08 最终原型的一致性（DOM/CSS 基线，不是「灵感参考」）
    check("P1 品牌与顶栏为 06-08 同版（无「成员社区」后缀）",
          '<span class="brand-name">电创导航</span>' in html and "· 成员社区" not in html
          and html.count('data-nav="') == 3)
    check("P2 首页复用 06 的 hero/四入口/作品区/页脚 DOM 基线",
          'id="tpl-home-hero"' in html and "电创导航<span class=\"hero-sep\"" in html
          and "让动手更快开始" in html and 'class="hero-visual hero-in d420"' in html
          and 'id="hero-community"' in html and html.count('class="entry"') == 4
          and 'id: "works-grid"' in app_js and 'class: "works-grid"' in app_js)
    check("P3 电路视觉为 06 的实际 SVG（defs/mask/DC·01/浮动标签）",
          'id="edge-fade"' in html and 'id="trace-mask"' in html and "DC·01" in html
          and html.count('class="float-tag pos-') == 4)
    check("P4 探索为 07 最终卡片版 DOM",
          all(c in app_js for c in ['"search-box"', '"filter-bar"', '"filter-group"', '"filter-actions"',
                                    '"feed"', '"feed-item', '"feed-media', '"card-body"', '"feed-foot"',
                                    '"feed-title"', '"type-chip"', '"author-chip"', '"card-time"'])
          and "xcard" not in app_js and "xp-chip" not in app_js)
    check("P5 资源库为 08 左侧目录 + 右侧目录行 DOM（S110 行组件 class 冻结）",
          all(c in app_js for c in ["wiki-layout", "wiki-dir", "wiki-dir-nav", "wiki-dir-item",
                                    "res-row directory-row", "res-index", "res-title", "res-side",
                                    "res-kind", "res-actions", "res-list"]))
    check("P6 详情/公开主页/入社申请使用 07/08 组件类",
          all(c in app_js for c in ['"detail-cols"', '"detail-rail"', '"rail-card"', '"author-row"',
                                    '"comments"', '"composer"', '"member-head"', '"profile-tabs"',
                                    '"me-head"', '"me-panel"', '"status-layout"', '"status-side"', '"p-row-head"', '"res-share"']))
    check("P7 CSS 设计令牌/顶栏/hero/栅格为原型值",
          (lambda c: "--bg: #f2ebdf" in c and "--red: #b02a22" in c and "--topbar-h: 64px" in c
          and "--page-max: min(1560px, calc(100vw - 96px))" in c and "position: fixed" in c and "backdrop-filter: blur(12px)" in c
          and "min-height: 100vh" in c
          and "--card-edge: rgba(27, 24, 19, .10)" in c
          and "--card-shadow:" in c
          and "repeat(auto-fill, minmax(min(300px, 100%), 1fr))" in c
          and "grid-template-columns: 210px minmax(0, 1fr)" in c
          and "position: sticky" in c)(read_css()))
    check("P8 06-08 响应式断点 1600/2200 与字体继承",
          (lambda c: "@media (min-width: 1600px)" in c and "@media (min-width: 2200px)" in c
          and "clamp(44px, 4.6vw, 64px)" in c and "font-family: var(--sans)" in c)(read_css()))
    check("P9 无演示身份/演示数据/旧版简化外壳残留",
          "dc-nav-demo-identity" not in app_js and "演示身份" not in strip_js_comments(app_js)
          and "member-data.js" not in app_js and "comments-data.js" not in app_js
          and ".home-hero" not in (read_css()) and ".home-entry" not in app_js
          and ".xfeed" not in app_js and ".wiki-nav" not in app_js and ".wiki-row" not in app_js)
    check(f"P10 资源版本 ?v={asset_v} 且旧版 v=69 不在 community 内出现",
          bool(asset_v) and html.count(f"?v={asset_v}") >= 6 and re.search(r"\?v=(?:7|8|9|10|69)\b", html) is None)
    check("K16 公开列表请求有超时兜底",
          "AbortController" in read("assets/api.js") and "15_000" not in read("assets/api.js")
          and "15000" in read("assets/api.js") and "abortSignal" in read("assets/api.js"))

    check("P10a 探索网格按版心 auto-fill，无视口列数断点",
          "grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));" in read_css()
          and read_css().count(".feed { grid-template-columns: repeat(") == 0
          and "repeat(5, minmax(0, 1fr))" not in read_css()
          and "repeat(6, minmax(0, 1fr))" not in read_css())

    # P10b–P10h：探索页版心/卡脚/徽章/控件/去重/时间（用户 6 条反馈的结构回归）
    css_x = read_css()
    feed_foot_css = css_x.split(".feed-foot {")[1].split("}")[0] if ".feed-foot {" in css_x else ""
    foot_author_css = css_x.split(".feed-foot .foot-author {")[1].split("}")[0] if ".feed-foot .foot-author {" in css_x else ""
    check("P10b 探索页版心跟随全站单一版心（无页面私有 container 宽度，搜索框限宽不变）",
          "#view-explore .container" not in css_x
          and ".explore-wrap { width: 100%; max-width: none; margin: 0; }" in css_x
          and css_x.count(".explore-wrap { max-width") == 0
          and "#view-explore .search-box { max-width" not in css_x)
    check("P10c 卡脚固定单行 + 作者名省略号截断",
          "flex-wrap: nowrap" in feed_foot_css
          and "min-width: 0" in css_x.split(".feed-foot .author-chip {")[1].split("}")[0]
          and "text-overflow: ellipsis" in foot_author_css
          and "white-space: nowrap" in foot_author_css)
    check("P10d 类型徽章叠在封面左上角且板卡/驱动分色 + 图标",
          ".card-flags {" in css_x and "position: absolute" in css_x.split(".card-flags {")[1].split("}")[0]
          and ".card-flags .type-chip.is-board" in css_x and ".card-flags .type-chip.is-driver" in css_x
          and "var(--red-deep)" in css_x.split(".card-flags .type-chip.is-board")[1].split("}")[0]
          and "var(--olive-deep)" in css_x.split(".card-flags .type-chip.is-driver")[1].split("}")[0]
          and 'class: "card-flags"' in app_js
          and 'svgIcon(type === "board" ? "chip" : "code"' in app_js
          and 'chip: "M9 2v2' in app_js and 'code: "m16 18' in app_js)
    check("P10e 三个控件同一套 pill：分类 / 换一批 / 推荐·最新",
          "#view-explore .filter-bar .chip {" in css_x
          and 'class: "chip", type: "button", id: "shuffle"' in app_js
          and 'class: "chip", type: "button", id: "view-recommended"' in app_js
          and 'class: "chip", type: "button", id: "view-latest"' in app_js
          and ".view-toggle" not in css_x and "view-toggle" not in app_js)
    check("P10f 换一批仅推荐模式出现（最新模式隐藏而非禁用）",
          "shuffleBtn.hidden = cur.view === \"latest\";" in app_js
          and "shuffleBtn.disabled" not in app_js and "shuffleBtn.title" not in app_js)
    check("P10g 计数只留一处（统计行总数 + 分类 chip 计数，状态行不再重复推荐/总数）",
          'class: "explore-stat", id: "explore-stat"' in app_js
          and 'chip("全部分类", null' in app_js
          and '"推荐 · "' not in app_js and '"共 "' not in read_module("explore")
          and 'statEl.textContent = (!cur.q && exploreCache.total) ? exploreCache.total + " 条成员作品" : "";' in app_js)
    check("P10h 卡片时间为相对时间 / MM-DD，评论数为图标+数字且 0 条不渲染",
          "function fmtRelativeDate" in app_js and "fmtRelativeDate(row.published_at)" in app_js
          and "fmtDate(row.published_at)" not in app_js.split("function exploreCard")[1].split("function exploreEmptyIcon")[0]
          and 'class: "card-comments"' in app_js and 'class: "comment-n"' in app_js
          and "var c = feedCommentTotal(row);\n  if (!c) return null;" in app_js)
    search_block = css_x.split(".search-box {")[1].split("}")[0] if ".search-box {" in css_x else ""
    check("P10i 搜索框跟随版心（删除 --search-max 死 token，无页面私有上限）",
          "--search-max" not in css_x
          and "max-width: var(--search-max)" not in css_x
          and "margin: 0 auto" not in search_block
          and ".search-box { max-width: 760px; }" not in css_x
          and ".search-box { max-width: 680px; }" not in css_x)
    check("P10j 无封面锚点：三类母题各 3 套确定性变体（按 id+type 哈希）",
            "var MOTIFS = {" in app_js
            and app_js.count("      paths: [") >= 3
            and "function traceVariantOf(type, id)" in app_js
            and "h = (h * 31 + s.charCodeAt(i)) >>> 0" in app_js
            and "return h % 3;" in app_js
            and "Math.random" not in app_js
            and "function mediaTraceSvg(type, variant)" in app_js
            and 'svg.setAttribute("data-trace-type", type)' in app_js
            and "function exploreMediaAnchor(type, id)" in app_js
            and "mediaTraceSvg(type, traceVariantOf(type, id))" in app_js
            and "exploreMediaAnchor(row.type, row.id)" in app_js)
    check("S66-1 三类母题与 glyph 齐备：平行总线 / 方波信号 / 切片轮廓 + 等轴测立方体",
            "board: [" in app_js and "driver: [" in app_js and "model: [" in app_js
            and "rects: [[128, 14, 12, 10]" in app_js
            and "dots: [[14, 34], [78, 34], [110, 64]]" in app_js
            and "M54 34h52a4 4 0 0 1 4 4v14" in app_js
            and "function modelGlyphNode()" in app_js
            and '"M31 8 52 20 31 32 10 20Z"' in app_js
            and 'svg.setAttribute("stroke-width", "2");' in app_js
            and 'path.setAttribute("stroke-opacity", "0.6");' in app_js)
    check("S66-3 深链 cat 别名：boards/drivers/models/tools/others 与单数同义",
          'var CAT_ALIAS = { boards: "board", drivers: "driver", models: "model", tools: "tool", others: "other" };' in app_js
          and "if (CAT_ALIAS[cat]) cat = CAT_ALIAS[cat];" in app_js)
    check("S66-2 分色与徽章：模型钢青 #2f5666 + 淡蓝晕 + 徽章 rgba(47,86,102,.08)",
            "--steel: #2f5666;" in css_x
            and "--steel-wash: #e7eef1;" in css_x
            and ".feed-media.is-model {" in css_x
            and "var(--steel-wash), transparent 55%" in css_x
            and ".media-anchor.is-model { color: var(--steel); }" in css_x
            and ".card-flags .type-chip.is-model { color: #2f5666; background: rgba(47, 86, 102, .08); }" in css_x
            and ".publish-type.is-model .publish-type-label { color: #2f5666; }" in css_x
            and ".dc-kicker.is-model { color: #2f5666; }" in css_x
            and ".media-anchor .anchor-trace" in css_x and "opacity: .10;" in css_x
            and ".media-anchor .anchor-glyph { position: relative; display: inline-flex; opacity: .15; }" in css_x)

    check("P10k 计数在搜索行右侧（可见 h1 首位 + 搜索 1fr + #explore-stat 右，同一行；窄屏整行换行）",
          'el("div", { class: "explore-search-row" }, [h1, searchBox, statEl])' in app_js
          and 'h1.id = "explore-title"' in app_js
          and 'el("header", { class: "explore-head" }' in app_js
          and ".explore-search-row {" in css_x
          and "display: flex" in css_x.split(".explore-search-row {")[1].split("}")[0]
          and "align-items: center" in css_x.split(".explore-search-row {")[1].split("}")[0]
          and "flex-wrap: wrap" in css_x.split(".explore-search-row {")[1].split("}")[0]
          and ".explore-head .explore-search-row h1 { flex: none; margin: 0 12px 0 0; font-size: 15px; font-weight: 600;" in css_x
          and ".explore-search-row .search-box { margin-top: 0; flex: 1 1 auto; min-width: 0; }" in css_x
          and "flex-basis: 100%" in css_x
          and "outline: none" not in css_x.split(".explore-head h1 {")[1].split("}")[0])
    check("P10l 顶栏与正文同宽（全站单一版心，无 is-explore 特例）",
          "--page-pad: 32px" in css_x
          and "--page-max: min(1560px, calc(100vw - 96px))" in css_x
          and ".container { width: 100%; max-width: var(--page-max); margin: 0 auto; padding: 0 var(--page-pad); }" in css_x
          and "max-width: var(--page-max);" in css_x.split(".topbar-inner {")[1].split("}")[0]
          and "padding: 0 var(--page-pad);" in css_x.split(".topbar-inner {")[1].split("}")[0]
          and "is-explore" not in app_js and "is-explore" not in css_x
          and "page-max-wide" not in css_x
          and "--page-pad: 18px" in css_x and "--page-max: 100vw" in css_x)
    card_body_css = css_x.split(".card-body {")[1].split("}")[0] if ".card-body {" in css_x else ""
    title_css = css_x.split(".feed-title {")[1].split("}")[0] if ".feed-title {" in css_x else ""
    check("P10m 标题区固定一行高（min-height=1×line-height）、上下留白对称 12px（S113 单行口径）",
          "padding: 12px 11px" in card_body_css
          and "min-height: calc(1 * 1.25em)" in title_css
          and "line-height: 1.25" in title_css
          and "margin-top" not in title_css)

    # R. IA 改名：导航「作品 / 资源」+ 两页定位副标题（2026-11-30）
    # R1/R4 里的 "知识库"/"社区探索" 是**旧名断言字面量**：刻意保留旧词，用来证明用户可见文本里
    # 已不再出现。做命名清零 / 陈旧描述卫生时不要把它们改成新名——改掉等于删掉这两条防回归守卫。
    check("R1 导航/页头用新名（作品 / 资源），旧名不再出现在用户可见文本",
          '<a href="#/explore" data-nav="explore">作品</a>' in html
          and '<a href="#/wiki" data-nav="wiki">资源</a>' in html
          and 'heading("h1", "成员作品")' in app_js
          and 'var h1 = heading("h1", "资源库");' in app_js
          and 'el("p", { class: "wiki-dir-kicker" }, "资源目录")' in app_js
          and "社区探索" not in app_js and "知识库" not in app_js
          and "社区探索" not in html and "知识库" not in html)
    check("R2 旧副标题/链接式页头已清理：explore-sub-link 与 wiki-sub 均不存在，wiki 页头只留 h1",
          "explore-sub-link" not in app_js and "wiki-sub" not in app_js
          and "explore-sub-link" not in css_x and "wiki-sub" not in css_x
          and 'el("header", { class: "wiki-head" }, [h1])' in app_js
          and 'el("header", { class: "explore-head" }' in app_js)
    check("R3 文档标题与发布分组用新名",
          '"/explore": "电创导航 · 成员作品"' in app_js
          and '"/wiki": "电创导航 · 资源库与成员主页"' in app_js
          and 'label: "成员作品", hint: "发布后进入作品页"' in app_js
          and 'label: "资源分享", hint: "发布后进入资源库对应栏目"' in app_js)
    check("R4 空态与返回链文案跟上新名（无旧名残留）",
          '"浏览资源库"' in app_js and '"去作品页"' in app_js
          and '"返回资源库"' in app_js and '"返回作品页"' in app_js
          and "浏览知识库" not in app_js and "去社区探索" not in app_js
          and "返回知识库" not in app_js and "返回社区探索" not in app_js)

    # S. 资源库索引化 + 主页维护入口（2026-11-30 步骤 2）
    check("S1 公开列表显式列含 updated_at（索引行显示更新时间；0011 已授权 anon 读该列）",
          "published_at,updated_at,is_featured" in api)
    check("S2 资源行含标题/作者/更新/一句概览（S110 冻结 anatomy，行组件唯一实现）",
          'class: "res-title"' in app_js and 'class: "res-meta"' in app_js
          and 'class: "res-author"' in app_js and 'absDateLabel(t)' in app_js
          and '"更新 · " + fmtRelativeDate(t)' in app_js
          and 'class: "res-sub"' in app_js)
    check("S3 来源徽章（协会资料/成员）+ 类型标签与更新 meta 统一在行组件",
          'el("span", { class: "res-badge is-src" }, official ? "协会资料" : "成员")' in app_js
          and 'class: "res-kind"' in app_js and 'class: "res-meta"' in app_js
          and ".res-badge" in css_x and ".res-kind" in css_x)
    check("S4 成员主页资源分享面板保留路线/网站推荐；owner 行带编辑入口与状态标",
          'el("h3", { class: "res-share-sub" }, "学习路线")' in app_js
          and 'el("h3", { class: "res-share-sub" }, "网站推荐")' in app_js
          and 'id: "res-share"' in app_js
          and '"profile-tab-" + t.key' in app_js
          and 'act("编辑", { href: "#/me/edit/" + encodeURIComponent(p.id) })' in app_js
          and "owner-status" in app_js)

    check("P10n 卡片标题带 title 属性（完整标题，截断时仍可得全文）",
          'class: "feed-title", title: row.title' in app_js)
    check("P10o 搜索空态保留「清除搜索」并新增「浏览资源库」次级入口",
          'emptyEl.appendChild(el("div", { class: "empty-actions btn-row" }, [' in app_js
          and 'el("a", { class: "btn btn-ghost btn-sm", href: "#/wiki" }, "浏览资源库")' in app_js
          and 'var act = el("button", { class: "btn btn-ghost btn-sm", type: "button" }, cur.q ? "清除搜索" : "查看全部作品");' in app_js)

    check("P10p 加载态为骨架卡（8 张、封面 16:9 + 两行标题 + meta），reduced-motion 关闭 shimmer",
          "function exploreSkeletonCard()" in app_js and "function exploreSkeleton()" in app_js
          and 'role: "status", "aria-busy": "true", "aria-live": "polite"' in app_js
          and 'el("span", { class: "visually-hidden" }, "正在加载真实内容…")' in app_js
          and "for (var i = 0; i < 8; i++) grid.appendChild(exploreSkeletonCard());" in app_js
          and 'class: "feed-item is-skeleton"' in app_js
          and 'class: "sk-title"' in app_js and 'class: "sk-bar sk-bar-meta"' in app_js
          and "var loading = exploreSkeleton();" in app_js
          and ".feed-item.is-skeleton" in css_x and ".sk-title" in css_x and "@keyframes sk-shimmer" in css_x
          and ".sk-bar { animation: none; }" in css_x)
    check("W1 资源库 tablist 键盘：Arrow/Home/End + roving tabindex，激活 tab 清除搜索",
          'tabsBox.addEventListener("keydown", function (ev) {' in app_js
          and 'ev.key === "Home"' in app_js and 'ev.key === "End"' in app_js
          and 'WIKI_TABS.forEach(function (t) { tabButtons[t.key].tabIndex = t.key === nextKey ? 0 : -1; });' in app_js
          and 'b.addEventListener("click", function () { go({ tab: t.key, q: "" }); });' in app_js)
    check("W2 「/」快捷键聚焦资源库/作品页搜索",
          'if (ev.key !== "/" || ev.metaKey || ev.ctrlKey || ev.altKey) return;' in app_js
          and 'document.getElementById("wiki-search") || document.getElementById("search-input")' in app_js
          and 'input.focus(); input.select();' in app_js)
    check("W3 tab 计数与读屏分离（aria-label + aria-hidden 计数 + 6px 间距）",
          '"aria-label": t.label + "，0 条"' in app_js
          and 'b.setAttribute("aria-label", t.label + "，" + n + " 条")' in app_js
          and 'id: "wiki-count-" + t.key, "aria-hidden": "true"' in app_js
          and ".wiki-dir-item .tab-n { margin-left: 6px" in css_x)
    check("W4 成员详情返回链：从 wiki 进入时回原 hash（含筛选/排序），否则回归属 tab",
          'if (type === "route") return wikiSession.listHash || "#/wiki?tab=routes";' in app_js
          and 'if (type === "site") return wikiSession.listHash || "#/wiki?tab=sites";' in app_js
          and "noteWikiScroll(window.scrollY);" in app_js and "wikiSession.lastViewId = state.routeParams.id" in app_js)
    check("W5 行根统一 article（不嵌套锚点），标题链接 + 官方主动作 target=_blank",
          'var row = el("article", {' in app_js
          and 'class: "res-title", href: r.href || "#"' in app_js
          and 'class: "res-action is-primary", href: primary.href, target: "_blank"' in app_js
          and 'class: "res-action is-quiet"' in app_js)
    check("W6 非法 ?tab=/?src=/?sort= 纠正为规范深链（parseRoute 内 replaceState，保留 q）",
          'var wtabKeys = WIKI_TABS.map(function (t) { return t.key; }).concat(WIKI_EMPTY_TABS);' in app_js
          and 'var wsort = wsortRaw === "updated" ? "updated" : "";' in app_js
          and 'if (wsort) wp.push("sort=" + wsort);' in app_js
          and "history.replaceState(null, \"\", \"#/wiki\" + (wp.length" in app_js)
    check("W7 资源库 0 条评论不渲染（行组件内判定）",
          'var cc = Number(r.commentCount) || 0;' in app_js and 'if (cc > 0) {' in app_js
          and 'class: "comment-count"' in app_js)
    check("W8 资料包深链定位 .is-target（reduced-motion 直接跳）",
          'container.querySelector(".pack-row.is-target")' in app_js
          and 'target.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" })' in app_js
          and "prefers-reduced-motion: reduce" in app_js)

    check("X1 「总览」为默认 tab，分组渲染；计数=成员 RPC + 官方本地常量",
          '{ key: "all", label: "总览" }' in app_js
          and 'var tab0 = state.routeParams.tab || "all";' in app_js
          and 'if (tab !== "all") parts.push("tab=" + encodeURIComponent(tab));' in app_js
          and 'return { all: routes + sites + docs + tools + heritage, routes: routes, docs: docs, sites: tools + sites, heritage: heritage };' in app_js
          and 'if (tab === "all" || q) {' in app_js)
    check("X2 行 anatomy 统一：索引 34×34 / 主体 1fr / 侧列 200，侧列 类型+meta+动作",
          'class: "res-index"' in app_js and 'class: "res-side directory-side"' in app_js
          and 'class: "res-kind"' in app_js and 'class: "res-actions"' in app_js
          and "grid-template-columns: 34px minmax(0, 1fr) 200px;" in css_x
          and ".res-index { width: 34px; height: 34px;" in css_x
          and ".res-title { font-size: 19px;" in css_x)
    check("X3 列表顶线/尾线统一（列表 border-top + 行内缩分隔线，末行无线）",
          ".wiki-panel .res-list { border-top: 1px solid var(--rule); }" in css_x
          and '.wiki-panel .res-row::after { content: ""; position: absolute; left: 12px; right: 12px; bottom: 0; height: 1px; background: var(--rule); }' in css_x
          and ".wiki-panel .res-row:last-child::after { content: none; }" in css_x)
    check("X4 行 hover 加强（bg ≈.04 + 标题变色 + pointer）",
          ".wiki-panel .res-row:hover { background: rgba(27, 24, 19, .04); }" in css_x
          and ".res-row:hover .res-title { color: var(--red-deep); }" in css_x
          and "cursor: pointer" in css_x.split(".wiki-panel .res-row {")[1].split("}")[0])
    check("X5 面板 min-height 跨 tab 稳定（桌面 560 为下限，短视口自适应；≤900 380）",
          "min-height: min(560px, calc(100dvh - 380px))" in css_x
          and ".wiki-panel { min-height: 380px; }" in css_x)
    check("X6 资源库骨架替换 spinner（8 行同几何 + role=status，reduced-motion 由 .sk-bar 关闭）",
          "function wikiSkeleton()" in app_js
          and 'role: "status", "aria-busy": "true", "aria-live": "polite"' in app_js
          and "for (var i = 0; i < 8; i++) {" in app_js
          and 'class: "sk-bar res-index-sk"' in app_js
          and 'class: "sk-bar sk-title-bar"' in app_js
          and 'class: "sk-bar sk-side-bar"' in app_js
          and "panel.appendChild(wikiSkeleton());" in app_js)
    check("X7 搜索高亮覆盖标题与概览（行组件内 highlightInto）",
          app_js.count("highlightInto(") >= 4
          and 'highlightInto(title, r.title || "", opts.tokens)' in app_js
          and 'highlightInto(p, memberDesc' not in app_js and 'highlightInto(pDesc, sub, opts.tokens)' in app_js)
    check("X8 删除 --search-max 死 token", "--search-max" not in css_x)
    check("X10 行呼吸：常态上下留白 24、hover 内缩圆角块（左右各 12px、圆角 12）、主体/侧列沟 32、侧列行距 10",
          ".wiki-panel .res-row { position: relative; padding: 24px 12px; margin: 0 -12px; border-bottom: 0; }" in css_x
          and ".wiki-panel .res-row:hover { border-radius: 12px; }" in css_x
          and "gap: 24px 32px" in css_x
          and ".wiki-panel .res-side { gap: 10px; }" in css_x)
    check("X9 侧栏/主卡顶边与卡内左线对齐（同 padding，main 不再被 .card+.card 下压）",
          ".wiki-layout .wiki-main.page-card { margin-top: 0; }" in css_x
          and ".wiki-dir.page-card { padding: 20px 22px; border-radius: 16px; }" in css_x
          and ".wiki-main.page-card { padding: 20px 22px; }" in css_x
          and "margin: 0 0 10px 0;" in css_x)

    check("Y1 外壳 flex column：footer 短内容钉视口底，长内容随文档",
          ".app { display: flex; flex-direction: column; min-height: 100vh; min-height: 100dvh; }" in css_x
          and ".main { padding-top: var(--topbar-h); flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; }" in css_x
          and ".main > #view { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; }" in css_x
          and "#view > .view { flex: 1 1 auto; min-height: 0; }" in css_x
          and ".footer { border-top: 1px solid var(--rule); margin-top: auto; flex-shrink: 0; }" in css_x)
    check("Y2 资源页主卡随剩余高度 stretch（wrap/container/layout/card/panel 全链 + min-height 下限）",
          "#view-wiki > .container { flex: 1 1 auto; display: flex; flex-direction: column; }" in css_x
          and "#view-wiki .wiki-wrap { flex: 1 1 auto; display: flex; flex-direction: column; min-height: 0; }" in css_x
          and "#view-wiki .wiki-layout { flex: 1 1 auto; align-items: stretch; }" in css_x
          and "#view-wiki .wiki-main { display: flex; flex-direction: column; }" in css_x
          and "#view-wiki .wiki-panel { flex: 1 1 auto; }" in css_x)
    check("Y3 契约条款：footer 短内容钉视口底、长内容随文档（maintenance §C.5）",
          exists("../docs/contracts/maintenance.md")
          and "footer 短内容钉视口底" in read("../docs/contracts/maintenance.md"))

    check("X11 来源 chips 全 tab 生效（搜索态保留）+ sites 类型 chips 叠加",
          'el("div", { class: "filter-bar", id: "src-filters" }' in app_js
          and 'siteFilters.hidden = tab !== "sites";' in app_js
          and "renderSrcChips();" in app_js and "renderKindChips();" in app_js
          and 'src === "official" ? r.kind === "official" : isMember(r)' in app_js)
    check("X12 更新时间统一相对时间 + title 绝对日期（官方行也走相对）",
          'el("span", { class: "res-updated", title: absDateLabel(t) }, "更新 · " + fmtRelativeDate(t))' in app_js
          and "fmtRelativeDate" in app_js and "absDateLabel" in app_js)
    check("X13 官方行主动作直达（resolveOfficialUrl + target=_blank），工具行附详情链",
          'primary: { href: resolveOfficialUrl(it.url || ""), label: it.urlLabel || (tool ? "打开工具" : "资料下载") }' in app_js
          and 'class: "res-action is-primary", href: primary.href, target: "_blank"' in app_js
          and 'if (isTool) actions.appendChild(el("a", { class: "res-action is-quiet", href: r.href || "#" }, "详情"));' in app_js)
    check("X14 成员站点行概览 = site_name · why（D3；不再渲染 host 单列）",
          '[d.site_name || "", d.why || ""].filter(Boolean).join(" · ")' in app_js
          and "hostNote" not in app_js.split("function memberSub")[1].split("function resourceRow")[0])

    check("X15 行 padding 只由 .wiki-panel .res-row 决定（无 .site-row/.directory-row 遗留覆写）",
          ".wiki-panel .res-row { position: relative; padding: 24px 12px; margin: 0 -12px; border-bottom: 0; }" in css_x
          and ".resource-list .site-row { padding" not in css_x
          and ".site-row.directory-row { padding" not in css_x
          and ".route-card.directory-row, .tool-card.directory-row, .site-row.directory-row { padding" not in css_x)
    check("X17 移动端行内边距同样统一（≤900 六行一致，hover 距卡边 ≥8）",
          ".wiki-panel .res-row { padding: 20px 8px; margin: 0 -8px; }" in css_x
          and "grid-template-columns: 30px minmax(0, 1fr); gap: 12px; padding: 16px 0;" not in css_x)
    check("X16 索引盒：成员行序号包一层 .res-index-n（34×34 光学微调由 CSS 负责）",
          'el("span", { class: "res-index-n" }, String((opts.index || 0) + 1).padStart(2, "0"))' in app_js
          and 'class: "res-index", "aria-hidden": "true"' in app_js)

    check("X18 迁移 0016：route 放宽（body ≤4000、difficulty/stages 可选），8192 与其它类型不变",
          exists("../supabase/migrations/0016_route_lighten.sql")
          and "create or replace function public._content_details_valid(" in read("../supabase/migrations/0016_route_lighten.sql")
          and "pg_column_size(p_details) > 8192" in read("../supabase/migrations/0016_route_lighten.sql")
          and "'body','difficulty','stages','weeks','prereq','resource_urls','tags'," in read("../supabase/migrations/0016_route_lighten.sql")
          and "public._content_text_ok(p_details ->> 'body', 0, 4000)" in read("../supabase/migrations/0016_route_lighten.sql")
          and "jsonb_typeof(p_details -> 'stages') <> 'null'" in read("../supabase/migrations/0016_route_lighten.sql"))

    check("X19 route 编辑器 rows 8 / maxlength 8000 / 工具栏，保留可选结构折叠、标签和参考链接",
          'tf("body", { label: "正文（可选）", textarea: true, rows: 8, maxlength: MD_LIMITS.bodyChars' in app_js
          and 'bodyChars: 8000' in app_js and 'id: "cf-body-toolbar"' in app_js
          and 'tagsField();\n    listField("resource_urls"' in app_js
          and 'el("details", { class: "cf-optional", id: "cf-structure" })' in app_js
          and "struct.open = !!(d.difficulty || (Array.isArray(d.stages) && d.stages.length) || d.weeks || d.prereq);" in app_js
          and 'struct.appendChild(el("summary", { class: "cf-optional-summary" }, "可选结构（难度 / 阶段 / 周数 / 前置）"));' in app_js
          and "nodes.push(struct);" in app_js
          and ".cf-optional {" in css_x and ".cf-optional-summary {" in css_x)
    check("X20 route 校验：编辑器正文 8000 字与详情 32768 B，难度和阶段仍可选",
          "checkMarkdown(input.value" in app_js and "chars > MD_LIMITS.bodyChars" in app_js
          and "detailsBytes: 32768" in app_js and "MD_LIMITS.detailsBytes - bytes" in app_js
          and 'type !== "route" && !body.trim()' in app_js
          and "if (diff) details.difficulty = diff;" in app_js
          and "if (stages.length) {" in app_js
          and "stagesOk = stages.length >= 2 && stages.length <= 20 && stages.every(function (x) { return x.length <= 80; })" in app_js
          and "F.stages.setError(\"\");" in app_js)
    check("X21 作者编辑链：详情页作者「编辑」→ #/me/edit/<id>；owner 行「编辑」直链编辑页；公开行「查看路线/查看详情」",
          'class: "btn-quiet author-edit", href: "#/me/edit/" + encodeURIComponent(post.id)' in app_js
          and 'act("编辑", { href: "#/me/edit/" + encodeURIComponent(p.id) })' in app_js
          and '"查看路线"' in app_js and '"查看详情"' in app_js)
    check("X22 正文统一走 Markdown 渲染器（route 不再单 <p>；legacy 结构仍作「可选结构」块）",
          "renderMarkdown(bodyText" in app_js
          and 'el("section", { class: "dc-section detail-body", id: "detail-body" })' in app_js
          and 'el("p", { class: "route-body" }, String(d.body))' not in app_js
          and 'el("section", { class: "dc-section route-structure" }, [el("h3", null, "可选结构"), overview])' in app_js)
    check("X23 概览 summary||body 首行；路线标签=难度+tags（合计≤3 +N）",
          'r.summary || firstLineOf(d.body) || ""' in app_js
          and 'if (r.kind === "route" && d.difficulty && DIFF_LABEL[d.difficulty]) out.push({ text: DIFF_LABEL[d.difficulty], isDiff: true });' in app_js
          and 'if (tags.length > 3) ul.appendChild(el("li", { class: "res-tag is-more" }, "+" + (tags.length - 3)));' in app_js)
    check("X24 #/me 未登录保留 gate；获批→#/u/<self>、未获批→#/status（均 replaceState，不留 #/me）",
          'var h1 = heading("h1", "我的主页");' in app_js
          and 'el("h2", null, "登录后进入我的主页")' in app_js
          and 'history.replaceState(null, "", "#/u/" + encodeURIComponent(state.user.id));' in app_js
          and 'history.replaceState(null, "", "#/status");' in app_js
          and "applyCard" not in app_js)
    check("X25 主页深链（S111）：内容 tab works|share + 旧类型/草稿/资源分组深链；非法→all 清参",
          'var MAIN_TAB_KEYS = ["all", "boards", "drivers", "models", "tools", "others"];' in app_js
          and 'if (wantedTab === "share") { contentTab = "share"; wantedTab = ""; }' in app_js
          and 'if (wantedTab === "works") wantedTab = "";' in app_js
          and 'if (wantedTab === "drafts") { wantedTab = "all"; if (ownAccount) wantedStatus = "draft"; }' in app_js
          and 'if (wantedTab === "routes" || wantedTab === "sites") { contentTab = "share"; focusShare = true; wantedTab = ""; }' in app_js
          and 'if (MAIN_TAB_KEYS.indexOf(wantedTab) < 0) wantedTab = "all";' in app_js
          and 'if (!ownAccount || STATUS_KEYS.indexOf(wantedStatus) < 0) wantedStatus = "published";' in app_js
          and "function writeHash(push) {" in app_js and "if (push) history.pushState(null, \"\", want); else history.replaceState(null, \"\", want);" in app_js)
    check("X26 owner 行三状态：状态分组 ∩ 类型 + updated 降序；状态标 owner-only；标题链按状态",
          "function statusWorks(status) {" in app_js
          and "function listFor(key, status) {" in app_js
          and "function byUpdatedDesc(a, b) {" in app_js
          and "function statusChip(status) {" in app_js
          and 'class: "me-status owner-status"' in app_js
          and "function titleHref(p) {" in app_js
          and '? "#/p/" + encodeURIComponent(p.id)' in app_js
          and ': "#/me/edit/" + encodeURIComponent(p.id);' in app_js)
    check("X27 owner 行动作：已发布=编辑/撤回；草稿=编辑/发布/删除；被隐藏=编辑/删除（不给自助重发）",
          "function ownerActions(p) {" in app_js
          and 'if (p.status === "published") {' in app_js
          and 'box.appendChild(act("撤回", { danger: true' in app_js
          and 'box.appendChild(act("发布", { primary: true' in app_js
          and '} else if (p.status === "hidden") {' in app_js
          and 'box.appendChild(act("删除", { danger: true' in app_js
          and "ownerPublish(p);" in app_js and "ownerWithdraw(p);" in app_js and "ownerDelete(p);" in app_js)
    check("X28 成员行动作「查看路线/查看详情」+ owner 动作槽（状态标不在行内重复）",
          'r.kind === "route" ? "查看路线" : "查看详情"' in app_js
          and '(opts.actions || []).forEach(function (n) { if (n) actions.appendChild(n); });' in app_js
          and "owner-status" not in app_js.split("function shareRow")[1].split("function ")[0])
    check("X29 owner 头部：编辑资料为身份行唯一靠右主操作、配额进统计带降级「暂不可用」；无返回链/会员中心残留",
          'aside.appendChild(el("button", { class: "btn btn-ghost btn-sm", type: "button", id: "owner-edit", onclick: openProfileDialog }, "编辑资料"));' in app_js
          and '"data-stat": "quota", id: "owner-quota"' in app_js
          and "n.textContent = \"暂不可用\";" in app_js
          and ".member-stats { display: flex; flex-wrap: wrap;" in css_x
          and ".member-stat-n {" in css_x
          and "返回资源库" not in user_block and "profile-back" not in app_js
          and "会员中心" not in app_js)
    check("X30 无 manage/about 残留：无 managePanel/me-content/分组头/pill/内联预览",
          "managePanel" not in app_js and '"me-content"' not in app_js
          and '"me-row"' not in app_js and '"me-group-head"' not in app_js
          and "togglePreview" not in app_js and '"me-filter"' not in app_js
          and ".me-row {" not in css_x and ".manage-panel" not in css_x)
    check("X31 常驻发布入口仅顶栏；owner 空态给「发布内容」按钮（公开空态无动作）",
          'el("button", { class: "btn btn-dark btn-sm", type: "button", onclick: openPublishEntry }, "发布内容")' not in app_js
          and 'el("button", { class: "btn btn-primary btn-sm", type: "button", onclick: openPublishEntry }, "发布内容")' in app_js
          and 'id="publish-top"' in html and "openPublishEntry" in app_js)
    check("X32 行动作色语言：查看/编辑 ink、hover red-deep、撤回/删除 muted+hover red、focus-visible 环",
          ".me-action { background: none; border: 0; padding: 0; font-size: 12.5px; color: var(--ink);" in css_x
          and ".me-action:hover { color: var(--red-deep); }" in css_x
          and ".me-action.is-danger { color: var(--muted); }" in css_x
          and ".me-action.is-danger:hover { color: var(--red); }" in css_x
          and ".me-action:focus-visible { outline: 2px solid var(--red); outline-offset: 2px; border-radius: 4px; }" in css_x
          and '(o.danger ? " is-danger" : "")' in app_js)
    check("X33 菜单 logged-in＝我的主页(#/u/self) / 管理台 / 退出；无「公开主页」项；分隔线按可见分组生成",
          'addLink("我的主页", "#/u/" + encodeURIComponent(state.user.id), "menu-profile")' in app_js
          and '"menu-public"' not in app_js
          and 'if (isAdminHint()) adminGroup.push(addLink("管理台", "#/admin", "menu-admin"));' in app_js
          and "if (adminGroup.length) groups.push(adminGroup);" in app_js
          and 'if (i > 0) menu.appendChild(el("div", { class: "menu-divider", role: "separator" }));' in app_js)
    check("X36 行序 标题+徽章 → 概览 → 标签 → 侧列；无行内类型重复标题",
          'head.appendChild(title);' in app_js and 'if (r.isFeatured) head.appendChild(el("span", { class: "res-badge is-featured" }, "精选"));' in app_js
          and 'var sub = official ? (r.summary || "") : "";' in app_js
          and 'main.appendChild(head);' in app_js and 'row.appendChild(side);' in app_js)
    check("X37 头部单卡四块：身份行（头像/昵称/徽章 gap8/编辑）+ bio + meta（作品主页双视角）+ 统计带",
          'var topRow = el("div", { class: "member-top" });' in app_js
          and 'var aside = el("div", { class: "member-aside", id: "member-aside" });' in app_js
          and 'hpLink.className = "member-meta-item member-meta-link";' in app_js
          and 'el("span", { class: "member-meta-sep", "aria-hidden": "true" }, "·")' in app_js
          and 'var stats = el("div", { class: "member-stats", id: "member-stats" });' in app_js
          and ".member-head { display: flex; flex-direction: column; align-items: stretch; gap: 20px; }" in css_x
          and ".member-id { display: flex; align-items: flex-start; gap: 18px;" in css_x
          and ".member-name-row { display: flex; align-items: center; gap: 8px;" in css_x
          and ".member-meta-sep { color: var(--faint); }" in css_x
          and "  .member-top { flex-direction: column; align-items: center; text-align: center; gap: 14px; }" in css_x)
    check("X38 tablist 底部只留一条线；行间 12px 间隙、无发丝线（hover 内缩圆角块作边界）",
          ".profile-tabs {\n  display: flex; gap: 4px;\n  padding: 6px 20px 0;\n  border-bottom: 1px solid var(--rule);" in css_x
          and ".profile-tabs { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 28px;" not in css_x
          and ".p-route-list { margin-top: 0; display: flex; flex-direction: column; gap: 12px; }" in css_x
          and ".p-work-list { margin-top: 0; display: flex; flex-direction: column; gap: 12px; }" in css_x
          and ".wiki-panel .res-row:hover { background: rgba(27, 24, 19, .04); }" in css_x
          and ".p-route-actions" in css_x and ".p-work-actions" in css_x
          and "border-bottom: 1px solid var(--rule);\n  animation: item-in" not in css_x)
    check("X41 菜单分隔线按可见分组生成：组间一条、首尾无、相邻不重复（管理台空组不产生线）",
          "var groups = [];" in app_js
          and "if (adminGroup.length) groups.push(adminGroup);" in app_js
          and 'if (i > 0) menu.appendChild(el("div", { class: "menu-divider", role: "separator" }));' in app_js
          and app_js.count('class: "menu-divider", role: "separator"') == 1)
    check("X40 无「我的」badge；已发布行动作＝编辑/撤回/删除；删除确认含不可恢复提示",
          "owner-badge" not in app_js and "my-badge" not in app_js and ".my-badge" not in css_x
          and 'box.appendChild(act("撤回", { danger: true' in app_js
          and 'box.appendChild(act("删除", { danger: true' in app_js
          and 'title: "删除", okLabel: "删除", okClass: "btn-danger"' in app_js
          and "删除后不可恢复" in app_js)
    check("X39 meta 置底：状态标 owner-only + 更新相对时间 + title 绝对；公开行也有相对更新时间",
          'function ownerMeta(p) {' in app_js and 'function publicMeta(p) {' in app_js
          and 'meta.appendChild(statusChip(p.status));' in app_js
          and 'title: "更新 " + fmtDate(t) }, "更新 · " + fmtRelativeDate(t)' in app_js
          and 'title: absTitle }, "更新 · " + fmtRelativeDate(p.updated_at || p.published_at)' in app_js)
    check("X35 /u 路由顶栏无选中；空态居中带 glyph + owner 发布按钮",
          '(state.route === "/wiki" || state.route === "/k") ? "wiki" : "";' in app_js
          and '"about-note"' not in app_js
          and "这些路线" not in app_js and "完整详情在作品页" not in app_js and "作者分享的站点" not in app_js
          and "function emptyState(text, glyphType) {" in app_js
          and 'el("button", { class: "btn btn-primary btn-sm", type: "button", onclick: openPublishEntry }, "发布内容")' in app_js)
    check("X34 owner 行确认弹窗保留（发布/撤回/删除），成功后 onRoute 刷新",
          'title: "发布内容", okLabel: "确认发布"' in app_js
          and 'title: "撤回内容", okLabel: "确认撤回", okClass: "btn-danger"' in app_js
          and 'title: "删除", okLabel: "删除", okClass: "btn-danger"' in app_js
          and app_js.count("onRoute(); },") >= 2 and 'toast("已删除"); onRoute();' in app_js)

    # FRAME. 全站单一版心契约（2026-11-30，框架条款见 maintenance §C.5）
    footer_css = css_x.split(".footer-inner {")[1].split("}")[0] if ".footer-inner {" in css_x else ""
    section_css = css_x.split(".section {")[1].split("}")[0] if ".section {" in css_x else ""
    check("FRAME1 页脚/首页分区同用单一版心 token，≤900 同步 18px",
          "max-width: var(--page-max);" in footer_css and "padding: 26px var(--page-pad);" in footer_css
          and "max-width: var(--page-max);" in section_css and "padding: 160px var(--page-pad) 0" in section_css
          and "padding: 88px var(--page-pad) 0" in css_x)
    check("FRAME2 无页面私有外框（探索/资源库/主页不再改写 container 或 wrap 宽度）",
          "#view-explore .container" not in css_x
          and "#view-wiki .container" not in css_x
          and ".wiki-wrap { max-width" not in css_x
          and ".profile-wrap { width: 100%; margin: 0; }" in css_x
          and ".profile-wrap { max-width: 960px;" not in css_x
          and "max-width: var(--max-w)" not in css_x
          and "--max-w" not in css_x)
    check("FRAME3 各视图主块都挂在同一个 .container 上（首页分区用 .section 版心）",
          'id: "view-explore" }, el("div", { class: "container" }' in app_js
          and 'id: "view-wiki" }, el("div", { class: "container" }' in app_js
          and 'id: "view-detail" }, el("div", { class: "container" }' in app_js
          and 'id: "view-profile" }, el("div", { class: "container" }' in app_js
          and 'var container = el("div", { class: "container" });' in app_js
          and 'el("section", { class: "section", id: "works"' in app_js
          and ".section {\n  width: 100%;\n  max-width: var(--page-max);" in css_x)


    # P11–P13：独立视觉评审三项几何修复的结构回归（浏览器数值见 browser_stub_probe）
    me_branch = ""
    if "async function renderMe()" in app_js:
        me_start = app_js.index("async function renderMe()")
        me_rest = app_js[me_start + 10:]
        me_next = re.search(r"\n  async function ", me_rest)
        me_branch = app_js[me_start:me_start + 10 + (me_next.start() if me_next else len(me_rest))]
    check("P11 匿名我的主页不渲染内容/账号区，gate 直接挂 .container",
          bool(me_branch)
          and "meTabs(" not in me_branch
          and 'class: "me-gate page-card"' in me_branch
          and "panel.appendChild(gate)" not in me_branch,
          "renderMe 匿名分支仍渲染 tabs/panel 或 gate 未直接挂 .container")
    check("P12 应用外壳 flex column：footer 短页钉视口底、长页随文档（不再靠 min-height 硬撑）",
          (lambda c: ".app { display: flex; flex-direction: column; min-height: 100vh; min-height: 100dvh; }" in c
          and ".footer { border-top: 1px solid var(--rule); margin-top: auto; flex-shrink: 0; }" in c
          and "min-height: calc(100vh - 140px)" not in c)(read_css()),
          "assets/css 拼接后外壳不是 flex column 或 footer 未 margin-top:auto")
    check("P13 主页无返回链/面包屑：无 .profile-top、.profile-crumb、#profile-back；头部卡顶边 0",
          "profile-back" not in app_js and "profile-top" not in app_js and "profile-crumb" not in app_js
          and ".profile-top {" not in css_x and ".profile-crumb {" not in css_x
          and ".profile-header-card { margin-top: 0; }" in css_x)
    # D. 公开配置：config.js 双环境（本地 hostname → dev；其余 → prod）；示例仍为占位符
    cfg = read("config.js") if exists("config.js") else ""
    cfg_example = read("config.example.js") if exists("config.example.js") else ""
    dev_block_m = re.search(r"var DEV = \{(.*?)\};", cfg, re.S)
    prod_block_m = re.search(r"var PROD = \{(.*?)\};", cfg, re.S)
    dev_block = dev_block_m.group(1) if dev_block_m else ""
    prod_block = prod_block_m.group(1) if prod_block_m else ""

    def cfg_val(block, name):
        m = re.search(name + r'\s*:\s*"([^"]*)"', block or "")
        return m.group(1) if m else ""

    dev_url = cfg_val(dev_block, "supabaseUrl")
    dev_key = cfg_val(dev_block, "supabaseAnonKey")
    prod_url = cfg_val(prod_block, "supabaseUrl")
    prod_key = cfg_val(prod_block, "supabaseAnonKey")
    dev_bucket = "https://dianchuang-nav-dev-files.oss-cn-hangzhou.aliyuncs.com"
    prod_bucket = "https://dianchuang-nav-files.oss-cn-hangzhou.aliyuncs.com"
    check("D1 config.js 两个环境 URL 均为公开 HTTPS Supabase 项目",
          bool(re.fullmatch(r"https://[a-z0-9-]+\.supabase\.co", dev_url))
          and bool(re.fullmatch(r"https://[a-z0-9-]+\.supabase\.co", prod_url))
          and dev_url != prod_url,
          "config.js 环境 URL 不是预期的公开 Supabase HTTPS URL")
    check("D2 config.js 双环境 key 均为 publishable 公开 key",
          bool(re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]{10,}", dev_key))
          and bool(re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]{10,}", prod_key))
          and dev_key != prod_key and "sb_secret_" not in cfg,
          "config.js 双环境 key 格式不符合约定")
    check("D3 config.js 为双环境结构：DEV/PROD 两块 + hostname 判定",
          bool(dev_block_m) and bool(prod_block_m)
          and "var active = isLocal ? DEV : PROD;" in cfg
          and 'host === "127.0.0.1"' in cfg and 'host === "localhost"' in cfg
          and 'window.COMMUNITY_CONFIG = {' in cfg
          and "supabaseUrl: active.supabaseUrl" in cfg
          and "supabaseAnonKey: active.supabaseAnonKey" in cfg)
    check("D4 config.js 无 service_role/secret key",
          not re.search(r"sb_secret_[A-Za-z0-9]{8,}", cfg)
          and "service_role" not in dev_key and "service_role" not in prod_key)
    check("D5 config.example.js 仍为占位符",
          "YOUR-PROJECT-REF" in cfg_example and "YOUR-PUBLISHABLE-KEY" in cfg_example)
    tool_html = read("tool-run.html") if exists("tool-run.html") else ""
    conn_m = re.search(r"connect-src\s+([^;]+)", csp_val)
    tool_csp_m = re.search(r'Content-Security-Policy"\s*\n?\s*content="([^"]+)"', tool_html)
    tool_csp = tool_csp_m.group(1) if tool_csp_m else ""
    tool_conn_m = re.search(r"connect-src\s+([^;]+)", tool_csp)
    tool_img_m = re.search(r"img-src\s+([^;]+)", tool_csp)
    check("D6 CSP connect-src 为 self + 两个项目 + 两个 OSS 桶（双域精确集合）",
          bool(conn_m) and set(conn_m.group(1).split()) == {"'self'", dev_url, prod_url, dev_bucket, prod_bucket},
          "index.html connect-src 不是双域精确集合")
    check("D6b tool-run.html CSP 同步双域（connect-src/img-src 精确集合）",
          bool(tool_conn_m) and set(tool_conn_m.group(1).split()) == {"'self'", dev_url, prod_url, dev_bucket, prod_bucket}
          and bool(tool_img_m) and set(tool_img_m.group(1).split()) == {"'self'", "blob:", dev_bucket, prod_bucket},
          "tool-run.html CSP 未同步双域")

    # E. CSS
    css = read_css()
    css_urls = re.findall(r"url\(([^)]+)\)", css)
    remote_css = [u for u in css_urls if re.search(r"https?:|//", u.strip().strip("'\""))]
    check("E1 CSS 无远程 url()", not remote_css, str(remote_css))
    check("E2 CSS 无 @import 远程", not re.search(r"@import\s+(url\()?['\"]?https?", css))
    check("E3 输入 16px", re.search(r"font-size:\s*16px", css))
    check("E4 可见焦点 :focus-visible", ":focus-visible" in css)
    check("E5 reduced-motion", "prefers-reduced-motion" in css)
    check("E6 字体复用根资产相对路径（assets/css/ 段文件按新层级 ../../../assets/）",
          "../../../assets/title-sc.ttf" in css and css.count("../../../assets/title-sc.ttf") == 1)

    # F. vendor
    umd_rel = "vendor/supabase-js-2.119.2.min.js"
    if exists(umd_rel):
        data = open(os.path.join(ROOT, umd_rel), "rb").read()
        sha = hashlib.sha256(data).hexdigest()
        sums = read("vendor/SHA256SUMS.txt") if exists("vendor/SHA256SUMS.txt") else ""
        check("F1 UMD SHA256 与清单一致", sha in sums.lower(), sha)
        text = data.decode("utf-8", "replace")
        check("F2 UMD 无 eval/new Function", not re.search(r"\beval\s*\(|new\s+Function", text))
        check("F3 UMD 含 createClient", "createClient" in text)
    lic = read("vendor/LICENSE.supabase-js.txt") if exists("vendor/LICENSE.supabase-js.txt") else ""
    check("F4 MIT 许可", "MIT License" in lic and "Supabase" in lic)

    # G. 敏感信息扫描（真实密钥模式；排除检测用前缀字面量）
    secret_patterns = [
        (r"sb_secret_[A-Za-z0-9]{8,}", "Supabase secret key"),
        (r"eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}", "JWT 令牌"),
        (r"LTAI[A-Za-z0-9]{12,}", "阿里云 AccessKeyId"),
        (r"(?i)accesskeysecret\s*[:=]\s*['\"][A-Za-z0-9]{16,}", "OSS AccessKeySecret"),
        # 词边界排除 WEAK_PASSWORD 等错误码键；排除中文文案值，只抓 ascii 秘密
        (r"(?i)\b(password|passwd|pwd)\b\s*[:=]\s*['\"][^'\"\u4e00-\u9fff]{6,}['\"]", "硬编码密码"),
    ]
    scan_files = ["index.html", "config.js", "config.example.js", "assets/api.js"] + [css_path(n) for n in CSS_SEGMENTS] + APP_JS_MANIFEST
    hits = []
    for rel in scan_files:
        if not exists(rel):
            continue
        src = read(rel)
        for pat, label in secret_patterns:
            for m in re.finditer(pat, src):
                hits.append(f"{rel}:{label}")
    check("G1 无真实密钥/令牌/密码模式", not hits, str(hits))

    # H. node --check（R1：app.js 已是 module —— 用 --input-type=module 从 stdin 检查；
    #    其余仍为 classic 脚本，直接按路径检查。两种方式均已实测可用。）
    node = find_node()
    if node:
        def node_check(rel, esm=False):
            p = os.path.join(ROOT, rel)
            try:
                if esm:
                    with open(p, "r", encoding="utf-8") as fh:
                        src = fh.read()
                    r = subprocess.run([node, "--check", "--input-type=module"], input=src,
                                       capture_output=True, text=True, timeout=60)
                else:
                    r = subprocess.run([node, "--check", p], capture_output=True, text=True, timeout=60)
                return r.returncode == 0, ((r.stderr or r.stdout) or "").strip()[:300]
            except Exception as e:  # noqa
                return False, str(e)

        for rel in ["assets/api.js", "config.js", "config.example.js"]:
            ok, detail = node_check(rel)
            check(f"H node --check {rel}", ok, detail)
        for rel in APP_JS_MANIFEST:
            ok, detail = node_check(rel, esm=True)
            check(f"H node --check {rel} (module)", ok, detail)
    else:
        print("[SKIP] H node --check（未找到 node，跳过语法检查）")

    # S96. 拆分结构契约（R14，五条）：import DAG 白名单/无环、版本一致、导出唯一、顶层副作用只在 main
    VIEW_MODULES = {"account", "explore", "wiki", "detail", "profile", "publish", "admin"}
    INFRA_MODULES = {"base", "row", "markdown", "upload", "stores", "core", "media"}
    ALLOWED_EDGES = {
        "base": set(),
        "row": {"base"},
        "markdown": {"base"},
        "upload": {"base"},
        "stores": {"base"},
        "core": {"base", "upload", "stores"},
        "media": {"base", "core", "upload"},
    }
    for v in VIEW_MODULES:
        ALLOWED_EDGES[v] = {"base", "core", "stores", "upload", "media", "row", "markdown"}

    def module_of(rel):
        if rel == "assets/app.js":
            return "main"
        name = os.path.basename(rel)
        return name[:-3] if name.endswith(".js") else name

    def parse_imports(rel):
        src = read(rel) if exists(rel) else ""
        out = []
        for m in re.finditer(r'(?m)^import\s+\{([^}]*)\}\s+from\s+"([^"]+)"\s*;', src):
            out.append((m.group(2), [x.strip() for x in m.group(1).split(",") if x.strip()]))
        return out

    def resolve_import(src_rel, spec):
        if not spec.startswith("./") or not spec.endswith(".js"):
            return None
        if src_rel == "assets/app.js":
            return os.path.normpath(os.path.join("assets", spec[2:])).replace("\\", "/")
        return os.path.normpath(os.path.join(os.path.dirname(src_rel), spec)).replace("\\", "/")

    known = {rel: module_of(rel) for rel in APP_JS_MANIFEST}
    edges = {}
    bad_imports = []
    import_specs = {}
    for rel in APP_JS_MANIFEST:
        dsts = []
        specs = []
        for spec, names in parse_imports(rel):
            target = resolve_import(rel, spec)
            specs.append(spec)
            if target is None or target not in known:
                bad_imports.append(f"{rel}: {spec}")
                continue
            dsts.append(known[target])
        edges[module_of(rel)] = dsts
        import_specs[module_of(rel)] = specs

    def has_cycle(graph):
        WHITE, GRAY, BLACK = 0, 1, 2
        color = {n: WHITE for n in graph}
        stack = []

        def visit(n):
            color[n] = GRAY
            for m in graph.get(n, []):
                if color.get(m, WHITE) == GRAY:
                    stack.append((n, m))
                    return True
                if color.get(m, WHITE) == WHITE and visit(m):
                    return True
            color[n] = BLACK
            return False

        for n in list(graph):
            if color[n] == WHITE and visit(n):
                return True
        return False

    check("S96-1 import DAG 无环且 base 为无依赖叶子（相对 import 必须落在本目录版本目录）",
          not bad_imports and not edges.get("base") and not has_cycle(edges),
          f"bad={bad_imports} base={edges.get('base')}")

    edge_bad = [(s, d) for s, ds in edges.items() for d in ds
                if s != "main" and d not in ALLOWED_EDGES.get(s, set())]
    check("S96-2 允许边白名单：views→base/core/stores/upload/media/row/markdown、markdown/row→base、media→base/core/upload、core→base/upload/stores、base→∅（禁 view→view / core→view）",
          not edge_bad, str(edge_bad))

    dir_m = re.search(r"assets/js/v(\d+)/", APP_JS_MANIFEST[1] if len(APP_JS_MANIFEST) > 1 else "")
    dir_v = dir_m.group(1) if dir_m else ""
    version_bad = []
    if not dir_v or dir_v != asset_v:
        version_bad.append(f"版本目录 v{dir_v} != index ?v={asset_v}")
    for rel in APP_JS_MANIFEST:
        name = module_of(rel)
        for spec in import_specs.get(name, []):
            if name == "main":
                if not spec.startswith("./js/v" + dir_v + "/"):
                    version_bad.append(f"main import {spec}")
            elif not re.fullmatch(r"\./[a-z]+\.js", spec):
                version_bad.append(f"{name} import {spec}")
    check("S96-3 模块版本与 index ?v 同值，模块间 import 均为同目录 ./<name>.js",
          not version_bad, str(version_bad))

    export_map = {}
    for rel in APP_JS_MANIFEST:
        name = module_of(rel)
        src = read(rel) if exists(rel) else ""
        names = re.findall(r"(?m)^export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)", src)
        names += re.findall(r"(?m)^export\s+(?:var|let|const)\s+([A-Za-z_$][\w$]*)", src)
        export_map[name] = names
    dup_exports = sorted(n for n, c in collections.Counter(
        [x for ns in export_map.values() for x in ns]).items() if c > 1)
    state_owners = sorted(m for m, ns in export_map.items() if "state" in ns)
    expected_modules = {"main"} | VIEW_MODULES | INFRA_MODULES
    check("S96-4 导出名跨模块唯一、state 单例只在 core，且 main + 14 个模块文件齐全",
          not dup_exports and state_owners == ["core"]
          and set(export_map) == expected_modules,
          f"dup={dup_exports} state={state_owners} modules={sorted(set(export_map) ^ expected_modules)}")

    side_effect_bad = []
    for rel in APP_JS_MANIFEST:
        name = module_of(rel)
        if name == "main":
            continue
        src = read(rel) if exists(rel) else ""
        for ln in src.split("\n"):
            if not ln or ln[0].isspace():
                continue
            if re.match(r'(?:document|window)\.addEventListener\s*\(', ln) or "new MutationObserver" in ln:
                side_effect_bad.append(f"{name}: {ln.strip()[:40]}")
    main_src = read("assets/app.js")
    main_ok = ('boot();' in main_src and "setRouteTable({" in main_src and "setHooks({" in main_src
               and 'window.addEventListener("unhandledrejection"' in main_src
               and 'window.addEventListener("beforeunload"' in main_src)
    check("S96-5 只有 main 有顶层副作用（监听/启动/装配），其余模块顶层不挂监听",
          not side_effect_bad and main_ok, f"bad={side_effect_bad} main={main_ok}")

    print("=" * 64)
    # S. 测试卫生：Edge harness（唯一 profile/端口，禁止按名杀）
    harness_path = "tests/edge_harness.mjs"
    harness = read(harness_path) if exists(harness_path) else ""
    probe_src = read("tests/browser_stub_probe.mjs") if exists("tests/browser_stub_probe.mjs") else ""
    readme_src = read("README.md") if exists("README.md") else ""
    maint_path = os.path.join(ROOT, "..", "docs", "contracts", "maintenance.md")
    maint_src = ""
    if os.path.isfile(maint_path):
        with open(maint_path, "r", encoding="utf-8") as fh:
            maint_src = fh.read()
    check("S60-1 harness 存在且导出 startEdge/stopEdge/listProcesses（唯一 profile + mkdtemp）",
          "export async function startEdge" in harness
          and "export async function stopEdge" in harness
          and "export function listProcesses" in harness
          and "mkdtempSync" in harness)
    check("S60-2 harness 只按本轮 profile 归属精确清理（有 /PID、无 /IM、无按名杀）",
          "taskkill" in harness and "/PID" in harness
          and '"/IM"' not in harness and "'/IM'" not in harness
          and "Get-Process msedge" not in harness
          and "Stop-Process" not in harness)
    check("S60-3 stub 探针经 harness 启动，不再硬编码 9222",
          'from "./edge_harness.mjs"' in probe_src
          and "startEdge()" in probe_src
          and "127.0.0.1:9222" not in probe_src)
    check("S60-4 README 不再给固定共享 profile；指向 harness；无 /IM",
          "dc-edge-profile" not in readme_src
          and "edge_harness.mjs" in readme_src
          and "taskkill /IM" not in readme_src)
    check("S60-5 maintenance 规定进程清理必须经 harness（禁止临时杀进程命令）",
          "必须经" in maint_src and "edge_harness.mjs" in maint_src and "/IM" in maint_src)

    # S61. 入社申请页重做（#/status）
    check("S61-1 #/status 标题与定位句、无 meTabs/applyCard 残留",
          'heading("h1", "入社申请")' in app_js
          and 'el("p", { class: "me-sub", id: "status-sub" }, "提交入社申请，等待管理员审批。")' in app_js
          and "meTabs" not in app_js and "applyCard" not in app_js)
    check("S61-2 布局：左状态栏卡 sticky + 右表单卡，两卡进 grid（不挂 .loading）",
          'el("div", { class: "status-layout", id: "status-layout" })' in app_js
          and 'el("aside", { class: "status-side page-card", id: "status-side" })' in app_js
          and 'el("section", { class: "status-main page-card", id: "status-main" })' in app_js
          and ".status-layout { display: grid; grid-template-columns: 300px minmax(0, 1fr);" in css_x
          and ".status-side { position: sticky;" in css_x
          and ".status-layout > .page-card + .page-card { margin-top: 0; }" in css_x)
    check("S61-3 归一：approved→#/u/<self>；#/me 非 approved→#/status（replaceState）",
          'history.replaceState(null, "", "#/u/" + encodeURIComponent(state.user.id));' in app_js
          and 'history.replaceState(null, "", "#/status");' in app_js)
    check("S61-4 菜单按 status：approved=我的主页，其余（含无 profile）=入社申请",
          'var approved = !!(state.profile && state.profile.status === "approved");' in app_js
          and 'addLink("入社申请", "#/status", "menu-profile")' in app_js
          and 'addLink("我的主页", "#/u/" + encodeURIComponent(state.user.id), "menu-profile")' in app_js)
    check("S61-5 字段：五字段复用 buildApplyFields；昵称约束进 placeholder；隐私提示保留为字段级",
          'buildApplyFields(o.prefix, o.prefill, o.disabled)' in app_js
          and 'placeholder: "2–24 字，获批后公开且需唯一"' in app_js
          and 'privateHint: "仅本人与管理员可见，用于审批，不会公开。"' in app_js
          and 'hint: "2–24 字；获批后公开，需唯一。"' not in app_js)
    check("S61-6 保留保护分支：anon gate / 无 profile→#/register / disabled/deleting / private 读取失败",
          '"登录后查看入社申请"' in app_js
          and 'el("a", { class: "btn btn-primary", href: "#/register" }, "去提交申请")' in app_js
          and "账号已停用，请联系管理员" in app_js
          and "账号正在删除，不可恢复" in app_js
          and "无法读取已保存的申请资料" in app_js)

    # S62. 模型分类与附件多格式（三层白名单同步）
    edge_policy = ""
    pol_path = os.path.join(ROOT, "..", "supabase", "functions", "_shared", "attachment_policy.ts")
    if os.path.isfile(pol_path):
        with open(pol_path, "r", encoding="utf-8") as fh:
            edge_policy = fh.read()
    mig17 = ""
    mig18 = ""
    mig19 = ""
    for name, holder in (("0017_model_type.sql", "17"), ("0018_attachment_formats.sql", "18"), ("0019_reserve_upload_formats.sql", "19")):
        fp = os.path.join(ROOT, "..", "supabase", "migrations", name)
        if os.path.isfile(fp):
            with open(fp, "r", encoding="utf-8") as fh:
                txt = fh.read()
            if holder == "17":
                mig17 = txt
            elif holder == "18":
                mig18 = txt
            else:
                mig19 = txt
    check("S62-1 三层白名单同步：14 档 MIME 在 Edge/0018/0019 一致",
          all(m in edge_policy for m in ["model/stl", "application/step", "model/iges", "model/3mf",
                                         "application/x-amf", "model/obj", "application/x-freecad",
                                         "text/plain", "application/x-7z-compressed"])
          and "model/stl" in mig18 and "application/x-7z-compressed" in mig18
          and "model/stl" in mig19 and "application/x-7z-compressed" in mig19)
    check("S62-2 100MiB 三处同步（Edge 常量 / 0018 约束 / 0019 reserve_upload）",
          "104_857_600" in edge_policy and "104857600" in mig18 and "104857600" in mig19
          and "52_428_800" not in edge_policy)
    check("S62-3 model 类型：posts_type_check 与 _content_details_valid 分支",
          "'model'" in mig17 and "posts_type_check" in mig17
          and "elsif p_type = 'model' then" in mig17
          and "revoke all on function public._content_details_valid" in mig17)
    check("S62-4 前端 model wiring：类型表 / 发布分组 / 主页主行 models / 表单与详情分支",
          'model: "模型 / 3D 打印"' in app_js
          and '"model"' in app_js and 'types: ["board", "driver", "model", "tool", "other"]' in app_js
          and '{ key: "models", label: "模型"' in app_js
          and 'models: ["model"]' in app_js
          and 'type === "model"' in app_js)
    check("S62-5 accept 与提示含新格式与 100MB；头像 accept 未变",
          ".stl,.step,.stp,.iges,.igs,.3mf,.amf,.obj,.fcstd,.scad,.gcode,.7z" in app_js
          and "单个附件 ≤100 MB" in app_js
          and 'accept: ".jpg,.jpeg,.png,.webp", hidden: true' in app_js)
    check("S62-6 下载 disposition：仅图片 inline，CAD/文本/压缩一律 attachment",
          'const mode = IMAGE_MIME_TYPES.includes(mimeType) ? "inline" : "attachment";' in edge_policy)

    # S67. 第四类「其他」（type=other）
    mig20 = ""
    m20 = os.path.join(ROOT, "..", "supabase", "migrations", "0020_other_type.sql")
    if os.path.isfile(m20):
        with open(m20, "r", encoding="utf-8") as fh:
            mig20 = fh.read()
    check("S67-1 DB：posts_type_check 含 other，_content_details_valid 有 other 最简分支",
          "'other'" in mig20 and "posts_type_check" in mig20
          and "elsif p_type = 'other' then" in mig20
          and "revoke all on function public._content_details_valid" in mig20)
    check("S67-2 分色：石墨 #5a5f66 / 淡灰晕 #eceef0 / 徽章 rgba(90,95,102,.08)",
          "--graphite: #5a5f66;" in css_x
          and "--graphite-wash: #eceef0;" in css_x
          and ".feed-media.is-other {" in css_x
          and "var(--graphite-wash), transparent 55%" in css_x
          and ".media-anchor.is-other { color: var(--graphite); }" in css_x
          and ".card-flags .type-chip.is-other { color: #5a5f66; background: rgba(90, 95, 102, .08); }" in css_x
          and ".publish-type.is-other .publish-type-label { color: #5a5f66; }" in css_x
          and ".dc-kicker.is-other { color: #5a5f66; }" in css_x)
    check("S67-3 收纳盒 glyph（62px/stroke2/两 path + 把手 rect）与散落方块母题",
          "function otherGlyphNode(size, strokeWidth)" in app_js
          and '"M8 18H54V26H8Z"' in app_js and '"M12 26V50H50V26"' in app_js
          and 'rect.setAttribute("width", "12")' in app_js
          and 'rect.setAttribute("height", "5")' in app_js
          and 'rect.setAttribute("rx", "2.5")' in app_js
          and "other: [" in app_js
          and "rotate(45 64 40)" in app_js)
    check("S67-4 前端 other 枚举与页面：主行 others / 公开筛选 / 表单与详情 / 别名",
          'other: "其他"' in app_js
          and 'others: "other"' in app_js
          and '{ key: "others", label: "其他"' in app_js
          and 'others: ["other"]' in app_js
          and 'type === "other"' in app_js
          and 'post.type === "other"' in app_js)

    # S69. 工具类（type=tool）与 HTML 运行沙箱
    mig21 = ""
    mig22 = ""
    for name, key in (("0021_tool_type.sql", "21"), ("0022_tool_publish_guard.sql", "22")):
        fp = os.path.join(ROOT, "..", "supabase", "migrations", name)
        if os.path.isfile(fp):
            with open(fp, "r", encoding="utf-8") as fh:
                txt = fh.read()
            if key == "21":
                mig21 = txt
            else:
                mig22 = txt
    tool_run = ""
    trp = os.path.join(ROOT, "tool-run.html")
    if os.path.isfile(trp):
        with open(trp, "r", encoding="utf-8") as fh:
            tool_run = fh.read()
    tool_run_js = ""
    trjs = os.path.join(ROOT, "assets", "tool-run.js")
    if os.path.isfile(trjs):
        with open(trjs, "r", encoding="utf-8") as fh:
            tool_run_js = fh.read()
    tool_run_css = ""
    trcss = os.path.join(ROOT, "assets", "tool-run.css")
    if os.path.isfile(trcss):
        with open(trcss, "r", encoding="utf-8") as fh:
            tool_run_css = fh.read()
    check("S69-1 DB：tool 类型、html 白名单/2MiB、发布校验触发器",
          "'tool'" in mig21 and "attachments_html_size" in mig21
          and "'text/html'" in mig21 and "attachments_ext_matches_mime" in mig21
          and "TOOL_HTML_REQUIRED" in mig22 and "tool_post_requires_html" in mig22
          and "tool_attachment_guard" in mig22)
    check("S69-2 主站 CSP 不放宽：script-src 仍 'self' 且无 frame-src；作用域放宽只在 tool-run.html",
          "script-src 'self'" in html
          and "'unsafe-inline'" not in html
          and "frame-src" not in html
          and "script-src 'self' 'unsafe-inline'" in tool_run
          and "style-src 'self' 'unsafe-inline'" in tool_run
          and "frame-src blob: data:" in tool_run)
    check("S77-2 更多选项单箭头：文本无 ⌄，箭头只有一处（SVG）",
          '"更多选项 ⌄"' not in app_js
          and '"更多选项"' in app_js
          and "display: inline-flex;" in css_x
          and "align-items: center;" in css_x)
    check("S81-4 描述命名统一（五类型 label=描述、必填、多行、各自占位）",
          'tf("function_desc", { label: "描述", required: true, textarea: true' in app_js
          and 'listField("features", { label: "描述", required: true, placeholder: "这个驱动做什么、支持什么" })' in app_js
          and 'placeholder: "打印参数、拼接方式、注意事项"' in app_js
          and 'placeholder: "这个工具做什么、怎么用"' in app_js
          and 'placeholder: "写清楚分享内容"' in app_js
          and app_js.count('label: "描述", required: true') >= 3)
    check("S81-5 驱动减必填：平台/芯片与仓库链接选填（客户端），校验走 optText/optUrl(false)",
          'tf("platform", { label: "平台 / 芯片", maxlength: 40' in app_js
          and 'tf("repo_url", { label: "仓库链接", type: "url"' in app_js
          and 'optText("platform", 40); reqList("features", 1, 10, 60);' in app_js
          and 'optUrl("repo_url", false);' in app_js)
    check("S81-6 0025：五类型描述键必填、driver platform 放开为选填",
          (lambda m: ("function_desc" in m and "_content_string_array_ok(p_details -> 'features', 1, 10, 60)" in m
                      and "_content_text_ok(p_details ->> 'body', 1, 4000)" in m
                      and "p_details ? 'platform'" in m
                      and "-- 描述（features）必填；平台 / 芯片改为选填" in m))(open(os.path.join(ROOT, "..", "supabase", "migrations", "0025_description_required.sql"), encoding="utf-8").read()))
    check("S82-1 主页头部：h1 独立（徽章不拼进标题）、bio、meta（方向/加入年/作品主页）、统计带作品数",
          'nameRow.appendChild(el("span", {' in app_js
          and 'class: "member-badge" + (ownAccount ? " is-owner" : "")' in app_js
          and 'main.appendChild(el("p", { class: "member-bio" }, String(p.bio)));' in app_js
          and 'class: "member-meta-item is-direction"' in app_js
          and 'member-joined"' in app_js and '" 年加入"' in app_js
          and 'stats.appendChild(statCell("works", "作品", publishedWorks.length));' in app_js
          and "created_at" in ("id,nickname,avatar_attachment_id,bio,direction,homepage_url,status,created_at"))
    check("S82-2 主行 tab：6 类型 + all 默认 + 横滑 + 状态 segmented 仅 owner + 深链归一",
          'var TABS = [\n    { key: "all", label: "全部" },' in app_js
          and 'var MAX_VISIBLE_TABS = 8;' in app_js
          and "overflow-x: auto;" in css_x and "flex-wrap: nowrap;" in css_x
          and "if (ownAccount) {\n    toolbar = el(\"div\", { class: \"profile-toolbar\", id: \"profile-toolbar\" });" in app_js
          and 'role: "radiogroup", "aria-label": "内容状态"' in app_js)
    check("S82-3 作品卡片：网格 + 封面/标题/teaser/meta + 图标操作",
          "function workRow(w)" in app_js and "function workCoverNode(w)" in app_js
          and "function ownerIconActions(w)" in app_js and 'class: "icon-btn"' in app_js
          and 'class: "work-row is-" + w.type' in app_js
          and ".work-grid {" in css_x
          and "grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr));" in css_x
          and ".work-row:hover {" in css_x and "transform: translateY(-2px);" in css_x)
    check("S82-4 空态居中带 glyph；公开视角无 owner 操作与内部徽章",
          'class: "p-empty is-centered"' in app_js and 'class: "p-empty-glyph"' in app_js
          and "if (ownAccount) row.appendChild(ownerIconActions(w));" in app_js
          and 'ownAccount ? "已获批" : "成员"' in app_js
          and "if (ownAccount && w.status) meta.appendChild(statusChip(w.status));" in app_js
          and 'var toolbar = null, segButtons = {}, segCountNodes = {};' in app_js)
    check("S82-5 token 对齐：满框架宽、卡片 18 圆角与 --card-shadow、字号 14/15/13/12.5",
          ".profile-wrap { width: 100%; margin: 0; }" in css_x
          and ".profile-header-card { padding: 24px; border-radius: 18px; box-shadow: var(--card-shadow); }" in css_x
          and ".work-row-title {" in css_x and "font-size: 15px; font-weight: 600;" in css_x
          and ".work-row-teaser {" in css_x and "font-size: 13px;" in css_x)
    check("S85-1 主页白卡撑满站点框架（不再 960 窄列）",
          ".profile-wrap { width: 100%; margin: 0; }" in css_x
          and ".profile-wrap { max-width: 960px;" not in css_x
          and ".profile-content-card { padding: 0; border-radius: 18px; box-shadow: var(--card-shadow);" in css_x)
    check("S85-2 作品卡片网格 anatomy：封面 16/10 + 标题两行 clamp + teaser 单行 + meta",
          ".work-grid {" in css_x
          and "grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr));" in css_x
          and ".work-row {" in css_x and "flex-direction: column" in css_x
          and ".work-row-cover {" in css_x and "aspect-ratio: 16 / 10;" in css_x
          and ".work-row-title {" in css_x and "-webkit-line-clamp: 2;" in css_x
          and ".work-row-teaser {" in css_x and "white-space: nowrap;" in css_x
          and ".work-row-meta {" in css_x)
    check("S85-3 owner 图标操作（aria-label）+ 公开无操作 + owner 状态徽章",
          "function ownerIconActions(w)" in app_js and '"aria-label": label' in app_js
          and "if (ownAccount) row.appendChild(ownerIconActions(w));" in app_js
          and "if (ownAccount && w.status) meta.appendChild(statusChip(w.status));" in app_js
          and ".work-row-actions {" in css_x and "margin-top: auto;" in css_x)
    check("S85-4 草稿/隐藏同样走作品网格（状态 × 类型同源 listFor）",
          "function renderMain() {" in app_js
          and "var items = listFor(curTab, curStatus);" in app_js
          and "function renderWorkList(items, emptyText, emptyType) {" in app_js)
    check("S85-5 卡片 hover 微抬升 + prefers-reduced-motion 关闭位移",
          ".work-row:hover {" in css_x and "transform: translateY(-2px);" in css_x
          and "@media (prefers-reduced-motion: reduce)" in css_x
          and ".work-row:hover { transform: none; }" in css_x)
    check("S85-6 作品类型 chip 按类型取色（与封面同源）",
          ".work-row-meta .type-chip.is-board { color: var(--red-deep); background: #fbeae6; }" in css_x
          and ".work-row-meta .type-chip.is-driver { color: var(--olive-deep); background: #e8ede1; }" in css_x
          and ".work-row-meta .type-chip.is-model { color: var(--steel); background: rgba(47, 86, 102, .08); }" in css_x
          and ".work-row-meta .type-chip.is-tool { color: var(--amber); background: #f6ede0; }" in css_x
          and ".work-row-meta .type-chip.is-other { color: var(--graphite); background: rgba(90, 95, 102, .08); }" in css_x)
    check("S81-1 五类型表单无独立摘要字段（route/site 保留）",
          'var MEMBER_NO_SUMMARY = ["board", "driver", "model", "tool", "other"];' in app_js
          and 'var summary = MEMBER_NO_SUMMARY.indexOf(type) >= 0 ? null : makeField' in app_js
          and "var nodes = summary ? [title.root, summary.root] : [title.root];" in app_js
          and 'getSummary: function () { return summary ? summary.getValue() : ""; }' in app_js)
    check("S81-2 卡片 teaser 三档：details.summary → 主描述前 100 字 → 标题兜底（含省略号与两行截断）",
          "function teaserOf(row)" in app_js
          and 'var text = String(d.summary || "").trim();' in app_js
          and "if (!text) text = primaryDescOf(row)" in app_js
          and 'return text.slice(0, 100).replace(/[，。、；：,.\\s]+$/, "") + "…";' in app_js
          and "function primaryDescOf(row)" in app_js
          and "if (d.body) return String(d.body);" in app_js
          and "if (d.function_desc) return String(d.function_desc);" in app_js
          and "Array.isArray(d.features)" in app_js
          and ".feed-teaser {" in css_x and "-webkit-line-clamp: 2;" in css_x)
    check("S81-3 搜索覆盖描述：haystack 含主描述与新写摘要",
          "primaryDescOf(row)" in app_js.split("function exploreHaystack")[1][:400]
          and "d.summary" in app_js.split("function exploreHaystack")[1][:400])
    check("S80-1 发布 + 保存草稿 双按钮，发布走 postMutation(publish)",
          'publishBtn = el("button", { class: "btn btn-primary", type: "button" }, "发布")' in app_js
          and 'async function saveOnly(wantPublish, activeBtn)' in app_js
          and 'Api.postMutation(postId, "publish")' in app_js
          and 'draftBtn.className = "btn btn-ghost";' in app_js
          and 'el("div", { class: "form-actions" }, [publishBtn, draftBtn])' in app_js)
    check("S80-2 关键信息提核心：板卡 主控芯片+仓库链接；模型/其他 参考链接；标签留折叠",
          'tf("main_chip", { label: "主控芯片"' in app_js
          and 'tf("repo_url", { label: "仓库链接"' in app_js
          and "intoMore(F.board_size.root);" in app_js
          and "intoMore(F.design_notes.root);" in app_js
          and "intoMore(F.tags.root);" in app_js
          and app_js.count("intoMore(F.resource_urls.root);") == 0)
    check("S80-3 描述去重与占位区分：功能描述/设计思路、驱动环境与构建、模型/工具/其他正文",
          'placeholder: "这块板子做什么、怎么用"' in app_js
          and 'label: "设计思路"' in app_js
          and 'placeholder: "选型、布局、踩坑等设计考量"' in app_js
          and 'placeholder: "这个驱动做什么、支持什么"' in app_js
          and 'label: "环境与构建"' in app_js
          and 'placeholder: "开发环境、编译 / 烧录方式"' in app_js
          and 'placeholder: "打印参数、拼接方式、注意事项"' in app_js
          and 'placeholder: "这个工具做什么、怎么用"' in app_js
          and 'placeholder: "写清楚分享内容"' in app_js)
    check("S79-1 箭头改为内联 SVG chevron：12×12 / path / stroke 1.5 round / 类型色 / 两态旋转",
          'chev.setAttribute("viewBox", "0 0 12 12")' in app_js
          and 'chevPath.setAttribute("d", "M2.5 4.5 L6 8 L9.5 4.5")' in app_js
          and 'chevPath.setAttribute("stroke-width", "1.5")' in app_js
          and 'chevPath.setAttribute("stroke", "currentColor")' in app_js
          and 'chevPath.setAttribute("stroke-linecap", "round")' in app_js
          and 'chevPath.setAttribute("stroke-linejoin", "round")' in app_js
          and ".form-minimal .cf-more-chevron {" in css_x
          and "color: var(--field-accent);" in css_x
          and "transform-origin: center;" in css_x
          and 'content: "⌄";' not in css_x)
    check("S78-1 更多选项按钮加强：类型淡晕底 + 40% 类型色描边 + 类型色字 600 / 14px / 8px 16px",
          "background: var(--field-wash);" in css_x
          and "border: 1px solid var(--field-accent-weak);" in css_x
          and "color: var(--field-accent);" in css_x
          and "font-size: 14px;" in css_x
          and "font-weight: 600;" in css_x
          and "padding: 8px 16px;" in css_x
          and "--field-accent-weak: rgba(69, 84, 54, .4);" in css_x
          and "--field-accent-weak: rgba(139, 109, 59, .4);" in css_x
          and ".form-minimal .cf-more[open] > .cf-more-summary .cf-more-chevron { transform: rotate(180deg); }" in css_x)
    check("S77-3 展开区与核心字段可区分：3px 类型色竖条 + 16px 缩进 + 「补充信息」标签；收起即隐藏",
          'el("p", { class: "cf-more-label" }, "补充信息")' in app_js
          and ".form-minimal .cf-more-body {" in css_x
          and "border-left: 3px solid var(--field-accent);" in css_x
          and "padding: 14px 0 2px 16px;" in css_x
          and ".form-minimal .cf-more-label {" in css_x
          and "font-size: 12px;" in css_x and "color: var(--field-accent);" in css_x)
    check("S77-1 输入框/textarea 恢复实线边 + 拖拽区恢复虚线边（底色仍是 --paper-3）",
          "background: var(--paper-3);\n  border: 1px solid var(--rule-2);" in css_x
          and "border: 1.5px dashed var(--rule-2);\n  background: var(--paper-3);" in css_x
          and ".form-minimal .attach-drop.is-over," in css_x
          and "border-color: var(--field-accent);" in css_x)
    check("S76-1 单层容器：表单自身无底色/描边/投影/圆角，字段直接坐在外层 .card 上",
          ".form-minimal {" in css_x
          and "background: none;" in css_x
          and "box-shadow: none;" in css_x
          and "border-radius: 0;" in css_x
          and "border: 0;" in css_x
          and "padding: 0;" in css_x
          and "form form-minimal field-accent-" in app_js
          and "card(f)" in app_js)
    check("S75-1 统一顺序：图片置顶 → 核心字段 → 文件入口 → 更多选项 → 按钮",
          "[images.root].concat(form.nodes)" in app_js
          and app_js.count("[attachments.root, form.moreNode, errSlot]") >= 2
          and app_js.count("coreEdit.concat(tailEdit)") >= 1
          and "MEMBER_TYPES_NEW" in app_js and "MEMBER_TYPES_EDIT" in app_js)
    check("S75-2 嵌套只由容器层负责：字段实线边 + 拖拽区虚线边，表单自身零容器样式",
          "background: var(--paper-3);\n  border: 1px solid var(--rule-2);" in css_x
          and "border: 1.5px dashed var(--rule-2);" in css_x
          and "background: none;\n  border: 0;\n  border-radius: 0;\n  padding: 0;\n  box-shadow: none;" in css_x)
    check("S75-3 三层对比：页面暖纸 / 卡纯白 / 字段浅填充",
          "--bg: #f2ebdf;" in css_x and "--card: #ffffff;" in css_x and "--paper-3: #f6f1e7;" in css_x
          and "background: var(--card);" in css_x and "background: var(--paper-3);" in css_x)
    check("S75-4 更多选项为胶囊按钮（箭头旋转）+ 次按钮描边",
          ".form-minimal .cf-more > summary {" in css_x
          and "border-radius: 999px;" in css_x
          and "transition: transform .18s ease;" in css_x
          and ".form-minimal .cf-more[open] > .cf-more-summary .cf-more-chevron { transform: rotate(180deg); }" in css_x
          and ".form-minimal .form-actions .btn-ghost," in css_x)
    check("S75-5 必填红星用站点红 + 标题权重提升",
          ".form-minimal .field > label .req { color: var(--red);" in css_x
          and ".form-minimal .field.is-title input { font-size: 20px; font-weight: 600;" in css_x
          and 'title.root.classList.add("is-title");' in app_js)
    check("S75-6 缩略图常显 × 与点击语义（封面预览 / 非封面设主图）",
          'class: "image-remove", type: "button"' in app_js
          and "openLightbox([item.url], 0, \"封面预览\")" in app_js
          and "items.unshift(moved);" in app_js
          and "ev.stopPropagation();" in app_js)
    check("S74-1 两入口：图片在前（JPG/PNG/WebP ≤9）、文件在后（14 档或 html）",
          "function imageSection(" in app_js and "function attachmentSection(" in app_js
          and "\"data-entry\": \"image\"" in app_js and "\"data-entry\": \"file\"" in app_js
          and 'accept: ".jpg,.jpeg,.png,.webp"' in app_js
          and "图片最多 9 张" in app_js
          and "图片入口仅支持 JPG/PNG/WebP" in app_js
          and "JPG/PNG/WebP · 最多 9 张 · 第一张为封面" in app_js
          and "常见图片 / 文档 / 工程文件 · 单个 ≤100MB" in app_js)
    check("S74-2 缩略图网格 + 封面标签 + 点非封面设主图 + 常显 × 删除",
          ".image-grid" in css_x and "minmax(96px, 1fr)" in css_x and "object-fit: cover" in css_x
          and ".image-cover-badge" in css_x and ".image-remove" in css_x
          and "设为主图" in app_js and 'aria-label": "删除这张图片"' in app_js
          and "items.unshift(moved)" in app_js and "openLightbox([item.url], 0, \"封面预览\")" in app_js)
    check("S74-3 文件入口拒图片：上行提示",
          'toast("图片请用上方图片入口")' in app_js or "图片请用上方图片入口" in app_js)
    check("S74-4 0024：details.image_ids 有序 uuid 数组（1–9），仅成员作品类型接受",
          (lambda m: ("_content_uuid_array_ok" in m and "image_ids" in m
                      and "p_max integer" in m
                      and m.count("image_ids") >= 3))(open(os.path.join(ROOT, "..", "supabase", "migrations", "0024_post_image_ids.sql"), encoding="utf-8").read()))
    check("S74-5 卡片封面分支：有图用 img，无图保留类型色占位",
          "function coverImageNode(" in app_js
          and 'el("img", { class: "feed-cover"' in app_js
          and "exploreMediaAnchor(row.type, row.id)" in app_js
          and ".feed-media .feed-cover" in css_x)
    check("S74-6 详情图集：置顶（正文前）、hero contain 420/260、thumbs 64、roving ←/→/Home/End + 灯箱",
          "function postGallery(" in app_js and "function openLightbox(" in app_js
          and "max-height: 420px" in css_x and "max-height: 260px" in css_x
          and "object-fit: contain" in css_x
          and "width: 64px" in css_x and "height: 64px" in css_x
          and 'ev.key === "ArrowRight"' in app_js and 'ev.key === "ArrowLeft"' in app_js
          and 'ev.key === "Home"' in app_js and 'ev.key === "End"' in app_js
          and "tabIndex = idx === i ? 0 : -1" in app_js
          and "gallery-thumb.is-active" in css_x
          and "aria-modal" in app_js and "lightbox-count" in app_js
          and 'ev.key === "Escape"' in app_js and "if (ev.target === wrap) close();" in app_js
          and "trigger.focus({ preventScroll: true })" in app_js)
    # S113. 富文本详情 + explore/wiki 页头收口（rich-detail v1.0 §2/§3/§7/§9/§13）
    md_js = read("assets/js/v111/markdown.js") if exists("assets/js/v111/markdown.js") else ""
    ts_md_path = os.path.join(ROOT, "..", "supabase", "functions", "_shared", "markdown.ts")
    sql_0031_path = os.path.join(ROOT, "..", "supabase", "migrations", "0031_rich_detail_backend.sql")
    ts_md = open(ts_md_path, encoding="utf-8").read() if os.path.isfile(ts_md_path) else ""
    sql_0031 = open(sql_0031_path, encoding="utf-8").read() if os.path.isfile(sql_0031_path) else ""
    check("S113-1 markdown.js 存在且无 innerHTML/outerHTML/insertAdjacentHTML/document.write，文本走 createTextNode",
          bool(md_js)
          and all(x not in md_js for x in (".innerHTML", ".outerHTML", "insertAdjacentHTML(", "document.write("))
          and "createTextNode" in md_js
          and "export function renderMarkdown(" in md_js
          and "export function plainSummary(" in md_js
          and "export var MD_LIMITS" in md_js)
    check("S113-2 MD_LIMITS 与 Edge/DB 同口径（8000/10/9/120/400/32768 + 颜色/语言白名单三处一致）",
          "bodyChars: 8000" in md_js and "links: 10" in md_js and "images: 9" in md_js
          and "blocks: 120" in md_js and "lines: 400" in md_js and "detailsBytes: 32768" in md_js
          and "MD_MAX_BODY_CHARS = 8000" in ts_md and "MD_MAX_LINKS = 10" in ts_md
          and "MD_MAX_IMAGES = 9" in ts_md and "MD_MAX_BLOCKS = 120" in ts_md
          and "MD_MAX_LINES = 400" in ts_md and "MD_DETAILS_MAX_BYTES = 32768" in ts_md
          and "char_length(p_body) > 8000" in sql_0031 and "pg_column_size(details) <= 32768" in sql_0031
          and "v_blocks > 120" in sql_0031 and "v_lines, 1), 0) > 400" in sql_0031
          and '["accent", "muted", "warn", "ok", "code"]' in md_js
          and '["accent", "muted", "warn", "ok", "code"]' in ts_md
          and "in ('accent','muted','warn','ok','code')" in sql_0031
          and '["", "c", "cpp", "py", "js", "bash", "text", "ini"]' in md_js
          and '["", "c", "cpp", "py", "js", "bash", "text", "ini"]' in ts_md
          and "in ('c','cpp','py','js','bash','text','ini')" in sql_0031)
    contract = read("../docs/contracts/rich-detail.md")
    sql_0032 = read("../supabase/migrations/0032_markdown_validation_alignment.sql")
    sql_010 = read("../supabase/tests/010_markdown_validation_alignment_checks.sql")
    budgets = [
        ("`details.body`", 8000, "bodyChars", "MD_MAX_BODY_CHARS", "char_length(p_body) > 8000", sql_0032),
        ("`details` 字节", 32768, "detailsBytes", "MD_DETAILS_MAX_BYTES", "pg_column_size(details) <= 32768", sql_0031),
        ("链接", 10, "links", "MD_MAX_LINKS", "v_links > 10", sql_0032),
        ("插图", 9, "images", "MD_MAX_IMAGES", "v_images > 9", sql_0032),
        ("块", 120, "blocks", "MD_MAX_BLOCKS", "v_blocks > 120", sql_0032),
        ("行", 400, "lines", "MD_MAX_LINES", "v_lines, 1), 0) > 400", sql_0032),
    ]
    for field, limit, client_name, edge_name, sql_limit, sql in budgets:
        rule = next((line for line in contract.splitlines() if line.startswith("| " + field)
                     and re.search(rf"(?<!\d){limit}(?!\d)", line)), "")
        check(f"S114-budget-{client_name} 契约 / 客户端 / Edge / DB：{limit}",
              bool(rule) and f"{client_name}: {limit}" in md_js
              and f"{edge_name} = {limit}" in ts_md and sql_limit in sql)

    cases = {
        "color_mismatch": ("开闭使用同一 token", "v_open_token is distinct from v_token", "openColor !== token", "false"),
        "color_siblings": ("可有多个独立区间", "v_open_token := null", 'openColor = ""', "true"),
        "fence_over_budget": ("围栏开头计 1 块", "v_blocks > 120", "blocks > MD_MAX_BLOCKS", "false"),
    }
    for name, (rule, sql_rule, ts_rule, expected) in cases.items():
        check(f"S114-alignment-{name} 契约 / Edge / DB 用例",
              rule in contract and sql_rule in sql_0032 and ts_rule in ts_md
              and re.search(rf"\('{name}', [^\n]+, {expected}\)", sql_010) is not None)
    check("S114-editor 预览复用原渲染器、选择只接收 ready 图片、错误按行定位",
          "renderMarkdown(input.value" in app_js and "imageUrlFor(id)" in app_js
          and "attachments.readyImages()" in app_js and "editor.selectLine(markdown.line)" in app_js
          and "new Set(readyImages.keys())" in app_js and "setRangeText(" in app_js)
    check("S114-DB 010 调用两个只读函数并检查显式 revoke",
          "begin read only;" in sql_010 and "public._content_markdown_ok(test_record.body)" in sql_010
          and "public._content_markdown_body_ok(test_record.body, 1)" in sql_010
          and "from anon, authenticated, service_role;" in sql_0032
          and "from public;" in sql_0032)
    check("S113-3 图集置顶：detail.js 先挂 #gallery 再挂 .detail-body（正文在正文之后）",
          "article.appendChild(gallery)" in app_js and "article.appendChild(bodySec)" in app_js
          and app_js.index("article.appendChild(gallery)") < app_js.index("article.appendChild(bodySec)")
          and "postGallery(imageIds, post.title, { onOpenAt:" in app_js
          and "renderMarkdown(bodyText" in app_js)
    check("S113-4 rail 附件下载列表：格式徽章 + 文件名 + fmtBytes + 下载；tool HTML 保留「运行」",
          'class: "rail-files", id: "rail-attachments"' in app_js
          and "rail-file-name" in app_js and "rail-file-meta" in app_js
          and "fmtBytes(a.size_bytes)" in app_js
          and "MIME_LABEL[a.mime_type]" in app_js
          and "downloadAttachment(a, dl)" in app_js
          and 'href: toolRunUrl(post.id) }, "运行"' in app_js)
    check("S113-5 explore 页头几何：padding-top 28、搜索行第一，h1 15px/600/mr12、focus-visible 焦点环、filter-bar 间距 14",
          ".explore-head { padding-top: 28px; }" in css_x
          and ".filter-bar {" in css_x and "margin-top: 14px;" in css_x.split(".filter-bar {")[1].split("}")[0]
          and ".explore-head .explore-search-row h1 { flex: none; margin: 0 12px 0 0; font-size: 15px; font-weight: 600;" in css_x
          and ".explore-head h1:focus-visible { outline: 2px solid var(--red);" in css_x)
    check("S113-6 wiki 页头：padding-top 24、无 .wiki-sub",
          ".wiki-head { padding-top: 24px; }" in css_x and "wiki-sub" not in css_x and "wiki-sub" not in app_js)
    check("S113-7 死 CSS 清单已删（eyebrow/eyebrow-dot/explore-head-top/explore-head-text/explore-sub/explore-sub-link/wiki-sub）",
          all(x not in css_x for x in (".eyebrow", ".eyebrow-dot", ".explore-head-top", ".explore-head-text", ".explore-sub", ".wiki-sub")))
    check("S113-8 360 搜索行两行换行（h1+stat 行 1、搜索整行；首卡 top 断言由探针覆盖）",
          ".explore-head .explore-search-row h1 { order: 1; }" in css_x
          and ".explore-search-row .search-box { order: 3; flex-basis: 100%; }" in css_x
          and ".explore-search-row .explore-stat { order: 2; }" in css_x)
    check("S113-9 列表角标：.feed-badges + 0 不渲染 + aria-label「N 张图片 / N 个附件」",
          'class: "feed-badges"' in app_js
          and 'class: "feed-badge is-image", "aria-label": imgN + " 张图片"' in app_js
          and 'class: "feed-badge is-attach", "aria-label": attN + " 个附件"' in app_js
          and "if (imgN > 0 || attN > 0)" in app_js
          and ".feed-badges {" in css_x and ".feed-badge.is-image {" in css_x and ".feed-badge.is-attach {" in css_x)

    check("S73-1 极简表单结构与站点配色：白卡容器、16px 输入、去帮助小字、类型色聚焦",
          ".form-minimal {" in css_x and "max-width: 680px" in css_x
          and "background: var(--card);" in css_x and "border-radius: 18px" in css_x
          and "padding: 24px;" in css_x and "box-shadow: var(--card-shadow);" in css_x
          and "font-size: 16px;" in css_x and "min-height: 120px" in css_x
          and "background: var(--paper-3);" in css_x
          and "box-shadow: 0 0 0 3px var(--field-wash);" in css_x
          and ".form-minimal .hint," in css_x and "display: none;" in css_x
          and ".form-minimal.field-accent-tool { --field-accent: var(--amber);" in css_x
          and ".form-minimal .form-actions .btn-primary" in css_x and "background: var(--red);" in css_x)
    check("S73-2 更多选项折叠：details/summary、有值自动展开、字段分组",
          'class: "cf-more"' in app_js and 'class: "cf-more-summary"' in app_js
          and "更多选项" in app_js and "intoMore(" in app_js
          and "if (hasValue) more.open = true;" in app_js
          and 'MEMBER_TYPES = ["board", "driver", "model", "tool", "other"]' in app_js
          and "form form-minimal field-accent-" in app_js)
    check("S73-3 上传区：拖拽区、单行提示、类型色行、× 移除、无 14 格式长墙",
          'class: "attach-drop"' in app_js and "或拖拽到此处" in app_js
          and "常见图片 / 文档 / 工程文件 · 单个 ≤100MB" in app_js
          and "HTML 文件 · ≤2MB" in app_js
          and "支持 JPG / PNG / WebP / PDF / ZIP / STL / STEP / IGES / 3MF / AMF / OBJ / FCStd / SCAD / G-code / 7Z，单个 ≤100 MB" not in app_js
          and "dragenter" in app_js and "is-over" in app_js
          and 'class: "attach-remove"' in app_js)
    check("S72-1 类型选择弹窗：五类 colored 卡的类型色/竖条/glyph 与工具·其他描述",
          ".publish-type.is-board.is-colored { border-left-color: var(--red-deep); }" in css_x
          and ".publish-type.is-driver.is-colored { border-left-color: var(--olive-deep); }" in css_x
          and ".publish-type.is-model.is-colored { border-left-color: var(--steel); }" in css_x
          and ".publish-type.is-tool.is-colored { border-left-color: var(--amber); }" in css_x
          and ".publish-type.is-other.is-colored { border-left-color: var(--graphite); }" in css_x
          and ".publish-type.is-tool.is-colored:hover { background: #f6ede0;" in css_x
          and ".publish-type.is-other.is-colored:hover { background: #eceef0;" in css_x
          and ".publish-type.is-colored .publish-type-label { font-weight: 600; }" in css_x
          and "function publishTypeGlyph(type)" in app_js
          and "function modelGlyphNode(" in app_js and "function toolGlyphNode(size)" in app_js
          and "分享自己写的小工具，上传一个 HTML 文件，大家即可在线使用。" in app_js
          and "分享教程、经验、求助、资料与社团事务等。" in app_js)
    check("S72-2 滚动锁与遮罩关闭：body overflow 锁定 + 按实际变宽补偿 + 委托式遮罩/Esc 关闭",
          "function lockScroll()" in app_js and 'body.style.overflow = "hidden";' in app_js
          and "if (grow > 0) body.style.paddingRight = grow + \"px\";" in app_js
          and "function unlockScroll()" in app_js
          and 'document.addEventListener("close", onDialogClosed, true);' in app_js
          and 'document.addEventListener("cancel", onDialogCancel, true);' in app_js
          and 'if (ev.key !== "Escape") return;' in app_js
          and 'if (!node || node.id !== "dlg" || !node.open || !pressedOnBackdrop) return;' in app_js
          and "new MutationObserver" in app_js
          and "lockScroll();" in app_js and "unlockScroll();" in app_js)
    check("S71-1 上传四者一致：accept / 客户端校验 / 拒绝 toast / 帮助文案 = 14 档 + html",
          "var UPLOAD_MIME = [" in app_js
          and '"model/stl", "application/step", "model/iges", "model/3mf", "application/x-amf"' in app_js
          and '"model/obj", "application/x-freecad", "text/plain", "application/x-7z-compressed"' in app_js
          and 'var TOOL_MIME = "text/html";' in app_js
          and '"不支持的文件类型：支持 " + UPLOAD_MIME_TEXT' in app_js
          and "仅支持 JPG / PNG / WebP / PDF / ZIP" not in app_js
          and "工具帖需要 1 个 HTML 文件（≤2MB）" in app_js)
    check("S71-2 tool 分支：accept=.html、单文件、2 MiB 上限、提示文案一致",
          "accept: toolPost" in app_js and '".html"' in app_js
          and "multiple: !toolPost" in app_js
          and "MAX_HTML_BYTES = 2097152" in app_js
          and "forTool ? MAX_HTML_BYTES : MAX_UPLOAD_BYTES" in app_js)
    check("S71-3 下载开关已取消：前端 / Edge / 迁移均无 allow_download",
          "allow_download" not in app_js
          and "allow_download" not in tool_run_js
          and "allow_download" not in open(os.path.join(ROOT, "..", "supabase", "functions", "attachment-download-url", "index.ts"), encoding="utf-8").read()
          and not os.path.isfile(os.path.join(ROOT, "..", "supabase", "migrations", "0023_tool_allow_download.sql")))
    check("S70-1 tool-run.html：最小脚本/样式引用 + 沙箱属性白名单（禁 same-origin/popups/top-navigation）",
          f"tool-run.js?v={asset_v}" in tool_run and f"tool-run.css?v={asset_v}" in tool_run
          and "allow-same-origin" not in tool_run and "allow-popups" not in tool_run
          and "allow-top-navigation" not in tool_run
          and "allow-scripts allow-forms allow-modals allow-downloads" in tool_run_js
          and '"工具运行沙箱"' in tool_run_js)
    check("S70-2 tool-run.js 代码纪律：消息只认自帧、blob 加载、2 MiB 上限、无 innerHTML 赋值",
          "e.source !== frame.contentWindow" in tool_run_js
          and "createObjectURL" in tool_run_js
          and "MAX_HTML_BYTES = 2 * 1024 * 1024" in tool_run_js
          and ".innerHTML =" not in tool_run_js)
    check("S69-3 五类分色/徽章与工具视觉 token",
          "--amber: #b06a1f;" in css_x and "--amber-wash: #f6ede0;" in css_x
          and ".feed-media.is-tool {" in css_x
          and ".media-anchor.is-tool { color: var(--amber); }" in css_x
          and ".card-flags .type-chip.is-tool { color: #b06a1f; background: rgba(176, 106, 31, .08); }" in css_x
          and ".publish-type.is-tool .publish-type-label { color: #b06a1f; }" in css_x
          and ".dc-kicker.is-tool { color: #b06a1f; }" in css_x)
    check("S69-4 扳手 glyph 与洞洞板点阵母题",
          "function toolGlyphNode(size)" in app_js
          and "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77" in app_js
          and 'path.setAttribute("transform", "translate(7 7) scale(2)")' in app_js
          and "tool: [" in app_js and 'hash("tool|"' not in app_js
          and "16 + c * 24, 15 + r * 20, 1.8" in app_js
          and "8 + c * 20, 10 + r * 18, 1.6" in app_js
          and "20 + c * 28, 22 + r * 24, 2.0" in app_js)
    check("S69-5 SPA 不再内嵌运行页：无 tool-serve 依赖，运行页交给 tool-run.html",
          "toolServeUrl" not in app_js
          and "tool-run-frame" not in app_js
          and "min-height: 72vh" in tool_run_css)
    check("S69-6 前端 tool 枚举与发布校验文案",
          'tool: "工具"' in app_js and 'tools: "tool"' in app_js
          and '{ key: "tools", label: "工具"' in app_js
          and 'tools: ["tool"]' in app_js
          and "工具帖需要 1 个 HTML 文件" in app_js
          and "TOOL_HTML_REQUIRED" in open(os.path.join(ROOT, "assets", "api.js"), encoding="utf-8").read())
    check("S69-7 Edge 侧不再有 tool-serve（网关降级，已废弃）",
          not os.path.isdir(os.path.join(ROOT, "..", "supabase", "functions", "tool-serve")))

    # V. 版本口径一致性：index 六处 / tool-run 三处 / app.js 工具深链 &v 同值
    #    期望值一律从文件解析（asset_v），本检查不硬编码具体版本号；登记点位见 maintenance §D
    v_index = re.findall(r"\?v=(\d+)", html)
    v_tool_run = re.findall(r"\?v=(\d+)", tool_run)
    v_app_js = re.findall(r"[?&]v=(\d+)", app_js)
    check("V1 资源版本口径统一：index 5 处 + css 分段 %d 处 + tool-run 三处 + app.js 深链 &v 同值"
          % len(CSS_SEGMENTS),
          bool(asset_v)
          and len(v_index) == 5 + len(CSS_SEGMENTS) and set(v_index) == {asset_v}
          and len(v_tool_run) == 3 and set(v_tool_run) == {asset_v}
          and len(v_app_js) >= 1 and set(v_app_js) == {asset_v},
          f"index={sorted(set(v_index))}/{len(v_index)} tool-run={sorted(set(v_tool_run))}/{len(v_tool_run)} "
          f"app.js={sorted(set(v_app_js))}/{len(v_app_js)}（应为同一值）")
    check("V2 app.js 工具深链形态稳定：tool-run.html?post=<id>&v=<版本>",
          'return "tool-run.html?post=" + encodeURIComponent(postId) + "&v=' in app_js)

    # S97. CSS 按域分段（2026-12-02：community.css 3336 行 → assets/css/ 17 段）
    #     拆法：按原文件连续行区间切分、不重排；段序 == index.html link 序 == 级联序。
    #     这里的断言只校验「结构与行守恒」，级联等价的观测量由 browser_stub_probe 的
    #     frame_360/1440/2550（版心几何）与全量 DOM/style 断言承担。
    link_order = re.findall(r"assets/css/([a-z0-9-]+)\.css\?v=\d+", html)
    seg_exists = [n for n in CSS_SEGMENTS if exists(css_path(n))]
    seg_nonempty = [n for n in seg_exists if len(read_css_segment(n).strip()) > 0]
    check("S97-1 段清单齐：index.html 的 css link 顺序 == CSS_SEGMENTS，且单文件 community.css 已退场",
          link_order == CSS_SEGMENTS
          and len(CSS_SEGMENTS) == CSS_SEG_TOTAL
          and len(seg_exists) == len(CSS_SEGMENTS)
          and len(seg_nonempty) == len(CSS_SEGMENTS)
          and not os.path.isfile(os.path.join(ROOT, "assets", "community.css")),
          f"link={link_order} 存在={len(seg_exists)}/{len(CSS_SEGMENTS)}")

    seg_meta = []
    meta_ok = True
    for idx, name in enumerate(CSS_SEGMENTS, 1):
        src = read_css_segment(name)
        m = re.match(r"/\* >>> 段 (\d+)/(\d+) · ([a-z0-9-]+) · 原 community\.css L(\d+)–L(\d+)（(\d+) 行，未重排） >>> \*/", src)
        if not m:
            meta_ok = False
            seg_meta.append(None)
            continue
        num, total, sname, a, b, ln = (int(m.group(1)), int(m.group(2)), m.group(3),
                                       int(m.group(4)), int(m.group(5)), int(m.group(6)))
        body_lines = len(src.split("\n")) - 1 - 2  # 去掉段头 2 行与末尾空元素
        seg_meta.append((num, total, sname, a, b, ln, body_lines))
        if (num != idx or total != len(CSS_SEGMENTS) or sname != name
                or ln != b - a + 1 or body_lines != ln):
            meta_ok = False
    contiguous = meta_ok
    if meta_ok:
        for i, me in enumerate(seg_meta):
            if me[3] != (1 if i == 0 else seg_meta[i - 1][4] + 1):
                contiguous = False
                break
        if seg_meta[-1][4] != sum(me[6] for me in seg_meta):
            contiguous = False
    check("S97-2 行守恒：段头区间首尾相接覆盖 1..N，声明行数 == 实际行数，Σ 行数 == N",
          contiguous,
          f"meta={[me[:6] if me else None for me in seg_meta]}")

    sel_seg = {}
    for idx, name in enumerate(CSS_SEGMENTS):
        for sel in css_top_level_selectors(css_segment_body(name)):
            sel_seg.setdefault(sel, []).append(idx)
    dup_sels = {s: v for s, v in sel_seg.items() if len(v) > 1}
    bad_order = {s: v for s, v in dup_sels.items() if v != sorted(v)}
    check("S97-3 跨段重复选择器无倒序覆盖（重复定义按段序递增，等于原文件出现顺序）",
          not bad_order,
          f"重复选择器 {len(dup_sels)} 个，倒序 {list(bad_order)[:5]}")

    unbalanced = [n for n in CSS_SEGMENTS if not css_braces_balanced(css_segment_body(n))]
    check("S97-4 @media/@supports/@keyframes 整块落在单段内（各段括号配平，无跨段拆断）",
          all(css_braces_balanced(css_segment_body(n)) for n in CSS_SEGMENTS),
          f"未配平段={unbalanced}")

    font_segs = [n for n in CSS_SEGMENTS if "../../../assets/title-sc.ttf" in read_css_segment(n)]
    check("S97-5 字体资产相对路径按 assets/css/ 层级（仅 base 段，1 处）",
          font_segs == ["base"] and read_css().count("../../../assets/title-sc.ttf") == 1,
          f"font_segs={font_segs}")

    imported = [n for n in CSS_SEGMENTS if "@import" in read_css_segment(n)]
    check("S97-6 各段无 @import（link 顺序即入口，段间不做 css 内部串接）",
          not imported and read("index.html").count('rel="stylesheet"') == len(CSS_SEGMENTS),
          f"含 @import 的段={imported}")

    # S97-7：段头注释必须是「每行一个行尾 */」——族描述里出现 `*` + `/` 会提前终止块注释，
    #   让紧随其后的规则被 CSS 解析器吞掉（2026-12-02 实测：home.css 的 `.hero` 因 `.hero*/.float-tag` 丢规则）
    header_bad = []
    for name in CSS_SEGMENTS:
        head = read_css_segment(name).split("\n")[:2]
        for ln in head:
            if ln.count("*/") != 1 or not ln.rstrip().endswith("*/"):
                header_bad.append(f"{name}: {ln.strip()[:50]}")
        if "*" in head[1].rstrip()[2:-2]:  # 去掉开头 `/*` 与行尾 `*/` 后再查
            header_bad.append(f"{name}: 族描述含 `*`")
    check("S97-7 段头注释不提前终止（族描述不含 `*`，每行只有一个行尾 */）",
          not header_bad, str(header_bad[:3]))

    # S89 我的资料弹窗改版 + 头像超限自动压缩 + 消息层级
    avatar_block = read_module("media")
    thumb_css = css_x.split(".dlg::-webkit-scrollbar-thumb {")[1].split("}")[0] if ".dlg::-webkit-scrollbar-thumb {" in css_x else ""
    check("S89-1 头像 >2MB 客户端压缩：长边 1024 + 质量阶梯 + 尺寸阶梯，压后仍超限判失败",
          "var AVATAR_LONG_EDGE = 1024;" in app_js
          and "var AVATAR_QUALITY_STEPS = [0.9, 0.8, 0.7, 0.6, 0.5];" in app_js
          and "var AVATAR_EDGE_STEPS = [AVATAR_LONG_EDGE, 896, 768, 640, 512];" in app_js
          and "function compressAvatarFile(file, mime)" in app_js
          and "out.size > MAX_AVATAR_BYTES" in app_js)
    check("S89-2 头像选择路径：超限先压缩、格式/压缩失败走头像区内联错误（不靠全局 toast）",
          "compressAvatarFile(file, v.mime).then(" in app_js
          and 'msg: "头像只支持 JPG / PNG / WebP 图片。"' in avatar_block
          and "setAvatarError(v.msg)" in avatar_block
          and "setAvatarError(\"图片超过 2 MB，压缩失败或压缩后仍超限" in avatar_block
          and 'class: "avatar-error"' in app_js
          and "toast(v.msg)" not in avatar_block
          and "validateUploadFile(file, true)" in avatar_block)
    check("S89-3 压缩解码与编码边界：EXIF 摆正、<img> 回退、JPEG 补白底、toBlob 异步",
          'imageOrientation: "from-image"' in app_js
          and "new Image()" in app_js
          and 'ctx.fillStyle = "#ffffff";' in app_js
          and "canvas.toBlob(" in app_js
          and "createImageBitmap" in app_js)
    check("S89-4 dialog 滚动槽圆角：细轨 + 透明槽 + 胶囊滑块（WebKit 定制不被标准属性顶掉）",
          ".dlg { scrollbar-width: thin; scrollbar-color:" in css_x
          and "@supports selector(::-webkit-scrollbar) {" in css_x
          and ".dlg { scrollbar-width: auto; scrollbar-color: auto; }" in css_x
          and ".dlg::-webkit-scrollbar {" in css_x
          and ".dlg::-webkit-scrollbar-track { background: transparent;" in css_x
          and "border-radius: 999px;" in thumb_css
          and "background-clip: padding-box;" in thumb_css)
    check("S89-5 消息层高于 dialog：toast 提为 manual popover（top layer）+ 抵消 UA 居中",
          'toastEl.setAttribute("popover", "manual")' in app_js
          and "toastEl.showPopover()" in app_js
          and "toastEl.hidePopover()" in app_js
          and ".toast[popover] {" in css_x
          and "inset: auto auto 28px 50%;" in css_x)
    check("S89-6 我的资料弹窗布局与文案：紧凑头像区、主次按钮同排、删解释性小字",
          'class: "form form-profile"' in app_js
          and "onCancel: function () { try { dlg.close();" in app_js
          and 'openDialog("我的资料", [built.root], [])' in app_js
          and "此表单仅更新公开资料列" not in app_js
          and "保存后自动替换旧头像" not in app_js
          and ".dlg .form-profile .avatar-edit {" in css_x
          and ".dlg-foot:empty { display: none; }" in css_x)

    # S90 对话框基座：锁背景滚动零跳动 + 遮罩关闭按「按下落点 + 松开落点」双判定
    lock_block = app_js.split("function lockScroll()")[1].split("function unlockScroll()")[0] if "function lockScroll()" in app_js else ""
    unlock_block = app_js.split("function unlockScroll()")[1].split("function onDialogClosed")[0] if "function unlockScroll()" in app_js else ""
    press_block = app_js.split("function noteDialogPress(ev)")[1].split("function openDialog(")[0] if "function noteDialogPress(ev)" in app_js else ""
    probe_src = read("tests/browser_stub_probe.mjs") if exists("tests/browser_stub_probe.mjs") else ""
    check("S90-1 锁滚动补偿按内容区实际变宽（不再用 innerWidth - clientWidth，避免推左半根滚动条）",
          "var before = body.getBoundingClientRect().width;" in lock_block
          and 'body.style.overflow = "hidden";' in lock_block
          and "var grow = Math.round(body.getBoundingClientRect().width - before);" in lock_block
          and "if (grow > 0) body.style.paddingRight" in lock_block
          and "innerWidth - document.documentElement.clientWidth" not in lock_block)
    check("S90-2 滚动条槽常驻：html scrollbar-gutter: stable（锁滚动不改布局宽度）",
          "html { color-scheme: light; scroll-behavior: smooth; scrollbar-gutter: stable; }" in css_x)
    check("S90-3 关弹窗还原：unlockScroll 同时清 overflow 与 paddingRight",
          'document.body.style.overflow = "";' in unlock_block
          and 'document.body.style.paddingRight = "";' in unlock_block)
    check("S90-4 遮罩关闭先记按下落点：pointerdown/mousedown 且要求落在框外",
          'document.addEventListener("pointerdown", noteDialogPress, true);' in app_js
          and 'document.addEventListener("mousedown", noteDialogPress, true);' in app_js
          and "dlgPressOnBackdrop = onBackdrop;" in press_block
          and "ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom" in press_block)
    check("S90-5 点外关闭保留，但要求按下+松开都不在框内（拖出/外→内不误关）",
          "if (!node || node.id !== \"dlg\" || !node.open || !pressedOnBackdrop) return;" in press_block
          and "dlgPressOnBackdrop = false;" in press_block
          and "if (!outside) return;" in press_block
          and "try { node.close(); } catch (_) { /* ignore */ }" in press_block
          and "var inside = ev.clientX >=" not in app_js)
    check("S90-6 probe 遮罩用例按真实指针序列（pointerdown/mousedown + click），含内→外/外→内负例",
          "pressBackdrop(d);" in probe_src
          and "publish_dialog_drag_out_keeps_open" in probe_src
          and "publish_dialog_outside_press_inside_release_keeps_open" in probe_src)

    # S91 成员主页大改版：单卡四块 / 6 主 tab + 状态 segmented / 资源分享面板 / 计数口径 / 键盘 / 溢出
    check("S91-1 计数口径：当前状态 ∩ 类型，「全部」= Σ 五类（owner 与公开同源 listFor）",
          "function tabTypes(key) { return key === \"all\" ? WORK_TYPES : (TAB_TYPES[key] || []); }" in app_js
          and "function listFor(key, status) {" in app_js
          and "return statusWorks(status).filter(function (x) { return types.indexOf(x.type) >= 0; });" in app_js
          and "TABS.forEach(function (t) { if (countNodes[t.key]) countNodes[t.key].textContent = String(countFor(t.key, curStatus)); });" in app_js and "function countFor(key, status) {" in app_js)
    check("S91-2 状态 segmented 仅 owner 渲染、radiogroup 语义、计数=当前主行类型 ∩ 该状态",
          'if (ownAccount) {\n    toolbar = el("div", { class: "profile-toolbar", id: "profile-toolbar" });' in app_js
          and 'role: "radio", "data-status": s' in app_js
          and '"aria-checked": s === curStatus ? "true" : "false"' in app_js
          and "if (ownAccount) STATUS_KEYS.forEach(function (s) { segCountNodes[s].textContent = String(countFor(curTab, s)); });" in app_js
          and "toolbar ? [tabsRow, toolbar, panel, resPanel] : [tabsRow, panel, resPanel]" not in app_js
          and 'var contentCard = el("div", { class: "page-card profile-content-card" }, [contentTabsRow, worksPane, resPanel]);' in app_js
          and "if (toolbar) worksPane.appendChild(toolbar);" in app_js)
    check("S91-3 内容 tab（S111）：作品 / 资源分享两个平级 tab + 分组标题 + 行改用共享 row.js",
          'id: "profile-content-tabs", role: "tablist", "aria-label": "主页内容"' in app_js
          and '"data-content-tab": t.key' in app_js
          and 'el("h3", { class: "res-share-sub" }, "学习路线")' in app_js
          and 'el("h3", { class: "res-share-sub" }, "网站推荐")' in app_js
          and 'id: "res-share"' in app_js
          and "resourceRow(shareVM" in app_js)
    check("S91-4 作品主页链接双视角：有 homepage_url 才渲染、文字「作品主页」、meta 用「·」分隔",
          "if (p.homepage_url) {" in app_js
          and 'var hpLink = safeLink(p.homepage_url, "作品主页");' in app_js
          and 'el("span", { class: "member-meta-sep", "aria-hidden": "true" }, "·")' in app_js
          and ".member-meta-link { color: var(--red-deep); text-decoration: none; }" in css_x)
    check("S91-5 主行溢出机制：>8 项收进「更多」（aria-haspopup/菜单/折叠选中提示）",
          "var MAX_VISIBLE_TABS = 8;" in app_js
          and "TABS.length > MAX_VISIBLE_TABS ? TABS.slice(0, MAX_VISIBLE_TABS - 1) : TABS" in app_js
          and '"aria-haspopup": "menu", "aria-expanded": "false"' in app_js
          and 'role: "menu", id: "tabs-more-menu"' in app_js
          and 'moreBtn.textContent = folded ? "更多 · " + folded.label : "更多";' in app_js
          and ".tabs-more-menu {" in css_x)
    check("S91-6 键盘：tablist ←/→/Home/End + aria-controls；segmented radiogroup 方向键",
          'b.setAttribute("aria-controls", "profile-panel");' in app_js
          and 'if (ev.key === "ArrowRight") next = Math.min(TABS.length - 1, idx + 1);' in app_js
          and 'else if (ev.key === "Home") next = 0;' in app_js
          and 'else if (ev.key === "End") next = TABS.length - 1;' in app_js
          and 'if (ev.key === "ArrowRight" || ev.key === "ArrowDown") to = Math.min(STATUS_KEYS.length - 1, idx + 1);' in app_js)
    check("S91-7 360 兜底：类型行横滑 + 右缘 24px 渐隐（mask-image）+ 可点击箭头",
          "mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent);" in css_x
          and ".tabs-arrow {" in css_x
          and 'id: "tabs-arrow", "aria-label": "向右滚动类型"' in app_js
          and "tabsRow.classList.toggle(\"is-scrollable\", max > 4);" in app_js)
    check("S91-8 命名统一：TYPE_LABEL/发布表单 site=网站推荐；wiki「工具与站点」保留（混官方工具，口径不同）",
          'site: "网站推荐"' in app_js
          and 'site: { label: "网站推荐", desc: "推荐值得收藏的网站或在线工具。" }' in app_js
          and "工具与站点" in app_js
          and '"好网站"' not in app_js)

    # S92 前端双环境（dev/prod）：config.js hostname 判定 + CSP 双域 + prod 原值不动
    check("S92-1 config.js 本地 hostname 判定（127.0.0.1/localhost/::1 → dev）",
          'var isLocal = host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";' in cfg
          and "env: isLocal ? \"dev\" : \"prod\"" in cfg)
    check("S92-2 prod 两个原值逐字保留（URL + publishable key 未被改写）",
          '"https://dlveuxllnuydzlpmzcqn.supabase.co"' in prod_block
          and '"sb_publishable_hr4Ek7d4n35dv4Qgs9n1oQ_lrsif8kX"' in prod_block)
    check("S92-3 CSP 双域：index.html 与 tool-run.html 都放行 dev/prod 项目域与两个 OSS 桶",
          set(conn_m.group(1).split()) == {"'self'", dev_url, prod_url, dev_bucket, prod_bucket}
          and set(tool_conn_m.group(1).split()) == {"'self'", dev_url, prod_url, dev_bucket, prod_bucket}
          and set(re.search(r"img-src\s+([^;]+)", csp_val).group(1).split()) == {"'self'", "blob:", dev_bucket, prod_bucket}
          and set(tool_img_m.group(1).split()) == {"'self'", "blob:", dev_bucket, prod_bucket})
    check("S92-4 两环境 key 均为 sb_publishable_ 前缀且互不相同（config 内无 legacy JWT 残留）",
          bool(re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]{10,}", dev_key))
          and bool(re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]{10,}", prod_key))
          and dev_key != prod_key and "eyJ" not in cfg,
          "dev key 不是 publishable 或仍残留 legacy JWT")
    check("S92-5 读取方式未变：api.js/tool-run.js 仍读 window.COMMUNITY_CONFIG 的两个平铺字段",
          'var cfg = window.COMMUNITY_CONFIG || {};' in api
          and 'var url = typeof cfg.supabaseUrl === "string" ? cfg.supabaseUrl.trim() : "";' in api
          and 'var key = typeof cfg.supabaseAnonKey === "string" ? cfg.supabaseAnonKey.trim() : "";' in api
          and 'var cfg = window.COMMUNITY_CONFIG || {};' in read("assets/tool-run.js")
          and 'var BASE = String(cfg.supabaseUrl || "").replace(/\\/$/, "");' in read("assets/tool-run.js"))

    # S94 服务端分页 / 计数 / 搜索（T34：公开 20 / 本人 100 截断）
    mig27_path = os.path.join(ROOT, "..", "supabase", "migrations", "0027_list_pagination.sql")
    mig27 = ""
    if os.path.exists(mig27_path):
        with open(mig27_path, encoding="utf-8") as fh:
            mig27 = fh.read()
    check("S94-1 迁移 0027：6 个 RPC + 键集索引 + limit 夹紧 + down 路径",
          "create or replace function public.posts_list_published(" in mig27
          and "create or replace function public.posts_list_mine(" in mig27
          and "create or replace function public.posts_counts_published(" in mig27
          and "create or replace function public.posts_counts_mine(" in mig27
          and "create or replace function public.posts_count_published(" in mig27
          and "create or replace function public.posts_count_mine(" in mig27
          and "posts_published_keyset_idx" in mig27 and "posts_updated_keyset_idx" in mig27
          and "least(coalesce(p_limit, 20), 50)" in mig27 and "least(coalesce(p_limit, 20), 100)" in mig27
          and "security invoker" in mig27 and "回滚（down）" in mig27)
    check("S94-2 api.js 走 RPC：limit 前端夹紧 + p_types 多类型 + 键集游标",
          "async function listPublishedPage(opts)" in api and "async function listMyPostsPage(opts)" in api
          and "var limit = Math.min(Math.max(opts.limit || 20, 1), 50);" in api
          and "var limit = Math.min(Math.max(opts.limit || 20, 1), 100);" in api
          and "p_cursor_published: opts.cursor ? opts.cursor.ts : null" in api
          and "p_cursor_updated: opts.cursor ? opts.cursor.ts : null" in api
          and "p_types: opts.types || null" in api)
    check("S94-3 资源库首屏走分页 RPC（route/site 两路 + p_sort）+ 加载更多",
          'Api.listPublishedPage({ type: "route", limit: WIKI_PAGE, q: q || undefined, sort: wikiSortArg(sort) })' in app_js
          and 'Api.listPublishedPage({ type: "site", limit: WIKI_PAGE, q: q || undefined, sort: wikiSortArg(sort) })' in app_js
          and 'Api.listPublishedPage({ type: "route", limit: WIKI_PAGE, q: q || undefined, cursor: wikiCache.routesCursor, sort: sort })' in app_js
          and 'createLoadMoreController({' in app_js)
    check("S94-4 计数来自服务端矩阵（状态∩类型；全部=Σ类型；资源面板同源）",
          "var countsP = ownAccount ? Api.myPostCounts() : Api.publishedTypeCounts({ authorId: id });" in app_js
          and "function countFor(key, status) {" in app_js
          and "serverCounts.byStatus[status]" in app_js and "serverCounts.byType[t]" in app_js
          and "function shareCountTotal() {" in app_js
          and "contentCountNodes.share.textContent = String(shareCountTotal())" in app_js)
    check("S94-5 搜索走服务端（p_q + 多词 AND 由 0030 后端处理）；官方本地过滤同 token 规则",
          'p_q: opts.q ? String(opts.q).trim() || null : null' in api
          and 'function tokenize(q) { return String(q || "").toLowerCase().split(/\s+/).filter(Boolean); }' in app_js
          and "wikiMatch" in app_js and "loadWikiMembers(q, sort)" in app_js)
    check("S94-6 旧截断退场：列表不再靠单次 limit 拉全量",
          "Api.listPublished({ limit: 6 })" not in app_js
          and "Api.listPublished({ type: \"route\", limit: EXPLORE_LIMIT })" not in app_js
          and "exploreCache.full" not in app_js
          and "仅加载最近" not in app_js)

    # S95 加载更多不得重渲染视图头（用户验收发现的回归）
    # R5+ 拆分后函数体可能跨模块、缩进不同：用括号配平切函数体，不再依赖固定缩进。
    def fn_body(name):
        if name not in app_js:
            return ""
        i = app_js.index(name)
        b = app_js.index("{", i)
        depth = 0
        j = b
        quote = None
        in_block = False
        while j < len(app_js):
            c = app_js[j]
            if in_block:
                if c == "*" and app_js[j + 1:j + 2] == "/":
                    in_block = False
                    j += 2
                    continue
                j += 1
                continue
            if quote:
                if c == "\\":
                    j += 2
                    continue
                if c == quote:
                    quote = None
                j += 1
                continue
            if c == "/" and app_js[j + 1:j + 2] == "*":
                in_block = True
                j += 2
                continue
            if c == "/" and app_js[j + 1:j + 2] == "/":
                nl = app_js.find("\n", j)
                j = len(app_js) if nl < 0 else nl
                continue
            if c in "\"'":
                quote = c
                j += 1
                continue
            if c == "{":
                depth += 1
            elif c == "}":
                depth -= 1
                if depth == 0:
                    j += 1
                    break
            j += 1
        return app_js[b:j]

    explore_more = fn_body("function loadMoreExplore(done)")
    works_more = fn_body("function loadMoreWorks(done)")
    share_more = fn_body("function loadMoreShare(done)")
    wiki_more = fn_body("function loadMoreWiki(done)")
    append_works = fn_body("function appendMoreWorks(newRows)")
    append_share = fn_body("function appendMoreShare()")
    append_wiki = fn_body("function appendMoreWiki()")
    check("S95-1 探索加载更多只重绘列表（不得调用整页 renderExplore）",
          "loadMoreExplore(function () { renderExplore(); })" not in app_js
          and "renderExplore()" not in explore_more
          and "explorePaint()" not in explore_more)
    check("S95-2 成员主页加载更多只更新 panel/resBody（不得重渲染 renderUser）",
          "appendMoreWorks(r.data.rows)" in works_more and "appendMoreShare()" in share_more
          and "renderUser()" not in works_more and "renderUser()" not in share_more
          and "onRoute()" not in works_more and "onRoute()" not in share_more)
    check("S95-3 资源库加载更多只重绘 panel（loadMoreWiki(paint)）",
          "appendMoreWiki()" in app_js and "loadMoreWiki(paint)" not in app_js
          and app_js.count("renderWiki()") == 2)  # R5 起路由表存引用而非调用，整页渲染调用点少 1
    check("S95-4 页面级渲染调用总数不变（加载更多不再触发整页渲染）",
          app_js.count("renderExplore()") == 2 and app_js.count("renderWiki()") == 2
          and app_js.count("renderUser()") == 1
          and "renderExplore()" not in explore_more)

    # S105：三条 load-more 路径「仅追加」契约（用户验收回归：整视图重渲染）
    check("S105-1 探索：新卡 insertBefore 到 moreBox 之前，不 clear feed",
          "feedEl.insertBefore(exploreCard(row, res2.tokens, i), moreBox);" in app_js
          and "if (renderedIds[row.id]) return;" in app_js
          and "clear(feedEl)" not in explore_more
          and "loadMoreExplore(function (ok)" in app_js)
    check("S105-2 成员主页：作品/分享都只 appendChild 新行 + more 行交给控制器",
          "appendChild(workRow(w));" in app_js
          and "rl.appendChild(shareRow(r, true, i++));" in app_js
          and "sl.appendChild(shareRow(s, false, sl.children.length));" in app_js
          and "profileWorksMore.mount();" in app_js and "profileShareMore.mount();" in app_js)
    check("S105-3 资源库：按分组/列表 appendChild 新成员行，不重画 panel",
          "box.appendChild(resourceRow(r, { index: box.children.length, tokens: tokens" in app_js
          and "list.appendChild(rowNode(r, i));" in app_js
          and "function appendMoreWiki() {" in app_js
          and "clear(panel)" not in app_js.split("function appendMoreWiki() {")[1].split("function syncHash")[0])
    check("S105-4 四条加载更多失败时保留已有列表（真实结果 ok=false，可重试）",
          "if (!ok) { if (done) done(false); return; }" in app_js          # 探索
          and "if (!r.ok) { if (done) done(false); return; }" in works_more  # 成员主页作品
          and "failed += 1;" in share_more and "if (done) done(failed === 0);" in share_more  # 成员主页资源
          and "failed += 1;" in wiki_more and "if (done) done(failed === 0);" in wiki_more)    # 资源库

    # S106：加载更多控制器骨架 + 探索单路径自动加载（自动哨兵 + 按钮兜底；成员主页/资源库下一轮接）
    base_js = read_module("base")
    explore_js = read_module("explore")
    controller = fn_body("export function createLoadMoreController(o)")
    explore_more = fn_body("export function loadMoreExplore(done)")
    check("S106-1 控制器骨架：AUTO_PAGE_CAP=5 / rootMargin 200px / 零高哨兵 / 按钮兜底 / IO 不可用降级",
          "export var AUTO_PAGE_CAP = 5;" in base_js
          and "export var LOAD_MORE_ROOT_MARGIN = \"200px\";" in base_js
          and "export function createLoadMoreController(o) {" in base_js
          and 'sentinel = el("div", { class: "load-more-sentinel", "data-load-more-sentinel": "", "aria-hidden": "true" });' in base_js
          and 'btn.addEventListener("click", function () { run(false); });' in controller
          and "io = new IntersectionObserver(onIntersect, { rootMargin: rootMargin });" in controller
          and 'if (typeof IntersectionObserver !== "function") { setState("fallback"); return; }' in controller
          and 'rowTag: "li",' in app_js and 'rowClass: "feed-more",' in app_js,
          "base 控制器骨架缺失")
    check("S106-2 单飞与重挂载：mount 先 disconnect / IO 回调微任务合并 / 首挂延迟一帧再 observe（无帧时定时器兜底）/ 代次失效",
          controller.count("disconnect();") >= 3
          and "queued = true;" in controller and "queueMicrotask(runSoon)" in controller
          and "if (typeof requestAnimationFrame === \"function\") requestAnimationFrame(observe);" in controller
          and "setTimeout(observe, 32);" in controller
          and "mine !== gen" in controller
          and "if (en && en.target === sentinel && en.isIntersecting) requestAuto();" in controller,
          "单飞/重挂载保护缺失")
    check("S106-3 失败态与在途锁分离：失败停自动、按钮「重试加载」可点、手动成功恢复自动并重置预算",
          'var retryLabel = opts.retryLabel || "重试加载";' in controller
          and "if (isAuto && (failed || autoPaused)) return;" in controller
          and "failed = true;" in controller and "if (btn) { btn.disabled = false; btn.textContent = retryLabel; }" in controller
          and "if (!isAuto) { autoCount = 0; autoPaused = false; failed = false; }" in controller
          and "if (disposed || ended || loading || !btn) return;" in controller,
          "失败态/在途锁未分离")
    check("S106-4 连发上限与末页收口：自动满 5 页暂停、手动重置、hasMore=false 移除哨兵+按钮并断开",
          "if (autoCount >= cap) autoPaused = true;" in controller
          and "if (!opts.hasMore()) { end(); return; }" in controller
          and 'setState("ended");' in controller
          and controller.count("if (row && row.parentNode) row.parentNode.removeChild(row);") >= 2,
          "上限/末页收口缺失")
    check("S106-5 探索接入：hasMore 读 exploreCache、只 insertBefore 到 more 行前、重绘先 dispose、路由离开由 main 断开",
          "hasMore: function () { return !!exploreCache.hasMore; }," in app_js
          and "var moreBox = more.row();" in app_js
          and "feedEl.insertBefore(exploreCard(row, res2.tokens, i), moreBox);" in app_js
          and "more.mount();" in app_js and "exploreLoadMore = more;" in app_js
          and "disposeExploreLoadMore();\n    var cur = exploreParams();" in app_js
          and "disposeExploreLoadMore();" in app_js.split('onRouteLeave: function (route) {')[-1],
          "探索接入片段缺失")
    check("S106-6 探索 loadMore 结果口径：异常折成 ok:false、loadingMore 复位、换筛选时旧结果丢弃、在途只排队不误报失败",
          ".catch(function () { return { ok: false }; })" in explore_more
          and "exploreCache.loadingMore = false;" in explore_more
          and "if (r.ok && exploreCache.key === key)" in explore_more
          and "exploreMoreWaiters.push(done)" in explore_more
          and "var waiters = exploreMoreWaiters;" in explore_more)

    # S107：把同一控制器接入其余三路径（成员主页作品/资源、资源库浏览态+搜索态分组）
    profile_js = read_module("profile")
    wiki_js = read_module("wiki")
    check("S107-1 成员主页作品：hasMore = 服务端 hasMore ∩ 当前 tab 行数；重绘先 dispose，失败 ok=false",
          "hasMore: function () { return !!(pageState.works.hasMore && listFor(curTab, curStatus).length); }" in app_js
          and "function renderMain() {\n    disposeWorksMore();" in app_js
          and "profileWorksMore.mount();" in app_js
          and "if (!r.ok) { if (done) done(false); return; }" in works_more)
    check("S107-2 成员主页资源：两路子请求真实结果（任一失败 ok=false）、行交给控制器（不再重建 more 行）",
          "failed += 1;" in share_more and "if (done) done(failed === 0);" in share_more
          and "hasMore: function () { return (pageState.routes.hasMore || pageState.sites.hasMore) && !!(shareRoutes.length || shareSites.length); }" in app_js
          and "function renderShare() {\n    disposeShareMore();" in app_js
          and "profileShareMore.mount();" in app_js
          and "moreRow(" not in profile_js and "refreshMoreRow" not in profile_js)
    check("S107-3 资源库：浏览态分组与搜索态分组共用控制器，loadMoreWiki 真实子请求结果 + 异常折 ok=false",
          "function mountMore() {" in app_js and app_js.count("mountMore();") == 2
          and "hasMore: function () { return !!(wikiCache.routesMore || wikiCache.sitesMore); }" in app_js
          and "failed += 1;" in app_js and "if (done) done(failed === 0);" in app_js
          and "function paint(opts) {" in app_js and "disposeWikiLoadMore();" in app_js)
    check("S107-4 分组追加：缺组时新建并按组序插位（不劈段）、组计数按容器行数更新、不重建 panel",
          'sec = makeGroup(key, []);' in app_js
          and "if (anchor) panel.insertBefore(sec, anchor);" in app_js
      and "else if (more) panel.insertBefore(sec, more);" in app_js
      and "else panel.appendChild(sec);" in app_js
          and 'if (n) n.textContent = String(box.children.length);' in app_js
          and "clear(panel)" not in app_js.split("function appendMoreWiki() {")[1].split("function syncHash")[0])
    check("S107-5 路由离开统一 dispose 三处加载更多控制器（不新增第三个钩子）",
          "disposeExploreLoadMore();" in app_js.split('onRouteLeave: function (route) {')[-1]
          and "disposeProfileLoadMore();" in app_js.split('onRouteLeave: function (route) {')[-1]
          and "disposeWikiLoadMore();" in app_js.split('onRouteLeave: function (route) {')[-1]
          and "export function disposeProfileLoadMore()" in profile_js
          and "export function disposeWikiLoadMore()" in wiki_js)
    check("S107-6 more 行沿用既有 .btn-row .load-more-row 结构（CSS 零改动）；哨兵排在按钮之后不顶开按钮",
          app_js.count('rowClass: "btn-row load-more-row",') == 3
          and "row.appendChild(btn);\n    row.appendChild(sentinel);" in app_js)
    # S110：资源库一次到位（共享行 / 计数 / 搜索 / 排序 / src / 返回恢复 / 命名与死代码）
    check("S110-1 行组件 row.js 只 import base（叶子），导出四项 + resourceNote；wiki/profile 共用",
          'import { DIFF_LABEL, absDateLabel, el, firstLineOf, fmtRelativeDate, highlightInto, svgIcon } from "./base.js";' in app_js
          and "export function resourceRow(" in app_js and "export function rowKindLabel(" in app_js
          and "export function rowTags(" in app_js and "export function rowMetaLine(" in app_js
          and "export function resourceNote(" in app_js
          and app_js.count('from "./row.js"') == 2)
    check("S110-2 计数/排序/会话：RPC 计数缓存 + p_sort 两态 + wikiSession 返回恢复",
          'Api.publishedTypeCounts({ types: ["route", "site"] })' in app_js
          and "export var wikiCounts" in app_js and "export var wikiSession" in app_js
          and "noteWikiScroll(" in app_js and "markWikiList(" in app_js
          and 'p_sort: sort' in api and 'sort === "updated" ? "updated_at" : "published_at"' in api
          and 'var wsort = wsortRaw === "updated" ? "updated" : "";' in app_js)
    check("S110-3 搜索：debounce 200ms + seq 防乱序 + 官方本地同 token 规则；搜索态保留筛选",
          "var debouncedSearch = debounce(runSearch, 200);" in app_js
          and "if (mySeq !== searchSeq || state.route !== \"/wiki\") return;" in app_js
          and "function tokenize(q) { return String(q || \"\").toLowerCase().split(/\\s+/).filter(Boolean); }" in app_js
          and 'siteFilters.hidden = tab !== "sites";' in app_js and "renderSrcChips();" in app_js)
    check("S110-4 命名与死代码：wikiTabLabel 删除、resourceNote 有调用点、首页入口「工具与站点」",
          "wikiTabLabel" not in app_js and "resourceNote(r.item)" in app_js
          and "网站与工具" not in html and "工具与站点" in html
          and "网站推荐" in app_js)
    check("S110-5 行组件共享：资源库与主页资源分享面板都走 resourceRow",
          'import { resourceRow } from "./row.js";' in app_js
          and "resourceRow(shareVM" in app_js and "resourceRow(r, { index: i, tokens: tokens" in app_js)

    # S111：成员主页内容区两个平级 tab（作品 / 资源分享），详情返回来源 tab
    content_tab_defs = re.findall(r'\{ key: "([a-z]+)", label: "([^"]+)", panel: "profile-([a-z]+)-pane" \}', app_js)
    check("S111-1 内容 tab：作品 / 资源分享两个平级 tab + 服务端计数徽章 + 独立 pane（aria-controls）",
          content_tab_defs == [("works", "作品", "works"), ("share", "资源分享", "share")]
          and 'id: "profile-content-tabs", role: "tablist", "aria-label": "主页内容"' in app_js
          and 'id: "profile-content-tab-" + t.key, "data-content-tab": t.key,' in app_js
          and 'contentCountNodes.works.textContent = String(countFor("all", curStatus));' in app_js
          and 'contentCountNodes.share.textContent = String(shareCountTotal());' in app_js
          and 'id: "profile-works-pane", role: "tabpanel"' in app_js
          and 'id: "res-share", role: "tabpanel"' in app_js)
    check("S111-2 深链：?tab=share 直达资源分享；作品 tab 沿用类型 ?tab=；owner status 保留；切 tab pushState",
          'if (curContent === "share") parts.push("tab=share");' in app_js
          and 'else if (curTab !== "all") parts.push("tab=" + encodeURIComponent(curTab));' in app_js
          and 'if (ownAccount && curStatus !== "published") parts.push("status=" + encodeURIComponent(curStatus));' in app_js
          and 'if (push) history.pushState(null, "", want); else history.replaceState(null, "", want);' in app_js
          and 'var U_TABS = ["", "works", "share", "all", "boards", "drivers", "models", "tools", "others", "drafts", "routes", "sites"];' in app_js)
    check("S111-3 切 tab：各 tab 独立控制器（切走 dispose、切回重建）+ 只换内容区不整页 render",
          'if (curContent === "share") { disposeWorksMore(); renderShare(); }' in app_js
          and 'else { disposeShareMore(); renderMain(); }' in app_js
          and 'function syncContentPanes() {' in app_js
          and 'worksPane.hidden = shareOn;' in app_js and 'resPanel.hidden = !shareOn;' in app_js
          and 'function selectContentTab(key) {' in app_js
          and app_js.count("renderUser()") == 1)
    check("S111-4 内容 tab 键盘：←/→/Home/End + roving tabindex（a11y 基线）",
          'contentTablist.addEventListener("keydown", function (ev) {' in app_js
          and 'if (ev.key === "ArrowRight") next = Math.min(CONTENT_TABS.length - 1, idx + 1);' in app_js
          and 'contentButtons[CONTENT_TABS[next].key].focus();' in app_js
          and 'b.tabIndex = on ? 0 : -1;' in app_js)
    check("S111-5 详情返回来源 tab：主页行点击记 hash、详情一次性消费并「返回主页」",
          'noteProfileSource(hashFor());' in app_js
          and 'export var profileSession = { listHash: "" };' in app_js
          and 'export function noteProfileSource(hash) {' in app_js
          and 'export function takeProfileSource() {' in app_js
          and 'var profileBack = takeProfileSource();' in app_js
          and 'var backLabel = profileBack ? "返回主页" : detailBackLabel(post.type);' in app_js)
    check("S111-6 文案：内容 tab 仅「作品」「资源分享」两项，计数徽章为 tab-n（无解释性小字）",
          len(content_tab_defs) == 2
          and 'class: "tab-n", id: "profile-content-count-" + t.key' in app_js
          and content_tab_defs[0][1] == "作品" and content_tab_defs[1][1] == "资源分享")

    # S100 治理：举报 / 申诉（0028 + 四 Edge 函数 + 前端三入口）
    detail_js = read_module("detail")
    profile_js = read_module("profile")
    admin_js = read_module("admin")
    api_js = read("assets/api.js")
    report_dialog = fn_body("export function openReportDialog(")
    appeal_dialog = fn_body("export function openAppealDialog(")
    check("S100-1 详情页举报入口：帖 + 评论，原因枚举 4 项、补充 ≤200、提交走 report-create",
          'id: "report-post"' in detail_js
          and 'openReportDialog("post", post.id, reportPost)' in detail_js
          and 'openReportDialog("comment", commentId, rep)' in detail_js
          and "if (canComment && !mine) {" in detail_js
          and "if (canComment && post.author_id !== state.user.id) {" in detail_js
          and '{ value: "spam", label: "垃圾广告" }' in detail_js
          and '{ value: "plagiarism", label: "抄袭搬运" }' in detail_js
          and '{ value: "inappropriate", label: "不当内容" }' in detail_js
          and '{ value: "other", label: "其他" }' in detail_js
          and 'id: "report-reason"' in detail_js
          and 'id: "report-detail", label: "补充说明", textarea: true, rows: 3, maxlength: 200' in detail_js
          and "Api.reportCreate(targetType, targetId, reason.getValue(), text)" in detail_js,
          "detail.js 举报入口/弹窗片段缺失")
    check("S100-2 owner 被隐藏内容申诉入口：两处行操作 + 理由必填 ≤500 + 提交走 appeal-create",
          'act("申诉", { onclick: function () { openAppealDialog("post", p.id); } })' in profile_js
          and 'iconBtn("info", "申诉", function () { openAppealDialog("post", w.id); })' in profile_js
          and 'id: "appeal-reason", label: "申诉理由", textarea: true, rows: 4,' in profile_js
          and "maxlength: 500, required: true" in profile_js
          and "Api.appealCreate(targetType, targetId, text)" in profile_js,
          "profile.js 申诉入口/弹窗片段缺失")
    check("S100-3 管理台「举报/申诉」tab：列表（状态筛选/分页）+ 处理弹窗 + 计数看板",
          'adminTabBtn("reports", "举报/申诉")' in admin_js
          and 'adminState.reports = { kind: "report", status: "pending", page: 0, rows: [], hasMore: false }' in admin_js
          and "renderAdminReportsPanel" in admin_js
          and "loadAdminReports" in admin_js
          and 'Api.adminRead(st.kind === "report" ? "reports" : "appeals"' in admin_js
          and "Api.reportReview(row.id, action, text)" in admin_js
          and "Api.appealReview(row.id, action, text)" in admin_js
          and "驳回举报" in admin_js and "确认违规并隐藏" in admin_js
          and "驳回申诉" in admin_js and "通过并恢复" in admin_js
          and "reports_pending" in admin_js and "appeals_pending" in admin_js
          and "待处理举报" in admin_js and "待处理申诉" in admin_js,
          "admin.js 举报/申诉 tab 片段缺失")
    check("S100-4 api.js 四个治理封装：统一 callFunction + 导出，前端不直连 RPC/表",
          'function reportCreate(' in api_js
          and 'return callFunction("report-create", {' in api_js
          and 'function reportReview(' in api_js
          and 'return callFunction("report-review", {' in api_js
          and 'function appealCreate(' in api_js
          and 'return callFunction("appeal-create", {' in api_js
          and 'function appealReview(' in api_js
          and 'return callFunction("appeal-review", {' in api_js
          and "reportCreate: reportCreate," in api_js
          and "reportReview: reportReview," in api_js
          and "appealCreate: appealCreate," in api_js
          and "appealReview: appealReview," in api_js
          and "from(\"reports\")" not in api_js
          and "from(\"appeals\")" not in api_js,
          "api.js 治理封装缺失或出现直连表查询")
    check("S100-5 §C.1 文案：举报/申诉弹窗只有字段标签，无解释性小字/提示句",
          bool(report_dialog) and bool(appeal_dialog)
          and "hint:" not in report_dialog and "hint:" not in appeal_dialog
          and "说明：\\ufeff" not in report_dialog
          and "请填写" not in report_dialog and "请填写" not in appeal_dialog
          and 'label: "原因"' in report_dialog
          and 'openDialog(targetType === "post" ? "举报内容" : "举报评论"' in report_dialog
          and 'openDialog("申诉", [reason.root, errSlot], [cancel, ok], trigger)' in appeal_dialog,
          "举报/申诉弹窗出现解释性文案或字段标签缺失")
    check("S100-6 处理弹窗双动作同屏且复用 openDialog（Esc/回焦口径一致）",
          "[cancel, dismiss, uphold]" in admin_js
          and "[cancel, reject, approve]" in admin_js
          and 'adminDialog("处理举报"' in admin_js
          and 'adminDialog("处理申诉"' in admin_js
          and "admin-report-note" in admin_js and "admin-appeal-note" in admin_js)
    core_js = read_module("core")
    check("S100-7 管理台深链白名单含 reports（#/admin?tab=reports 不被回写为 #/admin）",
          'aTab !== "accounts" && aTab !== "content" && aTab !== "reports"' in core_js)

    failed = [n for n, ok, _ in RESULTS if not ok]
    total = len(RESULTS)
    print(f"合计 {total} 项，通过 {total - len(failed)}，失败 {len(failed)}。")
    if failed:
        print("失败项：")
        for n in failed:
            print("  - " + n)
        return 1
    print("全部静态检查通过。")
    return 0


if __name__ == "__main__":
    sys.exit(main())






