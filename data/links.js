/* 电创导航 · 官方资源库条目
 * 唯一真实来源：只由官方策展维护，成员不再向资源库上传。
 * 分类 id：tools / lab / ai / hardware-components / learning-courses / software-network / collections。
 * 条目字段：id、title、url、kind（tool|tutorial|site|collection|driver）、summary（一句推荐理由）、
 *           updated（YYYY-MM-DD）、tags、source；合集/精选必须写 source；pick 每分类至多 1 条。
 * 合集只链接不镜像；新增外部条目不使用 pack。存量官方 pack 保留，只在 #/k 详情展开。
 * 新增/修改条目后必须真实页面核对并升社区 ?v。
 */
window.NAV_DATA = {
  site: {
    title: "电创导航",
    org: "大学生电子创新协会",
    subtitle: "官方策展的工具、课程与外部资源入口",
    notice: "资源库由官方策展维护；外部合集只提供入口，不镜像内容。"
  },
  categories: [
    {
      id: "tools",
      icon: "tool",
      name: "官方工具",
      description: "实验室自研、可在网页里直接打开使用的小工具。",
      empty: "整理中。",
      items: [
        {
          id: "mspm0-pin-planner",
          title: "MSPM0 引脚规划器",
          summary: "用于 MSPM0G3519、MSPM0G3507 的引脚规划，支持多种封装和天猛星 PM-64 板卡模板，可在网页里直接打开使用。",
          url: "tools/mspm0-pin-planner.html",
          kind: "tool",
          urlLabel: "打开工具",
          format: "网页版",
          source: "电子创新协会",
          tags: ["MSPM0", "引脚规划"],
          updated: "2026-11-13"
        },
        {
          id: "esp32s3-pin-planner",
          title: "ESP32-S3 引脚规划器",
          summary: "嘉立创 ESP32-S3R8N8 开发板专用，按这块板的排针、板载占用和芯片约束做引脚规划，可在网页里直接打开使用。",
          url: "tools/esp32s3-pin-planner.html",
          kind: "tool",
          urlLabel: "打开工具",
          format: "网页版",
          source: "电子创新协会",
          tags: ["ESP32-S3", "嘉立创"],
          updated: "2026-11-13"
        }
      ]
    },
    {
      id: "lab",
      icon: "lab",
      name: "设备实验室",
      description: "实验室设备、仪器与使用资料。",
      empty: "整理中。",
      items: []
    },
    {
      id: "ai",
      icon: "spark",
      name: "AI",
      description: "AI 工具、模型、课程与实践。",
      empty: "整理中。",
      items: []
    },
    {
      id: "hardware-components",
      icon: "chip",
      name: "硬件元器件",
      description: "元器件、开发板、模块与厂家资料。",
      empty: "整理中。",
      items: [
        {
          id: "tacker-dap-v3",
          title: "塔克无线DAP调试器资料 V3.0",
          summary: "厂家手册、产品宣传册，以及 Win7 串口驱动（Win8、10、11 无需安装）。",
          url: "https://github.com/ww2186874-cyber/dianchuang-nav/releases/download/tacker-dap-v3/tacker-dap-v3.0.zip",
          kind: "tutorial",
          size: "4.5 MB",
          source: "厂家资料",
          tags: ["DAP", "调试器"],
          updated: "2026-11-13",
          links: [
            {
              label: "购买链接",
              url: "https://item.taobao.com/item.htm?id=745548099223",
              note: "淘宝"
            }
          ]
        }
      ]
    },
    {
      id: "learning-courses",
      icon: "book",
      name: "学习课程",
      description: "课程、课业传承与竞赛资料。",
      empty: "整理中。",
      items: [
        {
          id: "jiben-gaoshu-y1",
          title: "技本高数 · 大一历年真题",
          summary: "学长学姐整理的大一期中、期末历年试卷，按考试阶段分成 4 个资料包。",
          kind: "collection",
          source: "学长学姐整理",
          tags: ["高数", "技本", "试卷"],
          updated: "2026-11-13",
          allUrl: "https://github.com/ww2186874-cyber/dianchuang-nav/releases/tag/jiben-gaoshu-y1",
          pack: [
            {
              id: "jiben-gaoshu-d1-shang-qizhong",
              title: "大一上期中",
              summary: "2018–2019 学年高数 B 期中试卷 1 份。",
              url: "https://github.com/ww2186874-cyber/dianchuang-nav/releases/download/jiben-gaoshu-y1/jiben-gaoshu-d1-shang-qizhong.zip",
              size: "52 KB"
            },
            {
              id: "jiben-gaoshu-d1-shang-qimo",
              title: "大一上期末",
              summary: "2014–2015 至 2025–2026 学年期末试卷 12 份（缺 2021–2022、2022–2023）。",
              url: "https://github.com/ww2186874-cyber/dianchuang-nav/releases/download/jiben-gaoshu-y1/jiben-gaoshu-d1-shang-qimo.zip",
              size: "7.8 MB"
            },
            {
              id: "jiben-gaoshu-d1-xia-qizhong",
              title: "大一下期中",
              summary: "2016–2017 至 2018–2019 三个学年的期中试卷 3 份。",
              url: "https://github.com/ww2186874-cyber/dianchuang-nav/releases/download/jiben-gaoshu-y1/jiben-gaoshu-d1-xia-qizhong.zip",
              size: "620 KB"
            },
            {
              id: "jiben-gaoshu-d1-xia-qimo",
              title: "大一下期末",
              summary: "2016–2017 至 2025–2026 学年期末、补考与考点等 14 份（含 3 张试卷照片；缺 2018–2019、2022–2023）。",
              url: "https://github.com/ww2186874-cyber/dianchuang-nav/releases/download/jiben-gaoshu-y1/jiben-gaoshu-d1-xia-qimo.zip",
              size: "8.3 MB"
            }
          ]
        }
      ]
    },
    {
      id: "software-network",
      icon: "code",
      name: "软件网络",
      description: "软件、开发工具、网络与在线服务。",
      empty: "整理中。",
      items: []
    },
    {
      id: "collections",
      icon: "stack",
      name: "合集",
      description: "外部资源库、导航与合集索引，只链接不镜像。",
      empty: "整理中。",
      items: []
    }
  ]
};