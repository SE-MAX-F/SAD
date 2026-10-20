# JiGo Low-Fidelity Wireframes

阶段说明（2026-10-20）：本文件记录创意展示阶段原型及当时检查结果，P02 的固定确认操作不适用于当前 V1.5。当前规则见[负责人决定](../../SRS/设计取舍记录.md#1-ai-是否减少查询负担)；ChengxianWu 按[SRS 交互分稿](../../SRS/用例流程与界面.md)同步模型、页面源文件和预览，历史通过记录不计为本轮验收。

这是 Assignment 1 任务 B 的低保真 HTML 草图，用于 Idea Submission 的流程与页面审核。不是最终 UI，不是微信小程序正式实现，不是后端或真实业务服务。

所有交通信息均使用 mock / placeholder data，页面操作均为 **Mock interaction only**。没有调用 AI、查询、反馈、发布或地图 API，没有真实交通数据、真实预约或认证能力。用户在演示输入框填写的内容只用于本地页面间演示，不作为核实后的交通事实。

## 依据与范围

- [创意说明讨论稿](../../Ideate/创意说明_讨论稿.md)中的项目范围、核心功能及实现方向。
- [任务认领与验收](../../Ideate/任务认领与验收.md)的 B/C 验收。
- 最终流程：[B01](../../Models/business-flows/source/B01_user_query_guide_flow.mmd)、[B02](../../Models/business-flows/source/B02_ai_query_fallback_flow.mmd)、[B03](../../Models/business-flows/source/B03_feedback_submission_flow.mmd)、[B04](../../Models/business-flows/source/B04_maintainer_data_flow.mmd)。
- 当前 Codex 对话《任务 B 第四阶段：页面信息架构设计》。

原始项目文档优先于流程、页面信息架构及草图表达。本轮未发现必须改变页面集合的冲突。B04 明确失败后的恢复／重试分支仍未完全闭合，P07 保留 TBD，没有修改流程文件。

## 页面列表

| 文件 | 用户 | 任务 |
|---|---|---|
| [index.html](index.html) | 审核者 | 总览；不是产品首页 |
| [p01-query.html](p01-query.html) | Traveller | 普通条件查询、AI 入口及降级 |
| [p02-ai-confirm.html](p02-ai-confirm.html) | Traveller | 解析、补问、检查、修改与确认 |
| [p03-comparison.html](p03-comparison.html) | Traveller | 共同查询结果、比较与异常 |
| [p04-guide.html](p04-guide.html) | Traveller | 攻略、外部地图占位及反馈入口 |
| [p05-feedback.html](p05-feedback.html) | Traveller | 反馈提交及未知结果核查 |
| [p06-maintainer-dashboard.html](p06-maintainer-dashboard.html) | Maintainer | 找到维护事项 |
| [p07-maintainer-review.html](p07-maintainer-review.html) | Maintainer | 来源核实、结构化编辑、检查与发布示意 |
| [assets/wireframe.css](assets/wireframe.css) | 共享 | 灰度线框；Traveller 容器最大宽度 414px |
| [assets/wireframe.js](assets/wireframe.js) | 共享 | 状态切换、本地导航和少量模拟交互 |

Maintainer wireframe uses a desktop layout only for clearer demonstration; final maintenance terminal is TBD.

## 如何打开

双击 `index.html`，或使用已有静态文件预览能力打开。不需要安装依赖、构建工程或启动后端。使用 HTML/CSS/原生 JavaScript，不引入工程框架。

每页顶部展开 **Wireframe State Demo（仅审核）**，选择对应状态。也可以使用 `?state=...`，例如 `p05-feedback.html?state=unknown`。查询参数只传递本地演示上下文，不使用数据库、账户或持久化工单系统；URL 保留演示输入不代表最终产品的数据保留方式。

**State selector is for wireframe review only.** 不是产品提供的“选择错误状态”功能。审核工具与产品操作区域分开；模拟核查结果必须由审核者选择，不宣称真实接口已经完成。

## 推荐审核路径

1. 普通查询：P01 → 查询方案 → P03 → 方案 A/B 攻略 → P04 → 报告问题 → P05 → 提交反馈 → 返回 P04。
2. AI 查询：P01 → P02 → 检查候选 → 修改／补问 → 勾选确认 → P03。修改候选后需重新确认。
3. AI 降级：P02 选择 AI Service Unavailable → 转普通表单 → P01。仅保留原始输入和已确认信息；未确认候选不自动作为确认值带入。
4. 查询异常：P03 切换 Query Failed、No Applicable Scheme、Data Uncertain、Results + Data Uncertain；核对含义和后续操作。
5. 地图降级：P04 查看目标不明、交接失败和结果未知；攻略文字始终保留。地图操作只展示 External Map Placeholder，不打开真实网站。
6. 反馈未知：P05 切换 Unknown → 核查提交状态 → 在审核区选择仍未知／确认已保存／确认未保存。只有确认未保存后才出现提交／重试。
7. 维护：P06 → 新资料／待核实／反馈／已有方案／变化资料 → P07 → 返回 P06。
8. 发布示意：P07 人工核实四项 → 检查 → 发布／更新 → 在审核区模拟核查结果。返回编辑仅改变演示视图，恢复／重试规则仍为 TBD。

## State Demo 覆盖

| 页面 | 状态 |
|---|---|
| P01 | Normal、Missing / Ambiguous Condition、Out of Scope、AI Fallback Data Returned |
| P02 | AI Parsing、Parsed Conditions Ready、Need Clarification、AI Parse Failed、AI Service Unavailable |
| P03 | Query Running、Results Available、No Applicable Scheme、Query Failed、Data Uncertain、Results + Data Uncertain |
| P04 | Normal、Map Handoff In Progress、Map Target Unclear、Map Handoff Failed、Map Result Unknown |
| P05 | Normal、Submitting、Submitted、Submission Failed、Submission Unknown、Checking Status、Still Unknown |
| P06 | Normal、No Pending Items、Loading、Load Failed；Pending Review 在反馈事项区 |
| P07 | New Material、Editing Existing、Needs Review、Check Failed、Waiting For Evidence、Publish Checking、Publish Success、Publish Result Unknown、Publish Failed（恢复策略 TBD） |

Pending Review 表示反馈等待处理；Needs Review 表示资料待核实【设计建议】。Published、Suspended 是候选维护状态，不是已审定的数据库枚举。不确定候选区只预留位置，不决定它是否参与比较或进入攻略。

## 保留的 TBD

- O；A 提供依据：时间条件语义、字段必填、具体覆盖地点。
- A/O/C：硬条件与偏好、行李和步行字段、比较口径。
- O/C：资格声明还是验证、维护权限、不确定资料展示及暂停／恢复政策。
- O：排序、缺失值比较、来源／核验／有效期／版本机制及首版展示。
- C：AI、地图、上下文保留、反馈核查与防重复、保存／发布结果确认能力。
- B/C 提建议，O 审定：发布明确失败后的恢复／重试策略。
- O/C：用户能否查看反馈处理结果；本草图未新增反馈历史、消息或账户页面。

## 边界与后续交付

本轮使用 AI 生成草图并执行静态文件、状态引用、本地链接及隔离 JavaScript 交互模拟检查。现成浏览器安全策略拒绝 `file://` 本地页面访问，未绕过限制，**未执行真实浏览器视觉检查**。因此移动端溢出、按钮重叠及实际浏览器兼容性仍需人工打开确认；静态及模拟检查不替代真实 UI 或业务故障测试。

普通表单与 AI 确认共用模拟查询入口；AI 不生成交通事实。预计耗时不是实时到达保证，展示预约要求不是完成预约。反馈只交维护者核实，发布动作不会实际改写任何数据。

本目录继续用于保存原型源文件、必要截图和界面说明。原目录说明涉及 SRS 阶段至少 4 个界面及简要说明；本套为当前 Idea Submission 草图，不能替代该阶段的进一步确认与验收。

未新增登录、支付、预约、实时车辆、历史、收藏、社区等功能。未安装依赖，未改变正式技术栈。本轮仅在 `Assignment-1/Prototypes/` 内交付，未改写 PROJECT_CONTEXT 或 AI-Usage；AI 辅助生成与本次检查结果由本目录说明和 Codex 完成报告记录，团队人工业务审核仍待完成。
