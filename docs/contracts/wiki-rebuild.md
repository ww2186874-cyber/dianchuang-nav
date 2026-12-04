# 电创导航 · 资源库重做契约（wiki-rebuild）

现行页面和复测入口见下节。§0 起保留 S117 阶段 1 的方案，其中分类卡片、空分类和 `cat` 滚动定位已于 S125 更新，S131 调整首页整卡交互与空分类展示，S132 隐藏顶栏空分类菜单项并去掉卡内分类说明。全站搜索与主题见[壳层契约](shell-search.md#unified-search)。S131 起，下表现行行为覆盖 §1.3 / §3.2 中「卡内条目链接列表 / 逐项 Tab」与「可选分类说明」的旧描述，历史章节保留原文。

<a id="category-pages"></a>

## 资源库首页、分类目录与资料正文（S125–S131）

| 入口 | 页面行为 |
| --- | --- |
| `#/wiki` | 首页保留页眉、快捷入口、仅非空分类的卡片和最近更新。同一行卡片按本行最高的卡片等高。空分类不渲染卡片、不占位；当前三张非空卡（官方工具 / 硬件元器件 / 学习课程）。卡片只显示分类名与条目数，不再渲染分类说明小字。点击卡头、条目文字或卡内留白都打开对应分类；卡内条目只是纯文本预览，不单独链接、无独立 hover，进入分类后条目才可点（目录链接与正文主操作）。 |
| `#/wiki?cat=<分类 ID>` | 目录只列当前分类的真实资料，默认打开该类排序首条。排序依次按精选优先、更新日期倒序和中文标题。单条资料也列在目录中，空分类显示「暂无资料」。 |
| `#/wiki?cat=<分类 ID>&item=<资料 ID>` | 切换目录链接即更新右侧正文与地址，刷新、复制或前进后退可还原所选资料。条目必须属于当前分类并匹配当前筛选。无法匹配的 `item` 会从地址移除，改读首条匹配资料；匹配数为零时显示空态。 |
| `#/wiki?q=<词>`、`#/wiki?view=recent` | 首页关键词深链单列全库匹配项，最近更新深链定位并聚焦该节。带 `cat` 时只筛当前分类。清除筛选保留当前资料、分类和既有的 `view`，焦点归还顶栏搜索。 |
| `#/k/<资料 ID>`、`#/k/<资料包 ID>` | 独立详情沿用原地址、返回所属分类的链接及复制入口。资料包深链定位到对应下载行。 |

桌面左侧目录显示分类名，并用 `aria-current="page"` 标记正在阅读的资料。760px 及以下，目录在正文上方换行。正文显示资料标题、简介、元数据和已有资料包。主操作与复制链接位于资料摘要后。由分类阅读页复制的地址会显式带上 `item`，由独立详情复制的是当前 `#/k/…` 地址。面包屑返回资源库时保留已有的关键词。

维护入口是当前版本目录的 `core.js`（解析分类地址）、`wiki.js` 的 `wikiHome`（非空分类过滤与全空态）、`wikiCategory`（本类选择、筛选及空态）、`wikiDocArticle`（两种详情共用的正文）和 `renderWikiDoc`（独立详情外壳）。首页预览复用 `row.js` 的只读预览模式（`preview: true`：纯文本标题，不生成条目链接或操作链接）。官方资料只从 `data/links.js` 读取。顶栏菜单和搜索来源见[统一搜索与资源库导航](shell-search.md#unified-search)。

资源库沿用[全站正文版心](maintenance.md#c5-全宽顶栏与居中正文)，内容宽最多 1200px。分类卡片随版心宽度排布：当前三张非空卡在 1440 和 2550 宽度一行三等分，360 宽度为单列；空分类不出卡、不占位。

首页整卡的命中范围由 `wiki.css` 中的 `.wiki-category-link::after` 覆盖整卡（含条目文字），条目不再有独立命中层；每张卡只有一个 Tab 停靠点。复测时点击卡头、条目文字、内边距和补齐的空白都应进入分类；Tab 只停在卡片入口，焦点环可见；条目文字不出现下划线与 pointer 光标。

资源库首页渲染后将焦点移到主标题，方便键盘和读屏用户定位。主标题聚焦时不绘制轮廓，链接、按钮和跳转到正文的入口仍保留键盘焦点提示。在 `#/wiki` 刷新并检查当前焦点仍是 `#wiki-title`，同时标题的 `outline-style` 为 `none`。按 Tab 检查快捷入口和卡片入口的焦点提示（每卡仅一个停靠点，条目文字不进入 Tab 序）。

在本地 HTTP 服务打开「官方工具」分类，确认首条资料的正文和操作已出现。点击另一条后依次检查刷新、浏览器后退、复制和工具链接。用筛选深链进入 MSPM0 后清除关键词，应仍阅读 MSPM0。再测单条的学习课程、该课程的资料包深链、空分类、非法跨类 `item` 和无匹配的关键词。360 宽度检查目录在正文上方可操作，1440 和 2550 检查目录与正文并排及两主题。浏览器回归在 `community/tests/browser_stub_probe.mjs`，相关检查包括 `wiki_home_card_single_target`、`wiki_empty_categories_hidden`、`wiki_category_history_local`、`wiki_category_bookmark_refresh_filter` 和 `wiki_category_invalid_item_and_filter_scope`。实测记录见[维护日志](maintenance-log.md) S125 至 S131。

## 0. 决策、范围与非目标

### 0.1 用户已拍板

| # | 决策 | 含义 |
|---|---|---|
| U1 | 成员资源分享**功能全砍** | 发布弹窗资源组、`/me/new/route|site` 表单、成员主页「资源分享」tab、wiki 成员数据源全部移除；不是隐藏入口 |
| U2 | 骨架先搭、内容边看边填 | 阶段 1 用现有 4 条官方数据 + 七分类空壳；内容在阶段 3 分批补 |
| U3 | 风格参照嘉立创 wiki（用户截图） | 深色、顶栏搜索左 + 悬浮下拉导航右、hero 渐变大会标题/副标题/三胶囊、分类卡片网格、最近更新双列条、页脚；阶段 1 只落库页，顶栏/全站搜索在阶段 2 |
| U4 | 逐阶段实施 | 阶段 1 库本体 + 功能砍 + 测试改写；阶段 2 全站顶栏/搜索/悬浮导航/主题统一；阶段 3 内容分批 |

### 0.2 lead 裁决

- 存量 `route`/`site` 帖**保留只读**：不物理删数据、不删 DB 类型、不迁移，`#/p/<id>` 深链保活；存量清理另轮再议。
- 阶段 1 **零 DB 迁移**；只改前端/数据/测试/文档。可回滚。
- 阶段 2 才做全站顶栏、全站搜索、悬浮导航、全站主题；阶段 1 不越界改其他页面视觉。
- 竞赛资料子分类等 T20 决策；联系我们内容需用户真实信息，契约只留占位。

### 0.3 非目标（阶段 1 不做）

- 不写 `#/search`、不做 Ctrl+K、不做全站悬浮导航（阶段 2）。
- 不删 `posts` 表的 `route`/`site` 类型、不删存量行、不迁移附件、不改 RLS/RPC/Edge。
- 不把成员作品（`board/driver/model/tool/other`）搬进资源库；作品页不动。
- 不做自动抓取标题/favicon/截图；不镜像外部合集；不收录盗版/破解。
- 不新增第二个数据源；`data/links.js` 仍是官方条目唯一来源。
- 不在本契约内决定 hero 最终文案与第三胶囊目的地（见 §10 开放项）。

## 1. IA：七分类 + 自由标签 + 条目模型

### 1.1 分类（固定顺序）

七分类为**展示顺序**，不因空/非空改变顺序；空分类隐藏（§1.5）。

| 顺序 | 分类 id（提案） | 名称 | 收什么 | 不收什么 | 图标 key（前端映射） | 与旧数据关系 |
|---:|---|---|---|---|---|---|
| 1 | `tools` | 官方工具 | 实验室自研、可网页直开的工具；协会官方工具链接 | 外购商业软件、破解工具 | `tool` | 旧 `tools` 整类迁入（现有 2 条） |
| 2 | `lab` | 设备实验室 | 实验室设备、仪器、调试器、耗材与使用资料 | 个人购买推荐、二手交易 | `lab` | 新分类；初期可为空隐藏 |
| 3 | `ai` | AI | AI 工具、模型、课程、实践教程 | 无出处聚合包、需登录才能看的封闭资源（除非注明） | `spark` | 新分类 |
| 4 | `hardware-components` | 硬件元器件 | 元器件、开发板、模块、厂家手册、调试器资料 | 自己画的板子（走成员作品 `board`） | `chip` | 旧 `docs` 整类迁入（现有 1 条） |
| 5 | `learning-courses` | 学习课程 | 课程、课业传承、竞赛资料与学习路线（策展条目） | 成员个人学习路线（已停用） | `book` | 旧 `heritage` 整类迁入（现有 1 条 4 pack） |
| 6 | `software-network` | 软件网络 | 软件、开发工具、网络/运维、网站与在线服务 | 盗版软件、需绕过授权的资源 | `code` | 新分类（旧空 `software` 不沿用） |
| 7 | `collections` | 合集 | 外部资源库/导航/合集索引 | 镜像站、网盘转存、盗版合集 | `stack` | 新分类；只链接不镜像 |

**旧分类处置**：`hardware`、`software`、`learning` 当前均为 0 条，**退休不再展示**；旧 `docs`、`heritage`、`tools` 按上表迁入，旧 id 不再作为新分类 id。`data/links.js` 的分类 `/` 条目 id 迁移与 AGENTS §2 修订见 §2。

### 1.2 条目模型

每个分类 `items[]`，条目为**外部链接/官方工具链接**，不承载成员上传。

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 稳定、唯一、kebab-case；不改已有 id；详情/深链以它为准 |
| `title` | 是 | 条目标题 |
| `url` | 是（合集可只有 `allUrl`） | 主链接；`tools/*.html` 用站点根相对路径，渲染时 `resolveOfficialUrl` 归一化 |
| `kind` | 是（新条目） | `tool` / `tutorial` / `site` / `collection` / `driver`，对应徽标「工具 / 教程 / 站点 / 合集 / 驱动」 |
| `summary` | 是 | **一句推荐理由**（复用现有字段；不新增 `why`，见 §2.2） |
| `updated` | 是 | `YYYY-MM-DD`；最近更新排序依据；无真实日期不得编造 |
| `tags` | 否 | 自由标签数组；参与库内搜索与展示，不做固定枚举 |
| `source` | 合集/精选必填，其余建议 | 出处/来源；合集与精选上浮时必须在行内显示 |
| `pick` | 否 | `true` 表示精选单条；每分类**至多 1 条**，上浮并显示「精选 · 出处：<source>」 |
| `urlLabel` | 否 | 主链接文案，默认按 `kind` 取「打开工具 / 访问站点 / 查看合集 / 资料下载」 |
| `pack` / `allUrl` / `size` / `format` / `links` | 存量兼容 | 存量官方条目保留；**新增外部条目不使用 `pack` 镜像文件**；合集用 `url`/`allUrl` 外链 |

**存量 pack 的展示口径（已定）**：存量官方条目的 `pack` 列表**保留**，只在 `#/k/<id>` 官方详情页展开为子链接；分类卡内只显示「合集 · N 个资料包」+「详情」入口，不把 4 个 pack 平铺到卡片。`#/k/<pack-id>` 深链继续定位到对应资料包（`is-target`）。**仅新增外部条目禁止 pack**；存量 4 条不受此限。

**类型徽标**：`kind` 唯一决定徽标，不从 URL 猜；迁移旧 4 条按 §2.3 的“内容自证”规则判定。徽标只是视觉标签，不改变链接行为。

**合集纪律**：

- 合集是**入口链接**，不是本地内容库；`url`/`allUrl` 指向外部合集页/索引页。
- 禁止把合集文件下载后放进仓库、OSS 或 `assets/resources/`；禁止镜像站、网盘转存、破解合集。
- 合集行必须显示 `source`（出处），不得把他人合集包装成本站原创。
- 新条目不得新增 `pack`；`pack` 只服务存量官方资料（历史字段，不再扩张），存量展示见上。

**精选纪律**：

- 每分类最多 1 条 `pick: true`；精选在**分类卡内**置顶，不改变「最近更新」的时间序。
- 精选必须填写 `source` 并显示；不得只写“推荐”不写来源。
- 没有合格来源的条目不精选。

### 1.3 页面结构（阶段 1）

`#/wiki` 单页，沿用现有应用外壳（顶栏/页脚），只重做 view 内容；阶段 2 才替换全站顶栏/搜索/导航。

1. **Hero（深色渐变，阶段 1 默认深色）**：主标题默认 `资源库`，副标题默认 `电创导航 · 官方策展`；三胶囊默认 [社区交流 → `#/explore`] [官方工具 → `#/wiki?cat=tools`] [最近更新 → `#/wiki?view=recent`]。以上均为**默认值，用户可随时改**；不再留空槽阻塞实施（改文案只改常量/数据，不动结构）。
2. **库内搜索（阶段 1）**：Hero 下方或工具栏；本地过滤，不发请求；阶段 2 升级全站搜索。
3. **分类卡片网格**：每张卡 = 一个分类；卡头为分类名 + 条目数（+ 可选一句分类说明）；卡内为条目链接列表（标题 + 类型徽标 + 一句推荐理由 + 日期/标签；合集显示出处；精选置顶）。卡片数 = 非空分类数；空分类不渲染。
4. **最近更新（双列条）**：桌面两列、移动单列；按 `updated` 降序取最多 10 条；显示标题/分类/类型/日期/出处（合集必显）；精选不改变此条目的时间序。
5. **页脚**：阶段 1 复用现有全站 footer；不在库页另造第二套 footer。
6. **空态**：全部分类为空时显示一句状态（默认「资源整理中」，用户可改；不得编造内容）；单分类为空直接隐藏。

布局基线：1440/360/2550 无横向溢出；分类网格桌面 3 列（≥1280 可 3–4 列，2550 最多 4 列），≤700px 单列；最近更新桌面 2 列、≤700px 单列。

### 1.4 排序

- 分类内：`pick:true` 置顶（每分类最多 1 条），其余按 `updated` 降序；同日期按 `title` 本地化升序，再按 `id` 稳定。
- 最近更新：纯 `updated` 降序；同日期按 `title`/`id`，不受 `pick` 影响。
- 阶段 1 不提供“按发布时间”排序（官方条目无 `published_at`）；旧 `sort=updated` 映射见 §5。

### 1.5 空分类与计数

- 条目数 = `items.length`（含全部，不因搜索变化）；搜索时卡片内只显示命中条目，卡头计数显示命中数（或“N/M”），避免“卡片有计数但无行”的歧义。
- `items.length === 0` → 不渲染卡片；不显示“暂无”空卡。
- 搜索后全空 → 显示搜索空态与清除入口（阶段 1 不引入新搜索页）。

### 1.6 库内搜索（阶段 1）

- 输入节流 200ms；`Enter` 立即执行；清除按钮立即清空。
- 匹配字段：`title`、`summary`、`tags`、`source`、`url`；大小写不敏感；多词按空白切分、全 token AND（与旧 `wikiMatch` 口径一致）。
- 只过滤本地 `NAV_DATA`；**不调用 Supabase**。
- URL 同步：`#/wiki?q=<encoded>`；q 为空时不写参；参数长度上限 60 字，超出截断。
- 搜索态保留分类卡结构；不过滤掉分类本身，只过滤条目；空分类隐藏。
- 阶段 2 的全站搜索另立契约，不在本阶段实现。

## 2. 数据：`data/links.js` 最小 schema 扩展提案

### 2.1 结论先行

- **不新增 `why`/`reason` 字段**：复用现有 `summary` 作为“一句推荐理由”。取舍见 §2.2。
- **新增必填 `kind`**（五个枚举）与**可选 `pick`**（精选）；`source`、`tags`、`updated`、`url`、`title`、`id` 全部复用。
- **分类 id 重命名为七个新 id**；旧 `tools/docs/heritage` 的条目迁入新分类，旧 `hardware/software/learning` 空分类退休。
- 阶段 1 仍只读 `window.NAV_DATA`；不新增数据文件、不复制快照、不引入 JSON 构建。

### 2.2 `summary` vs 新增 `why` 的取舍

| 方案 | 优点 | 代价 | 结论 |
|---|---|---|---|
| A. 复用 `summary` 作推荐理由 | 零新字段；现有 4 条均有 summary；卡片/详情已有渲染位；AGENTS §2 字段表不变 | `summary` 同时承担“简介/推荐理由”，长文需在卡片 clamp；语义略混 | **采用 A** |
| B. 新增 `why` | 语义清晰，summary 可留长简介 | 新字段、数据迁移、AGENTS §2 修订、测试与详情页新增渲染位；现有 4 条要补 why | 不采用（阶段 1 最小改动优先） |

规则：新条目 `summary` 控制在 **≤80 字、一句话**；现有 4 条保留原文，卡片最多 2 行 clamp；详情/展开可显示全文。若未来出现“长简介 + 短推荐”双需求，再在阶段 3 评估新增字段。

### 2.3 分类 id 与旧数据映射

| 新分类 id | 旧分类/来源 | 迁移动作 |
|---|---|---|
| `tools` | 旧 `tools`（2 条） | 原样迁入，`kind: "tool"` |
| `lab` | 无 | 空分类；阶段 3 填入 |
| `ai` | 无 | 空分类；阶段 3 填入 |
| `hardware-components` | 旧 `docs`（1 条 DAP 资料） | 迁入；**kind 由条目内容自证**：使用文档/教程/资料说明 → `tutorial`；固件/驱动/工具下载 → `driver`；两者都不是再按主链接性质判 `tool`。判定依据写进迁移提交说明，不另问用户 |
| `learning-courses` | 旧 `heritage`（1 条，4 pack） | 迁入；`kind: "collection"`，`source` 保留现有出处；4 pack **保留**并在 `#/k/<id>` 详情展开子链接，卡内只汇总「合集 · 4 个资料包」，`#/k/<pack-id>` 深链保活；不新增 pack |
| `software-network` | 无（旧空 `software` 不沿用） | 空分类 |
| `collections` | 无 | 空分类；只链接不镜像 |

> 迁移时旧分类 `hardware/software/learning` 的 `empty` 文案不再渲染；可保留字段但分类本身不再输出。旧 `docs/heritage/tools` 不再作为新分类 id；旧 wiki `tab=...` 深链由 §5 映射。

### 2.4 schema 形状（提案）

```js
// data/links.js（示意，非真实条目）
window.NAV_DATA = {
  site: { title: "电创导航", org: "大学生电子创新协会", subtitle: "…", notice: "…" },
  categories: [
    {
      id: "tools",
      name: "官方工具",
      description: "实验室自研、可网页直开的工具。",
      icon: "tool",            // 元信息；前端按 id 映射
      items: [
        {
          id: "example-tool",
          title: "示例工具",
          url: "tools/example.html",
          kind: "tool",        // 新增：tool|tutorial|site|collection|driver
          summary: "一句话推荐理由，≤80 字。",
          updated: "2026-12-03",
          tags: ["示例", "网页工具"],
          source: "电子创新协会",
          pick: false          // 可选；每分类至多一条 true
        }
      ]
    }
  ]
};
```

> 分类 id 以 §2.3 为准：`tools/lab/ai/hardware-components/learning-courses/software-network/collections`。

### 2.5 AGENTS §2 分类归属规则的同步修订文本（**已批：lead 2026-12-03，随实施卡落地；本卡不直接改 AGENTS**）

lead 已批准以下修订随阶段 1 实施卡落地（数据迁移 + 规则文本 + 静态断言同一卡串行）。将 AGENTS §2 的“分类归属不能串”段落替换为：

> - 资源库分类 id 固定为：`tools`（官方工具）、`lab`（设备实验室）、`ai`（AI）、`hardware-components`（硬件元器件）、`learning-courses`（学习课程）、`software-network`（软件网络）、`collections`（合集）。
> - 分类归属：实验室自研/官方工具 → `tools`；设备、仪器、实验室耗材 → `lab`；AI 工具/模型/课程/实践 → `ai`；元器件、开发板、模块、厂家手册、调试器资料 → `hardware-components`；课程、课业传承、竞赛资料、学习路线（策展）→ `learning-courses`；软件、开发工具、网络/运维、网站 → `software-network`；外部资源库/导航/合集索引 → `collections`。
> - `hardware/software/learning/docs/heritage` 为历史 id，不再新增条目；旧 `docs/heritage/tools` 按 `hardware-components/learning-courses/tools` 迁移。
> - 成员作品不进资源库；资源库条目只由官方策展维护，成员不再上传。
> - 合集只链接不镜像；精选单条用 `pick:true` 且必须写 `source` 注明出处。
> - 新条目必须写 `kind`（`tool/tutorial/site/collection/driver`）与 `summary`（一句推荐理由）；条目 id 稳定、不复用。

### 2.6 数据治理

- 数据只由官方策展维护；成员没有 wiki 写入口（含发布表单与 API 均不暴露资源库写路径）。
- 不编造标题、链接、日期、来源、大小；无真实出处不加。
- 外链必须 `https://`；`tools/*.html` 保持站点根相对路径，由 `resolveOfficialUrl` 归一化；不写绝对路径、不依赖 hash 层级。
- 新增/修改条目必须真实页面核对：分类归属、卡片/最近更新、外链 200、合集出处、精选上浮；并按 [maintenance.md](maintenance.md) §D 在当前共用版本号上加一，同步登记点位（不在此硬编码版本数字）。
- `assets/resources/` 永久只读/不提交；契约与实施都不读取。

## 3. 页面结构细化（阶段 1）

### 3.1 线框

```
[现有顶栏：首页 / 作品 / 资源 / 发布内容 / 头像]
[hero: 深色渐变 | 资源库 | 电创导航 · 官方策展 | 社区交流 / 官方工具 / 最近更新]
[搜索：库内过滤（阶段1）]
[分类卡片网格：分类A 卡 | 分类B 卡 | 分类C 卡 ...]
[最近更新：双列 10 条]
[现有页脚]
```

### 3.2 分类卡

- 卡头：分类名 + 条目数（`N` 条）；可选分类说明一行（来自 `description`，不写解释性小字）。
- 卡体：条目行列表；每行是**一个外链/内链标题**，不是嵌套卡片。
- 行内：类型徽标、标题、一句推荐理由、`updated`/标签；合集/精选显示出处；精选置顶并带「精选」标记。
- 点击整行或标题打开 `url`（`target="_blank" rel="noopener noreferrer"`）；`tools/*.html` 由 `resolveOfficialUrl` 转到 `../tools/*.html`。
- 键盘：Tab 顺序按分类顺序 → 卡内条目顺序；焦点环可见；不劫持方向键（阶段 2 的悬浮导航才做方向键菜单）。

### 3.3 最近更新

- 最多 10 条，双列（列优先或行优先由实现定，必须文档写明；默认按阅读顺序**先左列 1–5、再右列 6–10**）。
- 行内：标题、分类名、类型徽标、`updated`、出处（合集必显）。
- 同一日期稳定排序；`updated` 缺失的条目不进入最近更新（新条目必须写 updated；存量迁移补齐或留空但排序末位）。
- 点击打开外链；不展开站内详情（官方条目详情 `#/k/<id>` 仍保活，可从卡内/最近更新提供“详情”次级入口；阶段 1 可只在卡内提供）。

### 3.4 搜索

- 搜索框带清除按钮与 `aria-label="搜索资源库"`；`/` 快捷键聚焦（沿用现有全局快捷键，阶段 2 改全站）。
- 搜索时卡头计数 = 命中条目数；无命中显示空态（清除入口）。
- 搜索不请求网络；不改变 URL 的 `cat`（若存在）。

### 3.5 响应式与可访问性

- 1440：分类 3 列、最近更新 2 列；2550：分类最多 4 列、内容仍受单一版心约束；360：单列、无横向溢出。
- Hero 标题 `clamp()`；不依赖固定 px 导致 360 溢出。
- 深色对比度 ≥ 4.5:1（正文），焦点环在深色上可见；`prefers-reduced-motion` 下关闭入场/渐变位移动画，功能不变。
- 图片/图标：分类图标用本地 inline SVG；**不抓取外站 favicon/截图**；不新增外部图片请求。

## 4. 主题：现状核查与阶段 1 提案

### 4.1 现状

- `community/assets/css/base.css:19-69` 是唯一 `:root` token 集（暖纸色/墨色/红/琥珀/钢蓝等）；`base.css:73` 固定 `html { color-scheme: light; }`。
- `community/index.html:8-9` meta `color-scheme=light`、`theme-color=#faf7f1`。
- 全仓无 `prefers-color-scheme`、无 `data-theme`、无主题开关、无 localStorage 主题键；当前只有浅色。
- 因此“深色默认 + 开关”是**新增机制**，不是现有能力。

### 4.2 阶段 1 方案（库页先行，默认深色）

- 新增主题模块 `theme.js`（叶子模块，只导出函数、顶层零副作用）：
  - `getThemePreference()`：读 `localStorage["dc-theme"]`，值为 `dark|light`；无值 = 未选择。
  - `resolveTheme()`：**用户显式选择优先；无选择 → `dark`（阶段 1 深色默认）**。阶段 1 **不读 `prefers-color-scheme`**；系统偏好留到阶段 2 全站化时引入。
  - `applyTheme(theme)`：在 `document.documentElement` 写 `data-theme`，同步 `style.colorScheme`；返回实际值。
  - `initTheme()`：boot 时调用一次；阶段 1 不注册 `matchMedia` 监听。
  - `toggleTheme()`：写 localStorage 并应用；按钮 `aria-pressed`/`aria-label` 同步。
- 阶段 1 作用域：**只对 `#view-wiki` 的库页生效**。实现用 `body.is-wiki-dark` 或在 wiki 根节点加 token 覆盖；离开 wiki 路由移除，其他页面维持现有浅色，直到阶段 2 全站迁移。禁止阶段 1 把全站直接切成深色。
- 无闪白：应用外壳 `#app` 在 boot 前 `hidden`；wiki 渲染前先定主题类，再插入 DOM；禁止内联 script（CSP）。
- 深色 token 提案（语义 token 优先；旧 token 作为别名保留）：

| 语义 token | 浅色现值/近似 | 深色提案 |
|---|---|---|
| `--bg` | `#f2ebdf` | `#0e1116` |
| `--bg-2` | `#fbf6ec` | `#12161d` |
| `--card` | `#ffffff` | `#161b23` |
| `--ink` | `#1b1813` | `#e8edf4` |
| `--ink-2` | `#37312a` | `#c3ccd8` |
| `--muted` | `#6b6154` | `#8f9aaa` |
| `--rule` | `rgba(27,24,19,.08)` | `rgba(255,255,255,.08)` |
| `--rule-2` | `rgba(27,24,19,.16)` | `rgba(255,255,255,.16)` |
| `--card-edge` | `rgba(27,24,19,.10)` | `rgba(255,255,255,.10)` |
| `--accent` | `#b02a22`（红） | `#e05a4f` |
| `--accent-wash` | `#f6e7e2` | `rgba(224,90,79,.14)` |
| `--hero-bg` | 无（新增） | 深蓝黑/暗红渐变，具体值实施卡定 |
| `--hero-fg` | 无（新增） | `#f3f6fb` |
| `--shadow` | 现有 `--card-shadow` | 深色降低不透明度 |

- 深色下必须检查：顶栏/页脚/输入框/焦点环/空态/错误态/toast/外链 hover；不能只换背景导致文字不可读。
- 开关位置：阶段 1 放库页 hero 右上或工具栏右侧（不新造顶栏）；按钮文案用图标 + `aria-label`，不写解释性小字。
- `meta color-scheme`：阶段 1 不改成全局 dark，避免其他页面被浏览器表单控件染黑；由 JS 在 wiki 路由设置 `document.documentElement.style.colorScheme`，离开恢复 light。阶段 2 全站再改 meta。
- 阶段 2：把主题 token 提升到 `base.css` 的 `html[data-theme]`，全站顶栏加开关，移除 `body.is-wiki-dark` 特例；**此时再引入 `prefers-color-scheme` 系统优先**（顺序：用户选择 > 系统偏好 > 深色兜底）；`meta color-scheme`/`theme-color` 同步；全站深色验收。

### 4.3 主题验收

- 默认（无 localStorage）：**深色**；页面首帧即深色，无浅色闪白。
- 用户切浅色后刷新仍浅色；再切深色仍深色；`dc-theme` 持久化正确。
- 阶段 1 **不因 OS 浅色/深色改变默认**（系统优先是阶段 2 行为，阶段 1 不测/不实现）。
- 切换按钮键盘可达、焦点不丢；`aria-pressed` 正确；无布局跳动；reduced-motion 下无过渡动画也可用。
- 深色/浅色均跑 1440/360/2550、reduced-motion、CSP/console/溢出检查。

## 5. 深链重定向表

### 5.1 新规范参数

| 参数 | 值 | 含义 |
|---|---|---|
| `cat` | 七分类 id | 聚焦该分类卡（滚动到卡并高亮；不隐藏其他卡） |
| `q` | ≤60 字 | 库内搜索词 |
| `view` | `recent` | 滚动到「最近更新」区 |
| 其他 | — | 一律剥离；非法值剥离 |

规范 URL 例：`#/wiki`、`#/wiki?cat=hardware-components`、`#/wiki?q=%E7%94%B5%E6%BA%90`、`#/wiki?view=recent`。`cat/q/view` 可组合；参数顺序按 `cat,q,view` 规范化。

### 5.2 旧 wiki 参数 → 新规范

| 旧 URL/参数 | 新规范 | 行为 |
|---|---|---|
| `#/wiki`、`?tab=all` | `#/wiki` | 去 `tab` |
| `?tab=docs` | `#/wiki?cat=hardware-components` | 旧 docs 整类迁入 |
| `?tab=sites` | `#/wiki?cat=tools` | 旧 sites 混官方工具+成员站点；成员部分停用，只保留官方工具 |
| `?tab=heritage` | `#/wiki?cat=learning-courses` | 旧 heritage 整类迁入 |
| `?tab=routes` | `#/wiki` | 成员路线停用，无等价分类 |
| `?tab=hardware` / `software` / `learning` | `#/wiki` | 旧空分类退休 |
| `?q=<词>` | `#/wiki?q=<词>` | 保留；超 60 字截断 |
| `?src=official` / `member` | `#/wiki`（保留 q/cat） | 成员源停用，来源筛选移除 |
| `?sort=updated` | `#/wiki?view=recent` | 滚动最近更新；不保留 sort |
| 非法 `tab/src/sort/cat` | 规范化到最近的合法 URL | `history.replaceState`，不新增历史条目 |
| `#/wiki?tab=sites`（首页入口） | `#/wiki?cat=tools` | `index.html` 入口同步改；旧 URL 仍可进 |
| `#/wiki#recent`（若有） | `#/wiki?view=recent` | 统一参数形态 |

### 5.3 成员功能深链

| 旧 URL | 新目标 | 说明 |
|---|---|---|
| `#/me/new/route`、`#/me/new/site` | `#/me` | 发布类型已停用；路由守卫重定向；不渲染表单 |
| `#/me/edit/<id>`（存量 route/site） | `#/p/<id>` | 只读详情；编辑入口不显示 |
| `#/me/edit/<id>`（其他类型） | 原样保留 | 作品编辑不受影响 |
| `#/u/<id>?tab=share` | `#/u/<id>` | 资源分享 tab 移除，回作品默认 |
| `#/u/<id>?tab=routes` / `sites` | `#/u/<id>` | 旧资源分组深链收敛 |
| `#/u/<id>?tab=works` / 其他作品类型/草稿 | 原样（按现有规范） | 作品 tab 不受影响 |
| `#/me?tab=share` / `routes` / `sites` | `#/u/<self>` | 旧分享深链收敛；经 `#/me` 归一后由 `renderMe` replaceState |
| `#/me`（无 tab）/ `#/me?tab=works` / `all` / 未知 tab | `#/u/<self>` | 作品默认；不写多余 query |
| `#/me?tab=drafts` | `#/u/<self>?status=draft` | 草稿状态翻译；公共主页已有 owner `status=draft` |
| `#/me?tab=boards` / `drivers` / `models` / `tools` / `others` | `#/u/<self>?tab=<类型>` | 公共主页已支持类型 tab（`MAIN_TAB_KEYS`），原样保留；不新增筛选功能 |

> **T49 关闭（S117）**：`renderMe` 的 `history.replaceState` 保留/翻译上述 query，不再无条件落到 `#/u/<self>`；三条映射已由 stub 覆盖（drafts/works/类型）。

> **已确认**：存量 route/site 在 profile **不做历史资源入口**；只保 `#/p/<id>` 直达，profile 内容区只留「作品」，不新增“历史资源/归档”tab 或列表。

### 5.4 必须保活

- `#/wiki` 所有入口：顶栏「资源」、首页「学习课程/官方工具」卡、explore 空态「浏览资源库」、外链旧 URL。
- `#/k/<id>`、`#/k/<pack-id>`：**官方-only 详情页重写**（`renderWikiDoc` 重写，数据仍只读 `NAV_DATA`）保留；`#/k/<pack-id>` 定位资料包子链接；`resolveOfficialUrl` 外链必须真实打开 `/tools/*.html` 并 200。
- `#/p/<id>`：存量 route/site 只读详情保活（不要求列表可见，**确认不做 profile 历史资源入口**，只保 `#/p` 直达）；作品详情照旧。
- `#/u/<id>`、`#/me`、`#/me/edit/<其他类型>`、`#/explore`、`#/tool/<id>`/tool-run 不受影响。
- 重定向必须幂等、无循环；不产生 404；不依赖服务端重写（GitHub Pages hash 路由）。

## 6. 文件级砍除/修改清单

> 行号为当前 v111 近似定位，实施卡以实际代码为准；`删`=移除功能，`改`=保留骨架但重写，`留`=不动或仅文案。

| 文件 | 位置/符号 | 动作 | 说明 |
|---|---|---|---|
| `community/assets/js/v111/base.js` | `WIKI_TABS` L293-299、`WIKI_EMPTY_TABS` L301-302 | 删/改 | 旧五 tab/三空分类模型退出；分类元数据移到 wiki/data 新模型 |
| 同上 | `PUBLISH_GROUPS` L58-61 的 `wiki` 组 | 删 | 发布弹窗不再出现「资源分享」组 |
| 同上 | `PUBLISH_TYPE_META.route/site` L65-66 | 删（仅发布选择器用） | 保留 `TYPE_LABEL.route/site` 供存量详情/管理台只读 |
| 同上 | `CONTENT_TYPES`/`EXPLORE_TYPES`/`TYPE_LABEL` | 留 | DB 类型与存量只读需要 |
| `core.js` | `parseRoute` wiki 分支 L414-438 | 改 | 新 `cat/q/view` 规范 + 旧参数重定向；移除 src/sort/tab 校验 |
| 同上 | `openPublishDialog` L653-690 | 改 | 只渲染成员作品组；不出现资源分享 |
| 同上 | `onRoute` wikiSession 记录 L512-519 | 删/改 | 成员列表返回恢复不再需要；`#/k` 返回链改简单 fallback |
| `app.js` | route table `/wiki`、`/k` | 留/改 | 路由保留，renderWiki 内部重写；`/k` 保留 |
| 同上 | `onRouteLeave` 的 `disposeWikiLoadMore()` L164 | 删/改 | 官方-only 无成员分页控制器；若保留本地分页则保留 |
| 同上 | boot | 改 | 调 `initTheme()`；路由守卫处理 legacy `/me/new|edit` 重定向 |
| `wiki.js` | 全文 | 改/删 | 重写官方-only 页面；删 `loadWikiMembers`/`loadMoreWiki`/`wikiRouteRows`/`wikiMemberSites`/`loadWikiCounts`/成员 counts/`src`/`type` chips/混合分组/成员搜索 RPC/`wikiLoadMore`；**`renderWikiDoc` 重写为官方-only 详情**（`#/k`、pack 深链、`resolveOfficialUrl` 保留）；保留 `wikiOfficialItems`/官方匹配/排序 |
| `theme.js` | 新增 | 新增 | 主题解析/应用/切换；阶段 1 深色默认、用户选择持久化；叶子模块、无顶层副作用 |
| `row.js` | 全文 | 改/删 | 只保留官方条目行（或官方+通用壳），删除成员分支/成员操作/`is-member` 动作；保留 `resourceRow`/`rowMetaLine`/`rowTags`/`rowKindLabel`/`resourceNote` 的官方路径；新增 `kind` 徽标映射 |
| `profile.js` | L144-160 route/site 请求、L196-207 share 列表、L338 content tab share、L461+ res-share、L509-538/592-670 share 渲染、L918-960 shareRow、owner share 动作、`?tab=share|routes|sites` 分支 L231-239 | 删/改 | 内容区只保留作品；旧 share/routes/sites 参数重定向到默认；删 `resourceRow` import（若不再用）；**确认不做历史资源入口** |
| `publish.js` | `contentForm` route L784-825、site L826-897；校验/预览 L898-924 | 删/改 | 只删 route/site 作者入口与 route 专属结构；`renderMeNew/renderMeEdit` 对 route/site 重定向 `#/me` 或 `#/p/<id>`；**markdown 编辑器/toolbar/preview/budget 保留给 model/other 等存活类型**；保留作品表单/图片/附件 |
| 同上 | `attachmentSection` L183、`imageSection` L13 | 留 | 其他作品类型继续用；route/site 附件链路随表单删除 |
| `detail.js` | `detailBackHref` L14-19、`detailBackLabel` | 改 | route/site 存量只读：返回作者主页 `#/u/<author>`（无作者回 `#/explore`）；不再回 wiki 列表；label 改「返回主页」 |
| 同上 | route/site 详情渲染 L109-195、`is-08` L263 | 留 | 存量只读继续渲染；不显示编辑入口 |
| `stores.js` | `wikiCache` L78、`wikiCounts` L81、`wikiSession` L84、`invalidateWiki` L111-124 | 删/改 | 成员缓存/计数/会话移除；官方数据无需请求缓存；若保留滚动恢复仅留官方页面局部状态 |
| 同上 | `profileSession` L100-110 | 删（若 share 移除后无引用） | 公开主页来源记忆不再需要；作品返回链仍由现有机制处理 |
| 同上 | `navData/navCat/navItemsOf/navFind/resolveOfficialUrl` | 留 | 官方数据读取/URL 归一化核心 |
| `explore.js` | 空态「浏览资源库」L592/608 | 留/改 | 链接保留；文案可随 IA 微调（不新造宣传语） |
| `admin.js` | 内容类型下拉/标签 route/site L37-38、L60-62、L838、L946 | 留 | 存量只读/管理台仍需识别 route/site；不删类型 |
| `community/index.html` | 顶栏「资源」L72 | 留 | `#/wiki` 入口保活 |
| 同上 | 首页两张卡 L187-201 | 改 | 文案/目标改新分类（如 `#/wiki?cat=tools`、`#/wiki?cat=learning-courses`），不再暗示成员路线/成员站点 |
| 同上 | `meta color-scheme/theme-color` L8-9 | 改 | 阶段 1 由 JS 在 wiki 设置；meta 全站仍 light，阶段 2 再改 |
| `wiki.css` | 全文 | 改 | 新 hero/卡片网格/最近更新/深色 token；保留 `#/k` 详情所需 `.dc-meta-line`/`.res-*` 等共享样式；删除旧 tab/src/成员列表样式 |
| `base.css` | `:root` token L19-69、html color-scheme L73 | 留（阶段 1） | 阶段 1 不把全站改深色；阶段 2 提升主题 token 时再改 |
| `data/links.js` | 分类数组与 4 条目 | 改 | 七分类新 id、4 条迁移、补 `kind`/`source`/`pick`；阶段 3 继续填内容；不改 `tools/` 文件 |
| `community/tests/static_checks.py` | 见 §7 | 改 | 成组改写/删除/新增 |
| `community/tests/browser_stub_probe.mjs` | 见 §7 | 改 | 成组改写/删除/新增 |
| `docs/contracts/maintenance.md` | §D 版本/债务、测试计数 | 改（实施收尾） | `?v=112`、模块清单、测试规模、债务台账 |
| `AGENTS.md` | §2 分类归属 | **不改本卡；已批随实施卡** | 已批（lead 2026-12-03），数据迁移 + 规则文本 + 静态断言同一实施卡串行，见 §2.5 |

## 7. 测试改写计划

### 7.1 静态检查（当前 510；显式命中约 56 条）

分组处置：

| 组 | 代表断言 | 动作 | 目标 |
|---|---|---|---|
| 官方资源库骨架 | N1/N3/N4、P5、S2、W5、X6、Y2、FRAME2、V1、S113-6/7、R2/R4、P10o | 保留并改选择器/文案 | 官方页面/行/空态/版本 |
| tab/src/搜索/排序 | W1/W3/W4/W6/W7、X11/X14/X15、S110-2/3/4/5、S94-3/4 | 重写为新分类卡/本地搜索/`cat/q/view` | 新 IA 交互 |
| 成员加载更多/计数 | S95-3、S105-3、S107-3、K23、K8 | 删除成员分页/缓存失效；保留作品侧 | 0 条成员 wiki |
| profile 资源分享 | S107-2、S111-1/2/6、S91-3/8、L3/L4、X25 | 删除 share tab/双请求/共享行成员分支；保留作品 tab | 单「作品」内容区 |
| route/site 发布 | S81-1、X18–X23、S114-editor | 删除 route 专属表单/结构/深链断言；**保留 S114 编辑器通用断言并改挂存活类型**；保留存量详情断言 | 功能全砍但编辑器覆盖不丢 |
| 新增 | 七分类 id/映射、kind 徽标、pick/source、空分类隐藏、最近更新排序、合集只链接、主题默认深色/开关、深链重定向、成员 UI 不存在、存量只读 | 新增 | 阶段 1 验收 |

目标：**510 → 约 490–500**（删 20–30、增 10–20；S114 编辑器静态项保留/改挂）；最终在实施卡逐条锁定，不以删断言换绿。

### 7.2 stub 探针（当前 443；受影响 rec 约 80，S114 仅删 route 专属 1 组）

| 组 | 当前 | 动作 | 目标 |
|---|---:|---|---|
| `wiki_` 前缀 | 53 处（52 唯一名） | 保留官方 IA/详情/空分类约 15；重写约 18；删除成员 counts/src/混合分组约 20 | 官方-only |
| route/site 详情 | 3（route_detail_*） | 保留存量只读，改返回链为作者主页/编辑入口不存在 | 3 |
| profile 内容 tab/资源分享 | 约 15（user_res_panel/owner_res_panel_status/s107_profile_*/s111_*） | 删除 share tab/双请求/分享分页；保留作品 tab/作品分页 | 作品 |
| S114 编辑器 | 17 组 rec（toolbar/boundary/layout 等，实际断言更多） | **不整组删**：16 组改挂 model/other 存活类型；仅 route 专属 `s114_route_editor_contract` 改写为 `s114_model_editor_contract`（route 结构/深链断言删除） | 16 组保留 |
| 发布弹窗 | 3（publish_dialog_two_groups/seven_types/pick_type） | 改：资源组不存在、成员类型 5 类；保留作品选择 | 负向断言 |
| 成员 wiki 加载更多 | S95/S105/S107 wiki/分享 | 删除成员 wiki 控制器；作品加载更多保留 | 0 条成员 wiki |
| 新增 | 七分类、kind、最近更新、空分类、主题、深链重定向、存量 `#/p` 只读、无成员入口 | 新增约 15 | 阶段 1 |

目标：**443 → 约 410–425**（S114 保留 16 组后较上一版上调）；保留的 `#/k`/`#/p`/作品/管理台断言全部绿。

### 7.3 S114 编辑器处置（改挂，不整组删）

- 测试起点从 `#/me/new/route` 改为 **`#/me/new/model`**（或 `other`）；model 仍有 `cf-body` Markdown 编辑器、14 个 toolbar、图片/附件入口，覆盖等价。
- `s114_route_editor_contract` 改为 `s114_model_editor_contract`：断言 body rows=6、maxLength=8000、toolbar 14、**不存在 `#cf-structure`**；route 的 rows=8/difficulty/stages/weeks/prereq/resource_urls 结构断言删除。
- 保留并改挂：toolbar 10 项、link、color palette、image ready selection、boundary 10 项、submit invalid line、8000 字/32768 B 预算、color siblings、legacy preview、preview updates、layout 360/1440/2550、reduced-motion、draft round trip、preview==published detail。
- route 专属删除：route 表单契约/结构折叠/route 深链（`/me/new/route`、`/me/edit/<route>` 仅保留为**重定向负向断言**）。
- 通用 Markdown 渲染/详情测试（`md_*`、detail 富文本）保留，覆盖作品帖正文；图片上传/附件通用测试（`stub_upload_*`/`stub_attach_*`）保留。

### 7.4 新增关键断言（最低集）

1. 七分类：七 id/名称/顺序；空分类不渲染；非空卡条目数正确。
2. 条目：`kind` 徽标五类；`summary` 一句；`tags` 搜索；`updated` 排序；`source` 显示。
3. 合集：只外链、行内显示出处、无本地 pack 镜像（新条目）。
4. 精选：每分类至多 1 条、置顶、显示「精选 · 出处」；最近更新不受 pick 影响。
5. 搜索：本地过滤/多词 AND/清除/URL q 同步/不请求网络。
6. 主题：默认深色；切浅色持久化 `dc-theme`；阶段 1 **不读系统偏好**；按钮 aria、深色对比与焦点、reduced-motion。
7. 深链：§5 全表逐条；`#/k`/`#/p` 保活；无重定向循环/404。
8. 功能砍：发布弹窗无资源组、`/me/new/route|site` 重定向、profile 无 share tab、wiki 无成员行/计数/src、无成员上传 API 调用。
9. 存量只读：`#/p/<route|site>` 渲染、无编辑入口、返回作者主页；管理台仍可识别类型。
10. 版本：`?v=112` 全点位一致、模块 manifest、无旧 v111 残留；官方工具外链 200。

### 7.5 验收门槛

- L0（每轮）：`node --check` 相关模块、静态检查目标、stub 目标、本地 1440/360 冒烟。
- **L2 触发**：本阶段改共享模块（base/core/stores/profile/publish/detail/app/主题）→ 完整回归：静态 + 全量 stub + frame 三档 + 主题双态 + reduced-motion + CSP/console + 外链 200 + 深链表。
- 宽屏 2550 必测分类网格/hero 不溢出。
- 不以“页面看起来对”替代断言；最终结果以两项测试套件与浏览器记录为准。

## 8. 版本与模块 delta

### 8.1 `?v=112`

- 所有登记点位同步：`community/index.html` 22 处、`community/tool-run.html` 3 处、`base.js toolRunUrl` 的 `&v=112` 深链 1 处；共 26 处。
- `community/assets/js/v111/` → `v112/`（`git mv`），`assets/app.js` import 全部改；`wiki.css`/`base.css` 链接同值。
- `data/links.js?v=112`（即使数据内容阶段 3 再扩，版本随本轮升级）。
- `APP_JS_MANIFEST`：15 → **16**（新增 `theme.js`）；静态 S96-3 同步。
- CSS 分段仍 17 段；阶段 1 不新增 CSS 段（深色 token 先在 `wiki.css`，阶段 2 提升到 `base.css`）。

### 8.2 模块 delta

| 模块 | 动作 |
|---|---|
| `wiki.js` | 重写官方-only 页面 + `renderWikiDoc` 官方-only 详情（`#/k`、pack 深链保留） |
| `row.js` | 官方条目行；删成员分支 |
| `profile.js` | 删资源分享 tab/请求/行/owner 动作 |
| `publish.js` | 删 route/site 表单；保留 Markdown 编辑器/预览/预算给 model/other 等存活类型 |
| `base.js` | 删旧 wiki tabs/发布资源组；保留类型标签 |
| `core.js` | 新 wiki 参数/重定向；发布弹窗；主题初始化调用 |
| `stores.js` | 删成员 wiki 缓存/计数/会话 |
| `detail.js` | route/site 存量返回链；其余不变 |
| `app.js` | 路由/生命周期/主题 boot |
| `theme.js` | **新增**：主题解析/应用/切换（阶段 1 深色默认、无系统监听；阶段 2 再加 `matchMedia`）；叶子，无顶层副作用 |
| `admin.js` | 不改（存量只读管理） |
| `explore.js` | 仅必要文案/链接 |

### 8.3 阶段 1 验收标准

- 数据：七分类 schema + 现有 4 条迁入（3 个非空卡）；存量 heritage 4 pack 保留并在 #/k 详情展示；新条目无 pack；官方工具外链 200。
- UI：**默认深色**库页；hero/搜索/分类卡/最近更新双列/页脚；空分类隐藏；360/1440/2550 无溢出；开关切浅色并持久化（阶段 1 不读系统）。
- 功能：成员资源发布/编辑/分享 tab/成员 wiki 数据全部不可达；旧入口按 §5 重定向；存量 `#/p` 只读且**无历史资源入口**；`#/k`（官方-only 详情）/`#/p` 深链保活；`#/k/<pack-id>` 保留。
- 测试：静态目标 + stub 目标全绿；无 console/CSP/异常；完整 L2 记录。
- 零 DB 迁移、零 Supabase 写入、零数据删除；回滚 = revert 本轮提交（旧契约/旧数据仍在 git 历史）。

## 9. 阶段 2 / 3 路线摘要（不展开规格）

### 阶段 2：全站壳与搜索

- 全站顶栏：搜索在左、悬浮下拉导航在右（资源库⌄ / 社区⌄ / 竞赛资料⌄ / 联系我们）。
- Ctrl+K 分组面板：组内相关度、组间固定序 + 计数；键盘 ↑/↓/Home/End/Enter/Esc；组：资料本地索引、作品走现有搜索 RPC、成员；查看全部落 `#/search?q=` 深链页。
- 悬浮导航：hover + 键盘焦点/Esc 等价；不与主内容抢焦点；移动端降级。
- 主题统一：token 提升到全站，`html[data-theme]`，顶栏开关，系统跟随；移除 wiki 特例。
- 竞赛资料子分类：等 T20 决策或先挂现有竞赛传承；联系我们需用户真实信息，契约留「待用户提供」占位。

### 阶段 3：内容

- 按七分类分批策展：每条真实标题/URL/一句推荐/类型/updated/出处；合集只链接；精选注明出处。
- 首批先补 `lab`/`ai`/`software-network`/`collections`，避免长期空分类；每批更新 `?v`、跑静态/浏览器验收。
- 内容运营规范沿用 §2；不编造、不镜像、不盗版。

## 10. 风险、开放项与回滚

### 10.1 开放项（需用户/lead 确认）

- **无阻塞项**。以下仅内容阶段待定，不影响阶段 1 结构：
  1. 阶段 3 首批 `lab`/`ai`/`software-network`/`collections` 条目的具体归属、图标最终形态；内容卡按 §2 规则填。
  2. Hero 文案/三胶囊默认值用户可随时改（只改常量，不改契约/结构）。

### 10.2 风险

- **数据/AGENTS 联动**：分类 id 改名会触发 AGENTS §2、static 数据断言、`data/links.js` 迁移；已批随实施卡串行（数据迁移 + 规则文本 + 静态断言同一卡），不可只改前端。
- **旧深链**：`?tab=...`、`?src=...`、`#/me/new/route|site` 外部链接可能已存在；必须按 §5 幂等重定向，禁止 404/循环。
- **存量数据可发现性**：profile 不再列 route/site，且**确认不做历史资源入口**；存量只 `#/p` 直达，发现性下降是用户决策的预期副作用，不在阶段 3 复议。
- **主题对比度**：深色下红/琥珀/钢蓝 wash 与焦点环易低对比；必须实测，不靠肉眼。
- **测试规模**：本阶段删的是成员 wiki/profile share 约 30–40 条 rec；**S114 编辑器整体保留并改挂存活类型**，只删 route 专属断言；新增断言必须覆盖新 IA/主题/深链，不得用“删除+绿色”交差。
- **搜索阶段 1 与阶段 2 冲突**：阶段 1 本地搜索的 URL/交互不要占用 `#/search`；阶段 2 另立契约。
- **“合集只链接”执行**：数据评审必须拒绝新条目 pack 镜像；存量 heritage pack 按 §1.2 在 #/k 详情展示，不扩大。

### 10.3 回滚

- 零 DB 迁移；回滚 = revert 阶段 1 提交（代码/数据/测试/文档同轮回滚），旧 `data/links.js` 与旧 wiki 代码在 git 历史。
- 分类 id 迁移与 4 条条目迁移必须在同一提交，避免中间态前后端不一致。
- 主题开关可通过移除 `theme.js`/dark token 回退到浅色，不影响数据。

## 11. 变更规则

1. 本契约经 lead + 用户确认后，才开实施卡；实施卡必须引用本契约版本。
2. 任何偏离 §1/§2/§5 的 IA、分类 id、深链行为，先改本契约，再改代码。
3. `data/links.js` 与 AGENTS §2 的修改：AGENTS §2 修订已批，随实施卡落地；数据迁移/规则文本/静态断言同一卡串行，不得只改前端。
4. 测试计数在实施卡逐条锁定；新增/删除断言必须能对应本契约条款。
5. 阶段 1 不写阶段 2/3 的实现；阶段 2/3 另立契约，避免范围膨胀。
6. 收尾更新 `docs/contracts/maintenance.md` 的版本/测试/债务台账；commit 由唯一集成子代理执行，本卡不提交。
