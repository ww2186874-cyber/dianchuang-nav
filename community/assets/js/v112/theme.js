// 电创导航 · 主题（阶段 1：资源库页深色默认 + 用户开关）
// 叶子模块：只导出纯函数；不发请求、不监听系统偏好（阶段 2 全站化再引入）。

var KEY = "dc-theme";

function saved() {
  try {
    var v = localStorage.getItem(KEY);
    return v === "dark" || v === "light" ? v : "";
  } catch (_) { return ""; }
}

/* 阶段 1：用户选择 > 深色默认；不读系统偏好。 */
export function currentWikiTheme() {
  return saved() || "dark";
}

export function applyWikiTheme() {
  var t = currentWikiTheme();
  document.documentElement.setAttribute("data-theme", t);
  document.documentElement.style.colorScheme = t;
  if (document.body) document.body.classList.toggle("is-wiki-dark", t === "dark");
  return t;
}

export function toggleWikiTheme() {
  var next = currentWikiTheme() === "dark" ? "light" : "dark";
  try { localStorage.setItem(KEY, next); } catch (_) { /* private mode */ }
  applyWikiTheme();
  return next;
}

export function clearWikiTheme() {
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.style.colorScheme = "light";
  if (document.body) document.body.classList.remove("is-wiki-dark");
}