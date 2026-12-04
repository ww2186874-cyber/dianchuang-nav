// 电创导航 · 全站壳层搜索（阶段 2）
// 资料：本地 window.NAV_DATA 索引（不登录、不发请求）；作品：复用 posts_list_published/count 的 p_q。
// 成员：现有 API 无 profiles 搜索，不显示该组（契约 shell-search §4.5）。
import { clear, createLoadMoreController, debounce, el, emptyBlock, EXPLORE_TYPES, FEED_TYPE_LABEL, fmtDate, heading, svgIcon } from "./base.js";
import { Api, focusHeading, navigate, state, viewEl } from "./core.js";
import { navData, navHasContent, resolveOfficialUrl } from "./stores.js";
import { resourceRow } from "./row.js";
import { currentTheme, toggleTheme } from "./theme.js";

var officialIndex = null;
var searchOverlay = null;
var searchInput = null;
var searchResults = null;
var searchTrigger = null;
var activeOption = -1;
var searchSeq = 0;
var lastFocus = null;
var panelOpen = false;
var panelOfficialFirst = false;
var panelSelectionMoved = false;
var panelAllResults = null;
var panelComposing = false;
var worksLoading = false;
var debouncedWorks = null;
var worksCache = { q: "", rows: [], count: null, error: false };
var pageToken = 0;
var pageInputTimer = null;
var pageController = null;

function tokensOf(q) {
  return String(q || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function buildOfficialIndex() {
  if (officialIndex) return officialIndex;
  var out = [];
  (navData().categories || []).forEach(function (cat) {
    var items = (cat && Array.isArray(cat.items)) ? cat.items : [];
    items.forEach(function (it) {
      if (!navHasContent(it)) return;
      var packs = Array.isArray(it.pack) ? it.pack : [];
      var hay = [
        it.title, it.summary, Array.isArray(it.tags) ? it.tags.join(" ") : "",
        it.source, it.kind, cat.name, packs.map(function (p) { return p && p.title || ""; }).join(" ")
      ].join(" ").toLowerCase();
      out.push({ cat: cat, item: it, hay: hay, packs: packs });
    });
  });
  officialIndex = out;
  return out;
}

function officialScore(entry, q, tokens) {
  if (!tokens.length) return 0;
  var item = entry.item;
  var title = String(item.title || "").toLowerCase();
  var summary = String(item.summary || "").toLowerCase();
  var tags = Array.isArray(item.tags) ? item.tags.join(" ").toLowerCase() : "";
  var category = String(entry.cat.name || "").toLowerCase();
  var source = String(item.source || "").toLowerCase();
  var kind = String(item.kind || "").toLowerCase();
  var packText = entry.packs.map(function (p) { return String(p && p.title || ""); }).join(" ").toLowerCase();
  var total = 0;
  var qq = String(q || "").trim().toLowerCase();
  tokens.forEach(function (t) {
    if (title === qq) total += 100;
    else if (title.indexOf(t) === 0) total += 80;
    else if (title.indexOf(t) >= 0) total += 60;
    else if (tags.indexOf(t) >= 0) total += 40;
    else if (summary.indexOf(t) >= 0) total += 30;
    else if (category.indexOf(t) >= 0 || source.indexOf(t) >= 0 || kind.indexOf(t) >= 0) total += 20;
    else if (packText.indexOf(t) >= 0) total += 10;
    else total = -100000;
  });
  return total;
}

function officialResults(q, limit) {
  var tokens = tokensOf(q);
  if (!tokens.length) return [];
  var rows = buildOfficialIndex().filter(function (entry) {
    return tokens.every(function (t) { return entry.hay.indexOf(t) >= 0; });
  }).map(function (entry) {
    return { entry: entry, score: officialScore(entry, q, tokens) };
  }).filter(function (row) { return row.score > -1000; });
  rows.sort(function (a, b) {
    if (b.score !== a.score) return b.score - a.score;
    var au = String(a.entry.item.updated || ""), bu = String(b.entry.item.updated || "");
    if (au !== bu) return bu.localeCompare(au);
    return String(a.entry.item.id).localeCompare(String(b.entry.item.id));
  });
  return rows.slice(0, limit == null ? rows.length : limit);
}

function officialRow(r, tokens) {
  var entry = r.entry || r;
  var it = entry.item;
  var primary = null;
  var raw = it.url || it.allUrl || "";
  if (raw) {
    var href = resolveOfficialUrl(raw);
    if (href) primary = { href: href, label: it.urlLabel || "打开" };
  }
  return resourceRow({
    kind: "official", id: it.id, title: it.title, summary: it.summary || "",
    href: "#/k/" + encodeURIComponent(it.id), item: it, cat: entry.cat.id, primary: primary
  }, { tokens: tokens });
}

function workLabel(t) { return FEED_TYPE_LABEL[t] || "作品"; }

function workRow(w) {
  var a = el("a", { class: "search-work-row", href: "#/p/" + encodeURIComponent(w.id) });
  a.appendChild(el("span", { class: "search-work-type" }, workLabel(w.type)));
  var body = el("div", { class: "search-work-main" });
  body.appendChild(el("strong", { class: "search-work-title" }, String(w.title || "")));
  var bits = [];
  if (w.author && w.author.nickname) bits.push(w.author.nickname);
  if (w.updated_at) bits.push("更新 " + fmtDate(w.updated_at));
  if (bits.length) body.appendChild(el("span", { class: "search-work-meta" }, bits.join(" · ")));
  a.appendChild(body);
  return a;
}

function groupHead(label, count) {
  var h = el("div", { class: "search-group-head" });
  h.appendChild(el("h3", { class: "search-group-title" }, label));
  h.appendChild(el("span", { class: "search-group-count", "aria-live": "polite" }, count == null ? "—" : String(count) + " 条"));
  return h;
}

function panelAllLink(q, group, count) {
  var a = el("a", { class: "search-all-link", "data-key": "all:" + group, href: pageHref(q, group, panelOfficialFirst) });
  a.appendChild(el("span", null, "查看全部" + (group === "official" ? "资料" : "作品")));
  if (count != null) a.appendChild(el("span", { class: "search-all-n" }, "(" + count + ")"));
  a.addEventListener("click", function () { closePanel(false); });
  return a;
}

function renderPanel(q, official, works) {
  if (!searchResults) return;
  var focusedResult = searchResults.contains(document.activeElement) ? document.activeElement : null;
  var activeKey = "";
  var oldActive = searchResults.querySelector('[role="option"][aria-selected="true"]');
  if (oldActive) activeKey = oldActive.getAttribute("data-key") || "";
  clear(searchResults);
  activeOption = -1;
  searchInput.removeAttribute("aria-activedescendant");
  var oRows = official || [];
  var w = works || { rows: [], count: null, error: false, loading: false };
  panelAllResults.hidden = !q;
  if (q) panelAllResults.href = pageHref(q, "", panelOfficialFirst);
  if (!q) {
    var hint = el("div", { class: "search-empty" });
    hint.appendChild(svgIcon("search", 22));
    hint.appendChild(el("p", null, "输入关键词，搜索官方资料与成员作品"));
    searchResults.appendChild(hint);
    if (focusedResult) searchInput.focus();
    return;
  }
  var og = el("div", { class: "search-group", role: "group", "aria-label": "资料" });
  og.appendChild(groupHead("资料", oRows.length));
  var oList = el("div", { class: "search-options" });
  oRows.slice(0, 5).forEach(function (row) {
    var b = el("button", { class: "search-option", type: "button", role: "option", "aria-selected": "false" });
    b.appendChild(el("span", { class: "search-option-title" }, row.entry.item.title || ""));
    b.appendChild(el("span", { class: "search-option-meta" }, [row.entry.cat.name, row.entry.item.kind].filter(Boolean).join(" · ")));
    b.setAttribute("data-key", "official:" + row.entry.item.id);
    b.setAttribute("data-href", "#/k/" + encodeURIComponent(row.entry.item.id));
    b.addEventListener("click", function () { goOption(b); });
    oList.appendChild(b);
  });
  if (!oRows.length) oList.appendChild(el("p", { class: "search-none" }, "没有匹配资料"));
  og.appendChild(oList);
  if (oRows.length > 5) og.appendChild(panelAllLink(q, "official", oRows.length));

  var wg = el("div", { class: "search-group", role: "group", "aria-label": "作品" });
  wg.appendChild(groupHead("作品", w.count));
  var wList = el("div", { class: "search-options" });
  if (w.loading) wList.appendChild(el("p", { class: "search-none" }, "加载中…"));
  else if (w.error) {
    var err = el("p", { class: "search-none" });
    err.appendChild(document.createTextNode("作品加载失败 "));
    var retry = el("button", { class: "btn btn-ghost btn-sm", type: "button", "data-key": "retry:works" }, "重试");
    retry.addEventListener("click", function () { loadWorksPanel(q); });
    err.appendChild(retry);
    wList.appendChild(err);
  } else if (!w.rows.length) wList.appendChild(el("p", { class: "search-none" }, "没有匹配作品"));
  else {
    w.rows.slice(0, 5).forEach(function (item) {
      var a = el("a", { class: "search-option", href: "#/p/" + encodeURIComponent(item.id), role: "option", "aria-selected": "false", "data-key": "work:" + item.id });
      a.appendChild(el("span", { class: "search-option-title" }, String(item.title || "")));
      a.appendChild(el("span", { class: "search-option-meta" }, workLabel(item.type)));
      a.addEventListener("click", function () { closePanel(false); });
      wList.appendChild(a);
    });
  }
  wg.appendChild(wList);
  if (w.count != null && w.count > 5) wg.appendChild(panelAllLink(q, "works", w.count));
  if (panelOfficialFirst) searchResults.append(og, wg);
  else searchResults.append(wg, og);
  var opts = Array.from(searchResults.querySelectorAll('[role="option"]'));
  if (opts.length) {
    var keep = -1;
    if (activeKey && (panelSelectionMoved || focusedResult)) {
      for (var i = 0; i < opts.length; i++) {
        if (opts[i].getAttribute("data-key") === activeKey) { keep = i; break; }
      }
    }
    setActive(keep >= 0 ? keep : 0, false);
  }
  if (focusedResult) {
    // Tab 聚焦的 DOM 节点已被替换；方向键选中项由 activeKey 单独维护。
    var focusKey = focusedResult.getAttribute("data-key");
    var target = Array.from(searchResults.querySelectorAll("[data-key]")).find(function (node) {
      return node.getAttribute("data-key") === focusKey;
    });
    (target || searchInput).focus();
  }
}

function setActive(index, scroll) {
  if (!searchResults) return;
  var opts = Array.from(searchResults.querySelectorAll('[role="option"]'));
  if (!opts.length) return;
  activeOption = (index + opts.length) % opts.length;
  opts.forEach(function (o, i) {
    var on = i === activeOption;
    o.setAttribute("aria-selected", on ? "true" : "false");
    o.classList.toggle("is-active", on);
  });
  var active = opts[activeOption];
  searchInput.setAttribute("aria-activedescendant", active.id || "");
  if (!active.id) {
    active.id = "shell-search-opt-" + activeOption;
    searchInput.setAttribute("aria-activedescendant", active.id);
  }
  if (scroll) {
    try { active.scrollIntoView({ block: "nearest" }); } catch (_) { /* ignore */ }
  }
}

function goOption(node) {
  var href = node.getAttribute("data-href") || node.getAttribute("href") || "";
  if (!href) return;
  closePanel(false);
  navigate(href.replace(/^#/, ""));
}

function loadWorksPanel(q) {
  var seq = ++searchSeq;
  worksCache = { q: q, rows: [], count: null, error: false, loading: true };
  renderPanel(q, officialResults(q), worksCache);
  Promise.all([
    Api.listPublishedPage({ q: q, types: EXPLORE_TYPES, limit: 8 }),
    Api.countPublished({ q: q, types: EXPLORE_TYPES })
  ]).then(function (res) {
    if (seq !== searchSeq || !panelOpen) return;
    var list = res[0], count = res[1];
    worksCache = {
      q: q,
      rows: list.ok && list.data ? list.data.rows : [],
      count: count.ok ? count.data : null,
      error: !list.ok,
      loading: false
    };
    if (searchInput && String(searchInput.value || "").trim() === q) renderPanel(q, officialResults(q), worksCache);
  });
}

function onPanelInput() {
  if (!panelOpen) return;
  var q = String(searchInput.value || "").trim().slice(0, 60);
  panelSelectionMoved = false;
  searchSeq++;
  worksCache = { q: q, rows: [], count: null, error: false, loading: !!q };
  renderPanel(q, officialResults(q), worksCache);
  if (q && debouncedWorks) debouncedWorks();
}

function panelFocusables() {
  if (!searchOverlay) return [];
  return Array.from(searchOverlay.querySelectorAll('button, [href], input, [tabindex]:not([tabindex="-1"])')).filter(function (n) {
    return !n.hidden && n.offsetParent !== null && !n.disabled;
  });
}

function onPanelKey(ev) {
  if (!panelOpen || panelComposing || ev.isComposing || ev.keyCode === 229) return;
  if (ev.key === "Escape") { ev.preventDefault(); closePanel(true); return; }
  if (ev.key === "Tab") {
    var list = panelFocusables();
    if (!list.length) return;
    var first = list[0], last = list[list.length - 1];
    if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    return;
  }
  var opts = searchResults ? Array.from(searchResults.querySelectorAll('[role="option"]')) : [];
  if (ev.key === "ArrowDown" || ev.key === "ArrowUp" || ev.key === "Home" || ev.key === "End") {
    if (document.activeElement !== searchInput || !opts.length) return;
    ev.preventDefault();
    panelSelectionMoved = true;
    var index = ev.key === "Home" ? 0 : ev.key === "End" ? opts.length - 1 : activeOption + (ev.key === "ArrowDown" ? 1 : -1);
    setActive(index, true);
    return;
  }
  if (ev.key === "Enter") {
    var activeEl = document.activeElement;
    if (activeEl === searchInput) {
      if (opts.length) {
        ev.preventDefault();
        goOption(opts[activeOption >= 0 ? activeOption : 0]);
      }
      return;
    }
    if (!activeEl || !searchOverlay.contains(activeEl)) return;
    if (activeEl.getAttribute("role") === "option") {
      ev.preventDefault();
      goOption(activeEl);
      return;
    }
    if (activeEl.classList.contains("search-close")) {
      ev.preventDefault();
      closePanel(true);
      return;
    }
    if (activeEl.tagName === "BUTTON" || activeEl.tagName === "A") {
      ev.preventDefault();
      activeEl.click();
    }
  }
}

function buildPanel() {
  debouncedWorks = debounce(function () {
    var q = String(searchInput.value || "").trim().slice(0, 60);
    if (q) loadWorksPanel(q);
  }, 200);
  searchOverlay = el("div", { id: "shell-search-overlay", class: "search-overlay", hidden: true });
  var panel = el("div", { class: "search-dialog", role: "dialog", "aria-modal": "true", "aria-labelledby": "shell-search-title" });
  var head = el("div", { class: "search-dialog-head" });
  var h = el("h2", { id: "shell-search-title" }, "搜索");
  var close = el("button", { class: "search-close", type: "button", "aria-label": "关闭搜索" }, svgIcon("x", 18));
  close.addEventListener("click", function () { closePanel(true); });
  head.appendChild(h); head.appendChild(close);
  searchInput = el("input", {
    id: "shell-search-input", type: "search", class: "search-input", placeholder: "搜索资料、作品…",
    autocomplete: "off", maxlength: "60", "aria-label": "全站搜索", "aria-controls": "shell-search-results",
    "aria-autocomplete": "list", role: "combobox"
  });
  searchResults = el("div", { id: "shell-search-results", class: "search-results", role: "listbox", "aria-label": "搜索结果" });
  var foot = el("div", { class: "search-foot" });
  foot.appendChild(el("span", null, "↑↓ 选择"));
  foot.appendChild(el("span", null, "Enter 打开"));
  foot.appendChild(el("span", null, "Esc 关闭"));
  panelAllResults = el("a", { class: "search-all-results", hidden: true }, "查看全部结果");
  panelAllResults.addEventListener("click", function () { closePanel(false); });
  foot.appendChild(panelAllResults);
  panel.appendChild(head); panel.appendChild(searchInput); panel.appendChild(searchResults); panel.appendChild(foot);
  searchOverlay.appendChild(panel);
  searchOverlay.addEventListener("pointerdown", function (ev) {
    if (ev.target === searchOverlay) closePanel(true);
  });
  document.body.appendChild(searchOverlay);
  searchInput.addEventListener("compositionstart", function () { panelComposing = true; });
  searchInput.addEventListener("compositionend", function () { panelComposing = false; });
  searchInput.addEventListener("input", onPanelInput);
  searchOverlay.addEventListener("keydown", onPanelKey);
}

function openPanel(source) {
  if (!searchOverlay) buildPanel();
  if (panelOpen) { try { searchInput.focus(); searchInput.select(); } catch (_) {} return; }
  panelOpen = true;
  panelOfficialFirst = state.route === "/wiki" || state.route === "/k";
  panelSelectionMoved = false;
  lastFocus = source || document.activeElement;
  searchOverlay.hidden = false;
  searchTrigger.setAttribute("aria-expanded", "true");
  searchInput.value = "";
  searchSeq++;
  renderPanel("", [], { rows: [], count: null, error: false, loading: false });
  try { searchInput.focus(); } catch (_) {}
}

function closePanel(restore) {
  if (!panelOpen) return;
  panelOpen = false;
  panelComposing = false;
  debouncedWorks.cancel();
  searchSeq++;
  if (searchOverlay) searchOverlay.hidden = true;
  if (searchTrigger) searchTrigger.setAttribute("aria-expanded", "false");
  if (restore) {
    var target = lastFocus && lastFocus !== document.body && document.contains(lastFocus) ? lastFocus : searchTrigger;
    if (target) try { target.focus(); } catch (_) {}
  }
}

function bindSearch() {
  searchTrigger = document.getElementById("shell-search-trigger");
  if (!searchTrigger) return;
  var icon = searchTrigger.querySelector(".shell-search-icon");
  if (icon) { clear(icon); icon.appendChild(svgIcon("search", 18)); }
  var kbd = searchTrigger.querySelector(".shell-search-kbd");
  if (kbd) {
    var keys = kbd.querySelectorAll("kbd");
    if (keys.length >= 2) {
      keys[0].textContent = /Mac|iPhone|iPad/.test(navigator.platform || "") ? "⌘" : "Ctrl";
      keys[1].textContent = "K";
    }
  }
  searchTrigger.addEventListener("click", function () { openPanel(searchTrigger); });
  document.addEventListener("keydown", function (ev) {
    if (ev.defaultPrevented || ev.isComposing || ev.keyCode === 229 || ev.altKey) return;
    var target = ev.target;
    var typing = target instanceof HTMLElement &&
      (target.matches("input, textarea, select") || target.isContentEditable);
    var shortcut = (ev.ctrlKey || ev.metaKey) && !ev.shiftKey && ev.key.toLowerCase() === "k";
    var slash = ev.key === "/" && !ev.ctrlKey && !ev.metaKey && !typing && !panelOpen;
    if (!shortcut && !slash) return;
    var dlg = document.getElementById("dlg");
    if (dlg && dlg.open) return;
    var pageInput = document.getElementById("search-page-input");
    ev.preventDefault();
    if (pageInput) {
      pageInput.focus();
      pageInput.select();
    } else {
      openPanel(document.activeElement);
    }
  });
  window.addEventListener("hashchange", function () { closePanel(false); });
}

function updateThemeButton() {
  var btn = document.getElementById("theme-toggle");
  if (!btn) return;
  var dark = currentTheme() === "dark";
  clear(btn);
  btn.appendChild(svgIcon(dark ? "sun" : "moon", 17));
  btn.setAttribute("aria-pressed", dark ? "true" : "false");
  btn.setAttribute("aria-label", dark ? "切换为浅色" : "切换为深色");
}

function syncTopbarPaint() {
  var bar = document.querySelector(".topbar");
  if (!bar) return;
  if (currentTheme() === "light") {
    bar.style.background = "#fff";
    bar.style.webkitBackdropFilter = "none";
    bar.style.backdropFilter = "none";
  } else {
    bar.style.background = "";
    bar.style.webkitBackdropFilter = "";
    bar.style.backdropFilter = "";
  }
}

function bindTheme() {
  var btn = document.getElementById("theme-toggle");
  if (!btn) return;
  updateThemeButton();
  syncTopbarPaint();
  btn.addEventListener("click", function () {
    toggleTheme();
    updateThemeButton();
    syncTopbarPaint();
  });
}

/* ── 悬浮导航 ── */
function navConfig() {
  var cats = Array.isArray(navData().categories) ? navData().categories : [];
  return [
    {
      id: "resources", label: "资源库",
      items: [{ label: "全部资源库", href: "#/wiki", nav: "wiki" }].concat(cats.map(function (c) {
        return { label: c.name || c.id, href: "#/wiki?cat=" + encodeURIComponent(c.id), nav: "wiki" };
      }))
    },
    {
      id: "community", label: "社区",
      items: [
        { label: "作品广场", href: "#/explore", nav: "explore" },
        { label: "成员中心", href: "#/me", nav: "me" },
        { label: "入社申请", href: "#/status", nav: "status" }
      ]
    }
  ];
}

function buildShellNav() {
  var host = document.getElementById("shell-nav");
  if (!host) return;
  clear(host);
  var openWrap = null;
  var hoverOpenTimer = 0;
  var hoverCloseTimer = 0;

  function clearHoverTimers() {
    if (hoverOpenTimer) { clearTimeout(hoverOpenTimer); hoverOpenTimer = 0; }
    if (hoverCloseTimer) { clearTimeout(hoverCloseTimer); hoverCloseTimer = 0; }
  }
  function close(wrap, focus) {
    clearHoverTimers();
    if (!wrap) return;
    var btn = wrap.querySelector(".shell-nav-trigger");
    var menu = wrap.querySelector(".shell-menu");
    if (!btn || !menu || menu.hidden) return;
    menu.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    if (openWrap === wrap) openWrap = null;
    if (focus) try { btn.focus(); } catch (_) {}
  }
  function placeMenu(wrap, menu) {
    if (!menu) return;
    menu.style.left = "";
    menu.style.right = "0";
    var r = menu.getBoundingClientRect();
    var margin = 8;
    if (r.left < margin) {
      var wr = wrap.getBoundingClientRect();
      menu.style.left = (margin - wr.left) + "px";
      menu.style.right = "auto";
    }
  }
  function open(wrap) {
    clearHoverTimers();
    if (openWrap && openWrap !== wrap) close(openWrap, false);
    var btn = wrap.querySelector(".shell-nav-trigger");
    var menu = wrap.querySelector(".shell-menu");
    if (!btn || !menu) return;
    menu.hidden = false;
    placeMenu(wrap, menu);
    btn.setAttribute("aria-expanded", "true");
    openWrap = wrap;
  }
  function scheduleOpen(wrap) {
    clearHoverTimers();
    hoverOpenTimer = setTimeout(function () { hoverOpenTimer = 0; open(wrap); }, 150);
  }
  function scheduleClose(wrap) {
    clearHoverTimers();
    hoverCloseTimer = setTimeout(function () {
      hoverCloseTimer = 0;
      if (!wrap.contains(document.activeElement)) close(wrap, false);
    }, 200);
  }
  function items(wrap) { return Array.from(wrap.querySelectorAll(".shell-menu [role=menuitem]")); }
  function focusItem(wrap, i) {
    var list = items(wrap);
    if (!list.length) return;
    var n = (i + list.length) % list.length;
    try { list[n].focus(); } catch (_) {}
  }

  navConfig().forEach(function (cfg) {
    var wrap = el("div", { class: "shell-menu-wrap", "data-menu": cfg.id });
    var btn = el("button", {
      class: "shell-nav-trigger", type: "button", "aria-haspopup": "menu",
      "aria-expanded": "false", "aria-controls": "shell-menu-" + cfg.id
    });
    btn.appendChild(el("span", null, cfg.label));
    btn.appendChild(el("span", { class: "shell-nav-chevron", "aria-hidden": "true" }));
    var menu = el("div", { class: "shell-menu", id: "shell-menu-" + cfg.id, role: "menu", "aria-label": cfg.label, hidden: true });
    cfg.items.forEach(function (it) {
      var a = el("a", { class: "shell-menu-item", role: "menuitem", href: it.href }, it.label);
      if (it.nav) a.setAttribute("data-nav", it.nav);
      a.addEventListener("click", function () { close(wrap, false); });
      menu.appendChild(a);
    });
    wrap.appendChild(btn); wrap.appendChild(menu);
    wrap.addEventListener("mouseenter", function () {
      if (window.matchMedia && window.matchMedia("(hover: none)").matches) return;
      scheduleOpen(wrap);
    });
    wrap.addEventListener("mouseleave", function () {
      if (window.matchMedia && window.matchMedia("(hover: none)").matches) return;
      scheduleClose(wrap);
    });
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      clearHoverTimers();
      if (!menu.hidden) close(wrap, true); else open(wrap);
    });
    btn.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " " || ev.key === "ArrowDown") {
        ev.preventDefault(); open(wrap); focusItem(wrap, 0);
      } else if (ev.key === "Escape") { ev.preventDefault(); close(wrap, true); }
    });
    menu.addEventListener("keydown", function (ev) {
      var list = items(wrap);
      var i = list.indexOf(document.activeElement);
      if (ev.key === "Escape") { ev.preventDefault(); close(wrap, true); }
      else if (ev.key === "ArrowDown") { ev.preventDefault(); focusItem(wrap, i + 1); }
      else if (ev.key === "ArrowUp") { ev.preventDefault(); focusItem(wrap, i - 1); }
      else if (ev.key === "Home") { ev.preventDefault(); focusItem(wrap, 0); }
      else if (ev.key === "End") { ev.preventDefault(); focusItem(wrap, list.length - 1); }
      else if (ev.key === "Tab") { close(wrap, false); }
    });
    wrap.addEventListener("focusout", function (ev) {
      if (!wrap.contains(ev.relatedTarget)) close(wrap, false);
    });
    document.addEventListener("pointerdown", function (ev) {
      if (!wrap.contains(ev.target)) close(wrap, false);
    }, true);
    host.appendChild(wrap);
  });
  window.addEventListener("resize", function () {
    if (openWrap) placeMenu(openWrap, openWrap.querySelector(".shell-menu"));
  });
}

function bindSkipLink() {
  var link = document.querySelector('a.skip-link[href="#main"]');
  var main = document.getElementById("main");
  if (!link || !main) return;
  function focusMain(ev) {
    ev.preventDefault();
    try { main.focus(); } catch (_) { /* ignore */ }
  }
  link.addEventListener("click", focusMain);
  link.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter") focusMain(ev);
  });
}

export function initShell() {
  bindSearch();
  bindTheme();
  buildShellNav();
  bindSkipLink();
}

/* ── /search 页 ── */
function renderPageOfficial(q, host) {
  var rows = officialResults(q);
  var group = el("section", { class: "search-page-group", "aria-labelledby": "search-official-title" });
  group.appendChild(groupHead("资料", rows.length)).querySelector(".search-group-title").id = "search-official-title";
  var list = el("div", { class: "search-page-list" });
  rows.forEach(function (row) { list.appendChild(officialRow(row, tokensOf(q))); });
  if (!rows.length) list.appendChild(emptyBlock({ icon: "search", title: "没有匹配资料", text: "试试更短的关键词。" }));
  group.appendChild(list);
  host.appendChild(group);
}

function renderPageWorksGroup(host, q) {
  var group = el("section", { class: "search-page-group", "aria-labelledby": "search-works-title" });
  var head = groupHead("作品", null);
  head.querySelector(".search-group-title").id = "search-works-title";
  group.appendChild(head);
  var list = el("div", { class: "search-page-list", id: "search-works-list" });
  var moreHost = el("div");
  group.appendChild(list); group.appendChild(moreHost);
  host.appendChild(group);
  return { group: group, list: list, moreHost: moreHost, cursor: null, hasMore: false, q: q };
}

function appendPageWorks(state, rows) {
  rows.forEach(function (w) { state.list.appendChild(workRow(w)); });
}

function pageHref(q, filter, officialFirst) {
  var hash = "#/search";
  var bits = [];
  if (q) bits.push("q=" + encodeURIComponent(q));
  if (q && filter) bits.push("group=" + encodeURIComponent(filter));
  if (officialFirst) bits.push("first=official");
  if (bits.length) hash += "?" + bits.join("&");
  return hash;
}

function syncPageState(q, filter, officialFirst) {
  var hash = pageHref(q, filter, officialFirst);
  if (location.hash !== hash) { try { history.replaceState(null, "", hash); } catch (_) { /* ignore */ } }
  state.routeParams.q = q;
  state.routeParams.group = filter;
}

function startPageResults(q, filter, officialFirst, body) {
  pageToken++;
  var token = pageToken;
  if (pageController) { pageController.dispose(); pageController = null; }
  clear(body);
  if (!q) {
    body.appendChild(emptyBlock({ icon: "search", title: "输入关键词开始搜索", text: "官方资料与成员作品一起搜；不需要登录。" }));
    return;
  }
  if (filter === "official") {
    renderPageOfficial(q, body);
    return;
  }
  if (officialFirst && !filter) renderPageOfficial(q, body);
  var wg = renderPageWorksGroup(body, q);
  if (!officialFirst && !filter) renderPageOfficial(q, body);
  (async function () {
    var first = await Api.listPublishedPage({ q: q, types: EXPLORE_TYPES, limit: 20 });
    if (token !== pageToken) return;
    if (!first.ok) {
      wg.list.appendChild(emptyBlock({ icon: "inbox", title: "作品加载失败", text: "请稍后重试。" }));
      var retryPage = el("button", { class: "btn btn-ghost btn-sm search-more", type: "button" }, "重试");
      retryPage.addEventListener("click", function () { startPageResults(q, filter, officialFirst, body); });
      wg.moreHost.appendChild(retryPage);
      return;
    }
    wg.cursor = first.data.cursor;
    wg.hasMore = first.data.has_more;
    appendPageWorks(wg, first.data.rows);
    if (!first.data.rows.length) {
      wg.list.appendChild(emptyBlock({ icon: "search", title: "没有匹配作品", text: "试试更短的关键词。" }));
    }
    var countRes = await Api.countPublished({ q: q, types: EXPLORE_TYPES });
    if (token !== pageToken) return;
    var countNode = wg.group.querySelector(".search-group-count");
    if (countNode) countNode.textContent = countRes.ok ? countRes.data + " 条" : "— 条";
    if (wg.hasMore) {
      pageController = createLoadMoreController({
        host: wg.moreHost,
        rowClass: "search-more-row",
        label: "加载更多作品",
        hasMore: function () { return !!wg.hasMore; },
        load: function (done) {
          Api.listPublishedPage({ q: q, types: EXPLORE_TYPES, limit: 20, cursor: wg.cursor }).then(function (next) {
            if (token !== pageToken || !next.ok) { if (done) done(false); return; }
            appendPageWorks(wg, next.data.rows);
            wg.cursor = next.data.cursor;
            wg.hasMore = next.data.has_more;
            if (done) done(true);
          });
        }
      });
      pageController.mount();
    }
  })();
}

export function renderSearch() {
  if (pageController) { pageController.dispose(); pageController = null; }
  var q = String(state.routeParams.q || "").slice(0, 60);
  var filter = state.routeParams.group || "";
  var officialFirst = state.routeParams.first === "official";
  var container = el("div", { class: "container" });
  var head = el("header", { class: "search-page-head" });
  head.appendChild(heading("h1", "搜索"));
  var input = el("input", {
    class: "search-input", id: "search-page-input", type: "search", placeholder: "搜索资料、作品…",
    "aria-label": "搜索资料与作品", autocomplete: "off", maxlength: "60", value: q
  });
  head.appendChild(input);
  container.appendChild(head);
  var body = el("div", { class: "search-page-body" });
  container.appendChild(body);
  viewEl.appendChild(el("section", { class: "view view-in", id: "view-search" }, container));
  focusHeading();

  var composing = false;
  function schedule() {
    if (composing) return;
    clearTimeout(pageInputTimer);
    pageInputTimer = setTimeout(function () {
      if (!document.contains(input) || state.route !== "/search") return;
      var v = String(input.value || "").trim().slice(0, 60);
      if (!v) filter = "";
      syncPageState(v, filter, officialFirst);
      startPageResults(v, filter, officialFirst, body);
    }, 200);
  }
  input.addEventListener("input", function (ev) {
    if (composing || ev.isComposing) return;
    schedule();
  });
  input.addEventListener("compositionstart", function () { composing = true; });
  input.addEventListener("compositionend", function () { composing = false; schedule(); });

  startPageResults(q, filter, officialFirst, body);
}

export function disposeSearchLoadMore() {
  pageToken++;
  clearTimeout(pageInputTimer);
  if (pageController) { pageController.dispose(); pageController = null; }
}
