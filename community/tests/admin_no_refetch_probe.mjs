// 真实浏览器 DOM 探针：用 API stub 验证审批成功路径不再整表 refetch。
// 不连接 Supabase、不需要管理员凭据；api.js 会被 CDP 阻断，app.js 使用注入的 stub。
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
  setTimeout(() => { if (pending.has(n)) { pending.delete(n); rej(new Error("timeout " + method)); } }, 20000);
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
await send("Page.enable");
await send("Runtime.enable");
await send("Fetch.enable", { patterns: [{ urlPattern: "*community/assets/api.js*" }] });

const stub = `(() => {
  const now = new Date().toISOString();
  const admin = { id: "u-admin", app_metadata: { role: "admin" } };
  const pendingRow = { user_id: "u-pending", nickname: "测试待审", status: "pending", created_at: now };
  const detail = Object.assign({}, pendingRow, { real_name: "测试甲", student_id: "TEST0001", apply_note: "测试备注", contact: "测试联系" });
  window.__adminReadCalls = 0;
  window.__adminReviewCalls = 0;
  window.__adminReadLog = [];
  window.CommunityApi = {
    configState: { configured: true, reason: "" },
    getSession: async () => ({ user: admin }),
    onAuthChange: () => {},
    getMyProfile: async () => ({ ok: true, data: { id: "u-admin", status: "approved", nickname: "测试管理员" } }),
    getMyPrivate: async () => ({ ok: true, data: null }),
    adminRead: async (action) => {
      window.__adminReadCalls++;
      window.__adminReadLog.push(action);
      if (action === "pending_applications") return { ok: true, data: [pendingRow] };
      if (action === "application_detail") return { ok: true, data: detail };
      return { ok: true, data: [] };
    },
    adminReview: async () => {
      window.__adminReviewCalls++;
      return { ok: true, data: { status: "approved" } };
    },
    signOut: async () => {},
    makeError: (code, requestId, extra) => Object.assign({ code, message: "", requestId: requestId || "" }, extra || {}),
    friendly: () => ""
  };
})();`;
await send("Page.addScriptToEvaluateOnNewDocument", { source: stub });
await send("Page.navigate", { url: LOCAL + "?p0=1#/admin" });
await sleep(1400);

async function evalValue(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("eval");
  return r.result.value;
}

const initial = await evalValue(`(() => ({ calls: window.__adminReadCalls, rows: document.querySelectorAll('.app-row').length, text: (document.querySelector('#view')||{}).textContent || '' }))()`);
await evalValue(`(() => { const b = document.querySelector('.app-row button'); if (b) b.click(); return !!b; })()`);
await sleep(500);
const afterDetail = await evalValue(`(() => ({ calls: window.__adminReadCalls, reviewCalls: window.__adminReviewCalls, detail: !(document.querySelector('#view')||{}).textContent.includes('正在加载申请详情') }))()`);
await evalValue(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '批准'); if (b) b.click(); return !!b; })()`);
await sleep(300);
await evalValue(`(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '确认批准'); if (b) b.click(); return !!b; })()`);
await sleep(700);

const result = await evalValue(`(() => ({
  initialReadCalls: ${JSON.stringify(initial.calls)},
  initialRows: ${JSON.stringify(initial.rows)},
  afterDetailReadCalls: ${JSON.stringify(afterDetail.calls)},
  reviewCalls: window.__adminReviewCalls,
  finalReadCalls: window.__adminReadCalls,
  finalRows: document.querySelectorAll('.app-row').length,
  emptyText: (document.querySelector('.empty')||{}).textContent || '',
  countText: (document.querySelector('.admin-count')||{}).textContent || '',
  dialogOpen: (document.getElementById('dlg')||{}).open || false,
  detailHidden: (document.getElementById('view')||{}).textContent.includes('申请详情') === false,
  activeText: document.activeElement ? document.activeElement.textContent.trim().slice(0, 30) : ''
}))()`);

const ok = result.initialRows === 1 &&
  result.afterDetailReadCalls === result.initialReadCalls + 1 &&
  result.reviewCalls === 1 &&
  result.finalReadCalls === result.afterDetailReadCalls &&
  result.finalRows === 0 &&
  result.emptyText.includes("当前没有待审批") &&
  result.countText.includes("已加载 0 条") &&
  result.dialogOpen === false;
console.log(JSON.stringify({ ok, detail: result }, null, 2));
try { ws.close(); } catch (_) {}
process.exit(ok ? 0 : 1);