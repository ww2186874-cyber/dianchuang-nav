/* 电创导航 · 产品官网式首页原型（仅桌面）
 * 职责：首屏错峰淡入由 CSS 承担；本脚本负责——
 *   1) 顶栏滚动态；2) 从成员演示数据渲染 ≤3 张作品卡（学习路线卡指向 08 知识库完整路线）；
 *   3) IntersectionObserver 滚动跃出（逐组错峰，一次性）；
 *   4) 个人中心菜单（我的主页→08 当前演示身份公开主页；工作台/内容/状态→07 对应入口；
 *      登录说明对话框；Esc 归还焦点、inert、焦点圈定）；
 *   5) 演示身份（仅 localStorage 保存身份键，默认匿名）在 06/07/08 三个原型间保持一致；
 *   6) prefers-reduced-motion / 无 IO 时内容直接可见，功能不变。
 * 数据只读 links-data.js（data/links.js 快照）与 member-data.js（联调演示），不写回。
 * 社区入口指向 ../07-community-explore/；知识库入口指向 ../08-knowledge-profiles/。
 */
(function () {
  "use strict";
  document.documentElement.classList.add("js");

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var COMMUNITY = "../07-community-explore/index.html";
  var KNOWLEDGE = "../08-knowledge-profiles/index.html";

  /* ── 演示身份：只持久化身份键（anon/c/a/admin），不存任何真实个人资料或会话 ── */
  var IDENTITY_KEY = "dc-nav-demo-identity-v1";
  var IDENTITIES = {
    anon: { key: "anon", label: "匿名访客", initial: "", member: "" },
    c: { key: "c", label: "获批成员 · 联调测试C", initial: "C", member: "c" },
    a: { key: "a", label: "获批成员 · 联调测试A", initial: "A", member: "a" },
    admin: { key: "admin", label: "管理员 · 演示", initial: "管", member: "" }
  };
  var AVATAR_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/></svg>';
  function readIdentity() {
    try {
      var v = localStorage.getItem(IDENTITY_KEY);
      if (IDENTITIES[v]) return v;
    } catch (e) { /* 无 localStorage 时退回匿名 */ }
    return "anon";
  }
  function storeIdentity(key) {
    try { localStorage.setItem(IDENTITY_KEY, key); } catch (e) { /* 忽略：仅演示身份 */ }
  }
  var identity = readIdentity();
  function focusEl(node) { if (node) { try { node.focus({ preventScroll: true }); } catch (e) { node.focus(); } } }

  /* ── 顶栏滚动态 ── */
  var topbar = document.getElementById("topbar");
  function onScroll() { topbar.classList.toggle("is-scrolled", window.scrollY > 8); }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ── 成员作品卡（最多 3 个，演示数据，链接到社区详情深链 #/i/） ── */
  var TYPE_LABEL = { board: "板子", driver: "驱动", route: "路线", site: "好站" };
  var member = window.MEMBER_DEMO_DATA || { posts: [], authors: {} };
  var posts = (member.posts || []).filter(function (p) { return p.status === "published"; }).slice(0, 3);
  var grid = document.getElementById("works-grid");

  posts.forEach(function (p) {
    var author = (member.authors || {})[p.author] || { nickname: "成员", initial: "·" };
    var summary = String(p.summary || "").replace(/^演示摘要：/, "");
    /* 学习路线以 08 完整路线为 canonical（作者主页 → 路线详情）；其他作品仍在 07 社区详情 */
    var isRoute = p.type === "route";
    var href = isRoute
      ? KNOWLEDGE + "#/u/" + encodeURIComponent(p.author) + "/route/" + encodeURIComponent(p.id)
      : COMMUNITY + "#/i/" + encodeURIComponent(p.id);
    var goText = isRoute ? "在知识库查看完整路线" : "在社区查看";
    var wrap = document.createElement("div");
    wrap.setAttribute("data-reveal", "");
    var a = document.createElement("a");
    a.className = "work-card";
    a.href = href;
    a.setAttribute("aria-label", p.title + "（成员分享 · 演示），" + (isRoute ? "在知识库查看完整路线" : "在社区查看"));
    a.innerHTML =
      '<span class="work-top"><span class="work-type">' + (TYPE_LABEL[p.type] || "作品") + '</span>' +
      '<span class="badge-member">成员分享 · 演示</span></span>' +
      '<span class="work-title">' + p.title + '</span>' +
      '<span class="work-summary">' + summary + '</span>' +
      '<span class="work-foot"><span class="work-avatar" aria-hidden="true">' + author.initial + '</span>' +
      '<span class="work-author">' + author.nickname + '</span>' +
      '<span class="work-go">' + goText + '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></span></span>';
    wrap.appendChild(a);
    grid.appendChild(wrap);
  });

  /* ── 滚动跃出：IO 触发，组内错峰，一次性 ── */
  var revealEls = Array.prototype.slice.call(document.querySelectorAll("[data-reveal]"));
  Array.prototype.forEach.call(document.querySelectorAll("[data-reveal-group]"), function (g) {
    Array.prototype.forEach.call(g.querySelectorAll(":scope > [data-reveal]"), function (el, i) {
      el.style.setProperty("--rd", (i * 90) + "ms");
    });
  });
  function revealAll() {
    revealEls.forEach(function (el) { el.classList.add("is-revealed"); });
  }
  if (reduceMotion.matches || !("IntersectionObserver" in window)) {
    revealAll();
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add("is-revealed");
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.18, rootMargin: "0px 0px -6% 0px" });
    revealEls.forEach(function (el) { io.observe(el); });
    if (typeof reduceMotion.addEventListener === "function") {
      reduceMotion.addEventListener("change", function (e) { if (e.matches) revealAll(); });
    }
  }

  /* ── 个人中心菜单（我的主页→08 公开主页；工作台/内容/状态→07 对应入口） ── */
  var accBtn = document.getElementById("account-btn");
  var menu = document.getElementById("account-menu");
  var menuHead = document.getElementById("menu-head");
  var menuProfile = document.getElementById("menu-profile");
  var menuAuth = document.getElementById("menu-auth");
  var menuAdmin = document.getElementById("menu-admin");
  var menuOpen = false;

  function visibleMenuItems() {
    return Array.prototype.filter.call(menu.querySelectorAll(".menu-item"), function (b) { return !b.hidden; });
  }
  function renderMenu() {
    var id = IDENTITIES[identity];
    menuHead.textContent = id.label + " · 原型演示";
    menuAdmin.hidden = identity !== "admin";
    menuAuth.textContent = identity === "anon" ? "登录 / 注册" : "退出（演示）";
    Array.prototype.forEach.call(menu.querySelectorAll(".identity-row"), function (b) {
      var active = b.dataset.identity === identity;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-checked", active ? "true" : "false");
    });
    accBtn.innerHTML = identity === "anon"
      ? AVATAR_SVG
      : '<span class="avatar-initial">' + id.initial + "</span>";
    accBtn.setAttribute("title", "个人中心 · " + id.label);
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
  /* Tab 自然离开菜单时关闭（焦点归还交给浏览器默认顺序） */
  menu.addEventListener("focusout", function (e) {
    if (menuOpen && e.relatedTarget && !menu.contains(e.relatedTarget) && e.relatedTarget !== accBtn) {
      closeMenu(false);
    }
  });
  document.addEventListener("pointerdown", function (e) {
    if (menuOpen && !menu.contains(e.target) && !accBtn.contains(e.target)) closeMenu(false);
  });

  /* 我的主页：有成员公开主页的演示身份 → 08 #/u/<member>；匿名→登录说明；管理员→演示说明 */
  menuProfile.addEventListener("click", function () {
    var id = IDENTITIES[identity];
    if (!id.member) {
      openDialog(identity === "anon" ? "login" : "admin-profile");
      return;
    }
    closeMenu(false);
    location.href = KNOWLEDGE + "#/u/" + id.member;
  });
  Array.prototype.forEach.call(menu.querySelectorAll(".identity-row"), function (row) {
    row.addEventListener("click", function (e) {
      e.stopPropagation();
      identity = row.dataset.identity;
      storeIdentity(identity);
      renderMenu();
      var fresh = menu.querySelector('.identity-row[data-identity="' + row.dataset.identity + '"]');
      focusEl(fresh);
    });
  });
  /* 同一浏览器的多个原型标签页同步演示身份（storage 事件；不可用则仅本页生效） */
  window.addEventListener("storage", function (e) {
    if (e.key !== IDENTITY_KEY) return;
    identity = IDENTITIES[e.newValue] ? e.newValue : "anon";
    renderMenu();
  });

  /* ── 说明对话框（登录/退出/管理员主页） ── */
  var DIALOGS = {
    login: {
      title: "登录 / 注册",
      body: "<p>正式流程：注册 → 管理员批准 → 发布内容。发布即公开，无内容预审，管理员可事后隐藏。本原型未连接账号系统；可在头像菜单底部切换演示身份。</p><p><span class=\"route-line\">community/ → 登录 / 注册</span></p>"
    },
    "admin-profile": {
      title: "我的主页",
      body: "<p>当前演示身份是管理员，没有成员公开主页；成员公开主页只属于获批成员。</p><p>在头像菜单底部切换为「获批成员 · 联调测试C/A」，即可打开 08 知识库原型里的公开主页。</p>"
    },
    logout: {
      title: "已退出（演示身份）",
      body: "<p>演示身份已切换为匿名访客；仅影响 06/07/08 三个原型界面的头像菜单，不影响任何真实账号。</p>"
    }
  };
  var backdrop = document.getElementById("dialog-backdrop");
  var dialog = document.getElementById("dialog");
  var dialogTitle = document.getElementById("dialog-title");
  var dialogBody = document.getElementById("dialog-body");
  var dialogClose = document.getElementById("dialog-close");
  var dialogOk = document.getElementById("dialog-ok");
  var inertTargets = [topbar, document.querySelector("main"), document.querySelector(".footer"), document.querySelector(".skip-link")];
  var dialogOpen = false;

  function openDialog(key) {
    var d = DIALOGS[key];
    if (!d) return;
    closeMenu(false);
    dialogTitle.textContent = d.title;
    dialogBody.innerHTML = d.body;
    backdrop.hidden = false;
    dialogOpen = true;
    inertTargets.forEach(function (el) { if (el) el.setAttribute("inert", ""); });
    dialogClose.focus();
  }
  function closeDialog() {
    if (!dialogOpen) return;
    backdrop.hidden = true;
    dialogOpen = false;
    inertTargets.forEach(function (el) { if (el) el.removeAttribute("inert"); });
    accBtn.focus();
  }
  menuAuth.addEventListener("click", function () {
    if (identity === "anon") { openDialog("login"); return; }
    identity = "anon";
    storeIdentity(identity);
    openDialog("logout");
    renderMenu();
  });
  dialogClose.addEventListener("click", closeDialog);
  dialogOk.addEventListener("click", closeDialog);
  backdrop.addEventListener("pointerdown", function (e) { if (e.target === backdrop) closeDialog(); });
  backdrop.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeDialog(); return; }
    if (e.key === "Tab") {
      var focusables = [dialogClose, dialogOk];
      var i = focusables.indexOf(document.activeElement);
      e.preventDefault();
      var next = e.shiftKey ? (i - 1 + focusables.length) % focusables.length : (i + 1) % focusables.length;
      focusables[next].focus();
    }
  });
  /* 兜底：对话框开着时 Esc 在 document 层也生效 */
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && dialogOpen) closeDialog();
  });

  /* 锚点跳转前收起菜单 */
  Array.prototype.forEach.call(document.querySelectorAll('a[href^="#"]'), function (a) {
    a.addEventListener("click", function () { closeMenu(false); });
  });

  renderMenu();
})();