# JiGo Models

## 1. 目录用途

这里保存任务 B 的业务流程模型、Editable Source 与 Rendered Preview。当前采用 **Mermaid Flowchart**：用文本代码表达流程，服务于 Idea / Requirements 阶段的业务理解和沟通。这四张图不是已完成的 UML 或 BPMN 模型。

**当前状态：四套源图与预览为创意展示阶段材料。** 当前需求按 V1.5 执行；B02 仍含旧的固定确认步骤，ChengxianWu 按[SRS 交互分稿](../SRS/用例流程与界面.md)同步源图及预览。下表和 Step 记录只说明前期产出，不代表 V1.5 模型或真实服务验收完成。

建议先看 [B01 SVG](business-flows/rendered/B01_user_query_guide_flow.svg)，完整业务与页面矩阵见 [流程与页面说明](../Ideate/流程与页面说明.md)。需回复的问题见 [B ↔ C 技术核对文档](../Ideate/B_C技术可行性交叉核对.md)。

## 2. 当前目录结构

```text
Models/
├── README.md
└── business-flows/
    ├── source/
    │   ├── B01_user_query_guide_flow.mmd
    │   ├── B02_ai_query_fallback_flow.mmd
    │   ├── B03_feedback_submission_flow.mmd
    │   └── B04_maintainer_data_flow.mmd
    └── rendered/
        ├── B01_user_query_guide_flow.svg
        ├── B01_user_query_guide_flow.png
        ├── B02_ai_query_fallback_flow.svg
        ├── B02_ai_query_fallback_flow.png
        ├── B03_feedback_submission_flow.svg
        ├── B03_feedback_submission_flow.png
        ├── B04_maintainer_data_flow.svg
        └── B04_maintainer_data_flow.png
```

盘点时仅有上述四套源文件与预览，未发现需另建 archive 的旧版流程导出。本次只移动文件，没有改写流程或重新渲染。

## 3. 四张业务流程图

| ID | 可编辑文件 | 流程 | 主要解决的问题 | 当前状态 |
|---|---|---|---|---|
| B01 | [B01_user_query_guide_flow.mmd](business-flows/source/B01_user_query_guide_flow.mmd) | 用户查询与攻略主流程 | 两种输入汇合到共同查询；区分结果状态，比较方案，查看攻略及地图降级 | 当前阶段基线已完成；规则/能力待 A、C、O |
| B02 | [B02_ai_query_fallback_flow.mmd](business-flows/source/B02_ai_query_fallback_flow.mmd) | AI 解析、补问与降级 | 旧图包含候选条件修改与固定确认；AI 失败转表单 | 须改为必要补问、校验后直接查询及结果修改重查；源图与预览尚未同步 |
| B03 | [B03_feedback_submission_flow.mmd](business-flows/source/B03_feedback_submission_flow.mmd) | 反馈提交与状态核查 | 成功、明确失败与结果未知分开；未知先核查，成功交维护者 | 当前阶段基线已完成；状态核查/去重待 C |
| B04 | [B04_maintainer_data_flow.mmd](business-flows/source/B04_maintainer_data_flow.mmd) | Maintainer 数据核实与资料处理 | 新资料、变化/到期和反馈汇合到人工核实、编辑、检查与发布 | 当前阶段基线已完成；明确发布失败后的恢复/重试仍待 B/C 提建议、O 审定 |

对应预览按相同文件名位于 rendered：B01 [SVG](business-flows/rendered/B01_user_query_guide_flow.svg) / [PNG](business-flows/rendered/B01_user_query_guide_flow.png)，B02 [SVG](business-flows/rendered/B02_ai_query_fallback_flow.svg) / [PNG](business-flows/rendered/B02_ai_query_fallback_flow.png)，B03 [SVG](business-flows/rendered/B03_feedback_submission_flow.svg) / [PNG](business-flows/rendered/B03_feedback_submission_flow.png)，B04 [SVG](business-flows/rendered/B04_maintainer_data_flow.svg) / [PNG](business-flows/rendered/B04_maintainer_data_flow.png)。

## 4. Source 与 Rendered 的区别

| 文件 | 用途 | 编辑方式 |
|---|---|---|
| source/*.mmd | Mermaid 可编辑源文件、流程基线 | 需要定向修订时优先修改此文件 |
| rendered/*.svg | 矢量预览，可供 PPT/文档排版 | 由源文件渲染，避免把它作为另一份业务基线 |
| rendered/*.png | 快速查看及汇报插图 | 不直接编辑 PNG 来改变流程 |

源文件改变后应重新导出并核对预览；本轮未改变源文件内容。Step 3.5 已完成实际渲染与视觉审核，不等于真实服务或故障测试已完成。

## 5. 任务 B 建模进度

| 阶段 | 内容 | 当前情况 |
|---|---|---|
| Step 1 | 项目材料与边界分析 | 已完成 |
| Step 2 | 业务流程文字设计 | 已完成 |
| Step 3 | Mermaid 可编辑流程图 | 已完成，四张源文件保留 |
| Step 3.5 | 实际渲染与视觉审核 | 已完成，SVG/PNG 保留 |
| Step 4 | 页面信息架构 | 已完成，职责落在说明与七个页面 |
| Step 5 | Low-Fidelity Wireframe | 已完成，见 [low-fi](../Prototypes/low-fi/README.md) |
| Step 6 | High-Fidelity UI Mockup | 已完成，Step 6 导出保留 |
| Step 7 | Flow → IA → UI 一致性检查 | 已完成当前静态原型检查；交团队待检查 |
| Step 8 | 项目整理及 B ↔ C 技术核对准备 | 整理和清单已准备；待 C 回复、O 审核 |

## 6. 当前建模原则

- AI 只理解需求、补问和解释业务查询结果，不产生交通事实。
- AI 和普通表单最终进入同一业务查询逻辑；AI 故障可降级，查询服务故障不因改用表单而解决。
- No Applicable Scheme ≠ Query Failed；Data Uncertain 表示可信度问题，独立处理。
- Submission Unknown 必须先核查，不能立即当成明确失败重提。
- 用户反馈只是复核线索，不能直接修改交通数据；Maintainer 承担核实责任。
- 预计耗时不是实时到达保证；预约说明不是小程序内完成预约。
- 时间、资格、来源展示与暂停推荐执行需求基线；地图组合等未选方案继续由作者提出、SE-MAX-F 汇总决定。

## 7. 后续正式模型

正式 SRS 阶段可按课程要求和分析需要补充 UML Use Case Diagram、UML Activity Diagram、BPMN 或其他适合的模型；当前 Mermaid 流程保留为前期业务基线。不要求全部转换，也未创建这些模型的空目录。

收到 C 反馈后，按 [B ↔ C 文档的变更规则](../Ideate/B_C技术可行性交叉核对.md#13-变更处理)进行定向修订，先确认限制及影响，不直接大面积重画。