# 济时出发 · 软件实现

首次运行先用 [Windows 演示说明](demo/README.md)。脚本一次启动查询服务和维护后台，可直接做[无密钥查询](demo/README.md#不用微信也能核对查询)或[从课表查询](#课表与诊断试算联调)。开发单个模块时再用下方手动命令。

| 模块 | 入口和职责 |
| --- | --- |
| [微信小程序](miniprogram/README.md) | 一句话查询、手动填写、从课表查询、比较方案、查看攻略与反馈 |
| [查询服务](server/) · [行程计算](query-design/README.md) | Express 接收请求，Python 根据班次和约束筛选方案、计算时间并排序 |
| [维护后台](server/maintenance/README.md) | 核对反馈、保存草稿、试算和发布，按版本追溯班次 |
| [演示环境](demo/README.md#数据和日志) | 查询与维护共用本轮 SQLite 库。日常库、旧轮次与新轮次分开保存 |

[作业 2 系统设计](../../Assignment-2/README.md) · [运行复现记录](../Reports/SE-MAX-F/独立复现记录.md) · [开发与检查约定](AGENTS.md)

## Windows 演示

首次使用按[Windows 演示说明](demo/README.md)安装依赖。连接电脑热点后，双击本目录的 `启动演示环境.bat`。只用微信开发者工具模拟器时可跳过热点。脚本同时启动查询服务和维护后台，识别到唯一的热点手机时启动专用网关。

双击 `停止演示环境.bat` 保留进度。下一轮需要从 16:30 开始时，先停止，再双击 `重置彩排数据.bat`，输入 `RESET` 后重新启动。日常库和每轮彩排库分开保存。使用脚本时跳过下面的手动启动命令。

## 本地启动后端

以下方式单独启动查询服务，适合开发。要测试反馈和发布，请改用上面的 Windows 脚本。两种方式都默认使用 3000 端口，一次只启动一种。

从仓库根目录在 PowerShell 运行。使用 Node.js `22.23.5`、Python `3.13.x`。如果 `python --version` 显示旧版本，先按[当前终端的 Python 设置](../../济时出发_完整体验指南.md#环境-python-显示-38-时)切换。

```powershell
node --version
python --version
Set-Location -LiteralPath 'Assignment-3/Implementation/server'
npm.cmd ci --registry=https://registry.npmjs.org/ --ignore-scripts --no-audit --no-fund
npm.cmd run dev
```

在浏览器打开 `http://127.0.0.1:3000/` 查看服务状态。页面自动检查 `/health`，收到 HTTP 200 和 `{"status":"ok"}` 时显示「服务运行正常」。点击「查看健康检查（JSON）」可打开原始响应。按 `Ctrl+C` 停止。

默认监听本机 `127.0.0.1:3000`。端口被占用时，在启动终端执行 `$env:PORT = '3100'` 后重新启动，改用 `http://127.0.0.1:3100/` 查看状态页。下方命令和小程序默认连接 3000，若切换端口须同步调整请求地址。执行 `Remove-Item Env:PORT` 可恢复默认端口。

## 查询分流与复测

首页三个入口共用「方案比较」。嘉定校区到上海虹桥火车站、嘉定校区到四平路校区由 `POST /api/v1/queries` 计算。可用周五 09:30、学生身份复测，检查虹桥方向的嘉定 DZ1 和地铁短驳，以及四平方向的定班车、教师班车和北安跨线。原接口返回 `out_of_scope` 时，自动查询高德公交、地铁与同济校车接驳，按统一顺序展示。两校区互查时，已收录方案缺少的车型另行补查，在「补充校车班次」中展示。无匹配、需补身份和服务失败时保留对应提示。

## 高德与校车接驳联调

1. 在高德开放平台创建应用，添加 **Web 服务** Key。
2. 在仓库根目录创建 `.env.amap.local`，填写下面的一行。此文件由 Git 忽略。团队的既有 `AMAP_WEB_SERVICE_KEY` 配置也可继续使用；部署可通过服务端环境变量设置 `AMAP_WEB_KEY`。
3. 按[Windows 演示说明](demo/README.md)启动，或按[手动步骤](#本地启动后端)运行查询服务。修改 Key 后用原方式重启。
4. 微信开发者工具使用本项目的小程序目录，在首页点「手动填写」。先点选起终点的校区，或搜索地名和地址并选择匹配地点，然后点「查询方案」。出发时间默认由服务端取上海当前时间，可改为指定日期和时间。地点关键词及所选地点的算路请求由服务端发往高德。选择校区时，首末段以校区参考点为准。

```dotenv
AMAP_WEB_KEY=填写高德Web服务Key
```

验证嘉定校区的步行和骑行接驳时，在「手动填写」中选择嘉定校区，分别查询四平路校区、上海虹桥火车站。可选 2026 年 12 月 21 日 09:40 出发，身份选「学生」。在「方案比较」里找到经昌吉东路站的两张卡片，分别打开「查看攻略」，核对北门、1 号口、地铁班次与到达时刻。骑行另留 4 分钟停车进站。按自有车附加费 0 元比较总价，共享单车费用另计。打开骑行攻略，点骑行导航，核对经北门到 1 号口的路线。两种方式按各自到站时间匹配班次，可以搭上同一班车。

手选校区或预约出发时，以校区参考点算路。要核对实际位置，需在嘉定校区附近授权定位，选择「我的位置」和「现在出发」。高德提供首段步行和骑行的路程、用时，地铁班次、换乘和票价沿用公开线路资料。未配置 Key 时，仅使用收录的步行估算并显示提示。

验证高德与校车接驳共用排序时，可选旧资料未收录的「四平路校区 → 嘉定校区」，或从嘉定校区出发，搜索并确认「五角场地铁站」。选工作日上午发车前的时间并选「学生」。可按以下规则核对。

- 公交／地铁组使用高德返回的路线、耗时、步行和费用。校车组从维护数据库读取班次及车型规则。首段按查询出发时间、末段按预计下车时间，各自查询步行和公交／地铁，选择耗时更短的可用路线。同耗时优先步行，一种方式无结果或失败时采用另一种可用方式。
- 已知上下车点坐标的线路可参与接驳，联调覆盖嘉定与四平路的定班车、教师班车往返。返程基线首次载入时补到维护库，已有同方向同车型安排保留。坐满发车班次继续在时刻表展示。
- 目前候车计算留 2 分钟上车余量，车程按维护时长范围的上限估算。教师班车的学生方案显示预约条件，按实际预约结果乘车。
- 校车接驳卡展示建议出门时间、发车时间和校车车程。按学生或教职工对应的票价加首末段接驳费用，缺少票价时显示已知小计和缺项。「嘉定校区 → 五角场地铁站」可用于核对末段公交／地铁衔接和用时明细。
- 校车接驳和补查方案都返回 `reservation_state`。服务端按已发布的预约规则和乘车身份计算，`required` 显示「需提前预约」，`not_required` 显示「免预约」。状态为 `unspecified` 或字段缺失时不显示标签。攻略保留 `reservation` 中的转诊、候补和刷卡说明。
- 其中一组查询失败时，另一组的结果仍能查看；高德无可用步行或公交数据时，受影响的接驳不以演示步行值继续计算。首页的「AI 一句话查询」「手动填写」和「从课表查询」共用上述查询分流。AI 负责查询前的条件提取和必要补问，课表提供出发下限和到达期限。

新版通过 `GET /api/v1/journey-places?q=关键词` 搜索上海地点，提交查询时使用 `POST /api/v1/journey-comparison`。提交起终点的 GCJ-02 地点对象、`departure_mode`（`now` 或 `scheduled`）、指定模式下的 `departure_at`、可选的 `latest_arrival_at` 及 `identity_category`、可选的 `preferences`。响应包含本次出发时间与两个结果组，分别返回方案和状态。有方案时附 `comparison`，用同一份 `sort_views` 合并展示。两校区原结果页补查时可传 `shuttle_only: true`，并在 `shuttle_types` 指定待补查的 `fixed_shuttle` 或 `teacher_shuttle`，此时只返回校车组。校车方案的 `shuttle_timing` 分别记录首段接驳、候车、乘车及末段接驳秒数。卡片显示班车发车、预计到达目的地和乘车时长，攻略显示各段耗时。校车用 `elapsed_s` 计入从查询时刻到目的地的全部等待时间，`duration_s` 表示从建议出门到到达的用时。原 `/api/v1/queries` 优先计算已收录路线，同时服务合成样例与原版攻略。

## 普通查询联调

本节使用 `normal` 合成数据。使用 Windows 演示库时，请改用[固定班次查询](demo/README.md#不用微信也能核对查询)。要单独复测 `normal`，按[本地启动后端](#本地启动后端)进入 `server`，在 `npm.cmd run dev` 前先执行 `$env:JISHICHUFA_PLAN_DATA = (Resolve-Path '../query-design/samples/normal/plan-data.json').Path`，测完关闭该终端。

在仓库根目录的另一个 PowerShell 终端运行以下命令。

```powershell
$querySample = 'Assignment-3/Implementation/query-design/samples/normal/query-request.json'
curl.exe -sS -H 'Content-Type: application/json' --data-binary "@$querySample" http://127.0.0.1:3000/api/v1/queries
```

使用 [normal 合成样例](query-design/samples/normal/README.md) 时，预期 `overall_state` 为 `results`，17:50 查询，建议 17:56 出门，19:25 到达，换乘一次。从查询起算 95 分钟，出门后用时 1 小时 29 分钟。响应回传请求的 `query_id`、`request_revision`，并为每次处理生成独立的 `result_id`。响应还包含方案版本、行程步骤、排序和来源，可供小程序查询页和结果页联调。

Express 通过 UTF-8 JSON 调用 [Python 查询入口](query-design/README.md#命令行调用入口run_querypy)。`JISHICHUFA_PLAN_DATA` 指定的文件优先。未指定时，服务读取维护后台在 `JIGO_MAINTENANCE_DB` 或默认路径 `local-data/maintenance.sqlite` 初始化的当前公开版本，跳过未发布草稿。尚未初始化公开库时，行程查询沿用 `normal` 样例。固定样例复测可显式指定 `query-design/samples/normal/plan-data.json` 或 [demo-route.json](query-design/data/README.md) 的绝对路径。外层请求格式错误返回 HTTP 400。缺字段、无匹配和查询服务失败通过 `overall_state` 表达，资料读取或计算失败时保留查询关联并提供重试动作。

后台联调请按[公告提取、试算和发布步骤](server/maintenance/README.md#复现一次公告调整)启动两个服务。小程序刷新「班车时刻表」或重新查询即可读取新版本。

图片联调使用[反馈附图与时刻表导入步骤](server/maintenance/README.md#反馈附图与时刻表导入)。查询服务用 Pillow 处理附图，维护后台用本机 RapidOCR 识别文字。两个进程都可以通过 `JIGO_OCR_PYTHON` 指定已安装依赖的 Python。未安装图片组件时仍可提交文字反馈、手工录入公告。

## 课表与诊断试算联调

**已启动 Windows 演示环境时，跳过下面两行，直接运行课表样例。** 手动启动时，在 `server` 目录运行下面两行，使用固定线路文件。

```powershell
$env:JISHICHUFA_PLAN_DATA = (Resolve-Path '../query-design/data/demo-route.json').Path
npm.cmd run dev
```

在仓库根目录的 PowerShell 中运行以下课表样例。直接导入两门课的 JSON，无需个人课表、图片识别或外部密钥。访问令牌只用于本次请求。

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
$conditions.query_request.conditions | Select-Object departure_at, latest_arrival_at | Format-List
foreach ($id in $result.ranking.ranked) {
  $candidate = $result.candidate_outcomes | Where-Object { $_.itinerary.itinerary_id -eq $id }
  [PSCustomObject]@{ Plan = $candidate.plan_id; Arrival = $candidate.itinerary.arrive_at }
}
```

样例按上海时间，最早 09:40 离开嘉定、最晚 14:00 到达四平路。按「最早到达」有 4 条方案，依次为教师班车 11:00、北安跨线 11:31、经昌吉东路的地铁 11:42、直达定班车 13:15。选一门课且出发时刻缺失时，按 `clarification` 提示补填。校区级定位保留教室字段及地点精度。 [预期结果](query-design/data/expected/01-timetable-cross-campus.json)

含最晚到达条件的查询返回 `adjustment_options` 和 `adjustment_issues`。页面仅将 `adjustment_options` 引用的候选展示为可采纳。确认时仍调用 `POST /api/v1/queries`，用新查询 ID 和递增修订提交该候选的 `adjusted_conditions`，外加 `adjustment_selection` 中的原结果 ID 和候选 ID。历史算例可核对诊断依据与过时提示，现场演示采纳时使用仍未过去的出发时刻。 [查询与试算接口](../../Assignment-2/Interfaces/服务接口与恢复约定.md#83-查询诊断与试算接口)

## 用户侧 AI 与攻略联调

启动后端后使用 `POST /api/v1/ai/parse`。在仓库根目录的忽略文件 `.env.ai.local` 配置 DeepSeek，示例见 [AI 配置](ai-service-trial/.env.example)。表单查询、课表转换、攻略模板和版本查询可独立运行。

- 解析请求带 `text`、`query_id`、`request_revision`、`parse_operation_id` 和已有表单条件。选课后用 `condition_origins` 标明哪些条件来自课表，用 `course_lower_bound` 保留前一门课的下课时间。
- 首页发送 `allow_place_search: true`，收到 `place_queries` 后自动搜索高德。唯一精确匹配直接采用，重名时由用户点选或说出序号。补问支持继续用语音，条件齐全自动查询一次。现在出发且只缺起点时，已授权的设备可自动匹配附近出发地。
- `query_ready` 时，小程序将 `query_request` 的地点、时刻、身份和偏好提交到共同查询流程，按覆盖范围决定结果页。`needs_input` 时展示 `clarification`。若新需求与课表冲突，返回 `clarification.code = course_conflict` 和 `query_request = null`。页面保留原条件，将 `course_alternative` 作为另一个选项。用户选定后才查询或继续补问，取消时不查询。出发晚于到达且与课表无关时，用 `invalid_time_order` 提示修改时间。解析服务不可用时可改用手动表单。
- 语音输入走 `POST /api/v1/ai/transcribe`。在 `.env.ai.local` 填写豆包语音控制台的 `VOLC_ASR_API_KEY`（旧版控制台填 `VOLC_ASR_APP_KEY` 和 `VOLC_ASR_ACCESS_KEY`），并在控制台为应用开通「豆包录音文件识别模型 2.0」（`volc.seedasr.auc`）。已开通极速版时可设 `VOLC_ASR_RESOURCE_ID=volc.bigasr.auc_turbo`。点麦克风开始录音，再点一次结束。首页解析整句，补问沿用原条件，地点确认优先识别列表内的选项。字段与状态见[语音转文字接口](../../Assignment-2/Interfaces/服务接口与恢复约定.md#86-语音转文字接口)。设置 `JIGO_MODEL_METRICS=1` 时，Express 输出识别状态码、耗时和服务日志号。
- 乘车身份选填。手动查询、课表和一句话查询共用[身份筛选规则](query-design/README.md#乘车身份与查询范围)。新版结果页提示补充身份时，用户可返回预填表单选择身份，再提交原有的公交地铁与校车查询。
- 查询响应的 `plan_display[plan_id]` 提供本次行程的方案名、线路名、站名、站点明细（`place_details`，含位置说明 `address`、原官方称谓 `official_labels` 与 GCJ-02 `coordinates`）、路段明细（`leg_details`，含乘坐方向 `direction`、完整方向说明 `line_direction`、途经站数 `stop_count`、中途停靠站 `intermediate_stops`、所选班次路线说明 `route_note` 及首末班车 `first_train`/`last_train`）、预约详情（`reservation_state`、`reservation`）及乘车证件说明（`credential_note`）。票价和预约要求按本次乘车身份计算。攻略追问与反馈仍使用原方案编号和步骤下标。[在微信开发者工具中复测](miniprogram/README.md#已收录路线与攻略联调)
- 有候选依据的查询返回 `result_access.token` 与 `expires_at`。读取 `/api/v1/results/{result_id}/guides`、请求 `explanations` 或 `guide-answers` 时均用 `Authorization: Bearer <token>`。`/guides` 的单段 `ready` 与多段 `segment_options` 均返回线路方向、途经站数、中途停靠站、路线说明、首末班车及上下车点地址与坐标（`boarding_point`、`alighting_point`）。解释和追问回传原查询关联及各自操作标识。攻略的 `step_index` 为原行程步骤从 0 开始的下标。
- 多方案结果随查询返回 `sort_views`。客户端请求整页建议时传 `all_sorts: true`，服务端在一次模型调用中取得五种排序的依据编号，核对后返回 `explanation.by_sort`。切换标签只切换本次结果中的排序和建议。自选路线用 `comparison` 中的关联信息和凭据获取整页建议，攻略读取对应行程的 `legs`。[在微信开发者工具中检查切换](miniprogram/README.md#方案比较乘车和改乘)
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
