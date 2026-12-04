# 同日跨校区课次交接样例包（合成测试数据）

## 结论

本目录提供作业 3 课次转换与选课联调用的一组同日跨校区课次样例，明确**选一门课**与**选两门相邻课**各应填入的起终点、教室代码、出发模式与时间边界，并附只读复算脚本。

- **适用对象**：Jambity11（`/api/v1/timetables/imports`、`/api/v1/timetables/{timetable_id}/conditions` 与 `run_query.py` 的 `timetable` 模式对接）、ChengxianWu（小程序选课与条件确认页面开发）。
- **与演示线路方向一致**：本样例方向为「嘉定校区（代码 `3`）→ 四平路校区（代码 `1`）」，与主流程演示资料 [demo-route.json](../../../query-design/data/demo-route.json) 保持同一方向；选两门课生成的 `09:40 → 14:00` 条件可直接串联查询，验证脚本见 [check_demo_route.py](../../../query-design/data/check_demo_route.py)。
- **示例日期与课程**（参照日期 `2026-11-01`，第 9 教学周周五 `2026-11-06`）：
  - 前课 `200301`（`CS-DEMO-01`）：嘉定校区（代码 `3`），教室 `A101`，1–2 节 `08:00–09:40`。
  - 后课 `102031`（`CS-DEMO-02`）：四平路校区（代码 `1`），教室 `3102`，5–6 节 `14:00–15:40`。
- **数据边界**：校历起始日、校区节次时刻表和课程安排均为**合成测试数据**；校区代码（`1` 四平路、`3` 嘉定）与 [campus_dictionary.json](../../../timetable-import/campus_dictionary.json) 一致。教室到具体乘车点的映射表在演示线路确定后的第 13 周补充，当前地点精度标为 `campus` 并保留原始教室代码。

## 对接步骤与检查命令

### 1. 运行离线核验

在 `Assignment-3/Implementation` 目录下执行（Python 3.13+，仅标准库）：

```powershell
python -B timetable-mapping/samples/cross-campus/check_sample.py
python -B timetable-mapping/check_mapping.py
```

`check_sample.py` 只读不写文件，依次核对合成标注、校区字典一致、与 [fixtures.json](../../fixtures.json) 一致、调用 [mapping.py](../../mapping.py) 复算单课与两门相邻课、倒序选课拒绝以及接口样例语义。

### 2. 各成员对接方式

1. **Jambity11（Express 课表接口）**：
   - 依据 [courses.json](courses.json) 的 `imported_courses` 组织课次列表返回，依据 `raw_courses` 对接 [mapping.py](../../mapping.py) 的 `to_single_course_condition` 与 `to_between_courses_condition`。
   - 对照 [single-course-expected.json](single-course-expected.json) 和 [between-courses-expected.json](between-courses-expected.json) 输出 `form_conditions`、`condition_origins`、`departure_intent`、`place_precision` 与必要的 `clarification`。
2. **ChengxianWu（微信小程序选课页）**：
   - 先用 [courses.json](courses.json) 的 `imported_courses` 渲染同日跨校区课次列表。
   - 按下表核对单课与两门相邻课的条件填充、课程来源标记、缺项补问与条件确认预览，待后端接口就绪后发起真实查询。

## 两种选课场景对照

| 场景 | 选择课次 | 填入的地点与时间 | 保留或补问规则 |
| --- | --- | --- | --- |
| 选一门课 | `102031`（`CS-DEMO-02`） | 终点：四平路校区（代码 `1`）、教室 `3102`；最晚到达：`2026-11-06T14:00:00+08:00` | 保留已有起点、出发时刻与偏好，不自动生成起点或出发时间；未来日期缺少出发钟点时返回 `needs_input` 补问 `departure_at` |
| 选两门相邻课 | 前课 `200301`（`CS-DEMO-01`）→ 后课 `102031`（`CS-DEMO-02`） | 起点：嘉定校区（代码 `3`）、教室 `A101`；`departure_mode="earliest"`；最早离开：`2026-11-06T09:40:00+08:00`；终点：四平路校区（代码 `1`）、教室 `3102`；最晚到达：`2026-11-06T14:00:00+08:00` | 保留身份、行李与偏好；倒序选择（后课在前）抛出 `MappingError`，提示重新选课或手动填写 |

## 文件清单

| 文件 | 用途 |
| --- | --- |
| [courses.json](courses.json) | 同日跨校区两门课的教务原始结构（`raw_courses`）、规范化课次（`imported_courses`）及配套校历与节次时刻表 |
| [single-course-expected.json](single-course-expected.json) | 选一门课的 `mapping.py` 输出与[服务接口约定第 10.2 节](../../../../../Assignment-2/Interfaces/服务接口与恢复约定.md#102-生成查询条件)的请求/返回示例（含 `query_ready` 与缺出发钟点 `needs_input`） |
| [between-courses-expected.json](between-courses-expected.json) | 选两门相邻课的 `mapping.py` 输出与[服务接口约定第 10.2 节](../../../../../Assignment-2/Interfaces/服务接口与恢复约定.md#102-生成查询条件)的请求/返回示例 |
| [check_sample.py](check_sample.py) | 只读离线复算与字段核验脚本 |

## 验证范围边界

- **已覆盖**：离线合成课次解析、单课与两门相邻课条件转换、教室字段保留与缺省处理、倒序拒绝、校区代码与学校字典核对及接口字段语义检查。
- **未覆盖**：真实学校登录会话、演示线路真实校区作息表、教室到具体乘车点坐标映射、Express 路由联调及小程序端页面渲染与微信真机验证。
