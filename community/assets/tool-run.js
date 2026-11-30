/* 电创导航 · 工具运行页（独立页，作用域 CSP 放宽内联；主站 CSP 不变）
 * 纪律：全部 DOM 写入用 textContent / setAttribute；绝不 innerHTML 注入不可信数据；
 *       postMessage 只认 event.source === iframe.contentWindow（记忆桥下一轮接入，此处留位）。
 */
(function () {
  "use strict";

  var cfg = window.COMMUNITY_CONFIG || {};
  var BASE = String(cfg.supabaseUrl || "").replace(/\/$/, "");
  var KEY = String(cfg.supabaseAnonKey || "");
  var MAX_HTML_BYTES = 2 * 1024 * 1024;

  var elTitle = document.getElementById("tool-title");
  var elAuthor = document.getElementById("tool-author");
  var elBack = document.getElementById("tool-back");
  var elSource = document.getElementById("tool-source");
  var elStatus = document.getElementById("tool-status");
  var host = document.getElementById("tool-frame-host");

  var SUSPICIOUS = /[<>"'\u0000-\u001f]/;

  function postIdFromUrl() {
    var q = new URLSearchParams(location.search);
    var id = (q.get("post") || "").trim();
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : "";
  }

  function setStatus(text) {
    elStatus.textContent = text;
    elStatus.hidden = false;
  }

  function fail(text) {
    host.hidden = true;
    host.replaceChildren();
    setStatus(text);
    document.title = "电创导航 · 工具运行";
  }

  async function apiGet(path) {
    var res = await fetch(BASE + "/rest/v1/" + path, {
      headers: { apikey: KEY, Authorization: "Bearer " + KEY }
    });
    if (!res.ok) throw new Error("http " + res.status);
    return res.json();
  }

  async function signAttachment(attachmentId) {
    var res = await fetch(BASE + "/functions/v1/attachment-download-url", {
      method: "POST",
      headers: { apikey: KEY, Authorization: "Bearer " + KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ attachment_id: attachmentId })
    });
    if (!res.ok) throw new Error("sign " + res.status);
    var body = await res.json();
    return body && body.data && body.data.url ? body.data.url : "";
  }

  function toBlobUrl(text) {
    return URL.createObjectURL(new Blob([text], { type: "text/html" }));
  }

  function mountFrame(blobUrl, postId) {
    var frame = document.createElement("iframe");
    frame.className = "tool-frame";
    frame.setAttribute("title", "工具运行沙箱");
    frame.setAttribute("sandbox", "allow-scripts allow-forms allow-modals allow-downloads");
    frame.setAttribute("referrerpolicy", "no-referrer");
    /* 记忆桥留位：宿主只认本 iframe 的消息；本轮不处理内容。
    window.addEventListener("message", function (e) {
      if (e.source !== frame.contentWindow) return;
      // TODO(S71): tool_states 桥
    }); */
    frame.src = blobUrl;
    host.replaceChildren(frame);
    host.hidden = false;
    elStatus.hidden = true;
  }

  async function run() {
    var postId = postIdFromUrl();
    if (!postId) { fail("工具不存在或未发布"); return; }
    elBack.setAttribute("href", "index.html#/p/" + encodeURIComponent(postId));

    var posts;
    try {
      posts = await apiGet("posts?id=eq." + encodeURIComponent(postId) + "&select=id,type,title,status,author_id");
    } catch (_) { fail("工具不存在或未发布"); return; }
    var post = posts && posts[0];
    if (!post || post.type !== "tool" || post.status !== "published") { fail("工具不存在或未发布"); return; }

    var title = typeof post.title === "string" ? post.title : "";
    elTitle.textContent = SUSPICIOUS.test(title) ? title.replace(/[<>]/g, "") : title;
    document.title = "电创导航 · " + elTitle.textContent;

    if (post.author_id) {
      try {
        var people = await apiGet("profiles?id=eq." + encodeURIComponent(post.author_id) + "&select=nickname");
        var nick = people && people[0] && typeof people[0].nickname === "string" ? people[0].nickname : "";
        if (nick) {
          elAuthor.textContent = nick;
          var link = document.createElement("a");
          link.className = "tool-author-link";
          link.setAttribute("href", "index.html#/u/" + encodeURIComponent(post.author_id));
          link.textContent = nick;
          elAuthor.replaceChildren(link);
        }
      } catch (_) { /* 作者读取失败不阻断运行 */ }
    }

    var atts;
    try {
      atts = await apiGet("attachments?post_id=eq." + encodeURIComponent(postId) + "&kind=eq.post_file&select=id,mime_type,status,size_bytes");
    } catch (_) { fail("工具不存在或未发布"); return; }
    var htmls = (atts || []).filter(function (a) { return a.mime_type === "text/html" && a.status === "ready"; });
    if (htmls.length !== 1) { fail("工具不存在或未发布"); return; }
    if (htmls[0].size_bytes > MAX_HTML_BYTES) { fail("工具超过 2 MB"); return; }

    var signed;
    try { signed = await signAttachment(htmls[0].id); } catch (_) { fail("工具加载失败"); return; }
    if (!signed) { fail("工具加载失败"); return; }

    var res;
    try { res = await fetch(signed); } catch (_) { fail("工具加载失败"); return; }
    if (!res.ok) { fail("工具加载失败"); return; }
    var text;
    try { text = await res.text(); } catch (_) { fail("工具加载失败"); return; }
    if (!text) { fail("工具加载失败"); return; }

    elSource.setAttribute("href", signed);
    elSource.hidden = false;
    mountFrame(toBlobUrl(text), postId);
  }

  run();
})();