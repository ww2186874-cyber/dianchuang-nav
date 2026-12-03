# Supabase 目录说明

本目录是成员社区的后端源、手工安装包与审计材料。唯一权威契约与实施证据在 [`docs/contracts/member-community.md`](../docs/contracts/member-community.md)；本文件只说明目录关系，不替代契约。

## 目录分工

| 路径 | 角色 |
| --- | --- |
| `migrations/0001–0032` | 数据库生产源：表、RLS、grant、配额函数、账号/内容工作流、清理 cron、图片/类型扩展、管理台、列表分页、举报/申诉、配额删除回退、搜索排序、富文本详情、Markdown 校验对齐（0023 缺号，历史无该迁移）。按编号顺序安装。 |
| `functions/` | **20 个** Edge 函数的生产源：账号/内容审批与管理（`account-apply`、`admin-review`、`admin-moderate`、`admin-content-write`、`post-mutation`、`post-update-published`、`comment-create`、`admin-read`）、上传与删除（`upload-init`/`upload-complete`/`upload-cancel`/`attachment-download-url`/`post-delete`）、账号注销与清理（`account-delete`/`cleanup-uploads`/`admin-password-reset`）、治理（`report-create`/`report-review`/`appeal-create`/`appeal-review`，S100）；`_shared/` 为共享模块（改动需逐函数全量重部署）。 |
| `functions/tests/` | 不依赖真实凭据的纯逻辑测试、静态检查与 HTTP 模板；部署前顺序见 `functions/tests/README.md`。 |
| `manual/001_initial_install.sql`（历史，已删） | 原为 `migrations/0001–0012` 与 `tests/001` 合并的单文件初始安装包（生成物）；已从工作区删除，git `8cf3dff` 可取回；当前安装以 `migrations/0001–0032` 为权威。 |
| `manual/002_bootstrap_first_admin.sql` | 首个管理员一次性种子模板；执行前替换占位符，不把真实个人资料写回仓库。 |
| `manual/003_account_workflows.sql` | 已安装 0001–0012 的 dev 追加 0013 + 003 的单事务安装包。 |
| `manual/004_content_workflows.sql` | 已安装 0001–0013 的 dev 追加 0014 + 004 的单事务安装包。 |
| `manual/edge/` | Edge 测试基建：`node_load_check.mjs` 对 **20 个生产源**做 Node 可加载性 + CORS 预检（不执行 handler）。S108 起不再维护 Dashboard 单文件 bundle，旧 bundle/生成器/比对器已删除；历史留档见 git `8cf3dff`。 |
| `tests/001–010` | 与迁移配套的目录断言/行为检查；001/003/004 被对应手工安装包内嵌；005 管理台、006 举报/申诉、007 配额删除回退、008 搜索排序、009 富文本详情、010 Markdown 校验对齐（006–010 均在单事务内执行并结束回滚/只读回滚，无残留）。 |

## 当前状态

- `manual/001`（历史安装包，已删，git `8cf3dff` 可取回）、`002`、`003`、`004` 均已按证据 E-01/E-03/E-04/E-07 在唯一 dev 项目执行成功；0014 四个 RPC 与 **20 个** Edge 函数已验证为 ACTIVE（S100 四治理函数 `verify_jwt=true`） / `verify_jwt=true`。
- E-07 只证明真实 SQL、目录、部署与 CORS 检查通过；**真实发布、评论、审批业务未调用**，完整 RLS/上传/权限矩阵与并发仍未验证。
- 部分手工 SQL 文件的头部写于执行前，可能仍保留“未执行/草案”字样；当前状态以契约 §20.1 的 E-01～E-07（已归档，见 `docs/archive/member-community-changelog-early.md`）为准，不要据此重跑初始安装器。
- 本目录不得写入 service_role、数据库密码、PAT、签名 URL、测试邮箱/密码或真实姓名/学号等敏感信息。

## 入口

- 契约与证据：[`../docs/contracts/member-community.md`](../docs/contracts/member-community.md)
- Edge 测试说明：[`functions/tests/README.md`](functions/tests/README.md)
- 社区前端：[`../community/README.md`](../community/README.md)
