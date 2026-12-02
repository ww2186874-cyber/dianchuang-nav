// 电创导航 · 成员社区 前端模块：account（拆分 R6）
// 由 assets/app.js 逐字迁出（仅去掉原 IIFE 的两空格缩进，语句与注释文本不变）。
// 依赖方向见 docs/contracts/app-modules.md（由终验收尾轮建立）。
// 相对 import 一律带 .js；除 main 外不发起监听/启动等顶层副作用。
import { EXPLORE_TYPES, appendChildren, badge, card, clear, cloneTemplate, commentCountChip, el, fmtDate, heading, pageShell, svgIcon } from "./base.js";
import { Api, doLogout, errorBox, focusHeading, makeField, maybeHandleAuthError, navigate, onRoute, renderNav, setLoginNotice, setPendingRoute, setProfile, setProfileStatusHint, setSession, state, toast, viewEl } from "./core.js";

var accountState = { draftApply: null, loginEmail: "", registerError: null };
export function resetAccountState() { accountState.draftApply = null; accountState.registerError = null; }

export var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export var STUDENT_RE = /^[A-Za-z0-9]{4,20}$/;

// 申请资料字段（昵称/真名/学号/备注/联系方式），返回 refs 与校验
export function buildApplyFields(prefix, prefill, disabled) {
  prefill = prefill || {};
  var nickname = makeField({ id: prefix + "-nickname", label: "公开昵称", required: true, maxlength: 24, autocomplete: "nickname", placeholder: "2–24 字，获批后公开且需唯一", value: prefill.nickname || "", disabled: disabled });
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

/* ══════════ 视图：首页（06 产品式，真实数据） ══════════ */
export function setupReveal() {
  var els = Array.prototype.slice.call(viewEl.querySelectorAll("[data-reveal]"));
  if (!els.length) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !("IntersectionObserver" in window)) {
    els.forEach(function (e) { e.classList.add("is-revealed"); });
    return;
  }
  document.documentElement.classList.add("js");
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (en.isIntersecting) { en.target.classList.add("is-revealed"); io.unobserve(en.target); }
    });
  }, { threshold: 0.18, rootMargin: "0px 0px -6% 0px" });
  els.forEach(function (e) { io.observe(e); });
}

export function homeWorkCard(row) {
  var author = row.author || {};
  var nick = author.nickname || "成员";
  var initial = nick.trim().charAt(0).toUpperCase() || "·";
  var typeLabel = row.type === "board" ? "板子" : (row.type === "driver" ? "驱动" : (row.type === "tool" ? "工具" : (row.type === "other" ? "其他" : "作品")));
  var cardEl = el("a", {
    class: "work-card", href: "#/p/" + encodeURIComponent(row.id),
    "aria-label": row.title + "（成员分享），在社区查看"
  }, [
    el("span", { class: "work-top" }, [
      el("span", { class: "work-type" }, typeLabel),
      el("span", { class: "badge-member" }, "成员分享")
    ]),
    el("span", { class: "work-title" }, row.title)
  ]);
  if (row.summary) cardEl.appendChild(el("span", { class: "work-summary" }, row.summary));
  var go = el("span", { class: "work-go" }, "在社区查看");
  go.appendChild(svgIcon("arrow-right", 13));
  cardEl.appendChild(el("span", { class: "work-foot" }, [
    el("span", { class: "work-avatar", "aria-hidden": "true" }, initial),
    el("span", { class: "work-author" }, nick),
    commentCountChip(row),
    go
  ]));
  var wrap = el("div", { "data-reveal": "" }, cardEl);
  return wrap;
}

export async function renderHome() {
  var hero = cloneTemplate("tpl-home-hero");
  var entries = cloneTemplate("tpl-home-entries");
  var grid = el("div", { class: "works-grid", id: "works-grid", "data-reveal-group": "" });
  var works = el("section", { class: "section", id: "works", "aria-labelledby": "works-title" }, [
    el("div", { class: "section-head", "data-reveal": "" }, [
      el("h2", { id: "works-title" }, "成员正在做什么")
    ]),
    grid
  ]);
  appendChildren(viewEl, [hero, entries, works]);
  setupReveal();

  var latest = await Api.listPublishedPage({ limit: 6, types: EXPLORE_TYPES });
  if (state.route !== "/") return;
  clear(grid);
  if (!latest.ok) {
    grid.appendChild(latest.error.code === "NOT_CONFIGURED"
      ? el("p", { class: "empty-block" }, "后端未配置，暂无法加载公开内容。")
      : errorBox(latest.error, function () { renderHome(); }));
    return;
  }
  var rows = (latest.ok && latest.data.rows ? latest.data.rows : [])
    .filter(function (row) { return EXPLORE_TYPES.indexOf(row.type) >= 0; })
    .slice(0, 3);
  if (!rows.length) {
    grid.appendChild(el("div", { class: "empty-block" }, [
      svgIcon("inbox", 30),
      el("h2", null, "还没有公开作品"),
      el("p", null, "社区里的板卡与驱动发布后会出现在这里。"),
      el("a", { class: "btn btn-ghost btn-sm", href: "#/explore" }, "去作品页")
    ]));
    return;
  }
  rows.forEach(function (row) { grid.appendChild(homeWorkCard(row)); });
  setupReveal();
}

/* ══════════ 视图：登录 ══════════ */
export function renderLogin() {
  if (state.session) { renderAlreadyLoggedIn(); return; }

  var email = makeField({ id: "login-email", label: "邮箱", type: "email", required: true, autocomplete: "username", placeholder: "you@example.com", value: accountState.loginEmail || "" });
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
    setProfile(null);
    setProfileStatusHint(null);
    setLoginNotice("");
    toast("欢迎回来");
    var dest = accountState.draftApply ? "/register" : (state.pendingRoute || "/status");
    setPendingRoute(null);
    navigate(dest);
  });

  appendChildren(viewEl, [pageShell("COMMUNITY / 登录", "登录", null, [
    state.loginNotice ? el("div", { class: "banner banner-info" }, el("p", null, state.loginNotice)) : null,
    card(form)
  ])]);
  focusHeading();
}

export function renderAlreadyLoggedIn() {
  appendChildren(viewEl, [pageShell("COMMUNITY / 登录", "你已登录", null, [
    card([
      el("p", { class: "lead" }, "当前已处于登录状态，无需重复登录。"),
      el("div", { class: "btn-row" }, [
        el("a", { class: "btn btn-primary", href: "#/status" }, "账号与权限"),
        el("button", { class: "btn btn-ghost", type: "button", onclick: doLogout }, "退出登录")
      ])
    ])
  ])]);
  focusHeading();
}

/* ══════════ 视图：注册并申请 ══════════ */
export function renderRegister() {
  if (state.session) { renderRegisterLoggedIn(); return; }
  renderRegisterAnonymous();
}

export function renderRegisterAnonymous() {
  var disabled = !Api.configState.configured;
  var panelKids = [];
  if (disabled) panelKids.push(el("div", { class: "banner banner-warn" }, el("p", null, "后端未配置，暂不能提交。请管理员完成 community/config.js 配置后刷新。")));

  var email = makeField({ id: "reg-email", label: "邮箱", type: "email", required: true, autocomplete: "email", placeholder: "you@example.com", disabled: disabled });
  var pass = makeField({ id: "reg-pass", label: "密码", type: "password", required: true, minlength: 8, autocomplete: "new-password", placeholder: "至少 8 位", hint: "至少 8 位。第一版无邮件验证，请牢记密码。", disabled: disabled });
  var apply = buildApplyFields("reg", accountState.draftApply, disabled);
  var errSlot = el("div", null);
  var submit = el("button", { class: "btn btn-primary", type: "submit", disabled: disabled }, "注册并提交申请");

  var form = el("form", { class: "form", novalidate: true }, [
    email.root, pass.root,
    el("h2", null, "申请资料"),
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
        accountState.draftApply = null;
        setProfileStatusHint(ap.data && ap.data.status ? ap.data.status : "pending");
        toast("申请已提交，等待管理员审批");
        navigate("/status");
      } else {
        // 账号已创建且有会话，但申请失败：保留资料，转为登录态申请重试
        accountState.draftApply = av.values;
        accountState.registerError = ap.error;
        submit.disabled = false; submit.textContent = "注册并提交申请";
        if (!maybeHandleAuthError(ap.error)) navigate("/register");
      }
    } else {
      // 需要登录后才能提交申请（如项目仍开启邮件确认）：不伪造成功
      accountState.draftApply = Object.assign({ email: e }, av.values);
      accountState.loginEmail = e;
      setLoginNotice("账号已创建，但需要登录后才能提交申请。请先登录，登录后将继续提交你的申请。");
      toast("账号已创建，请先登录");
      navigate("/login");
    }
  });

  panelKids.push(card(form));
  appendChildren(viewEl, [pageShell("COMMUNITY / 注册", "注册并申请", "先用邮箱与密码注册账号，再提交申请。真实姓名、学号必填，仅管理员可见。", panelKids)]);
  focusHeading();
}

export async function renderRegisterLoggedIn() {
  var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在读取你的申请状态…"]);
  appendChildren(viewEl, [pageShell("COMMUNITY / 申请", "提交申请", null, loadSlot)]);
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

  var prefill = accountState.draftApply || {};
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
  var panelKids = [];
  /* 注册成功但申请失败的提示只展示一次：渲染即消费，避免离开再回来重复出现陈旧错误
     （S96：原 main 的 onRouteReset 死钩子若接在 onRoute 里逐轮清，会让这条错误永远不显示）。 */
  if (accountState.registerError) {
    panelKids.push(errorBox(accountState.registerError));
    accountState.registerError = null;
  }
  if (!Api.configState.configured) panelKids.push(el("div", { class: "banner banner-warn" }, el("p", null, "后端未配置，暂不能提交。")));
  var form = buildApplyForm({
    prefix: "regli", prefill: prefill, disabled: !Api.configState.configured,
    submitLabel: "提交申请",
    onSuccess: function () { accountState.draftApply = null; toast("申请已提交，等待管理员审批"); navigate("/status"); }
  });
  panelKids.push(card(form));
  appendChildren(viewEl, [pageShell("COMMUNITY / 申请", title, null, panelKids)]);
  focusHeading();
}

// 共享：登录态申请表单（仅 account-apply）
export function buildApplyForm(o) {
  var apply = buildApplyFields(o.prefix, o.prefill, o.disabled);
  var errSlot = el("div", null);
  var submit = el("button", { class: "btn btn-primary", type: "submit", disabled: o.disabled }, o.submitLabel || "提交申请");
  var form = el("form", { class: "form", novalidate: true }, [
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
export async function renderStatus() {
  var container = el("div", { class: "container" });
  var h1 = heading("h1", "入社申请");
  h1.id = "status-title";
  container.appendChild(el("header", { class: "me-head" }, [
    h1,
    el("p", { class: "me-sub", id: "status-sub" }, "提交入社申请，等待管理员审批。")
  ]));
  var body = el("div", { class: "status-body", id: "status-body" });
  container.appendChild(body);
  viewEl.appendChild(container);
  focusHeading();

  if (!state.session) {
    body.appendChild(el("div", { class: "me-gate page-card" }, [
      svgIcon("lock", 30),
      el("h2", null, "登录后查看入社申请"),
      el("p", { class: "lead" }, "登录后可提交或更新入社申请。"),
      el("div", { class: "btn-row" }, el("button", {
        class: "btn btn-primary btn-sm", type: "button",
        onclick: function () { setPendingRoute("/status"); navigate("/login"); }
      }, "去登录"))
    ]));
    return;
  }

  /* 两卡直接进 grid 容器（不挂 .loading flex，避免窄宽收缩） */
  var layout = el("div", { class: "status-layout", id: "status-layout" });
  var side = el("aside", { class: "status-side page-card", id: "status-side" });
  var main = el("section", { class: "status-main page-card", id: "status-main" });
  layout.appendChild(side);
  body.appendChild(layout);

  var pendingNote = el("p", { class: "status-loading", id: "status-loading" });
  pendingNote.appendChild(el("span", { class: "spinner", "aria-hidden": "true" }));
  pendingNote.appendChild(document.createTextNode(" 正在读取状态…"));
  side.appendChild(pendingNote);

  var profilePromise = Api.getMyProfile();
  var privatePromise = Api.getMyPrivate();
  var pr = await profilePromise;
  if (state.route !== "/status") return;
  clear(side);
  if (!pr.ok) {
    if (maybeHandleAuthError(pr.error)) return;
    side.appendChild(errorBox(pr.error, function () { onRoute(); }));
    return;
  }
  var profile = pr.data;
  setProfile(profile);
  setProfileStatusHint(profile ? profile.status : null);

  if (!profile) {
    layout.classList.add("is-single");
    side.appendChild(el("p", { class: "badge badge-unknown" }, "未提交"));
    side.appendChild(el("p", { class: "status-nick" }, "还没有提交入社申请。"));
    main.className = "status-main page-card";
    main.appendChild(el("p", { class: "lead" }, "注册账号后提交入社申请，等待管理员审批。"));
    main.appendChild(el("div", { class: "btn-row" }, el("a", { class: "btn btn-primary", href: "#/register" }, "去提交申请")));
    layout.appendChild(main);
    renderNav();
    return;
  }

  var status = profile.status;
  if (status === "approved") {
    /* 已获批：入社申请页没有独立内容，统一回本人主页（不留历史项） */
    try { history.replaceState(null, "", "#/u/" + encodeURIComponent(state.user.id)); } catch (_) { /* ignore */ }
    onRoute();
    return;
  }

  /* 左：状态栏卡 */
  side.appendChild(el("div", { class: "status-badge-row" }, [badge(status)]));
  side.appendChild(el("p", { class: "status-nick", id: "status-nick" }, profile.nickname || "（未填写昵称）"));
  var kv = el("dl", { class: "kv", id: "status-meta" });
  kv.appendChild(el("dt", null, "申请时间"));
  kv.appendChild(el("dd", null, fmtDate(profile.created_at)));
  side.appendChild(kv);
  var leadText = "";
  if (status === "pending") leadText = "申请已提交，等待管理员审批。审批期间不会开放创作功能，也不承诺时长。";
  else if (status === "rejected") leadText = "申请未通过。你可以修改资料后重新提交，或联系管理员了解原因。";
  else if (status === "disabled") leadText = "账号已停用，请联系管理员。停用期间无法读写社区内容。";
  else if (status === "deleting") leadText = "账号正在删除，不可恢复。删除完成前无法使用社区功能。";
  else leadText = "当前账号状态：" + status + "。";
  side.appendChild(el("p", { class: "lead", id: "status-lead" }, leadText));

  var canApply = status === "pending" || status === "rejected";
  if (!canApply) {
    layout.classList.add("is-single");
    main.remove();
    renderNav();
    return;
  }

  layout.appendChild(main);
  main.appendChild(el("h2", { id: "status-form-title" }, status === "pending" ? "更新申请" : "重新提交申请"));

  var pv = privatePromise ? await privatePromise : await Api.getMyPrivate();
  if (state.route !== "/status") return;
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
  main.appendChild(buildApplyForm({
    prefix: "status", prefill: prefill, disabled: !Api.configState.configured,
    submitLabel: status === "pending" ? "更新申请" : "重新提交",
    onSuccess: function () { setProfileStatusHint("pending"); toast("已提交，等待管理员审批"); onRoute(); }
  }));
  renderNav();

  function appendPrivateLoadFailure(err) {
    clear(main);
    main.appendChild(el("p", { class: "lead" }, "无法读取已保存的申请资料。为避免用空白覆盖旧备注/联系方式，本次不能提交。"));
    var retry = el("button", {
      class: "btn btn-ghost", type: "button",
      onclick: function () { onRoute(); }
    }, "重试读取");
    main.appendChild(el("div", { class: "btn-row" }, retry));
    main.appendChild(errorBox(err));
    try { retry.focus(); } catch (_) { /* ignore */ }
  }
}
