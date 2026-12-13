# 模块说明与验证结果报告：出行资料、课表转换与行程计算（Shalom0919）

## 结论

12 月 13 日完成出行计算首轮 HTTP 核对。两次双课查询的班次、资格、行程指标、版本与排序均与仓库样例一致。修正了教职工被计为 5 元和被提示预约的问题。受阻试算、采纳重查、旧攻略与新版班次已在隔离环境复测。

12 组 Python 离线检查通过 481/481 项。小程序页面模块通过 43/43 项，维护和反馈服务通过 7/7 项。[联调步骤与实测结果](#四第-13-周共用服务联调) · [HTTP 记录](http-integration.json)

## 一、模块范围与相对作业 2 的设计演进

| 模块 / 文件 | 交付能力 | 相对作业 2 设计的演进与原因 |
| --- | --- | --- |
| 统一 CLI 与多模式计算入口（[run_query.py](../../Implementation/query-design/run_query.py)） | 支持 `query`（多方案遍历与汇总排序）、`trial`（诊断筛选与采纳确认）、`timetable`（单课/双课转换）；使用 UTF-8 `stdin`/`stdout` JSON 与非 0 结构化 `stderr`（退出码 `1`/`2`/`3`），支持 JSON 与 SQLite 公开版本库（`.sqlite`/`.sqlite3`/`.db`）双数据源 | 作业 2 仅定义独立算例函数 `calculate`/`summarize`/`rank`；作业 3 统一收敛为单进程可调用 CLI 并接入 `server/query.js`，支持 `--data` 与 `JISHICHUFA_PLAN_DATA` 切换资料源及别名覆盖匹配（`place_id`、名称、校区码与校区名） |
| SQLite 公开版本库与草稿隔离（[published_store.py](../../Implementation/query-design/published_store.py)） | 提供 `published_snapshots` 与 `published_plan_versions`（`STRICT` 表 + `is_current=1` 局部唯一索引），支持基线初始化、`apply_departure_time_update`、`publish_plan_version`（版本冲突拦截）与 `read_plan_version` 历史留存 | 适配「后台发布 → 新查询读取新版」契约；查询读取严格隔离 `maintenance_drafts` 草稿表，发布后无需重启即可切到新公开版本 |
| 维护后台发布入口（[run_publish.py](../../Implementation/query-design/run_publish.py)） | 供 Node.js 维护后台以子进程调用：`init` 建库或恢复基准，`read` 返回原公开版班次、上下车点名称与来源，`check` 列出阻止发布的问题和一般提醒，`publish` 在单事务内发布新版；过期基线返回 `version_conflict`，发布成功后重复提交返回原结果 | 维护后台是 Node.js，公开版本库写入原先只有 Python 函数；发布入口沿用查询入口的 stdin/stdout 与退出码约定，查询和发布共用 `JISHICHUFA_PLAN_DATA` 指向的同一个库，落实作业 2「草稿检查 → 确认发布 → 新查询读取新版」与「同一请求重复提交返回原结果」的规则 |
| 运行日历与频率窗口展开（[calendar_expand.py](../../Implementation/query-design/calendar_expand.py)） | 按 `weekdays`、`exceptions`（`run`/`stop`）及方案/日历有效期展开班次 `service_date`，拦截冲突例外；支持班次级 `calendar_id` 与地铁 `trip_windows` 展开及同耗时下游最早衔接剪枝 | 作业 2 以固定 `service_date` 列表做验证；真实线路（定班车、教师班车、11号线短驳车）在同一乘车段内存在工作日、周五增开、双休日与法定节假日差异，且上海地铁按首末班车与平均运行间隔运行，通过展开与剪枝兼顾规则保真与 `< 10ms` 计算耗时 |
| 课表字段转换与跨校区样例（[mapping.py](../../Implementation/timetable-mapping/mapping.py)、[courses.json](../../Implementation/timetable-mapping/samples/cross-campus/courses.json)） | 解析 `classTime`、教学周与校区节次时刻，输出单课/双课条件与精确度标注；保留教室号 `origin_room`/`destination_room` 与可选 `room_stop_map` 映射 | 同日跨校区样例直接固定为「`200301` 嘉定 `08:00–09:40` → `102031` 四平 `14:00–15:40`」，直接作为小程序选课查询联调基线 |
| 双方向演示资料与主线预期结果包（[demo-route.json](../../Implementation/query-design/data/demo-route.json)、[data/expected/](../../Implementation/query-design/data/expected/README.md)） | 收录「嘉定校区 → 四平路校区」3 条方案、「嘉定校区 → 上海虹桥火车站」2 条方案及 16 个 GCJ-02 地点节点；提供 5 份主线人工复算预期结果及 AI 解释事实基准 | 替换首轮合成样例 `normal` 后，真实线路中的票价未标明（北安跨线、11号线短驳车）、学生预约限制（教师班车）、调休例外与多段地铁换乘一次融入同一数据集，同时作为 SE-MAX-F 后台改班次发布与 Jambity11 解释核对的统一数据源 |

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

### 2. 离线回归检查结果汇总（`2026-12-13` 执行于 `Assignment-3/Implementation`）

| 检查脚本 | 覆盖范围 | 执行命令 | 实测通过数 |
| --- | --- | --- | --- |
| [check_demo_route.py](../../Implementation/query-design/data/check_demo_route.py) | 5 条方案、16 个地点、身份票价、预约、资料异常及命令行查询 | `python -B query-design/data/check_demo_route.py` | `50/50` |
| [check_demo_expected.py](../../Implementation/query-design/data/expected/check_demo_expected.py) | 主线选课跨校区、受阻诊断试算、费用缺项与访客、P07 版本切换及 5 类 AI 解释事实基准 | `python -B query-design/data/expected/check_demo_expected.py` | `28/28` |
| [check_calendar.py](../../Implementation/query-design/check_calendar.py) | 日历展开、跨午夜独立服务日、冲突例外隔离、`calendar_id` 与 `trip_windows` 展开 | `python -B query-design/check_calendar.py` | `29/29` |
| [check_published_store.py](../../Implementation/query-design/check_published_store.py) | SQLite 公开版初始化、未发布草稿隔离、`V1→V2` 发布切换、版本冲突、历史回溯与损坏库错误码 `3` | `python -B query-design/check_published_store.py` | `17/17` |
| [check_run_publish.py](../../Implementation/query-design/check_run_publish.py) | 发布入口初始化与基准恢复、原公开版读取、7 个阻止发布的用例、16:30 → 16:40 发布前后查询与 04 样例一致、重复提交、过期基线、连续修订及命令行退出码 | `python -B query-design/check_run_publish.py` | `38/38` |
| [check_run_query.py](../../Implementation/query-design/check_run_query.py) | `query` / `trial` / `timetable` 三模式 CLI、输入校验、多方案汇总及非 0 退出码约定 | `python -B query-design/check_run_query.py` | `113/113` |
| [check_expected.py](../../Implementation/query-design/expected/check_expected.py) | 合成数据 4 类预期场景及 6 类 AI 解释事实基线 | `python -B query-design/expected/check_expected.py` | `23/23` |
| [check_normal.py](../../Implementation/query-design/samples/normal/check_normal.py) | `normal` 首次联调样例输入、完整响应与子进程一致性 | `python -B query-design/samples/normal/check_normal.py` | `28/28` |
| [check_mapping.py](../../Implementation/timetable-mapping/check_mapping.py) | 教学周、星期、节次与校区转换规则及缺项/冲突错误处理 | `python -B timetable-mapping/check_mapping.py` | `42/42` |
| [check_sample.py](../../Implementation/timetable-mapping/samples/cross-campus/check_sample.py) | 同日跨校区课次（`200301 → 102031`）单选与双选条件生成 | `python -B timetable-mapping/samples/cross-campus/check_sample.py` | `36/36` |
| [check_examples.py](../../Implementation/query-design/check_examples.py) | 基础查询算例与最晚到达/试算核心逻辑（CI 门禁） | `python -B query-design/check_examples.py` | `47/47` |
| [check_contract.py](../../Implementation/query-contract/check_contract.py) | 查询输入与结果交换样例一致性（CI 门禁） | `python -B query-contract/check_contract.py` | `30/30` |

- **Node.js 子进程兼容验证**：通过 `node` `execFile` 以环境变量 `JISHICHUFA_PLAN_DATA` 分别指向 `demo-route.json` 与临时 SQLite 公开版本库调用 `query-design/run_query.py --mode query`，同步验证主线（`V1`/`V2` 切换及 3 条排序方案）与虹桥补充线（返回 `results` 与 2 条排序方案）。
- **共用 Express 查询处理函数复测（`2026-12-08`）**：在 Node.js `24.19.0` 下直接调用 [server/query.js](../../Implementation/server/query.js) 的 `handleQuery`，不经 HTTP 层。`JISHICHUFA_PLAN_DATA` 指向 `demo-route.json` 时，场景 A 条件返回 `results`，排序为 `I-JD-SP-TEACHER-1`、`I-JD-SP-BEIAN-1`、`I-JD-SP-SHUTTLE-1`；虹桥补充线周五 `15:55` 返回 `results`，排序为 `I-JD-HQ-L11-METRO-1`（`17:46` 到达）、`I-JD-HQ-DZ1-METRO-1`（`17:50` 到达）。指向临时 SQLite 公开版本库时，场景 D 条件发布前返回 `V-JD-SP-SHUTTLE-1`（`ineligible`）与两条排序方案；用 `apply_departure_time_update` 与 `publish_plan_version` 发布 `V-JD-SP-SHUTTLE-2` 后，同一条件排序首位为 `I-JD-SP-SHUTTLE-2`。演示期 `2026-12-14` 至 `2027-01-01` 逐日按 `09:40` 和 `16:26` 出发查询主线，均返回 `results`。
- **维护后台发布流程实跑（`2026-12-08`）**：按维护后台的调用方式，用 Node.js `execFile` 依次调用 `run_publish.py` 的 `init`、`read`、`check`、`publish`，查询走 `handleQuery`，两者共用 `JISHICHUFA_PLAN_DATA` 指向的临时 SQLite。`read` 返回 `V-JD-SP-SHUTTLE-1` 的 `16:30` 班次（`17:25` 到达，广楼南侧 → 赤峰路200号停车场）；`16:26` 出发查询定班车为 `ineligible`。`check` 通过并预览 `V-JD-SP-SHUTTLE-2`、`JD-SP-DB-1640`、`17:35` 到达，提示到达时刻按 55 分钟行车时长推算。`publish` 后同一条件查询排序首位为 `I-JD-SP-SHUTTLE-2`，`17:40` 到达；按版本号读取 `V-JD-SP-SHUTTLE-1` 仍为 `16:30`；以过期基线再发布 `16:45` 返回 `version_conflict`。全程约 1.2 秒。Windows PowerShell 5.1 按 [发布入口说明](../../Implementation/query-design/README.md#维护后台发布入口run_publishpy)中的命令完成同一发布，中文变更摘要原样保存。

## 四、第 13 周共用服务联调

2026 年 12 月 13 日在 Windows 上使用 Node.js 22.23.5、Python 3.13.9 和本机 Express 复测。代码基于 `f32b7e9`，包含本次师生票价和预约修正。按[首轮集成分工](../ChengxianWu/a3-s3/A3-INTEGRATION-01.md#发布演练和联合验收)核对后端响应。[脱敏实测记录](http-integration.json)保留查询标识、修订、结果标识及用于复算的字段。

### 1. 复测步骤

1. 在 `Assignment-3/Implementation/server` 执行 `npm ci`。回到 `Assignment-3/Implementation`，执行 `python -B query-design/check_http.py`。脚本自动使用独立端口和临时反馈库。
2. 对照[页面模块原始响应](../ChengxianWu/a3-s3/express-s3b.json)的修订 33 和 36。按 `query_id` 与 `request_revision` 找本次请求和响应，按 `ranking.ranked` 和 `unranked` 中的行程标识找候选，打开攻略时核对 `result_id`、乘车段和版本。重放请求时服务生成新的结果标识。
3. 执行 `python -B query-design/data/expected/check_demo_expected.py` 复现历史时刻的采纳和拒绝。按[发布演练步骤](../../Implementation/server/maintenance/README.md#演示发布前后的查询)复测改班次时，用新建 SQLite，公告提取选择 `sample`。同一库依次保存草稿、检查、确认发布和重查。

### 2. 多方案班次、资格与排序

[合成样例](../../Implementation/query-design/samples/multi-plan/README.md)使用 2026 年 11 月 2 日 17:50 从 O 到 D 的学生条件。小程序页面模块载入 `normal` 表单，后端加载 `multi-plan/plan-data.json`。三条方案均可乘。实测班次、到达时间、费用和排序与样例一致。

| 耗时名次 | 方案与资格 | 选中班次 | 到达 | 耗时 | 步行 / 换乘 | 费用 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | A，限学生和教职工 | `A1810 → B1855` | 19:25 | 95 分钟 | 1,650 米 / 1 次 | 10 元 |
| 2 | C，不限身份 | `C1810 → C1858` | 19:28 | 98 分钟 | 1,500 米 / 1 次 | 总价未知，已知小计 6 元 |
| 3 | B，不限身份 | `D1815` | 19:32 | 102 分钟 | 1,200 米 / 0 次 | 8 元 |

- 按费用排序时 B、A 依次入榜，C 单列。X → Y 方向及其来源 `E-DEMO-99` 均未进入结果。
- 教职工按耗时排序也是 A、C、B。接口传入 `visitor` 时 A 返回 `ineligible`，可乘顺序为 C、B。身份留空返回 `needs_input`，要求补填 `identity_category`。
- 两次页面查询分别打开三份攻略，乘车步骤中的班次、查看版本和结果标识均与当次响应一致。见实测记录的 `page_multi_plan`。

### 3. 双课查询与教师班车攻略

[双课样例](../../Implementation/query-design/data/expected/01-timetable-cross-campus.json)从嘉定 A101 到四平路 3102，按校区定位。导入课次后只选后课，缺起点先补起点，再补出发时刻。已有起点和出发时刻均保留。选两课生成 `earliest`，最早 09:40 离开，最晚 14:00 到达。

| 耗时名次 | 方案 | 班次 | 发车 → 到达 | 全程 | 学生票价及预约 |
| --- | --- | --- | --- | --- | --- |
| 1 | 教师班车 | `JD-SP-JS-1000` | 10:00 → 11:00 | 80 分钟 | 5 元，须提前预约 |
| 2 | 北安跨线 | `BEIAN-JD-SP-1010` | 10:10 → 11:31 | 111 分钟 | 总价未知，无需预约 |
| 3 | 直达定班车 | `JD-SP-DB-1215` | 12:15 → 13:15 | 215 分钟 | 5 元，无需预约 |

原记录的修订 33 按耗时排序，修订 36 按费用排序。重放后两次的候选、步骤、来源、版本和排名均与原响应一致。按费用排序时，定班车和教师班车同价，按方案编号依次入榜，北安跨线单列。访客仅可乘北安跨线。虹桥补充线另以 12 月 4 日 15:55 查询，两条方案依次于 17:46、17:50 到达。

教师班车攻略和追问均指向 `V-JD-SP-TEACHER-1` 的乘车步骤 2（从 0 计），上车点为 F 楼南侧，依据为 [E-TJ-TEACHER-BUS-202609](https://jiading.tongji.edu.cn/83/86/c5916a295814/page.htm)。在校学生通过微信「同济大学移动门户」小程序的「班车预约」预约。每天 06:00 开放次日班次，乘车须出示预约成功凭证。持校医院转诊单可免预约乘坐一次。

**本轮修正**　原计算将教职工票价算为学生价 5 元，教师班车攻略提示预约。按[已核对的身份规则](../../Implementation/query-design/data/README.md)修正后，教职工乘两条校车均为 2 元，教师班车无需预约。切回原学生攻略仍显示学生预约渠道。计费分项、小计、总价及试算证明一致。将教师班车的身份票价或免预约名单改成错误格式，只有该候选返回 `data_insufficient`，其余两条继续可查。

### 4. 受阻、采纳与发布复测

[受阻样例](../../Implementation/query-design/data/expected/02-deadline-diagnosis-trial.json)固定 12:25 出发、13:45 前到达，返回 `no_match`。原条件保持不变。

| 方案 | 原条件最早到达 | 晚到 | 试算出发 → 到达 | 余量 |
| --- | --- | --- | --- | --- |
| 教师班车 | 15:00 | 75 分钟 | 12:10 → 13:25 | 20 分钟 |
| 北安跨线 | 14:51 | 66 分钟 | 11:10 → 12:41 | 64 分钟 |
| 定班车 | 17:30 | 225 分钟 | 12:09 → 13:15 | 30 分钟 |

- **受控时钟**　仅将隔离 Express 进程的时钟设为 12 月 4 日 12:08。教师班车和定班车可采纳，北安跨线的 11:10 已过。确认教师班车后建立新查询，乘 `JD-SP-JS-1215`，13:25 到达。另一次查询把确认时间推进到 12:12，服务返回 HTTP 409 和 `departure_in_past`，原条件保留。
- **最早离开限制**　把 12:25 改为下界，三条试算均记录 `before_earliest_departure`，可采纳列表为空。用 12:15 至 14:30 的部分受阻样例，只剩 12:30 发车的北安跨线可乘。06:30 至 07:10 的样例没有当日可行调整。
- **服务实际时钟**　12 月 13 日提交 12 月 18 日周五的固定出发请求，三条提前建议都可选。采纳 12:10 后生成新查询及修订 2，仍按 13:45 截止，教师班车 13:25 到达。
- **隔离库发布**　按 [04 样例](../../Implementation/query-design/data/expected/04-publish-version-update.json)以 16:20 出发取得旧攻略并提交反馈。另用 16:26 出发比较发布前后。草稿阶段仍为 V1，步行到站已是 16:32，赶不上 16:30。发布 V2 后，`JD-SP-DB-1640` 排第一，17:40 到达，全程 74 分钟。教职工重查该班次仍为 2 元。原攻略保留 16:30，提示已有 V2，反馈保留原查看版本 V1。

### 5. 验证范围

[小程序页面模块测试](../../Implementation/miniprogram/tests/)通过 43/43，[维护草稿](../../Implementation/server/maintenance/drafts.test.js)与[反馈服务](../../Implementation/server/feedback/feedback.test.js)合计通过 7/7，均无跳过。页面模块使用 Node.js 代替微信运行环境，通过 HTTP 调用本机服务。攻略回答使用正式模板，维护演练使用合成公告。本轮未操作微信模拟器或真机，未调用外部模型。

地面行车时长与首末段步行使用演示参数，教室仅作标注。真机站点位置、实时步行路径和实际到站时间不在本轮测试范围内。旧 SQLite 保留建库时的资料，新身份规则随更新后的演示资料建库。
