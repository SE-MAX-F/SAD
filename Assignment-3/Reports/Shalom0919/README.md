# 出行资料、课表转换与行程计算材料索引（Shalom0919）

## 结论

2026 年 12 月 14 日基于 `ee47e04` 完成第 14 周回归补强与[全链路 HTTP 复测](module-validation-report.md#四第-14-周共用服务复测)，12 组 CI 离线检查 496/496、AI 校验 9/9、维护与反馈 7/7、小程序页面模块 57/57 均通过，补充概念验证评估、生产差距与未决问题。材料按[报告分工](../../任务分工与交付.md#报告分工)定稿，供 12 月 18 日演示版本最终核对后交由 SE-MAX-F 统稿。

## 报告与开发记录

| 文件 | 用途 | 核心内容 |
| --- | --- | --- |
| [module-validation-report.md](module-validation-report.md) | 模块实现与验证报告 | 模块能力演进、双方向演示线路官方来源与参数边界、代表性场景输入/预期/实测对比、全量离线检查结果与生产缺口 |
| [http-integration.json](http-integration.json) | 首轮 HTTP 实测摘录 | 多方案与双课的查询关联、班次、身份票价、攻略追问、调整边界及隔离库发布结果 |
| [ai-development-and-contribution.md](ai-development-and-contribution.md) | 个人 AI 开发记录与成员贡献 | 作业 2 至作业 3 真实提交与交付清单、AI 辅助实施及人工核对修正实例、有效做法与工具局限反思 |
| [假日延误复算](evidence/2026-12-23-假日延误复算-离线.md) | F-002 离线复算明细 | 两个算例六组延误的命中班次、到达时刻、截止排序与临界处理规则，附[复算脚本](evidence/holiday_delay_recalc.py)和[完整输出](evidence/2026-12-23-holiday-delay-recalc.json) |
| [实时数据调研](evidence/2026-12-23-实时数据调研-文档核对.md) | F-003 数据来源核对 | 道路拥堵、公交实时到站、地铁客流限流、校车余座四类数据的官方来源、接入条件与缺口 |
| [接驳改选与延误应对设计](evidence/2026-12-23-接驳改选与延误应对设计.md) | C04、F-002、F-003 后续设计 | 校车上车点改选骑行的五步计算、两阶段改进方案、预期效果与评价方法 |

## 代码与检查证据链接

从 `Assignment-3/Implementation` 执行 `python -B query-design/check_http.py`，复测多方案排序、双课原请求、身份票价、攻略与诊断。首次运行按[联调检查说明](../../Implementation/query-design/README.md#4-核对小程序查询与共用服务)安装依赖。

- 行程计算与演示资料：[query-design 说明](../../Implementation/query-design/README.md) · [演示线路资料与 16 个地点坐标交接](../../Implementation/query-design/data/README.md) · [主线预期结果包](../../Implementation/query-design/data/expected/README.md) · [合成预期结果包](../../Implementation/query-design/expected/README.md)
- 维护后台发布入口：[run_publish.py 说明](../../Implementation/query-design/README.md#维护后台发布入口run_publishpy) · [发布前后对照样例](../../Implementation/query-design/data/expected/04-publish-version-update.json)
- 课表字段转换与跨校区样例：[timetable-mapping 说明](../../Implementation/timetable-mapping/README.md) · [同日跨校区课次样例](../../Implementation/timetable-mapping/samples/cross-campus/README.md)
- 查询交换样例核对：[query-contract 说明](../../Implementation/query-contract/README.md)
