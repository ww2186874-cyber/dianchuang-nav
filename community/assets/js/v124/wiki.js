// 电创导航 · 成员社区 前端模块：wiki（官方策展资源库）
// 数据只读 ../data/links.js 的 window.NAV_DATA；不发起 Supabase 请求、不接受成员上传。
import { clear, el, emptyBlock, heading, svgIcon } from "./base.js";
import { navCat, navData, navFind, navItemsOf, resolveOfficialUrl } from "./stores.js";
import { focusHeading, state, viewEl } from "./core.js";
import { resourceRow, kindLabel } from "./row.js";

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

function wikiHref(catId, q, recent, item) {
  var parts = [];
  if (catId) parts.push("cat=" + encodeURIComponent(catId));
  if (item) parts.push("item=" + encodeURIComponent(item));
  if (q) parts.push("q=" + encodeURIComponent(q));
  if (recent) parts.push("view=recent");
  return "#/wiki" + (parts.length ? "?" + parts.join("&") : "");
}

function queryFilter(q, count, selectedItem) {
  return el("div", { class: "wiki-toolbar" }, [
    el("span", { class: "query-label" }, q),
    el("span", { class: "wiki-total", id: "wiki-total" }, "共 " + count + " 条"),
    el("button", {
      class: "btn btn-ghost btn-sm", id: "wiki-search-clear", type: "button",
      onclick: function () {
        var href = wikiHref(state.routeParams.cat, "", state.routeParams.view === "recent", selectedItem);
        history.replaceState(null, "", href);
        state.routeParams.q = "";
        state.routeParams.item = selectedItem || "";
        clear(viewEl);
        renderWiki();
        document.getElementById("shell-search-trigger")?.focus({ preventScroll: true });
      }
    }, "清除搜索")
  ]);
}

function categoryCard(cat, q) {
  var rows = sortedEntries(cat, []);
  var count = rows.length;
  var card = el("section", {
    class: "wiki-category-card", "data-cat": cat.id, "aria-labelledby": "wiki-cat-" + cat.id
  }, [
    el("a", { class: "wiki-card-head wiki-category-link", href: wikiHref(cat.id, q), "data-cat": cat.id }, [
      el("span", { class: "wiki-card-icon", "aria-hidden": "true" }, svgIcon(CAT_ICON[cat.id] || "ext", 18)),
      el("h2", { id: "wiki-cat-" + cat.id }, cat.name),
      el("span", { class: "wiki-card-n", "aria-label": count + " 条资料" }, String(count)),
      svgIcon("arrow-right", 15)
    ]),
    cat.description ? el("p", { class: "wiki-card-desc" }, cat.description) : null
  ]);
  if (!q && rows.length) {
    card.appendChild(el("div", { class: "wiki-entry-list" }, rows.map(function (it) {
      return resourceRow(entryVM(cat, it), { preview: true });
    })));
  }
  return card;
}

function byUpdated(a, b) {
  var au = String(a.it.updated || ""), bu = String(b.it.updated || "");
  if (au !== bu) return au < bu ? 1 : -1;
  return String(a.it.title || "").localeCompare(String(b.it.title || ""), "zh");
}

function recentList(entries) {
  var rows = entries.slice().sort(byUpdated).slice(0, RECENT_LIMIT);
  var list = el("div", { class: "wiki-recent-list", id: "wiki-recent-list" });
  rows.forEach(function (entry) {
    var item = entry.it;
    list.appendChild(el("a", { class: "wiki-recent-item", href: "#/k/" + encodeURIComponent(item.id) }, [
      el("span", { class: "wiki-recent-kind" }, kindLabel(item.kind)),
      el("span", { class: "wiki-recent-title" }, item.title),
      el("span", { class: "wiki-recent-meta" }, [entry.cat.name, item.source, item.updated].filter(Boolean).join(" · "))
    ]));
  });
  if (!rows.length) list.appendChild(el("p", { class: "wiki-empty-line" }, "暂无更新"));
  return list;
}

function recentSection(list) {
  return el("section", { class: "wiki-recent", id: "wiki-recent", "aria-labelledby": "wiki-recent-title" }, [
    el("div", { class: "wiki-section-head" }, [
      el("h2", { id: "wiki-recent-title", tabindex: "-1" }, "最近更新"),
      el("span", { class: "wiki-section-note" }, "按更新时间")
    ]),
    list
  ]);
}

function wikiHome(q, tokens) {
  var entries = allEntries(tokens);
  var recent = state.routeParams.view === "recent";
  var cats = navData().categories.filter(function (cat) { return navItemsOf(cat.id).length > 0; });
  var grid = el("div", { class: "wiki-category-grid", id: "wiki-categories" },
    cats.length
      ? cats.map(function (cat) { return categoryCard(cat, q); })
      : emptyBlock({ title: "资源整理中", compact: true }));
  var results;
  if (q) {
    if (recent) entries.sort(byUpdated);
    results = el("section", { id: "wiki-query-results", "aria-label": "匹配资料" }, [
      queryFilter(q, entries.length)
    ]);
    entries.forEach(function (entry) {
      results.appendChild(resourceRow(entryVM(entry.cat, entry.it), { tokens: tokens }));
    });
    if (!entries.length) results.appendChild(emptyBlock({ title: "没有找到匹配内容", compact: true }));
  }
  var hero = el("section", { class: "wiki-hero", "aria-labelledby": "wiki-title" }, [
    el("div", { class: "wiki-hero-inner" }, [
      el("div", { class: "wiki-hero-top" }, [
        el("p", { class: "wiki-kicker" }, "CURATED / OFFICIAL")
      ]),
      el("h1", { id: "wiki-title", class: "wiki-title", tabindex: "-1", "data-autofocus": "true" }, HERO_TITLE),
      el("p", { class: "wiki-subtitle" }, HERO_SUB),
      el("div", { class: "wiki-hero-actions" }, [
        el("a", { class: "wiki-pill is-primary", href: "#/explore" }, "社区交流"),
        el("a", { class: "wiki-pill", href: "#/wiki?cat=tools" }, "官方工具"),
        el("a", { class: "wiki-pill", href: "#/wiki?view=recent" }, "最近更新")
      ])
    ])
  ]);
  var library = el("div", { class: "wiki-library" });
  if (q && !recent) library.appendChild(results);
  library.appendChild(grid);
  if (!q || recent) library.appendChild(recentSection(q ? results : recentList(entries)));
  return el("div", { class: "wiki-wrap" }, [hero, library]);
}

function categorySidebar(cat, rows, selected, q, recent) {
  var sidebar = el("aside", { class: "wiki-category-sidebar" }, [
    el("p", { class: "wiki-sidebar-title", id: "wiki-sidebar-title" }, cat.name)
  ]);
  if (rows.length) {
    var links = rows.map(function (it) {
      return el("li", null, el("a", {
        class: "wiki-sidebar-link", href: wikiHref(cat.id, q, recent, it.id),
        "data-item": it.id, "aria-current": it === selected ? "page" : null
      }, it.title));
    });
    sidebar.appendChild(el("nav", { "aria-labelledby": "wiki-sidebar-title" },
      el("ul", { class: "wiki-sidebar-entries" }, links)));
  }
  return sidebar;
}

function wikiCategory(cat, q, tokens) {
  var rows = sortedEntries(cat, tokens);
  var requested = state.routeParams.item;
  var recent = state.routeParams.view === "recent";
  var selected = rows.find(function (it) { return it.id === requested; });
  if (requested && !selected) {
    history.replaceState(null, "", wikiHref(cat.id, q, recent));
    state.routeParams.item = "";
  }
  if (!selected) selected = rows[0];
  var content = el("div", { class: "wiki-category-content" }, [
    el("nav", { class: "wiki-breadcrumb", "aria-label": "面包屑" }, [
      el("a", { href: wikiHref("", q) }, "资源库"),
      el("span", { "aria-hidden": "true" }, "/"),
      el("span", null, cat.name)
    ]),
    q ? queryFilter(q, rows.length, selected && selected.id) : null
  ]);
  if (selected) {
    var shareHref = wikiHref(cat.id, q, recent, selected.id);
    var actions = el("div", { class: "wiki-doc-actions" }, [primaryButton(selected), copyLinkButton(shareHref)]);
    var article = wikiDocArticle(cat, selected, "", actions);
    article.dataset.item = selected.id;
    content.appendChild(article);
  } else {
    content.appendChild(heading("h1", cat.name));
    content.appendChild(emptyBlock({
      title: q ? "没有找到匹配内容" : "暂无资料",
      text: q ? "" : cat.empty, compact: true
    }));
  }
  document.title = [selected && selected.title, cat.name, "资源库", "电创导航"].filter(Boolean).join(" · ");
  return el("div", { class: "wiki-category-layout" }, [categorySidebar(cat, rows, selected, q, recent), content]);
}

export function renderWiki() {
  var q0 = String(state.routeParams.q || "").slice(0, 60);
  var tokens = tokensOf(q0);
  var cat = navCat(state.routeParams.cat);
  var content = cat ? wikiCategory(cat, q0, tokens) : wikiHome(q0, tokens);
  viewEl.appendChild(el("section", { class: "view view-in", id: cat ? "view-wiki-category" : "view-wiki" },
    el("div", { class: "container" }, content)));
  var recent = !cat && state.routeParams.view === "recent" ? content.querySelector("#wiki-recent") : null;
  if (recent) {
    recent.querySelector("h2").focus({ preventScroll: true });
    recent.scrollIntoView({ block: "start", behavior: "instant" });
  } else {
    focusHeading();
    window.scrollTo({ top: 0, behavior: "instant" });
  }
}

function wikiDocArticle(cat, it, packId, actions) {
  var catLabel = cat.name || "官方资料";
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
  if (actions) article.appendChild(actions);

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
      var row = el("a", { class: "pack-row" + (p.id === packId ? " is-target" : ""), href: p.url, target: "_blank", rel: "noopener noreferrer" });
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

  return article;
}

function primaryButton(it) {
  var primary = primaryOf(it);
  if (!primary) return null;
  return el("a", {
    class: "btn btn-primary btn-block", href: primary.href, target: "_blank",
    rel: "noopener noreferrer", id: "resource-primary"
  }, [primary.label, svgIcon("ext", 14)]);
}

function copyLinkButton(shareHref) {
  var copy = el("button", { class: "copy-link", type: "button", id: "resource-copy-link" }, "复制本页链接");
  copy.insertBefore(svgIcon("copy", 14), copy.firstChild);
  copy.addEventListener("click", function () {
    var text = shareHref ? new URL(shareHref, location.href).href : location.href;
    function done() {
      copy.lastChild.textContent = "已复制";
      copy.classList.add("is-done");
      setTimeout(function () { copy.lastChild.textContent = "复制本页链接"; copy.classList.remove("is-done"); }, 2400);
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, function () { copy.lastChild.textContent = "复制失败，请手动复制地址栏"; });
    else copy.lastChild.textContent = "复制失败，请手动复制地址栏";
  });
  return copy;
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
      text: "链接可能已失效，或该条目已下架。",
      actions: [el("a", { class: "btn btn-ghost btn-sm", href: "#/wiki" }, "返回资源库")]
    }));
    viewEl.appendChild(container);
    focusHeading();
    return;
  }

  var article = wikiDocArticle(found.cat, found.item, found.packId);
  var rail = el("aside", { class: "detail-rail", "aria-label": "资料链接与信息" },
    el("div", { class: "rail-card" }, [
      el("p", { class: "rail-kicker" }, "资料链接"),
      primaryButton(found.item),
      el("p", { class: "rail-note" }, (found.item.source ? "资料出处：" + found.item.source : "协会官方策展维护。")),
      copyLinkButton()
    ]));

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
