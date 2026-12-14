# 模块说明与验证结果报告：出行资料、课表转换与行程计算（Shalom0919）

## 结论

2026 年 12 月 14 日基于 `ee47e04` 基线与本轮回归补强，完成第 14 周全链路离线与本机 HTTP 复测。乘车身份选填策略（未选身份先返回可用公共交通并标记 `can_add_identity=true`、无可用公共交通且存在限乘校车时返回 `needs_input`）、`plan_display` 同源展示、双课查询、教职工 2 元与免预约、虹桥补充线、2026-12-18 实际时钟采纳确认以及隔离 SQLite 发布后 `init(overwrite=true)` 重置均实测通过。

12 组 CI Python 离线检查通过 496/496 项（另加 AI 校验脚本 9/9 项）。小程序页面模块通过 57/57 项，维护和反馈服务通过 7/7 项。[联调步骤与实测结果](#四第-14-周共用服务复测) · [HTTP 记录](http-integration.json)

## 一、模块范围与相对作业 2 的设计演进

| 模块 / 文件 | 交付能力 | 相对作业 2 设计的演进与原因 |
| --- | --- | --- |
| 统一 CLI 与多模式计算入口（[run_query.py](../../Implementation/query-design/run_query.py)） | 支持 `query`（多方案遍历与汇总排序）、`trial`（诊断筛选与采纳确认）、`timetable`（单课/双课转换）、`version`（攻略版本状态）；支持 JSON 与 SQLite 公开版本库双数据源，在 `ee47e04` 后统一乘车身份选填（`can_add_identity`）、`_reservation_for` 与 `plan_display` 同源展示（对 `trip_windows` 地铁段保持 `departure=null`，不从编号猜测时刻） | 作业 2 仅定义独立算例函数 `calculate`/`summarize`/`rank`；作业 3 收敛为单进程 CLI 接入 `server/query.js`，兼顾普通查询、课表转换、攻略版本核查以及未选身份先查公共交通后再按需补选身份的真实流程 |
| SQLite 公开版本库与草稿隔离（[published_store.py](../../Implementation/query-design/published_store.py)） | 提供 `published_snapshots` 与 `published_plan_versions`（`STRICT` 表 + `is_current=1` 局部唯一索引），支持基线初始化、`apply_departure_time_update`、`publish_plan_version`（版本冲突拦截）与 `read_plan_version` 历史留存 | 适配「后台发布 → 新查询读取新版」契约；查询读取严格隔离 `maintenance_drafts` 草稿表，发布后无需重启即可切到新公开版本 |
| 维护后台发布入口（[run_publish.py](../../Implementation/query-design/run_publish.py)） | 供 Node.js 维护后台以子进程调用：`init` 建库或恢复基准，`read` 返回原公开版班次、上下车点名称与来源，`check` 列出阻止发布的问题和一般提醒，`publish` 在单事务内发布新版；过期基线返回 `version_conflict`，发布成功后重复提交返回原结果 | 维护后台是 Node.js，公开版本库写入原先只有 Python 函数；发布入口沿用查询入口的 stdin/stdout 与退出码约定，查询和发布共用 `JISHICHUFA_PLAN_DATA` 指向的同一个库，落实作业 2「草稿检查 → 确认发布 → 新查询读取新版」与「同一请求重复提交返回原结果」的规则 |
| 运行日历与频率窗口展开（[calendar_expand.py](../../Implementation/query-design/calendar_expand.py)） | 按 `weekdays`、`exceptions`（`run`/`stop`）及方案/日历有效期展开班次 `service_date`，拦截冲突例外；支持班次级 `calendar_id` 与地铁 `trip_windows` 展开及同耗时下游最早衔接剪枝 | 作业 2 以固定 `service_date` 列表做验证；真实线路（定班车、教师班车、11号线短驳车）在同一乘车段内存在工作日、周五增开、双休日与法定节假日差异，且上海地铁按首末班车与平均运行间隔运行，通过展开与剪枝兼顾规则保真与 `< 10ms` 计算耗时 |
| 课表字段转换与跨校区样例（[mapping.py](../../Implementation/timetable-mapping/mapping.py)、[courses.json](../../Implementation/timetable-mapping/samples/cross-campus/courses.json)） | 解析 `classTime`、教学周与校区节次时刻，输出单课/双课条件与精确度标注；保留教室号 `origin_room`/`destination_room` 与可选 `room_stop_map` 映射 | 同日跨校区样例直接固定为「`200301` 嘉定 `08:00–09:40` → `102031` 四平 `14:00–15:40`」，直接作为小程序选课查询联调基线 |
| 双方向演示资料与主线预期结果包（[demo-route.json](../../Implementation/query-design/data/demo-route.json)、[data/expected/](../../Implementation/query-design/data/expected/README.md)） | 收录「嘉定校区 → 四平路校区」3 条方案、「嘉定校区 → 上海虹桥火车站」2 条方案及 16 个 GCJ-02 地点节点；提供 5 份主线人工复算预期结果（含教职工 2 元与免预约、未填身份优先返回公共交通与受限补填）及 AI 解释事实基准 | 替换首轮合成样例 `normal` 后，真实线路中的票价未标明（北安跨线、11号线短驳车）、学生预约限制（教师班车）、教职工优待、调休例外与多段地铁换乘一次融入同一数据集，同时作为 SE-MAX-F 后台改班次发布与 Jambity11 解释核对的统一数据源 |

## 二、演示线路官方资料来源与参数边界

全部官方字段分别于 `2026-12-03`（时刻表与票价规则）及 `2026-12-07`（站点实体与经纬度节点）核验留存：

1. **已核验官方来源清单（共 6 项）**：
   - `E-TJ-STUDENT-BUS-202605`：[同济大学嘉定校区学生班车时刻表](https://jiading.tongji.edu.cn/83/8a/c5916a295818/page.htm)（[原图海报](https://jiading.tongji.edu.cn/_upload/article/images/f0/eb/9b60eb9f4049a6d8981872c57525/dc6480c9-6ecc-44f9-a200-58c8c5075e6c_d.jpg)，列表发布日 `2025-09-15`，海报落款 `2026年5月`）。
   - `E-TJ-TEACHER-BUS-202609`：[嘉定校区教师班车时刻表](https://jiading.tongji.edu.cn/83/86/c5916a295814/page.htm)（[原图海报](https://jiading.tongji.edu.cn/_upload/article/images/df/04/adebbccc4c6982a418c045e01a72/10229ba9-ea87-43bb-8e9e-969bc961358d_d.jpg)，页面发布日 `2024-05-05`，海报落款 `2026年9月`）。
   - `E-TJ-HOLIDAY-202610-STUDENT`：[关于2026年国庆节期间嘉定校区学生班车安排的通知](https://jiading.tongji.edu.cn/d4/e4/c5453a382180/page.htm)（同济大学嘉定校区管委办，原文落款 `2026年9月`）。
   - `E-TJ-HOLIDAY-202610-TEACHER`：[关于2026年国庆节期间嘉定校区教师班车安排的通知](https://jiading.tongji.edu.cn/d4/e5/c5453a382181/page.htm)（同济大学嘉定校区管委办，原文落款 `2026年9月`）。
   - `E-SHMETRO-PLANTRIP-202612`：[上海地铁官方路径与票价查询](https://service.shmetro.com/cphc/index.htm)（上海申通地铁集团有限公司，已执行 `2026-12-01` 新票价标准：上海汽车城→虹桥火车站 75 分钟 / 10 元，封浜→虹桥火车站 60 分钟 / 8 元）。
   - `E-SHMETRO-TIMETABLE-202612`：[上海地铁官方车站首末班车](https://service.shmetro.com/czxx/index.htm) 与 [列车运行间隔](https://service.shmetro.com/hcskb/index.htm)（上海申通地铁集团有限公司）。
2. **已核实官方字段与离线参数边界**：
   - **已核实官方字段**：全部上下车点与地铁换乘站名称、运行日期与 `2026` 年国庆调休例外、全部发车时刻（定班车 3 班、教师班车工作日 12 班/双休日 1 班、北安跨线 15 班、11号线短驳车 29 班含周五增开 `16:00` 及双休日取消 4 班、嘉定DZ1线 6 班）、乘车资格与微信预约规则、校车票价（学生 5 元 / 教职工 2 元）与 DZ1 线单一票价（2 元）、北安跨线及 11 号线短驳车官网海报未标明票价的状态，以及上海地铁官方行车耗时、站内换乘耗时、首末班车时刻和分时段平均运行间隔。
   - **离线演示计算参数**：地面班车单程参考耗时（定班车/中环教师班车 55 分钟、内环教师班车 65 分钟、北安跨线 75 分钟、11号线短驳车 10 分钟、嘉定DZ1线 25 分钟）、地铁按官方首末班车与平均间隔均匀展开单趟时刻、离线固定步行与 OSM WGS-84 换算的 13 个具体站点 GCJ-02 坐标（已在 `demo-route.json` 按 `arrival_time_basis`、`schedule_basis`、`walk_basis` 与 `coordinate_basis` 显式区分）。

## 三、代表性输入、预期与实测结果

### 1. 五类典型演示与边界场景对照表

| 场景 | 代表性输入 | 预期结论 | 实测结果（离线全量复算） | 依据链接 |
| --- | --- | --- | --- | --- |
| 场景 A：选课跨校区正常查询 | 前课 `200301`（嘉定 `08:00–09:40`）→ 后课 `102031`（四平 `14:00–15:40`），第 9 周周五 `2026-11-06` 学生耗时优先 | `run_timetable` 输出 `earliest`、`09:40 → 14:00`；主线 3 方案均适用，按耗时依次为教师班车 `10:00`（80 分）→ 北安跨线 `10:10`（111 分）→ 定班车 `12:15`（215 分） | 实测 `overall_state="results"`、`ranked=["I-JD-SP-TEACHER-1","I-JD-SP-BEIAN-1","I-JD-SP-SHUTTLE-1"]`，教师班车 `4800s`、北安跨线 `6660s`、定班车 `12900s`，全项与预期一致 | [01-timetable-cross-campus.json](../../Implementation/query-design/data/expected/01-timetable-cross-campus.json) |
| 场景 B：最晚到达受阻诊断与采纳确认 | `2026-12-04T12:25:00+08:00` 固定出发，最晚 `13:45` 到四平；及 `06:30 → 07:10` 过早截止 | `12:25→13:45` 返回 `no_match` 并附三方案试算建议；教师班车 `12:08` 采纳 `12:10` 成功，`12:12` 过时拒绝、`12:15` 下界拒绝；`06:30→07:10` 返回 `no_feasible_same_day_departure` | `12:08` 确认返回 `applied`（`13:25` 到达、余量 `1200s`）；`12:12` 返回 `departure_in_past`；`12:15` 返回 `before_earliest_departure`；`06:30→07:10` 三方案 `trial_adjustment=null` | [02-deadline-diagnosis-trial.json](../../Implementation/query-design/data/expected/02-deadline-diagnosis-trial.json) |
| 场景 C：费用缺项排序与访客身份筛选 | 周五 `09:40→14:00` 按 `total_fare_fen` 排序；周五 `09:40` 切换 `visitor` 身份 | 按费用排序两项 5 元校车进 `ranked`，北安跨线进 `unranked`；`visitor` 仅北安跨线适用 | 实测 `ranked=["I-JD-SP-SHUTTLE-1","I-JD-SP-TEACHER-1"]`、`unranked=["I-JD-SP-BEIAN-1"]`（`total_fare_fen=null`）；`visitor` 下定班车与教师班车均 `ineligible` | [03-unknown-fare-and-identity.json](../../Implementation/query-design/data/expected/03-unknown-fare-and-identity.json) |
| 场景 D：后台 P07 改班次发布前后对比（JSON + SQLite） | 周五 `16:26` 出发查定班车：同库写入 `maintenance_drafts` 草稿后查 `V1`（`16:30`） vs 调用 `publish_plan_version` 发布 `V2`（`16:40`） | 草稿保存不泄漏到公开查询；发布新版后命中 `JD-SP-DB-1640` 于 `17:40` 到达（74 分钟）排第 1 位，旧版 `V-JD-SP-SHUTTLE-1` 保留历史留存且 `trial` 检出 `version_changed=true` | 实测 `JISHICHUFA_PLAN_DATA` 指向 SQLite 时草稿态保持 `V1`（`ineligible`）；发布后切为 `V2`（`4440s`、`ranked` 首位为 `I-JD-SP-SHUTTLE-2`），过期基线重复发布抛出 `VersionConflictError` | [04-publish-version-update.json](../../Implementation/query-design/data/expected/04-publish-version-update.json) · [check_published_store.py](../../Implementation/query-design/check_published_store.py) |
| 场景 E：补充线「嘉定 → 虹桥火车站」及边界 | 周五 `15:55`、周四 `15:55`、周五 `16:00` 访客、国庆 `10-01` 及未消歧「虹桥」 | 周五 `15:55` 命中周五增开 `16:00` 短驳车（`17:46` 到达）；周四由 DZ1 线排第一（快 32 分钟）；`total_fare_fen` 下 DZ1+地铁 `1000` 分排第一；未消歧「虹桥」返回 `out_of_scope` | 实测全部命中预期分支；三段换乘受阻诊断试算与费用缺项小计（`known_fare_subtotal_fen=1000`）全部通过 | [check_demo_route.py](../../Implementation/query-design/data/check_demo_route.py) |

### 2. 离线回归检查结果汇总（`2026-12-14` 执行于 `Assignment-3/Implementation`）

| 检查脚本 | 覆盖范围 | 执行命令 | 实测通过数 |
| --- | --- | --- | --- |
| [check_demo_route.py](../../Implementation/query-design/data/check_demo_route.py) | 5 条方案、16 个地点、身份票价、预约、资料异常、虹桥受阻 `plan_display` 与 `trial --with-guide` CLI | `python -B query-design/data/check_demo_route.py` | `58/58` |
| [check_demo_expected.py](../../Implementation/query-design/data/expected/check_demo_expected.py) | 主线选课跨校区、受阻诊断试算、费用缺项与身份切换（学生/教职工/访客/未填身份）及 P07 版本切换 | `python -B query-design/data/expected/check_demo_expected.py` | `31/31` |
| [check_calendar.py](../../Implementation/query-design/check_calendar.py) | 日历展开、跨午夜独立服务日、冲突例外隔离、`calendar_id` 与 `trip_windows` 展开 | `python -B query-design/check_calendar.py` | `29/29` |
| [check_published_store.py](../../Implementation/query-design/check_published_store.py) | SQLite 公开版初始化、未发布草稿隔离、`V1→V2` 发布切换、版本冲突、历史回溯与损坏库错误码 `3` | `python -B query-design/check_published_store.py` | `17/17` |
| [check_run_publish.py](../../Implementation/query-design/check_run_publish.py) | 发布入口初始化、读取、阻止发布用例、16:30 → 16:40 发布切换、`plan_display` 同步与 `init(overwrite=true)` 演练重置 | `python -B query-design/check_run_publish.py` | `41/41` |
| [check_run_query.py](../../Implementation/query-design/check_run_query.py) | `query` / `trial` / `timetable` 三模式 CLI、输入校验、身份选填、多方案汇总及非 0 退出码约定 | `python -B query-design/check_run_query.py` | `114/114` |
| [check_expected.py](../../Implementation/query-design/expected/check_expected.py) | 合成数据 4 类预期场景及 6 类 AI 解释事实基线 | `python -B query-design/expected/check_expected.py` | `23/23` |
| [check_normal.py](../../Implementation/query-design/samples/normal/check_normal.py) | `normal` 首次联调样例输入、完整响应与子进程一致性 | `python -B query-design/samples/normal/check_normal.py` | `28/28` |
| [check_mapping.py](../../Implementation/timetable-mapping/check_mapping.py) | 教学周、星期、节次与校区转换规则及缺项/冲突错误处理 | `python -B timetable-mapping/check_mapping.py` | `42/42` |
| [check_sample.py](../../Implementation/timetable-mapping/samples/cross-campus/check_sample.py) | 同日跨校区课次（`200301 → 102031`）单选与双选条件生成 | `python -B timetable-mapping/samples/cross-campus/check_sample.py` | `36/36` |
| [check_examples.py](../../Implementation/query-design/check_examples.py) | 基础查询算例与最晚到达/试算核心逻辑（CI 门禁） | `python -B query-design/check_examples.py` | `47/47` |
| [check_contract.py](../../Implementation/query-contract/check_contract.py) | 查询输入与结果交换样例一致性（CI 门禁） | `python -B query-contract/check_contract.py` | `30/30` |

另执行 `python -B ai-service-trial/check_validation.py` 通过 `9/9`。

- **Node.js 子进程兼容验证**：通过 `node` `execFile` 以环境变量 `JISHICHUFA_PLAN_DATA` 分别指向 `demo-route.json` 与临时 SQLite 公开版本库调用 `query-design/run_query.py --mode query`，同步验证主线（`V1`/`V2` 切换及 3 条排序方案）与虹桥补充线（返回 `results` 与 2 条排序方案）。
- **共用 Express 查询处理函数复测（`2026-12-08`）**：在 Node.js `24.19.0` 下直接调用 [server/query.js](../../Implementation/server/query.js) 的 `handleQuery`，不经 HTTP 层。`JISHICHUFA_PLAN_DATA` 指向 `demo-route.json` 时，场景 A 条件返回 `results`，排序为 `I-JD-SP-TEACHER-1`、`I-JD-SP-BEIAN-1`、`I-JD-SP-SHUTTLE-1`；虹桥补充线周五 `15:55` 返回 `results`，排序为 `I-JD-HQ-L11-METRO-1`（`17:46` 到达）、`I-JD-HQ-DZ1-METRO-1`（`17:50` 到达）。指向临时 SQLite 公开版本库时，场景 D 条件发布前返回 `V-JD-SP-SHUTTLE-1`（`ineligible`）与两条排序方案；用 `apply_departure_time_update` 与 `publish_plan_version` 发布 `V-JD-SP-SHUTTLE-2` 后，同一条件排序首位为 `I-JD-SP-SHUTTLE-2`。演示期 `2026-12-14` 至 `2027-01-01` 逐日按 `09:40` 和 `16:26` 出发查询主线，均返回 `results`。
- **维护后台发布流程实跑（`2026-12-08`）**：按维护后台的调用方式，用 Node.js `execFile` 依次调用 `run_publish.py` 的 `init`、`read`、`check`、`publish`，查询走 `handleQuery`，两者共用 `JISHICHUFA_PLAN_DATA` 指向的临时 SQLite。`read` 返回 `V-JD-SP-SHUTTLE-1` 的 `16:30` 班次（`17:25` 到达，广楼南侧 → 赤峰路200号停车场）；`16:26` 出发查询定班车为 `ineligible`。`check` 通过并预览 `V-JD-SP-SHUTTLE-2`、`JD-SP-DB-1640`、`17:35` 到达，提示到达时刻按 55 分钟行车时长推算。`publish` 后同一条件查询排序首位为 `I-JD-SP-SHUTTLE-2`，`17:40` 到达；按版本号读取 `V-JD-SP-SHUTTLE-1` 仍为 `16:30`；以过期基线再发布 `16:45` 返回 `version_conflict`。全程约 1.2 秒。Windows PowerShell 5.1 按 [发布入口说明](../../Implementation/query-design/README.md#维护后台发布入口run_publishpy)中的命令完成同一发布，中文变更摘要原样保存。

## 四、第 14 周共用服务复测

2026 年 12 月 14 日在 Windows 上使用 Node.js `v24.19.0`、Python `3.14.7` 和隔离本机 Express 与维护预览服务复测，基线提交为 `ee47e04`。按[首轮集成分工](../ChengxianWu/a3-s3/A3-INTEGRATION-01.md#发布演练和联合验收)与第 14 周演示顺序核对全链路后端响应。[脱敏实测记录](http-integration.json)保留查询标识、修订、结果标识、`plan_display`、版本状态及用于复算的字段。

### 1. 复测步骤

1. 在 `Assignment-3/Implementation/server` 执行 `npm ci`。回到 `Assignment-3/Implementation`，执行 `python -B query-design/check_http.py`。脚本自动使用独立端口和临时反馈库。
2. 对照[页面模块原始响应](../ChengxianWu/a3-s3/express-s3b.json)中的耗时排序与费用排序两组双课请求，按 `query_id`、`request_revision`、`ranking` 与 `candidate_outcomes` 核对；重放请求时服务生成新的 `result_id`。
3. 启动隔离 `server.js` 与 `maintenance/preview.js`（`JIGO_MAINTENANCE_EXTRACTION=sample`，共享同一个临时 SQLite），依次完成旧攻略反馈保存、`16:26` 发布前查询、sample 提取与草稿隔离核查、`16:30 → 16:40` 检查发布、发布后学生/教职工重查、旧攻略版本核查以及 `run_publish.py` `init(overwrite=true)` 重置演练库；并在 `Assignment-3/Implementation/miniprogram` 设置 6 组隔离后端环境变量运行 `node --test tests/*.test.cjs`。

### 2. 多方案班次、资格与身份选填

[合成样例](../../Implementation/query-design/samples/multi-plan/README.md)使用 2026 年 11 月 2 日 17:50 从 O 到 D 的学生条件。三条方案均可乘。实测班次、到达时间、费用和排序与样例一致。

| 耗时名次 | 方案与资格 | 选中班次 | 到达 | 耗时 | 步行 / 换乘 | 费用 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | A，限学生和教职工 | `A1810 → B1855` | 19:25 | 95 分钟 | 1,650 米 / 1 次 | 10 元 |
| 2 | C，不限身份 | `C1810 → C1858` | 19:28 | 98 分钟 | 1,500 米 / 1 次 | 总价未知，已知小计 6 元 |
| 3 | B，不限身份 | `D1815` | 19:32 | 102 分钟 | 1,200 米 / 0 次 | 8 元 |

- 按费用排序时 B、A 依次入榜，C 单列。X → Y 方向及其来源 `E-DEMO-99` 均未进入结果。
- 教职工按耗时排序同样为 A、C、B。传入 `visitor` 时 A 返回 `ineligible`，可乘顺序为 C、B。
- 身份留空（`identity_category=null`）按 `ee47e04` 规则处理：存在可用公共交通时先返回 `overall_state="results"`、`coverage_complete=false`、`can_add_identity=true`，仅包含不限身份方案（`["I-DEMO-C1", "I-DEMO-B1"]`），不将受限校车误判为资格不符；仅当无可用公共交通且存在限乘校车时（例如主线 `11:05` 截止约束导致北安跨线赶不上，见 [03 预期结果](../../Implementation/query-design/data/expected/03-unknown-fare-and-identity.json)）才返回 `overall_state="needs_input"` 要求补填 `identity_category`。

### 3. 双课查询、教师班车攻略与虹桥补充线

[双课样例](../../Implementation/query-design/data/expected/01-timetable-cross-campus.json)从嘉定 A101 到四平路 3102，按校区定位。导入课次后只选后课保留原起点与出发时刻；选两课生成 `earliest`，最早 09:40 离开，最晚 14:00 到达。

| 耗时名次 | 方案 | 班次 | 发车 → 到达 | 全程 | 学生票价及预约 |
| --- | --- | --- | --- | --- | --- |
| 1 | 教师班车 | `JD-SP-JS-1000` | 10:00 → 11:00 | 80 分钟 | 5 元，须提前预约 |
| 2 | 北安跨线 | `BEIAN-JD-SP-1010` | 10:10 → 11:31 | 111 分钟 | 总价未知，无需预约 |
| 3 | 直达定班车 | `JD-SP-DB-1215` | 12:15 → 13:15 | 215 分钟 | 5 元，无需预约 |

- **身份切换与同源展示**：双课未选身份先返回北安跨线（`I-JD-SP-BEIAN-1`）并标记 `can_add_identity=true`；补选学生后 `plan_display.P-JD-SP-TEACHER` 名称保持「嘉定—四平教师班车」、`reservation_state="required"`、两校车 500 分；补选教职工后两校车均为 200 分、`reservation_state="not_required"`，攻略追问返回 `无需预约`；访客身份仅北安跨线适用。
- **虹桥补充线复测**：嘉定 → 上海虹桥火车站周五 `15:55` 命中周五增开 `16:00` 11 号线短驳车（`17:46` 到达）排第 1 位，周四 `15:55` 无 `16:00` 班次由嘉定 DZ1 线（`17:50` 到达）排第 1 位；未填身份先返回 `I-JD-HQ-DZ1-METRO-1` 与 `can_add_identity=true`；按费用排序时 `I-JD-HQ-DZ1-METRO-1`（10 元）入榜，`I-JD-HQ-L11-METRO-1` 单列并保留地铁已知小计 10 元。

### 4. 受阻、采纳与隔离库发布重置复测

[受阻样例](../../Implementation/query-design/data/expected/02-deadline-diagnosis-trial.json)固定 `12:25` 出发、`13:45` 前到达返回 `no_match`，`plan_display.earliest_rides` 展示三条方案各自的最早可乘班次（`16:30`、`14:00`、`13:30`）；`earliest` 模式下界保护拒绝全部提前建议（`before_earliest_departure`）；`06:30 → 07:10` 返回 `no_feasible_same_day_departure`；以服务端实际时钟查询 `2026-12-18`（第 14 周周五）`12:25 → 13:45` 并确认采纳 `12:10` 教师班车建议，生成 `R-8cd4cb2e-5673-488a-9014-dac60ae370de` 并在 `13:25` 到达。

隔离 SQLite 联合闭环实测：以 `16:20` 打开原 `V-JD-SP-SHUTTLE-1` 攻略提交反馈（编号写入 `pending` 状态）；`16:26` 发布前查询与 `sample` 提取保存草稿后均仍读取 `V-JD-SP-SHUTTLE-1`（定班车 `ineligible`）；检查并发布 `V-JD-SP-SHUTTLE-2`（`16:40`）后，学生重查 `I-JD-SP-SHUTTLE-2` 于 `17:40` 到达（74 分钟）排第 1 位，教职工重查计为 `200` 分；查询原版 `V-JD-SP-SHUTTLE-1` 状态返回 `change_reasons=["updated"]` 与现行版 `V-JD-SP-SHUTTLE-2`；演示前执行 `run_publish.py` 的 `init(overwrite=true)` 后公开库恢复 `V-JD-SP-SHUTTLE-1`，`16:26` 查询定班车重新判为 `ineligible`。

### 5. 验证范围

在 `ee47e04` 基线及本轮补强下，[小程序页面模块测试](../../Implementation/miniprogram/tests/)连接隔离 Express 与维护预览后通过 `57/57`，[维护草稿](../../Implementation/server/maintenance/drafts.test.js)与[反馈服务](../../Implementation/server/feedback/feedback.test.js)通过 `7/7`，均无跳过。页面模块使用 Node.js 替身模拟 `wx.request` 与页面栈；公告提取在隔离发布闭环中使用 `sample` 样例模式，未在本次联调脚本中调用外部 DeepSeek 接口。

地面行车时长与首末段步行使用演示参数，教室仅作标注。微信真机网络请求、定位授权拒绝回退、13 个 OSM 换算 GCJ-02 站点坐标的真机地图偏差核验及真机学校课表导入由小程序端在真机试验中独立记录，不在本报告离线与本机 HTTP 实测范围内。

## 五、概念验证评估、生产差距与未决问题

### 1. 概念验证评估结论（对最终设计的影响）

| 验证问题 | 验证方法与结果 | 对最终方案的定型影响 |
| --- | --- | --- |
| 规则计算与 AI 边界分离 | 离线 496 项断言与 HTTP 复测证实 Python 确定性计算耗时 `< 10ms`、排序与诊断可复算；AI 仅作条件解析与字段提取 | 固化「AI 提取条件 / 事实、服务端规则计算、模板化攻略追问」架构，拒绝由大模型自由编排行程 |
| SQLite 公开版本库与草稿隔离 | `check_published_store.py`（17 项）、`check_run_publish.py`（41 项）及隔离发布闭环证实草稿与公开版严格隔离 | 确定以 SQLite 承载公开版本表与草稿/反馈表，发布后免重启切换新版并保留历史版本状态查询 |
| 乘车身份选填与公共交通优先 | `check_run_query.py`、`check_demo_expected.py` 与小程序联合复测证实未填身份先查公共交通、有需要再补选 | 将身份从硬性阻断改为「有可用公共交通先返回并带 `can_add_identity`，全受阻时再 `needs_input`」 |
| 课表规则转换与最晚到达试算 | `timetable-mapping`（78 项）与 `02-deadline-diagnosis-trial.json` 证实节次转时刻及 `earliest` 下界保护可行 | 固化课表条件来源标记与确认前复检机制，防止采纳已过时或早于上节课下课的建议 |

### 2. 面向生产系统的差距与未决问题

1. **实时步行路径服务尚未替换演示固定值**：`demo-route.json` 中的首末段、接驳与站内换乘步行仍采用演示固定值，生产上线须接入高德步行路径接口并在服务不可用时回退固定参考值。
2. **地面班车与公交动态到站时间缺失**：校车、北安跨线及定制公交官网只公布发车时刻，当前使用固定参考行车时长；生产环境须结合历史实测运行时间或公交实时接口校准到达区间。
3. **13 个 OSM 换算 GCJ-02 坐标需真机实测校准**：高德中心点之外的具体上下车点坐标由 OSM WGS-84 经标准公式换算，需在微信真机端核对 `wx.openLocation` 实际落点偏差。
4. **运行覆盖方向与运营日历持续维护**：当前仅完整核验「嘉定 → 四平」与「嘉定 → 虹桥火车站」两个单向演示数据；生产系统须补齐返程及机场方向、寒暑假班次模板，以及运营方临时停开/增开公告的周期核对流程。
5. **已初始化 SQLite 的资料迁移规则**：当前 `published_store.py` 初始化后的 SQLite 保留建库时资料快照；生产部署调整计费或基础站点字段时，须配套增量发布脚本或版本迁移机制。
