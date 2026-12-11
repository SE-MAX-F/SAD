# 济时出发 · 微信小程序用户端

## 运行普通查询

使用 Node.js 22.23.5、自带 npm 和 Python 3.13.x。在 Windows 上可按[联调手册](../../Reports/ChengxianWu/a3-s0-s1/devtools-runbook.md)配置隔离运行时。Express 按启动终端的 PATH 查找 `python`。从仓库根目录执行。

```powershell
node --version
npm --version
python --version
where.exe python
cd Assignment-3/Implementation/server
npm ci
npm run dev
```

用微信开发者工具导入本目录，使用有权限的 AppID 或测试号。开发默认配置为 `API`、`http://127.0.0.1:3000`、15 秒请求超时。开启本地请求调试后，依次点击「检查服务连接」「载入 normal 样例」「查询方案」「查看此方案攻略」。应看到 19:25、95 分钟、1 次换乘和七步攻略。地点和班次均为团队合成样例。 [微信联调步骤](../../Reports/ChengxianWu/a3-s0-s1/devtools-runbook.md)

## 开发与检查

- `pages/query`、`pages/results`、`pages/guide` 为查询、比较及攻略页。
- `services/http.js` 封装 `wx.request`。API 查询失败时保留条件，并在结果页提供恢复操作。
- `domain` 和 `state/query.js` 整理字段、展示数据并校验请求关联。攻略沿用当前所选方案的步骤和版本。
- 独立开发时可在 `config/runtime.js` 把 `MODE` 改为 `MOCK`，用「载入 normal 样例」运行。联调前切回 `API`。
- 样例源文件位于相邻计算模块。更新正式样例后，在本目录执行 `node tools/sync-fixture.cjs`，同步小程序包内 JavaScript 副本。 [团队 normal 样例](../query-design/samples/normal/README.md)

从本目录执行模块测试。

```powershell
node --test tests/query.test.cjs
```

Express 启动后执行真实 HTTP 联调测试。

```powershell
$env:JIGO_API_TEST_URL = 'http://127.0.0.1:3000'
node --test tests/query.test.cjs tests/http-integration.test.cjs
```

HTTP 测试用 Node 替身调用页面逻辑和发起真实 HTTP 请求。微信平台实际编译及 `wx.request` 证据按操作手册采集。 [阶段报告](../../Reports/ChengxianWu/a3-s0-s1/stage-report.md)

## 正式用户端联调

P01 的自然语言文本框默认调用正式解析。课表区点「导入团队演示课表」，或填写包含 `date`、`start_time`、`end_time`、`campus`、`room` 的规范化课次 JSON。缺项按服务返回的字段补齐后重新导入。选择课程、生成条件、核对时间窗口并确认后进入 P03。课表过期时重新导入。

P03 显示受阻路段、迟到时长及试算依据。可采纳项需要再次确认才会重新查询。P04 的乘车段追问显示正式资料模板回答，依据来自原攻略版本。 [首轮集成与测试命令](../../Reports/ChengxianWu/a3-s3/A3-INTEGRATION-01.md)

## 运行 S3 合成回归

保持 `config/runtime.js` 的 `MODE: 'API'`。P01 的合成入口用于回归，普通查询继续由 Express 计算。

1. **自然语言。** 用默认 normal 后端启动项目，点「启用 natural-v1 合成输入」→「完整需求」→「发送需求」。应直接进入 P03，看到 19:25 到达及解释状态。从空白表单发送「缺出发时间」，输入「17:50出发」后应自动续查。返回 P01，可用「修改出发时间」或「修改目的地」验证只更新对应字段。四类样例文本由按钮填入。
2. **课表。** Express 使用 `query-design/data/demo-route.json`。点「合成回归样例」，填「学生」，选择嘉定前课与四平后课，预览后确认。P03 应显示 11:00、11:31、13:15 到达。只选后课时，先在 P01 选择嘉定起点并设置 2026-11-06 12:30 出发，确认预览保留该出发条件。「合成缺项样例」用于给后课手动补填 14:00。
3. **检查。** `node --test tests/query.test.cjs tests/s3.test.cjs` 执行离线检查。完整 HTTP 检查须同时启动 normal 与演示资料两个 Express 进程，各自设置 `PORT`。在小程序目录运行以下命令，按实际端口填写地址。

```powershell
$env:JIGO_API_TEST_URL = 'http://127.0.0.1:33147'
$env:JIGO_DEMO_API_TEST_URL = 'http://127.0.0.1:33148'
node --test tests/query.test.cjs tests/http-integration.test.cjs tests/s3.test.cjs
```

`tools/sync-fixture.cjs` 同步 normal 与 `courses-v1`。课程来源为团队课次样例，校区坐标来自团队演示查询样例，`natural-v1` 只识别页面列出的合成语句及对应补问答案。 [S3 审计、接口与验收范围](../../Reports/ChengxianWu/a3-s3/只读审计与实施计划.md)

微信模拟器验收按 S3-DT-01 至 S3-DT-08 操作。手册列出双后端启动命令、`API_BASE_URL` 切换方式、所有合成语句、Network 检查和截图命名。 [S3 微信模拟器验收手册](../../Reports/ChengxianWu/a3-s3/S3微信模拟器验收手册.md)
