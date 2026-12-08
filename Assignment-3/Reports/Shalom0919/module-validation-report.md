# 模块说明与验证结果报告：出行资料、课表转换与行程计算（Shalom0919）

## 结论

截至 `2026-12-08`，Shalom0919 负责的「出行资料与行程计算」模块已完成全部离线能力开发、SQLite 公开版本库读写与草稿隔离适配、维护后台发布入口、双方向官方交通资料核验（含全部 16 个地点节点 GCJ-02 坐标）、同日跨校区课表联动样例包与主线预期结果基准包建设，并已通过 12 组 Python 离线回归检查（共 471/471 项断言）与 Node.js 双方向及 SQLite 发布切换子进程调用检查。`2026-12-08` 直接调用共用 Express 的 `handleQuery`，用 `demo-route.json` 与 SQLite 公开版本库复测主线、虹桥补充线及发布前后切换；按维护后台的调用方式用 Node.js `execFile` 调用发布入口完成 16:30 改 16:40，结果与预期一致。共用 Express 的 `timetable`、`trial` 路由，维护后台改用发布入口及小程序页面联调按 12 月 13 日节点接通，验收指标见第四节联调验收表。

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

### 2. 离线回归检查结果汇总（`2026-12-08` 执行于 `Assignment-3/Implementation`）

| 检查脚本 | 覆盖范围 | 执行命令 | 实测通过数 |
| --- | --- | --- | --- |
| [check_demo_route.py](../../Implementation/query-design/data/check_demo_route.py) | 5 条真实方案时刻、16 个地点 GCJ-02 坐标、引用完整性、主线与虹桥线全场景与 CLI | `python -B query-design/data/check_demo_route.py` | `40/40` |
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

## 四、已验证范围与面向生产的缺口

- **已验证范围**：Python 核心计算引擎、运行日历/频率展开模块、SQLite 公开版本库与草稿隔离模块、课表字段转换组件、`demo-route.json` 官方资料结构与全部 16 个地点 GCJ-02 坐标、命令行协议均已完成离线回归与自动化断言验证。Node.js 调用路径经 `execFile` 与 `handleQuery` 实跑核对。上述 12 个检查脚本已接入[实现开发约定](../../Implementation/AGENTS.md#本地检查)和[作业 3 离线检查 CI](../../../.github/workflows/assignment-3-ci.yml)。
- **当前缺口与生产差距**：
  1. 地面班车与北安跨线官方时刻表未发布到站秒级时刻，当前使用参考行车时长计算。
  2. 首末段步行耗时及站内外接驳步行使用离线固定值，未接入高德步行路径服务。13 个 OSM 换算坐标在第 14 周真机试验中随攻略地图入口核对（ChengxianWu）。
  3. 共用 Express 当前挂载 `/health` 与 `POST /api/v1/queries`（`--mode query`，默认读取 `normal` 样例），`--mode timetable` 与 `--mode trial` 没有 HTTP 路由。
  4. 维护后台草稿预览读取作业 2 原型的合成班次（`P-DEMO-JD-SP`，`17:10` 改 `17:15`），草稿表记录 `plan_id` 与发车时间，没有 `trip_id`。场景 D 需要 SE-MAX-F 把 `readDraftBase` 改为调用发布入口的 `read`，草稿补记 `trip_id`，确认发布时调用 `publish`；演示编号按 [04 样例](../../Implementation/query-design/data/expected/04-publish-version-update.json)使用 `P-JD-SP-SHUTTLE` / `V-JD-SP-SHUTTLE-1` / `JD-SP-DB-1630`。
  5. 公开版本表不记录操作者和操作标识，维护操作记录由维护后台保存。发布入口以版本号识别重复提交，发布结果不明时按目标版本号 `read` 核查。

### 第 13 周共用服务联调验收表

本模块侧的计算入口、资料和预期结果已就绪。下表各项在 12 月 13 日联调时按「合格结果」核对，对接方把 HTTP 请求与响应、小程序截图或后台操作记录补入「联调证据」列。

| 联调事项 | 对接方 | 合格结果 | 本模块侧证据（`2026-12-08`） | 联调证据 |
| --- | --- | --- | --- | --- |
| 共用 Express 用 `demo-route.json` 查询主线与虹桥补充线 | Jambity11、ChengxianWu | `POST /api/v1/queries` 返回 HTTP 200、`overall_state=results`；场景 A 排序为教师班车、北安跨线、定班车；虹桥补充线周五 `15:55` 返回 2 条排序方案 | `handleQuery` 实跑结果见第三节 | Express 启动时设置 `JISHICHUFA_PLAN_DATA` 后由 Jambity11 补入 |
| 选课跨校区（`timetable`）与到达期限试算（`trial`） | Jambity11、ChengxianWu | 选同日两门课生成最早 `09:40` 从嘉定出发、最晚 `14:00` 到四平；`12:25 → 13:45` 返回 `no_match` 与试算建议，`12:08` 确认采纳返回 `applied` | [check_demo_expected.py](../../Implementation/query-design/data/expected/check_demo_expected.py) 28/28 | 挂载 `timetable`、`trial` 路由后由 Jambity11、ChengxianWu 补入 |
| 后台 P07 发布 `16:30 → 16:40` 后新查询读取新版 | SE-MAX-F、Jambity11、ChengxianWu | `16:26` 出发，发布前定班车 `ineligible`；发布后排序首位为 `I-JD-SP-SHUTTLE-2`，`17:40` 到达；旧攻略保留 `V-JD-SP-SHUTTLE-1` 并提示资料变化 | [check_run_publish.py](../../Implementation/query-design/check_run_publish.py) 38/38；Node.js 调用发布入口与 `handleQuery` 发布前后实跑见第三节 | 维护后台改为调用发布入口后由 SE-MAX-F 补入 |
