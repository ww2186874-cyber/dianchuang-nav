// 电创导航 · 成员社区 真实浏览器探针（CDP，无 npm，不连接真实云）：status 页 profile/private 并行、private 失败安全。
// 使用 API stub 阻断 api.js；不连接 Supabase、不需要凭据。
// 用法：node community/tests/status_optimization_probe.mjs
//   默认经 ./edge_harness.mjs 启动/清理本轮专用 Edge（唯一 profile + 随机空闲调试端口，S60 纪律）；
//   复用已有浏览器：DC_DEBUG_URL=http://127.0.0.1:<port> node community/tests/status_optimization_probe.mjs
//   本地静态服务地址可用 DC_LOCAL_ORIGIN 覆盖（默认 http://127.0.0.1:8123）。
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
  const starts = { profile: [], private: [] };
  let privateFail = false;
  const session = { user: { id: "u-new", app_metadata: {} } };
  const profile = { id: "u-new", status: "pending", nickname: "测试待审", created_at: new Date().toISOString() };
  const priv = { real_name: "测试甲", student_id: "TEST0001", apply_note: "测试备注", contact: "测试联系" };
  window.__starts = starts;
  window.CommunityApi = {
    configState: { configured: true, reason: "" },
    getSession: async () => null,
    onAuthChange: () => {},
    signUp: async () => ({ ok: true, data: { session } }),
    signIn: async () => ({ ok: true, data: { session } }),
    apply: async () => ({ ok: true, data: { status: "pending" } }),
    getMyProfile: async () => { starts.profile.push(performance.now()); return { ok: true, data: profile }; },
    getMyPrivate: async () => { starts.private.push(performance.now()); return privateFail ? { ok: false, error: CommunityApi.makeError("UPSTREAM_ERROR", "") } : { ok: true, data: priv }; },
    signOut: async () => {},
    makeError: (code, requestId, extra) => Object.assign({ code, message: "", requestId: requestId || "" }, extra || {}),
    friendly: () => "",
    __setPrivateFail: (v) => { privateFail = v; }
  };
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
  await send("Page.navigate", { url: LOCAL + "?statusopt=1#/register" });
  await waitFor(`!!document.querySelector("#reg-email")`, "注册表单");

  const detail = await evaluate(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const set = (sel, v) => { const e = document.querySelector(sel); if (!e) throw new Error("missing " + sel); e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); };
    set("#reg-email", "status.test@example.com");
    set("#reg-pass", "test-password-123");
    set("#reg-nickname", "测试待审");
    set("#reg-realname", "测试甲");
    set("#reg-studentid", "TEST0001");
    set("#reg-note", "测试备注");
    set("#reg-contact", "测试联系");
    document.querySelector("form button[type=submit]").click();
    for (let i = 0; i < 80; i++) { await sleep(100); if (location.hash === "#/status") break; }
    const starts = window.__starts;
    const pair = { profile: starts.profile[0], private: starts.private[0] };
    const prefilled = { real_name: !!document.querySelector("#status-realname")?.value, student_id: !!document.querySelector("#status-studentid")?.value };
    CommunityApi.__setPrivateFail(true);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    await sleep(500);
    const failure = { formPresent: !!document.querySelector("#status-realname"), hasError: (document.getElementById("view")?.textContent || "").includes("无法读取已保存的申请资料"), hasRetry: [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "重试读取") };
    CommunityApi.__setPrivateFail(false);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    await sleep(500);
    const restored = { formPresent: !!document.querySelector("#status-realname") };
    return { pair, parallel: starts.profile.length >= 1 && starts.private.length >= 1 && Math.abs(pair.profile - pair.private) < 100, counts: { profile: starts.profile.length, private: starts.private.length }, prefilled, failure, restored };
  })()`);

  out.detail = detail;
  out.ok = detail.parallel && detail.prefilled.real_name && detail.prefilled.student_id
    && detail.failure.formPresent === false && detail.failure.hasError && detail.failure.hasRetry
    && detail.restored.formPresent;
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