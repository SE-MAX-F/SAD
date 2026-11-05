# 作业 2 设计模型

## 数据模型

| 编号 | 内容 | 可编辑源文件 | 预览 |
| --- | --- | --- | --- |
| D01 | 方案版本、路段、班次、日历、乘车规则与来源核验 | [Mermaid](source/D01_transport_data.mmd) | [SVG](rendered/D01_transport_data.svg) · [PNG](rendered/D01_transport_data.png) |
| D02 | 本次条件、查询结果、行程步骤、步行数据及反馈关联 | [Mermaid](source/D02_query_context.mmd) | [SVG](rendered/D02_query_context.svg) · [PNG](rendered/D02_query_context.png) |

字段、约束与 SRS 追踪见[数据与查询设计](../数据与查询设计.md)。图示表达逻辑数据关系，不等同于已建成的数据库；持久交通资料与请求期对象的保存边界以正文为准。

## 交互时序模型

| 编号 | 内容 | 负责人 | 可编辑源文件 | 预览 | 状态 |
| --- | --- | --- | --- | --- | --- |
| I01 | 普通查询与修改重查时序 | ChengxianWu | [Mermaid](interaction/source/I01_query_requery_sequence.mmd) | [SVG](interaction/rendered/I01_query_requery_sequence.svg) · [PNG](interaction/rendered/I01_query_requery_sequence.png) | Assignment 2 设计模型 |
| I02 | 自然语言查询与必要补问时序 | ChengxianWu | [Mermaid](interaction/source/I02_ai_query_clarification_sequence.mmd) | [SVG](interaction/rendered/I02_ai_query_clarification_sequence.svg) · [PNG](interaction/rendered/I02_ai_query_clarification_sequence.png) | Assignment 2 设计模型 |
| I03 | 反馈提交、核验与发布交互时序 | ChengxianWu | [Mermaid](interaction/source/I03_feedback_maintenance_sequence.mmd) | [SVG](interaction/rendered/I03_feedback_maintenance_sequence.svg) · [PNG](interaction/rendered/I03_feedback_maintenance_sequence.png) | Assignment 2 设计模型 |

三图消息为交互层逻辑消息，不是最终 API 名称；正文见[交互与界面设计](../交互与界面设计.md)。
