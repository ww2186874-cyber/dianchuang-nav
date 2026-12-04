# 电创导航 · 成员社区契约（薄索引）

> 本文件是成员社区契约的**索引**。2026-12-02 按 task-18 把原来的四合一文档拆成三份，正文「只搬不改」；旧引用路径 `docs/contracts/member-community.md §x.y` 仍然有效，按下方「章节 → 文件」表定位即可。
>
> 当前版本：**v1.2.69（2026-12-05：S132 顶栏菜单隐藏空分类、首项「全部」、首页卡去分类说明、探索页「作品」页头，`?v=125`）**。完整版本历史、状态说明原文与实施证据见 [changelog](member-community-changelog.md)。资源库成员分享/route-site 作者入口已停用，`#/wiki` 以 [资源库首页与文档式分类页](wiki-rebuild.md#category-pages) 为准；全站壳层/搜索以 [shell-search.md](shell-search.md) 为准。

| 文档 | 收什么 | 什么时候看 |
| --- | --- | --- |
| [member-community-spec.md](member-community-spec.md) | 规格契约：§1–§17 与 §19 | 要改数据模型 / 权限与 RLS / 状态机 / Auth 审批 / 附件与配额 / API / 错误码 / 部署基线时 |
| [member-community-acceptance.md](member-community-acceptance.md) | 验收矩阵：§18（18.1–18.7） | 判断某项算不算通过、找对应证据时 |
| [member-community-changelog.md](member-community-changelog.md) | 版本历史、状态说明原文、§20 变更记录、§20.1 实施证据日志、§20.2 成员主页 IA | 追版本、查某轮改了什么、找 E-xx 证据时 |

## 章节 → 文件

| 章节 | 文件 |
| --- | --- |
| §1 决策总览（D1–D11） | spec |
| §2 MVP 范围与不做项 | spec |
| §3 端到端用户流程 | spec |
| §4 架构与部署基线（含 §4.7 双环境） | spec |
| §5 文件清单与实施路径（含 `community/config.js` 边界、vendor 规则） | spec |
| §6 唯一 owner 规则与并行协作 | spec |
| §7 数据模型（7 表 + `auth.users`；含 §7.5/§7.7 七种类型与 `details` 白名单） | spec |
| §8 权限矩阵与 RLS 规格 | spec |
| §9 状态机（账号 / 内容 / 附件 / 评论） | spec |
| §10 Auth 注册审批与密码找回（无 SMTP） | spec |
| §11 附件上传、核验、配额与清理 | spec |
| §12 API 端点草案与响应约定（含 §12.2.1 `admin-read` 白名单） | spec |
| §13 错误码表 | spec |
| §14 OSS 私有桶、签名与下载安全 | spec |
| §15 备份、隐私、审计与监控 | spec |
| §16 计费：已核实要点、假设与成本估算 | spec |
| §17 分阶段实施清单 | spec |
| §18 验收矩阵（18.1–18.7） | acceptance |
| §19 已知限制与实施前检查项 | spec |
| §20 变更记录（20.1 实施证据日志 / 20.2 成员主页 IA） | changelog |

## 阅读指引

1. 先按上表找到文件，再用章节号检索：正文沿用拆分前的编号，引用「契约 §12.2.1」时直接搜 `12.2.1`。
2. 「能不能做、怎么做」看 spec；「算不算通过」看 acceptance；「什么时候改的、有没有证据」看 changelog。
3. 内容类型共**七种**：`board` / `driver` / `route` / `site` / `model` / `other` / `tool`，以代码 `CONTENT_TYPES` 与迁移 0017/0020/0021 为准；`site` 类型的界面文案统一为「网站推荐」，资源库（`#/wiki`）的「工具与站点」保留原名（该处混官方工具，口径不同），详见 changelog §20.2。
4. 新会话接手时，纪律与拓扑先读 [maintenance.md](maintenance.md)，规格再回到本目录。

## 维护规则

- 规格变更：改 spec 正文，并同轮在 changelog 追加一行（版本 / 日期 / 作者 / 改了什么 / 影响章节）。
- 验收变更：改 acceptance，并同轮在 changelog 追加一行。
- changelog 与 `maintenance-log.md` **只追加**，不改历史行；结论不散落在表外（见 [maintenance.md](maintenance.md) §A 第 7 条、§E）。
- 本索引只在「拆分结构 / 章节归属 / 当前版本行」变化时更新，不承载规格正文。

## 编码约定

- UTF-8 无 BOM；中文全角标点；路径含全角括号时命令中一律加引号（拆分前文档同名条款，迁入本索引保留）。
