# 个人 AI 辅助开发记录与成员贡献（Shalom0919）

## 结论

Shalom0919 负责出行资料、行程计算、课表字段转换、运行日历、查询与发布入口、公开版本读取及后续语音输入与课堂反馈分析。12 月 13 日使用 Codex 核对小程序保存的实际响应并修正教职工票价和预约提示；12 月 14 日基于 `ee47e04` 基线完成第 14 周全链路回归补强与隔离 HTTP 演练定稿；12 月 14 日下午至 12 月 23 日陆续补齐实乘定价、全程地铁方案、跨日边界修复、豆包语音输入及 RC2/C04/F-002/F-003 最终交接证据。[模块报告](module-validation-report.md)与[HTTP 记录](http-integration.json)列出早期全链路结果，最终汇总见[模块交接](模块交接.md)。

## 一、个人贡献与交付记录

| 阶段 / 提交 | 完成工作与交付物 | 校验结果 |
| --- | --- | --- |
| 作业 2 终稿与计算扩充（`21db449`、`5ec8957`） | 编写《数据与查询设计》第 9.6–9.8 节（最晚到达约束、不可行诊断与经试算验证的调整建议、课表 `classTime` 转换规则）与《解释与公告核对依据》；实现 `calculator.py` 诊断试算及 `timetable-mapping/mapping.py`；同步维护 14 组 `query-examples.json` | 当轮 `calculator`、`mapping`、`query-contract` 全部回归通过 |
| 作业 3 第 13 周先导三项编码（PR #20：`ea2b991`） | 新增 `run_query.py`（`query`/`trial`/`timetable` 三模式 CLI）、`calendar_expand.py`（运行日历展开与例外校验）、`samples/normal/` 与 `samples/multi-plan/` 联调样例包、`expected/` 4 类合成人工复算包、`timetable-mapping/samples/cross-campus/` 与教室号保留 | 离线回归与 `server/query.js` Express 接入基准就绪 |
| 演示主线、补充线与主线预期结果包（PR #25：`35f3c10`、`cc999d9`） | 核验同济嘉定校区管委办与上海申通地铁官网资料（含 `2026-12-01` 地铁新票价）；整理双方向 `demo-route.json`（主线「嘉定→四平」3 方案 + 补充线「嘉定→虹桥火车站」2 方案）；扩展 `calendar_expand.py`（`calendar_id` 与 `trip_windows` 频率展开剪枝）与 `run_query.py` 别名匹配；编写主线 5 份预期结果包与 `check_demo_expected.py` | 10 组 Python 脚本（413/413 断言）+ Node.js 双方向子进程检查通过 |
| 站点 GCJ-02 坐标补齐与报告梳理（PR #26：`7cd6ffd`） | 核查 OpenStreetMap 实测节点并按标准 WGS-84 → GCJ-02 转换补齐 `demo-route.json` 中全部 13 个具体上下车点与地铁站坐标；扩展 `check_demo_route.py` 地点与坐标完整性检查；编写本报告与开发反思材料 | 10 组 Python 脚本（416/416 断言）+ 文档规范检查通过 |
| SQLite 公开版本库与查询适配（PR #26：`eda2ca6`） | 新增 `published_store.py`（`published_snapshots` 与 `published_plan_versions` 两张 `STRICT` 表）并在 `run_query.py` 支持 `.sqlite`/`.sqlite3`/`.db` 读取；新增 `check_published_store.py` 核验草稿隔离、`V1→V2` 发布切换与版本冲突 | 11 组 Python 脚本（433/433 断言）+ Node.js SQLite 发布前后切换子进程检查通过 |
| 第 13 周联调前自查（`2026-12-08`） | 用 AI 复跑全部离线检查，直接调用共用 Express 的 `handleQuery` 复测演示线路与 SQLite 发布前后切换，逐日查询 `2026-12-14` 至 `2027-01-01` 主线；把新增的 8 个检查脚本接入 CI 与实现开发约定的本地检查表；修正 `query-design` 与实现目录说明中过期的范围描述，把联调补录表改为带合格结果的验收表 | 11 组 Python 脚本在 Python 3.12 与 3.14 下 433/433 断言通过；`handleQuery` 实跑结果与场景 A、D 预期一致 |
| 维护后台发布入口（`2026-12-08`） | 用 AI 编写 `run_publish.py`（`init`、`read`、`check`、`publish`）与 `check_run_publish.py`，沿用查询入口的 stdin/stdout 与退出码约定；按维护后台的调用方式用 Node.js `execFile` 实跑 16:30 改 16:40；补充发布入口说明、CI 与本地检查表 | 12 组 Python 脚本 471/471 断言通过（新增 38 项，Python 3.12 与 3.14）；Node.js 发布前后查询与 04 样例一致 |
| 首轮共用服务联调（`f3afaa8`，`2026-12-13`） | 复核 ChengxianWu 保存的双课耗时和费用查询，补充 [HTTP 检查](../../Implementation/query-design/check_http.py)。修正两条校车对教职工的计费及教师班车预约提示，复测提前建议、下课限制和发布后读取新版 | 12 组离线检查 481/481，小程序页面模块 43/43，维护与反馈 7/7。独立 HTTP 检查通过 |
| 第 14 周同步回归与演练定稿（`b7d699e`，`2026-12-14`） | 同步 `ee47e04` 乘车身份选填与 `plan_display` 改动，核查地铁 `trip_windows` 诊断展示边界；扩充 `03-unknown-fare-and-identity.json`（教职工 2 元、未选身份优先查公共交通与受限补填）、`check_demo_route.py`（虹桥受阻 `--with-guide` 与 `trial --with-guide`）及 `check_run_publish.py`（`plan_display` 切换与 `init(overwrite=true)` 重置）；重跑隔离全链路 HTTP 演练并更新 `module-validation-report.md`、`http-integration.json` | 12 组 CI 离线检查 496/496 + AI 校验 9/9 + `check_http.py` 通过；维护与反馈 7/7；小程序全量页面模块测试 57/57（0 跳过） |
| 实乘定价与攻略字段扩展（`88db4fa`，`2026-12-14`） | 扩展 `run_query.py` 的 `plan_display` 与 `/guides` 返回字段（地铁方向、途经站数、中途站、班次说明、首末班车及上下车点坐标）；优化 16 处地点展示名并修正封浜站、封浜公交站与虹桥火车站 GCJ-02 坐标；实乘确认 11 号线短驳车免费（0 元）、北安跨线 2 元、嘉定 DZ1 线 2 元，同步预期结果包与测试 | 离线与 HTTP 校验脚本、小程序回归测试同步更新通过 |
| 演示前走查界面修正（`318bafe`，`2026-12-16`） | 按体验指南走查修正 5 处 P0 界面问题：小程序方案比较页 3 处（跨线路推荐语改用线路名、晚于首选 1 小时以上的无截止方案默认折叠、受阻时长改为时分格式），维护后台 2 处（待资料更新时突出「前往公告核对」、公告候选采用前展示可点击高亮的候选原句） | 同步更新 `miniprogram/tests/s3.test.cjs` 预期值并通过 |
| 昌吉东路全程地铁与跨日边界修复（`d7e734c`、`aa0364e`，`2026-12-17`） | 新增北门、昌吉东路站、交通大学站、同济大学站 4 个地点及嘉定→四平、嘉定→虹桥两条全程地铁方案（扩至 7 方案 / 20 地点，票价 10 元，不限身份）；修正 `calculator.py` 后续乘车段不跨服务日等待次日班次，同步《数据与查询设计》9.2 节并新增 3 项回归断言 | 演示线路、预期结果包、发布与 HTTP 检查及 `check_examples.py` 新增断言全部通过；后续在团队 RC2（`81a73af`）隔离复跑中 12 组 Python 检查通过 562/562 |
| 豆包语音输入与体验指南同步（`d840d0e`、`461d59b`、`0b3e9c0`，`2026-12-17`） | 新增 `POST /api/v1/ai/transcribe` 接入豆包语音识别并默认切换至录音文件识别模型 2.0（`volc.seedasr.auc`，兼容极速版），小程序查询页新增录音入口与失败回退；`run_trial.py` 支持自定义 https `DEEPSEEK_BASE_URL`；同步接口约定 8.6、体验指南与运行配置 | 补齐服务端与小程序语音测试；本机 Express 实测合成录音识别约 1.9 秒、静音返回 `no_speech`；体验指南第 04 步全链路语音查询返回 DZ1、昌吉东路、短驳车三套方案 |
| 最终模块交接与课堂反馈分析（`2026-12-23`） | 对照团队 RC2（`81a73af`）E01–E04 补全规则对照；完成 C04 步行统计核对与校车改选骑行五步计算设计、F-002 假日延误离线复算脚本（[holiday_delay_recalc.py](evidence/holiday_delay_recalc.py)）与六组临界分析、F-003 四类实时数据调研及两阶段改进评价方法，同步整理[材料索引](README.md)与[模块交接](模块交接.md) | 假日延误 6 组离线复算断言全部通过，全部链接与文本检查通过 |

## 二、AI 辅助开发步骤、人工核对与修正实例

| 开发环节 | AI 工具协助内容 | 人工核对与修正细节 | 复核方式与结论 |
| --- | --- | --- | --- |
| 1. 同济官方校车与公交海报核验 | AI 辅助编写临时抓取脚本拉取 `jiading.tongji.edu.cn` 页面与海报原图，并对超高分辨率海报（如 14176×21264 学生班车海报）做分带及接缝裁剪 | 人工逐图核对后发现：原计划参考的旧链接返回 HTTP 404，重新定位 `5916/list.htm` 获取现行有效页面；同时逐行核实海报中的「下划线取消班次」（`06:25`、`07:10`、`12:55`、`15:15`）与「加粗周五增开班次」（`16:00`），纠正单纯文字识别遗漏；对官方海报未标票价的北安跨线和 11 号线短驳车拒绝采用网络传言定价，严格记为 `unknown` | 通过 [check_demo_route.py](../../Implementation/query-design/data/check_demo_route.py) 固化全部 6 组班次数量、时刻与来源 URL 断言，全部通过 |
| 2. 上海地铁票价与耗时官方交叉校验 | AI 初次检索通用网页给出汽车城至虹桥火车站 6–7 元、封浜至虹桥火车站 5–6 元；后续编写脚本直接探测 `service.shmetro.com` 官方接口 | 人工对比 `service.shmetro.com/i/p`（7 元 / 5 元）与 `service.shmetro.com/cphc/index.htm` 路径计算接口（`pt.aspx` 返回 10 元 / 8 元）存在差异，查阅上海市政府官方公告后确认系 **2026 年 12 月 1 日**执行新基准票价所致，主动废弃旧接口返回，改用已生效官方路径接口的 10 元 / 8 元与站间行车耗时（75 分钟 / 60 分钟） | 保留官方来源说明与实查记录于 [demo-route.json](../../Implementation/query-design/data/demo-route.json) 及 [data/README.md](../../Implementation/query-design/data/README.md) |
| 3. 日历与多段频率展开性能修正 | AI 设计并编写 `calendar_expand.py` 中的 `calendar_id` 与 `trip_windows` 展开逻辑 | 初期实现直接将两条高频地铁全天窗口乘积喂给回溯搜索，实测导致多段换乘与受阻试算搜索组合膨胀；经共同分析改为：对仅使用 `trip_windows` 且耗时恒定的下游地铁段，按前序到达时刻加换乘步行耗时做 `bisect_left` 最早衔接剪枝，保持计算结果严格等价的同时将单次查询与受阻试算压至 `4–10ms` | 在 [check_calendar.py](../../Implementation/query-design/check_calendar.py) 与 [check_demo_route.py](../../Implementation/query-design/data/check_demo_route.py) 实跑验证，速度与结果均符合预期 |
| 4. 受阻试算确认边界与接口规范修正 | AI 辅助编写 `run_query.py --mode trial` 与 5 份主线预期结果验证探针 | 首次探针测试发现：`02-deadline-diagnosis-trial.json` 若设 `departure_mode="earliest"`，`run_trial` 会自动将 `departure_at`（`12:25`）作为最早可离开下界并拒绝 `12:10` 的提前建议；人工核查规则后明确区分 `fixed`（允许提前采纳）与 `earliest`（下界保护拒绝 `before_earliest_departure`）两组对照用例 | 在 [check_demo_expected.py](../../Implementation/query-design/data/expected/check_demo_expected.py) 中全部跑通 28 项断言 |
| 5. 站点坐标核查与规范检查自动化 | AI 通过 OpenStreetMap 实体查询脚本获取同济嘉定/四平校园建筑物、公交站台与地铁站 WGS-84 坐标并转换为 GCJ-02 | 人工剔除同济周边重名干扰站点（如同名「松江大学城汽车站」或跨路口对向站台），逐一核对广楼/G楼、复楼/F楼、七号楼短驳车点、曹安公路绿苑路南门站牌、四平西南门及国康路站台坐标归属，并在 `demo-route.json` 中以 `osm_wgs84_to_gcj02` 明确区分高德中心点与 OSM 换算坐标 | 全部 16 个地点坐标范围校验、文档相对链接与 `AGENTS.md` 写作规范脚本检查全部通过 |

### 联调中的三次修正与边界核查

1. Codex 按[演示线路资料](../../Implementation/query-design/data/README.md)切换身份，在相同时间窗下复现教职工票价分项、小计和总价均为 500 分。增加回归断言后，先记录失败，再在方案资料中写入按身份计费及免预约规则。用同一份资料连续查询教职工和学生，分别得到 200 分和 500 分，调整试算沿用本次身份。公开版本保留原有计费规则，返回的行程只带本次金额。
2. 首版检查按整句是否含「无需预约」判断学生预约状态，把转诊单例外也算入普通学生。修正后先核对攻略的 `reservation.status` 和查询版本，再检查学生预约渠道、开放时间和转诊单限一次的说明。教职工另核对免预约及渠道为空。验证使用了[同次攻略的实际响应](http-integration.json)，未把模板追问计作模型调用。
3. 第 14 周同步 `ee47e04` 后，排查 `_plan_display` 对虹桥补充线 `trip_windows` 地铁段诊断班次的读取行为。先对照 `_plan_display` 源码注释（只使用已公布时刻、不从编号猜测）及前端 [presentation.js](../../Implementation/miniprogram/domain/presentation.js) 的 `[departure, line].filter(Boolean).join(' ')` 拼接逻辑，确认地铁段保持 `departure=null` 属有意约束而非缺陷，从而拒绝为频率展开地铁段编造官方发车时刻，并在 [check_demo_route.py](../../Implementation/query-design/data/check_demo_route.py) 中新增虹桥受阻 `--with-guide` 回归断言固化该边界。

## 三、AI 工具评价（有效做法与局限）

### 有效做法

1. **脚本化源头核查与数据验证闭环**：将网络网页抓取、大图裁剪检验、WGS-84→GCJ-02 批量换算以及 10 组只读断言脚本纳入同一验证流程，使每次数据与代码修订都能立即全量复测，避免人工抄录失误与回归破坏。
2. **结构化协议与边界对齐**：利用 AI 快速生成覆盖正常、受阻、试算拒绝、费用缺项与版本切换的对称 JSON 样例和预期基准，大幅降低了与 `server/`、`miniprogram/` 及维护页的接口联调沟通成本。
3. **快速定位复杂逻辑交互bug**：例如下游同耗时地铁窗口剪枝、以及 `earliest` 模式对 `run_trial` 的自动下界约束，均通过小脚本探针快速定位并补齐回归用例。

### 局限与应对措施

1. **外部时效性事实易使用过期记忆**：AI 训练记忆与部分旧接口仍停留在票价调整前的历史口径；必须坚持“回源官方页面/当前生效接口 + 留存实查时间”的原则，不能直接采信模型口头给出的票价或首末班车数值。
2. **图片表格视觉细节易被简化**：对海报中靠颜色、加粗、下划线区分的班次例外规则，模型直接概括时易漏项；需要通过原图局部放大裁剪与逐行人工核对表格来把关，并在校验脚本中精确比对全部时刻清单。
3. **测试 Evidence 文件副作用**：自动化脚本刷新时间戳型产物文件（`results.json`、`contract-checks.json`）易引入无关 diff；通过在执行检查前后定点还原未改动模块的结果文件并配合 `git diff --stat` 检查，保证提交历史干净可追溯。
