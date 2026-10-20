# JiGo SRS 原型

当前正式界面为 [High-Fi 源与截图](high-fi/README.md)，业务依据为[团队正式设计取舍记录](../SRS/设计取舍记录.md) §1.1/§2.1。七页沿用既有视觉；正式六页为 P01/P02/P03/P04 全页/P05/P07，P06 为后台辅助页。

操作顺序：运行本地预览 → 核对必要补问、上下文复用和修改重查 → 重导出 `final/` → 执行静态检查及视觉检查 → 交人工审核。

阶段说明（2026-10-20）：创意阶段源、图片及旧固定确认流程保留为历史材料。本分支已按 V1.5 同步当前 High-Fi P02/P03 与导出图，当前入口见下表；历史测试不计为本轮检查或真实服务验收。

| 入口 | 用途 |
| --- | --- |
| [High-Fi README](high-fi/README.md) | 当前七页、命令和状态入口。 |
| [设计说明](high-fi/design-notes.md) | 上下文来源、方案来源与演示数据。 |
| [正式界面与追踪](../SRS/用例流程与界面.md#4-ui-原型与说明) | 页面操作、UC/F/Q/B 对应。 |
| [最终审计](high-fi/rendered/srs-final-audit.json) | 当前文档、模型、原型与图片检查。 |

AI 复用已有页面条件；程序提供上海日期时间，定位由小程序请求一次授权。P02 只补必要缺项/歧义，完整条件直接查询。P03 呈现真实系统结果并支持对话或结构化修改；四类失败分别处理。

维护端已确定为网页后台，桌面布局属于原型展示选择。详细页面职责以[本轮 SRS 说明](../SRS/用例流程与界面.md#4-ui-原型与说明)为准，[创意阶段流程说明](../Ideate/流程与页面说明.md)保留前期记录。

历史材料（Historical）：[Low-Fi](low-fi/README.md)、[Ideate 说明](../Ideate/流程与页面说明.md)、`high-fi/rendered/mobile/`、`rendered/states/`、旧 `rendered/render-manifest.json` 和旧 `rendered/interaction-checks.json` 保留创意阶段状态，不能作为本轮正式规则或检查证据。当前证据使用 `rendered/srs-*.json`，正式截图使用重新导出的 `high-fi/final/`。
