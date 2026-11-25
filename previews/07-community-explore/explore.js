/* 电创导航 · 社区探索原型（previews/07-community-explore，仅桌面）—— 交互逻辑
 * 结构：现代论坛式公共内容流（探索）＋ 独立详情（hash 路由）＋ 个人工作台（tab 视图）。
 * 信息架构（第六轮）：社区只负责交流——最新动态、讨论、成员项目/作品（板卡、驱动、开发记录）；
 *   器件手册、工具与站点、课业传承等静态资料与学习路线统一沉淀在 08 知识库（#/wiki 与 #/k/<id>）。
 * 数据只读：links-data.js（data/links.js 原样快照，仅用于旧资源深链迁移映射）、
 *          member-data.js（联调演示 fixtures）、comments-data.js（评论界面演示）。
 *          不写回任何正式源，不连接真实云。
 * 路由：#/explore?cat=&view=&q= ｜ #/i/<id> ｜ #/me?tab=profile|content|status|admin
 * 全局导航：首页/社区探索/知识库/关于（06/07/08 统一）；品牌 logo 回 06 首页。
 * 成员公开主页与学习路线归 08 知识库原型：#/u/<member>、#/u/<member>/route/<routeId>。
 * 列表→详情→返回保留搜索/筛选/上次查看/滚动位置；深链可分享；浏览器后退可用。
 * 演示身份只持久化身份键（localStorage，默认匿名），与 06/08 一致，不存真实资料或会话。
 * 动效仅克制的视图/列表淡入；reduced-motion 下直接可见、功能不变。
 */
(function () {
  "use strict";

  var NAV = window.NAV_DATA;
  var MEMBER = window.MEMBER_DEMO_DATA;
  var COMMENTS = window.COMMENT_DEMO_DATA || { threads: {} };
  if (!NAV || !MEMBER) {
    document.getElementById("feed").innerHTML =
      '<li class="empty-block"><h2>没有读到数据</h2><p>请确认 links-data.js 与 member-data.js 先于本脚本加载。</p></li>';
    return;
  }

  /* ── 社区只保留成员项目类型：板卡 / 驱动；静态资料分类全部移入知识库 ── */
  var CATS = [
    { id: "hardware", name: "板卡", icon: "chip", member: "board" },
    { id: "software", name: "驱动", icon: "code", member: "driver" },
    { id: "devlog", name: "开发记录", icon: "book", member: "devlog" },
    { id: "discussion", name: "讨论", icon: "archive", member: "discussion" }
  ];
  var TYPE_LABEL = { board: "板卡", driver: "驱动", devlog: "开发记录", discussion: "讨论" };
  var TYPE_NAME = { board: "板卡 / 硬件项目", driver: "驱动 / 固件 / 程序", devlog: "开发记录", discussion: "讨论" };

  var IDENTITIES = {
    anon: { key: "anon", label: "匿名访客", nickname: "", initial: "", role: "anon" },
    c: { key: "c", label: "获批成员 · 联调测试C", nickname: "联调测试C", initial: "C", role: "approved", author: "c" },
    a: { key: "a", label: "获批成员 · 联调测试A", nickname: "联调测试A", initial: "A", role: "approved", author: "a" },
    admin: { key: "admin", label: "管理员 · 演示", nickname: "演示管理员", initial: "管", role: "admin" }
  };

  /* 演示身份：只持久化身份键（与 06/08 同一 key），默认匿名；不存任何真实个人资料或会话。 */
  var IDENTITY_KEY = "dc-nav-demo-identity-v1";
  var KNOWLEDGE = "../08-knowledge-profiles/index.html";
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
  function profileUrl(member) { return KNOWLEDGE + "#/u/" + encodeURIComponent(member); }
  function resourceUrl(id) { return KNOWLEDGE + "#/k/" + encodeURIComponent(id); }

  /* 社区已移除静态资料/路线详情：旧深链统一给出迁移说明 + 08 规范出口 */
  function movedItemInfo(id) {
    var posts = MEMBER.posts || [];
    for (var i = 0; i < posts.length; i++) {
      var p = posts[i];
      if (p.id !== id || p.status !== "published") continue;
      if (p.type === "route") {
        return {
          kind: "route", title: p.title,
          href: KNOWLEDGE + "#/u/" + encodeURIComponent(p.author) + "/route/" + encodeURIComponent(p.id),
          heading: "学习路线在知识库查看", button: "在知识库查看这条路线"
        };
      }
      if (p.type === "site") {
        return {
          kind: "resource", title: p.title, href: resourceUrl(p.id),
          heading: "站点分享在知识库查看", button: "在知识库查看这个站点"
        };
      }
    }
    var cats = NAV.categories || [];
    for (var c = 0; c < cats.length; c++) {
      var items = cats[c].items || [];
      for (var j = 0; j < items.length; j++) {
        var it = items[j];
        if (!it || !it.title) continue;
        if (String(it.id) === id) {
          return { kind: "resource", title: it.title, href: resourceUrl(it.id),
            heading: "资料在知识库查看", button: "在知识库查看这份资料" };
        }
        var packs = it.pack || [];
        for (var k = 0; k < packs.length; k++) {
          if (packs[k] && packs[k].id === id) {
            return { kind: "resource", title: it.title, href: resourceUrl(id),
              heading: "资料在知识库查看", button: "在知识库查看这份资料" };
          }
        }
      }
    }
    return null;
  }

  /* ── 数据整理：社区只收成员项目/作品，静态资料不重复 ── */
  function catByMember(type) { for (var i = 0; i < CATS.length; i++) if (CATS[i].member === type) return CATS[i]; return null; }
  function findCat(id) { for (var i = 0; i < CATS.length; i++) if (CATS[i].id === id) return CATS[i]; return null; }

  var entries = [];
  (MEMBER.posts || []).forEach(function (p) {
    if (p.status !== "published") return;
    if (["board", "driver", "devlog", "discussion"].indexOf(p.type) === -1) return;
    var uc = catByMember(p.type);
    entries.push({ kind: "member", id: p.id, cat: uc ? uc.id : "", post: p,
      author: MEMBER.authors[p.author] || { nickname: "成员", initial: "成" },
      authorKey: p.author, featured: !!p.is_featured, sortDate: p.demo_published_at || "" });
  });
  entries.forEach(function (e, i) { e.idx = i; });
  function findEntry(id) { for (var i = 0; i < entries.length; i++) if (entries[i].id === id) return entries[i]; return null; }
  function entryTitle(e) { return e.post.title; }
  function entrySummary(e) { return String(e.post.summary || "").replace(/^演示摘要：/, ""); }
  function entryTags(e) { return ((e.post.details || {}).tags || []); }
  function catName(e) { var c = findCat(e.cat); return c ? c.name : ""; }
  function typeLabel(e) { return TYPE_LABEL[e.post.type] || "作品"; }
  function haystack(e) {
    var bits = [entryTitle(e), entrySummary(e), entryTags(e).join(" "), catName(e), typeLabel(e),
      e.author.nickname || "", TYPE_NAME[e.post.type] || ""];
    return bits.join(" ").toLowerCase();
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
    download: '<path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
    ext: '<path d="M7 17 17 7M9 7h8v8"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1L3.2 9.4l6.1-.8z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M12 11v5"/>',
    user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/>',
    shield: '<path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/>',
    home: '<path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    "eye-off": '<path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A9.5 9.5 0 0 1 12 5c5 0 9 4.5 9 7a12 12 0 0 1-2.2 3.2M6.2 6.2C4 7.6 3 9.6 3 12c0 2.5 4 7 9 7a9.7 9.7 0 0 0 3.8-.8"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    copy: '<rect width="13" height="13" x="9" y="9" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    edit: '<path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>',
    undo: '<path d="M3 7v6h6"/><path d="M3 13a9 9 0 1 0 3-7.7L3 7"/>',
    lock: '<rect width="16" height="11" x="4" y="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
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
  function srcBadge() {
    return el("span", "src-badge is-member", "成员分享");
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
  /* 成员演示链接/下载：button，不跳转、不伪造成功 */
  function demoLinkBtn(label, url, block) {
    var b = el("button", block ? "btn btn-ghost btn-block" : "btn-quiet");
    b.type = "button";
    b.appendChild(document.createTextNode(label));
    b.appendChild(icon("ext", 13));
    b.addEventListener("click", function () {
      showToast("原型演示：成员外链未接后端，不实际跳转（" + url + "）。");
    });
    return b;
  }

  /* ── 状态与路由 ── */
  var state = { identity: readIdentity() };
  var currentView = null;
  var currentDetailId = null;
  var currentMeTab = "profile";
  var lastExploreHash = null;
  var exploreSnaps = {};          /* explore hash -> { y: 滚动位置, last: 上次查看 id } */
  var lastViewedId = null;
  var pendingFocusSearch = false;
  var mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");

  function buildExploreHash(p) {
    var sp = new URLSearchParams();
    if (p.cat) sp.set("cat", p.cat);
    if (p.viewMode === "latest") sp.set("view", "latest");
    if (p.q) sp.set("q", p.q);
    var qs = sp.toString();
    return "#/explore" + (qs ? "?" + qs : "");
  }
  function parseHash(h) {
    h = h || "#/explore";
    if (h.indexOf("#/i/") === 0) {
      var id = "";
      try { id = decodeURIComponent(h.slice(4)); } catch (e) { id = h.slice(4); }
      return { view: "detail", id: id };
    }
    if (h.indexOf("#/me") === 0) {
      var msp = new URLSearchParams(h.split("?")[1] || "");
      var tab = msp.get("tab") || "profile";
      if (["profile", "content", "status", "admin"].indexOf(tab) === -1) tab = "profile";
      return { view: "me", tab: tab };
    }
    var sp = new URLSearchParams(h.split("?")[1] || "");
    var cat = sp.get("cat") || "";
    if (!findCat(cat)) cat = "";
    return {
      view: "explore", cat: cat,
      viewMode: sp.get("view") === "latest" ? "latest" : "recommended",
      q: sp.get("q") || "",
      compose: sp.get("compose") === "1"
    };
  }

  var SEED_KEY = "dc-nav-discover-seed-v1";
  var discoverSeed = 1;
  try {
    var savedSeed = parseInt(sessionStorage.getItem(SEED_KEY), 10);
    if (savedSeed > 0) discoverSeed = savedSeed;
  } catch (e) { /* file:// 或隐私模式无 storage：安全退回 1 */ }
  function seedScore(id, seed) {
    var h = 2166136261;
    var s = String(seed) + ":" + id;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function shuffleForSeed(list, seed) {
    return list.slice().sort(function (a, b) {
      return seedScore(a.id, seed) - seedScore(b.id, seed) || a.idx - b.idx;
    });
  }
  function orderedEntries(p) {
    if (p.viewMode === "latest") {
      return entries.slice().sort(function (a, b) {
        return (a.sortDate < b.sortDate ? 1 : a.sortDate > b.sortDate ? -1 : 0) || a.idx - b.idx;
      });
    }
    var featured = entries.filter(function (e) { return e.featured; });
    var rest = entries.filter(function (e) { return !e.featured; });
    featured = shuffleForSeed(featured, discoverSeed);
    rest = shuffleForSeed(rest, discoverSeed + 97);
    var out = [];
    var n = Math.max(featured.length, rest.length);
    for (var i = 0; i < n; i++) {
      if (featured[i]) out.push(featured[i]);
      if (rest[i]) out.push(rest[i]);
    }
    return out;
  }

  function filteredEntries(p) {
    var list = orderedEntries(p).filter(function (e) {
      return !p.cat || e.cat === p.cat;
    });
    var tokens = tokenize(p.q);
    if (tokens.length) {
      list = list.filter(function (e) {
        var hay = haystack(e);
        return tokens.every(function (t) { return hay.indexOf(t) !== -1; });
      });
      list.sort(function (a, b) {
        function score(e) {
          var t = norm(entryTitle(e)), s = 0;
          tokens.forEach(function (tk) { if (t.indexOf(tk) !== -1) s += 2; });
          return s;
        }
        return score(b) - score(a) || (a.sortDate < b.sortDate ? 1 : a.sortDate > b.sortDate ? -1 : 0) || a.idx - b.idx;
      });
    }
    return list;
  }

  /* ══════════ 探索页渲染 ══════════ */
  var feedEl = $("feed"), feedEmpty = $("feed-empty"), searchInput = $("search-input");

  function chip(label, n, active, onClick, ariaLabel) {
    var b = el("button", "chip" + (active ? " is-active" : ""));
    b.type = "button";
    b.setAttribute("aria-pressed", active ? "true" : "false");
    if (ariaLabel) b.setAttribute("aria-label", ariaLabel);
    b.appendChild(document.createTextNode(label));
    if (n != null) b.appendChild(el("span", "chip-n", String(n)));
    b.addEventListener("click", onClick);
    return b;
  }

  function renderExplore(p, opts) {
    opts = opts || {};
    if (searchInput.value !== p.q) searchInput.value = p.q;
    $("search-clear").hidden = !p.q;
    $("search-kbd").hidden = !!p.q;

    /* 分类 chips（社区只保留成员项目类型） */
    var catBox = $("cat-filters");
    catBox.innerHTML = "";
    catBox.appendChild(chip("全部分类", entries.length, !p.cat, function () { setExploreParam("cat", ""); }));
    CATS.forEach(function (c) {
      var n = entries.filter(function (e) { return e.cat === c.id; }).length;
      catBox.appendChild(chip(c.name, n, p.cat === c.id, function () { setExploreParam("cat", p.cat === c.id ? "" : c.id); }));
    });

    /* 推荐 / 最新 */
    $("view-recommended").setAttribute("aria-pressed", p.viewMode === "recommended" ? "true" : "false");
    $("view-latest").setAttribute("aria-pressed", p.viewMode === "latest" ? "true" : "false");

    /* 内容流 */
    var list = filteredEntries(p);
    var tokens = tokenize(p.q);
    feedEl.innerHTML = "";
    list.forEach(function (e, i) { feedEl.appendChild(feedItem(e, i, tokens, opts.typing)); });
    feedEmpty.hidden = list.length > 0;
    feedEl.hidden = list.length === 0;
    if (!list.length) renderEmpty(p);

    /* 状态行 */
    var status;
    if (p.q) {
      status = list.length
        ? "找到 " + list.length + " 条与「" + p.q + "」匹配的成员作品 · 演示"
        : "没有与「" + p.q + "」匹配的成员作品";
    } else {
      status = (p.viewMode === "recommended" && !p.cat ? "推荐 · " : "共 ") + list.length +
        " 条成员作品与开发记录 · 界面演示";
    }
    $("search-status").textContent = status;

    /* 上次查看标记（返回时保留选中语义） */
    if (lastViewedId) {
      var viewed = feedEl.querySelector('[data-item="' + CSS.escape(lastViewedId) + '"]');
      if (viewed) {
        viewed.classList.add("is-viewed");
        var vmeta = viewed.querySelector(".feed-meta");
        if (vmeta && !vmeta.querySelector(".viewed-mark")) {
          vmeta.appendChild(el("span", "viewed-mark", "· 上次查看"));
        }
        var vlink = viewed.querySelector(".feed-link");
        if (vlink) vlink.setAttribute("aria-current", "true");
      }
    }
  }

  function cardCover(e) {
    var cover = e.post.cover || { kind: "text", kicker: typeLabel(e), label: entryTitle(e), note: "演示内容" };
    var box = el("div", "card-cover is-" + cover.kind);
    if (cover.kind === "image") {
      var img = document.createElement("img");
      img.src = cover.src;
      img.alt = cover.label || (entryTitle(e) + "演示封面");
      img.loading = "eager";
      box.appendChild(img);
    } else if (cover.kind === "code") {
      var pre = el("pre", "cover-code");
      var code = el("code");
      code.textContent = (cover.lines || []).join("\n");
      pre.appendChild(code);
      box.appendChild(pre);
      box.appendChild(el("span", "cover-lang", cover.lang || "CODE"));
    } else {
      box.appendChild(el("span", "cover-kicker", cover.kicker || typeLabel(e)));
      box.appendChild(el("span", "cover-title", cover.label || entryTitle(e)));
      if (cover.note) box.appendChild(el("span", "cover-note", cover.note));
    }
    return box;
  }

  function feedItem(e, i, tokens, typing) {
    var li = el("li", "feed-item");
    li.dataset.item = e.id;
    li.style.setProperty("--i", String(Math.min(i, 8)));
    if (typing || mqReduce.matches) li.style.animation = "none";
    var a = el("a", "feed-link");
    a.href = "#/i/" + encodeURIComponent(e.id);
    a.setAttribute("aria-label", entryTitle(e) + "（成员分享），查看详情");
    a.appendChild(cardCover(e));

    var body = el("div", "card-body");
    var meta = el("span", "feed-meta");
    meta.appendChild(srcBadge());
    meta.appendChild(el("span", "type-chip", typeLabel(e)));
    a.appendChild(meta);

    var title = el("span", "feed-title");
    appendHi(title, entryTitle(e), tokens);
    var summary = el("span", "feed-summary");
    appendHi(summary, entrySummary(e), tokens);
    body.appendChild(title);
    body.appendChild(summary);
    a.appendChild(body);

    var foot = el("div", "feed-foot");
    var ac = el("a", "author-chip");
    ac.href = profileUrl(e.authorKey);
    ac.setAttribute("aria-label", "查看 " + e.author.nickname + " 的公开主页（08 知识库原型）");
    ac.appendChild(el("span", "mini-avatar", e.author.initial || e.author.nickname.charAt(0)));
    ac.appendChild(document.createTextNode(e.author.nickname));
    foot.appendChild(ac);
    if (e.post.demo_published_at) {
      foot.appendChild(el("span", "card-time", "演示 · " + e.post.demo_published_at));
    }
    var thread = (COMMENTS.threads || {})[e.id];
    if (thread && thread.length) foot.appendChild(el("span", "", thread.length + " 条评论"));
    li.appendChild(a);
    li.appendChild(foot);
    return li;
  }

  function renderEmpty(p) {
    feedEmpty.innerHTML = "";
    var h2, pTxt, btnLabel, act;
    if (p.q) {
      feedEmpty.appendChild(icon("search", 30));
      h2 = "没有找到匹配的作品";
      pTxt = "没有与「" + p.q + "」匹配的成员作品，换个词试试，或清除搜索浏览全部。";
      btnLabel = "清除搜索";
      act = function () { setExploreParam("q", ""); focusEl(searchInput); };
    } else {
      feedEmpty.appendChild(icon("inbox", 30));
      h2 = "该筛选下暂时没有作品";
      pTxt = "换个分类试试，或查看全部作品。";
      btnLabel = "查看全部作品";
      act = function () {
        var r = parseHash(location.hash);
        r.cat = ""; r.viewMode = "recommended";
        var h = buildExploreHash(r);
        history.replaceState(null, "", h);
        lastExploreHash = h;
        renderExplore(r, {});
      };
    }
    feedEmpty.appendChild(el("h2", "", h2));
    feedEmpty.appendChild(el("p", "", pTxt));
    var b = el("button", "btn btn-ghost btn-sm", btnLabel);
    b.type = "button";
    b.addEventListener("click", act);
    feedEmpty.appendChild(b);
  }

  function setExploreParam(key, val) {
    var r = parseHash(location.hash);
    if (key === "view") r.viewMode = val === "latest" ? "latest" : "recommended";
    else r[key] = val;
    var h = buildExploreHash(r);
    history.replaceState(null, "", h);
    lastExploreHash = h;
    renderExplore(r, { typing: key === "q" });
    updateTopnav(r);
  }

  /* ══════════ 独立详情渲染 ══════════ */
  function renderDetail(id) {
    var view = $("view-detail");
    view.innerHTML = "";
    var c = el("div", "container");
    var e = findEntry(id);
    var backHref = lastExploreHash || "#/explore";

    var top = el("div", "detail-top");
    var back = el("a", "back-link");
    back.id = "back-link";
    back.href = backHref;
    back.appendChild(icon("arrow-left", 15));
    back.appendChild(document.createTextNode("返回社区探索"));
    top.appendChild(back);
    top.appendChild(el("span", "detail-crumb", e ? "社区探索 / " + catName(e) : "社区探索"));
    c.appendChild(top);

    if (!e) {
      var moved = movedItemInfo(id);
      var nf = el("div", "empty-block");
      nf.appendChild(icon(moved ? (moved.kind === "route" ? "book" : "inbox") : "inbox", 30));
      nf.appendChild(el("h2", "", moved ? moved.heading : "没有找到这条内容"));
      nf.appendChild(el("p", "", moved
        ? "社区只做交流与成员项目，资料沉淀在知识库；「" + moved.title + "」的规范页面在知识库。"
        : "链接可能已失效，或该条目不在本原型的数据快照中。"));
      if (moved) {
        var go = el("a", "btn btn-primary btn-sm", moved.button);
        go.id = "moved-resource-link";
        go.href = moved.href;
        nf.appendChild(go);
      }
      var nb = el("a", "btn btn-ghost btn-sm", "返回社区探索");
      nb.href = backHref;
      nf.appendChild(nb);
      c.appendChild(nf);
      view.appendChild(c);
      return;
    }

    var cols = el("div", "detail-cols");
    var article = el("article", "detail-article");
    var rail = el("aside", "detail-rail");
    rail.setAttribute("aria-label", "下载与操作");

    /* 头部（社区只收成员项目/作品） */
    var head = el("header");
    var kicker = el("p", "dc-kicker");
    kicker.textContent = "MEMBER / " + String(e.post.type).toUpperCase() + " · " + catName(e);
    head.appendChild(kicker);
    var flags = el("div", "dc-flags");
    flags.appendChild(srcBadge());
    flags.appendChild(el("span", "demo-tag", "界面演示数据"));
    flags.appendChild(el("span", "flag-note", "非真实发布 · 未接后端"));
    head.appendChild(flags);
    var h1 = el("h1", "", entryTitle(e));
    h1.id = "detail-title";
    h1.tabIndex = -1;
    head.appendChild(h1);
    if (entrySummary(e)) head.appendChild(el("p", "dc-summary", entrySummary(e)));
    var tags = entryTags(e);
    if (tags.length) {
      var ul = el("ul", "dc-tags");
      tags.forEach(function (t) { ul.appendChild(el("li", "", t)); });
      head.appendChild(ul);
    }
    article.appendChild(head);

    renderMemberBody(article, e);

    article.appendChild(commentsSection(e));
    cols.appendChild(article);
    cols.appendChild(rail);
    renderRail(rail, e);
    c.appendChild(cols);

    var bottom = el("div", "detail-bottom");
    var back2 = el("a", "back-link");
    back2.href = backHref;
    back2.appendChild(icon("arrow-left", 15));
    back2.appendChild(document.createTextNode("返回社区探索"));
    bottom.appendChild(back2);
    c.appendChild(bottom);
    view.appendChild(c);
  }

  function section(title) {
    var s = el("section", "dc-section");
    s.appendChild(el("h3", "", title));
    return s;
  }

  function renderMemberBody(article, e) {
    var p = e.post, d = p.details || {}, author = e.author;

    /* 作者行 */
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
    home.id = "author-home";
    home.href = profileUrl(e.authorKey);
    home.setAttribute("aria-label", "查看 " + author.nickname + " 的公开主页（08 知识库原型）");
    home.appendChild(icon("home", 14));
    home.appendChild(document.createTextNode("查看主页"));
    ar.appendChild(home);
    article.appendChild(ar);

    /* 元信息 */
    var ms = section("作品信息");
    var meta = el("div", "dc-meta");
    meta.appendChild(metaRow("类型", TYPE_NAME[p.type] || p.type));
    meta.appendChild(metaRow("版本", p.demo_version || "—", true));
    meta.appendChild(metaRow("测试状态", p.demo_test_status || "—", true));
    meta.appendChild(metaRow("发布", "演示数据"));
    ms.appendChild(meta);
    article.appendChild(ms);

    /* 类型字段（契约 §7.7 白名单口径，沿用 05） */
    if (p.type === "board") {
      var s1 = section("功能描述");
      s1.appendChild(el("p", "plain-value", d.function_desc || ""));
      article.appendChild(s1);
      var m1s = section("板卡参数");
      var m1 = el("div", "dc-meta");
      if (d.main_chip) m1.appendChild(metaRow("主控芯片", d.main_chip));
      if (d.board_size) m1.appendChild(metaRow("板卡尺寸", d.board_size));
      m1s.appendChild(m1);
      article.appendChild(m1s);
      if (d.design_notes) {
        var s2 = section("设计说明");
        s2.appendChild(el("p", "plain-value", d.design_notes));
        article.appendChild(s2);
      }
    } else if (p.type === "devlog" || p.type === "discussion") {
      var gs = section(p.type === "discussion" ? "讨论内容" : "开发记录");
      gs.appendChild(el("p", "plain-value", d.body || ""));
      article.appendChild(gs);
    } else if (p.type === "driver") {
      var m2s = section("驱动信息");
      var m2 = el("div", "dc-meta");
      if (d.platform) m2.appendChild(metaRow("平台", d.platform));
      if (d.language) m2.appendChild(metaRow("语言", d.language));
      m2s.appendChild(m2);
      article.appendChild(m2s);
      if (d.features && d.features.length) {
        var s4 = section("特性");
        var fl = el("ul", "feature-list");
        d.features.forEach(function (f) { fl.appendChild(el("li", "", f)); });
        s4.appendChild(fl);
        article.appendChild(s4);
      }
      if (d.build_note) {
        var s5 = section("构建说明");
        s5.appendChild(el("p", "plain-value", d.build_note));
        article.appendChild(s5);
      }
    }

    /* 简洁风险提示（不吓人、不假装官方验证） */
    var risk = el("div", "risk-note");
    risk.appendChild(icon("info", 16));
    var rt = el("div");
    rt.appendChild(el("b", "", "成员内容由作者自行发布，无发布前审核。"));
    rt.appendChild(document.createTextNode("请自行判断适用性与文件安全后再下载；管理员可事后隐藏违规内容。被精选也不代表官方验证。"));
    risk.appendChild(rt);
    article.appendChild(risk);
  }

  function renderRail(rail, e) {
    var card = el("div", "rail-card");
    var p = e.post, d = p.details || {};
    card.appendChild(el("p", "rail-kicker", "操作 / 演示"));
    var dl = el("button", "btn btn-primary btn-block");
    dl.type = "button";
    dl.id = "rail-primary";
    dl.appendChild(icon("download", 14));
    dl.appendChild(document.createTextNode("下载附件（演示）"));
    dl.addEventListener("click", function () {
      showToast("原型演示：成员附件下载未接后端，正式实现为私有 OSS 签名下载。");
    });
    card.appendChild(dl);
    var linkUrl = d.repo_url || (d.resource_urls && d.resource_urls[0]) || "";
    if (linkUrl) card.appendChild(demoLinkBtn("打开仓库（演示）", linkUrl, true));
    card.appendChild(el("p", "rail-note", "成员附件与外链未接后端，点击仅演示说明，不实际下载或跳转。"));
    var mm = el("div", "rail-meta");
    mm.appendChild(metaRow("类型", TYPE_NAME[p.type] || p.type));
    mm.appendChild(metaRow("版本", p.demo_version || "—", true));
    mm.appendChild(metaRow("测试", p.demo_test_status || "—", true));
    mm.appendChild(metaRow("发布", "演示数据"));
    card.appendChild(mm);

    /* 管理员事后管理（仅演示身份为管理员时显示） */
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
      feat.appendChild(document.createTextNode(p.is_featured ? "取消精选（演示）" : "设为精选（演示）"));
      feat.addEventListener("click", function () {
        showToast("演示：精选是事后推荐标记，不是审核；正式实现仅 published 内容可精选。");
      });
      aa.appendChild(feat);
      adminRow.appendChild(aa);
      adminRow.appendChild(el("p", "admin-hint", "不做发布前审核；隐藏/精选均为事后操作，原因与动作写入 admin_actions 审计。"));
      card.appendChild(adminRow);
    }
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
    rail.appendChild(card);
  }

  /* ── 评论区（正文之后；演示数据，不伪造发布成功） ── */
  function commentsSection(e) {
    var sec = el("section", "comments");
    sec.id = "comments";
    var thread = (COMMENTS.threads || {})[e.id] || [];
    var head = el("div", "comments-head");
    head.appendChild(icon("message", 17));
    head.appendChild(el("h3", "", "评论"));
    head.appendChild(el("span", "comments-count", thread.length ? thread.length + " 条 · 演示" : "演示"));
    sec.appendChild(head);

    if (thread.length) {
      thread.forEach(function (cm) {
        var author = MEMBER.authors[cm.author] || { nickname: "成员", initial: "成" };
        var row = el("div", "comment");
        row.appendChild(el("span", "avatar", author.initial || author.nickname.charAt(0)));
        var main = el("div", "comment-main");
        var name = el("div", "comment-name");
        name.appendChild(document.createTextNode(author.nickname));
        name.appendChild(el("span", "comment-demo", "演示"));
        main.appendChild(name);
        main.appendChild(el("p", "comment-body", cm.body));
        row.appendChild(main);
        sec.appendChild(row);
      });
    } else {
      sec.appendChild(el("p", "comments-empty", "还没有评论。评论功能为界面演示，未连接后端。"));
    }

    if (state.identity === "anon") {
      var login = el("div", "composer-login");
      login.appendChild(document.createTextNode("登录后参与评论（演示）。"));
      var lb = el("button", "btn-quiet", "登录 / 注册");
      lb.type = "button";
      lb.addEventListener("click", function () { openDialog("login"); });
      login.appendChild(lb);
      sec.appendChild(login);
    } else {
      var composer = el("div", "composer");
      var label = el("label", "", "写下你的评论（演示，不会真实发布）");
      label.htmlFor = "comment-input";
      composer.appendChild(label);
      var ta = el("textarea");
      ta.id = "comment-input";
      ta.placeholder = "友善交流，自行判断内容安全性…";
      composer.appendChild(ta);
      var foot = el("div", "composer-foot");
      foot.appendChild(el("span", "composer-hint", "评论未接后端，点击仅演示说明，不会真实发布。"));
      var submit = el("button", "btn btn-primary btn-sm", "发表评论（演示）");
      submit.type = "button";
      submit.id = "comment-submit";
      submit.addEventListener("click", function () {
        showToast("原型演示：评论未接后端，不会真实发布。");
      });
      foot.appendChild(submit);
      composer.appendChild(foot);
      sec.appendChild(composer);
    }
    return sec;
  }

  /* ══════════ 个人工作台渲染 ══════════ */
  var ME_TABS = [
    { key: "profile", label: "我的主页" },
    { key: "content", label: "我的内容 · 草稿" },
    { key: "status", label: "账号状态" },
    { key: "admin", label: "管理台" }
  ];

  function renderMe(tab) {
    currentMeTab = tab;
    var view = $("view-me");
    view.innerHTML = "";
    var c = el("div", "container");
    var head = el("header", "me-head");
    head.appendChild(el("p", "eyebrow", "个人中心 · 原型演示"));
    var h1 = el("h1", "", "个人工作台");
    h1.id = "me-title";
    h1.tabIndex = -1;
    head.appendChild(h1);
    var id = IDENTITIES[state.identity];
    head.appendChild(el("p", "me-sub", "当前演示身份：" + id.label + "（未连接后端；可在右上角头像菜单底部切换）"));
    c.appendChild(head);

    if (state.identity === "anon") {
      var gate = el("div", "me-gate");
      gate.appendChild(icon("lock", 30));
      gate.appendChild(el("h2", "", "登录后进入个人工作台"));
      gate.appendChild(el("p", "", "正式实现中，获批成员可在这里管理主页、内容草稿与账号状态。本原型未连接账号系统；也可在头像菜单底部切换演示身份体验。"));
      var lb = el("button", "btn btn-primary btn-sm", "登录 / 注册（原型说明）");
      lb.type = "button";
      lb.addEventListener("click", function () { openDialog("login"); });
      gate.appendChild(lb);
      c.appendChild(gate);
      view.appendChild(c);
      return;
    }

    var tabs = ME_TABS.filter(function (t) { return t.key !== "admin" || state.identity === "admin"; });
    var tablist = el("div", "me-tabs");
    tablist.setAttribute("role", "tablist");
    tablist.setAttribute("aria-label", "工作台视图");
    var activeKey = tab;
    if (tab === "admin" && state.identity !== "admin") activeKey = null; /* 深链到管理台但非管理员：显示门槛说明 */
    tabs.forEach(function (t) {
      var b = el("button", "me-tab", t.label);
      b.type = "button";
      b.setAttribute("role", "tab");
      b.id = "me-tab-" + t.key;
      b.dataset.tab = t.key;
      b.setAttribute("aria-selected", activeKey === t.key ? "true" : "false");
      b.tabIndex = (activeKey === t.key || (!activeKey && t === tabs[0])) ? 0 : -1;
      b.addEventListener("click", function () { gotoMeTab(t.key); });
      tablist.appendChild(b);
    });
    tablist.addEventListener("keydown", function (ev) {
      if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
      ev.preventDefault();
      var btns = Array.prototype.slice.call(tablist.querySelectorAll(".me-tab"));
      var i = btns.indexOf(document.activeElement);
      if (i === -1) i = 0;
      var next = ev.key === "ArrowRight" ? (i + 1) % btns.length : (i - 1 + btns.length) % btns.length;
      var nextKey = btns[next].dataset.tab;
      gotoMeTab(nextKey);
      /* renderMe 重建了 tablist，须从 document 取新节点聚焦 */
      focusEl(document.querySelector('.me-tabs [data-tab="' + nextKey + '"]'));
    });
    c.appendChild(tablist);

    var panel = el("div", "me-panel");
    panel.id = "me-panel";
    panel.setAttribute("role", "tabpanel");
    if (activeKey) panel.setAttribute("aria-labelledby", "me-tab-" + activeKey);
    renderMePanel(panel, tab);
    c.appendChild(panel);
    view.appendChild(c);
  }

  function gotoMeTab(key) {
    history.replaceState(null, "", "#/me?tab=" + key);
    renderMe(key);
    var btn = $("me-tab-" + key);
    if (btn) focusEl(btn);
  }

  function renderMePanel(panel, tab) {
    var id = IDENTITIES[state.identity];
    if (tab === "admin" && state.identity !== "admin") {
      var gate = el("div", "me-gate");
      gate.appendChild(icon("lock", 30));
      gate.appendChild(el("h2", "", "管理台仅管理员可见"));
      gate.appendChild(el("p", "", "正式实现中管理员身份只来自服务端 app_metadata，前端无提权入口。本原型可在头像菜单底部切换演示身份体验。"));
      var sw = el("button", "btn btn-primary btn-sm", "切换到管理员（演示）");
      sw.type = "button";
      sw.id = "gate-switch-admin";
      sw.addEventListener("click", function () {
        setIdentity("admin");
        gotoMeTab("admin");
      });
      gate.appendChild(sw);
      var back = el("button", "btn btn-ghost btn-sm", "返回我的主页");
      back.type = "button";
      back.addEventListener("click", function () { gotoMeTab("profile"); });
      gate.appendChild(back);
      panel.appendChild(gate);
      return;
    }

    if (tab === "profile") {
      var author = id.author ? MEMBER.authors[id.author] : null;
      var card = el("div", "profile-card");
      card.appendChild(el("span", "avatar", author ? author.initial : id.initial));
      var main = el("div");
      var name = el("div", "profile-name");
      name.appendChild(document.createTextNode(author ? author.nickname : id.nickname));
      name.appendChild(el("span", "approved-chip", state.identity === "admin" ? "管理员" : "已获批"));
      main.appendChild(name);
      main.appendChild(el("div", "profile-sub", (author ? author.direction : "账号管理（演示）") + " · 演示账号"));
      main.appendChild(el("p", "profile-bio", author ? author.bio : "管理员账号（演示）。公开主页同样只显示昵称与简介，绝不显示真名、学号、邮箱。"));
      card.appendChild(main);
      panel.appendChild(card);
      panel.appendChild(el("p", "me-note", "公开主页只显示昵称、方向、简介与公开作品；绝不显示真名、学号、邮箱。本页为界面演示数据。"));
      panel.appendChild(el("p", "route-line", "community/ → #/u/<user_id>"));
      if (author) {
        var pubLink = el("a", "btn btn-ghost btn-sm", "查看公开主页（08 知识库）");
        pubLink.id = "me-public-profile";
        pubLink.href = profileUrl(id.author);
        panel.appendChild(pubLink);
      }
      if (author) {
        var works = entries.filter(function (e) { return e.kind === "member" && e.authorKey === id.author; });
        var sec = el("section", "me-section");
        sec.appendChild(el("h3", "", "公开作品（演示）"));
        works.forEach(function (e) { sec.appendChild(contentRow(e, false)); });
        panel.appendChild(sec);
      }
    } else if (tab === "content") {
      if (state.identity === "admin") {
        var note = el("div", "me-gate");
        note.appendChild(icon("info", 30));
        note.appendChild(el("h2", "", "管理员账号不直接发布成员内容（演示）"));
        note.appendChild(el("p", "", "内容的事后隐藏 / 恢复 / 精选在管理台操作；发布与草稿属于获批成员。"));
        var go = el("button", "btn btn-primary btn-sm", "前往管理台");
        go.type = "button";
        go.addEventListener("click", function () { gotoMeTab("admin"); });
        note.appendChild(go);
        panel.appendChild(note);
        return;
      }
      var toolbar = el("div", "me-toolbar");
      toolbar.appendChild(el("h2", "", "我的内容 · 草稿"));
      var pub = el("button", "btn btn-primary btn-sm", "发布新内容（演示）");
      pub.type = "button";
      pub.id = "publish-btn";
      pub.appendChild(icon("plus", 14));
      pub.addEventListener("click", function () { openDialog("publish"); });
      toolbar.appendChild(pub);
      panel.appendChild(toolbar);

      var mine = entries.filter(function (e) { return e.kind === "member" && e.authorKey === id.author; });
      var s1 = el("section", "me-section");
      var h31 = el("h3", "", "已发布");
      h31.appendChild(el("span", "sec-n", mine.length + " 条 · 演示"));
      s1.appendChild(h31);
      mine.forEach(function (e) { s1.appendChild(contentRow(e, true)); });
      panel.appendChild(s1);

      var s2 = el("section", "me-section");
      var h32 = el("h3", "", "草稿");
      h32.appendChild(el("span", "sec-n", "0 条"));
      s2.appendChild(h32);
      s2.appendChild(el("p", "me-empty", "暂无草稿。正式实现中草稿仅本人可见，可反复编辑；发布即公开，无发布前审核。"));
      var nd = el("button", "btn-quiet", "新建草稿（演示）");
      nd.type = "button";
      nd.appendChild(icon("plus", 13));
      nd.addEventListener("click", function () { openDialog("publish"); });
      s2.appendChild(nd);
      panel.appendChild(s2);

      var s3 = el("section", "me-section");
      var h33 = el("h3", "", "被隐藏");
      h33.appendChild(el("span", "sec-n", "0 条"));
      s3.appendChild(h33);
      s3.appendChild(el("p", "me-empty", "暂无被隐藏内容。管理员事后隐藏时，这里会显示状态说明与原因。"));
      panel.appendChild(s3);
      panel.appendChild(el("p", "me-note", "版本 / 测试状态为原型展示字段，后端白名单当前不接受；正式实现须先变更契约。本原型未连接真实发布接口。"));
      panel.appendChild(el("p", "route-line", "community/ → #/me · #/me/new/<type>"));
    } else if (tab === "status") {
      var card2 = el("div", "status-card");
      var chip2 = el("span", "status-chip", state.identity === "admin" ? "approved · 管理员" : "approved · 已获批");
      card2.appendChild(chip2);
      card2.appendChild(el("span", "", state.identity === "admin"
        ? "管理员身份只来自服务端 app_metadata.role，每次调用实时校验本人 approved（演示说明）。"
        : "可创作、发布、评论、编辑公开资料（演示说明）。"));
      panel.appendChild(card2);
      var sec2 = el("section", "me-section");
      sec2.appendChild(el("h3", "", "账号状态说明"));
      var ul2 = el("ul", "status-list");
      [
        ["pending 待审批", "只看自己的申请状态，可更新申请"],
        ["rejected 未通过", "可修改后重交"],
        ["approved 已获批", "可创作、发布、评论"],
        ["disabled 停用 / deleting 注销中", "只给状态说明"]
      ].forEach(function (row) {
        var li = el("li");
        li.appendChild(el("b", "", row[0]));
        li.appendChild(document.createTextNode("：" + row[1]));
        ul2.appendChild(li);
      });
      sec2.appendChild(ul2);
      panel.appendChild(sec2);
      panel.appendChild(el("p", "me-note", "注册用邮箱 + 密码，提交申请后等待管理员批准；忘记密码联系管理员人工重置（无自助找回）。本原型未连接真实 Auth。"));
      panel.appendChild(el("p", "route-line", "community/ → #/status"));
    } else if (tab === "admin") {
      panel.appendChild(el("h2", "", "管理台 · 事后管理"));
      panel.appendChild(el("p", "me-note", "管理台只做账号审批与事后管理，不做发布前内容审核。"));
      var sec3 = el("section", "me-section");
      sec3.appendChild(el("h3", "", "能力清单（正式实现口径）"));
      var ul3 = el("ul", "admin-list");
      [
        "账号审批：批准 / 拒绝（拒绝需原因）",
        "内容事后隐藏 / 恢复（需原因 1–500 字）",
        "精选 / 取消精选（仅 published；精选不是审核）",
        "成员停用 / 启用 / 注销；最后一名管理员不可停用",
        "所有动作写入 admin_actions 审计（谁 / 何时 / 对谁 / 什么 / 原因）"
      ].forEach(function (t) { ul3.appendChild(el("li", "", t)); });
      sec3.appendChild(ul3);
      panel.appendChild(sec3);
      var acts = el("div", "admin-actions");
      [["账号审批（演示）", "演示：正式实现经 admin-read 拉取待审批账号，批准/拒绝写入审计；本原型未连接。"],
       ["事后隐藏（演示）", "演示：正式实现经 admin-moderate 事后隐藏，需填写原因（1–500 字）并写入审计。"],
       ["精选（演示）", "演示：精选是事后推荐标记，不是审核；正式实现仅 published 内容可精选。"]].forEach(function (pair) {
        var b = el("button", "btn-quiet", pair[0]);
        b.type = "button";
        b.addEventListener("click", function () { showToast(pair[1]); });
        acts.appendChild(b);
      });
      panel.appendChild(acts);
      var sec4 = el("section", "me-section");
      var card4 = el("div", "status-card");
      card4.appendChild(el("span", "", "安全边界：管理员身份只来自服务端 app_metadata，前端无提权入口。本原型管理台仅为说明，未连接 admin-read / admin-moderate。"));
      sec4.appendChild(card4);
      panel.appendChild(sec4);
      panel.appendChild(el("p", "route-line", "community/ → #/admin"));
    }
  }

  function contentRow(e, withActions) {
    var row = el("div", "content-row");
    var main = el("div", "content-main");
    var a = el("a", "content-title", entryTitle(e));
    a.href = "#/i/" + encodeURIComponent(e.id);
    a.appendChild(el("span", "demo-tag", "演示"));
    main.appendChild(a);
    main.appendChild(el("div", "content-meta",
      (TYPE_LABEL[e.post.type] || "作品") + " · " + (e.post.demo_version ? e.post.demo_version + " · 演示" : "版本 —") +
      " · 测试 " + (e.post.demo_test_status || "—")));
    row.appendChild(main);
    if (withActions) {
      var acts = el("div", "content-actions");
      var edit = el("button", "btn-quiet", "编辑（演示）");
      edit.type = "button";
      edit.appendChild(icon("edit", 13));
      edit.addEventListener("click", function () {
        showToast("原型演示：编辑未接后端；正式实现可编辑已发布内容，版本与测试状态为作者自述。");
      });
      acts.appendChild(edit);
      var undo = el("button", "btn-quiet", "撤回（演示）");
      undo.type = "button";
      undo.appendChild(icon("undo", 13));
      undo.addEventListener("click", function () {
        showToast("原型演示：撤回未接后端；正式实现撤回后回草稿并取消精选。");
      });
      acts.appendChild(undo);
      row.appendChild(acts);
    }
    return row;
  }

  /* ══════════ 路由 ══════════ */
  function showView(name) {
    ["explore", "detail", "me"].forEach(function (n) {
      var v = $("view-" + n);
      v.hidden = n !== name;
      v.classList.remove("view-in");
    });
    var v = $("view-" + name);
    void v.offsetWidth;
    v.classList.add("view-in");
  }

  /* 顶栏为全局导航（首页/社区探索/关于，首页与关于链 06）：
   * 探索与详情都属于「社区探索」当前 section，保持激活；来源筛选不再上顶栏。 */
  function updateTopnav(r) {
    var navLinks = document.querySelectorAll(".topnav a");
    Array.prototype.forEach.call(navLinks, function (a) {
      var active = a.dataset.nav === "explore" && (r.view === "explore" || r.view === "detail");
      a.classList.toggle("is-active", active);
      if (active) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    $("me-link").classList.toggle("is-active", r.view === "me");
  }

  function route() {
    var r = parseHash(location.hash);
    var prev = currentView;
    if (prev === "explore" && r.view !== "explore" && lastExploreHash) {
      exploreSnaps[lastExploreHash] = { y: window.scrollY, last: lastViewedId };
    }
    closeMenu(false);
    showView(r.view);
    updateTopnav(r);

    if (r.view === "explore") {
      lastExploreHash = buildExploreHash(r);
      renderExplore(r, {});
      if (r.compose) {
        $("publish-top").focus();
        openDialog("publish");
        history.replaceState(null, "", lastExploreHash);
      }
      var snap = exploreSnaps[lastExploreHash];
      if (snap && (prev === "detail" || prev === "me")) {
        requestAnimationFrame(function () {
          window.scrollTo({ top: snap.y, behavior: "instant" });
          var card = feedEl.querySelector('[data-item="' + CSS.escape(lastViewedId || "") + '"] .feed-link');
          focusEl(card || $("explore-title"), true);
        });
      } else if (prev === "detail" || prev === "me") {
        window.scrollTo({ top: 0, behavior: "instant" });
        focusEl($("explore-title"), true);
      } else if (prev === "explore") {
        /* 顶栏/品牌导航切换筛选：回到顶部 */
        window.scrollTo({ top: 0, behavior: "instant" });
      }
      if (pendingFocusSearch) {
        pendingFocusSearch = false;
        focusEl(searchInput);
        searchInput.select();
      }
    } else if (r.view === "detail") {
      currentDetailId = r.id;
      lastViewedId = r.id;
      renderDetail(r.id);
      window.scrollTo({ top: 0, behavior: "instant" });
      focusEl($("detail-title"), true);
    } else {
      renderMe(r.tab);
      window.scrollTo({ top: 0, behavior: "instant" });
      focusEl($("me-title"), true);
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
    /* 头像：匿名用图标，登录用首字 */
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
  Array.prototype.forEach.call(menu.querySelectorAll("[data-go]"), function (item) {
    item.addEventListener("click", function () {
      closeMenu(false);
      location.hash = item.getAttribute("data-go");
    });
  });
  /* 我的主页：08 当前演示身份的成员公开主页；匿名→登录说明；管理员→演示说明（不伪造主页） */
  $("menu-profile").addEventListener("click", function () {
    var id = IDENTITIES[state.identity];
    if (!id.author) {
      openDialog(state.identity === "anon" ? "login" : "admin-profile");
      return;
    }
    closeMenu(false);
    location.href = profileUrl(id.author);
  });
  /* 个人工作台始终单独指 07 的 #/me */
  $("menu-workspace").addEventListener("click", function () {
    closeMenu(false);
    location.hash = "#/me";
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
      /* 菜单保持打开，焦点落到新激活的身份行 */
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
    if (currentView === "detail" && currentDetailId) renderDetail(currentDetailId);
    else if (currentView === "me") renderMe(currentMeTab);
  });

  function setIdentity(key) {
    if (!IDENTITIES[key]) return;
    state.identity = key;
    storeIdentity(key);
    renderMenu();
    if (currentView === "detail" && currentDetailId) {
      var y = window.scrollY;
      renderDetail(currentDetailId);
      window.scrollTo({ top: y, behavior: "instant" });
    } else if (currentView === "me") {
      renderMe(currentMeTab);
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
  function iRoute(text) { return el("p", "route-line", text); }
  function iList(ordered, items) {
    var l = el(ordered ? "ol" : "ul");
    items.forEach(function (t) { l.appendChild(el("li", "", t)); });
    return l;
  }
  function buildDialog(key, arg) {
    var id = IDENTITIES[state.identity];
    var title = "", nodes = [];
    if (key === "login") {
      title = "登录 / 注册（原型说明）";
      nodes.push(iP("正式社区需 HTTPS 环境。注册用邮箱 + 密码，提交申请后等待管理员批准；忘记密码联系管理员人工重置（无自助找回）。"));
      nodes.push(iCard("演示提示", ["本原型不连接真实 Auth。", "可在头像菜单底部切换演示身份（匿名 / 联调测试A / 联调测试C / 管理员），三个原型共用同一演示身份。"]));
      nodes.push(iRoute("对应 community/ #/login · #/register"));
    } else if (key === "admin-profile") {
      title = "我的主页";
      nodes.push(iP("当前演示身份是管理员，没有成员公开主页；成员公开主页只属于获批成员。"));
      nodes.push(iP("在头像菜单底部切换为「获批成员 · 联调测试C / 联调测试A」，即可打开 08 知识库原型里的公开主页。"));
      nodes.push(iCard("演示提示", ["本原型不连接真实账号系统。", "个人工作台仍在 07 的 #/me。"]));
    } else if (key === "publish") {
      if (state.identity === "anon") {
        title = "发布 · 需要获批成员身份";
        nodes.push(iP("发布内容需要获批成员身份。加入流程："));
        nodes.push(iList(true, [
          "注册（邮箱 + 密码）",
          "提交申请：公开昵称 + 真实姓名 + 学号（私密字段仅本人与管理员可见）",
          "管理员批准账号（账号有「待审批」，内容没有「待审核」）",
          "创建草稿：选类型，填标题、摘要与类型字段",
          "发布即公开，无发布前审核；管理员可事后隐藏"
        ]));
        nodes.push(iCard("演示提示", ["可在头像菜单底部切换演示身份，体验获批成员视角。", "本原型未连接真实注册/发布接口。"]));
        nodes.push(iRoute("对应 community/ #/register → #/status → #/me"));
      } else {
        title = "发布流程（原型说明）";
        nodes.push(iP("当前演示身份：" + id.label + "。正式实现中，获批成员可创建并发布内容。", true));
        nodes.push(iList(true, [
          "选择类型：板卡 / 驱动（项目与开发记录）",
          "填写标题、摘要与类型字段（契约 §7.7 服务端白名单）",
          "学习路线、器件手册、工具与站点、课业传承不在社区发布：统一沉淀在知识库",
          "保存草稿，可反复编辑",
          "发布即公开，无发布前审核",
          "发布后可撤回（回草稿）或编辑；管理员可事后隐藏 / 恢复 / 精选"
        ]));
        nodes.push(iCard("边界", ["本原型未连接真实发布接口，按钮仅说明流程，不产生真实帖子。", "版本 / 测试状态为原型展示字段，后端白名单当前不接受，正式实现须先变更契约。"]));
        nodes.push(iRoute("对应 community/ #/me/new/<type> → #/me"));
      }
    } else if (key === "community") {
      title = "社区说明";
      nodes.push(iP("社区只做交流：最新动态、讨论与成员项目/作品（板卡、驱动、开发记录）；器件手册、工具与站点、课业传承与学习路线统一沉淀在知识库。"));
      nodes.push(iP("发布即公开，无内容预审；请自行判断适用性与文件安全，管理员可事后隐藏违规内容。精选是推荐标记，不是审核或官方保证。"));
      nodes.push(iP(NAV.site.notice));
      nodes.push(iCard("原型演示", ["成员内容与评论为界面演示，未连接后端。", "成员公开主页、静态资料与学习路线在 08 知识库原型。", "本原型仅桌面版，手机未设计。"]));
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
    /* stopPropagation：Esc 只关最上层对话框，不再冒泡到全局 handler 误清搜索或误从详情返回 */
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
      if (currentView === "explore" && parseHash(location.hash).q) {
        e.preventDefault();
        setExploreParam("q", "");
        focusEl(searchInput);
        return;
      }
      if (currentView === "detail") {
        e.preventDefault();
        location.hash = lastExploreHash || "#/explore";
        return;
      }
    }
    var typing = isTyping();
    if ((e.key === "/" && !typing) || ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === "k")) {
      e.preventDefault();
      if (currentView !== "explore") {
        pendingFocusSearch = true;
        location.hash = lastExploreHash || "#/explore";
      } else {
        focusEl(searchInput);
        searchInput.select();
      }
    }
  });

  /* ── 搜索与筛选事件 ── */
  searchInput.addEventListener("input", function () {
    setExploreParam("q", searchInput.value);
  });
  $("search-clear").addEventListener("click", function () {
    setExploreParam("q", "");
    focusEl(searchInput);
  });
  $("view-recommended").addEventListener("click", function () { setExploreParam("view", "recommended"); });
  $("view-latest").addEventListener("click", function () { setExploreParam("view", "latest"); });
  $("shuffle").addEventListener("click", function () {
    discoverSeed += 1;
    try { sessionStorage.setItem(SEED_KEY, String(discoverSeed)); } catch (e) { /* 无 storage 仍可换一批 */ }
    renderExplore(parseHash(location.hash), {});
  });
  $("publish-top").addEventListener("click", function () { openDialog("publish"); });

  /* ── 顶栏滚动态 / 跳过链接 ── */
  var topbar = $("topbar");
  function onScroll() { topbar.classList.toggle("is-scrolled", window.scrollY > 8); }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  $("skip-link").addEventListener("click", function (e) {
    e.preventDefault();
    if (currentView === "explore") focusEl(searchInput);
    else if (currentView === "detail") focusEl($("detail-title"));
    else focusEl($("me-title"));
  });

  /* ── 初始化 ── */
  /* 滚动恢复完全由本原型的快照管理：禁用浏览器自动恢复，
   * 否则历史导航会注入旧条目的滚动值，覆盖列表→详情→返回的位置恢复。 */
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  if (!location.hash || location.hash === "#") {
    history.replaceState(null, "", "#/explore");
  }
  renderMenu();
  route();
  window.addEventListener("hashchange", route);
})();
