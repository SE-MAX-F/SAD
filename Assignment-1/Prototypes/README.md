# JiGo Prototypes

## 1. 目录用途

这里保存任务 B 页面信息架构的落地成果：**Low-Fidelity Wireframe** 与 **High-Fidelity UI Mockup**。HTML/CSS/JS/SVG 为可编辑源，PNG 为展示图片；它们是静态原型，不是已部署微信小程序。

**当前状态：现有源文件和图片属于创意展示阶段静态原型。** V1.5 的 AI 交互文字已确定，P02/P03 源文件及导出图由 ChengxianWu 按[SRS 交互分稿](../SRS/用例流程与界面.md)同步。下方页面集合描述已有文件，旧确认流程和历史测试不代表 V1.5 已实现。

```text
Prototypes/
├── README.md
├── low-fi/
│   ├── README.md
│   ├── index.html
│   ├── p01-query.html ～ p07-maintainer-review.html（七页）
│   └── assets/（wireframe.css、wireframe.js）
└── high-fi/
    ├── README.md
    ├── design-notes.md
    ├── src/（七页 HTML 与 assets/）
    ├── rendered/
    │   ├── mobile/
    │   ├── admin/
    │   ├── states/
    │   ├── traveller_showcase.png / .svg
    │   └── render-manifest.json、interaction-checks.json
    ├── final/
    │   ├── mobile/（五主图、三状态图、P04 全页）
    │   ├── admin/（P06、P07）
    │   ├── showcase/（PNG、SVG）
    │   └── render-manifest.json、interaction-checks.json、acceptance-report.json
    ├── tools/（build、server、render、verify）
    ├── .gitignore
    └── .tmp/（已有本地浏览器临时资料，Git 忽略，不作交付）
```

子目录保留阶段细节：[Low-Fi 说明](low-fi/README.md)、[High-Fi 说明](high-fi/README.md)、[设计说明](high-fi/design-notes.md)。本轮没有新增页面或重新设计视觉。

## 2. Low-Fi 与 High-Fi 的区别

| 层级 | 目的 | 主要文件 | 是否最终视觉 |
|---|---|---|---|
| Low-Fi | 验证页面职责、字段、状态、操作、导航及异常承载 | [index.html](low-fi/index.html)、P01～P07 HTML、共享 CSS/JS | 否；灰度 Wireframe，含仅供审核的状态选择工具 |
| High-Fi Source | 在相同范围内组织产品视觉，保留可编辑依据 | [src](high-fi/src/)、[tools](high-fi/tools/)、[design-notes](high-fi/design-notes.md) | 可编辑当前视觉基线 |
| High-Fi Rendered | Step 6 开发/检查阶段导出与记录 | [rendered](high-fi/rendered/) | 中间阶段，不能与最终图混用 |
| High-Fi Final | Step 7 收口后的展示图片与检查记录 | [final](high-fi/final/) | 当前 PPT 展示基线，仍待 C/O 团队审核 |

Low-Fi 与 High-Fi 是不同阶段产物，不是应删除的重复文件。Step 6 与 Step 7 的部分图片内容相同，但用途和记录不同，均保留。

## 3. 当前页面集合

| ID | 页面 | 用户 | 主要任务 |
|---|---|---|---|
| P01 | 查询首页 | Traveller | 普通条件查询、AI 入口及 AI 降级 |
| P02 | AI 条件解析与确认 | Traveller | 候选、补问、用户修改、确认及失败回退 |
| P03 | 方案比较 | Traveller | 共同查询结果、四维比较及不同查询状态 |
| P04 | 出行攻略 | Traveller | 乘车步骤、注意事项、地图与反馈入口 |
| P05 | 问题反馈 | Traveller | 描述、提交及结果未知核查 |
| P06 | Maintainer Dashboard | Maintainer | 定位新资料、变化/到期及反馈事项 |
| P07 | Maintainer Review / Edit | Maintainer | 原始依据、人工核实、资料编辑、检查与发布示意 |

维护端已确定为网页后台；桌面布局属于原型展示选择。详细页面/流程映射见 [流程与页面说明](../Ideate/流程与页面说明.md)。

## 4. Traveller 主展示页面

| 页面 | 最终 PNG | 用途 |
|---|---|---|
| P01 | [P01_query_home.png](high-fi/final/mobile/P01_query_home.png) | 普通查询与 AI 双入口 |
| P02 | [P02_ai_confirm.png](high-fi/final/mobile/P02_ai_confirm.png) | AI 补问与用户确认边界 |
| P03 | [P03_scheme_comparison.png](high-fi/final/mobile/P03_scheme_comparison.png) | 四项指标比较 |
| P04 | [P04_travel_guide.png](high-fi/final/mobile/P04_travel_guide.png) / [完整长图](high-fi/final/mobile/P04_travel_guide_full.png) | 攻略 Timeline、地图与反馈 |
| P05 | [P05_feedback.png](high-fi/final/mobile/P05_feedback.png) | 问题反馈 |

整体快速展示：[final/showcase/traveller_showcase.png](high-fi/final/showcase/traveller_showcase.png)。另保留同名 SVG 组合源。维护端图片见 [P06](high-fi/final/admin/P06_maintainer_dashboard.png)、[P07](high-fi/final/admin/P07_maintainer_review.png)。

手机主图/状态图 1170×2532；P04 全页 1170×2892；Admin 2880×1800；Showcase 3600×2100。Step 7 已逐张打开 12 张 PNG 并完成 42 项静态浏览器核对，记录见 [验收记录](high-fi/final/acceptance-report.json)。这些是原型检查，不是 C 技术验证、真实业务故障测试或 O 最终验收。

## 5. 关键状态原型

| 状态 | 最终图片 | 保留原因 |
|---|---|---|
| P03 Data Uncertain | [P03_data_uncertain.png](high-fi/final/mobile/P03_data_uncertain.png) | 可信度问题不能等同于查询失败或无适用方案；不确定候选不提供攻略入口 |
| P05 Submitted | [P05_feedback_submitted.png](high-fi/final/mobile/P05_feedback_submitted.png) | 已收到反馈，只交 Maintainer 核实，不自动修改交通事实 |
| P05 Submission Unknown | [P05_feedback_unknown.png](high-fi/final/mobile/P05_feedback_unknown.png) | 先核查状态，不能立即重提或当成明确失败 |

更多查询、AI、地图、反馈及维护状态由现有 URL 参数和 Low-Fi 审核工具承载，详见子目录 README。未知结果与失败分开，关键异常未删除。

## 6. Demo Data 声明

Hi-Fi 的耗时、费用、步行距离、换乘次数、示例乘车点、抽象路线组合、反馈事项及维护统计均为 **Synthetic Demo Data / 原型演示数据**。不是经过核实的真实交通事实，不可据此出行、购票、判断资格或预约。

所有页面与组合图保留演示标识，展示或传播时不得裁去。具体内容见 [design-notes](high-fi/design-notes.md) 与 [demo-data.json](high-fi/src/assets/demo-data.json)。AI 不生成这些数据作为真实查询结果；原型没有连接真实 AI/Query/Map/Feedback/Publish 服务。

## 7. 任务 B 页面工作进度

| 工作 | 当前状态 |
|---|---|
| 页面信息架构 | 已完成当前阶段设计 |
| Low-Fi | 已完成，保留原始职责与状态规格 |
| High-Fi | 已完成当前视觉基线 |
| 关键异常状态 | 已承载并保留 |
| Flow → IA → UI 一致性检查 | 已完成 Step 7 静态原型检查，交团队待检查 |
| 目录与成果导航 | 已完成 Step 8 整理 |
| B ↔ C 技术核对 | 清单已准备；待 C 回复、O 审核 |

## 8. 推荐查看顺序

第一次了解项目：

1. [Traveller Showcase](high-fi/final/showcase/traveller_showcase.png)：先看产品全貌。
2. [P03 方案比较](high-fi/final/mobile/P03_scheme_comparison.png)：看核心决策任务。
3. [P02 条件确认](high-fi/final/mobile/P02_ai_confirm.png)：看 AI 如何参与且不越权。
4. [B01 SVG](../Models/business-flows/rendered/B01_user_query_guide_flow.svg)：看完整用户流程。

需要核对完整设计时：先 [Low-Fi](low-fi/README.md) 的信息/状态规格，再 [High-Fi](high-fi/README.md) 的视觉及最终图片，最后对照 [流程说明](../Ideate/流程与页面说明.md) 和 [Models](../Models/README.md)。本地 HTTP 预览、截图和核对命令保留在 High-Fi README；本轮未重新导出图片。

## 9. 当前仍未确认的业务 / 技术问题

重点包括时间语义、必填与资格方式、排序及缺失值、Data Uncertain 展示/暂停政策、来源与核验信息、地图交接、AI 降级的信息保留、Feedback Unknown 核查与防重复、Maintainer 发布状态及明确失败恢复。

可直接交 C 填写的文档为 [B_C技术可行性交叉核对.md](../Ideate/B_C技术可行性交叉核对.md)。业务政策交 O 决策，交通资料交 A 核实；本轮未替任何角色作答。在 C 回复前不继续增加 UI、重设计流程或美化页面。
