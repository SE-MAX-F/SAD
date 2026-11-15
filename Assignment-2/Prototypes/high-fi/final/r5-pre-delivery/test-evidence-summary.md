# 自动化测试证据摘要

结论：本轮提取既有执行JSON，不重新运行P01—P07、不改写历史结果。以下为AUTOMATED BROWSER EVIDENCE或自动静态检查；不计作本次人工测试。时间采用原JSON的UTC时间，不以审计生成时间或文件修改时间补写执行时间。

最新归档提交为c788df1；运行时基线为9b3bf8c且含当时工作区实现。R4C-A各有效专项记录的源码/工具哈希均与当前c788df1相同。Build本身无独立源码哈希，由同轮[run-summary](../r4c-a/run-summary.json)关联；File Audit见[85项文件审计](../r4c-a/static-audit.json)。没有Git HEAD字段的原JSON保持原状，不倒填为执行于c788df1。

## 最新质量门执行

| 检查／JSON | 实际结果 | 原执行时间UTC | 适用源码版本／哈希 | 范围 |
| --- | --- | --- | --- | --- |
| [r4c-a/build-manifest.json](../r4c-a/build-manifest.json) | 102 PASS / 0 FAIL | 2026-11-15T09:35:01.982Z | JSON未单列Git HEAD；无独立sourceHashes字段，沿原轮次汇总关联 | 静态HTML/JSON/链接/JS构建检查 |
| [r4c-a/legacy-original/aborted-checks.json](../r4c-a/legacy-original/aborted-checks.json) | 24 PASS；ABORTED，exit 1 | 2026-11-15T09:35:01.829Z | 9b3bf8c3a1f1755e0b16101b41c1ae9a6728affb；20/20记录哈希匹配当前源码 | 原Legacy：missing旧语义等待超时；后续44项未执行 |
| [r4c-a/legacy-migrated/interaction-checks.json](../r4c-a/legacy-migrated/interaction-checks.json) | 68 PASS / 0 FAIL | 2026-11-15T09:36:00.915Z | 9b3bf8c3a1f1755e0b16101b41c1ae9a6728affb；11/11记录哈希匹配当前源码 | Legacy 68项；迁移版以明确失败证明替换错误前置素材 |
| [r4c-a/maintainer/interaction-checks.json](../r4c-a/maintainer/interaction-checks.json) | 92 PASS / 0 FAIL | 2026-11-15T09:36:00.783Z | JSON未单列Git HEAD；8/8记录哈希匹配当前源码 | 维护候选、原句、保存、检查、发布及恢复 |
| [r4c-a/u1-compatibility/interaction-checks.json](../r4c-a/u1-compatibility/interaction-checks.json) | 69 PASS / 0 FAIL | 2026-11-15T09:37:19.796Z | R4B2-U1-v1 / 111e445 / 7456ca8；13/13记录哈希匹配当前源码 | P01/P02时间、课表、必要补问及守卫；兼容/默认入口按路径区分 |
| [r4c-a/u2-compatibility/interaction-checks.json](../r4c-a/u2-compatibility/interaction-checks.json) | 86 PASS / 0 FAIL | 2026-11-15T09:37:19.745Z | JSON未单列Git HEAD；9/9记录哈希匹配当前源码 | P03诊断、试算、同次攻略与版本；83与86项按素材版本区分 |
| [r4c-a/u3/interaction-checks.json](../r4c-a/u3/interaction-checks.json) | 50 PASS / 0 FAIL | 2026-11-15T09:38:25.336Z | JSON未单列Git HEAD；13/13记录哈希匹配当前源码 | 默认now、清除、执行取时与重查 |
| [r4c-a/default-u1/interaction-checks.json](../r4c-a/default-u1/interaction-checks.json) | 69 PASS / 0 FAIL | 2026-11-15T09:38:25.337Z | 9b3bf8c3a1f1755e0b16101b41c1ae9a6728affb；13/13记录哈希匹配当前源码 | P01/P02时间、课表、必要补问及守卫；兼容/默认入口按路径区分 |
| [r4c-a/journey-checks.json](../r4c-a/journey-checks.json) | 34 PASS / 0 FAIL | 2026-11-15T09:39:26.507Z | 9b3bf8c3a1f1755e0b16101b41c1ae9a6728affb；20/20记录哈希匹配当前源码 | 用户20项、维护13项及环境1项，真实页面导航MOCK |
| [r4c-a/default-u2/interaction-checks.json](../r4c-a/default-u2/interaction-checks.json) | 86 PASS / 0 FAIL | 2026-11-15T09:39:26.541Z | 9b3bf8c3a1f1755e0b16101b41c1ae9a6728affb；9/9记录哈希匹配当前源码 | P03诊断、试算、同次攻略与版本；83与86项按素材版本区分 |
| [r4c-a/feedback-checks.json](../r4c-a/feedback-checks.json) | 21 PASS / 0 FAIL | 2026-11-15T09:48:49.683Z | 9b3bf8c3a1f1755e0b16101b41c1ae9a6728affb；23/23记录哈希匹配当前源码 | P05未知核查、明确失败、新尝试及重放守卫 |
| [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | 29 PASS / 0 FAIL | 2026-11-15T09:48:49.492Z | 9b3bf8c3a1f1755e0b16101b41c1ae9a6728affb；23/23记录哈希匹配当前源码 | 三视口七页21状态及8项焦点/环境检查 |
| [r4c-a/static-audit.json](../r4c-a/static-audit.json) | 85 PASS / 0 FAIL | 2026-11-15T09:50:34.293Z | 9b3bf8c3a1f1755e0b16101b41c1ae9a6728affb；无独立sourceHashes字段，沿原轮次汇总关联 | 文件范围、哈希、阶段和证据检查 |

原Legacy JSON的failed=0不表示套件通过：24项PASS后等待失败终态超时，exit=1，后续44项未执行。[原样中止记录](../r4c-a/legacy-original/aborted-checks.json)与[原日志](../r4c-a/legacy-original.log)保留。[迁移版68 PASS](../r4c-a/legacy-migrated/interaction-checks.json)独立列示。U1/U2兼容69/86不等于默认69/86；后者另有完整记录。

## 各历史阶段记录

| 检查／JSON | 实际结果 | 原执行时间UTC | 适用源码版本／哈希 | 范围 |
| --- | --- | --- | --- | --- |
| [r4b1/interaction-checks.json](../r4b1/interaction-checks.json) | 92 PASS / 0 FAIL | 2026-11-14T13:31:42.707Z | JSON未单列Git HEAD；4/8记录哈希匹配当前源码 | 维护候选、原句、保存、检查、发布及恢复 |
| [r4b1/static-audit.json](../r4b1/static-audit.json) | 28 PASS / 0 FAIL | 2026-11-14T13:33:48.429Z | JSON未单列Git HEAD；无独立sourceHashes字段，沿原轮次汇总关联 | 文件范围、哈希、阶段和证据检查 |
| [r4b2-u1/build-manifest.json](../r4b2-u1/build-manifest.json) | 102 PASS / 0 FAIL | 2026-11-14T14:05:16.768Z | JSON未单列Git HEAD；无独立sourceHashes字段，沿原轮次汇总关联 | 静态HTML/JSON/链接/JS构建检查 |
| [r4b2-u1/interaction-checks.json](../r4b2-u1/interaction-checks.json) | 69 PASS / 0 FAIL | 2026-11-14T14:05:28.722Z | R4B2-U1-v1 / 111e445 / 7456ca8；5/13记录哈希匹配当前源码 | P01/P02时间、课表、必要补问及守卫；兼容/默认入口按路径区分 |
| [r4b2-u1/regression-legacy/interaction-checks.json](../r4b2-u1/regression-legacy/interaction-checks.json) | 68 PASS / 0 FAIL | 2026-11-14T14:05:18.775Z | JSON未单列Git HEAD；4/11记录哈希匹配当前源码 | Legacy 68项；迁移版以明确失败证明替换错误前置素材 |
| [r4b2-u1/regression-maintainer/interaction-checks.json](../r4b2-u1/regression-maintainer/interaction-checks.json) | 92 PASS / 0 FAIL | 2026-11-14T14:05:38.953Z | JSON未单列Git HEAD；5/8记录哈希匹配当前源码 | 维护候选、原句、保存、检查、发布及恢复 |
| [r4b2-u1/static-audit.json](../r4b2-u1/static-audit.json) | 41 PASS / 0 FAIL | 2026-11-14T15:52:07.481Z | [object Object]；无独立sourceHashes字段，沿原轮次汇总关联 | 文件范围、哈希、阶段和证据检查 |
| [r4b2-u2/build-manifest.json](../r4b2-u2/build-manifest.json) | 102 PASS / 0 FAIL | 2026-11-15T03:57:20.020Z | JSON未单列Git HEAD；无独立sourceHashes字段，沿原轮次汇总关联 | 静态HTML/JSON/链接/JS构建检查 |
| [r4b2-u2/interaction-checks.json](../r4b2-u2/interaction-checks.json) | 83 PASS / 0 FAIL | 2026-11-15T03:57:21.981Z | JSON未单列Git HEAD；3/9记录哈希匹配当前源码 | P03诊断、试算、同次攻略与版本；83与86项按素材版本区分 |
| [r4b2-u2/regression-legacy/interaction-checks.json](../r4b2-u2/regression-legacy/interaction-checks.json) | 68 PASS / 0 FAIL | 2026-11-15T03:57:21.982Z | JSON未单列Git HEAD；4/11记录哈希匹配当前源码 | Legacy 68项；迁移版以明确失败证明替换错误前置素材 |
| [r4b2-u2/regression-maintainer/interaction-checks.json](../r4b2-u2/regression-maintainer/interaction-checks.json) | 92 PASS / 0 FAIL | 2026-11-15T03:57:22.043Z | JSON未单列Git HEAD；5/8记录哈希匹配当前源码 | 维护候选、原句、保存、检查、发布及恢复 |
| [r4b2-u2/regression-u1/interaction-checks.json](../r4b2-u2/regression-u1/interaction-checks.json) | 69 PASS / 0 FAIL | 2026-11-15T03:57:22.167Z | R4B2-U1-v1 / 111e445 / 7456ca8；5/13记录哈希匹配当前源码 | P01/P02时间、课表、必要补问及守卫；兼容/默认入口按路径区分 |
| [r4b2-u2/static-audit.json](../r4b2-u2/static-audit.json) | 54 PASS / 0 FAIL | 2026-11-15T04:01:26.801Z | a97fb08c8f3f16940459fa98fc7ef90ed162009b；无独立sourceHashes字段，沿原轮次汇总关联 | 文件范围、哈希、阶段和证据检查 |
| [r4b2-u3/build-manifest.json](../r4b2-u3/build-manifest.json) | 102 PASS / 0 FAIL | 2026-11-15T05:19:45.808Z | JSON未单列Git HEAD；无独立sourceHashes字段，沿原轮次汇总关联 | 静态HTML/JSON/链接/JS构建检查 |
| [r4b2-u3/historical-u1-default/interaction-checks.json](../r4b2-u3/historical-u1-default/interaction-checks.json) | 2 PASS / 1 FAIL | 2026-11-15T05:22:26.227Z | R4B2-U1-v1 / 111e445 / 7456ca8；11/13记录哈希匹配当前源码 | 按原JSON所载阶段与固定素材使用 |
| [r4b2-u3/historical-u2-default/interaction-checks.json](../r4b2-u3/historical-u2-default/interaction-checks.json) | 31 PASS / 1 FAIL | 2026-11-15T05:22:32.449Z | JSON未单列Git HEAD；7/9记录哈希匹配当前源码 | 按原JSON所载阶段与固定素材使用 |
| [r4b2-u3/interaction-checks.json](../r4b2-u3/interaction-checks.json) | 50 PASS / 0 FAIL | 2026-11-15T05:25:17.730Z | JSON未单列Git HEAD；10/13记录哈希匹配当前源码 | 默认now、清除、执行取时与重查 |
| [r4b2-u3/regression-legacy/interaction-checks.json](../r4b2-u3/regression-legacy/interaction-checks.json) | 68 PASS / 0 FAIL | 2026-11-15T05:19:47.588Z | JSON未单列Git HEAD；9/11记录哈希匹配当前源码 | Legacy 68项；迁移版以明确失败证明替换错误前置素材 |
| [r4b2-u3/regression-maintainer/interaction-checks.json](../r4b2-u3/regression-maintainer/interaction-checks.json) | 92 PASS / 0 FAIL | 2026-11-15T05:20:50.577Z | JSON未单列Git HEAD；6/8记录哈希匹配当前源码 | 维护候选、原句、保存、检查、发布及恢复 |
| [r4b2-u3/regression-u1/interaction-checks.json](../r4b2-u3/regression-u1/interaction-checks.json) | 69 PASS / 0 FAIL | 2026-11-15T05:23:05.092Z | R4B2-U1-v1 / 111e445 / 7456ca8；11/13记录哈希匹配当前源码 | P01/P02时间、课表、必要补问及守卫；兼容/默认入口按路径区分 |
| [r4b2-u3/regression-u2/interaction-checks.json](../r4b2-u3/regression-u2/interaction-checks.json) | 86 PASS / 0 FAIL | 2026-11-15T05:24:09.569Z | JSON未单列Git HEAD；7/9记录哈希匹配当前源码 | P03诊断、试算、同次攻略与版本；83与86项按素材版本区分 |
| [r4b2-u3/static-audit.json](../r4b2-u3/static-audit.json) | 84 PASS / 0 FAIL | 2026-11-15T05:30:07.041Z | f0a9ed61ee4d1ccd0cdb353ac032c3247720c8b3；无独立sourceHashes字段，沿原轮次汇总关联 | 文件范围、哈希、阶段和证据检查 |

历史源码哈希与当前不同属于版本演进，不能将历史通过数改称当前源码重跑结果。U3默认旧脚本2 PASS/1 FAIL和31 PASS/1 FAIL保留；R4C-A映射155项旧U1/U2断言、另映射68项Legacy，见[原断言追踪](../r4c-a/legacy-test-mapping.md)。

## 修复前证据

R4C-A pre-fix-defects为0 PASS/4 FAIL，visual-probe为8 PASS/21 FAIL，pre-fix Legacy为68 PASS/0 FAIL；它们记录缺陷复现，不能混入最终通过合计。[缺陷修复记录](../r4c-a/defect-log.md)说明原因与修复。完整原记录、SHA-256及当前匹配状态见[审计事实JSON](audit-facts.json)。
