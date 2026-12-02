# 电创导航 · 当前原型（仅桌面）

本目录只保留三个正在验收的独立原型。它们不是正式版，均可用浏览器直接打开 `index.html`（`file://`），无构建、无 npm、无 CDN、无运行时依赖。

| 目录 | 职责 | 入口 |
| --- | --- | --- |
| `06-product-landing/` | 产品官网式首页：整屏首屏、四个内容入口、成员作品 | `06-product-landing/index.html` |
| `07-community-explore/` | 社区交流：内容流、搜索筛选、独立详情与评论、个人工作台 | `07-community-explore/index.html#/explore` |
| `08-knowledge-profiles/` | 知识库与成员主页：学习路线、器件与手册、工具与站点、课业传承，以及作者公开主页 | `08-knowledge-profiles/index.html#/wiki` |

## 共同规则

- 三页顶栏使用同一组全局导航：**首页 / 社区探索 / 知识库**；品牌与页脚 logo 都回到 06 首页。
- 06/07/08 互相真实链接，品牌资产统一引用根 `assets/`（相对路径 `../../assets/`），不再各自复制一套。
- 仅桌面：1440×1000、1920×1080、2550×1307、2552×1308 为当前验收宽度；≤900px 未设计、未验收，不宣称手机可用。
- 三页均设 `html { scrollbar-gutter: stable; }`，长页有滚动条、短页无滚动条时也保留同一布局宽度，避免跨页顶栏水平跳动。
- 演示身份只写入 localStorage 键 `dc-nav-demo-identity-v1`（匿名 / 成员 / 管理员），三页共用；不保存真实资料或会话。
- `links-data.js` 是 `data/links.js` 的只读快照；`member-data.js`、`comments-data.js`、`routes-data.js` 是界面演示数据。它们都不是正式数据源，改正式内容只改 `data/links.js`。
- 成员内容、评论和站点均为**界面演示**，未连接真实后端；按钮只做流程说明，不伪造发布成功。
- 不把预览文件复制到根正式页，不把 06/07/08 合并或直接正式化。根 `/` 只是跳转页（meta refresh + JS 跳到 `./community/`）；主站是 `community/`（成员社区 + 资源库，需 HTTPS）。

## 测试

在仓库根目录运行：

```powershell
python "previews\06-product-landing\verify.py" --shots
python "previews\07-community-explore\verify.py" --shots
python "previews\08-knowledge-profiles\verify.py" --shots
```

当前断言数分别为 06：109、07：191、08：199；`--shots` 会重生成各自交付截图。`verify-results.json` 由脚本本地生成、不入库。脚本需要本机 Python + Playwright + Edge。

## 旧原型

`01-master-detail`、`02-command-palette`、`03-section-catalog`、`04-fused-workbench`、`05-unified-workbench` 已按用户决定清理。01–04 仍可从 Git 历史追溯；05 未跟踪，清理后不再保留额外副本。当前三原型不再引用旧目录或旧入口。