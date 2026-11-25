// 电创导航 · 成员社区 公开配置示例（仅供参考，勿直接当作真实配置）
// 依据：docs/contracts/member-community.md D8、§5.3
//
// 用法：把本文件内容复制到 community/config.js，并将两个占位符替换为
// Supabase 控制台「Project Settings → API」中可公开的值：
//   * supabaseUrl     ：Project URL，形如 https://<project-ref>.supabase.co
//   * supabaseAnonKey ：publishable key（sb_publishable_…）或 legacy anon key（eyJ…，role=anon）
//
// 前端会拒绝以下配置并显示未配置/配置错误提示：
//   * 仍含占位符（YOUR- / <…> / PLACEHOLDER 等）或空白；
//   * URL 非 https://；
//   * service_role key（JWT role=service_role）或 sb_secret_… 秘密 key。
//
// 严禁写入：service_role key、数据库连接串/密码、OSS AccessKeyId/Secret、
// 签名密钥、管理员恢复链接、任何用户私密字段。
window.COMMUNITY_CONFIG = {
  supabaseUrl: "https://YOUR-PROJECT-REF.supabase.co",
  supabaseAnonKey: "YOUR-PUBLISHABLE-KEY"
};
