// 电创导航 · 成员社区 前端模块：row（S110 资源行共享组件；契约 wiki-consolidation §3）
// 纯展示叶子：唯一 import base.js；不发请求、不读写模块状态、不碰 URL/路由。
// 数据由调用方组装后传入（View Model 见契约 §3.3）；官方链接的归一化由调用方完成后放在 opts 里。
import { DIFF_LABEL, absDateLabel, el, firstLineOf, fmtRelativeDate, highlightInto, svgIcon } from "./base.js";

/* 官方资料行首元信息：N 个资料包 / 8.2 MB · zip / 网页版（S110 D1：原 wiki.js 死代码转正）。 */
export function resourceNote(it) {
  it = it || {};
  var packs = Array.isArray(it.pack) ? it.pack : [];
  if (packs.length) return packs.length + " 个资料包";
  var bits = [];
  if (it.size) bits.push(String(it.size));
  if (it.format) bits.push(String(it.format));
  if (!bits.length && it.urlLabel === "打开工具") bits.push("网页版");
  return bits.join(" · ");
}

function officialIsTool(r) { return /^tools\//.test((r && r.item && r.item.url) || ""); }

/* 类型标签（契约 §6 命名定稿：成员站点=网站推荐；官方 tools=在线工具；官方非 tools=外部站点）。 */
export function rowKindLabel(r) {
  if (!r) return "资料";
  if (r.kind === "route") return "学习路线";
  if (r.kind === "member-site") return "网站推荐";
  if (r.kind === "official") {
    if (r.cat === "docs") return "器件手册";
    if (r.cat === "heritage") return "课业传承";
    return officialIsTool(r) ? "在线工具" : "外部站点";
  }
  return "资料";
}

function tagList(r) {
  if (!r) return [];
  if (r.kind === "official") {
    return (Array.isArray(r.item && r.item.tags) ? r.item.tags : []).map(function (t) { return { text: String(t) }; });
  }
  var d = r.details || {};
  var out = [];
  if (r.kind === "route" && d.difficulty && DIFF_LABEL[d.difficulty]) out.push({ text: DIFF_LABEL[d.difficulty], isDiff: true });
  (Array.isArray(d.tags) ? d.tags : []).forEach(function (t) { out.push({ text: String(t) }); });
  return out;
}
/* 标签（≤3 + “+N”）：路线含难度 chip；官方取 tags；站点取 details.tags。 */
export function rowTags(r) { return tagList(r); }

/* 行内 meta 文本：官方=行首元信息；成员=作者 · 更新相对时间（评论数由资源行按 >0 追加）。 */
export function rowMetaLine(r) {
  if (!r) return "";
  if (r.kind === "official") return resourceNote(r.item);
  var bits = [];
  if (r.author && r.author.nickname) bits.push(String(r.author.nickname));
  var t = r.updatedAt || r.publishedAt;
  if (t) bits.push("更新 · " + fmtRelativeDate(t));
  return bits.join(" · ");
}

function officialIcon(r) {
  var name = r.cat === "docs" ? "book" : (r.cat === "heritage" ? "star" : "ext");
  return svgIcon(name, 17);
}

function memberSub(r, tokens) {
  var d = r.details || {};
  var text = "";
  if (r.kind === "member-site") {
    text = [d.site_name || "", d.why || ""].filter(Boolean).join(" · ");
  } else {
    text = r.summary || firstLineOf(d.body) || "";
  }
  if (!text) return null;
  var p = el("p", { class: "res-sub" });
  if (tokens && tokens.length) highlightInto(p, text, tokens); else p.textContent = text;
  return p;
}

/* 资源行：r = View Model（契约 §3.3）；opts = { index, tokens, actions, primary, lastView }。
   - 成员行：res-actions = 查看路线/查看详情 + opts.actions（owner 动作）
   - 官方行：res-actions = opts.primary（调用方已 resolveOfficialUrl；target=_blank）+ 工具行附「详情」 */
export function resourceRow(r, opts) {
  opts = opts || {};
  var official = r.kind === "official";
  var isTool = official && officialIsTool(r);
  var kindCls = official
    ? (r.cat === "docs" ? "is-doc" : r.cat === "heritage" ? "is-heritage" : isTool ? "is-tool" : "is-site")
    : (r.kind === "route" ? "is-route" : "is-site");
  var row = el("article", {
    class: "res-row directory-row " + (official ? "is-official " : "is-member ") + kindCls
      + (r.isFeatured ? " is-featured" : "") + (opts.lastView ? " is-last-view" : ""),
    "data-row": r.id || "",
    "data-kind": r.kind || ""
  });
  if (opts.lastView) row.setAttribute("aria-current", "true");

  var idx = el("span", { class: "res-index", "aria-hidden": "true" });
  if (official) idx.appendChild(officialIcon(r));
  else idx.appendChild(el("span", { class: "res-index-n" }, String((opts.index || 0) + 1).padStart(2, "0")));
  row.appendChild(idx);

  var main = el("div", { class: "res-main" });
  var head = el("div", { class: "res-head" });
  var title = el("a", { class: "res-title", href: r.href || "#" });
  if (opts.tokens && opts.tokens.length) highlightInto(title, r.title || "", opts.tokens);
  else title.textContent = r.title || "";
  head.appendChild(title);
  if (r.isFeatured) head.appendChild(el("span", { class: "res-badge is-featured" }, "精选"));
  head.appendChild(el("span", { class: "res-badge is-src" }, official ? "协会资料" : "成员"));
  main.appendChild(head);

  var sub = official ? (r.summary || "") : "";
  if (official) {
    if (sub) {
      var pDesc = el("p", { class: "res-sub" });
      if (opts.tokens && opts.tokens.length) highlightInto(pDesc, sub, opts.tokens); else pDesc.textContent = sub;
      main.appendChild(pDesc);
    }
  } else {
    var memberDesc = memberSub(r, opts.tokens);
    if (memberDesc) main.appendChild(memberDesc);
  }

  var tags = rowTags(r);
  if (tags.length) {
    var ul = el("ul", { class: "res-tags" });
    tags.slice(0, 3).forEach(function (t) {
      ul.appendChild(el("li", { class: "res-tag" + (t.isDiff ? " is-diff" : "") }, t.text));
    });
    if (tags.length > 3) ul.appendChild(el("li", { class: "res-tag is-more" }, "+" + (tags.length - 3)));
    main.appendChild(ul);
  }
  row.appendChild(main);

  var side = el("div", { class: "res-side directory-side" });
  side.appendChild(el("span", { class: "res-kind" }, rowKindLabel(r)));

  var meta = el("span", { class: "res-meta" });
  if (official) {
    var note = resourceNote(r.item);
    if (note) meta.appendChild(el("span", { class: "res-note" }, note));
  } else {
    var author = r.author || {};
    if (author.id) {
      meta.appendChild(el("a", { class: "res-author", href: "#/u/" + encodeURIComponent(author.id), "aria-label": "查看作者 " + (author.nickname || "成员") + " 的主页" }, author.nickname || "成员"));
    } else if (author.nickname) {
      meta.appendChild(el("span", { class: "res-author" }, String(author.nickname)));
    }
    var t = r.updatedAt || r.publishedAt;
    if (t) {
      if (meta.childNodes.length) meta.appendChild(document.createTextNode(" · "));
      meta.appendChild(el("span", { class: "res-updated", title: absDateLabel(t) }, "更新 · " + fmtRelativeDate(t)));
    }
    var cc = Number(r.commentCount) || 0;
    if (cc > 0) {
      meta.appendChild(document.createTextNode(" · "));
      meta.appendChild(el("span", { class: "comment-count" }, cc + " 条评论"));
    }
  }
  if (meta.childNodes.length) side.appendChild(meta);

  var actions = el("span", { class: "res-actions" });
  if (official) {
    var primary = opts.primary || r.primary;
  if (primary && primary.href) {
      var go = el("a", {
        class: "res-action is-primary", href: primary.href, target: "_blank", rel: "noopener noreferrer",
        "aria-label": (primary.label || "打开资料") + " " + (r.title || "")
      }, (primary.label || "打开资料"));
      go.appendChild(svgIcon("ext", 12));
      actions.appendChild(go);
    }
    if (isTool) actions.appendChild(el("a", { class: "res-action is-quiet", href: r.href || "#" }, "详情"));
  } else {
    actions.appendChild(el("a", { class: "res-action is-quiet", href: r.href || "#" }, r.kind === "route" ? "查看路线" : "查看详情"));
    (opts.actions || []).forEach(function (n) { if (n) actions.appendChild(n); });
  }
  side.appendChild(actions);
  row.appendChild(side);
  return row;
}