# 第7组 济时出发 SRS建模附件

本附件与《济时出发 软件需求规格说明书》中的用例、架构、业务流程和界面对应。图像可直接查看；源文件用于编辑模型与原型。

## 查看方法

1. 查看模型：用浏览器打开 SVG，或用图片查看器打开 PNG。
2. 编辑模型：用支持 PlantUML 或 Mermaid 的工具打开 `.puml`、`.mmd` 文件。
3. 查看界面：打开 `04_UI原型/预览/` 中的 PNG。P04 分为上下两屏，分别展示行程步骤、注意事项与资料来源。
4. 运行交互原型：安装 Node.js 后，在本附件根目录打开终端，执行下列命令，再打开终端显示的本地地址。停止预览时按 Ctrl+C。

```text
node "04_UI原型/tools/server.cjs"
```

预览服务器仅使用 Node.js 内置模块，无须安装 npm 依赖。请保留 `04_UI原型/src/` 和 `04_UI原型/tools/` 的相对位置。

## 用例、架构与业务流程

| 内容 | 报告对应图号 | 可编辑源文件 | 预览 |
| --- | --- | --- | --- |
| 主要用例图 U01 | 图4-1 | [PlantUML](01_用例模型/U01_jigo_use_case_diagram.puml) | [SVG](01_用例模型/U01_jigo_use_case_diagram.svg) / [PNG](01_用例模型/U01_jigo_use_case_diagram.png) |
| 模块架构 A01 | 图4-2 | [Mermaid](02_模块架构/A01_jigo_module_data_flow.mmd) | [SVG](02_模块架构/A01_jigo_module_data_flow.svg) / [PNG](02_模块架构/A01_jigo_module_data_flow.png) |
| 查询、比较与攻略主流程 | 图4-4 | [Mermaid](03_业务流程/B01_query_main.mmd) | [SVG](03_业务流程/B01_query_main.svg) / [PNG](03_业务流程/B01_query_main.png) |
| 查询、比较与攻略异常处理 | 图4-5 | [Mermaid](03_业务流程/B01_query_exceptions.mmd) | [SVG](03_业务流程/B01_query_exceptions.svg) / [PNG](03_业务流程/B01_query_exceptions.png) |
| 自然语言查询主流程 | 图4-6 | [Mermaid](03_业务流程/B02_ai_main.mmd) | [SVG](03_业务流程/B02_ai_main.svg) / [PNG](03_业务流程/B02_ai_main.png) |
| 自然语言查询异常处理 | 图4-7 | [Mermaid](03_业务流程/B02_ai_exceptions.mmd) | [SVG](03_业务流程/B02_ai_exceptions.svg) / [PNG](03_业务流程/B02_ai_exceptions.png) |
| 反馈提交与结果核查 | 图4-8 | [Mermaid](03_业务流程/B03_feedback_main.mmd) | [SVG](03_业务流程/B03_feedback_main.svg) / [PNG](03_业务流程/B03_feedback_main.png) |
| 反馈提交异常处理 | 图4-9 | [Mermaid](03_业务流程/B03_feedback_exceptions.mmd) | [SVG](03_业务流程/B03_feedback_exceptions.svg) / [PNG](03_业务流程/B03_feedback_exceptions.png) |
| 资料核验与发布主流程 | 图4-10 | [Mermaid](03_业务流程/B04_maintenance_main.mmd) | [SVG](03_业务流程/B04_maintenance_main.svg) / [PNG](03_业务流程/B04_maintenance_main.png) |
| 资料维护与发布异常处理 | 图4-11 | [Mermaid](03_业务流程/B04_maintenance_exceptions.mmd) | [SVG](03_业务流程/B04_maintenance_exceptions.svg) / [PNG](03_业务流程/B04_maintenance_exceptions.png) |

主流程与异常处理配套阅读，完整判断条件和恢复动作见报告 UC01—UC05。

## UI 原型

| 页面 | 报告对应图号 | 页面源文件 | 图像预览 |
| --- | --- | --- | --- |
| P01 查询首页 | 图7-1 | [HTML](04_UI原型/src/p01-query.html) | [PNG](04_UI原型/预览/P01_query_home.png) |
| P02 必要补问与消歧 | 图7-2 | [HTML](04_UI原型/src/p02-ai-confirm.html) | [PNG](04_UI原型/预览/P02_ai_confirm.png) |
| P03 方案比较 | 图7-3 | [HTML](04_UI原型/src/p03-comparison.html) | [PNG](04_UI原型/预览/P03_scheme_comparison.png) |
| P04 出行攻略 | 图7-4、图7-5 | [HTML](04_UI原型/src/p04-guide.html) | [上半屏](04_UI原型/预览/P04_guide_upper.png) / [下半屏](04_UI原型/预览/P04_guide_lower.png) |
| P05 问题反馈 | 图7-6 | [HTML](04_UI原型/src/p05-feedback.html) | [PNG](04_UI原型/预览/P05_feedback.png) |
| P06 维护工作台 | 图7-7 | [HTML](04_UI原型/src/p06-maintainer-dashboard.html) | [PNG](04_UI原型/预览/P06_maintainer_dashboard.png) |
| P07 核验与编辑 | 图7-8 | [HTML](04_UI原型/src/p07-maintainer-review.html) | [PNG](04_UI原型/预览/P07_maintainer_review.png) |

原型采用合成示例，展示查询、补问、条件修改、攻略、反馈及维护状态。真实查询、AI、地图、鉴权、反馈保存和资料发布服务尚未接入，未完成微信端测试。

启动预览后，首页为 P01。后台页面使用同一本地地址，将路径改为 `/p06-maintainer-dashboard.html` 或 `/p07-maintainer-review.html` 即可打开。

## 说明配图

| 内容 | 报告对应图号 | 源文件与预览 |
| --- | --- | --- |
| 上下文来源与职责 | 图4-12 | [SVG](05_说明配图/信息来源与职责.svg) / [PNG](05_说明配图/信息来源与职责.png) |
| 班次衔接计算示例 | 图6-1 | [SVG](05_说明配图/班次衔接验收示例.svg) / [PNG](05_说明配图/班次衔接验收示例.png) |

## 文件组成

| 目录或文件 | 数量 | 内容 |
| --- | --- | --- |
| `01_用例模型/` | 3 | U01 源文件及两种图像 |
| `02_模块架构/` | 3 | A01 源文件及两种图像 |
| `03_业务流程/` | 24 | 八幅流程分图，每幅包含 MMD、SVG、PNG |
| `04_UI原型/` | 20 | 7 个 HTML、4 个共享资源、8 张预览图、1 个预览服务器脚本 |
| `05_说明配图/` | 4 | 两组 SVG、PNG 配图 |
| `README.md` | 1 | 文件说明、图号对应及原型运行方法 |
| 合计 | 55 | 模型、原型及配套文件 |
