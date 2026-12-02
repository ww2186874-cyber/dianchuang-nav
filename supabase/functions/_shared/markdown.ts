// 电创导航 · 成员社区 Edge Functions
// _shared/markdown.ts —— 富文本正文（Markdown 子集）预校验（纯逻辑，无 I/O）。
// 依据：S112（task-58）、docs/contracts/rich-detail.md §2/§5。
//
// 口径与 DB 的 public._content_markdown_ok() **逐条对齐**（DB 仍是权威）：
//   * body ≤ 8000 字；details 字节预算 ≤ 32768（由调用方用字节数检查）；
//   * 段落 / h2–h4 / 无序·有序列表 / 引用 / 代码围栏（行首 ```lang，lang 白名单）；
//   * 行内：加粗 **x**、斜体 *x*、行内代码 `x`、链接 [t](https://…)、
//     插图 ![alt](attachment:<uuid>)、颜色 {token}…{/token}（白名单、单行配对、不嵌套）；
//   * 原始 HTML（`<`）与行内 `>` 禁止；`>` 仅允许引用行首；围栏内不做行内解析；
//   * 链接 ≤10、插图 ≤9、块 ≤120、行 ≤400。
// 说明：本函数只返回检查结论；具体错误码由调用方统一映射（Edge 里是 VALIDATION_FAILED）。

export const MD_MAX_BODY_CHARS = 8000;
export const MD_MAX_LINKS = 10;
export const MD_MAX_IMAGES = 9;
export const MD_MAX_BLOCKS = 120;
export const MD_MAX_LINES = 400;
export const MD_DETAILS_MAX_BYTES = 32768;

export const MD_COLOR_TOKENS = ["accent", "muted", "warn", "ok", "code"] as const;
export const MD_FENCE_LANGS = ["", "c", "cpp", "py", "js", "bash", "text", "ini"] as const;

const IMAGE_REF_RE =
  /!\[[^\]\n]{0,100}\]\(attachment:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\)/g;
const LINK_RE = /\[[^\]\n]{0,120}\]\(([^)\n]*)\)/g;
const COLOR_RE = /\{(\/?)([a-z][a-z0-9-]*)\}/g;

export type MarkdownFieldIssue =
  | "MD_TOO_LONG"
  | "MD_TOO_MANY_LINES"
  | "MD_RAW_HTML"
  | "MD_BAD_FENCE"
  | "MD_UNCLOSED_FENCE"
  | "MD_TOO_MANY_BLOCKS"
  | "MD_TOO_MANY_IMAGES"
  | "MD_TOO_MANY_LINKS"
  | "MD_BAD_LINK"
  | "MD_BAD_IMAGE_TARGET"
  | "MD_MALFORMED_LINK"
  | "MD_BAD_COLOR"
  | "MD_COLOR_UNBALANCED";

export interface MarkdownCheckResult {
  ok: boolean;
  issue: MarkdownFieldIssue | null;
  links: number;
  images: number;
}

function countGlobal(text: string, re: RegExp): number {
  re.lastIndex = 0;
  let n = 0;
  while (re.exec(text) !== null) n += 1;
  return n;
}

export function checkMarkdownBody(body: unknown): MarkdownCheckResult {
  const out: MarkdownCheckResult = { ok: true, issue: null, links: 0, images: 0 };
  if (typeof body !== "string") return out;
  if (body.length > MD_MAX_BODY_CHARS) return { ...out, ok: false, issue: "MD_TOO_LONG" };
  if (body.includes("<")) return { ...out, ok: false, issue: "MD_RAW_HTML" };

  const lines = body.split("\n");
  if (lines.length > MD_MAX_LINES) return { ...out, ok: false, issue: "MD_TOO_MANY_LINES" };

  let inFence = false;
  let blocks = 0;
  let links = 0;
  let images = 0;

  for (const line of lines) {
    if (inFence) {
      if (/^```[ \t]*$/.test(line)) inFence = false;
      continue;
    }
    const open = line.match(/^```([a-z]*)[ \t]*$/);
    if (open) {
      if (!(MD_FENCE_LANGS as readonly string[]).includes(open[1])) {
        return { ...out, ok: false, issue: "MD_BAD_FENCE" };
      }
      inFence = true;
      blocks += 1;
      continue;
    }
    if (line.includes(">") && !/^[ \t]*> /.test(line)) {
      return { ...out, ok: false, issue: "MD_RAW_HTML" };
    }
    if (/^(#{2,4} |[-*] |[0-9]{1,3}\. |[ \t]*> )/.test(line)) blocks += 1;
    if (blocks > MD_MAX_BLOCKS) return { ...out, ok: false, issue: "MD_TOO_MANY_BLOCKS" };

    images += countGlobal(line, IMAGE_REF_RE);
    if (images > MD_MAX_IMAGES) return { ...out, ok: false, issue: "MD_TOO_MANY_IMAGES" };

    let rest = line.replace(new RegExp(IMAGE_REF_RE.source, "g"), "");
    for (const m of rest.matchAll(new RegExp(LINK_RE.source, "g"))) {
      const target = m[1] ?? "";
      if (!/^https:\/\/[^\s<>"()]+$/.test(target)) {
        return { ...out, ok: false, issue: "MD_BAD_LINK" };
      }
      links += 1;
      if (links > MD_MAX_LINKS) return { ...out, ok: false, issue: "MD_TOO_MANY_LINKS" };
    }
    rest = rest.replace(new RegExp(LINK_RE.source, "g"), "");
    if (rest.includes("](")) {
      return { ...out, ok: false, issue: "MD_MALFORMED_LINK" };
    }

    let openColors = 0;
    for (const m of line.matchAll(new RegExp(COLOR_RE.source, "g"))) {
      const closing = m[1] === "/";
      const token = m[2] ?? "";
      if (!(MD_COLOR_TOKENS as readonly string[]).includes(token)) {
        return { ...out, ok: false, issue: "MD_BAD_COLOR" };
      }
      if (!closing) {
        openColors += 1;
        if (openColors > 1) return { ...out, ok: false, issue: "MD_BAD_COLOR" };
      } else {
        if (openColors === 0) return { ...out, ok: false, issue: "MD_COLOR_UNBALANCED" };
        openColors -= 1;
      }
    }
    if (openColors !== 0) return { ...out, ok: false, issue: "MD_COLOR_UNBALANCED" };
  }

  if (inFence) return { ...out, ok: false, issue: "MD_UNCLOSED_FENCE" };
  return { ok: true, issue: null, links, images };
}

export function isMarkdownBodyValid(body: unknown): boolean {
  return checkMarkdownBody(body).ok;
}

/** details 字节预算（UTF-8，含 JSON 结构）+ body 语法；供 post-update-published 预校验。 */
export function checkMarkdownDetails(details: Record<string, unknown>): MarkdownCheckResult {
  const size = new TextEncoder().encode(JSON.stringify(details)).length;
  if (size > MD_DETAILS_MAX_BYTES) {
    return { ok: false, issue: "MD_TOO_LONG", links: 0, images: 0 };
  }
  return checkMarkdownBody(details.body);
}