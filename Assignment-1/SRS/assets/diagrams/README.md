# 建模与界面文件索引

本索引列出 SRS 图表、可编辑模型和 UI 原型。U01、A01、B01—B04、P01—P07 为制品编号；“图4-1”等为报告中的图号。

## 用例、架构与业务流程

| 制品 | 报告图号与内容 | 可编辑源文件 | 预览 |
| --- | --- | --- | --- |
| U01 | 图4-1 主要用例图 | [PlantUML](source/U01_jigo_use_case_diagram.puml) | [SVG](rendered/U01_jigo_use_case_diagram.svg) / [PNG](rendered/U01_jigo_use_case_diagram.png) |
| A01 | 图4-2 模块架构与关键数据流 | [Mermaid](../../../Models/architecture/source/A01_jigo_module_data_flow.mmd) | [SVG](../../../Models/architecture/rendered/A01_jigo_module_data_flow.svg) / [PNG](../../../Models/architecture/rendered/A01_jigo_module_data_flow.png) |
| B01 | 图4-4 查询、比较与攻略主流程 | [Mermaid](B01_query_main.mmd) | [SVG](B01_query_main.svg) / [PNG](B01_query_main.png) |
| B01 | 图4-5 查询、比较与攻略异常处理 | [Mermaid](B01_query_exceptions.mmd) | [SVG](B01_query_exceptions.svg) / [PNG](B01_query_exceptions.png) |
| B02 | 图4-6 自然语言查询主流程 | [Mermaid](B02_ai_main.mmd) | [SVG](B02_ai_main.svg) / [PNG](B02_ai_main.png) |
| B02 | 图4-7 自然语言查询异常处理 | [Mermaid](B02_ai_exceptions.mmd) | [SVG](B02_ai_exceptions.svg) / [PNG](B02_ai_exceptions.png) |
| B03 | 图4-8 反馈提交与结果核查 | [Mermaid](B03_feedback_main.mmd) | [SVG](B03_feedback_main.svg) / [PNG](B03_feedback_main.png) |
| B03 | 图4-9 反馈提交异常处理 | [Mermaid](B03_feedback_exceptions.mmd) | [SVG](B03_feedback_exceptions.svg) / [PNG](B03_feedback_exceptions.png) |
| B04 | 图4-10 资料核验与发布主流程 | [Mermaid](B04_maintenance_main.mmd) | [SVG](B04_maintenance_main.svg) / [PNG](B04_maintenance_main.png) |
| B04 | 图4-11 资料维护与发布异常处理 | [Mermaid](B04_maintenance_exceptions.mmd) | [SVG](B04_maintenance_exceptions.svg) / [PNG](B04_maintenance_exceptions.png) |

B01—B04 采用 Mermaid 流程图，主流程和异常处理配套阅读；完整判断条件与恢复动作见 SRS 的 UC01—UC05。SVG 可缩放查看，PNG 用于报告排版。

## UI 原型

| 页面 | 报告图号 | 页面源文件 | 图像 |
| --- | --- | --- | --- |
| P01 查询首页 | 图7-1 | [HTML](../../../Prototypes/high-fi/src/p01-query.html) | [PNG](../../../Prototypes/high-fi/final/mobile/P01_query_home.png) |
| P02 必要补问与消歧 | 图7-2 | [HTML](../../../Prototypes/high-fi/src/p02-ai-confirm.html) | [PNG](../../../Prototypes/high-fi/final/mobile/P02_ai_confirm.png) |
| P03 方案比较 | 图7-3 | [HTML](../../../Prototypes/high-fi/src/p03-comparison.html) | [PNG](../../../Prototypes/high-fi/final/mobile/P03_scheme_comparison.png) |
| P04 出行攻略 | 图7-4、图7-5 | [HTML](../../../Prototypes/high-fi/src/p04-guide.html) | [上半屏](rendered/P04_guide_upper.png) / [下半屏](rendered/P04_guide_lower.png) / [完整长图](../../../Prototypes/high-fi/final/mobile/P04_travel_guide_full.png) |
| P05 问题反馈 | 图7-6 | [HTML](../../../Prototypes/high-fi/src/p05-feedback.html) | [PNG](../../../Prototypes/high-fi/final/mobile/P05_feedback.png) |
| P06 维护工作台 | 图7-7 | [HTML](../../../Prototypes/high-fi/src/p06-maintainer-dashboard.html) | [PNG](../../../Prototypes/high-fi/final/admin/P06_maintainer_dashboard.png) |
| P07 核验与编辑 | 图7-8 | [HTML](../../../Prototypes/high-fi/src/p07-maintainer-review.html) | [PNG](../../../Prototypes/high-fi/final/admin/P07_maintainer_review.png) |

原型运行使用 `Prototypes/high-fi/src/` 中的 HTML 及完整 `assets/` 目录。在仓库根目录运行 `node Assignment-1/Prototypes/high-fi/tools/server.cjs`，打开终端显示的本地地址。原型使用合成示例，未接入完整业务服务。

## 其他配图与接口记录

| 图号 | 内容 | 文件 |
| --- | --- | --- |
| 图4-3 | 自然语言查询交互示例 | [PNG](../figures/出行对话场景.png) |
| 图4-12 | 上下文来源与职责 | [SVG](../figures/信息来源与职责.svg) / [PNG](../figures/信息来源与职责.png) |
| 图6-1 | 班次衔接计算示例 | [SVG](../figures/班次衔接验收示例.svg) / [PNG](../figures/班次衔接验收示例.png) |
| 图A-1 | 高德步行规划接口试用结果 | [PNG](../amap/步行规划实测.png) |
| 图A-2 | 缺少终点参数时的接口响应 | [PNG](../amap/参数缺失实测.png) |

高德独立接口试用的[脱敏响应](../amap/实测响应.json)与图A-1、图A-2配套阅读，试用范围见 SRS 附录A。
