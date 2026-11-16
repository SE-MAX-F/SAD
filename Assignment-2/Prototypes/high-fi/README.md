# JiGo Assignment 2 High-Fi 原型

## 结论与运行步骤

本目录保存 Assignment 2 的 P01—P07 静态交互原型，视觉基线来自 Assignment-1。U3落实now／scheduled、必要补问及模拟服务取时；当前R4C-A在此基础上修复导航、P05核查语义、焦点和可读性，完成七页质量验收。七页HTML、合成素材、Models和维护业务层保持原提交。

在仓库根目录执行：

```powershell
node Assignment-2/Prototypes/high-fi/tools/server.cjs
# 另一终端，使用服务实际输出的端口；默认 5173
node Assignment-2/Prototypes/high-fi/tools/check-r4c.cjs
node Assignment-2/Prototypes/high-fi/tools/render-r4c-feedback.cjs
node Assignment-2/Prototypes/high-fi/tools/report-r4c.cjs
# 核对本轮 PNG 后执行文件审计；保留历史目录
node Assignment-2/Prototypes/high-fi/tools/audit-r4c.cjs
```

若端口变化，先设置 JIGO_A2_HIFI_URL 为服务实际输出地址。R4C工具复用本机Chrome／Edge与缓存Puppeteer。check-r4c执行构建、原脚本、必要协议迁移和新版默认流程，保留原Legacy因旧missing语义退出的记录；本轮输出仅写入final/r4c-a。旧阶段工具和证据保持历史范围。

已有 Playwright 环境时，可将 `JIGO_PLAYWRIGHT_PATH` 设置为其模块路径，`verify` 与 `render` 使用该环境运行；未设置时继续使用缓存的 Puppeteer。浏览器检查当前为 **68 项**，包括 22 项新增回归：维护结果不明时不能通过编辑或检查再次发布，解释仅使用当前候选及已知指标，纯空白反馈被拒绝，手选后迟到的定位成功与失败均不更新页面。

## 页面和同步状态

| 页面 | 源文件 | 当前截图 | 同步结论 |
| --- | --- | --- | --- |
| P01 查询首页 | [HTML](src/p01-query.html) | [PNG](final/mobile/P01_query_home.png) | U3：now／scheduled、课程复用、清除记录及原定位恢复 |
| P02 必要补问 | [HTML](src/p02-ai-confirm.html) | [PNG](final/mobile/P02_ai_confirm.png) | U3：规范化后仅补必要项，完整条件直接查询 |
| P03 方案比较 | [HTML](src/p03-comparison.html) | [PNG](final/mobile/P03_scheme_comparison.png) | REFINE → SYNCED：查询与解释状态分开 |
| P04 出行攻略 | [HTML](src/p04-guide.html) | [PNG](final/mobile/P04_travel_guide.png) | REFINE → SYNCED：地图失败保留文字、来源和版本 |
| P05 问题反馈 | [HTML](src/p05-feedback.html) | [PNG](final/mobile/P05_feedback.png) | REFINE → SYNCED：Submitted／Failed／Unknown 分开 |
| P06 维护工作台 | [HTML](src/p06-maintainer-dashboard.html) | [PNG](final/admin/P06_maintainer_dashboard.png) | REFINE → SYNCED：加载、空列表、故障及权限状态 |
| P07 核验与编辑 | [HTML](src/p07-maintainer-review.html) | [PNG](final/admin/P07_maintainer_review.png) | REFINE → SYNCED：检查失效、发布核查与反馈记录单独恢复 |

## 关键状态入口

| 页面 | URL 参数 | 状态 |
| --- | --- | --- |
| P01 | `?location-result=failed`、`denied`、`timeout` | 用户主动定位后的失败、拒绝或超时；手选保持可用 |
| P01 | `?location-result=success&location-delay=500` | 合成迟到回调，用于检查手选起点优先 |
| P03 | `?state=running`、`none`、`mixed`、`failed` | 查询中、无适用、部分关键资料不足、查询失败 |
| P03 | `?source=ai&explain=unavailable` | 解释不可用，系统方案及攻略仍可看 |
| P04 | `?state=map-failed`、`updated` | 地图入口失败、查看旧版提示重查 |
| P05 | `?state=submitted`、`failed`、`unknown` | 已收到、明确未保存、结果不明 |
| P05 | `?state=unknown&check-result=saved`、`missing` | 核查后转已保存或明确未保存 |
| P06 | `?state=loading`、`empty`、`load-failed`、`access-denied`、`session-expired` | 工作台加载、空列表、失败与受限状态 |
| P07 | `?state=check-invalidated`、`publish-failed`、`publish-unknown` | 编辑使检查失效、发布失败、结果不明 |
| P07 | `?state=publish-unknown&operation-result=success`、`failed` | 核查后确定实际发布结果 |
| P07 | `?state=feedback-record-failed` | 发布已成功，仅恢复反馈处理记录 |

## 证据与范围

[U1 构建](final/r4b2-u1/build-manifest.json) · [U1 专项交互](final/r4b2-u1/interaction-checks.json) · [本轮 68 项回归](final/r4b2-u1/regression-legacy/interaction-checks.json) · [本轮 92 项维护回归](final/r4b2-u1/regression-maintainer/interaction-checks.json) · [U1 截图](final/r4b2-u1/render-manifest.json) · [U1 视觉审计](final/r4b2-u1/visual-audit.json) · [U1 完整报告](final/r4b2-u1/query-input-report.md)。本轮重新生成 P01/P02 主图及 14 张专项截图。`final/r4b1/`、后台 PNG 和根目录旧检查清单保留原阶段内容，不能计作 U1 新结果。

演示日期、地点、路线、版本、维护事项与操作结果均为 **Synthetic Demo Data**。真实 AI、查询服务、反馈数据库、资料发布、微信定位、地图入口均 **NOT CONNECTED**。微信开发者工具 **NOT TESTED**；微信真机 **NOT TESTED**；Step 4b **MANUAL EVIDENCE TODO**。浏览器静态检查不升级为上述能力的通过证据。

## R4B1 维护原型操作

本节保留维护端操作入口。R4B2-U1 的当前运行命令见上方；`check-u1` 为旧验证工具设置独立输出目录，不覆盖 `final/r4b1/`。旧 104 项构建、68 项浏览器记录及 15 张维护截图均为 R4B1 历史证据。

P06 保留六类工作台状态。事项入口带入草稿、模拟已保存字段和原依据；反馈入口同时保留原反馈及查看版。新资料录入不设置原公开版本。P07 复用两种输入方式，不新增路由。

1. 从“新资料录入”进入 P07，选“从公告整理草稿”，选择正式四类 DEMO 样例。
2. 点击“开始提取”。候选只显示在核对区；逐项点击摘录定位、采用并核对，人工修改后补充来源、原句和处理理由。
3. 点击“保存草稿”，明确显示已保存修订后再检查。缺项及冲突可保存；检查分列 Blocking Issue、General Warning、Passed。费用未知留空，一般提醒不阻止其他条件完整的草稿发布。
4. 点击“发布 / 更新”先看确认框，确认后才产生模拟资料操作。默认发布结果不明，先核查原操作。关联失败只恢复反馈记录。
5. 展开“确定性模拟控制”，选择提取、保存、发布及核查结果。“手动释放”模式在操作后显示回调按钮，可按任意次序释放，日志记录接纳或拒绝旧响应。

素材版本为 `SE-MAX-F-5.5-R4B1-v1`，正文直接来自[正式维护分稿 §5.5](../../反馈与发布设计.md#55-公告草稿正常缺项与冲突样例)。四类素材保存在 [demo-data.json](src/assets/demo-data.json)，P07 内嵌同份数据，专项检查核对一致性。任意改写正文不匹配固定素材时转人工录入，不生成编造的提取值。人工补充材料为维护者输入的 DEMO 依据，程序检查文本关联与核验状态，不判定外部材料真实性。

R4B1 专项工具使用本机 Chrome／Edge 和缓存 Puppeteer；可设置 `JIGO_PUPPETEER_PATH` 为 Puppeteer 模块目录、`JIGO_CHROME_PATH` 为浏览器程序路径。`JIGO_A2_HIFI_URL` 继续控制本地服务地址。`audit-r4b1.cjs` 只读检查 Git、授权文件范围、旧断言保留、本地链接和证据哈希，输出专项静态记录。

## R4B2-U1 用户输入操作

P01 首次手填不默认日期、时刻或学生身份。四种入口分别为固定出发、最早可离开、最晚须到达和两端约束。固定时刻与下界互换时先确认含义；移除截止要求时明确确认。未生效的约束保存在模式草稿，不随当前请求交接。

1. 手填时间，或展开“模拟场景与回调”载入完整、零窗口、跨午夜及缺项样例。零窗口允许提交，但不标交通可行；跨日填写两端日期。
2. “最晚到达”按当前领域规则补固定出发或最早离开。完整条件直接交接 P03，必要缺项进入 P02；身份只在模拟资格判定需要时补问，软偏好不阻断。
3. 选择“从课表导入 · MOCK”，主动允许本次模拟读取。拒绝、失效、读取失败、过期或空课表均保留手填路径，不调用真实接口。
4. 选择前后课程或单门课程，查看展开的具体课次。校历与校区节次表复用正式合成素材；多课次按 `timeTableList` 与 `classTime` 逐项核对，区间制、缺时刻表、校历缺失及来源不一致各自报错。
5. 点击“预览转换条件”，检查来源、日期、时间、校区精度和差异，再点击“应用到本次条件”。应用不自动查询，课程原始教室代码不表示已取得教室定位。课程地点缺项在 P02 单独补充。
6. 选择“手动释放”后，按序号释放读取、转换或补问校验回调，可复现旧成功、旧失败、拒绝后的旧返回、手填后旧覆盖、重选课程及模式变化后的旧补问保护。

P03/P04 HTML 本轮未修改。带 U1 上下文进入时，共享脚本保留两端完整时刻并显示 R4B2-U2 交接边界，隐藏旧示例行程；不把输入完整当成真实查询成功。交接对象属于前端 DEMO 语义投影，尚非完整 HTTP 请求，未生成真实结果标识或坐标。

U1 使用 `R4B2-U1-v1` 素材，课程原始数据逐字对应 `Assignment-3/Implementation/timetable-mapping/fixtures.json`；转换参照日为 2026-11-01，仅用于重现领域样例。真实课表授权为 **NOT VERIFIED**；TC、SCH 及其他真实用户／微信任务仍为 **PLANNED**。U1 构建 102 项、专项 69 项、原回归 68 项及维护专项 92 项均通过；构建计数差异见专项报告第 15 节及静态审计。

所有状态仅保存在当前页内存。刷新或返回重新开始，不提供跨会话恢复。URL `state` 保留为历史场景初始种子；同页未决操作不能通过切换样例或其他按钮清除。提取延时 120ms、字符位置、操作序号和修订变量仅为前端模拟参数，不冻结后端 Schema 或超时规则。EX-01—EX-04 均保持 **PLANNED Real Task Validation**。完整交付与文件审计见 [R4B1 报告](final/r4b1/maintainer-report.md)。


## R4B2-U2 结果、诊断、试算与攻略

P03/P04新增可操作固定合成结果层。运行 node tools/server.cjs 后打开 [U2比较入口](src/p03-comparison.html?u2=1&fixture=normal)。U1交接页点击“进入U2结果模拟（保留当前条件）”；未匹配素材的条件显示“尚无可信模拟结果”。主动载入素材会明确替换演示条件，P01/P02默认及U1旧边界保留。

1. 展开“合成场景 / 回调控制”，选择normal、deadline_blocked、hard_bound、crossday等固定场景并明确载入。
2. 查看条件、完整日期、指标、来源与版本；点击“查看原因”读取候选依据。
3. deadline_blocked可提出17:48调整。试算只显示证明，当前17:50条件保持。接受先看差异，确认后新修订重查；拒绝不查询。
4. hard_bound过滤早于17:50下界的普通建议；主动另建硬约束修改提案仍须试算和确认。past_adjustment演示早于合成参照时钟的建议过滤。
5. 从方案进入P04，携带同次结果和版本快照。跨午夜显示两天日期，返回保留关联。地图及解释失败保留步骤；无新版素材时重查仍标旧版。
6. 入口增加 &delivery=manual，操作后从素材控制按序号释放回调，复现旧成功、失败、取消、修改及接受后的迟到保护。

复现（服务保持运行）：node tools/check-u2.cjs → node tools/render-u2.cjs → 检查PNG → node tools/audit-u2.cjs。

包装器实际执行原build、verify、verify-r4b1、verify-u1和U2专项，输出独立存入final/r4b2-u2。旧68、维护92及U1 69项断言文件原样保留；仅u1-browser增加输出目录参数。P03/P04主图更新，其他主图保留。静态审计读取本轮报告和逐图视觉记录。

[24节报告](final/r4b2-u2/result-guide-report.md) · [兼容差异](final/r4b2-u2/compatibility.md) · [构建](final/r4b2-u2/build-manifest.json) · [U2交互](final/r4b2-u2/interaction-checks.json) · [原回归](final/r4b2-u2/regression-legacy/interaction-checks.json) · [U1回归](final/r4b2-u2/regression-u1/interaction-checks.json) · [维护回归](final/r4b2-u2/regression-maintainer/interaction-checks.json) · [17张截图](final/r4b2-u2/render-manifest.json) · [视觉审计](final/r4b2-u2/visual-audit.json) · [文件审计](final/r4b2-u2/static-audit.json)。

默认now服务规范与U1旧显式日期规则列为TEAM RECONCILIATION REQUIRED；U2使用离线完整时间，不声称服务器now规范化已接入。真实交通、课表、AI、地图、数据库和微信检查均未执行，原51项真人任务状态保持原记录。

## R4B2-U3 当前时间规则与固定流程

状态：**PROTOTYPE READY / FINAL DOCUMENT RECONCILIATION PENDING**。以上 U1/U2 专章及其报告保留各自阶段范围；当前运行行为以本节和交互分稿 §18.7 为准。U2 当时记录的默认 now 冲突已依据29c3ec7在个人原型中处理，全仓仍有总稿附录A和多偏好两处正式文本冲突。

1. 打开 P01，默认“现在出发”，表单不填设备钟点，也不默认学生；点击“指定时间”再填写日期钟点。未来日期、时段、清除记录及课程硬约束按规则阻止默认 now。
2. 展开模拟场景，选择 u3-today、u3-future、u3-period 或 arrival 样例。未来日期缺钟点只问钟点；清空时间后保留清除记录；明确选择 now 才解除相应障碍。切换保留起终点、截止与课程来源；替换明确时间先确认。
3. 选择 u3-now 后查询，P03 显示固定模拟服务事件 U3-CLOCK-0（2026-11-02 17:50 上海）。重新查询使用事件1（17:51），再次查询使用事件2（17:52）；素材耗尽显示服务失败，不循环编造时刻。设备时间与事件无关。
4. 从方案打开 P04、刷新攻略或返回 P03，均保留该次结果的实际取时、query/result、修订和版本；主动重查才生成新取时。scheduled 重新查询保留指定时刻。
5. 任意地点或条件未匹配可信固定素材时，仅显示实际规范化条件和“尚无可信模拟结果”，不生成行程。自然语言使用固定 MOCK 解析，未连接模型；流程由程序组织，必要补问由用户回答。

[20节实施报告](final/r4b2-u3/implementation-report.md) · [测试迁移](final/r4b2-u3/test-migration.md) · [正式来源与Git基线](final/r4b2-u3/baseline-and-decisions.json) · [完整回归](final/r4b2-u3/regression-summary.json) · [U3 50项](final/r4b2-u3/interaction-checks.json) · [15张截图](final/r4b2-u3/render-manifest.json) · [视觉记录](final/r4b2-u3/visual-audit.json) · [模型审计](final/r4b2-u3/model-render-audit.json) · [文件审计](final/r4b2-u3/static-audit.json)。

本轮为 **INTERACTIVE SYNTHETIC WEB PROTOTYPE**。真实查询、课表授权、AI工具、地图、微信真机和真实用户测试均未据此获得通过状态。

## R4C-A 当前质量验收

状态：**READY FOR R4C-B**。已修复结果返回丢条件、攻略缺反馈入口、P05未找到误判明确失败、编辑焦点、窄屏工作台操作列和辅助文字对比。七页HTML、合成数据、Models及维护业务层保持。当前运行使用上方R4C命令；U3及更早工具仅保留历史复现范围，不将新输出写入历史目录。

[18节质量门报告](final/r4c-a/quality-gate-report.md) · [最小缺陷记录](final/r4c-a/defect-log.md) · [完整执行](final/r4c-a/run-summary.json) · [旧断言追踪](final/r4c-a/legacy-test-mapping.md) · [文件审计](final/r4c-a/static-audit.json) · [R4C-B真实任务计划](final/r4c-a/r4c-b-real-task-plan.md)。

新版默认U1 69、默认U2 86、用户及维护链路34、P05恢复21、视觉可访问性29项通过；历史scheduled兼容69/86及U3 50项另列。修复后原Legacy24项后因missing旧语义超时退出；明确失败证明素材下68项通过。总稿默认now和多偏好两处正式文本冲突仍未关闭。真人任务PLANNED，微信NOT TESTED；自动化结果不填入真人记录。
