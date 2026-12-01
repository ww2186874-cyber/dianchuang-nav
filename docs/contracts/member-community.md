# 电创导航 · 成员社区实施契约（唯一契约与施工清单）

> **状态：方案已确认；安装器/001、002、0013/003（manual/003）、0014/004（manual/004）均已在 `dianchuang-community-dev` 真实执行成功（E-01/E-03/E-04/E-07）；7 个 Edge 函数已部署且 `verify_jwt=true`；A/B/C 真实注册/审批已由用户完成（E-05）；完整 RLS/上传/权限矩阵与并发仍未验证。**
>
> 本文档只整理已经拍板的方案，作为后续实施的单一依据，**不代表任何功能已部署或在线上可用**。0013/003、0014/004 SQL 已执行（E-04/E-07），7 个 Edge 已部署；A/B/C 审批由用户完成，完整业务未验收。v1.2.1 起公开列表查询形状含 `comments(id)` 嵌入（P3 列表评论数，见 12.3）：**匿名真实只读已验 200**，登录态未验收。v1.2.2 起记录 2026-11-28 的只读核验轮（E-08）：第 18 节 98 项中 **11 通过 / 8 部分 / 79 未验证**；未验证主因是无测试账号凭据、无 service_role/写权限（E-09 起已有只读 DB 会话可用于目录级核对，但 001/003/004 这类 DO 脚本受 CLI `--read-only` 白名单限制无法执行），以及上传/OSS 链路（upload-init、upload-complete、attachment-download-url、post-delete、account-delete、cleanup 与 `0015_cleanup_cron.sql`）尚未实现——相关项按「未实现」记录，不按「待复测」处理。该轮零写操作。v1.2.3 起记录 2026-11-28 的 CLI 与只读 DB 核验（E-09）：Supabase CLI v3.4.0 位于 `%LOCALAPPDATA%\SupabaseCLI\supabase.exe`（不在 PATH）且已登录，唯一项目即 dev；只读目录级核对与 `tests/001` 的策略名/命令/数量、6 个 RPC 的 SECURITY DEFINER 与 EXECUTE 矩阵、敏感列授权一致，但**仍不等于第 18 节行为验收通过**。v1.2.4 起记录 2026-11-28 的全授权行为级核验（E-10）：dev 内 4 个检查脚本全部通过，临时 7 账号覆盖 7 种状态，**43 项行为断言通过**；第 18 节矩阵更正为 **99 项：通过 43 / 未验证 19 / 未实现 37**（上传/OSS 链路未落地，相关项仍按「未实现」记录）。v1.2.5 起记录 2026-11-28 的收尾轮（E-11）：B14、B9、H9、A30、A31 五项取得通过证据，矩阵更新为 **48 通过 / 14 未验证 / 37 未实现**；A22 因需动真实管理员仍保持未验证，H3 过期 JWT 仍无法合法构造。v1.2.6 起，阶段 3 的 8 个 Edge 函数、`supabase/config.toml` 与 `0015_cleanup_cron.sql` 模板已本地落盘并通过静态/纯逻辑/加载检查；**尚未部署、未连接真实 OSS/dev、0015 未执行**，上传/OSS 类验收仍不得标为通过。v1.2.7 起记录 upload-init PostObject action 修复与真实链路重验（E-13）：8 个阶段 3 Edge 函数均已部署为 ACTIVE，真实上传→complete→签名下载→越权 404→post-delete 全通过；0015 仍未执行，001–004 本轮未重跑（历史执行证据见 E-10）。v1.2.21 起记录根站废除与官方工具链接修复（E-26）：根 `/` 只跳社区，`data/links.js`/`tools/`/品牌资产保留，社区 `resolveOfficialUrl` 修工具 404。v1.2.20 起记录 #/me 重排与文案清理（E-25）：不再写解释性小字，账号状态只在资料卡徽章，pending 只保留可操作内联表单。v1.2.19 起记录 #/me 全内联（E-24）：所有查看/编辑/撤回/账号状态/公开主页预览都在同一页完成，旧深链保留。v1.2.18 起记录信息架构调整（E-23）：#/me 合并本人主页与成员中心，公开主页保留，管理台拆为管理员独立入口。v1.2.17 起记录页面白卡底座统一（E-22）：公开成员主页/成员中心/知识库/内容详情分卡，空态在卡内，只新增结构类。v1.2.16 起记录菜单与成员中心账号入口去重（E-21）：头像菜单移除「账号与权限」，保留 #/status 深链与成员中心 tab。v1.2.15 起记录导航交互最小版（E-20）：发布类型弹窗、成员中心单入口、我的资料弹窗、退出确认、菜单移除管理台、知识库成员缓存失效。v1.2.14 起记录探索页缓存修复（E-19）：公开列表加 60s TTL、进入探索页强制刷新、发布/撤回/编辑/评论/资料/管理操作后失效。v1.2.13 起记录上传前标题无效的伪失败行修复（E-18）：`precheck`+`focusTitle`，标题无效时不建失败行、不发 upload-init；真实浏览器 A/B 复验通过。v1.2.12 起记录社区前端上传界面（E-17）：发布页附件（自动建草稿/进度/取消/重试/移除/上传中禁保存/已发布只读）、详情页附件签名下载、头像上传替换、导航与公开主页头像；CSP 放行唯一 OSS 桶，资源 `?v=11`；真实浏览器 1440/360 全链路通过，E6 改「通过」。v1.2.11 起记录 2026-11-28 的修复复验（E-16）：C5 后缀-MIME 一致性校验（`899c7d6`）与注销释放失败 502（`5d75281`）经真实链路复验通过，B16 同轮复验通过；C13b 在用户把桶 CORS `AllowedHeader` 由 `*` 收窄为 `content-type` 后复验通过；F9 清理预算/调度拆分（`e43548c`/`be07448`）已生效（dev 双 cron + 30s timeout、手动各模式 200 且有 `cleanup_run`），但冷态 `orphans` 仍 502 `UPSTREAM_ERROR`，记「部分通过（冷态待加固）」。

| 项目 | 内容 |
| --- | --- |
| 文档路径 | `docs/contracts/member-community.md` |
| 版本 | v1.2.36（2026-12-02：环境分离——新建 dev 项目、prod 保留真实数据、前端 hostname 双环境与 CSP 双域、key 统一 publishable（详见 §4.7），`?v=83`）；v1.2.35（2026-12-02：成员主页 S91 大改版——单卡四块（身份 / bio / meta / 统计带）+ 6 主 tab + owner 状态 segmented + 资源分享独立面板 + 计数口径统一 + 溢出 / 键盘 / 深链，`?v=82`，详见 §20.2）；v1.2.34（2026-11-30：搜索框限宽 1400px，宽屏不再拉到 2000+（E-33，**已上线核实**），`?v=32`；v1.2.33（2026-11-30：探索页六项反馈修复——统一版心/卡脚单行/类型分色叠封面/控件同套 pill/计数只留一处/时间与对比（E-32，**已上线核实**），`?v=31`；v1.2.32（2026-11-29：背景压深/卡片描边投影（E-31 调整），`?v=30`；v1.2.31（2026-11-29：桌面最少 4 列/两侧留白/卡片缩 8–10%，`?v=28`；v1.2.30（2026-11-29：探索卡片响应式列数分档（E-31 调整），`?v=27`；v1.2.29（2026-11-29：探索卡片 16:9 横版、1440 3 列/2550 4 列（E-31 调整），`?v=25`；v1.2.27（2026-11-29：探索卡片恢复媒体位、去摘要、4/6/1 列（E-31），`?v=24`；v1.2.26（2026-11-29：探索卡片紧凑化/删来源徽章/去封面（E-31），`?v=23`；v1.2.25（2026-11-29：探索卡片状态红框改为整圈 outline（E-30），`?v=22`；v1.2.24（2026-11-29：社区探索卡片去重/固定槽位/红边语义统一（E-29），`?v=21`；v1.2.23（2026-11-29：用户与真实成员完成注册/登录/上传/下载人工验收（E-28）；v1.2.22（2026-11-29：上传 complete 跨国 OSS 读取降级（E-27），`?v=20` 不变；v1.2.21（2026-11-29：根站废除为跳转页、官方工具链接归一化，社区 `?v=20`（E-26）；v1.2.20（2026-11-29：#/me 重排、移除账号块与解释性小字（E-25），`?v=19`；v1.2.19（2026-11-29：#/me 全内联——资料/内容/账号纵向分区，查看/编辑/撤回/公开主页预览均不跳路由，`?v=18`（E-24）；v1.2.18（2026-11-29：合并「我的主页/成员中心」为 #/me、拆出仅管理员可见的管理台入口（E-23），`?v=17`；v1.2.17（2026-11-28：页面白卡底座统一（E-22）——公开成员主页/成员中心/知识库/内容详情按语义分卡，空态在卡内，`?v=16`；v1.2.16（2026-11-28：菜单与成员中心账号入口去重——头像菜单移除「账号与权限」（#/status 深链与成员中心 tab 保留），`?v=15`（E-21）；v1.2.15（2026-11-28：导航交互最小版——发布类型弹窗、成员中心单入口、我的资料弹窗、退出确认、菜单瘦身、知识库缓存失效（E-20）；社区资源 `?v=14`；v1.2.14（2026-11-28：修复探索页公开列表缓存陈旧，发布后返回探索不刷新（E-19）；TTL 60s + 进入页刷新 + 写操作失效；社区资源 `?v=13`；v1.2.13（2026-11-28：修复标题无效时选文件产生伪失败行，改为提示+聚焦且不建行/不发 upload-init（E-18）；v1.2.12（2026-11-28：社区前端附件/头像上传接入并真实浏览器验收（E-17），§18 E6 改「通过」；CSP 放行 OSS 桶、community 资源 `?v=11`；v1.2.11（2026-11-28：修复复验 E-16——C5 加后缀-MIME 一致性校验（`899c7d6`）后 mismatch 400 `VALIDATION_FAILED`/reservations=0、一致 200，B16 经 `account-delete` 注入删除失败返回 502 `UPSTREAM_ERROR`（`5d75281`）复验通过，C13b 桶 CORS `AllowedHeader` 收窄为 `content-type` 后复验通过；F9 记「部分通过（冷态 `orphans` 待加固）」；v1.2.10（2026-11-28：C13a 预期经用户同意修正为直传架构实际（非允许源不回 CORS 头、对象可能已写入；签名门槛限制残余风险），状态改判「已接受」；v1.2.9（2026-11-28：上传 37 项系统验收完成，31 通过/4 失败/2 未实现/0 未验证，失败项 C5/C13a/C13b/F9 与未实现 C12/E6 均已落债务台账）；v1.2.8（2026-11-28：对账更正 E-13 关于 0015 与 001–004 的表述——dev 实测 0015 已生效、001–004 重跑通过）；v1.2.7（2026-11-28：修复 upload-init PostObject 桶根 action 与 OSS_ENDPOINT 解析，重部署 8/8 Edge 函数，真实上传→complete→签名下载→越权→删除链路通过；0015 未执行、001–004 本轮未重跑）；v1.2.6（2026-11-28：阶段 3 上传/下载/删除/清理/重置 8 个 Edge 函数、config.toml、0015 模板与本地测试落盘；仅本地检查，未部署、未执行 0015、未连真实 OSS/dev）；v1.2.5（2026-11-28：追加 20.1 E-11 收尾轮——B14/B9/H9/A30/A31 共 5 项取得通过证据，矩阵更新为 **48 通过 / 14 未验证 / 37 未实现**；v1.2.4（2026-11-28：追加 20.1 E-10 全授权行为级核验——4 个检查脚本在 dev 执行通过，7 个临时测试账号覆盖 7 种状态，43 项行为断言通过；第 18 节矩阵更正为 99 项：通过 43 / 未验证 19 / 未实现 37；新增 §18.7 汇总；v1.2.3：追加 20.1 E-09 CLI/只读 DB 核验——CLI v3.4.0 已定位并登录，README 所述「本机无 DB 访问方式」按实测更正；只读目录核对与 001 的策略/EXECUTE/列授权断言一致，DO 脚本因 CLI 只读白名单未执行；v1.2.2：追加 20.1 E-08 只读核验证据——6 组可跑脚本全通过，第 18 节 98 项中 11 通过/8 部分/79 未验证，上传/OSS 相关项按「未实现」记录；v1.2.1：P3 列表评论数定稿——公开列表查询形状改为嵌入 `comments(id)` + `comments.status=eq.published`，评论数由嵌入数组长度得出；v1.2.0：无 OSS 内容发布纵向切片；0014 四事务 RPC；post-mutation / post-update-published / comment-create / admin-moderate） |
| 文档 owner | `community-contract`（本轮）；后续移交主会话指定的唯一社区集成子代理，见第 6 节 |
| 适用范围 | 成员社区（`community/`）：账号审批、四种内容、评论、附件、管理后台能力 |
| 不适用范围 | 正式静态首页的四个文件与 `data/links.js`，本轮及社区实施阶段均不改动 |
| 依据 | 项目根 `AGENTS.md`、`README.md`、用户本轮确认的决策（本文 D1–D11） |
| 编码约定 | UTF-8 无 BOM；中文全角标点；路径含全角括号时命令中一律加引号 |

**阅读约定**：本文用「必须 / 应当 / 不得 / 建议」表达强制程度。「必须」为验收硬条件；「建议」为实施推荐，允许在实施阶段记录偏离理由后调整。

---

## 目录

1. [决策总览（已拍板，不再作为开放问题）](#1-决策总览已拍板不再作为开放问题)
2. [MVP 范围与不做项](#2-mvp-范围与不做项)
3. [端到端用户流程](#3-端到端用户流程)
4. [架构与部署基线](#4-架构与部署基线)
5. [文件清单与实施路径](#5-文件清单与实施路径)
6. [唯一 owner 规则与并行协作](#6-唯一-owner-规则与并行协作)
7. [数据模型（7 表 + auth.users）](#7-数据模型7-表--authusers)
8. [权限矩阵与 RLS 规格](#8-权限矩阵与-rls-规格)
9. [状态机](#9-状态机)
10. [Auth 注册审批与密码找回（无 SMTP）](#10-auth-注册审批与密码找回无-smtp)
11. [附件上传、核验、配额与清理](#11-附件上传核验配额与清理)
12. [API 端点草案与响应约定](#12-api-端点草案与响应约定)
13. [错误码表](#13-错误码表)
14. [OSS 私有桶、签名与下载安全](#14-oss-私有桶签名与下载安全)
15. [备份、隐私、审计与监控](#15-备份隐私审计与监控)
16. [计费：已核实要点、假设与成本估算](#16-计费已核实要点假设与成本估算)
17. [分阶段实施清单](#17-分阶段实施清单)
18. [验收矩阵](#18-验收矩阵)
19. [已知限制与实施前检查项](#19-已知限制与实施前检查项)
20. [变更记录](#20-变更记录)

---

## 1. 决策总览（已拍板，不再作为开放问题）

以下 D1–D11 为用户已确认结论（D1–D8 为决策原文条目，D9–D11 为同一轮决策中的边界补充；编号仅用于本文引用）。实施阶段不得再当作「待讨论」重开；如需变更，必须由契约 owner 更新本文并在第 20 节登记。

| # | 决策 | 落地约束 |
| --- | --- | --- |
| D1 | 架构为 **GitHub Pages + Supabase Free + 阿里云 OSS 按量**；不默认 ECS、不默认自有域名 | 站点仍由 Pages 托管静态文件；动态能力只来自 Supabase（Auth/Postgres/Edge Functions）与 OSS；不引入服务器、不备案域名 |
| D2 | 现有正式首页 `index.html` / `assets/style.css` / `assets/app.js` / `data/links.js` **本轮零改动**；社区未来独立放 `community/`，与精选导航隔离 | 社区精选**不得**自动写入 `data/links.js`；社区整体验收通过后，再以**单独任务**给首页加入口并做完整回归 |
| D3 | 注册必须经**唯一管理员审批**；真实姓名、学号必填，与申请备注一起**仅本人及管理员可见** | 未获批账号在该登录态**没有额外社区读权限**（公开内容本就对匿名开放，可退出后匿名浏览）；私密资料不进公开 API、不进日志、不进备份明文说明 |
| D4 | 获批成员拥有公开展示：昵称/头像/简介/方向/公开作品主页；获批后内容**不逐条预审** | 作品与评论发布即公开；管理员只能**事后**隐藏/恢复/停用；**不得**出现「公开前内容审核」状态或流程 |
| D5 | 四种内容 `board` / `driver` / `route` / `site`，统一 `posts` 表 + `jsonb` 类型详情；草稿→发布；本人可撤回/编辑；管理员可隐藏/恢复/精选；评论平铺 | 第一版不做私信/关注/排行榜/点赞收藏/嵌套评论/富文本/内容版本历史/全文搜索/视频/可执行文件 |
| D6 | 附件允许 JPG/JPEG/PNG/WebP/PDF/ZIP；单文件 50MB、每成员 500MB；**全部私有 OSS**；头像建议额外限 2MB 且计入 500MB 总配额；好网站卡片**不抓外链 favicon** | PDF/ZIP 强制以附件下载；工程/原理图/PCB/Gerber/源码统一打包 ZIP；明确 ZIP 与 magic bytes 校验**不能**保证内容无恶意 |
| D7 | 暂不配置 SMTP；以管理员审批作为准入门槛；密码找回由管理员处理 | **不得**声称已启用邮件确认或自助重置；文档与 UI 文案必须写明「管理员人工处理」 |
| D8 | 客户端使用 `community/vendor/` 下固定版本 supabase-js UMD，附 MIT 许可、来源、版本、SHA256 清单；运行时不走 CDN、不需 npm/构建 | `community/config.js` 只允许可公开的 Supabase URL 与 publishable/anon key；**绝不**含 service_role、数据库密码、OSS 长期密钥 |
| D9 | Supabase Free：接受约 7 天低活跃可能暂停、无自动备份；采用手动定期（建议每周）逻辑导出与恢复演练；**不设计伪造活跃心跳** | 暂停后 1 年内可在控制台恢复；备份为人工流程，不是产品能力 |
| D10 | OSS 附件备份与数据库备份**分开**说明；学生券能否抵扣 OSS 具体项目**未确认**，不计入预算 | 成本表只作压力场景估算，不是账单承诺 |
| D11 | 现有正式静态首页继续支持 `file://`；社区动态功能**明确要求 HTTPS** | 社区不承诺 `file://` 可用；社区入口与文档需写明这一点 |

> 说明：D1–D8 来自用户本轮决策原文，D9–D11 为同一轮决策中关于暂停/备份、计费与学生券、`file://` 边界的补充条目，编号仅用于本文引用，不改动原意。

---

## 2. MVP 范围与不做项

### 2.1 MVP 必须包含

| 能力 | 范围说明 |
| --- | --- |
| 注册与审批 | 邮箱 + 密码注册 → 提交公开昵称、真实姓名、学号、申请备注、可选联系方式 → 管理员批准/拒绝/停用/启用 |
| 成员公开资料 | 昵称、头像、简介（≤200 字）、方向（≤40 字）、公开作品主页（https） |
| 内容四种 | `board` 板卡/硬件项目、`driver` 驱动/固件/程序、`route` 学习路线、`site` 好网站卡片 |
| 内容生命周期 | 草稿（可编辑/可删除）→ 发布 → 本人撤回 → 管理员隐藏/恢复/精选 |
| 附件 | 私有 OSS；类型/大小/配额校验；上传后核验；签名下载；删除与孤儿清理 |
| 评论 | 平铺单层；发布即公开；本人可删；管理员可隐藏/恢复 |
| 管理 | 审批账号、隐藏/恢复/精选内容、隐藏/恢复评论、删除附件、触发密码重置链接、注销账号、查看审计记录 |
| 公开浏览 | 未登录可浏览已发布内容与评论、可下载附件（受下载策略与限流约束） |

> 范围提示：**昵称/头像/简介/方向/公开作品主页**（D4）与**管理员设社区精选**（`posts.is_featured`）是用户原始明确需求，属于**已确认范围**，不得在实施阶段降级为「待确认」；第一版受限的只是实现细节（如头像 2 MiB 为技术默认值、精选不回写 `data/links.js`）。

### 2.2 第一版明确不做（不得顺手实现）

私信、关注、排行榜、点赞、收藏、嵌套/楼中楼评论、富文本编辑器、内容版本历史、全文搜索、视频上传、可执行文件（.exe/.msi/.bat/.apk 等）上传、邮件通知、自助密码重置、社区精选自动同步到 `data/links.js`、正式首页入口（推迟到社区验收后的单独任务）、CDN 加速、自有域名、ECS/容器部署。

### 2.3 关于「公开前审核」的禁止项

- `posts.status` / `comments.status` 的枚举中**不得**出现 `pending` / `reviewing` / `queued` 等公开前审核状态。
- 内容发布路径**不得**插入人工预审步骤；管理员操作只能是事后 `hidden` / 恢复 / 精选。
- UI 文案不得出现「已提交，等待审核后公开」这类对作品/评论的描述；仅**账号**存在「待审批」状态。

---

## 3. 端到端用户流程

### 3.1 新成员：注册 → 获批 → 发布

1. 访问 `https://<pages>/community/`（HTTPS，见 4.4）。
2. 邮箱 + 密码注册（Supabase Auth `signUp`）。因不配置 SMTP，实施时必须关闭「Confirm email」，注册即建立会话，但账号 `profiles.status = pending`：该登录态**没有额外社区读权限**（除申请状态页可读自己的资料）；可退出登录后以匿名身份浏览公开内容。
3. 提交申请：公开昵称（2–24 字，必填，获批后才对外可见）、真实姓名、学号、申请备注（可选）、联系方式（可选，供管理员线下发放密码重置链接）。真实姓名/学号/备注/联系方式落 `profile_private`，仅本人与管理员可读；昵称落 `profiles.nickname`。
4. 等待审批（页面显示状态与说明，不承诺时长）；审批期间刷新不会授权任何内容。
5. 管理员在管理面板批准 → `profiles.status = approved`，写入 `admin_actions`。
6. 获批后首次进入时补全/调整公开资料：头像（可选，≤2MB，计入 500MB 配额）、简介、方向、公开作品主页（可选 `https://`）；昵称申请时已填，获批后仍可修改（保持唯一）。
7. 创建草稿：选类型，填标题/摘要/类型详情，上传附件（附件为可选项，视内容而定）。
8. 点击发布：服务端校验作者状态、字段、附件状态后置 `published`，`published_at` 写入。发布即公开，**无预审**。
9. 其他已登录/未登录访客在公开列表看到该内容；评论直接公开。
10. 作者可随时撤回（回草稿）、编辑已发布内容、删除草稿；评论本人可删。

### 3.2 管理员：审批与事后管理

1. 以管理员账号登录（管理员身份只来自服务端 `app_metadata`，且每次调用都实时校验本人 `profiles.status='approved'`，见 7.9）。
2. 管理面板经 `admin-read` 读取：待审批申请详情（真实姓名、学号、备注、联系方式、申请时间）、隐藏内容、审计记录、成员配额；字段白名单 + 非管理员 403。
3. 内容管理：隐藏（违规/侵权/危险内容）、恢复、精选/取消精选；评论同理；附件可删除。
4. 成员管理：停用（禁止登录后读写）、启用、注销（进入 `deleting`，删完对象后才删账号）；不得停用/删除最后一名管理员。
5. 密码重置：生成一次性恢复链接，通过线下渠道转交成员；**不发送邮件**，链接不落库、不进日志。
6. 所有管理动作写入 `admin_actions`（谁、何时、对谁、什么动作、原因、`request_id`），原因与 metadata 不含真名/学号/联系方式；管理端与成员端都不展示他人的私密字段。

### 3.3 访客：浏览与下载

1. 未登录可浏览公开列表、内容详情、评论、成员公开资料。
2. 下载附件：请求短时签名 URL（匿名可调用，函数内部判定可见性）→ 浏览器从 OSS 私有桶下载；PDF/ZIP 以 `attachment` 方式下载；图片可内联预览。
3. 未登录用户的下载受限流与预算告警约束；无登录不提供任何写操作。

### 3.4 账号注销

1. 成员在「我的资料」发起注销，需二次确认（输入固定确认词）；管理员代删同样走此流程。
2. 服务端把 `profiles.status` 置 `deleting`（立即不可读写、内容隐藏），把该成员所有附件置 `deleting` 并**保留对象键**。
3. 逐个删除 OSS 对象并结算配额；只有**全部成功**后才删除 `auth.users`（级联删 `profiles`/`profile_private`/`posts`/`comments`/`attachments`），并写 `admin_actions(account_delete)`。
4. 若 OSS 删除失败：账号停在 `deleting`，对象键仍在库中可重试；重试上限后由管理员介入。**不得**在对象删除前删库行，否则对象键丢失、OSS 残留无法定位。
5. 成员注销后无法恢复；备份中的旧副本按第 15 节的保留期自然过期（如实说明，不承诺“立即从所有备份消失”）。

---

## 4. 架构与部署基线

### 4.1 组件与边界

| 组件 | 职责 | 备注 |
| --- | --- | --- |
| GitHub Pages | 托管 `index.html` 正式首页与 `community/` 静态文件 | 无构建、无 npm、无 CDN；仓库体积不因附件增长 |
| Supabase Auth | 邮箱密码账号、JWT、管理员 `app_metadata` | 关闭邮件确认；无 SMTP |
| Supabase Postgres + PostgREST | 7 张表、RLS、列权限、公开读路径 | 客户端只走 RLS 允许的读写 |
| Supabase Edge Functions | 审批、状态迁移、发布/撤回/已发布编辑、OSS 签名、配额预留、限流、审计、注销、清理 | 持有 OSS AK（仅服务端 secret） |
| 阿里云 OSS（私有桶） | 附件对象存储与直传签名 | 不下发长期 AK 到浏览器 |
| 浏览器客户端 | 静态页面 + `vendor/supabase-js` | 只用 anon key，能力受 RLS 限制 |

### 4.2 隔离边界

- 社区全部文件位于 `community/`，与正式首页的 `index.html` / `assets/` / `data/links.js` 完全分离。
- 社区样式与脚本**不得**引用或改写正式首页的 `assets/style.css`、`assets/app.js`；可共用只读品牌资产（例如相对路径 `../assets/logo.png`）。
- 社区精选**只存在于** `posts.is_featured`，**不得**自动写入 `data/links.js`；人工挑选进精选导航是另一次显式任务。
- 社区缓存版本号独立（`community/index.html` 内 `?v=1` 起算），不牵连正式首页的 `?v=27`；正式首页的版本号只在改首页时按 AGENTS 第 1 节加一。

### 4.3 路由与托管形态

- 社区使用 hash 路由：`community/#/`、`community/#/feed`、`community/#/p/<post_id>`、`community/#/u/<user_id>`、`community/#/me`、`community/#/admin`。理由：GitHub Pages 无服务端重写，hash 路由刷新不 404，也不需要在根加 404.html。
- 不使用 History API 路由；不引入 Service Worker（避免缓存与版本治理复杂度）。

### 4.4 HTTPS 与 `file://` 边界

- 社区页面涉及 Auth 会话、跨域请求（Supabase、OSS）、`crypto`/`fetch` 等，**必须**在 HTTPS（或 `http://localhost` 调试）下运行；`https://<user>.github.io/<repo>/community/` 满足要求。
- 本地直接双击 `community/index.html`（`file://`）**不承诺可用**：跨域与 Cookie/Storage 行为由浏览器决定，不作为缺陷修复目标。文档与 README 增补时须写明「社区需 HTTPS」。
- 正式首页仍须保持 `file://` 可用（AGENTS 第 1、8 节），本契约不改变该要求。

### 4.5 请求链路

```text
浏览器（community/，publishable key；hostname 判定 dev/prod）
  ├─ 公开读：PostgREST GET /rest/v1/*（RLS 过滤；匿名可读公开内容）──► Supabase Postgres
  ├─ 写草稿/资料/删评论：PostgREST INSERT/PATCH/DELETE（RLS + 列权限）
  ├─ 敏感动作：POST /functions/v1/<name>（多数需用户 JWT）────────► Edge Function ─► Postgres（service role 事务）
  │                                                              └─► OSS 签名 / HEAD / Range GET / DELETE
  ├─ 匿名下载签名：POST /functions/v1/attachment-download-url（verify_jwt=false，函数内自行判定）
  └─ 附件直传：multipart POST → 私有 OSS Bucket（PostPolicy，5 分钟有效）
```

### 4.6 内容安全与 CSP（防存储型 XSS）

- **输出规则**：所有用户/管理员输入的文本（昵称、简介、方向、标题、摘要、`details` 文本、评论、文件名、申请备注）渲染时**必须**用 `textContent` 或统一转义函数；**禁止** `innerHTML`/`insertAdjacentHTML`/模板字符串拼接用户数据。DOM 结构可以用 `createElement` 组装。
- **链接规则**：`homepage_url`、`repo_url`、`site_url`、`resource_urls` 只允许 `https://`；渲染为 `<a rel="noopener noreferrer nofollow" target="_blank">`，且 href 由服务端已校验的值直接设置（不经 HTML 拼接）。
- **Markdown**：第一版不启用；如后续启用，必须先经白名单 sanitize（禁止原始 HTML、事件属性、`javascript:`/`data:` URL），且仍不得把渲染结果拼进 `innerHTML` 以外的危险 sink。
- **CSP 基线**（`community/index.html` 的 `<meta http-equiv="Content-Security-Policy">`，实施时把占位符换成真实域名）：
  - `default-src 'none'`；`script-src 'self'`；`style-src 'self'`；`img-src 'self' https://<prod-bucket>.<region>.aliyuncs.com https://<dev-bucket>.<region>.aliyuncs.com data:`；
  - `connect-src 'self' https://<prod-ref>.supabase.co https://<dev-ref>.supabase.co https://<prod-bucket>.<region>.aliyuncs.com https://<dev-bucket>.<region>.aliyuncs.com`；
  - `form-action https://<bucket>.<region>.aliyuncs.com`；`base-uri 'none'`；`object-src 'none'`；如使用本地字体再补 `font-src 'self'`。
  - 不使用 inline script / inline style（需要样式改用 class）；CSP 的 OSS 源必须与实际桶域名一致。
  - **双环境（S92 起）**：`img-src` / `connect-src` 必须同时列 dev 与 prod 的项目域和 OSS 桶；实现见 `community/index.html` 与 `community/tool-run.html`，精确集合由静态断言 D6 / D6b / S92-3 锁定。新增环境时必须同步这两处，否则浏览器会拦截对应环境的请求。
- **点击劫持防护明确缺失（残余风险）**：`frame-ancestors` **不能**通过 `<meta>` 生效（规范规定 meta 中的该指令被忽略），GitHub Pages 也无法自定义响应头，因此本方案**不承诺**点击劫持防护，也不得把 `frame-ancestors` 写进 CSP 基线来“看起来已防护”。该风险记入 19.1。
- **验收**：存储型 XSS 用例见 18.5 E9；CSP 违规检查见 E10；任何 `innerHTML` 出现处都必须在评审中解释为何不含用户数据。

### 4.7 双环境（dev / prod，S92 起）

| 项 | prod | dev |
| --- | --- | --- |
| 用途 | 线上真实数据（GitHub Pages 访问） | 开发、迁移与冒烟 |
| Supabase ref | `dlveuxllnuydzlpmzcqn`（项目名 `dianchuang-community-dev`，历史命名沿用） | `wkmhpfcsgixhxoabhwns`（`dianchuang-nav-dev`） |
| Supabase URL | `https://dlveuxllnuydzlpmzcqn.supabase.co` | `https://wkmhpfcsgixhxoabhwns.supabase.co` |
| OSS 桶 | `dianchuang-nav-files`（`oss-cn-hangzhou`，私有） | `dianchuang-nav-dev-files`（`oss-cn-hangzhou`，私有） |
| RAM / AK | `dc-nav-oss` + `dc-nav-oss-minimal` | `dc-nav-oss-dev` + `dc-nav-oss-dev-minimal`（独立 AK，不复用 prod） |
| 前端 key | `sb_publishable_`（prod 值） | `sb_publishable_`（dev 值） |

**判定规则**：`community/config.js` 读取 `location.hostname`——`127.0.0.1` / `localhost` / `::1` / `[::1]` → dev，其余（含 GitHub Pages）→ prod；`env: "dev" | "prod"` 只是公开环境标记，不参与鉴权。`api.js` 与 `tool-run.js` 仍读 `window.COMMUNITY_CONFIG.supabaseUrl` / `supabaseAnonKey` 两个平铺字段（读取方式不变）。

**纪律**：迁移、函数部署与 `supabase/tests/001–005` 默认对 dev；prod 变更需用户明确批准、单独记录并在真实链路冒烟后才算完成。prod 真实数据只读；dev 只做可清理的测试写入。**首管理员首次登录后应立即改密**（初始凭据只在仓库外 `dc-nav-private/`）。

---

## 5. 文件清单与实施路径

### 5.1 契约文件

| 路径 | 状态 | 说明 |
| --- | --- | --- |
| `docs/contracts/member-community.md` | 契约文件 | 本契约（v1.0 初版 → v1.1.1 复核小修 → v1.1.2 实现注记 → v1.1.3 实施证据 → v1.1.4 账号事务 RPC → v1.2.0 内容工作流 → v1.2.1 列表评论数查询形状） |

### 5.2 实施文件路径（分批落盘；未落盘者仍需批准）

> 以下文件按第 17 节门禁分批创建；本契约规定路径与职责，未落盘内容不得由契约推定已存在。已有实施记录的以第 20 节为准。

#### A. 社区静态文件（阶段四，`community/`）

| 路径 | 职责 |
| --- | --- |
| `community/index.html` | 页面骨架、hash 路由容器、meta/CSP、`?v=N` 引用 vendor 与自身资源 |
| `community/assets/community.css` | 社区全部样式（独立 `:root` 变量；复用首页视觉语言但不 import 首页 CSS） |
| `community/assets/app.js` | 路由、视图渲染、表单、状态管理入口；**所有成员/管理员输入的文本一律经 `textContent` 或统一转义函数输出**，禁止用 `innerHTML` 拼接用户数据（见 4.6） |
| `community/assets/api.js` | PostgREST 与 Edge Function 调用封装、错误码映射、`request_id` 透出 |
| `community/assets/upload.js` | 选文件、类型/大小前置校验、`upload-init` → OSS 直传 → `upload-complete` 流程 |
| `community/assets/markdown.js`（可选） | 若实现 Markdown，**必须**先经白名单 sanitize（禁止原始 HTML、事件属性、`javascript:` URL）；第一版只做纯文本换行/链接时用 `textContent` 构造；不含富文本编辑器 |
| `community/config.js` | **仅** Supabase URL + publishable/anon key（可公开），见 D8 |
| `community/vendor/supabase-js-<版本>.min.js` | 固定版本 UMD 产物，运行时不走 CDN |
| `community/vendor/LICENSE.supabase-js.txt` | 上游 MIT 许可原文 |
| `community/vendor/README.md` | 来源仓库、版本号、获取日期、SHA256、升级规则 |
| `community/vendor/SHA256SUMS.txt` | 校验清单（与 README 一致） |

#### B. Supabase 工程文件（阶段二/三/五）

| 路径 | 职责 |
| --- | --- |
| `supabase/config.toml` | 项目配置；**逐个函数**声明 `verify_jwt`：除 `attachment-download-url` 与 `cleanup-uploads` 外均 `true`（例外及原因见 12.1）；本地端口与站点 URL 白名单 |
| `supabase/migrations/0001_init_helpers.sql` | 扩展（`pgcrypto`）、通用函数（`set_updated_at`、`is_approved_member`、`is_admin`、`can_read_public_content`）、schema 约定与 EXECUTE 授权基线（7.12） |
| `supabase/migrations/0002_profiles.sql` | `profiles`（**不含**头像外键，见 7.3 顺序说明） |
| `supabase/migrations/0003_profile_private.sql` | `profile_private` |
| `supabase/migrations/0004_posts.sql` | `posts` 与枚举/约束/索引 |
| `supabase/migrations/0005_attachments.sql` | `attachments`（含 `object_key` 第一段=owner_id 校验）+ posts/profiles 的 BEFORE DELETE 防误删触发器（仍有非 `deleted` 附件时拒绝删除） |
| `supabase/migrations/0006_comments.sql` | `comments` |
| `supabase/migrations/0007_admin_actions.sql` | `admin_actions` |
| `supabase/migrations/0008_rate_counters.sql` | `rate_counters` + 原子限流函数 |
| `supabase/migrations/0009_profile_avatar_fk.sql` | `alter table profiles add column avatar_attachment_id ... references attachments(id)`（依赖 0005 已建） |
| `supabase/migrations/0010_rls_policies.sql` | 全部 RLS 策略（第 8 节矩阵） |
| `supabase/migrations/0011_grants.sql` | `anon` / `authenticated` 列级授权与 `revoke`；`service_role` 七表显式 DML，`admin_actions` 仅 select/insert |
| `supabase/migrations/0012_quota_functions.sql` | 配额预留/结算/释放的 `security definer` 函数 + `get_my_quota()`；确切签名见 7.12.1 |
| `supabase/migrations/0013_account_workflows.sql` | `account_apply()` / `admin_review()` 两个账号事务 RPC（security definer、service_role only、固定 search_path）；见 7.12.1/10.2/10.3 |
| `supabase/migrations/0014_content_workflows.sql` | 无 OSS 内容工作流：`post_mutation()` / `post_update_published()` / `comment_create()` / `admin_moderate()`（security definer、service_role only、固定 search_path）；见 7.12.1/9.2/12.2 |
| `supabase/tests/004_content_workflow_checks.sql` | 0014 目录检查（签名/权限/关键实现标记；不写业务数据） |
| `supabase/manual/004_content_workflows.sql` | 已安装 0001–0013 的 dev 单事务追加 0014+004；预检函数不存在 |
| `supabase/migrations/0015_cleanup_cron.sql` | `pg_cron` + `pg_net` 定时任务与 `purge_rate_counters()`：按计划调用 `cleanup-uploads`，令牌存 Vault（见 12.2 #16、14.3）；**阶段 3 已创建模板，未执行** |
| `supabase/manual/001_initial_install.sql` | **生成物（勿手改）**：由 0001–0012 + `tests/001_schema_contract_checks.sql` 合并的单次 SQL Editor 安装脚本；空库预检、显式事务、失败不提交 |
| `supabase/manual/002_bootstrap_first_admin.sql` | 首个管理员一次性种子模板（4 个占位符；单事务；只允许无 approved 管理员时执行；不创建 function、不写密码/session token；见 7.9） |
| `supabase/manual/003_account_workflows.sql` | 已安装 0001–0012 的 dev 后续安装 0013 的单事务脚本：只含 0013 + tests/003 目录检查；预检函数不存在，成功才 COMMIT；不并入/重跑初始安装器 |
| `supabase/manual/edge/account-apply.index.ts` | **生成物（勿手改）**：Dashboard 单文件 `account-apply`；内联固定顺序共享实现，无相对 import/_shared 依赖 |
| `supabase/manual/edge/admin-review.index.ts` | **生成物（勿手改）**：Dashboard 单文件 `admin-review`；同上 |
| `supabase/manual/edge/admin-read.index.ts` | **生成物（勿手改）**：Dashboard 单文件 `admin-read`；同上 |
| `supabase/manual/edge/generate_edge_bundles.py` | 从生产 functions/ 源生成上述 3 个单文件；固定模块顺序并校验 import |
| `supabase/manual/edge/static_checks.py` | 比对生成物与生产源、检查无常量安全步骤遗漏/相对依赖/旧写路径 |
| `supabase/manual/edge/node_load_check.mjs` | Node type-stripping 可加载性与 CORS 预检检查（不执行 handler 业务） |
| `supabase/functions/_shared/errors.ts` | 统一错误构造与 `{error:{code,message,request_id}}` 输出；映射数据库 RPC 的固定错误码 token |
| `supabase/functions/_shared/http.ts` | CORS/JSON/request_id/请求体上限/统一响应头；只允许配置的 HTTPS origin |
| `supabase/functions/_shared/cors.ts` | `COMMUNITY_ALLOWED_ORIGINS` 精确 HTTPS origin 解析与预检响应头 |
| `supabase/functions/_shared/config.ts` | 服务端环境变量读取（Supabase URL/anon/service role）；值不输出 |
| `supabase/functions/_shared/auth.ts` | JWT 校验、`sub` 提取、`app_metadata.role` 判定、账号状态查询；管理端点不再列 Auth Admin API |
| `supabase/functions/_shared/validate.ts` | 字段/枚举/长度/URL/`details` 白名单校验 |
| `supabase/functions/_shared/oss.ts` | PostPolicy 签名、HEAD/Range GET、签名下载、删除对象；AK 只读 `Deno.env` |
| `supabase/functions/_shared/ratelimit.ts` | 基于 `rate_counters` 的限流封装 |
| `supabase/functions/_shared/db.ts` | PostgREST 只读查询与 `dbRpc()`；数据库错误只映射固定 code，不回显 SQL/details |
| `supabase/functions/account-apply/` | 单次调用 `account_apply()` 事务 RPC；Edge 只做 JWT/输入/限流/CORS |
| `supabase/functions/admin-review/` | 单次调用 `admin_review()` 事务 RPC；Edge 仍做管理员四重校验，DB 再独立复核并用全局锁 |
| `supabase/functions/admin-read/` | 管理面板只读数据：申请详情（真名/学号/备注/联系方式）、审计列表、成员配额、隐藏内容；字段白名单 + `Cache-Control: no-store` + 管理员鉴权（见 12.2 #11、12.2.1） |
| `supabase/functions/admin-moderate/` | 本阶段仅 hide/restore/feature/unfeature，目标 post/comment；不实现 delete/附件 |
| `supabase/functions/admin-password-reset/` | 生成一次性恢复链接并返回给管理员，不落库 |
| `supabase/functions/post-mutation/` | 本人 publish/withdraw（单端点，body action） |
| `supabase/functions/post-update-published/` | 本人已发布编辑；本阶段附件关联变化返回 STATE_CONFLICT |
| `supabase/functions/post-delete/` | 本人删除草稿：先附件 `deleting` + 删 OSS 对象 + 结算配额，最后删帖（不得依赖级联） |
| `supabase/functions/comment-create/` | 评论创建（限流 + 纯文本校验 + 仅当前公开可见帖；删除走 RLS） |
| `supabase/functions/upload-init/` | 校验 + 配额预留 + 生成对象键 + PostPolicy |
| `supabase/functions/upload-complete/` | HEAD/Range GET 核验 → 置 `ready` 或失败回滚 |
| `supabase/functions/upload-cancel/` | 主动取消，释放预留 |
| `supabase/functions/attachment-download-url/` | 权限复核 + 短时签名 URL（`verify_jwt=false`，可选身份，见 12.1） |
| `supabase/functions/account-delete/` | 注销：`profiles.status='deleting'` → 附件对象逐删（失败保留键重试）→ 成功后才删 Auth/库行 |
| `supabase/functions/cleanup-uploads/` | 受控清理：超时 reservation、孤儿对象、`deleting` 重试；由 Supabase Cron + Vault 令牌触发（见 12.2 #16） |

#### C. 仓库级配置（阶段五/六，需单独批准）

| 路径 | 职责 | 约束 |
| --- | --- | --- |
| `README.md` 增补 | 社区目录说明、HTTPS 要求、备份与密码找回的人工边界 | 需与首页说明分开章节，不改动既有构建约定 |
| `AGENTS.md` 增补 | 社区目录的改动边界与 owner 规则 | 需用户批准；本契约不代改 |

#### D. 明确禁止改动的路径（任何社区阶段）

| 路径 | 说明 |
| --- | --- |
| `index.html`、`assets/style.css`、`assets/app.js` | 正式首页三件套；社区验收后由**单独任务**加入口 |
| `data/links.js` | 唯一正式数据源；社区精选不得写入 |
| `previews/**` | 实验原型，与本任务无关 |
| `tools/**` | 站内工具源码目录 |
| `assets/resources/**` | 用户私人未跟踪目录：不读取、不修改、不删除、不 `git add` |
| 品牌资产（`assets/logo.png`、`assets/title-sc.ttf`、favicon、`og-image.png`、`assets/*LICENSE*`） | 如需社区版，另存 `community/assets/` 新文件，不改原资产 |
| `.nojekyll`、`README.md` 的构建约定段落 | 除非单独批准 |

### 5.3 `community/config.js` 允许内容（精确边界）

```js
// 双环境（S92）：文件内只出现两项公开信息；dev/prod 由 hostname 判定
// 本地 → dev 项目；其余（GitHub Pages 等）→ prod 项目（原值逐字保留）
(function () {
  var DEV  = { supabaseUrl: "https://<dev-ref>.supabase.co",  supabaseAnonKey: "<dev-publishable-key>" };
  var PROD = { supabaseUrl: "https://<prod-ref>.supabase.co", supabaseAnonKey: "<prod-publishable-key>" };
  var host = (typeof location !== "undefined" && location.hostname) || "";
  var isLocal = host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
  var active = isLocal ? DEV : PROD;
  window.COMMUNITY_CONFIG = {
    supabaseUrl: active.supabaseUrl,
    supabaseAnonKey: active.supabaseAnonKey,
    env: isLocal ? "dev" : "prod"
  };
})();
```

**禁止**出现在该文件或任何前端文件中：`service_role` key、数据库连接串、数据库密码、OSS AccessKeyId/Secret、OSS 签名密钥、管理员恢复链接、任何用户私密字段。两个环境都必须用 `sb_publishable_` key（禁止 `sb_secret_`、禁止 `eyJ` JWT anon key 回填）；`env` 字段只作环境标记。anon key 的安全性完全依赖 RLS 与函数内二次校验；不得以「key 已隐藏」作为安全措施。

### 5.4 vendor 清单与升级规则

- 版本在实施阶段固定为某一具体 `2.x.y`，并在 `community/vendor/README.md` 写明：上游仓库地址、tag/commit、获取日期、文件 SHA256、MIT 许可文件路径。
- `SHA256SUMS.txt` 由实施者用 `Get-FileHash -Algorithm SHA256` 计算后写入；升级版本必须同步更新三处（文件名、README、SHA256SUMS）并在 PR 说明中给出旧/新哈希。
- 禁止 `latest`、禁止从 CDN 引用、禁止在运行时动态 import 远程模块。

---

## 6. 唯一 owner 规则与并行协作

### 6.1 owner 划分

| 角色 | 权限 | 说明 |
| --- | --- | --- |
| `community-contract`（本轮） | **只**创建/维护本文档的初始版本 | 本轮写入路径唯一：`docs/contracts/member-community.md`；不写代码、不写迁移、不提交 |
| 唯一社区集成子代理（后续由主会话指定） | 本文档后续版本 + 社区共享文件（`community/`、`supabase/`、可选工作流、README/AGENTS 增补的社区章节） | 契约与共享文件的**唯一**写入者；变更先更新契约再改代码 |
| 其他并行子代理 | 只读契约；只在被明确分配的独立文件范围内工作 | **不得**修改本文档，**不得**修改共享文件，**不得** commit |

### 6.2 强制规则

1. 契约变更（表结构、枚举、端点、错误码、权限、文件路径）必须由唯一 owner 修改本文档并在第 20 节登记；其他代理只能提出建议，不能直接改。
2. 并行代理若发现契约与实现冲突，**停止写入共享文件**，把冲突点回传 lead，由 owner 裁决并更新契约。
3. 任何代理不得自行 `git add` / `commit` / `push`；提交动作只在主会话明确指派唯一集成子代理、且验收通过后执行，使用中文提交信息。
4. 本契约不授权创建/配置/购买任何云资源；Supabase 项目、OSS 桶、RAM 用户、域名等都由用户在实施阶段显式批准后创建。
5. 密钥类内容（service_role、AK、数据库密码、签名 URL）不得写入仓库任何文件、不得出现在 issue/PR/聊天记录归档中。

---

## 7. 数据模型（7 表 + auth.users）

> 本节为**规格描述**，不是可执行迁移。字段名、类型、约束、索引在实施时按此实现；迁移文件本身在阶段二编写。

### 7.1 表总览与关系

| 表 | 可见性定位 | 关键关系 |
| --- | --- | --- |
| `profiles` | 公开资料（受 RLS 限制，仅获批成员对外可见） | `id → auth.users.id`；`avatar_attachment_id → attachments.id`（后置外键） |
| `profile_private` | **私密**：真实姓名/学号/备注/联系方式 | `user_id → auth.users.id`（1:1） |
| `posts` | 公开内容（发布后） | `author_id → profiles.id` |
| `attachments` | 元数据公开（就绪后）、对象私有 | `owner_id → profiles.id`；`post_id → posts.id`（头像为空） |
| `comments` | 公开（发布后） | `post_id → posts.id`；`author_id → profiles.id` |
| `admin_actions` | 仅服务端 | `actor_user_id → auth.users.id`（可空，管理员账号被删后置空） |
| `rate_counters` | 仅服务端 | 无外键 |

### 7.2 创建顺序（可执行，解决循环引用）

必须按以下顺序落迁移，**不得**让 `profiles` 在 `attachments` 之前引用它：

| 序号 | 迁移 | 依赖 | 要点 |
| --- | --- | --- | --- |
| 1 | `0001_init_helpers.sql` | `auth` schema 已存在（Supabase 自带） | `create extension if not exists pgcrypto with schema extensions;`、`set_updated_at()`、`is_approved_member()`、`is_admin()`、`can_read_public_content()` |
| 2 | `0002_profiles.sql` | 仅 `auth.users` | **不含** `avatar_attachment_id` 列 |
| 3 | `0003_profile_private.sql` | `auth.users` | 1:1，主键 `user_id` |
| 4 | `0004_posts.sql` | `profiles` | 枚举/CHECK/索引/`updated_at` 触发器 |
| 5 | `0005_attachments.sql` | `profiles`、`posts` | `object_key` 唯一且第一段=owner_id；`post_id` 可空（头像）；posts/profiles 防误删兜底触发器 |
| 6 | `0006_comments.sql` | `posts`、`profiles` | 平铺，无 `parent_id` |
| 7 | `0007_admin_actions.sql` | `auth.users` | append-only |
| 8 | `0008_rate_counters.sql` | 无 | 复合主键 `(key, window_start)` |
| 9 | `0009_profile_avatar_fk.sql` | 依赖 `0005` | `alter table profiles add column avatar_attachment_id uuid null references attachments(id) on delete set null;` |
| 10 | `0010_rls_policies.sql` | 全部表 | 第 8 节 |
| 11 | `0011_grants.sql` | 全部表 | 列级授权、`revoke`、service_role 显式 DML |
| 12 | `0012_quota_functions.sql` | `profiles`、`attachments` | 配额与限流函数（`security definer`）；签名见 7.12.1 |
| 13 | `0013_account_workflows.sql` | `0012`、`0001` 的 `is_admin` 基础 | `account_apply()` / `admin_review()` 账号事务 RPC；全局管理员锁 + 用户级申请锁；只授 service_role；见 7.12.1/10.2/10.3 |
| 14 | `0015_cleanup_cron.sql` | `0008`（`rate_counters` 清理）、Edge secrets/Vault | `pg_cron` + `pg_net` 定时调用 `cleanup-uploads`；不含业务表结构变更；**顺延至阶段 3，本版不创建** |

**实现注记（v1.1.2 → v1.1.4）**：

- `0001_init_helpers.sql` 早于 `0002_profiles.sql`，`is_approved_member()` 必须用 `plpgsql`：SQL 函数在创建时会解析函数体并因 `profiles` 不存在而失败；plpgsql 在首次调用才解析。它仍是 `security definer`、`stable`、固定 `search_path`。
- 函数签名与返回形状见 7.12.1；上传重签由 Edge 读取同一 `attachment_id` 行完成，不重复调用 `reserve_upload`、不重复预留。
- 头像 `kind='avatar' and status='ready'` 由 `upload-complete` 事务与 `attachments_one_ready_avatar` 唯一索引保证；`profiles.avatar_attachment_id` 外键只保证引用有效，不承担 kind/ready 校验。
- `deleted` 附件行可在删帖/注销时随 `posts`/`profiles` 级联清除，**不承诺永久保留**；`deleting` 且 `quota_settled=true` 的行仍须先完成对象删除与配额结算。
- `posts`/`profiles` 的 BEFORE DELETE 触发器是数据库级兜底：只要相关附件仍有 `status <> 'deleted'` 就拒绝删除，防止级联丢 `object_key`；正常 `post-delete` / `account-delete` 先把全部附件处理为 `deleted`，因此路径仍可行。Auth 删除 `auth.users` 时的 FK 级联按 PostgreSQL RI 行为以引用表 owner 身份执行，触发器随之以 owner 身份检查 `attachments`；该行为需在测试项目实测（本轮未执行）。
- `0013_account_workflows.sql` 只新增账号事务 RPC，不改表/RLS/配额；`account_apply()` 与 `admin_review()` 的确切签名见 7.12.1，二者均 `security definer`、固定 `search_path=public, pg_temp`、`revoke PUBLIC`、EXECUTE 只授 `service_role`。
- `0015_cleanup_cron.sql` 与 `purge_rate_counters()` 的创建**顺延到阶段 3（Edge/OSS/Vault 就绪后）**；本阶段新增 0014 内容工作流，0015 不创建。
- 已安装 0001–0012 的 dev 通过 `supabase/manual/003_account_workflows.sql` 单事务追加 0013；该脚本只含 0013 + `tests/003_account_workflow_checks.sql`，预检函数不存在，成功才 COMMIT，不并入/重跑初始安装器。

**引用关系与建表顺序**：`profiles.avatar_attachment_id → attachments.id`（0009 后置添加）与 `attachments.owner_id → profiles.id`（0005）构成**双向引用**，无法在同一张 `CREATE TABLE` 里同时声明；按上表顺序执行即可：先建 `profiles`（不含头像列）→ 其余表 → 建 `attachments` → 再用 `ALTER TABLE profiles ADD COLUMN avatar_attachment_id ... REFERENCES attachments(id)` 补外键。`attachments.post_id` / `comments.post_id` 指向已存在的 `posts`，不构成环。

**删除副作用（必须写清，业务层不得只靠级联）**：

| 删除对象 | 数据库级联 | 业务层必须做的事 |
| --- | --- | --- |
| `attachments` 行（管理员删附件/替换头像） | `profiles.avatar_attachment_id` 置 `NULL`（`on delete set null`） | 先置 `deleting` → 删 OSS 对象 → 结算 `used`，成功后才删行 |
| `posts` 行（删草稿/管理员删帖） | 其 `attachments`、`comments` 级联删除；`posts` 行消失 | **先**处理该帖附件（逐对象删除 + 配额回退），**再**删帖；数据库触发器在仍有非 `deleted` 附件时拒绝删除，禁止靠级联丢对象键 |
| `profiles` 行（注销） | 其 `posts`/`comments`/`attachments` 级联删除；`profile_private` 级联 | 账号进入 `deleting` → 逐对象删 OSS → 全部附件 `deleted` → 成功后删 `auth.users`（触发级联）；数据库触发器在仍有非 `deleted` 附件时拒绝删除；失败保留 `deleting` 与对象键以便重试 |

### 7.3 `profiles`（公开资料）

| 字段 | 类型 | 规格 / 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | PK，`references auth.users(id) on delete cascade` | 与 Auth 用户同 ID |
| `status` | `text` | not null default `'pending'`；`in ('pending','approved','rejected','disabled','deleting')` | 账号状态机见 9.1；`deleting` 为注销中（等同停用且只待删除） |
| `nickname` | `text` | 可空；`char_length between 2 and 24`；`status='approved'` 时不得为空（申请时填写，获批后公开） | 公开昵称，唯一性见索引 |
| `bio` | `text` | 可空；`char_length <= 200` | 公开简介 |
| `direction` | `text` | 可空；`char_length <= 40` | 方向自由文本（如「电源 / PCB」），不做枚举 |
| `homepage_url` | `text` | 可空；必须以 `https://` 开头（`~ '^https://'`） | 公开作品主页；禁止 `javascript:` 等 |
| `avatar_attachment_id` | `uuid` | 可空；`references attachments(id) on delete set null`（0009 添加） | 头像附件，必须为 `kind='avatar'` 且 `ready`；该不变量由 upload-complete 事务与唯一索引保证，外键本身只校验引用 |
| `quota_bytes_used` | `bigint` | not null default 0；`>= 0` | 已占用字节（不含预留） |
| `quota_reserved_bytes` | `bigint` | not null default 0；`>= 0` | 上传中预留字节 |
| `approved_at` | `timestamptz` | 可空；`status='approved'` 时必须非空 | 审批时间 |
| `created_at` / `updated_at` | `timestamptz` | not null default `now()`；`updated_at` 由触发器维护 | — |

表级 CHECK（必须）：

- `profiles_status_approved_fields`：`status <> 'approved' or (nickname is not null and approved_at is not null)`
- `profiles_quota_cap`：`quota_bytes_used + quota_reserved_bytes <= 524288000`（500 MiB 硬上限，数据库兜底）
- `profiles_homepage_scheme`：`homepage_url is null or homepage_url ~ '^https://'`

索引（必须）：

- `profiles_nickname_ci`：`unique (lower(nickname)) where status = 'approved'`
- `profiles_status_created`：`(status, created_at desc)`（管理面板待审批列表）
- `profiles_homepage` 不建（不做外链抓取、不做全文搜索）

> `is_admin` **不得**作为 `profiles` 字段存在；管理员身份只来自服务端 `app_metadata`（见 7.9）。

### 7.4 `profile_private`（私密，仅本人与管理员可见）

| 字段 | 类型 | 规格 / 约束 | 说明 |
| --- | --- | --- | --- |
| `user_id` | `uuid` | PK，`references auth.users(id) on delete cascade` | 1:1 |
| `real_name` | `text` | not null；`char_length between 2 and 40` | 真实姓名，**不得**公开 |
| `student_id` | `text` | not null；`~ '^[A-Za-z0-9]{4,20}$'` | 学号，**不得**公开 |
| `apply_note` | `text` | 可空；`char_length <= 500` | 申请备注 |
| `contact` | `text` | 可空；`char_length <= 120` | 联系方式（用于线下转交重置链接） |
| `created_at` / `updated_at` | `timestamptz` | not null default `now()` | — |

约束：

- 写入只经 `account-apply` / 管理员函数（服务端），客户端**没有** insert/update 权限（见 8.5）。
- 私密字段**不得**出现在任何公开视图、公开 API 选择列表、审计 `metadata`、错误 `message`、日志。

### 7.5 `posts`（四种内容统一表）

| 字段 | 类型 | 规格 / 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | PK default `gen_random_uuid()` | 用于 `#/p/<id>` |
| `author_id` | `uuid` | not null；`references profiles(id) on delete cascade` | 作者 |
| `type` | `text` | not null；`in ('board','driver','route','site')` | 四种内容 |
| `title` | `text` | not null；`char_length between 4 and 80` | 标题 |
| `summary` | `text` | 可空；`char_length <= 300` | 摘要（列表展示） |
| `details` | `jsonb` | not null default `'{}'`；`jsonb_typeof(details) = 'object'`；`pg_column_size(details) <= 8192` | 类型详情，契约见 7.7 |
| `status` | `text` | not null default `'draft'`；`in ('draft','published','hidden')` | **不得**出现 `pending/reviewing` |
| `is_featured` | `boolean` | not null default `false` | 社区精选（不回写 `data/links.js`） |
| `published_at` | `timestamptz` | 可空 | 首次发布/重新发布时间 |
| `created_at` / `updated_at` | `timestamptz` | not null default `now()` | — |

表级 CHECK（必须）：

- `posts_published_at_required`：`status <> 'published' or published_at is not null`
- `posts_featured_requires_published`：`is_featured = false or status = 'published'`
- `posts_details_object`：`jsonb_typeof(details) = 'object' and pg_column_size(details) <= 8192`

索引（必须）：

- `posts_feed`：`(published_at desc) where status = 'published'`
- `posts_feed_type`：`(type, published_at desc) where status = 'published'`
- `posts_featured`：`(published_at desc) where status = 'published' and is_featured`
- `posts_author`：`(author_id, updated_at desc)`

### 7.6 `attachments`（附件元数据）

| 字段 | 类型 | 规格 / 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | PK default `gen_random_uuid()` | 对外只暴露 id，不暴露对象键给列表页 |
| `owner_id` | `uuid` | not null；`references profiles(id) on delete cascade` | 计配额主体 |
| `post_id` | `uuid` | 可空；`references posts(id) on delete cascade` | 头像必须为空 |
| `kind` | `text` | not null；`in ('post_file','avatar')` | 两类 |
| `object_key` | `text` | not null、unique；`~ '^u/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg\|jpeg\|png\|webp\|pdf\|zip)$'`；且 `split_part(object_key,'/',2) = owner_id::text` | 服务端生成 `u/<owner_uuid>/<attachment_uuid>.<ext>`；禁止客户端传入可写键 |
| `file_name` | `text` | not null；`char_length between 1 and 200`；`file_name !~ '[/\\\\]'` | 原始文件名（仅展示/下载名） |
| `mime_type` | `text` | not null；`in ('image/jpeg','image/png','image/webp','application/pdf','application/zip')` | 以服务端判定为准 |
| `size_bytes` | `bigint` | not null；`between 1 and 52428800` | 50 MiB 单文件硬上限 |
| `quota_settled` | `boolean` | not null default `false` | `true` = 该附件 `size_bytes` 已计入 `profiles.quota_bytes_used`（删除结算时**只**对 `true` 扣一次）；`false` = 从未计入（`failed`/未完成上传） |
| `status` | `text` | not null default `'reserved'`；`in ('reserved','uploading','verifying','ready','failed','deleting','deleted')` | 状态机见 9.3；第一版无 `uploaded` 过渡态 |
| `upload_expires_at` | `timestamptz` | 可空 | reservation 超时时间（默认 +20 分钟） |
| `declared_sha256` | `text` | 可空；`~ '^[0-9a-f]{64}$'` | **仅记录**，服务端不复核，不作为安全依据 |
| `created_at` / `updated_at` | `timestamptz` | not null default `now()` | — |

表级 CHECK（必须）：

- `attachments_kind_post`：`(kind = 'avatar' and post_id is null) or (kind = 'post_file' and post_id is not null)`
- `attachments_object_key_owner`：`split_part(object_key,'/',1) = 'u' and split_part(object_key,'/',2) = owner_id::text`（对象键第一段必须等于 owner_id）
- `attachments_avatar_size`：`kind <> 'avatar' or size_bytes <= 2097152`（头像 2 MiB）
- `attachments_ext_matches_mime`：`object_key` 后缀与 `mime_type` 一致（jpg/jpeg↔image/jpeg，png↔image/png，webp↔image/webp，pdf↔application/pdf，zip↔application/zip）
- `attachments_settled_flag`：`quota_settled = false or status in ('ready','deleting')`（只有“已计入且未扣回”的行才可为 true，防止失败的/已删的行被误扣）

索引（必须）：

- `attachments_one_ready_avatar`：`unique (owner_id) where kind = 'avatar' and status = 'ready'`（只约束“可见头像”；`reserved/uploading/verifying/deleting/failed` 不参与，避免替换头像时被旧行卡住）
- `attachments_post_ready`：`(post_id, created_at) where status = 'ready'`
- `attachments_owner_status`：`(owner_id, status)`
- `attachments_cleanup`：`(status, upload_expires_at)`（含 `reserved`/`uploading`）
- `attachments_deleting`：`(status, updated_at)`（`deleting`/`failed` 重试）

> 头像替换的并发规则见 11.2 第 3 步：同一事务内先锁 `profiles` 行，把旧头像置 `deleting`，再置新头像 `ready`，最后写 `profiles.avatar_attachment_id`；唯一索引只在 `ready` 上生效，因此不会与 `deleting` 的旧行冲突。
>
> `kind='avatar'` 且 `status='ready'` 的不变量由 `upload-complete` / `commit_upload` 事务与 `attachments_one_ready_avatar` 唯一索引保证；`profiles.avatar_attachment_id` 外键只保证引用存在。`deleted` 行可在删帖/注销时级联清除；`deleting` 且 `quota_settled=true` 的行必须先完成对象删除与配额结算，之后才可被删除。
>
> `posts` / `profiles` 的 BEFORE DELETE 防误删触发器（`prevent_unsafe_post_delete` / `prevent_unsafe_profile_delete`）在相关附件仍有 `status <> 'deleted'` 时抛 `STATE_CONFLICT`，防止级联丢 `object_key`；正常情况下 `post-delete` / `account-delete` 先把全部附件处理为 `deleted`，触发器不会阻断收尾。

### 7.7 四种 `posts.details` 契约（服务端白名单校验）

通用规则（所有类型）：

- `details` 必须是 JSON 对象；**只允许**本节列出的键，出现未知键 → `VALIDATION_FAILED`。
- 所有字符串必须是 UTF-8 纯文本，禁止 HTML；长度按 `char_length` 计。
- 所有外链必须以 `https://` 开头；每类最多 10 个链接。
- 可选 `cover_attachment_id`（`uuid`）：封面图；必须属于同一 `post_id`、`kind='post_file'`、`mime_type` 为图片、`status='ready'`。
- `details` 总大小 ≤ 8 KB（数据库 CHECK 兜底）。

| 类型 | 必填键 | 可选键 | 校验要点 |
| --- | --- | --- | --- |
| `board`（板卡/硬件项目） | `function_desc`（≤300） | `main_chip`（≤40）、`board_size`（≤40）、`design_notes`（≤300）、`repo_url`（https）、`tags`（≤8 项，每项 ≤20） | 硬件项目描述；工程文件必须走 ZIP 附件，不嵌外部直链源码 |
| `driver`（驱动/固件/程序） | `platform`（≤40）、`features`（1–10 项，每项 ≤60） | `language`（≤20）、`build_note`（≤300）、`repo_url`（https）、`tags`（≤8 项，每项 ≤20） | 不托管可执行文件；源码/工程统一 ZIP；发布/编辑时 **必须有 repo_url 或本帖 ready ZIP** |
| `route`（学习路线） | `difficulty`（`beginner`/`intermediate`/`advanced`）、`stages`（2–20 项，每项 ≤80） | `weeks`（1–52 整数）、`prereq`（≤200）、`resource_urls`（≤10 个 https）、`tags`（≤8 项） | 阶段为文本列表，不做嵌套结构 |
| `site`（好网站卡片） | `site_name`（≤60）、`site_url`（https）、`why`（≤300） | `tags`（≤8 项，每项 ≤20）、`cover_attachment_id` | **不抓取**外链 favicon/标题/截图；所有展示信息由作者填写 |

> `site` 类型不自动探测外链内容（避免 SSRF、版权与不可控请求）；只做 URL 语法与 https 校验。

### 7.8 `comments`（平铺评论）

| 字段 | 类型 | 规格 / 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | PK default `gen_random_uuid()` | — |
| `post_id` | `uuid` | not null；`references posts(id) on delete cascade` | — |
| `author_id` | `uuid` | not null；`references profiles(id) on delete cascade` | — |
| `body` | `text` | not null；`char_length between 1 and 2000` | 纯文本，禁止 HTML/富文本 |
| `status` | `text` | not null default `'published'`；`in ('published','hidden')` | 无「审核中」 |
| `created_at` / `updated_at` | `timestamptz` | not null default `now()` | 不做评论编辑，`updated_at` 仅管理隐藏时变化 |

索引（必须）：`comments_post`：`(post_id, created_at) where status = 'published'`；`comments_author`：`(author_id, created_at desc)`。

### 7.9 管理员身份的来源（安全硬要求）

- 管理员身份**只**来自 Auth 用户的 `app_metadata`（服务端可写、用户不可自改），例如 `app_metadata: {"role": "admin"}`。
- 数据库判定函数 `is_admin()`（`security definer`）从 `auth.jwt() -> 'app_metadata' ->> 'role'` 读取并比较；**不得**读取 `user_metadata`、请求体、URL 参数或前端 `is_admin` 标记。
- 管理员账号由用户在自己的 Supabase 项目里用一次性的服务端操作设置（控制台或管理 API），该操作**不写入仓库**；不在任何前端代码里出现「设为管理员」的入口。
- **首个管理员一次性种子（避免零管理员死锁）**：在任何人能审批之前，由项目所有者用**一次性受控操作**完成，脚本与凭据不入库、不进前端、不写日志：
  1. 用 Auth Admin API（service role，控制台或本机一次性脚本）创建首个 Auth 用户，并设置 `app_metadata.role='admin'`（**不得**用 `user_metadata`）；
  2. 同一操作中写 `profiles(id, status='approved', nickname, approved_at=now())` 与 `profile_private`（真名/学号等必要项）；
  3. 若已存在该用户的 `account-apply`（`pending`）行，也可把它**一次**置为 `approved` 并补 `approved_at` 与昵称；
  4. 完成后以该账号登录，能经 `admin-read` 读到自身即视为种子成功；此后**只能**经 `admin-review` 审批新成员，前端**无任何提权入口**。
  - 若管理员数意外归零，只能重跑同一一次性流程恢复，不能在页面自助恢复。
  - 可使用 `supabase/manual/002_bootstrap_first_admin.sql` 作为一次性 SQL Editor 模板：只允许“当前没有任何 approved 管理员”时执行；校验 Auth 用户存在；设置 `raw_app_meta_data.role='admin'`；upsert `profiles`/`profile_private`；写一条 `account_approve` 审计；任何失败整体回滚。模板不写密码/session token、不创建 function、不改其他管理员。
- **每个管理端点的实时校验顺序（缺一不可）**：① JWT 有效且未过期 → ② Auth 用户仍存在（`auth.users` 可查） → ③ `app_metadata.role='admin'` → ④ 对应 `profiles.status='approved'`（停用/注销立即失效，不能只信 JWT 里的旧声明） → ⑤ 再执行。Edge 的 `requireAdmin()` 做前四步；0013 的 `admin_review()` 在事务内**再独立复核一次**（不允许只信 Edge 传入的 actor uid）。
- service role 会绕过 RLS，所以**函数内校验是唯一防线**，不得依赖 RLS；`is_admin()` 仅作数据库侧兜底判定（**当前不用于任何 RLS 策略**），管理访问统一经 `admin-read` / `admin-review` / `admin-moderate` 等服务端函数；`profile_private` 不建管理员 RLS 策略，只有 `admin-read` 能读。
- **最后一名管理员保护**：任何 reject、停用、注销、降级操作前，必须在**同一数据库事务**内统计「`app_metadata.role='admin'` 且 `profiles.status='approved'`」剩余人数；若 ≤1 则拒绝（`FORBIDDEN`）。**唯一管理员不得 reject 自己**。0013 的 `admin_review()` 用事务级全局 advisory lock 串行化所有审批，并在锁内读取 `auth.users.raw_app_meta_data` + `profiles` 计数；不通过 Auth Admin API 列表或多次 PostgREST 写操作实现。未来 `account-delete` / 管理员降级必须先复用同一全局锁和事务计数。
- `admin_review()` 的状态更新、`posts` 隐藏副作用与 `admin_actions` 审计写入在同一事务；任一失败整体回滚，不允许出现「状态已变但审计缺失」。

### 7.10 `admin_actions`（审计，append-only）

| 字段 | 类型 | 规格 / 约束 |
| --- | --- | --- |
| `id` | `bigint` | `generated always as identity`，PK |
| `actor_user_id` | `uuid` | 可空；`references auth.users(id) on delete set null` |
| `action` | `text` | not null；`in ('account_approve','account_reject','account_disable','account_enable','account_delete','password_reset_link','post_hide','post_restore','post_feature','post_unfeature','post_delete','comment_hide','comment_restore','comment_delete','attachment_delete','cleanup_run')` |
| `target_type` | `text` | not null；`in ('profile','post','comment','attachment','system')` |
| `target_id` | `uuid` | not null（`system` 用一次运行 UUID） |
| `reason` | `text` | 可空；`char_length <= 500` |
| `request_id` | `text` | 可空；`char_length <= 64` |
| `metadata` | `jsonb` | not null default `'{}'`；`pg_column_size <= 4096`；**禁止**私密字段与令牌 |
| `created_at` | `timestamptz` | not null default `now()` |

索引：`(target_type, target_id, created_at desc)`、`(actor_user_id, created_at desc)`、`(action, created_at desc)`。无 UPDATE/DELETE 授权。

约束与读取：

- `reason`（≤500 字）与 `metadata` **禁止**写真实姓名、学号、联系方式、令牌、签名 URL、文件内容；原因只写行为类别与必要上下文（如「违规内容」「重复提交」「批量清理」）。
- 不设 `quota_adjust` 动作：配额只经附件删除/上传流程自然变化，**不提供**管理员直接改数字的入口（如需例外，另行立项并补审计动作）。
- 审计读取只经 `admin-read`（服务端函数，管理员鉴权 + 字段白名单 + 分页 ≤200 条/次），不直接对客户端开放 `admin_actions` 表。

### 7.11 `rate_counters`（限流计数）

| 字段 | 类型 | 规格 / 约束 |
| --- | --- | --- |
| `key` | `text` | not null；`char_length <= 120`；形如 `<rule>:<dimension>` |
| `window_start` | `timestamptz` | not null（窗口起点，按秒/分钟/小时/天对齐） |
| `count` | `int` | not null default 0；`>= 0` |

主键 `(key, window_start)`；索引 `(window_start)` 供清理。原子递增函数 `consume_rate_limit(p_key text, p_limit int, p_window_seconds int)`（`security definer`，只授 `service_role`）：

- **首次命中必须从 1 开始**：`insert into rate_counters(key, window_start, count) values (p_key, w, 1)`；否则会出现「第 1 次就被判超限」或「允许多 1 次」的 off-by-one。
- **冲突路径**：`on conflict (key, window_start) do update set count = rate_counters.count + 1 where rate_counters.count < p_limit returning count`；`WHERE` 不成立时语句不更新、`RETURNING` 无行 → 函数返回超限。语义为「恰好允许 `p_limit` 次，第 `p_limit+1` 次拒绝」。
- 并发依赖主键冲突串行化；同一窗口并发请求不会超过上限（实施时用 2 个并发请求实测，见 18.4 H9）。
- 清理：由 0015 任务执行 `delete from rate_counters where window_start < now() - interval '30 days'`（0015 顺延到阶段 3）；计数不用于审计、不做长期保留。

**IP 维度不落原文**（匿名下载等限流）：

- 窗口键由 Edge Function 计算：`key = '<rule>:ip:' || hex(hmac_sha256(RATE_LIMIT_SALT, ip))[0..32]`（截取 16 字节十六进制即可），再调用 `consume_rate_limit`。
- `RATE_LIMIT_SALT` 为 32 字节以上随机值，只存 Supabase Edge secrets：不进仓库、不进数据库、不写日志；轮换记录进私有运维记录，轮换最多让当前窗口重新计数。
- 原始 IP 只在函数内存中用于计算键；**不入库、不写日志**（日志只记 `request_id` 与结果码）。

### 7.12 安全要求（函数、搜索路径与 EXECUTE 矩阵）

- 所有 `security definer` 函数**必须** `set search_path = public, pg_temp`（或 `extensions, public, pg_temp`，按依赖），并显式 schema 限定对象。
- 所有函数在创建后**必须** `revoke all on function ... from public`（含默认 PUBLIC 执行权），再按下方矩阵 `grant execute`；**禁止** `grant execute ... to public`。
- `is_approved_member()` / `is_admin()` / `can_read_public_content()` 只读取 `auth.uid()`、`auth.jwt()`、`auth.role()`，不接收调用方传入的 user id，`stable`，返回 `boolean`。
- `is_approved_member()` 必须 `security definer` 且由表属主拥有：它要查询 `profiles.status`，若以调用者权限执行会触发 `profiles` 的 RLS 递归；函数内只返回布尔，不外泄行数据。
- `profiles`、`profile_private`、`posts`、`attachments`、`comments` 全部 `enable row level security`；`admin_actions`、`rate_counters` 同样开启 RLS 且**不建**任何 anon/authenticated 策略（默认拒绝）。
- 表属主仍归 `postgres`；service role 用于函数内部事务，**只**在 Edge Function 服务端环境使用。
- 不使用 `security definer` 视图暴露私密字段；不建含 `profile_private` 的视图。

| 函数 | `security definer` | `search_path` | `anon` | `authenticated` | `service_role` |
| --- | --- | --- | --- | --- | --- |
| `is_approved_member()` | 是 | `public, pg_temp` | 执行 | 执行 | 执行 |
| `is_admin()` | 是 | `public, pg_temp` | 执行 | 执行 | 执行 |
| `can_read_public_content()` | 是 | `public, pg_temp` | 执行 | 执行 | 执行 |
| `get_my_quota()` | 是 | `public, pg_temp` | 不授 | **执行** | 执行 |
| `reserve_upload()` / `commit_upload()` / `release_upload()` | 是 | `public, pg_temp` | 不授 | 不授 | 执行 |
| `consume_rate_limit()` | 是 | `public, pg_temp` | 不授 | 不授 | 执行 |
| `account_apply()` / `admin_review()`（0013） | 是 | `public, pg_temp` | 不授 | 不授 | 执行 |
| `post_mutation()` / `post_update_published()` / `comment_create()` / `admin_moderate()`（0014） | 是 | `public, pg_temp` | 不授 | 不授 | 执行 |
| `prevent_unsafe_post_delete()` / `prevent_unsafe_profile_delete()` | 否（`security invoker`，仅触发器调用） | `public, pg_temp` | 不授 | 不授 | 不授（触发器调用不需要 EXECUTE） |
| `purge_rate_counters()`（0015 调用，顺延至阶段 3） | 是 | `public, pg_temp` | 不授 | 不授 | 执行 |

说明：

- 三个布尔判定函数给 `anon` 执行是**有意**的：RLS 策略里多个策略以 OR 组合，匿名访问时也可能求值到它们；它们只返回布尔、不返回行数据，不构成泄露。但三者内部**不得**把查询结果写入日志或错误信息。
- `get_my_quota()` 只按 `auth.uid()` 返回本人 `{used, reserved, limit}`；`auth.uid() is null` 时返回空结果并让调用方得 `UNAUTHENTICATED`。客户端拿不到 `quota_bytes_used`/`quota_reserved_bytes` 列（8.5 未授权）。
- 配额写函数与限流函数只授 `service_role`：客户端无法直接改计数或预留额度，只能经 Edge Function；`get_my_quota()` 例外，另授 `authenticated` 读本人配额。

#### 7.12.1 数据库函数签名与返回形状（v1.1.4 固定）

| 函数 | 参数 | 返回 |
| --- | --- | --- |
| `get_my_quota()` | 无 | `table (used bigint, reserved bigint, "limit" bigint)`；`auth.uid()` 为空或无 profiles 行时返回 0 行 |
| `reserve_upload()` | `p_owner_id uuid, p_post_id uuid, p_kind text, p_object_key text, p_file_name text, p_mime_type text, p_size_bytes bigint, p_declared_sha256 text default null` | `jsonb`：`{attachment: <attachments 行>, quota: {used, reserved, limit}}` |
| `commit_upload()` | `p_attachment_id uuid, p_owner_id uuid` | `jsonb`：`{attachment: <attachments 行>, quota: {used, reserved, limit}, replaced_avatar_ids: [uuid...]}` |
| `release_upload()` | `p_attachment_id uuid, p_owner_id uuid, p_target_status text default 'failed'` | `jsonb`：`{attachment: <attachments 行>, quota: {used, reserved, limit}}`；`p_target_status ∈ failed / deleting / deleted` |
| `account_apply()` | `p_user_id uuid, p_nickname text, p_real_name text, p_student_id text, p_apply_note text default null, p_contact text default null, p_apply_note_provided boolean default false, p_contact_provided boolean default false` | `jsonb`：`{status: "pending" \| "approved"}`；错误用固定 token 异常（`VALIDATION_FAILED` / `ACCOUNT_DISABLED` / `ACCOUNT_DELETING` / `NOT_FOUND` / `INTERNAL`） |
| `admin_review()` | `p_actor_id uuid, p_target_user_id uuid, p_decision text, p_reason text default null, p_request_id text default null` | `jsonb`：`{status: "approved" \| "rejected" \| "disabled"}`；错误 token 含 `FORBIDDEN` / `VALIDATION_FAILED` / `NOT_FOUND` / `STATE_CONFLICT` / `INTERNAL` |
| `post_mutation()` | `p_actor_id uuid, p_post_id uuid, p_action text` | `jsonb`：publish `{status:"published",published_at}` / withdraw `{status:"draft"}`；错误 token 含 `FORBIDDEN`/`NOT_FOUND`/`STATE_CONFLICT`/`VALIDATION_FAILED` |
| `post_update_published()` | `p_actor_id uuid, p_post_id uuid, p_title text, p_summary text, p_details jsonb, p_attachment_ids uuid[] default '{}'` | `jsonb`：`{status:"published",updated_at}`；附件关联变化 `STATE_CONFLICT`；错误 token 同上 |
| `comment_create()` | `p_actor_id uuid, p_post_id uuid, p_body text` | `jsonb`：`{comment:{id,created_at}}`；仅 published 且作者 approved |
| `admin_moderate()` | `p_actor_id uuid, p_target_type text, p_target_id uuid, p_action text, p_reason text default null, p_request_id text default null` | `jsonb`：`{status}`；action 仅 hide/restore/feature/unfeature；target_type 仅 post/comment |

- `commit_upload()` 锁 `profiles` 后要求 `status='approved'`；`disabled` / `deleting` 账号不能完成上传或换头像。清理/释放走 `release_upload()`，不受 approved 限制，保证注销与停用仍可收尾。
- 重签：Edge 读取同一 `attachment_id` 行（`status='uploading'` 且未超时）重新生成 PostPolicy，**不**再次调用 `reserve_upload()`，不重复预留。
- `release_upload()` 同时承担 `deleting → deleted` 的删除结算（扣 `used` 与置 `deleted` 同一事务），因为契约只保留 reserve/commit/release 三个配额函数；Edge 先以 `p_target_status='deleting'` 标记 `ready → deleting`，再删 OSS 对象，成功后以 `p_target_status='deleted'` 结算；`failed → deleted` 不扣 `used`。
- `account_apply()` 先校验 `auth.users` 存在，再在用户级 advisory xact lock 内锁 `profiles` 行，按无 profile/pending/rejected/approved 分支原子写 `profiles` + `profile_private`；`approved` 只改昵称/备注/联系方式，真名/学号不同即 `VALIDATION_FAILED`，绝不降级。`p_apply_note_provided`/`p_contact_provided` 对**所有状态**生效：false 保留已有值（无已有行为 null），true 才覆盖为传入值（空串归一为 null，即显式清空）；Edge 由请求体键是否存在生成。`approved` 不应把本函数当作通用昵称编辑接口；后续资料编辑走独立流程/预填私密字段。
- `admin_review()` 先取事务级全局 advisory xact lock，再独立校验 actor 的 Auth 用户、`raw_app_meta_data.role='admin'`、actor `profiles.status='approved'`，锁目标 profile 行；在锁内完成状态机、`posts` 隐藏副作用与 `admin_actions` 审计，任何失败整体回滚。最后管理员计数在同一事务内从 `auth.users` + `profiles` 统计，不使用 Auth Admin API 列表。
- 两函数失败时用固定错误码 token 作为异常 message；Edge 的 `dbRpc()` 只把已知 token 映射为统一错误码，其他数据库错误统一 `UPSTREAM_ERROR`，不向客户端回显 SQL/details。
- 上述签名是 Edge 阶段的实现契约；变更必须先更新本节并登记第 20 节。

---

## 8. 权限矩阵与 RLS 规格

### 8.1 账号角色

| 角色 | 判定 | 说明 |
| --- | --- | --- |
| 匿名 | 无 JWT | 只读公开内容（这是公开站点的默认读者） |
| 待审批 `pending` | 有 JWT，`profiles.status='pending'` | 只能看自己的申请状态；**没有额外公开读权限**，可退出后匿名浏览 |
| 已拒绝 `rejected` | 同上 | 只读自己的申请状态；不可写；可重新提交申请（回 `pending`） |
| 已停用 `disabled` | 同上 | 不可读写；已发布内容被隐藏（见 9.1）；不能建/改/删草稿、不能删评论 |
| 注销中 `deleting` | 同上 | 等同停用且不可恢复，仅等待对象删除与账号删除 |
| 获批本人 `approved(self)` | `status='approved'` 且 `auth.uid()=id` | 可建/改草稿、删除草稿（经函数）、发布/撤回（经函数）、评论、改允许的公开字段、上传附件 |
| 获批他人 `approved(other)` | 同上但不是本人 | 只读公开内容 |
| 管理员 `admin` | `app_metadata.role='admin'` **且** 本人 `profiles.status='approved'` | 管理读经 `admin-read`，管理写经对应函数；不建管理员 RLS 策略 |

> **阅读语义（统一口径）**：公开内容对**匿名**开放；已登录但未获批（待审/被拒/停用/注销中）的账号**不会**因此获得额外公开读权限。这不是“保密功能”，只是“登录态不授予特权”：未获批成员可以退出登录，以匿名身份正常浏览公开内容。第 3 节流程、第 8.2 矩阵和 8.4 的 `can_read_public_content()` 都按这一口径。

### 8.2 权限矩阵（读）

| 对象 | 匿名 | 待审 | 已拒 | 停用 | 删除中 | 获批本人 | 获批他人 | 管理员（经函数） |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 已发布 posts（列表/详情） | 可读 | 不可 | 不可 | 不可 | 不可 | 可读 | 可读 | 可读 |
| 草稿/隐藏 posts | 不可 | 不可 | 不可 | 不可 | 不可 | 本人全部 | 不可 | 经 `admin-read` |
| 已发布评论（作者获批） | 可读 | 不可 | 不可 | 不可 | 不可 | 可读 | 可读 | 可读 |
| 已停用作者的评论 | 不可 | 不可 | 不可 | 不可 | 不可 | 不可 | 不可 | 经 `admin-read` |
| 隐藏评论 | 不可 | 不可 | 不可 | 不可 | 不可 | 仅自己 | 不可 | 经 `admin-read` |
| 获批成员公开资料 | 可读 | 不可 | 不可 | 不可 | 不可 | 可读 | 可读 | 可读 |
| 非获批/停用成员资料 | 不可 | 仅自己 | 仅自己 | 仅自己 | 仅自己 | 不可 | 不可 | 经 `admin-read` |
| `profile_private`（真名/学号/备注/联系方式） | 不可 | 仅自己 | 仅自己 | 仅自己 | 仅自己 | 仅自己 | 不可 | 经 `admin-read`（字段白名单） |
| 附件元数据（已发布帖的文件 / 获批成员的头像） | 可读 | 不可 | 不可 | 不可 | 不可 | 可读 | 可读 | 可读 |
| 附件元数据（本人草稿附件） | 不可 | 不可 | 不可 | 不可 | 不可 | 可读（本人） | 不可 | 经 `admin-read` |
| 附件对象本体（OSS） | 仅签名 URL | 不可 | 不可 | 不可 | 不可 | 签名 URL | 签名 URL | 签名 URL |
| 配额用量 | 不可 | 本人经 `get_my_quota` | 同左 | 同左 | 同左 | 本人 | 不可 | 经 `admin-read` |
| 审计记录 | 不可 | 不可 | 不可 | 不可 | 不可 | 不可 | 不可 | 经 `admin-read` |

说明：

- 「不可」= RLS/函数拒绝；页面显示相应提示（等审批/联系管理员），不作为保密承诺。
- **停用后本人草稿也不可见**（`posts_select_own` 要求 `is_approved_member()`）：启用后才恢复可见；停用期间如需保留资料，由管理员经 `admin-read` 导出。
- **已发布内容额外要求作者仍 `approved`**（8.4 策略）：即使某次状态迁移漏改 `posts.status`，停用/被拒/注销中作者的内容也不会公开，属于第二节防线。
- 头像可见性与签名下载都随 owner 状态：owner 非 `approved` 时元数据不可见、下载 `NOT_FOUND`（见 14.5）。

### 8.3 权限矩阵（写）

| 操作 | 匿名 | 待审 | 已拒 | 停用/删除中 | 获批本人 | 获批他人 | 管理员 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 注册 | 允许（Auth） | — | — | — | — | — | — |
| 提交/修改申请 | 不可 | 经 `account-apply` 覆盖 | 经 `account-apply` 重交（→ `pending`） | 拒绝（`ACCOUNT_DISABLED`/`ACCOUNT_DELETING`） | 不可改学号/真名 | 不可 | 不可（只审批） |
| 修改公开资料（昵称/简介/方向/主页） | 不可 | 不可 | 不可 | 不可 | 经 RLS 列权限 | 不可 | 不可 |
| 设置/替换头像 | 不可 | 不可 | 不可 | 不可 | 经 `upload-init` + `upload-complete` | 不可 | 不可 |
| 建草稿 / 改草稿 | 不可 | 不可 | 不可 | 不可 | 经 RLS（仅 `draft`） | 不可 | 不可 |
| 删除草稿 | 不可 | 不可 | 不可 | 不可 | 经 `post-delete`（先清附件） | 不可 | 经 `admin-moderate` |
| 发布 / 撤回 / 已发布编辑 | 不可 | 不可 | 不可 | 不可 | 经对应函数 | 不可 | 不可 |
| 隐藏 / 恢复 / 精选 / 删除任意内容 | 不可 | 不可 | 不可 | 不可 | 不可 | 不可 | 经 `admin-moderate` |
| 写评论 | 不可 | 不可 | 不可 | 不可 | 经 `comment-create`（仅公开可见帖） | 不可 | 不可 |
| 删自己的评论 | 不可 | 不可 | 不可 | 不可 | 经 RLS（需仍获批） | 不可 | 经 `admin-moderate` |
| 上传 / 删除附件 | 不可 | 不可 | 不可 | 不可 | 经上传/编辑/删除流程 | 不可 | 经函数 |
| 修改配额 | 不可 | 不可 | 不可 | 不可 | 不可 | 不可 | 不可（无直接改数字入口） |
| 审批账号 / 密码重置 / 注销 / 管理读 | 不可 | 不可 | 不可 | 不可 | 不可 | 不可 | 经对应函数 |

### 8.4 RLS 策略清单（命名与条件）

> 所有策略写在 `0010_rls_policies.sql`；下表为验收依据，实施时逐条对照。**管理员不建 RLS 策略**：管理读经 `admin-read`（服务端 service role + 字段白名单），管理写经函数，避免两条读路径和私密表暴露面。

| 表 | 策略名 | 命令 | 条件（`using` / `with check`） |
| --- | --- | --- | --- |
| `profiles` | `profiles_select_public` | SELECT | `status = 'approved' and nickname is not null and can_read_public_content()` |
| `profiles` | `profiles_select_self` | SELECT | `id = auth.uid()` |
| `profiles` | `profiles_update_self` | UPDATE | using `id = auth.uid() and is_approved_member()`；with check `id = auth.uid()`（可改列受 8.5 限制） |
| `profile_private` | `private_select_self` | SELECT | `user_id = auth.uid()` |
| `posts` | `posts_select_published` | SELECT | `status = 'published' and can_read_public_content() and exists (select 1 from profiles au where au.id = author_id and au.status = 'approved')` |
| `posts` | `posts_select_own` | SELECT | `author_id = auth.uid() and is_approved_member()` |
| `posts` | `posts_insert_draft` | INSERT | with check `author_id = auth.uid() and status = 'draft' and is_approved_member()` |
| `posts` | `posts_update_draft` | UPDATE | using `author_id = auth.uid() and status = 'draft' and is_approved_member()`；with check `author_id = auth.uid() and status = 'draft'` |
| `attachments` | `attachments_select_public` | SELECT | `status = 'ready' and can_read_public_content() and ((kind = 'post_file' and exists (select 1 from posts p where p.id = post_id and p.status = 'published')) or (kind = 'avatar' and exists (select 1 from profiles pr where pr.id = owner_id and pr.status = 'approved')))` |
| `attachments` | `attachments_select_own` | SELECT | `owner_id = auth.uid() and is_approved_member()` |
| `comments` | `comments_select_published` | SELECT | `status = 'published' and can_read_public_content() and exists (select 1 from posts p where p.id = post_id and p.status = 'published') and exists (select 1 from profiles au where au.id = author_id and au.status = 'approved')` |
| `comments` | `comments_select_own` | SELECT | `author_id = auth.uid() and is_approved_member()` |
| `comments` | `comments_delete_own` | DELETE | `author_id = auth.uid() and is_approved_member()` |
| `admin_actions` | —（无策略） | — | 默认拒绝；仅 service role |
| `rate_counters` | —（无策略） | — | 默认拒绝；仅 service role |

**注意**：

- `posts` **不建** DELETE 策略；`attachments`、`comments` 不建 INSERT/UPDATE 策略（写经函数）；`profile_private` 不建写策略。客户端没有删除帖子的直接能力。
- 策略里的 `exists (select ... from posts)` 依赖 `posts` 的 RLS，不会递归回 `attachments`（避免无限递归）；`comments_select_published` 额外关联 `profiles` 判断作者仍获批，作者停用后评论自动不可见，不需要批量改数据。
- 评论作者停用后，作者本人也不能再删评论（`comments_delete_own` 要求 `is_approved_member()`）；如需删除由管理员经 `admin-moderate`。

**读者判定**：`can_read_public_content()` 定义为 `auth.role() = 'anon' or is_approved_member()`——匿名（`anon`）可读公开内容；已登录但待审/被拒/停用/注销中的账号即使持有有效 JWT 也读不到公开内容，与 8.1/8.2 一致。

### 8.5 列权限（`0011_grants.sql`）

先 `revoke all on <table> from anon, authenticated;` 再按需授权，保证默认最小权限。

| 表 | `anon` | `authenticated` |
| --- | --- | --- |
| `profiles` | `select (id, nickname, avatar_attachment_id, bio, direction, homepage_url, status, created_at)` | 同上 + `update (nickname, bio, direction, homepage_url)` |
| `profile_private` | 无 | `select (user_id, real_name, student_id, apply_note, contact, created_at, updated_at)`（RLS 仅本人；管理员不靠此表读） |
| `posts` | `select (id, author_id, type, title, summary, details, status, is_featured, published_at, created_at, updated_at)` | 同上 + `insert (author_id, type, title, summary, details, status)` + `update (title, summary, details)`（**无** `delete`） |
| `attachments` | `select (id, owner_id, post_id, kind, file_name, mime_type, size_bytes, status, created_at)` | 同上（**无** insert/update/delete） |
| `comments` | `select (id, post_id, author_id, body, status, created_at)` | 同上 + `delete`（**无** insert；创建经函数） |
| `admin_actions` | 无 | 无 |
| `rate_counters` | 无 | 无 |

- `quota_bytes_used` / `quota_reserved_bytes` **不授权**给任何客户端角色；配额经 `rpc/get_my_quota` 返回本人数据。
- `posts.status` / `published_at` / `is_featured`、`profiles.status` / `avatar_attachment_id`、`attachments.*` 均**不可**由客户端直接改。
- `posts` 的 UPDATE 授权列不含 `status`：客户端无法把草稿直接改成 `published`/`hidden`，状态迁移只能经函数。

**service_role（v1.1.2 显式授权，不依赖项目默认权限）**：

- `profiles` / `profile_private` / `posts` / `attachments` / `comments` / `rate_counters` 六表显式 `select, insert, update, delete`；函数内部事务由 definer 属主执行，不依赖这些授权。
- `admin_actions` 对 `service_role` 也 **append-only**：只 `grant select, insert`，显式撤销 `update/delete`（`revoke all` 后重授），并单独授予 `admin_actions_id_seq` 的 `usage, select`。
- anon/authenticated 仍无审计/限流表权限；管理读仍只经 `admin-read` 服务端函数。

### 8.6 客户端可直接执行的写操作（全部经 RLS/列权限限制）

1. `insert into posts`（仅 `status='draft'`、`author_id=self`、本人获批）。
2. `update posts set title, summary, details`（仅自己且 `status='draft'`；**不能**改 `status`）。
3. `update profiles set nickname, bio, direction, homepage_url`（仅自己且已获批）。
4. `delete from comments`（仅自己且仍获批）。
5. 其余写操作一律经 Edge Function；**客户端没有** `delete from posts` 权限，草稿删除必须走 `post-delete`（见 11.6）。

---

## 9. 状态机

### 9.1 账号

```text
（注册）→ pending ──批准──► approved ──停用──► disabled ──启用──► approved
              │  ▲                │
              │  └──重交（rejected 可重新申请）── rejected ◄──拒绝──┘
              └──拒绝──► rejected
任意已登录、非 deleting 的账号 ──注销──► deleting ──对象全部删除成功──► deleted
deleting ──对象删除失败──► 保持 deleting（保留对象键重试；不可恢复使用）
```

| 迁移 | 触发者 | 前置 | 副作用 |
| --- | --- | --- | --- |
| → `pending` | 用户注册 / `rejected` 重交（`account-apply`） | 邮箱账号存在 | 该登录态无额外读权限（公开内容可退出后匿名读）；重交只允许 `pending`/`rejected`，**不允许**把 `approved` 降回 `pending` |
| → `approved` | 管理员（`admin-review`） | **仅 `pending`**；申请资料完整（真名/学号非空、昵称非空且未被占用） | 写 `approved_at`；昵称进入公开资料。首个管理员不走此路径，见 7.9 种子流程 |
| → `rejected` | 管理员 | **仅 `pending`**；有原因（建议必填）；唯一管理员不得 reject 自己；已获批成员只能 `disable`，不得 reject | 保留申请记录；不可写；可重交 |
| → `disabled` | 管理员 | 有原因；**不得停用最后一名管理员** | 立即失去读写；已发布内容置 `hidden` 并取消精选；评论因作者状态自动不可见（8.4）；草稿也不可见 |
| → `approved`（启用） | 管理员 | 有原因 | 草稿恢复可见；被隐藏的已发布内容**不**自动恢复，需逐条恢复 |
| → `deleting` | 本人 / 管理员 | 二次确认；不得删除最后一名管理员 | 立即等同停用且不可恢复：内容隐藏、附件置 `deleting`；**保留** `attachments.object_key` 供逐删重试；不删 `auth.users` |
| `deleting` → `deleted` | `account-delete` / 清理任务 | **所有**该成员 OSS 对象删除成功（失败则留在 `deleting` 重试） | 删除 `auth.users`（级联 `profiles`/`profile_private`/`posts`/`comments`/`attachments`）；写 `admin_actions(account_delete)` |

> 停用即不可见：避免「已停用成员的内容仍公开」与「停用后仍能编辑」的歧义。注销不是「先删库再删对象」，否则对象键丢失、OSS 残留无法定位。

### 9.2 内容

```text
draft ──发布(post-mutation)──► published ──管理员隐藏──► hidden ──恢复──► published
  ▲                              │                                     
  └──────本人撤回(post-mutation)──┘                                     
draft ──本人删除(post-delete)──► （先附件 deleting → 删对象 → 配额回退 → 删行）
published/hidden ──管理员删除(admin-moderate)──► （同一闭环）
published ──本人编辑(post-update-published)──► published（附件差异校验+结算）
```

| 迁移 | 触发者 | 前置 | 冲突处理 |
| --- | --- | --- | --- |
| `draft → published` | 本人 | 标题/类型详情合法；作者 `approved`；附件全为 `ready` 且属于本帖 | 已 `published` → 幂等 200；`hidden` → `STATE_CONFLICT` |
| `published → draft`（撤回） | 本人 | 是作者 | 已是 `draft` → 幂等 200；`hidden` → `STATE_CONFLICT`；**撤回同时 `is_featured=false`** |
| `published → hidden` | 管理员 | 有原因 | 已 `hidden` → 幂等 200；同时 `is_featured=false` |
| `hidden → published` | 管理员 | 有原因 | 恢复不改 `published_at`（保留首次发布时间） |
| `published ↔ is_featured` | 管理员 | 仅 `published` | 隐藏时自动取消精选（CHECK 兜底） |
| `draft` 删除 | 本人（**仅经 `post-delete`**） | 作者 `approved`、是本人 | 已不存在 → 幂等 200；`ready`/`failed`/`deleting` 附件全部处理为 `deleted` 后才删行；进行中上传 → 先取消或 `STATE_CONFLICT` |
| 任意内容删除 | 管理员（`admin-moderate`） | 有原因 | 同 11.6 闭环：全部附件终态后才删行，禁止级联丢对象键 |
| `published` 编辑 | 本人（**经 `post-update-published`**） | 作者 `approved`、是作者、内容未隐藏 | `hidden`/非本人 → `STATE_CONFLICT`/`FORBIDDEN`；`attachment_ids` 必须逐个满足“本人 owner + 属于本帖 + `kind='post_file'` + `ready`”，否则 `VALIDATION_FAILED`（见 11.6） |

### 9.3 附件

```text
reserved ──init 成功预留──► uploading ──complete 条件更新取得核验权──► verifying ──核验通过──► ready
    │                          │                                        │
    │                          ├─ 核验失败 ─► failed ──清理──► deleted   └─ 重复 complete ─► 已 ready 幂等返回
    │                          └─ 超时/取消 ─► failed
    └─ 超时（未上传）──────────► failed
ready ──删除（本人/管理员/替换）──► deleting ──对象删除成功──► deleted
deleting ──删除失败──► 保持 deleting（重试，上限后告警）
```

| 状态 | 含义 | 是否计已用配额 | 是否计预留 | 是否对外可见 |
| --- | --- | --- | --- | --- |
| `reserved` | 已建记录、未开始上传 | 否（`quota_settled=false`） | 是 | 否 |
| `uploading` | 已下发 PostPolicy | 否（`false`） | 是 | 否 |
| `verifying` | 已取得核验权（状态已从 `uploading` 原子切走），正在 HEAD/Range | 否（`false`） | 是 | 否 |
| `ready` | 核验通过，可下载 | 是（`quota_settled=true`） | 否 | 是（随内容/作者可见性） |
| `failed` | 失败/超时/取消（待清理对象） | 否（`false`，**删除时不扣**） | 否 | 否 |
| `deleting` | 待删对象（对象键必须保留到删除成功） | 保持进入时的值：`true` = 已计入、删除时扣一次；`false` = 从未计入、删除时不扣 | 否 | 否 |
| `deleted` | 已删（结算后 `quota_settled=false`；状态守卫防重复） | 否 | 否 | 否 |

> **配额记账规则**：`uploading → verifying` 必须用条件更新（`where id = ? and status = 'uploading' returning *`）或 `select ... for update` 取得唯一核验权，之后才允许做 `reserved -= size`、`used += size`；核验失败的释放同样带状态守卫。重复/并发 `upload-complete` 只能有一个执行结算，其余走幂等分支，**不得重复扣减或重复计入**。
>
> **头像替换顺序**：锁 `profiles` 行 → 锁相关 `attachments` 行 → 旧头像 `ready → deleting`（**保留** `quota_settled=true`，旧头像仍计入 `used`）→ 新头像 `verifying → ready`（`reserved -= new_size`、`used += new_size`、`quota_settled=true`）→ 写 `profiles.avatar_attachment_id` → 提交后删旧 OSS 对象 → 再按下面的删除不变量扣旧配额并置 `deleted`。唯一索引只约束 `status='ready'`，旧行 `deleting` 不阻塞新行 `ready`；替换期间旧头像（≤2 MiB）仍占配额，若总量卡在边缘会短暂 `QUOTA_EXCEEDED`，属预期。
>
> **删除/清理的配额不变量（必须按此实现）**：`used` 只对 `quota_settled=true` 的附件在**切换为 `deleted` 的同一事务**内扣一次：
> 1. 进入 `deleting` 时保留 `quota_settled` 原值（从 `ready` 来的是 `true`；从 `failed`/未完成来的是 `false`）。
> 2. 对象删除成功（404 视为已删）后，同一事务：`select size_bytes, quota_settled from attachments where id = ? and status = 'deleting' for update`；
>    - 若 `quota_settled = true`：`update profiles set quota_bytes_used = quota_bytes_used - size where id = owner and quota_bytes_used >= size returning quota_bytes_used`（无返回 → 整个事务回滚并报 `INTERNAL` + 审计，**不得**留下“对象已删、配额未扣”的不一致）；
>    - 若 `quota_settled = false`：不扣配额。
> 3. 随后 `update attachments set status='deleted', quota_settled=false where id = ? and status = 'deleting' returning id`；已 `deleted` → 幂等跳过。
> 4. 任何情况下不得把「扣减」与「置 deleted」拆成两个事务，也不得对 `quota_settled=true` 的行重复扣减（行锁 + 状态条件 + 标志位三重保证）；`failed` 行删除时一律走 `false` 分支。
>
> **v1.1.2 补充**：
> - 第一版状态枚举移除无人产生/处理的 `uploaded` 死角；`reserved → uploading → verifying → ready`（或 `failed`）是唯一上传路径，`cleanup-uploads` 也只处理 `reserved/uploading/verifying/failed/deleting`。
> - `commit_upload()` 在锁 `profiles` 后要求 `status='approved'`；停用/注销中的账号不能完成上传或替换头像，但 `release_upload()` 仍可清理其预留/已删对象。
> - 全部附件进入 `deleted` 后，`deleted` 行可随 `posts`/`profiles` 级联清除，不再承诺永久保留；`posts`/`profiles` 的 BEFORE DELETE 触发器会在仍有非 `deleted` 附件时抛 `STATE_CONFLICT`，作为防误删兜底。

### 9.4 评论

```text
published ──管理员隐藏──► hidden ──恢复──► published
published/hidden ──本人删除（需仍获批）──► （行删除）
作者停用/注销中 ──（不写数据）──► 公开不可见（由 profiles.status 过滤自动生效）
```

评论无编辑、无审核中状态。作者停用后其评论自动从公开页消失；管理员仍经 `admin-read` 可见并可显式隐藏/删除。

---

## 10. Auth 注册审批与密码找回（无 SMTP）

### 10.1 注册

- 使用 Supabase Auth 邮箱+密码；**实施时必须关闭**「Confirm email」（否则普通成员收不到确认邮件，且内置邮件服务只对项目成员邮箱可用）。
- 关闭确认后 `signUp` 即返回会话；但账号处于 `pending`：该登录态**不获得社区读权限**（公开内容可退出后匿名浏览）；前端进入「申请状态页」。
- 前端必须校验密码最小长度（建议 8 位）与邮箱格式；服务端由 Supabase 强制。
- 同一邮箱重复注册由 Auth 返回既有用户/错误，前端按「请直接登录或走管理员找回」提示，不泄露该邮箱是否已注册的额外信息（行为以 Auth 实际响应为准，实施时验证）。

### 10.2 申请提交（`account-apply`）

- 必填：`nickname`（2–24 字，公开，唯一）、`real_name`、`student_id`；可选：`apply_note`、`contact`。
- 函数在一个事务里按**当前状态**分支，禁止无脑 upsert：

| 当前状态 | 允许 | 结果 |
| --- | --- | --- |
| 无 `profiles` 行 | 提交 | `insert profiles(status='pending')` + `insert profile_private`；备注/联系方式省略时为 null |
| `pending` | 覆盖申请 | 更新昵称/真名/学号；`apply_note`/`contact` 省略时保留原值，显式传入才覆盖/清空；状态仍 `pending` |
| `rejected` | 重新申请 | 同上，并置 `pending`（清空旧的拒绝展示状态） |
| `approved` | 只允许改昵称/备注/联系方式 | **绝不**把 `status` 改回 `pending`；改真名/学号需管理员操作；`apply_note`/`contact` 省略时保留 |
| `disabled` | 拒绝 | `ACCOUNT_DISABLED` |
| `deleting` | 拒绝 | `ACCOUNT_DELETING` |

- 实现要点：Edge `account-apply` 只做 JWT/输入/限流/CORS，然后**一次**调用 `public.account_apply()`（0013 事务 RPC）；DB 函数在用户级 advisory xact lock 内按当前状态分支，同事务写 `profiles` + `profile_private`，禁止无脑 upsert，禁止把 `approved` 降回 `pending`。无 profile、pending、rejected 的昵称/真名/学号覆盖与 approved 的只读真名/学号都在函数内完成；`apply_note`/`contact` 在**所有状态**都由 `p_apply_note_provided`/`p_contact_provided` 控制：false 保留已有值，true 才覆盖为传入值（空串归一为 null，即显式清空）。任何校验失败由异常回滚，无部分写入。
- **`approved` 的资料编辑边界**：`account-apply` 不是通用昵称编辑接口。后续“我的资料”编辑应走独立流程/端点，且需要预填或单独校验真名/学号等私密字段；不能让用户把 `account-apply` 当作只改昵称的日常入口，也不能通过它绕过管理员改真名/学号。
- **状态页更新安全**：pending/rejected 更新或重交前，前端必须先成功读取本人 `profile_private` 并完成预填；读取失败或关键字段缺失时**不得渲染提交表单**，应提供重试，防止用空值覆盖旧备注/联系方式。首次登录可与 profile **并行**发起本人 private 自读；approved 必须忽略 private 结果，不得因 private 失败显示页面错误或渲染表单，也不得持久化 private 值。
- 限流见 11.7。

### 10.3 审批

- **首个管理员**由 7.9 的「一次性种子流程」建立；之后**只能**经本端点审批，前端无提权入口。
- Edge `admin-review` 仍先做管理员四重实时校验，然后**一次**调用 `public.admin_review()`（0013 事务 RPC）；DB 在事务级全局 advisory xact lock 内再独立校验 actor，并完成状态机、`posts` 副作用与 `admin_actions` 审计。任何失败整体回滚。
- 管理员经 `admin-read` 取待审批列表（真名/学号/备注/联系方式/申请时间，字段白名单），**不**直接查 `profile_private` 表（该表无管理员 RLS 策略）。
- 批准：前置为真名/学号非空、昵称非空且未被其他获批成员占用；`profiles.status='approved'`、`approved_at=now()`；若昵称冲突返回 `VALIDATION_FAILED`（提示管理员让成员换昵称）。**只允许把 `pending` 置为 `approved`**。
- 拒绝：**仅适用于 `pending`**；`status='rejected'`，原因写 `admin_actions.reason`（前端只展示通用说明，不公开给他人）。已获批成员**不得**走 reject（否则是 `approved→rejected` 旁路），只能 `disable`；唯一管理员**不得** reject 自己。
- 停用：`status='disabled'`，同一事务把该成员 `published` 内容置 `hidden`、取消精选；恢复启用不自动恢复内容。
- 启用：仅 `disabled → approved`；`reason` 必填并写入审计；不自动恢复被隐藏的已发布内容。
- **`reason` 校验**：Edge `validateAdminReviewInput` 对 `reject`/`disable`/`enable` 先 trim 后要求非空；`approve` 可省略。RPC 对实际动作同样要求；重复同结果请求也应携带非空 `reason`，仍返回 200 且不重复写审计。
- **最后一名管理员保护**：任何 reject / 停用 / 注销 / 降级前，在同一事务内、持有全局管理员锁时统计剩余 approved 管理员，≤1 则拒绝（`FORBIDDEN`）。管理员停用或拒绝自己同样受此约束；0013 当前覆盖 `admin_review`，未来注销/降级端点必须复用同一全局锁。
- 幂等：重复批准/拒绝/停用/启用同一结果返回 200 + 当前状态，不重复写审计；反向/旁路迁移返回 `STATE_CONFLICT`。
- **管理 UI 本地更新**：`admin-review` 成功返回后，前端用返回的 status 从当前待审列表移除该行并更新计数/空态，**不得**为刷新列表再发一次 `admin-read`；`STATE_CONFLICT` 等失败才重新拉取，失败不得本地移除已处理项。手动「刷新列表」保留。
- **管理首载并行与安全 guard**：仅当 session `app_metadata.role=admin` 前置通过时，前端可同时启动管理员 `profiles` 校验与 `admin-read pending_applications`；profile 未 approved 或 admin-read 失败均必须 guard，不得展示列表/详情。非 admin 不得发管理请求。后端 admin-read/admin-review 仍是真正权限边界，不得因并行/缓存绕过。
- **详情缓存**：`application_detail` 可按 `user_id` 缓存在**当前管理页/当前管理员会话内存**，首次仍请求，重复打开不得重复请求；审批/拒绝后清除对应项，手动刷新/退出/换用户/离开管理路由清空。私密字段不得写入 localStorage/sessionStorage 或跨会话持久化。
- **手动刷新**：保留旧列表并显示局部刷新状态；失败不得清空已读列表/详情，显示局部错误与重试；不得整屏 loading 或清空已读内容。

### 10.4 密码找回（人工）

- **不配置 SMTP**，**不提供**自助「忘记密码」邮件流程；UI 必须写明「请联系管理员重置」。
- 管理员通过服务端生成一次性恢复链接（Auth Admin `generateLink({type:'recovery'})` 一类能力，实施时按官方 API 落地），**只返回给管理员界面一次性展示**：
  - 不写入数据库、不写入审计 `metadata`、不写入日志；
  - 管理员通过线下渠道转交成员；链接有效期与一次性由 Supabase 控制，实施时实测确认。
- 备选（弱）：管理员直接设置临时密码并要求成员登录后修改——仅在前者不可用时使用，且必须记录 `password_reset_link` 审计（只记目标用户与时间）。
- 文档与 UI **不得**出现「已发送重置邮件」之类不实描述。

### 10.5 会话与登出

- 前端使用 supabase-js 默认会话持久化（localStorage）；登出清空本地会话。登出后前端回到匿名态，公开内容照常可读。
- 账号被停用后，已签发 JWT 在过期前仍有效（Supabase 默认行为），因此**必须**在服务端函数与 RLS 判定里实时校验 `profiles.status`（`is_approved_member()`），不能只依赖 JWT 内的角色声明；管理员端点还要额外实时校验管理员本人 `profiles.status='approved'`（7.9）。
- **同用户会话事件不得清空页面**：supabase-js 2.119.2 在页面重新可见时会为有效会话再次广播 `SIGNED_IN`；前端对同 user 的 `SIGNED_IN`/`TOKEN_REFRESHED`/`USER_UPDATED`/`INITIAL_SESSION` 只能静默更新 session（必要时更新 nav），**不得**重路由、清空 `adminRows`、关闭详情/dialog 或重开“正在校验管理员状态”全屏 loading。只有真正登录/换用户/`SIGNED_OUT` 才重置；`SIGNED_OUT` 必须关闭管理态并跳登录。此约束不缓存管理员权限，后端仍每次实时鉴权。

---

### 10.6 无 OSS 内容工作流（0014 本阶段）

- 本阶段新增 `post_mutation(publish/withdraw)`、`post_update_published`、`comment_create`、`admin_moderate` 四个事务 RPC；均 `security definer`、`search_path=public, pg_temp`、EXECUTE 仅 `service_role`，内部复核 Auth 用户/profile approved，admin 另复核 `raw_app_meta_data.role='admin'`。
- `post_mutation`：本人 approved；draft→published（published_at 写入）或 published→draft（published_at 清空，且 `is_featured=false`）；hidden→draft/发布一律 `STATE_CONFLICT`；发布前校验标题/摘要/类型 details/driver repo 或 ready ZIP；无人工预审。
- `post_update_published`：本人 approved 且帖子 published；严格校验字段/details；`attachment_ids` 必须属于本帖/本人/`post_file`/`ready`；**有未删除附件且关联变化时返回 `STATE_CONFLICT`**，不删对象、不丢对象键。
- `comment_create`：本人 approved；目标 post 当前 published、作者 approved；body 1–2000 纯文本；直接 published，无嵌套、无审核中。
- `admin_moderate`：本阶段仅 hide/restore/feature/unfeature，target post/comment；reason 必填；实时 admin 四重校验，状态与 `admin_actions` 同事务；hide post 自动取消精选，restore 不自动精选。未实现 delete/attachment/OSS/cleanup；cleanup 顺延 0015。
- 数据迁移：`0014_content_workflows.sql`、`tests/004_content_workflow_checks.sql`、`manual/004_content_workflows.sql`；本阶段 SQL/目录/部署已按 E-07 执行，**真实发布/评论/审批业务仍未调用**，真实业务 HTTP 需后续验证。

### 10.7 本阶段部署顺序

1. 在已安装 0001–0013 的 dev 运行 `supabase/manual/004_content_workflows.sql`（单事务，预检 0014 函数不存在）。
2. 成功后部署四个函数：`post-mutation`、`post-update-published`、`comment-create`、`admin-moderate`，保持 `verify_jwt=true`。
3. 不得部署 post-delete/upload/attachment/cleanup 相关端点；不得执行 OSS 操作。

---

## 11. 附件上传、核验、配额与清理

### 11.1 允许类型与限制

| 项 | 规则 |
| --- | --- |
| 允许 MIME | `image/jpeg`、`image/png`、`image/webp`、`application/pdf`、`application/zip`（扩展名 jpg/jpeg/png/webp/pdf/zip） |
| 单文件上限 | 50 MiB（`52428800` 字节），数据库 + 函数双重校验 |
| 成员总配额 | 500 MiB（`524288000` 字节），含头像；数据库 CHECK 兜底 + 行锁事务 |
| 头像 | 额外限 2 MiB（`2097152` 字节）：**第一版技术默认值**，计入 500 MiB 总配额；`kind='avatar'`；每人至多 1 个有效头像 |
| 禁止 | 视频、可执行文件（exe/msi/bat/cmd/apk/dmg 等）、HTML、SVG（防脚本）、Office 文档（第一版不收；如需另开决策） |
| 工程类内容 | 原理图/PCB/Gerber/源码**统一打成 ZIP**；不接受散装工程文件 |

**单位约定**：产品文案写「50MB / 500MB」，实现按 1024 进制（50 MiB = 52,428,800 字节；500 MiB = 524,288,000 字节；头像 2 MiB = 2,097,152 字节），与项目既有 `size` 的 1024 进制口径一致。

### 11.2 上传链路（四步）

1. **`upload-init`**（服务端）
   - 校验 JWT、`profiles.status='approved'`、内容归属（`post.author_id=auth.uid()`，post 状态 `draft`/`published`，或头像无 post）。
   - 校验 `file_name`（去路径、长度）、`mime_type` 白名单、`size_bytes` 范围（>0、≤50MiB、头像 ≤2MiB）。
   - 限流（11.7）。
   - 服务端生成对象键：`u/<uid>/<uuid4>.<ext>`，`ext` 由 `mime_type` 推导，**不信任**客户端扩展名。
   - 单事务：`insert attachments(status='reserved', upload_expires_at=now()+20min)` → `select profiles ... for update` → 校验 `used + reserved + size <= 500MiB` → `reserved += size` → `status='uploading'`。
   - 生成 OSS PostPolicy（约 5 分钟有效，锁 `key`、`Content-Type`、`content-length-range [size,size]`），返回 `{attachment_id, object_key, upload:{url, fields}, expires_at}`。
   - 配额不足：`QUOTA_EXCEEDED`（409），**不建** reservation。
   - 重签：允许携带同一 `attachment_id` 重新调用（状态 `uploading` 且未超时）只换新 policy，不重复预留。实现为 Edge **读取**该附件行并重签，**不**再次调用 `reserve_upload()`。

2. **浏览器直传 OSS**（不经服务端）
   - `POST multipart/form-data` 到 bucket 域名；字段来自 `upload.fields`。
   - 新 UUID 键天然不可猜；是否支持 `x-oss-forbid-overwrite` 需实测（未验证），第一版依赖键唯一 + 服务端键生成。
   - 失败（网络/4xx/5xx）：提示重试；policy 过期则回到 `upload-init` 重签。

3. **`upload-complete`**（服务端核验）
   - 校验 JWT + 归属 + **owner `profiles.status='approved'`**；停用/注销中的账号不能完成结算或替换头像（`commit_upload()` 在锁 profiles 后再次校验，防止状态在核验期间变化）。
   - **先取得核验权**（防并发重复结算）：`update attachments set status='verifying' where id = ? and owner_id = auth.uid() and status = 'uploading' returning *`；若 0 行：已是 `ready` → 幂等返回 200；`verifying` → `STATE_CONFLICT`（另一请求处理中）；其他 → `STATE_CONFLICT`/`NOT_FOUND`。
   - `HEAD` 对象取 `Content-Length`；必须**精确等于** `size_bytes`，否则删除对象 → `release_upload()`（带状态守卫）→ `failed` → `UPLOAD_VERIFY_FAILED`。
   - `Range GET` 校验头部特征（11.3）；ZIP 额外读尾部窗口校验 EOCD；不符 → 删除对象 → 释放预留 → `FILE_TYPE_UNSUPPORTED`/`UPLOAD_VERIFY_FAILED`。
   - 通过：单事务锁 `profiles` 行与相关 `attachments` 行，置 `ready`、`quota_settled=true`、`reserved -= size`、`used += size`；头像按 9.3 的顺序替换（旧头像先 `deleting`，最后写 `profiles.avatar_attachment_id`）。
   - 幂等：已 `ready` 重复调用返回同一结果（200），不重复扣配额。

4. **`upload-cancel` / 清理**
   - 主动取消：删除对象（404 忽略）→ 释放预留 → `deleted`。
   - `cleanup-uploads`：超时 `reserved/uploading`（`upload_expires_at < now()-1h`）→ 删对象、释放预留、`failed`；`failed/deleting` → 删对象后 `deleted`；`verifying` 卡死 >30 分钟按失败处理；`deleting` 的对象键**必须保留到删除成功**；每轮结果写 `admin_actions(action='cleanup_run', target_type='system')`。

### 11.3 Magic bytes 核验（第一版）

| 类型 | 头部/尾部特征 | 校验方式 |
| --- | --- | --- |
| JPEG | `FF D8 FF` | `Range: bytes=0-15` 前 3 字节 |
| PNG | `89 50 4E 47 0D 0A 1A 0A` | 前 8 字节 |
| WebP | `52 49 46 46 .... 57 45 42 50`（RIFF…WEBP） | 前 12 字节 |
| PDF | `%PDF-`（`25 50 44 46 2D`） | **在前 1024 字节内**查找（允许前导空白/BOM 等合法变体），不只看首 5 字节 |
| ZIP | `50 4B 03 04` 或 `50 4B 05 06`（空包） | 前 4 字节 + **尾部窗口 65,558 字节**（64 KiB 注释上限 65,535 + 22 字节 EOCD，`Range: bytes=-65558`）内查找经典 EOCD `50 4B 05 06`；ZIP64 文件同样以经典 EOCD 结尾，若个别工具缺失，则接受 ZIP64 EOCD 记录 `50 4B 06 06` 或定位器 `50 4B 06 07`。找不到 → 失败 |

**ZIP 校验边界（必须写清）**：

- 64 KiB 是 ZIP 注释的最大长度（65,535 字节），加上固定 22 字节 EOCD，故尾部窗口取 **65,558 字节**（`bytes=-65558`）；**说明**：个别工具会写出非标准尾部，第一版直接按不支持处理（拒绝），不尝试猜测。
- ZIP64 以尾部经典 EOCD 为主判定；分卷、加密、自解压 ZIP 的头部可能不是 `50 4B 03 04`，第一版按不支持处理。
- 合法用例（带注释 ZIP、ZIP64、前导空白/注释的 PDF）必须通过，见 18.3 C15；绝不能因为 EOCD 窗口太小把正常文件判失败。

**必须如实说明**：magic bytes 只证明文件头/尾与声明类型基本一致，**不能证明内容安全**；攻击者可构造头合法、内容恶意的 PDF/ZIP；第一版**不解压、不执行、不深度扫描**。

### 11.4 为什么不做 ZIP 深度扫描（如实限制）

- 50 MiB ZIP 在 Edge Function 内完整解压需数百 MB 内存与较长 CPU 时间，超出免费计划函数资源与超时预算，且高并发时不可控。
- 递归解压会引入 zip bomb（压缩比炸弹）、路径穿越、嵌套 ZIP、加密 ZIP 等额外风险，第一版无隔离沙箱可承担。
- 因此：**不承诺**「ZIP 已扫描无恶意」；下载页与文档必须写明「附件由成员上传，请自行判断来源与安全性」；管理员只能**事后**隐藏/删除。
- 未来可选（未启用、未计价入预算）：阿里云 OSS 恶意文件检测（官方价目约 10 元/万次）、外部扫描服务；启用需单独立项。

### 11.5 配额

- 上限：每成员 500 MiB（含头像），头像单个 ≤2 MiB。
- 计量口径：`used` 只含 `quota_settled=true` 的 `ready` 附件（头像替换期间旧头像仍计入，直到对象删除完成）；`failed`/`deleted` 一律不计；`reserved` 只含上传中的预留。
- 实现：`profiles.quota_bytes_used` + `quota_reserved_bytes`，`select ... for update` 行锁事务；数据库 CHECK 兜底 `used + reserved <= 524288000`。
- 并发：同一成员并发上传多个文件时，行锁串行化预留，超出即 `QUOTA_EXCEEDED`。
- 展示：`rpc/get_my_quota` 返回 `{used, reserved, limit}`；管理面板可看某成员用量（经函数）。
- 不建议**降低**已用配额：删除附件才会回落；管理员如需强制清理，走删除附件流程（不直接改数字）。

### 11.6 删除、附件挂接校验与孤儿清理

**删除草稿的受控闭环（`post-delete`，不得依赖数据库级联）**：

1. 校验：调用者是作者、`profiles.status='approved'`、帖子 `status='draft'`；否则 `FORBIDDEN`/`STATE_CONFLICT`。
2. 列出该帖**全部**附件（不只 `ready`）：若存在 `reserved`/`uploading`/`verifying`，先调用取消逻辑（释放预留 → `failed`）或返回 `STATE_CONFLICT`（提示稍后再删），避免删除后对象仍在写入。
3. 对 `ready` 附件：置 `deleting`（保留 `quota_settled=true`）→ 删除 OSS 对象（404 视为已删）→ 成功后按 9.3 的不变量在**同一事务**内扣一次 `used` 并置 `deleted`（`quota_settled=false`）。
4. 对 `failed` 附件：**不扣配额**（`quota_settled=false`，从未计入）；保留对象键并尝试删除 OSS 对象（404 忽略），成功后置 `deleted`；删除失败则保持 `failed` 供下次重试。
5. 对历史遗留的 `deleting` 附件：按 `quota_settled` 决定是否扣减（`true` 扣一次、`false` 不扣）；删除对象后条件置 `deleted`；已 `deleted` 的行直接跳过（幂等）。**不得**对同一行重复扣减。
6. **所有附件都进入 `deleted`（或该帖本来就无附件）之后**，才执行 `delete from posts where id=? and status='draft'`；任何一步失败：保留 `deleting`/`failed` 与对象键，返回 `UPSTREAM_ERROR`/`UPLOAD_VERIFY_FAILED`，允许重试，**不得**先删帖导致级联丢键。数据库 `posts` BEFORE DELETE 触发器会二次校验：仍有 `status <> 'deleted'` 的附件时直接拒绝（`STATE_CONFLICT`）。
7. 作者自删不写 `admin_actions`（非管理动作）；管理员删除（`admin-moderate` 的 `delete`）走**同一闭环**并写 `admin_actions(post_delete/attachment_delete)`。
8. 重试的 `post-delete` 必须幂等：帖子已不存在 → 200；仍有 `deleting`/`failed` → 继续处理剩余对象；`used` 不得重复扣减。

**已发布内容编辑的附件校验（`post-update-published`）**：

- `attachment_ids` 必须逐项满足：`owner_id = auth.uid()`、`post_id = 本帖`、`kind = 'post_file'`、`status = 'ready'`；任一不满足 → `VALIDATION_FAILED`，禁止把其他成员或其他帖的附件挂到本帖。
- 移除的附件走上面的删除闭环；新增附件只能来自本人已 `ready` 的上传结果。
- `cover_attachment_id` 同样必须属于本帖且为图片。

| 场景 | 处理 |
| --- | --- |
| 作者删草稿 | 见上面的 `post-delete` 闭环 |
| 作者编辑已发布内容移除附件 | `post-update-published` 计算差异，移除项走删除闭环 |
| 管理员删附件/内容 | 同一闭环 + 写 `admin_actions` |
| 上传中断（关页面） | reservation 超时 → 清理任务删除对象、释放预留 |
| 直传成功但未 complete | 超时按孤儿处理（对象删除） |
| 删除失败 | 保持 `deleting`（对象键保留），重试；连续失败超阈值 → 管理员告警（`cleanup_run` 记录失败数量） |
| 账号注销 | 见 3.4 / 9.1：`deleting` 状态 + 对象键保留，全部附件 `deleted` 后才删账号；`profiles` BEFORE DELETE 触发器在仍有非 `deleted` 附件时拒绝删除 |

### 11.7 限流（第一版建议值，实施时可调）

| 动作 | 维度 | 上限 |
| --- | --- | --- |
| `account-apply` | 账号 / IP | 3 次/24h / 5 次/24h |
| `comment-create` | 账号 | 10 次/分钟、100 次/天 |
| `post-mutation` | 账号 | 20 次/小时 |
| `post-update-published` | 账号 | 30 次/小时 |
| `post-delete` / `upload-init` | 账号 | 30 次/小时、200 次/天 |
| `upload-complete` | 账号 | 60 次/小时 |
| `attachment-download-url` | 账号 / 匿名 IP | 60 次/小时 / 20 次/小时 |
| `admin-read` / 管理写端点 | 管理员 | 120 次/小时 |
| `account-delete` | 账号 | 3 次/24h |

IP 维度不落原文：函数内用 `RATE_LIMIT_SALT` 做 HMAC 生成窗口键（规则见 7.11），只把哈希键写入 `rate_counters`；超限返回 `RATE_LIMITED` + `Retry-After`。

---

## 12. API 端点草案与响应约定

> 端点名为草案，实施时可按 supabase-js 调用习惯微调，但**权限判定位置**与**错误码**不得变。

### 12.1 约定

- 基础地址：`https://<project-ref>.supabase.co/functions/v1/<function>`；公开读走 PostgREST。
- 请求头：`Authorization: Bearer <access_token>`（需要登录的端点）、`apikey: <anon key>`、`Content-Type: application/json`；可选 `X-Request-Id`（客户端生成，缺省由函数生成）。
- 成功：`200/201 { "ok": true, "data": {...}, "request_id": "..." }`。
- 失败：`4xx/5xx { "error": { "code": "...", "message": "...", "request_id": "..." } }`；`message` 为简短中文，**不含**栈、SQL、表名细节、签名、AK、私密字段。
- CORS：只允许 Edge secret `COMMUNITY_ALLOWED_ORIGINS` 中精确配置的 origin；生产第三方 origin 必须是 HTTPS；仅当显式列出 `http://127.0.0.1:8123`（或 `http://localhost:8123`）时允许这两个 loopback HTTP dev origin，其他 HTTP/localhost 一律拒绝；不写 `*`，不隐式允许 localhost；`Access-Control-Allow-Headers: authorization, apikey, content-type, x-request-id, x-client-info, x-supabase-api-version`；允许的 `OPTIONS` 直接 204，不允许的 Origin 403 且不回 `Access-Control-Allow-Origin`；无 Origin（服务端/curl）按非浏览器调用处理，不放 CORS 头但可执行。
- **`verify_jwt` 逐函数配置（不能一律 true）**：

| 函数 | `verify_jwt` | 身份来源 |
| --- | --- | --- |
| `attachment-download-url` | `false` | 函数内**可选**读取 `Authorization`：有效 JWT → 按 uid 判定（本人/管理员/获批）；无或无效 JWT → 按匿名判定公开可见性。**原因**：匿名访客必须能下载公开附件，网关级 `verify_jwt=true` 会直接拒绝无令牌请求；同时不得依赖旧版 anon JWT 冒充身份 |
| `cleanup-uploads` | `false` | 只接受 `x-cleanup-token`（值来自 Vault/Edge secret，**常量时间比较**）或有效管理员 JWT；两者都无效 → 401。令牌不进仓库、不进日志 |
| 其余全部函数 | `true` | 必须携带用户 JWT；函数内再实时查 `profiles.status` 与 `app_metadata`，**不信任** body 里的 user id |

- 函数内权限判定永远以数据库状态为准（`profiles.status`、资源归属），JWT 只用于确定“是谁”。

### 12.2 端点清单

| # | 方法 / 路径 | 认证 | 请求要点 | 成功响应 | 幂等/冲突 |
| --- | --- | --- | --- | --- | --- |
| 1 | `POST /account-apply` | 用户 JWT（pending/rejected 可） | `{nickname, real_name, student_id, apply_note?, contact?}` | `{status:"pending"}` | `pending` 覆盖；`rejected` 重交→`pending`；`approved` **不得**降级（改学号 → `VALIDATION_FAILED`）；`disabled` → `ACCOUNT_DISABLED`；`deleting` → `ACCOUNT_DELETING` |
| 2 | `POST /comment-create` | 获批成员 JWT | `{post_id, body}` | `{comment:{id,created_at}}` | 仅 `published` 且**当前公开可见**的帖（作者获批、未隐藏）；否则 `FORBIDDEN`/`STATE_CONFLICT`；非幂等 |
| 3 | `POST /post-mutation` | 获批作者 JWT | `{post_id, action}`，action ∈ publish / withdraw | publish `{status:"published", published_at}`；withdraw `{status:"draft"}` | 已目标状态 → 200 幂等；隐藏 → `STATE_CONFLICT`；旧 post-publish/post-withdraw 名称合并到此端点 |
| 4 | （合并入 #3） | — | — | — | 本阶段不单独提供 post-publish/post-withdraw |
| 5 | `POST /post-update-published` | 获批作者 JWT | `{post_id, title, summary, details, attachment_ids[]}` | `{status:"published", updated_at}` | 非幂等（覆盖式）；附件必须本人 owner + 本帖 + `post_file` + `ready`，否则 `VALIDATION_FAILED`；`hidden`/非本人 → `STATE_CONFLICT`/`FORBIDDEN` |
| 6 | `POST /post-delete` | 获批作者 JWT | `{post_id}` | `{status:"deleted", removed_objects:n}` | 仅本人 `draft`；按 11.6 处理 `ready`/`failed`/`deleting` 全部附件，全部 `deleted` 后才删行；重试幂等（帖子已不存在 → 200）；进行中上传 → `STATE_CONFLICT` |
| 7 | `POST /upload-init` | 获批成员 JWT | `{kind, post_id?, file_name, mime_type, size_bytes, attachment_id?(重签)}` | `{attachment_id, object_key, upload:{url,fields}, expires_at}` | 重签幂等（不重复预留）；配额不足 → `QUOTA_EXCEEDED` |
| 8 | `POST /upload-complete` | 附件所有者 JWT | `{attachment_id}` | `{status:"ready", size_bytes, mime_type}` | 先条件更新取核验权；**幂等**（已 ready 返回同结果）；并发另一请求 → `STATE_CONFLICT` |
| 9 | `POST /upload-cancel` | 附件所有者 JWT | `{attachment_id}` | `{status:"deleted"}` | 幂等 |
| 10 | `POST /attachment-download-url` | **匿名可调用**（`verify_jwt=false`，可选身份） | `{attachment_id}` | `{url, expires_at, filename, content_type, disposition}` | 只读；不可见 → `NOT_FOUND`（不区分不存在/无权限，防枚举）；匿名按 7.11 的 IP-HMAC 限流 |
| 11 | `POST /admin-read` | 管理员 JWT（实时校 status） | `{action, ...}`，`action` ∈ pending_applications / application_detail / audit / member_quota / hidden_content | 按 action 返回白名单字段；`application_detail` 含真名/学号/备注/联系方式 | 只读；非管理员 → `FORBIDDEN`；每次最多 200 条 |
| 12 | `POST /admin-review` | 管理员 JWT（实时校 status） | `{target_user_id, decision, reason}`，`decision` ∈ approve / reject / disable / enable | `{status}` | 重复批准同一结果 → 200 幂等；昵称冲突 → `VALIDATION_FAILED`；`reject` 仅 `pending`（approved → `STATE_CONFLICT`，改走 disable）；唯一管理员 reject 自己 / 最后一名管理员 → `FORBIDDEN` |
| 13 | `POST /admin-moderate` | 管理员 JWT（实时校 status） | `{target_type, target_id, action, reason}`，**本阶段** target_type ∈ post / comment，action ∈ hide / restore / feature / unfeature | `{status}` | 重复隐藏/恢复/精选 → 200 幂等；不实现 delete/attachment/OSS |
| 14 | `POST /admin-password-reset` | 管理员 JWT（实时校 status） | `{target_user_id}` | `{link, expires_at}`（仅本次展示） | **不幂等**（每次新链接），不落库不记日志 |
| 15 | `POST /account-delete` | 本人 JWT / 管理员代删 | `{confirm:"DELETE_MY_ACCOUNT"}` 或 `{target_user_id, confirm}` | `{status:"deleting"}` 或 `{status:"deleted"}` | 幂等：`deleting` 继续处理；全部对象删成功才 `deleted`；失败返回 `UPSTREAM_ERROR` 并保留 `deleting`；最后一名管理员 → `FORBIDDEN` |
| 16 | `POST /cleanup-uploads` | `x-cleanup-token` 或管理员 JWT | `{mode}`，`mode` ∈ expired / orphans / all | `{scanned, deleted, failed}` | 幂等（按状态与时间窗收敛） |
| 17 | `POST /rest/v1/rpc/get_my_quota` | 用户 JWT | `{}` | `{used, reserved, limit}` | 只读；只返回本人 |

### 12.2.1 `admin-read` 响应字段白名单与缓存

| action | 返回字段（**仅**这些） | 备注 |
| --- | --- | --- |
| `pending_applications` | `user_id, nickname, status, created_at` | 列表不返回私密字段 |
| `application_detail` | `user_id, nickname, status, created_at, approved_at, real_name, student_id, apply_note, contact` | 仅管理员；不返回邮箱/令牌 |
| `audit` | `id, actor_user_id, action, target_type, target_id, reason, request_id, created_at, metadata` | `metadata` 只含白名单键；分页 ≤200 |
| `member_quota` | `user_id, nickname, status, quota_bytes_used, quota_reserved_bytes, quota_limit` | `quota_limit` 固定 `524288000` |
| `hidden_content` | posts：`id, type, title, status, author_id, is_featured, updated_at`；comments：`id, post_id, author_id, body, status, created_at`；attachments：`id, post_id, kind, file_name, mime_type, size_bytes, status` | 不返回 `object_key` |

- 所有 `admin-read` 响应必须带 `Cache-Control: no-store` 与 `Vary: Authorization`；私密数据不得被浏览器/代理缓存。
- 非管理员：403，响应体仅 `{error:{code,message,request_id}}`，**不含**真名/学号/备注/联系方式/邮箱/对象键。
- 分页 `limit<=200` + `offset`；大批量导出另立项，不做无上限返回。

### 12.3 公开读与客户端直写（PostgREST）

| 用途 | 请求 |
| --- | --- |
| 公开列表 | `GET /rest/v1/posts?select=id,type,title,summary,details,published_at,is_featured,author_id,author:profiles(id,nickname,avatar_attachment_id),comments(id)&status=eq.published&comments.status=eq.published&order=published_at.desc&limit=20&offset=0`（`comments(id)` 仅供列表评论数；响应形状与计数口径见下方「列表评论数」） |
| 我的内容 | `GET /rest/v1/posts?select=id,type,title,summary,details,status,published_at,updated_at&author_id=eq.<self>&order=updated_at.desc`（显式列：前端据此区分草稿/已发布） |
| 内容详情 | `GET /rest/v1/posts?id=eq.<id>&select=id,type,title,summary,details,status,published_at,created_at,attachments(id,kind,file_name,mime_type,size_bytes,status)`（附件策略过滤） |
| 评论 | `GET /rest/v1/comments?post_id=eq.<id>&select=id,body,created_at,author:profiles(id,nickname)&order=created_at.asc` |
| 成员公开资料 | `GET /rest/v1/profiles?id=eq.<id>&select=id,nickname,avatar_attachment_id,bio,direction,homepage_url,status` |
| 建草稿 | `POST /rest/v1/posts`（body 含 `author_id`、`status:"draft"`） |
| 改草稿 | `PATCH /rest/v1/posts?id=eq.<id>&status=eq.draft`（仅 `title`/`summary`/`details`；**不得**带 `status` 字段） |
| 改资料 | `PATCH /rest/v1/profiles?id=eq.<self>`（仅昵称/简介/方向/主页） |
| 删自己评论 | `DELETE /rest/v1/comments?id=eq.<id>&author_id=eq.<self>` |

- **没有** `DELETE /rest/v1/posts` 的客户端路径；删草稿必须调 `post-delete`。
- 分页：公开列表固定 `limit<=50`；第一版不做全文搜索（不建 `tsvector`）。
- 统一使用显式列清单的理由：`profiles` 的配额列未授权、`attachments.object_key` 不得下发；即使某表当前全部列都可见，也按显式列书写，避免未来加列时默认泄露。
- **PostgREST 双向 FK 必须显式 hint**：`profiles` 与 `attachments` 之间有两条外键（`attachments.owner_id`、`profiles.avatar_attachment_id`），自动推断会产生歧义。嵌入时必须写明约束/列 hint，例如 `attachments!attachments_owner_id_fkey(...)` 与 `avatar:attachments!profiles_avatar_attachment_id_fkey(...)`；所有 `select` 仍必须显式列，**禁止** `select=*`。
- `posts` 与 `attachments` 只有 `attachments.post_id` 一条 FK，可从 posts 侧 `attachments(...)` 嵌入；但也必须显式列，且不含 `object_key`。

**列表评论数（v1.2.1 定稿，P3）**：

- **形状**：公开列表按上表带 `comments(id)` 嵌入，并固定带 `comments.status=eq.published`（嵌入筛选只作用于评论行，不影响父行，父行仍由 `status=eq.published` 决定）。
- **计数口径**：评论数 = 响应中该帖 `comments` **数组长度**（归一化字段 `comment_count`，前端随后删除原始嵌入对象，不把嵌入结构交给渲染层）；无嵌入或非数组一律按 0，零评论也显示「0 条评论」。
- **只计公开评论**：显式 `comments.status=eq.published` 叠加既有 RLS（`comments_select_published`），使作者本人可见的隐藏评论**不计入**公开计数；该口径的登录态真实表现**尚未验收**。
- **不得启用的替代方案**：真实 dev 实测 ① 顶层聚合 `comments(id.count())` → `400 PGRST123 Use of aggregate functions is not allowed`（项目未开启 `db-aggregates`）；② 嵌入聚合 `comments(count)` → `401 / 42501 permission denied for table comments`（`anon` 仅列级 SELECT 授权）。因此本契约**不要求也不允许**为此启用 `db-aggregates`、放宽表级授权、建聚合表或触发器，或新增 SQL/Edge 读端点；如将来启用聚合或改授权，必须先变更本行并重新验收。
- **已知限制（不承诺扩展性）**：列表响应会带回每条帖子的可见评论行（每行仅 `id`），响应体随可见评论行数**线性增长**；评论量很大时需另行评估（分页、聚合开关、缓存），当前实现未做上限，也不宣称可支撑大评论量。
- **与详情的关系**：详情页评论仍走既有 `listComments`（显式列 `id,body,created_at,author_id,author:profiles(id,nickname)`）；列表计数不替代详情真实评论列表，两者数据源不同但都来自 `comments` 的 published 行。
- **验收状态**：匿名真实只读已验（列表请求 200、页面出现真实计数）；登录态下评论提交/删除、管理隐藏与「本人隐藏评论不计入」均**未做真实登录验收**（仅 stub 覆盖），不得据此宣称评论功能整体通过。

### 12.4 状态冲突与幂等约定

- 状态机非法迁移一律 `409 STATE_CONFLICT`，响应体可带 `current_status`（仅枚举值，不含私密）。
- 「同一目标状态的重复调用」返回 200 幂等结果；「反向/旁路迁移」（如撤回已隐藏内容、发布他人草稿）返回 409/403。
- 上传成功后重复 `upload-complete` 不重复扣配额；并发第二个 `complete` 拿到 `STATE_CONFLICT`；`upload-cancel` 后再 `complete` → `STATE_CONFLICT`。
- `post-delete` 幂等：帖子已不存在 → 200；仍有 `deleting` 附件 → 继续处理；进行中上传 → 409。
- `account-delete` 幂等：`deleting` 状态可重复调用继续删除；`deleted` → 200。
- `admin-read` 只读、无幂等要求；`admin-password-reset` 每次生成新链接，不可当幂等。
- 客户端不得把 4xx 当成功重试；429 按 `Retry-After` 退避。

---

## 13. 错误码表

| code | HTTP | 触发场景 | 前端处理 |
| --- | --- | --- | --- |
| `VALIDATION_FAILED` | 400 / 422 | 字段缺失、超长、`details` 未知键、URL 非 https、extension/mime 不匹配 | 定位到字段提示，不改状态 |
| `UNAUTHENTICATED` | 401 | 无/过期 JWT | 跳登录，保留草稿本地态 |
| `ACCOUNT_PENDING` | 403 | 待审批账号调用写/读受限接口 | 显示「等待管理员审批」 |
| `ACCOUNT_REJECTED` | 403 | 已拒绝账号 | 显示申请未通过说明 |
| `ACCOUNT_DISABLED` | 403 | 已停用账号 | 显示联系管理员 |
| `ACCOUNT_DELETING` | 403 | 注销中（`deleting`）账号调用写接口 | 显示账号正在删除 |
| `FORBIDDEN` | 403 | 非本人/非管理员、越权修改 | 提示无权限 |
| `NOT_FOUND` | 404 | 对象不存在或不可见（下载接口统一用它防枚举） | 返回列表 |
| `STATE_CONFLICT` | 409 | 状态机非法迁移、重复相反操作 | 刷新当前状态 |
| `FILE_TOO_LARGE` | 413 | 超过 50 MiB / 头像 2 MiB | 阻止上传 |
| `FILE_TYPE_UNSUPPORTED` | 415 | MIME/扩展名不在白名单、magic bytes 不符 | 阻止或提示换文件 |
| `QUOTA_EXCEEDED` | 409 | 预留后超 500 MiB | 提示清理附件 |
| `UPLOAD_VERIFY_FAILED` | 422 | 对象缺失、字节数不符、头部读取失败 | 提示重新上传 |
| `RATE_LIMITED` | 429 | 超限流 | 按 `Retry-After` 退避 |
| `INTERNAL` | 500 | 未预期异常 | 通用错误 + `request_id` |
| `UPSTREAM_ERROR` | 502 | OSS/Auth 上游失败（超时、5xx） | 可重试提示 |

**统一要求**：所有错误响应为 `{"error":{"code","message","request_id"}}`；`message` 不含栈、SQL、签名、AK、私密字段；`request_id` 便于管理端定位日志（日志本身按 15.3 脱敏）。

---

## 14. OSS 私有桶、签名与下载安全

### 14.1 桶与访问配置

| 项 | 要求 |
| --- | --- |
| 桶 ACL | **私有**（private）；关闭公共读/公共写；开启「阻止公共访问」类设置（按控制台可用项） |
| 用途 | 只存附件（内容文件 + 头像）；不存数据库备份、不存站点静态文件 |
| 静态网站托管 | **关闭**；不开 CDN、不开传输加速（第一版） |
| 加密 | 建议开启服务端加密（SSE-OSS）；是否产生额外计费项以官方计费说明为准（本轮未逐项核对） |
| 版本控制 | 第一版不开启（避免覆盖与新键策略冲突、避免额外存储费） |
| 地域 | 实施时确定（建议华东 1 或华东 2，靠近主要访问地）；写入参数记录，不进仓库密钥 |
| 环境与桶（S92） | **prod**：`dianchuang-nav-files`；**dev**：`dianchuang-nav-dev-files`（均 `oss-cn-hangzhou`、私有、签名 GET TTL 120s）。两环境使用独立 RAM/AK，不共用桶 |
| 对象键 | `u/<uid>/<uuid4>.<ext>`，仅服务端生成；`<uid>` 用于排查，不用于权限判定（权限只看数据库记录） |
| 日志/清单 | 可选开启访问日志（会产生额外费用与存储），第一版**不**默认开启 |

### 14.2 CORS

- 允许来源：`https://<user>.github.io`（仅该源，不写 `*`）、`http://localhost:<调试端口>`。
- 允许方法：`POST`、`GET`、`HEAD`。
- 允许请求头：`content-type`、`x-oss-forbid-overwrite`（若使用）、`x-oss-meta-attachment`（若使用）。
- 暴露响应头：`ETag`、`x-oss-request-id`。
- `max-age`：600 秒。
- 说明：**两种上传请求要分别验证**——① 纯表单 POST（不带自定义头）通常不触发预检，直接按表单字段直传；② 若使用 `x-oss-forbid-overwrite` 等自定义头，浏览器会先发 `OPTIONS` 预检。两者任一配错都表现为「上传一直失败」，验收矩阵分列 C13a/C13b。

### 14.3 RAM 与 AK 管理

- 使用**独立 RAM 用户**，不使用阿里云主账号 AK；AK 只保存在 Supabase Edge Function secrets 中。
- 最小权限（示例动作，实施时按官方策略语法落地）：
  - `oss:GetObject`、`oss:DeleteObject`：资源限定 `acs:oss:*:*:<bucket>/u/*`；
  - `oss:ListObjects`：**孤儿清理必需**——清理任务要按 `u/` 前缀枚举对象，与库中 `object_key` 对账；资源限定该 bucket 且前缀条件为 `u/`，不授予全桶无关前缀；
  - **不授予** `oss:*`、不授予其它 bucket、不授予写策略/改 ACL/读日志权限。
- 轮换：AK 泄露或人员变动时立即在 RAM 控制台禁用旧 AK 并更新函数 secret；不把 AK 写入代码、文档、issue、截图。
- 说明：PostPolicy 的签名在函数内本地计算（HMAC），**不需要** OSS 写权限 API；函数只在核验（GET/HEAD）与清理（DELETE/LIST）时需要权限。

### 14.4 PostPolicy（直传签名）

| 参数 | 值 |
| --- | --- |
| 有效期 | 约 5 分钟（`expiration`） |
| 条件 | `bucket` 等于目标桶；`key` 精确等于服务端生成键；`Content-Type` 精确等于声明 MIME；`content-length-range` 精确为 `[size_bytes, size_bytes]` |
| 返回字段 | `policy`（Base64）、`OSSAccessKeyId`、`signature`、`key`、`success_action_status`（201；表单字段须同值） |
| 覆盖保护 | 依赖新 UUID 键不可猜；是否支持 `x-oss-forbid-overwrite` 需实测，**未验证**，验证前不把它写进安全承诺 |
| 不下发 | 长期 AK、Secret、bucket 写策略、可复用的大范围签名 |

### 14.5 签名下载

- 端点：`attachment-download-url`（`verify_jwt=false`，匿名可调用；函数内部自行判定身份与可见性）。每次请求都重新判定，**不缓存授权结果**：
  - 附件必须 `status='ready'`；
  - `kind='post_file'`：所属 post 为 `published`（且作者仍 `approved`，见 8.4），或 `owner_id = 当前 uid` **且该 owner 本人 `profiles.status='approved'`**，或当前 uid 是管理员（实时校验本人 approved 管理员）。`disabled`/`rejected`/`deleting` 的 owner 即使持有有效 JWT，也不能为自己的草稿附件签名（`NOT_FOUND`）；
  - `kind='avatar'`：**仅当 owner 的 `profiles.status='approved'`** 时对匿名/其他成员/管理员返回签名 URL（公开头像）；owner 为 `pending/rejected/disabled/deleting` 时，对匿名与其他成员一律 `NOT_FOUND`（停用头像不公开）；管理员仅在审核场景可例外取得 URL，且该 URL 不出现在公开页面。
  - 其余情况统一 `NOT_FOUND`（不泄露「存在但无权」）。
- URL：OSS 签名 GET，有效期 **120 秒**；只签单个对象键；不签目录、不签通配。
- 响应头（通过 `response-*` 参数控制）：
  - `content-disposition`：PDF/ZIP 强制 `attachment; filename*=UTF-8''<RFC 5987 编码后的原文件名>`；图片 `inline`；
  - `content-type`：固定为数据库 `mime_type`，不信任客户端；
  - `cache-control`：`private, no-store`（避免代理/浏览器缓存签名结果）。
- 说明：`response-*` 覆盖能力与 `X-Content-Type-Options: nosniff` 是否可通过参数下发，**未验证**；若不能，则在页面侧加前端提示，但**不**把「已加 nosniff」写进已完成项。
- 签名 URL 可被转发（复制链接的人 120 秒内可下载）；这是私有桶 + 签名下载的固有残余风险，已在 19 节列明。

### 14.6 下载防刷与成本护栏

- 匿名下载限流 20 次/小时/IP：IP 经 `RATE_LIMIT_SALT` HMAC 成窗口键后计数（规则见 7.11），不落原文、不写日志。
- 清理与保活都由 **Supabase Cron**（`pg_cron` + `pg_net`，令牌存 Vault）触发；不使用需要存管理员令牌的第三方工作流。
- 关键事实：**OSS 没有硬消费封顶**；阿里云的预算/额度告警只是通知，不会自动停止服务。因此：
  - 在费用中心设置预算与额度告警（建议阈值 5 元、20 元、50 元/月，仅提醒）；
  - 监控外网流出流量与请求量（控制台用量）；
  - 出现异常刷量时的处置顺序：先禁用签名端点（改函数或下线附件入口）→ 再禁用 RAM AK → 必要时删除被刷对象；
  - 不设计「伪造活跃心跳」保 Supabase，也不用假流量保活。

---

## 15. 备份、隐私、审计与监控

### 15.1 数据库备份（Free 无自动备份）

| 项 | 方案 |
| --- | --- |
| 事实 | Supabase Free **不包含**自动备份；Pro 及以上才有每日备份。免费计划日志保留 1 天 |
| 频率 | 手动逻辑导出，**建议每周一次**；每次大改（迁移、批量清理）前额外一次 |
| 方式 | 用 Supabase CLI / `pg_dump` 逻辑导出（schema + data），生成加密压缩包，存放于本地加密盘或私有网盘（**不入仓库**） |
| 保留 | 最近 8 份滚动；至少保留 1 份跨月 |
| 恢复演练 | 每次导出后至少做一次「能否导入到临时项目」的抽查；每季度完整恢复演练一次（含重建 migrations、重新部署 Edge Functions、恢复 secrets） |
| 记录 | 演练结果写在私有笔记（不入库、不进 git）；不在文档里写「已完成恢复演练」除非真的做过 |
| 暂停 | Free 项目约 7 天低活跃会被暂停；暂停后 **1 年内**可在控制台恢复，数据保留；恢复窗口以官方文档为准 |
| 迁移风险 | 重建时需要：migrations（仓库已存）、Edge Functions（仓库已存）、secrets（**只在密码管理器**，不在仓库）、OSS 桶与 RAM（按文档重建） |

### 15.2 附件备份（与数据库分开）

- 附件**不**随数据库 dump 备份；二者必须分开说明。
- **第一版不做异地/全量附件备份**：这只作为一条**「上线前需用户明确接受的风险」**记录，**不得**写成“用户已同意”或“已具备备份能力”；成员在页面上须看到「请自行保留原文件」，管理员删除/账号注销后附件不可恢复。
- 如启用附件备份：用 `ossutil`（或官方工具）把桶同步到另一 bucket/本地加密盘，属于**额外存储与流量费用**，需单独批准；不在本预算内。
- 附件备份与数据库备份**无法保证时间点一致**（数据库恢复到 T1 时，附件可能已是 T2 状态），恢复后需人工核对 `attachments` 与对象存在性。
- 备份不覆盖已删除对象：`deleted` 状态与 OSS 删除是终态。

### 15.3 隐私

| 私密数据 | 存储 | 可见范围 | 禁止 |
| --- | --- | --- | --- |
| 真实姓名 `real_name` | `profile_private` | 本人、管理员 | 公开 API、日志、审计 metadata、URL |
| 学号 `student_id` | `profile_private` | 本人、管理员 | 同上；不得用于展示、排序、搜索 |
| 申请备注 `apply_note` | `profile_private` | 本人、管理员 | 同上 |
| 联系方式 `contact` | `profile_private` | 本人、管理员 | 同上 |
| 邮箱 | `auth.users` | 本人、管理员（Auth 控制台） | 公开页面不得展示其他成员邮箱 |
| 附件对象键 | `attachments.object_key` | 服务端 | 公开列表不返回；避免被猜路径（私有桶仍会拒绝直连） |
| 备份文件 | 线下 | 管理员 | 仓库、共享盘公开链接 |

- 成员页面只展示公开列（昵称/头像/简介/方向/主页）；`profiles` 查询**必须显式列**，**不得** `select=*`（配额列未授权、也会破坏列权限设计）。`posts` 自身可用显式列（见 12.3），附件子查询**必须**显式列且不含 `object_key`。
- 备份含私密字段：必须加密、限定访问者、设置保留期限（建议 ≤8 周）。
- 注销后：数据库级联删除即时生效；备份中的旧副本按 15.1 的保留期自然过期，这一点必须在隐私说明里如实写出（不能承诺「注销即从所有备份消失」）。

### 15.4 审计

- 唯一权威审计来源：`admin_actions`（append-only，仅服务端写）。
- 必须记录的字段：操作者、动作（含 `comment_delete`）、目标、原因、`request_id`、时间；`metadata` 只放非敏感的上下文（例如 `from_status`/`to_status`、被删附件数量）。
- 禁止写入：真实姓名、学号、联系方式、令牌、签名 URL、AK、完整文件内容；**`reason` 同样禁止**写这些私密内容。
- 管理面板经 `admin-read` 读审计列表（只读、分页 ≤200 条/次、按时间或 target 过滤），不直接查表。
- 普通成员看不到审计表；其「我的操作」仅展示自己的内容状态变化（来自内容表，不读审计表）。

### 15.5 日志脱敏

| 数据 | 处理 |
| --- | --- |
| `Authorization` / `apikey` | 完全不记录 |
| 邮箱 | 形如 `a***@example.com` |
| 真实姓名 / 学号 / 联系方式 | 不记录；需要关联时只记录 `user_id` 与 `request_id` |
| 签名 URL | 不记录完整查询串；只记录对象键前缀与状态码 |
| 原始 IP | **不记录**；限流只写 HMAC 后的窗口键（7.11），且窗口键不进日志 |
| OSS AK / Secret | 不记录；错误信息只保留 `x-oss-request-id` |
| SQL/栈 | 不进响应；函数日志只在服务端，且 Free 计划保留 1 天，**不可当审计** |

### 15.6 监控与用量

| 平台 | 监控项 | 阈值/动作 |
| --- | --- | --- |
| Supabase | 数据库大小（500 MB）、出网流量（5 GB）、Edge 调用（50 万/月）、MAU（5 万） | 接近阈值时评估清理归档或升级 Pro；不使用假流量保活 |
| Supabase | 项目暂停邮件（约提前 1 周） | 收到后评估是否需要恢复；接受暂停为已知行为 |
| OSS | 存储量、外网流出、请求数 | 预算告警（提醒）；异常时按 14.6 处置 |
| 应用 | 上传失败率、核验失败数、清理失败数 | 审计 `cleanup_run` 记录；连续失败人工介入 |

---

## 16. 计费：已核实要点、假设与成本估算

### 16.1 已核实（官方页面，2026-11 核对；价格与额度可能变动，以官方为准）

| 平台 | 事实 | 来源 |
| --- | --- | --- |
| Supabase Free | $0：500 MB 数据库、5 GB egress、1 GB 文件存储、50,000 MAU、500,000 Edge Function 调用/月；最多 2 个活跃项目；**约 7 天低活跃后自动暂停**；**不含自动备份**；日志保留 1 天 | [Supabase Pricing](https://supabase.com/pricing)、[Project Pausing](https://supabase.com/docs/guides/platform/free-project-pausing) |
| Supabase 备份 | Free 无自动备份，可手动导出；Pro 及以上含每日备份（默认保留 7 天） | [Free plan backups FAQ](https://supabase.com/kb/faqs/platform/free-plan-backups)、[Database Backups](https://supabase.com/docs/guides/platform/backups) |
| Supabase Pro | 从 $25/月，含 8 GB 磁盘、250 GB egress、每日备份；付费项目不会被暂停 | [Supabase Pricing](https://supabase.com/pricing) |
| 阿里云 OSS 计费项 | 存储、外网流出流量、请求、数据处理等；默认按量付费；外网流入免费；资源包需与计费项精确对应 | [计费概述](https://help.aliyun.com/zh/oss/billing-overview) |
| 阿里云 OSS 单价（中国内地，按量） | 标准存储（本地冗余）：目录价 0.12 元/GB/月，官网折扣价 0.09 元/GB/月；外网流出：00:00–08:00 闲时 0.25 元/GB、08:00–24:00 忙时 0.50 元/GB；PUT 请求 0–500 万次/月免费、GET 请求 0–2000 万次/月免费（标准型） | [OSS 价格详情](https://www.aliyun.com/price/detail/oss) |
| 阿里云学生券 | 通过「云工开物」学生认证可领 300 元/年无门槛券（有效期 1 年，限公共云产品，域名/虚拟主机/云市场除外）；**能否抵扣 OSS 的具体计费项以下单时抵扣结果为准，尚未确认** | [云工开物](https://university.aliyun.com) |

### 16.2 成本估算（压力场景，非账单）

**假设**：仅 OSS 按量付费；请求量在免费额度内；无 CDN、无传输加速、无恶意文件检测、无访问日志；不计学生券；Supabase 在免费额度内（不升 Pro）；不含 ECS、域名、备案。存储取下限 0.09（官网折扣价）/上限 0.12（目录价）元/GB/月，下行取下限 0.25（全闲时）/上限 0.50（全忙时）元/GB。

| 场景 | 附件存储 | 月外网下行 | 估算区间（元/月） | 计算式（下限 / 上限） |
| --- | --- | --- | --- | --- |
| 10 人 | 5 GB | 10 GB | **2.95 – 5.60** | 5×0.09+10×0.25 / 5×0.12+10×0.50 |
| 20 人 | 10 GB | 50 GB | **13.40 – 26.20** | 10×0.09+50×0.25 / 10×0.12+50×0.50 |
| 50 人 | 25 GB | 100 GB | **27.25 – 53.00** | 25×0.09+100×0.25 / 25×0.12+100×0.50 |

> 50 人 × 500 MiB = 25,000 MiB ≈ **24.4 GiB**；上表按 25 GB 近似计（偏差 <3%，对区间结论无实质影响），是「全部成员用满配额」的悲观值；实际通常远低于此。表内为**压力场景估算**，不是实际账单，也未在任何账号上产生过费用。

### 16.3 结论

- 初期方案：Supabase Free + OSS 按量，**不购买** Pro（$25/月，约需另加汇率与税费，且仍要 OSS 费用），不购买 ECS、域名、CDN。
- 升级触发条件（建议，非承诺）：数据库接近 500 MB、月出网超 5 GB 导致功能受限、或需要自动备份/PITR 时才评估 Pro；届时成本另算。
- 学生券：**不计入预算**，只在获得确认后作为一次性抵扣处理。

---

## 17. 分阶段实施清单

> 每阶段都必须满足前置条件才能开始；每阶段产出都要能独立回滚。任何阶段**不得**声称「已上线/已验证」，除非真的在真实实例执行并留下可复现记录。

### 阶段 0：契约（本轮）

| 项 | 内容 |
| --- | --- |
| 前置 | 用户确认本文 D1–D11 |
| 产出 | 本文档 `docs/contracts/member-community.md` |
| 门禁 | 用户/lead 审阅通过；无代码、无迁移、无提交 |
| 状态 | 阶段 0 完成契约 v1.1.4（含 2026-11-24 dev 实施证据；0013/003 尚未在真实实例执行）；安装器/001 与修正版 002 已执行成功；完整 RLS/上传/权限/0013 事务 RPC 未验证 |

### 阶段 1：云资源与参数准备（需用户批准后执行）

| 项 | 内容 |
| --- | --- |
| 前置 | 用户明确同意创建 Supabase 项目与 OSS 桶；确认预算告警阈值 |
| 产出 | 参数记录表（项目 ref、区域、桶名、endpoint、CORS 源、预算阈值）写入**私有**运维记录，不进仓库；RAM 用户与最小权限策略；关闭 Confirm email；**首个管理员种子**（Auth 用户 + `app_metadata.role=admin` + `profiles(status=approved,nickname,approved_at)` + `profile_private`）并登录验证 |
| 门禁 | 不写入任何密钥到仓库；桶为私有；CORS 仅允许站点源与 localhost；**零管理员死锁演练**：种子流程可跑通、管理面板可读、前端无提权入口；管理员数≥1 |
| 回滚 | 删除桶/项目前先导出数据 |

### 阶段 2：数据库与 RLS（migrations 0001–0013）

| 项 | 内容 |
| --- | --- |
| 前置 | 阶段 1 完成；可用的测试项目（可与正式项目分开，Free 允许 2 个活跃项目） |
| 产出 | 13 个迁移文件（0001–0013，0013 为 `account_apply`/`admin_review` 事务 RPC）+ `supabase/tests/001_schema_contract_checks.sql` + `tests/002_rate_limit_behaviour.sql` + `tests/003_account_workflow_checks.sql` + `manual/001_initial_install.sql` + `manual/003_account_workflows.sql`；表、约束、索引、触发器（含防误删）、函数、RLS、列权限、service_role DML、`get_my_quota` RPC、账号事务函数 |
| 门禁 | 在空测试库/已安装 0001–0012 的 dev 按序执行成功；无循环依赖；`security definer` 均固定 `search_path` 并回收 PUBLIC；函数/触发器/策略计数与迁移/测试一致；EXECUTE 矩阵与预期一致；service_role 权限与审计 append-only 通过；0013 两函数仅 service_role 可执行且 003 目录检查通过；0015 cleanup 不在本阶段 |
| 回滚 | 迁移按逆序 down（第一版可接受「测试项目重建」代替 down） |

### 阶段 3：Edge Functions 与 OSS 上传链路

| 项 | 内容 |
| --- | --- |
| 前置 | 阶段 2 通过；OSS 桶、CORS、RAM 就绪；secrets 写入函数环境（不进仓库）；Vault 清理令牌就绪 |
| 产出 | `_shared/*` 与 16 个函数（第 5.2 节 B）；上传四步、下载签名、审批、管理读、管理写、注销、清理；`account-apply`/`admin-review` 只调用 0013 RPC；**0015_cleanup_cron.sql + purge_rate_counters()**（依赖本阶段 secrets/Vault） |
| 门禁 | 用真实小文件跑通「init → 直传 → complete → 下载 → 删除草稿（含附件）」；`admin-read` 非管理员 403；并发 `complete`/头像替换/配额结算正确；账号申请与审批在单事务中完成，重复审批幂等、最后管理员保护无并发绕过；错误码（第 13 节）逐项抽测；清理任务对孤儿/超时生效；日志无敏感字段 |
| 回滚 | 函数可下线；桶对象按对象键前缀清理 |

### 阶段 4：社区 UI（`community/`）

| 项 | 内容 |
| --- | --- |
| 前置 | 阶段 3 通过；vendor 固定版本并生成 SHA256 清单 |
| 产出 | 静态页面：登录/注册/申请状态、公开列表与详情、我的草稿与编辑、上传、评论、我的资料、管理面板 |
| 门禁 | 只用 anon key；无 service_role/AK；无 CDN/npm；`?v` 独立版本号；控制台无未捕获错误 |
| 回滚 | 删除 `community/` 即回到现状（正式首页零影响） |

### 阶段 5：权限与浏览器测试

| 项 | 内容 |
| --- | --- |
| 前置 | 阶段 4 完成；测试账号覆盖 7 种状态（匿名、pending、rejected、disabled、deleting、approved 本人/他人、管理员） |
| 产出 | 第 18 节验收矩阵的实测记录（每条含操作、预期、实际、结论、`request_id`/截图路径，截图不入库） |
| 门禁 | 越权项全部为「拒绝」；1440/360 无横向溢出；键盘与 `reduced-motion` 通过；HTTPS 可用；`file://` 不可用已在文案说明；正式首页 `git diff` 为空 |
| 回滚 | 不涉及数据 |

### 阶段 6：用户人工验收

| 项 | 内容 |
| --- | --- |
| 前置 | 阶段 5 记录完整 |
| 产出 | 用户对视觉、文案、交互、管理流程的人工确认（含「附件可能含恶意内容」提示的接受度） |
| 门禁 | 用户明确同意进入下一阶段；不接受「纸面通过」 |
| 回滚 | 按用户意见回到阶段 4/5 |

### 阶段 7：正式首页入口（单独任务）

| 项 | 内容 |
| --- | --- |
| 前置 | 阶段 6 用户验收通过 |
| 产出 | 单独任务里给 `index.html` 加入口（并按其需要更新 `data/links.js` 或仅加入口链接），`?v` 三处同步加一，完整回归 |
| 门禁 | 按 AGENTS 第 1、3、8 节回归：`file://` 打开、1440/360（必要时 2550）、无横向溢出、Esc 分层、键盘、`reduced-motion`；`git status` 无临时产物 |
| 回滚 | `git revert` 该次提交（入口是唯一改动点） |

---

## 18. 验收矩阵

> **状态列当前全部为「未执行（纸面设计）」**——本文档不提供任何已通过结论。执行阶段必须逐条留下真实证据（命令输出、截图路径、`request_id`），截图与日志不入库。
>
> **阶段 3 代码落盘说明（E-12）**：8 个上传/下载/删除/清理/重置端点与 `0015` 模板已本地实现并通过静态、纯逻辑与 Node 加载检查；**未部署、未连真实 OSS/dev、未执行 0015**。第 18 节 C 类等仍不得改为通过；原标「未实现」的上传/OSS 条目应理解为「本地已实现、真实环境未验收」，待真实链路验收时统一更正状态。

### 18.1 权限与 RLS

| # | 用例 | 账号 | 操作 | 预期 | 状态 |
| --- | --- | --- | --- | --- | --- |
| A1 | 匿名读草稿 | 匿名 | `GET /rest/v1/posts?status=eq.draft` | 空数组（RLS 过滤） | 通过（E-08） |
| A2 | 匿名读隐藏内容 | 匿名 | 同上 `status=eq.hidden` | 空数组 | 通过（E-08） |
| A3 | 匿名读私密表 | 匿名 | `GET /rest/v1/profile_private` | 401/403（无权限） | 通过（E-08） |
| A4 | 匿名读审计/限流表 | 匿名 | `GET /rest/v1/admin_actions`、`rate_counters` | 401/403 | 通过（E-08） |
| A5 | 待审账号登录读公开列表 | pending | `GET /rest/v1/posts?status=eq.published` | 空数组（登录态无额外权限） | 通过（E-10） |
| A6 | 被拒/停用/注销中读公开内容 | rejected / disabled / deleting | 同上 | 空数组或 403 | 通过（E-10） |
| A7 | 获批他人改内容 | approved(other) | `PATCH /rest/v1/posts?id=eq.<他人>` | 0 行受影响 | 通过（E-10） |
| A8 | 获批他人删评论 | approved(other) | `DELETE /rest/v1/comments?id=eq.<他人>` | 0 行受影响 | 通过（E-10） |
| A9 | 客户端直接发布 | approved(self) | `PATCH /rest/v1/posts?id=eq.<self>`，body 含 `status:"published"` | 列权限拒绝（400/42501） | 通过（E-10） |
| A10 | 客户端改配额/状态/头像 | approved(self) | `PATCH /rest/v1/profiles?id=eq.<self>`，body 含 `quota_bytes_used`/`status`/`avatar_attachment_id` | 列权限拒绝 | 通过（E-10） |
| A11 | 客户端伪造作者身份 | approved(self) | `POST /rest/v1/posts`，`author_id` 为他人 | RLS `with check` 拒绝 | 通过（E-10） |
| A12 | 客户端删帖 | approved(self) | `DELETE /rest/v1/posts?id=eq.<self>` | 权限拒绝（无 DELETE 策略/授权） | 通过（E-10） |
| A13 | 匿名直连 OSS 对象 | 匿名 | 直接 GET 对象键 | 403 AccessDenied | 通过（E-14） |
| A14 | 匿名下载草稿附件 | 匿名 | `attachment-download-url` | `NOT_FOUND` | 通过（E-14） |
| A15 | 本人下载草稿附件 | approved(self) | 同上 | 返回签名 URL | 通过（E-14） |
| A16 | 管理员读隐藏内容 | admin | `POST /admin-read {action:"hidden_content"}` | 返回白名单字段（不靠 RLS） | 通过（E-10） |
| A17 | 前端伪 `is_admin` | approved(self) | 请求体/URL/头带 `is_admin=true` 调管理端点 | `FORBIDDEN` | 通过（E-10） |
| A18 | 非管理员调管理读/写 | approved(self) | `admin-read` / `admin-review` / `admin-moderate` | 403，响应中无任何真名/学号/备注/联系方式 | 通过（E-10） |
| A19 | 未获批登录 vs 退出匿名 | pending | 分别 GET 公开列表 | 登录态空数组；退出后匿名可读 | 通过（E-10） |
| A20 | 停用账号写操作 | disabled | 建草稿 / 删评论 / 上传 / 发布 | 全部拒绝（`ACCOUNT_DISABLED`/`FORBIDDEN`） | 通过（E-10） |
| A21 | 停用成员头像 | disabled 用户 + 匿名 | 读头像元数据、调下载端点 | 均 `NOT_FOUND`/不可见 | 通过（E-14） |
| A22 | 最后一名管理员保护 | admin（唯一） | 对自己执行 disable / reject / account-delete | `FORBIDDEN`，账号与角色不变 | 未验证（E-10） |
| A23 | 已拍板范围未回退 | 只读审阅 | 检查昵称/头像/简介/方向/主页、社区精选仍在契约内 | 均为已确认功能，未被改为待确认 | 通过（E-10） |
| A24 | 签名 URL 过期 | 匿名 | 过期后 GET OSS 链接 | 403 `AccessDenied`/`RequestTimeTooSkewed` 类错误 | 通过（E-14） |
| A25 | 停用 owner 持有效 JWT 下载自己草稿附件 | disabled(self) | `attachment-download-url` | `NOT_FOUND`（owner 非 `approved`，JWT 有效也不放行） | 通过（E-14） |
| A26 | 首个管理员一次性种子 | 项目所有者（一次性脚本/控制台） | 建 Auth 用户 + `app_metadata.role=admin` + `profiles(approved,nickname,approved_at)` + `profile_private`，随后登录调 `admin-read` | 能读到自身与待审列表；前端无提权入口；零管理员死锁解除 | 通过（E-10） |
| A27 | `admin-read` 白名单与缓存头 | admin | 5 个 action 各调一次 | 返回字段与 12.2.1 完全一致；含 `Cache-Control: no-store`；无 `object_key`/邮箱 | 通过（E-10） |
| A28 | approve/reject 状态规则 | admin | 对 `approved` 成员 `reject`；唯一管理员 `reject` 自己 | 前者 `STATE_CONFLICT`（改走 disable）；后者 `FORBIDDEN` | 通过（E-10） |
| A29 | 作者停用后的已发布内容 | 匿名（构造 `posts.status='published'` 且作者 `disabled`） | 公开列表/详情 | 空结果（作者 `approved` 过滤生效，即使状态未及时改 `hidden`） | 通过（E-10） |
| A30 | 防误删兜底（帖子） | 数据库 owner/service_role | 帖子仍有 `status<>'deleted'` 附件时 `DELETE FROM posts` | 触发器拒绝（`STATE_CONFLICT`），`object_key` 不丢；全部 `deleted` 后才允许 | 通过（E-11） |
| A31 | 防误删兜底（成员） | 数据库 owner/service_role | 成员仍有非 `deleted` 附件时 `DELETE FROM profiles` / 删 auth 用户 | 触发器拒绝；正常 account-delete 全部 `deleted` 后允许 | 通过（E-11） |
| A32 | service_role 显式权限与审计 append-only | service_role | 六业务表 DML；`admin_actions` update/delete | 六表 DML 可用；审计 update/delete 被拒（仅 select/insert） | 通过（E-10） |
| A33 | 对象键 owner 校验 | service_role | 插入 `object_key` 第二段≠owner_id 的附件 | CHECK 拒绝（`VALIDATION_FAILED` / 23514） | 通过（E-10） |
| A34 | 停用账号完成上传/换头像 | disabled/deleting owner + service_role | 调 `commit_upload` | `FORBIDDEN`；`release_upload` 仍可清理 | 通过（E-14） |

### 18.2 内容生命周期

| # | 用例 | 预期 | 状态 |
| --- | --- | --- | --- |
| B1 | 草稿 → 发布 → 公开可见 | `published_at` 写入，匿名列表可见 | 通过（E-10） |
| B2 | 发布 → 本人撤回 | 回 `draft`，匿名列表消失，本人可见 | 通过（E-10） |
| B3 | 撤回 → 再发布 | 允许，`published_at` 刷新（按实现约定记录） | 通过（E-10） |
| B4 | 管理员隐藏 → 恢复 | 隐藏后匿名不可见、本人可见并提示；恢复后重新可见，`published_at` 不变、精选被清除 | 通过（E-10） |
| B5 | 管理员精选/取消 | `is_featured` 变化；隐藏时自动取消 | 通过（E-10） |
| B6 | 已发布内容编辑 | 经函数生效；非法字段/未知 details 键被拒 | 通过（E-10） |
| B7 | 非法迁移（撤回隐藏内容） | `STATE_CONFLICT` | 通过（E-10） |
| B8 | 评论发布即公开、本人删除、管理员隐藏/恢复 | 全部符合；无「审核中」状态出现 | 通过（E-10） |
| B9 | 停用成员后其内容 | 内容转 `hidden`、匿名不可见；其草稿也不可见；公开评论因作者状态自动不可见 | 通过（E-11） |
| B10 | 昵称重复 | 唯一索引拒绝（映射为 `VALIDATION_FAILED`） | 通过（E-10） |
| B11 | 删除含附件的草稿 | `post-delete` 先置 `deleting` → OSS 对象删除 → 配额回退 → 删行；重试不重复扣减；无级联丢对象键 | 通过（E-14） |
| B12 | 已发布编辑挂他人附件 | `post-update-published` 返回 `VALIDATION_FAILED`，内容不变 | 通过（E-14） |
| B13 | `rejected` 重新申请 | 状态回 `pending`，可再次审批 | 通过（E-10） |
| B14 | `approved` 再次提交申请 | 状态保持 `approved`，绝不降回 `pending` | 通过（E-11） |
| B15 | 删除含 `ready` + `failed` + `deleting` 混合附件的草稿 | 全部处理后为 `deleted`；对象均删除；仅 `quota_settled=true` 的行各扣一次 `used`，`failed` 行不扣；最后才删帖 | 通过（E-14） |
| B16 | 删除过程中 OSS 失败后重试 | 失败保留 `deleting`/`failed` 与对象键；重试成功后 `used` 仍只扣一次（`quota_settled` 置 false 后不再扣），帖子被删、无级联丢键 | 通过（E-14；E-16 复验：`account-delete` 注入删除中失败返回 502 `UPSTREAM_ERROR`，状态与对象键保留可重试） |

### 18.3 上传、核验与配额

| # | 用例 | 预期 | 状态 |
| --- | --- | --- | --- |
| C1 | 6 MB JPG 上传全流程 | `init → 直传 → complete` 成功，`ready`，用 6 MB 配额 | 通过（E-14） |
| C2 | 51 MB 文件 | `FILE_TOO_LARGE`（413），无 reservation | 通过（E-14） |
| C3 | 头像 2.1 MB | `FILE_TOO_LARGE`；2 MB 内成功 | 通过（E-14） |
| C4 | 上传 `.exe`/`.html`/`.svg` | `FILE_TYPE_UNSUPPORTED` | 通过（E-14） |
| C5 | 扩展名与 MIME 不一致 | 拒绝（`VALIDATION_FAILED`） | 通过（E-16：`validateUploadInitInput()` 增加后缀-MIME 比对后，`file_name=*.pdf + mime=image/png` → 400 `VALIDATION_FAILED`、reservations=0；一致的后缀/MIME 200） |
| C6 | 头部伪造（声明 PDF，实为 ZIP） | magic 不符 → `FILE_TYPE_UNSUPPORTED`/`UPLOAD_VERIFY_FAILED`，对象被删、配额释放 | 通过（E-14） |
| C7 | 直传篡改字节数 | PostPolicy `content-length-range` 拒绝，或 complete 字节不符 → 失败并清理 | 通过（E-14） |
| C8 | 配额边界：已用 499 MB 再传 2 MB | `QUOTA_EXCEEDED`；删附件后可再传 | 通过（E-14） |
| C9 | 并发上传两个 40 MB | 只有一个成功，另一个 `QUOTA_EXCEEDED`（行锁） | 通过（E-14） |
| C10 | 上传后不 complete | 超时后被清理：对象删除、预留释放、状态 `failed` | 通过（E-14） |
| C11 | complete 重复调用 | 幂等，不重复扣配额 | 通过（E-14） |
| C12 | 管理员删除已发布附件 | 对象删除、`used -= size`、`admin_actions(attachment_delete)` | 未实现（E-14） |
| C13a | CORS：纯表单 POST（无自定义头） | 允许来源可直传；非允许源**不返回 `Access-Control-Allow-Origin`**（浏览器侧读不到响应），但 OSS 简单表单 POST 仍可能已写入对象；上传须持有效 PostPolicy 签名（仅获批成员经 `upload-init` 可得），跨域写入残余风险有限。**预期经用户 2026-11-28 明确同意按直传架构实际修正** | 已接受（E-15，按修正预期通过；残余风险已记账） |
| C13b | CORS：带 `x-oss-*` 自定义头的 OPTIONS 预检 | 预检通过、允许头精确匹配；未允许头被拒 | 通过（E-16：用户已在阿里云控制台把桶 `dianchuang-nav-files` 的 CORS `AllowedHeader` 由 `*` 收窄为 `content-type`；复验——允许源 `content-type` 预检 200 且 `ACAO`/`ACAH: content-type`，`x-probe-not-allowed` 预检 403 且不回显该头，非允许源 403；当前直传流程只发 `Content-Type`，不用自定义头，收窄不影响现有上传） |
| C14 | 头像替换 | 旧头像 `deleting` 并删对象、新头像 `ready`；只约束 `ready` 的唯一索引不冲突；配额净变化正确 | 通过（E-14） |
| C15 | 合法 ZIP（带注释 ≤64 KiB）、ZIP64、前导空白/注释 PDF；以及注释 >64 KiB、尾部被截断的 ZIP | 合法文件全部 `ready`（尾部窗口/前 1024 字节规则正确，不误杀）；非法尾部按 `FILE_TYPE_UNSUPPORTED`/`UPLOAD_VERIFY_FAILED` 拒绝并清理 | 通过（E-14） |
| C16 | 两个并发 `upload-complete` 同一附件 | 只有一个结算成功；另一个幂等返回或 `STATE_CONFLICT`；配额只计一次 | 通过（E-14） |
| C17 | 并发替换头像（两个 complete 同时） | 最终仅一个 `ready` 头像；`profiles.avatar_attachment_id` 指向它；旧对象进入 `deleting`；配额无重复计入 | 通过（E-14） |
| C18 | 删除草稿后核对 OSS 与配额 | 对象不存在（HEAD 404）、`used` 精确回退、`attachments` 为 `deleted` | 通过（E-14） |

### 18.4 接口、错误码与限流

| # | 用例 | 预期 | 状态 |
| --- | --- | --- | --- |
| H1 | 第 13 节全部 16 个错误码逐一触发 | 全部返回 `{error:{code,message,request_id}}`，无栈/SQL/签名 | 通过（E-10） |
| H2 | 无 JWT 调需要登录的函数 | `UNAUTHENTICATED`（401） | 通过（E-08） |
| H3 | 过期 JWT | `UNAUTHENTICATED` | 未验证（E-10） |
| H4 | 30 次/小时上传 init 超限 | `RATE_LIMITED` + `Retry-After` | 通过（E-14） |
| H5 | 匿名下载限流 | 第 21 次 `RATE_LIMITED` | 通过（E-14） |
| H6 | 错误与响应不泄露对象键/签名/私密字段 | 人工检查响应体与日志 | 未验证（E-10） |
| H7 | 管理端点重复操作 | 幂等 200；审计只应记一次或按实现记录（实施时定稿） | 通过（E-10） |
| H8 | 限流 off-by-one 边界 | 第 `limit` 次允许，第 `limit+1` 次 `RATE_LIMITED`（首次计数从 1 开始） | 通过（E-10） |
| H9 | 两并发请求同时到达限流窗口 | 计数恰好等于上限，不超发 | 通过（E-11） |
| H10 | 清理任务鉴权 | 无 `x-cleanup-token` 且非管理员 → 401；正确令牌 → 执行并写 `cleanup_run` | 通过（E-14） |
| H11 | 匿名下载端点身份可选 | 无 JWT 可下公开附件（200）；带 pending JWT 读草稿附件 → `NOT_FOUND` | 通过（E-14） |

### 18.5 浏览器与可访问性（1440 / 360）

| # | 用例 | 预期 | 状态 |
| --- | --- | --- | --- |
| E1 | 1440 宽：列表/详情/编辑/管理面板 | 布局正常，`scrollWidth <= innerWidth` | 未验证（E-10） |
| E2 | 360 宽：同上 | 无横向溢出；表单可操作；触控目标可点 | 未验证（E-10） |
| E3 | 键盘：Tab 顺序、焦点可见 | 可完成登录/建草稿/发布/评论 | 未验证（E-10） |
| E4 | 对话框：Esc 关闭、焦点归还 | 符合约定 | 未验证（E-10） |
| E5 | `prefers-reduced-motion: reduce` | 动画近似关闭，功能不变 | 未验证（E-10） |
| E6 | 上传进度与失败提示 | 状态清晰，可重试；policy 过期有提示 | 通过（E-17：逐文件进度条/取消/重试；policy 过期由 OSS 403 触发自动重签重传；真实浏览器 1440/360 实测） |
| E7 | 未登录/非管理员访问 `#/admin` | 拒绝并提示无权限；不发起管理请求 | 通过（E-08） |
| E8 | 停用/待审账号访问 | 只显示申请状态与说明 | 未验证（E-10） |
| E9 | 存储型 XSS：昵称/标题/摘要/评论/文件名/简介注入 `<img onerror>`、`"><script>`、`javascript:` 链接 | 全部原样显示为文本，无脚本执行、无 DOM 注入；链接 href 仅为 https | 未验证（E-10） |
| E10 | CSP 生效 | 控制台无 CSP 违规报错；外部脚本/inline script 被拦截；OSS 图源与 Supabase 连接放行；**不**把 `frame-ancestors` 当作已防护（meta 无效且 Pages 无响应头） | 未验证（E-10） |

### 18.6 HTTPS 与正式首页隔离

| # | 用例 | 预期 | 状态 |
| --- | --- | --- | --- |
| F1 | HTTPS 打开社区 | 功能可用；混合内容无 | 未验证（E-10） |
| F2 | `file://` 打开社区 | **不保证可用**；页面须提示「需要 HTTPS」而不是白屏 | 通过（E-08） |
| F3 | 正式首页四文件 + `data/links.js` | `git diff` 为空；`file://` 打开按既有回归清单 | 通过（E-08） |
| F4 | 社区精选不写入 `data/links.js` | 检查文件无社区数据 | 通过（E-08） |
| F5 | 社区目录不影响首页 `?v` | 首页仍是 `?v=27`（或加入口后的新值） | 通过（E-08） |
| F6 | 隐私：公开页面无真名/学号/邮箱 | 抓包检查 PostgREST 响应 | 未验证（E-10） |
| F7 | 注销闭环 | 先 `deleting` → 逐删 OSS → 全部成功才删账号；中途失败保留 `deleting`/对象键可重试；审计 `account_delete`；会话失效 | 通过（E-14） |
| F8 | 管理员密码重置 | 一次性链接可用；不落库、不进日志 | 未验证（E-10） |
| F9 | 清理任务真实调度 | Supabase Cron 按计划成功调用（非管理员令牌路径）；失败有 `cleanup_run` 记录 | 部分通过（E-16：dev 已拆 `cleanup-uploads-expired`（`:05`）/`cleanup-uploads-orphans`（`:35`）两条 cron，均 ACTIVE 且带 `timeout_milliseconds := 30000`；手动 `expired`/`all`/热态 `orphans` 均 200 且写 `cleanup_run`。**冷态 `orphans` 仍 502 `UPSTREAM_ERROR`**（OSS ListObjects 2.5s×2 超时后快速失败、仍写 `cleanup_run`；dev 只读对账见 19:40/19:42Z 两次 502 均有审计，修复前 19:35Z 首轮 cron 为 30s pg_net 超时无审计），冷启动加固待另议） |

### 18.7 2026-11-28 行为级核验（E-10）

矩阵共 **99 项**（此前按 98 统计漏了 C13a/C13b 两行，本轮更正）：**通过 48 / 未验证 14 / 未实现 37**（E-11 收尾后）。逐项证据见 §20.1 E-10/E-11，明细如下：

| 结论 | 覆盖项 | 说明 |
| --- | --- | --- |
| 通过（48） | A1–A12、A16–A20、A23、A26–A33、B1–B10、B13、B14、H1、H2、H7、H8、H9、E7、F2–F5 | E-08 只读轮 + E-10 行为轮 + E-11 收尾轮，全部在 dev 实测 |
| 未验证（14） | A22、H3、H6、E1–E5、E8–E10、F1、F6、F8 | A22 需动真实管理员，本轮明确不做；H3 无法合法构造过期 JWT；H6 缺真实下载样本；E 类未开浏览器；F1 未部署 HTTPS；F6 未做全量抓包；F8 未验人工重置 |
| 未实现（37） | A13–A15、A21、A24、A25、A34、B11、B12、B15、B16、C1–C18、H4、H5、H10、H11、E6、F7、F9 | 上传/OSS 链路未落地，标「未实现」不标「待复测」 |

> 视觉美观与交互手感由用户人工验收；上述表格只覆盖可判定行为，不代替审美判断。

---

## 19. 已知限制与实施前检查项

### 19.1 已知限制（必须如实告知用户）

| # | 限制 | 影响 | 缓解 |
| --- | --- | --- | --- |
| L1 | Supabase Free 约 7 天低活跃会暂停；无自动备份；日志保留 1 天 | 社区可能停摆；误删无法回滚 | 接受暂停；每周手动导出；重要改动前额外导出；不伪造心跳 |
| L2 | 无 SMTP：无邮件确认、无自助重置 | 成员必须等管理员 | 管理员人工重置链接；UI 明确说明 |
| L3 | OSS 无硬消费封顶，预算告警仅通知 | 异常流量可能产生费用 | 限流 + 告警 + 应急下线；不承诺金额上限 |
| L4 | 签名下载可被转发 | 120 秒内可被复制链接的人下载 | 短 TTL、单对象签名、异常监控 |
| L5 | magic bytes 只校验头/尾特征（PDF 前 1024 字节、ZIP 尾部 EOCD） | 无法证明内容无恶意 | 下载提示、事后处置；不做「已扫描」承诺 |
| L6 | Edge Function 无法可靠解压深扫 50 MB ZIP | ZIP 内容不受检 | 明确不支持；未来可评估 OSS 恶意文件检测（未启用、不计价） |
| L7 | 单管理员模型（已有「最后一名管理员」保护） | 管理员离岗时审批停滞 | 文档写明至少移交一名第二管理员（`app_metadata`），由用户自行决定 |
| L8 | `community/` 需 HTTPS | `file://` 打开社区不可用 | 入口与文案说明；首页仍支持 `file://` |
| L9 | 第一版无全文搜索/分页游标以外的检索 | 内容多了依赖翻页 | 列表按时间倒序；未来再评估 |
| L10 | 数据库导出恢复不等于附件恢复 | 恢复后附件可能不一致 | 恢复后核对 `attachments` 与对象；必要时人工补齐 |
| L11 | 停用不自动恢复内容；**不提供批量恢复** | 启用后需逐条恢复 | 管理面板逐条恢复（批量恢复未列入 MVP，不做承诺） |
| L12 | 第一版无异地/全量附件备份 | OSS 误删或故障后附件不可恢复 | 作为「**上线前需用户明确接受的风险**」记录；成员须自行保留原文件；启用备份需另批预算 |
| L13 | 管理读统一经 `admin-read` 函数 | 多一次函数调用；单次 ≤200 条，需分页 | 审计/申请/配额按时间或目标筛选；大批量导出另立项 |
| L14 | 匿名下载端点 `verify_jwt=false` | 安全完全依赖函数内判定；配置错误会把私密附件暴露 | 严格的可见性测试（A14/A21/H11）+ 代码评审 + 失败即 `NOT_FOUND` |
| L15 | 点击劫持防护缺失 | 站点可被第三方 iframe 嵌入；CSP 的 `frame-ancestors` 在 `<meta>` 中无效，GitHub Pages 也不能自定义响应头 | 明确记录为残余风险，不做虚假防护承诺；如需强防护只能另换可设响应头的托管方案 |

### 19.2 实施前必须确定的参数（不涉及重开产品决策）

| 参数 | 取值来源 | 谁定 | 不定的后果 |
| --- | --- | --- | --- |
| Supabase 项目 ref / 区域 | 控制台 | 用户批准后创建 | 无法配置 `config.js` |
| OSS 地域 / 桶名 / endpoint | 控制台（建议华东） | 用户批准后创建 | 无法配置 CORS 与函数 |
| OSS 预算告警阈值 | 费用中心 | 用户 | 无法控制意外费用 |
| RAM 用户与策略 | RAM 控制台 | 实施者按 14.3 | 函数无法核验/删除对象 |
| supabase-js 固定版本与 SHA256 | 上游 release | 实施者 | vendor 无法落盘 |
| 清理频率与 Vault 令牌 | Supabase Cron（`pg_cron`+`pg_net`）/ Vault | 实施者 | 孤儿对象累积、删除失败无法重试 |
| `RATE_LIMIT_SALT` 生成与轮换 | Edge secrets / 私有运维记录 | 实施者 | IP 维度限流失效或不可复现 |
| 清理令牌 `x-cleanup-token` 生成与轮换 | Vault / Edge secrets | 实施者 | 清理任务无法运行或令牌泄露 |
| 上线前风险接受（附件无异地备份） | 决策记录 | 用户 | 未记录接受即不得上线 |
| 首个管理员（7.9 种子；至少 1 个，建议 2 个） | Auth 控制台 / 一次性脚本 | 用户 | 零管理员死锁，无人可审批 |
| 第二管理员的设置流程 | 同 7.9 | 用户 | 单点风险 |
| 附件备份是否启用 | 决策 | 用户 | 按 15.2 默认不做；必须由用户**明示接受**无异地备份的风险 |
| 恶意文件检测是否启用 | 决策（有费用） | 用户 | 按 11.4 默认不做 |
| 是否接入 CDN | 决策 | 用户 | 默认不接 |

### 19.3 明确「已拍板、不再提问」的事项

以下问题已由用户决定，**不得**在实施阶段重新当作开放问题提出：

1. 是否做 SMTP / 邮件确认 / 自助重置 → **暂不配置**，以管理员审批为门槛，密码找回人工处理。
2. 内容是否需要发布前审核 → **不需要**，发布即公开，管理员事后管理。
3. 正式首页是否本轮改 → **不改**；入口是社区验收后的单独任务。
4. 社区精选是否自动进导航数据 → **不自动**。
5. 用 Supabase Storage 还是 OSS → **OSS 私有桶**，不用 Supabase Storage。
6. 附件是否公开可直链 → **不公开**，只经签名 URL。
7. 是否上 ECS/域名 → **默认不上**。
8. 管理员身份的来源 → **只能**是服务端 `app_metadata`，不用前端标记。
9. 是否保活防暂停 → **不做**伪造心跳。
10. 学生券是否抵扣 OSS → **未确认，不计入预算**。

---

## 20. 变更记录

| 版本 | 日期 | 作者 | 变更 | 影响范围 |
| --- | --- | --- | --- | --- |
| v1.0 | 2026-11-24 | `community-contract` | 初版：整理已确认方案为唯一契约（范围、文件清单、数据模型、权限、状态机、上传、API、错误码、OSS、备份隐私、计费、阶段、验收矩阵、限制） | 仅新增本文档；无代码/迁移/云资源变更 |
| v1.1 | 2026-11-24 | `community-contract` | 按独立评审系统修正（A1–E 共 20+ 项）：新增 `admin-read`/`post-delete` 端点与管理读链路；撤销客户端帖删除并补附件删除闭环；头像唯一索引只约束 `ready` + 并发替换顺序；下载可见性补头像/owner approved 分支；统一匿名/未获批阅读语义与停用后写权限；`verify_jwt` 逐函数配置 + EXECUTE 矩阵 + `get_my_quota` 授权；管理员实时校验与最后管理员保护；`account-apply` 状态分支；限流从 1 计数、IP HMAC、保留期；PDF/ZIP 校验窗口；`upload-complete` 锁与结算；注销 `deleting` 状态与对象键保留；附件 ids 归属校验；审计动作/原因/批量恢复修正；清理改 Supabase Cron + Vault；XSS/CSP 规范；评论可见性与作者状态；`profiles`/`attachments` 引用环与删除副作用；50 人 24.4 GiB 说明；CORS 简单/预检分测；`select=*` 说明；验收矩阵扩充 A18–A24/B11–B14/C13a–C18/H1–H11/E9–E10/F9 | 仅修改本文档；功能仍未实施、仍未在真实实例验证 |
| v1.1.1 | 2026-11-24 | `community-contract` | 复核小修（3 阻断 + 6 一致性）：① `post_file` 下载的 owner 分支要求 owner 本人 `approved`（14.5/8.2/A25）；② 首个管理员一次性种子流程（7.9/阶段 1 门禁/A26）；③ `post-delete` 与 `admin-moderate` 覆盖 `failed`/`deleting` 附件，全部终态才删帖，配额用状态条件更新只扣一次（9.3/11.6/12.2/B15/B16）；④ 最后管理员保护加入 reject、reject 仅 `pending`、已获批只能 disable（7.9/9.1/10.3/A28）；⑤ `posts_select_published` 增加作者 `approved` 过滤（8.4/A29）；⑥ CSP 删除 `frame-ancestors` 承诺并记录点击劫持残余风险，补 `font-src 'self'`（4.6/L15/E10）；⑦ 7.2 补 `0013_cleanup_cron.sql` 及依赖；⑧ `admin-read` 字段白名单与 `Cache-Control: no-store`（12.2.1/A27）；⑨ D3/3.1 阅读语义改为“该登录态无额外读权限、可退出匿名浏览” | 仅修改本文档；功能仍未实施、测试仍全部未执行 |
| v1.1.2 | 2026-11-24 | 唯一社区集成子代理 | 数据库迁移草案同步：① 0001 用 plpgsql 创建 `is_approved_member()` 的原因与顺序说明（7.2/7.12）；② 移除 `attachments.uploaded` 状态死角，同步 7.6/9.3 与测试；③ 固定 `get_my_quota`/`reserve_upload`/`commit_upload`/`release_upload` 签名、返回形状与重签规则（7.12.1、11.2）；④ `commit_upload` 结算前要求 owner `approved`（7.12.1、9.3、11.2、A34）；⑤ `attachments.object_key` 第一段必须等于 owner_id（7.6、A33）；⑥ service_role 七表显式 DML，`admin_actions` 对 service_role append-only（8.5、A32）；⑦ posts/profiles 防误删 BEFORE DELETE 触发器与正常 post-delete/account-delete 路径说明（7.2、7.6、9.3、11.6、A30/A31）；⑧ deleted 附件行可随删帖/注销级联清除，不再承诺永久保留（7.6、9.3）；⑨ 0013 与 `purge_rate_counters()` 顺延到阶段 3（5.2、7.2、7.12、17）；⑩ PostgREST 双向 FK 显式 hint 与显式列要求（12.3）；⑪ 头像 kind/ready 由 complete 事务保证（7.3、7.6）；⑫ 新增单次安装脚本 `supabase/manual/001_initial_install.sql`（5.2） | 仅契约与数据库迁移/测试草案；SQL 仍未执行、未连接云、未提交 |
| v1.1.3 | 2026-11-24 | 唯一社区集成子代理 | 追加 20.1 真实 dev 实施证据：① `001_initial_install.sql`（含 001 内嵌目录检查）在 `dianchuang-community-dev` 的 SQL Editor 整批成功；② 旧版 002 因测试自身同窗口行数断言错误失败，修正版 002 在真实 dev 成功；`0008` 未改；新增首管理员模板 `supabase/manual/002_bootstrap_first_admin.sql`；仅记录这两项，不把完整 RLS/上传/权限标为通过 | 契约追加证据与首管理员模板；002 修正版由用户运行成功，本轮未改 002/0008/迁移/安装器 |
| v1.1.4 | 2026-11-25 | 唯一社区集成子代理 | 账号事务化：① 新增 `0013_account_workflows.sql`：`account_apply()`（用户级 advisory xact lock、profile+profile_private 原子、approved 不降级）与 `admin_review()`（全局管理员锁、四重校验、状态+posts+admin_actions 原子、最后管理员事务计数）；② 新增 `tests/003_account_workflow_checks.sql` 与 `manual/003_account_workflows.sql`（0001–0012 已安装 dev 的单事务追加脚本，只含 0013+003，成功才 COMMIT）；③ cleanup cron 顺延/改名 `0015_cleanup_cron.sql`，本版不创建；④ Edge `account-apply`/`admin-review` 改为单次 RPC，移除 Auth Admin API 列表计数与多次 PostgREST 写；⑤ 记录 7.12.1 函数签名/返回、7.9/10.2/10.3 事务与锁约束；⑥ CORS 收敛为 `COMMUNITY_ALLOWED_ORIGINS` 精确 origin，补 supabase-js 自定义头并明确无 Origin/预检行为；⑦ `account_apply` 的 `apply_note`/`contact` provided 标志扩展到 pending/rejected/无 profile（省略保留、显式才覆盖/清空），与 approved 一致；⑧ Edge `validateAdminReviewInput` 对 reject/disable/enable 要求 trim 后非空 reason；⑨ 契约注明 approved 资料编辑不得把 account-apply 当通用昵称接口；⑩ CORS 增加仅显式配置的 `http://127.0.0.1:8123` / `http://localhost:8123` 本地联调例外；⑪ 0013 SQL 安装见 20.1 E-04，Edge 三函数已部署但真实业务/Confirm email 未验收 | 契约、迁移、测试、manual、functions；0013 SQL 已执行（E-04），Edge 已部署但未提交；真实注册/审批未验收 |
| v1.1.5 | 2026-11-25 | 唯一社区集成子代理 | 追加 §20.1 E-05：用户完成 A 批准/B 拒绝/C 批准；A/C 有公开 profiles status=approved 证据，B 仅用户确认 rejected；v3 Alt+Tab 状态保持经用户人工验收；普通首次云端加载耗时未宣称解决。同时记录 §10.2/10.3/10.5 的前端本地更新、private 失败不提交、同用户会话事件不重置页面约束 | 仅契约/证据记录；未改业务代码、Edge、数据库或 OSS |
| v1.1.6 | 2026-11-25 | 唯一社区集成子代理 | P3 前端性能与安全边界：① 管理页在 app_metadata 管理员前置后并行 profile+admin-read list；非 admin 不发管理请求，profile/后端失败仍 guard；② application_detail 按 user_id 当前页/会话内存缓存，审批/刷新/退出/换用户/离开路由清空；③ 手动刷新保留旧列表并局部提示，失败不清空；④ 状态页首次登录并行 profile/private，pending/rejected 失败禁止提交，approved 忽略 private 结果；⑤ community 资源 ?v=4，根 v=27 不动 | 仅社区前端/测试/README/契约；未改 Edge、RPC、数据库、OSS，未提交 |
| v1.2.0 | 2026-11-25 | 唯一社区集成子代理 | 无 OSS 内容工作流：① 新增 0014_content_workflows.sql：post_mutation（publish/withdraw）、post_update_published（附件关联变化 STATE_CONFLICT）、comment_create、admin_moderate（hide/restore/feature/unfeature；post/comment）；② 四 RPC 均 security definer、固定 search_path、service_role only、事务锁与 admin_actions 同事务；③ 新增 tests/004 与 manual/004 单事务安装；④ 四 Edge 函数与单文件 bundle；⑤ cleanup 顺延 0015，不实现 post-delete/附件/OSS；⑥ E-07 记录后续真实 SQL 安装、目录检查、部署与 CORS；未调用真实发布/评论/审批业务 | 真实 SQL/目录/部署/CORS 证据见 E-07；未调用业务；未提交 |
| v1.2.1 | 2026-11-27 | 唯一社区集成子代理（本轮由 lead 指派执行代理实施） | P3 列表评论数定稿（仅契约同步）：① 12.3「公开列表」查询形状改为嵌入 `comments(id)` + 固定 `comments.status=eq.published`（显式列补 `details`/`is_featured`/`author_id`，与已实现一致）；② 12.3 新增「列表评论数」规范：计数=嵌入数组长度、`comment_count` 归一化、只计 published、不得启用 `db-aggregates`/放宽授权/建聚合表或触发器/新增 SQL 或 Edge，并写明响应体随可见评论行线性增长的扩展性限制；③ 版本号与顶部状态声明同步，注明匿名真实只读已验 200、登录态未验收；④ 未改任何 SQL/Edge/权限/产品代码，未提交、未 push | 仅本文档；第 12.3 节受影响；无代码、迁移、云资源或制品变更 |
| v1.2.2 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理实施） | 追加 §20.1 E-08 只读核验证据：① 6 组可跑脚本全部通过（前端静态 113/113、stub 探针 122/122、5 个 DOM 探针 5/5、Edge bundle 加载 7/7、Edge 静态与纯逻辑各 PASS）；② 第 18 节 98 项结论为 11 通过 / 8 部分 / 79 未验证，逐项依据与未验证主因（无测试账号凭据、无 DB 访问方式、上传/OSS 链路未实现）记入 E-08；③ 上传/OSS 相关用例统一按「未实现」记录，不写「待复测」；④ 顶部版本号与状态声明同步。**未改需求、验收标准与 D1–D10 决策本身，未改 SQL/Edge/产品代码，未执行写操作，未 push** | 本文档第 20.1 节与顶部状态声明；第 18 节用例状态沿用既有口径，不改验收标准 |
| v1.2.3 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理实施） | 追加 §20.1 E-09 CLI/只读 DB 核验：① 定位 Supabase CLI v3.4.0（`%LOCALAPPDATA%\SupabaseCLI\supabase.exe`，不在 PATH）并确认已登录、唯一项目为 `dianchuang-community-dev`、仓库未 link；② `supabase db query --read-only --remote` 可用（会话用户 `supabase_read_only_user`），据此完成目录级核对：public 7 表全 RLS、13 条策略与 `tests/001` §3 期望逐条一致、每表条数一致、6 个 RPC 均 SECURITY DEFINER 且固定 `search_path`、EXECUTE 仅 service_role、敏感列授权均为 false；③ 更正 E-08 中「无 DB 访问方式」的表述，并记录 `tests/001/003/004`（DO 块被 `--read-only` 白名单拒绝）与 `tests/002`（含写语句）本轮未执行；④ 顶部版本号与状态声明同步。**未改需求、验收标准、D1–D10 与第 18 节状态；未 link、未写库、未 push** | 本文档第 20.1 节与顶部状态声明；无代码、迁移、云资源或制品变更 |
| v1.2.4 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理实施） | 追加 §20.1 E-10 全授权行为级核验：① 4 个检查脚本全部在 dev 执行通过（001/003/004 目录断言、002 事务内限流断言）；② 临时建 7 个测试账号覆盖 pending/rejected/disabled/deleting/approved×2/admin，跑通 A5–A12、A16–A20、A23、A26–A29、A32、A33、B1–B8、B10、B13、H1、H2、H7、H8（共 43 项）；③ 新增 §18.7 汇总并更新第 18 节状态列（矩阵更正为 99 项：通过 43 / 未验证 19 / 未实现 37）；④ 记录清理与残留（测试用户与内容已删、admin_actions 增 4 条审计、`%TEMP%` 凭据删除）；⑤ `.gitignore` 增加 `supabase/.temp/`。**未改需求、验收标准、D1–D10、产品代码、迁移、函数与 RLS；未 push** | 本文档第 18/18.7/20.1 节与顶部状态声明；`.gitignore`；无产品代码/迁移/云资源变更 |
| v1.2.5 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理实施） | 追加 §20.1 E-11 收尾轮：① B14 approved 再申请回 200 且状态未降级；② B9 `admin-review disable` 真实链路：内容转 hidden、匿名不可见，`enable` 可恢复；③ H9 并发限流不超发（一成功一 NULL、计数 1 行）；④ A30/A31 防误删触发器在 `BEGIN…ROLLBACK` 事务内拒绝删除；⑤ A22 按约束不做、H3 保持未验证；⑥ 矩阵 99 项更新为 **通过 48 / 未验证 14 / 未实现 37**，§18.7 同步。清理：测试账号与 `%TEMP%` 凭据删除、基线核对通过、`admin_actions` +2 审计保留。**未改需求、验收标准、D1–D10、产品代码、迁移、函数与 RLS；未 push** | 本文档第 18/18.7/20.1 节与顶部状态声明；无代码、迁移、云资源或制品变更 |
| v1.2.6 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理实施） | 阶段 3 Edge/OSS 后端落盘：① 新增 upload-init / upload-complete / upload-cancel / attachment-download-url / post-delete / account-delete / cleanup-uploads / admin-password-reset 8 个函数与配套 `_shared` 模块；② 新增 `config.toml` 逐函数 `verify_jwt`（仅 `attachment-download-url`、`cleanup-uploads` 为 false）；③ 新增 `0015_cleanup_cron.sql` 模板（`pg_cron`+`pg_net`+Vault+`purge_rate_counters()`，只写不执行）；④ 扩展 static_checks / 纯逻辑 / node_load_check；⑤ 本地检查全过，但**未部署、未执行 0015、未连接真实 OSS/dev**；⑥ 记录 0012 签名限制、管理员目标保守拒绝等已知识别边界（详见 E-12） | 新增 Edge 函数、config、0015、测试与契约记录；无前端/正式四文件/previews/tools/data/assets 变更；未 push |
| v1.2.7 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理实施） | upload-init PostObject 修复与真实链路重验：① 根因是 OSS_ENDPOINT 地域 endpoint 未补 bucket 子域、action 未固定桶根尾 `/`；② `_shared/oss.ts` 统一解析 bucket/region/explicit endpoint，PostObject action 固定桶根，成功状态 201；③ 重部署 upload-init 及 6 个 OSS 依赖函数，8/8 阶段 3 Edge 均 ACTIVE；④ 真实 dev 链路通过（upload-init 200→OSS 201→complete 200→下载 200/35 字节→匿名/他人 404→post-delete 200），基线 15/4/0 前后一致；⑤ 000 号本地测试全过（static/pure/node_load/manual/community）；⑥ 未执行 0015，001–004 本轮未重跑（历史证据见 E-10）；⑦ 已知边界见 E-13 | 仅 `_shared/oss.ts` 修复、测试、deployment 与契约记录；未改业务其余函数；未 push |
| v1.2.8 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理实施） | 对账更正：E-13 原写「0015 未执行、001–004 未重跑」，经 dev 只读实测（pg_cron+pg_net、cron 任务 active、vault 令牌、purge 函数齐全；001–004 重跑 exit 0）确认 0015 已由部署轮执行并生效，已更正 E-13 正文、边界说明与版本行；**未改需求/验收标准/产品代码，未 push** | 本文档 E-13 与版本/变更记录 |
| v1.2.9 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理实施） | 追加 E-14 上传 37 项系统验收：① 统计 31/4/2/0；② 失败 C5（扩展名-MIME 未拒，修复中）、C13a（非允许源仍可写 OSS，架构固有待定）、C13b（预检回显任意头，配置侧收窄，待定）、F9（cron 触发但 Edge 5s 超时，修复中）；③ 未实现 C12（管理员删附件范围外）、E6（前端上传 UI）；④ §18 对应 37 项状态按证据更新，C13a 预期不改待用户决定；⑤ 版本与变更记录同步。**未改需求/验收标准/产品代码，未 push** | 本文档 §18、§20.1 E-14 与版本记录 |
| v1.2.10 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理实施） | C13a 预定落档：① §18 C13a「预期」按直传架构实际改写并注明经用户 2026-11-28 同意；② C13a 状态改为「已接受（E-15）」；③ 新增 E-15 记录决定与理由；④ 版本与变更记录同步；⑤ C13b 名单给出（`content-type`，前瞻 `content-type,range`）。**未改产品代码/配置，C5/F9/B16 状态未动，未 push** | 本文档 §18 C13a、§20.1 E-15 与版本记录 |
| v1.2.11 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派验收执行代理 bob 落档） | 修复复验落档（E-16）：① §18 C5 改「通过」——`899c7d6` 增加后缀-MIME 一致性校验，mismatch 400 `VALIDATION_FAILED`/reservations=0、一致 200（stage3-impl 真实重验）；② §18 B16 复验记录——`5d75281` 把 `account-delete` 的释放失败映射为 502 `UPSTREAM_ERROR`，注入删除中失败返回 502 且保留 `deleting`/对象键（stage3-impl 真实重验）；③ §18 C13b 改「通过」——用户在阿里云控制台把桶 CORS `AllowedHeader` 收窄为 `content-type`，bob 实时预检：允许源 `content-type` 200+ACAO，`x-probe-not-allowed` 403 不回显，非允许源 403；④ §18 F9 改「部分通过」——dev 已拆 `:05 expired`/`:35 orphans` 双 cron + 30s timeout（jobid 2/3 ACTIVE），手动 expired/all/热态 orphans 200 且写 `cleanup_run`，冷态 orphans 仍 502 `UPSTREAM_ERROR`（待加固）；⑤ 新增 E-16、版本与顶部状态声明同步。**未改代码/配置/需求，未输出密钥，未 push** | 本文档 §18 C5/C13b/B16/F9、§20.1 E-16 与版本记录；maintenance.md T9/T10/T12 |
| v1.2.12 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理 bob 实施） | 社区前端上传界面落地（E-17）：① §18 E6 改「通过」；② 新增 E-17 实测证据（附件/头像/下载/错误/重签/360/无 CSP 违规）；③ §12.3 详情查询形状已含显式 attachments 列，本实现按此落地；④ 版本与顶部状态声明同步。**未改后端/需求，未输出密钥/签名 URL，未 push** | 本文档 §18 E6、§20.1 E-17 与版本记录；`community/` 前端与测试；maintenance.md T14/T15 |
| v1.2.13 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理 bob 实施） | 修复上传前标题无效的伪失败行（E-18）：① `community/assets/app.js` 增加 `precheck`/`focusTitle`，标题无效只提示并聚焦，不建行、不发 `upload-init`；`pumpQueue` 无 post_id 时丢弃行而非伪造 failed；② 同步 stub 断言与静态 K19；③ 新增 E-18 实测证据；④ 版本与顶部状态同步。**未改后端/正式四文件，未 push** | 本文档 §20.1 E-18 与版本记录；`community/assets/app.js`、`community/tests/` |
| v1.2.14 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理 bob 实施） | 修复探索页缓存陈旧（E-19）：① `exploreCache` 增 `loadedAt` + 60s TTL；② `onRoute` 从其他页进入 `/explore` 时强制失效（页内筛选仍用缓存）；③ 发布/撤回/已发布修改/评论/资料保存/管理员 moderate 成功后 `invalidateExplore()`；④ 社区资源 `?v=12→?v=13`、静态 K20 同步；⑤ 新增 E-19 只读 DB + 真实浏览器前后对比证据。**未改后端/正式四文件，未改真实帖「11111」，未 push** | 本文档 §20.1 E-19；`community/assets/app.js`、`community/index.html`、`community/tests/static_checks.py`；maintenance.md S11 |
| v1.2.15 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理 bob 实施） | 导航交互最小版（E-20）：① 发布类型弹窗（两组四类、单入口、未登录/未获批拦截）；② 我的资料就地弹窗（共用 `buildProfileEditor`）；③ 退出确认、菜单瘦身（移除管理台/账号 kicker）；④ `invalidateWiki`；⑤ `?v=14`、static 124、stub 新断言、真实浏览器 1440/360 通过。**未改后端/正式四文件/真实数据，未 push** | 本文档 §20.1 E-20；`community/assets/app.js`、`community/assets/community.css`、`community/index.html`、`community/tests/**`、本文件 |
| v1.2.16 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理 bob 实施） | 菜单与成员中心账号入口去重（E-21）：① 头像菜单移除「账号与权限」；② `#/status` 深链与 meTabs 的账号 tab 保留；③ `?v=15`、K22/ stub 断言同步；④ 真实浏览器 1440/360 通过。**未改后端/正式四文件/真实数据，未 push** | 本文档 §20.1 E-21；`community/assets/app.js`、`community/index.html`、`community/tests/**`、本文件 |
| v1.2.17 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理 bob 实施） | 页面白卡底座统一（E-22）：① 公开成员主页页头卡 + 内容卡；② 成员中心内容区 `.section-card`、gate 进卡；③ 知识库目录卡 + 内容卡；④ 详情正文/评论进 `.detail-article.page-card`；⑤ 只新增 `.page-card/.section-card` 结构类，复用现有 token；⑥ `?v=16`、static 125、stub 卡片断言、真实浏览器 1440/360/2550 通过。**未改后端/正式四文件/真实数据，未 push** | 本文档 §20.1 E-22；`community/assets/app.js`、`community/assets/community.css`、`community/index.html`、`community/tests/**`、本文件 |
| v1.2.18 | 2026-11-29 | 唯一社区集成子代理（本轮由 lead 指派执行代理 bob 实施） | 信息架构调整（E-23）：① #/me 合并本人主页+成员中心（资料卡/tabs 内容与账号/类型分组/草稿筛选）；② #/u/<自己id>→#/me，`?public=1` 预览公开页；③ 管理台拆为 #/admin 独立入口，仅管理员菜单可见，页面无 meTabs；④ 菜单最终 我的主页/我的资料/管理台/退出；⑤ `?v=17`、static 126、stub 断言、真实浏览器 1440/360 通过。**未改后端/真实数据，未 push** | 本文档 §20.1 E-23；`community/assets/app.js`、`community/index.html`、`community/tests/**`、本文件；prototype-integration.md、maintenance.md S15 |
| v1.2.19 | 2026-11-29 | 唯一社区集成子代理（本轮由 lead 指派执行代理 bob 实施） | #/me 全内联（E-24）：资料/内容/账号纵向分区；查看行内预览、编辑弹窗、撤回/删除原地确认、公开主页预览弹窗，全部不换 hash；旧 `#/status`/`#/p`/`#/me/edit`/`#/u` 深链保留；`?v=18`、static 127、stub 内联断言、真实浏览器 1440/360 管理员+pending 通过。**未改后端/真实数据，未 push** | 本文档 §20.1 E-24；`community/assets/app.js`、`community/assets/community.css`、`community/index.html`、`community/tests/**`、本文件 |
| v1.2.20 | 2026-11-29 | 唯一社区集成子代理（本轮由 lead 指派执行代理 bob 实施） | #/me 重排 + 文案清理（E-25）：资料卡操作右置、移除账号块、pending 内联申请表单、内容工具行；删除红框解释句及同批纯说明/科普；`?v=19`、static 127、stub、真实浏览器 1440/360 管理员+pending（实际提交）通过。**未改后端/真实数据，未 push** | 本文档 §20.1 E-25；`community/assets/app.js`、`community/assets/community.css`、`community/index.html`、`community/tests/**`、本文件；maintenance.md C.1/S17 |
| v1.2.36 | 2026-12-02 | 唯一社区集成子代理（本轮由 lead 指派执行代理 alice 实施，emma 集成提交） | 环境分离（双环境拓扑，详见 §4.7）：① 新建 dev 项目 `wkmhpfcsgixhxoabhwns`（`dianchuang-nav-dev`），prod 仍为 `dlveuxllnuydzlpmzcqn`（历史项目名沿用、承载线上真实数据）；② `community/config.js` 改双环境 IIFE，按 `location.hostname` 判定 dev/prod，两环境均用 `sb_publishable_` key，prod 值逐字保留；③ `index.html` / `tool-run.html` CSP 放行两个项目域与两个 OSS 桶；④ 静态断言 D1–D6b 重写、新增 S92-1…5；⑤ `supabase/tests/001` 附件尺寸断言按 0018 修正为 `104857600`。`?v=83`；static 330→336、probe 344 `FAILED=[]`；dev `001–005` 全绿、首管理员 publishable 登录 200+JWT | `community/config.js`、`community/index.html`、`community/tool-run.html`、`community/assets/app.js`、`community/tests/static_checks.py`、`supabase/tests/001_schema_contract_checks.sql`、本文件 §4.5/§4.6/§4.7/§5.3/§14.1、maintenance §B/§D/§F/§G.3 S92 |
| v1.2.35 | 2026-12-02 | 唯一社区集成子代理（本轮由 lead 指派执行代理 alice 实施，emma 集成提交） | 成员主页 S91 大改版（IA 详见 §20.2）：① 头部单卡四块（身份行 / bio / meta / 统计带），meta 用 `·` 分隔并新增双视角作品主页链接，配额由独立行降级为统计带单元格（失败「暂不可用」）；② 主行 6 作品类型 tab + owner 状态 segmented（已发布 / 草稿 / 隐藏），学习路线与网站推荐移出为「资源分享」独立面板；③ 计数口径统一「当前状态 ∩ 类型，全部 = Σ 五类」，owner 与公开同源 `listFor`；④ 溢出 priority+（`MAX_VISIBLE_TABS = 8`，当前 6 项未触发）、≤700px 横滑 + 渐隐箭头、←/→/Home/End 与 `aria-controls`；⑤ `?tab=` 深链映射与 hash 纠正（works→boards、drafts→all+status=draft、routes/sites→面板定位、公开 drafts 归一）；⑥ 命名统一 `site`=网站推荐（数据键不变，知识库「工具与站点」保留）。`?v=82`；static 322→330、probe 335→344 `FAILED=[]` | `community/assets/app.js`、`community/assets/community.css`、`community/index.html`、`community/tool-run.html`、`community/tests/static_checks.py`、`community/tests/browser_stub_probe.mjs`、本文件 §20.2、maintenance §D/§G.3 S91 |
| v1.2.34 | 2026-11-30 | 唯一社区集成子代理（本轮由 lead 指派执行代理 dave 实施） | 搜索框限宽（E-33）：`--search-max: 1400px`；探索页搜索框由与网格同宽（2550 下 1496）收窄到 1400，仍左对齐版心；知识库同一上限（列宽 918，无视觉变化）；删除 1600 档失效的 760px 上限；统计行右对齐不变（含 360 换行）。`?v=32`；static 141/141、stub `FAILED=[]`；真实数据六档 + 线上 1440/2550 实测通过 | `community/assets/community.css`、`community/index.html`、`community/tests/static_checks.py`、`community/tests/browser_stub_probe.mjs`、本文件、maintenance §D/S32 |
| v1.2.33 | 2026-11-30 | 唯一社区集成子代理（本轮由 lead 指派执行代理 dave 实施） | 探索页六项用户反馈修复（E-32）：① 统一版心（`.container` 单一宽度权威 + 搜索框取消固定窄宽 + 页头右侧统计行）；② 卡脚固定单行、作者名省略号、评论数改图标+数字且 0 条不渲染；③ 类型徽章叠封面左上角并按板卡红系/驱动墨绿系分色加图标；④ 分类/换一批/推荐·最新统一为同一套 pill，「换一批」在最新模式隐藏；⑤ 计数只留一处（统计行总数 + 分类 chip 计数，删掉「推荐 · N 条」与「全部分类 N」）；⑥ 卡脚字号与对比度上调（2.93→5.58）、时间改相对时间/MM-DD。`?v=31`；static 140/140、stub 204 条 `FAILED=[]`；真实数据 24 条七档宽度实测通过 | `community/assets/app.js`、`community/assets/community.css`、`community/index.html`、`community/tests/static_checks.py`、`community/tests/browser_stub_probe.mjs`、本文件、maintenance §C/§D/S31 |
| v1.2.32 | 2026-11-29 | 唯一社区集成子代理（bob） | 提高对比度（E-31 调整）：背景 `#f2ebdf`、卡片 .10 描边、极浅投影；`?v=30`；static 133、stub 全过；**待上线核实** | `community/assets/community.css`、`community/index.html`、`community/tests/**`、本文件、maintenance S30 |
| v1.2.31 | 2026-11-29 | 唯一社区集成子代理（bob） | 桌面 ≥1024 最少 4 列、两侧留白、卡片内部缩小（E-31 调整）；`?v=28`；static 132、stub 分档与 1024/留白断言全过；**未 push** | `community/assets/community.css`、`community/index.html`、`community/tests/**`、本文件、maintenance S28 |
| v1.2.30 | 2026-11-29 | 唯一社区集成子代理（bob） | 探索卡片响应式分档（E-31 调整）：≤599 1、600–1023 2、1024–1279 3、1280–1599 4、1600–2099 5、≥2100 6；容器 max-width 1700；`?v=27`；static 132、stub 新增 1280/1440/1920/2550 断言；**待上线核实** | `community/assets/community.css`、`community/index.html`、`community/tests/**`、本文件、maintenance S26 |
| v1.2.29 | 2026-11-29 | 唯一社区集成子代理（bob） | 探索卡片改横版 16:9、3/4 列（E-31）：1440 卡宽/高 388/339px，2550 4 列；`?v=25`；static 131、stub 全过；**待上线核实** | `community/assets/community.css`、`community/index.html`、`community/tests/**`、本文件、maintenance S25 |
| v1.2.27 | 2026-11-29 | 唯一社区集成子代理（bob） | 探索卡片恢复 4:3 媒体占位、删摘要、4/6/1 列；卡高 297.8px；`?v=24`；static 131、stub 全过；**未 push** | `community/assets/app.js`、`community/assets/community.css`、`community/index.html`、`community/tests/**`、本文件、maintenance S25 |
| v1.2.26 | 2026-11-29 | 唯一社区集成子代理（bob） | 探索卡片紧凑化（E-31）：删来源徽章、去封面/技术字段、5/7/1 列、压缩字号与内边距；`?v=23`；static 131、stub 全过；**未 push** | `community/assets/app.js`、`community/assets/community.css`、`community/index.html`、`community/tests/**`、本文件、maintenance S24 |
| v1.2.25 | 2026-11-29 | 唯一社区集成子代理（bob） | 探索卡片状态红框修复（E-30）：hover 1px 整圈 outline、focus-within 2px + 2px offset，移除左侧 inset 红条与遮挡；`?v=22`；static 131、stub 四态/360 断言全过；**未 push** | `community/assets/community.css`、`community/index.html`、`community/tests/**`、本文件、maintenance S23 |
| v1.2.24 | 2026-11-29 | 唯一社区集成子代理（bob） | 探索卡片统一（E-29）：封面不重复标题、摘要固定槽位、flex 等高、红边仅 hover、焦点 outline；`?v=21`；static 131、stub 全过；1440/2550/360 实测无溢出。**未 push** | `community/assets/app.js`、`community/assets/community.css`、`community/index.html`、`community/tests/**`、本文件、maintenance S22 |
| v1.2.23 | 2026-11-29 | 用户与真实成员（lead 转述） | 端到端人工验收：注册、登录、上传、下载正常；4.5MB ZIP 真实上传成功，页面「已就绪」（E-28）。代理仅做自动化补充与清理 | 本文档 §20.1 E-28；无代码改动 |
| v1.2.22 | 2026-11-29 | 唯一社区集成子代理（本轮由 lead 指派执行代理 bob 实施） | 上传 complete 降级（E-27）：5s HEAD/Range 超时或网络错误时 ready+verified=false，`declared_sha256` 标记；PostPolicy 仍锁 key/size/type；4.5MB/5MB/50KB/2MB 回归 ready。**未改真实用户数据，未 push** | `supabase/functions/upload-complete/index.ts`、`supabase/functions/_shared/oss.ts`、`supabase/functions/tests/static_checks.py`、maintenance K6、本文件 |
| v1.2.21 | 2026-11-29 | 唯一社区集成子代理（本轮由 lead 指派执行代理 bob 实施） | 根站废除 + 官方工具链接修复（E-26）：根 index 跳转页、删根专用 style/app；保留 data/tools/品牌资产；resolveOfficialUrl 修 tools 404；社区 ?v=20、static 129；本地浏览器通过。**未改 data/tools/品牌资产，未 push** | 本文档 §20.1 E-26；`index.html`、`AGENTS.md`、`docs/contracts/maintenance.md`、`community/assets/app.js`、`community/index.html`、`community/tests/static_checks.py` |

### 20.1 实施证据日志（2026-11-24）

仅记录以下各条在真实 dev 项目 `dianchuang-community-dev` 的执行或只读核验结果；**不把完整 RLS、附件上传/下载、管理员权限矩阵或并发行为标为通过**。

| # | 实际执行 | 结果 |
| --- | --- | --- |
| E-01 | 用户整批执行 `supabase/manual/001_initial_install.sql`（内含 0001–0012 与 `supabase/tests/001_schema_contract_checks.sql` 的目录级断言） | 成功（`Success. No rows returned`）；001 内嵌目录检查通过 |
| E-02 | 旧版 `supabase/tests/002_rate_limit_behaviour.sql` 首次执行失败；修正版随后在真实 dev 执行 | 旧版失败：`P0001 FAIL: 窗口内应只留下 2 行计数，实际 1`；根因是测试自身把“同一 key/窗口的 `count=2`”误写成“2 行”，`0008` 未改；修正版成功（`Success. No rows returned`） |
| E-03 | 2026-11-24 用户在同一 dev 项目的 SQL Editor 执行首管理员一次性初始化模板 `supabase/manual/002_bootstrap_first_admin.sql`（4 个占位符已替换；英文 SQL） | 实际执行成功，返回 1 行：`status=approved`、`role=admin`；仅证明一次性初始化流程可执行，**不证明 admin-review 或完整权限矩阵通过** |
| E-04 | 2026-11-25 用户在同一 dev 项目的 SQL Editor 整批执行 `supabase/manual/003_account_workflows.sql`（0013 + 003 目录检查；执行至第 727 行 commit） | 成功（`Success. No rows returned`）；**仅证明 0013 SQL 安装与 003 目录断言通过，不证明 Edge HTTP、真实注册/审批、并发/CORS 或完整权限矩阵通过** |
| E-05 | 2026-11-25 用户确认完成 A 批准、B 拒绝、C 批准；本次只读公开 profiles 查询见 A/C status=approved；B 未出现在公开 profiles（rejected 不在公开表），**仅来自用户确认，未独立证明**；v3 的 Alt+Tab 状态保持经用户人工验收通过 | A/C 有公开 profile 证据；B 仅用户确认；未读取任何测试邮箱/密码/私密字段；普通首次云端加载耗时**未宣称解决** |
| E-06 | 2026-11-25 用户人工反馈：P3 后首次加载体验有所改善，但仍约一秒多，**未精确计时**；仍受单次跨境 RTT 影响。注册/管理员审批切片用户当前接受；C 已批准、D 保持 pending 无需处理 | 人工体感口径，非仪器计时；**不宣称低于 1 秒或精确提速比例**；不含测试邮箱/密码/私密字段 |
| E-07 | 2026-11-25 使用官方 CLI v3.4.0 db query --remote 对唯一 dev 执行 manual/004_content_workflows.sql（单事务）成功；只读 SELECT 核对 4 个 0014 函数存在、SECURITY DEFINER、固定 search_path、仅 service_role EXECUTE；`tests/004` DO 检查通过；部署 post-mutation/post-update-published/comment-create/admin-moderate 后 7 函数 ACTIVE/verify_jwt=true；CORS 允许 Pages/127/localhost:8123、其他 403 | 真实 SQL 安装/目录/部署/CORS 证据；**未调用真实发布/评论/审批业务**；未输出任何 PAT/DB 密码/service_role/Authorization；不含测试邮箱/密码/私密字段 |
| E-08 | 2026-11-28 由 lead 指派执行代理做只读核验：① 6 组可跑脚本全通过——`community/tests/static_checks.py` 113/113、`community/tests/browser_stub_probe.mjs` 122/122（`FAILED=[]`，consoleErrors 与 exceptions 均空）、5 个 DOM 探针 5/5 `ok:true`、`supabase/manual/edge/node_load_check.mjs` 7/7 bundle、`supabase/functions/tests/static_checks.py` 与 `run_pure_cases.ts` 各 PASS，全部 exit 0；② 匿名真实只读——`posts?status=eq.draft` 与 `status=eq.hidden` 均 200 且返回空数组、`profile_private`/`admin_actions`/`rate_counters` 与匿名 `profiles?select=*` 均 401、7 个 Edge 函数无 JWT 全部 401、`community/index.html` 在 1440/360 无横向溢出、`file://` 走 HTTPS 闸门、consoleErrors 与 exceptions 为空；③ 第 18 节 98 项矩阵结论为 11 通过 / 8 部分 / 79 未验证 | 6 组脚本真实执行、exit 0；**未验证主因**：无 pending/rejected/disabled/deleting/approved/admin 测试账号凭据（且不得自行注册），本机无 psql/CLI/DB 密码无法复跑 `supabase/tests/001–004`，上传/OSS 链路（upload-init、upload-complete、attachment-download-url、post-delete、account-delete、cleanup 与 `0015_cleanup_cron.sql`）未实现，故 C1–C18 等按「未实现」记录、不按「待复测」处理；环境仅 `dianchuang-community-dev`（仓库内仅 1 个 Supabase 主机），零写操作，工作区与提交 `ddefe11` 一致；未输出任何 key/token/账号值 |
| E-09 | 2026-11-28 CLI 定位与只读 DB 核验（更正 E-08 的「无 DB 访问方式」表述）：① CLI 不在 PATH，实际位于 `%LOCALAPPDATA%\SupabaseCLI\supabase.exe`，`supabase --version` = `3.4.0`；② `supabase projects list` 可用（已登录，无需环境变量），唯一项目为 `dianchuang-community-dev`（ref `dlveuxllnuydzlpmzcqn`，Southeast Asia (Singapore)，2026-11-24 创建）；仓库未 link（`supabase\.temp` 仅含 `cli-latest`，无 `supabase/config.toml`、无 `.supabase/`）；③ `supabase db query --read-only --remote=<ref>` 可用，会话用户 `supabase_read_only_user`、PostgreSQL 17.12；④ `tests/001`、`tests/003`、`tests/004` 均为 DO 块脚本，CLI `--read-only` 只允许 SELECT/WITH/VALUES/TABLE/SHOW/EXPLAIN，**明确拒绝 DO**，故三者未执行；`tests/002` 含 1 处 INSERT、1 处 DELETE、4 处 SET ROLE，按本轮约束不执行；⑤ 补充只读目录核对：public 7 表全部启用 RLS，13 条策略的名称与命令同 `tests/001` §3 的期望集合逐条一致，每表条数 3/1/4/2/3/0/0 与期望一致，public 函数 30 个、索引 25 个、非内部触发器 7 个；6 个 RPC（`account_apply`/`admin_review`/`post_mutation`/`post_update_published`/`comment_create`/`admin_moderate`）均 SECURITY DEFINER 且 `search_path=public, pg_temp`，EXECUTE 矩阵 anon=false、authenticated=false、service_role=true；`profiles.quota_bytes_used`（anon/authenticated）、`attachments.object_key`（anon）、`posts.status` 与 `profiles.status` 的 authenticated UPDATE 列权限均为 false | 只读会话下取得的目录级一致，**属结构核对，不替代第 18 节行为验收**（A/B/C/H 仍需真实账号与写路径）；`supabase_migrations.schema_migrations` 不存在，与「安装走 manual SQL、非 CLI migration 记录」一致；CLI 对托管目标统一显示 `production` 标签，是该命令的默认标注，实际目标是 dev 项目；未执行任何写操作、未 link、未 push，未输出任何 token/密码/密钥 |
| E-10 | 2026-11-28 全授权行为级核验（仅 dev `dlveuxllnuydzlpmzcqn`）：① 阶段 A：`tests/001`/`003`/`004` 以 `db query --remote` 执行 → exit 0、无异常输出；`002` 确认 `begin;`…`rollback;` 且无 COMMIT 后执行 → exit 0，随后只读核对 posts=4、comments=1 与执行前一致。② 阶段 B：经 `projects api-keys` 取到 service_role（值仅入 `%TEMP%`、用后删除，未出现在任何输出/文件）。③ 阶段 C：Auth Admin API 建 7 个 `dc-test-<state>@example.com` 账号（`email_confirm=true`，随机密码仅存 `%TEMP%`），按 0002/0003 约束写 profiles（昵称「测试-勿用-*」、approved 带 `approved_at`）与 profile_private；admin 账号按 manual/002 同款方式置 `app_metadata.role=admin`（未执行 manual/002 脚本本身）。④ 阶段 D：43 项通过（§18.7），关键证据——A5/A6 未获批状态读公开列表 200 且 0 行；A11 伪造 author_id 403/42501；A9/A10 列权限 403/42501；A16 admin-read 200、字段仅 `created_at,nickname,status,user_id`、`cache-control: no-store`；A17 伪 `is_admin` 403 FORBIDDEN；A20 停用账号建草稿 403、评论被拒；A28 对 approved 执行 reject → 409 `STATE_CONFLICT`；A29 作者置 disabled 后匿名返回 `[]`、恢复后可见；B1–B8、B10、B13 发布/撤回/再发布/隐藏/恢复/精选/编辑/评论/昵称唯一/再申请全链路符合预期；A32 service_role 六表 DML 可用、`admin_actions` update/delete 均 `insufficient_privilege`；A33 跨 owner 前缀 `object_key` 被 CHECK 拒绝。⑤ 未验证：B14 触发 `RATE_LIMITED` 429、A22 无「最后一名管理员」场景、A30/A31 无附件 fixture、H3 无法合法构造过期 JWT、H9 未做并发、E 类浏览器项未开浏览器。⑥ 清理：删除 7 个测试 Auth 用户（级联清空其 profiles/posts/comments/private），残留核对 profiles=15、posts=4、comments=1、profile_private=15、attachments=0、测试用户=0；`admin_actions` 20→24（4 条审批审计，append-only 不可删，如实保留）；`%TEMP%` 凭据与 runner 已删；`supabase/.temp` 已清 | 真实 HTTP/DB 调用；**未改任何产品代码/迁移/函数/RLS**；CLI 对托管目标显示的 `· production` 是命令默认标注，实际目标始终为 dev 项目；未对其他项目执行、未 `supabase link`、未 push；密钥/JWT/密码零输出 |
| E-11 | 2026-11-28 收尾轮（dev `dlveuxllnuydzlpmzcqn`，仅新建 `dc-test-*` 数据，真实数据全程只读）：① B14 approved 再申请：以与库内 `profile_private` 一致的 real_name/student_id 调用 → HTTP 200 `{status:"approved"}`，状态未降级；首次 400 `VALIDATION_FAILED` 系夹具 student_id 与库内不一致触发「真名/学号不可篡改」保护（`0013_account_workflows.sql` approved 分支），非产品缺陷；② B9：测试 admin 对测试 approved 账号执行 `admin-review disable` → 200，profile=disabled、其已发布内容 status=hidden、匿名列表与评论均 0 行；`enable` 恢复 → 200；③ H9：两个并发 CLI 会话对同一 key、`p_limit=1` 调用 `consume_rate_limit` → 一个返回 1、另一个 `NULL`，`rate_counters` 仅 1 行且 `count=1`（不超发），测试 key 已删；④ A30：`BEGIN` 事务内造 post + `ready` 附件后 `delete from posts` 被防误删触发器拒绝；A31：同事务造 `avatar` 附件后 `delete from profiles` 同样被拒（RAISE 后整体回滚，跑后核对 `attachments=0`）；⑤ A22 按本轮约束不做（需动真实管理员，保持未验证）；H3 仍无法合法构造过期 JWT | 清理：3 个测试账号全部删除；基线核对 profiles=15、posts=4、comments=1、profile_private=15、attachments=0、`dc-test-*` 用户=0、H9 计数行=0；`admin_actions` 24→26（+2 条 disable/enable 审计，append-only 保留）；`%TEMP%` 凭据/runner 与 `supabase/.temp` 已删；未改产品代码/迁移/函数/RLS，未 push |
| E-12 | 2026-11-28 阶段 3 后端本地实施（未部署、未连接 dev/OSS、0015 未执行）：① 新增 `upload-init`/`upload-complete`/`upload-cancel`/`attachment-download-url`/`post-delete`/`account-delete`/`cleanup-uploads`/`admin-password-reset` 8 个函数；② 新增 `_shared/{oss,attachment_policy,store,read_all,anon_ratelimit,security,stage3_validate,optional_auth,admin_auth}.ts`；③ `config.toml` 逐函数 `verify_jwt`，仅 `attachment-download-url`/`cleanup-uploads` 为 false；④ 0015 清理模板只写不执行；⑤ 本地验收：functions static PASS/exit 0、纯逻辑 PASS/exit 0、`node_load_check` 15/15 PASS/exit 0、community static 113/113/exit 0、既有 `manual/edge/static_checks.py` 7/7/exit 0；⑥ 边界：0012 `reserve_upload` 不接收 attachment_id，object_key 第二段使用独立服务端 UUID；管理员目标注销保守拒绝（缺 §7.9 要求的事务级全局锁 RPC）；下载 URL 不覆盖 `response-content-type`（对象 Content-Type 由 PostPolicy 锁定）；重置 `expires_at` 按 3600 秒展示，实际由 Auth OTP 配置控制；`account_delete` 审计在 Auth 删除成功后写入，若审计写入失败则账号已删；新函数未生成 Dashboard 单文件 bundle，node_load 直接加载生产源 | 仅本地代码/测试证据；**未部署、未执行 0015、未连接真实 OSS/dev、未输出任何密钥/token/签名 URL**；第 18 节不因本行改为通过 |
| E-13 | 2026-11-28 upload-init PostObject 修复与真实链路重验（dev `dlveuxllnuydzlpmzcqn`）：① 根因：上传 action 直接使用 OSS_ENDPOINT 的 host；当 secret 是地域 endpoint 时未补 bucket 子域，且 action 未固定桶根尾 `/`，浏览器 multipart POST 到错误桶根返回 404。② 修复：`_shared/oss.ts` 新增 `resolveOssEndpoint`，兼容完整 bucket 域名/地域 endpoint，拒绝其他 bucket 与带路径 endpoint；PostObject action 固定为 `https://dianchuang-nav-files.oss-cn-hangzhou.aliyuncs.com/`；`success_action_status=201`，对象键仍在表单 `key`，policy 条件不变。③ 部署：upload-init 重部署；经 lead 授权后 upload-complete/upload-cancel/attachment-download-url/post-delete/account-delete/cleanup-uploads 一并重部署；8/8 阶段 3 Edge 均 ACTIVE。④ 真实链路（dc-test-* owner/other）：基线 profiles=15/posts=4/attachments=0；upload-init 200，action 为桶根；真实 OSS PostObject 201；upload-complete 200 `ready`；attachment-download-url 200；真实签名 GET 200、35 字节与上传内容一致；匿名 404 `NOT_FOUND`；其他 approved 成员 404 `NOT_FOUND`；post-delete 200、`removed_objects=1`，删除后 attachments/posts 均为 0；清理后基线 15/4/0。⑤ 本地测试：functions static PASS/exit 0、纯逻辑 PASS/exit 0、node_load 15/15 PASS/exit 0、community static 113/113、manual edge static 7/7。⑥ 0015 由随后部署轮执行并经本次对账核实（2026-11-28）：`pg_cron` 与 `pg_net` 均启用、cron 任务 `cleanup-uploads-hourly` schedule `0 * * * *` 且 active=true、Vault 含 `cleanup_uploads_token`、`purge_rate_counters()` 存在；001–004 本次对账重跑全部 exit 0；secrets 已配置到足以完成真实链路，未读取/输出值。⑦ 部署根因：Edge 函数部署时内联 `_shared`，共享模块改动必须逐函数重部署才生效。⑧ 已知边界：管理员目标注销保守拒绝；object_key 第二段为独立 UUID；下载不覆盖 `response-content-type`；重置 `expires_at` 按 3600 秒展示 | 真实上传/核验/签名下载/越权/删除链路通过；0015 已由部署轮执行并核实、001–004 对账重跑通过；第 18 节不因本行改为通过；未输出任何密钥/token/签名 URL；未 push |
| E-14 | 2026-11-28 上传 37 项系统验收（dev；bob 独立抽查 16 项）：**31 通过 / 4 失败 / 2 未实现 / 0 未验证**。组1 C1–C18（15/3/1）：C5 扩展名-MIME 不一致未被拒（代码修复中）、C13a 非允许源仍能写入 OSS（OSS 简单 POST 不回 CORS 头但对象已写，架构固有，待用户定夺）、C13b 预检回显任意请求头（需在桶 CORS 收窄 AllowedHeader，待定）、C12 管理员删附件本阶段范围外未实现；组2 A13–A15/A21/A24/A25/A34 全通过（7/0）；组3 B11/B12/B15/B16 全通过（4/0；B16 以 release 配额守卫注入同一失败分支，未注入真实 OSS 5xx）；组4 H4/H5/H10/H11 全通过（限流先读 rate_counters 再预置，单账号真实调用 ≤3 次，H5 按契约第 21 次）；组5 F7 通过、F9 失败（cron 任务已 active 并触发，但 Edge 调用 5s 超时、无 cleanup_run 记录 → 定时清理实际未完成，修复中）；E6 前端上传 UI 未实现（前端接线属另任务）。清理：profiles=15、posts=4、comments=1、attachments=0、profile_private=15、dc-test=0、OSS `u/` 对象=0；`admin_actions` 26→87（append-only 保留）；另清理 2 个历史孤儿对象 | 证据：verify37 原始产物 + bob 独立抽查；未改产品代码；C13a 契约预期暂不改，待用户决定；未输出任何密钥/token/签名 URL；未 push |
| E-15 | 2026-11-28 C13a 预期修正决定（经用户明确同意）：① 事实：OSS 简单表单 POST 不按 Origin 拒绝，非允许源仍可写入对象，仅不返回 CORS 头；本次 E-14 实测为此现象；② 决策：接受现状——将 §18 C13a 预期改为符合直传架构实际的表述（浏览器不可读响应、对象可能已写入；上传须持 `upload-init` 签发的 PostPolicy，仅获批成员可得，残余风险有限），C13a 状态改判「已接受」；③ 理由是改用后端中转上传需新增函数与带宽成本，收益与风险不成比例，且签名门槛已限制写入者身份 | 经用户 2026-11-28 明确同意；**未改任何需求、验收标准以外的既有条目，未改产品代码/配置，未 push**；C13b 另按配置侧收窄处理（名单 `content-type`，待用户控制台执行） |
| E-33 | 2026-11-30 搜索框限宽 1400px（用户反馈：2550 下搜索条被拉到 2000+，希望「限到 1400 左右更精致」）：① 新增 token `--search-max: 1400px`，`.search-box` 上限由 680/760px 改为该 token；`#view-explore .search-box` 由 `max-width: none` 改为 `var(--search-max)`，搜索框**左对齐版心**（无自动左右外边距），高度 54/50、圆角 999、input 16px、占位符与 `kbd /` 全部不变；② 知识库 `.wiki-main .search-box` 统一为同一上限（其列宽 918px < 1400，实测无视觉变化），删除 `@media (min-width: 1600px)` 里已失效的 `.search-box { max-width: 760px }`；③ 统计行 `N 条成员作品` 加 `margin-left: auto`，任何宽度都右对齐到版心右边界（含 360 换行）。真实数据 24 条实测（Edge headless，`clientWidth` 基准，搜索框左边界 = 网格左边界、统计行右边界 = 网格右边界、无横向溢出、console/CSP 为空）：**1024 = 849px（80..929，占视口 82.9%）**；**1440 = 1265px（80..1345，87.8%）**；**1600 = 1400px（80..1480，网格右 1505，87.5%）**；**1920 = 1400px（204.5..1604.5，72.9%）**；**2550 = 1400px（519.5..1919.5，网格右 2015.5，54.9%；改前为 1496px）**；**360 = 324px（18..342，90%，统计行右边界 342）**。`?v=32`；`static_checks.py` 141/141（新增 P10i 搜索框限宽与共用上限）、`browser_stub_probe.mjs` 全量 `FAILED=[]`（新增 `explore_search_cap_2550`、`explore_stat_right_2550`、360 搜索框左边界/统计行右边界、`wiki_search_cap`）。**已上线核实**：push `5228d0a` → CI `static-checks` run 46285387980 success（11s）、`pages-build-deployment` run 46285387569 success（26s）；线上 `community/index.html` 200 且 `?v=32` 六处、`community.css?v=32` 200 且含 `--search-max: 1400px`；headless Edge 线上实测 1440 搜索框 1265（80..1345）、2550 搜索框 **1400**（519.5..1919.5，网格右 2015.5），统计行右边界与网格一致、无溢出、console/exceptions 为空 |
| E-32 | 2026-11-30 探索页六项用户反馈修复（仅前端；真实数据只读复核，未改任何内容数据）：① **统一版心**——`.container` 成为探索页唯一宽度权威（`min(1560px, calc(100vw - 96px))`），`.explore-wrap` 去掉自带 max-width；搜索框由固定 680/760px 改为与网格同宽（`#view-explore .search-box { max-width: none }`）；页头右侧加极简统计行 `24 条成员作品`（宽屏右对齐，窄屏跟随标题左对齐，搜索时让位给命中数）。② **卡脚**——`flex-wrap: nowrap` + 作者名 `text-overflow: ellipsis` + `min-width: 0`，评论数改「图标+数字」（复用 `message` sprite，0 条不渲染）。③ **类型徽章**——移到封面左上角浮层（`.card-flags` absolute 10/10），板卡 `#8c1f19 on #fbeae6` + 芯片图标，驱动 `#455436 on #e8ede1` + 代码图标（新增 `--olive-deep` token），省掉卡身一行；精选标记同排。④ **控件统一**——分类 / 换一批 / 推荐·最新 共用同一套 pill（13.5px、999px、白底，选中墨色实心），「换一批」改为 `.chip` 且「最新」模式 `hidden`。⑤ **去重**——状态行删除「推荐 · N 条」前缀（只在搜索时输出命中数），`全部分类` chip 去掉数字，总数只在统计行出现一次。⑥ **时间与对比**——卡脚 10.5→12.5px（360 档 13px）、`--faint→--muted`（对比 2.93→5.58），时间改相对时间（`N 分钟/小时/天前`，≥30 天回落 `MM-DD`，跨年补年份）。真实数据 24 条（板卡 13 / 驱动 11）七档实测（Edge headless，`clientWidth` 基准，推荐视图）：**1024=4 列 198.8×199.4、版心 80..929、留白 80/80**；**1280=4 列 262.8×237.9、80..1185、80/80**；**1440=4 列 302.8×260.4、80..1345、80/80**；**1600=5 列 261×236.9、80..1505、80/80**；**1920=5 列 275.2×244.9、204.5..1700.5、204.5/204.5**；**2550=6 列 224.3×216.3、519.5..2015.5、519.5/519.5**；**360=1 列 324×259、18..342、18/18**；每档标题区/搜索/筛选/网格四者左右边界完全一致、卡脚同排等高（桌面 37px、360 40px，无换行/无溢出）、时间 `4 天前/1 天前/5 小时前`、评论数只在有评论的卡上出现、`最新` 模式换一批 `hidden`、无横向溢出、console/exceptions/CSP 违规均为空、reduced-motion 下卡片正常（animation 0.001s）；对比度实测：卡脚时间/评论 5.58、作者名 11.82、统计行 5.12、板卡徽章 7.75、驱动徽章 6.85、标题 17.70。`?v=31`；`static_checks.py` 140/140、`browser_stub_probe.mjs` 204 条记录 `FAILED=[]`（新增版心同边界/卡脚单行/作者省略号/徽章分色叠封面/控件统一/换一批隐藏/去重/时间格式/卡脚可读性/芯片焦点环断言，并修掉探针自身的夹具卫生缺陷：先清 localStorage 再首次加载，避免重复运行时 401 污染 consoleErrors）。**已上线核实**：push `73183f7`（代码）与随后文档提交 → CI `static-checks` run 46283018996 success（17s）、`pages-build-deployment` run 46283018522 success（26s）；线上 `community/index.html` 200 且 `?v=31` 六处、`community.css?v=31` 与 `app.js?v=31` 200 且含 `.card-flags`/`fmtRelativeDate`；headless Edge 实测线上 1440=4 列 302.8×260.4、版心 80..1345、留白 80/80；2550=6 列 224.3×216.3、519.5..2015.5、留白 519.5/519.5；360=1 列 324×259、18..342、留白 18/18；卡脚单行等高（37/37/40）、类型分色带图标、`换一批` 在 latest `hidden`、console/exceptions 为空 |
| E-31 | 2026-11-29 探索卡片：恢复媒体位 + 去摘要 + 横版：顶部 **16:9** 媒体位（当前无 cover 字段，统一浅色占位；有图时 object-fit:cover），删除「成员分享」来源徽章、封面技术字段与卡片摘要；卡身仅类型/精选/标题/元信息；网格按视口分档：**≤599=1、600–1023=2、1024–1279=3、1280–1599=4（笔记本）、1600–2099=5、≥2100=6**；360 单列。16:9 媒体；桌面 ≥1024 最少 4 列；实测 1024 **198.8×220.5px**（4 列）、1280 **262.8×235.4px**（4 列，宽>高）、1440 **302.8×257.9px**（4 列，宽>高）、1600 **261×234.4px**（5 列）、1920 **275.2×242.4px**（5 列）、2550 **224.3×236.1px**（6 列）、360 **324×283.7px**；两侧留白 1024/1280/1440/1600 约 80/95px，1920 约 205/220px，2550 约 520/535px；容器 max-width `min(1560px, calc(100vw - 96px))`。标题 16px（1024 档 15px）、元信息/脚注 10.5px、内边距 9/11；hover/focus 整圈 outline 不变。**2026-11-29 对比度提升：页面底 `#faf7f1`→`#f2ebdf`，卡片统一 `--card-edge rgba(27,24,19,.10)` + `--card-shadow`，正文对比仍 ≥5.12:1**；`?v=30`；static 132/132、stub 分档断言全过；此前 3:4 竖版经用户评审后回退（revert `695c5b3`），现为横版响应式。 |
| E-30 | 2026-11-29 探索卡片状态红框修复：原 hover 使用 `inset 3px 0 0` 只在左边画红条，且 inset 阴影被 `.card-cover` 背景遮住；改为整圈 `outline`（hover 1px、`focus-within` 2px + 2px offset），圆角连续、绘制在封面之上；无静态选中红边。`?v=22`；static 131/131、stub hover/focus 四边 ring、360 无溢出断言通过；截图见临时目录。 |
| E-29 | 2026-11-29 社区探索卡片统一：① 封面不再重复标题/摘要（板卡仅显示主控芯片/尺寸/标签，驱动仅显示 platform/language/features；无属性时留统一视觉底）；② 卡身固定为「类型徽章/标题/摘要（缺失时隐藏占位槽）/元信息」，标题与摘要各留两行基线，卡片 flex 等高、页脚贴底；③ 移除静态 `is-viewed` 红边，红边只表示 hover，键盘焦点用 `focus-visible` outline；④ 社区 `?v=21`；static 131/131、stub 新增标题唯一/占位槽/元信息对齐/无静态红边/hover/三断点断言全过；1440/2550 元信息脚基线分别 788.5/856.9px，360 单列无溢出。 |
| E-28 | 2026-11-29 **用户与真实成员完成端到端人工验收**（不是代理自测）：注册、登录、上传、下载均正常；其中一次 **4.5MB ZIP 真实上传成功**，页面附件行显示「4.5 MB · 已就绪」；发布后附件下载可用。代理仅补充了自动化/接口取证与测试数据清理，人工验收结论由用户与真实成员给出。 |
| E-27 | 2026-11-29 上传 complete 跨国 OSS 读取降级：`upload-complete` 先以 5s 短超时 HEAD/Range 做 size+magic 校验；若 OSS HEAD/Range 超时/网络错误，不再 502，而是保留已 201 上传对象、`commit_upload` 置 ready，响应 `verified:false`，并用 `declared_sha256=64×0` 标记未二次校验（无迁移；PostPolicy 已锁 key/size/content-type）。4.5MB ZIP、5MB PDF、50KB ZIP、2MB PNG 均 complete 200 ready、verified=false；Edge→OSS 探测 10/10 成功（70–428ms），但 upload-complete 读取当前仍超时，故走降级。安全边界见 maintenance K6；未 push | 证据：dev Edge/OSS 真链路 + 静态/纯逻辑；真实用户内容未改 |
| E-26 | 2026-11-29 根正式入口站废除 + 官方工具链接归一化：① 根 `index.html` 改为极简跳转页（meta refresh + `location.replace('./community/')`），删除根专用 `assets/style.css`、`assets/app.js`；`data/links.js`、`tools/**`、品牌 assets 保留（社区 `../data/links.js`、logo/favicon/字体依赖）；② 社区 `community/assets/app.js` 新增 `resolveOfficialUrl()`，把 `tools/...` 归一化为 `../tools/...`，修复知识库官方工具在 `/community/` 下打开 404；`http(s)` 原样；③ `community/index.html` 删除指向 `../index.html` 的闸门回环链接，社区资源 `?v=20`；④ static 129/129（新增根跳转/根资源删除/共享资源保留断言），真实浏览器：根 `/` 落 `/community/`，官方工具实际打开 `/tools/esp32s3-pin-planner.html` 200，1440/360 无溢出、CSP/console 正常 | 证据：本地真实浏览器 + static；未改 data/tools/品牌资产；未 push（待上线） |
| E-25 | 2026-11-29 「我的主页」重排 + 清理解释性小字：① **资料卡**：头像/昵称/状态徽章/方向/简介/配额，操作按钮移到卡片右侧（360 换行），删除卡内隐私说明句；② **不再有“账号与权限”块**：已获批只保留昵称旁状态徽章；pending/rejected 在资料卡下方出现可操作的内联“更新申请/重新提交申请”表单（真实姓名+学号，昵称从资料带入、不重复显示），提交后原地刷新、hash 仍 `#/me`；③ **内容区**：筛选 chip 与「发布内容」同一工具行，按类型分组与条目操作；删除底部“草稿仅自己可见…”说明；④ 删除红框全部文案（资料卡隐私说明、内容卡底部说明、账号已获批说明、发布即公开说明），并清理同批纯说明/科普：公开主页“这是你的公开主页”、关于页隐私说明、探索页 demo-note/空态括注、评论 composer 提示、管理台“本阶段不做…”、注册/申请/新建/编辑表单的 fieldset 说明；保留状态徽章、字段标签、错误提示、按钮与导航文案；⑤ 社区资源 `?v=19`；static 127/127、stub 全过；真实浏览器 1440/360 管理员：无红框文案、无账号块、昵称页内仅一次、状态在资料卡、查看/编辑/撤回/公开预览 hash 均 `#/me`；pending：内联表单可见且实际提交成功、hash `#/me`；无横向溢出、reduced-motion、CSP、console/exceptions/401 均 0；测试账号与内容已清理 | 证据：真实浏览器 + stub/static；「11111」等真实数据未改；未改后端；未 push |
| E-24 | 2026-11-29 「我的主页」#/me 全部内联（用户要求“所有东西都在一个页面里，不再跳转”）：① **纵向分区**：资料卡（头像/昵称/状态/方向/简介/配额+编辑资料弹窗+公开主页预览）、内容区（全部/已发布/草稿/被隐藏筛选+类型分组+操作）、账号与权限区（已获批说明；待审批/被拒直接内联申请/重交表单），**页面不再有 meTabs 链接**；② **内容操作不跳页**：查看→行内展开预览（标题/摘要/类型详情/附件摘要/评论数，按需一次 `getMyPost`+`listComments`），编辑→`openDialog` 复用 `contentForm`（max-height 80vh，保存后原地刷新），撤回/删除草稿→确认弹窗原地更新；③ **查看公开主页→同页弹窗**（他人视角：头像/昵称/状态/方向/简介/已发布列表，不含草稿/账号）；④ 旧路由 `#/status`、`#/u/:id`、`#/p/:id`、`#/me/edit/:id` 全部保留作深链兜底，#/me 内不再跳转；⑤ 一次渲染只查一次主资料（approved 用 `getPublicProfile` 取公开字段，pending 回退 `getMyProfile`）+ 一次 `listMyPosts`，不重复拉整页；⑥ 社区资源 `?v=18`；static 127/127、stub 全过；真实浏览器 1440/360 管理员与待审批账号：`location.hash` 全程 `#/me`（查看/编辑/撤回/账号区/公开预览），pending 内联表单可见、无横向溢出、reduced-motion、CSP 零违规、console/exceptions/401 均 0；旧深链打开正常；测试账号与内容已清理 | 证据：真实浏览器 + stub/static；「11111」等真实数据未改；未改后端；未 push |
| E-23 | 2026-11-29 信息架构：合并「我的主页 / 成员中心」，拆出「管理台」：① **#/me 合并版**：资料页头卡（头像+昵称+状态+方向/简介+配额+「编辑资料」弹窗+「查看公开主页」）、tabs 仅「内容与草稿 / 账号与权限」（账号 tab 仍链 `#/status` 完整页）、内容按「板子与驱动 / 学习路线 / 网站推荐」分组，保留状态筛选（全部/已发布/草稿/被隐藏）与查看/编辑/撤回；② **公开成员主页** `#/u/:id` 保留给他人访问，本人旧链接 `#/u/<自己id>` 重定向到 `#/me`（`parseRoute` + `history.replaceState`），显式 `?public=1` 可预览自己的公开页且「返回我的主页」回 `#/me`；③ **管理台**从 meTabs 移除，改为 `#/admin` 独立入口，头像菜单仅 `isAdminHint()` 时显示「管理台」；`#/admin` 原有管理员校验/拒绝逻辑不变，页面不再渲染成员中心 tabs；④ 菜单最终：我的主页（`#/me`）/ 我的资料（弹窗）/ 管理台（仅管理员）/ 退出登录，移除「成员中心」「账号与权限」重复项；⑤ 一次渲染复用 `getMyProfile`+`listMyPosts`，不重复查 posts；⑥ 社区资源 `?v=17`；static 126/126、stub 全过；真实浏览器 1440/360：管理员菜单 4 项含管理台、#/me 合并页含草稿筛选与类型分组且无管理台 tab、#/admin 可进并切「内容管理」、本人旧链接跳 #/me、self `?public=1` 有「返回我的主页」、他人公开页无草稿/账号、非管理员菜单无管理台且 #/admin 拒绝、匿名 #/admin 登录引导、#/me gate、360 无溢出、reduced-motion、CSP 零违规、console/exceptions 0；测试账号已清理 | 证据：真实浏览器 + stub/static；「11111」等真实数据未改；未改后端；未 push |
| E-22 | 2026-11-28 视觉：页面白卡底座统一（用户拍板 A 方案）：① **公开成员主页** `#/u/:id`：页头（返回/头像/昵称/状态/说明）进 `.page-card.profile-header-card`，tabs + 列表/空态进 `.page-card.profile-content-card`；② **成员中心** `#/me`：资料卡保持原 `.profile-card`，内容/筛选/列表/空态/说明进 `.section-card`，匿名与未获批 gate 也进白卡；③ **知识库** `#/wiki`：左目录 `.wiki-dir.page-card`，右侧搜索+列表/空态 `.wiki-main.page-card`；④ **内容详情** `#/p/:id`：正文/附件/评论进 `.detail-article.page-card`，右 rail 原 `.rail-card` 保留；⑤ 只新增 `.page-card/.section-card/.card-hd/.card-bd` 结构类（实际用前两类），全部复用现有 `:root` 白卡/圆角/描边/阴影 token，未新增颜色或字体；360 下内边距 18px/圆角 16px；⑥ 社区探索与发布表单本就为卡片/表单，不改。真实浏览器 1440/360/2550：四页卡片均为 `rgb(255,255,255)`、圆角 16–18、内边距 18–28，用户主页空态/成员中心空态/详情评论均在卡内；360 四页 `scrollWidth=innerWidth` 无溢出；2550 无溢出；reduced-motion、CSP 零违规、console/exceptions 0；社区资源 `?v=16`；static 125/125、stub 全过（新增 user/me/wiki/detail 卡片断言与空态在卡内断言）；测试账号已清理 | 证据：真实浏览器 + 截图（%TEMP%，不入库）+ stub/static；未改后端/正式四文件/真实数据；未 push |
| E-21 | 2026-11-28 菜单与成员中心账号入口去重：① 核实 `#/status` 与成员中心「账号与权限」tab 的关系——`meTabs()` 本身是导航链接（`{key:"account",label:"账号与权限",href:"#/status"}`），tab 点击即进入同一个完整 `#/status` 页面，不存在“摘要 vs 完整表单”之分；② 从头像菜单移除重复的「账号与权限」项，最终菜单为 **我的主页 / 成员中心 / 我的资料 / 退出登录**；③ `#/status` 深链与成员中心 tab 均保留，账号与权限功能不丢；④ 社区资源 `?v=15`；static 124/124（K22 改为“菜单不再含账号项、meTabs 仍含 #/status”）、stub 新增 `me_account_tab_kept` 全过；真实浏览器 1440/360：菜单 4 项无账号项、tab 点击到 `#/status` 且标题正确、返回内容 tab、直接深链 `#/status` 可用、我的资料弹窗/退出确认不受影响、无溢出、CSP 零违规；测试账号已清理 | 证据：真实浏览器 + stub/static；未改后端/真实数据；未 push |
| E-20 | 2026-11-28 导航交互最小版（用户验收 3 点）：① **发布类型选择**：顶栏「发布内容」与成员中心统一走 `openPublishEntry`——未登录去登录、未获批去 `#/status`、已获批弹类型弹窗；弹窗用 `openDialog` 两组四类（社区作品：板卡/硬件、驱动/固件；知识库分享：学习路线、好网站），每类一句短说明，选完才进 `#/me/new/<type>`；取消不建草稿；成员中心原 5 个「新建…」入口收敛为 1 个「发布内容」；`#/me/new/*` 深链保留。② **社区/知识库分离**：仅靠弹窗分组标题体现归属（社区作品→探索；知识库分享→路线/站点），不额外增加探索/知识库页发布入口；发布/撤回 route/site 后 `invalidateWiki()` 失效知识库成员缓存。③ **头像菜单**：移除「管理台」（成员中心 tab 保留）与重复「账号」小标题；我的主页/成员中心/账号与权限保留整页；我的资料改为就地弹窗（抽出 `buildProfileEditor` 共用整页与弹窗，保存后导航昵称即时更新、URL 不变、焦点归还头像）；退出登录改二次确认。④ 社区资源 `?v=14`；static 124/124、stub 新增发布弹窗/菜单弹窗断言全过；真实浏览器 1440/360：访客发布→登录、四类选完进对应表单、取消不加草稿、成员中心单按钮、菜单顺序/无管理台/管理台 tab 在成员中心、我的资料弹窗保存昵称导航更新+Esc 焦点归还、退出先确认、route 发布后知识库即时可见且探索不出现、撤回后知识库消失、board 发布后探索可见且知识库不出现、360 弹窗单列无溢出、reduced-motion、CSP 零违规；测试账号已用 service_role 清理（admin 测试账号自删 403，属预期） | 证据：真实浏览器 + stub/static；未改后端/真实数据；未 push |
| E-19 | 2026-11-28 探索页发布后仍显示旧缓存（用户「11111」不可见）：① 现象：管理员发布「11111」后，个人主页/知识库可见，但探索页仍只显示 2 条、分类计数 2；② 只读核对：该帖 `status=published`、作者 `approved`，匿名 PostgREST 按探索 select 返回 5 条（board/driver 过滤后 3 条，含「11111」）；真实浏览器**新开/刷新**探索页显示 3 条且含「11111」；③ 根因：探索公开列表 `exploreCache` 仅按会话缓存、无 TTL、写操作后不失效——发布前打开过探索页的会话，发布后返回仍读旧 `rows`，计数/推荐/最新均旧；④ 修复：`exploreCache.loadedAt` + 60s TTL；从其他路由进入 `/explore` 时强制 `invalidateExplore()`（页内分类/搜索/视图切换仍复用缓存）；发布/撤回/已发布修改/评论/资料保存/管理员 moderate 成功后均失效缓存；⑤ 复验：新会话探索页 3 条含「11111」；同会话发布测试帖后返回探索（不刷新）立即 4 条并含新帖，「最新」计数 4；1440/360 无溢出、reduced-motion、CSP 零违规；测试账号已注销；「11111」等真实数据未改动 | 证据：只读 DB/匿名 REST + 真实浏览器前后对比；社区资源 `?v=13`；未改后端/正式四文件；未 push |
| E-18 | 2026-11-28 上传前标题无效的伪失败行修复（E-17 回归）：① 现象：driver/site 表单标题为空时选 PDF → 文件行「上传失败/VALIDATION_FAILED」，标题字段在视口外未聚焦；② 根因：`attachmentSection.pumpQueue` 在 `ensurePost`（自动建草稿）返回 false 时把队列项伪造成 failed 行；③ 修复：`addFiles` 先执行 `precheck`（标题 4–80 字，不通过则 toast+`focusTitle()` 滚动聚焦且不建行/不发 `upload-init`）；`ensureDraft` 标题无效分支同步聚焦；`pumpQueue` 拿不到 post_id 时直接丢弃该行、不再伪造错误；④ 真实验证：A（空标题）→ 0 行 / 0 次 upload-init / 0 草稿、toast+焦点在标题；B（标题有效，driver 表单其余必填留空）→ 自动建草稿成功、2.2MB 中文括号名 `1_习题(1).pdf`（application/pdf）ready→发布→匿名详情下载 200/2,306,867B；1440/360 无溢出、reduced-motion 生效、CSP 零违规、console/exceptions 为空；⑤ createDraft 仅要求 type+标题（4–80 字），details `{}` 可先建草稿，其他类型必填项在保存/发布时再校验，无需后端改动 | 证据：真实浏览器 A/B + stub 断言 + 静态 120/120；测试账号已注销；未改后端/正式四文件；未 push |
| E-17 | 2026-11-28 社区前端上传界面落地与真实浏览器验收（dev `dlveuxllnuydzlpmzcqn`，测试账号 `dc-test-bob8-*` 已注销）：① 新增 `community` 附件上传/头像/下载 UI：发布页附件区（自动建草稿、逐文件串行上传、进度/取消/重试/移除、上传中禁保存、已发布只读）、帖子详情附件列表与点击签名下载、我的资料头像上传与自动替换、导航/公开主页/作者头像（失败静默回退首字母）；② `api.js` 新增 `upload-init`/`upload-complete`/`upload-cancel`/`attachment-download-url`/OSS XHR 直传/`get_my_quota` 封装；OSS 分片 Content-Type 归一化（Windows ZIP 的 `application/x-zip-compressed` → policy 要求值），不设任何自定义头；③ 真实浏览器（headless Edge，本地 `127.0.0.1:8123`，**因本机系统代理会干扰 Edge 调用需 `--no-proxy-server`**）：JPG/PDF/ZIP 三文件上传→ready（DB `ready` 3 行）、发布→匿名详情见「附件（3）」→PDF 签名下载 200/69B、`Cache-Control: private, no-store`、中文文件名 `attachment; filename*=UTF-8''…`；取消大文件上传后无 uploading 残留；注入首次 OSS 签名失败→自动重签（2 次 upload-init）→ready；头像两次替换（旧头像 `deleted`、指针更新、导航头像图加载）；本地拦截 51MB/错误类型/后缀-MIME 不一致；`QUOTA_EXCEEDED` 与 `RATE_LIMITED` 友好提示且无预留；1440/360 无横向溢出、reduced-motion 生效、CSP 零违规、console/exceptions 为空；④ 结束注销测试账号 200、Auth 404，基线 profiles=15/posts=4/attachments=0/dc-test=0 | 证据：静态 119/119、stub 探针全过、真实浏览器 E2E；测试账号与临时凭据已删；未改后端/正式四文件；未 push |（dev `dlveuxllnuydzlpmzcqn`；C5/B16 采信 stage3-impl 真实重验并经 lead 转述，C13b 由 bob 实时复验，F9 采信 stage3-impl 结果并由 bob 只读核对）：① C5（`899c7d6`）：`validateUploadInitInput()` 增加文件名后缀与 MIME 一致性校验（JPEG 允许 jpg/jpeg，其余按 MIME 唯一扩展名，大小写不敏感）；真实重验 `file_name=*.pdf + mime=image/png` → 400 `VALIDATION_FAILED`、reservations=0，一致的后缀/MIME → 200；补纯逻辑用例。② B16/注销错误码（`5d75281`）：`account-delete` 的 `release_upload` 失败经 `releaseUploadOrUpstream()` 映射为 502 `UPSTREAM_ERROR`；注入删除中失败的真实重验返回 502，`deleting` 状态与对象键保留、可重试。③ C13b（用户已在阿里云控制台把桶 `dianchuang-nav-files` 的 CORS `AllowedHeader` 由 `*` 收窄为 `content-type`）：bob 实时预检——允许源 + `content-type` → 200（`ACAO`=Pages，`ACAH: content-type`）；允许源 + `x-probe-not-allowed` → 403、不回显该头、无 `ACAO`；非允许源 → 403；允许源 + `content-type,x-oss-forbid-overwrite` → 403（未列入，当前直传流程不发送自定义头）。④ F9（`e43548c`/`be07448`）：0015 模板与 dev 实际调度已拆为 `cleanup-uploads-expired`（`5 * * * *`）/`cleanup-uploads-orphans`（`35 * * * *`），cron jobid 2/3、ACTIVE、命令均含 `timeout_milliseconds := 30000`；清理函数加入单轮列举/删除预算与失败审计；手动 `expired`/`all`/热态 `orphans` 均 200 且写 `cleanup_run`；**冷态 `orphans` 仍 502 `UPSTREAM_ERROR`**（OSS ListObjects 2.5s×2 超时后快速失败、仍写 `cleanup_run`；bob 只读对账：19:40:05Z/19:42:05Z 两次冷态调用均有审计，19:35Z 旧代码首轮 cron 为 30s pg_net 超时且无审计），故记「部分通过」。⑤ 部署态：8 个阶段 3 Edge 均 ACTIVE（upload-init/complete/cancel、attachment-download-url、post-delete、account-delete、cleanup-uploads 为 v4，admin-password-reset 为 v3，2026-11-27 19:37–19:38Z）。⑥ bob 只读核对基线 profiles=15/posts=4/comments=1/attachments=0/profile_private=15/auth.users=15/`dc-test-*`=0、rate_counters=78、`admin_actions`=94（append-only）、OSS `u/` 对象=0 | 真实链路/实时预检证据；C5/B16 由 stage3-impl 真实重验、bob 未重跑（按 lead 指示）；F9 冷态未加固、保持开放；未输出任何密钥/token/JWT/签名 URL；未改产品代码/配置；未 push |
- 上述 E-01/E-02/E-03 为 2026-11-24 的真实执行事实，E-04/E-05/E-06/E-07 为 2026-11-25 的事实/人工反馈；第 18 节其余用例（含真实发布/评论/审批 HTTP）仍为“未执行”。
- 001 成功说明安装器/目录检查路径可用，不等于完整 RLS、上传、签名下载、权限矩阵或并发验收通过。
- 002 成功仅覆盖其脚本内的 anon/authenticated 权限拒绝、`get_my_quota` 空结果、限流 off-by-one/行数/窗口断言；不覆盖真实 approved/disabled 用户 fixture。
- E-03 仅覆盖首管理员一次性初始化；admin-review、完整权限矩阵与其他第 18 节用例仍未验证。
- E-04 仅证明 0013 SQL 安装与 003 目录断言通过；E-05 覆盖用户完成的 A/B/C 审批与 v3 Alt+Tab 人工验收。E-06 仅为用户人工体验反馈（改善、仍约一秒多、未精确计时、受单次跨境 RTT 影响），不证明低于 1 秒或精确提速比例；不得把 A/C 的公开 profile 证据外推为 B 的独立证明。
- E-08 为 2026-11-28 的只读核验轮：只运行既有脚本与匿名只读请求，未做任何写入、未注册账号、未触碰生产；其中 11 通过 / 8 部分 / 79 未验证的逐项口径见第 18 节，不把「脚本通过」外推为 RLS、写路径或并发验收通过。
- E-09 为 2026-11-28 的 CLI/只读 DB 核验：只使用只读会话与既有脚本；`tests/001/003/004` 因 CLI `--read-only` 不支持 DO 块而未执行，`tests/002` 因含写语句未执行；目录级一致**不等于**行为验收，第 18 节状态不变。
- E-12 只证明阶段 3 代码落盘与本地 static/pure/node-load 检查通过；**未部署、未执行 0015、未连接真实 OSS/dev**，上传/下载/删除/清理/重置的真实链路、账号注销级联、限流与并发仍待真实环境验收。
- E-13 只证明 upload-init 修复后的上传→complete→签名下载→越权 404→post-delete 链路；0015 已由随后部署轮执行并核实、001–004 本次对账重跑通过；账号注销/清理定时任务/并发仍待后续验收。

### 20.2 成员主页 IA（S91，2026-12-02 定稿）

> 适用范围：`#/u/<id>` 公开视角与 owner 视角共用同一套布局。本轮只改前端展示、路由参数与命名，**不改数据模型、API、RLS、Edge 与迁移**；`site` 数据键不变，UI 文案统一为「网站推荐」。

**头部：单卡四块（块间 20–24px，行内 6–8px）**
1. 身份行 `.member-top`：头像（桌面 80 / ≤700px 72）+ 昵称 `h1`（徽章是独立节点、gap 8，读屏不连读）+ owner「编辑资料」（唯一靠右主操作）；公开视角无操作按钮。
2. bio：有 `bio` 才渲染（14px / 55% 墨 / ≤60ch）。
3. meta 单行 `.member-meta`：方向 · 加入年 · 作品主页，项间用 `·`（`aria-hidden="true"`）分隔；`homepage_url` 在 owner 与公开两个视角同口径展示——有值才渲染，`https://` 才成链接，否则「作品主页不可用」。
4. 统计带 `.member-stats`：数字在上（18/600/tabular-nums）、标签在下（12px `--muted`），单元格最小列宽 96px 左对齐；公开视角只有「作品」；owner 为「作品 / 草稿 / 已用空间」，配额读取失败降级「暂不可用」（不再有独立配额行）。

**主行：6 个作品类型 tab**
- 键固定为 `all / boards / drivers / models / tools / others`（全部 / 板卡 / 驱动 / 模型 / 工具 / 其他），只统计**作品 5 类**。
- 计数口径：**当前状态 ∩ 该类型**；「全部」= Σ 五个类型。owner 与公开视角共用同一 `listFor(key, status)` 作为唯一计数源（禁止再各算一套）。
- owner 追加状态 segmented（`role="radiogroup"`）：已发布 / 草稿 / 隐藏，计数 = **当前主行类型 ∩ 该状态**；公开视角固定「已发布」，不渲染该控件。
- 溢出：priority+ 机制，`MAX_VISIBLE_TABS = 8`，超出者收进「更多」菜单（`role="menu"`、子项 `menuitemradio`），被折叠的选中项在按钮上显示其名称。**当前只有 6 个 tab，折叠态不会出现**（机制保留）。
- ≤700px（含 360）：类型行横滑 + 右缘 24px 渐隐（`mask-image`）+ 可点击的向右滚动箭头（可滚时显示）。
- 键盘：`tablist` 上 ←/→/Home/End 选中并聚焦；「更多」菜单 ↑/↓/Home/End/Esc；segmented 方向键与 Home/End；tab 带 `aria-controls="profile-panel"`。

**资源分享面板（独立于类型 tab）**
- 「学习路线」「网站推荐」两个分组常驻内容卡下方（`.res-share`，标题 + 计数），**不随类型 tab 切换隐藏**。
- 公开视角两组皆空时整块隐藏；owner 视角为空时显示空态「还没有资源分享」。
- 行渲染沿用既有 `ownerRouteRow / publicRouteRow / ownerSiteRow / publicSiteRow`，不新增数据查询。

**深链与 hash**
- `?tab=` 合法值为 6 个主 tab；旧链映射：`works`→`boards`，`drafts`→`all` + owner `status=draft`，`routes` / `sites`→`all` 并滚动定位资源分享面板（`prefers-reduced-motion` 下直接跳）；非法值归一 `all` 并清参。
- hash 形状 `#/u/<id>?tab=<tab>&status=<status>`（默认值不写参）；公开视角出现 `status` 或 `drafts` 时归一为已发布并纠正 hash。

**命名**
- 成员主页与发布弹窗的 `site` 文案统一「网站推荐」；`posts.details` 与前端数据键仍是 `site`（不改数据）。知识库的「工具与站点」保留原名（该处混官方工具，口径不同）。

**已知限制（展示层，不改契约）**
- 公开主页按 `listPublished({ authorId, limit: 20 })`、owner 按 `listMyPosts()`（`limit 100`）取数，超过上限时统计与 tab 计数会小于真实总数；真值需服务端 `count` 与分页，已登记 maintenance §G.2 T34（队列 task-17，只记不改）。

**后续变更规则**：只有唯一社区集成子代理（或经 lead 明确指派的代理）可以修改本文档；每次修改必须新增一行变更记录，并在改动处标注所影响的章节编号。
