import { clear, el } from "./js/v113/base.js";
import { hasActiveUploads } from "./js/v113/upload.js";
import { Api, appEl, bannerEl, bindDialogEvents, closeAuthDialog, dlg, gate, isAdminHint, isSecureContext, navigate, onRoute, openPublishEntry, publishTopEl, renderNav, resetAuthScopedState, setHooks, setLoginNotice, setProfile, setRouteTable, setSession, state, toast } from "./js/v113/core.js";
import { renderHome, renderLogin, renderRegister, renderStatus, resetAccountState } from "./js/v113/account.js";
import { disposeExploreLoadMore, renderExplore } from "./js/v113/explore.js";
import { renderWiki, renderWikiDoc } from "./js/v113/wiki.js";
import { initTheme } from "./js/v113/theme.js";
import { disposeSearchLoadMore, initShell, renderSearch } from "./js/v113/search.js";
import { redirectToToolRun, renderPost } from "./js/v113/detail.js";
import { disposeProfileLoadMore, renderMe, renderProfileEdit, renderUser } from "./js/v113/profile.js";
import { renderMeEdit, renderMeNew } from "./js/v113/publish.js";
import { clearAdminDetailCache, renderAdmin, resetAdminState } from "./js/v113/admin.js";
/* 电创导航 · 成员社区 前端入口 main（app.js 拆分 R14 收尾：只保留启动、路由表与钩子装配、鉴权事件）
 * 模块：assets/js/v113/ 下 base/row/markdown/upload/stores/core/account/explore/wiki/theme/search/media/detail/profile/publish/admin；
 *      import 边白名单与 state 归属见 docs/contracts（app-modules 契约由终验收尾轮建立）。
 * 依据：docs/contracts/member-community.md §3、§4.6、§9.1、§10、§12、§13
 *
 * 路由：#/ 入口 · #/login 登录 · #/register 注册并申请 · #/status 本人状态 · #/admin 管理员审批
 * 安全：所有用户/管理员文本一律 textContent / 安全 DOM 组装，禁止 innerHTML 拼接；
 *      前端权限判断仅为引导，真正安全边界在后端（每次调用实时校验）。
 * 隐私：真实姓名/学号/备注/联系方式仅经 account-apply 提交，不写 localStorage、不写日志。
 * 无构建、无 npm、无运行时 CDN；仅引用本地 vendor 与 config。
 */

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
  initTheme();
  gate.hidden = true;
  appEl.hidden = false;
  bindDialogEvents();
  initShell();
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
  "/search": renderSearch,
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
  /* 离开视图收尾：管理台详情缓存 + 加载更多控制器；主题全站常驻，不按路由清除。 */
  onRouteLeave: function (route) {
    if (route !== "/admin") clearAdminDetailCache();
    disposeExploreLoadMore();
    disposeProfileLoadMore();
    disposeSearchLoadMore();
  }
});

boot();
