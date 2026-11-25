// 真实浏览器 DOM 探针：status 页 profile/private 并行、private 失败安全。
// 使用 API stub 阻断 api.js；不连接 Supabase、不需要凭据。
// 前置：headless Edge 开 --remote-debugging-port=9222；运行本脚本。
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
await send("Page.addScriptToEvaluateOnNewDocument", { source: stub });
await send("Page.navigate", { url: LOCAL + "#/register" });
await sleep(1000);
const result = await send("Runtime.evaluate", {
  expression: `(async () => {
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
  })()`,
  returnByValue: true,
  awaitPromise: true,
});
if (result.exceptionDetails) { console.log(JSON.stringify({ error: "eval" })); process.exit(1); }
const out = result.result.value;
const ok = out.parallel && out.prefilled.real_name && out.prefilled.student_id && out.failure.formPresent === false && out.failure.hasError && out.failure.hasRetry && out.restored.formPresent;
console.log(JSON.stringify({ ok, detail: out }, null, 2));
try { ws.close(); } catch (_) {}
process.exit(ok ? 0 : 1);