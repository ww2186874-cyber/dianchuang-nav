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
  - [C.5 全站单一版心（框架条款，2026-11-30，锁定）](#c5-全站单一版心框架条款2026-11-30锁定)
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
3. 部署前确认 `supabase/config.toml` 的逐函数 `verify_jwt` 与预期一致；例外只有 `attachment-download-url` 与 `cleanup-uploads`（`false`），其余 `true`。
4. 部署命令：`supabase functions deploy <fn> --project-ref <ref> --yes`；secrets 用 `supabase secrets set --yes`。
5. 任何部署轮结束都要记录：部署了哪些函数、secrets 是否变更（只记名字不记值）、冒烟结果。
6. **双环境（S92 起）**：dev = `wkmhpfcsgixhxoabhwns`（`dianchuang-nav-dev`），prod = `dlveuxllnuydzlpmzcqn`（`dianchuang-community-dev`，历史命名沿用，承载线上真实数据）。日常开发、迁移与函数部署默认只推 dev；prod 的迁移/函数变更须用户明确批准、单独记录，并在真实链路冒烟后才算完成（§F）。
7. **函数授权（S94 踩坑固化）**：Supabase 在**新建函数时会显式**给 `anon` / `authenticated` 授 EXECUTE，`revoke … from public` 撤不掉这层显式授权。迁移在 `grant execute …` 之后**必须显式** `revoke all on function … from anon, authenticated;`（公开读函数除外，按需保留 anon）；否则「只给 authenticated」的名义授权实际对 anon 生效（S94 的 mine 三函数曾如此：`security invoker` + `auth.uid()` 为空，返回 0 行、无数据泄露，但违反最小权限）。

8. **Dashboard 单文件 bundle 仅作历史留档，不得作为部署输入（S108 起）**：`supabase/manual/edge/*.index.ts` 已删除；从 git 历史取出旧 bundle 去 Dashboard 覆盖部署，会把函数打回 2026-11-26 基线——`admin-read` 将缺 S83 的 `dashboard_counts`/`account_history`/`admin_content` 与 S100 的 `reports`/`appeals`，管理台三个 tab 直接坏掉。唯一部署通道是本条第 4 点的 `supabase functions deploy`。

9. **S114 部署记录（2026-12-03 05:23–05:24 +08）**：0032 落地时改了 `_shared/markdown.ts`（颜色开闭须同一 token、围栏开头计入 120 块预算），按第 1/2 条对 dev **20/20** 函数全量重部署——全部 `ACTIVE`（版本：16 个为 5、4 个治理函数为 3）；部署产物与工作区**逐字一致**（`_shared/markdown.ts` sha256 `C51C07B1D86AA7503BC51FE9EA09AA1A0CA9BB371EBB2FBB70CAA10FFF764F7E`），CORS 预检 **20/20 → 204**。客户端 / Edge / DB 三处规则对齐见 [rich-detail.md](rich-detail.md) §2 与 [maintenance-log.md](maintenance-log.md) S114 行。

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
| `community/tests/*_probe.mjs`（+ `edge_harness.mjs`） | 浏览器探针：canonical `browser_stub_probe`（443 条断言，fetch stub + 假会话，不连云端；S106 起含加载更多控制器 10 条；S114 起含编辑器/校验收口用例；S115 提速后预期耗时 **约 186s**，基线约 497s）、`browser_probe` 真页面匿名、6 个专用探针（管理台审批/取数时序/鉴权事件/状态页/注册错误生命周期）；默认经 harness 启停（`DC_DEBUG_URL` 可复用已有浏览器），分工见 [app-modules.md](app-modules.md) §8 | `node community/tests/browser_stub_probe.mjs`（其余同名；需本地 8123） |
| `supabase/tests/001–010` | 数据库目录级断言与事务内行为断言（需连 dev；005 为 S83 管理台 RPC/状态目录断言；006 为 S100 举报/申诉 RLS/RPC 状态机断言；007 为 S102 配额删除回退断言；008 为 S109 搜索排序断言；009 为 S112 富文本详情断言；010 为 S114 Markdown 校验对齐断言（7 用例、只读事务）；006–009 为单事务 begin/rollback、自造 dc-test-* 夹具、跑完零残留，010 为 begin read only / rollback 且无夹具；S114 实测 10 套在 dev 全部 exit 0） | `supabase db query --remote=<ref> --yes -f <file>` |

补充：

- 真实浏览器/真实云验证另算，不能用静态检查替代（见 AGENTS §8）。
- 轻量 CI 已就位（见 §C.2）。
- `browser_stub_probe` S115 起固定等待改为事件驱动：预期耗时 **约 186s**（原约 497s）；分段计时用 `DC_PROBE_SEG=1 node community/tests/browser_stub_probe.mjs`（默认关闭，未设时零输出、零行为差异）；`raf2()` 在 headless 页面被 rAF 节流时命中 160ms 兜底，布局断言存在低概率抖动（liu 建议 CI 观察，非阻塞）。

**验证分层（2026-12-03，用户决定）**：不再每轮跑完整浏览器回归，按改动范围分层取证；L0/L1 每轮，L2 按触发条件，L3 仅在触碰 dev 链路时执行：

- **L0 每轮必做**：`python community/tests/static_checks.py`（510 项，约 1.3s）+ 改动模块 `node --check` + `git diff` 审查。
- **L1 每轮按需**：改动区域专项探针 / `browser_probe`（约 43s）。
- **L2 完整浏览器回归**（canonical `browser_stub_probe` 443 断言 + 辅助探针，约 4min；S115 实测 stub 单跑约 186s）：触发条件任一即跑——① 共享/核心模块改动（`base`/`app`/`markdown`/`publish`/路由/auth 等，按 [app-modules.md](app-modules.md) §3 DAG 上游判断）；② 每 3 轮至少一次检查点；③ **push / 上线前强制，无豁免**。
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

- 仓库：`ww2186874-cyber/dianchuang-nav`，`main` 推送至 `52a3008`（92 个提交，含社区与正式站换版）。
- GitHub Pages：
  - 根正式站 `https://ww2186874-cyber.github.io/dianchuang-nav/` → **200**，HTML 资源 **?v=28**（**根站废除前记录**；现根页无 ?v，见 §C.4）；
  - 社区 `https://ww2186874-cyber.github.io/dianchuang-nav/community/` → **200**，资源 **?v=19**（首次上线，之前为 404）；
  - `tools/esp32s3-pin-planner.html` → **200**；`assets/style.css?v=28`、`community/assets/app.js?v=19` → **200**。
  - Pages run `46247865814` success（28s）。
- Supabase Auth（dev `dlveuxllnuydzlpmzcqn`）配置调整：
  - before：`site_url=http://localhost:3000`，`uri_allow_list` 为空；
  - after：`site_url=https://ww2186874-cyber.github.io/dianchuang-nav/`，`uri_allow_list=http://localhost:3000,https://ww2186874-cyber.github.io/dianchuang-nav/,https://ww2186874-cyber.github.io/dianchuang-nav/community/`；`mailer_autoconfirm=true`、`disable_signup=false` 保持。
  - 未改 OSS 桶 CORS（community CSP 已允许 `'self'`、Supabase 与 OSS 域）。
- CI：首次 `static-checks` run `46247867041` success（11s）。
- 安全：未把 Auth access token、key、签名 URL 写入仓库或报告；测试账号已清理。

## C.4 站点结构变更：根站废除（2026-11-29）

- 当前结构：
  - `/` = 极简跳转页（meta refresh + `location.replace('./community/')`），无三栏工作台、无根 CSS/JS；
  - `/community/` = **主站**（成员社区 + 资源库 + 详情 + 成员中心）；
  - `/tools/` = 独立工具页；
  - `/data/links.js` = 社区官方资料共享数据源；
  - `/previews/` = 原型参考，不是正式入口。
- 删除：根专用 `assets/style.css`、`assets/app.js`。
- 必须保留：`data/links.js`、`tools/**`、品牌资产（logo/favicon/字体/og-image/许可文件）、`previews/`、`community/`、`supabase/`、`.nojekyll`。理由：社区页通过 `../data/links.js`、`../assets/logo.png`、`../assets/favicon*`、`../../assets/title-sc.ttf` 复用；`tools/` 是共享工具入口。
- 社区修复：`community/assets/app.js` 新增 `resolveOfficialUrl()`，把 `data/links.js` 中的 `tools/...` 归一化为 `../tools/...`，修复 `/community/` 下官方工具详情 404；`community/index.html` 删除指向 `../index.html` 的回环闸门链接；社区 `?v=20`。
- 验证：社区静态 **129/129**；根跳转断言纳入 `community/tests/static_checks.py`（CI 会跑）。本记录为本地完成状态，Pages 上线核实另见上线报告。

## C.5 全站单一版心（框架条款，2026-11-30，锁定）

**规则**：站内只有一个页面外框，左右线由同一组 token 决定，所有现有与未来视图（含 T20 竞赛页）必须复用。

- token：`--page-pad`（桌面 32px；≤900 为 18px）＋ `--page-max`（桌面 `min(1560px, calc(100vw - 96px))`；≤900 为 `100vw`）。
- 唯一外框：`.container { max-width: var(--page-max); padding: 0 var(--page-pad) }`；顶栏 `.topbar-inner`、页脚 `.footer-inner`、首页分区 `.section` 复用同一组值，因此 brand 左缘 = 内容左线、右上操作右缘 = 内容右线、各视图主块同线。
- **禁止**：任何页面私有的 container/wrap 外框宽度（例如曾存在的 `#view-explore .container`、`#view-wiki .container`、`.wiki-wrap`、`.profile-wrap`、`.app.is-explore` 顶栏特例）；新增视图不得自建第二套版心或顶栏宽度。
- **允许**：框内内容列按可读性收窄——正文段落 72ch/62ch、`.page-panel`（登录/注册/状态/管理表单列 760–1000px）、`.me-panel`、`.hero-inner`；这些是框内内容列，不是页面外框。
- **框内网格**：探索卡网格按框宽 `repeat(auto-fill, minmax(min(300px, 100%), 1fr))`，**禁止视口列数断点**（列数随版心走，不随视口写死）。
- **外壳与 footer**：`.app` 为 flex column + `min-height: 100vh/100dvh`，`#view` 与 `.view` 逐级撑满、footer `margin-top: auto` —— **footer 短内容钉视口底、长内容随文档；禁止 footer 随内容上浮留死白**（也不得用 `min-height: calc(100vh - 140px)` 之类硬撑）。
- 上下文例外：≤900 顶栏隐藏中部导航（既有设计），左右线规则不变。
- 回归口径（改动共享 CSS 后必跑）：
  - `community/tests/static_checks.py` 的 `FRAME1–FRAME3`（token 共用、无页面私有外框、各视图主块挂同一 `.container`）；
  - `community/tests/browser_stub_probe.mjs` 的 `frame_360 / frame_1440 / frame_2550`（`#/`、`#/explore`、`#/wiki`、`#/p/<id>`、`#/k/<id>`、`#/u/<id>`、`#/me` 七路由逐条比对 brand/actions/主块与 container 内容左线、右线）。

## D. 缓存版本号

| 资源 | 当前值 | 规则 |
| --- | --- | --- |
| 根 `index.html` | **无 ?v** | 仅极简跳转页，不加载 CSS/JS/数据；不适用版本号 |
| 社区 `community/` 资源 | **`?v=111`** | 全部登记点位同值（共 26 处：index 22 + tool-run 3 + 深链 1）。点位清单：① `community/index.html` **22 处**——**17 条 CSS 段 link**（`assets/css/{base,home,explore,detail,wiki,profile-base,base-components,upload-avatar,status-apply,admin-base,dialog-toast,responsive,profile-overrides,publish,media-viewer,member,admin}.css`，**顺序即级联顺序**）+ `vendor/supabase-js-2.119.2.min.js`、`config.js`、`../data/links.js`、`assets/api.js`、`assets/app.js` 各 1 处；② `community/tool-run.html` 三处——`assets/tool-run.css`、`config.js`、`assets/tool-run.js`；③ `community/assets/js/v111/base.js` 的工具深链 `toolRunUrl()` 的 `&v=` 参数（跳转 `tool-run.html?post=<id>&v=N`）。**④ 模块版本目录（S96 起）**：前端 14 个模块放在 `community/assets/js/v<N>/`，目录版本必须与 `?v=N` 同值（静态 S96-3 断言），模块之间只允许同目录 `./<name>.js` 相对 import。**⑤ 样式分段（S97 起）**：单文件 `community/assets/community.css` 已退场，样式改由 `community/assets/css/` 下 **17 段**承载——按原文件连续行区间切分、**不重排**，每段首 2 行为段头注释（段号 / 原行区间 / 选择器族），`static_checks.read_css()` 剥离段头后按 link 序拼接成原文本；段目录**不带版本号**，但 17 条 link 必须全部同值 `?v=N`，段序 == link 序 == 级联序（S97-1…7）。升版规则：CSS/JS/数据/config/vendor 任一变化 → 全部登记点位同步 +1 并强刷验证（打包成一轮只加一次；不再只数「六处」）；升版除上述点位外还要 `git mv` 模块目录、改 `assets/app.js` 的 10 条 import 与 `community/tests/static_checks.py` 的 `APP_JS_MANIFEST` 14 条模块路径（+ main = 15 项）（`CSS_SEGMENTS` 17 条只在增删/改名段时改），完整 7 步清单见 [app-modules.md](app-modules.md) §7 |
| `og-image.png` | `?v=26` | 品牌资产保留；仅图片本身变化时升级，不与社区 N 同步 |

注意：改站点名/副标题需同步重生成 `og-image.png`（1200×630）；根跳转页与社区资源版本完全独立。

**S112（富文本后端轮）**：未改 `community/`（S113 前端实现），`?v` 仍 **109**；后端已落地 0031（details 预算 8192→32768、Markdown 子集校验、列表摘要 + `attachment_count`/`image_count`、插图引用校验），Edge `_shared/markdown.ts` 新增后按 §B 全量重部署 dev 20/20 ACTIVE；契约见 [rich-detail.md](rich-detail.md)。

**S109（后端口径轮）**：未改 `community/`，`?v` 仍 **107**、模块仍 **12**（`assets/js/v107/`）。**S110（资源库一次到位）**：升 `?v=108`、模块 **12→13**（新增 `row.js`，见 [wiki-consolidation.md](wiki-consolidation.md) §3/§9.1），26 处点位与 `APP_JS_MANIFEST` 已同轮改，`assets/js/v107` 残留 0。**S111（主页内容 tab）**：升 `?v=109`、模块仍 **13**（`assets/js/v109/`），26 处点位与 `APP_JS_MANIFEST` 同轮改，`assets/js/v108` 残留 0。**S112（富文本后端）**：未改 `community/`，`?v` 仍 **109**、模块仍 **13**。**S113（富文本详情 + 页头收口）**：升 `?v=110`、模块 **13→14**（新增 `markdown.js`，DAG：detail→markdown→base），26 处点位与 `APP_JS_MANIFEST` 15 项同轮改，`assets/js/v109` 残留 0。**S114（富文本编辑体验）**：升 `?v=111`、模块仍 **14**（`assets/js/v111/`），26 处点位（index 22 + tool-run 3 + 深链 1）与 `APP_JS_MANIFEST` 15 项同轮改，`assets/js/v110` 残留 0；后端随 0032 改 `_shared/markdown.ts` 并 20/20 重部署（见 §B 第 9 条）。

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
3. **日志只追加**：`maintenance-log.md` 与 `member-community-changelog.md` 不改历史行、不删证据；更正写新行注明「更正 S<n> / E-xx 结论」。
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
  - **dev 现状（2026-12-02 只读核对）**：20 个 Edge 函数全部 ACTIVE（S100 新增 4 个治理函数；`_shared` 变更后按 §B 20/20 全量重部署）；secrets 14 个名字——自设 7 个（`CLEANUP_TOKEN`、`COMMUNITY_ALLOWED_ORIGINS`、`OSS_ACCESS_KEY_ID`、`OSS_ACCESS_KEY_SECRET`、`OSS_BUCKET`、`OSS_REGION`、`RATE_LIMIT_SALT`）+ 平台注入 7 个（`SUPABASE_ANON_KEY`、`SUPABASE_DB_URL`、`SUPABASE_JWKS`、`SUPABASE_PUBLISHABLE_KEYS`、`SUPABASE_SECRET_KEYS`、`SUPABASE_SERVICE_ROLE_KEY`、`SUPABASE_URL`），**值不读不写**；`OSS_REGION` 据部署记录为 `cn-hangzhou`（`_shared/oss.ts` 按地域拼 endpoint）；3 条 cron（`cleanup-uploads-expired` `:05`、`cleanup-uploads-orphans` `:35`、`purge-rate-counters-daily` `03:17`）全部 active；2 个 Vault secret；13 条 RLS 策略。
  - **dev 现状更新（S114，2026-12-03）**：迁移 `0032_markdown_validation_alignment.sql` 已应用——以 `pg_proc.prosrc`（`_content_markdown_ok` 颜色 token 配对分支 `v_open_token is distinct from v_token`、围栏计入块预算分支）与 `SELECT` 行为抽查（010 的 7 用例：`{accent}a{/warn}` 拒、`{accent}a{/accent} {ok}b{/ok}` 放行、121 围栏拒 / 120 围栏过）实证；`supabase/tests/001–010` 十套在 dev 全部 exit 0；Edge 20/20 全量重部署见 §B 第 9 条；dev 种子基线未动（`posts=300`、`profiles=5`、`attachments=237`、`comments=60`、`reports=2`、`appeals=1`）。**维护事实：本项目没有迁移跟踪表**（`supabase_migrations.schema_migrations` 不存在），迁移应用状态不能查表，只能以 `pg_proc.prosrc` / 目录断言 / 行为断言核验（见 G.2 T48）。
  - **dev 数据基线（S104 长期种子态，2026-12-02 实测）**：`profiles=5`（首管理员 + 4 个 `dc-seed-*` approved 种子成员「种子成员·甲/乙/丙/丁」，bio/direction/homepage_url 均为 `https://example.com/dc-seed/…` 演示值；管理员 bio/direction 亦为演示值）、`auth.users=5`、`profile_private=5`、`posts=300`（published 270 / draft 20 / hidden 10；类型 board80 / driver70 / model50 / tool30 / other30 / route25 / site15）、`comments=60`（种子成员互评，正文前缀 `dc-seed 评论 <n>`）、`attachments=237`（全部 ready）：图片 **184**（39 帖单封面 + 26 帖多图、每帖 3–9 张）、工具帖 HTML **16**（6 个草稿样例 + 10 个「先发布后隐藏」）、混合格式附件 **37**（12 帖多附件、每帖 2–4 个：pdf 8 / zip 3 / stl 11 / text-plain（scad+gcode）9 / 3mf 6）；`reports=2`（pending）、`appeals=1`（pending）、`admin_actions=45`（cleanup_run 20 + post_hide 20 + account_approve 5）、`rate_counters=27` 行（限流窗口残留，`purge-rate-counters-daily` 兜底，不属业务数据）。**时间分布**：270 条已发布帖 `published_at` 落在 2026-09-05 → 2026-12-02（平均约 46.7 天前），`updated_at` 错开；评论时间建在所属帖发布时间之后。**配额**（`quota_bytes_used`，字节）：开发管理员 **662,517**、种子成员·甲 **760,860**、乙 **755,116**、丙 **646,856**、丁 **651,306**；`quota_reserved_bytes` 全 0。**管理台开箱即有 2 条待处理举报 + 1 条待处理申诉。** 种子账号密码只存仓库外 `dc-nav-private/dev-seed-accounts.txt`（值不进仓库、不进报告）；**首管理员首次登录后应立即改密**（`dc-nav-private/dev-first-admin.txt` 只是初始凭据）。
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
| K6 | 上传后置校验在网络抖动时降级 | `upload-complete` 先用 5s 短超时 HEAD；HEAD/Range 超时或网络错误时不再判失败，而是把已真实 201 上传的对象标记为 `ready`，`declared_sha256` 写 64 个 0 作为未二次校验标记，响应 `verified:false`。PostPolicy 仍锁定 key、`content-length-range=[size,size]` 与 `Content-Type`；HEAD 404/大小不符/magic 非法仍失败。残余风险：客户端可把任意字节伪装成声明的 ZIP/PDF/图片类型，服务端未读对象校验 magic；下载仍以附件形式，不内联渲染。恢复跨国读取后应移除降级或改为异步校验。实测 Edge→OSS 探测 10/10 成功（5 HEAD+5 Range，70–428ms），但 `upload-complete` 内 HEAD 仍超时并走降级；4.5MB ZIP/5MB PDF/50KB ZIP/2MB PNG 均 complete 200、ready、verified=false。`declared_sha256=64×0` 是临时标记，正式方案应新增 verified 列（见 T16）。 | `supabase/functions/upload-complete/index.ts` |
| K7 | ~~测试种子数据~~ **已清理（S87，2026-12-02，用户授权）**：原为 `【示例】` 系列 21 条（S65 10 条模型帖含 3 条 STL/SCAD/3MF 附件、S68 10 条其他帖含 1 条 PDF、S69 1 条工具帖 HTML），作者均为 `联调测试M-9c58e3`，连同该账号一起删除；执行脚本 `supabase/manual/seed_cleanup_s65_s68.sql`（S87 已按现有 DB 守卫修正顺序）。**历史口径存档**：这批数据用户曾故意保留（不是待办债务，不删除、不沉底、不改动），清理后不再计入任何验收口径 | 已关闭，记录保留 | Supabase dev `posts` / `profiles` / `auth.users` |

### G.2 待办（按优先级）

| # | 待办 | 说明 |
| --- | --- | --- |
| T1 | ~~上传相关 37 项矩阵系统逐项验收~~ | **已完成（E-14，2026-11-28）**：31 通过 / 4 失败 / 2 未实现 / 0 未验证；失败与未实现子项已转出到 T9–T15 |
| T2 | 浏览器轮：E 组可访问性 + HTTPS F1/F6/F8 | 需真实浏览器 1440/360 与部署环境 |
| T3 | 移动端 ≤900px 设计验收 | 当前仅桌面设计口径 |
| T4 | P6 正式首页换版 | 需用户先确认风格，单独立项 |
| T5 | ~~契约文档分层~~ | **已关闭（S93，2026-12-02）**：`member-community.md` 拆为 spec / acceptance / changelog + 薄索引，执行日志迁入 `maintenance-log.md`；纪律见 §E |
| T6 | ~~轻量 CI~~ | **已关闭（S18，2026-11-29）**：`.github/workflows/ci.yml` 已落地（push / pull_request、`permissions: contents: read`），首次 run `46247867041` success；见 §C.2 |
| T7 | ~~`assets/app.js` 约 304KB 单文件膨胀风险评估~~ | **已关闭（S96，2026-12-02）**：评估结论 = 拆分，而非仅评估。R1–R14 把 311,131 B 的单文件拆成 `assets/app.js`（main，162 行）+ `assets/js/v100/` 12 个模块（最大 `admin.js` 45,030 B，base 23,138 B），依赖方向与 state 归属见 [app-modules.md](app-modules.md)；结构由静态 S96-1…5 与 8 个浏览器探针锁定，`?v=100`。原「若超阈值再讨论拆分」的待办描述作废 |
| T8 | ~~旧 AccessKey 善后~~ | **已关闭（台账卫生）**：旧 AccessKey 已由用户在 RAM 控制台删除，结论见 G.3 S1；如再发现遗留副本需立即作废 |
| T9 | ~~C5 扩展名与 MIME 一致性校验~~ | **已完成（E-16，2026-11-28）**：`899c7d6` 在 `supabase/functions/_shared/attachment_policy.ts` 的 `validateUploadInitInput()` 增加后缀-MIME 比对；stage3-impl 真实重验 mismatch → 400 `VALIDATION_FAILED`、reservations=0，一致 → 200；纯逻辑用例已补 |
| T10 | F9 定时清理 5s 超时 | **已关闭（D1，2026-11-29）**：dev cron 仍为 `cleanup-uploads-expired`（`:05`）/`cleanup-uploads-orphans`（`:35`），`timeout_milliseconds := 30000` 不变。`cleanup-uploads` 冷启动加固：首轮只列 100 个 key、之后 1000/页，单页 8s，整轮 20s 总预算 + 一次 500ms 退避重试；仅改 cleanup-uploads 未改 `_shared`，已单独重部署。dev 部署后首调（冷态）orphans 三次均 **200**：3.15s / 3.61s / 5.56s，均 `scanned=0` 且写 `cleanup_run`；热态 1.76–2.54s。失败审计新增 `metadata.error`（AppError code），保留每小时重试兜底。边界见 G.1 K5（单轮最多 1000 key/50 删除，超 20s 放弃本轮） |
| T11 | C13a 非允许源仍可写入 OSS | **已接受（残余风险，用户同意；E-15，2026-11-28）**：预期已按直传架构实际修正（非允许源不回 CORS 头、对象可能已写入；签名门槛限制写入者身份），残余风险见 §18 C13a |
| T12 | ~~C13b 预检回显任意允许头~~ | **已完成（E-16，2026-11-28）**：用户已在阿里云控制台把桶 `dianchuang-nav-files` 的 CORS `AllowedHeader` 由 `*` 收窄为 `content-type`；复验：允许源 `content-type` 预检 200+`ACAO`，`x-probe-not-allowed` 预检 403 且不回显，非允许源 403；当前直传流程只用 `Content-Type`，不发送自定义头 |
| T13 | C15 缺 ZIP64 样本 | 补一份带 ZIP64 的合法样本与一份尾部截断样本再验 |
| T14 | ~~上传 policy 重签未实测~~ | **已完成（E-17，2026-11-28）**：真实浏览器注入首次 OSS 签名失败（403）→ 前端带同一 `attachment_id` 重签（第 2 次 `upload-init`）→ 重传并 `ready`；见 member-community §20.1 E-17 |
| T15 | C12 管理员删附件 / E6 前端上传 UI | **部分完成，仅余 C12 管理员删附件**：E6 前端上传 UI 已完成（E-17）；C12 属本阶段范围外，需扩展 admin-moderate（未做） |
| T16 | 上传 verified 标记用 `declared_sha256=64×0` | 当前无迁移条件下用 `declared_sha256` 固定 64 个 0 表示未二次校验；语义不直观，后续应新增正式 `verified`/`verification_method` 列并迁移，再移除哨兵值 |
| T17 | ~~`community/README.md` 数字陈旧~~ | **已关闭（S34，2026-11-30）**：目录树、静态检查说明、stub 断言说明三处硬编码（`?v=10`、「113/113」、「122 项」）改为「以脚本输出为准 + 见本文件 §D/§G」，不再硬编码具体数字；历史轮次记录里的 `?v=7/8/9/10` 与旧断言数作为记录保留、不回填 |
| T18 | ~~探索卡暂无真实封面图~~ | **已关闭（S74，2026-12-01；提交 `d32f2db` / `0c547d2`）**：`details.image_ids` 1–9 有序、首位即封面；列表卡有图渲染 `feed-cover`（object-fit cover + lazy），无图保持类型色占位；详情页图集 + lightbox 已落地（S74 验收 258/258、stub 341）。 |
| T19 | ~~根 `README.md` 架构描述陈旧~~ | **已关闭（S88，2026-12-02）**：根 `README.md` 已按当前架构重写为 52 行（根 `/` 只是跳转页 + `community/` 主站 + 目录职责表 + 本地开发 / 测试与纪律 / 文档 / 线上），不再写已废除的根站工作台 `assets/style.css`、`.bg-grid`、`#/c/<id>`、`#/i/<id>` 路由与 1180/1000/720px 断点；站点结构的权威仍是 §C.4 与 AGENTS.md §1 |
| T20 | ~~竞赛页立项（挂起）~~ **立项挂起，不实现** | 用户已批准 IA 预留：导航/页面位置与信息架构待定；赛程、日期等结构化字段需要新表或新数据文件，**碰数据结构必须先经用户批准**；内容就绪前**不挂导航、不写代码**。方案文档已落地（commit `6072b1a` → [competition-proposal.md](competition-proposal.md)），**待用户决策，未写代码** |
| T21 | 管理台删除为软删除，未处理附件/OSS | 0026 的 `admin_content_delete` 只把 `posts.status` 改为 `deleted`（保留行与审计），不删附件行、不删 OSS 对象；作者仍可经 RLS `posts_select_own` 读到自己的 deleted 行（前端成员列表已过滤）。硬删除 + 附件/对象清理需按 §11.6 另立项 | `supabase/migrations/0026_admin_console.sql`、`community/assets/api.js` |
| T22 | ~~管理台暂不做：举报/申诉队列~~ / 成员角色管理、附件/存储管理、审计日志 UI、分级权限 | **部分关闭（S100）**：举报/申诉队列已落地（0028 两表 + 6 策略 + 4 RPC；管理台第三 tab「举报申诉」+ 看板 `reports_pending`/`appeals_pending`；成员端举报入口与 owner 申诉入口）；**余缺**：成员角色管理、附件/存储管理、审计日志 UI、分级权限仍未立项，用户确认后才做 | `supabase/migrations/0028_reports_appeals.sql`、`community/assets/js/v104/admin.js` |
| T23 | ~~管理台契约与实现未同步：`member-community.md §12.2.1` 仍写「只有 application_detail 含私密字段」~~ | **已关闭（S93，2026-12-02）**：`account_history` 行新增 `apply_note` 摘要（截断展示在列表），真名/学号仍只在 application_detail；契约已同步——`member-community-spec.md` §12.2.1 新增 `account_history` / `dashboard_counts` / `admin_content` 三行并写明私密字段口径 | `supabase/functions/admin-read/index.ts`、`docs/contracts/member-community-spec.md` §12.2.1 |
| T24 | 批量批准部分失败只给聚合 toast | 前端逐条串行调用 `admin-review`，失败数聚合提示「已批准 N 个」；不展示具体失败账号与原因，重试需重新勾选。若后续需要逐条结果，改为批量 RPC 或结果明细 | `community/assets/app.js` |
| T25 | 看板「已隐藏」只计帖子 | `admin_dashboard_counts` 的 hidden 仅统计 `posts.status='hidden'`，不含隐藏评论；隐藏评论仍可在详情页处理，管理台无入口 | `supabase/migrations/0026_admin_console.sql` |
| T26 | ~~本地 8123 静态服务空闲被系统回收/重启后缺失~~ | **已关闭（S86，2026-12-01，用户授权持久化）**：Windows 计划任务 `DianchuangNavLocalServer`（当前用户 `12187`、登录触发 + 每 10 分钟重复，InteractiveToken / LeastPrivilege）调用仓库外 watchdog `C:\Users\12187\.dsh\scripts\serve-community-watchdog.ps1`；watchdog 用 `curl` 检查 `/community/` 200 + 标题，异常仅终止命令行含 `http.server` 与本仓库路径的进程后重启。实测：任务创建成功、手动 `/Run` Last Result 0、杀 PID 26308 后 21:28:41 定时拉起新 PID 20884，HTTP 200、标题「电创导航 · 大学生电子创新协会」。脚本/日志均在仓库外，不污染仓库。 | 计划任务 + 仓库外脚本 |
| T27 | OSS 孤儿收敛受阻：5 个测试对象待删（S87 遗留） | S87 删掉种子账号 5 条附件行后，对应 OSS 对象成为孤儿。`cleanup-uploads` 的 orphans 轮次在 2026-12-01 UTC **全天 17 次 scheduled + 4 次手动触发全部 `UPSTREAM_ERROR`（`scanned=0`）**——失败发生在 Edge→OSS `ListObjects` 这一段（同小时 `mode=expired` 全部成功，说明函数本体与令牌/审计链路正常），属跨域列举的网络抖动，不是权限或代码缺陷。历史证据：2026-11-30 有 16 次 orphans 成功并累计删 6 个对象，2026-11-27 成功扫 381 key / 删 12 个，故 cron 具备收敛能力。**处置**：cron `cleanup-uploads-orphans`（`:35` 每小时）继续重试，待某轮列举成功即自动删除这 5 个对象；无需改代码。**残余**：对象在私有桶 `u/73e52077…/` 前缀下、无 DB 行引用，不泄露任何内容，仅占存储配额。下次排查可用 `admin_actions` 里 `action='cleanup_run' and metadata->>'mode'='orphans'` 的 `error` / `deleted` 字段判定是否已收敛。 | `supabase/functions/cleanup-uploads/index.ts` |
| T28 | ~~`previews/README.md` 仍写根站三栏工作台~~ | **已关闭（S99，2026-12-02）**：L20 改为「根 `/` 只是跳转页（meta refresh + JS 跳到 `./community/`）；主站是 `community/`（成员社区 + 资源库，需 HTTPS）」。其余 L9/L13 的「知识库」是**原型 08 自身的页面/顶栏命名**（原型内保留，禁改区），不改 | `previews/README.md` |
| T29 | ~~`data/links.js` 头注释仍指向根站 SVG sprite~~ | **已关闭（S99，2026-12-02）**：头注释改为「分类 icon（数据元信息，仅作图标名标记；当前前端不读取该字段）… 社区资源库按分类 id 映射图标（`wiki.js` 的 `wikiTabIcon`）…」；同时把两处旧深链注释 `#/i/<id>` / `#/i/<资料包id>` 改为 `#/k/<id>` / `#/k/<资料包id>`（社区资源库官方资料详情）。**仅注释行**，数据条目零改动：改前后 `window.NAV_DATA` 的 JSON 逐字相等（3026 字符，6 分类 / 4 条目 / 4 资料包） | `data/links.js` |
| T30 | ~~`AGENTS.md` 口径漂移两处~~ | **已关闭（S99，2026-12-02）**：① §6 改为「**`assets/resources/` 是 `.gitignore` 忽略的用户私有目录**：不读取、不修改、不删除、不 `git add`、不提交。它不进版本库，`git status` 默认也不显示（只有 `git status --ignored` 才会列出），核验时不把它当作「未跟踪产物」」（`git check-ignore -v` 实测命中 `.gitignore:1:assets/resources/`）；② 命名统一为「资源库」：§1 主站定位、§3 路由句、§4 原型 08 说明、§8 验证要求共 4 处「知识库」全部改为「资源库」（路由键 `#/wiki`、目录名 `08-knowledge-profiles` 等**代码键不动**）。同轮把 `community/README.md`、`community/tests/static_checks.py` 检查标题的旧名一并清零（静态检查里 `"知识库" not in …` 是**旧名断言字面量**，刻意保留并加注说明） | `AGENTS.md`、`community/README.md`、`community/tests/static_checks.py` |
| T31 | ~~`supabase/manual/edge/node_load_check.mjs` 只加载 15 个函数~~ | **已关闭（S100，2026-12-02）**：已补 `admin-content-write`（T31）与 S100 的 4 个治理函数，`node_load_check` 现覆盖 **20/20** 个 Edge 函数，`node_load_check.mjs` 运行输出 20 个函数可加载 + CORS 预检通过 | `supabase/manual/edge/node_load_check.mjs` |
| T32 | ~~`supabase/README.md` 目录描述滞后~~ | **已关闭（S100，2026-12-02）**：已同步为 `migrations/0001–0028`（含 0023 缺号说明）、**20 个** Edge 函数清单、`tests/001–006`；`?v` 当前值仍只在 maintenance §D 维护 | `supabase/README.md` |
| T33 | `community/assets/api.js` 仍导出已废弃的 `toolServeUrl` | S70 起工具走独立运行页 `tool-run.html`，`toolServeUrl`（api.js L432 定义、L667 导出）全仓无调用点（static `S69-5` 只断言 app.js 不含它）。删除属代码清理、需单独一轮回归，本轮只登记 | `community/assets/api.js` |
| T34 | ~~成员主页计数被取数上限截断~~ | **已关闭（S94，2026-12-02）**：迁移 0027 提供键集分页 RPC + 计数矩阵（`posts_list_published` / `posts_counts_published` / `posts_count_published` / `posts_list_mine` / `posts_counts_mine` / `posts_count_mine`）；首屏只取一页、计数来自服务端矩阵（状态∩类型，全部=Σ五类），与已加载行数无关；探索 / 资源库成员条目 / 成员主页三列表均为「首屏一页 + 加载更多」。 | `supabase/migrations/0027_list_pagination.sql`、`community/assets/app.js`、`community/assets/api.js` |
| T35 | ~~前端 key 体系统一为 publishable（legacy anon key 退出 config）~~ | **已关闭（S92，2026-12-02）**：`community/config.js` 双环境的 `supabaseAnonKey` 均为 `sb_publishable_`，不再出现 `eyJ` JWT anon key；prod 的 URL/key 逐字保留未改；由 D2/S92-4 断言与 G1 敏感模式扫描兜底（D2 的 legacy `eyJ` 豁免已移除）。 | `community/config.js`、`community/tests/static_checks.py` |
| T36 | ~~新建 checkout / 新 worktree 下 vendor 的 UMD SHA256 校验失败（行尾被 autocrlf 转换）~~ | **已关闭（S94，2026-12-02）**：根因是 Windows `core.autocrlf=true` 时新检出把 `community/vendor/*.js` 转成 CRLF，与 `vendor/SHA256SUMS.txt` 的 LF 哈希不符（主工作树因历史检出保持 LF 才一直绿）。修复：新增仓库根 `.gitattributes` 一行 `community/vendor/*.js -text`；在临时 git worktree 的新检出上复验 F1 绿（vendor 保持 LF），验毕清理 worktree。 | `.gitattributes` |
| T37 | 中文 1–2 字关键词的搜索召回与性能 | 0027 的服务端搜索用 `ILIKE '%q%'` + pg_trgm GIN；trgm 对 1–2 字中文词基本不产生可用索引项，实际退化为全表扫描（召回正确、成本随行数增长）。万级行下的延迟未测，也未引入分词 / `tsvector`。属搜索能力边界，另立项（task 队列），本轮只登记。 | `supabase/migrations/0027_list_pagination.sql` |
| T37-注 | 搜索字段扩展后的索引与 10k 行性能（S109 追加，并入 T37 跟踪） | 0030 把 `p_q` 扩到 title/summary/body/site_name/why/tags/作者昵称，并为 `profiles.nickname`、`details.site_name`、`details.why` 建 trgm GIN、为 `published×(updated_at,id)` 建键集索引；**tags 的 token 子串无索引路径**（多词且命中 tags 时退化为对命中集的行扫描）；10k 行下的计划与延迟**仍未压测**（dev 300 帖实测：多词搜索 8.3ms/20 行，属小数据量口径，不能外推）。结论与 T37 一致，不改变「召回正确、成本随行数增长」。**S112 追加**：列表 RPC 每行新增两个 scalar count 子查询（`attachment_count`/`image_count`）与 `_content_markdown_plain` 摘要计算，10k 行下的成本同样未压测。 | 0030_wiki_search_sort.sql；wiki-consolidation.md §1.4；0031_rich_detail_backend.sql |
| T38 | ~~spec 管理台「本地更新」行与 S83 实现相反~~ | **已关闭（S97，2026-12-02）**：按 S83 实现口径裁决——spec §10.3 改为「审批成功后静默重取列表（不清列表、不闪骨架）+ 看板计数，由服务端结果收敛；**不做**本地移除 + 本地改计数」，并同步把相邻的「管理首载并行」更正为「先 `getMyProfile` 鉴权、通过后列表与看板同拍发起」、「详情缓存」补「手动刷新不清缓存」、「手动刷新」补「非静默取数 + 失败落错误块 + 重试」。理由：本地更新会与状态筛选、分页偏移、`has_more` 与服务端计数漂移；S96 探针已按实现口径钉住（`admin_no_refetch_probe` 3 次 `admin-read`、骨架 0 次；`admin_parallel_cache_probe` 先鉴权后取数）。 | `docs/contracts/member-community-spec.md` §10.3、`community/assets/js/v<N>/admin.js` |
| T39 | ~~`community/README.md` 多节口径陈旧（拆分前 + 旧管理台行为）~~ | **已关闭（S97，2026-12-02）**：已同步 ① 文件清单 → main + `assets/js/v<N>/` 12 模块 + 8 个探针 + harness；② 版本目录治理与 `?v` 一律指向 §D（文首声明历史 `?v` 为当轮记录，不再硬编码当前值）；③ 探针入口 → canonical 347 + 真页面 + 6 专用 + `DC_DEBUG_URL`/`DC_LOCAL_ORIGIN`/`__missingApi` 纪律；④ 双环境 CSP 与 16 个 Edge 函数；⑤ 管理台/状态页现口径（静默重取、先鉴权后取数、刷新失败落错误块 + 重试、approved 跳本人主页）及 T6/T8 用例；⑥ 顺带修正两处失真陈述（附件上传已上线、列表分页已落地）。**保留**：历史轮次的 `?v=7/8/9/10`（文首已声明为历史值）；「知识库」旧称已于 **S99（T30）** 统一改为「资源库」。 | `community/README.md` |
| T40 | ~~`profiles.quota_bytes_used` 无删除兜底：绕过 Edge 的直接删行会留下「无附件却占配额」~~ | **已关闭（S102，2026-12-02）**：迁移 `0029_quota_delete_fallback.sql` 在 `attachments` 加 `AFTER DELETE` 触发器 `attachments_refund_quota_on_delete`（`security definer` + 固定 `search_path`，不授任何角色 EXECUTE，仅触发器调用）：仅当 `OLD.quota_settled = true` 时回退 `profiles.quota_bytes_used`（`greatest(0, used - size)` 防漂移；写 profiles 失败不阻断删除）。**双扣防护**经代码核实 + dev 实测：`release_upload` 的 `deleting → deleted` 分支在**同一个 UPDATE** 里既扣 `used` 又置 `quota_settled=false`，正常释放路径处理过的行再被物理删除时触发器为空操作；`attachments_settled_flag` 约束保证 `settled=true` 只出现在 `ready/deleting`（即已计入 used）。dev 证据（事务内实测后 rollback）：seed 1400 → `release_upload(deleting)` 1400 → `release_upload(deleted)` 1000 → 物理删行 **1000（不双扣）** → 直删一条 `settled=true/size=1000` 行 **0（回退一次）**；反证：临时 disable trigger 后直删 used 保持不动。dev 历史残留已在 S100 对账（1204 → 0）。行为断言见 `supabase/tests/007_quota_fallback_checks.sql`（单事务 begin/rollback，零残留）。 | `supabase/migrations/0029_quota_delete_fallback.sql`、`supabase/tests/007_quota_fallback_checks.sql` |
| T41 | dev 上无 `Authorization` 的请求仍进入函数体 | 本轮核验发现：对 dev 不带 JWT 调用治理函数会返回业务错误码（而非网关 401），与既有函数同款行为；`verify_jwt` 在当前 dev 的网关口径未能据此区分。需单独核查「网关签名/JWT 校验配置 vs 函数内 `requireUser/requireAdmin` 兜底」两层边界，本轮不改，登记待专项（不得据此宣称「无鉴权可写」——函数内仍实时校验）。 | `supabase/config.toml`、`supabase/functions/_shared/auth.ts` |
| T42 | owner 被隐藏评论缺 UI 申诉入口 | 0028 的 `appeals` 只对 `post` 目标开放（`appeal-create` 校验），但产品上「我的评论被隐藏」同样需要申诉路径；数据库/Edge 已有 comment 目标判定的基础，缺「我的评论」列表与入口。是否加「我的评论」tab 属产品决策，登记待定。 | `community/assets/js/v104/profile.js`、`supabase/migrations/0028_reports_appeals.sql` |
| T43 | ~~加载更多「自动加载」只接了探索页（成员主页/资源库仍是按钮追加）~~ | **已关闭（S107，2026-12-02）**：`base.createLoadMoreController` 已接入**四条路径**——探索（S106）、成员主页作品、成员主页资源分享（两路子请求任一失败即 ok=false）、资源库（浏览态列表 + 搜索态分组，共用同一实例）；公开主页资源分享原先按 `[data-id]` 去重的缺陷（公开行无 `data-id`，会重复追加）同轮改为视图内 `renderedShareIds` 去重。哨兵位置沿用零高哨兵、`.btn-row .load-more-row` 结构不变（CSS 零改动）。 | `community/assets/js/v107/profile.js`、`community/assets/js/v107/wiki.js` |
| T44 | ~~`supabase/manual/edge/` 的 Dashboard 单文件 bundle 自 2026-11-26 起未再生成，`manual/edge/static_checks.py` 长期红~~ | **已关闭（S108，2026-12-02，b 方案：删死路径）**：7 个 `*.index.ts` bundle + `generate_edge_bundles.py` + `manual/edge/static_checks.py` 全部 `git rm`；`node_load_check.mjs` 改为 **20 个入口全部加载生产源**（实测 `PASS: 20 Edge functions load from production sources …`、exit 0）；§B 增第 8 条硬禁止；spec 文件清单与 `supabase/README.md` 同步；CI 原本未引用该比对器（`ci.yml` 4 项不含它），无需移除。**T44-A 证据**：bundle 内联块逐行等于 `8cf3dff`（2026-11-26）源，漂移自 S83（`1e90870`：validate 289→387、admin-read 242→460）起、S100（`d46edcc`：387→499 / 460→674）扩大；红点不是 S100；dev 20/20 函数 `UPDATED_AT=2026-12-02 03:42–03:51Z`、VERSION 3/1，线上已最新，**无需重部署**。历史留档靠 git（`8cf3dff`），不另存 zip。 | `supabase/manual/edge/`、`supabase/README.md`、`docs/contracts/member-community-spec.md`、`docs/contracts/maintenance.md` |
| T45 | 资源库搜索结果渲染多一跳：`q` 生效后 `afterLoad()` 先等计数 RPC 再 `paint()` | S110 收尾诊断（headless stub + CDP，临时脚本不入库）：输入 `电源` → hash 写入 ~0.9–1.1s（debounce 200ms + 列表两路 RPC），清除按钮可见 **0.60s（同页二次搜索）–1.12s（首搜）/最大 1.99s（切 tab 后探针实跑）**——`paint()` 被 `posts_count_published` 再推迟一跳。终态（hash/input/按钮/共 N 条）全部正确，**非正确性缺陷**；慢网/低配下搜索首帧与「清除」入口会多等一个 RTT。建议后续把 `paint()` 提前到列表数据到达即绘（`共 … 条` 异步回填，`paint({total})` 已支持该形态），并补一条时序探针断言。本轮不改实现（保持 leo 已验证行为，避免扩大范围）。 | `community/assets/js/v109/wiki.js`（`afterLoad` / `computeTotal` / `paint`） |
| T46 | ~~旧派工规则：必须显式传 `provider`/`model`/`reasoning_effort`、按工种指定模型~~ | **已关闭（跨项目治理同步，agent-team，2026-12-03；commit `5ee9e2f`）**：agent-team bundle 已把子代理路由下沉为运行配置硬默认（`tool-subagent` 的 `agentOptions`），**三字段全省略即得正确路由与最高思考档**；源码取证（`dsh-tool-subagent` / `dsh-subagent`）确认「只给 `provider`+`model` 而漏 `reasoning_effort`」会让思考被静默关闭，因此「每次必须显式传参」反而提高踩坑率，且不再按工种分配模型。`AGENTS.md` §5 删除该两条，改写为「派工默认省略路由三字段，由当前运行配置承载；确需覆盖时三者一起传」+「不按工种分配模型」，标题「分工与模型」→「分工与派工」；§6 Git 纪律与其他章节逐字节未改（+3/−4，1 处 hunk）。 | `AGENTS.md` |
| T47 | ~~`AGENTS.md` §6 集成人条款点名模型（`qianwen` / `deepseek-v4.1-flash-1017`）~~ | **已关闭（跨项目治理同步，agent-team，2026-12-03，续；本笔提交，见 [maintenance-log.md](maintenance-log.md) 末行）**：按用户当轮明确指令，§6 三处（提交执行动作、「小步提交」的唯一集成子代理、push 执行）统一改为角色口径「主协调指定的唯一集成子代理」，不再点名任何模型或 provider；「只有用户明确要求才 push」与「主会话不亲自执行 add/commit/push」等纪律语义未变。**接 T46**：T46 所写「§6 未改」仅指 T46 当轮，本行为同一治理同步的后续修订；改后 `AGENTS.md` 全文不再出现模型字面值。 | `AGENTS.md` |
| T48 | 项目无迁移跟踪表：迁移应用状态不可查表（维护事实，非缺陷） | **S114 核验**：dev 不存在 `supabase_migrations.schema_migrations`（历史迁移经 SQL Editor / `db query` 手工执行，未建立 CLI 迁移历史）。因此「某迁移是否已应用」不能查表判定，只能以 `pg_proc.prosrc`（函数定义逐字比对）、`supabase/tests/0NN` 的目录/行为断言核验；S114 的 0032 即以 prosrc + 010 的 7 条行为断言实证。新增迁移仍按编号手工执行并补对应 `tests/0NN`，执行事实记 [maintenance-log.md](maintenance-log.md)。 | 见 §F「dev 现状更新（S114）」 |
| T49 | `#/me` → `#/u/<self>` 重定向丢 query（低优先） | **S111 既有行为，S114 不修**：获批用户进入 `#/me`（含 `?tab=drafts` 等 query）时 `profile.js` L1035–1039 用 `history.replaceState` 跳到 `#/u/<self>`，不携带原 query，深链 tab 意图丢失（落回默认作品 tab）；保存/发布主路径不受影响。S114 的 stub 探针已按实际落点接受 `#/u/<self>`。修法：重定向时白名单拼接原 query（`tab`/`status`）并补深链断言。 | `community/assets/js/v111/profile.js` |
| T50 | `md_image_resign` 静默循环无显式上限（测试探针健壮性，低优先） | **S115 登记**：该用例在测量窗前等自然重签静默（最多 600ms 无新调用即继续，每次新调用会重置静默计时），再按 `targetId` 过滤断言 `calls <= 1`（阈值与 400×2 窗未动）。若产品持续重签或夹具持续产生下载调用，静默循环会一直等，最终由探针全局 20s CDP 超时兜底（`PROBE_ERROR`）——不会挂死、也不会静默放行，但不是干净的断言失败。建议后续给静默循环加显式 3s cap，超限时在 detail 附 calls/ids/时间窗证据。 | `community/tests/browser_stub_probe.mjs`（`md_image_resign`） |
| T40-注 | dev 配额对账（S100） | dev 上 `profiles.quota_bytes_used` 与实际附件不一致的历史残留已对账（1204 → 0，业务数据 0 附件）。**根因已于 S102 由 0029 触发器根治**（见 T40 行）；本行仅保留 S100 的对账事实。 | `supabase/migrations/0026_admin_console.sql` |

### G.3 已解决（S1–S93）

见 [maintenance-log.md](maintenance-log.md)（只追加）：执行日志按轮次记录解决了什么、证据与边界。本文件只保留已知边界（G.1）与待办债务（G.2）。

---

## H. 每轮收尾动作（强制）

1. 跑与该轮相关的测试入口（§C），记录命令与真实输出/exit code。
2. `git status` 确认只有预期文件、无临时产物、无敏感值。
3. 更新台账：新增债务写进 G.2，关闭项**追加到 [maintenance-log.md](maintenance-log.md)**（G.3 只是指针），新边界写进 G.1。
4. 契约若有变更，同轮更新 spec / acceptance 并在 [member-community-changelog.md](member-community-changelog.md) 追加一行（§A 第 7 条、§E）。
5. 在 commit message 与报告里写清：改了什么、验证到哪、还缺什么（不把未验证写成已通过）。
6. 需要部署时，遵守 §B（共享代码改动 → 全量重部署 + 重验）。

### H.1 回滚点映射（S99 历史链重建后，2026-12-02）

S99 收尾时发现提交消息里的 BEL 事故并重建历史链（详见 [maintenance-log.md](maintenance-log.md) 的 S99-勘误 行）。**S96–S99 的回滚点一律用下表「新 hash」**；旧对象仅作历史引用保留（`git gc` 前可回退），保命 tag `backup/s99-pre-rebuild` → `6716e88`（旧 S99 文档笔；已按 S101 验收结论删除）。

| 轮次 / 内容 | 旧 hash | 新 hash | 各笔 diff |
| --- | --- | --- | --- |
| S96 文档收尾 | `c421bcf` | `ae5e7df` | 7 files, +20/−5 |
| S97 README 口径同步 | `becbca5` | `bd11547` | 1 file, +89/−70 |
| S97 T38 裁决（spec §10.3） | `c589518` | `1905227` | 5 files, +10/−8 |
| S97 CSS 按域拆 17 段（iris） | `550ee74` | `b94d293` | 35 files, +3652/−3384 |
| S98 结构契约（§D/§7/§7.1） | `6e16644` | `915cbb5` | 2 files, +65/−30 |
| S98 规格与台账 | `bb1f523` | `366df63` | 4 files, +15/−4 |
| S99 命名专项 + 陈旧描述 | `d557488` | `362f223` | 20 files, +71/−68 |
| S99 命名与陈旧描述台账 | `6716e88` | `1f75d8c` | 6 files, +25/−22 |
| S105 加载更多仅追加（探索/主页/资源库三路径） | — | `b8fe005` | 12 模块 + main + tests + docs，详见该行 |
| S106 加载更多控制器（base）+ 探索单路径自动加载（含 S105 S106 交接诊断与拆小决策） | — | `8059cd9` | 12 模块目录 v105→v106 + main + index/tool-run 版本点位 + tests + docs，详见该行 |
| S107 四路径加载更多接入（成员主页作品/资源、资源库浏览态+搜索态分组；T43 关闭） | — | `87a71a7` | 12 模块目录 v106→v107 + main + index/tool-run 版本点位 + tests + docs，详见该行 |
| S109 资源库后端口径统一（搜索多词 AND + 昵称/tags/site_name/why、p_sort 两态）+ S110 契约定稿 | — | `94dbf45` | 0030 迁移 + 008 测试 + wiki-consolidation v1.0 + spec/app-modules/maintenance/log，community/ 零改动 |
| S110 资源库一次到位（row.js 共享行 / 计数 / 搜索 / 排序 / src 全 tab / 返回恢复 / 命名与死代码；收尾 `wiki_search_clear` 断言等待口径修复） | — | `78513fe` | 模块目录 v107→v108（12→13，新增 row.js）+ main + index/tool-run 版本点位 + CSS 段（iris）+ tests + docs，详见 maintenance-log「S110」行 |
| S111 成员主页内容 tab（作品 / 资源分享平级 tab + 服务端计数 + 深链/来源返回 + 各 tab 独立加载更多） | — | `7d5c632` | 模块目录 v108→v109（仍 13）+ main + index/tool-run 版本点位 + tests + docs，详见 maintenance-log「S111」行 |
| S112 富文本详情后端（details 32768B / Markdown 子集校验 / 列表摘要 + attachment_count·image_count / 插图引用校验 / rich-detail 契约 v1.0） | — | `129e818` | 0031 迁移 + 009 测试 + Edge `_shared/markdown.ts` + 20 函数重部署 + 契约/spec/tests/docs；`community/` 零改动、`?v` 仍 109，详见 maintenance-log「S112」行 |
| S113 富文本详情前端 + explore/wiki 页头收口（markdown.js / 图集置顶 / rail 附件 / 重签 / 页头两行 / clamp1 / 角标） | — | 本笔提交（见 maintenance-log「S113」行） | 模块目录 v109→v110（13→14，新增 markdown.js）+ main + index/tool-run 版本点位 + CSS 段（iris）+ tests + docs，详见该行 |
| S114 富文本编辑体验与校验对齐（Markdown 工具栏 / 实时预览 / 结构校验 / 预算提示；三条裁决客户端/Edge/DB 对齐；本轮修复 3 项 + 探针假设修正 4 处；T48/T49 登记） | — | 本笔提交（见 maintenance-log「S114」行） | 模块目录 v110→v111（仍 14）+ main + index/tool-run 版本点位 + 0032 迁移 + 010 测试 + Edge `_shared/markdown.ts` + 20 函数重部署 + tests/docs，详见该行 |
| S115 浏览器 stub 探针提速（事件驱动等待 + frame 段单次导航 + bringToFront + md_image_resign 夹具精确化；443×2 两连绿、断言零弱化；T50 登记；验证分层入册） | — | 本笔提交（见 maintenance-log「S115」行） | 仅 `community/tests/browser_stub_probe.mjs`（测试-only，+336/−287；不升 `?v`、产品/DB/Edge 零改动）+ 文档/AGENTS；详见该行；**回退 = 撤销本提交，无产品/DB 影响** |

- S112（富文本后端：`0031_rich_detail_backend.sql` + `009_rich_detail_checks.sql` + `rich-detail.md` 契约 + Edge `_shared/markdown.ts` 与 20 函数重部署）：回滚点 = 本轮提交父提交 `7d5c632`；DB 侧回滚前必须先处理 >8192B 的 details 行，再按 0031 头部 down 路径重建（迁移头已写明）。
- S114（富文本编辑体验：`markdown.js` 客户端校验/编辑器 + 0032 + 010 + Edge 对齐 + 20/20 重部署）：回滚点 = 本轮提交父提交 `76768fc`；**前端回退 = 撤销本提交**（`community/` 与 26 处版本点位一并回到 v110）。注意 0032 已改 dev DB 校验行为（颜色开闭同 token、围栏计入块预算）：仅回退代码而不处理 DB，会让 Edge/DB 与前端提示口径不一致——需评估是否在同一事务内恢复 0031 的 `_content_markdown_ok` 定义（0032 头部 down 路径已写明）。
- S109（后端口径统一：`0030_wiki_search_sort.sql` + `008_search_sort_checks.sql` + `wiki-consolidation.md` 契约）：回滚点 = 本轮提交父提交 `014017b`；本轮 commit hash 已回填本表 = **`94dbf45`**（提交消息含「S109」，可 `git log --grep=S109`）。
- 校验口径：新旧对象 `git diff` 全为空（树完全一致）；各笔 `git show --stat` 与原对象逐笔一致；`5caf151..1f75d8c` = 25 笔、全链 276 笔消息控制字符 0（截至 S99 台账笔 `1f75d8c`；含勘误文档提交 `4f46f63` 为 26 笔 / 277 笔，后续轮次另计）。
- 中间产物（已弃用，勿引用）：`70575dd`、`aa4ba61`（首次重写的错误父链）、`85308bb`、`41bafa3`、`fe16257`（S99 首次提交尝试）。
