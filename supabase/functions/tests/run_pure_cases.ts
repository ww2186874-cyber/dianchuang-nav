// 电创导航 · 成员社区 Edge Functions
// Node 24 可执行的同一套纯逻辑用例（不需要 Deno / npm install）：
//   node --experimental-strip-types supabase/functions/tests/run_pure_cases.ts
// 只运行纯函数；不连接 Supabase、不读取真实凭据。

import { runPureCases } from "./pure_cases.ts";

runPureCases();
console.log(
  "PASS: pure policy/validation/errors/CORS plus stage-3 upload/download/cleanup/account cases",
);
