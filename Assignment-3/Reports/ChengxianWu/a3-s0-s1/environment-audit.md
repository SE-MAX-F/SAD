# 开发环境核查

本页记录 S0/S1 初测。S2 已配置团队运行时并重新执行 HTTP 和 Node 测试。 [S2 实测](environment-retest.json)

| 项目 | 实际结果 | 运行处理 |
| --- | --- | --- |
| Node.js | `v24.18.0`，首个路径 `C:\Program Files\nodejs\node.exe` | 团队固定 `22.23.5`。本轮用现有版本按锁文件安装，`npm ci` 发出 `EBADENGINE` 后正常安装 |
| npm | `11.16.0`，来自当前 Node 安装 | 团队采用 Node 安装包自带版本 |
| Python 默认 | `2.7.18`，首个路径 `C:\Python27\python.exe` | 首次启动可通过健康检查，查询返回 `service_failed`，环节为 `calculation` |
| Python 启动器 | `py -0p` 列出 3.12 和 2.7，`py -3.12 --version` 无法启动登记路径 | 实测通过启动终端 PATH 临时优先使用 `D:\ProgramData\anaconda3\python.exe`（3.12.7），另核查到 Codex 运行时 Python 3.12.16。团队目标为 3.13.x |
| 微信开发者工具 | 检查开始菜单、卸载登记、常见腾讯安装目录及 `cli.bat`，未发现可用工具 | 安装微信开发者工具并用有权限的账号扫码登录 |
| 微信 AppID | 仓库原先无小程序工程，当前共享配置用工具占位值 `touristappid` | 使用团队授予开发权限的 AppID 或微信测试号 |

按团队版本复测时，先安装 Node.js 22.23.5 和独立 Python 3.13.x，将对应目录置于启动终端 PATH 前列，再检查 `node --version`、`npm --version`、`python --version` 和 `where.exe python`。 [启动与版本约定](../../../Implementation/README.md#本地启动后端) · [复测步骤](devtools-runbook.md)
