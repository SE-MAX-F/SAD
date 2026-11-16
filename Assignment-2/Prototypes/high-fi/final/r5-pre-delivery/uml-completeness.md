# UML与设计模型完整性审计

结论：已有用例、业务流程、交互时序、领域关系、组件职责与部署视图。I01—I04源图与渲染齐全，当前哈希有对应阶段审计；本轮17份Assignment 2 Mermaid源文件均解析通过。未检出独立UML类图或`stateDiagram`源文件，现有领域图和发布流程图按其实际类型登记。

课程作业原文已核查；独立评分细则未在仓库检出：**RUBRIC NOT VERIFIED**。不能据此宣称以下七类UML各自必交，或宣称已取得评分完整性通过。

## 课程依据与处理步骤

1. [课程英文原文](../../../../docs/System%20Analysis%20%26%20Design%20Assignment_2.pdf)第2页要求逻辑、部署和技术架构以及领域、结构、交互模型。
2. 第3页要求至少一张系统级架构图及说明；设计模型说明在适用情况下建模用例实现，列出类图与交互图，并允许C4、UML、SysML或其他有效图形表示。
3. [任务分工](../../../../任务分工与交付.md)由ChengxianWu负责交互及时序，Jambity11负责架构与组件／部署，Shalom0919负责领域与数据，SE-MAX-F负责反馈发布及总稿整合。
4. 按实际文件类型、渲染、正式引用和负责人逐项登记；本轮不替其他作者补图。

## 七类模型核查

| 类别 | 是否明确要求 | 已有内容与实际类型 | 源文件 | 渲染文件 | 正式引用 | 负责人 | 补充判断 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 用例图 | 未逐类指定必交；继承SRS | U01 PlantUML用例图存在 | [U01](../../../../../Assignment-1/Models/use-cases/source/U01_jigo_use_case_diagram.puml) | [SVG](../../../../../Assignment-1/Models/use-cases/rendered/U01_jigo_use_case_diagram.svg)、[PNG](../../../../../Assignment-1/Models/use-cases/rendered/U01_jigo_use_case_diagram.png) | [SRS第208行](../../../../../Assignment-1/SRS/济时出发_SRS.md)；A2模型索引复用A1入口 | 团队SRS既有成果；SE-MAX-F整合 | 可复用；本轮未重新调用PlantUML，保留[原解析记录](../../../../../Assignment-1/Models/use-cases/rendered/U01_render-checks.json) |
| 活动图 | 未逐类指定必交 | B01—B04业务流程用Mermaid flowchart表达；非标准UML活动图声明 | [B01](../../../../../Assignment-1/Models/business-flows/source/B01_user_query_guide_flow.mmd)，同目录B02—B04 | [B01 SVG](../../../../../Assignment-1/Models/business-flows/rendered/B01_user_query_guide_flow.svg)、[PNG](../../../../../Assignment-1/Models/business-flows/rendered/B01_user_query_guide_flow.png)；其余同目录 | SRS、[课程材料复用表](../../../../课程资料与设计要点.md) | 原SRS团队／对应业务负责人 | 作为流程表示可复用，不改称四份标准UML活动图 |
| 时序图 | 原文明确提及交互图，允许时序或协作图 | I01—I04及报告R01—R05均为sequenceDiagram | [I01—I04目录](../../../../Models/interaction/source/) | [SVG/PNG目录](../../../../Models/interaction/rendered/) | [交互分稿第1350—1353行](../../../../交互与界面设计.md)、Models索引、架构§8.2 | ChengxianWu；报告阅读图由总稿整合 | 个人交付齐全；I01/I02用U3哈希，I03/I04用R4A哈希 |
| 类图 | 第3页列作适用情况下的设计模型说明；非七类强制清单 | 无独立classDiagram／UML类图；D01/D02为flowchart领域对象关系，有抽象、属性和关联 | [D01](../../../../Models/source/D01_transport_data.mmd)、[D02](../../../../Models/source/D02_query_context.mmd) | [D01](../../../../Models/rendered/D01_transport_data.png)、[D02](../../../../Models/rendered/D02_query_context.png)，均有SVG | 数据分稿第19—25行，架构§8.1 | Shalom0919领域／数据；Jambity11设计职责 | **TEAM REVIEW REQUIRED**：核对关键抽象的职责是否足够；补类图或明确替代表达理由，不能直接标类图已完成 |
| 组件图 | 逻辑架构的组件职责与关系明确要求；允许其他图形 | [系统整体架构](../../../../Models/architecture/系统整体架构.png)显示协调、计算、维护、访问、模型及地图适配；非UML组件符号图 | 架构正文§2为定义；可编辑复用源[A01](../../../../../Assignment-1/Models/architecture/source/A01_jigo_module_data_flow.mmd)；当前PNG没有同名独立组件源码 | 系统整体架构PNG；A01有[SVG](../../../../../Assignment-1/Models/architecture/rendered/A01_jigo_module_data_flow.svg) | 架构第26行、总稿第59行、Models索引 | Jambity11；SE-MAX-F整合 | 组件视图存在；正式交付保留原图及正文，不宣称有独立UML组件源码 |
| 部署图 | 部署架构明确要求；可视化形式不限UML | 节点、设备、HTTPS、后端、存储及外部服务图存在 | [R09](../../../../Models/report/source/R09_deployment.mmd)，实际flowchart | [SVG](../../../../Models/report/rendered/R09_deployment.svg)、[PNG](../../../../Models/report/rendered/R09_deployment.png)；另有[运行与部署](../../../../Models/architecture/运行与部署.png) | 总稿第89行；架构第210行及§8.2 | Jambity11；SE-MAX-F整合 | 目标部署视图齐全，不能作为实际部署成功证据 |
| 状态机图 | 未逐类指定必交 | 无独立stateDiagram；发布状态以flowchart及交互状态转移矩阵表达 | [publication_state](../../../../Models/feedback-release/source/publication_state.mmd) | [SVG](../../../../Models/feedback-release/rendered/publication_state.svg)、[PNG](../../../../Models/feedback-release/rendered/publication_state.png) | Models“反馈与发布”；交互§6.3、§17.6 | SE-MAX-F业务；ChengxianWu交互 | 状态与转移内容存在；不改称标准UML状态机。按课程允许的表示形式说明范围 |

## 当前解析与图像来源

[本轮解析记录](model-parse-audit.json)：17 PASS / 0 FAIL；只解析，不写回源码或图像。全部17份源模型均有SVG与PNG文件；734条审计范围内本地引用均可解析到现存路径。

个人I01/I02当前source和两个输出哈希均匹配[U3模型审计](../../../../Models/interaction/rendered/U3_model_audit.json)；I03/I04匹配[R4A模型审计](../../../../Models/interaction/rendered/R4A_model_audit.json)。R4A内旧I01/I02哈希与当前不同属已知U3更新，不把旧审计用于当前图像证明。

其他成员图像在本轮按文件存在、引用和源文件解析核查，未重新渲染或为其补写来源链。[事实清单](audit-facts.json)列出每个源图、预览、SHA-256及文档引用。**UML Completeness：CORE VIEWS PRESENT / CLASS REPRESENTATION REVIEW REQUIRED / RUBRIC NOT VERIFIED**。
