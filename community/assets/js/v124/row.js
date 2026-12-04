// 电创导航 · 成员社区 前端模块：row（资源库官方条目行）
// 纯展示叶子：唯一 import base.js；不发请求、不读写状态、不碰 URL/路由。
import { el, fmtRelativeDate, highlightInto, svgIcon } from "./base.js";

var KIND_LABEL = { tool: "工具", tutorial: "教程", site: "站点", collection: "合集", driver: "驱动" };
var CAT_ICON = {
  tools: "tool", lab: "lab", ai: "spark", "hardware-components": "chip",
  "learning-courses": "book", "software-network": "code", collections: "stack"
};

export function kindLabel(kind) { return KIND_LABEL[kind] || "资料"; }

/* 行首元信息：资料包数量 / 大小·格式 / 网页版。 */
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

export function rowKindLabel(r) {
  return r && r.item ? kindLabel(r.item.kind) : "资料";
}

export function rowTags(r) {
  var tags = r && r.item && Array.isArray(r.item.tags) ? r.item.tags : [];
  return tags.map(function (t) { return { text: String(t) }; });
}

export function rowMetaLine(r) {
  if (!r || !r.item) return "";
  var bits = [];
  if (r.item.updated) bits.push("更新 · " + fmtRelativeDate(r.item.updated));
  if (r.item.source) bits.push(r.item.source);
  return bits.join(" · ");
}

function iconFor(r) { return svgIcon(CAT_ICON[r.cat] || "ext", 16); }

/* 官方资源行：r = {kind:"official", id,title,summary,href,item,cat,primary,pick?}
   opts.preview=true 时只输出纯文本标题（首页分类卡预览：无条目级链接、无卡内独立响应）。 */
export function resourceRow(r, opts) {
  opts = opts || {};
  var preview = !!opts.preview;
  var it = r.item || {};
  var row = el("article", {
    class: "res-row directory-row is-official is-" + (r.cat || "official") + (it.pick ? " is-picked" : ""),
    "data-row": r.id || "",
    "data-kind": it.kind || "site"
  });
  var idx = el("span", { class: "res-index", "aria-hidden": "true" });
  idx.appendChild(iconFor(r));
  row.appendChild(idx);

  var main = el("div", { class: "res-main" });
  var head = el("div", { class: "res-head" });
  var titleAttrs = { class: "res-title" };
  if (!preview) titleAttrs.href = r.href || "#";
  var title = el(preview ? "span" : "a", titleAttrs);
  if (opts.tokens && opts.tokens.length) highlightInto(title, r.title || "", opts.tokens);
  else title.textContent = r.title || "";
  head.appendChild(title);
  if (it.pick) head.appendChild(el("span", { class: "res-badge is-featured" }, "精选"));
  head.appendChild(el("span", { class: "res-badge is-kind" }, kindLabel(it.kind)));
  main.appendChild(head);

  if (r.summary) {
    var p = el("p", { class: "res-sub" });
    if (opts.tokens && opts.tokens.length) highlightInto(p, r.summary, opts.tokens);
    else p.textContent = r.summary;
    main.appendChild(p);
  }

  var tags = rowTags(r);
  if (tags.length) {
    var ul = el("ul", { class: "res-tags" });
    tags.slice(0, 3).forEach(function (t) { ul.appendChild(el("li", { class: "res-tag" }, t.text)); });
    if (tags.length > 3) ul.appendChild(el("li", { class: "res-tag is-more" }, "+" + (tags.length - 3)));
    main.appendChild(ul);
  }
  row.appendChild(main);

  var side = el("div", { class: "res-side directory-side" });
  var note = resourceNote(it);
  if (note) side.appendChild(el("span", { class: "res-meta" }, note));
  if (it.source) side.appendChild(el("span", { class: "res-source" }, "出处 · " + it.source));
  if (it.updated) side.appendChild(el("span", { class: "res-updated" }, "更新 · " + it.updated));
  var primary = opts.primary || r.primary;
  if (!preview && primary && primary.href) {
    var go = el("a", {
      class: "res-action is-primary", href: primary.href, target: "_blank", rel: "noopener noreferrer",
      "aria-label": (primary.label || "打开资料") + " " + (r.title || "")
    }, (primary.label || "打开资料"));
    go.appendChild(svgIcon("ext", 12));
    side.appendChild(go);
  }
  if (!preview && r.href) side.appendChild(el("a", { class: "res-action is-quiet", href: r.href }, "详情"));
  row.appendChild(side);
  return row;
}
