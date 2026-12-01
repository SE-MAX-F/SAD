# normal 首次联调样例包（合成测试数据）

## 结论

本目录存放作业 3 首次开发联调用的 `normal` 合成样例包，将作业 2 基线（[fixtures.json](../../fixtures.json) 与 [query-examples.json](../../../../../Assignment-2/Interfaces/query-examples.json)）整理为可直接复算、可直接用于接口联调与前端页面开发的三份独立 JSON 文件，并附只读核验脚本。

- **适用对象**：Jambity11（`POST /api/v1/queries` 接入与逐字段比对）、ChengxianWu（小程序查询、比较与攻略页面联调）、SE-MAX-F（版本字段对齐）。
- **核心核对指标**：班次 `A1810` → `B1855`；**19:25 到达**（`2026-11-02T19:25:00+08:00`）、**耗时 95 分钟**（`5700` 秒）、**换乘 1 次**、**步行 1.65 千米**（`1650` 米）、**总费用 10 元**（`1000` 分），保留一般预约缺项 `reservation_channel`。
- **数据边界**：全部地点、坐标、班次、费用、步行时长与来源均为**合成测试数据**，不代表真实运营资料；演示线路选定后另在 `query-design/data/demo-route.json` 提供真实有来源资料。

## 使用步骤与检查命令

### 1. 运行本地核验

在 `Assignment-3/Implementation` 目录下执行（Python 3.13+，仅标准库，不写入任何文件）：

```powershell
python -B query-design/samples/normal/check_normal.py
```

在仓库根目录执行：

```powershell
python -B Assignment-3/Implementation/query-design/samples/normal/check_normal.py
```

脚本按顺序检查四类内容：
1. 三份 JSON 与 [fixtures.json](../../fixtures.json) 及 [query-examples.json](../../../../../Assignment-2/Interfaces/query-examples.json) 的 `normal` 基线一致；
2. 地点与路段端点连续（`O → S1 → S2 → S3 → S4 → D`）；
3. 直接调用 [calculator.py](../../calculator.py) 的 `calculate`、`summarize`、`rank` 实算，并将结果按 `plan-data.json` 端点和来源投影为完整响应，逐字段核对等于 `expected-response.json`；
4. 复核时间轴连续、耗时累计、费用完整、反馈版本绑定与排序覆盖。

### 2. 各成员对接方式

1. **Jambity11（Express 后端）**：
   - 将 [query-request.json](query-request.json) 作为 `POST /api/v1/queries` 的联调请求体。
   - 结合 [plan-data.json](plan-data.json) 调用计算模块（`plan-data.json` 中 `plans[0]` 与 `calculator.calculate` 输入直接兼容），将实际返回与 [expected-response.json](expected-response.json) 逐字段核对。
   - 查询无结果、查询失败与自然语言缺项补问沿用 [query-examples.json](../../../../../Assignment-2/Interfaces/query-examples.json) 对应 `case_id` 的返回样例。
2. **ChengxianWu（微信小程序）**：
   - 先直接使用 [query-request.json](query-request.json) 和 [expected-response.json](expected-response.json) 搭建查询、比较与攻略页面。
   - Express 的 `POST /api/v1/queries` 可用后，用同一组查询条件复测页面展示的到达时刻、耗时、步行距离、换乘次数、票价、预约渠道缺项与来源版本。

## 样例文件清单

| 文件 | 用途 | 来源与兼容说明 |
| --- | --- | --- |
| [plan-data.json](plan-data.json) | 班次数据（班次、运行日、上下车点、步行、费用、资格及来源） | 以 `fixtures.json` 的 `plan` 为核心计算字段，补充 `query-examples.json` 的 `O`/`D`、`S1`—`S4` 上下车点、`W-MIDDLE`、`WE-1`/`WE-4`/`WE-7`、`C-DEMO-A`、`I-DEMO-A1` 及 `E-DEMO-01` 来源元数据；`plans[0]` 可直接传入 `calculator.calculate` |
| [query-request.json](query-request.json) | 查询条件（规范化请求体） | 与 `query-examples.json` 中 `case_id="normal"` 的 `request` 完全一致，符合[查询输入与结果约定](../../../../../Assignment-2/Interfaces/查询输入与结果约定.md)第 2 节 |
| [expected-response.json](expected-response.json) | 预期结果（完整响应体） | 与 `query-examples.json` 中 `case_id="normal"` 的 `response` 完全一致，符合[查询输入与结果约定](../../../../../Assignment-2/Interfaces/查询输入与结果约定.md)第 3 节 |
| [check_normal.py](check_normal.py) | 只读离线复算与一致核验脚本 | 校验基线一致、调用 `calculator.py` 复算并逐字段比对 `expected-response.json` |

## 逐段核对明细

| 步骤 | 类型 | 起止地点 | 起止时间（+08:00） | 耗时（秒） | 说明 |
| ---: | --- | --- | --- | ---: | --- |
| 1 | `walk` | `O → S1` | `17:50:00 → 18:02:00` | 720 | 步行 800 米；到站 18:02 晚于 `A1800`（18:00），跳过该班次 |
| 2 | `wait` | `S1 → S1` | `18:02:00 → 18:10:00` | 480 | 等候 `L1` 首段可衔接班次 `A1810` |
| 3 | `ride` | `S1 → S2` | `18:10:00 → 18:40:00` | 1800 | `L1` / `A1810`，计费项 `F1` = 600 分（6 元） |
| 4 | `walk` | `S2 → S3` | `18:40:00 → 18:48:00` | 480 | 中间步行 `W-MIDDLE`，500 米；到站 18:48 晚于 `B1845`（18:45） |
| 5 | `wait` | `S3 → S3` | `18:48:00 → 18:55:00` | 420 | 等候 `L2` 可衔接班次 `B1855` |
| 6 | `ride` | `S3 → S4` | `18:55:00 → 19:20:00` | 1500 | `L2` / `B1855`，计费项 `F2` = 400 分（4 元） |
| 7 | `walk` | `S4 → D` | `19:20:00 → 19:25:00` | 300 | 步行 350 米；最终 19:25 到达 |

## 验证范围边界

- **已覆盖**：离线合成算例复算、请求与响应字段一致性、步骤时间轴与费用累计、版本与来源关联。
- **未覆盖**：HTTP 接口接入（`POST /api/v1/queries`）、SQLite 版本读取、高德真实步行接口、微信开发者工具与真机页面渲染；以上随对应联调阶段分别记录。
