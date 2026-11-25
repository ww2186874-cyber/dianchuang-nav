/* 电创导航 · 统一工作台原型 —— 成员内容【界面演示数据】
 * ─────────────────────────────────────────────────────────────
 * 重要：本文件全部内容都是界面演示数据，不是真实成员帖子。
 * 依据与口径：
 * - 四种类型 board / driver / route / site 与 details 字段键，来自
 *   docs/contracts/member-community.md §7.7 服务端白名单，以及
 *   community/tests/browser_stub_probe.mjs 的四类型联调 fixtures
 *   （STM32 最小系统板 / ESP32 驱动 / 入门路线 / 示例好站）。
 * - 作者昵称引用真实联调报告中已批准的测试账号 A / C
 *   （community/README.md §6：A、C 已批准，profiles.status=approved）。
 *   帖子本身未真实发布（契约 E-07：未调用真实发布业务），故全部标注演示。
 * - 链接均为 stub fixtures 的占位地址（github.com/x/…、example.com），
 *   不是真实下载/仓库；界面不把它们渲染成可跳转外链。
 * - version / test_status 是原型展示字段：后端 0014 白名单当前不接受
 *   这两个键（community/README.md §5b），正式实现须先由集成 owner
 *   更新契约 + 0014 + validate.ts 并重新部署。此处仅用于验证信息架构。
 * - demo_published_at 仅沿用 stub fixture 的 2026-02-01 作演示排序键，
 *   界面显示「演示」而非真实发布日期；不编造真实大小/来源/日期。
 * 本文件只在本原型内有效，不是正式数据源，不写回 data/links.js。
 */
window.MEMBER_DEMO_DATA = {
  demo: true,
  authors: {
    a: {
      id: "demo-author-a",
      nickname: "联调测试A",
      initial: "A",
      status: "approved",
      direction: "嵌入式硬件（演示）",
      bio: "联调测试账号 A，已由管理员批准。本主页为界面演示数据。"
    },
    c: {
      id: "demo-author-c",
      nickname: "联调测试C",
      initial: "C",
      status: "approved",
      direction: "驱动与固件（演示）",
      bio: "联调测试账号 C，已由管理员批准。本主页为界面演示数据。"
    }
  },
  posts: [
    {
      id: "m-stm32-min-system",
      type: "board",
      title: "STM32 最小系统板",
      summary: "演示摘要：基于 STM32F103C8T6 的最小系统板，适合入门焊接与调试练习。",
      author: "c",
      status: "published",
      is_featured: true,
      demo_version: "v0.1",
      demo_test_status: "作者自述已验证",
      demo_published_at: "2026-02-09",
      cover: { kind: "image", src: "demo-media/pcb-stm32.svg", label: "STM32 最小系统板演示示意图" },
      details: {
        function_desc: "最小系统板：供电、复位、BOOT0 选择与 SWD 调试接口。",
        main_chip: "STM32F103C8T6",
        board_size: "50x30 mm",
        design_notes: "演示说明：双层板，USB 供电，去耦电容靠近芯片放置。",
        repo_url: "https://github.com/x/y",
        tags: ["电源", "STM32"]
      }
    },
    {
      id: "m-esp32-driver",
      type: "driver",
      title: "ESP32 驱动",
      summary: "演示摘要：ESP32-S3 外设驱动示例，本阶段以仓库链接闭环，附件后续开放。",
      author: "a",
      status: "published",
      is_featured: false,
      demo_version: "v0.2",
      demo_test_status: "未测试",
      demo_published_at: "2026-02-08",
      cover: { kind: "code", lang: "C", lines: ["static esp_err_t i2c_read(...)", "{", "  return i2c_master_cmd_begin(", "    port, cmd, timeout);", "}"] },
      details: {
        platform: "ESP32-S3",
        features: ["GPIO 与中断封装", "I2C 主机读写"],
        language: "C",
        build_note: "演示环境说明：ESP-IDF v5.x，idf.py build 构建。",
        repo_url: "https://github.com/x/d",
        tags: ["驱动"]
      }
    },
    {
      id: "m-starter-route",
      type: "route",
      title: "入门路线",
      summary: "演示摘要：从点灯到裸机外设的入门路线，共四个阶段，适合零基础成员。",
      author: "c",
      status: "published",
      is_featured: false,
      demo_version: "v1.0",
      demo_test_status: "作者自述走完",
      demo_published_at: "2026-02-01",
      details: {
        difficulty: "beginner",
        stages: ["阶段一：环境与点灯", "阶段二：GPIO 与中断", "阶段三：定时器与串口", "阶段四：综合小项目"],
        weeks: 4,
        prereq: "无（演示）",
        resource_urls: ["https://example.com/r"],
        tags: ["路线"]
      }
    },
    {
      id: "m-example-site",
      type: "site",
      title: "示例好站",
      summary: "演示摘要：成员推荐的好网站卡片，展示信息由作者填写，不抓取外链内容。",
      author: "a",
      status: "published",
      is_featured: false,
      demo_version: "",
      demo_test_status: "不适用",
      demo_published_at: "2026-02-01",
      details: {
        site_name: "示例站",
        site_url: "https://example.com",
        why: "演示推荐理由：文档清晰，适合快速查阅入门资料。",
        tags: ["工具"]
      }
    },
    {
      id: "m-rp2040-breakout",
      type: "board",
      title: "RP2040 转接板",
      summary: "演示摘要：把 RP2040 核心板引到 2.54mm 排针，方便面包板快速验证。",
      author: "a",
      status: "published",
      is_featured: true,
      demo_version: "v0.3",
      demo_test_status: "作者自述已验证",
      demo_published_at: "2026-02-07",
      cover: { kind: "image", src: "demo-media/pcb-rp2040.svg", label: "RP2040 转接板演示示意图" },
      details: {
        function_desc: "演示内容：USB-C 供电、BOOT 按键、全部 GPIO 与 SWD 引出。",
        main_chip: "RP2040",
        board_size: "62x28 mm",
        design_notes: "演示说明：四层改两层，保留地平面与丝印标注。",
        repo_url: "https://github.com/x/rp2040",
        tags: ["RP2040", "转接板"]
      }
    },
    {
      id: "m-motor-driver-board",
      type: "board",
      title: "双路电机驱动板",
      summary: "演示摘要：TB6612 双路驱动，带反接保护与编码器接口，适合小车底盘。",
      author: "c",
      status: "published",
      is_featured: false,
      demo_version: "v0.2",
      demo_test_status: "作者自述已验证",
      demo_published_at: "2026-02-06",
      cover: { kind: "image", src: "demo-media/motor-board.svg", label: "电机驱动板演示示意图" },
      details: {
        function_desc: "演示内容：双路 PWM 调速、正反转、编码器 5V 供电。",
        main_chip: "TB6612FNG",
        board_size: "45x32 mm",
        design_notes: "演示说明：电机电源与逻辑电源分区，地单点连接。",
        repo_url: "https://github.com/x/motor",
        tags: ["电机", "TB6612"]
      }
    },
    {
      id: "m-i2c-oled-driver",
      type: "driver",
      title: "I2C OLED 驱动封装",
      summary: "演示摘要：把 SSD1306 初始化、页地址和显存刷新收成一个小接口。",
      author: "c",
      status: "published",
      is_featured: true,
      demo_version: "v0.4",
      demo_test_status: "作者自述已验证",
      demo_published_at: "2026-02-05",
      cover: { kind: "code", lang: "C", lines: ["oled_init(&oled, 0x3C);", "oled_clear(&oled);", "oled_text(&oled, 0, 0,", "  \"hello, lab\");", "oled_flush(&oled);"] },
      details: {
        platform: "STM32 HAL",
        language: "C",
        features: ["页地址模式", "显存局部刷新", "错误码返回"],
        build_note: "演示环境说明：STM32CubeIDE，I2C1 400kHz。",
        repo_url: "https://github.com/x/oled",
        tags: ["I2C", "OLED"]
      }
    },
    {
      id: "m-uart-logger",
      type: "driver",
      title: "串口日志小工具",
      summary: "演示摘要：带时间戳与级别的串口日志宏，方便在中断里安全输出。",
      author: "a",
      status: "published",
      is_featured: false,
      demo_version: "v0.1",
      demo_test_status: "未测试",
      demo_published_at: "2026-02-04",
      cover: { kind: "code", lang: "C", lines: ["LOG_I(\"boot %lu\", ms);", "LOG_W(\"retry %d\", n);", "LOG_E(\"i2c timeout\");"] },
      details: {
        platform: "通用 C",
        language: "C",
        features: ["时间戳", "级别过滤", "环形缓冲"],
        build_note: "演示说明：单头文件，无动态内存。",
        repo_url: "https://github.com/x/log",
        tags: ["串口", "日志"]
      }
    },
    {
      id: "m-solder-jig",
      type: "devlog",
      title: "第一次做焊接夹具",
      summary: "演示摘要：用废板边和 3D 打印垫块固定排针，记录一次失败的定位尝试。",
      author: "c",
      status: "published",
      is_featured: false,
      demo_version: "",
      demo_test_status: "",
      demo_published_at: "2026-02-03",
      cover: { kind: "image", src: "demo-media/soldering.svg", label: "焊接练习演示示意图" },
      details: {
        body: "演示记录：第一版夹具高度差了 2mm，排针压不齐；第二版改用垫块定位，焊接时间从 8 分钟降到 3 分钟。",
        tags: ["焊接", "夹具"]
      }
    },
    {
      id: "m-logic-debug",
      type: "devlog",
      title: "一次 I2C 波形排查",
      summary: "演示摘要：逻辑分析仪抓到 SDA 被拉低，最后定位到上拉电阻阻值偏大。",
      author: "a",
      status: "published",
      is_featured: false,
      demo_version: "",
      demo_test_status: "",
      demo_published_at: "2026-02-02",
      cover: { kind: "image", src: "demo-media/debug-logic.svg", label: "I2C 调试波形演示示意图" },
      details: {
        body: "演示记录：100kHz 下上升沿明显变缓，换上 4.7k 上拉后恢复；记录一下探头接地和采样深度的坑。",
        tags: ["调试", "I2C"]
      }
    },
    {
      id: "m-decoupling-talk",
      type: "discussion",
      title: "去耦电容到底放多近",
      summary: "演示讨论：从回流路径聊到 0.1uF 与 10uF 的分工，欢迎补充实测经验。",
      author: "c",
      status: "published",
      is_featured: false,
      demo_version: "",
      demo_test_status: "",
      demo_published_at: "2026-02-01",
      cover: { kind: "text", kicker: "DISCUSSION", label: "去耦电容", note: "回流路径 / 电源完整性" },
      details: {
        body: "演示讨论：理想情况下越近越好，但焊盘、过孔和电源平面都会改变回流路径；想听听大家在 2 层板上的实际做法。",
        tags: ["电源", "讨论"]
      }
    },
    {
      id: "m-first-pcb-order",
      type: "discussion",
      title: "第一次打样前检查什么",
      summary: "演示讨论：整理了一份打样前清单，包含封装、丝印、拼板与测试点。",
      author: "a",
      status: "published",
      is_featured: false,
      demo_version: "",
      demo_test_status: "",
      demo_published_at: "2026-01-31",
      cover: { kind: "text", kicker: "DISCUSSION", label: "打样清单", note: "封装 / 丝印 / 测试点" },
      details: {
        body: "演示讨论：我会先导出一遍 BOM 和坐标，再检查所有极性器件方向；测试点尽量放在板边，方便探针。",
        tags: ["打样", "讨论"]
      }
    }
  ]
};