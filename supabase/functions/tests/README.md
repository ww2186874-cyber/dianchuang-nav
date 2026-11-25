# Edge Functions 本地测试

本目录只包含不依赖真实凭据的测试与模板；不连接云、不创建 Auth 用户、不写数据库。

## 部署前顺序

`account-apply` / `admin-review` 已改为单次调用 0013 的事务 RPC，**必须先安装数据库函数，再部署函数**：

1. 在已成功安装 0001–0012 的 dev/测试项目运行
   [`supabase/manual/003_account_workflows.sql`](../../manual/003_account_workflows.sql)
   （整段单事务执行；只有 0013 + 003 目录检查成功才会 COMMIT）。
2. 确认 `public.account_apply` / `public.admin_review` 存在、EXECUTE 仅 service_role。
3. 再部署 `account-apply` / `admin-review` / `admin-read` 三个 Edge Functions（`verify_jwt=true`）。
4. 不要运行或重跑初始安装器；不要在本任务中创建 cleanup cron。

## 纯逻辑测试

优先使用 Deno（若本机已有）：

```powershell
deno test supabase/functions/tests/index_test.ts
```

若没有 Deno，不要安装；使用现有 Node 24 的 type-stripping 运行同一套纯用例：

```powershell
node --experimental-strip-types supabase/functions/tests/run_pure_cases.ts
```

覆盖：`policy_spec.ts` 的账号状态机镜像（仅测试，运行时权威在 0013）、输入长度/格式、`apply_note`/`contact` provided 标志、reject/disable/enable 的 trim 后非空 reason、16 个错误码映射、CORS 白名单。

## 静态检查

```powershell
python supabase/functions/tests/static_checks.py
```

检查：必需文件、无外部模块导入、无 `console` 生产日志、无 `select=*`、无通配 CORS、错误码齐全、`no-store`/`Vary`/`Retry-After`、admin-read 字段白名单/无 `object_key`、Edge 不再本地写 DB、0013/003/manual 一致、无 JWT/AK/真实邮箱/UUID/密码字面量。

## 可选 HTTP 模板

[`http_smoke.example.ts`](http_smoke.example.ts) 只含占位符，不包含真实 URL/key/token/邮箱/姓名/学号。需要时在本机临时设置以下环境变量，**不要把值写入仓库或日志**：

- `SMOKE_BASE_URL` = `https://<project-ref>.supabase.co/functions/v1`
- `SMOKE_ANON_KEY` = `<publishable/anon key>`
- `SMOKE_USER_JWT` = `<pending 或 rejected 用户 access token>`
- `SMOKE_ADMIN_JWT` = `<approved 管理员 access token>`
- `SMOKE_TARGET_USER_ID` = `<目标用户 uuid>`

真实 HTTP 冒烟会改变一次性测试项目的数据；本轮未执行，本仓库不提供真实凭据。
