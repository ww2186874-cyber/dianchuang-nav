# 电创导航 · 资源库口径统一与共享行组件契约（S109 定稿，S110 实现依据）

> **状态：已被 [wiki-rebuild.md](wiki-rebuild.md) 取代（S117，2026-12-03）**。本文保留作历史/旧口径参考；`#/wiki`、`#/k` 与资源库条目模型的现行契约以 wiki-rebuild.md 为准（成员资源分享/上传已停用）。
>
> 版本：**v1.1（2026-12-02，S109 定稿、S110 实现 + 裁决 G-A…G-G）**　适用代码：`community/`（`assets/js/v108/`，`?v=108`）
> 本文件是 S110 的**唯一实现依据**：后端口径（已由迁移 0030 落地）、资源库 IA、共享资源行组件（含 DAG 草案）、
> 导航基建、密度清单、命名口径、死代码处置、砍项与验收命令。
> 规格权威仍是 [member-community-spec.md](member-community-spec.md)；模块结构纪律见 [app-modules.md](app-modules.md)；
> 维护纪律见 [maintenance.md](maintenance.md)。本文件只规定「资源库这一组页面怎么统一」，不重写社区规格。

---

## 0. 背景与问题清单（证据均指当前 `assets/js/v107/`）

| # | 问题 | 证据（文件:行） | 影响 |
| --- | --- | --- | --- |
| P1 | 资源库 tab 计数取**已加载数组**，随「加载更多」跳变；dev 总览显示 39，真实 44 | `wiki.js:365-379` `updateCounts()` 用 `wikiRouteRows().length + wikiOfficialItems(...).length + wikiMemberSites().length` | 计数不可信；用户看到数字会变 |
| P2 | 搜索只由服务端匹配 `title/summary/details.body`，但客户端又对**已加载行**做 token 过滤，两套语义 | `wiki.js:89-111`（服务端 `p_q`）、`wiki.js:72-85`（`haystackOf/wikiMatch` 客户端） | 结果集合取决于已加载多少条；翻页后结果变化 |
| P3 | 服务端 `p_q` 是**整串子串**匹配，客户端是**多词 AND**；占位文案却暗示可搜作者 | 0027 `posts_search_match()`（`title/summary/body`）；`wiki.js:81-85`；搜索框 placeholder（见 `wiki.js` 搜索区） | 同一关键词前后端口径不一致；搜作者搜不到 |
| P4 | 搜索输入**无 debounce / 无 seq 防乱序**，每次按键即发两个 RPC | `wiki.js:615`（`input` 直接 `wikiGo`） | 请求风暴；慢请求覆盖新结果（乱序） |
| P5 | 搜索态**强制隐藏筛选**（类型 chips 与来源 chips） | `wiki.js:580-581` `siteFilters.hidden = !!q || tab !== "sites"` | 搜索中无法继续按来源/类型收窄 |
| P6 | `src`（官方/成员）只在 `sites` tab 生效，其余 tab 即使带参也无效 | `wiki.js:470-472`、`515-517`（只在 `tab === "sites"` 时过滤） | 深链 `?src=official` 在总览/路线/手册/传承页静默失效 |
| P7 | 无排序能力；成员列表固定 `published_at desc`（0027:120-124） | `0027_list_pagination.sql:120-124` | 无法按「最近更新」浏览（资源库的核心诉求之一） |
| P8 | 官方资料共 4 条（`links.js` 6 分类，hardware/software/learning 3 个空分类），空分类的 `description`/`empty` 字段**从未渲染** | `data/links.js`（`categories[].description/empty`）；`wiki.js` 无读取 | 空分类无文案、分类含义丢失 |
| P9 | 死代码：`resourceNote`（资料包/格式/大小行首元信息）与 `wikiTabLabel` 无人调用 | `wiki.js:20-28`、`wiki.js:269-273`（全仓无调用点） | 行首元信息能力写好了但没接线 |
| P10 | 成员资源两套排版：资源库 `res-row`（索引/主体/侧列 200px）与成员主页 `p-route`/`p-work` | `wiki.js:149-250`；`profile.js:824-860` | 同一内容两种观感，CSS 与交互各自维护 |
| P11 | 两套详情：`#/k/<id>`（官方资料）与 `#/p/<id>`（成员内容），返回链接写死 | `wiki.js:630-644`（`renderWikiDoc`）、`detail.js`（`renderPost`） | 从搜索/筛选进入详情后「返回」丢失上下文 |

**目标**：一次把「计数 / 搜索 / 排序 / 筛选 / 行组件 / 返回恢复 / 命名」定成单一口径，S110 按本契约实现；不做数据模型变更（0030 只改查询口径）。

---

## 1. 后端口径（S109 已落地，迁移 0030）

### 1.1 搜索：`posts_search_match(title, summary, details, author_nickname, q)`（5 参，0030 起）

- **空/全空白 q 不过滤**；否则把 q 按空白切分为 token，**每个 token 都要命中（AND）**，每个 token 在下列字段**任一**命中即可（OR）：
  `title`、`summary`、`details->>'body'`、`details->>'site_name'`、`details->>'why'`、`details->'tags'`（数组任一元素）、**作者昵称 `profiles.nickname`**。
- 匹配为大小写不敏感的 `ILIKE '%token%'` 子串（与 0027 一致；**不转义 `%`/`_` 通配符**，保持既有行为）。
- 旧 4 参签名已 `drop`（避免 PostgREST 二义）；**S110 前端不得再依赖旧签名**。

### 1.2 排序：`posts_list_published(..., p_limit int default 20, p_sort text default 'published')`（9 参）

- `p_sort='published'`（默认）：键集 `(published_at desc, id asc)`，**与 0027 完全一致**，行为不变。
- `p_sort='updated'`：键集 `(updated_at desc, id asc)`；**游标值仍通过 `p_cursor_published` 传**（承载 `updated_at`），`p_cursor_id` 语义不变。
- 非法 `p_sort` → 抛 `VALIDATION_FAILED`（S110 客户端只传两态之一；URL 非法值由 `core.parseRoute` 归一）。
- 返回形状、RLS、limit 夹紧（≤50）不变。

### 1.3 计数：与列表**同一** match 口径

- `posts_count_published(..., p_q)`：命中条数（= 当前筛选下 list 的 `has_more` 总量来源）。
- `posts_counts_published(...)`：按 `type` 的计数矩阵；`Σ n` 必须等于 `posts_count_published`（引擎保证同一 match）。
- 本人侧 `posts_list_mine` / `posts_count_mine` 同步升级为同一 match（多词 + 昵称），**S110 成员主页可选接入**（本轮不动成员主页搜索，仅保证不回归）。

### 1.4 索引与性能口径（10k 行）

| 索引 | 用途 |
| --- | --- |
| `posts_title_trgm_idx` / `posts_summary_trgm_idx` / `posts_body_trgm_idx`（0027） | 标题/摘要/正文 token |
| `posts_site_name_trgm_idx` / `posts_why_trgm_idx`（0030） | 站点名 / 推荐理由 |
| `profiles_nickname_trgm_idx`（0030） | 作者昵称 token |
| `posts_published_keyset_idx`（0027） | `p_sort='published'` 键集 |
| `posts_published_updated_keyset_idx`（0030） | `p_sort='updated'` 键集 |

- **tags 的 token 子串匹配没有索引路径**（jsonb 数组无 substring GIN）→ 多词且命中 tags 的查询会退化为对命中集的行扫描；10k 行内接受，记 maintenance **T37** 扩展（与「1–2 字中文 trgm 退化」合并跟踪）。
- 本轮**未做 10k 压测**：dev 现 300 帖，`explain analyze` 显示多词搜索 8.3ms/20 行（函数级 `Function Scan`，内层走 seq scan 属预期）；10k 行下的实际计划与延迟属 T37 未验证项，**不得**在文档/汇报里写成「已压测」。

---

## 2. 资源库 IA 与交互口径（S110 实现）

### 2.1 计数（徽章不随加载跳变）

- **成员条目**：复用 `posts_counts_published({ p_types: ["route"] })` 与 `({ p_types: ["site"] })` 两个 RPC **首次进入时取一次**，与「已加载行数」解耦；`route/site` 分别缓存到 `stores.wikiCounts`（内存，随 `invalidateWiki()` 失效）。
- **官方条目**：`links.js` 本地常量（`navItemsOf(cat).length`，纯本地、无需请求）。
- **tab 角标**：`总览 = 官方 4 + 路线数 + 站点数`（各项之和）；`学习路线 = route 数`；`器件与手册 = docs 数`；`工具与站点 = 官方 tools 数 + 成员 site 数`；`课业传承 = heritage 数`。
  - 官方当前基线：docs 1、tools 2、heritage 1、hardware/software/learning 0（`links.js` 6 分类中 3 空）。
  - **搜索态角标语义**：保留「全量计数」不变（角标表示规模，不表示命中）；命中数由「共 N 条」承载（见 2.2）。
- **行内计数**（如「加载更多」后的行数）不得回写角标。

### 2.2 搜索（debounce + seq，与后端一致）

- **输入节流**：`input` → `debounce(200ms)` 后再发请求；`Enter` 立即提交；清空按钮立即清空并刷新。
- **防乱序（seq）**：复用 `admin.js:85`（`adminDebounce`）/ `admin.js:544-553`（`adminSeq` 捕获）的既有基建口径：每次请求自增 `seq`，响应回来 `seq !== 当前 seq` 直接丢弃。**可直接把 `adminDebounce` 提升为 `base.js` 的 `debounce` 或 `stores.js` 的共享工具**（S110 落点见 §4 的 DAG 说明；若提升共享，必须同步静态检查白名单）。
- **服务端口径**：成员条目一律交给 `Api.listPublishedPage({ q })`（多词由服务端 AND 处理）；**前端不再对成员行做 `wikiMatch` 二次过滤**。官方条目（本地）仍用客户端 `wikiMatch`，但**必须用与后端相同的 token 规则**（`q.toLowerCase().split(/\s+/).filter(Boolean)`，全 token AND；官方 `haystack` 至少包含 title/summary/tags/source/url）。
- **搜索态保留筛选**：`q` 非空时**不隐藏**类型 chips（sites tab）与来源 chips；筛选在搜索态继续生效：
  - 成员行：`q` 交给服务端，`src`/类型在客户端对成员行过滤（因为服务端只有 type 维度；不需要为 src 增参数）。
  - 官方行：客户端按 `src` + 类型 chips 过滤。
- **「共 N 条」**：搜索态在结果区顶部显示 `共 N 条`（N = `posts_count_published({ q, p_types })` 之和 + 官方命中数）。N 只统计**当前 tab + 当前 src/类型筛选**下的命中。
- **占位文案与实际能力一致**：搜索框 placeholder 改为「搜索标题、内容、标签或作者…」（与后端能力一致）；**不写**「支持作者/标签/站点名/推荐理由」之类的解释性小字（§C.1）。
- **搜索态分组**：沿用 S107 的 `.global-group` 分组（学习路线 / 器件与手册 / 工具与站点 / 课业传承），每组标题带该组命中数；空组不渲染。

### 2.3 排序（两态 + 官方本地比较器）

> 控件类名冻结（G-D）：排序 `<select>` 的权威 class 为 **`.wiki-sort-select`**（id `#wiki-sort` 仅作脚本句柄）；样式可同时命中两个选择器。

- **控件**：资源库工具栏右侧 `select`（原生或既有 `adminSelect` 风格）两态：`最近发布`（默认，`p_sort=published`）/ `最近更新`（`p_sort=updated`）。
- **hash 参数**：`#/wiki?sort=updated`；默认值不写参（与 `tab`/`q`/`src` 同口径）；`?sort=` 非法值由 `core.parseRoute` 归一为空（**S110 需在 parseRoute 的 wiki 分支加 `sort` 白名单 `published|updated`**，并保留 q/src 的规范化逻辑）。
- **官方行排序**：官方条目无 `published_at`，用 `updated` 字段字符串比较（`YYYY-MM-DD`，字典序 = 时间序；缺失按最旧）；`sort=published` 时官方条目保持 `links.js` 原顺序（数据源顺序，不额外排序）。
- **成员行排序**：`p_sort` 直传 RPC；分页游标在 `updated` 态用 `updated_at`（契约 1.2 已定，S110 负责把 `cursor.publishedAt` 语义按 `p_sort` 映射，字段名可保持 `cursor` 结构不变）。
- **切换排序**：重置游标、回到顶部、保留 `q/tab/src`。

### 2.4 筛选（src 全 tab 生效；类型 chips）

- **来源 chips**（全部来源 / 官方 / 成员）：**在所有 tab 生效**（总览、学习路线、器件与手册、工具与站点、课业传承）。
  - 官方 = `kind === "official"`；成员 = `kind === "route" | "member-site"`；空值 = 全部。
  - `src=official` 时，若当前 tab 没有任何官方条目（示例：路线 tab 无官方），渲染空态（`emptyBlock`）而不是静默无结果。
- **类型 chips**（全部类型 / 在线工具 / 外部站点）：保留在 `sites` tab；**语义**：在线工具 = 官方 `tools/` 前缀条目；外部站点 = 官方非 `tools/` 条目 + **成员网站推荐**（成员 site 帖）。搜索态下同样保留（见 2.2）。
- **非法参数归一**：`tab`/`src`/`sort` 的非法值由 `core.parseRoute` 归一（保留合法的 `q`），沿用现有 `history.replaceState` 纠正方式，不新增归一逻辑到视图层。
- **筛选与加载更多**：`src`/类型是**客户端过滤**（官方全量在本地、成员行在已加载集合内）；因此「加载更多」按钮的可见性以**服务端 has_more** 为准，不因客户端过滤后为空而消失（与 S107 行为一致）。

### 2.5 总览加载更多：按组追加，不劈段

- 总览（浏览态）当前是「官方 tabs 四组 + 路线/站点两组的混合列表」口径；S110 起总览统一为**分组渲染**：
  `学习路线`（成员 route）/ `器件与手册`（官方 docs）/ `工具与站点`（官方 tools + 成员 site）/ `课业传承`（官方 heritage）。
- 成员行分页加载时**按组追加**到对应 `.res-list`：一次请求返回的 route 行只进「学习路线」组、site 行只进「工具与站点」组；**不得**把同一组切成两段插入（例如新到的 route 行追加到「学习路线」组末尾，而不是插到「工具与站点」组之前）。
- 空组不渲染标题；全部为空才渲染整体空态。
- 搜索态分组沿用同一分组 DOM 与追加逻辑（S107 已实现一半，S110 统一到同一函数）。

---

## 3. 共享资源行组件（S110 核心）

### 3.1 目标与约束

- 资源库列表行与成员主页「资源分享」面板行**共用同一个渲染函数**与同一套 class，只按「数据种类 + 视角」传不同 `opts`。
- 行组件是**纯渲染**：不发请求、不读全局状态、不绑路由；数据与动作回调由调用方传入。
- 行组件是**叶子模块**：只允许依赖 `base.js`（DOM 助手/图标/格式化/`DIFF_LABEL`/`TYPE_LABEL`）。**不允许** import `core/stores/upload/media`，也不允许反向被 `core`/`stores` 引用。
- **硬约束（lead 2026-12-02 批准方案 A 时确认，S110 必须逐条满足）**：① `row.js` 只做展示，**不发起请求、不读写任何模块状态、不碰 URL/路由**；数据一律由调用方组装后传入（§3.3 View Model）；② 导出名全局唯一（S96-4），只导出函数、不导出可变状态；③ 除 `base.js` 外**零 import**；④ 顶层零副作用（S96-5）。

### 3.2 落点方案（推荐 A；需 lead 批准）

> 现状：`wiki.js` 与 `profile.js` 各自实现行；`profile.js` 的 `p-route`/`p-work` 两套与 `wiki.js` 的 `res-row` 两套并存（P10）。

**方案 A（推荐）：新增模块 `row.js`（v108 目录下）**
- 文件：`community/assets/js/v108/row.js`；导出：`resourceRow(r, opts)`、`rowKindLabel(r)`、`rowMetaLine(r)`、`rowTags(r)`（命名可微调，但导出名必须全局唯一）。
- 依赖：`row.js → base.js`（唯一 import）。
- 调用方：`wiki.js`、`profile.js` 各加一条 `import { resourceRow } from "./row.js"`。
- **DAG 白名单更新草案**（S110 实现时同步改 `community/tests/static_checks.py` 的 S96-1/S96-2 名单与 `docs/contracts/app-modules.md` §1/§2）：
  - 新边：`row → base`；`wiki → row`；`profile → row`。
  - 不变式：`row` 不得导入 `core/stores/upload/media`；`base` 不得导入任何视图；`core` 不导入任何视图。
  - 模块数量 12 → **13**；`app.js` 无需改（main 不 import `row`，它只被视图使用）。
  - `?v` 同轮 `107 → 108`（26 处点位 + `APP_JS_MANIFEST` 12 → 13 条 + `app-modules.md` 模块表/版本号）。

**方案 B（备选，不改 DAG）：把行渲染放进 `base.js`**
- 优点：零 DAG 变更；缺点：`base.js` 会从「常量 + 细粒度 DOM 助手」膨胀成「组件库」，与 §1「base 无依赖叶子」的定位冲突，且后续封面/阶段等分支会继续堆进去。

**结论：走方案 A**；若 lead 否决，回退方案 B 并接受 `base.js` 体积增长（需在同轮说明）。

### 3.3 输入数据形状（View Model）

```js
// kind: "route" | "member-site" | "official"
{
  kind, id, title, summary,
  href,                      // 整行/标题链接目标（官方 #/k/<id>，成员 #/p/<id>；owner 视角可能 #/me/edit/<id>）
  author: { id, nickname } | null,
  publishedAt, updatedAt,    // ISO 字符串（成员）
  details,                   // 成员：posts.details（route: difficulty/stages/weeks；site: site_name/site_url/why）
  item,                      // 官方：links.js 原始条目（pack/size/format/updated/source/url/urlLabel/tags）
  cat,                       // 官方：分类 id（docs/heritage/tools/...）
  isFeatured,                // 成员：posts.is_featured
  commentCount,              // 成员：列表返回的 comment_count（官方 null）
  actions                    // opts：入口动作节点数组（owner 编辑/撤回/删除/申诉；官方「下载/打开」）
}
```

### 3.4 Markup / class 契约（冻结）

```html
<!-- 统一根（S110 裁决 G-E）：一律 <article>；标题链接用 ::after 拉伸覆盖行，动作仍可点（真链接在标题，键盘焦点/读屏语义不变） -->
<article|a class="res-row directory-row is-official|is-member is-route|is-site|is-tool|is-doc|is-heritage"
            data-row="<id>" data-kind="official|route|member-site">
  <span class="res-index" aria-hidden="true">           <!-- 34×34 索引/图标盒 -->
    <span class="res-index-n">01</span>                  <!-- 成员行：序号；官方行：分类图标 -->
  </span>
  <div class="res-main">
    <div class="res-head">
      <a class="res-title" href="...">标题</a>
      <!-- 徽章位（顺序固定，最多 2 个）：精选 / 来源（官方/成员） -->
      <span class="res-badge is-featured">精选</span>
      <span class="res-badge is-src">协会资料</span>
    </div>
    <p class="res-sub">概览行（≤2 行，文本截断）</p>
    <ul class="res-tags">                                 <!-- 能力：标签（≤3 个 + “+N”） -->
      <li class="res-tag">电源</li>
      <li class="res-tag is-diff">入门</li>               <!-- 路线：难度与标签并存 -->
    </ul>
  </div>
  <div class="res-side">                                 <!-- ≤3 行，桌面 200px，窄屏变成行内 meta -->
    <span class="res-kind">学习路线</span>                <!-- 类型标签（口径见 §6） -->
    <span class="res-meta">更新 12-01</span>              <!-- 时间/作者等一行 -->
    <span class="res-actions">…</span>                    <!-- 入口/owner 动作（按钮或链接） -->
  </div>
</article|a>
```

- **冻结补充（S110 裁决 G-C，以实装为准）**：`.res-action`（含 `is-primary` / `is-quiet` 修饰）、`.res-note`（官方行行首元信息）、`.res-tag.is-more`（溢出 “+N”）均为冻结 class；`.res-side` 是**权威**侧列 class，`.directory-side` 仅作兼容别名保留（不新增规则）；`is-featured` 徽章、`is-last-view` 标记同属冻结集合。
- **官方行变体**：`res-index` 放分类图标；`res-sub` = `summary`；`res-tags` = 官方 `tags`（≤3）；`res-kind` = 类型（见 §6）；`res-meta` = **行首元信息**（`resourceNote(item)`：`N 个资料包` / `8.2 MB · zip` / `网页版`）；`res-actions` = 主链接动作（`item.urlLabel || "资料下载"`，`resolveOfficialUrl` 后 `target=_blank rel=noopener`；工具帖 → `#/tool/<id>`）。
- **成员路线行**：`res-sub` = `summary || details.body 首行`；`res-tags` = 难度 chip（`DIFF_LABEL[details.difficulty]`）+ 标签（`details.tags`，合计 ≤3 + “+N”）；`res-meta` = `作者 · 更新相对时间`；`res-actions` = 「查看路线」+ owner 动作。
- **成员站点行**：`res-sub` = `site_name + " · " + why`（why 截断 ≤1 行）；`res-meta` = `作者 · 更新相对时间`；`res-actions` = 「查看详情」+ owner 动作；`res-kind` = 网站推荐。
- **评论数**：仅成员行，`commentCount > 0` 时进 `res-meta`（`N 条评论`），0 不渲染（沿用 S107 `wikiCommentChip` 口径）。
- **无图/无封面**：行组件**不渲染封面**（砍项，见 §8）；`res-index` 是唯一视觉锚点。
- **可访问性（G-E 定稿）**：统一 `<article>` 根，标题链接 `::after` 拉伸（`position:absolute; inset:0`）覆盖全行，动作按钮 `position:relative; z-index:1`；**真实链接仍在 `.res-title`**，Tab 焦点顺序为「标题 → 侧列动作」，焦点可见、返回时焦点归还；不得用嵌套 `<a>` 或 `role=link` 伪造整行可点。`prefers-reduced-motion` 下无过渡（沿用现有约定）。

### 3.5 成员主页「资源分享」面板的复用

- `profile.js` 的 `ownerRouteRow / publicRouteRow / ownerSiteRow / publicSiteRow` 改为调用 `resourceRow(...)`，传入 `actions`：
  - owner：`编辑`（`#/me/edit/<id>`）、`撤回`（publishe）、`删除`；隐藏内容额外 `申诉`（S100 已做）。
  - 公开：`查看路线 / 查看详情`。
- 面板容器与分组不变：`.res-share` → `.res-share-head` / `.res-share-body` →「学习路线」`.p-route-list` /「网站推荐」`.p-work-list`；**行 DOM 统一为 `.res-row`**，原 `.p-route*`/`.p-work*` 类只保留在 `.res-share` 容器层与 owner 动作区（`.owner-actions`）。
- **CSS 归属（单写者 iris）**：
  - `.res-row` 及全部 `.res-*` 子元素样式 → **`css/wiki.css`**（组件唯一权威段）。
  - `.res-share` 面板容器 / 分组标题 / 面板内行距 → `css/member.css`（现状）+ `css/profile-overrides.css`（窄屏覆盖），不允许复制 `.res-*` 规则。
  - 删除 `.p-route*`/`.p-work*` 中仅用于「行本体」的规则（S110 完成时；裁决 G-A：`profile-base.css` 已删 47 行旧行本体规则与 responsive 旧覆盖，容器 `.p-route-list`/`.p-work-list`、动作容器 `.p-route-actions`/`.p-work-actions` 保留）；`.owner-actions` 保留。
  - 段头行数守恒（S97-2）随改动同步更新（段内追加/删减后行数）。

---

## 4. 导航基建：来源感知返回 + 滚动/筛选恢复 +「上次查看」

- **状态归属**：URL（hash）是筛选/搜索/排序的**唯一真相**；`stores.wikiSession` 只存会话内辅助信息：
  ```js
  wikiSession = { lastViewId: "", listScrollY: 0, listHash: "", listRows: 0 }
  ```
  - `listHash` 记录进入详情前的完整 wiki hash（含 `tab/q/src/sort`）；
  - `listScrollY` 记录离开时滚动位置（只在内存，不写 storage）；
  - `lastViewId` 记录最后查看的条目 id（用于返回时高亮 + 「上次查看」标记）。
- **来源感知返回**：`#/k/<id>` 与 `#/p/<id>` 的「返回」按钮：
  1. 若 `stores.wikiSession.listHash` 非空且来源是 wiki（由 `core.onRouteLeave` 记）→ 返回该 hash，并恢复 `listScrollY`；
  2. 否则 → `#/wiki?tab=<归属 tab>`（官方：按分类；成员 route/site：`routes` / `sites`）；
  3. `#/p/<id>` 从探索/主页进入时保持现行为（`detailBackHref`），**只有从 wiki 进入才回到 wiki**。
- **恢复滚动**：`onRoute` 回到 `/wiki` 后，在 `paint()` 完成（含计数与首屏行）后 `requestAnimationFrame` 内 `scrollTo(0, listScrollY)` 一次；恢复后清空，避免二次进入误滚。
- **「上次查看」标记**：返回后给 `data-row === lastViewId` 的行加 `.is-last-view`（左侧色条 / `aria-current="true"`），标记在**下一次 wiki 内筛选/排序变化**时清除。
- **不合并 canonical（明确砍，见 §8）**：`#/k/<id>` 与 `#/p/<id>` 两套 URL 与两套详情组件**保持不变**；共享只发生在「行组件 + 返回基建」层。

---

## 5. 密度清单（用户要的「一劳永逸」具体项）

| # | 项 | 落点 | 验收口径 |
| --- | --- | --- | --- |
| D1 | 官方行首元信息（包数/格式/大小/网页版） | `resourceNote(item)` **启用**（P9 死代码转正），渲染到 `.res-meta` | 官方行 DOM 含 `.res-meta` 且文本匹配 `\d+ 个资料包\|MB\|KB\|网页版` |
| D2 | 难度 + 标签并存 | 成员路线行 `.res-tags`：难度 chip + 标签（合计 ≤3 + “+N”） | 路线行同时含 `.res-tag.is-diff` 与 `.res-tag`（有标签时） |
| D3 | 站点名 + why 进列表 | 成员站点行 `.res-sub` = `site_name · why` | 站点行 `.res-sub` 文本包含 `details.site_name` |
| D4 | 精选进列表 | 成员行 `.res-badge.is-featured` | 精选成员行含「精选」徽章 |
| D5 | 官方 links 相关入口渲染 | 官方行 `.res-actions` 主链接（`urlLabel`）+ 详情页既有 `links` 段不变 | 官方行含 `.res-actions a[href]` 且 `target=_blank` |
| D6 | 空分类 `description`/`empty` 渲染 | 空分类（hardware/software/learning）tab 空态：标题行 = `description`（分类描述字段），空态文案 = `empty`（数据字段） | 空分类页 DOM 含 `links.js` 对应 `description` 与 `empty` 原文 |
| D7 | 搜索态「共 N 条」+ 筛选保留 | 见 §2.2 | 搜索态 chips 可见、`.result-total` 文本 = `共 N 条` |

> §C.1 边界：以上全部只渲染**字段值 + 状态 + 操作**；不得新增「这里可以…」「说明：…」类解释性小字。空态文案只取数据字段 `empty`（已是数据内容）或既有 `emptyBlock` 的 title。

---

## 6. 命名统一表（一次定口径；spec 同步）

| 位置 | 现行 | 定稿口径 | 说明 |
| --- | --- | --- | --- |
| 顶栏导航 | 资源 | **资源** | 不变（`index.html` 顶栏） |
| 页面标题 / document.title | 资源库 | **资源库** | 不变（`core.RouteTitle` / `h1`） |
| 分组 tab | 工具与站点 | **工具与站点** | 不变（`WIKI_TABS[3]`） |
| 成员站点类型（列表徽章/详情 kicker） | 外部站点（`wikiRowType` 返回） | **网站推荐** | 与发布表单一致；减少「外部站点/网站推荐」二义 |
| 成员站点（发布表单选项） | 网站推荐 | **网站推荐** | 不变（`TYPE_LABEL.site`） |
| 官方 `tools/` 前缀条目 | 在线工具 | **在线工具** | 不变 |
| 官方非 `tools/` 站点条目 | 外部站点 | **外部站点** | 保留：官方整理的外部站点，与成员推荐区分 |
| 首页入口 | 网站与工具 | **工具与站点** | 与 tab 对齐（`index.html` entry-name） |
| 主页面板分组标题 | 网站推荐 | **网站推荐** | 与成员站点类型一致（不变） |
| 发布分组 | 资源分享 | **资源分享** | 不变（`PUBLISH_GROUPS`） |

> 同步点：`member-community-spec.md` 的命名/文案表、`WIKI_TABS` 文案、`wikiRowType`、`index.html` 首页入口、`community/README.md`（S110 轮）。

---

## 7. 死代码处置

| 项 | 处置 |
| --- | --- |
| `resourceNote(it)`（`wiki.js:20`） | **启用**（D1）：官方行 `.res-meta` 使用；保留导出（`row.js` 内也可复用）。 |
| `wikiTabLabel(tab)`（`wiki.js:269`） | **删除**（无调用、语义已被 `WIKI_TABS` 覆盖）。S110 删除后需跑静态检查确认无引用。 |
| `wikiMatch/haystackOf` | 保留（官方本地过滤仍用），但 token 规则必须与后端一致（§2.2）。 |

---

## 8. 扩展点预留与砍项

**预留（只加分支，不动结构）**
- **封面**：若将来给资源行加封面，只允许在 `.res-index` 右侧新增 `.res-cover`（`optional slot`），不改 `.res-main/.res-side` 顺序；当前**不实现**。
- **阶段结构化**（route.stages 进列表）：只在 `.res-sub` 下方追加 `.res-stages` 列表，`.res-tags` 位置与语义不变；当前只显示 stages 数量进 `res-meta`（S110 可选，不阻塞验收）。

**明确砍（不做，理由）**
| 砍项 | 理由 |
| --- | --- |
| 合并 `#/k` 与 `#/p` canonical | 两套数据源（links.js 官方 vs Supabase 成员）与两套详情组件差异大，合并会牵动路由/契约/深链，收益低于风险；只共享行组件与返回基建（§4）。 |
| 封面体系（列表图/图集缩略） | 资源库当前主打目录密度；封面需要额外取数/裁剪/空态，先不做（预留 slot 见上）。 |
| facet 搜索（多选标签/类型 facet 面板） | 当前筛选已是 tab + chips；facet 需要计数矩阵交互与 URL 形状设计，属另一轮产品设计。 |
| 推荐流/排序算法（热度/相关度） | 无行为数据；只做 `published/updated` 两态，避免伪科学排序。 |
| 服务端 `src` 参数 | `src` 只在「官方本地 + 成员已加载」两个来源间切换，客户端过滤足够；加服务端参数会让计数口径分裂。 |

---

## 9. S110 验收命令清单

> S110 拆两个写手（JS leo / CSS iris），各自跑自己的断言口径；集成前必须两边都绿。

**JS（leo）**
```powershell
python community/tests/static_checks.py                     # 结构契约（模块清单/DAG/导出唯一/?v=108 同值）
node community/tests/browser_stub_probe.mjs                 # canonical（新增断言见下）
node community/tests/browser_probe.mjs                      # 真页面匿名（零 console/异常）
node community/tests/edge_harness.mjs --kill                # 收尾清进程
```
- **必须新增/更新的 stub 断言**（名字固定，便于 review）：

| 断言名 | 口径 |
| --- | --- |
| `wiki_counts_stable` | 加载更多前后 tab 角标文本不变（种子态 300 帖下 member route/site 计数 = RPC 值） |
| `wiki_search_debounce_seq` | 连续输入 3 次仅 1 次最终请求生效；乱序响应被丢弃（mock 延迟） |
| `wiki_search_preserves_filters` | 搜索态 `.chip` 组仍可见且可点；筛选后结果收窄 |
| `wiki_search_total_text` | `.result-total` 文本 = `共 N 条`，N 与 `posts_count_published` mock 对齐 |
| `wiki_multitoken_and` | 多词搜索（跨 title/body/tags/昵称）结果与服务端 mock 一致（全含 AND） |
| `wiki_sort_two_states` | 切 `sort=updated` 后首行 = `updated_at` 最新；hash 含 `sort=updated` |
| `wiki_src_all_tabs` | `?src=official` 在 routes/docs/heritage 各 tab 生效（不静默失效） |
| `wiki_last_view_restore` | 进入详情再返回：hash/滚动/筛选恢复 + 上次行 `.is-last-view` |
| `wiki_row_keyboard` | 官方/成员行的标题链可 Tab 聚焦、焦点可见；详情返回后焦点归还原行位置（G-E 验收） |
| `wiki_row_component_shared` | 资源库与主页资源面板行 DOM 均为 `.res-row` 且 class 集合一致（官方/成员变体） |
| `wiki_empty_category_fields` | 空分类渲染 `description`/`empty` 原文 |
| `wiki_dead_code_removed` | `wikiTabLabel` 不再导出/引用；`resourceNote` 有调用点 |

**CSS（iris）**
```powershell
python community/tests/static_checks.py                     # S97-1…7 段清单/行守恒/无 @import/选择器归属
node community/tests/browser_stub_probe.mjs                 # 行几何断言（下方三条）
```
- **必须新增/更新的样式断言**：

| 断言名 | 口径 |
| --- | --- |
| `wiki_row_geometry` | `.res-row` 三列（34 / 1fr / 200）+ **三列 stretch 等高或顶对齐** + 各行最小高度一致（**不要求相邻行像素等高**，G-B）；`≤1100/≤900px` 折行口径按 iris 实测，无横向溢出 |
| `wiki_row_variants` | `is-official/is-member/is-route/is-site/is-tool` 各变体的间距/徽章/标签样式生效（computed style 断言） |
| `wiki_density_360` | 360 宽无横向溢出；`.res-tags` 溢出收 “+N”；`.res-actions` 触控 ≥44px |
| `wiki_shares_profile_panel` | 主页 `.res-share` 内行为 `.res-row` 且**结构类属性同源**（grid 列宽/标题字号/徽章/标签/色值；**不含 padding**——面板 18px 0 与 wiki 24px 12px 属容器差异，G-F） |

### 9.1 S110 义务清单（契约侧新增，实现轮必须逐条完成）

| # | 义务 | 落点 |
| --- | --- | --- |
| O1 | `assets/api.js` 的 `listPublishedPage` 调用**同步新签名**：显式传 `p_sort`（缺省 `"published"`）；游标在 `updated` 态传 `updated_at`；`countPublished`/`publishedTypeCounts` 无需改（签名未变，口径随服务端） | `community/assets/api.js` |
| O2 | 静态检查 **S96-1/S96-2 白名单**加 `row`：`row → base`、`wiki → row`、`profile → row`；`APP_JS_MANIFEST` 12 → **13** 模块（+ `assets/js/v108/row.js`） | `community/tests/static_checks.py` |
| O3 | `?v=107 → 108`：**26 处点位**（index 22 + tool-run 3 + `assets/js/v108/base.js` 深链 1）+ `assets/js/v107` → `v108` 目录 `git mv` + 19 条 import 路径 + `app-modules.md` §1/§7 版本与模块数（12→13） | community 全量 |
| O4 | `app-modules.md` §1 模块表加 `row` 行、§3 DAG 白名单加三条边、§7 版本协议同步 | `docs/contracts/app-modules.md` |
| O5 | `spec §12.3` 已同步（S109）；S110 若有偏差需改 spec 并在 changelog 追加版本行（版本行由 S110 集成轮分配） | `docs/contracts/member-community-spec.md` |

### 9.2 S110 裁决记录（G-A…G-G，lead 2026-12-02 批准）

| # | 裁决 | 落实 |
| --- | --- | --- |
| G-A | 静态断言与「删除旧行本体规则」冲突；css 写权本轮临时移交 leo | 先改 X38 断言为共享行口径，再删 `profile-base.css` 旧 `.p-route*`/`.p-work*` 行本体规则与 responsive/detail 残留；段头行数与总 N 同步（3335 → 见 CSS 段头），S97-1…7 绿 |
| G-B | 「行高一致」不要求相邻行像素等高 | `wiki_row_geometry` 改为三列宽 + stretch/顶对齐 + 行最小高度一致；本契约 §9 同步 |
| G-C | 补冻 `.res-action(+is-primary/is-quiet)`、`.res-note`、`.res-tag.is-more`；`.res-side` 权威、`.directory-side` 兼容别名 | 本契约 §3.4 已补；CSS 保留实装样式 |
| G-D | 排序控件权威 class `.wiki-sort-select` | 本契约 §2.3 已补冻；`#wiki-sort` 为 id |
| G-E | 官方非工具行用 `article + .res-title::after` 拉伸替代整行 `<a>` | 本契约 §3.4 补记；探针补键盘路径断言 |
| G-F | `wiki_shares_profile_panel` 比较结构类属性（不含 padding） | 断言与 §9 同步 |
| G-G | stub 夹具补精选成员行与 is-diff 难度标签；dev 种子当前无 `is_featured`，用户验收看不到精选徽章属数据非 bug | 探针 S110 夹具含 `is_featured` + `difficulty`；报告注明 |

**共同**
- `?v=108` 26 处点位同步（index 22 + tool-run 3 + `base.js` 深链 1）；`community/tests/static_checks.py` 的 `APP_JS_MANIFEST` 13 条、`app-modules.md` §1/§7 版本与模块数同步。
- 不碰 `supabase/`（S109 已完成）；不碰 `data/links.js` 结构（只读 `description/empty` 字段）。

---

## 10. 风险与未验证

1. **10k 行性能未压测**（§1.4）：trgm 索引已建，但多词 + tags 命中退化的实际延迟未测；T37 跟踪。
2. **counts 首次进入多两个 RPC**：与列表并行发出，首屏多两条轻请求；已受 `admin-read` 式限流不影响（公开 RPC 无限流，仅 RLS）。
3. **`src` 客户端过滤 + 服务端分页**：成员行先按服务端分页取到，再按 `src` 过滤，可能出现「某页过滤后为空但仍显示加载更多」；验收按 §2.4 口径接受（不因过滤后为空隐藏按钮）。
4. **返回恢复**依赖 `core.onRouteLeave` 钩子（现有 main 注入）；若 S110 改了钩子签名，需同步 `app-modules.md §4.2`。
5. **命名改动**（`外部站点→网站推荐`）会动到 `wikiRowType` 与 spec 文案；S110 集成轮统一改并跑 stub 断言，避免半改。

---

## 11. 变更规则

- 本文件由 S109 定稿；S110 实现若发现与本文件冲突，**先停报 lead**，批准后同轮更新本文件 + changelog（版本行留 S110 集成轮分配）。
- 本文件不替代 spec：数据/权限/RLS/错误码仍以 spec 为准；本文件只规定资源库组的展示与交互口径。

---

## 12. S111 补记（成员主页内容 tab，2026-12-03）

- 本契约的**共享资源行组件**（§3、`row.js`）与数量口径在成员主页资源分享面板继续复用；S111 只调整资源分享在主页的**位置**——从页尾区块提升为与「作品」平级的内容 tab（`#profile-content-tabs` → 作品 / 资源分享），行 DOM、冻结 class、`renderedShareIds` 去重与加载更多控制器口径不变。
- 主页内容 tab 的计数（作品 = 当前状态五类合计、资源分享 = route + site 合计）、深链（`?tab=share` / 旧类型 / `drafts` / `routes|sites`）、切换只换内容区与详情返回来源 tab 的完整口径写入 `member-community-spec.md §4.3` 与 `app-modules.md`（profile 行）；来源记忆落在 `stores.profileSession`（详情返回链一次性消费），`row.js` 仍为纯展示叶子、不参与导航。