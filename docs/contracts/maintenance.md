# 电创导航 · 维护约定与债务台账

> 本文件是「怎么安全地继续维护这个项目」的操作约定 + 一份诚实的债务清单。
> 目标：任何人（或任何代理）接手时，能在不改坏东西的前提下继续干活。
> 约定：每轮收尾必须更新本文的债务台账（新增/关闭项），并在 commit message 中说明。
> 事实来源：本文件只写已被仓库或 dev 实测证实的内容；未验证的推断不写入。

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

---

## B. 部署纪律（本次踩坑固化）

**事实**：Supabase Edge Functions 部署时会把 `_shared/*` **内联**进每个函数产物。

因此：

1. 改 `supabase/functions/_shared/**` 任一文件后，**必须逐个重部署所有依赖它的函数**，否则线上仍是旧内联代码——只部署「改动那个函数」不生效。
2. 默认口径：**改共享代码 = 全量重部署 + 重验**（至少重跑一次真实链路或对应冒烟）。
3. 部署前确认 `supabase/config.toml` 的逐函数 `verify_jwt` 与预期一致；例外只有 `attachment-download-url` 与 `cleanup-uploads`（`false`），其余 `true`。
4. 部署命令：`supabase functions deploy <fn> --project-ref <ref> --yes`；secrets 用 `supabase secrets set --yes`。
5. 任何部署轮结束都要记录：部署了哪些函数、secrets 是否变更（只记名字不记值）、冒烟结果。

---

## C. 测试纪律

**新功能必须带测试**：至少静态检查 + 纯逻辑用例各一处，否则不视为完成。

现有测试入口（本地，无需网络/云）：

| 入口 | 覆盖 | 运行 |
| --- | --- | --- |
| `supabase/functions/tests/static_checks.py` | Edge 源码静态契约（错误码/头/无外部 import/无 `select=*`/config 一致性） | `python supabase/functions/tests/static_checks.py` |
| `supabase/functions/tests/run_pure_cases.ts` | 纯逻辑（校验/映射/CORS/状态机镜像） | `node --experimental-strip-types supabase/functions/tests/run_pure_cases.ts` |
| `supabase/manual/edge/node_load_check.mjs` | 生成物可加载性 + CORS 预检 | `node --experimental-strip-types supabase/manual/edge/node_load_check.mjs` |
| `community/tests/static_checks.py` | 前端静态契约（CSP/无 inline/敏感模式/vendor/根跳转/探索版心卡脚等 140 项） | `python community/tests/static_checks.py` |
| `supabase/tests/001–004` | 数据库目录级断言与事务内行为断言（只读 DO 脚本，需连 dev） | `supabase db query --remote=<ref> --yes -f <file>` |

补充：

- 真实浏览器/真实云验证另算，不能用静态检查替代（见 AGENTS §8）。
- 轻量 CI 已就位（见 §C.2）。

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
  - `/community/` = **主站**（成员社区 + 知识库 + 详情 + 成员中心）；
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
| 社区 `community/` 资源 | **`?v=56`** | `community/index.html` 六处同值；CSS/JS/config/vendor/data 任一变更 → 六处整体 +1 并强刷验证 |
| `og-image.png` | `?v=26` | 品牌资产保留；仅图片本身变化时升级，不与社区 N 同步 |

注意：改站点名/副标题需同步重生成 `og-image.png`（1200×630）；根跳转页与社区资源版本完全独立。

---

## E. 契约文档分层（待办）

`docs/contracts/member-community.md` 已 **1700+ 行**，同时承担「规格 / 验收矩阵 / 执行日志（E-01…E-13）/ 变更记录」四种用途，继续追加会让检索与评审变慢。

建议（本轮不做，记为债务）：

1. 长期拆为三份：`member-community.md`（规格+矩阵）、`member-community-evidence.md`（E-xx 执行日志）、`member-community-changelog.md`（变更记录）。
2. 拆分时保持「只搬不改」：内容原文迁移，链接互指，版本号连续。
3. 拆分前先冻结一轮：只允许追加 E-xx，不允许改规格正文。

---

## F. 敏感信息与环境事实（脱敏）

- **密钥只存在两处**：Supabase Edge secrets（OSS AK、`CLEANUP_TOKEN`、`RATE_LIMIT_SALT` 等）与阿里云 RAM（AK 本体）。**绝不进 Git、聊天、报告、截图。**
- 临时凭据只放仓库外（如 `D:\资料\` 或 `%TEMP%`），用完即删；报告只写「已建/已删/已挂/已撤」。
- Supabase CLI：`C:\Users\12187\AppData\Local\SupabaseCLI\supabase.exe`（**不在 PATH**），已登录；默认 `db query` 连只读角色，写性会话需 `--yes`。
- dev 项目：ref `dlveuxllnuydzlpmzcqn`（`dianchuang-community-dev`）。**只碰 dev**，不碰生产。
- 对象存储：阿里云 OSS，桶 `dianchuang-nav-files`，地域 `oss-cn-hangzhou`，私有桶 + 签名 GET（TTL 120s）。
- RAM：用户 `dc-nav-oss`，最小权限策略 `dc-nav-oss-minimal`（Get/Delete/Put 限 `u/*`，ListObjects 限 `u/` 前缀）。
- 真实数据（`profiles=15`、`posts=4`、`comments=1` 及既有管理员）**只读**；写入只允许落在临时 `dc-test-*` 数据上，结束删除并核对基线。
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
| K7 | 测试种子数据（`【联调测试】` 系列、作者 `联调测试E-v3f63i` 等） | **用户故意保留的种子，待用户决定清理**；不是待办债务：不删除、不沉底、不改动，也不计入探索页「真实数据量」以外的任何验收口径 | Supabase dev `posts` / `profiles` |

### G.2 待办（按优先级）

| # | 待办 | 说明 |
| --- | --- | --- |
| T1 | ~~上传相关 37 项矩阵系统逐项验收~~ | **已完成（E-14，2026-11-28）**：31 通过 / 4 失败 / 2 未实现 / 0 未验证；失败与未实现子项已转出到 T9–T15 |
| T2 | 浏览器轮：E 组可访问性 + HTTPS F1/F6/F8 | 需真实浏览器 1440/360 与部署环境 |
| T3 | 移动端 ≤900px 设计验收 | 当前仅桌面设计口径 |
| T4 | P6 正式首页换版 | 需用户先确认风格，单独立项 |
| T5 | 契约文档分层 | 见 §E |
| T6 | 轻量 CI | 见 §C |
| T7 | `assets/app.js` 62KB 单文件膨胀风险评估 | 只评估不改写；若超阈值再讨论拆分 |
| T8 | 旧 AccessKey 善后 | 已由用户删除，见 G.3；如再发现遗留副本需立即作废 |
| T9 | ~~C5 扩展名与 MIME 一致性校验~~ | **已完成（E-16，2026-11-28）**：`899c7d6` 在 `supabase/functions/_shared/attachment_policy.ts` 的 `validateUploadInitInput()` 增加后缀-MIME 比对；stage3-impl 真实重验 mismatch → 400 `VALIDATION_FAILED`、reservations=0，一致 → 200；纯逻辑用例已补 |
| T10 | F9 定时清理 5s 超时 | **已关闭（D1，2026-11-29）**：dev cron 仍为 `cleanup-uploads-expired`（`:05`）/`cleanup-uploads-orphans`（`:35`），`timeout_milliseconds := 30000` 不变。`cleanup-uploads` 冷启动加固：首轮只列 100 个 key、之后 1000/页，单页 8s，整轮 20s 总预算 + 一次 500ms 退避重试；仅改 cleanup-uploads 未改 `_shared`，已单独重部署。dev 部署后首调（冷态）orphans 三次均 **200**：3.15s / 3.61s / 5.56s，均 `scanned=0` 且写 `cleanup_run`；热态 1.76–2.54s。失败审计新增 `metadata.error`（AppError code），保留每小时重试兜底。边界见 G.1 K5（单轮最多 1000 key/50 删除，超 20s 放弃本轮） |
| T11 | C13a 非允许源仍可写入 OSS | **已接受（E-15，2026-11-28 经用户同意）**：预期已按直传架构实际修正（非允许源不回 CORS 头、对象可能已写入；签名门槛限制写入者身份），残余风险见 §18 C13a |
| T12 | ~~C13b 预检回显任意允许头~~ | **已完成（E-16，2026-11-28）**：用户已在阿里云控制台把桶 `dianchuang-nav-files` 的 CORS `AllowedHeader` 由 `*` 收窄为 `content-type`；复验：允许源 `content-type` 预检 200+`ACAO`，`x-probe-not-allowed` 预检 403 且不回显，非允许源 403；当前直传流程只用 `Content-Type`，不发送自定义头 |
| T13 | C15 缺 ZIP64 样本 | 补一份带 ZIP64 的合法样本与一份尾部截断样本再验 |
| T14 | ~~上传 policy 重签未实测~~ | **已完成（E-17，2026-11-28）**：真实浏览器注入首次 OSS 签名失败（403）→ 前端带同一 `attachment_id` 重签（第 2 次 `upload-init`）→ 重传并 `ready`；见 member-community §20.1 E-17 |
| T15 | C12 管理员删附件 / E6 前端上传 UI | **E6 已完成（E-17）**；C12 仍属本阶段范围外，需扩展 admin-moderate（未做） |
| T16 | 上传 verified 标记用 `declared_sha256=64×0` | 当前无迁移条件下用 `declared_sha256` 固定 64 个 0 表示未二次校验；语义不直观，后续应新增正式 `verified`/`verification_method` 列并迁移，再移除哨兵值 |
| T17 | ~~`community/README.md` 数字陈旧~~ | **已关闭（S34，2026-11-30）**：目录树、静态检查说明、stub 断言说明三处硬编码（`?v=10`、「113/113」、「122 项」）改为「以脚本输出为准 + 见本文件 §D/§G」，不再硬编码具体数字；历史轮次记录里的 `?v=7/8/9/10` 与旧断言数作为记录保留、不回填 |
| T18 | 探索卡暂无真实封面图 | `api.js` 的 `POST_LIST_COLS` 无封面列，卡片一律渲染占位锚点（电路走线 + 分类大图标），无 img 路径可保留。若将来成员可上传封面，需加列 + 在 `exploreMediaAnchor()` 处改为「有图渲染 img、无图占位」并升 `?v` |
| T19 | 根 `README.md` 架构描述陈旧 | 仍按已废除的根站工作台写 `assets/style.css`、`.bg-grid`、`#/c/<id>`、`#/i/<id>` 路由与 1180/1000/720px 断点，而根 `/` 自 §C.4 起只是跳转页。本轮只把版本号段改为引用 §D，其余不顺手改（§9 根配置），待用户点名后专项同步 |
| T20 | ~~竞赛页立项（挂起）~~ **立项挂起，不实现** | 用户已批准 IA 预留：导航/页面位置与信息架构待定；赛程、日期等结构化字段需要新表或新数据文件，**碰数据结构必须先经用户批准**；内容就绪前**不挂导航、不写代码**。方案文档已落地（commit `6072b1a` → [competition-proposal.md](competition-proposal.md)），**待用户决策，未写代码** |

### G.3 已解决

| # | 事项 | 结论 |
| --- | --- | --- |
| S1 | 旧 AccessKey（曾进聊天那把） | **已由用户在 RAM 控制台删除**（截图为证，活跃仅剩新钥匙）；此前多轮报告的「未删」以本条为准 |
| S2 | `upload-init` PostObject 动作地址 404 | 根因：`OSS_ENDPOINT` 地域 endpoint 未补 bucket 子域、action 未固定桶根；已修复并重部署 8 函数 |
| S3 | `0015` 是否执行 | 已由部署轮执行并经 dev 实测核实（扩展/cron/Vault/purge 函数齐全）；E-13 表述已对账更正 |
| S4 | Supabase CLI「找不到」 | 实际位于 `%LOCALAPPDATA%\SupabaseCLI`，不在 PATH |
| S5 | 上传 37 项系统验收 | 已完成（E-14）：31 通过 / 4 失败 / 2 未实现 / 0 未验证；失败与未实现转 T9–T15 |
| S6 | 2 个历史孤儿 OSS 对象 | 验收轮 `orphans` 扫描发现并清理（非本轮产生） |
| S7 | C5 扩展名/MIME 校验 | 已完成（E-16）：`899c7d6` 修复并真实重验通过，§18 C5 改「通过」 |
| S8 | C13b CORS AllowedHeader | 已完成（E-16）：控制台收窄为 `content-type` 并复验通过，§18 C13b 改「通过」 |
| S9 | 上传 policy 重签 | 已完成（E-17）：浏览器注入 403 后自动重签重传通过，T14 关闭 |
| S10 | E6 前端上传界面 | 已完成（E-17）：发布附件/头像/详情下载接线并通过真实浏览器验收 |
| S11 | 探索页公开列表缓存陈旧 | 已完成（E-19）：60s TTL + 进入页强制刷新 + 写操作失效；发布后返回探索可见新帖 |
| S12 | 导航交互最小版（发布类型/知识库分离/头像菜单） | 已完成（E-20）：发布类型弹窗、成员中心单入口、我的资料弹窗、退出确认、菜单移除管理台、知识库成员缓存失效 |
| S13 | 菜单与成员中心账号入口重复 | 已完成（E-21）：头像菜单移除「账号与权限」，`#/status` 深链与成员中心 tab 保留 |
| S14 | 页面文字无卡片边界 | 已完成（E-22）：公开主页/成员中心/知识库/详情加白卡底座，空态在卡内；`?v=16` |
| S15 | 我的主页/成员中心合并、管理台拆分 | 已完成（E-23）：#/me 合并本人主页+成员中心；#/u/<自己id>→#/me；管理台独立 #/admin 且仅管理员菜单可见；`?v=17` |
| S16 | 我的主页操作仍跳其他界面 | 已完成（E-24）：#/me 资料/内容/账号全内联；查看/编辑/撤回/公开主页预览均不跳路由；旧深链保留；`?v=18` |
| S17 | 解释性小字/账号块冗余 | 已完成（E-25）：#/me 重排、移除账号块与红框说明；pending 内联申请；长期规则见 §C.1；`?v=19` |
| S18 | D 线：F9 冷启动 + 轻量 CI | 已完成（D1/D2）：cleanup 首轮小批+8s/页+20s 总预算+退避重试，冷态 orphans 3 次 200；新增 `.github/workflows/ci.yml`（只读、无密钥、无 npm），本地四项检查通过；T10 关闭、边界记 K5 |
| S19 | 根正式入口站废除 | 已完成（C-1）：根 `index.html` 只跳 `/community/`，删除根专用 `assets/style.css`/`app.js`；保留 data/tools/品牌资产供社区；规则与测试同步 |
| S20 | 社区官方工具链接 404 | 已完成（B）：`resolveOfficialUrl()` 将 `tools/` 归一化为 `../tools/`；真实浏览器打开 `/tools/esp32s3-pin-planner.html` 200；社区 `?v=20` |
| S21 | 用户与真实成员端到端人工验收 |
| S22 | 社区探索卡片统一 |
| S23 | 探索卡片状态红框修复 |
| S24 | 探索卡片紧凑化 | 2026-11-29：删「成员分享」徽章、去封面/技术字段；1440 5 列、2550 7 列、360 单列；卡片高度约 434.7→210.2px；`?v=23`；static 131/stub 全过 |
| S25 | 探索卡片媒体位恢复 + 去摘要 | 2026-11-29：4:3 媒体占位（无 cover 字段时统一浅色；有图 object-fit:cover），删卡片摘要；1440 4 列、2550 6 列、360 单列；卡高 297.8px；`?v=24`；static 131/stub 全过；无数据库结构改动。**用户评审后回退 3:4，恢复 4:3（revert 695c5b3）** |
| S26 | 探索卡片改 16:9 横版 | 2026-11-29：媒体位 16:9、网格 1440=3 列/2550=4 列/360=1；1440 卡宽/高 393.3/342px（宽>高），2550 卡高 340.8px；`?v=25`；无摘要/标题唯一/整圈 outline 不变；static 131/stub 全过 |
| S27 | 探索卡片响应式列数 | 2026-11-29：≤599 1、600–1023 2、1024–1279 3、1280–1599 4、1600–2099 5、≥2100 6 列；容器 max-width min(1700px, calc(100vw - 64px))；`?v=27`；static 132/132；stub 实测 1280=4 列/270.8×245、1440=4/310.8×267.5、1920=5/303.2×263.2、2550=6/247.7×256.7、360=1；无横向溢出 |
| S28 | 探索卡片桌面最少 4 列 + 留白 + 缩卡 | 2026-11-29：≥1024=4 列、≥1600=5、≥2100=6；容器 max-width min(1560px, calc(100vw - 96px))；标题 16px（1024 档 15px）、元信息/脚注 10.5px、内边距 9/11；`?v=28`；static 132/132；stub 实测 1024/1280/1440 4 列、1600/1920 5、2550 6、360 1，左右留白 >0、无溢出 |
| S29 | 探索列表无限加载兜底 | 2026-11-29：本地预览白屏排查确认非 CSS/JS 异常；Supabase `/rest/v1/posts` 浏览器请求长时间 pending，页面停在加载态。`Api.listPublished` 增加 15s AbortController 超时，超时映射 `NETWORK` 并显示错误+重试，不再无限空白；`?v=29` |
| S30 | 背景/卡片对比度提升 | 2026-11-29：`--bg #faf7f1→#f2ebdf`，`--bg-2 #fffdf9→#fbf6ec`；卡片 `.10` 描边与 1px/8px 极浅投影，hover 略增强；正文/弱化文字对比 17.7/6.06（白卡）、14.94/5.12（新底）；`?v=30`；static 133/stub 全过 |
| S31 | 探索页六项用户反馈修复（版心/卡脚/类型分色/控件统一/去重/时间与对比） | 2026-11-30：① 统一版心——`#view-explore .container` 是唯一宽度权威 `min(1560px, calc(100vw - 96px))`，`.explore-wrap` 不再自带 max-width，搜索框取消 680/760 固定宽（`#view-explore .search-box { max-width: none }`），标题/简介/统计行/搜索/筛选/网格同宽；页头右侧新增极简统计 `N 条成员作品`；② 卡脚固定单行 `flex-wrap: nowrap` + 作者名 `text-overflow: ellipsis` + `min-width: 0`，评论数改图标+数字、0 条不渲染；③ 类型徽章移到封面左上角浮层（`.card-flags` absolute），板卡红系 `#8c1f19/#fbeae6` + 芯片图标，驱动墨绿系 `#455436/#e8ede1` + 代码图标（新增 `--olive-deep` token），省掉卡身一行；④ 三个控件统一为同一套 pill（13.5px/999px/白底，选中墨色实心），「换一批」改 `.chip` 并在「最新」模式 `hidden`；⑤ 去重——状态行不再有「推荐 · N 条」前缀，只在搜索时给命中数，`全部分类` chip 不再带数字，总数只出现在统计行；⑥ 卡脚字号 10.5→12.5px（360 档 13px）、颜色 `--faint→--muted`（对比 2.93→5.58），时间改相对时间（`N 分钟/小时/天前`，≥30 天回落 `MM-DD`，跨年补年份）。`?v=31`；static 140/140；stub 204 条记录 `FAILED=[]`（新增版心/卡脚单行/省略号/徽章分色/控件统一/去重/时间/对比度断言）；真实数据 24 条实测 1024/1280/1440/1600/1920/2550/360 七档见 member-community E-32；**已上线核实**：CI run 46283018996 success、Pages run 46283018522 success，线上 `?v=31` 与 1440/2550/360 关键项实测通过 |
| S32 | 搜索框限宽 1400px（宽屏不再拉到 2000+） | 2026-11-30：新增 token `--search-max: 1400px`，`.search-box` 上限由 680/760px 改为该 token，`#view-explore .search-box` 由 `max-width: none` 改为 `var(--search-max)`；搜索框仍**左对齐**版心（无 `margin: 0 auto`），高度/圆角/字号/占位符/`kbd /` 不变；知识库 `.wiki-main .search-box` 共用同一上限（其列宽约 918px < 1400，实际无视觉变化）；删除 1600 档已失效的 `.search-box { max-width: 760px }`。统计行保持右对齐版心右边界（`margin-left: auto`，窄屏换行后仍贴右边界）。实测（真实数据 24 条）：1024=849（80..929）、1440=1265（80..1345）、1600=1400（80..1480，网格右 1505）、1920=1400（204.5..1604.5）、2550=1400（519.5..1919.5，网格右 2015.5）、360=324（18..342）；各档搜索框左边界 = 网格左边界、统计行右边界 = 网格右边界、无横向溢出、console/CSP 为空。`?v=31→32`；static 141/141；stub 新增 `explore_search_cap_2550`/`explore_stat_right_2550`/360 左对齐与统计行右对齐/`wiki_search_cap`，全量 `FAILED=[]`；**已上线核实**：CI run 46285387980 success、Pages run 46285387569 success，线上 `?v=32`、2550 下搜索框 1400 |
| S33 | 探索页封面占位 + 搜索行精修 | 2026-11-30：① **无封面锚点**——`exploreCard` 的 `.feed-media` 内加 `.media-anchor`：内联 SVG 电路走线（160×90 边缘走线 + 焊盘，ink 10% 透明度）+ 低透明度分类大图标（板卡=芯片 62px、`--red-deep`；驱动=代码、`--olive-deep`，15%），形态只由 type 决定不看 id；分类渐变与左上角类型徽章、卡脚均不变，无文案新增。数据侧无封面字段（`POST_LIST_COLS` 无 cover 列），故无 img 真图路径需保留（记 T18）。② **计数挪到搜索行右侧**——页头副标题行不再放 `.explore-stat`；新增 `.explore-search-row`（flex，`align-items: center`）包住「搜索框 + 计数」，搜索框贴版心左线、计数贴内容右线并垂直居中；≤599px 搜索框整行、计数换到下一行贴右线。③ **最新模式隐藏「换一批」**——沿用既有 `shuffleBtn.hidden = cur.view === "latest"` + 全局 `[hidden]{display:none!important}`，本轮实测回归（`explore_latest_hides_shuffle` / `explore_recommended_shows_shuffle`）。`?v=32→33`（六处）；static **143/143**；stub 全量 **210 条记录 `FAILED=[]`**、console/exceptions 空。真实数据（24 条公开作品，含用户保留的联调测试种子）实测：1440 搜索 1163（80..1243）＋计数 1261..1345 同行居中；2550 搜索 1394（520..1913，≤1400 上限）＋计数右边界 2016=网格右线；360 搜索 324（18..342）＋计数换行右对齐（258..342）；三档均无横向溢出、24/24 卡片有锚点、无 img、console 与 CSP 无错误；键盘焦点 `explore_chip_focus_ring`、reduced-motion 断言通过 |
| S36 | IA 改名：导航「作品 / 资源」+ 定位副标题（步骤 1） | 2026-11-30（用户批准 IA 重组）：导航两字改 `作品`（`#/explore`）/`资源`（`#/wiki`），首页保留；探索 H1「成员作品」、知识库 H1「资源库」、侧栏「资源目录」；`document.title` 改为「电创导航 · 成员作品」「电创导航 · 资源库与成员主页」；发布分组改「成员作品 / 资源分享」，空态按钮「浏览资源库」「去作品页」，返回链「返回资源库」「返回作品页」，详情面包屑「作品 / 」「资源库 / 」，公开主页/我的主页里提到旧名的说明句同步；旧名「社区探索」「知识库」在 `app.js`/`index.html`/`community.css` 中**零残留**（static R1 断言）。探索副标题重写为「成员作品与开发记录，按时间浏览；手册、工具、课业与路线索引在**资源库**。」（资源库为 `a.explore-sub-link[href="#/wiki"]` 真链接，红色下划线）；资源库新增定位副标题「官方资料全文，成员路线与好站按索引呈现；个人内容在成员主页维护。」。未改站点名、`data/links.js` 的 `site.subtitle`、`og-image`、`links.js` 结构；首页四张入口卡指向不变。`?v=34→35`；static **149/149**（新增 R1–R4）；stub **215 条记录 `FAILED=[]`**（新增 `explore_page_heading`/`wiki_page_heading`，nav/发布分组断言改新名）；真实数据 1440/2550/360 实测：H1、标题、副标题与链接、侧栏「资源目录」、三档无横向溢出、console/exceptions 0 |
| S37 | 资源库「学习路线 / 工具与站点」索引化 + 主页维护核对（步骤 2） | 2026-11-30：① `POST_LIST_COLS` 增 `updated_at`（0011 已授 anon 读该列，非结构变更）；② 路线索引行改为「标题（`#/p/<id>` 直链）+ 来源标 + 作者（`#/u/<id>`）+ 方向标签（`details.tags`，缺省回落难度）+ 更新时间（`updated_at`，回落 `published_at`，相对时间）+ 一句概览」，阶段/周数/前置不再单列；③ 工具与站点：官方工具行加来源标「官方」，成员好站行加「成员」+ 更新时间，官方工具正文保持原样；新增 `.rc-index-meta`/`.rc-author`/`.rc-tag`/`.rc-updated`/`.src-badge.is-official`/`.tool-updated`，删除已无人使用的 `.rc-top`/`.rc-audience` 规则。④ 成员公开主页本就有「学习路线」「网站推荐」两个 tab（标题/摘要/阶段/难度/周数/发布/评论，好站含站点名/host/理由/评论）——核实无需改；`#/me` 内容分组「学习路线 / 网站推荐」行内已有「编辑」（`openPostEditDialog`），本人主页亦保留「编辑」→ `#/me/edit/<id>`，未新增入口。return 链 route/site 详情已为「返回资源库」。`?v=35→36`；static **153/153**（新增 S1–S4）；stub **221 条记录 `FAILED=[]`**（新增 `wiki_route_index_meta`、`wiki_source_badges`、`wiki_member_site_updated`、`user_route_section_info`、`user_site_section_info`、`me_rows_have_edit`）；真实数据实测：路线行 `成员 / 联调测试E-v3f63i / 更新 · 4 天前 / 一句概览 / 0 条评论`，点击标题进 `#/p/e61f71e1…`、返回链「返回资源库」→ `#/wiki`、history.back 回列表；好站行「官方 ×2 / 成员 ×1（更新 · 4 天前）」；1440/2550/360 无横向溢出（360 信息行换行两行）；旧深链 `#/p/`、`#/k/tacker-dap-v3`、`#/u/872fcc32…`、`#/wiki?tab=docs` 均可达；console/exceptions 0 |
| S38 | 全站单一版心（顶栏与所有视图同左右线，契约锁死） | 2026-11-30（用户批准「框架定死」）：改前逐路由实测（1440 / 2550）——home 内容 184.5..1240.5 / 539.5..1995.5、explore 80..1345 / 519.5..2015.5（唯一特例）、wiki 122.5..1302.5 / 647.5..1887.5（`#view-wiki .container` 1244/1304 + `.wiki-wrap` 1180/1240）、detail 与 k 184.5..1240.5 / 539.5..1995.5（container 1120/1520）、u 282.5..1142.5 / 647.5..1887.5（`.profile-wrap` 860/1240）、me 184.5..1240.5 / 539.5..1995.5；顶栏 brand 124.5 / 519.5，故 1440 下 wiki/detail/u/me 与顶栏各差 20–60px、2550 下 wiki/u 差 128–128px。本轮：① 删 `--max-w` 与 1600/2200 的 `--max-w` 覆盖，统一为 `--page-pad` + `--page-max`（桌面 `min(1560px, calc(100vw - 96px))`，≤900 `--page-pad:18px` + `--page-max:100vw`）；② `.container`/`.topbar-inner`/`.footer-inner`/`.section` 共用该组 token；③ 删除 `#view-explore .container`、`#view-wiki .container`、`.wiki-wrap`、`.profile-wrap` 的宽度与 `.app.is-explore` 顶栏特例（`renderNav` 去 class toggle）；④ 顺带修复 `#/k` 与 route/site 详情在 360 的既有横向溢出（≤900 未覆盖 `.detail-cols.is-08` 的固定 292px 侧栏，补单列规则）；⑤ 新增 maintenance §C.5 框架条款（禁止页面私有外框，竞赛页 T20 同样复用）。改后实测 360/700/1440/2550 × 7 路由：brand.left = 内容左线、actions.right = 内容右线、主块左右 = 内容左右线，逐条相等（360 = 18/342、700 = 18/667、1440 = 80/1345、2550 = 520/2016），全部无横向溢出；`.me-gate` 宽度随版心（1265）、短页 footer 仍 760。`?v=36→37`；static **156/156**（新增 FRAME1–FRAME3，P10b/P10l 改写为全局版心）；stub **224 条记录 `FAILED=[]`**（新增 `frame_360/1440/2550` 七路由断言）；聚焦环 / reduced-motion / 16px 抽查通过；旧深链 `#/p`、`#/k`、`#/u`、`#/wiki?tab=` 可达；console/exceptions 0 || S38 | 全站单一版心（顶栏与所有视图同左右线，契约锁死） | 2026-11-30（用户批准「框架定死」）：改前逐路由实测（1440 / 2550）——home 内容 184.5..1240.5 / 539.5..1995.5、explore 80..1345 / 519.5..2015.5（唯一特例）、wiki 122.5..1302.5 / 647.5..1887.5（`#view-wiki .container` 1244/1304 + `.wiki-wrap` 1180/1240）、detail 与 k 184.5..1240.5 / 539.5..1995.5（container 1120/1520）、u 282.5..1142.5 / 647.5..1887.5（`.profile-wrap` 860/1240）、me 184.5..1240.5 / 539.5..1995.5；顶栏 brand 124.5 / 519.5，故 1440 下 wiki/detail/u/me 与顶栏各差 20–60px、2550 下 wiki/u 差 128–128px。本轮：① 删 `--max-w` 与 1600/2200 的 `--max-w` 覆盖，统一为 `--page-pad` + `--page-max`（桌面 `min(1560px, calc(100vw - 96px))`，≤900 `--page-pad:18px` + `--page-max:100vw`）；② `.container`/`.topbar-inner`/`.footer-inner`/`.section` 共用该组 token；③ 删除 `#view-explore .container`、`#view-wiki .container`、`.wiki-wrap`、`.profile-wrap` 的宽度与 `.app.is-explore` 顶栏特例（`renderNav` 去 class toggle）；④ 顺带修复 `#/k` 与 route/site 详情在 360 的既有横向溢出（≤900 未覆盖 `.detail-cols.is-08` 的固定 292px 侧栏，补单列规则）；⑤ 新增 maintenance §C.5 框架条款（禁止页面私有外框，竞赛页 T20 同样复用）。改后实测 360/700/1440/2550 × 7 路由：brand.left = 内容左线、actions.right = 内容右线、主块左右 = 内容左右线，逐条相等（360 = 18/342、700 = 18/667、1440 = 80/1345、2550 = 520/2016），全部无横向溢出；`.me-gate` 宽度随版心（1265）、短页 footer 仍 760。`?v=36→37`；static **156/156**（新增 FRAME1–FRAME3，P10b/P10l 改写为全局版心）；stub **224 条记录 `FAILED=[]`**（新增 `frame_360/1440/2550` 七路由断言）；聚焦环 / reduced-motion / 16px 抽查通过；旧深链 `#/p`、`#/k`、`#/u`、`#/wiki?tab=` 可达；console/exceptions 0 |
| S34 | 文档数字去硬编码（T17 关闭） | 2026-11-30：① `AGENTS.md` §1 的「当前 `?v=20`」改为「当前取值的唯一权威见 maintenance §D，不在本文件硬编码」，其余条款一字未动；② 根 `README.md` 的旧根站版本号段（`?v=27`、`og-image ?v=26`）改为引用 §D，本文不再硬编码；③ `community/README.md` 第 49/93/101 行三处硬编码（目录树 `?v=10`、静态「113/113 通过」、stub「122 项断言」）改为「以脚本输出为准 + 见 §D/§G」，历史轮次记录（`?v=7/8/9/10`、旧断言数）作为记录保留不回填。纯文档改动，无代码/资源变更，**不需升 `?v`**；`previews/` 与各 `notes.md` 历史记录未动；根 README 的架构描述陈旧另记 T19 |
| S35 | 探索页顶栏对齐正文 + 卡片标题区节奏 | 2026-11-30（用户人工验收反馈）：① **顶栏对齐正文版心**——新增 token `--page-pad`（桌面 32px / ≤900 18px）与 `--page-max-wide: min(1560px, calc(100vw - 96px))`，`.container`、`.topbar-inner` 的 padding 共用前者，`#view-explore .container` 与 `.app.is-explore .topbar-inner` 共用后者（无第二套数值）；`renderNav()` 增 `appEl.classList.toggle("is-explore", state.route === "/explore")`，仅在探索页生效，首页/知识库/详情/成员中心顶栏维持原状（各页自有限定宽）。实测（真实数据 24 条）logo 左缘↔网格左线、右上操作右缘↔网格右线：360 = 18/18 与 342/342，700 = 66/66 与 619/619，1440 = 80/80 与 1345/1345，2550 = 519.5/519.5 与 2015.5/2015.5，三档无横向溢出。② **标题区节奏**——`.card-body` 上下内边距改 `12px 11px`，`.feed-title` 去 `margin-top` 并加 `min-height: calc(2 * 1.25em)`（与 line-height 1.25 对齐），单行标题顶对齐、余量留在标题区底部。实测 1440：标题框 40px = 2×20px（单/双行一致）、上留白 12、下留白 12、同排分割线 spread 0、meta 行高恒 37.25px，卡高 260.42→272.42；2550 下留白 12–12.02；360 标题框 47.5px、上下留白 12、meta 40.09px。`?v=33→34`（六处）；static **145/145**（新增 P10l/P10m）；stub **213 条记录 `FAILED=[]`**（新增 `explore_nav_align_360_1440_2550`、`explore_title_area_rhythm`、`explore_title_two_line_gap`），console/exceptions 空（首轮真实数据加载出现一次 `net::ERR_CONNECTION_CLOSED` 外部请求瞬时失败，复跑为 0，非 CSP/代码问题）；焦点环、reduced-motion、输入框 16px 抽查通过 |
| S39 | 探索页一致性：网格跟框、标题全文、空态互链（步骤 A） | 2026-11-30（用户批准五项打磨的第 1 步）：① `.feed` 由视口列数断点改为 `repeat(auto-fill, minmax(min(300px, 100%), 1fr))`，删除 6 条 `.feed` 列数规则（≤599 1 / ≥600 2 / ≥1024 4 / ≥1280 4 / ≥1600 5 / ≥2100 6）与被覆盖的 ≥2200 `repeat(4)` 死规则，`gap` 统一 18px；实测真实数据 24 条：360 = 1 列 324px、1024 = 2 列 415.5px、1440 = 4 列 302.8px、2550 = 4 列 360.5px（框 1496），均无横向溢出；② `.feed-title` 增 `title` 属性 = 完整标题（24/24 卡实测 attr === 文本），截断标题可悬停看全文；③ 搜索无结果空态在「清除搜索」旁新增 `a[href="#/wiki"]`「浏览资源库」（实测 actions = 清除搜索 + 浏览资源库，无搜索态仍为「查看全部作品」+「浏览资源库」）。`?v=37→38`；static **158/158**（P10a 改写为 auto-fill 断言，新增 P10n/P10o）；stub **227 条 `FAILED=[]`**（新增 `explore_grid_autofill`、`explore_title_attr`、`explore_empty_wiki_link`，1024/1280/1920/2550 列数期望改为 2/3/4/4）；真实浏览器 360/1024/1440/2550 无溢出、console/exceptions 0（首轮一次 `ERR_CONNECTION_CLOSED` 外部请求瞬时失败，复跑为 0） |
| S40 | 探索页审美批：走线变体 + 骨架屏（步骤 B） | 2026-11-30（五项打磨第 2 步）：① **走线变体**——`TRACE_VARIANTS` 三套 160×90 走线（路径 + 焊盘），`traceVariantOf(id)` 用 `h = (h*31 + charCode) >>> 0` 取模 3 选择，同 id 跨渲染稳定、无随机数；实际卡片通过 `data-trace` 暴露变体号；图标（板卡=芯片/驱动=代码 62px）、分色（`--red-deep` / `--olive-deep`）、分类渐变均不变。真实数据 24 张：13 张板卡用满 3 套（1/0/2）、11 张驱动用满 3 套（1/0/2），分类内颜色各只有一种；筛选往返后 24/24 卡变体号不变。② **骨架屏**——加载态换成 8 张与真实卡同几何的骨架（封面 16:9 + 两行标题条 + meta 条），容器 `role="status" aria-busy="true" aria-live="polite"` 内含视觉隐藏文案「正在加载真实内容…」，网格 `aria-hidden="true"`；`.sk-bar` 与骨架封面 shimmer 1.4s，`prefers-reduced-motion: reduce` 下为 `animation: none`；替换原 spinner 条（探针实测加载态 `.loading .spinner` 计数 0）。真实数据骨架实测：1440 下 8 张、卡宽 302.8 = 真实卡宽、媒体 1.778（16:9）、卡高 272.2（真实 272.4）；reduce 下 `barAnim/mediaAnim` 均为 `none`。`?v=38→39`；static **159/159**（P10j 改写为确定性变体断言，新增 P10p 骨架）；stub **231 条 `FAILED=[]`**（新增 `explore_skeleton_structure`、`explore_skeleton_reduced_motion`、`explore_trace_variants`、`explore_trace_stable`；为观察骨架增加了 posts 列表 150ms 注入延迟与 MutationObserver）；真实浏览器 360=1 列 324 / 1024=2 列 415.5 / 1440=4 列 302.8 / 2550=4 列 360.5，无溢出、console/exceptions 0。③ T20 注记：方案文档 `6072b1a` 已落地，待用户决策，未写代码 |
| S41 | 资源库交互/无障碍批（步骤 1） | 2026-11-30（用户批准清单）：① tablist 补 ArrowLeft/Right/Home/End，roving tabindex 以「焦点所在 tab」为基准移动；搜索态下 tab 仍可键盘到达（始终 1 个 tabIndex=0），激活 tab 自动清除搜索并切换（`wikiGo(t.key, "")`）；② 全局「/」快捷键聚焦当前页搜索（资源库 `#wiki-search` 优先，其次作品页 `#search-input`），输入框内与 dialog 打开时不拦截——作品页此前只有 kbd 提示、无实现，本轮补上；③ tab 计数加 6px 间距、计数 span `aria-hidden="true"`、按钮 `aria-label="学习路线，1 条"` 随计数更新；④ 成员详情返回链带来源 tab：route → `#/wiki?tab=routes`、site → `#/wiki?tab=sites`；⑤ docs/heritage 行整行可点（行级 `a[href="#/k/<id>"]`，标题改 span，0 嵌套锚点）；⑥ 非法 `?tab=` 在 parseRoute 内 replaceState 纠正为 `#/wiki`（保留 q），实测 `#/wiki?tab=bogus` → `#/wiki`；⑦ 资源库行 0 条评论不渲染（`wikiCommentChip`），实测路线/好站 0 评论行无 `0 条评论`；⑧ 资料包深链 `#/k/<packId>` 渲染后 `scrollIntoView` 定位 `.is-target`（reduced-motion 用 auto），实测目标行 top 408 / bottom 492 在视口内。`?v=39→40`；static **167/167**（新增 W1–W8）；stub **242 条 `FAILED=[]`**（新增 `wiki_tab_roving`、`wiki_tab_counts_aria`、`wiki_tab_keyboard`、`wiki_search_keeps_tab_reachable`、`wiki_bad_tab_corrected`、`wiki_route_back_tab`、`wiki_site_back_tab`、`wiki_docs_whole_row`、`wiki_pack_deeplink`、`slash_focus_wiki`、`slash_focus_explore`）；真实浏览器键盘序 `routes→docs→sites→heritage→routes`、`/` 在资源库/作品页均聚焦、360/700/1440/2550 无溢出、console/exceptions 0 |
| S42 | 资源库视觉批：总览 + 统一行 anatomy + 骨架（步骤 2） | 2026-11-30（五项打磨第 2 步）：① 新增「总览」为默认 tab（`{ key: "all" }` 置首，无 `?tab=` 即总览），四分类变筛选，计数含总览（真实数据：总览 6 / 路线 1 / 手册 1 / 站点 3 / 课业 1），深链 `?tab=` 全部保持；② 行 anatomy 四 tab 统一：`.res-row` 栅格 `34px minmax(0,1fr) 200px`（索引 34×34 盒 / 主体 / 侧列 200），标题统一 19px，侧列固定 3 行（来源标 + 类型 + 动作），作者/更新/评论进左 meta 行；官方行有 `updated` 也显示「更新 ·」；③ 列表顶线/尾线统一（`.res-list` border-top + 行 border-bottom，末行无线），行 hover 加强（`rgba(27,24,19,.04)` + 标题 `--red-deep` + pointer）；④ 侧栏/主卡顶边与卡内左线对齐——`.wiki-layout .wiki-main.page-card { margin-top: 0 }` 去掉 `.card+.card` 的 18px 下压、两卡内边距统一 `20px 22px`、目录 kicker 去 4px 缩进；实测 1440：dirTop = mainTop = 205、两卡内容顶 = 226、内容左缩进均 23px，搜索框与行左线同为 349；⑤ 面板 `min-height` 桌面 560 / ≤900 380，跨 tab 稳定（实测其余 tab 均 560，总览 837）；⑥ 资源库加载态改 8 行骨架（索引盒 + 标题/概览条 + 侧列条，`role=status`，reduced-motion 由 `.sk-bar` 关 shimmer），替换原 spinner；⑦ 搜索高亮覆盖全部行类型（标题与概览都走 `highlightInto`，实测 `?q=DAP` 命中器件手册行并标 `<mark>`）；⑧ 空态文案统一（分类空态「这一分类暂时没有资料」+ 查看总览/去作品页；搜索空态保留清除搜索 + 去作品页）；⑨ 删除死 token `--search-max` 及其三处用法，搜索框随版心；`?v=40→41`。static **176/176**（P10i 改写为「删 --search-max」，新增 X1–X9；P5/S2/S3 改为统一 anatomy 断言）；stub **251 条 `FAILED=[]`**（新增 `wiki_total_default`、`wiki_row_anatomy`、`wiki_cards_aligned`、`wiki_list_lines`、`wiki_row_hover`、`wiki_panel_min_height`、`wiki_search_highlight_all`、`wiki_skeleton`、`wiki_widths_1280_1920`；探针异常捕获补 stack 帧）；真实浏览器 360/700/1280/1440/1920/2550 无横向溢出（360/700 走 2 列移动栅格 30px，桌面 34/200），console/exceptions 0，16px 输入、focus-ring 2px/2px、旧深链 `#/p` `#/k` `#/u` `#/wiki?tab=docs` 均可达 |
| S43 | 短内容 footer 钉视口底（全站框架级） | 2026-11-30（用户验收反馈：短内容时 footer 上浮到屏中、下方留死白）：① 外壳改 flex column——`.app { display:flex; flex-direction:column; min-height:100vh; min-height:100dvh }`，`#view` 与当前 `.view` 逐级 `flex:1 min-height:0`，`footer { margin-top:auto; flex-shrink:0 }`，删除旧的 `.main { min-height: calc(100vh - 140px) }` 硬撑；② 资源页主卡随剩余高度 stretch——`#view-wiki`/`.container`/`.wiki-wrap`/`.wiki-layout`/`.wiki-main` 全链 flex，`.wiki-panel { flex:1 1 auto; min-height: min(560px, calc(100dvh - 380px)) }`（560 为设计下限，仅视口过矮时自适应，避免短 tab 整页多出一截）；③ 顺带修复 flex 化后的容器收缩问题：`.container`/`.section` 补 `width:100%`，否则 `margin:0 auto` 在 flex 列里变成 shrink-to-fit（实测 logink/me/wiki 内容宽会被压到 465/1052/643）；④ 实测（cache 禁用）1440/900：wiki 路线 tab docH 900 = 视口、footer 底 900、白卡底与 footer 间距 0；explore 搜索无结果、`#/k` 短详情同样钉底；长内容（wiki 总览 docH 1207、explore 24 卡 docH 2281）footer 紧随文档末尾；六档 360/700/1280/1440/1920/2550 均无横向溢出（360 内容本身高于 800 视口，footer 随文档，符合预期）；⑤ 契约 §C.5 增「footer 短内容钉视口底、长内容随文档；禁止 footer 随内容上浮留死白，也不得用 min-height 硬撑」；⑥ `?v=41→42`。static **179/179**（新增 Y1–Y3；P12 由「不做 flex 拉伸」改写为「flex column + footer margin-top:auto」；X5 改为自适应 min-height；P10l/FRAME3 适配 `width:100%`）；stub **253 条 `FAILED=[]`**（新增 `footer_short_pinned`、`footer_long_after_content`；`me_anon_footer_short_760` 改为钉底断言；`wiki_panel_min_height` 改为跨 tab 等值 + 自适应下限；探针去重 setCacheDisabled）；真实浏览器 16px 输入、focus-ring 2px/2px、reduced-motion 骨架 `animation:none`、旧深链 `#/p` `#/k` `#/u` `#/wiki?tab=docs` 均可达，console/exceptions 0。注：360 断点因内容本身高于视口无法钉底，属预期（内容不足才钉底） |
| S44 | 资源页呼吸批（行留白 / hover 内缩圆角块 / 沟槽） | 2026-11-30（验收反馈第二轮第 1 步）：① 行常态上下留白 18→**24**；② hover 由整行贴边底色改为**内缩圆角块**——行 `padding: 24px 12px; margin: 0 -12px; border-radius: 12px`（hover 时生效），文字左线不动、色块左右各内缩 12px（距卡边 11px，实测 leftInset/rightInset = 11/11 ≥ 8）；③ 行分隔线改 `::after` 内缩线（left/right 12px、末行 `content: none`），不再画满行宽；④ 主体与侧列沟 18→**32**（`gap: 24px 32px`），侧列三行行距 6→**10**（`.wiki-panel .res-side { gap: 10px }`，压过 `.directory-side` 的 7px）；⑤ 六档 360/700/1280/1440/1920/2550 无横向溢出，1300 行实测 paddingTop/padL/gap 一致（360/700 因移动栅格列数不同 gap 12px，属既有移动布局）；`?v=42→43`。static **180/180**（新增 X10；X3 改为内缩分隔线口径）；stub **254 条 `FAILED=[]`**（新增 `wiki_row_breathing`：padT≥24、padL≥8、margin 负值、columnGap≥32、侧列 gap≥10、行左右距卡边≥8；`wiki_row_hover` 补 hover 圆角≥10；`wiki_list_lines` 改 `::after`）；真实浏览器 hover 截图确认块不贴卡边、分隔线内缩，console/exceptions 0 |
| S45 | 资源页信息批（来源筛选 / 相对时间 / 工具直达 / host） | 2026-11-30（验收反馈第二轮第 2 步）：① 侧栏 sites tab 增「来源」筛选组（全部来源 / 官方 / 成员，计数 2/1），与「类型」组叠加生效（实测 官方+外部站点 = 0 条、官方+在线工具 = 2 条），hash 深链 `#/wiki?tab=sites&src=official` 可直达，非法 `src=bogus` 经 parseRoute replaceState 纠正为 `#/wiki?tab=sites`；② 更新时间全行统一相对时间（官方行也走 `fmtRelativeDate`）并加 `title` 绝对日期（纯日期原样、时间戳用 `yyyy-mm-dd hh:mm`），实测 16 天前/5 天前 + title 2026-11-13 / 2026-11-25 03:37；③ 官方工具行侧列改为「打开工具 ↗（`resolveOfficialUrl` 归一化，实测 `../tools/mspm0-pin-planner.html`、target=_blank）+ 详情（#/k）」三行内，整行点击仍去详情（标题拉伸点击区，`.res-row .res-h a.res-title::after`）；④ 成员外站行 meta 补 host（`hostNote(d.site_url || d.url || r.url)`，缺省不显示），实测 example.com；`?v=43→44`。static **184/184**（新增 X11–X14；S2/W5/W6 随之改写）；stub **261 条 `FAILED=[]`**（新增 `wiki_src_filters`、`wiki_src_deeplink`、`wiki_src_combine`、`wiki_src_invalid_corrected`、`wiki_relative_time_title`、`wiki_tool_open_href`、`wiki_member_host`）；真实浏览器六档 360/700/1280/1440/1920/2550 无横向溢出、console/exceptions 0 |
| S46 | 序号歪扭根因修复（行 padding 被旧规则覆写 + 序号光学对齐） | 2026-11-30（david 定位）：根因确认——`.resource-list .site-row { padding: 20px 0 }`（原 1487 行，与 `.wiki-panel .res-row` 同为 0,2,0 特异性、源序在后）覆盖统一 padding，使 docs/heritage 两行内容左移 12px、行高少 8px（130.047 vs 138.047），序号 x 在 402/390 间交替、y 步长交替 → 肉眼歪扭，且这两行 hover 块贴卡边；另 ≤900 的 `.directory-row, .tool-card.directory-row { padding: 16px 0 }` 也会让工具行与其它行在移动端不一致。修复：① 删除 `.resource-list .site-row { padding: 20px 0 }`、`.route-card.directory-row, .tool-card.directory-row, .site-row.directory-row { padding: 18px 0 }` 两条遗留覆写，行内边距只由 `.wiki-panel .res-row`（24px 12px）决定；≤900 统一为 `padding: 20px 8px; margin: 0 -8px`（hover 距卡边仍 8px）；② 序号光学对齐——数字包一层 `.res-index-n`，`.res-index` 加 `line-height: 1`，数字层 `translateY(-2px)`，实测数字光学中心与标题首行字形中心差 **-0.5px**（改前约 +3.7）；③ 实测（1440）：六行 padding 均 `24px/12px`、idx.x 均 349、行高 138.05（单行概览）/160.66（两行概览）、相邻行 y 步长 = 前行高（无额外间隙）、hover 内缩均 11px、最大光学差 0.5px；六档 360/700（20px/8px）/1280/1440/1920/2550 均 padding 与 idx.x 等值、无横向溢出；④ 断言：static 新增 X15（无遗留 padding 覆写）、X16（光学微调与 span）、X17（≤900 统一），共 **187/187**；stub 新增 `wiki_row_uniform`（六行 padding/idx.x/相邻行等距/hover 内缩/光学差 ≤1），**262 条 `FAILED=[]`**；真实浏览器六档无溢出、console/exceptions 0、16px 输入、focus-ring 2px/2px、旧深链 `#/p` `#/k` `#/u` `#/wiki?tab=docs` 均可达；`?v=44→45` |
| S47 | 迁移 0016：route 详情放宽（正文可选 / 结构可选） | 2026-11-30（用户批准含 DB 迁移点头）：新增 `supabase/migrations/0016_route_lighten.sql`，只 `create or replace` `public._content_details_valid(text, jsonb)`：route 允许键增 `body`（可选纯文本 0–4000，沿用 `_content_text_ok` 不含 `<`/`>`），`difficulty` 可选（存在时仍三档），`stages` 可选（存在时仍 2–20×≤80），`weeks`/`prereq`/`resource_urls` 与 `details` 总量 8192 不变，board/driver/site 分支逐字保留。**已应用到 dev**（`supabase db query --remote=dlveuxllnuydzlpmzcqn --yes -f …`，退出 0；CLI 文案把项目标为「production」，实际 ref 为 dev `dianchuang-community-dev`，未碰生产）。dev 实测（只读断言，需 `--yes` 会话才有函数 EXECUTE，`--read-only` 角色被 42501 拒绝）：`route_body_ok=true`、`route_empty_ok=true`、`route_body_only_ok=true`、`route_legacy_ok=true`；`route_single_stage_bad=false`、`route_bad_diff_bad=false`、`route_body_too_long_bad=false`、`route_body_html_bad=false`；`board_empty_bad=false`、`driver_ok=true`、`site_ok=true`；既有种子 route 1 条、`_content_details_valid` 仍 true。回滚：重放 0014 中该函数定义（见 0016 文件头注释）。static 新增 X18（迁移存在性/键位/上限），**188/188**；本轮不改 Edge `_shared`、不动种子、`?v` 不变（前端改动在 S48） |
| S48 | 学习路线前端减轻（表单重排 / 整页编辑 / 正文渲染 / 索引字段） | 2026-11-30：① `contentForm` route 分支重排为「标题 / 摘要 / 正文（textarea rows 8，纯文本保留换行）/ 标签 / 参考链接」，难度 / 阶段 / 周数 / 前置收进 `<details id="cf-structure">`「可选结构」折叠区，`details` 有值时默认展开；② 校验同步放宽：body ≤4000 可选、difficulty 可选、stages 留空通过（有值仍 2–20×≤80），weeks/prereq/resource_urls 不变；③ 编辑入口两处——`#/p/<id>` 作者本人多一个「编辑」直链 `#/me/edit/<id>`；`#/me` 路线行「编辑」改直链编辑页（其它类型仍走原弹窗，路线不再 80vh 弹窗）；④ 路线详情渲染正文（`.route-body { white-space: pre-wrap }`），legacy `difficulty/stages/weeks/prereq` 仅在存在时渲染为「可选结构」块；⑤ 索引/主页字段：概览＝`summary || firstLineOf(body)`，标签＝`details.tags`（缺省回落 difficulty，再缺省不显示），阶段数/周数仅在有值时显示；⑥ 实测：stub 表单字段序 `title,summary,body,tags,resource_urls`→结构区、body rows 8、结构区默认收起；仅填正文+标题可保存成功（旧规则会因缺 difficulty/stages 失败）；`#/me` 路线行出现 `a[href^="#/me/edit/"]`；`#/p/<driver>` 出现 `.author-edit` → `#/me/edit/<id>`；`#/p/<route>` 出现 `.route-body`（含两行）与 `.route-structure`；真实种子路线详情 `.route-structure` 有、`.route-body` 无（无正文），`.stage-block` 2、`detail-cols.is-08` 1；wiki 路线行 tags = 联调测试/route、`2 个阶段`/`2 周`；360 编辑页 `#/me/new/route` 表单在页面内（`#dlg` 未开）、无横向溢出、正文 textarea 宽 >200；六档 360/700/1280/1440/1920/2550 无横向溢出、console/exceptions 0；旧深链 `#/p` `#/k` `#/u` `#/wiki?tab=docs` 均可达；⑦ `?v=45→46`。static **193/193**（新增 X19–X23；K26 改为「路线跳整页、其它内联」）；stub **269 条 `FAILED=[]`**（新增 `route_form_order`、`route_form_360`、`route_body_only_save`、`me_route_edit_link`、`detail_author_edit`、`route_detail_body`、`route_detail_legacy_structure`；stub 路线夹具补 `body` 两行） |
| S49 | #/me 身份与入口（会员中心 / 公开主页真链 / 去自重定向） | 2026-11-30（david 事实基线）：① H1 改「会员中心」并加副标题「管理资料与发布内容；公开主页是他人视角。」，未登录 gate 同步为「登录后进入会员中心」；② 账号菜单：「我的主页」→「会员中心」，新增「公开主页」真链 `#/u/<自己id>`，删除「我的资料」弹窗项（编辑资料仅留资料卡一处）；③ 删除 `openPublicPreview()` 及其调用；资料卡「查看公开主页」按钮改真链 `a[href="#/u/<自己id>"]`「公开主页」；④ 移除本人访问 `#/u/<自己>` 的自重重定向（parseRoute 不再 redirect 到 `/me`），owner 访问自己的公开页正常渲染 + owner 条（编辑资料/管理内容均 → `#/me`），`?public=1` 保留为无操作兼容；返回链文案同步「返回会员中心」；⑤ 断言：static 新增 X24–X26、改写 K22/K25/K26（菜单项集合、无 openPublicPreview、owner 条、无重定向），**196/196**；stub **272 条 `FAILED=[]`**（`nav_menu_real_auth_items`/`nav_menu_minimal_items` 改为 `会员中心|公开主页|退出登录`，`admin_menu_items` 改为 `会员中心|公开主页|管理台|退出登录`，新增 `menu_public_link`/`menu_public_navigates`/`owner_public_no_redirect`/`owner_banner_links`/`owner_public_compat`/`me_public_link`/`self_u_owner_page`，删除旧弹窗断言）；真实浏览器 anon `#/me`：H1 会员中心、副标题与 gate 文案正确、无横向溢出、console/exceptions 0；`?v=46→47` |
| S50 | 会员中心布局与行 anatomy | 2026-11-30：① `#/me` 改左栏 + 右列表——`.me-layout` 栅格 `300px minmax(0,1fr)`，`.me-side` sticky（top = topbar+20）放资料卡（头像/昵称/获批/方向/bio/配额/编辑资料/公开主页），右侧 `.me-main` 放内容卡（pill + 发布内容 + 分组 + 行），申请卡按需懒挂；≤900 单列堆叠（`.me-layout` 一列、`.me-side` 非 sticky、行单列）；② 行 anatomy 向资源页看齐：`.me-row` 栅格 `minmax(0,1fr) 200px`、`padding: 24px 12px` + `margin: 0 -12px` + 12px 圆角 hover 内缩块、内缩分隔线（`::after`，末行无）；meta＝状态标 + `更新 · 相对时间`（`title` 为「更新 绝对 · 发布 绝对」，不再双绝对并排）；类型标保留；③ 侧列动作改紧凑文本链（`.me-action`）：已发布＝查看/编辑/撤回，草稿＝查看/编辑/发布/删除（200px 内两行换行）；查看＝内联预览保留、展开区 `grid-column: 1 / -1` 跨整行；route 编辑直链编辑页、site/board/driver 编辑弹窗维持；④ pill 计数加 `aria-label="全部，N 条"`、计数 span `aria-hidden`（读屏分离照旧），分组头保留；⑤ 顺带修复：`if (approved)` 分支里旧的 `container.appendChild(contentSlot)` 会把内容卡移出 `.me-main`，改为 `meMain.appendChild`；⑥ 证据：stub `me_layout`（path `#me-content < .me-main < .me-layout < .container`、sticky）、`me_rows_anatomy`（24/12、1fr+200、状态标、单条「更新 · 」）、`me_row_actions`（草稿 查看,编辑,发布,删除；已发布 查看,编辑,撤回）、`me_pill_aria`、`me_stack_900`（360 单列 + 非 sticky + 无溢出）全绿；**278 条 `FAILED=[]`**；static **200/200**（新增 X27–X30，P6 改 me-row、X21 改 act() 结构）；真实浏览器六档 360/700/1280/1440/1920/2550 无横向溢出、`#/me` H1「会员中心」+ gate、深链 `#/me`/`#/u`/`#/u?public=1`/`#/admin` 均可达、console/exceptions 0；`?v=47→48` |
| S51 | 会员中心验收小修（顶边/动作色/CTA/分组节奏） | 2026-11-30（验收反馈）：**根因**——`​.me-section.section-card { padding: 22px 24px; margin-top: 18px }`（源序在 `.me-main .me-section { margin-top: 0 }` 之后、同为 0,2,0）把右内容卡下压 18px，导致左栏/右卡顶边不等（wiki 当初同口径的 `.card + .card` 问题），且两卡内边距 22 vs 22/24 不一致。修复与改后实测（stub，1440）：① 该规则与 ≤900 同名规则去掉 `margin-top`，另加 `.me-main .me-section.section-card { margin-top: 0 }`；主卡/资料卡 `padding` 统一 22px → **cardTopS = cardTopM = 235（delta 0，改前 235/253）**、padS = padM = 22px；侧栏 sticky top 实测 **84px**（= wiki 的 `calc(topbar+20)`）；② `.me-action` 常态改 `var(--ink)`（查看/编辑/删除实测 `rgb(27,24,19)`，改前 `rgb(107,97,84)`），hover `--red-deep`（实测 `rgb(140,31,25)`），撤回/删除加 `.is-danger`（常态 `--muted`、hover `--red`），补 `:focus-visible` 2px 红环 + offset 2（实测 `2px solid rgb(176,42,34)`）；③ 主 CTA「发布内容」改 `.btn-dark`（`background: var(--ink)`，实测 `rgb(27,24,19)`，改前红色 `rgb(176,42,34)`），行内「发布」保留红色强调；④ 分组节奏：`.me-content-tools { margin-bottom: 10px }`（首组与 pill 行 10px）、`.me-group-head { margin: 26px 0 0 }` + `:first-of-type { margin-top: 0 }`（组间 26px，与资源页 `.global-group` 同节奏）；⑤ 断言：static **204/204**（新增 X31–X34）；stub **281 条 `FAILED=[]`**（新增 `me_geometry` 顶边/内边距/sticky/动作色/CTA/间距合并断言，`me_action_hover`、`me_action_focus`）；真实浏览器六档 360/700/1280/1440/1920/2550 无横向溢出、`#/me` H1 会员中心、深链 `#/me` `#/u` `#/u?public=1` `#/admin` 可达、console/exceptions 0；`?v=48→49` |
| S52 | 主页合并重设计（#/u 唯一主页 + owner 内容管理 tab） | 2026-11-30（用户批准）：① `#/u/<id>` 作为唯一主页，公开四 tab（学习路线/板子与驱动/网站推荐/关于）不变；owner 增第五个 tab「内容管理」（key=manage，计数＝本人全部帖：实测 2），owner 默认 manage，`?tab=` 深链优先（实测 `?tab=about` 选中关于），`?public=1` 回到公开默认 routes（兼容旧链）；非本人页 `?tab=manage` 被忽略（回落 routes，无 manage tab）。② 内容管理＝原 #/me 内容区抽成独立 `managePanel()`：状态 pill（`aria-label=\"全部，N 条\"`+计数 `aria-hidden`）、分组头、`.me-row` anatomy（1fr+200 / padding 24/12 / hover 内缩圆角）、相对时间+title 绝对、内联预览（跨整行）、查看/编辑/发布/撤回/删除文本链（route 编辑直链 `#/me/edit/<id>`）；工具行左侧 pill、右侧配额文本（实测「已用空间：500.0 MB / 1.0 GB」），面板内不再有常驻发布 CTA；空态给出「发布内容」链接（点击开发布弹层，实测 dlg open）。③ owner 头像行：「我的」badge（`#owner-badge`）+「编辑资料」按钮（既有资料弹窗，实测点开 `#dlg #pf-nickname` 且关闭后 `dlg.open=false`）；删除 owner banner（编辑资料/管理内容双按钮）与 #/me 左栏布局/资料卡（`.me-layout`/`.me-side`/`.me-main` 规则删除）；顶部「发布内容」是唯一常驻发布入口（owner 页 view 内「发布内容」按钮计数 0，顶栏 1）。④ 路由：登录态 `#/me` → `history.replaceState` 到 `#/u/<self>?tab=manage`（实测 hash 精确匹配）；未登录 `#/me` 保留 gate（H1/标题「我的主页」，文案「登录后进入我的主页」）；`#/me/edit`、`#/me/new` 不变（实测可达）。⑤ 菜单 logged-in＝我的主页(`#/u/<self>`)/管理台(仅 admin)/退出（实测成员 `我的主页|退出登录`、管理员 `我的主页|管理台|退出登录`），删「公开主页」项。⑥ `#/p` 作者编辑链、行编辑、公开四 tab、返回链未动。⑦ `?v` 更新到 **50**；static **204/204**（X24–X34 重写、K22/K24/K25/K26/L1–L6/P6 适配、user_block 切片标记改「视图：我的主页」）；stub **279 条 `FAILED=[]`，console/exceptions 0**（新增/改写：me_alias_redirect、owner_manage_default、owner_no_legacy_layout、owner_badge_and_edit、owner_edit_dialog、owner_publish_single、owner_quota_slot、owner_menu_items、owner_empty_publish_link/opens、owner_public_compat、owner_tab_deeplink、other_tab_manage_ignored、anon_public_tabs、owner_stack_360、me_action_colors/hover/focus）；真实浏览器六档 360/700/1280/1440/1920/2550 `#/me` gate 与 H1「我的主页」正常、无横向溢出，深链 `#/me`、`#/u`、`#/u?public=1`、`#/u?tab=about`、`#/admin`、`#/me/edit/<id>` 均可达、console/exceptions 0 |
| S53 | 移除 `?public=1` 特殊口径（他人视角预览废弃） | 2026-11-30（用户明确不需要他人视角预览）：① `parseRoute` 的 `/u` 分支不再读 `public` 语义，改为「存在即清参」——`uParams.delete("public")` 后 `history.replaceState` 回写干净的 `#/u/<id>?tab=`，旧链仍可达；② owner 默认 tab 恒为 `manage`（`?tab=` 仍优先），删除 `state.routeParams.public` 变量与相关判断/注释；③ 断言：probe `owner_public_compat` 改为「`?public=1` 被清掉、hash 精确 `#/u/<self>`、owner 选中 manage」；static X25 改写（含 `state.routeParams.public` 不得再出现、`uParams.has("public")` 清参分支存在），K25 去 public 口径；④ 实测：真实 anon `#/u/<id>?public=1` → hash 变 `#/u/<id>`；`?public=1&tab=about` → `#/u/<id>?tab=about` 且关于面板渲染；六档 360/700/1280/1440/1920/2550 均无横向溢出且 hash 干净；深链 `#/me` `#/u/<id>` `#/admin` 可达、console/exceptions 0；stub **279 条 `FAILED=[]`**（`menu_profile_navigates` 增加 `#owner-badge` 等待，避免渲染竞争）；static **204/204**；`?v=50→51` |
| S54 | 主页再简化（三 tab + owner 三状态行） | 2026-12-01（用户批准）：① tabs 收敛为 学习路线 / 板子与驱动 / 网站推荐 三枚；删除 manage 与 about tab、`managePanel()`、状态 pill、分组头、`togglePreview` 内联预览、`#me-content` 容器；`?tab=manage|about|非法` → `replaceState` 归一为 `#/u/<id>` 并落回 routes（实测 `?tab=manage`、`?tab=about`、`?tab=bogus` 均被清；`?tab=works` 保留并选中）；`#/me` 登录别名改为 `#/u/<self>`（不带 tab）。② owner 行：本人该类型全部状态按 `updated_at` 降序；状态标 owner-only（已发布/草稿/已隐藏）；动作 已发布＝编辑/撤回、草稿＝编辑/发布/删除、被隐藏＝编辑/删除（不给自助重发）；标题链 已发布→`#/p/<id>`、草稿/被隐藏→`#/me/edit/<id>`；发布/撤回/删除仍走确认弹窗，成功后 `onRoute()` 重取。③ 公开行：仅 published、无状态标，侧动作保留「查看路线/查看详情」。④ owner 头部：配额淡字行（`#owner-quota` → `已用空间…`）、「我的」badge 与「编辑资料」按钮保留；**返回链与公开一致＝「返回资源库」→ `#/wiki`**，app/HTML/CSS 中「会员中心」「返回会员中心」字样清零（台账历史保留）。⑤ 发布入口仅顶栏（owner 页 view 内「发布内容」按钮计数 0）；`#/me` 未登录仍 gate；`#/me/edit`、`#/me/new` 不变。⑥ 附带：tab 点击与 `setTab` 会 `replaceState` 把当前 tab 写进 hash（默认 routes 不带参），保证操作/刷新后停在原 tab。⑦ 实测：stub 三状态全流程——works tab 两行（草稿 编辑/发布/删除、已发布 编辑/撤回，标题链分别为 `#/me/edit/`、`#/p/`）；发布→两行已发布；撤回指定帖→草稿；删除草稿→行数 2→1；sites tab 被隐藏行（编辑/删除、标题链编辑页）；360 无溢出；`#/me` 别名 hash 精确 `#/u/<self>`；公开页无 owner 行/状态标；真实浏览器六档 360/700/1280/1440/1920/2550 三 tab、返回链「返回资源库」、无横向溢出，深链 `#/p`、`#/k`、`#/me`、`#/me/edit`、`#/admin` 可达、console/exceptions 0。⑧ 测试：static **204/204**（X21–X34 重写、K8/K24/K25/K26/P6/S4 适配、版本 52）；stub **273 条 `FAILED=[]`**（新增 me_alias_redirect、owner_tabs_three、owner_no_legacy、owner_back_link、owner_badge_and_edit、owner_edit_dialog、owner_quota_header、owner_publish_single、owner_menu_items、owner_default_routes、owner_works_rows、owner_sorted_by_updated、publish_dialog/updates_row、withdraw_dialog/updates_row、delete_dialog/removes_row、owner_hidden_row、tab_manage/about/bogus_normalized、tab_works_kept、public_tabs_three、public_rows_no_status、owner_stack_360；夹具新增成员隐藏站点 000b；stub 支持 `post-delete`） |
| S55 | 个人主页三件（去返回链/面包屑/组头与小字 + 板卡/驱动分 tab） | 2026-12-01（验收反馈）：① 本人与公开 `#/u` 一律删 `#profile-back`「返回资源库」，`#/u` 路由顶栏无任何选中态（`renderNav` 映射里去掉 `/u`，`/`、`/explore`、`/wiki`、`/k`、`/p` 映射不变，实测 `/u` 页 `#nav a[data-nav].is-active` 数量 0）；② 删头部卡右上「成员主页 / Bob」面包屑整块（`.profile-top`/`.profile-crumb` 规则一并移除，头部卡 `margin-top: 0`）；删 tab 内重复组头（`.profile-toolbar` 的名称+N 条）与全部解释性小字（`.about-note` 三句「这些路线由作者本人维护…」「板子与驱动的完整详情在作品页查看…」「还没有分享网站。作者分享的站点会进入资源库…」），app.js 内 grep 三类关键词为 0；③ 空态只留一句状态（本人：`还没有学习路线 / 还没有板卡 / 还没有驱动 / 还没有网站推荐` + 「发布内容」文字链打开发布弹层；公开：仅状态句，无动作）；④ works 拆为 **板卡 / 驱动** 两 tab（tabs＝routes/boards/drivers/sites，计数各自按 type）；`?tab=works` 旧链 `replaceState` 归一 `#/u/<id>?tab=boards`，manage/about/非法仍归 routes；行 anatomy/状态标/动作/标题链继承 S54。⑤ 实测（stub 登录三状态）：板卡 tab 1 行草稿（动作 编辑/发布/删除、标题链 `#/me/edit/`、状态标「草稿」）、驱动 tab 1 行已发布（编辑/撤回、`#/p/`、「已发布」）；板卡行发布→已发布；驱动 0007 撤回→草稿；删除草稿→行消失；sites tab 被隐藏行（编辑/删除）；公开页 4 tab、无 `.owner-row`/`.owner-status`；`?tab=works`→`?tab=boards`、`?tab=drivers` 保留；360 行堆叠无溢出；真实浏览器六档 360/700/1280/1440/1920/2550 均 4 tab、无返回链/面包屑、`/u` 顶栏无选中、无横向溢出，深链 `#/u?tab=works`（→boards）、`#/u?tab=boards`、`#/u?tab=drivers`、`#/me`、`#/p`、`#/k`、`#/admin` 均可达、console/exceptions 0。⑥ 测试：static **205/205**（X25/X29/X31/X35 与 K25/L4/P13 重写）；stub **278 条 `FAILED=[]`**（新增 owner_tabs_four、owner_no_group_heads、owner_nav_no_active、owner_no_back_link、user_no_back_link、user_boards_one/user_drivers_one、owner_boards_rows/owner_drivers_rows、tab_works_normalized/tab_drivers_kept、public_tabs_four 等；`?v=52→53`） |
| S56 | 生产迁移确认 + 首次 push + Pages 核实 | 2026-12-01（用户明确指令 push 一次）：① **生产库与 dev 是同一 Supabase 项目**（`community/config.js` 指向 `https://dlveuxllnuydzlpmzcqn.supabase.co`，CLI `projects list` 仅此一个项目，ref `dlveuxllnuydzlpmzcqn`）——因此 S47 已应用的 `0016_route_lighten.sql` 即生产版本；本轮再核实：`pg_get_functiondef` 含 body 分支（`has_body_branch=true`），矩阵 `route_body_ok / route_empty_ok / route_body_only_ok / route_legacy_ok = true`、`route_single_stage_bad / route_bad_diff_bad / route_body_too_long_bad / route_body_html_bad = false`、`board_empty_bad=false`、`driver_ok/site_ok=true`，既有 route 1 条仍 valid。② push：`git push origin main`（无 force），首次三次因 `schannel: failed to receive handshake, SSL/TLS connection failed` 失败（curl 到 github.com 200，判定为链路偶发），第四次成功：`5e3945d..7e1d316 main -> main`；push 前 `git status` 为空，远程 `refs/heads/main = 7e1d316`。③ Pages 核实（`https://ww2186874-cyber.github.io/dianchuang-nav/`）：轮询 `community/index.html` 第 3 次起 `?v=53` ×6、`?v=52` ×0；抽查 `assets/community.css?v=53`(200, 92616B)、`assets/app.js?v=53`(200, 222274B，含 `renderBoards`、无 `profile-back`)、`config.js?v=53`(200)、`../data/links.js?v=53`(200)；无头 Edge 打开线上 `#/explore`（24 卡、无骨架、无溢出）、`#/wiki`（6 行资源、无溢出）、`#/u/872fcc32-2823-4129-b431-1609dddafa7b`（真实成员、4 tab `routes/boards/drivers/sites`、无返回链/面包屑、`/u` 顶栏无选中、无溢出），三页 console/exceptions **0**；`/community/` 目录 URL curl 200、`/community` 301→`/community/`。④ 说明：本轮 push 为一次性授权（未再 push）；S56 台账提交留在本地待下次授权 push。 |
| S57 | 个人主页排版审美轮（行序 / 头部 band / 单横线） | 2026-12-01：① 行内顺序改为 **标题 → 概览 → meta 置底**；动作移入标题行右对齐（`.p-row-head` flex：标题 flex:1、`.p-route-actions` margin-left:auto）；概览占满主体列宽（`max-width: none`）并 `-webkit-line-clamp: 2`（公开/owner 同）；删除行内类型标（`TYPE_LABEL[w.type]/[s.type]` 已无用例），精选标保留；行 padding / 分隔线保持原状（`.p-route` 22px 4px、`.p-work` 18px 4px、1px 分隔线）。② 头部卡横向 band：左 `.member-id`（头像＋昵称/badges/bio/direction），右 `.member-aside`（owner：编辑资料按钮＋配额淡字；公开：站点链 `#member-site` 有则显示）；`.member-head` 改 `gap:24px; margin-top:0`，≤900 `flex-direction: column` 堆叠。③ tablist 底部只留一条线：删 `.p-route-list` / `.p-work-list` / `.p-empty` 的 `border-top`，仅保留 `.profile-tabs` 的 `border-bottom`（实测列表 `borderTopWidth=0px`，六档一致）。④ 改前后几何（1440，公开页）：routes 行高 **130 → 143**、boards/drivers **118 → 132**；概览宽 **525/491 → 1207**（行宽 1215，满宽）；clamp **none → 2**；meta 从「标题下」移到概览下（boards 行 meta y 350→392，概览 y 376→363）；动作 y 与标题 y 对齐（318/318）。⑤ 实测：stub 行几何 `user_row_geometry`（titleTop=actsTop、概览满宽 1207/1215、meta 在概览下、clamp=2、listBorder 0px）、`user_row_no_type_chip`、`owner_row_geometry`（chips=0、status「草稿」、updated title 非空）、`owner_header_band`（id 105→aside 1147、aside top 89 < id bottom 161）、`owner_stack_360`（360 下 aside 在 id 下方、无溢出）；**282 条 `FAILED=[]`，console/exceptions 0**。真实浏览器六档 360/700/1280/1440/1920/2550 无横向溢出、单横线（listBorder 0px）、行高 146/129/132/132/132/132；深链 `#/u?tab=routes|boards|drivers`、`#/p`、`#/k`、`#/me` 均可达；干净载入 console 与请求错误 0。⑥ 测试：static **209/209**（新增 X36–X39；L3/P6/X29 适配；`?v` 53→54）；修复过程中顺带补回被误删的 `renderBoards/renderDrivers/renderSites` 三个渲染函数（自测发现板卡/驱动面板空白）。 |
| S58 | 主页验收三件（去 badge / 行间隙 / 已发布可删） | 2026-12-01：① 删「我的」badge：移除 `#owner-badge` 节点与 `.my-badge` 样式，app/css 内 grep 为 0（stub/static 断言改为「无 badge」）。② 行分隔改 12px 间隙、去发丝线：`.p-route-list/.p-work-list` 改 `display:flex; flex-direction:column; gap:12px`，`.p-route/.p-work` `border-bottom: 0` + `padding: 22px/18px 12px` + `margin: 0 -12px` + `border-radius: 12px` + `transition: background-color`，hover 内缩圆角块 `rgba(27,24,19,.04)` 作为边界；公开/owner/360 同口径（六档实测 `rowGap=12px`、`borderBottom=0px`、`radius=12px`、`padLeft=12px`）。③ 已发布行右侧增「删除」（`is-danger`，走既有 `post-delete` 确认弹窗；文案已是「确定删除「…」？删除后不可恢复。」），动作序＝**编辑 / 撤回 / 删除**；草稿＝编辑/发布/删除、被隐藏＝编辑/删除不变。④ 证据：stub `owner_rows_gap`（gap 12 / 行间实测 12px / border 0 / radius 12）、`owner_badge_and_edit`（badge 与 `.my-badge` 均为空，编辑资料按钮在 aside）、`owner_drivers_rows`（已发布动作 `编辑,撤回,删除`）、`published_delete_dialog`（标题「删除」，正文含「删除后不可恢复」）、`published_delete_removes_row`（确认后行消失，夹具 0005）；`owner_boards_rows` 保持草稿三动作；**285 条 `FAILED=[]`，console/exceptions 0**。真实浏览器六档 360/700/1280/1440/1920/2550 无横向溢出、行间隙 12px、无发丝线、内缩圆角 12px，深链 `#/u?tab=routes|boards|drivers`、`#/p`、`#/k`、`#/me` 均可达、无失败请求。⑤ 测试：static **210/210**（新增 X40；X38 改「12px 间隙 + 无发丝线 + hover 块」；版本 55）。 |
| S59 | 头像菜单分隔线 bug（非 admin 双线） | 2026-12-01（用户报障）：**根因**——菜单是「顺序 append + 固定插线」写法：`我的主页` 后无条件插一条分隔线，`管理台` 仅在 admin 时 append，其后又无条件插第二条；非 admin 时管理台缺失，两条分隔线相邻，出现双线。修复：改为**按可见分组生成**——`groups` 数组收集 `[我的主页]`、`[管理台]`（仅 admin，空组不 push）、`[退出登录]`（访客为 `[我的主页]`、`[登录 / 注册]`、`[注册并申请, 浏览公开内容]`），随后 `groups.forEach` 在 `i > 0` 时插一条分隔线，天然满足「组间一条、首尾无、相邻不重复」。实测（stub + 真实浏览器）：访客 4 项/2 条线、成员 2 项/1 条线、管理员 3 项/2 条线，三者 `adjacent=leading=trailing=0`。**与派单预期数字的差异**：派单写「非 admin=2、admin=3」；按「可见项序列」规则，管理员菜单只有 3 个可见项（我的主页/管理台/退出登录）→ 只有 2 个组间缝隙，故 admin 实测 2 条；「非 admin=2」对应访客菜单（2 条）。若确实要求 admin 3 条，需要再增加一个可见分组（例如把账号类操作拆成独立组），需用户确认。断言：stub 新增 `menu_dividers_guest`/`menu_dividers_member`/`menu_dividers_admin`（数量 + 无相邻/首尾）；static 新增 X41、K22/X33 改分组写法；`?v` 55→56；**285→288 条 `FAILED=[]`，console/exceptions 0**；static **211/211**。 |
| S60 | 测试卫生治本：落盘 Edge harness（唯一 profile/端口，禁止按名杀） | 2026-12-01（david 审计＋用户要求）：① 诱因——`community/README.md` 固定共享 `%TEMP%\dc-edge-profile` 会触发 Edge 单例转发，后启动进程被转发进既有实例，记录的 PID 失效；随后精确清理失败又退化为按名批量杀，误关用户浏览器。② 新增落盘 harness `community/tests/edge_harness.mjs`：`mkdtempSync` 每轮唯一 profile、随机空闲调试端口（不假设 9222）、本轮记录只写本轮 profile 内（不读历史 `.pid`）；`stopEdge` 先枚举 `Win32_Process` 复核「CommandLine 含本轮 profile」，主进程 `taskkill /PID <pid> /T /F`，随后最多 10 轮复核残留并逐个 `/PID` 终止；导出 `findEdge/listProcesses/stopEdge/startEdge/cleanupHarnessProfiles/killHarnessProcesses`，CLI `--live`（人肉调试）与 `--kill`（只杀 `%TEMP%\dc-edge-` 进程、不动目录）。③ `browser_stub_probe.mjs` 改为经 harness 启动/清理（`DC_DEBUG_URL` 可复用外部端口；异常/成功分支都 `await HARNESS.stop()`）；顺带修冷缓存抢跑：`nav()` 等 load＋骨架退场＋视图文本稳定，`clickText` 点击后 120ms 沉降。④ README 删掉固定共享 profile/固定 9222 手工样例，改为「直接跑探针（harness 自动启停）」＋ `DC_DEBUG_URL` 复用说明＋`--kill`/`--live`。⑤ 进程清理条款升级为强制：必须经 harness，禁止 `/IM`、`Get-Process msedge \| Stop-Process`、非本轮端口 `Browser.close`、读历史 `.pid`、手写临时杀进程命令。⑥ 自测：static **216/216**（新增 S60-1..5）；stub 经 harness **连跑 2 次 288 条 `FAILED=[]`**，console/exceptions 0；harness 归属复核实测——`START pid=21020 port=58912 profile=...\\dc-edge-WzvU4q`、启动后归属 14 个进程（main=true）、`STOP killed=[21020]`、停止后归属 **0**、用户既有 Edge 进程未受影响；每次 probe 结束 `dc-edge-*` 残留 0。⑦ 已知偏差：取证过程中误跑了一次 `--cleanup`，删除了 `%TEMP%` 下历史 `dc-edge-*` 目录（派单要求「旧垃圾不删」），已停止该行为，后续只 `--kill`；该操作未触碰用户浏览器 profile 数据（均为本项目历次探针临时目录）。 |
| S61 | 入社申请页重做（#/status 原「账号与权限」） | 2026-12-01（用户批准）：① 标题改 **入社申请**定位句「提交入社申请，等待管理员审批。」；删 `meTabs()` 与两处调用、删 `applyCard()`（两字段重复实现）；anon gate / 无 profile→`#/register` / disabled / deleting / private 读取失败保护分支全部保留。② 布局：宽屏 `#status-layout` 为 `grid 300px + 1fr`，左**状态栏卡**（badge／昵称／申请时间／一句状态 lead，`position: sticky`）＋右**表单卡**（五字段、`.page-card` 包裹、控件 `display:block; width:100%; box-sizing:border-box`），两卡直接进 grid——不再挂 `.loading` flex 容器（旧实现两卡嵌在 `.loading` 里，360 下控件被压到 76.6px）；≤900 单列堆叠；`> .page-card + .page-card { margin-top: 0 }` 消掉 18px 顶边差。③ 归一：approved 访问 `#/status` → `replaceState` `#/u/<self>`；`#/me` 非 approved → `replaceState` `#/status`（均不留历史项）。④ 菜单：`state.profile.status === "approved"` → 「我的主页」`#/u/<self>`，其余（含无 profile）→「入社申请」`#/status`，id 仍 `menu-profile`；admin/退出与分组分隔线口径继承 S59。⑤ 文案：删重复 `hint`（字数/唯一性并入 placeholder「2–24 字，获批后公开且需唯一」），隐私告知保留为字段级 `privateHint`，状态 lead 一句保留。⑥ 证据（stub 角色：pending/rejected/noprofile/approved）：`status_pending_h1`、`status_pending_badge`、`status_pending_nick`、`status_pending_form_five`（5 个 `.field`）、`status_pending_not_in_loading`、`status_geometry_columns`（2 列）、`status_geometry_top_delta_0`（**0px**）、`status_controls_full_width`（5 个输入宽 897/内侧 899）、`status_pending_menu`（入社申请→#/status）、`status_me_normalized`（#/me→#/status）、`status_360_stacked`（1 列、无溢出）、`status_360_btn_single_line`（按钮高 54、`white-space: nowrap`）、`status_rejected_form_title`/`status_rejected_prefill`（王五/20230003）、`status_noprofile_cta`（→#/register）、`status_noprofile_single`、`status_approved_redirect`（→#/u/<self>）、`status_approved_menu`；**308 条 `FAILED=[]`，console/exceptions 0**。真实浏览器六档 360/700/1280/1440/1920/2550 无横向溢出、H1 均为「入社申请」，深链 `#/status`、`#/me`、`#/u/<id>`、`#/register`、`#/admin` 均可达、无失败请求。⑦ 测试：static **222/222**（新增 S61-1..6，X24/J4/P6 适配）；stub 新增 pending/rejected/noprofile 三个角色与 `profile_private` 夹具，角色读取本人非 approved profile。 |
 2026-11-29：hover 由左单边 inset 改为整圈 1px outline，focus-within 2px + 2px offset；整圈绘制在封面之上、无静态红边；`?v=22`；static 131/131、stub 四态与 360 断言通过 |
 2026-11-29：去封面重复标题、摘要缺失占位槽、卡身固定槽位/等高、移除静态红边（仅 hover + focus-visible outline）；`?v=21`；static 131/131、stub 标题唯一/元信息对齐/红边非常驻/hover/1440/2550/360 全过；脚基线 1440=788.5px、2550=856.9px |
 2026-11-29 用户组织真实成员完成注册、登录、上传、下载；其中一次 4.5MB ZIP 真实上传成功、页面显示「已就绪」。该结论来自用户/真实成员，不是代理自测；K6 降级校验边界仍保留 |

---

## H. 每轮收尾动作（强制）

1. 跑与该轮相关的测试入口（§C），记录命令与真实输出/exit code。
2. `git status` 确认只有预期文件、无临时产物、无敏感值。
3. 更新本台账：新增债务写进 G.2、关闭项移到 G.3、新边界写进 G.1。
4. 在 commit message 与报告里写清：改了什么、验证到哪、还缺什么（不把未验证写成已通过）。
5. 需要部署时，遵守 §B（共享代码改动 → 全量重部署 + 重验）。