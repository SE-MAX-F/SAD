# 微信开发者工具与真机复测

## Express HTTP Integration · 已通过

在 PowerShell 执行本机一键启动脚本。脚本位于 Git 忽略的 `tmp\jigo-a3`，从任意目录均可调用。

```powershell
& 'D:\SAD\tmp\jigo-a3\start-jigo.ps1'
```

脚本在当前会话优先使用隔离目录，检查 Node 22.23.5、自带 npm 10.9.9、Python 3.13.17，打印 `where.exe python` 并通过 Node 核对实际子进程解释器。缺少 Express 依赖时执行 `npm ci`，随后执行 `npm run dev`。按 Ctrl+C 停止，脚本退出时还原本次调整的 PATH 和端口变量。端口另选时用 `-Port 3001`，同步改请求地址。 [目标环境复测](environment-retest.json)

在其他电脑上，下载对应 Windows ZIP，并将 Python 3.13.17 NuGet 包解包到项目临时目录，核对 Node ZIP 的官方 SHA-256 及 `tools/python.exe` 的 Python Software Foundation 签名。从仓库根目录按以下命令启动，将两个目录替换为本机路径。 [Node 发布](https://nodejs.org/en/blog/release/v22.23.5) · [Python 官方安装说明](https://docs.python.org/3.13/using/windows.html#the-nuget-org-packages) · [Python 3.13.17 x64 NuGet 包](https://api.nuget.org/v3-flatcontainer/python/3.13.17/python.3.13.17.nupkg)

```powershell
$jigoRuntime = 'D:\SAD\tmp\jigo-a3'
$env:Path = "$jigoRuntime\node-v22.23.5-win-x64;$jigoRuntime\python-3.13.17-nuget\tools;$env:Path"
node --version
npm --version
python --version
where.exe python
cd D:\SAD\Assignment-3\Implementation\server
npm ci
npm run dev
```

保留启动终端，在仓库根目录的另一终端执行。

```powershell
curl.exe -i http://127.0.0.1:3000/health
$querySample = 'Assignment-3/Implementation/query-design/samples/normal/query-request.json'
curl.exe -i -H 'Content-Type: application/json' --data-binary "@$querySample" http://127.0.0.1:3000/api/v1/queries
```

验收要求健康检查返回 HTTP 200 和 `{"status":"ok"}`，同时 normal 查询返回 HTTP 200 和 `overall_state: results`，19:25 到达、耗时 95 分钟、换乘 1 次。更改端口时同步调整 [runtime.js](../../../Implementation/miniprogram/config/runtime.js) 的 `API_BASE_URL`。

若健康通过但查询返回 `service_failed`，且 Express 日志显示 `calculation，1`，核对启动终端中的 `where.exe python` 首项。2026-12-03 实测旧进程解析到 `C:\Python27\python.exe`，计算入口第 1 行的中文文本触发 `SyntaxError: Non-ASCII character '\xe8'`，子进程退出码为 1。停止旧服务，用一键脚本重启后再提交正式 normal。

## Mini Program DevTools Integration

本机已通过 GUI 完成编译与 DT-01 至 DT-06。CLI 在 `D:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat`，IDE 服务端口关闭。以下步骤用于其他组员复现。 [DT-01 至 DT-06 实际结果](devtools-validation.md)

1. 安装微信开发者工具，微信扫码登录。选择「小程序 → 导入」，目录填 `D:\SAD\Assignment-3\Implementation\miniprogram`。AppID 使用团队授权的 AppID 或测试号，本地编译也可使用工具提供的游客选项。保留共享配置的占位值。工具如把真实 AppID 写入共享项目文件，提交前改回 `touristappid`。私有配置路径通过 `.git/info/exclude` 管理。 [微信测试号说明](https://developers.weixin.qq.com/miniprogram/dev/devtools/sandbox.html)
2. 确认 [runtime.js](../../../Implementation/miniprogram/config/runtime.js) 的 `MODE` 为 `API`，地址为 `http://127.0.0.1:3000`。在「详情 → 本地设置」打开本次调试用的「不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书」，再点「编译」。 [团队微信联调说明](../../../Implementation/微信小程序接入与联调说明.md)
3. 点击首页「检查服务连接」。查看调试器 Network 中的 `GET /health`，记录 200 和 `{"status":"ok"}`。
4. 清空 Network 列表，点击「载入 normal 样例」，核对测试起点 O、测试终点 D、2026-11-02 17:50、学生和携带行李。点击「查询方案」，保存仅一条 `POST /api/v1/queries` 和 HTTP 200、`results` 响应。样例资料在 2026-11-30 到期，验收使用固定出发时间。
5. P03 核对 19:25、95 分钟、10 元、1.65 千米、1 次换乘。打开 P04，核对七步、A1810（S1 到 S2）、B1855（S3 到 S4）、`V-DEMO-A1` 和 `E-DEMO-01`。返回 P03 时原方案仍可查看，Network 中无新查询。
6. 从 P03 回到查询页，保留已填 normal 条件。在 Express 终端按 Ctrl+C，再提交，查看「查询请求失败」。用 `start-jigo.ps1` 重启，点「重试查询」，核对原条件、结果恢复和新查询标识。保存编译结果、Network 请求与响应、P03/P04 截图和开发者工具版本。

## WeChat Device Integration · NOT TESTED

1. 用团队授权 AppID 或测试号及有预览权限的微信账号。按团队网络说明取得手机可达的后端地址。现有 Express 固定监听电脑回环地址，设备联调使用团队提供的可访问测试地址，或与 Jambity11 协调局域网监听和访问配置。按常规域名校验运行时使用已配置的 HTTPS 请求域名。 [团队手机联调说明](../../../Implementation/微信小程序接入与联调说明.md#手机联调要准备什么)
2. 将本地 `API_BASE_URL` 指向得到的测试地址，在工具中点「预览」，手机扫码打开并先点「检查服务连接」，确认手机请求成功。
3. 在手机复测 normal 的结果、攻略与返回流程。记录微信版本、设备、网络环境、HTTP 状态和页面截图。定位、地图和学校账号另按团队安排测试。
