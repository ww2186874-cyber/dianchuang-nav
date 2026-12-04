# 电创导航 · 阶段 2 全站壳层与搜索契约（shell-search）

> 状态：阶段 2 已实施（S120）。顶栏搜索键盘操作、异步刷新和请求生命周期见[当前弹层约定与验收步骤](#search-panel-handoff)。
> 现行交互见[统一搜索与资源库导航](#unified-search)；S128 顶栏宽度、资源菜单和社区直链见[现行顶栏约定](#shell-nav-current)。§3–§6 保留 S120 的导航与搜索方案。
>
> 范围：仅定义阶段 2 的顶栏/壳层、全站搜索、全站主题、悬浮导航、路由与测试口径；
> **本卡为契约文本；实施已在 S120 落地并单独提交（见 §13 切片）**。
> 边界：不改 `supabase/`、不改 `tools/`、不收 OpenAI 文章；`assets/resources/` 不读。
>
> **已批准裁决**：主题按 A（用户选择 > 深色默认，不读系统偏好）；作品组不伪造相关度（按现有 list/count 返回序，O4 为已知限制）；竞赛/联系默认不渲染触发；成员组不造；`tool-run.html` 暂不纳入统一壳/主题；OpenAI 文章不收。O1/O2/O6/O8 的真实内容仍待用户提供。

## 0. 一句话目标

把当前「wiki 页内深色 + 页内搜索 + 静态顶栏」升级为**全站统一壳层**：

- 顶栏 = 左 logo + 搜索入口（Ctrl/Cmd K）+ 右悬浮导航 + 全站主题开关；
- 搜索 = **资料（本地 NAV_DATA，即时）** + **作品（复用现有 RPC，不新建后端）** 两组；成员组因现有能力不足不造；
- 主题 = `html[data-theme=dark|light]` 全站生效，深色默认、`dc-theme` 持久化，移除 `body.is-wiki-dark` 局部 scoping；
- 版本 = `?v=113`、26 个点位、`assets/js/v113/` 模块目录；如新增 `search.js` 则 manifest 16→17；
- 兼容 = 阶段 1 的 `#/wiki`、`#/k`、`#/p` 存量只读、旧深链和旧 `dc-theme` 不回退。

## 1. 现状只读核查（以当前源码为准）

| 域 | 当前事实 | 对阶段 2 的含义 |
|---|---|---|
| 顶栏 markup | `community/index.html:63-79`：`.topbar-inner` 内 `.brand` + 居中 `.topnav`（首页/作品/资源三个 `<a>`）+ `.top-actions`（发布内容 + 账户菜单）；无搜索、无主题开关 | 需改 DOM 结构；旧 `.topnav` 保留与否由本契约 §3 决定 |
| 顶栏 CSS | `community/assets/css/base.css:19-69` 的浅色 token；`:134-201` 的 `.topbar`/`.topbar-inner`（三列 grid）/`.topnav`/`.top-actions`；`responsive.css:88-91` 在 ≤900 隐藏 `.topnav` | 搜索框插入第一列与导航之间；360 需要新的两行/图标回退 |
| 顶栏渲染 | `core.js:290-306` `renderNav()` 只做旧 `.topnav a` 的 active 态、发布按钮 active、账户菜单重建；`avatarMenu()` 在 `core.js:177-288` | 下拉导航的展开/收起与 ARIA 需新层；账户菜单继续复用现有实现 |
| 全局快捷键 | `app.js:91-102`：`/` 聚焦当前页 `#wiki-search` 或 `#search-input`；输入框/对话框内不拦截 | 新增 Ctrl/Cmd K；`/` 保留为页内搜索，二者不冲突 |
| 主题 | `theme.js:14-37`：`currentWikiTheme()` = `dc-theme` 或 `dark`；`applyWikiTheme()` 写 `html[data-theme]` + `body.is-wiki-dark`；`clearWikiTheme()` 离开 wiki 清除 | 需拆掉 wiki 命名和路由 scoping；默认/持久化键保留 |
| 主题 CSS | `wiki.css:115-149` 的 `body.is-wiki-dark` token 与 `.topbar/.footer` 覆盖；`wiki.css:58-60` 的 light 回退；`base.css:73` `html { color-scheme: light }` | 深色 token 上移到全局 `html[data-theme="dark"]`；`#/k` 与所有页面纳入 |
| 页内搜索 | `explore.js:487-499` 搜索框（`#search-input`，`search-clear`，`/` kbd）；`wiki.js:83-91`（`#wiki-search`，`wiki-search-clear`，`/` kbd）；输入分别走 `exploreNav` 与 `debounce(180)` | 保留为页面内筛选；全站面板是新增层，不能破坏它们 |
| 搜索数据/API | `api.js:515-533` `listPublishedPage()` 把 `p_q` 传给 `posts_list_published`；`api.js:794` 导出；`api.js:535-546` `countPublished()`；`api.js:793-796` 无成员搜索导出 | 作品组直接复用 `listPublishedPage/countPublished`，不造 RPC |
| 搜索 SQL | `0027_list_pagination.sql:43` 4 参 `posts_search_match(title,summary,details,q)`；`0030_wiki_search_sort.sql:5` 扩为 **5 参**（新增作者昵称）+ 多词 AND + tags/site_name/why；`posts_list_published` 内部调用它 | `posts_search_match` 是 SQL 谓词，**前端不直接调用**；统一经现有 list/count RPC 的 `p_q` |
| 成员搜索 | `api.js` 只有 `listPublishedPage/listMyPostsPage/count...`；无 profiles 列表/成员搜索 RPC；`posts_search_match` 的昵称匹配只作用于帖子作者，不是成员目录 | **不造成员组**（见 §4.5） |
| 路由 | `app.js:141-157` 路由表无 `/search`；`core.js:380-...` parseRoute 已有 `/explore/wiki/k/p/tool/u/me` | 新增 `/search` 路由与视图；`#/k`、`#/p` 不动 |
| 官方数据 | `data/links.js:18-110`：七分类 `tools/lab/ai/hardware-components/learning-courses/software-network/collections`；当前非空 3 类，4 类空；无 `竞赛` 标签条目；`learning-courses.description` 只写了「竞赛资料」但 item 只有高数 | 七分类下拉可直接用 NAV_DATA；竞赛菜单无真实内容，待用户 |
| 版本/模块 | `APP_JS_MANIFEST` 当前 16 项（main + 15 模块，含 `theme.js`）；26 个 `?v=112` 点位；`assets/js/v112/` | 见 §9；新增 `search.js` 后 manifest 17、模块 16 |

**核查结论**：现有实现已经提供「作品搜索 RPC + 官方本地数据 + 账户菜单 + 对话框」四块基础，但没有全站搜索、成员检索、悬浮导航和全站主题；阶段 2 不新建后端即可满足资料/作品/主题/导航，成员组不造。

## 2. 设计原则与硬边界

1. **一个壳层**：`community/index.html` 的所有 hash 路由共用同一顶栏；不按路由显示第二套顶栏。
2. **不新建后端**：作品搜索、计数全部复用 `posts_list_published`/`posts_count_published`（内部 `posts_search_match`）；资料搜索只用已加载的 `window.NAV_DATA`；不改 RLS/RPC/schema。
3. **壳层不阻塞首屏**：资料索引懒构建；作品请求只在用户输入/打开搜索后发；不因顶栏搜索预取作品。
4. **旧功能不回退**：页内搜索、`#/wiki` 深链、`#/k`/pack、`#/p` 存量只读、`dc-theme` 均保留；旧 `#/u`/`#/me` 深链由 core 继续归一。
5. **可访问性优先**：键盘可达、焦点可见、Esc 关闭并归还焦点、`aria-expanded`/`aria-controls` 正确；360 点按可完成所有菜单操作。
6. **真实数据**：资源库菜单只读 `NAV_DATA`；不编造「竞赛资料」子分类、联系邮箱、QQ 或任何链接。开放项见 §12。
7. **单一实现层**：搜索面板与 `/search` 页共用同一个 `search.js` 索引/取数/渲染函数，避免两套口吻。

## 3. 全站顶栏（Shell）

### 3.1 DOM 结构（目标）

`community/index.html` 的 `#app` 内顶栏改为三层：

```html
<header class="topbar" id="topbar">
  <div class="topbar-inner">
    <a class="brand" href="#/" aria-label="电创导航 · 回到首页">…logo + 电创导航…</a>

    <button class="shell-search-trigger" id="shell-search-trigger"
            type="button" aria-haspopup="dialog" aria-controls="search-dlg" aria-expanded="false">
      <svg aria-hidden="true">…search…</svg>
      <span class="shell-search-label">搜索资料、作品…</span>
      <kbd class="shell-search-kbd" aria-hidden="true">Ctrl K</kbd>
    </button>

    <div class="top-actions">
      <nav class="shell-nav" id="shell-nav" aria-label="全局导航">
        <!-- 由 search.js 按 §3.2 配置生成；生成前可先静态放按钮占位 -->
      </nav>
      <button class="theme-toggle" id="theme-toggle" type="button" aria-label="切换主题" aria-pressed="false">…</button>
      <a class="btn-console" id="publish-top" href="#/me/new/board">发布内容</a>
      <div class="account-wrap" id="account-wrap"></div>
    </div>
  </div>
</header>
```

- 搜索入口是 **button（视觉像输入框）**，不是第二个可编辑 input：真正的输入框在搜索 dialog 内，避免顶栏与 dialog 两份输入状态。
- `Ctrl K` 提示是装饰性 `kbd`；Windows/Linux 显示 `Ctrl K`，macOS 显示 `⌘K`（由 `navigator.platform`/`userAgentData` 判断，失败回落 `Ctrl K`），`aria-hidden`。
- `#search-dlg` 结构见 §4；`#theme-toggle` 也可是 `search.js` 生成，但 DOM id/语义固定。
- 旧 `.topnav`（首页/作品/资源三个 link）在阶段 2 **不再作为主导航**；旧 active 逻辑迁移到新 dropdown 的菜单项与 `data-nav` 上，避免同一导航两份。

### 3.2 悬浮导航配置（真实路由）

右侧 `#shell-nav` 的菜单配置由 `search.js` 的 `shellNavConfig()` 生成，顺序固定：

| 触发 | 菜单项 | 数据/路由 | 条件 |
|---|---|---|---|
| 资源库 ⌄ | 全部；非空分类（S132 起：官方工具/硬件元器件/学习课程） | `#/wiki`；`#/wiki?cat=<NAV_DATA.categories[i].id>` | S132 起按 NAV_DATA 顺序只渲染 `navItemsOf(id).length > 0` 的分类；空分类不再出菜单项，直接 hash 仍可进入其空态，不伪造条目 |
| 社区 ⌄ | 作品广场 / 成员中心 / 入社申请 | `#/explore` / `#/me` / `#/status` | 真实路由；未登录进 `#/me` 由现有 gate 处理；管理台仍只在账户菜单 |
| 竞赛资料 ⌄ | 开放项（无真实数据，见 §12） | — | **默认不渲染触发**；用户提供内容后再启用 |
| 联系我们 ⌄ | 开放项（无真实联系方式，见 §12） | — | **默认不渲染触发**；不得编造 mailto/QQ |

- 资源库分类名直接读 `navData().categories` 的 `name`/`id`；不把分类名硬编码到 JS。
- 社区菜单的“成员中心”对未登录用户仍指向 `#/me`，由现有 gate 展示登录入口；不在壳层预判登录。
- 管理台/我的主页/退出登录继续留在 `avatarMenu()`，不复制到社区下拉。

### 3.3 展开/收起与键盘

- 每个触发为 `<button aria-expanded="false" aria-controls="shell-menu-<id>" aria-haspopup="menu">`；菜单 `role="menu"`，项 `role="menuitem"`，不嵌套交互控件。
- 桌面 hover：`pointerenter` 150ms 延时打开；`pointerleave` 到菜单外部 200ms 后关闭；鼠标移入菜单保持打开。**hover 不是唯一入口**，必须同时支持 click/Enter/Space。
- 键盘：触发上 `Enter`/`Space`/`ArrowDown` 打开并聚焦第一项；`ArrowDown/ArrowUp/Home/End` 在菜单内循环；`Esc` 关闭并把焦点还给触发；`Tab` 离开菜单时关闭，不把焦点困在弹层。
- 点外关闭：`document.pointerdown` 捕获，目标不在触发/菜单内则关闭。打开另一个菜单时先关闭当前菜单。
- `aria-expanded` 与菜单 `hidden` 必须同步；只有当前展开的触发为 `true`。
- 360/触摸：`click` 等价于桌面 click；不依赖 hover；菜单宽度不超过视口，允许纵向滚动；关闭后焦点回触发。
- 路由跳转（点击菜单项）后菜单立即关闭；`onRoute` 不保留菜单展开态。
- 与账户菜单的 `pointerdown`/`keydown` 监听互不干扰；两个弹层同时最多一个打开。

### 3.4 布局与断点

- 桌面（≥1100）：`grid-template-columns: auto minmax(220px, 360px) auto`；品牌左、搜索中左、右 actions 右；搜索宽度 `min(360px, 32vw)`。
- 901–1099：搜索缩到 `min(280px, 30vw)`，导航触发文字保留。
- ≤900：旧 `.topnav` 已隐藏；新搜索触发缩为图标（隐藏 `.shell-search-label`，保留 `aria-label`）；导航触发保留在右 actions；若空间不足，navigation 可进入一个“导航”触发，但必须保持 360 可点开。
- ≤640/360：顶栏允许两行（第一行 logo + 搜索图标 + 主题/账户；第二行导航触发横向排列），`--topbar-h` 由 64 调整为实际高度（`main` 的 padding-top 同步），不得产生横向滚动；两行时点击外部关闭下拉。
- 旧 `@media (max-width: 900px) .topnav {display:none}` 不再用于新 `.shell-nav`；新规则在 `responsive.css` 文件内维护。
- 输入框（dialog 内）16px；焦点环 2px 且不被裁切；`prefers-reduced-motion` 下关闭 hover 位移动画，功能不变。

## 4. 全站搜索

### 4.1 打开/关闭

- 打开入口：顶栏 `#shell-search-trigger`、`Ctrl/Cmd+K`（全局，输入框/对话框外也生效；在浏览器默认快捷键之上 `preventDefault`）。
- 关闭：`Esc`、点击 dialog 外遮罩、关闭按钮；关闭后焦点归还到**打开前的元素**（通常是 `#shell-search-trigger`；若由快捷键打开，回到打开前 `document.activeElement`，若不可见则回到 trigger）。
- 打开时 autofocus 搜索输入框；已有 query 则全选；`aria-expanded` 同步 true/false；同一时刻只存在一个搜索 dialog。
- 打开 dialog 不改变路由、不写 history；关闭也不回退路由。
- 搜索面板是**临时层**，不把 query 写进 URL；`查看全部` 才进入 `#/search?q=`。

### 4.2 数据组与固定顺序

| 顺序 | 组 | 数据源 | 是否登录 | 计数 |
|---|---|---|---|---|
| 1 | 资料 | `window.NAV_DATA` 本地索引 | 否 | 本地匹配条目数 |
| 2 | 作品 | `Api.listPublishedPage({ q, types: EXPLORE_TYPES, limit: 8 })` + `Api.countPublished({ q, types: EXPLORE_TYPES })`（内部 `posts_list_published`→`posts_search_match`） | 否（anon 可读 published） | 服务端计数；失败显示 `—`，不阻塞官方组 |
| — | 成员 | **不显示**（无现有成员检索能力） | — | — |

- 组顺序固定为「资料 → 作品」，即使某组 0 条也显示组标题与“0 条”，不把空组藏到组间乱序。
- 每组标题右侧显示计数；计数使用 `aria-live="polite"`，但**不要每次按键重复整段读屏**，用组计数节点的 `aria-live`。
- 官方资料组在前、作品组在后；不按总数合并排序。

### 4.3 资料组（本地，即时）

索引字段（只从 `navData().categories` 构造）：

```
category: id/name
item: id/title/summary/tags/source/kind/updated
packTitles: pack[].title（仅作为 item 的搜索文本，不单独出结果）
result: { group:"official", id, title, meta: categoryName + source/kind, href:"#/k/"+id }
```

- 索引首次打开搜索或进入 `/search` 时构建一次，保存在模块私有变量；不写入 localStorage；NAV_DATA 更新后下次整页加载重建。
- 查询：`String(q).trim().slice(0,60)`，转小写；按空白拆 token；**token AND**（每个 token 命中任一字段）；空串不返回结果。
- 字段：title + summary + tags + source + category.name + kind + packTitles。
- 相关度（确定性的本地评分，tie 按 `updated` 降序、`id` 升序）：
  1. title 完全等于 q：100
  2. title 以 q 开头：80
  3. title 包含 q：60
  4. tags 命中：40
  5. summary 命中：30
  6. category/source/kind 命中：20
  7. packTitles 命中：10
  - 多 token 取各 token 最佳命中字段分数之和，再按上述 tie-break。
- 结果行：标题 + 分类/出处 + kind 徽标；点击 `#/k/<id>`；外链不在面板直接打开（进入详情页再打开，便于阶段 1 的官方详情一致）。
- 资料组不限“最近 N 条”在 `/search` 页；面板显示前 5 条，超出显示“查看全部资料（N）”。

### 4.4 作品组（现有 RPC，不新建）

- 只在用户输入非空时请求；防抖 **200ms**；使用递增 `seq`（或 AbortController）丢弃过期响应。
- 请求：`Api.listPublishedPage({ q, types: EXPLORE_TYPES, limit: 8 })`；`EXPLORE_TYPES` 与 `base.js:55` 一致（board/driver/model/tool/other），不包含 route/site。
- 计数：`Api.countPublished({ q, types: EXPLORE_TYPES })`；计数与列表可并行，失败独立降级。
- 结果行：标题、类型徽标、作者昵称、更新/发布时间；点击 `#/p/<id>`；不显示 route/site 作品（资源库成员分享已停用）。
- 面板最多 5 条，超出显示“查看全部作品（N）”；空显示“没有匹配作品”；错误显示简短状态 + 重试按钮（不显示原始错误）。
- **不新建 `posts_search_match` 调用**：该函数是 SQL 谓词；无新的后端函数/迁移。

### 4.5 成员组（核查结论：不造）

- 现有 `api.js` 没有 profiles 列表/成员搜索 RPC；`posts_search_match` 的 `p_author_nickname` 只用于匹配帖子作者，不返回成员目录。
- 从作品结果反推成员会漏掉无作品成员，不能代表“成员搜索”；**阶段 2 不显示成员组**。
- 若未来需要，独立新增 profile 搜索 RPC/权限/隐私审查，另立契约；不在本卡预留假数据。

### 4.6 相关度口径（重要存疑）

- 资料组：上述本地评分，确定性、可测试。
- 作品组：现有 `posts_list_published` 只有 `published`/`updated` 两种排序，**没有相关度 rank**；不伪造相关度。面板/页面按服务端返回顺序展示，组标题不写“按相关度”。若产品要求作品相关度排序，需新增后端排序参数/rank（另立卡）；本卡建议先按现有顺序，避免改变分页一致性。
- 该点列入 §12 待裁决；不影响资料组与搜索基本功能。

### 4.7 键盘与 ARIA

- Dialog：原生 `<dialog>` 或等价 `role="dialog" aria-modal="true"`；`aria-labelledby` 指输入框/标题；焦点陷阱覆盖输入框、结果项、关闭/查看全部；`Tab` 不逃逸到页面。
- 输入框：`type="search"`，`id="shell-search-input"`，`autocomplete="off"`，`maxlength="60"`，`font-size:16px`；`aria-controls="shell-search-results"`。
- 结果容器：`role="listbox"`；组标题 `role="group" aria-labelledby`；结果项 `role="option"`，`id` 稳定，`aria-selected` 表示当前 active；用 `aria-activedescendant` 指向 active，不移动真实焦点出输入框。
- `ArrowDown/ArrowUp` 循环跨组移动 active；`Home/End` 组首/组尾；`Enter` 打开 active；`Esc` 关闭并归还焦点。
- 计数/空态 `aria-live="polite"`；加载态用 `role="status"`；错误不覆盖已有结果。
- 每个结果的可访问名包含组名/标题/类型，读屏不读装饰图标；`kbd` 装饰 `aria-hidden`。
- 输入框 16px；对比度符合 WCAG AA；`prefers-reduced-motion` 下无弹层位移动画。

### 4.8 懒加载与性能

- 启动/boot **不**构建官方索引、不请求作品；只绑定顶栏触发和快捷键。
- 无 query 时不请求作品；官方索引在第一次打开 dialog 或进入 `/search` 时构建一次。
- 输入防抖 200ms；同一 query 不重复请求；关闭 dialog 取消在途请求（AbortController/seq）。
- 结果 DOM 按组上限渲染（面板：资料 5、作品 5）；`/search` 页作品分页每页 20，使用现有 `createLoadMoreController` 模式；不把全部作品一次性拉入。
- 长 query 截断 60；不做客户端全量拉取；1–2 字中文的召回/性能边界沿用 T37，不在本卡承诺。

## 5. 搜索页 `#/search`

### 5.1 路由与参数

- 新路由：`#/search`，`core.parseRoute()` 新增分支，`ROUTE_TITLE["/search"] = "电创导航 · 搜索"`。
- 参数：`q`（trim、截断 60）；`group`（`official|works`，未知清空）；其余参数丢弃。
- 规范 URL：
  - `#/search`（空 q，页面提示输入）
  - `#/search?q=<encoded>`（两组）
  - `#/search?q=<encoded>&group=official` / `group=works`（单组）
  - 空 q + group 也规范为 `#/search`；非法 group 用 `replaceState` 清参；不在 parseRoute 里请求数据。
- `#/search` 是普通视图，顶栏搜索触发仍打开 dialog；页面内有一个可编辑搜索框（`#search-page-input`），与 URL 同步，防抖 200ms。
- 页面标题/焦点：h1「搜索」；进入后 `focusHeading()`；`q` 空时显示输入提示/最近官方资源，不发起作品请求。

### 5.2 视图

- 页头：h1「搜索」+ 当前 query（转义文本）+ 结果计数状态。
- 组顺序与面板一致：资料 → 作品；组可带 `group` 过滤；每组 h2 + 计数。
- 资料组：完整本地结果列表，使用 `row.js` 的官方行（`resourceRow`）或等价 `.res-row`；点击 `#/k`。
- 作品组：使用现有 `.feed-item`/作品卡片口径（不复制 profile 的私有 `workRow`），每页 20；`createLoadMoreController` 控制“加载更多作品”；错误可重试且保留已加载行。
- 空态：无 q 提示输入；有 q 无结果显示“没有找到匹配内容”，官方组可给“浏览资源库” `#/wiki`，作品组可给“浏览作品” `#/explore`。
- 无成员组；无“相关度”承诺（§4.6）；组标题计数来自本地/服务端。
- 分页/离开：`disposeSearchLoadMore()` 由 `app.js onRouteLeave` 调用；搜索请求在离开后丢弃。

### 5.3 “查看全部”链接

- 面板资料组：`#/search?q=<q>&group=official`；作品组：`#/search?q=<q>&group=works`。
- 计数为 0 或查询为空时不渲染“查看全部”。
- 点击后关闭 dialog、`navigate` 到该 hash；搜索页用同一 query 重新取数；不把 dialog 的临时状态带过去。

## 6. 全站主题

### 6.1 目标模型

- 持久化键仍为 `localStorage["dc-theme"]`，值 `dark|light`；阶段 1 的旧值直接沿用，不迁移、不清除。
- 默认（无值）：`dark`（与阶段 1 一致）。
- 全站生效：`html[data-theme="dark|light"]`；`color-scheme` 同步；不再使用 `body.is-wiki-dark`、不再按路由 apply/clear。
- 顶栏主题开关：`button#theme-toggle`，`aria-pressed` 表示是否 dark；图标/`aria-label` 显示“切换为浅色/深色”；点击写 `dc-theme` 并立即应用，不刷新、不新增 history。
- `#/k`、详情、探索、主页、成员中心、管理台、登录/注册、搜索页、对话框、下拉、空态全部纳入；`tool-run.html` 为独立工具运行页，保持独立（见 §12）。
- 浅色 = 现有 token 原值（`base.css:19-69`），保留为 `light`；深色 token 从 `wiki.css:115-149` 上移到全局选择器，并补齐组件硬编码色。

### 6.2 深色 token 与组件审计

全局块（base.css）：

```css
html[data-theme="dark"] {
  --bg:#0e1116; --bg-2:#12161d; --card:#161b23; --ink:#e8edf4; --ink-2:#c3ccd8;
  --muted:#8f9aaa; --faint:#75808f;
  --rule:rgba(255,255,255,.08); --rule-2:rgba(255,255,255,.16); --card-edge:rgba(255,255,255,.10);
  --red:#e05a4f; --red-deep:#f07a70; --red-wash:rgba(224,90,79,.14);
  --paper:var(--bg); --paper-2:var(--card); --paper-3:#10151c; --surface-sunken:#10151c;
  --dark:#e8edf4; --on-dark:#0e1116;
  color-scheme: dark;
}
```

- 必须纳入审计的硬编码色：`.topbar`/`.topbar.is-scrolled` 的 `rgba(242,235,223,…)`、`.topnav` hover、`.btn-console` `#000`/`#fbf8f2`、`.footer`、`.account-menu`、`.dlg`、`.search-box`/搜索高亮、`.res-*`、`.work-*`、`.profile-*`、`.admin-*`、`.pack-*`、`.detail-*`、`.media-*`、空态/骨架、focus ring 色。
- 推荐为这些组件引入语义 token（`--topbar-bg`、`--surface`、`--hover-wash`、`--focus-ring`），不要在每个组件写 `html[data-theme]` 覆盖；至少 `topbar/footer/dialog/menu` 必须 token 化。
- `meta name="theme-color"` 由 `applyTheme()` 同步更新：dark `#0e1116`，light `#f2ebdf`；失败忽略。
- 无闪白：`#app` 启动前仍是 `hidden`；`boot()` 中先 `initTheme()`/`applyTheme()`，再把 `appEl.hidden=false`；不在 HTML 内联 script（CSP）。
- `html { color-scheme: light }` 改为由 `[data-theme]` 控制；`applyTheme()` 同时设 `documentElement.style.colorScheme` 作为兜底。
- 焦点环：dark 下用 `--red`/亮色对比，2px + 2px offset；所有可交互元素可见。
- reduced-motion：主题切换无过渡；下拉/弹层动画 `.001s` 或取消，功能不依赖动画。

### 6.3 系统偏好：取舍（待用户/lead 裁决）

| 方案 | 规则 | 优点 | 缺点 |
|---|---|---|---|
| **A（推荐）** | `用户选择 > 深色默认`，不读 `prefers-color-scheme` | 与阶段 1 完全一致；无首屏 race；测试确定；不会在 OS 切换时闪变 | 不自动尊重系统深色 |
| B | 无保存值时读系统；有保存值用用户值 | 尊重 OS；默认体验更自然 | 首屏需在应用前读 `matchMedia`；系统变化需监听；测试矩阵/截图不稳定；与阶段 1 默认不一致 |
| C | `dc-theme=auto` 第三态：系统优先，用户可覆盖 | 最佳长期 UX | 需要第三态 UI/文案/持久化/迁移；超出阶段 2 范围 |

**建议 A**：阶段 2 保持「用户选择 > 深色默认」；将系统偏好留作后续 `auto` 第三态（需用户确认 UI 与测试）。本契约不引入 `matchMedia`；若用户裁决 B/C，按上表补充 `initTheme`/监听/迁移，并另开实现卡。

## 7. 模块、数据、API 契约

### 7.1 新增 `search.js`

- 路径：`community/assets/js/v113/search.js`；模块类型：view（含 `/search` 视图 + 壳层搜索/导航初始化）。
- 导入白名单：`base.js`（`el`/`clear`/`debounce`/`svgIcon`/`heading`/`emptyBlock`/`createLoadMoreController`）、`core.js`（`state`/`Api`/`navigate`/`onRoute`/`focusHeading`/`openDialog` 如需）、`stores.js`（`navData`/`resolveOfficialUrl`）。
- 不得 import 其他 view（`explore/wiki/profile/...`），不得 import main；不读 API 原始 `from()`。
- 导出：`initShell()`（绑定顶栏/快捷键/主题/dropdown）、`renderSearch()`（`/search` 视图）、`disposeSearchLoadMore()`；内部索引/防抖/请求状态私有。
- `app.js`：`import { initShell, renderSearch } from "./js/v113/search.js";`；`initShell()` 在 boot 中 `bindDialogEvents()` 后、`onRoute()` 前调用；路由表加 `"/search": renderSearch`；`onRouteLeave` 调 `disposeSearchLoadMore()`。
- `core.js`：`parseRoute()` 新增 `/search` 分支，`ROUTE_TITLE` 加入；不 import search。
- `theme.js`：导出改为 `currentTheme/applyTheme/initTheme/toggleTheme`（或保留函数名但语义全站）；`app.js` 删除 `clearWikiTheme` import/调用，改为 boot `initTheme()`；`search.js` 绑定 `#theme-toggle` 调 `toggleTheme()`。
- 模块 DAG 更新：`search → base/core/stores`；`core` 不新增 view 反向依赖；`VIEW_MODULES` 加 `search`；`APP_JS_MANIFEST` 加 path；`S96` 允许边/模块计数同步。

### 7.2 搜索 API

- 作品列表：`Api.listPublishedPage({ q, types: EXPLORE_TYPES, limit })`；`p_q` → `posts_list_published` → `posts_search_match`（5 参，多词 AND）。
- 作品计数：`Api.countPublished({ q, types: EXPLORE_TYPES })`。
- 不使用 `posts_list_mine`（搜索是公开内容）；不直连 `supabase.from`；不新增 Edge/RPC/迁移。
- 错误：`maybeHandleAuthError` 只在鉴权错误时按现有口径处理；搜索失败显示本地化状态，不清空已显示的官方组。
- 速率：防抖 200ms；同一 query 的列表/计数并行；切 query 取消旧请求；面板关闭取消。

### 7.3 官方索引

- `navData()` 每次返回 `window.NAV_DATA`；`search.js` 构建 `officialIndex`，只在首次需要时执行；`navHasContent` 过滤空条目。
- 分类/条目顺序照 NAV_DATA；`source`/`kind` 缺失时用空串/默认标签，不编造。
- 不把 NAV_DATA 复制到 localStorage；不写任何索引持久化。

### 7.4 成员

- 结论不造组；不新增 `profiles` 查询、不调用 `posts_search_match` 的昵称列做成员发现；如需成员目录另立契约（隐私/RLS 需评审）。

## 8. CSS 归属与分段

- **不新增 CSS 段**，仍保持 17 段（避免 `?v` 点位从 26 变 27）：
  - `base.css`：顶栏布局/搜索触发/导航下拉/主题开关/全局 dark token/基础空态；
  - `dialog-toast.css`：搜索 dialog 面板、结果行、组标题、焦点环、移动端弹层；
  - `responsive.css`：≤1100/≤900/≤640/360 顶栏与菜单规则；
  - 组件深色适配优先语义 token，必要时在对应段加 `html[data-theme="dark"]` 规则。
- 不恢复废弃的 `.wiki-layout`/`.wiki-dir`/`210px` 栅格；搜索/导航不得使用旧的 210px 侧栏。
- CSS 段头行数/总行数若因新增规则变化，必须同步 S97 元数据（或按既有做法重写段行数并保持 17 段）。
- `--topbar-h` 在 360 两行时要通过变量/`main` padding 同步，不能用固定 64 导致内容被遮。
- 对比度：浅色/深色均检查按钮、输入、链接、焦点、徽标、禁用态；不以低对比度表达“次要”。

## 9. 版本、模块与文档同步

- `?v=113`：26 个点位——index 22（17 CSS + vendor + config + data + api + app）+ tool-run 3 + `base.js` 深链 1；全部同值。
- `assets/js/v112/` → `assets/js/v113/`（`git mv`），全部相对 import 改同目录；新增 `search.js` 后模块目录 **16 个**（main 之外 16；`APP_JS_MANIFEST` **17 项**）。
- `theme.js` 保留在模块目录；`search.js` 新增；`APP_JS_MANIFEST` = main + 16 模块；`S96-4` 的模块计数/导出断言同步。
- `index.html`/`tool-run.html` 的 version 点位、`app.js` 的 12 条 import（含 search/theme）同步；`tool-run.html` 仍只引 tool-run 资源，不注入社区壳层。
- 文档同步：`docs/contracts/app-modules.md`（模块表/DAG/§7 升版清单）、`docs/contracts/maintenance.md` §C/§D（v113、模块 16/17、静态+stub 新计数）、`community/README` 的版本/模块说明。
- 不新增数据库迁移、Edge 函数、RLS 或 secrets；`?v=113` 仅前端缓存失效。

## 10. 测试改写计划

### 10.1 静态（当前 504）

目标 **536–545**（建议实测定为 540±3）；新增/改写：

- 壳层：`#shell-search-trigger`、`Ctrl K` kbd、`#theme-toggle`、`#shell-nav`、资源/社区菜单项、竞赛/联系人不渲染、旧 `.topnav` 不残留。
- 搜索：dialog role/aria-modal/焦点陷阱/输入 16px/maxlength 60；资料本地索引（七分类+空过滤）；作品调用 `listPublishedPage`/`countPublished`（types 不含 route/site）；无成员组/无新 RPC；组序/计数/“查看全部”；`/search` 路由/q/group 规范/懒加载。
- 主题：`html[data-theme]` 全站 token；`is-wiki-dark`/`clearWikiTheme` 负向；深色默认/`dc-theme` 持久化/顶栏开关；`#/k` 纳入；实现 `theme.js` 导出更新。
- 版本：`?v=113` 26 点位；`APP_JS_MANIFEST` 17；`assets/js/v113/search.js`；S96 DAG；S97 17 段/行守恒。
- 可访问性：dropdown `aria-expanded`/menu role、Esc、焦点归位；reduced motion/对比度字符串（能静态断言的）。

### 10.2 Stub（当前 423）

目标 **460–475**（建议 465±5）；新增/改写：

- 新增：顶栏 DOM/搜索触发、Ctrl K 打开、Esc 归还焦点、资料组即时/空组、作品组防抖/seq/失败降级、组序计数、`查看全部` 深链、`/search` 页、主题全站（wiki/详情/探索/主页/管理台）、下拉 hover/键盘/360 点按/外点关。
- 改写：旧 `wiki_theme_*` 断言（不再只 wiki/不再有 `is-wiki-dark`）、旧 topnav 菜单/active、frame 路由测量（新顶栏高度/两行）、旧 `explore_focus_ring` 相关 keyboard；
- 删除：只验证旧 wiki 局部主题按钮/body class 的断言；不删除全局主题/键盘覆盖。
- 兼容回归：`#/wiki` 七分类、`#/k`/pack、`#/p` 存量 route/site 只读、`#/me` 深链、页内搜索、`?v=113` 资源 200。
- L2 触发：共享模块（core/search/theme/app）+ 顶栏/主题/路由改动；**两连绿**后交 zhao；真页面 1440/360/2550 + 真实登录抽查。

### 10.3 计数口径

- 最终静态/探针计数以实际脚本输出为准；实施卡必须报告真实 R 键、具名检查数（含 2 个汇总键的差异）；不把目标区间写成通过。
- 旧断言不得为了让新功能绿而弱化；仅删除“旧局部主题/旧主导航”确实失效的覆盖，并在实施报告列出删除项及替代项。

## 11. 验收标准（阶段 2）

1. 任意社区主壳路由（首页/探索/资源库/`#/k`/详情/公开主页/我的主页/管理台/登录/注册/搜索）顶栏一致；1440/360/2550 无横向溢出。
2. 顶栏可：打开搜索（点击/Ctrl K）；打开/关闭资源/社区菜单（hover、键盘、360 点按、外点、Esc）；切换主题；发布/账户菜单不回退。
3. 搜索面板：不登录可搜资料；输入后资料组即时、作品组防抖；组序/计数正确；键盘上下+Enter、Esc 关+焦点归还；`查看全部` 到 `/search?q=`；无成员组；无新后端。
4. `/search`：q 深链可刷新/分享；q 空提示；作品分页/错误重试；`group` 过滤；返回/离开清理请求。
5. 主题：首次默认深色；切换后全站（含 `#/k`、对话框、管理台、搜索页）立即变色；刷新保留；`#/wiki` 与 `#/k` 无阶段 1 局部 scoping 残留；light 主题可读；焦点/对比度/reduced-motion 通过。
6. 悬浮导航：资源库七分类来自 NAV_DATA；社区路由真实；竞赛/联系我们无真实内容时不渲染（或用户确认占位方案）；a11y 断言全过。
7. 版本：`?v=113` 26 点；模块目录 v113；`APP_JS_MANIFEST` 17；静态/探针两连绿；`node --check` 全绿；无 DB/Edge/tools 改动。
8. 兼容：阶段 1 的 `/wiki`/`/k`/pack、`/p` 存量只读、`/me` 深链、`dc-theme` 旧值、页内搜索不回退；无 404/循环。

## 12. 开放项（待用户/lead 裁决）

| ID | 项 | 现状/证据 | 处理建议 |
|---|---|---|---|
| O1 | 联系我们真实信息（邮箱/QQ/表单） | 全仓无真实联系方式；不得编造 | 用户提供前**不渲染**该触发；预留 `shellNavConfig` 空槽；提供后另补 a11y/隐私 |
| O2 | 竞赛资料子分类 | `data/links.js` 无竞赛标签条目；`learning-courses.description` 只提到竞赛资料，item 只有高数；T20 提案未实现 | 用户给定分类/条目后按七分类外链或新分类另议；当前不渲染触发 |
| O3 | 成员搜索组 | 无 profiles 列表/搜索 RPC；`posts_search_match` 只匹配帖子作者昵称 | 阶段 2 不造；未来另立成员目录契约（隐私/RLS 评审） |
| O4 | 作品组相关度 | 现有 RPC 只有 published/updated 排序，无 rank | 建议先按现有顺序；如需相关度，新增后端排序参数/rank 另立卡，不在本卡伪造 |
| O5 | 系统主题偏好 | 阶段 1 不读；本契约 §6.3 推荐 A | 默认 A（用户选择>深色默认）；B/C 需用户裁决后另开实现卡 |
| O6 | 竞赛/联系菜单是否显示“待补充”占位 | 无真实内容 | 建议不渲染，避免假入口；若用户要占位，用 `aria-disabled` 且不生成链接 |
| O7 | `tool-run.html` 是否纳入统一壳/主题 | 它是独立工具运行页，当前无社区顶栏 | 阶段 2 主壳只覆盖 `community/index.html`；若要覆盖独立运行页，另立卡评估 CSP/性能 |
| O8 | 搜索面板初始态 | 无历史/最近搜索存储；`NAV_DATA` 仅 4 条 | 建议空提示“输入关键词”，不做假历史/假推荐；如要最近官方可后续加 |

## 13. 实施切片（后续卡按序）

1. **壳层与版本骨架**：v113 目录/import/26 点位；index 顶栏 DOM；base.css 布局/搜索触发/主题开关；responsive 360；静态结构断言。
2. **主题全站**：theme.js 全站 API；base.css dark tokens；组件硬编码色审计；移除 `is-wiki-dark`/clearWikiTheme；静态+stub 主题回归。
3. **悬浮导航**：search.js 的 `shellNavConfig`/菜单交互；资源七分类/社区路由；竞赛/联系空槽；键盘/hover/360/外点断言。
4. **搜索面板**：search.js 本地索引/作品请求/防抖/seq/组计数/键盘/dialog；`#/search` 视图与路由；面板→页深链。
5. **回归与收尾**：旧 wiki/`#/k`/`#/p`/`/me` 兼容；静态/stub 两连绿；app-modules/maintenance/README 计数同步；版本强刷。

## 14. 风险与兼容

- **首屏/主题 race**：`#app` hidden 且 boot 先 applyTheme；不在 HTML 内联 script；检查 light/dark 首帧不闪。
- **两套搜索**：面板与页内搜索并存；`Ctrl K` 只开面板，`/` 仍页内；在输入框内不劫持；避免同一 query 双请求。
- **导航 hover 与触摸**：hover 不是唯一路径；360 使用 click；焦点/ARIA 同步；菜单不覆盖账户菜单。
- **搜索相关度预期**：作品组无 rank，必须在 UI 不宣称“按相关度”；O4 若不裁决，按现有顺序验收。
- **版本/模块**：search 新增必须同轮更新 manifest/DAG/S96/S97/26 点位；否则 S96/S97/版本检查红。
- **主题硬编码色**：仅换 root token 不足；组件审计不完整会出现黑底黑字/浅底白字；按 §6.2 清单逐项验收。
- **数据库/工具边界**：本阶段零迁移、零 Edge、零 tools 改动；`tool-run` 不纳入主壳。
- **回退**：撤销阶段 2 提交即可回到 v112/阶段 1；无 DB/schema/RLS 副作用；`dc-theme` 旧值保持兼容。
## 15. S122 搜索交互修订（2026-12-04）

- S122 交付版本为 `?v=115`，保留以下交付记录。现行模块位置见 [app-modules.md](app-modules.md) §1。
- **`#/search` 输入**：输入框 DOM 不重建；200ms 防抖后仅增量替换结果区；`history.replaceState` 同步 `q/group`（无 hashchange、不整 view 重绘）；异步 token 丢弃旧包；`compositionstart/end` 期间不重渲染；光标/选区保持。
- **group 保持**：`q/group` 可刷新/分享；从 `q=MSP&group=official` 继续编辑时 group 不丢；q 空时 group 清空。
- **菜单夹取**：打开后按 rect clamp `left >= 8px`、`max-width: calc(100vw - 16px)`；360/390 首尾项均可真实点击；桌面 hover/键盘不变。
- **Enter**：执行当前焦点控件——焦点在输入框 → 当前 active 结果；关闭按钮 → 关闭；结果项 → 打开；其他 button/a → 自身 click；异步作品回包按 `data-key` 保留仍存在的 active，不回跳第一项。
- **skip-link**：`a.skip-link[href="#main"]` 的 click/Enter 拦截为 `preventDefault()`，焦点移入当前页 `main`（`tabindex=-1`），hash 不变。
- **kind**：官方索引 hay 与评分均纳入 `kind`；`tutorial` 命中 DAP；多词 AND 保留；面板与结果页共用。
- **测试**：stub **475/475**（473 具名 + 2 元键；S122 实测 193.9s）；静态 **538/538**；真实 Edge 自测覆盖打字/IME/group/360/390/Enter/skip/kind。
- task-24 升至 `?v=115`。§7.1 中的 v113 属 S120 设计时点。

<a id="search-panel-handoff"></a>
## 16. 顶栏搜索弹层的键盘与请求生命周期（S123）

下表适用于 `Ctrl+K` 或顶栏按钮打开的弹层。独立 `#/search` 页的 URL 和输入焦点规则见 §15。实现入口为当前版本的 `search.js`，路径见[模块索引](app-modules.md)。

| 操作 | 可观察的验收结果 |
| --- | --- |
| 在弹层输入“引脚”，中文输入法仍在组词时按 Enter；确认候选词后再按普通 Enter | 候选确认交由输入法处理，期间弹层保持打开、路由保持原值。后续普通 Enter 打开当前选中的结果。 |
| 输入“引脚”后用 Tab 将实际焦点移到一条结果或操作按钮，等待作品请求刷新面板 | 同一项仍存在时，焦点跟随该项；原控件消失时焦点回输入框。在这两个位置按 Esc 均应关闭弹层并回到打开前的控件。验证 `document.activeElement` 及项目身份，列表高亮单独按 §15 验。 |
| 输入关键词后，在 200ms 防抖到期前按 Esc；等待超过 200ms，再重开搜索另一个词 | 已关闭的查询不会发出作品列表或计数请求；重新打开后新词正常搜索。若请求在关闭前已经发出，其迟到结果不得更新重开的弹层。 |

在仓库根启动本地服务（8123），运行 `node community/tests/browser_stub_probe.mjs`。该探针使用 Edge、假会话与受控接口；在输出里查 `search_panel_ime_confirm_then_open`、`search_panel_tab_focus_after_results`、`search_panel_removed_focus_falls_back`、`search_panel_cancel_pending_lookup` 四项。真实操作系统输入法的候选窗口体验仍需人工检查。历次结果见[维护日志](maintenance-log.md) S123。

<a id="unified-search"></a>

## 17. 统一搜索与资源库导航（S124）

- 顶栏是搜索入口。搜索结果页保留一个可编辑输入，进入该页时隐藏顶栏搜索按钮。Ctrl/Cmd+K 从各页打开搜索，在结果页聚焦并全选当前关键词。斜杠在编辑控件外使用同一入口。
- 从作品广场、首页和成员页发起时，成员作品排前，官方资料排后。从资源库列表或资料详情发起时，官方资料排前，成员作品排后。两组都有独立计数、空态和可用结果。资料仍即时匹配本地数据，作品仍通过现有列表与计数接口请求。
- 弹层「查看全部结果」进入双组结果页；点明确的「查看全部资料／作品」则仅展示该组。§5 的旧 `q` / `group` 深链保持有效。资源库来源使用 `first=official`，刷新、分享或继续编辑关键词时保留资料优先。结果页输入框沿用 §15 的原位更新；弹层内的实际键盘焦点和请求生命周期见 §16。
- 资源库和作品广场保留旧 q 深链的筛选及清除操作。资源库首页、七个独立分类页、资料与资料包的路由见[资源库首页与文档式分类页](wiki-rebuild.md#category-pages)。这些资源库页面从顶栏搜索时均为官方资料优先。
- 资源库下拉在库首页标「全部」，非空分类页标对应分类；空分类仅深链可达，菜单不标当前项（不伪造高亮）。资料详情与资料包通过条目所属分类标注当前区段。每个菜单最多一个当前项，项间留有间隙。悬停与键盘焦点独立于当前项的标记。箭头随 `aria-expanded` 翻转，减少动效时仍能识别开合。深色主题保留顶栏品牌图原色。资源库页眉去掉渐变框、光晕和阴影，与顶栏留出间距。

验收先在作品与资源库各用「ESP32」验证双组顺序，点「查看全部结果」后刷新并改关键词。再核对旧链接、键盘开合、输入法、异步焦点与关弹层请求。用 360、1440 和 2550 宽度检查顶栏菜单与页眉，浅色和深色都应可用。浏览器回归入口与运行环境见[维护约定 §C](maintenance.md#c-测试纪律)。

<a id="shell-nav-current"></a>

## 18. 全宽顶栏与居中正文

品牌与搜索靠左，资源库、社区、主题、发布和账户靠右。品牌沿用原图，发布控件使用加号与文字，主题控件保留可读名称与按下状态。顶栏铺满可用宽度，正文、首页分区和页脚内容共享居中的 1200px 最大内容宽。顶栏桌面边距为 `clamp(24px, 2vw, 40px)`，900px 及以下用 18px。阅读段落和账户表单可以在此框内限宽。640px 及以下将搜索入口排至第二行，搜索结果页沿用单行顶栏。

「资源库」使用 `search.js` 的 `buildShellNav` 构建四个链接，首项「全部」通往全部资源，其后为官方数据中的非空分类（当前三个：官方工具/硬件元器件/学习课程）。S132 起覆盖本行旧描述（原八个链接、七个分类）；空分类不出菜单项，直接 hash 仍可进入空态。鼠标移入按钮立即显示菜单，越过按钮和菜单间的间隙时可继续选择；移出且焦点也在菜单组件外时延迟 200ms 关闭。悬停展开后首次点按保持展开，再点关闭。触屏首次点按展开，再点收起。键盘 Enter、空格、向下键展开并聚焦第一项，上下键、Home 和 End 可换项，Esc 归还触发按钮焦点，Tab 退出组件。

「社区」是链接到 `#/explore` 的原生导航，在作品广场标记 `aria-current="page"`，在作品详情标记 `location`。成员主页和入社申请由账户菜单按登录及审批状态提供，注册与状态页保留原路由。维护导航当前项时检查 `core.js` 的 `renderNav`；视觉变更以 [maintenance §C.5–C.6](maintenance.md) 为准。

本地复测用 1440 和 2550 宽度核对顶栏边距、正文 1200px 内容宽和两侧留白；360 宽度检查两行布局与控件命中。分别用鼠标悬停、触屏点按和键盘打开资源菜单，再通过社区直链与账户菜单核对各入口。结果见[维护日志](maintenance-log.md) S128、S130。
