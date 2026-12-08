# 济时出发实现开发约定

本文件适用于本目录的代码、测试和运行配置。文档写作遵循[仓库写作与输出规范](../../AGENTS.md)。

## 开始任务

1. 按本次任务阅读[系统设计总稿](../../Assignment-2/济时出发_系统设计.md)，从[附录 B](../../Assignment-2/济时出发_系统设计.md#附录b-实现检查场景)选对应的验收场景。
2. 涉及查询字段、接口状态或失败恢复时，查阅[查询输入与结果约定](../../Assignment-2/Interfaces/查询输入与结果约定.md)和[服务接口与恢复约定](../../Assignment-2/Interfaces/服务接口与恢复约定.md)。调整共享约定时，同步调用方、样例和相关检查。
3. 先从[实现目录说明](README.md)找到已有模块及运行入口。设计材料有冲突时，指出冲突位置和受影响的行为。

## 实现规则

- 表单和自然语言入口共用查询服务。程序按固定流程处理条件、必要补问、查询和恢复。AI 提取条件、协助解释结果并回答当前攻略问题。服务端依据已核实的数据计算、诊断和排序。
- 优先复用已有明确条件。符合[出发时间规则](../../Assignment-2/济时出发_系统设计.md#322-自然语言查询与结果解释)时，实际查询使用服务端的上海时间。明确指定未来日期但缺少可复用的钟点时，补问钟点；新输入与课表约束冲突时，由用户选择如何处理。
- AI 提取的公告字段保留原文依据，经过人工核对和程序校验后，由维护者确认发布。
- 外部服务凭据通过环境配置提供。共享样例、日志和截图使用合成或脱敏材料。

## 本地检查

按改动选择现有检查。下表命令从本文件所在的 `Implementation` 目录运行，课表导入检查在 `timetable-import` 目录运行。

| 改动 | 检查命令 |
| --- | --- |
| 班次衔接、行程指标、诊断或排序 | `python query-design/check_examples.py` |
| 查询入口 `run_query.py`、发布入口 `run_publish.py`、运行日历或 SQLite 公开版本读写 | `python query-design/check_run_query.py`、`python query-design/check_run_publish.py`、`python query-design/check_calendar.py` 和 `python query-design/check_published_store.py` |
| 演示线路资料、联调样例或预期结果包 | `python query-design/data/check_demo_route.py`、`python query-design/data/expected/check_demo_expected.py`、`python query-design/expected/check_expected.py` 和 `python query-design/samples/normal/check_normal.py` |
| 查询字段、状态或交换样例 | `python query-contract/check_contract.py`。样例也需更新时，按[查询样例生成步骤](query-contract/README.md#运行步骤)重建后再检查。 |
| 课次、校区或出行时间转换 | `python timetable-mapping/check_mapping.py` 和 `python timetable-mapping/samples/cross-campus/check_sample.py` |
| 课表导入、提取或页面展示 | 按[课表导入说明](timetable-import/README.md#启动与使用)安装依赖。在 `timetable-import` 运行 `python -m unittest test_import.py` 和 `node --test test_extractor.cjs test_app.cjs`。 |
| AI 解析输出校验 | `python ai-service-trial/check_validation.py` |

部分脚本会刷新结果 JSON。同步对应测试证据时再将这些文件纳入提交。

## 交付与记录

- 写明实现行为、执行的检查和实际结果。改动用户流程时，记录对应的运行或复现步骤。
- 分别记录离线算例、真实接口、浏览器原型和微信真机的验证范围。测试受环境限制时，写清缺少的条件及已经完成的检查。
