/* 电创导航 · 社区探索原型 —— 评论【界面演示数据】
 * ─────────────────────────────────────────────────────────────
 * 重要：本文件全部内容都是界面演示数据，不是真实评论。
 * - 作者昵称引用真实联调报告中已批准的测试账号 A / C
 *   （community/README.md §6：A、C 已批准，profiles.status=approved）。
 * - 评论未真实发布（未调用任何真实接口），全部标注演示；
 *   不编造真实发布日期，界面不显示日期。
 * - 内容口径：STM32 板的问答与 member-data.js 的 board details
 *   （BOOT0 选择、SWD 调试）一致；高数合集的问答与 data/links.js
 *   真实资料包摘要（大一下期末含补考与考点共 14 份）一致。
 * 本文件只在本原型内有效，不是正式数据源，不写回任何正式文件。
 */
window.COMMENT_DEMO_DATA = {
  demo: true,
  threads: {
    "m-stm32-min-system": [
      {
        id: "demo-c1",
        author: "a",
        body: "演示评论：BOOT0 跳线帽默认接哪一侧？想先用串口下载试试。"
      },
      {
        id: "demo-c2",
        author: "c",
        body: "演示回复：默认接 GND（主闪存启动）；串口下载时把 BOOT0 拉到 3.3V，下载完再拨回来。SWD 口留着，后面用 DAP 调。"
      },
      {
        id: "demo-c3",
        author: "a",
        body: "演示评论：收到，周末焊一块试试，谢谢！"
      }
    ],
    "jiben-gaoshu-y1": [
      {
        id: "demo-c4",
        author: "c",
        body: "演示评论：大一下期末那包里有补考题吗？想一起刷了。"
      },
      {
        id: "demo-c5",
        author: "a",
        body: "演示回复：有的，资料包摘要写了含期末、补考与考点共 14 份。"
      }
    ]
  }
};
