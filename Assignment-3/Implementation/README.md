# 软件实现

## 结论

本目录是“济时出发”软件代码的统一维护位置。

## 做法与步骤

按小程序用户端、网页后台、服务端和测试组织代码。设计阶段围绕代表性查询、AI 条件解析和微信关键能力开展限时试验，支撑[作业 2](../../Assignment-2/README.md)的设计决策；后续按 SRS 开发计划接通查询、交互恢复和资料维护。

## 本地启动后端

后端使用 Node.js `22.23.5`。运行 Python 脚本时使用 Python `3.13.x`，与 GitHub CI 一致。

从仓库根目录运行以下命令启动后端。

```powershell
cd Assignment-3/Implementation/server
node -v
npm ci
npm run dev
```

在浏览器打开 `http://127.0.0.1:3000/` 查看服务状态。页面自动检查 `/health`，收到 HTTP 200 和 `{"status":"ok"}` 时显示「服务运行正常」。点击「查看健康检查（JSON）」可打开原始响应。按 `Ctrl+C` 停止。

默认监听本机 `127.0.0.1:3000`。端口被占用时，在启动终端执行 `$env:PORT = '3001'` 后重新启动，改用 `http://127.0.0.1:3001/` 查看状态页。执行 `Remove-Item Env:PORT` 可恢复默认端口。

## 查询分流与复测

首页三个入口共用查询流程。嘉定校区到上海虹桥火车站、嘉定校区到四平路校区由 `POST /api/v1/queries` 计算并展示「方案比较」。可用周五 09:30、学生身份复测，检查虹桥方向的嘉定 DZ1 和地铁短驳，以及四平方向的定班车、教师班车和北安跨线。旧接口仅返回 `out_of_scope` 时，自动改用高德公交／地铁与同济校车接驳的分组结果。嘉定与四平互查时，旧版已算出的教师班车、定班车直接显示。原有方案缺少某种车型时，按维护端班次与高德首末段补查，在原页的「同济校车接驳」区显示可乘方案。分组结果里的校车使用同样的卡片。已收录路线上无匹配、需补身份或服务失败时，按各自结果状态提示。

## 高德与校车接驳联调

1. 在高德开放平台创建应用，添加 **Web 服务** Key。
2. 在仓库根目录创建 `.env.amap.local`，填写下面的一行。此文件由 Git 忽略。团队的既有 `AMAP_WEB_SERVICE_KEY` 配置也可继续使用；部署可通过服务端环境变量设置 `AMAP_WEB_KEY`。
3. 从仓库根目录进入 `Assignment-3/Implementation/server`，首次运行执行 `npm ci`，然后执行 `npm run dev`。修改 Key 后重启普通后端。
4. 微信开发者工具使用本项目的小程序目录，在首页点「手动填写」。先点选起终点的校区，或搜索地名和地址并选择匹配地点，然后点「查询方案」。出发时间默认由服务端取上海当前时间，可改为指定日期和时间。地点关键词及所选地点的算路请求由服务端发往高德。选择校区时，首末段以校区参考点为准。

```dotenv
AMAP_WEB_KEY=填写高德Web服务Key
```

验证上下两组结果时，可选旧资料未收录的「四平路校区 → 嘉定校区」，或从嘉定校区出发，搜索并确认「五角场地铁站」。选工作日上午发车前的时间并选「学生」。可按以下规则核对。

- 公交／地铁组使用高德返回的路线、耗时、步行和费用。校车组从维护数据库读取班次及车型规则。首段按查询出发时间、末段按预计下车时间，各自查询步行和公交／地铁，选择耗时更短的可用路线。同耗时优先步行，一种方式无结果或失败时采用另一种可用方式。
- 已知上下车点坐标的线路可参与接驳，联调覆盖嘉定与四平路的定班车、教师班车往返。返程基线首次载入时补到维护库，已有同方向同车型安排保留。坐满发车班次继续在时刻表展示。
- 目前候车计算留 2 分钟上车余量，车程按维护时长范围的上限估算。教师班车的学生方案显示预约条件，按实际预约结果乘车。
- 校车接驳卡把首段接驳、候车、校车车程和末段接驳都计入全程用时，另在发车时间旁列出校车车程。「嘉定校区 → 五角场地铁站」可用于核对末段公交／地铁衔接和用时明细。
- 校车接驳和补查方案都返回 `reservation_state`。服务端按已发布的预约规则和乘车身份计算，`required` 显示「需提前预约」，`not_required` 显示「免预约」。状态为 `unspecified` 或字段缺失时不显示标签。攻略保留 `reservation` 中的转诊、候补和刷卡说明。
- 其中一组查询失败时，另一组的结果仍能查看；高德无可用步行或公交数据时，受影响的接驳不以演示步行值继续计算。首页的「AI 一句话查询」「手动填写」和「从课表查询」共用上述查询分流。AI 负责查询前的条件提取和必要补问，课表提供出发下限和到达期限。

新版通过 `GET /api/v1/journey-places?q=关键词` 搜索上海地点，提交查询时使用 `POST /api/v1/journey-comparison`。提交起终点的 GCJ-02 地点对象、`departure_mode`（`now` 或 `scheduled`）、指定模式下的 `departure_at`、可选的 `latest_arrival_at` 及 `identity_category`、可选的 `preferences`。响应包含本次出发时间与两个结果组，各自返回方案和查询状态。两校区原结果页补查时可传 `shuttle_only: true`，并在 `shuttle_types` 指定待补查的 `fixed_shuttle` 或 `teacher_shuttle`，此时只返回校车组。校车方案的 `shuttle_timing` 分别记录首段接驳、候车、乘车及末段接驳秒数。卡片显示班车发车、预计到达目的地和乘车时长，攻略显示各段耗时。排序和预计到达沿用全程 `duration_s`，包含候车。原 `/api/v1/queries` 优先计算已收录路线，同时服务合成样例与原版攻略。

## 普通查询联调

后端启动后，在仓库根目录的另一个 PowerShell 终端运行以下命令。确保启动后端的终端可执行 `python`。

```powershell
$querySample = 'Assignment-3/Implementation/query-design/samples/normal/query-request.json'
curl.exe -sS -H 'Content-Type: application/json' --data-binary "@$querySample" http://127.0.0.1:3000/api/v1/queries
```

使用 [normal 合成样例](query-design/samples/normal/README.md) 时，预期 `overall_state` 为 `results`，到达时刻为 19:25，耗时 95 分钟，换乘一次。响应回传请求的 `query_id`、`request_revision`，并为每次处理生成独立的 `result_id`。响应还包含方案版本、行程步骤、排序和来源，可供小程序查询页和结果页联调。

Express 通过 UTF-8 JSON 调用 [Python 查询入口](query-design/README.md#命令行调用入口run_querypy)。`JISHICHUFA_PLAN_DATA` 指定的文件优先。未指定时，服务读取维护后台在 `JIGO_MAINTENANCE_DB` 或默认路径 `local-data/maintenance.sqlite` 初始化的当前公开版本，跳过未发布草稿。尚未初始化公开库时，行程查询沿用 `normal` 样例。固定样例复测可显式指定 `query-design/samples/normal/plan-data.json` 或 [demo-route.json](query-design/data/README.md) 的绝对路径。外层请求格式错误返回 HTTP 400。缺字段、无匹配和查询服务失败通过 `overall_state` 表达，资料读取或计算失败时保留查询关联并提供重试动作。

后台联调请按[公告提取、试算和发布步骤](server/maintenance/README.md#复现一次公告调整)启动两个服务。小程序刷新「班车时刻表」或重新查询即可读取新版本。

## 课表与诊断试算联调

以演示线路启动 Express。在 `server` 目录执行以下命令。

```powershell
$env:JISHICHUFA_PLAN_DATA = (Resolve-Path '../query-design/data/demo-route.json').Path
npm run dev
```

从仓库根目录的另一个 PowerShell 终端运行。样例日期固定，用于复现离线演示。

```powershell
$url = 'http://127.0.0.1:3000/api/v1'
$sample = Get-Content -Raw -Encoding UTF8 'Assignment-3/Implementation/timetable-mapping/samples/cross-campus/courses.json' | ConvertFrom-Json
$payload = @{ courses = $sample.imported_courses } | ConvertTo-Json -Depth 8
$imported = Invoke-RestMethod -Method Post -Uri "$url/timetables/imports" -ContentType 'application/json; charset=utf-8' -Body $payload
$selection = @{
  query_id = 'Q-DEMO-TIMETABLE'
  request_revision = 1
  previous_course_session_id = $imported.courses[0].course_session_id
  target_course_session_id = $imported.courses[1].course_session_id
  known_conditions = @{ identity_category = 'student'; preferences = @('duration_s') }
} | ConvertTo-Json -Depth 8
$headers = @{ Authorization = "Bearer $($imported.timetable_access.token)" }
$conditions = Invoke-RestMethod -Method Post -Uri "$url/timetables/$($imported.timetable_id)/conditions" -Headers $headers -ContentType 'application/json; charset=utf-8' -Body $selection
$result = Invoke-RestMethod -Method Post -Uri "$url/queries" -ContentType 'application/json; charset=utf-8' -Body ($conditions.query_request | ConvertTo-Json -Depth 12)
$result.ranking
```

核对最早 09:40 离开嘉定、最晚 14:00 到达四平路，排序依次为教师班车、北安跨线和定班车。选一门课且出发时刻缺失时，按 `clarification` 提示补填。校区级定位保留教室字段及地点精度。 [预期结果](query-design/data/expected/01-timetable-cross-campus.json)

含最晚到达条件的查询返回 `adjustment_options` 和 `adjustment_issues`。页面仅将 `adjustment_options` 引用的候选展示为可采纳。确认时仍调用 `POST /api/v1/queries`，用新查询 ID 和递增修订提交该候选的 `adjusted_conditions`，外加 `adjustment_selection` 中的原结果 ID 和候选 ID。历史算例可核对诊断依据与过时提示，现场演示采纳时使用仍未过去的出发时刻。 [查询与试算接口](../../Assignment-2/Interfaces/服务接口与恢复约定.md#83-查询诊断与试算接口)

## 用户侧 AI 与攻略联调

启动后端后使用 `POST /api/v1/ai/parse`。在仓库根目录的忽略文件 `.env.ai.local` 配置 DeepSeek，示例见 [AI 配置](ai-service-trial/.env.example)。表单查询、课表转换、攻略模板和版本查询可独立运行。

- 解析请求带 `text`、`query_id`、`request_revision`、`parse_operation_id` 和已有表单条件。选课后用 `condition_origins` 标明哪些条件来自课表，用 `course_lower_bound` 保留前一门课的下课时间。
- 小程序首页发送 `allow_place_search: true`，允许 AI 提取原话中未匹配的地名。解析返回 `needs_input` 和 `place_queries` 时，首页让用户编辑地名并点「高德搜索」。选定候选并补齐必要条件后，用户点「查询方案」提交。只在点击搜索后调用地点接口。
- `query_ready` 时，小程序将 `query_request` 的地点、时刻、身份和偏好提交到共同查询流程，按覆盖范围决定结果页。`needs_input` 时展示 `clarification`。若新需求与课表冲突，返回 `clarification.code = course_conflict` 和 `query_request = null`。页面保留原条件，将 `course_alternative` 作为另一个选项。用户选定后才查询或继续补问，取消时不查询。出发晚于到达且与课表无关时，用 `invalid_time_order` 提示修改时间。解析服务不可用时可改用手动表单。
- 语音输入走 `POST /api/v1/ai/transcribe`。在 `.env.ai.local` 填写豆包语音控制台的 `VOLC_ASR_API_KEY`（旧版控制台填 `VOLC_ASR_APP_KEY` 和 `VOLC_ASR_ACCESS_KEY`），并在控制台为应用开通「豆包录音文件识别模型 2.0」（`volc.seedasr.auc`）。已开通极速版时可设 `VOLC_ASR_RESOURCE_ID=volc.bigasr.auc_turbo`。小程序点麦克风开始录音，再点一次结束，识别文字填入一句话输入框后按解析接口处理。字段与状态见[语音转文字接口](../../Assignment-2/Interfaces/服务接口与恢复约定.md#86-语音转文字接口)。设置 `JIGO_MODEL_METRICS=1` 时，Express 输出识别状态码、耗时和服务日志号。
- 乘车身份选填。手动查询、课表和一句话查询共用[身份筛选规则](query-design/README.md#乘车身份与查询范围)。新版结果页提示补充身份时，用户可返回预填表单选择身份，再提交原有的公交地铁与校车查询。
- 查询响应的 `plan_display[plan_id]` 提供本次行程的方案名、线路名、站名、站点明细（`place_details`，含位置说明 `address`、原官方称谓 `official_labels` 与 GCJ-02 `coordinates`）、路段明细（`leg_details`，含乘坐方向 `direction`、完整方向说明 `line_direction`、途经站数 `stop_count`、中途停靠站 `intermediate_stops`、所选班次路线说明 `route_note` 及首末班车 `first_train`/`last_train`）、预约详情（`reservation_state`、`reservation`）及乘车证件说明（`credential_note`）。票价和预约要求按本次乘车身份计算。攻略追问与反馈仍使用原方案编号和步骤下标。[在微信开发者工具中复测](miniprogram/README.md#已收录路线与攻略联调)
- 有候选依据的查询返回 `result_access.token` 与 `expires_at`。读取 `/api/v1/results/{result_id}/guides`、请求 `explanations` 或 `guide-answers` 时均用 `Authorization: Bearer <token>`。`/guides` 的单段 `ready` 与多段 `segment_options` 均返回线路方向、途经站数、中途停靠站、路线说明、首末班车及上下车点地址与坐标（`boarding_point`、`alighting_point`）。解释和追问回传原查询关联及各自操作标识。攻略的 `step_index` 为原行程步骤从 0 开始的下标。
- `POST /api/v1/results/{result_id}/guide-answers` 可省略 `step_index`。可用 `previous_operation_id` 关联本行程上一条答案的 `guide_operation_id`。全程问题返回 `scope: itinerary`，具体乘车段返回 `scope: ride`。仅在指代不明时返回 `state: needs_selection` 和 `segment_options`，选定后用新操作标识、原问题及选中的步骤下标继续。`action: edit_query` 提供返回修改入口，不直接改变行程。
- 多项缺失时在 `clarification.items` 集中返回各项。全部点选后小程序在一次补问请求中带上 `clarification_answers`，按字段名提供选择。选择已收录地点或填写规范的 `HH:mm`，服务端直接合并并核对课表限制。自由表述交给模型识别。攻略追问只向模型提供当前问题和上一轮主题，事实来自本次查询快照。联调时可设置 `JIGO_MODEL_METRICS=1` 查看任务、模型、HTTP 状态、耗时及用量，默认关闭。
- 查看旧攻略时请求 `GET /api/v1/plans/{plan_id}/versions/{version_id}/status`。返回 `change_reasons` 时显示原因并保留原攻略。使用 SQLite 时可区分原公开版本与当前公开版本。

接口字段见[服务接口与恢复约定](../../Assignment-2/Interfaces/服务接口与恢复约定.md)，启动维护预览和逐条编辑班次见[班次维护说明](server/maintenance/README.md)。

## 课表截图识别

按[截图识别说明](timetable-ocr/README.md)安装独立依赖后，打开小程序「课表」→「导入课表」，从相册或聊天选择同济 1 系统截图。Express 的 `POST /api/v1/timetables/ocr` 返回待核对的安排。确认后按 2026 年秋季校历生成课次，可按周查看、查去上课的路线或安排下课后的行程。线上课只显示上课时间和课程名。详见[导入与查询步骤](miniprogram/README.md#导入课表与补齐课次)。

## 文件管理

应用、测试、依赖清单和运行配置统一放在本目录，并记录实际启动及测试命令。其他阶段文档链接到此处。

[行程计算模块](query-design/README.md)提供 Express 调用的 `query`、`trial`、`timetable` 三种模式，覆盖班次衔接、运行日历展开、最晚须到达约束、不可行诊断与调整试算、指标、状态和排序。期末演示线路资料取自同济嘉定校区和上海地铁官网，SQLite 公开版本库隔离未发布草稿，维护后台通过[发布入口](query-design/README.md#维护后台发布入口run_publishpy)读取、检查和发布公开版本。计算不调用外部服务。

[课表自动导入原型](timetable-import/README.md)在用户登录 1 系统后，自动选择账号开放的本人课表入口，提取课程并在本地展示。真实导入读取 11 门课程、12 个课次安排，转换问题为 0，执行过程见[实测报告](../Reports/课表自动导入实测.md)。

[课表字段转换组件](timetable-mapping/README.md)将教学周、星期、节次和校区转换为课程日期与出行条件；离线合成样例单独核对转换规则和缺项处理。

[查询交换样例核对](query-contract/README.md)检查请求、条件、版本、行程、排名及错误状态之间的关联，供作业 2 字段交接使用。

[中文评注统计](reference-review/README.md)按固定分词版本输出参考资料评注的词项及哈希记录。

[DeepSeek 官方 API 试用](ai-service-trial/README.md)保存六条出行条件解析、一条结果解释的调用程序、实际响应、用量和截图，支撑作业 2 的模型接入设计。
