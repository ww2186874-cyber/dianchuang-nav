// 电创导航 · 成员社区 Edge Functions
// Deno 纯逻辑单测（不依赖数据库/网络/真实凭据）。
// 运行：deno test supabase/functions/tests/index_test.ts
// 若本机没有 Deno，不要安装；可使用 Node 24 的 tests/run_pure_cases.ts 运行同一套纯用例。

import {
  runCorsCases,
  runErrorCases,
  runPolicyCases,
  runStage3AccountSecurityCases,
  runStage3MagicCases,
  runStage3ObjectKeyCases,
  runStage3OssPolicyCases,
  runStage3UploadValidationCases,
  runStage3VisibilityCases,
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

Deno.test("阶段 3：上传类型/大小、对象键与文件名", () => {
  runStage3UploadValidationCases();
  runStage3ObjectKeyCases();
});

Deno.test("阶段 3：magic bytes（含 ZIP 注释与 PDF 前导空白）", () => {
  runStage3MagicCases();
});

Deno.test("阶段 3：下载可见性表与 disposition", () => {
  runStage3VisibilityCases();
});

Deno.test("阶段 3：PostPolicy 条件、HMAC-SHA1 与 120 秒签名 URL", () => {
  runStage3OssPolicyCases();
});

Deno.test("阶段 3：清理鉴权常量时间与密码重置纯响应", () => {
  runStage3AccountSecurityCases();
});
