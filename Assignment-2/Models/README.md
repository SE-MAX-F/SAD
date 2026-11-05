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

## 架构与服务模型

[架构与服务设计](../架构与服务设计.md)沿系统组成、查询、资料更新和部署展开模型；[设计模型与对象关系](../架构与服务设计.md#8-设计模型与对象关系)补充对象关联与模型入口。对应图面与提示词见[架构配图规划](../架构配图规划.md)。

八张架构与机制图已纳入正文，统一保存于 `architecture/`，沿用已有数据及交互模型的业务含义。

- [系统整体架构](architecture/系统整体架构.png)：前端、后端模块、存储与外部服务的职责和依赖。
- [运行与部署](architecture/运行与部署.png)：设备、应用主机、受限数据目录与外部访问路径。
- [查询与解释流程](architecture/查询与解释流程.png)：两种查询入口、必要补问、分阶段结果及失败恢复。
- [资料版本与查询快照](architecture/资料版本与查询快照.png)：短读取事务、在途查询与版本发布的关系。
- [反馈核验与发布](architecture/反馈核验与发布.png)：原版本反馈、核验发布、操作核查与记录恢复。
- [架构选择与取舍](architecture/架构选择与取舍.png)：部署组织与结果呈现两项选择的收益和代价。
- [条件修改与迟到响应](architecture/条件修改与迟到响应.png)：新查询生效后，页面拒绝旧响应的时序。
- [数据保存位置与生命周期](architecture/数据保存位置与生命周期.png)：页面、进程内存和持久资料的保存边界及到期恢复。

图像源提示词见[绘图提示词](architecture/绘图提示词.json)。
