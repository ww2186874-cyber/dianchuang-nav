// 电创导航 · 成员社区 真实浏览器探针（CDP，无 npm，不连接真实云）：管理台取数时序与缓存。
//
// 断言口径（S83 管理台重构，非 S76 旧口径）：
//   ① 启动顺序：先 getMyProfile 校验管理员（S83 起「先鉴权再取数」），鉴权通过后
//      列表与看板计数同一拍并行发起；
//   ② 详情缓存：同一账号重复「查看」只发一次 application_detail；
//   ③ 手动刷新（44px 图标按钮 aria-label/title="刷新"）：失败时列表落错误块 + 重试，
//      按钮解锁，看板计数不受影响；
//   ④ 非 admin 不发任何管理请求；profile 失败在正文错误块、列表失败仍在工具栏下显示错误块。
// 文件名沿用历史（原「初始 profile+list 并行」断言已被 S83 的「先鉴权后取数」取代）。
//
// 用法：node community/tests/admin_parallel_cache_probe.mjs
//   默认经 ./edge_harness.mjs 启动/清理本轮专用 Edge；复用已有浏览器：
//   DC_DEBUG_URL=http://127.0.0.1:<port> node community/tests/admin_parallel_cache_probe.mjs
//   本地静态服务地址可用 DC_LOCAL_ORIGIN 覆盖（默认 http://127.0.0.1:8123）。
//
// stub 面 = v99 真实调用面（admin.js:427 getMyProfile / :458 adminDashboardCounts /
// :518 adminRead account_history / :636 application_detail）；未覆盖的 Api 成员进
// window.__missingApi 并让探针失败。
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

/* 每次 Page.navigate 都是新文档 → stub 与计数器重新注入/归零，可用 ?flag=1 切换故障态 */
const STUB = `(() => {
  const now = new Date().toISOString();
  const q = new URL(location.href).searchParams;
  const isAdmin = !q.has("nonadmin");
  const session = { user: { id: isAdmin ? "u-admin" : "u-member", email: "x@example.com", app_metadata: isAdmin ? { role: "admin" } : {} } };
  const row = { user_id: "u-pending", nickname: "测试待审", status: "pending", created_at: now, apply_note: "测试" };
  const detail = Object.assign({}, row, { real_name: "测试甲", student_id: "TEST0001", contact: "测试联系" });
  window.__adminReadCalls = 0;
  window.__countsCalls = 0;
  window.__detailCalls = 0;
  window.__profileCalls = 0;
  window.__missingApi = [];
  window.__t = {};
  window.__refreshFail = false;
  const api = {
    configState: { configured: true, reason: "" },
    getSession: async () => session,
    onAuthChange: () => {},
    getMyProfile: async () => {
      window.__profileCalls++;
      window.__t.profileStart = performance.now();
      await new Promise((r) => setTimeout(r, 120));
      window.__t.profileResolved = performance.now();
      if (q.has("profilefail")) return { ok: false, error: { code: "UPSTREAM_ERROR", message: "", requestId: "" } };
      return { ok: true, data: { id: "u-admin", nickname: "测试管理员", status: "approved", created_at: now } };
    },
    getMyPrivate: async () => ({ ok: true, data: null }),
    adminDashboardCounts: async () => {
      window.__countsCalls++;
      window.__t.countsStart = performance.now();
      return { ok: true, data: { pending: 1, hidden: 0, featured: 0, total: 1 } };
    },
    adminRead: async (action) => {
      if (action === "account_history") {
        window.__adminReadCalls++;
        window.__t.listStart = window.__t.listStart || performance.now();
        await new Promise((r) => setTimeout(r, 100));
        if (q.has("listfail")) return { ok: false, error: { code: "UPSTREAM_ERROR", message: "", requestId: "" } };
        if (window.__refreshFail && window.__adminReadCalls >= 2) return { ok: false, error: { code: "UPSTREAM_ERROR", message: "", requestId: "" } };
        return { ok: true, data: { rows: [row], has_more: false } };
      }
      if (action === "application_detail") {
        window.__detailCalls++;
        await new Promise((r) => setTimeout(r, 100));
        return { ok: true, data: detail };
      }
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

  /* ① 启动时序：鉴权先行，列表与看板同拍并行 */
  await send("Page.navigate", { url: LOCAL + "?bootstrap=1#/admin" });
  await waitFor(`document.querySelectorAll(".admin-account-row").length === 1 && window.__countsCalls >= 1`, "首屏列表 + 看板");
  const initial = await evaluate(`(() => ({
    t: window.__t, rows: document.querySelectorAll(".admin-account-row").length,
    readCalls: window.__adminReadCalls, countsCalls: window.__countsCalls, profileCalls: window.__profileCalls,
    readLog: [], missingApi: window.__missingApi.slice()
  }))()`);

  /* ② 详情缓存：首次打开取一次，重复打开走缓存 */
  await evaluate(`document.querySelector(".admin-account-row .admin-view-btn").click()`);
  await waitFor(`(() => { const d = document.getElementById("dlg"); return !!d && d.open && !(document.querySelector(".admin-detail") || {}).textContent.includes("正在读取申请详情"); })()`, "详情首次加载");
  const one = await evaluate(`(() => ({ detailCalls: window.__detailCalls, detailTitle: (document.getElementById("dlg-title") || {}).textContent || "", hasApprove: !!document.querySelector("#dlg .btn-approve") }))()`);
  await evaluate(`(() => { const d = document.getElementById("dlg"); if (d && d.open) d.close(); return true; })()`);
  await sleep(120);
  await evaluate(`document.querySelector(".admin-account-row .admin-view-btn").click()`);
  await waitFor(`(() => { const d = document.getElementById("dlg"); return !!d && d.open && !(document.querySelector(".admin-detail") || {}).textContent.includes("正在读取申请详情"); })()`, "详情缓存命中");
  const two = await evaluate(`(() => ({ detailCalls: window.__detailCalls }))()`);
  await evaluate(`(() => { const d = document.getElementById("dlg"); if (d && d.open) d.close(); return true; })()`);
  await sleep(120);

  /* ③ 刷新失败：列表落错误块 + 重试，按钮解锁；看板计数不受列表失败影响 */
  await evaluate(`window.__refreshFail = true`);
  await evaluate(`document.querySelector(".admin-refresh").click()`);
  await waitFor(`!!document.querySelector(".admin-list .error-box")`, "刷新失败错误块");
  const failed = await evaluate(`(() => ({
    rows: document.querySelectorAll(".admin-account-row").length,
    errorBox: !!document.querySelector(".admin-list .error-box"),
    retry: [...document.querySelectorAll(".admin-list .error-box button")].map((b) => b.textContent.trim()),
    refreshBusy: document.querySelector(".admin-refresh").getAttribute("class"),
    refreshDisabled: document.querySelector(".admin-refresh").disabled,
    statPending: (document.querySelector('.admin-stat[data-key="pending"] .admin-stat-n') || {}).textContent || "",
    countsCalls: window.__countsCalls, readCalls: window.__adminReadCalls
  }))()`);

  /* 重试：列表回到 1 行，缓存的详情仍命中 */
  await evaluate(`window.__refreshFail = false`);
  await evaluate(`document.querySelector(".admin-list .error-box button").click()`);
  await waitFor(`document.querySelectorAll(".admin-account-row").length === 1 && !document.querySelector(".admin-list .error-box")`, "重试后列表恢复");
  const recovered = await evaluate(`(() => ({ rows: document.querySelectorAll(".admin-account-row").length, readCalls: window.__adminReadCalls }))()`);
  await evaluate(`document.querySelector(".admin-account-row .admin-view-btn").click()`);
  await waitFor(`(() => { const d = document.getElementById("dlg"); return !!d && d.open && !(document.querySelector(".admin-detail") || {}).textContent.includes("正在读取申请详情"); })()`, "刷新后详情");
  const afterRefreshDetail = await evaluate(`(() => ({ detailCalls: window.__detailCalls }))()`);
  await evaluate(`(() => { const d = document.getElementById("dlg"); if (d && d.open) d.close(); return true; })()`);

  /* ④ 故障与非管理员视角：每次整页导航 → 计数器归零 */
  await send("Page.navigate", { url: LOCAL + "?profilefail=1#/admin" });
  await waitFor(`!!document.querySelector(".admin-list") || !!document.querySelector("#admin-body .error-box")`, "profile 失败态");
  await sleep(200);
  const profileFail = await evaluate(`(() => ({
    rows: document.querySelectorAll(".admin-account-row").length,
    toolbar: !!document.querySelector(".admin-toolbar"),
    readCalls: window.__adminReadCalls, profileCalls: window.__profileCalls,
    errorBox: !!document.querySelector("#admin-body .error-box"),
    guardText: (document.querySelector(".admin-gate") || {}).textContent || ""
  }))()`);

  await send("Page.navigate", { url: LOCAL + "?listfail=1#/admin" });
  await waitFor(`!!document.querySelector(".admin-toolbar") && !!document.querySelector(".admin-list .error-box")`, "列表失败态");
  const listFail = await evaluate(`(() => ({
    rows: document.querySelectorAll(".admin-account-row").length,
    toolbar: !!document.querySelector(".admin-toolbar"),
    errorBox: !!document.querySelector(".admin-list .error-box"),
    statPending: (document.querySelector('.admin-stat[data-key="pending"] .admin-stat-n') || {}).textContent || "",
    readCalls: window.__adminReadCalls, countsCalls: window.__countsCalls
  }))()`);

  await send("Page.navigate", { url: LOCAL + "?nonadmin=1#/admin" });
  await waitFor(`!!document.querySelector(".admin-gate")`, "非管理员 guard");
  await sleep(200);
  const nonadmin = await evaluate(`(() => ({
    readCalls: window.__adminReadCalls, countsCalls: window.__countsCalls, profileCalls: window.__profileCalls,
    rows: document.querySelectorAll(".admin-account-row").length,
    guardText: (document.querySelector(".admin-gate") || {}).textContent || "",
    toolbar: !!document.querySelector(".admin-toolbar"),
    missingApi: window.__missingApi.slice()
  }))()`);

  out.initial = initial;
  out.one = one;
  out.two = two;
  out.failed = failed;
  out.recovered = recovered;
  out.afterRefreshDetail = afterRefreshDetail;
  out.profileFail = profileFail;
  out.listFail = listFail;
  out.nonadmin = nonadmin;

  const t = initial.t || {};
  const authFirst = typeof t.profileResolved === "number" && typeof t.listStart === "number"
    && t.listStart >= t.profileResolved - 5;
  const listCountsSameTick = typeof t.listStart === "number" && typeof t.countsStart === "number"
    && Math.abs(t.listStart - t.countsStart) < 50;

  out.timing = { authFirst: authFirst, listCountsSameTick: listCountsSameTick, deltaMs: Math.round(Math.abs((t.listStart || 0) - (t.countsStart || 0)) * 10) / 10 };

  out.ok = authFirst && listCountsSameTick
    /* profileCalls：boot 的导航头像取一次（main:boot）+ 管理台鉴权取一次（admin:renderAdmin）；
       非管理员只看得到 boot 那次。 */
    && initial.rows === 1 && initial.profileCalls === 2 && initial.readCalls === 1 && initial.countsCalls === 1
    && initial.missingApi.length === 0
    && one.detailCalls === 1 && one.detailTitle === "申请详情" && one.hasApprove === true
    && two.detailCalls === 1
    && failed.rows === 0 && failed.errorBox === true && failed.retry.length === 1 && failed.retry[0] === "重试"
    && failed.refreshDisabled === false && !/is-busy/.test(failed.refreshBusy || "")
    && failed.statPending === "1"
    && recovered.rows === 1 && recovered.readCalls >= 2
    && afterRefreshDetail.detailCalls === 1
    && profileFail.rows === 0 && profileFail.toolbar === false && profileFail.errorBox === true
    && profileFail.readCalls === 0 && profileFail.profileCalls === 2 && profileFail.guardText === ""
    && listFail.rows === 0 && listFail.toolbar === true && listFail.errorBox === true
    && listFail.statPending === "1" && listFail.readCalls === 1 && listFail.countsCalls === 1
    && nonadmin.readCalls === 0 && nonadmin.countsCalls === 0 && nonadmin.profileCalls === 1
    && nonadmin.rows === 0 && nonadmin.toolbar === false
    && nonadmin.guardText.includes("不是管理员") && nonadmin.missingApi.length === 0;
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