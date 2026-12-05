# 电创导航 · 成员社区规格契约（spec）

> 本文件是成员社区的**规格契约**：架构与部署基线、文件清单与实施路径、owner 规则、数据模型、权限矩阵与 RLS、状态机、Auth 注册审批、附件上传/配额/清理、API 端点与错误码、OSS 与下载安全、备份隐私审计、计费、分阶段实施清单、已知限制。
>
> - 索引与当前版本：[member-community.md](member-community.md)（薄索引；旧引用路径 `member-community.md §x.y` 仍然有效）
> - 验收矩阵：§18 → [member-community-acceptance.md](member-community-acceptance.md)
> - 变更记录与实施证据日志：§20 → [member-community-changelog.md](member-community-changelog.md)
> - **S117 资源库重做提示**：成员资源分享（发布资源组 / `/me/new/route|site` / 主页资源 tab / wiki 成员数据源）已停用；`#/wiki` 改为官方-only 策展。本文件 §4.3 / §7.7 / §12.3 中涉及成员 route/site 的资源库展示行为以 [wiki-rebuild.md](wiki-rebuild.md) 为准，旧描述保留作历史。

| 项目 | 内容 |
| --- | --- |
| 文档路径 | `docs/contracts/member-community-spec.md`（2026-12-02 由 `member-community.md` 拆出，正文按「只搬不改」迁移） |
| 文档 owner | 唯一社区集成子代理（或经 lead 明确指派的代理），规则见 §6 |
| 适用范围 | 成员社区（`community/`）：账号审批、七种内容类型（`board` / `driver` / `route` / `site` / `model` / `other` / `tool`）、评论、附件、管理后台能力 |
| 不适用范围 | 根跳转页 `/` 与 `data/links.js`；`previews/**`；`tools/**`；`assets/**` |
| 依据 | 项目根 `AGENTS.md`、`README.md` 与用户已确认决策（§1 D1–D11） |
| 章节编号 | **沿用拆分前的编号**：本文件含 §1–§17 与 §19；§18 在 acceptance，§20 在 changelog。引用「契约 §x.y」时按编号定位，不需要按文件换算 |

**阅读约定**：本文用「必须 / 应当 / 不得 / 建议」表达强制程度。「必须」为验收硬条件；「建议」为实施推荐，允许在实施阶段记录偏离理由后调整。

**变更规则**：规格正文只按已确认决策更新；每次修改必须同轮在 [changelog](member-community-changelog.md) 追加一行（版本 / 日期 / 作者 / 改了什么 / 影响章节），并在改动处标注章节号。纪律条文见 [maintenance.md](maintenance.md) §A 第 7 条。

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
19. [已知限制与实施前检查项](#19-已知限制与实施前检查项)

- §18 验收矩阵 → [member-community-acceptance.md](member-community-acceptance.md)
- §20 变更记录与实施证据日志 → [member-community-changelog.md](member-community-changelog.md)

---

## 1. 决策总览（已拍板，不再作为开放问题）

以下 D1–D11 为用户已确认结论（D1–D8 为决策原文条目，D9–D11 为同一轮决策中的边界补充；编号仅用于本文引用）。实施阶段不得再当作「待讨论」重开；如需变更，必须由契约 owner 更新本文并在第 20 节登记。

| # | 决策 | 落地约束 |
| --- | --- | --- |
| D1 | 架构为 **GitHub Pages + Supabase Free + 阿里云 OSS 按量**；不默认 ECS、不默认自有域名 | 站点仍由 Pages 托管静态文件；动态能力只来自 Supabase（Auth/Postgres/Edge Functions）与 OSS；不引入服务器、不备案域名 |
| D2 | 现有正式首页 `index.html` / `assets/style.css` / `assets/app.js` / `data/links.js` **本轮零改动**；社区未来独立放 `community/`，与精选导航隔离 | 社区精选**不得**自动写入 `data/links.js`；社区整体验收通过后，再以**单独任务**给首页加入口并做完整回归 |
| D3 | 注册必须经**唯一管理员审批**；真实姓名、学号必填，与申请备注一起**仅本人及管理员可见** | 未获批账号在该登录态**没有额外社区读权限**（公开内容本就对匿名开放，可退出后匿名浏览）；私密资料不进公开 API、不进日志、不进备份明文说明 |
| D4 | 获批成员拥有公开展示：昵称/头像/简介/方向/公开作品主页；获批后内容**不逐条预审** | 作品与评论发布即公开；管理员只能**事后**隐藏/恢复/停用；**不得**出现「公开前内容审核」状态或流程 |
| D5 | 内容类型七种：`board` / `driver` / `route` / `site` / `model` / `other` / `tool`（后三种由迁移 0017 / 0020 / 0021 扩展，契约见 §7.5 / §7.7），统一 `posts` 表 + `jsonb` 类型详情；草稿→发布；本人可撤回/编辑；管理员可隐藏/恢复/精选；评论平铺 | 第一版不做私信/关注/排行榜/点赞收藏/嵌套评论/富文本/内容版本历史/全文搜索/视频/可执行文件 |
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
| 内容七种 | `board` 板卡/硬件项目、`driver` 驱动/固件/程序、`route` 学习路线、`site` 好网站卡片、`model` 3D 模型/打印件、`other` 其他作品、`tool` 可在线运行的小工具（`text/html` 单文件）；后三种由迁移 0017 / 0020 / 0021 扩展，键白名单见 §7.7 |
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
- `#/wiki` 首页渲染后聚焦主标题。主标题无焦点轮廓，链接和按钮仍显示键盘焦点。见[资源库复测](wiki-rebuild.md#category-pages)。
- **命名口径（S36 起改名，S99 统一文档与注释措辞）**：用户可见文案用「作品」（`#/explore`）与「资源库」（`#/wiki`）；**代码键与技术名一律不动**——路由 `#/explore` / `#/wiki`、`WIKI_TABS` 的 key（`all`/`routes`/`docs`/`sites`/`heritage`）、原型目录 `previews/08-knowledge-profiles`、CSS 类名与数据字段名都保持原样。资源库内的栏目名「工具与站点」是栏目本名，不属于旧称残留；历史 changelog / maintenance-log 行按「只追加」保留旧词。S133 已把其余用户可见「成员作品」统一为「作品」（页签标题、发布分组、搜索提示与空态、成员主页 tab、探索页搜索/空态文案、首页 meta/hero/按钮/浮签）。
- **成员主页内容 tab（S111/S117 收口，S146 增评论）**：`#/u/<id>` 与 `#/me`（获批后归一为 `#/u/<自己>`）内容区：公开主页只展示「作品」类型 tab；owner 额外有「作品 / 我的评论」平级切换（本地切换、不写 hash）。作品 tab 沿用六个类型 tab 与 owner 状态 segmented，`?tab=all|boards|drivers|models|tools|others`、owner `?tab=drafts`（含 `status=`）深链口径不变；S117 起资源分享 tab 已移除。我的评论 tab 走 `comments_list_mine` 键集分页（20/页，`createLoadMoreController` 第四条路径），行显示帖子标题链接（不可见时占位「（帖子不可见）」）、评论状态、时间、正文；隐藏评论按 `appeal_status` 提供申诉（`appeal_create` comment，原因 1–500）/「申诉处理中」/「申诉已通过」禁用态。切 tab 只换内容区。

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
- **Markdown**：**S112 起启用「Markdown 子集字符串」**（`details.body` 仍是 string；不走块模型、不做 HTML 白名单 sanitize —— 存储层无 HTML 通道）。口径见 [rich-detail.md](rich-detail.md)：语法子集（段落/h2–h4/列表/引用/围栏/加粗/斜体/行内代码/链接 `https://`/插图 `attachment:<uuid>`/颜色 `{token}`）+ 三层校验（客户端提示、Edge 预校验、DB 权威 `_content_markdown_ok`）+ 渲染器白名单（**禁 innerHTML**，一律 `textContent` 构造 DOM，不解码实体，`javascript:`/`data:`/外链图/原始 HTML 一律拒绝）。标题/摘要/评论保持纯文本。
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

### 4.8 前端模块结构（S96 拆分后，2026-12-02）

- **文件形态**：`community/assets/app.js` 只做入口（main，168 行：启动、路由表装配、钩子注入、鉴权事件、全局兜底监听）；全部视图与基础设施在 `community/assets/js/v<N>/` 的 14 个模块里（base / row / markdown / upload / stores / core / account / explore / wiki / media / detail / profile / publish / admin；导出名由静态 S96-4 去重断言）。`N` 必须等于 `index.html` 的 `?v=N`（当前取值见 [maintenance.md](maintenance.md) §D）。
- **权威契约**：[app-modules.md](app-modules.md)。内容：state 归属（`core.state` 唯一单例 + 各模块私有态）、import DAG 与允许边白名单、路由注入协议（15 条路由 + 2 个钩子）、共享 UI 签名冻结清单、DOM id 归属（30 个稳定句柄）、版本协议、测试归属。
- **结构约束（摘要）**：模块之间只允许白名单内的同目录相对 import（`./<name>.js`）；禁止 view→view、core→view、模块→main、动态 `import()`；除 main 外不挂顶层监听/启动副作用；`core` 不 import 任何视图，视图经 `setRouteTable`/`setHooks` 由 main 注入（R5 消环方案）。
- **路由权威**：本节 §4.3 第 1 条列的是早期草稿（含已不存在的 `#/feed` 与旧 `#/me` 语义）；实际 15 条路由、`parseRoute` 的旧深链归一化与 `onRoute` 执行顺序以 app-modules §4 与 `assets/app.js` 的 `setRouteTable` 为准。
- **测试**：模块或路由改动至少跑 `community/tests/static_checks.py`（含 S96-1…5 结构断言：DAG 无环/base 叶子/允许边/版本一致/导出唯一 + state 单例/顶层副作用只在 main）与对应浏览器探针，探针分工见 app-modules §8。

### 4.9 样式分段结构（S97 CSS 拆分后，2026-12-02）

- **文件形态**：样式由单文件 `community/assets/community.css`（3336 行）改为 `community/assets/css/` 下 **17 段**：base / home / explore / detail / wiki / profile-base / base-components / upload-avatar / status-apply / admin-base / dialog-toast / responsive / profile-overrides / publish / media-viewer / member / admin。拆法是「按原文件连续行区间切分、**不重排**」——`index.html` 的 17 条 `<link>` 顺序 == 原文件顺序 == 级联顺序，任何两条规则的相对顺序不变（静态 S97-1…7 校验）。
- **段头注释**：每段首 2 行（段号/17、段名、原 `community.css` 行区间与行数、选择器族）。`static_checks.read_css()` 剥离段头后按 link 序拼接成原文本，历史「单文件 CSS」断言因此继续生效。段头族描述里**不得出现 `*`**、每行只能有一个行尾 `*/`：拼出 `*` + `/` 会提前终止块注释，紧随其后的规则被 CSS 解析器丢弃（S97 实测 `.hero*/.float-tag` 曾让 home 段 `.hero` 丢规则、`min-height` 计算值变 `auto`；S97-7 防复发）。
- **唯一内容差异**：`@font-face` 因目录层级变化，字体相对路径由 `../../assets/title-sc.ttf` 改为 `../../../assets/title-sc.ttf`（base 段，+3 字符；S97-5 锁定）。除该处外，按 link 序拼接的结果与拆分前**逐字符相等**：归一化后 134,387 字符（未归一化 134,390）。
- **等价证据**：`browser_stub_probe` 的 `frame_360/1440/2550` 七路由版心三条线（brand 左 / actions 右 / 主块左右）与拆分前逐值相同——360：18/342；1440：80/1345；2550：520/2016；`FAILED=[]`、console/exceptions 0。真页面 `browser_probe` exit 0。
- **现行版心（S130）**：顶栏铺满可用宽度，正文、首页分区和页脚内容居中，最大内容宽为 1200px，内边距另计。现行断言和边距见[维护契约](maintenance.md#c5-全宽顶栏与居中正文)。
- **归属与协作**：17 段的主属模块、共享段（`responsive.css` 全站断点、`profile-overrides.css` 跨域覆盖层）的**单写者协调规则**见 [app-modules.md](app-modules.md) §7.1——跨域改动需 lead 协调串行。改样式只改段内规则；增删段必须同步 `CSS_SEGMENTS`、`index.html` 的 link 顺序与段头注释。
- **本地预览提示**：本地 `python -m http.server` 实测为 **HTTP/1.0**（`Server: SimpleHTTP/0.6`，无 keep-alive），17 条 link 在浏览器每域 6 并发下分 3 批建连，首屏样式到达比单文件慢（未量化）；GitHub Pages 走 HTTP/2 多路复用不受影响。属预览噪声，不改变渲染结果。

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
| `community/assets/css/*.css`（17 段，见 §4.9） | 社区全部样式（独立 `:root` 变量；复用首页视觉语言但不 import 首页 CSS）；按域分段、link 序即级联序，段清单与归属见 §4.9 与 app-modules §7.1 |
| `community/assets/app.js` | 入口 main：启动、路由表装配、钩子注入、鉴权事件；**所有成员/管理员输入的文本一律经 `textContent` 或统一转义函数输出**，禁止用 `innerHTML` 拼接用户数据（见 4.6） |
| `community/assets/api.js` | PostgREST 与 Edge Function 调用封装、错误码映射、`request_id` 透出 |
| `community/assets/js/v<N>/upload.js` | 选文件、类型/大小前置校验、`upload-init` → OSS 直传 → `upload-complete` 流程（模块化后位于版本目录，见 §4.8） |
| `community/assets/js/<版本>/markdown.js`（S113） | Markdown 子集**渲染器与客户端校验**（字符串 → DOM；S114 起另导出 `checkMarkdown`/`markdownDetailsBytes`/`isMarkdownHttps`，供编辑器预览、发布前结构与预算校验）：只依赖 `base.js`，**禁 innerHTML/outerHTML/insertAdjacentHTML**，文本走 `textContent`、不解码实体；链接仅 `https://`（渲染前再校验）、插图仅 `attachment:<uuid>`（经 `imageUrlFor` 换签名 URL）；输出 `DocumentFragment`。规格见 [rich-detail.md](rich-detail.md) §3 |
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
| `supabase/migrations/0015_cleanup_cron.sql` | `pg_cron` + `pg_net` 定时任务与 `purge_rate_counters()`：按计划调用 `cleanup-uploads`，令牌存 Vault（见 12.2 #16、14.3）；**已在 dev 执行并核实（扩展/cron/Vault/purge 函数齐全；见 maintenance-log S3 与 maintenance §F）** |
| `supabase/manual/001_initial_install.sql` | **生成物（勿手改）**：由 0001–0012 + `tests/001_schema_contract_checks.sql` 合并的单次 SQL Editor 安装脚本；空库预检、显式事务、失败不提交；**历史安装包，已从工作区删除，git `8cf3dff` 可取回** |
| `supabase/manual/002_bootstrap_first_admin.sql` | 首个管理员一次性种子模板（4 个占位符；单事务；只允许无 approved 管理员时执行；不创建 function、不写密码/session token；见 7.9） |
| `supabase/manual/003_account_workflows.sql` | 已安装 0001–0012 的 dev 后续安装 0013 的单事务脚本：只含 0013 + tests/003 目录检查；预检函数不存在，成功才 COMMIT；不并入/重跑初始安装器 |
| `supabase/manual/edge/node_load_check.mjs` | **20 个生产源**的 Node type-stripping 可加载性与 CORS 预检（不执行 handler 业务）；S108 起不再维护 Dashboard 单文件 bundle——旧 bundle/生成器/比对器已删除，历史留档见 git `8cf3dff` |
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
| `supabase/functions/admin-moderate/` | hide/restore/feature/unfeature（post/comment）+ attachment delete（C12，S140；见 §11.6）；不实现帖子硬删 |
| `supabase/functions/admin-content-write/` | 管理员软删（delete）/批量隐藏（bulk_hide）+ 硬删帖（purge，T21，S140；与软删并存；见 §11.6） |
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
| `supabase/migrations/0034_admin_purge_attachment.sql` | S140 管理员删附件 / 硬删帖 4 RPC（security definer、固定 search_path、service_role only；见 §11.6、§7.12） |
| `supabase/tests/012_admin_purge_checks.sql` | S140 T15/T21 目录与行为断言（单事务 `dc-test-*` + rollback，零残留） |

> S140 治理链 A 同轮变更文件：`supabase/functions/_shared/validate.ts`（新增 `purge` / attachment delete 枚举与组合校验）、`supabase/functions/tests/static_checks.py`、`supabase/functions/tests/pure_cases.ts`。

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

### 7.5 `posts`（七种内容统一表）

| 字段 | 类型 | 规格 / 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | PK default `gen_random_uuid()` | 用于 `#/p/<id>` |
| `author_id` | `uuid` | not null；`references profiles(id) on delete cascade` | 作者 |
| `type` | `text` | not null；`in ('board','driver','route','site','model','other','tool')`（`posts_type_check`，末三种由 0017 / 0020 / 0021 追加） | 七种内容 |
| `title` | `text` | not null；`char_length between 4 and 80` | 标题 |
| `summary` | `text` | 可空；`char_length <= 300` | 摘要（列表展示） |
| `details` | `jsonb` | not null default `'{}'`；`jsonb_typeof(details) = 'object'`；`pg_column_size(details) <= 32768`（S112 由 8192 放宽，见 0031） | 类型详情，契约见 7.7 |
| `status` | `text` | not null default `'draft'`；`in ('draft','published','hidden')` | **不得**出现 `pending/reviewing` |
| `is_featured` | `boolean` | not null default `false` | 社区精选（不回写 `data/links.js`） |
| `published_at` | `timestamptz` | 可空 | 首次发布/重新发布时间 |
| `created_at` / `updated_at` | `timestamptz` | not null default `now()` | — |

表级 CHECK（必须）：

- `posts_published_at_required`：`status <> 'published' or published_at is not null`
- `posts_featured_requires_published`：`is_featured = false or status = 'published'`
- `posts_details_object`：`jsonb_typeof(details) = 'object' and pg_column_size(details) <= 32768`（S112 / 0031；草稿同样受约束）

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
| `verified` | `boolean` | not null default `false`；`true` 仅与 `verification_method='head_range'` 同时成立 | 服务端 HEAD + Range magic 已通过；`false` 表示未完成核验或 K6 网络抖动降级（见 11.3） |
| `verification_method` | `text` | 可空；`in ('head_range','degraded_upstream')`；`status='ready'` 时非空 | `head_range`=完整核验通过；`degraded_upstream`=K6 已接受的上游抖动降级；未完成核验为 null |
| `declared_sha256` | `text` | 可空；`~ '^[0-9a-f]{64}$'` | 仅客户端声明的 SHA-256；服务端不复核、不作为安全依据，也不承载校验状态（历史 `64×0` 哨兵已由 0033 清除） |
| `created_at` / `updated_at` | `timestamptz` | not null default `now()` | — |

表级 CHECK（必须）：

- `attachments_kind_post`：`(kind = 'avatar' and post_id is null) or (kind = 'post_file' and post_id is not null)`
- `attachments_object_key_owner`：`split_part(object_key,'/',1) = 'u' and split_part(object_key,'/',2) = owner_id::text`（对象键第一段必须等于 owner_id）
- `attachments_avatar_size`：`kind <> 'avatar' or size_bytes <= 2097152`（头像 2 MiB）
- `attachments_ext_matches_mime`：`object_key` 后缀与 `mime_type` 一致（jpg/jpeg↔image/jpeg，png↔image/png，webp↔image/webp，pdf↔application/pdf，zip↔application/zip）
- `attachments_settled_flag`：`quota_settled = false or status in ('ready','deleting')`（只有“已计入且未扣回”的行才可为 true，防止失败的/已删的行被误扣）
- `attachments_verification_method_check`：`verification_method is null or verification_method in ('head_range','degraded_upstream')`
- `attachments_verification_consistent`：`verified=false + (null 或 degraded_upstream)` 或 `verified=true + head_range`
- `attachments_ready_verification`：`status <> 'ready' or verification_method is not null`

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
>
> 另有 `attachments_refund_quota_on_delete`（`AFTER DELETE`，`security definer` + 固定 `search_path`，仅供触发器调用、不向任何角色授 EXECUTE；0029，T40）：被物理删除的行若 `quota_settled=true`，在同一事务内回退 `profiles.quota_bytes_used`（见 9.3 第 5 条）。它与上面两个防误删触发器不冲突：后者先拦住仍有非 `deleted` 附件的父行删除，本触发器只在行真的被删除时结算。

### 7.7 七种 `posts.details` 契约（服务端白名单校验）

通用规则（所有类型）：

- `details` 必须是 JSON 对象；**只允许**本节列出的键，出现未知键 → `VALIDATION_FAILED`。
- 所有字符串必须是 UTF-8 纯文本，禁止 HTML；长度按 `char_length` 计。
- 所有外链必须以 `https://` 开头；每类最多 10 个链接。
- 可选 `cover_attachment_id`（`uuid`）：封面图；必须属于同一 `post_id`、`kind='post_file'`、`mime_type` 为图片、`status='ready'`。
- 可选 `image_ids`（`uuid` 数组，1–9 个，首位即封面）：仅 `board` / `driver` / `model` / `other` / `tool` 允许；`route` / `site` 不接受（0024）。元素必须是本帖 `kind='post_file'`、图片 MIME、`status='ready'` 的附件。
- `details` 总大小 ≤ 8 KB（数据库 CHECK 兜底）。

> 白名单的权威实现是 `public._content_details_valid()`，随迁移演进：0004 → 0016（route 放宽）→ 0017（model）→ 0020（other）→ 0021（tool）→ 0024（`image_ids`）→ 0025（五个成员作品类型必须有描述）。下表为当前口径。

| 类型 | 必填键 | 可选键 | 校验要点 |
| --- | --- | --- | --- |
| `board`（板卡/硬件项目） | `function_desc`（1–300，0025） | `main_chip`（≤40）、`board_size`（≤40）、`design_notes`（≤300）、`repo_url`（https）、`tags`（≤8 项，每项 ≤20）、`cover_attachment_id`、`image_ids` | 硬件项目描述；工程文件必须走 ZIP 附件，不嵌外部直链源码 |
| `driver`（驱动/固件/程序） | `features`（1–10 项，每项 ≤60，0025） | `platform`（≤40）、`language`（≤20）、`build_note`（≤300）、`repo_url`（https）、`tags`（≤8 项，每项 ≤20）、`cover_attachment_id`、`image_ids` | 不托管可执行文件；源码/工程统一 ZIP；`platform` 与 `repo_url` 自 0025 起为选填 |
| `route`（学习路线） | 无（结构可选，0016） | `body`（≤8000 字，Markdown 子集）、`difficulty`（`beginner`/`intermediate`/`advanced`）、`stages`（2–20 项，每项 ≤80）、`weeks`（1–52 整数）、`prereq`（≤200）、`resource_urls`（≤10 个 https）、`tags`（≤8 项）、`cover_attachment_id` | 阶段为文本列表，不做嵌套结构；正文与结构都可留空 |
| `site`（好网站卡片） | `site_name`（≤60）、`site_url`（https）、`why`（≤300） | `tags`（≤8 项，每项 ≤20）、`cover_attachment_id` | **不抓取**外链 favicon/标题/截图；所有展示信息由作者填写 |
| `model`（3D 模型/打印件） | `body`（1–8000 字，Markdown 子集，0017/0025/0031） | `tags`（≤8 项，每项 ≤20）、`resource_urls`（≤10 个 https）、`cover_attachment_id`、`image_ids` | 附件支持 STL/STEP/IGES/3MF/AMF/OBJ/FCStd/SCAD/G-code/7Z（0018），单文件 ≤100 MiB |
| `other`（其他作品） | `body`（1–8000 字，Markdown 子集，0020/0025/0031） | `tags`（≤8 项，每项 ≤20）、`resource_urls`（≤10 个 https）、`cover_attachment_id`、`image_ids` | 无类型专属字段；键白名单与 `model` 相同 |
| `tool`（可在线运行的小工具） | `body`（1–8000 字，Markdown 子集，0021/0025/0031） | `tags`（≤8 项，每项 ≤20）、`resource_urls`（≤10 个 https）、`cover_attachment_id`、`image_ids` | 发布时必须恰有 1 个 `kind='post_file'`、`status='ready'`、`mime_type='text/html'` 的附件（0022 触发器，`TOOL_HTML_REQUIRED`），单文件 ≤2 MiB；草稿不检查 |

> `site` 类型不自动探测外链内容（避免 SSRF、版权与不可控请求）；只做 URL 语法与 https 校验。
>
> 命名：`site` 类型的界面文案统一为「网站推荐」；资源库（`#/wiki`）的「工具与站点」保留原名（该处混官方工具，口径不同）。见 [changelog](member-community-changelog.md) §20.2。

### 7.8 `comments`（平铺评论）

| 字段 | 类型 | 规格 / 约束 | 说明 |
| --- | --- | --- | --- |
| `id` | `uuid` | PK default `gen_random_uuid()` | — |
| `post_id` | `uuid` | not null；`references posts(id) on delete cascade` | — |
| `author_id` | `uuid` | not null；`references profiles(id) on delete cascade` | — |
| `body` | `text` | not null；`char_length between 1 and 2000` | 纯文本，禁止 HTML/富文本 |
| `status` | `text` | not null default `'published'`；`in ('published','hidden')` | 无「审核中」 |
| `created_at` / `updated_at` | `timestamptz` | not null default `now()` | 不做评论编辑，`updated_at` 仅管理隐藏时变化 |

索引（必须）：`comments_post`：`(post_id, created_at) where status = 'published'`；`comments_author`：`(author_id, created_at desc)`；`comments_author_keyset_idx`：`(author_id, created_at desc, id desc)`；`comments_hidden_keyset_idx`：`(updated_at desc, id asc) where status = 'hidden'`（S141）。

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
| `admin_attachment_begin_delete()` / `admin_attachment_finish_delete()` / `admin_post_purge_begin()` / `admin_post_purge_finish()`（0034） | 是 | `public, pg_temp` | 不授 | 不授 | 执行 |
| `comments_list_mine()`（0035） | 否（security invoker） | `public, pg_temp` | 不授 | 执行 | 执行 |
| `admin_dashboard_counts()`（0028/0035） | 是 | `public, pg_temp` | 不授 | 不授 | 执行 |
| `admin_audit_log()` / `admin_storage_stats()`（0037） | 是 | `public, pg_temp` | 不授 | 不授 | 执行 |

说明：

- 三个布尔判定函数给 `anon` 执行是**有意**的：RLS 策略里多个策略以 OR 组合，匿名访问时也可能求值到它们；它们只返回布尔、不返回行数据，不构成泄露。但三者内部**不得**把查询结果写入日志或错误信息。
- `get_my_quota()` 只按 `auth.uid()` 返回本人 `{used, reserved, limit}`；`auth.uid() is null` 时返回空结果并让调用方得 `UNAUTHENTICATED`。客户端拿不到 `quota_bytes_used`/`quota_reserved_bytes` 列（8.5 未授权）。
- 配额写函数与限流函数只授 `service_role`：客户端无法直接改计数或预留额度，只能经 Edge Function；`get_my_quota()` 例外，另授 `authenticated` 读本人配额。
- **S143 / T37 索引事实**：5 个列表/计数 RPC 签名与授权不变（`security invoker`；公开列表/计数 anon+authenticated+service_role；我的列表/计数 authenticated+service_role）；新增 `posts_tags_gin_idx`（partial GIN，仅 `status='published'`，`jsonb_path_ops`），不改变 RLS/列授权；无 Edge/函数配置改动。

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
| `comments_list_mine()` | `p_status text default null, p_cursor_created timestamptz default null, p_cursor_id uuid default null, p_limit int default 20` | `table (id, post_id, post_title, post_status, body, status, created_at, appeal_status)`；`security invoker`；RLS `comments_select_own`/`appeals_select_own`；limit 1–100；非法 `p_status` 返回空集 |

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

> **API 成功态（S151 同步）**：`account-delete` 成功仅返回 `{status:"deleted", removed_objects}`；`deleting` 为失败/进行中的内部态，不是成功响应。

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
| `ready` | 核验通过，可下载；核验结果由 `verified` / `verification_method` 记录，`deleting`/`deleted` 保留进入删除前的值 | 是（`quota_settled=true`） | 否 | 是（随内容/作者可见性） |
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
> 5. **绕过 Edge 的直接删行兜底（0029 起，T40）**：`attachments` 上的 `AFTER DELETE` 触发器 `attachments_refund_quota_on_delete` 只对 `OLD.quota_settled = true` 的行回退 `used`（`greatest(0, used - size)` 防漂移），覆盖清库脚本 / 控制台手删 / 任何不经过 `release_upload` 的删除路径（含级联删除）；正常释放路径已在第 3 步把 `quota_settled` 复位为 `false`，因此不会二次扣减。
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
- **管理 UI 刷新口径（S83 起；S97 按实现裁决，关闭 T38）**：`admin-review` 成功返回后，前端关闭详情 dialog、toast 提示，并**静默重取**当前列表（`loadAdminAccounts(silent)`：不清空列表、不闪骨架）与看板计数（`adminDashboardCounts`），由服务端结果收敛行与计数，保证列表与看板一致。**不做**本地移除行 + 本地改计数：本地更新会与状态筛选、分页偏移、`has_more` 漂移，也反映不了服务端计数（S83 管理台重构已取代旧口径）。失败（`STATE_CONFLICT` 等）走错误块/重试，不得把已处理项留在旧位置。手动刷新入口是 44px 图标按钮（`aria-label`/`title="刷新"`），刷新失败清空列表并落错误块 + 「重试」。该口径由 `community/tests/admin_no_refetch_probe.mjs` 钉住（3 次 `admin-read`：初始列表 / 详情 / 审批后静默重取；重取期间骨架出现 0 次；文件名沿用历史）。
- **管理首载顺序与安全 guard（S83 起）**：先以 `getMyProfile` 校验管理员（`profiles.status='approved'`），通过后再取列表（`admin-read account_history`）与看板计数（`adminDashboardCounts`），两者同一拍发起；profile 未 approved、profile 读取失败或列表读取失败都必须 guard，不得展示列表/详情。非 admin 不得发起任何管理请求（S96 探针实测：非管理员的 `adminRead` 与 `adminDashboardCounts` 均为 0 次）。后端 admin-read/admin-review 仍是真正权限边界，不得因缓存绕过。
- **详情缓存（S83 起）**：`application_detail` 按 `user_id` 缓存在**当前管理页/当前管理员会话内存**，首次仍请求，重复打开不重复请求；审批/拒绝成功后删除对应项；退出/换用户（`hooks.onAuthReset`）与离开管理路由（`hooks.onRouteLeave`）清空。**手动刷新不清详情缓存**（S96 探针实测：刷新后再「查看」仍 0 新增请求）。私密字段不得写入 localStorage/sessionStorage 或跨会话持久化。
- **手动刷新（S83 起）**：入口是 44px 图标按钮（`aria-label`/`title="刷新"`，刷新中 `is-busy` 旋转且 `disabled`）；刷新走**非静默**取数——清空列表、显示骨架、清空分页，失败时落错误块 + 「重试」，按钮随即解锁。「保留旧列表 + 局部刷新状态」的旧口径已作废；审批成功后的静默重取见上一条。

**账号生命周期 UI（S151 / T56）**：账号 tab 行级入口按状态——`approved` →「停用/删除」、`disabled` →「启用/删除」、`deleting` →「删除」（失败重试）；状态下拉含「全部」（`account_history` 不单列 disabled 过滤）。停用/启用必填 `reason` 1–500，走 `admin-review`（`decision:"disable"/"enable"`），成功静默重取列表与看板；停用把该成员 `published` 内容置 hidden、取消精选，启用不自动恢复。删除走 `account-delete`（`confirm:"DELETE_MY_ACCOUNT"`，无 reason 输入），强确认 dialog；成功仅 `{status:"deleted", removed_objects}`（**无 deleting 成功态**）；失败 502 `UPSTREAM_ERROR` 时数据库保留 `deleting` 可重试；管理员目标一律 `FORBIDDEN`。重置密码入口不在本轮（T55 / task-40）。

### 10.4 密码找回（人工）

- **不配置 SMTP**，**不提供**自助「忘记密码」邮件流程；UI 必须写明「请联系管理员重置」。
> **实现（T55，S152/S153）**：后端 `redirect_to` 精确白名单（S149，prod Pages / dev reset 两条）；前端 `community/reset.html` + `assets/reset.js`（独立页，不入 16 模块 DAG）：recovery token 只从 hash/query 读一次后立即 `history.replaceState` 清除，客户端 `persistSession:false`/`autoRefreshToken:false`/`detectSessionInUrl:false`，token 不落 localStorage/不写日志；CSP `script-src 'self'`、无 inline；新密码 16px 输入、8–72 位；成功清 hash 并给「去登录/我的主页」，无效/过期/更新失败给必要错误态。管理台账号 tab「重置密码」：`admin-password-reset` 生成一次性 link + `expires_at`，`redirect_to` 按当前社区路径拼 reset.html，dialog 关闭即清、不持久化；错误码 NOT_FOUND/UPSTREAM_ERROR/RATE_LIMITED/VALIDATION_FAILED 友好提示。根 `index.html` JS 跳转保留 `location.hash`，meta refresh 原样。真实 dev 走通：临时 dc-test-* 账号→生成链接→设新密→新密可登录/旧密失效/hash 清→清理账号，基线 5/300/60/237/2/1。prod Auth `uri_allow_list` 加 prod reset URL 仍为 Gate A。
>
> **上线 Gate A 注记**：prod Auth `uri_allow_list` 必须包含 `https://ww2186874-cyber.github.io/dianchuang-nav/community/reset.html`；属 prod Auth 配置变更，需用户批准；本轮未改 prod，未验证 Dashboard 值（CLI 不可读，人工核对）。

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

### 10.8 管理台治理入口（S144 F1）

- **隐藏评论**：看板 `dashboard_counts.hidden_comments` 与帖子 `hidden` 分开显示（旧 `hidden` 仍只计帖子）；内容管理工具栏「隐藏评论（N）」进入分页列表（帖子标题/状态、作者昵称、正文预览、更新时间）；恢复必填原因 1–500，走 `admin-moderate` comment restore，成功后列表与看板刷新。
- **附件管理**：内容行「⋯ → 附件」列出该帖附件；已发布帖走详情 API，隐藏帖走 `admin-read hidden_content`；删除必填原因 1–500，走 `admin-moderate` attachment delete；`reserved/uploading/verifying` 在途状态显示 `STATE_CONFLICT`；成功后刷新内容列表/看板/签名缓存。附件删除不物理删附件行（保留 `deleted`），软删除内容仍只改帖子状态。
- **永久删除**：内容行「⋯ → 永久删除」独立入口 + 强确认对话框，原因必填 1–500，走 `admin-content-write action="purge"`；仅该入口执行硬删/OSS 清理，既有「删除」保持软删，两者不得合并。
- 以上入口仅为管理员 UI；后端权限仍由 `admin-read` / `admin-moderate` / `admin-content-write` 的实时管理员校验兜底。

### 10.9 管理台审计日志与存储管理（S147）

- **审计日志 tab**：`admin-read action="audit_log"`；动作筛选（`all` + 20 个白名单动作）与 20/页 offset 分页；行显示 actor 昵称、动作中文标签、目标类型与短 id、原因、`created_at`、`metadata` 键值。`metadata` 仅为数据库白名单脱敏后的键值文本，**不自行拼接 URL/token，不生成外链**。
- **存储管理 tab**：`storage_stats` 展示 totals（成员/附件/字节/配额已用/预留/待核验数/待核验字节）、`by_status`/`by_kind` 计数与字节、成员全量配额行；`attachments` 按 `status`/`kind` 筛选、20/页，行显示文件名/类型/大小/状态/核验态/时间；行内删除复用 `admin-moderate attachment delete`（reason 必填 1–500，错误口径同 F1），成功后刷新附件列表与统计；不显示 `object_key`。`degraded_count = status='ready' && verified=false`，用于 T54 异常面可见化。
- 成员角色管理、分级权限不在本版范围（2026-12-05 用户决定暂缓）。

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
   - 核验完成（magic 通过）或 K6 降级后、调用 `commit_upload` 前，先写正式核验列：通过 → `verified=true, verification_method='head_range'`；HEAD/Range 超时或网络错误 → `verified=false, verification_method='degraded_upstream'`（K6 保留）；失败路径不变（删对象、释放预留、`failed`）。
   - 随后单事务锁 `profiles` 行与相关 `attachments` 行，置 `ready`、`quota_settled=true`、`reserved -= size`、`used += size`；头像按 9.3 的顺序替换（旧头像先 `deleting`，最后写 `profiles.avatar_attachment_id`）。
   - 核验的 HEAD/Range 超时为**单请求 5s**（非共享预算）；失败降级取决于 Edge 运行时到 OSS 的可达性，多区域路由差异见 §11.3 / T54。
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

> **正式标记（S137 / 0033）**：核验通过写 `verified=true, verification_method='head_range'`；HEAD/Range 超时或网络错误走 K6 降级 `verified=false, verification_method='degraded_upstream'`；`ready` 行必须带 `verification_method`，不得再用 `declared_sha256=64×0` 表达“未二次校验”。
>
> **超时与可达性（S138，原 S139）**：核验的 HEAD/Range 超时为**单请求 5s**（非共享预算）；HEAD/Range 失败降级取决于 Edge 运行时到 OSS 的可达性。S138 观测到 Edge 多区域路由差异（`us-west-1` 不可达、`eu-west-2` 正常），已登记 T54；不得据此把降级率归因于 5s 预算。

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
- 删除兜底：绕过 Edge 的直接删行（历史清理脚本、控制台手删、级联删除）由 `attachments` 的 `AFTER DELETE` 触发器 `attachments_refund_quota_on_delete` 回退 `used`——仅 `quota_settled=true` 的行、且用 `greatest(0, used - size)` 兜底；正常 `release_upload` 路径已在置 `deleted` 的同一 UPDATE 内复位 `quota_settled=false`，不会双扣（0029，T40 关闭）。

### 11.6 删除、附件挂接校验与孤儿清理

**删除草稿的受控闭环（`post-delete`，不得依赖数据库级联）**：

1. 校验：调用者是作者、`profiles.status='approved'`、帖子 `status='draft'`；否则 `FORBIDDEN`/`STATE_CONFLICT`。
2. 列出该帖**全部**附件（不只 `ready`）：若存在 `reserved`/`uploading`/`verifying`，先调用取消逻辑（释放预留 → `failed`）或返回 `STATE_CONFLICT`（提示稍后再删），避免删除后对象仍在写入。
3. 对 `ready` 附件：置 `deleting`（保留 `quota_settled=true`）→ 删除 OSS 对象（404 视为已删）→ 成功后按 9.3 的不变量在**同一事务**内扣一次 `used` 并置 `deleted`（`quota_settled=false`）。
4. 对 `failed` 附件：**不扣配额**（`quota_settled=false`，从未计入）；保留对象键并尝试删除 OSS 对象（404 忽略），成功后置 `deleted`；删除失败则保持 `failed` 供下次重试。
5. 对历史遗留的 `deleting` 附件：按 `quota_settled` 决定是否扣减（`true` 扣一次、`false` 不扣）；删除对象后条件置 `deleted`；已 `deleted` 的行直接跳过（幂等）。**不得**对同一行重复扣减。
6. **所有附件都进入 `deleted`（或该帖本来就无附件）之后**，才执行 `delete from posts where id=? and status='draft'`；任何一步失败：保留 `deleting`/`failed` 与对象键，返回 `UPSTREAM_ERROR`/`UPLOAD_VERIFY_FAILED`，允许重试，**不得**先删帖导致级联丢键。数据库 `posts` BEFORE DELETE 触发器会二次校验：仍有 `status <> 'deleted'` 的附件时直接拒绝（`STATE_CONFLICT`）。
7. 作者自删不写 `admin_actions`（非管理动作）；管理员删除（C12 attachment delete 或 T21 `admin-content-write` 的 `purge`）走下面「管理员删除闭环」并写 `admin_actions(post_delete/attachment_delete)`。
8. 重试的 `post-delete` 必须幂等：帖子已不存在 → 200；仍有 `deleting`/`failed` → 继续处理剩余对象；`used` 不得重复扣减。

**管理员删除闭环（C12/T21，S140）**：

- **管理员删附件（C12）**：`admin-moderate` 接受 `target_type="attachment"`、`action="delete"`，先由 `admin_attachment_begin_delete` 把附件置 `deleting`（允许 `ready/failed/deleting`；`reserved/uploading/verifying` → `409 STATE_CONFLICT`），Edge 删除 OSS 对象后由 `admin_attachment_finish_delete` 调既有 `release_upload` 结算（`used` 只对 `quota_settled=true` 扣一次，0029 触发器兜底不双扣）并写 `admin_actions(attachment_delete)`。头像同样可删，删除后清空 `profiles.avatar_attachment_id`。附件行保留 `deleted` 状态（不物理删除），便于审计定位。
- **管理员硬删帖（T21）**：`admin-content-write` 新增 `action="purge"`（与既有软删 `action="delete"` 并存；软删只改 `posts.status`，不动附件/OSS）。`admin_post_purge_begin` 先把帖子置 `deleted`、附件 `ready/failed → deleting`（有 `reserved/uploading/verifying` 时 409）；Edge 逐附件删对象并走 `admin_attachment_finish_delete`；`admin_post_purge_finish` 确认全部附件 `deleted` 后物理删帖（0005 防误删触发器放行），写 `admin_actions(post_delete, hard_delete=true, attachments_removed=N)`，每附件另写 `attachment_delete`。硬删帖级联清除 `deleted` 附件行与评论；审计 append-only 保留。
- **允许状态（裁决 2）**：硬删允许任意帖子状态（`draft/published/hidden/deleted`）；安全门槛由前端强确认 + `reason` 必填承担（alice 跟进轮）。
- **失败/重试（裁决 5）**：审计只在对象删除与配额结算成功之后落库；失败时附件留 `deleting`、帖子留 `deleted`，可重试；不写「删除失败」审计。
- **幂等（裁决 6）**：`admin_attachment_finish_delete` / `admin_post_purge_finish` 对已不存在目标返回 `200 {status:"deleted", changed:false}`，不重复扣配额、不重复审计。
- **悬空引用（裁决 4 / S144 F1）**：后端不自动清洗 `posts.details.cover_attachment_id` / `image_ids`（含正文插图引用）。前端容错口径：explore 封面签名失败保留底层类型锚（不清空媒体位）；detail 图集仅保留当前 `ready` 附件的 `image_ids`（悬空 id 跳过）；media 图集签名失败显示「图片不可用」占位；markdown 插图查不到附件时保留 alt 文本；管理台封面回退类型 glyph。
- **附件发现（裁决 7）**：本轮不改 `admin-read`；已发布帖用现有详情 API 的附件列表取 `attachment_id`，隐藏帖走 `hidden_content`；`post_attachments` 专用 action 仅作未来可选增强，不登记债务。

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
| 11 | `POST /admin-read` | 管理员 JWT（实时校 status） | `{action, ...}`，`action` ∈ pending_applications / application_detail / audit / member_quota / hidden_content / hidden_comments / dashboard_counts / account_history / admin_content / audit_log / storage_stats / attachments | 按 action 返回白名单字段；`application_detail` 含真名/学号/备注/联系方式，`account_history` 额外含 `apply_note` 摘要（§12.2.1） | 只读；非管理员 → `FORBIDDEN`；每次最多 200 条 |
| 12 | `POST /admin-review` | 管理员 JWT（实时校 status） | `{target_user_id, decision, reason}`，`decision` ∈ approve / reject / disable / enable | `{status}` | 重复批准同一结果 → 200 幂等；昵称冲突 → `VALIDATION_FAILED`；`reject` 仅 `pending`（approved → `STATE_CONFLICT`，改走 disable）；唯一管理员 reject 自己 / 最后一名管理员 → `FORBIDDEN` |
| 13 | `POST /admin-moderate` | 管理员 JWT（实时校 status） | `{target_type, target_id, action, reason}`，**本阶段** target_type ∈ post / comment，action ∈ hide / restore / feature / unfeature | `{status}` | 重复隐藏/恢复/精选 → 200 幂等；attachment delete 见 13a，硬删帖见 13b |
| 13a | `POST /admin-moderate`（新增 target/action 组合） | 管理员 JWT | `{target_type:"attachment", target_id:<attachment uuid>, action:"delete", reason:"..."}`；reason 必填 1–500 | `{status:"deleted", changed:boolean, removed_objects:number, quota_released:boolean}` | 已 deleted → 200 changed=false；reserved/uploading/verifying → 409；OSS/结算失败 → 502 且保留 deleting 可重试 |
| 13b | `POST /admin-content-write`（新增 action） | 管理员 JWT | `{action:"purge", post_id:<post uuid>, reason:"..."}`；reason 必填 1–500 | `{status:"deleted", changed:boolean, removed_objects:number, attachments_removed:number}` | 已不存在 → 200 changed=false；进行中附件 → 409；OSS/结算失败 → 502，帖子保持 deleted、附件 deleting 可重试 |
| 14 | `POST /admin-password-reset` | 管理员 JWT（实时校 status） | `{target_user_id, redirect_to?}`；`redirect_to` 仅两条精确白名单（prod Pages `reset.html` / 本地 `127.0.0.1:8123` `reset.html`）；query/hash/尾斜杠/外部一律 `VALIDATION_FAILED` | `{link, expires_at}`（仅本次展示） | **不幂等**（每次新链接），不落库不记日志；缺省 `redirect_to` 保持 Site URL 原行为 |
| 15 | `POST /account-delete` | 本人 JWT / 管理员代删 | `{confirm:"DELETE_MY_ACCOUNT"}` 或 `{target_user_id, confirm}` | **成功 `{status:"deleted", removed_objects}`（无 deleting 成功态）** | 幂等：数据库 `deleting` 仅内部重试态；全部对象删除成功才返回 `deleted`；失败 502 `UPSTREAM_ERROR` 保留 `deleting` 可重试；管理员目标 → `FORBIDDEN` |
| 16 | `POST /cleanup-uploads` | `x-cleanup-token` 或管理员 JWT | `{mode}`，`mode` ∈ expired / orphans / all | `{scanned, deleted, failed}` | 幂等（按状态与时间窗收敛） |
| 17 | `POST /rest/v1/rpc/get_my_quota` | 用户 JWT | `{}` | `{used, reserved, limit}` | 只读；只返回本人 |

> `hidden_comments`（S141，独立 action）：请求 `{action:"hidden_comments", limit?, offset?}`；不接受 `status/q/type/sort`（传了 `VALIDATION_FAILED`）；响应 `{comments:[{id, post_id, post_title, post_status, author_id, author_nickname, body, status, created_at, updated_at}], has_more}`；只含 `comments.status='hidden'`，分页 ≤200，不返回 `object_key`/私密字段。

| action | 请求 | 响应 |
| --- | --- | --- |
| `audit_log`（S145） | `{action:"audit_log", action_filter?:"all"|<action>, limit?, offset?}`；`action_filter` 缺省/all=全部；分页 ≤200 | `{rows:[{id, actor_user_id, actor_nickname, action, target_type, target_id, reason, request_id, created_at, metadata}], has_more}`；metadata 见 §12.2.1 白名单 |
| `storage_stats`（S145） | `{action:"storage_stats"}`；无筛选 | `{totals:{members,attachments,bytes,quota_bytes_used,quota_reserved_bytes,degraded_count,degraded_bytes}, by_status:[{status,count,bytes}], by_kind:[{kind,count,bytes}], members:[{user_id,nickname,status,quota_bytes_used,quota_reserved_bytes,quota_limit,attachment_count,attachment_bytes}]}` |
| `attachments`（S145） | `{action:"attachments", status?:"all"|reserved|uploading|verifying|ready|failed|deleting|deleted, kind?:"post_file"|"avatar", author_id?:uuid, limit?, offset?}` | `{attachments:[{id,post_id,author_id,kind,file_name,mime_type,size_bytes,status,verified,verification_method,created_at}], has_more}`；**不含 `object_key`** |

> `audit_log` 的 metadata 在数据库内按 action 白名单脱敏（仅标量，未知键丢弃）；`storage_stats` 的 `totals/by_status/by_kind` 统计全部 attachment 行（含 `deleted` 元数据，当前配额占用看 `quota_bytes_used`）；`attachments` 列表的 `author_id` 由 `owner_id` 映射；附件删除复用 S140 的 `admin-moderate attachment delete`，不新增删除 API。

> 前端（S147）：管理台「审计日志」「存储管理」两 tab 分别消费 `audit_log` 与 `storage_stats`/`attachments`；管理台深链 `?tab=audit|storage` 白名单见 core `parseRoute`。

> 既有 `action:"delete"` 仍为软删除；`purge` 为不可恢复硬删除，两者前端必须分开入口与强确认。

### 12.2.1 `admin-read` 响应字段白名单与缓存

| action | 返回字段（**仅**这些） | 备注 |
| --- | --- | --- |
| `pending_applications` | `user_id, nickname, status, created_at` | 列表不返回私密字段 |
| `application_detail` | `user_id, nickname, status, created_at, approved_at, real_name, student_id, apply_note, contact` | 仅管理员；**真名 / 学号 / 联系方式只在此 action 返回**；不返回邮箱/令牌 |
| `audit` | `id, actor_user_id, action, target_type, target_id, reason, request_id, created_at, metadata` | `metadata` 只含白名单键；分页 ≤200 |
| `audit_log` | `rows[{id, actor_user_id, actor_nickname, action, target_type, target_id, reason, request_id, created_at, metadata}]` + `has_more` | metadata 在数据库内按 action 白名单脱敏（见下）；分页 ≤200 |
| `storage_stats` | `totals{members,attachments,bytes,quota_bytes_used,quota_reserved_bytes,degraded_count,degraded_bytes}`；`by_status[{status,count,bytes}]`；`by_kind[{kind,count,bytes}]`；`members[{user_id,nickname,status,quota_bytes_used,quota_reserved_bytes,quota_limit,attachment_count,attachment_bytes}]` | 仅管理员；无 `object_key`/邮箱/真名/学号 |
| `attachments` | `attachments[{id,post_id,author_id,kind,file_name,mime_type,size_bytes,status,verified,verification_method,created_at}]` + `has_more` | 仅管理员；**不含 `object_key`**；status/kind/author_id 筛选 + 分页 ≤200 |
| `member_quota` | `user_id, nickname, status, quota_bytes_used, quota_reserved_bytes, quota_limit` | `quota_limit` 固定 `524288000` |
| `hidden_content` | posts：`id, type, title, status, author_id, is_featured, updated_at`；comments：`id, post_id, author_id, body, status, created_at`；attachments：`id, post_id, kind, file_name, mime_type, size_bytes, status` | 不返回 `object_key` |
| `hidden_comments` | `comments[{id, post_id, post_title, post_status, author_id, author_nickname, body, status, created_at, updated_at}]` + `has_more` | 仅管理员；只含 `comments.status='hidden'`；不返回 `object_key`/邮箱/私密字段 |
| `dashboard_counts` | `pending, hidden, hidden_comments, featured, total, reports_pending, appeals_pending`（RPC `admin_dashboard_counts`） | 只返回计数；`hidden` 仍只统计 `posts.status='hidden'`（旧语义不变），`hidden_comments` 单独统计全部 `comments.status='hidden'` |
| `account_history` | `rows[{user_id, nickname, status, created_at, approved_at, apply_note}]` + `has_more` | **列表含 `apply_note` 摘要**（截断展示，S83 起）；真名 / 学号 / 联系方式仍只在 `application_detail`；支持 `status` / `q` / 分页 |
| `admin_content` | posts / comments / attachments 三组，字段同 `hidden_content` 白名单 | 管理台内容管理列表；不返回 `object_key` |

- 所有 `admin-read` 响应必须带 `Cache-Control: no-store` 与 `Vary: Authorization`；私密数据不得被浏览器/代理缓存。
- 非管理员：403，响应体仅 `{error:{code,message,request_id}}`，**不含**真名/学号/备注/联系方式/邮箱/对象键。
- 分页 `limit<=200` + `offset`；大批量导出另立项，不做无上限返回。
- 前端（S147）：`attachments` 列表不渲染 `object_key`；`audit_log` 的 `metadata` 仅文本展示，不拼 URL/token/外链。

#### `audit_log` metadata 白名单（S145）

`audit_log` 的 metadata 在数据库内按 action 白名单键过滤，且只保留字符串/数字/布尔标量；数组/对象、未知键一律丢弃；绝不返回 `object_key` / `signed_url` / token / email / 私密字段。未知/未列 action → 空对象（fail-safe）。

| action | 允许 metadata 键 |
| --- | --- |
| `account_approve` | `from_status,to_status,source,granted_role` |
| `account_reject` / `account_disable` / `account_enable` | `from_status,to_status` |
| `account_delete` | `removed_objects` |
| `password_reset_link` | 空对象 |
| `post_hide` / `post_restore` / `post_feature` / `post_unfeature` | `from_status,to_status,from_featured,to_featured` |
| `post_delete` | `from_status,to_status,from_featured,to_featured,hard_delete,attachments_removed` |
| `comment_hide` / `comment_restore` / `comment_delete` | `from_status,to_status` |
| `attachment_delete` | `kind,size_bytes,post_id,from_status,to_status,quota_released` |
| `cleanup_run` | `mode,scanned,deleted,failed,error` |
| `report_uphold` / `report_dismiss` | `target_type,target_id,reason,hidden` |
| `appeal_approve` / `appeal_reject` | `target_type,target_id,restored` |
| 未知/未列 action | 空对象（fail-safe） |

### 12.3 公开读与客户端直写（PostgREST）

> S110 前端口径（计数/搜索/排序/来源筛选/共享行组件/返回恢复）见 [wiki-consolidation.md](wiki-consolidation.md) v1.1；本表的后端签名与口径不变。

| 用途 | 请求 |
| --- | --- |
| 公开列表（S94；**S109 扩 p_sort**） | `POST /rest/v1/rpc/posts_list_published`（`p_type` / `p_types` / `p_q` / `p_tag` / `p_author` / `p_cursor_published` / `p_cursor_id` / `p_limit` / **`p_sort`**；`p_sort=published`（默认）键集 `published_at desc, id asc` 与 S94 完全一致，`p_sort=updated` 键集 `updated_at desc, id asc` 且**游标值仍走 `p_cursor_published`**；非法 `p_sort` → `VALIDATION_FAILED`；limit 函数内夹紧 ≤50；返回 `author` 与 RPC 内算的 `comment_count`）；计数 `posts_count_published`（同过滤条件下的总数）、`posts_counts_published`（按类型矩阵，前端「全部 = Σ五类」） |
| 我的内容（S94） | `POST /rest/v1/rpc/posts_list_mine`（`p_status` / `p_types` / `p_q` / `p_cursor_updated` / `p_cursor_id` / `p_limit`；键集 `updated_at desc, id desc`；limit ≤100）；计数 `posts_counts_mine`（状态×类型矩阵）、`posts_count_mine`（状态∩类型∩关键词）；RLS `posts_select_own` 生效，**函数仅授 authenticated / service_role**（已显式 `revoke … from anon`） |
| 我的评论（S141） | `POST /rest/v1/rpc/comments_list_mine`（`p_status` / `p_cursor_created` / `p_cursor_id` / `p_limit`；`p_status` ∈ null / published / hidden；键集 `created_at desc, id desc`；limit 1–100；返回 `id, post_id, post_title, post_status, body, status, created_at, appeal_status`；仅本人含 hidden，RLS `comments_select_own`/`appeals_select_own` 生效；非法 `p_status` 返回空集、不抛 400；帖子对调用者不可见时 `post_title/post_status` 为 null，前端占位/回退；前端入口（S146）：owner 主页「我的评论」tab，键集分页 20/页，`post_title` 为 null 时占位「（帖子不可见）」，`appeal_status` 回显并控制申诉入口） |
| 内容详情 | `GET /rest/v1/posts?id=eq.<id>&select=id,type,title,summary,details,status,published_at,created_at,attachments(id,kind,file_name,mime_type,size_bytes,status)`（附件策略过滤） |
| 评论 | `GET /rest/v1/comments?post_id=eq.<id>&select=id,body,created_at,author:profiles(id,nickname)&order=created_at.asc` |
| 成员公开资料 | `GET /rest/v1/profiles?id=eq.<id>&select=id,nickname,avatar_attachment_id,bio,direction,homepage_url,status` |
| 建草稿 | `POST /rest/v1/posts`（body 含 `author_id`、`status:"draft"`） |
| 改草稿 | `PATCH /rest/v1/posts?id=eq.<id>&status=eq.draft`（仅 `title`/`summary`/`details`；**不得**带 `status` 字段） |
| 改资料 | `PATCH /rest/v1/profiles?id=eq.<self>`（仅昵称/简介/方向/主页） |
| 删自己评论 | `DELETE /rest/v1/comments?id=eq.<id>&author_id=eq.<self>` |

- **没有** `DELETE /rest/v1/posts` 的客户端路径；删草稿必须调 `post-delete`。
- **分页（S94 起）**：列表一律走 RPC 键集分页（`posts_list_published` / `posts_list_mine`），`limit` 在函数内夹紧（公开 ≤50、本人 ≤100），前端只做游标推进；首屏成本与总行数无关，不再用「单次大 limit 拉全量再截断」。旧口径「公开列表固定 `limit<=50`」作废。
- **搜索（S94 起；S109 扩字段与多词 AND）**：`posts_search_match(title, summary, details, author_nickname, q)`（5 参）——空/全空白 `q` 不过滤；否则按空白切 token，**每 token 都要命中（AND）**，每个 token 在 标题 / 摘要 / `details.body` / `details.site_name` / `details.why` / `details.tags`（数组任一）/ **作者昵称** 中任一命中（OR）。匹配为 `ILIKE '%token%'`（**不转义** `%`/`_`），配 pg_trgm GIN 索引（title / summary / body / site_name / why / `profiles.nickname`）；前端只传 `p_q`，**不再对成员行做客户端二次过滤**。已知边界：**tags 的 token 子串无索引路径**；**1–2 字中文词的 trgm 召回退化**为全表扫描；万级行下延迟**未压测**（maintenance T37 及 T37-注）。
- **排序（S109）**：公开列表两态 `p_sort`（`published` 默认 / `updated`）；资源库「最近更新」用 `updated`，官方资料（`links.js`）无 `published_at`，按 `updated` 字段本地比较（缺失按最旧）。切换排序重置游标、回到顶部、保留 `q/tab/src`。
> **S143 / T37 优化**：`posts_list_published`、`posts_list_mine`、`posts_count_published`、`posts_counts_published`、`posts_count_mine` 在 `p_q` 为 null/空白时走独立快速路径，**不调用 `posts_search_match`**；type/tag/author/键集/limit/状态语义与旧路径完全一致（014 等价断言）。非空 `p_q` 仍走原 match。`p_tag` 精确过滤新增 `posts_tags_gin_idx`（`(details->'tags')`，`jsonb_path_ops`，partial `status='published'`）；自由词 tags 搜索仍走 match 全扫，不承诺索引加速。1–2 字中文搜索保持全表扫描边界，前端既有 200ms debounce 保留，不承诺亚秒；pgroonga 仅留未来可选，不立债务。

- **计数（S94 起）**：计数来自服务端矩阵（公开按类型、本人按状态×类型），口径仍是「状态 ∩ 类型，全部 = Σ 五类」，与已加载页数无关；前端不得再用已加载行数当计数。资源库 tab 角标（S109 起）以「组计数」口径缓存（成员 route/site 走 `posts_counts_published`，官方走本地常量），**不随加载更多跳变**。
- **混合口径**：资源库的「成员条目」（学习路线 / 网站推荐）走上述 RPC；「官方资料链接」仍来自 `data/links.js` 静态数据并在客户端过滤（不服务端化）。
- **列表摘要与附件计数（S112 / 0031）**：`posts_list_published` / `posts_list_mine` 返回的 `details.body` 是**服务端纯文本摘要 ≤200 字**（`_content_markdown_plain`），并追加 `attachment_count`（本帖 ready `post_file` 总数）与 `image_count`（其中图片数）两个标量列；**详情页仍走 REST select 取全量 body**；搜索仍匹配全量 body。前端 `teaserOf`/`firstLineOf` 可安全截断（摘要无 Markdown 标记）。
- **资源库口径统一（S109 定稿，S110 实现）**：计数/搜索/排序/筛选/共享资源行组件/来源感知返回/命名口径以 [wiki-consolidation.md](wiki-consolidation.md) 为唯一实现依据；本文件的 §12.3 只规定 RPC 口径，展示与交互细节看该契约。
- **「换一批」（探索页）**：只对**已加载页**做确定性重排，不重新请求、不保证覆盖未加载页；分页后语义是「已加载范围内换序」。
- **键集并发特性（已知，不做快照）**：分页途中若有人新发布 / 删除 / 改时间，可能漏掉或重复少量条目（keyset 无事务快照）；这是接受的特性，不引入游标快照表。
- 统一使用显式列清单的理由：`profiles` 的配额列未授权、`attachments.object_key` 不得下发；即使某表当前全部列都可见，也按显式列书写，避免未来加列时默认泄露。
- **PostgREST 双向 FK 必须显式 hint**：`profiles` 与 `attachments` 之间有两条外键（`attachments.owner_id`、`profiles.avatar_attachment_id`），自动推断会产生歧义。嵌入时必须写明约束/列 hint，例如 `attachments!attachments_owner_id_fkey(...)` 与 `avatar:attachments!profiles_avatar_attachment_id_fkey(...)`；所有 `select` 仍必须显式列，**禁止** `select=*`。
- `posts` 与 `attachments` 只有 `attachments.post_id` 一条 FK，可从 posts 侧 `attachments(...)` 嵌入；但也必须显式列，且不含 `object_key`。

**列表评论数（S94 起；v1.2.1 的嵌入 `comments(id)` 口径作废）**：

- **形状**：列表 RPC 在函数内用 `(select count(c.id) from comments c where c.post_id = p.id and c.status = 'published')` 计算并返回 `comment_count`；前端不再请求 `comments(id)` 嵌入，也不再依赖 `comments.status=eq.published` 请求参数。
- **计数口径**：只计 `status='published'` 的评论（RLS 仍适用于 RPC 调用者；作者可见的隐藏评论不计入）；0 条仍显示「0 条评论」，前端把 `comment_count` 归一为数字。
- **不得启用的替代方案（历史证据保留）**：顶层聚合 `comments(id.count())` → 400 `PGRST123`（未开 `db-aggregates`）；嵌入聚合 `comments(count)` → 401 / 42501（anon 无表级 SELECT）。scalar 子查询 + RPC 内算是当前唯一可用口径。
- **扩展性**：每条先按 `comments(post_id)` 索引做一次 scalar count，成本随页大小而非总评论量增长；超大评论量下的逐行子查询成本未压测。

### 12.5 举报 / 申诉（治理，S100）

**表（0028）**：`reports(id, reporter_id, target_type ∈ post|comment, target_id, reason ∈ spam|plagiarism|inappropriate|other, detail ≤200, status ∈ pending|resolved|rejected, created_at, resolved_at, handle_note ≤200)`；`appeals(id, appellant_id, target_type ∈ post|comment, target_id, reason 1–500, status ∈ pending|approved|rejected, created_at, reviewed_at, note ≤200)`。唯一约束：`reports(reporter_id,target_type,target_id)`、`appeals(target_type,target_id)`（同一目标仅一条申诉）。`admin_actions` 的 action/target_type 约束同步扩展（`report_review`/`appeal_review`）。

**RLS（6 条）**：`reports_insert_own`（仅 `reporter_id = auth.uid()` 且 approved）、`reports_select_own`、`reports_admin_all`；`appeals_insert_own`、`appeals_select_own`、`appeals_admin_all`。表权限 `revoke all from anon, authenticated` 后按策略授予；service_role 走 RPC。

**RPC（security definer，固定 search_path）**：`report_create`（去重命中 `unique_violation` → `STATE_CONFLICT`）、`report_review`（uphold → 目标 published 时联动隐藏并写审计；dismiss → rejected）、`appeal_create`、`appeal_review`（approve → hidden 目标恢复并写审计）；`admin_dashboard_counts(p_actor_id)` 增 `reports_pending` / `appeals_pending`。四个 RPC 均 `revoke all from public, anon, authenticated` 后仅 `grant execute … to service_role`（§B.7）。

> **评论申诉（S141 起正式入口）**：0028 的 `appeal_create` 已支持 `target_type='comment'`（owner + 仅 hidden + 每目标唯一），Edge `appeal-create` 已接受 comment；S141 新增「我的评论」列表（`comments_list_mine`）作为 owner 入口，`appeal_status` 回显申诉状态。管理员 `appeal-review` 批准后联动 `admin_moderate(restore)` 恢复评论并写 `appeal_approve` + `comment_restore` 审计；不改变既有状态机/唯一约束/权限口径。

**Edge（4 个，`verify_jwt=true`）**：`report-create`（requireUser + 20/h）、`report-review`（requireAdmin + 120/h）、`appeal-create`（requireUser + 10/h）、`appeal-review`（requireAdmin + 120/h）；`admin-read` v3 新增 `reports` / `appeals` 两个 action（状态筛选 + 分页 + 举报人/申诉人昵称 + 目标摘要 ≤60 字，不返回私密字段）。

**前端入口（S100）**：详情页「举报内容」按钮（`#report-post`，approved 且非本人）；评论行「举报」（approved 且非本人）；owner 在本人主页「已隐藏」状态的作品/站点行有「申诉」；管理台第三 tab「举报申诉」（`#/admin?tab=reports`，空 `#/admin` 不写该 tab，白名单由 `parseRoute` 维护）。**S146 起** owner 主页「我的评论」tab 对 hidden 评论提供申诉 dialog（同一 `appeal-create` comment；pending/approved 禁用）。

**状态机**：举报 `pending → resolved`（uphold）/ `rejected`（dismiss）；申诉 `pending → approved`（approve，目标 hidden→published）/ `rejected`（reject）。非 pending 再处理 → `409 STATE_CONFLICT`；目标已删除/缺失时 RPC 容忍（举报/申诉本身仍落终态，联动 hide/restore 跳过）。纯逻辑镜像见 `supabase/functions/tests/policy_spec.ts` 的 `reportReviewOutcome` / `appealReviewOutcome`。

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


> §18（验收矩阵）不在此文件，见 [member-community-acceptance.md](member-community-acceptance.md)；§20（变更记录）见 [member-community-changelog.md](member-community-changelog.md)。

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

