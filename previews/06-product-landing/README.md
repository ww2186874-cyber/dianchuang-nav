# 电创导航 · 产品官网式首页原型（06-product-landing）

仅桌面的高保真可点击首页原型（实验原型，非正式版）。双击 `index.html`（file://）即可用，无构建/无 CDN/无外部依赖。
详细设计、实测与已知不足见 [notes.md](notes.md)。

## 入口与链接映射（现行：交流在社区、资料沉淀在知识库）

| 首页入口 | 目标 |
| --- | --- |
| 全局导航「首页」（同时是品牌 logo） | 本页 `#top`（当前激活） |
| 全局导航「社区探索」/ 顶栏、首屏、关于「进入社区」 | `../07-community-explore/index.html#/explore`（最新动态、讨论与成员项目交流） |
| 全局导航「知识库」 | `../08-knowledge-profiles/index.html#/wiki`（学习路线 / 器件与手册 / 工具与站点 / 课业传承） |
| 全局导航「关于」 | 本页 `#about` |
| 本页内容按钮：内容入口 / 成员作品 | 本页 `#entries` / `#works`（不混入全局导航） |
| 四入口：板子 / 驱动与代码 | `../07-community-explore/index.html#/explore?cat=hardware\|software`（成员项目） |
| 四入口：学习路线 | `../08-knowledge-profiles/index.html#/wiki`（方向/难度/作者筛选） |
| 四入口：网站与工具 | `../08-knowledge-profiles/index.html#/wiki?tab=sites`（工具与站点分类） |
| 内容入口注脚：器件与手册 / 课业传承 | `../08-knowledge-profiles/index.html#/wiki?tab=docs` / `?tab=heritage` |
| 成员作品卡：板子 / 驱动 | `../07-community-explore/index.html#/i/<id>`（社区交流详情） |
| 成员作品卡：学习路线 | `../08-knowledge-profiles/index.html#/u/c/route/m-starter-route`（完整路线 canonical） |
| 成员作品区注脚：打开知识库 | `../08-knowledge-profiles/index.html#/wiki`（官方资料沉淀在知识库） |
| 个人中心：我的主页（获批成员身份） | `../08-knowledge-profiles/index.html#/u/<me>` |
| 个人中心：个人工作台 | `../07-community-explore/index.html#/me` |
| 个人中心：我的内容 / 账号状态 / 管理台 | `../07-community-explore/index.html#/me?tab=content\|status\|admin` |
| 个人中心：登录 / 注册、退出（演示） | 原型说明对话框（未连接后端） |

## 统一规则

- 三原型顶栏顺序一致：**首页 / 社区探索 / 知识库 / 关于**；品牌 logo 全部回 06 首页。
- **信息架构分工**：社区只做交流（最新动态、讨论、成员项目/作品，板卡/驱动）；知识库沉淀资料
  （学习路线、器件与手册、工具与站点、课业传承），不重复社区正文。
- 演示身份只写入 localStorage 键 `dc-nav-demo-identity-v1`（匿名 / C / A / 管理员，默认匿名），
  06/07/08 共用；不保存真实资料、邮箱或会话。
- 匿名身份点「我的主页」打开登录说明对话框；管理员演示身份无成员公开主页，打开演示说明，
  均不伪造登录成功或公开主页。
- 无旧原型残留链接、无旧社区静态资料分类入口（`cat=learning/tools/docs/heritage`）；07/08 亦为原型，
  正式落地时替换，链接口径不变。
- 首屏布局、视觉与滚动动效为用户已认可版本，本轮未改。

## 宽屏适配

- 1440 保持已认可版式：首屏文本约 750px、标题 64px、入口区约 1056px。
- ≥1600：内容容器 1240px，首屏文本 1040px、视觉 1120px、标题 68–80px，区块/卡片字号提升。
- ≥2200：容器 1520px，首屏文本 1280px、视觉 1440px、标题 96px；≥1800 首屏高度上限 1080px，避免超高视口空白。
- 实测 CSS viewport：1440×1000 / 1920×1080 / 2552×1308（DPR=1，Edge file://）；无横向溢出。

## 复跑验证与截图

```
python verify.py          # 109 项断言（1440 / 1920 / 2552 / reduced-motion，含跨 06/07/08 导航矩阵）
python verify.py --shots  # 断言通过后重生成十张交付截图
```

`verify-results.json` 由 `verify.py` 本地生成、不入库。需本机 Python + Playwright + Edge。