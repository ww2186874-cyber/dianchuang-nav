// 仅做 Node 24 type-stripping 的“可加载性”检查：不执行 handler、不连接任何服务。
// S108 起 20 个函数**全部直接加载生产源**（supabase/functions/<name>/index.ts）；
// 旧的 Dashboard 单文件 bundle（manual/edge/*.index.ts）与生成器/比对器已删除，
// 历史留档见 git（最后一个含 bundle 的提交 8cf3dff），见 maintenance §B。
// 运行：node --experimental-strip-types supabase/manual/edge/node_load_check.mjs

const files = [
  // 账号 / 审批 / 内容管理
  "../../functions/account-apply/index.ts",
  "../../functions/admin-review/index.ts",
  "../../functions/admin-read/index.ts",
  "../../functions/admin-moderate/index.ts",
  "../../functions/admin-content-write/index.ts",
  "../../functions/post-mutation/index.ts",
  "../../functions/post-update-published/index.ts",
  "../../functions/comment-create/index.ts",
  // 治理（S100）
  "../../functions/report-create/index.ts",
  "../../functions/report-review/index.ts",
  "../../functions/appeal-create/index.ts",
  "../../functions/appeal-review/index.ts",
  // 上传 / 下载 / 删除
  "../../functions/upload-init/index.ts",
  "../../functions/upload-complete/index.ts",
  "../../functions/upload-cancel/index.ts",
  "../../functions/attachment-download-url/index.ts",
  "../../functions/post-delete/index.ts",
  "../../functions/account-delete/index.ts",
  "../../functions/cleanup-uploads/index.ts",
  "../../functions/admin-password-reset/index.ts",
];
const handlers = [];
const allowedOrigin = "https://example.test";
const allowedOriginList = [allowedOrigin, "http://127.0.0.1:8123", "http://localhost:8123"];
globalThis.Deno = {
  serve: (handler) => handlers.push(handler),
  env: {
    get: (name) => name === "COMMUNITY_ALLOWED_ORIGINS" ? allowedOriginList.join(",") : undefined,
  },
};

for (const file of files) {
  handlers.length = 0;
  const url = new URL(file, import.meta.url).href;
  await import(url);
  if (handlers.length !== 1) {
    throw new Error(`${file}: expected one Deno.serve handler, got ${handlers.length}`);
  }
  const handler = handlers[0];
  if (typeof handler !== "function") {
    throw new Error(`${file}: Deno.serve handler is not a function`);
  }

  const allowed = await handler(new Request("https://example.test", {
    method: "OPTIONS",
    headers: { Origin: allowedOrigin },
  }));
  if (allowed.status !== 204) {
    throw new Error(`${file}: allowed CORS preflight should be 204, got ${allowed.status}`);
  }
  if (allowed.headers.get("access-control-allow-origin") !== allowedOrigin) {
    throw new Error(`${file}: allowed CORS preflight missing exact origin`);
  }

  const noOrigin = await handler(new Request("https://example.test", {
    method: "OPTIONS",
  }));
  if (noOrigin.status !== 204) {
    throw new Error(`${file}: no-Origin OPTIONS should be 204, got ${noOrigin.status}`);
  }

  for (const loopback of ["http://127.0.0.1:8123", "http://localhost:8123"]) {
    const r = await handler(new Request("https://example.test", {
      method: "OPTIONS",
      headers: { Origin: loopback },
    }));
    if (r.status !== 204 || r.headers.get("access-control-allow-origin") !== loopback) {
      throw new Error(`${file}: explicit loopback origin ${loopback} should be allowed`);
    }
  }

  for (const deniedOrigin of ["https://other.example", "http://127.0.0.1:8124", "http://localhost:5173"]) {
    const r = await handler(new Request("https://example.test", {
      method: "OPTIONS",
      headers: { Origin: deniedOrigin },
    }));
    if (r.status !== 403 || r.headers.get("access-control-allow-origin") !== null) {
      throw new Error(`${file}: origin ${deniedOrigin} should be denied without CORS header`);
    }
  }

  const denied = await handler(new Request("https://example.test", {
    method: "OPTIONS",
    headers: { Origin: "https://other.example" },
  }));
  if (denied.status !== 403) {
    throw new Error(`${file}: disallowed CORS preflight should be 403, got ${denied.status}`);
  }
  if (denied.headers.get("access-control-allow-origin") !== null) {
    throw new Error(`${file}: disallowed CORS response leaked allow-origin`);
  }
}
console.log(
  `PASS: ${files.length} Edge functions load from production sources and pass CORS preflight checks under Node`,
);
