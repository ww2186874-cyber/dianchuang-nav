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
      demo_published_at: "2026-02-01",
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
      demo_published_at: "2026-02-01",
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
    }
  ]
};