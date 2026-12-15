# 课表接入字段转换试验

## 结论与运行

本目录用合成课程记录、示例学期起始日和示例校区节次时刻表核对[数据与查询设计第 9.8 节](../../../Assignment-2/数据与查询设计.md#98-课表接入的字段转换)的字段转换规则。仅使用 Python 标准库，不调用学校接口。

在仓库根目录执行：

```powershell
python -B Assignment-3/Implementation/timetable-mapping/check_mapping.py
python -B Assignment-3/Implementation/timetable-mapping/samples/cross-campus/check_sample.py
```

`check_mapping.py` 成功时输出断言数量并更新 `results.json`；断言失败时以非零状态退出，不覆盖上一份成功结果。`samples/cross-campus/check_sample.py` 为只读核验脚本，不修改仓库文件。

## 文件与输入边界

| 文件 | 用途 |
| --- | --- |
| [fixtures.json](fixtures.json) | 合成校历、校区节次时刻表、六条课程样例、一条多课次样例，以及同日跨校区交接样例断言（`handover_cases`）。 |
| [tongji-2026-autumn.json](tongji-2026-autumn.json) | 同济大学 2026—2027 学年第一学期校历中的教学周、考试周、学期结束日和 11 节作息，供[课表截图识别](../timetable-ocr/README.md#2026-年秋季演示)使用。 |
| [mapping.py](mapping.py) | 区间制与节次制解析、多课次展开（含 `timeTableList` 与 `classTime` 一致性核对）、日期换算、校区节次时刻表查询、教室字段保留，以及单课和课间出行条件生成。 |
| [check_mapping.py](check_mapping.py) | 执行 42 项离线断言，记录逐项结果与源文件 SHA-256。 |
| [results.json](results.json) | 最近一次执行的断言记录与输入哈希。 |
| [samples/cross-campus/](samples/cross-campus/README.md) | 作业 3 课次转换与选课联调用同日跨校区两门课交接样例包（原始/规范化课次、单课与两门相邻课预期结果及只读核验脚本）。 |

## 转换边界

- `classTime` 缺失、空白、类型错误、教学周或节次非法、区间日期非法，以及区间制与节次制混用，统一抛出 `MappingError` 并保留手动填写入口。
- 校区节次时刻表缺对应记录时抛出 `MappingError`（资料不足），不借用其他校区时刻，也不自行设定标准节次时长。
- 单门课生成 `destination_campus`、`destination_campus_name`、`destination_room` 与 `latest_arrival_at`（上海时区 `+08:00`），不自动填入起点或出发时刻；两门相邻课另生成 `origin_campus`、`origin_campus_name`、`origin_room`、`departure_mode="earliest"` 与 `departure_at`。课程缺教室字段时保留 `null`，多课次 `timeTableList` 含独立教室时优先使用。
- 区间制课表保留完整起止日期解析，不生成具体节次出行条件；两门课的日期不同、倒序或重叠时拒绝生成课间出行条件，时间边界相等时保留零长度窗口交由路线查询判断。
- 实际学校登录与课表页面提取见[课表自动导入原型](../timetable-import/README.md)。秋季校历单独存放，离线转换检查和跨校区样例继续使用合成时刻。
