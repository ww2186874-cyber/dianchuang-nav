# -*- coding: utf-8 -*-
"""电创导航 · 产品官网式首页原型（previews/06-product-landing，仅桌面）· file:// 浏览器实测
用法：python verify.py [--shots]
第四轮（导航统一）：顶栏改统一全局导航「首页/社区探索/知识库/关于」（首页激活态），内容入口/成员作品
降为独立内容按钮组；学习路线作品卡改指 08 完整路线；
头像菜单「我的主页」→08 当前演示身份公开主页、「个人工作台」→07 #/me、我的内容/账号状态/管理台→07 tab；
演示身份用 localStorage 共享（默认匿名，不存真实资料/会话）。第三轮知识库入口回归保留。
第五轮（信息架构分工，2026-11-25）：「学习路线」入口改指 08 知识库 #/wiki（知识库只做路线聚合）；
「网站与工具」入口改指 07 社区 #/explore?cat=tools（社区承担工具/站点/资源分享）；
导航矩阵中的 07 成员详情改用非路线条目（路线详情只在 08）；新增无旧站点目录/旧学习路线筛选入口断言。
第六轮（交流在社区、资料沉淀在知识库）：网站与工具入口改回 08 `#/wiki?tab=sites`；首页增加器件与手册、
工具与站点、课业传承的知识库注脚链接；项目作品/讨论仍进 07；08 知识库路线与资料分类均可直达并可后退。
四个上下文：1440×1000 桌面 / 1920×1080 过渡 / 2552×1308 实际验收 / 1440×1000 reduced-motion。
不做手机测试（本轮仅桌面）。--shots 在全部断言通过后生成交付截图。
结果写入 verify-results.json。只读写本目录（导航验证会真实打开 ../07、../08 原型并后退返回）。
首屏布局/视觉/滚动动效断言与第一轮一致（用户已认可，不改）。
"""
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
URL = HERE.as_uri() + "/index.html"
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
C07 = "../07-community-explore/index.html"
C08 = "../08-knowledge-profiles/index.html"
IDENTITY_KEY = "dc-nav-demo-identity-v1"

RESULTS = []
ERRORS = []
DOWNLOADS = []


def check(name, ok, detail=""):
    RESULTS.append({"name": name, "ok": bool(ok), "detail": str(detail)})
    print(("PASS " if ok else "FAIL ") + name + ("  | " + str(detail) if detail else ""))


def attach(page, tag):
    page.on("pageerror", lambda e: ERRORS.append(f"[{tag}] {e}"))
    page.on("download", lambda d: DOWNLOADS.append(d.suggested_filename))


def no_overflow(page, label):
    m = page.evaluate(
        "() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth,"
        " bsw: document.body.scrollWidth})"
    )
    check(f"无横向溢出 {label}", m["sw"] <= m["iw"] and m["bsw"] <= m["iw"], m)


def revealed(page):
    return page.evaluate(
        "() => ({total: document.querySelectorAll('[data-reveal]').length,"
        " done: document.querySelectorAll('[data-reveal].is-revealed').length})"
    )


def top_of(page, sel):
    return page.evaluate(f"() => document.querySelector('{sel}').getBoundingClientRect().top + window.scrollY")


def back_to_06(page):
    """后退返回 06 并确保菜单收起（bfcache 可能保留菜单打开态）。"""
    page.go_back()
    page.wait_for_url(lambda u: "06-product-landing" in u)
    page.locator("#hero-title").wait_for()
    if page.evaluate("() => !document.getElementById('account-menu').hidden"):
        page.click("#hero-title")
        page.wait_for_timeout(120)


def scroll_to(page, sel):
    page.evaluate(f"window.scrollTo(0, document.querySelector('{sel}').getBoundingClientRect().top + window.scrollY - 320)")
    page.wait_for_timeout(700)


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=EDGE, headless=True)

        # ═══════════ 桌面 1440×1000 ═══════════
        ctx = browser.new_context(viewport={"width": 1440, "height": 1000})
        page = ctx.new_page()
        attach(page, "desktop")

        # —— 首屏错峰淡入（与第一轮一致，不改） ——
        page.goto(URL, wait_until="domcontentloaded")
        early = page.evaluate(
            "() => [...document.querySelectorAll('.hero-in')].map(e => parseFloat(getComputedStyle(e).opacity))"
        )
        check("首屏早期-opacity 错峰未齐（h1/note < 0.9）", early[1] < 0.9 and early[4] < 0.9, early)
        page.wait_for_timeout(1600)
        late = page.evaluate(
            "() => [...document.querySelectorAll('.hero-in')].map(e => parseFloat(getComputedStyle(e).opacity))"
        )
        check("首屏 1.6s 后全部可见", all(o == 1 for o in late), late)
        anim = page.evaluate(
            "() => [...document.querySelectorAll('.hero-in')].map(e => {const s = getComputedStyle(e);"
            " return {name: s.animationName, delay: s.animationDelay, fill: s.animationFillMode};})"
        )
        delays = [float(a["delay"].rstrip("s")) for a in anim]
        check("首屏动画=hero-rise 且延迟严格递增（错峰）",
              all(a["name"] == "hero-rise" and a["fill"] == "both" for a in anim)
              and all(delays[i] < delays[i + 1] for i in range(len(delays) - 1)), anim)

        # —— 基础与顶栏（第二轮：进入社区→07） ——
        check("0 JS 错误（桌面至今）", len(ERRORS) == 0, ERRORS)
        check("品牌 logo 加载", page.evaluate("() => {const i = document.querySelector('.brand img'); return i.complete && i.naturalWidth > 0;}"))
        check("DC Title 字体可用", page.evaluate("() => document.fonts.check('16px \"DC Title\"', '电')"))
        nav = page.evaluate(
            "() => [...document.querySelectorAll('.topnav a')].map(a => ({t: a.textContent, h: a.getAttribute('href'),"
            " n: a.dataset.nav, cur: a.getAttribute('aria-current'), act: a.classList.contains('is-active')}))"
        )
        check("顶栏全局导航恰 3 项=首页/社区探索/知识库（顺序统一）",
              [n["t"] for n in nav] == ["首页", "社区探索", "知识库"], nav)
        check("全局导航目的地=06/07#explore/08#wiki",
              [n["h"] for n in nav] == ["#top", C07 + "#/explore", C08 + "#/wiki"], nav)
        check("06 首页激活态（is-active + aria-current=page，其余不激活）",
              nav[0]["act"] and nav[0]["cur"] == "page"
              and all((not n["act"]) and not n["cur"] for n in nav[1:]), nav)
        check("顶栏无关于/旧本页动作/黑色进入社区", page.evaluate(
            "() => !document.querySelector('a[data-nav=about], .top-local, #community-link')"
            " && !document.querySelector('.topnav').textContent.includes('关于')"))
        check("首页个人工作台按钮存在且链 07 #/me", page.evaluate(
            "() => {const a=document.getElementById('me-link');"
            " return !!a && a.textContent === '个人工作台' && a.getAttribute('href') === '../07-community-explore/index.html#/me';}"))
        check("首页顶栏发布内容按钮链 07 compose", page.evaluate(
            "() => {const a=document.getElementById('publish-top');"
            " return !!a && a.textContent === '发布内容'"
            " && a.getAttribute('href') === '../07-community-explore/index.html#/explore?compose=1';}"))
        check("个人中心按钮存在", page.locator("#account-btn").count() == 1)
        check("首页无工作台密集列表（.result-card=0）", page.locator(".result-card").count() == 0)
        check("顶栏三列布局：主导航光学居中、动作右对齐", page.evaluate(
            "() => {const inner=document.querySelector('.topbar-inner').getBoundingClientRect();"
            " const nav=document.querySelector('.topnav').getBoundingClientRect();"
            " const act=document.querySelector('.top-actions').getBoundingClientRect();"
            " const pad=parseFloat(getComputedStyle(document.querySelector('.topbar-inner')).paddingRight);"
            " return Math.abs((nav.left+nav.right)/2-(inner.left+inner.right)/2) < 2"
            " && Math.abs((inner.right-pad)-act.right) < 2;}"))
        check("页面文案无「控制台」残留", page.evaluate("() => !document.body.innerText.includes('控制台')"))
        hrefs = page.evaluate("() => [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href'))")
        dead = [h for h in hrefs if h.startswith("../") and not (HERE / h.split("#")[0]).resolve().exists()]
        check("相对链接目标文件均存在（不死链）", not dead, dead)
        page.click("#publish-top")
        page.wait_for_url(lambda u: "07-community-explore" in u)
        page.wait_for_timeout(300)
        check("首页顶栏发布内容→07 并打开发布说明", page.evaluate(
            "() => !document.getElementById('dialog-backdrop').hidden"
            " && document.getElementById('dialog-title').textContent.indexOf('发布') === 0"))
        back_to_06(page)

        # —— 首屏内容 ——
        hero = page.evaluate(
            "() => ({eyebrow: document.querySelector('.eyebrow').textContent,"
            " h1: document.getElementById('hero-title').textContent,"
            " sub: document.querySelector('.hero-sub').textContent,"
            " primary: document.getElementById('hero-community').textContent,"
            " primaryHref: document.getElementById('hero-community').getAttribute('href'),"
            " ghost: document.querySelector('.hero-cta .btn-ghost').getAttribute('href')})"
        )
        check("eyebrow=大学生电子创新协会", "大学生电子创新协会" in hero["eyebrow"], hero["eyebrow"])
        check("主标题明确（不改）", "电创导航" in hero["h1"] and "让动手更快开始" in hero["h1"], hero["h1"])
        check("一句真实说明（不改）",
              all(k in hero["sub"] for k in ["板子", "驱动", "学习路线", "成员作品", "一个地方"]), hero["sub"])
        check("主按钮=进入社区→07 探索", hero["primary"] == "进入社区" and hero["primaryHref"] == C07 + "#/explore", hero)
        check("次按钮=查看成员作品→#works（不改）", hero["ghost"] == "#works", hero["ghost"])
        check("浮动标签 4 个且含四类名（不改）", page.evaluate(
            "() => [...document.querySelectorAll('.float-tag')].map(t => t.textContent.trim())"
        ) == ["板子", "驱动", "学习路线", "成员作品"])
        no_overflow(page, "1440 首屏")
        base_layout = page.evaluate(
            "() => ({inner: document.querySelector('.hero-inner').getBoundingClientRect().width,"
            " title: parseFloat(getComputedStyle(document.getElementById('hero-title')).fontSize),"
            " grid: document.querySelector('.entry-grid').getBoundingClientRect().width})"
        )
        check("1440：已认可布局不回归（首屏文本≈750、标题 64、入口区≈1056）",
              740 <= base_layout["inner"] <= 780 and abs(base_layout["title"] - 64) <= 1
              and 1040 <= base_layout["grid"] <= 1070, base_layout)
        check("1440：首屏占满视口且下一 section 不露出", page.evaluate(
            "() => document.querySelector('#entries').getBoundingClientRect().top >= innerHeight - 1"))

        # —— 滚动跃出（与第一轮一致，不改） ——
        r0 = revealed(page)
        check("reveal 总数 9（头2+入口4+卡3）", r0["total"] == 9, r0)
        check("加载时首屏以下全部未跃出（IO 门控，非一载全现）", r0["done"] == 0, r0)
        check("成员作品卡 3 张（演示数据渲染）", page.locator(".work-card").count() == 3)
        check("作品卡均带成员分享·演示标识", page.evaluate(
            "() => [...document.querySelectorAll('.work-card')].every(c => c.querySelector('.badge-member').textContent.includes('成员分享') && c.querySelector('.badge-member').textContent.includes('演示'))"))
        check("作品卡链接：板子/驱动→07 详情，学习路线→08 完整路线",
              page.evaluate(
                  "() => [...document.querySelectorAll('.work-card')].map(c => c.getAttribute('href'))"
              ) == [C07 + "#/i/m-stm32-min-system", C07 + "#/i/m-esp32-driver",
                    C08 + "#/u/c/route/m-starter-route"])
        check("作品卡文案：路线卡=在知识库查看完整路线，其余=在社区查看", page.evaluate(
            "() => [...document.querySelectorAll('.work-go')].map(e => e.textContent.trim().split('\\n')[0])"
        ) == ["在社区查看", "在社区查看", "在知识库查看完整路线"])
        check("入口 tile 4 个：项目→07 分类，学习路线/网站与工具→08 知识库", page.evaluate(
            "() => [...document.querySelectorAll('.entry')].map(c => [c.querySelector('.entry-name').textContent, c.getAttribute('href')])"
        ) == [["板子", C07 + "#/explore?cat=hardware"], ["驱动与代码", C07 + "#/explore?cat=software"],
              ["学习路线", C08 + "#/wiki"],
              ["网站与工具", C08 + "#/wiki?tab=sites"]])
        check("首页无旧社区静态资料/学习路线筛选入口（资料统一到知识库）", page.evaluate(
            "() => [...document.querySelectorAll('a[href]')].every(a => {const h = a.getAttribute('href');"
            " return !h.includes('cat=learning') && !h.includes('cat=tools') && !h.includes('cat=heritage') && !h.includes('cat=docs');})"))

        entries_top = top_of(page, "#entries")
        works_top = top_of(page, "#works")
        page.evaluate(f"window.scrollTo(0, {entries_top - 320})")
        page.wait_for_timeout(1000)
        r1 = revealed(page)
        check("滑到入口区：4 tile 跃出", page.evaluate(
            "() => [...document.querySelectorAll('.entry-grid > [data-reveal]')].every(e => e.classList.contains('is-revealed'))"))
        check("滑到入口区：作品卡仍未跃出（渐进顺序）", page.evaluate(
            "() => [...document.querySelectorAll('.works-grid > [data-reveal]')].every(e => !e.classList.contains('is-revealed'))"))
        stag1 = page.evaluate(
            "() => [...document.querySelectorAll('.entry-grid > [data-reveal]')].map(e => getComputedStyle(e).transitionDelay)"
        )
        check("入口组内错峰 0/90/180/270ms", stag1 == ["0s", "0.09s", "0.18s", "0.27s"], stag1)

        page.evaluate(f"window.scrollTo(0, {works_top - 320})")
        page.wait_for_timeout(1000)
        r2 = revealed(page)
        check("滑到作品区：3 卡跃出", page.evaluate(
            "() => [...document.querySelectorAll('.works-grid > [data-reveal]')].every(e => e.classList.contains('is-revealed'))"))
        check("跃出数量随滚动递增", r0["done"] < r1["done"] < r2["done"], {"r0": r0, "r1": r1, "r2": r2})
        stag2 = page.evaluate(
            "() => [...document.querySelectorAll('.works-grid > [data-reveal]')].map(e => getComputedStyle(e).transitionDelay)"
        )
        check("作品组内错峰 0/90/180ms", stag2 == ["0s", "0.09s", "0.18s"], stag2)
        trans = page.evaluate(
            "() => {const s = getComputedStyle(document.querySelector('.works-grid > [data-reveal]'));"
            " return {prop: s.transitionProperty, dur: s.transitionDuration};}"
        )
        check("跃出=opacity+transform 小位移过渡", "opacity" in trans["prop"] and "transform" in trans["prop"] and "0.65s" in trans["dur"], trans)

        page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
        page.wait_for_timeout(1000)
        r3 = revealed(page)
        check("滑到底：9/9 全部跃出", r3["done"] == 9, r3)
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(400)
        check("回顶后已跃出内容保持可见（一次性）", revealed(page)["done"] == 9)
        foot = page.evaluate(
            "() => {const cards=[...document.querySelectorAll('.work-card')];"
            " const last=cards[cards.length-1].getBoundingClientRect();"
            " const f=document.querySelector('.footer').getBoundingClientRect();"
            " return {lastBottom:last.bottom, footerTop:f.top, footerBottom:f.bottom,"
            " scrollH:document.body.scrollHeight, vh:innerHeight};}"
        )
        check("1440 底部：作品卡完整、与 footer 有间距、footer 完整可见",
              foot["lastBottom"] + 40 <= foot["footerTop"]
              and foot["footerTop"] >= 0 and foot["footerBottom"] <= foot["scrollH"] + 1, foot)
        no_overflow(page, "1440 滑到底")

        # —— 锚点平滑滚动（不改） ——
        check("html scroll-behavior=smooth", page.evaluate("() => getComputedStyle(document.documentElement).scrollBehavior") == "smooth")
        page.evaluate("location.hash = '#works'")
        page.wait_for_timeout(900)
        check("锚点 #works 仍可用", page.evaluate("() => location.hash") == "#works"
              and page.evaluate("() => window.scrollY") > 800)

        # —— 键盘焦点可见（不改） ——
        page.evaluate("window.scrollTo(0, 0)")
        page.evaluate("() => document.activeElement.blur()")
        focused = None
        for _ in range(10):
            page.keyboard.press("Tab")
            focused = page.evaluate(
                "() => {const a = document.activeElement; return {tag: a.tagName, cls: a.className,"
                " fv: a.matches(':focus-visible'), ow: getComputedStyle(a).outlineWidth};}"
            )
            if focused["tag"] == "A" and "topnav" in str(page.evaluate("() => document.activeElement.parentElement.className")):
                break
        check("键盘 Tab 焦点可见（:focus-visible + 2px 描边）", focused["fv"] and focused["ow"] == "2px", focused)

        # —— 个人中心菜单（我的主页→08；个人工作台/内容/状态→07）+ 登录说明对话框 ——
        page.click("#account-btn")
        page.wait_for_timeout(250)
        check("菜单打开+aria-expanded", page.evaluate(
            "() => !document.getElementById('account-menu').hidden && document.getElementById('account-btn').getAttribute('aria-expanded') === 'true'"))
        check("默认演示身份=匿名访客（新上下文未写入身份键）", page.evaluate(
            "() => document.getElementById('menu-head').textContent.includes('匿名访客')"
            " && document.querySelector('.identity-row[data-identity=anon]').getAttribute('aria-checked') === 'true'"
            " && !localStorage.getItem('dc-nav-demo-identity-v1')"))
        check("菜单打开后焦点落首项", page.evaluate("() => document.activeElement.textContent") == "我的主页")
        menu_map = page.evaluate(
            "() => [...document.querySelectorAll('#account-menu .menu-item')].map(b => ({t: b.textContent.trim(),"
            " tag: b.tagName, h: b.getAttribute('href'), hidden: b.hidden, id: b.id, ident: b.dataset.identity || ''}))"
        )
        by_id = {m["id"]: m for m in menu_map if m["id"]}
        check("菜单：我的主页为按钮（按身份决定 08 主页/登录说明），个人工作台=07#/me",
              by_id["menu-profile"]["tag"] == "BUTTON"
              and by_id["menu-workspace"]["h"] == C07 + "#/me", by_id)
        check("菜单：我的内容/账号状态=07 对应 tab，管理台仅管理员显示",
              by_id["menu-content"]["h"] == C07 + "#/me?tab=content"
              and by_id["menu-status"]["h"] == C07 + "#/me?tab=status"
              and by_id["menu-admin"]["hidden"] and by_id["menu-workspace"]["h"] == C07 + "#/me", by_id)
        page.keyboard.press("ArrowDown")
        check("ArrowDown 循环到第二项（个人工作台）", page.evaluate("() => document.activeElement.textContent") == "个人工作台")
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        check("Esc 关菜单且焦点归还头像钮", page.evaluate(
            "() => document.getElementById('account-menu').hidden && document.activeElement.id === 'account-btn'"))
        no_overflow(page, "1440 菜单开")

        page.click("#account-btn")
        page.click("#menu-auth")
        page.wait_for_timeout(250)
        dlg = page.evaluate(
            "() => ({open: !document.getElementById('dialog-backdrop').hidden,"
            " title: document.getElementById('dialog-title').textContent,"
            " badge: document.querySelector('.demo-badge').textContent,"
            " inert: document.querySelector('main').hasAttribute('inert'),"
            " focus: document.activeElement.id})"
        )
        check("登录说明对话框：标题+原型标记+inert+焦点", dlg["open"] and dlg["title"] == "登录 / 注册"
              and "原型演示" in dlg["badge"] and "未连接后端" in dlg["badge"] and dlg["inert"] and dlg["focus"] == "dialog-close", dlg)
        for _ in range(3):
            page.keyboard.press("Tab")
        check("对话框 Tab 焦点圈定", page.evaluate("() => document.getElementById('dialog').contains(document.activeElement)"))
        no_overflow(page, "1440 对话框开")
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        check("Esc 关对话框+去 inert+焦点归还头像钮", page.evaluate(
            "() => document.getElementById('dialog-backdrop').hidden && !document.querySelector('main').hasAttribute('inert') && document.activeElement.id === 'account-btn'"))
        page.click("#account-btn")
        page.click("#hero-title")
        page.wait_for_timeout(150)
        check("外点关闭菜单", page.evaluate("() => document.getElementById('account-menu').hidden"))

        # —— 全部入口真实可达：07 渲染 + 后退返回 06 ——
        page.evaluate("window.scrollTo(0, 0)")
        page.click("#hero-community")
        page.wait_for_url(lambda u: "07-community-explore" in u)
        page.locator(".feed-link").first.wait_for()
        check("首屏进入社区→07 探索 10 条", page.evaluate("() => location.hash") == "#/explore"
              and page.locator(".feed-link").count() == 10)
        back_to_06(page)

        for cat, n, label in [("hardware", 3, "板卡"), ("software", 3, "驱动")]:
            scroll_to(page, "#entries")
            page.click(f'.entry[href$="cat={cat}"]')
            page.wait_for_url(lambda u: "07-community-explore" in u)
            page.locator(".feed-link").first.wait_for()
            st = page.evaluate(
                "() => ({hash: location.hash, n: document.querySelectorAll('.feed-link').length,"
                " chip: (document.querySelector('#cat-filters .chip.is-active') || {}).textContent || '',"
                " active: document.querySelector('.topnav a[data-nav=explore]').classList.contains('is-active')})"
            )
            check(f"入口 {cat}→07 筛选 {n} 条且 chip 激活", st["hash"] == f"#/explore?cat={cat}"
                  and st["n"] == n and label in st["chip"] and st["active"], st)
            back_to_06(page)

        # 学习路线入口：知识库只做结构化路线聚合（不进 07 分类筛选）
        scroll_to(page, "#entries")
        page.click('.entry[href$="/08-knowledge-profiles/index.html#/wiki"]')
        page.wait_for_url(lambda u: "08-knowledge-profiles" in u)
        page.locator(".route-card").first.wait_for()
        st = page.evaluate(
            "() => ({hash: location.hash, n: document.querySelectorAll('.route-card').length,"
            " active: document.querySelector('.topnav a[data-nav=wiki]').classList.contains('is-active'),"
            " tabs: [...document.querySelectorAll('.wiki-tab')].map(b => b.dataset.tab),"
            " selected: document.getElementById('wiki-tab-routes').getAttribute('aria-selected')})"
        )
        check("学习路线入口→08#/wiki 路线聚合（2 条、知识库激活、路线 tab 默认）",
              st["hash"] == "#/wiki" and st["n"] == 2 and st["active"]
              and st["tabs"] == ["routes", "docs", "sites", "heritage"]
              and st["selected"] == "true", st)
        back_to_06(page)

        # 网站与工具入口：知识库「工具与站点」分类（2 官方工具 + 1 成员站点）
        scroll_to(page, "#entries")
        page.click('.entry[href$="wiki?tab=sites"]')
        page.wait_for_url(lambda u: "08-knowledge-profiles" in u)
        page.locator("#resource-list-sites .tool-card").first.wait_for()
        st = page.evaluate(
            "() => ({hash: location.hash, n: document.querySelectorAll('#resource-list-sites .tool-card').length,"
            " tab: document.getElementById('wiki-tab-sites').getAttribute('aria-selected'),"
            " active: document.querySelector('.topnav a[data-nav=wiki]').classList.contains('is-active'),"
            " logo: document.querySelector('.brand').getAttribute('href')})"
        )
        check("网站与工具→08#/wiki?tab=sites 3 项工具/站点且知识库激活",
              st["hash"] == "#/wiki?tab=sites" and st["n"] == 3 and st["tab"] == "true" and st["active"], st)
        check("08 品牌 logo 真实链接 06 首页", st["logo"] == "../06-product-landing/index.html", st["logo"])
        back_to_06(page)

        for mid, title in [("m-stm32-min-system", "STM32 最小系统板"), ("m-esp32-driver", "ESP32 驱动")]:
            scroll_to(page, "#works")
            page.click(f'.work-card[href$="#/i/{mid}"]')
            page.wait_for_url(lambda u: "07-community-explore" in u)
            page.locator("#detail-title").wait_for()
            st = page.evaluate(
                "() => ({hash: location.hash, title: document.getElementById('detail-title').textContent})"
            )
            check(f"作品卡→07 独立详情 {mid}", st["hash"] == f"#/i/{mid}" and st["title"] == title, st)
            back_to_06(page)

        # 学习路线作品卡：以 08 完整路线为 canonical（不再进 07 简版详情）
        scroll_to(page, "#works")
        page.click('.work-card[href$="/route/m-starter-route"]')
        page.wait_for_url(lambda u: "08-knowledge-profiles" in u)
        page.locator("#route-title").wait_for()
        st = page.evaluate(
            "() => ({hash: location.hash, title: document.getElementById('route-title').textContent,"
            " stages: document.querySelectorAll('.stage-block').length,"
            " active: document.querySelector('.topnav a[data-nav=wiki]').classList.contains('is-active'),"
            " cur: document.querySelector('.topnav a[data-nav=wiki]').getAttribute('aria-current'),"
            " back: (document.getElementById('back-link') || {}).textContent || ''})"
        )
        check("路线作品卡→08 完整路线（4 阶段，知识库导航激活）",
              st["hash"] == "#/u/c/route/m-starter-route" and st["title"] == "入门路线"
              and st["stages"] == 4 and st["active"] and st["cur"] == "page", st)
        check("08 冷加载路线：返回链接指向作者主页（不误导回知识库）", "联调测试C的主页" in st["back"], st["back"])
        back_to_06(page)

        page.evaluate("window.scrollTo(0, 0)")
        page.click('.topnav a[href$="#/wiki"]')
        page.wait_for_url(lambda u: "08-knowledge-profiles" in u)
        page.locator(".route-card").first.wait_for()
        st = page.evaluate(
            "() => ({hash: location.hash, title: document.getElementById('wiki-title').textContent,"
            " n: document.querySelectorAll('.route-card').length,"
            " active: document.querySelector('.topnav a[data-nav=wiki]').classList.contains('is-active')})"
        )
        check("知识库→08#wiki 渲染路线卡且导航激活", st["hash"] == "#/wiki" and st["title"] == "知识库"
              and st["n"] > 0 and st["active"], st)
        back_to_06(page)

        # —— 演示身份与账号菜单目的地（06/07/08 共用 localStorage 身份，默认匿名） ——
        page.evaluate("window.scrollTo(0, 0)")
        page.click("#account-btn")
        page.click('.identity-row[data-identity="c"]')
        page.wait_for_timeout(200)
        st = page.evaluate(
            "() => ({head: document.getElementById('menu-head').textContent,"
            " checked: document.querySelector('.identity-row[data-identity=c]').getAttribute('aria-checked'),"
            " stored: localStorage.getItem('dc-nav-demo-identity-v1'),"
            " avatar: document.querySelector('#account-btn .avatar-initial')?.textContent || '',"
            " open: !document.getElementById('account-menu').hidden})"
        )
        check("切换演示身份 C：菜单保持打开、勾选、头像首字、写入共享身份键",
              "联调测试C" in st["head"] and st["checked"] == "true" and st["stored"] == "c"
              and st["avatar"] == "C" and st["open"], st)
        page.click("#menu-profile")
        page.wait_for_url(lambda u: "08-knowledge-profiles" in u)
        page.locator("#profile-title").wait_for()
        st = page.evaluate(
            "() => ({hash: location.hash, title: document.getElementById('profile-title').textContent,"
            " head: document.getElementById('menu-head').textContent,"
            " active: document.querySelector('.topnav a[data-nav=wiki]').classList.contains('is-active'),"
            " cur: document.querySelector('.topnav a[data-nav=wiki]').getAttribute('aria-current')})"
        )
        check("06 我的主页→08 #/u/c 公开主页，08 继承同一演示身份 C",
              st["hash"] == "#/u/c" and st["title"].startswith("联调测试C") and "联调测试C" in st["head"], st)
        check("08 个人主页顶栏知识库激活（含 aria-current）", st["active"] and st["cur"] == "page", st)
        back_to_06(page)

        scroll_to(page, "#top")
        page.evaluate("window.scrollTo(0, 0)")
        page.click("#account-btn")
        page.click("#menu-workspace")
        page.wait_for_url(lambda u: "07-community-explore" in u)
        page.locator("#me-title").wait_for()
        st = page.evaluate(
            "() => ({hash: location.hash, title: document.getElementById('me-title').textContent,"
            " head: document.getElementById('menu-head').textContent,"
            " nav: document.querySelector('.topnav a[data-nav=explore]').classList.contains('is-active'),"
            " me: document.getElementById('me-link').classList.contains('is-active'),"
            " sub: (document.querySelector('.me-sub') || {}).textContent || ''})"
        )
        check("06 个人工作台→07 #/me（工作台单独激活、社区探索不误激活、身份一致）",
              st["hash"] == "#/me" and st["title"] == "个人工作台" and (not st["nav"]) and st["me"]
              and "联调测试C" in st["sub"], st)
        back_to_06(page)

        for label, tab in [("我的内容", "content"), ("账号状态", "status")]:
            page.evaluate("window.scrollTo(0, 0)")
            page.click("#account-btn")
            page.click(f'.menu-item[href$="tab={tab}"]')
            page.wait_for_url(lambda u: "07-community-explore" in u)
            page.locator("#me-title").wait_for()
            st = page.evaluate(
                "() => ({hash: location.hash, title: document.getElementById('me-title').textContent,"
                " tab: (document.querySelector('.me-tab[aria-selected=\"true\"]') || {}).dataset?.tab || null})"
            )
            check(f"个人中心 {label}→07 工作台 tab={tab}", st["hash"] == f"#/me?tab={tab}"
                  and st["title"] == "个人工作台" and st["tab"] == tab, st)
            back_to_06(page)

        # 管理员身份：管理台入口出现，指向 07 #/me?tab=admin
        page.evaluate("window.scrollTo(0, 0)")
        page.click("#account-btn")
        page.click('.identity-row[data-identity="admin"]')
        page.wait_for_timeout(150)
        st = page.evaluate(
            "() => ({adminHidden: document.getElementById('menu-admin').hidden,"
            " adminHref: document.getElementById('menu-admin').getAttribute('href'),"
            " checked: document.querySelector('.identity-row[data-identity=admin]').getAttribute('aria-checked')})"
        )
        check("管理员演示身份：管理台入口出现且指向 07 工作台 admin tab",
              (not st["adminHidden"]) and st["adminHref"] == C07 + "#/me?tab=admin" and st["checked"] == "true", st)
        page.click("#menu-admin")
        page.wait_for_url(lambda u: "07-community-explore" in u)
        page.locator("#me-title").wait_for()
        st = page.evaluate(
            "() => ({hash: location.hash, tab: (document.querySelector('.me-tab[aria-selected=\"true\"]') || {}).dataset?.tab || null,"
            " admin: !!document.getElementById('admin-row') || document.body.innerText.includes('管理台 · 事后管理')})"
        )
        check("06 管理台→07 #/me?tab=admin（管理员演示身份）",
              st["hash"] == "#/me?tab=admin" and st["tab"] == "admin" and st["admin"], st)
        back_to_06(page)

        # 恢复匿名：我的主页→登录说明对话框，不伪造主页
        page.evaluate("window.scrollTo(0, 0)")
        page.click("#account-btn")
        page.click('.identity-row[data-identity="anon"]')
        page.wait_for_timeout(120)
        page.click("#menu-profile")
        page.wait_for_timeout(200)
        st = page.evaluate(
            "() => ({open: !document.getElementById('dialog-backdrop').hidden,"
            " title: document.getElementById('dialog-title').textContent,"
            " stored: localStorage.getItem('dc-nav-demo-identity-v1')})"
        )
        check("匿名身份点「我的主页」→登录说明对话框（不伪造成功/主页）",
              st["open"] and st["title"] == "登录 / 注册" and st["stored"] == "anon", st)
        page.keyboard.press("Escape")
        page.wait_for_timeout(120)

        # —— 跨 06/07/08 导航矩阵：标签/目的地/激活态/品牌 logo 统一 ——
        mp = ctx.new_page()
        attach(mp, "matrix")
        U07 = (HERE.parent / "07-community-explore" / "index.html").as_uri()
        U08 = (HERE.parent / "08-knowledge-profiles" / "index.html").as_uri()
        matrix_cases = [
            ("06 首页", URL, ["home"], False),
            ("07 社区探索", U07 + "#/explore", ["explore"], False),
            ("07 成员详情", U07 + "#/i/m-stm32-min-system", ["explore"], False),
            ("07 个人工作台", U07 + "#/me", [], True),
            ("08 知识库", U08 + "#/wiki", ["wiki"], False),
            ("08 成员主页", U08 + "#/u/c", ["wiki"], False),
            ("08 路线详情", U08 + "#/u/c/route/m-starter-route", ["wiki"], False),
        ]
        matrix_rows = []
        for name, url, _active, _me in matrix_cases:
            mp.goto(url)
            mp.wait_for_timeout(450)
            row = mp.evaluate(
                "() => {const nav=[...document.querySelectorAll('.topnav a')];"
                " const res=nav.map(a=>{const x=new URL(a.href); return decodeURIComponent(x.pathname)+x.hash;});"
                " return {labels: nav.map(a=>a.textContent), res,"
                " active: nav.filter(a=>a.classList.contains('is-active')).map(a=>a.dataset.nav),"
                " cur: nav.filter(a=>a.getAttribute('aria-current')==='page').map(a=>a.dataset.nav),"
                " brand: decodeURIComponent(new URL(document.querySelector('.brand').href).pathname),"
                " me: !!document.getElementById('me-link') && document.getElementById('me-link').classList.contains('is-active'),"
                " logo: !!document.querySelector('.brand img')};}"
            )
            matrix_rows.append(row)
        check("导航矩阵：三原型全局导航标签/顺序完全一致",
              all(r["labels"] == ["首页", "社区探索", "知识库"] for r in matrix_rows),
              [r["labels"] for r in matrix_rows])
        check("导航矩阵：三目的地 resolved URL 统一（06 / 07#explore / 08#wiki）",
              all(r["res"][0].split("#")[0].endswith("06-product-landing/index.html") for r in matrix_rows)
              and all(r["res"][1].endswith("07-community-explore/index.html#/explore") for r in matrix_rows)
              and all(r["res"][2].endswith("08-knowledge-profiles/index.html#/wiki") for r in matrix_rows),
              [r["res"] for r in matrix_rows])
        check("导航矩阵：激活态正确（06=首页；07 探索/详情=社区探索；07 工作台=工作台；08 三视图=知识库）",
              all(r["active"] == case[2] and r["cur"] == case[2] for r, case in zip(matrix_rows, matrix_cases))
              and all(r["me"] == case[3] for r, case in zip(matrix_rows, matrix_cases)), matrix_rows)
        check("导航矩阵：所有品牌 logo 均真实回 06 首页且图片加载",
              all(r["brand"].endswith("06-product-landing/index.html") and r["logo"] for r in matrix_rows),
              [r["brand"] for r in matrix_rows])
        mp.close()

        # —— 跨页顶栏 bounding boxes：1440 / 1920 / 2550，允许 1px 舍入 ——
        def header_boxes(vw, vh):
            bx = browser.new_context(viewport={"width": vw, "height": vh})
            rows = []
            for u in [URL, U07 + "#/explore", U08 + "#/wiki"]:
                p = bx.new_page()
                p.goto(u)
                p.wait_for_timeout(500)
                rows.append(p.evaluate(
                    "() => {const r = e => {const b=e.getBoundingClientRect();"
                    " return [b.left,b.top,b.width,b.height];};"
                    " return {logo:r(document.querySelector('.brand')), nav:r(document.querySelector('.topnav')),"
                    " home:r(document.querySelector('.topnav a[data-nav=home]')),"
                    " explore:r(document.querySelector('.topnav a[data-nav=explore]')),"
                    " wiki:r(document.querySelector('.topnav a[data-nav=wiki]')),"
                    " publish:r(document.getElementById('publish-top')),"
                    " work:r(document.getElementById('me-link')),"
                    " account:r(document.querySelector('.top-actions .account-wrap')),"
                    " accountBtn:r(document.getElementById('account-btn'))};}"
                ))
                p.close()
            bx.close()
            return rows

        for vw, vh in [(1440, 1000), (1920, 1080), (2550, 1307)]:
            rows = header_boxes(vw, vh)
            same = all(
                all(abs(a - b) <= 1 for a, b in zip(rows[0][k], rows[i][k]))
                for i in (1, 2) for k in rows[0]
            )
            check(f"{vw}：06/07/08 顶栏 logo/nav/账号 bounding boxes 不跳（≤1px）", same,
                  rows)

        # —— 同一 tab 真实点击切换：06→07→06→08→06，滚动条补偿必须一致 ——
        nav_ctx = browser.new_context(viewport={"width": 2550, "height": 1307})
        np = nav_ctx.new_page()
        np.goto(URL)
        np.wait_for_timeout(900)
        nav_rows = []

        def nav_snap(name):
            nav_rows.append(np.evaluate(
                "(name) => {const r = e => {const b=e.getBoundingClientRect();"
                " return [b.left,b.top,b.width,b.height];};"
                " return {name, clientWidth:document.documentElement.clientWidth,"
                " bodyClient:document.body.clientWidth,"
                " gutter:getComputedStyle(document.documentElement).scrollbarGutter,"
                " logo:r(document.querySelector('.brand')), nav:r(document.querySelector('.topnav')),"
                " work:r(document.getElementById('me-link')), avatar:r(document.getElementById('account-btn'))};}", name
            ))

        nav_snap("06")
        for sel, name in [('.topnav a[data-nav=explore]', '07'), ('.brand', '06b'),
                          ('.topnav a[data-nav=wiki]', '08'), ('.brand', '06c')]:
            np.click(sel)
            np.wait_for_load_state("domcontentloaded")
            np.wait_for_timeout(900)
            nav_snap(name)
        check("同一 tab 真实点击 06→07→06→08→06：字体加载后控件不跳（≤1px）",
              all(all(abs(a - b) <= 1 for a, b in zip(nav_rows[0][k], row[k]))
                  for row in nav_rows[1:] for k in ("logo", "nav", "work", "avatar")),
              nav_rows)
        check("同一 tab 切换：body client 宽度与 scrollbar-gutter 补偿一致",
              len({r["bodyClient"] for r in nav_rows}) == 1
              and all(r["gutter"] == "stable" for r in nav_rows), nav_rows)
        check("同一 tab 切换：无横向溢出", np.evaluate(
            "() => document.documentElement.scrollWidth <= innerWidth"))
        nav_ctx.close()

        check("全程 0 真实下载", len(DOWNLOADS) == 0, DOWNLOADS)
        check("0 JS 错误（桌面全程含 07 导航）", len(ERRORS) == 0, ERRORS)
        ctx.close()

        # ═══════════ reduced-motion 1440×1000（不改） ═══════════
        rctx = browser.new_context(viewport={"width": 1440, "height": 1000}, reduced_motion="reduce")
        rpage = rctx.new_page()
        attach(rpage, "reduced")
        rpage.goto(URL, wait_until="domcontentloaded")
        rop = rpage.evaluate(
            "() => [...document.querySelectorAll('.hero-in')].map(e => parseFloat(getComputedStyle(e).opacity))"
        )
        check("reduced：首屏加载即可见（opacity 全 1）", all(o == 1 for o in rop), rop)
        ranim = rpage.evaluate(
            "() => ({hero: getComputedStyle(document.querySelector('.hero-in')).animationName,"
            " tag: getComputedStyle(document.querySelector('.float-tag')).animationName,"
            " sb: getComputedStyle(document.documentElement).scrollBehavior,"
            " rev: [...document.querySelectorAll('[data-reveal]')].map(e => parseFloat(getComputedStyle(e).opacity))})"
        )
        check("reduced：hero/浮动标签动画≈0（none）", ranim["hero"] == "none" and ranim["tag"] == "none", ranim)
        check("reduced：平滑滚动禁用（auto）", ranim["sb"] == "auto", ranim["sb"])
        check("reduced：首屏以下无需滚动直接可见", all(o == 1 for o in ranim["rev"]) and len(ranim["rev"]) == 9, len(ranim["rev"]))
        rpage.click("#account-btn")
        rpage.click("#menu-auth")
        rpage.wait_for_timeout(120)
        check("reduced：菜单/对话框功能不变", rpage.evaluate(
            "() => !document.getElementById('dialog-backdrop').hidden && document.getElementById('dialog-title').textContent === '登录 / 注册'"))
        rpage.keyboard.press("Escape")
        rpage.wait_for_timeout(120)
        check("reduced：Esc 归还焦点", rpage.evaluate("() => document.activeElement.id === 'account-btn'"))
        rpage.evaluate("location.hash = '#works'")
        rpage.wait_for_timeout(300)
        check("reduced：锚点仍可用", rpage.evaluate("() => location.hash") == "#works")
        rpage.click('.topnav a[href$="#/wiki"]')
        rpage.wait_for_url(lambda u: "08-knowledge-profiles" in u)
        rpage.locator(".route-card").first.wait_for()
        check("reduced：知识库→08 可达且渲染", rpage.evaluate("() => location.hash") == "#/wiki"
              and rpage.evaluate("() => document.getElementById('wiki-title').textContent") == "知识库")
        rpage.go_back()
        rpage.wait_for_url(lambda u: "06-product-landing" in u)
        rpage.locator("#hero-title").wait_for()
        no_overflow(rpage, "reduced 1440")
        check("reduced：0 JS 错误", len([e for e in ERRORS if e.startswith("[reduced]")]) == 0)
        if "--shots" in sys.argv:
            rpage.evaluate("window.scrollTo(0, 0)")
            rpage.wait_for_timeout(200)
            rpage.screenshot(path=str(HERE / "reduced-hero.png"))
        rctx.close()

        # ═══════════ 宽屏 1920×1080 过渡 / 2552×1308 实际验收尺寸 ═══════════
        def wide_measure(vw, vh):
            ctx = browser.new_context(viewport={"width": vw, "height": vh})
            page = ctx.new_page()
            attach(page, f"wide{vw}")
            page.goto(URL)
            page.wait_for_timeout(1600)
            m = page.evaluate(
                "() => {const inner = document.querySelector('.hero-inner').getBoundingClientRect();"
                " const vis = document.querySelector('.hero-visual').getBoundingClientRect();"
                " const hero = document.querySelector('.hero').getBoundingClientRect();"
                " const grid = document.querySelector('.entry-grid').getBoundingClientRect();"
                " return {iw: innerWidth, ih: innerHeight, dpr: devicePixelRatio,"
                " sw: document.documentElement.scrollWidth,"
                " inner: inner.width, left: inner.left, right: innerWidth - inner.right,"
                " vw: vis.width, gap: vis.top - inner.bottom, hh: hero.height,"
                " nextTop: document.querySelector('#entries').getBoundingClientRect().top,"
                " grid: grid.width, title: getComputedStyle(document.getElementById('hero-title')).fontSize,"
                " sub: getComputedStyle(document.querySelector('.hero-sub')).fontSize,"
                " section: getComputedStyle(document.querySelector('.section-head h2')).fontSize};}"
            )
            ctx.close()
            return m

        w1920 = wide_measure(1920, 1080)
        check("1920：CSS viewport=1920、DPR=1、无横向溢出（宽屏断点生效）",
              w1920["iw"] == 1920 and w1920["dpr"] == 1 and w1920["sw"] <= 1920, w1920)
        check("1920：首屏文本/大视觉/入口区随宽屏放大（非窄条）",
              w1920["inner"] >= 1000 and w1920["vw"] >= 1080 and w1920["grid"] >= 1160
              and float(w1920["title"].rstrip("px")) >= 78
              and float(w1920["sub"].rstrip("px")) >= 20
              and w1920["nextTop"] >= 1079, w1920)

        w2552 = wide_measure(2552, 1308)
        check("2552：CSS viewport=2552、DPR=1、无横向溢出（用户截图尺寸）",
              w2552["iw"] == 2552 and w2552["dpr"] == 1 and w2552["sw"] <= 2552, w2552)
        check("2552：首屏文本/视觉/入口区有效利用宽度（非 750px 窄条）",
              w2552["inner"] >= 1100 and w2552["vw"] >= 1200 and w2552["grid"] >= 1300, w2552)
        check("2552：字号随宽屏提升（标题≥78px、说明≥20px、区块标题≥42px）",
              float(w2552["title"].rstrip("px")) >= 78
              and float(w2552["sub"].rstrip("px")) >= 20
              and float(w2552["section"].rstrip("px")) >= 42, w2552)
        check("2552：首屏占满视口且下一 section 不露出", w2552["hh"] >= 1300
              and w2552["nextTop"] >= 1307, w2552)
        bctx = browser.new_context(viewport={"width": 2550, "height": 1307})
        bpage = bctx.new_page()
        attach(bpage, "bottom2550")
        bpage.goto(URL)
        bpage.wait_for_timeout(1000)
        bpage.evaluate("window.scrollTo(0, document.body.scrollHeight)")
        bpage.wait_for_timeout(900)
        bm = bpage.evaluate(
            "() => {const cards=[...document.querySelectorAll('.work-card')];"
            " const last=cards[cards.length-1].getBoundingClientRect();"
            " const f=document.querySelector('.footer').getBoundingClientRect();"
            " return {lastBottom:last.bottom, footerTop:f.top, footerBottom:f.bottom,"
            " scrollH:document.body.scrollHeight, sw:document.documentElement.scrollWidth, vw:innerWidth};}"
        )
        check("2550×1307 底部：卡片不裁切、footer 完整可读、无横向溢出",
              bm["lastBottom"] + 40 <= bm["footerTop"] and bm["footerBottom"] <= bm["scrollH"] + 1
              and bm["sw"] <= bm["vw"], bm)
        if "--shots" in sys.argv:
            bpage.screenshot(path=str(HERE / "bottom-2550x1307.png"))
        bctx.close()
        wctx = browser.new_context(viewport={"width": 2552, "height": 1308})
        wpage = wctx.new_page()
        attach(wpage, "wide2552")
        wpage.goto(URL)
        wpage.wait_for_timeout(1600)
        no_overflow(wpage, "2552 首屏")
        check("1920/2552：0 JS 错误", len([e for e in ERRORS if e.startswith("[wide")]) == 0, ERRORS)
        if "--shots" in sys.argv:
            wpage.screenshot(path=str(HERE / "wide-hero.png"))
            wpage.evaluate("window.scrollTo(0, document.querySelector('#entries').getBoundingClientRect().top + window.scrollY - 320)")
            wpage.wait_for_timeout(700)
            wpage.screenshot(path=str(HERE / "wide-entries.png"))
        wctx.close()

        # ═══════════ 交付截图（全部断言通过后） ═══════════
        failed = [r for r in RESULTS if not r["ok"]]
        if "--shots" in sys.argv and not failed:
            sctx = browser.new_context(viewport={"width": 1440, "height": 1000})
            sp = sctx.new_page()
            attach(sp, "shots")
            sp.goto(URL)
            sp.wait_for_timeout(1600)
            sp.screenshot(path=str(HERE / "hero.png"))
            et = top_of(sp, "#entries")
            wt = top_of(sp, "#works")
            sp.evaluate(f"window.scrollTo(0, {et - 320})")
            sp.wait_for_timeout(1000)
            sp.screenshot(path=str(HERE / "entries.png"))
            sp.evaluate(f"window.scrollTo(0, {wt - 320})")
            sp.wait_for_timeout(1000)
            sp.screenshot(path=str(HERE / "works.png"))
            sp.evaluate("window.scrollTo(0, document.body.scrollHeight)")
            sp.wait_for_timeout(1000)
            sp.evaluate("window.scrollTo(0, 0)")
            sp.wait_for_timeout(500)
            sp.screenshot(path=str(HERE / "full.png"), full_page=True)
            sp.click("#account-btn")
            sp.wait_for_timeout(300)
            sp.screenshot(path=str(HERE / "menu.png"))
            sp.click("#menu-auth")
            sp.wait_for_timeout(300)
            sp.screenshot(path=str(HERE / "dialog.png"))
            sp.keyboard.press("Escape")
            sp.wait_for_timeout(150)
            sp.evaluate("window.scrollTo(0, document.body.scrollHeight)")
            sp.wait_for_timeout(900)
            sp.screenshot(path=str(HERE / "bottom-1440x1000.png"))
            sctx.close()
            print("SHOTS OK")

        browser.close()

    failed = [r for r in RESULTS if not r["ok"]]
    out = {
        "meta": {"prototype": "previews/06-product-landing", "round": 7,
                 "community_target": "previews/07-community-explore",
                 "knowledge_target": "previews/08-knowledge-profiles",
                 "browser": "Edge (Chromium) headless, file://",
                 "viewports": ["1440x1000", "1920x1080", "2552x1308", "1440x1000 reduced-motion"], "mobile": "未做（本轮仅桌面）"},
        "summary": {"total": len(RESULTS), "passed": len(RESULTS) - len(failed), "failed": len(failed)},
        "checks": RESULTS,
    }
    (HERE / "verify-results.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n{len(RESULTS) - len(failed)}/{len(RESULTS)} passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(run())