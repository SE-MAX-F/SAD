# 多方案查询合成样例包（合成测试数据）

## 结论

本目录提供用于验证 [run_query.py](../../run_query.py) 多方案遍历、偏好排序、未知费用分组及状态聚合规则的合成多方案资料集（3 条 `O → D` 方案 + 1 条 `X → Y` 非目标方向方案）。全部地点、班次、费用、步行时长与来源均为**合成测试数据**，不代表真实运营资料。

## 运行命令

在 `Assignment-3/Implementation` 目录下执行：

```powershell
Get-Content -Raw -Encoding UTF8 query-design/samples/multi-plan/query-request.json | python -B query-design/run_query.py --mode query --data query-design/samples/multi-plan/plan-data.json
python -B query-design/check_run_query.py
```

## 方案指标对照（`O → D`，`2026-11-02T17:50:00+08:00` 出发）

| 方案 | 资格 | 班次 | 到达时间 | 总耗时 | 步行距离 | 换乘 | 费用 |
| --- | --- | --- | --- | --- | --- | ---: | --- |
| `P-DEMO-A`（`V-DEMO-A1`） | 仅 `student`/`staff` | `A1810` → `B1855` | `19:25:00` | 95 分钟（`5700s`） | 1.65 千米（`1650m`） | 1 | 10 元（`1000` 分，完整） |
| `P-DEMO-B`（`V-DEMO-B1`） | 不限身份 | `D1815`（直达） | `19:32:00` | 102 分钟（`6120s`） | 1.20 千米（`1200m`） | 0 | 8 元（`800` 分，完整） |
| `P-DEMO-C`（`V-DEMO-C1`） | 不限身份 | `C1810` → `C1858` | `19:28:00` | 98 分钟（`5880s`） | 1.50 千米（`1500m`） | 1 | 已知小计 6 元，总费用 `null`（缺项） |
| `P-DEMO-OTHER`（`X → Y`） | 不限身份 | `X1800` | — | — | — | — | 不匹配 `O → D`，结果及 `sources` 中不出现 |

## 排序与状态验证重点

- **默认无偏好（`preferences=[]`）**：按耗时升序，`preferences_used=["duration_s"]`，`ranked=["I-DEMO-A1", "I-DEMO-C1", "I-DEMO-B1"]`，`unranked=[]`。
- **按费用排序（`preferences=["total_fare_fen"]`）**：`ranked=["I-DEMO-B1", "I-DEMO-A1"]`，费用未知的 `I-DEMO-C1` 单列在 `unranked`。
- **多偏好优先级（`preferences=["transfer_count", "duration_s"]`）**：`ranked=["I-DEMO-B1", "I-DEMO-A1", "I-DEMO-C1"]`。
- **身份差异与补填**：`identity_category="visitor"` 时 `P-DEMO-A` 判为 `ineligible`、`B`/`C` 仍为 `applicable`；`identity_category=null` 时因 `P-DEMO-A` 受限映射为整体 `needs_input`。
- **混合状态聚合优先级**：有适用方案且含失败/资料不足候选时返回 `results` + `coverage_complete=false`；无适用方案时严格按 `service_failed` > `data_insufficient` > `no_match` 确定整体状态并保留逐候选原因。
