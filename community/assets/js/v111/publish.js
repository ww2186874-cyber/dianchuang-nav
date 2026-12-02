// 电创导航 · 成员社区 前端模块：publish（拆分 R12）
// 由 assets/app.js 逐字迁出（仅去掉原 IIFE 的两空格缩进，语句与注释文本不变）。
// 依赖方向见 docs/contracts/app-modules.md（由终验收尾轮建立）。
// 相对 import 一律带 .js；除 main 外不发起监听/启动等顶层副作用。
import { DIFF_LABEL, POST_STATUS_LABEL, SVG_NS, TYPE_LABEL, appendChildren, card, clear, el, fmtBytes, isHttps, pageShell, parseLines, parseTags, svgIcon, typeBadge } from "./base.js";
import { IMAGE_MIME, MAX_UPLOAD_BYTES, MIME_LABEL, imageUrlFor, mimeSuffixOk, normalizeUploadMime, trackUploadAbort, uploadErrorText, uploadOneFile, validateUploadFile } from "./upload.js";
import { invalidateExplore, invalidateWiki } from "./stores.js";
import { Api, dlg, errorBox, focusHeading, guardApprovedForContent, makeField, maybeHandleAuthError, navigate, onRoute, openConfirmDialog, openDialog, setLastFocused, state, toast, viewEl } from "./core.js";
import { openLightbox } from "./media.js";
import { checkMarkdown, isMarkdownHttps, markdownDetailsBytes, MD_LIMITS, renderMarkdown } from "./markdown.js";

/* 图片入口：JPG/PNG/WebP，≤9 张，第一张为封面；缩略图网格 + 设为主图 / 删除。 */
export function imageSection(o) {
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
    },
    readyImages: function () {
      return items.filter(function (it) { return it.status === "ready"; }).map(function (it, index) {
        return [it.attachmentId, it.file ? it.file.name : "图片 " + (index + 1)];
      });
    }
  };
}

/* 附件区（发布/编辑页）：本地预检 → 逐文件上传 → 进度 → 取消/重试/移除。 */
export function attachmentSection(o) {
  var items = [];
  (o.existing || []).forEach(function (a) {
    items.push({
      attachmentId: a.id, file_name: a.file_name, mime: a.mime_type, kind: a.kind,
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
    readyImages: function () {
      return items.filter(function (it) {
        return it.attachmentId && it.status === "ready" && (!it.remote || it.kind === "post_file") && /^image\//.test(it.mime);
      }).map(function (it) { return [it.attachmentId, it.file_name]; });
    },
    dispose: function () {
      items.forEach(function (it) {
        if (it.abort) { try { it.abort(); } catch (_) { /* ignore */ } }
        if (it.untrackAbort) it.untrackAbort();
      });
    }
  };
}

var MARKDOWN_ERRORS = {
  length: "正文超过 8000 字。",
  lines: "正文超过 400 行。",
  blocks: "正文超过 120 块。",
  html: "此处有不支持的尖括号。",
  language: "不支持此代码语言。",
  fence: "代码围栏未闭合。",
  links: "链接超过 10 条。",
  link: "链接必须是有效的 HTTPS 地址。",
  linkSyntax: "链接或插图标记不完整。",
  images: "插图超过 9 张。",
  imageRef: "插图不是本帖已上传的图片。",
  color: "颜色不在调色板中。",
  colorPair: "颜色标记未闭合或不匹配。",
  colorNested: "颜色标记不能嵌套。"
};

function markdownEditor(field, disabled) {
  var input = field.input;
  var preview = el("div", { id: "cf-body-preview", class: "detail-body", role: "region", "aria-label": "正文预览", hidden: true });
  var counts = el("output", { id: "cf-body-counts", for: input.id });
  var toolbar = el("div", { id: "cf-body-toolbar", class: "btn-row", role: "group", "aria-label": "正文工具栏" });
  var readyImages = new Map();
  var lastPreview = "";

  function readSelection() {
    return { start: input.selectionStart, end: input.selectionEnd };
  }
  function replace(selection, text, cursorStart, cursorEnd) {
    input.setRangeText(text, selection.start, selection.end);
    input.focus();
    input.setSelectionRange(selection.start + cursorStart, selection.start + cursorEnd);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function selected(selection) { return input.value.slice(selection.start, selection.end); }
  function wrap(prefix, suffix, sample) {
    var range = readSelection();
    var text = selected(range) || sample;
    if (text.includes("\n") && !prefix.includes("\n")) {
      field.setError("第 " + (input.value.slice(0, range.start).split("\n").length) + " 行：请在同一行内设置格式。");
      input.focus();
      return;
    }
    replace(range, prefix + text + suffix, prefix.length, prefix.length + text.length);
  }
  function lineRange() {
    var range = readSelection();
    var start = range.start === 0 ? 0 : input.value.lastIndexOf("\n", range.start - 1) + 1;
    var end = range.end > range.start && input.value.charAt(range.end - 1) === "\n"
      ? range.end - 1 : input.value.indexOf("\n", range.end);
    return { start: start, end: end < 0 ? input.value.length : end };
  }
  function prefixLines(prefix, sample) {
    var range = lineRange();
    var text = (selected(range) || sample).split("\n").map(function (line, index) {
      if (prefix === "1. ") return (index + 1) + ". " + line;
      return prefix + line;
    }).join("\n");
    replace(range, text, prefix.length, text.length);
  }
  function insertFence() {
    var range = lineRange();
    var text = selected(range) || "代码";
    replace(range, "```\n" + text + "\n```", 4, 4 + text.length);
  }
  function action(label, handler, attrs) {
    var button = el("button", Object.assign({ type: "button", class: "btn btn-ghost", disabled: disabled }, attrs), label);
    button.addEventListener("click", function () { handler(button); });
    return button;
  }
  function closeAndInsert(selection, markup, block) {
    var prefix = block && selection.start > 0 && input.value.charAt(selection.start - 1) !== "\n" ? "\n" : "";
    var suffix = block && selection.end < input.value.length && input.value.charAt(selection.end) !== "\n" ? "\n" : "";
    setLastFocused(input);
    dlg.close();
    replace(selection, prefix + markup + suffix, prefix.length + markup.length, prefix.length + markup.length);
  }
  function dialog(title, body, footer, trigger) {
    openDialog(title, body, [action("取消", function () { dlg.close(); })].concat(footer), trigger);
  }

  function insertLink(trigger) {
    var range = readSelection();
    var label = makeField({ id: "md-link-label", label: "链接文字", maxlength: 120, value: selected(range) });
    var address = makeField({ id: "md-link-url", label: "HTTPS 地址", type: "url" });
    function applyLink() {
      var href = address.getValue().trim();
      if (!isMarkdownHttps(href) || !address.input.validity.valid) {
        address.setError(MARKDOWN_ERRORS.link);
        address.input.focus();
        return;
      }
      var text = label.getValue().trim() || "链接";
      if (/[\[\]<>\r\n]/.test(text) || Array.from(text).length > 120) {
        label.setError("链接文字无效。");
        label.input.focus();
        return;
      }
      closeAndInsert(range, "[" + text + "](" + href + ")");
    }
    [label.input, address.input].forEach(function (node) {
      node.addEventListener("keydown", function (event) {
        if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); applyLink(); }
      });
    });
    dialog("插入链接", [label.root, address.root], [action("插入", applyLink, { id: "md-link-apply" })], trigger);
    address.input.focus();
  }

  function insertImage(trigger) {
    var range = readSelection();
    var photos = Array.from(readyImages, function (image) { return { value: image[0], label: image[1] }; });
    if (!photos.length) {
      dialog("从本帖附件选图", el("p", { role: "status" }, "没有已上传的图片。"), [], trigger);
      return;
    }
    var picker = makeField({ id: "md-image-id", label: "图片", options: photos });
    var alt = makeField({ id: "md-image-alt", label: "图片说明", maxlength: 100, value: selected(range) });
    function applyImage() {
      var text = alt.getValue().trim();
      if (/[\]<>\r\n]/.test(text) || Array.from(text).length > 100) {
        alt.setError("图片说明无效。");
        alt.input.focus();
        return;
      }
      var id = picker.getValue();
      if (!readyImages.has(id)) {
        picker.setError(MARKDOWN_ERRORS.imageRef);
        picker.input.focus();
        return;
      }
      closeAndInsert(range, "![" + text + "](attachment:" + id + ")", true);
    }
    dialog("从本帖附件选图", [picker.root, alt.root], [action("插入", applyImage, { id: "md-image-apply" })], trigger);
    picker.input.focus();
  }

  function insertColor(trigger) {
    var range = readSelection();
    var text = selected(range) || "文字";
    if (text.includes("\n")) {
      field.setError("第 " + (input.value.slice(0, range.start).split("\n").length) + " 行：颜色不能跨行。");
      input.focus();
      return;
    }
    var labels = { accent: "强调", muted: "淡色", warn: "警告", ok: "通过", code: "代码色" };
    var choices = MD_LIMITS.colorTokens.map(function (token) {
      return action(el("span", { class: "md-c-" + token }, labels[token]), function () {
        closeAndInsert(range, "{" + token + "}" + text + "{/" + token + "}");
      }, { "data-md-color": token });
    });
    dialog("文字颜色", el("div", { class: "btn-row" }, choices), [], trigger);
  }

  function paintPreview() {
    if (preview.hidden) return;
    var key = JSON.stringify([input.value, Array.from(readyImages.keys())]);
    if (key === lastPreview) return;
    lastPreview = key;
    preview.replaceChildren(renderMarkdown(input.value, {
      imageUrlFor: function (id) { if (readyImages.has(id)) return imageUrlFor(id); }
    }));
  }
  var previewButton = action("预览", function () {
    preview.hidden = !preview.hidden;
    previewButton.setAttribute("aria-pressed", String(!preview.hidden));
    paintPreview();
  }, { "aria-pressed": "false", "aria-controls": preview.id, "data-md-action": "preview" });
  var controls = [
    ["bold", "加粗", function () { wrap("**", "**", "文字"); }],
    ["italic", "斜体", function () { wrap("*", "*", "文字"); }],
    ["code", "行内代码", function () { wrap("`", "`", "代码"); }],
    ["h2", "二级标题", function () { prefixLines("## ", "标题"); }],
    ["h3", "三级标题", function () { prefixLines("### ", "标题"); }],
    ["h4", "四级标题", function () { prefixLines("#### ", "标题"); }],
    ["ul", "无序列表", function () { prefixLines("- ", "列表项"); }],
    ["ol", "有序列表", function () { prefixLines("1. ", "列表项"); }],
    ["quote", "引用", function () { prefixLines("> ", "引用"); }],
    ["fence", "代码围栏", insertFence],
    ["link", "链接", insertLink],
    ["image", "插图", insertImage],
    ["color", "颜色", insertColor]
  ];
  controls.forEach(function (control) {
    toolbar.appendChild(action(control[1], control[2], { "data-md-action": control[0] }));
  });
  toolbar.append(previewButton, counts);
  field.root.insertBefore(toolbar, input);
  field.root.appendChild(preview);
  input.setAttribute("aria-describedby", input.getAttribute("aria-describedby") + " " + counts.id);

  return {
    update: function (details, media) {
      readyImages = new Map(media.readyImages);
      var bytes = markdownDetailsBytes(details);
      var check = checkMarkdown(input.value, new Set(readyImages.keys()));
      var remaining = MD_LIMITS.detailsBytes - bytes;
      counts.textContent = check.chars + " / " + MD_LIMITS.bodyChars + " 字 · "
        + check.blocks + " / " + MD_LIMITS.blocks + " 块 · "
        + (remaining < 0 ? "超出 " + -remaining : "剩余 " + remaining) + " B";
      var error = check.issue ? "第 " + check.line + " 行：" + MARKDOWN_ERRORS[check.issue] : "";
      if (!error && remaining < 0) error = "详情超过 32768 B。";
      paintPreview();
      return { error: error, line: check.line };
    },
    selectLine: function (line) {
      if (line <= 0) return;
      var lines = input.value.split("\n");
      var start = lines.slice(0, line - 1).join("\n").length + (line > 1 ? 1 : 0);
      input.setSelectionRange(start, start + (lines[line - 1] || "").length);
    }
  };
}

// 四种内容表单（契约 §7.7 白名单键；driver 本阶段 repo_url 必填以仓库链接闭环）
export function contentForm(type, prefill, disabled) {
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
    tf("body", { label: "正文（可选）", textarea: true, rows: 8, maxlength: MD_LIMITS.bodyChars });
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
    tf("body", { label: "描述", required: true, textarea: true, rows: 6, maxlength: MD_LIMITS.bodyChars, placeholder: "这个工具做什么、怎么用" });
    tagsField();
    intoMore(F.tags.root);
  } else if (type === "other") {
    tf("body", { label: "描述", required: true, textarea: true, rows: 6, maxlength: MD_LIMITS.bodyChars, placeholder: "写清楚分享内容" });
    listField("resource_urls", { label: "参考链接", placeholder: "https://" });
    tagsField();
    intoMore(F.tags.root);
  } else if (type === "model") {
    tf("body", { label: "描述", required: true, textarea: true, rows: 6, maxlength: MD_LIMITS.bodyChars, placeholder: "打印参数、拼接方式、注意事项" });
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

  var editor = F.body ? markdownEditor(F.body, disabled) : null;
  var getMedia = function () { return { imageIds: [], readyImages: [] }; };

  function collect(submit) {
    var firstBad = null;
    function check(ref, ok, msg) {
      if (submit) ref.setError(ok ? "" : msg);
      if (!ok && !firstBad) firstBad = ref.input;
      return ok;
    }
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
      var diff = F.difficulty.getValue();
      if (diff) details.difficulty = diff;
      var stages = parseLines(F.stages.getValue());
      if (stages.length) {
        var stagesOk = stages.length >= 2 && stages.length <= 20 && stages.every(function (x) { return x.length <= 80; });
        ok = check(F.stages, stagesOk, "阶段需 2–20 个，每个 ≤80 字；留空表示不写。") && ok;
        if (stagesOk) details.stages = stages;
      } else if (submit) {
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
      tags();
    } else if (type === "other") {
      optUrlList("resource_urls", 10); tags();
    } else if (type === "model") {
      optUrlList("resource_urls", 10); tags();
    } else if (type === "site") {
      reqText("site_name", 1, 60); optUrl("site_url", true); reqText("why", 1, 300); tags();
    }
    var media = getMedia();
    if (media.imageIds.length) details.image_ids = media.imageIds;
    if (editor) {
      var body = F.body.getValue();
      if (body.trim()) details.body = body;
      var markdown = editor.update(details, media);
      var message = markdown.error || (type !== "route" && !body.trim() ? "请填写正文。" : "");
      if (!submit) F.body.setError(markdown.error);
      ok = check(F.body, !message, message) && ok;
      if (submit && firstBad === F.body.input) editor.selectLine(markdown.line);
    } else if (markdownDetailsBytes(details) > MD_LIMITS.detailsBytes) {
      ok = check(title, false, "详情超过 32768 B。") && ok;
    }
    if (submit && firstBad) firstBad.focus();
    return { ok: ok, values: { title: t, summary: sm, details: details } };
  }
  return {
    nodes: nodes,
    moreNode: more,
    validate: function () { return collect(true); },
    connectEditor: function (form, images, attachments) {
      getMedia = function () {
        var gallery = images.readyImages ? images.readyImages() : [];
        return { imageIds: images.ids(), readyImages: gallery.concat(attachments.readyImages()) };
      };
      if (editor) {
        form.addEventListener("input", function () { collect(false); });
        form.addEventListener("change", function () { collect(false); });
        collect(false);
      }
    },
    refreshEditor: function () { if (editor) collect(false); },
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

/* ══════════ 视图：新建 / 编辑内容 ══════════ */
export async function renderMeNew() {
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
      onChange: form.refreshEditor,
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
      onChange: form.refreshEditor,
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
    form.connectEditor(f, images, attachments);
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

export async function renderMeEdit() {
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
      onChange: form.refreshEditor,
      readonly: !isDraft
    });
    var attachments = attachmentSection({
      postType: post.type,
      onChange: form.refreshEditor,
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
    form.connectEditor(f, images, attachments);
    f.addEventListener("submit", async function (ev) {
      ev.preventDefault(); clear(errSlot);
      var v = form.validate(); if (!v.ok) return;
      if (attachments.hasUploading() || images.hasUploading()) { toast("文件仍在上传，请等待完成或取消后再保存。"); return; }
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
