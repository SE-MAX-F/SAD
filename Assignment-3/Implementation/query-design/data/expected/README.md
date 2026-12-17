# 演示主线预期结果包：嘉定校区 → 四平路校区

## 结论

本目录提供期末主流程演示线路**「嘉定校区 → 四平路校区」**（基于 [demo-route.json](../demo-route.json)）的 5 份可人工复算预期结果与只读校验脚本 [check_demo_expected.py](check_demo_expected.py)，直接服务于 Express 联调复测、小程序结果与诊断展示、后台 P07 改班次发布核对以及 AI 结果解释事实一致性评估。

- 既有合成数据复算包见 [query-design/expected/](../../expected/README.md)（保持原状不变）。
- 本目录全部发车时刻、上下车点、运行规则、资格预约与校车票价取自 2026-12-03 核验的同济嘉定校区管委办官方资料，北安跨线票价（2 元）按 2026-12-14 实乘核实补齐；昌吉东路地铁方案的路径、站内换乘、首末班车与 10 元票价取自 2026-12-17 上海地铁官方查询，步行取 OpenStreetMap 步行路线；到达时刻与首末段步行耗时采用 `demo-route.json` 单列的离线演示参考参数。

## 检查命令

在 `Assignment-3/Implementation` 目录下执行（Python 3.13+，仅标准库，不写入文件）：

```powershell
python -B query-design/data/expected/check_demo_expected.py
```

## 场景索引与交接用途

| 文件 | 场景 | 核心预期结论 | 对接方 |
| --- | --- | --- | --- |
| [01-timetable-cross-campus.json](01-timetable-cross-campus.json) | 选课跨校区正常查询（`2026-11-06` 周五 `09:40 → 14:00`） | 串联 [courses.json](../../../timetable-mapping/samples/cross-campus/courses.json) 产出 `earliest` 条件；四条方案均适用，按耗时排：教师班车 `10:00`（80 分，须预约）→ 北安跨线 `10:10`（111 分，2 元）→ 昌吉东路地铁（11 号线 `10:15`、10 号线 `11:08`，`11:42` 到达，122 分，10 元）→ 定班车 `12:15`（215 分，无需预约） | Jambity11、ChengxianWu |
| [02-deadline-diagnosis-trial.json](02-deadline-diagnosis-trial.json) | 最晚到达受阻诊断、试算与采纳确认 | 覆盖部分受阻（`12:15→14:30`，北安跨线 `13:51` 与昌吉东路地铁 `14:18` 适用、双校车输出试算建议）、全部受阻可提前（`12:25→13:45`，昌吉东路地铁最早 `14:30` 到达、建议 `11:41` 出发，含 `12:08` 采纳成功、`12:12` 过时拒绝与 `12:15` 最早离开下界拒绝）以及无当日可行调整（`06:30→07:10`） | Jambity11、ChengxianWu |
| [03-unknown-fare-and-identity.json](03-unknown-fare-and-identity.json) | 费用排序与身份筛选 | 学生乘北安跨线 2 元排第一，两条 5 元校车按耗时排序，10 元地铁排最后。教职工三条班车与北安跨线均为 2 元，教师班车耗时最短排第一。`visitor` 与 `identity_category=null` 时北安跨线和昌吉东路地铁适用，未填身份时标记 `can_add_identity`，公共交通赶不上时提示补填身份 | Jambity11、ChengxianWu |
| [04-publish-version-update.json](04-publish-version-update.json) | 后台 P07 改班次与新旧版本对比 | `16:26` 出发时原版 `V-JD-SP-SHUTTLE-1`（`16:30`）定班车不可乘；发布 `V-JD-SP-SHUTTLE-2`（改至 `16:40`）后命中 `JD-SP-DB-1640`（`17:40` 到达，74 分钟）跃居耗时第 1 位（昌吉东路地铁 `18:28` 到达，发布前后均排在教师班车之后），旧攻略保留 `V-JD-SP-SHUTTLE-1` 触发资料变化提示 | SE-MAX-F、Jambity11、ChengxianWu |
| [05-explanation-facts.json](05-explanation-facts.json) | AI 解释与攻略追问事实核对基准 | 覆盖上述 5 类演示场景的结构化 `facts`、`required_points`、`required_limitations`、`forbidden_claims` 与 5 类错误归类 | Jambity11 |
