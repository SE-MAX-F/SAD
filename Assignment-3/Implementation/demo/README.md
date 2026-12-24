# 济时出发 · Windows 演示环境

**第一次使用，先安装依赖，再启动。** 只用电脑和浏览器就能核对查询、文字反馈、草稿、试算和发布。要看小程序界面再安装微信开发者工具。三个脚本位于 `Assignment-3\Implementation`。

[准备环境](#第一次在自己的电脑上使用) → [电脑端查询](#不用微信也能核对查询) → [核对发布前后](#用定班车快速核对) · [模拟器与真机](#日常启动与扫码) · [排查问题](#不同电脑的设置和排查)

| 在什么情况下使用 | 双击文件 | 结果 |
| --- | --- | --- |
| 首次彩排、继续上次进度、重启电脑后 | [启动演示环境.bat](../启动演示环境.bat) | 首次新建 16:30 彩排库，以后沿用当前库。重复启动会检查服务状态 |
| 彩排结束、换手机、改密钥 | [停止演示环境.bat](../停止演示环境.bat) | 只停本仓库脚本托管的服务，保留班次、草稿、反馈和发布记录 |
| 已经改到 16:40，想再演一遍 | [重置彩排数据.bat](../重置彩排数据.bat) | 先停止，输入 `RESET` 回车，再启动。旧库保留，直接回车取消 |

## 第一次在自己的电脑上使用

1. 从[项目仓库](https://github.com/SE-MAX-F/SAD)的「Code → Download ZIP」下载并解压，或在空的工作目录运行 `git clone https://github.com/SE-MAX-F/SAD.git`。保留完整目录结构。维护界面会读取作业 2 的样式，手机网关还会读取 `Assignment-3/Reports` 下的脚本。
2. 准备 Windows、Node.js `22.23.5`（含 npm）、Python `3.13.x`。在能看到 `Assignment-3` 的仓库根目录打开 PowerShell。前两条核对版本，第三条联网按锁文件安装依赖。已有可用依赖时跳过安装。

```powershell
node --version
py -3.13 --version
npm.cmd ci --prefix ".\Assignment-3\Implementation\server" --registry=https://registry.npmjs.org/ --ignore-scripts --no-audit --no-fund
```

3. 首次复现直接跳到[电脑端查询](#不用微信也能核对查询)。用全新副本，不带入已有的 `.env.*.local`、`local-data` 或微信私有配置。无密钥时，班次与查询使用本地资料，公告提取使用预设字段。

### 选装在线功能和图片识别

按需配置下表中的功能。修改配置后先停止再启动服务。启动脚本只显示配置状态，在线功能以实际请求结果为准。

| 要用的功能 | 每人在仓库根目录准备的本机配置 | 未配置时的走法 |
| --- | --- | --- |
| 一句话查询、AI 建议、真实公告提取 | 参考 [AI 配置示例](../ai-service-trial/.env.example)，在 `.env.ai.local` 填 `DEEPSEEK_API_KEY` | 首页选「手动填写」，后台导入公告点「填入示例」 |
| 高德地点搜索与步行、骑行算路 | `.env.amap.local` 中填 `AMAP_WEB_KEY=自己的Web服务Key` | 使用嘉定校区到四平路校区、虹桥火车站的已收录路线 |
| 语音输入 | `.env.ai.local` 中填 `VOLC_ASR_API_KEY`，旧版凭据填 `VOLC_ASR_APP_KEY` 和 `VOLC_ASR_ACCESS_KEY`。语音直接查路线还要配 DeepSeek | 使用文字或手动填写 |

每个配置项单独一行，已有文件只补缺少的字段。不要把密钥发到群里或提交仓库。豆包服务开通要求见[语音联调说明](../README.md#用户侧-ai-与攻略联调)。

**反馈附图和 OCR 选装**。在仓库根目录执行以下命令创建本机识别环境。已装好时可跳过。脚本自动找 `tmp\jigo-ocr-env`，也支持用 `JIGO_OCR_PYTHON` 指定已有的解释器。只需反馈附图时，第二行改为 `.\tmp\jigo-ocr-env\Scripts\python.exe -m pip install "Pillow>=11,<14"`。公告和课表图片识别需要安装下列完整依赖。

```powershell
py -3.13 -m venv .\tmp\jigo-ocr-env
.\tmp\jigo-ocr-env\Scripts\python.exe -m pip install -r .\Assignment-3\Implementation\timetable-ocr\requirements.txt
```

## 不用微信也能核对查询

在仓库根目录的 PowerShell 运行以下两行。`JIGO_DEMO_LOCAL_ONLY` 只对本窗口启动的脚本生效，跳过手机网关。看到「查询服务」「维护后台」正常后，在脚本提示处按键返回。

```powershell
$env:JIGO_DEMO_LOCAL_ONLY = '1'
& '.\Assignment-3\Implementation\启动演示环境.bat'
```

打开[健康检查](http://127.0.0.1:3000/health)，核对 `{"status":"ok"}`。再打开[维护后台](http://127.0.0.1:3001/maintenance/)。首次启动应显示嘉定到四平路的直达定班车从广楼南侧 **16:30** 发车。若已通过首页命令启动，直接执行下面的查询。

整段复制到仓库根目录的 PowerShell。命令只从[算例文件](../query-design/data/expected/04-publish-version-update.json)读取出行条件，方案数量和到达时刻取自本机查询服务的响应。

```powershell
@'
import { readFileSync } from 'node:fs';
const path = 'Assignment-3/Implementation/query-design/data/expected/04-publish-version-update.json';
const conditions = JSON.parse(readFileSync(path, 'utf8')).shared_query_conditions;
const res = await fetch('http://127.0.0.1:3000/api/v1/queries', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ query_id: 'Q-LOCAL-04', request_revision: 1, conditions })
});
const data = await res.json();
if (!res.ok || data.overall_state !== 'results') throw Error(data.overall_state || res.status);
const trips = data.candidate_outcomes.map(c => c.itinerary).filter(Boolean);
const times = trips.map(t => t.arrive_at.slice(11, 16)).sort();
console.log('routes:', times.length, 'earliest:', times[0]);
'@ | node --input-type=module -

```

固定条件为学生、嘉定校区到四平路校区、2026 年 12 月 4 日 16:26 出发、无最晚到达限制。日期用于重放仓库中的班次，采用上海时间。

| 本轮公开状态 | 命令输出 | 原因 |
| --- | --- | --- |
| 初始 16:30，或已保存 16:40 草稿 | `routes: 3 earliest: 18:20` | 步行 6 分钟，16:32 到站，赶不上 16:30 的车 |
| 确认发布 16:40 后 | `routes: 4 earliest: 17:40` | 能赶上直达车，17:35 下车，再步行 5 分钟 |

还可以用[课表样例](../README.md#课表与诊断试算联调)导入两门课。无需识别截图。

## 日常启动与扫码

1. **只用模拟器**可直接启动。**从电脑端切到真机**时，先双击停止脚本。后续用资源管理器双击启动，避开之前窗口中仅限本机的环境变量。用手机时，让电脑保持联网，在 Windows「设置 → 网络和 Internet → 移动热点」打开 Wi-Fi 热点，先让测试手机连上，热点只连这一台设备。
2. 双击启动脚本，等「查询服务」「维护后台」显示正常，核对「广楼南侧」时间。窗口可关闭。打开[维护后台](http://127.0.0.1:3001/maintenance/)和[反馈工作台](http://127.0.0.1:3001/maintenance/feedback.html)。已打开的页面先刷新。
3. 微信开发者工具导入 `Assignment-3\Implementation\miniprogram`，保留默认 `API` 模式。仓库中的 `touristappid` 是占位值。本地模拟器可用测试号，真机预览用自己有权限的 AppID。调试本地 HTTP 时，查看[模拟器连接步骤](../../../济时出发_完整体验指南.md#打开小程序)。无需复制他人的 `project.private.config.json` 或打开开发者工具的服务端口。真机看到脚本显示「手机网关」后，用手机浏览器打开脚本输出的 `/health` 地址，预期 `{"status":"ok"}`。该地址只放行选中的手机，电脑访问返回 403。电脑请用[本机健康检查](http://127.0.0.1:3000/health)。
4. 首次或电脑地址变化后，点「普通编译 → 预览」，手机微信扫新码。进入「我的 → 展开开发测试 → 检查服务连接」，看到「/health 响应正常」再查询。仅手机 IP 变化时，停止再启动即可。脚本不会自动上传、发布小程序或改动微信开发者工具项目配置。
5. 演示时保持电脑唤醒和手机连接。关机或重启会结束服务，重新双击启动脚本即可继续。需要重新演练改时流程时，依次双击「停止演示环境」「重置彩排数据」「启动演示环境」。

## 用定班车快速核对

只在新一轮彩排库里执行以下操作。认准**广楼南侧的直达定班车**，同一时间还有复楼南侧的教师班车。

1. **提交反馈**。打开[反馈工作台](http://127.0.0.1:3001/maintenance/feedback.html)，点「打开提交预览」。预览使用 16:20 出发的行程，能看到旧班次。选「班次」，输入「攻略显示 16:30 发车，公告写的是 16:40，请核对直达定班车」，提交后核对「已收到反馈」。
2. **核验**。回工作台点「刷新列表 → 核对反馈 → 开始核验」。另开[公告与发布](http://127.0.0.1:3001/maintenance/#import)，点「填入示例」。对照示例后在反馈页填写核验依据和结论，选「待资料更新」，点「保存核验记录」。
3. **保存草稿**。在公告页点「AI 提取字段」，核对关联班次、16:40 发车和 17:35 到站。点「核对并填写草稿 → 保存草稿」。重跑上面的查询，仍有 3 条。
4. **试算并发布**。在「待发布」选择该草稿，填 2026-12-04、16:26、学生，勾选「已核对原始资料、适用范围和改动」，点「检查并试算」。应看到 3 条变 4 条、最早到校提前 40 分钟。核对后点「确认发布」，重跑查询，应显示 4 条和 17:40。
5. **回到原反馈**。点「重新读取」，核对原查看版本末尾为 `-1`、当前公开版本末尾为 `-2`。更新核验结论，选「已有新版解决，完成处理」并保存。原反馈保留旧版信息。

使用小程序时，可在「手动填写」设置相同条件，选「16:26 出发」。发布后刷新「班车」并重新查询。完整步骤见[体验指南](../../../济时出发_完整体验指南.md)和[班次维护说明](../server/maintenance/README.md)。

结束后双击 `停止演示环境.bat`。如需从头开始，停止后双击 `重置彩排数据.bat`，输入 `RESET`，再启动。无须手动删除数据库。

## 不同电脑的设置和排查

| 现象 | 下一步 |
| --- | --- |
| 命令找不到算例文件或 `package-lock.json` | 在 PowerShell 运行 `Test-Path .\Assignment-3\Implementation\server\package-lock.json`。应返回 `True`，否则切换到解压后的仓库根目录 |
| 健康检查打不开，或查询显示 `fetch failed` | 检查启动窗口的错误提示，核对 3000 端口和本轮日志。先让健康检查返回 `ok` |
| 健康检查正常，初次查询却显示 4 条、17:40 | 查看广楼南侧班次。若为 16:40，说明脚本沿用了已发布的一轮。保留进度或另开一轮 |
| 端口 3000 或 3001 已占用 | 回到之前手动启动的服务窗口停止该服务，或到原仓库双击停止。脚本不按端口结束其他程序 |
| 默认 Python 是旧版本 | 脚本优先使用 `py -3.13`，再检查 `python.exe` 和本机 OCR 环境。也可把 `JIGO_DEMO_PYTHON` 设为 Python 3.13 的 `python.exe` 完整路径 |
| 只启动了电脑端 | 检查 Windows 热点设备列表。只留一台手机，再停止并启动。也可在下方手动指定地址 |
| 手机浏览器返回 403 | 手机地址与放行地址不符，先核对 IP，再停止并启动 |
| 手机浏览器超时 | 核对手机连的是电脑热点、电脑未休眠。检查脚本显示的地址及 Windows 对 Node.js 的入站提示 |
| 手机浏览器正常，微信仍连不上 | 核对是否扫了当前项目新码，参照[真机联调步骤](../miniprogram/README.md)检查开发版调试设置 |
| 后台显示旧时间或旧反馈 | 刷新维护后台和小程序时刻表，核对脚本显示的当前库和定班车。脚本不会把已有的日常库或旧彩排库自动导入 |

**手动指定手机**。先停止服务，在仓库根目录新开 PowerShell 窗口，运行下方命令，按提示输入同一可互通网段内的两个 IPv4。只在这个窗口生效。在多台手机同时连热点时，手动指定其中一台。只用电脑可改设 `$env:JIGO_DEMO_LOCAL_ONLY = '1'`，再运行启动命令。

```powershell
$env:JIGO_DEMO_HOST_IP = Read-Host '电脑对应网卡的 IPv4'
$env:JIGO_DEMO_PHONE_IP = Read-Host '测试手机的 IPv4'
& '.\Assignment-3\Implementation\启动演示环境.bat'
```

## 数据和日志

- 每轮数据都在仓库根目录 `local-data\windows-demo\`。`current.txt` 记录当前 `round-*.sqlite` 文件名。重置先新建并核对 16:30，再切换记录，不删除上一轮。要回看某一轮，先停止，把 `current.txt` 改为该目录内对应的完整库文件名，再启动。
- 查询、反馈和维护使用同一轮库。日常库 `local-data\maintenance.sqlite` 和之前的 `tmp` 彩排库保持独立。服务端日志在 `demo-*.log`，窗口会显示本次路径。日志、数据库、图片、个人密钥只留在本机。
- 手机调试地址写入已忽略的 `miniprogram\config\phone.local.js`。已有相同地址时不改文件。切换地址前留存原内容，停止时恢复，期间有手动修改时保留修改。`project.config.json` 和 `project.private.config.json` 均由开发者自行管理。
- 开发者可在 `Assignment-3\Implementation` 运行 `node --test demo/demo.test.mjs`。检查使用临时目录，不切换当前演示库。
