# 电创导航 · 成员社区验收矩阵

> 本文件是成员社区的**验收矩阵**（拆分前为 `member-community.md` §18）：权限与 RLS、内容生命周期、上传/核验/配额、接口与错误码与限流、浏览器与可访问性、HTTPS 与正式首页隔离，以及 2026-11-28 行为级核验（E-10）。
>
> - 规格正文：[member-community-spec.md](member-community-spec.md)
> - 索引与当前版本：[member-community.md](member-community.md)
> - 证据与变更记录：[member-community-changelog.md](member-community-changelog.md)（§20.1 实施证据日志；E-01–E-33 已归档至 [archive](../archive/member-community-changelog-early.md)）

| 项目 | 内容 |
| --- | --- |
| 文档路径 | `docs/contracts/member-community-acceptance.md`（2026-12-02 由 `member-community.md` 拆出，正文按「只搬不改」迁移） |
| 归属 | 成员社区契约的验收部分；编号沿用拆分前文档（本文件即 §18，18.1–18.7） |
| 计数口径 | 矩阵项数与「通过 / 未验证 / 未实现」数量随实施推进变化；**最新一轮数字以 [changelog](member-community-changelog.md) §20.1 的 E 记录（E-01–E-33 已归档，见 [archive](../archive/member-community-changelog-early.md)）与 `maintenance-log.md` 对应轮次为准**，本文件表内的旧计数是当时的记录，不回填 |
| 维护 | 新增或改写验收项必须同轮在 changelog 追加一行；验收结论只写在本表内，不得散落在文档其他位置（见 [maintenance.md](maintenance.md) §E） |

**阅读方式**：每行给「用例 / 预期 / 状态 / 证据」。状态取值：通过 / 部分通过 / 未验证 / 未实现 / 已接受。未实测的行为不得写成通过。

## 目录

- §18 验收矩阵
- 18.1 权限与 RLS
- 18.2 内容生命周期
- 18.3 上传、核验与配额
- 18.4 接口、错误码与限流
- 18.5 浏览器与可访问性（1440 / 360）
- 18.6 HTTPS 与正式首页隔离
- 18.7 2026-11-28 行为级核验（E-10）

---

## 18. 验收矩阵

> **状态列当前全部为「未执行（纸面设计）」**——本文档不提供任何已通过结论。执行阶段必须逐条留下真实证据（命令输出、截图路径、`request_id`），截图与日志不入库。
>
> **阶段 3 代码落盘说明（E-12）**：8 个上传/下载/删除/清理/重置端点与 `0015` 模板已本地实现并通过静态、纯逻辑与 Node 加载检查；**未部署、未连真实 OSS/dev、未执行 0015**。第 18 节 C 类等仍不得改为通过；原标「未实现」的上传/OSS 条目应理解为「本地已实现、真实环境未验收」，待真实链路验收时统一更正状态。

### 18.1 权限与 RLS

| # | 用例 | 账号 | 操作 | 预期 | 状态 |
| --- | --- | --- | --- | --- | --- |
| A1 | 匿名读草稿 | 匿名 | `GET /rest/v1/posts?status=eq.draft` | 空数组（RLS 过滤） | 通过（E-08） |
| A2 | 匿名读隐藏内容 | 匿名 | 同上 `status=eq.hidden` | 空数组 | 通过（E-08） |
| A3 | 匿名读私密表 | 匿名 | `GET /rest/v1/profile_private` | 401/403（无权限） | 通过（E-08） |
| A4 | 匿名读审计/限流表 | 匿名 | `GET /rest/v1/admin_actions`、`rate_counters` | 401/403 | 通过（E-08） |
| A5 | 待审账号登录读公开列表 | pending | `GET /rest/v1/posts?status=eq.published` | 空数组（登录态无额外权限） | 通过（E-10） |
| A6 | 被拒/停用/注销中读公开内容 | rejected / disabled / deleting | 同上 | 空数组或 403 | 通过（E-10） |
| A7 | 获批他人改内容 | approved(other) | `PATCH /rest/v1/posts?id=eq.<他人>` | 0 行受影响 | 通过（E-10） |
| A8 | 获批他人删评论 | approved(other) | `DELETE /rest/v1/comments?id=eq.<他人>` | 0 行受影响 | 通过（E-10） |
| A9 | 客户端直接发布 | approved(self) | `PATCH /rest/v1/posts?id=eq.<self>`，body 含 `status:"published"` | 列权限拒绝（400/42501） | 通过（E-10） |
| A10 | 客户端改配额/状态/头像 | approved(self) | `PATCH /rest/v1/profiles?id=eq.<self>`，body 含 `quota_bytes_used`/`status`/`avatar_attachment_id` | 列权限拒绝 | 通过（E-10） |
| A11 | 客户端伪造作者身份 | approved(self) | `POST /rest/v1/posts`，`author_id` 为他人 | RLS `with check` 拒绝 | 通过（E-10） |
| A12 | 客户端删帖 | approved(self) | `DELETE /rest/v1/posts?id=eq.<self>` | 权限拒绝（无 DELETE 策略/授权） | 通过（E-10） |
| A13 | 匿名直连 OSS 对象 | 匿名 | 直接 GET 对象键 | 403 AccessDenied | 通过（E-14） |
| A14 | 匿名下载草稿附件 | 匿名 | `attachment-download-url` | `NOT_FOUND` | 通过（E-14） |
| A15 | 本人下载草稿附件 | approved(self) | 同上 | 返回签名 URL | 通过（E-14） |
| A16 | 管理员读隐藏内容 | admin | `POST /admin-read {action:"hidden_content"}` | 返回白名单字段（不靠 RLS） | 通过（E-10） |
| A17 | 前端伪 `is_admin` | approved(self) | 请求体/URL/头带 `is_admin=true` 调管理端点 | `FORBIDDEN` | 通过（E-10） |
| A18 | 非管理员调管理读/写 | approved(self) | `admin-read` / `admin-review` / `admin-moderate` | 403，响应中无任何真名/学号/备注/联系方式 | 通过（E-10） |
| A19 | 未获批登录 vs 退出匿名 | pending | 分别 GET 公开列表 | 登录态空数组；退出后匿名可读 | 通过（E-10） |
| A20 | 停用账号写操作 | disabled | 建草稿 / 删评论 / 上传 / 发布 | 全部拒绝（`ACCOUNT_DISABLED`/`FORBIDDEN`） | 通过（E-10） |
| A21 | 停用成员头像 | disabled 用户 + 匿名 | 读头像元数据、调下载端点 | 均 `NOT_FOUND`/不可见 | 通过（E-14） |
| A22 | 最后一名管理员保护 | admin（唯一） | 对自己执行 disable / reject / account-delete | `FORBIDDEN`，账号与角色不变 | 未验证（E-10） |
| A23 | 已拍板范围未回退 | 只读审阅 | 检查昵称/头像/简介/方向/主页、社区精选仍在契约内 | 均为已确认功能，未被改为待确认 | 通过（E-10） |
| A24 | 签名 URL 过期 | 匿名 | 过期后 GET OSS 链接 | 403 `AccessDenied`/`RequestTimeTooSkewed` 类错误 | 通过（E-14） |
| A25 | 停用 owner 持有效 JWT 下载自己草稿附件 | disabled(self) | `attachment-download-url` | `NOT_FOUND`（owner 非 `approved`，JWT 有效也不放行） | 通过（E-14） |
| A26 | 首个管理员一次性种子 | 项目所有者（一次性脚本/控制台） | 建 Auth 用户 + `app_metadata.role=admin` + `profiles(approved,nickname,approved_at)` + `profile_private`，随后登录调 `admin-read` | 能读到自身与待审列表；前端无提权入口；零管理员死锁解除 | 通过（E-10） |
| A27 | `admin-read` 白名单与缓存头 | admin | 5 个 action 各调一次 | 返回字段与 12.2.1 完全一致；含 `Cache-Control: no-store`；无 `object_key`/邮箱 | 通过（E-10） |
| A28 | approve/reject 状态规则 | admin | 对 `approved` 成员 `reject`；唯一管理员 `reject` 自己 | 前者 `STATE_CONFLICT`（改走 disable）；后者 `FORBIDDEN` | 通过（E-10） |
| A29 | 作者停用后的已发布内容 | 匿名（构造 `posts.status='published'` 且作者 `disabled`） | 公开列表/详情 | 空结果（作者 `approved` 过滤生效，即使状态未及时改 `hidden`） | 通过（E-10） |
| A30 | 防误删兜底（帖子） | 数据库 owner/service_role | 帖子仍有 `status<>'deleted'` 附件时 `DELETE FROM posts` | 触发器拒绝（`STATE_CONFLICT`），`object_key` 不丢；全部 `deleted` 后才允许 | 通过（E-11） |
| A31 | 防误删兜底（成员） | 数据库 owner/service_role | 成员仍有非 `deleted` 附件时 `DELETE FROM profiles` / 删 auth 用户 | 触发器拒绝；正常 account-delete 全部 `deleted` 后允许 | 通过（E-11） |
| A32 | service_role 显式权限与审计 append-only | service_role | 六业务表 DML；`admin_actions` update/delete | 六表 DML 可用；审计 update/delete 被拒（仅 select/insert） | 通过（E-10） |
| A33 | 对象键 owner 校验 | service_role | 插入 `object_key` 第二段≠owner_id 的附件 | CHECK 拒绝（`VALIDATION_FAILED` / 23514） | 通过（E-10） |
| A34 | 停用账号完成上传/换头像 | disabled/deleting owner + service_role | 调 `commit_upload` | `FORBIDDEN`；`release_upload` 仍可清理 | 通过（E-14） |

### 18.2 内容生命周期

| # | 用例 | 预期 | 状态 |
| --- | --- | --- | --- |
| B1 | 草稿 → 发布 → 公开可见 | `published_at` 写入，匿名列表可见 | 通过（E-10） |
| B2 | 发布 → 本人撤回 | 回 `draft`，匿名列表消失，本人可见 | 通过（E-10） |
| B3 | 撤回 → 再发布 | 允许，`published_at` 刷新（按实现约定记录） | 通过（E-10） |
| B4 | 管理员隐藏 → 恢复 | 隐藏后匿名不可见、本人可见并提示；恢复后重新可见，`published_at` 不变、精选被清除 | 通过（E-10） |
| B5 | 管理员精选/取消 | `is_featured` 变化；隐藏时自动取消 | 通过（E-10） |
| B6 | 已发布内容编辑 | 经函数生效；非法字段/未知 details 键被拒 | 通过（E-10） |
| B7 | 非法迁移（撤回隐藏内容） | `STATE_CONFLICT` | 通过（E-10） |
| B8 | 评论发布即公开、本人删除、管理员隐藏/恢复 | 全部符合；无「审核中」状态出现 | 通过（E-10） |
| B9 | 停用成员后其内容 | 内容转 `hidden`、匿名不可见；其草稿也不可见；公开评论因作者状态自动不可见 | 通过（E-11） |
| B10 | 昵称重复 | 唯一索引拒绝（映射为 `VALIDATION_FAILED`） | 通过（E-10） |
| B11 | 删除含附件的草稿 | `post-delete` 先置 `deleting` → OSS 对象删除 → 配额回退 → 删行；重试不重复扣减；无级联丢对象键 | 通过（E-14） |
| B12 | 已发布编辑挂他人附件 | `post-update-published` 返回 `VALIDATION_FAILED`，内容不变 | 通过（E-14） |
| B13 | `rejected` 重新申请 | 状态回 `pending`，可再次审批 | 通过（E-10） |
| B14 | `approved` 再次提交申请 | 状态保持 `approved`，绝不降回 `pending` | 通过（E-11） |
| B15 | 删除含 `ready` + `failed` + `deleting` 混合附件的草稿 | 全部处理后为 `deleted`；对象均删除；仅 `quota_settled=true` 的行各扣一次 `used`，`failed` 行不扣；最后才删帖 | 通过（E-14） |
| B16 | 删除过程中 OSS 失败后重试 | 失败保留 `deleting`/`failed` 与对象键；重试成功后 `used` 仍只扣一次（`quota_settled` 置 false 后不再扣），帖子被删、无级联丢键 | 通过（E-14；E-16 复验：`account-delete` 注入删除中失败返回 502 `UPSTREAM_ERROR`，状态与对象键保留可重试） |

### 18.3 上传、核验与配额

| # | 用例 | 预期 | 状态 |
| --- | --- | --- | --- |
| C1 | 6 MB JPG 上传全流程 | `init → 直传 → complete` 成功，`ready`，用 6 MB 配额 | 通过（E-14） |
| C2 | 51 MB 文件 | `FILE_TOO_LARGE`（413），无 reservation | 通过（E-14） |
| C3 | 头像 2.1 MB | `FILE_TOO_LARGE`；2 MB 内成功 | 通过（E-14） |
| C4 | 上传 `.exe`/`.html`/`.svg` | `FILE_TYPE_UNSUPPORTED` | 通过（E-14） |
| C5 | 扩展名与 MIME 不一致 | 拒绝（`VALIDATION_FAILED`） | 通过（E-16：`validateUploadInitInput()` 增加后缀-MIME 比对后，`file_name=*.pdf + mime=image/png` → 400 `VALIDATION_FAILED`、reservations=0；一致的后缀/MIME 200） |
| C6 | 头部伪造（声明 PDF，实为 ZIP） | magic 不符 → `FILE_TYPE_UNSUPPORTED`/`UPLOAD_VERIFY_FAILED`，对象被删、配额释放 | 通过（E-14） |
| C7 | 直传篡改字节数 | PostPolicy `content-length-range` 拒绝，或 complete 字节不符 → 失败并清理 | 通过（E-14） |
| C8 | 配额边界：已用 499 MB 再传 2 MB | `QUOTA_EXCEEDED`；删附件后可再传 | 通过（E-14） |
| C9 | 并发上传两个 40 MB | 只有一个成功，另一个 `QUOTA_EXCEEDED`（行锁） | 通过（E-14） |
| C10 | 上传后不 complete | 超时后被清理：对象删除、预留释放、状态 `failed` | 通过（E-14） |
| C11 | complete 重复调用 | 幂等，不重复扣配额 | 通过（E-14） |
| C12 | 管理员删除已发布附件 | 对象删除、`used -= size`、`admin_actions(attachment_delete)` | **通过（S140）**：dev 真实链路管理员删已发布帖附件 → `admin-moderate` 返回 `{status:"deleted",changed:true,removed_objects:1,quota_released:true}`；删除前签名 URL 删除后 404；DB 行 `deleted/quota_settled=false`、`used` 减 1000；`admin_actions(attachment_delete)` 1 条；`tests/012` t15_* 覆盖幂等/in-progress/头像指针。硬删帖 T21 另见 G.2。 |
| C13a | CORS：纯表单 POST（无自定义头） | 允许来源可直传；非允许源**不返回 `Access-Control-Allow-Origin`**（浏览器侧读不到响应），但 OSS 简单表单 POST 仍可能已写入对象；上传须持有效 PostPolicy 签名（仅获批成员经 `upload-init` 可得），跨域写入残余风险有限。**预期经用户 2026-11-28 明确同意按直传架构实际修正** | 已接受（E-15，按修正预期通过；残余风险已记账） |
| C13b | CORS：带 `x-oss-*` 自定义头的 OPTIONS 预检 | 预检通过、允许头精确匹配；未允许头被拒 | 通过（E-16：用户已在阿里云控制台把桶 `dianchuang-nav-files` 的 CORS `AllowedHeader` 由 `*` 收窄为 `content-type`；复验——允许源 `content-type` 预检 200 且 `ACAO`/`ACAH: content-type`，`x-probe-not-allowed` 预检 403 且不回显该头，非允许源 403；当前直传流程只发 `Content-Type`，不用自定义头，收窄不影响现有上传） |
| C14 | 头像替换 | 旧头像 `deleting` 并删对象、新头像 `ready`；只约束 `ready` 的唯一索引不冲突；配额净变化正确 | 通过（E-14） |
| C15 | 合法 ZIP（带注释 ≤64 KiB）、ZIP64、前导空白/注释 PDF；以及注释 >64 KiB、尾部被截断的 ZIP | 合法文件全部 `ready`（尾部窗口/前 1024 字节规则正确，不误杀）；非法尾部按 `FILE_TYPE_UNSUPPORTED`/`UPLOAD_VERIFY_FAILED` 拒绝并清理 | 通过（E-14）；**S137 补 ZIP64/截断样本**：合法 ZIP64（708 B，含 ZIP64 EOCD + locator）与尾部截断 ZIP（139 B）已在 dev 真实链路走通 init→直传→complete；但当前 5/5 upload-complete 均走 K6 降级（`verified=false/degraded_upstream`，含 PNG 对照），截断样本按降级放行，C15 的「截断拒绝」E2E 未观测；用同一前 1024 B / 尾 65,558 B 窗口对上传对象字节判定为 ZIP64=true、截断=false。待 HEAD/Range 恢复后复验（S139/task-12）。**S138（原 S139）复验**：`eu-west-2` 路径观测到 ZIP64 `verified=true/head_range`、PNG 对照 `verified=true/head_range`、截断 `422 UPLOAD_VERIFY_FAILED`；`us-west-1` 路径仍降级（截断样本可被放行）。E2E 未能稳定复现，C15 的「截断必须拒绝」待 T54 修复后复验；不写成稳定通过。 |
| C16 | 两个并发 `upload-complete` 同一附件 | 只有一个结算成功；另一个幂等返回或 `STATE_CONFLICT`；配额只计一次 | 通过（E-14） |
| C17 | 并发替换头像（两个 complete 同时） | 最终仅一个 `ready` 头像；`profiles.avatar_attachment_id` 指向它；旧对象进入 `deleting`；配额无重复计入 | 通过（E-14） |
| C18 | 删除草稿后核对 OSS 与配额 | 对象不存在（HEAD 404）、`used` 精确回退、`attachments` 为 `deleted` | 通过（E-14） |

### 18.4 接口、错误码与限流

| # | 用例 | 预期 | 状态 |
| --- | --- | --- | --- |
| H1 | 第 13 节全部 16 个错误码逐一触发 | 全部返回 `{error:{code,message,request_id}}`，无栈/SQL/签名 | 通过（E-10） |
| H2 | 无 JWT 调需要登录的函数 | `UNAUTHENTICATED`（401） | 通过（E-08） |
| H3 | 过期 JWT | `UNAUTHENTICATED` | 未验证（E-10） |
| H4 | 30 次/小时上传 init 超限 | `RATE_LIMITED` + `Retry-After` | 通过（E-14） |
| H5 | 匿名下载限流 | 第 21 次 `RATE_LIMITED` | 通过（E-14） |
| H6 | 错误与响应不泄露对象键/签名/私密字段 | 人工检查响应体与日志 | 未验证（E-10） |
| H7 | 管理端点重复操作 | 幂等 200；审计只应记一次或按实现记录（实施时定稿） | 通过（E-10） |
| H8 | 限流 off-by-one 边界 | 第 `limit` 次允许，第 `limit+1` 次 `RATE_LIMITED`（首次计数从 1 开始） | 通过（E-10） |
| H9 | 两并发请求同时到达限流窗口 | 计数恰好等于上限，不超发 | 通过（E-11） |
| H10 | 清理任务鉴权 | 无 `x-cleanup-token` 且非管理员 → 401；正确令牌 → 执行并写 `cleanup_run` | 通过（E-14） |
| H11 | 匿名下载端点身份可选 | 无 JWT 可下公开附件（200）；带 pending JWT 读草稿附件 → `NOT_FOUND` | 通过（E-14） |

### 18.5 浏览器与可访问性（1440 / 360）

| # | 用例 | 预期 | 状态 |
| --- | --- | --- | --- |
| E1 | 1440 宽：列表/详情/编辑/管理面板 | 布局正常，`scrollWidth <= innerWidth` | 通过（E-35）：原 E-34 已验列表/详情/新建与既有编辑；本轮管理台 5 tab（账号审批/内容管理/举报申诉/审计日志/存储管理）数据加载后 1440 实测无横向溢出（scrollWidth==clientWidth，卡片宽 1200），可见控件命中 0 失败；`#/admin?tab=audit` / `#/admin?tab=storage` 整页刷新保持选中与数据；隐藏评论入口、附件管理、硬删强确认 dialog 均可用 |
| E2 | 360 宽：同上 | 无横向溢出；表单可操作；触控目标可点 | 通过（E-35）：管理台 5 tab 数据加载后 360 无横向溢出（卡片宽 324，控件命中 0 失败），账号/内容/举报申诉/审计/存储均可操作；列表/详情/编辑与登录/注册表单开箱验证沿用 E-34（输入 16px、字段不溢出、提交命中可点） |
| E3 | 键盘：Tab 顺序、焦点可见 | 可完成登录/建草稿/发布/评论 | 通过（E-35）：dc-test 账号经真实键盘完成建草稿（Tab 至「保存草稿」+ Enter）→ 我的主页草稿行「发布」→ 确认 dialog Enter → 公开评论（Tab 至「发布评论」+ Enter），状态与公开可见均已核验；另真实申诉链（管理员隐藏评论 → owner UI 提交申诉 → 管理员「通过并恢复」→ 评论恢复公开）与「我的评论」21 条真实分页（首屏 20 + 加载更多 21、无重复）通过 |
| E4 | 对话框：Esc 关闭、焦点归还 | 符合约定 | 通过（E-34）：举报 dialog Esc/取消/点遮罩关闭，滚动解锁、焦点归还 #report-post；发布类型 dialog Esc 关闭焦点归还 #publish-top；图集 Lightbox Enter 打开、Esc 关闭、焦点归还图集；搜索 overlay Esc 关闭、焦点归还触发按钮。观察：headless Edge 中 modal dialog 末尾 Tab 经 body 回环一次（空白原生 dialog 同样复现，非应用代码） |
| E5 | `prefers-reduced-motion: reduce` | 动画近似关闭，功能不变 | 通过（E-34）：spinner 计算 animation-duration=0.001s；reveal 9/9 显示不隐藏；首页/探索列表正常渲染、搜索层可开/关、无横向溢出 |
| E6 | 上传进度与失败提示 | 状态清晰，可重试；policy 过期有提示 | 通过（E-17：逐文件进度条/取消/重试；policy 过期由 OSS 403 触发自动重签重传；真实浏览器 1440/360 实测） |
| E7 | 未登录/非管理员访问 `#/admin` | 拒绝并提示无权限；不发起管理请求 | 通过（E-08） |
| E8 | 停用/待审账号访问 | 只显示申请状态与说明 | 通过（E-35）：dc-test 账号按 spec 状态机 pending → rejected →（UI「重新提交」→ pending）→ approved → disabled；pending/rejected/disabled 登录后 `#/status` 仅显示对应状态徽章与说明（disabled 无申请表单）；disabled 写操作返回 `ACCOUNT_DISABLED`，作者评论自动从公开页消失；用后管理员注销级联清理，基线恢复（profiles=5/posts=300/comments=60/attachments=237/reports=2/appeals=1/auth.users=5） |
| E9 | 存储型 XSS：昵称/标题/摘要/评论/文件名/简介注入 `<img onerror>`、`"><script>`、`javascript:` 链接 | 全部原样显示为文本，无脚本执行、无 DOM 注入；链接 href 仅为 https | 通过（E-35，按「防线前移」口径；lead 裁决 2026-12-05）：昵称/简介/文件名 payload 经公开字段与上传链路存储后，公开页/附件名均原样文本显示，无注入元素、无脚本执行、外链 href 仅 https；标题/摘要/评论含 `<`/`>` 的 payload 在写入期被服务端拒绝（`VALIDATION_FAILED`；标题/摘要可存草稿但发布拒绝），不存在可存储的 HTML 通道，安全严于字面「六路全部可存储后再原样显示」口径 |
| E10 | CSP 生效 | 控制台无 CSP 违规报错；外部脚本/inline script 被拦截；OSS 图源与 Supabase 连接放行；不把 frame-ancestors 当作已防护 | 通过（E-34）：正常加载期 console/Log 无 CSP 违规；外部脚本与 inline script 均被 script-src-elem 拦截且未执行，inline onerror 被 script-src-attr 拦截；meta 含 script-src 'self'（无 unsafe-inline/eval）、connect-src 双环境 Supabase（71 次 2xx）、img-src OSS 且 OSS 图实际加载；无 frame-ancestors |

### 18.6 HTTPS 与正式首页隔离

| # | 用例 | 预期 | 状态 |
| --- | --- | --- | --- |
| F1 | HTTPS 打开社区 | 功能可用；混合内容无 | 未验证（E-10） |
| F2 | `file://` 打开社区 | **不保证可用**；页面须提示「需要 HTTPS」而不是白屏 | 通过（E-08） |
| F3 | 正式首页四文件 + `data/links.js` | `git diff` 为空；`file://` 打开按既有回归清单 | 通过（E-08） |
| F4 | 社区精选不写入 `data/links.js` | 检查文件无社区数据 | 通过（E-08） |
| F5 | 社区目录不影响首页 `?v` | 首页仍是 `?v=27`（或加入口后的新值） | 通过（E-08） |
| F6 | 隐私：公开页面无真名/学号/邮箱 | 抓包检查 PostgREST 响应 | 通过（E-34）：匿名访问首页/探索/资源库/详情（含评论）/公开主页/搜索，CDP 抓取 REST/RPC 响应；字段 ⊆ spec §8 公开列白名单（posts_list_published / posts_count_published / posts_counts_published / posts / comments / profiles / attachment-download-url）；无私密字段名、无种子真名/学号/邮箱明文、无 email 值、无 select=*；REST/RPC 全 2xx |
| F7 | 注销闭环 | 先 `deleting` → 逐删 OSS → 全部成功才删账号；中途失败保留 `deleting`/对象键可重试；审计 `account_delete`；会话失效 | 通过（E-14） |
| F8 | 管理员密码重置 | 一次性链接可用；不落库、不进日志 | 通过（E-35，API 链路）：对种子成员·甲调用 `admin-password-reset` 生成一次性恢复链接（166 B，expires 约 1h），验证端点 303 返回 recovery 会话、`PUT /auth/v1/user` 200；旧密码 `invalid_credentials`、新密码可登录；同一链接二次使用 303 带 error（一次性）；审计行 `password_reset_link` 的 `metadata={}`、`reason=NULL`，库内 token/链接检索 0 行；仓库外 `dc-nav-private/dev-seed-accounts.txt` 已更新该账号新密码（UTF-8 无 BOM、4 个种子账号仍全部可登录）。边界：平台 Edge 日志不可读（CLI 无 logs），按可观测范围标注；前端无重置页/入口，浏览器直接打开链接会落 `site_url` 根跳转并丢 hash（spec §10.4「管理员界面一次性展示」缺口，见 T55）；**浏览器全流程待 T55 补 reset 页/入口后复验** |
| F9 | 清理任务真实调度 | Supabase Cron 按计划成功调用（非管理员令牌路径）；失败有 `cleanup_run` 记录 | 部分通过（E-16：dev 已拆 `cleanup-uploads-expired`（`:05`）/`cleanup-uploads-orphans`（`:35`）两条 cron，均 ACTIVE 且带 `timeout_milliseconds := 30000`；手动 `expired`/`all`/热态 `orphans` 均 200 且写 `cleanup_run`。**冷态 `orphans` 仍 502 `UPSTREAM_ERROR`**（OSS ListObjects 2.5s×2 超时后快速失败、仍写 `cleanup_run`；dev 只读对账见 19:40/19:42Z 两次 502 均有审计，修复前 19:35Z 首轮 cron 为 30s pg_net 超时无审计），冷启动加固待另议） |

### 18.7 2026-11-28 行为级核验（E-10）

矩阵共 **99 项**（此前按 98 统计漏了 C13a/C13b 两行，本轮更正）：**通过 48 / 未验证 14 / 未实现 37**（E-11 收尾后）。逐项证据见 §20.1 E-10/E-11（已归档，见 [archive](../archive/member-community-changelog-early.md)），明细如下：

| 结论 | 覆盖项 | 说明 |
| --- | --- | --- |
| 通过（48） | A1–A12、A16–A20、A23、A26–A33、B1–B10、B13、B14、H1、H2、H7、H8、H9、E7、F2–F5 | E-08 只读轮 + E-10 行为轮 + E-11 收尾轮，全部在 dev 实测 |
| 未验证（14） | A22、H3、H6、E1–E5、E8–E10、F1、F6、F8 | A22 需动真实管理员，本轮明确不做；H3 无法合法构造过期 JWT；H6 缺真实下载样本；E 类未开浏览器；F1 未部署 HTTPS；F6 未做全量抓包；F8 未验人工重置 |
| 未实现（37） | A13–A15、A21、A24、A25、A34、B11、B12、B15、B16、C1–C18、H4、H5、H10、H11、E6、F7、F9 | 上传/OSS 链路未落地，标「未实现」不标「待复测」 |

> 视觉美观与交互手感由用户人工验收；上述表格只覆盖可判定行为，不代替审美判断。


