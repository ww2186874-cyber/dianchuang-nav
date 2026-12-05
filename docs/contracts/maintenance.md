# 电创导航 · 维护约定与债务台账

> 本文件是「怎么安全地继续维护这个项目」的操作约定 + 一份诚实的债务清单。
> 目标：任何人（或任何代理）接手时，能在不改坏东西的前提下继续干活。
> 约定：每轮收尾必须更新本文的债务台账（新增/关闭项），并在 commit message 中说明。
> 事实来源：本文件只写已被仓库或 dev 实测证实的内容；未验证的推断不写入。

## 目录

- [A. 维护角色与协作](#a-维护角色与协作)
- [B. 部署纪律（本次踩坑固化）](#b-部署纪律本次踩坑固化)
- [C. 测试纪律](#c-测试纪律)
  - [C.1 界面文案原则（长期）](#c1-界面文案原则长期)
  - [C.2 轻量 CI（2026-11-29 新增）](#c2-轻量-ci2026-11-29-新增)
  - [C.3 上线记录（2026-11-29）](#c3-上线记录2026-11-29)
  - [C.4 站点结构变更：根站废除（2026-11-29）](#c4-站点结构变更根站废除2026-11-29)
  - [C.5 全宽顶栏与居中正文](#c5-全宽顶栏与居中正文)
- [D. 缓存版本号](#d-缓存版本号)
- [E. 契约文档分层与文档纪律（2026-12-02 已实施）](#e-契约文档分层与文档纪律2026-12-02-已实施)
- [F. 敏感信息与环境事实（脱敏）](#f-敏感信息与环境事实脱敏)
- [G. 债务台账](#g-债务台账)
  - [G.1 已知边界（设计如此，不修）](#g1-已知边界设计如此不修)
  - [G.2 待办（按优先级）](#g2-待办按优先级)
  - [G.3 已解决（S1–S93）](#g3-已解决s1s93)
- [H. 每轮收尾动作（强制）](#h-每轮收尾动作强制)
- [执行日志 S1–S93](maintenance-log.md)
- [成员社区契约（薄索引）](member-community.md)

---

## A. 维护角色与协作

| 角色 | 职责 |
| --- | --- |
| 主协调（lead） | 理解用户意图、拆任务、验收、汇总；不直接替执行者写实现 |
| 执行代理（单写者） | 在**精确写范围**内实现与自测；同 cwd/同写范围不并行 |
| 独立评审 | 需要时另起新上下文，不与自己评审自己 |

硬规则：

1. **单写者**：同一时间只有一个代理写同一批文件。
2. **精确写范围**：任务必须点名文件/目录；未点名的文件一律不碰（尤其 `previews/`、`tools/`、`data/links.js`、品牌资产、根配置）。
3. **小步中文 commit**：一个可独立验证的小步骤一次提交；message 写清做了什么、证据在哪。
4. **不顺手改无关文件**：看到范围外的问题，写进债务台账/报告，不现场顺手修。
5. **不 push**：任何子代理不得 push；只有用户明确要求才由指定集成者 push。
6. **不 commit 前先看 `git status`**：确认只有预期文件、无临时产物、无敏感文件。
7. **改代码同轮同步契约**：动实现的那一轮必须同轮更新契约规格（spec 对应章节）并在 changelog 追加一行；日志只追加、结论只进表。细则与文件清单见 §E。

---

## B. 部署纪律（本次踩坑固化）

**事实**：Supabase Edge Functions 部署时会把 `_shared/*` **内联**进每个函数产物。

因此：

1. 改 `supabase/functions/_shared/**` 任一文件后，**必须逐个重部署所有依赖它的函数**，否则线上仍是旧内联代码——只部署「改动那个函数」不生效。
2. 默认口径：**改共享代码 = 全量重部署 + 重验**（至少重跑一次真实链路或对应冒烟）。
3. 部署前确认 `supabase/config.toml` 的逐函数 `verify_jwt` 与预期一致；例外只有 `attachment-download-url` 与 `cleanup-uploads`（`false`），其余 `true`。`verify_jwt=true` 只保证请求携带项目 API key 或合法 JWT；publishable key 公开，故无用户 JWT 也会进入函数体，身份边界由函数内 `requireUser`/`requireAdmin` 实时拦截，畸形/伪造 JWT 由网关 401（见 G.1 K8 / T41）。
4. 部署命令：`supabase functions deploy <fn> --project-ref <ref> --yes`；secrets 用 `supabase secrets set --yes`。
5. 任何部署轮结束都要记录：部署了哪些函数、secrets 是否变更（只记名字不记值）、冒烟结果。
6. **双环境（S92 起）**：dev = `wkmhpfcsgixhxoabhwns`（`dianchuang-nav-dev`），prod = `dlveuxllnuydzlpmzcqn`（`dianchuang-community-dev`，历史命名沿用，承载线上真实数据）。日常开发、迁移与函数部署默认只推 dev；prod 的迁移/函数变更须用户明确批准、单独记录，并在真实链路冒烟后才算完成（§F）。
7. **函数授权（S94 踩坑固化）**：Supabase 在**新建函数时会显式**给 `anon` / `authenticated` 授 EXECUTE，`revoke … from public` 撤不掉这层显式授权。迁移在 `grant execute …` 之后**必须显式** `revoke all on function … from anon, authenticated;`（公开读函数除外，按需保留 anon）；否则「只给 authenticated」的名义授权实际对 anon 生效（S94 的 mine 三函数曾如此：`security invoker` + `auth.uid()` 为空，返回 0 行、无数据泄露，但违反最小权限）。

8. **Dashboard 单文件 bundle 仅作历史留档，不得作为部署输入（S108 起）**：`supabase/manual/edge/*.index.ts` 已删除；从 git 历史取出旧 bundle 去 Dashboard 覆盖部署，会把函数打回 2026-11-26 基线——`admin-read` 将缺 S83 的 `dashboard_counts`/`account_history`/`admin_content` 与 S100 的 `reports`/`appeals`，管理台三个 tab 直接坏掉。唯一部署通道是本条第 4 点的 `supabase functions deploy`。

9. **S114 部署记录（历史）**：见 [maintenance-log.md](maintenance-log.md) S114 行（20/20 全量重部署、版本与产物比对、CORS 预检）；客户端/Edge/DB 三处规则对齐见 [rich-detail.md](rich-detail.md) §2；§B 第 1/2 条纪律不变。

---

## C. 测试纪律

**新功能必须带测试**：至少静态检查 + 纯逻辑用例各一处，否则不视为完成。

现有测试入口（本地，无需网络/云）：

| 入口 | 覆盖 | 运行 |
| --- | --- | --- |
| `supabase/functions/tests/static_checks.py` | Edge 源码静态契约（错误码/头/无外部 import/无 `select=*`/config 一致性） | `python supabase/functions/tests/static_checks.py` |
| `supabase/functions/tests/run_pure_cases.ts` | 纯逻辑（校验/映射/CORS/状态机镜像；S114 新增 4 条 Markdown 颜色/围栏对齐断言） | `node --experimental-strip-types supabase/functions/tests/run_pure_cases.ts` |
| `supabase/manual/edge/node_load_check.mjs` | **20 个生产源**的 Node 可加载性 + CORS 预检（S108 起不再有单文件 bundle；不执行 handler 业务） | `node --experimental-strip-types supabase/manual/edge/node_load_check.mjs` |
| `community/tests/static_checks.py` | 前端静态契约（CSP/无 inline/敏感模式/vendor/根跳转/探索版心卡脚等；项数以脚本输出为准） | `python community/tests/static_checks.py` |
| `community/tests/*_probe.mjs`（+ `edge_harness.mjs`） | 浏览器探针：canonical `browser_stub_probe`（**532 项检查**，fetch stub + 假会话，不连云端；S106 起含加载更多控制器 10 条；S114 起含编辑器/校验收口用例；S128 全量 208.9s，历史计时见下文）、`browser_probe` 真页面匿名、6 个专用探针（管理台审批/取数时序/鉴权事件/状态页/注册错误生命周期）；默认经 harness 启停（`DC_DEBUG_URL` 可复用已有浏览器），分工见 [app-modules.md](app-modules.md) §8 | `node community/tests/browser_stub_probe.mjs`（其余同名；需本地 8123） |
| `supabase/tests/001–015` | 数据库目录级断言与事务内行为断言（需连 dev；005 为 S83 管理台 RPC/状态目录断言；006 为 S100 举报/申诉 RLS/RPC 状态机断言；007 为 S102 配额删除回退断言；008 为 S109 搜索排序断言；009 为 S112 富文本详情断言；010 为 S114 Markdown 校验对齐断言（7 用例、只读事务）；011 为 S137 附件 verified/verification_method 目录与行为断言（0033；单事务 dc-test-* + rollback 零残留）；012 为 S140 管理员删附件 / 硬删帖目录与行为断言（0034；单事务 dc-test-* + rollback 零残留）；013 为 S141 看板隐藏评论 + 我的评论 + 评论申诉目录与行为断言（0035；单事务 dc-test-* + rollback 零残留）；014 为 S143 T37 空 q 快速路径 + tags GIN 目录/等价/limit/计划断言（0036；单事务 dc-test-* + rollback 零残留）；015 为 S145 审计日志脱敏/筛选分页 + 存储统计白名单（0037；单事务 dc-test-* + rollback 零残留）；006–009 为单事务 begin/rollback、自造 dc-test-* 夹具、跑完零残留，010 为 begin read only / rollback 且无夹具；S114 实测 10 套在 dev 全部 exit 0；S137 实测 11 套在 dev 全部 exit 0（2026-12-05）；S140 实测 12 套在 dev 全部 exit 0（2026-12-05）；S141 实测 13 套在 dev 全部 exit 0（2026-12-05）；S143 实测 14 套在 dev 全部 exit 0（2026-12-05）；S145 实测 15 套在 dev 全部 exit 0（2026-12-05）） | `supabase db query --remote=<ref> --yes -f <file>` |

补充：

- 真实浏览器/真实云验证另算，不能用静态检查替代（见 AGENTS §8）。
- 轻量 CI 已就位（见 §C.2）。
- `browser_stub_probe` S115 起固定等待改为事件驱动，S135 全量 **491/491**（489 个具名检查及 consoleErrors、exceptions 两个空错误集合），用时 **186s**。S139（T52 legacy 提速）全量 **491/491**（489 个具名检查及 consoleErrors、exceptions 两个空错误集合），两连实测 **158s / 203s**（同机基线 237s；并行后端探针负载会放大抖动；`DC_PROBE_SEG=1` 可复测分段）。S144（F1 管理台治理 UI + 悬空引用容错）全量 **504/504**（502 个具名检查及 consoleErrors、exceptions 两个空错误集合），两连实测 **171s / 169s**。S146（F2 主页「我的评论」tab + 评论申诉）全量 **511/511**（509 个具名检查及 consoleErrors、exceptions 两个空错误集合），两连实测 **160s / 159s**。S147（F3 审计日志/存储管理/附件列表）全量 **517/517**（515 个具名检查及 consoleErrors、exceptions 两个空错误集合），两连实测 **149s / 138s**。S151（T56 账号生命周期 UI）全量 **526/526**（524 个具名检查及 consoleErrors、exceptions 两个空错误集合），两连实测 **152s / 152s**。S152（T55 密码重置页 + 管理台入口）全量 **532/532**（530 个具名检查及 consoleErrors、exceptions 两个空错误集合），两连实测 **349s / 156s**（首跑含 reset 页跨文档导航冷启动，抖动偏大）。S128 全量 **487/487**（485 个具名检查及两个空错误集合），用时 **208.9s**。S127 全量 **487/487**（485 个具名检查及两个空错误集合），用时 **215.3s**。S125 全量 **486/486**（484 个具名检查及 `consoleErrors`、`exceptions` 两个错误集合，两者均空），用时 **345.0s**。S124 的 482 项用时 296.7s，S122 的 475 项用时 193.9s，task-20 曾测 194.2s。194–223s 为历史参考区间（实施期 175.1s / 189.2s，终验两连 170.8s / 170.7s；原约 497s）；分段计时用 `DC_PROBE_SEG=1 node community/tests/browser_stub_probe.mjs`（默认关闭，未设时零输出、零行为差异）; **提速候选（下一轮，本轮不做）**：legacy 旧段仍是整页 `Page.navigate` load，可在下一轮改同文档导航/预热；`raf2()` 在 headless 页面被 rAF 节流时命中 160ms 兜底，布局断言存在低概率抖动（liu 建议 CI 观察，非阻塞）。
- 本地静态服务（S117 liu 实测）：后台 job 启动 `python -m http.server` 必须用 **`ThreadingHTTPServer`**，且**必须把 stdout/stderr 重定向到文件或 `$null`**。根因：后台 job 的 stdout/stderr 走未消费管道，缓冲区写满会阻塞服务器，浏览器侧表现为 `empty reply` / 连接挂起；单线程版另有并发加载下拒连。**只换 Threading 而不处理日志仍会复现**。

**验证分层（2026-12-03，用户决定）**：不再每轮跑完整浏览器回归，按改动范围分层取证；L0/L1 每轮，L2 按触发条件，L3 仅在触碰 dev 链路时执行：

- **L0 每轮必做**：`python community/tests/static_checks.py`（**543 项**，约 1.3s）+ 改动模块 `node --check` + `git diff` 审查。
- **L1 每轮按需**：改动区域专项探针 / `browser_probe`（约 43s）。
- **L2 完整浏览器回归**（canonical `browser_stub_probe` **532 项** + 辅助探针，S128 全量实测 208.9 秒）：触发条件任一即跑——① 共享/核心模块改动（`base`/`app`/`markdown`/`publish`/路由/auth 等，按 [app-modules.md](app-modules.md) §3 DAG 上游判断）；② 每 3 轮至少一次检查点；③ **push / 上线前强制，无豁免**。
- **精简口径（2026-12-05，用户指示）**：日常轮次默认 L0 + canonical stub 全量 + 针对性真页面冒烟；完整 L2（六个专用探针 + 多宽度/多主题人工复核）只在 push 前或用户明确要求时执行。
- **L3 dev 后端验证**（`supabase/tests` SQL 套件 / Edge 部署 / 端到端发布）：仅当改动 `supabase/` 或发布/校验链路时执行；纯前端轮不碰 dev。
- 检查点发现红：二分归因到具体轮次再修；小轮次（文案 / 局部样式 / 单文件）可单执行者模式，不必全员组队。

---

## C.1 界面文案原则（长期）

- 社区前端**不写解释性小字/傻瓜式说明**（例：“公开主页只显示…”“草稿仅自己可见…”“账号已获批，可…”）；界面只保留必要状态、操作、字段标签、错误提示与导航。
- 每轮 UI 收尾检查：新出现的说明句直接删除；删除后不得丢失状态、操作或错误信息。

## C.2 轻量 CI（2026-11-29 新增）

- 文件：`.github/workflows/ci.yml`；`push` / `pull_request` 触发；`permissions: contents: read`。
- **只跑检查，不部署、不接密钥、不安装 npm/不新增 package.json**。
- 检查项（与本地命令一致）：
  - `python3 community/tests/static_checks.py`
  - `python3 supabase/functions/tests/static_checks.py`
  - `node --experimental-strip-types supabase/functions/tests/run_pure_cases.ts`
  - `node --experimental-strip-types supabase/manual/edge/node_load_check.mjs`
- Node 的 `--experimental-strip-types` 需要 Node ≥22.6；当前 `ubuntu-latest` 自带 Node 24。workflow 先检测，若 runner 降级到旧 Node，则跳过两项 Node 检查并写 `::warning::`，Python 检查仍必须通过。
- 本地可逐条运行上面的命令；CI 初次远端执行需 push 后确认（本轮未 push，未声称线上 CI 已跑过）。

## C.3 上线记录（2026-11-29）

- 仓库 `ww2186874-cyber/dianchuang-nav`；GitHub Pages 根站、`community/`、`tools/esp32s3-pin-planner.html` 均 200（`main` 推送至 `52a3008`，92 提交；社区首次上线资源 `?v=19`；Pages run `46247865814` success）。
- Supabase Auth（dev `dlveuxllnuydzlpmzcqn`）：`site_url` / `uri_allow_list` 已改为 Pages 域名 + 本地；`mailer_autoconfirm=true`、`disable_signup=false` 保持；未改 OSS 桶 CORS。
- CI 首次 `static-checks` run `46247867041` success；未把 token/key/签名 URL 写入仓库或报告，测试账号已清理。当轮资源版本是历史值，当前 `?v` 权威见 §D。

## C.4 站点结构变更：根站废除（2026-11-29）

- 当前结构：`/` 极简跳转页（meta refresh + `location.replace('./community/')`，无根 CSS/JS）；`/community/` 主站；`/tools/` 独立工具页；`/data/links.js` 官方资料数据源；`/previews/` 原型参考，不是正式入口。
- 必须保留：`data/links.js`、`tools/**`、品牌资产（logo/favicon/字体/og-image/许可）、`previews/`、`community/`、`supabase/`、`.nojekyll`（社区页复用；`tools/` 是共享入口）；规则同 AGENTS §1/§9。
- 实现：`resolveOfficialUrl()` 把 `data/links.js` 的 `tools/...` 归一化为 `../tools/...`；根页无回环闸门；根跳转断言在 `community/tests/static_checks.py`。

## C.5 全宽顶栏与居中正文

所有视图使用同一个居中正文版心，内容区最多 1200px 宽，内边距另计。视口变窄时，正文随可用宽度收缩。

- 正文容器 `.container`、首页分区 `.section` 和页脚内容 `.footer-inner` 使用 `--page-max: calc(1200px + 2 * var(--page-pad))`，左右边线对齐。
- 顶栏 `.topbar-inner` 铺满可用宽度。品牌左侧与操作区右侧保持 `--page-pad`，桌面为 `clamp(24px, 2vw, 40px)`，900px 及以下为 18px。
- **禁止**：任何页面私有的 container/wrap 外框宽度（例如曾存在的 `#view-explore .container`、`#view-wiki .container`、`.wiki-wrap`、`.profile-wrap`、`.app.is-explore` 顶栏特例）；新增视图不得自建第二套版心或顶栏宽度。
- **允许**：框内内容列按可读性收窄——正文段落 72ch/62ch、`.page-panel`（登录/注册/状态/管理表单列 760–1000px）、`.me-panel`、`.hero-inner`；这些是框内内容列，不是页面外框。
- **框内网格**：探索卡网格按框宽 `repeat(auto-fill, minmax(min(300px, 100%), 1fr))`，**禁止视口列数断点**（列数随版心走，不随视口写死）。
- **外壳与 footer**：`.app` 为 flex column + `min-height: 100vh/100dvh`，`#view` 与 `.view` 逐级撑满、footer `margin-top: auto` —— **footer 短内容钉视口底、长内容随文档；禁止 footer 随内容上浮留死白**（也不得用 `min-height: calc(100vh - 140px)` 之类硬撑）。
- 641–900px 顶栏搜索收为图标，640px 及以下搜索单独占第二行。搜索结果页保留一个正文输入，顶栏在窄屏收回为单行。
- 回归口径（改动共享 CSS 后必跑）：
  - `community/tests/static_checks.py` 的 `FRAME1–FRAME3`（token 共用、无页面私有外框、各视图主块挂同一 `.container`）；
  - `community/tests/browser_stub_probe.mjs` 的 `frame_360 / frame_1440 / frame_2550`（`#/`、`#/explore`、`#/wiki`、`#/p/<id>`、`#/k/<id>`、`#/u/<id>`、`#/me` 七路由核对正文居中、内容宽上限、页脚与主块边线，以及顶栏贴边距离）。

## C.6 视觉基线（S121 打磨轮，锁定，2026-12-04）

> 参照：嘉立创 wiki 截图（用户提供）；只作风格参照，不逐像素复刻。后续轮新增组件/改色先对齐本节，跨页视觉以「独立审计无残留」为放行口径。

- **深色**：底 `#0d1117`、卡 `#161b22`、边 `#30363d`；**浅色**：底 `#f6f8fa`、卡 `#fff`、边 `#d0d7de`。
- **强调色**：`--accent: #2563eb`（深色 `#3b82f6`）；S121 的 hero 渐变为 `#7c3aed → #3b82f6`，S124 起资源库页眉使用页面背景，详见[统一搜索与资源库导航](shell-search.md#unified-search)；焦点环用 accent。
- **语义色**：红/绿/黄保留（浅色红 `#cf222e`、深色红 `#f85149`；绿 `#5a6b4a`；黄 `#b06a1f`/`#d99a4e`）；类型 chip 多色保留。
- **圆角**：8–10px（卡 10、行 8、按钮/输入 10）；搜索层/下拉/对话框同体系。
- S128 顶栏的品牌与搜索靠左，右侧依次为资源库菜单、社区直链、主题、细边框发布按钮与账户；[现行顶栏交互](shell-search.md#shell-nav-current)列出输入方式与复测步骤。
- **落点**：视觉覆盖层在最后加载的 `admin.css` 段末（17/17，S121 段），覆盖顺序决定最终 token；`base.css` 保留结构 token，新增组件必须双主题核对。
- **审计口径**：1440/360/2550 真页面；对比度、焦点可见、暗色/浅色、圆角/间距、无横向溢出；sun 独立视觉审计 60/60 无残留（2026-12-04），后续轮以「无残留」为通过口径，不以截图主观通过。

## D. 缓存版本号

| 资源 | 当前值 | 规则 |
| --- | --- | --- |
| 根 `index.html` | **无 ?v** | 仅极简跳转页，不加载 CSS/JS/数据；不适用版本号 |
| 社区 `community/` 资源 | **`?v=132`** | 全部登记点位同值（共 30 处：index 22 + tool-run 3 + 深链 1 + reset.html 4）。点位清单：① `community/index.html` **22 处**——**17 条 CSS 段 link**（`assets/css/{base,home,explore,detail,wiki,profile-base,base-components,upload-avatar,status-apply,admin-base,dialog-toast,responsive,profile-overrides,publish,media-viewer,member,admin}.css`，**顺序即级联顺序**）+ `vendor/supabase-js-2.119.2.min.js`、`config.js`、`../data/links.js`、`assets/api.js`、`assets/app.js` 各 1 处；② `community/tool-run.html` 三处——`assets/tool-run.css`、`config.js`、`assets/tool-run.js`；③ `community/assets/js/v132/base.js` 的工具深链 `toolRunUrl()` 的 `&v=` 参数（跳转 `tool-run.html?post=<id>&v=N`）。④ `community/reset.html` 四处——`vendor/supabase-js-2.119.2.min.js`、`config.js`、`assets/reset.css`、`assets/reset.js`；reset 页为独立页（不入 16 模块 DAG）。**⑤ 模块版本目录（S96 起）**：前端 **16 个模块**放在 `community/assets/js/v<N>/`（S120 起新增 `search.js`），目录版本必须与 `?v=N` 同值（静态 S96-3 断言），模块之间只允许同目录 `./<name>.js` 相对 import。**⑥ 样式分段（S97 起）**：单文件 `community/assets/community.css` 已退场，样式改由 `community/assets/css/` 下 **17 段**承载——按原文件连续行区间切分、**不重排**，每段首 2 行为段头注释（段号 / 原行区间 / 选择器族），`static_checks.read_css()` 剥离段头后按 link 序拼接成原文本；段目录**不带版本号**，但 17 条 link 必须全部同值 `?v=N`，段序 == link 序 == 级联序（S97-1…7）。升版规则：CSS/JS/数据/config/vendor 任一变化 → 全部登记点位同步 +1 并强刷验证（打包成一轮只加一次；不再只数「六处」）；升版除上述点位外还要 `git mv` 模块目录、改 `assets/app.js` 的 12 条 import 与 `community/tests/static_checks.py` 的 `APP_JS_MANIFEST` 16 条模块路径（+ main = 17 项）（`CSS_SEGMENTS` 17 条只在增删/改名段时改），完整 7 步清单见 [app-modules.md](app-modules.md) §7 |
| `og-image.png` | `?v=26` | 品牌资产保留；仅图片本身变化时升级，不与社区 N 同步 |

注意：改站点名/副标题需同步重生成 `og-image.png`（1200×630）；根跳转页与社区资源版本完全独立。

**S112（富文本后端轮）**：未改 `community/`（S113 前端实现），`?v` 仍 **109**；后端已落地 0031（details 预算 8192→32768、Markdown 子集校验、列表摘要 + `attachment_count`/`image_count`、插图引用校验），Edge `_shared/markdown.ts` 新增后按 §B 全量重部署 dev 20/20 ACTIVE；契约见 [rich-detail.md](rich-detail.md)。

**S109（后端口径轮）**：未改 `community/`，`?v` 仍 **107**、模块仍 **12**（`assets/js/v107/`）。**S110（资源库一次到位）**：升 `?v=108`、模块 **12→13**（新增 `row.js`，见 [wiki-consolidation.md](wiki-consolidation.md) §3/§9.1），26 处点位与 `APP_JS_MANIFEST` 已同轮改，`assets/js/v107` 残留 0。**S111（主页内容 tab）**：升 `?v=109`、模块仍 **13**（`assets/js/v109/`），26 处点位与 `APP_JS_MANIFEST` 同轮改，`assets/js/v108` 残留 0。**S112（富文本后端）**：未改 `community/`，`?v` 仍 **109**、模块仍 **13**。**S113（富文本详情 + 页头收口）**：升 `?v=110`、模块 **13→14**（新增 `markdown.js`，DAG：detail→markdown→base），26 处点位与 `APP_JS_MANIFEST` 15 项同轮改，`assets/js/v109` 残留 0。**S114（富文本编辑体验）**：升 `?v=111`、模块仍 **14**（`assets/js/v111/`），26 处点位（index 22 + tool-run 3 + 深链 1）与 `APP_JS_MANIFEST` 15 项同轮改，`assets/js/v110` 残留 0；后端随 0032 改 `_shared/markdown.ts` 并 20/20 重部署（见 §B 第 9 条）。**S117（资源库官方-only 阶段 1）**：升 `?v=112`、模块 **14→15**（新增 `theme.js`，`assets/js/v112/`），26 处点位与 `APP_JS_MANIFEST` 16 项同轮改，`assets/js/v111` 残留 0；资源库成员上传/分享 tab/route-site 作者入口全砍，`#/wiki` 官方-only、`#/k`/pack 与存量 `#/p` 只读保活；静态 504 项（删除旧 wiki/share/route 断言、新增 S117-1…67；S117-补挂 K13a/K13b/P7/R1 四条全局守卫后 500→504）；**stub 探针 443→423 改写完成**，S117 两连绿（423/423 ×2）。**S120（阶段 2 全站壳层/搜索）**：升 `?v=113`、模块 **15→16**（新增 `search.js`，`assets/js/v113/`），26 处点位与 `APP_JS_MANIFEST` 17 项同轮改；静态阶段 2 断言加入后 **538 项**；`tool-run.html` 不纳入统一壳/主题（O7）；**stub 423→465 改写完成，task-20 465/465 全绿（曾测 194.2s；目标区间 194–223s，冷启动离群除外；前两轮 220.3s / 222.6s）**。**S121（UI 打磨）**：升 `?v=114`、模块仍 **16**、26 处点位与 `APP_JS_MANIFEST` 17 项同轮改；静态 **538** 不变、stub **465→466**（464 具名 + 2 元键）；视觉基线入 §C.6；零 DB/Edge。**S122（搜索交互修复）**：升 `?v=115`、模块仍 **16**、26 处点位与 `APP_JS_MANIFEST` 17 项同轮改；静态 **538** 不变、stub **466→475**（473 具名 + 2 元键；集成复核 475/475）；修 `/search` 打字增量/IME/group、360/390 菜单夹取、Enter 当前焦点控件、skip-link 两路由、kind 搜索；新增 9 条回归；**未验项：真实 OS IME/物理触屏不可得（CDP composition/touch 口径）**；零 DB/Edge。

---

## E. 契约文档分层与文档纪律（2026-12-02 已实施）

成员社区契约原是一份四合一文档（规格 / 验收矩阵 / 执行日志 / 变更记录，1821 行 / 265KB），继续追加会让检索与评审变慢。2026-12-02（S93）已按下表拆分；正文「只搬不改」，**章节编号不重排**：

| 文件 | 内容 | 写入方式 |
| --- | --- | --- |
| `docs/contracts/member-community.md` | **薄索引**：版本行、三文件指针、§→文件映射、阅读指引 | 只在结构 / 归属 / 版本行变化时更新 |
| `docs/contracts/member-community-spec.md` | 规格契约：§1–§17、§19 | 规格变更走这里 |
| `docs/contracts/member-community-acceptance.md` | 验收矩阵：§18（18.1–18.7） | 验收项变更走这里 |
| `docs/contracts/member-community-changelog.md` | 版本历史、状态说明原文、§20 / §20.1 / §20.2 | **只追加**，不改历史行 |
| `docs/contracts/maintenance.md` | 本文件：角色、部署纪律、测试纪律、缓存版本、敏感/环境事实、债务台账（G.1 / G.2） | 每轮收尾更新台账 |
| `docs/contracts/app-modules.md` | 前端模块并行契约：state 归属、import DAG 白名单、路由注入协议（15 路由 + 2 钩子）、共享 UI 签名冻结、DOM id 归属、版本协议、测试归属 | 模块结构 / 依赖边 / 路由表 / 钩子变化时更新（S96 建立） |
| `docs/contracts/maintenance-log.md` | 执行日志（原 §G.3，S1–S93…） | **只追加**，不改历史行 |

防复发纪律：

1. **编号不重排**：沿用原章节号（§1–§20），旧引用「member-community.md §x.y」继续有效；改编号等于破坏契约引用，必须先经 lead 同意。
2. **改代码同轮同步契约**：动实现（前端 / Edge / 迁移）的那一轮，必须同轮更新 spec 对应章节，并在 changelog 追加一行（版本 / 日期 / 作者 / 改了什么 / 影响章节）；只改代码不改契约，视为该轮未完成。
3. **日志只追加**：`maintenance-log.md` 与 `member-community-changelog.md` 不改历史行、不删证据；更正写新行注明「更正 S<n> / E-xx 结论」。**历史行可原样移入 `docs/archive/`（2026-12-03 用户批准）**：移动不改内容；主文件与 archive 均只追加、不改历史行。
4. **结论只进表**：验收结论只写在 acceptance 矩阵行内，债务结论只写在 G.1 / G.2 行内；不得在章节正文、报告或代码注释里另立一套与表冲突的结论——T23（实现已返回 `apply_note`、契约仍写「只有详情含私密字段」）与 S38 表行损坏都是这一类漂移的结果。
5. **大表整行替换**：编辑 G.2 / §18 这类大表必须整行替换，禁止把另一行的片段混进来；每轮收尾用 `git diff` 检查行是否被拆断或重复。

---

## F. 敏感信息与环境事实（脱敏）

- **密钥只存在两处**：Supabase Edge secrets（OSS AK、`CLEANUP_TOKEN`、`RATE_LIMIT_SALT` 等）与阿里云 RAM（AK 本体）。**绝不进 Git、聊天、报告、截图。**
- 临时凭据只放仓库外（如 `D:\资料\` 或 `%TEMP%`），用完即删；报告只写「已建/已删/已挂/已撤」。
- Supabase CLI：`C:\Users\12187\AppData\Local\SupabaseCLI\supabase.exe`（**不在 PATH**），已登录；默认 `db query` 连只读角色，写性会话需 `--yes`；`functions list` / `secrets list` 只显示名字与摘要，不读值。
- **双环境拓扑（S92，2026-12-02 起）**：
  - **prod**：ref `dlveuxllnuydzlpmzcqn`（项目名仍为 `dianchuang-community-dev`，历史命名沿用），URL `https://dlveuxllnuydzlpmzcqn.supabase.co`，**承载线上真实数据**；桶 `dianchuang-nav-files`（`oss-cn-hangzhou`、私有、签名 GET TTL 120s）；RAM `dc-nav-oss` + `dc-nav-oss-minimal`（据 S92 部署记录，本轮未独立核验）。
  - **dev**：ref `wkmhpfcsgixhxoabhwns`（`dianchuang-nav-dev`，2026-12-01 创建），URL `https://wkmhpfcsgixhxoabhwns.supabase.co`；桶 `dianchuang-nav-dev-files`（`oss-cn-hangzhou`）；RAM `dc-nav-oss-dev` + `dc-nav-oss-dev-minimal`，**独立 AK、不复用 prod**（据 S92 部署记录）。
  - **key 体系**：两个环境前端都只用 `sb_publishable_` key；`community/config.js` 按 `location.hostname` 判定（`127.0.0.1`/`localhost`/`::1`/`[::1]` → dev，其余 → prod；prod 的 URL/key 逐字保留）。**legacy JWT anon key 不再出现在仓库**（D2/S92-4 断言屏蔽 `eyJ`）。dev 与 prod 的 key 不同、互不通用。
  - **默认只碰 dev**：迁移、函数部署、SQL 测试默认目标 `wkmhpfcsgixhxoabhwns`；prod 变更需用户明确批准并单独记录。
  - **prod cron 补建（S136，2026-12-05 05:40 北京）**：prod 原缺 `purge-rate-counters-daily`（0015 第三条注释模板从未人工执行）；用户批准后已补建：`cron.schedule('purge-rate-counters-daily','17 3 * * *',$$select public.purge_rate_counters();$$)`，jobid=6、active、postgres 身份，回读核验；**首跑 succeeded（2026-12-05 03:17 UTC，runid=356，约 26ms）**。防复发：prod 应用 0015 时须逐条执行注释模板并核对 `cron.job` 三条（expired `:05` / orphans `:35` / purge `03:17`）。
  - **dev 现状（2026-12-02 只读核对）**：20 个 Edge 函数全部 ACTIVE（S100 新增 4 个治理函数；`_shared` 变更后按 §B 20/20 全量重部署）；secrets 14 个名字——自设 7 个（`CLEANUP_TOKEN`、`COMMUNITY_ALLOWED_ORIGINS`、`OSS_ACCESS_KEY_ID`、`OSS_ACCESS_KEY_SECRET`、`OSS_BUCKET`、`OSS_REGION`、`RATE_LIMIT_SALT`）+ 平台注入 7 个（`SUPABASE_ANON_KEY`、`SUPABASE_DB_URL`、`SUPABASE_JWKS`、`SUPABASE_PUBLISHABLE_KEYS`、`SUPABASE_SECRET_KEYS`、`SUPABASE_SERVICE_ROLE_KEY`、`SUPABASE_URL`），**值不读不写**；`OSS_REGION` 据部署记录为 `cn-hangzhou`（`_shared/oss.ts` 按地域拼 endpoint）；3 条 cron（`cleanup-uploads-expired` `:05`、`cleanup-uploads-orphans` `:35`、`purge-rate-counters-daily` `03:17`）全部 active；2 个 Vault secret；13 条 RLS 策略。
  - **dev 现状更新（S114，2026-12-03）**：迁移 `0032_markdown_validation_alignment.sql` 已应用——以 `pg_proc.prosrc`（`_content_markdown_ok` 颜色 token 配对分支 `v_open_token is distinct from v_token`、围栏计入块预算分支）与 `SELECT` 行为抽查（010 的 7 用例：`{accent}a{/warn}` 拒、`{accent}a{/accent} {ok}b{/ok}` 放行、121 围栏拒 / 120 围栏过）实证；`supabase/tests/001–010` 十套在 dev 全部 exit 0；Edge 20/20 全量重部署见 §B 第 9 条；dev 种子基线未动（`posts=300`、`profiles=5`、`attachments=237`、`comments=60`、`reports=2`、`appeals=1`）。**维护事实：本项目没有迁移跟踪表**（`supabase_migrations.schema_migrations` 不存在），迁移应用状态不能查表，只能以 `pg_proc.prosrc` / 目录断言 / 行为断言核验（见 G.2 T48）。
  - **dev 现状更新（S138，2026-12-05）**：upload-complete 最终版本 **13**（`UPDATED_AT=2026-12-04 22:20:30 UTC`），代码与 S137（76edadd）一致；S138 临时 `s139-probe` 已删除，Edge 函数总数 **20**。S138 调查仅 dev；prod 仍旧版 upload-complete，且未应用迁移 0033，归上线轮清单。
  - **dev 数据基线（S104 长期种子态，2026-12-02 实测）**：`profiles=5`（首管理员 + 4 个 `dc-seed-*` approved 种子成员「种子成员·甲/乙/丙/丁」，bio/direction/homepage_url 均为 `https://example.com/dc-seed/…` 演示值；管理员 bio/direction 亦为演示值）、`auth.users=5`、`profile_private=5`、`posts=300`（published 270 / draft 20 / hidden 10；类型 board80 / driver70 / model50 / tool30 / other30 / route25 / site15）、`comments=60`（种子成员互评，正文前缀 `dc-seed 评论 <n>`）、`attachments=237`（全部 ready）：图片 **184**（39 帖单封面 + 26 帖多图、每帖 3–9 张）、工具帖 HTML **16**（6 个草稿样例 + 10 个「先发布后隐藏」）、混合格式附件 **37**（12 帖多附件、每帖 2–4 个：pdf 8 / zip 3 / stl 11 / text-plain（scad+gcode）9 / 3mf 6）；`reports=2`（pending）、`appeals=1`（pending）、`admin_actions=45`（cleanup_run 20 + post_hide 20 + account_approve 5）、`rate_counters=27` 行（限流窗口残留，`purge-rate-counters-daily` 兜底，不属业务数据）。**时间分布**：270 条已发布帖 `published_at` 落在 2026-09-05 → 2026-12-02（平均约 46.7 天前），`updated_at` 错开；评论时间建在所属帖发布时间之后。**配额**（`quota_bytes_used`，字节）：开发管理员 **662,517**、种子成员·甲 **760,860**、乙 **755,116**、丙 **646,856**、丁 **651,306**；`quota_reserved_bytes` 全 0。**管理台开箱即有 2 条待处理举报 + 1 条待处理申诉。** 种子账号密码只存仓库外 `dc-nav-private/dev-seed-accounts.txt`（值不进仓库、不进报告）；**首管理员首次登录后应立即改密**（`dc-nav-private/dev-first-admin.txt` 只是初始凭据）。
  - **S148 运维注记（E-35）**：种子成员·甲密码已由管理员重置；仓库外凭据文件 `dc-nav-private/dev-seed-accounts.txt` 已更新（不写入仓库/日志）。种子帖的 `updated_at` 含未来日期属 S104 种子数据特性，会影响「最近更新」排序定位，不作为缺陷。
- **S152 环境注记**：本机系统代理 `127.0.0.1:7897` 可致 Edge→Auth CORS preflight 超时；真浏览器 reset 验证使用 `edge_harness` 临时副本加 `--no-proxy-server`（仓库 harness 未改）。
- **仓库外目录**（`D:\资料\03-Projects（项目工程）\`）：`dc-nav-backups`（`dc-nav-prod-data-20261202.sql` 248,638 B、`dc-nav-prod-schema-20261202.sql` 178,005 B）、`dc-nav-tools`（含 **`seed-dev-longterm.mjs`**：dev 长期种子可复跑脚本；幂等，按 `dc-seed-` 跳过，支持 `--verify-only` / `--no-reset` / `--no-backdate`）、`dc-nav-private`（首管理员凭据 + **`dev-seed-accounts.txt`** 4 个种子账号，密码值只在此文件）。备份与凭据不入库、不进报告。
- 真实数据（**prod**，S87 清理后基线：`profiles=20`、`posts=30`、`comments=1`、`auth.users=20`、`profiles.status='pending'` 3 条及既有管理员）**只读**；写入只允许落在临时 `dc-test-*` 数据上，结束删除并核对基线。dev 上：**长期种子 `dc-seed-*` 按 S104 用户决策保留**（见下条纪律），临时验证仍用 `dc-test-*` 且用后清理。
- **dev 数据纪律（S104 起，用户决策）**：dev 的长期种子数据（5 成员 / 300 帖 / 60 评论 / 237 附件 / 2 举报 / 1 申诉，前缀 `dc-seed-`）**保留不删**，作为演示与人工验收底数；临时验证数据仍用 `dc-test-*` 前缀并**用后清理**（`supabase/tests/006/007` 为单事务 begin/rollback、零残留，且 006 的全表计数断言已改为「相对基线」，不依赖干净库）。清库 / 重置脚本与 `dc-test-*` 清理**不得**按前缀模糊误删 `dc-seed-*`；未来若改变保留决策，按 [maintenance-log.md](maintenance-log.md) S104 行记录的「种子删除预案 SQL」执行（先删附件行与 OSS 对象、再删帖与账号，并回填管理员资料）。
- 进程清理（S60 起强制）：**必须经 `community/tests/edge_harness.mjs`**——每轮 `mkdtemp` 唯一 profile、随机空闲调试端口，清理只按「命令行含本轮 profile 目录」的精确 PID（主进程 `taskkill /PID <pid> /T /F`，残留再逐个复核归属后 `/PID` 终止），杀前复核存活与归属。**禁止**：`/IM` 按名批量杀、`Get-Process msedge | Stop-Process`、对非本轮端口 `Browser.close`、读取任何历史 `.pid`、手写临时杀进程命令。异常/超时分支同样走 harness 清理；兜底 `node community/tests/edge_harness.mjs --kill`（只匹配 `%TEMP%\dc-edge-` 进程，不动目录）。禁止固定共享 profile（会触发 Edge 单例转发使 PID 记录失效）。8123 端口前序 `python -m http.server` 保留不动。

---

## G. 债务台账

### G.1 已知边界（设计如此，不修）

| # | 边界 | 影响 | 位置 |
| --- | --- | --- | --- |
| K1 | `account-delete` 对「管理员目标」保守拒绝 | 管理员注销需人工处理，缺 §7.9 事务级全局锁 RPC | `supabase/functions/account-delete/` |
| K2 | 附件 `object_key` 第二段为独立 UUID | 与 attachment id 不同源（0012 签名限制） | `supabase/migrations/0012_quota_functions.sql` |
| K3 | 签名下载 URL 不覆盖 `response-content-type` | 浏览器可能按 OSS 默认类型处理 | `supabase/functions/attachment-download-url/` |
| K4 | `admin-password-reset` 的 `expires_at` 按 3600s 展示 | 真实有效期由 Auth OTP 控制 | `supabase/functions/admin-password-reset/` |
| K5 | cleanup 孤儿扫描为有界扫描 | 每轮最多 1,000 个 key / 50 次删除；首轮 100 + 后续 1000/页，整轮 20s 预算，超时放弃本轮并写 `cleanup_run.error`，由下一小时重试；不保证单轮扫完 >1,000 key 的桶 | `supabase/functions/cleanup-uploads/index.ts` |
| K6 | 上传后置校验在网络抖动时降级 | `upload-complete` 先用 5s 短超时 HEAD；HEAD/Range 超时或网络错误时不再判失败，而是把已真实 201 上传的对象标记为 `ready`，`declared_sha256` 写 64 个 0 作为未二次校验标记，响应 `verified:false`。PostPolicy 仍锁定 key、`content-length-range=[size,size]` 与 `Content-Type`；HEAD 404/大小不符/magic 非法仍失败。残余风险：客户端可把任意字节伪装成声明的 ZIP/PDF/图片类型，服务端未读对象校验 magic；下载仍以附件形式，不内联渲染。恢复跨国读取后应移除降级或改为异步校验。实测 Edge→OSS 探测 10/10 成功（5 HEAD+5 Range，70–428ms），但 `upload-complete` 内 HEAD 仍超时并走降级；4.5MB ZIP/5MB PDF/50KB ZIP/2MB PNG 均 complete 200、ready、verified=false。`declared_sha256=64×0` 是临时标记，正式方案应新增 verified 列（见 T16）。**S137 实测注记**：dev 当前 5/5 真实上传（ZIP64×3、截断 ZIP×1、PNG 对照×1）均走 `degraded_upstream`（`verified=false`），upload-complete 的 magic 校验实际未执行；截断 ZIP 被作为 ready 放行。正式列已能如实记录该降级（0033），但 C15 的 E2E 拒绝断言依赖 HEAD/Range 恢复。已立 S139/task-12 跟进 HEAD/Range 超时根因与预算调整；修复前不得宣称下载/上传 magic 端到端生效。**S138（原 S139）实测注记**：根因为 **Edge 多区域执行到阿里云 OSS 的路由差异**，不是 5s 预算。`us-west-1` 执行时裸 HEAD/签名 HEAD/Range 15s 均超时、upload-complete 走降级；`eu-west-2` 执行时 HEAD/Range 150–200ms、可正常核验。5s 保留（好区域余量约 25×；15s 对坏区域无效且放大最坏等待，实测 complete 18–33s）。最终 upload-complete v13 与 S137 代码完全一致（无功能改动）；临时诊断函数已删除。T13 样本在好区域可 `verified=true/head_range`，坏区域仍降级、截断样本可被放行；已转 T54 跟踪。 | `supabase/functions/upload-complete/index.ts` |
| K7 | ~~测试种子数据~~ **已清理（S87，2026-12-02，用户授权）**：原为 `【示例】` 系列 21 条（S65 10 条模型帖含 3 条 STL/SCAD/3MF 附件、S68 10 条其他帖含 1 条 PDF、S69 1 条工具帖 HTML），作者均为 `联调测试M-9c58e3`，连同该账号一起删除；执行脚本 `supabase/manual/seed_cleanup_s65_s68.sql`（S87 已按现有 DB 守卫修正顺序；**脚本已删，git `4959fc3` 可取回**）。**历史口径存档**：这批数据用户曾故意保留（不是待办债务，不删除、不沉底、不改动），清理后不再计入任何验收口径 | 已关闭，记录保留 | Supabase dev `posts` / `profiles` / `auth.users` |
| K8 | `verify_jwt` 不区分 publishable key 与用户 JWT | 项目 API key（publishable）公开，携带它即可通过网关进入函数体；身份边界在函数内 `requireUser`/`requireAdmin` 实时校验。Supabase 新 key 体系设计如此，不是配置缺陷。 | `supabase/config.toml`、`supabase/functions/_shared/auth.ts` |

### G.2 待办（按优先级）

| # | 待办 | 说明 |
| --- | --- | --- |
| 已关闭·早期（S18–S93） | T1 上传矩阵（E-14）、T5 契约分层（S93）、T6 轻量 CI（S18）、T7 前端拆分（S96）、T8 旧 AccessKey（台账卫生）、T9 后缀-MIME（E-16）、T10 清理超时（D1）、T12 CORS 收窄（E-16）、T14 重签（E-17）、T17 文档去硬编码（S34）、T18 封面（S74）、T19 根 README（S88）、T20 竞赛页挂起不实现（提案保留） | 关闭结论/证据见 maintenance-log（S94 起）或 [archive S1–S93](../archive/maintenance-log-s1-s93.md) 与 E-xx（[changelog-early](../archive/member-community-changelog-early.md)）；历史原文在 git 历史；T20 决策材料见 [competition-proposal.md](competition-proposal.md) |
| 已关闭·中期（S86–S100） | T23 契约补 apply_note（S93）、T26 8123 持久化（S86）、T28 previews README（S99）、T29 links 注释（S99）、T30 AGENTS 口径（S99）、T31 node_load 20 入口（S100）、T32 supabase README（S100）、T34 分页/计数（S94）、T35 publishable key（S92）、T36 vendor 行尾（S94） | 同上（结论与证据见 maintenance-log 对应 S 轮） |
| 已关闭·近期（S97–S117） | T38 spec §10.3 裁决（S97）、T39 community README 口径（S97）、T40 配额删除兜底（S102）、T43 四路径加载更多（S107）、T44 删 Dashboard bundle 死路径（S108）、T46/T47 跨项目治理同步（2026-12-03）、T49 `#/me` 深链丢 query（S117） | 同上；与 [app-modules.md](app-modules.md) §10 等外部引用的 T38/T39 编号保持可用；T49 证据见 [wiki-rebuild.md](wiki-rebuild.md) §5.3 与 S117 stub 三条映射断言 |
| T2 | 浏览器轮：E 组可访问性 + HTTPS F1/F6/F8（S148 本地项全部完成） | **保持开启（S148 / E-34+E-35）**：本地项全部完成——E1–E5、E8–E10、F6、F8 API 链路通过；E9 按「防线前移」口径通过（lead 裁决 2026-12-05）；dev 写窗口内 dc-test-* 全部清理并核对基线；种子仅 F8 目标账号（种子成员·甲）密码变更并更新仓库外凭据。**余量：F1（HTTPS/Pages）留上线轮补验后关闭**；F8 浏览器全流程待 T55。 | docs/contracts/member-community-acceptance.md §18 |
| T3 | 移动端 ≤900px 设计验收 | 当前仅桌面设计口径 |
| T4 | **已关闭（S136）**：保留现首页，不换版 | 用户 2026-12-05 决定保留当前首页、不换版；日后换版另立项。 |
| T11 | C13a 非允许源仍可写入 OSS | **已接受（残余风险，用户同意；E-15，2026-11-28）**：预期已按直传架构实际修正（非允许源不回 CORS 头、对象可能已写入；签名门槛限制写入者身份），残余风险见 §18 C13a |
| T13 | C15 缺 ZIP64 样本 | **样本与判定逻辑已补；E2E 受 Edge 多区域 OSS 路由不稳定阻断，保持开启（S138，原 S139）**：合法 ZIP64（708 B，含 ZIP64 EOCD/locator）与尾部截断 ZIP（139 B）已在 dev 真实链路走通；`eu-west-2` 执行时观测到 ZIP64 `ready/verified=true/head_range`（7 行）、PNG 对照 `verified=true/head_range`（1 行）、截断 `422 UPLOAD_VERIFY_FAILED`（8 行）；但 `us-west-1` 执行时降级，截断样本 6/14 被降级放行 ready/verified=false；非截断上传 20 次 = 8 verified / 12 degraded（60% 降级）。三类预期均已观测但不可稳定复现，C15 「截断必须拒绝」E2E 未稳定成立。测试账号与附件已清理，基线恢复 `profiles=5/posts=300/comments=60/attachments=237/reports=2/appeals=1`。待 T54 修复后复验。 |
| T15 | ~~C12 管理员删附件~~ **已关闭（S140）** | 0034 新增 `admin_attachment_begin_delete` / `admin_attachment_finish_delete`；Edge `admin-moderate` 新增 `attachment + delete`；OSS 对象删除后经 `release_upload` 结算并写 `attachment_delete`；允许 ready/failed/deleting（含头像，清指针），in-progress 拒绝；失败保留 deleting 可重试；dev 冒烟对象 404/配额释放/审计均实证；`tests/012` t15_* 通过。 | `supabase/migrations/0034_admin_purge_attachment.sql`、`supabase/functions/admin-moderate/index.ts` |
| T16 | ~~上传 verified 标记用 `declared_sha256=64×0`~~ **已关闭（S137，2026-12-05）** | 迁移 `0033_attachment_verified_columns.sql` 新增正式 `verified` / `verification_method`（ready 行必须有方法；`head_range` / `degraded_upstream` 一致性约束；历史哨兵行回填为 `false/degraded_upstream` 并清空 `declared_sha256`，其余 ready 行回填 `true/head_range`）。dev 应用证据：0033 EXIT 0（2026-12-04 21:51:09–21:51:10 UTC），回填 `237/237` ready 行、哨兵 0、declared 非空 0。upload-complete 改为 commit 前写正式列并移除哨兵，K6 降级保留；dev 版本 **6**（2026-12-04 21:53:08 UTC，仅重部署该函数，`_shared` 未动）。测试：`supabase/tests/011` 目录+行为断言、Edge static/pure、node_load 20/20、001–011 全 exit 0。down 路径见 0033 头注释。 | `supabase/migrations/0033_attachment_verified_columns.sql`、`supabase/functions/upload-complete/index.ts` |
| T21 | ~~管理台删除为软删除，未处理附件/OSS~~ **已关闭（S140）** | 0034 新增 `admin_post_purge_begin` / `admin_post_purge_finish`；Edge `admin-content-write` 新增 `action="purge"`（软删 `delete` 保留）；任意帖子状态可硬删（前端强确认+reason）；逐附件删 OSS + 结算 + `attachment_delete`，全部 deleted 后物理删帖并写 `post_delete`；审计保留；失败留 deleted/deleting 可重试；`tests/012` t21_* 与真实链路冒烟通过。 | `supabase/migrations/0034_admin_purge_attachment.sql`、`supabase/functions/admin-content-write/index.ts` |
| T22 | ~~管理台暂不做：举报/申诉队列~~ / 成员角色管理、附件/存储管理、审计日志 UI、分级权限 | **举报/申诉队列已关闭（S100）**；**附件/存储管理、审计日志 UI 已关闭（S147）**：管理台新增「审计日志」tab（action 筛选、actor 昵称/动作中文标签/目标/原因/metadata 直接展示、20/页；仅文本，不拼 URL/token）与「存储管理」tab（totals 7 项、by_status/by_kind、成员配额全量、附件列表 status/kind 筛选 + 行内删除复用 `admin-moderate attachment delete`；不显示 `object_key`；删除后列表/统计刷新；`degraded_count = ready && verified=false` 可见化）。后端 0037 与 `admin-read` 三 action 见 S145。证据：static 543/543、canonical stub 517/517 两连 149s/138s、真页 1440/360 无横向溢出且 console 干净。**余缺**：成员角色管理、分级权限暂缓（2026-12-05 用户决定）。 | `supabase/migrations/0037_admin_audit_storage.sql`、`community/assets/js/v130/admin.js`、`community/assets/js/v130/core.js`、`community/assets/api.js` |
| T24 | **已关闭（S135）**：批量批准改逐条结果 | 保持前端逐条串行 `admin-review`（后端未改）；收集逐条结果，失败账号保留勾选并在行级显示错误原因（复用行结构 + `admin.css` 第 17 段新增 `.admin-row-error`），toast 改「已批准 N 个，失败 M 个」口径；失败项保留后再次批量批准只提交失败账号。证据：stub `admin_batch_partial_failure` / `admin_batch_retry_scoped` / `admin_batch_retry_failed_only`。 | `community/assets/js/v127/admin.js`、`community/assets/css/admin.css` |
| T25 | 看板「已隐藏」只计帖子 / 管理台隐藏评论入口 | **已关闭（S144，前端 UI）**：看板新增「隐藏评论」计数（`hidden_comments`；旧 `hidden` 仍只计帖子）；内容管理工具栏新增「隐藏评论（N）」入口 → 分页列表（帖子标题/状态、作者昵称、正文预览、更新时间）+ 恢复（原因必填 1–500，走既有 `admin-moderate` comment restore；恢复后列表与计数刷新）。后端 `admin-read hidden_comments` / `dashboard_counts` 见 S141。 | `community/assets/js/v128/admin.js` |
| T27 | **已关闭（S136）**：OSS 孤儿已收敛（S87 遗留 5 个测试对象） | **S136 核实**：2026-12-03 01:35 UTC orphans 轮 `scanned=27/deleted=25`，其后 43 轮 `scanned=2/deleted=0` 零错误；「S87 那 5 个对象包含在该轮删除中」为时间线推断（审计行不记 key）。**12-01 轮次口径更正**：原写「17 次 scheduled + 4 次手动」应为「28 轮（24 scheduled + 4 manual）全部 `UPSTREAM_ERROR`」；历史 log 行不改，以本行/S136 为准。处置结论：cron 已自动收敛，无需改代码。 | `supabase/functions/cleanup-uploads/index.ts` |
| T33 | **已关闭（S135）**：删除 api.js 废弃 `toolServeUrl` | 删除定义与 `CommunityApi` 导出（原 L431–434 / L800）；全仓 grep 零调用点（仅台账行与 static 负向断言）；`S69-5` 由「app.js 不含」强化为「app.js 与 api.js 均不含」，其余条件未弱化。 | `community/assets/api.js` |
| T37 | ~~中文 1–2 字关键词的搜索召回与性能~~ **已关闭（S143）** | **测量完成 + P0/P1 落地（S143）**：10k 实测边界——列表首页/深页 13–46ms；无 q 计数 **751→356ms**、计数矩阵 **633→365ms**、我的计数 440→367ms；非空 q 最坏 1.25–1.31s；1–2 字中文仍全表扫描。P0 五个 RPC 空 q 快速路径已落地（结果与旧路径等价，014 断言）；P1 partial tags GIN 已建（300 帖 16KB、10k 约 808KB；10k 写入 +5.3%），公开 RLS 路径暂无实测收益（规划器仍 seq），保留为能力，数据增长后可能选用，drop 属小改。剩余成本主因 RLS 逐行检查，security invoker 不绕过；进一步下降需另议 RLS/definer，当前规模不值、不立项。1–2 字中文接受扫描边界，既有 200ms debounce 保留，不承诺亚秒；pgroonga 未来若要求 1–2 字亚秒可再评估，不立债务。 | `supabase/migrations/0036_t37_search_fast_paths.sql` |
| T37-注 | ~~搜索字段扩展后的索引与 10k 行性能（S109 追加，并入 T37 跟踪）~~ **已关闭（S143）** | 0030 搜索字段扩展的 10k 计划/延迟已补测：`posts_search_match` 多词/昵称/tags 仍 Seq Scan（1.2–1.3s），现有 trgm GIN 未被规划器选用；P0 空 q 快速路径降低无 q 计数/矩阵成本；P1 partial tags GIN 只服务 `p_tag` 精确 containment（公开 RLS 路径未选，索引可用性由 014 断言）。S112 的列表 scalar count/摘要成本已在 10k 中测量（列表首页 42ms、内层 2–3ms）。不再保留“未压测”表述。 | `supabase/migrations/0036_t37_search_fast_paths.sql`、`supabase/tests/014_t37_search_fast_paths_checks.sql` |
| T41 | **已关闭（S136）**：已证实边界，非缺陷 | `verify_jwt=true` 只保证请求携带项目 API key 或合法 JWT；publishable key 公开，故无用户 JWT 也会进入函数体，由函数内 `requireUser`/`requireAdmin` 实时拦截；畸形/伪造 JWT 网关 401。`verify_jwt=false` 的 `attachment-download-url`/`cleanup-uploads` 按设计如此（前者匿名只读签名，后者靠 cleanup token/管理员 JWT）。证据：20/20 函数声明与部署态一致 + 代表函数 5 场景矩阵 + 18 个 `true` 函数写前鉴权逐行核对（S136）。 | `supabase/config.toml`、`supabase/functions/_shared/auth.ts` |
| T42 | owner 被隐藏评论缺 UI 申诉入口 | **已关闭（S146，前端 UI；后端 S141）**：主页 owner 内容区新增「作品 / 我的评论」平级切换；「我的评论」走 `comments_list_mine` 键集分页（`createLoadMoreController` 第四条路径，dispose 归 profile 私有态 + main 既有 `onRouteLeave`，不新增钩子），行含帖子标题链接（帖子不可见时占位「（帖子不可见）」）/评论状态/时间/正文；隐藏评论展示申诉状态：`null`/`rejected` → 「申诉」dialog（原因必填 1–500 → `appeal-create` comment），`pending` → 「申诉处理中」禁用，`approved` → 「申诉已通过」禁用；提交成功后行内即时更新。证据：stub `my_comments_*` / `comment_appeal_*` 7 条断言；真页面种子成员只读冒烟：12 条评论渲染、详情导航返回、1440/360 无溢出、console/exceptions 空（分页与申诉写流程由 stub 覆盖）。 | `community/assets/js/v129/profile.js`、`community/assets/js/v129/base.js`、`community/assets/api.js` |
| T45 | **已关闭（S135，按事实关闭）**：目标实现已随 S110/S117 资源库重写移除（台账行仍指 v109，属陈旧债务），本轮核实后按事实关闭，并补时序回归断言钉住现状 | 现行 `v127/wiki.js` 对 `afterLoad`/`computeTotal`/`paint`/`Api.` 零命中，`共 N 条` 由本地 `entries.length` 同步生成、无计数 RPC；新增 `wiki_search_paint_single_checkpoint`（零 RPC、行/计数/清除按钮同一渲染检查点、毫秒 detail），与 `s117_wiki_search_local_no_rpc` 互补；未改 wiki.js。 | `community/assets/js/v127/wiki.js`、`community/tests/browser_stub_probe.mjs` |
| T48 | 项目无迁移跟踪表：迁移应用状态不可查表（维护事实，非缺陷） | **S114 核验**：dev 不存在 `supabase_migrations.schema_migrations`（历史迁移经 SQL Editor / `db query` 手工执行，未建立 CLI 迁移历史）。因此「某迁移是否已应用」不能查表判定，只能以 `pg_proc.prosrc`（函数定义逐字比对）、`supabase/tests/0NN` 的目录/行为断言核验；S114 的 0032 即以 prosrc + 010 的 7 条行为断言实证。新增迁移仍按编号手工执行并补对应 `tests/0NN`，执行事实记 [maintenance-log.md](maintenance-log.md)。 | 见 §F「dev 现状更新（S114）」 |
| T50 | **已关闭（S135）**：`md_image_resign` 静默循环加显式 3s cap | 保留 600ms 静默判据，新增 3s 总 cap；超限走 `timedOut` 分支判失败，detail 附 `capMs/windowMs/quietMs/calls/ids/firstAt/lastAt`；本轮 green run `windowMs=647ms`，超限分支未人为触发。 | `community/tests/browser_stub_probe.mjs` |
| T51 | ~~`tools/` 两个工具页无 icon link，浏览器请求根 `/favicon.ico` 得 404~~ **已关闭（S134，2026-12-05）** | **S134 关闭**：两页各补两行 icon link（`../assets/favicon.ico` 32×32 + `../assets/favicon.png` 48×48，写法同根 `index.html`），页面其他内容未动；8123 上两资产均 HTTP 200；真实 Edge（`community/tests/edge_harness.mjs` 启停）实测两页 favicon 请求全部落在 `/assets/favicon.*`、无根 `/favicon.ico` 请求、无 404/加载失败，console/exceptions/Log 均空；两页工程就绪→选引脚→检查报告功能正常；`python community/tests/static_checks.py` 543/543 PASS。工具页不在社区 `?v` 登记面内，未升版。 | `tools/esp32s3-pin-planner.html`、`tools/mspm0-pin-planner.html` |
| T52 | **已关闭（S139）**：legacy 旧段整页 load 改同文档导航 + 就绪门提速（测试-only） | 19 处只读 legacy 路由（资源库/`#/k`/详情/公开主页/我的主页/表单入口等）改 `hashNav`，`#/me` 两处直接改 hash（会 replaceState 到 `#/u/<self>`，不能等 hash 前缀）；角色切换、`?tab=` 深链归一、`/me/new` 表单重置、S95/S105/S106/S107 夹具复位、`&noio=1`/`&s107=1` 注入、`?tab=share` 深链等必须整页 load 的边界保持原样。`hashNav` 增 `minText` 修空分类页 2×15s 空等；修管理员类型筛选（夹具 2 条却等 3 条，空等 8s）、S107 cap 第 5 页（等行数 +20 必超时，改等 `paused`，断言口径不变）、搜索弹层资料组（≥2→≥1，断言只看 active key）三处空等；`waitFor` 轮询 150→60ms（S115 事件驱动纪律不变）。耗时：同机基线 237s→152/158/191/203s（两次连续全绿 158s/203s；并行后端探针负载致抖动）；legacy-start→pre_frame 88.8→27.8/52.5s。 | `community/tests/browser_stub_probe.mjs` |
| T53 | ~~prod 缺 `purge-rate-counters-daily`~~ **已关闭（S150，2026-12-05）** | 0015 第三条注释模板从未在 prod 人工执行；用户 2026-12-05 批准补建后 `cron.schedule('purge-rate-counters-daily','17 3 * * *',$$select public.purge_rate_counters();$$)`，jobid=6、active、postgres 身份。**首跑核验（task-8）**：2026-12-05 03:17:00 UTC（北京 11:17）status=succeeded，runid=356，耗时约 26ms；今日仅 1 条运行记录、无失败无重复。`rate_counters` 191 行，窗口 2026-11-24→2026-12-03，**>30 天行=0**——DELETE 0 属预期（12-24 起才有真实清理效果），不是失败；`return_message`「1 row」是 pg_cron 命令结果行数，不展示 deleted 数，删除数按 >30 天行=0 判定为 0。`cron.job` 仍 3 条 active（expired `:05` / orphans `:35` / purge `03:17`），无异常新增。**已关闭**。 | `supabase/migrations/0015_cleanup_cron.sql` |
| T54 | Edge 多区域执行到阿里云 OSS cn-hangzhou 路由不稳定 | **S138（原 S139）登记**：同一 upload-complete 版本在 `SB_REGION=eu-west-2` 时 HEAD/Range 150–200ms、核验通过；在 `us-west-1` 时裸 HEAD（无签名）15s 超时、HEAD/Range 不可达、complete 走 `degraded_upstream`，截断 ZIP 可被放行 ready。已排除签名/端点/普遍性 DNS-TLS/5s 预算因素；同 host/env/runtime。**状态：待用户决策。** 选项：① 平台侧修复 Edge→OSS 区域路由（lead 首选）；② 改用 OSS 加速/全球端点（需改 `OSS_ENDPOINT` secret、可能产生费用、须用户明确批准）；③ upload-complete 增加重试或异步复核（另立项；lead 推荐**异步复核**方向）。修复前 T13 保持开启，K6 降级行为保留。 |
| T55 | 管理员密码重置前端链路缺失（F8 发现，S148 登记；后端 S149 完成） | **已关闭（S152 社区 + S153 根页）**：① 新增独立 `community/reset.html` + `assets/reset.js`（不入 16 模块 DAG；直接用 vendor supabase-js + config）：从 URL hash/query 读 recovery token 一次后立即 `history.replaceState` 清掉；客户端 `persistSession:false` / `autoRefreshToken:false` / `detectSessionInUrl:false`，token 不落 localStorage、不写日志、不进 DOM 属性；新密码表单 16px 输入、8–72 位；成功后清 hash 并给「去登录 / 我的主页」链接；无效/过期/更新失败给必要错误态；CSP `script-src 'self'`、无 inline script。② 管理台账号 tab 增「重置密码」：`Api.adminPasswordReset(targetUserId, redirect_to)` → `admin-password-reset`；`redirect_to` 按当前社区路径拼 `.../community/reset.html`（dev/prod 均在白名单）；dialog 展示 link + `expires_at` + 复制按钮，链接只在本次 dialog 内、关闭即清、不进 `adminState`/本地存储；NOT_FOUND/UPSTREAM_ERROR/RATE_LIMITED/VALIDATION_FAILED 走友好错误。③ 根 `index.html` JS 跳转改为 `location.replace("./community/" + location.hash)`，meta refresh 原样保留（无 JS 兜底）。④ 缓存登记扩面：reset.html 4 个点位，社区登记点位 **26→30**。证据：static **543/543**、canonical stub **532/532** 两连（349s/156s）、真页 1440/360 无横向溢出、tool-run `&v=132` HTTP 200；真实 dev 走通（脱敏）：临时 `dc-test-*` 账号→管理员生成 recovery 链接→reset 页设新密→新密可登录/旧密失效/hash 已清→删除临时账号，基线 profiles=5/posts=300/comments=60/attachments=237/reports=2/appeals=1，console/exceptions 0。prod Auth `uri_allow_list` 加 prod reset URL 仍为 **Gate A 呈报项**（需用户批准，未改 prod）。 | `community/reset.html`、`community/assets/reset.js`、`community/assets/reset.css`、`community/assets/js/v132/admin.js`、`community/assets/api.js`、`community/tests/{static_checks.py,browser_stub_probe.mjs}`、`index.html` |
| T56 | 管理员账号生命周期 UI 缺失（E-35 发现，S148 登记） | **已关闭（S151，前端 UI）**：账号 tab 按状态给行级入口——`approved` →「停用/删除」、`disabled` →「启用/删除」、`deleting` →「删除」（失败重试）；状态下拉补「全部」以查看停用账号。停用/启用均走 `Api.adminReview`（`decision:"disable"/"enable"`，`reason` 必填 1–500；停用隐藏该成员 `published` 内容并取消精选，启用不自动恢复被隐藏内容；幂等/最后管理员 403 由后端兜底）。删除走 `Api.accountDelete`（`confirm:"DELETE_MY_ACCOUNT"`，**不收 reason**；强确认 dialog；成功 `{status:"deleted", removed_objects}`，**无 deleting 成功态**；失败 502 保留 `deleting` 可重试；管理员目标一律 `FORBIDDEN`）；错误在 dialog + 行级错误块展示。**不做**重置入口（归 T55 前端轮 task-40）；成员角色管理、分级权限按用户决定暂缓。证据：static 543/543、stub 526/526 两连 152s、真页 1440/360 无横向溢出且 console 干净。 | `community/assets/js/v131/admin.js`、`community/assets/api.js` |
| T40-注 | dev 配额对账（S100） | dev 上 `profiles.quota_bytes_used` 与实际附件不一致的历史残留已对账（1204 → 0，业务数据 0 附件）。**根因已于 S102 由 0029 触发器根治**（见 T40 行）；本行仅保留 S100 的对账事实。 | `supabase/migrations/0026_admin_console.sql` |

### G.3 已解决（S1–S93）

见 [maintenance-log.md](maintenance-log.md)（S94 起；[S1–S93 已归档](../archive/maintenance-log-s1-s93.md)，只追加）：执行日志按轮次记录解决了什么、证据与边界。本文件只保留已知边界（G.1）与待办债务（G.2）。S123 搜索弹层的三项缺陷已关闭（[复测入口](shell-search.md#search-panel-handoff)）。S124 的交互约定和验证边界见[统一搜索与资源库导航](shell-search.md#unified-search)，S125 至 S127 的首页预览、整卡链接、分类内阅读及空态见[资源库分类页](wiki-rebuild.md#category-pages)。S128 的全宽外框和顶栏操作见[现行顶栏约定](shell-search.md#shell-nav-current)。S129 已修复资源库首页标题红框，见[复测入口](wiki-rebuild.md#category-pages)。S130 恢复[居中正文](#c5-全宽顶栏与居中正文)，待办债务无新增或关闭。S131 调整[资源库首页整卡交互与空分类展示](wiki-rebuild.md#category-pages)，待办债务无新增或关闭。S132 让顶栏资源菜单只列非空分类、首项改「全部」，去掉首页卡内分类说明，并把探索页页头改为「作品」大标题 + 题旁计数，待办债务无新增或关闭。S133 把其余用户可见「成员作品」统一为「作品」，待办债务无新增或关闭。S135 关闭 T33/T45/T24/T50，见[维护日志](maintenance-log.md) S135。

---

## H. 每轮收尾动作（强制）

1. 跑与该轮相关的测试入口（§C），记录命令与真实输出/exit code。
2. `git status` 确认只有预期文件、无临时产物、无敏感值。
3. 更新台账：新增债务写进 G.2，关闭项**追加到 [maintenance-log.md](maintenance-log.md)**（G.3 只是指针），新边界写进 G.1。
4. 契约若有变更，同轮更新 spec / acceptance 并在 [member-community-changelog.md](member-community-changelog.md) 追加一行（§A 第 7 条、§E）。
5. 在 commit message 与报告里写清：改了什么、验证到哪、还缺什么（不把未验证写成已通过）。
6. 需要部署时，遵守 §B（共享代码改动 → 全量重部署 + 重验）。

### H.1 回滚点映射（S99 历史链重建后，2026-12-02）

S99 收尾时发现提交消息里的 BEL 事故并重建历史链（详见 [归档 maintenance-log S99-勘误](../archive/maintenance-log-s1-s93.md)（S1–S93 已原样归档））。**S96–S99 的回滚点用「新 hash」**：S96=`ae5e7df`、S97 文档=`bd11547`、S97 T38=`1905227`、S97 CSS=`b94d293`、S98 结构=`915cbb5`、S98 规格=`366df63`、S99 代码=`362f223`、S99 台账=`1f75d8c`；旧对象仅作历史引用（`git gc` 前可回退），保命 tag `backup/s99-pre-rebuild` → `6716e88`（已按 S101 验收结论删除）。**S105–S113 回滚点见 maintenance-log 各轮**（S110=`78513fe`、S111=`7d5c632`、S112=`129e818`、S113=`859dd46`；`git log --grep=S<n>` 可查）。

| 轮次 / 内容 | 旧 hash | 新 hash | 各笔 diff |
| --- | --- | --- | --- |
| S114 富文本编辑体验与校验对齐（Markdown 工具栏 / 实时预览 / 结构校验 / 预算提示；三条裁决客户端/Edge/DB 对齐；本轮修复 3 项 + 探针假设修正 4 处；T48/T49 登记） | — | 本笔提交（见 maintenance-log「S114」行） | 模块目录 v110→v111（仍 14）+ main + index/tool-run 版本点位 + 0032 迁移 + 010 测试 + Edge `_shared/markdown.ts` + 20 函数重部署 + tests/docs，详见该行 |
| S115 浏览器 stub 探针提速（事件驱动等待 + frame 段单次导航 + bringToFront + md_image_resign 夹具精确化；443×2 两连绿、断言零弱化；T50 登记；验证分层入册） | — | 本笔提交（见 maintenance-log「S115」行） | 仅 `community/tests/browser_stub_probe.mjs`（测试-only，+336/−287；不升 `?v`、产品/DB/Edge 零改动）+ 文档/AGENTS；详见该行；**回退 = 撤销本提交，无产品/DB 影响** |
| S117 资源库官方-only 阶段1（A：七分类/官方-only/主题/深链/route-site 只读；B：stub 443→423 成组改写、423×2 两连绿、静态 500→504；新增存量 route/site #/p 只读与 /me/edit 重定向覆盖；修 T49 #/me query 保活） | — | 本笔提交（见 maintenance-log「S117」行） | A：`community/` + `data/links.js` + `AGENTS.md` + 26 点位 v112 + `theme.js`；B：`community/tests/browser_stub_probe.mjs`（测试-only）+ docs；**回退 = 撤销对应提交；无 DB/Edge 改动**；S117-补挂见 maintenance-log「S117-补挂」行 |
| S120 阶段 2 全站壳层/搜索（A：顶栏搜索+悬浮导航+全站主题+`#/search`；B：stub 423→465（task-20 465/465 绿，曾测 194.2s；目标区间 194–223s，冷启动离群除外；前两轮 220.3s / 222.6s）；`?v=112→113`、模块 15→16、静态 504→538） | — | 本笔提交（见 maintenance-log「S120」行） | `community/` 顶栏/主题/search.js/路由/CSS/26 点位 + docs；无 DB/Edge/tools；**回退 = 撤销本提交** |
| S121 UI 打磨（全站视觉收敛嘉立创参照：admin.css 视觉覆盖层 + kbd/主题/hero/管理台细节；sun 独立审计 60/60 无残留；静态 538、stub 466×2；`?v=113→114`、模块 16 不变） | — | 本笔提交（见 maintenance-log「S121」行） | `community/` CSS/JS/index + community/tests 色值/圆角断言 + docs；无 DB/Edge；**回退 = 撤销本提交** |
| S122 搜索交互五修（#/search 打字/IME/group、菜单 360/390 裁切、Enter 焦点分派、skip-link、kind 搜索；stub 466→475、静态 538；`?v=114→115`、模块 16 不变） | — | 本笔提交（见 maintenance-log「S122」行） | `community/assets/js/v115/search.js`、`community/assets/css/admin.css`、`community/tests`、`docs/`；无 DB/Edge；**回退 = 撤销本提交** |
| S123 / S124 顶栏搜索、导航与资源库页眉 | S122 `d533c20` | 合并提交，见[维护日志](maintenance-log.md) S123、S124 | 撤销此合并提交会一起撤回弹层修复、统一入口、按来源排列双组、菜单与样式、相应回归和文档，模块及 26 处登记点位一并恢复至 v115。v116 仅为 S123 工作区定向验证时点，无独立提交。 |
| S125 资源库首页与文档式分类页 | S124 `c9557eb` | 见[维护日志](maintenance-log.md) S125 | 撤销本轮提交会将目录、分类页及相应回归和文档恢复至 v117，也会一并恢复 26 处缓存登记及模块目录。 |
| S126 资源库首页卡片等高与整卡链接 | S125 `f68ae4f` | 见[维护日志](maintenance-log.md) S126 | 撤销本轮提交可恢复 v118 的卡片布局、点击范围与缓存登记。 |
| S127 分类目录与资料正文 | S126 `3d44bb8` | 见[维护日志](maintenance-log.md) S127 | 撤销本轮提交可恢复 v119 的分类列表、路由与缓存登记。 |
| S128 全宽外框与顶栏导航 | S127 `f5c33b6` | 见[维护日志](maintenance-log.md) S128 | 撤销本轮提交可恢复 v120 的页面宽度、社区下拉菜单和缓存版本。 |
| S129 资源库首页标题焦点 | S128 `a2413a9` | 见[维护日志](maintenance-log.md) S129 | 撤销本轮提交可恢复 v121 的标题焦点样式和缓存登记。 |
| S130 全宽顶栏与居中正文 | S129 `2452ed2` | 见[维护日志](maintenance-log.md) S130 | 撤销本轮提交可恢复 v122 的全宽正文、版心断言和缓存登记。 |
| S131 资源库首页整卡交互与空分类 | S130 `adc4669` | 见[维护日志](maintenance-log.md) S131 | 撤销本轮提交可恢复 v123 的卡内独立条目链接、七张分类卡（含空分类）与缓存登记。 |
| S132 顶栏菜单隐藏空分类、卡内去说明与探索页页头 | S131 `1f83407` | 见[维护日志](maintenance-log.md) S132 | 撤销本轮提交可恢复 v124 的八项资源菜单（含空分类）、「全部资源库」文案、卡内分类说明及探索页「成员作品」小标题页头，及缓存登记。 |
| S133 用户可见「成员作品」统一为「作品」 | S132 `1d9dd59` | 见[维护日志](maintenance-log.md) S133 | 撤销本轮提交可恢复 v125 的页签标题、发布分组、搜索提示/空态、成员主页 tab aria、探索页搜索/空态文案与首页 meta/hero/按钮/浮签旧词，及缓存登记。 |
| S135 前端小债轮（T33/T24/T45/T50；?v=126→127、模块 v127） | S134 7bcf1ab | 见[维护日志](maintenance-log.md) S135 | 撤销本轮提交可恢复 v126 的 api.js 死导出、批量批准聚合 toast、探针旧行为与无 cap 静默循环，及 26 处缓存登记；无 DB/Edge。 |
| S139 T52 legacy 提速（测试-only；无 `?v` 变更） | 7cad1c0（S138） | 见[维护日志](maintenance-log.md) S139 | 撤销本轮提交即恢复旧探针，无产品/DB 影响；本轮不升 `?v`、不改模块目录。 |
| S146 F2 我的评论 tab + 评论申诉（`?v=128→129`、模块 v129） | 父提交 9b39cbf | 见[维护日志](maintenance-log.md) S146 | 撤销本轮提交恢复 v128 主页（无我的评论入口）；无 DB/Edge。 |
| S147 F3 审计/存储/附件管理 UI（`?v=129→130`、模块 v130） | 父提交 41a16ca | 见[维护日志](maintenance-log.md) S147 | 撤销本轮提交恢复 v129（管理台回到 3 tab）；无 DB/Edge。 |
| S151 T56 账号生命周期 UI（`?v=130→131`、模块 v131） | 父提交 47ce65b | 见[维护日志](maintenance-log.md) S151 | 撤销本轮提交恢复 v130（账号 tab 回到仅批准/拒绝/详情）；无 DB/Edge。 |
| S152 T55 密码重置前端 A（`?v=131→132`、点位 30） | 父提交 ee7fa79 | 见[维护日志](maintenance-log.md) S152 | 撤销本笔提交恢复 v131（reset 页与管理台入口消失）；无 DB/Edge。 |
| S153 T55 根页 hash 兜底 B | 父提交 b5051f4（S152） | 见[维护日志](maintenance-log.md) S153 | 撤销本笔提交恢复 `location.replace("./community/")`；无社区/DB/Edge。 |

- S112（富文本后端：`0031_rich_detail_backend.sql` + `009_rich_detail_checks.sql` + `rich-detail.md` 契约 + Edge `_shared/markdown.ts` 与 20 函数重部署）：回滚点 = 本轮提交父提交 `7d5c632`；DB 侧回滚前必须先处理 >8192B 的 details 行，再按 0031 头部 down 路径重建（迁移头已写明）。
- S114（富文本编辑体验：`markdown.js` 客户端校验/编辑器 + 0032 + 010 + Edge 对齐 + 20/20 重部署）：回滚点 = 本轮提交父提交 `76768fc`；**前端回退 = 撤销本提交**（`community/` 与 26 处版本点位一并回到 v110）。注意 0032 已改 dev DB 校验行为（颜色开闭同 token、围栏计入块预算）：仅回退代码而不处理 DB，会让 Edge/DB 与前端提示口径不一致——需评估是否在同一事务内恢复 0031 的 `_content_markdown_ok` 定义（0032 头部 down 路径已写明）。
- S109（后端口径统一：`0030_wiki_search_sort.sql` + `008_search_sort_checks.sql` + `wiki-consolidation.md` 契约）：回滚点 = 本轮提交父提交 `014017b`；本轮 commit hash 已回填本表 = **`94dbf45`**（提交消息含「S109」，可 `git log --grep=S109`）。
- 校验口径：新旧对象 `git diff` 全为空（树完全一致）；各笔 `git show --stat` 与原对象逐笔一致；`5caf151..1f75d8c` = 25 笔、全链 276 笔消息控制字符 0（截至 S99 台账笔 `1f75d8c`；含勘误文档提交 `4f46f63` 为 26 笔 / 277 笔，后续轮次另计）。
- 中间产物（已弃用，勿引用）：`70575dd`、`aa4ba61`（首次重写的错误父链）、`85308bb`、`41bafa3`、`fe16257`（S99 首次提交尝试）。
