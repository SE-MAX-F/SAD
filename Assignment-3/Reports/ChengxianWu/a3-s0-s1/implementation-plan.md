# 普通查询实施与协作记录

负责人 ChengxianWu。S0–S2 工程、Express HTTP、Node 回归和开发者工具验收已完成。

1. 核对两笔后端提交和分支基线，用正式 normal 输入完成 HTTP 验证。
2. 将起终点选择、出发时间和查询恢复迁移到原生 P01/P03/P04，按同一次响应保留攻略数据。
3. 先完成模块、真实 HTTP 和离线算例检查，再用微信开发者工具与真机分别采集记录。 [联调步骤](devtools-runbook.md)

## Issue 草稿

**标题** A3 S0–S2 原生小程序普通查询与攻略联调

**来源与负责人** [作业 3 任务分工](../../../任务分工与交付.md) 12 月 6 日节点，ChengxianWu。

**实现范围** 搭建原生小程序，使用 `wx.request` 调用现有 Express 普通查询接口，保留合成样例测试模式，完成手选起终点、结果比较和同版攻略。

**验收条件** 开发者工具 DT-01 至 DT-06 通过，包括健康请求、一次提交、结果、七步攻略返回和断线重试。真机验证独立记录。工作分支 `feat/a3-miniprogram-user`。

## PR 正文草稿

**标题** feat(miniprogram): 接通 JiGo 原生普通查询、方案比较和同次攻略

### 改了什么

建立 JiGo 原生小程序工程，实现 P01 查询、P03 方案比较和 P04 同次攻略。启动默认使用 API，保留固定 normal MOCK。查询提交关联当前条件与修订，攻略沿用同次方案和资料版本。连接失败时保留输入并提供重试。附运行时配置说明、故障归档和开发者工具验收证据。

### 影响哪里

改动范围为 `Assignment-3/Implementation/miniprogram/` 和 `Assignment-3/Reports/ChengxianWu/a3-s0-s1/`。小程序调用现有 `GET /health` 和 `POST /api/v1/queries`。

### 怎么验证

用 Node 22.23.5、自带 npm 10.9.9 和 Python 3.13.17 启动 Express，发送健康请求和正式 normal 请求。将 `JIGO_API_TEST_URL` 指向服务，在小程序目录运行 `node --test tests/query.test.cjs tests/http-integration.test.cjs`。在实现目录运行 `python -B query-design/samples/normal/check_normal.py`。在微信开发者工具按 DT-01 至 DT-06 验收。 [联调手册](devtools-runbook.md)

### 结果怎样

真实 HTTP 通过。normal 为 19:25、95 分钟、10 元、1.65 千米、换乘 1 次。攻略七步含 A1810、B1855、`V-DEMO-A1` 和 `E-DEMO-01`。Node 13/13、Python normal 28/28、开发者工具 DT-01 至 DT-06 通过。真机 NOT TESTED。 [收尾报告](s2-closeout-report.md) · [截图和 Network 证据](devtools-validation.md)

## 暂存范围

共享项目配置已恢复 `touristappid`。本地私有配置由 `.git/info/exclude` 排除，`node_modules` 和 `tmp/jigo-a3` 按忽略规则保留在本地。以下命令供正式提交时从仓库根目录执行。本轮暂存区为空。

```powershell
git add -- Assignment-3/Implementation/miniprogram/ Assignment-3/Reports/ChengxianWu/a3-s0-s1/
```

取得正式 Issue 编号后关联，完整解决该 Issue 时填写 `Closes #编号`，提交组员复核。 [仓库 PR 模板](../../../../.github/pull_request_template.md)
