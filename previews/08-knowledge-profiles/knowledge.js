/* 电创导航 · 知识库与成员主页原型（previews/08-knowledge-profiles，仅桌面）—— 交互逻辑
 * 内容模型：路线归成员个人所有（在作者主页维护）；知识库只做结构化学习路线的聚合索引。
 * 信息架构（第五轮）：知识库不重复社区内容——不收录网站目录/工具/普通帖子；
 *   网站与工具、动态讨论在 07 社区探索浏览。成员主页保留作者自己的完整内容（含网站推荐）。
 * 成员主页与知识库两个入口渲染同一份合并模型（member-data fixture + routes-data 扩展），
 * 不重复录入、不写回任何正式源、不连接真实云。
 * 路由：#/wiki?dir=&diff=&author=&q= ｜ #/u/<member>?tab=routes|works|sites|about
 *      ｜ #/u/<member>/route/<routeId>
 * 全局导航：首页/社区探索/知识库/关于（06/07/08 统一）；品牌 logo 回 06 首页；
 * 知识库视图、成员公开主页与路线详情都归「知识库」section（顶栏激活态一致）。
 * 主页→路线→返回、知识库→路线→返回：保留各自筛选与滚动位置；显式返回按当前来源语境；
 * 浏览器后退可用。演示身份只持久化身份键（localStorage，默认匿名），与 06/07 一致。
 * 只有作者本人视角显示编辑入口；其他成员/匿名看到公开阅读视图；管理操作仅演示。
 * 动效仅克制的视图/列表淡入；reduced-motion 下直接可见、功能不变。
 */
(function () {
  "use strict";

  var NAV = window.NAV_DATA;
  var MEMBER = window.MEMBER_DEMO_DATA;
  var ROUTE = window.ROUTE_DEMO_DATA;
  if (!NAV || !MEMBER || !ROUTE) {
    document.getElementById("route-grid").innerHTML =
      '<div class="empty-block"><h2>没有读到数据</h2><p>请确认 links-data.js、member-data.js 与 routes-data.js 先于本脚本加载。</p></div>';
    return;
  }

  /* ── 常量 ── */
  var DIRS = [
    { id: "embedded", name: "嵌入式硬件" },
    { id: "driver", name: "驱动与固件" }
  ];
  var DIFFICULTY = { beginner: "入门", intermediate: "进阶", advanced: "高阶" };
  var DIFFS = [
    { id: "beginner", name: "入门" },
    { id: "intermediate", name: "进阶" },
    { id: "advanced", name: "高阶" }
  ];
  var TYPE_LABEL = { board: "板子", driver: "驱动", route: "路线", site: "好站" };
  var COMMUNITY = "../07-community-explore/index.html";
  /* 知识库分类：学习路线 + 静态资料（器件手册 / 工具与站点 / 课业传承） */
  var RESOURCE_TABS = [
    { id: "routes", name: "学习路线" },
    { id: "docs", name: "器件与手册" },
    { id: "sites", name: "工具与站点" },
    { id: "heritage", name: "课业传承" }
  ];
  var OFFICIAL_TAB = { docs: "docs", tools: "sites", heritage: "heritage" };
  function tabName(id) {
    for (var i = 0; i < RESOURCE_TABS.length; i++) if (RESOURCE_TABS[i].id === id) return RESOURCE_TABS[i].name;
    return "知识库";
  }
  var IDENTITIES = {
    anon: { key: "anon", label: "匿名访客", nickname: "", initial: "", role: "anon" },
    c: { key: "c", label: "获批成员 · 联调测试C", nickname: "联调测试C", initial: "C", role: "approved", author: "c" },
    a: { key: "a", label: "获批成员 · 联调测试A", nickname: "联调测试A", initial: "A", role: "approved", author: "a" },
    admin: { key: "admin", label: "管理员 · 演示", nickname: "演示管理员", initial: "管", role: "admin" }
  };

  /* 演示身份：只持久化身份键（与 06/07 同一 key），默认匿名；不存任何真实个人资料或会话。 */
  var IDENTITY_KEY = "dc-nav-demo-identity-v1";
  function readIdentity() {
    try {
      var v = localStorage.getItem(IDENTITY_KEY);
      if (IDENTITIES[v]) return v;
    } catch (e) { /* 无 localStorage 时退回匿名 */ }
    return "anon";
  }
  function storeIdentity(key) {
    try { localStorage.setItem(IDENTITY_KEY, key); } catch (e) { /* 仅演示身份，忽略持久化失败 */ }
  }

  /* ── 工具 ── */
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null && text !== "") n.textContent = text;
    return n;
  }
  var ICONS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    "arrow-left": '<path d="M19 12H5m6 6-6-6 6-6"/>',
    "arrow-right": '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    ext: '<path d="M7 17 17 7M9 7h8v8"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M12 11v5"/>',
    user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/>',
    home: '<path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5"/>',
    copy: '<rect width="13" height="13" x="9" y="9" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    edit: '<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    lock: '<rect width="16" height="11" x="4" y="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
    tool: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1L3.2 9.4l6.1-.8z"/>',
    "eye-off": '<path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A9.5 9.5 0 0 1 12 5c5 0 9 4.5 9 7a12 12 0 0 1-2.2 3.2M6.2 6.2C4 7.6 3 9.6 3 12c0 2.5 4 7 9 7a9.7 9.7 0 0 0 3.8-.8"/>'
  };
  function icon(name, size) {
    var s = size || 16;
    var wrap = document.createElement("span");
    wrap.innerHTML = '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICONS[name] || "") + "</svg>";
    return wrap.firstChild;
  }
  function norm(s) { return String(s || "").toLowerCase().trim(); }
  function tokenize(q) { return norm(q).split(/\s+/).filter(Boolean); }
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function appendHi(parent, text, tokens) {
    text = String(text == null ? "" : text);
    if (!tokens.length) { parent.appendChild(document.createTextNode(text)); return; }
    var re = new RegExp("(" + tokens.map(escRe).join("|") + ")", "gi");
    var parts = text.split(re);
    for (var i = 0; i < parts.length; i++) {
      if (!parts[i]) continue;
      if (i % 2 === 1) { var m = el("mark"); m.textContent = parts[i]; parent.appendChild(m); }
      else parent.appendChild(document.createTextNode(parts[i]));
    }
  }
  function stripDemo(s) { return String(s || "").replace(/^演示摘要：/, ""); }
  function hostNote(url) {
    try {
      var host = new URL(url, location.href).hostname.replace(/^www\./, "");
      if (!host) return "本站页面";
      if (host.indexOf("github.com") !== -1) return "github.com";
      return host;
    } catch (e) { return ""; }
  }
  /* 原型位于 previews/08-knowledge-profiles/；相对 tools/ 链接解析回仓库根 tools/。 */
  function resolveUrl(url) {
    if (/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url)) return url;
    var u = String(url).replace(/^\.?\//, "");
    if (u.indexOf("tools/") === 0) return "../../" + u;
    return u;
  }
  function focusEl(node, preventScroll) {
    if (!node) return;
    try { node.focus({ preventScroll: preventScroll !== false }); } catch (e) { node.focus(); }
  }
  var toastTimer = 0;
  function showToast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2800);
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return legacyCopy(text);
  }
  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      ok ? resolve() : reject(new Error("copy failed"));
    });
  }
  function metaRow(label, value, demo) {
    var row = el("div");
    row.appendChild(el("i", "", label));
    var b = el("b");
    b.appendChild(document.createTextNode(value));
    if (demo) b.appendChild(el("span", "demo-inline", " · 演示"));
    row.appendChild(b);
    return row;
  }
  function dirName(id) {
    for (var i = 0; i < DIRS.length; i++) if (DIRS[i].id === id) return DIRS[i].name;
    return "";
  }
  function authorOf(key) { return MEMBER.authors[key] || { nickname: "成员", initial: "成", direction: "", bio: "" }; }

  /* ── 合并模型：路线（fixture 基础字段 + routes-data 扩展，两个入口共用这一份） ── */
  function buildRoute(base, ext) {
    var d = base.details || {};
    var stages = ext.stages || (d.stages || []).map(function (t) { return { title: t }; });
    var resources = ext.resources || (d.resource_urls || []).map(function (u) {
      return { label: "参考链接（演示占位）", url: u };
    });
    return {
      id: base.id,
      author: base.author,
      title: base.title,
      summary: stripDemo(base.summary),
      direction: ext.direction || "embedded",
      tags: ext.tags || d.tags || [],
      difficulty: d.difficulty || base.difficulty || "",
      weeks: d.weeks || base.weeks || 0,
      prereq: ext.prereq || d.prereq || "",
      audience: ext.audience || "",
      positioning: ext.positioning || "",
      authorNote: ext.authorNote || "",
      stages: stages,
      related: ext.related || [],
      resources: resources,
      sortDate: base.demo_published_at || ""
    };
  }
  var ROUTES = [];
  (MEMBER.posts || []).forEach(function (p) {
    if (p.type === "route" && p.status === "published") {
      ROUTES.push(buildRoute(p, (ROUTE.extend || {})[p.id] || {}));
    }
  });
  (ROUTE.extra || []).forEach(function (r) { ROUTES.push(buildRoute(r, r)); });
  ROUTES.forEach(function (r, i) { r.idx = i; });
  function routeById(id) {
    for (var i = 0; i < ROUTES.length; i++) if (ROUTES[i].id === id) return ROUTES[i];
    return null;
  }
  function routesByAuthor(key) { return ROUTES.filter(function (r) { return r.author === key; }); }
  function routeHaystack(r) {
    return [r.title, r.summary, authorOf(r.author).nickname, dirName(r.direction), r.audience, r.tags.join(" ")].join(" ").toLowerCase();
  }
  function postById(id) {
    for (var i = 0; i < MEMBER.posts.length; i++) if (MEMBER.posts[i].id === id) return MEMBER.posts[i];
    return null;
  }

  /* ── 静态资料模型：真实条目来自 NAV 快照（docs/tools/heritage），成员站点来自 member-data ── */
  function packsOf(obj) {
    return ((obj && obj.pack) || []).filter(function (p) { return p && p.title && p.url; });
  }
  var RESOURCES = [];
  (NAV.categories || []).forEach(function (cat) {
    var tab = OFFICIAL_TAB[cat.id];
    if (!tab) return;
    (cat.items || []).forEach(function (it) {
      if (!it || !it.title || !(it.url || it.allUrl || packsOf(it).length)) return;
      RESOURCES.push({
        id: String(it.id), tab: tab, kind: "official", title: it.title,
        summary: it.summary || "", url: it.url || "", allUrl: it.allUrl || "",
        urlLabel: it.urlLabel || (tab === "sites" ? "打开工具" : "资料下载"), size: it.size || "", format: it.format || "",
        source: it.source || "", updated: it.updated || "", tags: it.tags || [],
        pack: packsOf(it), links: (it.links || []).filter(function (l) { return l && l.url && l.label; }),
        categoryName: cat.name, categoryDesc: cat.description || ""
      });
    });
  });
  (MEMBER.posts || []).forEach(function (p) {
    if (p.type !== "site" || p.status !== "published") return;
    var d = p.details || {};
    RESOURCES.push({
      id: p.id, tab: "sites", kind: "member", title: p.title,
      summary: stripDemo(p.summary), url: d.site_url || "", siteName: d.site_name || "",
      why: d.why || "", tags: d.tags || [], author: p.author, demo: true
    });
  });
  function findResource(id) {
    for (var i = 0; i < RESOURCES.length; i++) {
      if (RESOURCES[i].id === id) return { resource: RESOURCES[i], packId: "" };
      var packs = RESOURCES[i].pack || [];
      for (var j = 0; j < packs.length; j++) {
        if (packs[j].id === id) return { resource: RESOURCES[i], packId: id };
      }
    }
    return null;
  }
  function resourcesByTab(tab) { return RESOURCES.filter(function (r) { return r.tab === tab; }); }

  /* ── 状态与路由 ── */
  var state = { identity: readIdentity() };
  var currentView = null;
  var currentMember = null;
  var currentTab = "routes";
  var currentRouteId = null;
  var currentResourceId = null;
  var lastWikiHash = null;
  var lastProfileHash = null;
  var lastRouteHash = null;
  var wikiSnaps = {};            /* wiki hash -> { y, last } */
  var profileSnaps = {};         /* profile hash -> { y } */
  var routeOrigin = null;        /* { type: wiki|profile, hash, member } */
  var resourceBack = null;       /* { href, label }：资料详情的来源语境 */
  var profileBack = null;        /* { href, label }：按进入主页时的来源语境生成，不沿用旧来源 */
  var profileBaseBack = null;    /* 本次会话中主页的原始来源（wiki），从路线返回主页时恢复 */
  var routeBackNav = false;      /* 路线页「返回主页」被点击：回到主页时保留主页原来源 */
  var lastViewedRoute = null;
  var pendingFocusSearch = false;
  var mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  function buildWikiHash(p) {
    var sp = new URLSearchParams();
    var tab = p.tab && p.tab !== "routes" ? p.tab : "";
    if (tab) sp.set("tab", tab);
    if (p.q) sp.set("q", p.q);
    if (p.tab === "routes" || !p.tab) {
      if (p.dir) sp.set("dir", p.dir);
      if (p.diff) sp.set("diff", p.diff);
    }
    if (tab === "sites" && p.kind) sp.set("kind", p.kind);
    var qs = sp.toString();
    return "#/wiki" + (qs ? "?" + qs : "");
  }
  function resourceHash(id) { return "#/k/" + encodeURIComponent(id); }
  function buildProfileHash(p) {
    return "#/u/" + encodeURIComponent(p.member) + (p.tab && p.tab !== "routes" ? "?tab=" + p.tab : "");
  }
  function parseHash(h) {
    h = h || "#/wiki";
    var path = h.split("?")[0];
    var sp = new URLSearchParams(h.split("?")[1] || "");
    if (path.indexOf("#/k/") === 0) {
      var rid = "";
      try { rid = decodeURIComponent(path.slice(4)); } catch (e) { rid = path.slice(4); }
      return { view: "resource", id: rid };
    }
    if (path.indexOf("#/u/") === 0) {
      var seg = path.slice(4).split("/").map(function (s) {
        try { return decodeURIComponent(s); } catch (e) { return s; }
      });
      var member = seg[0] || "";
      if (seg[1] === "route") {
        return { view: "route", member: member, id: seg[2] || "" };
      }
      var tab = sp.get("tab") || "routes";
      if (["routes", "works", "sites", "about"].indexOf(tab) === -1) tab = "routes";
      return { view: "profile", member: member, tab: tab };
    }
    var wtab = sp.get("tab") || "routes";
    if (["routes", "docs", "sites", "heritage"].indexOf(wtab) === -1) wtab = "routes";
    var dir = wtab === "routes" ? (sp.get("dir") || "") : "";
    if (!dirName(dir)) dir = "";
    var diff = wtab === "routes" ? (sp.get("diff") || "") : "";
    if (!DIFFICULTY[diff]) diff = "";
    var kind = wtab === "sites" ? (sp.get("kind") || "") : "";
    if (kind !== "tool" && kind !== "site") kind = "";
    var q = sp.get("q") || "";
    /* 旧 author= 链接统一规范化为全局搜索（作者昵称），不再保留作者筛选行。 */
    var legacyAuthor = sp.get("author") || "";
    if (legacyAuthor && MEMBER.authors[legacyAuthor]) q = authorOf(legacyAuthor).nickname;
    return { view: "wiki", tab: wtab, dir: dir, diff: diff, kind: kind, q: q };
  }
  function filteredRoutes(p) {
    var list = ROUTES.filter(function (r) {
      return (!p.dir || r.direction === p.dir) && (!p.diff || r.difficulty === p.diff) &&
        (!p.author || r.author === p.author);
    });
    var tokens = tokenize(p.q);
    if (tokens.length) {
      list = list.filter(function (r) {
        var hay = routeHaystack(r);
        return tokens.every(function (t) { return hay.indexOf(t) !== -1; });
      });
      list.sort(function (a, b) {
        function score(r) {
          var t = norm(r.title), s = 0;
          tokens.forEach(function (tk) { if (t.indexOf(tk) !== -1) s += 2; });
          return s;
        }
        return score(b) - score(a) || a.idx - b.idx;
      });
    } else {
      list.sort(function (a, b) {
        return (a.sortDate < b.sortDate ? 1 : a.sortDate > b.sortDate ? -1 : 0) || a.idx - b.idx;
      });
    }
    return list;
  }
  function isOwner(member) {
    var id = IDENTITIES[state.identity];
    return !!(id && id.author === member);
  }

  /* ══════════ 知识库渲染 ══════════ */
  var wikiSearch = $("wiki-search");

  function chip(label, n, active, onClick) {
    var b = el("button", "chip" + (active ? " is-active" : ""));
    b.type = "button";
    b.setAttribute("aria-pressed", active ? "true" : "false");
    b.appendChild(document.createTextNode(label));
    if (n != null) b.appendChild(el("span", "chip-n", String(n)));
    b.addEventListener("click", onClick);
    return b;
  }

  function renderWiki(p, opts) {
    opts = opts || {};
    $("wiki-count-routes").textContent = String(ROUTES.length);
    $("wiki-count-docs").textContent = String(resourcesByTab("docs").length);
    $("wiki-count-sites").textContent = String(resourcesByTab("sites").length);
    $("wiki-count-heritage").textContent = String(resourcesByTab("heritage").length);
    $("route-filters").hidden = !!p.q || p.tab !== "routes";
    $("site-filters").hidden = !!p.q || p.tab !== "sites";
    if (wikiSearch.value !== p.q) wikiSearch.value = p.q;
    $("wiki-search-clear").hidden = !p.q;
    $("wiki-search-kbd").hidden = !!p.q;

    RESOURCE_TABS.forEach(function (t) {
      var b = $("wiki-tab-" + t.id);
      var on = p.tab === t.id && !p.q;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
      $("wiki-panel-" + t.id).hidden = p.q || p.tab !== t.id;
    });
    $("wiki-panel-search").hidden = !p.q;
    if (p.q) { renderGlobalSearch(p, opts); return; }
    $("global-results").innerHTML = "";
    $("global-empty").hidden = true;

    if (p.tab === "routes") {
      var dirBox = $("dir-filters");
      dirBox.innerHTML = "";
      dirBox.appendChild(chip("全部方向", ROUTES.length, !p.dir, function () { setWikiParam("dir", ""); }));
      DIRS.forEach(function (d) {
        var n = ROUTES.filter(function (r) { return r.direction === d.id; }).length;
        dirBox.appendChild(chip(d.name, n, p.dir === d.id, function () { setWikiParam("dir", p.dir === d.id ? "" : d.id); }));
      });
      var diffBox = $("diff-filters");
      diffBox.innerHTML = "";
      diffBox.appendChild(chip("全部难度", ROUTES.length, !p.diff, function () { setWikiParam("diff", ""); }));
      DIFFS.forEach(function (d) {
        var n = ROUTES.filter(function (r) { return r.difficulty === d.id; }).length;
        diffBox.appendChild(chip(d.name, n, p.diff === d.id, function () { setWikiParam("diff", p.diff === d.id ? "" : d.id); }));
      });
      var list = filteredRoutes(p);
      var tokens = tokenize(p.q);
      var grid = $("route-grid");
      grid.innerHTML = "";
      list.forEach(function (r, i) { grid.appendChild(routeCard(r, i, tokens, opts.typing)); });
      $("route-empty").hidden = list.length > 0;
      grid.hidden = list.length === 0;
      if (!list.length) renderRouteEmpty(p);
      $("wiki-status").textContent = "共 " + list.length + " 条成员学习路线 · 界面演示数据";
      if (lastViewedRoute) {
        var viewed = grid.querySelector('[data-route="' + CSS.escape(lastViewedRoute) + '"]');
        if (viewed) {
          viewed.classList.add("is-viewed");
          var top = viewed.querySelector(".rc-top");
          if (top && !top.querySelector(".viewed-mark")) top.appendChild(el("span", "viewed-mark", "· 上次查看"));
          var tl = viewed.querySelector(".rc-title");
          if (tl) tl.setAttribute("aria-current", "true");
        }
      }
      return;
    }

    if (p.tab === "sites") {
      var kindBox = $("kind-filters");
      kindBox.innerHTML = "";
      var counts = { tool: resourcesByTab("sites").filter(function (r) { return resourceKind(r) === "tool"; }).length,
                     site: resourcesByTab("sites").filter(function (r) { return resourceKind(r) === "site"; }).length };
      kindBox.appendChild(chip("全部类型", counts.tool + counts.site, !p.kind, function () { setWikiParam("kind", ""); }));
      kindBox.appendChild(chip("在线工具", counts.tool, p.kind === "tool", function () { setWikiParam("kind", p.kind === "tool" ? "" : "tool"); }));
      kindBox.appendChild(chip("外部站点", counts.site, p.kind === "site", function () { setWikiParam("kind", p.kind === "site" ? "" : "site"); }));
    }
    renderResources(p.tab, p.kind);
    $("wiki-status").textContent = resourcesByTab(p.tab).length + " 条" +
      (p.tab === "sites" ? "工具与站点" : p.tab === "docs" ? "器件与手册" : "课业资料") + " · 界面演示数据";
  }

  function resourceKind(r) {
    return r.kind === "member" ? "site" : (/^tools\//.test(r.url || "") ? "tool" : "site");
  }
  function resourceHaystack(r) {
    return [r.title, r.summary, r.why || "", (r.tags || []).join(" "), r.source || "", r.categoryName || "",
      r.kind === "member" ? authorOf(r.author).nickname : ""].join(" ").toLowerCase();
  }
  function matchTokens(text, tokens) {
    return tokens.every(function (t) { return text.indexOf(t) !== -1; });
  }

  function renderGlobalSearch(p, opts) {
    var tokens = tokenize(p.q);
    var routeList = ROUTES.filter(function (r) { return matchTokens(routeHaystack(r), tokens); });
    var docs = resourcesByTab("docs").filter(function (r) { return matchTokens(resourceHaystack(r), tokens); });
    var sites = resourcesByTab("sites").filter(function (r) { return matchTokens(resourceHaystack(r), tokens); });
    var heritage = resourcesByTab("heritage").filter(function (r) { return matchTokens(resourceHaystack(r), tokens); });
    var box = $("global-results"), empty = $("global-empty");
    box.innerHTML = "";
    var groups = 0;
    function group(title, count, build) {
      if (!count) return;
      groups++;
      var g = el("section", "global-group");
      var h = el("h2", "global-head", title + " ");
      h.appendChild(el("span", "global-n", String(count)));
      g.appendChild(h);
      g.appendChild(build());
      box.appendChild(g);
    }
    group("学习路线", routeList.length, function () {
      var g = el("div", "route-grid");
      routeList.forEach(function (r, i) { g.appendChild(routeCard(r, i, tokens, opts.typing)); });
      return g;
    });
    group("器件与手册", docs.length, function () {
      var g = el("div", "resource-list");
      docs.forEach(function (r) { g.appendChild(resourceRow(r)); });
      return g;
    });
    group("工具与站点", sites.length, function () {
      var g = el("div", "tool-grid");
      sites.forEach(function (r) { g.appendChild(toolCard(r)); });
      return g;
    });
    group("课业传承", heritage.length, function () {
      var g = el("div", "resource-list");
      heritage.forEach(function (r) { g.appendChild(resourceRow(r)); });
      return g;
    });
    empty.hidden = groups > 0;
    box.hidden = groups === 0;
    if (!groups) {
      empty.innerHTML = "";
      empty.appendChild(icon("search", 30));
      empty.appendChild(el("h2", "", "没有找到匹配内容"));
      empty.appendChild(el("p", "", "换个关键词，或清除搜索返回分类浏览。"));
      var b = el("button", "btn btn-ghost btn-sm", "清除搜索");
      b.type = "button";
      b.addEventListener("click", function () { setWikiParam("q", ""); });
      empty.appendChild(b);
    }
    $("wiki-status").textContent = "搜索「" + p.q + "」 · " +
      (routeList.length + docs.length + sites.length + heritage.length) + " 条结果 · 分组显示";
  }

  function resourceNote(r) {
    if (r.kind !== "official") return "演示占位";
    if (r.pack && r.pack.length) return r.pack.length + " 个资料包";
    var bits = [];
    if (r.size) bits.push(r.size);
    if (r.format) bits.push(r.format);
    if (!bits.length && r.urlLabel === "打开工具") bits.push("网页版");
    return bits.join(" · ");
  }

  function renderResources(tab, kind) {
    var list = resourcesByTab(tab);
    if (tab === "sites" && kind) list = list.filter(function (r) { return resourceKind(r) === kind; });
    var box = $("resource-list-" + tab);
    var empty = $("resource-empty-" + tab);
    box.innerHTML = "";
    if (!list.length) {
      box.hidden = true;
      empty.hidden = false;
      empty.innerHTML = "";
      empty.appendChild(icon("inbox", 30));
      empty.appendChild(el("h2", "", "这一分类暂时没有资料"));
      empty.appendChild(el("p", "", "没有可用的条目，不编造资料；可以先去学习路线或社区看看。"));
      var back = el("a", "btn btn-ghost btn-sm", "浏览学习路线");
      back.href = buildWikiHash({ tab: "routes" });
      empty.appendChild(back);
      return;
    }
    empty.hidden = true;
    box.hidden = false;
    list.forEach(function (r) {
      box.appendChild(tab === "sites" ? toolCard(r) : resourceRow(r));
    });
  }

  function toolCard(r) {
    var row = el("a", "tool-card directory-row");
    row.href = resourceHash(r.id);
    row.dataset.resource = r.id;
    var mark = el("span", "tool-mark directory-index");
    mark.textContent = r.kind === "member" ? authorOf(r.author).initial || "站" : (r.title.charAt(0) || "工");
    row.appendChild(mark);
    var body = el("div", "tool-body directory-main");
    body.appendChild(el("h3", "tool-name", r.title));
    body.appendChild(el("p", "tool-desc", r.kind === "official" ? r.summary : (r.why || r.summary)));
    row.appendChild(body);
    var side = el("div", "tool-meta directory-side");
    side.appendChild(el("span", "tool-type", resourceKind(r) === "tool" ? "在线工具" : (r.kind === "member" ? "外部站点 · 演示" : "外部站点")));
    side.appendChild(el("span", "tool-open", "查看详情"));
    row.appendChild(side);
    return row;
  }

  function resourceRow(r) {
    var row = el("div", "site-row directory-row resource-row");
    row.dataset.resource = r.id;
    row.appendChild(el("span", "directory-index", r.pack && r.pack.length ? (r.pack.length + " 包") : (r.format || "资料")));
    var main = el("div", "site-main directory-main");
    var line = el("div");
    var a = el("a", "site-name");
    a.href = resourceHash(r.id);
    a.appendChild(document.createTextNode(r.title));
    a.appendChild(icon("arrow-right", 13));
    line.appendChild(a);
    var note = [r.kind === "official" ? hostNote(r.url || r.allUrl) : hostNote(r.url), resourceNote(r)]
      .filter(Boolean).join(" · ");
    if (note) line.appendChild(el("span", "site-host", note));
    main.appendChild(line);
    main.appendChild(el("p", "site-why", r.kind === "official" ? r.summary : (r.why || r.summary)));
    row.appendChild(main);

    var side = el("div", "site-side");
    if (r.tags && r.tags.length) {
      var tg = el("span", "site-tags");
      r.tags.slice(0, 3).forEach(function (t) { tg.appendChild(el("span", "", t)); });
      side.appendChild(tg);
    }
    var sharer = el("span", "site-sharer");
    if (r.kind === "official") {
      sharer.appendChild(document.createTextNode("分享者 · 协会维护"));
    } else {
      var au = authorOf(r.author);
      sharer.appendChild(el("span", "mini-avatar", au.initial || au.nickname.charAt(0)));
      sharer.appendChild(document.createTextNode(au.nickname + " · 演示"));
    }
    side.appendChild(sharer);
    row.appendChild(side);
    return row;
  }

  function routeCard(r, i, tokens, typing) {
    var a = authorOf(r.author);
    var row = el("article", "route-card directory-row");
    row.dataset.route = r.id;
    row.style.setProperty("--i", String(Math.min(i, 8)));
    if (typing || mqReduce.matches) row.style.animation = "none";
    var href = "#/u/" + encodeURIComponent(r.author) + "/route/" + encodeURIComponent(r.id);
    row.appendChild(el("span", "directory-index", String(i + 1).padStart(2, "0")));

    var main = el("div", "directory-main");
    var top = el("div", "rc-top");
    top.appendChild(el("span", "src-badge is-member", "成员路线"));
    top.appendChild(el("span", "rc-dir", dirName(r.direction)));
    main.appendChild(top);
    var h3 = el("h3");
    h3.style.margin = "0";
    var title = el("a", "rc-title");
    title.href = href;
    appendHi(title, r.title, tokens);
    h3.appendChild(title);
    main.appendChild(h3);
    var sum = el("p", "rc-summary");
    appendHi(sum, r.summary, tokens);
    main.appendChild(sum);
    if (r.audience) {
      var aud = el("p", "rc-audience");
      appendHi(aud, "适合：" + r.audience, tokens);
      main.appendChild(aud);
    }
    row.appendChild(main);

    var side = el("div", "directory-side rc-side");
    var meta = el("div", "rc-meta");
    meta.appendChild(el("span", "", r.stages.length + " 个阶段"));
    if (r.difficulty) meta.appendChild(el("span", "", "难度 · " + (DIFFICULTY[r.difficulty] || r.difficulty)));
    side.appendChild(meta);
    var ac = el("a", "author-chip");
    ac.href = "#/u/" + encodeURIComponent(r.author);
    ac.setAttribute("aria-label", "查看作者 " + a.nickname + " 的主页");
    ac.appendChild(el("span", "mini-avatar", a.initial || a.nickname.charAt(0)));
    ac.appendChild(document.createTextNode(a.nickname));
    side.appendChild(ac);
    var go = el("a", "rc-go", "查看路线");
    go.href = href;
    go.appendChild(icon("arrow-right", 13));
    side.appendChild(go);
    row.appendChild(side);
    return row;
  }

  function renderRouteEmpty(p) {
    var box = $("route-empty");
    box.innerHTML = "";
    var h2, pTxt, btnLabel, act;
    if (p.q) {
      box.appendChild(icon("search", 30));
      h2 = "没有找到匹配的路线";
      pTxt = "没有与「" + p.q + "」匹配的路线，换个词试试，或清除搜索浏览全部。";
      btnLabel = "清除搜索";
      act = function () { setWikiParam("q", ""); focusEl(wikiSearch); };
    } else {
      box.appendChild(icon("inbox", 30));
      h2 = "该筛选下暂时没有路线";
      pTxt = "换个方向、难度或作者试试，或查看全部路线。";
      btnLabel = "查看全部路线";
      act = function () {
        var r = parseHash(location.hash);
        r.dir = ""; r.diff = ""; r.author = ""; r.q = "";
        var h = buildWikiHash(r);
        history.replaceState(null, "", h);
        lastWikiHash = h;
        renderWiki(r, {});
      };
    }
    box.appendChild(el("h2", "", h2));
    box.appendChild(el("p", "", pTxt));
    var b = el("button", "btn btn-ghost btn-sm", btnLabel);
    b.type = "button";
    b.addEventListener("click", act);
    box.appendChild(b);
  }

  function setWikiParam(key, val) {
    var r = parseHash(location.hash);
    r[key] = val;
    if (key === "tab") {
      r.q = "";
      r.kind = "";
      if (val !== "routes") { r.dir = ""; r.diff = ""; }
    }
    var h = buildWikiHash(r);
    history.replaceState(null, "", h);
    lastWikiHash = h;
    renderWiki(r, { typing: key === "q" });
    updateTopnav(r);
    if (key === "tab") window.scrollTo({ top: 0, behavior: "instant" });
  }

  /* ══════════ 成员个人主页渲染 ══════════ */
  var PROFILE_TABS = [
    { key: "routes", label: "学习路线" },
    { key: "works", label: "板子与驱动" },
    { key: "sites", label: "网站推荐" },
    { key: "about", label: "关于" }
  ];

  function renderProfile(member, tab) {
    currentMember = member;
    currentTab = tab;
    var view = $("view-profile");
    view.innerHTML = "";
    var c = el("div", "container");
    var wrap = el("div", "profile-wrap");
    var author = MEMBER.authors[member];

    var top = el("div", "profile-top");
    if (profileBack) {
      var back = el("a", "back-link");
      back.id = "profile-back";
      back.href = profileBack.href;
      back.appendChild(icon("arrow-left", 15));
      back.appendChild(document.createTextNode(profileBack.label));
      top.appendChild(back);
    }
    top.appendChild(el("span", "profile-crumb", author ? "成员主页 / " + author.nickname : "成员主页"));
    wrap.appendChild(top);

    if (!author) {
      var nf = el("div", "empty-block");
      nf.appendChild(icon("inbox", 30));
      nf.appendChild(el("h2", "", "没有找到这位成员"));
      nf.appendChild(el("p", "", "链接可能已失效，或该成员不在本原型的演示数据中。"));
      var nb = el("a", "btn btn-ghost btn-sm", "返回知识库");
      nb.href = "#/wiki";
      nf.appendChild(nb);
      wrap.appendChild(nf);
      c.appendChild(wrap);
      view.appendChild(c);
      return;
    }

    /* 开放头部：头像 / 昵称 / 方向 / 简介（不过度卡片化） */
    var head = el("header", "member-head");
    head.appendChild(el("span", "member-avatar", author.initial || author.nickname.charAt(0)));
    var main = el("div", "member-main");
    var name = el("h1", "member-name");
    name.id = "profile-title";
    name.tabIndex = -1;
    name.appendChild(document.createTextNode(author.nickname));
    name.appendChild(el("span", "approved-chip", "已获批"));
    name.appendChild(el("span", "demo-tag", "演示账号"));
    main.appendChild(name);
    main.appendChild(el("div", "member-direction", author.direction || "成员"));
    main.appendChild(el("p", "member-bio", author.bio || ""));
    if (isOwner(member)) {
      var owner = el("div", "member-owner");
      owner.id = "owner-banner";
      owner.appendChild(icon("info", 14));
      owner.appendChild(document.createTextNode("这是你的公开主页（当前演示身份）。编辑入口仅本人可见。"));
      var ep = el("button", "btn-quiet", "编辑资料（演示）");
      ep.type = "button";
      ep.appendChild(icon("edit", 13));
      ep.addEventListener("click", function () { openDialog("edit-profile"); });
      owner.appendChild(ep);
      main.appendChild(owner);
    }
    head.appendChild(main);
    wrap.appendChild(head);

    /* tabs */
    var counts = {
      routes: routesByAuthor(member).length,
      works: MEMBER.posts.filter(function (p) { return p.author === member && (p.type === "board" || p.type === "driver") && p.status === "published"; }).length,
      sites: MEMBER.posts.filter(function (p) { return p.author === member && p.type === "site" && p.status === "published"; }).length
    };
    var tablist = el("div", "profile-tabs");
    tablist.setAttribute("role", "tablist");
    tablist.setAttribute("aria-label", "成员主页视图");
    PROFILE_TABS.forEach(function (t) {
      var b = el("button", "profile-tab");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.id = "profile-tab-" + t.key;
      b.dataset.tab = t.key;
      b.setAttribute("aria-selected", tab === t.key ? "true" : "false");
      b.tabIndex = tab === t.key ? 0 : -1;
      b.appendChild(document.createTextNode(t.label));
      if (counts[t.key] != null) b.appendChild(el("span", "tab-n", String(counts[t.key])));
      b.addEventListener("click", function () { gotoProfileTab(t.key); });
      tablist.appendChild(b);
    });
    tablist.addEventListener("keydown", function (ev) {
      if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
      ev.preventDefault();
      var btns = Array.prototype.slice.call(tablist.querySelectorAll(".profile-tab"));
      var i = btns.indexOf(document.activeElement);
      if (i === -1) i = 0;
      var next = ev.key === "ArrowRight" ? (i + 1) % btns.length : (i - 1 + btns.length) % btns.length;
      var nextKey = btns[next].dataset.tab;
      gotoProfileTab(nextKey);
      focusEl(document.querySelector('.profile-tabs [data-tab="' + nextKey + '"]'));
    });
    wrap.appendChild(tablist);

    var panel = el("div", "profile-panel");
    panel.id = "profile-panel";
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", "profile-tab-" + tab);
    if (tab === "routes") renderProfileRoutes(panel, member);
    else if (tab === "works") renderProfileWorks(panel, member);
    else if (tab === "sites") renderProfileSites(panel, member);
    else renderProfileAbout(panel, member);
    wrap.appendChild(panel);
    c.appendChild(wrap);
    view.appendChild(c);
  }

  function gotoProfileTab(key) {
    var h = buildProfileHash({ member: currentMember, tab: key });
    history.replaceState(null, "", h);
    lastProfileHash = h;
    renderProfile(currentMember, key);
    focusEl($("profile-tab-" + key));
  }

  function renderProfileRoutes(panel, member) {
    var mine = routesByAuthor(member);
    var owner = isOwner(member);
    var toolbar = el("div", "profile-toolbar");
    var h2 = el("h2", "", "学习路线");
    h2.appendChild(el("span", "sec-n", mine.length + " 条 · 演示"));
    toolbar.appendChild(h2);
    if (owner) {
      var nb = el("button", "btn btn-primary btn-sm", "新建学习路线（演示）");
      nb.type = "button";
      nb.id = "new-route-btn";
      nb.appendChild(icon("plus", 14));
      nb.addEventListener("click", function () { openDialog("new-route"); });
      toolbar.appendChild(nb);
    }
    panel.appendChild(toolbar);
    panel.appendChild(el("p", "about-note", owner
      ? "路线由你自己维护：学弟学妹在你的主页看到的就是这里发布的路线。知识库只是聚合索引。"
      : "这些路线由作者本人维护，代表作者个人经验，不是官方统一课程。"));

    if (!mine.length) {
      panel.appendChild(el("p", "p-empty", "还没有学习路线。正式实现中，获批成员可在自己的主页创建并维护路线。"));
      return;
    }
    var list = el("div", "p-route-list");
    mine.forEach(function (r, i) {
      var row = el("div", "p-route");
      row.dataset.route = r.id;
      row.style.setProperty("--i", String(i));
      if (mqReduce.matches) row.style.animation = "none";
      if (lastViewedRoute === r.id) row.classList.add("is-viewed");
      var main = el("div", "p-route-main");
      var a = el("a", "p-route-title");
      a.href = "#/u/" + encodeURIComponent(member) + "/route/" + encodeURIComponent(r.id);
      a.appendChild(document.createTextNode(r.title));
      a.appendChild(el("span", "demo-tag", "演示"));
      if (lastViewedRoute === r.id) {
        a.setAttribute("aria-current", "true");
        a.appendChild(el("span", "viewed-mark", "· 上次查看"));
      }
      main.appendChild(a);
      main.appendChild(el("p", "p-route-summary", r.summary));
      var meta = el("div", "p-route-meta");
      meta.appendChild(el("span", "", r.stages.length + " 个阶段"));
      if (r.difficulty) meta.appendChild(el("span", "", "难度 · " + (DIFFICULTY[r.difficulty] || r.difficulty)));
      meta.appendChild(el("span", "", "更新 · 演示"));
      main.appendChild(meta);
      if (r.audience) main.appendChild(el("p", "p-route-summary", "适合：" + r.audience));
      row.appendChild(main);
      if (owner) {
        var acts = el("div", "p-route-actions");
        var edit = el("button", "btn-quiet", "编辑（演示）");
        edit.type = "button";
        edit.appendChild(icon("edit", 13));
        edit.addEventListener("click", function () { openDialog("edit-route", r); });
        acts.appendChild(edit);
        row.appendChild(acts);
      }
      list.appendChild(row);
    });
    panel.appendChild(list);
  }

  function renderProfileWorks(panel, member) {
    var mine = MEMBER.posts.filter(function (p) {
      return p.author === member && (p.type === "board" || p.type === "driver") && p.status === "published";
    });
    var owner = isOwner(member);
    var toolbar = el("div", "profile-toolbar");
    var h2 = el("h2", "", "板子与驱动");
    h2.appendChild(el("span", "sec-n", mine.length + " 条 · 演示"));
    toolbar.appendChild(h2);
    panel.appendChild(toolbar);
    panel.appendChild(el("p", "about-note", "板子与驱动的完整详情在社区探索（07 原型）查看；这里只做主页入口。"));
    if (!mine.length) {
      panel.appendChild(el("p", "p-empty", "还没有板子或驱动分享。"));
      return;
    }
    var list = el("div", "p-work-list");
    mine.forEach(function (p) {
      var row = el("div", "p-work");
      var main = el("div", "p-work-main");
      var a = el("a", "p-work-title");
      a.href = COMMUNITY + "#/i/" + encodeURIComponent(p.id);
      a.appendChild(document.createTextNode(p.title));
      a.appendChild(el("span", "demo-tag", "演示"));
      a.appendChild(icon("ext", 13));
      main.appendChild(a);
      main.appendChild(el("div", "p-work-meta",
        (TYPE_LABEL[p.type] || "作品") + " · " + (p.demo_version ? p.demo_version + " · 演示" : "版本 —") +
        " · 测试 " + (p.demo_test_status || "—")));
      main.appendChild(el("p", "p-work-why", stripDemo(p.summary)));
      row.appendChild(main);
      if (owner) {
        var acts = el("div", "p-work-actions");
        var edit = el("button", "btn-quiet", "编辑（演示）");
        edit.type = "button";
        edit.appendChild(icon("edit", 13));
        edit.addEventListener("click", function () {
          showToast("原型演示：编辑未接后端；正式实现可编辑已发布内容，版本与测试状态为作者自述。");
        });
        acts.appendChild(edit);
        row.appendChild(acts);
      }
      list.appendChild(row);
    });
    panel.appendChild(list);
  }

  function renderProfileSites(panel, member) {
    var mine = MEMBER.posts.filter(function (p) {
      return p.author === member && p.type === "site" && p.status === "published";
    });
    var owner = isOwner(member);
    var toolbar = el("div", "profile-toolbar");
    var h2 = el("h2", "", "网站推荐");
    h2.appendChild(el("span", "sec-n", mine.length + " 条 · 演示"));
    toolbar.appendChild(h2);
    panel.appendChild(toolbar);
    if (!mine.length) {
      panel.appendChild(el("p", "p-empty", "还没有分享网站。正式实现中，作者分享的站点会进入知识库「工具与站点」；这里只保留作者档案。"));
      return;
    }
    var list = el("div", "p-work-list");
    mine.forEach(function (p) {
      var d = p.details || {};
      var row = el("div", "p-work");
      var main = el("div", "p-work-main");
      var a = el("a", "p-work-title");
      a.href = resourceHash(p.id);
      a.appendChild(document.createTextNode(p.title));
      a.appendChild(el("span", "demo-tag", "演示"));
      a.appendChild(icon("arrow-right", 13));
      main.appendChild(a);
      main.appendChild(el("div", "p-work-meta", (d.site_name || "") + " · " + hostNote(d.site_url || "") + " · 规范详情在知识库"));
      main.appendChild(el("p", "p-work-why", d.why || ""));
      row.appendChild(main);
      if (owner) {
        var acts = el("div", "p-work-actions");
        var edit = el("button", "btn-quiet", "编辑（演示）");
        edit.type = "button";
        edit.appendChild(icon("edit", 13));
        edit.addEventListener("click", function () {
          showToast("原型演示：编辑未接后端；正式实现可编辑已发布的好网站卡片。");
        });
        acts.appendChild(edit);
        row.appendChild(acts);
      }
      list.appendChild(row);
    });
    panel.appendChild(list);
  }

  function renderProfileAbout(panel, member) {
    var author = MEMBER.authors[member];
    var block = el("div", "about-block");
    block.appendChild(el("h2", "", "公开资料"));
    var meta = el("div", "about-meta");
    meta.appendChild(metaRow("昵称", author.nickname));
    meta.appendChild(metaRow("方向", author.direction || "—"));
    meta.appendChild(metaRow("账号状态", "已获批", true));
    var n = MEMBER.posts.filter(function (p) { return p.author === member && p.status === "published"; }).length;
    meta.appendChild(metaRow("公开内容", n + " 条", true));
    block.appendChild(meta);
    block.appendChild(el("p", "about-note", author.bio || ""));
    block.appendChild(el("p", "about-note", "公开主页只显示昵称、方向、简介与公开内容；绝不显示真名、学号、邮箱。本页为界面演示数据，未连接后端。"));
    block.appendChild(el("p", "about-note", "学习路线归作者个人所有，在作者主页维护；知识库（#/wiki）同时沉淀学习路线、器件与手册、工具与站点、课业传承。板卡、驱动与讨论在社区交流；成员站点分享的规范详情在知识库。"));
    panel.appendChild(block);
  }

  /* ══════════ 静态资料详情渲染（#/k/<id>，canonical） ══════════ */
  function sizeNote(o) {
    var bits = [];
    if (o.size) bits.push(String(o.size));
    if (o.format) bits.push(o.format);
    return bits.join(" · ");
  }
  function resourceBackInfo(r) {
    if (resourceBack && (!resourceBack.tab || resourceBack.tab === r.tab)) {
      return { href: resourceBack.href, label: resourceBack.label };
    }
    return { href: buildWikiHash({ tab: r.tab }), label: "返回" + tabName(r.tab) };
  }
  function resourceCopyButton(rail) {
    var copy = el("button", "copy-link");
    copy.type = "button";
    copy.id = "resource-copy-link";
    copy.appendChild(icon("copy", 14));
    copy.appendChild(document.createTextNode("复制本页链接"));
    var copyTimer = 0;
    copy.addEventListener("click", function () {
      copyText(location.href).then(function () {
        copy.lastChild.textContent = "已复制";
        copy.classList.add("is-done");
      }, function () {
        copy.lastChild.textContent = "复制失败，请手动复制地址栏";
      }).then(function () {
        clearTimeout(copyTimer);
        copyTimer = setTimeout(function () {
          copy.lastChild.textContent = "复制本页链接";
          copy.classList.remove("is-done");
        }, 2400);
      });
    });
    rail.appendChild(copy);
  }

  function renderResource(id) {
    currentResourceId = id;
    var view = $("view-resource");
    view.innerHTML = "";
    var c = el("div", "container");
    var found = findResource(id);
    var r = found ? found.resource : null;

    if (!r) {
      var top0 = el("div", "detail-top");
      var back0 = el("a", "back-link");
      back0.id = "resource-back-link";
      back0.href = (resourceBack && resourceBack.href) || "#/wiki";
      back0.appendChild(icon("arrow-left", 15));
      back0.appendChild(document.createTextNode("返回知识库"));
      top0.appendChild(back0);
      c.appendChild(top0);
      var nf = el("div", "empty-block");
      nf.appendChild(icon("inbox", 30));
      nf.appendChild(el("h2", "", "没有找到这份资料"));
      nf.appendChild(el("p", "", "链接可能已失效，或该条目不在本原型的数据快照中。"));
      var nb = el("a", "btn btn-ghost btn-sm", "返回知识库");
      nb.href = "#/wiki";
      nf.appendChild(nb);
      c.appendChild(nf);
      view.appendChild(c);
      return;
    }

    var back = resourceBackInfo(r);
    var top = el("div", "detail-top");
    var bl = el("a", "back-link");
    bl.id = "resource-back-link";
    bl.href = back.href;
    bl.appendChild(icon("arrow-left", 15));
    bl.appendChild(document.createTextNode(back.label));
    top.appendChild(bl);
    top.appendChild(el("span", "detail-crumb", "知识库 / " + tabName(r.tab) + " / " + r.title));
    c.appendChild(top);

    var cols = el("div", "detail-cols");
    var article = el("article", "detail-article");
    var rail = el("aside", "detail-rail");
    rail.setAttribute("aria-label", "资料链接与信息");

    var head = el("header");
    head.appendChild(el("p", "dc-kicker", (r.kind === "official" ? "KNOWLEDGE / " + String(r.tab).toUpperCase() : "MEMBER / SITE") + " · " + tabName(r.tab)));
    var flags = el("div", "dc-flags");
    if (r.kind === "official") {
      flags.appendChild(el("span", "src-badge", "协会资料 · 真实链接"));
    } else {
      flags.appendChild(el("span", "src-badge is-member", "成员分享 · 演示"));
      flags.appendChild(el("span", "demo-tag", "界面演示数据"));
      flags.appendChild(el("span", "flag-note", "占位地址 · 不实际跳转"));
    }
    head.appendChild(flags);
    var h1 = el("h1", "", r.title);
    h1.id = "resource-title";
    h1.tabIndex = -1;
    head.appendChild(h1);
    if (r.summary) head.appendChild(el("p", "dc-summary", r.summary));
    if (r.tags && r.tags.length) {
      var ul = el("ul", "dc-tags");
      r.tags.forEach(function (t) { ul.appendChild(el("li", "", t)); });
      head.appendChild(ul);
    }
    article.appendChild(head);

    if (r.kind === "official") {
      var packs = r.pack || [];
      if (packs.length) {
        var sec = el("section", "dc-section");
        sec.appendChild(el("h3", "", "选择下载 · " + packs.length + " 个资料包"));
        var list = el("div", "pack-list");
        packs.forEach(function (p) {
          var a = el("a", "pack-row");
          a.href = resolveUrl(p.url);
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.id = "pack-" + p.id;
          a.dataset.pack = p.id || "";
          var body = el("span", "pack-body");
          var t = el("span", "pack-title", p.title);
          t.appendChild(icon("ext", 13));
          body.appendChild(t);
          if (p.summary) body.appendChild(el("span", "pack-summary", p.summary));
          a.appendChild(body);
          var note = sizeNote(p);
          if (note) a.appendChild(el("span", "pack-note", note));
          var dl = el("span", "pack-dl");
          dl.appendChild(icon("download", 14));
          dl.appendChild(document.createTextNode("下载"));
          a.appendChild(dl);
          list.appendChild(a);
        });
        sec.appendChild(list);
        article.appendChild(sec);
      }
      var info = el("section", "dc-section");
      info.appendChild(el("h3", "", "资料信息"));
      var meta = el("div", "dc-meta");
      if (r.source) meta.appendChild(metaRow("来源", r.source));
      if (r.updated) meta.appendChild(metaRow("更新", r.updated));
      if (packs.length) meta.appendChild(metaRow("资料包", packs.length + " 个"));
      else if (sizeNote(r)) meta.appendChild(metaRow("文件", sizeNote(r)));
      info.appendChild(meta);
      article.appendChild(info);
      if (r.urlLabel === "打开工具" && r.categoryDesc) {
        var use = el("section", "dc-section");
        use.appendChild(el("h3", "", "使用方式"));
        use.appendChild(el("p", "plain-value", r.categoryDesc));
        article.appendChild(use);
      }
      if (r.links && r.links.length) {
        var rel = el("section", "dc-section");
        rel.appendChild(el("h3", "", "相关入口"));
        var rl = el("div", "pack-list");
        r.links.forEach(function (l) {
          var a = el("a", "pack-row");
          a.href = resolveUrl(l.url);
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          var body = el("span", "pack-body");
          var t = el("span", "pack-title", l.label);
          t.appendChild(icon("ext", 13));
          body.appendChild(t);
          if (l.note) body.appendChild(el("span", "pack-summary", l.note));
          a.appendChild(body);
          a.appendChild(el("span", "pack-dl", "打开"));
          rl.appendChild(a);
        });
        rel.appendChild(rl);
        article.appendChild(rel);
      }
    } else {
      var author = authorOf(r.author);
      var ar = el("div", "author-row");
      ar.appendChild(el("span", "avatar", author.initial || author.nickname.charAt(0)));
      var am = el("div", "author-main");
      var an = el("div", "author-name");
      an.appendChild(document.createTextNode(author.nickname));
      an.appendChild(el("span", "approved-chip", "已获批"));
      am.appendChild(an);
      am.appendChild(el("div", "author-sub", (author.direction || "成员") + " · 演示账号"));
      ar.appendChild(am);
      var home = el("a", "btn-quiet author-home");
      home.href = "#/u/" + encodeURIComponent(r.author);
      home.appendChild(icon("home", 14));
      home.appendChild(document.createTextNode("查看主页"));
      ar.appendChild(home);
      article.appendChild(ar);

      var s1 = el("section", "dc-section");
      s1.appendChild(el("h3", "", "站点信息"));
      var m1 = el("div", "dc-meta");
      if (r.siteName) m1.appendChild(metaRow("站点", r.siteName));
      m1.appendChild(metaRow("地址", hostNote(r.url) + " · 演示占位"));
      s1.appendChild(m1);
      article.appendChild(s1);
      if (r.why) {
        var s2 = el("section", "dc-section");
        s2.appendChild(el("h3", "", "推荐理由"));
        s2.appendChild(el("p", "plain-value", r.why));
        article.appendChild(s2);
      }
      var note = el("div", "risk-note");
      note.appendChild(icon("info", 16));
      note.appendChild(el("div", "", "成员站点分享为界面演示，占位地址不实际跳转；正式落地由作者在知识库维护条目，社区只做交流。"));
      article.appendChild(note);
    }

    cols.appendChild(article);
    cols.appendChild(rail);
    renderResourceRail(rail, r, found.packId);
    c.appendChild(cols);

    var bottom = el("div", "detail-bottom");
    var back2 = el("a", "back-link");
    back2.href = back.href;
    back2.appendChild(icon("arrow-left", 15));
    back2.appendChild(document.createTextNode(back.label));
    bottom.appendChild(back2);
    c.appendChild(bottom);
    view.appendChild(c);

    if (found.packId) {
      requestAnimationFrame(function () {
        var t = document.getElementById("pack-" + found.packId);
        if (t) { t.scrollIntoView({ behavior: "instant", block: "center" }); t.focus({ preventScroll: true }); }
      });
    }
  }

  function renderResourceRail(rail, r, packId) {
    var card = el("div", "rail-card");
    if (r.kind === "official") {
      var packs = r.pack || [];
      card.appendChild(el("p", "rail-kicker", r.urlLabel === "打开工具" ? "在线使用 / 真实链接" : "下载 / 真实链接"));
      if (packs.length) {
        var all = el("a", "btn btn-primary btn-block");
        all.id = "resource-primary";
        all.href = resolveUrl(r.allUrl || packs[0].url);
        all.target = "_blank";
        all.rel = "noopener noreferrer";
        all.appendChild(document.createTextNode("查看全部资料包"));
        all.appendChild(icon("ext", 14));
        card.appendChild(all);
        card.appendChild(el("p", "rail-note", "GitHub Release 页 · 新窗口打开；单个资料包在正文中选择下载。"));
      } else {
        var a = el("a", "btn btn-primary btn-block");
        a.id = "resource-primary";
        a.href = resolveUrl(r.url);
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.appendChild(document.createTextNode(r.urlLabel || "打开链接"));
        a.appendChild(icon("ext", 14));
        card.appendChild(a);
        var note = [sizeNote(r), hostNote(r.url)].filter(Boolean).join(" · ");
        if (note) card.appendChild(el("p", "rail-note", note + " · 新窗口打开"));
      }
      var meta = el("div", "rail-meta");
      if (r.source) meta.appendChild(metaRow("来源", r.source));
      if (r.updated) meta.appendChild(metaRow("更新", r.updated));
      if (packs.length) meta.appendChild(metaRow("资料包", packs.length + " 个"));
      else if (sizeNote(r)) meta.appendChild(metaRow("文件", sizeNote(r)));
      card.appendChild(meta);
    } else {
      card.appendChild(el("p", "rail-kicker", "操作 / 演示"));
      var demo = el("button", "btn btn-primary btn-block");
      demo.type = "button";
      demo.id = "resource-primary";
      demo.appendChild(document.createTextNode("打开站点（演示）"));
      demo.appendChild(icon("ext", 14));
      demo.addEventListener("click", function () {
        showToast("原型演示：成员站点为占位地址（" + r.url + "），不实际跳转。");
      });
      card.appendChild(demo);
      card.appendChild(el("p", "rail-note", "成员站点未接后端，点击仅演示说明。"));
      var mm = el("div", "rail-meta");
      mm.appendChild(metaRow("类型", "成员站点分享"));
      mm.appendChild(metaRow("作者", authorOf(r.author).nickname, true));
      mm.appendChild(metaRow("发布", "演示数据"));
      card.appendChild(mm);
    }
    resourceCopyButton(card);
    rail.appendChild(card);
  }

  /* ══════════ 学习路线详情渲染 ══════════ */
  function routeBackInfo(r) {
    if (routeOrigin && routeOrigin.member === r.author) {
      if (routeOrigin.type === "wiki") {
        return { href: routeOrigin.hash, label: "返回知识库", crumb: "知识库 / 成员学习路线 / " + r.title };
      }
      return {
        href: routeOrigin.hash,
        label: "返回" + authorOf(r.author).nickname + "的主页",
        crumb: authorOf(r.author).nickname + "的主页 / 学习路线 / " + r.title
      };
    }
    return {
      href: buildProfileHash({ member: r.author, tab: "routes" }),
      label: "返回" + authorOf(r.author).nickname + "的主页",
      crumb: authorOf(r.author).nickname + "的主页 / 学习路线 / " + r.title
    };
  }

  function renderRoute(member, id) {
    currentMember = member;
    currentRouteId = id;
    var view = $("view-route");
    view.innerHTML = "";
    var c = el("div", "container");
    var r = routeById(id);
    var valid = r && r.author === member && MEMBER.authors[member];

    if (!valid) {
      var top0 = el("div", "detail-top");
      var back0 = el("a", "back-link");
      back0.id = "back-link";
      back0.href = (routeOrigin && routeOrigin.hash) || "#/wiki";
      back0.appendChild(icon("arrow-left", 15));
      back0.appendChild(document.createTextNode("返回知识库"));
      top0.appendChild(back0);
      c.appendChild(top0);
      var nf = el("div", "empty-block");
      nf.appendChild(icon("inbox", 30));
      nf.appendChild(el("h2", "", "没有找到这条学习路线"));
      nf.appendChild(el("p", "", "链接可能已失效，或该路线不在本原型的演示数据中。"));
      var nb = el("a", "btn btn-ghost btn-sm", "返回知识库");
      nb.href = "#/wiki";
      nf.appendChild(nb);
      c.appendChild(nf);
      view.appendChild(c);
      return;
    }

    var author = authorOf(r.author);
    var back = routeBackInfo(r);
    var owner = isOwner(member);

    var top = el("div", "detail-top");
    var bl = el("a", "back-link");
    bl.id = "back-link";
    bl.href = back.href;
    bl.appendChild(icon("arrow-left", 15));
    bl.appendChild(document.createTextNode(back.label));
    bl.addEventListener("click", function () { routeBackNav = true; });
    top.appendChild(bl);
    top.appendChild(el("span", "detail-crumb", back.crumb));
    c.appendChild(top);

    var cols = el("div", "detail-cols");
    var article = el("article", "detail-article");
    var rail = el("aside", "detail-rail");
    rail.setAttribute("aria-label", "阶段导航与路线信息");

    /* 头部 */
    var head = el("header");
    head.appendChild(el("p", "dc-kicker", "MEMBER / ROUTE · 学习路线"));
    var flags = el("div", "dc-flags");
    flags.appendChild(el("span", "src-badge is-member", "成员路线 · 演示"));
    flags.appendChild(el("span", "demo-tag", "界面演示数据"));
    flags.appendChild(el("span", "flag-note", "作者个人经验 · 非官方统一课程"));
    head.appendChild(flags);
    var h1 = el("h1", "", r.title);
    h1.id = "route-title";
    h1.tabIndex = -1;
    head.appendChild(h1);
    if (r.positioning) head.appendChild(el("p", "dc-summary", r.positioning));
    var ml = el("div", "dc-meta-line");
    if (r.difficulty) ml.appendChild(el("span", "", "难度 · " + (DIFFICULTY[r.difficulty] || r.difficulty)));
    if (r.weeks) ml.appendChild(el("span", "", "建议 " + r.weeks + " 周"));
    ml.appendChild(el("span", "", r.stages.length + " 个阶段"));
    ml.appendChild(el("span", "", "更新 · 演示"));
    head.appendChild(ml);
    if (r.tags.length) {
      var ul = el("ul", "dc-tags");
      r.tags.forEach(function (t) { ul.appendChild(el("li", "", t)); });
      head.appendChild(ul);
    }
    article.appendChild(head);

    /* 完整作者卡（可回个人主页） */
    var ar = el("div", "author-row");
    ar.appendChild(el("span", "avatar", author.initial || author.nickname.charAt(0)));
    var am = el("div", "author-main");
    var an = el("div", "author-name");
    an.appendChild(document.createTextNode(author.nickname));
    an.appendChild(el("span", "approved-chip", "已获批"));
    am.appendChild(an);
    am.appendChild(el("div", "author-sub", (author.direction || "成员") + " · 演示账号"));
    if (author.bio) am.appendChild(el("p", "author-bio", author.bio));
    ar.appendChild(am);
    var home = el("a", "btn-quiet author-home");
    home.id = "author-home";
    home.href = "#/u/" + encodeURIComponent(r.author);
    home.appendChild(icon("home", 14));
    home.appendChild(document.createTextNode("查看主页"));
    ar.appendChild(home);
    article.appendChild(ar);

    /* 个人经验提示（自然、不吓人） */
    var note = el("div", "route-note");
    note.id = "route-note";
    note.appendChild(icon("info", 16));
    note.appendChild(el("div", "", "这条路线来自作者自己的学习经历，供你参考；不是官方统一课程，节奏可以按自己的情况调整。"));
    article.appendChild(note);

    /* 定位与适合人群 / 作者自述 / 前置知识 */
    var s1 = el("section", "dc-section");
    s1.appendChild(el("h3", "", "定位与适合人群"));
    if (r.positioning) s1.appendChild(el("p", "plain-value", r.positioning));
    if (r.audience) s1.appendChild(el("p", "plain-value", r.audience));
    article.appendChild(s1);

    if (r.authorNote) {
      var s2 = el("section", "dc-section");
      s2.appendChild(el("h3", "", "作者自述"));
      s2.appendChild(el("p", "plain-value", r.authorNote));
      article.appendChild(s2);
    }
    if (r.prereq) {
      var s3 = el("section", "dc-section");
      s3.appendChild(el("h3", "", "前置知识"));
      s3.appendChild(el("p", "plain-value", r.prereq));
      article.appendChild(s3);
    }

    /* 分阶段路线 */
    var s4 = el("section", "dc-section");
    s4.appendChild(el("h3", "", "分阶段路线 · " + r.stages.length + " 个阶段"));
    var blocks = el("div", "stage-blocks");
    blocks.id = "stage-blocks";
    r.stages.forEach(function (st, i) {
      var block = el("div", "stage-block");
      block.id = "stage-" + (i + 1);
      block.appendChild(el("span", "stage-n", String(i + 1)));
      block.appendChild(el("h4", "", st.title));
      if (st.goal) {
        var f1 = el("div", "stage-field");
        f1.appendChild(el("i", "", "目标"));
        f1.appendChild(el("p", "", st.goal));
        block.appendChild(f1);
      }
      if (st.materials && st.materials.length) {
        var f2 = el("div", "stage-field");
        f2.appendChild(el("i", "", "推荐资料"));
        var ul2 = el("ul", "stage-materials");
        st.materials.forEach(function (m) { ul2.appendChild(materialItem(m)); });
        f2.appendChild(ul2);
        block.appendChild(f2);
      }
      if (st.done) {
        var f3 = el("div", "stage-field stage-done");
        f3.appendChild(el("i", "", "完成标准"));
        f3.appendChild(el("p", "", st.done));
        block.appendChild(f3);
      }
      blocks.appendChild(block);
    });
    s4.appendChild(blocks);
    article.appendChild(s4);

    /* 相关板子与驱动（真实深链到 07 社区详情） */
    var related = (r.related || []).map(postById).filter(Boolean);
    if (related.length) {
      var s5 = el("section", "dc-section");
      s5.appendChild(el("h3", "", "相关板子与驱动"));
      var pl = el("div", "pack-list");
      related.forEach(function (p) {
        var a = el("a", "pack-row");
        a.href = COMMUNITY + "#/i/" + encodeURIComponent(p.id);
        var body = el("span", "pack-body");
        var t = el("span", "pack-title", p.title);
        t.appendChild(icon("ext", 13));
        body.appendChild(t);
        body.appendChild(el("span", "pack-summary", stripDemo(p.summary)));
        a.appendChild(body);
        var dl = el("span", "pack-dl", "在社区查看");
        dl.appendChild(icon("arrow-right", 13));
        a.appendChild(dl);
        pl.appendChild(a);
      });
      s5.appendChild(pl);
      s5.appendChild(el("p", "resource-note", "板子与驱动为联调演示数据，详情在社区探索原型（07）查看。"));
      article.appendChild(s5);
    }

    /* 资源链接（演示占位，不跳转） */
    if (r.resources && r.resources.length) {
      var s6 = el("section", "dc-section");
      s6.appendChild(el("h3", "", "资源链接"));
      var rl = el("div", "pack-list");
      r.resources.forEach(function (res) {
        var b = el("button", "btn-quiet");
        b.type = "button";
        b.appendChild(document.createTextNode(res.label));
        b.appendChild(icon("ext", 13));
        b.addEventListener("click", function () {
          showToast("原型演示：资源链接为占位地址（" + res.url + "），未接后端，不实际跳转。");
        });
        rl.appendChild(b);
      });
      s6.appendChild(rl);
      s6.appendChild(el("p", "resource-note", "演示占位地址，不实际跳转；正式实现由作者填写真实资源链接。"));
      article.appendChild(s6);
    }

    cols.appendChild(article);
    cols.appendChild(rail);
    renderRouteRail(rail, r, owner);
    c.appendChild(cols);

    var bottom = el("div", "detail-bottom");
    var back2 = el("a", "back-link");
    back2.href = back.href;
    back2.addEventListener("click", function () { routeBackNav = true; });
    back2.appendChild(icon("arrow-left", 15));
    back2.appendChild(document.createTextNode(back.label));
    bottom.appendChild(back2);
    var home2 = el("a", "back-link");
    home2.href = "#/u/" + encodeURIComponent(r.author);
    home2.appendChild(icon("home", 14));
    home2.appendChild(document.createTextNode(author.nickname + "的主页"));
    bottom.appendChild(home2);
    c.appendChild(bottom);
    view.appendChild(c);
    updateStageSpy();
  }

  function materialItem(m) {
    var li = el("li");
    if (m.type === "post") {
      var a = el("a", "", m.label);
      a.href = COMMUNITY + "#/i/" + encodeURIComponent(m.ref);
      li.appendChild(a);
    } else if (m.type === "tool") {
      var t = el("a", "", m.label);
      t.href = resolveUrl("tools/" + m.ref + ".html");
      t.target = "_blank";
      t.rel = "noopener noreferrer";
      li.appendChild(t);
    } else if (m.type === "demo") {
      var b = el("button", "mat-demo", m.label);
      b.type = "button";
      b.addEventListener("click", function () {
        showToast("原型演示：资料为占位地址（" + m.url + "），不实际跳转。");
      });
      li.appendChild(b);
    } else {
      li.appendChild(document.createTextNode(m.label));
    }
    return li;
  }

  function renderRouteRail(rail, r, owner) {
    var card = el("div", "rail-card");
    card.appendChild(el("p", "rail-kicker", "阶段导航"));
    var nav = el("nav", "stage-nav");
    nav.id = "stage-nav";
    nav.setAttribute("aria-label", "路线阶段导航");
    r.stages.forEach(function (st, i) {
      var b = el("button");
      b.type = "button";
      b.dataset.stage = "stage-" + (i + 1);
      b.setAttribute("aria-current", i === 0 ? "true" : "false");
      b.appendChild(el("span", "sn-n", String(i + 1)));
      b.appendChild(el("span", "sn-t", st.title));
      b.title = st.title;
      b.addEventListener("click", function () {
        var target = $(b.dataset.stage);
        if (target) target.scrollIntoView({ behavior: mqReduce.matches ? "instant" : "smooth", block: "start" });
      });
      nav.appendChild(b);
    });
    card.appendChild(nav);

    var meta = el("div", "rail-meta");
    meta.appendChild(metaRow("阶段", r.stages.length + " 个"));
    if (r.difficulty) meta.appendChild(metaRow("难度", DIFFICULTY[r.difficulty] || r.difficulty));
    if (r.weeks) meta.appendChild(metaRow("建议周数", r.weeks + " 周"));
    meta.appendChild(metaRow("更新", "演示数据"));
    card.appendChild(meta);

    /* 复制深链（真实可用） */
    var copy = el("button", "copy-link");
    copy.type = "button";
    copy.id = "copy-link";
    copy.appendChild(icon("copy", 14));
    copy.appendChild(document.createTextNode("复制本页链接"));
    var copyTimer = 0;
    copy.addEventListener("click", function () {
      copyText(location.href).then(function () {
        copy.lastChild.textContent = "已复制";
        copy.classList.add("is-done");
      }, function () {
        copy.lastChild.textContent = "复制失败，请手动复制地址栏";
      }).then(function () {
        clearTimeout(copyTimer);
        copyTimer = setTimeout(function () {
          copy.lastChild.textContent = "复制本页链接";
          copy.classList.remove("is-done");
        }, 2400);
      });
    });
    card.appendChild(copy);

    /* 作者本人：编辑入口（仅演示） */
    if (owner) {
      var er = el("div", "edit-row");
      er.id = "edit-row";
      er.appendChild(el("p", "rail-kicker", "作者操作"));
      var eb = el("button", "btn-quiet");
      eb.type = "button";
      eb.id = "edit-route-btn";
      eb.appendChild(icon("edit", 13));
      eb.appendChild(document.createTextNode("编辑这条路线（演示）"));
      eb.addEventListener("click", function () { openDialog("edit-route", r); });
      er.appendChild(eb);
      er.appendChild(el("p", "admin-hint", "编辑入口仅作者本人可见；未接后端，点击仅说明流程。"));
      card.appendChild(er);
    }

    /* 管理员：事后管理（仅演示，与 07 口径一致） */
    if (state.identity === "admin") {
      var adminRow = el("div", "admin-row");
      adminRow.id = "admin-row";
      adminRow.appendChild(el("p", "rail-kicker", "ADMIN / 事后管理（演示）"));
      var aa = el("div", "admin-actions");
      var hide = el("button", "btn-quiet");
      hide.type = "button";
      hide.appendChild(icon("eye-off", 13));
      hide.appendChild(document.createTextNode("隐藏（演示）"));
      hide.addEventListener("click", function () {
        showToast("演示：正式实现经 admin-moderate 事后隐藏，需填写原因（1–500 字）并写入审计。");
      });
      aa.appendChild(hide);
      var feat = el("button", "btn-quiet");
      feat.type = "button";
      feat.appendChild(icon("star", 13));
      feat.appendChild(document.createTextNode("设为精选（演示）"));
      feat.addEventListener("click", function () {
        showToast("演示：精选是事后推荐标记，不是审核；正式实现仅 published 内容可精选。");
      });
      aa.appendChild(feat);
      adminRow.appendChild(aa);
      adminRow.appendChild(el("p", "admin-hint", "不做发布前审核；隐藏/精选均为事后操作，原因与动作写入审计。"));
      card.appendChild(adminRow);
    }

    card.appendChild(el("p", "rail-note", "路线由作者在个人主页维护，知识库只做索引。"));
    rail.appendChild(card);
  }

  /* 阶段导航滚动高亮（scrollspy） */
  var spyTick = false;
  function updateStageSpy() {
    if (currentView !== "route") return;
    var blocks = document.querySelectorAll(".stage-block");
    if (!blocks.length) return;
    var line = window.scrollY + 64 + 60;
    var active = blocks[0].id;
    Array.prototype.forEach.call(blocks, function (b) {
      if (b.offsetTop <= line) active = b.id;
    });
    Array.prototype.forEach.call(document.querySelectorAll("#stage-nav button"), function (b) {
      b.setAttribute("aria-current", b.dataset.stage === active ? "true" : "false");
    });
  }

  /* ══════════ 路由 ══════════ */
  function showView(name) {
    ["wiki", "profile", "route", "resource"].forEach(function (n) {
      var v = $("view-" + n);
      v.hidden = n !== name;
      v.classList.remove("view-in");
    });
    var v = $("view-" + name);
    void v.offsetWidth;
    v.classList.add("view-in");
  }

  function updateTopnav(r) {
    var navLinks = document.querySelectorAll(".topnav a");
    var inWikiSection = r.view === "wiki" || r.view === "profile" || r.view === "route" || r.view === "resource";
    Array.prototype.forEach.call(navLinks, function (a) {
      var active = a.dataset.nav === "wiki" && inWikiSection;
      a.classList.toggle("is-active", active);
      if (active) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  }

  function route() {
    var r = parseHash(location.hash);
    var prev = currentView;

    /* 离开列表视图时快照滚动位置 */
    if (prev === "wiki" && r.view !== "wiki" && lastWikiHash) {
      wikiSnaps[lastWikiHash] = { y: window.scrollY, last: lastViewedRoute };
    }
    if (prev === "profile" && r.view !== "profile" && lastProfileHash) {
      profileSnaps[lastProfileHash] = { y: window.scrollY };
    }

    /* 记录返回上下文（按本次进入的来源，不沿用旧来源） */
    if (r.view !== "profile") routeBackNav = false;
    if (r.view === "route") {
      lastRouteHash = "#/u/" + encodeURIComponent(r.member) + "/route/" + encodeURIComponent(r.id);
      if (prev === "wiki") routeOrigin = { type: "wiki", hash: lastWikiHash || "#/wiki", member: r.member };
      else if (prev === "profile") routeOrigin = { type: "profile", hash: lastProfileHash || buildProfileHash({ member: r.member, tab: "routes" }), member: r.member };
      else if (!routeOrigin || routeOrigin.member !== r.member) routeOrigin = null;
    }
    if (r.view === "resource") {
      if (prev === "wiki") {
        var backHash = lastWikiHash || buildWikiHash({ tab: "routes" });
        resourceBack = { href: backHash, label: "返回" + tabName(parseHash(backHash).tab), tab: parseHash(backHash).tab };
      } else if (prev === "profile") {
        resourceBack = { href: lastProfileHash || "#/wiki?tab=sites", label: "返回作者主页", tab: "" };
      } else if (!prev) {
        resourceBack = null;
      }
    }
    if (r.view === "profile") {
      if (prev === "wiki") {
        profileBack = { href: lastWikiHash || "#/wiki", label: "返回知识库" };
        profileBaseBack = profileBack;
      } else if (prev === "route") {
        /* 作者卡/底部主页链接 → 返回当前来源路线；路线页自己的「返回主页」则恢复主页原来源 */
        if (routeBackNav) {
          routeBackNav = false;
          if (profileBaseBack) profileBack = profileBaseBack;
        } else {
          profileBack = { href: lastRouteHash || buildProfileHash({ member: r.member, tab: "routes" }), label: "返回学习路线" };
        }
      } else if (!prev) {
        /* 冷启动深链（prev 为空）没有本次来源，不显示会误导的旧返回链接 */
        profileBack = null;
        profileBaseBack = null;
      }
    }

    closeMenu(false);
    showView(r.view);
    updateTopnav(r);

    if (r.view === "wiki") {
      lastWikiHash = buildWikiHash(r);
      renderWiki(r, {});
      var snap = wikiSnaps[lastWikiHash];
      if (snap && (prev === "route" || prev === "profile" || prev === "resource")) {
        requestAnimationFrame(function () {
          window.scrollTo({ top: snap.y, behavior: "instant" });
          var card = document.querySelector('#route-grid [data-route="' + CSS.escape(lastViewedRoute || "") + '"] .rc-title');
          focusEl(card || $("wiki-title"), true);
        });
      } else if (prev === "route" || prev === "profile" || prev === "resource") {
        window.scrollTo({ top: 0, behavior: "instant" });
        focusEl($("wiki-title"), true);
      } else if (prev === "wiki") {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
      if (pendingFocusSearch) {
        pendingFocusSearch = false;
        focusEl(wikiSearch);
        wikiSearch.select();
      }
    } else if (r.view === "profile") {
      lastProfileHash = buildProfileHash(r);
      renderProfile(r.member, r.tab);
      var psnap = profileSnaps[lastProfileHash];
      if (psnap && prev === "route") {
        requestAnimationFrame(function () {
          window.scrollTo({ top: psnap.y, behavior: "instant" });
          var row = document.querySelector('.p-route[data-route="' + CSS.escape(lastViewedRoute || "") + '"] .p-route-title');
          focusEl(row || $("profile-title"), true);
        });
      } else if (prev === "route" || prev === "wiki") {
        window.scrollTo({ top: 0, behavior: "instant" });
        focusEl($("profile-title"), true);
      } else if (prev === "profile") {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    } else if (r.view === "resource") {
      renderResource(r.id);
      window.scrollTo({ top: 0, behavior: "instant" });
      focusEl($("resource-title"), true);
    } else {
      if (r.id) lastViewedRoute = r.id;
      renderRoute(r.member, r.id);
      window.scrollTo({ top: 0, behavior: "instant" });
      focusEl($("route-title"), true);
    }
    currentView = r.view;
  }

  /* ══════════ 个人中心菜单 ══════════ */
  var accBtn = $("account-btn"), menu = $("account-menu");
  var menuOpen = false;

  function visibleMenuItems() {
    return Array.prototype.filter.call(menu.querySelectorAll(".menu-item"), function (b) { return !b.hidden; });
  }
  function renderMenu() {
    var id = IDENTITIES[state.identity];
    $("menu-head").textContent = id.label + " · 原型演示";
    $("menu-admin").hidden = state.identity !== "admin";
    $("menu-auth").textContent = state.identity === "anon" ? "登录 / 注册" : "退出（演示）";
    Array.prototype.forEach.call(menu.querySelectorAll(".identity-row"), function (b) {
      var active = b.dataset.identity === state.identity;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-checked", active ? "true" : "false");
    });
    accBtn.innerHTML = "";
    if (state.identity === "anon") accBtn.appendChild(icon("user", 18));
    else accBtn.appendChild(el("span", "avatar-initial", id.initial));
  }
  function openMenu() {
    renderMenu();
    menu.hidden = false;
    menuOpen = true;
    accBtn.setAttribute("aria-expanded", "true");
    var items = visibleMenuItems();
    if (items.length) items[0].focus();
  }
  function closeMenu(restoreFocus) {
    if (!menuOpen) return;
    menu.hidden = true;
    menuOpen = false;
    accBtn.setAttribute("aria-expanded", "false");
    if (restoreFocus) accBtn.focus();
  }
  accBtn.addEventListener("click", function () {
    if (menuOpen) closeMenu(true); else openMenu();
  });
  menu.addEventListener("keydown", function (e) {
    var items = visibleMenuItems();
    var i = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === "Home") { e.preventDefault(); items[0].focus(); }
    else if (e.key === "End") { e.preventDefault(); items[items.length - 1].focus(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
  });
  menu.addEventListener("focusout", function (e) {
    if (menuOpen && e.relatedTarget && !menu.contains(e.relatedTarget) && e.relatedTarget !== accBtn) {
      closeMenu(false);
    }
  });
  document.addEventListener("pointerdown", function (e) {
    if (menuOpen && !menu.contains(e.target) && !accBtn.contains(e.target)) closeMenu(false);
  });
  $("menu-profile").addEventListener("click", function () {
    var id = IDENTITIES[state.identity];
    if (!id.author) {
      openDialog(state.identity === "anon" ? "login" : "admin-profile");
      return;
    }
    closeMenu(false);
    location.hash = "#/u/" + encodeURIComponent(id.author);
  });
  $("menu-workspace").addEventListener("click", function () {
    closeMenu(false);
    location.href = COMMUNITY + "#/me";
  });
  $("menu-auth").addEventListener("click", function () {
    if (state.identity === "anon") { openDialog("login"); return; }
    closeMenu(false);
    setIdentity("anon");
    showToast("已退出（演示身份）");
    focusEl(accBtn);
  });
  Array.prototype.forEach.call(menu.querySelectorAll(".identity-row"), function (row) {
    row.addEventListener("click", function (e) {
      e.stopPropagation();
      setIdentity(row.dataset.identity);
      var fresh = menu.querySelector('.identity-row[data-identity="' + row.dataset.identity + '"]');
      focusEl(fresh);
    });
  });

  window.addEventListener("storage", function (e) {
    if (e.key !== IDENTITY_KEY) return;
    var next = IDENTITIES[e.newValue] ? e.newValue : "anon";
    if (next === state.identity) return;
    state.identity = next;
    renderMenu();
    if (currentView === "route" && currentRouteId) renderRoute(currentMember, currentRouteId);
    else if (currentView === "profile" && currentMember) renderProfile(currentMember, currentTab);
    else if (currentView === "wiki") renderWiki(parseHash(location.hash), {});
  });

  function setIdentity(key) {
    if (!IDENTITIES[key]) return;
    state.identity = key;
    storeIdentity(key);
    renderMenu();
    var y = window.scrollY;
    if (currentView === "route" && currentRouteId) {
      renderRoute(currentMember, currentRouteId);
      window.scrollTo({ top: y, behavior: "instant" });
    } else if (currentView === "profile" && currentMember) {
      renderProfile(currentMember, currentTab);
      window.scrollTo({ top: y, behavior: "instant" });
    } else if (currentView === "wiki") {
      renderWiki(parseHash(location.hash), {});
      window.scrollTo({ top: y, behavior: "instant" });
    }
    showToast("演示身份：" + IDENTITIES[key].label);
  }

  /* ══════════ 原型说明对话框 ══════════ */
  var backdrop = $("dialog-backdrop"), dialog = $("dialog");
  var dialogTitle = $("dialog-title"), dialogBody = $("dialog-body");
  var dialogClose = $("dialog-close"), dialogOk = $("dialog-ok");
  var inertTargets = [$("topbar"), document.querySelector("main"), document.querySelector(".footer"), $("skip-link")];
  var dialogOpen = false, lastFocus = null;

  function iP(text, muted) { return el("p", muted ? "muted" : "", text); }
  function iCard(title, lines) {
    var c = el("div", "info-card");
    c.appendChild(el("h4", "", title));
    lines.forEach(function (l) { c.appendChild(iP(l)); });
    return c;
  }
  function iList(ordered, items) {
    var l = el(ordered ? "ol" : "ul");
    items.forEach(function (t) { l.appendChild(el("li", "", t)); });
    return l;
  }
  function buildDialog(key, arg) {
    var title = "", nodes = [];
    if (key === "login") {
      title = "登录 / 注册（原型说明）";
      nodes.push(iP("正式社区需 HTTPS 环境。注册用邮箱 + 密码，提交申请后等待管理员批准；忘记密码联系管理员人工重置（无自助找回）。"));
      nodes.push(iCard("演示提示", ["本原型不连接真实 Auth。", "可在头像菜单底部切换演示身份（匿名 / 联调测试C / 联调测试A / 管理员），三个原型共用同一演示身份。"]));
    } else if (key === "admin-profile") {
      title = "我的主页";
      nodes.push(iP("当前演示身份是管理员，没有成员公开主页；成员公开主页只属于获批成员。"));
      nodes.push(iP("在头像菜单底部切换为「获批成员 · 联调测试C / 联调测试A」，即可打开对应的公开主页。个人工作台仍在 07 社区探索的 #/me。"));
      nodes.push(iCard("演示提示", ["本原型不连接真实账号系统。", "管理员身份只用于演示事后管理入口。"]));
    } else if (key === "wiki-help") {
      title = "知识库说明";
      nodes.push(iP("交流在社区，资料沉淀在知识库：这里放学习路线、器件与手册、工具与站点、课业传承；社区只做最新动态、讨论与成员项目交流。"));
      nodes.push(iP("学习路线归成员个人所有，在作者自己的主页编辑维护；器件手册、工具与站点、课业传承来自协会仓库快照，成员站点分享来自成员并标演示。"));
      nodes.push(iP("知识库不重复维护资源正文：社区旧资源入口统一迁到这里；没有内容的分类如实显示空态，不编造条目。"));
      nodes.push(iP("路线是作者个人经验，不是官方统一教程；无内容预审，请自行判断适用性。"));
      nodes.push(iP(NAV.site.notice));
      nodes.push(iCard("原型演示", ["路线补充条目与成员站点为界面演示，未连接后端。", "本原型仅桌面版，手机未设计。"]));
    } else if (key === "new-route" || key === "edit-route") {
      title = key === "new-route" ? "新建学习路线（原型说明）" : "编辑学习路线（原型说明）";
      if (key === "edit-route" && arg) nodes.push(iP("当前路线：" + arg.title + "（演示数据）", true));
      nodes.push(iP("路线在作者自己的主页维护，发布后学弟学妹即可在主页与知识库看到。正式实现流程："));
      nodes.push(iList(true, [
        "填写标题、定位、适合人群与前置知识",
        "分阶段填写：每阶段目标 / 推荐资料 / 完成标准或成果",
        "关联自己的板子、驱动与资源链接",
        "保存草稿，可反复编辑",
        "发布即公开，无发布前审核；管理员可事后隐藏"
      ]));
      nodes.push(iCard("边界", ["本原型未连接真实发布接口，按钮仅说明流程，不产生真实路线。", "知识库自动聚合已发布路线，不需要第二次录入。"]));
    } else if (key === "edit-profile") {
      title = "编辑公开资料（原型说明）";
      nodes.push(iP("正式实现中，获批成员可编辑公开昵称、方向与简介；私密字段（真实姓名、学号、邮箱）绝不公开显示。"));
      nodes.push(iCard("演示提示", ["本原型未连接后端，按钮仅说明流程。", "公开主页当前展示的是联调测试账号的演示资料。"]));
    }
    return { title: title, nodes: nodes };
  }
  function openDialog(key, arg) {
    var cfg = buildDialog(key, arg);
    if (!cfg.title) return;
    lastFocus = document.activeElement;
    closeMenu(false);
    dialogTitle.textContent = cfg.title;
    dialogBody.innerHTML = "";
    cfg.nodes.forEach(function (n) { dialogBody.appendChild(n); });
    backdrop.hidden = false;
    dialogOpen = true;
    inertTargets.forEach(function (t) { if (t) t.setAttribute("inert", ""); });
    dialogClose.focus();
  }
  function closeDialog(restore) {
    if (!dialogOpen) return;
    backdrop.hidden = true;
    dialogOpen = false;
    inertTargets.forEach(function (t) { if (t) t.removeAttribute("inert"); });
    if (restore !== false) {
      var ret = lastFocus;
      var usable = ret && document.contains(ret) && ret.getClientRects().length;
      focusEl(usable ? ret : accBtn);
    }
    lastFocus = null;
  }
  dialogClose.addEventListener("click", function () { closeDialog(true); });
  dialogOk.addEventListener("click", function () { closeDialog(true); });
  backdrop.addEventListener("pointerdown", function (e) { if (e.target === backdrop) closeDialog(true); });
  backdrop.addEventListener("keydown", function (e) {
    /* stopPropagation：Esc 只关对话框，不再冒泡到全局 handler 误触发「路线返回」 */
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeDialog(true); return; }
    if (e.key === "Tab") {
      var focusables = Array.prototype.filter.call(
        dialog.querySelectorAll("button, a[href], textarea, input"),
        function (n) { return n.getClientRects().length; }
      );
      if (!focusables.length) return;
      var i = focusables.indexOf(document.activeElement);
      e.preventDefault();
      var next = e.shiftKey ? (i - 1 + focusables.length) % focusables.length : (i + 1) % focusables.length;
      focusables[next].focus();
    }
  });

  /* ══════════ 全局键盘 ══════════ */
  function isTyping() {
    var a = document.activeElement;
    return a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable);
  }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (dialogOpen) { e.preventDefault(); closeDialog(true); return; }
      if (menuOpen) { e.preventDefault(); closeMenu(true); return; }
      var r = parseHash(location.hash);
      if (currentView === "wiki" && r.q) {
        e.preventDefault();
        setWikiParam("q", "");
        focusEl(wikiSearch);
        return;
      }
      if (currentView === "route") {
        e.preventDefault();
        var rr = routeById(currentRouteId);
        var info = rr ? routeBackInfo(rr) : { href: "#/wiki" };
        location.hash = info.href;
        return;
      }
      if (currentView === "resource") {
        e.preventDefault();
        var fr = findResource(currentResourceId);
        var rinfo = fr ? resourceBackInfo(fr.resource) : { href: "#/wiki" };
        location.hash = rinfo.href;
        return;
      }
    }
    var typing = isTyping();
    if ((e.key === "/" && !typing) || ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === "k")) {
      e.preventDefault();
      var wr = parseHash(location.hash);
      if (currentView !== "wiki" || wr.tab !== "routes") {
        pendingFocusSearch = true;
        location.hash = buildWikiHash({ tab: "routes" });
      } else {
        focusEl(wikiSearch);
        wikiSearch.select();
      }
    }
  });

  /* ── 搜索 / 筛选 / tabs / 帮助事件 ── */
  wikiSearch.addEventListener("input", function () { setWikiParam("q", wikiSearch.value); });
  $("wiki-search-clear").addEventListener("click", function () {
    setWikiParam("q", "");
    focusEl(wikiSearch);
  });
  
  $("wiki-tabs").addEventListener("keydown", function (ev) {
    if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
    ev.preventDefault();
    var keys = RESOURCE_TABS.map(function (t) { return t.id; });
    var cur = parseHash(location.hash).tab;
    var i = keys.indexOf(cur);
    var next = ev.key === "ArrowRight" ? (i + 1) % keys.length : (i - 1 + keys.length) % keys.length;
    setWikiParam("tab", keys[next]);
    focusEl($("wiki-tab-" + keys[next]));
  });
  RESOURCE_TABS.forEach(function (t) {
    $("wiki-tab-" + t.id).addEventListener("click", function () { setWikiParam("tab", t.id); });
  });

  /* ── 顶栏滚动态 / 跳过链接 / scrollspy ── */
  var topbar = $("topbar");
  function onScroll() {
    topbar.classList.toggle("is-scrolled", window.scrollY > 8);
    if (!spyTick) {
      spyTick = true;
      requestAnimationFrame(function () { spyTick = false; updateStageSpy(); });
    }
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  $("skip-link").addEventListener("click", function (e) {
    e.preventDefault();
    if (currentView === "wiki") focusEl(wikiSearch);
    else if (currentView === "profile") focusEl($("profile-title"));
    else if (currentView === "resource") focusEl($("resource-title"));
    else focusEl($("route-title"));
  });

  /* ── 初始化 ── */
  /* 滚动恢复完全由本原型的快照管理（与 07 同）：禁用浏览器自动恢复，
   * 否则历史导航会注入旧条目的滚动值，覆盖列表→详情→返回的位置恢复。 */
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  if (!location.hash || location.hash === "#") {
    history.replaceState(null, "", "#/wiki");
  }
  renderMenu();
  route();
  window.addEventListener("hashchange", route);
})();