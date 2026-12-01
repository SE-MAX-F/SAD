# 人工复算正确结果集（合成测试数据）

## 结论

本目录存放作业 3 四个核心场景的人工复算正确结果集，每个文件写明输入条件、手算推导过程与预期输出，并附只读复算脚本 [check_expected.py](check_expected.py)，供 Jambity11 核对查询接口输出与 AI 结果解释的事实准确性。全部交通资料为**合成测试数据**，不代表真实运营资料。

## 检查命令与使用方式

在 `Assignment-3/Implementation` 目录下执行（Python 3.13+，仅标准库，不写入文件）：

```powershell
python -B query-design/expected/check_expected.py
```

- **Jambity11（解释核对与接口复测）**：
  - 使用 `01`–`03` 核对正常行程、到达期限受阻（含诊断、试算与采纳确认）及费用缺项的接口返回数值；
  - 使用 [04-explanation-facts.json](04-explanation-facts.json) 的 `facts`、`required_points`、`required_limitations` 与 `forbidden_claims` 核对六类场景的解释输出，按 `error_categories`（`数值错误`、`比较错误`、`遗漏限制`、`无依据建议`、`表达不清`）归类留存记录。

## 场景索引

| 文件 | 场景 | 核心人工复算结论 |
| --- | --- | --- |
| [01-normal.json](01-normal.json) | 正常两段行程 | 选 `A1810` → `B1855`；95 分钟（`5700s`）、19:25 到达、步行 1.65 千米（`1650m`）、换乘 1 次、总费用 10 元（`1000` 分），保留一般预约缺项 `reservation_channel` |
| [02-deadline-blocked.json](02-deadline-blocked.json) | 到达期限受阻 | 截止 19:15 时最早 19:25 到达（晚 600 秒，末段 `L2`），经试算验证建议 `17:48` 出发（`A1800` → `B1845`，19:15 到达，余量 0 秒）；覆盖 17:47 采纳成功、17:49 过时拒绝、17:50 最早离开下界拒绝及 18:00 不可达（缺口 5100 秒、`trial_adjustment=null`） |
| [03-unknown-fare.json](03-unknown-fare.json) | 费用缺项 | 第二段票价未知时已知小计 6 元（`600` 分）、总费用 `null`、`fare_complete=false`；按费用排序归入 `unranked`，按耗时排序正常参与排名 |
| [04-explanation-facts.json](04-explanation-facts.json) | AI 解释事实核对 | 覆盖正常、跨午夜、费用缺项、压线到达、可验证调整及无可行调整 6 类场景，给出结构化 `facts` 清单、必须要点、必须说明限制与禁止结论 |

## 验证范围边界

- **已覆盖**：离线合成数据下的手算步骤核对、与 [run_query.py](../run_query.py)（`run_query` / `run_trial`）实算一致性检查。
- **未覆盖**：真实模型调用（DeepSeek API）、真实跨校区演示线路资料及前端页面展示验证。
