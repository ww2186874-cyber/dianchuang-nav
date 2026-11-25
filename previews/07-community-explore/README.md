# 07 · 社区探索原型（仅桌面）

社区只做交流：协会作品发现页（宽松卡片网格）、搜索筛选、独立详情、平铺评论和个人工作台。资料沉淀在 08 知识库，正式社区在 `community/`（需 HTTPS）。

双击 `index.html` 即可用（`file://`，无构建、无 CDN、无外部依赖）。详细设计、实测口径与已知不足见 [notes.md](notes.md)。

## 入口

| 入口 | 地址 |
| --- | --- |
| 社区探索（最新/精选、分类筛选） | `index.html#/explore` |
| 内容详情与评论 | `index.html#/i/<id>` |
| 个人工作台（草稿/已发布/状态/管理） | `index.html#/me?tab=content\|status\|admin` |
| 知识库（资料与学习路线） | `../08-knowledge-profiles/index.html#/wiki` |
| 首页 | `../06-product-landing/index.html` |

## 边界

- 仅桌面；1440 / 1920 / 2552 已验，≤900px 未设计、未验收。
- 内容流只保留成员板卡/驱动项目；官方资料、工具与站点、课业传承、学习路线统一在 08 知识库。
- 成员与评论均为界面演示，不连接真实后端；演示身份只存身份键。
- 发布即公开、无内容预审，管理员只做事后隐藏/恢复/精选；按钮仅说明流程。
- 内容流底部只保留「发布内容」入口（不再有知识库说明小字与「浏览知识库」按钮）；页脚只留品牌/协会信息。

## 复跑

```powershell
python verify.py          # 189 项断言
python verify.py --shots  # 全部通过后重生成 15 张交付截图（explore-1920.png 为历史序列截图，不由脚本重生成）
```

`verify-results.json` 由 `verify.py` 本地生成、不入库；截图清单与设计说明见 `notes.md`。