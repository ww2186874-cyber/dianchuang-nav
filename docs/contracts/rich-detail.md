# 电创导航 · 富文本详情契约（S112 定稿，S114 编辑器与校验收口）

> 版本：**v1.2（2026-12-03，S114，nina；S117 注：模块目录升 v112，route/site 作者入口停用，编辑器覆盖改挂 model）**　适用代码：`community/`（当前 `assets/js/v112/`；`?v=112`；模块 15 个，`markdown.js` 保留）
> 路线（lead 拍板，不另选）：**Markdown 子集字符串路线** —— `details.body` 仍是 string；不走块模型、不走 HTML 白名单、
> **不动 CSP**、**不放宽 `<>` 禁令**、标题/摘要/评论保持纯文本。
> 后端口径已由迁移 [0031_rich_detail_backend.sql](../../supabase/migrations/0031_rich_detail_backend.sql) 落地；
> 行为断言 [009_rich_detail_checks.sql](../../supabase/tests/009_rich_detail_checks.sql)。

---

## 0. 已确认的现状与硬约束（必须正面处理）

| # | 事实 | 证据 | 对实现的影响 |
| --- | --- | --- | --- |
| F1 | 正文现状：详情页把 `details.body` 塞进**单个 `<p>`**，靠 CSS `white-space: pre-wrap` 保留换行 | `detail.js` 正文段；CSS `pre-wrap` | 富文本必须换成**块级渲染器**；旧纯文本要在新渲染器下保持等价观感（单 `\n` = 换行、双 `\n` = 段落） |
| F2 | 全仓**禁止 innerHTML**（static 284 行扫描 13 模块） | `community/tests/static_checks.py` | 渲染器只能 `document.createElement` + `textContent`；任何拼接 HTML 字符串都会被静态断言打回 |
| F3 | 图集**已实现** hero + thumbs + lightbox，但只挂在正文之后 | `media.js:12-58`（`postGallery`）、`detail.js:331-333` | **置顶 = 移挂载点 + 尺寸/裁切口径**，不重做组件 |
| F4 | 三重硬墙：`_content_text_ok` 禁 `<>`（`0014:23-40`）、`details` 表级 CHECK ≤8192B（`0004:36-38`，草稿也受）、`body ≤4000` 字但实测 **2700 汉字 ≈ 8.1KB 就触顶** | 0014 / 0004 / S112 实测 | 0031 已把预算放宽到 **32768B**、body 上限 **8000 字**；**CSP 与 `<>` 禁令不动**（只给 `>` 开「行首引用」一个口子） |
| F5 | 草稿走 PostgREST 直写，**绕过**键白名单（`api.js` 草稿写入） | api.js 草稿段 | 语法/引用校验在**发布时**（`post_mutation`）与**已发布编辑**（`post_update_published`）严格生效；草稿只受字节预算 CHECK + 客户端编辑器约束 |
| F6 | CSP `style-src 'self'`（禁内联 style）、`img-src 'self' blob: + 两个 OSS 桶` | `community/index.html` meta CSP | 颜色只能 class/token；正文插图**只能**用本帖 OSS 附件签名 URL；`data:`/外链图全禁 |
| F7 | 附件签名 URL **TTL 120s**、前端缓存 90s、**不自动续期** → 停留 >2min 后灯箱/图片 403 | `upload.js#imageUrlFor`（`IMAGE_URL_TTL`） | 必须加**重签**策略（§5.4），并新增可选导出 `refreshImageUrl` |
| F8 | `explore` 卡片封面已用 `image_ids[0]`；列表 RPC 原先**没有** attachment_count | explore.js；0030 的 `posts_list_published` | 0031 起列表返回 `attachment_count` / `image_count`，列表 body 变纯文本摘要 |
| F9 | `teaserOf` / `firstLineOf` **直接截字符串** | `base.js:396` 等 | 富文本若原样进列表会截出 `**`/``` 碎片 → 列表 body 必须由**服务端**先净化成纯文本（§6） |
| F10 | `route` / `site` **没有** `image_ids`（只有 `cover_attachment_id`） | 0024 的 `_content_details_valid` | 图集只对 **board/driver/model/tool/other** 五类作品；route/site 详情不渲染图集（可用正文插图） |
| F11 | 已有可复用的附件校验 `_content_attachment_ids_valid`（帖 + 人 + `post_file` + `ready`） | `0014:300-333` | 0031 的插图引用校验复用其**形状**（另加 `mime like 'image/%'`） |
| F12 | 必坏的既有断言：S74-6（图集尺寸/键盘）、X22（route-body 单 `<p>`）、X19/X20（textarea rows / 4000 字） | 探针与静态检查 | S113 必须**改写**而不是删除（§9） |

---

## 1. 交付边界

**做**：正文 Markdown 子集渲染、列表纯文本摘要 + 附件计数、图集置顶、图片重签、rail 附件下载列表、编辑器工具栏/预览（S114 拆出）、spec 修订、断言改写。

**不做（明确砍，理由）**
| 砍项 | 理由 |
| --- | --- |
| HTML 白名单 / sanitize 富文本 | 与「禁 innerHTML」纪律和最小注入面冲突；字符串 Markdown 已够用 |
| 块模型（JSON blocks） | 旧帖全量迁移成本高、编辑器复杂度翻倍；字符串天然兼容 |
| 外链图 / `data:` 图 / 粘贴上传 | CSP `img-src` 不含外链与 data:；正文插图只允许本帖附件（F6/F11） |
| 内联样式 / 任意颜色 | CSP `style-src 'self'`；只给 5 个 token → class |
| 表格 / 脚注 / 任务列表 / 缩进嵌套 | 解析器复杂度与收益不成比例，S113 一律不支持 |
| 数学公式 / 图表渲染 | 需第三方库或 CDN，项目无构建、无 CDN |
| 评论/标题/摘要富文本 | 保持纯文本；评论 `_content_text_ok` 不动 |

---

## 2. Markdown 子集语法表（客户端渲染、Edge 预校验、DB 校验**三处同口径**）

### 2.1 块级（每行起判，**不支持块嵌套**；列表项内不解析标题/围栏/引用）

| 语法 | 写法 | 渲染 |
| --- | --- | --- |
| 段落 | 连续非空行 | `<p>`；段内单 `\n` → `<br>`（**旧纯文本兼容**：单换行=换行，双换行=分段） |
| 标题 | 行首 `## ` / `### ` / `#### ` | `<h2>` / `<h3>` / `<h4>`（**不允许 `# ` 一级**，避免与页面 h1 冲突） |
| 无序列表 | 行首 `- `（也接受 `* `，但统一输出 `<ul><li>`） | `<ul>` + `<li>`；连续同类行合并 |
| 有序列表 | 行首 `1. ` / `2. `…（1–3 位数字 + `.` + 空格） | `<ol>` + `<li>`；按出现顺序 1..n（忽略原数字） |
| 引用 | 行首 `> `（可带前导空格） | `<blockquote>`；内部按段落规则，**不再嵌套列表/引用** |
| 代码围栏 | 行首 ```` ``` ```` + 可选语言（`c`/`cpp`/`py`/`js`/`bash`/`text`/`ini`/空） | `<pre><code class="md-lang-<lang>">`；围栏内**逐字 textContent**，不做任何行内解析；必须闭合 |

### 2.2 行内（只允许单层，**不嵌套**）

| 语法 | 写法 | 渲染 | 限制 |
| --- | --- | --- | --- |
| 加粗 | `**文本**` | `<strong>` | 区间内不得再出现 `*`、`` ` ``、`[`、`{` |
| 斜体 | `*文本*` | `<em>` | 同上 |
| 行内代码 | `` `文本` `` | `<code>` | 区间内不解析任何标记 |
| 链接 | `[文本](https://…)` | `<a href target="_blank" rel="noopener noreferrer nofollow">` | **仅 `https://`**；≤10 条/正文；文本 textContent |
| 插图 | `![alt ≤100 字](attachment:<uuid>)` | `<figure class="md-figure"><img loading="lazy" alt="…"><figcaption>`（alt 非空才出 figcaption） | **仅本帖 ready 的图片附件**；≤9 张/正文 |
| 颜色 | `{token}文本{/token}` | `<span class="md-c-<token>">` | token ∈ `accent`/`muted`/`warn`/`ok`/`code`；**开闭使用同一 token**、单行内配对、不嵌套、不跨行 |

### 2.3 转义与边界

- 反斜杠转义仅 `*`、`` ` ``、`[`、`]`、`!`、`{`、`}`、`#`、`>`、`-`：`\*` → 字面 `*`。
- **原始 HTML 一律不解析**：正文出现 `<`（任何位置）或行内 `>`（非引用行首）→ 校验拒绝（DB 权威）；渲染器即使拿到脏数据也**只当文本**输出（双保险）。
- **实体不解码**：`&amp;` 原样显示 `&amp;`（渲染器不调用任何 HTML 解析/实体解码）。
- 未配对的 `**`/`*`/`` ` `` 按**字面文本**渲染（不报错、不吞内容）；颜色/围栏/链接/插图是「结构」，未闭合即校验失败。
- 上限（**DB 权威**，Edge 预校验同值，客户端编辑器先行提示）：

| 项 | 上限 |
| --- | --- |
| `details.body` 字符 | **8000** |
| `details` 字节（`pg_column_size` / UTF-8） | **32768** |
| 链接 | 10 条/正文 |
| 插图 | 9 张/正文 |
| 块（标题/列表/引用/围栏） | 120（标题、列表项、引用行和围栏开头计 1 块） |
| 行 | 400 |
| 颜色区间 | 同一行可有多个独立区间，开闭使用同一 token，不嵌套 |

---

## 3. 渲染器规格（S113 JS）

- **位置**：新模块 `assets/js/v112/markdown.js`（渲染、解析与校验，无 I/O；只依赖 `base.js` 的 `el`/`svgIcon` 等）。
  导出：`renderMarkdown(body)` → `DocumentFragment`；`plainSummary(body, max)`（客户端兜底，服务端已摘要）；`MD_LIMITS` 常量。
- **算法**：`split('\n')` → 块扫描（状态机：普通段落 / 列表 / 引用 / 围栏）→ 每块内做行内扫描（单一正则 token 化：`**`、`*`、`` ` ``、`![..](..)`、`[..](..)`、`{token}`）→ 生成 DOM 节点。
- **DOM 纪律**：
  1. **禁止** `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write`；
  2. 所有文本走 `document.createTextNode`（或 `el(..., text)`）；
  3. 链接 `href` 必须再次校验 `https://` 前缀（渲染器内自检，不只靠 DB）；
  4. 插图 `src` 只来自 `imageUrlFor(attachmentId)`（签名 URL），**禁止**把 `attachment:` 字符串塞进 `src`；
  5. 颜色 → 固定 class 字符串拼接（白名单 map 查表，未知 token 直接丢弃标签只留文本）。
- **混排**：渲染器产出片段插入 `.detail-body`；**旧纯文本**（无任何 Markdown 标记）应产出与现状视觉等价的 `<p>`（单 `\n`→`<br>`），保证 270+ 旧帖观感不突变。
- **性能**：8000 字正文一次性解析；单帖一次渲染，不做增量；避免正则回溯（禁止嵌套量词，逐行扫描）。

---

## 4. 校验/消毒规格（三层同口径）

| 层 | 位置 | 内容 |
| --- | --- | --- |
| 客户端（编辑器） | `publish.js`（S114） | 输入时计数（字数/链接/插图/块），超限即时提示；发布前 `checkMarkdown(body)` 与 Edge 同规则（复用同一份规则常量，避免口径漂移） |
| Edge（预校验） | `_shared/markdown.ts` + `post-update-published` | `checkMarkdownBody` / `checkMarkdownDetails`：语法 + 预算；不通过 → `VALIDATION_FAILED`。**post-mutation 输入无 details**，发布路径的 details 校验由 DB 完成（如实记录，不假装 Edge 也校验了） |
| DB（权威） | 0031/0032：`_content_markdown_ok` / `_content_markdown_body_ok` + 表 CHECK | 发布（`post_mutation`）与已发布编辑（`post_update_published`）校验语法 + **插图引用必须本帖 ready 图片**；草稿只受 32768B CHECK |

**消毒原则**：不「清洗后放行」，而是**校验拒绝**（返回 `VALIDATION_FAILED`）。渲染器另做一次防御性白名单（即使库里有脏数据也只渲染为文本），不依赖单一层。

---

## 5. 插图与签名

### 5.1 引用格式
`![alt](attachment:<uuid>)`：`uuid` 必须是**本帖**（`post_id`）**本人**（`owner_id`）`kind='post_file'` `status='ready'` 且 `mime like 'image/%'` 的附件。渲染时查不到/非图片 → 该图**不渲染**（文本保留 alt），其余正文照常渲染。

### 5.2 与图集的关系
- 正文插图顺序 = 出现顺序；详情页**图集（image_ids）在前、正文在后**（§7）；
- 灯箱（lightbox）打开范围：**当前页所有可见图片** = 图集 ids + 正文插图 ids（去重、按渲染顺序）；`galleryState` 补 `ids` 数组（当前只存 `urls`）。

### 5.3 尺寸
- 正文插图：单列、`max-width:100%`、`height:auto`、圆角 6px、`loading="lazy"`；不裁切（电路图/截图不能切）；
- alt 文本在 figcaption（≤100 字），空 alt 不出 figcaption。

### 5.4 签名重签（**必做**，否则停留 >2min 灯箱 403）
- 冻结 `imageUrlFor(attachmentId)` 签名（现有调用点不破）；
- 新增可选导出 `refreshImageUrl(attachmentId)`：忽略缓存强制重签一次（内部 `Api.downloadUrl`）；
- **`img` 元素监听 `error` 事件** → 调 `refreshImageUrl` 一次；成功后替换 `src`（**每张图只重签一次**，失败则显示占位并停止，避免循环）；
- **打开灯箱前**对当前张调用 `refreshImageUrl`（TTL 边缘场景）；
- 图集 thumbs 与正文插图共用同一缓存键（`imageUrlCache` 已有）。

---

## 6. 列表口径（S112 已由 0031 落地）

| 入口 | `details.body` | 其它 |
| --- | --- | --- |
| 列表（`posts_list_published` / `posts_list_mine`） | **服务端纯文本摘要 ≤200 字**（`_content_markdown_plain`：去标记、链接留文本、插图留 alt、颜色标签剥掉、压缩空白） | 新增 `attachment_count`（ready `post_file` 总数）、`image_count`（其中图片数）；`comment_count` 不变 |
| 详情（REST `posts?id=…&select=details`） | **全量原文**（Markdown 源码） | 前端渲染 |
| 搜索 | 仍用**全量** body（`posts_search_match` 未改） | 摘要改造不影响召回 |

- 列表摘要**不含** `**`/``` ` ```/`##`/`{` 等标记 → `teaserOf`/`firstLineOf` 可直接截断，无碎片。
- `attachment_count`/`image_count` 用途：列表行「N 附件」徽章、rail/图集角标；**前端旧代码忽略新列**（S112 已验证旧参数形状 200、11 列不变，新列追加在后）。
- 旧前端（未升级）在窗口期看到的是摘要文本 → 观感只会更好（无标记碎片），不会破。

---

## 7. 图集置顶（S113）

- **挂载点**：`detail.js` 把 `postGallery(imageIds, title)` 从「正文之后」移到**正文之前**（紧随标题/元信息块之后、`.detail-body` 之前）；`postGallery` 组件本身不改（`media.js:12-58`）。
- **hero（首图）**：桌面 `max-height: 420px`、`object-fit: contain`（**不裁切**，示意图/实物照片都完整）、背景 `--surface-sunken`；窄屏 `width:100%; max-height:260px`。
  - 注（G-5）：`--surface-sunken` 当前实际取值 = `var(--paper-3)`（`#f6f1e7`），语义等价，视为已满足。
- **thumbs**：64×64、`object-fit: cover`、圆角 4px；当前项 `aria-selected="true"` + 主色描边；**roving tabindex**：`←/→` 在 thumbs 间移动焦点并切换 hero，`Home/End` 跳首尾，`Enter/Space` 打开灯箱（对齐 S74-6 的键盘口径，需改写断言见 §9）。
- **文件下载 rail**（右栏附件区）：保持 `media.attachmentReadonlyList`，新增每行：文件名（截断）+ **格式徽章**（`fmt`/扩展名映射：`zip/pdf/stl/scad/3mf/html/png…`）+ `fmtBytes(size)` + 「下载」按钮（签名 URL，`target=_blank rel=noopener`）；`tool` 帖的 HTML 附件额外「运行」按钮（`#/tool/<id>` 深链，保留现有行为）；360 单列堆叠（rail 在正文之后）。
- **route/site 标题类**：无 `image_ids`，不渲染图集；正文插图（`attachment:` 引用）可用（F10）。

---

## 8. 编辑器（S114，nina）

- 路线正文 textarea 保留 8 行，tool/model/other 描述保留 6 行，`maxlength=8000`。工具栏支持加粗、斜体、行内代码、h2–h4、两种列表、引用、代码围栏、链接、插图及五色调色板；直接包裹选区或为选中行加前缀。
- 「预览」切换正文下方的预览区，输入后实时调用与详情页共用的 `renderMarkdown`；旧纯文本单换行为 br、双换行为段落。
- 链接弹窗校验 HTTPS 并将焦点移到出错字段。插图仅从本帖 ready 图片中选，使用 `attachment:` 引用。
- 工具栏随可用宽度换行，计数显示当前字数、块数和 details 剩余 UTF-8 字节。正文结构错误标出行号，提交时定位源行。草稿使用表级 CHECK，发布仍以 DB 为权威。
- 长度超限的行号按**越限字符所在行**定位：从第 8001 个字符起跳过边界换行；若其后全为换行，回退到最后一个非换行字符所在行；错误提示与提交选区都指向该行（纯客户端展示口径，Edge/DB 无行号协议）。
- 0032 与 Edge 对齐颜色 token 配对及围栏块预算，具体回归用例见 `supabase/tests/010_markdown_validation_alignment_checks.sql`。

---

## 9. 断言改写与新增（S113 执行）

### 9.1 必坏断言改写（不许删，只许改口径）
| 断言 | 现状 | 改写为 |
| --- | --- | --- |
| **S74-6**（图集尺寸/键盘） | 断言 hero 高度/缩略图尺寸与 `←/→` 行为（旧挂载点、旧尺寸） | 断言**新挂载点**（图集在正文前）、hero `object-fit: contain` 与 max-height、thumbs 64×64、roving `←/→` + `Home/End`、灯箱可开 |
| **X22**（route-body 单 `<p>`） | 断言 route 正文是**单个** `<p>` | 断言 route 正文经渲染器：段落数 = 源文本空行分段数；`**` 渲染为 `<strong>`；不出现 `**` 字面 |
| **X19**（textarea rows） | 断言固定 rows | 按新编辑器结构断言 rows/自动增高口径（S114 定稿值） |
| **X20**（4000 字上限） | 断言 4001 字被拒 | 断言 **8000 字**被拒（8001）且 8000 通过；details 32768B 边界同测 |

### 9.2 新增断言（stub 探针 + 静态检查，名字固定）
| 断言名 | 口径 |
| --- | --- |
| `md_render_blocks` | 标题/列表/引用/围栏/加粗/斜体/行内代码在详情页生成对应 DOM（h2/h3/ul/ol/blockquote/pre/strong/em/code） |
| `md_render_no_innerHTML` | 渲染后 `.detail-body` 内无 HTML 注入（用文本用例 `**a**<b>` 证明 `<b>` 以文本显示） |
| `md_plain_compat` | 旧纯文本（单 `\n`/双 `\n`）渲染 = 段落+`<br>`，无标记残留 |
| `md_list_summary_plain` | 列表接口返回 body ≤200 且无 `**`/``` ``` ```/`##`/`{`；列表渲染不含标记文字 |
| `md_attachment_counts` | 列表行「N 附件」与 `attachment_count`/`image_count` 一致（图 1 + PDF 1 → 2/1） |
| `md_xss_cases` | §10 的用例逐条：全部**拒收**（发布 400/VALIDATION_FAILED）或**渲染为文本** |
| `md_gallery_top` | 图集 DOM 在 `.detail-body` 之前（DOM 顺序断言） |
| `md_image_resign` | 模拟 `error` 事件后触发一次 `refreshImageUrl`，`src` 更新；不无限重试 |
| `md_rail_formats` | rail 行含格式徽章 + 大小 + 下载按钮；tool 帖 HTML 附件有「运行」入口；360 单列无溢出。**360 单列时附件行允许两行布局**（文件名一行；格式徽章 + 大小 + 下载一行），避免窄屏文件名被截成约 10 字（S111 取证实测），样式由 iris 按此口径补 |

### 9.3 命令
```powershell
python community/tests/static_checks.py            # 含禁 innerHTML、模块清单/版本、断言名存在性
node community/tests/browser_stub_probe.mjs        # 新增 §9.2 断言
node community/tests/browser_probe.mjs             # 真页面（1440/360/2550，无横向溢出、无 console）
python supabase/functions/tests/static_checks.py   # Edge 侧（markdown.ts 规则常量/无 innerHTML）
node --experimental-strip-types supabase/functions/tests/run_pure_cases.ts
```

---

## 10. XSS / 注入用例（S113 必须覆盖，DB 与渲染器双层）

| # | 用例 | 期望 |
| --- | --- | --- |
| 1 | `<script>alert(1)</script>` | 发布 400（DB `_content_markdown_body_ok` 拒绝 `<`）；渲染器不执行 |
| 2 | `<img src=x onerror=alert(1)>` | 同上（`<` 拒绝） |
| 3 | `[x](javascript:alert(1))` | 发布 400（`MD_BAD_LINK`）；渲染器自检拒绝 |
| 4 | `[x](http://example.com)` | 发布 400（非 https） |
| 5 | `![x](https://evil.example/x.png)` | 发布 400（插图只允许 `attachment:`） |
| 6 | `![x](attachment:<他帖附件id>)` | 发布 400（`_content_markdown_image_refs_ok`） |
| 7 | `![x](attachment:<本帖非图片附件>)` | 发布 400（非 `image/%`） |
| 8 | `![x](attachment:<本帖 uploading 附件>)` | 发布 400（非 ready） |
| 9 | `{red}红{/red}` | 发布 400（颜色白名单） |
| 10 | `{accent}{warn}嵌套{/warn}{/accent}` | 发布 400（不嵌套） |
| 11 | `data:image/png;base64,…` | 发布 400（`data:` 不是合法链接/插图目标；CSP 也不允许） |
| 12 | 正文 `&lt;script&gt;`（实体） | 通过（纯文本），页面**显示字面**，不解析 |
| 13 | 围栏内 `[x](javascript:1)` | 通过（围栏内不解析），渲染为代码文本 |
| 14 | 8001 字 / 32KB+ details | 发布 400（长度/预算） |

---

## 11. spec 修订口径（S112 同轮已落，S113 复核）

| 位置 | 现状 | 修订 |
| --- | --- | --- |
| spec §2.2 | 「富文本第一版不做」 | 改为「第一版为 **Markdown 子集字符串**（见 rich-detail.md），不做 HTML/块模型」 |
| spec §188（sanitize 笔误段） | 写的是「sanitize 后入库」类表述 | 改为「**校验拒绝 + 渲染白名单**，不做 HTML sanitize（存储层无 HTML 通道）」 |
| spec §7.7（details 字段表） | `body ≤4000`、details ≤8192B | 改为 `body ≤8000 字`、details ≤32768B，并注明 `> ` 仅引用行首 |
| spec §12.3（列表） | 列表 details 全量 | 改为「列表 body 为 ≤200 字纯文本摘要 + attachment_count/image_count；详情全量」 |
| changelog | — | **S113 集成轮**追加版本行（本轮不加，数据/后端轮由 maintenance-log S112 记录） |

---

## 12. 风险与未验证

1. **渲染器与 DB 规则漂移**：三处实现（TS/SQL/JS）必须用同一份限制常量；S113 需加一条静态断言比对（`MD_LIMITS` 与 SQL 常量文本一致，人工 review 兜底）。
2. **图集置顶后的首屏高度**：hero 420px + title 可能把正文推到首屏外；需 1440/360 实测（S113 目测 + 断言），必要时 hero 改 320px。
3. **签名重签的并发**：同一附件多处引用（图集 + 正文）时 `refreshImageUrl` 可能并发触发；以「每附件一次」去重（进行中 Promise 复用）。
4. **旧帖细节**：旧 body 含 `*`（如「3*4」）会被当成未配对斜体标记 → 按「未配对按字面渲染」处理；已有 300 条种子帖中未出现成对 `**`，S113 需抽查详情页无观感突变。
5. **10k 行性能**：列表新增两个 scalar count 子查询（每行两次索引扫描），10k 行下成本未压测（与 T37 同源追踪）。

---

## 13. explore/wiki 页头与卡片（S60/S61 冻结；S113 集成写入）

> 冻结于 2026-12-03（lead 核 leo 提案 + iris 交付后）。本节是 explore/wiki 页头的**唯一几何与选择器口径**；
> 实现：[explore.js](app-modules.md#1-模块清单15-项)、[wiki.js](app-modules.md#1-模块清单15-项)（当前 `v112/` 路径见 app-modules §1 模块清单），
> 样式：[explore.css](../../community/assets/css/explore.css)、[wiki.css](../../community/assets/css/wiki.css)。

### 13.1 explore 页头（两行可见）

| 项 | 冻结值 |
| --- | --- |
| 可见 h1 | 并入 `.explore-search-row` **首位**（不需要 visually-hidden；焦点可见基线）；选择器冻结 `.explore-head .explore-search-row h1`，15px / 600 / `margin-right: 12px`；`id="explore-title"` 保留（`focusHeading` 聚焦它） |
| 页头留白 | `.explore-head { padding-top: 28px; }`（原 56） |
| 搜索行 | `.explore-search-row` = h1 + 搜索 `1fr` + `#explore-stat` 右侧；`display:flex; align-items:center; flex-wrap:wrap` |
| 与筛选行间距 | `.filter-bar { margin-top: 14px; }`，断言 12–20px |
| 首卡 top | 1440 **< 320px**；360 **< 420px**（探针实测断言） |
| 360 换行（≤900） | 行 1 = h1 + `#explore-stat`；行 2 = 搜索整行（≈100px）；首卡 <420 仍成立 |
| 焦点环 | `.explore-head h1:focus { outline:none }` **必须**改为 `:focus-visible` 描边（断言钉规则存在）；不允许全局去掉焦点环 |
| 卡片节奏 | `.feed` gap 18 保持；`.feed-media` 16:9 cover 保持；`.card-flags` 左上 10px / h26 保持（type-chip + feat-mark） |
| 新增角标 | `.feed-badges`（absolute top10 right10，flex gap4 h26，字号 11–12，`pointer-events:none`）+ `.feed-badge.is-image` / `.feed-badge.is-attach`；**0 不渲染**；`aria-label` 为「N 张图片」「N 个附件」 |
| 卡片单行 | `.feed-title` clamp1（1440 h20 / 360 h24）；`.feed-teaser` clamp1 h20；`.feed-foot` nowrap 保持 |
| DOM 顺序 | link → badges → foot；`.feed-item` `position:relative`（iris 核） |

### 13.2 wiki 页头

| 项 | 冻结值 |
| --- | --- |
| 留白 | `.wiki-head { padding-top: 24px; }`（原 34） |
| 副标题 | 删 `.wiki-sub` 规则与 DOM；页头只留 h1（自然收紧，不额外加 padding） |
| 版心 top | `.wiki-layout` top **≤ 175px**（1440，探针断言） |

### 13.3 死 CSS 删除清单（iris 执行，S113 已核）

删：`.eyebrow`、`.eyebrow-dot`、`.explore-head-top`、`.explore-head-text`、`.explore-sub`、`.explore-sub-link`、`.wiki-sub`。

### 13.4 iris 偏差裁决（lead 2026-12-03）

- D-1 接受（首卡实测 256.94px/1440、378.91px/360，只需达标）；
- D-2 接受（`.feed-media` 16:9 与 clamp1 优先，不强行加 padding 破比例）；
- D-3 半死 `.explore-head h1` 基础规则**保留**（记微清理候选，S113 不动）；
- D-4 rail 附件行 360 两行布局以集成实测为准（见 §9.2 `md_rail_formats`）。

### 13.5 断言（S113 集成轮）

新增：`explore_header_declutter`（h1 可见口径）、`explore_two_line_header`、`explore_card_badges`、`explore_card_single_line`、`wiki_header_declutter`；
改写：P10k / P10m / R2 / P10x(R2 链接式副标题→不存在性)、`explore_page_heading` / `explore_title_area_rhythm` / `explore_title_two_line_gap` / `wiki_page_heading`；
几何断言：首卡 top（<320 / <420）、`.wiki-layout` top ≤175、360 搜索行换行、h1 `:focus-visible` 规则存在。

## 14. 变更规则
- 本文件由 S112 定稿；S113/S60/S61/S62 若发现冲突 → **先停报 lead**，批准后同轮更新本文件 + spec + changelog。
- 数据/权限/错误码仍以 spec 为准；本文件只规定富文本正文与详情展示口径。