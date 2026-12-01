# 电创导航 · 原型接入真实社区契约与计划

| 项目 | 内容 |
| --- | --- |
| 文档路径 | `docs/contracts/prototype-integration.md` |
| 版本 | v1.0.6（2026-11-27；P1/P2/P2.1/P2.2/P4/P5 已接入；P3 列表评论数已接入并以匿名真实只读验证） |
| 文档 owner | 唯一社区集成子代理；后续变更同样只由该角色修改，并在第 9 节登记 |
| 适用范围 | 把 `previews/06`、`07`、`08` 的**信息架构与视觉语言**接入已有真实实现的 `community/` 与 `supabase/` |
| 不适用范围 | `community/` 之外的正式首页三件套 + `data/links.js`；`previews/**`；`tools/**`；`assets/**`；任何云资源创建/部署 |
| 上位契约 | [`docs/contracts/member-community.md`](member-community.md)（v1.2.0）。本文只解决「原型 → 真实实现」的映射与排期，**不重新定义**表结构、枚举、RLS、端点与错误码 |
| 编码约定 | UTF-8 无 BOM；LF；中文全角标点；路径含全角括号时命令一律加引号 |

> **状态声明**：本文是计划与契约，不是完成声明。v1.0.0 只建立 Git 基线并写本文档；v1.0.1 起 **P1（公开成员主页）已接入**（§8.4）；v1.0.2 起 **P2/P4/P5 与整体换版已接入**（首页/探索/知识库/资料详情/详情/公开主页/成员中心统一外壳，§8.5）；v1.0.3 起 **P2.1 按 06–08 最终 DOM/CSS 精确移植已接入**（§8.6，`?v=8`）；v1.0.4 起 **P2.2 修复独立评审发现的三项几何问题**（§8.7，`?v=9`）；v1.0.5 起 **P2.2 已通过桌面匿名独立视觉复核**（三项修复 PASS、首页/探索/知识库无回归）；v1.0.6 起 **P3 列表评论数已接入**（首页/探索/知识库/公开主页四处，`?v=10`，精确查询形状见 §3.2，匿名真实只读验证见 §8.8）。仍未做的是 P3 的登录态评论提交/管理真实写操作、≤900px 移动端观感，以及后续 OSS：**未改 SQL、未改 Edge 函数、未改权限、未做任何云端写操作、未 push**。文中「已实现」均指仓库内确实存在的代码；「未实现」均指仓库内确实不存在的代码；stub、匿名真实只读、登录态、用户人工视觉四类证据在 §8.8 分别标注，不互相替代。

---

## 目录

1. [现状事实：真实实现到哪一步](#1-现状事实真实实现到哪一步)
2. [页面与路由映射](#2-页面与路由映射)
3. [数据差异表](#3-数据差异表)
4. [浏览与推荐逻辑的落地口径](#4-浏览与推荐逻辑的落地口径)
5. [分阶段实施计划](#5-分阶段实施计划)
6. [视觉可变范围与契约变更触发条件](#6-视觉可变范围与契约变更触发条件)
7. [未决定事项与需要用户确认的内容](#7-未决定事项与需要用户确认的内容)
8. [本轮自测记录与已知风险](#8-本轮自测记录与已知风险)
9. [变更记录](#9-变更记录)

---

## 1. 现状事实：真实实现到哪一步

### 1.1 已在仓库中的真实实现（可作为接入目标）

| 层 | 事实 | 依据 |
| --- | --- | --- |
| 社区 SPA | `community/index.html` + `community/assets/community.css` + `community/assets/api.js` + `community/assets/app.js`，hash 路由，资源版本 `?v=6` | 文件存在 |
| 公开配置 | `community/config.js` 仅含 Supabase Project URL 与 `sb_publishable_…` 公开 key（46 字符），无其他秘密 | 本次扫描 |
| 第三方依赖 | `community/vendor/supabase-js-2.119.2.min.js` + MIT 许可 + `SHA256SUMS.txt`；不走 CDN、无 npm | vendor 文件 |
| 数据库 | `supabase/migrations/0001–0014`：7 表 + RLS + 列权限 + 配额函数 + 0013 账号事务 RPC + 0014 内容工作流 RPC | 迁移文件 |
| 内容工作流 | `0014` 提供 `post_mutation()`（publish/withdraw）、`post_update_published()`、`comment_create()`、`admin_moderate()`（hide/restore/feature/unfeature；post/comment） | `0014_content_workflows.sql` |
| Edge 函数 | **7 个**：`account-apply`、`admin-review`、`admin-read`、`post-mutation`、`post-update-published`、`comment-create`、`admin-moderate` | `supabase/functions/*/index.ts` |
| 审批链 | 注册 → `account-apply`（`pending`）→ 管理员 `admin-review`（approve/reject/disable/enable）；管理员身份只来自 `app_metadata.role` | 0001/0013/0010 |
| 公开读 | PostgREST 显式列查询：`posts`（`status=eq.published`）、`comments`、`profiles`，均受 RLS 过滤 | `api.js` + 0010 |
| 内容类型 | 仅 4 类：`board` / `driver` / `route` / `site`；`posts.details` 键受 `0014` 白名单校验 | 0004 + 0014 |
| 内容状态 | 仅 `draft` / `published` / `hidden`；**没有**任何公开前审核状态 | 0004 |

已由用户完成、本文只引用的既有证据：001/002/003/004 手工安装包在唯一 dev 项目执行成功（契约 E-01/E-03/E-04/E-07）；7 个 Edge 已部署且 `verify_jwt=true`；测试账号 A/C 获批（公开 `profiles.status=approved`）、B 被拒、D 保持 `pending`（E-05/E-06）。**真实发布、评论、编辑、管理业务从未被调用过**（E-07 原文），因此按现有证据推断当前 dev 中没有「已发布内容」——该推断未做真实计数，接入前应在真实浏览器里确认一次；它直接影响验收口径，见 §5。

### 1.2 明确尚未实现（不得在计划里假设存在）

| 缺项 | 影响 |
| --- | --- |
| 附件与 OSS 全链路（`upload-init`/`upload-complete`/`upload-cancel`/`attachment-download-url`/`cleanup-uploads`/`account-delete`） | **已接入（E-17）**：发布页附件（JPG/PNG/WebP/PDF/ZIP，≤50MB）、详情页附件签名下载、头像上传替换；封面图仍未接（`cover_attachment_id` 仍只有契约字段） |
| `post-delete` | 删除草稿只能用 PostgREST 之外的路径——当前前端**没有**提供删除入口 |
| `0015_cleanup_cron.sql` | 无限流计数清理（不影响本轮接入） |
| `supabase/config.toml` | 仓库无法自证 `verify_jwt` 配置，部署状态只以控制台/Dashboard 为准 |
| 评论数聚合 | 列表查询不返回评论数（详见 §3） |
| 跨类型搜索、服务端排序/推荐 | 现有查询只有 `order=published_at.desc` + `range` 分页 |

### 1.3 三个原型的定位（本轮不改动）

| 原型 | 内容 | 与真实实现的关系 |
| --- | --- | --- |
| `previews/06-product-landing` | 产品官网式首页、四类内容入口、≤3 张成员作品卡 | 视觉与信息架构参考；数据全部为演示 |
| `previews/07-community-explore` | 社区探索（推荐/最新、分类、搜索、换一批）、独立详情与评论、成员中心（内容/账号/管理台） | 与 `community/` 重叠最多，是主要接入来源 |
| `previews/08-knowledge-profiles` | 知识库左侧目录 + 资料详情、成员公开主页、学习路线详情 | 成员主页与路线可接真实数据；官方资料来自 `data/links.js` 快照 |

原型数据文件（`links-data.js`、`member-data.js`、`comments-data.js`、`routes-data.js`、`demo-media/*.svg`）是**演示快照**：`links-data.js` 是 `data/links.js` 的只读副本，其余为虚构演示数据。接入真实社区时**不得**把这些文件复制进 `community/` 当作生产数据。

### 1.4 本轮硬边界

- 根正式首页（`index.html` / `assets/style.css` / `assets/app.js`）与 `data/links.js` **本轮及社区阶段均不改**；首页入口是契约阶段 7 的单独任务。
- `previews/**` 不改（06/07/08 已按用户确认暂时定稿）。
- 社区与正式首页隔离：社区不得 import/改写根 `assets/style.css`、`assets/app.js`；品牌资产可用相对路径只读引用。
- 社区需 HTTPS；正式首页继续支持 `file://`。两者不可混谈。
- 任何阶段都不得声称「已上线/已验证」，除非有真实执行记录。

---

## 2. 页面与路由映射

### 2.1 目标归属总表

| 原型视图 | 应落在 | 目标路由 | 当前状态 | 数据来源 |
| --- | --- | --- | --- | --- |
| 06 产品首页（整屏首屏 + 四类入口 + 成员作品） | **根正式首页**，不进 `community/` | `index.html`（暂定） | 未开始；契约阶段 7 单独任务 | 导航类目来自 `data/links.js`；成员作品来自 community 公开列表 |
| 06 → 07「进入社区」 | `community/` | `community/#/` | 已存在 | PostgREST `posts` |
| 06 产品首页（hero + 入口 + 成员作品） | `community/` | `community/#/` | **已接入**（`renderHome`，真实 listPublished） | `posts`（published，板卡/驱动） |
| 07 社区探索列表（推荐/最新、分类、搜索、换一批） | `community/` | `community/#/explore` | **已接入**（`renderExplore`，07 卡片流） | `posts`（published，board/driver） |
| 07 独立详情 `#/i/<id>` | `community/` | `community/#/p/<post_id>` | 已存在；**排版已换版**（类型详情 + 真实评论） | `posts` + `comments` |
| 07 我的主页 / 成员中心（2026-11-29 合并） | `community/` | `#/me`（资料+内容与草稿+账号 tab）、`#/status`（账号与权限完整页）、`#/admin`（管理台，仅管理员，独立入口）、`#/me/profile` | **已合并**：本人视角统一 `#/me`；`#/u/<自己id>` 重定向 `#/me`；管理台从头像菜单（仅管理员）进入，不再作为 meTabs | `posts`（本人）+ `profile_private`（本人）+ `admin-read` |
| 07 发布内容（顶栏按钮） | `community/` | `#/me/new/<type>`、`#/me/edit/<id>` | 已存在（真实表单；**2026-11-28 最小版起顶栏先弹类型选择**，两组四类，成员中心同步收敛为单个「发布内容」按钮） | PostgREST 直写草稿 + 0014 RPC |
| 08 成员公开主页 `#/u/<member>` | `community/` | `community/#/u/<user_id>` | **已接入**（P1，融入新版外壳） | `profiles` + `posts`(author) |
| 08 学习路线详情 | `community/` | `#/p/<post_id>`（`type=route`） | 已可用（详情页通用排版） | `posts.details`（`route`） |
| 08 知识库左侧目录 + 资料详情 `#/wiki`、`#/k/<id>` | `community/` | `community/#/wiki`、`#/k/<id>` | **已接入**（官方只读 `NAV_DATA`；成员路线/站点走 `#/p`） | 官方：根 `data/links.js`；成员：`posts` |
| 旧浏览入口 `#/browse/<type>`、`#/featured` | `community/` | 规范化重定向到 `#/explore` | 已接入（`replaceState` 规范化，不保留第二套 UI） | —— |

### 2.2 关键边界

1. **官方资料不搬家**：器件与手册、工具与站点、课业传承的数据权威仍是 `data/links.js`。社区精选（`posts.is_featured`）与成员分享**不得**回写 `data/links.js`；官方资料也**不得**被复制成社区帖子。
2. **官方数据只读引用（已批准）**：知识库通过 `community/index.html` 的 `<script src="../data/links.js?v=N">` 只读加载 `window.NAV_DATA`，不复制快照、不回写；这是 §7.1 决策落地方式（用户要求知识库进社区）。
3. **不把原型深层链接当生产链接**：原型的 `#/i/<demo-id>`、`#/u/a`、`#/k/jiben-gaoshu-y1` 是演示键；生产 id 是 UUID / `links.js` 的条目 id，二者不可互相替换使用。
4. **发布入口**：原型顶栏「发布内容」是说明性对话框；真实实现是 `#/me/new/<type>` 表单页。接入时保留顶栏入口位置，但必须指向真实创作页；未获批/未登录时给明确状态说明，不伪造成功。
5. **成员中心**：原型是单页三 tab；真实实现是并列路由（`#/me`、`#/status`、`#/admin`）。接入时可用前端 tab 壳包装这四条路由，但**不得**把管理员入口做成前端可切换的「演示身份」——管理员身份只能来自服务端 `app_metadata`。

---

## 3. 数据差异表

分类口径：

- 🟢 **纯前端可实现**：现有数据足够，只改 `community/` 前端。
- 🟡 **已有 RPC/查询可接**：现有后端能支持，只需新增/调整前端查询（若改变查询形状，须在契约 §12.3 登记）。
- 🔴 **需契约/迁移/OSS 后补**：要改契约、`0014` 白名单、迁移或等 OSS 落地，**本阶段不现场发明字段**。

| # | 差异项 | 原型（06/07/08） | 真实实现 | 分类 | 处理方式 |
| --- | --- | --- | --- | --- | --- |
| 1 | 内容类型枚举 | 07/08 有「开发记录 `devlog`」「讨论 `discussion`」 | 仅 `board`/`driver`/`route`/`site`；`details` 键受 0014 白名单校验 | 🔴 | 不得新增枚举。建议砍掉或并入 `board`/`driver` 的展示分组；若确需新类型，先改契约 + `0004` CHECK + `0014` + `validate.ts` 并重新部署 |
| 2 | 卡片图片封面 | `cover:{kind:"image",src:"demo-media/*.svg"}` | 无图片链路；`cover_attachment_id` 只有契约字段 | 🔴 | 等 OSS/附件阶段；当前头像与封面一律用占位 |
| 3 | 卡片代码封面 | `cover:{kind:"code",lang,lines[]}` | 无对应字段 | 🟢 | 由 `type=driver` + `details.language` 推导，用等宽文本块渲染，不编造代码内容 |
| 4 | 卡片文字封面 | `cover:{kind:"text",kicker,label,note}` | 无对应字段 | 🟢 | 由 `type` + `title` + `details.tags` 生成；不写死文案 |
| 5 | 推荐 seed / 换一批 | 前端 FNV 哈希 seed，存 `sessionStorage`；「推荐/最新」切换 | 只有 `order=published_at.desc` | 🟢（有数据量上限） | 前端对已加载集合排序；数据量增大后需服务端支持（§7.5） |
| 6 | 评论数 | 列表卡片显示「N 条评论」（来自演示 threads） | 列表不返回评论数；详情页单独统计 | 🟡 | **已落地（P3，2026-11-27）**：改用 `comments(id)` 嵌入 + `comments.status=eq.published`，前端按嵌入行数计数；`comments(count)` 实测不可用（顶层 400 PGRST123、嵌入 401/42501，见 §3.2）。精确形状登记在 §3.2；**不建**聚合表/触发器，不改 SQL/Edge/权限 |
| 7 | 精选标记 | 推荐流里精选与普通交替穿插 | `posts.is_featured` 存在；仅 `published` 可精选 | 🟢 | 前端排序实现；`featured` 是事后标记，不是审核 |
| 8 | 类型在 07 的分布 | 07 只展示 `board`/`driver`/`devlog`/`discussion`；`route`/`site` 归 08 | 4 类都在同一张表 | 🟡 | 前端决定入口归属：`route` 归知识库视图，`site` 归网站推荐分组，`#/explore` 只列 `board`/`driver`（或全部并列，需用户确认） |
| 9 | 草稿/已发布过滤 | 成员中心内分「内容/草稿」 | 公开查询 `status=eq.published`；本人查询含 `draft` | 🟡 | 公开面只用 `published`；本人面按 `author_id=eq.self` 读显式列，草稿仅在成员中心出现 |
| 10 | 公开主页 tabs | 路线 / 作品 / 网站推荐 / 关于 | `#/u/<id>` 单页：昵称/简介/方向/主页/作品 | 🟢 | 前端在同一页面内分组渲染（`getPublicProfile` + `listPublished({authorId, type})`） |
| 11 | 学习路线富字段 | `audience`/`positioning`/`authorNote`/`stages[{title,goal,materials[],done}]`/`related`/`direction` | 只接受 `difficulty`/`stages: string[]`/`weeks`/`prereq`/`resource_urls`/`tags` | 🔴 | 第一阶段只渲染白名单字段；富字段需契约 + `0014` + `validate.ts` 扩键并重新部署 |
| 12 | 路线基础字段 | 同上基础部分 | 已支持 | 🟡 | 直接使用；`stages` 是文本列表，不是嵌套结构 |
| 13 | 知识库官方资料（器件/手册、工具、课业） | `links-data.js` 快照 + 资料包下载行 | 仍是 `data/links.js`，根正式页负责 | —— | 不迁移、不复制。社区只做成员内容聚合（§7.1） |
| 14 | 成员「网站推荐」 | 原型个人主页展示作者分享的好站 | `posts.type='site'`（`site_name`/`site_url`/`why`） | 🟡 | 用 `listPublished({authorId, type:"site"})`；`why` 作推荐理由 |
| 15 | 演示身份 | `localStorage` 键 `dc-nav-demo-identity-v1`（匿名/成员/管理员） | 真实 Supabase Auth 会话 | 🔴 | 生产页面**不得**出现演示身份切换；身份只能来自会话，管理员只看 `app_metadata.role` |
| 16 | 评论挂在官方资料上 | 演示数据里给 `jiben-gaoshu-y1` 挂了评论线程 | `comments.post_id` 只能指向 `posts` | 🔴 | 官方资料不支持评论；接入后明确不提供该入口，不伪造 |
| 17 | 演示封面资源 | `demo-media/*.svg`（本地演示图） | 无 | —— | 不得进入 `community/`；真实封面等 OSS（第 2 项） |
| 18 | 日期/大小/来源 | 原型显示「演示」占位，不编造 | `published_at` 真实；大小/来源属于 `links.js` 官方资料 | 🟢 | 列表与详情只显示真实 `published_at`；无值时不显示 |
| 19 | 搜索与高亮 | 07 单页多词 AND + 标题加权 + 高亮；08 跨四类全局搜索 | 按类型 `ilike(title)` + `details->tags` 包含；无跨类型搜索 | 🟢/🟡 | 本地过滤 + 高亮可纯前端做（对已加载集合）；跨类型搜索需多次分类型查询，属 🟡 |
| 20 | 头像 | 原型用首字母圆形占位 | `avatar_attachment_id` + 上传/签名下载链路 | 🟢 | **已落地（E-17）**：我的资料上传替换头像；公开主页/帖子作者/导航显示真头像（失败静默回退首字母）；列表不显示头像以避开匿名下载限流 |

### 3.1 不得现场发明的东西

以下字段在原型/任务口头描述里出现过，但**后端明确不接受**，加入会被 `VALIDATION_FAILED`：`version`、`test_status`、`chip`、`env`、`refs`（见 `community/README.md` §5b）。要新增必须先改契约 + `0014` + `validate.ts` 并重新部署。

### 3.2 P3 查询形状登记：列表评论数（2026-11-27 实测定稿）

| 项 | 内容 |
| --- | --- |
| 代码位置 | `community/assets/api.js`：`POST_LIST_COLS` 与 `listPublished()`；`community/assets/app.js`：`commentCountChip()` 与 6 个渲染点 |
| 精确请求 | `GET /rest/v1/posts?select=id,type,title,summary,details,published_at,is_featured,author_id,author:profiles(id,nickname,avatar_attachment_id),comments(id)&status=eq.published&comments.status=eq.published&order=published_at.desc&offset=0&limit=20` |
| 响应形状 | 每个 post 带 `comments: [{id}]`（只含 id 列，形状经真实 dev 实测确认） |
| 归一化 | `withCommentCount()` 取 `comments` 数组长度写入 `comment_count` 并 `delete row.comments`；缺失/非数组一律按 0；`app.js` 的 `commentCountChip()` 只读 `comment_count`，输出 `N 条评论`（0 也显示），不渲染任何嵌入原始对象 |
| 计数语义 | 只统计公开评论：RLS（`comments_select_published`）之外，请求里再显式带 `comments.status=eq.published`，避免「已登录作者可见自己的隐藏评论」被计入；匿名口径由真实 dev 实测确认（见 §8.8） |
| 为什么不用 `comments(count)` | 真实 dev 实测两次失败：① 顶层聚合（`comments(id.count())`）→ **400 PGRST123 `Use of aggregate functions is not allowed`**（项目未开启 `db-aggregates`）；② 嵌入聚合（`comments(count)`）→ **401 / 42501 `permission denied for table comments`**（`anon` 只有列级 SELECT 授权）。因此不申请授权变更、不加 SQL/Edge、不建聚合表，改为嵌入行计数 |
| 已知边界 | 列表会带回每条 post 的可见评论 id 行：评论极多时响应体线性变大（仅 id，无正文），且当前没有服务端聚合可替代；不做评论数分页。真实登录态下「自己的隐藏评论不计入」由嵌入筛选保证，但**未经真实登录验收** |
| 上位契约同步 | 本文写作时 `member-community.md` §12.3「公开列表」行仍写旧 select 且未含 `comments(id)`；**已由后续契约版本同步**——现见 [member-community-spec.md](member-community-spec.md) §12.3（嵌入 `comments(id)` + `comments.status=eq.published`；v1.2.1，见 [member-community-changelog.md](member-community-changelog.md) §20 的 v1.2.1 行） |

---

## 4. 浏览与推荐逻辑的落地口径

原型已有的交互语义在真实数据下必须原样保留，具体规则：

1. **只有用户点击「换一批」才变**：seed 存在会话级存储（原型键 `dc-nav-discover-seed-v1`），每次点击 `seed + 1` 后重排；刷新页面或从详情返回**不得**自动重排，也不得用 `Math.random()` 每次渲染随机。
2. **从详情返回保留顺序、筛选与滚动**：列表 hash 就是状态（`cat`/`view`/`q`），列表顺序由 `(seed, id)` 决定而非服务器返回顺序，因此返回时重新计算即可复现；滚动位置按来源 hash 记录并恢复（原型用 `history.scrollRestoration="manual"` + 快照表，接入时保留该做法）。若改为服务端分页，必须同时固化「同一 seed 的分页顺序」，否则返回会跳动。
3. **真实数据下 `hidden`/`disabled` 内容一律不可出现**：由 RLS 保证——`posts_select_published` 要求 `status='published'` 且作者 `status='approved'` 且 `can_read_public_content()`；`hidden` 帖只对作者本人可见（`posts_select_own`）。前端**不得**为了「展示完整」放宽或绕过查询，也不得缓存他人隐藏内容。
4. **推荐不等于审核**：`is_featured` 只是事后推荐标记；列表可以「精选优先」，但不得引入 `pending`/审核中状态，也不得表现为「发布前需通过推荐」。
5. **空态是真实结果**：没有已发布内容时，`#/explore` 必须显示空态引导，不得用演示数据填充、不得显示「演示」以外的伪造内容。
6. **未获批账号**：`pending`/`rejected` 登录态读公开列表应为空（RLS 语义），页面对此要给明确说明，不得把它渲染成「加载失败」。

---

## 5. 分阶段实施计划

通用规则（每阶段都适用）：

- 每阶段只动「允许改动」列出的路径；`supabase/**`、`previews/**`、`data/links.js`、根三件套、`assets/**`、`tools/**` 默认禁止。
- 每阶段一个中文小 commit，提交前跑该阶段验收命令；失败不提交。
- 改 `community/assets/*` 或 `community/index.html` 时，`?v` 必须**六处同步**升到同一新值（css、vendor、config、`../data/links.js`、api、app；当前 `?v=9`），并同步改 `community/tests/static_checks.py` 中硬编码的 B13/K12 版本断言（根正式 `?v=27` 不动）。
- 回退点统一是「`git revert` 该阶段单个 commit」；不额外保留目录/zip 备份。
- 原型截图与 `previews/*/verify.py` 断言**不迁移**到 `community/`，它们是原型自测口径。

### P1（已完成）· 公开成员主页接入真实数据

| 项 | 内容 |
| --- | --- |
| 状态 | **已接入真实数据**（2026-11-26，commit `81f7ac0`）；`community` 资源 `?v=6` |
| 目标 | 把 `community/#/u/<user_id>` 从「纯文本行」升级为 07/08 的公开主页结构：头部（首字母头像占位 + 昵称 + 方向）、简介、公开作品主页链接、公开作品列表；**不含 tabs** |
| 为什么选它 | ① 数据与权限 100% 落在**现有**查询内（`getPublicProfile` + `listPublished({authorId})`），不需要迁移、RPC、OSS 或新 Edge；② 匿名即可端到端验证（无需测试密码）；③ 它是 06/07/08 三处共同的落点链接目标，先修它能让后续页面都有正确归属；④ 体量小，能一次性检验「前端改动 → 静态检查 → 真实浏览器」整条工作流 |
| 实际范围 | 开放头部（首字母头像占位 + 昵称 + 已获批 + 方向 + 简介 + 公开作品主页）+ 公开作品列表（类型 / 精选 / 真实发布时间 / 摘要，标题进现有 `#/p/<post_id>`）；字段缺省整块不渲染；无作品给诚实空态；不可访问统一措辞（不区分不存在 / 未获批 / 已停用）。**未做** tabs、头像上传、评论、详情视觉 |
| 允许改动 | `community/assets/app.js`（仅 `renderUser` 及新增的渲染辅助函数）；`community/assets/community.css`（新增 class，不改已有 `:root` 变量语义）；`community/index.html`（仅 `?v` 与必要的静态说明）；`community/tests/static_checks.py`（版本断言同步 + 新增「公开主页无私密字段」断言）；`community/tests/browser_stub_probe.mjs`（新增主页用例）；`community/README.md`（§2 路由与 §5 自测数字同步） |
| 禁止改动 | `supabase/**`、`previews/**`、`data/links.js`、`index.html`、`assets/**`、`tools/**`、`docs/contracts/member-community.md` |
| 依赖 | 无后端依赖。验收用匿名可公开访问的 approved 账号 `user_id`（不需要密码、不需要真实姓名或学号） |
| 验收命令 | `python "community\tests\static_checks.py"`（**87/87 通过**）；`node "community\tests\browser_stub_probe.mjs"`（**69 项全过**，需先起 `python -m http.server 8123 --bind 127.0.0.1` 与 Edge CDP 9222，见 `community/README.md` §5）；真实浏览器匿名打开 `http://127.0.0.1:8123/community/#/u/<user_id>` |
| 人工核对 | 1440 与 2550 无横向溢出（另测 360）；昵称/方向/简介/主页链接/作品列表来自真实数据；**不出现**真名、学号、邮箱、申请备注、联系方式；不存在的 id 走统一不可用；`prefers-reduced-motion` 下动效降级、焦点可见 |
| 验收结果 | 静态 87/87；stub 69 项（含 21 项公开主页）；匿名 E2E 18 项 + 作品→详情点击链 5 项，均 console/exception 为空、无 4xx；详见 §8.4 |
| 未验证 | `pending`/`rejected`/`disabled` 的本人视角（需真实账号登录）；≤900px 未设计；HTTPS/Pages 未部署；作品数超 20 的分页未做（列表上限 20，超限显示「最近 20 篇」） |
| 回退 | `git revert 81f7ac0` |
| commit | 「接入公开成员主页真实数据」 |

> 备选第一块（未采用）：直接把 `#/explore` 列表接真实数据。理由是它更接近 07 主体，但当时按 E-07 推断 dev 中没有已发布内容（E-07 只证明未调用真实发布业务），端到端验收可能退化成「只能验空态」，因此放到 P2。**P1 实测修正了该推断**：匿名可见的 approved 账号中已有真实已发布内容（详见 §8.4），P2 可直接用真实数据验收。

### P2（已完成）· 社区探索列表与卡片 + 整体换版外壳

| 项 | 内容 |
| --- | --- |
| 状态 | **已接入**（2026-11-26，commit `96f599d`）；`community` 资源 `?v=7` |
| 目标 | 新增 `community/#/explore`：分类筛选、搜索、推荐/最新、换一批、卡片封面（代码/文字）、精选交错；列表顺序与滚动在详情往返后保持 |
| 实际范围 | 整体换版外壳（首页/探索/知识库/详情/公开主页/成员中心统一顶栏）；`#/explore` 只列真实 published 的 `board`/`driver`（路线/站点归知识库，不重复、不造空分类）；卡片为 16:9 文字/代码封面（真实 `details` 字段，无图片、无原型 SVG、无伪造评论数）；推荐 seed 只在点击「换一批」时 +1 且仅存内存；详情返回保留筛选、顺序与滚动；旧 `#/browse`、`#/featured` 规范化重定向 |
| 数据边界 | 只调 `Api.listPublished`（服务端 `status=eq.published` + RLS），前端不做任何权限补丁；无演示数据、无演示身份 |
| 验收结果 | 静态 95/95；stub 85 项；匿名 E2E 31 项（首页/探索/知识库/资料详情/详情/公开主页/成员中心/旧链接），详见 §8.5 |
| 未验证 | 登录态成员中心与写操作（stub 覆盖，真实账号待用户）、≤900px 移动端、>50 条分页 |
| 允许改动 | `community/assets/app.js`（新版外壳与页面渲染）、`community/assets/community.css`、`community/index.html`（`?v` 与 `../data/links.js` 引用）、`community/tests/**`、`community/README.md` |
| 依赖 | dev 已有匿名可见的真实 `published` 内容（实测板卡 1 + 驱动 1 + 路线 1 + 站点 1） |
| 回退 | `git revert 96f599d` |
| commit | 「整体换版：社区外壳、首页、探索与知识库」 |

### P2.1（已完成）· 按确认原型精确移植社区前端

| 项 | 内容 |
| --- | --- |
| 状态 | **已接入**（2026-11-26，commit `d2e8c05`）；`community` 资源 `?v=8` |
| 目标 | 以 `previews/06`、`07`、`08` 的最终 DOM/CSS 为视觉基线逐组件移植，替换 P2 的近似外壳；真实数据、Auth、发布/评论/编辑/撤回/审批保持不变 |
| 实际范围 | 06 全视口首页（hero、四入口、成员作品、页脚）与电路 SVG；07 最终卡片探索；08 左侧目录 + 右侧目录行知识库；详情、公开主页、成员中心统一 07/08 组件类；列表公开读补 `details` 列以渲染真实文字/代码封面（契约 §12.3 登记项 K13）；`index.html` 资源版本升至 `?v=8` 六处同步 |
| 数据边界 | 不新增 SQL/Edge/OSS；无演示数据、无演示身份、无原型 SVG/图片；`data/links.js` 只读；根正式页 `?v=27` 未动 |
| 允许改动 | `community/index.html`、`community/assets/{community.css,app.js,api.js}`、`community/tests/**`、`community/README.md` |
| 验收命令 | `python "community\tests\static_checks.py"`；`node "community\tests\browser_stub_probe.mjs"`；本地 8123 + headless Edge 匿名冒烟 `#/`、`#/explore`、`#/wiki`、`#/me`、任一真实 `#/p/<post_id>` |
| 验收结果 | 静态 106/106；stub 99 项全过（console/exception 0）；匿名冒烟通过：首页 2 张真实作品卡、探索 2 卡且 chip 2/1/1、知识库四类计数 1/1/3/1、详情 1 条真实评论且匿名不出现评论表单、`#/me` 给未登录引导；14 个 Supabase 请求全部 200、无 4xx；1440 与 2550 均无横向溢出；详见 §8.6 |
| 未验证 | 与 06–08 的逐像素/独立视觉评审（交独立评审，不在本轮宣称）；登录态成员中心与写操作（stub 覆盖）；≤900px 移动端设计；>50 条分页 |
| 回退 | `git revert d2e8c05` |
| commit | 「按确认原型精确移植社区前端」 |

### P2.2（桌面匿名独立视觉复核通过）· 独立评审三项几何修复

| 项 | 内容 |
| --- | --- |
| 状态 | **代码已修复，桌面匿名独立视觉复核通过**（2026-11-26，commit `809719a`）；`community` 资源 `?v=9` |
| 背景 | 独立视觉评审对 `d2e8c05` 的主页/探索/wiki 内容区已 PASS，但发现三项明确几何问题：① 匿名 `#/me` gate 窄 196px、左偏 98px、下移 106.64px；② wiki/me/profile 短页 footer 比原型低约 64.9px；③ 公开主页 `.profile-top` 因返回链多出 14.55px |
| 修复范围 | ① `renderMe` 匿名分支不再渲染 `.me-tabs`/`.me-panel`，gate 直接挂 `.container`（登录后 tabs 与功能保持）；② `.app` 改块级、`.main` 去掉 `flex:1`，回到原型「main 直接流入 footer + min-height(100vh-140px)」；③ `.profile-top` 返回链保留可点但改为 absolute，不再撑高头部；不可用成员页补 `profile-crumb` 防止 absolute 返回链与空态重叠 |
| 几何实测（1440×900） | gate：宽 860→**1056**、中心 614.5→**712.5**、顶部 283.44→**176.8**（原型 1056 / 712.5 / 176.8）；短页 footer：824.91→**760**（原型 760）；公开主页：`.profile-top` 75.8→**61.25**、`.member-head` 顶部 165.8→**151.25**（原型直接打开一致） |
| 回归覆盖 | 静态新增 P11–P13（匿名结构 / 外壳规则 / 返回链 absolute），stub 新增 11 项（匿名 gate 宽·中心·顶部·无 tabs、匿名短页 footer、登录后 tabs、wiki 短页 footer、wiki sticky 滚动、profile 头部、返回链可点、无溢出） |
| 验收结果 | 静态 **109/109**；stub **110 项全过**（console/exception 0）；真实匿名冒烟：22 个 Supabase 请求全部 200、无 4xx/console/exception，1440/2550/360 无横向溢出，返回链点击回 `#/wiki` |
| 复核结论 | 2026-11-26 桌面匿名独立视觉复核：三项修复均 **PASS**，首页/探索/知识库无回归；16 个复核用例的 console、exception、HTTP≥400、横向溢出均为 0（复核证据由评审方自持，不入库） |
| 未验证 | 登录态成员中心与发布/评论/管理真实写操作；≤900px 移动端观感；其他浏览器与 DPR；生产 HTTPS/Pages；交互细节（hover、焦点归还、Esc、滚动等未逐项复核）；长页 footer 因真实数据高度不同与原型存在的内容高度差；复核通过不等于用户人工审美验收 |
| 回退 | `git revert 809719a` |
| commit | 「修复独立评审三项几何问题：匿名成员中心、短页 footer、公开主页头部」 |

### P3（评论数已完成；写入侧未真实验收）· 内容详情与评论视觉接入

| 项 | 内容 |
| --- | --- |
| 目标 | `#/p/<id>` 采用 07 详情结构（作者行、类型详情、平铺评论）；列表显示真实评论数，评论提交沿用 `comment-create`；管理员操作区沿用 `admin-moderate` |
| 当前状态 | ① 排版与中文状态（已发布/草稿/已隐藏）已随整体换版落地；② **列表评论数已接入（2026-11-27，`?v=10`）**：首页作品卡、探索卡、知识库成员路线/成员站点目录行、公开主页三条列表，统一显示 `N 条评论`（0 也显示），查询形状见 §3.2；③ 评论提交/管理沿用既有能力，仍只有 stub 覆盖（真实登录写操作待用户验收） |
| 允许改动 | `community/assets/app.js`（`renderPost`/`commentRow`/列表卡片等）、`community/assets/api.js`（公开列表查询形状）、`community/assets/community.css`、`community/index.html`、`community/tests/**` |
| 依赖 | P2；真实评论需获批账号登录（密码由用户自行保管，本项目不保存） |
| 验收命令 | `python "community\tests\static_checks.py"`；`node "community\tests\browser_stub_probe.mjs"`；匿名真实只读：`node "community\tests\browser_probe.mjs" "community\index.html"` |
| 验收结果 | 静态 **113/113**；stub **122 项全过**（console/exception 0，exit 0）；匿名真实只读 7 个 `/rest/v1/posts` 响应全部 200、四处列表显示真实计数（详见 §8.8） |
| 未验证 | 登录态评论提交/删除与管理 hide/restore 的真实写操作（stub 覆盖）；评论数在登录态下对「自己的隐藏评论」不计入的真实表现；≤900px 移动端；其他浏览器/DPR；生产 HTTPS/Pages |
| 回退 | `git revert <P3 commit>` |
| commit | 「社区内容详情与评论视觉接入」 |

### P4（已完成）· 成员中心分组

| 项 | 内容 |
| --- | --- |
| 目标 | 用前端 tab 壳把 `#/me`（内容）、`#/status`（账号与权限）、`#/admin`（管理台）组织成原型的信息架构；保留真实路由可直接深链 |
| 当前状态 | **已接入（2026-11-29 E-23 更新）**：`#/me` 合并本人主页与成员中心（资料卡+内容/账号 tabs），本人 `#/u/<id>` 重定向 `#/me`；公开主页保留给他人；管理台拆为 `#/admin` 独立入口，仅管理员头像菜单可见，`#/admin` 不再渲染 meTabs；头像菜单为 我的主页/我的资料/管理台(仅管理员)/退出登录；权限仍由后端判定。 |
| 允许改动 | `community/assets/app.js`（导航与分组，不改任何 RPC 调用语义）、`community/assets/community.css`、`community/index.html`、`community/tests/**` |
| 依赖 | P3；管理员与成员登录验收需要用户账号 |
| 验收命令 | 静态检查 + stub 探针（管理页用 stub，不读真实凭据）；真实浏览器核对四条路由深链、无权限时 guard、审批后列表局部更新 |
| 回退 | `git revert <P4 commit>` |
| commit | 「成员中心按原型分组真实数据视图」 |

### P5（已完成）· 知识库（官方资料只读引用）

| 项 | 内容 |
| --- | --- |
| 目标 | 若用户决定官方资料留在根：社区只增加成员路线/站点聚合视图（`#/knowledge`），官方资料仍走 `data/links.js`。若决定整体进 `community/`：必须先批准只读引用方式与目录约定，再动手 |
| 允许改动 | 仅在决策后确定；无论如何不改 `data/links.js` 内容 |
| 当前状态 | **已接入**：`#/wiki` 目录式（学习路线成员 / 器件手册 / 工具与站点 / 课业传承）+ `#/k/<id>` 官方资料详情；官方资料只读 `window.NAV_DATA`，成员路线/站点走真实 `posts` 与 `#/p`；官方 `learning` 类目未在社区重复（留根站） |
| 依赖 | §7.1 决策；学习路线富字段若要用，需先做 §3 第 11 项 |
| 验收命令 | 静态检查 + stub 探针 + 真实浏览器 |
| 回退 | `git revert <P5 commit>` |
| commit | 「社区知识库目录接入（官方资料仍来自 data/links.js）」 |

### P6 · 产品首页接入（正式首页，单独任务）

| 项 | 内容 |
| --- | --- |
| 目标 | 按契约阶段 7：给根正式首页加入口，`?v=27` 三处同步加一，完整回归 `file://`、1440/360/2550、Esc 分层、键盘、`reduced-motion` |
| 允许改动 | `index.html`、`assets/style.css`、`assets/app.js`（仅入口相关） |
| 依赖 | P1–P5 完成且用户人工验收通过；**用户明确批准** |
| 回退 | `git revert` 该次提交（入口是唯一改动点） |
| commit | 「正式首页接入社区入口」（阶段 7 单独任务） |

---

## 6. 视觉可变范围与契约变更触发条件

### 6.1 后端接入后仍可继续调整（不需要改契约）

- 布局、栅格、间距、字号层级、色板在社区 `:root` 内的取值；
- 卡片比例、代码/文字封面的排版与配色、标签样式、空态插图与文案；
- 动效、错峰入场、hover/focus 细节、`prefers-reduced-motion` 降级方式；
- 顶栏/页脚结构、导航项文案（不得引入未实现能力的承诺）；
- ≤900px 的移动端断点（目前原型未设计，接入后可重新设计）；
- tab 壳与路由的对应方式（只要深链可用）。

### 6.2 只有接口/数据变更才需要改契约或 SQL

| 需求 | 需要动作 |
| --- | --- |
| 新增内容类型（`devlog`/`discussion` 等） | 契约枚举 + `0004` CHECK + `0014` 白名单 + `validate.ts` + 重新部署 + 迁移安装记录 |
| `details` 新增键（路线富字段、`version` 等） | 同上（`0014` + `validate.ts` + 契约 §7.7） |
| 图片封面 / 头像 / 附件下载 | OSS 链路 + 上传/下载/清理函数（契约 §5.2 B）+ CSP 补 OSS 源 + 契约 §11/§14 |
| 评论数聚合 | 契约 §12.3 登记查询形状（不改 SQL）；若要服务端缓存/视图，才需要迁移 |
| 服务端排序 / 推荐 / 分页稳定性 | 契约 §12.3 + 可能的视图或 RPC；不得在前端擅自假设顺序 |
| 官方资料进社区 | 需用户批准只读引用或复制策略，且不得回写 `data/links.js` |
| 管理员可见内容 | 只能经 `admin-read`（白名单字段 + `no-store`），不得直查表 |

### 6.3 明确不把当前截图当规格

06/07/08 的截图与 `verify.py` 断言记录的是**原型**的视觉与交互定稿，不是生产规格。接入真实数据后，凡与数据可得性冲突的视觉（如无图封面、无评论的官方资料、无法支撑的富字段）以本文 §3 分类为准调整，并在对应 commit 说明里写清「因何调整」，不需要回到原型改图。

---

## 7. 未决定事项与需要用户确认的内容

| # | 事项 | 现状 | 需要谁决定 | 代价/影响 |
| --- | --- | --- | --- | --- |
| 7.1 | 知识库（`#/wiki` + `#/k/<id>`）落哪里 | 官方资料权威在根 `data/links.js`；`community/` 默认不读它 | 用户 | 若进 `community/` 需批准只读引用 `../data/links.js`（破坏目录隔离但省维护）；若留在根，则社区只做成员路线/站点聚合，官方资料视图仍需另做 |
| 7.2 | 是否新增 `devlog`/`discussion` 类型 | 后端只有 4 类 | 用户 | 一旦新增需改契约 + 迁移 + `0014` + 重新部署，属高风险改动 |
| 7.3 | 附件/OSS 排期（封面图、头像、下载） | 未实现 | 用户 | 需 OSS 桶、RAM、预算、CSP 变更；本轮不购买、不部署 |
| 7.4 | 是否采用 `comments(count)` 评论数 | 未使用 | 用户（低成本） | 只改前端查询 + 契约 §12.3 登记；不影响表结构 |
| 7.5 | 「推荐」数据量增大后的服务端支持 | 前端 seed 排序 | 用户（可延后） | 内容少时无需处理；超过单页上限才需要方案 |
| 7.6 | 验收数据 | P1 实测：匿名可见 4 个 approved 账号，其中 1 个有 4 篇已发布内容（未记录任何昵称/邮箱）；测试密码未保留 | 用户 | 公开主页可用匿名验收；成员中心/评论等写路径需用户自己登录验收 |
| 7.7 | 云资源 | 唯一 dev 项目已存在 | 用户 | 本轮不需要新建项目或桶；任何购买/部署须用户明确批准 |
| 7.8 | 正式首页入口时机 | 契约阶段 7 | 用户 | 需社区验收通过 + 完整首页回归 + `?v` 升版 |
| 7.9 | 06/07/08 原型去留 | 用户已确认暂时定稿 | 用户 | 本轮不动；真实页面稳定后再决定是否归档 |
| 7.10 | 仓库换行策略（`core.autocrlf=true`，无 `.gitattributes`） | 见 §8.3 | 用户 | 新克隆可能把 LF 转 CRLF，导致 vendor 哈希断言失败；修它要改仓库根配置（本轮未授权） |

---

## 8. 本轮自测记录与已知风险

### 8.1 v1.0.0 基线轮：实际执行的命令与结果（2026-11-26）

| 命令 | 结果 |
| --- | --- |
| `python "community\tests\static_checks.py"` | 合计 81 项、通过 81、失败 0，退出码 0（基线轮口径；P1 轮为 87/87，见 §8.4） |
| `python "supabase\functions\tests\static_checks.py"` | PASS（15 个生产 TS 文件 + 0013/003/manual + tests），退出码 0 |
| `python "supabase\manual\edge\static_checks.py"` | 7 个单文件 bundle 与生产源一致，静态检查通过，退出码 0 |
| `node --experimental-strip-types "supabase\functions\tests\run_pure_cases.ts"` | PASS（策略/校验/错误码/CORS 纯用例），退出码 0 |
| `node "supabase\manual\edge\node_load_check.mjs"` | 7 个 bundle 可加载且 CORS 预检通过，退出码 0 |
| vendor 校验 | `SHA256SUMS.txt` 两条与本地文件一致（本次修正了许可哈希少一位的问题）；许可为完整 MIT 文本，21 行 1065 字节 |

**基线轮未执行**（不要当成已通过）：浏览器探针（需要本机 Edge CDP 9222 与 `127.0.0.1:8123` 静态服务；**P1 轮已执行**，见 §8.4）；`previews/*/verify.py`（未改原型）；任何真实云端业务调用；`supabase/tests/002` 的数据库行为测试（本机无 PostgreSQL）。

### 8.2 敏感信息检查结论（不列具体值）

- 基线 commit 纳入的 72 个文件经模式扫描：无 `service_role` 实值、无私钥、无 JWT 字面量、无阿里云 AccessKey、无签名 URL、无数据库连接串/密码、无真实邮箱/姓名/学号。
- `community/config.js` 只含 Supabase Project URL 与 `sb_publishable_…` 公开 key（46 字符），符合契约 D8/§5.3；报告与文档不复述其值。
- 测试数据中的占位（`stub@example.com`、`13800000000`、全零 UUID）已确认是示例值，不是真实个人资料。
- `supabase/manual/002_bootstrap_first_admin.sql` 已是占位符模板（`REPLACE_WITH_ADMIN_*`），**无需替换真实值**。

### 8.3 已知风险

1. **换行策略**：系统级 `core.autocrlf=true`，仓库无 `.gitattributes`。索引与工作区当前都是 LF，但新克隆会把文本转成 CRLF，届时 `community/vendor/supabase-js-*.min.js` 的字节数变化会让 `static_checks.py` 的 F1 哈希断言失败（许可哈希同理）。建议单独任务加 `.gitattributes`（`* text=auto eol=lf`）或把 `core.autocrlf` 设为 false；本轮不改仓库根配置。
2. **部署不可复现**：仓库没有 `supabase/config.toml`，`verify_jwt` 只在控制台配置；7 个函数的部署状态无法由仓库自证。
3. **能力缺口**：附件/OSS、`post-delete`、`0015` 清理、`account-delete` 等尚未实现，原型里「附件后续开放」的说明必须继续保留，不得提前暗示可用。
4. **真实业务仍未验收**：E-07 只证明 SQL/目录/部署/CORS；发布、评论、编辑、管理从未真实调用，P2 起的验收都要以真实调用为准。
5. **契约文档 `member-community.md` 阶段 3（§17）规划了 16 个函数**，实际只有 7 个；引用函数清单时以本文 §1.1 为准。

### 8.4 P1 公开主页接入轮（2026-11-26，commit `81f7ac0`）

只记录可公开的实施证据，不含任何昵称、邮箱、姓名、学号、签名 URL 或密钥。

| 项 | 结果 |
| --- | --- |
| 代码范围 | `community/assets/app.js`、`community/assets/community.css`、`community/index.html`、`community/tests/static_checks.py`、`community/tests/browser_stub_probe.mjs`、`community/README.md`（6 个文件，+181/−36） |
| 资源版本 | `community` 资源 `?v=6`（css / vendor / config / api / app 五处同步），根正式页 `?v=27` 未动 |
| 静态检查 | `python "community\tests\static_checks.py"` → **87/87 通过**，exit 0（新增 L1–L6 公开主页断言；B13/K12 版本断言同步） |
| stub 探针 | `node "community\tests\browser_stub_probe.mjs"` → **69 项断言全过**，console 0、exception 0，exit 0（含 21 项公开主页：开放头部/方向/简介/链接/作品计数与精选/隐藏与草稿不出现/点作品进详情/后退回主页/空态/统一不可用/长昵称与长简介在 1440·2550·360 无溢出） |
| 匿名 E2E | 18 项全过：匿名 REST 可读 approved 资料；4 个 approved 账户逐个核对「字段存在性 = 渲染结果」「作品数 = API 计数」（其中 1 个账户 4 篇真实已发布内容，DOM 4/4 一致）；1440 与 2550 无横向溢出；不存在的 id 走统一不可用且卡片满宽；console/exception/4xx 全空 |
| 作品→详情点击链 | 5 项全过：定位有内容账户 → 列表条数一致 → 点击标题进入 `#/p/<post_id>` → 详情渲染成功 → 后退回到公开主页；无 console/exception/4xx |
| 验收环境 | `python -m http.server 8123 --bind 127.0.0.1`（既有本地静态服务） + headless Edge（CDP 9222）；**未登录、无演示身份**；未使用 HTTPS/Pages（本轮未部署） |
| 过程修正 | ① 首轮 E2E 的 1 条 401 经定位为上一轮 stub 探针遗留的假会话被刷新，改为导航前用 CDP 清站点存储后 4xx 归零（测试卫生，非产品代码）；② 不可用/错误态复用 `.loading` 容器导致卡片被挤窄，已在本块修复；③ 空态样式收紧到 `.member-works` 作用域，未影响其他页面 `.empty` |
| 未验证 | `pending`/`rejected`/`disabled` 的本人视角（需真实账号登录，「本人自查」提示分支未在真实环境触发）；≤900px 的移动端设计（仅测 360 不溢出）；HTTPS/Pages 未部署；作品数超 20 的分页未做；`#/p` 详情视觉与评论属 P3 未动 |

### 8.5 P2 整体换版轮（2026-11-26，commit `96f599d`）

只记录可公开复现的实施证据，不含昵称、邮箱、姓名、学号、UUID、签名 URL 或密钥。

| 项 | 结果 |
| --- | --- |
| 代码范围 | `community/assets/app.js`、`community/assets/community.css`、`community/index.html`、`community/tests/browser_stub_probe.mjs`、`community/tests/static_checks.py`（5 个文件，+1050/−205） |
| 资源版本 | `community` 资源 `?v=7`（css / vendor / config / `../data/links.js` / api / app 六处同步），根正式页 `?v=27` 未动 |
| 页面 | `#/` 首页、`#/explore` 探索、`#/wiki` 知识库、`#/k/<id>` 官方资料详情、`#/p/<id>` 详情、`#/u/<id>` 公开主页、`#/me`+`#/status`+`#/admin` 成员中心分栏、`#/me/new\|edit\|profile` 表单；旧 `#/browse`、`#/featured` 规范化重定向 |
| 数据边界 | 社区内容只来自 `Api.listPublished`（published + RLS）；官方资料只读 `window.NAV_DATA`（`../data/links.js`）；无演示数据/演示身份/原型 SVG/图片/伪造评论数 |
| 静态检查 | `python "community\tests\static_checks.py"` → **95/95 通过**，exit 0（新增 N1–N7：新版路由、真实类型边界、无演示引用、NAV_DATA 只读、顶栏收敛、旧入口重定向、封面无图无伪造计数） |
| stub 探针 | `node "community\tests\browser_stub_probe.mjs"` → **85 项全过**，console 0、exception 0，exit 0（覆盖首页/探索/旧链接/详情返回/顶栏与头像菜单/知识库三类目录/官方资料页/2550 溢出） |
| 匿名 E2E | **31 项全过**：首页作品卡 2 = API（板卡 1 + 驱动 1）；探索卡片 2 同源、chip 计数 1/1、路线与站点不混入；知识库路线 1 = API route、工具与站点 = 官方 2 + 成员 1、官方资料页外链可达；详情评论 1 = API；公开主页/成员中心正常；1440 与 2550 首页·探索·知识库无横向溢出；console/exception/4xx 全空 |
| 验收环境 | 既有 `python -m http.server 8123 --bind 127.0.0.1` + headless Edge（CDP 9222），**未登录**；未使用 HTTPS/Pages（本轮未部署） |
| 未验证 | 登录态成员中心三分栏与发布/编辑/撤回/评论/管理真实写操作（stub 覆盖，真实账号待用户）；≤900px 移动端设计；>50 条分页；P3 评论数聚合 |

### 8.6 P2.1 精确移植轮（2026-11-26，commit `d2e8c05`）

只记录可公开复现的实施证据，不含昵称、邮箱、姓名、学号、UUID、标题原文、签名 URL 或密钥。

| 项 | 结果 |
| --- | --- |
| 代码范围 | `community/index.html`、`community/assets/{community.css,app.js,api.js}`、`community/tests/{static_checks.py,browser_stub_probe.mjs,browser_probe.mjs}`（7 个文件，+3898/−1262） |
| 资源版本 | `community` 资源 `?v=8`（css / vendor / config / `../data/links.js` / api / app 六处同步），根正式页 `?v=27` 未动；B13/K12/P10 断言同步 |
| 页面 | `#/`、`#/explore`、`#/wiki`、`#/k/<id>`、`#/p/<id>`、`#/u/<id>`、`#/me`+`#/status`+`#/admin`、`#/me/new\|edit\|profile`；旧 `#/browse`、`#/featured` 仍规范化重定向 |
| 数据边界 | 社区内容只来自 `Api.listPublished`（published + RLS）；官方资料只读 `window.NAV_DATA`；无演示数据/身份/原型 SVG/图片/伪造评论数；`api.js` 仅新增公开列表 `details` 列（K13） |
| 静态检查 | `python "community\tests\static_checks.py"` → **106/106 通过**，exit 0（新增 P1–P10 组件基线断言与 K13；B13/K12 版本断言同步） |
| stub 探针 | `node "community\tests\browser_stub_probe.mjs"` → **99 项全过**，console 0、exception 0，exit 0（新增 06 首页 hero/四入口/页脚、07 最终卡片、08 左侧目录 + 右侧目录行、详情/公开主页/成员中心组件类与 `?v=8`） |
| 匿名冒烟 | 通过：1440 下 `#/` 渲染 hero 与 2 张真实作品卡；`#/explore` 2 张真实卡片、分类 chip 计数 2/1/1；`#/wiki` 四类计数 1/1/3/1；任一真实 `#/p/<post_id>` 渲染标题与 1 条真实评论，匿名不出现评论表单；`#/me` 给未登录引导；2550 下 `#/`/`#/explore`/`#/wiki` 均无横向溢出；14 个 Supabase 请求全部 200，无 4xx、无 console/exception；exit 0 |
| 测试卫生 | `browser_probe.mjs` 导航前清该 origin 的 localStorage/sessionStorage，避免上一轮 stub 假会话在真实匿名视角下刷出 401（测试修正，非产品代码） |
| 验收环境 | 既有 `python -m http.server 8123 --bind 127.0.0.1` + headless Edge（CDP 9222），**未登录**；未使用 HTTPS/Pages（本轮未部署） |
| 未验证 | 与 `previews/06`–`08` 的逐像素比对与独立视觉评审（交独立评审，不在本轮宣称通过；列表数据高度不同导致的页面高度差不属比对口径）；登录态成员中心与写操作（stub 覆盖）；≤900px 移动端；>50 条分页 |

### 8.7 P2.2 独立评审三项几何修复轮（2026-11-26，commit `809719a`；桌面匿名复核通过）

只记录可公开复现的实施证据，不含昵称、邮箱、姓名、学号、UUID、标题原文、签名 URL 或密钥。

| 项 | 结果 |
| --- | --- |
| 代码范围 | `community/assets/{community.css,app.js}`、`community/index.html`、`community/tests/{static_checks.py,browser_stub_probe.mjs}`（5 个文件，+105/−22） |
| 资源版本 | `community` 资源 `?v=9`（css / vendor / config / `../data/links.js` / api / app 六处同步），根正式页 `?v=27` 未动；B13/K12/P10 断言同步 |
| 评审发现 | ① 匿名 `#/me` gate：真实 860 宽、中心 614.5、顶部 283.44；原型 1056 / 712.5 / 176.8；② wiki/me/profile 短页 footer：真实 824.91，原型 760；③ 公开主页 `.member-head` 顶部：真实 165.8，原型直接打开 151.25 |
| 修复后实测（1440×900） | ① gate 1056 / 712.5 / 176.8、父级 `.container`、tabs 0；登录后 tabs 仍为 2；② wiki/me/profile footer 760（长页 explore 内容驱动 906.44，属数据高度）；③ `.profile-top` 61.25、`.member-head` 151.25，返回链仍可点并回 `#/wiki`；2550 下 wiki footer 1260（=1307 视口高时的 100vh−140 规则，本轮按 1400 高度测量为 1260）；360 下 gate 324 宽居中、无横向溢出 |
| 静态检查 | `python "community\tests\static_checks.py"` → **109/109 通过**，exit 0（新增 P11–P13） |
| stub 探针 | `node "community\tests\browser_stub_probe.mjs"` → **110 项全过**，console 0、exception 0，exit 0（新增 11 项几何与 sticky/tabs/返回链断言；stub 新增 `anon` 角色用于匿名几何回归） |
| 真实匿名冒烟 | exit 0：`#/`（2 张真实作品卡）、`#/explore`（2 卡）、`#/wiki`、`#/me`（匿名 gate 1056/712.5/176.8）、任一真实 `#/p/<post_id>`（1 条评论）正常；22 个 Supabase 请求全部 200，无 4xx/console/exception；1440/2550/360 无横向溢出 |
| 测试卫生 | stub 的匿名阶段通过新增 `dc-stub-role=anon` 跳过假会话注入；成员阶段换 query 强制整页重载，避免只改 hash 不重跑注入脚本 |
| 验收环境 | 既有 `python -m http.server 8123 --bind 127.0.0.1` + headless Edge（CDP 9222），**未登录**；未使用 HTTPS/Pages（本轮未部署） |
| 复核结论 | 2026-11-26 桌面匿名独立视觉复核**通过**：三项修复均 PASS，首页/探索/知识库无回归；16 个复核用例 console / exception / HTTP≥400 / 横向溢出均为 0。复核证据由评审方自持，不入库 |
| 未验证 | 登录态成员中心与写操作；≤900px 移动端观感（返回链在该断点恢复文档流）；其他浏览器与 DPR；生产 HTTPS/Pages；交互细节（hover、焦点归还、Esc、滚动）未逐项复核；长页 footer 与原型的数据高度差 |

### 8.8 P3 列表评论数轮（2026-11-27，已提交 `ddefe11`；`?v=10`）

只记录可公开复现的实施证据，不含昵称、邮箱、姓名、学号、UUID、标题原文、签名 URL 或密钥。

| 项 | 结果 |
| --- | --- |
| 代码范围 | `community/assets/{api.js,app.js,community.css}`、`community/index.html`、`community/tests/{static_checks.py,browser_stub_probe.mjs}`（6 个文件）；文档另更新本文件与 `community/README.md` |
| 资源版本 | `community` 资源 `?v=9`→`?v=10`（css / vendor / config / `../data/links.js` / api / app 六处同步）；根正式页 `?v=27` 未动；B13/K12/P10 断言同步 |
| 查询形状 | 见 §3.2：`comments(id)` 嵌入 + `comments.status=eq.published`；前端归一为 `comment_count` |
| 首次尝试与失败（真实 dev） | 原计划的 `comments(count)` 在真实项目不可用：顶层聚合 `comments(id.count())` → **400 PGRST123**（`db-aggregates` 未开启）；嵌入 `comments(count)` → **401 / 42501 permission denied for table comments**（anon 仅列级授权）。据此改查询形状，**未**申请权限/加 SQL/加 Edge/建聚合表 |
| 静态检查 | `python "community\tests\static_checks.py"` → **113/113 通过**，exit 0（新增 C12–C15：嵌入 `comments(id)`、只计 published、归一化、四处渲染） |
| stub 探针 | `node "community\tests\browser_stub_probe.mjs"` → **122 项全过**，console 0、exception 0，exit 0（新增 12 项：夹具 bootstrap/无预先错误、首页与探索真实计数、查询形状两条、隐藏评论不计、知识库路线/成员站点计数、公开主页路线/作品/站点计数；原 `explore_no_fake_counts` 被真实计数断言取代） |
| stub 夹具修正（测试侧，非产品代码） | ① 探测前先把目标页切到 `about:blank` 再开始采集 console/network，避免残留真实页面（其定时器/重试）污染 `consoleErrors`；② 注入 stub 后先落到**同源静态文档**（`/assets/favicon.ico`，不执行应用脚本、不额外请求 favicon）清空 localStorage 并写入角色，再首次导航到应用页面，保证任何应用请求都在 stub 之下；③ headless Edge 使用**全新临时 profile**（`%TEMP%\dc-edge-profile-p3`，`--disable-sync --disable-extensions`）启动到 `about:blank`，避开旧登录态与 `edge://` 提示页；④ 目标页选择只取真实 page 目标。**未**删除/忽略 consoleErrors、**未**放行 401、**未**给产品代码加静默降级 |
| 匿名真实只读验证 | `node "community\tests\browser_probe.mjs" "community\index.html"` → exit 0，`consoleErrors` 空、`exceptions` 空；1440/360 无横向溢出；`#/status`、`#/admin` 匿名 guard 正常；`file://` 闸门正常。另用只读 CDP 观测真实页面：7 个 `/rest/v1/posts` 响应**全部 200**（0 个非 200），`#/explore` 显示 `1 条评论`/`0 条评论`，`#/` 显示 `0 条评论`/`1 条评论`，`#/wiki` 路线与成员站点显示 `0 条评论`，页面无错误框 |
| 真实 dev 数据口径 | 匿名可见 published 帖子 4 条、可见评论 1 条（published，位于 1 条 board 帖），故列表计数出现 `1` 与 `0` 两种真实值 |
| 未验证 | 登录态评论提交/删除、管理 hide/restore 真实写操作（仅 stub 覆盖）；登录态下「自己的隐藏评论不计入」的真实表现；≤900px 移动端观感；其他浏览器与 DPR；生产 HTTPS/Pages；评论极多时的响应体体积与是否需要服务端聚合 |
| 证据分级 | ① stub：证明前端请求形状与渲染口径（不证明云端行为）；② 匿名真实只读：证明该查询在真实 dev 返回 200 且计数来自真实评论；③ 登录态写操作：**未验收**；④ 用户人工视觉验收：**未做**，本轮通过 stub 与只读验证不等于审美或交互验收 |
| 回退 | `git revert <P3 commit>`；回滚点 `133ca66` |

---

## 9. 变更记录

| 版本 | 日期 | 作者 | 变更 |
| --- | --- | --- | --- |
| v1.0.9 | 2026-11-29 | 唯一社区集成子代理（本轮由 lead 指派执行代理 bob 实施） | 信息架构（E-23）：#/me 合并本人主页+成员中心；本人 #/u/<id>→#/me，`?public=1` 预览；管理台拆为 #/admin 独立入口（仅管理员菜单可见，页面无 meTabs）；菜单 我的主页/我的资料/管理台/退出；`?v=17`。真实浏览器 1440/360 通过；未改真实数据/后端；未 push |
| v1.0.8 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理 bob 实施） | 导航交互最小版（E-20）：发布类型弹窗（社区作品/知识库分享两组四类）、成员中心单入口、我的资料弹窗（共用 `buildProfileEditor`）、退出确认、菜单移除管理台、知识库成员缓存失效；社区资源 `?v=14`。真实浏览器 1440/360 通过；未改真实数据/后端；未 push |
| v1.0.7 | 2026-11-28 | 唯一社区集成子代理（本轮由 lead 指派执行代理 bob 实施） | 前端接入附件/头像（E-17）：① 发布页附件区（自动建草稿、进度/取消/重试/移除、上传中禁保存、已发布只读）；② 详情页附件列表+签名下载；③ 我的资料头像上传与自动替换，公开主页/作者/导航真头像；④ CSP 放行 OSS 桶、community 资源 `?v=11`；⑤ 数据差异表第 20 行头像与「附件与 OSS 全链路」改「已落地（E-17）」，封面仍未接。真实浏览器 1440/360 通过；未改正式四文件，未 push |
| v1.0.6 | 2026-11-27 | 唯一社区集成子代理（本轮由 lead 指派执行代理实施） | P3 列表评论数落地：① §3 第 6 项改为「已落地」并注明 `comments(count)` 不可用；② 新增 §3.2 查询形状登记（精确请求、`comment_count` 归一化、只计 published、不用聚合的真实错误码、已知边界、上位契约待同步项）；③ P3 段更新为「评论数已完成；写入侧未真实验收」并补验收结果；④ 新增 §8.8 本轮证据（静态 113/113、stub 122 项、匿名真实只读 7 次 200、夹具修正说明、证据分级与未验证项）；⑤ 顶部版本号与状态声明同步。**未改 SQL/Edge/权限，未 push，未做登录态与人工视觉验收** |
| v1.0.5 | 2026-11-26 | 唯一社区集成子代理 | 记录 P2.2 桌面匿名独立视觉复核通过：P2.2 标题与状态改为「桌面匿名独立视觉复核通过」，新增复核结论（三项修复 PASS、首页/探索/知识库无回归、16 个复核用例 console/exception/HTTP≥400/横向溢出均为 0），未验证项补齐登录态写操作、移动端观感、其他浏览器/DPR、生产 HTTPS、交互细节；顶部版本号与状态声明同步。复核证据由评审方自持，不入库；不表示用户人工审美验收 |
| v1.0.4 | 2026-11-26 | 唯一社区集成子代理 | 独立评审三项几何修复落地（代码已提交、待复核）：① 新增 P2.2 段（commit `809719a`、`?v=9`、三项修复、实测前后值、验收/未验证、回退）；② 新增 §8.7 证据（静态 109/109、stub 110 项、真实匿名冒烟、stub 匿名角色与重载卫生）；③ §5 `?v` 同步更新为 `?v=9`；④ 顶部版本号与状态声明同步。只记录实测证据，**不宣称独立评审复核通过** |
| v1.0.3 | 2026-11-26 | 唯一社区集成子代理 | 精确移植落地：① 新增 P2.1 段（commit `d2e8c05`、`?v=8`、实际范围、数据边界、验收/未验证、回退）；② 新增 §8.6 精确移植轮证据（静态 106/106、stub 99 项、匿名冒烟与无溢出/无 4xx 结果、测试卫生修正）；③ §5 通用规则的 `?v` 规则修正为**六处**同步并更新为 `?v=8`；④ 顶部版本号与状态声明同步。只记录实测证据，不宣称独立视觉评审已通过 |
| v1.0.0 | 2026-11-26 | 唯一社区集成子代理 | 初版：建立真实实现现状事实、页面/路由映射、数据差异分类、推荐与浏览落地口径、P1–P6 分阶段计划（含允许路径/依赖/验收/回退/commit 边界）、视觉可变范围、未决事项与本轮自测记录 |
| v1.0.2 | 2026-11-26 | 唯一社区集成子代理 | 整体换版落地：① §2.1 路由表更新为新版（首页/探索/知识库/资料详情/详情/公开主页/成员中心分栏 + 旧链接规范化）；② §2.2 官方数据改为「只读引用 `../data/links.js`」；③ P2 标为已接入并补实际范围/数据边界/验收/未验证，P3 标部分完成（评论数聚合未做），P4/P5 标已接入；④ 新增 §8.5 换版轮证据（commit `96f599d`、`?v=7`、静态 95/95、stub 85、匿名 E2E 31）；⑤ 版本号与状态声明同步。只记录公开可复现证据 |
| v1.0.1 | 2026-11-26 | 唯一社区集成子代理 | 记录 P1 落地：§5 P1 标记为已接入并补状态/实际范围/验收结果/未验证；§8.1 标注为基线轮口径；新增 §8.4 P1 公开主页接入轮证据（commit `81f7ac0`、`?v=6`、静态 87/87、stub 69 项、匿名 E2E 18+5 项、未验证项）；按实测修正「dev 无已发布内容」的旧推断（§5 P2 依赖、§7.6、§1.1 与 §5 的 `?v` 版本号同步为 6）。只记录公开可复现证据，不含昵称/邮箱/姓名/学号/签名 URL/密钥 |

后续变更规则：只有唯一社区集成子代理（或经 lead 明确指派的代理）可以修改本文；每次变更必须新增一行记录，并在改动处标注受影响章节。
