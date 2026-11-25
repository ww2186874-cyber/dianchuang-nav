// 电创导航 · 成员社区 Edge Functions
// 可选 HTTP 冒烟测试模板（不依赖真实凭据；请在本机临时环境变量中填值，不要提交）。
// 前置：先在 0001–0012 已安装的测试项目运行 supabase/manual/003_account_workflows.sql
//       并 COMMIT；否则 account-apply/admin-review 的 RPC 不存在。
//
// 运行示例：
//   deno run --allow-net --allow-env supabase/functions/tests/http_smoke.example.ts
//
// 必需环境变量（全部是占位符，不要写真实值进仓库）：
//   SMOKE_BASE_URL       https://<project-ref>.supabase.co/functions/v1
//   SMOKE_ANON_KEY       <publishable/anon key>
//   SMOKE_USER_JWT       <pending/rejected 用户的 access token>
//   SMOKE_ADMIN_JWT      <approved 管理员的 access token>
//   SMOKE_TARGET_USER_ID <目标用户 uuid，仅用于 admin-read/review>
//
// 注意：本模板不创建 Auth 用户、不包含密码、不写数据库；只发 HTTP 请求。
// 真正的浏览器预检需要 COMMUNITY_ALLOWED_ORIGINS 与 Origin 匹配；本脚本不带 Origin（服务端调用）。

const BASE_URL = Deno.env.get("SMOKE_BASE_URL") ??
  "https://<project-ref>.supabase.co/functions/v1";
const ANON_KEY = Deno.env.get("SMOKE_ANON_KEY") ?? "<anon-key>";
const USER_JWT = Deno.env.get("SMOKE_USER_JWT") ?? "<user-jwt>";
const ADMIN_JWT = Deno.env.get("SMOKE_ADMIN_JWT") ?? "<admin-jwt>";
const TARGET_USER_ID = Deno.env.get("SMOKE_TARGET_USER_ID") ??
  "<target-user-uuid>";

function headers(jwt: string): HeadersInit {
  return {
    "Content-Type": "application/json",
    "apikey": ANON_KEY,
    "Authorization": `Bearer ${jwt}`,
    "X-Request-Id": `smoke-${crypto.randomUUID()}`,
  };
}

async function post(path: string, jwt: string, body: unknown): Promise<void> {
  const res = await fetch(`${BASE_URL}${path}`, {
    method: "POST",
    headers: headers(jwt),
    body: JSON.stringify(body),
  });
  const text = await res.text();
  // 只打印状态与 request_id；不打印响应体，避免把申请资料带进日志。
  void text;
  console.log(path, res.status, res.headers.get("x-request-id") ?? "");
}

if (import.meta.main) {
  await post("/account-apply", USER_JWT, {
    nickname: "<nickname>",
    real_name: "<real-name>",
    student_id: "<student-id>",
    apply_note: "<optional-note>",
    contact: "<optional-contact>",
  });

  await post("/admin-read", ADMIN_JWT, {
    action: "pending_applications",
    limit: 20,
    offset: 0,
  });

  await post("/admin-read", ADMIN_JWT, {
    action: "application_detail",
    target_user_id: TARGET_USER_ID,
  });

  await post("/admin-review", ADMIN_JWT, {
    target_user_id: TARGET_USER_ID,
    decision: "approve",
    // reject/disable/enable 的 reason 必须 trim 后非空；approve 可省略。
    reason: "<review-reason>",
  });
}
