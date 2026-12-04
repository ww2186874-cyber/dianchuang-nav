// 电创导航 · 成员社区 前端模块：detail（拆分 R10）
// 由 assets/app.js 逐字迁出（仅去掉原 IIFE 的两空格缩进，语句与注释文本不变）。
// 依赖方向见 docs/contracts/app-modules.md（由终验收尾轮建立）。
// 相对 import 一律带 .js；除 main 外不发起监听/启动等顶层副作用。
// S113：正文改富文本（markdown.js 子集渲染，纯渲染模块，只依赖 base）。
import { DIFF_LABEL, POST_STATUS_LABEL, TYPE_LABEL, appendChildren, clear, el, emptyBlock, fmtBytes, fmtDate, heading, isHttps, safeLink, svgIcon, toolRunUrl } from "./base.js";
import { MIME_LABEL, avatarNode, imageUrlFor, refreshImageUrl } from "./upload.js";
import { invalidateExplore } from "./stores.js";
import { Api, dlg, errorBox, focusHeading, isAdminHint, makeField, maybeHandleAuthError, navigate, onRoute, openDialog, openModerateDialog, state, toast, viewEl } from "./core.js";
import { renderMarkdown } from "./markdown.js";
import { attachmentReadonlyList, downloadAttachment, openLightbox, postGallery } from "./media.js";

/* ══════════ 视图：内容详情 + 评论（07 详情 / 08 路线详情） ══════════ */
export function detailBackHref(type, authorId) {
  /* route/site 已停止成员发布，存量详情只读：返回作者主页；无作者回作品页。 */
  if ((type === "route" || type === "site") && authorId) return "#/u/" + encodeURIComponent(authorId);
  if (type === "route" || type === "site") return "#/explore";
  return "#/explore";
}
export function detailBackLabel(type) {
  return (type === "route" || type === "site") ? "返回主页" : "返回作品页";
}
export function metaRowNode(label, value) {
  var row = el("div");
  row.appendChild(el("i", null, label));
  var b = el("b");
  b.appendChild(document.createTextNode(value));
  row.appendChild(b);
  return row;
}

/* ── S100 举报入口（帖 / 评论共用；原因枚举 + 补充说明 ≤200） ── */
export var REPORT_REASON_OPTIONS = [
  { value: "spam", label: "垃圾广告" },
  { value: "plagiarism", label: "抄袭搬运" },
  { value: "inappropriate", label: "不当内容" },
  { value: "other", label: "其他" }
];
export function openReportDialog(targetType, targetId, trigger) {
  var errSlot = el("div", null);
  var reason = makeField({
    id: "report-reason", label: "原因", options: REPORT_REASON_OPTIONS
  });
  var detail = makeField({
    id: "report-detail", label: "补充说明", textarea: true, rows: 3, maxlength: 200
  });
  var cancel = el("button", {
    class: "btn btn-ghost", type: "button",
    onclick: function () { try { dlg.close(); } catch (_) { /* ignore */ } }
  }, "取消");
  var ok = el("button", { class: "btn btn-primary", type: "button" }, "提交举报");
  ok.addEventListener("click", async function () {
    var text = detail.getValue().trim();
    if (text.length > 200) {
      detail.setError("补充说明不能超过 200 字。");
      detail.input.focus();
      return;
    }
    detail.setError("");
    ok.disabled = true; cancel.disabled = true; ok.textContent = "提交中…";
    var r = await Api.reportCreate(targetType, targetId, reason.getValue(), text);
    if (r.ok) {
      try { dlg.close(); } catch (_) { /* ignore */ }
      toast("已提交举报");
      return;
    }
    ok.disabled = false; cancel.disabled = false; ok.textContent = "提交举报";
    if (maybeHandleAuthError(r.error)) { try { dlg.close(); } catch (_) { /* ignore */ } return; }
    clear(errSlot);
    errSlot.appendChild(errorBox(r.error));
  });
  openDialog(targetType === "post" ? "举报内容" : "举报评论", [
    reason.root, detail.root, errSlot
  ], [cancel, ok], trigger);
}

export function renderTypeDetail(article, post) {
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
    /* S113：驱动信息 meta 密度整理（平台/语言合并为一行，不再两条 label/value 堆叠） */
    if (d.platform || d.language) {
      var bits = [];
      if (d.platform) bits.push("平台 " + d.platform);
      if (d.language) bits.push("语言 " + d.language);
      article.appendChild(el("section", { class: "dc-section" }, [el("h3", null, "驱动信息"), el("p", { class: "plain-value" }, bits.join(" · "))]));
    }
    if (Array.isArray(d.features) && d.features.length) {
      var fl = el("ul", { class: "feature-list" }, d.features.map(function (f) { return el("li", null, String(f)); }));
      article.appendChild(el("section", { class: "dc-section" }, [el("h3", null, "特性"), fl]));
    }
    if (d.build_note) {
      article.appendChild(el("section", { class: "dc-section" }, [el("h3", null, "构建说明"), el("p", { class: "plain-value" }, d.build_note)]));
    }
  } else if (post.type === "route") {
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
    article.appendChild(el("p", { class: "tool-open-row" }, el("a", {
      class: "btn btn-primary", href: toolRunUrl(post.id)
    }, "打开工具")));
  } else if (post.type === "other") {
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

export function detailPrimaryUrl(post) {
  var d = post.details || {};
  if (post.type === "site") return d.site_url || "";
  if (post.type === "route") return (Array.isArray(d.resource_urls) && d.resource_urls[0]) || "";
  return d.repo_url || "";
}
export function detailPrimaryLabel(post) {
  if (post.type === "site") return "访问网站";
  if (post.type === "route") return "打开参考链接";
  return "打开仓库";
}

export function redirectToToolRun() {
  var id = state.routeParams.toolId || "";
  if (!id) { location.replace("tool-run.html"); return; }
  location.replace(toolRunUrl(id));
}

export async function renderPost() {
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
  var backHref = detailBackHref(post.type, author.id || post.author_id);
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
  authorMain.appendChild(el("div", { class: "author-sub" }, "成员"));
  authorRow.appendChild(authorMain);
  if (author.id) {
    var home = el("a", { class: "btn-quiet author-home", href: "#/u/" + encodeURIComponent(author.id), "aria-label": "查看 " + authorNick + " 的公开主页" }, "查看主页");
    home.insertBefore(svgIcon("home", 14), home.firstChild);
    authorRow.appendChild(home);
  }
  if (state.user && post.author_id === state.user.id && post.type !== "route" && post.type !== "site") {
    /* 作者本人编辑入口：存量 route/site 已停用作者编辑，只读保活 */
    authorRow.appendChild(el("a", { class: "btn-quiet author-edit", href: "#/me/edit/" + encodeURIComponent(post.id), "aria-label": "编辑本内容" }, "编辑"));
  }
  article.appendChild(authorRow);

  renderTypeDetail(article, post);

  /* S113：附件枚举（只 ready post_file；元数据来自 RLS 过滤后的显式列；下载点击时才签名，
   * 匿名限流 20 次/小时/IP，因此不预加载） */
  var readyAttachments = (Array.isArray(post.attachments) ? post.attachments : []).filter(function (a) {
    return a && a.kind === "post_file" && a.status === "ready";
  });
  /* S144：image_ids 可能指向已删/在途附件（后端不清洗）——只保留仍为 ready 的附件 id，图集跳过悬空引用。 */
  var readyAttachmentIds = {};
  readyAttachments.forEach(function (a) { readyAttachmentIds[a.id] = true; });
  var imageIds = (post.details && Array.isArray(post.details.image_ids) ? post.details.image_ids : [])
    .filter(function (id) { return !!readyAttachmentIds[id]; });
  var bodyText = post.details && typeof post.details.body === "string" ? post.details.body : "";
  var bodyIds = [];

  /* 灯箱范围 = 图集 ids + 正文插图 ids（去重、按渲染顺序；契约 §5.2） */
  function openCombinedAt(id) {
    var allIds = imageIds.slice();
    bodyIds.forEach(function (bid) { if (allIds.indexOf(bid) < 0) allIds.push(bid); });
    var start = allIds.indexOf(id);
    if (start < 0) return;
    Promise.all(allIds.map(function (aid) {
      return imageUrlFor(aid).then(function (u) { return u || ""; }, function () { return ""; });
    })).then(function (urls) { openLightbox(urls, start, post.title); });
  }

  /* 图集置顶：紧随类型元信息块之后、正文之前（契约 §7；组件不动，只前移挂载点） */
  var gallery = postGallery(imageIds, post.title, { onOpenAt: function (i) { openCombinedAt(imageIds[i]); } });
  if (gallery) article.appendChild(gallery);

  /* 正文：Markdown 子集富文本（旧纯文本等价：单 \n → <br>，双 \n → 段落） */
  if (bodyText) {
    var bodySec = el("section", { class: "dc-section detail-body", id: "detail-body" });
    bodySec.appendChild(renderMarkdown(bodyText, {
      imageUrlFor: imageUrlFor,
      refreshImageUrl: refreshImageUrl,
      onImageClick: openCombinedAt
    }));
    article.appendChild(bodySec);
    bodyIds = Array.prototype.map.call(bodySec.querySelectorAll("[data-md-attachment]"), function (n) {
      return n.getAttribute("data-md-attachment");
    });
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
    if (canComment && !mine) {
      (function (commentId) {
        var rep = el("button", { class: "btn btn-ghost btn-sm", type: "button" }, "举报");
        rep.addEventListener("click", function () { openReportDialog("comment", commentId, rep); });
        actions.push(rep);
      })(c.id);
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
    /* 有附件但无外部主链接：附件列表本身已在右栏，不再写「见正文下方」提示 */
    railCard.appendChild(el("p", { class: "rail-note" }, "本条内容没有外部链接。"));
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

  /* S113：附件下载列表进右栏（文件名 + 格式徽章 + 大小 + 下载；tool 的 HTML 附件保留「运行」）。
     360 单列时 rail 落到正文之后；行允许两行布局（文件名一行、徽章/大小/下载一行，样式由 iris 按契约 §9 补）。 */
  if (readyAttachments.length) {
    var fileBox = el("div", { class: "rail-files", id: "rail-attachments" });
    fileBox.appendChild(el("p", { class: "rail-kicker" }, "附件"));
    readyAttachments.forEach(function (a) {
      var row = el("div", { class: "rail-file", "data-attachment": a.id });
      row.appendChild(el("span", { class: "attach-ico" }, MIME_LABEL[a.mime_type] || "FILE"));
      var fmain = el("div", { class: "rail-file-main" });
      fmain.appendChild(el("div", { class: "rail-file-name", title: a.file_name }, a.file_name));
      fmain.appendChild(el("div", { class: "rail-file-meta" }, fmtBytes(a.size_bytes)));
      row.appendChild(fmain);
      var facts = el("div", { class: "rail-file-actions" });
      if (post.type === "tool" && String(a.mime_type || "") === "text/html") {
        facts.appendChild(el("a", { class: "btn btn-primary btn-sm", href: toolRunUrl(post.id) }, "运行"));
      }
      var dl = el("button", { class: "btn-quiet btn-sm", type: "button" }, "下载");
      dl.addEventListener("click", function () { downloadAttachment(a, dl); });
      facts.appendChild(dl);
      row.appendChild(facts);
      fileBox.appendChild(row);
    });
    railCard.appendChild(fileBox);
  }

  if (canComment && post.author_id !== state.user.id) {
    var reportPost = el("button", { class: "btn-quiet", type: "button", id: "report-post" }, "举报内容");
    reportPost.addEventListener("click", function () { openReportDialog("post", post.id, reportPost); });
    railCard.appendChild(reportPost);
  }

  var railMeta = el("div", { class: "rail-meta" });
  railMeta.appendChild(metaRowNode("类型", typeLabel));
  railMeta.appendChild(metaRowNode("状态", POST_STATUS_LABEL[post.status] || post.status));
  /* S113：发布时间只在页头 flags 出现一次（原 rail「发布」行与作者行日期重复，已合并删除） */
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
    /* S113（§C.1）：删除 ADMIN 解释性小字（隐藏/精选均为事后操作的口径留在维护文档，不上界面） */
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
