# JiGo A3-S2 联调收尾

**A3_S2_COMPLETE_READY_FOR_S3**

2026-12-03 核对 ChengxianWu 实际保存的 14 张截图。微信开发者工具 DT-01 至 DT-06 通过，涵盖编译、健康请求、单次查询、结果、同次攻略返回及断线恢复。微信真机 NOT TESTED。 [分项证据与截图索引](devtools-validation.md)

| 项目 | 结果 |
| --- | --- |
| Runtime Alignment | Node 22.23.5、自带 npm 10.9.9、Python 3.13.17。再次核对 3000 端口的 Express 进程来自目标 Node 目录，且其 PATH 命中目标 Python |
| Express HTTP Integration | 健康和正式 normal 均为 HTTP 200，查询业务状态为 `results`，回传查询标识、修订并生成独立结果标识 |
| Node Module Regression | 13/13 通过，含真实 Express HTTP 和页面模块链路。另核对失败后重试的完整条件和新查询标识 |
| Python Normal Calculation | 28/28 通过 |
| Mini Program Compilation | 在微信开发者工具 2.02.2609250 Stable 按 Ctrl+R 后，模拟器重新加载原生查询首页 |
| Mini Program DevTools Integration | DT-01 至 DT-06 通过。字段和次数的证据来源见分项表 |
| WeChat Device Integration | NOT TESTED |
| Git Delivery Readiness | PR 正文与暂存范围就绪，共享 AppID 为 `touristappid`，本地私有配置保留 |

## 运行时问题归档

旧 Express 使用进程 PATH 中的 `C:\Python27\python.exe`。用旧进程环境复跑 `run_query.py` 时，第 1 行中文使 Python 2.7 抛出 `SyntaxError: Non-ASCII character '\xe8'`，退出码为 1。Express 将其记录为 `calculation，1`，请求业务状态为 `service_failed`。旧服务的 `/health` 仍返回 HTTP 200。

通过 `D:\SAD\tmp\jigo-a3\start-jigo.ps1` 以会话级 PATH 启动目标运行时，校验 Node 实际调用的 Python。修复后正式 normal 为 19:25 到达、95 分钟、10 元、1650 米、换乘 1 次，班次 A1810、B1855，版本 `V-DEMO-A1`，来源 `E-DEMO-01`。隔离运行时、脚本与原始诊断日志均留在 Git 忽略目录。初次目标环境 HTTP 证据另有归档。 [启动与复测](devtools-runbook.md) · [初次目标环境实测](environment-retest.json)

## 回归与交付

使用目标环境执行 `node --test tests/query.test.cjs tests/http-integration.test.cjs`（从小程序目录）和 `python -B query-design/samples/normal/check_normal.py`（从实现目录）。本机复测日志位于 `tmp/jigo-a3/final-node.tap`、`final-http.json`、`final-python.txt` 和 `final-retry-check.json`。

`feat/a3-miniprogram-user` 的 HEAD 与 `origin/main` 同为 `f1ec0dc`。本轮更新六份个人文档和小程序共享项目配置。原截图、私有配置、业务代码、后端、计算、正式接口和团队 CI 保持原样。提交范围见阶段计划，当前 Git 暂存区为空。阶段完成后交组员复核，本轮保持 S3 未开工。 [PR 正文及暂存范围](implementation-plan.md#pr-正文草稿)
