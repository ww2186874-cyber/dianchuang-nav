// 电创导航 · 成员社区 前端模块：markdown（富文本子集渲染与校验）
// 契约 docs/contracts/rich-detail.md §2/§3/§5：纯渲染与校验，无 I/O；只依赖 base（与 row.js 体例一致）。
// 纪律：禁止 innerHTML/outerHTML/insertAdjacentHTML/document.write；所有文本走 createTextNode；
//       插图 src 只来自调用方注入的 imageUrlFor 回调（本模块不 import upload/media）。
import { el } from "./base.js";

/* 与 supabase/functions/_shared/markdown.ts 及 0031/0032 SQL 同口径（静态断言比对）：
   MD_MAX_BODY_CHARS / MD_MAX_LINKS / MD_MAX_IMAGES / MD_MAX_BLOCKS / MD_MAX_LINES /
   MD_DETAILS_MAX_BYTES / MD_COLOR_TOKENS / MD_FENCE_LANGS */
export var MD_LIMITS = {
  bodyChars: 8000,
  links: 10,
  images: 9,
  blocks: 120,
  lines: 400,
  detailsBytes: 32768,
  colorTokens: ["accent", "muted", "warn", "ok", "code"],
  fenceLangs: ["", "c", "cpp", "py", "js", "bash", "text", "ini"]
};

var ESCAPABLE = "*`[]!{}#>-";
var IMAGE_REF = /^!\[([^\]\n]{0,100})\]\(([^)\n]*)\)/;
var LINK_REF = /^\[([^\]\n]{0,120})\]\(([^)\n]*)\)/;
var COLOR_OPEN = /^\{([a-z][a-z0-9-]*)\}/;
var HTTPS_TARGET = /^https:\/\/[^\s<>"()]+$/;
var FENCE_OPEN = /^```([a-z]*)[ \t]*$/;
var FENCE_CLOSE = /^```[ \t]*$/;
var BLOCK_PREFIX = /^(#{2,4} |[-*] |[0-9]{1,3}\. |[ \t]*> )/;
var IMAGE_CHECK = /!\[[^\]\n]{0,100}\]\(attachment:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)/gu;
var LINK_CHECK = /\[[^\]\n]{0,120}\]\(([^)\n]*)\)/gu;
var COLOR_CHECK = /\{(\/?)([a-z][a-z0-9-]*)\}/g;

export function isMarkdownHttps(target) { return HTTPS_TARGET.test(target); }

export function markdownDetailsBytes(details) {
  return new TextEncoder().encode(JSON.stringify(details)).length;
}

/* 发布仍由 DB 判定。这里保留首个错误的源行与结构块序号。 */
export function checkMarkdown(body, imageIds) {
  var lines = body.split("\n");
  var chars = Array.from(body).length;
  var blocks = 0;
  var links = 0;
  var images = 0;
  var fenceLine = 0;
  function result(issue, line) {
    return { issue: issue, line: line, blocks: blocks, chars: chars, links: links, images: images };
  }
  if (chars > MD_LIMITS.bodyChars) {
    var points = Array.from(body);
    var cut = MD_LIMITS.bodyChars;
    while (cut < points.length && points[cut] === "\n") cut += 1;
    if (cut >= points.length) {
      cut = points.length - 1;
      while (cut > 0 && points[cut] === "\n") cut -= 1;
    }
    return result("length", points.slice(0, cut + 1).join("").split("\n").length);
  }
  if (lines.length > MD_LIMITS.lines) return result("lines", MD_LIMITS.lines + 1);
  var htmlLine = lines.findIndex(function (line) { return line.includes("<"); });
  if (htmlLine >= 0) return result("html", htmlLine + 1);

  for (var i = 0; i < lines.length; i += 1) {
    var line = lines[i];
    var lineNo = i + 1;
    if (fenceLine) {
      if (FENCE_CLOSE.test(line)) fenceLine = 0;
      continue;
    }
    var fence = FENCE_OPEN.exec(line);
    if (fence || BLOCK_PREFIX.test(line)) {
      blocks += 1;
      if (blocks > MD_LIMITS.blocks) return result("blocks", lineNo);
    }
    if (fence) {
      if (!MD_LIMITS.fenceLangs.includes(fence[1])) return result("language", lineNo);
      fenceLine = lineNo;
      continue;
    }
    if (line.includes(">") && !/^[ \t]*> /.test(line)) return result("html", lineNo);

    for (var image of line.matchAll(IMAGE_CHECK)) {
      images += 1;
      if (images > MD_LIMITS.images) return result("images", lineNo);
      if (imageIds && !imageIds.has(image[1])) return result("imageRef", lineNo);
    }

    var rest = line.replace(IMAGE_CHECK, "");
    for (var link of rest.matchAll(LINK_CHECK)) {
      if (!isMarkdownHttps(link[1])) return result("link", lineNo);
      links += 1;
      if (links > MD_LIMITS.links) return result("links", lineNo);
    }
    if (rest.replace(LINK_CHECK, "").includes("](")) return result("linkSyntax", lineNo);

    var openColor = "";
    for (var color of line.matchAll(COLOR_CHECK)) {
      var token = color[2];
      if (!MD_LIMITS.colorTokens.includes(token)) return result("color", lineNo);
      if (color[1]) {
        if (openColor !== token) return result("colorPair", lineNo);
        openColor = "";
      } else {
        if (openColor) return result("colorNested", lineNo);
        openColor = token;
      }
    }
    if (openColor) return result("colorPair", lineNo);
  }
  if (fenceLine) return result("fence", fenceLine);
  return result("", 0);
}

function escapeText(s) { return s; }
function unescapeText(s) {
  var out = "", i = 0;
  while (i < s.length) {
    var ch = s.charAt(i);
    if (ch === "\\" && i + 1 < s.length && ESCAPABLE.indexOf(s.charAt(i + 1)) >= 0) { out += s.charAt(i + 1); i += 2; continue; }
    out += ch; i += 1;
  }
  return out;
}
function plainInlineAllowed(inner) {
  return inner.length > 0 && inner.indexOf("*") < 0 && inner.indexOf("`") < 0 && inner.indexOf("[") < 0 && inner.indexOf("{") < 0;
}
function isBlockStart(line) {
  return /^```/.test(line) || /^#{2,4} /.test(line) || /^[-*] /.test(line) || /^[0-9]{1,3}\. /.test(line) || /^[ \t]*> /.test(line);
}

/* 行内扫描：单层，不嵌套；未配对标记按字面输出；实体不解码（本模块不 decode）。 */
function inlineNodes(text, ctx) {
  var nodes = [];
  var buf = "";
  var i = 0;
  function flush() { if (buf) { nodes.push(document.createTextNode(unescapeText(buf))); buf = ""; } }
  while (i < text.length) {
    var ch = text.charAt(i);
    if (ch === "\\" && i + 1 < text.length && ESCAPABLE.indexOf(text.charAt(i + 1)) >= 0) { buf += text.charAt(i + 1); i += 2; continue; }
    if (ch === "*" && text.charAt(i + 1) === "*") {
      var endB = text.indexOf("**", i + 2);
      if (endB > i + 2 && plainInlineAllowed(text.slice(i + 2, endB))) {
        flush();
        var strong = el("strong");
        strong.appendChild(document.createTextNode(unescapeText(text.slice(i + 2, endB))));
        nodes.push(strong);
        i = endB + 2;
        continue;
      }
      buf += ch; i += 1; continue;
    }
    if (ch === "*") {
      var endI = text.indexOf("*", i + 1);
      if (endI > i + 1 && plainInlineAllowed(text.slice(i + 1, endI))) {
        flush();
        var em = el("em");
        em.appendChild(document.createTextNode(unescapeText(text.slice(i + 1, endI))));
        nodes.push(em);
        i = endI + 1;
        continue;
      }
      buf += ch; i += 1; continue;
    }
    if (ch === "`") {
      var endC = text.indexOf("`", i + 1);
      if (endC > i + 1) {
        flush();
        var code = el("code");
        code.appendChild(document.createTextNode(text.slice(i + 1, endC)));
        nodes.push(code);
        i = endC + 1;
        continue;
      }
      buf += ch; i += 1; continue;
    }
    if (ch === "!" && text.charAt(i + 1) === "[") {
      var im = IMAGE_REF.exec(text.slice(i));
      if (im) {
        var alt = im[1].slice(0, 100);
        var target = im[2];
        var mm = /^attachment:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(target);
        flush();
        if (mm) {
          var figure = imageFigure(mm[1], alt, ctx);
          if (figure) nodes.push(figure);
        } else {
          nodes.push(document.createTextNode(im[0]));
        }
        i += im[0].length;
        continue;
      }
      buf += ch; i += 1; continue;
    }
    if (ch === "[") {
      var lm = LINK_REF.exec(text.slice(i));
      if (lm) {
        var label = lm[1], href = lm[2];
        flush();
        if (HTTPS_TARGET.test(href)) {
          var a = el("a", { href: href, target: "_blank", rel: "noopener noreferrer nofollow" });
          a.appendChild(document.createTextNode(unescapeText(label)));
          nodes.push(a);
        } else {
          nodes.push(document.createTextNode(lm[0]));
        }
        i += lm[0].length;
        continue;
      }
      buf += ch; i += 1; continue;
    }
    if (ch === "{") {
      var co = COLOR_OPEN.exec(text.slice(i));
      if (co) {
        var token = co[1];
        var closeTag = "{/" + token + "}";
        var endCol = text.indexOf(closeTag, i + co[0].length);
        if (MD_LIMITS.colorTokens.indexOf(token) >= 0 && endCol > i + co[0].length) {
          var innerCol = text.slice(i + co[0].length, endCol);
          if (innerCol.indexOf("{") < 0) {
            flush();
            var span = el("span", { class: "md-c-" + token });
            span.appendChild(document.createTextNode(unescapeText(innerCol)));
            nodes.push(span);
            i = endCol + closeTag.length;
            continue;
          }
        }
      }
      buf += ch; i += 1; continue;
    }
    buf += ch;
    i += 1;
  }
  flush();
  return nodes;
}

/* 正文插图：![alt](attachment:<uuid>)；src 仅来自调用方注入的 imageUrlFor。
   查不到/非图片 → 不渲染图片，保留 alt 文本（契约 §5.1）。 */
function imageFigure(attachmentId, alt, ctx) {
  if (typeof ctx.imageUrlFor !== "function") {
    return alt ? document.createTextNode(alt) : null;
  }
  var figure = el("figure", { class: "md-figure", "data-md-attachment": attachmentId });
  var img = el("img", { class: "md-figure-img", alt: alt, loading: "lazy" });
  var caption = null;
  if (alt) { caption = el("figcaption", null, alt); }
  var settled = false;
  function showTextOnly() {
    if (!figure.parentNode && !figure.ownerDocument) return;
    var replacement = document.createTextNode(alt);
    if (figure.parentNode) figure.parentNode.replaceChild(replacement, figure);
  }
  function applyUrl(url) {
    if (!url) { showTextOnly(); return; }
    img.src = url;
    settled = true;
  }
  img.addEventListener("error", function () {
    if (img.__mdResigned || typeof ctx.refreshImageUrl !== "function") { return; }
    img.__mdResigned = true;
    ctx.refreshImageUrl(attachmentId).then(function (url) { if (url) { img.src = url; return; } var parent = figure.parentNode; if (parent) parent.replaceChild(document.createTextNode(alt), figure); }, function () { var parent = figure.parentNode; if (parent) parent.replaceChild(document.createTextNode(alt), figure); });
  });
  img.addEventListener("click", function (ev) {
    if (typeof ctx.onImageClick === "function") { ev.preventDefault(); ctx.onImageClick(attachmentId); }
  });
  figure.appendChild(img);
  if (caption) figure.appendChild(caption);
  Promise.resolve(ctx.imageUrlFor(attachmentId)).then(function (url) {
    if (!url) {
      /* 图集组件挂载后 figure 已插入；用 alt 文本替换（文本保留） */
      var parent = figure.parentNode;
      if (parent) parent.replaceChild(document.createTextNode(alt), figure);
      return;
    }
    img.src = url;
  }, function () { /* ignore */ });
  return figure;
}

function paragraphNode(lines, ctx) {
  var p = el("p");
  lines.forEach(function (line, idx) {
    if (idx) p.appendChild(el("br"));
    inlineNodes(line, ctx).forEach(function (n) { p.appendChild(n); });
  });
  return p;
}

/* 主入口：Markdown 子集 → DocumentFragment（无 innerHTML）。 */
export function renderMarkdown(body, options) {
  var opts = options || {};
  var frag = document.createDocumentFragment();
  var text = body == null ? "" : String(body);
  if (!text) return frag;
  var ctx = {
    imageUrlFor: opts.imageUrlFor,
    refreshImageUrl: opts.refreshImageUrl,
    onImageClick: opts.onImageClick
  };
  var lines = text.split("\n");
  var i = 0;
  while (i < lines.length) {
    var line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    /* 代码围栏：行首 ```lang（lang 白名单；未知 lang 不加 class，防御性渲染） */
    if (/^```/.test(line)) {
      var open = /^```([a-z]*)[ \t]*$/.exec(line);
      var lang = open ? open[1] : "";
      var codeLines = [];
      i += 1;
      while (i < lines.length && !/^```[ \t]*$/.test(lines[i])) { codeLines.push(lines[i]); i += 1; }
      if (i < lines.length) i += 1; /* 吃掉闭合围栏；未闭合时把剩余都当代码（不崩） */
      var pre = el("pre");
      var codeEl = el("code", MD_LIMITS.fenceLangs.indexOf(lang) >= 0 && lang ? { class: "md-lang-" + lang } : null);
      codeEl.appendChild(document.createTextNode(codeLines.join("\n")));
      pre.appendChild(codeEl);
      frag.appendChild(pre);
      continue;
    }
    var hm = /^(#{2,4}) (.*)$/.exec(line);
    if (hm) {
      var h = el("h" + hm[1].length);
      inlineNodes(hm[2], ctx).forEach(function (n) { h.appendChild(n); });
      frag.appendChild(h);
      i += 1;
      continue;
    }
    if (/^[-*] /.test(line)) {
      var ul = el("ul");
      while (i < lines.length && /^[-*] /.test(lines[i])) {
        var li = el("li");
        inlineNodes(lines[i].replace(/^[-*] /, ""), ctx).forEach(function (n) { li.appendChild(n); });
        ul.appendChild(li);
        i += 1;
      }
      frag.appendChild(ul);
      continue;
    }
    if (/^[0-9]{1,3}\. /.test(line)) {
      var ol = el("ol");
      while (i < lines.length && /^[0-9]{1,3}\. /.test(lines[i])) {
        var oli = el("li");
        inlineNodes(lines[i].replace(/^[0-9]{1,3}\. /, ""), ctx).forEach(function (n) { oli.appendChild(n); });
        ol.appendChild(oli);
        i += 1;
      }
      frag.appendChild(ol);
      continue;
    }
    if (/^[ \t]*> /.test(line)) {
      var quote = el("blockquote");
      var quoteLines = [];
      while (i < lines.length && /^[ \t]*> /.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^[ \t]*> ?/, ""));
        i += 1;
      }
      quote.appendChild(paragraphNode(quoteLines, ctx));
      frag.appendChild(quote);
      continue;
    }
    /* 段落：连续非空且非块起始行；单 \n → <br>（旧纯文本兼容） */
    var para = [];
    while (i < lines.length && lines[i].trim() && (para.length === 0 || !isBlockStart(lines[i]))) {
      para.push(lines[i]);
      i += 1;
    }
    frag.appendChild(paragraphNode(para, ctx));
  }
  return frag;
}

/* 客户端兜底摘要（服务端已摘要；编辑器预览/旧数据兜底用）。 */
export function plainSummary(body, max) {
  var limit = typeof max === "number" && max > 0 ? max : 200;
  var text = body == null ? "" : String(body);
  text = text.replace(/```[a-z]*\n?/g, " ");            /* 围栏标记 */
  text = text.replace(/!\[([^\]]{0,100})\]\([^)]*\)/g, "$1 "); /* 插图留 alt */
  text = text.replace(/\[([^\]]{0,120})\]\([^)]*\)/g, "$1 ");  /* 链接留文本 */
  text = text.replace(/^[ \t]*> ?/gm, " ");             /* 引用前缀 */
  text = text.replace(/^[ \t]*(#{2,4}|[-*]|[0-9]{1,3}\.) /gm, " "); /* 块标记 */
  text = text.replace(/\{\/?[a-z][a-z0-9-]*\}/g, "");    /* 颜色标签 */
  text = text.replace(/\*\*/g, "").replace(/[*`]/g, "");
  text = text.replace(/\\/g, "");
  text = text.replace(/\s+/g, " ").trim();
  return text.slice(0, limit);
}

/* 说明：escapeText 保留给调用方做纯文本兜底，避免内部误用 HTML 转义（实体不解码）。 */
export function mdText(value) { return escapeText(value == null ? "" : String(value)); }