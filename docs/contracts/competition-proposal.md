# 电创导航 · 竞赛页（T20）数据模型与落地方案提案

> 状态：**提案待决策，不实现**。台账 T20 仍为「立项挂起」；本文只把选项、成本、风险与落地顺序写清，供用户拍板。
> 本轮写范围：仅本文件。未改动 `community/`、`data/links.js`、`supabase/`、根配置与 `maintenance.md`。
> 事实来源：以代码为准（`community/assets/api.js`、`data/links.js`、`community/assets/app.js`、`community/index.html`、`supabase/migrations/*`、`community/tests/*`），不写未核实的推断；无实测的行为一律标「待验证」。

---

## 1. 需求复述与边界

### 1.1 用户要的东西

竞赛页要同时承载两类内容：

| 层 | 内容 | 形态 |
| --- | --- | --- |
| 上层 | **官方竞赛日历** | 结构化：名称 / 级别 / 日期 / 赛程 / 状态生命周期 |
| 下层 | **成员经验流** | 自由文本经验：备赛、踩坑、选题、结果、复盘 |

目标信息架构：官方日历给「有哪些比赛、什么时候、到哪一步」，成员经验给「别人怎么打的」。两者在同一页上下相邻，不混成一张卡流。

### 1.2 硬约束（来自现有契约）

1. **导航与页面位置等内容就绪再挂**：T20 明文「内容就绪前不挂导航、不写代码」。本轮与后续前几步都不得提前改顶栏导航。
2. **必须复用 §C.5 全站单一版心**：新视图只能挂唯一的 `.container`，不得自建第二套外框或顶栏宽度（`maintenance.md` §C.5；`community/tests/static_checks.py` 的 FRAME1–FRAME3 会拦）。
3. **碰数据结构必须先经用户批准**（T20）。只要方案落在一个新表或一个新数据文件上，就是数据结构变更，必须先批模型再动手。
4. **`data/links.js` 结构不擅自改型**（`AGENTS.md` §2）；官方资料只认 `links.js` 一个来源。
5. **单写者 / 小步中文 commit / 不 push**（`AGENTS.md` §6）。

### 1.3 不在本提案范围

- 不改 UI 视觉稿、不做审美结论（视觉由用户人工验收）。
- 不扩附件能力：赛题/报告下载沿用现有 `attachments` 流程（已上线），不新增配额或类型。
- 不碰生产库：只用 dev `dlveuxllnuydzlpmzcqn`（`maintenance.md` §F）。

---

## 2. 现状核对（以代码为准，决定了每个选项的真实成本）

### 2.1 `posts` 表：类型约束（0004 为四种，0021 起七种）

`supabase/migrations/0004_posts.sql`：

- 列：`id uuid` / `author_id → profiles` / `type text` / `title`（4–80 字）/ `summary`（≤300）/ `details jsonb`（必须对象、`pg_column_size ≤ 8192`）/ `status` / `is_featured` / `published_at` / `created_at` / `updated_at`。
- `constraint posts_type_check check (type in ('board', 'driver', 'route', 'site'))` —— **加第五种类型必须迁移**。截至 0021，该约束已扩为七种（`board` / `driver` / `route` / `site` / `model` / `other` / `tool`，见 [member-community-spec.md](member-community-spec.md) §7.7）；「新增类型必须迁移」的结论不变。
- `status` 只有 `draft / published / hidden`，**明确禁止公开前审核状态**（无 pending/reviewing）。

`supabase/migrations/0010_rls_policies.sql`：`posts_select_published` 只判 `status='published'` + `can_read_public_content()` + 作者仍 `approved`，**不按 type 过滤**。

`supabase/migrations/0011_grants.sql`：`anon` 对 `posts` 有 11 列 `select`（含 `type`、`details`）；`authenticated` 可 `insert (author_id,type,title,summary,details,status)`、`update (title,summary,details)`；无 `DELETE`。

结论：**新增 posts 类型不需要改任何 anon 授权，也不需要改 RLS**；已发布的新类型行会立刻对匿名可读。

### 2.2 `details` 键级白名单在数据库，不在 Edge

`supabase/migrations/0014_content_workflows.sql`：`public._content_details_valid(p_type text, p_details jsonb)` 按 type 逐键校验，publish / update-published 两个事务 RPC 都会调用它；该函数已 `revoke` 给 `public`/`anon`/`authenticated`/`service_role`，只供 `SECURITY DEFINER` 内部使用。

`supabase/functions/post-mutation/index.ts` 是薄层：只做 JWT、输入、限流、CORS，然后 `dbRpc("post_mutation", …)`。`post-update-published` 同理。

结论：**新增 posts 类型 = 一条数据库迁移（改 `posts_type_check` + `create or replace _content_details_valid`）**，`supabase/functions/_shared/**` 一个字都不用改 —— 因此**不触发** `maintenance.md` §B 的「改共享代码 → 逐函数全量重部署」纪律。这是被 §B 教训放大过的一项成本，必须写进对比。

### 2.3 前端把「四类型」写死在多处

`community/assets/app.js`：

| 位置 | 作用 | 新增类型时 |
| --- | --- | --- |
| `CONTENT_TYPES` / `TYPE_LABEL` | 路由合法性 + 详情页类型名 | 加一项 |
| `EXPLORE_TYPES` / `FEED_TYPE_LABEL` | 作品页只收 board/driver | 决定新类型是否入作品页 |
| `PUBLISH_GROUPS` / `PUBLISH_TYPE_META` | 发布弹窗两组四按钮 | 加按钮或加一组 |
| `contentForm(type, …)` | 逐类型表单 + `validate()`（键白名单前端镜像） | 加一个分支 |
| `renderTypeDetail` / `renderDetailsBlock` | 详情页与预览的字段渲染 | 加一个分支 |
| `detailBackHref` / `detailBackLabel` | 详情返回链（`route/site` → 资源库，其余 → 作品页） | 加类型分支，否则经验详情会返回作品页 |
| `parseRoute` / `ROUTE_TITLE` | 路由表与 `document.title` | 加路由 |

`community/assets/api.js`：`listPublished(opts)` 已支持 `opts.type`；`POST_LIST_COLS` 不需要动（**无 cover 列**，见 T18——经验卡同样只能用占位锚点）。`createDraft` / `updateDraft` / `getPost` / `listComments` / 附件 / `admin-moderate` **全部通用**。

结论：成员经验复用度很高，代价集中在「表单 + 详情渲染 + 返回链 + 发布分组」四处前端分支。

### 2.4 `links.js` 的形状与边界

`data/links.js`：`site` + `categories[]`（`id/icon/name/description/empty/items[]`），条目字段为 `id/title/summary/url/urlLabel/pack[]/allUrl/size/format/source/extractCode/expiry/tags/updated/links[]`。没有日期区间、级别、赛程、状态生命周期这类字段；`docs` 分类描述里已提到「赛事与实验室资料」，说明**赛事资料**本就该以资料条目形式进 `docs`，但**日历**不是资料条目。

消费者：`app.js` 的 `navItemsOf` / `navFind` / `resolveOfficialUrl` / `wikiOfficialItems("docs"|"tools"|"heritage")`、资源库 `#/k/<id>` 详情、`resourceNote`（按 `pack`/`size`/`format` 生成副行）。

### 2.5 版本号与断言：新增资源会牵动既有规则

- `maintenance.md` §D：社区资源 **`?v=37`，六处同值**（`community.css` + `vendor` + `config` + `data/links.js` + `api.js` + `app.js`）。任何 CSS/JS/数据变化都要六处 +1 并强刷验证。
- **新增一个数据文件 = 第七处 `?v`**：需要同步修改 §D 的「六处」表述，属框架条款变更，必须显式批准后才能做。
- `community/tests/static_checks.py` 里 `N5` 与 `P1` 断言顶栏 `html.count('data-nav="') == 3` 且三个锚点文本精确匹配 —— **挂导航必须同步改这两条断言**，否则 CI 红。
- `community/tests/browser_stub_probe.mjs` 的 `frameSelectors`（7 路由 × 360/1440/2550）是 §C.5 的回归口径，新视图**必须加进去**；stub 数据是探针内 `fetch` 垫片里的 `posts` 数组，新类型需要补一条 fixture。
- CSP：`script-src 'self'`，新增本地数据脚本可行；不允许 inline script/style。

---

## 3. 三个数据模型选项

> 说明：A / B 的「成员经验 = 复用 `posts` 新类型」是共同部分，差异只在**官方赛事结构化数据存哪**；C 是另一种整体思路。

### 3.1 共同部分：成员经验（posts 新类型）

三者都建议同一套：`posts.type` 新增一个类型（暂定 `compete`），结构化字段塞 `details`（白名单由 DB 校验，≤8KiB）：

```jsonc
// details 草案（键名待定，须与 0014 的 _content_details_valid 分支一致）
{
  "competition_id": "ti-cup-2026",   // 关联官方赛事 id；可空 = 未关联
  "result": "省赛一等奖",              // ≤40 字，可空
  "role": "硬件 / 电源",               // ≤20 字，可空
  "team_size": 3,                     // 1–20，可空
  "highlights": ["选题拆解", "调试顺序"], // string[]，1–10 条 × ≤60 字
  "lessons": "复盘正文，≤300 字",        // 与 summary 分工：summary 进列表，lessons 进详情
  "repo_url": "https://…",            // 仅 https，可空
  "tags": ["电赛", "电源"]              // ≤8 × ≤20
}
```

所需改动（本项对 A/B/C 都一样）：

1. 新迁移（编号按现有 `0001–0015` 顺延，草案名 `0016_competition_type.sql`）：`drop constraint posts_type_check` → 重建含新类型；`create or replace function public._content_details_valid(...)` 增加该类型分支（`CREATE OR REPLACE` 保留既有 ACL，不改授权；仍需复跑 `supabase/tests/001–004`）。
2. 前端四处分支（§2.3 表格），`api.js` 不动。
3. 详情返回链：`detailBackHref("compete")` 回竞赛页而非作品页。

**降级变体（V0，成本最低，可先不批）**：不新增类型，成员经验用现有 `board`/`driver` 承载 + `tags` 打「电赛」，竞赛页只做「按标签筛出来的作品流」。代价：语义混乱（详情页徽章写「板卡/驱动」）、无 `competition_id` 关联、无法把经验与官方赛事对上。适合「先上页面、后补类型」的过渡，不建议长期。

### 3.2 A：新建 Supabase 表（官方赛事）+ posts 新类型

```sql
-- 草案：0016_competitions.sql（命名与字段待批）
create table public.competitions (
  id            text primary key,                       -- 稳定 slug，与深链 #/compete/<id> 一致
  name          text not null check (char_length(name) between 2 and 80),
  level         text not null check (level in ('national','provincial','school','association')),
  organizer     text,
  official_url  text,                                   -- 仅 https
  season        text,                                   -- 如 "2026"
  signup_start  date, signup_end  date,
  start_date    date, end_date    date,
  schedule      jsonb not null default '[]'::jsonb,     -- [{phase,start,end,note}]，≤8KiB
  status_override text check (status_override in ('upcoming','open','running','ended')),
  tags          text[] not null default '{}',
  status        text not null default 'published' check (status in ('draft','published','archived')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint competitions_schedule_array check (jsonb_typeof(schedule) = 'array')
);
alter table public.competitions enable row level security;
grant select (id,name,level,organizer,official_url,season,signup_start,signup_end,
              start_date,end_date,schedule,status_override,tags,status,created_at,updated_at)
  on public.competitions to anon, authenticated;
create policy competitions_select_published on public.competitions
  for select to anon, authenticated using (status = 'published');
```

| 维度 | 评估 |
| --- | --- |
| anon 读授权 / 迁移成本 | **最高**：新表 + RLS + 列级 `grant`，一条正向迁移；回退要写反向迁移（`drop table` 丢数据，或 `drop policy`+`revoke` 保数据）。仍受 T20「先批后动」约束。 |
| Edge `_shared` 内联纪律 | **写路径是空白**：现有管理台只有账号审批与内容隐藏/精选，没有「编辑官方赛事」。要可维护就得新增 Edge（如 `competition-admin`）—— 新函数会把当前 `_shared` 内联一份，部署一次；只要**不改** `_shared`，就不触发 §B 全量重部署。若不建 Edge，维护只能靠 Studio/SQL 手改，而 §F 只允许碰 dev，prod 数据无正当通道。 |
| 维护者操作成本 | **高**：要么有人会开控制台写 SQL，要么先做一套管理 UI（明显超出 T20 原始范围）。赛事一年也就几条，用管理台/数据库改静态内容不划算。 |
| 离线 / 静态可用性 | 差：官方日历依赖 Supabase 可达。S29 已记录 `/rest/v1/posts` 会在浏览器端长时间 pending，须靠 15s 超时兜底；超时后页面是**错误态**而不是「这次先看日历」。 |
| 与现有发布/编辑/详情/返回链复用 | 经验流沿用（§3.1）；**官方日历无任何现成复用**：要新路由、新查询、新渲染、新返回链。 |
| 后续扩展 | 最好：将来要做「报名提醒 / 成员报名 / 与经验强关联 / 统计」，只有真表能承载。 |

### 3.3 B：新静态数据文件（官方赛事）+ posts 新类型

```js
// data/competitions.js —— 与 links.js 同风格的纯数据脚本，只读
window.COMPETITIONS_DATA = {
  competitions: [
    {
      id: "ti-cup-2026",                    // 稳定 id，深链 #/compete/<id>
      name: "TI 杯 2026 电子设计竞赛",        // 必填
      level: "national",                    // national | provincial | school | association
      organizer: "教育部高等教育司",           // 可空
      official_url: "https://…",             // 仅 https，可空
      season: "2026",
      dates: { signup_start: "2026-03-01", signup_end: "2026-04-10",
               start: "2026-08-01", end: "2026-08-04" },
      schedule: [                            // 赛程阶段（顺序即展示顺序）
        { phase: "报名",  start: "2026-03-01", end: "2026-04-10", note: "" },
        { phase: "校赛",  start: "2026-05-10", end: "2026-05-12" },
        { phase: "国赛",  start: "2026-08-01", end: "2026-08-04" }
      ],
      status_override: "",                   // upcoming|open|running|ended；留空按日期派生
      tags: ["电赛", "TI"],
      updated: "YYYY-MM-DD"
    }
  ]
};
```

状态生命周期用**派生**而不是存储：`status_override` 优先，否则按日期算（now < signup_start → `upcoming`；signup 窗口内 → `open`；start..end → `running`；now > end → `ended`；日期缺失 → `unknown`，不猜）。这样不需要 cron、不需要迁移、跨年后自动翻转，且「已结束」不会因为没人改数据而卡在「报名中」。

| 维度 | 评估 |
| --- | --- |
| anon 读授权 / 迁移成本 | **零**：不建表、不动 RLS、不动授权、不写迁移。代价是必须把 `?v` 从「六处」扩成「七处」（§2.5），属框架条款修改，需显式批准。 |
| Edge `_shared` 内联纪律 | **无影响**。 |
| 维护者操作成本 | **中**：改一个 JS 对象 + 中文 commit（或 PR）+ 六/七处 `?v` +1 + 强刷验证 —— 与现在维护 `links.js` 完全同一套纪律，团队已在做。缺点：维护者必须能提交（或找人代提交）。 |
| 离线 / 静态可用性 | **最好**：日历随脚本静态加载，即使 Supabase 不可达也照常渲染；成员经验流区单独显示错误态+重试，不拖垮整页。（注意：`file://` 仍被 `env-gate` 挡住，这里说的静态优势只覆盖「HTTPS 但后端退化」。） |
| 与现有发布/编辑/详情/返回链复用 | 经验流沿用（§3.1）；官方日历需新路由 + 新渲染，但**没有查询层与错误态**（贴现值直接渲染），比 A 少一整层。 |
| 后续扩展 | 中：将来要「报名」「提醒」就得迁到 A，届时按 3.2 的列设计 1:1 搬过去（字段名刻意对齐，迁移是机械的）。 |

### 3.4 C：扩展现有 `links.js`（按 §2 不推荐）

做法：在 `categories[]` 里新增 `competitions` 分类，条目复用 `items[]`，额外塞 `level / dates / schedule / status`。

| 维度 | 评估 |
| --- | --- |
| anon 读授权 / 迁移成本 | 零（同 B）。 |
| Edge `_shared` 内联纪律 | 无影响。 |
| 维护者操作成本 | 低（改已有文件）；但每次改都要确认没有把资料条目和赛事条目串味。 |
| 离线 / 静态可用性 | 同 B。 |
| 复用度 | **表面最高**：`#/k/<id>` 详情、`navFind`、资源库搜索、返回链全免费。但这是唯一优点。 |
| **为什么不推荐** | ① 直接违反 `AGENTS.md` §2「沿用现有结构，不擅自改名/改型」与 §9「`data/links.js` 一律不得顺手修改」——加字段就是改型，必须用户批准；② 语义冲突：`links.js` 的每个条目是「可下载/可打开的**资料**」，带 `size/format/pack/expiry`，日历条目没有这些，`navHasContent`（要求 `title` + `url` 或 `pack`）会把没官网链接的赛事**静默隐藏**；③ 生命周期字段（`status`）会被资源库的 `resourceNote`、`docs` 分类描述、`#/k` 详情页一起继承，导致「器件手册」页出现「报名中」徽章；④ `links.js` 是官方资料**唯一来源**（§2），把它变成双用途数据源，之后任何资料侧重构都会被赛事数据绑住。 |

### 3.5 对比总表

| 维度 | A 新表 | B 新数据文件 | C 扩 `links.js` |
| --- | --- | --- | --- |
| anon 读授权 | 需新 RLS + 列级 grant | 无需 | 无需 |
| 迁移成本 | 1 条迁移 + 反向迁移风险 | 0（但 `?v` 变七处，需改 §D） | 0（但违反 §2/§9） |
| Edge `_shared` 纪律影响 | 无（除非新建写入函数，新函数单独部署） | 无 | 无 |
| 维护者操作成本 | 高（无 UI，需 DB/SQL） | 中（改文件 + commit + `?v`） | 低 |
| 离线/静态可用性 | 依赖后端，退化即错误态 | 静态渲染，后端退化只影响经验区 | 同 B |
| 发布/编辑/详情/返回链复用 | 仅经验流 | 仅经验流（日历渲染更薄） | 日历可复用 `#/k`，但语义污染 |
| 是否满足「日历 + 经验」IA | 是 | 是 | 勉强，字段缺 |
| 需要用户批准的变更面 | 数据结构（新表）+ 迁移 | 数据结构（新数据源）+ §D 条款 | 数据结构改型（§2 明禁） |

---

## 4. 推荐方案、风险与回滚

### 4.1 推荐：**B（新静态数据文件）+ posts 新类型**，并把 A 的表结构预先定死作为迁移目标

理由（按权重排序）：

1. **和现有维护纪律同构**：官方赛事是「一年几条、由协会维护者 curated」的低频高价值数据，维护方式与 `links.js` 完全一致（改数据 + commit + `?v`），不需要为它引入一条新的数据库写入通道和一个没人会用的管理界面。
2. **零授权面扩大**：不建表、不加 RLS、不加 grant、不加 Edge，出问题时影响面最小；而 A 一旦落地，后续任何一个「谁能改赛事」的问题都会变成权限设计问题。
3. **退化体验更好**：静态日历不依赖 Supabase，后端抖动时页面仍可用（S29 的 15s 超时只影响经验区）。
4. **迁移不被锁死**：数据文件字段与 3.2 表列名刻意 1:1 对齐，将来要做报名/提醒时，按「建表 → 一次性导入 → 前端换查询层」三步搬过去，不需要重写渲染。
5. **对 T20 的「挂起」状态最友好**：先做 B 不等于永久放弃结构化真表，只把「什么时候需要真表」变成一个由需求触发的决策，而不是一开始就付迁移成本。

### 4.2 风险

| # | 风险 | 影响 | 缓解 |
| --- | --- | --- | --- |
| R1 | 新数据文件被当成第二官方来源，日后与 `links.js` 混淆 | 数据重复、改动漏改 | 在 `AGENTS.md`/`maintenance.md` 明确「`competitions.js` 只存赛事，`links.js` 只存资料」，并在 `static_checks` 加断言：赛事 id 不得出现在 `links.js` |
| R2 | `?v` 由六处变七处，但 §D 仍写「六处」 | 下次升版本漏一处 → 线上旧缓存 | 该步提交必须同时改 §D 表述与 `community/index.html`；`static_checks` 增加「七处同值」断言 |
| R3 | 状态派生受时区/日期口径影响 | 跨时区浏览器显示不同的「报名中」 | 统一按 `Asia/Shanghai` 的日历日判断（只比较 `YYYY-MM-DD` 字符串，不比较时刻）；`static_checks` 断言派生函数是纯函数（注入 `today` 参数，不在函数内读时钟） |
| R4 | 新增 posts 类型使作品页/导航语义变乱 | 用户看到一个不该出现在作品流里的类型 | 新类型**不进** `EXPLORE_TYPES`；只在竞赛页经验区出现；发布弹窗新增第三组（或并入「成员作品」但文案与去向要说清） |
| R5 | 经验与官方赛事的 `competition_id` 对不上（赛事改名/删条目） | 经验挂着不存在的赛事 | 渲染层容错：找不到赛事就不显示关联徽章，不做破链；`static_checks` 断言「关联缺失不抛错」 |
| R6 | 无后端写入通道导致维护者实际不更新 | 页面第二次上线就是空/过期 | 内容就绪才挂导航（T20 原意）；上线前先确认维护者与首批内容（见 §7） |
| R7 | 迁移 `posts_type_check` 写错把既有类型锁死 | 发布全挂 | 迁移只在 dev 执行；先跑 `supabase/tests/001–004` 与纯逻辑用例；反向迁移脚本随提交准备 |

### 4.3 回滚思路（每步独立可回）

- 第 2 步（纯骨架）：`git revert <该步提交>` 即回；`?v` 随同回退。
- 第 3 步（数据文件）：删文件 + 撤销 `index.html` 的 `<script src="../data/competitions.js?v=N">` + `?v` 回退；无数据残留。
- 第 4 步（posts 新类型）：**前端的**类型按钮/表单/渲染可 revert；**数据库**约束需反向迁移（`drop constraint` 重建为四类型，且先确认 dev 中该类型行数 = 0）。故第 4 步提交必须附「反向迁移 SQL 草稿」。
- 第 6 步（挂导航）：只改 `index.html` 三个锚点 + `N5/P1` 断言，revert 即回。
- 数据迁移到 A（未来）：保留 `competitions.js` 一个版本周期作为只读快照，确认线上读数一致后再删。

---

## 5. 页面骨架与测试口径草案

### 5.1 骨架（路由暂定 `#/compete`，命名见 §7 Q4）

```
#/compete
└─ <section class="view" id="view-compete">
   └─ <div class="container">                 ← 唯一外框，§C.5；禁止自建宽度
      ├─ 页头：h1「竞赛」 + 一句定位副标题（不写解释性小字，§C.1）
      │        + 右侧计数（「N 项赛事 / M 条经验」，复用探索页 `.explore-stat` 口径）
      ├─ 上层：官方竞赛日历
      │   ├─ 状态筛选 chips：全部 / 报名中 / 未开始 / 进行中 / 已结束（默认「全部」）
      │   └─ 行式目录 .compete-calendar（行，不是卡片流：便于扫日期）
      │       每行：名称 + 级别徽章 + 日期区间 + 赛程阶段数 + 状态徽章 → 链到 #/compete/<id>
      ├─ 下层：成员经验流
      │   ├─ 区块标题「成员经验」+ 计数
      │   ├─ 行/卡：标题 → #/p/<id>；作者 → #/u/<id>；关联赛事徽章（有则显示）；相对时间
      │   └─ 空态：不编造 → 空态卡 + 「去发布」（未登录走现有登录引导）
      └─ 页脚复用 .footer（框架已统一）
#/compete/<id>  （官方赛事详情）
└─ <div class="container">
   ├─ 返回链「返回竞赛页」→ #/compete（复用 .back-link）
   ├─ 基本信息：名称 / 级别 / 主办 / 报名窗口 / 比赛日期 / 官网（https 才渲染链接）
   ├─ 赛程时间线：阶段名 + 起止 + 说明（纯列表，不引第三方时间线库）
   └─ 同赛事的成员经验（按 competition_id 过滤），空态「暂无经验，可去发布」
```

三档宽度要求（§8、§C.5）：

| 宽度 | 要求 |
| --- | --- |
| 360 | 日历行折成两行（名称/徽章一行，日期/状态一行）；经验行单列；无横向溢出；输入框 16px |
| 1440 | 内容左线 = `.container` 内容左线 = `.brand` 左缘；右线 = `.top-actions` 右缘 |
| 2550 | 同上；日历行不得被拉成超宽留白（内容列可收窄，但外框仍是 `--page-max`） |

深链：`#/compete`、`#/compete?status=open`、`#/compete/<id>`、经验 `#/p/<id>`；旧深链一律不动。

### 5.2 测试口径（三档 + 深链 + 空态）

**静态检查**（`python community/tests/static_checks.py`，新增断言，编号占位）：

| 断言 | 内容 |
| --- | --- |
| COMP1 | 竞赛视图主块挂**同一个** `.container`（扩展 FRAME3 的字符串断言集） |
| COMP2 | 官方赛事只读 `window.COMPETITIONS_DATA`；`app.js` 内不得出现赛事数据字面量 |
| COMP3 | 新数据脚本在 `index.html` 中带 `?v=`，且七处（css/vendor/config/links/competitions/api/app）同值 |
| COMP4 | 状态派生函数以 `today` 为入参、函数体内不读时钟（防时区/快照不确定） |
| COMP5 | 新 posts 类型在 DB 白名单分支与前端 `CONTENT_TYPES`/`PUBLISH_TYPE_META` 两侧同时出现（字符串镜像） |
| COMP6 | 未挂导航前 `data-nav` 仍为 3；挂载步骤内同步更新 `N5`/`P1` |

**浏览器 stub 探针**（`node community/tests/browser_stub_probe.mjs`，需 CDP 环境）：

- `frameSelectors` 增 `["compete", "#/compete", ".compete-calendar"]` → `frame_360/1440/2550` 全绿（brand 左缘、actions 右缘、主块左右 = 内容左右线）。
- stub 注入 3 条赛事（进行中 / 已结束 / 未开始）+ 1 条关联经验：断言状态徽章与日期一致、行数正确、无渲染异常。
- 空数据：断言空态卡存在、不出现伪造赛事行、控制台无异常。
- 深链：直接 `Page.navigate` 到 `#/compete/<id>` → 返回链 `#/compete` → `history.back` 回列表。
- 经验行 → `#/p/<id>` → 返回链回 `#/compete`（而非作品页）。
- `profile`/`explore`/`wiki` 等既有路由的 frame 断言不得回归。

**真实浏览器**（本地 `http://127.0.0.1:8123/community/`，`AGENTS.md` §8）：

- 1440 / 360 必测，2550 因含宽屏行式目录亦必测；核对渲染、无横向溢出、CSP 无违规、console/exceptions 0、`prefers-reduced-motion` 功能不变、键盘焦点可见并可归还、dialog Esc 行为不变。
- 若选 A：真实数据只能用 dev 的 `dc-test-*` 临时数据，结束删除并核对基线（§F）。

---

## 6. 分步落地顺序（每步一个可独立验证的小步中文 commit）

| 步 | 做什么 | 验收 | 可回滚 |
| --- | --- | --- | --- |
| 0 | **本文档**批准模型（本轮） | 用户回复 §7 决策 | 删文档 |
| 1 | 纯前端骨架：`/compete` 路由 + 视图 + 空态 + 版心挂载；**不挂导航、不接数据**；`?v` +1；static COMP1/FRAME 扩展 + stub frame 增路由 | static 全绿；stub `frame_*` 全绿；1440/360 空态可看 | revert 单提交 |
| 2 | 官方日历数据源（B：`data/competitions.js` + `index.html` 引入 + §D 改七处 + COMP2/COMP3 断言） | 日历行渲染、状态徽章正确、`?v` 七处同值、强刷可见 | 删文件 + 撤 script + `?v` 回退 |
| 3 | 官方赛事详情 `#/compete/<id>` + 返回链 + 深链断言 | stub 深链/返回链绿；真实浏览器 1440/360/2550 | revert 单提交 |
| 4 | 成员经验：`0016` 迁移（dev）+ 前端发布分组/表单/详情渲染/返回链（COMP5） | 纯逻辑用例 + `supabase/tests/001–004`；真实链路发布一条 `dc-test-*` 经验并撤回 | 前端 revert；DB 附反向迁移 |
| 5 | 竞赛页接经验流（按 `competition_id` 过滤）+ 关联容错（R5） | stub 关联/断链容错断言；空态 | revert 单提交 |
| 6 | 挂导航（`index.html` 三分锚点改四）+ `N5`/`P1` 断言 + 首页入口（如需） | static 全绿（含更新后的 N5/P1）；三档无溢出 | revert 单提交 |
| 7 | 收尾：`maintenance.md` 台账（T20 → 已实现/新边界）、§D 版本、README 相关段落 | 文档一致性人工核对 | revert 单提交 |

约束：第 6 步之前**任何提交都不得出现新导航项**（T20 原意）；第 4 步之前不得动 `supabase/`；每步 `?v` 只在该步确有资源变化时 +1，不攒到最后。

---

## 7. 待用户决策点

| # | 决策点 | 选项 | 若不决的后果 | 建议默认 |
| --- | --- | --- | --- | --- |
| Q1 | **模型选型** | A 新表 / B 新数据文件 / C 扩 `links.js` / V0 先不新增 posts 类型 | 无法动第 2 步之后的任何代码 | **B + posts 新类型**（§4.1）；A 作为未来迁移目标预埋 |
| Q2 | **官方赛事维护者是谁** | 协会指定 1 人 / 多人 / 只能走 PR 由主协调代提交 | 无维护者则页面第二次更新就停摆（R6） | 指定 1 名负责人 + 现有仓库提交纪律 |
| Q3 | **首批内容来源** | 用户提供赛事清单（名称/级别/日期/赛程/官网）/ 维护者整理 / 只上「即将开始」的 1–2 个 | 内容为空 → 按 T20 不得挂导航，页面等于不可见 | 至少 3 条真实赛事（含 1 条进行中、1 条已结束）再挂导航 |
| Q4 | **页面位置与命名** | 顶栏第四项「竞赛」/ 并入资源库新 tab / 首页入口卡 | 路由与导航文案定不下来 | 顶栏第四项「竞赛」，路由 `#/compete`；与「作品/资源」同级 |
| Q5 | **生命周期口径** | 纯日期派生 / 派生 + `status_override` 人工覆盖 / 存储状态（需人工维护） | 状态显示不一致、需额外维护动作 | 派生 + `status_override`（B 默认，A 同名列保留） |
| Q6 | **经验与赛事的关联强度** | 强关联（`competition_id` 必填，下拉选赛事）/ 弱关联（可选）/ 不关联（仅标签） | 关联字段设计与表单分支无法定稿 | **弱关联**（可空）；强关联等 A 落地再议 |
| Q7 | **是否允许 `?v` 由六处变七处** | 允许（改 §D）/ 不允许（则只能走 C 或把数据内联进 `app.js`——不推荐） | B 方案无法实施 | 允许，并在第 2 步同步改 §D 与 `index.html` |
| Q8 | **官方赛事是否需要附件**（赛题/技术文件） | 复用现有 `attachments`（上传+签名下载）/ 只给官网链接 | 影响表单与详情区复杂度 | 第一版**只给官网链接**，附件后续按 `posts` 已有能力补 |

---

## 8. 本轮的「不做」清单（便于复核）

- 未改 `community/index.html`、`community/assets/*`、`community/tests/*`、`data/links.js`、`supabase/**`、`AGENTS.md`、`maintenance.md`。
- 未执行任何迁移、未部署任何 Edge 函数、未改 `?v`。
- 未跑测试（本轮无代码变动，任何测试结果都不构成对本提案的「已验证」结论）。