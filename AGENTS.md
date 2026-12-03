# 电创导航 · 项目规则

本文件是「电创导航」所有会话与子代理的项目级约定，叠加在全局 `C:\Users\12187\.dsh\AGENTS.md` 之上；两者冲突时以用户本次指令为准。

## 1. 项目定位与结构

- 定位：大学生电子创新协会的社区站；主站是 `community/`（成员社区 + 资源库），线上由 GitHub Pages 托管。
- 根路径 `/` 只保留极简跳转页：浏览器跳到 `./community/`，不承载资料工作台或交互。根页只用 meta refresh + JS，无 `?v`。
- 主站 `community/`：原生静态 HTML/CSS/JS，无构建、无包管理、无 CDN；本地用 HTTP 服务打开（不要依赖 `file://` 的 Supabase 登录）。
- 共享数据：`data/links.js` 仍是官方资料（器件手册、课业传承、在线工具等）的唯一数据源；社区通过 `../data/links.js` 只读复用，不复制快照。
- 工具：`tools/` 下的独立 HTML 保留；社区官方工具链接由 `resolveOfficialUrl` 把根相对路径归一化后再打开。
- 品牌资产：`assets/logo.png`、`assets/title-sc.ttf`、favicon 系列、`assets/og-image.png` 等继续保留；图标/字体许可文件不得删除。
- 原型：`previews/` 仅作历史与设计参考，不是正式入口。
- 缓存：社区 `community/index.html` 引用的本地资源共用 `?v=N`；CSS/JS/数据/config/vendor 任一变化，全部登记点位同步 +1（点位清单见 §D）。**当前取值的唯一权威见 [docs/contracts/maintenance.md](docs/contracts/maintenance.md) §D，不在本文件硬编码**。根跳转页无 `?v`。
- 前端模块目录 `community/assets/js/v<N>/` 的版本号必须与 `?v=N` 同值（升版含 `git mv` 目录与 import 改动，清单见 [docs/contracts/app-modules.md](docs/contracts/app-modules.md) §7）。

## 2. 数据规则（`data/links.js` 是唯一真实来源）

- 站点内容只认 `data/links.js`。不编造条目、链接、大小、日期、来源、标签；没有真实出处的内容一律不加。
- 沿用现有结构，不擅自改名/改型：
  - 顶层 `site`（`title`/`org`/`subtitle`/`notice`）与 `categories[]`；
  - 分类：`id`、`icon`（数据元信息；社区当前按分类映射图标）、`name`、`description`、`empty`、`items[]`；
  - 条目：`id`（必填、稳定、不重复）、`title`（必填）、`summary`（一句推荐理由）、`url`、`kind`（`tool`/`tutorial`/`site`/`collection`/`driver`）、`pick`（可选，精选）、`urlLabel`（默认「资料下载」）、`pack[]`、`allUrl`、`size`、`format`、`source`、`extractCode`、`expiry`、`tags[]`、`updated`（YYYY-MM-DD）、`links[]`；
  - `pack` 每项：`id`、`title`、`summary`、`url`、`size`、`format`；存量官方 pack 保留，只在 `#/k/<id>` 详情展开，新增外部条目不使用 `pack` 镜像文件。
- `size` 按 1024 进制（MB 一位小数、KB 取整），`format` 缺省时按链接后缀识别。
- 分类归属不能串：资源库分类 id 固定为 `tools`（官方工具）、`lab`（设备实验室）、`ai`（AI）、`hardware-components`（硬件元器件）、`learning-courses`（学习课程）、`software-network`（软件网络）、`collections`（合集）。实验室自研/官方工具进 `tools`；设备、仪器、实验室耗材进 `lab`；AI 工具/模型/课程/实践进 `ai`；元器件、开发板、模块、厂家手册、调试器资料进 `hardware-components`；课程、课业传承、竞赛资料、策展学习路线进 `learning-courses`；软件、开发工具、网络/运维、网站进 `software-network`；外部资源库/导航/合集索引进 `collections`。`hardware/software/learning/docs/heritage` 为历史 id，不再新增条目；旧 `docs/heritage/tools` 已按 `hardware-components/learning-courses/tools` 迁移。成员作品不进资源库；资源库只由官方策展维护，成员不再上传。合集只链接不镜像；精选单条用 `pick:true` 且必须写 `source` 注明出处。
- `tools/` 在数据中按站点根相对路径书写（如 `url: "tools/xxx.html"`）；社区渲染时由 `resolveOfficialUrl` 归一化到 `../tools/`，不要在数据里改成绝对路径或依赖当前 hash 层级。
- 大文件走 GitHub Releases 资产地址，不把大文件提交进网页仓库；不收录盗版/破解。
- `previews/*/` 里的 `links-data.js`、`links.js` 等只是原型用的数据快照副本，**不是正式数据源**，只在对应原型内有效；改正式数据只改 `data/links.js`。
- 新增/修改条目后必须用真实页面核对渲染（分类归属、详情、下载行、资料包 id 直达），并按第 1 节缓存约定把共用 `?v=N` 加一后强刷确认；改数据也不能跳过版本号。

## 3. 社区前端交互与维护基线

- 根 `/` 只负责跳转到 `/community/`；不要把社区功能搬回根跳转页。
- 路由与页面：社区自有 hash 路由；成员中心 `#/me` 为单页内联（资料/内容/账号），公开主页 `#/u/<id>`、资源库 `#/wiki`、详情 `#/p/<id>` 等保持可用；旧深链保留。
- 数据：官方资料只从 `data/links.js` 只读读取；社区内容走 Supabase；不复制官方资料快照。
- 文案：遵守 maintenance §C.1，不写解释性小字/傻瓜式说明；只保留状态、操作、字段标签、错误提示与导航。
- 可访问性基线：键盘焦点可见且归还；dialog 的 Esc/关闭行为正确；`prefers-reduced-motion` 下功能不变；1440/360（宽屏 2550）无横向溢出；输入框 16px 防 iOS 缩放。
- 本地开发与上线：本地用 `python -m http.server 8123 --bind 127.0.0.1 --directory <repo>`；只有按用户明确指令推送并核实 Pages 新版后，才能声称“已上线”。

## 4. previews 是实验原型，不是正式版

- 当前只保留三个桌面原型：`previews/06-product-landing`（产品首页）、`previews/07-community-explore`（社区交流）、`previews/08-knowledge-profiles`（资源库与成员主页）。三者互相真实链接，引用根 `assets/` 品牌资产，均支持 `file://` 直开；仅桌面，≤900px 未设计、未验收。
- 旧 `previews/01`–`05` 原型已按用户决定清理；历史设计取舍只保留在文档说明中，不再恢复旧入口或旧目录。
- 未经用户明确要求，**不得把任何预览目录的文件复制/覆盖到社区主站或根跳转页，也不得把 06–08 合并或直接正式化**。
- 原型自身可改，但只在其目录内改；社区主站与实验页的变更必须分开处理、分开汇报。

## 5. 分工与派工

- **主会话**：只理解意图、拆任务、协调、验收、集成与汇总，**不代替子代理实现**。
- **派工默认省略路由三字段**：`provider` / `model` / `reasoning_effort` 都不传，路由与思考档位由当前运行配置承载。确需覆盖时三者必须一起传——只给 `provider` / `model` 而漏 `reasoning_effort` 会**静默关闭思考**。
- **不按工种分配模型**：前端、后端、脚本、文档、评审统一走同一条运行配置，不再按角色另指模型或推理档位。
- 实现与评审不共用会话；**独立评审/审美 review 必须新上下文，且只在用户需要时启动**，不提前自动做 Review。
- 给子代理的任务要写明：精确路径、允许改动的范围、验收标准、禁止触碰的文件；不要给整个仓库。

## 6. Git 硬性规则

- **`git add`、生成中文 commit message、`git commit`、`git push` 等提交执行动作一律交给主协调指定的唯一集成子代理，主会话不亲自执行。**
- 主会话只做：范围确认（明确本次要入库的精确 paths）、只读核验（`git status`、`git diff`、`git log` 等只读命令）、验收结论汇总。
- **小步提交**：每完成一个可独立验证的小步骤，由主协调指定的唯一集成子代理在检查后中文 commit，无需每次再单独请求提交；只有用户明确要求时才 push。
- 提交前必须：验收通过 + 检查本次精确 paths + `git status` 无临时产物、无截图/日志/脚本废弃物、无敏感文件（token、账号、私密地址）。
- **只有用户明确要求 push 时才由主协调指定的唯一集成子代理执行 push**；不得自行 push，不得自动推送截图或原型。
- **不额外保留目录/zip 备份，以 Git 小步提交作为检查点；未跟踪文件首次提交前不受 Git 保护。**
- 临时产物、验证脚本输出、截图中间文件、敏感文件不入库。
- **`assets/resources/` 是 `.gitignore` 忽略的用户私有目录**：不读取、不修改、不删除、不 `git add`、不提交。它不进版本库，`git status` 默认也不显示（只有 `git status --ignored` 才会列出），核验时不把它当作「未跟踪产物」。

## 7. 编码与路径

- 所有文本文件 **UTF-8 无 BOM**，换行沿用现有文件风格；不得把文件转成 GBK，**不执行 `chcp 936`**，不在命令里切代码页。
- 遇到疑似乱码的旧文件按 CP936 读取，确认后再处理，不要当作损坏覆盖。
- 工作区在 `D:\资料\03-Projects（项目工程）\dianchuang-nav（电创导航）`，路径含中文与全角括号：脚本与命令中一律用引号包裹，避免拼接出错。
- 不往 `C:\Users\12187\Desktop` 等空壳目录写产物。

## 8. 验证要求

- 社区页面必须在本地 HTTP 服务（`http://127.0.0.1:8123/community/`）用真实浏览器实测，至少 **1440 与 360**；涉及宽屏布局或详情占宽时加 **2550**。
- 根 `index.html` 只验证两件事：HTML 含 `./community/` 跳转，浏览器打开 `/` 最终落到 `/community/` 且标题正确。
- 每次至少核对：社区首页/目标页渲染、无横向溢出、CSP 无违规、console/exceptions 无错误、`reduced-motion` 功能不变；资源库官方工具链接必须真实打开 `/tools/*.html` 并 200。
- **不允许仅凭截图或阅读静态代码下结论**；结论要有断言或可复现的操作记录。
- 原型目录有变更时，须同步更新其截图与 `notes.md`，写明本轮改了什么、实测口径与已知不足。
- 不要在文档或汇报里把未实测的行为写成已通过；Pages 构建需重试验证，不把旧缓存当新版。
- 验证频次按 [docs/contracts/maintenance.md](docs/contracts/maintenance.md) §C「验证分层」执行（L0/L1 每轮，L2 按触发条件 / 每 3 轮检查点 / push 前强制）；本节 1440/360 等实测要求保留，于 L2 触发时适用。

## 9. 变更边界

- 未被明确要求的 `previews/`、`tools/`、`data/links.js`、品牌资产（logo/字体/favicon/og-image）、共享配置与仓库根配置（`.nojekyll`、README 的构建约定等）**一律不得顺手修改**。
- 根 `index.html` 只允许是跳转页；社区主站改动在 `community/` 内完成，两者分开验收、分开提交。
- `data/links.js` 与 `tools/` 是社区共享依赖，删除根工作台时不得连带删除；`assets/` 中社区引用的 logo/favicon/字体必须保留。
- 一次任务只动任务里点名的文件；确需越界时先向主会话说明原因并取得确认。
- 新增文件放在任务指定的位置；项目无构建产物目录，不要引入 `dist/`、`node_modules/` 等。
- 改动 UI 文案时保持真实、简洁，不新增宣传性描述；改站点名/副标题需同步 `og-image.png`；社区资源变更按 §1 升 `?v`。

## 10. 维护约定与债务台账

- 长期维护规则、部署纪律（Edge _shared 内联 → 改共享代码必须逐函数全量重部署）、测试入口、缓存版本号、敏感/环境事实与债务台账，统一见 [docs/contracts/maintenance.md](docs/contracts/maintenance.md)。
- **每轮收尾必须更新该文件的债务台账**（新增/关闭项），并在报告与 commit message 中说明；本文件不重复其内容。
- 社区前端不写解释性小字/傻瓜式说明；界面只保留必要状态、操作与字段标签（详见 maintenance §C.1）。
