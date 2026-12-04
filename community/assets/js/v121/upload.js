// 电创导航 · 成员社区 前端模块：upload（拆分 R3）
// 由 assets/app.js 逐字迁出（仅去掉原 IIFE 的两空格缩进，语句与注释文本不变）。
// 依赖方向见 docs/contracts/app-modules.md（由终验收尾轮建立）。
// 相对 import 一律带 .js；除 main 外不发起监听/启动等顶层副作用。
import { clear, el } from "./base.js";

var Api = window.CommunityApi;
export function hasActiveUploads() { return activeUploads.length > 0; }

/* ══════════ 附件上传 / 头像（阶段 3：OSS 直传 + Edge 核验） ══════════
 * 依据契约 §11/§12/§13/§14：浏览器只做本地预检与友好提示，权限/核验/配额全在后端。
 * OSS 直传用 XHR multipart 简单请求，绝不设置自定义头（桶 CORS AllowedHeader 仅 content-type）。 */
export var MAX_UPLOAD_BYTES = 104857600;  /* 100 MiB（S62：CAD/模型/压缩包扩容） */
export var MAX_AVATAR_BYTES = 2097152;    /* 2 MiB */
/* 与 Edge（_shared/attachment_policy）和 DB（0021）一致：14 档通用格式 + 工具专用 html */
export var UPLOAD_MIME = [
  "image/jpeg", "image/png", "image/webp", "application/pdf", "application/zip",
  "model/stl", "application/step", "model/iges", "model/3mf", "application/x-amf",
  "model/obj", "application/x-freecad", "text/plain", "application/x-7z-compressed"
];
export var TOOL_MIME = "text/html";
export var IMAGE_MIME = ["image/jpeg", "image/png", "image/webp"];
export var EXT_MIME = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  pdf: "application/pdf", zip: "application/zip",
  stl: "model/stl", step: "application/step", stp: "application/step",
  iges: "model/iges", igs: "model/iges", "3mf": "model/3mf", amf: "application/x-amf",
  obj: "model/obj", fcstd: "application/x-freecad", scad: "text/plain", gcode: "text/plain",
  "7z": "application/x-7z-compressed", html: "text/html"
};
export var MIME_SUFFIX = {
  "image/jpeg": ["jpg", "jpeg"], "image/png": ["png"], "image/webp": ["webp"],
  "application/pdf": ["pdf"], "application/zip": ["zip"],
  "model/stl": ["stl"], "application/step": ["step", "stp"],
  "model/iges": ["iges", "igs"], "model/3mf": ["3mf"], "application/x-amf": ["amf"],
  "model/obj": ["obj"], "application/x-freecad": ["fcstd"],
  "text/plain": ["scad", "gcode"], "application/x-7z-compressed": ["7z"],
  "text/html": ["html"]
};
export var UPLOAD_MIME_TEXT = "JPG / PNG / WebP / PDF / ZIP / STL / STEP / IGES / 3MF / AMF / OBJ / FCStd / SCAD / G-code / 7Z";
export var MAX_HTML_BYTES = 2097152;      /* 工具单文件 html 2 MiB（与 Edge/DB 同值） */
export var MIME_LABEL = {
  "image/jpeg": "JPG", "image/png": "PNG", "image/webp": "WEBP",
  "application/pdf": "PDF", "application/zip": "ZIP",
  "model/stl": "STL", "application/step": "STEP", "model/iges": "IGES",
  "model/3mf": "3MF", "application/x-amf": "AMF", "model/obj": "OBJ",
  "application/x-freecad": "FCSTD", "text/plain": "TXT", "application/x-7z-compressed": "7Z"
};
export var activeUploads = [];            /* 在途上传的 abort 句柄；离开路由/关页时中止 */
export var avatarUrlCache = {};           /* avatar attachment_id -> {url, expiresAt}（签名 120s，过期前复用） */

export function fileExtOf(name) {
  var m = /\.([A-Za-z0-9]+)$/.exec(String(name || ""));
  return m ? m[1].toLowerCase() : "";
}

/* 浏览器给的 File.type 不总规范：Windows ZIP 常见 application/x-zip-compressed；
 * 空 type 时按后缀推断。最终以服务端白名单 + 后缀-MIME 一致性为准（C5）。 */
export function normalizeUploadMime(file) {
  var t = String((file && file.type) || "").toLowerCase();
  if (t === "application/x-zip-compressed" || t === "application/zip-compressed" || t === "application/x-zip") t = "application/zip";
  if (t === "image/jpg" || t === "image/pjpeg") t = "image/jpeg";
  if (!t) t = EXT_MIME[fileExtOf(file && file.name)] || "";
  return t;
}

export function mimeSuffixOk(name, mime) {
  var ext = fileExtOf(name);
  if (!ext) return false;
  var list = MIME_SUFFIX[mime];
  return !!(list && list.indexOf(ext) >= 0);
}

export function validateUploadFile(file, isAvatar, forTool) {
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
export var AVATAR_LONG_EDGE = 1024;
export var AVATAR_QUALITY_STEPS = [0.9, 0.8, 0.7, 0.6, 0.5];
export var AVATAR_EDGE_STEPS = [AVATAR_LONG_EDGE, 896, 768, 640, 512];

export function avatarCanvasSource(file) {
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

export function canvasToBlobAsync(canvas, mime, quality) {
  return new Promise(function (resolve) {
    try {
      canvas.toBlob(function (blob) { resolve(blob || null); }, mime, quality);
    } catch (_) { resolve(null); }
  });
}

/* 压缩后浏览器可能回退成别的可编码类型：按真实 blob.type 归一名，保持后缀-MIME 一致 */
export function avatarCompressedFile(blob, name, fallbackMime) {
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
export function compressAvatarFile(file, mime) {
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

export function trackUploadAbort(fn) {
  activeUploads.push(fn);
  return function () {
    var i = activeUploads.indexOf(fn);
    if (i >= 0) activeUploads.splice(i, 1);
  };
}
export function abortActiveUploads() {
  var list = activeUploads.slice();
  activeUploads.length = 0;
  list.forEach(function (fn) { try { fn(); } catch (_) { /* ignore */ } });
}

/* 头像签名 URL：内存缓存到过期前 5 秒；任何失败静默回退首字母，不打扰页面。 */
export function resolveAvatarUrl(attachmentId, cb) {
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

export function avatarNode(attachmentId, cls, fallbackText) {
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
export function uploadOneFile(o) {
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

export function uploadErrorText(err) {
  if (!err) return "上传失败，请稍后重试。";
  return Api.friendly(err);
}

/* 图片签名 URL 缓存（签名 120s 有效；缓存 90s 后重取，避免列表多卡重复请求） */
export var imageUrlCache = {};
export var IMAGE_URL_TTL = 90 * 1000;
export function imageUrlFor(attachmentId) {
  var key = String(attachmentId);
  var hit = imageUrlCache[key];
  if (hit && Date.now() < hit.expiresAt) return Promise.resolve(hit.url);
  return Api.downloadUrl(key).then(function (r) {
    if (!r.ok || !r.data || !r.data.url) return "";
    imageUrlCache[key] = { url: r.data.url, expiresAt: Date.now() + IMAGE_URL_TTL };
    return r.data.url;
  }, function () { return ""; });
}

/* S113：强制重签（忽略缓存；同一附件并发只发一次，进行中 Promise 复用）——
   供详情页 img error 重签一次与开灯箱前刷新当前张（契约 rich-detail §5.4）。 */
var imageRefreshInflight = {};
export function refreshImageUrl(attachmentId) {
  var key = String(attachmentId);
  if (imageRefreshInflight[key]) return imageRefreshInflight[key];
  imageRefreshInflight[key] = Api.downloadUrl(key).then(function (r) {
    delete imageRefreshInflight[key];
    if (!r.ok || !r.data || !r.data.url) return "";
    imageUrlCache[key] = { url: r.data.url, expiresAt: Date.now() + IMAGE_URL_TTL };
    return r.data.url;
  }, function () {
    delete imageRefreshInflight[key];
    return "";
  });
  return imageRefreshInflight[key];
}
