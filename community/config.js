// 电创导航 · 成员社区 公开配置（已填 Public URL + publishable key）
// 依据：docs/contracts/member-community.md D8、§5.3
//
// 本文件只允许两项可公开信息：Supabase 项目 URL 与 publishable/anon key。
// 已由集成 owner 填入真实项目的公开配置；页面可进入注册/登录/审批流程。
// 不把“前端能读到此 key”当作安全措施；安全性依赖 RLS 与 Edge 函数内二次校验。
//
// 严禁写入：service_role key、数据库连接串/密码、OSS AccessKeyId/Secret、
// 签名密钥、管理员恢复链接、任何用户私密字段。
window.COMMUNITY_CONFIG = {
  supabaseUrl: "https://dlveuxllnuydzlpmzcqn.supabase.co",
  supabaseAnonKey: "sb_publishable_hr4Ek7d4n35dv4Qgs9n1oQ_lrsif8kX"
};
