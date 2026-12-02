// 电创导航 · 成员社区 前端模块：explore（拆分 R7）
// 由 assets/app.js 逐字迁出（仅去掉原 IIFE 的两空格缩进，语句与注释文本不变）。
// 依赖方向见 docs/contracts/app-modules.md（由终验收尾轮建立）。
// 相对 import 一律带 .js；除 main 外不发起监听/启动等顶层副作用。
import { EXPLORE_CACHE_TTL, EXPLORE_TYPES, FEED_TYPE_LABEL, SVG_NS, TYPE_LABEL, clear, createLoadMoreController, el, exploreHash, feedTypeBadge, fmtRelativeDate, hasOwn, heading, highlightInto, modelGlyphNode, otherGlyphNode, primaryDescOf, svgIcon, teaserOf, toolGlyphNode, toolRunUrl } from "./base.js";
import { imageUrlFor } from "./upload.js";
import { bumpExploreSeed, exploreCache, getExploreSeed, invalidateExplore, setExplorePrevHash, takeExploreScroll } from "./stores.js";
import { Api, errorBox, focusHeading, state, viewEl } from "./core.js";

/* ══════════ 成员作品（07 卡片流，真实数据） ══════════ */

export function exploreParams() {
  return {
    cat: state.routeParams.cat || "",
    view: state.routeParams.view === "latest" ? "latest" : "recommended",
    q: state.routeParams.q || ""
  };
}

/* S94：服务端分页 + 服务端计数/搜索。首屏只取一页（12 条），与总条数无关；
   计数与关键词命中数来自 RPC；「加载更多」按 cursor 推进。 */
export var EXPLORE_PAGE = 12;
export function exploreKey(p) { return (p.cat || "") + "|" + (p.q || ""); }
export function loadExploreRows(p) {
  p = p || exploreParams();
  var key = exploreKey(p);
  /* 缓存加 TTL：别人新发布的内容最多 60s 后可见；本人写操作会立即 invalidate。 */
  if (exploreCache.rows && exploreCache.key === key && exploreCache.loadedAt && Date.now() - exploreCache.loadedAt < EXPLORE_CACHE_TTL) {
    return Promise.resolve(exploreCache);
  }
  if (exploreCache.inflight && exploreCache.key === key) return exploreCache.inflight;
  exploreCache.key = key;
  exploreCache.rows = null;
  exploreCache.cursor = null;
  exploreCache.hasMore = false;
  exploreCache.total = 0;
  exploreCache.counts = null;
  exploreCache.error = null;
  var q = p.q || undefined;
  exploreCache.inflight = Promise.all([
    Api.listPublishedPage({ limit: EXPLORE_PAGE, type: p.cat || undefined, types: EXPLORE_TYPES, q: q }),
    Api.publishedTypeCounts({ q: q, types: EXPLORE_TYPES }),
    Api.countPublished({ q: q, types: EXPLORE_TYPES })
  ]).then(function (res) {
    exploreCache.inflight = null;
    var bad = res.filter(function (r) { return !r.ok; })[0];
    if (bad) { exploreCache.error = bad.error; exploreCache.rows = null; return exploreCache; }
    exploreCache.rows = res[0].data.rows;
    exploreCache.cursor = res[0].data.cursor;
    exploreCache.hasMore = res[0].data.has_more;
    exploreCache.counts = res[1].data;
    exploreCache.total = res[2].data;
    exploreCache.loadedAt = Date.now();
    exploreCache.error = null;
    return exploreCache;
  });
  return exploreCache.inflight;
}

/* 在途请求期间的新请求只排队、不误报失败：上一页回来时按同一 ok 口径回调排队方，
   新绘制的列表用已推进的 exploreCache.rows 自行追加（S106 重绘/切筛期间的保护）。 */
var exploreMoreWaiters = [];
export function loadMoreExplore(done) {
  if (!exploreCache.hasMore) { if (done) done(false); return; }
  if (exploreCache.loadingMore) { if (done) exploreMoreWaiters.push(done); return; }
  exploreCache.loadingMore = true;
  var p = exploreParams();
  var key = exploreKey(p);
  /* 失败口径：请求异常（reject）统一折成 ok:false，loadingMore 必须复位，列表保留可重试。
     请求期间换了筛选/搜索（缓存 key 变化）：旧查询结果丢弃，不并入新列表；ok=true 只表示请求完成。 */
  Api.listPublishedPage({ limit: EXPLORE_PAGE, type: p.cat || undefined, q: p.q || undefined, cursor: exploreCache.cursor })
    .catch(function () { return { ok: false }; })
    .then(function (r) {
      exploreCache.loadingMore = false;
      var ok = false;
      if (r.ok && exploreCache.key === key) {
        exploreCache.rows = (exploreCache.rows || []).concat(r.data.rows);
        exploreCache.cursor = r.data.cursor;
        exploreCache.hasMore = r.data.has_more;
        ok = r.data.rows.length > 0;
      } else if (r.ok) {
        ok = true;
      }
      var waiters = exploreMoreWaiters;
      exploreMoreWaiters = [];
      if (done) done(ok);
      for (var i = 0; i < waiters.length; i++) waiters[i](ok);
    });
}

/* S106：探索页当前「加载更多」控制器（模块私有）。视图重绘/路由离开必须先 dispose 旧实例，
   否则旧 observer 会挂在已移除的哨兵上（泄漏）或在重绘后与新实例同时触发。 */
var exploreLoadMore = null;
export function disposeExploreLoadMore() {
  if (!exploreLoadMore) return;
  exploreLoadMore.dispose();
  exploreLoadMore = null;
}

export function seedScore(id, seed) {
  var h = 2166136261;
  var s = String(seed) + ":" + String(id);
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function orderedForExplore(p, rows) {
  var list = rows.slice();
  if (p.view === "latest") {
    list.sort(function (a, b) {
      var x = String(a.published_at || ""), y = String(b.published_at || "");
      if (x === y) return a.id < b.id ? 1 : -1;
      return x < y ? 1 : -1;
    });
    return list;
  }
  function bySeed(seed) {
    return function (a, b) {
      var d = seedScore(a.id, seed) - seedScore(b.id, seed);
      return d || (a.id < b.id ? -1 : 1);
    };
  }
  var feat = list.filter(function (r) { return r.is_featured; }).sort(bySeed(getExploreSeed()));
  var rest = list.filter(function (r) { return !r.is_featured; }).sort(bySeed(getExploreSeed() + 97));
  var out = [];
  for (var i = 0; i < Math.max(feat.length, rest.length); i++) {
    if (feat[i]) out.push(feat[i]);
    if (rest[i]) out.push(rest[i]);
  }
  return out;
}

export function exploreHaystack(row) {
  var d = row.details || {};
  var bits = [row.title, row.summary, d.summary, TYPE_LABEL[row.type], (d.tags || []).join(" "),
    primaryDescOf(row), d.main_chip, d.platform, d.language,
    (d.features || []).join(" "), d.repo_url, (row.author && row.author.nickname) || ""];
  return bits.filter(function (x) { return x != null && x !== ""; }).join(" ").toLowerCase();
}

export function filteredForExplore(p, rows) {
  var list = orderedForExplore(p, rows);
  if (p.cat) list = list.filter(function (r) { return r.type === p.cat; });
  var tokens = String(p.q || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length) {
    list = list.filter(function (r) {
      var hay = exploreHaystack(r);
      return tokens.every(function (t) { return hay.indexOf(t) >= 0; });
    });
  }
  return { list: list, tokens: tokens };
}

export function miniAvatar(nickname) {
  var ch = (nickname || "?").trim().charAt(0).toUpperCase() || "?";
  return el("span", { class: "mini-avatar", "aria-hidden": "true" }, ch);
}

/* 无封面时的封面锚点：电路走线纹理 + 低透明度分类大图标。
   走线每分类 3 套变体，按 id 哈希确定性选择（同 id 跨渲染稳定，不使用随机数）；
   图标、分色与分类渐变仍只按分类决定。 */
/* 无封面锚点母题（S66 重设计）：每类 3 套确定性变体，按 id 哈希取模；不用随机数。
   板卡＝平行总线（3 条带 45° jog 的平行线 + 右侧 2×3 焊盘阵）
   驱动＝方波信号（2 周期阶梯方波 + 3 个边沿节点）
   模型＝切片轮廓（3 圈同心圆角矩形 + 左侧 45° 斜线带 + 4 个角节点） */
export var MOTIFS = {
  board: [
    {
      paths: ["M-8 20h66l8 8h102", "M-8 45h54l8 8h114", "M-8 70h70l8 8h98"],
      rects: [[128, 14, 12, 10], [146, 14, 12, 10], [128, 38, 12, 10], [146, 38, 12, 10], [128, 62, 12, 10], [146, 62, 12, 10]],
      dots: []
    },
    {
      paths: ["M-8 20h66l8-8h102", "M-8 45h54l8-8h114", "M-8 70h70l8-8h98"],
      rects: [[120, 14, 12, 10], [138, 14, 12, 10], [120, 38, 12, 10], [138, 38, 12, 10], [120, 62, 12, 10], [138, 62, 12, 10]],
      dots: []
    },
    {
      paths: ["M-8 23h68l8 8h110", "M-8 48h56l8 8h104", "M-8 73h72l8 8h96"],
      rects: [[134, 17, 12, 10], [152, 17, 12, 10], [134, 41, 12, 10], [152, 41, 12, 10], [134, 65, 12, 10], [152, 65, 12, 10]],
      dots: []
    }
  ],
  driver: [
    {
      paths: ["M-8 64h22v-30h32v30h32v-30h32v30h58"],
      rects: [],
      dots: [[14, 34], [78, 34], [110, 64]]
    },
    {
      paths: ["M-8 66h30v-28h32v28h32v-28h32v28h50"],
      rects: [],
      dots: [[22, 38], [86, 38], [118, 66]]
    },
    {
      paths: ["M-8 58h18v-28h40v28h40v-28h40v28h38"],
      rects: [],
      dots: [[10, 30], [90, 30], [130, 58]]
    }
  ],
  tool: [
    {
      paths: [],
      rects: [],
      dots: (function () {
        var out = [];
        for (var r = 0; r < 4; r++) for (var c = 0; c < 6; c++) out.push([16 + c * 24, 15 + r * 20, 1.8]);
        return out;
      })(),
      dotR: 1.8
    },
    {
      paths: [],
      rects: [],
      dots: (function () {
        var out = [];
        for (var r = 0; r < 5; r++) for (var c = 0; c < 8; c++) out.push([8 + c * 20, 10 + r * 18, 1.6]);
        return out;
      })(),
      dotR: 1.6
    },
    {
      paths: [],
      rects: [],
      dots: (function () {
        var out = [];
        for (var r = 0; r < 3; r++) for (var c = 0; c < 5; c++) out.push([20 + c * 28, 22 + r * 24, 2.0]);
        return out;
      })(),
      dotR: 2.0
    }
  ],
  other: [
    {
      paths: [],
      rects: [[14, 18, 10, 10], [44, 52, 8, 8], [78, 26, 12, 12], [112, 60, 8, 8], [138, 20, 10, 10], [96, 64, 6, 6]],
      dots: []
    },
    {
      paths: [],
      rects: [[20, 58, 8, 8], [52, 22, 10, 10], [86, 48, 6, 6], [118, 16, 12, 12], [142, 56, 8, 8], [66, 66, 7, 7], [30, 34, 6, 6]],
      dots: []
    },
    {
      paths: [],
      rects: [[16, 30, 9, 9], [48, 62, 7, 7], [82, 18, 10, 10], [116, 44, 8, 8], [140, 66, 6, 6], [59, 35, 10, 10, "rotate(45 64 40)"]],
      dots: []
    }
  ],
  model: [
    {
      paths: [
        "M34 14h92a8 8 0 0 1 8 8v46a8 8 0 0 1-8 8H34a8 8 0 0 1-8-8V22a8 8 0 0 1 8-8z",
        "M44 24h72a6 6 0 0 1 6 6v30a6 6 0 0 1-6 6H44a6 6 0 0 1-6-6V30a6 6 0 0 1 6-6z",
        "M54 34h52a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H54a4 4 0 0 1-4-4V38a4 4 0 0 1 4-4z",
        "M20 22 8 34", "M20 34 8 46", "M20 46 8 58", "M20 58 8 70"
      ],
      rects: [],
      dots: [[26, 14], [134, 14], [26, 76], [134, 76]]
    },
    {
      paths: [
        "M34 14h92a8 8 0 0 1 8 8v46a8 8 0 0 1-8 8H34a8 8 0 0 1-8-8V22a8 8 0 0 1 8-8z",
        "M44 24h72a6 6 0 0 1 6 6v30a6 6 0 0 1-6 6H44a6 6 0 0 1-6-6V30a6 6 0 0 1 6-6z",
        "M54 34h52a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H54a4 4 0 0 1-4-4V38a4 4 0 0 1 4-4z",
        "M140 22 152 34", "M140 34 152 46", "M140 46 152 58", "M140 58 152 70"
      ],
      rects: [],
      dots: [[26, 14], [134, 14], [26, 76], [134, 76]]
    },
    {
      paths: [
        "M38 18h92a8 8 0 0 1 8 8v42a8 8 0 0 1-8 8H38a8 8 0 0 1-8-8V26a8 8 0 0 1 8-8z",
        "M48 28h72a6 6 0 0 1 6 6v26a6 6 0 0 1-6 6H48a6 6 0 0 1-6-6V34a6 6 0 0 1 6-6z",
        "M58 38h52a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H58a4 4 0 0 1-4-4V42a4 4 0 0 1 4-4z",
        "M22 26 10 38", "M22 38 10 50", "M22 50 10 62", "M22 62 10 74"
      ],
      rects: [],
      dots: [[30, 18], [138, 18], [30, 80], [138, 80]]
    }
  ]
};

export function traceVariantOf(type, id) {
  var s = String(type || "") + "|" + String(id == null ? "" : id);
  var h = 0;
  for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 3;
}

export function mediaTraceSvg(type, variant) {
  var list = MOTIFS[type] || MOTIFS.board;
  var idx = ((variant % list.length) + list.length) % list.length;
  var v = list[idx];
  var svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "anchor-trace");
  svg.setAttribute("viewBox", "0 0 160 90");
  svg.setAttribute("preserveAspectRatio", "xMidYMid slice");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("data-trace", String(idx));
  svg.setAttribute("data-trace-type", type);
  var g = document.createElementNS(SVG_NS, "g");
  g.setAttribute("fill", "none");
  g.setAttribute("stroke", "currentColor");
  g.setAttribute("stroke-width", "1");
  g.setAttribute("stroke-linecap", "round");
  g.setAttribute("stroke-linejoin", "round");
  v.paths.forEach(function (d) {
    var path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    g.appendChild(path);
  });
  (v.rects || []).forEach(function (r) {
    var rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", String(r[0]));
    rect.setAttribute("y", String(r[1]));
    rect.setAttribute("width", String(r[2]));
    rect.setAttribute("height", String(r[3]));
    rect.setAttribute("rx", "1.5");
    if (r[4]) rect.setAttribute("transform", String(r[4]));
    g.appendChild(rect);
  });
  v.dots.forEach(function (c) {
    var dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("cx", String(c[0]));
    dot.setAttribute("cy", String(c[1]));
    dot.setAttribute("r", String(c[2] != null ? c[2] : 2.1));
    dot.setAttribute("fill", "currentColor");
    dot.setAttribute("stroke", "none");
    g.appendChild(dot);
  });
  svg.appendChild(g);
  return svg;
}

export function exploreMediaAnchor(type, id) {
  var glyph;
  if (type === "model") {
    glyph = modelGlyphNode();
  } else if (type === "other") {
    glyph = otherGlyphNode(62, 2);
  } else if (type === "tool") {
    glyph = toolGlyphNode(62);
  } else {
    glyph = svgIcon(type === "board" ? "chip" : "code", 62);
    glyph.setAttribute("stroke-width", "1.15");
  }
  var anchor = el("div", { class: "media-anchor is-" + type }, [mediaTraceSvg(type, traceVariantOf(type, id))]);
  anchor.appendChild(el("span", { class: "anchor-glyph" }, glyph));
  return anchor;
}

/* 卡片封面图：details.image_ids[0] 为封面；签名 URL 渲染时取（缓存 90s）。无封面返回 null。 */
export function coverImageNode(row, mediaEl) {
  var ids = row && row.details && Array.isArray(row.details.image_ids) ? row.details.image_ids : [];
  var coverId = ids[0];
  if (!coverId) return null;
  var img = el("img", { class: "feed-cover", alt: "", loading: "lazy" });
  img.addEventListener("load", function () { mediaEl.classList.add("has-cover"); });
  img.addEventListener("error", function () {
    if (img.parentNode) img.parentNode.removeChild(img);
    mediaEl.classList.remove("has-cover");
  });
  imageUrlFor(coverId).then(function (url) {
    if (url) img.src = url; else if (img.parentNode) img.parentNode.removeChild(img);
  });
  return img;
}

/* 加载态：与卡片几何一致的骨架卡（封面 16:9 + 两行标题 + meta 行），约 8 张；
   shimmer 在 prefers-reduced-motion 下关闭；容器保留 role=status 与可见性隐藏的加载文案。 */
export function exploreSkeletonCard() {
  var li = el("li", { class: "feed-item is-skeleton", "aria-hidden": "true" });
  li.appendChild(el("div", { class: "feed-media" }));
  var body = el("div", { class: "card-body" });
  body.appendChild(el("div", { class: "sk-title" }, [
    el("span", { class: "sk-bar" }),
    el("span", { class: "sk-bar sk-bar-short" })
  ]));
  li.appendChild(body);
  var foot = el("div", { class: "feed-foot" });
  foot.appendChild(el("span", { class: "sk-bar sk-bar-meta" }));
  li.appendChild(foot);
  return li;
}
export function exploreSkeleton() {
  var box = el("div", { class: "feed-skeleton", role: "status", "aria-busy": "true", "aria-live": "polite" });
  box.appendChild(el("span", { class: "visually-hidden" }, "正在加载真实内容…"));
  var grid = el("ul", { class: "feed is-skeleton", "aria-hidden": "true" });
  for (var i = 0; i < 8; i++) grid.appendChild(exploreSkeletonCard());
  box.appendChild(grid);
  return box;
}

/* 评论数：只取归一后的 comment_count；0 条不渲染 */
export function feedCommentTotal(row) {
  var n = row && row.comment_count;
  return (typeof n === "number" && isFinite(n) && n > 0) ? Math.floor(n) : 0;
}

export function exploreCardComment(row) {
  var c = feedCommentTotal(row);
  if (!c) return null;
  return el("span", { class: "card-comments" }, [
    svgIcon("message", 12),
    el("span", { class: "visually-hidden" }, "评论"),
    el("span", { class: "comment-n" }, String(c))
  ]);
}

export function exploreCard(row, tokens, index) {
  var author = row.author || {};
  var nick = author.nickname || "成员";
  var li = el("li", {
    class: "feed-item i" + Math.min(index || 0, 8),
    "data-item": row.id
  });
  var link = el("a", {
    class: "feed-link", href: "#/p/" + encodeURIComponent(row.id),
    "aria-label": row.title + "，查看详情"
  });
  var media = el("div", { class: "feed-media is-" + row.type, "aria-hidden": "true" }, exploreMediaAnchor(row.type, row.id));
  var cover = coverImageNode(row, media);
  if (cover) {
    clear(media);
    media.appendChild(cover);
  }
  link.appendChild(media);
  var body = el("div", { class: "card-body" });
  var title = el("span", { class: "feed-title", title: row.title });
  highlightInto(title, row.title, tokens);
  body.appendChild(title);
  /* teaser：旧帖 details.summary 优先 → 主描述前 100 字 → 无则只显示标题 */
  var teaser = teaserOf(row);
  if (teaser) {
    var teaserNode = el("span", { class: "feed-teaser", title: teaser });
    highlightInto(teaserNode, teaser, tokens);
    body.appendChild(teaserNode);
  }
  link.appendChild(body);
  li.appendChild(link);

  var flags = el("div", { class: "card-flags" }, [feedTypeBadge(row.type)]);
  if (row.is_featured) flags.appendChild(el("span", { class: "feat-mark" }, "精选"));
  li.appendChild(flags);

  /* S113：列表角标（契约 rich-detail §6 新列）——image_count / attachment_count；0 不渲染。
     位置：封面右上（.feed-badges），类型徽章与精选保持封面左上（.card-flags）；具体样式由 iris 按此 class 落 CSS。 */
  var imgN = Number(row.image_count) || 0;
  var attN = Number(row.attachment_count) || 0;
  if (imgN > 0 || attN > 0) {
    var stats = el("div", { class: "feed-badges" });
    if (imgN > 0) stats.appendChild(el("span", { class: "feed-badge is-image", "aria-label": imgN + " 张图片" }, imgN + " 图"));
    if (attN > 0) stats.appendChild(el("span", { class: "feed-badge is-attach", "aria-label": attN + " 个附件" }, attN + " 附件"));
    li.appendChild(stats);
  }

  var foot = el("div", { class: "feed-foot" });
  if (author.id) {
    foot.appendChild(el("a", {
      class: "author-chip", href: "#/u/" + encodeURIComponent(author.id),
      "aria-label": "查看 " + nick + " 的公开主页"
    }, [miniAvatar(nick), el("span", { class: "foot-author" }, nick)]));
  } else {
    foot.appendChild(el("span", { class: "author-chip" }, [miniAvatar(nick), el("span", { class: "foot-author" }, nick)]));
  }
  if (row.type === "tool") {
    foot.appendChild(el("a", {
      class: "card-primary", href: toolRunUrl(row.id),
      "aria-label": "打开使用：" + row.title
    }, "打开使用"));
  }
  foot.appendChild(el("time", { class: "card-time", datetime: row.published_at || "" }, fmtRelativeDate(row.published_at)));
  var cm = exploreCardComment(row);
  if (cm) foot.appendChild(cm);
  li.appendChild(foot);
  return li;
}

export function exploreEmptyIcon(name) {
  return svgIcon(name, 30);
}

export function renderExplore() {
  var p = exploreParams();
  var searchBox = el("div", { class: "search-box", role: "search" });
  searchBox.appendChild(svgIcon("search", 18));
  var searchInput = el("input", {
    id: "search-input", type: "search", placeholder: "搜索作品标题、摘要、标签、作者…",
    "aria-label": "搜索社区成员作品", autocomplete: "off", maxlength: "60", value: p.q
  });
  searchBox.appendChild(searchInput);
  var clearBtn = el("button", { id: "search-clear", type: "button", "aria-label": "清除搜索", hidden: !p.q });
  clearBtn.appendChild(svgIcon("x", 15));
  searchBox.appendChild(clearBtn);
  var kbd = el("kbd", { class: "search-kbd", id: "search-kbd", "aria-hidden": "true", hidden: !!p.q }, "/");
  searchBox.appendChild(kbd);
  var statusEl = el("p", { class: "search-status", id: "search-status", "aria-live": "polite" });
  var statEl = el("p", { class: "explore-stat", id: "explore-stat" });
  var chipsBox = el("div", { class: "filter-group", role: "group", "aria-label": "分类", id: "cat-filters" });
  var shuffleBtn = el("button", { class: "chip", type: "button", id: "shuffle" }, "换一批");
  var viewBox = el("div", { class: "filter-group", id: "view-mode", role: "group", "aria-label": "推荐 / 最新视图" }, [
    el("button", { class: "chip", type: "button", id: "view-recommended", "aria-pressed": p.view === "recommended" ? "true" : "false" }, "推荐"),
    el("button", { class: "chip", type: "button", id: "view-latest", "aria-pressed": p.view === "latest" ? "true" : "false" }, "最新")
  ]);
  var feedEl = el("ul", { class: "feed", id: "feed", "aria-label": "内容流" });
  var emptyEl = el("div", { class: "empty-block", id: "feed-empty", hidden: true });

  /* S113：页头 declutter（task-60）——删 kicker「大学生电子创新协会 · 社区」与解释性副标题整行；
     h1「成员作品」改为可见小标题并入搜索行左（lead 裁决：焦点可见 + 零额外行高），
     可见页头两行 = [小标题+搜索框+条数] / 分类 chips+换一批·推荐·最新。 */
  var h1 = heading("h1", "成员作品");
  h1.id = "explore-title";
  var head = el("header", { class: "explore-head" }, [
    el("div", { class: "explore-search-row" }, [h1, searchBox, statEl]),
    statusEl
  ]);

  var filterBar = el("div", { class: "filter-bar" }, [
    el("div", { class: "filter-row" }, [
      chipsBox,
      el("div", { class: "filter-actions" }, [shuffleBtn, viewBox])
    ])
  ]);
  var feedCol = el("div", { class: "feed-col" }, [feedEl, emptyEl]);
  var wrap = el("div", { class: "explore-wrap" }, [head, filterBar, feedCol]);
  viewEl.appendChild(el("section", { class: "view view-in", id: "view-explore" }, el("div", { class: "container" }, wrap)));
  focusHeading();

  function paint(opts) {
    opts = opts || {};
    /* 重绘前先断开上一实例（旧 observer 挂在即将被清空的 feed 上，不先断会泄漏/重复触发） */
    disposeExploreLoadMore();
    var cur = exploreParams();
    var data = exploreCache.rows || [];
    var res = filteredForExplore(cur, data);
    var tokens = res.tokens;
    var current = searchInput.value;
    if (current !== cur.q) searchInput.value = cur.q;
    clearBtn.hidden = !cur.q;
    kbd.hidden = !!cur.q;

    clear(chipsBox);
    function chip(label, count, active, onClick, key, ariaLabel) {
      var kids = [label];
      if (count != null) kids.push(el("span", { class: "chip-n" }, String(count)));
      var b = el("button", { class: "chip" + (active ? " is-active" : ""), type: "button", "aria-pressed": active ? "true" : "false", "data-cat": key }, kids);
      if (ariaLabel) b.setAttribute("aria-label", ariaLabel);
      b.addEventListener("click", onClick);
      if (opts.focusChip === key) setTimeout(function () { try { b.focus({ preventScroll: true }); } catch (_) { b.focus(); } }, 0);
      return b;
    }
    /* 作品总数只在右上统计行出现一次；分类计数并入各自的筛选 chip，避免同一句话重复三遍。
       搜索态由状态行给出命中数，统计行让位（不并列两个数字）。 */
    chipsBox.appendChild(chip("全部分类", null, !cur.cat, function () { exploreNav({ cat: "" }, { focusChip: "all" }); }, "all"));
    EXPLORE_TYPES.forEach(function (t) {
      var n = (exploreCache.counts && exploreCache.counts[t]) || 0;
      chipsBox.appendChild(chip(FEED_TYPE_LABEL[t], n, cur.cat === t, function () {
        exploreNav({ cat: cur.cat === t ? "" : t }, { focusChip: cur.cat === t ? "all" : t });
      }, t));
    });
    statEl.textContent = (!cur.q && exploreCache.total) ? exploreCache.total + " 条成员作品" : "";

    var recBtn = document.getElementById("view-recommended");
    var latestBtn = document.getElementById("view-latest");
    if (recBtn) recBtn.setAttribute("aria-pressed", cur.view === "recommended" ? "true" : "false");
    if (latestBtn) latestBtn.setAttribute("aria-pressed", cur.view === "latest" ? "true" : "false");
    /* 「换一批」只对推荐排序有意义；最新模式直接不出现 */
    shuffleBtn.hidden = cur.view === "latest";

    statusEl.textContent = cur.q
      ? (exploreCache.total ? "找到 " + exploreCache.total + " 条与「" + cur.q + "」匹配的成员作品" : "没有与「" + cur.q + "」匹配的成员作品")
      : "";

    clear(feedEl);
    clear(emptyEl);
    feedEl.hidden = false;
    emptyEl.hidden = true;
    if (exploreCache.error) {
      feedEl.hidden = true;
      emptyEl.hidden = false;
      emptyEl.appendChild(errorBox(exploreCache.error, function () { invalidateExplore(); renderExplore(); }));
      return;
    }
    if (!data.length && !cur.q) {
      feedEl.hidden = true;
      emptyEl.hidden = false;
      emptyEl.appendChild(exploreEmptyIcon("inbox"));
      emptyEl.appendChild(el("h2", null, "社区还没有公开的板卡或驱动项目"));
      emptyEl.appendChild(el("p", null, "这里还没有内容。"));
      emptyEl.appendChild(el("a", { class: "btn btn-ghost btn-sm", href: "#/wiki" }, "浏览资源库"));
      return;
    }
    if (!res.list.length) {
      feedEl.hidden = true;
      emptyEl.hidden = false;
      emptyEl.appendChild(exploreEmptyIcon(cur.q ? "search" : "inbox"));
      emptyEl.appendChild(el("h2", null, cur.q ? "没有找到匹配的作品" : "该筛选下暂时没有作品"));
      emptyEl.appendChild(el("p", null, cur.q ? "没有与「" + cur.q + "」匹配的成员作品，换个词试试，或清除搜索浏览全部。" : "换个分类试试，或查看全部作品。"));
      var act = el("button", { class: "btn btn-ghost btn-sm", type: "button" }, cur.q ? "清除搜索" : "查看全部作品");
      act.addEventListener("click", function () {
        if (cur.q) { exploreNav({ q: "" }); try { searchInput.focus(); } catch (_) {} }
        else exploreNav({ cat: "", view: "recommended" });
      });
      emptyEl.appendChild(el("div", { class: "empty-actions btn-row" }, [
        act,
        el("a", { class: "btn btn-ghost btn-sm", href: "#/wiki" }, "浏览资源库")
      ]));
      return;
    }
    feedEl.hidden = false;
    feedEl.dataset.view = cur.view;
    feedEl.dataset.seed = String(getExploreSeed());
    var renderedIds = {};
    res.list.forEach(function (row, i) { renderedIds[row.id] = true; feedEl.appendChild(exploreCard(row, tokens, i)); });
    /* S106：加载更多走 base 控制器 —— 零高哨兵进视口自动追加一页，按钮始终兜底（键盘/读屏/
       IO 不可用/失败重试）；失败停自动、连续自动 5 页后暂停、末页哨兵与按钮一并移除。
       追加仍只 insertBefore 到 more 行之前（S105 口径：不重建 feed、不动上方节点、不跳滚动）。 */
    var more = createLoadMoreController({
      host: feedEl,
      rowTag: "li",
      rowClass: "feed-more",
      label: "加载更多作品",
      hasMore: function () { return !!exploreCache.hasMore; },
      load: function (done) {
        loadMoreExplore(function (ok) {
          if (!ok) { if (done) done(false); return; } /* 失败保留已有列表，按钮可重试 */
          appendMoreExplore();
          if (done) done(true);
        });
      }
    });
    function appendMoreExplore() {
      var cur2 = exploreParams();
      var res2 = filteredForExplore(cur2, exploreCache.rows || []);
      var moreBox = more.row();
      res2.list.forEach(function (row, i) {
        if (renderedIds[row.id]) return;
        renderedIds[row.id] = true;
        if (moreBox && moreBox.parentNode === feedEl) feedEl.insertBefore(exploreCard(row, res2.tokens, i), moreBox);
        else feedEl.appendChild(exploreCard(row, res2.tokens, i));
      });
    }
    more.mount();
    exploreLoadMore = more;
    if (cur.q) {
      var marks = feedEl.querySelectorAll("mark");
      if (marks.length) { /* 命中高亮由 mark 样式承担 */ }
    }
  }
  explorePaint = paint;

  searchInput.addEventListener("input", function () { exploreNav({ q: searchInput.value }); });
  clearBtn.addEventListener("click", function () { exploreNav({ q: "" }); try { searchInput.focus(); } catch (_) {} });
  document.getElementById("view-recommended").addEventListener("click", function () { if (exploreParams().view !== "recommended") exploreNav({ view: "recommended" }); });
  document.getElementById("view-latest").addEventListener("click", function () { if (exploreParams().view !== "latest") exploreNav({ view: "latest" }); });
  shuffleBtn.addEventListener("click", function () {
    bumpExploreSeed();   /* 只在点击时改变种子；刷新页面回到默认 */
      paint({});
    try { shuffleBtn.focus({ preventScroll: true }); } catch (_) { shuffleBtn.focus(); }
  });

  (async function () {
    var loading = exploreSkeleton();
    feedCol.insertBefore(loading, emptyEl);
    await loadExploreRows();
    if (state.route !== "/explore") return;
    loading.remove();
    paint();
    var restoreY = takeExploreScroll(location.hash);
    if (restoreY != null) {
      setTimeout(function () { window.scrollTo(0, restoreY); }, 0);
    }
  })();
}

/* 筛选/排序改变：写 hash（replaceState，不新增历史），再局部重绘 */
export function exploreNav(patch, opts) {
  var p = exploreParams();
  for (var k in patch) { if (hasOwn(patch, k)) p[k] = patch[k]; }
  if (EXPLORE_TYPES.indexOf(p.cat) < 0) p.cat = "";
  var h = exploreHash(p);
  if (location.hash !== h) history.replaceState(null, "", h);
  setExplorePrevHash(location.hash);
  state.routeParams.cat = p.cat;
  state.routeParams.view = p.view;
  state.routeParams.q = p.q;
  /* S94：关键词/分类变化时先按新查询走服务端（首屏一页），再重绘 */
  if ((exploreCache.key !== exploreKey(p) || !exploreCache.rows) && state.route === "/explore") {
    loadExploreRows(p).then(function () {
      if (explorePaint && state.route === "/explore") explorePaint(opts);
    });
    return;
  }
  if (explorePaint) explorePaint(opts);
}

/* 由 renderExplore 注册的当前绘制器（避免整页重绘导致搜索框失焦） */
export var explorePaint = null;
