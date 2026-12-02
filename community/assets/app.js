import { DIFF_LABEL, POST_STATUS_LABEL, STATUS_LABEL, SVG_NS, TYPE_LABEL, appendChildren, badge, card, clear, el, fmtBytes, fmtDate, heading, isHttps, modelGlyphNode, otherGlyphNode, pageShell, safeLink, svgIcon, toolGlyphNode } from "./js/v96/base.js";
import { IMAGE_MIME, MAX_UPLOAD_BYTES, MIME_LABEL, hasActiveUploads, imageUrlFor, mimeSuffixOk, normalizeUploadMime, trackUploadAbort, uploadErrorText, uploadOneFile, validateUploadFile } from "./js/v96/upload.js";
import { invalidateExplore, invalidateWiki } from "./js/v96/stores.js";
import { Api, appEl, bannerEl, bindDialogEvents, closeAuthDialog, dlg, errorBox, focusHeading, gate, guardApprovedForContent, isAdminHint, isSecureContext, makeField, maybeHandleAuthError, navigate, onRoute, openConfirmDialog, openDialog, openPublishEntry, publishTopEl, renderNav, resetAuthScopedState, setHooks, setLastFocused, setLoginNotice, setPendingRoute, setProfile, setRouteTable, setSession, state, toast, viewEl } from "./js/v96/core.js";
import { clearRegisterError, renderHome, renderLogin, renderRegister, renderStatus, resetAccountState } from "./js/v96/account.js";
import { renderExplore } from "./js/v96/explore.js";
import { renderWiki, renderWikiDoc } from "./js/v96/wiki.js";
import { openLightbox } from "./js/v96/media.js";
import { redirectToToolRun, renderPost } from "./js/v96/detail.js";
import { renderMe, renderProfileEdit, renderUser } from "./js/v96/profile.js";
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
        onclick: function () { setPendingRoute("/admin"); navigate("/login"); }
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
    setProfile(pr.data);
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
      setLastFocused(null);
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
        setLastFocused(null);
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
        setLastFocused(null);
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
        setLastFocused(null);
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
        setLastFocused(null);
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

  /* ══════════ 内容共享助手 ══════════ */
  function typeBadge(type) {
    return el("span", { class: "badge badge-type" }, TYPE_LABEL[type] || type);
  }
  function parseTags(s) {
    return String(s || "").split(/[,，、;；\s]+/).map(function (t) { return t.trim(); }).filter(Boolean);
  }
  function parseLines(s) {
    return String(s || "").split(/\r?\n/).map(function (t) { return t.trim(); }).filter(Boolean);
  }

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

  /* ══════════ 启动 ══════════ */

  function renderConfigBanner() {
    if (Api.configState.configured) { bannerEl.hidden = true; return; }
    bannerEl.hidden = false;
    clear(bannerEl);
    bannerEl.appendChild(el("p", null, "后端未配置：" + Api.configState.reason));
    bannerEl.appendChild(el("p", { class: "small" }, "注册 / 登录 / 审批暂不可用，当前仅展示界面，不会伪造功能成功。请管理员在 community/config.js 填入公开配置后刷新。"));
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
        setLoginNotice("登录已过期，请重新登录。");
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
    bindDialogEvents();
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
          setProfile(pr.data);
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
    if (!hasActiveUploads()) return;
    ev.preventDefault();
    ev.returnValue = "";
  });

  /* 路由表组装与生命周期钩子注入（main 是唯一顶层副作用与装配点） */
  setRouteTable({
    "/": renderHome,
    "/login": renderLogin,
    "/register": renderRegister,
    "/status": renderStatus,
    "/admin": renderAdmin,
    "/explore": renderExplore,
    "/wiki": renderWiki,
    "/k": renderWikiDoc,
    "/p": renderPost,
    "/tool": redirectToToolRun,
    "/u": renderUser,
    "/me": renderMe,
    "/me/new": renderMeNew,
    "/me/edit": renderMeEdit,
    "/me/profile": renderProfileEdit
  });
  setHooks({
    onAuthReset: function () { resetAdminState(); resetAccountState(); },
    onRouteLeave: function (route) { if (route !== "/admin") clearAdminDetailCache(); },
    onRouteReset: function () { clearRegisterError(); }
  });

  boot();
})();
