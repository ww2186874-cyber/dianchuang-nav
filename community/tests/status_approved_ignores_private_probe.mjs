// 电创导航 · 成员社区 真实浏览器探针（CDP，无 npm，不连接真实云）：已获批状态页不再渲染申请表单。
//
// 断言口径（S61 入社申请页 + 本轮同步）：status=approved 时 #/status 只做一次跳转——
//   * 仍会并行发起 profile 与 private 两次读取（privateCalls === 1，不因已获批而少发）；
//   * private 读取结果被**忽略**：不渲染申请表单、不出现「无法读取已保存」之类错误；
//   * history.replaceState 落到本人主页 #/u/<self> 并由 onRoute 渲染本人主页（含 owner 操作）；
//   * 旧「账号已获批」文案已退场，不得再出现。
// 原始断言（approved 页展示文案 + 表单）随 S61/S82/S91 三次改版已失效，本轮按现契约重写。
//
// 用法：node community/tests/status_approved_ignores_private_probe.mjs
//   默认经 ./edge_harness.mjs 启动/清理本轮专用 Edge；复用已有浏览器：
//   DC_DEBUG_URL=http://127.0.0.1:<port> node community/tests/status_approved_ignores_private_probe.mjs
//   本地静态服务地址可用 DC_LOCAL_ORIGIN 覆盖（默认 http://127.0.0.1:8123）。
//
// stub 面 = v99 真实调用面：account.js:383-384 getMyProfile/getMyPrivate、profile.js:61
// getPublicProfile、:91-99 listMyPostsPage×3 + myPostCounts、:262 getMyQuota，
// 以及 core.js boot 的 configState/getSession/onAuthChange/getMyProfile。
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
  const uid = "u-approved";
  const profile = { id: uid, nickname: "测试已获批", avatar_attachment_id: null, bio: "电源 / PCB", direction: "电源", homepage_url: null, status: "approved", created_at: now };
  window.__privateCalls = 0;
  window.__myPostsCalls = 0;
  window.__missingApi = [];
  const page = (rows) => ({ rows: rows, has_more: false, cursor: null });
  const api = {
    configState: { configured: true, reason: "" },
    getSession: async () => ({ user: { id: uid, email: "approved@example.com", app_metadata: {} } }),
    onAuthChange: () => {},
    getMyProfile: async () => ({ ok: true, data: profile }),
    /* 已获批时 private 仍会被并行读取：返回错误，验证结果被忽略、不落到界面 */
    getMyPrivate: async () => { window.__privateCalls++; return { ok: false, error: { code: "UPSTREAM_ERROR", message: "", requestId: "" } }; },
    getPublicProfile: async (id) => ({ ok: true, data: id === uid ? profile : null }),
    listMyPostsPage: async () => { window.__myPostsCalls++; return { ok: true, data: page([]) }; },
    myPostCounts: async () => ({ ok: true, data: [] }),
    publishedTypeCounts: async () => ({ ok: true, data: {} }),
    getMyQuota: async () => ({ ok: true, data: { used: 2048, limit: 10485760 } }),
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
  await send("Page.navigate", { url: LOCAL + "?approved=1#/status" });

  /* 跳转与本人主页渲染（private 错误不得阻断） */
  await waitFor(`location.hash === "#/u/u-approved" && !!document.getElementById("view-profile")`, "approved → 本人主页");
  await waitFor(`!!document.getElementById("owner-edit")`, "本人主页 owner 操作");
  await sleep(200);

  const detail = await evaluate(`(() => {
    const view = document.getElementById("view") || {};
    const text = (view.textContent || "").replace(/\\s+/g, " ");
    return {
      privateCalls: window.__privateCalls,
      myPostsCalls: window.__myPostsCalls,
      hash: location.hash,
      title: (document.getElementById("profile-title") || {}).textContent || "",
      hasStatusForm: !!document.querySelector("#status-realname"),
      hasApplyForm: !!document.querySelector("#view form"),
      hasErrorBox: !!document.querySelector("#view .error-box"),
      hasQuota: !!document.getElementById("owner-quota-n"),
      quotaText: (document.getElementById("owner-quota-n") || {}).textContent || "",
      legacyApprovedCopy: text.includes("账号已获批"),
      privateErrorCopy: text.includes("无法读取已保存"),
      privateErrorCopyShort: text.includes("无法读取已保存的申请资料"),
      viewText: text.slice(0, 120),
      missingApi: window.__missingApi.slice()
    };
  })()`);

  out.detail = detail;
  out.ok = detail.privateCalls === 1
    && detail.hash === "#/u/u-approved"
    && detail.title === "测试已获批"
    && detail.hasStatusForm === false
    && detail.hasApplyForm === false
    && detail.hasErrorBox === false
    && detail.legacyApprovedCopy === false
    && detail.privateErrorCopy === false
    && detail.hasQuota === true
    && detail.missingApi.length === 0;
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