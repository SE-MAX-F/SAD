# 公告提取接口样例

维护页联调使用以下两份人工核对的预期响应。公告原文逐字引用[作业 2《反馈与发布设计》第 5.5 节前两例](../../../../../Assignment-2/反馈与发布设计.md#55-公告草稿正常缺项与冲突样例)。两份原文均为合成公告，样例可用于核对后续模型的实际输出。

| 样例 | 响应状态 | 维护页验收 |
| --- | --- | --- |
| [正常公告](samples/normal.json) | `ready` | 显示各候选值和对应原句。乘车资格显示「持有效校园卡的在校学生」，预约显示「无需预约」。 |
| [缺少乘车资格](samples/missing-eligibility.json) | `partial` | 保留其他候选，预约仍显示「无需预约」。按 `missing_fields` 显示乘车资格缺项，文案取 `field_issues` 中的「原文未提及」。草稿可保存。本例无其他资格依据，草稿检查提示「缺少乘车资格依据」，补充来源并核实后才能发布。 |

## 页面接入

1. 用 `source_snapshot.paragraphs` 渲染原文，按 `response.fields` 显示候选值。点击依据时，用从 1 开始的 `evidence_paragraph` 定位段落，高亮该段中的 `evidence_quote`。
2. 用 `request.path` 和 `request.body` 对照[公告提取接口约定](../../../../../Assignment-2/Interfaces/服务接口与恢复约定.md#11-公告字段提取)。本地模拟时直接把 `response` 用作接口响应体。按草稿、修订、来源快照和操作标识核对响应归属。
3. 日期使用 `YYYY-MM-DD`，起止日期均包含。运行日 `daily` 表示每天运行，`weekdays` 表示周一至周五运行。班次时间使用 24 小时制，`fare_fen` 以分为单位。来源元数据中的 `published_at` 留空，正文给出的日期用于适用期。

## 接入实际接口

在 `server` 下运行 `node maintenance/preview.js`，打开本机维护页并点击「AI 提取候选」。预览按页面当前的草稿修订号和来源快照读取原文，调用根目录 `.env.ai.local` 配置的 DeepSeek。离线演练使用 `JIGO_MAINTENANCE_EXTRACTION=sample`，由同一接口返回演示候选。

共用维护入口使用 [createExtractionHandler](extract.js)，在维护权限中间件之后挂载。传入 `readExtractionSource(draftId)`，从维护模块读取当前 `draft_revision`、`source_snapshot_id` 和 `paragraphs`。接口核对请求及返回对应的草稿修订，模型失败时回传可重试状态。公告候选继续由维护者核对后进入草稿保存与检查。
