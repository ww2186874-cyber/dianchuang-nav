// 电创导航 · 成员社区 Edge Functions
// Deno 纯逻辑单测（不依赖数据库/网络/真实凭据）。
// 运行：deno test supabase/functions/tests/index_test.ts
// 若本机没有 Deno，不要安装；可使用 Node 24 的 tests/run_pure_cases.ts 运行同一套纯用例。

import {
  runCorsCases,
  runErrorCases,
  runPolicyCases,
  runValidationCases,
} from "./pure_cases.ts";

Deno.test("账号申请与审批状态机", () => {
  runPolicyCases();
});

Deno.test("输入校验与分页/审批理由", () => {
  runValidationCases();
});

Deno.test("16 个错误码与未知异常收敛", () => {
  runErrorCases();
});

Deno.test("CORS 白名单只接受精确 https origin", () => {
  runCorsCases();
});
