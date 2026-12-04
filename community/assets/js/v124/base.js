



































// 电创导航 · 成员社区 前端基础模块（拆分 R2）
// 只放「常量 + 纯 DOM/格式化工具 + 无依赖的共享交互部件」，不持有模块级状态、不向上引用视图/网络层（静态检查 S96 约束）。
// 版本目录：assets/js/<vN>/ 与 index.html 的 ?v=N 同值；升版整目录 git mv + 入口引用改名。

export var STATUS_LABEL = {
  pending: "待审批", approved: "已获批", rejected: "已拒绝",
  disabled: "已停用", deleting: "注销中"
};
export var POST_STATUS_LABEL = { published: "已发布", draft: "草稿", hidden: "已隐藏" };

export var CONTENT_TYPES = ["board", "driver", "route", "site", "model", "other", "tool"];
export var TYPE_LABEL = {
  board: "板卡 / 硬件", driver: "驱动 / 固件", route: "学习路线", site: "网站推荐",
  model: "模型 / 3D 打印", other: "其他", tool: "工具"
};

/* 作品页只覆盖后端真实存在的两类「项目型」内容；学习路线/站点/官方资料归资源库（契约 §2/§3）。
 * 不设 devlog/discussion 分类：后端枚举里没有这两个类型，前端不造空分类也不混入演示数据。 */
export var EXPLORE_TYPES = ["board", "driver", "model", "tool", "other"];
export var FEED_TYPE_LABEL = { board: "板卡", driver: "驱动", model: "模型", tool: "工具", other: "其他" };
/* 发布类型选择：只按“成员作品 / 资源分享”分组，保持最小版，不做记忆/预选。 */
export var PUBLISH_GROUPS = [
  { key: "community", label: "成员作品", hint: "发布后进入作品页", types: ["board", "driver", "model", "tool", "other"] }
];
export var PUBLISH_TYPE_META = {
  board: { label: "板卡 / 硬件", desc: "分享自己设计的板子、模块或硬件项目。" },
  driver: { label: "驱动 / 固件", desc: "分享驱动、固件或开发记录。" },
  model: { label: "模型 / 3D 打印", desc: "分享可打印模型、工程文件与打印参数。" },
  other: { label: "其他", desc: "分享教程、经验、求助、资料与社团事务等。" },
  tool: { label: "工具", desc: "分享自己写的小工具，上传一个 HTML 文件，大家即可在线使用。" }
};
export var EXPLORE_LIMIT = 50;              /* 契约公开列表上限 ≤50 */
export var EXPLORE_CACHE_TTL = 60 * 1000;   /* 公开列表缓存 60s；发布/撤回/管理等写操作会立即失效 */

/* ══════════ 安全 DOM 助手（禁止 innerHTML） ══════════ */
export function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

export function appendChildren(node, children) {
  if (children == null) return;
  if (!Array.isArray(children)) children = [children];
  for (var i = 0; i < children.length; i++) {
    var c = children[i];
    if (c == null || c === false) continue;
    if (Array.isArray(c)) { appendChildren(node, c); continue; }
    if (typeof c === "string" || typeof c === "number") node.appendChild(document.createTextNode(String(c)));
    else node.appendChild(c);
  }
}

export function el(tag, attrs, children) {
  var node = document.createElement(tag);
  if (attrs) {
    for (var k in attrs) {
      if (!hasOwn(attrs, k)) continue;
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k === "value" && (tag === "input" || tag === "textarea" || tag === "select")) node.value = v;
      else if (k === "dataset") { for (var d in v) { if (hasOwn(v, d)) node.dataset[d] = v[d]; } }
      else if (k.slice(0, 2) === "on" && typeof v === "function") node.addEventListener(k.slice(2), v);
      else if (v === true) node.setAttribute(k, "");
      else node.setAttribute(k, String(v));
    }
  }
  appendChildren(node, children);
  return node;
}

export function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

/* S110：输入节流（wiki 搜索 200ms；与 admin 的 adminDebounce 同口径，返回函数带 flush/cancel）。 */
export function debounce(fn, ms) {
  var timer = null;
  function run() { timer = null; fn(); }
  function wrapped() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, ms || 0);
  }
  wrapped.flush = function () { if (timer) { clearTimeout(timer); run(); } };
  wrapped.cancel = function () { if (timer) { clearTimeout(timer); timer = null; } };
  return wrapped;
}
export function card(children) { return el("div", { class: "card" }, children); }
export function heading(tag, text) { return el(tag, { tabindex: "-1", "data-autofocus": "true" }, text); }

/* ── SVG 助手（原型图标路径原样复用；无 innerHTML） ── */
export var SVG_NS = "http://www.w3.org/2000/svg";
export var ICON_PATHS = {
  "arrow-right": "M5 12h14m-6-6 6 6-6 6",
  "arrow-left": "M19 12H5m6 6-6-6 6-6",
  search: "m20 20-3.5-3.5",
  tool: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-3-3z",
  x: "M18 6 6 18M6 6l12 12",
  user: "M12 8m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M5 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5",
  home: "M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5",
  info: "M12 8h.01M12 11v5",
  message: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  copy: "M9 9h13v13H9zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
  check: "M20 6 9 17l-5-5",
  edit: "M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z",
  undo: "M3 7v6h6M3 13a9 9 0 1 0 3-7.7L3 7",
  "eye-off": "M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A9.5 9.5 0 0 1 12 5c5 0 9 4.5 9 7a12 12 0 0 1-2.2 3.2M6.2 6.2C4 7.6 3 9.6 3 12c0 2.5 4 7 9 7a9.7 9.7 0 0 0 3.8-.8",
  star: "M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1L3.2 9.4l6.1-.8z",
  lock: "M4 10h16v11H4zM8 10V7a4 4 0 0 1 8 0v3",
  upload: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12",
  plus: "M12 5v14M5 12h14",
  inbox: "M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z",
  book: "M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20",
  download: "M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2",
  ext: "M7 17 17 7M9 7h8v8",
  chip: "M9 2v2M15 2v2M9 20v2M15 20v2M2 9h2M2 15h2M20 9h2M20 15h2",
  code: "m16 18 6-6-6-6M8 6l-6 6 6 6",
  lab: "M9 3h6M10 3v6l-5.5 9.5A2 2 0 0 0 6.2 22h11.6a2 2 0 0 0 1.7-3.5L14 9V3M7 15h10",
  spark: "M12 3v4M12 17v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M3 12h4M17 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8",
  stack: "m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4",
  moon: "M21 12.8A8.5 8.5 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"
};
export function svgIcon(name, size) {
  var s = size || 16;
  var svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", String(s));
  svg.setAttribute("height", String(s));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", name === "user" ? "1.7" : "1.7");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  var path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", ICON_PATHS[name] || "");
  svg.appendChild(path);
  if (name === "search") {
    var circle = document.createElementNS(SVG_NS, "circle");
    circle.setAttribute("cx", "11"); circle.setAttribute("cy", "11"); circle.setAttribute("r", "7");
    svg.replaceChild(circle, path);
    svg.appendChild(path);
  } else if (name === "info") {
    var circle2 = document.createElementNS(SVG_NS, "circle");
    circle2.setAttribute("cx", "12"); circle2.setAttribute("cy", "12"); circle2.setAttribute("r", "9");
    svg.replaceChild(circle2, path);
    svg.appendChild(path);
  } else if (name === "copy") {
    var rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("width", "13"); rect.setAttribute("height", "13");
    rect.setAttribute("x", "9"); rect.setAttribute("y", "9"); rect.setAttribute("rx", "2");
    svg.replaceChild(rect, path);
    svg.appendChild(path);
  } else if (name === "lock") {
    var rect2 = document.createElementNS(SVG_NS, "rect");
    rect2.setAttribute("width", "16"); rect2.setAttribute("height", "11");
    rect2.setAttribute("x", "4"); rect2.setAttribute("y", "10"); rect2.setAttribute("rx", "2");
    svg.replaceChild(rect2, path);
    svg.appendChild(path);
  } else if (name === "user") {
    var circle3 = document.createElementNS(SVG_NS, "circle");
    circle3.setAttribute("cx", "12"); circle3.setAttribute("cy", "8"); circle3.setAttribute("r", "3.5");
    var p2 = document.createElementNS(SVG_NS, "path");
    p2.setAttribute("d", "M5 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5");
    svg.replaceChild(circle3, path);
    svg.appendChild(p2);
  } else if (name === "chip") {
    /* 板卡图标：外框 + 内核 + 引脚（引脚 d 来自 ICON_PATHS.chip） */
    var chipOuter = document.createElementNS(SVG_NS, "rect");
    chipOuter.setAttribute("width", "16"); chipOuter.setAttribute("height", "16");
    chipOuter.setAttribute("x", "4"); chipOuter.setAttribute("y", "4"); chipOuter.setAttribute("rx", "2");
    var chipInner = document.createElementNS(SVG_NS, "rect");
    chipInner.setAttribute("width", "8"); chipInner.setAttribute("height", "8");
    chipInner.setAttribute("x", "8"); chipInner.setAttribute("y", "8"); chipInner.setAttribute("rx", "1");
    svg.replaceChild(chipOuter, path);
    svg.appendChild(chipInner);
    svg.appendChild(path);
  }
  return svg;
}
export function cloneTemplate(id) {
  var t = document.getElementById(id);
  if (!t || !t.content) return null;
  return t.content.cloneNode(true);
}

/* 真实页面统一页头 / 内容区（登录、注册、表单、状态、管理） */
export function pageShell(kicker, title, lead, panelKids, opts) {
  opts = opts || {};
  var head = el("header", { class: "page-head" }, [
    el("p", { class: "pane-kicker" }, kicker),
    heading("h1", title),
    lead ? el("p", null, lead) : null
  ]);
  var panel = el("div", { class: "page-panel" + (opts.wide ? " wide" : "") }, panelKids);
  return el("div", { class: "container" }, [head, panel]);
}

/* 取正文首行：列表概览回退用（去首尾空白，超长截断交给 CSS） */
export function firstLineOf(text) {
  var t = String(text == null ? "" : text).trim();
  if (!t) return "";
  var i = t.indexOf("\n");
  return i >= 0 ? t.slice(0, i).trim() : t;
}

export function fmtDate(iso) {
  if (!iso) return "—";
  var d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  function p(n) { return (n < 10 ? "0" : "") + n; }
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
}

/* 绝对日期标签：纯日期原样，其余用 yyyy-mm-dd hh:mm（给 title 属性） */
export function absDateLabel(v) {
  if (!v) return "";
  var str = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  return fmtDate(str);
}

/* 卡片时间：30 天内用相对时间，更早回落为 MM-DD（跨年补年份）；不显示分钟 */
export function fmtRelativeDate(iso) {
  if (!iso) return "—";
  var d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  var now = new Date();
  var mins = Math.floor((now.getTime() - d.getTime()) / 60000);
  if (mins < 1) return "刚刚";
  if (mins < 60) return mins + " 分钟前";
  var hours = Math.floor(mins / 60);
  if (hours < 24) return hours + " 小时前";
  var days = Math.floor(hours / 24);
  if (days < 30) return days + " 天前";
  function p(n) { return (n < 10 ? "0" : "") + n; }
  var md = p(d.getMonth() + 1) + "-" + p(d.getDate());
  return d.getFullYear() === now.getFullYear() ? md : d.getFullYear() + "-" + md;
}

/* 工具深链 #/tool/<id>：跳到独立运行页 tool-run.html（作用域 CSP 在那里放宽内联） */
export function toolRunUrl(postId) {
  return "tool-run.html?post=" + encodeURIComponent(postId) + "&v=124";
}

export function fmtBytes(n) {
  n = Number(n);
  if (!isFinite(n) || n < 0) return "—";
  if (n < 1024) return n + " B";
  if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
  if (n < 1073741824) return (n / 1048576).toFixed(1) + " MB";
  return (n / 1073741824).toFixed(1) + " GB";
}

export function exploreHash(p) {
  var parts = [];
  if (p.cat) parts.push("cat=" + encodeURIComponent(p.cat));
  if (p.view === "latest") parts.push("view=latest");
  if (p.q) parts.push("q=" + encodeURIComponent(p.q));
  return "#/explore" + (parts.length ? "?" + parts.join("&") : "");
}
export var WIKI_CATEGORY_IDS = ["tools", "lab", "ai", "hardware-components", "learning-courses", "software-network", "collections"];

/* 模型 glyph：等轴测立方体 + 两条层线（62px 盒、stroke 2、层线 60% 同色） */
export function toolGlyphNode(size) {
  var px = size || 62;
  var svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "glyph-tool");
  svg.setAttribute("viewBox", "0 0 62 62");
  svg.setAttribute("width", String(px));
  svg.setAttribute("height", String(px));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  var path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z");
  path.setAttribute("transform", "translate(7 7) scale(2)");
  svg.appendChild(path);
  return svg;
}
export function otherGlyphNode(size, strokeWidth) {
  var px = size || 62;
  var sw = strokeWidth == null ? 2 : strokeWidth;
  var svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "glyph-other");
  svg.setAttribute("viewBox", "0 0 62 62");
  svg.setAttribute("width", String(px));
  svg.setAttribute("height", String(px));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", String(sw));
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  ["M8 18H54V26H8Z", "M12 26V50H50V26"].forEach(function (d) {
    var path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  });
  var rect = document.createElementNS(SVG_NS, "rect");
  rect.setAttribute("x", "25");
  rect.setAttribute("y", "33");
  rect.setAttribute("width", "12");
  rect.setAttribute("height", "5");
  rect.setAttribute("rx", "2.5");
  svg.appendChild(rect);
  return svg;
}
export function modelGlyphNode() {
  var svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "glyph-model");
  svg.setAttribute("viewBox", "0 0 62 62");
  svg.setAttribute("width", "62");
  svg.setAttribute("height", "62");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  var solid = [
    "M31 8 52 20 31 32 10 20Z",
    "M10 20V42", "M52 20V42", "M31 32V54",
    "M10 42 31 54 52 42"
  ];
  solid.forEach(function (d) {
    var path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  });
  ["M10 28 31 40 52 28", "M10 35 31 47 52 35"].forEach(function (d) {
    var path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    path.setAttribute("stroke-opacity", "0.6");
    svg.appendChild(path);
  });
  return svg;
}

export function badge(status) {
  var label = STATUS_LABEL[status] || status || "未知";
  return el("span", { class: "badge badge-" + (status || "unknown") }, label);
}
/* 列表评论数：只读 Api 归一后的 comment_count（缺失/异常按 0），零评论也显示，
 * 四处列表（首页/作品页/资源库/公开主页）共用同一口径，不渲染聚合原始对象。 */
export function commentCountChip(row) {
  var n = row && row.comment_count;
  var c = (typeof n === "number" && isFinite(n) && n > 0) ? Math.floor(n) : 0;
  return el("span", { class: "comment-count" }, c + " 条评论");
}
export function avatarPh(nickname) {
  var ch = (nickname || "?").trim().charAt(0).toUpperCase() || "?";
  return el("span", { class: "avatar-ph", "aria-hidden": "true" }, ch);
}
export function isHttps(u) { return typeof u === "string" && /^https:\/\/\S+$/i.test(u.trim()); }

/* 主描述键（按类型）：板卡 function_desc / 驱动 features / 模型·工具·其他 body */
export function primaryDescOf(row) {
  var d = row.details || {};
  if (d.body) return String(d.body);
  if (d.function_desc) return String(d.function_desc);
  if (Array.isArray(d.features) && d.features.length) return d.features.join("；");
  return "";
}
/* 卡片 teaser：旧帖 details.summary 优先 → 主描述前 100 字 → 标题兜底；截断补省略号 */
export function teaserOf(row) {
  var d = row.details || {};
  var text = String(d.summary || "").trim();
  if (!text) text = primaryDescOf(row).replace(/\s+/g, " ").trim();
  if (!text) return "";
  if (text.length <= 100) return text;
  return text.slice(0, 100).replace(/[，。、；：,.\s]+$/, "") + "…";
}
/* 搜索命中高亮：纯 DOM 组装，不用 innerHTML */
export function highlightInto(node, text, tokens) {
  var s = String(text == null ? "" : text);
  if (!tokens || !tokens.length || !s) { node.appendChild(document.createTextNode(s)); return node; }
  var lower = s.toLowerCase();
  var marks = [];
  tokens.forEach(function (t) {
    var from = 0, at;
    while ((at = lower.indexOf(t, from)) !== -1) { marks.push([at, at + t.length]); from = at + t.length; }
  });
  marks.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
  var merged = [];
  marks.forEach(function (m) {
    var last = merged[merged.length - 1];
    if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]);
    else merged.push([m[0], m[1]]);
  });
  var pos = 0;
  merged.forEach(function (m) {
    if (m[0] > pos) node.appendChild(document.createTextNode(s.slice(pos, m[0])));
    node.appendChild(el("mark", { class: "hit" }, s.slice(m[0], m[1])));
    pos = m[1];
  });
  if (pos < s.length) node.appendChild(document.createTextNode(s.slice(pos)));
  return node;
}
/* 探索卡类型徽章：板卡=红系芯片图标，驱动=墨绿系代码图标；叠在封面左上角，省掉一行高度 */
export function feedTypeBadge(type) {
  var label = FEED_TYPE_LABEL[type] || type;
  var ico = type === "other" ? otherGlyphNode(12, 1.6)
    : (type === "tool" ? toolGlyphNode(12) : svgIcon(type === "board" ? "chip" : "code", 12));
  return el("span", { class: "type-chip is-" + type }, [
    ico,
    el("span", null, label)
  ]);
}

export function safeLink(url, label) {
  if (isHttps(url)) return el("a", { href: url.trim(), target: "_blank", rel: "noopener noreferrer nofollow" }, label || url);
  return el("span", { class: "muted" }, label || url || "—");
}
export var DIFF_LABEL = { beginner: "入门", intermediate: "进阶", advanced: "高级" };
/* ══════════ 内容空态小部件（06/07/08 开放式引导） ══════════ */
export function emptyBlock(o) {
  var box = el("div", { class: "empty-block" + (o.compact ? " compact" : "") }, [
    o.icon ? svgIcon(o.icon, 30) : null,
    el("h2", null, o.title),
    o.text ? el("p", null, o.text) : null
  ]);
  var actions = o.actions || [];
  if (actions.length) {
    box.appendChild(el("div", { class: "empty-actions btn-row" }, actions));
  }
  return box;
}
export function hostNote(url) {
  var s = String(url || "");
  var m = s.match(/^https?:\/\/([^/?#]+)/i);
  if (m) return m[1];
  if (/^tools\//.test(s)) return "站内工具";
  return "";
}

/* ══════════ 内容共享助手 ══════════ */
export function typeBadge(type) {
  return el("span", { class: "badge badge-type" }, TYPE_LABEL[type] || type);
}
export function parseTags(s) {
  return String(s || "").split(/[,，、;；\s]+/).map(function (t) { return t.trim(); }).filter(Boolean);
}
export function parseLines(s) {
  return String(s || "").split(/\r?\n/).map(function (t) { return t.trim(); }).filter(Boolean);
}
export function postRow(row) {
  var author = row.author || {};
  return el("li", { class: "post-row" }, [
    el("div", { class: "post-row-main" }, [
      el("a", { class: "post-title", href: "#/p/" + row.id }, row.title),
      el("div", { class: "post-meta" }, [
        typeBadge(row.type),
        row.is_featured ? el("span", { class: "badge badge-approved" }, "精选") : null,
        el("span", { class: "muted small" }, fmtDate(row.published_at)),
        author.id ? el("a", { class: "post-author", href: "#/u/" + author.id }, author.nickname || "成员") : null
      ])
    ]),
    row.summary ? el("p", { class: "post-summary" }, row.summary) : null
  ]);
}
export function tagChips(tags) {
  if (!Array.isArray(tags) || !tags.length) return null;
  return el("div", { class: "tag-chips" }, tags.map(function (t) { return el("span", { class: "tag" }, String(t)); }));
}
export function lineList(items) {
  if (!Array.isArray(items) || !items.length) return null;
  return el("ul", { class: "detail-list" }, items.map(function (t) { return el("li", null, String(t)); }));
}
export function linkList(urls) {
  if (!Array.isArray(urls) || !urls.length) return null;
  return el("ul", { class: "detail-list" }, urls.map(function (u) { return el("li", null, safeLink(u)); }));
}
// 按类型渲染 details（全部 textContent / 安全 DOM；链接仅 https）
export function renderDetailsBlock(type, d) {
  d = d || {};
  var pairs = [];
  function add(label, node) { if (node != null) pairs.push([label, node]); }
  function txt(v) { return (v == null || v === "") ? null : el("span", null, String(v)); }
  if (type === "board") {
    add("功能描述", txt(d.function_desc));
    add("主控芯片", txt(d.main_chip));
    add("板卡尺寸", txt(d.board_size));
    add("设计说明", txt(d.design_notes));
    add("仓库链接", d.repo_url ? safeLink(d.repo_url) : null);
  } else if (type === "driver") {
    add("平台 / 芯片", txt(d.platform));
    add("特性", lineList(d.features));
    add("语言", txt(d.language));
    add("环境 / 构建说明", txt(d.build_note));
    add("仓库链接", d.repo_url ? safeLink(d.repo_url) : null);
  } else if (type === "route") {
    add("难度", txt(DIFF_LABEL[d.difficulty] || d.difficulty));
    add("阶段", lineList(d.stages));
    add("预计周数", txt(d.weeks));
    add("前置要求", txt(d.prereq));
    add("参考链接", linkList(d.resource_urls));
  } else if (type === "site") {
    add("网站名称", txt(d.site_name));
    add("网站地址", d.site_url ? safeLink(d.site_url) : null);
    add("推荐理由", txt(d.why));
  }
  add("标签", tagChips(d.tags));
  if (!pairs.length) return el("p", { class: "muted small" }, "（无类型详情）");
  var dl = el("dl", { class: "detail-fields" });
  pairs.forEach(function (p) { dl.appendChild(el("dt", null, p[0])); dl.appendChild(el("dd", null, p[1])); });
  return dl;
}

/* ══════════ 加载更多控制器（S106） ══════════
 * 列表「加载更多」的共享骨架：零高哨兵进视口 → 自动追加一页；按钮始终保留（键盘/读屏/IO 不可用降级/失败重试）。
 * 纪律（静态 S106-1…5 断言）：
 *   · 单飞：IO 回调同帧只排一次（queueMicrotask 合并），在途请求未回前不再触发；首挂延迟一帧再 observe；
 *     每次 mount 先 disconnect 旧 observer，任何重挂载路径都不形成同步自触发链（只由哨兵「进入」视口的
 *     一次 IntersectionObserver 记录触发一页，哨兵未移动就不会反复触发）。
 *   · 失败态与在途锁分离：成功/失败一律以 load(done) 的 ok 为准；失败停自动、按钮显「重试加载」且可点。
 *     手动重试成功后恢复自动并把自动预算清零（口径写进 app-modules 契约）。
 *   · 连续自动 AUTO_PAGE_CAP 页后暂停自动，只留按钮；手动点击或重新挂载（路由切换/重绘）重置预算。
 *   · 末页 hasMore=false → 哨兵与按钮一并移除并 disconnect；dispose() 幂等，路由离开/视图重绘必须先调。
 * 不新增可见文案（维护 §C.1）：只有按钮标签与加载/重试状态。 */
export var AUTO_PAGE_CAP = 5;
export var LOAD_MORE_ROOT_MARGIN = "200px";

export function createLoadMoreController(o) {
  var opts = o || {};
  var host = opts.host;
  var cap = opts.cap == null ? AUTO_PAGE_CAP : opts.cap;
  var rootMargin = opts.rootMargin == null ? LOAD_MORE_ROOT_MARGIN : opts.rootMargin;
  var label = opts.label || "加载更多";
  var loadingLabel = opts.loadingLabel || "加载中…";
  var retryLabel = opts.retryLabel || "重试加载";
  var rowTag = opts.rowTag || "div";
  var rowClass = opts.rowClass || "load-more";

  var row = null, sentinel = null, btn = null, io = null;
  var mounted = false, disposed = false, ended = false;
  var loading = false, queued = false, autoCount = 0, autoPaused = false, failed = false;
  var gen = 0;

  function setState(name) {
    if (row) row.setAttribute("data-load-more-state", name);
  }
  function idleState() {
    if (failed) return "failed";
    if (autoPaused) return "paused";
    return "idle";
  }
  function paintIdle() {
    loading = false;
    if (!btn) return;
    btn.disabled = false;
    btn.textContent = failed ? retryLabel : label;
    setState(idleState());
  }
  function build() {
    row = el(rowTag, { class: rowClass, "data-load-more": "" });
    sentinel = el("div", { class: "load-more-sentinel", "data-load-more-sentinel": "", "aria-hidden": "true" });
    btn = el("button", { class: "btn btn-ghost btn-sm", type: "button" }, label);
    btn.addEventListener("click", function () { run(false); });
    /* 按钮在前、哨兵在后：more 行可能是 .btn-row（flex + gap），零宽哨兵排在按钮之后才不会顶开按钮。 */
    row.appendChild(btn);
    row.appendChild(sentinel);
    host.appendChild(row);
    setState("idle");
  }
  function disconnect() {
    if (!io) return;
    try { io.disconnect(); } catch (_) { /* ignore */ }
    io = null;
  }
  function end() {
    if (ended) return;
    ended = true;
    autoPaused = false;
    queued = false;
    disconnect();
    setState("ended");
    if (row && row.parentNode) row.parentNode.removeChild(row);
  }
  function run(isAuto) {
    if (disposed || ended || loading || !btn) return;
    if (isAuto && (failed || autoPaused)) return;
    if (!opts.hasMore()) { end(); return; }
    if (!isAuto) { autoCount = 0; autoPaused = false; failed = false; }
    loading = true;
    btn.disabled = true;
    btn.textContent = loadingLabel;
    setState("loading");
    opts.load(function (ok) {
      if (disposed || ended) { loading = false; return; }
      if (!ok) {
        loading = false;
        failed = true;
        autoPaused = false;
        if (btn) { btn.disabled = false; btn.textContent = retryLabel; }
        setState("failed");
        return;
      }
      loading = false;
      failed = false;
      if (isAuto) autoCount += 1;
      if (!opts.hasMore()) { end(); return; }
      if (autoCount >= cap) autoPaused = true;
      paintIdle();
    });
  }
  function requestAuto() {
    if (disposed || ended || loading || queued) return;
    if (failed || autoPaused) return;
    if (!opts.hasMore()) { end(); return; }
    /* 同帧多条 IO 记录只排一次；真正执行放到微任务，避免在观察者回调里同步改布局 */
    queued = true;
    var runSoon = function () {
      queued = false;
      if (disposed || ended || loading) return;
      if (failed || autoPaused) return;
      if (!opts.hasMore()) { end(); return; }
      run(true);
    };
    if (typeof queueMicrotask === "function") queueMicrotask(runSoon);
    else Promise.resolve().then(runSoon);
  }
  function onIntersect(entries) {
    if (disposed || ended || !sentinel) return;
    for (var i = 0; i < entries.length; i++) {
      var en = entries[i];
      if (en && en.target === sentinel && en.isIntersecting) requestAuto();
    }
  }
  function mount() {
    if (disposed || mounted) return;
    /* 重挂载安全：先断开可能残留的旧 observer，再建行与哨兵 */
    disconnect();
    mounted = true;
    if (!opts.hasMore()) { ended = true; return; }
    build();
    var mine = ++gen;
    var started = false;
    var observe = function () {
      if (started) return;
      started = true;
      if (disposed || !mounted || ended || mine !== gen) return;
      /* 没有 IntersectionObserver：只留按钮（键盘/读屏可正常用） */
      if (typeof IntersectionObserver !== "function") { setState("fallback"); return; }
      io = new IntersectionObserver(onIntersect, { rootMargin: rootMargin });
      io.observe(sentinel);
    };
    /* 首挂延迟一帧再 observe：等本次绘制的布局落定，也避免在渲染同一任务里同步触发自动加载。
       页面不产帧（后台/隐藏标签）时 rAF 不回调，用 32ms 定时器兜底；两者只生效一次。 */
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(observe);
    setTimeout(observe, 32);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    mounted = false;
    gen += 1;
    queued = false;
    loading = false;
    disconnect();
    if (row && row.parentNode) row.parentNode.removeChild(row);
    row = null;
    sentinel = null;
    btn = null;
  }
  return {
    row: function () { return row; },
    sentinel: function () { return sentinel; },
    mount: mount,
    dispose: dispose,
    snapshot: function () {
      return {
        loading: loading, failed: failed, paused: autoPaused, ended: ended,
        autoCount: autoCount, cap: cap
      };
    }
  };
}
