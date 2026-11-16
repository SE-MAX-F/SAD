# 作业 2 设计模型

本目录保存本阶段新增模型的可编辑源文件和预览。模型按负责内容分目录；旧版业务流程和原型从[作业 1 模型索引](../../Assignment-1/SRS/assets/diagrams/README.md)复用。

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
| I04 | 公告提取、原文依据核对与草稿交接 | ChengxianWu | [Mermaid](interaction/source/I04_announcement_evidence_review_sequence.mmd) | [SVG](interaction/rendered/I04_announcement_evidence_review_sequence.svg) · [PNG](interaction/rendered/I04_announcement_evidence_review_sequence.png) | R4A DESIGNED MODEL |

R4A 同步 I01—I04：I01 增加时间、课表和调整确认；I02 保持编排中立，Agent 决定冲突见[对齐记录](../交互与界面设计.md#18-r4a-正式规则对齐与时序同步)；I03 保留唯一发布／撤下及反馈恢复生命周期，I04 专注公告候选、证据与人工草稿交接，不发布。业务依据为[反馈与发布设计](../反馈与发布设计.md)4.4—4.7、5.1、5.5，以及[查询约定](../Interfaces/查询输入与结果约定.md)。图中消息是交互逻辑，不是新API。后端解释读取实际保存结果，前端只传关联及凭据；接口访问继续沿[服务约定](../Interfaces/服务接口与恢复约定.md)。

本轮仅为设计模型，渲染与图面证据见[R4A模型审计](interaction/rendered/R4A_model_audit.json)。真实AI、课表授权、诊断服务、维护后端和微信端未在本轮执行验证；原型同步留给R4B。

## 反馈与发布

对应[反馈与发布设计](../反馈与发布设计.md)，由 SE-MAX-F 起草。

| 模型 | 表达内容 | 可编辑源 | 预览 |
| --- | --- | --- | --- |
| 反馈提交与结果核查时序 | 先建立持久提交上下文，再凭该次授权保存正文；响应丢失时核查真实结果 | [Mermaid](feedback-release/source/feedback_submission_sequence.mmd) | [SVG](feedback-release/rendered/feedback_submission_sequence.svg) · [PNG](feedback-release/rendered/feedback_submission_sequence.png) |
| 草稿检查、发布与撤下流程 | 草稿检查、发布成功、明确失败与结果不明的分支，以及确认撤下 | [Mermaid](feedback-release/source/publication_state.mmd) | [SVG](feedback-release/rendered/publication_state.svg) · [PNG](feedback-release/rendered/publication_state.png) |

发布流程中的重新尝试以明确未生效为前提；编辑后的草稿重新检查。已发布内容的再次修订和历史内容重新使用均另建草稿，保留原版本记录。撤下的失败和核查规则见分稿正文。

源文件与预览同步维护，检查文字、连线和裁切。模型表达设计，服务行为按后续实现检查记录。

## 架构与服务模型

[架构与服务设计](../架构与服务设计.md)沿系统组成、查询、资料更新和部署展开模型；[设计模型与对象关系](../架构与服务设计.md#8-设计模型与对象关系)补充对象关联与模型入口。对应图面见下列链接。

八张架构与机制图已纳入正文，统一保存于 `architecture/`，沿用已有数据及交互模型的业务含义。

- [系统整体架构](architecture/系统整体架构.png)：前端、后端模块、存储与外部服务的职责和依赖。
- [运行与部署](architecture/运行与部署.png)：设备、应用主机、受限数据目录与外部访问路径。
- [查询与解释流程](architecture/查询与解释流程.png)：两种查询入口、必要补问、分阶段结果及失败恢复。
- [资料版本与查询快照](architecture/资料版本与查询快照.png)：短读取事务、在途查询与版本发布的关系。
- [反馈核验与发布](architecture/反馈核验与发布.png)：原版本反馈、核验发布、操作核查与记录恢复。
- [架构选择与取舍](architecture/架构选择与取舍.png)：部署组织与结果呈现两项选择的收益和代价。
- [条件修改与迟到响应](architecture/条件修改与迟到响应.png)：新查询生效后，页面拒绝旧响应的时序。
- [数据保存位置与生命周期](architecture/数据保存位置与生命周期.png)：页面、进程内存和持久资料的保存边界及到期恢复。
- [用户出行流程与分层架构](architecture/用户出行流程与分层架构.png)：横向展示四个用户用例共用的交互流程，纵向标明前端、协调、业务和适配职责；设计说明见[用户出行流程与分层架构](../用户出行流程与分层架构.md)。

### 用户用例的分层流程图

四张 PNG 均采用五列步骤、三条泳道，按小程序页面、后端程序和外部服务展示职责。正文按用例阅读下列图示，整体结构图保留为参考。

- [明确目的地：获取出行方案](architecture/use-cases/明确目的地_查询方案.png)：定位、条件理解、程序计算和分阶段解释。
- [地点消歧：补问与修改重查](architecture/use-cases/地点消歧_修改重查.png)：必要补问、条件保留和修改后重查。
- [到课判断：能否按时到达](architecture/use-cases/到课判断_时间约束.png)：补齐课程条件、完整行程计算和到达判断。
- [攻略追问：上车点与预约](architecture/use-cases/攻略追问_地图入口.png)：同版攻略读取、按需解释和微信地图入口。

## 报告阅读图

系统设计报告按业务环节分图呈现查询、解释、维护及数据关系；完整数据模型与交互时序继续保存在上述目录。目标部署图使用官方 API 优先、学校平台备选的接入安排。

| 内容 | 可编辑源文件 | 预览 |
| --- | --- | --- |
| 普通查询主流程 | [Mermaid](report/source/R01_query_main.mmd) | [SVG](report/rendered/R01_query_main.svg) · [PNG](report/rendered/R01_query_main.png) |
| 修改重查与迟到响应 | [Mermaid](report/source/R02_query_requery.mmd) | [SVG](report/rendered/R02_query_requery.svg) · [PNG](report/rendered/R02_query_requery.png) |
| 自然语言解析与必要补问 | [Mermaid](report/source/R03_ai_parse_clarify.mmd) | [SVG](report/rendered/R03_ai_parse_clarify.svg) · [PNG](report/rendered/R03_ai_parse_clarify.png) |
| 实际结果解释与失败恢复 | [Mermaid](report/source/R04_ai_result_explanation.mmd) | [SVG](report/rendered/R04_ai_result_explanation.svg) · [PNG](report/rendered/R04_ai_result_explanation.png) |
| 核验发布与反馈关联恢复 | [Mermaid](report/source/R05_maintenance_collaboration.mmd) | [SVG](report/rendered/R05_maintenance_collaboration.svg) · [PNG](report/rendered/R05_maintenance_collaboration.png) |
| 线路、班次与乘车规则 | [Mermaid](report/source/R06_transport_schedule.mmd) | [SVG](report/rendered/R06_transport_schedule.svg) · [PNG](report/rendered/R06_transport_schedule.png) |
| 版本、来源与核验追溯 | [Mermaid](report/source/R07_version_evidence.mmd) | [SVG](report/rendered/R07_version_evidence.svg) · [PNG](report/rendered/R07_version_evidence.png) |
| 本次查询、行程与反馈关系 | [Mermaid](report/source/R08_query_relationships.mmd) | [SVG](report/rendered/R08_query_relationships.svg) · [PNG](report/rendered/R08_query_relationships.png) |
| 官方 API 优先的目标部署 | [Mermaid](report/source/R09_deployment.mmd) | [SVG](report/rendered/R09_deployment.svg) · [PNG](report/rendered/R09_deployment.png) |

[正文界面图](report/ui/)按方案比较、乘车攻略、维护工作区及核验操作分区域展示。页面源码、完整截图和全部状态见[交互原型](../Prototypes/high-fi/README.md)。


### U3 时间与固定流程同步

I01/I02当前源图及SVG／PNG按29c3ec7更新：默认now判定、主动清除、未来日期补问、查询执行取时、实际条件回传、重查新取时及P04原取时。I02采用固定程序协调；必要补问的用户循环保留，Agent loop仅作备选。I03/I04及维护发布模型不变。

[U3模型审计](interaction/rendered/U3_model_audit.json)记录当前来源、输出哈希和图面检查；R4A审计作为历史记录保留，不作为当前I01/I02图像哈希。原型与真实环境边界见[U3报告](../Prototypes/high-fi/final/r4b2-u3/implementation-report.md)。
