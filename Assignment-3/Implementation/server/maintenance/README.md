# 维护后台与反馈核对

在仓库根目录使用 Node.js 22 和 Python 3.13 启动本机预览。发布和查询共用同一个 SQLite 文件，草稿保存后继续使用原公开班次，确认发布后新查询读取新版。

```powershell
cd Assignment-3/Implementation/server
npm ci
node maintenance/preview.js
```

打开[班次改时与发布](http://127.0.0.1:3001/maintenance/?draft=publish-demo)。左栏显示公告原文与当前公开班次，中栏提取候选、定位原句并核对草稿，右栏保存、检查、确认发布和查询验证。服务首次启动时初始化演示公开资料，随后保留草稿、检查和发布记录。

在页头的「字号」选择标准、大字或特大。公告核对和反馈工作台在同一浏览器中使用同一设置。发布确认并排显示原班次及草稿的发车时间，反馈核对页显示用户当时看到的发车时间和当前公开版本状态。

数据默认写入 `tmp/a3-maintenance-drafts/drafts.sqlite`。用 `JIGO_MAINTENANCE_DB` 指定一个新的 `.sqlite` 文件即可从原班次开始新一轮演示。使用 `JIGO_MAINTENANCE_PORT` 调整端口。

公告提取默认使用仓库根目录 `.env.ai.local` 配置的 DeepSeek。离线演练时，在启动前将 `JIGO_MAINTENANCE_EXTRACTION` 设为 `sample`，页面标为「演示样例模式」，接口仍会校验修订、公告来源和原文依据。见[公告提取接口样例](extractions/README.md)。

## 演示发布前后的查询

1. 在「班次改时与发布」点「按同一条件查询」。算例固定为 12 月 4 日 16:26 从嘉定校区出发，16:30 定班车未进入可选方案。
2. 点「AI 提取候选」，核对公告里的 **16:40 发车、预计 17:35 到站**，对这两个字段分别点「采用公告候选」。填写变更摘要，勾选人工核对，保存草稿并检查资料。一般提醒会说明公告预计到站时间与按原班次 55 分钟推算的结果一致，并保留行李限制提醒。到达时刻与推算结果冲突时，检查不通过。
3. 检查通过后点「预览发布影响」。同一学生从嘉定校区出发，步行 6 分钟，16:32 到上车点。草稿中的 16:40 定班车新增为可选方案，方案数从 2 条增至 3 条。最早到校时间从 18:20 提前到 17:40，最快方案票价仍为 5 元。展开各路线查看乘车步骤，点「返回核对」关闭预览。编辑后须重新保存和检查。
4. 发布前点「按同一条件查询 → 查看本次完整方案」，公开版仍只有教师班车和北安跨线。只演示试算时，到此即可结束。
5. 发布时点「查看发布确认 → 确认发布」。再次点「按同一条件查询 → 查看本次完整方案」，核对新增的直达定班车与试算一致。16:40 发车，17:35 到站，步行 5 分钟后于 17:40 到达四平路校区。点字段下方「定位原文」仍可在左栏高亮原句。

[正常公告](http://127.0.0.1:3001/maintenance/?draft=normal)和[缺乘车资格](http://127.0.0.1:3001/maintenance/?draft=missing-eligibility)保留作业 2 的检查样例。缺资格样例可保存，检查时指出「缺少乘车资格依据」。两例使用 2026 年 11 月 18 日检查适用期。

## 接入共用服务

`drafts.js` 导出 `createDraftRouter`。在 Express 服务上挂载到 `/api/v1/admin`，传入 SQLite 连接、维护权限中间件 `authorizeMaintenance`、公开资料读取函数 `readDraftBase` 和发布适配器 `runPublish`。本机预览只接受回环地址请求，采用合成公告和演示班次。

`web-router.js` 导出 `createMaintenanceWebRouter`，挂载到 `/maintenance` 后提供核对页和作业 2 原型的共享样式。

- `GET /api/v1/admin/drafts/{draft_id}` 读取公开版、草稿和当前修订的检查结果。首次编辑返回初始内容，草稿修订值为 `0`。
- `PUT /api/v1/admin/drafts/{draft_id}` 提交 `base_version_id`、`draft_revision`、`departure_time` 和 `change_summary`，并可附 `review` 保存核对字段、原文依据和人工确认状态。成功后返回新修订和字段提示，旧修订或旧公开版本返回 HTTP 409。
- `POST /api/v1/admin/drafts/{draft_id}/checks` 提交当前已保存草稿的 `base_version_id` 和 `draft_revision`。服务端从 SQLite 读取草稿并保存检查结果，按关键问题和一般提醒返回。重新保存后按新修订检查。旧版草稿可继续按原接口读取和保存。
- `POST /api/v1/admin/drafts/{draft_id}/impact` 使用通过检查的 `base_version_id` 和 `draft_revision`。后台读取演示条件，返回当前公开方案 `before` 和内存试算方案 `after`。两组按 `plan_id` 配对。试算不写入公开库，不生成用户查询凭据。版本、修订或检查已变化时返回 HTTP 409，须重新读取并检查。
- `POST /api/v1/admin/drafts/{draft_id}/extractions` 使用当前修订和公告快照提取字段。结果回传候选值与原句，由维护者选择采用。
- `POST /api/v1/admin/drafts/{draft_id}/publications` 使用已通过检查的草稿修订、原公开版本和 `operation_key`。同一操作重复到达时返回原记录。响应中断后，从读取草稿接口核查同次操作保存的结果。

部署入口的维护会话按共用服务约定接入。[维护接口约定](../../../../Assignment-2/Interfaces/服务接口与恢复约定.md#6-维护权限操作标识与恢复) · [草稿与发布设计](../../../../Assignment-2/反馈与发布设计.md#41-草稿与检查记录)

## 本地验证

从 `Assignment-3/Implementation/server` 运行 `node --test maintenance/drafts.test.js`。检查覆盖修订冲突、缺资格、未知票价、旧草稿兼容，以及提取、保存、发布、发布响应中断后核查与查询读取新版。

## 反馈工作台

从[提交反馈预览](http://127.0.0.1:3001/maintenance/feedback-demo.html)打开实际查询生成的演示攻略，选择问题并填写描述。提交后打开[反馈工作台](http://127.0.0.1:3001/maintenance/feedback.html)。核对页并排显示用户原查看版本、当前公开版本和核验结果。核验者可保存待补充依据、待资料更新或已处理的结论。已有公开新版解决问题时，核对后关联已有版本。

演示可先打开 16:30 班次的攻略，在另一个标签页发布 16:40 新版，再从原攻略提交反馈。后台的原查看版本仍为 `V-JD-SP-SHUTTLE-1`。背后保存的是本次乘车段、班次、原资料版本和来源标题，便于定位问题。

维护预览的反馈与公开版本存入同一 SQLite 文件。和普通 Express 联调时，维护预览设置 `JIGO_MAINTENANCE_DB`，普通 Express 设置 `JISHICHUFA_PLAN_DATA`，两者指向同一个 `.sqlite` 文件。普通 Express 的反馈库默认沿用这个文件。已设置 `JIGO_FEEDBACK_DB` 或 `JIGO_MAINTENANCE_DB` 时，也将它们指向同一文件。预览的工作台使用本机权限检查，部署后由维护会话授权。

### 小程序反馈对接

小程序从当前攻略取得 `result_id`、`itinerary_id` 和实际乘车步骤的 `step_index`，保留用户原来看到的 `plan_id` 与 `viewed_version_id`。

| 操作 | 请求与凭据 | 返回及页面动作 |
| --- | --- | --- |
| 建立提交上下文 | `POST /api/v1/feedback-submissions`，正文传 `result_id`、`itinerary_id`。整个方案省略 `step_index`，单段反馈传该乘车步骤在 `steps` 中的下标。用查询的 `result_access.token` 作为 Bearer 凭据 | 取得 `submission_key` 和 `submission_access.token`，在反馈页保留两者。后台按范围显示原查看版本的全部乘车段或所选段 |
| 保存正文 | `POST /api/v1/feedback`，正文传 `submission_key`、`plan_id`、`viewed_version_id`、`issue_type`、`description`，用 `submission_access.token` 作为 Bearer 凭据 | `saved` 返回 `feedback_id`；`failed` 表示明确未保存。响应中断时保留输入和原凭据，进入核查 |
| 核查原提交 | `GET /api/v1/feedback-submissions/{submission_key}`，用同一提交凭据 | `saved` 返回原反馈编号，小程序显示“已收到反馈”。`pending` 或无法取得结果时继续保留原提交，`failed` 后可修改并重试 |
| 明确失败后重试 | `POST /api/v1/feedback-submissions`，正文只传 `previous_submission_key`，用原提交凭据 | 取得新键和新凭据，原查看版本沿用此前记录 |

问题类型使用 `schedule`（班次）、`fare`（费用）、`reservation`（预约）、`boarding_point`（乘车点）或 `other`（其他）。描述须非空且最多 500 字。同次保存重复到达时返回原结果，核查接口只返回保存状态和反馈编号。

### 反馈检查

从 `Assignment-3/Implementation/server` 运行 `node --test feedback/feedback.test.js`。检查覆盖旧版本关联、重复提交去重、重开服务后核查、凭据隔离、明确失败后重试和后台核验。浏览器演示在正文实际保存后中断响应，随后从 P05 核查到原编号，P06 表中只有一笔反馈。
