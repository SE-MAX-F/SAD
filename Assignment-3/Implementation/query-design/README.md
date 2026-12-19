# 查询计算设计试验

## 结论与运行

本目录实现[作业 2 查询计算设计](../../../Assignment-2/数据与查询设计.md)第 9—11 节，作为 Express 调用的行程计算模块：`run_query.py` 提供多方案查询、诊断试算和课表条件转换，`calendar_expand.py` 展开运行日历，`published_store.py` 读取 SQLite 公开版本，`run_publish.py` 供维护后台读取和发布公开版本。`fixtures.json` 与 `samples/` 为合成数据，`data/demo-route.json` 为期末演示线路的官方资料。仅使用 Python 标准库，无网络请求。

在仓库根目录执行：

```powershell
python Assignment-3/Implementation/query-design/check_examples.py
```

成功时输出断言数量并更新 `results.json`；断言失败时以错误退出，不覆盖上一份成功结果。复核时同时检查退出状态及结果内的源文件哈希，不能用旧结果替代当前失败。

### 并列排序

`ranking.preferences_used` 保留用户的有序偏好，未指定时为 `duration_s`（最早到达），从查询时刻算到到达。`travel_s`（耗时最短）从建议出门时刻 `leave_at` 算到到达。遇到固定首乘或地铁首班车，从发车时刻扣除首段接驳、停车进站和两分钟上车余量，按分钟向下取整，最早取查询时刻。到达限制仍按原行程校验。只选一项时，费用、换乘次数、步行距离或出门后用时相同的方案再按到达先后比较，同一时刻到达的方案按完整票价比较。某组附加指标不全时保留该组并列。服务端实际用附加指标区分了方案时，`ranking.tie_breaker` 返回该指标。明确指定多项时只按指定顺序比较。仍然并列时按方案编号稳定展示，首项不单独标为推荐。

## 文件与输入边界

| 文件 | 用途 |
| --- | --- |
| [fixtures.json](fixtures.json) | 基础查询、完整两段行程的合成班次、日历、资格、固定步行与费用。 |
| [calculator.py](calculator.py) | 班次组搜索、最晚到达约束、不可行诊断、指标累计、状态聚合和偏好排序。 |
| [check_examples.py](check_examples.py) | 以基础输入构造边界场景，用明确预期值核对并保存结果。 |
| [results.json](results.json) | 实际执行时间、源文件哈希、逐项断言及正常、跨夜完整行程及不可行诊断输出。 |
| [run_query.py](run_query.py) | 统一命令行与 Python 调用入口，支持 `query`（多方案查询）、`trial`（诊断筛选与采纳确认）与 `timetable`（课表条件转换）三种模式。 |
| [calendar_expand.py](calendar_expand.py) | 运行日历展开模块，按 `weekdays`、`exceptions` 与方案/日历有效期为模板班次展开 `service_date`，拦截冲突例外并兼容已有 `service_date`。 |
| [published_store.py](published_store.py) | SQLite 公开版本资料存储与读取模块（`published_snapshots` 与 `published_plan_versions` 两张 `STRICT` 表），与未发布草稿表（如 `maintenance_drafts`）严格隔离，支持版本发布、冲突拦截与历史版本回溯。 |
| [run_publish.py](run_publish.py) | 维护后台发布入口，提供 `init`、`read`、`check`、`publish` 四个操作，读写与查询入口相同的 SQLite 公开版本库。见[维护后台发布入口](#维护后台发布入口run_publishpy)。 |
| [check_run_publish.py](check_run_publish.py) | 核验发布入口的初始化、读取、阻止发布的问题、16:30 → 16:40 发布前后查询、重复提交、过期基线与命令行退出码（基于临时目录不写入仓库）。 |
| [check_published_store.py](check_published_store.py) | 只读核验 `published_store.py` 与 `run_query.py` 的 SQLite 公开版读取、未发布草稿隔离、版本冲突与 `V1→V2` 发布切换（基于临时目录不写入仓库）。 |
| [check_run_query.py](check_run_query.py) | 核验 `run_query.py` 的 `query`（单/多方案）、`trial`、`timetable` 三种模式、交换样例一致及非 0 退出码错误约定（只读不写文件）。 |
| [check_calendar.py](check_calendar.py) | 只读离线核验运行日历展开、跨午夜独立服务日期、有效期约束、冲突例外拒绝及 `run_query` 集成。 |
| [expected/](expected/README.md) | 四个场景的人工复算正确结果集（正常行程、到达期限受阻、费用缺项、AI 解释事实核对）与只读复算脚本 `check_expected.py`。 |
| [data/demo-route.json](data/README.md) | 期末演示线路资料：主流程「嘉定校区 → 四平路校区」（定班车、教师班车、北安跨线）与补充查询「嘉定校区 → 上海虹桥火车站」（11号线短驳车+地铁11/2号线、嘉定DZ1线+地铁14/2号线），附同济与上海地铁官网来源链接及只读校验 `data/check_demo_route.py`。 |
| [data/expected/](data/expected/README.md) | 主流程「嘉定校区 → 四平路校区」5 份可人工复算演示预期结果与 AI 解释事实核对基准，附只读校验脚本 `data/expected/check_demo_expected.py`。 |
| [samples/normal/](samples/normal/README.md) | 作业 3 首次联调用 `normal` 合成样例包（班次数据、查询条件、预期结果与只读核验脚本）。 |
| [samples/multi-plan/](samples/multi-plan/README.md) | 作业 3 多方案查询合成样例包（3 条 `O → D` 方案 + 1 条非目标方向方案，核对多偏好排序、未知费用分组及状态聚合）。 |

计算模块按方案判断乘车资格，使用已展开的服务日期、分段班次和预先提供的步行数据。

## 乘车身份与查询范围

未填 `identity_category` 时，先计算不限身份的方案。用户未选身份时，不能判定其不符合校车乘车资格。

- 已有可用公共交通、还有校园班车需要核对身份时，返回 `results`，同时标记 `can_add_identity=true`、`coverage_complete=false`。候选、排名、版本和来源仅对应本次已检查的方案。若只差身份，页面显示补选按钮，无需重试数据读取。
- 暂无可用公共交通、还有校园班车需要核对身份时，返回 `needs_input`，在 `field_issues` 中指明缺少 `identity_category`。用户选定身份后重新计算，仍按原有时间和资格要求筛选。
- 没有待核对身份的线路时，按正常查询流程返回，不提示用户补选身份。

## 命令行调用入口（`run_query.py`）

Express 后端通过子进程执行 `python -B Assignment-3/Implementation/query-design/run_query.py`，从 UTF-8 `stdin` 传入请求 JSON，从 UTF-8 `stdout` 读取结果 JSON。

### 1. 支持的输入形式

- **直接传入查询请求**（默认 `mode=query`，默认读取 `samples/normal/plan-data.json`）：

```powershell
Get-Content -Raw -Encoding UTF8 Assignment-3/Implementation/query-design/samples/normal/query-request.json | python -B Assignment-3/Implementation/query-design/run_query.py --mode query
```

- **信封格式**（显式指定 `mode`，可选 `result_id`）：

```json
{
  "mode": "query",
  "payload": { "...": "与 query-request.json 结构一致" },
  "result_id": "可选，覆盖自动生成的 result_id"
}
```

- **资料路径与命令行参数**：
  - `--mode`：`query` | `trial` | `timetable`（与 stdin 顶层 `mode` 冲突时返回错误；均未指定时默认 `query`）。
  - `--data`：离线班次资料 JSON 路径或 SQLite 公开版本库路径（`.sqlite` / `.sqlite3` / `.db`）；未指定时读取环境变量 `JISHICHUFA_PLAN_DATA`，再回退到 [samples/normal/plan-data.json](samples/normal/plan-data.json)。传入 SQLite 时仅读取 `published_snapshots` 与 `published_plan_versions`（`is_current = 1`），不读取未发布草稿表。
  - `--result-id`：可选，覆盖本次响应的 `result_id`。

### 2. 模式与退出码约定

- **模式**：
  - `query`：多方案输入校验、覆盖匹配、运行日历展开、来源核验及 `calculate`/`summarize`/`rank` 响应组装。
  - `trial`：支持 `action="evaluate"`（按 `confirmed_at` 与最早离开下界筛选 `adjustment_options` 及 `adjustment_issues`）与 `action="confirm"`（复检过时、下界与资料版本变化后重新完整计算并返回 `verification`）。
  - `timetable`：支持 `action="single"`（单门课）与 `action="between"`（两门相邻课），暴露 `to_single_course_condition` / `to_between_courses_condition`，支持可选 `room_stop_map` 教室到乘车点映射，并将 `MappingError` 转为 `needs_input` 或 `data_insufficient`。
- **退出码 `0`**：调用成功，`stderr` 为空，全部业务状态写入 `stdout` JSON。
- **非 `0` 退出码**：调用协议、资料读取或内部服务失败；`stdout` 为空，`stderr` 输出单行 UTF-8 JSON `{"error_code": "...", "message": "..."}`：
  - `2`：参数、JSON 或外层请求协议错误（`INVALID_ARGS`、`EMPTY_STDIN`、`INVALID_JSON`、`INVALID_REQUEST_ENVELOPE`、`INVALID_MODE`、`MODE_CONFLICT`、`INVALID_REQUEST`）
  - `3`：资料文件读取或结构错误（`DATA_LOAD_FAILED`）
  - `1`：未预期内部异常（`INTERNAL_ERROR`）

### 3. 运行核验命令

在 `Assignment-3/Implementation` 目录下执行：

```powershell
python -B query-design/check_run_query.py
python -B query-design/check_calendar.py
python -B query-design/check_published_store.py
python -B query-design/check_run_publish.py
python -B query-design/expected/check_expected.py
python -B query-design/data/check_demo_route.py
python -B query-design/data/expected/check_demo_expected.py
python -B query-design/samples/normal/check_normal.py
```

### 4. 核对小程序查询与共用服务

使用 Node.js 22.23.5 和 Python 3.13，从 `Assignment-3/Implementation` 运行。首次使用先在 `server` 目录执行 `npm ci`。

```powershell
python -B query-design/check_http.py
```

[联调检查](check_http.py)自动启动本机 Express，使用临时反馈库，结束时关闭服务。它先让 `multi-plan` 分别按耗时和费用排序，再用演示资料重放[小程序页面模块的两次双课请求](../../Reports/ChengxianWu/a3-s3/express-s3b.json)，核对班次、指标、来源、版本和排序。最后调用课表导入、条件生成、查询、攻略与追问接口，检查师生票价、预约要求及最早离开限制。脚本只输出查询关联和核对结果。历史时刻的采纳与过期边界由 `data/expected/check_demo_expected.py` 使用固定确认时间复现。

## 维护后台发布入口（`run_publish.py`）

维护后台通过子进程执行 `python -B Assignment-3/Implementation/query-design/run_publish.py`，与查询入口读写同一个 SQLite 公开版本库。库路径取 `--db`，省略时读取 `JISHICHUFA_PLAN_DATA`，Express 设置一次即可同时供查询和发布使用。stdin 传入带 `action` 的 UTF-8 JSON，stdout 返回结果 JSON。请求包含未列出的字段时返回 `INVALID_REQUEST`。

| `action` | 请求字段 | 返回 `state` | 用途 |
| --- | --- | --- | --- |
| `init` | 可选 `base_data`（默认 `data/demo-route.json`）、`overwrite` | `initialized`、`already_initialized` | 首次建库。`overwrite=true` 把公开版本恢复为基准资料，供演示排练前重置，不改动草稿表。 |
| `read` | `plan_id`，可选 `version_id`、`trip_id` | `ok`、`not_found` | 返回版本、班次时刻、上下车点名称和来源。草稿页据此显示原公开内容；发布结果不明时按目标版本号读取，`ok` 表示已发布。 |
| `check` | `plan_id`、`base_version_id`、`trip_id`、`departure_time`、`change_summary`，可选 `new_version_id`、`new_trip_id` | `passed`、`blocked`、`version_conflict`、`not_found` | 生成新版并执行程序检查，不写入。返回 `blocking_issues`、`reminders` 和 `preview`。 |
| `impact` | 同 `check`，另传 `conditions` | `ready`、`incomplete`、`blocked`、`version_conflict`、`not_found` | 在公开快照和仅替换目标方案的副本上分别查询，返回两版可选方案、时刻、费用和步骤。资料不完整时停止对比。 |
| `publish` | 同 `check` | `published`、`blocked`、`version_conflict`、`not_found` | 重新检查后在单事务内发布。发布成功后重复提交同一请求，返回原结果（`replayed=true`），不生成第二个新版。 |

- **阻止发布的问题**：发车时间不是 24 小时制 `HH:MM`（`invalid_departure_time`）、与公开版相同（`unchanged_departure_time`）、与同一乘车段的其他班次同时发车（`duplicate_departure_time`）、变更摘要为空（`missing_change_summary`）、新班次号或新版本号已存在（`duplicate_trip_id`、`version_exists`）、原版本号不以数字结尾且未提供新版本号（`missing_new_version_id`）。
- **一般提醒**：官方时刻表未公布到达时刻时，按原班次行车时长推算到达时刻（`estimated_arrival`）。
- **编号**：新版本号默认把原版本号末尾数字加 1（`V-JD-SP-SHUTTLE-1` → `V-JD-SP-SHUTTLE-2`），行程编号随版本号生成（`I-JD-SP-SHUTTLE-2`）。班次号以原发车时刻结尾时随新时刻改名（`JD-SP-DB-1630` → `JD-SP-DB-1640`）。`new_version_id`、`new_trip_id` 可指定编号。
- **基线版本**：`base_version_id` 不是当前公开版时返回 `version_conflict` 和 `current_version_id`，维护者重新读取公开版并核对草稿。草稿修订号由维护后台的草稿表核对。
- **退出码**：`0` 为业务结果；`2` 为 `INVALID_ARGS`、`EMPTY_STDIN`、`INVALID_JSON`、`INVALID_ACTION`、`INVALID_REQUEST`；`3` 为 `STORE_FAILED`，公开版本库读写失败，发布事务已回滚；`1` 为 `INTERNAL_ERROR`。

在仓库根目录用 PowerShell 演示 16:30 改 16:40：

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$env:JISHICHUFA_PLAN_DATA = "$PWD\tmp\a3-published\published.sqlite"
'{"action":"init"}' | python -B Assignment-3/Implementation/query-design/run_publish.py
'{"action":"publish","plan_id":"P-JD-SP-SHUTTLE","base_version_id":"V-JD-SP-SHUTTLE-1","trip_id":"JD-SP-DB-1630","departure_time":"16:40","change_summary":"工作日定班车末班由 16:30 改为 16:40"}' | python -B Assignment-3/Implementation/query-design/run_publish.py
```

### 接入维护后台

维护后台按 [server/query.js](../server/query.js) 调用查询入口的方式，用 `execFile` 调用本入口：草稿页的 `readDraftBase` 调 `read`（带 `trip_id`），程序检查调 `check`，维护者确认后调 `publish`。草稿记录 `plan_id`、`trip_id` 和读取时的 `version_id`，发布时作为 `base_version_id` 传入。返回 `version_conflict` 时按 HTTP 409 处理。[发布前后对照样例](data/expected/04-publish-version-update.json)给出演示所用的方案、版本和班次编号。

## 时间约束与诊断

查询输入须含 `departure_at`；`departure_mode` 为固定出发或最早可离开，`latest_arrival_at` 作为附加截止约束。“仅最晚到达”在交换约定中返回补填状态，计算脚本接收已完成输入校验的条件。

`diagnosis` 在存在完整班次组、但无法满足截止时间时返回。字段和状态见[数据与查询设计第 9.7 节](../../../Assignment-2/数据与查询设计.md#97-不可行诊断与经试算验证的调整建议)。最早到达遍历全部完整组求最小值；末段标识定位截止时间检查。无完整班次组时返回原因，诊断为空。

试算按首段班次发车时刻减首段步行时长生成同日更早出发候选，从晚到早调用完整 `calculate`，仅在 `applicable` 时返回成功建议。成功证据保留调整前后条件、变更字段、方案和版本、完整行程以及到达余量；普通查询和试算使用相同的当日首段及计费检查。调用 `calculate(..., diagnose=False)` 阻止试算递归生成新诊断。全部候选均不满足条件时返回 `no_feasible_same_day_departure`；资料不足、服务失败或缺少必要条件阻止试算完成时返回 `incomplete` 和逐项 `trial_issues`。

`check_examples.py` 覆盖精确班次分支、计量、关键状态、排序、最晚到达约束及诊断建议。运行日历展开由 `check_calendar.py` 核对，覆盖匹配与多方案汇总由 `check_run_query.py` 核对，公开版本发布切换由 `check_published_store.py` 核对，维护后台发布入口由 `check_run_publish.py` 核对。行李规则解释、同车拆段归并、预计时长分支、外部步行服务、微信端和并发性能不在本目录检查范围内。

`fixtures.json` 中的地点、班次、步行和费用均为测试数据。排序用方案 B/C 是独立指标记录，只有结果文件中的 normal、overnight 两项保留完整行程步骤。


本轮新增回归覆盖：到达缺口一分钟但须提前两分钟、后班赶得上、真正最早到达、试算完整结果复算、条件保留、版本与余量、日期边界及计费失败。
