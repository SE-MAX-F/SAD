# Express 能力与 HTTP 验证

在 `Implementation/server` 执行 `npm ci` 和 `npm run dev`。开发服务器通过 `node --watch server.js` 监听 `127.0.0.1:3000`，端口由 `PORT` 覆盖。联调使用终端 PATH 中的 Python 3.12.7。 [实际响应](express-http.json)

| 能力 | 现有入口与实际表现 |
| --- | --- |
| 状态页 | `GET /` 提供 `status.html`，页面请求健康检查 |
| 健康检查 | `GET /health` 实测 HTTP 200，`{"status":"ok"}` |
| 普通查询 | `POST /api/v1/queries` 实测 HTTP 200、`results`。取固定 normal 条件，19:25 到达、5700 秒、1 次换乘、1650 米、1000 分、7 个步骤 |
| 取时和请求关联 | `departure_intent=now` 实测由服务端填入上海时间。规范化请求固定时刻。服务端回传 `query_id` 和 `request_revision`，每次生成新 `result_id` |
| 外层错误 | 实测缺外层字段返回 HTTP 400 `INVALID_REQUEST`，畸形 JSON 返回 HTTP 400 `INVALID_REQUEST_BODY`。JSON 中间件的 4xx 使用后一个错误码 |
| 查询业务状态 | 已实测 HTTP 200 的 `needs_input`、`no_match`、`service_failed`。指定缺失班次文件实测 `retry_query/data`。默认 Python 2.7 启动实测 `retry_query/calculation` |
| 攻略 | 普通查询返回步骤、来源和版本。独立攻略读取和版次核对接口尚未挂载 |
| 课表与诊断试算 | Python `--mode timetable` 和 `--mode trial` 已存在，Express 当前仅挂载 `query` 模式 |
| AI 与反馈 | 独立 AI 试验已入库，当前 Express 入口未挂载 AI 或反馈路由 |

Express 通过 `execFile` 执行 `python -B run_query.py --mode query --result-id <id>`，UTF-8 JSON 经 stdin/stdout 交换，计算调用超时 10 秒。CLI 业务结果退出码为 0，进程出错写 stderr。默认使用 normal 班次数据，可用 `JISHICHUFA_PLAN_DATA` 覆盖。 [Express 路由](../../../Implementation/server/query.js) · [计算入口说明](../../../Implementation/query-design/README.md)
