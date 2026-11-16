# ChengxianWu A2-R4B2-U2 Result & Guide Prototype Report

P03/P04已实现 **ACTUALLY INTERACTIVE SYNTHETIC WEB PROTOTYPE**。本轮构建102项、原回归68项、维护92项、U1 69项、U2 83项通过；17张实际截图及两张主图已生成。交付状态为 **PROTOTYPE IMPLEMENTED / TEAM RECONCILIATION REQUIRED**；默认now UI与旧输入规范的跨稿差异尚未关闭，本轮不标READY FOR A2-R4C。

复现：启动node tools/server.cjs → node tools/check-u2.cjs → node tools/render-u2.cjs → 查看PNG → node tools/report-u2.cjs → node tools/audit-u2.cjs。运行目录为Assignment-2/Prototypes/high-fi；[详细入口与步骤](../../README.md#r4b2-u2-结果诊断试算与攻略)。报告生成时间：2026-11-15T04:01:26.711Z。

## 1. Git Baseline

分支codex/a2-r2-interaction-supplement；HEAD a97fb08c8f3f16940459fa98fc7ef90ed162009b；origin/main与只读远端main均为a29d8ce3e38668715e86047b68c9d48eaea09084。领先／落后7／0。任务开始工作区干净，U1 Checkpoint已提交，main已包含在当前分支。未执行任何Git写操作。见[基线](baseline.json)。

## 2. Latest Main Reconciliation

已读取最新数据、架构、查询校验、课表适配、两份Interfaces、交互第16/18章、I01/I02、U1报告与交接。远端main未新增提交。正式服务入口的now行为已明确；离线领域样例不附交互扩展，继续按原完整时间计算。旧数据分稿、I01及U1显式日期回归与默认now UI仍需统一。逐项差异、最小handoff修改和负责人见[兼容表](compatibility.md)与[来源审计](latest-main-audit.json)。未改动正式接口及模型。

## 3. Time and Query Contract Alignment

fixed显示固定出发，earliest显示最早离开下界；latest_arrival_at独立保留。仅到达进入needs_input；相等时间窗口可提交但无证明行程；跨日保留两端完整日期与+08:00。interaction_context已提供时无损保留condition_origins、departure_intent与place_precision；旧U1无字段来源映射时不编造来源。合成试算时钟固定2026-11-02 17:00，past_adjustment固定18:00，均不冒称实际服务器时间。

## 4. U1 Context Preservation

U1交接页新增明确U2入口，原69项要求的未计算边界继续保留。共享handoff仅增加timetable_context，保留课程选择、来源修订与选择修订；P01/P02 HTML未修改。U2继承原conditions、ui、课表来源、身份偏好及修订；比对地点标识／名称／坐标、时区、模式、两端时间、身份、行李和偏好。不匹配固定素材时显示尚无可信模拟结果；主动载入素材明确替换演示输入。真实U1课程流程已纳入专项检查。

## 5. P03 Comparison

实际实现Loading、Results、No Applicable Scheme、Data Insufficient、Query Failed、Stale Result和独立Explanation Failed。有效候选显示出发／到达、耗时、费用、步行、换乘、版本及来源；无匹配限定收录范围，服务失败不冒称正常无结果。存在有效候选时保留攻略入口，并列其他资料不足或服务失败候选。总费用未知显示未知和已知小计，不显示为0。素材未提供第二条适用行程时不补造比较方案。

## 6. Diagnostic Presentation

“查看原因”读取原候选已有原因、状态、截止关联末段、最早完整到达、600秒缺口、来源及版本。关联L2不解释为唯一故障。合成领域证明与真实运营核验分开；无更细依据显示尚无可靠依据。诊断失败保留已有结果，重试只读取诊断，不触发新查询。原始证据在展开详情中核对。

## 7. Trial Adjustment

四阶段为Proposed Adjustment、Trial Calculation、Trial Result、User Decision。生效17:50条件、拟议17:48差异、完整试算条件和行程证明分开保存。证明复用正式deadline_blocked样例，版本V-DEMO-A1、预计19:15到达、余量0秒；成功不自动生效。earliest下界17:50时普通建议过滤17:48；主动硬约束修改另建提案，明确不属于原约束下可采纳建议。早于合成时钟的建议过滤。试算失败不解锁接受。

## 8. Accept and Reject

接受先展示原值、调整值、硬约束及保留截止；用户明确确认后建立新条件修订、重新校验、发起新查询。新行程重新绑定query_id和result_id，不冒用旧试算的查询标识。取消确认不应用。拒绝保持原条件、原结果和查询次数。手动修改、取消、版本变化或新提案使旧试算失效；迟到试算不能复活拒绝项。

## 9. P04 Same-version Guide

从P03所选适用行程进入P04，携带同次结果及完整资料快照。恢复核对条件与修订、行程query_id、候选版本及version_refs；不一致拒绝显示。直接打开P04不自动补造所选结果。七步攻略显示步行、候车、乘车、节点、服务日期、两端完整时间、来源、有效期和核验时间。预约渠道、具体行李限制及证明未提供的节点明确标缺项，不编造。

## 10. Cross-day and Precision

跨午夜素材由normal全部步骤固定平移，非运营事实。显示2026-11-15 23:30至11-16 01:05；第二段乘车服务日期11-16。U1校区精度继续显示未取得教室定位，不把课程校区伪装成教室或精确乘车点。320px页面日期、来源和长文本自然换行，无横向溢出。

## 11. Async Guards

每项内存操作绑定条件修订、查询、结果、资料版本、fixture及递增操作序号；只接纳当前活动操作。实测旧查询成功／失败、旧诊断成功／失败、旧试算成功／失败、旧解释成功／失败、接受后的旧结果以及取消后的成功／失败均被拒绝。拒绝旧回调只记日志，不弹旧错误或覆盖新状态。手动释放入口用于确定性复现，不是远端取消协议。

## 12. Failure Recovery

查询失败保留输入并可重试；诊断、试算与解释失败各自保留可信结果。地图失败保留完整文字攻略；解释失败不自动查询。资料更新先保留旧行程和来源并标旧版；固定库未提供新版时重查仍返回A1且继续旧版提示，不伪造新版本或混合字段。P04返回P03保留同次结果。

## 13. Synthetic Fixtures

共18份固定素材。正式样例来源为[query-examples.json](../../../../Interfaces/query-examples.json)@a29d8ce；派生项在canonical demo-data中逐项记录Input Context、Expected State、Source、Version、Mock Status和合成时钟。跨日统一平移，zero不填行程，partial_insufficient仅派生资料不足状态。诊断失败、试算失败与旧回调为展示／交付故障，不是现实交通事实。

| ID | Expected State | Source | Version / Mock Status |
| --- | --- | --- | --- |
| normal | results | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| no_match | no_match | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| data_insufficient | data_insufficient | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| data_service_failed | service_failed | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| partial_map_failed | results | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| unknown_fare | results | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| explanation_failed | results | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| deadline_blocked | no_match | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| arrival_only | needs_input | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| zero | no_match | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| crossday | results | U2 合成平移：normal 全步骤统一移至 2026-11-15T23:30:00+08:00；沿用版本证据标识，无真实运营含义 | U2-v1 / MOCK |
| diagnosis_failed | results | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| trial_failed | no_match | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| hard_bound | no_match | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| version_changed | results | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| old_trial | no_match | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| past_adjustment | no_match | Interfaces/query-examples.json @ a29d8ce | U2-v1 / MOCK |
| partial_insufficient | results | U2 固定状态派生：partial_map_failed 的受阻候选改为资料不足；非实际交通事实 | U2-v1 / MOCK |

## 14. Browser Test Results

本轮U2专项 **83 PASS / 0 FAIL**，浏览器Chrome/157.0.8103.52，执行时间2026-11-15T03:57:21.981Z。[逐项结果](interaction-checks.json)保存输入、实际状态、修订、查询／结果、版本及回调日志。JavaScript／本地HTTP错误0，非预期外部请求0。自动化检查不计作真人任务完成。

## 15. Legacy Regression

实际执行原verify.cjs：**68 PASS / 0 FAIL**，见[本轮原回归](regression-legacy/interaction-checks.json)。原68项断言源码保持逐字一致。build.cjs实际执行 **102 PASS / 0 FAIL**，见[构建清单](build-manifest.json)；本轮未替换构建断言，计数保持102。

## 16. U1 Regression

实际执行verify-u1.cjs：**69 PASS / 0 FAIL**，见[U1回归](regression-u1/interaction-checks.json)。原69项断言未删除或弱化。u1-browser仅增加JIGO_U1_OUT参数，保护历史证据；U1完整时间模式、课程转换、补问和旧回调行为保留。

## 17. Maintainer Regression

实际执行verify-r4b1.cjs：**92 PASS / 0 FAIL**，见[维护回归](regression-maintainer/interaction-checks.json)。原92项断言源码、维护适配层文本及四类合成公告均保持。P05—P07 HTML无修改，维护发布规则无修改。

## 18. Render and Visual Audit

render-u2.cjs实际操作原型，生成17张PNG；接受确认使用视口截图，其余为完整页面。已检查正常／异常状态、诊断、试算、确认、拒绝、同版与跨日攻略、旧版提示、解释和地图失败、320px窄屏。长条件与原始JSON放展开详情，按钮和正文无截断／遮挡，文档宽度不超过视口。见[渲染清单](render-manifest.json)与[逐图审计](visual-audit.json)。

## 19. Screenshot Inventory

P03/P04主图分别复制01与11；清单保存实际URL、状态、修订、查询、版本、视口及SHA-256。其他页面主图未覆盖。

| 文件 | 实际操作状态 | 视口 / 捕获范围 |
| --- | --- | --- |
| [01-normal-comparison.png](01-normal-comparison.png) | 正常比较：固定完整条件、指标、来源与版本 | 390px / full page |
| [02-data-insufficient.png](02-data-insufficient.png) | 关键资料不足，保留条件与候选原因 | 390px / full page |
| [03-no-match.png](03-no-match.png) | 查询正常完成但无匹配 | 390px / full page |
| [04-query-failed.png](04-query-failed.png) | 服务失败与无匹配分开 | 390px / full page |
| [05-partial-insufficient.png](05-partial-insufficient.png) | 有效方案继续显示，另一个候选资料不足 | 390px / full page |
| [06-diagnosis.png](06-diagnosis.png) | 末段L2、600秒缺口、来源和版本 | 390px / full page |
| [07-trial-difference.png](07-trial-difference.png) | 当前条件、拟议变更、试算条件与0秒余量证明 | 390px / full page |
| [08-accept-confirmation.png](08-accept-confirmation.png) | 实际原生确认框，原值与调整值并列 | 390px / viewport dialog |
| [09-accepted-new-result.png](09-accepted-new-result.png) | 明确接受后新修订与新查询 | 390px / full page |
| [10-rejected.png](10-rejected.png) | 拒绝后原条件和原查询不变 | 390px / full page |
| [11-same-version-guide.png](11-same-version-guide.png) | 七个步骤、日期、来源和同版资料 | 390px / full page |
| [12-cross-midnight-guide.png](12-cross-midnight-guide.png) | 跨午夜两天完整日期及各班次服务日期 | 390px / full page |
| [13-old-version.png](13-old-version.png) | 保留旧攻略和旧来源，资料更新提示重查 | 390px / full page |
| [14-explanation-failed.png](14-explanation-failed.png) | 解释失败不重查，系统步骤与来源保持 | 390px / full page |
| [15-map-failed.png](15-map-failed.png) | 地图入口失败，文字攻略保持 | 390px / full page |
| [16-hard-bound-proposal.png](16-hard-bound-proposal.png) | 普通建议过滤后，主动另建硬约束修改提案 | 390px / full page |
| [17-narrow-full-page.png](17-narrow-full-page.png) | 320px完整跨日攻略与可换行日期 | 320px / full page |

## 20. Evidence Boundary

本轮只证明ACTUALLY INTERACTIVE SYNTHETIC WEB PROTOTYPE。真实查询、AI推理、课表授权、地图、账号、数据库、微信开发者工具、微信真机和生产发布均未完成接入或验证。原51项计划保留原实际执行状态；本轮未新增真人任务通过记录。URL快照仅是合成前端交接，不提供真实凭据、授权或跨会话恢复保证。

## 21. File Audit

授权改动仅为P03/P04、共享JS/CSS/demo-data、工具、U2证据、P03/P04主图、README/design-notes及交互18.6状态。Assignment-1、其他作者分稿、Interfaces、Models、P01/P02与P05—P07 HTML、历史R4B1/U1证据保持。旧三组断言源码和维护业务层进行逐字核对。网络请求日志及新增结果层API扫描记录在[文件审计](static-audit.json)。最终执行git diff --check及全部文件名／统计核对。

## 22. Remaining Dependencies

**BLOCKER：** 默认now的最终产品入口仍与旧数据／I01和U1显式日期规范存在跨稿差异，TEAM RECONCILIATION REQUIRED。**OWNER：** Jambity11、Shalom0919、ChengxianWu；SE-MAX-F汇总团队口径。**NEXT ACTION：** 统一默认“现在出发”、指定日期、未来日期缺钟点和显式清除的规则；采用独立模式控件，now显示服务返回实际时刻，scheduled保留用户日期，不默认写入未指定日期；形成同步决定后做最小P01/P02适配，并保留旧69项兼容入口及新增now检查。

真实服务接入、结果访问凭据与新版资料由后续接口实现承担；这些未接入状态不升级为本轮通过事实。

## 23. Git Status

本轮变更未暂存、未提交、未推送；分支和HEAD保持基线，无冲突。最终git status --short、git diff --name-status、git diff --stat和git diff --check输出及逐文件哈希见static-audit.json。不存在Git合并／重置／清理操作。

## 24. Recommended Next Step

交付本地原型和证据供审阅；先关闭第22节默认now跨稿差异，再由团队批准进入A2-R4C真人任务与微信检查。当前结论：**PROTOTYPE IMPLEMENTED / TEAM RECONCILIATION REQUIRED**。不git add、不commit、不push。
