# 电创导航

大学生电子创新协会的社区站「电创导航」：成员社区与资源库都在 `community/`，根 `/` 只是一张跳转页。线上由 GitHub Pages 托管：<https://ww2186874-cyber.github.io/dianchuang-nav/>

## 站点结构

- `/`：极简跳转页。`index.html` 用 meta refresh 加 `location.replace("./community/")` 跳到社区，不承载任何功能，也没有 `?v`。
- `/community/`：主站，即成员社区。作品页（板卡、驱动、模型、工具、其他）、官方策展资源库（工具、课程与外部资源索引）、内容详情、成员主页。前端是原生静态 HTML / CSS / JS，无构建、无包管理、无 CDN；成员内容后端为 Supabase（`supabase/` 下的 Edge Functions 与 migrations）。

## 目录职责

| 路径 | 职责 |
| --- | --- |
| `community/` | 主站前端：页面、样式、脚本、本地 `vendor/` 依赖与前端测试 |
| `data/links.js` | 官方资料（器件手册、课业传承、在线工具等）的唯一数据源；社区用 `../data/links.js` 只读复用，不复制快照 |
| `tools/` | 实验室自建的独立 HTML 工具，社区按站点根相对路径归一化后打开 |
| `assets/` | 品牌资产：logo、标题字体、favicon、og-image 与许可文件（不得删除） |
| `previews/` | `06-product-landing`、`07-community-explore`、`08-knowledge-profiles` 三个桌面实验原型，仅作设计参考，不是正式入口 |
| `supabase/` | 内容后端：Edge Functions、migrations、后端测试与手工脚本 |
| `docs/contracts/` | 契约与维护文档 |
| `.github/workflows/` | 轻量 CI：只跑静态与纯逻辑检查，不部署、不接密钥 |

## 本地开发

```powershell
python -m http.server 8123 --bind 127.0.0.1 --directory .
```

- 打开 <http://127.0.0.1:8123/community/>；访问 <http://127.0.0.1:8123/> 会跳到社区。
- 本机已配置计划任务保活这个静态服务，不必手工常驻。
- 注册、登录与内容读取依赖 HTTP 与 Supabase；不要用 `file://` 直接打开 `community/index.html`，那样只会看到环境闸门说明。

## 测试与纪律

- 测试入口、各测试脚本的用途与自测口径：`docs/contracts/maintenance.md` §C。
- 部署纪律：Edge Functions 会把 `_shared/` 内联进产物，改共享代码必须逐函数全量重部署，细则见同一文档 §B。
- 社区资源共用同一个 `?v=N`，库内资源任一变化要整组升级并强刷验证；当前取值只看该文档 §D，不在别处硬编码。
- 每轮收尾必须更新该文档的债务台账；提交、写范围与验收规则见 `AGENTS.md`。

## 文档

先看 [docs/README.md](docs/README.md)（文档索引：用途 / 何时读 / 权威性）。主要入口：

| 文档 | 内容 |
| --- | --- |
| `docs/contracts/maintenance.md` | 维护约定、部署纪律、测试入口、缓存版本号、债务台账 |
| `docs/contracts/member-community.md` | 成员社区实施契约（前端页面与后端接口） |
| `docs/contracts/prototype-integration.md` | 06–08 原型整合到主站的记录 |
| `docs/contracts/competition-proposal.md` | 竞赛页提案，未实现 |

## 线上

- GitHub Pages 托管：站点 <https://ww2186874-cyber.github.io/dianchuang-nav/>，社区 <https://ww2186874-cyber.github.io/dianchuang-nav/community/>。
- 仓库根就是 Pages 站点根目录（`/community/` 是它的子路径），静态文件直出，没有构建步骤。
