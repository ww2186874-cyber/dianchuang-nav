import { STATUS_LABEL, SVG_NS, appendChildren, badge, card, clear, el, fmtDate, heading, modelGlyphNode, otherGlyphNode, svgIcon, toolGlyphNode } from "./js/v97/base.js";
import { hasActiveUploads, imageUrlFor } from "./js/v97/upload.js";
import { invalidateExplore, invalidateWiki } from "./js/v97/stores.js";
import { Api, appEl, bannerEl, bindDialogEvents, closeAuthDialog, dlg, errorBox, focusHeading, gate, isAdminHint, isSecureContext, makeField, maybeHandleAuthError, navigate, onRoute, openDialog, openPublishEntry, publishTopEl, renderNav, resetAuthScopedState, setHooks, setLastFocused, setLoginNotice, setPendingRoute, setProfile, setRouteTable, setSession, state, toast, viewEl } from "./js/v97/core.js";
import { clearRegisterError, renderHome, renderLogin, renderRegister, renderStatus, resetAccountState } from "./js/v97/account.js";
import { renderExplore } from "./js/v97/explore.js";
import { renderWiki, renderWikiDoc } from "./js/v97/wiki.js";
import { redirectToToolRun, renderPost } from "./js/v97/detail.js";
import { renderMe, renderProfileEdit, renderUser } from "./js/v97/profile.js";
import { renderMeEdit, renderMeNew } from "./js/v97/publish.js";
/* 电创导航 · 成员社区 前端入口（第一版纵向切片：注册与管理员审批）
 * 依据：docs/contracts/member-community.md §3、§4.6、§9.1、§10、§12、§13
 *
 * 路由：#/ 入口 · #/login 登录 · #/register 注册并申请 · #/status 本人状态 · #/admin 管理员审批
 * 安全：所有用户/管理员文本一律 textContent / 安全 DOM 组装，禁止 innerHTML 拼接；
 *      前端权限判断仅为引导，真正安全边界在后端（每次调用实时校验）。
 * 隐私：真实姓名/学号/备注/联系方式仅经 account-apply 提交，不写 localStorage、不写日志。
 * 无构建、无 npm、无运行时 CDN；仅引用本地 vendor 与 config。
 */
(function () {
  "use strict";

/* ══════════ 视图：管理台（S83 重构） ══════════ */
  var ADMIN_PAGE_SIZE = 20;
  var ADMIN_ACCOUNT_STATUS = [
    { value: "pending", label: "待审批" },
    { value: "approved", label: "已批准" },
    { value: "rejected", label: "已拒绝" }
  ];
  var ADMIN_CONTENT_STATUS = [
    { value: "all", label: "全部" },
    { value: "published", label: "公开" },
    { value: "hidden", label: "已隐藏" },
    { value: "featured", label: "精选" }
  ];
  var ADMIN_CONTENT_TYPE = [
    { value: "", label: "全部类型" },
    { value: "board", label: "板卡" },
    { value: "driver", label: "驱动" },
    { value: "model", label: "模型" },
    { value: "tool", label: "工具" },
    { value: "other", label: "其他" },
    { value: "route", label: "学习路线" },
    { value: "site", label: "网站" }
  ];
  var ADMIN_SORT = [
    { value: "updated_desc", label: "最近更新" },
    { value: "updated_asc", label: "最早更新" }
  ];
  var ADMIN_TYPE_LABEL = {
    board: "板卡", driver: "驱动", model: "模型", tool: "工具",
    other: "其他", route: "学习路线", site: "网站"
  };

  var adminDetailCache = new Map(), adminDetailInflight = new Map();
  var adminStatsEl = null, adminTabBarEl = null, adminBodyEl = null;
  var adminAccountListEl = null, adminAccountBatchEl = null, adminAccountPagerEl = null;
  var adminContentListEl = null, adminContentBatchEl = null, adminContentPagerEl = null;
  var adminAccountSeq = 0, adminContentSeq = 0;

  function clearAdminDetailCache() {
    adminDetailCache.clear();
    adminDetailInflight.clear();
  }

  function resetAdminState() {
    clearAdminDetailCache();
    state.adminCounts = null;
    state.adminAccounts = { q: "", status: "pending", page: 0, rows: [], hasMore: false, selected: {} };
    state.adminContent = { q: "", type: "", status: "all", sort: "updated_desc", page: 0, rows: [], hasMore: false, selected: {} };
  }

  function adminDebounce(fn, ms) {
    var timer = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  function adminCountText(value) {
    return (typeof value === "number" && isFinite(value) && value >= 0)
      ? String(Math.floor(value))
      : "—";
  }

  function adminSvg(pathD, size) {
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
  function adminSelect(id, options, value, label) {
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

  function adminEmpty(text, iconName) {
    var box = el("div", { class: "p-empty is-centered admin-empty" });
    box.appendChild(el("span", { class: "p-empty-glyph" }, svgIcon(iconName || "inbox", 44)));
    box.appendChild(el("p", { class: "p-empty-text" }, text));
    return box;
  }

  function adminSkeleton(rows, withCover) {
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

  function adminRefreshBtn(onClick) {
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

  function adminTypeGlyph(type, size) {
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

  function renderAdminStats() {
    if (!adminStatsEl) return;
    clear(adminStatsEl);
    var counts = state.adminCounts || {};
    var items = [
      { key: "pending", label: "待审批" },
      { key: "hidden", label: "已隐藏" },
      { key: "featured", label: "精选" },
      { key: "total", label: "内容总数" }
    ];
    items.forEach(function (item) {
      adminStatsEl.appendChild(el("div", { class: "admin-stat", "data-key": item.key }, [
        el("span", { class: "admin-stat-n" }, adminCountText(counts[item.key])),
        el("span", { class: "admin-stat-l" }, item.label)
      ]));
    });
  }

  function adminTabBtn(tab, label) {
    var btn = el("button", {
      class: "profile-tab", type: "button", role: "tab",
      id: "admin-tab-" + tab,
      "aria-selected": state.adminTab === tab ? "true" : "false",
      "aria-controls": "admin-body",
      dataset: { tab: tab }
    }, [el("span", null, label), el("span", { class: "tab-n", "aria-hidden": "true" })]);
    btn.addEventListener("click", function () { setAdminTab(tab, false); });
    return btn;
  }

  function updateAdminTabs() {
    if (!adminTabBarEl) return;
    var counts = state.adminCounts || null;
    var tabs = adminTabBarEl.querySelectorAll(".profile-tab");
    for (var i = 0; i < tabs.length; i++) {
      var tab = tabs[i].dataset.tab;
      tabs[i].setAttribute("aria-selected", tab === state.adminTab ? "true" : "false");
      var n = tab === "accounts"
        ? (counts ? counts.pending : null)
        : (counts ? counts.total : null);
      var nEl = tabs[i].querySelector(".tab-n");
      if (nEl) nEl.textContent = (typeof n === "number" && isFinite(n)) ? String(n) : "";
    }
  }

  function setAdminTab(tab, focusTab) {
    if (tab !== "accounts" && tab !== "content") return;
    if (state.adminTab === tab && adminBodyEl && adminBodyEl.childNodes.length) return;
    state.adminTab = tab;
    try { history.replaceState(null, "", "#/admin?tab=" + tab); } catch (_) { /* ignore */ }
    updateAdminTabs();
    renderAdminBody();
    if (focusTab) {
      var btn = adminTabBarEl && adminTabBarEl.querySelector('[data-tab="' + tab + '"]');
      if (btn) { try { btn.focus({ preventScroll: true }); } catch (_) { btn.focus(); } }
    }
  }

  function adminGuard(title, sub, action) {
    var box = el("div", { class: "admin-gate" });
    box.appendChild(el("p", { class: "admin-gate-title" }, title));
    if (sub) box.appendChild(el("p", { class: "admin-gate-sub" }, sub));
    if (action) box.appendChild(el("div", { class: "btn-row" }, action));
    return box;
  }

  async function renderAdmin() {
    var container = el("div", { class: "container" });
    var page = el("div", { class: "admin-page" });
    var card = el("div", { class: "page-card admin-card", id: "admin-page-card" });
    var h1 = heading("h1", "管理台");
    h1.id = "admin-title";
    adminStatsEl = el("div", { class: "admin-stats", "aria-label": "管理看板" });
    var head = el("header", { class: "admin-head" }, [h1, adminStatsEl]);
    var note = el("p", { class: "admin-note" }, "后端实时校验管理员身份；私密资料仅用于审批。");
    appendChildren(card, [head, note]);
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
    }, [adminTabBtn("accounts", "账号审批"), adminTabBtn("content", "内容管理")]);
    card.appendChild(adminTabBarEl);
    adminBodyEl = el("div", { class: "admin-body", id: "admin-body", role: "tabpanel" });
    card.appendChild(adminBodyEl);
    state.adminTab = state.routeParams.tab === "content" ? "content" : "accounts";
    updateAdminTabs();
    renderAdminStats();
    adminBodyEl.appendChild(adminSkeleton(6, state.adminTab === "content"));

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

  function renderAdminBody() {
    if (!adminBodyEl) return;
    clear(adminBodyEl);
    if (state.adminTab === "content") renderAdminContentPanel();
    else renderAdminAccountsPanel();
  }

  function loadAdminCounts() {
    return Api.adminDashboardCounts().then(function (r) {
      if (state.route !== "/admin") return;
      if (r.ok && r.data) {
        state.adminCounts = {
          pending: Number(r.data.pending) || 0,
          hidden: Number(r.data.hidden) || 0,
          featured: Number(r.data.featured) || 0,
          total: Number(r.data.total) || 0
        };
      }
      renderAdminStats();
      updateAdminTabs();
    }, function () { /* ignore */ });
  }

  /* ── 账号审批 ── */
  function renderAdminAccountsPanel() {
    var st = state.adminAccounts;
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

  function loadAdminAccounts(silent) {
    var st = state.adminAccounts;
    if (!adminAccountListEl) return;
    var seq = ++adminAccountSeq;
    if (!silent) {
      clear(adminAccountListEl);
      adminAccountListEl.appendChild(adminSkeleton(5, false));
      clear(adminAccountPagerEl);
    }
    return Api.adminRead("account_history", {
      status: st.status, q: st.q, limit: ADMIN_PAGE_SIZE, offset: st.page * ADMIN_PAGE_SIZE
    }).then(function (r) {
      if (seq !== adminAccountSeq || state.route !== "/admin" || state.adminTab !== "accounts") return;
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

  function renderAdminAccountRows() {
    var st = state.adminAccounts;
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

  function adminAccountRow(row) {
    var st = state.adminAccounts;
    var id = row.user_id;
    var li = el("li", {
      class: "admin-row admin-account-row", "data-user-id": id,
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
    li.appendChild(main);

    var statusBadge = badge(row.status);
    statusBadge.classList.add("admin-account-badge");
    li.appendChild(statusBadge);

    var viewBtn = el("button", { class: "btn btn-ghost btn-sm admin-view-btn", type: "button" }, "查看");
    viewBtn.addEventListener("click", function () { openAdminAccountDetail(row, viewBtn); });
    li.appendChild(viewBtn);
    return li;
  }

  function renderAdminAccountPager() {
    renderAdminPager(adminAccountPagerEl, state.adminAccounts, loadAdminAccounts);
  }

  function openAdminAccountDetail(row, trigger) {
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

  function adminDetailFields(d) {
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

  async function approveAdminAccount(d, btn, errSlot) {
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

  function openAdminRejectDialog(d, trigger) {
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

  function updateAdminBatch(tab) {
    var st = tab === "accounts" ? state.adminAccounts : state.adminContent;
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

  function openAdminBatchApprove(trigger) {
    var st = state.adminAccounts;
    var ids = Object.keys(st.selected);
    if (!ids.length) return;
    adminConfirmDialog({
      title: "批量批准",
      body: [el("p", null, "确认批准选中的 " + ids.length + " 个申请？")],
      okLabel: "确认批准",
      okClass: "btn-approve",
      trigger: trigger,
      onRun: async function () {
        var failed = 0;
        for (var i = 0; i < ids.length; i++) {
          var r = await Api.adminReview(ids[i], "approve");
          if (!r.ok) failed += 1;
        }
        return { ok: true, data: { failed: failed } };
      },
      onSuccess: function (data) {
        var done = ids.length - data.failed;
        toast(done > 0 ? "已批准 " + done + " 个申请" : "批准失败，请稍后重试");
        for (var k = 0; k < ids.length; k++) adminDetailCache.delete(ids[k]);
        st.selected = {};
        st.page = 0;
        loadAdminAccounts(true);
        loadAdminCounts();
      }
    });
  }

  /* ── 内容管理 ── */
  function renderAdminContentPanel() {
    var st = state.adminContent;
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
    var toolbar = el("div", { class: "admin-toolbar admin-toolbar-content" },
      [searchBox, typeSel, statusSel, sortSel, refreshBtn]);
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

  function loadAdminContent(silent) {
    var st = state.adminContent;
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
      if (seq !== adminContentSeq || state.route !== "/admin" || state.adminTab !== "content") return;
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

  function renderAdminContentRows() {
    var st = state.adminContent;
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

  function adminContentRow(row) {
    var st = state.adminContent;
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

  function adminContentCover(row) {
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

  function adminStatusBadgeFor(row) {
    return row.status === "hidden"
      ? el("span", { class: "badge badge-hidden" }, "已隐藏")
      : (row.is_featured
        ? el("span", { class: "badge badge-featured" }, "精选")
        : el("span", { class: "badge badge-public" }, "公开"));
  }

  function renderAdminContentPager() {
    renderAdminPager(adminContentPagerEl, state.adminContent, loadAdminContent);
  }

  function renderAdminPager(slot, st, reload) {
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

  function openAdminContentMenu(row, trigger) {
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
    var del = el("button", { class: "btn btn-danger", type: "button" }, "删除");
    del.addEventListener("click", function () { openAdminDeleteDialog(row, trigger); });
    foot.appendChild(del);
    adminDialog("内容操作", [
      el("p", { class: "admin-menu-title" }, row.title),
      el("p", { class: "admin-menu-meta" }, (ADMIN_TYPE_LABEL[row.type] || row.type) + " · " + (row.status === "hidden" ? "已隐藏" : "公开"))
    ], foot, trigger);
  }

  function openAdminHideDialog(row, trigger) {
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

  function openAdminDeleteDialog(row, trigger) {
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

  function openAdminBatchHide(trigger) {
    var st = state.adminContent;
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

  async function runAdminModerate(row, action, btn, trigger) {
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

  function adminConfirmDialog(o) {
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
  function adminDialog(title, bodyNodes, footNodes, trigger) {
    openDialog(title, bodyNodes, footNodes, trigger);
    try { dlg.classList.add("is-admin-dialog"); } catch (_) { /* ignore */ }
  }

  /* ══════════ 启动 ══════════ */

  function renderConfigBanner() {
    if (Api.configState.configured) { bannerEl.hidden = true; return; }
    bannerEl.hidden = false;
    clear(bannerEl);
    bannerEl.appendChild(el("p", null, "后端未配置：" + Api.configState.reason));
    bannerEl.appendChild(el("p", { class: "small" }, "注册 / 登录 / 审批暂不可用，当前仅展示界面，不会伪造功能成功。请管理员在 community/config.js 填入公开配置后刷新。"));
  }

  // 同一用户的 token 刷新 / visibility 恢复：只更新 session，不重渲染当前页。
  function applySameUserSession(sess) {
    var wasAdmin = isAdminHint();
    setSession(sess);
    var isAdmin = isAdminHint();
    if (wasAdmin !== isAdmin) {
      if (!isAdmin) {
        resetAdminState();
        closeAuthDialog();
      }
      renderNav();
      if (!isAdmin && state.route === "/admin") onRoute();
    }
  }

  function handleAuthEvent(event, sess) {
    if (event === "INITIAL_SESSION") return; // boot 已 getSession

    if (event === "SIGNED_OUT" || !sess) {
      var wasManualLogout = state.loggingOut;
      setSession(null);
      resetAuthScopedState();
      closeAuthDialog();
      if (!wasManualLogout) {
        setLoginNotice("登录已过期，请重新登录。");
        renderNav();
        navigate("/login");
      }
      return;
    }

    var sameUser = !!(state.user && sess.user && state.user.id === sess.user.id);
    if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED" || event === "SIGNED_IN" || event === "PASSWORD_RECOVERY" || event === "MFA_CHALLENGE_VERIFIED") {
      if (sameUser) { applySameUserSession(sess); return; }
      // 真正登录 / 换用户：此时才允许全量重置与重新路由
      setSession(sess);
      resetAuthScopedState();
      closeAuthDialog();
      renderNav();
      onRoute();
      return;
    }

    // 其他事件不无差别清空页面；同用户只静默更新 session。
    if (sameUser) applySameUserSession(sess);
  }

  async function boot() {
    if (!isSecureContext()) {
      // file:// 或非安全上下文：保留静态闸门说明，不启动应用、不发起任何请求。
      return;
    }
    gate.hidden = true;
    appEl.hidden = false;
    bindDialogEvents();
    renderConfigBanner();
    window.addEventListener("hashchange", onRoute);
    /* 「/」快捷键：聚焦当前页搜索（资源库优先，其次作品页），输入框内/对话框打开时不拦截 */
    document.addEventListener("keydown", function (ev) {
      if (ev.key !== "/" || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      var t = ev.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      var dlg = document.getElementById("dlg");
      if (dlg && dlg.open) return;
      var input = document.getElementById("wiki-search") || document.getElementById("search-input");
      if (!input) return;
      ev.preventDefault();
      try { input.focus(); input.select(); } catch (_) { input.focus(); }
    });
    if (publishTopEl) {
      publishTopEl.addEventListener("click", function (ev) {
        ev.preventDefault();
        openPublishEntry(ev.currentTarget || ev.target);
      });
    }

    var session = await Api.getSession();
    setSession(session);
    if (session) {
      /* 导航头像需要本人 avatar_attachment_id；只读本人公开列，不阻塞首屏。 */
      Api.getMyProfile().then(function (pr) {
        if (pr.ok && pr.data && state.session && state.user && pr.data.id === state.user.id) {
          setProfile(pr.data);
          renderNav();
        }
      });
    }
    Api.onAuthChange(handleAuthEvent);

    renderNav();
    onRoute();
  }

  // 全局兜底：不暴露内部栈/私密数据，仅给通用提示
  window.addEventListener("unhandledrejection", function (ev) {
    if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
    toast("发生未预期错误，请刷新重试。");
  });

  /* 有在途上传时离开页面先确认（刷新/关闭会中断传输；服务端预留由清理任务收敛）。 */
  window.addEventListener("beforeunload", function (ev) {
    if (!hasActiveUploads()) return;
    ev.preventDefault();
    ev.returnValue = "";
  });

  /* 路由表组装与生命周期钩子注入（main 是唯一顶层副作用与装配点） */
  setRouteTable({
    "/": renderHome,
    "/login": renderLogin,
    "/register": renderRegister,
    "/status": renderStatus,
    "/admin": renderAdmin,
    "/explore": renderExplore,
    "/wiki": renderWiki,
    "/k": renderWikiDoc,
    "/p": renderPost,
    "/tool": redirectToToolRun,
    "/u": renderUser,
    "/me": renderMe,
    "/me/new": renderMeNew,
    "/me/edit": renderMeEdit,
    "/me/profile": renderProfileEdit
  });
  setHooks({
    onAuthReset: function () { resetAdminState(); resetAccountState(); },
    onRouteLeave: function (route) { if (route !== "/admin") clearAdminDetailCache(); },
    onRouteReset: function () { clearRegisterError(); }
  });

  boot();
})();
