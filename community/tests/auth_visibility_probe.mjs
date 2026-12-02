// 电创导航 · 成员社区 真实浏览器探针（CDP，无 npm，不连接真实云）：同用户鉴权事件不清页。
//
// 断言口径（S83 管理台重构后）：模拟 Alt+Tab / 令牌刷新触发的 SIGNED_IN、TOKEN_REFRESHED、
// INITIAL_SESSION、USER_UPDATED 与 focus / visibilitychange —— 同用户一律**不重渲染**：
// 已打开的详情 dialog、列表、焦点、hash 全部保持；只有真正的 SIGNED_OUT 才重置并跳登录页。
//
// 用法：node community/tests/auth_visibility_probe.mjs
//   默认经 ./edge_harness.mjs 启动/清理本轮专用 Edge；复用已有浏览器：
//   DC_DEBUG_URL=http://127.0.0.1:<port> node community/tests/auth_visibility_probe.mjs
//   本地静态服务地址可用 DC_LOCAL_ORIGIN 覆盖（默认 http://127.0.0.1:8123）。
//
// stub 面 = v99 真实调用面（core.js boot + admin.js 管理台）；未覆盖的 Api 成员进 window.__missingApi。
import { startEdge } from "./edge_harness.mjs";

let DEBUG = process.env.DC_DEBUG_URL || "";
let HARNESS = null;
const LOCAL_ORIGIN = process.env.DC_LOCAL_ORIGIN || "http://127.0.0.1:8123";
const LOCAL = LOCAL_ORIGIN + "/community/index.html";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const out = { ok: false };
let ws = null;

function connect(wsUrl) {
  return new Promise((res, rej) => {
    const sock = new WebSocket(wsUrl);
    sock.onopen = () => res(sock);
    sock.onerror = () => rej(new Error("ws-error"));
    sock.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id); pending.delete(m.id);
        m.error ? p.rej(new Error("cdp:" + JSON.stringify(m.error))) : p.res(m.result);
      } else if (m.method === "Fetch.requestPaused") {
        send("Fetch.failRequest", { requestId: m.params.requestId, errorReason: "Aborted" }).catch(() => {});
      }
    };
  });
}
let mid = 0;
const pending = new Map();
function send(method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++mid; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error("timeout " + method)); } }, 20000);
  });
}
async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("eval:" + JSON.stringify(r.exceptionDetails.text || ""));
  return r.result.value;
}
async function waitFor(expression, label, timeoutMs) {
  const deadline = Date.now() + (timeoutMs || 10000);
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return true;
    await sleep(100);
  }
  throw new Error("waitFor-timeout: " + label);
}

const STUB = `(() => {
  const now = new Date().toISOString();
  const session = { user: { id: "u-admin", email: "admin@example.com", app_metadata: { role: "admin" } } };
  const pendingRow = { user_id: "u-pending", nickname: "测试待审", status: "pending", created_at: now, apply_note: "测试" };
  const detail = Object.assign({}, pendingRow, { real_name: "测试甲", student_id: "TEST0001", contact: "测试联系" });
  window.__adminReadCalls = 0;
  window.__countsCalls = 0;
  window.__authCb = null;
  window.__missingApi = [];
  const api = {
    configState: { configured: true, reason: "" },
    getSession: async () => session,
    onAuthChange: (cb) => { window.__authCb = cb; },
    getMyProfile: async () => ({ ok: true, data: { id: "u-admin", nickname: "测试管理员", status: "approved", created_at: now } }),
    getMyPrivate: async () => ({ ok: true, data: null }),
    adminDashboardCounts: async () => {
      window.__countsCalls++;
      return { ok: true, data: { pending: 1, hidden: 0, featured: 0, total: 1 } };
    },
    adminRead: async (action) => {
      window.__adminReadCalls++;
      if (action === "account_history") return { ok: true, data: { rows: [pendingRow], has_more: false } };
      if (action === "application_detail") return { ok: true, data: detail };
      return { ok: true, data: { rows: [], has_more: false } };
    },
    adminReview: async () => ({ ok: true, data: { status: "approved" } }),
    signOut: async () => {},
    makeError: (code, requestId, extra) => Object.assign({ code, message: "", requestId: requestId || "" }, extra || {}),
    friendly: () => ""
  };
  window.CommunityApi = new Proxy(api, {
    get(target, key) {
      if (key in target) return target[key];
      if (typeof key !== "string") return undefined;
      window.__missingApi.push(key);
      return async () => ({ ok: true, data: null });
    }
  });
})();`;

async function main() {
  let pre = null;
  try { pre = await fetch(LOCAL); } catch (_) { /* 落到下面判空 */ }
  if (!pre || !pre.ok) {
    out.error = "LOCAL_SERVER_DOWN: 无法打开 " + LOCAL + "（先起 python -m http.server 8123）";
    console.log(JSON.stringify(out, null, 2));
    process.exit(1);
  }
  if (!DEBUG) {
    HARNESS = await startEdge();
    DEBUG = HARNESS.debugUrl;
  }
  const targets = await (await fetch(DEBUG + "/json/list")).json();
  const pages = targets.filter((t) => t.type === "page");
  const page = pages.find((t) => t.url === "about:blank")
    || pages.find((t) => t.url.indexOf(LOCAL_ORIGIN) === 0)
    || pages.find((t) => t.url.indexOf("edge://") !== 0);
  if (!page) { out.error = "NO_PAGE_TARGET"; console.log(JSON.stringify(out, null, 2)); process.exit(1); }
  ws = await connect(page.webSocketDebuggerUrl);
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Fetch.enable", { patterns: [{ urlPattern: "*community/assets/api.js*" }] });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: STUB });
  await send("Page.navigate", { url: LOCAL + "?auth=1#/admin" });
  await waitFor(`document.querySelectorAll(".admin-account-row").length === 1 && typeof window.__authCb === "function"`, "管理台首屏 + onAuthChange 注册");

  const before = await evaluate(`(async () => {
    const rowBtn = document.querySelector(".admin-account-row .admin-view-btn");
    rowBtn.click();
    for (let i = 0; i < 60; i++) {
      if (document.getElementById("dlg").open && !(document.querySelector(".admin-detail") || {}).textContent.includes("正在读取申请详情")) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    const approve = document.querySelector("#dlg .btn-approve");
    if (approve) approve.focus();
    /* 打标记：同用户事件后若整页重渲染，该节点会被替换、标记消失 */
    document.querySelector(".admin-page").__tag = "keep";
    return {
      readCalls: window.__adminReadCalls,
      countsCalls: window.__countsCalls,
      rows: document.querySelectorAll(".admin-account-row").length,
      detailTitle: (document.getElementById("dlg-title") || {}).textContent || "",
      detailLoaded: !(document.querySelector(".admin-detail") || {}).textContent.includes("正在读取申请详情"),
      dialogOpen: !!(document.getElementById("dlg") || {}).open,
      active: document.activeElement ? (document.activeElement.className || document.activeElement.tagName) : "",
      hash: location.hash
    };
  })()`);

  const after = await evaluate(`(async () => {
    const same = { user: { id: "u-admin", email: "admin@example.com", app_metadata: { role: "admin" } } };
    ["SIGNED_IN", "TOKEN_REFRESHED", "INITIAL_SESSION", "USER_UPDATED"].forEach(function (ev) {
      if (window.__authCb) window.__authCb(ev, same);
    });
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((r) => setTimeout(r, 400));
    const pageNode = document.querySelector(".admin-page");
    return {
      readCalls: window.__adminReadCalls,
      countsCalls: window.__countsCalls,
      rows: document.querySelectorAll(".admin-account-row").length,
      detailTitle: (document.getElementById("dlg-title") || {}).textContent || "",
      detailLoaded: !(document.querySelector(".admin-detail") || {}).textContent.includes("正在读取申请详情"),
      dialogOpen: !!(document.getElementById("dlg") || {}).open,
      active: document.activeElement ? (document.activeElement.className || document.activeElement.tagName) : "",
      hash: location.hash,
      pageTag: pageNode ? pageNode.__tag : null,
      bootLoading: (document.getElementById("view") || {}).textContent.includes("正在校验管理员状态")
    };
  })()`);

  const signedOut = await evaluate(`(async () => {
    window.__authCb("SIGNED_OUT", null);
    await new Promise((r) => setTimeout(r, 600));
    return {
      hash: location.hash,
      loginForm: !!document.querySelector("#login-email"),
      rows: document.querySelectorAll(".admin-account-row").length,
      dialogOpen: !!(document.getElementById("dlg") || {}).open,
      notice: (document.getElementById("view") || {}).textContent.includes("登录已过期"),
      missingApi: window.__missingApi.slice()
    };
  })()`);

  out.before = before;
  out.after = after;
  out.signedOut = signedOut;
  out.ok = before.readCalls === 2 && before.rows === 1 && before.detailTitle === "申请详情"
    && before.detailLoaded === true && before.dialogOpen === true && /btn-approve/.test(before.active)
    && after.readCalls === before.readCalls && after.countsCalls === before.countsCalls
    && after.rows === before.rows && after.detailLoaded === true && after.dialogOpen === before.dialogOpen
    && after.active === before.active && after.hash === before.hash
    && after.pageTag === "keep" && after.bootLoading === false
    && signedOut.hash === "#/login" && signedOut.loginForm === true
    && signedOut.rows === 0 && signedOut.dialogOpen === false && signedOut.notice === true
    && signedOut.missingApi.length === 0;
  console.log(JSON.stringify(out, null, 2));
}

try {
  await main();
} catch (e) {
  out.error = String((e && e.message) || e);
  console.log(JSON.stringify(out, null, 2));
} finally {
  try { if (ws) ws.close(); } catch (_) { /* ignore */ }
  if (HARNESS) { try { await HARNESS.stop(); } catch (_) { /* ignore */ } }
}
process.exit(out.ok ? 0 : 1);