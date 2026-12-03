# Edge Functions 本地测试

本目录只包含不依赖真实凭据的测试与模板；不连接云、不创建 Auth 用户、不写数据库。

## 部署前顺序

1. 阶段 2 的数据库迁移（0001–0014）已按契约安装；0015 清理迁移**已在 dev 执行并核实**（扩展/cron/Vault/purge 函数齐全；见 maintenance-log S3 与 maintenance §F）。
2. `account-apply` / `admin-review` 等函数依赖对应事务 RPC；先安装 SQL，再部署函数。
3. 阶段 3 的 8 个函数（upload-init / upload-complete / upload-cancel / attachment-download-url / post-delete / account-delete / cleanup-uploads / admin-password-reset）需要真实 OSS、Auth Admin API 与 Edge secrets 才能做端到端验收；本目录测试不覆盖这些云端调用。
4. 不要运行或重跑初始安装器；不要提交真实密钥、令牌、恢复链接或带签名的 URL。

## 纯逻辑测试

优先使用 Deno（若本机已有）：

```powershell
deno test supabase/functions/tests/index_test.ts
```

若没有 Deno，不要安装；使用现有 Node 24 的 type-stripping 运行同一套纯用例：

```powershell
node --experimental-strip-types supabase/functions/tests/run_pure_cases.ts
```

覆盖：

- 账号状态机镜像（仅测试，运行时权威在 0013）；
- 输入长度/格式、`apply_note`/`contact` provided 标志、审批 reason；
- 16 个错误码映射与 CORS 白名单；
- 阶段 3：上传类型/大小（50 MiB / 2 MiB）、文件名去路径分隔符、object_key 后缀-MIME 一致；
- JPEG/PNG/WebP/PDF/ZIP magic bytes（含 ZIP 注释窗口、PDF 前导空白/BOM）；
- 下载可见性表与 120 秒签名 URL、PostPolicy 条件与约 5 分钟有效期、HMAC-SHA1 已知向量；
- 清理令牌常量时间比较、账号注销确认词、密码重置纯响应不携带审计/写入字段。

## 静态检查

```powershell
python supabase/functions/tests/static_checks.py
```

检查：必需文件、无外部/非相对 import、无 `console` 生产日志、无 `select=*`、无通配 CORS、错误码齐全、`no-store`/`Vary`/`Retry-After`、下载端点不返回 `object_key`/AK、TTL=120、各函数限流档与 RPC 调用、`config.toml` 的 verify_jwt 逐函数一致、0015 无真实 token/密码字面量、0013/0014 安装物一致、无 JWT/AK/真实邮箱/UUID/密码字面量。

## 可选 HTTP 模板

[`http_smoke.example.ts`](http_smoke.example.ts) 只含占位符，不包含真实 URL/key/token/邮箱/姓名/学号。需要时在本机临时设置以下环境变量，**不要把值写入仓库或日志**：

- `SMOKE_BASE_URL` = `https://<project-ref>.supabase.co/functions/v1`
- `SMOKE_ANON_KEY` = `<publishable/anon key>`
- `SMOKE_USER_JWT` = `<pending 或 rejected 用户 access token>`
- `SMOKE_ADMIN_JWT` = `<approved 管理员 access token>`
- `SMOKE_TARGET_USER_ID` = `<目标用户 uuid>`

真实 HTTP 冒烟会改变一次性测试项目的数据；本轮未执行，本仓库不提供真实凭据。