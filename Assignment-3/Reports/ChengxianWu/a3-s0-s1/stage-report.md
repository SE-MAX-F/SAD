# ChengxianWu A3-S0/S1 Bootstrap Report

2026-12-03，原生小程序已完成查询、方案比较、同次攻略和故障恢复。目标运行时 HTTP 与模块回归通过，ChengxianWu 的微信开发者工具 DT-01 至 DT-06 验收通过。真机状态为 NOT TESTED。 [S2 联调收尾](s2-closeout-report.md) · [操作手册](devtools-runbook.md)

## 1. Git 基线

`feat/a3-miniprogram-user` 与 `origin/main` 同为 `f1ec0dc`，开工时工作区干净。PR #19、#20、#22 和作业 2 RF-01–04 已在正式基线。 [基线记录](baseline-audit.md)

## 2. 课程要求

第 15 或 16 周展示，可运行原型和 PoC 实测纳入展示，12 分钟含问答。幻灯片与演示视频在展示前上传。2027-01-01 19:00 前提交九类制品。本阶段提供工作代码、运行说明、评价证据和 AI 开发反思。 [正式任务书](../../../docs/System%20Analysis%20%26%20Design%20Assignment_3.pdf)

## 3. 职责边界

ChengxianWu 负责小程序用户端。Shalom0919 负责交通资料和行程计算，Jambity11 负责 Express 及用户侧 AI、课表接口，SE-MAX-F 负责网页维护后台与整合。 [任务分工](../../../任务分工与交付.md)

## 4. 本地环境

隔离环境使用 Node 22.23.5、自带 npm 10.9.9 和 Python 3.13.17。旧 Express 进程从 PATH 取到 Python 2.7，触发语法错误并以退出码 1 结束。通过本地启动脚本在当前会话指定 PATH 后，正式查询通过。 [早期环境核查](environment-audit.md) · [故障与复测](s2-closeout-report.md#运行时问题归档)

## 5. 微信 AppID 与开发者工具

实际验收使用微信开发者工具 2.02.2609250 Stable 和本地授权项目。共享工程配置已恢复游客占位 AppID，本地私有配置保留。 [导入说明](devtools-runbook.md#mini-program-devtools-integration)

## 6. Express 健康检查

按锁文件安装并启动，监听 `127.0.0.1:3000`。实测 `GET /health` 返回 HTTP 200、`{"status":"ok"}`。 [HTTP 响应](express-http.json)

## 7. API 清单

普通查询已挂载，能区分外层 HTTP 400 和 HTTP 200 中的业务状态。暂以查询响应携带的同版步骤展示攻略。课次和试算存在 Python 入口，AI、反馈等接口依赖后续 Express 接入。 [后端能力](backend-capability-matrix.md)

## 8. 作业 2 复用

P01、P03、P04 沿用蓝色卡片、时间条件、分状态结果和版本追踪。UC01、UC02 与 I01 贯穿本轮，I02–I04 和 RF-01–04 对应后续迁移。 [迁移表](prototype-migration-matrix.md) · [原设计追踪](../../../../Assignment-2/交互与界面设计.md)

## 9. 原生工程结构

`app.json` 注册三页。页面使用 WXML、WXSS、JavaScript 和 JSON，`services`、`domain`、`state` 分别组织请求、投影和当前查询。 [工程入口](../../../Implementation/miniprogram/README.md)

## 10. P01 查询

手选起终点，支持现在和指定日期时间，身份和行李选填。现在由服务端取上海时间，载入 normal 保留固定历史日期和完整条件。 [查询页](../../../Implementation/miniprogram/pages/query/index.js)

## 11. P03 方案比较

展示当前条件、查询过程、到达时刻、耗时、费用、步行、换乘与资料版本。区分无匹配、资料不足和服务失败。未知费用显示为未知并保留已知小计。 [比较页](../../../Implementation/miniprogram/pages/results/index.wxml)

## 12. P04 出行攻略

展示同次查询的七步、完整日期时刻、班次、上下车点标识和来源。返回保留已选方案。站点详情以当前响应提供的地点标识呈现。 [攻略页](../../../Implementation/miniprogram/pages/guide/index.wxml)

## 13. Normal 样例验证

正式输入为测试起点 O 到测试终点 D，`2026-11-02T17:50:00+08:00` 固定出发，上海时区、学生、携带行李、按耗时排序。查得 `2026-11-02T19:25:00+08:00` 到达、5700 秒、1 次换乘、1650 米、1000 分，班次 A1810 和 B1855。方案 `P-DEMO-A`、行程 `I-DEMO-A1`、版本 `V-DEMO-A1`、来源 `E-DEMO-01`。首次 HTTP 样例使用 `Q-normal`／修订 1，Express 返回独立结果标识。 [样例来源](sample-source-manifest.json) · [完整实测](express-http.json)

## 14. 请求与状态

默认 API 模式通过 `wx.request` 提交。条件编辑使原请求失效，显式查询生成新标识和修订，当前响应通过关联校验后才更新页面。失败保留条件，重试建立新请求。MOCK 限于固定 normal。 [状态模块](../../../Implementation/miniprogram/state/query.js)

## 15. 实测结果

| 类别 | 结果 |
| --- | --- |
| Git Baseline Status | `f1ec0dc` 与远端主线一致 |
| Node/Python Environment Status | Node 22.23.5 / npm 10.9.9 / Python 3.13.17 |
| WeChat DevTools Status | GUI 编译和 DT-01 至 DT-06 通过 |
| AppID Status | 共享配置为游客占位，本地使用授权项目完成验收 |
| Express Health Status | HTTP 200 |
| Query Endpoint Status | HTTP 200，`results`，逐字段核对行程 |
| Mini Program Bootstrap Status | 原生三页与配置已建立 |
| MOCK Vertical Slice Status | 固定样例、比较和攻略 Node 测试通过 |
| Actual API Integration Status | Node 请求模块调用真实 Express，三页逻辑通过 |
| Device Validation Status | NOT TESTED |

| 联调记录 | 结果 |
| --- | --- |
| Express HTTP Integration | 通过。健康、正常查询、缺项、无匹配、外层校验及资料失败 |
| Mini Program DevTools Integration | 通过。真实 Network 和模拟器截图见分项证据 |
| WeChat Device Integration | NOT TESTED |

目标环境下 Node 模块和 HTTP 测试 13/13 通过，Python normal 复算 28/28 通过。 [S2 回归](s2-closeout-report.md#回归与交付) · [首次测试记录](test-results.json) · [微信验收](devtools-validation.md)

## 16. 接口依赖

下一轮交接正式站点文字与坐标、课表和 AI 补问入口、反馈保存核查入口及演示线路版本切换。 [协调清单](interface-dependencies.md)

## 17. 本人操作

ChengxianWu 已提交开发者工具截图。组员可按手册复现，真机操作依赖可访问的后端地址和有权限的微信账号。 [联调步骤](devtools-runbook.md)

## 18. 开发安排

12 月 6 日节点的普通查询开发者工具验收已完成。阶段 PR 待组员复核，S3 尚未开工。 [内部节点](../../../任务分工与交付.md#内部节点)

## 19. AI 开发记录

Codex 完成基线检查、前端开发、运行时诊断及自动测试。ChengxianWu 执行模拟器查询与断线重试并留存截图。 [开发记录](ai-development-log.md)

## 20. Git 状态与交接

工作区改动位于个人小程序与阶段记录目录。暂存区为空。阶段计划包含完整 PR 正文和暂存路径，取得正式 Issue 编号后关联并由组员复核。 [协作稿](implementation-plan.md)
