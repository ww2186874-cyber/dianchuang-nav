/* 电创导航 · 成员社区 API 封装
 * 依据：docs/contracts/member-community.md §10、§12、§13、§5.3
 *
 * 职责：
 *   * 读取并校验公开配置（占位符 / service_role 拒绝）；
 *   * 创建 supabase-js 客户端（仅 anon/publishable key）；
 *   * Auth：signUp / signInWithPassword / signOut / getSession / onAuthStateChange；
 *   * 本人资料：显式列 select（禁止 select=*）；
 *   * 三个 Edge 函数统一经 supabase.functions.invoke 调用，解包 {ok,data,request_id}
 *     与 {error:{code,message,request_id}}，映射 16 个错误码 + 网络/会话过期；
 *   * 不记录任何私密字段、令牌、邮箱、密码到日志或 localStorage。
 *
 * 安全边界在后端：前端只做引导与友好提示，不做权限判定依据。
 */
(function () {
  "use strict";

  // ── 错误码友好文案（契约 §13 的 16 码 + 前端传输/配置类别） ──
  var ERROR_MESSAGES = {
    VALIDATION_FAILED: "提交的信息不合法，请检查各字段后重试。",
    UNAUTHENTICATED: "登录已过期，请重新登录。",
    ACCOUNT_PENDING: "账号正在等待管理员审批。",
    ACCOUNT_REJECTED: "申请未通过，可修改资料后重新提交。",
    ACCOUNT_DISABLED: "账号已停用，请联系管理员。",
    ACCOUNT_DELETING: "账号正在删除，无法操作。",
    FORBIDDEN: "没有权限执行该操作。",
    NOT_FOUND: "内容不存在或不可见。",
    STATE_CONFLICT: "当前状态已变化，请刷新后重试。",
  TOOL_HTML_REQUIRED: "工具帖需要 1 个 HTML 文件。",
    FILE_TOO_LARGE: "文件超过大小限制。",
    FILE_TYPE_UNSUPPORTED: "不支持的文件类型。",
    QUOTA_EXCEEDED: "配额不足。",
    UPLOAD_VERIFY_FAILED: "上传核验失败，请重新上传。",
    RATE_LIMITED: "请求过于频繁，请稍后再试。",
    INTERNAL: "服务器内部错误，请稍后重试。",
    UPSTREAM_ERROR: "后端服务暂时不可用，请稍后重试。",
    NETWORK: "网络异常或后端不可达，请检查网络后重试。",
    NOT_CONFIGURED: "社区后端尚未配置，暂不能使用该功能。",
    INVALID_CREDENTIALS: "邮箱或密码不正确。",
    EMAIL_EXISTS: "该邮箱已注册，请直接登录；忘记密码请联系管理员。",
    WEAK_PASSWORD: "密码至少 8 位，请加长后重试。",
    INVALID_EMAIL: "邮箱格式不正确。",
    EMAIL_NOT_CONFIRMED: "该账号需要邮件确认，但第一版未开通邮件服务，请联系管理员。",
    SIGNUP_DISABLED: "当前项目未开放注册，请联系管理员。",
    AUTH_ERROR: "操作失败，请稍后重试或联系管理员。"
  };

  function friendly(err) {
    if (!err) return ERROR_MESSAGES.INTERNAL;
    return ERROR_MESSAGES[err.code] || err.message || ERROR_MESSAGES.INTERNAL;
  }

  function makeError(code, requestId, extra) {
    var e = { code: code, message: ERROR_MESSAGES[code] || "", requestId: requestId || "" };
    if (extra) { for (var k in extra) { if (Object.prototype.hasOwnProperty.call(extra, k)) e[k] = extra[k]; } }
    return e;
  }

  function genRequestId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
    } catch (_) { /* ignore */ }
    // 退路：时间戳 + 随机串，仍匹配服务端 [A-Za-z0-9._:-]{1,64}
    return "web-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  // ── 配置校验（D8 / §5.3） ──
  var PLACEHOLDER_MARKERS = ["<", ">", "YOUR-", "PLACEHOLDER", "TODO", "REPLACE-ME", "CHANGEME"];
  function hasPlaceholder(s) {
    if (!s) return true;
    if (/\s/.test(s)) return true;
    var up = s.toUpperCase();
    for (var i = 0; i < PLACEHOLDER_MARKERS.length; i++) {
      if (up.indexOf(PLACEHOLDER_MARKERS[i]) !== -1) return true;
    }
    return false;
  }

  // 拒绝 service_role / secret key（不输出 key 内容）
  function isForbiddenKey(key) {
    if (key.indexOf("sb_secret_") === 0) return true;
    if (key.indexOf("eyJ") === 0) {
      try {
        var parts = key.split(".");
        if (parts.length >= 2) {
          var b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
          while (b64.length % 4) b64 += "=";
          var json = decodeURIComponent(escape(window.atob(b64)));
          var payload = JSON.parse(json);
          if (payload && payload.role === "service_role") return true;
        }
      } catch (_) { /* 解析失败不阻断；由后端 RLS 兜底 */ }
    }
    return false;
  }

  var cfg = window.COMMUNITY_CONFIG || {};
  var url = typeof cfg.supabaseUrl === "string" ? cfg.supabaseUrl.trim() : "";
  var key = typeof cfg.supabaseAnonKey === "string" ? cfg.supabaseAnonKey.trim() : "";
  var configState = { configured: false, reason: "" };

  if (!url || !key) {
    configState.reason = "缺少 Supabase 项目地址或 publishable key。";
  } else if (hasPlaceholder(url) || hasPlaceholder(key)) {
    configState.reason = "config.js 仍为占位符，请填入真实项目的公开地址与 publishable/anon key。";
  } else if (!/^https:\/\//i.test(url)) {
    configState.reason = "Supabase 地址必须为 https://。";
  } else if (isForbiddenKey(key)) {
    configState.reason = "配置错误：禁止使用 service_role/secret key，请改用 publishable/anon key。";
  } else {
    configState.configured = true;
  }

  var client = null;
  if (configState.configured && window.supabase && typeof window.supabase.createClient === "function") {
    try {
      client = window.supabase.createClient(url, key, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false, // 社区用 hash 路由，避免与 URL token 解析冲突
          storageKey: "dc-community-auth"
        }
      });
    } catch (_) {
      client = null;
      configState.configured = false;
      configState.reason = "初始化 Supabase 客户端失败，请检查配置。";
    }
  } else if (configState.configured) {
    configState.configured = false;
    configState.reason = "未加载到 supabase-js vendor，请确认 community/vendor 文件存在。";
  }

  function notConfigured() { return makeError("NOT_CONFIGURED", ""); }

  // ── 统一 Edge 函数调用（supabase.functions.invoke） ──
  function readRetryAfter(response) {
    try {
      var v = response.headers.get("Retry-After");
      if (v) { var n = parseInt(v, 10); if (isFinite(n) && n > 0) return n; }
    } catch (_) { /* ignore */ }
    return undefined;
  }

  function statusToCode(status) {
    if (status === 401) return "UNAUTHENTICATED";
    if (status === 403) return "FORBIDDEN";
    if (status === 404) return "NOT_FOUND";
    if (status === 409) return "STATE_CONFLICT";
    if (status === 429) return "RATE_LIMITED";
    if (status === 502 || status === 503 || status === 504) return "UPSTREAM_ERROR";
    return "INTERNAL";
  }

  async function callFunction(name, body) {
    var rid = genRequestId();
    if (!client) return { ok: false, error: notConfigured() };
    var res;
    try {
      res = await client.functions.invoke(name, {
        body: body || {},
        headers: { "X-Request-Id": rid }
      });
    } catch (_) {
      return { ok: false, error: makeError("NETWORK", rid) };
    }
    var data = res && res.data;
    var error = res && res.error;

    if (!error) {
      if (data && data.ok === true) {
        return { ok: true, data: data.data, requestId: data.request_id || rid };
      }
      return { ok: false, error: makeError("INTERNAL", rid, { message: "响应格式异常" }) };
    }

    // FunctionsHttpError：context 为未读 body 的 Response（已核对 vendor 2.119.2）
    if (error.name === "FunctionsHttpError" && error.context) {
      var status = error.context.status;
      var payload = null;
      try { payload = await error.context.json(); } catch (_) { payload = null; }
      var e = payload && payload.error;
      if (e && typeof e.code === "string") {
        return {
          ok: false,
          error: {
            code: e.code,
            message: typeof e.message === "string" ? e.message : "",
            requestId: e.request_id || rid,
            httpStatus: status,
            retryAfter: readRetryAfter(error.context)
          }
        };
      }
      return { ok: false, error: makeError(statusToCode(status), rid, { httpStatus: status }) };
    }

    // 网络 / 中继错误
    if (error.name === "FunctionsFetchError" || error.name === "FunctionsRelayError") {
      return { ok: false, error: makeError("NETWORK", rid) };
    }
    return { ok: false, error: makeError("INTERNAL", rid) };
  }

  // ── Auth 错误映射（不暴露原始英文栈） ──
  function mapAuthError(error) {
    var msg = (error && error.message) ? String(error.message) : "";
    var code = (error && error.code) ? String(error.code) : "";
    var status = error && error.status;
    var low = msg.toLowerCase();
    if (error && error.name === "AuthRetryableFetchError") return makeError("NETWORK", "");
    if (low.indexOf("invalid login credentials") !== -1 || code === "invalid_credentials") return makeError("INVALID_CREDENTIALS", "");
    if (low.indexOf("already registered") !== -1 || low.indexOf("already been registered") !== -1 || code === "user_already_exists" || code === "email_exists") return makeError("EMAIL_EXISTS", "");
    if (low.indexOf("password should be at least") !== -1 || code === "weak_password") return makeError("WEAK_PASSWORD", "");
    if (low.indexOf("unable to validate email") !== -1 || low.indexOf("invalid email") !== -1 || code === "validation_failed") return makeError("INVALID_EMAIL", "");
    if (low.indexOf("email not confirmed") !== -1 || code === "email_not_confirmed") return makeError("EMAIL_NOT_CONFIRMED", "");
    if (low.indexOf("signups not allowed") !== -1 || low.indexOf("signup is disabled") !== -1 || code === "signup_disabled") return makeError("SIGNUP_DISABLED", "");
    if (status === 429 || low.indexOf("for security purposes") !== -1 || low.indexOf("rate limit") !== -1 || code === "over_request_rate_limit") return makeError("RATE_LIMITED", "");
    return makeError("AUTH_ERROR", "");
  }

  function mapDbError(error) {
    var code = (error && error.code) ? String(error.code) : "";
    var msg = (error && error.message) ? String(error.message).toLowerCase() : "";
    if (code === "PGRST301" || msg.indexOf("jwt expired") !== -1 || msg.indexOf("jwt") !== -1) return makeError("UNAUTHENTICATED", "");
    if (code === "42501") return makeError("FORBIDDEN", "");
    return makeError("UPSTREAM_ERROR", "");
  }

  // ── Auth 封装 ──
  async function signUp(email, password) {
    if (!client) return { ok: false, error: notConfigured() };
    try {
      var r = await client.auth.signUp({ email: email, password: password });
      if (r.error) return { ok: false, error: mapAuthError(r.error) };
      return { ok: true, data: { user: r.data && r.data.user, session: r.data && r.data.session } };
    } catch (_) {
      return { ok: false, error: makeError("NETWORK", "") };
    }
  }

  async function signIn(email, password) {
    if (!client) return { ok: false, error: notConfigured() };
    try {
      var r = await client.auth.signInWithPassword({ email: email, password: password });
      if (r.error) return { ok: false, error: mapAuthError(r.error) };
      return { ok: true, data: { user: r.data && r.data.user, session: r.data && r.data.session } };
    } catch (_) {
      return { ok: false, error: makeError("NETWORK", "") };
    }
  }

  async function signOut() {
    if (!client) return;
    try { await client.auth.signOut(); } catch (_) { /* ignore */ }
  }

  async function getSession() {
    if (!client) return null;
    try {
      var r = await client.auth.getSession();
      return (r.data && r.data.session) || null;
    } catch (_) { return null; }
  }

  function onAuthChange(cb) {
    if (!client) return function () {};
    try {
      var sub = client.auth.onAuthStateChange(function (event, session) { cb(event, session); });
      return function () { try { sub.data.subscription.unsubscribe(); } catch (_) { /* ignore */ } };
    } catch (_) { return function () {}; }
  }

  // ── 本人资料（显式列；禁止 select=*） ──
  async function getMyProfile() {
    if (!client) return { ok: false, error: notConfigured() };
    var session = await getSession();
    if (!session) return { ok: false, error: makeError("UNAUTHENTICATED", "") };
    try {
      var r = await client.from("profiles")
        .select("id,status,nickname,avatar_attachment_id,created_at")
        .eq("id", session.user.id)
        .maybeSingle();
      if (r.error) return { ok: false, error: mapDbError(r.error) };
      return { ok: true, data: r.data }; // 可能为 null（已注册未申请）
    } catch (_) {
      return { ok: false, error: makeError("NETWORK", "") };
    }
  }

  async function getMyPrivate() {
    if (!client) return { ok: false, error: notConfigured() };
    var session = await getSession();
    if (!session) return { ok: false, error: makeError("UNAUTHENTICATED", "") };
    try {
      var r = await client.from("profile_private")
        .select("user_id,real_name,student_id,apply_note,contact")
        .eq("user_id", session.user.id)
        .maybeSingle();
      if (r.error) return { ok: false, error: mapDbError(r.error) };
      return { ok: true, data: r.data };
    } catch (_) {
      return { ok: false, error: makeError("NETWORK", "") };
    }
  }

  // ── 三个 Edge 函数 ──
  function apply(fields) {
    // apply_note / contact 始终带键（空串→服务端归一为 null），与 provided 标志语义一致
    return callFunction("account-apply", {
      nickname: fields.nickname,
      real_name: fields.real_name,
      student_id: fields.student_id,
      apply_note: fields.apply_note == null ? "" : String(fields.apply_note),
      contact: fields.contact == null ? "" : String(fields.contact)
    });
  }

  function adminRead(action, opts) {
    opts = opts || {};
    var body = { action: action, limit: opts.limit || 50, offset: opts.offset || 0 };
    if (opts.targetUserId) body.target_user_id = opts.targetUserId;
    if (opts.status) body.status = opts.status;
    if (opts.q) body.q = opts.q;
    if (opts.type) body.type = opts.type;
    if (opts.sort) body.sort = opts.sort;
    if (opts.actionFilter) body.action_filter = opts.actionFilter;
    if (opts.kind) body.kind = opts.kind;
    if (opts.authorId) body.author_id = opts.authorId;
    return callFunction("admin-read", body);
  }

  function adminDashboardCounts() {
    return callFunction("admin-read", { action: "dashboard_counts" });
  }

  function adminContentWrite(action, opts) {
    opts = opts || {};
    var body = { action: action, reason: opts.reason || "管理员操作" };
    if (action === "delete" || action === "purge") body.post_id = opts.postId;
    else body.post_ids = opts.postIds || [];
    return callFunction("admin-content-write", body);
  }

  function adminReview(targetUserId, decision, reason) {
    var body = { target_user_id: targetUserId, decision: decision };
    if (decision !== "approve" && reason) body.reason = reason;
    return callFunction("admin-review", body);
  }

  /* T56：管理员删除账号（服务端要求精确确认串；目标为管理员一律 FORBIDDEN）。 */
  function accountDelete(targetUserId) {
    return callFunction("account-delete", {
      target_user_id: targetUserId,
      confirm: "DELETE_MY_ACCOUNT"
    });
  }

  /* T55：管理员生成一次性密码恢复链接（不落库；redirect_to 必须在后端白名单内）。 */
  function adminPasswordReset(targetUserId, redirectTo) {
    var body = { target_user_id: targetUserId };
    if (redirectTo) body.redirect_to = redirectTo;
    return callFunction("admin-password-reset", body);
  }

  // ── 公开读 / 成员写 / 评论 / 管理（v1.2.0 内容切片） ──
  // 全部显式列；posts→profiles 仅一条 FK（author_id），无需 hint；
  // 不嵌入 attachments（本阶段无 OSS），避免双向 FK 歧义与 N+1。
  /* 列表附带评论数：嵌入 comments(id) + 显式限定 comments.status=eq.published，
   * 前端按嵌入行数得出评论数（契约 prototype-integration §12.3）。
   * 为什么不用 comments(count)：真实 dev 实测 —— PostgREST 顶层聚合返回
   * 400 PGRST123（项目未开启 db-aggregates），嵌入 count() 返回
   * 401/42501 permission denied for table comments（anon 只有列级 SELECT 授权）。
   * 本方案只读既有表与既有列授权，不建聚合表、不加 SQL/Edge、不改权限。 */
  var POST_LIST_COLS = "id,type,title,summary,details,published_at,updated_at,is_featured,author_id,author:profiles(id,nickname,avatar_attachment_id),comments(id)";
  /* 详情/编辑页显式嵌入附件元数据：只从 posts 侧嵌入（唯一 FK post_id），
   * 显式列不含 object_key（0011 也不授权该列）；列表查询保持不嵌，避免 N+1。 */
  var ATTACHMENT_COLS = "id,kind,file_name,mime_type,size_bytes,status";
  var POST_DETAIL_COLS = "id,type,title,summary,details,status,published_at,created_at,updated_at,is_featured,author_id,author:profiles(id,nickname,avatar_attachment_id,bio,direction,homepage_url,status),attachments(" + ATTACHMENT_COLS + ")";
  var MY_POST_COLS = "id,type,title,summary,details,status,published_at,updated_at,is_featured,author_id";
  var MY_POST_DETAIL_COLS = MY_POST_COLS + ",attachments(" + ATTACHMENT_COLS + ")";
  var COMMENT_COLS = "id,body,created_at,author_id,author:profiles(id,nickname)";
  var PUBLIC_PROFILE_COLS = "id,nickname,avatar_attachment_id,bio,direction,homepage_url,status,created_at";

  async function requireUid() {
    var session = await getSession();
    return session ? session.user.id : null;
  }

  function dbResult(r) {
    if (r.error) return { ok: false, error: mapDbError(r.error) };
    return { ok: true, data: r.data };
  }

  // 嵌入的评论行可能是 [{id}]（本项目实际形状）、[{count}] 或缺失；
  // 一律归一为 >=0 的整数，绝不把 undefined / [object Object] 交给渲染层。
  function commentCountOf(row) {
    var agg = row && row.comments;
    var n = null;
    if (Array.isArray(agg)) {
      n = agg.length;
    } else if (agg && typeof agg === "object" && typeof agg.count === "number") {
      n = agg.count;
    }
    return (typeof n === "number" && isFinite(n) && n > 0) ? Math.floor(n) : 0;
  }

  function withCommentCount(rows) {
    if (!Array.isArray(rows)) return rows;
    rows.forEach(function (row) {
      if (!row || typeof row !== "object") return;
      row.comment_count = commentCountOf(row);
      delete row.comments; // 嵌入行不外泄，渲染层只认 comment_count
    });
    return rows;
  }

  // 公开列表：类型/标签/标题筛选 + 分页（range）；featured 仅社区精选；含评论数
  async function listPublished(opts) {
    opts = opts || {};
    if (!client) return { ok: false, error: notConfigured() };
    var limit = opts.limit || 20;
    var offset = opts.offset || 0;
    var timer = null;
    var controller = null;
    try {
      var q = client.from("posts").select(POST_LIST_COLS).eq("status", "published");
      if (opts.featured) q = q.eq("is_featured", true);
      if (opts.type) q = q.eq("type", opts.type);
      if (opts.authorId) q = q.eq("author_id", opts.authorId);
      if (opts.title) q = q.ilike("title", "%" + opts.title + "%");
      // jsonb 包含需 JSON 字面量 cs.["tag"]；传数组会被 supabase 转成 Postgres 数组字面量 cs.{tag}（错误）
      if (opts.tag) q = q.contains("details->tags", JSON.stringify([opts.tag]));
      q = q.eq("comments.status", "published"); // 嵌入筛选只作用于评论行，不影响父行
      q = q.order("published_at", { ascending: false }).range(offset, offset + limit - 1);
      if (typeof AbortController === "function" && typeof q.abortSignal === "function") {
        controller = new AbortController();
        timer = setTimeout(function () { try { controller.abort(); } catch (_) { /* ignore */ } }, 15000);
        q = q.abortSignal(controller.signal);
      }
      var r = await q;
      if (r.error) return { ok: false, error: mapDbError(r.error) };
      return { ok: true, data: withCommentCount(r.data) };
    } catch (_) { return { ok: false, error: makeError("NETWORK", "") }; }
    finally { if (timer) clearTimeout(timer); }
  }

  async function getPost(id) {
    if (!client) return { ok: false, error: notConfigured() };
    try {
      var r = await client.from("posts").select(POST_DETAIL_COLS).eq("id", id).maybeSingle();
      return dbResult(r);
    } catch (_) { return { ok: false, error: makeError("NETWORK", "") }; }
  }

  async function listComments(postId) {
    if (!client) return { ok: false, error: notConfigured() };
    try {
      var r = await client.from("comments").select(COMMENT_COLS)
        .eq("post_id", postId).eq("status", "published")
        .order("created_at", { ascending: true });
      return dbResult(r);
    } catch (_) { return { ok: false, error: makeError("NETWORK", "") }; }
  }

  async function getPublicProfile(id) {
    if (!client) return { ok: false, error: notConfigured() };
    try {
      var r = await client.from("profiles").select(PUBLIC_PROFILE_COLS).eq("id", id).maybeSingle();
      return dbResult(r);
    } catch (_) { return { ok: false, error: makeError("NETWORK", "") }; }
  }

  async function listMyPosts() {
    if (!client) return { ok: false, error: notConfigured() };
    var uid = await requireUid();
    if (!uid) return { ok: false, error: makeError("UNAUTHENTICATED", "") };
    try {
      var r = await client.from("posts").select(MY_POST_COLS)
        .eq("author_id", uid).order("updated_at", { ascending: false }).limit(100);
      if (r.error) return { ok: false, error: mapDbError(r.error) };
      /* 管理员软删除的帖子仍能被作者 RLS 读到；本人列表不展示 deleted。 */
      var rows = Array.isArray(r.data)
        ? r.data.filter(function (row) { return row && row.status !== "deleted"; })
        : r.data;
      return { ok: true, data: rows };
    } catch (_) { return { ok: false, error: makeError("NETWORK", "") }; }
  }

  async function getMyPost(id) {
    if (!client) return { ok: false, error: notConfigured() };
    var uid = await requireUid();
    if (!uid) return { ok: false, error: makeError("UNAUTHENTICATED", "") };
    try {
      var r = await client.from("posts").select(MY_POST_DETAIL_COLS).eq("id", id).eq("author_id", uid).maybeSingle();
      return dbResult(r);
    } catch (_) { return { ok: false, error: makeError("NETWORK", "") }; }
  }

  /* ══════════ S94：服务端分页 / 计数 / 搜索（RPC，security invoker，RLS 生效） ══════════
   * 0027 迁移提供 posts_list_published / posts_count_published / posts_counts_published /
   * posts_list_mine / posts_count_mine / posts_counts_mine；limit 在函数内夹紧，
   * 前端只做游标推进（键集分页），首屏成本与总条数无关。 */
  async function rpcCall(name, args) {
    if (!client) return { ok: false, error: notConfigured() };
    try {
      var r = await client.rpc(name, args || {});
      if (r.error) return { ok: false, error: mapDbError(r.error) };
      return { ok: true, data: r.data };
    } catch (_) { return { ok: false, error: makeError("NETWORK", "") }; }
  }

  function pageResult(rows, limit, tsField) {
    var list = Array.isArray(rows) ? rows : [];
    list.forEach(function (row) {
      if (!row || typeof row !== "object") return;
      row.comment_count = Number(row.comment_count) || 0;
    });
    var last = list.length ? list[list.length - 1] : null;
    return {
      rows: list,
      has_more: list.length === limit,
      cursor: last ? { ts: last[tsField], id: last.id } : null
    };
  }

  async function listPublishedPage(opts) {
    opts = opts || {};
    var limit = Math.min(Math.max(opts.limit || 20, 1), 50);
    var sort = opts.sort === "updated" ? "updated" : "published";
    var r = await rpcCall("posts_list_published", {
      p_type: opts.type || null,
      p_types: opts.types || null,
      p_q: opts.q ? String(opts.q).trim() || null : null,
      p_tag: opts.tag || null,
      p_author: opts.authorId || null,
      p_cursor_published: opts.cursor ? opts.cursor.ts : null,
      p_cursor_id: opts.cursor ? opts.cursor.id : null,
      p_limit: limit,
      p_sort: sort
    });
    if (!r.ok) return r;
    /* 契约 1.2：p_sort=updated 时键集按 updated_at，游标值仍走 p_cursor_published 字段 */
    return { ok: true, data: pageResult(r.data, limit, sort === "updated" ? "updated_at" : "published_at") };
  }

  async function countPublished(opts) {
    opts = opts || {};
    var r = await rpcCall("posts_count_published", {
      p_type: opts.type || null,
      p_types: opts.types || null,
      p_q: opts.q ? String(opts.q).trim() || null : null,
      p_tag: opts.tag || null,
      p_author: opts.authorId || null
    });
    if (!r.ok) return r;
    return { ok: true, data: Number(r.data) || 0 };
  }

  async function publishedTypeCounts(opts) {
    opts = opts || {};
    var r = await rpcCall("posts_counts_published", {
      p_types: opts.types || null,
      p_q: opts.q ? String(opts.q).trim() || null : null,
      p_tag: opts.tag || null,
      p_author: opts.authorId || null
    });
    if (!r.ok) return r;
    var map = {};
    (Array.isArray(r.data) ? r.data : []).forEach(function (row) {
      if (row && row.type) map[row.type] = Number(row.n) || 0;
    });
    return { ok: true, data: map };
  }

  async function listMyPostsPage(opts) {
    opts = opts || {};
    var limit = Math.min(Math.max(opts.limit || 20, 1), 100);
    var r = await rpcCall("posts_list_mine", {
      p_status: opts.status || null,
      p_types: opts.types || null,
      p_q: opts.q ? String(opts.q).trim() || null : null,
      p_cursor_updated: opts.cursor ? opts.cursor.ts : null,
      p_cursor_id: opts.cursor ? opts.cursor.id : null,
      p_limit: limit
    });
    if (!r.ok) return r;
    return { ok: true, data: pageResult(r.data, limit, "updated_at") };
  }

  /* S144/F2：本人评论（含 hidden；帖子不可见时 post_title/post_status 为 null）。键集 created_at desc, id desc。 */
  async function listMyComments(opts) {
    opts = opts || {};
    var limit = Math.min(Math.max(opts.limit || 20, 1), 100);
    var r = await rpcCall("comments_list_mine", {
      p_status: opts.status || null,
      p_cursor_created: opts.cursor ? opts.cursor.created_at : null,
      p_cursor_id: opts.cursor ? opts.cursor.id : null,
      p_limit: limit
    });
    if (!r.ok) return r;
    var rows = Array.isArray(r.data) ? r.data : [];
    var last = rows.length ? rows[rows.length - 1] : null;
    return {
      ok: true,
      data: {
        rows: rows,
        has_more: rows.length === limit,
        cursor: last ? { created_at: last.created_at, id: last.id } : null
      }
    };
  }

  async function countMyPosts(opts) {
    opts = opts || {};
    var r = await rpcCall("posts_count_mine", {
      p_status: opts.status || null,
      p_types: opts.types || null,
      p_q: opts.q ? String(opts.q).trim() || null : null
    });
    if (!r.ok) return r;
    return { ok: true, data: Number(r.data) || 0 };
  }

  async function myPostCounts() {
    var r = await rpcCall("posts_counts_mine", {});
    if (!r.ok) return r;
    return { ok: true, data: Array.isArray(r.data) ? r.data : [] };
  }

  async function createDraft(fields) {
    if (!client) return { ok: false, error: notConfigured() };
    var uid = await requireUid();
    if (!uid) return { ok: false, error: makeError("UNAUTHENTICATED", "") };
    try {
      var r = await client.from("posts").insert({
        author_id: uid, type: fields.type, title: fields.title,
        summary: fields.summary || null, details: fields.details, status: "draft"
      }).select("id,type,title,status");
      if (r.error) return { ok: false, error: mapDbError(r.error) };
      if (!r.data || !r.data.length) return { ok: false, error: makeError("FORBIDDEN", "") };
      return { ok: true, data: r.data[0] };
    } catch (_) { return { ok: false, error: makeError("NETWORK", "") }; }
  }

  async function updateDraft(id, fields) {
    if (!client) return { ok: false, error: notConfigured() };
    var uid = await requireUid();
    if (!uid) return { ok: false, error: makeError("UNAUTHENTICATED", "") };
    try {
      // 仅 title/summary/details；不得带 status（列权限/RLS）
      var r = await client.from("posts").update({
        title: fields.title, summary: fields.summary || null, details: fields.details
      }).eq("id", id).eq("author_id", uid).eq("status", "draft").select("id,status");
      if (r.error) return { ok: false, error: mapDbError(r.error) };
      if (!r.data || !r.data.length) return { ok: false, error: makeError("STATE_CONFLICT", "") };
      return { ok: true, data: r.data[0] };
    } catch (_) { return { ok: false, error: makeError("NETWORK", "") }; }
  }

  async function updateMyProfile(fields) {
    if (!client) return { ok: false, error: notConfigured() };
    var uid = await requireUid();
    if (!uid) return { ok: false, error: makeError("UNAUTHENTICATED", "") };
    try {
      // 仅 RLS 允许的公开列；不含 status/quota/avatar
      var r = await client.from("profiles").update({
        nickname: fields.nickname, bio: fields.bio || null,
        direction: fields.direction || null, homepage_url: fields.homepage_url || null
      }).eq("id", uid).select("id,nickname,bio,direction,homepage_url");
      if (r.error) return { ok: false, error: mapDbError(r.error) };
      if (!r.data || !r.data.length) return { ok: false, error: makeError("FORBIDDEN", "") };
      return { ok: true, data: r.data[0] };
    } catch (_) { return { ok: false, error: makeError("NETWORK", "") }; }
  }

  async function deleteMyComment(id) {
    if (!client) return { ok: false, error: notConfigured() };
    var uid = await requireUid();
    if (!uid) return { ok: false, error: makeError("UNAUTHENTICATED", "") };
    try {
      var r = await client.from("comments").delete().eq("id", id).eq("author_id", uid).select("id");
      if (r.error) return { ok: false, error: mapDbError(r.error) };
      if (!r.data || !r.data.length) return { ok: false, error: makeError("STATE_CONFLICT", "") };
      return { ok: true, data: r.data[0] };
    } catch (_) { return { ok: false, error: makeError("NETWORK", "") }; }
  }

  function postMutation(postId, action) {
    return callFunction("post-mutation", { post_id: postId, action: action });
  }
  function postUpdatePublished(postId, fields) {
    /* 必须回传当前未删除的附件 id：RPC 在“已有附件但 id 集合不同”时返回
     * STATE_CONFLICT（0014 §post_update_published）。本阶段发布后附件只读，
     * 因此传当前列表即保持不变，避免编辑正文被 409 卡住。 */
    return callFunction("post-update-published", {
      post_id: postId, title: fields.title, summary: fields.summary || null,
      details: fields.details, attachment_ids: fields.attachmentIds || []
    });
  }
  function commentCreate(postId, body) {
    return callFunction("comment-create", { post_id: postId, body: body });
  }
  function adminModerate(targetType, targetId, action, reason) {
    return callFunction("admin-moderate", {
      target_type: targetType, target_id: targetId, action: action, reason: reason
    });
  }

  /* ── S100 治理：举报 / 申诉（0028 四函数） ── */
  function reportCreate(targetType, targetId, reason, detail) {
    return callFunction("report-create", {
      target_type: targetType, target_id: targetId, reason: reason,
      detail: detail == null ? "" : String(detail)
    });
  }
  function reportReview(reportId, action, note) {
    return callFunction("report-review", { report_id: reportId, action: action, note: note });
  }
  function appealCreate(targetType, targetId, reason) {
    return callFunction("appeal-create", {
      target_type: targetType, target_id: targetId, reason: reason
    });
  }
  function appealReview(appealId, action, note) {
    return callFunction("appeal-review", { appeal_id: appealId, action: action, note: note });
  }

  // ── 阶段 3：附件上传 / 下载 / 配额（契约 §11/§12/§13） ──
  function uploadInit(body) { return callFunction("upload-init", body); }
  function uploadComplete(attachmentId) {
    return callFunction("upload-complete", { attachment_id: attachmentId });
  }
  function uploadCancel(attachmentId) {
    return callFunction("upload-cancel", { attachment_id: attachmentId });
  }
  function downloadUrl(attachmentId) {
    return callFunction("attachment-download-url", { attachment_id: attachmentId });
  }

  async function getMyQuota() {
    if (!client) return { ok: false, error: notConfigured() };
    try {
      var r = await client.rpc("get_my_quota");
      if (r.error) return { ok: false, error: mapDbError(r.error) };
      var rows = Array.isArray(r.data) ? r.data : (r.data ? [r.data] : []);
      return { ok: true, data: rows[0] || null };
    } catch (_) {
      return { ok: false, error: makeError("NETWORK", "") };
    }
  }

  /* OSS PostObject 直传（浏览器）：multipart/form-data 简单请求。
   * 安全 / CORS 约定（契约 §14.2、§14.4）：
   *   * 绝不设置自定义请求头（桶 CORS AllowedHeader 只有 content-type；设自定义头会触发预检被拒）；
   *   * Content-Type 作为**表单字段**提交（policy 已锁定），不手改请求头；
   *   * 进度用 xhr.upload.onprogress（fetch 没有上传进度）；aborted 表示用户主动取消。 */
  function uploadToOss(upload, file, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      if (!upload || !upload.host || !upload.key || !upload.policy ||
          !upload.OSSAccessKeyId || !upload.signature) {
        resolve({ ok: false, error: makeError("INTERNAL", "", { message: "上传签名信息不完整" }) });
        return;
      }
      var xhr = new XMLHttpRequest();
      var settled = false;
      function finish(value) { if (settled) return; settled = true; resolve(value); }
      var fd = new FormData();
      fd.append("key", upload.key);
      fd.append("policy", upload.policy);
      fd.append("OSSAccessKeyId", upload.OSSAccessKeyId);
      fd.append("signature", upload.signature);
      fd.append("success_action_status", upload.success_action_status || "201");
      fd.append("Content-Type", opts.contentType || file.type || "application/octet-stream");
      /* OSS 的 policy 条件 $Content-Type 取的是**文件分片**的 Content-Type；
       * 浏览器对 .zip 常报 application/x-zip-compressed，必须把分片类型
       * 归一化为服务端声明的 MIME（否则 policy 条件失败 403）。 */
      var uploadFile = file;
      if (opts.contentType && String(file.type || "").toLowerCase() !== opts.contentType) {
        try { uploadFile = file.slice(0, file.size, opts.contentType); } catch (_) { uploadFile = file; }
      }
      fd.append("file", uploadFile, file.name);
      if (opts.onProgress) {
        xhr.upload.addEventListener("progress", function (ev) {
          var total = ev.total || file.size || 1;
          opts.onProgress(ev.loaded || 0, total);
        });
      }
      xhr.addEventListener("load", function () {
        var status = xhr.status;
        if (status === 201 || status === 200 || status === 204) {
          finish({ ok: true, status: status });
        } else {
          finish({ ok: false, status: status, error: makeError("UPSTREAM_ERROR", "", { httpStatus: status }) });
        }
      });
      xhr.addEventListener("error", function () { finish({ ok: false, error: makeError("NETWORK", "") }); });
      xhr.addEventListener("abort", function () { finish({ ok: false, aborted: true }); });
      try { xhr.open("POST", upload.host, true); } catch (_) { finish({ ok: false, error: makeError("INTERNAL", "") }); return; }
      if (opts.registerAbort) {
        opts.registerAbort(function () { try { xhr.abort(); } catch (_) { /* ignore */ } });
      }
      try { xhr.send(fd); } catch (_) { finish({ ok: false, error: makeError("NETWORK", "") }); }
    });
  }

  window.CommunityApi = {
    configState: configState,
    client: client,
    ERROR_MESSAGES: ERROR_MESSAGES,
    friendly: friendly,
    makeError: makeError,
    callFunction: callFunction,
    signUp: signUp,
    signIn: signIn,
    signOut: signOut,
    getSession: getSession,
    onAuthChange: onAuthChange,
    getMyProfile: getMyProfile,
    getMyPrivate: getMyPrivate,
    apply: apply,
    adminRead: adminRead,
    adminDashboardCounts: adminDashboardCounts,
    adminContentWrite: adminContentWrite,
    adminReview: adminReview,
    accountDelete: accountDelete,
    adminPasswordReset: adminPasswordReset,
    listPublished: listPublished,
    listPublishedPage: listPublishedPage,
    countPublished: countPublished,
    publishedTypeCounts: publishedTypeCounts,
    listMyPostsPage: listMyPostsPage,
    countMyPosts: countMyPosts,
    listMyComments: listMyComments,
    myPostCounts: myPostCounts,
    getPost: getPost,
    listComments: listComments,
    getPublicProfile: getPublicProfile,
    listMyPosts: listMyPosts,
    getMyPost: getMyPost,
    createDraft: createDraft,
    updateDraft: updateDraft,
    updateMyProfile: updateMyProfile,
    deleteMyComment: deleteMyComment,
    postMutation: postMutation,
    postUpdatePublished: postUpdatePublished,
    commentCreate: commentCreate,
    adminModerate: adminModerate,
    reportCreate: reportCreate,
    reportReview: reportReview,
    appealCreate: appealCreate,
    appealReview: appealReview,
    uploadInit: uploadInit,
    uploadComplete: uploadComplete,
    uploadCancel: uploadCancel,
    downloadUrl: downloadUrl,
    uploadToOss: uploadToOss,
    getMyQuota: getMyQuota
  };
})();



