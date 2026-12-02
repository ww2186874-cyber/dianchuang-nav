



































// 电创导航 · 成员社区 前端模块：stores（拆分 R4）
// 由 assets/app.js 逐字迁出（仅去掉原 IIFE 的两空格缩进，语句与注释文本不变）。
// 依赖方向见 docs/contracts/app-modules.md（由终验收尾轮建立）。
// 相对 import 一律带 .js；除 main 外不发起监听/启动等顶层副作用。

export function getExploreSeed() { return exploreSeed; }
export function bumpExploreSeed() { exploreSeed += 1; return exploreSeed; }
/* 离开探索页前记录滚动位置，返回时还原（只存内存）。 */
export function noteExploreRouteChange(hash) {
  if (explorePrevHash.indexOf("#/explore") === 0 && hash !== explorePrevHash) {
    exploreScroll = { hash: explorePrevHash, y: window.scrollY };
  }
  explorePrevHash = hash;
}
export function setExplorePrevHash(hash) { explorePrevHash = hash; }
/* 取出并清空待还原的滚动位置；不匹配返回 null。 */
export function takeExploreScroll(hash) {
  if (exploreScroll.hash !== hash) return null;
  var y = exploreScroll.y;
  exploreScroll = { hash: "", y: 0 };
  return y;
}

export var exploreCache = { rows: null, full: false, error: null, inflight: null, loadedAt: 0 };
export var exploreSeed = 1;                 /* 「换一批」只在点击时 +1；只存内存，前端不写 storage */
export var exploreScroll = { hash: "", y: 0 };
export var explorePrevHash = "";

export function invalidateExplore() {
  exploreCache.rows = null;
  exploreCache.error = null;
  exploreCache.inflight = null;
  exploreCache.loadedAt = 0;
  exploreCache.cursor = null;
  exploreCache.hasMore = false;
  exploreCache.total = 0;
  exploreCache.counts = null;
  exploreCache.key = "";
  exploreCache.loadingMore = false;
}

export var wikiCache = { routes: null, sites: null, error: null, inflight: null };

/* S110：资源库计数（posts_counts_published 首次进入取一次，与已加载行数解耦；invalidateWiki 失效） */
export var wikiCounts = { routes: null, sites: null, inflight: null };

/* S110：资源库会话辅助状态（URL 仍是筛选/搜索/排序唯一真相；这里只存返回恢复与「上次查看」） */
export var wikiSession = { lastViewId: "", listScrollY: 0, listHash: "", listRows: 0 };

/* S110 会话辅助（URL 仍是筛选/搜索/排序唯一真相）：
   wiki.js 每次绘制后 markWikiList(location.hash, 行数)；core 离开 wiki 进详情时 noteWikiScroll(scrollY)，
   并把被查看条目的 id 写进 wikiSession.lastViewId；回 wiki 时读 listHash/listScrollY 恢复。 */
export function markWikiList(hash, rows) {
  wikiSession.listHash = hash || "";
  wikiSession.listRows = Math.max(0, Math.round(rows || 0));
}
export function noteWikiScroll(y) {
  wikiSession.listScrollY = Math.max(0, Math.round(y || 0));
}
export function clearWikiLeave() {
  wikiSession.listHash = "";
  wikiSession.listScrollY = 0;
}
/* S111：成员主页来源辅助（「作品 / 资源分享」tab 的行进详情时记下来源 hash；详情页返回链一次性消费，
   只做 URL 记忆，不合并 #/p 与 #/u 的 canonical，也不改导航基建口径） */
export var profileSession = { listHash: "" };
export function noteProfileSource(hash) {
  profileSession.listHash = hash || "";
}
export function takeProfileSource() {
  var h = profileSession.listHash;
  profileSession.listHash = "";
  return h;
}
export function invalidateWiki() {
  wikiCache.routes = null;
  wikiCache.sites = null;
  wikiCache.error = null;
  wikiCache.inflight = null;
  wikiCache.q = null;
  wikiCache.routesCursor = null;
  wikiCache.sitesCursor = null;
  wikiCache.routesMore = false;
  wikiCache.sitesMore = false;
  wikiCache.loadingMore = false;
  wikiCounts.routes = null;
  wikiCounts.sites = null;
  wikiCounts.inflight = null;
  wikiSession.lastViewId = "";
  wikiSession.listScrollY = 0;
  wikiSession.listHash = "";
}

export function navData() {
  return (window.NAV_DATA && Array.isArray(window.NAV_DATA.categories)) ? window.NAV_DATA : { categories: [] };
}
export function navCat(id) {
  var cats = navData().categories;
  for (var i = 0; i < cats.length; i++) { if (cats[i] && cats[i].id === id) return cats[i]; }
  return null;
}
export function navHasContent(it) {
  return !!(it && it.title && (it.url || (Array.isArray(it.pack) && it.pack.length)));
}
export function navItemsOf(catId) {
  var cat = navCat(catId);
  return ((cat && Array.isArray(cat.items)) ? cat.items : []).filter(navHasContent);
}
export function resolveOfficialUrl(url) {
  var s = String(url || "").trim();
  if (!s) return s;
  if (/^https?:\/\//i.test(s) || /^\/\//.test(s)) return s;
  if (/^tools\//.test(s)) return "../" + s;
  if (/^\/(?!\/)/.test(s)) return ".." + s;
  return s;
}
export function navFind(id) {
  var cats = navData().categories;
  for (var i = 0; i < cats.length; i++) {
    var items = (cats[i] && Array.isArray(cats[i].items)) ? cats[i].items : [];
    for (var j = 0; j < items.length; j++) {
      var it = items[j];
      if (!navHasContent(it)) continue;
      if (it.id === id) return { cat: cats[i], item: it, packId: "" };
      var packs = Array.isArray(it.pack) ? it.pack : [];
      for (var k = 0; k < packs.length; k++) {
        if (packs[k] && packs[k].id === id) return { cat: cats[i], item: it, packId: id };
      }
    }
  }
  return null;
}
