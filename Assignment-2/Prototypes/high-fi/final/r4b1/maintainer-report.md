# ChengxianWu A2-R4B1 Maintainer Prototype Report

**READY FOR A2-R4B2**。P06／P07 已形成可操作的合成 Web 原型，四类公告、修订检查、明确确认发布、未决操作恢复和迟到回调守卫均有浏览器记录。构建 104 项、原回归 68 项、R4B1 专项交互 92 项通过；15 张专项截图另行留证。全部保存、发布及核查均为本页内存 MOCK / DEMO。

复现顺序：启动静态服务 → build → verify → verify-r4b1 → render-r4b1 → audit-r4b1。命令见[运行说明](../../README.md)。当前页可直接切换四类正式样例、选择结果并手动释放回调。刷新与返回建立新演示，不恢复上一页内存操作。

## 1. Git Baseline

工作分支 `codex/a2-r2-interaction-supplement`；HEAD `0c68e5c5a5ecf78b138d56e4f583e3321143e201`；origin/main `7456ca8a7772698fbee6a114e7f00cbf29f9ab11`；ahead／behind 为 4／0。起始工作区干净，无未解决冲突。只读 `ls-remote` 核对远端 main 与本地引用一致；R2／R3／R4A 已提交基线保留。

## 2. Latest Business Rule Sources

以[反馈与发布设计](../../../../反馈与发布设计.md)4.4—4.7、5.1、5.5 为正式规则；按[交互分稿](../../../../交互与界面设计.md)17、18.1、18.3 衔接 R3 和 R4A。已读取分工、Feedback、I03／I04、原型与工具及《解释与公告核对依据》。四类完整原文以正式分稿 §5.5 为准；不把领域分稿中的增班、未知恢复日和费用澄清样例冒充本轮四类完整发布素材。

## 3. Existing Prototype Preservation

P01—P05 HTML、Assignment-1、I01—I04 及其他作者正文零修改。原 68 项断言名称完整保留；P07 前置操作改为实际采用、核对、保存、检查，恢复检查等待异步返回。共享脚本仅对带 `data-r4` 的 P07 启用新适配层；P06 补充入口上下文及权限事件守卫。用户侧回归继续执行。

## 4. P06 Changes

保留 Loading、Ready、Empty、Load Failed、Permission Failure、Session Expired。复用“新资料录入”，保留事项与反馈入口；已有事项带入草稿、字段、原依据及查看版本。新增资料没有原公开版。拒绝权限时既隐藏入口，也拦截重新显示后的伪造点击；学生身份参数不能授权。

## 5. P07 Announcement Input

提供人工录入和公告整理两种方式；包含原文、发布方、标题、入口、发布时间、获取时间及适用范围。发布时间缺失独立显示；来源修改形成新快照，历史保存在当前页内存。元数据和正文不静默替换旧依据。

## 6. Extraction Simulation

采用 `SE-MAX-F-5.5-R4B1-v1` 固定素材。点击提取进入 Extracting，模拟适配层返回候选，实际执行数组／字段类型及原句起止内容检查。未匹配固定正文时转人工，不生成交通事实。120ms 仅为演示交付延时，手动模式可延后和乱序释放。

## 7. Evidence-to-Field Review

原文与候选并排。每段摘录核对来源修订、字符范围与实际文本，点击才生成精确高亮；旧来源定位失败不伪造高亮。方向字段关联两段站点原文，站点摘录同时列出节点及方向字段。无依据、冲突双方、定位失败和人工补充依据分别展示。

## 8. Human Correction

逐项采用不等于核验。界面区分 AI Suggested、Human Edited、Human Verified、Pending Verification；展示原值、候选和当前值。支持人工补值、未知、待核实、补充来源／原句／理由。重新提取只更新候选，不覆盖人工值。勾选未知状态不消除关键缺项阻断。

## 9. Four Official Cases

| 样例 | 实际处理 |
| --- | --- |
| 正常公告 | 逐项采用核对后保存，当前修订检查通过，明确确认后模拟发布 |
| 关键缺项 | 无资格原句，资格空值；可保存，缺少资格依据阻止发布；无需预约不被解释成有资格 |
| 费用未知 | 费用保持空值，未填零；一般提醒保留，其他条件通过后可确认发布 |
| 来源冲突 | 保留学生与教职工双方原句，资格不选边不合并；可保存，补来源、处理理由及人工核对后才重新检查 |

## 10. Draft Save and Revision

提取不保存草稿。页面编辑标未保存；保存单独进入 Draft Saving，成功采用对应修订，失败保留输入，不明保留操作关联并提供核查。保存提交内容与后续编辑分开留在模拟记录中；旧成功或失败不覆盖新稿。原保存核查成功时，新编辑仍显示未保存。

## 11. Check and Publish Guards

只检查已保存当前修订。检查来源、方向节点、日期日历、关键时间、必要乘车点、资格、预约、费用、行李、冲突及公开版本，分列阻断与一般提醒。任意相关编辑及摘要排版修改立即使旧检查失效；受影响字段重核，其他有效人工记录保留。页面按钮与事件处理使用同一守卫；未决发布／撤下期间不能借编辑、切换样例、重检或重新核验清除操作。

## 12. Publish Confirmation

点击发布仅打开确认框，不产生发布事件。确认展示对象、方向节点、日期日历、来源、变更摘要、当前草稿修订、Passed 与一般提醒，以及“确认发布后，新查询使用这一版资料”。返回核对不发布；明确确认时再次执行权限、版本、修订及未决操作守卫。

## 13. Failure and Side-effect Recovery

保留发布成功、明确失败、结果不明、已撤下及反馈关联失败。未知先核查原资料操作；已发布关联失败只恢复反馈记录，不重复发布。版本过时读取差异后撤销人工核验资格，保留草稿并重新保存检查。撤下成功不生成新版本；撤下失败／未知不预报已撤下。

## 14. Async Callback Protection

浏览器实际释放旧提取成功、旧失败、取消后返回、原文编辑后返回、人工编辑后返回、转人工后的返回、新失败之后的旧成功、旧保存成功／失败、旧检查通过及旧发布核查失败。每个操作绑定事项、草稿、来源、编辑、已保存修订和当前序号；资料核查另绑定原操作。拒绝旧写回调只限制页面更新，仍保留原提交结果关联。

## 15. Visual and Interaction Design

沿用蓝色、字体和卡片体系。桌面三栏对照；1200px 以下两栏，800px 以下单栏。字段和长原文各自滚动，当前长值折行展示；窄屏工作台表格在卡片内滚动。原生对话框提供模态与键盘焦点，状态使用 live region；正文使用文本节点，指令和 HTML 不执行。

## 16. Browser Interaction Tests

[原回归](../interaction-checks.json)68 PASS／0 FAIL；[R4B1 专项](interaction-checks.json)92 PASS／0 FAIL。环境为本地 Chrome 157，无页面脚本错误、HTTP 加载错误或外部请求。专项覆盖四类样例、双向依据关联、全人工流程、补充依据、检查失效、发布确认、版本过时、未决动作绕过、恢复和乱序回调。结果限 Prototype Interaction Passed。

## 17. Render Audit

[渲染清单](render-manifest.json)保留源码与工具哈希、视口、字段滚动位置、文档宽度和截图哈希；[逐图审计](visual-audit.json)另记人工观察。15 图无整页横向溢出和窄于 70px 的可见文本输入。发布确认截图取模态视口；其余全页截图保留页面末尾，字段容器按目标字段滚动。已修复窄屏导航溢出，并将费用空值及人工纠错字段滚入对应截图。

## 18. Screenshot Inventory

| 文件 | 内容 |
| --- | --- |
| [01](01-dashboard.png) | P06 工作台；同步正式主图 |
| [02](02-announcement-input.png) | 新资料公告输入 |
| [03](03-normal-review.png) | 正常候选与第二段原文高亮；同步 P07 主图 |
| [04](04-critical-missing.png) | 资格缺项、可保存、禁发布 |
| [05](05-unknown-fare.png) | 费用空值、一般提醒、允许确认发布 |
| [06](06-source-conflict.png) | 双方原句与资格冲突阻断 |
| [07](07-human-correction.png) | 人工纠错与补充来源，尚未核验 |
| [08](08-check-invalidated.png) | 摘要编辑使检查失效；同步正式状态图 |
| [09](09-publish-confirmation.png) | 明确发布确认 |
| [10](10-publish-unknown.png) | 发布未知，先核查；同步正式状态图 |
| [11](11-relation-failed.png) | 已发布 v4 后只恢复关联；同步正式状态图 |
| [12](12-publish-failed.png) | 明确失败保留草稿；同步正式状态图 |
| [13](13-narrow-long-text.png) | 390px 长原文与长字段 |
| [14](14-desktop-long-source.png) | 桌面长原文对照 |
| [15](15-dashboard-narrow.png) | 390px 工作台和卡片内表格滚动 |

## 19. Prototype Evidence Boundary

无真实 AI、维护接口、数据库、生产系统或凭据；无跨会话操作恢复。任意正文仅支持人工维护，固定素材外不生成候选。程序检查为四类合成素材及其字段编辑的界面规则演示，不等同于真实站点连通、任意公告领域解析或外部来源真实性判定。EX-01—EX-04 均为 PLANNED Real Task Validation，原 51 项计划与微信实测状态不升级。

## 20. File Audit

仅修改授权的 P06／P07、必要共享资源、说明、工具、对应 final 及交互分稿 18.4 同步记录。完整文件列表与哈希见[静态与范围审计](static-audit.json)。Assignment-1、其他作者正文、Interfaces、Models、P01—P05 HTML 均零差异。

## 21. Static Checks

[build](../build-manifest.json)104 PASS／0 FAIL，覆盖 HTML、内嵌 JSON、本地页面链接、JS 解析、CSS 及 P02 基线。专项静态审计还检查全部工具解析、原 68 断言名称保留、记录哈希、截图哈希、说明本地链接、无维护适配层网络／持久存储调用，以及 `git diff --check`。

## 22. Remaining Dependencies

Jambity11 提供正式提取结构、位置编码、取消／超时和保存不明核查协议；维护服务负责真实权限、事务、版本及持久操作恢复，领域服务执行真实节点、日历、资格与限制检查。EX-01—EX-04 需要真实维护者操作记录。上述均不计入本轮合成 Web 通过结果。

## 23. Git Status

当前修改保留在个人分支工作区；无 staged 文件、无冲突。本轮未执行 add、commit、push、pull、merge、rebase、reset、clean 或 restore。HEAD 与 origin/main 引用保持基线值。

## 24. Recommended Next Step

**READY FOR A2-R4B2**。按本轮四类固定素材组织真实维护者 EX-01—EX-04 操作与理解检查，分别记录耗时、错误、理解和发布恢复动作；再按正式服务协议接入，保留当前合成回归作为对照。
