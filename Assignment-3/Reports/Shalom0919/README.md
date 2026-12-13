# 出行资料、课表转换与行程计算材料索引（Shalom0919）

## 结论

12 月 13 日完成[首轮查询联调](module-validation-report.md#四第-13-周共用服务联调)。双课查询与小程序原记录一致，教职工校车票价与预约提示已修正。材料按[报告分工](../../任务分工与交付.md#报告分工)整理，供 12 月 18 日演示版本复测后交接。

## 报告与开发记录

| 文件 | 用途 | 核心内容 |
| --- | --- | --- |
| [module-validation-report.md](module-validation-report.md) | 模块实现与验证报告 | 模块能力演进、双方向演示线路官方来源与参数边界、代表性场景输入/预期/实测对比、全量离线检查结果与生产缺口 |
| [http-integration.json](http-integration.json) | 首轮 HTTP 实测摘录 | 多方案与双课的查询关联、班次、身份票价、攻略追问、调整边界及隔离库发布结果 |
| [ai-development-and-contribution.md](ai-development-and-contribution.md) | 个人 AI 开发记录与成员贡献 | 作业 2 至作业 3 真实提交与交付清单、AI 辅助实施及人工核对修正实例、有效做法与工具局限反思 |

## 代码与检查证据链接

从 `Assignment-3/Implementation` 执行 `python -B query-design/check_http.py`，复测多方案排序、双课原请求、身份票价、攻略与诊断。首次运行按[联调检查说明](../../Implementation/query-design/README.md#4-核对小程序查询与共用服务)安装依赖。

- 行程计算与演示资料：[query-design 说明](../../Implementation/query-design/README.md) · [演示线路资料与 16 个地点坐标交接](../../Implementation/query-design/data/README.md) · [主线预期结果包](../../Implementation/query-design/data/expected/README.md) · [合成预期结果包](../../Implementation/query-design/expected/README.md)
- 维护后台发布入口：[run_publish.py 说明](../../Implementation/query-design/README.md#维护后台发布入口run_publishpy) · [发布前后对照样例](../../Implementation/query-design/data/expected/04-publish-version-update.json)
- 课表字段转换与跨校区样例：[timetable-mapping 说明](../../Implementation/timetable-mapping/README.md) · [同日跨校区课次样例](../../Implementation/timetable-mapping/samples/cross-campus/README.md)
- 查询交换样例核对：[query-contract 说明](../../Implementation/query-contract/README.md)
