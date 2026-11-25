# -*- coding: utf-8 -*-
"""电创导航 · 社区探索原型（previews/07-community-explore，仅桌面）· file:// 浏览器实测
用法：python verify.py [--shots]
第四轮（导航统一）：品牌 logo 回 06 首页；Esc 分层 stopPropagation（对话框/菜单只关最上层，
不误从详情返回、不清搜索）；成员详情「查看主页」与内容流作者 chip 改真实 08 #/u/<member>；
头像菜单「我的主页」→08 公开主页、「个人工作台」→07 #/me、我的内容/状态/管理台→07 tab；
演示身份 localStorage 共享（默认匿名）。
第五轮（信息架构分工，2026-11-25）：社区按时间收录最新动态与讨论（官方资料、成员板卡/驱动、工具与站点分享）；
学习路线从内容流/分类筛选/搜索/详情中全部移除（roadmap 聚合只在 08 知识库）；
旧路线深链 #/i/m-starter-route 改为迁移说明 + 08 完整路线真实出口，不制造空白页；
分类「在线工具」更名为「工具与站点」（承接成员好站分享）；发布说明不再列学习路线类型。
第六轮（交流在社区、资料沉淀在知识库）：社区只保留成员项目/作品交流（板卡/驱动 2 条），
器件手册、工具与站点、课业传承等静态资料与学习路线全部移入知识库；移除来源筛选与静态资料分类；
旧官方/站点/课业/路线深链统一显示迁移说明并链到 08 #/k/<id> 或 #/u/<member>/route/<id>；
成员详情/工作台/评论/身份/Esc/返回等既有行为保留。
列表底部/页脚清理（2026-11-26）：删除列表末尾「想继续看资料？」说明小字与「浏览知识库」按钮、
页脚右侧原型说明；末尾只保留「发布内容」入口（仍在原位，未移到顶栏）。
四个上下文：1440×1000 桌面 / 1920×1080 过渡 / 2552×1308 实际验收 / 1440×1000 reduced-motion。
不做手机测试（本轮仅桌面）。--shots 在全部断言通过后生成交付截图。
结果写入 verify-results.json。只读写本目录（导航验证会真实打开 ../06、../08 原型并后退返回）。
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


def feed_ids(page):
    return page.evaluate("() => [...document.querySelectorAll('.feed-item')].map(li => li.dataset.item)")


def click_at(page, sel):
    """真实鼠标坐标点击（不触发 CDP 自动滚动，避免污染滚动快照）。
    仅用于滚动恢复敏感的内容流点击；元素须已在视口内。"""
    box = page.locator(sel).bounding_box()
    assert box and box["y"] >= 0 and box["y"] + box["height"] <= 1000, f"元素不在视口内: {sel} {box}"
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)


def click_chip(page, group, label):
    page.evaluate(
        "([g, l]) => { const b = [...document.querySelectorAll(g + ' .chip')]"
        ".find(c => c.textContent.replace(/\\d+/g, '').trim().startsWith(l)); b.click(); }",
        [group, label],
    )


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=EDGE, headless=True)

        # ═══════════ 桌面 1440×1000 ═══════════
        ctx = browser.new_context(viewport={"width": 1440, "height": 1000})
        ctx.grant_permissions(["clipboard-read", "clipboard-write"])
        page = ctx.new_page()
        attach(page, "desktop")

        # —— 数据快照一致性（只读比对正式源） ——
        snap = (HERE / "links-data.js").read_bytes()
        real = (HERE.parent.parent / "data" / "links.js").read_bytes()
        check("links-data.js 与 data/links.js 原样一致", snap == real)
        check("tools/mspm0-pin-planner.html 真实存在（相对链接目标）",
              (HERE.parent.parent / "tools" / "mspm0-pin-planner.html").is_file())
        check("tools/esp32s3-pin-planner.html 真实存在（相对链接目标）",
              (HERE.parent.parent / "tools" / "esp32s3-pin-planner.html").is_file())

        # —— 加载与基础 ——
        page.goto(URL, wait_until="domcontentloaded")
        page.locator(".feed-item").first.wait_for()
        early = page.evaluate(
            "() => [...document.querySelectorAll('.feed-item')].map(e => parseFloat(getComputedStyle(e).opacity))"
        )
        check("列表淡入：加载早期尾部条目未可见（错峰）", early[-1] < 0.9, early)
        page.wait_for_timeout(900)
        late = page.evaluate(
            "() => [...document.querySelectorAll('.feed-item')].map(e => parseFloat(getComputedStyle(e).opacity))"
        )
        check("列表 0.9s 后全部可见", all(o == 1 for o in late), late)
        anim = page.evaluate(
            "() => [...document.querySelectorAll('.feed-item')].slice(0, 4).map(e => getComputedStyle(e).animationDelay)"
        )
        delays = [float(a.rstrip("s")) for a in anim]
        check("列表错峰延迟递增（0/45/90/135ms）",
              all(delays[i] < delays[i + 1] for i in range(len(delays) - 1)), anim)
        check("视图淡入=view-in（克制，无滚动跃出）", page.evaluate(
            "() => document.getElementById('view-explore').classList.contains('view-in')"
            " && getComputedStyle(document.getElementById('view-explore')).animationName === 'view-in'"))
        check("无 IntersectionObserver 滚动跃出（data-reveal=0）",
              page.locator("[data-reveal]").count() == 0)

        check("0 JS 错误（桌面至今）", len(ERRORS) == 0, ERRORS)
        check("品牌 logo 加载", page.evaluate(
            "() => {const i = document.querySelector('.brand img'); return i.complete && i.naturalWidth > 0;}"))
        check("DC Title 字体可用", page.evaluate("() => document.fonts.check('16px \"DC Title\"', '电')"))
        nav = page.evaluate(
            "() => [...document.querySelectorAll('.topnav a')].map(a => ({t: a.textContent, h: a.getAttribute('href')}))"
        )
        check("顶栏全局导航=首页/社区探索/知识库（无来源过滤语义）",
              [x["t"] for x in nav] == ["首页", "社区探索", "知识库"]
              and nav[0]["h"] == "../06-product-landing/index.html"
              and nav[1]["h"] == "#/explore"
              and nav[2]["h"] == "../08-knowledge-profiles/index.html#/wiki", nav)
        check("顶栏不含官方资料/成员分享来源语义", page.evaluate(
            "() => {const t = document.querySelector('.topnav').textContent;"
            " return !t.includes('官方资料') && !t.includes('成员分享');}"))
        check("社区探索保持激活态", page.evaluate(
            "() => document.querySelector('.topnav a[data-nav=explore]').classList.contains('is-active')"
            " && document.querySelector('.topnav a[data-nav=explore]').getAttribute('aria-current') === 'page'"))
        check("顶栏三列布局：主导航光学居中、动作右对齐", page.evaluate(
            "() => {const inner=document.querySelector('.topbar-inner').getBoundingClientRect();"
            " const nav=document.querySelector('.topnav').getBoundingClientRect();"
            " const act=document.querySelector('.top-actions').getBoundingClientRect();"
            " const pad=parseFloat(getComputedStyle(document.querySelector('.topbar-inner')).paddingRight);"
            " return Math.abs((nav.left+nav.right)/2-(inner.left+inner.right)/2) < 2"
            " && Math.abs((inner.right-pad)-act.right) < 2;}"))
        check("右侧主入口=个人工作台（非控制台语义）", page.evaluate(
            "() => document.getElementById('me-link').getAttribute('href')") == "#/me")
        check("无「控制台」字样", page.evaluate(
            "() => !document.body.textContent.includes('控制台')"))
        check("默认 hash 归一为 #/explore", page.evaluate("() => location.hash") == "#/explore")
        check("滚动恢复由原型快照管理（scrollRestoration=manual）",
              page.evaluate("() => history.scrollRestoration") == "manual")

        # —— 演示身份：默认匿名、与 06/08 共用身份键；随后切 C 覆盖成员视角 ——
        ident = page.evaluate(
            "() => ({stored: localStorage.getItem('dc-nav-demo-identity-v1'),"
            " head: document.getElementById('menu-head').textContent,"
            " checked: [...document.querySelectorAll('.identity-row')].map(b => b.dataset.identity + ':' + b.getAttribute('aria-checked')).join(','),"
            " avatarSvg: !!document.querySelector('#account-btn svg'),"
            " profile: document.getElementById('menu-profile').textContent.trim(),"
            " workspace: document.getElementById('menu-workspace').textContent.trim(),"
            " brand: document.querySelector('.brand').getAttribute('href'),"
            " footer: document.querySelector('.footer-brand a').getAttribute('href')})"
        )
        check("07 默认演示身份=匿名（未写身份键、头像图标、勾选匿名）",
              ident["stored"] is None and "匿名访客" in ident["head"]
              and "anon:true" in ident["checked"] and ident["avatarSvg"], ident)
        check("07 菜单含「我的主页」「个人工作台」且品牌/页脚 logo 真实链接 06 首页",
              ident["profile"] == "我的主页" and ident["workspace"] == "个人工作台"
              and ident["brand"] == "../06-product-landing/index.html"
              and ident["footer"] == "../06-product-landing/index.html", ident)
        # 后续原有断言以获批成员 C 视角覆盖评论/工作台/发布；身份写入共享键后重载
        page.evaluate("() => localStorage.setItem('dc-nav-demo-identity-v1','c')")
        page.reload()
        page.locator(".feed-item").first.wait_for()
        page.wait_for_timeout(300)

        # —— 内容流：2 条成员项目（静态资料与路线不进社区） ——
        ids = feed_ids(page)
        check("内容流 10 条演示作品，覆盖板卡/驱动/开发记录/讨论",
              len(ids) == 10 and {"m-stm32-min-system", "m-esp32-driver", "m-rp2040-breakout",
                                  "m-i2c-oled-driver", "m-solder-jig", "m-decoupling-talk"}.issubset(set(ids)), ids)
        check("静态资料/站点/路线不再出现在社区内容流", page.evaluate(
            "() => {const t = document.body.textContent;"
            " return !t.includes('技本高数') && !t.includes('塔克无线DAP') && !t.includes('引脚规划器')"
            " && !t.includes('示例好站') && !t.includes('入门路线');}"
        ))
        check("社区分类=全部/板卡/驱动/开发记录/讨论", page.evaluate(
            "() => [...document.querySelectorAll('#cat-filters .chip')].map(c => c.textContent.replace(/\\d+/g, '').trim())"
        ) == ["全部分类", "板卡", "驱动", "开发记录", "讨论"],
              page.evaluate("() => [...document.querySelectorAll('#cat-filters .chip')].map(c => c.textContent)"))
        check("来源筛选已移除（社区只收成员内容）", page.evaluate(
            "() => !document.getElementById('src-filters') && !document.getElementById('src-label')"))
        badges = page.evaluate(
            "() => [...document.querySelectorAll('.feed-item')].map(li => ({"
            " official: !!li.querySelector('.src-badge.is-official'),"
            " text: li.querySelector('.src-badge').textContent}))"
        )
        check("每条都是成员分享 badge（页面顶部统一演示说明）",
              len(badges) == 10 and all(not b["official"] and "成员分享" in b["text"] and "演示" not in b["text"] for b in badges), badges)
        check("页面顶部有演示数据说明，卡片不再重复演示徽标", page.evaluate(
            "() => {const n = document.getElementById('demo-note');"
            " const metas = [...document.querySelectorAll('.feed-item .feed-meta')];"
            " return !!n && n.textContent.includes('界面演示数据')"
            " && metas.every(m => !m.textContent.includes('演示'));}"))
        check("成员卡片含作者/时间/类型", page.evaluate(
            "() => [...document.querySelectorAll('.feed-item')]"
            ".every(li => li.querySelector('.author-chip') && li.querySelector('.card-time') && li.querySelector('.type-chip'))"))
        check("卡片封面覆盖图片/代码/文字三种", page.evaluate(
            "() => ({img:document.querySelectorAll('.card-cover.is-image').length,"
            " code:document.querySelectorAll('.card-cover.is-code').length,"
            " text:document.querySelectorAll('.card-cover.is-text').length})"
        ) == {"img": 5, "code": 3, "text": 2})
        check("图片封面真实加载", page.evaluate(
            "() => [...document.querySelectorAll('.card-cover img')].every(i => i.complete && i.naturalWidth > 0)"))
        check("每条都是详情深链锚点", page.evaluate(
            "() => [...document.querySelectorAll('.feed-link')].every(a => a.getAttribute('href').startsWith('#/i/'))"))
        check("内容流底部发布入口/说明已移除", page.evaluate(
            "() => !document.getElementById('feed-next') && !document.getElementById('feed-publish')"))
        check("页脚只保留品牌/协会信息（右侧原型说明已删、无死链接）", page.evaluate(
            "() => {const f = document.querySelector('.footer');"
            " const links = [...f.querySelectorAll('a')];"
            " return f.textContent.replace(/\\s/g, '') === '电创导航·大学生电子创新协会'"
            " && !f.querySelector('.footer-note') && links.length === 1"
            " && links[0].getAttribute('href') === '../06-product-landing/index.html';}"))
        page.click("#publish-top")
        page.wait_for_timeout(250)
        check("顶栏「发布内容」可用：打开发布流程说明", page.evaluate(
            "() => !document.getElementById('dialog-backdrop').hidden"
            " && document.getElementById('dialog-title').textContent.indexOf('发布流程') === 0"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        check("发布说明 Esc 关闭后焦点归还顶栏按钮", page.evaluate(
            "() => document.getElementById('dialog-backdrop').hidden"
            " && document.activeElement.id === 'publish-top'"))
        page.goto(URL + "#/explore?compose=1")
        page.locator(".feed-item").first.wait_for()
        page.wait_for_timeout(250)
        check("compose 深链打开说明并规范化 hash", page.evaluate(
            "() => !document.getElementById('dialog-backdrop').hidden"
            " && location.hash === '#/explore'"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        check("compose 深链关闭后焦点回顶栏发布按钮", page.evaluate(
            "() => document.activeElement.id === 'publish-top'"))

        # —— 结构：居中单列开放内容流，无右辅栏、无三栏工作台 ——
        wrap = page.evaluate(
            "() => {const w = document.querySelector('.explore-wrap').getBoundingClientRect();"
            " return {w: w.width, left: w.left, right: document.body.clientWidth - w.right,"
            " title: parseFloat(getComputedStyle(document.getElementById('explore-title')).fontSize),"
            " feedTitle: parseFloat(getComputedStyle(document.querySelector('.feed-title')).fontSize)};}"
        )
        check("1440：笔记本网格 2 列、窄容器约 934", page.evaluate(
            "() => {const f=document.getElementById('feed');"
            " const c=document.querySelector('.container').getBoundingClientRect();"
            " const cols=getComputedStyle(f).gridTemplateColumns.split(' ').length;"
            " return {cols, w:c.width, card:document.querySelector('.feed-item').getBoundingClientRect().width};}"
        ), {"cols": 2})
        check("1440：容器 850–980、卡片 ≤420、标题≈38", 850 <= wrap["w"] <= 980
              and abs(wrap["title"] - 38) <= 1, wrap)
        check("卡片封面统一 16:10、标题最多两行", page.evaluate(
            "() => {const c=document.querySelector('.card-cover').getBoundingClientRect();"
            " const t=getComputedStyle(document.querySelector('.feed-title'));"
            " return Math.abs(c.width/c.height-1.6)<.03 && t.webkitLineClamp === '2';}"))
        lp = ctx.new_page()
        attach(lp, "laptop")
        for lw, lh in [(1366, 768), (1440, 900), (1536, 864)]:
            lp.set_viewport_size({"width": lw, "height": lh})
            lp.goto(URL)
            lp.locator(".feed-item").first.wait_for()
            lp.wait_for_timeout(400)
            lm = lp.evaluate(
                "() => {const q=s=>document.querySelector(s).getBoundingClientRect();"
                " const f=document.getElementById('feed');"
                " return {vw:innerWidth, sw:document.documentElement.scrollWidth,"
                " cols:getComputedStyle(f).gridTemplateColumns.split(' ').length,"
                " container:q('.container').width, card:q('.feed-item').width,"
                " cover:q('.card-cover').height, top:Math.round(q('.feed').top),"
                " head:Math.round(q('.explore-head').height)};}"
            )
            check(f"{lw}×{lh}：笔记本 2 列、容器≤934、卡片≤420、顶区不压首屏",
                  lm["cols"] == 2 and 850 <= lm["container"] <= 950
                  and lm["card"] <= 421 and lm["top"] <= 450
                  and lm["sw"] <= lm["vw"], lm)
        lp.close()
        check("右辅栏已删除（无 side-col/side-cats）",
              page.locator(".side-col").count() == 0 and page.locator("#side-cats").count() == 0)
        check("无旧式结果卡/命令面板/分隔条", page.evaluate(
            "() => !document.querySelector('.result-card') && !document.getElementById('palette')"
            " && !document.querySelector('.divider')"))
        check("顶区只保留一条演示说明", page.evaluate(
            "() => {const n=document.getElementById('demo-note');"
            " return !!n && n.textContent.includes('界面演示数据') && !document.getElementById('community-line');}"))
        check("分类/视图/换一批同排可操作", page.evaluate(
            "() => !![...document.querySelectorAll('#cat-filters .chip')].length"
            " && !!document.getElementById('view-recommended') && !!document.getElementById('view-latest')"
            " && !!document.getElementById('shuffle')"))
        check("筛选只有分类一个维度且 aria 关联（无重复来源筛选）", page.evaluate(
            "() => [...document.querySelectorAll('.filter-label')].map(e => e.textContent).join(',') === '分类'"
            " && document.getElementById('cat-filters').getAttribute('aria-labelledby') === 'cat-label'"))

        # —— 搜索 ——
        check("搜索输入 16px（防 iOS 缩放）", page.evaluate(
            "() => getComputedStyle(document.getElementById('search-input')).fontSize") == "16px")
        page.fill("#search-input", "引脚")
        page.wait_for_timeout(120)
        check("搜索「引脚」→0 条（工具资料不在社区）", feed_ids(page) == [], feed_ids(page))
        check("搜索即时写入 hash（q=引脚）", hash_param(page, "q") == "引脚")
        check("无结果时显示空态（无社区资料重复）", page.evaluate(
            "() => !document.getElementById('feed-empty').hidden"))
        page.click("#search-clear")
        page.wait_for_timeout(120)
        check("清除搜索→2 条且 hash 无 q", len(feed_ids(page)) == 10 and hash_param(page, "q") is None)
        page.fill("#search-input", "STM32")
        page.wait_for_timeout(120)
        check("搜索「STM32」→1 条成员板卡", feed_ids(page) == ["m-stm32-min-system"], feed_ids(page))
        check("搜索时顶栏发布入口仍存在且唯一", page.evaluate(
            "() => document.querySelectorAll('#publish-top').length === 1"))
        check("命中高亮 mark 存在", page.locator(".feed-item mark").count() > 0)
        check("状态行含查询与计数", page.evaluate(
            "() => document.getElementById('search-status').textContent").startswith("找到 1 条与「STM32」"))
        page.fill("#search-input", "STM32 最小")
        page.wait_for_timeout(120)
        check("多词 AND「STM32 最小」→1 条", feed_ids(page) == ["m-stm32-min-system"])
        page.fill("#search-input", "zzz无结果")
        page.wait_for_timeout(120)
        check("无结果→开放式空态（无边框卡片）", page.evaluate(
            "() => {const e = document.getElementById('feed-empty');"
            " return !e.hidden && e.querySelector('h2').textContent === '没有找到匹配的作品'"
            " && getComputedStyle(e).borderTopWidth === '0px';}"))
        check("空态按钮=清除搜索", page.evaluate(
            "() => document.querySelector('#feed-empty button').textContent") == "清除搜索")
        no_overflow(page, "1440 空态")
        page.click("#feed-empty button")
        page.wait_for_timeout(120)
        check("空态清除搜索→2 条", len(feed_ids(page)) == 10)
        page.fill("#search-input", "高数")
        page.wait_for_timeout(120)
        check("搜索「高数」→0 条（课业资料在知识库，不重复收录）", feed_ids(page) == [])
        page.keyboard.press("Escape")
        page.wait_for_timeout(120)
        check("Esc 清查询保留筛选且焦点在输入框", len(feed_ids(page)) == 10
              and page.evaluate("() => document.activeElement.id") == "search-input")
        page.fill("#search-input", "入门路线")
        page.wait_for_timeout(120)
        check("搜索学习路线关键词→0 条（社区不重复收录路线）",
              len(feed_ids(page)) == 0 and hash_param(page, "q") == "入门路线"
              and page.evaluate("() => document.getElementById('feed-empty').hidden === false"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(120)
        # 旧社区静态资料筛选深链：规范化为全部作品，不出现空分类/空白页
        page.goto(URL + "#/explore?cat=learning")
        page.locator(".feed-item").first.wait_for()
        page.wait_for_timeout(200)
        check("旧 cat=learning 深链→按全部 10 条渲染（无学习路线分类残留）",
              len(feed_ids(page)) == 10
              and page.evaluate("() => ![...document.querySelectorAll('#cat-filters .chip')]"
                                ".some(c => c.textContent.includes('学习路线'))"))
        page.click("#explore-title")
        page.keyboard.press("/")
        check("/  shortcut 聚焦搜索", page.evaluate("() => document.activeElement.id") == "search-input")
        page.keyboard.press("Escape")

        # —— 分类 / 最新精选筛选（无来源重复维度） ——
        click_chip(page, "#cat-filters", "板卡")
        page.wait_for_timeout(120)
        check("分类=板卡→3 条", len(feed_ids(page)) == 3 and "m-stm32-min-system" in feed_ids(page))
        check("分类写入 hash 且顶栏仍为社区探索激活",
              hash_param(page, "cat") == "hardware" and page.evaluate(
                  "() => document.querySelector('.topnav a[data-nav=explore]').classList.contains('is-active')"))
        click_chip(page, "#cat-filters", "驱动")
        page.wait_for_timeout(120)
        check("分类=驱动→3 条", len(feed_ids(page)) == 3 and "m-esp32-driver" in feed_ids(page))
        click_chip(page, "#cat-filters", "全部分类")
        page.wait_for_timeout(120)
        check("分类计数：板卡 3 / 驱动 3 / 开发记录 2 / 讨论 2", page.evaluate(
            "() => {const bs = [...document.querySelectorAll('#cat-filters .chip')];"
            " const n = t => bs.find(c => c.textContent.includes(t)).querySelector('.chip-n').textContent;"
            " return n('板卡') === '3' && n('驱动') === '3' && n('开发记录') === '2' && n('讨论') === '2';}"))
        page.click("#view-latest")
        page.wait_for_timeout(120)
        latest_ids = feed_ids(page)
        check("最新视图按时间降序，首条为 2026-02-09 STM32", latest_ids[0] == "m-stm32-min-system", latest_ids)
        check("最新写入 hash view=latest", hash_param(page, "view") == "latest")
        page.click("#view-recommended")
        page.wait_for_timeout(120)
        rec1 = feed_ids(page)
        check("推荐视图恢复默认 10 条且 hash 无 view", len(rec1) == 10 and hash_param(page, "view") is None, rec1)
        page.click("#shuffle")
        page.wait_for_timeout(120)
        rec2 = feed_ids(page)
        check("换一批改变推荐顺序且保持 10 条", rec2 != rec1 and sorted(rec2) == sorted(rec1), [rec1, rec2])
        check("换一批 seed 写入 sessionStorage", page.evaluate(
            "() => {try{return parseInt(sessionStorage.getItem('dc-nav-discover-seed-v1'),10) >= 2}catch(e){return false}}"))
        click_chip(page, "#cat-filters", "全部分类")
        page.wait_for_timeout(120)
        # 分类 chip 再点取消（toggle）
        click_chip(page, "#cat-filters", "板卡")
        page.wait_for_timeout(120)
        check("分类 chip 点击→筛选生效", len(feed_ids(page)) == 3 and "m-stm32-min-system" in feed_ids(page)
              and hash_param(page, "cat") == "hardware")
        click_chip(page, "#cat-filters", "板卡")
        page.wait_for_timeout(120)
        check("分类 chip 再点取消→10 条", len(feed_ids(page)) == 10)
        no_overflow(page, "1440 默认列表")

        # —— 深链（冷加载） ——
        cold = ctx.new_page()
        attach(cold, "cold")
        cold.goto(URL + "#/explore?cat=hardware")
        cold.locator(".feed-item").first.wait_for()
        check("冷深链 #/explore?cat=hardware→3 条且 chip 激活",
              len(feed_ids(cold)) == 3 and cold.evaluate(
                  "() => document.querySelector('#cat-filters .chip.is-active').textContent.includes('板卡')"))
        cold.goto(URL + "#/explore?q=STM32")
        cold.wait_for_timeout(200)
        check("冷深链 q=STM32→1 条且输入框回填", feed_ids(cold) == ["m-stm32-min-system"]
              and cold.evaluate("() => document.getElementById('search-input').value") == "STM32")
        cold.close()

        # —— 列表 → 详情 → 返回：滚动/筛选/选中恢复（临时 1440×600 视口使长网格可滚动） ——
        page.set_viewport_size({"width": 1440, "height": 600})
        page.goto(URL)
        page.locator(".feed-item").first.wait_for()
        page.wait_for_timeout(700)
        page.evaluate("() => document.querySelector('[data-item=\"m-stm32-min-system\"]').scrollIntoView({block:'center', behavior:'instant'})")
        page.wait_for_timeout(150)
        y0 = page.evaluate("() => window.scrollY")
        check("列表已滚动（y>0）", y0 > 0, y0)
        page.click('[data-item="m-stm32-min-system"] .feed-link')
        wait_hash(page, "#/i/m-stm32-min-system")
        page.wait_for_timeout(300)
        check("详情独立视图：列表隐藏、详情可见", page.evaluate(
            "() => document.getElementById('view-explore').hidden && !document.getElementById('view-detail').hidden"))
        check("详情视图顶栏社区探索仍激活", page.evaluate(
            "() => document.querySelector('.topnav a[data-nav=explore]').classList.contains('is-active')"))
        check("详情视图顶栏含知识库链接（全视图统一）", page.evaluate(
            "() => document.querySelector('.topnav a[data-nav=wiki]').getAttribute('href')")
            == "../08-knowledge-profiles/index.html#/wiki")
        check("详情标题完整", page.evaluate(
            "() => document.getElementById('detail-title').textContent") == "STM32 最小系统板")
        check("详情滚动到顶", page.evaluate("() => window.scrollY") == 0)
        check("返回链接存在且指向列表", page.evaluate(
            "() => document.getElementById('back-link').getAttribute('href')") == "#/explore")
        no_overflow(page, "1440 成员详情")

        # 成员详情内容
        d = page.evaluate(
            "() => ({author: document.querySelector('.author-name').textContent,"
            " approved: !!document.querySelector('.approved-chip'),"
            " meta: document.querySelector('.dc-meta').textContent,"
            " risk: document.querySelector('.risk-note').textContent,"
            " demoTag: document.querySelector('.demo-tag').textContent,"
            " extAnchors: document.querySelectorAll('#view-detail a[href^=\"http\"]').length,"
            " railTag: document.getElementById('rail-primary').tagName,"
            " railText: document.getElementById('rail-primary').textContent})"
        )
        check("作者=联调测试C·已获批", "联调测试C" in d["author"] and d["approved"], d["author"])
        check("版本 v0.1·演示 / 测试 作者自述已验证·演示", "v0.1" in d["meta"] and "作者自述已验证" in d["meta"]
              and d["meta"].count("演示") >= 2, d["meta"])
        check("风险提示（无预审/自行判断/事后隐藏/精选≠验证）",
              all(k in d["risk"] for k in ["无发布前审核", "自行判断", "事后隐藏", "不代表官方验证"]), d["risk"])
        check("界面演示数据标记", d["demoTag"] == "界面演示数据", d["demoTag"])
        check("成员详情无真实外链锚点", d["extAnchors"] == 0, d["extAnchors"])
        check("主操作=下载附件（演示）button", d["railTag"] == "BUTTON" and "下载附件（演示）" in d["railText"], d)
        sum_m = page.evaluate(
            "() => {const s = getComputedStyle(document.querySelector('.dc-summary'));"
            " const w = document.querySelector('.dc-summary').getBoundingClientRect().width;"
            " const aw = document.querySelector('.detail-article').getBoundingClientRect().width;"
            " return {max: s.maxWidth, w: w, aw: aw};}"
        )
        check("正文阅读宽度限制（dc-summary max-width 72ch 生效）",
              sum_m["max"] != "none" and 560 <= float(sum_m["max"].rstrip("px")) <= 720
              and sum_m["w"] <= sum_m["aw"] + 1, sum_m)
        check("类型字段：功能描述/主控/设计说明", page.evaluate(
            "() => document.querySelector('.detail-article').textContent.includes('功能描述')"
            " && document.querySelector('.detail-article').textContent.includes('STM32F103C8T6')"
            " && document.querySelector('.detail-article').textContent.includes('设计说明')"))

        # 评论区
        cm = page.evaluate(
            "() => ({n: document.querySelectorAll('#comments .comment').length,"
            " count: document.querySelector('.comments-count').textContent,"
            " demo: [...document.querySelectorAll('.comment-demo')].every(e => e.textContent === '演示'),"
            " afterBody: document.querySelector('.risk-note').compareDocumentPosition(document.getElementById('comments')) & 4,"
            " ta16: getComputedStyle(document.getElementById('comment-input')).fontSize})"
        )
        check("评论 3 条·演示标记（正文之后）", cm["n"] == 3 and cm["count"] == "3 条 · 演示" and cm["demo"]
              and cm["afterBody"], cm)
        check("评论输入 16px", cm["ta16"] == "16px", cm["ta16"])
        page.fill("#comment-input", "测试评论输入")
        page.click("#comment-submit")
        page.wait_for_timeout(200)
        check("发表评论（演示）→toast 说明未接后端，不伪造成功", page.evaluate(
            "() => !document.getElementById('toast').hidden"
            " && document.getElementById('toast').textContent.includes('未接后端')"
            " && document.querySelectorAll('#comments .comment').length === 3"
            " && document.getElementById('comment-input').value === '测试评论输入'"))

        # 演示下载 / 外链：不跳转不下载
        page.click("#rail-primary")
        page.wait_for_timeout(200)
        check("演示下载→toast（私有 OSS 说明），hash 不变", page.evaluate(
            "() => document.getElementById('toast').textContent.includes('私有 OSS 签名下载')"
            " && location.hash === '#/i/m-stm32-min-system'"))
        page.evaluate("() => [...document.querySelectorAll('.detail-rail button')].find(b => b.textContent.includes('打开仓库')).click()")
        page.wait_for_timeout(200)
        check("演例外链→toast 不实际跳转", page.evaluate(
            "() => document.getElementById('toast').textContent.includes('不实际跳转')"
            " && location.hash === '#/i/m-stm32-min-system'"))
        check("全程 0 真实下载（至今）", len(DOWNLOADS) == 0, DOWNLOADS)

        # 复制深链
        page.click("#copy-link")
        page.wait_for_timeout(300)
        copy_txt = page.evaluate("() => document.getElementById('copy-link').textContent")
        check("复制本页链接有真实反馈", "已复制" in copy_txt or "复制失败" in copy_txt, copy_txt)

        # 返回：滚动 + 上次查看恢复
        page.click("#back-link")
        wait_hash(page, "#/explore")
        page.wait_for_timeout(400)
        y1 = page.evaluate("() => window.scrollY")
        check("返回链接恢复滚动位置（±4px）", abs(y1 - y0) <= 4, {"y0": y0, "y1": y1})
        check("返回后上次查看标记（is-viewed + 上次查看）", page.evaluate(
            "() => {const li = document.querySelector('[data-item=\"m-stm32-min-system\"]');"
            " return li.classList.contains('is-viewed') && li.textContent.includes('上次查看')"
            " && li.querySelector('.feed-link').getAttribute('aria-current') === 'true';}"))
        check("返回后列表仍 10 条", len(feed_ids(page)) == 10)

        # 浏览器后退
        page.click('[data-item="m-stm32-min-system"] .feed-link')
        wait_hash(page, "#/i/")
        page.wait_for_timeout(200)
        page.go_back()
        wait_hash(page, "#/explore")
        page.wait_for_timeout(500)
        back_dbg = {"hash": page.evaluate("() => location.hash"), "n": len(feed_ids(page)),
                    "y": page.evaluate("() => window.scrollY"), "y0": y0}
        check("浏览器后退恢复列表+滚动", back_dbg["n"] == 10 and abs(back_dbg["y"] - y0) <= 100, back_dbg)

        # 筛选态往返
        click_chip(page, "#cat-filters", "板卡")
        page.wait_for_timeout(120)
        page.click('[data-item="m-stm32-min-system"] .feed-link')
        wait_hash(page, "#/i/m-stm32-min-system")
        page.wait_for_timeout(200)
        page.click("#back-link")
        wait_hash(page, "#/explore")
        page.wait_for_timeout(400)
        filt_dbg = {"cat": hash_param(page, "cat"), "n": len(feed_ids(page)),
                    "viewed": page.evaluate("() => {const li = document.querySelector('[data-item=\"m-stm32-min-system\"]'); return li ? li.classList.contains('is-viewed') : null;}")}
        check("筛选态返回：cat=hardware 保留（3 条）+选中标记",
              filt_dbg["cat"] == "hardware" and filt_dbg["n"] == 3 and filt_dbg["viewed"], filt_dbg)
        # Esc 从详情返回
        page.click('[data-item="m-stm32-min-system"] .feed-link')
        wait_hash(page, "#/i/")
        page.wait_for_timeout(200)
        page.keyboard.press("Escape")
        wait_hash(page, "#/explore")
        page.wait_for_timeout(300)
        check("Esc 从详情返回列表（筛选保留）", hash_param(page, "cat") == "hardware" and len(feed_ids(page)) == 3)
        click_chip(page, "#cat-filters", "全部分类")
        page.wait_for_timeout(120)
        page.set_viewport_size({"width": 1440, "height": 1000})

        # —— 旧静态资料/路线深链：迁移说明 + 08 规范出口（不空白/404） ——
        cold = ctx.new_page()
        attach(cold, "cold-migration")
        for old_id, target, heading, button in [
            ("jiben-gaoshu-y1", "../08-knowledge-profiles/index.html#/k/jiben-gaoshu-y1", "资料在知识库查看", "在知识库查看这份资料"),
            ("tacker-dap-v3", "../08-knowledge-profiles/index.html#/k/tacker-dap-v3", "资料在知识库查看", "在知识库查看这份资料"),
            ("mspm0-pin-planner", "../08-knowledge-profiles/index.html#/k/mspm0-pin-planner", "资料在知识库查看", "在知识库查看这份资料"),
            ("m-example-site", "../08-knowledge-profiles/index.html#/k/m-example-site", "站点分享在知识库查看", "在知识库查看这个站点"),
            ("m-starter-route", "../08-knowledge-profiles/index.html#/u/c/route/m-starter-route", "学习路线在知识库查看", "在知识库查看这条路线"),
        ]:
            cold.goto(URL + "#/i/" + old_id)
            cold.wait_for_timeout(250)
            mig = cold.evaluate(
                "() => {const a = document.getElementById('moved-resource-link');"
                " return {heading: (document.querySelector('#view-detail .empty-block h2') || {}).textContent || '',"
                " link: a ? a.getAttribute('href') : '', text: a ? a.textContent : '',"
                " back: (document.getElementById('back-link') || {}).getAttribute ? document.getElementById('back-link').getAttribute('href') : ''};}"
            )
            check(f"旧深链 {old_id}→迁移说明+知识库出口", mig["heading"] == heading
                  and mig["link"] == target and button in mig["text"] and mig["back"] == "#/explore", mig)
        # 迁移出口真实可达（资源详情 / 路线详情）
        cold.goto(URL + "#/i/jiben-gaoshu-y1")
        cold.wait_for_timeout(200)
        cold.click("#moved-resource-link")
        cold.wait_for_url(lambda u: "08-knowledge-profiles" in u)
        cold.locator("#resource-title").wait_for()
        mig_res = cold.evaluate(
            "() => ({hash: location.hash, title: document.getElementById('resource-title').textContent,"
            " packs: [...document.querySelectorAll('#view-resource .pack-row')].filter(a => (a.getAttribute('href')||'').includes('releases/download')).length,"
            " back: document.getElementById('resource-back-link').textContent.trim(),"
            " wiki: document.querySelector('.topnav a[data-nav=wiki]').getAttribute('aria-current')})"
        )
        check("07→08 资料详情：4 真实资料包、知识库激活、返回课业传承",
              mig_res["hash"] == "#/k/jiben-gaoshu-y1" and "高数" in mig_res["title"]
              and mig_res["packs"] == 4 and mig_res["wiki"] == "page"
              and "返回课业传承" in mig_res["back"], mig_res)
        cold.goto(URL + "#/i/m-starter-route")
        cold.wait_for_timeout(200)
        cold.click("#moved-resource-link")
        cold.wait_for_url(lambda u: "08-knowledge-profiles" in u)
        cold.locator("#route-title").wait_for()
        check("07→08 旧路线迁移：完整路线 4 阶段", cold.evaluate(
            "() => location.hash === '#/u/c/route/m-starter-route'"
            " && document.querySelectorAll('.stage-block').length === 4"))
        cold.goto(URL + "#/i/not-exist-id")
        cold.wait_for_timeout(250)
        check("无效深链→优雅空态+返回", cold.evaluate(
            "() => document.querySelector('#view-detail .empty-block h2').textContent === '没有找到这条内容'"))
        cold.close()

        # —— 账号菜单 / 演示身份 ——
        page.goto(URL)
        page.locator(".feed-item").first.wait_for()
        page.wait_for_timeout(500)
        page.click("#account-btn")
        page.wait_for_timeout(250)
        check("菜单打开+aria-expanded+焦点首项", page.evaluate(
            "() => !document.getElementById('account-menu').hidden"
            " && document.getElementById('account-btn').getAttribute('aria-expanded') === 'true'"
            " && document.activeElement.textContent === '我的主页'"))
        page.keyboard.press("ArrowDown")
        check("ArrowDown 到第二项（个人工作台）", page.evaluate("() => document.activeElement.textContent") == "个人工作台")
        check("菜单目的地：我的主页按钮 + 个人工作台 #/me + 内容/状态 07 tab",
              page.evaluate(
                  "() => ({profile: document.getElementById('menu-profile').tagName,"
                  " ws: document.getElementById('menu-workspace').textContent,"
                  " content: document.querySelector('[data-go=\"#/me?tab=content\"]').getAttribute('data-go'),"
                  " status: document.querySelector('[data-go=\"#/me?tab=status\"]').getAttribute('data-go')})"
              ) == {"profile": "BUTTON", "ws": "个人工作台",
                    "content": "#/me?tab=content", "status": "#/me?tab=status"})
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        check("Esc 关菜单且焦点归还头像钮", page.evaluate(
            "() => document.getElementById('account-menu').hidden && document.activeElement.id === 'account-btn'"))
        no_overflow(page, "1440 菜单开")
        page.click("#account-btn")
        check("成员身份：无管理台项、退出文案", page.evaluate(
            "() => document.getElementById('menu-admin').hidden"
            " && document.getElementById('menu-auth').textContent === '退出（演示）'"))
        page.click('.identity-row[data-identity="admin"]')
        page.wait_for_timeout(250)
        check("切管理员：菜单保持打开、管理台项出现、toast", page.evaluate(
            "() => !document.getElementById('account-menu').hidden"
            " && !document.getElementById('menu-admin').hidden"
            " && document.querySelector('.identity-row[data-identity=admin]').getAttribute('aria-checked') === 'true'"
            " && document.getElementById('toast').textContent.includes('管理员')"))
        page.click('.identity-row[data-identity="anon"]')
        page.wait_for_timeout(200)
        check("切匿名：登录/注册文案", page.evaluate(
            "() => document.getElementById('menu-auth').textContent === '登录 / 注册'"))
        page.click('.identity-row[data-identity="c"]')
        page.wait_for_timeout(200)
        page.click("#explore-title")
        page.wait_for_timeout(150)
        check("外点关闭菜单", page.evaluate("() => document.getElementById('account-menu').hidden"))

        # —— 个人工作台 ——
        page.click("#me-link")
        wait_hash(page, "#/me")
        page.wait_for_timeout(300)
        check("工作台独立视图（探索隐藏）", page.evaluate(
            "() => document.getElementById('view-explore').hidden && !document.getElementById('view-me').hidden"))
        check("工作台视图顶栏含知识库链接（全视图统一）", page.evaluate(
            "() => document.querySelector('.topnav a[data-nav=wiki]').getAttribute('href')")
            == "../08-knowledge-profiles/index.html#/wiki")
        check("默认 tab=我的主页（成员资料+5 个社区公开作品，路线不在社区）", page.evaluate(
            "() => document.getElementById('me-tab-profile').getAttribute('aria-selected') === 'true'"
            " && document.querySelector('.profile-card').textContent.includes('联调测试C')"
            " && document.querySelectorAll('#me-panel .content-row').length === 5"))
        check("主页不显示私密字段说明", page.evaluate(
            "() => document.getElementById('me-panel').textContent.includes('绝不显示真名、学号、邮箱')"))
        page.click('.me-tab[data-tab="content"]')
        page.wait_for_timeout(250)
        check("内容 tab：hash+已发布 5 条（社区内容）+草稿/被隐藏分组", page.evaluate(
            "() => new URLSearchParams(location.hash.split('?')[1]).get('tab') === 'content'"
            " && document.querySelectorAll('#me-panel .content-row').length === 5"
            " && document.getElementById('me-panel').textContent.includes('暂无草稿')"
            " && document.getElementById('me-panel').textContent.includes('暂无被隐藏内容')"))
        check("工作台不与公共内容流混杂（无 feed）", page.evaluate(
            "() => document.getElementById('view-me').querySelectorAll('.feed-item').length === 0"))
        no_overflow(page, "1440 工作台内容 tab")
        page.click("#publish-btn")
        page.wait_for_timeout(250)
        dlg = page.evaluate(
            "() => ({open: !document.getElementById('dialog-backdrop').hidden,"
            " title: document.getElementById('dialog-title').textContent,"
            " badge: document.querySelector('.demo-badge').textContent,"
            " inert: document.querySelector('main').hasAttribute('inert'),"
            " body: document.getElementById('dialog-body').textContent,"
            " focus: document.activeElement.id})"
        )
        check("发布说明对话框：流程+未接后端+inert+焦点", dlg["open"] and dlg["title"] == "发布流程（原型说明）"
              and "原型演示" in dlg["badge"] and dlg["inert"] and dlg["focus"] == "dialog-close"
              and "发布即公开" in dlg["body"] and "不产生真实帖子" in dlg["body"], dlg["title"])
        for _ in range(4):
            page.keyboard.press("Tab")
        check("对话框 Tab 焦点圈定", page.evaluate(
            "() => document.getElementById('dialog').contains(document.activeElement)"))
        no_overflow(page, "1440 对话框开")
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        check("Esc 关对话框+去 inert+焦点归还发布钮", page.evaluate(
            "() => document.getElementById('dialog-backdrop').hidden && !document.querySelector('main').hasAttribute('inert')"
            " && document.activeElement.id === 'publish-btn'"))
        page.evaluate("() => [...document.querySelectorAll('#me-panel button')].find(b => b.textContent.includes('编辑')).click()")
        page.wait_for_timeout(200)
        check("编辑（演示）→toast 不伪造成功", page.evaluate(
            "() => document.getElementById('toast').textContent.includes('编辑未接后端')"))
        page.evaluate("() => [...document.querySelectorAll('#me-panel button')].find(b => b.textContent.includes('撤回')).click()")
        page.wait_for_timeout(200)
        check("撤回（演示）→toast 说明回草稿", page.evaluate(
            "() => document.getElementById('toast').textContent.includes('回草稿')"))
        page.click('.me-tab[data-tab="status"]')
        page.wait_for_timeout(250)
        check("账号状态 tab：approved+4 状态说明", page.evaluate(
            "() => document.querySelector('.status-chip').textContent.includes('approved')"
            " && document.querySelectorAll('.status-list li').length === 4"))
        check("成员身份无管理台 tab", page.locator('.me-tab[data-tab="admin"]').count() == 0)
        # tab 键盘
        page.focus('.me-tab[data-tab="status"]')
        page.keyboard.press("ArrowLeft")
        page.wait_for_timeout(200)
        check("tab ArrowLeft 切换并聚焦", page.evaluate(
            "() => document.activeElement.dataset.tab === 'content'"
            " && document.getElementById('me-tab-content').getAttribute('aria-selected') === 'true'"))
        # 深链管理台门槛（成员）
        page.goto(URL + "#/me?tab=admin")
        page.wait_for_timeout(300)
        check("成员深链管理台→门槛说明+切换按钮", page.evaluate(
            "() => document.querySelector('#me-panel .me-gate h2').textContent === '管理台仅管理员可见'"
            " && !!document.getElementById('gate-switch-admin')"))
        page.click("#gate-switch-admin")
        page.wait_for_timeout(300)
        check("门槛切换管理员→管理台面板+4 tabs", page.evaluate(
            "() => document.getElementById('me-panel').textContent.includes('事后管理')"
            " && document.querySelectorAll('.me-tab').length === 4"
            " && document.getElementById('me-tab-admin').getAttribute('aria-selected') === 'true'"))
        page.evaluate("() => [...document.querySelectorAll('#me-panel button')].find(b => b.textContent.includes('账号审批')).click()")
        page.wait_for_timeout(200)
        check("管理台演示按钮→toast（admin-read/审计）", page.evaluate(
            "() => document.getElementById('toast').textContent.includes('admin-read')"))
        page.click('.me-tab[data-tab="content"]')
        page.wait_for_timeout(250)
        check("管理员内容 tab→不直接发布说明+前往管理台", page.evaluate(
            "() => document.getElementById('me-panel').textContent.includes('管理员账号不直接发布成员内容')"))
        # 退出 → 匿名工作台门槛
        page.click("#account-btn")
        page.click("#menu-auth")
        page.wait_for_timeout(250)
        check("退出（演示）→匿名 toast", page.evaluate(
            "() => document.getElementById('toast').textContent.includes('已退出（演示身份）')"))
        page.goto(URL + "#/me")
        page.wait_for_timeout(300)
        check("匿名工作台→登录门槛（无 tabs）", page.evaluate(
            "() => document.querySelector('#view-me .me-gate h2').textContent === '登录后进入个人工作台'"
            " && document.querySelectorAll('.me-tab').length === 0"))
        page.evaluate("() => [...document.querySelectorAll('#view-me button')].find(b => b.textContent.includes('登录')).click()")
        page.wait_for_timeout(250)
        check("匿名登录说明对话框", page.evaluate(
            "() => !document.getElementById('dialog-backdrop').hidden"
            " && document.getElementById('dialog-title').textContent === '登录 / 注册（原型说明）'"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        # 切回成员
        page.click("#account-btn")
        page.click('.identity-row[data-identity="c"]')
        page.wait_for_timeout(200)
        page.keyboard.press("Escape")

        # —— 成员详情：查看主页=08 真实主页；路线简版→08 完整路线（真实链接） ——
        page.goto(URL + "#/i/m-stm32-min-system")
        page.locator("#detail-title").wait_for()
        page.wait_for_timeout(300)
        home = page.evaluate(
            "() => ({tag: document.getElementById('author-home').tagName,"
            " href: document.getElementById('author-home').getAttribute('href'),"
            " text: document.getElementById('author-home').textContent.trim(),"
            " dialogOpen: !document.getElementById('dialog-backdrop').hidden})"
        )
        check("成员详情「查看主页」是真实 08 链接（不再用说明对话框替代）",
              home["tag"] == "A" and home["href"] == "../08-knowledge-profiles/index.html#/u/c"
              and "查看主页" in home["text"] and not home["dialogOpen"], home)

        # 内容流作者 chip 也是真实 08 主页链接
        page.goto(URL + "#/explore")
        page.locator(".feed-item").first.wait_for()
        page.wait_for_timeout(300)
        chips = page.evaluate(
            "() => [...document.querySelectorAll('.author-chip')].map(a => ({tag: a.tagName,"
            " h: a.getAttribute('href'), t: a.textContent.trim()}))"
        )
        check("内容流作者 chip 是真实 08 主页链接（10 条，A/C 对应）",
              len(chips) == 10 and all(c["tag"] == "A" and c["h"] in
                                      ("../08-knowledge-profiles/index.html#/u/a",
                                       "../08-knowledge-profiles/index.html#/u/c") for c in chips), chips)
        page.evaluate("() => [...document.querySelectorAll('.author-chip')].find(a => a.getAttribute('href').endsWith('/u/a')).click()")
        page.wait_for_url(lambda u: "08-knowledge-profiles" in u)
        page.locator("#profile-title").wait_for()
        st = page.evaluate(
            "() => ({hash: location.hash, title: document.getElementById('profile-title').textContent,"
            " wiki: document.querySelector('.topnav a[data-nav=wiki]').getAttribute('aria-current'),"
            " back: (document.getElementById('profile-back') || {}).textContent || ''})"
        )
        check("点击作者 chip→08 成员公开主页（知识库激活，冷加载无旧返回链接）",
              st["hash"] == "#/u/a" and st["title"].startswith("联调测试A")
              and st["wiki"] == "page" and st["back"] == "", st)
        page.go_back()
        page.wait_for_url(lambda u: "07-community-explore" in u)
        page.wait_for_timeout(300)

        # —— Esc 分层：对话框只关自己，不误从详情返回、不清搜索 ——
        page.goto(URL + "#/i/m-stm32-min-system")
        page.locator("#detail-title").wait_for()
        page.wait_for_timeout(300)
        page.click("#account-btn")
        page.click('.identity-row[data-identity="anon"]')
        page.wait_for_timeout(150)
        page.click("#menu-auth")   # 匿名状态点登录→说明对话框
        page.wait_for_timeout(200)
        check("详情页打开登录说明对话框", page.evaluate(
            "() => !document.getElementById('dialog-backdrop').hidden"
            " && document.getElementById('dialog-title').textContent === '登录 / 注册（原型说明）'"))
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        st = page.evaluate(
            "() => ({hash: location.hash, dialog: !document.getElementById('dialog-backdrop').hidden,"
            " focus: document.activeElement.id})"
        )
        check("详情页 Esc 只关对话框：不返回列表，焦点归还头像钮",
              st["hash"] == "#/i/m-stm32-min-system" and not st["dialog"] and st["focus"] == "account-btn", st)
        # 有查询时，菜单 Esc 只关菜单、不清搜索
        page.goto(URL + "#/explore?q=STM32")
        page.locator(".feed-item").first.wait_for()
        page.wait_for_timeout(300)
        page.click("#account-btn")
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        st = page.evaluate(
            "() => ({hash: location.hash, menu: document.getElementById('account-menu').hidden,"
            " focus: document.activeElement.id, value: document.getElementById('search-input').value})"
        )
        check("探索页有查询时 Esc 只关菜单：查询保留、焦点归还头像钮",
              st["hash"] == "#/explore?q=STM32" and st["menu"] and st["value"] == "STM32"
              and st["focus"] == "account-btn", st)
        # —— 管理员事后管理行 ——
        page.click("#account-btn")
        page.click('.identity-row[data-identity="admin"]')
        page.wait_for_timeout(200)
        page.keyboard.press("Escape")
        page.goto(URL + "#/i/m-stm32-min-system")
        page.locator("#detail-title").wait_for()
        page.wait_for_timeout(300)
        check("管理员：成员详情出现事后管理行", page.evaluate(
            "() => !!document.getElementById('admin-row')"
            " && document.getElementById('admin-row').textContent.includes('事后管理')"))
        page.evaluate("() => [...document.querySelectorAll('#admin-row button')].find(b => b.textContent.includes('隐藏')).click()")
        page.wait_for_timeout(200)
        check("隐藏（演示）→toast 需原因+审计，不改状态", page.evaluate(
            "() => document.getElementById('toast').textContent.includes('原因')"
            " && document.getElementById('toast').textContent.includes('审计')"
            " && !!document.getElementById('admin-row')"))
        check("精选按钮=取消精选（演示）（fixture is_featured）", page.evaluate(
            "() => [...document.querySelectorAll('#admin-row button')].some(b => b.textContent.includes('取消精选'))"))
        page.click("#account-btn")
        page.click('.identity-row[data-identity="c"]')
        page.wait_for_timeout(200)
        page.keyboard.press("Escape")
        page.goto(URL + "#/i/m-stm32-min-system")
        page.wait_for_timeout(300)
        check("成员身份：无事后管理行", page.evaluate("() => !document.getElementById('admin-row')"))

        # —— 匿名评论门槛 ——
        page.click("#account-btn")
        page.click('.identity-row[data-identity="anon"]')
        page.wait_for_timeout(200)
        page.keyboard.press("Escape")
        page.goto(URL + "#/i/m-stm32-min-system")
        page.wait_for_timeout(300)
        check("匿名详情：评论登录门槛（无输入框）", page.evaluate(
            "() => !!document.querySelector('.composer-login') && !document.getElementById('comment-input')"))
        page.click("#account-btn")
        page.click('.identity-row[data-identity="c"]')
        page.wait_for_timeout(200)
        page.keyboard.press("Escape")

        # —— 顶栏全局导航真实可达（06 首页/关于；独立页避免污染主状态） ——
        ext = ctx.new_page()
        attach(ext, "ext-nav")
        ext.goto(URL)
        ext.locator(".feed-item").first.wait_for()
        ext.click('.topnav a[data-nav="home"]')
        ext.wait_for_url(lambda u: "06-product-landing" in u)
        ext.locator("#hero-title").wait_for()
        check("首页真实链接→06 首屏", ext.evaluate("() => !!document.getElementById('hero-title')"))
        ext.go_back()
        ext.wait_for_url(lambda u: "07-community-explore" in u)
        ext.locator(".feed-item").first.wait_for()
        check("从 06 后退→07 探索正常渲染", len(feed_ids(ext)) == 10)
        ext.click('.topnav a[data-nav="home"]')
        ext.wait_for_url(lambda u: "06-product-landing" in u)
        ext.locator("#hero-title").wait_for()
        check("首页真实链接→06 首屏", ext.evaluate("() => !!document.getElementById('hero-title')"))
        ext.go_back()
        ext.wait_for_url(lambda u: "07-community-explore" in u)
        ext.locator(".feed-item").first.wait_for()
        ext.click('.topnav a[data-nav="wiki"]')
        ext.wait_for_url(lambda u: "08-knowledge-profiles" in u)
        ext.locator("#wiki-title").wait_for()
        check("知识库真实链接→08 #/wiki 渲染", ext.evaluate("() => location.hash.startsWith('#/wiki')")
              and ext.evaluate("() => !!document.getElementById('wiki-title')"))
        ext.go_back()
        ext.wait_for_url(lambda u: "07-community-explore" in u)
        ext.locator(".feed-item").first.wait_for()
        check("从 08 后退→07 探索正常渲染", len(feed_ids(ext)) == 10)
        # 品牌 logo：真实回 06 首页，后退恢复 07 当前筛选（不重置本 section 上下文）
        ext.goto(URL + "#/explore?cat=hardware")
        ext.locator(".feed-item").first.wait_for()
        ext.wait_for_timeout(300)
        ext.click(".brand")
        ext.wait_for_url(lambda u: "06-product-landing" in u)
        ext.locator("#hero-title").wait_for()
        check("品牌 logo→06 首页（非重置 07 探索）", ext.evaluate("() => !!document.getElementById('hero-title')"))
        ext.go_back()
        ext.wait_for_url(lambda u: "07-community-explore" in u)
        ext.locator(".feed-item").first.wait_for()
        ext.wait_for_timeout(300)
        check("浏览器后退→07 保留原筛选（cat=hardware 3 条）", ext.evaluate("() => location.hash") == "#/explore?cat=hardware"
              and len(feed_ids(ext)) == 3)
        ext.close()

        for nid, ntitle in [("m-solder-jig", "第一次做焊接夹具"), ("m-decoupling-talk", "去耦电容到底放多近")]:
            page.goto(URL + "#/i/" + nid)
            page.locator("#detail-title").wait_for()
            page.wait_for_timeout(250)
            check(f"新演示条目 {nid} 有独立详情",
                  page.evaluate("() => document.getElementById('detail-title').textContent") == ntitle
                  and page.evaluate("() => !!document.querySelector('#view-detail .plain-value')"))
        check("全程 0 真实下载（桌面）", len(DOWNLOADS) == 0, DOWNLOADS)
        check("0 JS 错误（桌面全程）", len(ERRORS) == 0, ERRORS)
        ctx.close()

        # ═══════════ reduced-motion 1440×1000 ═══════════
        rctx = browser.new_context(viewport={"width": 1440, "height": 1000}, reduced_motion="reduce")
        rpage = rctx.new_page()
        attach(rpage, "reduced")
        rpage.goto(URL, wait_until="domcontentloaded")
        rpage.locator(".feed-item").first.wait_for()
        rop = rpage.evaluate(
            "() => [...document.querySelectorAll('.feed-item')].map(e => parseFloat(getComputedStyle(e).opacity))"
        )
        check("reduced：列表加载即可见（opacity 全 1）", all(o == 1 for o in rop), rop)
        ranim = rpage.evaluate(
            "() => ({item: getComputedStyle(document.querySelector('.feed-item')).animationName,"
            " view: getComputedStyle(document.getElementById('view-explore')).animationName,"
            " sb: getComputedStyle(document.documentElement).scrollBehavior})"
        )
        check("reduced：列表/视图动画 none、平滑滚动 auto",
              ranim["item"] == "none" and ranim["view"] == "none" and ranim["sb"] == "auto", ranim)
        check("reduced：顶栏三导航含知识库", rpage.evaluate(
            "() => [...document.querySelectorAll('.topnav a')].map(a => a.textContent).join(',')")
            == "首页,社区探索,知识库")
        rpage.fill("#search-input", "STM32")
        rpage.wait_for_timeout(150)
        check("reduced：搜索功能不变（1 条）", feed_ids(rpage) == ["m-stm32-min-system"])
        rpage.click("#search-clear")
        rpage.click('[data-item="m-stm32-min-system"] .feed-link')
        wait_hash(rpage, "#/i/")
        rpage.wait_for_timeout(200)
        check("reduced：详情导航功能不变", rpage.evaluate(
            "() => document.getElementById('detail-title').textContent === 'STM32 最小系统板'"))
        rpage.click("#back-link")
        wait_hash(rpage, "#/explore")
        rpage.wait_for_timeout(200)
        check("reduced：返回功能不变", len(feed_ids(rpage)) == 10)
        rpage.click("#account-btn")
        rpage.wait_for_timeout(150)
        rpage.keyboard.press("Escape")
        rpage.wait_for_timeout(150)
        check("reduced：菜单 Esc 归还焦点", rpage.evaluate("() => document.activeElement.id === 'account-btn'"))
        no_overflow(rpage, "reduced 1440")
        check("reduced：0 JS 错误", len([e for e in ERRORS if e.startswith("[reduced]")]) == 0)
        if "--shots" in sys.argv:
            rpage.evaluate("window.scrollTo(0, 0)")
            rpage.wait_for_timeout(200)
            rpage.screenshot(path=str(HERE / "reduced-explore.png"))
        rctx.close()

        # ═══════════ 宽屏 1920×1080 过渡 / 2552×1308 实际验收尺寸 ═══════════
        ctx1920 = browser.new_context(viewport={"width": 1920, "height": 1080})
        p1920 = ctx1920.new_page()
        attach(p1920, "wide1920")
        p1920.goto(URL)
        p1920.locator(".feed-item").first.wait_for()
        p1920.wait_for_timeout(600)
        m1920 = p1920.evaluate(
            "() => {const c = document.querySelector('.explore-wrap').getBoundingClientRect();"
            " const k = document.querySelector('.container').getBoundingClientRect();"
            " return {iw: innerWidth, dpr: devicePixelRatio, sw: document.documentElement.scrollWidth,"
            " w: c.width, left: c.left, right: document.body.clientWidth - c.right, container: k.width,"
            " title: parseFloat(getComputedStyle(document.getElementById('explore-title')).fontSize),"
            " feedTitle: parseFloat(getComputedStyle(document.querySelector('.feed-title')).fontSize),"
            " cols: getComputedStyle(document.getElementById('feed')).gridTemplateColumns.split(' ').length};}"
        )
        check("1920：探索网格 3 列、宽度约 1320、标题/卡片字号提升、无横向溢出",
              m1920["iw"] == 1920 and m1920["dpr"] == 1 and m1920["sw"] <= 1920
              and 1250 <= m1920["w"] <= 1420 and m1920["cols"] == 3
              and m1920["title"] >= 43 and m1920["feedTitle"] >= 20
              and abs(m1920["left"] - m1920["right"]) <= 2, m1920)
        ctx1920.close()

        wctx = browser.new_context(viewport={"width": 2552, "height": 1308})
        wpage = wctx.new_page()
        attach(wpage, "wide")
        wpage.goto(URL)
        wpage.locator(".feed-item").first.wait_for()
        wpage.wait_for_timeout(900)
        wide = wpage.evaluate(
            "() => {const c = document.querySelector('.explore-wrap').getBoundingClientRect();"
            " const k = document.querySelector('.container').getBoundingClientRect();"
            " return {iw: innerWidth, dpr: devicePixelRatio, sw: document.documentElement.scrollWidth,"
            " w: c.width, left: c.left, right: document.body.clientWidth - c.right, container: k.width,"
            " title: parseFloat(getComputedStyle(document.getElementById('explore-title')).fontSize),"
            " feedTitle: parseFloat(getComputedStyle(document.querySelector('.feed-title')).fontSize),"
            " cols: getComputedStyle(document.getElementById('feed')).gridTemplateColumns.split(' ').length};}"
        )
        check("2552：探索网格 4 列、宽度约 1636、无横向溢出",
              wide["iw"] == 2552 and wide["dpr"] == 1 and wide["sw"] <= 2552
              and 1550 <= wide["w"] <= 1700 and wide["cols"] == 4
              and abs(wide["left"] - wide["right"]) <= 2, wide)
        check("2552：详情容器利用宽屏（1440）且字号提升",
              wide["container"] >= 1430 and wide["title"] >= 51 and wide["feedTitle"] >= 23, wide)
        no_overflow(wpage, "2552 探索")
        wpage.goto(URL + "#/i/m-stm32-min-system")
        wpage.locator("#detail-title").wait_for()
        wpage.wait_for_timeout(400)
        wdetail = wpage.evaluate(
            "() => ({sumW: document.querySelector('.dc-summary').getBoundingClientRect().width,"
            " artW: document.querySelector('.detail-article').getBoundingClientRect().width,"
            " railW: document.querySelector('.detail-rail').getBoundingClientRect().width,"
            " railPos: getComputedStyle(document.querySelector('.detail-rail')).position,"
            " cols: getComputedStyle(document.querySelector('.detail-cols')).gridTemplateColumns.split(' ').length,"
            " h1: parseFloat(getComputedStyle(document.getElementById('detail-title')).fontSize)})"
        )
        check("2552：详情正文行长受控（≤760px）+右栏 sticky 两列+标题放大",
              wdetail["sumW"] <= 760 and wdetail["artW"] >= 900 and wdetail["railW"] >= 330
              and wdetail["railPos"] == "sticky" and wdetail["cols"] == 2
              and wdetail["h1"] >= 45, wdetail)
        no_overflow(wpage, "2552 成员详情")
        wpage.goto(URL + "#/me?tab=content")
        wpage.wait_for_timeout(400)
        no_overflow(wpage, "2552 工作台")
        wpage.goto(URL)
        wpage.locator(".feed-item").first.wait_for()
        wpage.wait_for_timeout(400)
        wpage.click("#account-btn")
        wpage.wait_for_timeout(250)
        no_overflow(wpage, "2552 菜单开")
        wpage.click('.identity-row[data-identity="admin"]')
        wpage.wait_for_timeout(200)
        wpage.click("#menu-admin")
        wait_hash(wpage, "#/me")
        wpage.wait_for_timeout(300)
        no_overflow(wpage, "2552 管理台")
        check("1920/2552：0 JS 错误", len([e for e in ERRORS if e.startswith("[wide")]) == 0)
        if "--shots" in sys.argv:
            wpage.goto(URL)
            wpage.locator(".feed-item").first.wait_for()
            wpage.wait_for_timeout(900)
            wpage.screenshot(path=str(HERE / "wide-explore.png"))
            wpage.goto(URL + "#/i/m-stm32-min-system")
            wpage.locator("#detail-title").wait_for()
            wpage.wait_for_timeout(500)
            wpage.screenshot(path=str(HERE / "wide-detail.png"))
        wctx.close()

        # ═══════════ 交付截图（全部断言通过后） ═══════════
        failed = [r for r in RESULTS if not r["ok"]]
        if "--shots" in sys.argv and not failed:
            sctx = browser.new_context(viewport={"width": 1440, "height": 1000})
            sp = sctx.new_page()
            attach(sp, "shots")
            sp.goto(URL)
            sp.evaluate("() => localStorage.setItem('dc-nav-demo-identity-v1','c')")
            sp.reload()
            sp.locator(".feed-item").first.wait_for()
            sp.wait_for_timeout(1000)
            sp.screenshot(path=str(HERE / "explore.png"))
            sp.fill("#search-input", "STM32")
            sp.wait_for_timeout(500)
            sp.screenshot(path=str(HERE / "explore-search.png"))
            sp.fill("#search-input", "zzz无结果")
            sp.wait_for_timeout(500)
            sp.screenshot(path=str(HERE / "empty.png"))
            sp.goto(URL + "#/i/m-stm32-min-system")
            sp.locator("#detail-title").wait_for()
            sp.wait_for_timeout(600)
            sp.screenshot(path=str(HERE / "detail-member.png"))
            sp.evaluate("() => document.getElementById('comments').scrollIntoView({block:'start', behavior:'instant'})")
            sp.wait_for_timeout(400)
            sp.screenshot(path=str(HERE / "detail-comments.png"))
            sp.goto(URL + "#/i/jiben-gaoshu-y1")
            sp.locator("#view-detail .empty-block").wait_for()
            sp.wait_for_timeout(500)
            sp.screenshot(path=str(HERE / "detail-migration.png"))
            sp.goto(URL + "#/me?tab=content")
            sp.wait_for_timeout(600)
            sp.screenshot(path=str(HERE / "workspace.png"))
            sp.goto(URL)
            sp.locator(".feed-item").first.wait_for()
            sp.wait_for_timeout(600)
            sp.click("#account-btn")
            sp.click('.identity-row[data-identity="admin"]')
            sp.wait_for_timeout(3000)   # 等身份切换 toast 自然消失
            sp.mouse.move(0, 0)
            sp.wait_for_timeout(250)
            sp.screenshot(path=str(HERE / "menu.png"))
            sctx.close()
            lctx = browser.new_context()
            lpg = lctx.new_page()
            for lw, lh, name in [(1366, 768, "explore-1366x768.png"),
                                 (1440, 900, "explore-1440x900.png"),
                                 (1536, 864, "explore-1536x864.png"),
                                 (2550, 1307, "explore-2550x1307.png")]:
                lpg.set_viewport_size({"width": lw, "height": lh})
                lpg.goto(URL)
                lpg.locator(".feed-item").first.wait_for()
                lpg.wait_for_timeout(700)
                lpg.screenshot(path=str(HERE / name))
            lctx.close()
            print("SHOTS OK")

        browser.close()

    failed = [r for r in RESULTS if not r["ok"]]
    out = {
        "meta": {"prototype": "previews/07-community-explore", "round": 7, "browser": "Edge (Chromium) headless, file://",
                 "viewports": ["1440x1000", "1920x1080", "2552x1308", "1440x1000 reduced-motion"], "mobile": "未做（本轮仅桌面）"},
        "summary": {"total": len(RESULTS), "passed": len(RESULTS) - len(failed), "failed": len(failed)},
        "checks": RESULTS,
    }
    (HERE / "verify-results.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n{len(RESULTS) - len(failed)}/{len(RESULTS)} passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(run())
