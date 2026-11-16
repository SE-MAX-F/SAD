# ChengxianWu A2-R4B2-U3 Implementation Report

结论：**PROTOTYPE READY / FINAL DOCUMENT RECONCILIATION PENDING**。

个人原型已按团队 `29c3ec7` 实现时间意图、必要补问、模拟服务执行取时及固定流程，并同步交互分稿、I01/I02、截图和验证工具。本轮为 **INTERACTIVE SYNTHETIC WEB PROTOTYPE**；两处正式跨稿冲突仍由团队处理。

复现步骤：保持本地静态服务运行，依次执行 `node tools/check-u3.cjs`、`node tools/render-u3.cjs`、`node tools/render-u3-models.cjs`，核对 PNG 后执行 `node tools/audit-u3.cjs`。命令工作目录为本原型根目录。历史默认入口的 FAIL 与兼容入口的 PASS 分别保存。

## 1. Git Baseline

分支 `codex/a2-r2-interaction-supplement`；HEAD `f0a9ed61ee4d1ccd0cdb353ac032c3247720c8b3`；origin/main 与只读 `ls-remote` 的远程 main 均为 `29c3ec727226122dd191827f6d403795203105ba`。个人分支领先9、落后0，修改前工作区干净。U2 已提交于 `e38a283a5cd1083b78a3ee2442d3052cb1b2db02`。

本地 main 停在 `6ec23b0acc3b0e27c692f38582a5dd05dc233979`，相对 origin/main 为本地独有1、远程独有34；本轮未切换或修改 main。见[基线与正式来源](baseline-and-decisions.json)。

## 2. Latest Team Decision Sources

| 正式来源 @29c3ec7 | 本轮执行规则 |
| --- | --- |
| [Feedback](../../../../Feedback.md)第38、40行 | 有条件默认now；固定程序流程；Agent loop及RAG为备选 |
| [任务分工](../../../../任务分工与交付.md)第46—58行 | 时间复用、未来日期补钟点、清除记录、执行取时和重查 |
| [服务约定](../../../../Interfaces/服务接口与恢复约定.md)§3、4、8.1、8.3 | 明确选择与清除优先、来源、任务关联、必要补问、实际计算条件及回调守卫 |
| [查询约定](../../../../Interfaces/查询输入与结果约定.md)§2、2.1 | 意图和计算模式分开；到达不反推出发；规范化后才判断必要缺项 |

来源摘录、行号、文件哈希与 Git blob 保存在基线 JSON。用户提供的最新 U3 Precheck 结论已重新核对，不冒称仓库另有独立 Precheck 文件。

## 3. Time Intent Implementation

now／scheduled 独立于 fixed／earliest。执行顺序为：本次明确选择与清除 → 复用有效用户和课程条件 → 判定默认now → 只补必要项 → 查询执行时形成完整计算输入。无钟点或时段、日期未填或为今天，且无有效明确出发、未来日期、最早下界或清除障碍时默认now。

未来日期缺钟点只补钟点；不完整时段保留；清除记录阻止默认回填。明确now解除相应清除障碍，但最早下界仍生效。指定值切now先确认并留草稿，切回scheduled复用原指定值，不把服务now时刻写成指定时间。

## 4. P01 Changes

[P01](../../src/p01-query.html)新增现在／指定意图控件，沿用四种计算条件入口、定位与课表预览应用。now不预填设备日期钟点，不默认学生，初始不自动查询。切换保留起终点、身份、行李、偏好和有效截止。

新增 `u3-now/today/future/period/arrival-now/arrival-future` 固定素材。课程应用后的时间意图控件保持可见；课程下界、上界和校区精度继续显示。

## 5. P02 Changes

[P02](../../src/p02-ai-confirm.html)在条件整理后仅显示必要缺项。未来11月6日缺钟点只显示一个钟点输入；主动清空后仍补问；未来仅到达保留截止且补出发条件。当前仅到达能整理为now时不重复补问出发。

P02切为now后缺项清零，显示“条件已完整，可直接查询”；完整条件进入查询，不新增整表确认。身份仅按资格需要补问，纯软偏好不阻断。

## 6. P03/P04 Actual Time

确定性模拟服务事件为上海时间2026-11-02 **17:50、17:51、17:52**。它们属于固定合成时钟，独立于设备时间。P03标明“由本次模拟服务处理确定”，回传实际 `departure_at`；重查使用下一事件、新query/result及条件修订。三个事件耗尽显示服务失败。

normal素材派生三个now结果：首段步行仍12分钟，首段候车8／7／6分钟，总耗时95／94／93分钟；固定班次及19:25到达保持。所有数值为合成演示。未匹配完整可信素材时仅显示实际条件和“尚无可信模拟结果”。

P04携带同次结果、原取时、query/result、修订、版本和跨日服务日期；打开、刷新攻略或返回P03不另取时。scheduled重查保持指定时刻、不消费时钟事件。P03/P04静态标记除内嵌JSON同步外保持原样。

## 7. Condition Origins and Clears

逐字段保存 `condition_origins`，区分user／default／course；保留 `departure_intent`、`place_precision`、主动清除字段、时间草稿和条件修订。课程选择、来源修订及选择修订通过 `timetable_context` 交接；手动覆盖只更新被改字段来源。

now实际时间由模拟服务确定，出发时间来源标default；已有地点来源和精度保持。字段来源不齐时不合成统一来源。测试分别检查清除与从未填写、课程与手动覆盖、单课复用已有出发及旧校验返回。

## 8. I01/I02 Synchronization

[I01](../../../../Models/interaction/source/I01_query_requery_sequence.mmd)补齐整理顺序、默认now、未来缺钟点、主动清除、仅到达分流、执行取时、实际条件、攻略原取时及重查。诊断与试算独立展示，沿用查询内部证明、下界和当前时间过滤；主动改硬约束仍先试算、再明确确认。

[I02](../../../../Models/interaction/source/I02_ai_query_clarification_sequence.mmd)采用固定协调：程序整理 → 必要解析 → 程序校验 → 按需P02 → 查询 → 可选解释。用户必要补问循环保留，Agent loop为备选。保留操作关联、取消与迟到返回、工具等待、结果先展示及解释失败恢复。单次模型等待15秒、每条新文本最多自动解析一次、每个新结果最多自动解释一次属于正式设计；浏览器固定MOCK未接入模型。

模型消息为逻辑消息，不新增正式HTTP接口或模型工具。

## 9. Model Render Audit

I01/I02均已重新解析并生成SVG、PNG，使用本机Chrome与Mermaid 12.1.0。两个模型解析通过，文本越出viewBox记录为0；最终PNG已视觉核对，备注、参与者、分支及箭头完整。

见[模型渲染审计](model-render-audit.json)与[逐图视觉记录](visual-audit.json)。模型目录保存同份 `U3_model_audit.json`；旧 `R4A_model_audit.json` 保留历史范围。I03/I04未修改。

## 10. Old Test Migration

[迁移表](test-migration.md)记录U1 #1、#8—10、#26—28、#39、#62—63及旧交接节点的原范围、新规则、替代检查和正式来源。原verify、verify-r4b1、verify-u1、verify-u2断言源码保持。

| 新执行入口 | PASS | FAIL | 原因与适用范围 |
| --- | ---: | ---: | --- |
| [原U1脚本／新版默认入口](historical-u1-default/interaction-checks.json) | 2 | 1 | 在旧 `#u1-handoff` 节点读取处停止；后续原断言未执行 |
| [原U2脚本／新版默认入口](historical-u2-default/interaction-checks.json) | 31 | 1 | 在旧 `#u1-handoff a` 导航处停止；后续原断言未执行 |
| [U1／显式scheduled历史入口](regression-u1/interaction-checks.json) | 69 | 0 | `u1-compat=1`，页面明确标历史兼容场景 |
| [U2／显式scheduled历史入口](regression-u2/interaction-checks.json) | 86 | 0 | 原83项及3个新增now结果素材；原断言未改 |

默认入口已直接进入结果层，因此旧中转节点不再存在。这两个FAIL原样留证；兼容入口通过只证明旧场景适用范围。新默认行为由U3独立检查，不将中止后未执行项计作通过。

## 11. New U3 Tests

[U3专项](interaction-checks.json)本轮 **50 PASS / 0 FAIL**。覆盖默认now、今天缺钟点、未来只缺钟点、不完整时段、主动清空与明确now恢复、意图确认／取消／草稿、硬约束保护、两种仅到达、课程来源与复用、实际取时、重查新关联、P04原取时、迟到／取消守卫、scheduled及固定解析流程。

设备Date被改到2042年后，服务实际取时仍为固定2026年事件；该项通过。320px检查通过。JavaScript／本地HTTP错误0、真实服务及外部请求0。逐项JSON保存实际输入、快照、关联和证据哈希。

## 12. Legacy Regression

原 `verify.cjs` 重新执行：**68 PASS / 0 FAIL**。见[Legacy记录](regression-legacy/interaction-checks.json)。原68项名称与断言保留。`build.cjs`重新执行：**102 PASS / 0 FAIL**，见[构建记录](build-manifest.json)。

## 13. U1 Regression

原 `verify-u1.cjs` 在明确scheduled历史入口重新执行：**69 PASS / 0 FAIL**。覆盖时间语义、课表转换、必要补问及旧回调守卫。新默认入口为 **2 PASS / 1 FAIL** 后中止，详见第10节；不声称原69项在新默认入口全部通过。

## 14. U2 Regression

原 `verify-u2.cjs` 在明确scheduled历史入口重新执行：**86 PASS / 0 FAIL**。原83项逐名称保留；循环素材检查自动增加now_0、now_1、now_2三项。诊断、试算证明、下界过滤、硬约束确认、P04同版、跨日及迟到守卫继续通过。新默认入口为 **31 PASS / 1 FAIL** 后中止，详见第10节。

## 15. Maintainer Regression

原 `verify-r4b1.cjs` 重新执行：**92 PASS / 0 FAIL**。见[维护端记录](regression-maintainer/interaction-checks.json)。维护适配层、四类公告素材、P05—P07 HTML及I03/I04保持原提交；原写入确认、结果核查和分项恢复无回退。

## 16. Screenshots

[截图清单](render-manifest.json)记录15张实际浏览器截图、URL、状态、视口与哈希；[视觉记录](visual-audit.json)逐图列核对结果。P01/P02当前主图已复制更新，P03/P04主图保留U2，新增取时证据单列于U3。

| 截图 | 内容 |
| --- | --- |
| [01](01-p01-default-now.png) | P01默认now，更新主图 |
| [02](02-scheduled-missing.png) | 明确scheduled缺项 |
| [03](03-p02-future-clock.png) | 未来日期只补钟点，更新P02主图 |
| [04](04-p02-cleared-clock.png) | 主动清空后补问 |
| [05](05-clear-then-now.png) | 明确now解除清除障碍 |
| [06](06-incomplete-period.png) | 不完整时段保留 |
| [07](07-arrival-now.png) | 仅到达now适用 |
| [08](08-arrival-future.png) | 未来仅到达补出发 |
| [09](09-course-priority.png) | 课程上下界优先 |
| [10](10-p03-actual-clock.png) | P03事件0、17:50 |
| [11](11-p04-original-clock.png) | P04原取时及七步 |
| [12](12-p03-requery-clock.png) | 重查事件1、17:51 |
| [13](13-scheduled-result.png) | 指定时间保持 |
| [14](14-narrow-now.png) | 320px首页 |
| [15](15-narrow-actual-result.png) | 320px实际取时结果 |

全部截图无横向溢出；最终PNG已核对，长时间戳和来源按卡片宽度换行。三张qa-contact联系表仅作视觉核对索引，不计为新增浏览器场景。

## 17. File Audit

[文件审计](static-audit.json)实际执行 **84 PASS / 0 FAIL**，核对授权路径、Git引用、未暂存状态、原断言名称和源码、维护适配层、旧素材、P03/P04数据外标记、截图和模型哈希、本地文档链接及脚本语法。

实际修改限于交互分稿、I01/I02及渲染、必要模型索引、P01/P02、共享资源、P03/P04内嵌数据、工具、原型说明、P01/P02主图及本轮证据目录。Assignment-1、Interfaces、其他作者分稿、I03/I04、P05—P07与历史R4B1/U1/U2目录均保持。详见逐文件路径与SHA-256清单。

## 18. Remaining Cross-doc Conflicts

1. [总稿附录A第811行](../../../../济时出发_系统设计.md)仍写没有表达时不默认今天或现在，与29c3ec7时间决定冲突。交团队同步，本轮未改。
2. [数据分稿§9.5第230行](../../../../数据与查询设计.md)要求未排序多偏好补优先项，[服务§3第45行](../../../../Interfaces/服务接口与恢复约定.md)不阻断完整查询。交团队同步；本轮保持现有软偏好兼容行为，未新增排序规则。

个人原型已执行最新明确决定；全仓正式文本尚未统一。

## 19. Git Status

分支、HEAD、origin/main和本地main保持第1节基线。工作区保留本轮修改及新增证据，未暂存、无冲突；最终路径、差异统计和状态见文件审计。未执行pull、merge、rebase、reset、clean、restore、add、commit或push。

## 20. Recommended Next Step

团队先同步第18节两处正式文本；负责人随后复核本轮差异与证据，再按团队流程提交和集成。真实查询接口、真实课表授权、真实AI工具、真实地图、微信真机及真实用户测试保留各自原状态；本轮模拟检查不替代这些执行记录。
