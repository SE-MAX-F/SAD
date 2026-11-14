# DeepSeek 出行条件解析试用

## 提示词与样例已更新，尚未重跑

2026-11-14 按最新查询规则修改了提示词、样例与程序校验：最晚到达现在是支持的条件，不再列入不支持要求；新增出发模式与最晚到达字段，样例增至九条（新增“附加最晚到达”“最早可离开加最晚到达”“仅最晚到达补问”，“不支持”样例改为范围外的购票要求）。程序校验用 [check_validation.py](check_validation.py) 的 7 项离线断言核对（含出发与最晚到达相等时保留零长度窗口、与课表转换一致，早于出发才拒绝），没有调用真实模型。因此，下文及 `runs/` 中的 2026-11-06 记录对应旧提示词和旧六条样例，其中“不支持要求”一例不代表现行规则，须重跑后才能更新。

## 本次测了什么

2026-11-06 使用个人 Key 调用 `deepseek-flash`，执行六次独立的条件解析和一次合成行程解释。六个解析样例的已有条件由脚本设置，没有串联补问、回答和修改流程，也没有执行路线查询。

逐例的已有条件、用户输入、模型返回和程序处理见[正文第 6.4 节](../../../Assignment-2/架构与服务设计.md#64-官方-api-小范围试用结果)。其中，缺少日期时间由程序识别；“去虹桥”的消歧问题由模型生成。

原始记录：[完整需求](runs/20261106-205412-793758/complete.json)、[复用条件](runs/20261106-205412-793758/context.json)、[日期时间缺失](runs/20261106-205412-793758/missing_time.json)、[地点歧义](runs/20261106-205412-793758/ambiguous.json)、[修改时间](runs/20261106-205412-793758/modify.json)、[不支持要求](runs/20261106-205412-793758/unsupported.json)、[行程解释](runs/20261106-205412-793758/explanation.json)。

七次生成调用共使用 4,855 Token。耗时与用量见[汇总](runs/20261106-205412-793758/summary.json)，[结果页](runs/20261106-205412-793758/evidence.html)及[截图](runs/20261106-205412-793758/条件解析试用结果.png)保留本次逐例核对。

## 运行步骤

在仓库根目录配置 `.env.ai.local`，格式参照本目录的 [.env.example](.env.example)。实际 Key 文件由 Git 忽略，运行日志不保存请求授权头。

使用 Python 标准库执行：

```powershell
python Assignment-3/Implementation/ai-service-trial/run_trial.py
```

程序先调用 `/models` 检查配置的模型，再依次执行六条解析和一条解释。每次运行新建时间戳目录，不覆盖旧结果；调用失败时停止，不自动重试。每次生成请求使用 JSON 模式、关闭思考、输出上限 1,024 Token，单次网络等待为 15 秒。

只重跑指定样例时使用：

```powershell
python Assignment-3/Implementation/ai-service-trial/run_trial.py --case modify --skip-explanation
```

重跑会再次调用产品 API，产生对应实际用量。

## 解析与校验方式

[cases.json](cases.json)保存输入和事先确定的预期。提示词只接收输入，不接收预期答案。[parse-prompt.txt](parse-prompt.txt)约束模型只输出本次条件变更、明确清除项、地点歧义及不支持要求。

提示词已说明偏好映射、日期规则和最晚到达限制的处理，修改时间的测试句与提示词示例相同。因此，字段符合预期只说明这些给定输入按约定输出；不同措辞和重复调用的表现尚未检查。

程序把变更合并到已有条件，校验字段、日期时间、地点候选和偏好，再确定缺项及处理状态。身份只在用户明确表达时写入，六个样例不额外构造资格补问。

`departure_date` 和 `departure_time` 是本次解析的中间字段；进入正式查询前需合成为带时区的 `departure_at`。地点暂为候选名称，完整地点对象及坐标由程序补齐，不能将本目录的名称投影直接当作完整查询接口请求。

相对日期参照固定为 `2026-11-06T10:00:00+08:00`，因此样例中的“明天”为 11 月 7 日。该参照与日志中的真实执行时间分别记录，保证样例可复查。

解释请求使用仓库已有的[正常行程交换样例](../../../Assignment-2/Interfaces/query-examples.json)。它检验对给定指标的解释与引用，路线、班次及费用来自合成计算算例。

## 证据文件

每个样例记录请求正文、预期、API 返回、处理耗时、字段检查和合并结果。汇总记录服务商、接口、模型列表、Token、执行时间及调用程序、提示词和样例的 SHA-256。

首个[连接记录](runs/20261106-205310-483957/models.json)是本机沙箱在连接前阻止套接字的结果；取得外网执行权限后完成本次调用。该记录不计作 DeepSeek 服务故障或模型生成调用。

由实际记录重新生成展示页：

```powershell
python Assignment-3/Implementation/ai-service-trial/build_evidence.py Assignment-3/Implementation/ai-service-trial/runs/20261106-205412-793758
```

报告截图由 Chrome 无界面模式打开本地展示页后截取。截图摘要可与同目录 JSON 返回逐项对照。

## 接口依据

调用方式依据 [DeepSeek 官方接入说明](https://api-docs.deepseek.com/)、[JSON 输出说明](https://api-docs.deepseek.com/guides/json_mode/)和[思考模式说明](https://api-docs.deepseek.com/guides/thinking_mode/)，查阅日期为 2026-11-06。
