// 电创导航 · 成员社区 真实浏览器探针（CDP，无 npm）
// 对本地静态服务器（http://127.0.0.1:8123）上的社区页面做断言；不连接任何真实云。
// 用法： node community/tests/browser_probe.mjs
//   默认经 ./edge_harness.mjs 启动/清理本轮专用 Edge（唯一 profile + 随机空闲调试端口，S60 纪律）；
//   复用已有浏览器：DC_DEBUG_URL=http://127.0.0.1:<port> node community/tests/browser_probe.mjs
//   本地静态服务地址可用 DC_LOCAL_ORIGIN 覆盖（默认 http://127.0.0.1:8123）。
// 截图保存到系统临时目录（不入库）。
import { writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import os from "node:os";
import path from "node:path";

import { startEdge } from "./edge_harness.mjs";

let DEBUG = process.env.DC_DEBUG_URL || "";
let HARNESS = null;
const LOCAL_ORIGIN = process.env.DC_LOCAL_ORIGIN || "http://127.0.0.1:8123";
const LOCAL = LOCAL_ORIGIN + "/community/index.html";
const FILE = pathToFileURL(path.resolve(process.argv[2] || "community/index.html")).href;
const SHOTS = path.join(os.tmpdir(), "dc-community-shots");
mkdirSync(SHOTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let mid = 0;
const pending = new Map();
const consoleErrors = [];
const exceptions = [];

function connect(wsUrl) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(wsUrl);
    ws.onopen = () => res(ws);
    ws.onerror = (e) => rej(new Error("ws error " + (e.message || "")));
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const { res, rej } = pending.get(m.id);
        pending.delete(m.id);
        m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result);
      } else if (m.method === "Runtime.exceptionThrown") {
        exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || "exception");
      } else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") {
        consoleErrors.push((m.params.args || []).map((a) => a.value || a.description || "").join(" "));
      } else if (m.method === "Log.entryAdded" && m.params.entry.level === "error") {
        consoleErrors.push(m.params.entry.text + " @ " + (m.params.entry.url || ""));
      }
    };
  });
}
function send(ws, method, params = {}) {
  return new Promise((res, rej) => {
    const id = ++mid;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error("timeout " + method)); } }, 15000);
  });
}
async function evaluate(ws, expression) {
  const r = await send(ws, "Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("eval exception: " + JSON.stringify(r.exceptionDetails));
  return r.result.value;
}
async function shot(ws, name) {
  const r = await send(ws, "Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  const p = path.join(SHOTS, name);
  writeFileSync(p, Buffer.from(r.data, "base64"));
  return p;
}

const MEASURE = `(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 60; i++) { const a = document.getElementById('app'); if (a && !a.hidden) break; await sleep(50); }
  const de = document.documentElement, b = document.body;
  const banner = document.getElementById('config-banner');
  const gate = document.getElementById('env-gate');
  const app = document.getElementById('app');
  const h1 = document.querySelector('#view h1');
  return {
    href: location.href,
    gateHidden: gate ? gate.hidden : null,
    appHidden: app ? app.hidden : null,
    bannerHidden: banner ? banner.hidden : null,
    bannerText: banner ? banner.textContent.replace(/\\s+/g,' ').trim().slice(0, 50) : '',
    title: document.title,
    h1: h1 ? h1.textContent : '',
    navCount: document.querySelectorAll('#nav a, #nav button').length,
    innerWidth: window.innerWidth,
    docScrollWidth: de.scrollWidth,
    bodyScrollWidth: b.scrollWidth,
    overflow: de.scrollWidth > window.innerWidth + 1 || b.scrollWidth > window.innerWidth + 1
  };
})()`;

async function main() {
  let pre = null;
  try { pre = await fetch(LOCAL); } catch (_) { /* 落到下面判空 */ }
  if (!pre || !pre.ok) throw new Error("LOCAL_SERVER_DOWN: 无法打开 " + LOCAL + "（先起 python -m http.server 8123）");
  if (!DEBUG) {
    HARNESS = await startEdge();
    DEBUG = HARNESS.debugUrl;
  }
  const targets = await (await fetch(DEBUG + "/json/list")).json();
  const pages = targets.filter((t) => t.type === "page");
  let page = pages.find((t) => t.url === "about:blank")
    || pages.find((t) => t.url.indexOf(LOCAL_ORIGIN) === 0)
    || pages.find((t) => t.url.indexOf("edge://") !== 0);
  if (!page) throw new Error("no page target");
  const ws = await connect(page.webSocketDebuggerUrl);
  await send(ws, "Page.enable");
  await send(ws, "Runtime.enable");
  await send(ws, "Log.enable");
  await send(ws, "Network.enable");
  await send(ws, "Network.setCacheDisabled", { cacheDisabled: true });
  /* 清掉上一轮 stub/登录遗留的 localStorage，保证本次是真实匿名视角 */
  try { await send(ws, "Storage.clearDataForOrigin", { origin: LOCAL_ORIGIN, storageTypes: "local_storage,session_storage" }); } catch (_) {}
  const out = {};
  try {

  // 1) localhost 1440 已配置界面
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send(ws, "Page.navigate", { url: LOCAL });
  await sleep(1800);
  consoleErrors.length = 0;
  exceptions.length = 0;
  out.local1440 = await evaluate(ws, MEASURE);
  out.shot1440 = await shot(ws, "local-1440.png");

  // 2) 360 布局
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });
  await sleep(600);
  out.local360 = await evaluate(ws, MEASURE);
  out.shot360 = await shot(ws, "local-360.png");
  await send(ws, "Emulation.clearDeviceMetricsOverride");

  // 3) 注册页：16px 输入 + 键盘焦点
  await send(ws, "Page.navigate", { url: LOCAL + "#/register" });
  await sleep(1500);
  out.registerDiag = await evaluate(ws, `(() => {
    const v = document.getElementById('view');
    return { hash: location.hash, viewText: v ? v.textContent.replace(/\\s+/g,' ').trim().slice(0,120) : '', hasEmail: !!document.querySelector('#reg-email') };
  })()`);
  out.register = await evaluate(ws, `(() => {
    const inp = document.querySelector('#reg-email');
    const cs = inp ? getComputedStyle(inp) : null;
    const submit = document.querySelector('form button[type=submit]');
    return {
      hasEmail: !!inp,
      emailFontSize: cs ? cs.fontSize : null,
      emailAutocomplete: inp ? inp.getAttribute('autocomplete') : null,
      submitDisabled: submit ? submit.disabled : null,
      fieldCount: document.querySelectorAll('#view .field').length,
      requiredRealName: !!document.querySelector('#reg-realname[required]'),
      requiredStudentId: !!document.querySelector('#reg-studentid[required]')
    };
  })()`);
  out.shotRegister = await shot(ws, "local-register-1440.png");

  // 注册表单 360 布局
  await send(ws, "Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });
  await sleep(500);
  out.register360 = await evaluate(ws, MEASURE);
  out.shotRegister360 = await shot(ws, "local-register-360.png");
  await send(ws, "Emulation.clearDeviceMetricsOverride");
  await sleep(300);

  // 键盘：登录页输入框未禁用，验证 Tab 焦点在字段间移动
  await send(ws, "Page.navigate", { url: LOCAL + "#/login" });
  await sleep(1000);
  const focusSeq = [];
  const hasLogin = await evaluate(ws, `!!document.querySelector('#login-email')`);
  if (hasLogin) {
    await evaluate(ws, `document.querySelector('#login-email').focus()`);
    focusSeq.push(await evaluate(ws, `(() => { const a=document.activeElement; return a.id||a.tagName; })()`));
    for (let i = 0; i < 2; i++) {
      await send(ws, "Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
      await send(ws, "Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
      await sleep(120);
      focusSeq.push(await evaluate(ws, `(() => { const a=document.activeElement; return a.id||a.tagName; })()`));
    }
  }
  out.loginFocusSeq = focusSeq;
  out.loginSubmitDisabled = await evaluate(ws, `(() => { const b=document.querySelector('form button[type=submit]'); return b?b.disabled:null; })()`);

  // 4) 入口页截图（1440）
  await send(ws, "Page.navigate", { url: LOCAL + "#/" });
  await sleep(900);
  out.shotEntry = await shot(ws, "local-entry-1440.png");

  // 4b) 匿名 #/status 与 #/admin guard（不应发起管理请求）
  await send(ws, "Page.navigate", { url: LOCAL + "#/status" });
  await sleep(900);
  out.statusAnon = await evaluate(ws, `(() => { const v=document.getElementById('view'); return { h1:(v.querySelector('h1')||{}).textContent||'', text:v.textContent.replace(/\\s+/g,' ').trim().slice(0,50) }; })()`);
  await send(ws, "Page.navigate", { url: LOCAL + "#/admin" });
  await sleep(900);
  out.adminAnon = await evaluate(ws, `(() => { const v=document.getElementById('view'); return { h1:(v.querySelector('h1')||{}).textContent||'', text:v.textContent.replace(/\\s+/g,' ').trim().slice(0,60) }; })()`);

  // 5) file:// 闸门
  await send(ws, "Page.navigate", { url: FILE });
  await sleep(1500);
  out.fileGate = await evaluate(ws, `(() => {
    const gate=document.getElementById('env-gate'), app=document.getElementById('app');
    const de=document.documentElement;
    return {
      href: location.href,
      gateHidden: gate?gate.hidden:null,
      appHidden: app?app.hidden:null,
      gateTitle: (document.getElementById('env-gate-title')||{}).textContent||'',
      gateVisibleText: gate ? gate.textContent.replace(/\\s+/g,' ').trim().slice(0,40) : '',
      innerWidth: window.innerWidth,
      overflow: de.scrollWidth > window.innerWidth + 1
    };
  })()`);
  out.shotFile = await shot(ws, "file-gate-1440.png");

  } catch (e) {
    out.probeError = e.message;
  }
  out.consoleErrors = consoleErrors;
  out.exceptions = exceptions;
  console.log(JSON.stringify(out, null, 2));
  try { ws.close(); } catch (_) {}
  if (HARNESS) { try { await HARNESS.stop(); } catch (_) { /* ignore */ } }
  if (out.probeError) process.exit(1);
}
main().catch(async (e) => {
  console.error("PROBE_ERROR", e.message);
  if (HARNESS) { try { await HARNESS.stop(); } catch (_) { /* ignore */ } }
  process.exit(1);
});
