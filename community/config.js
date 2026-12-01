// 电创导航 · 成员社区 公开配置（双环境）
// 依据：docs/contracts/member-community.md D8、§5.3；环境分离方案（S92）
//
// 本文件只允许两项可公开信息：Supabase 项目 URL 与 publishable key（dev/prod 同格式）。
// 环境判定：浏览器的 location.hostname 为 127.0.0.1 / localhost（含 ::1）→ dev 项目；
//           其余 hostname（GitHub Pages 等）→ prod 项目原值（逐字保留，未做任何改写）。
// 读取方式不变：api.js / tool-run.js 仍读 window.COMMUNITY_CONFIG.supabaseUrl / supabaseAnonKey；
// env 只是公开的环境标记，便于排查，不参与鉴权。
//
// 严禁写入：service_role key、数据库连接串/密码、OSS AccessKeyId/Secret、
// 签名密钥、管理员恢复链接、任何用户私密字段。
(function () {
  var DEV = {
    supabaseUrl: "https://wkmhpfcsgixhxoabhwns.supabase.co",
    supabaseAnonKey: "sb_publishable_XxaOPwCj_4OSHM6p9Ur_vg_HcBplrVI"
  };
  var PROD = {
    supabaseUrl: "https://dlveuxllnuydzlpmzcqn.supabase.co",
    supabaseAnonKey: "sb_publishable_hr4Ek7d4n35dv4Qgs9n1oQ_lrsif8kX"
  };
  var host = (typeof location !== "undefined" && location.hostname) || "";
  var isLocal = host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
  var active = isLocal ? DEV : PROD;
  window.COMMUNITY_CONFIG = {
    supabaseUrl: active.supabaseUrl,
    supabaseAnonKey: active.supabaseAnonKey,
    env: isLocal ? "dev" : "prod"
  };
})();