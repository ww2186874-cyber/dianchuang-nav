# 电创导航 · 前端模块契约（app.js 拆分）

> 版本：**v1.29（2026-12-05，S152 T55 密码重置前端链路，`?v=132`）**　适用代码：`community/assets/app.js`（main）+ `community/assets/js/v132/` 下 16 个模块 + `community/assets/css/` 下 17 段样式（§7.1）
> 本文件是前端模块结构的**并行契约**：依赖方向、state 归属、路由注入协议、共享 UI 签名冻结、DOM id 归属、版本协议、样式归属与共享段单写者规则、测试归属。
> 规格（功能/数据/权限）仍以 [member-community-spec.md](member-community-spec.md) 为准；维护纪律见 [maintenance.md](maintenance.md)（版本号见 §D，测试入口见 §C）。

拆分背景：S96 的 R1–R14 把原先单文件 `community/assets/app.js`（约 304KB）拆成 1 个入口 + 16 个模块（S120 当前：S96 初拆后由 S110/S113/S117/S120 依次增 `row`/`markdown`/`theme`/`search`；`git log f334fc0^..d7a85ae` 可逆向逐轮回滚）。拆分**只搬不改**：语句与注释文本保持不变，仅去掉原 IIFE 两格缩进；本轮起修改前端必须遵守下面的归属与依赖规则。当前 main 为 **161 行 / 6,714 B**（S96 R14 终态 163 行；S113 新增 markdown 由 detail 直接 import，main 不增行；S135 升版仅改 import 路径与头注释，行数不变）。

---


**S100 增补**：`report-post`（详情页 `railCard` 内「举报内容」按钮，`detail.js` 创建并绑定 `openReportDialog('post', …)`）；管理台举报/申诉列表的 `admin-report-row` / `data-report-id` / `data-status` / `data-kind` 为 S100 新增的结构类（非 id）。
## 1. 模块清单

当前 **16 个模块**（`assets/js/v132/`）；`APP_JS_MANIFEST` 含 main 共 **17 项**。模块清单以本表为准，计数不写进标题（避免锚点随数量变化）。

| 模块 | 文件 | 定位 | 主要导出（节选） |
| --- | --- | --- | --- |
| main | `assets/app.js` | 唯一入口：启动、路由表装配、钩子注入、鉴权事件、全局兜底监听；不含任何视图函数 | `boot`（内部）/`setRouteTable`/`setHooks`/`handleAuthEvent` |
| base | `assets/js/v132/base.js` | 常量表 + 纯 DOM/格式化助手 + 共享 UI 组件 + 加载更多控制器（**无依赖叶子**） | `el`/`clear`/`card`/`heading`/`svgIcon`/`emptyBlock`/`badge`/`typeBadge`/`commentCountChip`/`safeLink`/`fmtDate`/`fmtBytes`/`EXPLORE_TYPES`/`createLoadMoreController`/`AUTO_PAGE_CAP` |
| row | `assets/js/v132/row.js` | **资源库官方条目行（S117；S131 增 `preview` 只读模式）**：纯展示叶子，只依赖 base；不发请求/不读状态/不碰路由；`kind` 徽标/精选/出处；`preview:true` 时标题为纯文本、无条目链接 | `resourceRow`/`rowMetaLine`/`rowTags`/`rowKindLabel`/`resourceNote` |
| markdown | `assets/js/v132/markdown.js` | **富文本子集渲染与客户端校验（S113 渲染 / S114 校验）**：只依赖 base（DAG：detail/publish→markdown→base）；禁 innerHTML，文本一律 createTextNode；插图 src 仅来自调用方注入回调；`checkMarkdown` 与 Edge/DB 同规则（颜色开闭同 token、围栏计入块预算） | `renderMarkdown`/`plainSummary`/`checkMarkdown`/`markdownDetailsBytes`/`isMarkdownHttps`/`MD_LIMITS` |
| upload | `assets/js/v132/upload.js` | 上传校验/压缩/直传/签名/头像节点/在途上传表 | `hasActiveUploads`/`validateUploadFile`/`uploadOneFile`/`imageUrlFor`/`avatarNode` |
| stores | `assets/js/v132/stores.js` | explore 缓存/seed/滚动记忆、`data/links.js` 读取与失效 | `exploreCache`/`getExploreSeed`/`noteExploreRouteChange`/`invalidateExplore`/`invalidateWiki`/`navData` |
| core | `assets/js/v132/core.js` | toast/表单字段/导航/会话/**state 单例**/对话框/路由/guard；**不 import 任何视图** | `state`/`Api`/`viewEl`/`navigate`/`onRoute`/`setRouteTable`/`setHooks`/`openDialog`/`maybeHandleAuthError` |
| account | `assets/js/v132/account.js` | 首页、登录、注册并申请、本人状态页；`accountState` 私有态 | `renderHome`/`renderLogin`/`renderRegister`/`renderStatus`/`resetAccountState` |
| explore | `assets/js/v132/explore.js` | 探索页取数/卡片/筛选/换一批/滚动记忆/加载更多（S106 接控制器：哨兵自动 + 按钮兜底） | `renderExplore`/`exploreParams`/`loadMoreExplore`/`disposeExploreLoadMore` |
| wiki | `assets/js/v132/wiki.js` | [资源库首页与分类内阅读](wiki-rebuild.md#category-pages)（S131 首页仅非空分类卡，整卡单一入口）、最近更新、`#/k` 官方详情与资料包深链 | `renderWiki`/`renderWikiDoc` |
| theme | `assets/js/v132/theme.js` | 阶段 2 全站主题：`html[data-theme=dark|light]`、深色默认 + `dc-theme` 持久化；不读系统偏好 | `currentTheme`/`applyTheme`/`initTheme`/`toggleTheme` |
| search | `assets/js/v132/search.js` | 阶段 2 全站壳层搜索与 `/search` 视图：资料本地 NAV_DATA、作品复用 list/count RPC、按来源排列两组；S132 起资源菜单只列非空分类、首项「全部」；现行交互见[统一搜索](shell-search.md#unified-search) | `initShell`/`renderSearch`/`disposeSearchLoadMore` |
| media | `assets/js/v132/media.js` | 图集/lightbox/只读附件/下载/头像编辑器；`galleryState` 私有态（S113 补 ids / roving 键盘 / 重签 / 合并灯箱回调） | `openLightbox`/`attachmentReadonlyList`/`downloadAttachment`/`avatarEditor`/`postGallery` |
| detail | `assets/js/v132/detail.js` | 内容详情与路线详情、评论、工具深链跳转；S113 正文走 markdown 渲染器、图集置顶、rail 附件下载列表、图片重签 | `renderPost`/`redirectToToolRun`/`renderTypeDetail` |
| profile | `assets/js/v132/profile.js` | 公开主页、我的主页、资料编辑 dialog；owner 发布/撤回/删除入口；owner 内容区「作品 / 我的评论」切换（评论键集分页），公开主页仅作品；资源分享已停用 | `renderUser`/`renderMe`/`renderProfileEdit`/`openProfileDialog`/`disposeProfileLoadMore` |
| publish | `assets/js/v132/publish.js` | 图片/附件入口、内容表单（S114 Markdown 工具栏 / 实时预览 / 结构校验 / 预算计数与超限行号定位）、新建/编辑页；route/site 作者入口已停用 | `renderMeNew`/`renderMeEdit`/`contentForm` |
| admin | `assets/js/v132/admin.js` | 管理台：看板计数、账号审批、账号生命周期（停用/启用/删除，原因必填/强确认）、重置密码（一次性链接，关闭即清）、内容管理、举报/申诉、审计日志、存储管理（统计/成员/附件列表+删除）、自定义下拉、管理对话框；`adminState` 私有态 | `renderAdmin`/`loadAdminAccounts`/`loadAdminContent`/`resetAdminState` |

合计 16 个模块（导出名由 S96-4 去重断言）。

---

## 2. state 归属（谁写、谁读）

**唯一跨模块单例**：`core.state`（S96-4 断言全仓只有 core 导出 `state`）。其余状态一律**模块私有**，经该模块导出的函数读写。

| 归属 | 字段 | 写入口（唯一） | 读方 |
| --- | --- | --- | --- |
| `core.state`（9） | `session`、`user` | `setSession(sess)` | 全模块 |
| | `profile` | `setProfile(p)` | 全模块 |
| | `profileStatusHint` | `setProfileStatusHint(s)` | 顶栏/请求层 |
| | `pendingRoute` | `setPendingRoute(r)` | 登录后回跳 |
| | `loginNotice` | `setLoginNotice(t)` | 登录页 |
| | `loggingOut` | core 内部（`doLogout`/`finishLogout`） | 鉴权事件 |
| | `route`、`routeParams` | `core.onRoute()`（内部写） | 全模块 |
| 登出/换号重置 | —— | `resetAuthScopedState()`（内部调 `hooks.onAuthReset`） | main |
| `accountState`（3，account 私有） | `draftApply`、`loginEmail`、`registerError` | 仅 `account.js` 写 | 仅 account |
| `adminState`（7，admin 私有） | `tab`、`counts`、`accounts`、`content`、`reports`、`audit`、`storage` | 仅 `admin.js` 写 | 仅 admin |
| stores 缓存（4） | `exploreCache`、`exploreSeed`、`exploreScroll`、`explorePrevHash` | 仅 `stores.js` 通过导出函数写（`getExploreSeed`/`bumpExploreSeed`/`noteExploreRouteChange`/`setExplorePrevHash`/`takeExploreScroll`/`invalidateExplore`/`invalidateWiki`） | explore/profile |
| `media.galleryState`（`index`+`urls`，私有） | —— | 仅 `media.js` 写 | 仅 media |
| `explore` 控制器（私有，S106） | `exploreLoadMore`（当前加载更多控制器实例）、`exploreMoreWaiters`（在途请求排队回调） | 仅 `explore.js` 写（`renderExplore`/`paint`/`loadMoreExplore`/`disposeExploreLoadMore`） | 仅 explore；main 只调 `disposeExploreLoadMore()` |
| `profile` 控制器（私有，S107；S117 作品，S146 评论） | `profileWorksMore`（作品面板加载更多实例）、`profileCommentsMore`（我的评论加载更多实例）、`commentsState`（评论行/游标/末页/加载中，模块私有） | 仅 `profile.js` 写（`renderMain`/`loadComments`/`loadMoreComments`/`disposeProfileLoadMore`） | 仅 profile；main 只调 `disposeProfileLoadMore()` |
| `search` 控制器（私有，S120） | `pageController`（/search 作品懒加载实例）、`officialIndex`/`worksCache`（资料索引/作品查询缓存）、`searchSeq`/`activeOption`（请求防乱序/键盘游标） | 仅 `search.js` 写（`initShell`/`renderSearch`/`disposeSearchLoadMore`） | 仅 search；main 只调 `disposeSearchLoadMore()` |
| 历史注记：S117 已移除 | 成员资源分享分页与 wiki 成员分页控制器 | 现行分页：explore、profile 作品、search 作品 | — |

**硬规则**

1. 非 core 模块**不得**写 `state.*`（读可以）。R4/R5/R14 三次踩坑都源于此：ESM 的 import 绑定只读，跨模块重赋值会在运行时抛 `TypeError`（`lastFocused` 崩过管理台批准/批量/隐藏/删除；`exploreSeed`/`galleryState` 先后改名为私有 + 存取函数）。
2. 生命周期重置只走两个钩子：登出/换号 → `hooks.onAuthReset → resetAdminState + resetAccountState`；离开管理路由 → `hooks.onRouteLeave → clearAdminDetailCache`。
3. 瞬时错误态（`accountState.registerError`）**在渲染一次后由所属模块消费**（见 §4.3），不靠「每轮路由清空」——每轮清会让「注册成功但申请失败」的提示永不出现（S96 实测，见 §4.3）。

---

## 3. import DAG（允许边白名单）

```text
base   → ∅（无依赖叶子）
row    → base（资源行组件；不得 import core/stores/upload/media）
markdown → base（渲染 + 客户端校验叶子）
upload → base
stores → ∅
core   → base, upload, stores
account→ base, core
explore→ base, upload, stores, core
wiki   → base, stores, core, row, theme
search → base, core, stores, row, theme
theme  → ∅
media  → base, upload, core
detail → base, upload, stores, core, media, markdown
profile→ base, upload, stores, core, media, row
publish→ base, upload, stores, core, media, markdown
admin  → base, upload, stores, core
main   → base, upload, core, account, explore, wiki, theme, search, detail, profile, publish, admin
```

- **无环**（S96-1 断言），`base` 必须是叶子（`edges["base"] == ∅`）。
- `markdown` 是 S113 引入的渲染叶子，S114 起由 `detail`（详情正文/图集插图渲染）与 `publish`（编辑器实时预览 + 发布前结构/预算校验）共同使用；两处都只 import 同目录 `./markdown.js`。
- **禁止**：视图模块互相 import（view→view）、`core` import 任何视图（core→view，R5 用路由表 + 钩子注入消环）、任何模块 import `main`、动态 `import()`、相对 import 跨版本目录（模块之间一律 `./<name>.js`）。
- `stores` 在白名单里允许 `base`（超集），实测当前**没有** import 任何模块——若将来需要用 `base` 的常量，不必改白名单。
- 主协调任务书里写的「main→全部」是口语化说法；**实测 main 直接 import 12 个模块**（base/upload/core + 9 个视图模块），不经 `stores`/`media`（它们只被视图模块使用）。以本表为准。
- 顶层副作用**只在 main**（S96-5 断言：非 main 模块不许出现顶层 `document.addEventListener` / `window.addEventListener` / `new MutationObserver`；`boot()`、`setRouteTable({`、`setHooks({`、`unhandledrejection`、`beforeunload` 只在 main）。

---

## 4. 路由注入协议

### 4.1 路由表（15 条，`setRouteTable`）

| 路由 | 渲染函数 | 模块 |
| --- | --- | --- |
| `/` | `renderHome` | account |
| `/login` | `renderLogin` | account |
| `/register` | `renderRegister` | account |
| `/status` | `renderStatus` | account |
| `/admin` | `renderAdmin` | admin |
| `/explore` | `renderExplore` | explore |
| `/wiki` | `renderWiki` | wiki |
| `/search` | `renderSearch` | search |
| `/k` | `renderWikiDoc` | wiki |
| `/p` | `renderPost` | detail |
| `/tool` | `redirectToToolRun` | detail |
| `/u` | `renderUser` | profile |
| `/me` | `renderMe` | profile |
| `/me/new` | `renderMeNew` | publish |
| `/me/edit` | `renderMeEdit` | publish |
| `/me/profile` | `renderProfileEdit` | profile |

未登记的路由回落 `routeTable["/"]`。旧深链（`#/browse/<type>`、`#/featured`）由 `core.parseRoute()` 先归一化再 `history.replaceState`，不新增路由项。**本表是路由权威**：spec §4.3 第 1 条列的是早期草稿（含已不存在的 `#/feed`、`#/me` 旧语义），以本表 + `app.js` 的 `setRouteTable` 为准。

### 4.2 钩子（**只有 2 个**，`setHooks`）

| 钩子 | 调用点 | 参数 | 用途 |
| --- | --- | --- | --- |
| `onRouteLeave(toRoute)` | `core.onRoute()` 第 6 步 | **目标**路由（不是来源路由；命名有歧义，按此口径理解） | 离开视图收尾：非 `/admin` 目标时 `clearAdminDetailCache()`；再调 explore/profile/search 的 `dispose*LoadMore()`（S106/S107/S120；S117 后 wiki 无成员分页，断开加载更多 observer、移除哨兵，防泄漏） |
| `onAuthReset()` | `finishLogout()`、`resetAuthScopedState()` | — | 登出/换号重置：`resetAdminState()` + `resetAccountState()` |

`core.onRoute()` 的执行顺序（改路由相关代码前按此顺序核对）：

1. `abortActiveUploads()`（中止在途上传，XHR abort）
2. `noteExploreRouteChange(location.hash)`（记录探索滚动位置）
3. `state.route = parseRoute()`（含 `?redirect=` 归一化）
4. 从其他页进入 `/explore` → `invalidateExplore()`
5. 旧深链归一化（`history.replaceState` + `setExplorePrevHash`）
6. `hooks.onRouteLeave(state.route)`
7. `renderNav()`
8. `document.title = ROUTE_TITLE[route]`
9. `clear(viewEl)`
10. `routeTable[route]()`（视图渲染，可能异步，需自行校验 `state.route` 未被切走）

### 4.3 已删除的死钩子：`onRouteReset`（S96 处置记录）

R6 把 `accountState.registerError` 的清理从 app.js 挪进 `hooks.onRouteReset`，但 **core 从未调用它**——死钩子存在了 9 轮。S96 实测与处置：

- **证据 A（死）**：全仓 `grep onRouteReset` 只命中 `app.js` 注入与 `core.js` 注释；`core.js` 里 `hooks.` 的调用点只有 `onAuthReset`（2 处）与 `onRouteLeave`（1 处）。
- **证据 B（接通即可观察到的退步）**：临时把 `hooks.onRouteReset()` 接到 `onRoute()` 渲染前（实验后已还原），`account_apply_error_once_probe` 显示「注册成功但申请失败」的错误块**永不出现**（`first.errorBox=false`）——因为失败路径 `navigate("/register")` 与渲染在同一轮路由里，逐轮清会把刚设置的错误立刻抹掉。
- **证据 C（不清理的残留）**：不接通时同一条错误会跨视图残留（`#/register → #/status → #/register` 后错误块仍在）。
- **处置**：删除死钩子（`app.js` 注入、`account.clearRegisterError` 导出、`core.js` 注释同步为 2 钩子）；`registerError` 改由 account 在**渲染一次后消费**（`renderRegisterLoggedIn` 渲染错误块后置 `null`）。回归：新增 `account_apply_error_once_probe`（错误显示一次、离开再回来不重复、`account-apply` 只提交一次）。

---

## 5. 共享 UI 签名冻结清单（base.js）

> **S112 追平冻结（upload.js/media.js，S113 执行时保持）**：
> - `upload.js#imageUrlFor(attachmentId)` **签名冻结**（现有调用点不破）；新增可选导出 `refreshImageUrl(attachmentId)`（跳过缓存强制重签一次，失败返回空串），用于详情页图片/灯箱的 TTL 重签（rich-detail.md §5.4）。
> - `media.js#postGallery(ids, title)` 组件**签名冻结**：S113 只改**挂载点**（正文之前）与尺寸口径，不改组件参数；`openLightbox(urls, startIndex, title)` 保持，灯箱内「重签当前张」由调用方在打开前完成。
> - 图集/正文插图共用 `upload.js` 的 `imageUrlCache`；`galleryState` 允许补 `ids` 字段（只增不改语义）。

下列导出被 3 个以上模块共用，**改签名（参数/返回/语义）必须双确认**（lead + 用户），并跑完整回归（§9 全部入口）：

| 导出 | 当前签名 | 说明 |
| --- | --- | --- |
| `el(tag, attrs, children)` | `(string, object?, Node|Node[]|string?) => Element` | 全站唯一 DOM 组装入口；`attrs` 支持 `class`/`dataset`/`onclick`/`hidden`/布尔与 null 省略 |
| `clear(node)` | `(Node) => void` | 清空子节点 |
| `card(children)` | `(Node|Node[]) => Element` | `.card` 容器 |
| `heading(tag, text)` | `(string, string) => Element` | 带 `tabindex=-1` + `data-autofocus` 的标题（`focusHeading` 依赖） |
| `svgIcon(name, size)` | `(string, number?) => SVGElement` | `ICON_PATHS` 图标集 |
| `emptyBlock(o)` | `({icon,title,text,actions}) => Element` | 空态块（管理台/主页/资源库共用） |
| `badge(status)` | `(string) => Element` | 账号/内容状态徽章 |
| `typeBadge(type)` | `(string) => Element` | 内容类型徽章 |
| `commentCountChip(row)` | `(row) => Element` | 列表评论数（读归一化 `comment_count`） |
| `safeLink(url, label)` | `(string, string) => Element` | `https://` 白名单外链（`noopener noreferrer nofollow`） |
| `isHttps(u)` | `(string) => boolean` | 外链校验 |
| `fmtDate`/`fmtRelativeDate`/`absDateLabel`/`fmtBytes` | `(iso|number) => string` | 全局文案格式（口径变更影响全站） |

附：`appendChildren`/`pageShell`/`cloneTemplate`/`postRow`/`tagChips`/`renderDetailsBlock` 等也在 base 且被多模块使用，改语义同样需全回归，但不属于「签名冻结」的最小集。

### 5.1 加载更多控制器（S106，base 导出）

`createLoadMoreController(o)` 是列表「加载更多」的共享骨架，**S107 起接入；S117 后为两条路径，S120 起 /search 作品组接入，S146 起成员主页我的评论接入，现行四条路径**（探索 / 成员主页作品 / 搜索页作品 / 成员主页我的评论；成员资源分享与 wiki 成员分页已移除），仍**不列入 §5 冻结清单**（签名已跨 3 个模块使用，改签名按 §5 双确认 + 全回归）。

- 入参：`{ host（必需，容器）, rowTag/rowClass（more 行标签与类名）, label, loadingLabel, retryLabel, hasMore()（必需，末页判断）, load(done)（必需，done(ok) 按真实请求结果） }`；返回 `{ row(), sentinel(), mount(), dispose(), snapshot() }`。
- 行为口径：
  1. **零高哨兵**（`div.load-more-sentinel[data-load-more-sentinel]`，`aria-hidden`）随 more 行一起挂进列表，**排在按钮之后**（more 行是 `.btn-row` flex + `gap`，哨兵在前会顶开按钮）；`rootMargin: 200px` 预取，哨兵「进入视口」才自动追加一页——**哨兵未移动不重复触发**（只认 IntersectionObserver 的进入记录，不做自触发链）。
  2. **单飞**：IO 回调同帧只排一次（`queueMicrotask` 合并），请求在途时任何触发都被丢弃；`mount()` 先 `disconnect()` 旧 observer，首挂延迟一帧再 `observe`（`generation` 代次防过期回调）。
  3. **失败与在途锁分离**：`load(done)` 的 `ok=false` 才进入失败态——停自动、按钮变「重试加载」且可点；失败后需手动点击或重新挂载才再自动。手动重试成功后**恢复自动并清零自动预算**（连续自动计数）。
  4. **上限**：连续自动追加满 `AUTO_PAGE_CAP = 5` 页后暂停自动，只留按钮；手动点击或重新挂载（路由切换/视图重绘）清零预算。
  5. **末页**：`hasMore() === false` → 哨兵与按钮一并移除、`disconnect()`；`dispose()` 幂等（路由离开/重绘必须先调）。
  6. **降级**：无 `IntersectionObserver` 时只留按钮（键盘/读屏/点击路径不变）；`data-load-more-state` 记录 `idle / loading / failed / paused / fallback / ended` 供测试与后续样式使用。
- 清理责任：视图重绘前由所属模块 `dispose()`；路由离开由 main 的 `onRouteLeave` 钩子调所属模块的 dispose（当前 `disposeExploreLoadMore`、`disposeProfileLoadMore` 与 `disposeSearchLoadMore`），不新增第三个钩子。

---

## 6. DOM id 归属表（30 个稳定句柄）

**判据**（可复现）：`community/index.html` 里声明的 id（20）+ JavaScript 运行时创建且被 `getElementById`/`cloneTemplate` 查找的 id（10）。**表单字段 id**（`makeField` 生成的 `email`/`reg-*`/`status-*`/`admin-*`/`cf-*` 等）供 `label for` / `aria-describedby` 与探针取值，按所属模块自理，**不入本表**。

| # | id | 来源 | 归属模块 | 创建点 → 查找点 |
| --- | --- | --- | --- | --- |
| 1 | `app` | index 骨架 | main | `index.html` → `app.js`（boot 显隐） |
| 2 | `env-gate` | index 骨架 | main | `index.html` → `core.isSecureContext` 路径 |
| 3 | `env-gate-title` | index 骨架 | main | `index.html`（闸门标题） |
| 4 | `topbar` | index 骨架 | core | `index.html` → `core.js` |
| 5 | `nav` | index 骨架 | core | `index.html` → `core.renderNav` |
| 6 | `publish-top` | index 骨架 | core | `index.html` → `core`（发布入口/`main` boot 绑定） |
| 7 | `account-wrap` | index 骨架 | core | `index.html` → `core.avatarMenu` |
| 8 | `config-banner` | index 骨架 | main | `index.html` → `main.renderConfigBanner` |
| 9 | `main` | index 骨架 | core | `index.html` → `core`（`mainEl`） |
| 10 | `view` | index 骨架 | core | `index.html` → `core`（`viewEl`，全视图根） |
| 11 | `toast` | index 骨架 | core | `index.html` → `core.toast*` |
| 12 | `dlg` | index 骨架 | core | `index.html` → `core.openDialog` |
| 13 | `tpl-home-hero` | index template 元素 | account | `index.html` → `base.cloneTemplate` |
| 14 | `tpl-home-entries` | index template 元素 | account | 同上 |
| 15 | `hero-title` | template 内容 | account | `index.html`（clone 后进 DOM） |
| 16 | `hero-community` | template 内容 | account | 同上 |
| 17 | `entries` | template 内容 | account | 同上 |
| 18 | `entries-title` | template 内容 | account | 同上 |
| 19 | `edge-fade` | template 内容 | account | `index.html`（SVG 渐变） |
| 20 | `trace-mask` | template 内容 | account | `index.html`（SVG mask） |
| 21 | `account-btn` | 运行时 | core | `core.js:182` → `profile.js:929`（资料更新后重绘头像） |
| 22 | `detail-title` | 运行时 | detail | `detail.js:248` → `detail.js:475` |
| 23 | `owner-quota-n` | 运行时 | profile | `profile.js:259` → `profile.js:263`（配额异步回填） |
| 24 | `profile-title` | 运行时 | profile | `profile.js:206` → `profile.js:814` |
| 25 | `res-share` | 运行时 | profile | `profile.js:368` → `profile.js:806` |
| 26 | `res-share-n` | 运行时 | profile | `profile.js:371` → `profile.js:778` |
| 27 | `search-input` | 运行时 | explore | `explore.js:454` → `app.js:97`（`/` 快捷键聚焦） |
| 28 | `view-latest` | 运行时 | explore | `explore.js:469` → `explore.js:532/602` |
| 29 | `view-recommended` | 运行时 | explore | `explore.js:468` → `explore.js:531/601` |
| 30 | `wiki-search` | 运行时 | wiki | `wiki.js:322` → `app.js:97` |

规则：新增 id 前先确认不会与上表重名（`getElementById` 全局唯一）；跨模块查找运行时 id 属于**隐式耦合**，改 id 必须同轮改查找点，并在 `browser_stub_probe` 补一条断言。行号为 v102 现状，仅作定位参考。

---

## 7. 版本协议（`assets/js/v<N>/`、`assets/css/` 与 `?v=N`）

- **同值**：模块目录 `assets/js/v<N>/` 的 `N` 必须等于 `community/index.html` 里 app.js 的 `?v=N`（S96-3 断言）；样式段目录 `community/assets/css/` 本身**不带版本号**，但 17 条 `<link>` 必须全部与同一个 `?v=N`（V1 断言：index 5 处 + CSS 段 17 处 + tool-run 3 处 + **reset.html 4 处** + 深链 1 处同值）。
- **升版 = 一次机械替换 + 一次强刷验证**（当前版本见[维护约定](maintenance.md) §D）：
  1. `git mv community/assets/js/v<旧> community/assets/js/v<新>`；
  2. `assets/app.js` 12 条 import 的 `./js/v<旧>/` → `./js/v<新>/`（含头部注释里的目录名；`stores`/`media` 不经 main，无 import 行）；
  3. `community/index.html` **22 处** `?v=`：17 条 CSS 段 link + `vendor` / `config` / `../data/links.js` / `assets/api.js` / `assets/app.js` 各 1 处；
  4. `community/tool-run.html` 3 处 `?v=`（tool-run.css / config / tool-run.js）；`community/reset.html` 4 处 `?v=`（vendor / config / reset.css / reset.js）；
  5. `base.js` 的 `toolRunUrl()` 深链参数 `&v=<新>`；
  6. `community/tests/static_checks.py` 的 `APP_JS_MANIFEST` 16 条模块路径 + main（共 17 项；`CSS_SEGMENTS` 17 条只在**增删或改名段**时改）；
  7. 跑 §8 全量回归；浏览器强刷（`?v=` 只解决静态资源缓存，不解决 Service Worker——项目无 SW）。
- `community/reset.html` + `assets/reset.js` 是独立页，**不入 16 模块 DAG**，不登记 `APP_JS_MANIFEST`。
- **样式分段的额外纪律**（S97 起，细节见 §7.1）：段文件只在**段内**改，禁止重排段序或跨段搬迁规则——段序 == `index.html` 的 link 序 == 级联序，是级联等价的构造性保证（S97-1/2/3/4 会红）。**段头注释**：每个文件首 2 行，第一行固定 `/* >>> 段 <n>/17 · <name> · 原 community.css L<a>–L<b>（<ln> 行，未重排） >>> */`，第二行族描述**不许出现 `*`、每行只能有一个行尾 `*/`**——族描述里拼出 `*` + `/` 会提前终止块注释，把紧随其后的规则丢给 CSS 解析器（实测：`.hero*/.float-tag` 曾让 home 段的 `.hero` 丢规则、`min-height` 计算值变 `auto`；S97-7 断言防复发）。`@font-face` 只在 base 段且路径按新层级写 `../../../assets/title-sc.ttf`（S97-5）；各段禁止 `@import`（link 即入口，S97-6）。
- 版本号统一由 [maintenance.md](maintenance.md) §D 记录当前值；**本文件不复制当前数字以外的历史**。
- 已知痕迹：`base.js`、`stores.js` 顶部保留 36 行空行（R2/R4 拆分工具按原 `app.js` 行号对齐的痕迹），无功能影响；清理属代码卫生，需与升版同轮做，不为它单独升版。

### 7.1 样式归属表（17 段 → 主属模块）

样式按原 `community.css` 的**连续行区间**切分（2026-12-02，S97），段序即级联序。归属指「谁最常改这段 / 改前应通知谁」，共享段见下方规则。

| # | 段文件 | 原行区间 | 行数 | 主属模块 | 覆盖的选择器族与备注 |
| --- | --- | --- | --- | --- | --- |
| 1 | `assets/css/base.css` | L1–453 | 453 | core（+main） | 文件头、`@font-face`、`:root` token、reset/焦点/skip-link、`.app`/`.main`/`.view`/`.container` 骨架、顶栏、页脚、通用 `.btn-`、`[data-reveal]` |
| 2 | `assets/css/home.css` | L454–687 | 234 | account（首页） | `.hero`/`.hero-visual`/`.float-tag`/`.entry`/`.works-grid`/`.work-card`；`@keyframes hero-rise`/`tag-float`/`hint-bob` |
| 3 | `assets/css/explore.css` | L688–1173 | 486 | explore | `.explore-`/`.search-`/`.filter-`/`.chip`/`.feed-`/`.card-cover`/`.author-chip`/骨架 `.sk-`、`.tool-run-`、`.media-anchor` |
| 4 | `assets/css/detail.css` | L1174–1480 | 307 | detail | `.detail-`/`.back-link`/`.dc-`/`.comments`/`.composer`；含早期 `.admin-row`/`.admin-actions`（后由 admin 段覆盖，S97-3 校验无倒序） |
| 5 | `assets/css/wiki.css` | L1481–1689 | 209 | wiki | `.wiki-`/`.directory-`/`.res-`/`.route-card`/`.tool-card`/`.site-`/`.global-group`；资料详情 `.dc-meta-line`/`.stage-`/`.pack-` |
| 6 | `assets/css/profile-base.css` | L1690–1869 | 180 | profile | `.member-head`、`.member-`（旧版）、`.p-route`/`.p-work`、`.me-`、`.profile-card`、`.content-row`、`.status-card`/`.status-chip`/`.status-list` |
| 7 | `assets/css/base-components.css` | L1870–1964 | 95 | account（共享组件） | `.page-head`/`.page-panel`/`.card`/`.pane-kicker`/`.banner`/`.badge`/`.form`/`.field`/`.form-actions`/`.form-foot` |
| 8 | `assets/css/upload-avatar.css` | L1965–2030 | 66 | publish + media（见备注） | `.attach-`（publish 附件入口）、`.avatar-edit`/`.avatar-`（media 头像编辑器）、`.profile-quota`、`.error-box`/`.empty`/`.loading`/`.spinner`（共享态） |
| 9 | `assets/css/status-apply.css` | L2031–2054 | 24 | account（入社申请） | `.status-body`/`.status-layout`/`.status-side`/`.status-main`；`@media ≤900/≤420` |
| 10 | `assets/css/admin-base.css` | L2055–2122 | 68 | admin（旧基础层） | `.kv`/`.admin-toolbar`/`.admin-count`/`.app-list`/`.app-row`/`.admin-guard`/`.tabs`/`.post-`/`.tag-` 等（v2 由 admin 段覆盖） |
| 11 | `assets/css/dialog-toast.css` | L2123–2267 | 145 | core | `.dlg`、`@supports ::-webkit-scrollbar`、`@keyframes toast-in`、`.toast`、`.env-gate`/`.gate-` |
| 12 | `assets/css/responsive.css` | L2268–2485 | 218 | **共享（全站断点）** | 全站 `@media ≥1600/≥2200/≤1599/≤1100/≤900` + `prefers-reduced-motion`；跨域，整块保留原位 |
| 13 | `assets/css/profile-overrides.css` | L2486–2567 | 82 | profile（**跨域覆盖层**） | 我的主页重排（E-23/24/25）`.me-`/`.content-preview`/`.public-preview`；`.page-card`/`.section-card` 白卡底座（影响 wiki/detail/member） |
| 14 | `assets/css/publish.css` | L2568–2887 | 320 | publish | `.publish-group`/`.publish-type`、卡片对比 `.card:hover` 组、`.feed-title` 断点、`.form-minimal`（字段/更多选项/上传区/按钮/图片入口） |
| 15 | `assets/css/media-viewer.css` | L2888–2989 | 102 | media（+detail 封面） | `.feed-media .feed-cover`、`.gallery-`、`body.lightbox-open`、`.lightbox-`、`.feed-teaser`；`@media ≤700` |
| 16 | `assets/css/member.css` | L2990–3198 | 209 | profile（成员主页 S91） | `.profile-wrap`/`.profile-header-card`/`.member-`/`.member-stats`/`.profile-tabs`/`.status-seg`/`.res-share`/`.work-grid`/`.work-row`/`.icon-btn`/`.p-empty` |
| 17 | `assets/css/admin.css` | L3199–3705 | 507 | admin（管理台 v2） | `.admin-page`/`.admin-card`/`.admin-` 全套；`@media ≤700` |

**共享段单写者协调（S97 起）**

- `responsive.css`（全站断点 + reduced-motion）与 `profile-overrides.css`（跨 wiki/detail/member 的覆盖层）是**跨域共享段**：同一时刻只允许一个执行者改，**跨域改动需 lead 协调串行**（先声明要改的断点/选择器，等上一笔落地再动），避免两个并行写手在同一段里互相覆盖级联位置。
- 判定「跨域」：改动会影响两个以上视图的观感（断点、`.page-card`/`.section-card` 底座、`.container` 内外边距等）。只改自己模块段内的规则不需要协调。
- 共享段改动后必须跑：`S97-1…7` + `browser_stub_probe` 的 `frame_360/1440/2550`（七路由正文与页脚边线、顶栏边距）+ `browser_probe`。改段序或跨段搬迁规则等同**重写样式架构**，需 lead 批准。

---

## 8. 测试归属（模块改动要跑什么）

> 本节出现的测试计数若带时点（S96/S97 等）均为**历史口径**；**现行计数以 [maintenance.md](maintenance.md) §C 为准**。

**静态入口**：`python community/tests/static_checks.py`（项数以脚本输出为准；S97 轮 442 项为历史时点口径，现行计数见 [maintenance.md](maintenance.md) §C——静态 538 项）。

| 检查族 | 覆盖 | 与模块拆分的关系 |
| --- | --- | --- |
| `APP_JS_MANIFEST`（17 项） | `assets/app.js` + 16 模块，**按依赖序**：main, base, row, markdown, upload, stores, core, account, explore, wiki, theme, search, media, detail, profile, publish, admin | `read_app_js()` 按 manifest 顺序拼接成一个字符串，历史「单文件」断言（X/N/P/S9x 等）因此继续生效；新增模块必须同时进 manifest |
| `CSS_SEGMENTS`（17 段） | `assets/css/` 下 17 段，按级联序：base, home, explore, detail, wiki, profile-base, base-components, upload-avatar, status-apply, admin-base, dialog-toast, responsive, profile-overrides, publish, media-viewer, member, admin | `read_css()` 剥掉每段首 2 行段头注释后按 link 序拼接 = 拆分前的 `community.css`，历史「单文件 CSS」断言（S89/S61/S91/frame 等）继续生效；`css_x` 已改为拼接结果 |
| H 族 | `node --check`：`assets/api.js`/`config.js`/`config.example.js` 走路径检查；16 项走 `node --check --input-type=module`（stdin） | ESM 语法门 |
| C 族（安全） | 无 `innerHTML` 拼接、CSP、本地资源引用 | 扫描范围 = `assets/api.js` + 17 段 CSS + 全 manifest |
| G 族（敏感） | 密钥/token/`eyJ` 模式、敏感注释 | 同上（CSS 段也在扫描面内） |
| S96-1..5 | import DAG 无环 + base 叶子；允许边白名单；版本目录与 `?v` 同值 + 同目录相对 import；导出名跨模块唯一 + `state` 单例只在 core + main/13 模块齐全（S96 时点口径；现行 16 模块见 §1）；顶层副作用只在 main | 拆分的结构契约本体 |
| S97-1…7 | 段清单齐（link 序 == `CSS_SEGMENTS`，单文件已退场）；行守恒（段头区间首尾相接、声明行数 == 实际行数、Σ == 原行数）；跨段重复选择器无倒序覆盖；`@media/@supports/@keyframes` 整块落单段（括号配平）；字体路径只在 base 段且按 `assets/css/` 层级；无 `@import`；段头注释不提前终止（族描述无 `*`） | 样式分段的**构造性等价**：段序 == 级联序，拆分不改任何两条规则的相对顺序 |
| A/B/D/E/F/K/L/N/P/X 等 | 功能/文案/布局/CSP/资源版本/字段口径 | 拼接口径不变，见脚本输出与各检查名 |

**浏览器探针**（都需本地 8123 静态服务；默认用 `edge_harness.mjs` 启停，`DC_DEBUG_URL` 复用已有浏览器，`DC_LOCAL_ORIGIN` 改服务地址）：

| 探针 | 作用 |
| --- | --- |
| `browser_stub_probe.mjs` | canonical 全链路（fetch stub + 假会话）：**386 条断言（S97 时点口径；现行条数见 [maintenance.md](maintenance.md) §C）**，覆盖七路由/管理台/发布/评论/布局/reduced-motion；S106 含控制器 10 条（哨兵/自动追加/单飞锁/失败停自动+重试/cap=5/手动与路由重置/末页移除/IO 不可用降级/路由 disconnect），S107 再补 13 条（三路径自动追加/搜索态分组追加/各路径失败重试/末页与路由 dispose） |
| `browser_probe.mjs` | 真页面匿名视角（1440/360/file:// 闸门/console 干净） |
| `admin_no_refetch_probe.mjs` | 管理台审批成功：静默重取（不闪骨架）、列表与看板收敛 |
| `admin_parallel_cache_probe.mjs` | 管理台取数时序（先鉴权后取数、列表与看板同拍）、详情缓存、刷新失败、guard |
| `auth_visibility_probe.mjs` | 同用户鉴权事件不重渲染；真 `SIGNED_OUT` 才重置跳登录 |
| `status_optimization_probe.mjs` | 状态页 profile/private 并行、private 失败安全 |
| `status_approved_ignores_private_probe.mjs` | approved 忽略 private 结果、跳本人主页、无申请表 |
| `account_apply_error_once_probe.mjs` | `registerError` 生命周期（显示一次、不残留、不重复提交） |

**探针 stub 面纪律**：stub 只实现模块**真实调用**的 `Api.*` 成员（逐文件核对 `admin.js`/`account.js`/`profile.js` 等），其余成员由 `Proxy` 兜底记录到 `window.__missingApi`，探针末尾断言为空——防止 Api 调用面变更后 stub 悄悄过期（S96 前 4 个探针正是这样全红的）。

---

## 9. 新增/修改模块检查单

1. **新增模块**：`assets/js/v<N>/<name>.js` → 更新 `APP_JS_MANIFEST`、S96-2 白名单、DAG 记录（本文件 §3）、必要时的 C/G/H 断言；模块内只用相对 `./<dep>.js`，不 import main，不挂顶层副作用。
2. **改 state**：字段只能放在**归属模块**里；core 只有 `state` 单例，新增字段必须同时更新 `setters` 与 `resetAuthScopedState`/`hooks.onAuthReset` 的重置路径。
3. **改路由**：只改 `app.js` 的 `setRouteTable` 与 `core.ROUTE_TITLE`；`core` 不许 import 视图；旧深链兼容写在 `core.parseRoute()`。
4. **改共享 UI**：base 的 §5 冻结清单 → 双确认 + 全量回归。
5. **改 Api 调用面**：同步 §8 的探针 stub（否则 `__missingApi` 断言让探针红）。
6. **改样式**：只改 §7.1 归属表里对应段的**段内**规则；不重排段序、不跨段搬规则；段头注释按 §7 格式（族描述无 `*`）；跨域改动（`responsive.css` / `profile-overrides.css`）按 §7.1 共享段规则由 lead 协调串行；改完跑 S97-1…7 + frame 三档 + `browser_probe`。
7. **升版**：按 §7 机械替换，跑 §8 全量回归，报告写真实输出与 exit code。

---

## 10. 已知偏差与债务指针

| 项 | 状态 | 位置 |
| --- | --- | --- |
| spec §10.3「管理 UI 本地更新」与 S83 实现相反 | **已关闭（S97）**：spec 按实现口径改写（静默重取 + 先鉴权后取数 + 刷新不清详情缓存），探针钉住 | maintenance.md G.2 T38 |
| `community/README.md` 多节口径陈旧 | **已关闭（S97）**：文件清单/版本目录/探针入口/双环境/管理台口径已同步（`?v` 历史值保留；「知识库」旧称已于 S99 统一改为「资源库」） | maintenance.md G.2 T39 |
| `onRouteReset` 死钩子 | **已删除（S96）**，见 §4.3 与归档 `maintenance-log.md` S96 行（[archive](../archive/maintenance-log-s1-s93.md)） | 本文件 §4.2/§4.3 |
| 样式分段（S97）的本地预览噪声 | 本地 `python -m http.server` 实测为 **HTTP/1.0**（`Server: SimpleHTTP/0.6`），无 keep-alive；17 条 CSS link 在浏览器每域 6 并发下要分 3 批建连，首屏样式到达比单文件慢（本机未量化）。Pages 走 HTTP/2 多路复用不受影响；不改变渲染结果，不属缺陷 | 本文件 §7、maintenance-log S98 |
| `base.js`/`stores.js` 顶部 36 行空行 | 拆分对齐痕迹，无功能影响 | 本文件 §7 |
| 探针 `admin_no_refetch_probe.mjs` / `admin_parallel_cache_probe.mjs` 的**文件名**沿用历史语义（前者已改为「静默重取」、后者已改为「先鉴权后取数」） | 内容与断言已按 S83 契约重写，文件名不改以免破坏历史报告引用 | 两个探针头部注释 |
| 历史链重建（S99 事故）后的对象引用 | 引用本文件相关轮次的提交请用**新 hash**：`ae5e7df`（S96 文档）、`b94d293`（S97 CSS 17 段）、`915cbb5`/`366df63`（S98 结构/规格）、`362f223`/`1f75d8c`（S99 代码/台账）；旧对象仅作历史引用。旧→新全表与保命 tag 见 maintenance §H.1 | maintenance.md §H.1、maintenance-log S99-勘误 |

---

