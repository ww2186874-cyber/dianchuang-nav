// 真实浏览器 DOM 探针：模拟 Alt+Tab 后的 SIGNED_IN/TOKEN_REFRESHED/visibility/focus，
// 断言管理页列表/详情/dialog/焦点不被重置；真正 SIGNED_OUT 才跳登录。
// API 用 stub，不需要管理员凭据；前置 Edge --remote-debugging-port=9222。
const DEBUG = "http://127.0.0.1:9222";
const LOCAL = "http://127.0.0.1:8123/community/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const targets = await (await fetch(DEBUG + "/json/list")).json();
const page = targets.find((t) => t.type === "page");
if (!page) { console.log(JSON.stringify({ error: "no-page" })); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => {
  const n = ++id; pending.set(n, { res, rej });
  ws.send(JSON.stringify({ id: n, method, params }));
  setTimeout(() => { if (pending.has(n)) { pending.delete(n); rej(new Error("timeout")); } }, 20000);
});
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id); pending.delete(m.id);
    m.error ? p.rej(new Error("cdp")) : p.res(m.result);
  } else if (m.method === "Fetch.requestPaused") {
    send("Fetch.failRequest", { requestId: m.params.requestId, errorReason: "Aborted" }).catch(() => {});
  }
};
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
await send("Page.enable"); await send("Runtime.enable");
await send("Fetch.enable", { patterns: [{ urlPattern: "*community/assets/api.js*" }] });
const stub = `(() => {
  const now = new Date().toISOString();
  const session = { user: { id: "u-admin", app_metadata: { role: "admin" } } };
  const pendingRow = { user_id: "u-pending", nickname: "测试待审", status: "pending", created_at: now };
  const detail = Object.assign({}, pendingRow, { real_name: "测试甲", student_id: "TEST0001", apply_note: "测试", contact: "测试" });
  window.__adminReadCalls = 0;
  window.__authCb = null;
  window.CommunityApi = {
    configState: { configured: true, reason: "" },
    getSession: async () => session,
    onAuthChange: (cb) => { window.__authCb = cb; },
    getMyProfile: async () => ({ ok: true, data: { id: "u-admin", status: "approved", nickname: "测试管理员" } }),
    getMyPrivate: async () => ({ ok: true, data: null }),
    adminRead: async (action) => {
      window.__adminReadCalls++;
      if (action === "pending_applications") return { ok: true, data: [pendingRow] };
      if (action === "application_detail") return { ok: true, data: detail };
      return { ok: true, data: [] };
    },
    adminReview: async () => ({ ok: true, data: { status: "approved" } }),
    signOut: async () => {},
    makeError: (code, requestId) => ({ code, message: "", requestId: requestId || "" }),
    friendly: () => ""
  };
})();`;
await send("Page.addScriptToEvaluateOnNewDocument", { source: stub });
await send("Page.navigate", { url: LOCAL + "?auth=1#/admin" });
await sleep(1400);

const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("eval");
  return r.result.value;
};

const before = await evaluate(`(async () => {
  document.querySelector(".app-row button").click();
  await new Promise(r => setTimeout(r, 500));
  [...document.querySelectorAll("button")].find(b => b.textContent.trim() === "批准").click();
  await new Promise(r => setTimeout(r, 250));
  return {
    readCalls: window.__adminReadCalls,
    rows: document.querySelectorAll(".app-row").length,
    detail: (document.getElementById("view")?.textContent || "").includes("申请详情"),
    dialogOpen: !!document.getElementById("dlg")?.open,
    active: document.activeElement ? document.activeElement.textContent.trim().slice(0, 30) : "",
    hash: location.hash
  };
})()`);

const after = await evaluate(`(async () => {
  const same = { user: { id: "u-admin", app_metadata: { role: "admin" } } };
  if (window.__authCb) window.__authCb("SIGNED_IN", same);
  if (window.__authCb) window.__authCb("TOKEN_REFRESHED", same);
  if (window.__authCb) window.__authCb("INITIAL_SESSION", same);
  if (window.__authCb) window.__authCb("USER_UPDATED", same);
  window.dispatchEvent(new Event("focus"));
  document.dispatchEvent(new Event("visibilitychange"));
  await new Promise(r => setTimeout(r, 300));
  return {
    readCalls: window.__adminReadCalls,
    rows: document.querySelectorAll(".app-row").length,
    detail: (document.getElementById("view")?.textContent || "").includes("申请详情"),
    dialogOpen: !!document.getElementById("dlg")?.open,
    active: document.activeElement ? document.activeElement.textContent.trim().slice(0, 30) : "",
    hash: location.hash,
    bootLoading: (document.getElementById("view")?.textContent || "").includes("正在校验管理员状态")
  };
})()`);

const signedOut = await evaluate(`(async () => {
  window.__authCb("SIGNED_OUT", null);
  await new Promise(r => setTimeout(r, 500));
  return {
    hash: location.hash,
    loginForm: !!document.querySelector("#login-email"),
    rows: document.querySelectorAll(".app-row").length,
    dialogOpen: !!document.getElementById("dlg")?.open
  };
})()`);

const ok = before.readCalls === 2 && before.rows === 1 && before.detail && before.dialogOpen &&
  after.readCalls === before.readCalls && after.rows === before.rows && after.detail &&
  after.dialogOpen === before.dialogOpen && after.active === before.active &&
  after.hash === before.hash && after.bootLoading === false &&
  signedOut.hash === "#/login" && signedOut.loginForm && signedOut.rows === 0 && signedOut.dialogOpen === false;
console.log(JSON.stringify({ ok, before, after, signedOut }, null, 2));
try { ws.close(); } catch (_) {}
process.exit(ok ? 0 : 1);