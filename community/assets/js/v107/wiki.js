// 电创导航 · 成员社区 前端模块：wiki（拆分 R8）
// 由 assets/app.js 逐字迁出（仅去掉原 IIFE 的两空格缩进，语句与注释文本不变）。
// 依赖方向见 docs/contracts/app-modules.md（由终验收尾轮建立）。
// 相对 import 一律带 .js；除 main 外不发起监听/启动等顶层副作用。
import { DIFF_LABEL, SVG_NS, WIKI_TABS, absDateLabel, clear, createLoadMoreController, el, emptyBlock, firstLineOf, fmtRelativeDate, heading, highlightInto, hostNote, svgIcon } from "./base.js";
import { navFind, navItemsOf, resolveOfficialUrl, wikiCache } from "./stores.js";
import { Api, errorBox, focusHeading, state, viewEl } from "./core.js";

/* S107：资源库「加载更多」控制器（浏览态列表 / 搜索态分组共用）。模块私有；
   重绘（paint）前 dispose，路由离开由 main 的 onRouteLeave 调 disposeWikiLoadMore()。 */
var wikiLoadMore = null;
export function disposeWikiLoadMore() {
  if (!wikiLoadMore) return;
  wikiLoadMore.dispose();
  wikiLoadMore = null;
}

/* ══════════ 资源库（08 目录式；官方资料只读 ../data/links.js） ══════════ */

export function resourceNote(it) {
  var packs = Array.isArray(it.pack) ? it.pack : [];
  if (packs.length) return packs.length + " 个资料包";
  var bits = [];
  if (it.size) bits.push(String(it.size));
  if (it.format) bits.push(String(it.format));
  if (!bits.length && it.urlLabel === "打开工具") bits.push("网页版");
  return bits.join(" · ");
}
export function wikiTabIcon(kind) {
  var svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", "16"); svg.setAttribute("height", "16");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "1.7");
  svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("aria-hidden", "true");
  function p(d) { var n = document.createElementNS(SVG_NS, "path"); n.setAttribute("d", d); svg.appendChild(n); }
  if (kind === "all") {
    p("M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z");
  } else if (kind === "docs") {
    var r = document.createElementNS(SVG_NS, "rect");
    r.setAttribute("width", "16"); r.setAttribute("height", "18"); r.setAttribute("x", "4"); r.setAttribute("y", "3"); r.setAttribute("rx", "2");
    svg.appendChild(r); p("M8 7h8M8 11h8M8 15h5");
  } else if (kind === "sites") {
    p("M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z");
  } else if (kind === "heritage") {
    p("M4 20h16M6 20V9l6-5 6 5v11M9 20v-6h6v6");
  } else {
    p("M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20");
  }
  return svg;
}

export function wikiRouteRows() {
  return (wikiCache.routes || []).map(function (row) {
    var d = row.details || {};
    return { kind: "route", id: row.id, title: row.title, summary: row.summary, details: d, author: row.author || {}, time: row.published_at, published_at: row.published_at, updated_at: row.updated_at };
  });
}
export function wikiMemberSites() {
  return (wikiCache.sites || []).map(function (row) {
    var d = row.details || {};
    return { kind: "member-site", id: row.id, title: row.title, summary: row.summary, details: d, author: row.author || {}, time: row.published_at, published_at: row.published_at, updated_at: row.updated_at };
  });
}
export function wikiOfficialItems(catId) {
  return navItemsOf(catId).map(function (it) {
    return { kind: "official", cat: catId, item: it, title: it.title, summary: it.summary || "", tags: it.tags || [] };
  });
}
export function siteKindOf(it) {
  return /^tools\//.test(it.url || "") ? "tool" : "site";
}
export function haystackOf(r) {
  var bits = [r.title, r.summary];
  if (r.kind === "official") bits.push((r.item.tags || []).join(" "), r.item.source || "", r.item.url || "");
  else {
    bits.push((r.details && r.details.tags || []).join(" "), r.author && r.author.nickname || "");
    if (r.details) bits.push(r.details.main_chip || "", r.details.platform || "", r.details.site_name || "", r.details.why || "");
  }
  return bits.join(" ").toLowerCase();
}
export function wikiMatch(r, tokens) {
  if (!tokens.length) return true;
  var hay = haystackOf(r);
  return tokens.every(function (t) { return hay.indexOf(t) !== -1; });
}

/* S94：资源库成员条目走服务端分页 + 服务端搜索（官方链接仍是本地静态数据，客户端过滤）。 */
export var WIKI_PAGE = 20;
export function loadWikiMembers(q) {
  var key = q || "";
  if (wikiCache.routes && wikiCache.sites && wikiCache.q === key) return Promise.resolve(wikiCache);
  if (wikiCache.inflight && wikiCache.q === key) return wikiCache.inflight;
  wikiCache.q = key;
  wikiCache.inflight = Promise.all([
    Api.listPublishedPage({ type: "route", limit: WIKI_PAGE, q: key || undefined }),
    Api.listPublishedPage({ type: "site", limit: WIKI_PAGE, q: key || undefined })
  ]).then(function (res) {
    wikiCache.inflight = null;
    var bad = res.filter(function (r) { return !r.ok; })[0];
    if (bad) { wikiCache.error = bad.error; return wikiCache; }
    wikiCache.routes = res[0].data.rows;
    wikiCache.sites = res[1].data.rows;
    wikiCache.routesCursor = res[0].data.cursor;
    wikiCache.sitesCursor = res[1].data.cursor;
    wikiCache.routesMore = res[0].data.has_more;
    wikiCache.sitesMore = res[1].data.has_more;
    wikiCache.error = null;
    return wikiCache;
  });
  return wikiCache.inflight;
}

export function loadMoreWiki(done) {
  /* 无更多：不是失败，交给控制器按 hasMore 收口；在途（单飞下基本不可达）也不误报失败 */
  if (!wikiCache.routesMore && !wikiCache.sitesMore) { if (done) done(true); return; }
  if (wikiCache.loadingMore) { if (done) done(true); return; }
  wikiCache.loadingMore = true;
  var q = state.routeParams.q || "";
  var jobs = [], failed = 0;
  /* 真实结果：任一子请求失败即 ok=false（成功侧已推进游标）；异常统一折成 ok:false */
  function track(p) {
    return p.catch(function () { return { ok: false }; }).then(function (r) {
      if (!r.ok) failed += 1;
      return r;
    });
  }
  if (wikiCache.routesMore) {
    jobs.push(track(Api.listPublishedPage({ type: "route", limit: WIKI_PAGE, q: q || undefined, cursor: wikiCache.routesCursor })).then(function (r) {
      if (!r.ok) return;
      wikiCache.routes = (wikiCache.routes || []).concat(r.data.rows);
      wikiCache.routesCursor = r.data.cursor;
      wikiCache.routesMore = r.data.has_more;
    }));
  }
  if (wikiCache.sitesMore) {
    jobs.push(track(Api.listPublishedPage({ type: "site", limit: WIKI_PAGE, q: q || undefined, cursor: wikiCache.sitesCursor })).then(function (r) {
      if (!r.ok) return;
      wikiCache.sites = (wikiCache.sites || []).concat(r.data.rows);
      wikiCache.sitesCursor = r.data.cursor;
      wikiCache.sitesMore = r.data.has_more;
    }));
  }
  Promise.all(jobs).then(function () {
    wikiCache.loadingMore = false;
    if (done) done(failed === 0);
  });
}

/* 资源库统一行 anatomy：索引 34×34 / 主体 1fr / 侧列 200；
   侧列 ≤3 行（来源标 + 类型 + 动作），作者/更新/评论在左 meta 行。
   official 行整行 a[href="#/k/<id>"]；成员行 article + 标题拉伸链接（作者/动作仍是独立链接）。 */
export function wikiRowType(r) {
  if (r.kind === "route") return "学习路线";
  if (r.kind === "member-site") return "外部站点";
  if (r.kind === "official") {
    if (r.cat === "docs") return "器件手册";
    if (r.cat === "heritage") return "课业传承";
    return siteKindOf(r.item) === "tool" ? "在线工具" : "外部站点";
  }
  return "资料";
}
export function wikiRow(r, i, tokens) {
  var official = r.kind === "official";
  var memberRoute = r.kind === "route";
  var it = official ? r.item : null;
  var d = official ? {} : (r.details || {});
  var href = official ? "#/k/" + encodeURIComponent(it.id) : "#/p/" + encodeURIComponent(r.id);
  var isTool = official && siteKindOf(it) === "tool";
  var rowClass = "res-row directory-row " + (official ? "is-official " : "is-member ")
    + (memberRoute ? "route-card" : (official && !isTool) ? "site-row resource-row" : "tool-card");
  var row = (official && !isTool)
    ? el("a", { class: rowClass, href: href, "data-row": it.id })
    : el("article", { class: rowClass, "data-row": official ? it.id : r.id });
  row.appendChild(el("span", { class: "res-index" }, el("span", { class: "res-index-n" }, String(i + 1).padStart(2, "0"))));
  var main = el("div", { class: "res-main directory-main" });
  var h3 = el("h3", { class: "res-h" });
  var titleText = official ? it.title : r.title;
  if (official && !isTool) {
    var span = el("span", { class: "res-title" });
    if (tokens && tokens.length) highlightInto(span, titleText, tokens); else span.textContent = titleText;
    h3.appendChild(span);
  } else {
    var a = el("a", { class: "res-title", href: href });
    if (tokens && tokens.length) highlightInto(a, titleText, tokens); else a.textContent = titleText;
    h3.appendChild(a);
  }
  main.appendChild(h3);
  var desc = official ? (it.summary || "") : (r.summary || firstLineOf(d.body) || d.why || "");
  if (desc) {
    var pdesc = el("p", { class: "res-desc" });
    if (tokens && tokens.length) highlightInto(pdesc, desc, tokens); else pdesc.textContent = desc;
    main.appendChild(pdesc);
  }
  var meta = el("div", { class: "res-meta" });
  if (!official) {
    var author = r.author || {};
    if (author.id) {
      meta.appendChild(el("a", { class: "res-author", href: "#/u/" + encodeURIComponent(author.id), "aria-label": "查看作者 " + (author.nickname || "成员") + " 的主页" }, author.nickname || "成员"));
    } else {
      meta.appendChild(el("span", { class: "res-author" }, author.nickname || "成员"));
    }
  }
  if (!official && r.kind === "route") {
    var tagList = Array.isArray(d.tags) ? d.tags : [];
    if (tagList.length) {
      tagList.slice(0, 3).forEach(function (t) { meta.appendChild(el("span", { class: "res-tag" }, String(t))); });
    } else if (d.difficulty) {
      meta.appendChild(el("span", { class: "res-tag" }, DIFF_LABEL[d.difficulty] || d.difficulty));
    }
    if (Array.isArray(d.stages) && d.stages.length) meta.appendChild(el("span", { class: "res-meta-n" }, d.stages.length + " 个阶段"));
    if (d.weeks) meta.appendChild(el("span", { class: "res-meta-n" }, d.weeks + " 周"));
  }
  if (!official) {
    var host = hostNote(d.site_url || d.url || r.url || "");
    if (host) meta.appendChild(el("span", { class: "res-host" }, host));
  }
  var updated = official ? it.updated : (r.updated_at || r.published_at);
  if (updated) {
    meta.appendChild(el("span", { class: "res-updated", title: absDateLabel(updated) }, "更新 · " + fmtRelativeDate(updated)));
  }
  if (!official) {
    var cc = wikiCommentChip(r);
    if (cc) meta.appendChild(cc);
  }
  if (meta.childNodes.length) main.appendChild(meta);
  row.appendChild(main);

  var side = el("div", { class: "res-side directory-side" });
  side.appendChild(el("span", { class: "src-badge " + (official ? "is-official" : "is-member") }, official ? "官方" : "成员"));
  side.appendChild(el("span", { class: "res-type" }, wikiRowType(r)));
  if (official && isTool) {
    var actions = el("div", { class: "res-actions" });
    var toolUrl = it.url ? resolveOfficialUrl(it.url) : "";
    if (toolUrl) {
      var open = el("a", { class: "res-go is-primary", href: toolUrl, target: "_blank", rel: "noopener noreferrer", "aria-label": "打开工具 " + it.title }, "打开工具");
      open.appendChild(svgIcon("ext", 12));
      actions.appendChild(open);
    }
    actions.appendChild(el("a", { class: "res-go is-quiet", href: href, "aria-label": "查看 " + it.title + " 详情" }, "详情"));
    side.appendChild(actions);
  } else if (official) {
    side.appendChild(el("span", { class: "res-go" }, ["打开资料", svgIcon("arrow-right", 13)]));
  } else {
    var go = el("a", { class: "res-go", href: href }, memberRoute ? "查看路线" : "查看详情");
    go.appendChild(svgIcon("arrow-right", 13));
    side.appendChild(go);
  }
  row.appendChild(side);
  return row;
}

export function wikiRowsFor(tab) {
  if (tab === "all") {
    return wikiRouteRows().concat(wikiOfficialItems("docs"), wikiOfficialItems("tools").concat(wikiMemberSites()), wikiOfficialItems("heritage"));
  }
  if (tab === "routes") return wikiRouteRows();
  if (tab === "docs") return wikiOfficialItems("docs");
  if (tab === "heritage") return wikiOfficialItems("heritage");
  return wikiOfficialItems("tools").concat(wikiMemberSites());
}
export function wikiRenderRow(r, i, tokens) { return wikiRow(r, i, tokens); }
/* 资源库行评论数：0 条不渲染（避免「0 条评论」占位） */
export function wikiCommentChip(r) {
  var n = r && r.comment_count;
  var c = (typeof n === "number" && isFinite(n) && n > 0) ? Math.floor(n) : 0;
  if (!c) return null;
  return el("span", { class: "comment-count" }, c + " 条评论");
}
export function wikiTabLabel(tab) {
  var t = WIKI_TABS.filter(function (x) { return x.key === tab; })[0];
  return t ? t.label : "资源库";
}

/* 资源库加载骨架：与行 anatomy 同几何（索引盒 + 标题/概览条 + 侧列条），reduced-motion 关闭 shimmer */
export function wikiSkeleton() {
  var box = el("div", { class: "wiki-skeleton", role: "status", "aria-busy": "true", "aria-live": "polite" });
  box.appendChild(el("span", { class: "visually-hidden" }, "正在加载资源库…"));
  var list = el("div", { class: "res-list is-skeleton", "aria-hidden": "true" });
  for (var i = 0; i < 8; i++) {
    var row = el("div", { class: "res-row directory-row is-skeleton" });
    row.appendChild(el("span", { class: "sk-bar res-index-sk" }));
    var main = el("div", { class: "res-main directory-main" });
    main.appendChild(el("span", { class: "sk-bar sk-title-bar" }));
    main.appendChild(el("span", { class: "sk-bar sk-desc-bar" }));
    row.appendChild(main);
    var side = el("div", { class: "res-side directory-side" });
    side.appendChild(el("span", { class: "sk-bar sk-side-bar" }));
    row.appendChild(side);
    list.appendChild(row);
  }
  box.appendChild(list);
  return box;
}

export async function renderWiki() {
  var q = state.routeParams.q || "";
  var TAB_KEYS = WIKI_TABS.map(function (t) { return t.key; });
  var tab = TAB_KEYS.indexOf(state.routeParams.tab || "") >= 0 ? state.routeParams.tab : "all";
  var src = (state.routeParams.src === "official" || state.routeParams.src === "member") ? state.routeParams.src : "";
  var tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  var panel = el("div", { class: "wiki-panel", id: "wiki-panel", role: "tabpanel" });
  var kindBox = el("div", { class: "filter-group", role: "group", "aria-labelledby": "kind-label", id: "kind-filters" });
  var siteFilters = el("div", { class: "filter-bar", id: "site-filters", hidden: true }, [
    el("div", { class: "filter-row" }, [
      el("span", { class: "filter-label", id: "kind-label" }, "类型"),
      kindBox
    ])
  ]);
  var srcBox = el("div", { class: "filter-group", role: "group", "aria-labelledby": "src-label", id: "src-filters-group" });
  var srcFilters = el("div", { class: "filter-bar", id: "src-filters", hidden: true }, [
    el("div", { class: "filter-row" }, [
      el("span", { class: "filter-label", id: "src-label" }, "来源"),
      srcBox
    ])
  ]);
  var tabsBox = el("nav", { class: "wiki-dir-nav", role: "tablist", "aria-label": "资源分类", id: "wiki-tabs" });
  var tabButtons = {};
  WIKI_TABS.forEach(function (t) {
    var b = el("button", {
      class: "wiki-tab wiki-dir-item", role: "tab", id: "wiki-tab-" + t.key,
      "data-tab": t.key, type: "button", "aria-controls": "wiki-panel",
      "aria-label": t.label + "，0 条"
    }, [
      wikiTabIcon(t.key),
      el("span", null, t.label),
      el("span", { class: "tab-n", id: "wiki-count-" + t.key, "aria-hidden": "true" }, "0")
    ]);
    b.addEventListener("click", function () { wikiGo(t.key, ""); });
    tabButtons[t.key] = b;
    tabsBox.appendChild(b);
  });
  var dir = el("aside", { class: "wiki-dir page-card", id: "wiki-dir", "aria-label": "资源目录" }, [
    el("p", { class: "wiki-dir-kicker" }, "资源目录"),
    tabsBox,
    el("div", { class: "wiki-dir-filters" }, [siteFilters, srcFilters])
  ]);

  var searchBox = el("div", { class: "search-box", role: "search" });
  searchBox.appendChild(svgIcon("search", 18));
  var searchInput = el("input", {
    id: "wiki-search", type: "search", placeholder: "搜索路线、手册、工具、课业资料或作者…",
    "aria-label": "搜索整个资源库", autocomplete: "off", maxlength: "60", value: q
  });
  searchBox.appendChild(searchInput);
  var clearBtn = el("button", { id: "wiki-search-clear", type: "button", "aria-label": "清除搜索", hidden: !q });
  clearBtn.appendChild(svgIcon("x", 15));
  searchBox.appendChild(clearBtn);
  var kbd = el("kbd", { class: "search-kbd", id: "wiki-search-kbd", "aria-hidden": "true", hidden: !!q }, "/");
  searchBox.appendChild(kbd);
  var main = el("div", { class: "wiki-main page-card" }, [searchBox, panel]);
  var layout = el("div", { class: "wiki-layout" }, [dir, main]);
  var h1 = heading("h1", "资源库");
  h1.id = "wiki-title";
  var wrap = el("div", { class: "wiki-wrap" }, [
    el("header", { class: "wiki-head" }, [
      h1,
      el("p", { class: "wiki-sub" }, "官方资料全文，成员路线与好站按索引呈现；个人内容在成员主页维护。")
    ]),
    layout
  ]);
  viewEl.appendChild(el("section", { class: "view view-in", id: "view-wiki" }, el("div", { class: "container" }, wrap)));
  focusHeading();

  var siteKind = "";
  function updateCounts() {
    var counts = {
      all: wikiRouteRows().length + wikiOfficialItems("docs").length + wikiOfficialItems("tools").length + wikiMemberSites().length + wikiOfficialItems("heritage").length,
      routes: wikiRouteRows().length,
      docs: wikiOfficialItems("docs").length,
      sites: wikiOfficialItems("tools").length + wikiMemberSites().length,
      heritage: wikiOfficialItems("heritage").length
    };
    WIKI_TABS.forEach(function (t) {
      var n = document.getElementById("wiki-count-" + t.key);
      if (n) n.textContent = String(counts[t.key] || 0);
      var b = tabButtons[t.key];
      if (b) b.setAttribute("aria-label", t.label + "，" + (counts[t.key] || 0) + " 条");
    });
  }

  function setTabState(cur) {
    WIKI_TABS.forEach(function (t) {
      var b = tabButtons[t.key];
      b.setAttribute("aria-selected", cur === t.key ? "true" : "false");
      b.tabIndex = cur === t.key ? 0 : -1;
    });
    panel.setAttribute("aria-labelledby", "wiki-tab-" + cur);
  }

  /* tablist 键盘：Arrow/Home/End 移动焦点（roving tabindex），Enter/Space 激活并清除搜索 */
  tabsBox.addEventListener("keydown", function (ev) {
    var keys = WIKI_TABS.map(function (t) { return t.key; });
    /* 以「当前焦点所在 tab」为基准移动（手动激活模式下焦点可能已离开选中 tab） */
    var focused = document.activeElement && document.activeElement.getAttribute ? document.activeElement : null;
    var focusKey = focused && focused.classList && focused.classList.contains("wiki-tab") ? focused.getAttribute("data-tab") : "";
    var idx = keys.indexOf(focusKey);
    if (idx < 0) idx = keys.indexOf(tab);
    if (idx < 0) idx = 0;
    var next = -1;
    if (ev.key === "ArrowRight" || ev.key === "ArrowDown") next = (idx + 1) % keys.length;
    else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") next = (idx - 1 + keys.length) % keys.length;
    else if (ev.key === "Home") next = 0;
    else if (ev.key === "End") next = keys.length - 1;
    else return;
    ev.preventDefault();
    var nextKey = keys[next];
    WIKI_TABS.forEach(function (t) { tabButtons[t.key].tabIndex = t.key === nextKey ? 0 : -1; });
    try { tabButtons[nextKey].focus(); } catch (_) { tabButtons[nextKey].focus(); }
  });

  function renderKindChips() {
    clear(kindBox);
    var tools = wikiOfficialItems("tools");
    var memberSites = wikiMemberSites();
    var toolCount = tools.filter(function (r) { return siteKindOf(r.item) === "tool"; }).length;
    var siteCount = tools.length - toolCount + memberSites.length;
    function chip(label, n, active, onClick) {
      var b = el("button", { class: "chip" + (active ? " is-active" : ""), type: "button", "aria-pressed": active ? "true" : "false" }, [
        label, el("span", { class: "chip-n" }, String(n))
      ]);
      b.addEventListener("click", onClick);
      return b;
    }
    kindBox.appendChild(chip("全部类型", toolCount + siteCount, !siteKind, function () { siteKind = ""; paint(); }));
    kindBox.appendChild(chip("在线工具", toolCount, siteKind === "tool", function () { siteKind = siteKind === "tool" ? "" : "tool"; paint(); }));
    kindBox.appendChild(chip("外部站点", siteCount, siteKind === "site", function () { siteKind = siteKind === "site" ? "" : "site"; paint(); }));
  }

  function renderSrcChips() {
    clear(srcBox);
    var officialCount = wikiOfficialItems("tools").length;
    var memberCount = wikiMemberSites().length;
    function chip(label, n, val) {
      var b = el("button", { class: "chip" + (src === val ? " is-active" : ""), type: "button", "aria-pressed": src === val ? "true" : "false" }, [
        label, el("span", { class: "chip-n" }, String(n))
      ]);
      b.addEventListener("click", function () { wikiGo(tab, null, src === val && val ? "" : val); });
      return b;
    }
    srcBox.appendChild(chip("全部来源", officialCount + memberCount, ""));
    srcBox.appendChild(chip("官方", officialCount, "official"));
    srcBox.appendChild(chip("成员", memberCount, "member"));
  }

  /* S107：加载更多交给控制器（哨兵自动 + 按钮兜底）；浏览态列表与搜索态分组共用同一实例 */
  function mountWikiMore() {
    wikiLoadMore = createLoadMoreController({
      host: panel,
      rowClass: "btn-row load-more-row",
      label: "加载更多资料",
      hasMore: function () { return !!(wikiCache.routesMore || wikiCache.sitesMore); },
      load: function (done) {
        loadMoreWiki(function (ok) {
          if (ok) appendMoreWiki();
          if (done) done(ok);
        });
      }
    });
    wikiLoadMore.mount();
  }
  /* S105：加载更多只追加新成员行，不重建 panel/分组 */
  function appendMoreWiki() {
    var rows = wikiRowsFor(tab).filter(function (r) { return wikiMatch(r, tokens); });
    if (tab === "sites" && siteKind) {
      rows = rows.filter(function (r) {
        if (r.kind === "member-site") return siteKind === "site";
        return siteKindOf(r.item) === siteKind;
      });
    }
    if (tab === "sites" && src) {
      rows = rows.filter(function (r) { return src === "member" ? r.kind === "member-site" : r.kind === "official"; });
    }
    var seen = {};
    Array.prototype.forEach.call(panel.querySelectorAll("[data-row]"), function (n) { seen[n.getAttribute("data-row")] = true; });
    var fresh = rows.filter(function (r) {
      var id = r.kind === "official" ? r.item.id : r.id;
      return !seen[id] && (r.kind === "route" || r.kind === "member-site");
    });
    if (!fresh.length) return;
    if (q) {
      fresh.forEach(function (r) {
        var key = r.kind === "route" ? "routes" : "sites";
        var sec = null;
        Array.prototype.forEach.call(panel.querySelectorAll(".global-group"), function (s) {
          if (!sec && s.getAttribute("data-group") === key) sec = s;
        });
        if (!sec) {
          sec = el("section", { class: "global-group", "data-group": key });
          var h = el("h2", { class: "global-head" }, (key === "routes" ? "学习路线" : "工具与站点") + " ");
          h.appendChild(el("span", { class: "global-n" }, "0"));
          sec.appendChild(h);
          sec.appendChild(el("div", { class: "res-list " + (key === "routes" ? "route-grid" : "tool-grid") }));
          var more = panel.querySelector(".load-more-row");
          if (more) panel.insertBefore(sec, more); else panel.appendChild(sec);
        }
        var box = sec.querySelector(".res-list");
        box.appendChild(wikiRenderRow(r, box.children.length, tokens));
        var n = sec.querySelector(".global-n");
        if (n) n.textContent = String(box.children.length);
      });
    } else {
      var list = panel.querySelector(".res-list");
      if (!list) return;
      fresh.forEach(function (r) { list.appendChild(wikiRenderRow(r, list.children.length, tokens)); });
    }
  }
  function renderList() {
    var rows = wikiRowsFor(tab).filter(function (r) { return wikiMatch(r, tokens); });
    if (tab === "sites" && siteKind) {
      rows = rows.filter(function (r) {
        if (r.kind === "member-site") return siteKind === "site";
        return siteKindOf(r.item) === siteKind;
      });
    }
    if (tab === "sites" && src) {
      rows = rows.filter(function (r) { return src === "member" ? r.kind === "member-site" : r.kind === "official"; });
    }
    clear(panel);
    if (q) {
      var groups = 0;
      function group(title, key, list) {
        if (!list.length) return;
        groups++;
        var sec = el("section", { class: "global-group" });
        var h = el("h2", { class: "global-head" }, title + " ");
        h.appendChild(el("span", { class: "global-n" }, String(list.length)));
        sec.appendChild(h);
        sec.setAttribute("data-group", key);
        var box = el("div", { class: "res-list " + (key === "routes" ? "route-grid" : (key === "sites" ? "tool-grid" : "resource-list")) });
        list.forEach(function (r, i) { box.appendChild(wikiRenderRow(r, i, tokens)); });
        sec.appendChild(box);
        panel.appendChild(sec);
      }
      var routes = wikiRouteRows().filter(function (r) { return wikiMatch(r, tokens); });
      var docs = wikiOfficialItems("docs").filter(function (r) { return wikiMatch(r, tokens); });
      var sites = wikiOfficialItems("tools").concat(wikiMemberSites()).filter(function (r) { return wikiMatch(r, tokens); });
      var heritage = wikiOfficialItems("heritage").filter(function (r) { return wikiMatch(r, tokens); });
      group("学习路线", "routes", routes);
      group("器件与手册", "docs", docs);
      group("工具与站点", "sites", sites);
      group("课业传承", "heritage", heritage);
      if ((wikiCache.routesMore || wikiCache.sitesMore) && groups) mountWikiMore();
      if (!groups) {
        panel.appendChild(emptyBlock({
          icon: "search", title: "没有找到匹配内容",
          text: "换个关键词，或清除搜索返回分类浏览。",
          actions: [
            el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { wikiGo(tab, ""); } }, "清除搜索"),
            el("a", { class: "btn btn-ghost btn-sm", href: "#/explore" }, "去作品页")
          ]
        }));
      }
      return;
    }
    if (!rows.length) {
      panel.appendChild(emptyBlock({
        icon: "inbox", title: tab === "routes" ? "还没有成员分享的学习路线" : "这一分类暂时没有资料",
        text: "条目来自官方资料与成员分享，不编造内容。",
        actions: [
          el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { wikiGo("all", ""); } }, "查看总览"),
          el("a", { class: "btn btn-ghost btn-sm", href: "#/explore" }, "去作品页")
        ]
      }));
      return;
    }
    var list = el("div", { class: "res-list " + (tab === "routes" ? "route-grid" : (tab === "sites" ? "tool-grid" : "resource-list")) });
    rows.forEach(function (r, i) { list.appendChild(wikiRenderRow(r, i, tokens)); });
    panel.appendChild(list);
    if (wikiCache.routesMore || wikiCache.sitesMore) mountWikiMore();
  }

  function paint() {
    /* 重绘前先断开上一实例（旧 observer 挂在即将被清空的 panel 上，不先断会泄漏/重复触发） */
    disposeWikiLoadMore();
    updateCounts();
    setTabState(tab);
    if (searchInput.value !== q) searchInput.value = q;
    clearBtn.hidden = !q;
    kbd.hidden = !!q;
    siteFilters.hidden = !!q || tab !== "sites";
    srcFilters.hidden = !!q || tab !== "sites";
    if (!siteFilters.hidden) renderKindChips();
    if (!srcFilters.hidden) renderSrcChips();
    renderList();
  }
  wikiPaint = paint;

  function wikiGo(nextTab, nextQ, nextSrc) {
    var qChanged = nextQ != null && nextQ !== q;
    var parts = [];
    if (nextTab && nextTab !== "all") parts.push("tab=" + encodeURIComponent(nextTab));
    var nq = nextQ == null ? q : nextQ;
    if (nq) parts.push("q=" + encodeURIComponent(nq));
    var nsrc = nextSrc === undefined ? src : nextSrc;
    if (nsrc) parts.push("src=" + encodeURIComponent(nsrc));
    var h = "#/wiki" + (parts.length ? "?" + parts.join("&") : "");
    if (location.hash !== h) history.replaceState(null, "", h);
    tab = nextTab || "all";
    q = nq;
    src = nsrc;
    tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
    state.routeParams.tab = tab;
    state.routeParams.q = q;
    state.routeParams.src = src;
    if (nextQ == null) window.scrollTo({ top: 0, behavior: "instant" });
    /* 关键词变化 → 成员条目重新走服务端搜索（官方链接仍本地过滤） */
    if (qChanged) {
      loadWikiMembers(q).then(function () {
        if (state.route === "/wiki") { if (!wikiCache.error) paint(); }
      });
      return;
    }
    paint();
  }
  searchInput.addEventListener("input", function () { wikiGo(tab, searchInput.value); });
  clearBtn.addEventListener("click", function () { wikiGo(tab, ""); try { searchInput.focus(); } catch (_) {} });

  panel.appendChild(wikiSkeleton());
  await loadWikiMembers(q);
  if (state.route !== "/wiki") return;
  paint();
  if (wikiCache.error) {
    disposeWikiLoadMore();
    clear(panel);
    panel.appendChild(errorBox(wikiCache.error, function () { wikiCache.routes = null; wikiCache.sites = null; wikiCache.error = null; renderWiki(); }));
  }
}
export var wikiPaint = null;

export function renderWikiDoc() {
  var id = state.routeParams.id || "";
  var found = navFind(id);
  var container = el("div", { class: "container" });
  var tabKey = found ? (found.cat && found.cat.id === "tools" ? "sites" : (found.cat && found.cat.id) || "docs") : "docs";
  var backHref = "#/wiki" + (tabKey !== "routes" ? "?tab=" + tabKey : "");
  var top = el("div", { class: "detail-top" }, [
    (function () {
      var a = el("a", { class: "back-link", id: "resource-back-link", href: backHref }, "返回资源库");
      a.insertBefore(svgIcon("arrow-left", 15), a.firstChild);
      return a;
    })()
  ]);
  container.appendChild(top);

  if (!found) {
    container.appendChild(emptyBlock({
      icon: "inbox", title: "没有找到这份资料",
      text: "链接可能已失效，或该条目不在根站 data/links.js 中。",
      actions: [el("a", { class: "btn btn-ghost btn-sm", href: "#/wiki" }, "返回资源库")]
    }));
    viewEl.appendChild(container);
    focusHeading();
    return;
  }

  var it = found.item;
  var catLabel = (found.cat && found.cat.name) || "协会资料";
  var packs = Array.isArray(it.pack) ? it.pack : [];
  var article = el("article", { class: "detail-article page-card" });
  var head = el("header");
  head.appendChild(el("p", { class: "dc-kicker" }, "KNOWLEDGE / " + catLabel));
  var flags = el("div", { class: "dc-flags" }, [el("span", { class: "src-badge" }, "协会资料")]);
  head.appendChild(flags);
  head.appendChild(heading("h1", it.title));
  if (it.summary) head.appendChild(el("p", { class: "dc-summary" }, it.summary));
  var metaLine = [];
  if (it.source) metaLine.push(it.source);
  if (it.updated) metaLine.push("更新 " + it.updated);
  if (it.size || it.format) metaLine.push([it.size, it.format].filter(Boolean).join(" · "));
  if (metaLine.length) head.appendChild(el("p", { class: "dc-meta-line" }, metaLine.join(" · ")));
  if (Array.isArray(it.tags) && it.tags.length) {
    head.appendChild(el("ul", { class: "dc-tags" }, it.tags.map(function (t) { return el("li", null, String(t)); })));
  }
  article.appendChild(head);

  var info = el("section", { class: "dc-section" }, [el("h3", null, "资料信息")]);
  var meta = el("div", { class: "dc-meta-list" });
  function metaRow(label, value) {
    var row = el("div");
    row.appendChild(el("i", null, label));
    row.appendChild(el("b", null, value));
    return row;
  }
  meta.appendChild(metaRow("分类", catLabel));
  if (it.source) meta.appendChild(metaRow("来源", it.source));
  if (it.size || it.format) meta.appendChild(metaRow("文件", [it.size, it.format].filter(Boolean).join(" · ")));
  if (it.updated) meta.appendChild(metaRow("更新", it.updated));
  if (packs.length) meta.appendChild(metaRow("资料包", packs.length + " 个"));
  info.appendChild(meta);
  article.appendChild(info);

  if (packs.length) {
    var packSec = el("section", { class: "dc-section" }, [el("h3", null, "资料包 · " + packs.length + " 个")]);
    var packList = el("div", { class: "pack-list" });
    packs.forEach(function (p) {
      var row = el("a", { class: "pack-row" + (p.id === found.packId ? " is-target" : ""), href: p.url, target: "_blank", rel: "noopener noreferrer" });
      var body = el("div", { class: "pack-body" });
      var title = el("div", { class: "pack-title" }, [svgIcon("download", 14), p.title || "资料包"]);
      body.appendChild(title);
      if (p.summary) body.appendChild(el("p", { class: "pack-summary" }, p.summary));
      row.appendChild(body);
      var bits = [p.size, p.format].filter(Boolean).join(" · ");
      if (bits) row.appendChild(el("span", { class: "pack-dl" }, bits));
      else row.appendChild(el("span", { class: "pack-dl" }, "下载"));
      packList.appendChild(row);
    });
    packSec.appendChild(packList);
    packSec.appendChild(el("p", { class: "resource-note" }, "官方资料直接读取根站 data/links.js（只读），社区不复制快照、不改内容。"));
    article.appendChild(packSec);
  }

  if (it.extractCode) article.appendChild(el("p", { class: "resource-note" }, "提取码：" + it.extractCode));
  if (it.allUrl) {
    article.appendChild(el("div", { class: "dc-section" }, [
      el("a", { class: "btn btn-ghost btn-sm", href: it.allUrl, target: "_blank", rel: "noopener noreferrer" }, "查看全部资料包")
    ]));
  }

  var rail = el("aside", { class: "detail-rail", "aria-label": "资料链接与信息" });
  var railCard = el("div", { class: "rail-card" });
  railCard.appendChild(el("p", { class: "rail-kicker" }, "资料链接"));
  if (it.url) {
    var primary = el("a", {
      class: "btn btn-primary btn-block", href: resolveOfficialUrl(it.url), target: "_blank", rel: "noopener noreferrer", id: "resource-primary"
    }, it.urlLabel || "资料下载");
    primary.appendChild(svgIcon("ext", 14));
    railCard.appendChild(primary);
  }
  if (it.allUrl) {
    railCard.appendChild(el("a", { class: "btn btn-ghost btn-block", href: it.allUrl, target: "_blank", rel: "noopener noreferrer" }, "全部资料包"));
  }
  railCard.appendChild(el("p", { class: "rail-note" }, it.url ? "链接直接来自根站 data/links.js，由协会维护。" : "该条目没有单独的外链，请使用资料包下载。"));
  var railMeta = el("div", { class: "rail-meta" });
  railMeta.appendChild(metaRow("分类", catLabel));
  if (it.source) railMeta.appendChild(metaRow("来源", it.source));
  if (it.updated) railMeta.appendChild(metaRow("更新", it.updated));
  railCard.appendChild(railMeta);
  var copy = el("button", { class: "copy-link", type: "button", id: "resource-copy-link" }, "复制本页链接");
  copy.insertBefore(svgIcon("copy", 14), copy.firstChild);
  copy.addEventListener("click", function () {
    var text = location.href;
    function done() {
      copy.lastChild.textContent = "已复制";
      copy.classList.add("is-done");
      setTimeout(function () { copy.lastChild.textContent = "复制本页链接"; copy.classList.remove("is-done"); }, 2400);
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, function () { copy.lastChild.textContent = "复制失败，请手动复制地址栏"; });
    else copy.lastChild.textContent = "复制失败，请手动复制地址栏";
  });
  railCard.appendChild(copy);
  rail.appendChild(railCard);

  var cols = el("div", { class: "detail-cols is-08" }, [article, rail]);
  container.appendChild(cols);
  var bottom = el("div", { class: "detail-bottom" });
  var back2 = el("a", { class: "back-link", href: backHref }, "返回资源库");
  back2.insertBefore(svgIcon("arrow-left", 15), back2.firstChild);
  bottom.appendChild(back2);
  container.appendChild(bottom);
  viewEl.appendChild(container);
  if (found.packId) {
    /* 资料包深链：#/k/<item>#<pack> 渲染后定位到 .is-target（reduced-motion 直接跳） */
    var target = container.querySelector(".pack-row.is-target");
    if (target) {
      var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setTimeout(function () {
        try { target.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" }); }
        catch (_) { try { target.scrollIntoView(); } catch (__) {} }
      }, 0);
    }
  }
  focusHeading();
}
