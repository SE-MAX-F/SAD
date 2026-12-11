# DeepSeek 本地真实联调

本地 Express 使用 `127.0.0.1:3000`、团队 `demo-route.json` 和独立测试反馈库。官方 `GET /models` 返回 HTTP 200，模型清单包含 `deepseek-flash`。联调样例为合成出行需求，阶段报告只保留脱敏数据。

| 场景 | 实际结果 |
| --- | --- |
| 完整需求 | 解析 HTTP 200，1133 ms，`query_ready`。使用返回的查询请求执行一次普通查询，HTTP 200，155 ms。嘉定至四平路，09:40 出发、14:00 前到达，首条方案 11:00 到达。 |
| 未来日期补问 | 输入 2026-12-14 的出行需求，解析 HTTP 200，976 ms，返回 `needs_input`，询问 `departure_time`。回复 09:40 后解析 1049 ms，返回 `query_ready`，续查 174 ms，取得方案。 |
| 解释与攻略 | 解释 HTTP 200，986 ms，`ready`。同次攻略 HTTP 200，3 ms，`ready`。模拟器显示首条方案解释，并打开同次教师班车攻略。 |
| 修改条件 | 改为 10:00 出发。解析 HTTP 200，954 ms，普通查询 HTTP 200，212 ms，取得方案。 |
| 模型失败恢复 | 前一轮模拟器已捕获 HTTP 502 后保留手动入口。本次未重新注入故障。 |

Express 耗时包含本地处理和模型调用。Express 业务响应未携带用量，因此另用同一 Python 服务执行两次独立模型调用。解析 900.5 ms、1117 tokens，解释 767.8 ms、250 tokens，各返回 HTTP 200。 [HTTP 请求响应](express-deepseek-local.json) · [独立模型回执](deepseek-model-receipts.json)

模拟器已实测完整需求、结果解释和攻略。补问模拟器验收在自动输入误粘贴敏感内容后中止。相关截图已从证据目录删除，已刷新模拟器并通知凭据持有人撤销原 Key。该轮补问截图和后续页面操作保持 PENDING。 [完整需求结果与解释](devtools-evidence/S3C-LIVE-A-query-explanation.jpg) · [同次攻略](devtools-evidence/S3C-LIVE-C-guide.jpg)
