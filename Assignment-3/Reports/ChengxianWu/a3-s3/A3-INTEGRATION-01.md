# A3-INTEGRATION-01 首轮业务集成

负责人 ChengxianWu · 2026-12-11

| 阶段 | 状态 | 已测及剩余验收 |
| --- | --- | --- |
| S3C 真实 AI 查询与解释 | PARTIAL | 当前 DeepSeek 认证 200。正式 HTTP 实测 2026-12-14 补问、09:40 续查、10:00 修改重查。前轮模拟器完整查询、解释及攻略有效。本轮模拟器补问 PENDING。 |
| S4 正式课表 | PARTIAL | P01 接入正式导入、课次列表和转换。页面模块经真实 HTTP 验证缺项、单课、双课确认和过期恢复。模拟器 PENDING。 |
| S5A 诊断与调整 | PARTIAL | P03 接入受阻原因、迟到时长、班次依据和试算。真实 HTTP 验证固定时刻用例采纳后重算，取消未发出请求。模拟器 PENDING。 |
| S5B 攻略追问 | PARTIAL | P04 按乘车段调用正式模板问答。真实 HTTP 获得教师班车 F 楼南侧与移动门户预约渠道。模拟器 PENDING。 |
| S6A 反馈与发布版本 | PARTIAL | 个人隔离库发布和真实 HTTP、页面模块闭环通过。原攻略仍为 16:30，新查询显示 16:40，原攻略提示版本变化。模拟器和组长联合验收 PENDING。 |
| S6B 真机准备 | PENDING | 当前使用游客 AppID，正式账号权限、测试域名和微信手机端尚未实测。 |

检测到用户按 Escape 后停止 GUI 控制。本轮沿用已有截图；新增页面交互由真实 HTTP 和页面模块验证。

## 接口接入和实测

- S4 调用 `POST /api/v1/timetables/imports`、`POST /api/v1/timetables/{timetable_id}/conditions`。P01 可导入团队演示课表或规范化 JSON。403 和 410 引导重新导入。字段缺项时保留 JSON，供修正后再次导入。双课为嘉定 A101 → 四平路 3102、09:40–14:00、`earliest`，确认前无查询，确认后返回 11:00、11:31、13:15 三条方案。单课在原表单缺终点时带入目标课校区和截止时刻，缺起点时保留目标课并提示补齐。
- S5A 使用 `diagnosis`、`adjustment_options`、`adjustment_issues`。用户确认后提交 `POST /api/v1/queries` 的 `adjustment_selection` 和正式试算条件，新请求使用新查询 ID 与更高修订号。提交被拒绝时保留原结果。验收把团队周五算例移动至后续周五，以固定出发测试采纳，以最早离开测试越界阻断。
- S5B 调用 `POST /api/v1/results/{result_id}/guide-answers`，校验结果、查询、修订、方案、版本、步骤和操作 ID。模板回答使用当前行程与原攻略来源。切换步骤时丢弃旧回答。
- S3C 使用指定 2026-12-14 输入和「09:40出发」。补问 2727 ms，续轮 1822 ms，查询 219 ms。改为 10:00 后解析 1388 ms、重查 267 ms，起终点及学生身份保持。各条均为 HTTP 200。P01 增加凭据样式检查，命中时清除输入并停在表单。 [本轮请求记录](integration-01-ai.json) · [解释与用量记录](DeepSeek真实联调记录.md)

## 发布演练和联合验收

维护预览 33155 与查询 Express 33156 共用 `tmp/jigo-a3/integration-01-publish/rehearsal.sqlite`。以 16:20 出发打开原 16:30 攻略并提交反馈，维护接口读到同一反馈和 `V-JD-SP-SHUTTLE-1`。从正式维护入口提取演示候选、核对 16:40 发车和 17:35 到站、保存、检查、确认发布。团队 16:26 条件发布前赶不上定班车，发布后查询得 `JD-SP-DB-1640`、17:40 到达。旧攻略仍显示 `JD-SP-DB-1630`，原查看版本保留，页面模块显示现行 `V-JD-SP-SHUTTLE-2` 及重新查询入口。 [发布记录](integration-01-publication.json) · [团队算例](../../../Implementation/query-design/data/expected/04-publish-version-update.json)

待联合演练使用未发布的隔离库 `tmp/jigo-a3/integration-01-demo/shared.sqlite`。查询用 3000，维护后台用 33150。

1. Jambity11 复核模拟器补问和 09:40 续查。发送前核对输入。补问时 Network 仅有解析，回答后新增一条普通查询。再改为 10:00 出发并查看同次攻略。
2. Shalom0919 复核双课时间窗口及三条线路，核对受阻、固定出发采纳和最早可离开边界，以及教师班车上车点与学生预约依据。
3. SE-MAX-F 与小程序共同核对原攻略反馈，再由维护者确认发布。小程序对照 16:26 条件的新旧搜索结果，回旧攻略点「核查资料版本」并从更新提示返回条件页。 [隔离维护预览](http://127.0.0.1:33150/maintenance/?draft=publish-demo) · [反馈工作台](http://127.0.0.1:33150/maintenance/feedback.html)
4. 真机使用正式 AppID。由管理员在成员管理配置负责开发或预览的成员与仅体验成员，使用获批的 HTTPS 测试域名指向隔离后端。扫码后实测查询、攻略、反馈。学校课表导入和定位权限独立记录。

## 验证和安全检查

- Node **34/34**，含现有 29 项及凭据拦截、正式课表与攻略追问、旧回答保护、诊断采纳、发布闭环。Python 原样例 **92/92**，服务端反馈和维护草稿 **7/7**。四页 WXML 经开发者工具附带的 wcc 编译，19 个运行 JS 文件通过语法检查。
- 已有截图索引 [正式查询和解释](devtools-evidence/S3C-LIVE-A-query-explanation.jpg) · [正式攻略](devtools-evidence/S3C-LIVE-C-guide.jpg) · [反馈回执](devtools-evidence/S6A-DT-06-feedback-saved.jpg) · [解析失败保留手动入口](devtools-evidence/S3C-DT-01-parse-502.jpg)。
- 检查覆盖 Git 跟踪文件、候选文件、JSON、可读后端日志和本地测试记录。隔离并脱敏旧 DevTools 日志后，最终扫描 1094 个文件，命中 0 项。42 张阶段截图经本机 OCR 筛查，命中 0 项。日志原件留在 Git 忽略的 `tmp/jigo-a3/credential-quarantine/`。配置文件 `.env.ai.local` 与私有小程序配置均被忽略且未跟踪。当前 Key 可用，前次暴露的 Key 撤销状态未取得证据。

复测使用一套全新隔离库。按[维护后台说明](../../../Implementation/server/maintenance/README.md)启动 `maintenance/preview.js`，将 `JIGO_MAINTENANCE_DB` 指向新库绝对路径，设置 `JIGO_MAINTENANCE_EXTRACTION=sample` 和 `JIGO_MAINTENANCE_PORT=33159`。维护服务完成初始化后，在第二个终端将 `JISHICHUFA_PLAN_DATA` 指向同一数据库，使用 `tmp/jigo-a3/start-jigo.ps1 -Port 33160` 启动查询服务。两个端口示例可替换为其他空闲端口，已有联合演练库继续保留原版本。然后在小程序目录执行以下测试。

```powershell
$env:JIGO_API_TEST_URL = 'http://127.0.0.1:33147'
$env:JIGO_DEMO_API_TEST_URL = 'http://127.0.0.1:3000'
$env:JIGO_S3C_TEST_URL = 'http://127.0.0.1:3000'
$env:JIGO_PUBLISH_ADMIN_URL = 'http://127.0.0.1:33159'
$env:JIGO_PUBLISH_API_URL = 'http://127.0.0.1:33160'
node --test tests/*.test.cjs
```

## Git 与 PR

`feat/a3-miniprogram-s3` 与远端同名分支的基线均为 `e870b5d`。使用临时 HTTPS 重写 fetch，核对主线为 `dbb2087`。已知主线相较此基线无新增接口。PR 搜索无仓库访问权限，现有 PR 编号未核实。暂存区为空。

由负责人在审阅后执行。

```powershell
git add -- Assignment-3/Implementation/miniprogram/ Assignment-3/Reports/ChengxianWu/a3-s3/
git diff --cached --name-status
git diff --cached --check
git commit -m "feat(a3): 接入正式课表、诊断采纳和攻略追问"
git push origin HEAD:refs/heads/feat/a3-miniprogram-s3
```

PR 标题 **feat(a3): 完成小程序正式接口首轮业务集成**

> P01 接入正式课表，P03 根据正式诊断展示可采纳试算，P04 按乘车段提供正式资料追问。真实模型已验证补问、续查和修改。个人隔离库已验证反馈原版本、维护发布、新版查询和旧攻略提示。
>
> Node 34/34、Python 92/92、服务端 7/7。模拟器已有完整 AI 查询、解释、攻略及反馈回执；本轮新增交互、联合发布和微信真机仍待实测。
