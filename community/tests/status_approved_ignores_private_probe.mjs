// 真实浏览器 DOM 探针：approved 状态页可并行读本人 private，但必须忽略结果、不渲染/不报错。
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
  window.__privateCalls = 0;
  window.CommunityApi = {
    configState: { configured: true, reason: "" },
    getSession: async () => ({ user: { id: "u-approved", app_metadata: {} } }),
    onAuthChange: () => {},
    getMyProfile: async () => ({ ok: true, data: { id: "u-approved", status: "approved", nickname: "测试已获批", created_at: new Date().toISOString() } }),
    getMyPrivate: async () => { window.__privateCalls++; return { ok: false, error: window.CommunityApi.makeError("UPSTREAM_ERROR", "") }; },
    signOut: async () => {},
    makeError: (code, requestId) => ({ code, message: "", requestId: requestId || "" }),
    friendly: () => ""
  };
})();`;
await send("Page.addScriptToEvaluateOnNewDocument", { source: stub });
await send("Page.navigate", { url: LOCAL + "?approved=1#/status" });
await sleep(1200);
const r = await send("Runtime.evaluate", { expression: `(() => ({ privateCalls: window.__privateCalls, formPresent: !!document.querySelector("#status-realname"), text: (document.getElementById("view")||{}).textContent || "" }))()`, returnByValue: true });
const out = r.result.value;
const ok = out.privateCalls === 1 && out.formPresent === false && out.text.includes("账号已获批") && !out.text.includes("无法读取已保存");
console.log(JSON.stringify({ ok, detail: out }, null, 2));
try { ws.close(); } catch (_) {}
process.exit(ok ? 0 : 1);