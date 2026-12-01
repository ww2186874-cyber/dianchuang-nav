/* 电创导航 · 成员社区 前端入口（第一版纵向切片：注册与管理员审批）
 * 依据：docs/contracts/member-community.md §3、§4.6、§9.1、§10、§12、§13
 *
 * 路由：#/ 入口 · #/login 登录 · #/register 注册并申请 · #/status 本人状态 · #/admin 管理员审批
 * 安全：所有用户/管理员文本一律 textContent / 安全 DOM 组装，禁止 innerHTML 拼接；
 *      前端权限判断仅为引导，真正安全边界在后端（每次调用实时校验）。
 * 隐私：真实姓名/学号/备注/联系方式仅经 account-apply 提交，不写 localStorage、不写日志。
 * 无构建、无 npm、无运行时 CDN；仅引用本地 vendor 与 config。
 */
(function () {
  "use strict";

  var Api = window.CommunityApi;
  var gate = document.getElementById("env-gate");
  var appEl = document.getElementById("app");
  var navEl = document.getElementById("nav");
  var accountWrap = document.getElementById("account-wrap");
  var topbarEl = document.getElementById("topbar");
  var publishTopEl = document.getElementById("publish-top");
  var bannerEl = document.getElementById("config-banner");
  var viewEl = document.getElementById("view");
  var mainEl = document.getElementById("main");
  var toastEl = document.getElementById("toast");
  var dlg = document.getElementById("dlg");

  /* S89：消息层必须盖过 dialog。原生 dialog 走 top layer，普通 z-index 压不过它的
   * ::backdrop，所以支持 Popover API 时把 toast 提成 manual popover（同属 top layer，
   * 后开的在更上层）；不支持时退回固定定位（非 modal 场景行为不变）。 */
  var toastTopLayer = (function () {
    try {
      if (toastEl && typeof toastEl.showPopover === "function") {
        toastEl.setAttribute("popover", "manual");
        return true;
      }
    } catch (_) { /* ignore */ }
    return false;
  })();

  var STATUS_LABEL = {
    pending: "待审批", approved: "已获批", rejected: "已拒绝",
    disabled: "已停用", deleting: "注销中"
  };
  var POST_STATUS_LABEL = { published: "已发布", draft: "草稿", hidden: "已隐藏" };

  var state = {
    session: null, user: null, profile: null, route: "/", routeParams: {},
    profileStatusHint: null,
    pendingRoute: null, loginEmail: "", loginNotice: "",
    draftApply: null, registerError: null,
    adminTab: "accounts", adminCounts: null,
    adminAccounts: { q: "", status: "pending", page: 0, rows: [], hasMore: false, selected: {} },
    adminContent: { q: "", type: "", status: "all", sort: "updated_desc", page: 0, rows: [], hasMore: false, selected: {} },
    myPosts: [],
    loggingOut: false
  };

  var CONTENT_TYPES = ["board", "driver", "route", "site", "model", "other", "tool"];
  var TYPE_LABEL = {
    board: "板卡 / 硬件", driver: "驱动 / 固件", route: "学习路线", site: "网站推荐",
    model: "模型 / 3D 打印", other: "其他", tool: "工具"
  };

  /* 作品页只覆盖后端真实存在的两类「项目型」内容；学习路线/站点/官方资料归资源库（契约 §2/§3）。
   * 不设 devlog/discussion 分类：后端枚举里没有这两个类型，前端不造空分类也不混入演示数据。 */
  var EXPLORE_TYPES = ["board", "driver", "model", "tool", "other"];
  var FEED_TYPE_LABEL = { board: "板卡", driver: "驱动", model: "模型", tool: "工具", other: "其他" };
  /* 发布类型选择：只按“成员作品 / 资源分享”分组，保持最小版，不做记忆/预选。 */
  var PUBLISH_GROUPS = [
    { key: "community", label: "成员作品", hint: "发布后进入作品页", types: ["board", "driver", "model", "tool", "other"] },
    { key: "wiki", label: "资源分享", hint: "发布后进入资源库对应栏目", types: ["route", "site"] }
  ];
  var PUBLISH_TYPE_META = {
    board: { label: "板卡 / 硬件", desc: "分享自己设计的板子、模块或硬件项目。" },
    driver: { label: "驱动 / 固件", desc: "分享驱动、固件或开发记录。" },
    route: { label: "学习路线", desc: "分享从入门到进阶的阶段式学习路线。" },
    site: { label: "网站推荐", desc: "推荐值得收藏的网站或在线工具。" },
    model: { label: "模型 / 3D 打印", desc: "分享可打印模型、工程文件与打印参数。" },
    other: { label: "其他", desc: "分享教程、经验、求助、资料与社团事务等。" },
    tool: { label: "工具", desc: "分享自己写的小工具，上传一个 HTML 文件，大家即可在线使用。" }
  };
  var EXPLORE_LIMIT = 50;              /* 契约公开列表上限 ≤50 */
  var EXPLORE_CACHE_TTL = 60 * 1000;   /* 公开列表缓存 60s；发布/撤回/管理等写操作会立即失效 */
  var exploreCache = { rows: null, full: false, error: null, inflight: null, loadedAt: 0 };
  var exploreSeed = 1;                 /* 「换一批」只在点击时 +1；只存内存，前端不写 storage */
  var exploreScroll = { hash: "", y: 0 };
  var explorePrevHash = "";

  /* ══════════ 安全 DOM 助手（禁止 innerHTML） ══════════ */
  function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  function appendChildren(node, children) {
    if (children == null) return;
    if (!Array.isArray(children)) children = [children];
    for (var i = 0; i < children.length; i++) {
      var c = children[i];
      if (c == null || c === false) continue;
      if (Array.isArray(c)) { appendChildren(node, c); continue; }
      if (typeof c === "string" || typeof c === "number") node.appendChild(document.createTextNode(String(c)));
      else node.appendChild(c);
    }
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!hasOwn(attrs, k)) continue;
        var v = attrs[k];
        if (v == null || v === false) continue;
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k === "value" && (tag === "input" || tag === "textarea" || tag === "select")) node.value = v;
        else if (k === "dataset") { for (var d in v) { if (hasOwn(v, d)) node.dataset[d] = v[d]; } }
        else if (k.slice(0, 2) === "on" && typeof v === "function") node.addEventListener(k.slice(2), v);
        else if (v === true) node.setAttribute(k, "");
        else node.setAttribute(k, String(v));
      }
    }
    appendChildren(node, children);
    return node;
  }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function card(children) { return el("div", { class: "card" }, children); }
  function heading(tag, text) { return el(tag, { tabindex: "-1", "data-autofocus": "true" }, text); }

  /* ── SVG 助手（原型图标路径原样复用；无 innerHTML） ── */
  var SVG_NS = "http://www.w3.org/2000/svg";
  var ICON_PATHS = {
    "arrow-right": "M5 12h14m-6-6 6 6-6 6",
    "arrow-left": "M19 12H5m6 6-6-6 6-6",
    search: "m20 20-3.5-3.5",
    x: "M18 6 6 18M6 6l12 12",
    user: "M12 8m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M5 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5",
    home: "M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5",
    info: "M12 8h.01M12 11v5",
    message: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
    copy: "M9 9h13v13H9zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1",
    check: "M20 6 9 17l-5-5",
    edit: "M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z",
    undo: "M3 7v6h6M3 13a9 9 0 1 0 3-7.7L3 7",
    "eye-off": "M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A9.5 9.5 0 0 1 12 5c5 0 9 4.5 9 7a12 12 0 0 1-2.2 3.2M6.2 6.2C4 7.6 3 9.6 3 12c0 2.5 4 7 9 7a9.7 9.7 0 0 0 3.8-.8",
    star: "M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17l-5.4 2.8 1.1-6.1L3.2 9.4l6.1-.8z",
    lock: "M4 10h16v11H4zM8 10V7a4 4 0 0 1 8 0v3",
    upload: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12",
    plus: "M12 5v14M5 12h14",
    inbox: "M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z",
    book: "M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20",
    download: "M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2",
    ext: "M7 17 17 7M9 7h8v8",
    chip: "M9 2v2M15 2v2M9 20v2M15 20v2M2 9h2M2 15h2M20 9h2M20 15h2",
    code: "m16 18 6-6-6-6M8 6l-6 6 6 6"
  };
  function svgIcon(name, size) {
    var s = size || 16;
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", String(s));
    svg.setAttribute("height", String(s));
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", name === "user" ? "1.7" : "1.7");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    var path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", ICON_PATHS[name] || "");
    svg.appendChild(path);
    if (name === "search") {
      var circle = document.createElementNS(SVG_NS, "circle");
      circle.setAttribute("cx", "11"); circle.setAttribute("cy", "11"); circle.setAttribute("r", "7");
      svg.replaceChild(circle, path);
      svg.appendChild(path);
    } else if (name === "info") {
      var circle2 = document.createElementNS(SVG_NS, "circle");
      circle2.setAttribute("cx", "12"); circle2.setAttribute("cy", "12"); circle2.setAttribute("r", "9");
      svg.replaceChild(circle2, path);
      svg.appendChild(path);
    } else if (name === "copy") {
      var rect = document.createElementNS(SVG_NS, "rect");
      rect.setAttribute("width", "13"); rect.setAttribute("height", "13");
      rect.setAttribute("x", "9"); rect.setAttribute("y", "9"); rect.setAttribute("rx", "2");
      svg.replaceChild(rect, path);
      svg.appendChild(path);
    } else if (name === "lock") {
      var rect2 = document.createElementNS(SVG_NS, "rect");
      rect2.setAttribute("width", "16"); rect2.setAttribute("height", "11");
      rect2.setAttribute("x", "4"); rect2.setAttribute("y", "10"); rect2.setAttribute("rx", "2");
      svg.replaceChild(rect2, path);
      svg.appendChild(path);
    } else if (name === "user") {
      var circle3 = document.createElementNS(SVG_NS, "circle");
      circle3.setAttribute("cx", "12"); circle3.setAttribute("cy", "8"); circle3.setAttribute("r", "3.5");
      var p2 = document.createElementNS(SVG_NS, "path");
      p2.setAttribute("d", "M5 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5");
      svg.replaceChild(circle3, path);
      svg.appendChild(p2);
    } else if (name === "chip") {
      /* 板卡图标：外框 + 内核 + 引脚（引脚 d 来自 ICON_PATHS.chip） */
      var chipOuter = document.createElementNS(SVG_NS, "rect");
      chipOuter.setAttribute("width", "16"); chipOuter.setAttribute("height", "16");
      chipOuter.setAttribute("x", "4"); chipOuter.setAttribute("y", "4"); chipOuter.setAttribute("rx", "2");
      var chipInner = document.createElementNS(SVG_NS, "rect");
      chipInner.setAttribute("width", "8"); chipInner.setAttribute("height", "8");
      chipInner.setAttribute("x", "8"); chipInner.setAttribute("y", "8"); chipInner.setAttribute("rx", "1");
      svg.replaceChild(chipOuter, path);
      svg.appendChild(chipInner);
      svg.appendChild(path);
    }
    return svg;
  }
  function cloneTemplate(id) {
    var t = document.getElementById(id);
    if (!t || !t.content) return null;
    return t.content.cloneNode(true);
  }

  /* 真实页面统一页头 / 内容区（登录、注册、表单、状态、管理） */
  function pageShell(kicker, title, lead, panelKids, opts) {
    opts = opts || {};
    var head = el("header", { class: "page-head" }, [
      el("p", { class: "pane-kicker" }, kicker),
      heading("h1", title),
      lead ? el("p", null, lead) : null
    ]);
    var panel = el("div", { class: "page-panel" + (opts.wide ? " wide" : "") }, panelKids);
    return el("div", { class: "container" }, [head, panel]);
  }

  function focusHeading(container) {
    var target = (container || viewEl).querySelector("[data-autofocus]");
    if (target) { try { target.focus({ preventScroll: true }); } catch (_) { target.focus(); } }
  }

  /* 取正文首行：列表概览回退用（去首尾空白，超长截断交给 CSS） */
  function firstLineOf(text) {
    var t = String(text == null ? "" : text).trim();
    if (!t) return "";
    var i = t.indexOf("\n");
    return i >= 0 ? t.slice(0, i).trim() : t;
  }

  function fmtDate(iso) {
    if (!iso) return "—";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  /* 绝对日期标签：纯日期原样，其余用 yyyy-mm-dd hh:mm（给 title 属性） */
  function absDateLabel(v) {
    if (!v) return "";
    var str = String(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    return fmtDate(str);
  }

  /* 卡片时间：30 天内用相对时间，更早回落为 MM-DD（跨年补年份）；不显示分钟 */
  function fmtRelativeDate(iso) {
    if (!iso) return "—";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "—";
    var now = new Date();
    var mins = Math.floor((now.getTime() - d.getTime()) / 60000);
    if (mins < 1) return "刚刚";
    if (mins < 60) return mins + " 分钟前";
    var hours = Math.floor(mins / 60);
    if (hours < 24) return hours + " 小时前";
    var days = Math.floor(hours / 24);
    if (days < 30) return days + " 天前";
    function p(n) { return (n < 10 ? "0" : "") + n; }
    var md = p(d.getMonth() + 1) + "-" + p(d.getDate());
    return d.getFullYear() === now.getFullYear() ? md : d.getFullYear() + "-" + md;
  }

  /* ══════════ 附件上传 / 头像（阶段 3：OSS 直传 + Edge 核验） ══════════
   * 依据契约 §11/§12/§13/§14：浏览器只做本地预检与友好提示，权限/核验/配额全在后端。
   * OSS 直传用 XHR multipart 简单请求，绝不设置自定义头（桶 CORS AllowedHeader 仅 content-type）。 */
  var MAX_UPLOAD_BYTES = 104857600;  /* 100 MiB（S62：CAD/模型/压缩包扩容） */
  var MAX_AVATAR_BYTES = 2097152;    /* 2 MiB */
  /* 与 Edge（_shared/attachment_policy）和 DB（0021）一致：14 档通用格式 + 工具专用 html */
  var UPLOAD_MIME = [
    "image/jpeg", "image/png", "image/webp", "application/pdf", "application/zip",
    "model/stl", "application/step", "model/iges", "model/3mf", "application/x-amf",
    "model/obj", "application/x-freecad", "text/plain", "application/x-7z-compressed"
  ];
  var TOOL_MIME = "text/html";
  var IMAGE_MIME = ["image/jpeg", "image/png", "image/webp"];
  var EXT_MIME = {
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
    pdf: "application/pdf", zip: "application/zip",
    stl: "model/stl", step: "application/step", stp: "application/step",
    iges: "model/iges", igs: "model/iges", "3mf": "model/3mf", amf: "application/x-amf",
    obj: "model/obj", fcstd: "application/x-freecad", scad: "text/plain", gcode: "text/plain",
    "7z": "application/x-7z-compressed", html: "text/html"
  };
  var MIME_SUFFIX = {
    "image/jpeg": ["jpg", "jpeg"], "image/png": ["png"], "image/webp": ["webp"],
    "application/pdf": ["pdf"], "application/zip": ["zip"],
    "model/stl": ["stl"], "application/step": ["step", "stp"],
    "model/iges": ["iges", "igs"], "model/3mf": ["3mf"], "application/x-amf": ["amf"],
    "model/obj": ["obj"], "application/x-freecad": ["fcstd"],
    "text/plain": ["scad", "gcode"], "application/x-7z-compressed": ["7z"],
    "text/html": ["html"]
  };
  var UPLOAD_MIME_TEXT = "JPG / PNG / WebP / PDF / ZIP / STL / STEP / IGES / 3MF / AMF / OBJ / FCStd / SCAD / G-code / 7Z";
  var MAX_HTML_BYTES = 2097152;      /* 工具单文件 html 2 MiB（与 Edge/DB 同值） */
  var MIME_LABEL = {
    "image/jpeg": "JPG", "image/png": "PNG", "image/webp": "WEBP",
    "application/pdf": "PDF", "application/zip": "ZIP",
    "model/stl": "STL", "application/step": "STEP", "model/iges": "IGES",
    "model/3mf": "3MF", "application/x-amf": "AMF", "model/obj": "OBJ",
    "application/x-freecad": "FCSTD", "text/plain": "TXT", "application/x-7z-compressed": "7Z"
  };
  var activeUploads = [];            /* 在途上传的 abort 句柄；离开路由/关页时中止 */
  var avatarUrlCache = {};           /* avatar attachment_id -> {url, expiresAt}（签名 120s，过期前复用） */

  function fmtBytes(n) {
    n = Number(n);
    if (!isFinite(n) || n < 0) return "—";
    if (n < 1024) return n + " B";
    if (n < 1048576) return (n / 1024).toFixed(1) + " KB";
    if (n < 1073741824) return (n / 1048576).toFixed(1) + " MB";
    return (n / 1073741824).toFixed(1) + " GB";
  }

  function fileExtOf(name) {
    var m = /\.([A-Za-z0-9]+)$/.exec(String(name || ""));
    return m ? m[1].toLowerCase() : "";
  }

  /* 浏览器给的 File.type 不总规范：Windows ZIP 常见 application/x-zip-compressed；
   * 空 type 时按后缀推断。最终以服务端白名单 + 后缀-MIME 一致性为准（C5）。 */
  function normalizeUploadMime(file) {
    var t = String((file && file.type) || "").toLowerCase();
    if (t === "application/x-zip-compressed" || t === "application/zip-compressed" || t === "application/x-zip") t = "application/zip";
    if (t === "image/jpg" || t === "image/pjpeg") t = "image/jpeg";
    if (!t) t = EXT_MIME[fileExtOf(file && file.name)] || "";
    return t;
  }

  function mimeSuffixOk(name, mime) {
    var ext = fileExtOf(name);
    if (!ext) return false;
    var list = MIME_SUFFIX[mime];
    return !!(list && list.indexOf(ext) >= 0);
  }

  function validateUploadFile(file, isAvatar, forTool) {
    if (!file) return { ok: false, msg: "没有选择文件。" };
    var mime = normalizeUploadMime(file);
    if (isAvatar) {
      if (IMAGE_MIME.indexOf(mime) < 0) return { ok: false, msg: "头像只支持 JPG / PNG / WebP 图片。" };
    } else if (forTool) {
      if (mime !== TOOL_MIME) return { ok: false, msg: "工具帖需要 1 个 HTML 文件（≤2MB）。" };
    } else if (UPLOAD_MIME.indexOf(mime) < 0) {
      return { ok: false, msg: "不支持的文件类型：支持 " + UPLOAD_MIME_TEXT + "。" };
    }
    if (!mimeSuffixOk(file.name, mime)) {
      return {
        ok: false,
        msg: forTool
          ? "工具帖需要 1 个 HTML 文件（≤2MB）。"
          : "文件后缀与类型不一致（例如把 PDF 改名成 .zip），请换文件或改成正确后缀。"
      };
    }
    var limit = isAvatar ? MAX_AVATAR_BYTES : (forTool ? MAX_HTML_BYTES : MAX_UPLOAD_BYTES);
    if (file.size > limit) {
      return { ok: false, msg: "文件超过上限：" + (isAvatar ? "头像 ≤2 MB" : (forTool ? "工具 HTML ≤2 MB" : "单个附件 ≤100 MB")) + "。" };
    }
    if (file.size < 1) return { ok: false, msg: "文件为空，无法上传。" };
    return { ok: true, mime: mime };
  }

  /* ══════════ 头像自动压缩（S89） ══════════
   * 只在客户端做：>2 MB 的 JPG/PNG/WebP 先缩到长边 ≤1024px 再上传，
   * 服务端（Edge _shared / DB 0021）的 2 MiB 校验与白名单一律不变。
   * 解码优先 createImageBitmap（默认按 EXIF 方向摆正），失败回退 <img>（现代浏览器同为 from-image）。
   * blob: 本地对象 URL 同源，canvas 不会被污染；失败/仍超限时由调用方给头像区内联错误。 */
  var AVATAR_LONG_EDGE = 1024;
  var AVATAR_QUALITY_STEPS = [0.9, 0.8, 0.7, 0.6, 0.5];
  var AVATAR_EDGE_STEPS = [AVATAR_LONG_EDGE, 896, 768, 640, 512];

  function avatarCanvasSource(file) {
    return new Promise(function (resolve, reject) {
      function fromImageElement() {
        var url = null;
        try { url = URL.createObjectURL(file); } catch (_) { reject(new Error("IMAGE_DECODE")); return; }
        var img = new Image();
        img.onload = function () {
          resolve({
            draw: img, width: img.naturalWidth, height: img.naturalHeight,
            release: function () { try { URL.revokeObjectURL(url); } catch (_) { /* ignore */ } }
          });
        };
        img.onerror = function () {
          try { URL.revokeObjectURL(url); } catch (_) { /* ignore */ }
          reject(new Error("IMAGE_DECODE"));
        };
        img.src = url;
      }
      if (typeof createImageBitmap !== "function") { fromImageElement(); return; }
      createImageBitmap(file, { imageOrientation: "from-image" }).then(function (bmp) {
        resolve({
          draw: bmp, width: bmp.width, height: bmp.height,
          release: function () { try { bmp.close(); } catch (_) { /* ignore */ } }
        });
      }, function () {
        createImageBitmap(file).then(function (bmp) {
          resolve({
            draw: bmp, width: bmp.width, height: bmp.height,
            release: function () { try { bmp.close(); } catch (_) { /* ignore */ } }
          });
        }, fromImageElement);
      });
    });
  }

  function canvasToBlobAsync(canvas, mime, quality) {
    return new Promise(function (resolve) {
      try {
        canvas.toBlob(function (blob) { resolve(blob || null); }, mime, quality);
      } catch (_) { resolve(null); }
    });
  }

  /* 压缩后浏览器可能回退成别的可编码类型：按真实 blob.type 归一名，保持后缀-MIME 一致 */
  function avatarCompressedFile(blob, name, fallbackMime) {
    var mime = String(blob.type || fallbackMime || "").toLowerCase();
    if (IMAGE_MIME.indexOf(mime) < 0) mime = "image/jpeg";
    var suffixes = MIME_SUFFIX[mime] || [];
    var outName = suffixes.indexOf(fileExtOf(name)) >= 0 ? name : ("avatar." + (suffixes[0] || "jpg"));
    try {
      return new File([blob], outName, { type: mime, lastModified: Date.now() });
    } catch (_) {
      blob.name = outName;
      return blob;
    }
  }

  /* 成功返回 { file, mime }；解码/编码/仍超限都 reject，交给调用方内联报错。 */
  function compressAvatarFile(file, mime) {
    var type = IMAGE_MIME.indexOf(mime) >= 0 ? mime : "image/jpeg";
    return avatarCanvasSource(file).then(function (src) {
      var canvas = document.createElement("canvas");
      var w = Math.max(1, src.width || 1), h = Math.max(1, src.height || 1);
      function drawAt(longEdge) {
        var scale = Math.min(1, longEdge / Math.max(w, h));
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        var ctx = canvas.getContext("2d");
        if (!ctx) return false;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (type === "image/jpeg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height); }
        ctx.drawImage(src.draw, 0, 0, canvas.width, canvas.height);
        return true;
      }
      /* PNG 保透明且忽略质量参数，只按尺寸收敛；JPEG/WebP 尺寸 + 质量双层收敛 */
      var quals = type === "image/png" ? [undefined] : AVATAR_QUALITY_STEPS;
      var best = null;
      function step(ei, qi) {
        if (ei >= AVATAR_EDGE_STEPS.length) return Promise.resolve(best);
        if (!drawAt(AVATAR_EDGE_STEPS[ei])) return Promise.reject(new Error("CANVAS_UNAVAILABLE"));
        return canvasToBlobAsync(canvas, type, quals[qi]).then(function (blob) {
          if (blob) {
            if (!best || blob.size < best.size) best = blob;
            if (blob.size <= MAX_AVATAR_BYTES) return blob;
          }
          if (qi + 1 < quals.length) return step(ei, qi + 1);
          return step(ei + 1, 0);
        });
      }
      return step(0, 0).then(function (out) {
        try { src.release(); } catch (_) { /* ignore */ }
        if (!out || !out.size || out.size > MAX_AVATAR_BYTES) throw new Error("COMPRESS_TOO_LARGE");
        return { file: avatarCompressedFile(out, file.name, type), mime: String(out.type || type).toLowerCase() };
      }, function (err) {
        try { src.release(); } catch (_) { /* ignore */ }
        throw err;
      });
    });
  }

  function trackUploadAbort(fn) {
    activeUploads.push(fn);
    return function () {
      var i = activeUploads.indexOf(fn);
      if (i >= 0) activeUploads.splice(i, 1);
    };
  }
  function abortActiveUploads() {
    var list = activeUploads.slice();
    activeUploads.length = 0;
    list.forEach(function (fn) { try { fn(); } catch (_) { /* ignore */ } });
  }

  /* 头像签名 URL：内存缓存到过期前 5 秒；任何失败静默回退首字母，不打扰页面。 */
  function resolveAvatarUrl(attachmentId, cb) {
    if (!attachmentId) return;
    var hit = avatarUrlCache[attachmentId];
    if (hit && hit.expiresAt - Date.now() > 5000) { cb(hit.url); return; }
    Api.downloadUrl(attachmentId).then(function (r) {
      if (!r.ok || !r.data || !r.data.url) return;
      var exp = r.data.expires_at ? Date.parse(r.data.expires_at) : NaN;
      avatarUrlCache[attachmentId] = { url: r.data.url, expiresAt: isFinite(exp) ? exp : Date.now() + 90000 };
      cb(r.data.url);
    });
  }

  function avatarNode(attachmentId, cls, fallbackText) {
    var host = el("span", { class: cls || "avatar", "aria-hidden": "true" });
    var initial = (fallbackText || "·").trim().charAt(0).toUpperCase() || "·";
    host.appendChild(document.createTextNode(initial));
    if (attachmentId) {
      resolveAvatarUrl(attachmentId, function (url) {
        /* 缓存命中时回调是同步的，此时节点可能尚未插入文档；不检查 isConnected，
           直接替换为图片（节点随后插入即可正常显示）。 */
        clear(host);
        host.appendChild(el("img", { class: "avatar-img", src: url, alt: "" }));
      });
    }
    return host;
  }

  /* 单文件上传：init → OSS 直传 → complete；OSS 403（policy 过期）时带同一 attachment_id 重签一次。 */
  function uploadOneFile(o) {
    void 0; /* 保持原签名；图片入口传入 ensurePost 由调用方串行等待 */
    var reSigned = false;
    function attempt(attachmentId) {
      return Api.uploadInit({
        kind: o.kind,
        post_id: o.kind === "post_file" ? (o.postId || null) : null,
        file_name: o.file.name,
        mime_type: o.mime,
        size_bytes: o.file.size,
        attachment_id: attachmentId || null
      }).then(function (init) {
        if (!init.ok) return { ok: false, error: init.error };
        var id = init.data.attachment_id;
        if (o.onAttachment) o.onAttachment(id);
        return Api.uploadToOss(init.data.upload, o.file, {
          contentType: o.mime,
          onProgress: o.onProgress,
          registerAbort: o.registerAbort
        }).then(function (res) {
          if (res.aborted) return { ok: false, aborted: true, attachmentId: id };
          if (!res.ok) {
            if (res.status === 403 && !reSigned) { reSigned = true; return attempt(id); }
            /* OSS 直传失败也要取消预留行，避免留下 uploading 卡在库中。 */
            return Api.uploadCancel(id).then(function () {
              return { ok: false, error: res.error, attachmentId: null };
            }, function () {
              return { ok: false, error: res.error, attachmentId: null };
            });
          }
          return Api.uploadComplete(id).then(function (done) {
            if (done.ok) return { ok: true, attachmentId: id, data: done.data };
            /* 核验失败（含上游 502 把行停在 verifying）：先取消清理该行，
               避免留下未完成预留/卡死状态；重试会重新 init 一个新附件。 */
            return Api.uploadCancel(id).then(function () {
              return { ok: false, error: done.error, attachmentId: null };
            }, function () {
              return { ok: false, error: done.error, attachmentId: null };
            });
          });
        });
      });
    }
    return attempt(null);
  }

  function uploadErrorText(err) {
    if (!err) return "上传失败，请稍后重试。";
    return Api.friendly(err);
  }

  /* 图片签名 URL 缓存（签名 120s 有效；缓存 90s 后重取，避免列表多卡重复请求） */
  var imageUrlCache = {};
  var IMAGE_URL_TTL = 90 * 1000;
  function imageUrlFor(attachmentId) {
    var key = String(attachmentId);
    var hit = imageUrlCache[key];
    if (hit && Date.now() < hit.expiresAt) return Promise.resolve(hit.url);
    return Api.downloadUrl(key).then(function (r) {
      if (!r.ok || !r.data || !r.data.url) return "";
      imageUrlCache[key] = { url: r.data.url, expiresAt: Date.now() + IMAGE_URL_TTL };
      return r.data.url;
    }, function () { return ""; });
  }

  /* 图片入口：JPG/PNG/WebP，≤9 张，第一张为封面；缩略图网格 + 设为主图 / 删除。 */
  function imageSection(o) {
    var items = [];
    (o.initialIds || []).forEach(function (id) {
      if (id) items.push({ attachmentId: id, url: "", status: "ready" });
    });
    var grid = el("div", { class: "image-grid" });
    var empty = el("p", { class: "attach-empty" }, "还没有图片");
    var input = el("input", {
      type: "file", multiple: true, hidden: true, tabindex: "-1",
      "data-entry": "image",
      accept: ".jpg,.jpeg,.png,.webp"
    });
    var drop = el("div", {
      class: "attach-drop", role: "button", tabindex: o.readonly ? "-1" : "0",
      "aria-label": "添加图片"
    }, [
      el("span", { class: "attach-drop-icon" }, svgIcon("upload", 24)),
      el("span", { class: "attach-drop-title" }, "添加图片"),
      el("span", { class: "attach-drop-sub" }, "或拖拽到此处")
    ]);
    var hint = el("p", { class: "attach-hint" }, "JPG/PNG/WebP · 最多 9 张 · 第一张为封面");

    function wrap(text, node, cls) {
      return el("div", { class: cls || "field image-field" }, [
        el("label", { class: "image-field-label" }, text), node
      ]);
    }

    function paint() {
      clear(grid);
      items.forEach(function (item, index) {
        var cell = el("div", {
          class: "image-cell", "data-index": String(index), role: "button", tabindex: "0",
          "aria-label": index === 0 ? "预览封面图" : "设为主图"
        });
        if (item.url) {
          cell.appendChild(el("img", { class: "image-thumb", src: item.url, alt: "", loading: "lazy" }));
        } else {
          cell.appendChild(el("span", { class: "image-thumb image-thumb-pending" }, "…"));
        }
        if (index === 0) cell.appendChild(el("span", { class: "image-cover-badge" }, "封面"));
        /* 点封面=预览；点非封面=设为主图；× 常显（不依赖 hover，触屏可用） */
        cell.addEventListener("click", function () {
          if (index === 0) {
            if (item.url) openLightbox([item.url], 0, "封面预览");
            return;
          }
          if (o.readonly) return;
          var moved = items.splice(index, 1)[0];
          items.unshift(moved);
          paint();
        });
        cell.addEventListener("keydown", function (ev) {
          if (ev.key !== "Enter" && ev.key !== " ") return;
          ev.preventDefault();
          cell.click();
        });
        if (!o.readonly) {
          var del = el("button", {
            class: "image-remove", type: "button",
            "aria-label": "删除这张图片"
          }, "×");
          del.addEventListener("click", function (ev) {
            ev.stopPropagation();
            items.splice(index, 1);
            if (item.attachmentId) {
              Api.uploadCancel(item.attachmentId).then(function () { /* best effort */ }, function () { /* best effort */ });
            }
            paint();
          });
          cell.appendChild(del);
        }
        grid.appendChild(cell);
      });
      empty.hidden = items.length > 0;
      if (o.onChange) o.onChange();
    }

    function loadUrl(item) {
      if (!item.attachmentId || item.url) return;
      imageUrlFor(item.attachmentId).then(function (url) {
        if (url) { item.url = url; paint(); }
      });
    }

    function addFiles(fileList) {
      if (o.readonly) return;
      var files = Array.prototype.slice.call(fileList || []);
      if (!files.length) return;
      if (o.precheck && !o.precheck()) return;
      files.forEach(function (file) {
        if (items.length >= 9) { toast("图片最多 9 张"); return; }
        var mime = normalizeUploadMime(file);
        if (IMAGE_MIME.indexOf(mime) < 0) { toast("图片入口仅支持 JPG/PNG/WebP"); return; }
        if (!mimeSuffixOk(file.name, mime)) { toast("图片入口仅支持 JPG/PNG/WebP"); return; }
        if (file.size > MAX_UPLOAD_BYTES) { toast("文件超过上限：单个附件 ≤100 MB。"); return; }
        var item = { attachmentId: null, url: "", status: "uploading", file: file, mime: mime };
        items.push(item);
        paint();
        /* post_file 必须挂在草稿帖上：先拿草稿 id 再上传（与文件入口同一 ensurePost 口径） */
        Promise.resolve(o.ensurePost ? o.ensurePost() : null).then(function (postId) {
          if (!postId) throw new Error("NO_DRAFT");
          return uploadOneFile({
            kind: "post_file",
            postId: postId,
            file: file,
            mime: mime
          });
        }).then(function (res) {
          if (res.ok) {
            item.attachmentId = res.attachmentId;
            item.status = "ready";
            loadUrl(item);
            paint();
          } else {
            var i = items.indexOf(item);
            if (i >= 0) items.splice(i, 1);
            paint();
            toast(uploadErrorText(res.error));
          }
        }).catch(function (err) {
          var idx2 = items.indexOf(item);
          if (idx2 >= 0) items.splice(idx2, 1);
          paint();
          toast(uploadErrorText(err && err.error ? err.error : { code: "NETWORK" }));
        });
      });
    }

    drop.addEventListener("click", function () { if (!o.readonly) input.click(); });
    drop.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); if (!o.readonly) input.click(); }
    });
    ["dragenter", "dragover"].forEach(function (name) {
      drop.addEventListener(name, function (ev) { ev.preventDefault(); if (!o.readonly) drop.classList.add("is-over"); });
    });
    ["dragleave", "dragend", "drop"].forEach(function (name) {
      drop.addEventListener(name, function (ev) { ev.preventDefault(); drop.classList.remove("is-over"); });
    });
    drop.addEventListener("drop", function (ev) {
      ev.preventDefault();
      if (ev.dataTransfer && ev.dataTransfer.files) addFiles(ev.dataTransfer.files);
    });
    input.addEventListener("change", function () { addFiles(input.files); input.value = ""; });

    items.forEach(loadUrl);
    paint();

    return {
      root: el("div", { class: "image-block" }, [
        el("div", { class: "field image-field" }, [
          el("label", { class: "image-field-label" }, "图片"), drop, hint
        ]),
        grid, empty, input
      ]),
      ids: function () {
        return items.map(function (it) { return it.attachmentId; }).filter(Boolean);
      },
      hasUploading: function () {
        return items.some(function (it) { return it.status === "uploading"; });
      }
    };
  }

  /* 附件区（发布/编辑页）：本地预检 → 逐文件上传 → 进度 → 取消/重试/移除。 */
  function attachmentSection(o) {
    var items = [];
    (o.existing || []).forEach(function (a) {
      items.push({
        attachmentId: a.id, file_name: a.file_name, mime: a.mime_type,
        size_bytes: a.size_bytes, status: a.status === "ready" ? "ready" : "pending",
        remote: true, progress: 0
      });
    });
    var listHost = el("div", { class: "attach-list" });
    var empty = el("p", { class: "attach-empty" }, "还没有文件");
    var toolPost = o.postType === "tool";
    var dropTitle = toolPost ? "添加 HTML 文件" : "添加文件";
    var dropZone = el("div", {
      class: "attach-drop", role: "button", tabindex: o.readonly ? "-1" : "0",
      "aria-label": dropTitle
    }, [
      el("span", { class: "attach-drop-icon" }, svgIcon("upload", 24)),
      el("span", { class: "attach-drop-title" }, dropTitle),
      el("span", { class: "attach-drop-sub" }, "或拖拽到此处")
    ]);
    var input = el("input", {
      type: "file", multiple: !toolPost, hidden: true, tabindex: "-1",
      "data-entry": "file",
      accept: toolPost
        ? ".html"
        : ".jpg,.jpeg,.png,.webp,.pdf,.zip,.stl,.step,.stp,.iges,.igs,.3mf,.amf,.obj,.fcstd,.scad,.gcode,.7z"
    });
    var note = el("p", { class: "attach-hint" }, toolPost
      ? "HTML 文件 · ≤2MB"
      : "常见图片 / 文档 / 工程文件 · 单个 ≤100MB");
    if (o.readonly) {
      dropZone.setAttribute("aria-disabled", "true");
      dropZone.classList.add("is-disabled");
    }

    function statusText(item) {
      if (item.status === "ready") return "已就绪";
      if (item.status === "uploading") return "上传中";
      if (item.status === "failed") return "上传失败";
      return "未完成";
    }

    function rowFor(item) {
      var row = el("div", { class: "attach-row", "data-status": item.status });
      var ico = el("span", { class: "attach-ico" }, MIME_LABEL[item.mime] || "FILE");
      var main = el("div", { class: "attach-main" });
      var name = el("span", { class: "attach-name", title: item.file_name }, item.file_name);
      var meta = el("span", { class: "attach-meta" }, fmtBytes(item.size_bytes) + (item.status === "ready" ? "" : " · " + statusText(item)));
      var barWrap = el("div", { class: "attach-progress" }, el("span", { class: "attach-bar" }));
      var pct = el("span", { class: "attach-pct" });
      item.refs = { meta: meta, bar: barWrap.firstChild, pct: pct };
      main.appendChild(name);
      main.appendChild(meta);
      if (item.status === "uploading") {
        pct.textContent = (item.progress || 0) + "%";
        barWrap.firstChild.style.width = (item.progress || 0) + "%";
        main.appendChild(el("div", { class: "attach-progress-line" }, [barWrap, pct]));
      }
      if (item.error) {
        var err = el("p", { class: "attach-error" }, uploadErrorText(item.error));
        main.appendChild(err);
      }
      var actions = el("div", { class: "attach-actions" });
      if (!o.readonly) {
        if (item.status === "failed" && item.file) {
          var retry = el("button", { class: "attach-retry", type: "button" }, "重试");
          retry.addEventListener("click", function () { retryItem(item); });
          actions.appendChild(retry);
        }
        var rm = el("button", {
          class: "attach-remove", type: "button",
          "aria-label": "移除 " + item.file_name
        }, "×");
        rm.addEventListener("click", function () {
          if (item.status === "uploading") cancelItem(item); else removeItem(item);
        });
        actions.appendChild(rm);
      }
      row.appendChild(ico);
      row.appendChild(main);
      row.appendChild(actions);
      return row;
    }

    function paint() {
      clear(listHost);
      items.forEach(function (it) { listHost.appendChild(rowFor(it)); });
      empty.hidden = items.length > 0;
      if (o.onChange) o.onChange();
    }

    function updateProgress(item) {
      if (!item.refs) return;
      item.refs.pct.textContent = (item.progress || 0) + "%";
      item.refs.bar.style.width = (item.progress || 0) + "%";
      item.refs.meta.textContent = fmtBytes(item.size_bytes) + " · 上传中 " + (item.progress || 0) + "%";
    }

    function dropItem(item) {
      var i = items.indexOf(item);
      if (i >= 0) items.splice(i, 1);
      paint();
    }

    function ensurePostId() {
      if (o.ensurePost) return Promise.resolve(o.ensurePost());
      return Promise.resolve(o.postId || null);
    }

    function runItem(item, postId) {
      item.status = "uploading";
      item.progress = 0;
      item.error = null;
      item.canceled = false;
      paint();
      return uploadOneFile({
        kind: "post_file",
        postId: postId,
        file: item.file,
        mime: item.mime,
        onProgress: function (loaded, total) {
          item.progress = total ? Math.min(100, Math.round(loaded / total * 100)) : 0;
          updateProgress(item);
        },
        onAttachment: function (id) {
          item.attachmentId = id;
          /* 用户在 init 返回前就点了取消：现在补一次取消清理，避免库中留 uploading 行。 */
          if (item.canceled) {
            Api.uploadCancel(id).then(function () { /* best effort */ }, function () { /* best effort */ });
          }
        },
        registerAbort: function (fn) {
          item.abort = fn;
          item.untrackAbort = trackUploadAbort(fn);
        }
      }).then(function (res) {
        if (item.untrackAbort) { item.untrackAbort(); item.untrackAbort = null; }
        item.abort = null;
        if (item.canceled) return;
        if (res.aborted) { cancelItem(item); return; }
        if (res.ok) {
          item.status = "ready";
          item.remote = true;
          item.progress = 100;
          if (res.data && res.data.size_bytes) item.size_bytes = res.data.size_bytes;
          if (res.data && res.data.mime_type) item.mime = res.data.mime_type;
          paint();
          if (o.onReady) o.onReady(item);
        } else {
          item.status = "failed";
          item.error = res.error;
          paint();
          if (!maybeHandleAuthError(res.error) && (res.error.code === "RATE_LIMITED" || res.error.code === "QUOTA_EXCEEDED")) {
            toast(uploadErrorText(res.error));
          }
        }
      });
    }

    /* 上传队列：同一时间只传一个文件，避免并发 OSS 核验在冷启动时互相拖慢；
       仍逐文件显示进度，失败可单独重试。 */
    var queue = [];
    var pumping = false;
    function enqueue(item) {
      queue.push(item);
      pumpQueue();
    }
    function pumpQueue() {
      if (pumping) return;
      var item = queue.shift();
      if (!item) return;
      if (item.status !== "uploading") { pumpQueue(); return; }
      pumping = true;
      ensurePostId().then(function (postId) {
        if (!postId) {
          /* 未拿到 post_id（如标题无效/草稿创建失败）：提示已由 ensurePost 给出，
             这里直接丢弃该文件行，绝不伪造 VALIDATION_FAILED 失败行。 */
          dropItem(item);
          pumping = false;
          pumpQueue();
          return;
        }
        runItem(item, postId).then(function () {
          pumping = false;
          pumpQueue();
        }, function () {
          pumping = false;
          pumpQueue();
        });
      });
    }

    function retryItem(item) {
      if (!item.file) return;
      /* 失败后重新开始：旧 attachment 已在失败路径取消；这里清空 id 重新 init。 */
      item.attachmentId = null;
      item.reSigned = false;
      item.status = "uploading";
      item.progress = 0;
      item.error = null;
      item.canceled = false;
      paint();
      enqueue(item);
    }

    function cancelItem(item) {
      item.canceled = true;
      var qi = queue.indexOf(item);
      if (qi >= 0) queue.splice(qi, 1);
      if (item.abort) { try { item.abort(); } catch (_) { /* ignore */ } }
      if (item.untrackAbort) { item.untrackAbort(); item.untrackAbort = null; }
      if (item.attachmentId) {
        var id = item.attachmentId;
        Api.uploadCancel(id).then(function (r) {
          if (!r.ok && !maybeHandleAuthError(r.error)) toast(uploadErrorText(r.error));
        });
      }
      dropItem(item);
    }

    function removeItem(item) {
      if (!item.attachmentId) { dropItem(item); return; }
      openConfirmDialog({
        title: "移除附件", okLabel: "移除", okClass: "btn-danger",
        body: [el("p", null, "确定移除「" + item.file_name + "」？文件会从云端删除，占用空间退回。")],
        onRun: function () { return Api.uploadCancel(item.attachmentId); },
        onSuccess: function () { dropItem(item); toast("附件已移除"); },
        onConflict: function () { onRoute(); }
      });
    }

    function addFiles(fileList) {
      var files = Array.prototype.slice.call(fileList || []);
      if (!files.length || o.readonly) return;
      /* 前置条件不满足（如新建页标题还无效）时直接返回：不建行、不发 upload-init。 */
      if (o.precheck && !o.precheck()) return;
      var added = [];
      files.forEach(function (file) {
        if (toolPost && items.length >= 1) { toast("工具帖需要 1 个 HTML 文件（≤2MB）。"); return; }
        if (IMAGE_MIME.indexOf(normalizeUploadMime(file)) >= 0) {
          toast("图片请用上方图片入口");
          return;
        }
        var v = validateUploadFile(file, false, toolPost);
        if (!v.ok) { toast(v.msg); return; }
        var item = {
          file: file, mime: v.mime, file_name: file.name, size_bytes: file.size,
          status: "uploading", progress: 0, remote: false
        };
        items.push(item);
        added.push(item);
      });
      if (!added.length) return;
      paint();
      added.forEach(enqueue);
    }

    function openPicker() { if (!o.readonly) input.click(); }
    dropZone.addEventListener("click", openPicker);
    dropZone.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); openPicker(); }
    });
    ["dragenter", "dragover"].forEach(function (name) {
      dropZone.addEventListener(name, function (ev) {
        ev.preventDefault();
        if (!o.readonly) dropZone.classList.add("is-over");
      });
    });
    ["dragleave", "dragend", "drop"].forEach(function (name) {
      dropZone.addEventListener(name, function (ev) {
        ev.preventDefault();
        dropZone.classList.remove("is-over");
      });
    });
    dropZone.addEventListener("drop", function (ev) {
      if (o.readonly) return;
      var dt = ev.dataTransfer;
      if (dt && dt.files && dt.files.length) addFiles(dt.files);
    });
    input.addEventListener("change", function () {
      addFiles(input.files);
      input.value = "";
    });

    paint();
    return {
      root: el("div", { class: "attach-block" }, [dropZone, note, listHost, empty, input]),
      items: items,
      hasUploading: function () {
        return items.some(function (it) { return it.status === "uploading"; });
      },
      readyIds: function () {
        return items.filter(function (it) { return it.status === "ready" && it.attachmentId; })
          .map(function (it) { return it.attachmentId; });
      },
      dispose: function () {
        items.forEach(function (it) {
          if (it.abort) { try { it.abort(); } catch (_) { /* ignore */ } }
          if (it.untrackAbort) it.untrackAbort();
        });
      }
    };
  }

  /* 详情页只读附件列表（匿名可下公开帖附件；点击时才换 120 秒签名 URL）。
   * 工具帖的 html 附件：给「运行」与「下载」（下载源码默认开放）。 */
  /* 详情图集：主图（contain，≤480px）+ 缩略图行（64px）；点缩略图换主图，点主图开 lightbox。 */
  function postGallery(ids, title) {
    if (!ids || !ids.length) return null;
    var state = { index: 0, urls: [] };
    var mainWrap = el("div", { class: "gallery-main" });
    var mainImg = el("img", { class: "gallery-main-img", alt: title || "" });
    mainWrap.appendChild(mainImg);
    var thumbs = el("div", { class: "gallery-thumbs" });
    var root = el("section", { class: "dc-section gallery", id: "gallery" }, [
      el("h3", null, "图片（" + ids.length + "）"), mainWrap, thumbs
    ]);

    function setActive(i) {
      state.index = i;
      if (state.urls[i]) mainImg.src = state.urls[i];
      Array.prototype.forEach.call(thumbs.childNodes, function (node, idx) {
        node.classList.toggle("is-active", idx === i);
        node.setAttribute("aria-current", idx === i ? "true" : "false");
      });
    }

    ids.forEach(function (id, idx) {
      var thumb = el("button", {
        class: "gallery-thumb", type: "button", "data-index": String(idx),
        "aria-label": "查看第 " + (idx + 1) + " 张图片"
      }, el("span", { class: "gallery-thumb-ph" }, "…"));
      thumb.addEventListener("click", function () { setActive(idx); });
      thumbs.appendChild(thumb);
      imageUrlFor(id).then(function (url) {
        if (!url) return;
        state.urls[idx] = url;
        var img = el("img", { class: "gallery-thumb-img", src: url, alt: "", loading: "lazy" });
        clear(thumb); thumb.appendChild(img);
        if (idx === 0) setActive(0);
      });
    });

    mainWrap.addEventListener("click", function () {
      if (state.urls.length) openLightbox(state.urls, state.index, title);
    });
    mainWrap.setAttribute("role", "button");
    mainWrap.setAttribute("tabindex", "0");
    mainWrap.setAttribute("aria-label", "查看大图");
    mainWrap.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); openLightbox(state.urls, state.index, title); }
    });
    return root;
  }

  /* 全屏 lightbox：左右切换、Esc/×/点遮罩关闭、计数、焦点 trap、关闭回焦。 */
  function openLightbox(urls, startIndex, title) {
    var list = (urls || []).filter(Boolean);
    if (!list.length) return;
    var index = Math.min(startIndex || 0, list.length - 1);
    var trigger = document.activeElement;
    var wrap = el("div", { class: "lightbox", role: "dialog", "aria-modal": "true", "aria-label": (title || "图片") + " 大图" });
    var img = el("img", { class: "lightbox-img", alt: title || "" });
    var counter = el("span", { class: "lightbox-count" });
    var closeBtn = el("button", { class: "lightbox-close", type: "button", "aria-label": "关闭" }, "×");
    var prev = el("button", { class: "lightbox-nav lightbox-prev", type: "button", "aria-label": "上一张" }, "‹");
    var next = el("button", { class: "lightbox-nav lightbox-next", type: "button", "aria-label": "下一张" }, "›");
    wrap.appendChild(img); wrap.appendChild(counter);
    wrap.appendChild(closeBtn); wrap.appendChild(prev); wrap.appendChild(next);
    document.body.appendChild(wrap);
    document.body.classList.add("lightbox-open");

    function paint() {
      img.src = list[index];
      counter.textContent = (index + 1) + "/" + list.length;
      prev.hidden = list.length < 2;
      next.hidden = list.length < 2;
    }
    function close() {
      document.removeEventListener("keydown", onKey, true);
      document.body.classList.remove("lightbox-open");
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      if (trigger && document.contains(trigger)) { try { trigger.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
    }
    function onKey(ev) {
      if (ev.key === "Escape") { ev.preventDefault(); close(); return; }
      if (ev.key === "ArrowLeft" && list.length > 1) { index = (index - 1 + list.length) % list.length; paint(); }
      if (ev.key === "ArrowRight" && list.length > 1) { index = (index + 1) % list.length; paint(); }
      if (ev.key === "Tab") {
        var focusables = [closeBtn, prev, next].filter(function (n) { return !n.hidden; });
        var i = focusables.indexOf(document.activeElement);
        ev.preventDefault();
        var nextIdx = ev.shiftKey ? (i <= 0 ? focusables.length - 1 : i - 1) : (i + 1) % focusables.length;
        focusables[nextIdx].focus();
      }
    }
    prev.addEventListener("click", function (ev) { ev.stopPropagation(); index = (index - 1 + list.length) % list.length; paint(); });
    next.addEventListener("click", function (ev) { ev.stopPropagation(); index = (index + 1) % list.length; paint(); });
    closeBtn.addEventListener("click", function (ev) { ev.stopPropagation(); close(); });
    img.addEventListener("click", function (ev) { ev.stopPropagation(); });
    wrap.addEventListener("click", function (ev) { if (ev.target === wrap) close(); });
    document.addEventListener("keydown", onKey, true);
    paint();
    try { closeBtn.focus({ preventScroll: true }); } catch (_) { closeBtn.focus(); }
  }

  function attachmentReadonlyList(list, opts) {
    opts = opts || {};
    var isTool = opts.postType === "tool";
    var postId = opts.postId || "";
    var host = el("div", { class: "attach-list" });
    list.forEach(function (a) {
      var isHtml = String(a.mime_type || "") === "text/html";
      var toolHtml = isTool && isHtml;
      var row = el("div", { class: "attach-row", "data-status": "ready" });
      row.appendChild(el("span", { class: "attach-ico" }, MIME_LABEL[a.mime_type] || "FILE"));
      var main = el("div", { class: "attach-main" });
      main.appendChild(el("div", { class: "attach-name", title: a.file_name }, a.file_name));
      main.appendChild(el("div", {
        class: "attach-meta"
      }, fmtBytes(a.size_bytes) + (toolHtml ? " · 站内运行" : " · 点击下载（链接 2 分钟内有效）")));
      row.appendChild(main);
      var actions = el("div", { class: "attach-actions" });
      if (toolHtml) {
        actions.appendChild(el("a", {
          class: "btn btn-primary btn-sm", href: toolRunUrl(postId)
        }, "运行"));
        var dlx = el("button", { class: "btn-quiet btn-sm", type: "button" }, "下载");
        dlx.addEventListener("click", function () { downloadAttachment(a, dlx); });
        actions.appendChild(dlx);
      } else {
        var dl = el("button", { class: "btn btn-primary btn-sm", type: "button" }, "下载");
        dl.addEventListener("click", function () { downloadAttachment(a, dl); });
        actions.appendChild(dl);
      }
      row.appendChild(actions);
      host.appendChild(row);
    });
    return host;
  }

  function downloadAttachment(a, btn) {
    var w = null;
    try { w = window.open("about:blank", "_blank"); } catch (_) { w = null; }
    var old = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "准备中…"; }
    Api.downloadUrl(a.id).then(function (r) {
      if (btn) { btn.disabled = false; btn.textContent = old; }
      if (!r.ok) {
        if (w) { try { w.close(); } catch (_) { /* ignore */ } }
        toast(r.error && r.error.code === "RATE_LIMITED" ? "下载过于频繁，请稍后再试。" : Api.friendly(r.error));
        return;
      }
      if (w && !w.closed) { try { w.location.href = r.data.url; return; } catch (_) { /* fallthrough */ } }
      window.open(r.data.url, "_blank", "noopener");
    });
  }

  /* S91：配额改由主页统计带直接取（见 renderUser 的 member-stats），旧的独立配额行已删除 */

  function avatarEditor(profile) {
    var nick = (profile && profile.nickname) ? String(profile.nickname).trim() : "";
    var initial = nick ? nick.charAt(0).toUpperCase() : "我";
    var preview = el("span", { class: "avatar avatar-lg", "aria-hidden": "true" }, initial);
    /* 只承载状态（压缩中 / 上传中 / 已取消）；格式与大小约束由 accept、title 与内联错误承载 */
    var status = el("p", { class: "avatar-status", role: "status", "aria-live": "polite" });
    var barWrap = el("div", { class: "attach-progress", hidden: true }, el("span", { class: "attach-bar" }));
    var input = el("input", { type: "file", accept: ".jpg,.jpeg,.png,.webp", hidden: true, tabindex: "-1" });
    var btn = el("button", {
      class: "btn btn-quiet btn-sm", type: "button",
      title: "JPG / PNG / WebP；超过 2 MB 会先在本地压缩"
    }, "更换头像");
    var cancelBtn = el("button", { class: "btn-quiet attach-btn", type: "button", hidden: true }, "取消");
    var errSlot = el("div");
    var fieldErr = el("p", { class: "avatar-error", role: "alert" });
    var attachmentId = profile && profile.avatar_attachment_id ? profile.avatar_attachment_id : null;
    var abortFn = null, untrack = null;

    function setAvatarError(msg) { fieldErr.textContent = msg || ""; }

    function paintPreview(url) {
      clear(preview);
      preview.appendChild(el("img", { class: "avatar-img", src: url, alt: "" }));
    }
    if (attachmentId) {
      resolveAvatarUrl(attachmentId, paintPreview);
    }

    function finishProgress() {
      barWrap.hidden = true;
      barWrap.firstChild.style.width = "0%";
      btn.disabled = false;
      cancelBtn.hidden = true;
      status.textContent = "";
      if (untrack) { untrack(); untrack = null; }
      abortFn = null;
    }

    function beginUpload(file, mime) {
      clear(errSlot);
      /* 本地预览（blob: 已由 CSP img-src 放行） */
      try { paintPreview(URL.createObjectURL(file)); } catch (_) { /* ignore */ }
      var item = { attachmentId: null, canceled: false };
      btn.disabled = true;
      cancelBtn.hidden = false;
      barWrap.hidden = false;
      status.textContent = "上传中 0%…";
      uploadOneFile({
        kind: "avatar",
        postId: null,
        file: file,
        mime: mime,
        onProgress: function (loaded, total) {
          var pct = total ? Math.min(100, Math.round(loaded / total * 100)) : 0;
          barWrap.firstChild.style.width = pct + "%";
          status.textContent = "上传中 " + pct + "%…";
        },
        onAttachment: function (id) { item.attachmentId = id; },
        registerAbort: function (fn) { abortFn = fn; untrack = trackUploadAbort(fn); }
      }).then(function (res) {
        finishProgress();
        if (item.canceled) return;
        if (res.aborted) { cancelAvatar(item.attachmentId); return; }
        if (!res.ok) {
          if (!maybeHandleAuthError(res.error)) {
            if (res.error.code === "RATE_LIMITED" || res.error.code === "QUOTA_EXCEEDED") toast(uploadErrorText(res.error));
            errSlot.appendChild(errorBox(res.error));
          }
          return;
        }
        var newId = res.attachmentId;
        if (profile) profile.avatar_attachment_id = newId;
        if (state.profile) state.profile.avatar_attachment_id = newId;
        delete avatarUrlCache[newId];
        resolveAvatarUrl(newId, paintPreview);
        renderNav();
        toast("头像已更新");
      });
    }

    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      input.value = "";
      if (!file) return;
      clear(errSlot);
      setAvatarError("");
      var overSize = file.size > MAX_AVATAR_BYTES;
      /* 超限图片只跳过「大小」这一条；格式/后缀白名单仍按原校验走（不放大服务端允许范围） */
      var guess = normalizeUploadMime(file);
      var v;
      if (!overSize) {
        v = validateUploadFile(file, true);
      } else if (IMAGE_MIME.indexOf(guess) < 0) {
        v = { ok: false, msg: "头像只支持 JPG / PNG / WebP 图片。" };
      } else if (!mimeSuffixOk(file.name, guess)) {
        v = { ok: false, msg: "头像文件后缀与实际类型不一致，请换文件或改成正确后缀。" };
      } else {
        v = { ok: true, mime: guess };
      }
      if (!v.ok) { setAvatarError(v.msg); return; }
      if (!overSize) { beginUpload(file, v.mime); return; }
      btn.disabled = true;
      status.textContent = "压缩中…";
      compressAvatarFile(file, v.mime).then(function (out) {
        status.textContent = "";
        beginUpload(out.file, out.mime);
      }, function () {
        btn.disabled = false;
        status.textContent = "";
        setAvatarError("图片超过 2 MB，压缩失败或压缩后仍超限，请换一张更小的图片。");
      });
    });

    function cancelAvatar(id) {
      if (id) Api.uploadCancel(id).then(function () { /* 尽力清理 */ });
      if (profile) profile.avatar_attachment_id = attachmentId;
      if (state.profile) state.profile.avatar_attachment_id = attachmentId;
      if (attachmentId) resolveAvatarUrl(attachmentId, paintPreview);
      else { clear(preview); preview.appendChild(document.createTextNode(initial)); }
      toast("已取消上传");
    }

    btn.addEventListener("click", function () { input.click(); });
    cancelBtn.addEventListener("click", function () {
      if (abortFn) { try { abortFn(); } catch (_) { /* ignore */ } }
      if (untrack) { untrack(); untrack = null; }
      abortFn = null;
      btn.disabled = false;
      cancelBtn.hidden = true;
      barWrap.hidden = true;
      status.textContent = "已取消上传。";
    });

    var host = el("div", { class: "avatar-edit" }, [
      el("div", { class: "avatar-edit-preview" }, preview),
      el("div", { class: "avatar-edit-main" }, [status, barWrap, fieldErr, errSlot, el("div", { class: "btn-row" }, [btn, cancelBtn]), input])
    ]);
    return {
      root: host,
      refresh: function () {
        var id = profile && profile.avatar_attachment_id ? profile.avatar_attachment_id : null;
        if (id) resolveAvatarUrl(id, paintPreview);
      }
    };
  }

  function badge(status) {
    var label = STATUS_LABEL[status] || status || "未知";
    return el("span", { class: "badge badge-" + (status || "unknown") }, label);
  }

  /* ══════════ 提示 / 错误 ══════════ */
  var toastTimer = null;
  function toastShow() {
    if (!toastTopLayer) { toastEl.hidden = false; return; }
    toastEl.removeAttribute("hidden");
    try {
      if (!toastEl.matches(":popover-open")) toastEl.showPopover();
    } catch (_) {
      /* 提层失败（老浏览器 / 顶层被占用等）：退回普通固定定位，至少非 modal 场景可见 */
      toastTopLayer = false;
      try { toastEl.removeAttribute("popover"); } catch (_e) { /* ignore */ }
      toastEl.hidden = false;
    }
  }
  function toastHide() {
    if (toastTopLayer) {
      try { if (toastEl.matches(":popover-open")) toastEl.hidePopover(); } catch (_) { /* ignore */ }
    }
    toastEl.hidden = true;
  }
  function toast(msg) {
    toastEl.textContent = msg;
    toastShow();
    // 强制 reflow 以触发过渡
    void toastEl.offsetWidth;
    toastEl.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove("show");
      setTimeout(toastHide, 220);
    }, 6000);
  }

  function errorBox(err, onRetry) {
    var msg = Api.friendly(err);
    var meta = [];
    if (err && err.code) meta.push("代码 " + err.code);
    if (err && err.requestId) meta.push("请求编号 " + err.requestId);
    var kids = [el("p", null, msg)];
    if (meta.length) kids.push(el("p", { class: "err-meta" }, meta.join(" · ")));
    if (onRetry) kids.push(el("div", { class: "btn-row" }, el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: onRetry }, "重试")));
    return el("div", { class: "error-box", role: "alert" }, kids);
  }

  function maybeHandleAuthError(err) {
    if (err && err.code === "UNAUTHENTICATED") {
      Api.signOut();
      setSession(null);
      state.profile = null;
      renderNav();
      state.loginNotice = "登录已过期，请重新登录。";
      navigate("/login");
      return true;
    }
    return false;
  }

  /* ══════════ 表单字段助手 ══════════ */
  function makeField(o) {
    var id = o.id;
    var errId = id + "-err";
    var hintId = id + "-hint";
    var attrs = { id: id, name: id, type: o.type || "text", autocomplete: o.autocomplete || "off" };
    if (o.required) attrs.required = true;
    if (o.maxlength != null) attrs.maxlength = o.maxlength;
    if (o.minlength != null) attrs.minlength = o.minlength;
    if (o.pattern) attrs.pattern = o.pattern;
    if (o.placeholder) attrs.placeholder = o.placeholder;
    if (o.disabled) attrs.disabled = true;
    if (o.value != null) attrs.value = o.value;
    var input;
    if (o.options) {
      input = el("select", { id: attrs.id, name: attrs.name, required: attrs.required, disabled: attrs.disabled });
      o.options.forEach(function (op) {
        var sel = (o.value != null ? o.value : o.options[0].value) === op.value;
        input.appendChild(el("option", { value: op.value, selected: sel ? true : null }, op.label));
      });
    } else if (o.textarea) {
      input = el("textarea", attrs);
      input.rows = o.rows || 3;
      if (o.value != null) input.value = o.value;
    } else {
      input = el("input", attrs);
    }
    var described = [];
    var hintNode = null;
    if (o.hint) { hintNode = el("p", { class: "hint", id: hintId }, o.hint); described.push(hintId); }
    if (o.privateHint) { hintNode = el("p", { class: "hint-private", id: hintId }, o.privateHint); described.push(hintId); }
    described.push(errId);
    input.setAttribute("aria-describedby", described.join(" "));
    var errNode = el("p", { class: "field-error", id: errId, "aria-live": "polite" });
    var labelNode = el("label", { for: id }, [o.label, o.required ? el("span", { class: "req", "aria-hidden": "true" }, "*") : null]);
    var root = el("div", { class: "field" }, [labelNode, input, hintNode, errNode]);
    return {
      root: root, input: input,
      getValue: function () { return input.value; },
      setError: function (msg) {
        errNode.textContent = msg || "";
        if (msg) input.setAttribute("aria-invalid", "true");
        else input.removeAttribute("aria-invalid");
      }
    };
  }

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var STUDENT_RE = /^[A-Za-z0-9]{4,20}$/;

  // 申请资料字段（昵称/真名/学号/备注/联系方式），返回 refs 与校验
  function buildApplyFields(prefix, prefill, disabled) {
    prefill = prefill || {};
    var nickname = makeField({ id: prefix + "-nickname", label: "公开昵称", required: true, maxlength: 24, autocomplete: "nickname", placeholder: "2–24 字，获批后公开且需唯一", value: prefill.nickname || "", disabled: disabled });
    var realName = makeField({ id: prefix + "-realname", label: "真实姓名", required: true, maxlength: 40, autocomplete: "name", placeholder: "2–40 字", privateHint: "仅本人与管理员可见，用于审批，不会公开。", value: prefill.real_name || "", disabled: disabled });
    var studentId = makeField({ id: prefix + "-studentid", label: "学号", required: true, maxlength: 20, autocomplete: "off", placeholder: "4–20 位字母或数字", pattern: "[A-Za-z0-9]{4,20}", privateHint: "仅本人与管理员可见，不会公开。", value: prefill.student_id || "", disabled: disabled });
    var applyNote = makeField({ id: prefix + "-note", label: "申请备注（可选）", textarea: true, rows: 3, maxlength: 500, autocomplete: "off", placeholder: "想加入的方向、说明等，≤500 字", privateHint: "仅本人与管理员可见。", value: prefill.apply_note || "", disabled: disabled });
    var contact = makeField({ id: prefix + "-contact", label: "联系方式（可选）", maxlength: 120, autocomplete: "off", placeholder: "供管理员线下转交密码重置链接，≤120 字", privateHint: "仅本人与管理员可见。", value: prefill.contact || "", disabled: disabled });
    var refs = { nickname: nickname, real_name: realName, student_id: studentId, apply_note: applyNote, contact: contact };
    var nodes = [nickname.root, realName.root, studentId.root, applyNote.root, contact.root];

    function validate() {
      var values = {
        nickname: nickname.getValue().trim(),
        real_name: realName.getValue().trim(),
        student_id: studentId.getValue().trim(),
        apply_note: applyNote.getValue().trim(),
        contact: contact.getValue().trim()
      };
      var firstBad = null;
      function check(ref, ok, msg) { ref.setError(ok ? "" : msg); if (!ok && !firstBad) firstBad = ref.input; return ok; }
      var ok = true;
      ok = check(nickname, values.nickname.length >= 2 && values.nickname.length <= 24, "昵称需 2–24 字。") && ok;
      ok = check(realName, values.real_name.length >= 2 && values.real_name.length <= 40, "真实姓名需 2–40 字。") && ok;
      ok = check(studentId, STUDENT_RE.test(values.student_id), "学号需 4–20 位字母或数字。") && ok;
      ok = check(applyNote, values.apply_note.length <= 500, "备注不能超过 500 字。") && ok;
      ok = check(contact, values.contact.length <= 120, "联系方式不能超过 120 字。") && ok;
      if (firstBad) firstBad.focus();
      return { ok: ok, values: values };
    }
    return { nodes: nodes, refs: refs, validate: validate };
  }

  /* ══════════ 导航 / 路由 ══════════ */
  function setSession(session) {
    state.session = session || null;
    state.user = session ? session.user : null;
    if (!session) state.profileStatusHint = null;
  }
  function isAdminHint() {
    return !!(state.user && state.user.app_metadata && state.user.app_metadata.role === "admin");
  }

  function navItem(href, label, active, cls, title) {
    var a = el("a", { href: href, class: cls || null, title: title || null }, label);
    if (active) a.setAttribute("aria-current", "page");
    return a;
  }

  /* 真实头像菜单：身份只来自真实会话；未登录为访客菜单，不提供任何演示身份切换。
   * DOM/class 与 previews/06-08 的 .avatar-btn + .account-menu 一致。 */
  function avatarMenu() {
    var nick = state.profile && state.profile.nickname ? String(state.profile.nickname).trim() : "";
    var label = !state.session ? "匿名访客" : (nick || "已登录成员");
    var initial = nick ? nick.charAt(0).toUpperCase() : (state.session ? "我" : "");
    var btn = el("button", {
      class: "avatar-btn", id: "account-btn", type: "button", "aria-haspopup": "menu",
      "aria-expanded": "false", "aria-controls": "nav-account-menu", "aria-label": "个人中心",
      title: "个人中心 · " + label
    });
    if (state.session && state.profile && state.profile.avatar_attachment_id) {
      var navImg = el("img", { class: "avatar-img avatar-btn-img", alt: "" });
      btn.appendChild(navImg);
      resolveAvatarUrl(state.profile.avatar_attachment_id, function (url) { navImg.src = url; });
    } else if (initial) {
      btn.appendChild(el("span", { class: "avatar-initial" }, initial));
    } else {
      btn.appendChild(svgIcon("user", 18));
    }
    var menu = el("div", { class: "account-menu", id: "nav-account-menu", role: "menu", "aria-label": "个人中心", hidden: true });
    menu.appendChild(el("p", { class: "menu-head", role: "presentation" }, label));

    function addLink(text, href, id) {
      var a = el("a", { class: "menu-item", role: "menuitem", href: href }, text);
      if (id) a.id = id;
      a.addEventListener("click", function () { close(false); });
      return a;
    }
    function addButton(text, fn, id) {
      var b = el("button", { class: "menu-item", type: "button", role: "menuitem" }, text);
      if (id) b.id = id;
      b.addEventListener("click", function () { close(true); fn(); });
      return b;
    }

    /* 分隔线按「可见分组」生成：组间一条、首尾无、相邻不重复。
       管理台仅管理员可见，其分组为空时自动不产生分隔线。 */
    var groups = [];
    if (state.session) {
      var approved = !!(state.profile && state.profile.status === "approved");
      groups.push(approved
        ? [addLink("我的主页", "#/u/" + encodeURIComponent(state.user.id), "menu-profile")]
        : [addLink("入社申请", "#/status", "menu-profile")]);
      var adminGroup = [];
      if (isAdminHint()) adminGroup.push(addLink("管理台", "#/admin", "menu-admin"));
      if (adminGroup.length) groups.push(adminGroup);
      groups.push([addButton("退出登录", openLogoutConfirm, "menu-auth")]);
    } else {
      groups.push([addButton("我的主页", function () {
        state.loginNotice = "登录后可查看自己的主页、内容与账号。";
        navigate("/login");
      }, "menu-profile")]);
      groups.push([addLink("登录 / 注册", "#/login", "menu-auth")]);
      groups.push([addLink("注册并申请", "#/register"), addLink("浏览公开内容", "#/explore")]);
    }
    groups.forEach(function (group, i) {
      if (i > 0) menu.appendChild(el("div", { class: "menu-divider", role: "separator" }));
      group.forEach(function (node) { menu.appendChild(node); });
    });

    var menuOpen = false;
    function visibleItems() {
      return Array.prototype.filter.call(menu.querySelectorAll(".menu-item"), function (b) { return !b.hidden; });
    }
    function focusEl(node) {
      if (!node) return;
      try { node.focus({ preventScroll: true }); } catch (_) { node.focus(); }
    }
    function open() {
      menu.hidden = false;
      menuOpen = true;
      btn.setAttribute("aria-expanded", "true");
      document.addEventListener("pointerdown", onDocPointer, true);
      document.addEventListener("keydown", onDocKey);
      var items = visibleItems();
      if (items.length) focusEl(items[0]);
    }
    function close(restoreFocus) {
      if (!menuOpen) return;
      menu.hidden = true;
      menuOpen = false;
      btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("pointerdown", onDocPointer, true);
      document.removeEventListener("keydown", onDocKey);
      if (restoreFocus) focusEl(btn);
    }
    function onDocPointer(ev) {
      if (!menu.contains(ev.target) && !btn.contains(ev.target)) close(false);
    }
    function onDocKey(ev) {
      if (ev.key === "Escape") { ev.preventDefault(); close(true); return; }
      if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp" && ev.key !== "Home" && ev.key !== "End") return;
      var items = visibleItems();
      if (!items.length) return;
      ev.preventDefault();
      var i = items.indexOf(document.activeElement);
      var next = i;
      if (ev.key === "ArrowDown") next = (i + 1) % items.length;
      else if (ev.key === "ArrowUp") next = (i - 1 + items.length) % items.length;
      else if (ev.key === "Home") next = 0;
      else next = items.length - 1;
      focusEl(items[next]);
    }
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (menuOpen) close(true); else open();
    });
    menu.addEventListener("focusout", function (ev) {
      if (menuOpen && ev.relatedTarget && !menu.contains(ev.relatedTarget) && ev.relatedTarget !== btn) close(false);
    });
    accountWrap.appendChild(btn);
    accountWrap.appendChild(menu);
  }

  function renderNav() {
    if (!navEl || !accountWrap) return;
    var active = state.route === "/" ? "home"
      : (state.route === "/explore" || state.route === "/p") ? "explore"
        : (state.route === "/wiki" || state.route === "/k") ? "wiki" : "";
    Array.prototype.forEach.call(navEl.querySelectorAll("a[data-nav]"), function (a) {
      var on = a.dataset.nav === active;
      a.classList.toggle("is-active", on);
      if (on) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    if (publishTopEl) publishTopEl.classList.toggle("is-active", state.route === "/me/new" || state.route === "/me/edit");
    appEl.classList.toggle("is-home", state.route === "/");
    mainEl.classList.toggle("is-home", state.route === "/");
    clear(accountWrap);
    avatarMenu();
  }

  /* 合并后的「我的主页」分栏：内容 / 账号与权限；管理台已拆成独立入口 */
  function finishLogout() {
    setSession(null);
    resetAdminState();
    state.profile = null; state.profileStatusHint = null; state.draftApply = null; state.myPosts = [];
    renderNav();
    toast("已退出登录");
    navigate("/");
    state.loggingOut = false;
  }

  async function doLogout() {
    state.loggingOut = true;
    await Api.signOut();
    finishLogout();
  }

  function openLogoutConfirm() {
    openConfirmDialog({
      title: "退出登录",
      okLabel: "退出登录",
      okClass: "btn-danger",
      body: [el("p", null, "确定退出当前账号？退出后需重新登录才能发布、评论或管理。")],
      onRun: function () {
        return Api.signOut().then(function () { return { ok: true, data: {} }; });
      },
      onSuccess: function () { finishLogout(); }
    });
  }

  function parseRoute() {
    var raw = location.hash.replace(/^#/, "");
    state.routeParams = {};
    if (!raw || raw === "/") return "/";
    var qs = raw.split("?")[1] || "";
    var h = raw.split("?")[0];
    if (h.charAt(0) !== "/") h = "/" + h;
    var seg = h.split("/").filter(function (s) { return s.length; });
    var base = "/" + (seg[0] || "");
    if (seg[0] === "explore") {
      var sp = new URLSearchParams(qs);
      var cat = sp.get("cat") || "";
      /* 复数别名（boards/drivers/models）与单数同义，便于分享深链 */
      var CAT_ALIAS = { boards: "board", drivers: "driver", models: "model", tools: "tool", others: "other" };
      if (CAT_ALIAS[cat]) cat = CAT_ALIAS[cat];
      state.routeParams.cat = EXPLORE_TYPES.indexOf(cat) >= 0 ? cat : "";
      state.routeParams.view = sp.get("view") === "latest" ? "latest" : "recommended";
      state.routeParams.q = sp.get("q") || "";
      return "/explore";
    }
    /* 旧链接兼容：#/browse/<type> 与 #/featured 统一进探索页，不保留第二套浏览 UI */
    if (seg[0] === "browse" || seg[0] === "featured") {
      state.routeParams.cat = EXPLORE_TYPES.indexOf(seg[1]) >= 0 ? seg[1] : "";
      state.routeParams.view = "recommended";
      state.routeParams.q = "";
      state.routeParams.legacy = exploreHash(state.routeParams);
      return "/explore";
    }
    if (seg[0] === "p" && seg[1]) { state.routeParams.id = seg[1]; return "/p"; }
    if (seg[0] === "tool" && seg[1]) { state.routeParams.toolId = seg[1]; return "/tool"; }
    if (seg[0] === "k" && seg[1]) {
      try { state.routeParams.id = decodeURIComponent(seg[1]); } catch (_) { state.routeParams.id = seg[1]; }
      return "/k";
    }
    if (seg[0] === "wiki") {
      var wsp = new URLSearchParams(qs);
      var wtabRaw = wsp.get("tab") || "all";
      var wtab = WIKI_TABS.map(function (t) { return t.key; }).indexOf(wtabRaw) < 0 ? "all" : wtabRaw;
      var wsrcRaw = wsp.get("src") || "";
      var wsrc = (wsrcRaw === "official" || wsrcRaw === "member") ? wsrcRaw : "";
      if ((wsp.has("tab") && wtabRaw !== wtab) || (wsp.has("src") && wsrcRaw !== wsrc)) {
        /* 非法 ?tab= / ?src= 值：纠正为规范深链（保留 q / 合法 src），不留下坏地址 */
        var wq = wsp.get("q") || "";
        var canon = "#/wiki" + (wtab !== "all" ? "?tab=" + wtab : "") + (wq ? (wtab !== "all" ? "&" : "?") + "q=" + encodeURIComponent(wq) : "");
        if (wsrc) canon += (canon.indexOf("?") >= 0 ? "&" : "?") + "src=" + wsrc;
        try { history.replaceState(null, "", canon); } catch (_) {}
      }
      state.routeParams.tab = wtab;
      state.routeParams.q = wsp.get("q") || "";
      state.routeParams.src = wsrc;
      return "/wiki";
    }
    if (seg[0] === "u" && seg[1]) {
      state.routeParams.id = seg[1];
      var uParams = new URLSearchParams(qs);
      state.routeParams.tab = uParams.get("tab") || "";
      state.routeParams.status = uParams.get("status") || "";
      /* ?public=1 是旧链接遗留参数，语义已废弃：保持旧链可达，但清掉以维持 hash 干净。 */
      if (uParams.has("public")) {
        uParams.delete("public");
        var uQs = uParams.toString();
        try { history.replaceState(null, "", "#/u/" + encodeURIComponent(seg[1]) + (uQs ? "?" + uQs : "")); } catch (_) {}
      }
      return "/u";
    }
    if (seg[0] === "me") {
      if (seg[1] === "new" && CONTENT_TYPES.indexOf(seg[2]) >= 0) { state.routeParams.type = seg[2]; return "/me/new"; }
      if (seg[1] === "edit" && seg[2]) { state.routeParams.id = seg[2]; return "/me/edit"; }
      if (seg[1] === "profile") return "/me/profile";
      return "/me";
    }
    if (seg[0] === "admin") {
      var aParams = new URLSearchParams(qs);
      var aTab = aParams.get("tab") || "";
      if (aTab !== "accounts" && aTab !== "content") {
        if (aTab) { try { history.replaceState(null, "", "#/admin"); } catch (_) { /* ignore */ } }
        state.routeParams.tab = "";
      } else {
        state.routeParams.tab = aTab;
      }
      return "/admin";
    }
    if (["/login", "/register", "/status", "/admin"].indexOf(base) >= 0) return base;
    return "/";
  }

  function navigate(route) {
    var h = "#" + route;
    if (location.hash === h) onRoute();
    else location.hash = h;
  }

  var ROUTE_TITLE = {
    "/": "电创导航 · 大学生电子创新协会", "/login": "电创导航 · 登录", "/register": "电创导航 · 注册并申请",
    "/status": "电创导航 · 账号与权限", "/admin": "电创导航 · 管理",
    "/explore": "电创导航 · 成员作品", "/wiki": "电创导航 · 资源库与成员主页", "/k": "电创导航 · 资料详情",
    "/p": "电创导航 · 内容详情", "/u": "电创导航 · 成员主页", "/tool": "电创导航 · 工具运行",
    "/me": "电创导航 · 我的主页", "/me/new": "电创导航 · 新建内容", "/me/edit": "电创导航 · 编辑内容", "/me/profile": "电创导航 · 我的资料"
  };

  function onRoute() {
    /* 离开当前页时中止在途上传（XHR abort）；服务端 reservation 由清理任务收敛。 */
    abortActiveUploads();
    /* 离开探索页前记录滚动位置，返回时还原（只存内存） */
    if (explorePrevHash.indexOf("#/explore") === 0 && location.hash !== explorePrevHash) {
      exploreScroll = { hash: explorePrevHash, y: window.scrollY };
    }
    explorePrevHash = location.hash;
    var prevRoute = state.route;
    state.route = parseRoute();
    if (state.routeParams.redirect) {
      history.replaceState(null, "", state.routeParams.redirect);
      state.routeParams.redirect = "";
    }
    /* 从其他页面进入探索页时强制刷新公开列表：避免发布后返回探索仍看到旧缓存。
     * 探索页内部的分类/搜索/视图切换仍复用缓存。 */
    if (state.route === "/explore" && prevRoute !== "/explore") invalidateExplore();
    if (state.routeParams.legacy) {
      history.replaceState(null, "", state.routeParams.legacy);
      explorePrevHash = location.hash;
      state.routeParams.legacy = "";
    }
    if (state.route !== "/admin") clearAdminDetailCache();
    renderNav();
    document.title = ROUTE_TITLE[state.route] || "电创导航 · 成员社区";
    clear(viewEl);
    state.registerError = null;
    switch (state.route) {
      case "/login": renderLogin(); break;
      case "/register": renderRegister(); break;
      case "/status": renderStatus(); break;
      case "/admin": renderAdmin(); break;
      case "/explore": renderExplore(); break;
      case "/wiki": renderWiki(); break;
      case "/k": renderWikiDoc(); break;
      case "/p": renderPost(); break;
    case "/tool": redirectToToolRun(); break;
      case "/u": renderUser(); break;
      case "/me": renderMe(); break;
      case "/me/new": renderMeNew(); break;
      case "/me/edit": renderMeEdit(); break;
      case "/me/profile": renderProfileEdit(); break;
      default: renderHome(); break;
    }
  }

  /* ══════════ 视图：首页（06 产品式，真实数据） ══════════ */
  function setupReveal() {
    var els = Array.prototype.slice.call(viewEl.querySelectorAll("[data-reveal]"));
    if (!els.length) return;
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("IntersectionObserver" in window)) {
      els.forEach(function (e) { e.classList.add("is-revealed"); });
      return;
    }
    document.documentElement.classList.add("js");
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("is-revealed"); io.unobserve(en.target); }
      });
    }, { threshold: 0.18, rootMargin: "0px 0px -6% 0px" });
    els.forEach(function (e) { io.observe(e); });
  }

  function homeWorkCard(row) {
    var author = row.author || {};
    var nick = author.nickname || "成员";
    var initial = nick.trim().charAt(0).toUpperCase() || "·";
    var typeLabel = row.type === "board" ? "板子" : (row.type === "driver" ? "驱动" : (row.type === "tool" ? "工具" : (row.type === "other" ? "其他" : "作品")));
    var cardEl = el("a", {
      class: "work-card", href: "#/p/" + encodeURIComponent(row.id),
      "aria-label": row.title + "（成员分享），在社区查看"
    }, [
      el("span", { class: "work-top" }, [
        el("span", { class: "work-type" }, typeLabel),
        el("span", { class: "badge-member" }, "成员分享")
      ]),
      el("span", { class: "work-title" }, row.title)
    ]);
    if (row.summary) cardEl.appendChild(el("span", { class: "work-summary" }, row.summary));
    var go = el("span", { class: "work-go" }, "在社区查看");
    go.appendChild(svgIcon("arrow-right", 13));
    cardEl.appendChild(el("span", { class: "work-foot" }, [
      el("span", { class: "work-avatar", "aria-hidden": "true" }, initial),
      el("span", { class: "work-author" }, nick),
      commentCountChip(row),
      go
    ]));
    var wrap = el("div", { "data-reveal": "" }, cardEl);
    return wrap;
  }

  async function renderHome() {
    var hero = cloneTemplate("tpl-home-hero");
    var entries = cloneTemplate("tpl-home-entries");
    var grid = el("div", { class: "works-grid", id: "works-grid", "data-reveal-group": "" });
    var works = el("section", { class: "section", id: "works", "aria-labelledby": "works-title" }, [
      el("div", { class: "section-head", "data-reveal": "" }, [
        el("h2", { id: "works-title" }, "成员正在做什么")
      ]),
      grid
    ]);
    appendChildren(viewEl, [hero, entries, works]);
    setupReveal();

    var latest = await Api.listPublishedPage({ limit: 6, types: EXPLORE_TYPES });
    if (state.route !== "/") return;
    clear(grid);
    if (!latest.ok) {
      grid.appendChild(latest.error.code === "NOT_CONFIGURED"
        ? el("p", { class: "empty-block" }, "后端未配置，暂无法加载公开内容。")
        : errorBox(latest.error, function () { renderHome(); }));
      return;
    }
    var rows = (latest.ok && latest.data.rows ? latest.data.rows : [])
      .filter(function (row) { return EXPLORE_TYPES.indexOf(row.type) >= 0; })
      .slice(0, 3);
    if (!rows.length) {
      grid.appendChild(el("div", { class: "empty-block" }, [
        svgIcon("inbox", 30),
        el("h2", null, "还没有公开作品"),
        el("p", null, "社区里的板卡与驱动发布后会出现在这里。"),
        el("a", { class: "btn btn-ghost btn-sm", href: "#/explore" }, "去作品页")
      ]));
      return;
    }
    rows.forEach(function (row) { grid.appendChild(homeWorkCard(row)); });
    setupReveal();
  }

  /* ══════════ 视图：登录 ══════════ */
  function renderLogin() {
    if (state.session) { renderAlreadyLoggedIn(); return; }

    var email = makeField({ id: "login-email", label: "邮箱", type: "email", required: true, autocomplete: "username", placeholder: "you@example.com", value: state.loginEmail || "" });
    var pass = makeField({ id: "login-pass", label: "密码", type: "password", required: true, autocomplete: "current-password", placeholder: "输入密码" });
    var errSlot = el("div", null);
    var submit = el("button", { class: "btn btn-primary", type: "submit", disabled: !Api.configState.configured }, "登录");
    var form = el("form", { class: "form", novalidate: true }, [
      email.root, pass.root, errSlot,
      el("div", { class: "form-actions" }, submit),
      el("p", { class: "form-foot" }, "忘记密码？第一版不支持自助找回，请联系管理员人工重置。"),
      el("p", { class: "form-foot" }, ["还没有账号？", el("a", { href: "#/register" }, "注册并申请")])
    ]);
    form.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      clear(errSlot);
      var e = email.getValue().trim(), p = pass.getValue();
      var ok = true;
      email.setError(EMAIL_RE.test(e) ? "" : "请输入正确的邮箱。"); if (!EMAIL_RE.test(e)) ok = false;
      pass.setError(p ? "" : "请输入密码。"); if (!p) ok = false;
      if (!ok) { (EMAIL_RE.test(e) ? pass.input : email.input).focus(); return; }
      submit.disabled = true; submit.textContent = "登录中…";
      var r = await Api.signIn(e, p);
      submit.disabled = false; submit.textContent = "登录";
      if (!r.ok) { errSlot.appendChild(errorBox(r.error)); return; }
      setSession(r.data.session);
      state.profile = null;
      state.profileStatusHint = null;
      state.loginNotice = "";
      toast("欢迎回来");
      var dest = state.draftApply ? "/register" : (state.pendingRoute || "/status");
      state.pendingRoute = null;
      navigate(dest);
    });

    appendChildren(viewEl, [pageShell("COMMUNITY / 登录", "登录", null, [
      state.loginNotice ? el("div", { class: "banner banner-info" }, el("p", null, state.loginNotice)) : null,
      card(form)
    ])]);
    focusHeading();
  }

  function renderAlreadyLoggedIn() {
    appendChildren(viewEl, [pageShell("COMMUNITY / 登录", "你已登录", null, [
      card([
        el("p", { class: "lead" }, "当前已处于登录状态，无需重复登录。"),
        el("div", { class: "btn-row" }, [
          el("a", { class: "btn btn-primary", href: "#/status" }, "账号与权限"),
          el("button", { class: "btn btn-ghost", type: "button", onclick: doLogout }, "退出登录")
        ])
      ])
    ])]);
    focusHeading();
  }

  /* ══════════ 视图：注册并申请 ══════════ */
  function renderRegister() {
    if (state.session) { renderRegisterLoggedIn(); return; }
    renderRegisterAnonymous();
  }

  function renderRegisterAnonymous() {
    var disabled = !Api.configState.configured;
    var panelKids = [];
    if (disabled) panelKids.push(el("div", { class: "banner banner-warn" }, el("p", null, "后端未配置，暂不能提交。请管理员完成 community/config.js 配置后刷新。")));

    var email = makeField({ id: "reg-email", label: "邮箱", type: "email", required: true, autocomplete: "email", placeholder: "you@example.com", disabled: disabled });
    var pass = makeField({ id: "reg-pass", label: "密码", type: "password", required: true, minlength: 8, autocomplete: "new-password", placeholder: "至少 8 位", hint: "至少 8 位。第一版无邮件验证，请牢记密码。", disabled: disabled });
    var apply = buildApplyFields("reg", state.draftApply, disabled);
    var errSlot = el("div", null);
    var submit = el("button", { class: "btn btn-primary", type: "submit", disabled: disabled }, "注册并提交申请");

    var form = el("form", { class: "form", novalidate: true }, [
      email.root, pass.root,
      el("h2", null, "申请资料"),
      apply.nodes, errSlot,
      el("div", { class: "form-actions" }, submit),
      el("p", { class: "form-foot" }, ["已有账号？", el("a", { href: "#/login" }, "直接登录")])
    ]);

    form.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      clear(errSlot);
      if (disabled) return;
      var e = email.getValue().trim(), p = pass.getValue();
      var ok = true;
      email.setError(EMAIL_RE.test(e) ? "" : "请输入正确的邮箱。"); if (!EMAIL_RE.test(e)) ok = false;
      pass.setError(p.length >= 8 ? "" : "密码至少 8 位。"); if (p.length < 8) ok = false;
      var av = apply.validate();
      if (!ok) { (EMAIL_RE.test(e) ? pass.input : email.input).focus(); return; }
      if (!av.ok) return;

      submit.disabled = true; submit.textContent = "注册中…";
      var su = await Api.signUp(e, p);
      if (!su.ok) {
        submit.disabled = false; submit.textContent = "注册并提交申请";
        errSlot.appendChild(errorBox(su.error));
        return;
      }
      if (su.data.session) {
        setSession(su.data.session);
        submit.textContent = "提交申请中…";
        var ap = await Api.apply(av.values);
        if (ap.ok) {
          state.draftApply = null;
          state.profileStatusHint = ap.data && ap.data.status ? ap.data.status : "pending";
          toast("申请已提交，等待管理员审批");
          navigate("/status");
        } else {
          // 账号已创建且有会话，但申请失败：保留资料，转为登录态申请重试
          state.draftApply = av.values;
          state.registerError = ap.error;
          submit.disabled = false; submit.textContent = "注册并提交申请";
          if (!maybeHandleAuthError(ap.error)) navigate("/register");
        }
      } else {
        // 需要登录后才能提交申请（如项目仍开启邮件确认）：不伪造成功
        state.draftApply = Object.assign({ email: e }, av.values);
        state.loginEmail = e;
        state.loginNotice = "账号已创建，但需要登录后才能提交申请。请先登录，登录后将继续提交你的申请。";
        toast("账号已创建，请先登录");
        navigate("/login");
      }
    });

    panelKids.push(card(form));
    appendChildren(viewEl, [pageShell("COMMUNITY / 注册", "注册并申请", "先用邮箱与密码注册账号，再提交申请。真实姓名、学号必填，仅管理员可见。", panelKids)]);
    focusHeading();
  }

  async function renderRegisterLoggedIn() {
    var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在读取你的申请状态…"]);
    appendChildren(viewEl, [pageShell("COMMUNITY / 申请", "提交申请", null, loadSlot)]);
    focusHeading();

    var pr = await Api.getMyProfile();
    if (!pr.ok) {
      clear(loadSlot);
      if (maybeHandleAuthError(pr.error)) return;
      loadSlot.appendChild(errorBox(pr.error, function () { onRoute(); }));
      return;
    }
    var profile = pr.data;
    if (profile && profile.status === "approved") { navigate("/status"); return; }
    if (profile && (profile.status === "disabled" || profile.status === "deleting")) {
      clear(loadSlot);
      loadSlot.appendChild(card([
        el("div", { class: "status-head" }, [badge(profile.status)]),
        el("p", { class: "lead" }, profile.status === "disabled" ? "账号已停用，无法提交申请。请联系管理员。" : "账号正在删除，无法提交申请。"),
        el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost", href: "#/status" }, "查看我的状态"))
      ]));
      return;
    }

    var prefill = state.draftApply || {};
    var pv = await Api.getMyPrivate();
    if (pv.ok && pv.data) {
      prefill = {
        nickname: (profile && profile.nickname) || prefill.nickname || "",
        real_name: pv.data.real_name || prefill.real_name || "",
        student_id: pv.data.student_id || prefill.student_id || "",
        apply_note: pv.data.apply_note || prefill.apply_note || "",
        contact: pv.data.contact || prefill.contact || ""
      };
      if (profile && profile.nickname) prefill.nickname = profile.nickname;
    } else if (profile && profile.nickname) {
      prefill.nickname = profile.nickname;
    }

    var title = !profile ? "提交申请" : (profile.status === "rejected" ? "重新提交申请" : "更新申请");
    clear(viewEl);
    var panelKids = [];
    if (state.registerError) panelKids.push(errorBox(state.registerError));
    if (!Api.configState.configured) panelKids.push(el("div", { class: "banner banner-warn" }, el("p", null, "后端未配置，暂不能提交。")));
    var form = buildApplyForm({
      prefix: "regli", prefill: prefill, disabled: !Api.configState.configured,
      submitLabel: "提交申请",
      onSuccess: function () { state.draftApply = null; toast("申请已提交，等待管理员审批"); navigate("/status"); }
    });
    panelKids.push(card(form));
    appendChildren(viewEl, [pageShell("COMMUNITY / 申请", title, null, panelKids)]);
    focusHeading();
  }

  // 共享：登录态申请表单（仅 account-apply）
  function buildApplyForm(o) {
    var apply = buildApplyFields(o.prefix, o.prefill, o.disabled);
    var errSlot = el("div", null);
    var submit = el("button", { class: "btn btn-primary", type: "submit", disabled: o.disabled }, o.submitLabel || "提交申请");
    var form = el("form", { class: "form", novalidate: true }, [
      apply.nodes, errSlot,
      el("div", { class: "form-actions" }, submit)
    ]);
    form.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      clear(errSlot);
      if (o.disabled) return;
      var v = apply.validate();
      if (!v.ok) return;
      submit.disabled = true; var old = submit.textContent; submit.textContent = "提交中…";
      var r = await Api.apply(v.values);
      submit.disabled = false; submit.textContent = old;
      if (r.ok) { if (o.onSuccess) o.onSuccess(r.data); }
      else {
        if (maybeHandleAuthError(r.error)) return;
        errSlot.appendChild(errorBox(r.error));
      }
    });
    return form;
  }

  /* ══════════ 视图：本人状态 ══════════ */
  async function renderStatus() {
    var container = el("div", { class: "container" });
    var h1 = heading("h1", "入社申请");
    h1.id = "status-title";
    container.appendChild(el("header", { class: "me-head" }, [
      h1,
      el("p", { class: "me-sub", id: "status-sub" }, "提交入社申请，等待管理员审批。")
    ]));
    var body = el("div", { class: "status-body", id: "status-body" });
    container.appendChild(body);
    viewEl.appendChild(container);
    focusHeading();

    if (!state.session) {
      body.appendChild(el("div", { class: "me-gate page-card" }, [
        svgIcon("lock", 30),
        el("h2", null, "登录后查看入社申请"),
        el("p", { class: "lead" }, "登录后可提交或更新入社申请。"),
        el("div", { class: "btn-row" }, el("button", {
          class: "btn btn-primary btn-sm", type: "button",
          onclick: function () { state.pendingRoute = "/status"; navigate("/login"); }
        }, "去登录"))
      ]));
      return;
    }

    /* 两卡直接进 grid 容器（不挂 .loading flex，避免窄宽收缩） */
    var layout = el("div", { class: "status-layout", id: "status-layout" });
    var side = el("aside", { class: "status-side page-card", id: "status-side" });
    var main = el("section", { class: "status-main page-card", id: "status-main" });
    layout.appendChild(side);
    body.appendChild(layout);

    var pendingNote = el("p", { class: "status-loading", id: "status-loading" });
    pendingNote.appendChild(el("span", { class: "spinner", "aria-hidden": "true" }));
    pendingNote.appendChild(document.createTextNode(" 正在读取状态…"));
    side.appendChild(pendingNote);

    var profilePromise = Api.getMyProfile();
    var privatePromise = Api.getMyPrivate();
    var pr = await profilePromise;
    if (state.route !== "/status") return;
    clear(side);
    if (!pr.ok) {
      if (maybeHandleAuthError(pr.error)) return;
      side.appendChild(errorBox(pr.error, function () { onRoute(); }));
      return;
    }
    var profile = pr.data;
    state.profile = profile;
    state.profileStatusHint = profile ? profile.status : null;

    if (!profile) {
      layout.classList.add("is-single");
      side.appendChild(el("p", { class: "badge badge-unknown" }, "未提交"));
      side.appendChild(el("p", { class: "status-nick" }, "还没有提交入社申请。"));
      main.className = "status-main page-card";
      main.appendChild(el("p", { class: "lead" }, "注册账号后提交入社申请，等待管理员审批。"));
      main.appendChild(el("div", { class: "btn-row" }, el("a", { class: "btn btn-primary", href: "#/register" }, "去提交申请")));
      layout.appendChild(main);
      renderNav();
      return;
    }

    var status = profile.status;
    if (status === "approved") {
      /* 已获批：入社申请页没有独立内容，统一回本人主页（不留历史项） */
      try { history.replaceState(null, "", "#/u/" + encodeURIComponent(state.user.id)); } catch (_) { /* ignore */ }
      onRoute();
      return;
    }

    /* 左：状态栏卡 */
    side.appendChild(el("div", { class: "status-badge-row" }, [badge(status)]));
    side.appendChild(el("p", { class: "status-nick", id: "status-nick" }, profile.nickname || "（未填写昵称）"));
    var kv = el("dl", { class: "kv", id: "status-meta" });
    kv.appendChild(el("dt", null, "申请时间"));
    kv.appendChild(el("dd", null, fmtDate(profile.created_at)));
    side.appendChild(kv);
    var leadText = "";
    if (status === "pending") leadText = "申请已提交，等待管理员审批。审批期间不会开放创作功能，也不承诺时长。";
    else if (status === "rejected") leadText = "申请未通过。你可以修改资料后重新提交，或联系管理员了解原因。";
    else if (status === "disabled") leadText = "账号已停用，请联系管理员。停用期间无法读写社区内容。";
    else if (status === "deleting") leadText = "账号正在删除，不可恢复。删除完成前无法使用社区功能。";
    else leadText = "当前账号状态：" + status + "。";
    side.appendChild(el("p", { class: "lead", id: "status-lead" }, leadText));

    var canApply = status === "pending" || status === "rejected";
    if (!canApply) {
      layout.classList.add("is-single");
      main.remove();
      renderNav();
      return;
    }

    layout.appendChild(main);
    main.appendChild(el("h2", { id: "status-form-title" }, status === "pending" ? "更新申请" : "重新提交申请"));

    var pv = privatePromise ? await privatePromise : await Api.getMyPrivate();
    if (state.route !== "/status") return;
    if (!pv.ok) {
      if (maybeHandleAuthError(pv.error)) return;
      appendPrivateLoadFailure(pv.error || Api.makeError("UPSTREAM_ERROR", ""));
      renderNav();
      return;
    }
    if (!pv.data || !pv.data.real_name || !pv.data.student_id) {
      appendPrivateLoadFailure(Api.makeError("UPSTREAM_ERROR", ""));
      renderNav();
      return;
    }
    var prefill = {
      nickname: profile.nickname || "",
      real_name: pv.data.real_name || "",
      student_id: pv.data.student_id || "",
      apply_note: pv.data.apply_note || "",
      contact: pv.data.contact || ""
    };
    main.appendChild(buildApplyForm({
      prefix: "status", prefill: prefill, disabled: !Api.configState.configured,
      submitLabel: status === "pending" ? "更新申请" : "重新提交",
      onSuccess: function () { state.profileStatusHint = "pending"; toast("已提交，等待管理员审批"); onRoute(); }
    }));
    renderNav();

    function appendPrivateLoadFailure(err) {
      clear(main);
      main.appendChild(el("p", { class: "lead" }, "无法读取已保存的申请资料。为避免用空白覆盖旧备注/联系方式，本次不能提交。"));
      var retry = el("button", {
        class: "btn btn-ghost", type: "button",
        onclick: function () { onRoute(); }
      }, "重试读取");
      main.appendChild(el("div", { class: "btn-row" }, retry));
      main.appendChild(errorBox(err));
      try { retry.focus(); } catch (_) { /* ignore */ }
    }
  }

/* ══════════ 视图：管理台（S83 重构） ══════════ */
  var ADMIN_PAGE_SIZE = 20;
  var ADMIN_ACCOUNT_STATUS = [
    { value: "pending", label: "待审批" },
    { value: "approved", label: "已批准" },
    { value: "rejected", label: "已拒绝" }
  ];
  var ADMIN_CONTENT_STATUS = [
    { value: "all", label: "全部" },
    { value: "published", label: "公开" },
    { value: "hidden", label: "已隐藏" },
    { value: "featured", label: "精选" }
  ];
  var ADMIN_CONTENT_TYPE = [
    { value: "", label: "全部类型" },
    { value: "board", label: "板卡" },
    { value: "driver", label: "驱动" },
    { value: "model", label: "模型" },
    { value: "tool", label: "工具" },
    { value: "other", label: "其他" },
    { value: "route", label: "学习路线" },
    { value: "site", label: "网站" }
  ];
  var ADMIN_SORT = [
    { value: "updated_desc", label: "最近更新" },
    { value: "updated_asc", label: "最早更新" }
  ];
  var ADMIN_TYPE_LABEL = {
    board: "板卡", driver: "驱动", model: "模型", tool: "工具",
    other: "其他", route: "学习路线", site: "网站"
  };

  var adminDetailCache = new Map(), adminDetailInflight = new Map();
  var adminStatsEl = null, adminTabBarEl = null, adminBodyEl = null;
  var adminAccountListEl = null, adminAccountBatchEl = null, adminAccountPagerEl = null;
  var adminContentListEl = null, adminContentBatchEl = null, adminContentPagerEl = null;
  var adminAccountSeq = 0, adminContentSeq = 0;

  function clearAdminDetailCache() {
    adminDetailCache.clear();
    adminDetailInflight.clear();
  }

  function resetAdminState() {
    clearAdminDetailCache();
    state.adminCounts = null;
    state.adminAccounts = { q: "", status: "pending", page: 0, rows: [], hasMore: false, selected: {} };
    state.adminContent = { q: "", type: "", status: "all", sort: "updated_desc", page: 0, rows: [], hasMore: false, selected: {} };
  }

  function adminDebounce(fn, ms) {
    var timer = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  function adminCountText(value) {
    return (typeof value === "number" && isFinite(value) && value >= 0)
      ? String(Math.floor(value))
      : "—";
  }

  function adminSvg(pathD, size) {
    var s = size || 12;
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", String(s));
    svg.setAttribute("height", String(s));
    svg.setAttribute("viewBox", "0 0 12 12");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.5");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    var path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", pathD);
    svg.appendChild(path);
    return svg;
  }

  /* 管理台自定义下拉：触发按钮 + listbox 菜单；隐藏 input 保留原 id/value，
     让既有 change 监听与测试 setVal 继续可用。 */
  function adminSelect(id, options, value, label) {
    var wrapper = el("div", { class: "admin-dd" });
    var trigger = el("button", {
      class: "admin-dd-trigger", type: "button", role: "combobox",
      id: id + "-trigger", "aria-haspopup": "listbox", "aria-expanded": "false",
      "aria-controls": id + "-list", "aria-label": label
    });
    var valueEl = el("span", { class: "admin-dd-value" });
    trigger.appendChild(valueEl);
    var chevron = adminSvg("M2.5 4.5 6 8l3.5-3.5", 12);
    chevron.setAttribute("class", "admin-dd-chevron");
    trigger.appendChild(chevron);
    var input = el("input", { type: "hidden", id: id, value: value });
    var list = el("ul", {
      class: "admin-dd-menu", id: id + "-list", role: "listbox",
      "aria-label": label, hidden: true
    });
    var items = [];
    var open = false;
    var activeIndex = 0;

    function labelOf(v) {
      for (var i = 0; i < options.length; i++) {
        if (options[i].value === v) return options[i].label;
      }
      return options.length ? options[0].label : "";
    }

    function setValue(v, fire) {
      wrapper.value = v;
      input.value = v;
      valueEl.textContent = labelOf(v);
      for (var i = 0; i < items.length; i++) {
        var on = items[i].getAttribute("data-value") === v;
        items[i].setAttribute("aria-selected", on ? "true" : "false");
        items[i].classList.toggle("is-selected", on);
      }
      if (fire) wrapper.dispatchEvent(new Event("change", { bubbles: true }));
    }

    function setActive(index) {
      if (!items.length) return;
      activeIndex = (index + items.length) % items.length;
      for (var i = 0; i < items.length; i++) {
        items[i].classList.toggle("is-active", i === activeIndex);
      }
      trigger.setAttribute("aria-activedescendant", items[activeIndex].id);
      try { items[activeIndex].scrollIntoView({ block: "nearest" }); } catch (_) { /* ignore */ }
    }

    function positionMenu() {
      list.style.left = "0";
      list.style.right = "auto";
      var r = list.getBoundingClientRect();
      if (r.right > window.innerWidth - 16) {
        list.style.left = "auto";
        list.style.right = "0";
      }
    }

    function onDocClick(ev) {
      if (!document.body.contains(wrapper)) { closeMenu(false); return; }
      if (wrapper.contains(ev.target)) return;
      closeMenu(false);
    }

    function onDocKey(ev) {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      closeMenu(true);
    }

    function openMenu() {
      if (open) return;
      open = true;
      wrapper.classList.add("is-open");
      list.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
      var start = 0;
      for (var i = 0; i < items.length; i++) {
        if (items[i].getAttribute("data-value") === wrapper.value) start = i;
      }
      setActive(start);
      positionMenu();
      document.addEventListener("click", onDocClick, true);
      document.addEventListener("keydown", onDocKey, true);
    }

    function closeMenu(returnFocus) {
      if (!open) return;
      open = false;
      wrapper.classList.remove("is-open");
      list.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      trigger.removeAttribute("aria-activedescendant");
      document.removeEventListener("click", onDocClick, true);
      document.removeEventListener("keydown", onDocKey, true);
      if (returnFocus && document.body.contains(trigger)) {
        try { trigger.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
      }
    }

    options.forEach(function (opt, index) {
      var li = el("li", {
        class: "admin-dd-option", role: "option", id: id + "-opt-" + index,
        "data-value": opt.value, "aria-selected": opt.value === value ? "true" : "false"
      }, [
        el("span", { class: "admin-dd-check", "aria-hidden": "true" }, adminSvg("M2 6.5 5 9.5 10 3.5", 12)),
        el("span", { class: "admin-dd-option-label" }, opt.label)
      ]);
      li.addEventListener("click", function () { setValue(opt.value, true); closeMenu(true); });
      li.addEventListener("mousemove", function () { setActive(index); });
      list.appendChild(li);
      items.push(li);
    });

    appendChildren(wrapper, [trigger, input, list]);
    wrapper.value = value;
    setValue(value, false);

    trigger.addEventListener("click", function () {
      try { trigger.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
      if (open) closeMenu(true); else openMenu();
    });
    trigger.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        if (open) { ev.preventDefault(); closeMenu(true); }
        return;
      }
      if (ev.key === "Tab") {
        if (open) closeMenu(false);
        return;
      }
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp" || ev.key === "Home" || ev.key === "End") {
        ev.preventDefault();
        if (!open) openMenu();
        if (ev.key === "Home") setActive(0);
        else if (ev.key === "End") setActive(items.length - 1);
        else setActive(activeIndex + (ev.key === "ArrowDown" ? 1 : -1));
        return;
      }
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        if (open) {
          var item = items[activeIndex];
          setValue(item.getAttribute("data-value"), true);
          closeMenu(true);
        } else {
          openMenu();
        }
      }
    });
    input.addEventListener("change", function () { setValue(input.value, false); });

    return wrapper;
  }

  function adminEmpty(text, iconName) {
    var box = el("div", { class: "p-empty is-centered admin-empty" });
    box.appendChild(el("span", { class: "p-empty-glyph" }, svgIcon(iconName || "inbox", 44)));
    box.appendChild(el("p", { class: "p-empty-text" }, text));
    return box;
  }

  function adminSkeleton(rows, withCover) {
    var isContent = withCover !== false;
    var box = el("div", {
      class: "admin-skeleton", role: "status", "aria-busy": "true", "aria-live": "polite"
    });
    box.appendChild(el("span", { class: "visually-hidden" }, "正在加载管理列表…"));
    var list = el("div", { class: "admin-sk-rows" + (isContent ? "" : " is-accounts"), "aria-hidden": "true" });
    for (var i = 0; i < (rows || 5); i++) {
      list.appendChild(el("div", { class: "admin-sk-row" + (isContent ? "" : " is-accounts") }, [
        el("span", { class: "sk-bar admin-sk-check" }),
        isContent ? el("span", { class: "sk-bar admin-sk-cover" }) : null,
        el("span", { class: "sk-bar admin-sk-main" }),
        el("span", { class: "sk-bar admin-sk-side" })
      ]));
    }
    box.appendChild(list);
    return box;
  }

  function adminRefreshBtn(onClick) {
    var btn = el("button", {
      class: "icon-btn admin-refresh", type: "button",
      "aria-label": "刷新", title: "刷新"
    }, svgIcon("undo", 18));
    btn.addEventListener("click", async function () {
      if (btn.disabled) return;
      btn.disabled = true;
      btn.classList.add("is-busy");
      try {
        await onClick();
      } catch (_) { /* ignore */ }
      btn.disabled = false;
      btn.classList.remove("is-busy");
    });
    return btn;
  }

  function adminTypeGlyph(type, size) {
    var node;
    if (type === "model") {
      node = modelGlyphNode();
      node.setAttribute("width", String(size));
      node.setAttribute("height", String(size));
    } else if (type === "tool") {
      node = toolGlyphNode(size);
    } else if (type === "other") {
      node = otherGlyphNode(size, 1.6);
    } else {
      node = svgIcon(type === "board" ? "chip" : type === "driver" ? "code" : "star", size);
    }
    return node;
  }

  function renderAdminStats() {
    if (!adminStatsEl) return;
    clear(adminStatsEl);
    var counts = state.adminCounts || {};
    var items = [
      { key: "pending", label: "待审批" },
      { key: "hidden", label: "已隐藏" },
      { key: "featured", label: "精选" },
      { key: "total", label: "内容总数" }
    ];
    items.forEach(function (item) {
      adminStatsEl.appendChild(el("div", { class: "admin-stat", "data-key": item.key }, [
        el("span", { class: "admin-stat-n" }, adminCountText(counts[item.key])),
        el("span", { class: "admin-stat-l" }, item.label)
      ]));
    });
  }

  function adminTabBtn(tab, label) {
    var btn = el("button", {
      class: "profile-tab", type: "button", role: "tab",
      id: "admin-tab-" + tab,
      "aria-selected": state.adminTab === tab ? "true" : "false",
      "aria-controls": "admin-body",
      dataset: { tab: tab }
    }, [el("span", null, label), el("span", { class: "tab-n", "aria-hidden": "true" })]);
    btn.addEventListener("click", function () { setAdminTab(tab, false); });
    return btn;
  }

  function updateAdminTabs() {
    if (!adminTabBarEl) return;
    var counts = state.adminCounts || null;
    var tabs = adminTabBarEl.querySelectorAll(".profile-tab");
    for (var i = 0; i < tabs.length; i++) {
      var tab = tabs[i].dataset.tab;
      tabs[i].setAttribute("aria-selected", tab === state.adminTab ? "true" : "false");
      var n = tab === "accounts"
        ? (counts ? counts.pending : null)
        : (counts ? counts.total : null);
      var nEl = tabs[i].querySelector(".tab-n");
      if (nEl) nEl.textContent = (typeof n === "number" && isFinite(n)) ? String(n) : "";
    }
  }

  function setAdminTab(tab, focusTab) {
    if (tab !== "accounts" && tab !== "content") return;
    if (state.adminTab === tab && adminBodyEl && adminBodyEl.childNodes.length) return;
    state.adminTab = tab;
    try { history.replaceState(null, "", "#/admin?tab=" + tab); } catch (_) { /* ignore */ }
    updateAdminTabs();
    renderAdminBody();
    if (focusTab) {
      var btn = adminTabBarEl && adminTabBarEl.querySelector('[data-tab="' + tab + '"]');
      if (btn) { try { btn.focus({ preventScroll: true }); } catch (_) { btn.focus(); } }
    }
  }

  function adminGuard(title, sub, action) {
    var box = el("div", { class: "admin-gate" });
    box.appendChild(el("p", { class: "admin-gate-title" }, title));
    if (sub) box.appendChild(el("p", { class: "admin-gate-sub" }, sub));
    if (action) box.appendChild(el("div", { class: "btn-row" }, action));
    return box;
  }

  async function renderAdmin() {
    var container = el("div", { class: "container" });
    var page = el("div", { class: "admin-page" });
    var card = el("div", { class: "page-card admin-card", id: "admin-page-card" });
    var h1 = heading("h1", "管理台");
    h1.id = "admin-title";
    adminStatsEl = el("div", { class: "admin-stats", "aria-label": "管理看板" });
    var head = el("header", { class: "admin-head" }, [h1, adminStatsEl]);
    var note = el("p", { class: "admin-note" }, "后端实时校验管理员身份；私密资料仅用于审批。");
    appendChildren(card, [head, note]);
    page.appendChild(card);
    container.appendChild(page);
    viewEl.appendChild(container);
    focusHeading();

    if (!state.session) {
      adminStatsEl.hidden = true;
      card.appendChild(adminGuard("请先使用管理员账号登录。", null, el("button", {
        class: "btn btn-primary", type: "button",
        onclick: function () { state.pendingRoute = "/admin"; navigate("/login"); }
      }, "去登录")));
      return;
    }
    if (!isAdminHint()) {
      adminStatsEl.hidden = true;
      card.appendChild(adminGuard("该页面仅管理员可用。", "当前账号不是管理员。", el("a", {
        class: "btn btn-ghost", href: "#/me"
      }, "返回我的主页")));
      return;
    }

    adminTabBarEl = el("div", {
      class: "profile-tabs admin-tabs", role: "tablist", "aria-label": "管理视图"
    }, [adminTabBtn("accounts", "账号审批"), adminTabBtn("content", "内容管理")]);
    card.appendChild(adminTabBarEl);
    adminBodyEl = el("div", { class: "admin-body", id: "admin-body", role: "tabpanel" });
    card.appendChild(adminBodyEl);
    state.adminTab = state.routeParams.tab === "content" ? "content" : "accounts";
    updateAdminTabs();
    renderAdminStats();
    adminBodyEl.appendChild(adminSkeleton(6, state.adminTab === "content"));

    var pr = await Api.getMyProfile();
    if (state.route !== "/admin") return;
    if (!pr.ok) {
      if (maybeHandleAuthError(pr.error)) return;
      clear(adminBodyEl);
      adminBodyEl.appendChild(errorBox(pr.error, function () { onRoute(); }));
      return;
    }
    if (!pr.data || pr.data.status !== "approved") {
      clear(adminBodyEl);
      var st = pr.data ? pr.data.status : "无资料";
      adminBodyEl.appendChild(adminGuard(
        "管理员账号需处于「已获批」状态。",
        "当前状态：" + (STATUS_LABEL[st] || st) + "。",
        el("a", { class: "btn btn-ghost", href: "#/status" }, "查看账号状态")
      ));
      return;
    }
    state.profile = pr.data;
    loadAdminCounts();
    renderAdminBody();
  }

  function renderAdminBody() {
    if (!adminBodyEl) return;
    clear(adminBodyEl);
    if (state.adminTab === "content") renderAdminContentPanel();
    else renderAdminAccountsPanel();
  }

  function loadAdminCounts() {
    return Api.adminDashboardCounts().then(function (r) {
      if (state.route !== "/admin") return;
      if (r.ok && r.data) {
        state.adminCounts = {
          pending: Number(r.data.pending) || 0,
          hidden: Number(r.data.hidden) || 0,
          featured: Number(r.data.featured) || 0,
          total: Number(r.data.total) || 0
        };
      }
      renderAdminStats();
      updateAdminTabs();
    }, function () { /* ignore */ });
  }

  /* ── 账号审批 ── */
  function renderAdminAccountsPanel() {
    var st = state.adminAccounts;
    var search = el("input", {
      type: "search", id: "admin-account-search", autocomplete: "off",
      placeholder: "搜索昵称 / 姓名 / 学号", "aria-label": "搜索账号",
      value: st.q
    });
    var searchBox = el("div", { class: "search-box admin-search" }, [
      el("span", { class: "search-ic" }, svgIcon("search", 16)), search
    ]);
    var statusSel = adminSelect("admin-account-status", ADMIN_ACCOUNT_STATUS, st.status, "账号状态");
    var refreshBtn = adminRefreshBtn(function () {
      return Promise.all([loadAdminAccounts(), loadAdminCounts()]);
    });
    var toolbar = el("div", { class: "admin-toolbar" }, [searchBox, statusSel, refreshBtn]);
    adminAccountBatchEl = el("div", { class: "admin-batch", hidden: true });
    adminAccountListEl = el("div", { class: "admin-list" });
    adminAccountPagerEl = el("div", { class: "admin-pager" });
    appendChildren(adminBodyEl, [toolbar, adminAccountBatchEl, adminAccountListEl, adminAccountPagerEl]);

    search.addEventListener("input", adminDebounce(function () {
      st.q = search.value.trim();
      st.page = 0;
      st.selected = {};
      loadAdminAccounts();
    }, 300));
    statusSel.addEventListener("change", function () {
      st.status = statusSel.value;
      st.page = 0;
      st.selected = {};
      loadAdminAccounts();
    });
    loadAdminAccounts();
  }

  function loadAdminAccounts(silent) {
    var st = state.adminAccounts;
    if (!adminAccountListEl) return;
    var seq = ++adminAccountSeq;
    if (!silent) {
      clear(adminAccountListEl);
      adminAccountListEl.appendChild(adminSkeleton(5, false));
      clear(adminAccountPagerEl);
    }
    return Api.adminRead("account_history", {
      status: st.status, q: st.q, limit: ADMIN_PAGE_SIZE, offset: st.page * ADMIN_PAGE_SIZE
    }).then(function (r) {
      if (seq !== adminAccountSeq || state.route !== "/admin" || state.adminTab !== "accounts") return;
      if (!r.ok) {
        if (maybeHandleAuthError(r.error)) return;
        clear(adminAccountListEl);
        adminAccountListEl.appendChild(errorBox(r.error, function () { loadAdminAccounts(); }));
        return;
      }
      var data = r.data || {};
      st.rows = Array.isArray(data.rows) ? data.rows : [];
      st.hasMore = !!data.has_more;
      if (!st.rows.length && st.page > 0) { st.page -= 1; return loadAdminAccounts(); }
      renderAdminAccountRows();
      renderAdminAccountPager();
      updateAdminBatch("accounts");
    });
  }

  function renderAdminAccountRows() {
    var st = state.adminAccounts;
    clear(adminAccountListEl);
    if (!st.rows.length) {
      var text = st.q ? "没有匹配的申请"
        : (st.status === "pending" ? "当前没有待审批的申请"
          : (st.status === "approved" ? "还没有已批准的账号" : "还没有已拒绝的账号"));
      adminAccountListEl.appendChild(adminEmpty(text, "inbox"));
      return;
    }
    var list = el("ul", { class: "admin-rows" });
    st.rows.forEach(function (row) { list.appendChild(adminAccountRow(row)); });
    adminAccountListEl.appendChild(list);
  }

  function adminAccountRow(row) {
    var st = state.adminAccounts;
    var id = row.user_id;
    var li = el("li", {
      class: "admin-row admin-account-row", "data-user-id": id,
      "data-status": row.status || ""
    });
    var selectable = st.status === "pending" && row.status === "pending";
    if (selectable) {
      var cb = el("input", {
        type: "checkbox", class: "admin-check",
        "aria-label": "选择 " + (row.nickname || "该申请"),
        checked: st.selected[id] ? "checked" : null
      });
      cb.addEventListener("change", function () {
        if (cb.checked) st.selected[id] = true; else delete st.selected[id];
        li.classList.toggle("is-selected", !!st.selected[id]);
        updateAdminBatch("accounts");
      });
      li.appendChild(el("label", { class: "admin-check-hit" }, [cb]));
    } else {
      li.appendChild(el("span", { class: "admin-check-spacer", "aria-hidden": "true" }));
    }

    var main = el("div", { class: "admin-row-main" });
    main.appendChild(el("div", { class: "admin-row-head" }, [
      el("span", { class: "admin-row-title" }, row.nickname || "（未填写昵称）")
    ]));
    main.appendChild(el("div", { class: "admin-row-meta" }, [
      el("span", { class: "admin-date-prefix" }, "申请 "),
      el("span", { class: "admin-date" }, fmtDate(row.created_at))
    ]));
    var note = String(row.apply_note || "").trim();
    if (note) main.appendChild(el("p", { class: "admin-row-note", title: note }, note));
    li.appendChild(main);

    var statusBadge = badge(row.status);
    statusBadge.classList.add("admin-account-badge");
    li.appendChild(statusBadge);

    var viewBtn = el("button", { class: "btn btn-ghost btn-sm admin-view-btn", type: "button" }, "查看");
    viewBtn.addEventListener("click", function () { openAdminAccountDetail(row, viewBtn); });
    li.appendChild(viewBtn);
    return li;
  }

  function renderAdminAccountPager() {
    renderAdminPager(adminAccountPagerEl, state.adminAccounts, loadAdminAccounts);
  }

  function openAdminAccountDetail(row, trigger) {
    var foot = el("div", { class: "btn-row" });
    foot.appendChild(el("button", {
      class: "btn btn-ghost", type: "button",
      onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
    }, "关闭"));
    var errSlot = el("div", null);
    var slot = el("div", { class: "admin-detail" });
    slot.appendChild(el("div", { class: "loading" }, [
      el("span", { class: "spinner", "aria-hidden": "true" }), "正在读取申请详情…"
    ]));
    adminDialog("申请详情", [slot, errSlot], foot, trigger);

    function paint(d) {
      clear(slot);
      slot.appendChild(adminDetailFields(d));
      if (d.status !== "pending") return;
      var rejectBtn = el("button", { class: "btn btn-danger", type: "button" }, "拒绝");
      var approveBtn = el("button", { class: "btn btn-approve", type: "button" }, "批准");
      rejectBtn.addEventListener("click", function () {
        openAdminRejectDialog(d, trigger);
      });
      approveBtn.addEventListener("click", function () {
        approveAdminAccount(d, approveBtn, errSlot);
      });
      foot.appendChild(rejectBtn);
      foot.appendChild(approveBtn);
    }

    var cached = adminDetailCache.get(row.user_id);
    if (cached) { paint(cached); return; }
    var req = adminDetailInflight.get(row.user_id);
    if (!req) {
      req = Api.adminRead("application_detail", { targetUserId: row.user_id }).then(function (r) {
        if (r.ok) adminDetailCache.set(row.user_id, r.data);
        return r;
      }).finally(function () {
        if (adminDetailInflight.get(row.user_id) === req) adminDetailInflight.delete(row.user_id);
      });
      adminDetailInflight.set(row.user_id, req);
    }
    req.then(function (r) {
      if (state.route !== "/admin") return;
      if (!r.ok) {
        if (maybeHandleAuthError(r.error)) return;
        clear(slot);
        slot.appendChild(errorBox(r.error, function () { openAdminAccountDetail(row, trigger); }));
        return;
      }
      paint(r.data);
    });
  }

  function adminDetailFields(d) {
    var wrap = el("div", { class: "admin-detail-body" });
    wrap.appendChild(el("div", { class: "admin-detail-head" }, [
      el("span", { class: "admin-detail-nick" }, d.nickname || "（未填写昵称）"),
      badge(d.status)
    ]));
    wrap.appendChild(el("p", { class: "admin-detail-meta" }, "申请于 " + fmtDate(d.created_at)));
    var dl = el("dl", { class: "admin-kv" });
    function add(label, value) {
      dl.appendChild(el("dt", null, label));
      dl.appendChild(el("dd", null, (value == null || value === "") ? "（未填写）" : String(value)));
    }
    add("姓名", d.real_name);
    add("学号", d.student_id);
    add("申请备注", d.apply_note);
    add("联系方式", d.contact);
    wrap.appendChild(dl);
    return wrap;
  }

  async function approveAdminAccount(d, btn, errSlot) {
    btn.disabled = true;
    var old = btn.textContent;
    btn.textContent = "批准中…";
    var r = await Api.adminReview(d.user_id, "approve");
    if (r.ok) {
      lastFocused = null;
      try { dlg.close(); } catch (_) { /* ignore */ }
      toast("已批准");
      adminDetailCache.delete(d.user_id);
      loadAdminAccounts(true);
      loadAdminCounts();
      return;
    }
    btn.disabled = false;
    btn.textContent = old;
    if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
    if (errSlot) {
      clear(errSlot);
      errSlot.appendChild(errorBox(r.error));
    }
  }

  function openAdminRejectDialog(d, trigger) {
    var errSlot = el("div", null);
    var reason = makeField({
      id: "admin-reject-reason", label: "拒绝原因（必填）", textarea: true, rows: 3,
      maxlength: 500, required: true, autocomplete: "off",
      placeholder: "如：资料不完整 / 重复提交"
    });
    var cancel = el("button", {
      class: "btn btn-ghost", type: "button",
      onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
    }, "取消");
    var ok = el("button", { class: "btn btn-danger", type: "button" }, "确认拒绝");
    ok.addEventListener("click", async function () {
      var text = reason.getValue().trim();
      if (!text) { reason.setError("拒绝必须填写原因。"); reason.input.focus(); return; }
      if (text.length > 500) { reason.setError("原因不能超过 500 字。"); reason.input.focus(); return; }
      reason.setError("");
      ok.disabled = true; cancel.disabled = true; ok.textContent = "拒绝中…";
      var r = await Api.adminReview(d.user_id, "reject", text);
      if (r.ok) {
        lastFocused = null;
        try { dlg.close(); } catch (_) { /* ignore */ }
        toast("已拒绝");
        adminDetailCache.delete(d.user_id);
        loadAdminAccounts(true);
        loadAdminCounts();
        return;
      }
      ok.disabled = false; cancel.disabled = false; ok.textContent = "确认拒绝";
      if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
      clear(errSlot);
      errSlot.appendChild(errorBox(r.error));
    });
    adminDialog("拒绝申请", [
      el("p", null, "确定拒绝「" + (d.nickname || "该申请") + "」？"),
      reason.root, errSlot
    ], [cancel, ok], trigger);
  }

  function updateAdminBatch(tab) {
    var st = tab === "accounts" ? state.adminAccounts : state.adminContent;
    var batchEl = tab === "accounts" ? adminAccountBatchEl : adminContentBatchEl;
    if (!batchEl) return;
    var ids = Object.keys(st.selected);
    clear(batchEl);
    if (!ids.length) { batchEl.hidden = true; return; }
    batchEl.hidden = false;
    batchEl.appendChild(el("span", { class: "admin-batch-text" }, "已选 " + ids.length + " 项"));
    var actionBtn = el("button", {
      class: tab === "accounts" ? "btn btn-approve btn-sm" : "btn btn-danger btn-sm",
      type: "button"
    }, tab === "accounts" ? "批量批准" : "批量隐藏");
    actionBtn.addEventListener("click", function () {
      if (tab === "accounts") openAdminBatchApprove(actionBtn);
      else openAdminBatchHide(actionBtn);
    });
    batchEl.appendChild(actionBtn);
    var clearBtn = el("button", { class: "btn-quiet", type: "button" }, "取消选择");
    clearBtn.addEventListener("click", function () {
      st.selected = {};
      if (tab === "accounts") renderAdminAccountRows(); else renderAdminContentRows();
      updateAdminBatch(tab);
    });
    batchEl.appendChild(clearBtn);
  }

  function openAdminBatchApprove(trigger) {
    var st = state.adminAccounts;
    var ids = Object.keys(st.selected);
    if (!ids.length) return;
    adminConfirmDialog({
      title: "批量批准",
      body: [el("p", null, "确认批准选中的 " + ids.length + " 个申请？")],
      okLabel: "确认批准",
      okClass: "btn-approve",
      trigger: trigger,
      onRun: async function () {
        var failed = 0;
        for (var i = 0; i < ids.length; i++) {
          var r = await Api.adminReview(ids[i], "approve");
          if (!r.ok) failed += 1;
        }
        return { ok: true, data: { failed: failed } };
      },
      onSuccess: function (data) {
        var done = ids.length - data.failed;
        toast(done > 0 ? "已批准 " + done + " 个申请" : "批准失败，请稍后重试");
        for (var k = 0; k < ids.length; k++) adminDetailCache.delete(ids[k]);
        st.selected = {};
        st.page = 0;
        loadAdminAccounts(true);
        loadAdminCounts();
      }
    });
  }

  /* ── 内容管理 ── */
  function renderAdminContentPanel() {
    var st = state.adminContent;
    var search = el("input", {
      type: "search", id: "admin-content-search", autocomplete: "off",
      placeholder: "搜索标题 / 作者", "aria-label": "搜索内容",
      value: st.q
    });
    var searchBox = el("div", { class: "search-box admin-search" }, [
      el("span", { class: "search-ic" }, svgIcon("search", 16)), search
    ]);
    var typeSel = adminSelect("admin-content-type", ADMIN_CONTENT_TYPE, st.type, "内容类型");
    var statusSel = adminSelect("admin-content-status", ADMIN_CONTENT_STATUS, st.status, "内容状态");
    var sortSel = adminSelect("admin-content-sort", ADMIN_SORT, st.sort, "排序");
    var refreshBtn = adminRefreshBtn(function () {
      return Promise.all([loadAdminContent(), loadAdminCounts()]);
    });
    var toolbar = el("div", { class: "admin-toolbar admin-toolbar-content" },
      [searchBox, typeSel, statusSel, sortSel, refreshBtn]);
    adminContentBatchEl = el("div", { class: "admin-batch", hidden: true });
    adminContentListEl = el("div", { class: "admin-list" });
    adminContentPagerEl = el("div", { class: "admin-pager" });
    appendChildren(adminBodyEl, [toolbar, adminContentBatchEl, adminContentListEl, adminContentPagerEl]);

    search.addEventListener("input", adminDebounce(function () {
      st.q = search.value.trim();
      st.page = 0;
      st.selected = {};
      loadAdminContent();
    }, 300));
    typeSel.addEventListener("change", function () {
      st.type = typeSel.value; st.page = 0; st.selected = {}; loadAdminContent();
    });
    statusSel.addEventListener("change", function () {
      st.status = statusSel.value; st.page = 0; st.selected = {}; loadAdminContent();
    });
    sortSel.addEventListener("change", function () {
      st.sort = sortSel.value; st.page = 0; loadAdminContent();
    });
    loadAdminContent();
  }

  function loadAdminContent(silent) {
    var st = state.adminContent;
    if (!adminContentListEl) return;
    var seq = ++adminContentSeq;
    if (!silent) {
      clear(adminContentListEl);
      adminContentListEl.appendChild(adminSkeleton(5, true));
      clear(adminContentPagerEl);
    }
    return Api.adminRead("admin_content", {
      status: st.status, type: st.type, sort: st.sort, q: st.q,
      limit: ADMIN_PAGE_SIZE, offset: st.page * ADMIN_PAGE_SIZE
    }).then(function (r) {
      if (seq !== adminContentSeq || state.route !== "/admin" || state.adminTab !== "content") return;
      if (!r.ok) {
        if (maybeHandleAuthError(r.error)) return;
        clear(adminContentListEl);
        adminContentListEl.appendChild(errorBox(r.error, function () { loadAdminContent(); }));
        return;
      }
      var data = r.data || {};
      st.rows = Array.isArray(data.rows) ? data.rows : [];
      st.hasMore = !!data.has_more;
      if (!st.rows.length && st.page > 0) { st.page -= 1; return loadAdminContent(); }
      renderAdminContentRows();
      renderAdminContentPager();
      updateAdminBatch("content");
    });
  }

  function renderAdminContentRows() {
    var st = state.adminContent;
    clear(adminContentListEl);
    if (!st.rows.length) {
      var text = st.q ? "没有匹配的内容"
        : (st.status === "hidden" ? "没有已隐藏的内容"
          : (st.status === "featured" ? "没有精选内容" : "还没有内容"));
      adminContentListEl.appendChild(adminEmpty(text, "book"));
      return;
    }
    var list = el("ul", { class: "admin-rows" });
    st.rows.forEach(function (row) { list.appendChild(adminContentRow(row)); });
    adminContentListEl.appendChild(list);
  }

  function adminContentRow(row) {
    var st = state.adminContent;
    var li = el("li", {
      class: "admin-row admin-content-row", "data-post-id": row.id,
      "data-status": row.status || "", "data-type": row.type || ""
    });
    var selectable = row.status === "published";
    if (selectable) {
      var cb = el("input", {
        type: "checkbox", class: "admin-check",
        "aria-label": "选择 " + (row.title || "该内容"),
        checked: st.selected[row.id] ? "checked" : null
      });
      cb.addEventListener("change", function () {
        if (cb.checked) st.selected[row.id] = true; else delete st.selected[row.id];
        li.classList.toggle("is-selected", !!st.selected[row.id]);
        updateAdminBatch("content");
      });
      li.appendChild(el("label", { class: "admin-check-hit" }, [cb]));
    } else {
      li.appendChild(el("span", { class: "admin-check-spacer", "aria-hidden": "true" }));
    }

    li.appendChild(adminContentCover(row));

    var main = el("div", { class: "admin-row-main" });
    var head = el("div", { class: "admin-row-head" });
    head.appendChild(el("a", {
      class: "admin-row-title", href: "#/p/" + encodeURIComponent(row.id), title: row.title
    }, row.title));
    main.appendChild(head);
    var meta = el("div", { class: "admin-row-meta" });
    meta.appendChild(el("span", { class: "type-chip admin-type-chip is-" + row.type }, ADMIN_TYPE_LABEL[row.type] || row.type));
    meta.appendChild(adminStatusBadgeFor(row));
    var author = row.author && row.author.nickname ? row.author.nickname : "未知作者";
    meta.appendChild(el("span", { class: "admin-row-author" }, author));
    meta.appendChild(el("span", { class: "admin-row-time", title: fmtDate(row.updated_at) }, "更新 " + fmtDate(row.updated_at)));
    main.appendChild(meta);
    li.appendChild(main);

    var acts = el("div", { class: "admin-row-actions" });
    acts.appendChild(el("a", {
      class: "admin-act", href: "#/p/" + encodeURIComponent(row.id), "aria-label": "查看详情"
    }, "查看详情"));
    if (row.status === "published") {
      var featBtn = el("button", { class: "admin-act", type: "button" }, row.is_featured ? "取消精选" : "精选");
      featBtn.addEventListener("click", function () {
        runAdminModerate(row, row.is_featured ? "unfeature" : "feature", featBtn);
      });
      acts.appendChild(featBtn);
    }
    var moreBtn = el("button", {
      class: "icon-btn admin-more", type: "button",
      "aria-label": "更多操作", title: "更多操作"
    }, el("span", { "aria-hidden": "true" }, "⋯"));
    moreBtn.addEventListener("click", function () { openAdminContentMenu(row, moreBtn); });
    acts.appendChild(moreBtn);
    li.appendChild(acts);
    return li;
  }

  function adminContentCover(row) {
    var box = el("span", { class: "admin-cover is-" + row.type });
    if (row.cover_attachment_id) {
      var img = el("img", { class: "admin-cover-img", alt: "", loading: "lazy" });
      imageUrlFor(row.cover_attachment_id).then(function (url) {
        if (!url) return;
        img.addEventListener("load", function () {
          clear(box);
          box.classList.add("has-cover");
          box.appendChild(img);
        }, { once: true });
        img.src = url;
      });
    }
    box.appendChild(adminTypeGlyph(row.type, 22));
    return box;
  }

  function adminStatusBadgeFor(row) {
    return row.status === "hidden"
      ? el("span", { class: "badge badge-hidden" }, "已隐藏")
      : (row.is_featured
        ? el("span", { class: "badge badge-featured" }, "精选")
        : el("span", { class: "badge badge-public" }, "公开"));
  }

  function renderAdminContentPager() {
    renderAdminPager(adminContentPagerEl, state.adminContent, loadAdminContent);
  }

  function renderAdminPager(slot, st, reload) {
    if (!slot) return;
    clear(slot);
    if (st.page === 0 && !st.hasMore) return;
    var prev = el("button", {
      class: "btn btn-ghost btn-sm", type: "button", disabled: st.page === 0 ? true : null
    }, "上一页");
    prev.addEventListener("click", function () {
      if (st.page === 0) return;
      st.page -= 1;
      reload(true);
    });
    var next = el("button", {
      class: "btn btn-ghost btn-sm", type: "button", disabled: st.hasMore ? null : true
    }, "下一页");
    next.addEventListener("click", function () {
      if (!st.hasMore) return;
      st.page += 1;
      reload(true);
    });
    appendChildren(slot, [prev, el("span", { class: "admin-page-n" }, "第 " + (st.page + 1) + " 页"), next]);
  }

  function openAdminContentMenu(row, trigger) {
    var foot = el("div", { class: "btn-row" });
    var cancel = el("button", {
      class: "btn btn-ghost", type: "button",
      onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
    }, "关闭");
    foot.appendChild(cancel);
    var toggle = el("button", { class: "btn btn-ghost", type: "button" },
      row.status === "hidden" ? "恢复" : "隐藏");
    toggle.addEventListener("click", function () {
      if (row.status === "hidden") runAdminModerate(row, "restore", toggle, trigger);
      else openAdminHideDialog(row, trigger);
    });
    foot.appendChild(toggle);
    var del = el("button", { class: "btn btn-danger", type: "button" }, "删除");
    del.addEventListener("click", function () { openAdminDeleteDialog(row, trigger); });
    foot.appendChild(del);
    adminDialog("内容操作", [
      el("p", { class: "admin-menu-title" }, row.title),
      el("p", { class: "admin-menu-meta" }, (ADMIN_TYPE_LABEL[row.type] || row.type) + " · " + (row.status === "hidden" ? "已隐藏" : "公开"))
    ], foot, trigger);
  }

  function openAdminHideDialog(row, trigger) {
    var errSlot = el("div", null);
    var reason = makeField({
      id: "admin-hide-reason", label: "原因（必填）", textarea: true, rows: 3,
      maxlength: 500, required: true, autocomplete: "off",
      placeholder: "如：违规内容 / 重复提交"
    });
    var cancel = el("button", {
      class: "btn btn-ghost", type: "button",
      onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
    }, "取消");
    var ok = el("button", { class: "btn btn-danger", type: "button" }, "确认隐藏");
    ok.addEventListener("click", async function () {
      var text = reason.getValue().trim();
      if (!text) { reason.setError("必须填写原因。"); reason.input.focus(); return; }
      if (text.length > 500) { reason.setError("原因不能超过 500 字。"); reason.input.focus(); return; }
      reason.setError("");
      ok.disabled = true; cancel.disabled = true; ok.textContent = "处理中…";
      var r = await Api.adminModerate("post", row.id, "hide", text);
      if (r.ok) {
        lastFocused = null;
        try { dlg.close(); } catch (_) { /* ignore */ }
        toast("已隐藏");
        invalidateExplore(); invalidateWiki();
        loadAdminContent(true); loadAdminCounts();
        return;
      }
      ok.disabled = false; cancel.disabled = false; ok.textContent = "确认隐藏";
      if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
      clear(errSlot);
      errSlot.appendChild(errorBox(r.error));
    });
    adminDialog("隐藏内容", [
      el("p", null, "确定隐藏「" + row.title + "」？"),
      reason.root, errSlot
    ], [cancel, ok], trigger);
  }

  function openAdminDeleteDialog(row, trigger) {
    adminConfirmDialog({
      title: "删除内容",
      body: [
        el("p", null, "确定删除「" + row.title + "」？"),
        el("p", { class: "muted" }, "删除后内容不再公开。")
      ],
      okLabel: "确认删除",
      okClass: "btn-danger",
      trigger: trigger,
      onRun: function () {
        return Api.adminContentWrite("delete", {
          postId: row.id, reason: "管理员删除内容"
        });
      },
      onSuccess: function () {
        toast("已删除");
        invalidateExplore(); invalidateWiki();
        loadAdminContent(true); loadAdminCounts();
      }
    });
  }

  function openAdminBatchHide(trigger) {
    var st = state.adminContent;
    var ids = Object.keys(st.selected);
    if (!ids.length) return;
    var errSlot = el("div", null);
    var reason = makeField({
      id: "admin-batch-hide-reason", label: "原因（必填）", textarea: true, rows: 3,
      maxlength: 500, required: true, autocomplete: "off",
      placeholder: "如：批量违规 / 重复提交"
    });
    var cancel = el("button", {
      class: "btn btn-ghost", type: "button",
      onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
    }, "取消");
    var ok = el("button", { class: "btn btn-danger", type: "button" }, "确认隐藏");
    ok.addEventListener("click", async function () {
      var text = reason.getValue().trim();
      if (!text) { reason.setError("必须填写原因。"); reason.input.focus(); return; }
      if (text.length > 500) { reason.setError("原因不能超过 500 字。"); reason.input.focus(); return; }
      reason.setError("");
      ok.disabled = true; cancel.disabled = true; ok.textContent = "处理中…";
      var r = await Api.adminContentWrite("bulk_hide", { postIds: ids, reason: text });
      if (r.ok) {
        lastFocused = null;
        try { dlg.close(); } catch (_) { /* ignore */ }
        toast("已隐藏 " + (r.data && r.data.hidden != null ? r.data.hidden : ids.length) + " 条内容");
        st.selected = {};
        st.page = 0;
        invalidateExplore(); invalidateWiki();
        loadAdminContent(true); loadAdminCounts();
        return;
      }
      ok.disabled = false; cancel.disabled = false; ok.textContent = "确认隐藏";
      if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
      clear(errSlot);
      errSlot.appendChild(errorBox(r.error));
    });
    adminDialog("批量隐藏", [
      el("p", null, "确定隐藏选中的 " + ids.length + " 条内容？"),
      reason.root, errSlot
    ], [cancel, ok], trigger);
  }

  async function runAdminModerate(row, action, btn, trigger) {
    if (btn) btn.disabled = true;
    var reason = action === "feature" ? "设为社区精选"
      : (action === "unfeature" ? "取消社区精选" : "恢复内容");
    var r = await Api.adminModerate("post", row.id, action, reason);
    if (btn) btn.disabled = false;
    if (r.ok) {
      try { if (dlg && dlg.open) dlg.close(); } catch (_) { /* ignore */ }
      toast(action === "feature" ? "已精选" : (action === "unfeature" ? "已取消精选" : "已恢复"));
      invalidateExplore(); invalidateWiki();
      loadAdminContent(true); loadAdminCounts();
      return;
    }
    if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
    toast(Api.friendly(r.error));
    if (trigger) { try { trigger.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
  }

  function adminConfirmDialog(o) {
    var errSlot = el("div", null);
    var cancel = el("button", {
      class: "btn btn-ghost", type: "button",
      onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
    }, "取消");
    var ok = el("button", { class: "btn " + (o.okClass || "btn-danger"), type: "button" },
      o.okLabel || "确认");
    ok.addEventListener("click", async function () {
      ok.disabled = true; cancel.disabled = true;
      var old = ok.textContent;
      ok.textContent = "处理中…";
      var r = await o.onRun();
      if (r && r.ok) {
        lastFocused = null;
        try { dlg.close(); } catch (_) { /* ignore */ }
        if (o.onSuccess) o.onSuccess(r.data);
        return;
      }
      ok.disabled = false; cancel.disabled = false; ok.textContent = old;
      if (r && maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
      if (r) { clear(errSlot); errSlot.appendChild(errorBox(r.error)); }
    });
    adminDialog(o.title, (o.body || []).concat([errSlot]), [cancel, ok], o.trigger);
  }
  function adminDialog(title, bodyNodes, footNodes, trigger) {
    openDialog(title, bodyNodes, footNodes, trigger);
    try { dlg.classList.add("is-admin-dialog"); } catch (_) { /* ignore */ }
  }

  /* ══════════ 对话框（原生 dialog） ══════════ */
  var lastFocused = null;
  /* 弹窗打开时锁背景滚动。补偿只按「内容区实际变宽量」加：
   * html 已有 scrollbar-gutter: stable，滚动条隐藏时布局宽度不变（S90 实测 body 宽度 1393→1393），
   * 旧写法用 innerWidth - documentElement.clientWidth 会把这根常驻槽当成被释放的空间，
   * 于是给 body 补等宽 padding，把居中版心推左「半根滚动条」（S90 bug① 根因）。 */
  function lockScroll() {
    var body = document.body;
    var before = body.getBoundingClientRect().width;
    body.style.overflow = "hidden";
    var grow = Math.round(body.getBoundingClientRect().width - before);
    if (grow > 0) body.style.paddingRight = grow + "px";
  }
  function unlockScroll() {
    document.body.style.overflow = "";
    document.body.style.paddingRight = "";
  }
  /* 对话框关闭：解锁滚动 + 焦点归还。用 document 级捕获委托，
     避免 #dlg 在视图重建后被替换成新节点导致监听失效。 */
  function onDialogClosed(ev) {
    var node = ev.target;
    if (!node || node.id !== "dlg") return;
    unlockScroll();
    var target = lastFocused;
    if (target && document.contains(target)) {
      try { target.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
      /* 部分浏览器在 Escape 的 keyup 阶段把焦点移回 body/旧元素；下一拍确认仍无新 dialog 时补一次归还 */
      setTimeout(function () {
        if (!document.body.contains(target)) return;
        if (document.querySelector("dialog#dlg[open]")) return;
        try { target.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
      }, 30);
    }
    lastFocused = null;
  }
  document.addEventListener("close", onDialogClosed, true);
  /* 兜底：任何路径让 dialog 失去 open 属性（含非 modal 回退、程序化移除）都解锁滚动 */
  try {
    var dlgOpenObserver = new MutationObserver(function () {
      var node = document.getElementById("dlg");
      if (node && !node.hasAttribute("open")) unlockScroll();
    });
    dlgOpenObserver.observe(document.documentElement, {
      subtree: true, attributes: true, attributeFilter: ["open"]
    });
  } catch (_) { /* 老浏览器忽略 */ }
  /* Esc 关闭：原生 cancel + 显式 keydown 双保险（统一走 close，确保解锁与焦点归还） */
  function onDialogCancel(ev) {
    var node = ev.target;
    if (!node || node.id !== "dlg") return;
    ev.preventDefault();
    try { node.close(); } catch (_) { /* ignore */ }
  }
  document.addEventListener("cancel", onDialogCancel, true);
  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Escape") return;
    var open = document.querySelector('dialog#dlg[open]');
    if (!open) return;
    ev.preventDefault();
    try { open.close(); } catch (_) { /* ignore */ }
  }, true);
  /* 点遮罩关闭：按下与松开都必须落在 backdrop（dialog 元素自身）。
   * 只按 click 位置判定时，「框内按下 → 拖到框外松开」（选文本、拖拽）也会误关；
   * 这里记录 pointerdown/mousedown 的落点，click 时要求按下点在框外且松开点也在框外：
   *   内→内：不关（面板点击）；内→外：不关（拖出）；外→内：不关（松开点在框内）；
   *   外→外：关闭。Esc 与关闭按钮不受影响；触屏 tap 走同一 pointerdown→click 序列。 */
  var dlgPressOnBackdrop = false;
  function noteDialogPress(ev) {
    var node = ev.target;
    var onBackdrop = false;
    if (node && node.id === "dlg" && node.open) {
      var r = node.getBoundingClientRect();
      onBackdrop = ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
    }
    dlgPressOnBackdrop = onBackdrop;
  }
  document.addEventListener("pointerdown", noteDialogPress, true);
  document.addEventListener("mousedown", noteDialogPress, true);
  document.addEventListener("click", function (ev) {
    var node = ev.target;
    var pressedOnBackdrop = dlgPressOnBackdrop;
    dlgPressOnBackdrop = false;
    if (!node || node.id !== "dlg" || !node.open || !pressedOnBackdrop) return;
    var r = node.getBoundingClientRect();
    var outside = ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
    if (!outside) return;
    try { node.close(); } catch (_) { /* ignore */ }
  }, true);

  function openDialog(title, bodyNodes, footNodes, trigger) {
    /* 回焦目标：优先显式传入的触发元素（程序化 click 不会自动聚焦按钮） */
    lastFocused = trigger || document.activeElement;
    try { dlg.classList.remove("is-admin-dialog"); } catch (_) { /* ignore */ }
    clear(dlg);
    dlg.appendChild(el("div", { class: "dlg-head" }, el("h2", { id: "dlg-title" }, title)));
    dlg.appendChild(el("div", { class: "dlg-body" }, bodyNodes));
    dlg.appendChild(el("div", { class: "dlg-foot" }, footNodes));
    lockScroll();
    try { dlg.showModal(); } catch (_) { dlg.setAttribute("open", ""); }
  }

  /* 类型选择卡上的 22px 徽标：复用各类型的现有 glyph 绘制函数 */
  function publishTypeGlyph(type) {
    var node;
    if (type === "model") {
      node = modelGlyphNode();
      node.setAttribute("width", "22");
      node.setAttribute("height", "22");
    }
    else if (type === "tool") node = toolGlyphNode(22);
    else if (type === "other") node = otherGlyphNode(22, 1.6);
    else node = svgIcon(type === "board" ? "chip" : "code", 22);
    node.setAttribute("class", "publish-type-glyph " + (node.getAttribute("class") || ""));
    return node;
  }

  /* 发布类型选择（最小版）：4 个按钮分两组；选完才进对应表单。 */
  function openPublishDialog(trigger) {
    var intro = el("p", { class: "muted small" }, "选择要发布的内容类型；发布后可在成员中心继续编辑或撤回。");
    var sections = PUBLISH_GROUPS.map(function (group) {
      var grid = el("div", { class: "publish-type-grid" });
      var colored = group.key === "community";
      group.types.forEach(function (type) {
        var meta = PUBLISH_TYPE_META[type];
        var kids = [];
        if (colored) {
          kids.push(el("span", { class: "publish-type-head" }, [
            publishTypeGlyph(type),
            el("span", { class: "publish-type-label" }, meta.label)
          ]));
        } else {
          kids.push(el("span", { class: "publish-type-label" }, meta.label));
        }
        kids.push(el("span", { class: "publish-type-desc" }, meta.desc));
        var b = el("button", {
          class: "publish-type is-" + type + (colored ? " is-colored" : ""), type: "button"
        }, kids);
        b.addEventListener("click", function () {
          try { dlg.close(); } catch (_) { /* ignore */ }
          navigate("/me/new/" + type);
        });
        grid.appendChild(b);
      });
      return el("section", { class: "publish-group" }, [
        el("h3", null, group.label),
        el("p", { class: "muted small" }, group.hint),
        grid
      ]);
    });
    openDialog("发布内容", [intro].concat(sections), [
      el("button", { class: "btn btn-ghost", type: "button", onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } } }, "取消")
    ], trigger);
    var first = dlg.querySelector(".publish-type");
    if (first) { try { first.focus({ preventScroll: true }); } catch (_) { first.focus(); } }
  }

  /* 顶栏/成员中心共用入口：未登录去登录，未获批去看状态，其余弹类型选择。 */
  function openPublishEntry(trigger) {
    if (!state.session) {
      state.loginNotice = "发布内容需要先登录并获批。";
      navigate("/login");
      return;
    }
    if (state.profile && state.profile.status !== "approved") { navigate("/status"); return; }
    openPublishDialog(trigger);
  }

  /* ══════════ 内容共享助手 ══════════ */
  function typeBadge(type) {
    return el("span", { class: "badge badge-type" }, TYPE_LABEL[type] || type);
  }
  /* 列表评论数：只读 Api 归一后的 comment_count（缺失/异常按 0），零评论也显示，
   * 四处列表（首页/作品页/资源库/公开主页）共用同一口径，不渲染聚合原始对象。 */
  function commentCountChip(row) {
    var n = row && row.comment_count;
    var c = (typeof n === "number" && isFinite(n) && n > 0) ? Math.floor(n) : 0;
    return el("span", { class: "comment-count" }, c + " 条评论");
  }
  function avatarPh(nickname) {
    var ch = (nickname || "?").trim().charAt(0).toUpperCase() || "?";
    return el("span", { class: "avatar-ph", "aria-hidden": "true" }, ch);
  }
  function isHttps(u) { return typeof u === "string" && /^https:\/\/\S+$/i.test(u.trim()); }
  function safeLink(url, label) {
    if (isHttps(url)) return el("a", { href: url.trim(), target: "_blank", rel: "noopener noreferrer nofollow" }, label || url);
    return el("span", { class: "muted" }, label || url || "—");
  }
  function parseTags(s) {
    return String(s || "").split(/[,，、;；\s]+/).map(function (t) { return t.trim(); }).filter(Boolean);
  }
  function parseLines(s) {
    return String(s || "").split(/\r?\n/).map(function (t) { return t.trim(); }).filter(Boolean);
  }
  var DIFF_LABEL = { beginner: "入门", intermediate: "进阶", advanced: "高级" };

  function postRow(row) {
    var author = row.author || {};
    return el("li", { class: "post-row" }, [
      el("div", { class: "post-row-main" }, [
        el("a", { class: "post-title", href: "#/p/" + row.id }, row.title),
        el("div", { class: "post-meta" }, [
          typeBadge(row.type),
          row.is_featured ? el("span", { class: "badge badge-approved" }, "精选") : null,
          el("span", { class: "muted small" }, fmtDate(row.published_at)),
          author.id ? el("a", { class: "post-author", href: "#/u/" + author.id }, author.nickname || "成员") : null
        ])
      ]),
      row.summary ? el("p", { class: "post-summary" }, row.summary) : null
    ]);
  }

  function tagChips(tags) {
    if (!Array.isArray(tags) || !tags.length) return null;
    return el("div", { class: "tag-chips" }, tags.map(function (t) { return el("span", { class: "tag" }, String(t)); }));
  }
  function lineList(items) {
    if (!Array.isArray(items) || !items.length) return null;
    return el("ul", { class: "detail-list" }, items.map(function (t) { return el("li", null, String(t)); }));
  }
  function linkList(urls) {
    if (!Array.isArray(urls) || !urls.length) return null;
    return el("ul", { class: "detail-list" }, urls.map(function (u) { return el("li", null, safeLink(u)); }));
  }

  // 按类型渲染 details（全部 textContent / 安全 DOM；链接仅 https）
  function renderDetailsBlock(type, d) {
    d = d || {};
    var pairs = [];
    function add(label, node) { if (node != null) pairs.push([label, node]); }
    function txt(v) { return (v == null || v === "") ? null : el("span", null, String(v)); }
    if (type === "board") {
      add("功能描述", txt(d.function_desc));
      add("主控芯片", txt(d.main_chip));
      add("板卡尺寸", txt(d.board_size));
      add("设计说明", txt(d.design_notes));
      add("仓库链接", d.repo_url ? safeLink(d.repo_url) : null);
    } else if (type === "driver") {
      add("平台 / 芯片", txt(d.platform));
      add("特性", lineList(d.features));
      add("语言", txt(d.language));
      add("环境 / 构建说明", txt(d.build_note));
      add("仓库链接", d.repo_url ? safeLink(d.repo_url) : null);
    } else if (type === "route") {
      add("难度", txt(DIFF_LABEL[d.difficulty] || d.difficulty));
      add("阶段", lineList(d.stages));
      add("预计周数", txt(d.weeks));
      add("前置要求", txt(d.prereq));
      add("参考链接", linkList(d.resource_urls));
    } else if (type === "site") {
      add("网站名称", txt(d.site_name));
      add("网站地址", d.site_url ? safeLink(d.site_url) : null);
      add("推荐理由", txt(d.why));
    }
    add("标签", tagChips(d.tags));
    if (!pairs.length) return el("p", { class: "muted small" }, "（无类型详情）");
    var dl = el("dl", { class: "detail-fields" });
    pairs.forEach(function (p) { dl.appendChild(el("dt", null, p[0])); dl.appendChild(el("dd", null, p[1])); });
    return dl;
  }

  // 四种内容表单（契约 §7.7 白名单键；driver 本阶段 repo_url 必填以仓库链接闭环）
  function contentForm(type, prefill, disabled) {
    prefill = prefill || {};
    var d = prefill.details || {};
    var title = makeField({ id: "cf-title", label: "标题", required: true, maxlength: 80, placeholder: "作品名称", value: prefill.title || "", disabled: disabled });
    title.root.classList.add("is-title");
    /* 五个成员作品类型不再有独立「摘要」字段（摘要并入主描述）；route/site 保持原样 */
    var MEMBER_NO_SUMMARY = ["board", "driver", "model", "tool", "other"];
    var summary = MEMBER_NO_SUMMARY.indexOf(type) >= 0 ? null : makeField({ id: "cf-summary", label: "摘要", textarea: true, rows: 2, maxlength: 300, placeholder: "一句话介绍", value: prefill.summary || "", disabled: disabled });
    var F = {};
    var nodes = summary ? [title.root, summary.root] : [title.root];
    function tf(key, o) { F[key] = makeField(Object.assign({ id: "cf-" + key, value: d[key] != null ? d[key] : "", disabled: disabled }, o)); nodes.push(F[key].root); return F[key]; }
    function listField(key, o, joinV) { F[key] = makeField(Object.assign({ id: "cf-" + key, textarea: true, rows: 3, value: Array.isArray(d[key]) ? d[key].join("\n") : "", disabled: disabled }, o)); nodes.push(F[key].root); return F[key]; }
    function tagsField() { F.tags = makeField({ id: "cf-tags", label: "标签", maxlength: 200, placeholder: "用逗号分隔", value: Array.isArray(d.tags) ? d.tags.join(", ") : "", disabled: disabled }); nodes.push(F.tags.root); }

    /* 成员作品五类：核心字段可见，其余收进「更多选项」折叠区（默认收起）。
       route / site 保持原结构不动。 */
    var more = null;
    function moreArea() {
      if (more) return more;
      more = el("details", { class: "cf-more", id: "cf-more" });
      /* 箭头只由 CSS ::after 提供（单一来源，避免双箭头与基线不齐） */
      /* 箭头用内联 SVG：图形在 viewBox 内垂直居中，rotate(180deg) 后仍居中（字符 ⌄ 会偏下/偏上） */
      var chev = document.createElementNS(SVG_NS, "svg");
      chev.setAttribute("class", "cf-more-chevron");
      chev.setAttribute("width", "12");
      chev.setAttribute("height", "12");
      chev.setAttribute("viewBox", "0 0 12 12");
      chev.setAttribute("fill", "none");
      chev.setAttribute("aria-hidden", "true");
      chev.setAttribute("focusable", "false");
      var chevPath = document.createElementNS(SVG_NS, "path");
      chevPath.setAttribute("d", "M2.5 4.5 L6 8 L9.5 4.5");
      chevPath.setAttribute("stroke", "currentColor");
      chevPath.setAttribute("stroke-width", "1.5");
      chevPath.setAttribute("stroke-linecap", "round");
      chevPath.setAttribute("stroke-linejoin", "round");
      chev.appendChild(chevPath);
      more.appendChild(el("summary", { class: "cf-more-summary" }, ["更多选项", chev]));
      var moreBody = el("div", { class: "cf-more-body" });
      /* 展开区小标签：让「被收起的额外字段」与核心字段一眼区分；收起时随 details 一起隐藏 */
      moreBody.appendChild(el("p", { class: "cf-more-label" }, "补充信息"));
      more.appendChild(moreBody);
      more._body = moreBody;
      /* 回填：折叠区里已有值就默认展开，避免「看不见的已填内容」 */
      return more;
    }
    function intoMore(node) {
      /* 从顶层序列里摘出来，避免 nodes 展开时把节点又挪回折叠区外 */
      var idx = nodes.indexOf(node);
      if (idx >= 0) nodes.splice(idx, 1);
      moreArea()._body.appendChild(node);
      return more;
    }

    if (type === "board") {
      tf("function_desc", { label: "描述", required: true, textarea: true, rows: 4, maxlength: 300, placeholder: "这块板子做什么、怎么用" });
      /* 核心关键信息：主控芯片、仓库链接常显 */
      tf("main_chip", { label: "主控芯片", maxlength: 40, placeholder: "如 STM32F103C8T6" });
      tf("repo_url", { label: "仓库链接", type: "url", placeholder: "https://" });
      /* 次要项进折叠 */
      tf("board_size", { label: "板卡尺寸", maxlength: 40, placeholder: "如 50×30mm" });
      tf("design_notes", { label: "设计思路", textarea: true, rows: 3, maxlength: 300, placeholder: "选型、布局、踩坑等设计考量" });
      tagsField();
      intoMore(F.board_size.root);
      intoMore(F.design_notes.root);
      intoMore(F.tags.root);
    } else if (type === "driver") {
      tf("platform", { label: "平台 / 芯片", maxlength: 40, placeholder: "如 STM32F103C8T6" });
      listField("features", { label: "描述", required: true, placeholder: "这个驱动做什么、支持什么" });
      tf("repo_url", { label: "仓库链接", type: "url", placeholder: "https://" });
      tf("language", { label: "语言", maxlength: 20, placeholder: "如 C / Rust" });
      tf("build_note", { label: "环境与构建", textarea: true, rows: 3, maxlength: 300, placeholder: "开发环境、编译 / 烧录方式" });
      tagsField();
      intoMore(F.language.root);
      intoMore(F.build_note.root);
      intoMore(F.tags.root);
    } else if (type === "route") {
      /* 主字段：正文 + 标签 + 参考链接；结构字段收进「可选结构」折叠区（有值时默认展开） */
      tf("body", { label: "正文（可选）", textarea: true, rows: 8, maxlength: 4000, placeholder: "纯文本，保留换行；留空则只展示摘要" });
      tagsField();
      listField("resource_urls", { label: "参考链接（可选）", placeholder: "每行一个 https 链接，≤10 个" });
      var struct = el("details", { class: "cf-optional", id: "cf-structure" });
      struct.open = !!(d.difficulty || (Array.isArray(d.stages) && d.stages.length) || d.weeks || d.prereq);
      struct.appendChild(el("summary", { class: "cf-optional-summary" }, "可选结构（难度 / 阶段 / 周数 / 前置）"));
      var structBody = el("div", { class: "cf-optional-body" });
      F.difficulty = makeField({
        id: "cf-difficulty", label: "难度（可选）", disabled: disabled,
        value: d.difficulty || "",
        options: [
          { value: "", label: "（不填）" },
          { value: "beginner", label: DIFF_LABEL.beginner },
          { value: "intermediate", label: DIFF_LABEL.intermediate },
          { value: "advanced", label: DIFF_LABEL.advanced }
        ]
      });
      structBody.appendChild(F.difficulty.root);
      F.stages = makeField({ id: "cf-stages", label: "学习阶段（可选）", textarea: true, rows: 4, placeholder: "每行一个阶段；留空表示不写，写了需 2–20 个、每个 ≤80 字", value: Array.isArray(d.stages) ? d.stages.join("\n") : "", disabled: disabled });
      structBody.appendChild(F.stages.root);
      F.weeks = makeField({ id: "cf-weeks", label: "预计周数（可选）", type: "number", min: 1, max: 52, placeholder: "1–52", value: d.weeks != null ? d.weeks : "", disabled: disabled });
      structBody.appendChild(F.weeks.root);
      F.prereq = makeField({ id: "cf-prereq", label: "前置要求（可选）", textarea: true, rows: 2, maxlength: 200, value: d.prereq != null ? d.prereq : "", disabled: disabled });
      structBody.appendChild(F.prereq.root);
      struct.appendChild(structBody);
      nodes.push(struct);
    } else if (type === "tool") {
      tf("body", { label: "描述", required: true, textarea: true, rows: 6, maxlength: 4000, placeholder: "这个工具做什么、怎么用" });
      tagsField();
      intoMore(F.tags.root);
    } else if (type === "other") {
      tf("body", { label: "描述", required: true, textarea: true, rows: 6, maxlength: 4000, placeholder: "写清楚分享内容" });
      listField("resource_urls", { label: "参考链接", placeholder: "https://" });
      tagsField();
      intoMore(F.tags.root);
    } else if (type === "model") {
      tf("body", { label: "描述", required: true, textarea: true, rows: 6, maxlength: 4000, placeholder: "打印参数、拼接方式、注意事项" });
      listField("resource_urls", { label: "参考链接", placeholder: "https://" });
      tagsField();
      intoMore(F.tags.root);
    } else if (type === "site") {
      tf("site_name", { label: "网站名称", required: true, maxlength: 60 });
      tf("site_url", { label: "网站地址", required: true, type: "url", placeholder: "https://…" });
      tf("why", { label: "推荐理由", required: true, textarea: true, rows: 3, maxlength: 300 });
      tagsField();
    }

    var MEMBER_TYPES = ["board", "driver", "model", "tool", "other"];
    if (MEMBER_TYPES.indexOf(type) >= 0 && more) {
      /* 折叠区里有已填内容时默认展开，避免隐藏已填值 */
      var hasValue = Array.prototype.some.call(more._body.querySelectorAll("input, textarea"), function (n) {
        return String(n.value || "").trim() !== "";
      });
      if (hasValue) more.open = true;
    }

    function validate() {
      var firstBad = null;
      function check(ref, ok, msg) { ref.setError(ok ? "" : msg); if (!ok && !firstBad) firstBad = ref.input; return ok; }
      var ok = true;
      var t = title.getValue().trim();
      ok = check(title, t.length >= 4 && t.length <= 80, "标题需 4–80 字。") && ok;
      if (summary) {
        var sm = summary.getValue().trim();
        ok = check(summary, sm.length <= 300, "摘要不能超过 300 字。") && ok;
      }
      var details = {};
      function optText(key, max) {
        var v = F[key].getValue().trim();
        ok = check(F[key], v.length <= max, "不能超过 " + max + " 字。") && ok;
        if (v) details[key] = v;
      }
      function reqText(key, min, max) {
        var v = F[key].getValue().trim();
        ok = check(F[key], v.length >= min && v.length <= max, "需 " + min + "–" + max + " 字。") && ok;
        details[key] = v;
      }
      function optUrl(key, required) {
        var v = F[key].getValue().trim();
        var good = required ? isHttps(v) : (v === "" || isHttps(v));
        ok = check(F[key], good, required ? "本阶段必填 https 仓库链接。" : "链接需以 https:// 开头。") && ok;
        if (v) details[key] = v;
      }
      function reqList(key, min, max, itemMax) {
        var arr = parseLines(F[key].getValue());
        var good = arr.length >= min && arr.length <= max && arr.every(function (x) { return x.length <= itemMax; });
        ok = check(F[key], good, "需 " + min + "–" + max + " 条，每条 ≤" + itemMax + " 字。") && ok;
        details[key] = arr;
      }
      function optUrlList(key, max) {
        var arr = parseLines(F[key].getValue());
        var good = arr.length <= max && arr.every(isHttps);
        ok = check(F[key], good, "≤" + max + " 个 https 链接，每行一个。") && ok;
        if (arr.length) details[key] = arr;
      }
      function tags() {
        var arr = parseTags(F.tags.getValue());
        var good = arr.length <= 8 && arr.every(function (x) { return x.length <= 20; });
        ok = check(F.tags, good, "≤8 个标签，每个 ≤20 字。") && ok;
        if (arr.length) details.tags = arr;
      }
      if (type === "board") {
        reqText("function_desc", 1, 300); optText("main_chip", 40); optText("board_size", 40); optText("design_notes", 300); optUrl("repo_url", false); tags();
      } else if (type === "driver") {
        optText("platform", 40); reqList("features", 1, 10, 60); optText("language", 20); optText("build_note", 300); optUrl("repo_url", false); tags();
      } else if (type === "route") {
        var body = F.body.getValue().trim();
        ok = check(F.body, body.length <= 4000, "正文不能超过 4000 字。") && ok;
        if (body) details.body = body;
        var diff = F.difficulty.getValue();
        if (diff) details.difficulty = diff;
        var stages = parseLines(F.stages.getValue());
        if (stages.length) {
          var stagesOk = stages.length >= 2 && stages.length <= 20 && stages.every(function (x) { return x.length <= 80; });
          ok = check(F.stages, stagesOk, "阶段需 2–20 个，每个 ≤80 字；留空表示不写。") && ok;
          if (stagesOk) details.stages = stages;
        } else {
          F.stages.setError("");
        }
        var w = F.weeks.getValue().trim();
        if (w !== "") {
          var wn = Number(w);
          ok = check(F.weeks, Number.isInteger(wn) && wn >= 1 && wn <= 52, "周数需 1–52 整数。") && ok;
          if (Number.isInteger(wn) && wn >= 1 && wn <= 52) details.weeks = wn;
        }
        optText("prereq", 200); optUrlList("resource_urls", 10); tags();
      } else if (type === "tool") {
        reqText("body", 1, 4000);
        tags();
      } else if (type === "other") {
        reqText("body", 1, 4000);
        optUrlList("resource_urls", 10); tags();
      } else if (type === "model") {
        reqText("body", 1, 4000);
        optUrlList("resource_urls", 10); tags();
      } else if (type === "site") {
        reqText("site_name", 1, 60); optUrl("site_url", true); reqText("why", 1, 300); tags();
      }
      if (firstBad) firstBad.focus();
      return { ok: ok, values: { title: t, summary: sm, details: details } };
    }
    return {
      nodes: nodes,
      moreNode: more,
      validate: validate,
      getTitle: function () { return title.getValue(); },
      getSummary: function () { return summary ? summary.getValue() : ""; },
      focusTitle: function () {
        try {
          title.input.focus();
          title.input.scrollIntoView({ block: "center", behavior: "smooth" });
        } catch (_) { try { title.input.focus(); } catch (_) { /* ignore */ } }
      }
    };
  }

  // 通用确认对话框（发布/撤回等）
  function openConfirmDialog(o) {
    var errSlot = el("div", null);
    var cancel = el("button", { class: "btn btn-ghost", type: "button", onclick: function () { dlg.close(); } }, "取消");
    var ok = el("button", { class: "btn " + (o.okClass || "btn-primary"), type: "button" }, o.okLabel || "确认");
    ok.addEventListener("click", async function () {
      ok.disabled = true; cancel.disabled = true; var old = ok.textContent; ok.textContent = "处理中…";
      var r = await o.onRun();
      if (r.ok) { lastFocused = null; try { dlg.close(); } catch (_) { /* ignore */ } if (o.onSuccess) o.onSuccess(r.data); return; }
      ok.disabled = false; cancel.disabled = false; ok.textContent = old;
      if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
      clear(errSlot); errSlot.appendChild(errorBox(r.error));
      if (r.error.code === "STATE_CONFLICT" && o.onConflict) { try { dlg.close(); } catch (_) { /* ignore */ } o.onConflict(); }
    });
    openDialog(o.title, (o.body || []).concat([errSlot]), [cancel, ok]);
  }

  // 管理操作对话框（reason 必填）
  function openModerateDialog(targetType, targetId, action, title, onDone) {
    var errSlot = el("div", null);
    var reason = makeField({ id: "mod-reason", label: "原因（必填）", textarea: true, rows: 3, maxlength: 500, required: true, placeholder: "如：违规内容 / 重复提交 / 恢复误隐藏", hint: "原因只写行为类别，不要填写真名/学号/联系方式。" });
    var cancel = el("button", { class: "btn btn-ghost", type: "button", onclick: function () { dlg.close(); } }, "取消");
    var ok = el("button", { class: "btn " + (action === "hide" ? "btn-danger" : "btn-primary"), type: "button" }, "确认");
    ok.addEventListener("click", async function () {
      var text = reason.getValue().trim();
      if (!text) { reason.setError("必须填写原因。"); reason.input.focus(); return; }
      if (text.length > 500) { reason.setError("原因不能超过 500 字。"); reason.input.focus(); return; }
      reason.setError("");
      ok.disabled = true; cancel.disabled = true; ok.textContent = "处理中…";
      var r = await Api.adminModerate(targetType, targetId, action, text);
      if (r.ok) { lastFocused = null; try { dlg.close(); } catch (_) { /* ignore */ } toast("操作成功"); invalidateExplore(); invalidateWiki(); if (onDone) onDone(r.data); return; }
      ok.disabled = false; cancel.disabled = false; ok.textContent = "确认";
      if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
      clear(errSlot); errSlot.appendChild(errorBox(r.error));
      if (r.error.code === "STATE_CONFLICT") { try { dlg.close(); } catch (_) { /* ignore */ } if (onDone) onDone(null); }
    });
    openDialog(title, [reason.root, errSlot], [cancel, ok]);
  }

  /* ══════════ 成员作品（07 卡片流，真实数据） ══════════ */
  function exploreHash(p) {
    var parts = [];
    if (p.cat) parts.push("cat=" + encodeURIComponent(p.cat));
    if (p.view === "latest") parts.push("view=latest");
    if (p.q) parts.push("q=" + encodeURIComponent(p.q));
    return "#/explore" + (parts.length ? "?" + parts.join("&") : "");
  }

  function exploreParams() {
    return {
      cat: state.routeParams.cat || "",
      view: state.routeParams.view === "latest" ? "latest" : "recommended",
      q: state.routeParams.q || ""
    };
  }

  function invalidateExplore() {
    exploreCache.rows = null;
    exploreCache.error = null;
    exploreCache.inflight = null;
    exploreCache.loadedAt = 0;
    exploreCache.cursor = null;
    exploreCache.hasMore = false;
    exploreCache.total = 0;
    exploreCache.counts = null;
    exploreCache.key = "";
    exploreCache.loadingMore = false;
  }

  /* S94：服务端分页 + 服务端计数/搜索。首屏只取一页（12 条），与总条数无关；
     计数与关键词命中数来自 RPC；「加载更多」按 cursor 推进。 */
  var EXPLORE_PAGE = 12;
  function exploreKey(p) { return (p.cat || "") + "|" + (p.q || ""); }
  function loadExploreRows(p) {
    p = p || exploreParams();
    var key = exploreKey(p);
    /* 缓存加 TTL：别人新发布的内容最多 60s 后可见；本人写操作会立即 invalidate。 */
    if (exploreCache.rows && exploreCache.key === key && exploreCache.loadedAt && Date.now() - exploreCache.loadedAt < EXPLORE_CACHE_TTL) {
      return Promise.resolve(exploreCache);
    }
    if (exploreCache.inflight && exploreCache.key === key) return exploreCache.inflight;
    exploreCache.key = key;
    exploreCache.rows = null;
    exploreCache.cursor = null;
    exploreCache.hasMore = false;
    exploreCache.total = 0;
    exploreCache.counts = null;
    exploreCache.error = null;
    var q = p.q || undefined;
    exploreCache.inflight = Promise.all([
      Api.listPublishedPage({ limit: EXPLORE_PAGE, type: p.cat || undefined, types: EXPLORE_TYPES, q: q }),
      Api.publishedTypeCounts({ q: q, types: EXPLORE_TYPES }),
      Api.countPublished({ q: q, types: EXPLORE_TYPES })
    ]).then(function (res) {
      exploreCache.inflight = null;
      var bad = res.filter(function (r) { return !r.ok; })[0];
      if (bad) { exploreCache.error = bad.error; exploreCache.rows = null; return exploreCache; }
      exploreCache.rows = res[0].data.rows;
      exploreCache.cursor = res[0].data.cursor;
      exploreCache.hasMore = res[0].data.has_more;
      exploreCache.counts = res[1].data;
      exploreCache.total = res[2].data;
      exploreCache.loadedAt = Date.now();
      exploreCache.error = null;
      return exploreCache;
    });
    return exploreCache.inflight;
  }

  function loadMoreExplore(done) {
    if (!exploreCache.hasMore || exploreCache.loadingMore) { if (done) done(); return; }
    exploreCache.loadingMore = true;
    var p = exploreParams();
    Api.listPublishedPage({ limit: EXPLORE_PAGE, type: p.cat || undefined, q: p.q || undefined, cursor: exploreCache.cursor }).then(function (r) {
      exploreCache.loadingMore = false;
      if (r.ok) {
        exploreCache.rows = (exploreCache.rows || []).concat(r.data.rows);
        exploreCache.cursor = r.data.cursor;
        exploreCache.hasMore = r.data.has_more;
      }
      if (done) done();
    });
  }

  function seedScore(id, seed) {
    var h = 2166136261;
    var s = String(seed) + ":" + String(id);
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function orderedForExplore(p, rows) {
    var list = rows.slice();
    if (p.view === "latest") {
      list.sort(function (a, b) {
        var x = String(a.published_at || ""), y = String(b.published_at || "");
        if (x === y) return a.id < b.id ? 1 : -1;
        return x < y ? 1 : -1;
      });
      return list;
    }
    function bySeed(seed) {
      return function (a, b) {
        var d = seedScore(a.id, seed) - seedScore(b.id, seed);
        return d || (a.id < b.id ? -1 : 1);
      };
    }
    var feat = list.filter(function (r) { return r.is_featured; }).sort(bySeed(exploreSeed));
    var rest = list.filter(function (r) { return !r.is_featured; }).sort(bySeed(exploreSeed + 97));
    var out = [];
    for (var i = 0; i < Math.max(feat.length, rest.length); i++) {
      if (feat[i]) out.push(feat[i]);
      if (rest[i]) out.push(rest[i]);
    }
    return out;
  }

  /* 主描述键（按类型）：板卡 function_desc / 驱动 features / 模型·工具·其他 body */
  function primaryDescOf(row) {
    var d = row.details || {};
    if (d.body) return String(d.body);
    if (d.function_desc) return String(d.function_desc);
    if (Array.isArray(d.features) && d.features.length) return d.features.join("；");
    return "";
  }

  /* 卡片 teaser：旧帖 details.summary 优先 → 主描述前 100 字 → 标题兜底；截断补省略号 */
  function teaserOf(row) {
    var d = row.details || {};
    var text = String(d.summary || "").trim();
    if (!text) text = primaryDescOf(row).replace(/\s+/g, " ").trim();
    if (!text) return "";
    if (text.length <= 100) return text;
    return text.slice(0, 100).replace(/[，。、；：,.\s]+$/, "") + "…";
  }

  function exploreHaystack(row) {
    var d = row.details || {};
    var bits = [row.title, row.summary, d.summary, TYPE_LABEL[row.type], (d.tags || []).join(" "),
      primaryDescOf(row), d.main_chip, d.platform, d.language,
      (d.features || []).join(" "), d.repo_url, (row.author && row.author.nickname) || ""];
    return bits.filter(function (x) { return x != null && x !== ""; }).join(" ").toLowerCase();
  }

  function filteredForExplore(p, rows) {
    var list = orderedForExplore(p, rows);
    if (p.cat) list = list.filter(function (r) { return r.type === p.cat; });
    var tokens = String(p.q || "").toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length) {
      list = list.filter(function (r) {
        var hay = exploreHaystack(r);
        return tokens.every(function (t) { return hay.indexOf(t) >= 0; });
      });
    }
    return { list: list, tokens: tokens };
  }

  /* 搜索命中高亮：纯 DOM 组装，不用 innerHTML */
  function highlightInto(node, text, tokens) {
    var s = String(text == null ? "" : text);
    if (!tokens || !tokens.length || !s) { node.appendChild(document.createTextNode(s)); return node; }
    var lower = s.toLowerCase();
    var marks = [];
    tokens.forEach(function (t) {
      var from = 0, at;
      while ((at = lower.indexOf(t, from)) !== -1) { marks.push([at, at + t.length]); from = at + t.length; }
    });
    marks.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var merged = [];
    marks.forEach(function (m) {
      var last = merged[merged.length - 1];
      if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]);
      else merged.push([m[0], m[1]]);
    });
    var pos = 0;
    merged.forEach(function (m) {
      if (m[0] > pos) node.appendChild(document.createTextNode(s.slice(pos, m[0])));
      node.appendChild(el("mark", { class: "hit" }, s.slice(m[0], m[1])));
      pos = m[1];
    });
    if (pos < s.length) node.appendChild(document.createTextNode(s.slice(pos)));
    return node;
  }

  function miniAvatar(nickname) {
    var ch = (nickname || "?").trim().charAt(0).toUpperCase() || "?";
    return el("span", { class: "mini-avatar", "aria-hidden": "true" }, ch);
  }

  /* 探索卡类型徽章：板卡=红系芯片图标，驱动=墨绿系代码图标；叠在封面左上角，省掉一行高度 */
  function feedTypeBadge(type) {
    var label = FEED_TYPE_LABEL[type] || type;
    var ico = type === "other" ? otherGlyphNode(12, 1.6)
      : (type === "tool" ? toolGlyphNode(12) : svgIcon(type === "board" ? "chip" : "code", 12));
    return el("span", { class: "type-chip is-" + type }, [
      ico,
      el("span", null, label)
    ]);
  }

  /* 无封面时的封面锚点：电路走线纹理 + 低透明度分类大图标。
     走线每分类 3 套变体，按 id 哈希确定性选择（同 id 跨渲染稳定，不使用随机数）；
     图标、分色与分类渐变仍只按分类决定。 */
  /* 无封面锚点母题（S66 重设计）：每类 3 套确定性变体，按 id 哈希取模；不用随机数。
     板卡＝平行总线（3 条带 45° jog 的平行线 + 右侧 2×3 焊盘阵）
     驱动＝方波信号（2 周期阶梯方波 + 3 个边沿节点）
     模型＝切片轮廓（3 圈同心圆角矩形 + 左侧 45° 斜线带 + 4 个角节点） */
  var MOTIFS = {
    board: [
      {
        paths: ["M-8 20h66l8 8h102", "M-8 45h54l8 8h114", "M-8 70h70l8 8h98"],
        rects: [[128, 14, 12, 10], [146, 14, 12, 10], [128, 38, 12, 10], [146, 38, 12, 10], [128, 62, 12, 10], [146, 62, 12, 10]],
        dots: []
      },
      {
        paths: ["M-8 20h66l8-8h102", "M-8 45h54l8-8h114", "M-8 70h70l8-8h98"],
        rects: [[120, 14, 12, 10], [138, 14, 12, 10], [120, 38, 12, 10], [138, 38, 12, 10], [120, 62, 12, 10], [138, 62, 12, 10]],
        dots: []
      },
      {
        paths: ["M-8 23h68l8 8h110", "M-8 48h56l8 8h104", "M-8 73h72l8 8h96"],
        rects: [[134, 17, 12, 10], [152, 17, 12, 10], [134, 41, 12, 10], [152, 41, 12, 10], [134, 65, 12, 10], [152, 65, 12, 10]],
        dots: []
      }
    ],
    driver: [
      {
        paths: ["M-8 64h22v-30h32v30h32v-30h32v30h58"],
        rects: [],
        dots: [[14, 34], [78, 34], [110, 64]]
      },
      {
        paths: ["M-8 66h30v-28h32v28h32v-28h32v28h50"],
        rects: [],
        dots: [[22, 38], [86, 38], [118, 66]]
      },
      {
        paths: ["M-8 58h18v-28h40v28h40v-28h40v28h38"],
        rects: [],
        dots: [[10, 30], [90, 30], [130, 58]]
      }
    ],
    tool: [
      {
        paths: [],
        rects: [],
        dots: (function () {
          var out = [];
          for (var r = 0; r < 4; r++) for (var c = 0; c < 6; c++) out.push([16 + c * 24, 15 + r * 20, 1.8]);
          return out;
        })(),
        dotR: 1.8
      },
      {
        paths: [],
        rects: [],
        dots: (function () {
          var out = [];
          for (var r = 0; r < 5; r++) for (var c = 0; c < 8; c++) out.push([8 + c * 20, 10 + r * 18, 1.6]);
          return out;
        })(),
        dotR: 1.6
      },
      {
        paths: [],
        rects: [],
        dots: (function () {
          var out = [];
          for (var r = 0; r < 3; r++) for (var c = 0; c < 5; c++) out.push([20 + c * 28, 22 + r * 24, 2.0]);
          return out;
        })(),
        dotR: 2.0
      }
    ],
    other: [
      {
        paths: [],
        rects: [[14, 18, 10, 10], [44, 52, 8, 8], [78, 26, 12, 12], [112, 60, 8, 8], [138, 20, 10, 10], [96, 64, 6, 6]],
        dots: []
      },
      {
        paths: [],
        rects: [[20, 58, 8, 8], [52, 22, 10, 10], [86, 48, 6, 6], [118, 16, 12, 12], [142, 56, 8, 8], [66, 66, 7, 7], [30, 34, 6, 6]],
        dots: []
      },
      {
        paths: [],
        rects: [[16, 30, 9, 9], [48, 62, 7, 7], [82, 18, 10, 10], [116, 44, 8, 8], [140, 66, 6, 6], [59, 35, 10, 10, "rotate(45 64 40)"]],
        dots: []
      }
    ],
    model: [
      {
        paths: [
          "M34 14h92a8 8 0 0 1 8 8v46a8 8 0 0 1-8 8H34a8 8 0 0 1-8-8V22a8 8 0 0 1 8-8z",
          "M44 24h72a6 6 0 0 1 6 6v30a6 6 0 0 1-6 6H44a6 6 0 0 1-6-6V30a6 6 0 0 1 6-6z",
          "M54 34h52a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H54a4 4 0 0 1-4-4V38a4 4 0 0 1 4-4z",
          "M20 22 8 34", "M20 34 8 46", "M20 46 8 58", "M20 58 8 70"
        ],
        rects: [],
        dots: [[26, 14], [134, 14], [26, 76], [134, 76]]
      },
      {
        paths: [
          "M34 14h92a8 8 0 0 1 8 8v46a8 8 0 0 1-8 8H34a8 8 0 0 1-8-8V22a8 8 0 0 1 8-8z",
          "M44 24h72a6 6 0 0 1 6 6v30a6 6 0 0 1-6 6H44a6 6 0 0 1-6-6V30a6 6 0 0 1 6-6z",
          "M54 34h52a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H54a4 4 0 0 1-4-4V38a4 4 0 0 1 4-4z",
          "M140 22 152 34", "M140 34 152 46", "M140 46 152 58", "M140 58 152 70"
        ],
        rects: [],
        dots: [[26, 14], [134, 14], [26, 76], [134, 76]]
      },
      {
        paths: [
          "M38 18h92a8 8 0 0 1 8 8v42a8 8 0 0 1-8 8H38a8 8 0 0 1-8-8V26a8 8 0 0 1 8-8z",
          "M48 28h72a6 6 0 0 1 6 6v26a6 6 0 0 1-6 6H48a6 6 0 0 1-6-6V34a6 6 0 0 1 6-6z",
          "M58 38h52a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H58a4 4 0 0 1-4-4V42a4 4 0 0 1 4-4z",
          "M22 26 10 38", "M22 38 10 50", "M22 50 10 62", "M22 62 10 74"
        ],
        rects: [],
        dots: [[30, 18], [138, 18], [30, 80], [138, 80]]
      }
    ]
  };

  function traceVariantOf(type, id) {
    var s = String(type || "") + "|" + String(id == null ? "" : id);
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h % 3;
  }

  function mediaTraceSvg(type, variant) {
    var list = MOTIFS[type] || MOTIFS.board;
    var idx = ((variant % list.length) + list.length) % list.length;
    var v = list[idx];
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "anchor-trace");
    svg.setAttribute("viewBox", "0 0 160 90");
    svg.setAttribute("preserveAspectRatio", "xMidYMid slice");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    svg.setAttribute("data-trace", String(idx));
    svg.setAttribute("data-trace-type", type);
    var g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("fill", "none");
    g.setAttribute("stroke", "currentColor");
    g.setAttribute("stroke-width", "1");
    g.setAttribute("stroke-linecap", "round");
    g.setAttribute("stroke-linejoin", "round");
    v.paths.forEach(function (d) {
      var path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      g.appendChild(path);
    });
    (v.rects || []).forEach(function (r) {
      var rect = document.createElementNS(SVG_NS, "rect");
      rect.setAttribute("x", String(r[0]));
      rect.setAttribute("y", String(r[1]));
      rect.setAttribute("width", String(r[2]));
      rect.setAttribute("height", String(r[3]));
      rect.setAttribute("rx", "1.5");
      if (r[4]) rect.setAttribute("transform", String(r[4]));
      g.appendChild(rect);
    });
    v.dots.forEach(function (c) {
      var dot = document.createElementNS(SVG_NS, "circle");
      dot.setAttribute("cx", String(c[0]));
      dot.setAttribute("cy", String(c[1]));
      dot.setAttribute("r", String(c[2] != null ? c[2] : 2.1));
      dot.setAttribute("fill", "currentColor");
      dot.setAttribute("stroke", "none");
      g.appendChild(dot);
    });
    svg.appendChild(g);
    return svg;
  }

  /* 模型 glyph：等轴测立方体 + 两条层线（62px 盒、stroke 2、层线 60% 同色） */
  function toolGlyphNode(size) {
    var px = size || 62;
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "glyph-tool");
    svg.setAttribute("viewBox", "0 0 62 62");
    svg.setAttribute("width", String(px));
    svg.setAttribute("height", String(px));
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    var path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z");
    path.setAttribute("transform", "translate(7 7) scale(2)");
    svg.appendChild(path);
    return svg;
  }

  function otherGlyphNode(size, strokeWidth) {
    var px = size || 62;
    var sw = strokeWidth == null ? 2 : strokeWidth;
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "glyph-other");
    svg.setAttribute("viewBox", "0 0 62 62");
    svg.setAttribute("width", String(px));
    svg.setAttribute("height", String(px));
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", String(sw));
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    ["M8 18H54V26H8Z", "M12 26V50H50V26"].forEach(function (d) {
      var path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    });
    var rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", "25");
    rect.setAttribute("y", "33");
    rect.setAttribute("width", "12");
    rect.setAttribute("height", "5");
    rect.setAttribute("rx", "2.5");
    svg.appendChild(rect);
    return svg;
  }

  function modelGlyphNode() {
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "glyph-model");
    svg.setAttribute("viewBox", "0 0 62 62");
    svg.setAttribute("width", "62");
    svg.setAttribute("height", "62");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    var solid = [
      "M31 8 52 20 31 32 10 20Z",
      "M10 20V42", "M52 20V42", "M31 32V54",
      "M10 42 31 54 52 42"
    ];
    solid.forEach(function (d) {
      var path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    });
    ["M10 28 31 40 52 28", "M10 35 31 47 52 35"].forEach(function (d) {
      var path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", d);
      path.setAttribute("stroke-opacity", "0.6");
      svg.appendChild(path);
    });
    return svg;
  }

  function exploreMediaAnchor(type, id) {
    var glyph;
    if (type === "model") {
      glyph = modelGlyphNode();
    } else if (type === "other") {
      glyph = otherGlyphNode(62, 2);
    } else if (type === "tool") {
      glyph = toolGlyphNode(62);
    } else {
      glyph = svgIcon(type === "board" ? "chip" : "code", 62);
      glyph.setAttribute("stroke-width", "1.15");
    }
    var anchor = el("div", { class: "media-anchor is-" + type }, [mediaTraceSvg(type, traceVariantOf(type, id))]);
    anchor.appendChild(el("span", { class: "anchor-glyph" }, glyph));
    return anchor;
  }

  /* 卡片封面图：details.image_ids[0] 为封面；签名 URL 渲染时取（缓存 90s）。无封面返回 null。 */
  function coverImageNode(row, mediaEl) {
    var ids = row && row.details && Array.isArray(row.details.image_ids) ? row.details.image_ids : [];
    var coverId = ids[0];
    if (!coverId) return null;
    var img = el("img", { class: "feed-cover", alt: "", loading: "lazy" });
    img.addEventListener("load", function () { mediaEl.classList.add("has-cover"); });
    img.addEventListener("error", function () {
      if (img.parentNode) img.parentNode.removeChild(img);
      mediaEl.classList.remove("has-cover");
    });
    imageUrlFor(coverId).then(function (url) {
      if (url) img.src = url; else if (img.parentNode) img.parentNode.removeChild(img);
    });
    return img;
  }

  /* 加载态：与卡片几何一致的骨架卡（封面 16:9 + 两行标题 + meta 行），约 8 张；
     shimmer 在 prefers-reduced-motion 下关闭；容器保留 role=status 与可见性隐藏的加载文案。 */
  function exploreSkeletonCard() {
    var li = el("li", { class: "feed-item is-skeleton", "aria-hidden": "true" });
    li.appendChild(el("div", { class: "feed-media" }));
    var body = el("div", { class: "card-body" });
    body.appendChild(el("div", { class: "sk-title" }, [
      el("span", { class: "sk-bar" }),
      el("span", { class: "sk-bar sk-bar-short" })
    ]));
    li.appendChild(body);
    var foot = el("div", { class: "feed-foot" });
    foot.appendChild(el("span", { class: "sk-bar sk-bar-meta" }));
    li.appendChild(foot);
    return li;
  }
  function exploreSkeleton() {
    var box = el("div", { class: "feed-skeleton", role: "status", "aria-busy": "true", "aria-live": "polite" });
    box.appendChild(el("span", { class: "visually-hidden" }, "正在加载真实内容…"));
    var grid = el("ul", { class: "feed is-skeleton", "aria-hidden": "true" });
    for (var i = 0; i < 8; i++) grid.appendChild(exploreSkeletonCard());
    box.appendChild(grid);
    return box;
  }

  /* 评论数：只取归一后的 comment_count；0 条不渲染 */
  function feedCommentTotal(row) {
    var n = row && row.comment_count;
    return (typeof n === "number" && isFinite(n) && n > 0) ? Math.floor(n) : 0;
  }

  function exploreCardComment(row) {
    var c = feedCommentTotal(row);
    if (!c) return null;
    return el("span", { class: "card-comments" }, [
      svgIcon("message", 12),
      el("span", { class: "visually-hidden" }, "评论"),
      el("span", { class: "comment-n" }, String(c))
    ]);
  }

  function exploreCard(row, tokens, index) {
    var author = row.author || {};
    var nick = author.nickname || "成员";
    var li = el("li", {
      class: "feed-item i" + Math.min(index || 0, 8),
      "data-item": row.id
    });
    var link = el("a", {
      class: "feed-link", href: "#/p/" + encodeURIComponent(row.id),
      "aria-label": row.title + "，查看详情"
    });
    var media = el("div", { class: "feed-media is-" + row.type, "aria-hidden": "true" }, exploreMediaAnchor(row.type, row.id));
    var cover = coverImageNode(row, media);
    if (cover) {
      clear(media);
      media.appendChild(cover);
    }
    link.appendChild(media);
    var body = el("div", { class: "card-body" });
    var title = el("span", { class: "feed-title", title: row.title });
    highlightInto(title, row.title, tokens);
    body.appendChild(title);
    /* teaser：旧帖 details.summary 优先 → 主描述前 100 字 → 无则只显示标题 */
    var teaser = teaserOf(row);
    if (teaser) {
      var teaserNode = el("span", { class: "feed-teaser", title: teaser });
      highlightInto(teaserNode, teaser, tokens);
      body.appendChild(teaserNode);
    }
    link.appendChild(body);
    li.appendChild(link);

    var flags = el("div", { class: "card-flags" }, [feedTypeBadge(row.type)]);
    if (row.is_featured) flags.appendChild(el("span", { class: "feat-mark" }, "精选"));
    li.appendChild(flags);

    var foot = el("div", { class: "feed-foot" });
    if (author.id) {
      foot.appendChild(el("a", {
        class: "author-chip", href: "#/u/" + encodeURIComponent(author.id),
        "aria-label": "查看 " + nick + " 的公开主页"
      }, [miniAvatar(nick), el("span", { class: "foot-author" }, nick)]));
    } else {
      foot.appendChild(el("span", { class: "author-chip" }, [miniAvatar(nick), el("span", { class: "foot-author" }, nick)]));
    }
    if (row.type === "tool") {
      foot.appendChild(el("a", {
        class: "card-primary", href: toolRunUrl(row.id),
        "aria-label": "打开使用：" + row.title
      }, "打开使用"));
    }
    foot.appendChild(el("time", { class: "card-time", datetime: row.published_at || "" }, fmtRelativeDate(row.published_at)));
    var cm = exploreCardComment(row);
    if (cm) foot.appendChild(cm);
    li.appendChild(foot);
    return li;
  }

  function exploreEmptyIcon(name) {
    return svgIcon(name, 30);
  }

  function renderExplore() {
    var p = exploreParams();
    var searchBox = el("div", { class: "search-box", role: "search" });
    searchBox.appendChild(svgIcon("search", 18));
    var searchInput = el("input", {
      id: "search-input", type: "search", placeholder: "搜索作品标题、摘要、标签、作者…",
      "aria-label": "搜索社区成员作品", autocomplete: "off", maxlength: "60", value: p.q
    });
    searchBox.appendChild(searchInput);
    var clearBtn = el("button", { id: "search-clear", type: "button", "aria-label": "清除搜索", hidden: !p.q });
    clearBtn.appendChild(svgIcon("x", 15));
    searchBox.appendChild(clearBtn);
    var kbd = el("kbd", { class: "search-kbd", id: "search-kbd", "aria-hidden": "true", hidden: !!p.q }, "/");
    searchBox.appendChild(kbd);
    var statusEl = el("p", { class: "search-status", id: "search-status", "aria-live": "polite" });
    var statEl = el("p", { class: "explore-stat", id: "explore-stat" });
    var chipsBox = el("div", { class: "filter-group", role: "group", "aria-label": "分类", id: "cat-filters" });
    var shuffleBtn = el("button", { class: "chip", type: "button", id: "shuffle" }, "换一批");
    var viewBox = el("div", { class: "filter-group", id: "view-mode", role: "group", "aria-label": "推荐 / 最新视图" }, [
      el("button", { class: "chip", type: "button", id: "view-recommended", "aria-pressed": p.view === "recommended" ? "true" : "false" }, "推荐"),
      el("button", { class: "chip", type: "button", id: "view-latest", "aria-pressed": p.view === "latest" ? "true" : "false" }, "最新")
    ]);
    var feedEl = el("ul", { class: "feed", id: "feed", "aria-label": "内容流" });
    var emptyEl = el("div", { class: "empty-block", id: "feed-empty", hidden: true });

    var head = el("header", { class: "explore-head" }, [
      el("div", { class: "explore-head-top" }, [
        el("div", { class: "explore-head-text" }, [
          el("p", { class: "eyebrow" }, [el("span", { class: "eyebrow-dot", "aria-hidden": "true" }), "大学生电子创新协会 · 社区"]),
          heading("h1", "成员作品"),
          el("p", { class: "explore-sub" }, ["成员作品与开发记录，按时间浏览；手册、工具、课业与路线索引在", el("a", { class: "explore-sub-link", href: "#/wiki" }, "资源库"), "。"])
        ])
      ]),
      el("div", { class: "explore-search-row" }, [searchBox, statEl]),
      statusEl
    ]);
    var h1 = head.querySelector("h1");
    if (h1) h1.id = "explore-title";

    var filterBar = el("div", { class: "filter-bar" }, [
      el("div", { class: "filter-row" }, [
        chipsBox,
        el("div", { class: "filter-actions" }, [shuffleBtn, viewBox])
      ])
    ]);
    var feedCol = el("div", { class: "feed-col" }, [feedEl, emptyEl]);
    var wrap = el("div", { class: "explore-wrap" }, [head, filterBar, feedCol]);
    viewEl.appendChild(el("section", { class: "view view-in", id: "view-explore" }, el("div", { class: "container" }, wrap)));
    focusHeading();

    function paint(opts) {
      opts = opts || {};
      var cur = exploreParams();
      var data = exploreCache.rows || [];
      var res = filteredForExplore(cur, data);
      var tokens = res.tokens;
      var current = searchInput.value;
      if (current !== cur.q) searchInput.value = cur.q;
      clearBtn.hidden = !cur.q;
      kbd.hidden = !!cur.q;

      clear(chipsBox);
      function chip(label, count, active, onClick, key, ariaLabel) {
        var kids = [label];
        if (count != null) kids.push(el("span", { class: "chip-n" }, String(count)));
        var b = el("button", { class: "chip" + (active ? " is-active" : ""), type: "button", "aria-pressed": active ? "true" : "false", "data-cat": key }, kids);
        if (ariaLabel) b.setAttribute("aria-label", ariaLabel);
        b.addEventListener("click", onClick);
        if (opts.focusChip === key) setTimeout(function () { try { b.focus({ preventScroll: true }); } catch (_) { b.focus(); } }, 0);
        return b;
      }
      /* 作品总数只在右上统计行出现一次；分类计数并入各自的筛选 chip，避免同一句话重复三遍。
         搜索态由状态行给出命中数，统计行让位（不并列两个数字）。 */
      chipsBox.appendChild(chip("全部分类", null, !cur.cat, function () { exploreNav({ cat: "" }, { focusChip: "all" }); }, "all"));
      EXPLORE_TYPES.forEach(function (t) {
        var n = (exploreCache.counts && exploreCache.counts[t]) || 0;
        chipsBox.appendChild(chip(FEED_TYPE_LABEL[t], n, cur.cat === t, function () {
          exploreNav({ cat: cur.cat === t ? "" : t }, { focusChip: cur.cat === t ? "all" : t });
        }, t));
      });
      statEl.textContent = (!cur.q && exploreCache.total) ? exploreCache.total + " 条成员作品" : "";

      var recBtn = document.getElementById("view-recommended");
      var latestBtn = document.getElementById("view-latest");
      if (recBtn) recBtn.setAttribute("aria-pressed", cur.view === "recommended" ? "true" : "false");
      if (latestBtn) latestBtn.setAttribute("aria-pressed", cur.view === "latest" ? "true" : "false");
      /* 「换一批」只对推荐排序有意义；最新模式直接不出现 */
      shuffleBtn.hidden = cur.view === "latest";

      statusEl.textContent = cur.q
        ? (exploreCache.total ? "找到 " + exploreCache.total + " 条与「" + cur.q + "」匹配的成员作品" : "没有与「" + cur.q + "」匹配的成员作品")
        : "";

      clear(feedEl);
      clear(emptyEl);
      feedEl.hidden = false;
      emptyEl.hidden = true;
      if (exploreCache.error) {
        feedEl.hidden = true;
        emptyEl.hidden = false;
        emptyEl.appendChild(errorBox(exploreCache.error, function () { invalidateExplore(); renderExplore(); }));
        return;
      }
      if (!data.length && !cur.q) {
        feedEl.hidden = true;
        emptyEl.hidden = false;
        emptyEl.appendChild(exploreEmptyIcon("inbox"));
        emptyEl.appendChild(el("h2", null, "社区还没有公开的板卡或驱动项目"));
        emptyEl.appendChild(el("p", null, "这里还没有内容。"));
        emptyEl.appendChild(el("a", { class: "btn btn-ghost btn-sm", href: "#/wiki" }, "浏览资源库"));
        return;
      }
      if (!res.list.length) {
        feedEl.hidden = true;
        emptyEl.hidden = false;
        emptyEl.appendChild(exploreEmptyIcon(cur.q ? "search" : "inbox"));
        emptyEl.appendChild(el("h2", null, cur.q ? "没有找到匹配的作品" : "该筛选下暂时没有作品"));
        emptyEl.appendChild(el("p", null, cur.q ? "没有与「" + cur.q + "」匹配的成员作品，换个词试试，或清除搜索浏览全部。" : "换个分类试试，或查看全部作品。"));
        var act = el("button", { class: "btn btn-ghost btn-sm", type: "button" }, cur.q ? "清除搜索" : "查看全部作品");
        act.addEventListener("click", function () {
          if (cur.q) { exploreNav({ q: "" }); try { searchInput.focus(); } catch (_) {} }
          else exploreNav({ cat: "", view: "recommended" });
        });
        emptyEl.appendChild(el("div", { class: "empty-actions btn-row" }, [
          act,
          el("a", { class: "btn btn-ghost btn-sm", href: "#/wiki" }, "浏览资源库")
        ]));
        return;
      }
      feedEl.hidden = false;
      feedEl.dataset.view = cur.view;
      feedEl.dataset.seed = String(exploreSeed);
      res.list.forEach(function (row, i) { feedEl.appendChild(exploreCard(row, tokens, i)); });
      if (exploreCache.hasMore) {
        var moreBox = el("li", { class: "feed-more" });
        var moreBtn = el("button", { class: "btn btn-ghost btn-sm", type: "button" }, "加载更多作品");
        moreBtn.addEventListener("click", function () {
          moreBtn.disabled = true;
          loadMoreExplore(function () { if (explorePaint) explorePaint(); });
        });
        moreBox.appendChild(moreBtn);
        feedEl.appendChild(moreBox);
      }
      if (cur.q) {
        var marks = feedEl.querySelectorAll("mark");
        if (marks.length) { /* 命中高亮由 mark 样式承担 */ }
      }
    }
    explorePaint = paint;

    searchInput.addEventListener("input", function () { exploreNav({ q: searchInput.value }); });
    clearBtn.addEventListener("click", function () { exploreNav({ q: "" }); try { searchInput.focus(); } catch (_) {} });
    document.getElementById("view-recommended").addEventListener("click", function () { if (exploreParams().view !== "recommended") exploreNav({ view: "recommended" }); });
    document.getElementById("view-latest").addEventListener("click", function () { if (exploreParams().view !== "latest") exploreNav({ view: "latest" }); });
    shuffleBtn.addEventListener("click", function () {
      exploreSeed += 1;   /* 只在点击时改变种子；刷新页面回到默认 */
        paint({});
      try { shuffleBtn.focus({ preventScroll: true }); } catch (_) { shuffleBtn.focus(); }
    });

    (async function () {
      var loading = exploreSkeleton();
      feedCol.insertBefore(loading, emptyEl);
      await loadExploreRows();
      if (state.route !== "/explore") return;
      loading.remove();
      paint();
      if (exploreScroll.hash === location.hash) {
        var y = exploreScroll.y;
        exploreScroll = { hash: "", y: 0 };
        setTimeout(function () { window.scrollTo(0, y); }, 0);
      }
    })();
  }

  /* 筛选/排序改变：写 hash（replaceState，不新增历史），再局部重绘 */
  function exploreNav(patch, opts) {
    var p = exploreParams();
    for (var k in patch) { if (hasOwn(patch, k)) p[k] = patch[k]; }
    if (EXPLORE_TYPES.indexOf(p.cat) < 0) p.cat = "";
    var h = exploreHash(p);
    if (location.hash !== h) history.replaceState(null, "", h);
    explorePrevHash = location.hash;
    state.routeParams.cat = p.cat;
    state.routeParams.view = p.view;
    state.routeParams.q = p.q;
    /* S94：关键词/分类变化时先按新查询走服务端（首屏一页），再重绘 */
    if ((exploreCache.key !== exploreKey(p) || !exploreCache.rows) && state.route === "/explore") {
      loadExploreRows(p).then(function () {
        if (explorePaint && state.route === "/explore") explorePaint(opts);
      });
      return;
    }
    if (explorePaint) explorePaint(opts);
  }

  /* 由 renderExplore 注册的当前绘制器（避免整页重绘导致搜索框失焦） */
  var explorePaint = null;

  /* ══════════ 内容空态小部件（06/07/08 开放式引导） ══════════ */
  function emptyBlock(o) {
    var box = el("div", { class: "empty-block" + (o.compact ? " compact" : "") }, [
      o.icon ? svgIcon(o.icon, 30) : null,
      el("h2", null, o.title),
      o.text ? el("p", null, o.text) : null
    ]);
    var actions = o.actions || [];
    if (actions.length) {
      box.appendChild(el("div", { class: "empty-actions btn-row" }, actions));
    }
    return box;
  }

  /* ══════════ 资源库（08 目录式；官方资料只读 ../data/links.js） ══════════ */
  var WIKI_TABS = [
    { key: "all", label: "总览" },
    { key: "routes", label: "学习路线" },
    { key: "docs", label: "器件与手册" },
    { key: "sites", label: "工具与站点" },
    { key: "heritage", label: "课业传承" }
  ];
  var wikiCache = { routes: null, sites: null, error: null, inflight: null };

  function invalidateWiki() {
    wikiCache.routes = null;
    wikiCache.sites = null;
    wikiCache.error = null;
    wikiCache.inflight = null;
    wikiCache.q = null;
    wikiCache.routesCursor = null;
    wikiCache.sitesCursor = null;
    wikiCache.routesMore = false;
    wikiCache.sitesMore = false;
    wikiCache.loadingMore = false;
  }

  function navData() {
    return (window.NAV_DATA && Array.isArray(window.NAV_DATA.categories)) ? window.NAV_DATA : { categories: [] };
  }
  function navCat(id) {
    var cats = navData().categories;
    for (var i = 0; i < cats.length; i++) { if (cats[i] && cats[i].id === id) return cats[i]; }
    return null;
  }
  function navHasContent(it) {
    return !!(it && it.title && (it.url || (Array.isArray(it.pack) && it.pack.length)));
  }
  function navItemsOf(catId) {
    var cat = navCat(catId);
    return ((cat && Array.isArray(cat.items)) ? cat.items : []).filter(navHasContent);
  }
  function resolveOfficialUrl(url) {
    var s = String(url || "").trim();
    if (!s) return s;
    if (/^https?:\/\//i.test(s) || /^\/\//.test(s)) return s;
    if (/^tools\//.test(s)) return "../" + s;
    if (/^\/(?!\/)/.test(s)) return ".." + s;
    return s;
  }
  function navFind(id) {
    var cats = navData().categories;
    for (var i = 0; i < cats.length; i++) {
      var items = (cats[i] && Array.isArray(cats[i].items)) ? cats[i].items : [];
      for (var j = 0; j < items.length; j++) {
        var it = items[j];
        if (!navHasContent(it)) continue;
        if (it.id === id) return { cat: cats[i], item: it, packId: "" };
        var packs = Array.isArray(it.pack) ? it.pack : [];
        for (var k = 0; k < packs.length; k++) {
          if (packs[k] && packs[k].id === id) return { cat: cats[i], item: it, packId: id };
        }
      }
    }
    return null;
  }

  function hostNote(url) {
    var s = String(url || "");
    var m = s.match(/^https?:\/\/([^/?#]+)/i);
    if (m) return m[1];
    if (/^tools\//.test(s)) return "站内工具";
    return "";
  }
  function resourceNote(it) {
    var packs = Array.isArray(it.pack) ? it.pack : [];
    if (packs.length) return packs.length + " 个资料包";
    var bits = [];
    if (it.size) bits.push(String(it.size));
    if (it.format) bits.push(String(it.format));
    if (!bits.length && it.urlLabel === "打开工具") bits.push("网页版");
    return bits.join(" · ");
  }
  function wikiTabIcon(kind) {
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", "16"); svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "1.7");
    svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("aria-hidden", "true");
    function p(d) { var n = document.createElementNS(SVG_NS, "path"); n.setAttribute("d", d); svg.appendChild(n); }
    if (kind === "all") {
      p("M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z");
    } else if (kind === "docs") {
      var r = document.createElementNS(SVG_NS, "rect");
      r.setAttribute("width", "16"); r.setAttribute("height", "18"); r.setAttribute("x", "4"); r.setAttribute("y", "3"); r.setAttribute("rx", "2");
      svg.appendChild(r); p("M8 7h8M8 11h8M8 15h5");
    } else if (kind === "sites") {
      p("M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z");
    } else if (kind === "heritage") {
      p("M4 20h16M6 20V9l6-5 6 5v11M9 20v-6h6v6");
    } else {
      p("M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20");
    }
    return svg;
  }

  function wikiRouteRows() {
    return (wikiCache.routes || []).map(function (row) {
      var d = row.details || {};
      return { kind: "route", id: row.id, title: row.title, summary: row.summary, details: d, author: row.author || {}, time: row.published_at, published_at: row.published_at, updated_at: row.updated_at };
    });
  }
  function wikiMemberSites() {
    return (wikiCache.sites || []).map(function (row) {
      var d = row.details || {};
      return { kind: "member-site", id: row.id, title: row.title, summary: row.summary, details: d, author: row.author || {}, time: row.published_at, published_at: row.published_at, updated_at: row.updated_at };
    });
  }
  function wikiOfficialItems(catId) {
    return navItemsOf(catId).map(function (it) {
      return { kind: "official", cat: catId, item: it, title: it.title, summary: it.summary || "", tags: it.tags || [] };
    });
  }
  function siteKindOf(it) {
    return /^tools\//.test(it.url || "") ? "tool" : "site";
  }
  function haystackOf(r) {
    var bits = [r.title, r.summary];
    if (r.kind === "official") bits.push((r.item.tags || []).join(" "), r.item.source || "", r.item.url || "");
    else {
      bits.push((r.details && r.details.tags || []).join(" "), r.author && r.author.nickname || "");
      if (r.details) bits.push(r.details.main_chip || "", r.details.platform || "", r.details.site_name || "", r.details.why || "");
    }
    return bits.join(" ").toLowerCase();
  }
  function wikiMatch(r, tokens) {
    if (!tokens.length) return true;
    var hay = haystackOf(r);
    return tokens.every(function (t) { return hay.indexOf(t) !== -1; });
  }

  /* S94：资源库成员条目走服务端分页 + 服务端搜索（官方链接仍是本地静态数据，客户端过滤）。 */
  var WIKI_PAGE = 20;
  function loadWikiMembers(q) {
    var key = q || "";
    if (wikiCache.routes && wikiCache.sites && wikiCache.q === key) return Promise.resolve(wikiCache);
    if (wikiCache.inflight && wikiCache.q === key) return wikiCache.inflight;
    wikiCache.q = key;
    wikiCache.inflight = Promise.all([
      Api.listPublishedPage({ type: "route", limit: WIKI_PAGE, q: key || undefined }),
      Api.listPublishedPage({ type: "site", limit: WIKI_PAGE, q: key || undefined })
    ]).then(function (res) {
      wikiCache.inflight = null;
      var bad = res.filter(function (r) { return !r.ok; })[0];
      if (bad) { wikiCache.error = bad.error; return wikiCache; }
      wikiCache.routes = res[0].data.rows;
      wikiCache.sites = res[1].data.rows;
      wikiCache.routesCursor = res[0].data.cursor;
      wikiCache.sitesCursor = res[1].data.cursor;
      wikiCache.routesMore = res[0].data.has_more;
      wikiCache.sitesMore = res[1].data.has_more;
      wikiCache.error = null;
      return wikiCache;
    });
    return wikiCache.inflight;
  }

  function loadMoreWiki(done) {
    if (wikiCache.loadingMore || (!wikiCache.routesMore && !wikiCache.sitesMore)) { if (done) done(); return; }
    wikiCache.loadingMore = true;
    var q = state.routeParams.q || "";
    var jobs = [];
    if (wikiCache.routesMore) {
      jobs.push(Api.listPublishedPage({ type: "route", limit: WIKI_PAGE, q: q || undefined, cursor: wikiCache.routesCursor }).then(function (r) {
        if (r.ok) {
          wikiCache.routes = (wikiCache.routes || []).concat(r.data.rows);
          wikiCache.routesCursor = r.data.cursor;
          wikiCache.routesMore = r.data.has_more;
        }
      }));
    }
    if (wikiCache.sitesMore) {
      jobs.push(Api.listPublishedPage({ type: "site", limit: WIKI_PAGE, q: q || undefined, cursor: wikiCache.sitesCursor }).then(function (r) {
        if (r.ok) {
          wikiCache.sites = (wikiCache.sites || []).concat(r.data.rows);
          wikiCache.sitesCursor = r.data.cursor;
          wikiCache.sitesMore = r.data.has_more;
        }
      }));
    }
    Promise.all(jobs).then(function () { wikiCache.loadingMore = false; if (done) done(); });
  }

  /* 资源库统一行 anatomy：索引 34×34 / 主体 1fr / 侧列 200；
     侧列 ≤3 行（来源标 + 类型 + 动作），作者/更新/评论在左 meta 行。
     official 行整行 a[href="#/k/<id>"]；成员行 article + 标题拉伸链接（作者/动作仍是独立链接）。 */
  function wikiRowType(r) {
    if (r.kind === "route") return "学习路线";
    if (r.kind === "member-site") return "外部站点";
    if (r.kind === "official") {
      if (r.cat === "docs") return "器件手册";
      if (r.cat === "heritage") return "课业传承";
      return siteKindOf(r.item) === "tool" ? "在线工具" : "外部站点";
    }
    return "资料";
  }
  function wikiRow(r, i, tokens) {
    var official = r.kind === "official";
    var memberRoute = r.kind === "route";
    var it = official ? r.item : null;
    var d = official ? {} : (r.details || {});
    var href = official ? "#/k/" + encodeURIComponent(it.id) : "#/p/" + encodeURIComponent(r.id);
    var isTool = official && siteKindOf(it) === "tool";
    var rowClass = "res-row directory-row " + (official ? "is-official " : "is-member ")
      + (memberRoute ? "route-card" : (official && !isTool) ? "site-row resource-row" : "tool-card");
    var row = (official && !isTool)
      ? el("a", { class: rowClass, href: href, "data-row": it.id })
      : el("article", { class: rowClass, "data-row": official ? it.id : r.id });
    row.appendChild(el("span", { class: "res-index" }, el("span", { class: "res-index-n" }, String(i + 1).padStart(2, "0"))));
    var main = el("div", { class: "res-main directory-main" });
    var h3 = el("h3", { class: "res-h" });
    var titleText = official ? it.title : r.title;
    if (official && !isTool) {
      var span = el("span", { class: "res-title" });
      if (tokens && tokens.length) highlightInto(span, titleText, tokens); else span.textContent = titleText;
      h3.appendChild(span);
    } else {
      var a = el("a", { class: "res-title", href: href });
      if (tokens && tokens.length) highlightInto(a, titleText, tokens); else a.textContent = titleText;
      h3.appendChild(a);
    }
    main.appendChild(h3);
    var desc = official ? (it.summary || "") : (r.summary || firstLineOf(d.body) || d.why || "");
    if (desc) {
      var pdesc = el("p", { class: "res-desc" });
      if (tokens && tokens.length) highlightInto(pdesc, desc, tokens); else pdesc.textContent = desc;
      main.appendChild(pdesc);
    }
    var meta = el("div", { class: "res-meta" });
    if (!official) {
      var author = r.author || {};
      if (author.id) {
        meta.appendChild(el("a", { class: "res-author", href: "#/u/" + encodeURIComponent(author.id), "aria-label": "查看作者 " + (author.nickname || "成员") + " 的主页" }, author.nickname || "成员"));
      } else {
        meta.appendChild(el("span", { class: "res-author" }, author.nickname || "成员"));
      }
    }
    if (!official && r.kind === "route") {
      var tagList = Array.isArray(d.tags) ? d.tags : [];
      if (tagList.length) {
        tagList.slice(0, 3).forEach(function (t) { meta.appendChild(el("span", { class: "res-tag" }, String(t))); });
      } else if (d.difficulty) {
        meta.appendChild(el("span", { class: "res-tag" }, DIFF_LABEL[d.difficulty] || d.difficulty));
      }
      if (Array.isArray(d.stages) && d.stages.length) meta.appendChild(el("span", { class: "res-meta-n" }, d.stages.length + " 个阶段"));
      if (d.weeks) meta.appendChild(el("span", { class: "res-meta-n" }, d.weeks + " 周"));
    }
    if (!official) {
      var host = hostNote(d.site_url || d.url || r.url || "");
      if (host) meta.appendChild(el("span", { class: "res-host" }, host));
    }
    var updated = official ? it.updated : (r.updated_at || r.published_at);
    if (updated) {
      meta.appendChild(el("span", { class: "res-updated", title: absDateLabel(updated) }, "更新 · " + fmtRelativeDate(updated)));
    }
    if (!official) {
      var cc = wikiCommentChip(r);
      if (cc) meta.appendChild(cc);
    }
    if (meta.childNodes.length) main.appendChild(meta);
    row.appendChild(main);

    var side = el("div", { class: "res-side directory-side" });
    side.appendChild(el("span", { class: "src-badge " + (official ? "is-official" : "is-member") }, official ? "官方" : "成员"));
    side.appendChild(el("span", { class: "res-type" }, wikiRowType(r)));
    if (official && isTool) {
      var actions = el("div", { class: "res-actions" });
      var toolUrl = it.url ? resolveOfficialUrl(it.url) : "";
      if (toolUrl) {
        var open = el("a", { class: "res-go is-primary", href: toolUrl, target: "_blank", rel: "noopener noreferrer", "aria-label": "打开工具 " + it.title }, "打开工具");
        open.appendChild(svgIcon("ext", 12));
        actions.appendChild(open);
      }
      actions.appendChild(el("a", { class: "res-go is-quiet", href: href, "aria-label": "查看 " + it.title + " 详情" }, "详情"));
      side.appendChild(actions);
    } else if (official) {
      side.appendChild(el("span", { class: "res-go" }, ["打开资料", svgIcon("arrow-right", 13)]));
    } else {
      var go = el("a", { class: "res-go", href: href }, memberRoute ? "查看路线" : "查看详情");
      go.appendChild(svgIcon("arrow-right", 13));
      side.appendChild(go);
    }
    row.appendChild(side);
    return row;
  }

  function wikiRowsFor(tab) {
    if (tab === "all") {
      return wikiRouteRows().concat(wikiOfficialItems("docs"), wikiOfficialItems("tools").concat(wikiMemberSites()), wikiOfficialItems("heritage"));
    }
    if (tab === "routes") return wikiRouteRows();
    if (tab === "docs") return wikiOfficialItems("docs");
    if (tab === "heritage") return wikiOfficialItems("heritage");
    return wikiOfficialItems("tools").concat(wikiMemberSites());
  }
  function wikiRenderRow(r, i, tokens) { return wikiRow(r, i, tokens); }
  /* 资源库行评论数：0 条不渲染（避免「0 条评论」占位） */
  function wikiCommentChip(r) {
    var n = r && r.comment_count;
    var c = (typeof n === "number" && isFinite(n) && n > 0) ? Math.floor(n) : 0;
    if (!c) return null;
    return el("span", { class: "comment-count" }, c + " 条评论");
  }
  function wikiTabLabel(tab) {
    var t = WIKI_TABS.filter(function (x) { return x.key === tab; })[0];
    return t ? t.label : "资源库";
  }

  /* 资源库加载骨架：与行 anatomy 同几何（索引盒 + 标题/概览条 + 侧列条），reduced-motion 关闭 shimmer */
  function wikiSkeleton() {
    var box = el("div", { class: "wiki-skeleton", role: "status", "aria-busy": "true", "aria-live": "polite" });
    box.appendChild(el("span", { class: "visually-hidden" }, "正在加载资源库…"));
    var list = el("div", { class: "res-list is-skeleton", "aria-hidden": "true" });
    for (var i = 0; i < 8; i++) {
      var row = el("div", { class: "res-row directory-row is-skeleton" });
      row.appendChild(el("span", { class: "sk-bar res-index-sk" }));
      var main = el("div", { class: "res-main directory-main" });
      main.appendChild(el("span", { class: "sk-bar sk-title-bar" }));
      main.appendChild(el("span", { class: "sk-bar sk-desc-bar" }));
      row.appendChild(main);
      var side = el("div", { class: "res-side directory-side" });
      side.appendChild(el("span", { class: "sk-bar sk-side-bar" }));
      row.appendChild(side);
      list.appendChild(row);
    }
    box.appendChild(list);
    return box;
  }

  async function renderWiki() {
    var q = state.routeParams.q || "";
    var TAB_KEYS = WIKI_TABS.map(function (t) { return t.key; });
    var tab = TAB_KEYS.indexOf(state.routeParams.tab || "") >= 0 ? state.routeParams.tab : "all";
    var src = (state.routeParams.src === "official" || state.routeParams.src === "member") ? state.routeParams.src : "";
    var tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
    var panel = el("div", { class: "wiki-panel", id: "wiki-panel", role: "tabpanel" });
    var kindBox = el("div", { class: "filter-group", role: "group", "aria-labelledby": "kind-label", id: "kind-filters" });
    var siteFilters = el("div", { class: "filter-bar", id: "site-filters", hidden: true }, [
      el("div", { class: "filter-row" }, [
        el("span", { class: "filter-label", id: "kind-label" }, "类型"),
        kindBox
      ])
    ]);
    var srcBox = el("div", { class: "filter-group", role: "group", "aria-labelledby": "src-label", id: "src-filters-group" });
    var srcFilters = el("div", { class: "filter-bar", id: "src-filters", hidden: true }, [
      el("div", { class: "filter-row" }, [
        el("span", { class: "filter-label", id: "src-label" }, "来源"),
        srcBox
      ])
    ]);
    var tabsBox = el("nav", { class: "wiki-dir-nav", role: "tablist", "aria-label": "资源分类", id: "wiki-tabs" });
    var tabButtons = {};
    WIKI_TABS.forEach(function (t) {
      var b = el("button", {
        class: "wiki-tab wiki-dir-item", role: "tab", id: "wiki-tab-" + t.key,
        "data-tab": t.key, type: "button", "aria-controls": "wiki-panel",
        "aria-label": t.label + "，0 条"
      }, [
        wikiTabIcon(t.key),
        el("span", null, t.label),
        el("span", { class: "tab-n", id: "wiki-count-" + t.key, "aria-hidden": "true" }, "0")
      ]);
      b.addEventListener("click", function () { wikiGo(t.key, ""); });
      tabButtons[t.key] = b;
      tabsBox.appendChild(b);
    });
    var dir = el("aside", { class: "wiki-dir page-card", id: "wiki-dir", "aria-label": "资源目录" }, [
      el("p", { class: "wiki-dir-kicker" }, "资源目录"),
      tabsBox,
      el("div", { class: "wiki-dir-filters" }, [siteFilters, srcFilters])
    ]);

    var searchBox = el("div", { class: "search-box", role: "search" });
    searchBox.appendChild(svgIcon("search", 18));
    var searchInput = el("input", {
      id: "wiki-search", type: "search", placeholder: "搜索路线、手册、工具、课业资料或作者…",
      "aria-label": "搜索整个资源库", autocomplete: "off", maxlength: "60", value: q
    });
    searchBox.appendChild(searchInput);
    var clearBtn = el("button", { id: "wiki-search-clear", type: "button", "aria-label": "清除搜索", hidden: !q });
    clearBtn.appendChild(svgIcon("x", 15));
    searchBox.appendChild(clearBtn);
    var kbd = el("kbd", { class: "search-kbd", id: "wiki-search-kbd", "aria-hidden": "true", hidden: !!q }, "/");
    searchBox.appendChild(kbd);
    var main = el("div", { class: "wiki-main page-card" }, [searchBox, panel]);
    var layout = el("div", { class: "wiki-layout" }, [dir, main]);
    var h1 = heading("h1", "资源库");
    h1.id = "wiki-title";
    var wrap = el("div", { class: "wiki-wrap" }, [
      el("header", { class: "wiki-head" }, [
        h1,
        el("p", { class: "wiki-sub" }, "官方资料全文，成员路线与好站按索引呈现；个人内容在成员主页维护。")
      ]),
      layout
    ]);
    viewEl.appendChild(el("section", { class: "view view-in", id: "view-wiki" }, el("div", { class: "container" }, wrap)));
    focusHeading();

    var siteKind = "";
    function updateCounts() {
      var counts = {
        all: wikiRouteRows().length + wikiOfficialItems("docs").length + wikiOfficialItems("tools").length + wikiMemberSites().length + wikiOfficialItems("heritage").length,
        routes: wikiRouteRows().length,
        docs: wikiOfficialItems("docs").length,
        sites: wikiOfficialItems("tools").length + wikiMemberSites().length,
        heritage: wikiOfficialItems("heritage").length
      };
      WIKI_TABS.forEach(function (t) {
        var n = document.getElementById("wiki-count-" + t.key);
        if (n) n.textContent = String(counts[t.key] || 0);
        var b = tabButtons[t.key];
        if (b) b.setAttribute("aria-label", t.label + "，" + (counts[t.key] || 0) + " 条");
      });
    }

    function setTabState(cur) {
      WIKI_TABS.forEach(function (t) {
        var b = tabButtons[t.key];
        b.setAttribute("aria-selected", cur === t.key ? "true" : "false");
        b.tabIndex = cur === t.key ? 0 : -1;
      });
      panel.setAttribute("aria-labelledby", "wiki-tab-" + cur);
    }

    /* tablist 键盘：Arrow/Home/End 移动焦点（roving tabindex），Enter/Space 激活并清除搜索 */
    tabsBox.addEventListener("keydown", function (ev) {
      var keys = WIKI_TABS.map(function (t) { return t.key; });
      /* 以「当前焦点所在 tab」为基准移动（手动激活模式下焦点可能已离开选中 tab） */
      var focused = document.activeElement && document.activeElement.getAttribute ? document.activeElement : null;
      var focusKey = focused && focused.classList && focused.classList.contains("wiki-tab") ? focused.getAttribute("data-tab") : "";
      var idx = keys.indexOf(focusKey);
      if (idx < 0) idx = keys.indexOf(tab);
      if (idx < 0) idx = 0;
      var next = -1;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") next = (idx + 1) % keys.length;
      else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") next = (idx - 1 + keys.length) % keys.length;
      else if (ev.key === "Home") next = 0;
      else if (ev.key === "End") next = keys.length - 1;
      else return;
      ev.preventDefault();
      var nextKey = keys[next];
      WIKI_TABS.forEach(function (t) { tabButtons[t.key].tabIndex = t.key === nextKey ? 0 : -1; });
      try { tabButtons[nextKey].focus(); } catch (_) { tabButtons[nextKey].focus(); }
    });

    function renderKindChips() {
      clear(kindBox);
      var tools = wikiOfficialItems("tools");
      var memberSites = wikiMemberSites();
      var toolCount = tools.filter(function (r) { return siteKindOf(r.item) === "tool"; }).length;
      var siteCount = tools.length - toolCount + memberSites.length;
      function chip(label, n, active, onClick) {
        var b = el("button", { class: "chip" + (active ? " is-active" : ""), type: "button", "aria-pressed": active ? "true" : "false" }, [
          label, el("span", { class: "chip-n" }, String(n))
        ]);
        b.addEventListener("click", onClick);
        return b;
      }
      kindBox.appendChild(chip("全部类型", toolCount + siteCount, !siteKind, function () { siteKind = ""; paint(); }));
      kindBox.appendChild(chip("在线工具", toolCount, siteKind === "tool", function () { siteKind = siteKind === "tool" ? "" : "tool"; paint(); }));
      kindBox.appendChild(chip("外部站点", siteCount, siteKind === "site", function () { siteKind = siteKind === "site" ? "" : "site"; paint(); }));
    }

    function renderSrcChips() {
      clear(srcBox);
      var officialCount = wikiOfficialItems("tools").length;
      var memberCount = wikiMemberSites().length;
      function chip(label, n, val) {
        var b = el("button", { class: "chip" + (src === val ? " is-active" : ""), type: "button", "aria-pressed": src === val ? "true" : "false" }, [
          label, el("span", { class: "chip-n" }, String(n))
        ]);
        b.addEventListener("click", function () { wikiGo(tab, null, src === val && val ? "" : val); });
        return b;
      }
      srcBox.appendChild(chip("全部来源", officialCount + memberCount, ""));
      srcBox.appendChild(chip("官方", officialCount, "official"));
      srcBox.appendChild(chip("成员", memberCount, "member"));
    }

    function wikiMoreRow() {
      var box = el("div", { class: "btn-row load-more-row" });
      var b = el("button", { class: "btn btn-ghost btn-sm", type: "button" }, "加载更多资料");
      b.addEventListener("click", function () { b.disabled = true; loadMoreWiki(paint); });
      box.appendChild(b);
      return box;
    }
    function renderList() {
      var rows = wikiRowsFor(tab).filter(function (r) { return wikiMatch(r, tokens); });
      if (tab === "sites" && siteKind) {
        rows = rows.filter(function (r) {
          if (r.kind === "member-site") return siteKind === "site";
          return siteKindOf(r.item) === siteKind;
        });
      }
      if (tab === "sites" && src) {
        rows = rows.filter(function (r) { return src === "member" ? r.kind === "member-site" : r.kind === "official"; });
      }
      clear(panel);
      if (q) {
        var groups = 0;
        function group(title, key, list) {
          if (!list.length) return;
          groups++;
          var sec = el("section", { class: "global-group" });
          var h = el("h2", { class: "global-head" }, title + " ");
          h.appendChild(el("span", { class: "global-n" }, String(list.length)));
          sec.appendChild(h);
          var box = el("div", { class: "res-list " + (key === "routes" ? "route-grid" : (key === "sites" ? "tool-grid" : "resource-list")) });
          list.forEach(function (r, i) { box.appendChild(wikiRenderRow(r, i, tokens)); });
          sec.appendChild(box);
          panel.appendChild(sec);
        }
        var routes = wikiRouteRows().filter(function (r) { return wikiMatch(r, tokens); });
        var docs = wikiOfficialItems("docs").filter(function (r) { return wikiMatch(r, tokens); });
        var sites = wikiOfficialItems("tools").concat(wikiMemberSites()).filter(function (r) { return wikiMatch(r, tokens); });
        var heritage = wikiOfficialItems("heritage").filter(function (r) { return wikiMatch(r, tokens); });
        group("学习路线", "routes", routes);
        group("器件与手册", "docs", docs);
        group("工具与站点", "sites", sites);
        group("课业传承", "heritage", heritage);
        if ((wikiCache.routesMore || wikiCache.sitesMore) && groups) panel.appendChild(wikiMoreRow());
        if (!groups) {
          panel.appendChild(emptyBlock({
            icon: "search", title: "没有找到匹配内容",
            text: "换个关键词，或清除搜索返回分类浏览。",
            actions: [
              el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { wikiGo(tab, ""); } }, "清除搜索"),
              el("a", { class: "btn btn-ghost btn-sm", href: "#/explore" }, "去作品页")
            ]
          }));
        }
        return;
      }
      if (!rows.length) {
        panel.appendChild(emptyBlock({
          icon: "inbox", title: tab === "routes" ? "还没有成员分享的学习路线" : "这一分类暂时没有资料",
          text: "条目来自官方资料与成员分享，不编造内容。",
          actions: [
            el("button", { class: "btn btn-ghost btn-sm", type: "button", onclick: function () { wikiGo("all", ""); } }, "查看总览"),
            el("a", { class: "btn btn-ghost btn-sm", href: "#/explore" }, "去作品页")
          ]
        }));
        return;
      }
      var list = el("div", { class: "res-list " + (tab === "routes" ? "route-grid" : (tab === "sites" ? "tool-grid" : "resource-list")) });
      rows.forEach(function (r, i) { list.appendChild(wikiRenderRow(r, i, tokens)); });
      panel.appendChild(list);
      if (wikiCache.routesMore || wikiCache.sitesMore) panel.appendChild(wikiMoreRow());
    }

    function paint() {
      updateCounts();
      setTabState(tab);
      if (searchInput.value !== q) searchInput.value = q;
      clearBtn.hidden = !q;
      kbd.hidden = !!q;
      siteFilters.hidden = !!q || tab !== "sites";
      srcFilters.hidden = !!q || tab !== "sites";
      if (!siteFilters.hidden) renderKindChips();
      if (!srcFilters.hidden) renderSrcChips();
      renderList();
    }
    wikiPaint = paint;

    function wikiGo(nextTab, nextQ, nextSrc) {
      var qChanged = nextQ != null && nextQ !== q;
      var parts = [];
      if (nextTab && nextTab !== "all") parts.push("tab=" + encodeURIComponent(nextTab));
      var nq = nextQ == null ? q : nextQ;
      if (nq) parts.push("q=" + encodeURIComponent(nq));
      var nsrc = nextSrc === undefined ? src : nextSrc;
      if (nsrc) parts.push("src=" + encodeURIComponent(nsrc));
      var h = "#/wiki" + (parts.length ? "?" + parts.join("&") : "");
      if (location.hash !== h) history.replaceState(null, "", h);
      tab = nextTab || "all";
      q = nq;
      src = nsrc;
      tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
      state.routeParams.tab = tab;
      state.routeParams.q = q;
      state.routeParams.src = src;
      if (nextQ == null) window.scrollTo({ top: 0, behavior: "instant" });
      /* 关键词变化 → 成员条目重新走服务端搜索（官方链接仍本地过滤） */
      if (qChanged) {
        loadWikiMembers(q).then(function () {
          if (state.route === "/wiki") { if (!wikiCache.error) paint(); }
        });
        return;
      }
      paint();
    }
    searchInput.addEventListener("input", function () { wikiGo(tab, searchInput.value); });
    clearBtn.addEventListener("click", function () { wikiGo(tab, ""); try { searchInput.focus(); } catch (_) {} });

    panel.appendChild(wikiSkeleton());
    await loadWikiMembers(q);
    if (state.route !== "/wiki") return;
    paint();
    if (wikiCache.error) {
      clear(panel);
      panel.appendChild(errorBox(wikiCache.error, function () { wikiCache.routes = null; wikiCache.sites = null; wikiCache.error = null; renderWiki(); }));
    }
  }
  var wikiPaint = null;

  function renderWikiDoc() {
    var id = state.routeParams.id || "";
    var found = navFind(id);
    var container = el("div", { class: "container" });
    var tabKey = found ? (found.cat && found.cat.id === "tools" ? "sites" : (found.cat && found.cat.id) || "docs") : "docs";
    var backHref = "#/wiki" + (tabKey !== "routes" ? "?tab=" + tabKey : "");
    var top = el("div", { class: "detail-top" }, [
      (function () {
        var a = el("a", { class: "back-link", id: "resource-back-link", href: backHref }, "返回资源库");
        a.insertBefore(svgIcon("arrow-left", 15), a.firstChild);
        return a;
      })()
    ]);
    container.appendChild(top);

    if (!found) {
      container.appendChild(emptyBlock({
        icon: "inbox", title: "没有找到这份资料",
        text: "链接可能已失效，或该条目不在根站 data/links.js 中。",
        actions: [el("a", { class: "btn btn-ghost btn-sm", href: "#/wiki" }, "返回资源库")]
      }));
      viewEl.appendChild(container);
      focusHeading();
      return;
    }

    var it = found.item;
    var catLabel = (found.cat && found.cat.name) || "协会资料";
    var packs = Array.isArray(it.pack) ? it.pack : [];
    var article = el("article", { class: "detail-article page-card" });
    var head = el("header");
    head.appendChild(el("p", { class: "dc-kicker" }, "KNOWLEDGE / " + catLabel));
    var flags = el("div", { class: "dc-flags" }, [el("span", { class: "src-badge" }, "协会资料")]);
    head.appendChild(flags);
    head.appendChild(heading("h1", it.title));
    if (it.summary) head.appendChild(el("p", { class: "dc-summary" }, it.summary));
    var metaLine = [];
    if (it.source) metaLine.push(it.source);
    if (it.updated) metaLine.push("更新 " + it.updated);
    if (it.size || it.format) metaLine.push([it.size, it.format].filter(Boolean).join(" · "));
    if (metaLine.length) head.appendChild(el("p", { class: "dc-meta-line" }, metaLine.join(" · ")));
    if (Array.isArray(it.tags) && it.tags.length) {
      head.appendChild(el("ul", { class: "dc-tags" }, it.tags.map(function (t) { return el("li", null, String(t)); })));
    }
    article.appendChild(head);

    var info = el("section", { class: "dc-section" }, [el("h3", null, "资料信息")]);
    var meta = el("div", { class: "dc-meta-list" });
    function metaRow(label, value) {
      var row = el("div");
      row.appendChild(el("i", null, label));
      row.appendChild(el("b", null, value));
      return row;
    }
    meta.appendChild(metaRow("分类", catLabel));
    if (it.source) meta.appendChild(metaRow("来源", it.source));
    if (it.size || it.format) meta.appendChild(metaRow("文件", [it.size, it.format].filter(Boolean).join(" · ")));
    if (it.updated) meta.appendChild(metaRow("更新", it.updated));
    if (packs.length) meta.appendChild(metaRow("资料包", packs.length + " 个"));
    info.appendChild(meta);
    article.appendChild(info);

    if (packs.length) {
      var packSec = el("section", { class: "dc-section" }, [el("h3", null, "资料包 · " + packs.length + " 个")]);
      var packList = el("div", { class: "pack-list" });
      packs.forEach(function (p) {
        var row = el("a", { class: "pack-row" + (p.id === found.packId ? " is-target" : ""), href: p.url, target: "_blank", rel: "noopener noreferrer" });
        var body = el("div", { class: "pack-body" });
        var title = el("div", { class: "pack-title" }, [svgIcon("download", 14), p.title || "资料包"]);
        body.appendChild(title);
        if (p.summary) body.appendChild(el("p", { class: "pack-summary" }, p.summary));
        row.appendChild(body);
        var bits = [p.size, p.format].filter(Boolean).join(" · ");
        if (bits) row.appendChild(el("span", { class: "pack-dl" }, bits));
        else row.appendChild(el("span", { class: "pack-dl" }, "下载"));
        packList.appendChild(row);
      });
      packSec.appendChild(packList);
      packSec.appendChild(el("p", { class: "resource-note" }, "官方资料直接读取根站 data/links.js（只读），社区不复制快照、不改内容。"));
      article.appendChild(packSec);
    }

    if (it.extractCode) article.appendChild(el("p", { class: "resource-note" }, "提取码：" + it.extractCode));
    if (it.allUrl) {
      article.appendChild(el("div", { class: "dc-section" }, [
        el("a", { class: "btn btn-ghost btn-sm", href: it.allUrl, target: "_blank", rel: "noopener noreferrer" }, "查看全部资料包")
      ]));
    }

    var rail = el("aside", { class: "detail-rail", "aria-label": "资料链接与信息" });
    var railCard = el("div", { class: "rail-card" });
    railCard.appendChild(el("p", { class: "rail-kicker" }, "资料链接"));
    if (it.url) {
      var primary = el("a", {
        class: "btn btn-primary btn-block", href: resolveOfficialUrl(it.url), target: "_blank", rel: "noopener noreferrer", id: "resource-primary"
      }, it.urlLabel || "资料下载");
      primary.appendChild(svgIcon("ext", 14));
      railCard.appendChild(primary);
    }
    if (it.allUrl) {
      railCard.appendChild(el("a", { class: "btn btn-ghost btn-block", href: it.allUrl, target: "_blank", rel: "noopener noreferrer" }, "全部资料包"));
    }
    railCard.appendChild(el("p", { class: "rail-note" }, it.url ? "链接直接来自根站 data/links.js，由协会维护。" : "该条目没有单独的外链，请使用资料包下载。"));
    var railMeta = el("div", { class: "rail-meta" });
    railMeta.appendChild(metaRow("分类", catLabel));
    if (it.source) railMeta.appendChild(metaRow("来源", it.source));
    if (it.updated) railMeta.appendChild(metaRow("更新", it.updated));
    railCard.appendChild(railMeta);
    var copy = el("button", { class: "copy-link", type: "button", id: "resource-copy-link" }, "复制本页链接");
    copy.insertBefore(svgIcon("copy", 14), copy.firstChild);
    copy.addEventListener("click", function () {
      var text = location.href;
      function done() {
        copy.lastChild.textContent = "已复制";
        copy.classList.add("is-done");
        setTimeout(function () { copy.lastChild.textContent = "复制本页链接"; copy.classList.remove("is-done"); }, 2400);
      }
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, function () { copy.lastChild.textContent = "复制失败，请手动复制地址栏"; });
      else copy.lastChild.textContent = "复制失败，请手动复制地址栏";
    });
    railCard.appendChild(copy);
    rail.appendChild(railCard);

    var cols = el("div", { class: "detail-cols is-08" }, [article, rail]);
    container.appendChild(cols);
    var bottom = el("div", { class: "detail-bottom" });
    var back2 = el("a", { class: "back-link", href: backHref }, "返回资源库");
    back2.insertBefore(svgIcon("arrow-left", 15), back2.firstChild);
    bottom.appendChild(back2);
    container.appendChild(bottom);
    viewEl.appendChild(container);
    if (found.packId) {
      /* 资料包深链：#/k/<item>#<pack> 渲染后定位到 .is-target（reduced-motion 直接跳） */
      var target = container.querySelector(".pack-row.is-target");
      if (target) {
        var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        setTimeout(function () {
          try { target.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" }); }
          catch (_) { try { target.scrollIntoView(); } catch (__) {} }
        }, 0);
      }
    }
    focusHeading();
  }

  /* ══════════ 视图：内容详情 + 评论（07 详情 / 08 路线详情） ══════════ */
  function detailBackHref(type) {
    /* 成员详情返回资源库时带来源 tab，回去仍停在原板块 */
    if (type === "route") return "#/wiki?tab=routes";
    if (type === "site") return "#/wiki?tab=sites";
    return "#/explore";
  }
  function detailBackLabel(type) {
    return (type === "route" || type === "site") ? "返回资源库" : "返回作品页";
  }
  function metaRowNode(label, value) {
    var row = el("div");
    row.appendChild(el("i", null, label));
    var b = el("b");
    b.appendChild(document.createTextNode(value));
    row.appendChild(b);
    return row;
  }

  function renderTypeDetail(article, post) {
    var d = post.details || {};
    if (post.type === "board") {
      if (d.function_desc) {
        var s1 = el("section", { class: "dc-section" }, [el("h3", null, "功能描述"), el("p", { class: "plain-value" }, d.function_desc)]);
        article.appendChild(s1);
      }
      var params = el("div", { class: "dc-meta" });
      if (d.main_chip) params.appendChild(metaRowNode("主控芯片", d.main_chip));
      if (d.board_size) params.appendChild(metaRowNode("板卡尺寸", d.board_size));
      if (params.childNodes.length) {
        article.appendChild(el("section", { class: "dc-section" }, [el("h3", null, "板卡参数"), params]));
      }
      if (d.design_notes) {
        article.appendChild(el("section", { class: "dc-section" }, [el("h3", null, "设计说明"), el("p", { class: "plain-value" }, d.design_notes)]));
      }
    } else if (post.type === "driver") {
      var info = el("div", { class: "dc-meta" });
      if (d.platform) info.appendChild(metaRowNode("平台", d.platform));
      if (d.language) info.appendChild(metaRowNode("语言", d.language));
      article.appendChild(el("section", { class: "dc-section" }, [el("h3", null, "驱动信息"), info]));
      if (Array.isArray(d.features) && d.features.length) {
        var fl = el("ul", { class: "feature-list" }, d.features.map(function (f) { return el("li", null, String(f)); }));
        article.appendChild(el("section", { class: "dc-section" }, [el("h3", null, "特性"), fl]));
      }
      if (d.build_note) {
        article.appendChild(el("section", { class: "dc-section" }, [el("h3", null, "构建说明"), el("p", { class: "plain-value" }, d.build_note)]));
      }
    } else if (post.type === "route") {
      if (d.body) {
        article.appendChild(el("section", { class: "dc-section" }, [
          el("h3", null, "正文"),
          el("p", { class: "route-body" }, String(d.body))
        ]));
      }
      var overview = el("div", { class: "dc-meta" });
      if (d.difficulty) overview.appendChild(metaRowNode("难度", DIFF_LABEL[d.difficulty] || d.difficulty));
      if (Array.isArray(d.stages) && d.stages.length) overview.appendChild(metaRowNode("阶段", d.stages.length + " 个"));
      if (d.weeks) overview.appendChild(metaRowNode("预计", d.weeks + " 周"));
      if (d.prereq) overview.appendChild(metaRowNode("前置", d.prereq));
      if (overview.childNodes.length) {
        article.appendChild(el("section", { class: "dc-section route-structure" }, [el("h3", null, "可选结构"), overview]));
      }
      if (Array.isArray(d.stages) && d.stages.length) {
        var blocks = el("div", { class: "stage-blocks" });
        d.stages.forEach(function (stage, i) {
          var block = el("div", { class: "stage-block", id: "stage-" + (i + 1) });
          block.appendChild(el("span", { class: "stage-n" }, String(i + 1)));
          block.appendChild(el("h4", null, "阶段 " + (i + 1)));
          var field = el("div", { class: "stage-field" });
          field.appendChild(el("i", null, "目标与内容"));
          field.appendChild(el("p", null, String(stage)));
          block.appendChild(field);
          blocks.appendChild(block);
        });
        article.appendChild(el("section", { class: "dc-section" }, [el("h3", null, "学习阶段"), blocks]));
      }
      if (Array.isArray(d.resource_urls) && d.resource_urls.length) {
        var links = el("ul", { class: "feature-list" }, d.resource_urls.map(function (u) {
          var li = el("li");
          if (isHttps(u)) li.appendChild(safeLink(u, u));
          else li.appendChild(document.createTextNode(String(u)));
          return li;
        }));
        article.appendChild(el("section", { class: "dc-section" }, [el("h3", null, "参考链接"), links]));
      }
    } else if (post.type === "tool") {
      if (d.body) {
        article.appendChild(el("section", { class: "dc-section" }, [
          el("h3", null, "正文"),
          el("p", { class: "route-body" }, String(d.body))
        ]));
      }
      article.appendChild(el("p", { class: "tool-open-row" }, el("a", {
        class: "btn btn-primary", href: toolRunUrl(post.id)
      }, "打开工具")));
    } else if (post.type === "other") {
      if (d.body) {
        article.appendChild(el("section", { class: "dc-section" }, [
          el("h3", null, "正文"),
          el("p", { class: "route-body" }, String(d.body))
        ]));
      }
      if (Array.isArray(d.resource_urls) && d.resource_urls.length) {
        var oLinks = el("ul", { class: "feature-list" }, d.resource_urls.map(function (u) {
          var li = el("li");
          if (isHttps(u)) li.appendChild(safeLink(u, u));
          else li.appendChild(document.createTextNode(String(u)));
          return li;
        }));
        article.appendChild(el("section", { class: "dc-section" }, [el("h3", null, "参考链接"), oLinks]));
      }
    } else if (post.type === "model") {
      if (d.body) {
        article.appendChild(el("section", { class: "dc-section" }, [
          el("h3", null, "正文"),
          el("p", { class: "route-body" }, String(d.body))
        ]));
      }
      if (Array.isArray(d.resource_urls) && d.resource_urls.length) {
        var mLinks = el("ul", { class: "feature-list" }, d.resource_urls.map(function (u) {
          var li = el("li");
          if (isHttps(u)) li.appendChild(safeLink(u, u));
          else li.appendChild(document.createTextNode(String(u)));
          return li;
        }));
        article.appendChild(el("section", { class: "dc-section" }, [el("h3", null, "参考链接"), mLinks]));
      }
    } else if (post.type === "site") {
      var siteMeta = el("div", { class: "dc-meta" });
      if (d.site_name) siteMeta.appendChild(metaRowNode("站点", d.site_name));
      if (d.site_url) {
        var siteRow = el("div");
        siteRow.appendChild(el("i", null, "网址"));
        var sb = el("b");
        if (isHttps(d.site_url)) sb.appendChild(safeLink(d.site_url, d.site_url));
        else sb.appendChild(document.createTextNode(String(d.site_url)));
        siteRow.appendChild(sb);
        siteMeta.appendChild(siteRow);
      }
      if (siteMeta.childNodes.length) {
        article.appendChild(el("section", { class: "dc-section" }, [el("h3", null, "网站资料"), siteMeta]));
      }
      if (d.why) {
        article.appendChild(el("section", { class: "dc-section" }, [el("h3", null, "推荐理由"), el("p", { class: "plain-value" }, d.why)]));
      }
    }
    return d;
  }

  function detailPrimaryUrl(post) {
    var d = post.details || {};
    if (post.type === "site") return d.site_url || "";
    if (post.type === "route") return (Array.isArray(d.resource_urls) && d.resource_urls[0]) || "";
    return d.repo_url || "";
  }
  function detailPrimaryLabel(post) {
    if (post.type === "site") return "访问网站";
    if (post.type === "route") return "打开参考链接";
    return "打开仓库";
  }

  /* 工具深链 #/tool/<id>：跳到独立运行页 tool-run.html（作用域 CSP 在那里放宽内联） */
  function toolRunUrl(postId) {
    return "tool-run.html?post=" + encodeURIComponent(postId) + "&v=86";
  }

  function redirectToToolRun() {
    var id = state.routeParams.toolId || "";
    if (!id) { location.replace("tool-run.html"); return; }
    location.replace(toolRunUrl(id));
  }

  async function renderPost() {
    var id = state.routeParams.id;
    var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在加载内容…"]);
    appendChildren(viewEl, [el("section", { class: "view view-in", id: "view-detail" }, el("div", { class: "container" }, loadSlot))]);
    focusHeading();

    var postP = Api.getPost(id);
    var comP = Api.listComments(id);
    var myP = state.session ? Api.getMyProfile() : Promise.resolve({ ok: true, data: null });
    var pr = await postP;
    if (state.route !== "/p" || state.routeParams.id !== id) return;
    if (!pr.ok) {
      clear(viewEl);
      viewEl.appendChild(el("section", { class: "view view-in", id: "view-detail" }, el("div", { class: "container" }, errorBox(pr.error, function () { onRoute(); }))));
      return;
    }
    var post = pr.data;
    if (!post) {
      clear(viewEl);
      var nfContainer = el("section", { class: "view view-in", id: "view-detail" }, el("div", { class: "container" }));
      nfContainer.appendChild(el("div", { class: "detail-top" }, [
        (function () {
          var a = el("a", { class: "back-link", href: "#/explore" }, "返回作品页");
          a.insertBefore(svgIcon("arrow-left", 15), a.firstChild);
          return a;
        })()
      ]));
      nfContainer.appendChild(emptyBlock({
        icon: "inbox", title: "没有找到这条内容",
        text: "内容不存在或不可见（可能为草稿/被隐藏，或作者未获批）。",
        actions: [el("a", { class: "btn btn-ghost btn-sm", href: "#/explore" }, "返回作品页")]
      }));
      viewEl.appendChild(nfContainer);
      focusHeading();
      return;
    }
    var cr = await comP;
    var my = await myP;
    var myProfile = my.ok ? my.data : null;
    var canComment = !!(myProfile && myProfile.status === "approved" && post.status === "published");
    var isAdmin = isAdminHint();
    var comments = (cr.ok && Array.isArray(cr.data)) ? cr.data : [];
    var author = post.author || {};
    var authorNick = author.nickname || "成员";
    var backHref = detailBackHref(post.type);
    var backLabel = detailBackLabel(post.type);
    var typeLabel = TYPE_LABEL[post.type] || post.type;

    clear(viewEl);
    var container = el("div", { class: "container" });
    var top = el("div", { class: "detail-top" });
    var back = el("a", { class: "back-link", id: "back-link", href: backHref }, backLabel);
    back.insertBefore(svgIcon("arrow-left", 15), back.firstChild);
    top.appendChild(back);
    top.appendChild(el("span", { class: "detail-crumb" }, (post.type === "route" || post.type === "site" ? "资源库 / " : "作品 / ") + typeLabel));
    container.appendChild(top);

    var cols = el("div", { class: "detail-cols" + ((post.type === "route" || post.type === "site") ? " is-08" : "") });
    var article = el("article", { class: "detail-article page-card" });
    var rail = el("aside", { class: "detail-rail", "aria-label": "操作与信息" });

    var head = el("header");
    head.appendChild(el("p", { class: "dc-kicker is-" + post.type }, "MEMBER / " + String(post.type).toUpperCase() + " · " + typeLabel));
    var flags = el("div", { class: "dc-flags" }, [el("span", { class: "src-badge is-member" }, "成员分享")]);
    var statusCls = post.status === "published" ? "badge badge-approved" : (post.status === "draft" ? "badge badge-pending" : "badge badge-disabled");
    flags.appendChild(el("span", { class: statusCls }, POST_STATUS_LABEL[post.status] || post.status));
    if (post.is_featured) flags.appendChild(el("span", { class: "type-chip" }, "精选"));
    if (post.published_at) flags.appendChild(el("span", { class: "flag-note" }, "发布于 " + fmtDate(post.published_at)));
    head.appendChild(flags);
    var h1 = heading("h1", post.title);
    h1.id = "detail-title";
    head.appendChild(h1);
    if (post.summary) head.appendChild(el("p", { class: "dc-summary" }, post.summary));
    var tags = (post.details && Array.isArray(post.details.tags)) ? post.details.tags : [];
    if (tags.length) {
      head.appendChild(el("ul", { class: "dc-tags" }, tags.map(function (t) { return el("li", null, String(t)); })));
    }
    article.appendChild(head);

    var authorRow = el("div", { class: "author-row" });
    authorRow.appendChild(avatarNode(author.avatar_attachment_id, "avatar", authorNick));
    var authorMain = el("div", { class: "author-main" });
    var authorName = el("div", { class: "author-name" });
    if (author.id) authorName.appendChild(el("a", { href: "#/u/" + encodeURIComponent(author.id) }, authorNick));
    else authorName.appendChild(document.createTextNode(authorNick));
    authorName.appendChild(el("span", { class: "approved-chip" }, "已获批"));
    authorMain.appendChild(authorName);
    authorMain.appendChild(el("div", { class: "author-sub" }, "成员 · " + (post.published_at ? "发布于 " + fmtDate(post.published_at) : "尚未发布")));
    authorRow.appendChild(authorMain);
    if (author.id) {
      var home = el("a", { class: "btn-quiet author-home", href: "#/u/" + encodeURIComponent(author.id), "aria-label": "查看 " + authorNick + " 的公开主页" }, "查看主页");
      home.insertBefore(svgIcon("home", 14), home.firstChild);
      authorRow.appendChild(home);
    }
    if (state.user && post.author_id === state.user.id) {
      /* 作者本人编辑入口：整页编辑（不再走 80vh 弹窗） */
      authorRow.appendChild(el("a", { class: "btn-quiet author-edit", href: "#/me/edit/" + encodeURIComponent(post.id), "aria-label": "编辑本内容" }, "编辑"));
    }
    article.appendChild(authorRow);

    renderTypeDetail(article, post);

    /* 附件：只展示 ready 的 post_file；元数据来自 RLS 过滤后的显式列。
     * 下载走点击时签名（匿名限流 20 次/小时/IP，因此不预加载）。 */
    var readyAttachments = (Array.isArray(post.attachments) ? post.attachments : []).filter(function (a) {
      return a && a.kind === "post_file" && a.status === "ready";
    });
    var imageIds = post.details && Array.isArray(post.details.image_ids) ? post.details.image_ids : [];
    var gallery = postGallery(imageIds, post.title);
    if (gallery) article.appendChild(gallery);

    if (readyAttachments.length) {
      article.appendChild(el("section", { class: "dc-section", id: "attachments" }, [
        el("h3", null, "附件（" + readyAttachments.length + "）"),
        attachmentReadonlyList(readyAttachments, { postType: post.type, postId: post.id }),
        el("p", { class: "attach-hint" }, "附件由成员上传，请自行判断来源与安全性；下载链接 2 分钟内有效。")
      ]));
    }

    var risk = el("div", { class: "risk-note" });
    risk.appendChild(svgIcon("info", 16));
    var riskText = el("div");
    riskText.appendChild(el("b", null, "成员内容由作者自行发布，无发布前审核。"));
    riskText.appendChild(document.createTextNode("请自行判断适用性与文件安全；管理员可事后隐藏违规内容。被精选也不代表官方验证。"));
    risk.appendChild(riskText);
    article.appendChild(risk);

    /* ── 评论（真实数据；提交沿用 comment-create） ── */
    var commentsSec = el("section", { class: "comments", id: "comments" });
    var commentsHead = el("div", { class: "comments-head" }, [svgIcon("message", 17), el("h3", null, "评论")]);
    var commentsCount = el("span", { class: "comments-count" });
    commentsHead.appendChild(commentsCount);
    commentsSec.appendChild(commentsHead);
    var commentsList = el("div", { class: "comments-list" });
    commentsSec.appendChild(commentsList);

    function commentRow(c) {
      var ca = c.author || {};
      var cNick = ca.nickname || "成员";
      var mine = !!(state.user && c.author_id === state.user.id);
      var row = el("div", { class: "comment", "data-comment-id": c.id });
      row.appendChild(el("span", { class: "avatar", "aria-hidden": "true" }, cNick.trim().charAt(0).toUpperCase() || "·"));
      var main = el("div", { class: "comment-main" });
      var name = el("div", { class: "comment-name" });
      if (ca.id) name.appendChild(el("a", { href: "#/u/" + encodeURIComponent(ca.id) }, cNick));
      else name.appendChild(document.createTextNode(cNick));
      name.appendChild(el("span", { class: "flag-note" }, fmtDate(c.created_at)));
      var actions = [];
      if (mine) {
        var del = el("button", { class: "btn btn-ghost btn-sm", type: "button" }, "删除");
        del.addEventListener("click", function () { deleteComment(c); });
        actions.push(del);
      }
      if (isAdmin) {
        var hideBtn = el("button", { class: "btn btn-ghost btn-sm", type: "button" }, "隐藏");
        hideBtn.addEventListener("click", function () {
          openModerateDialog("comment", c.id, "hide", "隐藏该评论", function () {
            comments = comments.filter(function (x) { return x.id !== c.id; });
            paintComments();
          });
        });
        actions.push(hideBtn);
      }
      if (actions.length) name.appendChild(el("span", { class: "comment-actions" }, actions));
      main.appendChild(name);
      main.appendChild(el("p", { class: "comment-body" }, c.body));
      row.appendChild(main);
      return row;
    }
    function paintComments() {
      clear(commentsList);
      commentsCount.textContent = comments.length ? comments.length + " 条" : "暂无";
      if (!comments.length) {
        commentsList.appendChild(el("p", { class: "comments-empty" }, "还没有评论。"));
        return;
      }
      comments.forEach(function (c) { commentsList.appendChild(commentRow(c)); });
    }
    async function deleteComment(c) {
      var r = await Api.deleteMyComment(c.id);
      if (r.ok) { comments = comments.filter(function (x) { return x.id !== c.id; }); paintComments(); toast("评论已删除"); }
      else if (!maybeHandleAuthError(r.error)) toast(Api.friendly(r.error));
    }
    paintComments();
    article.appendChild(commentsSec);

    /* 评论输入：获批成员可发；未登录/未获批给出真实引导 */
    if (canComment) {
      var composer = el("div", { class: "composer" });
      var label = el("label", { for: "cm-body" }, "发表评论");
      composer.appendChild(label);
      var ta = el("textarea", { id: "cm-body", maxlength: "2000", placeholder: "友善交流，自行判断内容安全性…", required: true });
      composer.appendChild(ta);
      var errSlot = el("div");
      composer.appendChild(errSlot);
      var submit = el("button", { class: "btn btn-primary btn-sm", type: "submit" }, "发布评论");
      var foot = el("div", { class: "composer-foot" }, [
  
        submit
      ]);
      composer.appendChild(foot);
      var form = el("form", { novalidate: true }, [composer]);
      form.addEventListener("submit", async function (ev) {
        ev.preventDefault();
        clear(errSlot);
        var text = ta.value.trim();
        if (!text || text.length > 2000) { toast("评论需 1–2000 字。"); ta.focus(); return; }
        if (text.indexOf("<") !== -1 || text.indexOf(">") !== -1) { toast("评论不能包含 < 或 >。"); ta.focus(); return; }
        submit.disabled = true; submit.textContent = "发布中…";
        var r = await Api.commentCreate(post.id, text);
        submit.disabled = false; submit.textContent = "发布评论";
        if (r.ok) {
          comments.push({ id: r.data.comment.id, body: text, created_at: r.data.comment.created_at, author_id: state.user.id, author: { id: state.user.id, nickname: myProfile.nickname } });
          invalidateExplore();
          paintComments();
          ta.value = "";
          toast("评论已发布");
        } else if (!maybeHandleAuthError(r.error)) {
          errSlot.appendChild(errorBox(r.error));
        }
      });
      article.appendChild(form);
    } else {
      var loginLine = el("div", { class: "composer-login" }, [
        el("span", null, state.session ? "获批成员才能发表评论。" : "登录并获批后可发表评论。"),
        el("a", { class: "btn-quiet", href: state.session ? "#/status" : "#/login" }, state.session ? "查看我的状态" : "登录 / 注册")
      ]);
      article.appendChild(loginLine);
    }

    /* 右栏：真实链接 / 复制 / 元信息 / 管理员事后操作 */
    var railCard = el("div", { class: "rail-card" });
    railCard.appendChild(el("p", { class: "rail-kicker" }, "操作"));
    var primaryUrl = detailPrimaryUrl(post);
    if (primaryUrl && isHttps(primaryUrl)) {
      var primary = el("a", { class: "btn btn-primary btn-block", id: "rail-primary", href: primaryUrl, target: "_blank", rel: "noopener noreferrer" }, detailPrimaryLabel(post));
      primary.appendChild(svgIcon("ext", 14));
      railCard.appendChild(primary);
    } else if (readyAttachments.length) {
      railCard.appendChild(el("p", { class: "rail-note" }, "附件 " + readyAttachments.length + " 个，见正文下方「附件」。"));
    } else {
      railCard.appendChild(el("p", { class: "rail-note" }, "本条内容没有外部链接或附件。"));
    }
    var copy = el("button", { class: "copy-link", type: "button", id: "copy-link" }, "复制本页链接");
    copy.insertBefore(svgIcon("copy", 14), copy.firstChild);
    copy.addEventListener("click", function () {
      function done() {
        copy.lastChild.textContent = "已复制";
        copy.classList.add("is-done");
        setTimeout(function () { copy.lastChild.textContent = "复制本页链接"; copy.classList.remove("is-done"); }, 2400);
      }
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(location.href).then(done, function () { copy.lastChild.textContent = "复制失败，请手动复制地址栏"; });
      else copy.lastChild.textContent = "复制失败，请手动复制地址栏";
    });
    railCard.appendChild(copy);

    var railMeta = el("div", { class: "rail-meta" });
    railMeta.appendChild(metaRowNode("类型", typeLabel));
    railMeta.appendChild(metaRowNode("状态", POST_STATUS_LABEL[post.status] || post.status));
    if (post.published_at) railMeta.appendChild(metaRowNode("发布", fmtDate(post.published_at)));
    if (post.is_featured) railMeta.appendChild(metaRowNode("推荐", "社区精选"));
    if (readyAttachments.length) railMeta.appendChild(metaRowNode("附件", readyAttachments.length + " 个"));
    railCard.appendChild(railMeta);

    if (isAdmin && post.status === "published") {
      var adminRow = el("div", { class: "admin-row", id: "admin-row" });
      adminRow.appendChild(el("p", { class: "rail-kicker" }, "ADMIN / 事后管理"));
      var acts = el("div", { class: "admin-actions" });
      var hidePost = el("button", { class: "btn-quiet", type: "button" }, "隐藏");
      hidePost.insertBefore(svgIcon("eye-off", 13), hidePost.firstChild);
      hidePost.addEventListener("click", function () {
        openModerateDialog("post", post.id, "hide", "隐藏该内容", function () { toast("已隐藏"); navigate("/explore"); });
      });
      acts.appendChild(hidePost);
      var feat = el("button", { class: "btn-quiet", type: "button" }, post.is_featured ? "取消精选" : "设为精选");
      feat.insertBefore(svgIcon("star", 13), feat.firstChild);
      feat.addEventListener("click", function () {
        openModerateDialog("post", post.id, post.is_featured ? "unfeature" : "feature", post.is_featured ? "取消精选" : "设为社区精选", function () { renderPost(); });
      });
      acts.appendChild(feat);
      adminRow.appendChild(acts);
      adminRow.appendChild(el("p", { class: "admin-hint" }, "不做发布前审核；隐藏/精选均为事后操作，原因与动作写入审计。"));
      railCard.appendChild(adminRow);
    }

    rail.appendChild(railCard);
    cols.appendChild(article);
    cols.appendChild(rail);
    container.appendChild(cols);

    var bottom = el("div", { class: "detail-bottom" });
    var back2 = el("a", { class: "back-link", href: backHref }, backLabel);
    back2.insertBefore(svgIcon("arrow-left", 15), back2.firstChild);
    bottom.appendChild(back2);
    container.appendChild(bottom);
    viewEl.appendChild(el("section", { class: "view view-in", id: "view-detail" }, container));

    var detailTitle = document.getElementById("detail-title");
    if (detailTitle) { detailTitle.tabIndex = -1; detailTitle.focus({ preventScroll: true }); }
    document.title = "电创导航 · " + post.title;
  }

  /* 申请表单卡（未获批用户从 #/me 进入） */
  /* ══════════ 视图：成员公开主页（08 开放头部 + 目录页） ══════════ */
  /* 公开主页（契约 prototype-integration P1）：只渲染 profiles 公开列 + published 帖；
   * 不读 profile_private，不显示真名/学号/邮箱；无字段就整块不渲染，不用占位填充。 */
  function memberAvatar(nickname) {
    var ch = (nickname || "?").trim().charAt(0).toUpperCase() || "?";
    return el("span", { class: "member-avatar", "aria-hidden": "true" }, ch);
  }
  function profileMetaRow(label, value) {
    var div = el("div");
    div.appendChild(el("i", null, label));
    div.appendChild(el("b", null, value));
    return div;
  }

  /* 主页行内动作（owner）：确认弹窗保留；成功后整页重取数据 */
  function ownerPublish(p) {
    openConfirmDialog({
      title: "发布内容", okLabel: "确认发布",
      body: [el("p", null, "发布后「" + p.title + "」立即公开，无预审；管理员可事后隐藏。")],
      onRun: function () { return Api.postMutation(p.id, "publish"); },
      onSuccess: function () { invalidateExplore(); invalidateWiki(); toast("已发布，内容已公开"); onRoute(); },
      onConflict: function () { onRoute(); }
    });
  }

  function ownerWithdraw(p) {
    openConfirmDialog({
      title: "撤回内容", okLabel: "确认撤回", okClass: "btn-danger",
      body: [el("p", null, "撤回后「" + p.title + "」回到草稿并取消精选，不再公开。")],
      onRun: function () { return Api.postMutation(p.id, "withdraw"); },
      onSuccess: function () { invalidateExplore(); invalidateWiki(); toast("已撤回为草稿"); onRoute(); },
      onConflict: function () { onRoute(); }
    });
  }

  function ownerDelete(p) {
    openConfirmDialog({
      title: "删除", okLabel: "删除", okClass: "btn-danger",
      body: [el("p", null, "确定删除「" + p.title + "」？删除后不可恢复。")],
      onRun: function () { return Api.callFunction("post-delete", { post_id: p.id }); },
      onSuccess: function () { invalidateExplore(); invalidateWiki(); toast("已删除"); onRoute(); }
    });
  }

  async function renderUser() {
    var id = state.routeParams.id;
    var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在加载成员主页…"]);
    appendChildren(viewEl, [el("section", { class: "view view-in", id: "view-profile" }, el("div", { class: "container" }, loadSlot))]);
    focusHeading();
    var profP = Api.getPublicProfile(id);
    var pr = await profP;
    if (state.route !== "/u" || state.routeParams.id !== id) return;
    if (!pr.ok) {
      clear(viewEl);
      viewEl.appendChild(el("section", { class: "view view-in", id: "view-profile" }, el("div", { class: "container" }, errorBox(pr.error, function () { onRoute(); }))));
      return;
    }
    var p = pr.data;
    var ownAccount = !!(state.user && state.user.id === id);
    if (!p || p.status !== "approved") {
      /* 统一不可用：不区分不存在/未获批/已停用，也不透露他人状态；仅本人多一条自查入口。 */
      clear(viewEl);
      var nfWrap = el("div", { class: "container" });
      var nfCard = el("div", { class: "page-card profile-header-card" });
      nfCard.appendChild(emptyBlock({
        icon: "inbox", title: "该成员主页不可访问",
        text: "可能不存在，或该账号当前未公开。公开主页只展示已获批成员主动公开的资料。",
        actions: [el("a", { class: "btn btn-ghost btn-sm", href: "#/explore" }, "浏览公开内容")]
      }));
      if (ownAccount) {
        nfCard.appendChild(el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost btn-sm", href: "#/status" }, "我的状态")));
      }
      nfWrap.appendChild(nfCard);
      viewEl.appendChild(el("section", { class: "view view-in", id: "view-profile" }, nfWrap));
      return;
    }
    /* S94：服务端分页 + 服务端计数 —— 首屏只取第一页，计数走 RPC 矩阵，与总条数无关。 */
    var workTypes = ["board", "driver", "model", "tool", "other"];
    var worksP = ownAccount
      ? Api.listMyPostsPage({ limit: 30, types: workTypes })
      : Api.listPublishedPage({ authorId: id, limit: 20, types: workTypes });
    var routesP = ownAccount
      ? Api.listMyPostsPage({ limit: 10, types: ["route"] })
      : Api.listPublishedPage({ authorId: id, limit: 10, types: ["route"] });
    var sitesP = ownAccount
      ? Api.listMyPostsPage({ limit: 10, types: ["site"] })
      : Api.listPublishedPage({ authorId: id, limit: 10, types: ["site"] });
    var countsP = ownAccount ? Api.myPostCounts() : Api.publishedTypeCounts({ authorId: id });
    var fetched = await Promise.all([worksP, routesP, sitesP, countsP]);
    if (state.route !== "/u" || state.routeParams.id !== id) return;
    var worksR = fetched[0], routesR = fetched[1], sitesR = fetched[2], countsR = fetched[3];
    var workRows = worksR.ok ? worksR.data.rows : [];
    var routeRows = routesR.ok ? routesR.data.rows : [];
    var siteRows = sitesR.ok ? sitesR.data.rows : [];
    var pageState = {
      works: { cursor: worksR.ok ? worksR.data.cursor : null, hasMore: worksR.ok ? worksR.data.has_more : false, loading: false },
      routes: { cursor: routesR.ok ? routesR.data.cursor : null, hasMore: routesR.ok ? routesR.data.has_more : false, loading: false },
      sites: { cursor: sitesR.ok ? sitesR.data.cursor : null, hasMore: sitesR.ok ? sitesR.data.has_more : false, loading: false }
    };
    /* 服务端计数：owner 为 [status][type] 矩阵；公开为 {type: n}（S91 口径：状态∩类型，全部=Σ类型） */
    var serverCounts = { owner: ownAccount, byStatus: {}, byType: {} };
    if (countsR.ok) {
      if (ownAccount) {
        (Array.isArray(countsR.data) ? countsR.data : []).forEach(function (row) {
          if (!row || !row.status || !row.type) return;
          if (!serverCounts.byStatus[row.status]) serverCounts.byStatus[row.status] = {};
          serverCounts.byStatus[row.status][row.type] = Number(row.n) || 0;
        });
      } else {
        serverCounts.byType = countsR.data || {};
      }
    }
    if (ownAccount) state.myPosts = workRows.concat(routeRows, siteRows);
    var nick = (p.nickname && String(p.nickname).trim()) || "成员";
    /* ── 数据模型（S91）：主行 6 类型只统计「作品」5 类；路线/站点进资源分享面板 ── */
    var WORK_TYPES = ["board", "driver", "model", "tool", "other"];
    var TAB_TYPES = {
      boards: ["board"], drivers: ["driver"], models: ["model"], tools: ["tool"], others: ["other"]
    };
    var STATUS_KEYS = ["published", "draft", "hidden"];
    var MAIN_TAB_KEYS = ["all", "boards", "drivers", "models", "tools", "others"];
    var TABS = [
      { key: "all", label: "全部" },
      { key: "boards", label: "板卡" },
      { key: "drivers", label: "驱动" },
      { key: "models", label: "模型" },
      { key: "tools", label: "工具" },
      { key: "others", label: "其他" }
    ];
    function isWorkType(t) { return WORK_TYPES.indexOf(t) >= 0; }
    function byUpdatedDesc(a, b) {
      return String(b.updated_at || b.published_at || "").localeCompare(String(a.updated_at || a.published_at || ""));
    }
    /* 公开视角 = 公开列表（已发布）；owner = 本人全量，按状态分组（行来自服务端分页） */
    var publishedWorks = [], draftWorks = [], hiddenWorks = [], shareRoutes = [], shareSites = [];
    function rebuildLists() {
      publishedWorks = (ownAccount
        ? workRows.filter(function (x) { return x.status === "published"; })
        : workRows.slice())
        .filter(function (x) { return isWorkType(x.type); }).slice().sort(byUpdatedDesc);
      draftWorks = ownAccount
        ? workRows.filter(function (x) { return x.status === "draft" && isWorkType(x.type); }).slice().sort(byUpdatedDesc) : [];
      hiddenWorks = ownAccount
        ? workRows.filter(function (x) { return x.status === "hidden" && isWorkType(x.type); }).slice().sort(byUpdatedDesc) : [];
      shareRoutes = routeRows.slice().sort(byUpdatedDesc);
      shareSites = siteRows.slice().sort(byUpdatedDesc);
    }
    rebuildLists();
    function statusWorks(status) {
      if (!ownAccount) return publishedWorks;
      return status === "draft" ? draftWorks : status === "hidden" ? hiddenWorks : publishedWorks;
    }
    function tabTypes(key) { return key === "all" ? WORK_TYPES : (TAB_TYPES[key] || []); }
    /* 计数：服务端矩阵（状态 ∩ 类型；「全部」= Σ 五个类型），与已加载行数无关 */
    function countFor(key, status) {
      var types = tabTypes(key);
      var total = 0;
      types.forEach(function (t) {
        total += ownAccount
          ? (((serverCounts.byStatus[status] || {})[t]) || 0)
          : (serverCounts.byType[t] || 0);
      });
      return total;
    }
    /* 当前面板的行仍按已加载页过滤（分页推进由「加载更多」负责） */
    function listFor(key, status) {
      var types = tabTypes(key);
      return statusWorks(status).filter(function (x) { return types.indexOf(x.type) >= 0; });
    }
    /* 旧深链：works→boards；drafts→all+草稿状态（owner）；routes/sites→定位资源分享面板 */
    var wantedTab = state.routeParams.tab || "";
    var wantedStatus = state.routeParams.status || "";
    var focusShare = false;
    if (wantedTab === "works") wantedTab = "boards";
    if (wantedTab === "drafts") { wantedTab = "all"; if (ownAccount) wantedStatus = "draft"; }
    if (wantedTab === "routes" || wantedTab === "sites") { wantedTab = "all"; focusShare = true; }
    if (MAIN_TAB_KEYS.indexOf(wantedTab) < 0) wantedTab = "all";
    if (!ownAccount || STATUS_KEYS.indexOf(wantedStatus) < 0) wantedStatus = "published";
    var curTab = wantedTab;
    var curStatus = wantedStatus;

    clear(viewEl);
    var container = el("div", { class: "container" });
    var wrap = el("div", { class: "profile-wrap" });
    var headerCard = el("div", { class: "page-card profile-header-card" });

    var head = el("header", { class: "member-head" });
    var topRow = el("div", { class: "member-top" });
    var idBox = el("div", { class: "member-id" });
    idBox.appendChild(avatarNode(p.avatar_attachment_id, "member-avatar", nick));
    var main = el("div", { class: "member-main" });
    /* 身份行：昵称 + 徽章（独立节点，gap 8），读屏不连读 */
    var nameRow = el("div", { class: "member-name-row" });
    var name = heading("h1", nick);
    name.className = "member-name";
    name.id = "profile-title";
    nameRow.appendChild(name);
    nameRow.appendChild(el("span", {
      class: "member-badge" + (ownAccount ? " is-owner" : "")
    }, ownAccount ? "已获批" : "成员"));
    main.appendChild(nameRow);
    if (p.bio) main.appendChild(el("p", { class: "member-bio" }, String(p.bio)));
    /* meta 单行：方向 · 加入年 · 作品主页（owner 与公开同口径，有 homepage_url 才渲染） */
    var metaBits = [];
    if (p.direction) metaBits.push(el("span", { class: "member-meta-item is-direction" }, String(p.direction)));
    var joined = p.created_at ? String(p.created_at).slice(0, 4) : "";
    if (joined) metaBits.push(el("span", { class: "member-meta-item member-joined" }, joined + " 年加入"));
    if (p.homepage_url) {
      if (isHttps(p.homepage_url)) {
        var hpLink = safeLink(p.homepage_url, "作品主页");
        hpLink.className = "member-meta-item member-meta-link";
        hpLink.id = "member-site";
        metaBits.push(hpLink);
      } else {
        metaBits.push(el("span", { class: "member-meta-item is-disabled" }, "作品主页不可用"));
      }
    }
    if (metaBits.length) {
      var metaRow = el("div", { class: "member-meta", id: "member-meta" });
      metaBits.forEach(function (node, i) {
        if (i) metaRow.appendChild(el("span", { class: "member-meta-sep", "aria-hidden": "true" }, "·"));
        metaRow.appendChild(node);
      });
      main.appendChild(metaRow);
    }
    idBox.appendChild(main);
    topRow.appendChild(idBox);

    /* 身份行右端唯一主操作（owner）；公开视角无操作按钮 */
    var aside = el("div", { class: "member-aside", id: "member-aside" });
    if (ownAccount) {
      aside.appendChild(el("button", { class: "btn btn-ghost btn-sm", type: "button", id: "owner-edit", onclick: openProfileDialog }, "编辑资料"));
    }
    if (aside.childNodes.length) topRow.appendChild(aside);
    head.appendChild(topRow);

    /* 统计带：作品 / 草稿（owner）/ 已用空间（owner，读取失败降级「暂不可用」） */
    var stats = el("div", { class: "member-stats", id: "member-stats" });
    function statCell(key, label, value, extraCls) {
      return el("div", { class: "member-stat" + (extraCls ? " " + extraCls : ""), "data-stat": key }, [
        el("span", { class: "member-stat-n" + (key === "quota" ? "" : ""), id: key === "quota" ? "owner-quota-n" : null }, String(value)),
        el("span", { class: "member-stat-l" }, label)
      ]);
    }
    stats.appendChild(statCell("works", "作品", publishedWorks.length));
    if (ownAccount) {
      stats.appendChild(statCell("drafts", "草稿", draftWorks.length));
      stats.appendChild(el("div", { class: "member-stat", "data-stat": "quota", id: "owner-quota" }, [
        el("span", { class: "member-stat-n is-loading", id: "owner-quota-n", "aria-live": "polite" }, "读取中…"),
        el("span", { class: "member-stat-l" }, "已用空间")
      ]));
      Api.getMyQuota().then(function (r) {
        var n = document.getElementById("owner-quota-n");
        if (!n) return;
        n.classList.remove("is-loading");
        if (r.ok && r.data) {
          n.textContent = fmtBytes(r.data.used);
          n.title = "已用空间 " + fmtBytes(r.data.used) + " / " + fmtBytes(r.data.limit);
        } else {
          n.textContent = "暂不可用";
          n.classList.add("is-fallback");
        }
      });
    }
    head.appendChild(stats);
    headerCard.appendChild(head);
    wrap.appendChild(headerCard);

    /* ── 主行 6 类型（溢出 >8 时收进「更多」）+ owner 专属状态 segmented ── */
    var MAX_VISIBLE_TABS = 8;
    var visibleTabs = TABS.length > MAX_VISIBLE_TABS ? TABS.slice(0, MAX_VISIBLE_TABS - 1) : TABS;
    var overflowTabs = TABS.length > MAX_VISIBLE_TABS ? TABS.slice(MAX_VISIBLE_TABS - 1) : [];
    var tabsRow = el("div", { class: "profile-tabs-row", id: "profile-tabs-row" });
    var tablist = el("div", { class: "profile-tabs", role: "tablist", "aria-label": "成员作品类型" });
    var panel = el("div", { class: "profile-panel", id: "profile-panel", role: "tabpanel" });
    var buttons = {};
    var countNodes = {};
    function tabButton(t, inMenu) {
      var b = el("button", {
        class: "profile-tab", type: "button", role: inMenu ? "menuitemradio" : "tab",
        id: inMenu ? "profile-tab-menu-" + t.key : "profile-tab-" + t.key,
        "data-tab": t.key
      }, t.label);
      if (!inMenu) b.setAttribute("aria-controls", "profile-panel");
      var n = el("span", { class: "tab-n" }, "0");
      b.appendChild(n);
      countNodes[t.key] = n;
      b.addEventListener("click", function () {
        selectTab(t.key);
        /* 「更多」里的项选完收起菜单并把焦点还给触发按钮 */
        if (inMenu && moreMenu && moreBtn) {
          moreMenu.hidden = true;
          moreBtn.setAttribute("aria-expanded", "false");
          moreBtn.focus();
        }
      });
      return b;
    }
    visibleTabs.forEach(function (t) { buttons[t.key] = tabButton(t, false); tablist.appendChild(buttons[t.key]); });
    var moreBtn = null, moreMenu = null, moreWrap = null;
    if (overflowTabs.length) {
      /* priority+：前 7 个常显，尾部收进「更多」；选中项被折叠时按钮高亮并显示其名称 */
      moreWrap = el("div", { class: "tabs-more", id: "tabs-more" });
      moreBtn = el("button", {
        class: "profile-tab tabs-more-btn", type: "button", id: "tabs-more-btn",
        "aria-haspopup": "menu", "aria-expanded": "false"
      }, "更多");
      moreMenu = el("div", { class: "tabs-more-menu", role: "menu", id: "tabs-more-menu", hidden: true });
      overflowTabs.forEach(function (t) { moreMenu.appendChild(tabButton(t, true)); });
      moreBtn.addEventListener("click", function () {
        var open = moreMenu.hidden;
        moreMenu.hidden = !open;
        moreBtn.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) { var first = moreMenu.querySelector('[role="menuitemradio"]'); if (first) first.focus(); }
      });
      moreWrap.appendChild(moreBtn);
      moreWrap.appendChild(moreMenu);
    }
    tabsRow.appendChild(tablist);
    if (moreWrap) tabsRow.appendChild(moreWrap);
    /* 360 兜底：可点击箭头把类型行向右滚一屏 */
    var tabsArrow = el("button", {
      class: "tabs-arrow", type: "button", id: "tabs-arrow", "aria-label": "向右滚动类型", tabindex: "-1", hidden: true
    }, "→");
    tabsArrow.addEventListener("click", function () {
      var max = tablist.scrollWidth - tablist.clientWidth;
      if (max > 0) tablist.scrollLeft = Math.min(max, tablist.scrollLeft + Math.round(tablist.clientWidth * 0.8));
    });
    tabsRow.appendChild(tabsArrow);
    function syncTabsArrow() {
      var max = tablist.scrollWidth - tablist.clientWidth;
      tabsArrow.hidden = max <= 4 || tablist.scrollLeft >= max - 4;
      tabsRow.classList.toggle("is-scrollable", max > 4);
    }
    tablist.addEventListener("scroll", syncTabsArrow, { passive: true });

    /* owner 专属状态 segmented（radiogroup 语义）：计数 = 当前主行类型 ∩ 该状态 */
    var toolbar = null, segButtons = {}, segCountNodes = {};
    if (ownAccount) {
      toolbar = el("div", { class: "profile-toolbar", id: "profile-toolbar" });
      var seg = el("div", { class: "status-seg", id: "status-seg", role: "radiogroup", "aria-label": "内容状态" });
      STATUS_KEYS.forEach(function (s) {
        var b = el("button", {
          class: "status-seg-btn", type: "button", role: "radio", "data-status": s,
          "aria-checked": s === curStatus ? "true" : "false", tabindex: s === curStatus ? "0" : "-1"
        }, POST_STATUS_LABEL[s] || s);
        var n = el("span", { class: "seg-n" }, "0");
        b.appendChild(n);
        segCountNodes[s] = n;
        segButtons[s] = b;
        b.addEventListener("click", function () { selectStatus(s); });
        seg.appendChild(b);
      });
      toolbar.appendChild(seg);
    }

    /* 资源分享面板：路线 / 站点，不随类型 tab 切换隐藏 */
    var resPanel = el("section", { class: "res-share", id: "res-share", "aria-labelledby": "res-share-title" });
    resPanel.appendChild(el("div", { class: "res-share-head" }, [
      el("h2", { class: "res-share-title", id: "res-share-title" }, "资源分享"),
      el("span", { class: "res-share-n", id: "res-share-n" }, "0")
    ]));
    var resBody = el("div", { class: "res-share-body", id: "res-share-body" });
    resPanel.appendChild(resBody);

    var contentCard = el("div", { class: "page-card profile-content-card" },
      toolbar ? [tabsRow, toolbar, panel, resPanel] : [tabsRow, panel, resPanel]);
    wrap.appendChild(contentCard);
    container.appendChild(wrap);
    viewEl.appendChild(el("section", { class: "view view-in", id: "view-profile" }, container));

    /* ── tab / 状态：aria + 计数 + hash 联动 ── */
    function syncTabAria() {
      TABS.forEach(function (t) {
        var on = t.key === curTab;
        var b = buttons[t.key];
        if (b) { b.setAttribute("aria-selected", on ? "true" : "false"); b.tabIndex = on ? 0 : -1; }
      });
      if (moreBtn) {
        var folded = overflowTabs.filter(function (t) { return t.key === curTab; })[0];
        moreBtn.classList.toggle("is-active", !!folded);
        moreBtn.textContent = folded ? "更多 · " + folded.label : "更多";
        moreBtn.setAttribute("aria-selected", folded ? "true" : "false");
      }
      if (ownAccount) {
        STATUS_KEYS.forEach(function (s) {
          var on = s === curStatus;
          segButtons[s].setAttribute("aria-checked", on ? "true" : "false");
          segButtons[s].tabIndex = on ? 0 : -1;
        });
      }
    }
    function syncCounts() {
      /* S94：计数来自服务端矩阵（状态∩类型；全部=Σ类型），与已加载页数无关 */
      TABS.forEach(function (t) { if (countNodes[t.key]) countNodes[t.key].textContent = String(countFor(t.key, curStatus)); });
      if (ownAccount) STATUS_KEYS.forEach(function (s) { segCountNodes[s].textContent = String(countFor(curTab, s)); });
    }
    /* 分页推进：作品面板与资源分享面板各自「加载更多」 */
    function moreRow(label, onClick) {
      var box = el("div", { class: "btn-row load-more-row" });
      var b = el("button", { class: "btn btn-ghost btn-sm", type: "button" }, label);
      b.addEventListener("click", function () { b.disabled = true; onClick(); });
      box.appendChild(b);
      return box;
    }
    function loadMoreWorks() {
      var st = pageState.works;
      if (!st.hasMore || st.loading) return;
      st.loading = true;
      var p = ownAccount
        ? Api.listMyPostsPage({ limit: 30, types: workTypes, cursor: st.cursor })
        : Api.listPublishedPage({ authorId: id, limit: 20, types: workTypes, cursor: st.cursor });
      p.then(function (r) {
        st.loading = false;
        if (r.ok) {
          workRows = workRows.concat(r.data.rows);
          st.cursor = r.data.cursor;
          st.hasMore = r.data.has_more;
          rebuildLists();
        }
        renderMain();
      });
    }
    function loadMoreShare() {
      var jobs = [];
      if (pageState.routes.hasMore && !pageState.routes.loading) {
        pageState.routes.loading = true;
        var rq = ownAccount
          ? Api.listMyPostsPage({ limit: 10, types: ["route"], cursor: pageState.routes.cursor })
          : Api.listPublishedPage({ authorId: id, limit: 10, types: ["route"], cursor: pageState.routes.cursor });
        jobs.push(rq.then(function (r) {
          pageState.routes.loading = false;
          if (r.ok) {
            routeRows = routeRows.concat(r.data.rows);
            pageState.routes.cursor = r.data.cursor;
            pageState.routes.hasMore = r.data.has_more;
          }
        }));
      }
      if (pageState.sites.hasMore && !pageState.sites.loading) {
        pageState.sites.loading = true;
        var sq = ownAccount
          ? Api.listMyPostsPage({ limit: 10, types: ["site"], cursor: pageState.sites.cursor })
          : Api.listPublishedPage({ authorId: id, limit: 10, types: ["site"], cursor: pageState.sites.cursor });
        jobs.push(sq.then(function (r) {
          pageState.sites.loading = false;
          if (r.ok) {
            siteRows = siteRows.concat(r.data.rows);
            pageState.sites.cursor = r.data.cursor;
            pageState.sites.hasMore = r.data.has_more;
          }
        }));
      }
      Promise.all(jobs).then(function () { rebuildLists(); renderShare(); });
    }
    function hashFor() {
      var parts = [];
      if (curTab !== "all") parts.push("tab=" + encodeURIComponent(curTab));
      if (ownAccount && curStatus !== "published") parts.push("status=" + encodeURIComponent(curStatus));
      return "#/u/" + encodeURIComponent(id) + (parts.length ? "?" + parts.join("&") : "");
    }
    function writeHash() {
      var want = hashFor();
      if (location.hash !== want) { try { history.replaceState(null, "", want); } catch (_) { /* ignore */ } }
    }
    function renderMain() {
      panel.setAttribute("aria-labelledby", "profile-tab-" + curTab);
      clear(panel);
      var items = listFor(curTab, curStatus);
      var emptyText = curStatus === "draft" ? "还没有草稿" : curStatus === "hidden" ? "还没有隐藏内容" : "还没有作品";
      var glyph = curTab === "all" ? "board" : (TAB_TYPES[curTab] || ["board"])[0];
      renderWorkList(items, emptyText, glyph);
      if (items.length && pageState.works.hasMore) panel.appendChild(moreRow("加载更多作品", loadMoreWorks));
    }
    function selectTab(key) {
      curTab = key;
      syncTabAria();
      syncCounts();
      renderMain();
      writeHash();
    }
    function selectStatus(status) {
      curStatus = status;
      syncTabAria();
      syncCounts();
      renderMain();
      writeHash();
    }
    /* 主行键盘：←/→/Home/End 移动并选中；「更多」菜单 ↑/↓/Home/End/Esc */
    tablist.addEventListener("keydown", function (ev) {
      var idx = -1;
      TABS.forEach(function (t, i) { if (t.key === curTab) idx = i; });
      var next = -1;
      if (ev.key === "ArrowRight") next = Math.min(TABS.length - 1, idx + 1);
      else if (ev.key === "ArrowLeft") next = Math.max(0, idx - 1);
      else if (ev.key === "Home") next = 0;
      else if (ev.key === "End") next = TABS.length - 1;
      if (next < 0 || next === idx) return;
      ev.preventDefault();
      var t = TABS[next];
      selectTab(t.key);
      if (buttons[t.key]) buttons[t.key].focus();
    });
    if (moreMenu) {
      moreMenu.addEventListener("keydown", function (ev) {
        var items = Array.prototype.slice.call(moreMenu.querySelectorAll('[role="menuitemradio"]'));
        var at = items.indexOf(document.activeElement);
        if (ev.key === "Escape") { moreMenu.hidden = true; moreBtn.setAttribute("aria-expanded", "false"); moreBtn.focus(); ev.preventDefault(); return; }
        var to = -1;
        if (ev.key === "ArrowDown") to = Math.min(items.length - 1, at + 1);
        else if (ev.key === "ArrowUp") to = Math.max(0, at - 1);
        else if (ev.key === "Home") to = 0;
        else if (ev.key === "End") to = items.length - 1;
        if (to >= 0) { ev.preventDefault(); items[to].focus(); }
      });
    }
    if (toolbar) {
      toolbar.addEventListener("keydown", function (ev) {
        var idx = STATUS_KEYS.indexOf(curStatus);
        var to = -1;
        if (ev.key === "ArrowRight" || ev.key === "ArrowDown") to = Math.min(STATUS_KEYS.length - 1, idx + 1);
        else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") to = Math.max(0, idx - 1);
        else if (ev.key === "Home") to = 0;
        else if (ev.key === "End") to = STATUS_KEYS.length - 1;
        if (to < 0 || to === idx) return;
        ev.preventDefault();
        selectStatus(STATUS_KEYS[to]);
        segButtons[STATUS_KEYS[to]].focus();
      });
    }
    function emptyP(text) { panel.appendChild(el("p", { class: "p-empty" }, text)); }

    function act(label, o) {
      o = o || {};
      var cls = "me-action" + (o.primary ? " is-primary" : "") + (o.danger ? " is-danger" : "");
      if (o.href) return el("a", { class: cls, href: o.href }, label);
      return el("button", { class: cls, type: "button", onclick: o.onclick }, label);
    }
    function statusChip(status) {
      return el("span", { class: "me-status owner-status" }, POST_STATUS_LABEL[status] || status);
    }
    function updatedNode(p) {
      var absTitle = "更新 " + fmtDate(p.updated_at) + (p.published_at ? " · 发布 " + fmtDate(p.published_at) : "");
      return el("span", { class: "me-updated", title: absTitle }, "更新 · " + fmtRelativeDate(p.updated_at || p.published_at));
    }
    function titleHref(p) {
      return p.status === "published"
        ? "#/p/" + encodeURIComponent(p.id)
        : "#/me/edit/" + encodeURIComponent(p.id);
    }
    function ownerActions(p) {
      var box = el("div", { class: "p-route-actions owner-actions" });
      box.appendChild(act("编辑", { href: "#/me/edit/" + encodeURIComponent(p.id) }));
      if (p.status === "published") {
        box.appendChild(act("撤回", { danger: true, onclick: function () { ownerWithdraw(p); } }));
        box.appendChild(act("删除", { danger: true, onclick: function () { ownerDelete(p); } }));
      } else if (p.status === "draft") {
        box.appendChild(act("发布", { primary: true, onclick: function () { ownerPublish(p); } }));
        box.appendChild(act("删除", { danger: true, onclick: function () { ownerDelete(p); } }));
      } else if (p.status === "hidden") {
        box.appendChild(act("删除", { danger: true, onclick: function () { ownerDelete(p); } }));
      }
      return box;
    }

    /* ── 统一作品行（owner / 公开共用） ── */
    var TYPE_GLYPH_CACHE = {};
    function typeGlyphNode(type, size) {
      var key = type + ":" + size;
      if (TYPE_GLYPH_CACHE[key]) return TYPE_GLYPH_CACHE[key].cloneNode(true);
      var node;
      if (type === "model") { node = modelGlyphNode(); node.setAttribute("width", String(size)); node.setAttribute("height", String(size)); }
      else if (type === "tool") node = toolGlyphNode(size);
      else if (type === "other") node = otherGlyphNode(size, 1.6);
      else node = svgIcon(type === "board" ? "chip" : type === "driver" ? "code" : "star", size);
      node.classList.add("row-glyph");
      TYPE_GLYPH_CACHE[key] = node;
      return node.cloneNode(true);
    }

    function workCoverNode(w) {
      var d = w.details || {};
      var ids = Array.isArray(d.image_ids) ? d.image_ids : [];
      var box = el("span", { class: "work-row-cover is-" + w.type });
      if (ids[0]) {
        var img = el("img", { class: "work-row-cover-img", alt: "", loading: "lazy" });
        imageUrlFor(ids[0]).then(function (url) {
          if (!url) { box.appendChild(typeGlyphNode(w.type, 36)); return; }
          img.src = url;
          box.appendChild(img);
        });
      } else {
        box.appendChild(typeGlyphNode(w.type, 36));
      }
      return box;
    }

    function ownerIconActions(w) {
      var box = el("div", { class: "work-row-actions" });
      function iconBtn(iconName, label, onClick, danger) {
        var b = el("button", {
          class: "icon-btn" + (danger ? " is-danger" : ""), type: "button",
          "aria-label": label, title: label
        }, svgIcon(iconName, 16));
        if (onClick) b.addEventListener("click", onClick);
        return b;
      }
      var edit = el("a", {
        class: "icon-btn", href: "#/me/edit/" + encodeURIComponent(w.id),
        "aria-label": "编辑", title: "编辑"
      }, svgIcon("edit", 16));
      box.appendChild(edit);
      if (w.status === "published") {
        box.appendChild(iconBtn("undo", "撤回", function () { ownerWithdraw(w); }, true));
        box.appendChild(iconBtn("x", "删除", function () { ownerDelete(w); }, true));
      } else if (w.status === "draft") {
        box.appendChild(iconBtn("check", "发布", function () { ownerPublish(w); }));
        box.appendChild(iconBtn("x", "删除", function () { ownerDelete(w); }, true));
      } else {
        box.appendChild(iconBtn("x", "删除", function () { ownerDelete(w); }, true));
      }
      return box;
    }

    function workRow(w) {
      var row = el("div", {
        class: "work-row is-" + w.type, "data-id": w.id, "data-status": w.status || "",
        "data-type": w.type
      });
      row.appendChild(workCoverNode(w));
      var main = el("div", { class: "work-row-main" });
      var head = el("div", { class: "work-row-head" });
      var href = w.status === "published" || !ownAccount
        ? "#/p/" + encodeURIComponent(w.id)
        : "#/me/edit/" + encodeURIComponent(w.id);
      var title = el("a", { class: "work-row-title", href: href, title: w.title }, w.title);
      head.appendChild(title);
      if (w.is_featured) head.appendChild(el("span", { class: "type-chip" }, "精选"));
      main.appendChild(head);
      var teaser = teaserOf(w);
      if (teaser) main.appendChild(el("p", { class: "work-row-teaser" }, teaser));
      var meta = el("div", { class: "work-row-meta" });
      meta.appendChild(feedTypeBadge(w.type));
      if (ownAccount && w.status) meta.appendChild(statusChip(w.status));
      if (w.updated_at || w.published_at) meta.appendChild(updatedNode(w));
      main.appendChild(meta);
      row.appendChild(main);
      if (ownAccount) row.appendChild(ownerIconActions(w));
      return row;
    }

    function renderWorkList(items, emptyText, emptyType) {
      if (!items.length) { emptyState(emptyText, emptyType); return; }
      var list = el("div", { class: "work-grid" });
      items.forEach(function (w) { list.appendChild(workRow(w)); });
      panel.appendChild(list);
    }

    function emptyState(text, glyphType) {
      var box = el("div", { class: "p-empty is-centered" });
      box.appendChild(el("span", { class: "p-empty-glyph" }, typeGlyphNode(glyphType || "other", 48)));
      box.appendChild(el("p", { class: "p-empty-text" }, text));
      if (ownAccount) {
        box.appendChild(el("button", { class: "btn btn-primary btn-sm", type: "button", onclick: openPublishEntry }, "发布内容"));
      }
      panel.appendChild(box);
    }
    function rowHead(titleNode, actionsNode) {
      var head = el("div", { class: "p-row-head" });
      head.appendChild(titleNode);
      if (actionsNode) head.appendChild(actionsNode);
      return head;
    }
    function publicMeta(p) {
      var meta = el("div", { class: "p-route-meta" });
      var d = p.details || {};
      if (p.type === "route") {
        var tags = Array.isArray(d.tags) ? d.tags : [];
        if (tags.length) tags.slice(0, 3).forEach(function (t) { meta.appendChild(el("span", null, String(t))); });
        else if (d.difficulty) meta.appendChild(el("span", null, "难度 · " + (DIFF_LABEL[d.difficulty] || d.difficulty)));
        if (Array.isArray(d.stages) && d.stages.length) meta.appendChild(el("span", null, d.stages.length + " 个阶段"));
        if (d.weeks) meta.appendChild(el("span", null, d.weeks + " 周"));
      }
      if (p.type === "site") {
        [d.site_name || "", hostNote(d.site_url)].filter(Boolean).forEach(function (x) { meta.appendChild(el("span", null, x)); });
      }
      var t = p.updated_at || p.published_at;
      if (t) meta.appendChild(el("span", { class: "me-updated", title: "更新 " + fmtDate(t) }, "更新 · " + fmtRelativeDate(t)));
      meta.appendChild(commentCountChip(p));
      return meta;
    }
    function ownerMeta(p) {
      var meta = el("div", { class: "p-route-meta" });
      meta.appendChild(statusChip(p.status));
      if (p.updated_at || p.published_at) meta.appendChild(updatedNode(p));
      return meta;
    }

    function ownerRouteRow(r) {
      var d = r.details || {};
      var row = el("div", { class: "p-route owner-row", "data-id": r.id, "data-status": r.status });
      var a = el("a", { class: "p-route-title", href: titleHref(r) }, r.title);
      if (r.is_featured) a.appendChild(el("span", { class: "type-chip" }, "精选"));
      row.appendChild(rowHead(a, ownerActions(r)));
      var desc = r.summary || firstLineOf(d.body);
      if (desc) row.appendChild(el("p", { class: "p-route-summary" }, desc));
      row.appendChild(ownerMeta(r));
      return row;
    }
    function publicRouteRow(r, i) {
      var d = r.details || {};
      var row = el("div", { class: "p-route", "data-route": r.id, "data-i": String(Math.min(i, 8)) });
      var a = el("a", { class: "p-route-title", href: "#/p/" + encodeURIComponent(r.id) }, r.title);
      if (r.is_featured) a.appendChild(el("span", { class: "type-chip" }, "精选"));
      row.appendChild(rowHead(a, el("div", { class: "p-route-actions" }, el("a", { class: "btn-quiet", href: "#/p/" + encodeURIComponent(r.id) }, "查看路线"))));
      var pDesc = r.summary || firstLineOf(d.body);
      if (pDesc) row.appendChild(el("p", { class: "p-route-summary" }, pDesc));
      row.appendChild(publicMeta(r));
      return row;
    }
    function ownerSiteRow(s) {
      var d = s.details || {};
      var row = el("div", { class: "p-work owner-row", "data-id": s.id, "data-status": s.status });
      var a = el("a", { class: "p-work-title", href: titleHref(s) }, s.title);
      row.appendChild(rowHead(a, ownerActions(s)));
      if (d.why) row.appendChild(el("p", { class: "p-work-why" }, d.why));
      var meta = el("div", { class: "p-work-meta" });
      meta.appendChild(statusChip(s.status));
      if (s.updated_at || s.published_at) meta.appendChild(updatedNode(s));
      row.appendChild(meta);
      return row;
    }
    function publicSiteRow(s) {
      var d = s.details || {};
      var row = el("div", { class: "p-work" });
      var a = el("a", { class: "p-work-title", href: "#/p/" + encodeURIComponent(s.id) }, s.title);
      row.appendChild(rowHead(a, el("div", { class: "p-route-actions" }, el("a", { class: "btn-quiet", href: "#/p/" + encodeURIComponent(s.id) }, "查看详情"))));
      if (d.why) row.appendChild(el("p", { class: "p-work-why" }, d.why));
      var meta = el("div", { class: "p-work-meta" });
      [d.site_name || "", hostNote(d.site_url)].filter(Boolean).forEach(function (x) { meta.appendChild(el("span", null, x)); });
      var t = s.updated_at || s.published_at;
      if (t) meta.appendChild(el("span", { class: "me-updated", title: "更新 " + fmtDate(t) }, "更新 · " + fmtRelativeDate(t)));
      meta.appendChild(commentCountChip(s));
      row.appendChild(meta);
      return row;
    }

    /* ── 资源分享面板（路线 + 站点）：独立于类型 tab，不随切换隐藏 ── */
    function renderShare() {
      clear(resBody);
      var shown = 0;
      if (shareRoutes.length) {
        resBody.appendChild(el("h3", { class: "res-share-sub" }, "学习路线"));
        var rl = el("div", { class: "p-route-list" });
        shareRoutes.forEach(function (r, i) { rl.appendChild(ownAccount ? ownerRouteRow(r) : publicRouteRow(r, i)); });
        resBody.appendChild(rl);
        shown += shareRoutes.length;
      }
      if (shareSites.length) {
        resBody.appendChild(el("h3", { class: "res-share-sub" }, "网站推荐"));
        var sl = el("div", { class: "p-work-list" });
        shareSites.forEach(function (s) { sl.appendChild(ownAccount ? ownerSiteRow(s) : publicSiteRow(s)); });
        resBody.appendChild(sl);
        shown += shareSites.length;
      }
      if (!shown) resBody.appendChild(el("p", { class: "p-empty" }, "还没有资源分享"));
      if (shown && (pageState.routes.hasMore || pageState.sites.hasMore)) resBody.appendChild(moreRow("加载更多资源", loadMoreShare));
      var n = document.getElementById("res-share-n");
      if (n) n.textContent = String(shareCountTotal());
    }
    /* 资源分享计数：owner 为三状态之和；公开为已发布（服务端矩阵，与已加载行数无关） */
    function shareCountTotal() {
      if (!ownAccount) return (serverCounts.byType["route"] || 0) + (serverCounts.byType["site"] || 0);
      var total = 0;
      STATUS_KEYS.forEach(function (s) {
        ["route", "site"].forEach(function (ty) { total += ((serverCounts.byStatus[s] || {})[ty] || 0); });
      });
      return total;
    }
    resPanel.hidden = !ownAccount && shareCountTotal() === 0;

    if (!worksR.ok) {
      clear(panel);
      panel.appendChild(errorBox(worksR.error, function () { onRoute(); }));
      clear(resBody);
    } else {
      syncTabAria();
      syncCounts();
      renderMain();
      renderShare();
      syncTabsArrow();
      writeHash();
      if (focusShare) {
        /* ?tab=routes|sites 旧深链：定位到资源分享面板（reduced-motion 下直接跳） */
        setTimeout(function () {
          var node = document.getElementById("res-share");
          if (!node) return;
          var reduce = false;
          try { reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (_) { /* ignore */ }
          try { node.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); } catch (_) { node.scrollIntoView(); }
        }, 0);
      }
    }
    var profileTitle = document.getElementById("profile-title");
    if (profileTitle) { profileTitle.tabIndex = -1; profileTitle.focus({ preventScroll: true }); }
    document.title = "电创导航 · " + nick + " 的主页";
  }

  /* ══════════ 视图：我的主页（未登录 gate / 未获批申请；获批后即 #/u/<自己>） ══════════ */
  async function renderMe() {
    var container = el("div", { class: "container" });
    var h1 = heading("h1", "我的主页");
    h1.id = "me-title";
    container.appendChild(el("header", { class: "me-head" }, [
      h1,
      el("p", { class: "me-sub", id: "me-sub" }, "管理资料与发布内容；公开主页就是他人看到的这一页。")
    ]));
    viewEl.appendChild(container);
    focusHeading();

    if (!state.session) {
      container.appendChild(el("div", { class: "me-gate page-card" }, [
        svgIcon("lock", 30),
        el("h2", null, "登录后进入我的主页"),
        el("p", null, "获批成员可在自己的主页管理资料、发布内容与草稿；未登录只显示公开内容。"),
        el("button", { class: "btn btn-primary btn-sm", type: "button", onclick: function () { state.pendingRoute = "/me"; navigate("/login"); } }, "登录 / 注册")
      ]));
      return;
    }

    var pr = await Api.getMyProfile();
    if (state.route !== "/me") return;
    if (!pr.ok) {
      if (maybeHandleAuthError(pr.error)) return;
      container.appendChild(card(errorBox(pr.error, function () { onRoute(); })));
      return;
    }
    state.profile = pr.data;
    state.profileStatusHint = pr.data ? pr.data.status : null;
    if (pr.data && pr.data.status === "approved") {
      /* 获批后「我的主页」就是公开主页 + 内容管理 tab（replaceState，不留 #/me 历史项） */
      history.replaceState(null, "", "#/u/" + encodeURIComponent(state.user.id));
      onRoute();
      return;
    }
    /* 未获批（含 pending/rejected/disabled/deleting）统一回入社申请页（replaceState，不留 #/me） */
    try { history.replaceState(null, "", "#/status"); } catch (_) { /* ignore */ }
    onRoute();
  }

  /* ══════════ 视图：新建 / 编辑内容 ══════════ */
  async function renderMeNew() {
    var type = state.routeParams.type || "board";
    await guardApprovedForContent(function () {
      var form = contentForm(type, {}, !Api.configState.configured);
      var errSlot = el("div", null);
      var submit = el("button", { class: "btn btn-primary", type: "submit", disabled: !Api.configState.configured }, "保存草稿");
      var draftId = null;
      var draftPromise = null;
      /* 附件需要 post_id；第一次选文件时若还没有草稿，用当前标题静默建草稿。
       * 标题是唯一前置校验（4–80 字），其余字段等最后一次保存再完整校验。 */
      function ensureDraft() {
        if (draftId) return Promise.resolve(draftId);
        if (draftPromise) return draftPromise;
        var t = form.getTitle().trim();
        var s = (form.getSummary() || "").trim();
        if (t.length < 4 || t.length > 80) {
          toast("请先填写 4–80 字标题，再添加附件。");
          form.focusTitle();
          return Promise.resolve(false);
        }
        draftPromise = Api.createDraft({
          type: type, title: t, summary: s.length <= 300 ? s : null, details: {}
        }).then(function (r) {
          if (r.ok) { draftId = r.data.id; return draftId; }
          draftPromise = null;
          if (!maybeHandleAuthError(r.error)) toast(Api.friendly(r.error));
          return false;
        });
        return draftPromise;
      }
      var MEMBER_TYPES_NEW = ["board", "driver", "model", "tool", "other"];
      var images = MEMBER_TYPES_NEW.indexOf(type) < 0 ? {
        root: el("div", { class: "image-block", hidden: true }),
        ids: function () { return []; },
        hasUploading: function () { return false; }
      } : imageSection({
        ensurePost: ensureDraft,
        precheck: function () {
          var t = form.getTitle().trim();
          if (t.length < 4 || t.length > 80) {
            toast("请先填写 4–80 字标题，再添加图片。");
            form.focusTitle();
            return false;
          }
          return true;
        }
      });
      var attachments = attachmentSection({
        postType: type,
        ensurePost: ensureDraft,
        precheck: function () {
          var t = form.getTitle().trim();
          if (t.length < 4 || t.length > 80) {
            toast("请先填写 4–80 字标题，再添加附件。");
            form.focusTitle();
            return false;
          }
          return true;
        }
      });
      /* 按钮先创建（form 构造时要用） */
      var draftBtn = submit;
      draftBtn.textContent = "保存草稿";
      draftBtn.className = "btn btn-ghost";
      var publishBtn = el("button", { class: "btn btn-primary", type: "button" }, "发布");
      /* 统一顺序：图片 → 标题/摘要/主描述/关键信息 → 文件入口 → 更多选项（折叠）→ 按钮区 */
      var coreNodes = MEMBER_TYPES_NEW.indexOf(type) < 0 ? form.nodes : [images.root].concat(form.nodes);
      var tailNodes = form.moreNode ? [attachments.root, form.moreNode, errSlot] : [attachments.root, errSlot];
      var mergedNodes = coreNodes.concat(tailNodes);
      var f = el("form", {
        class: "form form-minimal field-accent-" + type, novalidate: true
      }, [
        mergedNodes,
        el("div", { class: "form-actions" }, [publishBtn, draftBtn])
      ]);
      async function saveOnly(wantPublish, activeBtn) {
        clear(errSlot);
        var v = form.validate();
        if (!v.ok) return;
        /* 工具帖发布：必须先有 1 个 ready 的 HTML 附件（与 DB 触发器同口径的前置提示） */
        if (wantPublish && type === "tool") {
          var htmlFiles = attachments.readyIds ? attachments.readyIds().length : 0;
          if (htmlFiles < 1) {
            errSlot.appendChild(el("p", { class: "field-error" }, "工具帖需要 1 个 HTML 文件（≤2MB）。"));
            return;
          }
        }
        if (attachments.hasUploading() || images.hasUploading()) {
          toast("文件仍在上传，请等待完成或取消后再保存。");
          return;
        }
        var imageIds = images.ids();
        if (imageIds.length) v.values.details.image_ids = imageIds;
        var label = activeBtn.textContent;
        activeBtn.disabled = true; publishBtn.disabled = true;
        activeBtn.textContent = wantPublish ? "发布中…" : "保存中…";
        var r = draftId
          ? await Api.updateDraft(draftId, v.values)
          : await Api.createDraft({ type: type, title: v.values.title, summary: v.values.summary || null, details: v.values.details });
        var postId = (r.ok && r.data && r.data.id) ? r.data.id : draftId;
        if (r.ok && wantPublish && postId) {
          var pub = await Api.postMutation(postId, "publish");
          activeBtn.disabled = false; publishBtn.disabled = false;
          activeBtn.textContent = label;
          if (pub.ok) {
            invalidateExplore(); invalidateWiki();
            attachments.dispose();
            toast("已发布，内容已公开");
            navigate("/p/" + postId);
            return;
          }
          // 发布失败：草稿已保存，把错误摊在表单里
          if (!maybeHandleAuthError(pub.error)) errSlot.appendChild(errorBox(pub.error));
          draftId = postId;
          return;
        }
        activeBtn.disabled = false; publishBtn.disabled = false;
        activeBtn.textContent = label;
        if (r.ok) { toast("草稿已保存"); attachments.dispose(); navigate("/me"); return; }
        if (!maybeHandleAuthError(r.error)) errSlot.appendChild(errorBox(r.error));
      }

      f.addEventListener("submit", function (ev) {
        ev.preventDefault();
        saveOnly(false, draftBtn);
      });
      publishBtn.addEventListener("click", function () { saveOnly(true, publishBtn); });
      appendChildren(viewEl, [pageShell("COMMUNITY / 新建", "新建 · " + TYPE_LABEL[type], null, card(f))]);
      focusHeading();
    });
  }

  async function renderMeEdit() {
    var id = state.routeParams.id;
    await guardApprovedForContent(async function () {
      var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在读取内容…"]);
      appendChildren(viewEl, [pageShell("COMMUNITY / 编辑", "编辑内容", null, loadSlot)]);
      focusHeading();
      var pr = await Api.getMyPost(id);
      if (!pr.ok) { clear(loadSlot); if (maybeHandleAuthError(pr.error)) return; loadSlot.appendChild(errorBox(pr.error, function () { onRoute(); })); return; }
      var post = pr.data;
      if (!post) { clear(loadSlot); loadSlot.appendChild(card(el("p", { class: "lead" }, "内容不存在或不属于你。"))); return; }
      if (post.status === "hidden") {
        clear(loadSlot);
        loadSlot.appendChild(card([
          el("p", { class: "lead" }, "该内容被管理员隐藏，暂不可编辑。请联系管理员。"),
          el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost", href: "#/me" }, "返回我的内容"))
        ]));
        return;
      }
      var isDraft = post.status === "draft";
      var form = contentForm(post.type, post, !Api.configState.configured);
      var errSlot = el("div", null);
      var submit = el("button", { class: "btn btn-primary", type: "submit", disabled: !Api.configState.configured }, isDraft ? "保存草稿" : "保存已发布修改");
      var MEMBER_TYPES_EDIT = ["board", "driver", "model", "tool", "other"];
      var images = MEMBER_TYPES_EDIT.indexOf(post.type) < 0 ? {
        root: el("div", { class: "image-block", hidden: true }),
        ids: function () { return []; },
        hasUploading: function () { return false; }
      } : imageSection({
        initialIds: post.details && Array.isArray(post.details.image_ids) ? post.details.image_ids : [],
        readonly: !isDraft
      });
      var attachments = attachmentSection({
        postType: post.type,
        existing: Array.isArray(post.attachments) ? post.attachments : [],
        readonly: !isDraft,
        postId: post.id
      });
      /* 编辑页沿用同一顺序：核心 → 文件入口 → 更多选项 → 按钮 */
      var coreEdit = MEMBER_TYPES_EDIT.indexOf(post.type) < 0 ? form.nodes : [images.root].concat(form.nodes);
      var tailEdit = form.moreNode ? [attachments.root, form.moreNode, errSlot] : [attachments.root, errSlot];
      var mergedNodes = coreEdit.concat(tailEdit);
      var f = el("form", {
        class: "form form-minimal field-accent-" + post.type, novalidate: true
      }, [
        el("div", { class: "post-meta" }, [typeBadge(post.type), el("span", { class: "badge badge-type" }, POST_STATUS_LABEL[post.status] || post.status)]),
        mergedNodes,
        el("div", { class: "form-actions" }, submit)
      ]);
      f.addEventListener("submit", async function (ev) {
        ev.preventDefault(); clear(errSlot);
        var v = form.validate(); if (!v.ok) return;
        if (attachments.hasUploading() || images.hasUploading()) { toast("文件仍在上传，请等待完成或取消后再保存。"); return; }
        var imageIds = images.ids();
        if (imageIds.length) v.values.details.image_ids = imageIds;
        submit.disabled = true; submit.textContent = "保存中…";
        var r = isDraft
          ? await Api.updateDraft(post.id, v.values)
          : await Api.postUpdatePublished(post.id, {
            title: v.values.title,
            summary: v.values.summary || null,
            details: v.values.details,
            attachmentIds: attachments.readyIds()
          });
        submit.disabled = false; submit.textContent = isDraft ? "保存草稿" : "保存已发布修改";
        if (r.ok) { if (!isDraft) { invalidateExplore(); invalidateWiki(); } toast(isDraft ? "草稿已保存" : "已发布修改已保存"); attachments.dispose(); navigate("/me"); }
        else if (!maybeHandleAuthError(r.error)) errSlot.appendChild(errorBox(r.error));
      });
      clear(viewEl);
      appendChildren(viewEl, [pageShell("COMMUNITY / 编辑", "编辑 · " + TYPE_LABEL[post.type], null, card(f))]);
      focusHeading();
    });
  }

  // 创作类路由 guard：登录 + 本人 approved（后端仍是边界）
  async function guardApprovedForContent(onReady) {
    if (!state.session) {
      appendChildren(viewEl, [pageShell("COMMUNITY / 创作", "需要登录", "请先登录后再创作内容。", [
        card([
          el("div", { class: "btn-row" }, el("button", { class: "btn btn-primary", type: "button", onclick: function () { state.pendingRoute = location.hash.replace(/^#/, "") || "/me"; navigate("/login"); } }, "去登录"))
        ])
      ])]);
      focusHeading();
      return;
    }
    var pr = await Api.getMyProfile();
    if (!pr.ok) {
      if (maybeHandleAuthError(pr.error)) return;
      appendChildren(viewEl, [pageShell("COMMUNITY / 创作", "我的内容", null, errorBox(pr.error, function () { onRoute(); }))]);
      focusHeading();
      return;
    }
    if (!pr.data || pr.data.status !== "approved") {
      appendChildren(viewEl, [pageShell("COMMUNITY / 创作", "需要获批", "获批成员才能创作内容。当前状态：" + (STATUS_LABEL[pr.data && pr.data.status] || "未申请") + "。", [
        card([
          el("div", { class: "btn-row" }, el("a", { class: "btn btn-ghost", href: "#/status" }, "查看账号与权限"))
        ])
      ])]);
      focusHeading();
      return;
    }
    state.profile = pr.data;
    await onReady();
  }

  /* 公开资料编辑：整页与弹窗共用（最小版，仅公开列）。
   * 资料编辑走 Api.updateMyProfile，不走 account-apply（后者只用于入社申请）。 */
  function buildProfileEditor(p, opts) {
    opts = opts || {};
    p = p || {};
    var nickname = makeField({ id: "pf-nickname", label: "公开昵称", required: true, maxlength: 24, value: p.nickname || "", hint: "2–24 字，需唯一。" });
    var bio = makeField({ id: "pf-bio", label: "简介（可选）", textarea: true, rows: 3, maxlength: 200, value: p.bio || "", placeholder: "≤200 字" });
    var direction = makeField({ id: "pf-direction", label: "方向（可选）", maxlength: 40, value: p.direction || "", placeholder: "如 电源 / PCB" });
    var homepage = makeField({ id: "pf-homepage", label: "公开作品主页（可选）", type: "url", value: p.homepage_url || "", placeholder: "https://…" });
    var errSlot = el("div", null);
    var submit = el("button", { class: "btn btn-primary", type: "submit" }, "保存资料");
    var actions = [];
    if (opts.onCancel) {
      actions.push(el("button", { class: "btn btn-ghost", type: "button", onclick: opts.onCancel }, "关闭"));
    }
    actions.push(submit);
    var avatarEdit = avatarEditor(p);
    var f = el("form", { class: "form form-profile", novalidate: true }, [
      avatarEdit.root,
      nickname.root, bio.root, direction.root, homepage.root, errSlot,
      el("div", { class: "form-actions" }, actions)
    ]);
    f.addEventListener("submit", async function (ev) {
      ev.preventDefault(); clear(errSlot);
      var nick = nickname.getValue().trim();
      var ok = true;
      nickname.setError(nick.length >= 2 && nick.length <= 24 ? "" : "昵称需 2–24 字。"); if (!(nick.length >= 2 && nick.length <= 24)) ok = false;
      var bioV = bio.getValue().trim(); bio.setError(bioV.length <= 200 ? "" : "简介 ≤200 字。"); if (bioV.length > 200) ok = false;
      var dirV = direction.getValue().trim(); direction.setError(dirV.length <= 40 ? "" : "方向 ≤40 字。"); if (dirV.length > 40) ok = false;
      var hpV = homepage.getValue().trim(); var hpOk = hpV === "" || isHttps(hpV); homepage.setError(hpOk ? "" : "主页需 https:// 开头。"); if (!hpOk) ok = false;
      if (!ok) return;
      submit.disabled = true; submit.textContent = "保存中…";
      var r = await Api.updateMyProfile({ nickname: nick, bio: bioV, direction: dirV, homepage_url: hpV });
      submit.disabled = false; submit.textContent = "保存资料";
      if (r.ok) {
        if (state.profile) {
          state.profile.nickname = nick;
          state.profile.bio = bioV;
          state.profile.direction = dirV;
          state.profile.homepage_url = hpV;
        }
        invalidateExplore();
        renderNav();
        toast("资料已保存");
        if (opts.onSaved) opts.onSaved();
      } else if (!maybeHandleAuthError(r.error)) errSlot.appendChild(errorBox(r.error));
    });
    return { root: f };
  }

  function openProfileDialog() {
    if (!state.session) {
      state.loginNotice = "登录并获批后可编辑我的资料。";
      navigate("/login");
      return;
    }
    Api.getPublicProfile(state.user.id).then(function (pr) {
      if (!pr.ok) {
        if (!maybeHandleAuthError(pr.error)) toast(Api.friendly(pr.error));
        return;
      }
      var data = pr.data || {};
      if (data.status && data.status !== "approved") { navigate("/status"); return; }
      var built = buildProfileEditor(data, {
        onSaved: function () {
          try { dlg.close(); } catch (_) { /* ignore */ }
          /* 保存时 renderNav 会重建头像按钮，原生 dialog 的 lastFocused 已失效，这里补回焦点。 */
          setTimeout(function () {
            var b = document.getElementById("account-btn");
            if (b) { try { b.focus({ preventScroll: true }); } catch (_) { b.focus(); } }
          }, 0);
        },
        onCancel: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
      });
      openDialog("我的资料", [built.root], []);
      var input = dlg.querySelector("#pf-nickname");
      if (input) { try { input.focus({ preventScroll: true }); } catch (_) { input.focus(); } }
    });
  }

  /* ══════════ 视图：我的资料（公开列编辑，独立于 account-apply） ══════════ */
  async function renderProfileEdit() {
    await guardApprovedForContent(async function () {
      var container = el("div", { class: "container" });
      var h1 = heading("h1", "我的资料");
      h1.id = "profile-edit-title";
      container.appendChild(el("header", { class: "me-head" }, h1));
      var panel = el("div", { class: "me-panel" });
      container.appendChild(panel);
      viewEl.appendChild(container);
      var loadSlot = el("div", { class: "loading" }, [el("span", { class: "spinner", "aria-hidden": "true" }), "正在读取资料…"]);
      panel.appendChild(loadSlot);
      focusHeading();
      var pr = await Api.getPublicProfile(state.user.id);
      if (!pr.ok) { clear(loadSlot); if (maybeHandleAuthError(pr.error)) return; loadSlot.appendChild(errorBox(pr.error, function () { onRoute(); })); return; }
      var built = buildProfileEditor(pr.data || {}, {});
      clear(loadSlot);
      loadSlot.appendChild(card(built.root));
    });
  }

  /* ══════════ 启动 ══════════ */
  function isSecureContext() {
    var p = location.protocol, h = location.hostname;
    if (p === "https:") return true;
    if (p === "http:" && (h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1" || /\.localhost$/.test(h))) return true;
    return false;
  }

  function renderConfigBanner() {
    if (Api.configState.configured) { bannerEl.hidden = true; return; }
    bannerEl.hidden = false;
    clear(bannerEl);
    bannerEl.appendChild(el("p", null, "后端未配置：" + Api.configState.reason));
    bannerEl.appendChild(el("p", { class: "small" }, "注册 / 登录 / 审批暂不可用，当前仅展示界面，不会伪造功能成功。请管理员在 community/config.js 填入公开配置后刷新。"));
  }

  function closeAuthDialog() {
    lastFocused = null;
    try { if (dlg.open) dlg.close(); } catch (_) { dlg.removeAttribute("open"); }
  }

  function resetAuthScopedState() {
    resetAdminState();
    state.profile = null;
    state.profileStatusHint = null;
    state.draftApply = null;
    state.myPosts = [];
  }

  // 同一用户的 token 刷新 / visibility 恢复：只更新 session，不重渲染当前页。
  function applySameUserSession(sess) {
    var wasAdmin = isAdminHint();
    setSession(sess);
    var isAdmin = isAdminHint();
    if (wasAdmin !== isAdmin) {
      if (!isAdmin) {
        resetAdminState();
        closeAuthDialog();
      }
      renderNav();
      if (!isAdmin && state.route === "/admin") onRoute();
    }
  }

  function handleAuthEvent(event, sess) {
    if (event === "INITIAL_SESSION") return; // boot 已 getSession

    if (event === "SIGNED_OUT" || !sess) {
      var wasManualLogout = state.loggingOut;
      setSession(null);
      resetAuthScopedState();
      closeAuthDialog();
      if (!wasManualLogout) {
        state.loginNotice = "登录已过期，请重新登录。";
        renderNav();
        navigate("/login");
      }
      return;
    }

    var sameUser = !!(state.user && sess.user && state.user.id === sess.user.id);
    if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED" || event === "SIGNED_IN" || event === "PASSWORD_RECOVERY" || event === "MFA_CHALLENGE_VERIFIED") {
      if (sameUser) { applySameUserSession(sess); return; }
      // 真正登录 / 换用户：此时才允许全量重置与重新路由
      setSession(sess);
      resetAuthScopedState();
      closeAuthDialog();
      renderNav();
      onRoute();
      return;
    }

    // 其他事件不无差别清空页面；同用户只静默更新 session。
    if (sameUser) applySameUserSession(sess);
  }

  async function boot() {
    if (!isSecureContext()) {
      // file:// 或非安全上下文：保留静态闸门说明，不启动应用、不发起任何请求。
      return;
    }
    gate.hidden = true;
    appEl.hidden = false;
    renderConfigBanner();
    window.addEventListener("hashchange", onRoute);
    /* 「/」快捷键：聚焦当前页搜索（资源库优先，其次作品页），输入框内/对话框打开时不拦截 */
    document.addEventListener("keydown", function (ev) {
      if (ev.key !== "/" || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      var t = ev.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      var dlg = document.getElementById("dlg");
      if (dlg && dlg.open) return;
      var input = document.getElementById("wiki-search") || document.getElementById("search-input");
      if (!input) return;
      ev.preventDefault();
      try { input.focus(); input.select(); } catch (_) { input.focus(); }
    });
    if (publishTopEl) {
      publishTopEl.addEventListener("click", function (ev) {
        ev.preventDefault();
        openPublishEntry(ev.currentTarget || ev.target);
      });
    }

    var session = await Api.getSession();
    setSession(session);
    if (session) {
      /* 导航头像需要本人 avatar_attachment_id；只读本人公开列，不阻塞首屏。 */
      Api.getMyProfile().then(function (pr) {
        if (pr.ok && pr.data && state.session && state.user && pr.data.id === state.user.id) {
          state.profile = pr.data;
          renderNav();
        }
      });
    }
    Api.onAuthChange(handleAuthEvent);

    renderNav();
    onRoute();
  }

  // 全局兜底：不暴露内部栈/私密数据，仅给通用提示
  window.addEventListener("unhandledrejection", function (ev) {
    if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
    toast("发生未预期错误，请刷新重试。");
  });

  /* 有在途上传时离开页面先确认（刷新/关闭会中断传输；服务端预留由清理任务收敛）。 */
  window.addEventListener("beforeunload", function (ev) {
    if (!activeUploads.length) return;
    ev.preventDefault();
    ev.returnValue = "";
  });

  boot();
})();












