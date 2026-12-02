// 电创导航 · 成员社区 前端模块：profile（拆分 R11）
// 由 assets/app.js 逐字迁出（仅去掉原 IIFE 的两空格缩进，语句与注释文本不变）。
// 依赖方向见 docs/contracts/app-modules.md（由终验收尾轮建立）。
// 相对 import 一律带 .js；除 main 外不发起监听/启动等顶层副作用。
import { DIFF_LABEL, POST_STATUS_LABEL, appendChildren, card, clear, commentCountChip, createLoadMoreController, el, emptyBlock, feedTypeBadge, firstLineOf, fmtBytes, fmtDate, fmtRelativeDate, heading, hostNote, isHttps, modelGlyphNode, otherGlyphNode, safeLink, svgIcon, teaserOf, toolGlyphNode } from "./base.js";
import { avatarNode, imageUrlFor } from "./upload.js";
import { resourceRow } from "./row.js";
import { invalidateExplore, invalidateWiki, noteProfileSource } from "./stores.js";
import { Api, dlg, errorBox, focusHeading, guardApprovedForContent, makeField, maybeHandleAuthError, navigate, onRoute, openConfirmDialog, openDialog, openPublishEntry, renderNav, setLoginNotice, setPendingRoute, setProfile, setProfileStatusHint, state, toast, viewEl } from "./core.js";
import { avatarEditor } from "./media.js";

/* 申请表单卡（未获批用户从 #/me 进入） */
/* S107：成员主页两处「加载更多」控制器（作品面板 / 资源分享面板）。模块私有，重绘前 dispose、
   路由离开由 main 的 onRouteLeave 调 disposeProfileLoadMore()。 */
var profileWorksMore = null;
var profileShareMore = null;
function disposeWorksMore() {
  if (!profileWorksMore) return;
  profileWorksMore.dispose();
  profileWorksMore = null;
}
function disposeShareMore() {
  if (!profileShareMore) return;
  profileShareMore.dispose();
  profileShareMore = null;
}
export function disposeProfileLoadMore() {
  disposeWorksMore();
  disposeShareMore();
}

/* ══════════ S100 申诉入口（owner 被隐藏内容） ══════════ */
export function openAppealDialog(targetType, targetId, trigger) {
  var errSlot = el("div", null);
  var reason = makeField({
    id: "appeal-reason", label: "申诉理由", textarea: true, rows: 4,
    maxlength: 500, required: true, autocomplete: "off"
  });
  var cancel = el("button", {
    class: "btn btn-ghost", type: "button",
    onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
  }, "取消");
  var ok = el("button", { class: "btn btn-primary", type: "button" }, "提交申诉");
  ok.addEventListener("click", async function () {
    var text = reason.getValue().trim();
    if (!text) { reason.setError("必须填写申诉理由。"); reason.input.focus(); return; }
    if (text.length > 500) { reason.setError("申诉理由不能超过 500 字。"); reason.input.focus(); return; }
    reason.setError("");
    ok.disabled = true; cancel.disabled = true; ok.textContent = "提交中…";
    var r = await Api.appealCreate(targetType, targetId, text);
    if (r.ok) {
      try { dlg.close(); } catch (_) { /* ignore */ }
      toast("已提交申诉");
      return;
    }
    ok.disabled = false; cancel.disabled = false; ok.textContent = "提交申诉";
    if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
    clear(errSlot);
    errSlot.appendChild(errorBox(r.error));
  });
  openDialog("申诉", [reason.root, errSlot], [cancel, ok], trigger);
}
/* ══════════ 视图：成员公开主页（08 开放头部 + 目录页） ══════════ */
/* 公开主页（契约 prototype-integration P1）：只渲染 profiles 公开列 + published 帖；
 * 不读 profile_private，不显示真名/学号/邮箱；无字段就整块不渲染，不用占位填充。 */
export function memberAvatar(nickname) {
  var ch = (nickname || "?").trim().charAt(0).toUpperCase() || "?";
  return el("span", { class: "member-avatar", "aria-hidden": "true" }, ch);
}
export function profileMetaRow(label, value) {
  var div = el("div");
  div.appendChild(el("i", null, label));
  div.appendChild(el("b", null, value));
  return div;
}

/* 主页行内动作（owner）：确认弹窗保留；成功后整页重取数据 */
export function ownerPublish(p) {
  openConfirmDialog({
    title: "发布内容", okLabel: "确认发布",
    body: [el("p", null, "发布后「" + p.title + "」立即公开，无预审；管理员可事后隐藏。")],
    onRun: function () { return Api.postMutation(p.id, "publish"); },
    onSuccess: function () { invalidateExplore(); invalidateWiki(); toast("已发布，内容已公开"); onRoute(); },
    onConflict: function () { onRoute(); }
  });
}

export function ownerWithdraw(p) {
  openConfirmDialog({
    title: "撤回内容", okLabel: "确认撤回", okClass: "btn-danger",
    body: [el("p", null, "撤回后「" + p.title + "」回到草稿并取消精选，不再公开。")],
    onRun: function () { return Api.postMutation(p.id, "withdraw"); },
    onSuccess: function () { invalidateExplore(); invalidateWiki(); toast("已撤回为草稿"); onRoute(); },
    onConflict: function () { onRoute(); }
  });
}

export function ownerDelete(p) {
  openConfirmDialog({
    title: "删除", okLabel: "删除", okClass: "btn-danger",
    body: [el("p", null, "确定删除「" + p.title + "」？删除后不可恢复。")],
    onRun: function () { return Api.callFunction("post-delete", { post_id: p.id }); },
    onSuccess: function () { invalidateExplore(); invalidateWiki(); toast("已删除"); onRoute(); }
  });
}

export async function renderUser() {
  var id = state.routeParams.id;
  var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在加载成员主页…"]);
  appendChildren(viewEl, [el("section", { class: "view view-in", id: "view-profile" }, el("div", { class: "container" }, loadSlot))]);
  focusHeading();
  var profP = Api.getPublicProfile(id);
  var pr = await profP;
  if (state.route !== "/u" || state.routeParams.id !== id) return;
  if (!pr.ok) {
    clear(viewEl);
    viewEl.appendChild(el("section", { class: "view view-in", id: "view-profile" }, el("div", { class: "container" }, errorBox(pr.error, function () { onRoute(); }))));
    return;
  }
  var p = pr.data;
  var ownAccount = !!(state.user && state.user.id === id);
  if (!p || p.status !== "approved") {
    /* 统一不可用：不区分不存在/未获批/已停用，也不透露他人状态；仅本人多一条自查入口。 */
    clear(viewEl);
    var nfWrap = el("div", { class: "container" });
    var nfCard = el("div", { class: "page-card profile-header-card" });
    nfCard.appendChild(emptyBlock({
      icon: "inbox", title: "该成员主页不可访问",
      text: "可能不存在，或该账号当前未公开。公开主页只展示已获批成员主动公开的资料。",
      actions: [el("a", { class: "btn btn-ghost btn-sm", href: "#/explore" }, "浏览公开内容")]
    }));
    if (ownAccount) {
      nfCard.appendChild(el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost btn-sm", href: "#/status" }, "我的状态")));
    }
    nfWrap.appendChild(nfCard);
    viewEl.appendChild(el("section", { class: "view view-in", id: "view-profile" }, nfWrap));
    return;
  }
  /* S94：服务端分页 + 服务端计数 —— 首屏只取第一页，计数走 RPC 矩阵，与总条数无关。 */
  var workTypes = ["board", "driver", "model", "tool", "other"];
  var worksP = ownAccount
    ? Api.listMyPostsPage({ limit: 30, types: workTypes })
    : Api.listPublishedPage({ authorId: id, limit: 20, types: workTypes });
  var routesP = ownAccount
    ? Api.listMyPostsPage({ limit: 10, types: ["route"] })
    : Api.listPublishedPage({ authorId: id, limit: 10, types: ["route"] });
  var sitesP = ownAccount
    ? Api.listMyPostsPage({ limit: 10, types: ["site"] })
    : Api.listPublishedPage({ authorId: id, limit: 10, types: ["site"] });
  var countsP = ownAccount ? Api.myPostCounts() : Api.publishedTypeCounts({ authorId: id });
  var fetched = await Promise.all([worksP, routesP, sitesP, countsP]);
  if (state.route !== "/u" || state.routeParams.id !== id) return;
  var worksR = fetched[0], routesR = fetched[1], sitesR = fetched[2], countsR = fetched[3];
  var workRows = worksR.ok ? worksR.data.rows : [];
  var routeRows = routesR.ok ? routesR.data.rows : [];
  var siteRows = sitesR.ok ? sitesR.data.rows : [];
  var pageState = {
    works: { cursor: worksR.ok ? worksR.data.cursor : null, hasMore: worksR.ok ? worksR.data.has_more : false, loading: false },
    routes: { cursor: routesR.ok ? routesR.data.cursor : null, hasMore: routesR.ok ? routesR.data.has_more : false, loading: false },
    sites: { cursor: sitesR.ok ? sitesR.data.cursor : null, hasMore: sitesR.ok ? sitesR.data.has_more : false, loading: false }
  };
  /* 服务端计数：owner 为 [status][type] 矩阵；公开为 {type: n}（S91 口径：状态∩类型，全部=Σ类型） */
  var serverCounts = { owner: ownAccount, byStatus: {}, byType: {} };
  if (countsR.ok) {
    if (ownAccount) {
      (Array.isArray(countsR.data) ? countsR.data : []).forEach(function (row) {
        if (!row || !row.status || !row.type) return;
        if (!serverCounts.byStatus[row.status]) serverCounts.byStatus[row.status] = {};
        serverCounts.byStatus[row.status][row.type] = Number(row.n) || 0;
      });
    } else {
      serverCounts.byType = countsR.data || {};
    }
  }
  var nick = (p.nickname && String(p.nickname).trim()) || "成员";
  /* ── 数据模型（S91）：主行 6 类型只统计「作品」5 类；路线/站点进资源分享面板 ── */
  var WORK_TYPES = ["board", "driver", "model", "tool", "other"];
  var TAB_TYPES = {
    boards: ["board"], drivers: ["driver"], models: ["model"], tools: ["tool"], others: ["other"]
  };
  var STATUS_KEYS = ["published", "draft", "hidden"];
  var MAIN_TAB_KEYS = ["all", "boards", "drivers", "models", "tools", "others"];
  var TABS = [
    { key: "all", label: "全部" },
    { key: "boards", label: "板卡" },
    { key: "drivers", label: "驱动" },
    { key: "models", label: "模型" },
    { key: "tools", label: "工具" },
    { key: "others", label: "其他" }
  ];
  function isWorkType(t) { return WORK_TYPES.indexOf(t) >= 0; }
  function byUpdatedDesc(a, b) {
    return String(b.updated_at || b.published_at || "").localeCompare(String(a.updated_at || a.published_at || ""));
  }
  /* 公开视角 = 公开列表（已发布）；owner = 本人全量，按状态分组（行来自服务端分页） */
  var publishedWorks = [], draftWorks = [], hiddenWorks = [], shareRoutes = [], shareSites = [];
  function rebuildLists() {
    publishedWorks = (ownAccount
      ? workRows.filter(function (x) { return x.status === "published"; })
      : workRows.slice())
      .filter(function (x) { return isWorkType(x.type); }).slice().sort(byUpdatedDesc);
    draftWorks = ownAccount
      ? workRows.filter(function (x) { return x.status === "draft" && isWorkType(x.type); }).slice().sort(byUpdatedDesc) : [];
    hiddenWorks = ownAccount
      ? workRows.filter(function (x) { return x.status === "hidden" && isWorkType(x.type); }).slice().sort(byUpdatedDesc) : [];
    shareRoutes = routeRows.slice().sort(byUpdatedDesc);
    shareSites = siteRows.slice().sort(byUpdatedDesc);
  }
  rebuildLists();
  function statusWorks(status) {
    if (!ownAccount) return publishedWorks;
    return status === "draft" ? draftWorks : status === "hidden" ? hiddenWorks : publishedWorks;
  }
  function tabTypes(key) { return key === "all" ? WORK_TYPES : (TAB_TYPES[key] || []); }
  /* 计数：服务端矩阵（状态 ∩ 类型；「全部」= Σ 五个类型），与已加载行数无关 */
  function countFor(key, status) {
    var types = tabTypes(key);
    var total = 0;
    types.forEach(function (t) {
      total += ownAccount
        ? (((serverCounts.byStatus[status] || {})[t]) || 0)
        : (serverCounts.byType[t] || 0);
    });
    return total;
  }
  /* 当前面板的行仍按已加载页过滤（分页推进由「加载更多」负责） */
  function listFor(key, status) {
    var types = tabTypes(key);
    return statusWorks(status).filter(function (x) { return types.indexOf(x.type) >= 0; });
  }
  /* 旧深链（S111 起）：?tab=works|share 为内容区两个平级 tab（默认 works）；
     ?tab=all|boards|drivers|models|tools|others 仍表示「作品」tab 内的类型；
     ?tab=drafts → 作品 tab + 草稿状态（owner）；?tab=routes|sites → 资源分享 tab 并定位面板。 */
  var wantedTab = state.routeParams.tab || "";
  var wantedStatus = state.routeParams.status || "";
  var contentTab = "works";
  var focusShare = false;
  if (wantedTab === "share") { contentTab = "share"; wantedTab = ""; }
  else if (wantedTab === "routes" || wantedTab === "sites") { contentTab = "share"; focusShare = true; wantedTab = ""; }
  else if (wantedTab === "works") wantedTab = "";
  else if (wantedTab === "drafts") { wantedTab = "all"; if (ownAccount) wantedStatus = "draft"; }
  if (MAIN_TAB_KEYS.indexOf(wantedTab) < 0) wantedTab = "all";
  if (!ownAccount || STATUS_KEYS.indexOf(wantedStatus) < 0) wantedStatus = "published";
  var curTab = wantedTab;
  var curStatus = wantedStatus;
  var curContent = contentTab;

  clear(viewEl);
  var container = el("div", { class: "container" });
  var wrap = el("div", { class: "profile-wrap" });
  var headerCard = el("div", { class: "page-card profile-header-card" });

  var head = el("header", { class: "member-head" });
  var topRow = el("div", { class: "member-top" });
  var idBox = el("div", { class: "member-id" });
  idBox.appendChild(avatarNode(p.avatar_attachment_id, "member-avatar", nick));
  var main = el("div", { class: "member-main" });
  /* 身份行：昵称 + 徽章（独立节点，gap 8），读屏不连读 */
  var nameRow = el("div", { class: "member-name-row" });
  var name = heading("h1", nick);
  name.className = "member-name";
  name.id = "profile-title";
  nameRow.appendChild(name);
  nameRow.appendChild(el("span", {
    class: "member-badge" + (ownAccount ? " is-owner" : "")
  }, ownAccount ? "已获批" : "成员"));
  main.appendChild(nameRow);
  if (p.bio) main.appendChild(el("p", { class: "member-bio" }, String(p.bio)));
  /* meta 单行：方向 · 加入年 · 作品主页（owner 与公开同口径，有 homepage_url 才渲染） */
  var metaBits = [];
  if (p.direction) metaBits.push(el("span", { class: "member-meta-item is-direction" }, String(p.direction)));
  var joined = p.created_at ? String(p.created_at).slice(0, 4) : "";
  if (joined) metaBits.push(el("span", { class: "member-meta-item member-joined" }, joined + " 年加入"));
  if (p.homepage_url) {
    if (isHttps(p.homepage_url)) {
      var hpLink = safeLink(p.homepage_url, "作品主页");
      hpLink.className = "member-meta-item member-meta-link";
      hpLink.id = "member-site";
      metaBits.push(hpLink);
    } else {
      metaBits.push(el("span", { class: "member-meta-item is-disabled" }, "作品主页不可用"));
    }
  }
  if (metaBits.length) {
    var metaRow = el("div", { class: "member-meta", id: "member-meta" });
    metaBits.forEach(function (node, i) {
      if (i) metaRow.appendChild(el("span", { class: "member-meta-sep", "aria-hidden": "true" }, "·"));
      metaRow.appendChild(node);
    });
    main.appendChild(metaRow);
  }
  idBox.appendChild(main);
  topRow.appendChild(idBox);

  /* 身份行右端唯一主操作（owner）；公开视角无操作按钮 */
  var aside = el("div", { class: "member-aside", id: "member-aside" });
  if (ownAccount) {
    aside.appendChild(el("button", { class: "btn btn-ghost btn-sm", type: "button", id: "owner-edit", onclick: openProfileDialog }, "编辑资料"));
  }
  if (aside.childNodes.length) topRow.appendChild(aside);
  head.appendChild(topRow);

  /* 统计带：作品 / 草稿（owner）/ 已用空间（owner，读取失败降级「暂不可用」） */
  var stats = el("div", { class: "member-stats", id: "member-stats" });
  function statCell(key, label, value, extraCls) {
    return el("div", { class: "member-stat" + (extraCls ? " " + extraCls : ""), "data-stat": key }, [
      el("span", { class: "member-stat-n" + (key === "quota" ? "" : ""), id: key === "quota" ? "owner-quota-n" : null }, String(value)),
      el("span", { class: "member-stat-l" }, label)
    ]);
  }
  stats.appendChild(statCell("works", "作品", publishedWorks.length));
  if (ownAccount) {
    stats.appendChild(statCell("drafts", "草稿", draftWorks.length));
    stats.appendChild(el("div", { class: "member-stat", "data-stat": "quota", id: "owner-quota" }, [
      el("span", { class: "member-stat-n is-loading", id: "owner-quota-n", "aria-live": "polite" }, "读取中…"),
      el("span", { class: "member-stat-l" }, "已用空间")
    ]));
    Api.getMyQuota().then(function (r) {
      var n = document.getElementById("owner-quota-n");
      if (!n) return;
      n.classList.remove("is-loading");
      if (r.ok && r.data) {
        n.textContent = fmtBytes(r.data.used);
        n.title = "已用空间 " + fmtBytes(r.data.used) + " / " + fmtBytes(r.data.limit);
      } else {
        n.textContent = "暂不可用";
        n.classList.add("is-fallback");
      }
    });
  }
  head.appendChild(stats);
  headerCard.appendChild(head);
  wrap.appendChild(headerCard);

  /* ── S111：内容区两个平级 tab「作品 / 资源分享」；各自独立加载更多控制器（切走 dispose 旧、切回重建） ── */
  var CONTENT_TABS = [
    { key: "works", label: "作品", panel: "profile-works-pane" },
    { key: "share", label: "资源分享", panel: "profile-share-pane" }
  ];
  var contentTabsRow = el("div", { class: "profile-tabs-row", id: "profile-content-tabs-row" });
  var contentTablist = el("div", { class: "profile-tabs", id: "profile-content-tabs", role: "tablist", "aria-label": "主页内容" });
  var contentButtons = {}, contentCountNodes = {};
  CONTENT_TABS.forEach(function (t) {
    var b = el("button", {
      class: "profile-tab", type: "button", role: "tab",
      id: "profile-content-tab-" + t.key, "data-content-tab": t.key,
      "aria-controls": t.panel
    }, t.label);
    var n = el("span", { class: "tab-n", id: "profile-content-count-" + t.key }, "0");
    b.appendChild(n);
    contentCountNodes[t.key] = n;
    b.addEventListener("click", function () { selectContentTab(t.key); });
    contentButtons[t.key] = b;
    contentTablist.appendChild(b);
  });
  contentTabsRow.appendChild(contentTablist);
  contentTablist.addEventListener("keydown", function (ev) {
    var idx = -1;
    CONTENT_TABS.forEach(function (t, i) { if (t.key === curContent) idx = i; });
    var next = -1;
    if (ev.key === "ArrowRight") next = Math.min(CONTENT_TABS.length - 1, idx + 1);
    else if (ev.key === "ArrowLeft") next = Math.max(0, idx - 1);
    else if (ev.key === "Home") next = 0;
    else if (ev.key === "End") next = CONTENT_TABS.length - 1;
    if (next < 0 || next === idx) return;
    ev.preventDefault();
    selectContentTab(CONTENT_TABS[next].key);
    contentButtons[CONTENT_TABS[next].key].focus();
  });

  /* ── 主行 6 类型（溢出 >8 时收进「更多」）+ owner 专属状态 segmented ── */
  var MAX_VISIBLE_TABS = 8;
  var visibleTabs = TABS.length > MAX_VISIBLE_TABS ? TABS.slice(0, MAX_VISIBLE_TABS - 1) : TABS;
  var overflowTabs = TABS.length > MAX_VISIBLE_TABS ? TABS.slice(MAX_VISIBLE_TABS - 1) : [];
  var tabsRow = el("div", { class: "profile-tabs-row", id: "profile-tabs-row" });
  var tablist = el("div", { class: "profile-tabs", id: "profile-tabs", role: "tablist", "aria-label": "成员作品类型" });
  var panel = el("div", { class: "profile-panel", id: "profile-panel", role: "tabpanel" });
  var worksPane = el("div", { id: "profile-works-pane", role: "tabpanel", "aria-labelledby": "profile-content-tab-works" });
  var buttons = {};
  var countNodes = {};
  function tabButton(t, inMenu) {
    var b = el("button", {
      class: "profile-tab", type: "button", role: inMenu ? "menuitemradio" : "tab",
      id: inMenu ? "profile-tab-menu-" + t.key : "profile-tab-" + t.key,
      "data-tab": t.key
    }, t.label);
    if (!inMenu) b.setAttribute("aria-controls", "profile-panel");
    var n = el("span", { class: "tab-n" }, "0");
    b.appendChild(n);
    countNodes[t.key] = n;
    b.addEventListener("click", function () {
      selectTab(t.key);
      /* 「更多」里的项选完收起菜单并把焦点还给触发按钮 */
      if (inMenu && moreMenu && moreBtn) {
        moreMenu.hidden = true;
        moreBtn.setAttribute("aria-expanded", "false");
        moreBtn.focus();
      }
    });
    return b;
  }
  visibleTabs.forEach(function (t) { buttons[t.key] = tabButton(t, false); tablist.appendChild(buttons[t.key]); });
  var moreBtn = null, moreMenu = null, moreWrap = null;
  if (overflowTabs.length) {
    /* priority+：前 7 个常显，尾部收进「更多」；选中项被折叠时按钮高亮并显示其名称 */
    moreWrap = el("div", { class: "tabs-more", id: "tabs-more" });
    moreBtn = el("button", {
      class: "profile-tab tabs-more-btn", type: "button", id: "tabs-more-btn",
      "aria-haspopup": "menu", "aria-expanded": "false"
    }, "更多");
    moreMenu = el("div", { class: "tabs-more-menu", role: "menu", id: "tabs-more-menu", hidden: true });
    overflowTabs.forEach(function (t) { moreMenu.appendChild(tabButton(t, true)); });
    moreBtn.addEventListener("click", function () {
      var open = moreMenu.hidden;
      moreMenu.hidden = !open;
      moreBtn.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) { var first = moreMenu.querySelector('[role="menuitemradio"]'); if (first) first.focus(); }
    });
    moreWrap.appendChild(moreBtn);
    moreWrap.appendChild(moreMenu);
  }
  tabsRow.appendChild(tablist);
  if (moreWrap) tabsRow.appendChild(moreWrap);
  /* 360 兜底：可点击箭头把类型行向右滚一屏 */
  var tabsArrow = el("button", {
    class: "tabs-arrow", type: "button", id: "tabs-arrow", "aria-label": "向右滚动类型", tabindex: "-1", hidden: true
  }, "→");
  tabsArrow.addEventListener("click", function () {
    var max = tablist.scrollWidth - tablist.clientWidth;
    if (max > 0) tablist.scrollLeft = Math.min(max, tablist.scrollLeft + Math.round(tablist.clientWidth * 0.8));
  });
  tabsRow.appendChild(tabsArrow);
  function syncTabsArrow() {
    var max = tablist.scrollWidth - tablist.clientWidth;
    tabsArrow.hidden = max <= 4 || tablist.scrollLeft >= max - 4;
    tabsRow.classList.toggle("is-scrollable", max > 4);
  }
  tablist.addEventListener("scroll", syncTabsArrow, { passive: true });

  /* owner 专属状态 segmented（radiogroup 语义）：计数 = 当前主行类型 ∩ 该状态 */
  var toolbar = null, segButtons = {}, segCountNodes = {};
  if (ownAccount) {
    toolbar = el("div", { class: "profile-toolbar", id: "profile-toolbar" });
    var seg = el("div", { class: "status-seg", id: "status-seg", role: "radiogroup", "aria-label": "内容状态" });
    STATUS_KEYS.forEach(function (s) {
      var b = el("button", {
        class: "status-seg-btn", type: "button", role: "radio", "data-status": s,
        "aria-checked": s === curStatus ? "true" : "false", tabindex: s === curStatus ? "0" : "-1"
      }, POST_STATUS_LABEL[s] || s);
      var n = el("span", { class: "seg-n" }, "0");
      b.appendChild(n);
      segCountNodes[s] = n;
      segButtons[s] = b;
      b.addEventListener("click", function () { selectStatus(s); });
      seg.appendChild(b);
    });
    toolbar.appendChild(seg);
  }

  /* 资源分享面板（S111：作为内容 tab 的一页；路线 / 站点两组保持原分组与追加口径） */
  var resPanel = el("section", { class: "res-share", id: "res-share", role: "tabpanel", "aria-labelledby": "profile-content-tab-share" });
  var resBody = el("div", { class: "res-share-body", id: "res-share-body" });
  resPanel.appendChild(resBody);

  worksPane.appendChild(tabsRow);
  if (toolbar) worksPane.appendChild(toolbar);
  worksPane.appendChild(panel);
  var contentCard = el("div", { class: "page-card profile-content-card" }, [contentTabsRow, worksPane, resPanel]);
  wrap.appendChild(contentCard);
  /* S111：从内容行进入详情时记下来源 tab 的 hash（详情页返回链一次性消费；不改导航基建） */
  contentCard.addEventListener("click", function (ev) {
    var n = ev.target;
    while (n && n !== contentCard) {
      if (n.tagName === "A" && String(n.getAttribute("href") || "").indexOf("#/p/") === 0) {
        noteProfileSource(hashFor());
        return;
      }
      n = n.parentNode;
    }
  });
  container.appendChild(wrap);
  viewEl.appendChild(el("section", { class: "view view-in", id: "view-profile" }, container));

  /* ── tab / 状态：aria + 计数 + hash 联动 ── */
  function syncTabAria() {
    TABS.forEach(function (t) {
      var on = t.key === curTab;
      var b = buttons[t.key];
      if (b) { b.setAttribute("aria-selected", on ? "true" : "false"); b.tabIndex = on ? 0 : -1; }
    });
    if (moreBtn) {
      var folded = overflowTabs.filter(function (t) { return t.key === curTab; })[0];
      moreBtn.classList.toggle("is-active", !!folded);
      moreBtn.textContent = folded ? "更多 · " + folded.label : "更多";
      moreBtn.setAttribute("aria-selected", folded ? "true" : "false");
    }
    if (ownAccount) {
      STATUS_KEYS.forEach(function (s) {
        var on = s === curStatus;
        segButtons[s].setAttribute("aria-checked", on ? "true" : "false");
        segButtons[s].tabIndex = on ? 0 : -1;
      });
    }
  }
  function syncCounts() {
    /* S94/S110：计数来自服务端矩阵（状态∩类型；全部=Σ类型），与已加载页数无关 */
    TABS.forEach(function (t) { if (countNodes[t.key]) countNodes[t.key].textContent = String(countFor(t.key, curStatus)); });
    if (ownAccount) STATUS_KEYS.forEach(function (s) { segCountNodes[s].textContent = String(countFor(curTab, s)); });
    /* S111：内容 tab 徽章 —— 作品 = 当前状态的五类合计；资源分享 = route+site 合计（都取服务端矩阵） */
    if (contentCountNodes.works) contentCountNodes.works.textContent = String(countFor("all", curStatus));
    if (contentCountNodes.share) contentCountNodes.share.textContent = String(shareCountTotal());
  }
  function syncContentAria() {
    CONTENT_TABS.forEach(function (t) {
      var on = t.key === curContent;
      var b = contentButtons[t.key];
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
    });
  }
  function syncContentPanes() {
    var shareOn = curContent === "share";
    worksPane.hidden = shareOn;
    resPanel.hidden = !shareOn;
  }
  /* 切内容 tab 把内容区拉回顶部：仅当页面已滚过内容卡顶边时回滚，避免在页首点击时把资料头挤出视口 */
  function scrollContentTop() {
    var top = Math.max(0, Math.round(contentCard.getBoundingClientRect().top + (window.scrollY || 0)));
    if ((window.scrollY || 0) <= top) return;
    try { window.scrollTo({ top: top, behavior: "instant" }); } catch (_) { try { window.scrollTo(0, top); } catch (__) { /* ignore */ } }
  }
  function selectContentTab(key) {
    if (key === curContent) return;
    curContent = key;
    syncContentAria();
    syncContentPanes();
    /* 各 tab 独立控制器：切走 dispose 旧、切回重建（S107 口径）；不触发整页 render（S105 红线） */
    if (curContent === "share") { disposeWorksMore(); renderShare(); }
    else { disposeShareMore(); renderMain(); }
    syncCounts();
    writeHash(true);
    /* 等这一帧布局落定再回顶（内容区换页后高度变化，立刻滚会被旧的滚动上限夹住） */
    var scrolled = false;
    function doScroll() { if (scrolled) return; scrolled = true; scrollContentTop(); }
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(doScroll);
    setTimeout(doScroll, 40);
  }
  /* 分页推进：作品面板与资源分享面板各自「加载更多」。
     行/零高哨兵/按钮/失败重试由 base.createLoadMoreController 统一管理（S107 接入）。 */
  /* S105：加载更多只追加新行，不重建面板 */
  var renderedWorkIds = {};
  function appendMoreWorks(newRows) {
    var list = panel.querySelector(".work-grid");
    if (!list) return;
    var types = tabTypes(curTab);
    newRows.forEach(function (w) {
      if (!w || renderedWorkIds[w.id]) return;
      if (types.indexOf(w.type) < 0) return;
      if (ownAccount && (w.status || "published") !== curStatus) return;
      renderedWorkIds[w.id] = true;
      list.appendChild(workRow(w));
    });
  }
  function loadMoreWorks(done) {
    var st = pageState.works;
    if (!st.hasMore || st.loading) { if (done) done(false); return; }
    st.loading = true;
    var p = ownAccount
      ? Api.listMyPostsPage({ limit: 30, types: workTypes, cursor: st.cursor })
      : Api.listPublishedPage({ authorId: id, limit: 20, types: workTypes, cursor: st.cursor });
    /* 失败口径：请求异常折成 ok:false 复位 loading，由控制器停自动 + 按钮「重试加载」 */
    p.catch(function () { return { ok: false }; }).then(function (r) {
      st.loading = false;
      if (!r.ok) { if (done) done(false); return; }
      workRows = workRows.concat(r.data.rows);
      st.cursor = r.data.cursor;
      st.hasMore = r.data.has_more;
      rebuildLists();
      appendMoreWorks(r.data.rows);
      if (done) done(true);
    });
  }
  function loadMoreShare(done) {
    var jobs = [], started = 0, failed = 0;
    function track(p) {
      started += 1;
      return p.catch(function () { return { ok: false }; }).then(function (r) {
        if (!r.ok) failed += 1;
        return r;
      });
    }
    if (pageState.routes.hasMore && !pageState.routes.loading) {
      pageState.routes.loading = true;
      var rq = ownAccount
        ? Api.listMyPostsPage({ limit: 10, types: ["route"], cursor: pageState.routes.cursor })
        : Api.listPublishedPage({ authorId: id, limit: 10, types: ["route"], cursor: pageState.routes.cursor });
      jobs.push(track(rq).then(function (r) {
        pageState.routes.loading = false;
        if (!r.ok) return;
        routeRows = routeRows.concat(r.data.rows);
        pageState.routes.cursor = r.data.cursor;
        pageState.routes.hasMore = r.data.has_more;
      }));
    }
    if (pageState.sites.hasMore && !pageState.sites.loading) {
      pageState.sites.loading = true;
      var sq = ownAccount
        ? Api.listMyPostsPage({ limit: 10, types: ["site"], cursor: pageState.sites.cursor })
        : Api.listPublishedPage({ authorId: id, limit: 10, types: ["site"], cursor: pageState.sites.cursor });
      jobs.push(track(sq).then(function (r) {
        pageState.sites.loading = false;
        if (!r.ok) return;
        siteRows = siteRows.concat(r.data.rows);
        pageState.sites.cursor = r.data.cursor;
        pageState.sites.hasMore = r.data.has_more;
      }));
    }
    /* 两侧都已在途/已无更多：不误报失败，交给控制器按 hasMore 收口 */
    if (!started) { if (done) done(true); return; }
    /* 真实结果：任一子请求失败即 ok=false（成功侧已推进游标，重试只补失败侧/下一页） */
    Promise.all(jobs).then(function () {
      rebuildLists();
      appendMoreShare();
      if (done) done(failed === 0);
    });
  }
  /* S105：资源分享面板同样只追加新行（more 行由控制器维护）。
     S107：去重改用视图内 id 集合 —— 公开主页的行没有 data-id（公开路线用 data-route、站点无 id 属性），
     原实现按 [data-id] 取 seen 对公开主页恒为空，会把已渲染的累计行重复追加。 */
  var renderedShareIds = {};
  function markShareIds() {
    shareRoutes.forEach(function (r) { renderedShareIds[r.id] = true; });
    shareSites.forEach(function (s) { renderedShareIds[s.id] = true; });
  }
  function appendMoreShare() {
    if (shareRoutes.length) {
      var rl = resBody.querySelector(".p-route-list");
      if (rl) {
        var i = rl.children.length;
        shareRoutes.forEach(function (r) {
          if (renderedShareIds[r.id]) return;
          renderedShareIds[r.id] = true;
          rl.appendChild(shareRow(r, true, i++));
        });
      }
    }
    if (shareSites.length) {
      var sl = resBody.querySelector(".p-work-list");
      if (sl) {
        shareSites.forEach(function (s) {
          if (renderedShareIds[s.id]) return;
          renderedShareIds[s.id] = true;
          sl.appendChild(shareRow(s, false, sl.children.length));
        });
      }
    }
  }
  /* S111：规范 hash —— 资源分享 tab 写 ?tab=share；作品 tab 沿用 ?tab=<类型> 旧形状（默认不写）。
     owner 的 status 参数两侧都保留，切回作品 tab 不丢筛选；内容 tab 切换用 pushState（可分享、可后退）。 */
  function hashFor() {
    var parts = [];
    if (curContent === "share") parts.push("tab=share");
    else if (curTab !== "all") parts.push("tab=" + encodeURIComponent(curTab));
    if (ownAccount && curStatus !== "published") parts.push("status=" + encodeURIComponent(curStatus));
    return "#/u/" + encodeURIComponent(id) + (parts.length ? "?" + parts.join("&") : "");
  }
  function writeHash(push) {
    var want = hashFor();
    if (location.hash === want) return;
    try { if (push) history.pushState(null, "", want); else history.replaceState(null, "", want); } catch (_) { /* ignore */ }
  }
  function renderMain() {
    disposeWorksMore();
    panel.setAttribute("aria-labelledby", "profile-tab-" + curTab);
    clear(panel);
    renderedWorkIds = {};
    var items = listFor(curTab, curStatus);
    items.forEach(function (w) { renderedWorkIds[w.id] = true; });
    var emptyText = curStatus === "draft" ? "还没有草稿" : curStatus === "hidden" ? "还没有隐藏内容" : "还没有作品";
    var glyph = curTab === "all" ? "board" : (TAB_TYPES[curTab] || ["board"])[0];
    renderWorkList(items, emptyText, glyph);
    /* S107：加载更多交给控制器（哨兵自动 + 按钮兜底）；无本页行或已到末页时 mount 不出行 */
    profileWorksMore = createLoadMoreController({
      host: panel,
      rowClass: "btn-row load-more-row",
      label: "加载更多作品",
      hasMore: function () { return !!(pageState.works.hasMore && listFor(curTab, curStatus).length); },
      load: function (done) { loadMoreWorks(done); }
    });
    profileWorksMore.mount();
  }
  function selectTab(key) {
    curTab = key;
    syncTabAria();
    syncCounts();
    renderMain();
    writeHash();
  }
  function selectStatus(status) {
    curStatus = status;
    syncTabAria();
    syncCounts();
    renderMain();
    writeHash();
  }
  /* 主行键盘：←/→/Home/End 移动并选中；「更多」菜单 ↑/↓/Home/End/Esc */
  tablist.addEventListener("keydown", function (ev) {
    var idx = -1;
    TABS.forEach(function (t, i) { if (t.key === curTab) idx = i; });
    var next = -1;
    if (ev.key === "ArrowRight") next = Math.min(TABS.length - 1, idx + 1);
    else if (ev.key === "ArrowLeft") next = Math.max(0, idx - 1);
    else if (ev.key === "Home") next = 0;
    else if (ev.key === "End") next = TABS.length - 1;
    if (next < 0 || next === idx) return;
    ev.preventDefault();
    var t = TABS[next];
    selectTab(t.key);
    if (buttons[t.key]) buttons[t.key].focus();
  });
  if (moreMenu) {
    moreMenu.addEventListener("keydown", function (ev) {
      var items = Array.prototype.slice.call(moreMenu.querySelectorAll('[role="menuitemradio"]'));
      var at = items.indexOf(document.activeElement);
      if (ev.key === "Escape") { moreMenu.hidden = true; moreBtn.setAttribute("aria-expanded", "false"); moreBtn.focus(); ev.preventDefault(); return; }
      var to = -1;
      if (ev.key === "ArrowDown") to = Math.min(items.length - 1, at + 1);
      else if (ev.key === "ArrowUp") to = Math.max(0, at - 1);
      else if (ev.key === "Home") to = 0;
      else if (ev.key === "End") to = items.length - 1;
      if (to >= 0) { ev.preventDefault(); items[to].focus(); }
    });
  }
  if (toolbar) {
    toolbar.addEventListener("keydown", function (ev) {
      var idx = STATUS_KEYS.indexOf(curStatus);
      var to = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") to = Math.min(STATUS_KEYS.length - 1, idx + 1);
      else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") to = Math.max(0, idx - 1);
      else if (ev.key === "Home") to = 0;
      else if (ev.key === "End") to = STATUS_KEYS.length - 1;
      if (to < 0 || to === idx) return;
      ev.preventDefault();
      selectStatus(STATUS_KEYS[to]);
      segButtons[STATUS_KEYS[to]].focus();
    });
  }
  function emptyP(text) { panel.appendChild(el("p", { class: "p-empty" }, text)); }

  function act(label, o) {
    o = o || {};
    var cls = "me-action" + (o.primary ? " is-primary" : "") + (o.danger ? " is-danger" : "");
    if (o.href) return el("a", { class: cls, href: o.href }, label);
    return el("button", { class: cls, type: "button", onclick: o.onclick }, label);
  }
  function statusChip(status) {
    return el("span", { class: "me-status owner-status" }, POST_STATUS_LABEL[status] || status);
  }
  function updatedNode(p) {
    var absTitle = "更新 " + fmtDate(p.updated_at) + (p.published_at ? " · 发布 " + fmtDate(p.published_at) : "");
    return el("span", { class: "me-updated", title: absTitle }, "更新 · " + fmtRelativeDate(p.updated_at || p.published_at));
  }
  function titleHref(p) {
    return p.status === "published"
      ? "#/p/" + encodeURIComponent(p.id)
      : "#/me/edit/" + encodeURIComponent(p.id);
  }
  function ownerActions(p) {
    var box = el("div", { class: "p-route-actions owner-actions" });
    box.appendChild(act("编辑", { href: "#/me/edit/" + encodeURIComponent(p.id) }));
    if (p.status === "published") {
      box.appendChild(act("撤回", { danger: true, onclick: function () { ownerWithdraw(p); } }));
      box.appendChild(act("删除", { danger: true, onclick: function () { ownerDelete(p); } }));
    } else if (p.status === "draft") {
      box.appendChild(act("发布", { primary: true, onclick: function () { ownerPublish(p); } }));
      box.appendChild(act("删除", { danger: true, onclick: function () { ownerDelete(p); } }));
    } else if (p.status === "hidden") {
      box.appendChild(act("申诉", { onclick: function () { openAppealDialog("post", p.id); } }));
      box.appendChild(act("删除", { danger: true, onclick: function () { ownerDelete(p); } }));
    }
    return box;
  }

  /* ── 统一作品行（owner / 公开共用） ── */
  var TYPE_GLYPH_CACHE = {};
  function typeGlyphNode(type, size) {
    var key = type + ":" + size;
    if (TYPE_GLYPH_CACHE[key]) return TYPE_GLYPH_CACHE[key].cloneNode(true);
    var node;
    if (type === "model") { node = modelGlyphNode(); node.setAttribute("width", String(size)); node.setAttribute("height", String(size)); }
    else if (type === "tool") node = toolGlyphNode(size);
    else if (type === "other") node = otherGlyphNode(size, 1.6);
    else node = svgIcon(type === "board" ? "chip" : type === "driver" ? "code" : "star", size);
    node.classList.add("row-glyph");
    TYPE_GLYPH_CACHE[key] = node;
    return node.cloneNode(true);
  }

  function workCoverNode(w) {
    var d = w.details || {};
    var ids = Array.isArray(d.image_ids) ? d.image_ids : [];
    var box = el("span", { class: "work-row-cover is-" + w.type });
    if (ids[0]) {
      var img = el("img", { class: "work-row-cover-img", alt: "", loading: "lazy" });
      imageUrlFor(ids[0]).then(function (url) {
        if (!url) { box.appendChild(typeGlyphNode(w.type, 36)); return; }
        img.src = url;
        box.appendChild(img);
      });
    } else {
      box.appendChild(typeGlyphNode(w.type, 36));
    }
    return box;
  }

  function ownerIconActions(w) {
    var box = el("div", { class: "work-row-actions" });
    function iconBtn(iconName, label, onClick, danger) {
      var b = el("button", {
        class: "icon-btn" + (danger ? " is-danger" : ""), type: "button",
        "aria-label": label, title: label
      }, svgIcon(iconName, 16));
      if (onClick) b.addEventListener("click", onClick);
      return b;
    }
    var edit = el("a", {
      class: "icon-btn", href: "#/me/edit/" + encodeURIComponent(w.id),
      "aria-label": "编辑", title: "编辑"
    }, svgIcon("edit", 16));
    box.appendChild(edit);
    if (w.status === "published") {
      box.appendChild(iconBtn("undo", "撤回", function () { ownerWithdraw(w); }, true));
      box.appendChild(iconBtn("x", "删除", function () { ownerDelete(w); }, true));
    } else if (w.status === "draft") {
      box.appendChild(iconBtn("check", "发布", function () { ownerPublish(w); }));
      box.appendChild(iconBtn("x", "删除", function () { ownerDelete(w); }, true));
    } else {
      box.appendChild(iconBtn("info", "申诉", function () { openAppealDialog("post", w.id); }));
      box.appendChild(iconBtn("x", "删除", function () { ownerDelete(w); }, true));
    }
    return box;
  }

  function workRow(w) {
    var row = el("div", {
      class: "work-row is-" + w.type, "data-id": w.id, "data-status": w.status || "",
      "data-type": w.type
    });
    row.appendChild(workCoverNode(w));
    var main = el("div", { class: "work-row-main" });
    var head = el("div", { class: "work-row-head" });
    var href = w.status === "published" || !ownAccount
      ? "#/p/" + encodeURIComponent(w.id)
      : "#/me/edit/" + encodeURIComponent(w.id);
    var title = el("a", { class: "work-row-title", href: href, title: w.title }, w.title);
    head.appendChild(title);
    if (w.is_featured) head.appendChild(el("span", { class: "type-chip" }, "精选"));
    main.appendChild(head);
    var teaser = teaserOf(w);
    if (teaser) main.appendChild(el("p", { class: "work-row-teaser" }, teaser));
    var meta = el("div", { class: "work-row-meta" });
    meta.appendChild(feedTypeBadge(w.type));
    if (ownAccount && w.status) meta.appendChild(statusChip(w.status));
    if (w.updated_at || w.published_at) meta.appendChild(updatedNode(w));
    main.appendChild(meta);
    row.appendChild(main);
    if (ownAccount) row.appendChild(ownerIconActions(w));
    return row;
  }

  function renderWorkList(items, emptyText, emptyType) {
    if (!items.length) { emptyState(emptyText, emptyType); return; }
    var list = el("div", { class: "work-grid" });
    items.forEach(function (w) { list.appendChild(workRow(w)); });
    panel.appendChild(list);
  }

  function emptyState(text, glyphType) {
    var box = el("div", { class: "p-empty is-centered" });
    box.appendChild(el("span", { class: "p-empty-glyph" }, typeGlyphNode(glyphType || "other", 48)));
    box.appendChild(el("p", { class: "p-empty-text" }, text));
    if (ownAccount) {
      box.appendChild(el("button", { class: "btn btn-primary btn-sm", type: "button", onclick: openPublishEntry }, "发布内容"));
    }
    panel.appendChild(box);
  }
  function rowHead(titleNode, actionsNode) {
    var head = el("div", { class: "p-row-head" });
    head.appendChild(titleNode);
    if (actionsNode) head.appendChild(actionsNode);
    return head;
  }
  function publicMeta(p) {
    var meta = el("div", { class: "p-route-meta" });
    var d = p.details || {};
    if (p.type === "route") {
      var tags = Array.isArray(d.tags) ? d.tags : [];
      if (tags.length) tags.slice(0, 3).forEach(function (t) { meta.appendChild(el("span", null, String(t))); });
      else if (d.difficulty) meta.appendChild(el("span", null, "难度 · " + (DIFF_LABEL[d.difficulty] || d.difficulty)));
      if (Array.isArray(d.stages) && d.stages.length) meta.appendChild(el("span", null, d.stages.length + " 个阶段"));
      if (d.weeks) meta.appendChild(el("span", null, d.weeks + " 周"));
    }
    if (p.type === "site") {
      [d.site_name || "", hostNote(d.site_url)].filter(Boolean).forEach(function (x) { meta.appendChild(el("span", null, x)); });
    }
    var t = p.updated_at || p.published_at;
    if (t) meta.appendChild(el("span", { class: "me-updated", title: "更新 " + fmtDate(t) }, "更新 · " + fmtRelativeDate(t)));
    meta.appendChild(commentCountChip(p));
    return meta;
  }
  function ownerMeta(p) {
    var meta = el("div", { class: "p-route-meta" });
    meta.appendChild(statusChip(p.status));
    if (p.updated_at || p.published_at) meta.appendChild(updatedNode(p));
    return meta;
  }

  /* S110：资源分享行改用共享 row.js（契约 §3.5；行 DOM 统一 .res-row，容器仍 .p-route-list/.p-work-list） */
  function shareVM(r, isRoute) {
    return {
      kind: isRoute ? "route" : "member-site",
      id: r.id, title: r.title, summary: r.summary,
      href: titleHref(r),
      author: r.author || { id: "", nickname: nick },
      publishedAt: r.published_at, updatedAt: r.updated_at,
      details: r.details || {},
      isFeatured: !!r.is_featured, commentCount: r.comment_count
    };
  }
  function shareRow(r, isRoute, i) {
    return resourceRow(shareVM(r, isRoute), (ownAccount ? { index: i, actions: [ownerActions(r)] } : { index: i }));
  }
  /* ── 资源分享面板（路线 + 站点）：独立于类型 tab，不随切换隐藏 ── */
  function renderShare() {
    disposeShareMore();
    clear(resBody);
    renderedShareIds = {};
    var shown = 0;
    if (shareRoutes.length) {
      resBody.appendChild(el("h3", { class: "res-share-sub" }, "学习路线"));
      var rl = el("div", { class: "p-route-list" });
      shareRoutes.forEach(function (r, i) { rl.appendChild(shareRow(r, true, i)); });
      resBody.appendChild(rl);
      shown += shareRoutes.length;
    }
    if (shareSites.length) {
      resBody.appendChild(el("h3", { class: "res-share-sub" }, "网站推荐"));
      var sl = el("div", { class: "p-work-list" });
      shareSites.forEach(function (s) { sl.appendChild(shareRow(s, false, sl.children.length)); });
      resBody.appendChild(sl);
      shown += shareSites.length;
    }
    if (!shown) resBody.appendChild(el("p", { class: "p-empty" }, "还没有资源分享"));
    markShareIds();
    /* S107：资源分享「加载更多」同控制器；两路子请求任一失败即 ok=false（控制器停自动 + 重试） */
    profileShareMore = createLoadMoreController({
      host: resBody,
      rowClass: "btn-row load-more-row",
      label: "加载更多资源",
      hasMore: function () { return (pageState.routes.hasMore || pageState.sites.hasMore) && !!(shareRoutes.length || shareSites.length); },
      load: function (done) { loadMoreShare(done); }
    });
    profileShareMore.mount();
  }
  /* 资源分享计数：owner 为三状态之和；公开为已发布（服务端矩阵，与已加载行数无关） */
  function shareCountTotal() {
    if (!ownAccount) return (serverCounts.byType["route"] || 0) + (serverCounts.byType["site"] || 0);
    var total = 0;
    STATUS_KEYS.forEach(function (s) {
      ["route", "site"].forEach(function (ty) { total += ((serverCounts.byStatus[s] || {})[ty] || 0); });
    });
    return total;
  }
  if (!worksR.ok) {
    disposeProfileLoadMore();
    clear(panel);
    panel.appendChild(errorBox(worksR.error, function () { onRoute(); }));
    clear(resBody);
  } else {
    syncTabAria();
    syncContentAria();
    syncContentPanes();
    syncCounts();
    /* 只绘制当前内容 tab 并只挂它的控制器（另一侧切过去时再建） */
    if (curContent === "share") renderShare(); else renderMain();
    syncTabsArrow();
    writeHash();
    if (focusShare) {
      /* ?tab=routes|sites 旧深链：定位到资源分享面板（reduced-motion 下直接跳） */
      setTimeout(function () {
        var node = document.getElementById("res-share");
        if (!node) return;
        var reduce = false;
        try { reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (_) { /* ignore */ }
        try { node.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); } catch (_) { node.scrollIntoView(); }
      }, 0);
    }
  }
  var profileTitle = document.getElementById("profile-title");
  if (profileTitle) { profileTitle.tabIndex = -1; profileTitle.focus({ preventScroll: true }); }
  document.title = "电创导航 · " + nick + " 的主页";
}

/* ══════════ 视图：我的主页（未登录 gate / 未获批申请；获批后即 #/u/<自己>） ══════════ */
export async function renderMe() {
  var container = el("div", { class: "container" });
  var h1 = heading("h1", "我的主页");
  h1.id = "me-title";
  container.appendChild(el("header", { class: "me-head" }, [
    h1,
    el("p", { class: "me-sub", id: "me-sub" }, "管理资料与发布内容；公开主页就是他人看到的这一页。")
  ]));
  viewEl.appendChild(container);
  focusHeading();

  if (!state.session) {
    container.appendChild(el("div", { class: "me-gate page-card" }, [
      svgIcon("lock", 30),
      el("h2", null, "登录后进入我的主页"),
      el("p", null, "获批成员可在自己的主页管理资料、发布内容与草稿；未登录只显示公开内容。"),
      el("button", { class: "btn btn-primary btn-sm", type: "button", onclick: function () { setPendingRoute("/me"); navigate("/login"); } }, "登录 / 注册")
    ]));
    return;
  }

  var pr = await Api.getMyProfile();
  if (state.route !== "/me") return;
  if (!pr.ok) {
    if (maybeHandleAuthError(pr.error)) return;
    container.appendChild(card(errorBox(pr.error, function () { onRoute(); })));
    return;
  }
  setProfile(pr.data);
  setProfileStatusHint(pr.data ? pr.data.status : null);
  if (pr.data && pr.data.status === "approved") {
    /* 获批后「我的主页」就是公开主页 + 内容管理 tab（replaceState，不留 #/me 历史项） */
    history.replaceState(null, "", "#/u/" + encodeURIComponent(state.user.id));
    onRoute();
    return;
  }
  /* 未获批（含 pending/rejected/disabled/deleting）统一回入社申请页（replaceState，不留 #/me） */
  try { history.replaceState(null, "", "#/status"); } catch (_) { /* ignore */ }
  onRoute();
}

/* 公开资料编辑：整页与弹窗共用（最小版，仅公开列）。
 * 资料编辑走 Api.updateMyProfile，不走 account-apply（后者只用于入社申请）。 */
export function buildProfileEditor(p, opts) {
  opts = opts || {};
  p = p || {};
  var nickname = makeField({ id: "pf-nickname", label: "公开昵称", required: true, maxlength: 24, value: p.nickname || "", hint: "2–24 字，需唯一。" });
  var bio = makeField({ id: "pf-bio", label: "简介（可选）", textarea: true, rows: 3, maxlength: 200, value: p.bio || "", placeholder: "≤200 字" });
  var direction = makeField({ id: "pf-direction", label: "方向（可选）", maxlength: 40, value: p.direction || "", placeholder: "如 电源 / PCB" });
  var homepage = makeField({ id: "pf-homepage", label: "公开作品主页（可选）", type: "url", value: p.homepage_url || "", placeholder: "https://…" });
  var errSlot = el("div", null);
  var submit = el("button", { class: "btn btn-primary", type: "submit" }, "保存资料");
  var actions = [];
  if (opts.onCancel) {
    actions.push(el("button", { class: "btn btn-ghost", type: "button", onclick: opts.onCancel }, "关闭"));
  }
  actions.push(submit);
  var avatarEdit = avatarEditor(p);
  var f = el("form", { class: "form form-profile", novalidate: true }, [
    avatarEdit.root,
    nickname.root, bio.root, direction.root, homepage.root, errSlot,
    el("div", { class: "form-actions" }, actions)
  ]);
  f.addEventListener("submit", async function (ev) {
    ev.preventDefault(); clear(errSlot);
    var nick = nickname.getValue().trim();
    var ok = true;
    nickname.setError(nick.length >= 2 && nick.length <= 24 ? "" : "昵称需 2–24 字。"); if (!(nick.length >= 2 && nick.length <= 24)) ok = false;
    var bioV = bio.getValue().trim(); bio.setError(bioV.length <= 200 ? "" : "简介 ≤200 字。"); if (bioV.length > 200) ok = false;
    var dirV = direction.getValue().trim(); direction.setError(dirV.length <= 40 ? "" : "方向 ≤40 字。"); if (dirV.length > 40) ok = false;
    var hpV = homepage.getValue().trim(); var hpOk = hpV === "" || isHttps(hpV); homepage.setError(hpOk ? "" : "主页需 https:// 开头。"); if (!hpOk) ok = false;
    if (!ok) return;
    submit.disabled = true; submit.textContent = "保存中…";
    var r = await Api.updateMyProfile({ nickname: nick, bio: bioV, direction: dirV, homepage_url: hpV });
    submit.disabled = false; submit.textContent = "保存资料";
    if (r.ok) {
      if (state.profile) {
        state.profile.nickname = nick;
        state.profile.bio = bioV;
        state.profile.direction = dirV;
        state.profile.homepage_url = hpV;
      }
      invalidateExplore();
      renderNav();
      toast("资料已保存");
      if (opts.onSaved) opts.onSaved();
    } else if (!maybeHandleAuthError(r.error)) errSlot.appendChild(errorBox(r.error));
  });
  return { root: f };
}

export function openProfileDialog() {
  if (!state.session) {
    setLoginNotice("登录并获批后可编辑我的资料。");
    navigate("/login");
    return;
  }
  Api.getPublicProfile(state.user.id).then(function (pr) {
    if (!pr.ok) {
      if (!maybeHandleAuthError(pr.error)) toast(Api.friendly(pr.error));
      return;
    }
    var data = pr.data || {};
    if (data.status && data.status !== "approved") { navigate("/status"); return; }
    var built = buildProfileEditor(data, {
      onSaved: function () {
        try { dlg.close(); } catch (_) { /* ignore */ }
        /* 保存时 renderNav 会重建头像按钮，原生 dialog 的 lastFocused 已失效，这里补回焦点。 */
        setTimeout(function () {
          var b = document.getElementById("account-btn");
          if (b) { try { b.focus({ preventScroll: true }); } catch (_) { b.focus(); } }
        }, 0);
      },
      onCancel: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
    });
    openDialog("我的资料", [built.root], []);
    var input = dlg.querySelector("#pf-nickname");
    if (input) { try { input.focus({ preventScroll: true }); } catch (_) { input.focus(); } }
  });
}

/* ══════════ 视图：我的资料（公开列编辑，独立于 account-apply） ══════════ */
export async function renderProfileEdit() {
  await guardApprovedForContent(async function () {
    var container = el("div", { class: "container" });
    var h1 = heading("h1", "我的资料");
    h1.id = "profile-edit-title";
    container.appendChild(el("header", { class: "me-head" }, h1));
    var panel = el("div", { class: "me-panel" });
    container.appendChild(panel);
    viewEl.appendChild(container);
    var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在读取资料…"]);
    panel.appendChild(loadSlot);
    focusHeading();
    var pr = await Api.getPublicProfile(state.user.id);
    if (!pr.ok) { clear(loadSlot); if (maybeHandleAuthError(pr.error)) return; loadSlot.appendChild(errorBox(pr.error, function () { onRoute(); })); return; }
    var built = buildProfileEditor(pr.data || {}, {});
    clear(loadSlot);
    loadSlot.appendChild(card(built.root));
  });
}
