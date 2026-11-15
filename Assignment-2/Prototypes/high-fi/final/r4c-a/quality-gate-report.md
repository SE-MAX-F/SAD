# ChengxianWu A2-R4C-A Quality Gate Report

结论：**READY FOR R4C-B**。

| 验收维度 | 状态 |
| --- | --- |
| Prototype Quality Status | 本地合成Web原型质量门通过；范围为当前固定素材和实际执行的检查 |
| Formal Document Consistency Status | **FINAL DOCUMENT RECONCILIATION PENDING**，两处正式冲突未关闭 |
| Real User Task Validation Status | **PLANNED**；本轮未执行真人任务 |
| WeChat Validation Status | **NOT TESTED**；本轮未执行开发者工具或真机验收 |

复现步骤：启动本地静态服务，运行 `node tools/check-r4c.cjs` → `node tools/render-r4c-feedback.cjs` → `node tools/report-r4c.cjs` → 核对本轮PNG → `node tools/audit-r4c.cjs`。工作目录为本原型根目录。历史目录不作为本轮输出位置。

## 1. Git Baseline

分支 `codex/a2-r2-interaction-supplement`；HEAD `9b3bf8c3a1f1755e0b16101b41c1ae9a6728affb`；origin/main与只读远程main检查均为 `bbd2a9339842884f227472fa9366c4a8a5de06c0`。领先11、落后0。开始时工作区干净；U3已由 `0fc8b80` 提交，HEAD已合入已知正式main。

[基线文件清单](baseline-inventory.json)记录164个文件的SHA-256、最近Git提交、文件修改时间、大小及阶段范围。修改前原Legacy重新执行68 PASS；此结果仅属于修复前状态。

## 2. Latest Team Rules

已核对最新[Feedback](../../../../Feedback.md)、[任务分工](../../../../任务分工与交付.md)、[查询约定](../../../../Interfaces/查询输入与结果约定.md)、[服务约定](../../../../Interfaces/服务接口与恢复约定.md)、交互分稿、I01—I04、七页HTML、共享资源及R4B1/U1/U2/U3报告和清单。

main新增提交补充电脑端1系统自动导入与学校字典课次转换实测，未改变U3时间规则。该组件的实测不升级本Web课表MOCK为真实授权或微信验收通过。本原型继续以版本化固定素材展开多课次、保留校区精度并分开预览与应用。

时间规则沿用29c3ec7：明确选择与清除 → 复用有效条件 → 默认now → 必要补问 → 执行取时。now/scheduled与fixed/earliest分开。固定流程组织解析、校验、查询和可选解释。P05按服务§5.2明确区分未找到、仍在处理、无法确认和明确失败终态。

## 3. Seven-page Overview

| 页面 | 本轮验收范围 | 修复 |
| --- | --- | --- |
| P01 | now、scheduled、下界／截止、课表、定位、条件来源 | 编辑焦点与辅助文字对比 |
| P02 | 未来只缺钟点、主动清空、单课程地点、必要补问回调 | 同一编辑焦点与对比修复 |
| P03 | 实际条件、query/result、修订、结果、诊断试算、接受拒绝 | 返回／修改条件交接，保持截止和来源 |
| P04 | 同次同版、实际取时、跨日服务日期、地图失败、返回 | 可见反馈入口及原查看上下文 |
| P05 | 正文校验、操作关联、Unknown、核查与新尝试 | 未找到保持未知，明确失败才重试，移除跨会话正文缓存 |
| P06 | 成功、故障、权限、真实事项导航 | 窄屏操作列纵向展示及对比 |
| P07 | 原句、候选、人工纠错、保存、检查、确认、核查、关联恢复 | 仅文字对比；HTML和维护业务适配层保持 |

七页均为 **INTERACTIVE SYNTHETIC WEB PROTOTYPE**。具体缺陷、复现、原因、修复、测试及文件见[最小修复记录](defect-log.md)。

## 4. New Default Flow Migration

新版入口从P01真实点击查询直接进入P03，未恢复旧 `#u1-handoff` 中转。新增默认流程完整执行U1等价69项、U2等价86项，分别记录在[默认U1](default-u1/interaction-checks.json)和[默认U2](default-u2/interaction-checks.json)。

默认U2每组先经P01查询，再明确载入对应合成素材；手动回调、直接P04与伪造快照守卫使用显式测试输入。用户全链路J-01—J-20由可见控件导航，不以URL直达替代正常页面跳转。课程素材未匹配交通结果时保留“尚无可信模拟结果”，后续诊断任务明确替换为领域合成素材，不把替换后的行程归因于课程查询。

## 5. Legacy Test Mapping

[追踪表](legacy-test-mapping.md)与[机器清单](legacy-test-mapping.json)逐项列出U1全部69项、U2全部86项，以及Legacy68项。原默认入口尚未执行的断言均有本轮新默认检查ID、规则、执行结果和适用范围；旧中转节点、字面queryID和旧修订常量标为 **SUPERSEDED BY NEW SPEC**，保留其条件、结果关联和不冒用旧路线的需求。

原U1/U2脚本及U3历史失败记录完整保留。历史兼容入口本轮69／86 PASS，仅证明旧scheduled范围。新版默认69／86 PASS单列，不混计。

P05修复后原Legacy脚本实际24 PASS后，等待missing变failed超时退出，后续44项未执行，退出码1；见[原样中止记录](legacy-original/aborted-checks.json)。新Legacy把该项前置素材改为明确失败证明failed，保留原68项名称和要求，实际68 PASS。F-missing/pending/unknown另测未知终态，F-07/08测明确失败与关联新尝试；不通过兼容开关恢复错误规则。

## 6. P01-P05 Full Journey

[全链路记录](journey-checks.json)中的J-01—J-20覆盖默认now、实际17:50、指定时间、未来补钟点、仅到达补问、课表导入／预览／明确应用、单地点补问、诊断、独立试算、拒绝、确认接受、新结果、攻略、反馈和返回。

检查每次交接的条件、修订、query/result、版本、来源、精度与实际取时。P03回P01保留最晚到达；P04和P05返回沿用原结果与原取时；接受建议建立新query/result并保持截止。未匹配素材不生成行程。合成班次与本地写入均明确标MOCK。

## 7. P06-P07 Maintainer Journey

同一全链路记录中的13项M检查及1项共用环境检查覆盖P06新资料入口、候选原句定位、人工改值与核验分离、逐项采用核对、保存、检查、发布确认、未知核查，以及反馈事项复核后的关联恢复。

新资料无旧公开版；核查成功后采用模拟实际新版本。反馈关联恢复从P06反馈事项进入，发布写入次数保持、仅关联次数增加。工作台故障与权限拒绝不呈现可操作事项。原维护专项另行92 PASS，未修改发布业务规则。

## 8. P05 Unknown Recovery

[P05专项](feedback-checks.json) **21 PASS / 0 FAIL**。提交先建立MOCK上下文，再发送冻结正文；未决期间阻止重复提交。未找到、仍在处理和无法确认继续原操作核查，不显示重试。只有明确失败终态才开放新尝试，并关联前次失败。

已保存核查不重复写入；旧已处理回调不覆盖新成功。原方案、查看版本、查询、结果、条件和取时通过攻略交接并校验；不匹配上下文拒绝提交。刷新不伪造跨会话恢复。所有操作键、计数和核查结果均为本地MOCK，无真实提交凭据或后台核查。

## 9. Async and Version Guards

默认U1覆盖旧定位、课表读取、课次转换和补问成功／失败；默认U2覆盖旧查询、诊断、试算、解释、拒绝与取消后的旧成功／失败，以及同次结果／同版攻略、跨午夜和混版拒绝。U3补充now重查新取时与P04原取时。

维护92项覆盖旧提取、保存、检查和发布核查返回，未知状态不可绕过；发布成功后只恢复关联。P05专项补充重复提交、核查期间伪造重试、旧回调重放与跨结果拒绝。修改条件立即使旧结果和提案失效。

## 10. Browser Test Results

下列均为本轮实际执行；[统一执行记录](run-summary.json)保留开始／结束时间、源码版本、输出路径及退出码。

| 检查 | PASS | FAIL／退出 |
| --- | ---: | --- |
| Build | 102 | 0 |
| Legacy原样／修复前 | 68 | 0，前状态证据 |
| Legacy原样／修复后 | 24 | 超时退出码1；后续44项未执行 |
| Legacy明确失败素材迁移 | 68 | 0 |
| Maintainer原92项 | 92 | 0 |
| 原U1 scheduled兼容入口 | 69 | 0 |
| 原U2 scheduled兼容入口 | 86 | 0 |
| U3 | 50 | 0 |
| R4C新版默认U1 | 69 | 0 |
| R4C新版默认U2 | 86 | 0 |
| R4C用户及维护全链路 | 34 | 0 |
| R4C P05恢复 | 21 | 0 |
| R4C视觉／可访问性 | 29 | 0 |

新增测试逐项保存测试ID、输入、动作、预期、实际、PASS/FAIL、适用规则、源码版本、执行时间及MOCK标记。原断言文件未删改。各有效专项JavaScript／本地HTTP错误0，真实外部请求0。

## 11. Accessibility Audit

[可访问性记录](visual-checks.json)检查编辑弹层焦点移入、Tab循环、Escape关闭与焦点返回，意图按钮Enter操作和aria-pressed状态、错误状态通知、原生发布确认焦点及Escape无写入。三视口逐页检查可见控件中心点击命中和遮挡。

实际计算主内容与导航内可见文字的前景／背景对比：普通文字不低于4.5:1、大文字不低于3:1；禁用控件不计入。此为本轮明确范围的浏览器检查，不作为完整WCAG认证或屏幕阅读器实测。

## 12. Visual Audit

390px、320px、1440px覆盖七页共21状态；检查整页溢出、控件边界、点击命中、长字段折行与文字对比。发现并修复窄屏工作台操作列和文字对比后才生成本轮受影响截图；历史截图与主图不覆盖。

最终PNG人工视觉核对记录见[视觉复核](visual-review.json)。P01—P05保持手机卡片结构，P06窄屏记录纵向排列，P07宽屏仍为三栏，窄屏为单列；只调整可读性与缺陷涉及导航。

## 13. Screenshot and Evidence Inventory

[21张页面截图及检查](visual-checks.json)、[3张反馈恢复截图](feedback-render.json)保存实际状态和SHA-256。反馈恢复图分别为[核查未决](P05-lookup-pending.png)、[未找到仍未知](P05-not-found.png)、[明确失败](P05-explicit-failed.png)。

[基线清单](baseline-inventory.json)、[缺陷记录](defect-log.md)、[旧断言映射](legacy-test-mapping.json)、[执行汇总](run-summary.json)、[文件审计](static-audit.json)共同组成验收证据。联系表仅为人工查看索引，不计作新增页面或用户任务。

## 14. R4C-B Real Task Plan

[真实任务计划](r4c-b-real-task-plan.md)准备TC-01—04、SCH-01—04、DG-01—04、ADJ-01—04、AG-01—04和EX-01—04共24项。每项提供目标、前置条件、固定MOCK入口、操作、观察指标、完成判定、理解问题和证据填写位置，并提供实际操作记录表及错误分类。

全部状态PLANNED；参与者、耗时、实际动作、观察、原话、完成判定和证据链接均由真实执行填写。本轮未生成真人通过率、访谈结论或微信结果。

## 15. Remaining Formal Document Conflicts

1. [总稿附录A第811行](../../../../济时出发_系统设计.md)仍禁止默认今天或现在，与已确认时间决定冲突。
2. [数据§9.5第230行](../../../../数据与查询设计.md)要求未排序多偏好补优先项；[服务§3第45行](../../../../Interfaces/服务接口与恢复约定.md)不为排序阻断完整查询。

最新main未关闭这两处。保持原软偏好兼容行为，不改其他作者正文、不重定义排序规则。Formal Document Consistency Status继续为FINAL DOCUMENT RECONCILIATION PENDING。

## 16. File Audit

[文件审计](static-audit.json)实际执行 **85 PASS / 0 FAIL**，逐项核对授权路径、Git基线、历史哈希、原断言、维护业务适配层、全部HTML与数据、源码／工具语法、执行计数、证据字段、截图哈希和本地文档链接。

Assignment-1、Interfaces、Models、其他作者正式分稿、P06/P07业务规则和R4B1/U1/U2/U3历史证据均保持。本轮源修改集中在hifi.js、hifi.css和U3输出目录参数；其余为R4C测试工具、说明和本轮证据。

## 17. Git Status

保持第1节分支与引用，工作区保留本轮修改及新增材料；未暂存、无冲突。最终 `status --short`、`diff --name-status`、`diff --stat` 与差异检查记录在文件审计。未执行pull、merge、rebase、reset、restore、clean、add、commit或push。

## 18. Recommended Next Step

按R4C-B计划开展真实参与者操作与理解任务，现场填写24项记录并保存证据；团队同步两处正式文本冲突。微信开发者工具、真机和真实服务集成继续按各自验收安排执行。当前READY FOR R4C-B只表示本合成原型具备开展该阶段任务的条件。
