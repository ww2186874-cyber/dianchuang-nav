// 电创导航 · 成员社区 真实浏览器探针（CDP，无 npm，不连接真实云）：注册成功但申请失败的错误只展示一次。
//
// 场景：匿名注册 → 账号创建成功（拿到会话）→ 提交申请失败 → 转登录态申请页并展示错误。
// 断言：
//   ① 失败后停在 #/register 的登录态申请页，错误块可见且文案来自 Api.friendly，表单带 draftApply 预填；
//   ② 用户离开再回来（#/status → #/register）时**不再**重复展示同一条已消费的错误（不残留陈旧提示）；
//   ③ 整个过程中 account-apply 只提交过一次（不重复提交）。
// 用途：覆盖 main 注入的 onRouteReset 死钩子退场后的 registerError 生命周期（清理由 account 模块
// 在「错误渲染一次后」自行完成，而不是每次路由都清 —— 每次路由都清会让错误块永远不出现）。
//
// 用法：node community/tests/account_apply_error_once_probe.mjs
//   默认经 ./edge_harness.mjs 启动/清理本轮专用 Edge；复用已有浏览器：
//   DC_DEBUG_URL=http://127.0.0.1:<port> node community/tests/account_apply_error_once_probe.mjs
//   本地静态服务地址可用 DC_LOCAL_ORIGIN 覆盖（默认 http://127.0.0.1:8123）。
//
// stub 面 = v99 真实调用面（account.js 注册/申请路径 + status 页）；未覆盖的 Api 成员进 window.__missingApi。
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
  const uid = "u-new";
  const profile = { id: uid, nickname: "测试新人", avatar_attachment_id: null, bio: "", direction: "", homepage_url: null, status: "pending", created_at: now };
  const priv = { real_name: "测试甲", student_id: "TEST0001", apply_note: "测试备注", contact: "测试联系" };
  window.__applyCalls = 0;
  window.__signUpCalls = 0;
  window.__missingApi = [];
  const api = {
    configState: { configured: true, reason: "" },
    getSession: async () => null,
    onAuthChange: () => {},
    signUp: async () => { window.__signUpCalls++; return { ok: true, data: { session: { user: { id: uid, email: "new@example.com", app_metadata: {} } } } }; },
    signIn: async () => ({ ok: true, data: { session: { user: { id: uid, email: "new@example.com", app_metadata: {} } } } }),
    apply: async () => { window.__applyCalls++; return { ok: false, error: { code: "UPSTREAM_ERROR", message: "", requestId: "" } }; },
    getMyProfile: async () => ({ ok: true, data: profile }),
    getMyPrivate: async () => ({ ok: true, data: priv }),
    signOut: async () => {},
    makeError: (code, requestId, extra) => Object.assign({ code, message: "", requestId: requestId || "" }, extra || {}),
    friendly: () => "申请提交失败，请稍后重试。"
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

const SNAPSHOT = `(() => {
  const view = document.getElementById("view") || {};
  const box = view.querySelector(".error-box");
  return {
    hash: location.hash,
    errorBox: !!box,
    errorText: box ? box.textContent.replace(/\\s+/g, " ").trim() : "",
    applyForm: !!document.querySelector("#regli-realname"),
    realNameValue: (document.querySelector("#regli-realname") || {}).value || "",
    statusForm: !!document.querySelector("#status-realname"),
    applyCalls: window.__applyCalls,
    signUpCalls: window.__signUpCalls,
    missingApi: window.__missingApi.slice()
  };
})()`;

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
  await send("Page.navigate", { url: LOCAL + "?regerr=1#/register" });
  await waitFor(`!!document.querySelector("#reg-email")`, "注册表单");

  /* 提交注册：signUp 成功、apply 失败 → 转登录态申请页 + 错误块 */
  await evaluate(`(() => {
    const set = (sel, v) => { const e = document.querySelector(sel); if (!e) throw new Error("missing " + sel); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
    set("#reg-email", "new.test@example.com");
    set("#reg-pass", "test-password-123");
    set("#reg-nickname", "测试新人");
    set("#reg-realname", "测试甲");
    set("#reg-studentid", "TEST0001");
    set("#reg-note", "测试备注");
    set("#reg-contact", "测试联系");
    document.querySelector("form button[type=submit]").click();
    return true;
  })()`);
  await waitFor(`!!document.querySelector("#regli-realname") && window.__applyCalls === 1`, "失败后登录态申请页");
  await sleep(250);
  const first = await evaluate(SNAPSHOT);

  /* 离开再回来：已消费的错误不得重复出现在界面上 */
  await evaluate(`location.hash = "#/status"`);
  await waitFor(`!!document.querySelector("#status-realname")`, "状态页");
  const status = await evaluate(SNAPSHOT);
  await evaluate(`location.hash = "#/register"`);
  await waitFor(`!!document.querySelector("#regli-realname")`, "回到申请页");
  await sleep(250);
  const returned = await evaluate(SNAPSHOT);

  out.first = first;
  out.status = status;
  out.returned = returned;
  out.ok = first.hash === "#/register"
    && first.errorBox === true
    && first.errorText.includes("申请提交失败")
    && first.applyForm === true
    && first.realNameValue === "测试甲"
    && first.applyCalls === 1 && first.signUpCalls === 1
    && status.statusForm === true && status.errorBox === false
    && returned.hash === "#/register"
    && returned.errorBox === false
    && returned.applyForm === true
    && returned.applyCalls === 1
    && first.missingApi.length === 0 && returned.missingApi.length === 0;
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