// 真实浏览器 DOM 探针：初始 profile+list 并行、详情缓存、手动刷新保留旧列表、非 admin 不发管理请求。
// API stub，不连接 Supabase、不需要管理员凭据；前置 Edge --remote-debugging-port=9222。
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
  const admin = { user: { id: "u-admin", app_metadata: { role: "admin" } } };
  const user = { user: { id: "u-user", app_metadata: {} } };
  const row = { user_id: "u-pending", nickname: "测试待审", status: "pending", created_at: now };
  const detail = Object.assign({}, row, { real_name: "测试甲", student_id: "TEST0001", apply_note: "测试", contact: "测试" });
  window.__adminReadCalls = 0;
  window.__profileCalls = 0;
  window.__detailCalls = 0;
  window.__starts = { profile: [], list: [] };
  window.__refreshFail = false;
  window.CommunityApi = {
    configState: { configured: true, reason: "" },
    getSession: async () => new URL(location.href).searchParams.has("nonadmin") ? user : admin,
    onAuthChange: () => {},
    getMyProfile: async () => { window.__profileCalls++; window.__starts.profile.push(performance.now()); await new Promise(r => setTimeout(r, 120)); if (new URL(location.href).searchParams.has("profilefail")) return { ok: false, error: window.CommunityApi.makeError("UPSTREAM_ERROR", "") }; return { ok: true, data: { id: "u-admin", status: "approved", nickname: "测试管理员" } }; },
    getMyPrivate: async () => ({ ok: true, data: null }),
    adminRead: async (action) => {
      window.__adminReadCalls++;
      if (action === "pending_applications") {
        window.__starts.list.push(performance.now());
        await new Promise(r => setTimeout(r, 100));
        if (new URL(location.href).searchParams.has("listfail")) return { ok: false, error: window.CommunityApi.makeError("UPSTREAM_ERROR", "") };\n        if (window.__refreshFail && window.__adminReadCalls >= 2) return { ok: false, error: window.CommunityApi.makeError("UPSTREAM_ERROR", "") };
        return { ok: true, data: [row] };
      }
      if (action === "application_detail") {
        window.__detailCalls++;
        await new Promise(r => setTimeout(r, 100));
        return { ok: true, data: detail };
      }
      return { ok: true, data: [] };
    },
    adminReview: async () => ({ ok: true, data: { status: "approved" } }),
    signOut: async () => {},
    makeError: (code, requestId, extra) => Object.assign({ code, message: "", requestId: requestId || "" }, extra || {}),
    friendly: () => ""
  };
})();`;
await send("Page.addScriptToEvaluateOnNewDocument", { source: stub });
await send("Page.navigate", { url: LOCAL + "?p3=1#/admin" });
await sleep(650);
const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("eval");
  return r.result.value;
};
const initial = await evaluate(`(() => ({ profile: window.__starts.profile[0], list: window.__starts.list[0], rows: document.querySelectorAll(".app-row").length, profileCalls: window.__profileCalls, readCalls: window.__adminReadCalls }))()`);
await evaluate(`document.querySelector(".app-row button").click()`);
await sleep(300);
const one = await evaluate(`(() => ({ detailCalls: window.__detailCalls, detail: (document.getElementById("view")?.textContent || "").includes("申请详情") }))()`);
await evaluate(`document.querySelector(".app-row button").click()`);
await sleep(250);
const two = await evaluate(`(() => ({ detailCalls: window.__detailCalls }))()`);
await evaluate(`window.__refreshFail = true`);
await evaluate(`[...document.querySelectorAll("button")].find(b => b.textContent.trim() === "刷新列表").click()`);
await sleep(350);
const failed = await evaluate(`(() => ({ rows: document.querySelectorAll(".app-row").length, status: (document.querySelector(".admin-refresh-status")?.textContent || "").trim(), button: [...document.querySelectorAll("button")].find(b => b.textContent.trim() === "刷新列表") ? "刷新列表" : "other", busy: document.querySelector(".admin-list")?.getAttribute("aria-busy") || null }))()`);
await evaluate(`document.querySelector(".app-row button").click()`);
await sleep(300);
const afterFailDetail = await evaluate(`(() => ({ detailCalls: window.__detailCalls }))()`);
await evaluate(`window.__refreshFail = false`);
await evaluate(`[...document.querySelectorAll("button")].find(b => b.textContent.trim() === "刷新列表").click()`);
await sleep(300);
const refreshed = await evaluate(`(() => ({ rows: document.querySelectorAll(".app-row").length, status: (document.querySelector(".admin-refresh-status")?.textContent || "").trim() }))()`);
await send("Page.navigate", { url: LOCAL + "?nonadmin=1#/admin" });
await sleep(800);
await send("Page.navigate", { url: LOCAL + "?profilefail=1#/admin" });
await sleep(700);
const profileFail = await evaluate(`(() => ({ rows: document.querySelectorAll(".app-row").length, toolbar: !!document.querySelector(".admin-toolbar"), text: (document.getElementById("view")?.textContent || "").slice(0, 120) }))()`);
await send("Page.navigate", { url: LOCAL + "?listfail=1#/admin" });
await sleep(700);
const listFail = await evaluate(`(() => ({ rows: document.querySelectorAll(".app-row").length, toolbar: !!document.querySelector(".admin-toolbar"), text: (document.getElementById("view")?.textContent || "").slice(0, 120) }))()`);
await send("Page.navigate", { url: LOCAL + "?nonadmin=1#/admin" });
await sleep(800);
const nonadmin = await evaluate(`(() => ({ readCalls: window.__adminReadCalls, profileCalls: window.__profileCalls, rows: document.querySelectorAll(".app-row").length, text: (document.getElementById("view")?.textContent || "").slice(0, 120) }))()`);

const parallel = Math.abs(initial.profile - initial.list) < 100;
const ok = parallel && initial.rows === 1 && initial.profileCalls === 1 &&
  one.detailCalls === 1 && one.detail && two.detailCalls === one.detailCalls &&
  failed.rows === 1 && failed.status.includes("保留当前列表") && failed.button === "刷新列表" && failed.busy === null &&
  afterFailDetail.detailCalls === 2 && refreshed.rows === 1 && profileFail.rows === 0 && profileFail.toolbar === false && listFail.rows === 0 && listFail.toolbar === true && nonadmin.readCalls === 0 && nonadmin.profileCalls === 0 && nonadmin.text.includes("不是管理员");
console.log(JSON.stringify({ ok, parallelStartDiffMs: Math.round(Math.abs(initial.profile - initial.list) * 10) / 10, initial, one, two, failed, afterFailDetail, refreshed, profileFail, listFail, nonadmin }, null, 2));
try { ws.close(); } catch (_) {}
process.exit(ok ? 0 : 1);