# S3C 正式接口与首轮集成

2026-12-11 · ChengxianWu

| 交付 | 结论 | 已执行和剩余步骤 |
| --- | --- | --- |
| S3C 真实 AI 查询 | BLOCKED | 正式解析默认启用，续轮和单次查询由模块测试覆盖。完整需求和缺时刻样例实发 HTTP 502，恢复为手动表单。待 Jambity11 提供授权联调地址或由本人配置被忽略的 `.env.ai.local`，再复测真实模型的直查、补问和解释。 |
| S6A 反馈与版本闭环 | PARTIAL | 微信模拟器实测 P04 → P05 保存成功，维护后台 HTTP 读到同一反馈和原查看版本。页面模块经真实 HTTP 验证丢响应后的同次核查。维护者发布新版及微信端旧攻略变化、重查的联合操作 PENDING。 |
| S4 正式课表 | PARTIAL | 官方导入和双课转换已通过独立 HTTP。小程序现有合成课次仍可用，正式转换页面接入 PENDING。 |
| S5 诊断及攻略追问 | PARTIAL | 正式攻略详情已接入，模拟器证实学生乘教师班车需要预约。模板追问独立 HTTP 返回 200。诊断、确认采纳及攻略追问的页面交互 PENDING。 |
| S6B 真机准备 | PENDING | 游客项目可以运行模拟器。正式项目的账号角色、预览权限和手机可达后端未完成验证。 |

## 同步与运行

- `feat/a3-miniprogram-s3` 与 `origin/main` 均为 `dbb2087`。分支相对主线为 0/0，暂存区为空。工作区保留 S3A/S3B 修改及原验收证据。本轮活动限于小程序和本报告目录。
- 33147 使用默认 normal，33148 使用 `demo-route.json`，33149 使用同一演示 JSON 和单独反馈库。33150 维护预览以 sample 模式初始化 `tmp/jigo-a3/s3c-test/shared-preview.sqlite`。33151 正式 Express 通过 `JISHICHUFA_PLAN_DATA` 使用同一文件，反馈库随查询资料路径选用该 SQLite。均为回环地址及项目测试数据库。
- Node 22.23.5、npm 10.9.9、Python 3.13.17。正式模型配置走仓库根目录的 `.env.ai.local` 或服务进程环境，本次启动未取得授权凭据。共享小程序配置恢复为 API、`http://127.0.0.1:3000`、15000 ms。AppID 使用游客配置，私有配置继续由 Git 忽略。

## 实际接口

下列路径均带 `/api/v1`。后续响应按任务、请求修订、操作标识以及当前结果检查。

| 功能 | 请求与凭据 | 返回及前端动作 |
| --- | --- | --- |
| 解析和补问 | `POST /ai/parse`，`query_id`、`request_revision`、`parse_operation_id`、`text`、`known_conditions`、`condition_origins`。续轮保留任务 ID，更新修订和操作 ID，并发送 `pending_question`。 | `query_ready` 带 `query_request`，由前端调用一次普通查询。当前 Express 的解析路由只生成条件。`needs_input` 使用 `clarification` 和 `form_conditions`，课表锁定时保留原条件并引导到表单。`out_of_scope`、`unsupported_condition`、502 和 504 保留手动入口。 |
| 普通查询 | `POST /queries`，`query_id`、`request_revision`、`conditions`、`interaction_context`。 | `overall_state`、`result_id`、`ranking`、`candidate_outcomes`。可选方案回传 `result_access.token` 和到期时间。 |
| 解释 | `POST /results/{result_id}/explanations`，结果 Bearer，正文含查询 ID、修订、`itinerary_id`、`explanation_operation_id`。 | P03 先显示行程，再异步请求首条方案解释，校验关联后展示方案和版本。502 的 `explanation.state=failed` 时保留方案及攻略。 |
| 课表 | `POST /timetables/imports` 提交规范化 `courses`。从导入响应取得各 `course_session_id`，再以课表 Bearer 调用 `POST /timetables/{timetable_id}/conditions`，提交查询关联、已知条件及目标和可选前课 ID。 | 导入 201，转换 200；`query_ready` 带 `query_request`，`needs_input` 带字段问题。过期 410，凭据无效 403。双课实测嘉定 A101 → 四平路 3102，09:40–14:00，`earliest`，起终点均是校区级精度。 |
| 诊断和试算 | 普通 `POST /queries` 处理诊断和试算。采纳时送新查询关联、匹配的调整条件和 `adjustment_selection`，关联原结果与受阻候选。 | 查询回传候选诊断、`adjustment_options`、`adjustment_issues`。过期或条件不一致由服务拒绝。小程序待接入明确采纳和重新计算。 |
| 攻略和追问 | 结果 Bearer。 `GET /results/{result_id}/guides?itinerary_id=…&step_index=…`，以及 `POST /results/{result_id}/guide-answers`，正文含查询关联、攻略操作 ID、行程、步骤和问题。 | `needs_selection` 提供乘车段列表，详情提供上车点、预约、来源及缺项。正式攻略详情已接入；追问当前服务按实际乘车段给模板回答。 |
| 反馈 | 结果 Bearer 建立 `POST /feedback-submissions`，正文含结果、行程和步骤。用返回提交凭据调用 `POST /feedback` 和 `GET /feedback-submissions/{submission_key}`。 | 保存正文含提交键、方案、原查看版本、类型、描述。`saved` 保留反馈编号；响应丢失时保留原键核查；只有 `failed` 后使用 `previous_submission_key` 建立重试。当前恢复数据在小程序进程内保存。 |
| 版本与发布 | `GET /plans/{plan_id}/versions/{version_id}/status`。维护后台使用独立管理端入口和共享 SQLite。 | 比较查看版本、当前公开版和可用性。P04 保持同次原攻略，提供重新查询入口。公开查询读取当前发布版本，维护操作由维护者确认。 |

## 实测与协作

- 小程序 Node **29/29**，含原 27 项、正式补问续轮合约和真实 HTTP 同次反馈核查。Python 原 **92/92**，另通过查询契约 **30/30** 和模型输出校验 **7/7**。服务反馈和维护草稿测试 **7/7**。
- Jambity11 的完整句「2026年11月6日上午9点40分从嘉定校区出发去四平路校区，我是学生，下午两点之前到。」和补问句「明天从嘉定校区去四平路校区」已发到 33151。两条本地返回 `PARSE_UNAVAILABLE`。正式入口的模拟器截图显示一条 parse 502，保留输入和手动入口。续轮模块测试传回原任务 ID、已生效日期和被询问字段，回答后发出一个普通查询。 [本地请求响应](express-s3c-ai.json) · [组员模型记录](../../Jambity11/user-ai-http-run.json) · [模拟器失败证据](devtools-evidence/S3C-DT-01-parse-502.jpg)
- Shalom0919 的双课条件在 33151 的模拟器进入 P03，耗时排序为教师班车 11:00、北安跨线 11:31、学生直达定班车 13:15。教师班车 `JD-SP-JS-1000`，上车点 F 楼南侧，查看版本 `V-JD-SP-TEACHER-1`。已通过正式详情取得学生预约要求及渠道。 [方案](devtools-evidence/S3C-DT-05-plans.jpg) · [攻略](devtools-evidence/S3C-DT-05-guide.jpg)
- SE-MAX-F 的接口实测建立提交 201、保存 200，模拟器显示反馈编号 `F-4ef44aba-f60a-4aaa-97c4-77079f6cee78`。33150 维护接口读到相同编号、`P-JD-SP-TEACHER`、原版 `V-JD-SP-TEACHER-1`，审核状态 `pending`。丢响应测试单独在真实库模拟客户端超时，并用原提交键核查到 `saved` 及同一编号。团队联合演示使用定班车发布样例，保留旧攻略，经维护者确认后验证 16:30 → 16:40 和旧攻略版本提示。 [反馈界面](devtools-evidence/S6A-DT-06-feedback-saved.jpg) · [发布样例](../../../Implementation/query-design/data/expected/04-publish-version-update.json)
- 上一轮 S3B 截图保留。实测开启入口、DT-01 至 DT-04、双课查询、费用分组、三条攻略和时间冲突。DT-05a 的已填 12:30、DT-05b 的预填钟点变体和 RF-01 手动补齐 14:00 的完整模拟器用例保留 PENDING。S3C 正式 AI 解释、发布前后、旧攻略变更和真机截图沿用上述状态。

## 真机和 PR

1. 由小程序管理员登录微信公众平台，在成员管理中为需要改代码、预览或上传的组员添加项目开发成员。仅扫码体验的组员添加体验成员。选用正式 AppID 后在开发者工具核实当前账号的预览和上传权限，再从版本管理设置体验版。 [成员角色与体验版流程](https://developer.cloud.tencent.com/article/2768425?from=15425&frompage=seopage)
2. 通过团队授权的 HTTPS 测试域名访问独立联调库，在小程序后台配置请求合法域名。手机端使用该测试地址，核对定位授权、地图入口、查询和反馈。组员各自扫码验收。
3. PR 标题 `feat(a3): 接入小程序正式解析、攻略版本核查和反馈`。正文包含正式解析与合成回归入口、首方案解释、原版本反馈、同次核查、模拟器证据及模型和发布联调状态。范围为小程序和个人报告。当前分支已同步主线，本轮无合入操作。待人工确认交付内容后，候选范围可用 `git add -- Assignment-3/Implementation/miniprogram Assignment-3/Reports/ChengxianWu/a3-s3` 暂存，复查后使用上述标题提交。
