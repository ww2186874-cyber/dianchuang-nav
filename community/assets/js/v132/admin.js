// 电创导航 · 成员社区 前端模块：admin（拆分 R13）
// 由 assets/app.js 逐字迁出（仅去掉原 IIFE 的两空格缩进，语句与注释文本不变）。
// 依赖方向见 docs/contracts/app-modules.md（由终验收尾轮建立）。
// 相对 import 一律带 .js；除 main 外不发起监听/启动等顶层副作用。
import { STATUS_LABEL, SVG_NS, appendChildren, badge, card, clear, el, fmtBytes, fmtDate, heading, modelGlyphNode, otherGlyphNode, svgIcon, toolGlyphNode } from "./base.js";
import { imageUrlCache, imageUrlFor } from "./upload.js";
import { invalidateExplore, invalidateWiki } from "./stores.js";
import { Api, dlg, errorBox, focusHeading, isAdminHint, makeField, maybeHandleAuthError, navigate, onRoute, openDialog, setLastFocused, setPendingRoute, setProfile, state, toast, viewEl } from "./core.js";

var adminState = {
  tab: "accounts", counts: null,
  accounts: { q: "", status: "pending", page: 0, rows: [], hasMore: false, selected: {}, errors: {} },
  content: { q: "", type: "", status: "all", sort: "updated_desc", page: 0, rows: [], hasMore: false, selected: {} },
  reports: { kind: "report", status: "pending", page: 0, rows: [], hasMore: false },
  audit: { action: "all", page: 0, rows: [], hasMore: false },
  storage: {
    stats: null,
    attachments: { status: "all", kind: "", page: 0, rows: [], hasMore: false }
  }
};

/* ══════════ 视图：管理台（S83 重构） ══════════ */
export var ADMIN_PAGE_SIZE = 20;
export var ADMIN_ACCOUNT_STATUS = [
  { value: "pending", label: "待审批" },
  { value: "approved", label: "已批准" },
  { value: "rejected", label: "已拒绝" },
  { value: "all", label: "全部" }
];
export var ADMIN_CONTENT_STATUS = [
  { value: "all", label: "全部" },
  { value: "published", label: "公开" },
  { value: "hidden", label: "已隐藏" },
  { value: "featured", label: "精选" }
];
export var ADMIN_CONTENT_TYPE = [
  { value: "", label: "全部类型" },
  { value: "board", label: "板卡" },
  { value: "driver", label: "驱动" },
  { value: "model", label: "模型" },
  { value: "tool", label: "工具" },
  { value: "other", label: "其他" },
  { value: "route", label: "学习路线" },
  { value: "site", label: "网站" }
];
export var ADMIN_SORT = [
  { value: "updated_desc", label: "最近更新" },
  { value: "updated_asc", label: "最早更新" }
];
/* S100：举报 / 申诉列表的状态筛选 */
export var ADMIN_REPORT_STATUS = [
  { value: "pending", label: "待处理" },
  { value: "resolved", label: "已处理" },
  { value: "rejected", label: "已驳回" },
  { value: "all", label: "全部" }
];
export var ADMIN_APPEAL_STATUS = [
  { value: "pending", label: "待处理" },
  { value: "approved", label: "已通过" },
  { value: "rejected", label: "已驳回" },
  { value: "all", label: "全部" }
];
export var ADMIN_REPORT_REASON_LABEL = {
  spam: "垃圾广告", plagiarism: "抄袭搬运", inappropriate: "不当内容", other: "其他"
};
export var ADMIN_TYPE_LABEL = {
  board: "板卡", driver: "驱动", model: "模型", tool: "工具",
  other: "其他", route: "学习路线", site: "网站"
};
export var ADMIN_AUDIT_ACTION_LABEL = {
  account_approve: "批准账号", account_reject: "拒绝账号", account_disable: "停用账号",
  account_enable: "启用账号", account_delete: "删除账号", password_reset_link: "重置密码",
  post_hide: "隐藏内容", post_restore: "恢复内容", post_feature: "精选内容",
  post_unfeature: "取消精选", post_delete: "删除内容", comment_hide: "隐藏评论",
  comment_restore: "恢复评论", comment_delete: "删除评论", attachment_delete: "删除附件",
  cleanup_run: "清理任务", report_uphold: "举报成立", report_dismiss: "举报驳回",
  appeal_approve: "申诉通过", appeal_reject: "申诉驳回"
};
export var ADMIN_AUDIT_FILTERS = [{ value: "all", label: "全部操作" }].concat(
  Object.keys(ADMIN_AUDIT_ACTION_LABEL).map(function (k) { return { value: k, label: ADMIN_AUDIT_ACTION_LABEL[k] }; })
);
export var ADMIN_ATTACH_STATUS_OPTIONS = [
  { value: "all", label: "全部状态" }, { value: "reserved", label: "待上传" },
  { value: "uploading", label: "上传中" }, { value: "verifying", label: "校验中" },
  { value: "ready", label: "就绪" }, { value: "failed", label: "失败" },
  { value: "deleting", label: "删除中" }, { value: "deleted", label: "已删除" }
];
export var ADMIN_ATTACH_KIND_OPTIONS = [
  { value: "", label: "全部类型" }, { value: "post_file", label: "附件" }, { value: "avatar", label: "头像" }
];
export var ADMIN_AUDIT_TARGET_LABEL = { post: "内容", comment: "评论", attachment: "附件", account: "账号", profile: "账号", system: "系统" };

export var adminDetailCache = new Map(), adminDetailInflight = new Map();
export var adminStatsEl = null, adminTabBarEl = null, adminBodyEl = null;
export var adminAccountListEl = null, adminAccountBatchEl = null, adminAccountPagerEl = null;
export var adminContentListEl = null, adminContentBatchEl = null, adminContentPagerEl = null;
export var adminHiddenCommentsBtn = null;
export var adminReportListEl = null, adminReportPagerEl = null;
export var adminAuditListEl = null, adminAuditPagerEl = null;
export var adminStorageStatsEl = null, adminStorageStatusEl = null, adminStorageKindEl = null;
export var adminStorageMemberListEl = null;
export var adminStorageAttachListEl = null, adminStorageAttachPagerEl = null;
export var adminAccountSeq = 0, adminContentSeq = 0, adminReportSeq = 0, adminAuditSeq = 0, adminStorageSeq = 0;

export function clearAdminDetailCache() {
  adminDetailCache.clear();
  adminDetailInflight.clear();
}

export function resetAdminState() {
  clearAdminDetailCache();
  adminState.counts = null;
  adminState.accounts = { q: "", status: "pending", page: 0, rows: [], hasMore: false, selected: {}, errors: {} };
  adminState.content = { q: "", type: "", status: "all", sort: "updated_desc", page: 0, rows: [], hasMore: false, selected: {} };
  adminState.reports = { kind: "report", status: "pending", page: 0, rows: [], hasMore: false };
  adminState.audit = { action: "all", page: 0, rows: [], hasMore: false };
  adminState.storage = { stats: null, attachments: { status: "all", kind: "", page: 0, rows: [], hasMore: false } };
}

export function adminDebounce(fn, ms) {
  var timer = null;
  return function () {
    var args = arguments, self = this;
    clearTimeout(timer);
    timer = setTimeout(function () { fn.apply(self, args); }, ms);
  };
}

export function adminCountText(value) {
  return (typeof value === "number" && isFinite(value) && value >= 0)
    ? String(Math.floor(value))
    : "—";
}

export function adminSvg(pathD, size) {
  var s = size || 12;
  var svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("width", String(s));
  svg.setAttribute("height", String(s));
  svg.setAttribute("viewBox", "0 0 12 12");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.5");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  var path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", pathD);
  svg.appendChild(path);
  return svg;
}

/* 管理台自定义下拉：触发按钮 + listbox 菜单；隐藏 input 保留原 id/value，
   让既有 change 监听与测试 setVal 继续可用。 */
export function adminSelect(id, options, value, label) {
  var wrapper = el("div", { class: "admin-dd" });
  var trigger = el("button", {
    class: "admin-dd-trigger", type: "button", role: "combobox",
    id: id + "-trigger", "aria-haspopup": "listbox", "aria-expanded": "false",
    "aria-controls": id + "-list", "aria-label": label
  });
  var valueEl = el("span", { class: "admin-dd-value" });
  trigger.appendChild(valueEl);
  var chevron = adminSvg("M2.5 4.5 6 8l3.5-3.5", 12);
  chevron.setAttribute("class", "admin-dd-chevron");
  trigger.appendChild(chevron);
  var input = el("input", { type: "hidden", id: id, value: value });
  var list = el("ul", {
    class: "admin-dd-menu", id: id + "-list", role: "listbox",
    "aria-label": label, hidden: true
  });
  var items = [];
  var open = false;
  var activeIndex = 0;

  function labelOf(v) {
    for (var i = 0; i < options.length; i++) {
      if (options[i].value === v) return options[i].label;
    }
    return options.length ? options[0].label : "";
  }

  function setValue(v, fire) {
    wrapper.value = v;
    input.value = v;
    valueEl.textContent = labelOf(v);
    for (var i = 0; i < items.length; i++) {
      var on = items[i].getAttribute("data-value") === v;
      items[i].setAttribute("aria-selected", on ? "true" : "false");
      items[i].classList.toggle("is-selected", on);
    }
    if (fire) wrapper.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function setActive(index) {
    if (!items.length) return;
    activeIndex = (index + items.length) % items.length;
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle("is-active", i === activeIndex);
    }
    trigger.setAttribute("aria-activedescendant", items[activeIndex].id);
    try { items[activeIndex].scrollIntoView({ block: "nearest" }); } catch (_) { /* ignore */ }
  }

  function positionMenu() {
    list.style.left = "0";
    list.style.right = "auto";
    var r = list.getBoundingClientRect();
    if (r.right > window.innerWidth - 16) {
      list.style.left = "auto";
      list.style.right = "0";
    }
  }

  function onDocClick(ev) {
    if (!document.body.contains(wrapper)) { closeMenu(false); return; }
    if (wrapper.contains(ev.target)) return;
    closeMenu(false);
  }

  function onDocKey(ev) {
    if (ev.key !== "Escape") return;
    ev.preventDefault();
    closeMenu(true);
  }

  function openMenu() {
    if (open) return;
    open = true;
    wrapper.classList.add("is-open");
    list.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    var start = 0;
    for (var i = 0; i < items.length; i++) {
      if (items[i].getAttribute("data-value") === wrapper.value) start = i;
    }
    setActive(start);
    positionMenu();
    document.addEventListener("click", onDocClick, true);
    document.addEventListener("keydown", onDocKey, true);
  }

  function closeMenu(returnFocus) {
    if (!open) return;
    open = false;
    wrapper.classList.remove("is-open");
    list.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    trigger.removeAttribute("aria-activedescendant");
    document.removeEventListener("click", onDocClick, true);
    document.removeEventListener("keydown", onDocKey, true);
    if (returnFocus && document.body.contains(trigger)) {
      try { trigger.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
    }
  }

  options.forEach(function (opt, index) {
    var li = el("li", {
      class: "admin-dd-option", role: "option", id: id + "-opt-" + index,
      "data-value": opt.value, "aria-selected": opt.value === value ? "true" : "false"
    }, [
      el("span", { class: "admin-dd-check", "aria-hidden": "true" }, adminSvg("M2 6.5 5 9.5 10 3.5", 12)),
      el("span", { class: "admin-dd-option-label" }, opt.label)
    ]);
    li.addEventListener("click", function () { setValue(opt.value, true); closeMenu(true); });
    li.addEventListener("mousemove", function () { setActive(index); });
    list.appendChild(li);
    items.push(li);
  });

  appendChildren(wrapper, [trigger, input, list]);
  wrapper.value = value;
  setValue(value, false);

  trigger.addEventListener("click", function () {
    try { trigger.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
    if (open) closeMenu(true); else openMenu();
  });
  trigger.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") {
      if (open) { ev.preventDefault(); closeMenu(true); }
      return;
    }
    if (ev.key === "Tab") {
      if (open) closeMenu(false);
      return;
    }
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp" || ev.key === "Home" || ev.key === "End") {
      ev.preventDefault();
      if (!open) openMenu();
      if (ev.key === "Home") setActive(0);
      else if (ev.key === "End") setActive(items.length - 1);
      else setActive(activeIndex + (ev.key === "ArrowDown" ? 1 : -1));
      return;
    }
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      if (open) {
        var item = items[activeIndex];
        setValue(item.getAttribute("data-value"), true);
        closeMenu(true);
      } else {
        openMenu();
      }
    }
  });
  input.addEventListener("change", function () { setValue(input.value, false); });

  return wrapper;
}

export function adminEmpty(text, iconName) {
  var box = el("div", { class: "p-empty is-centered admin-empty" });
  box.appendChild(el("span", { class: "p-empty-glyph" }, svgIcon(iconName || "inbox", 44)));
  box.appendChild(el("p", { class: "p-empty-text" }, text));
  return box;
}

export function adminSkeleton(rows, withCover) {
  var isContent = withCover !== false;
  var box = el("div", {
    class: "admin-skeleton", role: "status", "aria-busy": "true", "aria-live": "polite"
  });
  box.appendChild(el("span", { class: "visually-hidden" }, "正在加载管理列表…"));
  var list = el("div", { class: "admin-sk-rows" + (isContent ? "" : " is-accounts"), "aria-hidden": "true" });
  for (var i = 0; i < (rows || 5); i++) {
    list.appendChild(el("div", { class: "admin-sk-row" + (isContent ? "" : " is-accounts") }, [
      el("span", { class: "sk-bar admin-sk-check" }),
      isContent ? el("span", { class: "sk-bar admin-sk-cover" }) : null,
      el("span", { class: "sk-bar admin-sk-main" }),
      el("span", { class: "sk-bar admin-sk-side" })
    ]));
  }
  box.appendChild(list);
  return box;
}

export function adminRefreshBtn(onClick) {
  var btn = el("button", {
    class: "icon-btn admin-refresh", type: "button",
    "aria-label": "刷新", title: "刷新"
  }, svgIcon("undo", 18));
  btn.addEventListener("click", async function () {
    if (btn.disabled) return;
    btn.disabled = true;
    btn.classList.add("is-busy");
    try {
      await onClick();
    } catch (_) { /* ignore */ }
    btn.disabled = false;
    btn.classList.remove("is-busy");
  });
  return btn;
}

export function adminTypeGlyph(type, size) {
  var node;
  if (type === "model") {
    node = modelGlyphNode();
    node.setAttribute("width", String(size));
    node.setAttribute("height", String(size));
  } else if (type === "tool") {
    node = toolGlyphNode(size);
  } else if (type === "other") {
    node = otherGlyphNode(size, 1.6);
  } else {
    node = svgIcon(type === "board" ? "chip" : type === "driver" ? "code" : "star", size);
  }
  return node;
}

export function renderAdminStats() {
  if (!adminStatsEl) return;
  clear(adminStatsEl);
  var counts = adminState.counts || {};
  var items = [
    { key: "pending", label: "待审批" },
    { key: "hidden", label: "已隐藏" },
    { key: "hidden_comments", label: "隐藏评论" },
    { key: "featured", label: "精选" },
    { key: "total", label: "内容总数" },
    { key: "reports_pending", label: "待处理举报" },
    { key: "appeals_pending", label: "待处理申诉" }
  ];
  items.forEach(function (item) {
    adminStatsEl.appendChild(el("div", { class: "admin-stat", "data-key": item.key }, [
      el("span", { class: "admin-stat-n" }, adminCountText(counts[item.key])),
      el("span", { class: "admin-stat-l" }, item.label)
    ]));
  });
}

export function adminHiddenCommentsLabel() {
  var n = adminState.counts ? adminState.counts.hidden_comments : null;
  return (typeof n === "number" && isFinite(n)) ? "隐藏评论（" + adminCountText(n) + "）" : "隐藏评论";
}

export function syncAdminHiddenCommentsBtn() {
  if (!adminHiddenCommentsBtn) return;
  adminHiddenCommentsBtn.textContent = adminHiddenCommentsLabel();
}

export function adminTabBtn(tab, label) {
  var btn = el("button", {
    class: "profile-tab", type: "button", role: "tab",
    id: "admin-tab-" + tab,
    "aria-selected": adminState.tab === tab ? "true" : "false",
    "aria-controls": "admin-body",
    dataset: { tab: tab }
  }, [el("span", null, label), el("span", { class: "tab-n", "aria-hidden": "true" })]);
  btn.addEventListener("click", function () { setAdminTab(tab, false); });
  return btn;
}

export function updateAdminTabs() {
  if (!adminTabBarEl) return;
  var counts = adminState.counts || null;
  var tabs = adminTabBarEl.querySelectorAll(".profile-tab");
  for (var i = 0; i < tabs.length; i++) {
    var tab = tabs[i].dataset.tab;
    tabs[i].setAttribute("aria-selected", tab === adminState.tab ? "true" : "false");
    var n = tab === "accounts"
      ? (counts ? counts.pending : null)
      : (tab === "reports"
        ? (counts ? (Number(counts.reports_pending) || 0) + (Number(counts.appeals_pending) || 0) : null)
        : (tab === "content" ? (counts ? counts.total : null) : null));
    var nEl = tabs[i].querySelector(".tab-n");
    if (nEl) nEl.textContent = (typeof n === "number" && isFinite(n)) ? String(n) : "";
  }
}

export function setAdminTab(tab, focusTab) {
  if (["accounts", "content", "reports", "audit", "storage"].indexOf(tab) < 0) return;
  if (adminState.tab === tab && adminBodyEl && adminBodyEl.childNodes.length) return;
  adminState.tab = tab;
  try { history.replaceState(null, "", "#/admin?tab=" + tab); } catch (_) { /* ignore */ }
  updateAdminTabs();
  renderAdminBody();
  if (focusTab) {
    var btn = adminTabBarEl && adminTabBarEl.querySelector('[data-tab="' + tab + '"]');
    if (btn) { try { btn.focus({ preventScroll: true }); } catch (_) { btn.focus(); } }
  }
}

export function adminGuard(title, sub, action) {
  var box = el("div", { class: "admin-gate" });
  box.appendChild(el("p", { class: "admin-gate-title" }, title));
  if (sub) box.appendChild(el("p", { class: "admin-gate-sub" }, sub));
  if (action) box.appendChild(el("div", { class: "btn-row" }, action));
  return box;
}

export async function renderAdmin() {
  var container = el("div", { class: "container" });
  var page = el("div", { class: "admin-page" });
  var card = el("div", { class: "page-card admin-card", id: "admin-page-card" });
  var h1 = heading("h1", "管理台");
  h1.id = "admin-title";
  adminStatsEl = el("div", { class: "admin-stats", "aria-label": "管理看板" });
  var head = el("header", { class: "admin-head" }, [h1, adminStatsEl]);
  appendChildren(card, [head]);
  page.appendChild(card);
  container.appendChild(page);
  viewEl.appendChild(container);
  focusHeading();

  if (!state.session) {
    adminStatsEl.hidden = true;
    card.appendChild(adminGuard("请先使用管理员账号登录。", null, el("button", {
      class: "btn btn-primary", type: "button",
      onclick: function () { setPendingRoute("/admin"); navigate("/login"); }
    }, "去登录")));
    return;
  }
  if (!isAdminHint()) {
    adminStatsEl.hidden = true;
    card.appendChild(adminGuard("该页面仅管理员可用。", "当前账号不是管理员。", el("a", {
      class: "btn btn-ghost", href: "#/me"
    }, "返回我的主页")));
    return;
  }

  adminTabBarEl = el("div", {
    class: "profile-tabs admin-tabs", role: "tablist", "aria-label": "管理视图"
  }, [
    adminTabBtn("accounts", "账号审批"),
    adminTabBtn("content", "内容管理"),
    adminTabBtn("reports", "举报/申诉"),
    adminTabBtn("audit", "审计日志"),
    adminTabBtn("storage", "存储管理")
  ]);
  card.appendChild(adminTabBarEl);
  adminBodyEl = el("div", { class: "admin-body", id: "admin-body", role: "tabpanel" });
  card.appendChild(adminBodyEl);
  var rTab = state.routeParams.tab;
  adminState.tab = ["content", "reports", "audit", "storage"].indexOf(rTab) >= 0 ? rTab : "accounts";
  updateAdminTabs();
  renderAdminStats();
  adminBodyEl.appendChild(adminSkeleton(6, adminState.tab === "content"));

  var pr = await Api.getMyProfile();
  if (state.route !== "/admin") return;
  if (!pr.ok) {
    if (maybeHandleAuthError(pr.error)) return;
    clear(adminBodyEl);
    adminBodyEl.appendChild(errorBox(pr.error, function () { onRoute(); }));
    return;
  }
  if (!pr.data || pr.data.status !== "approved") {
    clear(adminBodyEl);
    var st = pr.data ? pr.data.status : "无资料";
    adminBodyEl.appendChild(adminGuard(
      "管理员账号需处于「已获批」状态。",
      "当前状态：" + (STATUS_LABEL[st] || st) + "。",
      el("a", { class: "btn btn-ghost", href: "#/status" }, "查看账号状态")
    ));
    return;
  }
  setProfile(pr.data);
  loadAdminCounts();
  renderAdminBody();
}

export function renderAdminBody() {
  if (!adminBodyEl) return;
  clear(adminBodyEl);
  if (adminState.tab === "content") renderAdminContentPanel();
  else if (adminState.tab === "reports") renderAdminReportsPanel();
  else if (adminState.tab === "audit") renderAdminAuditPanel();
  else if (adminState.tab === "storage") renderAdminStoragePanel();
  else renderAdminAccountsPanel();
}

export function loadAdminCounts() {
  return Api.adminDashboardCounts().then(function (r) {
    if (state.route !== "/admin") return;
    if (r.ok && r.data) {
      adminState.counts = {
        pending: Number(r.data.pending) || 0,
        hidden: Number(r.data.hidden) || 0,
        hidden_comments: Number(r.data.hidden_comments) || 0,
        featured: Number(r.data.featured) || 0,
        total: Number(r.data.total) || 0,
        reports_pending: Number(r.data.reports_pending) || 0,
        appeals_pending: Number(r.data.appeals_pending) || 0
      };
    }
    renderAdminStats();
    updateAdminTabs();
    syncAdminHiddenCommentsBtn();
  }, function () { /* ignore */ });
}

/* ── 账号审批 ── */
export function renderAdminAccountsPanel() {
  var st = adminState.accounts;
  var search = el("input", {
    type: "search", id: "admin-account-search", autocomplete: "off",
    placeholder: "搜索昵称 / 姓名 / 学号", "aria-label": "搜索账号",
    value: st.q
  });
  var searchBox = el("div", { class: "search-box admin-search" }, [
    el("span", { class: "search-ic" }, svgIcon("search", 16)), search
  ]);
  var statusSel = adminSelect("admin-account-status", ADMIN_ACCOUNT_STATUS, st.status, "账号状态");
  var refreshBtn = adminRefreshBtn(function () {
    return Promise.all([loadAdminAccounts(), loadAdminCounts()]);
  });
  var toolbar = el("div", { class: "admin-toolbar" }, [searchBox, statusSel, refreshBtn]);
  adminAccountBatchEl = el("div", { class: "admin-batch", hidden: true });
  adminAccountListEl = el("div", { class: "admin-list" });
  adminAccountPagerEl = el("div", { class: "admin-pager" });
  appendChildren(adminBodyEl, [toolbar, adminAccountBatchEl, adminAccountListEl, adminAccountPagerEl]);

  search.addEventListener("input", adminDebounce(function () {
    st.q = search.value.trim();
    st.page = 0;
    st.selected = {};
    loadAdminAccounts();
  }, 300));
  statusSel.addEventListener("change", function () {
    st.status = statusSel.value;
    st.page = 0;
    st.selected = {};
    loadAdminAccounts();
  });
  loadAdminAccounts();
}

export function loadAdminAccounts(silent) {
  var st = adminState.accounts;
  if (!adminAccountListEl) return;
  var seq = ++adminAccountSeq;
  if (!silent) {
    st.errors = {};
    clear(adminAccountListEl);
    adminAccountListEl.appendChild(adminSkeleton(5, false));
    clear(adminAccountPagerEl);
  }
  return Api.adminRead("account_history", {
    status: st.status, q: st.q, limit: ADMIN_PAGE_SIZE, offset: st.page * ADMIN_PAGE_SIZE
  }).then(function (r) {
    if (seq !== adminAccountSeq || state.route !== "/admin" || adminState.tab !== "accounts") return;
    if (!r.ok) {
      if (maybeHandleAuthError(r.error)) return;
      clear(adminAccountListEl);
      adminAccountListEl.appendChild(errorBox(r.error, function () { loadAdminAccounts(); }));
      return;
    }
    var data = r.data || {};
    st.rows = Array.isArray(data.rows) ? data.rows : [];
    st.hasMore = !!data.has_more;
    if (!st.rows.length && st.page > 0) { st.page -= 1; return loadAdminAccounts(); }
    renderAdminAccountRows();
    renderAdminAccountPager();
    updateAdminBatch("accounts");
  });
}

export function renderAdminAccountRows() {
  var st = adminState.accounts;
  clear(adminAccountListEl);
  if (!st.rows.length) {
    var text = st.q ? "没有匹配的申请"
      : (st.status === "pending" ? "当前没有待审批的申请"
        : (st.status === "approved" ? "还没有已批准的账号" : "还没有已拒绝的账号"));
    adminAccountListEl.appendChild(adminEmpty(text, "inbox"));
    return;
  }
  var list = el("ul", { class: "admin-rows" });
  st.rows.forEach(function (row) { list.appendChild(adminAccountRow(row)); });
  adminAccountListEl.appendChild(list);
}

export function adminAccountRow(row) {
  var st = adminState.accounts;
  var id = row.user_id;
  var li = el("li", {
    class: "admin-row admin-account-row" + (st.selected[id] ? " is-selected" : ""), "data-user-id": id,
    "data-status": row.status || ""
  });
  var selectable = st.status === "pending" && row.status === "pending";
  if (selectable) {
    var cb = el("input", {
      type: "checkbox", class: "admin-check",
      "aria-label": "选择 " + (row.nickname || "该申请"),
      checked: st.selected[id] ? "checked" : null
    });
    cb.addEventListener("change", function () {
      if (cb.checked) st.selected[id] = true; else delete st.selected[id];
      li.classList.toggle("is-selected", !!st.selected[id]);
      updateAdminBatch("accounts");
    });
    li.appendChild(el("label", { class: "admin-check-hit" }, [cb]));
  } else {
    li.appendChild(el("span", { class: "admin-check-spacer", "aria-hidden": "true" }));
  }

  var main = el("div", { class: "admin-row-main" });
  main.appendChild(el("div", { class: "admin-row-head" }, [
    el("span", { class: "admin-row-title" }, row.nickname || "（未填写昵称）")
  ]));
  main.appendChild(el("div", { class: "admin-row-meta" }, [
    el("span", { class: "admin-date-prefix" }, "申请 "),
    el("span", { class: "admin-date" }, fmtDate(row.created_at))
  ]));
  var note = String(row.apply_note || "").trim();
  if (note) main.appendChild(el("p", { class: "admin-row-note", title: note }, note));
  if (st.errors[id]) main.appendChild(el("p", { class: "admin-row-error", role: "alert" }, Api.friendly(st.errors[id])));
  li.appendChild(main);

  var statusBadge = badge(row.status);
  statusBadge.classList.add("admin-account-badge");
  li.appendChild(statusBadge);

  var acts = el("div", { class: "admin-row-actions" });
  var viewBtn = el("button", { class: "btn btn-ghost btn-sm admin-view-btn", type: "button" }, "查看");
  viewBtn.addEventListener("click", function () { openAdminAccountDetail(row, viewBtn); });
  acts.appendChild(viewBtn);
  if (row.status === "approved") {
    var disableBtn = el("button", { class: "btn btn-ghost btn-sm admin-disable", type: "button" }, "停用");
    disableBtn.addEventListener("click", function () { openAdminAccountStateDialog(row, "disable", disableBtn); });
    acts.appendChild(disableBtn);
  } else if (row.status === "disabled") {
    var enableBtn = el("button", { class: "btn btn-approve btn-sm admin-enable", type: "button" }, "启用");
    enableBtn.addEventListener("click", function () { openAdminAccountStateDialog(row, "enable", enableBtn); });
    acts.appendChild(enableBtn);
  }
  if (row.status === "approved" || row.status === "disabled") {
    var resetBtn = el("button", { class: "btn btn-ghost btn-sm admin-reset-password", type: "button" }, "重置密码");
    resetBtn.addEventListener("click", function () { openAdminPasswordResetDialog(row, resetBtn); });
    acts.appendChild(resetBtn);
  }
  if (row.status === "approved" || row.status === "disabled" || row.status === "deleting") {
    var deleteBtn = el("button", { class: "btn btn-danger btn-sm admin-delete", type: "button" }, "删除");
    deleteBtn.addEventListener("click", function () { openAdminAccountDeleteDialog(row, deleteBtn); });
    acts.appendChild(deleteBtn);
  }
  li.appendChild(acts);
  return li;
}

export function renderAdminAccountPager() {
  renderAdminPager(adminAccountPagerEl, adminState.accounts, loadAdminAccounts);
}

export function openAdminAccountDetail(row, trigger) {
  var foot = el("div", { class: "btn-row" });
  foot.appendChild(el("button", {
    class: "btn btn-ghost", type: "button",
    onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
  }, "关闭"));
  var errSlot = el("div", null);
  var slot = el("div", { class: "admin-detail" });
  slot.appendChild(el("div", { class: "loading" }, [
    el("span", { class: "spinner", "aria-hidden": "true" }), "正在读取申请详情…"
  ]));
  adminDialog("申请详情", [slot, errSlot], foot, trigger);

  function paint(d) {
    clear(slot);
    slot.appendChild(adminDetailFields(d));
    if (d.status !== "pending") return;
    var rejectBtn = el("button", { class: "btn btn-danger", type: "button" }, "拒绝");
    var approveBtn = el("button", { class: "btn btn-approve", type: "button" }, "批准");
    rejectBtn.addEventListener("click", function () {
      openAdminRejectDialog(d, trigger);
    });
    approveBtn.addEventListener("click", function () {
      approveAdminAccount(d, approveBtn, errSlot);
    });
    foot.appendChild(rejectBtn);
    foot.appendChild(approveBtn);
  }

  var cached = adminDetailCache.get(row.user_id);
  if (cached) { paint(cached); return; }
  var req = adminDetailInflight.get(row.user_id);
  if (!req) {
    req = Api.adminRead("application_detail", { targetUserId: row.user_id }).then(function (r) {
      if (r.ok) adminDetailCache.set(row.user_id, r.data);
      return r;
    }).finally(function () {
      if (adminDetailInflight.get(row.user_id) === req) adminDetailInflight.delete(row.user_id);
    });
    adminDetailInflight.set(row.user_id, req);
  }
  req.then(function (r) {
    if (state.route !== "/admin") return;
    if (!r.ok) {
      if (maybeHandleAuthError(r.error)) return;
      clear(slot);
      slot.appendChild(errorBox(r.error, function () { openAdminAccountDetail(row, trigger); }));
      return;
    }
    paint(r.data);
  });
}

export function adminDetailFields(d) {
  var wrap = el("div", { class: "admin-detail-body" });
  wrap.appendChild(el("div", { class: "admin-detail-head" }, [
    el("span", { class: "admin-detail-nick" }, d.nickname || "（未填写昵称）"),
    badge(d.status)
  ]));
  wrap.appendChild(el("p", { class: "admin-detail-meta" }, "申请于 " + fmtDate(d.created_at)));
  var dl = el("dl", { class: "admin-kv" });
  function add(label, value) {
    dl.appendChild(el("dt", null, label));
    dl.appendChild(el("dd", null, (value == null || value === "") ? "（未填写）" : String(value)));
  }
  add("姓名", d.real_name);
  add("学号", d.student_id);
  add("申请备注", d.apply_note);
  add("联系方式", d.contact);
  wrap.appendChild(dl);
  return wrap;
}

export async function approveAdminAccount(d, btn, errSlot) {
  btn.disabled = true;
  var old = btn.textContent;
  btn.textContent = "批准中…";
  var r = await Api.adminReview(d.user_id, "approve");
  if (r.ok) {
    setLastFocused(null);
    try { dlg.close(); } catch (_) { /* ignore */ }
    toast("已批准");
    adminDetailCache.delete(d.user_id);
    loadAdminAccounts(true);
    loadAdminCounts();
    return;
  }
  btn.disabled = false;
  btn.textContent = old;
  if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
  if (errSlot) {
    clear(errSlot);
    errSlot.appendChild(errorBox(r.error));
  }
}

export function openAdminPasswordResetDialog(row, trigger) {
  var slot = el("div", null);
  var errSlot = el("div", null);
  var closeBtn = el("button", {
    class: "btn btn-ghost", type: "button",
    onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
  }, "关闭");
  adminDialog("重置密码", [slot, errSlot], [closeBtn], trigger);
  slot.appendChild(el("div", { class: "loading" }, [
    el("span", { class: "spinner", "aria-hidden": "true" }), "正在生成链接…"
  ]));
  var base = "/community/";
  var m = String(location.pathname || "").match(/^(.*\/community\/)/);
  if (m) base = m[1];
  var redirectTo = location.origin + base + "reset.html";
  Api.adminPasswordReset(row.user_id, redirectTo).then(function (r) {
    if (!slot.isConnected) return;
    clear(slot);
    if (!r.ok) {
      if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
      slot.appendChild(errorBox(r.error, function () { openAdminPasswordResetDialog(row, trigger); }));
      return;
    }
    var data = r.data || {};
    var link = String(data.link || "");
    slot.appendChild(el("p", { class: "admin-count" }, "有效期至 " + fmtDate(data.expires_at)));
    var linkInput = el("input", {
      type: "text", readonly: "readonly", value: link, "aria-label": "重置链接",
      autocomplete: "off", spellcheck: "false"
    });
    var linkBox = el("div", { class: "search-box admin-search" }, linkInput);
    slot.appendChild(linkBox);
    var copyBtn = el("button", { class: "btn btn-primary btn-sm", type: "button", disabled: link ? null : "disabled" }, "复制链接");
    var copyErr = el("p", { class: "admin-row-error", role: "alert", hidden: true });
    copyBtn.addEventListener("click", function () {
      copyErr.hidden = true;
      function done() { toast("已复制链接"); }
      function fail() { copyErr.textContent = "复制失败，请手动复制。"; copyErr.hidden = false; linkInput.focus(); linkInput.select(); }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(done).catch(fail);
      } else {
        try { linkInput.focus(); linkInput.select(); document.execCommand("copy"); done(); } catch (_) { fail(); }
      }
    });
    slot.appendChild(copyBtn);
    slot.appendChild(copyErr);
    /* 链接敏感：dialog 关闭即从 DOM 清掉，不写 adminState / 本地存储 */
    try {
      dlg.addEventListener("close", function () { linkInput.value = ""; }, { once: true });
    } catch (_) { /* ignore */ }
  });
}

export function openAdminAccountStateDialog(row, decision, trigger) {
  var st = adminState.accounts;
  var id = row.user_id;
  var disable = decision === "disable";
  var errSlot = el("div", null);
  var reason = makeField({
    id: "admin-" + decision + "-reason",
    label: disable ? "停用原因（必填）" : "启用原因（必填）",
    textarea: true, rows: 3, maxlength: 500, required: true, autocomplete: "off"
  });
  var cancel = el("button", {
    class: "btn btn-ghost", type: "button",
    onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
  }, "取消");
  var ok = el("button", { class: "btn " + (disable ? "btn-danger" : "btn-approve"), type: "button" },
    disable ? "确认停用" : "确认启用");
  ok.addEventListener("click", async function () {
    var text = reason.getValue().trim();
    if (!text) { reason.setError((disable ? "停用" : "启用") + "必须填写原因。"); reason.input.focus(); return; }
    if (text.length > 500) { reason.setError("原因不能超过 500 字。"); reason.input.focus(); return; }
    reason.setError("");
    ok.disabled = true; cancel.disabled = true; ok.textContent = "处理中…";
    var r = await Api.adminReview(id, decision, text);
    if (r.ok) {
      setLastFocused(null);
      try { dlg.close(); } catch (_) { /* ignore */ }
      delete st.errors[id];
      adminDetailCache.delete(id);
      toast(disable ? "已停用" : "已启用");
      loadAdminAccounts(true);
      loadAdminCounts();
      return;
    }
    ok.disabled = false; cancel.disabled = false; ok.textContent = disable ? "确认停用" : "确认启用";
    if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
    st.errors[id] = r.error;
    renderAdminAccountRows();
    clear(errSlot);
    errSlot.appendChild(errorBox(r.error));
  });
  adminDialog(disable ? "停用账号" : "启用账号", [
    el("p", null, (disable ? "确定停用「" : "确定启用「") + (row.nickname || "该账号") + "」？"),
    reason.root, errSlot
  ], [cancel, ok], trigger);
}

export function openAdminAccountDeleteDialog(row, trigger) {
  var st = adminState.accounts;
  var id = row.user_id;
  adminConfirmDialog({
    title: "删除账号", okLabel: "确认删除", okClass: "btn-danger", trigger: trigger,
    body: [el("p", null, "确定删除「" + (row.nickname || "该账号") + "」？账号与内容将被永久删除，不可恢复。")],
    onRun: async function () {
      var r = await Api.accountDelete(id);
      if (r.ok && (!r.data || r.data.status !== "deleted")) {
        r = { ok: false, error: { code: "INTERNAL", message: "响应格式异常" } };
      }
      if (!r.ok) {
        st.errors[id] = r.error;
        renderAdminAccountRows();
      }
      return r;
    },
    onSuccess: function () {
      delete st.errors[id];
      adminDetailCache.delete(id);
      toast("已删除");
      loadAdminAccounts(true);
      loadAdminCounts();
    }
  });
}

export function openAdminRejectDialog(d, trigger) {
  var errSlot = el("div", null);
  var reason = makeField({
    id: "admin-reject-reason", label: "拒绝原因（必填）", textarea: true, rows: 3,
    maxlength: 500, required: true, autocomplete: "off",
    placeholder: "如：资料不完整 / 重复提交"
  });
  var cancel = el("button", {
    class: "btn btn-ghost", type: "button",
    onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
  }, "取消");
  var ok = el("button", { class: "btn btn-danger", type: "button" }, "确认拒绝");
  ok.addEventListener("click", async function () {
    var text = reason.getValue().trim();
    if (!text) { reason.setError("拒绝必须填写原因。"); reason.input.focus(); return; }
    if (text.length > 500) { reason.setError("原因不能超过 500 字。"); reason.input.focus(); return; }
    reason.setError("");
    ok.disabled = true; cancel.disabled = true; ok.textContent = "拒绝中…";
    var r = await Api.adminReview(d.user_id, "reject", text);
    if (r.ok) {
      setLastFocused(null);
      try { dlg.close(); } catch (_) { /* ignore */ }
      toast("已拒绝");
      adminDetailCache.delete(d.user_id);
      loadAdminAccounts(true);
      loadAdminCounts();
      return;
    }
    ok.disabled = false; cancel.disabled = false; ok.textContent = "确认拒绝";
    if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
    clear(errSlot);
    errSlot.appendChild(errorBox(r.error));
  });
  adminDialog("拒绝申请", [
    el("p", null, "确定拒绝「" + (d.nickname || "该申请") + "」？"),
    reason.root, errSlot
  ], [cancel, ok], trigger);
}

export function updateAdminBatch(tab) {
  var st = tab === "accounts" ? adminState.accounts : adminState.content;
  var batchEl = tab === "accounts" ? adminAccountBatchEl : adminContentBatchEl;
  if (!batchEl) return;
  var ids = Object.keys(st.selected);
  clear(batchEl);
  if (!ids.length) { batchEl.hidden = true; return; }
  batchEl.hidden = false;
  batchEl.appendChild(el("span", { class: "admin-batch-text" }, "已选 " + ids.length + " 项"));
  var actionBtn = el("button", {
    class: tab === "accounts" ? "btn btn-approve btn-sm" : "btn btn-danger btn-sm",
    type: "button"
  }, tab === "accounts" ? "批量批准" : "批量隐藏");
  actionBtn.addEventListener("click", function () {
    if (tab === "accounts") openAdminBatchApprove(actionBtn);
    else openAdminBatchHide(actionBtn);
  });
  batchEl.appendChild(actionBtn);
  var clearBtn = el("button", { class: "btn-quiet", type: "button" }, "取消选择");
  clearBtn.addEventListener("click", function () {
    st.selected = {};
    if (tab === "accounts") renderAdminAccountRows(); else renderAdminContentRows();
    updateAdminBatch(tab);
  });
  batchEl.appendChild(clearBtn);
}

export function openAdminBatchApprove(trigger) {
  var st = adminState.accounts;
  var ids = Object.keys(st.selected);
  if (!ids.length) return;
  adminConfirmDialog({
    title: "批量批准",
    body: [el("p", null, "确认批准选中的 " + ids.length + " 个申请？")],
    okLabel: "确认批准",
    okClass: "btn-approve",
    trigger: trigger,
    onRun: async function () {
      var results = [];
      for (var i = 0; i < ids.length; i++) {
        var r = await Api.adminReview(ids[i], "approve");
        results.push({ id: ids[i], ok: !!r.ok, error: r.ok ? null : r.error });
      }
      return { ok: true, data: { results: results } };
    },
    onSuccess: function (data) {
      var results = (data && Array.isArray(data.results)) ? data.results : [];
      var errors = {}, failed = 0, done = 0;
      st.selected = {};
      results.forEach(function (res) {
        if (res.ok) {
          done += 1;
          delete st.errors[res.id];
          adminDetailCache.delete(res.id);
          return;
        }
        failed += 1;
        st.selected[res.id] = true;
        errors[res.id] = res.error;
      });
      st.errors = errors;
      toast(failed ? "已批准 " + done + " 个，失败 " + failed + " 个" : "已批准 " + done + " 个");
      st.page = 0;
      loadAdminAccounts(true);
      loadAdminCounts();
    }
  });
}

/* ── 内容管理 ── */
export function renderAdminContentPanel() {
  var st = adminState.content;
  var search = el("input", {
    type: "search", id: "admin-content-search", autocomplete: "off",
    placeholder: "搜索标题 / 作者", "aria-label": "搜索内容",
    value: st.q
  });
  var searchBox = el("div", { class: "search-box admin-search" }, [
    el("span", { class: "search-ic" }, svgIcon("search", 16)), search
  ]);
  var typeSel = adminSelect("admin-content-type", ADMIN_CONTENT_TYPE, st.type, "内容类型");
  var statusSel = adminSelect("admin-content-status", ADMIN_CONTENT_STATUS, st.status, "内容状态");
  var sortSel = adminSelect("admin-content-sort", ADMIN_SORT, st.sort, "排序");
  var refreshBtn = adminRefreshBtn(function () {
    return Promise.all([loadAdminContent(), loadAdminCounts()]);
  });
  adminHiddenCommentsBtn = el("button", {
    class: "btn btn-ghost btn-sm", type: "button", id: "admin-hidden-comments"
  }, adminHiddenCommentsLabel());
  adminHiddenCommentsBtn.addEventListener("click", function () {
    openAdminHiddenComments(adminHiddenCommentsBtn);
  });
  var toolbar = el("div", { class: "admin-toolbar admin-toolbar-content" },
    [searchBox, typeSel, statusSel, sortSel, adminHiddenCommentsBtn, refreshBtn]);
  syncAdminHiddenCommentsBtn();
  adminContentBatchEl = el("div", { class: "admin-batch", hidden: true });
  adminContentListEl = el("div", { class: "admin-list" });
  adminContentPagerEl = el("div", { class: "admin-pager" });
  appendChildren(adminBodyEl, [toolbar, adminContentBatchEl, adminContentListEl, adminContentPagerEl]);

  search.addEventListener("input", adminDebounce(function () {
    st.q = search.value.trim();
    st.page = 0;
    st.selected = {};
    loadAdminContent();
  }, 300));
  typeSel.addEventListener("change", function () {
    st.type = typeSel.value; st.page = 0; st.selected = {}; loadAdminContent();
  });
  statusSel.addEventListener("change", function () {
    st.status = statusSel.value; st.page = 0; st.selected = {}; loadAdminContent();
  });
  sortSel.addEventListener("change", function () {
    st.sort = sortSel.value; st.page = 0; loadAdminContent();
  });
  loadAdminContent();
}

export function loadAdminContent(silent) {
  var st = adminState.content;
  if (!adminContentListEl) return;
  var seq = ++adminContentSeq;
  if (!silent) {
    clear(adminContentListEl);
    adminContentListEl.appendChild(adminSkeleton(5, true));
    clear(adminContentPagerEl);
  }
  return Api.adminRead("admin_content", {
    status: st.status, type: st.type, sort: st.sort, q: st.q,
    limit: ADMIN_PAGE_SIZE, offset: st.page * ADMIN_PAGE_SIZE
  }).then(function (r) {
    if (seq !== adminContentSeq || state.route !== "/admin" || adminState.tab !== "content") return;
    if (!r.ok) {
      if (maybeHandleAuthError(r.error)) return;
      clear(adminContentListEl);
      adminContentListEl.appendChild(errorBox(r.error, function () { loadAdminContent(); }));
      return;
    }
    var data = r.data || {};
    st.rows = Array.isArray(data.rows) ? data.rows : [];
    st.hasMore = !!data.has_more;
    if (!st.rows.length && st.page > 0) { st.page -= 1; return loadAdminContent(); }
    renderAdminContentRows();
    renderAdminContentPager();
    updateAdminBatch("content");
  });
}

export function renderAdminContentRows() {
  var st = adminState.content;
  clear(adminContentListEl);
  if (!st.rows.length) {
    var text = st.q ? "没有匹配的内容"
      : (st.status === "hidden" ? "没有已隐藏的内容"
        : (st.status === "featured" ? "没有精选内容" : "还没有内容"));
    adminContentListEl.appendChild(adminEmpty(text, "book"));
    return;
  }
  var list = el("ul", { class: "admin-rows" });
  st.rows.forEach(function (row) { list.appendChild(adminContentRow(row)); });
  adminContentListEl.appendChild(list);
}

export function adminContentRow(row) {
  var st = adminState.content;
  var li = el("li", {
    class: "admin-row admin-content-row", "data-post-id": row.id,
    "data-status": row.status || "", "data-type": row.type || ""
  });
  var selectable = row.status === "published";
  if (selectable) {
    var cb = el("input", {
      type: "checkbox", class: "admin-check",
      "aria-label": "选择 " + (row.title || "该内容"),
      checked: st.selected[row.id] ? "checked" : null
    });
    cb.addEventListener("change", function () {
      if (cb.checked) st.selected[row.id] = true; else delete st.selected[row.id];
      li.classList.toggle("is-selected", !!st.selected[row.id]);
      updateAdminBatch("content");
    });
    li.appendChild(el("label", { class: "admin-check-hit" }, [cb]));
  } else {
    li.appendChild(el("span", { class: "admin-check-spacer", "aria-hidden": "true" }));
  }

  li.appendChild(adminContentCover(row));

  var main = el("div", { class: "admin-row-main" });
  var head = el("div", { class: "admin-row-head" });
  head.appendChild(el("a", {
    class: "admin-row-title", href: "#/p/" + encodeURIComponent(row.id), title: row.title
  }, row.title));
  main.appendChild(head);
  var meta = el("div", { class: "admin-row-meta" });
  meta.appendChild(el("span", { class: "type-chip admin-type-chip is-" + row.type }, ADMIN_TYPE_LABEL[row.type] || row.type));
  meta.appendChild(adminStatusBadgeFor(row));
  var author = row.author && row.author.nickname ? row.author.nickname : "未知作者";
  meta.appendChild(el("span", { class: "admin-row-author" }, author));
  meta.appendChild(el("span", { class: "admin-row-time", title: fmtDate(row.updated_at) }, "更新 " + fmtDate(row.updated_at)));
  main.appendChild(meta);
  li.appendChild(main);

  var acts = el("div", { class: "admin-row-actions" });
  acts.appendChild(el("a", {
    class: "admin-act", href: "#/p/" + encodeURIComponent(row.id), "aria-label": "查看详情"
  }, "查看详情"));
  if (row.status === "published") {
    var featBtn = el("button", { class: "admin-act", type: "button" }, row.is_featured ? "取消精选" : "精选");
    featBtn.addEventListener("click", function () {
      runAdminModerate(row, row.is_featured ? "unfeature" : "feature", featBtn);
    });
    acts.appendChild(featBtn);
  }
  var moreBtn = el("button", {
    class: "icon-btn admin-more", type: "button",
    "aria-label": "更多操作", title: "更多操作"
  }, el("span", { "aria-hidden": "true" }, "⋯"));
  moreBtn.addEventListener("click", function () { openAdminContentMenu(row, moreBtn); });
  acts.appendChild(moreBtn);
  li.appendChild(acts);
  return li;
}

export function adminContentCover(row) {
  var box = el("span", { class: "admin-cover is-" + row.type });
  if (row.cover_attachment_id) {
    var img = el("img", { class: "admin-cover-img", alt: "", loading: "lazy" });
    imageUrlFor(row.cover_attachment_id).then(function (url) {
      if (!url) return;
      img.addEventListener("load", function () {
        clear(box);
        box.classList.add("has-cover");
        box.appendChild(img);
      }, { once: true });
      img.src = url;
    });
  }
  box.appendChild(adminTypeGlyph(row.type, 22));
  return box;
}

export function adminStatusBadgeFor(row) {
  return row.status === "hidden"
    ? el("span", { class: "badge badge-hidden" }, "已隐藏")
    : (row.is_featured
      ? el("span", { class: "badge badge-featured" }, "精选")
      : el("span", { class: "badge badge-public" }, "公开"));
}

export function renderAdminContentPager() {
  renderAdminPager(adminContentPagerEl, adminState.content, loadAdminContent);
}

export function renderAdminPager(slot, st, reload) {
  if (!slot) return;
  clear(slot);
  if (st.page === 0 && !st.hasMore) return;
  var prev = el("button", {
    class: "btn btn-ghost btn-sm", type: "button", disabled: st.page === 0 ? true : null
  }, "上一页");
  prev.addEventListener("click", function () {
    if (st.page === 0) return;
    st.page -= 1;
    reload(true);
  });
  var next = el("button", {
    class: "btn btn-ghost btn-sm", type: "button", disabled: st.hasMore ? null : true
  }, "下一页");
  next.addEventListener("click", function () {
    if (!st.hasMore) return;
    st.page += 1;
    reload(true);
  });
  appendChildren(slot, [prev, el("span", { class: "admin-page-n" }, "第 " + (st.page + 1) + " 页"), next]);
}

/* ── F3：审计日志 / 存储管理 ── */
function auditTargetText(row) {
  var label = ADMIN_AUDIT_TARGET_LABEL[row.target_type] || row.target_type || "系统";
  var id = row.target_id ? String(row.target_id) : "";
  return { label: label, id: id };
}
function auditMetadataText(meta) {
  if (!meta || typeof meta !== "object") return "";
  return Object.keys(meta).map(function (k) {
    var v = meta[k];
    var text = (v && typeof v === "object") ? JSON.stringify(v) : String(v);
    if (text.length > 80) text = text.slice(0, 80) + "…";
    return k + "=" + text;
  }).join(" · ");
}
export function renderAdminAuditPanel() {
  var st = adminState.audit;
  var filterSel = adminSelect("admin-audit-action", ADMIN_AUDIT_FILTERS, st.action, "操作类型");
  var refreshBtn = adminRefreshBtn(function () { return loadAdminAudit(); });
  var toolbar = el("div", { class: "admin-toolbar" }, [filterSel, refreshBtn]);
  adminAuditListEl = el("div", { class: "admin-list" });
  adminAuditPagerEl = el("div", { class: "admin-pager" });
  appendChildren(adminBodyEl, [toolbar, adminAuditListEl, adminAuditPagerEl]);
  filterSel.addEventListener("change", function () {
    st.action = filterSel.value;
    st.page = 0;
    loadAdminAudit();
  });
  loadAdminAudit();
}
export function loadAdminAudit(silent) {
  var st = adminState.audit;
  if (!adminAuditListEl) return;
  var seq = ++adminAuditSeq;
  if (!silent) {
    clear(adminAuditListEl);
    adminAuditListEl.appendChild(adminSkeleton(6, false));
    clear(adminAuditPagerEl);
  }
  return Api.adminRead("audit_log", {
    actionFilter: st.action,
    limit: ADMIN_PAGE_SIZE,
    offset: st.page * ADMIN_PAGE_SIZE
  }).then(function (r) {
    if (seq !== adminAuditSeq || state.route !== "/admin" || adminState.tab !== "audit") return;
    if (!r.ok) {
      if (maybeHandleAuthError(r.error)) return;
      clear(adminAuditListEl);
      adminAuditListEl.appendChild(errorBox(r.error, function () { loadAdminAudit(); }));
      return;
    }
    var data = r.data || {};
    st.rows = Array.isArray(data.rows) ? data.rows : [];
    st.hasMore = !!data.has_more;
    if (!st.rows.length && st.page > 0) { st.page -= 1; return loadAdminAudit(); }
    renderAdminAuditRows();
    renderAdminPager(adminAuditPagerEl, st, loadAdminAudit);
  });
}
export function renderAdminAuditRows() {
  var st = adminState.audit;
  clear(adminAuditListEl);
  if (!st.rows.length) {
    adminAuditListEl.appendChild(adminEmpty("没有审计记录", "inbox"));
    return;
  }
  var list = el("ul", { class: "admin-rows" });
  st.rows.forEach(function (row) {
    var li = el("li", { class: "admin-row admin-audit-row", "data-action": row.action || "" });
    li.appendChild(el("span", { class: "admin-check-spacer", "aria-hidden": "true" }));
    var main = el("div", { class: "admin-row-main" });
    var target = auditTargetText(row);
    main.appendChild(el("div", { class: "admin-row-head" }, [
      el("span", { class: "admin-type-chip" }, ADMIN_AUDIT_ACTION_LABEL[row.action] || row.action || "未知操作"),
      el("span", { class: "admin-row-author" }, row.actor_nickname || "系统"),
      el("span", { class: "admin-row-time", title: fmtDate(row.created_at) }, fmtDate(row.created_at))
    ]));
    main.appendChild(el("p", { class: "admin-row-meta" }, [
      el("span", null, target.label),
      target.id ? el("span", { class: "admin-row-author", title: target.id }, target.id.slice(0, 8)) : null
    ]));
    if (row.reason) main.appendChild(el("p", { class: "admin-row-note", title: row.reason }, row.reason));
    var metaText = auditMetadataText(row.metadata);
    if (metaText) main.appendChild(el("p", { class: "admin-row-meta" }, metaText));
    li.appendChild(main);
    list.appendChild(li);
  });
  adminAuditListEl.appendChild(list);
}

export function renderAdminStoragePanel() {
  var st = adminState.storage;
  var refreshBtn = adminRefreshBtn(function () { return loadAdminStorage(); });
  var toolbar = el("div", { class: "admin-toolbar" }, [
    el("span", { class: "admin-batch-text" }, "存储概览"), refreshBtn
  ]);
  adminStorageStatsEl = el("div", { class: "admin-stats", "data-role": "storage-totals" });
  adminStorageStatusEl = el("div", { class: "admin-list", "data-role": "storage-status" });
  adminStorageKindEl = el("div", { class: "admin-list", "data-role": "storage-kind" });
  adminStorageMemberListEl = el("div", { class: "admin-list", "data-role": "storage-members" });
  var statusSel = adminSelect("admin-attach-status", ADMIN_ATTACH_STATUS_OPTIONS, st.attachments.status, "附件状态");
  var kindSel = adminSelect("admin-attach-kind", ADMIN_ATTACH_KIND_OPTIONS, st.attachments.kind, "附件类型");
  var attRefresh = adminRefreshBtn(function () { return loadAdminStorageAttachments(); });
  var attToolbar = el("div", { class: "admin-toolbar admin-toolbar-content" }, [statusSel, kindSel, attRefresh]);
  adminStorageAttachListEl = el("div", { class: "admin-list" });
  adminStorageAttachPagerEl = el("div", { class: "admin-pager" });
  appendChildren(adminBodyEl, [
    toolbar, adminStorageStatsEl,
    el("p", { class: "admin-count" }, "按状态"), adminStorageStatusEl,
    el("p", { class: "admin-count" }, "按类型"), adminStorageKindEl,
    el("p", { class: "admin-count" }, "成员存储"), adminStorageMemberListEl,
    el("p", { class: "admin-count" }, "附件列表"), attToolbar, adminStorageAttachListEl, adminStorageAttachPagerEl
  ]);
  statusSel.addEventListener("change", function () {
    st.attachments.status = statusSel.value;
    st.attachments.page = 0;
    loadAdminStorageAttachments();
  });
  kindSel.addEventListener("change", function () {
    st.attachments.kind = kindSel.value;
    st.attachments.page = 0;
    loadAdminStorageAttachments();
  });
  loadAdminStorage();
}
export function loadAdminStorage() {
  return Promise.all([loadAdminStorageStats(), loadAdminStorageAttachments()]);
}
export function loadAdminStorageStats() {
  return Api.adminRead("storage_stats").then(function (r) {
    if (state.route !== "/admin" || adminState.tab !== "storage") return;
    if (!r.ok) {
      if (maybeHandleAuthError(r.error)) return;
      clear(adminStorageStatsEl);
      adminStorageStatsEl.appendChild(errorBox(r.error, function () { loadAdminStorageStats(); }));
      return;
    }
    adminState.storage.stats = r.data || null;
    renderAdminStorageStats();
  });
}
function storageStatCell(value, label) {
  return el("div", { class: "admin-stat" }, [
    el("span", { class: "admin-stat-n" }, value),
    el("span", { class: "admin-stat-l" }, label)
  ]);
}
function renderStorageBreakdown(container, rows, keyName, labelOf) {
  if (!container) return;
  clear(container);
  if (!rows || !rows.length) {
    container.appendChild(adminEmpty("暂无数据", "inbox"));
    return;
  }
  var list = el("ul", { class: "admin-rows" });
  rows.forEach(function (row) {
    var li = el("li", { class: "admin-row" });
    li.appendChild(el("span", { class: "admin-check-spacer", "aria-hidden": "true" }));
    li.appendChild(el("div", { class: "admin-row-main" }, el("div", { class: "admin-row-meta" },
      (labelOf(row[keyName]) || row[keyName] || "未知") + " · " + adminCountText(row.count) + " 个 · " + fmtBytes(row.bytes))));
    list.appendChild(li);
  });
  container.appendChild(list);
}
export function renderAdminStorageStats() {
  if (!adminStorageStatsEl) return;
  var stats = adminState.storage.stats || {};
  var totals = stats.totals || {};
  clear(adminStorageStatsEl);
  appendChildren(adminStorageStatsEl, [
    storageStatCell(adminCountText(totals.members), "成员"),
    storageStatCell(adminCountText(totals.attachments), "附件"),
    storageStatCell(fmtBytes(totals.bytes), "占用"),
    storageStatCell(fmtBytes(totals.quota_bytes_used), "配额已用"),
    storageStatCell(fmtBytes(totals.quota_reserved_bytes), "预留"),
    storageStatCell(adminCountText(totals.degraded_count), "待核验"),
    storageStatCell(fmtBytes(totals.degraded_bytes), "待核验字节")
  ]);
  renderStorageBreakdown(adminStorageStatusEl, stats.by_status, "status", function (s) {
    return ({ ready: "就绪", reserved: "待上传", uploading: "上传中", verifying: "校验中", failed: "失败", deleting: "删除中", deleted: "已删除" })[s] || s;
  });
  renderStorageBreakdown(adminStorageKindEl, stats.by_kind, "kind", function (k) {
    return k === "avatar" ? "头像" : k === "post_file" ? "附件" : k;
  });
  clear(adminStorageMemberListEl);
  var members = Array.isArray(stats.members) ? stats.members : [];
  if (!members.length) { adminStorageMemberListEl.appendChild(adminEmpty("暂无成员", "inbox")); return; }
  var ul = el("ul", { class: "admin-rows" });
  members.forEach(function (m) {
    var li = el("li", { class: "admin-row admin-storage-member", "data-user-id": m.user_id });
    li.appendChild(el("span", { class: "admin-check-spacer", "aria-hidden": "true" }));
    var main = el("div", { class: "admin-row-main" });
    main.appendChild(el("div", { class: "admin-row-head" }, [
      el("span", { class: "admin-row-title" }, m.nickname || "（未命名）"),
      el("span", { class: "admin-type-chip" }, ({ pending: "待审批", approved: "已获批", rejected: "已拒绝" })[m.status] || m.status || "未知")
    ]));
    main.appendChild(el("div", { class: "admin-row-meta" }, [
      el("span", null, "已用 " + fmtBytes(m.quota_bytes_used) + " / " + fmtBytes(m.quota_limit)),
      el("span", null, "预留 " + fmtBytes(m.quota_reserved_bytes)),
      el("span", null, "附件 " + adminCountText(m.attachment_count) + " 个 · " + fmtBytes(m.attachment_bytes))
    ]));
    li.appendChild(main);
    ul.appendChild(li);
  });
  adminStorageMemberListEl.appendChild(ul);
}
export function loadAdminStorageAttachments(silent) {
  var st = adminState.storage.attachments;
  if (!adminStorageAttachListEl) return;
  var seq = ++adminStorageSeq;
  if (!silent) {
    clear(adminStorageAttachListEl);
    adminStorageAttachListEl.appendChild(adminSkeleton(5, false));
    clear(adminStorageAttachPagerEl);
  }
  return Api.adminRead("attachments", {
    status: st.status,
    kind: st.kind,
    limit: ADMIN_PAGE_SIZE,
    offset: st.page * ADMIN_PAGE_SIZE
  }).then(function (r) {
    if (seq !== adminStorageSeq || state.route !== "/admin" || adminState.tab !== "storage") return;
    if (!r.ok) {
      if (maybeHandleAuthError(r.error)) return;
      clear(adminStorageAttachListEl);
      adminStorageAttachListEl.appendChild(errorBox(r.error, function () { loadAdminStorageAttachments(); }));
      return;
    }
    var data = r.data || {};
    st.rows = Array.isArray(data.attachments) ? data.attachments : [];
    st.hasMore = !!data.has_more;
    if (!st.rows.length && st.page > 0) { st.page -= 1; return loadAdminStorageAttachments(); }
    renderAdminStorageAttachments();
    renderAdminPager(adminStorageAttachPagerEl, st, loadAdminStorageAttachments);
  });
}
export function renderAdminStorageAttachments() {
  var st = adminState.storage.attachments;
  clear(adminStorageAttachListEl);
  if (!st.rows.length) {
    adminStorageAttachListEl.appendChild(adminEmpty("没有附件", "inbox"));
    return;
  }
  var list = el("ul", { class: "admin-rows" });
  st.rows.forEach(function (att) {
    var li = el("li", { class: "admin-row admin-attach-row", "data-attachment-id": att.id, "data-status": att.status || "" });
    li.appendChild(el("span", { class: "admin-check-spacer", "aria-hidden": "true" }));
    var main = el("div", { class: "admin-row-main" });
    main.appendChild(el("div", { class: "admin-row-head" }, [
      el("span", { class: "admin-row-title", title: att.file_name || "" }, att.file_name || "（未命名附件）"),
      el("span", { class: "admin-type-chip" }, att.kind === "avatar" ? "头像" : "附件")
    ]));
    var verifiedText = att.status === "ready" ? (att.verified ? "已验证" : "待核验") : "";
    main.appendChild(el("div", { class: "admin-row-meta" }, [
      el("span", null, ADMIN_ATTACH_STATUS_LABEL[att.status] || att.status || "未知"),
      el("span", null, fmtBytes(att.size_bytes)),
      verifiedText ? el("span", null, verifiedText) : null,
      el("span", { class: "admin-row-time", title: fmtDate(att.created_at) }, fmtDate(att.created_at))
    ]));
    li.appendChild(main);
    var acts = el("div", { class: "admin-row-actions" });
    var del = el("button", { class: "admin-act admin-attach-del", type: "button" }, "删除");
    del.addEventListener("click", function () {
      openAdminDeleteAttachment({}, att, del, function () {
        loadAdminStorageAttachments();
        loadAdminStorageStats();
      });
    });
    acts.appendChild(del);
    li.appendChild(acts);
    list.appendChild(li);
  });
  adminStorageAttachListEl.appendChild(list);
}

/* ── S100：举报 / 申诉 ── */
export function renderAdminReportsPanel() {
  var st = adminState.reports;
  var kindSeg = el("div", { class: "admin-kind", role: "group", "aria-label": "举报或申诉" });
  [
    { kind: "report", label: "举报" },
    { kind: "appeal", label: "申诉" }
  ].forEach(function (item) {
    var on = st.kind === item.kind;
    var btn = el("button", {
      class: "admin-act" + (on ? " is-active" : ""), type: "button",
      "data-kind": item.kind, "aria-pressed": on ? "true" : "false"
    }, item.label);
    btn.addEventListener("click", function () {
      if (st.kind === item.kind) return;
      st.kind = item.kind;
      st.status = "pending";
      st.page = 0;
      adminReportSeq += 1;
      renderAdminBody();
    });
    kindSeg.appendChild(btn);
  });
  var statusSel = adminSelect(
    "admin-report-status",
    st.kind === "report" ? ADMIN_REPORT_STATUS : ADMIN_APPEAL_STATUS,
    st.status,
    "处理状态"
  );
  var refreshBtn = adminRefreshBtn(function () {
    return Promise.all([loadAdminReports(), loadAdminCounts()]);
  });
  var toolbar = el("div", { class: "admin-toolbar admin-toolbar-reports" },
    [kindSeg, statusSel, refreshBtn]);
  adminReportListEl = el("div", { class: "admin-list" });
  adminReportPagerEl = el("div", { class: "admin-pager" });
  appendChildren(adminBodyEl, [toolbar, adminReportListEl, adminReportPagerEl]);

  statusSel.addEventListener("change", function () {
    st.status = statusSel.value;
    st.page = 0;
    loadAdminReports();
  });
  loadAdminReports();
}

export function loadAdminReports(silent) {
  var st = adminState.reports;
  if (!adminReportListEl) return;
  var seq = ++adminReportSeq;
  if (!silent) {
    clear(adminReportListEl);
    adminReportListEl.appendChild(adminSkeleton(5, false));
    clear(adminReportPagerEl);
  }
  return Api.adminRead(st.kind === "report" ? "reports" : "appeals", {
    status: st.status,
    limit: ADMIN_PAGE_SIZE,
    offset: st.page * ADMIN_PAGE_SIZE
  }).then(function (r) {
    if (seq !== adminReportSeq || state.route !== "/admin" || adminState.tab !== "reports") return;
    if (!r.ok) {
      if (maybeHandleAuthError(r.error)) return;
      clear(adminReportListEl);
      adminReportListEl.appendChild(errorBox(r.error, function () { loadAdminReports(); }));
      return;
    }
    var data = r.data || {};
    st.rows = Array.isArray(data.rows) ? data.rows : [];
    st.hasMore = !!data.has_more;
    if (!st.rows.length && st.page > 0) {
      st.page -= 1;
      return loadAdminReports();
    }
    renderAdminReportRows();
    renderAdminReportPager();
  });
}

export function renderAdminReportRows() {
  var st = adminState.reports;
  clear(adminReportListEl);
  if (!st.rows.length) {
    var kindLabel = st.kind === "report" ? "举报" : "申诉";
    var text = st.status === "pending"
      ? "没有待处理的" + kindLabel
      : (st.status === "all" ? "还没有" + kindLabel : "没有符合条件的" + kindLabel);
    adminReportListEl.appendChild(adminEmpty(text, "inbox"));
    return;
  }
  var list = el("ul", { class: "admin-rows" });
  st.rows.forEach(function (row) {
    list.appendChild(adminReportRow(row, st.kind));
  });
  adminReportListEl.appendChild(list);
}

export function adminReportStatusBadge(status, kind) {
  if (status === "pending") return el("span", { class: "badge badge-pending" }, "待处理");
  if (status === "resolved") return el("span", { class: "badge badge-approved" }, "已处理");
  if (status === "approved") return el("span", { class: "badge badge-approved" }, "已通过");
  if (status === "rejected") return el("span", { class: "badge badge-rejected" }, "已驳回");
  return el("span", { class: "badge" }, kind === "report" ? "举报" : "申诉");
}

export function adminReportRow(row, kind) {
  var isReport = kind === "report";
  var target = row.target || {};
  var li = el("li", {
    class: "admin-row admin-report-row",
    "data-report-id": isReport ? row.id : null,
    "data-appeal-id": isReport ? null : row.id,
    "data-status": row.status || "",
    "data-kind": kind
  });
  li.appendChild(el("span", { class: "admin-check-spacer", "aria-hidden": "true" }));

  var main = el("div", { class: "admin-row-main" });
  var head = el("div", { class: "admin-row-head" });
  var label = target.label || (target.type === "comment" ? "（评论已删除）" : "（内容已删除）");
  if (target.type === "post" && target.id) {
    head.appendChild(el("a", {
      class: "admin-row-title", href: "#/p/" + encodeURIComponent(target.id), title: label
    }, label));
  } else {
    head.appendChild(el("span", { class: "admin-row-title", title: label }, label));
  }
  main.appendChild(head);

  var meta = el("div", { class: "admin-row-meta" });
  meta.appendChild(el("span", { class: "admin-type-chip" },
    target.type === "comment" ? "评论" : "帖子"));
  if (isReport) {
    meta.appendChild(el("span", { class: "admin-type-chip" },
      ADMIN_REPORT_REASON_LABEL[row.reason] || row.reason));
  }
  meta.appendChild(adminReportStatusBadge(row.status, kind));
  var who = isReport ? row.reporter : row.appellant;
  meta.appendChild(el("span", { class: "admin-row-author" },
    (who && who.nickname) ? who.nickname : (isReport ? "未知举报人" : "未知申诉人")));
  meta.appendChild(el("span", { class: "admin-row-time", title: fmtDate(row.created_at) },
    fmtDate(row.created_at)));
  main.appendChild(meta);

  var body = isReport ? row.detail : row.reason;
  if (body) main.appendChild(el("p", { class: "admin-row-note" }, body));
  var handled = isReport ? row.handle_note : row.note;
  if (handled) {
    main.appendChild(el("p", { class: "admin-row-note" }, "处理 · " + handled));
  }
  li.appendChild(main);

  var acts = el("div", { class: "admin-row-actions" });
  if (row.status === "pending") {
    var act = el("button", { class: "admin-act", type: "button" }, "处理");
    act.addEventListener("click", function () {
      if (isReport) openAdminReportReview(row, act);
      else openAdminAppealReview(row, act);
    });
    acts.appendChild(act);
  } else if (target.type === "post" && target.id) {
    acts.appendChild(el("a", {
      class: "admin-act", href: "#/p/" + encodeURIComponent(target.id)
    }, "查看内容"));
  }
  li.appendChild(acts);
  return li;
}

export function renderAdminReportPager() {
  renderAdminPager(adminReportPagerEl, adminState.reports, loadAdminReports);
}

function reportTargetLine(row, kind) {
  var target = row.target || {};
  var label = target.label || (target.type === "comment" ? "（评论已删除）" : "（内容已删除）");
  return el("p", { class: "admin-menu-meta" },
    (target.type === "comment" ? "评论 · " : "帖子 · ") + label +
    (kind === "report"
      ? " · " + (ADMIN_REPORT_REASON_LABEL[row.reason] || row.reason)
      : ""));
}

export function openAdminReportReview(row, trigger) {
  var errSlot = el("div", null);
  var note = makeField({
    id: "admin-report-note", label: "处理说明", textarea: true, rows: 3,
    maxlength: 500, required: true, autocomplete: "off"
  });
  var cancel = el("button", {
    class: "btn btn-ghost", type: "button",
    onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
  }, "取消");
  var dismiss = el("button", { class: "btn btn-ghost", type: "button" }, "驳回举报");
  var uphold = el("button", { class: "btn btn-danger", type: "button" }, "确认违规并隐藏");
  function run(action, btn) {
    return async function () {
      var text = note.getValue().trim();
      if (!text) { note.setError("必须填写处理说明。"); note.input.focus(); return; }
      if (text.length > 500) { note.setError("处理说明不能超过 500 字。"); note.input.focus(); return; }
      note.setError("");
      btn.disabled = true; cancel.disabled = true;
      var old = btn.textContent;
      btn.textContent = "处理中…";
      var r = await Api.reportReview(row.id, action, text);
      if (r.ok) {
        setLastFocused(null);
        try { dlg.close(); } catch (_) { /* ignore */ }
        toast(action === "uphold" ? "已处理并隐藏内容" : "已驳回举报");
        invalidateExplore(); invalidateWiki();
        loadAdminReports(true); loadAdminCounts();
        return;
      }
      btn.disabled = false; cancel.disabled = false; btn.textContent = old;
      if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
      clear(errSlot);
      errSlot.appendChild(errorBox(r.error));
    };
  }
  dismiss.addEventListener("click", run("dismiss", dismiss));
  uphold.addEventListener("click", run("uphold", uphold));
  adminDialog("处理举报", [
    reportTargetLine(row, "report"),
    row.detail ? el("p", { class: "admin-row-note" }, row.detail) : null,
    note.root, errSlot
  ], [cancel, dismiss, uphold], trigger);
}

export function openAdminAppealReview(row, trigger) {
  var errSlot = el("div", null);
  var note = makeField({
    id: "admin-appeal-note", label: "处理说明", textarea: true, rows: 3,
    maxlength: 500, required: true, autocomplete: "off"
  });
  var cancel = el("button", {
    class: "btn btn-ghost", type: "button",
    onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
  }, "取消");
  var reject = el("button", { class: "btn btn-ghost", type: "button" }, "驳回申诉");
  var approve = el("button", { class: "btn btn-approve", type: "button" }, "通过并恢复");
  function run(action, btn) {
    return async function () {
      var text = note.getValue().trim();
      if (!text) { note.setError("必须填写处理说明。"); note.input.focus(); return; }
      if (text.length > 500) { note.setError("处理说明不能超过 500 字。"); note.input.focus(); return; }
      note.setError("");
      btn.disabled = true; cancel.disabled = true;
      var old = btn.textContent;
      btn.textContent = "处理中…";
      var r = await Api.appealReview(row.id, action, text);
      if (r.ok) {
        setLastFocused(null);
        try { dlg.close(); } catch (_) { /* ignore */ }
        toast(action === "approve" ? "已通过并恢复内容" : "已驳回申诉");
        invalidateExplore(); invalidateWiki();
        loadAdminReports(true); loadAdminCounts();
        return;
      }
      btn.disabled = false; cancel.disabled = false; btn.textContent = old;
      if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
      clear(errSlot);
      errSlot.appendChild(errorBox(r.error));
    };
  }
  reject.addEventListener("click", run("reject", reject));
  approve.addEventListener("click", run("approve", approve));
  adminDialog("处理申诉", [
    reportTargetLine(row, "appeal"),
    el("p", { class: "admin-row-note" }, row.reason || ""),
    note.root, errSlot
  ], [cancel, reject, approve], trigger);
}

export function openAdminContentMenu(row, trigger) {
  var foot = el("div", { class: "btn-row" });
  var cancel = el("button", {
    class: "btn btn-ghost", type: "button",
    onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
  }, "关闭");
  foot.appendChild(cancel);
  var toggle = el("button", { class: "btn btn-ghost", type: "button" },
    row.status === "hidden" ? "恢复" : "隐藏");
  toggle.addEventListener("click", function () {
    if (row.status === "hidden") runAdminModerate(row, "restore", toggle, trigger);
    else openAdminHideDialog(row, trigger);
  });
  foot.appendChild(toggle);
  var att = el("button", { class: "btn btn-ghost", type: "button" }, "附件");
  att.addEventListener("click", function () { openAdminAttachmentDialog(row, trigger); });
  foot.appendChild(att);
  var del = el("button", { class: "btn btn-danger", type: "button" }, "删除");
  del.addEventListener("click", function () { openAdminDeleteDialog(row, trigger); });
  foot.appendChild(del);
  var purge = el("button", { class: "btn btn-danger", type: "button" }, "永久删除");
  purge.addEventListener("click", function () { openAdminPurgeDialog(row, trigger); });
  foot.appendChild(purge);
  adminDialog("内容操作", [
    el("p", { class: "admin-menu-title" }, row.title),
    el("p", { class: "admin-menu-meta" }, (ADMIN_TYPE_LABEL[row.type] || row.type) + " · " + (row.status === "hidden" ? "已隐藏" : "公开"))
  ], foot, trigger);
}

export function openAdminHideDialog(row, trigger) {
  var errSlot = el("div", null);
  var reason = makeField({
    id: "admin-hide-reason", label: "原因（必填）", textarea: true, rows: 3,
    maxlength: 500, required: true, autocomplete: "off",
    placeholder: "如：违规内容 / 重复提交"
  });
  var cancel = el("button", {
    class: "btn btn-ghost", type: "button",
    onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
  }, "取消");
  var ok = el("button", { class: "btn btn-danger", type: "button" }, "确认隐藏");
  ok.addEventListener("click", async function () {
    var text = reason.getValue().trim();
    if (!text) { reason.setError("必须填写原因。"); reason.input.focus(); return; }
    if (text.length > 500) { reason.setError("原因不能超过 500 字。"); reason.input.focus(); return; }
    reason.setError("");
    ok.disabled = true; cancel.disabled = true; ok.textContent = "处理中…";
    var r = await Api.adminModerate("post", row.id, "hide", text);
    if (r.ok) {
      setLastFocused(null);
      try { dlg.close(); } catch (_) { /* ignore */ }
      toast("已隐藏");
      invalidateExplore(); invalidateWiki();
      loadAdminContent(true); loadAdminCounts();
      return;
    }
    ok.disabled = false; cancel.disabled = false; ok.textContent = "确认隐藏";
    if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
    clear(errSlot);
    errSlot.appendChild(errorBox(r.error));
  });
  adminDialog("隐藏内容", [
    el("p", null, "确定隐藏「" + row.title + "」？"),
    reason.root, errSlot
  ], [cancel, ok], trigger);
}

export function openAdminDeleteDialog(row, trigger) {
  adminConfirmDialog({
    title: "删除内容",
    body: [
      el("p", null, "确定删除「" + row.title + "」？"),
      el("p", { class: "muted" }, "删除后内容不再公开。")
    ],
    okLabel: "确认删除",
    okClass: "btn-danger",
    trigger: trigger,
    onRun: function () {
      return Api.adminContentWrite("delete", {
        postId: row.id, reason: "管理员删除内容"
      });
    },
    onSuccess: function () {
      toast("已删除");
      invalidateExplore(); invalidateWiki();
      loadAdminContent(true); loadAdminCounts();
    }
  });
}

var ADMIN_ATTACH_STATUS_LABEL = {
  ready: "就绪", reserved: "待上传", uploading: "上传中", verifying: "校验中",
  deleting: "删除中", failed: "失败", deleted: "已删除"
};

/* ── S144：隐藏评论（分入口；恢复走既有 admin-moderate comment restore） ── */
export function openAdminHiddenComments(trigger) {
  var page = 0, PAGE = 10, rows = [], hasMore = false, seq = 0;
  var listSlot = el("div", { class: "admin-list", id: "admin-hidden-comments-list" });
  var pagerSlot = el("div", { class: "admin-pager" });
  var errSlot = el("div", null);
  function render() {
    clear(listSlot);
    if (!rows.length) {
      listSlot.appendChild(adminEmpty("没有已隐藏的评论", "message"));
    } else {
      var ul = el("ul", { class: "admin-rows" });
      rows.forEach(function (row) { ul.appendChild(adminHiddenCommentRow(row)); });
      listSlot.appendChild(ul);
    }
    clear(pagerSlot);
    if (page > 0 || hasMore) {
      var prev = el("button", { class: "btn btn-ghost btn-sm", type: "button", disabled: page === 0 ? true : null }, "上一页");
      prev.addEventListener("click", function () { if (page > 0) load(page - 1); });
      var next = el("button", { class: "btn btn-ghost btn-sm", type: "button", disabled: hasMore ? null : true }, "下一页");
      next.addEventListener("click", function () { if (hasMore) load(page + 1); });
      appendChildren(pagerSlot, [prev, el("span", { class: "admin-page-n" }, "第 " + (page + 1) + " 页"), next]);
    }
  }
  function load(p) {
    var mine = ++seq;
    page = p;
    clear(listSlot);
    listSlot.appendChild(el("p", { class: "muted" }, "正在加载…"));
    Api.adminRead("hidden_comments", { limit: PAGE, offset: p * PAGE }).then(function (r) {
      if (mine !== seq) return;
      if (!r.ok) {
        if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
        clear(listSlot);
        listSlot.appendChild(errorBox(r.error, function () { load(page); }));
        return;
      }
      var data = r.data || {};
      rows = Array.isArray(data.comments) ? data.comments : [];
      hasMore = !!data.has_more;
      render();
    });
  }
  adminDialog("隐藏评论", [listSlot, pagerSlot, errSlot], [
    el("button", { class: "btn btn-ghost", type: "button", onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } } }, "关闭")
  ], trigger);
  load(0);
}

function adminHiddenCommentRow(row) {
  var li = el("li", { class: "admin-row admin-hidden-comment", "data-comment-id": row.id });
  li.appendChild(el("span", { class: "admin-check-spacer", "aria-hidden": "true" }));
  var main = el("div", { class: "admin-row-main" });
  var head = el("div", { class: "admin-row-head" });
  var title = row.post_title || "（帖子已不存在）";
  if (row.post_title && row.post_id) {
    head.appendChild(el("a", { class: "admin-row-title", href: "#/p/" + encodeURIComponent(row.post_id), title: title }, title));
  } else {
    head.appendChild(el("span", { class: "admin-row-title", title: title }, title));
  }
  main.appendChild(head);
  main.appendChild(el("div", { class: "admin-row-meta" }, [
    el("span", { class: "admin-type-chip" }, "评论"),
    el("span", { class: "admin-row-author" }, row.author_nickname || "未知作者"),
    el("span", { class: "admin-row-time", title: fmtDate(row.updated_at || row.created_at) }, fmtDate(row.updated_at || row.created_at))
  ]));
  main.appendChild(el("p", { class: "admin-row-note", title: row.body || "" }, row.body || ""));
  li.appendChild(main);
  var acts = el("div", { class: "admin-row-actions" });
  var btn = el("button", { class: "admin-act admin-comment-restore", type: "button" }, "恢复");
  btn.addEventListener("click", function () { openAdminRestoreComment(row, btn); });
  acts.appendChild(btn);
  li.appendChild(acts);
  return li;
}

function openAdminRestoreComment(row, trigger) {
  var errSlot = el("div", null);
  var reason = makeField({
    id: "admin-comment-restore-reason", label: "原因（必填）", textarea: true, rows: 3,
    maxlength: 500, required: true, autocomplete: "off", placeholder: "如：误判 / 已核实"
  });
  var cancel = el("button", {
    class: "btn btn-ghost", type: "button",
    onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
  }, "取消");
  var ok = el("button", { class: "btn btn-approve", type: "button" }, "确认恢复");
  ok.addEventListener("click", async function () {
    var text = reason.getValue().trim();
    if (!text) { reason.setError("必须填写原因。"); reason.input.focus(); return; }
    if (text.length > 500) { reason.setError("原因不能超过 500 字。"); reason.input.focus(); return; }
    reason.setError("");
    ok.disabled = true; cancel.disabled = true; ok.textContent = "处理中…";
    var r = await Api.adminModerate("comment", row.id, "restore", text);
    if (r.ok) {
      setLastFocused(null);
      try { dlg.close(); } catch (_) { /* ignore */ }
      toast("已恢复评论");
      loadAdminCounts();
      openAdminHiddenComments(null);
      return;
    }
    ok.disabled = false; cancel.disabled = false; ok.textContent = "确认恢复";
    if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
    clear(errSlot);
    errSlot.appendChild(errorBox(r.error));
  });
  adminDialog("恢复评论", [
    el("p", { class: "admin-menu-title" }, row.post_title || "该评论"),
    reason.root, errSlot
  ], [cancel, ok], trigger);
}

/* ── S144：附件管理（已发布帖走详情 API；隐藏帖走 admin-read hidden_content） ── */
export function openAdminAttachmentDialog(row, trigger) {
  var listSlot = el("div", { class: "admin-list", id: "admin-attach-list" });
  var errSlot = el("div", null);
  function show(atts) {
    clear(listSlot);
    var files = (atts || []).filter(function (a) { return a && a.status !== "deleted"; });
    if (!files.length) { listSlot.appendChild(adminEmpty("没有附件", "inbox")); return; }
    var ul = el("ul", { class: "admin-rows" });
    files.forEach(function (a) { ul.appendChild(adminAttachmentRow(row, a)); });
    listSlot.appendChild(ul);
  }
  function load() {
    clear(listSlot);
    listSlot.appendChild(el("p", { class: "muted" }, "正在加载…"));
    var req = row.status === "hidden"
      ? Api.adminRead("hidden_content", { limit: 200, offset: 0 }).then(function (r) {
        if (!r.ok) return r;
        var list = Array.isArray(r.data && r.data.attachments) ? r.data.attachments : [];
        return { ok: true, data: { attachments: list.filter(function (a) { return a.post_id === row.id; }) } };
      })
      : Api.getPost(row.id);
    req.then(function (r) {
      if (!r.ok) {
        if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
        clear(listSlot);
        listSlot.appendChild(errorBox(r.error, load));
        return;
      }
      var atts = (r.data && Array.isArray(r.data.attachments)) ? r.data.attachments : [];
      show(atts);
    });
  }
  adminDialog("附件", [listSlot, errSlot], [
    el("button", { class: "btn btn-ghost", type: "button", onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } } }, "关闭")
  ], trigger);
  load();
}

function adminAttachmentRow(row, att) {
  var li = el("li", {
    class: "admin-row admin-attach-row", "data-attachment-id": att.id, "data-status": att.status || ""
  });
  li.appendChild(el("span", { class: "admin-check-spacer", "aria-hidden": "true" }));
  var main = el("div", { class: "admin-row-main" });
  main.appendChild(el("div", { class: "admin-row-head" }, [
    el("span", { class: "admin-row-title", title: att.file_name || "" }, att.file_name || "（未命名附件）")
  ]));
  main.appendChild(el("div", { class: "admin-row-meta" }, [
    el("span", { class: "admin-type-chip" }, att.kind === "avatar" ? "头像" : "附件"),
    el("span", null, fmtBytes(att.size_bytes)),
    el("span", null, ADMIN_ATTACH_STATUS_LABEL[att.status] || att.status || "未知")
  ]));
  li.appendChild(main);
  var acts = el("div", { class: "admin-row-actions" });
  var del = el("button", { class: "admin-act admin-attach-del", type: "button" }, "删除");
  del.addEventListener("click", function () { openAdminDeleteAttachment(row, att, del); });
  acts.appendChild(del);
  li.appendChild(acts);
  return li;
}

function openAdminDeleteAttachment(row, att, trigger, afterDelete) {
  var errSlot = el("div", null);
  var reason = makeField({
    id: "admin-attachment-reason", label: "原因（必填）", textarea: true, rows: 3,
    maxlength: 500, required: true, autocomplete: "off", placeholder: "如：文件损坏 / 违规附件"
  });
  var cancel = el("button", {
    class: "btn btn-ghost", type: "button",
    onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
  }, "取消");
  var ok = el("button", { class: "btn btn-danger", type: "button" }, "确认删除");
  ok.addEventListener("click", async function () {
    var text = reason.getValue().trim();
    if (!text) { reason.setError("必须填写原因。"); reason.input.focus(); return; }
    if (text.length > 500) { reason.setError("原因不能超过 500 字。"); reason.input.focus(); return; }
    reason.setError("");
    ok.disabled = true; cancel.disabled = true; ok.textContent = "处理中…";
    var r = await Api.adminModerate("attachment", att.id, "delete", text);
    if (r.ok) {
      setLastFocused(null);
      try { dlg.close(); } catch (_) { /* ignore */ }
      toast("已删除附件");
      delete imageUrlCache[att.id];
      invalidateExplore(); invalidateWiki();
      if (typeof afterDelete === "function") {
        loadAdminCounts();
        afterDelete();
      } else {
        loadAdminContent(true); loadAdminCounts();
        openAdminAttachmentDialog(row, null);
      }
      return;
    }
    ok.disabled = false; cancel.disabled = false; ok.textContent = "确认删除";
    if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
    clear(errSlot);
    errSlot.appendChild(errorBox(r.error));
  });
  adminDialog("删除附件", [
    el("p", { class: "admin-menu-title" }, att.file_name || "该附件"),
    el("p", { class: "admin-menu-meta" }, "删除后不可恢复。"),
    reason.root, errSlot
  ], [cancel, ok], trigger);
}

/* ── S144：硬删帖（与软删除分离；强确认 + 原因必填） ── */
export function openAdminPurgeDialog(row, trigger) {
  var errSlot = el("div", null);
  var reason = makeField({
    id: "admin-purge-reason", label: "原因（必填）", textarea: true, rows: 3,
    maxlength: 500, required: true, autocomplete: "off", placeholder: "如：违规内容 / 重复提交"
  });
  var cancel = el("button", {
    class: "btn btn-ghost", type: "button",
    onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
  }, "取消");
  var ok = el("button", { class: "btn btn-danger", type: "button" }, "永久删除");
  ok.addEventListener("click", async function () {
    var text = reason.getValue().trim();
    if (!text) { reason.setError("必须填写原因。"); reason.input.focus(); return; }
    if (text.length > 500) { reason.setError("原因不能超过 500 字。"); reason.input.focus(); return; }
    reason.setError("");
    ok.disabled = true; cancel.disabled = true; ok.textContent = "处理中…";
    var r = await Api.adminContentWrite("purge", { postId: row.id, reason: text });
    if (r.ok) {
      setLastFocused(null);
      try { dlg.close(); } catch (_) { /* ignore */ }
      toast("已永久删除");
      invalidateExplore(); invalidateWiki();
      loadAdminContent(true); loadAdminCounts();
      return;
    }
    ok.disabled = false; cancel.disabled = false; ok.textContent = "永久删除";
    if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
    clear(errSlot);
    errSlot.appendChild(errorBox(r.error));
  });
  adminDialog("永久删除内容", [
    el("p", null, "确定永久删除「" + (row.title || "该内容") + "」？"),
    el("p", { class: "admin-menu-meta" }, "帖子、附件与文件将被永久删除，不可恢复。"),
    reason.root, errSlot
  ], [cancel, ok], trigger);
}

export function openAdminBatchHide(trigger) {
  var st = adminState.content;
  var ids = Object.keys(st.selected);
  if (!ids.length) return;
  var errSlot = el("div", null);
  var reason = makeField({
    id: "admin-batch-hide-reason", label: "原因（必填）", textarea: true, rows: 3,
    maxlength: 500, required: true, autocomplete: "off",
    placeholder: "如：批量违规 / 重复提交"
  });
  var cancel = el("button", {
    class: "btn btn-ghost", type: "button",
    onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
  }, "取消");
  var ok = el("button", { class: "btn btn-danger", type: "button" }, "确认隐藏");
  ok.addEventListener("click", async function () {
    var text = reason.getValue().trim();
    if (!text) { reason.setError("必须填写原因。"); reason.input.focus(); return; }
    if (text.length > 500) { reason.setError("原因不能超过 500 字。"); reason.input.focus(); return; }
    reason.setError("");
    ok.disabled = true; cancel.disabled = true; ok.textContent = "处理中…";
    var r = await Api.adminContentWrite("bulk_hide", { postIds: ids, reason: text });
    if (r.ok) {
      setLastFocused(null);
      try { dlg.close(); } catch (_) { /* ignore */ }
      toast("已隐藏 " + (r.data && r.data.hidden != null ? r.data.hidden : ids.length) + " 条内容");
      st.selected = {};
      st.page = 0;
      invalidateExplore(); invalidateWiki();
      loadAdminContent(true); loadAdminCounts();
      return;
    }
    ok.disabled = false; cancel.disabled = false; ok.textContent = "确认隐藏";
    if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
    clear(errSlot);
    errSlot.appendChild(errorBox(r.error));
  });
  adminDialog("批量隐藏", [
    el("p", null, "确定隐藏选中的 " + ids.length + " 条内容？"),
    reason.root, errSlot
  ], [cancel, ok], trigger);
}

export async function runAdminModerate(row, action, btn, trigger) {
  if (btn) btn.disabled = true;
  var reason = action === "feature" ? "设为社区精选"
    : (action === "unfeature" ? "取消社区精选" : "恢复内容");
  var r = await Api.adminModerate("post", row.id, action, reason);
  if (btn) btn.disabled = false;
  if (r.ok) {
    try { if (dlg && dlg.open) dlg.close(); } catch (_) { /* ignore */ }
    toast(action === "feature" ? "已精选" : (action === "unfeature" ? "已取消精选" : "已恢复"));
    invalidateExplore(); invalidateWiki();
    loadAdminContent(true); loadAdminCounts();
    return;
  }
  if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
  toast(Api.friendly(r.error));
  if (trigger) { try { trigger.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
}

export function adminConfirmDialog(o) {
  var errSlot = el("div", null);
  var cancel = el("button", {
    class: "btn btn-ghost", type: "button",
    onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
  }, "取消");
  var ok = el("button", { class: "btn " + (o.okClass || "btn-danger"), type: "button" },
    o.okLabel || "确认");
  ok.addEventListener("click", async function () {
    ok.disabled = true; cancel.disabled = true;
    var old = ok.textContent;
    ok.textContent = "处理中…";
    var r = await o.onRun();
    if (r && r.ok) {
      setLastFocused(null);
      try { dlg.close(); } catch (_) { /* ignore */ }
      if (o.onSuccess) o.onSuccess(r.data);
      return;
    }
    ok.disabled = false; cancel.disabled = false; ok.textContent = old;
    if (r && maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
    if (r) { clear(errSlot); errSlot.appendChild(errorBox(r.error)); }
  });
  adminDialog(o.title, (o.body || []).concat([errSlot]), [cancel, ok], o.trigger);
}
export function adminDialog(title, bodyNodes, footNodes, trigger) {
  openDialog(title, bodyNodes, footNodes, trigger);
  try { dlg.classList.add("is-admin-dialog"); } catch (_) { /* ignore */ }
}
