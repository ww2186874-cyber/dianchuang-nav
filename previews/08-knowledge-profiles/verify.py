# -*- coding: utf-8 -*-
"""电创导航 · 知识库与成员主页原型（previews/08-knowledge-profiles，仅桌面）· file:// 浏览器实测
用法：python verify.py [--shots]
第四轮（导航统一）：品牌/页脚 logo 回 06 首页；#/u/* 个人主页与 #/u/*/route/* 路线详情顶栏「知识库」激活
（含 aria-current）；profileBack 来源感知（wiki→主页→路线→作者卡回主页后返回链接回路线，浏览器后退不受影响）；
头像菜单「我的主页」→当前演示身份公开主页、「个人工作台」→07 #/me、我的内容/状态/管理台→07 tab；
演示身份 localStorage 共享（默认匿名，不存真实资料或会话）。
第五轮（信息架构分工，2026-11-25）：知识库只承担结构化学习路线聚合——删除网站与工具 tab/站点列表，
不重复社区内容（站点/工具/帖子在 07 社区浏览）；新增「难度」筛选（入门/进阶/高阶）与方向/作者并存；
旧 #/wiki?tab=sites 深链按路线视图渲染（忽略旧 tab，不空白）；成员主页仍保留作者自己的网站推荐档案。
第六轮（交流在社区、资料沉淀在知识库）：恢复并扩展知识库为结构化资料库，4 个 tab
（学习路线 / 器件与手册 / 工具与站点 / 课业传承）；器件手册、工具、成员站点、课业传承来自现有真实快照，
新增 #/k/<id> 规范资料详情（可直达、可返回、可分享，含资料包 id 直达）；旧 #/wiki?tab=sites 直达工具与站点；
成员主页网站推荐只保留作者档案，主按钮指向知识库详情。
四个上下文：1440×1000 桌面 / 1920×1080 过渡 / 2552×1308 实际验收 / 1440×1000 reduced-motion；滚动恢复临时 1440×760。
滚动恢复敏感测试临时把桌面视口降为 1440×760（仍为桌面），测完恢复。
不做手机测试（本轮仅桌面）。--shots 在全部断言通过后生成交付截图。
结果写入 verify-results.json。只读写本目录（数据快照一致性检查会只读比对 ../../data/links.js 与 07 快照）。
"""
import json
import pathlib
import sys

from playwright.sync_api import sync_playwright

HERE = pathlib.Path(__file__).resolve().parent
URL = HERE.as_uri() + "/index.html"
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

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


def wait_hash(page, prefix):
    page.wait_for_function("p => location.hash.startsWith(p)", arg=prefix)


def hash_param(page, key):
    return page.evaluate(
        "k => new URLSearchParams(location.hash.split('?')[1] || '').get(k)", key
    )


def route_ids(page):
    return page.evaluate("() => [...document.querySelectorAll('.route-card')].map(c => c.dataset.route)")


def click_at(page, sel, vh=1000):
    """真实鼠标坐标点击（不触发 CDP 自动滚动，避免污染滚动快照）。元素须已在视口内。"""
    box = page.locator(sel).bounding_box()
    assert box and box["y"] >= 0 and box["y"] + box["height"] <= vh, f"元素不在视口内: {sel} {box}"
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)


def click_chip(page, group, label):
    page.evaluate(
        "([g, l]) => { const b = [...document.querySelectorAll(g + ' .chip')]"
        ".find(c => c.textContent.replace(/\\d+/g, '').trim().startsWith(l)); b.click(); }",
        [group, label],
    )


def set_identity(page, key):
    page.click("#account-btn")
    page.click(f'.identity-row[data-identity="{key}"]')
    page.wait_for_timeout(150)
    page.keyboard.press("Escape")
    page.wait_for_timeout(100)


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=EDGE, headless=True)

        # ═══════════ 桌面 1440×1000 ═══════════
        ctx = browser.new_context(viewport={"width": 1440, "height": 1000})
        ctx.grant_permissions(["clipboard-read", "clipboard-write"])
        page = ctx.new_page()
        attach(page, "desktop")

        # —— 数据快照一致性（只读比对正式源 / 07 快照） ——
        snap = (HERE / "links-data.js").read_bytes()
        real = (HERE.parent.parent / "data" / "links.js").read_bytes()
        check("links-data.js 与 data/links.js 原样一致", snap == real)
        mem = (HERE / "member-data.js").read_bytes()
        mem07 = (HERE.parent / "07-community-explore" / "member-data.js").read_bytes()
        check("member-data.js 与 07 快照原样一致（不重复录入）", mem == mem07)
        check("tools/mspm0-pin-planner.html 真实存在", (HERE.parent.parent / "tools" / "mspm0-pin-planner.html").is_file())
        check("tools/esp32s3-pin-planner.html 真实存在", (HERE.parent.parent / "tools" / "esp32s3-pin-planner.html").is_file())
        check("06 首页文件存在（跨原型链接目标）", (HERE.parent / "06-product-landing" / "index.html").is_file())
        check("07 社区文件存在（跨原型链接目标）", (HERE.parent / "07-community-explore" / "index.html").is_file())

        # —— 加载与基础 ——
        page.goto(URL, wait_until="domcontentloaded")
        page.locator(".route-card").first.wait_for()
        early = page.evaluate(
            "() => [...document.querySelectorAll('.route-card')].map(e => parseFloat(getComputedStyle(e).opacity))"
        )
        check("路线卡淡入：加载早期尾部未完全可见（错峰）", early[-1] < 0.99, early)
        page.wait_for_timeout(800)
        late = page.evaluate(
            "() => [...document.querySelectorAll('.route-card')].map(e => parseFloat(getComputedStyle(e).opacity))"
        )
        check("路线卡 0.8s 后全部可见", all(o == 1 for o in late), late)
        anim = page.evaluate(
            "() => [...document.querySelectorAll('.route-card')].map(e => getComputedStyle(e).animationDelay)"
        )
        delays = [float(a.rstrip("s")) for a in anim]
        check("路线卡错峰延迟递增（0/45ms）", all(delays[i] < delays[i + 1] for i in range(len(delays) - 1)), anim)
        check("视图淡入=view-in（克制，无滚动跃出）", page.evaluate(
            "() => document.getElementById('view-wiki').classList.contains('view-in')"
            " && getComputedStyle(document.getElementById('view-wiki')).animationName === 'view-in'"))
        check("无 IntersectionObserver 滚动跃出（data-reveal=0）", page.locator("[data-reveal]").count() == 0)
        check("0 JS 错误（桌面至今）", len(ERRORS) == 0, ERRORS)
        check("品牌 logo 加载", page.evaluate(
            "() => {const i = document.querySelector('.brand img'); return i.complete && i.naturalWidth > 0;}"))
        check("DC Title 字体可用", page.evaluate("() => document.fonts.check('16px \"DC Title\"', '电')"))
        nav = page.evaluate(
            "() => [...document.querySelectorAll('.topnav a')].map(a => ({t: a.textContent, h: a.getAttribute('href')}))"
        )
        check("顶栏全局导航=首页/社区探索/知识库（沿用 06/07）",
              [x["t"] for x in nav] == ["首页", "社区探索", "知识库"]
              and nav[0]["h"] == "../06-product-landing/index.html"
              and nav[1]["h"] == "../07-community-explore/index.html#/explore"
              and nav[2]["h"] == "#/wiki", nav)
        check("知识库保持激活态", page.evaluate(
            "() => document.querySelector('.topnav a[data-nav=wiki]').classList.contains('is-active')"
            " && document.querySelector('.topnav a[data-nav=wiki]').getAttribute('aria-current') === 'page'"))
        check("顶栏三列布局：主导航光学居中、动作右对齐", page.evaluate(
            "() => {const inner=document.querySelector('.topbar-inner').getBoundingClientRect();"
            " const nav=document.querySelector('.topnav').getBoundingClientRect();"
            " const act=document.querySelector('.top-actions').getBoundingClientRect();"
            " const pad=parseFloat(getComputedStyle(document.querySelector('.topbar-inner')).paddingRight);"
            " return Math.abs((nav.left+nav.right)/2-(inner.left+inner.right)/2) < 2"
            " && Math.abs((inner.right-pad)-act.right) < 2;}"))
        check("右侧主入口=个人工作台（链 07）", page.evaluate(
            "() => document.getElementById('me-link').getAttribute('href')") == "../07-community-explore/index.html#/me")
        check("顶栏发布内容按钮链 07 compose", page.evaluate(
            "() => document.getElementById('publish-top').getAttribute('href')") == "../07-community-explore/index.html#/explore?compose=1")
        page.click("#publish-top")
        page.wait_for_url(lambda u: "07-community-explore" in u)
        page.wait_for_timeout(300)
        check("知识库顶栏发布内容→07 并打开发布说明", page.evaluate(
            "() => !document.getElementById('dialog-backdrop').hidden"
            " && document.getElementById('dialog-title').textContent.indexOf('发布') === 0"))
        page.goto(URL)
        page.locator(".route-card").first.wait_for()
        page.wait_for_timeout(300)
        check("返回知识库默认 hash 仍为 #/wiki", page.evaluate("() => location.hash") == "#/wiki")
        check("滚动恢复由原型快照管理（scrollRestoration=manual）",
              page.evaluate("() => history.scrollRestoration") == "manual")

        # —— 演示身份：默认匿名（06/07/08 共用身份键）；品牌 logo 回 06 首页 ——
        ident = page.evaluate(
            "() => ({stored: localStorage.getItem('dc-nav-demo-identity-v1'),"
            " head: document.getElementById('menu-head').textContent,"
            " checked: [...document.querySelectorAll('.identity-row')].map(b => b.dataset.identity + ':' + b.getAttribute('aria-checked')).join(','),"
            " avatarSvg: !!document.querySelector('#account-btn svg'),"
            " brand: document.querySelector('.brand').getAttribute('href'),"
            " footer: document.querySelector('.footer-brand a').getAttribute('href'),"
            " profile: document.getElementById('menu-profile').textContent.trim(),"
            " workspace: document.getElementById('menu-workspace').textContent.trim(),"
            " content: document.getElementById('menu-content').getAttribute('href'),"
            " status: document.getElementById('menu-status').getAttribute('href'),"
            " adminHidden: document.getElementById('menu-admin').hidden})"
        )
        check("08 默认演示身份=匿名（未写身份键、头像图标、勾选匿名）",
              ident["stored"] is None and "匿名访客" in ident["head"]
              and "anon:true" in ident["checked"] and ident["avatarSvg"], ident)
        check("08 菜单：我的主页/个人工作台/我的内容/账号状态（管理台仅管理员）",
              ident["profile"] == "我的主页" and ident["workspace"] == "个人工作台"
              and ident["content"] == "../07-community-explore/index.html#/me?tab=content"
              and ident["status"] == "../07-community-explore/index.html#/me?tab=status"
              and ident["adminHidden"], ident)
        check("08 品牌/页脚 logo 真实链接 06 首页",
              ident["brand"] == "../06-product-landing/index.html"
              and ident["footer"] == "../06-product-landing/index.html", ident)
        # 后续原有断言以获批成员 C 视角覆盖作者本人入口/编辑/发布；写入共享身份键后重载
        page.evaluate("() => localStorage.setItem('dc-nav-demo-identity-v1','c')")
        page.reload()
        page.locator(".route-card").first.wait_for()
        page.wait_for_timeout(300)

        # —— 知识库路线卡：2 条、作者醒目、字段齐全 ——
        ids = route_ids(page)
        check("知识库 2 条成员路线（fixture + 扩展演示）", ids == ["m-starter-route", "m-esp32-s3-route"], ids)
        cards = page.evaluate(
            "() => [...document.querySelectorAll('.route-card')].map(c => ({"
            " badge: c.querySelector('.src-badge').textContent,"
            " author: c.querySelector('.author-chip') ? c.querySelector('.author-chip').textContent : '',"
            " authorHref: c.querySelector('.author-chip') ? c.querySelector('.author-chip').getAttribute('href') : '',"
            " titleHref: c.querySelector('.rc-title').getAttribute('href'),"
            " meta: c.querySelector('.rc-meta').textContent,"
            " audience: c.querySelector('.rc-audience') ? c.querySelector('.rc-audience').textContent : ''}))"
        )
        check("每张路线卡带作者并可进入作者主页", all(c["author"] and c["authorHref"].startswith("#/u/") for c in cards), cards)
        check("路线卡标题深链到作者路线（#/u/<member>/route/<id>）",
              cards[0]["titleHref"] == "#/u/c/route/m-starter-route"
              and cards[1]["titleHref"] == "#/u/a/route/m-esp32-s3-route", cards)
        check("路线卡显示阶段数/难度，不再重复演示徽标", all("个阶段" in c["meta"] and "演示" not in c["meta"] for c in cards))
        check("路线卡显示适合人群", all(c["audience"].startswith("适合：") for c in cards))
        check("路线卡标成员路线，页面顶部统一说明演示数据", all(c["badge"] == "成员路线" for c in cards))
        check("标题下/搜索下/页脚右侧说明已删除", page.evaluate(
            "() => !document.querySelector('.wiki-head .demo-note')"
            " && !document.getElementById('wiki-status')"
            " && !document.querySelector('.footer-note')"))
        check("知识库左侧目录 4 项：学习路线/器件与手册/工具与站点/课业传承（路线默认）", page.evaluate(
            "() => [...document.querySelectorAll('.wiki-dir-item')].map(b => b.getAttribute('data-tab')).join('|')"
            " === 'routes|docs|sites|heritage'"
            " && document.getElementById('wiki-tab-routes').getAttribute('aria-selected') === 'true'"
            " && document.getElementById('wiki-panel-routes').hidden === false"
            " && document.getElementById('wiki-panel-docs').hidden"
            " && document.getElementById('wiki-panel-sites').hidden"
            " && document.getElementById('wiki-panel-heritage').hidden"))
        check("方向/难度筛选区与浏览层方向/难度标签不存在", page.evaluate(
            "() => !document.getElementById('dir-filters') && !document.getElementById('diff-filters')"
            " && !document.getElementById('dir-label') && !document.getElementById('diff-label')"
            " && !document.querySelector('.route-card .rc-dir')"
            " && ![...document.querySelectorAll('.route-card .rc-meta')].some(e => e.textContent.includes('难度'))"))
        check("演示路线不显示编造日期（无 2026-02-01）", page.evaluate(
            "() => !document.getElementById('view-wiki').textContent.includes('2026-02-01')"))
        no_overflow(page, "1440 知识库路线")
        base_1440 = page.evaluate(
            "() => ({w: document.querySelector('.wiki-wrap').getBoundingClientRect().width,"
            " title: parseFloat(getComputedStyle(document.getElementById('wiki-title')).fontSize),"
            " card: document.querySelector('.route-card').getBoundingClientRect().width,"
            " rcTitle: parseFloat(getComputedStyle(document.querySelector('.rc-title')).fontSize)})"
        )
        check("1440：左侧 210 目录 + 右侧目录行，标题 38", 1170 <= base_1440["w"] <= 1190
              and abs(base_1440["title"] - 38) <= 1
              and 920 <= base_1440["card"] <= 950 and abs(base_1440["rcTitle"] - 19) <= .5, base_1440)
        check("左侧目录 sticky、激活态清晰", page.evaluate(
            "() => {const d=document.querySelector('.wiki-dir'); const b=document.getElementById('wiki-tab-routes');"
            " return getComputedStyle(d).position === 'sticky'"
            " && b.getAttribute('aria-selected') === 'true'"
            " && parseFloat(getComputedStyle(d).width) >= 190;}"))
        check("目录行无卡片背景/阴影/大圆角", page.evaluate(
            "() => {const r=document.querySelector('.route-card'); const s=getComputedStyle(r);"
            " return s.boxShadow === 'none' && parseFloat(s.borderRadius) <= 2"
            " && (s.backgroundColor === 'rgba(0, 0, 0, 0)' || s.backgroundColor === 'transparent');}"))
        lp = ctx.new_page()
        attach(lp, "laptop")
        for lw, lh in [(1366, 768), (1440, 900), (1536, 864)]:
            lp.set_viewport_size({"width": lw, "height": lh})
            lp.goto(URL)
            lp.locator(".route-card").first.wait_for()
            lp.wait_for_timeout(350)
            lm = lp.evaluate(
                "() => {const q=s=>document.querySelector(s).getBoundingClientRect();"
                " return {vw:innerWidth, sw:document.documentElement.scrollWidth,"
                " w:q('.wiki-wrap').width, sidebar:q('.wiki-dir').width,"
                " card:q('.route-card').width, top:Math.round(q('.route-grid').top),"
                " sticky:getComputedStyle(document.querySelector('.wiki-dir')).position};}"
            )
            check(f"{lw}×{lh}：左侧 210 目录 + 右侧目录行，顶区不压首屏",
                  lm["sidebar"] >= 190 and 1170 <= lm["w"] <= 1190 and 920 <= lm["card"] <= 950
                  and lm["top"] <= 470 and lm["sticky"] == "sticky"
                  and lm["sw"] <= lm["vw"], lm)
        lp.close()

        # —— 搜索 ——
        check("搜索输入 16px", page.evaluate(
            "() => getComputedStyle(document.getElementById('wiki-search')).fontSize") == "16px")
        page.fill("#wiki-search", "STM32")
        page.wait_for_timeout(150)
        check("全局搜索「STM32」显示分组结果", page.evaluate(
            "() => ({open:!document.getElementById('wiki-panel-search').hidden,"
            " groups:[...document.querySelectorAll('.global-head')].map(e=>e.textContent),"
            " cards:document.querySelectorAll('#global-results .route-card').length})"
        )["open"] and "学习路线" in page.evaluate(
            "() => [...document.querySelectorAll('.global-head')].map(e=>e.textContent).join('|')"))
        check("搜索即时写入 hash（q=STM32）", hash_param(page, "q") == "STM32")
        check("命中高亮 mark 存在", page.locator("#global-results mark").count() > 0)
        check("全局搜索不再显示结果统计小字", page.evaluate(
            "() => !document.getElementById('wiki-status')"))
        check("清除按钮出现、/ 提示隐藏", page.evaluate(
            "() => !document.getElementById('wiki-search-clear').hidden && document.getElementById('wiki-search-kbd').hidden"))
        page.click("#wiki-search-clear")
        page.wait_for_timeout(150)
        check("清除搜索返回分类，hash 无 q", len(route_ids(page)) == 2 and hash_param(page, "q") is None)
        page.fill("#wiki-search", "ESP32 驱动")
        page.wait_for_timeout(150)
        check("全局多词搜索「ESP32 驱动」命中路线", page.locator("#global-results .route-card").count() == 1)
        page.fill("#wiki-search", "引脚")
        page.wait_for_timeout(150)
        check("全局搜索「引脚」命中工具与站点分组", "工具与站点" in page.evaluate(
            "() => [...document.querySelectorAll('.global-head')].map(e=>e.textContent).join('|')"))
        check("工具分组使用紧凑卡片布局", page.locator("#global-results .tool-card").count() == 2)
        page.fill("#wiki-search", "DAP")
        page.wait_for_timeout(150)
        check("全局搜索「DAP」命中器件与手册单列列表", page.locator("#global-results .resource-list .site-row").count() == 1
              and "器件与手册" in page.evaluate(
                  "() => [...document.querySelectorAll('.global-head')].map(e=>e.textContent).join('|')"))
        page.fill("#wiki-search", "联调测试C")
        page.wait_for_timeout(150)
        check("作者昵称可全局搜索到路线", page.evaluate(
            "() => [...document.querySelectorAll('.global-head')].map(e=>e.textContent).join('|')").startswith("学习路线"))
        page.fill("#wiki-search", "zzz无结果")
        page.wait_for_timeout(150)
        check("全局无结果→开放式空态（无边框）", page.evaluate(
            "() => {const e=document.getElementById('global-empty');"
            " return !e.hidden && getComputedStyle(e).borderTopWidth === '0px';}"))
        page.evaluate("() => document.querySelector('#global-empty .btn').click()")
        page.wait_for_timeout(150)
        check("空态清除→返回分类 2 条", len(route_ids(page)) == 2)
        page.fill("#wiki-search", "引脚")
        page.wait_for_timeout(120)
        page.keyboard.press("Escape")
        page.wait_for_timeout(120)
        check("Esc 清查询返回分类（2 条）", len(route_ids(page)) == 2 and hash_param(page, "q") is None)
        check("Esc 清查询后焦点回搜索框", page.evaluate("() => document.activeElement.id === 'wiki-search'"))
        page.evaluate("() => document.activeElement.blur()")
        page.keyboard.press("/")
        page.wait_for_timeout(100)
        check("/ 聚焦主搜索", page.evaluate("() => document.activeElement.id === 'wiki-search'"))
        page.evaluate("() => document.activeElement.blur()")

        # 旧 author= 链接兼容：规范化为作者昵称搜索，不空白
        page.goto(URL + "#/wiki?author=c")
        page.wait_for_timeout(200)
        check("旧 author= 链接规范化为作者搜索", hash_param(page, "q") in (None, "联调测试C")
              and page.evaluate("() => !document.getElementById('wiki-panel-search').hidden")
              and page.locator("#global-results .route-card").count() == 1)
        page.click("#wiki-tab-routes")
        page.wait_for_timeout(150)
        check("点击分类 tab 统一清除 query", hash_param(page, "q") is None and len(route_ids(page)) == 2)

        # —— 旧 dir/diff 深链兼容：参数被忽略，分类正常显示 ——
        page.goto(URL + "#/wiki?dir=embedded&diff=beginner")
        page.wait_for_timeout(200)
        check("旧 dir/diff 链接忽略参数并正常显示路线", len(route_ids(page)) == 2
              and page.evaluate("() => !document.getElementById('dir-filters')"
                                " && !document.getElementById('diff-filters')"))
        check("旧 dir/diff 参数不再渲染筛选状态", page.evaluate(
            "() => !document.getElementById('dir-label') && !document.getElementById('diff-label')"))

        # —— 静态资料分类：工具与站点 / 器件与手册 / 课业传承（含旧 tab 直达） ——
        page.click("#wiki-tab-sites")
        page.wait_for_timeout(200)
        sites = page.evaluate(
            "() => ({hash: location.hash,"
            " selected: document.getElementById('wiki-tab-sites').getAttribute('aria-selected'),"
            " panel: !document.getElementById('wiki-panel-sites').hidden,"
            " rows: [...document.querySelectorAll('#resource-list-sites .tool-card')].map(r => r.dataset.resource),"
            " names: [...document.querySelectorAll('#resource-list-sites .tool-name')].map(a => a.textContent),"
            " types: [...document.querySelectorAll('#resource-list-sites .tool-type')].map(h => h.textContent),"
            " descs: [...document.querySelectorAll('#resource-list-sites .tool-desc')].map(s => s.textContent)})"
        )
        check("工具与站点 tab：3 张紧凑卡（2 在线工具 + 1 成员站点），hash 可分享",
              sites["hash"] == "#/wiki?tab=sites" and sites["selected"] == "true" and sites["panel"]
              and sites["rows"] == ["mspm0-pin-planner", "esp32s3-pin-planner", "m-example-site"], sites)
        check("工具卡显示在线工具/外部站点类型，成员站点标注演示",
              sites["types"].count("在线工具") == 2 and any("外部站点 · 演示" in t for t in sites["types"]), sites)
        page.click("#wiki-tab-docs")
        page.wait_for_timeout(150)
        docs = page.evaluate(
            "() => ({hash: location.hash, rows: [...document.querySelectorAll('#resource-list-docs .site-row')].map(r => r.dataset.resource),"
            " title: document.querySelector('#resource-list-docs .site-name').textContent,"
            " meta: document.querySelector('#resource-list-docs .site-host').textContent})"
        )
        check("器件与手册 tab：DAP 真实资料（1 项，hash tab=docs）",
              docs["hash"] == "#/wiki?tab=docs" and docs["rows"] == ["tacker-dap-v3"]
              and "塔克" in docs["title"] and "4.5 MB" in docs["meta"], docs)
        page.click("#wiki-tab-heritage")
        page.wait_for_timeout(150)
        her = page.evaluate(
            "() => ({hash: location.hash, rows: [...document.querySelectorAll('#resource-list-heritage .site-row')].map(r => r.dataset.resource),"
            " title: document.querySelector('#resource-list-heritage .site-name').textContent,"
            " meta: document.querySelector('#resource-list-heritage .site-host').textContent})"
        )
        check("课业传承 tab：高数合集（1 项，4 个资料包）",
              her["hash"] == "#/wiki?tab=heritage" and her["rows"] == ["jiben-gaoshu-y1"]
              and "高数" in her["title"] and "4 个资料包" in her["meta"], her)
        page.focus("#wiki-tab-heritage")
        page.keyboard.press("ArrowRight")
        page.wait_for_timeout(150)
        check("知识库 tabs 方向键循环（课业传承→学习路线）", hash_param(page, "tab") is None
              and page.evaluate("() => document.activeElement.id === 'wiki-tab-routes'"))
        page.goto(URL + "#/wiki?tab=sites")
        page.wait_for_timeout(300)
        check("旧 #/wiki?tab=sites 直达工具与站点（不再忽略）", page.evaluate(
            "() => location.hash") == "#/wiki?tab=sites"
              and page.evaluate("() => document.getElementById('wiki-tab-sites').getAttribute('aria-selected')") == "true"
              and page.locator("#resource-list-sites .tool-card").count() == 3)
        click_chip(page, "#kind-filters", "在线工具")
        page.wait_for_timeout(150)
        check("工具与站点类型筛选=在线工具→2 张", page.locator("#resource-list-sites .tool-card").count() == 2)
        click_chip(page, "#kind-filters", "外部站点")
        page.wait_for_timeout(150)
        check("工具与站点类型筛选=外部站点→1 张且标注演示",
              page.locator("#resource-list-sites .tool-card").count() == 1
              and page.locator("#resource-list-sites .tool-type").text_content().startswith("外部站点 · 演示"))
        click_chip(page, "#kind-filters", "全部类型")
        page.wait_for_timeout(120)
        page.click("#wiki-tab-docs")
        page.wait_for_timeout(150)
        check("器件与手册/课业传承不显示空筛选", page.evaluate(
            "() => !document.querySelector('#wiki-panel-docs .filter-bar')"
            " && !document.querySelector('#wiki-panel-heritage .filter-bar')"))

        # —— 资料详情（#/k/<id>）：真实下载、可返回、可分享 ——
        page.click("#wiki-tab-docs")
        page.wait_for_timeout(200)
        page.click("#resource-list-docs .site-name")
        wait_hash(page, "#/k/tacker-dap-v3")
        page.locator("#resource-title").wait_for()
        page.wait_for_timeout(250)
        dap = page.evaluate(
            "() => ({hash: location.hash, title: document.getElementById('resource-title').textContent,"
            " kicker: document.querySelector('.dc-kicker').textContent,"
            " source: document.querySelector('.dc-meta').textContent,"
            " primary: document.getElementById('resource-primary').getAttribute('href'),"
            " buy: [...document.querySelectorAll('#view-resource a[href]')].map(a => a.href).find(h => h.includes('taobao')),"
            " back: document.getElementById('resource-back-link').getAttribute('href'),"
            " backText: document.getElementById('resource-back-link').textContent,"
            " wiki: document.querySelector('.topnav a[data-nav=wiki]').getAttribute('aria-current')})"
        )
        check("DAP 资料详情：标题/来源/真实 Release/淘宝入口/知识库激活",
              dap["hash"] == "#/k/tacker-dap-v3" and "塔克无线DAP" in dap["title"]
              and "器件与手册" in dap["kicker"] and "厂家资料" in dap["source"]
              and dap["primary"].endswith("tacker-dap-v3.0.zip") and dap["buy"]
              and dap["wiki"] == "page", dap)
        check("资料详情返回=器件与手册（带来源 tab）",
              dap["back"] == "#/wiki?tab=docs" and "返回器件与手册" in dap["backText"], dap)
        check("资料详情有复制本页链接", page.locator("#resource-copy-link").count() == 1)
        page.click("#resource-back-link")
        wait_hash(page, "#/wiki")
        page.wait_for_timeout(250)
        check("返回器件与手册 tab 正常渲染", page.evaluate("() => location.hash") == "#/wiki?tab=docs"
              and page.locator("#resource-list-docs .site-row").count() == 1)

        page.goto(URL + "#/wiki?tab=sites")
        page.wait_for_timeout(250)
        page.click('#resource-list-sites .tool-card[data-resource="mspm0-pin-planner"] .tool-name')
        wait_hash(page, "#/k/mspm0-pin-planner")
        page.wait_for_timeout(250)
        tool = page.evaluate(
            "() => ({primary: document.getElementById('resource-primary').getAttribute('href'),"
            " text: document.getElementById('resource-primary').textContent,"
            " use: document.getElementById('view-resource').textContent.includes('使用方式'),"
            " back: document.getElementById('resource-back-link').getAttribute('href')})"
        )
        check("工具详情：真实 tools/ 链接 + 使用方式 + 返回工具与站点",
              tool["primary"] == "../../tools/mspm0-pin-planner.html"
              and "打开工具" in tool["text"] and tool["use"]
              and tool["back"] == "#/wiki?tab=sites", tool)

        page.goto(URL + "#/k/jiben-gaoshu-y1")
        page.locator("#resource-title").wait_for()
        page.wait_for_timeout(250)
        hs = page.evaluate(
            "() => ({packs: [...document.querySelectorAll('#view-resource .pack-row')].map(a => ({href: a.getAttribute('href'),"
            " note: (a.querySelector('.pack-note')||{}).textContent || ''})),"
            " all: document.getElementById('resource-primary').getAttribute('href'),"
            " source: document.querySelector('.dc-meta').textContent})"
        )
        check("课业传承详情：4 真实资料包+大小+全部资料包",
              len([p for p in hs["packs"] if "releases/download" in (p["href"] or "")]) == 4
              and [p["note"] for p in hs["packs"] if "releases/download" in (p["href"] or "")]
              == ["52 KB", "7.8 MB", "620 KB", "8.3 MB"]
              and hs["all"].endswith("releases/tag/jiben-gaoshu-y1")
              and "学长学姐整理" in hs["source"], hs)
        page.goto(URL + "#/k/jiben-gaoshu-d1-shang-qimo")
        page.wait_for_timeout(300)
        pack_sel = page.evaluate(
            "() => ({title: document.getElementById('resource-title').textContent,"
            " focused: document.activeElement.id,"
            " target: !!document.getElementById('pack-jiben-gaoshu-d1-shang-qimo')})"
        )
        check("资料包 id 直达：定位到对应下载行", "高数" in pack_sel["title"]
              and pack_sel["target"] and pack_sel["focused"] == "pack-jiben-gaoshu-d1-shang-qimo", pack_sel)

        page.goto(URL + "#/k/m-example-site")
        page.wait_for_timeout(250)
        ms = page.evaluate(
            "() => ({title: document.getElementById('resource-title').textContent,"
            " demo: !!document.querySelector('#view-resource .demo-tag'),"
            " exampleAnchor: !!document.querySelector('#view-resource a[href*=\"example.com\"]'),"
            " author: (document.querySelector('#view-resource .author-home')||{}).getAttribute ? document.querySelector('#view-resource .author-home').getAttribute('href') : '',"
            " toastText: (document.getElementById('resource-primary')||{}).textContent})"
        )
        check("成员站点详情：演示标记、无 example.com 外链、作者主页入口",
              ms["title"] == "示例好站" and ms["demo"] and not ms["exampleAnchor"]
              and ms["author"] == "#/u/a" and "打开站点（演示）" in ms["toastText"], ms)
        page.goto(URL + "#/k/not-exist-id")
        page.wait_for_timeout(250)
        check("无效资料深链→优雅空态+返回", page.evaluate(
            "() => document.querySelector('#view-resource .empty-block h2').textContent === '没有找到这份资料'"))
        # 资料详情的 Esc / 快捷键返回知识库（新视图不倒退既有键盘行为）
        page.goto(URL + "#/k/tacker-dap-v3")
        page.locator("#resource-title").wait_for()
        page.wait_for_timeout(200)
        page.keyboard.press("Escape")
        wait_hash(page, "#/wiki")
        page.wait_for_timeout(250)
        check("资料详情 Esc→返回器件与手册 tab", hash_param(page, "tab") == "docs"
              and page.evaluate("() => document.getElementById('wiki-tab-docs').getAttribute('aria-selected')") == "true")
        page.goto(URL + "#/k/tacker-dap-v3")
        page.locator("#resource-title").wait_for()
        page.wait_for_timeout(150)
        page.keyboard.press("/")
        wait_hash(page, "#/wiki")
        page.wait_for_timeout(250)
        check("资料详情 /→回到学习路线搜索并聚焦", hash_param(page, "tab") is None
              and page.evaluate("() => document.activeElement.id === 'wiki-search'"))
        no_overflow(page, "1440 知识库资料")

        # —— 知识库→路线→返回：保留筛选与滚动（临时 1440×760 桌面视口） ——
        page.set_viewport_size({"width": 1440, "height": 480})
        page.goto(URL + "#/wiki?author=c")
        page.locator(".route-card").first.wait_for()
        page.wait_for_timeout(500)
        check("旧深链 #/wiki?author=c 规范化为全局作者搜索", page.locator("#global-results .route-card").count() == 1
              and page.evaluate("() => !document.getElementById('wiki-panel-search').hidden"))
        tall = page.evaluate("() => document.documentElement.scrollHeight")
        check("480 视口下知识库可滚动（用于滚动恢复测试）", tall > 480, tall)
        page.evaluate("() => window.scrollTo(0, 150)")
        page.wait_for_timeout(150)
        click_at(page, "#global-results .route-card .rc-title", vh=480)
        wait_hash(page, "#/u/c/route/")
        page.locator("#route-title").wait_for()
        page.wait_for_timeout(300)
        check("知识库→路线详情（深链渲染）", page.evaluate(
            "() => document.getElementById('route-title').textContent === '入门路线'"))
        check("返回链接=返回知识库（保留作者搜索结果）", page.evaluate(
            "() => document.getElementById('back-link').textContent.includes('返回知识库')"
            " && document.getElementById('back-link').getAttribute('href').includes('q=')"))
        page.go_back()
        page.wait_for_timeout(400)
        y = page.evaluate("() => window.scrollY")
        check("浏览器后退→知识库恢复滚动（±100）", abs(y - 150) <= 100, y)
        check("浏览器后退→保留作者搜索结果",
              page.locator("#global-results .route-card").count() == 1
              and page.evaluate("() => !document.getElementById('wiki-panel-search').hidden"))
        click_at(page, "#global-results .route-card .rc-title", vh=480)
        wait_hash(page, "#/u/c/route/")
        page.wait_for_timeout(300)
        page.click("#back-link")
        page.wait_for_timeout(400)
        y2 = page.evaluate("() => window.scrollY")
        check("显式返回链接→恢复滚动（±100）+作者搜索", abs(y2 - 150) <= 100
              and page.locator("#global-results .route-card").count() == 1, y2)
        check("返回后作者搜索结果完整", page.locator("#global-results .route-card").count() == 1)
        page.set_viewport_size({"width": 1440, "height": 1000})

        # —— 成员个人主页：作者本人视角（默认演示身份 C） ——
        page.goto(URL + "#/u/c")
        page.locator("#profile-title").wait_for()
        page.wait_for_timeout(400)
        check("主页头部：昵称/已获批/方向/简介（开放不卡片化）", page.evaluate(
            "() => document.getElementById('profile-title').textContent.includes('联调测试C')"
            " && !!document.querySelector('.member-head .approved-chip')"
            " && document.querySelector('.member-direction').textContent.includes('驱动与固件')"
            " && document.querySelector('.member-bio').textContent.length > 10"
            " && !document.querySelector('.member-head').classList.contains('profile-card')"))
        check("08 个人主页顶栏知识库激活（含 aria-current）", page.evaluate(
            "() => document.querySelector('.topnav a[data-nav=wiki]').classList.contains('is-active')"
            " && document.querySelector('.topnav a[data-nav=wiki]').getAttribute('aria-current') === 'page'"
            " && !document.querySelector('.topnav a[data-nav=explore]').classList.contains('is-active')"))
        check("主页 tabs=学习路线/板子与驱动/网站推荐/关于（计数）", page.evaluate(
            "() => [...document.querySelectorAll('.profile-tab')].map(b => b.textContent).join('|')"
            " === '学习路线1|板子与驱动3|网站推荐0|关于'"))
        check("作者本人视角：所有者横幅+新建路线+编辑入口", page.evaluate(
            "() => !!document.getElementById('owner-banner') && !!document.getElementById('new-route-btn')"
            " && document.querySelectorAll('.p-route-actions .btn-quiet').length === 1"))
        check("主页路线条目：标题深链/阶段数/适合人群/更新·演示", page.evaluate(
            "() => {const r = document.querySelector('.p-route');"
            " return r.querySelector('.p-route-title').getAttribute('href') === '#/u/c/route/m-starter-route'"
            " && r.querySelector('.p-route-meta').textContent.includes('个阶段')"
            " && r.querySelector('.p-route-meta').textContent.includes('更新 · 演示')"
            " && r.textContent.includes('适合：');}"))
        page.click("#new-route-btn")
        page.wait_for_timeout(250)
        check("新建学习路线→原型说明对话框（不伪造成功）", page.evaluate(
            "() => !document.getElementById('dialog-backdrop').hidden"
            " && document.getElementById('dialog-title').textContent === '新建学习路线（原型说明）'"
            " && document.getElementById('dialog-body').textContent.includes('未连接真实发布接口')"
            " && document.getElementById('dialog-body').textContent.includes('无发布前审核')"
            " && document.querySelector('main').hasAttribute('inert')"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        check("Esc 关对话框并归还焦点到新建按钮", page.evaluate(
            "() => document.getElementById('dialog-backdrop').hidden && document.activeElement.id === 'new-route-btn'"))
        page.evaluate("() => document.querySelector('.p-route-actions .btn-quiet').click()")
        page.wait_for_timeout(250)
        check("编辑路线→说明对话框含当前路线", page.evaluate(
            "() => document.getElementById('dialog-title').textContent === '编辑学习路线（原型说明）'"
            " && document.getElementById('dialog-body').textContent.includes('入门路线')"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        page.click("#profile-tab-works")
        page.wait_for_timeout(200)
        check("板子与驱动 tab：深链 07 详情+版本测试演示", page.evaluate(
            "() => location.hash === '#/u/c?tab=works'"
            " && document.querySelector('.p-work-title').getAttribute('href') === '../07-community-explore/index.html#/i/m-stm32-min-system'"
            " && document.querySelector('.p-work-meta').textContent.includes('v0.1')"))
        page.click("#profile-tab-sites")
        page.wait_for_timeout(200)
        check("网站推荐 tab（C 无分享）→空态说明", page.evaluate(
            "() => document.querySelector('.p-empty').textContent.includes('还没有分享网站')"))
        page.click("#profile-tab-about")
        page.wait_for_timeout(200)
        check("关于 tab：公开资料+隐私说明", page.evaluate(
            "() => document.querySelector('.about-meta').textContent.includes('已获批')"
            " && document.querySelector('.about-block').textContent.includes('绝不显示真名')"))
        page.focus("#profile-tab-about")
        page.keyboard.press("ArrowRight")
        page.wait_for_timeout(200)
        check("主页 tabs 方向键循环（about→routes）", page.evaluate(
            "() => location.hash === '#/u/c' && document.activeElement.id === 'profile-tab-routes'"))
        no_overflow(page, "1440 主页作者视角")

        # —— 其他成员 / 匿名：公开阅读视图，无编辑入口 ——
        set_identity(page, "a")
        page.goto(URL + "#/u/c")
        page.locator("#profile-title").wait_for()
        page.wait_for_timeout(300)
        check("成员A看C主页：无所有者横幅/新建/编辑（公开阅读）", page.evaluate(
            "() => !document.getElementById('owner-banner') && !document.getElementById('new-route-btn')"
            " && document.querySelectorAll('.p-route-actions').length === 0"))
        check("公开视图说明：作者个人经验非官方课程", page.evaluate(
            "() => document.getElementById('profile-panel').textContent.includes('不是官方统一课程')"))
        set_identity(page, "anon")
        page.goto(URL + "#/u/c")
        page.locator("#profile-title").wait_for()
        page.wait_for_timeout(300)
        check("匿名看主页：同样公开阅读无编辑", page.evaluate(
            "() => !document.getElementById('owner-banner') && !document.getElementById('new-route-btn')"))
        set_identity(page, "c")

        # —— 主页→路线→返回 ——
        page.goto(URL + "#/u/c")
        page.locator(".p-route-title").first.wait_for()
        page.wait_for_timeout(300)
        page.click(".p-route-title")
        wait_hash(page, "#/u/c/route/")
        page.wait_for_timeout(300)
        check("主页→路线：返回链接=返回作者主页", page.evaluate(
            "() => document.getElementById('back-link').textContent.includes('返回联调测试C的主页')"
            " && document.getElementById('back-link').getAttribute('href') === '#/u/c'"))
        page.click("#back-link")
        wait_hash(page, "#/u/c")
        page.wait_for_timeout(400)
        check("路线→返回主页：tab 与上次查看保留", page.evaluate(
            "() => !!document.querySelector('.p-route.is-viewed')"
            " && document.querySelector('.p-route-title').getAttribute('aria-current') === 'true'"
            " && document.activeElement.classList.contains('p-route-title')"))

        # —— 知识库作者 chip → 主页 → 返回知识库 ——
        page.goto(URL + "#/wiki")
        page.locator(".route-card").first.wait_for()
        page.wait_for_timeout(300)
        page.click(".route-card .author-chip")
        wait_hash(page, "#/u/")
        page.wait_for_timeout(300)
        check("作者 chip→主页：返回知识库链接存在", page.evaluate(
            "() => !!document.getElementById('profile-back')"
            " && document.getElementById('profile-back').getAttribute('href') === '#/wiki'"))
        page.click("#profile-back")
        wait_hash(page, "#/wiki")
        page.wait_for_timeout(300)
        check("主页→返回知识库正常渲染", len(route_ids(page)) == 2)

        # —— 来源感知返回：wiki→主页→路线→作者卡回主页，不能仍是旧「返回知识库」 ——
        page.goto(URL + "#/wiki?dir=embedded")
        page.locator(".route-card").first.wait_for()
        page.wait_for_timeout(300)
        page.click(".route-card .author-chip")
        page.locator("#profile-title").wait_for()
        page.wait_for_timeout(300)
        check("wiki→主页：返回知识库（带来源筛选 hash）", page.evaluate(
            "() => document.getElementById('profile-back').textContent.includes('返回知识库')"
            " && document.getElementById('profile-back').getAttribute('href').startsWith('#/wiki')"))
        page.click(".p-route-title")
        wait_hash(page, "#/u/c/route/")
        page.locator("#route-title").wait_for()
        page.wait_for_timeout(300)
        page.click("#author-home")
        page.locator("#profile-title").wait_for()
        page.wait_for_timeout(300)
        st = page.evaluate(
            "() => ({back: document.getElementById('profile-back').textContent.trim(),"
            " href: document.getElementById('profile-back').getAttribute('href'),"
            " hash: location.hash})"
        )
        check("路线作者卡→主页：返回链接=返回学习路线（来源感知，不再沿用旧知识库）",
              "返回学习路线" in st["back"] and st["href"] == "#/u/c/route/m-starter-route"
              and st["hash"] == "#/u/c", st)
        page.click("#profile-back")
        wait_hash(page, "#/u/c/route/")
        page.wait_for_timeout(300)
        check("主页返回路线：路线详情正常渲染", page.evaluate(
            "() => document.getElementById('route-title').textContent === '入门路线'"))
        page.click("#back-link")
        page.locator("#profile-title").wait_for()
        page.wait_for_timeout(300)
        check("路线页自身的「返回主页」保留主页原来源（返回知识库，不形成往返循环）", page.evaluate(
            "() => document.getElementById('profile-back').textContent.includes('返回知识库')"
            " && document.getElementById('profile-back').getAttribute('href').startsWith('#/wiki')"))
        page.goto(URL + "#/wiki")
        page.locator(".route-card").first.wait_for()
        page.wait_for_timeout(200)

        # —— 成员A主页与另一条路线 ——
        page.goto(URL + "#/u/a")
        page.locator("#profile-title").wait_for()
        page.wait_for_timeout(300)
        check("成员A主页：ESP32-S3 驱动入门路线", page.evaluate(
            "() => document.querySelector('.p-route-title').textContent.includes('ESP32-S3 驱动入门路线')"))
        page.goto(URL + "#/u/a?tab=sites")
        page.wait_for_timeout(300)
        site_archive = page.evaluate(
            "() => ({titleHref: document.querySelector('.p-work-title').getAttribute('href'),"
            " text: document.querySelector('.p-work').textContent,"
            " tag: document.querySelector('.p-work-title').tagName})"
        )
        check("成员A网站推荐：档案条目主按钮指向知识库规范详情",
              site_archive["tag"] == "A" and site_archive["titleHref"] == "#/k/m-example-site"
              and "示例好站" in site_archive["text"] and "规范详情在知识库" in site_archive["text"], site_archive)
        page.click(".p-work-title")
        wait_hash(page, "#/k/m-example-site")
        page.locator("#resource-title").wait_for()
        page.wait_for_timeout(250)
        check("档案→知识库站点详情：演示按钮不跳转",
              page.evaluate("() => !!document.querySelector('#view-resource button#resource-primary')")
              and not page.evaluate("() => !!document.querySelector('#view-resource a[href*=\"example.com\"]')"))
        page.click("#resource-back-link")
        wait_hash(page, "#/u/a")
        page.wait_for_timeout(250)
        check("站点详情返回作者主页（保留网站推荐 tab）", page.evaluate(
            "() => location.hash === '#/u/a?tab=sites'"
            " && document.getElementById('profile-tab-sites').getAttribute('aria-selected') === 'true'"))

        # —— 无效深链优雅空态 ——
        page.goto(URL + "#/u/zzz")
        page.wait_for_timeout(300)
        check("无效成员→优雅空态+返回知识库", page.evaluate(
            "() => document.querySelector('#view-profile .empty-block h2').textContent === '没有找到这位成员'"))
        page.goto(URL + "#/u/c/route/nope")
        page.wait_for_timeout(300)
        check("无效路线→优雅空态", page.evaluate(
            "() => document.querySelector('#view-route .empty-block h2').textContent === '没有找到这条学习路线'"))
        page.goto(URL + "#/u/a/route/m-starter-route")
        page.wait_for_timeout(300)
        check("路线与作者不匹配→空态（路线归作者个人所有）", page.evaluate(
            "() => !!document.querySelector('#view-route .empty-block')"))

        # —— 路线详情完整结构（冷加载深链） ——
        page.goto(URL + "#/u/c/route/m-starter-route")
        page.locator("#route-title").wait_for()
        page.wait_for_timeout(400)
        check("路线详情：标题/kicker/演示标记", page.evaluate(
            "() => document.getElementById('route-title').textContent === '入门路线'"
            " && document.querySelector('.dc-kicker').textContent.includes('MEMBER / ROUTE')"
            " && document.querySelector('.dc-flags').textContent.includes('界面演示数据')"))
        check("08 路线详情顶栏知识库激活（含 aria-current）", page.evaluate(
            "() => document.querySelector('.topnav a[data-nav=wiki]').classList.contains('is-active')"
            " && document.querySelector('.topnav a[data-nav=wiki]').getAttribute('aria-current') === 'page'"))
        check("完整作者卡：昵称/已获批/方向/简介/查看主页", page.evaluate(
            "() => {const a = document.querySelector('.author-row');"
            " return a.textContent.includes('联调测试C') && a.textContent.includes('已获批')"
            " && a.textContent.includes('驱动与固件') && a.querySelector('.author-bio').textContent.length > 10"
            " && document.getElementById('author-home').getAttribute('href') === '#/u/c';}"))
        check("个人经验提示自然不吓人（非官方统一课程）", page.evaluate(
            "() => {const n = document.getElementById('route-note');"
            " return n.textContent.includes('不是官方统一课程') && n.textContent.includes('学习经历')"
            " && !n.textContent.includes('警告') && !n.textContent.includes('风险');}"))
        check("定位/适合人群/作者自述/前置知识齐全", page.evaluate(
            "() => {const t = [...document.querySelectorAll('.dc-section h3')].map(h => h.textContent);"
            " return t.includes('定位与适合人群') && t.includes('作者自述') && t.includes('前置知识')"
            " && t.includes('分阶段路线 · 4 个阶段') && t.includes('相关板子与驱动') && t.includes('资源链接');}"))
        stages = page.evaluate(
            "() => [...document.querySelectorAll('.stage-block')].map(b => ({"
            " id: b.id, title: b.querySelector('h4').textContent,"
            " fields: [...b.querySelectorAll('.stage-field > i')].map(i => i.textContent)}))"
        )
        check("4 个阶段块，每阶段目标/推荐资料/完成标准",
              len(stages) == 4 and all(s["fields"] == ["目标", "推荐资料", "完成标准"] for s in stages), stages)
        check("阶段标题沿用联调 fixture", stages[0]["title"] == "阶段一：环境与点灯"
              and stages[3]["title"] == "阶段四：综合小项目", stages)
        check("阶段推荐资料含社区板卡深链", page.evaluate(
            "() => !!document.querySelector('#stage-1 .stage-materials a[href*=\"#/i/m-stm32-min-system\"]')"))
        page.evaluate("() => document.querySelector('#stage-2 .mat-demo').click()")
        page.wait_for_timeout(200)
        check("阶段演示资料→toast 占位不跳转", page.evaluate(
            "() => document.getElementById('toast').textContent.includes('占位')"))
        check("相关板子深链 07（在社区查看）", page.evaluate(
            "() => {const a = document.querySelector('.pack-row');"
            " return a.getAttribute('href') === '../07-community-explore/index.html#/i/m-stm32-min-system'"
            " && a.textContent.includes('在社区查看');}"))
        page.evaluate("() => [...document.querySelectorAll('.dc-section')].find(s => s.querySelector('h3').textContent === '资源链接').querySelector('button').click()")
        page.wait_for_timeout(200)
        check("资源链接演示→toast 不跳转", page.evaluate(
            "() => document.getElementById('toast').textContent.includes('不实际跳转')"))
        check("路线详情不显示编造日期", page.evaluate(
            "() => !document.getElementById('view-route').textContent.includes('2026-02-01')"))
        check("阅读宽度舒适（摘要≤720px，阶段正文限宽）", page.evaluate(
            "() => document.querySelector('.dc-summary').getBoundingClientRect().width <= 720"
            " && document.querySelector('.stage-field').getBoundingClientRect().width <= 720"))
        check("阶段导航 4 项（右栏 sticky）", page.evaluate(
            "() => document.querySelectorAll('#stage-nav button').length === 4"
            " && getComputedStyle(document.querySelector('.detail-rail')).position === 'sticky'"))
        page.click('#stage-nav button[data-stage="stage-3"]')
        page.wait_for_timeout(800)
        spy = page.evaluate(
            "() => ({y: window.scrollY, cur: document.querySelector('#stage-nav button[aria-current=\"true\"]').dataset.stage})"
        )
        check("阶段锚点滚动+scrollspy 高亮第 3 阶段", spy["y"] > 100 and spy["cur"] == "stage-3", spy)
        page.click("#copy-link")
        page.wait_for_timeout(300)
        check("复制深链真实可用（已复制）", page.evaluate(
            "() => document.getElementById('copy-link').textContent.includes('已复制')"))
        check("作者本人：路线编辑入口（演示）", page.evaluate(
            "() => !!document.querySelector('#view-route:not([hidden]) #edit-row')"
            " && !!document.querySelector('#view-route:not([hidden]) #edit-route-btn')"))
        page.click("#edit-route-btn")
        page.wait_for_timeout(250)
        check("编辑路线对话框（未接后端）", page.evaluate(
            "() => document.getElementById('dialog-title').textContent === '编辑学习路线（原型说明）'"
            " && document.getElementById('dialog-body').textContent.includes('未连接真实发布接口')"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(250)
        check("Esc 只关对话框，不误触发路线返回（事件不冒泡）", page.evaluate(
            "() => document.getElementById('dialog-backdrop').hidden"
            " && location.hash === '#/u/c/route/m-starter-route'"
            " && !document.getElementById('view-route').hidden"))
        page.click("#account-btn")
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        check("路线页菜单 Esc 只关菜单（不误从路线返回），焦点归还头像钮", page.evaluate(
            "() => document.getElementById('account-menu').hidden"
            " && location.hash === '#/u/c/route/m-starter-route'"
            " && document.activeElement.id === 'account-btn'"))
        no_overflow(page, "1440 路线详情")

        # —— 身份切换：编辑入口随视角变化，滚动保持 ——
        y_before = page.evaluate("() => window.scrollY")
        set_identity(page, "a")
        page.wait_for_timeout(200)
        y_after = page.evaluate("() => window.scrollY")
        check("成员A看路线：无编辑入口", page.evaluate(
            "() => !document.querySelector('#view-route:not([hidden]) #edit-row')"))
        check("身份切换保持阅读滚动位置", y_before > 100 and abs(y_after - y_before) <= 4, (y_before, y_after))
        set_identity(page, "admin")
        page.wait_for_timeout(200)
        check("管理员：事后管理行（演示）无编辑入口", page.evaluate(
            "() => !!document.querySelector('#view-route:not([hidden]) #admin-row')"
            " && !document.querySelector('#view-route:not([hidden]) #edit-row')"))
        page.evaluate("() => [...document.querySelectorAll('#admin-row button')].find(b => b.textContent.includes('隐藏')).click()")
        page.wait_for_timeout(200)
        check("隐藏（演示）→toast 需原因+审计", page.evaluate(
            "() => document.getElementById('toast').textContent.includes('原因')"
            " && document.getElementById('toast').textContent.includes('审计')"))
        set_identity(page, "anon")
        page.wait_for_timeout(200)
        check("匿名：无编辑/管理入口（公开阅读）", page.evaluate(
            "() => !document.querySelector('#view-route:not([hidden]) #edit-row')"
            " && !document.querySelector('#view-route:not([hidden]) #admin-row')"))
        set_identity(page, "c")

        # —— ESP32 路线：工具真实链接 / 进阶难度 ——
        page.goto(URL + "#/u/a/route/m-esp32-s3-route")
        page.locator("#route-title").wait_for()
        page.wait_for_timeout(400)
        check("ESP32 路线：3 阶段/进阶/建议 3 周", page.evaluate(
            "() => document.querySelectorAll('.stage-block').length === 3"
            " && document.querySelector('.dc-meta-line').textContent.includes('进阶')"
            " && document.querySelector('.dc-meta-line').textContent.includes('建议 3 周')"))
        check("阶段工具资料=真实引脚规划器链接（新窗）", page.evaluate(
            "() => {const a = document.querySelector('#stage-3 .stage-materials a[target=\"_blank\"]');"
            " return a && a.getAttribute('href') === '../../tools/esp32s3-pin-planner.html';}"))
        check("相关驱动深链 m-esp32-driver", page.evaluate(
            "() => document.querySelector('.pack-row').getAttribute('href') === '../07-community-explore/index.html#/i/m-esp32-driver'"))

        # —— Esc 从路线返回来源（知识库） ——
        page.goto(URL + "#/wiki?dir=driver")
        page.locator(".route-card").first.wait_for()
        page.wait_for_timeout(300)
        check("旧 dir=driver 链接忽略筛选并显示全部路线", len(route_ids(page)) == 2)
        page.click('.route-card[data-route="m-esp32-s3-route"] .rc-title')
        wait_hash(page, "#/u/a/route/")
        page.wait_for_timeout(300)
        page.keyboard.press("Escape")
        wait_hash(page, "#/wiki")
        page.wait_for_timeout(300)
        check("Esc 从路线返回知识库（旧参数不渲染筛选）", len(route_ids(page)) == 2
              and page.evaluate("() => !document.getElementById('dir-filters')"))

        # —— 菜单与对话框基础 ——
        page.goto(URL + "#/wiki")
        page.locator(".route-card").first.wait_for()
        page.wait_for_timeout(300)
        page.click("#account-btn")
        page.wait_for_timeout(200)
        check("菜单打开：4 档演示身份", page.evaluate(
            "() => !document.getElementById('account-menu').hidden"
            " && document.querySelectorAll('.identity-row').length === 4"
            " && document.getElementById('account-btn').getAttribute('aria-expanded') === 'true'"))
        check("菜单：我的主页链自己（#/u/c）", page.evaluate(
            "() => !document.getElementById('menu-profile').hidden"))
        page.keyboard.press("ArrowDown")
        page.wait_for_timeout(100)
        check("菜单 ArrowDown 移动焦点", page.evaluate(
            "() => document.activeElement.classList.contains('menu-item')"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        check("菜单 Esc 关闭并归还头像钮", page.evaluate(
            "() => document.getElementById('account-menu').hidden && document.activeElement.id === 'account-btn'"))
        page.click("#account-btn")
        page.wait_for_timeout(150)
        page.mouse.click(400, 400)
        page.wait_for_timeout(150)
        check("外点关闭菜单", page.evaluate("() => document.getElementById('account-menu').hidden"))

        # —— 菜单目的地：我的主页→08 当前身份主页；工作台/内容/状态→07；演示按钮不伪造 ——
        page.click("#account-btn")
        page.wait_for_timeout(150)
        dest = page.evaluate(
            "() => ({profileTag: document.getElementById('menu-profile').tagName,"
            " head: document.getElementById('menu-head').textContent,"
            " content: document.getElementById('menu-content').getAttribute('href'),"
            " status: document.getElementById('menu-status').getAttribute('href'),"
            " admin: document.getElementById('menu-admin').hidden})"
        )
        check("08 菜单（身份C）：我的主页为按钮，内容/状态链 07 tab，管理台隐藏",
              dest["profileTag"] == "BUTTON" and "联调测试C" in dest["head"]
              and dest["content"] == "../07-community-explore/index.html#/me?tab=content"
              and dest["status"] == "../07-community-explore/index.html#/me?tab=status"
              and dest["admin"], dest)
        page.click("#menu-profile")
        wait_hash(page, "#/u/c")
        page.wait_for_timeout(250)
        check("08 我的主页→当前身份公开主页 #/u/c", page.evaluate("() => location.hash") == "#/u/c")
        page.goto(URL + "#/wiki")
        page.locator(".route-card").first.wait_for()
        page.wait_for_timeout(200)
        page.click("#account-btn")
        page.click("#menu-workspace")
        page.wait_for_url(lambda u: "07-community-explore" in u)
        page.locator("#me-title").wait_for()
        check("08 个人工作台→07 #/me（身份 C 一致）", page.evaluate("() => location.hash") == "#/me"
              and page.evaluate("() => document.getElementById('menu-head').textContent").find("联调测试C") >= 0
              and page.evaluate("() => document.getElementById('me-title').textContent") == "个人工作台")
        page.go_back()
        page.wait_for_url(lambda u: "08-knowledge-profiles" in u)
        page.locator(".route-card").first.wait_for()
        page.wait_for_timeout(200)
        # 匿名：我的主页→登录说明（不伪造主页）
        set_identity(page, "anon")
        page.click("#account-btn")
        page.click("#menu-profile")
        page.wait_for_timeout(200)
        check("08 匿名点我的主页→登录说明对话框（不伪造主页）", page.evaluate(
            "() => !document.getElementById('dialog-backdrop').hidden"
            " && document.getElementById('dialog-title').textContent === '登录 / 注册（原型说明）'"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        # 管理员：无成员公开主页→演示说明
        set_identity(page, "admin")
        check("08 管理员身份：管理台入口出现（链 07 admin tab）", page.evaluate(
            "() => !document.getElementById('menu-admin').hidden"
            " && document.getElementById('menu-admin').getAttribute('href') === '../07-community-explore/index.html#/me?tab=admin'"))
        page.click("#account-btn")
        page.click("#menu-profile")
        page.wait_for_timeout(200)
        check("08 管理员点我的主页→演示说明（无成员公开主页）", page.evaluate(
            "() => document.getElementById('dialog-title').textContent === '我的主页'"
            " && document.getElementById('dialog-body').textContent.includes('没有成员公开主页')"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        set_identity(page, "c")
        no_overflow(page, "1440 菜单/对话框后")

        # —— 跨原型导航真实可达（独立页避免污染主状态） ——
        ext = ctx.new_page()
        attach(ext, "ext-nav")
        ext.goto(URL)
        ext.locator(".route-card").first.wait_for()
        ext.click('.topnav a[data-nav="explore"]')
        ext.wait_for_url(lambda u: "07-community-explore" in u)
        ext.locator(".feed-item").first.wait_for()
        check("社区探索真实链接→07 内容流 10 条成员作品（资料不重复）", ext.locator(".feed-item").count() == 10)
        ext.go_back()
        ext.wait_for_url(lambda u: "08-knowledge-profiles" in u)
        ext.locator(".route-card").first.wait_for()
        check("从 07 后退→08 知识库正常渲染", len(route_ids(ext)) == 2)
        ext.click('.topnav a[data-nav="home"]')
        ext.wait_for_url(lambda u: "06-product-landing" in u)
        ext.locator("#hero-title").wait_for()
        check("首页真实链接→06 首屏", ext.evaluate("() => !!document.getElementById('hero-title')"))
        ext.go_back()
        ext.wait_for_url(lambda u: "08-knowledge-profiles" in u)
        ext.locator(".route-card").first.wait_for()
        # 品牌 logo：真实回 06 首页，后退恢复 08 当前带筛选的路线视图（不重置本 section）
        ext.goto(URL + "#/wiki?dir=embedded&diff=beginner")
        ext.locator(".route-card").first.wait_for()
        ext.wait_for_timeout(250)
        ext.click(".brand")
        ext.wait_for_url(lambda u: "06-product-landing" in u)
        ext.locator("#hero-title").wait_for()
        check("品牌 logo→06 首页（非重置 08 知识库）", ext.evaluate("() => !!document.getElementById('hero-title')"))
        ext.go_back()
        ext.wait_for_url(lambda u: "08-knowledge-profiles" in u)
        ext.locator(".route-card").first.wait_for()
        ext.wait_for_timeout(250)
        check("浏览器后退→08 旧 dir/diff 参数被忽略且路线正常",
              len(route_ids(ext)) == 2
              and ext.evaluate("() => !document.getElementById('dir-filters')"
                               " && !document.getElementById('diff-filters')"))
        ext.goto(URL + "#/u/c/route/m-starter-route")
        ext.locator("#route-title").wait_for()
        ext.click(".pack-row")
        ext.wait_for_url(lambda u: "07-community-explore" in u)
        ext.locator("#detail-title").wait_for()
        check("相关板子→07 独立详情（STM32 最小系统板）", ext.evaluate(
            "() => document.getElementById('detail-title').textContent === 'STM32 最小系统板'"))
        ext.go_back()
        ext.wait_for_url(lambda u: "08-knowledge-profiles" in u)
        ext.locator("#route-title").wait_for()
        check("从 07 详情后退→08 路线详情", ext.evaluate(
            "() => document.getElementById('route-title').textContent === '入门路线'"))
        ext.click("#author-home")
        wait_hash(ext, "#/u/c")
        ext.locator("#profile-title").wait_for()
        check("作者卡→作者主页", ext.evaluate(
            "() => document.getElementById('profile-title').textContent.includes('联调测试C')"))
        ext.go_back()
        ext.locator("#route-title").wait_for()
        check("从主页后退→路线详情", ext.evaluate(
            "() => document.getElementById('route-title').textContent === '入门路线'"))
        ext.close()

        check("全程 0 真实下载（桌面）", len(DOWNLOADS) == 0, DOWNLOADS)
        check("0 JS 错误（桌面全程）", len(ERRORS) == 0, ERRORS)
        ctx.close()

        # ═══════════ reduced-motion 1440×1000 ═══════════
        rctx = browser.new_context(viewport={"width": 1440, "height": 1000}, reduced_motion="reduce")
        rpage = rctx.new_page()
        attach(rpage, "reduced")
        rpage.goto(URL, wait_until="domcontentloaded")
        rpage.locator(".route-card").first.wait_for()
        rop = rpage.evaluate(
            "() => [...document.querySelectorAll('.route-card')].map(e => parseFloat(getComputedStyle(e).opacity))"
        )
        check("reduced：路线卡加载即可见（opacity 全 1）", all(o == 1 for o in rop), rop)
        ranim = rpage.evaluate(
            "() => ({card: getComputedStyle(document.querySelector('.route-card')).animationName,"
            " view: getComputedStyle(document.getElementById('view-wiki')).animationName,"
            " sb: getComputedStyle(document.documentElement).scrollBehavior})"
        )
        check("reduced：卡片/视图动画 none、平滑滚动 auto",
              ranim["card"] == "none" and ranim["view"] == "none" and ranim["sb"] == "auto", ranim)
        rpage.fill("#wiki-search", "STM32")
        rpage.wait_for_timeout(150)
        check("reduced：全局搜索功能不变（1 条）", rpage.locator("#global-results .route-card").count() == 1)
        rpage.click("#wiki-search-clear")
        rpage.click(".route-card .rc-title")
        wait_hash(rpage, "#/u/c/route/")
        rpage.locator("#route-title").wait_for()
        rpage.wait_for_timeout(200)
        check("reduced：路线导航功能不变", rpage.evaluate(
            "() => document.getElementById('route-title').textContent === '入门路线'"))
        rpage.click('#stage-nav button[data-stage="stage-2"]')
        rpage.wait_for_timeout(200)
        check("reduced：阶段锚点即时滚动功能不变", rpage.evaluate("() => window.scrollY > 50"))
        rpage.click("#back-link")
        wait_hash(rpage, "#/wiki")
        rpage.wait_for_timeout(200)
        check("reduced：返回功能不变", len(route_ids(rpage)) == 2)
        rpage.click("#account-btn")
        rpage.wait_for_timeout(150)
        rpage.keyboard.press("Escape")
        rpage.wait_for_timeout(150)
        check("reduced：菜单 Esc 归还焦点", rpage.evaluate("() => document.activeElement.id === 'account-btn'"))
        no_overflow(rpage, "reduced 1440")
        check("reduced：0 JS 错误", len([e for e in ERRORS if e.startswith("[reduced]")]) == 0)
        if "--shots" in sys.argv:
            rpage.evaluate("window.scrollTo(0, 0)")
            rpage.mouse.move(0, 0)
            rpage.wait_for_timeout(200)
            rpage.screenshot(path=str(HERE / "reduced-wiki.png"))
        rctx.close()

        # ═══════════ 宽屏 1920×1080 过渡 / 2552×1308 实际验收尺寸 ═══════════
        ctx1920 = browser.new_context(viewport={"width": 1920, "height": 1080})
        p1920 = ctx1920.new_page()
        attach(p1920, "wide1920")
        p1920.goto(URL)
        p1920.locator(".route-card").first.wait_for()
        p1920.wait_for_timeout(600)
        m1920 = p1920.evaluate(
            "() => {const c = document.querySelector('.wiki-wrap').getBoundingClientRect();"
            " const card = document.querySelector('.route-card').getBoundingClientRect();"
            " const k = document.querySelector('.container').getBoundingClientRect();"
            " return {iw: innerWidth, dpr: devicePixelRatio, sw: document.documentElement.scrollWidth,"
            " w: c.width, left: c.left, right: document.body.clientWidth - c.right, card: card.width,"
            " container: k.width, title: parseFloat(getComputedStyle(document.getElementById('wiki-title')).fontSize),"
            " rcTitle: parseFloat(getComputedStyle(document.querySelector('.rc-title')).fontSize)};}"
        )
        check("1920：知识库 1180 容器 + 目录行、无横向溢出",
              m1920["iw"] == 1920 and m1920["dpr"] == 1 and m1920["sw"] <= 1920
              and 1170 <= m1920["w"] <= 1190 and 920 <= m1920["card"] <= 950
              and m1920["container"] >= 1230 and m1920["title"] >= 43
              and m1920["rcTitle"] >= 19 and abs(m1920["left"] - m1920["right"]) <= 2, m1920)
        ctx1920.close()

        wctx = browser.new_context(viewport={"width": 2552, "height": 1308})
        wpage = wctx.new_page()
        attach(wpage, "wide")
        wpage.goto(URL)
        wpage.locator(".route-card").first.wait_for()
        wpage.wait_for_timeout(800)
        wide = wpage.evaluate(
            "() => {const c = document.querySelector('.wiki-wrap').getBoundingClientRect();"
            " const card = document.querySelector('.route-card').getBoundingClientRect();"
            " const k = document.querySelector('.container').getBoundingClientRect();"
            " return {iw: innerWidth, dpr: devicePixelRatio, sw: document.documentElement.scrollWidth,"
            " w: c.width, left: c.left, right: document.body.clientWidth - c.right, card: card.width,"
            " container: k.width, title: parseFloat(getComputedStyle(document.getElementById('wiki-title')).fontSize),"
            " rcTitle: parseFloat(getComputedStyle(document.querySelector('.rc-title')).fontSize)};}"
        )
        check("2552：知识库 1240 容器 + 目录行、无横向溢出",
              wide["iw"] == 2552 and wide["dpr"] == 1 and wide["sw"] <= 2552
              and 1230 <= wide["w"] <= 1250 and 940 <= wide["card"] <= 980
              and abs(wide["left"] - wide["right"]) <= 2, wide)
        check("2552：详情容器利用宽屏（1440）+标题提升",
              wide["container"] >= 1240 and wide["title"] >= 51 and wide["rcTitle"] >= 19, wide)
        no_overflow(wpage, "2552 知识库路线")
        wpage.goto(URL + "#/wiki?tab=sites")
        wpage.wait_for_timeout(300)
        no_overflow(wpage, "2552 工具与站点")
        wpage.goto(URL + "#/k/jiben-gaoshu-y1")
        wpage.locator("#resource-title").wait_for()
        wpage.wait_for_timeout(300)
        no_overflow(wpage, "2552 资料详情")
        wpage.goto(URL + "#/wiki?diff=beginner")
        wpage.locator(".route-card").first.wait_for()
        wpage.wait_for_timeout(250)
        no_overflow(wpage, "2552 知识库难度筛选")
        wpage.goto(URL + "#/u/c/route/m-starter-route")
        wpage.locator("#route-title").wait_for()
        wpage.wait_for_timeout(400)
        wdetail = wpage.evaluate(
            "() => ({sumW: document.querySelector('.dc-summary').getBoundingClientRect().width,"
            " artW: document.querySelector('.detail-article').getBoundingClientRect().width,"
            " railW: document.querySelector('.detail-rail').getBoundingClientRect().width,"
            " railPos: getComputedStyle(document.querySelector('.detail-rail')).position,"
            " cols: getComputedStyle(document.querySelector('.detail-cols')).gridTemplateColumns.split(' ').length,"
            " h1: parseFloat(getComputedStyle(document.getElementById('route-title')).fontSize)})"
        )
        check("2552：路线正文行长受控（≤760px）+右栏 sticky 两列+标题放大",
              wdetail["sumW"] <= 760 and wdetail["artW"] >= 930 and wdetail["railW"] >= 330
              and wdetail["railPos"] == "sticky" and wdetail["cols"] == 2
              and wdetail["h1"] >= 45, wdetail)
        no_overflow(wpage, "2552 路线详情")
        wpage.goto(URL + "#/u/c")
        wpage.locator("#profile-title").wait_for()
        wpage.wait_for_timeout(300)
        no_overflow(wpage, "2552 成员主页")
        wpage.goto(URL)
        wpage.locator(".route-card").first.wait_for()
        wpage.wait_for_timeout(300)
        wpage.click("#account-btn")
        wpage.wait_for_timeout(250)
        no_overflow(wpage, "2552 菜单开")
        wpage.keyboard.press("Escape")
        check("1920/2552：0 JS 错误", len([e for e in ERRORS if e.startswith("[wide")]) == 0)
        if "--shots" in sys.argv:
            wpage.goto(URL)
            wpage.locator(".route-card").first.wait_for()
            wpage.wait_for_timeout(800)
            wpage.mouse.move(0, 0)
            wpage.wait_for_timeout(200)
            wpage.screenshot(path=str(HERE / "wide-wiki.png"))
            wpage.goto(URL + "#/u/c/route/m-starter-route")
            wpage.locator("#route-title").wait_for()
            wpage.wait_for_timeout(500)
            wpage.mouse.move(0, 0)
            wpage.wait_for_timeout(200)
            wpage.screenshot(path=str(HERE / "wide-route.png"))
        wctx.close()

        # ═══════════ 交付截图（全部断言通过后） ═══════════
        failed = [r for r in RESULTS if not r["ok"]]
        if "--shots" in sys.argv and not failed:
            sctx = browser.new_context(viewport={"width": 1440, "height": 1000})

            def shot(pg, name):
                pg.mouse.move(0, 0)          # 清掉 hover 残留
                pg.wait_for_timeout(250)
                pg.screenshot(path=str(HERE / name))

            sp = sctx.new_page()
            attach(sp, "shots")
            sp.goto(URL)
            sp.locator(".route-card").first.wait_for()
            sp.wait_for_timeout(900)
            shot(sp, "wiki.png")
            sp.fill("#wiki-search", "STM32")
            sp.wait_for_timeout(500)
            shot(sp, "wiki-search-global.png")
            sp.fill("#wiki-search", "")
            sp.wait_for_timeout(300)
            sp.click("#wiki-tab-heritage")
            sp.wait_for_timeout(400)
            shot(sp, "wiki-heritage.png")
            sp.click("#wiki-tab-sites")
            sp.wait_for_timeout(400)
            shot(sp, "wiki-sites.png")
            sp.click("#wiki-tab-docs")
            sp.wait_for_timeout(400)
            shot(sp, "wiki-docs.png")
            sp.goto(URL + "#/k/jiben-gaoshu-y1")
            sp.locator("#resource-title").wait_for()
            sp.wait_for_timeout(400)
            shot(sp, "resource-detail.png")
            # 公开阅读视角（成员A看C主页/路线）；等身份 toast 自然消失
            sp.click("#account-btn")
            sp.click('.identity-row[data-identity="a"]')
            sp.wait_for_timeout(200)
            sp.keyboard.press("Escape")
            sp.wait_for_timeout(3000)
            sp.goto(URL + "#/u/c")
            sp.locator("#profile-title").wait_for()
            sp.wait_for_timeout(600)
            shot(sp, "profile.png")
            sp.goto(URL + "#/u/c/route/m-starter-route")
            sp.locator("#route-title").wait_for()
            sp.wait_for_timeout(600)
            shot(sp, "route.png")
            sp.evaluate("() => document.getElementById('stage-2').scrollIntoView({block:'start', behavior:'instant'})")
            sp.wait_for_timeout(400)
            shot(sp, "route-stages.png")
            sp.close()
            # 作者本人视角（C看自己主页）：新页面，无上次查看/toast 残留
            sp2 = sctx.new_page()
            attach(sp2, "shots-author")
            sp2.goto(URL)
            sp2.evaluate("() => localStorage.setItem('dc-nav-demo-identity-v1','c')")
            sp2.reload()
            sp2.goto(URL + "#/u/c")
            sp2.locator("#profile-title").wait_for()
            sp2.wait_for_timeout(700)
            shot(sp2, "profile-author.png")
            sp2.goto(URL + "#/wiki")
            sp2.locator(".route-card").first.wait_for()
            sp2.wait_for_timeout(500)
            sp2.click("#account-btn")
            sp2.wait_for_timeout(300)
            shot(sp2, "menu.png")
            sp2.keyboard.press("Escape")
            sp2.click("#account-btn")
            sp2.wait_for_timeout(200)
            sp2.click("#menu-auth")
            sp2.wait_for_timeout(400)
            shot(sp2, "dialog.png")
            sp2.close()
            sctx.close()
            lctx = browser.new_context()
            lpg = lctx.new_page()
            for lw, lh, name in [(1366, 768, "wiki-1366x768.png"),
                                 (1440, 900, "wiki-1440x900.png"),
                                 (1536, 864, "wiki-1536x864.png"),
                                 (2550, 1307, "wiki-2550x1307.png")]:
                lpg.set_viewport_size({"width": lw, "height": lh})
                lpg.goto(URL)
                lpg.locator(".route-card").first.wait_for()
                lpg.wait_for_timeout(600)
                lpg.screenshot(path=str(HERE / name))
            lctx.close()
            print("SHOTS OK")

        browser.close()

    failed = [r for r in RESULTS if not r["ok"]]
    out = {
        "meta": {"prototype": "previews/08-knowledge-profiles", "round": 7, "browser": "Edge (Chromium) headless, file://",
                 "viewports": ["1440x1000", "1920x1080", "2552x1308", "1440x760（滚动恢复测试临时）", "1440x1000 reduced-motion"],
                 "mobile": "未做（本轮仅桌面）"},
        "summary": {"total": len(RESULTS), "passed": len(RESULTS) - len(failed), "failed": len(failed)},
        "checks": RESULTS,
    }
    (HERE / "verify-results.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n{len(RESULTS) - len(failed)}/{len(RESULTS)} passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(run())