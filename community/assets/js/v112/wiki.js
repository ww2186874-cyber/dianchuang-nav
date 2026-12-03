// 电创导航 · 成员社区 前端模块：wiki（官方策展资源库）
// 数据只读 ../data/links.js 的 window.NAV_DATA；不发起 Supabase 请求、不接受成员上传。
import { clear, debounce, el, emptyBlock, heading, svgIcon } from "./base.js";
import { navData, navFind, navItemsOf, resolveOfficialUrl } from "./stores.js";
import { focusHeading, state, viewEl } from "./core.js";
import { resourceRow, kindLabel } from "./row.js";
import { applyWikiTheme, toggleWikiTheme, currentWikiTheme } from "./theme.js";

var HERO_TITLE = "资源库";
var HERO_SUB = "电创导航 · 官方策展";
var RECENT_LIMIT = 10;
var CAT_ICON = {
  tools: "tool", lab: "lab", ai: "spark", "hardware-components": "chip",
  "learning-courses": "book", "software-network": "code", collections: "stack"
};

function primaryOf(it) {
  var href = it.url ? resolveOfficialUrl(it.url) : (it.allUrl ? resolveOfficialUrl(it.allUrl) : "");
  if (!href) return null;
  var label = it.urlLabel || (it.kind === "tool" ? "打开工具" : it.kind === "collection" ? "查看合集" : it.kind === "driver" ? "资料下载" : "访问站点");
  return { href: href, label: label };
}

function entryVM(cat, it) {
  return {
    kind: "official", id: it.id, title: it.title, summary: it.summary || "",
    href: "#/k/" + encodeURIComponent(it.id), item: it, cat: cat.id,
    primary: primaryOf(it)
  };
}

function tokensOf(q) {
  return String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
}

function matches(it, tokens) {
  if (!tokens.length) return true;
  var bits = [it.title, it.summary, it.source, it.url, it.allUrl].concat(Array.isArray(it.tags) ? it.tags : []);
  var hay = bits.filter(Boolean).join(" ").toLowerCase();
  return tokens.every(function (t) { return hay.indexOf(t) >= 0; });
}

function sortedEntries(cat, tokens) {
  var rows = navItemsOf(cat.id).filter(function (it) { return matches(it, tokens); });
  return rows.sort(function (a, b) {
    if (!!a.pick !== !!b.pick) return a.pick ? -1 : 1;
    var au = String(a.updated || ""), bu = String(b.updated || "");
    if (au !== bu) return au < bu ? 1 : -1;
    return String(a.title || "").localeCompare(String(b.title || ""), "zh");
  });
}

function allEntries(tokens) {
  var out = [];
  navData().categories.forEach(function (cat) {
    navItemsOf(cat.id).forEach(function (it) {
      if (matches(it, tokens)) out.push({ cat: cat, it: it });
    });
  });
  return out;
}

function syncHash(q) {
  var parts = [];
  if (state.routeParams.cat) parts.push("cat=" + encodeURIComponent(state.routeParams.cat));
  if (q) parts.push("q=" + encodeURIComponent(q));
  if (state.routeParams.view === "recent") parts.push("view=recent");
  var h = "#/wiki" + (parts.length ? "?" + parts.join("&") : "");
  if (location.hash !== h) { try { history.replaceState(null, "", h); } catch (_) { /* ignore */ } }
}

export function renderWiki() {
  var q0 = String(state.routeParams.q || "").slice(0, 60);
  var focusCat = state.routeParams.cat || "";
  var viewRecent = state.routeParams.view === "recent";
  var tokens = tokensOf(q0);
  var theme = applyWikiTheme();

  var grid = el("div", { class: "wiki-category-grid", id: "wiki-categories" });
  var recent = el("div", { class: "wiki-recent-list", id: "wiki-recent-list" });
  var total = el("span", { class: "wiki-total", id: "wiki-total", hidden: true });

  var search = el("input", {
    id: "wiki-search", type: "search", placeholder: "搜索标题、推荐理由、标签或出处…",
    "aria-label": "搜索资源库", autocomplete: "off", maxlength: "60", value: q0
  });
  var searchBox = el("div", { class: "wiki-search" }, [
    svgIcon("search", 18),
    search,
    el("button", { class: "wiki-search-clear", id: "wiki-search-clear", type: "button", "aria-label": "清除搜索", hidden: !q0 }, svgIcon("x", 15)),
    el("kbd", { class: "wiki-search-kbd", "aria-hidden": "true", hidden: !!q0 }, "/")
  ]);

  function setThemeButton(btn) {
    var dark = currentWikiTheme() === "dark";
    clear(btn);
    btn.appendChild(svgIcon(dark ? "sun" : "moon", 16));
    btn.setAttribute("aria-pressed", dark ? "true" : "false");
    btn.setAttribute("aria-label", dark ? "切换浅色" : "切换深色");
  }

  var themeBtn = el("button", { class: "wiki-theme-toggle", id: "wiki-theme-toggle", type: "button" });
  setThemeButton(themeBtn);
  themeBtn.addEventListener("click", function () {
    toggleWikiTheme();
    setThemeButton(themeBtn);
  });

  var hero = el("section", { class: "wiki-hero", "aria-labelledby": "wiki-title" }, [
    el("div", { class: "wiki-hero-glow", "aria-hidden": "true" }),
    el("div", { class: "wiki-hero-inner" }, [
      el("div", { class: "wiki-hero-top" }, [
        el("p", { class: "wiki-kicker" }, "CURATED / OFFICIAL"),
        themeBtn
      ]),
      el("h1", { id: "wiki-title", class: "wiki-title" }, HERO_TITLE),
      el("p", { class: "wiki-subtitle" }, HERO_SUB),
      el("div", { class: "wiki-hero-actions" }, [
        el("a", { class: "wiki-pill is-primary", href: "#/explore" }, "社区交流"),
        el("a", { class: "wiki-pill", href: "#/wiki?cat=tools" }, "官方工具"),
        el("a", { class: "wiki-pill", href: "#/wiki?view=recent" }, "最近更新")
      ])
    ])
  ]);

  var main = el("div", { class: "wiki-library" }, [
    el("div", { class: "wiki-toolbar" }, [searchBox, total]),
    grid,
    el("section", { class: "wiki-recent", id: "wiki-recent", "aria-labelledby": "wiki-recent-title" }, [
      el("div", { class: "wiki-section-head" }, [
        el("h2", { id: "wiki-recent-title" }, "最近更新"),
        el("span", { class: "wiki-section-note" }, "按更新时间")
      ]),
      recent
    ])
  ]);

  var wrap = el("div", { class: "wiki-wrap" }, [hero, main]);
  viewEl.appendChild(el("section", { class: "view view-in", id: "view-wiki" }, el("div", { class: "container" }, wrap)));
  focusHeading();

  function draw() {
    var t = tokensOf(search.value);
    clear(grid);
    clear(recent);
    var shown = 0;
    navData().categories.forEach(function (cat) {
      var rows = sortedEntries(cat, t);
      if (!rows.length) return;
      shown += rows.length;
      var card = el("section", {
        class: "wiki-category-card" + (focusCat === cat.id ? " is-focused" : ""),
        id: "wiki-cat-" + cat.id, "data-cat": cat.id, "aria-labelledby": "wiki-cat-title-" + cat.id
      });
      var head = el("div", { class: "wiki-card-head" }, [
        el("span", { class: "wiki-card-icon", "aria-hidden": "true" }, svgIcon(CAT_ICON[cat.id] || "ext", 18)),
        el("h2", { id: "wiki-cat-title-" + cat.id }, cat.name),
        el("span", { class: "wiki-card-n" }, String(rows.length))
      ]);
      card.appendChild(head);
      if (cat.description) card.appendChild(el("p", { class: "wiki-card-desc" }, cat.description));
      var list = el("div", { class: "wiki-entry-list" });
      rows.forEach(function (it) {
        list.appendChild(resourceRow(entryVM(cat, it), { tokens: t }));
      });
      card.appendChild(list);
      grid.appendChild(card);
    });

    if (!shown) {
      grid.appendChild(emptyBlock({
        icon: "search", title: "没有找到匹配内容",
        text: "换个关键词，或清除搜索查看全部资源。",
        actions: [el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { search.value = ""; applyQuery(); } }, "清除搜索")]
      }));
    }

    var recentRows = allEntries(t).sort(function (a, b) {
      var au = String(a.it.updated || ""), bu = String(b.it.updated || "");
      if (au !== bu) return au < bu ? 1 : -1;
      return String(a.it.title || "").localeCompare(String(b.it.title || ""), "zh");
    }).slice(0, RECENT_LIMIT);
    recentRows.forEach(function (x) {
      var item = x.it;
      var a = el("a", { class: "wiki-recent-item", href: "#/k/" + encodeURIComponent(item.id) }, [
        el("span", { class: "wiki-recent-kind" }, kindLabel(item.kind)),
        el("span", { class: "wiki-recent-title" }, item.title),
        el("span", { class: "wiki-recent-meta" }, [x.cat.name, item.source, item.updated].filter(Boolean).join(" · "))
      ]);
      recent.appendChild(a);
    });
    if (!recentRows.length) recent.appendChild(el("p", { class: "wiki-empty-line" }, "暂无更新"));

    total.hidden = !search.value.trim();
    total.textContent = total.hidden ? "" : "共 " + shown + " 条";
    var clearBtn = document.getElementById("wiki-search-clear");
    var kbd = searchBox.querySelector(".wiki-search-kbd");
    if (clearBtn) clearBtn.hidden = !search.value.trim();
    if (kbd) kbd.hidden = !!search.value.trim();
  }

  function applyQuery() {
    var q = String(search.value || "").slice(0, 60);
    state.routeParams.q = q;
    syncHash(q);
    draw();
  }
  var debounced = debounce(applyQuery, 180);
  search.addEventListener("input", debounced);
  search.addEventListener("keydown", function (ev) {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    debounced.cancel();
    applyQuery();
  });
  var clearBtn = document.getElementById("wiki-search-clear");
  if (clearBtn) clearBtn.addEventListener("click", function () {
    debounced.cancel();
    search.value = "";
    applyQuery();
    try { search.focus(); } catch (_) { /* ignore */ }
  });

  draw();
  if (q0) total.hidden = false;
  requestAnimationFrame(function () {
    var target = focusCat ? document.getElementById("wiki-cat-" + focusCat) : (viewRecent ? document.getElementById("wiki-recent") : null);
    if (!target) return;
    try { target.scrollIntoView({ block: "start", behavior: "auto" }); }
    catch (_) { try { target.scrollIntoView(); } catch (__) { /* ignore */ } }
  });
}

/* ── 官方资料详情页（#/k/<id>）：只读 data/links.js；pack 深链保留 ── */
export function renderWikiDoc() {
  var id = state.routeParams.id || "";
  var found = navFind(id);
  var container = el("div", { class: "container" });
  var backHref = found ? "#/wiki?cat=" + encodeURIComponent(found.cat.id) : "#/wiki";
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
  var catLabel = (found.cat && found.cat.name) || "官方资料";
  var packs = Array.isArray(it.pack) ? it.pack : [];
  var article = el("article", { class: "detail-article page-card" });
  var head = el("header");
  head.appendChild(el("p", { class: "dc-kicker" }, "CURATED / " + catLabel));
  head.appendChild(el("div", { class: "dc-flags" }, [
    el("span", { class: "src-badge" }, "官方策展"),
    el("span", { class: "type-chip" }, kindLabel(it.kind))
  ]));
  head.appendChild(heading("h1", it.title));
  if (it.summary) head.appendChild(el("p", { class: "dc-summary" }, it.summary));
  var metaLine = [];
  if (it.source) metaLine.push("出处 " + it.source);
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
  if (it.source) meta.appendChild(metaRow("出处", it.source));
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
      row.appendChild(el("span", { class: "pack-dl" }, bits || "下载"));
      packList.appendChild(row);
    });
    packSec.appendChild(packList);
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
  var primary = primaryOf(it);
  if (primary) {
    var a = el("a", {
      class: "btn btn-primary btn-block", href: primary.href, target: "_blank", rel: "noopener noreferrer", id: "resource-primary"
    }, primary.label);
    a.appendChild(svgIcon("ext", 14));
    railCard.appendChild(a);
  }
  railCard.appendChild(el("p", { class: "rail-note" }, "条目来自根站 data/links.js，由协会官方策展维护。"));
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
    var target = container.querySelector(".pack-row.is-target");
    if (target) {
      var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setTimeout(function () {
        try { target.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" }); }
        catch (_) { try { target.scrollIntoView(); } catch (__) { /* ignore */ } }
      }, 0);
    }
  }
  focusHeading();
}