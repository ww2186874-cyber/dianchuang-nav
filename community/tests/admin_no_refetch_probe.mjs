// 电创导航 · 成员社区 真实浏览器探针（CDP，无 npm，不连接真实云）：管理台审批成功路径。
//
// 断言口径（S83 管理台重构，非 S76 旧口径）：批准成功 → toast + dialog 关闭 + **静默重取**
// 列表与看板（不整表重渲染、不闪骨架），列表与看板计数同步收敛到空态。
// 文件名沿用历史（S76 原名断言「审批成功不再发 admin-read」；S83 起改为静默重取，
// 断言随之改写，见 docs/contracts/maintenance-log.md S96 行）。
//
// 用法：node community/tests/admin_no_refetch_probe.mjs
//   默认经 ./edge_harness.mjs 启动/清理本轮专用 Edge（唯一 mkdtemp profile + 随机空闲调试端口）；
//   复用已有浏览器：DC_DEBUG_URL=http://127.0.0.1:<port> node community/tests/admin_no_refetch_probe.mjs
//   本地静态服务地址可用 DC_LOCAL_ORIGIN 覆盖（默认 http://127.0.0.1:8123）。
//
// stub 面 = v99 真实调用面：admin.js:458 adminDashboardCounts()、admin.js:518
// adminRead("account_history",{status,q,limit,offset})、admin.js:636 adminRead("application_detail")、
// admin.js:680 adminReview()、core.js boot 的 configState/getSession/onAuthChange/getMyProfile。
// 未被 stub 覆盖的 Api 成员会记进 window.__missingApi 并让本探针失败（防 Api 调用面再次漂移）。
import { startEdge } from "./edge_harness.mjs";

let DEBUG = process.env.DC_DEBUG_URL || "";
let HARNESS = null;
const LOCAL_ORIGIN = process.env.DC_LOCAL_ORIGIN || "http://127.0.0.1:8123";
const LOCAL = LOCAL_ORIGIN + "/community/index.html";
const API_PATTERN = "*community/assets/api.js*";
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
        /* 阻断真实 api.js：api 由注入的 window.CommunityApi stub 提供 */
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
/* 等待路径：轮询表达式直到真值或超时（替代固定 sleep） */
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
  const pendingRow = { user_id: "u-pending", nickname: "测试待审", status: "pending", created_at: now, apply_note: "测试备注" };
  const detail = Object.assign({}, pendingRow, { real_name: "测试甲", student_id: "TEST0001", contact: "测试联系" });
  window.__adminReadCalls = 0;
  window.__countsCalls = 0;
  window.__reviewCalls = 0;
  window.__reviewLog = [];
  window.__readLog = [];
  window.__missingApi = [];
  window.__pending = true;
  const api = {
    configState: { configured: true, reason: "" },
    getSession: async () => session,
    onAuthChange: () => {},
    getMyProfile: async () => ({ ok: true, data: { id: "u-admin", nickname: "测试管理员", status: "approved", created_at: now } }),
    getMyPrivate: async () => ({ ok: true, data: null }),
    adminDashboardCounts: async () => {
      window.__countsCalls++;
      return { ok: true, data: { pending: window.__pending ? 1 : 0, hidden: 0, featured: 0, total: 1 } };
    },
    adminRead: async (action, opts) => {
      window.__adminReadCalls++;
      window.__readLog.push({ action: action, opts: opts || null });
      if (action === "account_history") return { ok: true, data: { rows: window.__pending ? [pendingRow] : [], has_more: false } };
      if (action === "application_detail") return { ok: true, data: detail };
      return { ok: true, data: { rows: [], has_more: false } };
    },
    adminReview: async (userId, decision) => {
      window.__reviewCalls++;
      window.__reviewLog.push({ userId: userId, decision: decision });
      window.__pending = false;
      return { ok: true, data: { status: "approved" } };
    },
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
  /* 前置：本地静态服务（探针不负责起服务；8123 由 §F 的持久化计划任务维持） */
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
  await send("Fetch.enable", { patterns: [{ urlPattern: API_PATTERN }] });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: STUB });
  await send("Page.navigate", { url: LOCAL + "?probe=approve#/admin" });

  await waitFor(`document.querySelectorAll(".admin-account-row").length === 1`, "初始列表 1 行");

  const initial = await evaluate(`(() => ({
    readCalls: window.__adminReadCalls,
    countsCalls: window.__countsCalls,
    rows: document.querySelectorAll(".admin-account-row").length,
    viewLabel: (document.querySelector(".admin-account-row .admin-view-btn") || {}).textContent || "",
    statPending: (document.querySelector('.admin-stat[data-key="pending"] .admin-stat-n') || {}).textContent || "",
    statTotal: (document.querySelector('.admin-stat[data-key="total"] .admin-stat-n') || {}).textContent || "",
    tabAccountN: (document.querySelector('#admin-tab-accounts .tab-n') || {}).textContent || "",
    emptyPresent: !!document.querySelector(".admin-empty"),
    refreshBtn: (() => { const b = document.querySelector(".admin-refresh"); return b ? { label: b.getAttribute("aria-label"), title: b.getAttribute("title") } : null; })(),
    missingApi: window.__missingApi.slice()
  }))()`);

  /* 打开详情 dialog：详情走 application_detail，且缓存后重复打开不再重取（下一个探针覆盖） */
  await evaluate(`(() => { const b = document.querySelector(".admin-account-row .admin-view-btn"); if (b) b.click(); return !!b; })()`);
  await waitFor(`(() => { const d = document.getElementById("dlg"); return !!d && d.open && (document.getElementById("dlg-title") || {}).textContent === "申请详情" && !(document.querySelector(".admin-detail") || {}).textContent.includes("正在读取申请详情") && window.__adminReadCalls >= 2; })()`, "详情 dialog");
  const afterDetail = await evaluate(`(() => ({
    readCalls: window.__adminReadCalls,
    reviewCalls: window.__reviewCalls,
    detailLoaded: !(document.querySelector(".admin-detail") || {}).textContent.includes("正在读取申请详情"),
    hasApproveBtn: !!document.querySelector("#dlg .btn-approve")
  }))()`);

  /* 批准：审批成功后只做静默重取（列表节点不被骨架替换） */
  await evaluate(`(() => {
    window.__skeletonSeen = 0;
    const list = document.querySelector(".admin-list");
    window.__mo = new MutationObserver(() => { if (document.querySelector(".admin-list .admin-skeleton")) window.__skeletonSeen++; });
    window.__mo.observe(list, { childList: true, subtree: true });
    const b = document.querySelector("#dlg .btn-approve");
    if (b) b.click();
    return !!b;
  })()`);
  await waitFor(`window.__reviewCalls === 1 && window.__adminReadCalls === 3 && !document.getElementById("dlg").open`, "审批完成 + 静默重取");
  await sleep(200);

  const final = await evaluate(`(() => {
    if (window.__mo) window.__mo.disconnect();
    return {
      readCalls: window.__adminReadCalls,
      countsCalls: window.__countsCalls,
      reviewCalls: window.__reviewCalls,
      reviewLog: window.__reviewLog,
      rows: document.querySelectorAll(".admin-account-row").length,
      emptyText: (document.querySelector(".admin-empty") || {}).textContent || "",
      statPending: (document.querySelector('.admin-stat[data-key="pending"] .admin-stat-n') || {}).textContent || "",
      tabAccountN: (document.querySelector('#admin-tab-accounts .tab-n') || {}).textContent || "",
      dialogOpen: !!(document.getElementById("dlg") || {}).open,
      skeletonSeen: window.__skeletonSeen,
      errorBox: !!document.querySelector(".admin-list .error-box"),
      readLog: window.__readLog.map((x) => x.action),
      missingApi: window.__missingApi.slice()
    };
  })()`);

  out.initial = initial;
  out.afterDetail = afterDetail;
  out.final = final;
  out.ok = initial.rows === 1
    && initial.viewLabel === "查看"
    && initial.statPending === "1" && initial.statTotal === "1" && initial.tabAccountN === "1"
    && initial.emptyPresent === false
    && !!initial.refreshBtn && initial.refreshBtn.label === "刷新" && initial.refreshBtn.title === "刷新"
    && afterDetail.readCalls === 2 && afterDetail.reviewCalls === 0
    && afterDetail.detailLoaded === true && afterDetail.hasApproveBtn === true
    && final.reviewCalls === 1 && final.reviewLog.length === 1
    && final.reviewLog[0].userId === "u-pending" && final.reviewLog[0].decision === "approve"
    && final.readCalls === 3 && final.readLog.join(",") === "account_history,application_detail,account_history"
    && final.countsCalls === 2
    && final.rows === 0 && final.emptyText.includes("当前没有待审批的申请")
    && final.statPending === "0" && final.tabAccountN === "0"
    && final.dialogOpen === false && final.skeletonSeen === 0 && final.errorBox === false
    && initial.missingApi.length === 0 && final.missingApi.length === 0;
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