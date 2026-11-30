# 电创导航 · 成员社区（新版界面 + 真实数据）

本目录是成员社区的独立前端，与正式导航首页完全隔离。界面已按 `previews/06`、`07`、`08` 整体换版：**产品式首页 + 卡片探索 + 目录式知识库 + 公开主页 + 详情 + 成员中心**，数据全部来自真实 Supabase（RLS 过滤后的 published 内容）与根站 `data/links.js`（只读）。**演示数据、演示身份、原型 SVG 一律不进入本目录**；**附件上传/OSS 仍在后续阶段**，驱动类以仓库链接闭环，界面只注明「附件后续开放」，无假上传按钮。

依据：`docs/contracts/member-community.md`（v1.2.0）。本目录前端 owner 为 `community-ui`；契约与共享集成 owner 为 DeepSeek `community-integration`。

## 1. 重要边界（先读）

- **需要 HTTPS**：社区涉及 Auth 会话与跨域请求，必须在 HTTPS（或 `http://localhost` 调试）下运行。直接双击 `community/index.html`（`file://`）只会显示「社区需 HTTPS」的友好说明，**不承诺可用**（契约 D11 / §4.4）。正式导航首页仍支持 `file://`，不受影响。
- **公开配置已填**：`config.js` 已填入真实 Supabase Project URL 与 publishable key（仅公开信息）；页面可进入真实 Auth 流程。未配置时仍会显示横幅并禁用按钮，不会伪造成功。
- **已连接 dev 并完成 A/B/C 联调**：0013/003、0014/004 已在 dev 真实执行（契约 E-04/E-07），7 个 Edge 函数已部署且 `verify_jwt=true`。A、C 已批准，B 已拒绝（用户管理员操作；A/C 公开 `profiles.status=approved`，B 仅用户确认 rejected）。D 为新的虚构 pending 账号，供用户测首次管理列表/详情；v3 的 Alt+Tab 状态保持已人工验收，v4 保留该修复。
- **无构建 / 无 npm / 无运行时 CDN**：只引用本地 `vendor/` 固定版 supabase-js 与本地 CSS/JS；字体/logo 复用根 `assets/` 的相对路径（只读，不改根资产）。
- **官方资料只读复用**：知识库的器件手册、在线工具、课业传承直接读取根站 `data/links.js` 的 `window.NAV_DATA`（`community/index.html` 中以 `../data/links.js?v=N` 引入），不复制快照、不回写；成员路线/站点才是社区 posts。
- **安全边界在后端**：前端的路由 guard、管理员判断只是引导；真正的权限判定由 Edge 函数与数据库 RLS/事务实时完成。前端无任何提权入口。

## 2. 页面与路由（hash SPA）

| 路由 | 页面 | 说明 |
| --- | --- | --- |
| `#/` | 首页（06 产品式） | 真实成员作品卡（`listPublished`，≤3 张）；入口：社区探索 / 知识库 / 成员中心 |
| `#/explore` | 社区探索（07 卡片流） | 真实 published 的板卡与驱动；分类、搜索、推荐/最新、换一批；详情返回保留筛选与滚动 |
| `#/wiki` | 知识库（08 目录式） | 左侧目录：学习路线（成员）/ 器件手册 / 工具与站点 / 课业传承；官方资料读 `NAV_DATA` |
| `#/k/<id>` | 官方资料详情 | 来自 `data/links.js` 的标题/摘要/标签/真实下载链接与资料包 |
| `#/p/<post_id>` | 内容详情 | 新版排版：类型详情 + 平铺评论；获批可评论；管理员可隐藏/精选 |
| `#/u/<user_id>` | 成员公开主页 | 开放头部（首字母头像占位 + 昵称 + 已获批 + 方向 + 简介 + 作品主页）+ 公开作品列表；**绝不显示真名/学号/邮箱** |
| `#/me` | 成员中心 · 内容与草稿 | 草稿/已发布/被隐藏；发布/撤回/编辑入口 |
| `#/status` | 成员中心 · 账号与权限 | 按 `profiles.status` 展示 pending/rejected/approved/disabled/deleting |
| `#/admin` | 成员中心 · 管理台 | 仅管理员（`app_metadata.role`）；账号审批 / 内容管理 |
| `#/me/new/<type>` | 新建内容 | 四类型表单，保存草稿（PostgREST RLS 列） |
| `#/me/edit/<post_id>` | 编辑内容 | 草稿走 PATCH 列；已发布走 post-update-published |
| `#/me/profile` | 我的资料 | 独立表单更新 nickname/bio/direction/homepage（**不走 account-apply**） |
| `#/login` · `#/register` | 登录 / 注册并申请 | 真实 Supabase Auth；无自助找回，联系管理员人工重置 |
| `#/browse/<type>` · `#/featured` | 旧链接兼容 | 规范化重定向到 `#/explore`（后者带 `cat`/`view`），不保留第二套浏览 UI |

顶栏统一为：品牌（回 `#/`）+ **首页 / 社区探索 / 知识库** + **发布内容** + **真实头像菜单**（我的主页、成员中心、管理仅管理员、退出；未登录为登录/注册/浏览）。没有演示身份切换，也没有旧「入口/社区精选/浏览/我的内容/我的状态/退出」导航。

状态行为：
- `pending`：显示待审批，可更新申请（重新提交回 pending）。
- `rejected`：显示未通过，可重新提交。
- `approved`：可创作（`#/me`）；状态页显示获批说明。发布即公开、无预审，管理员可事后隐藏。
- `disabled` / `deleting`：只给状态说明，无表单。

注册字段（契约 §10.2）：`email` / `password` / `nickname` / `real_name` / `student_id` / `apply_note` / `contact`。真实姓名/学号必填，**仅经 `account-apply` 提交**，不写 localStorage、不写日志。

## 3. 文件清单

```
community/
├── index.html                 页面骨架 + meta CSP + 静态 file:// 闸门 + 本地资源引用（共用 ?v=N，当前取值见 [maintenance §D](../docs/contracts/maintenance.md)；含 ../data/links.js）
├── config.js                  公开配置（已填 Public URL + publishable key；仅公开信息）
├── config.example.js          配置示例与说明
├── README.md                  本文件
├── assets/
│   ├── community.css          社区全部样式（独立 :root，复用首页视觉语言）
│   ├── api.js                 supabase 客户端 + 统一 functions.invoke 封装 + 错误码映射 + 显式列资料读取
│   └── app.js                 路由/视图/表单/状态/对话框/焦点管理（全部 textContent 安全 DOM）
├── vendor/
│   ├── supabase-js-2.119.2.min.js   固定版 UMD（运行时不走 CDN）
│   ├── LICENSE.supabase-js.txt      MIT 许可原文
│   ├── README.md                    来源/版本/SHA256/升级规则
│   └── SHA256SUMS.txt               校验清单
└── tests/
    ├── static_checks.py       静态 JS/DOM 契约检查 + 公开配置/远程依赖/敏感信息扫描
    ├── browser_probe.mjs      headless Edge CDP 真实浏览器界面探针（1440/360/console/guard）
    ├── browser_stub_probe.mjs 内容切片全链路 fetch-stub 探针（公开/四类型/草稿/发布/撤回/编辑/评论/管理/guard/错误空态/布局/reduced-motion/键盘；不连接真实云）
    ├── admin_no_refetch_probe.mjs       审批成功本地更新的浏览器 stub 探针（不读管理员凭据）
    ├── admin_parallel_cache_probe.mjs   初始 profile/list 并行、详情缓存、局部刷新、非 admin 探针
    ├── status_optimization_probe.mjs    profile/private 并行 + private 失败安全浏览器探针
    ├── status_approved_ignores_private_probe.mjs  approved 并行读 private 但忽略结果的浏览器探针
    ├── auth_visibility_probe.mjs       同用户 SIGNED_IN/TOKEN_REFRESHED/focus 不清空管理页探针
    └── edge_harness.mjs                唯一临时 profile/端口的 Edge 启停器（唯一允许的进程清理入口）
```

## 4. 本地预览（已配置，会连接真实 dev）

`file://` 只显示闸门说明。请从仓库根启动本地静态服务器，并打开精确 URL：

```powershell
python -m http.server 8123 --bind 127.0.0.1 --directory .
# 浏览器打开 http://127.0.0.1:8123/community/
```

- `COMMUNITY_ALLOWED_ORIGINS` 已显式包含 `http://127.0.0.1:8123` 与 `http://localhost:8123`；后端不会隐式允许其他 loopback 端口/HTTP origin。生产 Pages origin 仍为 `https://ww2186874-cyber.github.io`。
- 页面现在会连接真实 dev Auth/Edge；不要用真实个人姓名/学号做测试，也不要在「Confirm email」仍开启时创建会无法登录的测试账号。
- 若浏览器缓存了旧 `config.js`，请强刷；本地静态服务对静态文件不做缓存保证。

## 5. 自测

```powershell
# 静态契约/占位/远程依赖/敏感信息扫描（含 node --check 语法检查，若可用）
python "community\tests\static_checks.py"
```

脚本检查项见其输出（含 `node --check` 语法检查、CSP/本地资源/无 innerHTML/显式列/16 错误码/公开配置/敏感信息扫描，以及 P0/P1/P3/内容切片 K/公开主页 L/整体换版 N/精确移植 P/资源版本断言）。**通过数与总数以脚本输出为准**；当前资源版本见 [maintenance §D](../docs/contracts/maintenance.md)，最近一次自测结果记在该文件 §G 台账（精确移植轮新增 P1–P10 组件基线断言与 K13「公开列表显式列含 details」；几何修复轮新增 P11–P13：匿名成员中心结构、外壳不做 flex 拉伸、公开主页返回链移出文档流；P3 轮新增 C12–C15：列表嵌入 `comments(id)`、只计 published、归一化 `comment_count`、四处列表渲染）。

内容切片全链路 stub 探针（**不连接真实云**，fetch 被拦截 + 假会话）：

```powershell
node "community\tests\browser_stub_probe.mjs"
```

断言条数以脚本输出为准（最近一次结果见 [maintenance §G](../docs/contracts/maintenance.md)），通过时 console/exception 为空：新版首页（hero/三入口/真实作品卡/无图片/无演示文案/1440 无溢出）、探索（真实类型卡片/排除路线与站点/三分类 chip/无图片无伪造计数/分类筛选/搜索命中与高亮/排除类型空态/换一批 seed 只加一次/最新禁用换一批/旧 browse·featured 规范化/详情返回保留状态）、顶栏（四项 + 发布内容 + 头像菜单开合与 Esc、无旧导航项）、知识库（四目录/成员路线链 #/p/、官方链 #/k/、工具与站点混合、官方资料页真实外链、2550 无溢出）、详情 https 链接与评论本地追加/自删、公开主页（开放头部/方向/简介/主页链接/作品计数与精选/隐藏与草稿不出现/点作品进真实详情/后退回主页/空态/统一不可用/长昵称与长简介 1440、2550、360 无溢出）、我的内容发布/撤回本地更新、新建 site/driver repo 必填校验、编辑草稿预填/保存、资料编辑独立表单、成员访问 admin guard、不存在详情空态、reduced-motion、键盘焦点、管理员 tabs/内容管理 hide/feature/restore/reason 必填/评论隐藏本地移除。精确移植轮另覆盖 06 首页 hero/四入口/页脚 DOM、07 最终卡片与 08 左侧目录 + 右侧目录行、详情/公开主页/成员中心组件类与 `?v=9`。几何修复轮新增 11 项：匿名成员中心 gate 宽度 1056 / 中心 712.5 / 顶部 176.8 且无 tabs、匿名短页 footer 760、登录后 tabs 保持、wiki 短页 footer 760、wiki sticky 滚动保持、公开主页 `.profile-top` 61.25 与 `.member-head` 151.25、返回链可点。P3 轮新增 12 项：夹具 bootstrap 与「首次应用导航前无 console 错误」、首页/探索真实评论数、列表查询形状（含 `comments(id)` 与 `comments.status=eq.published`）、隐藏评论不计入公开计数、知识库路线与成员站点计数、公开主页路线/作品/站点计数（原「探索无伪造计数」断言被真实计数断言取代）。

真实浏览器探针（可选，需本机 Edge 与 Node ≥ 21，无 npm）：

```powershell
# 1. 从仓库根启动本地静态服务器（见第 4 节）
# 2. 直接用 harness 跑探针：每轮自动开唯一 profile + 随机空闲调试端口，结束精确清理
node "community\tests\browser_stub_probe.mjs"
node "community\tests\browser_probe.mjs" "community\index.html"
node "community\tests\admin_no_refetch_probe.mjs"
node "community\tests\admin_parallel_cache_probe.mjs"
node "community\tests\status_optimization_probe.mjs"
node "community\tests\status_approved_ignores_private_probe.mjs"
node "community\tests\auth_visibility_probe.mjs"
```

**不要手工固定共享 profile 或固定 9222 端口**（会触发 Edge 单例转发，导致杀错/杀不掉）。需要复用一个已开的浏览器时，只传临时端口：

```powershell
$env:DC_DEBUG_URL = "http://127.0.0.1:<本轮端口>"; node "community\tests\browser_stub_probe.mjs"
```

- `community/tests/edge_harness.mjs` 是唯一的浏览器启停器：`mkdtemp` 唯一 profile、随机空闲端口、只按「命令行含本轮 profile 目录」精确清理，禁止 `/IM` 按名杀、禁止读取历史 `.pid`。
- 异常退出后的兜底：`node "community\tests\edge_harness.mjs" --kill`（只终止命令行含 `%TEMP%\dc-edge-` 的残留进程，不动目录）。
- 需要人肉看画面：`node "community\tests\edge_harness.mjs" --live` 会打印本轮 `debugUrl`/`profile`，Ctrl+C 时清理。

探针截图保存到系统临时目录（`%TEMP%\dc-community-shots`，**不入库**）。`browser_probe.mjs` 在导航前会先清掉该 origin 的 localStorage/sessionStorage（避免上一轮 stub 假会话在真实视角下刷出 401）。当前已配置页面探针通过：1440/360 无横向溢出、配置横幅隐藏、注册/登录按钮可用、匿名 `#/status`/`#/admin` guard 正常、`file://` 闸门正常、console 无社区页面错误。**不代表真实注册/审批业务通过。**

P0/P1 探针：
- `admin_no_refetch_probe.mjs`：stub 管理员列表→详情→批准成功；断言 `admin-read` 只初始列表+详情 2 次，成功后不再发第三次；已处理行移除、计数 0、空态、dialog 关闭、焦点落在空态标题。
- `admin_parallel_cache_probe.mjs`：stub 管理页初始 `getMyProfile`+`admin-read pending_applications` 同刻启动；详情第二次打开 0 新增请求；手动刷新失败保留旧行并显示局部状态；刷新清详情缓存；非 admin 不发管理请求。
- `status_optimization_probe.mjs`：stub 注册申请→pending；断言首次 profile/private 同刻启动（并行）、私密失败时不渲染表单且有重试、恢复后表单回来。
- `status_approved_ignores_private_probe.mjs`：stub approved；private 读取被并行发起但失败结果被忽略，无申请表、无错误页。
- `auth_visibility_probe.mjs`：stub 管理页已加载列表/详情/批准 dialog；触发同用户 `SIGNED_IN`、`TOKEN_REFRESHED`、`INITIAL_SESSION`、`USER_UPDATED`、`focus`、`visibilitychange`；断言 `admin-read` 次数、行、详情、dialog、焦点、路由全部不变；真正 `SIGNED_OUT` 才关闭 dialog 并跳 `#/login`。

真实 C 测试成员已由用户批准（公开 `profiles.status=approved`）；其 pending 阶段 profile/private 首调用时间差 **0.0–0.1 ms**，private 失败时无表单/有重试，恢复后预填回来。D（`联调测试D-v12ai6`）为新的 pending 测试成员，供用户测首次管理列表/详情；测试密码未保留。**普通首次云端加载耗时未实测、未宣称解决。**

Alt+Tab 根因（已修）：supabase-js 2.119.2 在页面重新可见时调用 `_recoverAndRefresh()`，对**未变化的有效会话也会广播 `SIGNED_IN`**；旧 app 对所有非 INITIAL_SESSION/TOKEN_REFRESHED 事件执行 `renderNav()+onRoute()`，把 `#/admin` 清空重渲染成“正在校验管理员状态…”。现在同用户事件只静默更新 session；只有真正登录/换用户/退出才重路由。**未缓存管理员权限**，后端每次仍重新鉴权。

P3 首载优化：
- 管理页在 `isAdminHint()` 通过后**同时启动** `getMyProfile()` 与 `admin-read pending_applications`；profile 未 approved 或后端失败仍 guard，非 admin 不发管理请求。
- 详情按 `user_id` 仅内存缓存，首次仍请求，重复打开 0 新增；审批/拒绝、手动刷新、退出/换用户/离开管理路由清空；详情在途请求复用。
- 手动刷新列表保留旧行，显示局部“刷新中…/刷新失败，已保留当前列表”，不整屏 loading；失败不清空已读内容。
- 状态页首次登录也并行 profile/private；pending/rejected 私密失败仍禁止提交；approved 忽略 private 结果、不显示 private 错误。代价是 approved 也会并行发起本人 private 自读（不渲染、不落地）。

## 5b. 内容切片字段口径与真实联调用例（v5）

**字段口径（重要）**：四类型 `details` 键以**已部署的 0014 RPC 白名单 + 契约 §7.7** 为唯一权威。任务口头提到的 `version/test_status/chip/env/refs` **不是后端接受的键**（加入会被 `VALIDATION_FAILED` 拒绝）。前端按白名单实现并做意图映射：

| 类型 | 必填 | 可选 | 意图映射 |
| --- | --- | --- | --- |
| board | `function_desc` | `main_chip`/`board_size`/`design_notes`/`repo_url`/`tags` | 主控芯片=main_chip |
| driver | `platform`、`features`、`repo_url`(本阶段 UI 必填) | `language`/`build_note`/`tags` | 芯片=platform；环境=build_note；无 ZIP 以仓库链接闭环 |
| route | `difficulty`、`stages` | `weeks`/`prereq`/`resource_urls`/`tags` | 参考链接=resource_urls；stages 可编辑列表 |
| site | `site_name`、`site_url`、`why` | `tags` | url=site_url；推荐理由=why |

若确需 `version/test_status` 等新键，须先由集成 owner 更新契约 + 0014 + validate.ts 并重新部署，前端再跟进；**本轮不擅自添加后端拒绝的键**。

**写路径**：草稿创建/编辑 = PostgREST RLS 允许列（insert 含 `status:'draft'`；update 仅 `title/summary/details` 且 `status=eq.draft`，不带 status）；发布/撤回 = `post-mutation`；已发布编辑 = `post-update-published`（`attachment_ids:[]`）；评论 = `comment-create`；管理 = `admin-moderate`（reason 必填 1–500）；公开资料 = `PATCH profiles` 仅 nickname/bio/direction/homepage_url。撤回与 hide 均取消精选；feature 仅 published。

**公开读**：显式列 + `author:profiles(...)` 嵌入（posts→profiles 单 FK，无需 hint）；**不嵌 attachments**（避免 profiles↔attachments 双向 FK 歧义与 N+1）；jsonb 标签筛选用 `contains('details->tags', JSON.stringify([tag]))` 生成 `cs.["tag"]`（传数组会被 supabase 转成错误的 Postgres 数组字面量 `cs.{tag}`）。

**需集成 owner 真实联调的用例**（本轮仅 stub/静态自测，未连接真实云做内容业务）：

| # | 用例 | 预期 |
| --- | --- | --- |
| C1 | 匿名/未获批登录读 `#/browse`、`#/featured`、`#/p` | 匿名可读 published；pending 登录读公开列表为空（RLS） |
| C2 | 获批成员建草稿→编辑→发布→撤回 | 状态机正确；撤回回 draft 且取消精选；重复/反向迁移 STATE_CONFLICT |
| C3 | 已发布编辑 | post-update-published 生效；他人/隐藏帖 FORBIDDEN/STATE_CONFLICT |
| C4 | 评论 | 获批可发、平铺公开；隐藏/草稿帖不可评；`< >` 与超 2000 拒绝；限流 10/分、100/天 |
| C5 | 管理 hide/restore/feature/unfeature | 四重实时校验；reason 必填；feature 仅 published；幂等；审计写入 |
| C6 | admin-read hidden_content | 白名单字段、no-store；非 admin 403 |
| C7 | 资料编辑 | 昵称唯一冲突 VALIDATION_FAILED；仅公开列可改；不走 account-apply |
| C8 | 会话过期/网络/CORS | 401 自动登出跳登录；网络重试提示；origin 白名单 |
| C9 | 真机 1440/360/reduced-motion/键盘 | 无横向溢出、焦点可见、Esc/焦点归还 |

## 5c. 新版页面与公开成员主页

整体换版（`docs/contracts/prototype-integration.md` P2）：`#/` 06 产品式首页、`#/explore` 07 卡片探索、`#/wiki` 08 目录式知识库、`#/k/<id>` 官方资料详情、`#/p` 详情新版排版、`#/me` 成员中心分栏，顶栏统一为「首页/社区探索/知识库 + 发布内容 + 真实头像菜单」。所有页面只用真实 API 与 `data/links.js`；无演示数据、无演示身份、无原型 SVG、无伪造图片或评论数。公开主页（P1）沿用「开放头部 + 公开作品」，已融入同一套外壳。

- **数据来源**：`Api.getPublicProfile(id)`（显式列 `id,nickname,avatar_attachment_id,bio,direction,homepage_url,status`）+ `Api.listPublished({ authorId, limit: 20 })`。不查 `profile_private`，不调用任何写接口，不新增 SQL/Edge/OSS。
- **显示规则**：昵称、方向、简介、公开作品主页「有则显示、无则整块不渲染」，不用占位文字填充；头像仍是首字母占位（没有上传能力，不伪造图片）；作品只列 `published`（`hidden`/草稿由 RLS 排除，前端不放宽查询），显示类型、精选标记与真实 `published_at`；无作品给诚实空态并说明「已隐藏或草稿内容不会出现在这里」；作品标题进入现有真实详情路由 `#/p/<post_id>`。
- **不可访问**：不存在 / 未获批 / 已停用统一显示「该成员主页不可访问」，不区分个体状态、不显示他人资料；只有本人账号额外多一条「我的状态」入口（该分支只有本人能触发，不泄露给他人）。
- **真实匿名 E2E（2026-11-26，整体换版后）**：`http://127.0.0.1:8123/community/`（headless Edge，未登录）31 项断言全过：首页作品卡数 = API 的 published 板卡+驱动数（2），探索卡片数同源一致、分类 chip 计数 1/1、路线与站点不混入；知识库成员路线 = API route（1）、工具与站点 = 官方 2 + 成员 1、官方资料页真实外链可达；详情渲染且评论数 = API（1）；公开主页、成员中心（匿名登录引导）正常；1440/2550 首页·探索·知识库均无横向溢出；console/exception/4xx 全空。
- **精确移植轮（2026-11-26，commit `d2e8c05`）**：以 `previews/06`、`07`、`08` 的最终 DOM/CSS 为视觉基线逐组件移植——06 全视口首页与四入口、07 最终卡片探索、08 左侧目录 + 右侧目录行、详情/公开主页/成员中心统一组件类；真实 Supabase 数据与 Auth/发布/评论/编辑/撤回/审批保留；列表查询补 `details` 列以渲染真实文字/代码封面。`community` 资源 `?v=8`。收尾实测：静态 106/106、stub 99 项全过（console/exception 0）；匿名冒烟 `#/`、`#/explore`、`#/wiki`、`#/me`（未登录引导）、任一真实 `#/p/<post_id>` 均正常，14 个 Supabase 请求全部 200、无 4xx，console/exception 为空，1440 与 2550 无横向溢出。
- **独立评审三项几何修复（2026-11-26，commit `809719a`；桌面匿名独立视觉复核通过）**：① 匿名 `#/me` 不再渲染无意义 tabs 与 `.me-panel`，gate 直接进入 `.container`——宽 860→**1056**、中心 614.5→**712.5**、顶部 283.44→**176.8**（与原型 1056 / 712.5 / 176.8 一致）；② 应用外壳改回原型流式规则（`.app` 块级、`.main` 不再 `flex:1`），wiki/me/profile 短页 footer 由 824.91→**760**（1440×900，与原型 760 一致），长页 footer 与 wiki sticky 未回退；③ 公开主页返回链保留可点但改为 absolute 定位，不再把 `.member-head` 撑低——`.profile-top` 75.8→**61.25**、`.member-head` 165.8→**151.25**（与原型直接打开主页一致），点击返回链仍到 `#/wiki`。`?v=9`；静态 109/109、stub 110 项全过；匿名真实冒烟 22 个 Supabase 请求全部 200、无 4xx/console/exception，1440/2550/360 无横向溢出。**桌面匿名独立视觉复核已通过**：三项修复均 PASS，首页/探索/知识库无回归，复核用例 console/exception/HTTP≥400/横向溢出均为 0。
- **P3 列表评论数（2026-11-27，`?v=10`）**：首页作品卡、探索卡、知识库成员路线/成员站点目录行、公开主页（路线/板子与驱动/网站推荐）统一显示真实的 `N 条评论`（0 也显示，不伪造）。数据来自公开列表查询嵌入的 `comments(id)` 行数，并显式带 `comments.status=eq.published` 只计公开评论；精确形状与「为什么不用 `comments(count)`」的真实报错见 `docs/contracts/prototype-integration.md` §3.2。列表只接受归一化后的 `comment_count`，绝不渲染嵌入原始对象。详情页评论仍走 `listComments`，不以列表计数替代真实评论列表。
- **未覆盖**：登录后的成员中心各分栏与发布/评论/管理真实写操作（需用户账号）、≤900px 移动端观感、其他浏览器/DPR、生产 HTTPS/Pages、交互细节（hover、焦点归还、Esc、滚动等未逐项复核）、>50 条内容的分页；桌面匿名复核通过不等于用户人工审美验收，精确移植轮也未做逐像素视觉评审。P3 的评论提交/管理仍只有 stub 证据，评论数在登录态下对「自己的隐藏评论」不计入也未经真实登录验收。

## 6. 真实联调状态与剩余步骤

已完成：

1. **公开配置**：`config.js` 已填真实 Project URL + publishable key（仅公开；不回显 key）；`config.example.js` 保留占位。
2. **CSP 收紧**：`connect-src 'self' https://dlveuxllnuydzlpmzcqn.supabase.co`，不再使用 `*.supabase.co`，未加 OSS。
3. **后端就绪**：0013/003、0014/004 已在 dev 真实执行（契约 E-04/E-07）；7 个 Edge 函数已部署且 `verify_jwt=true`；`COMMUNITY_ALLOWED_ORIGINS` 含 Pages origin 与 127/localhost:8123。
4. **本地联调**：`http://127.0.0.1:8123/community/` 已由后台静态服务提供；浏览器探针 1440/360、注册/登录、匿名 guard、console 通过。
5. **真实注册/申请/审批**：Confirm email 已由用户关闭；A/B/C 均完成真实 signUp → account-apply；用户完成 A 批准、B 拒绝、C 批准。A/C 有公开 `profiles.status=approved` 证据；B 仅用户确认 rejected（rejected 不在公开 profiles，未独立证明）。A/B/C 均为明确虚构资料；测试密码未写入仓库/报告。
6. **P0/P1/P3 前端优化**：审批成功后本地移除已处理行、更新计数/空态，不发整表 refetch；冲突失败仍重新拉取。状态页首次登录即并行 profile/private；private 失败不渲染表单并提供重试；approved 忽略 private 结果。管理页初始 profile+list 并行；详情按 user_id 内存缓存；手动刷新保留旧列表并局部提示。
7. **用户人工验收**：P3 后首次加载体验**有所改善**，但用户体感仍约一秒多、**未精确计时**；仍受单次跨境 RTT 影响。注册/管理员审批切片**用户当前接受**；C 已批准，D 保持 pending。
8. **P1 公开成员主页**：`#/u/<user_id>` 接入真实数据并改为 08 开放头部 + 公开作品列表（见 §5c）；静态 87/87、stub 69 项、真实匿名 E2E 18 项全过。
9. **整体换版（P2）**：`community` 资源 `?v=7`；首页/探索/知识库/资料详情/详情/公开主页/成员中心全部接入新版外壳与真实数据，旧 `#/browse`、`#/featured` 规范化重定向；静态 95/95、stub 85 项、真实匿名 E2E 31 项全过；console/exception/4xx 为空。
10. **按确认原型精确移植（P2.1，commit `d2e8c05`）**：以 06–08 最终 DOM/CSS 为基线逐组件移植首页/探索/知识库/详情/公开主页/成员中心，`?v=8`；静态 106/106、stub 99 项、匿名冒烟（`#/`、`#/explore`、`#/wiki`、`#/me` 未登录引导、真实详情）通过，1440/2550 无溢出、无 4xx/console/exception（见 §5c）。
11. **独立评审三项几何修复（commit `809719a`，桌面匿名独立视觉复核通过）**：匿名成员中心 gate 全宽/居中、短页 footer 回原型高度、公开主页头部不再被返回链撑高（见 §5c）；`?v=9`；静态 109/109、stub 110 项全过，匿名真实冒烟无 4xx/console/exception；桌面匿名复核无回归。
12. **P3 列表评论数（2026-11-27，未提交）**：四处列表显示真实评论数，查询形状 `comments(id)` 嵌入 + `comments.status=eq.published`（`?v=10`）；静态 113/113、stub 122 项全过（console/exception 0，exit 0）；匿名真实只读验证：`browser_probe.mjs` exit 0、console/exception 空，另测 7 个 `/rest/v1/posts` 响应全部 200，四处列表出现真实 `1 条评论` / `0 条评论`。真实 dev 实测 `comments(count)` 不可用：顶层聚合 400 `PGRST123`、嵌入聚合 401/`42501`，故未申请权限变更、未改 SQL/Edge。

仍需用户/后续完成：

1. **D 保持 pending，无需处理**：C 已批准；注册/管理员审批切片用户当前接受。本轮不再创建测试账号，不再要求批准 C/D。
2. **性能口径**：只记录“体验有所改善、未精确计时”；不宣称低于 1 秒、不宣称精确提速比例，也不把 stub 耗时当作真实提速。
3. **管理员入口视觉复查**：pending 账号的 `#/admin` 视觉 guard 尚未单独截图；直接函数 403 已证。
4. **可选状态用例**：reject 需要原因；成员可修改后重交回 pending；管理员已获批成员不能 reject（应走 disable，当前 UI 只暴露批准/拒绝，disable/enable 端点由后端支持但 UI 未提供）。
5. **Pages 部署**：本任务未部署 Pages、未提交；社区页面上线需另行按项目 Git 规则处理。
6. **P1 未覆盖项**：`pending`/`rejected`/`disabled` 的本人视角需要真实账号登录才能验；≤900px 移动端未设计。
7. **整体换版未覆盖项**：登录态下的成员中心三分栏、发布/编辑/撤回、评论提交、管理台 hide/feature/restore 尚未做真实登录验收（stub 覆盖）；`#/explore` 与 `#/wiki` 只加载最近 50 条，分页未做；知识库「官方学习路线」类目（`data/links.js` 的 `learning`）未在社区重复呈现，暂留根站。
8. **P3 评论数未覆盖项**：登录态下评论提交/删除与管理 hide/restore 仍是 stub 证据；「自己的隐藏评论不计入公开计数」由 `comments.status=eq.published` 保证但未经真实登录验收；评论极多时列表响应体随可见评论行（仅 id）线性变大，当前无服务端聚合可替代（项目未开启 `db-aggregates`）；≤900px 移动端与人工视觉验收均未做。

测试用例草案：

| # | 操作 | 预期 | 证据 |
| --- | --- | --- | --- |
| T1 | 虚构成员注册+提交申请 | 返回 pending；状态页显示待审批 | A/B/C 真实通过 |
| T2 | 管理员登录 `#/admin` | 只显示待审批列表；匿名/非管理员只看到 guard | 匿名 guard 已过；pending 直接调用 403；A/B/C 已完成 |
| T3 | 打开申请详情 | 白名单含真名/学号/备注/联系方式；不含邮箱 | A/B/C 用户已操作 |
| T4 | 批准 A / C | 成员 approved；列表更新；审计成功 | A/C 已批准（public profile approved） |
| T5 | 拒绝 B（需要原因） | 成员 rejected，可修改重交 | B 已通过（用户操作） |
| T6 | 审批成功后列表不 refetch | 本地移除行、计数/空态更新、无额外 admin-read | P0 浏览器探针通过 |
| T7 | private 失败安全 | 不渲染表单、给重试；不覆盖旧备注/联系方式 | C 真实 + stub 探针通过 |
| T8 | 管理首载/详情/刷新 | profile+list 并行；详情二次 0 请求；刷新失败保留旧行 | P3 stub 通过；用户反馈改善但未精确计时 |
| T9 | 匿名看列表评论数 | 四处列表显示真实 `N 条评论`；隐藏评论不计入；请求 200 | 匿名只读验证：7 个 `/rest/v1/posts` 全 200，页面出现真实 `1 条评论` / `0 条评论`；隐藏评论口径仅 stub 覆盖 |

不得用真实姓名/学号；不得在 Confirm email 开启时创建无法登录的测试账号。

## 7. 安全与可访问性实现要点

- 所有用户/管理员文本经 `textContent` / 安全 DOM 组装，**无 `innerHTML` 拼接**（静态检查会扫描）。
- meta CSP：`default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self' https://dlveuxllnuydzlpmzcqn.supabase.co; form-action 'self'; base-uri 'none'; object-src 'none'`。**不含 `frame-ancestors`**（meta 无效，不承诺点击劫持防护，契约 L15）。无 inline script/style，无 OSS 源。
- 输入框 16px（防 iOS 缩放）、`autocomplete`、可见焦点（`:focus-visible` 红色描边）、原生 `<dialog>` 的 Esc 关闭与焦点归还、`prefers-reduced-motion` 降级、360/1440 无横向溢出。
- 私密字段（真名/学号/备注/联系方式）只经 `account-apply` 提交；本人资料读取用显式列（`profiles`: `id,status,nickname,created_at`；`profile_private`: `user_id,real_name,student_id,apply_note,contact`），**无 `select=*`**。管理端不展示邮箱。
- 公开成员主页（`#/u/<user_id>`）只走 `getPublicProfile` + `listPublished({authorId})`：不请求 `profile_private`、不读管理员数据、无演示身份切换；昵称/方向/简介/主页链接缺省时整块不渲染，不可访问时统一措辞，不区分「不存在 / 未获批 / 已停用」。
- 知识库官方资料：只读 `window.NAV_DATA`（根站 `data/links.js`）并原样输出真实链接，不复制快照、不回写；成员路线/站点才走 `posts` 与 `#/p`。
- 探索/知识库没有任何演示图片或占位假数据：卡片封面由真实 `details` 字段（`main_chip`/`platform`/`language`/`board_size`/`features`/`tags`）生成，无图即无图。
- 统一错误处理：16 个错误码友好文案 + `request_id` 透出；会话过期（401）自动登出并跳登录；网络异常给重试提示；不暴露内部栈。

## 8. 已知限制

- 第一版无 SMTP：无邮件验证、无自助找回密码；UI 写明联系管理员人工重置。
- Confirm email 已由用户关闭；A/B/C 真实 signUp 均返回会话并完成 account-apply。若未来重新开启，`signUp` 可能不返回会话，前端会提示先登录，不伪造申请成功。
- A、C 已由用户批准（公开 `profiles.status=approved`），B 已由用户拒绝（仅用户确认）；D 保持 pending，无需处理。注册/管理员审批切片用户当前接受；v3 Alt+Tab 状态保持已人工验收，v4 保留该修复。
- P3 状态页首次登录即并行 profile/private；pending/rejected 私密失败仍禁止提交；approved 会并行发起本人 private 自读但忽略其结果、不显示错误、不写入任何持久存储。
- P0/P1/P3 的 stub 只证明调用次数/启动时刻/状态保持；用户实测首次加载“有所改善”，但约一秒多且未精确计时，仍受单次跨境 RTT 影响；README 不宣称低于 1 秒或精确提速比例。
- 点击劫持防护缺失（meta CSP 无法设 `frame-ancestors`，Pages 无响应头），为契约记录的残余风险。
- 列表评论数用嵌入 `comments(id)` 行数得出：项目未开启 PostgREST `db-aggregates`（顶层聚合 400 `PGRST123`），且 `anon` 对 `comments` 只有列级授权（嵌入 `count()` 401/`42501`），因此不做服务端聚合；评论极多时响应体会随可见评论行（仅 id）线性变大，当前未做上限。
- 视觉与交互手感由用户人工验收；本 README 不声称审美通过。
- 精确移植轮（`d2e8c05`）只验证了组件基线断言与匿名主路径冒烟；独立评审确认主页/探索/wiki 内容区 PASS，但发现三项几何问题（匿名成员中心 gate、短页 footer、公开主页头部），已由 `809719a` 修复并**桌面匿名独立视觉复核通过**。登录态、移动端与交互细节仍未覆盖；列表数据高度不同导致的页面高度差不在比对口径内。
- 新版页面在 1440 为两列卡片（探索），≥1600 三列、≥2200 四列；≤900px 未设计，仅保证 360 宽不横向溢出。
- `#/explore`、`#/wiki` 单次最多加载 50 条 published；超过后只显示「最近 50 篇」，分页待后续。
