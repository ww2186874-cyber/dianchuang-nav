# 上线轮 Runbook（Gate A 已批准；执行前定稿）

> 生成：2026-12-05 07:35 BJ（task-31，只读）；定稿：2026-12-05（S152/S153 后）。prod `dlveuxllnuydzlpmzcqn`；dev `wkmhpfcsgixhxoabhwns`。
> **Gate A 已获用户明确批准（2026-12-05）**；Gate B（push/Pages）为条件批准，须 lead「可 push」信号后执行。本文件是执行顺序与验收口径，不代表 prod 已执行；prod 变更由 jack 按此执行，push 由 chen 在 Gate B 信号后执行。

## 0. 现状事实（只读实测）

### 0.1 prod 数据基线（实际 vs 任务预期）
| 项 | 任务预期 | prod 实测 | 说明 |
| --- | ---: | ---: | --- |
| profiles | 20 | **21** | 20 基线 + **琳L**（真实注册，approved，2026-12-03 14:44:50 UTC） |
| posts | 30 | **30** | — |
| comments | 1 | **1** | — |
| auth.users | 20 | **21** | 与 profiles 同步 +1（第 21 个=琳L） |
| attachments | — | **6** | 2 ready / 4 deleted；其中 **1 条 ready 哨兵**（declared_sha256=64×0） |
| details 最大 | — | **373 bytes**（json 文本 216 chars） | 0031 预算 32768，余量充足；0 条 >32768 |
| attachments 哨兵 | — | **1**（ready） | 0033 回填面：该行→degraded_upstream；另 1 条 ready→head_range |

**第 21 个账号定位（2026-12-05 只读复核）**：`琳L`，profile/auth 创建于 2026-12-03 14:44:50/14:44:48 UTC（北京 22:44），approved 于 14:45:29 UTC；非 `dc-test*`/`联调测试*` 命名，无 `app_role=admin`，无 posts/comments/attachments，own `account_approve` 审计 1 条。**判定：线上真实注册新成员（保留，不清理）**；email/私密字段未读取。
**3 条 pending 核对**：`联调测试D-v12ai6`（2026-11-24）、`联调测试F-v3woxy`（2026-11-24）、`1111`（2026-11-30）均早于 2026-12-02 基线，属基线 20 同批；**不是第 21 个**。`联调测试*` 为历史联调命名，本轮不清理、只报告。
**基线口径（定稿）**：`prod profiles=21（20 基线 + 琳L 真实注册 approved，2026-12-03）、auth.users=21、posts=30、comments=1、attachments=6（2 ready/4 deleted，1 ready 哨兵）；3 pending 均为基线同批；基线核对值按 21/30/1/6/auth21。`

### 0.2 prod Edge（只读 `functions list`）
prod **16 个 ACTIVE**，dev **20 个**。缺失 4 个 S100 治理函数：`report-create`、`report-review`、`appeal-create`、`appeal-review`。其余 16 个均 ACTIVE，但版本不一（如 admin-content-write prod v2/dev v8、admin-moderate v4/v8、upload-init v11/v8、upload-complete v19/v16；版本号跨项目不可直接比较）。**上线轮按 20/20 全量部署**。

### 0.3 prod secrets（只列名称，不含值/digest）
`CLEANUP_TOKEN, COMMUNITY_ALLOWED_ORIGINS, OSS_ACCESS_KEY_ID, OSS_ACCESS_KEY_SECRET, OSS_BUCKET, OSS_ENDPOINT, OSS_REGION, RATE_LIMIT_SALT, SUPABASE_ANON_KEY, SUPABASE_DB_URL, SUPABASE_JWKS, SUPABASE_PUBLISHABLE_KEYS, SUPABASE_SECRET_KEYS, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_URL`（15 个；dev 同名集合不含 `OSS_ENDPOINT`，prod 多该名，未见 dev 名缺失）。

### 0.4 prod cron（已 3 条，T53 补的 jobid=6）
| jobid | schedule | 作用 | active |
| --- | --- | --- | --- |
| 2 | `5 * * * *` | cleanup-uploads mode=expired | true |
| 3 | `35 * * * *` | cleanup-uploads mode=orphans | true |
| 6 | `17 3 * * *` | purge_rate_counters()（T53 补建） | true |

> jobid=6 首跑已核（2026-12-05 03:17 UTC / 北京 11:17）：`status=succeeded`、runid=356、约 26ms；`rate_counters` 191 行、>30 天行=0（DELETE 0 属预期，12-24 起才有真实清理效果）；T53 已关闭（S150）。上线后仍抽查 `cron.job` 三条 active。

## 1. prod schema 差距（0027–0037，只读目录/prosrc）

| 迁移 | prod 状态 | 证据（只读） |
| --- | --- | --- |
| 0027 list_pagination | **缺失** | prod 无 `posts_search_match(5)`/`posts_list_published(9)`/`posts_list_mine`/`posts_count_*`/`posts_counts_*`；无 `posts_published_keyset_idx` 等新索引；仅旧 `posts_feed`/`posts_feed_type` |
| 0028 reports_appeals | **缺失** | 无 `reports`/`appeals` 表；无 `report_create`/`report_review`/`appeal_create`/`appeal_review`；`admin_actions_action_check` 仍为 0026 旧 16 action（无 report_*/appeal_*），target_type 无 report/appeal |
| 0029 quota_delete_fallback | **缺失** | 无 `refund_attachment_quota_on_delete()`，无 `attachments_refund_quota_on_delete` 触发器；attachments 仅 `attachments_set_updated_at`/`tool_attachment_guard` |
| 0030 wiki_search_sort | **缺失** | 无 5 参 `posts_search_match`/9 参 `posts_list_published`；无 `profiles_nickname_trgm_idx`/`posts_site_name_trgm_idx`/`posts_why_trgm_idx`/`posts_published_updated_keyset_idx` |
| 0031 rich_detail_backend | **部分（旧版残留）** | 仅旧 `post_mutation`、旧 `_content_details_valid`、旧 `post_update_published`；缺 `_content_markdown_ok`/`_content_markdown_plain`/`_content_markdown_image_refs_ok`；`posts_details_object` 仍 8192（无 `posts_details_size`），列表函数不在；prod `post_update_published` 无 0031 `image_ids` 口径 |
| 0032 markdown_alignment | **缺失** | 无 `_content_markdown_ok`（依赖 0031）；无 0032 对齐版 |
| 0033 verified_columns | **缺失** | attachments 无 `verified`/`verification_method` 列，无 0033 三约束；回填面 1 条 ready 哨兵 |
| 0034 admin_purge_attachment | **缺失** | 无 `admin_attachment_begin_delete`/`admin_attachment_finish_delete`/`admin_post_purge_begin`/`admin_post_purge_finish` |
| 0035 governance_comments | **缺失** | 无 `comments_list_mine`；`admin_dashboard_counts` 为旧版（无 `hidden_comments`）；无 comments keyset 索引 |
| 0036 t37_search_fast_paths | **缺失** | 无 `posts_tags_gin_idx`；列表/计数函数无 `btrim(coalesce(p_q...` P0 分支（且 0027/0030/0031 函数本身缺失） |
| 0037 admin_audit_storage | **缺失** | 无 `admin_audit_log`、`admin_storage_stats` |

**结论**：prod 不是“少几个迁移”，而是**缺少 0027–0037 的整条新后端链**（尤其所有分页/搜索 RPC、reports/appeals、verified 列、purge、comments/audit/storage）；0031 仅旧版残留。新前端 `?v=132` 依赖这些 RPC，**push 必须与 prod 后端升级耦合**。

## 2. 执行前门禁（必须）

### Gate A — prod 变更（已批准 2026-12-05）
- [ ] 用户明确批准“prod DB 迁移 0027–0037 + Edge 20/20 部署 + prod dc-test-* 冒烟写入/清理”。
- [ ] 生产数据快照/备份（至少 Supabase 逻辑备份或 pg_dump；记录时间与存放位置，不把备份/凭据入库）。
- [ ] 记录 prod 当前 Edge 版本（16 个）与 env secrets 名称；记录回滚用旧版本号。
- [ ] 确认基线 **21/30/1/6/auth21**（含真实新成员琳L；不再按 20/20；见 §0.1）。
- [ ] **Auth allowlist（T55，必须）**：prod Auth `uri_allow_list` 增加 `https://ww2186874-cyber.github.io/dianchuang-nav/community/reset.html`（Dashboard 人工操作或经批准渠道；CLI 不可读）；记录原值与变更时间，不记录 token/私密值。Site URL 仍为 `https://ww2186874-cyber.github.io/dianchuang-nav/`。
- [ ] **T55/T56 面**：确认 S152 reset 页/管理台重置入口、S153 根页 hash、S151 账号生命周期 UI 已在待发布前端；prod smoke 须覆盖 reset `redirect_to` 303 到 reset.html、账号停用/启用/删除（dc-test-*，不碰琳L）。
- [ ] 确认 `COMMUNITY_ALLOWED_ORIGINS` 精确包含 Pages 社区 origin（HTTPS；不带 `*`）；不读/不输出 secret 值。
- [ ] 确认 OSS prod bucket/CORS 仍可用（C13 已接受直传修正）；本机凭据不写日志。

### Gate B — push/Pages（条件批准）
- [ ] 已有条件批准仅覆盖 push/Pages，**不覆盖 prod DB/Edge**；仍需按条件确认。
- [ ] 信号条件：jack ①–⑤ 通过 + liu ⑥ 浏览器全绿 + chen ⑥ 离线全绿（canonical stub + 两套 static + Edge 三件套）。
- [ ] 确认 F1/T55/T56 前端已提交：`?v=132`（30 点位）、模块目录 v132、`community/reset.html` 可访问、根页 hash 兜底已入；**F1 HTTPS/混合内容/CSP 线上补验在 Pages 构建后执行**（push 前无法验证 prod Pages）。
- [ ] 确认 Pages 构建/部署成功后，用真实 HTTPS 页面验证 `community/`、`reset.html` 与目标页；不得以旧缓存当新版。
- [ ] 确认 push 前 prod 后端已升级并 smoke 通过。

## 3. 迁移顺序与逐步验证（0027→0037）

> 每个迁移单独执行、单独验证；不把 11 个文件一次性盲跑。prod 无迁移跟踪表，全部以目录/行为断言取证。执行 SQL 文件前先 `--dry-run`/审阅；`--yes` 只在已批准窗口使用。

| 步骤 | 迁移 | 执行后验证（只读/事务） |
| --- | --- | --- |
| 1 | 0027 | `to_regprocedure` 7 个函数；`pg_indexes` 5 个新索引；事务内 `posts_list_published/count` smoke（无数据写入），记录结果 |
| 2 | 0028 | `to_regclass reports/appeals`；两表 RLS/策略；`admin_actions_action_check` 含 report_*/appeal_*；4 RPC 存在；事务内 `report_create/appeal_create` 不落数据 |
| 3 | 0029 | `to_regprocedure refund_attachment_quota_on_delete()`；`pg_trigger` 有 `attachments_refund_quota_on_delete` |
| 4 | 0030 | 5 参 `posts_search_match`/9 参 `posts_list_published`；3 个 trgm/keyset 索引；事务内搜索/计数 smoke |
| 5 | 0031 | `_content_markdown_plain`/`_content_markdown_ok`/`_content_markdown_image_refs_ok`；`posts_details_size`/object 含 32768；`post_update_published` source 含 `image_ids`；事务内详情/列表 smoke |
| 6 | 0032 | `_content_markdown_ok` prosrc 含 `v_blocks > 120`；既有 0031 约束不被破坏 |
| 7 | 0033 | attachments 两列存在；3 约束存在；**回填结果**：1 哨兵→`verified=false/degraded_upstream`，其余 ready→`true/head_range`，哨兵 declared_sha256 清空；记录 ready 数（2） |
| 8 | 0034 | 4 个 purge RPC 存在；ACL service_role only；事务内 begin/finish 空跑（不删生产数据） |
| 9 | 0035 | `comments_list_mine` 存在；`admin_dashboard_counts` prosrc 含 `hidden_comments`；comments 两索引存在；事务内我的评论 smoke |
| 10 | 0036 | 列表/计数函数含 `btrim(coalesce(p_q`；`posts_tags_gin_idx` 为 partial GIN；事务内空 q 等价/limit 断言 |
| 11 | 0037 | `admin_audit_log`/`admin_storage_stats` 存在、ACL service only；事务内 audit 脱敏/storage stats 白名单断言 |

> 建议顺序：0027→0028→0029→0030→0031→0032→0033→0034→0035→0036→0037。0031 会先改 posts details 约束（8192→32768，数据 max 373 安全）；0033 是唯一**数据回填**步骤，需在快照后执行并记录行数。

## 4. Edge 20/20 部署与验证
1. 迁移全部通过后：`supabase functions deploy --project-ref dlveuxllnuydzlpmzcqn --yes`（20 个；触 `_shared` 必须全量）。
2. 验证 `functions list`：20 个 ACTIVE，无缺失；记录版本（与 dev 对照，不要求同号）。
3. 验证 S100 四个治理函数已出现；`admin-read` v 更新；`admin-content-write`/`admin-moderate` 新 action 可用；`admin-password-reset` 支持 `redirect_to`（T55，v9+）；无临时 `t55-probe` 残留。
4. Edge 部署失败则停止，不 push；按 §7 回滚/重试。

## 5. prod dc-test-* 冒烟 + 基线恢复（Gate A 内）
1. 用 dc-test-* 账号：审批→发帖/评论→上传 1–2 个小附件（真实上传/complete）→管理员隐藏、删附件、硬删帖/申诉（按新后端能力）；另跑 **T55**：`admin-password-reset` 带 prod `redirect_to` → action_link 303 落 `reset.html`（浏览器 reset 页可开）；**T56**：对另一 dc-test 账号走停用/启用/删除，确认停用隐藏内容、启用不恢复、删除成功仅 `deleted`。
2. 读回：`dashboard_counts`（hidden/hidden_comments/reports/appeals）、`hidden_comments`、`comments_list_mine`、`audit_log`（脱敏，含 `password_reset_link` metadata 空）、`storage_stats`、`attachments`（无 object_key）；确认 operation。
3. 清理：account-delete（或 admin 代删）+ 删除测试帖/对象；确认 `dc-test-*` 零残留；核对基线（**21/30/1/6/auth21**；附件 6；无测试行；琳L 不清理）。
4. 记录 prod smoke 请求 ID/计数（不记录 token/签名 URL）。
5. 若 smoke 失败：停止 push，保留证据，按 Gate A 决定修复/回滚。

## 6. push + Pages + F1 补验（Gate B）
1. 确认 prod 后端 smoke 通过后，执行经批准的 push（仅用户条件覆盖范围）。
2. 观察 GitHub Pages 构建成功（记录 run id/commit）。
3. 强刷 HTTPS 页面：`https://ww2186874-cyber.github.io/dianchuang-nav/community/`；核对 `?v=132`（30 点位）、`assets/js/v132/`、`community/reset.html` HTTP 200、根页 `/#access_token=test` 保留 hash；首页/目标页无 404。
4. F1 补验：
   - HTTPS 页面无混合内容（CSP/meta、OSS 图片、Supabase 请求全部 HTTPS）；
   - CSP console 无违规；`prefers-reduced-motion` 功能不变；
   - 1440/360（宽屏按需 2550）无横向溢出（F1 负责人执行/确认）；
   - 资源库官方工具链接 200（如本轮涉及）；
   - **T55/T56 面**：reset.html 正常渲染且 token 读后清、管理台「重置密码」入口可见；账号生命周期停用/启用/删除入口可见；prod Auth allowlist 已含 reset URL。
5. Pages 失败/旧缓存：记录，回滚 Pages（见 §7）。
6. **未获 push 授权不得推**；不得把旧缓存当新版。
> 本机系统代理 `127.0.0.1:7897` 可致 Edge→Auth CORS preflight 超时；真浏览器 reset/F8 验证使用 `edge_harness` 临时副本加 `--no-proxy-server`（仓库 harness 未改）。

## 7. 回滚路径
### DB
- 优先**快照恢复**（最可靠）；迁移 down 仅用于部分对象回退。
- 0027/0030/0031/0032/0035/0036/0037：按各迁移头 down 恢复旧函数/索引/约束；0027 旧函数在 prod 本就不存在，down 后需恢复到“升级前缺口”状态而非伪造旧函数。
- 0028：仅当 `reports`/`appeals` 无业务数据时 drop 表；恢复 `admin_actions` 旧约束前先确认无新 action 行，否则先归档/清理。
- 0029：drop trigger + function。
- 0033：drop 3 约束 + 2 列；**回填不可逆**，哨兵标记不再恢复；需快照。
- 0034/0035/0036/0037：drop 新函数/索引（0036 另需重放 0030/0031 恢复旧函数）。
- 任何数据回退前先导出受影响行；不直接在生产删审计/附件行。

### Edge
- 记录 prod 原 16 个函数版本；回滚时按上一版本/上一提交逐个重部署（或 CLI 版本回滚能力），先恢复 16 个旧函数，再验证。
- 新 S100/0037 函数无旧版可回滚时，删除新增函数（仅 4 个治理函数 + 若新增）并恢复 `admin-read` 旧版本。
- 回滚后立即验证旧前端仍可用；与 push 回滚同步。

### Auth（T55）
- 变更前记录 prod Auth `uri_allow_list` 原值；回滚时移除 `.../community/reset.html` 并恢复原值（Dashboard 人工操作或经批准渠道，不记录 token）。
- 后端 `redirect_to` 白名单可保留（S149）；前端 reset 页/根 hash 回滚 = revert S152/S153；账号生命周期 UI 回滚 = revert S151。

### 前端/Pages
- `git revert` 发布提交或恢复上一 Pages 构建；强刷核对；不得只改本地不推。

## 8. 风险与审批门
| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| prod 无迁移跟踪、缺 0027–0037 整链 | 漏步骤/顺序错 | 逐迁移验证（§3），先快照 |
| 基线 +1（21/21 vs 20/20） | 无法按预期断言 | **已拍板：按 21/30/1/6/auth21 执行；琳L 为真实注册，保留不清理** |
| 0033 回填 | 1 哨兵/ready 状态改变 | 快照 + 记录 1/2 行；down 不能恢复哨兵 |
| 0031 约束 8192→32768 | 放宽约束，数据 max373 安全 | 预检 0 条 >32768 |
| Edge 版本老旧/缺 S100 | 新前端 404/500 | 20/20 部署 + list 验证 |
| Auth site_url/allowlist | 登录/回调失败；reset 链接回退根页 | **必须**把 prod reset URL 加入 `uri_allow_list`（T55）；Dashboard 人工核对（CLI 不可读） |
| T55/T56 前端未发布/缓存 | reset 页、重置入口或账号生命周期 UI 不可用 | S152/S153/S151 已入库；Pages 后强刷核对 `?v=132`、reset.html、管理台入口 |
| Secrets/CORS | 上传/下载/Edge CORS 失败 | 只核名称与 origin；不输出值 |
| push 与后端不匹配 | 前端调用旧 schema | Gate A 先行；Gate B 后置 |
| T54 OSS 路由 | 附件核验降级 | 若立项，插入在 §4 Edge 部署前；未立项不阻塞 |
| cron/task-8 | 配额清理未验证 | T53 已关闭（S150 首跑 succeeded）；上线后抽查 cron.job 三条 active |
| prod 写操作 | 数据污染 | 仅批准窗口；dc-test-*；跑后基线 |

### 审批门（分开）
- **Gate A（已批准 2026-12-05）**：prod DB 迁移 0027–0037 + Edge 20/20 + prod smoke 写入 + Auth allowlist。按 §2–§5 执行；prod 写入仅限 dc-test-*。
- **Gate B（push 条件批准，独立）**：push/Pages；须满足 lead 信号条件（jack ①–⑤ + liu ⑥ + chen ⑥ 全绿）。**不以此代替 Gate A**。
- 若 T54 立项：其修复/部署需单独批准，并插入 Gate A 的 Edge 部署前；不改变 Gate B。

## 9. 已拍板 / 待执行
1. **基线已拍板**：按 **21 profiles / 21 auth / 30 posts / 1 comment / 6 attachments**（含琳L 真实注册，保留不清理）。
2. **Gate A 已批准**（2026-12-05）；执行窗口由 lead 调度，prod 写入仅限 dc-test-*。
3. **快照必须做**：prod schema+data 落仓库外 `dc-nav-backups`，保留至上线验证后；不把备份/凭据入库。
4. **Auth allowlist 必须改**：prod `uri_allow_list` 加 reset URL（§2），记录原值；Dashboard 人工操作或经批准渠道。
5. **T54**：仍待用户决策；未立项则不插入本轮 20/20 部署，残余降级风险记录在案。
6. **Gate B**：push 条件批准；须 lead「可 push」信号（jack ①–⑤ + liu ⑥ + chen ⑥ 全绿）；push 后核 Pages 构建与线上 `?v=132`。
7. **F1/T55/T56 线上补验**：Pages 构建后由 liu/负责人执行 1440/360（2550 按需）双主题、HTTPS/CSP、reset 页 hash 与管理台入口；真浏览器用 `--no-proxy-server` 临时副本。

## 10. T54 插入点（占位）
若 T54 立项并获批：在 §3 迁移完成后、§4 Edge 20/20 部署**之前**，先部署包含 T54 修复的 `upload-complete`（若只触该函数，按项目规则评估是否仍需 20/20；触 `_shared` 则 20/20）；随后按 §4–§5 验证附件核验路径。若 T54 另轮，则保持本轮 20/20 部署不含 T54，记录残余降级风险。