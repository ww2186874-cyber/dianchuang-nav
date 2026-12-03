// 电创导航 · 全站主题（阶段 2：html[data-theme] + dc-theme 持久化）
// 叶子模块：只导出纯函数；不发请求、不读系统偏好（阶段 2 按契约保持“用户选择 > 深色默认”）。

var KEY = "dc-theme";

function saved() {
  try {
    var v = localStorage.getItem(KEY);
    return v === "dark" || v === "light" ? v : "";
  } catch (_) { return ""; }
}

export function currentTheme() {
  return saved() || "dark";
}

export function applyTheme() {
  var t = currentTheme();
  var root = document.documentElement;
  root.setAttribute("data-theme", t);
  root.style.colorScheme = t;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", t === "dark" ? "#0e1116" : "#f2ebdf");
  return t;
}

export function initTheme() {
  return applyTheme();
}

export function toggleTheme() {
  var next = currentTheme() === "dark" ? "light" : "dark";
  try { localStorage.setItem(KEY, next); } catch (_) { /* private mode */ }
  return applyTheme();
}