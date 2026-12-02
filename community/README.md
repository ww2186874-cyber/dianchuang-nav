# 电创导航 · 成员社区（新版界面 + 真实数据）

本目录是成员社区的独立前端，与正式导航首页完全隔离。界面已按 `previews/06`、`07`、`08` 整体换版：**产品式首页 + 卡片探索 + 目录式资源库 + 公开主页 + 详情 + 成员中心**，数据全部来自真实 Supabase（RLS 过滤后的 published 内容）与根站 `data/links.js`（只读）。**演示数据、演示身份、原型 SVG 一律不进入本目录**；附件上传与 OSS 已上线（私有桶直传 + 签名下载；图片/PDF/ZIP/STL·SCAD·3MF/HTML 工具按类型白名单校验，头像另有压缩链路），不再只有仓库链接。

依据：[member-community.md](../docs/contracts/member-community.md)（契约版本随该索引版本行，不在此硬编码）；前端模块结构、依赖方向、state 归属与版本协议见 [app-modules.md](../docs/contracts/app-modules.md)。本目录前端 owner 为 `community-ui`；契约与共享集成 owner 为 DeepSeek `community-integration`。

> 版本口径：本文件出现的具体 `?v=7/8/9/10…` 都是**当轮历史记录**；社区资源当前值一律以 [maintenance §D](../docs/contracts/maintenance.md) 为准，不在本文件写死。

## 1. 重要边界（先读）

- **需要 HTTPS**：社区涉及 Auth 会话与跨域请求，必须在 HTTPS（或 `http://localhost` 调试）下运行。直接双击 `community/index.html`（`file://`）只会显示「社区需 HTTPS」的友好说明，**不承诺可用**（契约 D11 / §4.4）。正式导航首页仍支持 `file://`，不受影响。
- **公开配置已填**：`config.js` 已填入真实 Supabase Project URL 与 publishable key（仅公开信息）；页面可进入真实 Auth 流程。未配置时仍会显示横幅并禁用按钮，不会伪造成功。
- **已连接 dev 并完成联调**：0013/003、0014/004 已在 dev 真实执行（契约 E-04/E-07）；Edge 函数当前 **20 个**（S100 新增 4 个举报/申诉函数）（清单与最近部署记录见 [maintenance §B/§F](../docs/contracts/maintenance.md)，不在本文件写死）。A、C 已批准，B 已拒绝（用户管理员操作；A/C 公开 `profiles.status=approved`，B 仅用户确认 rejected）。D 为虚构 pending 账号，供用户测首次管理列表/详情；Alt+Tab 状态保持已人工验收。
- **无构建 / 无 npm / 无运行时 CDN**：只引用本地 `vendor/` 固定版 supabase-js 与本地 CSS/JS；字体/logo 复用根 `assets/` 的相对路径（只读，不改根资产）。
- **官方资料只读复用**：资源库的器件手册、在线工具、课业传承直接读取根站 `data/links.js` 的 `window.NAV_DATA`（`community/index.html` 中以 `../data/links.js?v=N` 引入），不复制快照、不回写；成员路线/站点才是社区 posts。
- **安全边界在后端**：前端的路由 guard、管理员判断只是引导；真正的权限判定由 Edge 函数与数据库 RLS/事务实时完成。前端无任何提权入口。

## 2. 页面与路由（hash SPA）

| 路由 | 页面 | 说明 |
| --- | --- | --- |
| `#/` | 首页（06 产品式） | 真实成员作品卡（`listPublishedPage`，首屏取 3 张）+ 四入口；数据走服务端分页 RPC（0027） |
| `#/explore` | 社区探索（07 卡片流） | 真实 published 的五类作品（板卡/驱动/模型/工具/其他）；分类、服务端搜索、推荐/最新、换一批、加载更多；详情返回保留筛选与滚动 |
| `#/wiki` | 资源库（08 目录式） | 左侧目录：总览 / 学习路线（成员）/ 器件与手册 / 工具与站点 / 课业传承；官方资料读 `NAV_DATA`，成员条目走 posts |
| `#/k/<id>` | 官方资料详情 | 来自 `data/links.js` 的标题/摘要/标签/真实下载链接与资料包 |
| `#/p/<post_id>` | 内容详情 | 新版排版：类型详情 + 平铺评论；获批可评论；管理员可隐藏/精选 |
| `#/u/<user_id>` | 成员公开主页 | 开放头部（首字母头像占位 + 昵称 + 已获批 + 方向 + 简介 + 作品主页）+ 公开作品列表；**绝不显示真名/学号/邮箱** |
| `#/me` | 我的主页（入口） | 已获批 → `replaceState` 到 `#/u/<自己 id>`（公开主页 + 内容管理 tab）；未获批 → `replaceState` 到 `#/status`；不留 `#/me` 历史项 |
| `#/status` | 入社申请 | 按 `profiles.status` 展示 pending/rejected/disabled/deleting；pending/rejected 可更新或重交；**approved 直接跳本人主页**（不单独成页） |
| `#/admin` | 管理台（独立入口） | 仅管理员（`app_metadata.role`）；看板 + 账号审批 / 内容管理；`?tab=accounts|content` 深链 |
| `#/me/new/<type>` | 新建内容 | 七类型表单（board/driver/model/tool/other/route/site），保存草稿（PostgREST RLS 列） |
| `#/me/edit/<post_id>` | 编辑内容 | 草稿走 PATCH 列；已发布走 post-update-published |
| `#/me/profile` | 我的资料 | 独立表单更新 nickname/bio/direction/homepage（**不走 account-apply**） |
| `#/login` · `#/register` | 登录 / 注册并申请 | 真实 Supabase Auth；无自助找回，联系管理员人工重置 |
| `#/browse/<type>` · `#/featured` | 旧链接兼容 | 规范化重定向到 `#/explore`（后者带 `cat`/`view`），不保留第二套浏览 UI |

顶栏统一为：品牌（回 `#/`）+ **首页 / 作品 / 资源** + **发布内容** + **真实头像菜单**——已登录：我的主页（管理员多一项「管理台」）/ 退出登录，未获批为「入社申请」+ 退出登录；未登录：我的主页（引导登录）/ 登录 / 注册、注册并申请、浏览公开内容。没有演示身份切换，也没有旧「入口 / 社区精选 / 浏览 / 我的内容 / 我的状态 / 退出」导航。

状态行为：
- `pending`：显示待审批，可更新申请（重新提交回 pending）。
- `rejected`：显示未通过，可重新提交。
- `approved`：`#/status` 不再单独成页——读取到 approved 后 `history.replaceState` 跳到本人主页 `#/u/<自己 id>` 并渲染本人主页（含编辑资料 / 发布 / 撤回 / 删除入口）；发布即公开、无预审，管理员可事后隐藏。
- `disabled` / `deleting`：只给状态说明，无表单。

注册字段（契约 §10.2）：`email` / `password` / `nickname` / `real_name` / `student_id` / `apply_note` / `contact`。真实姓名/学号必填，**仅经 `account-apply` 提交**，不写 localStorage、不写日志。

## 3. 文件清单

```
community/
├── index.html                 页面骨架 + meta CSP + 静态 file:// 闸门 + 本地资源引用（共用 ?v=N，当前取值见 [maintenance §D](../docs/contracts/maintenance.md)，本文件不写死）
├── config.js                  公开配置（按 hostname 判定 dev/prod；两环境均为 sb_publishable_ 公开 key）
├── config.example.js          配置示例与说明
├── README.md                  本文件
├── assets/
│   ├── css/                   社区样式，按域分段（**link 顺序 = 级联顺序，勿调换**；段清单权威见 static_checks 的 CSS_SEGMENTS）：
│   │   ├── base.css           :root token / reset / 应用骨架 / 顶栏 / 页脚 / 通用按钮
│   │   ├── home.css           首页 hero / 分区 / 四入口 / 作品卡
│   │   ├── explore.css        探索页壳 / 搜索 / 筛选 / 卡片 / 骨架 / 空态
│   │   ├── detail.css         详情页正文 / 侧栏 / 评论
│   │   ├── wiki.css           资源库目录 / 索引行 / 工具卡 / 站点行 / 资料详情
│   │   ├── profile-base.css   成员主页与我的主页基础块
│   │   ├── base-components.css 通用页头 / 白卡 / 横幅 / 徽章 / 表单基件
│   │   ├── upload-avatar.css  附件直传 / 头像编辑 / 错误·空·加载态
│   │   ├── status-apply.css   入社申请页
│   │   ├── admin-base.css     管理台列表基件 + 通用 tabs / 帖列表
│   │   ├── dialog-toast.css   对话框 / Toast / 环境闸门
│   │   ├── responsive.css     全站断点（≥1600 / ≥2200 / ≤1599 / ≤1100 / ≤900 + reduced-motion）
│   │   ├── profile-overrides.css 我的主页重排 + 白卡底座覆盖
│   │   ├── publish.css        发布类型弹窗 + 成员作品表单
│   │   ├── media-viewer.css   图集 / Lightbox / 列表封面 / teaser
│   │   ├── member.css         成员主页（单卡四块 / 类型 tabs / 状态 segmented / 资源分享）
│   │   └── admin.css          管理台（看板 / 筛选 / 行 / 骨架 / ≤700 断点）
│   ├── api.js                 supabase 客户端 + 统一 functions.invoke 封装 + 错误码映射 + 显式列/分页 RPC
│   ├── app.js                 入口 main：启动 + 路由表装配 + 钩子注入 + 鉴权事件（不含视图函数）
│   └── js/v<N>/               12 个前端模块（S96 拆分，目录版本必须与 index 的 ?v=N 同值）：
│       ├── base.js            常量 + DOM/格式化助手 + 共享 UI 组件（无依赖叶子）
│       ├── upload.js          校验/压缩/直传/签名/头像节点/在途上传
│       ├── stores.js          探索与资源库缓存、seed/滚动记忆、data/links.js 读取
│       ├── core.js            toast/表单/导航/会话/state 单例/对话框/路由/guard（不 import 视图）
│       ├── account.js         首页、登录、注册并申请、本人状态页
│       ├── explore.js         探索页取数/卡片/筛选/换一批/加载更多
│       ├── wiki.js            资源库目录与官方资料详情
│       ├── media.js           图集/lightbox/只读附件/下载/头像编辑器
│       ├── detail.js          内容详情、路线详情、评论、工具深链
│       ├── profile.js         公开主页/我的主页/资料编辑
│       ├── publish.js         图片与附件入口、内容表单、新建/编辑页
│       └── admin.js           管理台（看板/账号审批/内容管理/自定义下拉）
├── vendor/
│   ├── supabase-js-2.119.2.min.js   固定版 UMD（运行时不走 CDN）
│   ├── LICENSE.supabase-js.txt      MIT 许可原文
│   ├── README.md                    来源/版本/SHA256/升级规则
│   └── SHA256SUMS.txt               校验清单
└── tests/
    ├── static_checks.py       静态契约（CSP/敏感模式/字段口径/版本与结构 S96-1…5/S100-1…7；项数以脚本输出为准）
    ├── edge_harness.mjs       唯一 Edge 启停器（mkdtemp 唯一 profile + 随机空闲端口 + 精确 PID 清理）
    ├── browser_stub_probe.mjs canonical 全链路 fetch-stub 探针（360 断言；不连接真实云）
    ├── browser_probe.mjs      真页面匿名探针（1440/360/console/file:// 闸门/guard）
    ├── admin_no_refetch_probe.mjs       管理台审批成功后静默重取（不闪骨架）+ 计数/空态收敛
    ├── admin_parallel_cache_probe.mjs   管理台取数时序（先鉴权后取数/列表与看板同拍）、详情缓存、刷新失败、guard
    ├── auth_visibility_probe.mjs        同用户鉴权事件不重渲染（dialog/焦点/hash 保持）、SIGNED_OUT 才重置
    ├── status_optimization_probe.mjs    状态页 profile/private 并行 + private 失败安全
    ├── status_approved_ignores_private_probe.mjs  approved 忽略 private 结果并跳本人主页
    └── account_apply_error_once_probe.mjs  注册成功但申请失败的错误只展示一次（不残留、不重复提交）
```

模块之间只允许白名单内的同目录相对 import（`./<name>.js`），禁止 view→view、core→view、模块→main、动态 `import()`；`core.state` 是唯一跨模块单例，其余状态归模块私有。完整清单见 [app-modules.md](../docs/contracts/app-modules.md)。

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

脚本检查项以脚本输出为准：`node --check` 语法检查（13 个模块走 `--input-type=module`）、CSP/本地资源/无 innerHTML、显式列与分页口径、错误码、公开配置与敏感信息扫描，以及 **S96-1…5 拆分结构断言**（import DAG 无环 + base 叶子、允许边白名单、版本目录与 `?v` 同值、导出名唯一 + `state` 只在 core、顶层副作用只在 main）。**通过数与总数以脚本输出为准**；当前资源版本见 [maintenance §D](../docs/contracts/maintenance.md)，逐轮自测结果见 [maintenance-log.md](../docs/contracts/maintenance-log.md)（本文件不复述数字）。

内容切片全链路 stub 探针（**不连接真实云**，fetch 被拦截 + 假会话）：

```powershell
node "community\tests\browser_stub_probe.mjs"
```

canonical 探针：断言条数以脚本输出为准（通过时 console/exception 为空），覆盖 首页（hero/四入口/真实作品卡/1440 无溢出）、探索（五类作品卡/分类 chip/服务端搜索/换一批/加载更多/旧 browse·featured 规范化/详情返回保留状态）、顶栏（首页·作品·资源 + 发布内容 + 头像菜单开合与 Esc）、资源库（五目录/成员路线链 `#/p/`、官方链 `#/k/`、官方资料真实外链、2550 无溢出）、详情（https 链接、评论本地追加/自删）、公开主页与本人主页（计数矩阵/隐藏与草稿不出现/空态/统一不可用/三档宽度）、成员中心发布撤回编辑、资料编辑、admin guard、管理员看板/tabs/内容管理 hide·feature/restore/批量、reduced-motion、键盘焦点与 frame 三档。逐轮明细见 [changelog](../docs/contracts/member-community-changelog.md) 与 [maintenance-log](../docs/contracts/maintenance-log.md)。

真实浏览器探针（需本机 Edge 与 Node ≥ 21，无 npm；默认自起自清）：

```powershell
# 1. 从仓库根启动本地静态服务器（见第 4 节）
# 2. 直接用 harness 跑探针：每轮 mkdtemp 唯一 profile + 随机空闲调试端口，结束精确清理
node "community\tests\browser_stub_probe.mjs"          # canonical，347 断言
node "community\tests\browser_probe.mjs"                # 真页面匿名（1440/360/file:// 闸门）
node "community\tests\admin_no_refetch_probe.mjs"       # 管理台审批：静默重取、不闪骨架
node "community\tests\admin_parallel_cache_probe.mjs"   # 管理台取数时序/详情缓存/刷新失败/guard
node "community\tests\auth_visibility_probe.mjs"        # 同用户鉴权事件不重渲染
node "community\tests\status_optimization_probe.mjs"    # 状态页 profile/private 并行 + 失败安全
node "community\tests\status_approved_ignores_private_probe.mjs"  # approved 跳本人主页
node "community\tests\account_apply_error_once_probe.mjs"         # 申请失败错误只展示一次
```

探针统一支持 `DC_DEBUG_URL`（复用已开浏览器）与 `DC_LOCAL_ORIGIN`（改本地服务地址，默认 `http://127.0.0.1:8123`）；stub 类探针会阻断真实 `api.js` 并注入 `window.CommunityApi`，未被 stub 覆盖的 `Api` 成员会被记进 `window.__missingApi` 并让探针失败（防 stub 面随调用面漂移）。**不要手工固定共享 profile 或固定调试端口**（会触发 Edge 单例转发，导致杀错/杀不掉）：复用已开浏览器时只传临时端口——`$env:DC_DEBUG_URL = "http://127.0.0.1:<本轮端口>"`。

- `community/tests/edge_harness.mjs` 是唯一的浏览器启停器：`mkdtemp` 唯一 profile、随机空闲端口、只按「命令行含本轮 profile 目录」精确清理，禁止 `/IM` 按名杀、禁止读取历史 `.pid`。
- 异常退出后的兜底：`node "community\tests\edge_harness.mjs" --kill`（只终止命令行含 `%TEMP%\dc-edge-` 的残留进程，不动目录）。
- 需要人肉看画面：`node "community\tests\edge_harness.mjs" --live` 会打印本轮 `debugUrl`/`profile`，Ctrl+C 时清理。

探针截图保存到系统临时目录（`%TEMP%\dc-community-shots`，**不入库**）。`browser_probe.mjs` 在导航前会先清掉该 origin 的 localStorage/sessionStorage（避免上一轮 stub 假会话在真实视角下刷出 401）。当前已配置页面探针通过：1440/360 无横向溢出、配置横幅隐藏、注册/登录按钮可用、匿名 `#/status`/`#/admin` guard 正常、`file://` 闸门正常、console 无社区页面错误。**不代表真实注册/审批业务通过。**

专用探针（各自钉一个行为契约，口径与实现同步，细节见 [app-modules.md](../docs/contracts/app-modules.md) §8）：
- `admin_no_refetch_probe.mjs`：管理台 列表→详情→批准。断言审批成功后**静默重取**（`admin-read` 共 3 次：初始列表 / 详情 / 审批后重取）、重取期间不闪骨架、行回到空态「当前没有待审批的申请」、看板与 tab 计数收敛到 0、dialog 关闭。文件名沿用历史（S83 前是「不重取」口径）。
- `admin_parallel_cache_probe.mjs`：管理台取数时序。断言先 `getMyProfile` 鉴权、通过后列表与看板同拍发起；详情按 `user_id` 缓存（重复打开 0 新增）；刷新失败落错误块 + 「重试」且按钮解锁；profile 失败与列表失败各自落位；非管理员不发任何管理请求。文件名沿用历史（原断言为「初始并行」）。
- `status_optimization_probe.mjs`：注册申请→pending；首次 profile/private 同刻启动（并行）、private 失败时不渲染表单且有「重试读取」、恢复后表单回来。
- `status_approved_ignores_private_probe.mjs`：approved 时 private 仍只读一次但结果被忽略——`history.replaceState` 跳到本人主页 `#/u/<自己 id>`，无 `#status-realname` 表单、无「无法读取已保存」错误、旧「账号已获批」文案不再出现。
- `auth_visibility_probe.mjs`：管理页已加载列表/详情 dialog 后，触发同用户 `SIGNED_IN`、`TOKEN_REFRESHED`、`INITIAL_SESSION`、`USER_UPDATED` 与 `focus`、`visibilitychange`；断言 `admin-read` 次数、行、详情、dialog、焦点、hash 与页面节点全部不变；真正 `SIGNED_OUT` 才关闭 dialog、跳 `#/login`。
- `account_apply_error_once_probe.mjs`：注册成功但 `account-apply` 失败 → 错误块展示一次；离开再回来不再残留；`account-apply` 只提交一次（`onRouteReset` 死钩子删除后的生命周期契约）。

真实 C 测试成员已由用户批准（公开 `profiles.status=approved`）；其 pending 阶段 profile/private 首调用时间差 **0.0–0.1 ms**，private 失败时无表单/有重试，恢复后预填回来。D（`联调测试D-v12ai6`）为新的 pending 测试成员，供用户测首次管理列表/详情；测试密码未保留。**普通首次云端加载耗时未实测、未宣称解决。**

Alt+Tab 根因（已修）：supabase-js 2.119.2 在页面重新可见时调用 `_recoverAndRefresh()`，对**未变化的有效会话也会广播 `SIGNED_IN`**；旧 app 对所有非 INITIAL_SESSION/TOKEN_REFRESHED 事件执行 `renderNav()+onRoute()`，把 `#/admin` 清空重渲染成“正在校验管理员状态…”。现在同用户事件只静默更新 session；只有真正登录/换用户/退出才重路由。**未缓存管理员权限**，后端每次仍重新鉴权。

首载与刷新口径（S83 管理台重构 / S94 服务端分页后）：
- 管理页**先鉴权后取数**：`getMyProfile()` 校验管理员通过后，才取列表（`admin_read account_history`）与看板计数（`adminDashboardCounts`），两者同一拍发起；profile 未 approved 或后端失败仍 guard，非 admin 不发任何管理请求。
- 详情按 `user_id` 仅内存缓存，首次仍请求，重复打开 0 新增；离开管理路由、退出/换用户时清空；详情在途请求复用。
- 手动刷新是 44px 图标按钮（`aria-label`/`title="刷新"`）：刷新失败清空列表并落错误块 + 「重试」（不保留旧行、不整屏 loading），按钮随之解锁。
- 审批成功后**静默重取**列表与看板（不清列表、不闪骨架），由服务端结果收敛行与计数——不做本地移除/本地改计数，避免与筛选、分页、`has_more` 漂移（口径见契约 §10.3 与 `admin_no_refetch_probe`）。
- 状态页首次登录并行 profile/private；pending/rejected 私密失败仍禁止提交；approved 忽略 private 结果、不显示 private 错误（仍会并行发起本人 private 自读，不渲染、不落地）。

## 5b. 内容切片字段口径与真实联调用例（v5）

**字段口径（重要）**：`details` 键以**已部署的 RPC 白名单 + 契约 §7.7** 为唯一权威；下表是 v5 轮的四类型口径（历史），`model` / `tool` / `other` 的键见迁移 0017/0020/0021 与契约 §7.7。任务口头提到的 `version/test_status/chip/env/refs` **不是后端接受的键**（加入会被 `VALIDATION_FAILED` 拒绝）。前端按白名单实现并做意图映射：

| 类型 | 必填 | 可选 | 意图映射 |
| --- | --- | --- | --- |
| board | `function_desc` | `main_chip`/`board_size`/`design_notes`/`repo_url`/`tags` | 主控芯片=main_chip |
| driver | `platform`、`features`、`repo_url`(本阶段 UI 必填) | `language`/`build_note`/`tags` | 芯片=platform；环境=build_note；无 ZIP 以仓库链接闭环 |
| route | `difficulty`、`stages` | `weeks`/`prereq`/`resource_urls`/`tags` | 参考链接=resource_urls；stages 可编辑列表 |
| site | `site_name`、`site_url`、`why` | `tags` | url=site_url；推荐理由=why |

若确需 `version/test_status` 等新键，须先由集成 owner 更新契约 + 0014 + validate.ts 并重新部署，前端再跟进；**本轮不擅自添加后端拒绝的键**。

> S94 起：公开列表/计数/搜索改走迁移 0027 的服务端分页 RPC（`posts_list_published` / `posts_counts_published` / `posts_list_mine` / `posts_counts_mine` 等，返回 `{rows, has_more, cursor}`，limit 在函数内夹紧）；上文「显式列 + 嵌入 `comments(id)` + `contains` 标签」是 v5 轮的历史实现口径，写入路径（PostgREST 列 / `post-mutation` / `post-update-published` / `comment-create` / `admin-moderate`）不变。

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

整体换版（`docs/contracts/prototype-integration.md` P2）：`#/` 06 产品式首页、`#/explore` 07 卡片探索、`#/wiki` 08 目录式资源库、`#/k/<id>` 官方资料详情、`#/p` 详情新版排版、`#/me` 本人主页（成员中心已并入主页），顶栏统一为「首页 / 作品 / 资源 + 发布内容 + 真实头像菜单」。所有页面只用真实 API 与 `data/links.js`；无演示数据、无演示身份、无原型 SVG、无伪造图片或评论数。公开主页（P1）沿用「开放头部 + 公开作品」，已融入同一套外壳。

- **数据来源**：`Api.getPublicProfile(id)`（显式列 `id,nickname,avatar_attachment_id,bio,direction,homepage_url,status`）+ 服务端分页 `Api.listPublishedPage({ authorId, types })` 与计数矩阵（`publishedTypeCounts` / `myPostCounts`）；owner 另走 `listMyPostsPage` 与 `getMyQuota`。不查 `profile_private`，不调用写接口。
- **显示规则**：昵称、方向、简介、公开作品主页「有则显示、无则整块不渲染」，不用占位文字填充；头像有上传能力（S89 起头像编辑器，压缩后直传），无图时用首字母占位、不伪造图片；作品只列 `published`（`hidden`/草稿由 RLS 排除，前端不放宽查询），显示类型、精选标记与真实 `published_at`；无作品给诚实空态；作品标题进入真实详情路由 `#/p/<post_id>`。
- **不可访问**：不存在 / 未获批 / 已停用统一显示「该成员主页不可访问」，不区分个体状态、不显示他人资料；只有本人账号额外多一条「我的状态」入口（该分支只有本人能触发，不泄露给他人）。
- **真实匿名 E2E（2026-11-26，整体换版后）**：`http://127.0.0.1:8123/community/`（headless Edge，未登录）31 项断言全过：首页作品卡数 = API 的 published 板卡+驱动数（2），探索卡片数同源一致、分类 chip 计数 1/1、路线与站点不混入；资源库成员路线 = API route（1）、工具与站点 = 官方 2 + 成员 1、官方资料页真实外链可达；详情渲染且评论数 = API（1）；公开主页、成员中心（匿名登录引导）正常；1440/2550 首页·探索·资源库均无横向溢出；console/exception/4xx 全空。
- **精确移植轮（2026-11-26，commit `d2e8c05`）**：以 `previews/06`、`07`、`08` 的最终 DOM/CSS 为视觉基线逐组件移植——06 全视口首页与四入口、07 最终卡片探索、08 左侧目录 + 右侧目录行、详情/公开主页/成员中心统一组件类；真实 Supabase 数据与 Auth/发布/评论/编辑/撤回/审批保留；列表查询补 `details` 列以渲染真实文字/代码封面。`community` 资源 `?v=8`。收尾实测：静态 106/106、stub 99 项全过（console/exception 0）；匿名冒烟 `#/`、`#/explore`、`#/wiki`、`#/me`（未登录引导）、任一真实 `#/p/<post_id>` 均正常，14 个 Supabase 请求全部 200、无 4xx，console/exception 为空，1440 与 2550 无横向溢出。
- **独立评审三项几何修复（2026-11-26，commit `809719a`；桌面匿名独立视觉复核通过）**：① 匿名 `#/me` 不再渲染无意义 tabs 与 `.me-panel`，gate 直接进入 `.container`——宽 860→**1056**、中心 614.5→**712.5**、顶部 283.44→**176.8**（与原型 1056 / 712.5 / 176.8 一致）；② 应用外壳改回原型流式规则（`.app` 块级、`.main` 不再 `flex:1`），wiki/me/profile 短页 footer 由 824.91→**760**（1440×900，与原型 760 一致），长页 footer 与 wiki sticky 未回退；③ 公开主页返回链保留可点但改为 absolute 定位，不再把 `.member-head` 撑低——`.profile-top` 75.8→**61.25**、`.member-head` 165.8→**151.25**（与原型直接打开主页一致），点击返回链仍到 `#/wiki`。`?v=9`；静态 109/109、stub 110 项全过；匿名真实冒烟 22 个 Supabase 请求全部 200、无 4xx/console/exception，1440/2550/360 无横向溢出。**桌面匿名独立视觉复核已通过**：三项修复均 PASS，首页/探索/资源库无回归，复核用例 console/exception/HTTP≥400/横向溢出均为 0。
- **P3 列表评论数（2026-11-27，`?v=10`）**：首页作品卡、探索卡、资源库成员路线/成员站点目录行、公开主页（路线/板子与驱动/网站推荐）统一显示真实的 `N 条评论`（0 也显示，不伪造）。数据来自公开列表查询嵌入的 `comments(id)` 行数，并显式带 `comments.status=eq.published` 只计公开评论；精确形状与「为什么不用 `comments(count)`」的真实报错见 `docs/contracts/prototype-integration.md` §3.2。列表只接受归一化后的 `comment_count`，绝不渲染嵌入原始对象。详情页评论仍走 `listComments`，不以列表计数替代真实评论列表。
- **未覆盖**：登录后的成员中心分栏与发布/评论/管理真实写操作（需用户账号）、≤900px 移动端观感、其他浏览器/DPR、生产 HTTPS/Pages、交互细节（hover、焦点归还、Esc、滚动等未逐项复核）；桌面匿名复核通过不等于用户人工审美验收，精确移植轮也未做逐像素视觉评审。P3 的评论提交/管理仍只有 stub 证据，评论数在登录态下对「自己的隐藏评论」不计入也未经真实登录验收。

## 6. 真实联调状态与剩余步骤

已完成（8–12 条是历史轮次记录，其中的 `?v` 数字见文首版本口径）：

1. **公开配置**：`config.js` 已填真实 Project URL + publishable key（仅公开；不回显 key）；`config.example.js` 保留占位。
2. **CSP 收紧**：不使用 `*.supabase.co` 通配；`img-src` / `connect-src` 显式放行 dev 与 prod 的 Supabase 项目域和两个 OSS 桶（S92 起，精确集合由静态 D6/D6b/S92-3 锁定）。
3. **后端就绪**：0013/003、0014/004 已在 dev 真实执行（契约 E-04/E-07）；Edge 函数当前 16 个（清单见 [maintenance §B](../docs/contracts/maintenance.md) 与 dev 现状记录）；`COMMUNITY_ALLOWED_ORIGINS` 含 Pages origin 与 127/localhost:8123。
4. **本地联调**：`http://127.0.0.1:8123/community/` 已由后台静态服务提供；浏览器探针 1440/360、注册/登录、匿名 guard、console 通过。
5. **真实注册/申请/审批**：Confirm email 已由用户关闭；A/B/C 均完成真实 signUp → account-apply；用户完成 A 批准、B 拒绝、C 批准。A/C 有公开 `profiles.status=approved` 证据；B 仅用户确认 rejected（rejected 不在公开 profiles，未独立证明）。A/B/C 均为明确虚构资料；测试密码未写入仓库/报告。
6. **管理台与状态页口径（S83/S96 后）**：审批成功后**静默重取**列表与看板（不清列表、不闪骨架，由服务端结果收敛行与计数），不做本地移除 + 本地改计数；手动刷新是图标按钮（`aria-label/title="刷新"`），失败落错误块 + 「重试」。状态页首次登录即并行 profile/private；private 失败不渲染表单并提供重试；approved 忽略 private 结果并跳本人主页。管理页**先鉴权后取数**；详情按 user_id 内存缓存。
7. **用户人工验收**：P3 后首次加载体验**有所改善**，但用户体感仍约一秒多、**未精确计时**；仍受单次跨境 RTT 影响。注册/管理员审批切片**用户当前接受**；C 已批准，D 保持 pending。
8. **P1 公开成员主页**：`#/u/<user_id>` 接入真实数据并改为 08 开放头部 + 公开作品列表（见 §5c）；静态 87/87、stub 69 项、真实匿名 E2E 18 项全过。
9. **整体换版（P2）**：`community` 资源 `?v=7`；首页/探索/资源库/资料详情/详情/公开主页/成员中心全部接入新版外壳与真实数据，旧 `#/browse`、`#/featured` 规范化重定向；静态 95/95、stub 85 项、真实匿名 E2E 31 项全过；console/exception/4xx 为空。
10. **按确认原型精确移植（P2.1，commit `d2e8c05`）**：以 06–08 最终 DOM/CSS 为基线逐组件移植首页/探索/资源库/详情/公开主页/成员中心，`?v=8`；静态 106/106、stub 99 项、匿名冒烟（`#/`、`#/explore`、`#/wiki`、`#/me` 未登录引导、真实详情）通过，1440/2550 无溢出、无 4xx/console/exception（见 §5c）。
11. **独立评审三项几何修复（commit `809719a`，桌面匿名独立视觉复核通过）**：匿名成员中心 gate 全宽/居中、短页 footer 回原型高度、公开主页头部不再被返回链撑高（见 §5c）；`?v=9`；静态 109/109、stub 110 项全过，匿名真实冒烟无 4xx/console/exception；桌面匿名复核无回归。
12. **P3 列表评论数（2026-11-27，未提交）**：四处列表显示真实评论数，查询形状 `comments(id)` 嵌入 + `comments.status=eq.published`（`?v=10`）；静态 113/113、stub 122 项全过（console/exception 0，exit 0）；匿名真实只读验证：`browser_probe.mjs` exit 0、console/exception 空，另测 7 个 `/rest/v1/posts` 响应全部 200，四处列表出现真实 `1 条评论` / `0 条评论`。真实 dev 实测 `comments(count)` 不可用：顶层聚合 400 `PGRST123`、嵌入聚合 401/`42501`，故未申请权限变更、未改 SQL/Edge。

仍需用户/后续完成：

1. **D 保持 pending，无需处理**：C 已批准；注册/管理员审批切片用户当前接受。本轮不再创建测试账号，不再要求批准 C/D。
2. **性能口径**：只记录“体验有所改善、未精确计时”；不宣称低于 1 秒、不宣称精确提速比例，也不把 stub 耗时当作真实提速。
3. **管理员入口视觉复查**：pending 账号的 `#/admin` 视觉 guard 尚未单独截图；直接函数 403 已证。
4. **可选状态用例**：reject 需要原因；成员可修改后重交回 pending；管理员已获批成员不能 reject（应走 disable，当前 UI 只暴露批准/拒绝，disable/enable 端点由后端支持但 UI 未提供）。
5. **Pages 部署**：本任务未部署 Pages、未提交；社区页面上线需另行按项目 Git 规则处理。
6. **P1 未覆盖项**：`pending`/`rejected`/`disabled` 的本人视角需要真实账号登录才能验；≤900px 移动端未设计。
7. **整体换版未覆盖项**：登录态下的成员中心分栏、发布/编辑/撤回、评论提交、管理台 hide/feature/restore 尚未做真实登录验收（stub 覆盖）；列表分页已由 S94（迁移 0027 + 服务端 RPC）落地，但万级数据延迟未实测；资源库的「学习路线」栏目只呈现成员路线；`data/links.js` 的 `learning` 分类（当前条目为空）未单独呈现。
8. **P3 评论数未覆盖项**：登录态下评论提交/删除与管理 hide/restore 仍是 stub 证据；「自己的隐藏评论不计入公开计数」由服务端计数矩阵（状态∩类型）与 `comments.status=eq.published` 口径保证，但未经真实登录验收；≤900px 移动端与人工视觉验收均未做。计数来自 RPC 后不再随可见评论行放大响应体（S94 起）。

测试用例草案：

| # | 操作 | 预期 | 证据 |
| --- | --- | --- | --- |
| T1 | 虚构成员注册+提交申请 | 返回 pending；状态页显示待审批 | A/B/C 真实通过 |
| T2 | 管理员登录 `#/admin` | 只显示待审批列表；匿名/非管理员只看到 guard | 匿名 guard 已过；pending 直接调用 403；A/B/C 已完成 |
| T3 | 打开申请详情 | 白名单含真名/学号/备注/联系方式；不含邮箱 | A/B/C 用户已操作 |
| T4 | 批准 A / C | 成员 approved；列表更新；审计成功 | A/C 已批准（public profile approved） |
| T5 | 拒绝 B（需要原因） | 成员 rejected，可修改重交 | B 已通过（用户操作） |
| T6 | 审批成功后列表与看板一致 | 静默重取列表 + 看板（不闪骨架、不清列表），行与计数由服务端收敛；不本地移除/不本地改计数 | `admin_no_refetch_probe` 通过（3 次 admin-read、骨架 0 次） |
| T7 | private 失败安全 | 不渲染表单、给重试；不覆盖旧备注/联系方式 | C 真实 + stub 探针通过 |
| T8 | 管理首载/详情/刷新 | 先鉴权后取数（列表与看板同拍）；详情二次 0 请求；刷新失败落错误块 + 重试 | `admin_parallel_cache_probe` 通过 |
| T9 | 匿名看列表评论数 | 四处列表显示真实 `N 条评论`；隐藏评论不计入；请求 200 | 匿名只读验证：7 个 `/rest/v1/posts` 全 200，页面出现真实 `1 条评论` / `0 条评论`；隐藏评论口径仅 stub 覆盖 |

不得用真实姓名/学号；不得在 Confirm email 开启时创建无法登录的测试账号。

## 7. 安全与可访问性实现要点

- 所有用户/管理员文本经 `textContent` / 安全 DOM 组装，**无 `innerHTML` 拼接**（静态检查会扫描）。
- meta CSP：`default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: <prod/dev OSS 域名>; font-src 'self'; connect-src 'self' <prod/dev Supabase 项目域> <prod/dev OSS 域名>; form-action 'self'; base-uri 'none'; object-src 'none'`——`img-src`/`connect-src` 必须同时列 dev 与 prod 的项目域和 OSS 桶（S92 起，精确集合由静态 D6/D6b/S92-3 锁定，实现见 `community/index.html` 与 `community/tool-run.html`）。**不含 `frame-ancestors`**（meta 无效，不承诺点击劫持防护，契约 L15）。无 inline script/style。
- 输入框 16px（防 iOS 缩放）、`autocomplete`、可见焦点（`:focus-visible` 红色描边）、原生 `<dialog>` 的 Esc 关闭与焦点归还、`prefers-reduced-motion` 降级、360/1440 无横向溢出。
- 私密字段（真名/学号/备注/联系方式）只经 `account-apply` 提交；本人资料读取用显式列（`profiles`: `id,status,nickname,created_at`；`profile_private`: `user_id,real_name,student_id,apply_note,contact`），**无 `select=*`**。管理端不展示邮箱。
- 公开成员主页（`#/u/<user_id>`）只走 `getPublicProfile` + 服务端分页 `listPublishedPage({authorId})` 与计数矩阵：不请求 `profile_private`、不读管理员数据、无演示身份切换；昵称/方向/简介/主页链接缺省时整块不渲染，不可访问时统一措辞，不区分「不存在 / 未获批 / 已停用」。
- 资源库官方资料：只读 `window.NAV_DATA`（`data/links.js`）并原样输出真实链接，不复制快照、不回写；成员路线/站点才走 `posts` 与 `#/p`。
- 探索/资源库没有任何演示图片或占位假数据：卡片封面由真实 `details` 字段（`main_chip`/`platform`/`language`/`board_size`/`features`/`tags`）生成，无图即无图。
- 统一错误处理：16 个错误码友好文案 + `request_id` 透出；会话过期（401）自动登出并跳登录；网络异常给重试提示；不暴露内部栈。

## 8. 已知限制

- 第一版无 SMTP：无邮件验证、无自助找回密码；UI 写明联系管理员人工重置。
- Confirm email 已由用户关闭；A/B/C 真实 signUp 均返回会话并完成 account-apply。若未来重新开启，`signUp` 可能不返回会话，前端会提示先登录，不伪造申请成功。
- A、C 已由用户批准（公开 `profiles.status=approved`），B 已由用户拒绝（仅用户确认）；D 保持 pending，无需处理。注册/管理员审批切片用户当前接受；v3 Alt+Tab 状态保持已人工验收，v4 保留该修复。
- P3 状态页首次登录即并行 profile/private；pending/rejected 私密失败仍禁止提交；approved 会并行发起本人 private 自读但忽略其结果、不显示错误、不写入任何持久存储。
- 探针的 stub 只证明调用次数、渲染时序与状态保持（不是真实网络耗时）；用户实测首次加载“有所改善”，但约一秒多且未精确计时，仍受单次跨境 RTT 影响；README 不宣称低于 1 秒或精确提速比例。
- 点击劫持防护缺失（meta CSP 无法设 `frame-ancestors`，Pages 无响应头），为契约记录的残余风险。
- 列表评论数由服务端计数矩阵给出（0027 的 `posts_counts_*` RPC，状态∩类型；0 也显示真实 0，不伪造）：不再靠嵌入 `comments(id)` 行数（项目未开启 PostgREST `db-aggregates`，顶层聚合 400 `PGRST123`，且 `anon` 对 `comments` 只有列级授权）。计数与已加载行数无关，列表只加载首屏一页 + 「加载更多」。
- 视觉与交互手感由用户人工验收；本 README 不声称审美通过。
- 精确移植轮（`d2e8c05`）只验证了组件基线断言与匿名主路径冒烟；独立评审确认主页/探索/wiki 内容区 PASS，但发现三项几何问题（匿名成员中心 gate、短页 footer、公开主页头部），已由 `809719a` 修复并**桌面匿名独立视觉复核通过**。登录态、移动端与交互细节仍未覆盖；列表数据高度不同导致的页面高度差不在比对口径内。
- 新版页面在 1440 为两列卡片（探索），≥1600 三列、≥2200 四列；≤900px 未设计，仅保证 360 宽不横向溢出。
- 列表分页（S94 起）：`#/explore`、`#/wiki` 成员条目、成员主页三处均为「首屏一页 + 加载更多」，每页由 RPC 内夹紧（公开 ≤50、本人 ≤100），计数与总条数无关；万级数据下的延迟未实测。
