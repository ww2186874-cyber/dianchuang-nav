// 电创导航 · 成员社区 前端模块：wiki（拆分 R8；S110 资源库口径统一）
// 依赖见 docs/contracts/app-modules.md 与 wiki-consolidation.md：wiki → base/core/stores/api + row（S110）。
// 相对 import 一律带 .js；除 main 外不发起监听/启动等顶层副作用。
import { SVG_NS, WIKI_EMPTY_TABS, WIKI_TABS, clear, createLoadMoreController, debounce, el, emptyBlock, heading, svgIcon } from "./base.js";
import { markWikiList, navCat, navFind, navItemsOf, resolveOfficialUrl, wikiCache, wikiCounts, wikiSession } from "./stores.js";
import { Api, errorBox, focusHeading, state, viewEl } from "./core.js";
import { resourceRow } from "./row.js";

/* S107：资源库「加载更多」控制器（浏览态分组 / 搜索态分组共用）。模块私有；
   重绘（paint）前 dispose，路由离开由 main 的 onRouteLeave 调 disposeWikiLoadMore()。 */
var wikiLoadMore = null;
export function disposeWikiLoadMore() {
  if (!wikiLoadMore) return;
  wikiLoadMore.dispose();
  wikiLoadMore = null;
}

/* ══════════ 资源库（08 目录式；官方资料只读 ../data/links.js） ══════════ */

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
    return { kind: "route", id: row.id, title: row.title, summary: row.summary, details: d, author: row.author || {}, publishedAt: row.published_at, updatedAt: row.updated_at, isFeatured: !!row.is_featured, commentCount: row.comment_count, href: "#/p/" + encodeURIComponent(row.id) };
  });
}
export function wikiMemberSites() {
  return (wikiCache.sites || []).map(function (row) {
    var d = row.details || {};
    return { kind: "member-site", id: row.id, title: row.title, summary: row.summary, details: d, author: row.author || {}, publishedAt: row.published_at, updatedAt: row.updated_at, isFeatured: !!row.is_featured, commentCount: row.comment_count, href: "#/p/" + encodeURIComponent(row.id) };
  });
}
export function wikiOfficialItems(catId) {
  return navItemsOf(catId).map(function (it) {
    var tool = siteKindOf(it) === "tool";
    return {
      kind: "official", cat: catId, item: it, id: it.id, title: it.title, summary: it.summary || "",
      updatedAt: it.updated, href: "#/k/" + encodeURIComponent(it.id),
      primary: { href: resolveOfficialUrl(it.url || ""), label: it.urlLabel || (tool ? "打开工具" : "资料下载") }
    };
  });
}
export function siteKindOf(it) {
  return /^tools\//.test(it.url || "") ? "tool" : "site";
}
/* 官方本地过滤：token 规则必须与后端一致（按空白切分、全 token AND；契约 §2.2） */
export function haystackOf(r) {
  var bits = [r.title, r.summary];
  if (r.kind === "official") bits.push((r.item.tags || []).join(" "), r.item.source || "", r.item.url || "");
  return bits.join(" ").toLowerCase();
}
export function wikiMatch(r, tokens) {
  if (!tokens.length) return true;
  var hay = haystackOf(r);
  return tokens.every(function (t) { return hay.indexOf(t) !== -1; });
}
function tokenize(q) { return String(q || "").toLowerCase().split(/\s+/).filter(Boolean); }

/* S94/S110：成员条目走服务端分页 + 服务端搜索/排序；官方链接仍是本地静态数据（客户端过滤）。 */
export var WIKI_PAGE = 20;

function loadWikiCounts() {
  if (wikiCounts.routes != null && wikiCounts.sites != null) return Promise.resolve(wikiCounts);
  if (wikiCounts.inflight) return wikiCounts.inflight;
  wikiCounts.inflight = Api.publishedTypeCounts({ types: ["route", "site"] }).then(function (r) {
    wikiCounts.inflight = null;
    if (r.ok) {
      wikiCounts.routes = Number(r.data.route) || 0;
      wikiCounts.sites = Number(r.data.site) || 0;
    }
    return wikiCounts;
  });
  return wikiCounts.inflight;
}

function wikiCacheKey(q, sort) { return (q || "") + "|" + (sort === "updated" ? "updated" : "published"); }
function wikiSortArg(sort) { return sort === "updated" ? "updated" : "published"; }

export function loadWikiMembers(q, sort) {
  var key = wikiCacheKey(q, sort);
  if (wikiCache.routes && wikiCache.sites && wikiCache.q === key) return Promise.resolve(wikiCache);
  if (wikiCache.inflight && wikiCache.q === key) return wikiCache.inflight;
  wikiCache.q = key;
  wikiCache.inflight = Promise.all([
    Api.listPublishedPage({ type: "route", limit: WIKI_PAGE, q: q || undefined, sort: wikiSortArg(sort) }),
    Api.listPublishedPage({ type: "site", limit: WIKI_PAGE, q: q || undefined, sort: wikiSortArg(sort) })
  ]).then(function (res) {
    wikiCache.inflight = null;
    if (wikiCache.q !== key) return wikiCache; /* 过期响应丢弃（debounce + seq 的第二道保险） */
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
  var sort = wikiSortArg(state.routeParams.sort);
  var jobs = [], failed = 0;
  /* 真实结果：任一子请求失败即 ok=false（成功侧已推进游标）；异常统一折成 ok:false */
  function track(p) {
    return p.catch(function () { return { ok: false }; }).then(function (r) {
      if (!r.ok) failed += 1;
      return r;
    });
  }
  if (wikiCache.routesMore) {
    jobs.push(track(Api.listPublishedPage({ type: "route", limit: WIKI_PAGE, q: q || undefined, cursor: wikiCache.routesCursor, sort: sort })).then(function (r) {
      if (!r.ok) return;
      wikiCache.routes = (wikiCache.routes || []).concat(r.data.rows);
      wikiCache.routesCursor = r.data.cursor;
      wikiCache.routesMore = r.data.has_more;
    }));
  }
  if (wikiCache.sitesMore) {
    jobs.push(track(Api.listPublishedPage({ type: "site", limit: WIKI_PAGE, q: q || undefined, cursor: wikiCache.sitesCursor, sort: sort })).then(function (r) {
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

function officialSort(rows, sort) {
  if (sort !== "updated") return rows;
  return rows.slice().sort(function (a, b) {
    var x = String((a.item && a.item.updated) || "");
    var y = String((b.item && b.item.updated) || "");
    if (x === y) return 0;
    return x < y ? 1 : -1; /* 字典序 = 时间序；缺失（空串）按最旧 */
  });
}
function isMember(r) { return r.kind === "route" || r.kind === "member-site"; }

/* ══════════ 资源库视图 ══════════ */
var GROUP_TITLES = { routes: "学习路线", docs: "器件与手册", sites: "工具与站点", heritage: "课业传承" };
var GROUP_ORDER = ["routes", "docs", "sites", "heritage"];

function wikiSkeleton() {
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
  var tab0 = state.routeParams.tab || "all";
  var q0 = state.routeParams.q || "";
  var src0 = (state.routeParams.src === "official" || state.routeParams.src === "member") ? state.routeParams.src : "";
  var sort0 = state.routeParams.sort === "updated" ? "updated" : "published";

  var panel = el("div", { class: "wiki-panel", id: "wiki-panel", role: "tabpanel" });
  var kindBox = el("div", { class: "filter-group", role: "group", "aria-labelledby": "kind-label", id: "kind-filters" });
  var siteFilters = el("div", { class: "filter-bar", id: "site-filters", hidden: true }, [
    el("div", { class: "filter-row" }, [
      el("span", { class: "filter-label", id: "kind-label" }, "类型"),
      kindBox
    ])
  ]);
  var srcBox = el("div", { class: "filter-group", role: "group", "aria-labelledby": "src-label", id: "src-filters-group" });
  var srcFilters = el("div", { class: "filter-bar", id: "src-filters" }, [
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
    b.addEventListener("click", function () { go({ tab: t.key, q: "" }); });
    tabButtons[t.key] = b;
    tabsBox.appendChild(b);
  });
  /* tablist 键盘：Arrow/Home/End + roving tabindex（a11y 基线；激活 tab 清除搜索，沿用旧行为） */
  tabsBox.addEventListener("keydown", function (ev) {
    if (["ArrowRight", "ArrowLeft", "Home", "End"].indexOf(ev.key) < 0) return;
    ev.preventDefault();
    var idx = WIKI_TABS.map(function (t) { return t.key; }).indexOf(tab);
    if (idx < 0) idx = 0;
    var nextKey;
    if (ev.key === "Home") nextKey = WIKI_TABS[0].key;
    else if (ev.key === "End") nextKey = WIKI_TABS[WIKI_TABS.length - 1].key;
    else nextKey = WIKI_TABS[(idx + (ev.key === "ArrowRight" ? 1 : WIKI_TABS.length - 1)) % WIKI_TABS.length].key;
    WIKI_TABS.forEach(function (t) { tabButtons[t.key].tabIndex = t.key === nextKey ? 0 : -1; });
    tabButtons[nextKey].focus();
    go({ tab: nextKey, q: "" });
  });
  var dir = el("aside", { class: "wiki-dir page-card", id: "wiki-dir", "aria-label": "资源目录" }, [
    el("p", { class: "wiki-dir-kicker" }, "资源目录"),
    tabsBox,
    el("div", { class: "wiki-dir-filters" }, [siteFilters, srcFilters])
  ]);

  var searchBox = el("div", { class: "search-box", role: "search" });
  searchBox.appendChild(svgIcon("search", 18));
  var searchInput = el("input", {
    id: "wiki-search", type: "search", placeholder: "搜索标题、内容、标签或作者…",
    "aria-label": "搜索整个资源库", autocomplete: "off", maxlength: "60", value: q0
  });
  searchBox.appendChild(searchInput);
  var clearBtn = el("button", { id: "wiki-search-clear", type: "button", "aria-label": "清除搜索", hidden: !q0 });
  clearBtn.appendChild(svgIcon("x", 15));
  searchBox.appendChild(clearBtn);
  var kbd = el("kbd", { class: "search-kbd", id: "wiki-search-kbd", "aria-hidden": "true", hidden: !!q0 }, "/");
  searchBox.appendChild(kbd);

  /* 工具栏：搜索命中数（共 N 条）+ 排序两态 */
  var totalEl = el("span", { class: "result-total", id: "wiki-total", hidden: true });
  var sortSel = el("select", { id: "wiki-sort", class: "wiki-sort-select", "aria-label": "排序方式" }, [
    el("option", { value: "published" }, "最近发布"),
    el("option", { value: "updated" }, "最近更新")
  ]);
  sortSel.value = sort0;
  sortSel.addEventListener("change", function () { go({ sort: sortSel.value === "updated" ? "updated" : "published" }); });
  var toolbar = el("div", { class: "filter-bar wiki-toolbar" }, [
    el("div", { class: "filter-row" }, [
      el("span", { class: "filter-label", id: "wiki-sort-label" }, "排序"),
      sortSel,
      totalEl
    ])
  ]);

  var main = el("div", { class: "wiki-main page-card" }, [searchBox, toolbar, panel]);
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

  var tab = tab0, q = q0, src = src0, sort = sort0;
  var tokens = tokenize(q);
  var siteKind = "";
  var searchSeq = 0;
  var lastViewId = wikiSession.lastViewId || "";
  var restoreY = wikiSession.listScrollY || 0;
  wikiSession.listScrollY = 0;

  /* ── 计数：官方本地常量 + 成员条数（RPC 首次一次，与已加载行数解耦；契约 §2.1） ── */
  function officialCount(cat) { return wikiOfficialItems(cat).length; }
  function tabCounts() {
    var routes = wikiCounts.routes || 0, sites = wikiCounts.sites || 0;
    var docs = officialCount("docs"), tools = officialCount("tools"), heritage = officialCount("heritage");
    return { all: routes + sites + docs + tools + heritage, routes: routes, docs: docs, sites: tools + sites, heritage: heritage };
  }
  function updateCounts() {
    var c = tabCounts();
    WIKI_TABS.forEach(function (t) {
      var b = tabButtons[t.key];
      var n = c[t.key] || 0;
      var num = b.querySelector(".tab-n");
      if (num) num.textContent = String(n);
      b.setAttribute("aria-label", t.label + "，" + n + " 条");
    });
  }

  function renderKindChips() {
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
    clear(kindBox);
    kindBox.appendChild(chip("全部类型", toolCount + siteCount, !siteKind, function () { siteKind = ""; paint(); }));
    kindBox.appendChild(chip("在线工具", toolCount, siteKind === "tool", function () { siteKind = siteKind === "tool" ? "" : "tool"; paint(); }));
    kindBox.appendChild(chip("外部站点", siteCount, siteKind === "site", function () { siteKind = siteKind === "site" ? "" : "site"; paint(); }));
  }
  function renderSrcChips() {
    clear(srcBox);
    var officialTotal = officialCount("docs") + officialCount("tools") + officialCount("heritage") + officialCount("hardware") + officialCount("software") + officialCount("learning");
    var memberTotal = (wikiCounts.routes || 0) + (wikiCounts.sites || 0);
    function chip(label, n, val) {
      var b = el("button", { class: "chip" + (src === val ? " is-active" : ""), type: "button", "aria-pressed": src === val ? "true" : "false" }, [
        label, el("span", { class: "chip-n" }, String(n))
      ]);
      b.addEventListener("click", function () { go({ src: src === val && val ? "" : val }); });
      return b;
    }
    srcBox.appendChild(chip("全部来源", officialTotal + memberTotal, ""));
    srcBox.appendChild(chip("官方", officialTotal, "official"));
    srcBox.appendChild(chip("成员", memberTotal, "member"));
  }

  /* ── 过滤（src 全 tab；类型 chips 只在 sites tab；搜索态保留；契约 §2.4） ── */
  function passSrc(r) {
    if (!src) return true;
    return src === "official" ? r.kind === "official" : isMember(r);
  }
  function passKind(r) {
    if (tab !== "sites" || !siteKind) return true;
    if (r.kind === "official") return siteKindOf(r.item) === siteKind;
    return siteKind === "site"; /* 成员网站推荐归「外部站点」 */
  }
  function officialRows(cat) {
    return officialSort(wikiOfficialItems(cat).filter(function (r) { return wikiMatch(r, tokens); }), sort)
      .filter(passSrc).filter(passKind);
  }
  function memberRows(kind) {
    var rows = kind === "route" ? wikiRouteRows() : wikiMemberSites();
    return rows.filter(passSrc).filter(passKind); /* 服务端已按 q 过滤，不再二次 token 过滤（契约 §2.2） */
  }

  /* ── 分组渲染（总览与搜索态同一套；契约 §2.5） ── */
  function groupRows() {
    return {
      routes: memberRows("route"),
      docs: officialRows("docs"),
      sites: officialRows("tools").concat(memberRows("site")),
      heritage: officialRows("heritage")
    };
  }
  function tabRows() {
    if (tab === "routes") return memberRows("route");
    if (tab === "docs") return officialRows("docs");
    if (tab === "sites") return officialRows("tools").concat(memberRows("site"));
    if (tab === "heritage") return officialRows("heritage");
    return [];
  }
  function rowNode(r, i) {
    return resourceRow(r, { index: i, tokens: tokens, lastView: !!(lastViewId && r.id === lastViewId) });
  }
  function makeGroup(key, rows) {
    var sec = el("section", { class: "global-group", "data-group": key });
    var h = el("h2", { class: "global-head" }, GROUP_TITLES[key] + " ");
    h.appendChild(el("span", { class: "global-n" }, String(rows.length)));
    sec.appendChild(h);
    var box = el("div", { class: "res-list " + (key === "routes" ? "route-grid" : (key === "sites" ? "tool-grid" : "resource-list")) });
    rows.forEach(function (r, i) { box.appendChild(rowNode(r, i)); });
    sec.appendChild(box);
    return sec;
  }
  function mountMore() {
    if (wikiLoadMore) return;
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
  function emptyBlockNode(title, text) {
    return emptyBlock({
      icon: "inbox", title: title, text: text,
      actions: [
        el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { go({ tab: "all", q: "", src: "" }); } }, "查看总览"),
        el("a", { class: "btn btn-ghost btn-sm", href: "#/explore" }, "去作品页")
      ]
    });
  }
  function renderList() {
    clear(panel);
    var cat = WIKI_EMPTY_TABS.indexOf(tab) >= 0 ? navCat(tab) : null;
    if (cat) {
      /* 空分类页（契约 D6）：标题行 = description，空态文案 = empty（数据字段原文，不加解释性小字） */
      var sec = el("section", { class: "global-group", "data-group": tab });
      sec.appendChild(el("h2", { class: "global-head" }, cat.description || cat.name || ""));
      sec.appendChild(emptyBlock({ icon: "inbox", title: cat.name || "资料", text: cat.empty || "" }));
      panel.appendChild(sec);
      return;
    }
    var groups = groupRows();
    var hasGroup = GROUP_ORDER.some(function (k) { return groups[k].length > 0; });
    if (tab === "all" || q) {
      if (!hasGroup) {
        panel.appendChild(q
          ? emptyBlock({ icon: "search", title: "没有找到匹配内容", text: "换个关键词，或清除搜索返回分类浏览。", actions: [
            el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { go({ q: "" }); } }, "清除搜索"),
            el("a", { class: "btn btn-ghost btn-sm", href: "#/explore" }, "去作品页")
          ] })
          : emptyBlockNode("这一分类暂时没有资料", "条目来自官方资料与成员分享。"));
        return;
      }
      GROUP_ORDER.forEach(function (k) { if (groups[k].length) panel.appendChild(makeGroup(k, groups[k])); });
      mountMore();
      return;
    }
    var rows = tabRows();
    if (!rows.length) {
      /* src=official 等筛选后为空：渲染空态而不是静默（契约 §2.4） */
      panel.appendChild(emptyBlockNode(tab === "routes" ? "还没有成员分享的学习路线" : "这一分类暂时没有资料", "条目来自官方资料与成员分享。"));
      return;
    }
    var list = el("div", { class: "res-list " + (tab === "routes" ? "route-grid" : (tab === "sites" ? "tool-grid" : "resource-list")) });
    rows.forEach(function (r, i) { list.appendChild(rowNode(r, i)); });
    panel.appendChild(list);
    mountMore();
  }

  /* 加载更多：按组追加到对应 .res-list（不重建面板、不劈段；契约 §2.5） */
  function appendMoreWiki() {
    var seen = {};
    Array.prototype.forEach.call(panel.querySelectorAll("[data-row]"), function (n) { seen[n.getAttribute("data-row")] = true; });
    var routes = memberRows("route").filter(function (r) { return !seen[r.id]; });
    var sites = memberRows("site").filter(function (r) { return !seen[r.id]; });
    if (!routes.length && !sites.length) return;
    function groupBox(key) {
      var sec = null;
      Array.prototype.forEach.call(panel.querySelectorAll(".global-group"), function (s) {
        if (!sec && s.getAttribute("data-group") === key) sec = s;
      });
      if (!sec) {
        sec = makeGroup(key, []);
        var nextKey = GROUP_ORDER[GROUP_ORDER.indexOf(key) + 1];
        var anchor = null;
        if (nextKey) {
          Array.prototype.forEach.call(panel.querySelectorAll(".global-group"), function (s) {
            if (!anchor && s.getAttribute("data-group") === nextKey) anchor = s;
          });
        }
        var more = panel.querySelector(".load-more-row");
        if (anchor) panel.insertBefore(sec, anchor);
        else if (more) panel.insertBefore(sec, more);
        else panel.appendChild(sec);
      }
      return sec.querySelector(".res-list");
    }
    function addTo(key, rows) {
      if (!rows.length) return;
      var box = groupBox(key);
      rows.forEach(function (r) {
        box.appendChild(resourceRow(r, { index: box.children.length, tokens: tokens, lastView: !!(lastViewId && r.id === lastViewId) }));
      });
      var sec = box.parentNode;
      var n = sec.querySelector(".global-n");
      if (n) n.textContent = String(box.children.length);
    }
    addTo("routes", routes);
    addTo("sites", sites);
  }

  function syncHash() {
    var parts = [];
    if (tab !== "all") parts.push("tab=" + encodeURIComponent(tab));
    if (q) parts.push("q=" + encodeURIComponent(q));
    if (src) parts.push("src=" + encodeURIComponent(src));
    if (sort === "updated") parts.push("sort=updated");
    var h = "#/wiki" + (parts.length ? "?" + parts.join("&") : "");
    if (location.hash !== h) { try { history.replaceState(null, "", h); } catch (_) { /* ignore */ } }
    state.routeParams.tab = tab;
    state.routeParams.q = q;
    state.routeParams.src = src;
    state.routeParams.sort = sort;
  }

  function paint(opts) {
    opts = opts || {};
    disposeWikiLoadMore();
    updateCounts();
    setTabState();
    if (searchInput.value !== q) searchInput.value = q;
    clearBtn.hidden = !q;
    kbd.hidden = !!q;
    siteFilters.hidden = tab !== "sites";
    if (!siteFilters.hidden) renderKindChips();
    renderSrcChips();
    sortSel.value = sort;
    renderList();
    markWikiList(location.hash, panel.querySelectorAll("[data-row]").length);
    /* 搜索态「共 N 条」：成员命中（服务端计数）+ 官方本地命中（契约 §2.2） */
    if (q) {
      totalEl.hidden = false;
      totalEl.textContent = "共 " + (opts.total == null ? "…" : opts.total) + " 条";
    } else {
      totalEl.hidden = true;
      totalEl.textContent = "";
    }
    if (opts.restoreScroll) {
      var y = restoreY;
      restoreY = 0;
      if (y > 0) requestAnimationFrame(function () { window.scrollTo(0, y); });
    }
  }
  wikiPaint = paint;

  function setTabState() {
    WIKI_TABS.forEach(function (t) {
      var b = tabButtons[t.key];
      var on = t.key === tab;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
    });
  }

  function memberHitCount() {
    if (tab === "docs" || tab === "heritage") return Promise.resolve(0);
    if (tab === "sites" && siteKind === "tool") return Promise.resolve(0);
    var types = tab === "routes" ? ["route"] : (tab === "sites" ? ["site"] : ["route", "site"]);
    return Api.countPublished({ q: q, types: types }).then(function (r) { return r.ok ? Number(r.data) || 0 : 0; });
  }
  function officialHitCount() {
    var groups = groupRows();
    if (tab === "routes") return 0;
    if (tab === "docs") return groups.docs.length;
    if (tab === "sites") return groups.sites.filter(function (r) { return r.kind === "official"; }).length;
    if (tab === "heritage") return groups.heritage.length;
    return groups.docs.length + groups.sites.filter(function (r) { return r.kind === "official"; }).length + groups.heritage.length;
  }
  function computeTotal() {
    return memberHitCount().then(function (n) { return n + officialHitCount(); });
  }

  function go(next) {
    next = next || {};
    var nTab = next.tab !== undefined ? next.tab : tab;
    var nQ = next.q !== undefined ? next.q : q;
    var nSrc = next.src !== undefined ? next.src : src;
    var nSort = next.sort !== undefined ? next.sort : sort;
    var reload = (nQ !== q) || (nSort !== sort);
    var filterChanged = next.tab !== undefined || next.src !== undefined || next.sort !== undefined || next.q !== undefined;
    tab = nTab; q = nQ; src = nSrc; sort = nSort;
    tokens = tokenize(q);
    if (filterChanged) { wikiSession.lastViewId = ""; lastViewId = ""; }
    if (next.scrollTop !== false) window.scrollTo({ top: 0, behavior: "instant" });
    syncHash();
    if (reload) {
      loadWikiMembers(q, sort).then(function () {
        if (state.route !== "/wiki") return;
        if (wikiCache.error) { renderError(); return; }
        afterLoad();
      });
      return;
    }
    afterLoad();
  }
  function afterLoad() {
    if (!q) { paint(); return; }
    computeTotal().then(function (total) {
      if (state.route !== "/wiki") return;
      paint({ total: total });
    });
  }
  function renderError() {
    disposeWikiLoadMore();
    clear(panel);
    panel.appendChild(errorBox(wikiCache.error, function () {
      wikiCache.routes = null; wikiCache.sites = null; wikiCache.error = null; wikiCache.q = null;
      renderWiki();
    }));
  }

  /* ── 搜索：debounce 200ms + seq 防乱序（与 admin 基建同口径；Enter 立即提交） ── */
  function runSearch() {
    var val = searchInput.value;
    var mySeq = ++searchSeq;
    loadWikiMembers(val, sort).then(function () {
      if (mySeq !== searchSeq || state.route !== "/wiki") return;
      if (wikiCache.error) { q = val; renderError(); return; }
      q = val; tokens = tokenize(q);
      wikiSession.lastViewId = ""; lastViewId = "";
      syncHash();
      afterLoad();
    });
  }
  var debouncedSearch = debounce(runSearch, 200);
  searchInput.addEventListener("input", function () { debouncedSearch(); });
  searchInput.addEventListener("keydown", function (ev) {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    debouncedSearch.cancel();
    runSearch();
  });
  clearBtn.addEventListener("click", function () {
    debouncedSearch.cancel();
    searchInput.value = "";
    runSearch();
    try { searchInput.focus(); } catch (_) { /* ignore */ }
  });

  panel.appendChild(wikiSkeleton());
  await Promise.all([loadWikiMembers(q, sort), loadWikiCounts()]);
  if (state.route !== "/wiki") return;
  if (wikiCache.error) {
    renderError();
    focusHeading();
    return;
  }
  paint({ restoreScroll: true });
  if (q) {
    computeTotal().then(function (total) {
      if (state.route !== "/wiki") return;
      totalEl.hidden = false;
      totalEl.textContent = "共 " + total + " 条";
    });
  }
  /* G-E：从详情返回时把焦点还给「上次查看」行的标题链（无则聚焦页标题） */
  var lastRow = null;
  if (lastViewId) {
    Array.prototype.forEach.call(panel.querySelectorAll(".res-row"), function (n) {
      if (!lastRow && n.getAttribute("data-row") === lastViewId) lastRow = n;
    });
  }
  var lastTitle = lastRow ? lastRow.querySelector(".res-title") : null;
  if (lastTitle) {
    try { lastTitle.focus({ preventScroll: true }); } catch (_) { try { lastTitle.focus(); } catch (__) {} }
  } else {
    focusHeading();
  }
}
export var wikiPaint = null;

/* ── 官方资料详情页（#/k/<id>）：返回链按来源恢复（契约 §4） ── */
export function renderWikiDoc() {
  var id = state.routeParams.id || "";
  var found = navFind(id);
  var container = el("div", { class: "container" });
  var tabKey = found ? (found.cat && found.cat.id === "tools" ? "sites" : (found.cat && found.cat.id) || "docs") : "docs";
  var fallback = "#/wiki" + (tabKey !== "routes" ? "?tab=" + tabKey : "");
  /* S110：来源感知返回 —— 从 wiki 进详情时回到原 hash（含 tab/q/src/sort），否则回到归属 tab */
  var backHref = wikiSession.listHash || fallback;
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