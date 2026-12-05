// 电创导航 · 成员社区 前端模块：media（拆分 R9）
// 由 assets/app.js 逐字迁出（仅去掉原 IIFE 的两空格缩进，语句与注释文本不变）。
// 依赖方向见 docs/contracts/app-modules.md（由终验收尾轮建立）。
// 相对 import 一律带 .js；除 main 外不发起监听/启动等顶层副作用。
import { clear, el, fmtBytes, toolRunUrl } from "./base.js";
import { IMAGE_MIME, MAX_AVATAR_BYTES, MIME_LABEL, avatarUrlCache, compressAvatarFile, imageUrlFor, mimeSuffixOk, normalizeUploadMime, refreshImageUrl, resolveAvatarUrl, trackUploadAbort, uploadErrorText, uploadOneFile, validateUploadFile } from "./upload.js";
import { Api, errorBox, maybeHandleAuthError, renderNav, state, toast } from "./core.js";

/* 详情页只读附件列表（匿名可下公开帖附件；点击时才换 120 秒签名 URL）。
 * 工具帖的 html 附件：给「运行」与「下载」（下载源码默认开放）。 */
/* 详情图集：主图（contain，≤480px）+ 缩略图行（64px）；点缩略图换主图，点主图开 lightbox。
 * S113（rich-detail §5.4/§7）：galleryState 补 ids；thumbs roving ←/→/Home/End + Enter/Space 开灯箱；
 *   img error 重签一次（refreshImageUrl）；开灯箱前刷新当前张。可选 opts.onOpenAt(index) 让详情页用
 *   「图集 + 正文插图」合并的灯箱范围。 */
export function postGallery(ids, title, options) {
  var opts = options || {};
  if (!ids || !ids.length) return null;
  var galleryState = { index: 0, ids: ids.slice(), urls: [] };
  var mainWrap = el("div", { class: "gallery-main" });
  var mainImg = el("img", { class: "gallery-main-img", alt: title || "" });
  mainWrap.appendChild(mainImg);
  var thumbs = el("div", { class: "gallery-thumbs" });
  var root = el("section", { class: "dc-section gallery", id: "gallery" }, [
    el("h3", null, "图片（" + ids.length + "）"), mainWrap, thumbs
  ]);

  function bindResign(img, id) {
    img.addEventListener("error", function () {
      if (img.__galleryResigned) return;
      img.__galleryResigned = true;
      refreshImageUrl(id).then(function (url) { if (url) img.src = url; }, function () { /* ignore */ });
    });
  }
  function openAt(index) {
    if (typeof opts.onOpenAt === "function") { opts.onOpenAt(index); return; }
    var id = galleryState.ids[index];
    var go = function () { openLightbox(galleryState.urls, index, title); };
    if (id) refreshImageUrl(id).then(function (url) { if (url) galleryState.urls[index] = url; go(); }, go);
    else go();
  }
  function setActive(i) {
    galleryState.index = i;
    mainImg.__galleryResigned = false;
    if (galleryState.urls[i]) mainImg.src = galleryState.urls[i];
    Array.prototype.forEach.call(thumbs.childNodes, function (node, idx) {
      node.classList.toggle("is-active", idx === i);
      node.setAttribute("aria-current", idx === i ? "true" : "false");
      node.tabIndex = idx === i ? 0 : -1;
    });
  }

  ids.forEach(function (id, idx) {
    var thumb = el("button", {
      class: "gallery-thumb", type: "button", "data-index": String(idx), "data-id": String(id),
      tabindex: "-1", "aria-label": "查看第 " + (idx + 1) + " 张图片"
    }, el("span", { class: "gallery-thumb-ph" }, "…"));
    thumb.addEventListener("click", function () { setActive(idx); });
    thumbs.appendChild(thumb);
    imageUrlFor(id).then(function (url) {
      if (!url) {
        /* S144：悬空引用（附件已删/不可用）→ 跳过该缩略图并给出占位状态，不保留坏图。 */
        thumb.classList.add("is-missing");
        thumb.disabled = true;
        var ph = thumb.querySelector(".gallery-thumb-ph");
        if (ph) ph.textContent = "不可用";
        return;
      }
      galleryState.urls[idx] = url;
      var img = el("img", { class: "gallery-thumb-img", src: url, alt: "", loading: "lazy" });
      bindResign(img, id);
      clear(thumb); thumb.appendChild(img);
      if (idx === 0) setActive(0);
    });
  });

  thumbs.addEventListener("keydown", function (ev) {
    var n = galleryState.ids.length;
    var next = -1;
    if (ev.key === "ArrowRight") next = (galleryState.index + 1) % n;
    else if (ev.key === "ArrowLeft") next = (galleryState.index - 1 + n) % n;
    else if (ev.key === "Home") next = 0;
    else if (ev.key === "End") next = n - 1;
    else if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); openAt(galleryState.index); return; }
    if (next < 0) return;
    ev.preventDefault();
    setActive(next);
    var target = thumbs.childNodes[next];
    if (target && target.focus) target.focus();
  });

  mainImg.addEventListener("error", function () {
    if (mainImg.__galleryResigned) return;
    mainImg.__galleryResigned = true;
    var id = galleryState.ids[galleryState.index];
    if (!id) return;
    refreshImageUrl(id).then(function (url) {
      if (url) { galleryState.urls[galleryState.index] = url; mainImg.src = url; return; }
      /* S144：重签也失败（对象已删）→ 主图位置显示不可用占位，不保留破图。 */
      clear(mainWrap);
      mainWrap.appendChild(el("p", { class: "muted" }, "图片不可用"));
    }, function () {
      clear(mainWrap);
      mainWrap.appendChild(el("p", { class: "muted" }, "图片不可用"));
    });
  });
  mainWrap.addEventListener("click", function () {
    if (galleryState.urls.length) openAt(galleryState.index);
  });
  mainWrap.setAttribute("role", "button");
  mainWrap.setAttribute("tabindex", "0");
  mainWrap.setAttribute("aria-label", "查看大图");
  mainWrap.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); openAt(galleryState.index); }
  });
  return root;
}

/* 全屏 lightbox：左右切换、Esc/×/点遮罩关闭、计数、焦点 trap、关闭回焦。 */
export function openLightbox(urls, startIndex, title) {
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

export function attachmentReadonlyList(list, opts) {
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

export function downloadAttachment(a, btn) {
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

export function avatarEditor(profile) {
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
