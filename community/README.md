# 电创导航 · 成员社区（新版界面 + 真实数据）

本目录是成员社区的独立前端：产品式首页 + 卡片探索 + 官方策展资源库 + 公开主页 + 详情 + 成员中心；数据全部来自真实 Supabase（RLS 过滤后的 published 内容）与根 `data/links.js`（只读）。附件上传/OSS 已上线（私有桶直传 + 签名下载；图片/PDF/ZIP/STL·SCAD·3MF/HTML 工具按类型白名单校验，头像另有压缩链路）。演示数据、演示身份、原型 SVG 一律不进入本目录。

依据：[member-community.md](../docs/contracts/member-community.md)（契约版本随该索引版本行，不在此硬编码）；前端模块结构、依赖方向、state 归属与版本协议见 [app-modules.md](../docs/contracts/app-modules.md)。本目录前端 owner 为 `community-ui`；契约与共享集成 owner 为 DeepSeek `community-integration`。

> 版本口径：本文件不写死 `?v=N`；社区资源当前值一律以 [maintenance §D](../docs/contracts/maintenance.md) 为准。历史轮次的 `?v` 与断言数只作当轮记录。

## 1. 重要边界（先读）

- **需要 HTTPS**：社区涉及 Auth 会话与跨域请求，必须在 HTTPS（或 `http://localhost` 调试）下运行。直接双击 `community/index.html`（`file://`）只会显示「社区需 HTTPS」的说明，**不承诺可用**（契约 D11 / §4.4）。根导航首页仍支持 `file://`，不受影响。
- **公开配置已填**：`config.js` 已填真实 Supabase Project URL 与 publishable key（仅公开信息）；页面可进入真实 Auth 流程。未配置时显示横幅并禁用按钮，不伪造成功。
- **dev 联调已完成**：0013/003、0014/004 已在 dev 真实执行（契约 E-04/E-07）；Edge 函数 **20 个**（S100 起含 4 个举报/申诉函数），清单与最近部署记录见 [maintenance §B/§F](../docs/contracts/maintenance.md)。
- **无构建 / 无 npm / 无运行时 CDN**：只引用本地 `vendor/` 固定版 supabase-js 与本地 CSS/JS；字体/logo 复用根 `assets/` 的相对路径（只读，不改根资产）。
- **官方资料只读复用**：资源库的官方工具、课程与外部资源直接读取根 `data/links.js` 的 `window.NAV_DATA`（`community/index.html` 中以 `../data/links.js?v=N` 引入），不复制快照、不回写；成员不再上传资源库。
- **安全边界在后端**：前端路由 guard、管理员判断只是引导；真正权限由 Edge 函数与数据库 RLS/事务实时完成，前端无提权入口。

## 2. 页面与路由（hash SPA）

| 路由 | 页面 | 说明 |
| --- | --- | --- |
| `#/` | 首页（06 产品式） | 真实成员作品卡（服务端分页 RPC，首屏 3 张）+ 四入口 |
| `#/explore` | 社区探索（07 卡片流） | 顶栏「社区」直接进入作品广场；成员主页或入社申请在账户菜单。[顶栏交互](../docs/contracts/shell-search.md#shell-nav-current)。真实 published 五类作品（板卡/驱动/模型/工具/其他）；分类、服务端搜索、推荐/最新、换一批、加载更多；详情返回保留筛选与滚动 |
| `#/wiki` | 资源库首页 | 保留页眉、非空分类卡片（卡内纯文本资料预览）及最近更新。整卡进入分类，条目文字不可单独点；空分类不出卡且不占位；官方数据只读 `NAV_DATA`。 |
| `#/wiki?cat=<id>` | 分类内阅读 | 目录只列本类资料，进入即显示首条正文。点目录项切换资料，可用 `&item=<资料 ID>` 分享或恢复所选条目；空分类显示「暂无资料」。[路由与复测](../docs/contracts/wiki-rebuild.md#category-pages) |
| `#/search` | 全站搜索结果 | `q` 为关键词；资料来源可带 `first=official` 保持资料优先，`group=official/works` 用于显式单组筛选 |
| `#/k/<id>` | 官方资料详情 | 来自 `data/links.js` 的标题/摘要/标签/真实下载链接与资料包 |
| `#/p/<post_id>` | 内容详情 | 类型详情 + 平铺评论；获批可评论；管理员可隐藏/精选 |
| `#/u/<user_id>` | 成员公开主页 | 头像 + 昵称 + 已获批 + 方向 + 简介 + 作品主页 + 公开作品；**绝不显示真名/学号/邮箱** |
| `#/me` | 我的主页入口 | 已获批 → `replaceState` 到 `#/u/<自己 id>`；未获批 → `#/status`；不留 `#/me` 历史项 |
| `#/status` | 入社申请 | 按 `profiles.status` 展示 pending/rejected/disabled/deleting；pending/rejected 可更新或重交；approved 直接跳本人主页 |
| `#/admin` | 管理台（独立入口） | 仅管理员（`app_metadata.role`）；看板 + 账号审批 / 内容管理 / 举报申诉；`?tab=...` 深链 |
| `#/me/new/<type>` | 新建内容 | 七类型表单（board/driver/model/tool/other/route/site），保存草稿（PostgREST RLS 列） |
| `#/me/edit/<post_id>` | 编辑内容 | 草稿走 PATCH 列；已发布走 post-update-published |
| `#/me/profile` | 我的资料 | 更新 nickname/bio/direction/homepage（**不走 account-apply**） |
| `#/login` · `#/register` | 登录 / 注册并申请 | 真实 Supabase Auth；无自助找回，联系管理员人工重置 |
| `#/browse/<type>` · `#/featured` | 旧链接兼容 | 规范化重定向到 `#/explore`（带 `cat`/`view`），不保留第二套浏览 UI |

顶栏品牌返回首页，另有资源库/社区导航、搜索、主题、发布和账号入口。作品广场与资源库共用顶栏搜索；结果页保留一个输入框。资料与作品的显示顺序随发起页切换，旧搜索深链与显式单组过滤继续可用。[搜索与导航契约](../docs/contracts/shell-search.md#unified-search)

已登录：我的主页（管理员多「管理台」）/ 退出；未获批为「入社申请」+ 退出；未登录：登录 / 注册、注册并申请、浏览公开内容。没有演示身份切换。

状态行为：`pending` 显示待审批、可更新；`rejected` 可重新提交；`approved` 不单独成页（`replaceState` 到本人主页，发布即公开、无预审，管理员可事后隐藏）；`disabled`/`deleting` 只给状态说明。注册字段（契约 §10.2）：`email`/`password`/`nickname`/`real_name`/`student_id`/`apply_note`/`contact`；真名/学号仅经 `account-apply` 提交，不写 localStorage、不写日志。

## 3. 文件清单

```
community/
├── index.html              页面骨架 + meta CSP + file:// 闸门 + 本地资源引用（?v 见 maintenance §D）
├── config.js               公开配置（按 hostname 判定 dev/prod，两环境均 sb_publishable_ key）
├── config.example.js       配置示例（占位符，静态 D5 断言）
├── README.md               本文件
├── assets/
│   ├── css/                17 段样式（link 顺序 = 级联顺序，勿调换；段清单/主属模块见 app-modules §7.1）
│   ├── api.js              supabase 客户端 + 统一 functions.invoke 封装 + 错误码映射 + 显式列/分页 RPC
│   ├── app.js              入口 main：启动 + 路由表装配 + 钩子注入 + 鉴权事件（不含视图函数）
│   └── js/v<N>/            16 个模块：base / row / markdown / upload / stores / core / account / explore /
│                           wiki / theme / search / media / detail / profile / publish / admin（清单与依赖见 app-modules §1/§3）
├── vendor/                 固定版 supabase-js-2.119.2.min.js + LICENSE + README + SHA256SUMS
└── tests/                  static_checks.py / browser_stub_probe.mjs / browser_probe.mjs / edge_harness.mjs
                            + 6 个专用探针（清单与分工见 app-modules §8）
```

模块之间只允许白名单内的同目录相对 import（`./<name>.js`）；禁止 view→view、core→view、模块→main、动态 `import()`；`core.state` 是唯一跨模块单例。完整清单见 [app-modules.md](../docs/contracts/app-modules.md)。

## 4. 本地预览（会连接真实 dev）

`file://` 只显示闸门说明。从仓库根启动本地静态服务器：

```powershell
python -m http.server 8123 --bind 127.0.0.1 --directory .
# 浏览器打开 http://127.0.0.1:8123/community/
```

- `COMMUNITY_ALLOWED_ORIGINS` 显式包含 `http://127.0.0.1:8123` 与 `http://localhost:8123`；后端不隐式允许其他 loopback 端口/HTTP origin。生产 Pages origin 为 `https://ww2186874-cyber.github.io`。
- 页面连接真实 dev Auth/Edge；不要用真实个人姓名/学号做测试；Confirm email 由用户关闭。
- 浏览器缓存旧 `config.js` 时强刷；本地静态服务不保证缓存。

## 5. 自测（频次按 [maintenance §C](../docs/contracts/maintenance.md) 验证分层）

- **L0 每轮**：`python "community\tests\static_checks.py"`（538 项，项数以脚本输出为准；含 16 模块 `node --check`、CSP/本地资源/无 innerHTML/敏感模式、显式列与分页口径、S96-1…5 结构断言等）。
- **L1 按需 / L2 完整回归**：`node "community\tests\browser_stub_probe.mjs"`（canonical stub，假会话与受控请求，计数/耗时见 [maintenance §C](../docs/contracts/maintenance.md)；顶栏搜索的组词、Tab 焦点及关闭请求见[弹层验收步骤](../docs/contracts/shell-search.md#search-panel-handoff)）；`node "community\tests\browser_probe.mjs"`（真页面匿名 1440/360/file:// 闸门）+ 6 个专用探针。L2 触发条件见 maintenance §C（共享/核心模块改动、每 3 轮检查点、push/上线前强制）。
- 探针统一支持 `DC_DEBUG_URL`（复用已开浏览器）与 `DC_LOCAL_ORIGIN`（默认 `http://127.0.0.1:8123`）；stub 探针阻断真实 `api.js` 并注入 `window.CommunityApi`，未覆盖的 `Api` 成员记入 `window.__missingApi` 并判失败（防 stub 面漂移）。禁止手工固定共享 profile/调试端口；启停一律走 `edge_harness.mjs`（mkdtemp 唯一 profile + 随机端口 + 精确 PID 清理）。
- 探针截图写入 `%TEMP%\dc-community-shots`（**不入库**）。逐轮结果见 [maintenance-log.md](../docs/contracts/maintenance-log.md) 与 [changelog](../docs/contracts/member-community-changelog.md)；断言条数以脚本输出为准，不在本文件写死。

## 6. 字段、读写路径与历史口径

- `details` 键以**已部署的 RPC 白名单 + 契约 §7.7** 为唯一权威；`version`/`test_status`/`chip`/`env`/`refs` 等不是后端接受的键（会被 `VALIDATION_FAILED` 拒），需要新键必须由契约 owner 同轮改契约 + 迁移 + Edge 后再前端跟进。
- 写路径：草稿创建/编辑 = PostgREST RLS 允许列（insert 含 `status:'draft'`；update 仅 `title/summary/details` 且 `status=eq.draft`）；发布/撤回 = `post-mutation`；已发布编辑 = `post-update-published`；评论 = `comment-create`；管理 = `admin-moderate`（reason 必填）；公开资料 = `PATCH profiles` 仅 nickname/bio/direction/homepage_url。
- 公开读（S94/0027 起）：列表/计数/搜索走服务端分页 RPC（`posts_list_published` / `posts_counts_published` / `posts_list_mine` / `posts_counts_mine` 等，返回 `{rows, has_more, cursor}`）；计数矩阵按「状态∩类型」，与已加载行数无关。数字位置用服务端计数矩阵（0027 的 `posts_counts_*`，0 也显示真实 0）。
- 历史口径：v5 的「显式列 + 嵌入 `comments(id)` + `contains` 标签筛选」与 `comments(count)` 不可用结论、C1–C9 联调用例见 changelog/maintenance-log 与 git 历史，不再是现行实现。

## 7. 安全与可访问性实现要点

- 所有用户/管理员文本经 `textContent` / 安全 DOM 组装，**无 `innerHTML` 拼接**（静态检查扫描）。
- meta CSP：`default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: <prod/dev OSS 域名>; font-src 'self'; connect-src 'self' <prod/dev Supabase 项目域> <prod/dev OSS 域名>; form-action 'self'; base-uri 'none'; object-src 'none'`——`img-src`/`connect-src` 精确列 dev 与 prod 的项目域和 OSS 桶（S92 起，静态 D6/D6b/S92-3 锁定）。**不含 `frame-ancestors`**（meta 无效，点击劫持防护缺失为契约残余风险 L15）。无 inline script/style。
- 输入框 16px（防 iOS 缩放）、`autocomplete`、可见焦点（`:focus-visible` 红色描边）、原生 `<dialog>` 的 Esc 关闭与焦点归还、`prefers-reduced-motion` 降级、360/1440 无横向溢出。
- 私密字段（真名/学号/备注/联系方式）只经 `account-apply`；本人资料读取用显式列（`profiles`: `id,status,nickname,created_at`；`profile_private`: `user_id,real_name,student_id,apply_note,contact`），**无 `select=*`**；管理端不展示邮箱。
- 公开主页只走 `getPublicProfile` + 服务端分页 `listPublishedPage({authorId})` 与计数矩阵：不请求 `profile_private`、不读管理员数据；缺省字段整块不渲染；不可访问统一措辞。
- 资源库官方资料只读 `window.NAV_DATA` 并原样输出真实链接；成员作品才走 `posts` 与 `#/p`。探索/资源库无演示图片或占位假数据。
- 统一错误处理：16 个错误码友好文案 + `request_id` 透出；会话过期（401）自动登出并跳登录；网络异常给重试提示；不暴露内部栈。

## 8. 已知限制

- 第一版无 SMTP：无邮件验证、无自助找回密码；UI 写明联系管理员人工重置。Confirm email 已由用户关闭；若重开，`signUp` 可能不返回会话，前端提示先登录，不伪造成功。
- 点击劫持防护缺失（meta CSP 无法设 `frame-ancestors`，Pages 无响应头），契约记录的残余风险。
- 视觉与交互手感由用户人工验收；本 README 不声称审美通过。资源库分类导航适配 360 宽度桌面浏览器的移动视口。
- 列表分页（S94 起）：`#/explore` 和成员主页的作品列表均为「首屏一页 + 加载更多」，每页由 RPC 内夹紧（公开 ≤50、本人 ≤100）；万级数据下的延迟未实测。
- 列表评论数由服务端计数矩阵给出（状态∩类型），不靠嵌入 `comments(id)` 行数（项目未开启 PostgREST `db-aggregates`）。
- 探针 stub 只证明调用次数、渲染时序与状态保持，不是真实网络耗时；用户实测首次加载「有所改善」但约一秒多且未精确计时，仍受单次跨境 RTT 影响。
- `data/links.js` 的 `lab` / `ai` / `software-network` / `collections` 分类当前为空。首页仍提供入口，分类页显示真实空态，可随策展进度补充资料。
