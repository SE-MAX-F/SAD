# JiGo SRS 模型

当前模型以 `origin/main 044a040` 的[正式设计取舍记录](../SRS/设计取舍记录.md) §1.1/§2.1 及[用例流程与界面](../SRS/用例流程与界面.md)为依据。ChengxianWu 维护可编辑源和对应预览；其他成员详细规格按[SRS 职责](../SRS/README.md)完成。

检查步骤：修改源 → 运行 `node Prototypes/high-fi/tools/render-models.cjs` → 检查四图 Mermaid 解析及 U01 PlantUML → 打开 SVG/PNG 检查中文、节点、连线和裁切 → 记录实际源及图像哈希。工具复用本机现有运行时；PlantUML JAR 留在系统临时目录。

阶段说明（2026-10-20）：上游登记的创意阶段四图和 B02 固定确认流程属于历史材料。本分支已按 V1.5 同步 B01/B02、补入 U01，当前源与预览见下表；历史 Step 记录不计为本轮模型检查或真实服务验收。

| 模型 | 范围 | 源 | 预览 |
| --- | --- | --- | --- |
| U01 | 四 Actor、UC01—UC05；无内部 Date/Location Actor | [PUML](use-cases/source/U01_jigo_use_case_diagram.puml) | [SVG](use-cases/rendered/U01_jigo_use_case_diagram.svg) / [PNG](use-cases/rendered/U01_jigo_use_case_diagram.png) |
| B01 | 核实方案库、必要步行、共同规则、比较攻略与修改重查 | [MMD](business-flows/source/B01_user_query_guide_flow.mmd) | [SVG](business-flows/rendered/B01_user_query_guide_flow.svg) / [PNG](business-flows/rendered/B01_user_query_guide_flow.png) |
| B02 | 程序上下文、必要补问、直查、结果呈现及故障分离 | [MMD](business-flows/source/B02_ai_query_fallback_flow.mmd) | [SVG](business-flows/rendered/B02_ai_query_fallback_flow.svg) / [PNG](business-flows/rendered/B02_ai_query_fallback_flow.png) |
| B03 | 反馈提交三态、核查和查看版本关联 | [MMD](business-flows/source/B03_feedback_submission_flow.mmd) | [SVG](business-flows/rendered/B03_feedback_submission_flow.svg) / [PNG](business-flows/rendered/B03_feedback_submission_flow.png) |
| B04 | 权限、核验、发布/撤下、版本与反馈记录交接 | [MMD](business-flows/source/B04_maintainer_data_flow.mmd) | [SVG](business-flows/rendered/B04_maintainer_data_flow.svg) / [PNG](business-flows/rendered/B04_maintainer_data_flow.png) |

U01 为 UML Use Case Diagram，实线仅表示参与关系。B01—B04 为 Mermaid Flowchart 业务流程，不登记为 UML Activity/BPMN。地图仅提供必要步行/地点及位置入口，公共交通方案来自核实收录数据。上下文时钟、页面字段与授权组织属于程序内部职责。

当前检查：[U01 记录](use-cases/rendered/U01_render-checks.json)、[四图渲染记录](../Prototypes/high-fi/rendered/srs-model-render-checks.json)、[最终审计](../Prototypes/high-fi/rendered/srs-final-audit.json)。追踪与跨稿依赖见本人分稿第 5 节。

历史材料（Historical）：[Ideate 流程说明](../Ideate/流程与页面说明.md)与[B/C 核对](../Ideate/B_C技术可行性交叉核对.md)记录创意阶段任务；旧提交 `6ec23b0` 保存旧布局及个人工作记录。旧 WB01—WB14、固定确认页和动态完整公共交通候选均不作为当前规则。

时间、资格、来源展示与暂停推荐执行需求基线；地图组合等未选方案由作者提出、SE-MAX-F 汇总决定。后续定向修订遵循 [B/C 变更处理](../Ideate/B_C技术可行性交叉核对.md#13-变更处理)。
