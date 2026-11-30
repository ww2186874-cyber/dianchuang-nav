// 电创导航 · Edge 探针启动/清理器（落盘，唯一 profile + 唯一调试端口）
// 设计约束（见 docs/contracts/maintenance.md §F 进程清理条款）：
//   * 每轮 mkdtemp 独立 profile 目录，绝不共用固定 %TEMP%\dc-edge-profile；
//   * 调试端口取随机空闲端口，不假设 9222；
//   * 只清理「CommandLine 含本轮 profile 目录」的 PID，杀前重新枚举复核归属与存活；
//   * 禁止 /IM 批量按名杀、禁止对非本轮端口 Browser.close、禁止读取任何历史 .pid。
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const EDGE_CANDIDATES = [
  process.env.DC_EDGE_PATH,
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
].filter(Boolean);

export function findEdge() {
  for (const p of EDGE_CANDIDATES) {
    try { if (fs.existsSync(p)) return p; } catch (_) { /* ignore */ }
  }
  throw new Error("EDGE_NOT_FOUND: 请设置 DC_EDGE_PATH 指向 msedge.exe");
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function freePort() {
  return await new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

/* 只读枚举进程：返回 [{ pid, cmd }] */
export function listProcesses() {
  /* 用 "PID|CommandLine" 纯文本输出（不依赖 backtick-t，避免 PowerShell 单引号内不转义） */
  const script = "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine } | ForEach-Object { \"$($_.ProcessId)|$($_.CommandLine)\" }";
  const out = execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  return out.split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const bar = line.indexOf("|");
      if (bar <= 0) return null;
      return { pid: Number(line.slice(0, bar)), cmd: line.slice(bar + 1) };
    })
    .filter((x) => x && Number.isFinite(x.pid) && x.pid > 0);
}

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (_) { return false; }
}

/* 只终止「命令行包含本轮 profile」的进程；主进程按 PID 精确树杀（非 /IM） */
export async function stopEdge(rec) {
  const killed = [];
  if (!rec || !rec.profile) return { killed, note: "no-record" };
  const mine = listProcesses().filter((p) => p.cmd && p.cmd.includes(rec.profile));
  const main = mine.find((p) => p.pid === rec.pid);
  if (main && alive(main.pid)) {
    try { execFileSync("taskkill", ["/PID", String(main.pid), "/T", "/F"], { stdio: "ignore" }); killed.push(main.pid); } catch (_) { /* ignore */ }
  }
  /* 复核：重新枚举，仍存活且归属本轮的 PID 才逐个终止（防 PID 复用误杀）；最多等 3s 退净 */
  for (let round = 0; round < 10; round++) {
    const remain = listProcesses().filter((x) => x.cmd && x.cmd.includes(rec.profile) && alive(x.pid));
    if (!remain.length) break;
    for (const p of remain) {
      try { execFileSync("taskkill", ["/PID", String(p.pid), "/F"], { stdio: "ignore" }); killed.push(p.pid); } catch (_) { /* ignore */ }
    }
    await sleep(200);
  }
  try { fs.rmSync(rec.profile, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  return { killed, profile: rec.profile };
}

/**
 * 启动本轮专用 Edge。返回 { pid, port, profile, debugUrl, stop() }。
 * 失败/超时路径内部已清理；调用方仍应在 catch/finally 再调一次 stop（幂等）。
 */
export async function startEdge(opts = {}) {
  const edge = opts.edgePath || findEdge();
  const port = opts.port || await freePort();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "dc-edge-"));
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-dev-shm-usage",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "--window-size=1440,900",
    "about:blank"
  ];
  const child = spawn(edge, args, { detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
  const rec = { pid: child.pid, port, profile, debugUrl: `http://127.0.0.1:${port}`, startedAt: new Date().toISOString() };
  /* 本轮记录只写本轮 profile 目录内（不读任何历史 .pid） */
  try { fs.writeFileSync(path.join(profile, "harness-pid.json"), JSON.stringify(rec, null, 2)); } catch (_) { /* ignore */ }
  const deadline = Date.now() + (opts.timeoutMs || 25000);
  let ok = false;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(rec.debugUrl + "/json/version");
      if (r.ok) { ok = true; break; }
    } catch (_) { /* not ready */ }
    await sleep(250);
  }
  if (!ok) {
    stopEdge(rec);
    throw new Error("EDGE_CDP_TIMEOUT: 调试端口未就绪 " + rec.debugUrl);
  }
  return { ...rec, stop: () => stopEdge(rec) };
}

/* 清理仅由本 harness 产生的临时 profile 进程（命令行含 <tmp>/dc-edge- 前缀），
   供异常退出后兜底；仍按 PID 精确终止，不按进程名。 */
export async function cleanupHarnessProfiles() {
  const prefix = path.join(os.tmpdir(), "dc-edge-");
  const killed = [];
  for (let round = 0; round < 10; round++) {
    const remain = listProcesses().filter((x) => x.cmd && x.cmd.includes(prefix) && alive(x.pid));
    if (!remain.length) break;
    for (const p of remain) {
      try { execFileSync("taskkill", ["/PID", String(p.pid), "/F"], { stdio: "ignore" }); killed.push(p.pid); } catch (_) { /* ignore */ }
    }
    await sleep(200);
  }
  let dirs = [];
  try { dirs = fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith("dc-edge-")); } catch (_) { /* ignore */ }
  const removed = [];
  for (const d of dirs) {
    const full = path.join(os.tmpdir(), d);
    try { fs.rmSync(full, { recursive: true, force: true }); removed.push(d); } catch (_) { /* ignore */ }
  }
  return { killed, removed };
}

/* 只终止本轮 harness 残留进程（命令行含 <tmp>/dc-edge-），不动任何目录：node community/tests/edge_harness.mjs --kill */
export async function killHarnessProcesses() {
  const prefix = path.join(os.tmpdir(), "dc-edge-");
  const killed = [];
  for (let round = 0; round < 10; round++) {
    const remain = listProcesses().filter((x) => x.cmd && x.cmd.includes(prefix) && alive(x.pid));
    if (!remain.length) break;
    for (const p of remain) {
      try { execFileSync("taskkill", ["/PID", String(p.pid), "/F"], { stdio: "ignore" }); killed.push(p.pid); } catch (_) { /* ignore */ }
    }
    await sleep(200);
  }
  return { killed };
}

/* 兜底清理：node community/tests/edge_harness.mjs --cleanup（只清 <tmp>/dc-edge-* 的进程与目录） */
if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("tests/edge_harness.mjs") && process.argv.includes("--kill")) {
  const r = await killHarnessProcesses();
  console.log(JSON.stringify(r));
}

if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("tests/edge_harness.mjs") && process.argv.includes("--cleanup")) {
  const r = await cleanupHarnessProfiles();
  console.log(JSON.stringify(r));
}

/* 人工调试：node community/tests/edge_harness.mjs --live 打印本轮端口/profile，Ctrl+C 时清理 */
if (process.argv[1] && process.argv[1].replace(/\\/g, "/").endsWith("tests/edge_harness.mjs") && process.argv.includes("--live")) {
  const h = await startEdge();
  console.log(JSON.stringify({ pid: h.pid, port: h.port, profile: h.profile, debugUrl: h.debugUrl }, null, 2));
  const shutdown = () => { h.stop(); process.exit(0); };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}