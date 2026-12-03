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
