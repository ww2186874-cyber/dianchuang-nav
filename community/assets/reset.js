/* 电创导航 · 重置密码页（独立页，不入 16 模块 DAG）
 * 安全纪律：
 *   - recovery token 只从 URL hash/query 读取一次，读完立即 history.replaceState 去掉；不落 localStorage、不写日志、不进 DOM 属性。
 *   - Supabase 客户端用 persistSession:false + autoRefreshToken:false，token 只存在于本页内存；页面关闭即失效。
 *   - 全部 DOM 写入用 textContent；无 inline script，CSP script-src 'self'。
 */
(function () {
  "use strict";

  var cfg = window.COMMUNITY_CONFIG || {};
  var statusEl = document.getElementById("reset-status");
  var form = document.getElementById("reset-form");
  var pass = document.getElementById("reset-password");
  var errEl = document.getElementById("reset-error");
  var submit = document.getElementById("reset-submit");
  var doneEl = document.getElementById("reset-done");
  var invalidEl = document.getElementById("reset-invalid");

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
  }
  function showInvalid() {
    if (form) form.hidden = true;
    if (doneEl) doneEl.hidden = true;
    if (invalidEl) invalidEl.hidden = false;
    setStatus("");
  }
  function showError(text) {
    if (!errEl) return;
    errEl.textContent = text;
    errEl.hidden = false;
  }
  function clearError() {
    if (!errEl) return;
    errEl.textContent = "";
    errEl.hidden = true;
  }
  function stripTokens() {
    try { history.replaceState(null, "", location.pathname); } catch (_) { /* ignore */ }
  }
  function readParam(name, hashParams, queryParams) {
    var v = hashParams.get(name);
    if (!v) v = queryParams.get(name);
    return v ? String(v) : "";
  }

  var hashParams = new URLSearchParams(String(location.hash || "").replace(/^#/, ""));
  var queryParams = new URLSearchParams(String(location.search || ""));
  var access = readParam("access_token", hashParams, queryParams);
  var refresh = readParam("refresh_token", hashParams, queryParams);
  var urlError = readParam("error_description", hashParams, queryParams) || readParam("error", hashParams, queryParams) || "";

  /* token 只在内存变量里保留；地址栏先清干净 */
  stripTokens();

  if (urlError || !access || !refresh) { showInvalid(); return; }
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase || !window.supabase.createClient) {
    showInvalid();
    return;
  }

  var client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      flowType: "implicit"
    }
  });

  client.auth.setSession({ access_token: access, refresh_token: refresh }).then(function (res) {
    if (res && res.error) { showInvalid(); return; }
    setStatus("请设置新密码。");
    if (form) form.hidden = false;
    if (pass) pass.focus();
  }).catch(function () {
    showInvalid();
  });

  function submitPassword() {
    var value = pass ? pass.value : "";
    clearError();
    if (value.length < 8) { showError("密码至少 8 位。"); if (pass) pass.focus(); return; }
    if (value.length > 72) { showError("密码不能超过 72 位。"); if (pass) pass.focus(); return; }
    submit.disabled = true;
    submit.textContent = "更新中…";
    client.auth.updateUser({ password: value }).then(function (res) {
      if (res && res.error) {
        submit.disabled = false;
        submit.textContent = "更新密码";
        if (res.error.status === 401 || res.error.status === 403) {
          showInvalid();
        } else {
          showError("密码更新失败，请重试。");
        }
        return;
      }
      if (form) form.hidden = true;
      if (invalidEl) invalidEl.hidden = true;
      if (doneEl) doneEl.hidden = false;
      setStatus("");
    }).catch(function () {
      submit.disabled = false;
      submit.textContent = "更新密码";
      showError("密码更新失败，请重试。");
    });
  }

  if (form) {
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      submitPassword();
    });
  }
})();