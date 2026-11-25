# vendor · 固定版本 supabase-js（UMD）

本目录存放社区前端运行时唯一第三方依赖：**固定版本**的 supabase-js UMD 产物。
运行时**不走 CDN、不需 npm/构建**；页面只引用本目录下的本地文件。

依据：`docs/contracts/member-community.md` D8、§5.2 A、§5.4。

## 固定版本信息

| 项 | 值 |
| --- | --- |
| 包名 | `@supabase/supabase-js` |
| 版本 | `2.119.2` |
| 上游仓库 | https://github.com/supabase/supabase-js |
| 上游 tag | `v2.119.2` |
| 产物文件 | `supabase-js-2.119.2.min.js` |
| 来源 URL | https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.2/dist/umd/supabase.js |
| 获取日期 | 2026-11-25 |
| 文件字节数 | 221417 |
| SHA256 | `8816af04d9915dbba1882d6f84f0b402dc40268063a63d9c66d24f52f371c263` |
| 全局变量 | `window.supabase`（`supabase.createClient`） |
| 许可 | MIT，见 `LICENSE.supabase-js.txt` |
| 许可来源 | https://raw.githubusercontent.com/supabase/supabase-js/v2.119.2/LICENSE |
| 许可 SHA256 | `334dd6820e2eaeab2064e7c59001b810566728a28a41a7c1dbf69bbee17d0936` |

> 下载仅用于把固定产物落盘到本目录；社区页面运行时不访问 jsdelivr/GitHub，也不连接任何真实 Supabase 项目。

## CSP 兼容性

已核对该 UMD 产物：不含 `eval(`、不含 `new Function`，可在 `script-src 'self'`（无 `unsafe-eval`）下运行。
UMD 包装使用 `globalThis`，不注入远程脚本。

## 校验

```powershell
Get-FileHash -Algorithm SHA256 "community\vendor\supabase-js-2.119.2.min.js"
Get-FileHash -Algorithm SHA256 "community\vendor\LICENSE.supabase-js.txt"
```

结果应与 `SHA256SUMS.txt` 一致（大小写不敏感）。

## 升级规则（契约 §5.4）

1. 选定新的具体 `2.x.y` 版本（禁止 `latest`）。
2. 重新下载 UMD 与对应 tag 的 MIT 许可，覆盖本目录文件，文件名随版本变化。
3. 用 `Get-FileHash -Algorithm SHA256` 重新计算，**同步更新三处**：文件名、本 README、`SHA256SUMS.txt`。
4. 同步更新 `community/index.html` 中 `<script src="vendor/supabase-js-<版本>.min.js?v=N">` 的引用，并把社区 `?v=N` 加一。
5. 在 PR/汇报中给出旧/新哈希与版本差异说明。
6. 不得从 CDN 运行时引用，不得动态 import 远程模块。
