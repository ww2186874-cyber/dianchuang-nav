// 电创导航 · 成员社区 前端模块：core（拆分 R5）
// 由 assets/app.js 逐字迁出（仅去掉原 IIFE 的两空格缩进，语句与注释文本不变）。
// 依赖方向见 docs/contracts/app-modules.md（由终验收尾轮建立）。
// 相对 import 一律带 .js；除 main 外不发起监听/启动等顶层副作用。
import { CONTENT_TYPES, EXPLORE_TYPES, PUBLISH_GROUPS, PUBLISH_TYPE_META, STATUS_LABEL, WIKI_CATEGORY_IDS, appendChildren, card, clear, el, exploreHash, modelGlyphNode, otherGlyphNode, pageShell, svgIcon, toolGlyphNode } from "./base.js";
import { abortActiveUploads, resolveAvatarUrl } from "./upload.js";
import { invalidateExplore, navFind, noteExploreRouteChange, setExplorePrevHash } from "./stores.js";

export var Api = window.CommunityApi;
export var gate = document.getElementById("env-gate");
export var appEl = document.getElementById("app");
export var navEl = document.getElementById("nav");
export var accountWrap = document.getElementById("account-wrap");
export var topbarEl = document.getElementById("topbar");
export var publishTopEl = document.getElementById("publish-top");
export var bannerEl = document.getElementById("config-banner");
export var viewEl = document.getElementById("view");
export var mainEl = document.getElementById("main");
export var toastEl = document.getElementById("toast");
export var dlg = document.getElementById("dlg");

/* S89：消息层必须盖过 dialog。原生 dialog 走 top layer，普通 z-index 压不过它的
 * ::backdrop，所以支持 Popover API 时把 toast 提成 manual popover（同属 top layer，
 * 后开的在更上层）；不支持时退回固定定位（非 modal 场景行为不变）。
 * 顶层不挂副作用：由 main 启动时经 bindDialogEvents() 调用一次。 */
export var toastTopLayer = false;
export function initToastLayer() {
  try {
    if (toastEl && typeof toastEl.showPopover === "function") {
      toastEl.setAttribute("popover", "manual");
      toastTopLayer = true;
    }
  } catch (_) { /* ignore */ }
}

export var state = {
  session: null, user: null, profile: null, route: "/", routeParams: {},
  profileStatusHint: null,
  pendingRoute: null, loginNotice: "",
  loggingOut: false
};

export function focusHeading(container) {
  var target = (container || viewEl).querySelector("[data-autofocus]");
  if (target) { try { target.focus({ preventScroll: true }); } catch (_) { target.focus(); } }
}

/* ══════════ 提示 / 错误 ══════════ */
export var toastTimer = null;
export function toastShow() {
  if (!toastTopLayer) { toastEl.hidden = false; return; }
  toastEl.removeAttribute("hidden");
  try {
    if (!toastEl.matches(":popover-open")) toastEl.showPopover();
  } catch (_) {
    /* 提层失败（老浏览器 / 顶层被占用等）：退回普通固定定位，至少非 modal 场景可见 */
    toastTopLayer = false;
    try { toastEl.removeAttribute("popover"); } catch (_e) { /* ignore */ }
    toastEl.hidden = false;
  }
}
export function toastHide() {
  if (toastTopLayer) {
    try { if (toastEl.matches(":popover-open")) toastEl.hidePopover(); } catch (_) { /* ignore */ }
  }
  toastEl.hidden = true;
}
export function toast(msg) {
  toastEl.textContent = msg;
  toastShow();
  // 强制 reflow 以触发过渡
  void toastEl.offsetWidth;
  toastEl.classList.add("show");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () {
    toastEl.classList.remove("show");
    setTimeout(toastHide, 220);
  }, 6000);
}

export function errorBox(err, onRetry) {
  var msg = Api.friendly(err);
  var meta = [];
  if (err && err.code) meta.push("代码 " + err.code);
  if (err && err.requestId) meta.push("请求编号 " + err.requestId);
  var kids = [el("p", null, msg)];
  if (meta.length) kids.push(el("p", { class: "err-meta" }, meta.join(" · ")));
  if (onRetry) kids.push(el("div", { class: "btn-row" }, el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: onRetry }, "重试")));
  return el("div", { class: "error-box", role: "alert" }, kids);
}

export function maybeHandleAuthError(err) {
  if (err && err.code === "UNAUTHENTICATED") {
    Api.signOut();
    setSession(null);
    state.profile = null;
    renderNav();
    state.loginNotice = "登录已过期，请重新登录。";
    navigate("/login");
    return true;
  }
  return false;
}

/* ══════════ 表单字段助手 ══════════ */
export function makeField(o) {
  var id = o.id;
  var errId = id + "-err";
  var hintId = id + "-hint";
  var attrs = { id: id, name: id, type: o.type || "text", autocomplete: o.autocomplete || "off" };
  if (o.required) attrs.required = true;
  if (o.maxlength != null) attrs.maxlength = o.maxlength;
  if (o.minlength != null) attrs.minlength = o.minlength;
  if (o.pattern) attrs.pattern = o.pattern;
  if (o.placeholder) attrs.placeholder = o.placeholder;
  if (o.disabled) attrs.disabled = true;
  if (o.value != null) attrs.value = o.value;
  var input;
  if (o.options) {
    input = el("select", { id: attrs.id, name: attrs.name, required: attrs.required, disabled: attrs.disabled });
    o.options.forEach(function (op) {
      var sel = (o.value != null ? o.value : o.options[0].value) === op.value;
      input.appendChild(el("option", { value: op.value, selected: sel ? true : null }, op.label));
    });
  } else if (o.textarea) {
    input = el("textarea", attrs);
    input.rows = o.rows || 3;
    if (o.value != null) input.value = o.value;
  } else {
    input = el("input", attrs);
  }
  var described = [];
  var hintNode = null;
  if (o.hint) { hintNode = el("p", { class: "hint", id: hintId }, o.hint); described.push(hintId); }
  if (o.privateHint) { hintNode = el("p", { class: "hint-private", id: hintId }, o.privateHint); described.push(hintId); }
  described.push(errId);
  input.setAttribute("aria-describedby", described.join(" "));
  var errNode = el("p", { class: "field-error", id: errId, "aria-live": "polite" });
  var labelNode = el("label", { for: id }, [o.label, o.required ? el("span", { class: "req", "aria-hidden": "true" }, "*") : null]);
  var root = el("div", { class: "field" }, [labelNode, input, hintNode, errNode]);
  return {
    root: root, input: input,
    getValue: function () { return input.value; },
    setError: function (msg) {
      errNode.textContent = msg || "";
      if (msg) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
  };
}

/* ══════════ 导航 / 路由 ══════════ */
export function setSession(session) {
  state.session = session || null;
  state.user = session ? session.user : null;
  if (!session) state.profileStatusHint = null;
}
/* 状态写入器：跨模块写单一 state 字段一律走函数（ESM import 绑定只读）。 */
export function setLastFocused(node) { lastFocused = node; }
export function setProfile(profile) { state.profile = profile; }
export function setProfileStatusHint(hint) { state.profileStatusHint = hint; }
export function setLoginNotice(text) { state.loginNotice = text; }
export function setPendingRoute(route) { state.pendingRoute = route; }

export function isAdminHint() {
  return !!(state.user && state.user.app_metadata && state.user.app_metadata.role === "admin");
}

export function navItem(href, label, active, cls, title) {
  var a = el("a", { href: href, class: cls || null, title: title || null }, label);
  if (active) a.setAttribute("aria-current", "page");
  return a;
}

/* 真实头像菜单：身份只来自真实会话；未登录为访客菜单，不提供任何演示身份切换。
 * DOM/class 与 previews/06-08 的 .avatar-btn + .account-menu 一致。 */
export function avatarMenu() {
  var nick = state.profile && state.profile.nickname ? String(state.profile.nickname).trim() : "";
  var label = !state.session ? "匿名访客" : (nick || "已登录成员");
  var initial = nick ? nick.charAt(0).toUpperCase() : (state.session ? "我" : "");
  var btn = el("button", {
    class: "avatar-btn", id: "account-btn", type: "button", "aria-haspopup": "menu",
    "aria-expanded": "false", "aria-controls": "nav-account-menu", "aria-label": "个人中心",
    title: "个人中心 · " + label
  });
  if (state.session && state.profile && state.profile.avatar_attachment_id) {
    var navImg = el("img", { class: "avatar-img avatar-btn-img", alt: "" });
    btn.appendChild(navImg);
    resolveAvatarUrl(state.profile.avatar_attachment_id, function (url) { navImg.src = url; });
  } else if (initial) {
    btn.appendChild(el("span", { class: "avatar-initial" }, initial));
  } else {
    btn.appendChild(svgIcon("user", 18));
  }
  var menu = el("div", { class: "account-menu", id: "nav-account-menu", role: "menu", "aria-label": "个人中心", hidden: true });
  menu.appendChild(el("p", { class: "menu-head", role: "presentation" }, label));

  function addLink(text, href, id) {
    var a = el("a", { class: "menu-item", role: "menuitem", href: href }, text);
    if (id) a.id = id;
    a.addEventListener("click", function () { close(false); });
    return a;
  }
  function addButton(text, fn, id) {
    var b = el("button", { class: "menu-item", type: "button", role: "menuitem" }, text);
    if (id) b.id = id;
    b.addEventListener("click", function () { close(true); fn(); });
    return b;
  }

  /* 分隔线按「可见分组」生成：组间一条、首尾无、相邻不重复。
     管理台仅管理员可见，其分组为空时自动不产生分隔线。 */
  var groups = [];
  if (state.session) {
    var approved = !!(state.profile && state.profile.status === "approved");
    groups.push(approved
      ? [addLink("我的主页", "#/u/" + encodeURIComponent(state.user.id), "menu-profile")]
      : [addLink("入社申请", "#/status", "menu-profile")]);
    var adminGroup = [];
    if (isAdminHint()) adminGroup.push(addLink("管理台", "#/admin", "menu-admin"));
    if (adminGroup.length) groups.push(adminGroup);
    groups.push([addButton("退出登录", openLogoutConfirm, "menu-auth")]);
  } else {
    groups.push([addButton("我的主页", function () {
      state.loginNotice = "登录后可查看自己的主页、内容与账号。";
      navigate("/login");
    }, "menu-profile")]);
    groups.push([addLink("登录 / 注册", "#/login", "menu-auth")]);
    groups.push([addLink("注册并申请", "#/register"), addLink("浏览公开内容", "#/explore")]);
  }
  groups.forEach(function (group, i) {
    if (i > 0) menu.appendChild(el("div", { class: "menu-divider", role: "separator" }));
    group.forEach(function (node) { menu.appendChild(node); });
  });

  var menuOpen = false;
  function visibleItems() {
    return Array.prototype.filter.call(menu.querySelectorAll(".menu-item"), function (b) { return !b.hidden; });
  }
  function focusEl(node) {
    if (!node) return;
    try { node.focus({ preventScroll: true }); } catch (_) { node.focus(); }
  }
  function open() {
    menu.hidden = false;
    menuOpen = true;
    btn.setAttribute("aria-expanded", "true");
    document.addEventListener("pointerdown", onDocPointer, true);
    document.addEventListener("keydown", onDocKey);
    var items = visibleItems();
    if (items.length) focusEl(items[0]);
  }
  function close(restoreFocus) {
    if (!menuOpen) return;
    menu.hidden = true;
    menuOpen = false;
    btn.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", onDocPointer, true);
    document.removeEventListener("keydown", onDocKey);
    if (restoreFocus) focusEl(btn);
  }
  function onDocPointer(ev) {
    if (!menu.contains(ev.target) && !btn.contains(ev.target)) close(false);
  }
  function onDocKey(ev) {
    if (ev.key === "Escape") { ev.preventDefault(); close(true); return; }
    if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp" && ev.key !== "Home" && ev.key !== "End") return;
    var items = visibleItems();
    if (!items.length) return;
    ev.preventDefault();
    var i = items.indexOf(document.activeElement);
    var next = i;
    if (ev.key === "ArrowDown") next = (i + 1) % items.length;
    else if (ev.key === "ArrowUp") next = (i - 1 + items.length) % items.length;
    else if (ev.key === "Home") next = 0;
    else next = items.length - 1;
    focusEl(items[next]);
  }
  btn.addEventListener("click", function (ev) {
    ev.stopPropagation();
    if (menuOpen) close(true); else open();
  });
  menu.addEventListener("focusout", function (ev) {
    if (menuOpen && ev.relatedTarget && !menu.contains(ev.relatedTarget) && ev.relatedTarget !== btn) close(false);
  });
  accountWrap.appendChild(btn);
  accountWrap.appendChild(menu);
}

export function renderNav() {
  if (!accountWrap) return;
  var route = state.route;
  var detail = route === "/k" ? navFind(state.routeParams.id) : null;
  var cat = detail ? detail.cat.id : state.routeParams.cat || "";
  var current = "";
  if (route === "/wiki" || detail) current = "#/wiki" + (cat ? "?cat=" + encodeURIComponent(cat) : "");
  else if (route === "/explore" || route === "/p") current = "#/explore";
  else if (route === "/me" || route === "/me/new" || route === "/me/edit") current = "#/me";
  else if (route === "/status") current = "#/status";
  document.querySelectorAll("#shell-nav [data-nav]").forEach(function (link) {
    var on = link.getAttribute("href") === current;
    link.classList.toggle("is-active", on);
    if (on) link.setAttribute("aria-current", route === "/k" || route === "/p" || route === "/me/new" || route === "/me/edit" ? "location" : "page");
    else link.removeAttribute("aria-current");
  });
  var trigger = document.getElementById("shell-search-trigger");
  if (trigger) trigger.hidden = route === "/search";
  appEl.classList.toggle("is-search", route === "/search");
  if (publishTopEl) publishTopEl.classList.toggle("is-active", state.route === "/me/new" || state.route === "/me/edit");
  appEl.classList.toggle("is-home", state.route === "/");
  mainEl.classList.toggle("is-home", state.route === "/");
  clear(accountWrap);
  avatarMenu();
}

/* 合并后的「我的主页」分栏：内容 / 账号与权限；管理台已拆成独立入口 */
export function finishLogout() {
  setSession(null);
  if (hooks.onAuthReset) hooks.onAuthReset();
  state.profile = null; state.profileStatusHint = null;
  renderNav();
  toast("已退出登录");
  navigate("/");
  state.loggingOut = false;
}

export async function doLogout() {
  state.loggingOut = true;
  await Api.signOut();
  finishLogout();
}

export function openLogoutConfirm() {
  openConfirmDialog({
    title: "退出登录",
    okLabel: "退出登录",
    okClass: "btn-danger",
    body: [el("p", null, "确定退出当前账号？退出后需重新登录才能发布、评论或管理。")],
    onRun: function () {
      return Api.signOut().then(function () { return { ok: true, data: {} }; });
    },
    onSuccess: function () { finishLogout(); }
  });
}

export async function guardApprovedForContent(onReady) {
  if (!state.session) {
    appendChildren(viewEl, [pageShell("COMMUNITY / 创作", "需要登录", "请先登录后再创作内容。", [
      card([
        el("div", { class: "btn-row" }, el("button", { class: "btn btn-primary", type: "button", onclick: function () { setPendingRoute(location.hash.replace(/^#/, "") || "/me"); navigate("/login"); } }, "去登录"))
      ])
    ])]);
    focusHeading();
    return;
  }
  var pr = await Api.getMyProfile();
  if (!pr.ok) {
    if (maybeHandleAuthError(pr.error)) return;
    appendChildren(viewEl, [pageShell("COMMUNITY / 创作", "我的内容", null, errorBox(pr.error, function () { onRoute(); }))]);
    focusHeading();
    return;
  }
  if (!pr.data || pr.data.status !== "approved") {
    appendChildren(viewEl, [pageShell("COMMUNITY / 创作", "需要获批", "获批成员才能创作内容。当前状态：" + (STATUS_LABEL[pr.data && pr.data.status] || "未申请") + "。", [
      card([
        el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost", href: "#/status" }, "查看账号与权限"))
      ])
    ])]);
    focusHeading();
    return;
  }
  setProfile(pr.data);
  await onReady();
}

/* 路由表与生命周期钩子由 main 注入：core 不 import 任何视图，避免循环依赖。
 * 契约只有两个钩子（docs/contracts/app-modules.md §4）：
 *   onRouteLeave(toRoute) —— 每次路由切换后、渲染前调用；参数是**目标**路由（名字易误解，见契约说明）；
 *   onAuthReset()        —— 登出 / 换号时重置鉴权范围内的瞬时态。
 * 历史事实：S96 曾注入第三个钩子 onRouteReset（每次路由重置瞬时态），但 core 从未调用它；
 * 实测若把它接在 onRoute 里逐轮清 registerError，「注册成功但申请失败」的错误块将永不显示。
 * 因此本轮删除该死钩子，registerError 改由 account 在错误渲染一次后自行消费（S96 收尾）。 */
export var routeTable = {};
export function setRouteTable(table) { routeTable = table || {}; }
export var hooks = {};
export function setHooks(next) { hooks = next || {}; }

export function parseRoute() {
  var raw = location.hash.replace(/^#/, "");
  state.routeParams = {};
  if (!raw || raw === "/") return "/";
  var qs = raw.split("?")[1] || "";
  var h = raw.split("?")[0];
  if (h.charAt(0) !== "/") h = "/" + h;
  var seg = h.split("/").filter(function (s) { return s.length; });
  var base = "/" + (seg[0] || "");
  if (seg[0] === "explore") {
    var sp = new URLSearchParams(qs);
    var cat = sp.get("cat") || "";
    /* 复数别名（boards/drivers/models）与单数同义，便于分享深链 */
    var CAT_ALIAS = { boards: "board", drivers: "driver", models: "model", tools: "tool", others: "other" };
    if (CAT_ALIAS[cat]) cat = CAT_ALIAS[cat];
    state.routeParams.cat = EXPLORE_TYPES.indexOf(cat) >= 0 ? cat : "";
    state.routeParams.view = sp.get("view") === "latest" ? "latest" : "recommended";
    state.routeParams.q = sp.get("q") || "";
    return "/explore";
  }
  /* 旧链接兼容：#/browse/<type> 与 #/featured 统一进探索页，不保留第二套浏览 UI */
  if (seg[0] === "browse" || seg[0] === "featured") {
    state.routeParams.cat = EXPLORE_TYPES.indexOf(seg[1]) >= 0 ? seg[1] : "";
    state.routeParams.view = "recommended";
    state.routeParams.q = "";
    state.routeParams.legacy = exploreHash(state.routeParams);
    return "/explore";
  }
  if (seg[0] === "p" && seg[1]) { state.routeParams.id = seg[1]; return "/p"; }
  if (seg[0] === "tool" && seg[1]) { state.routeParams.toolId = seg[1]; return "/tool"; }
  if (seg[0] === "k" && seg[1]) {
    try { state.routeParams.id = decodeURIComponent(seg[1]); } catch (_) { state.routeParams.id = seg[1]; }
    return "/k";
  }
  if (seg[0] === "wiki") {
    var wsp = new URLSearchParams(qs);
    var rawCat = wsp.get("cat") || "";
    var cat = WIKI_CATEGORY_IDS.indexOf(rawCat) >= 0 ? rawCat : "";
    var rawTab = wsp.get("tab") || "";
    /* 旧 tab 深链 → 新分类；routes/空分类/全部回默认。 */
    var TAB_CAT = { docs: "hardware-components", sites: "tools", heritage: "learning-courses" };
    if (!cat && TAB_CAT[rawTab]) cat = TAB_CAT[rawTab];
    var item = cat ? (wsp.get("item") || "") : "";
    var q = (wsp.get("q") || "").slice(0, 60);
    var view = wsp.get("view") === "recent" ? "recent" : "";
    if (!view && wsp.get("sort") === "updated") view = "recent";
    var canonical = "#/wiki";
    var wp = [];
    if (cat) wp.push("cat=" + encodeURIComponent(cat));
    if (item) wp.push("item=" + encodeURIComponent(item));
    if (q) wp.push("q=" + encodeURIComponent(q));
    if (view) wp.push("view=" + encodeURIComponent(view));
    if (wp.length) canonical += "?" + wp.join("&");
    if (location.hash !== canonical) { try { history.replaceState(null, "", canonical); } catch (_) { /* ignore */ } }
    state.routeParams.cat = cat;
    state.routeParams.item = item;
    state.routeParams.q = q;
    state.routeParams.view = view;
    return "/wiki";
  }
  if (seg[0] === "search") {
    var sParams = new URLSearchParams(qs);
    var sq = (sParams.get("q") || "").trim().slice(0, 60);
    var sGroup = sParams.get("group") || "";
    var sFirst = sParams.get("first") === "official" ? "official" : "";
    if (["official", "works"].indexOf(sGroup) < 0) sGroup = "";
    if (!sq) sGroup = "";
    var sCanon = "#/search";
    var sBits = [];
    if (sq) sBits.push("q=" + encodeURIComponent(sq));
    if (sGroup) sBits.push("group=" + encodeURIComponent(sGroup));
    if (sFirst) sBits.push("first=official");
    if (sBits.length) sCanon += "?" + sBits.join("&");
    if (location.hash !== sCanon) { try { history.replaceState(null, "", sCanon); } catch (_) { /* ignore */ } }
    state.routeParams.q = sq;
    state.routeParams.group = sGroup;
    state.routeParams.first = sFirst;
    return "/search";
  }
  if (seg[0] === "u" && seg[1]) {
    state.routeParams.id = seg[1];
    var uParams = new URLSearchParams(qs);
    /* S111：?tab= 白名单 = 作品类型/草稿；资源分享 tab 已停用，旧 share/routes/sites 深链收敛到默认。
       ?public=1 是旧链接遗留参数，语义已废弃：保持旧链可达，但清掉以维持 hash 干净。 */
    var U_TABS = ["", "works", "all", "boards", "drivers", "models", "tools", "others", "drafts"];
    var uTab = uParams.get("tab") || "";
    var uDirty = false;
    if (uTab === "share" || uTab === "routes" || uTab === "sites") { uParams.delete("tab"); uTab = ""; uDirty = true; }
    else if (U_TABS.indexOf(uTab) < 0) { uParams.delete("tab"); uTab = ""; uDirty = true; }
    if (uParams.has("public")) { uParams.delete("public"); uDirty = true; }
    if (uDirty) {
      var uQs = uParams.toString();
      try { history.replaceState(null, "", "#/u/" + encodeURIComponent(seg[1]) + (uQs ? "?" + uQs : "")); } catch (_) {}
    }
    state.routeParams.tab = uTab;
    state.routeParams.status = uParams.get("status") || "";
    return "/u";
  }
  if (seg[0] === "me") {
    if (seg[1] === "new" && CONTENT_TYPES.indexOf(seg[2]) >= 0) {
      if (seg[2] === "route" || seg[2] === "site") {
        state.routeParams.redirect = "#/me";
        try { history.replaceState(null, "", "#/me"); } catch (_) { /* ignore */ }
        return "/me";
      }
      state.routeParams.type = seg[2]; return "/me/new";
    }
    if (seg[1] === "edit" && seg[2]) { state.routeParams.id = seg[2]; return "/me/edit"; }
    if (seg[1] === "profile") return "/me/profile";
    /* ?tab=share|routes|sites 旧深链收敛到作品默认 */
    var mParams = new URLSearchParams(qs);
    var mTab = mParams.get("tab") || "";
    if (mTab === "share" || mTab === "routes" || mTab === "sites") {
      try { history.replaceState(null, "", "#/me"); } catch (_) { /* ignore */ }
      state.routeParams.tab = "";
      return "/me";
    }
    return "/me";
  }
  if (seg[0] === "admin") {
    var aParams = new URLSearchParams(qs);
    var aTab = aParams.get("tab") || "";
    if (aTab !== "accounts" && aTab !== "content" && aTab !== "reports") {
      if (aTab) { try { history.replaceState(null, "", "#/admin"); } catch (_) { /* ignore */ } }
      state.routeParams.tab = "";
    } else {
      state.routeParams.tab = aTab;
    }
    return "/admin";
  }
  if (["/login", "/register", "/status", "/admin"].indexOf(base) >= 0) return base;
  return "/";
}

export function navigate(route) {
  var h = "#" + route;
  if (location.hash === h) onRoute();
  else location.hash = h;
}

export var ROUTE_TITLE = {
  "/": "电创导航 · 大学生电子创新协会", "/login": "电创导航 · 登录", "/register": "电创导航 · 注册并申请",
  "/status": "电创导航 · 账号与权限", "/admin": "电创导航 · 管理",
  "/explore": "电创导航 · 成员作品", "/wiki": "电创导航 · 资源库", "/k": "电创导航 · 资料详情",
  "/search": "电创导航 · 搜索",
  "/p": "电创导航 · 内容详情", "/u": "电创导航 · 成员主页", "/tool": "电创导航 · 工具运行",
  "/me": "电创导航 · 我的主页", "/me/new": "电创导航 · 新建内容", "/me/edit": "电创导航 · 编辑内容", "/me/profile": "电创导航 · 我的资料"
};

export function onRoute() {
  /* 离开当前页时中止在途上传（XHR abort）；服务端 reservation 由清理任务收敛。 */
  abortActiveUploads();
  /* 离开探索页前记录滚动位置，返回时还原（只存内存） */
  noteExploreRouteChange(location.hash);
  var prevRoute = state.route;
  state.route = parseRoute();
  if (state.routeParams.redirect) {
    history.replaceState(null, "", state.routeParams.redirect);
    state.routeParams.redirect = "";
  }
  /* 从其他页面进入探索页时强制刷新公开列表：避免发布后返回探索仍看到旧缓存。
   * 探索页内部的分类/搜索/视图切换仍复用缓存。 */
  if (state.route === "/explore" && prevRoute !== "/explore") invalidateExplore();
  if (state.routeParams.legacy) {
    history.replaceState(null, "", state.routeParams.legacy);
    setExplorePrevHash(location.hash);
    state.routeParams.legacy = "";
  }
  /* 离开视图的收尾由 main 注入（如管理台详情缓存），core 不 import 任何视图。 */
  if (hooks.onRouteLeave) hooks.onRouteLeave(state.route);
  renderNav();
  document.title = ROUTE_TITLE[state.route] || "电创导航 · 成员社区";
  clear(viewEl);
  /* 视图渲染入口由 main 注入路由表，core 不 import 任何视图。 */
  var render = routeTable[state.route] || routeTable["/"];
  render();
}

/* ══════════ 对话框（原生 dialog） ══════════ */
export var lastFocused = null;
/* 弹窗打开时锁背景滚动。补偿只按「内容区实际变宽量」加：
 * html 已有 scrollbar-gutter: stable，滚动条隐藏时布局宽度不变（S90 实测 body 宽度 1393→1393），
 * 旧写法用 innerWidth - documentElement.clientWidth 会把这根常驻槽当成被释放的空间，
 * 于是给 body 补等宽 padding，把居中版心推左「半根滚动条」（S90 bug① 根因）。 */
export function lockScroll() {
  var body = document.body;
  var before = body.getBoundingClientRect().width;
  body.style.overflow = "hidden";
  var grow = Math.round(body.getBoundingClientRect().width - before);
  if (grow > 0) body.style.paddingRight = grow + "px";
}
export function unlockScroll() {
  document.body.style.overflow = "";
  document.body.style.paddingRight = "";
}
/* 对话框关闭：解锁滚动 + 焦点归还。用 document 级捕获委托，
   避免 #dlg 在视图重建后被替换成新节点导致监听失效。 */
export function onDialogClosed(ev) {
  var node = ev.target;
  if (!node || node.id !== "dlg") return;
  unlockScroll();
  var target = lastFocused;
  if (target && document.contains(target)) {
    try { target.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
    /* 部分浏览器在 Escape 的 keyup 阶段把焦点移回 body/旧元素；下一拍确认仍无新 dialog 时补一次归还 */
    setTimeout(function () {
      if (!document.body.contains(target)) return;
      if (document.querySelector("dialog#dlg[open]")) return;
      try { target.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
    }, 30);
  }
  lastFocused = null;
}
export function onDialogCancel(ev) {
  var node = ev.target;
  if (!node || node.id !== "dlg") return;
  ev.preventDefault();
  try { node.close(); } catch (_) { /* ignore */ }
}

/* 点遮罩关闭：按下与松开都必须落在 backdrop（dialog 元素自身）。
 * 只按 click 位置判定时，「框内按下 → 拖到框外松开」（选文本、拖拽）也会误关；
 * 这里记录 pointerdown/mousedown 的落点，click 时要求按下点在框外且松开点也在框外：
 *   内→内：不关（面板点击）；内→外：不关（拖出）；外→内：不关（松开点在框内）；
 *   外→外：关闭。Esc 与关闭按钮不受影响；触屏 tap 走同一 pointerdown→click 序列。 */
export var dlgPressOnBackdrop = false;
export function noteDialogPress(ev) {
  var node = ev.target;
  var onBackdrop = false;
  if (node && node.id === "dlg" && node.open) {
    var r = node.getBoundingClientRect();
    onBackdrop = ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
  }
  dlgPressOnBackdrop = onBackdrop;
}

/* 弹窗底层监听：main 启动时调用一次（模块顶层不挂副作用）。 */
export function bindDialogEvents() {
  initToastLayer();
  document.addEventListener("close", onDialogClosed, true);
  /* 兜底：任何路径让 dialog 失去 open 属性（含非 modal 回退、程序化移除）都解锁滚动 */
  try {
    var dlgOpenObserver = new MutationObserver(function () {
      var node = document.getElementById("dlg");
      if (node && !node.hasAttribute("open")) unlockScroll();
    });
    dlgOpenObserver.observe(document.documentElement, {
      subtree: true, attributes: true, attributeFilter: ["open"]
    });
  } catch (_) { /* 老浏览器忽略 */ }
  /* Esc 关闭：原生 cancel + 显式 keydown 双保险（统一走 close，确保解锁与焦点归还） */
  document.addEventListener("cancel", onDialogCancel, true);
  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Escape") return;
    var open = document.querySelector('dialog#dlg[open]');
    if (!open) return;
    ev.preventDefault();
    try { open.close(); } catch (_) { /* ignore */ }
  }, true);
  document.addEventListener("pointerdown", noteDialogPress, true);
  document.addEventListener("mousedown", noteDialogPress, true);
  document.addEventListener("click", function (ev) {
    var node = ev.target;
    var pressedOnBackdrop = dlgPressOnBackdrop;
    dlgPressOnBackdrop = false;
    if (!node || node.id !== "dlg" || !node.open || !pressedOnBackdrop) return;
    var r = node.getBoundingClientRect();
    var outside = ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
    if (!outside) return;
    try { node.close(); } catch (_) { /* ignore */ }
  }, true);
}
export function openDialog(title, bodyNodes, footNodes, trigger) {
  /* 回焦目标：优先显式传入的触发元素（程序化 click 不会自动聚焦按钮） */
  lastFocused = trigger || document.activeElement;
  try { dlg.classList.remove("is-admin-dialog"); } catch (_) { /* ignore */ }
  clear(dlg);
  dlg.appendChild(el("div", { class: "dlg-head" }, el("h2", { id: "dlg-title" }, title)));
  dlg.appendChild(el("div", { class: "dlg-body" }, bodyNodes));
  dlg.appendChild(el("div", { class: "dlg-foot" }, footNodes));
  lockScroll();
  try { dlg.showModal(); } catch (_) { dlg.setAttribute("open", ""); }
}

/* 类型选择卡上的 22px 徽标：复用各类型的现有 glyph 绘制函数 */
export function publishTypeGlyph(type) {
  var node;
  if (type === "model") {
    node = modelGlyphNode();
    node.setAttribute("width", "22");
    node.setAttribute("height", "22");
  }
  else if (type === "tool") node = toolGlyphNode(22);
  else if (type === "other") node = otherGlyphNode(22, 1.6);
  else node = svgIcon(type === "board" ? "chip" : "code", 22);
  node.setAttribute("class", "publish-type-glyph " + (node.getAttribute("class") || ""));
  return node;
}

/* 发布类型选择（最小版）：4 个按钮分两组；选完才进对应表单。 */
export function openPublishDialog(trigger) {
  var intro = el("p", { class: "muted small" }, "选择要发布的内容类型；发布后可在成员中心继续编辑或撤回。");
  var sections = PUBLISH_GROUPS.map(function (group) {
    var grid = el("div", { class: "publish-type-grid" });
    var colored = group.key === "community";
    group.types.forEach(function (type) {
      var meta = PUBLISH_TYPE_META[type];
      var kids = [];
      if (colored) {
        kids.push(el("span", { class: "publish-type-head" }, [
          publishTypeGlyph(type),
          el("span", { class: "publish-type-label" }, meta.label)
        ]));
      } else {
        kids.push(el("span", { class: "publish-type-label" }, meta.label));
      }
      kids.push(el("span", { class: "publish-type-desc" }, meta.desc));
      var b = el("button", {
        class: "publish-type is-" + type + (colored ? " is-colored" : ""), type: "button"
      }, kids);
      b.addEventListener("click", function () {
        try { dlg.close(); } catch (_) { /* ignore */ }
        navigate("/me/new/" + type);
      });
      grid.appendChild(b);
    });
    return el("section", { class: "publish-group" }, [
      el("h3", null, group.label),
      el("p", { class: "muted small" }, group.hint),
      grid
    ]);
  });
  openDialog("发布内容", [intro].concat(sections), [
    el("button", { class: "btn btn-ghost", type: "button", onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } } }, "取消")
  ], trigger);
  var first = dlg.querySelector(".publish-type");
  if (first) { try { first.focus({ preventScroll: true }); } catch (_) { first.focus(); } }
}

/* 顶栏/成员中心共用入口：未登录去登录，未获批去看状态，其余弹类型选择。 */
export function openPublishEntry(trigger) {
  if (!state.session) {
    state.loginNotice = "发布内容需要先登录并获批。";
    navigate("/login");
    return;
  }
  if (state.profile && state.profile.status !== "approved") { navigate("/status"); return; }
  openPublishDialog(trigger);
}

// 通用确认对话框（发布/撤回等）
export function openConfirmDialog(o) {
  var errSlot = el("div", null);
  var cancel = el("button", { class: "btn btn-ghost", type: "button", onclick: function () { dlg.close(); } }, "取消");
  var ok = el("button", { class: "btn " + (o.okClass || "btn-primary"), type: "button" }, o.okLabel || "确认");
  ok.addEventListener("click", async function () {
    ok.disabled = true; cancel.disabled = true; var old = ok.textContent; ok.textContent = "处理中…";
    var r = await o.onRun();
    if (r.ok) { lastFocused = null; try { dlg.close(); } catch (_) { /* ignore */ } if (o.onSuccess) o.onSuccess(r.data); return; }
    ok.disabled = false; cancel.disabled = false; ok.textContent = old;
    if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
    clear(errSlot); errSlot.appendChild(errorBox(r.error));
    if (r.error.code === "STATE_CONFLICT" && o.onConflict) { try { dlg.close(); } catch (_) { /* ignore */ } o.onConflict(); }
  });
  openDialog(o.title, (o.body || []).concat([errSlot]), [cancel, ok]);
}

// 管理操作对话框（reason 必填）
export function openModerateDialog(targetType, targetId, action, title, onDone) {
  var errSlot = el("div", null);
  var reason = makeField({ id: "mod-reason", label: "原因（必填）", textarea: true, rows: 3, maxlength: 500, required: true, placeholder: "如：违规内容 / 重复提交 / 恢复误隐藏", hint: "原因只写行为类别，不要填写真名/学号/联系方式。" });
  var cancel = el("button", { class: "btn btn-ghost", type: "button", onclick: function () { dlg.close(); } }, "取消");
  var ok = el("button", { class: "btn " + (action === "hide" ? "btn-danger" : "btn-primary"), type: "button" }, "确认");
  ok.addEventListener("click", async function () {
    var text = reason.getValue().trim();
    if (!text) { reason.setError("必须填写原因。"); reason.input.focus(); return; }
    if (text.length > 500) { reason.setError("原因不能超过 500 字。"); reason.input.focus(); return; }
    reason.setError("");
    ok.disabled = true; cancel.disabled = true; ok.textContent = "处理中…";
    var r = await Api.adminModerate(targetType, targetId, action, text);
    if (r.ok) { lastFocused = null; try { dlg.close(); } catch (_) { /* ignore */ } toast("操作成功"); invalidateExplore(); if (onDone) onDone(r.data); return; }
    ok.disabled = false; cancel.disabled = false; ok.textContent = "确认";
    if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
    clear(errSlot); errSlot.appendChild(errorBox(r.error));
    if (r.error.code === "STATE_CONFLICT") { try { dlg.close(); } catch (_) { /* ignore */ } if (onDone) onDone(null); }
  });
  openDialog(title, [reason.root, errSlot], [cancel, ok]);
}

// 创作类路由 guard：登录 + 本人 approved（后端仍是边界）

export function isSecureContext() {
  var p = location.protocol, h = location.hostname;
  if (p === "https:") return true;
  if (p === "http:" && (h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1" || /\.localhost$/.test(h))) return true;
  return false;
}

export function closeAuthDialog() {
  lastFocused = null;
  try { if (dlg.open) dlg.close(); } catch (_) { dlg.removeAttribute("open"); }
}

export function resetAuthScopedState() {
  if (hooks.onAuthReset) hooks.onAuthReset();
  state.profile = null;
  state.profileStatusHint = null;
}
