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

  var Api = window.CommunityApi;
  var gate = document.getElementById("env-gate");
  var appEl = document.getElementById("app");
  var navEl = document.getElementById("nav");
  var bannerEl = document.getElementById("config-banner");
  var viewEl = document.getElementById("view");
  var mainEl = document.getElementById("main");
  var toastEl = document.getElementById("toast");
  var dlg = document.getElementById("dlg");

  var STATUS_LABEL = {
    pending: "待审批", approved: "已获批", rejected: "已拒绝",
    disabled: "已停用", deleting: "注销中"
  };
  var POST_STATUS_LABEL = { published: "已发布", draft: "草稿", hidden: "已隐藏" };

  var state = {
    session: null, user: null, profile: null, route: "/", routeParams: {},
    profileStatusHint: null,
    pendingRoute: null, loginEmail: "", loginNotice: "",
    draftApply: null, registerError: null,
    adminRows: [], adminOffset: 0, adminHasMore: false, adminDetail: null,
    adminTab: "accounts", myPosts: [],
    loggingOut: false
  };

  var CONTENT_TYPES = ["board", "driver", "route", "site"];
  var TYPE_LABEL = { board: "板卡 / 硬件", driver: "驱动 / 固件", route: "学习路线", site: "好网站" };

  /* 社区探索只覆盖后端真实存在的两类「项目型」内容；学习路线/站点/官方资料归知识库（契约 §2/§3）。
   * 不设 devlog/discussion 分类：后端枚举里没有这两个类型，前端不造空分类也不混入演示数据。 */
  var EXPLORE_TYPES = ["board", "driver"];
  var EXPLORE_LIMIT = 50;              /* 契约公开列表上限 ≤50 */
  var exploreCache = { rows: null, full: false, error: null, inflight: null };
  var exploreSeed = 1;                 /* 「换一批」只在点击时 +1；只存内存，前端不写 storage */
  var exploreScroll = { hash: "", y: 0 };
  var explorePrevHash = "";
  var exploreLastViewed = "";

  /* ══════════ 安全 DOM 助手（禁止 innerHTML） ══════════ */
  function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  function appendChildren(node, children) {
    if (children == null) return;
    if (!Array.isArray(children)) children = [children];
    for (var i = 0; i < children.length; i++) {
      var c = children[i];
      if (c == null || c === false) continue;
      if (Array.isArray(c)) { appendChildren(node, c); continue; }
      if (typeof c === "string" || typeof c === "number") node.appendChild(document.createTextNode(String(c)));
      else node.appendChild(c);
    }
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!hasOwn(attrs, k)) continue;
        var v = attrs[k];
        if (v == null || v === false) continue;
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k === "value" && (tag === "input" || tag === "textarea" || tag === "select")) node.value = v;
        else if (k === "dataset") { for (var d in v) { if (hasOwn(v, d)) node.dataset[d] = v[d]; } }
        else if (k.slice(0, 2) === "on" && typeof v === "function") node.addEventListener(k.slice(2), v);
        else if (v === true) node.setAttribute(k, "");
        else node.setAttribute(k, String(v));
      }
    }
    appendChildren(node, children);
    return node;
  }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function card(children) { return el("div", { class: "card" }, children); }
  function heading(tag, text) { return el(tag, { tabindex: "-1", "data-autofocus": "true" }, text); }

  function focusHeading(container) {
    var target = (container || viewEl).querySelector("[data-autofocus]");
    if (target) { try { target.focus({ preventScroll: true }); } catch (_) { target.focus(); } }
  }

  function fmtDate(iso) {
    if (!iso) return "—";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function badge(status) {
    var label = STATUS_LABEL[status] || status || "未知";
    return el("span", { class: "badge badge-" + (status || "unknown") }, label);
  }

  /* ══════════ 提示 / 错误 ══════════ */
  var toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    // 强制 reflow 以触发过渡
    void toastEl.offsetWidth;
    toastEl.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove("show");
      setTimeout(function () { toastEl.hidden = true; }, 220);
    }, 6000);
  }

  function errorBox(err, onRetry) {
    var msg = Api.friendly(err);
    var meta = [];
    if (err && err.code) meta.push("代码 " + err.code);
    if (err && err.requestId) meta.push("请求编号 " + err.requestId);
    var kids = [el("p", null, msg)];
    if (meta.length) kids.push(el("p", { class: "err-meta" }, meta.join(" · ")));
    if (onRetry) kids.push(el("div", { class: "btn-row" }, el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: onRetry }, "重试")));
    return el("div", { class: "error-box", role: "alert" }, kids);
  }

  function maybeHandleAuthError(err) {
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
  function makeField(o) {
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

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var STUDENT_RE = /^[A-Za-z0-9]{4,20}$/;

  // 申请资料字段（昵称/真名/学号/备注/联系方式），返回 refs 与校验
  function buildApplyFields(prefix, prefill, disabled) {
    prefill = prefill || {};
    var nickname = makeField({ id: prefix + "-nickname", label: "公开昵称", required: true, maxlength: 24, autocomplete: "nickname", placeholder: "2–24 字，获批后对外可见", hint: "2–24 字；获批后公开，需唯一。", value: prefill.nickname || "", disabled: disabled });
    var realName = makeField({ id: prefix + "-realname", label: "真实姓名", required: true, maxlength: 40, autocomplete: "name", placeholder: "2–40 字", privateHint: "仅本人与管理员可见，用于审批，不会公开。", value: prefill.real_name || "", disabled: disabled });
    var studentId = makeField({ id: prefix + "-studentid", label: "学号", required: true, maxlength: 20, autocomplete: "off", placeholder: "4–20 位字母或数字", pattern: "[A-Za-z0-9]{4,20}", privateHint: "仅本人与管理员可见，不会公开。", value: prefill.student_id || "", disabled: disabled });
    var applyNote = makeField({ id: prefix + "-note", label: "申请备注（可选）", textarea: true, rows: 3, maxlength: 500, autocomplete: "off", placeholder: "想加入的方向、说明等，≤500 字", privateHint: "仅本人与管理员可见。", value: prefill.apply_note || "", disabled: disabled });
    var contact = makeField({ id: prefix + "-contact", label: "联系方式（可选）", maxlength: 120, autocomplete: "off", placeholder: "供管理员线下转交密码重置链接，≤120 字", privateHint: "仅本人与管理员可见。", value: prefill.contact || "", disabled: disabled });
    var refs = { nickname: nickname, real_name: realName, student_id: studentId, apply_note: applyNote, contact: contact };
    var nodes = [nickname.root, realName.root, studentId.root, applyNote.root, contact.root];

    function validate() {
      var values = {
        nickname: nickname.getValue().trim(),
        real_name: realName.getValue().trim(),
        student_id: studentId.getValue().trim(),
        apply_note: applyNote.getValue().trim(),
        contact: contact.getValue().trim()
      };
      var firstBad = null;
      function check(ref, ok, msg) { ref.setError(ok ? "" : msg); if (!ok && !firstBad) firstBad = ref.input; return ok; }
      var ok = true;
      ok = check(nickname, values.nickname.length >= 2 && values.nickname.length <= 24, "昵称需 2–24 字。") && ok;
      ok = check(realName, values.real_name.length >= 2 && values.real_name.length <= 40, "真实姓名需 2–40 字。") && ok;
      ok = check(studentId, STUDENT_RE.test(values.student_id), "学号需 4–20 位字母或数字。") && ok;
      ok = check(applyNote, values.apply_note.length <= 500, "备注不能超过 500 字。") && ok;
      ok = check(contact, values.contact.length <= 120, "联系方式不能超过 120 字。") && ok;
      if (firstBad) firstBad.focus();
      return { ok: ok, values: values };
    }
    return { nodes: nodes, refs: refs, validate: validate };
  }

  /* ══════════ 导航 / 路由 ══════════ */
  function setSession(session) {
    state.session = session || null;
    state.user = session ? session.user : null;
    if (!session) state.profileStatusHint = null;
  }
  function isAdminHint() {
    return !!(state.user && state.user.app_metadata && state.user.app_metadata.role === "admin");
  }

  function navItem(href, label, active, cls, title) {
    var a = el("a", { href: href, class: cls || null, title: title || null }, label);
    if (active) a.setAttribute("aria-current", "page");
    return a;
  }

  /* 真实头像菜单：身份只来自真实会话；未登录为访客菜单，不提供任何演示身份切换。 */
  function avatarMenu(onLogout) {
    var nick = state.profile && state.profile.nickname ? String(state.profile.nickname).trim() : "";
    var initial = nick ? nick.charAt(0).toUpperCase() : (state.session ? "我" : "访");
    var btn = el("button", {
      class: "nav-avatar", type: "button", "aria-haspopup": "true", "aria-expanded": "false",
      "aria-controls": "nav-account-menu", "aria-label": state.session ? "账号菜单" : "访客菜单"
    }, initial);
    var menu = el("div", { class: "nav-menu", id: "nav-account-menu", role: "menu", hidden: true });
    var entries = [];
    if (!state.session) {
      entries.push({ label: "登录", href: "#/login" });
      entries.push({ label: "注册并申请", href: "#/register" });
      entries.push({ sep: true });
      entries.push({ label: "浏览公开内容", href: "#/explore" });
    } else {
      entries.push({ label: "我的主页", href: "#/u/" + encodeURIComponent(state.user.id) });
      entries.push({ label: "成员中心", href: "#/me" });
      if (isAdminHint()) entries.push({ label: "管理", href: "#/admin" });
      entries.push({ sep: true });
      entries.push({ label: "退出", run: onLogout });
    }
    entries.forEach(function (it) {
      if (it.sep) { menu.appendChild(el("div", { class: "nav-menu-sep", role: "separator" })); return; }
      if (it.run) {
        menu.appendChild(el("button", { class: "nav-menu-item", type: "button", role: "menuitem", onclick: function () { close(false); it.run(); } }, it.label));
      } else {
        menu.appendChild(el("a", { class: "nav-menu-item", role: "menuitem", href: it.href, onclick: function () { close(false); } }, it.label));
      }
    });
    var wrap = el("div", { class: "nav-account" }, [btn, menu]);

    function focusables() { return Array.prototype.slice.call(menu.querySelectorAll(".nav-menu-item")); }
    function open() {
      menu.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      document.addEventListener("click", onDocClick, true);
      document.addEventListener("keydown", onKey);
      var first = focusables()[0];
      if (first) { try { first.focus({ preventScroll: true }); } catch (_) { first.focus(); } }
    }
    function close(restoreFocus) {
      if (menu.hidden) return;
      menu.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("click", onDocClick, true);
      document.removeEventListener("keydown", onKey);
      if (restoreFocus) { try { btn.focus({ preventScroll: true }); } catch (_) { btn.focus(); } }
    }
    function onDocClick(ev) { if (!wrap.contains(ev.target)) close(false); }
    function onKey(ev) {
      if (ev.key === "Escape") { ev.preventDefault(); close(true); return; }
      if (ev.key === "Tab") { close(false); return; }
      if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
      ev.preventDefault();
      var list = focusables();
      if (!list.length) return;
      var i = list.indexOf(document.activeElement);
      var next = ev.key === "ArrowDown" ? (i + 1) % list.length : (i - 1 + list.length) % list.length;
      list[next].focus();
    }
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (menu.hidden) open(); else close(true);
    });
    return wrap;
  }

  function renderNav() {
    clear(navEl);
    navEl.appendChild(navItem("#/", "首页", state.route === "/"));
    navEl.appendChild(navItem("#/explore", "社区探索", state.route === "/explore"));
    navEl.appendChild(navItem("#/wiki", "知识库", state.route === "/wiki" || state.route === "/k"));
    navEl.appendChild(el("a", { class: "btn btn-primary btn-sm nav-publish", href: "#/me/new/board" }, "发布内容"));
    navEl.appendChild(avatarMenu(doLogout));
  }

  /* 成员中心分栏：内容与草稿 / 账号与权限 / 管理台（仅管理员）；深链仍是真实路由 */
  function meTabs(active) {
    var items = [
      { key: "content", label: "内容与草稿", href: "#/me" },
      { key: "account", label: "账号与权限", href: "#/status" }
    ];
    if (isAdminHint()) items.push({ key: "admin", label: "管理台", href: "#/admin" });
    return el("nav", { class: "mc-tabs", "aria-label": "成员中心" }, items.map(function (it) {
      var a = el("a", { class: "mc-tab", href: it.href }, it.label);
      if (it.key === active) a.setAttribute("aria-current", "page");
      return a;
    }));
  }

  async function doLogout() {
    state.loggingOut = true;
    await Api.signOut();
    setSession(null);
    clearAdminDetailCache();
    state.profile = null; state.profileStatusHint = null; state.adminRows = []; state.adminHasMore = false; state.adminDetail = null; state.draftApply = null; state.myPosts = [];
    renderNav();
    toast("已退出登录");
    navigate("/");
    state.loggingOut = false;
  }

  function parseRoute() {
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
    if (seg[0] === "k" && seg[1]) {
      try { state.routeParams.id = decodeURIComponent(seg[1]); } catch (_) { state.routeParams.id = seg[1]; }
      return "/k";
    }
    if (seg[0] === "wiki") {
      var wsp = new URLSearchParams(qs);
      var wtab = wsp.get("tab") || "routes";
      if (WIKI_TABS.map(function (t) { return t.key; }).indexOf(wtab) < 0) wtab = "routes";
      state.routeParams.tab = wtab;
      state.routeParams.q = wsp.get("q") || "";
      return "/wiki";
    }
    if (seg[0] === "u" && seg[1]) { state.routeParams.id = seg[1]; return "/u"; }
    if (seg[0] === "me") {
      if (seg[1] === "new" && CONTENT_TYPES.indexOf(seg[2]) >= 0) { state.routeParams.type = seg[2]; return "/me/new"; }
      if (seg[1] === "edit" && seg[2]) { state.routeParams.id = seg[2]; return "/me/edit"; }
      if (seg[1] === "profile") return "/me/profile";
      return "/me";
    }
    if (["/login", "/register", "/status", "/admin"].indexOf(base) >= 0) return base;
    return "/";
  }

  function navigate(route) {
    var h = "#" + route;
    if (location.hash === h) onRoute();
    else location.hash = h;
  }

  var ROUTE_TITLE = {
    "/": "首页", "/login": "登录", "/register": "注册并申请", "/status": "我的状态", "/admin": "管理",
    "/explore": "社区探索", "/wiki": "知识库", "/k": "资料详情", "/p": "内容详情", "/u": "成员主页",
    "/me": "成员中心", "/me/new": "新建内容", "/me/edit": "编辑内容", "/me/profile": "我的资料"
  };

  function onRoute() {
    /* 离开探索页前记录滚动位置，返回时还原（只存内存） */
    if (explorePrevHash.indexOf("#/explore") === 0 && location.hash !== explorePrevHash) {
      exploreScroll = { hash: explorePrevHash, y: window.scrollY };
    }
    explorePrevHash = location.hash;
    state.route = parseRoute();
    if (state.routeParams.legacy) {
      history.replaceState(null, "", state.routeParams.legacy);
      explorePrevHash = location.hash;
      state.routeParams.legacy = "";
    }
    if (state.route !== "/admin") clearAdminDetailCache();
    renderNav();
    mainEl.classList.toggle("is-wide", state.route === "/" || state.route === "/explore" || state.route === "/wiki" || state.route === "/k");
    document.title = "电创导航 · 成员社区 · " + (ROUTE_TITLE[state.route] || "首页");
    clear(viewEl);
    state.registerError = null;
    switch (state.route) {
      case "/login": renderLogin(); break;
      case "/register": renderRegister(); break;
      case "/status": renderStatus(); break;
      case "/admin": renderAdmin(); break;
      case "/explore": renderExplore(); break;
      case "/wiki": renderWiki(); break;
      case "/k": renderWikiDoc(); break;
      case "/p": renderPost(); break;
      case "/u": renderUser(); break;
      case "/me": renderMe(); break;
      case "/me/new": renderMeNew(); break;
      case "/me/edit": renderMeEdit(); break;
      case "/me/profile": renderProfileEdit(); break;
      default: renderHome(); break;
    }
  }

  /* ══════════ 视图：首页（06 产品式，真实数据） ══════════ */
  async function renderHome() {
    var hero = el("section", { class: "home-hero" }, [
      el("p", { class: "dc-kicker" }, "COMMUNITY / 电创导航"),
      heading("h1", "让动手更快开始"),
      el("p", { class: "home-sub" }, "协会成员的板卡与驱动项目，这里公开分享；官方器件手册、工具与课业资料在知识库。"),
      el("div", { class: "home-cta" }, [
        el("a", { class: "btn btn-primary", href: "#/explore" }, "进入社区"),
        el("a", { class: "btn btn-ghost", href: "#/wiki" }, "浏览知识库")
      ])
    ]);

    var entries = el("section", { class: "home-entries", "aria-label": "内容入口" }, [
      el("a", { class: "home-entry", href: "#/explore" }, [
        el("span", { class: "home-entry-kicker" }, "EXPLORE"),
        el("span", { class: "home-entry-name" }, "社区探索"),
        el("span", { class: "home-entry-desc" }, "成员分享的板卡与驱动，按推荐或最新浏览。")
      ]),
      el("a", { class: "home-entry", href: "#/wiki" }, [
        el("span", { class: "home-entry-kicker" }, "WIKI"),
        el("span", { class: "home-entry-name" }, "知识库"),
        el("span", { class: "home-entry-desc" }, "器件手册、在线工具、课业传承与成员路线。")
      ]),
      el("a", { class: "home-entry", href: "#/me" }, [
        el("span", { class: "home-entry-kicker" }, "MEMBER"),
        el("span", { class: "home-entry-name" }, "成员中心"),
        el("span", { class: "home-entry-desc" }, state.session ? "我的内容、账号与权限。" : "登录或注册后申请加入。")
      ])
    ]);

    var worksBox = el("div", { class: "home-works-body" });
    var works = el("section", { class: "home-works" }, [
      el("div", { class: "home-section-head" }, [
        el("h2", null, "成员作品"),
        el("a", { class: "home-more", href: "#/explore" }, "全部作品")
      ]),
      worksBox
    ]);

    var kids = [hero, entries, works];
    if (!state.session) {
      kids.push(el("section", { class: "home-join" }, [
        el("h2", null, "如何加入"),
        el("ol", { class: "steps" }, [
          el("li", null, "注册账号：填写邮箱与密码（密码至少 8 位）。"),
          el("li", null, "提交申请：公开昵称必填；真实姓名、学号必填，仅管理员可见。"),
          el("li", null, "等待管理员审批：页面会显示状态，不承诺时长。"),
          el("li", null, "获批后即可创作：发布草稿、评论、编辑公开资料。")
        ]),
        el("div", { class: "btn-row" }, [
          el("a", { class: "btn btn-primary", href: "#/register" }, "注册并申请"),
          el("a", { class: "btn btn-ghost", href: "#/login" }, "登录")
        ])
      ]));
    }
    appendChildren(viewEl, kids);
    focusHeading();

    var latest = await Api.listPublished({ limit: 6 });
    clear(worksBox);
    if (!latest.ok) {
      worksBox.appendChild(latest.error.code === "NOT_CONFIGURED"
        ? el("p", { class: "muted small" }, "后端未配置，暂无法加载公开内容。")
        : errorBox(latest.error, function () { renderHome(); }));
      return;
    }
    var rows = (Array.isArray(latest.data) ? latest.data : [])
      .filter(function (row) { return EXPLORE_TYPES.indexOf(row.type) >= 0; })
      .slice(0, 3);
    if (!rows.length) {
      worksBox.appendChild(emptyBlock({
        title: "还没有公开作品",
        text: "社区里的板卡与驱动发布后会出现在这里。",
        actions: [el("a", { class: "btn btn-primary", href: "#/me/new/board" }, "发布内容")]
      }));
      return;
    }
    worksBox.appendChild(el("ul", { class: "xfeed xfeed-home" }, rows.map(function (row) { return exploreCard(row, []); })));
  }

  /* ══════════ 视图：登录 ══════════ */
  function renderLogin() {
    if (state.session) { renderAlreadyLoggedIn(); return; }
    var kids = [];
    kids.push(el("p", { class: "pane-kicker" }, "COMMUNITY / 登录"));
    kids.push(heading("h1", "登录"));
    if (state.loginNotice) kids.push(el("div", { class: "banner banner-info" }, el("p", null, state.loginNotice)));

    var email = makeField({ id: "login-email", label: "邮箱", type: "email", required: true, autocomplete: "username", placeholder: "you@example.com", value: state.loginEmail || "" });
    var pass = makeField({ id: "login-pass", label: "密码", type: "password", required: true, autocomplete: "current-password", placeholder: "输入密码" });
    var errSlot = el("div", null);
    var submit = el("button", { class: "btn btn-primary", type: "submit", disabled: !Api.configState.configured }, "登录");
    var form = el("form", { class: "form", novalidate: true }, [
      email.root, pass.root, errSlot,
      el("div", { class: "form-actions" }, submit),
      el("p", { class: "form-foot" }, "忘记密码？第一版不支持自助找回，请联系管理员人工重置。"),
      el("p", { class: "form-foot" }, ["还没有账号？", el("a", { href: "#/register" }, "注册并申请")])
    ]);
    form.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      clear(errSlot);
      var e = email.getValue().trim(), p = pass.getValue();
      var ok = true;
      email.setError(EMAIL_RE.test(e) ? "" : "请输入正确的邮箱。"); if (!EMAIL_RE.test(e)) ok = false;
      pass.setError(p ? "" : "请输入密码。"); if (!p) ok = false;
      if (!ok) { (EMAIL_RE.test(e) ? pass.input : email.input).focus(); return; }
      submit.disabled = true; submit.textContent = "登录中…";
      var r = await Api.signIn(e, p);
      submit.disabled = false; submit.textContent = "登录";
      if (!r.ok) { errSlot.appendChild(errorBox(r.error)); return; }
      setSession(r.data.session);
      state.profile = null;
      state.profileStatusHint = null;
      state.loginNotice = "";
      toast("欢迎回来");
      var dest = state.draftApply ? "/register" : (state.pendingRoute || "/status");
      state.pendingRoute = null;
      navigate(dest);
    });

    kids.push(card(form));
    appendChildren(viewEl, kids);
    focusHeading();
  }

  function renderAlreadyLoggedIn() {
    appendChildren(viewEl, [
      el("p", { class: "pane-kicker" }, "COMMUNITY / 登录"),
      heading("h1", "你已登录"),
      card([
        el("p", { class: "lead" }, "当前已处于登录状态，无需重复登录。"),
        el("div", { class: "btn-row" }, [
          el("a", { class: "btn btn-primary", href: "#/status" }, "前往我的状态"),
          el("button", { class: "btn btn-ghost", type: "button", onclick: doLogout }, "退出登录")
        ])
      ])
    ]);
    focusHeading();
  }

  /* ══════════ 视图：注册并申请 ══════════ */
  function renderRegister() {
    if (state.session) { renderRegisterLoggedIn(); return; }
    renderRegisterAnonymous();
  }

  function renderRegisterAnonymous() {
    var disabled = !Api.configState.configured;
    var kids = [];
    kids.push(el("p", { class: "pane-kicker" }, "COMMUNITY / 注册"));
    kids.push(heading("h1", "注册并申请"));
    kids.push(el("p", { class: "lead" }, "先用邮箱与密码注册账号，再提交申请。真实姓名、学号必填，仅管理员可见。"));
    if (disabled) kids.push(el("div", { class: "banner banner-warn" }, el("p", null, "后端未配置，暂不能提交。请管理员完成 community/config.js 配置后刷新。")));

    var email = makeField({ id: "reg-email", label: "邮箱", type: "email", required: true, autocomplete: "email", placeholder: "you@example.com", disabled: disabled });
    var pass = makeField({ id: "reg-pass", label: "密码", type: "password", required: true, minlength: 8, autocomplete: "new-password", placeholder: "至少 8 位", hint: "至少 8 位。第一版无邮件验证，请牢记密码。", disabled: disabled });
    var apply = buildApplyFields("reg", state.draftApply, disabled);
    var errSlot = el("div", null);
    var submit = el("button", { class: "btn btn-primary", type: "submit", disabled: disabled }, "注册并提交申请");

    var form = el("form", { class: "form", novalidate: true }, [
      email.root, pass.root,
      el("h2", null, "申请资料"),
      el("p", { class: "fieldset-note" }, "公开昵称获批后对外可见；真实姓名、学号、备注、联系方式仅本人与管理员可见。"),
      apply.nodes, errSlot,
      el("div", { class: "form-actions" }, submit),
      el("p", { class: "form-foot" }, ["已有账号？", el("a", { href: "#/login" }, "直接登录")])
    ]);

    form.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      clear(errSlot);
      if (disabled) return;
      var e = email.getValue().trim(), p = pass.getValue();
      var ok = true;
      email.setError(EMAIL_RE.test(e) ? "" : "请输入正确的邮箱。"); if (!EMAIL_RE.test(e)) ok = false;
      pass.setError(p.length >= 8 ? "" : "密码至少 8 位。"); if (p.length < 8) ok = false;
      var av = apply.validate();
      if (!ok) { (EMAIL_RE.test(e) ? pass.input : email.input).focus(); return; }
      if (!av.ok) return;

      submit.disabled = true; submit.textContent = "注册中…";
      var su = await Api.signUp(e, p);
      if (!su.ok) {
        submit.disabled = false; submit.textContent = "注册并提交申请";
        errSlot.appendChild(errorBox(su.error));
        return;
      }
      if (su.data.session) {
        setSession(su.data.session);
        submit.textContent = "提交申请中…";
        var ap = await Api.apply(av.values);
        if (ap.ok) {
          state.draftApply = null;
          state.profileStatusHint = ap.data && ap.data.status ? ap.data.status : "pending";
          toast("申请已提交，等待管理员审批");
          navigate("/status");
        } else {
          // 账号已创建且有会话，但申请失败：保留资料，转为登录态申请重试
          state.draftApply = av.values;
          state.registerError = ap.error;
          submit.disabled = false; submit.textContent = "注册并提交申请";
          if (!maybeHandleAuthError(ap.error)) navigate("/register");
        }
      } else {
        // 需要登录后才能提交申请（如项目仍开启邮件确认）：不伪造成功
        state.draftApply = Object.assign({ email: e }, av.values);
        state.loginEmail = e;
        state.loginNotice = "账号已创建，但需要登录后才能提交申请。请先登录，登录后将继续提交你的申请。";
        toast("账号已创建，请先登录");
        navigate("/login");
      }
    });

    kids.push(card(form));
    appendChildren(viewEl, kids);
    focusHeading();
  }

  async function renderRegisterLoggedIn() {
    var kids = [];
    kids.push(el("p", { class: "pane-kicker" }, "COMMUNITY / 申请"));
    kids.push(heading("h1", "提交申请"));
    var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在读取你的申请状态…"]);
    kids.push(loadSlot);
    appendChildren(viewEl, kids);
    focusHeading();

    var pr = await Api.getMyProfile();
    if (!pr.ok) {
      clear(loadSlot);
      if (maybeHandleAuthError(pr.error)) return;
      loadSlot.appendChild(errorBox(pr.error, function () { onRoute(); }));
      return;
    }
    var profile = pr.data;
    if (profile && profile.status === "approved") { navigate("/status"); return; }
    if (profile && (profile.status === "disabled" || profile.status === "deleting")) {
      clear(loadSlot);
      loadSlot.appendChild(card([
        el("div", { class: "status-head" }, [badge(profile.status)]),
        el("p", { class: "lead" }, profile.status === "disabled" ? "账号已停用，无法提交申请。请联系管理员。" : "账号正在删除，无法提交申请。"),
        el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost", href: "#/status" }, "查看我的状态"))
      ]));
      return;
    }

    var prefill = state.draftApply || {};
    var pv = await Api.getMyPrivate();
    if (pv.ok && pv.data) {
      prefill = {
        nickname: (profile && profile.nickname) || prefill.nickname || "",
        real_name: pv.data.real_name || prefill.real_name || "",
        student_id: pv.data.student_id || prefill.student_id || "",
        apply_note: pv.data.apply_note || prefill.apply_note || "",
        contact: pv.data.contact || prefill.contact || ""
      };
      if (profile && profile.nickname) prefill.nickname = profile.nickname;
    } else if (profile && profile.nickname) {
      prefill.nickname = profile.nickname;
    }

    var title = !profile ? "提交申请" : (profile.status === "rejected" ? "重新提交申请" : "更新申请");
    clear(viewEl);
    var head = [el("p", { class: "pane-kicker" }, "COMMUNITY / 申请"), heading("h1", title)];
    if (state.registerError) head.push(errorBox(state.registerError));
    if (!Api.configState.configured) head.push(el("div", { class: "banner banner-warn" }, el("p", null, "后端未配置，暂不能提交。")));
    var form = buildApplyForm({
      prefix: "regli", prefill: prefill, disabled: !Api.configState.configured,
      submitLabel: "提交申请",
      onSuccess: function () { state.draftApply = null; toast("申请已提交，等待管理员审批"); navigate("/status"); }
    });
    head.push(card(form));
    appendChildren(viewEl, head);
    focusHeading();
  }

  // 共享：登录态申请表单（仅 account-apply）
  function buildApplyForm(o) {
    var apply = buildApplyFields(o.prefix, o.prefill, o.disabled);
    var errSlot = el("div", null);
    var submit = el("button", { class: "btn btn-primary", type: "submit", disabled: o.disabled }, o.submitLabel || "提交申请");
    var form = el("form", { class: "form", novalidate: true }, [
      el("p", { class: "fieldset-note" }, "公开昵称获批后对外可见；真实姓名、学号、备注、联系方式仅本人与管理员可见。"),
      apply.nodes, errSlot,
      el("div", { class: "form-actions" }, submit)
    ]);
    form.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      clear(errSlot);
      if (o.disabled) return;
      var v = apply.validate();
      if (!v.ok) return;
      submit.disabled = true; var old = submit.textContent; submit.textContent = "提交中…";
      var r = await Api.apply(v.values);
      submit.disabled = false; submit.textContent = old;
      if (r.ok) { if (o.onSuccess) o.onSuccess(r.data); }
      else {
        if (maybeHandleAuthError(r.error)) return;
        errSlot.appendChild(errorBox(r.error));
      }
    });
    return form;
  }

  /* ══════════ 视图：本人状态 ══════════ */
  async function renderStatus() {
    var kids = [meTabs("account")];
    kids.push(el("p", { class: "pane-kicker" }, "MEMBER / 账号与权限"));
    kids.push(heading("h1", "账号与权限"));
    if (!state.session) {
      kids.push(card([
        el("p", { class: "lead" }, "请先登录后再查看你的申请状态。"),
        el("div", { class: "btn-row" }, el("button", {
          class: "btn btn-primary", type: "button",
          onclick: function () { state.pendingRoute = "/status"; navigate("/login"); }
        }, "去登录"))
      ]));
      appendChildren(viewEl, kids); focusHeading(); return;
    }
    var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在读取状态…"]);
    kids.push(loadSlot);
    appendChildren(viewEl, kids);
    focusHeading();

    // 首次登录也并行：private 为本人自读，approved 会忽略其结果且不因它报错。
    var profilePromise = Api.getMyProfile();
    var privatePromise = Api.getMyPrivate();
    var pr = await profilePromise;
    if (!pr.ok) {
      clear(loadSlot);
      if (maybeHandleAuthError(pr.error)) return;
      loadSlot.appendChild(errorBox(pr.error, function () { onRoute(); }));
      return;
    }
    var profile = pr.data;
    state.profile = profile;
    state.profileStatusHint = profile ? profile.status : null;
    clear(loadSlot);

    if (!profile) {
      loadSlot.appendChild(card([
        el("p", { class: "lead" }, "你还没有提交申请。注册账号后需提交申请，等待管理员审批。"),
        el("div", { class: "btn-row" }, el("a", { class: "btn btn-primary", href: "#/register" }, "去提交申请"))
      ]));
      renderNav();
      return;
    }

    var status = profile.status;
    var block = [];
    block.push(el("div", { class: "status-head" }, [badge(status), el("span", { class: "muted small" }, "昵称：" + (profile.nickname || "（未填写）"))]));

    if (status === "approved") {
      block.push(el("p", { class: "lead" }, "账号已获批，创作功能将在下一步开放。"));
      block.push(el("p", { class: "muted small" }, "当前第一版仅完成账号审批，创作功能尚未开放，暂无可操作内容。"));
    } else if (status === "pending") {
      block.push(el("p", { class: "lead" }, "申请已提交，等待管理员审批。审批期间不会开放创作功能，也不承诺时长。"));
      block.push(el("dl", { class: "kv" }, [el("dt", null, "申请时间"), el("dd", null, fmtDate(profile.created_at))]));
    } else if (status === "rejected") {
      block.push(el("p", { class: "lead" }, "申请未通过。你可以修改资料后重新提交，或联系管理员了解原因。"));
      block.push(el("dl", { class: "kv" }, [el("dt", null, "申请时间"), el("dd", null, fmtDate(profile.created_at))]));
    } else if (status === "disabled") {
      block.push(el("p", { class: "lead" }, "账号已停用，请联系管理员。停用期间无法读写社区内容。"));
    } else if (status === "deleting") {
      block.push(el("p", { class: "lead" }, "账号正在删除，不可恢复。删除完成前无法使用社区功能。"));
    } else {
      block.push(el("p", { class: "lead" }, "当前账号状态：" + status + "。"));
    }
    loadSlot.appendChild(card(block));

    // pending / rejected 可更新或重交申请
    if (status === "pending" || status === "rejected") {
      var pv = privatePromise ? await privatePromise : await Api.getMyPrivate();
      if (!pv.ok) {
        if (maybeHandleAuthError(pv.error)) return;
        appendPrivateLoadFailure(pv.error || Api.makeError("UPSTREAM_ERROR", ""));
        renderNav();
        return;
      }
      if (!pv.data || !pv.data.real_name || !pv.data.student_id) {
        appendPrivateLoadFailure(Api.makeError("UPSTREAM_ERROR", ""));
        renderNav();
        return;
      }
      var prefill = {
        nickname: profile.nickname || "",
        real_name: pv.data.real_name || "",
        student_id: pv.data.student_id || "",
        apply_note: pv.data.apply_note || "",
        contact: pv.data.contact || ""
      };
      var formCard = card([
        el("h2", null, status === "pending" ? "更新申请" : "重新提交申请"),
        el("p", { class: "muted small" }, "修改后重新提交将回到待审批状态。真实姓名/学号如需变更，approved 账号须由管理员处理。"),
        buildApplyForm({
          prefix: "status", prefill: prefill, disabled: !Api.configState.configured,
          submitLabel: status === "pending" ? "更新申请" : "重新提交",
          onSuccess: function () { state.profileStatusHint = "pending"; toast("已提交，等待管理员审批"); onRoute(); }
        })
      ]);
      loadSlot.appendChild(formCard);
    }
    renderNav();

    function appendPrivateLoadFailure(err) {
      var retry = el("button", {
        class: "btn btn-ghost", type: "button",
        onclick: function () { onRoute(); }
      }, "重试读取");
      loadSlot.appendChild(card([
        el("p", { class: "lead" }, "无法读取已保存的申请资料。为避免用空白覆盖旧备注/联系方式，本次不能提交。"),
        el("div", { class: "btn-row" }, retry),
        errorBox(err)
      ]));
      try { retry.focus(); } catch (_) { /* ignore */ }
    }
  }

  /* ══════════ 视图：管理员审批 ══════════ */
  var adminListEl = null, adminDetailEl = null, adminCountEl = null, adminBodyEl = null;
  var adminRefreshBtn = null, adminRefreshStatusEl = null;
  var adminDetailCache = new Map(), adminDetailInflight = new Map();
  var adminDetailEpoch = 0, adminDetailSeq = 0;

  function clearAdminDetailCache() {
    adminDetailEpoch++;
    adminDetailCache.clear();
    adminDetailInflight.clear();
  }

  function setAdminRefreshBusy(busy) {
    if (adminRefreshBtn) {
      adminRefreshBtn.disabled = !!busy;
      adminRefreshBtn.textContent = busy ? "刷新中…" : "刷新列表";
    }
    if (adminListEl) {
      if (busy) adminListEl.setAttribute("aria-busy", "true");
      else adminListEl.removeAttribute("aria-busy");
    }
  }

  async function renderAdmin() {
    var kids = [meTabs("admin")];
    kids.push(el("p", { class: "pane-kicker" }, "MEMBER / 管理台"));
    kids.push(heading("h1", "管理台"));

    if (!state.session) {
      kids.push(card([
        el("p", { class: "lead" }, "请先使用管理员账号登录。"),
        el("div", { class: "btn-row" }, el("button", {
          class: "btn btn-primary", type: "button",
          onclick: function () { state.pendingRoute = "/admin"; navigate("/login"); }
        }, "去登录")),
        el("p", { class: "admin-guard" }, "前端判断仅为引导；真正的安全边界在后端，每次调用都会实时校验管理员身份与本人获批状态。")
      ]));
      appendChildren(viewEl, kids); focusHeading(); return;
    }
    if (!isAdminHint()) {
      kids.push(card([
        el("p", { class: "lead" }, "该页面仅管理员可用。你的账号不是管理员。"),
        el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost", href: "#/status" }, "返回我的状态")),
        el("p", { class: "admin-guard" }, "管理员身份只来自服务端 app_metadata，前端无法提权；后端会再次校验。")
      ]));
      appendChildren(viewEl, kids); focusHeading(); return;
    }

    var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在校验管理员状态…"]);
    kids.push(loadSlot);
    appendChildren(viewEl, kids); focusHeading();

    // session app_metadata 角色只是前置；profile 校验与 list 并行启动，后端 admin-read 仍是权限边界。
    var profilePromise = Api.getMyProfile();
    var listPromise = Api.adminRead("pending_applications", { limit: 50, offset: 0 });
    var pr = await profilePromise;
    if (state.route !== "/admin") return;
    if (!pr.ok) {
      clear(loadSlot);
      if (maybeHandleAuthError(pr.error)) return;
      loadSlot.appendChild(errorBox(pr.error, function () { onRoute(); }));
      return;
    }
    if (!pr.data || pr.data.status !== "approved") {
      clear(loadSlot);
      var st = pr.data ? pr.data.status : "无资料";
      loadSlot.appendChild(card([
        el("p", { class: "lead" }, "管理员账号需处于「已获批」状态才能审批。当前状态：" + (STATUS_LABEL[st] || st) + "。"),
        el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost", href: "#/status" }, "返回我的状态")),
        el("p", { class: "admin-guard" }, "后端会实时校验本人 profiles.status='approved'，停用/注销立即失效。")
      ]));
      return;
    }
    state.profile = pr.data;

    clear(viewEl);
    var tabBar = el("div", { class: "tabs", role: "tablist", "aria-label": "管理视图" }, [
      adminTabBtn("accounts", "账号审批"),
      adminTabBtn("content", "内容管理")
    ]);
    adminBodyEl = el("div", null);
    appendChildren(viewEl, [
      el("p", { class: "pane-kicker" }, "COMMUNITY / 管理"),
      heading("h1", "管理"),
      el("p", { class: "admin-guard" }, "后端才是安全边界；前端判断仅为引导。私密资料仅用于审批，请勿外传；不展示邮箱。"),
      tabBar, adminBodyEl
    ]);
    focusHeading();
    await renderAdminBody(adminBodyEl, listPromise);
  }

  function adminTabBtn(tab, label) {
    return el("button", {
      class: "tab", type: "button", role: "tab", dataset: { tab: tab },
      "aria-selected": state.adminTab === tab ? "true" : "false",
      onclick: function () {
        if (state.adminTab === tab) return;
        state.adminTab = tab;
        updateAdminTabs();
        renderAdminBody(adminBodyEl, null);
      }
    }, label);
  }

  function updateAdminTabs() {
    var tabs = viewEl.querySelectorAll(".tab");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].setAttribute("aria-selected", tabs[i].dataset.tab === state.adminTab ? "true" : "false");
    }
  }

  async function renderAdminBody(container, listPromise) {
    if (!container) return;
    clear(container);
    if (state.adminTab === "content") { renderAdminContent(container); return; }
    await renderAdminAccounts(container, listPromise);
  }

  // 账号审批视图：保留既有缓存/并行/不 refetch 优化
  async function renderAdminAccounts(container, listPromise) {
    adminListEl = el("div", null);
    adminDetailEl = el("div", { hidden: true });
    adminCountEl = el("span", { class: "admin-count" });
    adminRefreshStatusEl = el("span", { class: "muted small admin-refresh-status", "aria-live": "polite" });
    adminRefreshBtn = el("button", {
      class: "btn btn-ghost btn-sm", type: "button",
      onclick: function () { loadAdminList(0, false, { manual: true }); }
    }, "刷新列表");
    var toolbar = el("div", { class: "admin-toolbar" }, [adminRefreshBtn, adminRefreshStatusEl, adminCountEl]);
    appendChildren(container, [toolbar, adminListEl, adminDetailEl]);

    // 切回账号 tab 不 refetch：直接用内存列表
    if (state.adminRows.length) { renderAdminRowsFromState(false); return; }
    if (listPromise) {
      var lr = await listPromise;
      if (state.route !== "/admin" || state.adminTab !== "accounts") return;
      applyAdminListResult(lr, 0, false, { focus: true });
      return;
    }
    loadAdminList(0, false);
  }

  function appendAdminEmptyState() {
    adminListEl.appendChild(el("div", { class: "empty" }, [
      el("h2", { tabindex: "-1", "data-autofocus": "true" }, "当前没有待审批的申请"),
      el("p", null, "有新申请时会出现在这里。可点击「刷新列表」重新检查。")
    ]));
  }

  function focusAdminFirst() {
    var h = adminListEl.querySelector("[data-autofocus]");
    if (!h) { var first = adminListEl.querySelector(".app-nick"); if (first) { first.setAttribute("tabindex", "-1"); first.setAttribute("data-autofocus", "true"); h = first; } }
    if (h) { try { h.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
  }

  function renderAdminRowsFromState(focus) {
    if (!adminListEl) return;
    clear(adminListEl);
    if (adminCountEl) adminCountEl.textContent = "已加载 " + state.adminRows.length + " 条";
    if (state.adminRows.length === 0) {
      appendAdminEmptyState();
      if (focus) focusAdminFirst();
      return;
    }
    var ul = el("ul", { class: "app-list" });
    state.adminRows.forEach(function (row) { ul.appendChild(adminRow(row)); });
    adminListEl.appendChild(ul);
    if (state.adminHasMore) {
      adminListEl.appendChild(el("div", { class: "btn-row" }, el("button", {
        class: "btn btn-ghost btn-sm", type: "button",
        onclick: function () { loadAdminList(state.adminRows.length, true); }
      }, "加载更多")));
    }
    if (focus) focusAdminFirst();
  }

  function applyAdminListResult(r, offset, append, opts) {
    var manual = !!(opts && opts.manual);
    if (!r.ok) {
      if (maybeHandleAuthError(r.error)) return;
      if (manual) {
        if (adminRefreshStatusEl) adminRefreshStatusEl.textContent = "刷新失败，已保留当前列表";
        if (adminListEl) {
          adminListEl.insertBefore(errorBox(r.error, function () { loadAdminList(0, false, { manual: true }); }), adminListEl.firstChild);
        }
        return;
      }
      if (!append) clear(adminListEl);
      adminListEl.appendChild(errorBox(r.error, function () { loadAdminList(0, false); }));
      if (r.error.code === "STATE_CONFLICT") loadAdminList(0, false);
      return;
    }
    var rows = Array.isArray(r.data) ? r.data : [];
    if (!append) state.adminRows = [];
    state.adminRows = state.adminRows.concat(rows);
    state.adminOffset = offset;
    state.adminHasMore = rows.length === 50;
    renderAdminRowsFromState(manual ? false : !append);
    if (manual && adminRefreshStatusEl) adminRefreshStatusEl.textContent = "";
  }

  async function loadAdminList(offset, append, opts) {
    var manual = !!(opts && opts.manual);
    var focusWasInList = !!(adminListEl && adminListEl.contains(document.activeElement));
    if (manual) {
      clearAdminDetailCache();
      if (adminDetailEl) { adminDetailEl.hidden = true; clear(adminDetailEl); state.adminDetail = null; }
      if (adminRefreshStatusEl) adminRefreshStatusEl.textContent = "正在刷新…";
      setAdminRefreshBusy(true);
    } else if (!append) {
      clear(adminListEl);
      adminListEl.appendChild(el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在加载待审批列表…"]));
    }
    var r = await Api.adminRead("pending_applications", { limit: 50, offset: offset });
    if (manual) setAdminRefreshBusy(false);
    if (manual && state.route !== "/admin") return;
    applyAdminListResult(r, offset, append, { manual: manual });
    if (manual && focusWasInList && r.ok) focusAdminFirst();
  }

  function adminRow(row) {
    var nick = row.nickname || "（未填写昵称）";
    return el("li", { class: "app-row", "data-user-id": row.user_id }, [
      el("span", { class: "app-nick" }, nick),
      badge(row.status || "pending"),
      el("span", { class: "app-time" }, fmtDate(row.created_at)),
      el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { openDetail(row.user_id); } }, "查看详情")
    ]);
  }

  function renderAdminDetail(d) {
    state.adminDetail = d;
    clear(adminDetailEl);

    function val(x) { return (x == null || x === "") ? "（未填写）" : String(x); }
    var fields = el("dl", { class: "detail-fields" }, [
      el("dt", null, "昵称"), el("dd", null, val(d.nickname)),
      el("dt", null, "状态"), el("dd", null, badge(d.status)),
      el("dt", null, "申请时间"), el("dd", null, fmtDate(d.created_at)),
      el("dt", null, "真实姓名"), el("dd", { class: "private" }, val(d.real_name)),
      el("dt", null, "学号"), el("dd", { class: "private" }, val(d.student_id)),
      el("dt", null, "申请备注"), el("dd", { class: "private" }, val(d.apply_note)),
      el("dt", null, "联系方式"), el("dd", { class: "private" }, val(d.contact))
    ]);
    var canReview = d.status === "pending";
    var actions = el("div", { class: "btn-row" }, canReview ? [
      el("button", { class: "btn btn-primary", type: "button", onclick: function () { openApproveDialog(d); } }, "批准"),
      el("button", { class: "btn btn-danger", type: "button", onclick: function () { openRejectDialog(d); } }, "拒绝")
    ] : [el("span", { class: "muted small" }, "当前状态非待审批，不能批准/拒绝。")]);

    adminDetailEl.appendChild(card([
      el("h2", { tabindex: "-1", "data-autofocus": "true" }, "申请详情"),
      el("p", { class: "private-note" }, "私密资料仅用于审批，请勿外传；不展示邮箱。"),
      fields, actions
    ]));
    focusHeading(adminDetailEl);
  }

  async function openDetail(userId) {
    adminDetailEl.hidden = false;
    var cached = adminDetailCache.get(userId);
    if (cached) { renderAdminDetail(cached); return; }

    var seq = ++adminDetailSeq;
    var epoch = adminDetailEpoch;
    clear(adminDetailEl);
    adminDetailEl.appendChild(el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在加载申请详情…"]));
    var req = adminDetailInflight.get(userId);
    if (!req) {
      req = Api.adminRead("application_detail", { targetUserId: userId }).then(function (r) {
        if (r.ok && epoch === adminDetailEpoch) adminDetailCache.set(userId, r.data);
        return r;
      }).finally(function () {
        if (adminDetailInflight.get(userId) === req) adminDetailInflight.delete(userId);
      });
      adminDetailInflight.set(userId, req);
    }
    var r = await req;
    if (seq !== adminDetailSeq || epoch !== adminDetailEpoch || state.route !== "/admin") return;
    if (!r.ok) {
      if (maybeHandleAuthError(r.error)) return;
      clear(adminDetailEl);
      adminDetailEl.appendChild(errorBox(r.error, function () { openDetail(userId); }));
      return;
    }
    renderAdminDetail(r.data);
  }

  /* ══════════ 对话框（原生 dialog） ══════════ */
  var lastFocused = null;
  dlg.addEventListener("close", function () {
    if (lastFocused && document.contains(lastFocused)) { try { lastFocused.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
    lastFocused = null;
  });

  function openDialog(title, bodyNodes, footNodes) {
    lastFocused = document.activeElement;
    clear(dlg);
    dlg.appendChild(el("div", { class: "dlg-head" }, el("h2", { id: "dlg-title" }, title)));
    dlg.appendChild(el("div", { class: "dlg-body" }, bodyNodes));
    dlg.appendChild(el("div", { class: "dlg-foot" }, footNodes));
    try { dlg.showModal(); } catch (_) { dlg.setAttribute("open", ""); }
  }

  function afterReviewSuccess(msg, row) {
    lastFocused = null; // 焦点改放到更新后的列表
    try { dlg.close(); } catch (_) { dlg.removeAttribute("open"); }
    toast(msg);
    clearAdminDetailCache();
    state.adminDetail = null;
    if (adminDetailEl) { adminDetailEl.hidden = true; clear(adminDetailEl); }
    if (row && row.user_id) {
      state.adminRows = state.adminRows.filter(function (item) { return item.user_id !== row.user_id; });
    }
    renderAdminRowsFromState(true);
  }

  function afterReviewConflict(msg) {
    // 非法/竞态失败不本地移除，必须重新拉取真实状态。
    lastFocused = null;
    try { dlg.close(); } catch (_) { dlg.removeAttribute("open"); }
    toast(msg);
    clearAdminDetailCache();
    state.adminDetail = null;
    if (adminDetailEl) { adminDetailEl.hidden = true; clear(adminDetailEl); }
    loadAdminList(0, false);
  }

  function openApproveDialog(d) {
    var errSlot = el("div", null);
    var body = [
      el("p", null, "确认批准以下申请？批准后该成员账号变为「已获批」。"),
      el("p", { class: "muted" }, "昵称：" + (d.nickname || "（未填写）")),
      errSlot
    ];
    var cancel = el("button", { class: "btn btn-ghost", type: "button", onclick: function () { dlg.close(); } }, "取消");
    var ok = el("button", { class: "btn btn-primary", type: "button" }, "确认批准");
    ok.addEventListener("click", async function () {
      ok.disabled = true; cancel.disabled = true; ok.textContent = "批准中…";
      var r = await Api.adminReview(d.user_id, "approve");
      if (r.ok) { afterReviewSuccess("已批准", d); return; }
      ok.disabled = false; cancel.disabled = false; ok.textContent = "确认批准";
      if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
      clear(errSlot);
      errSlot.appendChild(errorBox(r.error));
      if (r.error.code === "STATE_CONFLICT") { afterReviewConflict("状态已变化，已刷新列表"); }
    });
    openDialog("批准申请", body, [cancel, ok]);
  }

  function openRejectDialog(d) {
    var errSlot = el("div", null);
    var reason = makeField({ id: "reject-reason", label: "拒绝原因（必填）", textarea: true, rows: 3, maxlength: 500, required: true, autocomplete: "off", placeholder: "如：资料不完整 / 重复提交", hint: "原因只写行为类别，不要填写真名/学号/联系方式。" });
    var body = [
      el("p", null, "拒绝以下申请？拒绝仅适用于待审批账号，成员可修改后重新提交。"),
      el("p", { class: "muted" }, "昵称：" + (d.nickname || "（未填写）")),
      reason.root, errSlot
    ];
    var cancel = el("button", { class: "btn btn-ghost", type: "button", onclick: function () { dlg.close(); } }, "取消");
    var ok = el("button", { class: "btn btn-danger", type: "button" }, "确认拒绝");
    ok.addEventListener("click", async function () {
      var text = reason.getValue().trim();
      if (!text) { reason.setError("拒绝必须填写原因。"); reason.input.focus(); return; }
      if (text.length > 500) { reason.setError("原因不能超过 500 字。"); reason.input.focus(); return; }
      reason.setError("");
      ok.disabled = true; cancel.disabled = true; ok.textContent = "拒绝中…";
      var r = await Api.adminReview(d.user_id, "reject", text);
      if (r.ok) { afterReviewSuccess("已拒绝", d); return; }
      ok.disabled = false; cancel.disabled = false; ok.textContent = "确认拒绝";
      if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
      clear(errSlot);
      errSlot.appendChild(errorBox(r.error));
      if (r.error.code === "STATE_CONFLICT") { afterReviewConflict("状态已变化，已刷新列表"); }
    });
    openDialog("拒绝申请", body, [cancel, ok]);
  }

  /* ══════════ 内容共享助手 ══════════ */
  function typeBadge(type) {
    return el("span", { class: "badge badge-type" }, TYPE_LABEL[type] || type);
  }
  function avatarPh(nickname) {
    var ch = (nickname || "?").trim().charAt(0).toUpperCase() || "?";
    return el("span", { class: "avatar-ph", "aria-hidden": "true" }, ch);
  }
  function isHttps(u) { return typeof u === "string" && /^https:\/\/\S+$/i.test(u.trim()); }
  function safeLink(url, label) {
    if (isHttps(url)) return el("a", { href: url.trim(), target: "_blank", rel: "noopener noreferrer nofollow" }, label || url);
    return el("span", { class: "muted" }, label || url || "—");
  }
  function parseTags(s) {
    return String(s || "").split(/[,，、;；\s]+/).map(function (t) { return t.trim(); }).filter(Boolean);
  }
  function parseLines(s) {
    return String(s || "").split(/\r?\n/).map(function (t) { return t.trim(); }).filter(Boolean);
  }
  var DIFF_LABEL = { beginner: "入门", intermediate: "进阶", advanced: "高级" };

  function postRow(row) {
    var author = row.author || {};
    return el("li", { class: "post-row" }, [
      el("div", { class: "post-row-main" }, [
        el("a", { class: "post-title", href: "#/p/" + row.id }, row.title),
        el("div", { class: "post-meta" }, [
          typeBadge(row.type),
          row.is_featured ? el("span", { class: "badge badge-approved" }, "精选") : null,
          el("span", { class: "muted small" }, fmtDate(row.published_at)),
          author.id ? el("a", { class: "post-author", href: "#/u/" + author.id }, author.nickname || "成员") : null
        ])
      ]),
      row.summary ? el("p", { class: "post-summary" }, row.summary) : null
    ]);
  }

  function tagChips(tags) {
    if (!Array.isArray(tags) || !tags.length) return null;
    return el("div", { class: "tag-chips" }, tags.map(function (t) { return el("span", { class: "tag" }, String(t)); }));
  }
  function lineList(items) {
    if (!Array.isArray(items) || !items.length) return null;
    return el("ul", { class: "detail-list" }, items.map(function (t) { return el("li", null, String(t)); }));
  }
  function linkList(urls) {
    if (!Array.isArray(urls) || !urls.length) return null;
    return el("ul", { class: "detail-list" }, urls.map(function (u) { return el("li", null, safeLink(u)); }));
  }

  // 按类型渲染 details（全部 textContent / 安全 DOM；链接仅 https）
  function renderDetailsBlock(type, d) {
    d = d || {};
    var pairs = [];
    function add(label, node) { if (node != null) pairs.push([label, node]); }
    function txt(v) { return (v == null || v === "") ? null : el("span", null, String(v)); }
    if (type === "board") {
      add("功能描述", txt(d.function_desc));
      add("主控芯片", txt(d.main_chip));
      add("板卡尺寸", txt(d.board_size));
      add("设计说明", txt(d.design_notes));
      add("仓库链接", d.repo_url ? safeLink(d.repo_url) : null);
    } else if (type === "driver") {
      add("平台 / 芯片", txt(d.platform));
      add("特性", lineList(d.features));
      add("语言", txt(d.language));
      add("环境 / 构建说明", txt(d.build_note));
      add("仓库链接", d.repo_url ? safeLink(d.repo_url) : null);
    } else if (type === "route") {
      add("难度", txt(DIFF_LABEL[d.difficulty] || d.difficulty));
      add("阶段", lineList(d.stages));
      add("预计周数", txt(d.weeks));
      add("前置要求", txt(d.prereq));
      add("参考链接", linkList(d.resource_urls));
    } else if (type === "site") {
      add("网站名称", txt(d.site_name));
      add("网站地址", d.site_url ? safeLink(d.site_url) : null);
      add("推荐理由", txt(d.why));
    }
    add("标签", tagChips(d.tags));
    if (!pairs.length) return el("p", { class: "muted small" }, "（无类型详情）");
    var dl = el("dl", { class: "detail-fields" });
    pairs.forEach(function (p) { dl.appendChild(el("dt", null, p[0])); dl.appendChild(el("dd", null, p[1])); });
    return dl;
  }

  // 四种内容表单（契约 §7.7 白名单键；driver 本阶段 repo_url 必填以仓库链接闭环）
  function contentForm(type, prefill, disabled) {
    prefill = prefill || {};
    var d = prefill.details || {};
    var title = makeField({ id: "cf-title", label: "标题", required: true, maxlength: 80, placeholder: "4–80 字", value: prefill.title || "", disabled: disabled });
    var summary = makeField({ id: "cf-summary", label: "摘要（可选）", textarea: true, rows: 2, maxlength: 300, placeholder: "≤300 字，列表展示", value: prefill.summary || "", disabled: disabled });
    var F = {};
    var nodes = [title.root, summary.root];
    function tf(key, o) { F[key] = makeField(Object.assign({ id: "cf-" + key, value: d[key] != null ? d[key] : "", disabled: disabled }, o)); nodes.push(F[key].root); return F[key]; }
    function listField(key, o, joinV) { F[key] = makeField(Object.assign({ id: "cf-" + key, textarea: true, rows: 4, value: Array.isArray(d[key]) ? d[key].join("\n") : "", disabled: disabled }, o)); nodes.push(F[key].root); return F[key]; }
    function tagsField() { F.tags = makeField({ id: "cf-tags", label: "标签（可选）", maxlength: 200, placeholder: "逗号分隔，≤8 个，每个 ≤20 字", value: Array.isArray(d.tags) ? d.tags.join(", ") : "", disabled: disabled }); nodes.push(F.tags.root); }

    if (type === "board") {
      tf("function_desc", { label: "功能描述", required: true, textarea: true, rows: 3, maxlength: 300, placeholder: "≤300 字" });
      tf("main_chip", { label: "主控芯片（可选）", maxlength: 40, placeholder: "如 STM32F103C8T6" });
      tf("board_size", { label: "板卡尺寸（可选）", maxlength: 40, placeholder: "如 50×30mm" });
      tf("design_notes", { label: "设计说明（可选）", textarea: true, rows: 3, maxlength: 300 });
      tf("repo_url", { label: "仓库链接（可选）", type: "url", placeholder: "https://…" });
      tagsField();
    } else if (type === "driver") {
      tf("platform", { label: "平台 / 芯片", required: true, maxlength: 40, placeholder: "如 ESP32-S3 / MSPM0" });
      listField("features", { label: "特性", required: true, placeholder: "每行一条，1–10 条，每条 ≤60 字" });
      tf("language", { label: "语言（可选）", maxlength: 20, placeholder: "如 C / Rust" });
      tf("build_note", { label: "环境 / 构建说明（可选）", textarea: true, rows: 3, maxlength: 300 });
      tf("repo_url", { label: "仓库链接", required: true, type: "url", placeholder: "https://…", hint: "本阶段无 ZIP 附件，驱动以仓库链接分享，必填。" });
      tagsField();
    } else if (type === "route") {
      F.difficulty = makeField({
        id: "cf-difficulty", label: "难度", required: true, disabled: disabled,
        value: d.difficulty || "beginner",
        options: [
          { value: "beginner", label: DIFF_LABEL.beginner },
          { value: "intermediate", label: DIFF_LABEL.intermediate },
          { value: "advanced", label: DIFF_LABEL.advanced }
        ]
      });
      nodes.push(F.difficulty.root);
      listField("stages", { label: "学习阶段", required: true, placeholder: "每行一个阶段，2–20 个，每个 ≤80 字" });
      tf("weeks", { label: "预计周数（可选）", type: "number", min: 1, max: 52, placeholder: "1–52" });
      tf("prereq", { label: "前置要求（可选）", textarea: true, rows: 2, maxlength: 200 });
      listField("resource_urls", { label: "参考链接（可选）", placeholder: "每行一个 https 链接，≤10 个" });
      tagsField();
    } else if (type === "site") {
      tf("site_name", { label: "网站名称", required: true, maxlength: 60 });
      tf("site_url", { label: "网站地址", required: true, type: "url", placeholder: "https://…" });
      tf("why", { label: "推荐理由", required: true, textarea: true, rows: 3, maxlength: 300 });
      tagsField();
    }

    function validate() {
      var firstBad = null;
      function check(ref, ok, msg) { ref.setError(ok ? "" : msg); if (!ok && !firstBad) firstBad = ref.input; return ok; }
      var ok = true;
      var t = title.getValue().trim();
      ok = check(title, t.length >= 4 && t.length <= 80, "标题需 4–80 字。") && ok;
      var sm = summary.getValue().trim();
      ok = check(summary, sm.length <= 300, "摘要不能超过 300 字。") && ok;
      var details = {};
      function optText(key, max) {
        var v = F[key].getValue().trim();
        ok = check(F[key], v.length <= max, "不能超过 " + max + " 字。") && ok;
        if (v) details[key] = v;
      }
      function reqText(key, min, max) {
        var v = F[key].getValue().trim();
        ok = check(F[key], v.length >= min && v.length <= max, "需 " + min + "–" + max + " 字。") && ok;
        details[key] = v;
      }
      function optUrl(key, required) {
        var v = F[key].getValue().trim();
        var good = required ? isHttps(v) : (v === "" || isHttps(v));
        ok = check(F[key], good, required ? "本阶段必填 https 仓库链接。" : "链接需以 https:// 开头。") && ok;
        if (v) details[key] = v;
      }
      function reqList(key, min, max, itemMax) {
        var arr = parseLines(F[key].getValue());
        var good = arr.length >= min && arr.length <= max && arr.every(function (x) { return x.length <= itemMax; });
        ok = check(F[key], good, "需 " + min + "–" + max + " 条，每条 ≤" + itemMax + " 字。") && ok;
        details[key] = arr;
      }
      function optUrlList(key, max) {
        var arr = parseLines(F[key].getValue());
        var good = arr.length <= max && arr.every(isHttps);
        ok = check(F[key], good, "≤" + max + " 个 https 链接，每行一个。") && ok;
        if (arr.length) details[key] = arr;
      }
      function tags() {
        var arr = parseTags(F.tags.getValue());
        var good = arr.length <= 8 && arr.every(function (x) { return x.length <= 20; });
        ok = check(F.tags, good, "≤8 个标签，每个 ≤20 字。") && ok;
        if (arr.length) details.tags = arr;
      }
      if (type === "board") {
        reqText("function_desc", 1, 300); optText("main_chip", 40); optText("board_size", 40); optText("design_notes", 300); optUrl("repo_url", false); tags();
      } else if (type === "driver") {
        reqText("platform", 1, 40); reqList("features", 1, 10, 60); optText("language", 20); optText("build_note", 300); optUrl("repo_url", true); tags();
      } else if (type === "route") {
        details.difficulty = F.difficulty.getValue();
        reqList("stages", 2, 20, 80);
        var w = F.weeks.getValue().trim();
        if (w !== "") {
          var wn = Number(w);
          ok = check(F.weeks, Number.isInteger(wn) && wn >= 1 && wn <= 52, "周数需 1–52 整数。") && ok;
          if (Number.isInteger(wn) && wn >= 1 && wn <= 52) details.weeks = wn;
        }
        optText("prereq", 200); optUrlList("resource_urls", 10); tags();
      } else if (type === "site") {
        reqText("site_name", 1, 60); optUrl("site_url", true); reqText("why", 1, 300); tags();
      }
      if (firstBad) firstBad.focus();
      return { ok: ok, values: { title: t, summary: sm, details: details } };
    }
    return { nodes: nodes, validate: validate };
  }

  // 通用确认对话框（发布/撤回等）
  function openConfirmDialog(o) {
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
  function openModerateDialog(targetType, targetId, action, title, onDone) {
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
      if (r.ok) { lastFocused = null; try { dlg.close(); } catch (_) { /* ignore */ } toast("操作成功"); if (onDone) onDone(r.data); return; }
      ok.disabled = false; cancel.disabled = false; ok.textContent = "确认";
      if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
      clear(errSlot); errSlot.appendChild(errorBox(r.error));
      if (r.error.code === "STATE_CONFLICT") { try { dlg.close(); } catch (_) { /* ignore */ } if (onDone) onDone(null); }
    });
    openDialog(title, [reason.root, errSlot], [cancel, ok]);
  }

  /* ══════════ 社区探索（07 卡片流，真实数据） ══════════ */
  function exploreHash(p) {
    var parts = [];
    if (p.cat) parts.push("cat=" + encodeURIComponent(p.cat));
    if (p.view === "latest") parts.push("view=latest");
    if (p.q) parts.push("q=" + encodeURIComponent(p.q));
    return "#/explore" + (parts.length ? "?" + parts.join("&") : "");
  }

  function exploreParams() {
    return {
      cat: state.routeParams.cat || "",
      view: state.routeParams.view === "latest" ? "latest" : "recommended",
      q: state.routeParams.q || ""
    };
  }

  function invalidateExplore() {
    exploreCache.rows = null;
    exploreCache.error = null;
    exploreCache.inflight = null;
  }

  /* 只读公开 published 列表（服务端已按 RLS 过滤）；只做类型边界过滤，不做任何权限补丁 */
  function loadExploreRows() {
    if (exploreCache.rows) return Promise.resolve(exploreCache);
    if (exploreCache.inflight) return exploreCache.inflight;
    exploreCache.inflight = Api.listPublished({ limit: EXPLORE_LIMIT }).then(function (r) {
      exploreCache.inflight = null;
      if (!r.ok) { exploreCache.error = r.error; exploreCache.rows = null; return exploreCache; }
      var all = Array.isArray(r.data) ? r.data : [];
      exploreCache.full = all.length >= EXPLORE_LIMIT;
      exploreCache.rows = all.filter(function (row) { return EXPLORE_TYPES.indexOf(row.type) >= 0; });
      exploreCache.error = null;
      return exploreCache;
    });
    return exploreCache.inflight;
  }

  function seedScore(id, seed) {
    var h = 2166136261;
    var s = String(seed) + ":" + String(id);
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function orderedForExplore(p, rows) {
    var list = rows.slice();
    if (p.view === "latest") {
      list.sort(function (a, b) {
        var x = String(a.published_at || ""), y = String(b.published_at || "");
        if (x === y) return a.id < b.id ? 1 : -1;
        return x < y ? 1 : -1;
      });
      return list;
    }
    function bySeed(seed) {
      return function (a, b) {
        var d = seedScore(a.id, seed) - seedScore(b.id, seed);
        return d || (a.id < b.id ? -1 : 1);
      };
    }
    var feat = list.filter(function (r) { return r.is_featured; }).sort(bySeed(exploreSeed));
    var rest = list.filter(function (r) { return !r.is_featured; }).sort(bySeed(exploreSeed + 97));
    var out = [];
    for (var i = 0; i < Math.max(feat.length, rest.length); i++) {
      if (feat[i]) out.push(feat[i]);
      if (rest[i]) out.push(rest[i]);
    }
    return out;
  }

  function exploreHaystack(row) {
    var d = row.details || {};
    var bits = [row.title, row.summary, TYPE_LABEL[row.type], (d.tags || []).join(" "),
      d.main_chip, d.platform, d.language, (d.features || []).join(" "), (row.author && row.author.nickname) || ""];
    return bits.filter(function (x) { return x != null && x !== ""; }).join(" ").toLowerCase();
  }

  function filteredForExplore(p, rows) {
    var list = orderedForExplore(p, rows);
    if (p.cat) list = list.filter(function (r) { return r.type === p.cat; });
    var tokens = String(p.q || "").toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length) {
      list = list.filter(function (r) {
        var hay = exploreHaystack(r);
        return tokens.every(function (t) { return hay.indexOf(t) >= 0; });
      });
    }
    return { list: list, tokens: tokens };
  }

  /* 搜索命中高亮：纯 DOM 组装，不用 innerHTML */
  function highlightInto(node, text, tokens) {
    var s = String(text == null ? "" : text);
    if (!tokens || !tokens.length || !s) { node.appendChild(document.createTextNode(s)); return node; }
    var lower = s.toLowerCase();
    var marks = [];
    tokens.forEach(function (t) {
      var from = 0, at;
      while ((at = lower.indexOf(t, from)) !== -1) { marks.push([at, at + t.length]); from = at + t.length; }
    });
    marks.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var merged = [];
    marks.forEach(function (m) {
      var last = merged[merged.length - 1];
      if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]);
      else merged.push([m[0], m[1]]);
    });
    var pos = 0;
    merged.forEach(function (m) {
      if (m[0] > pos) node.appendChild(document.createTextNode(s.slice(pos, m[0])));
      node.appendChild(el("mark", { class: "hit" }, s.slice(m[0], m[1])));
      pos = m[1];
    });
    if (pos < s.length) node.appendChild(document.createTextNode(s.slice(pos)));
    return node;
  }

  function miniAvatar(nickname) {
    var ch = (nickname || "?").trim().charAt(0).toUpperCase() || "?";
    return el("span", { class: "avatar-ph avatar-xs", "aria-hidden": "true" }, ch);
  }

  /* 封面只用真实字段（main_chip / platform / language / board_size / features / tags）；
   * 附件上传未实现，不引用任何原型 SVG，也不伪造图片。 */
  function exploreCover(row) {
    var d = row.details || {};
    var isBoard = row.type === "board";
    var main = isBoard
      ? (d.main_chip || "板卡项目")
      : (d.platform || d.language || "驱动 / 固件");
    var bits = [];
    if (isBoard) {
      if (d.board_size) bits.push(String(d.board_size));
    } else {
      if (d.language) bits.push(String(d.language));
      if (Array.isArray(d.features) && d.features.length) bits.push(d.features.slice(0, 2).join(" · "));
    }
    if (Array.isArray(d.tags) && d.tags.length) bits.push(d.tags.slice(0, isBoard ? 2 : 1).join(" · "));
    return el("div", { class: "xcover is-" + row.type }, [
      el("span", { class: "xcover-kicker" }, isBoard ? "BOARD / 板卡" : "DRIVER / 驱动"),
      el("span", { class: "xcover-main" }, String(main)),
      bits.length ? el("span", { class: "xcover-note" }, bits.join(" · ")) : null
    ]);
  }

  function exploreCard(row, tokens) {
    var author = row.author || {};
    var nick = author.nickname || "成员";
    var li = el("li", { class: "xcard" + (row.id === exploreLastViewed ? " is-viewed" : ""), "data-item": row.id });
    li.appendChild(el("a", {
      class: "xcard-link", href: "#/p/" + encodeURIComponent(row.id),
      "aria-label": row.title + "（查看详情）",
      onclick: function () { exploreLastViewed = row.id; }
    }, [
      exploreCover(row),
      el("div", { class: "xcard-body" }, [
        el("div", { class: "xcard-meta" }, [
          el("span", { class: "xchip" }, TYPE_LABEL[row.type] || row.type),
          row.is_featured ? el("span", { class: "xchip xchip-feat" }, "精选") : null
        ]),
        highlightInto(el("div", { class: "xcard-title" }), row.title, tokens),
        row.summary ? highlightInto(el("div", { class: "xcard-summary" }), row.summary, tokens) : null
      ])
    ]));
    li.appendChild(el("div", { class: "xcard-foot" }, [
      author.id
        ? el("a", { class: "xcard-author", href: "#/u/" + encodeURIComponent(author.id), "aria-label": "查看 " + nick + " 的公开主页" }, [miniAvatar(nick), el("span", null, nick)])
        : el("span", { class: "xcard-author" }, [miniAvatar(nick), el("span", null, nick)]),
      el("time", { class: "xcard-time", datetime: row.published_at || "" }, fmtDate(row.published_at))
    ]));
    return li;
  }

  async function renderExplore() {
    var p = exploreParams();
    var searchInput = makeField({
      id: "xp-q", label: "搜索标题、摘要、标签或作者", maxlength: 60,
      placeholder: "搜索板卡 / 驱动…", value: p.q
    });
    searchInput.root.classList.add("xp-search");
    var chipsBox = el("div", { class: "xp-chips" });
    var viewBox = el("div", { class: "xp-view", role: "group", "aria-label": "排序方式" });
    var shuffleBtn = el("button", { class: "btn btn-ghost btn-sm", type: "button" }, "换一批");
    var statusEl = el("p", { class: "xp-status", role: "status" });
    var feedBox = el("div", { class: "xp-feed-wrap" });
    var loading = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在加载真实内容…"]);

    appendChildren(viewEl, [
      el("section", { class: "xp-head" }, [
        el("p", { class: "dc-kicker" }, "COMMUNITY / 探索"),
        heading("h1", "社区探索"),
        el("p", { class: "lead" }, "协会成员公开分享的板卡与驱动项目。学习路线、站点与官方资料在知识库。"),
        el("div", { class: "xp-toolbar" }, [searchInput.root, el("div", { class: "xp-actions" }, [viewBox, shuffleBtn])]),
        chipsBox,
        statusEl
      ]),
      feedBox
    ]);
    feedBox.appendChild(loading);
    focusHeading();

    function paint(opts) {
      opts = opts || {};
      var cur = exploreParams();
      var data = exploreCache.rows || [];
      var res = filteredForExplore(cur, data);
      var tokens = res.tokens;

      /* 分类 chips：只列后端真实存在且归社区的两类 */
      clear(chipsBox);
      function chip(label, count, active, onClick, key) {
        var b = el("button", {
          class: "xp-chip" + (active ? " is-active" : ""), type: "button", "aria-pressed": active ? "true" : "false",
          "data-cat": key, onclick: onClick
        }, [label, el("span", { class: "xp-chip-n" }, String(count))]);
        if (opts.focusChip === key) { setTimeout(function () { try { b.focus({ preventScroll: true }); } catch (_) { b.focus(); } }, 0); }
        return b;
      }
      chipsBox.appendChild(chip("全部", data.length, !cur.cat, function () { exploreNav({ cat: "" }, { focusChip: "all" }); }, "all"));
      EXPLORE_TYPES.forEach(function (t) {
        var n = data.filter(function (r) { return r.type === t; }).length;
        chipsBox.appendChild(chip(TYPE_LABEL[t], n, cur.cat === t, function () {
          exploreNav({ cat: cur.cat === t ? "" : t }, { focusChip: cur.cat === t ? "all" : t });
        }, t));
      });

      /* 推荐 / 最新 */
      clear(viewBox);
      [["recommended", "推荐"], ["latest", "最新"]].forEach(function (pair) {
        viewBox.appendChild(el("button", {
          class: "xp-view-btn" + (cur.view === pair[0] ? " is-active" : ""), type: "button",
          "aria-pressed": cur.view === pair[0] ? "true" : "false",
          onclick: function () { if (cur.view !== pair[0]) exploreNav({ view: pair[0] }); }
        }, pair[1]));
      });
      shuffleBtn.disabled = cur.view === "latest";
      shuffleBtn.title = cur.view === "latest" ? "「最新」按发布时间排序，换一批仅用于推荐" : "换一批：重新打乱推荐顺序";

      /* 状态行 */
      var status = "共 " + res.list.length + " 条";
      if (cur.q) status += " · 匹配「" + cur.q + "」";
      status += cur.view === "latest" ? " · 最新优先" : " · 推荐排序";
      if (exploreCache.full) status += " · 仅加载最近 " + EXPLORE_LIMIT + " 篇";
      statusEl.textContent = status;

      /* 列表 / 空态 / 错误 */
      clear(feedBox);
      if (exploreCache.error) {
        feedBox.appendChild(card([
          el("h2", null, "暂时无法加载内容"),
          errorBox(exploreCache.error, function () { invalidateExplore(); renderExplore(); })
        ]));
        return;
      }
      if (!data.length) {
        feedBox.appendChild(emptyBlock({
          title: "社区还没有公开的板卡或驱动项目",
          text: "发布后会出现在这里（发布即公开，管理员可事后隐藏）。学习路线与站点在知识库。",
          actions: [
            el("a", { class: "btn btn-primary", href: "#/me/new/board" }, "发布内容"),
            el("a", { class: "btn btn-ghost", href: "#/wiki" }, "去知识库")
          ]
        }));
        return;
      }
      if (!res.list.length) {
        feedBox.appendChild(emptyBlock({
          title: "没有匹配的内容",
          text: "换个关键词或分类试试。",
          actions: [el("button", { class: "btn btn-ghost", type: "button", onclick: function () { searchInput.input.value = ""; exploreNav({ q: "", cat: "" }); } }, "清除筛选")]
        }));
        return;
      }
      var ul = el("ul", { class: "xfeed", "data-view": cur.view, "data-seed": String(exploreSeed) });
      res.list.forEach(function (row) { ul.appendChild(exploreCard(row, tokens)); });
      feedBox.appendChild(ul);
    }
    explorePaint = paint;

    searchInput.input.addEventListener("input", function () {
      exploreNav({ q: searchInput.getValue() });
    });
    shuffleBtn.addEventListener("click", function () {
      exploreSeed += 1;   /* 只在点击时改变种子；刷新页面回到默认 */
      exploreLastViewed = "";
      paint({ focusChip: exploreParams().cat || "all" });
      try { shuffleBtn.focus({ preventScroll: true }); } catch (_) { shuffleBtn.focus(); }
    });

    loading.remove();
    await loadExploreRows();
    paint();
    if (exploreScroll.hash === location.hash) {
      var y = exploreScroll.y;
      exploreScroll = { hash: "", y: 0 };
      setTimeout(function () { window.scrollTo(0, y); }, 0);
    }
  }

  /* 筛选/排序改变：写 hash（replaceState，不新增历史），再局部重绘 */
  function exploreNav(patch, opts) {
    var p = exploreParams();
    for (var k in patch) { if (hasOwn(patch, k)) p[k] = patch[k]; }
    if (EXPLORE_TYPES.indexOf(p.cat) < 0) p.cat = "";
    var h = exploreHash(p);
    if (location.hash !== h) history.replaceState(null, "", h);
    explorePrevHash = location.hash;
    state.routeParams.cat = p.cat;
    state.routeParams.view = p.view;
    state.routeParams.q = p.q;
    if (explorePaint) explorePaint(opts);
  }

  /* 由 renderExplore 注册的当前绘制器（避免整页重绘导致搜索框失焦） */
  var explorePaint = null;

  /* ══════════ 内容空态小部件 ══════════ */
  function emptyBlock(o) {
    return el("div", { class: "dc-empty" }, [
      el("h2", null, o.title),
      o.text ? el("p", null, o.text) : null,
      el("div", { class: "btn-row" }, o.actions || [])
    ]);
  }

  /* ══════════ 知识库（08 目录式；官方资料只读 ../data/links.js） ══════════ */
  var WIKI_TABS = [
    { key: "routes", label: "学习路线", note: "成员分享" },
    { key: "docs", label: "器件手册", note: "协会资料" },
    { key: "sites", label: "工具与站点", note: "协会 + 成员" },
    { key: "heritage", label: "课业传承", note: "协会资料" }
  ];
  var wikiCache = { routes: null, sites: null, error: null, inflight: null };

  function navData() {
    return (window.NAV_DATA && Array.isArray(window.NAV_DATA.categories)) ? window.NAV_DATA : { categories: [] };
  }
  function navCat(id) {
    var cats = navData().categories;
    for (var i = 0; i < cats.length; i++) { if (cats[i] && cats[i].id === id) return cats[i]; }
    return null;
  }
  function navHasContent(it) {
    return !!(it && it.title && (it.url || (Array.isArray(it.pack) && it.pack.length)));
  }
  function navItemsOf(catId) {
    var cat = navCat(catId);
    return ((cat && Array.isArray(cat.items)) ? cat.items : []).filter(navHasContent);
  }
  function navFind(id) {
    var cats = navData().categories;
    for (var i = 0; i < cats.length; i++) {
      var items = (cats[i] && Array.isArray(cats[i].items)) ? cats[i].items : [];
      for (var j = 0; j < items.length; j++) {
        var it = items[j];
        if (!navHasContent(it)) continue;
        if (it.id === id) return { cat: cats[i], item: it, packId: "" };
        var packs = Array.isArray(it.pack) ? it.pack : [];
        for (var k = 0; k < packs.length; k++) {
          if (packs[k] && packs[k].id === id) return { cat: cats[i], item: it, packId: id };
        }
      }
    }
    return null;
  }

  function wikiMemberRows(tab) {
    var src = tab === "routes" ? wikiCache.routes : wikiCache.sites;
    return (src || []).map(function (row) {
      var d = row.details || {};
      return {
        kind: "member", id: row.id, type: row.type, title: row.title, summary: row.summary,
        tags: Array.isArray(d.tags) ? d.tags : [], time: row.published_at,
        href: "#/p/" + encodeURIComponent(row.id),
        meta: tab === "routes" ? (d.difficulty ? DIFF_LABEL[d.difficulty] || "" : "") : (d.site_name || "")
      };
    });
  }
  function wikiOfficialRows(catId) {
    return navItemsOf(catId).map(function (it) {
      var meta = [];
      if (it.pack && it.pack.length) meta.push(it.pack.length + " 个资料包");
      else if (it.size || it.format) meta.push([it.size, it.format].filter(Boolean).join(" · "));
      if (it.source) meta.push(it.source);
      return {
        kind: "official", id: it.id, title: it.title, summary: it.summary,
        tags: Array.isArray(it.tags) ? it.tags : [], meta: meta.join(" · "),
        href: "#/k/" + encodeURIComponent(it.id)
      };
    });
  }
  function wikiRows(tab) {
    if (tab === "routes") return wikiMemberRows("routes");
    if (tab === "sites") return wikiOfficialRows("tools").concat(wikiMemberRows("sites"));
    if (tab === "docs") return wikiOfficialRows("docs");
    return wikiOfficialRows("heritage");
  }

  function loadWikiMembers() {
    if (wikiCache.routes && wikiCache.sites) return Promise.resolve(wikiCache);
    if (wikiCache.inflight) return wikiCache.inflight;
    wikiCache.inflight = Promise.all([
      Api.listPublished({ type: "route", limit: EXPLORE_LIMIT }),
      Api.listPublished({ type: "site", limit: EXPLORE_LIMIT })
    ]).then(function (res) {
      wikiCache.inflight = null;
      var bad = res.filter(function (r) { return !r.ok; })[0];
      if (bad) { wikiCache.error = bad.error; return wikiCache; }
      wikiCache.routes = Array.isArray(res[0].data) ? res[0].data : [];
      wikiCache.sites = Array.isArray(res[1].data) ? res[1].data : [];
      wikiCache.error = null;
      return wikiCache;
    });
    return wikiCache.inflight;
  }

  async function renderWiki() {
    var tab = state.routeParams.tab || "routes";
    var q = state.routeParams.q || "";
    var rail = el("nav", { class: "wiki-rail", "aria-label": "知识库目录" });
    var listBox = el("div", { class: "wiki-list-wrap" });
    var statusEl = el("p", { class: "wiki-status", role: "status" });
    var searchInput = makeField({
      id: "wiki-q", label: "在知识库中搜索", maxlength: 60, placeholder: "搜索标题、摘要或标签…", value: q
    });
    searchInput.root.classList.add("wiki-search");

    appendChildren(viewEl, [
      el("section", { class: "wiki-head" }, [
        el("p", { class: "dc-kicker" }, "WIKI / 知识库"),
        heading("h1", "知识库"),
        el("p", { class: "lead" }, "官方器件手册、在线工具与课业资料来自协会资料库；学习路线与站点由成员分享。"),
        searchInput.root
      ]),
      el("div", { class: "wiki-wrap" }, [rail, el("div", { class: "wiki-main" }, [statusEl, listBox])])
    ]);
    focusHeading();

    function wikiHash(t, query) {
      var parts = [];
      if (t !== "routes") parts.push("tab=" + encodeURIComponent(t));
      if (query) parts.push("q=" + encodeURIComponent(query));
      return "#/wiki" + (parts.length ? "?" + parts.join("&") : "");
    }

    function paint(opts) {
      opts = opts || {};
      var curTab = state.routeParams.tab || "routes";
      var curQ = state.routeParams.q || "";
      /* 左侧目录 */
      clear(rail);
      WIKI_TABS.forEach(function (t) {
        var active = t.key === curTab;
        rail.appendChild(el("a", {
          class: "wiki-nav" + (active ? " is-active" : ""),
          href: wikiHash(t.key, curQ),
          "aria-current": active ? "page" : null,
          onclick: function (ev) { ev.preventDefault(); wikiGo(t.key, curQ); }
        }, [el("span", { class: "wiki-nav-label" }, t.label), el("span", { class: "wiki-nav-note" }, t.note)]));
      });

      /* 右侧列表 */
      clear(listBox);
      if (wikiCache.error) {
        listBox.appendChild(card([el("h2", null, "暂时无法加载知识库"), errorBox(wikiCache.error, function () { wikiCache.routes = null; wikiCache.sites = null; wikiCache.error = null; renderWiki(); })]));
        statusEl.textContent = "";
        return;
      }
      var rows = wikiRows(curTab);
      var tokens = curQ.toLowerCase().split(/\s+/).filter(Boolean);
      if (tokens.length) {
        rows = rows.filter(function (r) {
          var hay = [r.title, r.summary, (r.tags || []).join(" "), r.meta].join(" ").toLowerCase();
          return tokens.every(function (t) { return hay.indexOf(t) >= 0; });
        });
      }
      var tabMeta = WIKI_TABS.filter(function (t) { return t.key === curTab; })[0] || WIKI_TABS[0];
      statusEl.textContent = "共 " + rows.length + " 条 · " + tabMeta.label + (curQ ? " · 匹配「" + curQ + "」" : "");
      if (!rows.length) {
        listBox.appendChild(emptyBlock({
          title: curQ ? "没有匹配的资料" : (curTab === "routes" ? "还没有成员分享的学习路线" : "这一分类暂时没有资料"),
          text: curQ ? "换个关键词试试。" : (curTab === "routes" ? "成员发布学习路线后会出现在这里。" : "官方资料库暂无条目。"),
          actions: curQ
            ? [el("button", { class: "btn btn-ghost", type: "button", onclick: function () { searchInput.input.value = ""; wikiGo(curTab, ""); } }, "清除搜索")]
            : [el("a", { class: "btn btn-ghost", href: "#/explore" }, "去社区探索")]
        }));
        return;
      }
      var ul = el("ul", { class: "wiki-list" });
      rows.forEach(function (r, i) {
        var li = el("li", { class: "wiki-row" + (r.kind === "member" ? " is-member" : "") });
        li.appendChild(el("span", { class: "wiki-index" }, String(i + 1).padStart(2, "0")));
        var main = el("div", { class: "wiki-row-main" });
        main.appendChild(el("a", { class: "wiki-row-title", href: r.href }, r.title));
        if (r.summary) main.appendChild(el("p", { class: "wiki-row-summary" }, r.summary));
        li.appendChild(main);
        var side = el("div", { class: "wiki-row-side" });
        if (r.kind === "member") side.appendChild(el("span", { class: "xchip" }, r.type === "route" ? "成员路线" : "成员站点"));
        if (r.meta) side.appendChild(el("span", { class: "wiki-row-meta" }, r.meta));
        if (r.time) side.appendChild(el("span", { class: "wiki-row-time" }, fmtDate(r.time)));
        li.appendChild(side);
        ul.appendChild(li);
      });
      listBox.appendChild(ul);
    }
    wikiPaint = paint;

    function wikiGo(t, query) {
      var h = wikiHash(t, query);
      if (location.hash !== h) history.replaceState(null, "", h);
      state.routeParams.tab = t;
      state.routeParams.q = query;
      paint();
    }
    searchInput.input.addEventListener("input", function () {
      state.routeParams.q = searchInput.getValue();
      var h = wikiHash(state.routeParams.tab || "routes", state.routeParams.q);
      if (location.hash !== h) history.replaceState(null, "", h);
      paint();
    });

    await loadWikiMembers();
    paint();
  }
  var wikiPaint = null;

  function renderWikiDoc() {
    var id = state.routeParams.id || "";
    var found = navFind(id);
    appendChildren(viewEl, [el("p", { class: "dc-kicker" }, "WIKI / 资料详情")]);
    if (!found) {
      appendChildren(viewEl, [
        heading("h1", "没有找到这份资料"),
        emptyBlock({
          title: "链接可能已失效",
          text: "该条目不在根站 data/links.js 中。",
          actions: [el("a", { class: "btn btn-ghost", href: "#/wiki" }, "返回知识库")]
        })
      ]);
      focusHeading();
      return;
    }
    var it = found.item;
    var catLabel = (found.cat && found.cat.name) || "协会资料";
    var tabKey = found.cat && found.cat.id === "tools" ? "sites" : (found.cat && found.cat.id) || "docs";
    var meta = [];
    if (it.source) meta.push(it.source);
    if (it.updated) meta.push("更新 " + it.updated);
    if (it.size || it.format) meta.push([it.size, it.format].filter(Boolean).join(" · "));

    var kids = [
      heading("h1", it.title),
      el("p", { class: "dc-kicker" }, "KNOWLEDGE / " + catLabel),
      it.summary ? el("p", { class: "wiki-doc-summary" }, it.summary) : null,
      meta.length ? el("p", { class: "wiki-doc-meta" }, meta.join(" · ")) : null,
      Array.isArray(it.tags) && it.tags.length ? el("ul", { class: "dc-tags" }, it.tags.map(function (t) { return el("li", null, String(t)); })) : null
    ];
    if (it.url) {
      kids.push(el("div", { class: "btn-row" }, el("a", {
        class: "btn btn-primary", href: it.url, target: "_blank", rel: "noopener noreferrer"
      }, it.urlLabel || "资料下载")));
    }
    var packs = Array.isArray(it.pack) ? it.pack : [];
    if (packs.length) {
      kids.push(el("h2", null, "资料包 · " + packs.length + " 个"));
      kids.push(el("ul", { class: "wiki-packs" }, packs.map(function (p) {
        var bits = [p.size, p.format].filter(Boolean).join(" · ");
        return el("li", { class: "wiki-pack" + (p.id === found.packId ? " is-target" : "") }, [
          el("div", { class: "wiki-pack-main" }, [
            el("a", { class: "wiki-pack-title", href: p.url, target: "_blank", rel: "noopener noreferrer" }, p.title || "资料包"),
            p.summary ? el("p", { class: "wiki-pack-summary" }, p.summary) : null
          ]),
          bits ? el("span", { class: "wiki-pack-meta" }, bits) : null
        ]);
      })));
    }
    if (it.allUrl) {
      kids.push(el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost", href: it.allUrl, target: "_blank", rel: "noopener noreferrer" }, "查看全部资料包")));
    }
    if (it.extractCode) kids.push(el("p", { class: "wiki-doc-note" }, "提取码：" + it.extractCode));
    kids.push(el("p", { class: "wiki-doc-note" }, "官方资料直接读取根站 data/links.js（只读），社区不复制快照、不改内容。"));
    kids.push(el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost", href: "#/wiki?tab=" + tabKey }, "返回知识库")));
    appendChildren(viewEl, kids);
    focusHeading();
  }

  /* ══════════ 视图：内容详情 + 评论 ══════════ */
  async function renderPost() {
    var id = state.routeParams.id;
    var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在加载内容…"]);
    appendChildren(viewEl, [el("p", { class: "dc-kicker" }, "POST / 内容详情"), loadSlot]);
    focusHeading();

    var postP = Api.getPost(id);
    var comP = Api.listComments(id);
    var myP = state.session ? Api.getMyProfile() : Promise.resolve({ ok: true, data: null });
    var pr = await postP;
    if (state.route !== "/p" || state.routeParams.id !== id) return;
    if (!pr.ok) {
      clear(loadSlot);
      if (maybeHandleAuthError(pr.error)) return;
      loadSlot.appendChild(errorBox(pr.error, function () { onRoute(); }));
      return;
    }
    var post = pr.data;
    if (!post) {
      clear(loadSlot);
      loadSlot.appendChild(card([
        el("p", { class: "lead" }, "内容不存在或不可见（可能为草稿/被隐藏，或作者未获批）。"),
        el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost", href: "#/browse/board" }, "返回浏览"))
      ]));
      return;
    }
    var cr = await comP;
    var my = await myP;
    var myProfile = my.ok ? my.data : null;
    var canComment = !!(myProfile && myProfile.status === "approved" && post.status === "published");
    var isAdmin = isAdminHint();
    var comments = (cr.ok && Array.isArray(cr.data)) ? cr.data : [];

    clear(viewEl);
    var author = post.author || {};
    var headKids = [
      el("p", { class: "dc-kicker" }, "POST / 内容详情"),
      el("div", { class: "post-meta" }, [typeBadge(post.type), post.is_featured ? el("span", { class: "badge badge-approved" }, "精选") : null, el("span", { class: "badge badge-type" }, POST_STATUS_LABEL[post.status] || post.status)]),
      heading("h1", post.title),
      el("div", { class: "post-byline" }, [
        avatarPh(author.nickname),
        author.id ? el("a", { href: "#/u/" + author.id }, author.nickname || "成员") : el("span", null, "成员"),
        el("span", { class: "muted small" }, "发布于 " + fmtDate(post.published_at))
      ]),
      post.summary ? el("p", { class: "lead" }, post.summary) : null,
      card([el("h2", null, "类型详情"), renderDetailsBlock(post.type, post.details)])
    ];
    if (isAdmin && post.status === "published") {
      headKids.push(card([
        el("h2", null, "管理操作"),
        el("div", { class: "btn-row" }, [
          el("button", { class: "btn btn-danger btn-sm", type: "button", onclick: function () { openModerateDialog("post", post.id, "hide", "隐藏该内容", function () { toast("已隐藏"); navigate("/browse/" + post.type); }); } }, "隐藏"),
          post.is_featured
            ? el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { openModerateDialog("post", post.id, "unfeature", "取消精选", function () { renderPost(); }); } }, "取消精选")
            : el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { openModerateDialog("post", post.id, "feature", "设为社区精选", function () { renderPost(); }); } }, "设为精选")
        ]),
        el("p", { class: "muted small" }, "精选仅影响本社区，与根导航 data/links.js 无关。")
      ]));
    }
    appendChildren(viewEl, headKids);

    // 评论区
    var comCount = el("span", { class: "muted small" });
    var comList = el("ul", { class: "comment-list" });
    var comCard = card([el("div", { class: "section-head" }, [el("h2", null, "评论"), comCount]), comList]);
    function paintCount() { comCount.textContent = comments.length + " 条"; }
    function commentRow(c) {
      var ca = c.author || {};
      var mine = !!(state.user && c.author_id === state.user.id);
      var actions = [];
      if (mine) actions.push(el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { deleteComment(c); } }, "删除"));
      if (isAdmin) actions.push(el("button", { class: "btn btn-danger btn-sm", type: "button", onclick: function () { openModerateDialog("comment", c.id, "hide", "隐藏该评论", function () { comments = comments.filter(function (x) { return x.id !== c.id; }); paintComments(); }); } }, "隐藏"));
      return el("li", { class: "comment", "data-comment-id": c.id }, [
        el("div", { class: "comment-head" }, [
          avatarPh(ca.nickname),
          ca.id ? el("a", { href: "#/u/" + ca.id }, ca.nickname || "成员") : el("span", null, "成员"),
          el("span", { class: "muted small" }, fmtDate(c.created_at)),
          actions.length ? el("span", { class: "comment-actions" }, actions) : null
        ]),
        el("p", { class: "comment-body" }, c.body)
      ]);
    }
    function paintComments() {
      clear(comList); paintCount();
      if (!comments.length) { comList.appendChild(el("li", { class: "muted small" }, "暂无评论。")); return; }
      comments.forEach(function (c) { comList.appendChild(commentRow(c)); });
    }
    async function deleteComment(c) {
      var r = await Api.deleteMyComment(c.id);
      if (r.ok) { comments = comments.filter(function (x) { return x.id !== c.id; }); paintComments(); toast("评论已删除"); }
      else if (!maybeHandleAuthError(r.error)) toast(Api.friendly(r.error));
    }
    paintComments();
    appendChildren(viewEl, [comCard]);

    if (canComment) {
      var body = makeField({ id: "cm-body", label: "发表评论", textarea: true, rows: 3, maxlength: 2000, required: true, placeholder: "1–2000 字，纯文本，不含 < >" });
      var errSlot = el("div", null);
      var submit = el("button", { class: "btn btn-primary", type: "submit" }, "发布评论");
      var form = el("form", { class: "form", novalidate: true }, [
        body.root, errSlot,
        el("div", { class: "form-actions" }, submit),
        el("p", { class: "form-foot" }, "评论发布即公开，平铺展示；管理员可事后隐藏。")
      ]);
      form.addEventListener("submit", async function (ev) {
        ev.preventDefault();
        clear(errSlot);
        var text = body.getValue().trim();
        if (!text || text.length > 2000) { body.setError("评论需 1–2000 字。"); body.input.focus(); return; }
        if (text.indexOf("<") !== -1 || text.indexOf(">") !== -1) { body.setError("评论不能包含 < 或 >。"); body.input.focus(); return; }
        body.setError("");
        submit.disabled = true; submit.textContent = "发布中…";
        var r = await Api.commentCreate(post.id, text);
        submit.disabled = false; submit.textContent = "发布评论";
        if (r.ok) {
          // 本地追加，不整页刷新
          comments.push({ id: r.data.comment.id, body: text, created_at: r.data.comment.created_at, author_id: state.user.id, author: { id: state.user.id, nickname: myProfile.nickname } });
          paintComments();
          body.input.value = "";
          toast("评论已发布");
        } else if (!maybeHandleAuthError(r.error)) {
          errSlot.appendChild(errorBox(r.error));
        }
      });
      appendChildren(viewEl, [card(form)]);
    } else if (state.session) {
      appendChildren(viewEl, [card(el("p", { class: "muted small" }, "获批成员才能发表评论。"))]);
    } else {
      appendChildren(viewEl, [card(el("p", { class: "muted small" }, ["登录并获批后可发表评论。", el("a", { href: "#/login" }, "去登录")]))]);
    }
    focusHeading();
  }

  /* ══════════ 视图：成员公开主页 ══════════ */
  /* 公开主页（契约 prototype-integration P1）：只渲染 profiles 公开列 + published 帖；
   * 不读 profile_private，不显示真名/学号/邮箱；无字段就整块不渲染，不用占位填充。 */
  function memberHead(p) {
    var name = heading("h1", (p.nickname && String(p.nickname).trim()) || "成员");
    name.className = "member-name";
    name.appendChild(el("span", { class: "badge badge-approved" }, "已获批"));
    var main = el("div", { class: "member-main" }, name);
    if (p.direction) main.appendChild(el("p", { class: "member-direction" }, String(p.direction)));
    if (p.bio) main.appendChild(el("p", { class: "member-bio" }, String(p.bio)));
    if (p.homepage_url) {
      main.appendChild(el("p", { class: "member-link" }, [
        el("span", { class: "member-link-label" }, "公开作品主页"),
        isHttps(p.homepage_url) ? safeLink(p.homepage_url) : el("span", { class: "muted" }, "（链接格式不可用）")
      ]));
    }
    return el("header", { class: "member-head" }, [
      memberAvatar(p.nickname),
      main
    ]);
  }

  function memberAvatar(nickname) {
    var av = avatarPh(nickname);
    av.className = "avatar-ph member-avatar";
    return av;
  }

  function memberWorkRow(row) {
    return el("li", { class: "post-row member-work" }, [
      el("div", { class: "post-row-main" }, [
        el("a", { class: "post-title", href: "#/p/" + encodeURIComponent(row.id) }, row.title),
        el("div", { class: "post-meta" }, [
          typeBadge(row.type),
          row.is_featured ? el("span", { class: "badge badge-approved" }, "精选") : null,
          row.published_at ? el("span", { class: "muted small" }, "发布于 " + fmtDate(row.published_at)) : null
        ])
      ]),
      row.summary ? el("p", { class: "post-summary" }, row.summary) : null
    ]);
  }

  async function renderUser() {
    var id = state.routeParams.id;
    var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在加载成员主页…"]);
    appendChildren(viewEl, [el("p", { class: "pane-kicker" }, "COMMUNITY / 成员"), loadSlot]);
    focusHeading();
    var profP = Api.getPublicProfile(id);
    var postsP = Api.listPublished({ authorId: id, limit: 20 });
    var pr = await profP;
    if (state.route !== "/u" || state.routeParams.id !== id) return;
    if (!pr.ok) {
      clear(loadSlot);
      loadSlot.className = "";
      if (maybeHandleAuthError(pr.error)) return;
      loadSlot.appendChild(errorBox(pr.error, function () { onRoute(); }));
      return;
    }
    var p = pr.data;
    var ownAccount = !!(state.user && state.user.id === id);
    if (!p || p.status !== "approved") {
      /* 统一不可用：不区分不存在/未获批/已停用，也不透露他人状态；仅本人多一条自查入口。 */
      clear(loadSlot);
      loadSlot.className = "";
      var nf = card([
        el("h2", null, "该成员主页不可访问"),
        el("p", { class: "lead" }, "可能不存在，或该账号当前未公开。公开主页只展示已获批成员主动公开的资料。"),
        el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost", href: "#/browse/board" }, "浏览公开内容"))
      ]);
      if (ownAccount) {
        nf.appendChild(el("p", { class: "muted small" }, "这是你自己的账号：主页尚未公开，可在「我的状态」查看申请进度。"));
        nf.appendChild(el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost btn-sm", href: "#/status" }, "我的状态")));
      }
      loadSlot.appendChild(nf);
      return;
    }
    var postsR = await postsP;
    if (state.route !== "/u" || state.routeParams.id !== id) return;
    clear(viewEl);
    var worksBox = el("div", { id: "user-posts" });
    var countLabel = el("span", { class: "muted small" });
    appendChildren(viewEl, [
      el("p", { class: "pane-kicker" }, "COMMUNITY / 成员"),
      memberHead(p),
      el("div", { class: "card member-works" }, [
        el("div", { class: "section-head" }, [el("h2", null, "公开作品"), countLabel]),
        worksBox
      ]),
      el("p", { class: "muted small" }, "公开主页仅展示昵称、方向、简介、公开作品主页与公开作品；不展示真实姓名、学号、邮箱。")
    ]);
    focusHeading();
    if (!postsR.ok) {
      worksBox.appendChild(errorBox(postsR.error, function () { onRoute(); }));
      return;
    }
    var rows = Array.isArray(postsR.data) ? postsR.data : [];
    countLabel.textContent = rows.length ? (rows.length < 20 ? "共 " + rows.length + " 篇" : "最近 20 篇") : "";
    if (!rows.length) {
      worksBox.appendChild(el("div", { class: "empty" }, [
        el("h2", null, "暂无公开作品"),
        el("p", null, "该成员还没有发布公开内容。已隐藏或草稿内容不会出现在这里。"),
        el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost btn-sm", href: "#/browse/board" }, "浏览公开内容"))
      ]));
      return;
    }
    worksBox.appendChild(el("ul", { class: "post-list" }, rows.map(memberWorkRow)));
  }

  /* ══════════ 视图：我的内容 ══════════ */
  async function renderMe() {
    appendChildren(viewEl, [meTabs("content"), el("p", { class: "pane-kicker" }, "MEMBER / 成员中心"), heading("h1", "成员中心")]);
    focusHeading();
    if (!state.session) {
      viewEl.appendChild(card([
        el("p", { class: "lead" }, "请先登录后管理你的内容。"),
        el("div", { class: "btn-row" }, el("button", { class: "btn btn-primary", type: "button", onclick: function () { state.pendingRoute = "/me"; navigate("/login"); } }, "去登录"))
      ]));
      return;
    }
    var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在读取…"]);
    viewEl.appendChild(loadSlot);
    var pr = await Api.getMyProfile();
    if (!pr.ok) { clear(loadSlot); if (maybeHandleAuthError(pr.error)) return; loadSlot.appendChild(errorBox(pr.error, function () { onRoute(); })); return; }
    if (!pr.data || pr.data.status !== "approved") {
      clear(loadSlot);
      loadSlot.appendChild(card([
        el("p", { class: "lead" }, "获批成员才能创作内容。当前状态：" + (STATUS_LABEL[pr.data && pr.data.status] || "未申请") + "。"),
        el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost", href: "#/status" }, "查看我的状态"))
      ]));
      return;
    }
    state.profile = pr.data;
    var mr = await Api.listMyPosts();
    if (!mr.ok) { clear(loadSlot); if (maybeHandleAuthError(mr.error)) return; loadSlot.appendChild(errorBox(mr.error, function () { onRoute(); })); return; }
    state.myPosts = Array.isArray(mr.data) ? mr.data : [];
    clear(loadSlot);
    paintMe();

    function paintMe() {
      // 移除旧的列表区（保留 heading）
      var old = document.getElementById("me-body");
      if (old) old.parentNode.removeChild(old);
      var body = el("div", { id: "me-body" });
      body.appendChild(card([
        el("h2", null, "新建内容"),
        el("div", { class: "btn-row" }, CONTENT_TYPES.map(function (t) {
          return el("a", { class: "btn btn-ghost btn-sm", href: "#/me/new/" + t }, "新建" + TYPE_LABEL[t]);
        }).concat([el("a", { class: "btn btn-ghost btn-sm", href: "#/me/profile" }, "我的资料")])),
        el("p", { class: "muted small" }, "草稿仅自己可见；发布即公开，管理员可事后隐藏。图片与文件附件将在后续 OSS 阶段开放。")
      ]));
      [["draft", "草稿"], ["published", "已发布"], ["hidden", "被隐藏"]].forEach(function (pair) {
        var rows = state.myPosts.filter(function (p) { return p.status === pair[0]; });
        var sec = card([el("h2", null, pair[1] + "（" + rows.length + "）")]);
        if (!rows.length) sec.appendChild(el("p", { class: "muted small" }, "暂无" + pair[1] + "内容。"));
        else sec.appendChild(el("ul", { class: "post-list" }, rows.map(meRow)));
        body.appendChild(sec);
      });
      viewEl.appendChild(body);
    }

    function meRow(p) {
      var actions = [];
      if (p.status === "draft") {
        actions.push(el("a", { class: "btn btn-ghost btn-sm", href: "#/me/edit/" + p.id }, "编辑"));
        actions.push(el("button", { class: "btn btn-primary btn-sm", type: "button", onclick: function () { confirmPublish(p); } }, "发布"));
      } else if (p.status === "published") {
        actions.push(el("a", { class: "btn btn-ghost btn-sm", href: "#/p/" + p.id }, "查看"));
        actions.push(el("a", { class: "btn btn-ghost btn-sm", href: "#/me/edit/" + p.id }, "编辑"));
        actions.push(el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { confirmWithdraw(p); } }, "撤回"));
      } else {
        actions.push(el("span", { class: "muted small" }, "被管理员隐藏，暂不可编辑。"));
      }
      return el("li", { class: "post-row" }, [
        el("div", { class: "post-row-main" }, [
          el("span", { class: "post-title" }, p.title),
          el("div", { class: "post-meta" }, [typeBadge(p.type), badge(p.status), p.is_featured ? el("span", { class: "badge badge-approved" }, "精选") : null, el("span", { class: "muted small" }, fmtDate(p.updated_at))])
        ]),
        el("div", { class: "btn-row" }, actions)
      ]);
    }

    function confirmPublish(p) {
      openConfirmDialog({
        title: "发布内容", okLabel: "确认发布",
        body: [el("p", null, "发布后「" + p.title + "」立即公开，无预审；管理员可事后隐藏。")],
        onRun: function () { return Api.postMutation(p.id, "publish"); },
        onSuccess: function (data) {
          p.status = "published"; p.published_at = data.published_at || p.published_at;
          paintMe(); toast("已发布，内容已公开");
        },
        onConflict: function () { onRoute(); }
      });
    }
    function confirmWithdraw(p) {
      openConfirmDialog({
        title: "撤回内容", okLabel: "确认撤回", okClass: "btn-danger",
        body: [el("p", null, "撤回后「" + p.title + "」回到草稿并取消精选，不再公开。")],
        onRun: function () { return Api.postMutation(p.id, "withdraw"); },
        onSuccess: function () {
          p.status = "draft"; p.is_featured = false;
          paintMe(); toast("已撤回为草稿");
        },
        onConflict: function () { onRoute(); }
      });
    }
  }

  /* ══════════ 视图：新建 / 编辑内容 ══════════ */
  async function renderMeNew() {
    var type = state.routeParams.type || "board";
    await guardApprovedForContent(function () {
      var form = contentForm(type, {}, !Api.configState.configured);
      var errSlot = el("div", null);
      var submit = el("button", { class: "btn btn-primary", type: "submit", disabled: !Api.configState.configured }, "保存草稿");
      var f = el("form", { class: "form", novalidate: true }, [
        el("p", { class: "fieldset-note" }, "保存为草稿（仅自己可见）；之后在「我的内容」发布。发布即公开，管理员可事后隐藏。"),
        type === "driver" ? el("p", { class: "fieldset-note" }, "本阶段无 ZIP 附件，驱动以仓库链接分享（必填）。图片与文件附件将在后续 OSS 阶段开放。") : el("p", { class: "fieldset-note" }, "图片与文件附件将在后续 OSS 阶段开放。"),
        form.nodes, errSlot,
        el("div", { class: "form-actions" }, submit)
      ]);
      f.addEventListener("submit", async function (ev) {
        ev.preventDefault(); clear(errSlot);
        var v = form.validate(); if (!v.ok) return;
        submit.disabled = true; submit.textContent = "保存中…";
        var r = await Api.createDraft({ type: type, title: v.values.title, summary: v.values.summary, details: v.values.details });
        submit.disabled = false; submit.textContent = "保存草稿";
        if (r.ok) { toast("草稿已保存"); navigate("/me"); }
        else if (!maybeHandleAuthError(r.error)) errSlot.appendChild(errorBox(r.error));
      });
      appendChildren(viewEl, [
        el("p", { class: "pane-kicker" }, "COMMUNITY / 新建"),
        heading("h1", "新建 · " + TYPE_LABEL[type]),
        card(f)
      ]);
      focusHeading();
    });
  }

  async function renderMeEdit() {
    var id = state.routeParams.id;
    await guardApprovedForContent(async function () {
      var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在读取内容…"]);
      appendChildren(viewEl, [el("p", { class: "pane-kicker" }, "COMMUNITY / 编辑"), loadSlot]);
      focusHeading();
      var pr = await Api.getMyPost(id);
      if (!pr.ok) { clear(loadSlot); if (maybeHandleAuthError(pr.error)) return; loadSlot.appendChild(errorBox(pr.error, function () { onRoute(); })); return; }
      var post = pr.data;
      if (!post) { clear(loadSlot); loadSlot.appendChild(card(el("p", { class: "lead" }, "内容不存在或不属于你。"))); return; }
      if (post.status === "hidden") {
        clear(loadSlot);
        loadSlot.appendChild(card([
          el("p", { class: "lead" }, "该内容被管理员隐藏，暂不可编辑。请联系管理员。"),
          el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost", href: "#/me" }, "返回我的内容"))
        ]));
        return;
      }
      var isDraft = post.status === "draft";
      var form = contentForm(post.type, post, !Api.configState.configured);
      var errSlot = el("div", null);
      var submit = el("button", { class: "btn btn-primary", type: "submit", disabled: !Api.configState.configured }, isDraft ? "保存草稿" : "保存已发布修改");
      var f = el("form", { class: "form", novalidate: true }, [
        el("div", { class: "post-meta" }, [typeBadge(post.type), el("span", { class: "badge badge-type" }, POST_STATUS_LABEL[post.status] || post.status)]),
        el("p", { class: "fieldset-note" }, isDraft ? "草稿仅自己可见。" : "已发布内容的修改立即公开；管理员可事后隐藏。"),
        form.nodes, errSlot,
        el("div", { class: "form-actions" }, submit)
      ]);
      f.addEventListener("submit", async function (ev) {
        ev.preventDefault(); clear(errSlot);
        var v = form.validate(); if (!v.ok) return;
        submit.disabled = true; submit.textContent = "保存中…";
        var r = isDraft
          ? await Api.updateDraft(post.id, v.values)
          : await Api.postUpdatePublished(post.id, v.values);
        submit.disabled = false; submit.textContent = isDraft ? "保存草稿" : "保存已发布修改";
        if (r.ok) { toast(isDraft ? "草稿已保存" : "已发布修改已保存"); navigate("/me"); }
        else if (!maybeHandleAuthError(r.error)) errSlot.appendChild(errorBox(r.error));
      });
      clear(viewEl);
      appendChildren(viewEl, [
        el("p", { class: "pane-kicker" }, "COMMUNITY / 编辑"),
        heading("h1", "编辑 · " + TYPE_LABEL[post.type]),
        card(f)
      ]);
      focusHeading();
    });
  }

  // 创作类路由 guard：登录 + 本人 approved（后端仍是边界）
  async function guardApprovedForContent(onReady) {
    if (!state.session) {
      appendChildren(viewEl, [
        el("p", { class: "pane-kicker" }, "COMMUNITY"),
        heading("h1", "需要登录"),
        card([
          el("p", { class: "lead" }, "请先登录后再创作内容。"),
          el("div", { class: "btn-row" }, el("button", { class: "btn btn-primary", type: "button", onclick: function () { state.pendingRoute = location.hash.replace(/^#/, "") || "/me"; navigate("/login"); } }, "去登录"))
        ])
      ]);
      focusHeading();
      return;
    }
    var pr = await Api.getMyProfile();
    if (!pr.ok) {
      if (maybeHandleAuthError(pr.error)) return;
      appendChildren(viewEl, [heading("h1", "我的内容"), errorBox(pr.error, function () { onRoute(); })]);
      focusHeading();
      return;
    }
    if (!pr.data || pr.data.status !== "approved") {
      appendChildren(viewEl, [
        el("p", { class: "pane-kicker" }, "COMMUNITY"),
        heading("h1", "需要获批"),
        card([
          el("p", { class: "lead" }, "获批成员才能创作内容。当前状态：" + (STATUS_LABEL[pr.data && pr.data.status] || "未申请") + "。"),
          el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost", href: "#/status" }, "查看我的状态"))
        ])
      ]);
      focusHeading();
      return;
    }
    state.profile = pr.data;
    await onReady();
  }

  /* ══════════ 视图：我的资料（公开列编辑，独立于 account-apply） ══════════ */
  async function renderProfileEdit() {
    await guardApprovedForContent(async function () {
      var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在读取资料…"]);
      appendChildren(viewEl, [meTabs("account"), el("p", { class: "pane-kicker" }, "MEMBER / 我的资料"), heading("h1", "我的资料"), loadSlot]);
      focusHeading();
      var pr = await Api.getPublicProfile(state.user.id);
      if (!pr.ok) { clear(loadSlot); if (maybeHandleAuthError(pr.error)) return; loadSlot.appendChild(errorBox(pr.error, function () { onRoute(); })); return; }
      var p = pr.data || {};
      var nickname = makeField({ id: "pf-nickname", label: "公开昵称", required: true, maxlength: 24, value: p.nickname || "", hint: "2–24 字，需唯一。" });
      var bio = makeField({ id: "pf-bio", label: "简介（可选）", textarea: true, rows: 3, maxlength: 200, value: p.bio || "", placeholder: "≤200 字" });
      var direction = makeField({ id: "pf-direction", label: "方向（可选）", maxlength: 40, value: p.direction || "", placeholder: "如 电源 / PCB" });
      var homepage = makeField({ id: "pf-homepage", label: "公开作品主页（可选）", type: "url", value: p.homepage_url || "", placeholder: "https://…" });
      var errSlot = el("div", null);
      var submit = el("button", { class: "btn btn-primary", type: "submit" }, "保存资料");
      var f = el("form", { class: "form", novalidate: true }, [
        el("div", { class: "profile-head" }, [avatarPh(p.nickname), el("p", { class: "muted small" }, "头像将在后续 OSS 附件阶段开放，当前为占位。")]),
        nickname.root, bio.root, direction.root, homepage.root, errSlot,
        el("div", { class: "form-actions" }, submit),
        el("p", { class: "form-foot" }, "此表单仅更新公开资料列，不走 account-apply；不展示/不修改真实姓名、学号等私密字段。")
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
        if (r.ok) { if (state.profile) state.profile.nickname = nick; renderNav(); toast("资料已保存"); }
        else if (!maybeHandleAuthError(r.error)) errSlot.appendChild(errorBox(r.error));
      });
      clear(loadSlot);
      loadSlot.appendChild(card(f));
    });
  }

  /* ══════════ 视图：管理 · 内容管理 ══════════ */
  async function renderAdminContent(container) {
    var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在加载内容…"]);
    container.appendChild(loadSlot);
    var pubP = Api.listPublished({ limit: 50 });
    var hidP = Api.adminRead("hidden_content", { limit: 60 });
    var pub = await pubP;
    var hid = await hidP;
    if (state.route !== "/admin" || state.adminTab !== "content") return;
    clear(loadSlot);
    if (!pub.ok && !hid.ok) {
      if (maybeHandleAuthError(pub.error)) return;
      container.appendChild(errorBox(pub.error, function () { renderAdminBody(container, null); }));
      return;
    }
    var refresh = function () { renderAdminBody(container, null); };

    // 公开内容（可 hide / feature / unfeature）
    var pubSec = card([el("h2", null, "公开内容（可隐藏 / 精选）")]);
    if (!pub.ok) pubSec.appendChild(errorBox(pub.error));
    else {
      var rows = Array.isArray(pub.data) ? pub.data : [];
      if (!rows.length) pubSec.appendChild(el("p", { class: "muted small" }, "暂无公开内容。"));
      else pubSec.appendChild(el("ul", { class: "post-list" }, rows.map(function (p) {
        return el("li", { class: "post-row" }, [
          el("div", { class: "post-row-main" }, [
            el("a", { class: "post-title", href: "#/p/" + p.id }, p.title),
            el("div", { class: "post-meta" }, [typeBadge(p.type), p.is_featured ? el("span", { class: "badge badge-approved" }, "精选") : null])
          ]),
          el("div", { class: "btn-row" }, [
            el("button", { class: "btn btn-danger btn-sm", type: "button", onclick: function () { openModerateDialog("post", p.id, "hide", "隐藏该内容", refresh); } }, "隐藏"),
            p.is_featured
              ? el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { openModerateDialog("post", p.id, "unfeature", "取消精选", refresh); } }, "取消精选")
              : el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { openModerateDialog("post", p.id, "feature", "设为社区精选", refresh); } }, "精选")
          ])
        ]);
      })));
    }
    container.appendChild(pubSec);

    // 隐藏内容（可 restore）
    var hidSec = card([el("h2", null, "隐藏内容（可恢复）")]);
    if (!hid.ok) hidSec.appendChild(errorBox(hid.error));
    else {
      var hp = (hid.data && hid.data.posts) || [];
      var hc = (hid.data && hid.data.comments) || [];
      if (!hp.length && !hc.length) hidSec.appendChild(el("p", { class: "muted small" }, "暂无隐藏内容。"));
      if (hp.length) {
        hidSec.appendChild(el("h3", null, "隐藏帖子"));
        hidSec.appendChild(el("ul", { class: "post-list" }, hp.map(function (p) {
          return el("li", { class: "post-row" }, [
            el("div", { class: "post-row-main" }, [
              el("span", { class: "post-title" }, p.title),
              el("div", { class: "post-meta" }, [typeBadge(p.type), badge(p.status), el("span", { class: "muted small" }, fmtDate(p.updated_at))])
            ]),
            el("div", { class: "btn-row" }, el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { openModerateDialog("post", p.id, "restore", "恢复该内容", refresh); } }, "恢复"))
          ]);
        })));
      }
      if (hc.length) {
        hidSec.appendChild(el("h3", null, "隐藏评论"));
        hidSec.appendChild(el("ul", { class: "comment-list" }, hc.map(function (c) {
          return el("li", { class: "comment" }, [
            el("p", { class: "comment-body" }, c.body),
            el("div", { class: "btn-row" }, [
              el("a", { class: "btn btn-ghost btn-sm", href: "#/p/" + c.post_id }, "查看帖子"),
              el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { openModerateDialog("comment", c.id, "restore", "恢复该评论", refresh); } }, "恢复")
            ])
          ]);
        })));
      }
    }
    container.appendChild(hidSec);
    container.appendChild(el("p", { class: "muted small" }, "精选与隐藏仅作用于本社区；与根导航 data/links.js 完全隔离。本阶段不做删除与附件管理。"));
  }

  /* ══════════ 启动 ══════════ */
  function isSecureContext() {
    var p = location.protocol, h = location.hostname;
    if (p === "https:") return true;
    if (p === "http:" && (h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1" || /\.localhost$/.test(h))) return true;
    return false;
  }

  function renderConfigBanner() {
    if (Api.configState.configured) { bannerEl.hidden = true; return; }
    bannerEl.hidden = false;
    clear(bannerEl);
    bannerEl.appendChild(el("p", null, "后端未配置：" + Api.configState.reason));
    bannerEl.appendChild(el("p", { class: "small" }, "注册 / 登录 / 审批暂不可用，当前仅展示界面，不会伪造功能成功。请管理员在 community/config.js 填入公开配置后刷新。"));
  }

  function closeAuthDialog() {
    lastFocused = null;
    try { if (dlg.open) dlg.close(); } catch (_) { dlg.removeAttribute("open"); }
  }

  function resetAuthScopedState() {
    clearAdminDetailCache();
    state.profile = null;
    state.profileStatusHint = null;
    state.adminRows = [];
    state.adminHasMore = false;
    state.adminDetail = null;
    state.draftApply = null;
    state.myPosts = [];
  }

  // 同一用户的 token 刷新 / visibility 恢复：只更新 session，不重渲染当前页。
  function applySameUserSession(sess) {
    var wasAdmin = isAdminHint();
    setSession(sess);
    var isAdmin = isAdminHint();
    if (wasAdmin !== isAdmin) {
      if (!isAdmin) {
        clearAdminDetailCache();
        state.adminRows = [];
        state.adminHasMore = false;
        state.adminDetail = null;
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
        state.loginNotice = "登录已过期，请重新登录。";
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
    renderConfigBanner();
    window.addEventListener("hashchange", onRoute);

    var session = await Api.getSession();
    setSession(session);
    Api.onAuthChange(handleAuthEvent);

    renderNav();
    onRoute();
  }

  // 全局兜底：不暴露内部栈/私密数据，仅给通用提示
  window.addEventListener("unhandledrejection", function (ev) {
    if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
    toast("发生未预期错误，请刷新重试。");
  });

  boot();
})();
