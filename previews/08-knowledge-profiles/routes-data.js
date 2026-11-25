/* 电创导航 · 知识库与成员主页原型 —— 学习路线扩展【界面演示数据】
 * ─────────────────────────────────────────────────────────────
 * 重要：本文件全部内容都是界面演示数据，不是真实成员发布的路线。
 * 内容模型（个人所有 · 知识库只聚合路线）：
 * - 路线归成员个人所有：基础字段（id/标题/摘要/作者/难度/周数/先修/阶段标题）
 *   仍来自 member-data.js 的联调 fixture（m-starter-route），本文件只做「扩展」，
 *   不重复录入基础字段；运行时在 knowledge.js 合并成唯一模型，
 *   成员主页与知识库两个入口渲染同一份数据。
 * - extra 是新增的界面演示路线（联调 fixture 中没有），仅在本原型内有效，
 *   不写回 member-data.js / data/links.js，也不进入 07 原型。
 * - 作者仍为已批准测试账号 A / C（community/README.md §6），无真实姓名学号。
 * - 链接口径：post 引用 → 07 详情深链；tool 引用 → 仓库根 tools/ 真实工具；
 *   demo/example.com 为 stub 占位地址，界面渲染成演示按钮，不跳转、不伪造下载。
 * - 更新时间一律显示「演示」，不编造真实日期/大小；demo_published_at 仅作排序键。
 * - 第五轮起知识库不再有网站目录：原 siteExtras 演示站点已移出本文件；
 *   成员自己的好站分享仍保留在 member-data.js 的个人主页「网站推荐」（作者档案）。
 * 本文件只在本原型内有效，不是正式数据源。
 */
window.ROUTE_DEMO_DATA = {
  demo: true,

  /* 对联调 fixture 路线 m-starter-route 的扩展（阶段标题与 fixture 保持一致） */
  extend: {
    "m-starter-route": {
      direction: "embedded",
      tags: ["STM32", "入门", "路线"],
      audience: "零基础成员：想从点灯开始，把 STM32 裸机外设系统走一遍。（演示）",
      positioning: "一条以动手为主线的入门路线：每个阶段都有能跑起来的小成果，不追求一次学完所有外设。（演示定位）",
      authorNote: "演示自述：我自己是从最小系统板开始练手的，先让板子活起来，再逐个外设啃。这份路线按我当时的学习顺序整理，仅供参考，不是官方统一课程。",
      prereq: "无硬性前置。C 语言基础可以边做边补，会看原理图更好。（演示）",
      stages: [
        {
          title: "阶段一：环境与点灯",
          goal: "装好工具链，让最小系统板上的 LED 按预期闪烁，确认供电、复位与下载链路都正常。（演示）",
          materials: [
            { type: "text", label: "STM32CubeMX 与 IDE 环境搭建：按自己使用的芯片型号查找官方资料" },
            { type: "post", ref: "m-stm32-min-system", label: "STM32 最小系统板（成员演示板卡，可在社区查看）" }
          ],
          done: "LED 能按设定频率闪烁；能说清 BOOT0 与复位电路的作用。（演示）"
        },
        {
          title: "阶段二：GPIO 与中断",
          goal: "理解 GPIO 的输入输出配置，用外部中断读取按键，替代轮询。（演示）",
          materials: [
            { type: "text", label: "芯片参考手册的 GPIO 与 EXTI 章节（演示说明）" },
            { type: "demo", url: "https://example.com/r", label: "入门参考资料（演示占位，不跳转）" }
          ],
          done: "按键中断触发 LED 状态切换，能解释中断优先级与去抖思路。（演示）"
        },
        {
          title: "阶段三：定时器与串口",
          goal: "用定时器产生精确延时与 PWM，用串口输出调试信息。（演示）",
          materials: [
            { type: "text", label: "参考手册的定时器与 USART 章节（演示说明）" }
          ],
          done: "串口能稳定打印日志，PWM 能驱动 LED 呼吸灯。（演示）"
        },
        {
          title: "阶段四：综合小项目",
          goal: "把前面用过的外设组合成一个小项目，例如按键调光的呼吸灯或串口控制台。（演示）",
          materials: [
            { type: "post", ref: "m-stm32-min-system", label: "在自己的最小系统板上实现（成员演示板卡）" }
          ],
          done: "项目能完整演示，并写一段简短的设计说明。（演示）"
        }
      ],
      related: ["m-stm32-min-system"],
      resources: [
        { label: "入门参考资料（演示占位）", url: "https://example.com/r" }
      ]
    }
  },

  /* 新增界面演示路线（联调 fixture 中没有；仅本原型有效） */
  extra: [
    {
      id: "m-esp32-s3-route",
      author: "a",
      title: "ESP32-S3 驱动入门路线",
      summary: "演示摘要：从 GPIO 封装到 I2C 读写，把 ESP32-S3 常用外设驱动走一遍，适合想写驱动的同学。",
      direction: "driver",
      tags: ["ESP32-S3", "驱动", "路线"],
      difficulty: "intermediate",
      weeks: 3,
      demo_published_at: "2026-02-01",
      audience: "想写外设驱动的成员：有 C 语言基础、点过灯，想系统理解驱动封装。（演示）",
      positioning: "以 ESP32-S3 为例的驱动入门路线：先跑通官方示例，再自己封装一层可复用的驱动。（演示定位）",
      authorNote: "演示自述：我写驱动时习惯先读官方示例，再对照手册把寄存器流程画出来。这条路线是我自己的学习顺序，供参考，不是官方统一课程。",
      prereq: "C 语言基础；用过任意一款 MCU 点灯。（演示）",
      stages: [
        {
          title: "阶段一：环境与 GPIO 封装",
          goal: "搭好 ESP-IDF 环境，跑通官方 GPIO 示例，再封装自己的 GPIO 读写接口。（演示）",
          materials: [
            { type: "post", ref: "m-esp32-driver", label: "ESP32 驱动（成员演示驱动，可在社区查看）" },
            { type: "text", label: "ESP-IDF 官方编程指南：按所用版本查阅" }
          ],
          done: "用自己的封装函数点亮 LED，能说出 idf.py build 的构建流程。（演示）"
        },
        {
          title: "阶段二：中断与事件",
          goal: "用 GPIO 中断与事件队列处理按键，理解 ISR 里能做什么、不能做什么。（演示）",
          materials: [
            { type: "text", label: "ESP-IDF 中断与事件队列示例（演示说明）" }
          ],
          done: "按键事件通过队列传到主循环处理，中断里没有阻塞操作。（演示）"
        },
        {
          title: "阶段三：I2C 主机读写",
          goal: "对照器件手册实现 I2C 主机读写，挂一个常见传感器验证。（演示）",
          materials: [
            { type: "tool", ref: "esp32s3-pin-planner", label: "ESP32-S3 引脚规划器（协会真实工具）" },
            { type: "demo", url: "https://example.com/r", label: "示例参考资料（演示占位，不跳转）" }
          ],
          done: "能稳定读到传感器 ID 寄存器，并解释上拉电阻与器件地址配置。（演示）"
        }
      ],
      related: ["m-esp32-driver"],
      resources: [
        { label: "示例参考资料（演示占位）", url: "https://example.com/r" }
      ]
    }
  ]
};