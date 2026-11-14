# 课表接入字段转换设计试验

## 结论与运行

本目录核对[作业 2 数据与查询设计](../../../Assignment-2/数据与查询设计.md)第 9.8 节“课表接入的字段转换”：将同济学生学期课表接口返回的合成课程记录转换为第 9.6 节的出行条件（`latest_arrival_at`、`departure_mode`、`departure_at`），并核对缺项、区间制课程和资料不足的处理。仅使用 Python 标准库，不调用[同济开放平台接口](https://api.tongji.edu.cn/docs/interface/teaching_management_data/educational_administration_data/teach_timetable/v1_rt_onetongji_student_timetable)，不执行学生授权流程。

在仓库根目录执行：

```powershell
python Assignment-3/Implementation/timetable-mapping/check_mapping.py
```

成功时输出断言数量并更新 `results.json`；断言失败时以错误退出，不覆盖上一份成功结果。

## 文件与输入边界

| 文件 | 用途 |
| --- | --- |
| [fixtures.json](fixtures.json) | 合成课程记录（节次制、区间制、缺节次时刻、classTime 缺失四类）、校区节次时刻表与学期起始日。 |
| [mapping.py](mapping.py) | `classTime` 解析、教学周到具体日期的换算、单课与课间出行条件生成。 |
| [check_mapping.py](check_mapping.py) | 构造边界场景，核对转换结果与缺项处理，保存结果。 |
| [results.json](results.json) | 实际执行时间、源文件哈希与逐项断言。 |

`fixtures.json` 中的课程字段名沿用官方接口返回示例（`courseCode`、`campus`、`campusI18n`、`classTime`、`classRoom` 等），取值为本轮合成数据，非真实选课结果；`campus_period_clock`（校区节次时刻表）和 `academic_calendar`（学期首周起始日）为本轮设计稿自行编制的示例值，真实接入须由维护者在网页后台核实后维护，不由系统或 AI 自行推算标准节次时长。

## 转换与错误规则

所有出发与到达时间按上海时区输出，时间戳包含 `+08:00`。两门课须在同一日期，前课结束时间不晚于后课开始时间；倒序或重叠时返回 `MappingError`，保留重新选课与手动填写入口。相等时间保留零出行窗口，由查询计算交通可行性。

`classTime` 按完整格式解析，节次及教学周须为正整数且区间正序。缺失、空白、非文本、截断、非法数字及非法区间日期统一返回 `MappingError`。

## 覆盖范围与边界

当前已执行 34 项断言：节次制单课的终点与到课时刻、区间制课程不生成节次出行条件、跨校区课间出行的起终点与两段时刻、缺少校区节次时刻的资料不足处理、`classTime` 缺失的缺项处理；新增倒序、重叠、相等时间边界、上海时区、截断文本、非数字或倒序教学周、零节次、非文本、非法区间日期及单节单周解析；多课次部分覆盖官方示例“星期五 3-4节、星期三 5-6节”的逐课次展开、最近课次选择、按 classTime 拆分、课间出行选对，以及 classTime 与 timeTableList 不一致、课次倒序、空课次、区间制混用的报错。

未覆盖：真实接口调用与鉴权（[学生申请指南](https://api.tongji.edu.cn/docs/intro/apply/student_apply)）、调课后的真实数据比对、教室到具体乘车点的精确映射、多门课程的完整日程编排、与第 9.6 节查询服务的端到端联调。这些内容随架构与服务分稿的接口适配及后续集成检查推进。
