# 查询计算设计试验

## 结论与运行

本目录用合成班次和固定步行数据核对[作业 2 查询计算设计](../../../Assignment-2/数据与查询设计.md)第 9—11 节，本轮新增最晚须到达时间约束与不可行诊断、经试算验证的调整建议。仅使用 Python 标准库，无网络请求。

在仓库根目录执行：

```powershell
python Assignment-3/Implementation/query-design/check_examples.py
```

成功时输出断言数量并更新 `results.json`；断言失败时以错误退出，不覆盖上一份成功结果。复核时同时检查退出状态及结果内的源文件哈希，不能用旧结果替代当前失败。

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
| [check_published_store.py](check_published_store.py) | 只读核验 `published_store.py` 与 `run_query.py` 的 SQLite 公开版读取、未发布草稿隔离、版本冲突与 `V1→V2` 发布切换（基于临时目录不写入仓库）。 |
| [check_run_query.py](check_run_query.py) | 核验 `run_query.py` 的 `query`（单/多方案）、`trial`、`timetable` 三种模式、交换样例一致及非 0 退出码错误约定（只读不写文件）。 |
| [check_calendar.py](check_calendar.py) | 只读离线核验运行日历展开、跨午夜独立服务日期、有效期约束、冲突例外拒绝及 `run_query` 集成。 |
| [expected/](expected/README.md) | 四个场景的人工复算正确结果集（正常行程、到达期限受阻、费用缺项、AI 解释事实核对）与只读复算脚本 `check_expected.py`。 |
| [data/demo-route.json](data/README.md) | 期末演示线路资料：主流程「嘉定校区 → 四平路校区」（定班车、教师班车、北安跨线）与补充查询「嘉定校区 → 上海虹桥火车站」（11号线短驳车+地铁11/2号线、嘉定DZ1线+地铁14/2号线），附同济与上海地铁官网来源链接及只读校验 `data/check_demo_route.py`。 |
| [data/expected/](data/expected/README.md) | 主流程「嘉定校区 → 四平路校区」5 份可人工复算演示预期结果与 AI 解释事实核对基准，附只读校验脚本 `data/expected/check_demo_expected.py`。 |
| [samples/normal/](samples/normal/README.md) | 作业 3 首次联调用 `normal` 合成样例包（班次数据、查询条件、预期结果与只读核验脚本）。 |
| [samples/multi-plan/](samples/multi-plan/README.md) | 作业 3 多方案查询合成样例包（3 条 `O → D` 方案 + 1 条非目标方向方案，核对多偏好排序、未知费用分组及状态聚合）。 |

输入是设计模型的计算投影：资格已归并为方案级条件，服务日期已展开，乘车段已归并为独立乘车服务，步行数据预先提供。它不是最终 HTTP 请求格式或数据库结构。查询身份缺失返回 `needs_input` 仅用于验证补填判定；正式流程在进入候选计算前完成必要条件检查。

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
python -B query-design/expected/check_expected.py
python -B query-design/data/check_demo_route.py
python -B query-design/data/expected/check_demo_expected.py
python -B query-design/samples/normal/check_normal.py
```

## 时间约束与诊断

查询输入须含 `departure_at`；`departure_mode` 为固定出发或最早可离开，`latest_arrival_at` 作为附加截止约束。“仅最晚到达”在交换约定中返回补填状态，计算脚本接收已完成输入校验的条件。

`diagnosis` 在存在完整班次组、但无法满足截止时间时返回。字段和状态见[数据与查询设计第 9.7 节](../../../Assignment-2/数据与查询设计.md#97-不可行诊断与经试算验证的调整建议)。最早到达遍历全部完整组求最小值；末段标识定位截止时间检查。无完整班次组时返回原因，诊断为空。

试算按首段班次发车时刻减首段步行时长生成同日更早出发候选，从晚到早调用完整 `calculate`，仅在 `applicable` 时返回成功建议。成功证据保留调整前后条件、变更字段、方案和版本、完整行程以及到达余量；普通查询和试算使用相同的当日首段及计费检查。调用 `calculate(..., diagnose=False)` 阻止试算递归生成新诊断。全部候选均不满足条件时返回 `no_feasible_same_day_departure`；资料不足、服务失败或缺少必要条件阻止试算完成时返回 `incomplete` 和逐项 `trial_issues`。

当前已执行 47 项断言；覆盖精确班次分支、计量、关键状态、排序、最晚到达约束及诊断建议。没有覆盖原始数据入库校验、运行日历自动展开、范围匹配、行李规则解释、同车拆段归并、预计时长分支、资料发布事务、外部接口、微信或并发性能。正式实现需先完成这些输入检查和适配，不能直接把本脚本作为公开查询服务。

所有地点、班次、步行和费用均为测试数据。排序用方案 B/C 是独立指标记录，只有结果文件中的 normal、overnight 两项保留完整行程步骤。


本轮新增回归覆盖：到达缺口一分钟但须提前两分钟、后班赶得上、真正最早到达、试算完整结果复算、条件保留、版本与余量、日期边界及计费失败。
