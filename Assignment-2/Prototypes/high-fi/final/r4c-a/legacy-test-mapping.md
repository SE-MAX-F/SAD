# 旧断言与新版默认入口追踪

结论：U1全部69项、U2全部86项逐项对应新版默认检查；原脚本与U3失败记录保留。历史兼容入口通过不作为默认入口通过证据。新默认U1/U2各自完整执行，范围见下表。

U1原默认入口2项通过后因旧节点中止；U2为31项。下表明确标记原入口未执行项，并给出本轮实际检查ID。旧边界名称仅为追踪标识，不恢复无业务必要的中转节点。

新版U2每组素材先由P01真实查询进入结果层，再明确载入合成素材；manual交付、伪造快照和直接P04守卫使用显式测试URL。完整用户链路J-01—J-20使用可见页面导航。

| 旧ID与断言 | 原默认执行 | 处理 | 新ID／证据 | 本轮结果 | 等价范围 |
| --- | --- | --- | --- | --- | --- |
| U1-001 no implicit departure date, time or student identity | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-001](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-002 A complete input skips P02 and preserves departure semantics | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-002](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-003 A U2 boundary hides legacy route result | NOT EXECUTED / SUITE ABORT | SUPERSEDED BY NEW SPEC | [U1-CHECK-003](default-u1/interaction-checks.json) | PASS | 旧交接中转节点被新版直接结果层取代；仍须保留条件并隐藏未匹配可信素材的旧行程。 |
| U1-004 B complete input skips P02 and preserves departure semantics | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-004](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-005 B U2 boundary hides legacy route result | NOT EXECUTED / SUITE ABORT | SUPERSEDED BY NEW SPEC | [U1-CHECK-005](default-u1/interaction-checks.json) | PASS | 旧交接中转节点被新版直接结果层取代；仍须保留条件并隐藏未匹配可信素材的旧行程。 |
| U1-006 D complete input skips P02 and preserves departure semantics | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-006](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-007 D U2 boundary hides legacy route result | NOT EXECUTED / SUITE ABORT | SUPERSEDED BY NEW SPEC | [U1-CHECK-007](default-u1/interaction-checks.json) | PASS | 旧交接中转节点被新版直接结果层取代；仍须保留条件并隐藏未匹配可信素材的旧行程。 |
| U1-008 C arrival-only follows current needs_input rule | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-008](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-009 C clarification retains exact arrival date and time | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-009](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-010 C explicitly supplemented earliest condition preserves deadline | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-010](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-011 zero input has no incompatibility blocker | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-011](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-012 zero reaches handoff without claiming feasibility | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-012](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-013 crossday input has no incompatibility blocker | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-013](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-014 crossday reaches handoff without claiming feasibility | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-014](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-015 same-date backwards window is incompatible, not silently next day | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-015](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-016 invalid calendar date reported explicitly | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-016](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-017 invalid clock time reported explicitly | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-017](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-018 arrival date missing is a separate necessary question | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-018](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-019 fixed-to-earliest requires explicit semantic choice | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-019](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-020 cancel mode change preserves original time | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-020](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-021 mode switch without adoption keeps old value only in fixed draft | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-021](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-022 removing deadline waits for explicit confirmation | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-022](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-023 explicit conversion preserves endpoints and archives inactive deadline | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-023](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-024 inactive deadline is absent from active handoff | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-024](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-025 fixed departure can keep an explicit arrival deadline | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-025](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-026 P02 only requests the unresolved time | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-026](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-027 P02 does not repeat known clocks in a second form | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-027](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-028 P02 correction preserves date and endpoints | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-028](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-029 soft preference and absent optional identity never block input | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-029](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-030 identity is asked only for explicit qualification need | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-030](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-031 course read does not overwrite manual conditions or query | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-031](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-032 official courses retain raw schedule and classroom precision warning | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-032](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-033 official pair previews exact 09:40→10:00 on Nov 6 | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-033](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-034 conversion preview is not active query input | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-034](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-035 explicit course application changes conditions but never queries | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-035](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-036 multi-session source expands Wednesday and Friday in sorted order | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-036](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-037 multi-course pair chooses earliest same-day compatible sessions | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-037](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-038 single multi-course selection chooses nearest Wednesday | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-038](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-039 single course applies only deadline and requires departure supplement | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-039](default-u1/interaction-checks.json) | PASS | 本项为明确未来单课缺出发素材；新增J-09/10与U3覆盖now及复用已有出发，不能概括为所有单课必补问。 |
| U1-040 explicit different-day sessions never form a fake pair | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-040](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-041 timetable denied keeps manual input and blocks old application | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-041](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-042 denied manual fallback remains editable | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-042](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-043 timetable expired keeps manual input and blocks old application | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-043](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-044 expired manual fallback remains editable | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-044](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-045 timetable failed keeps manual input and blocks old application | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-045](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-046 failed manual fallback remains editable | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-046](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-047 timetable outdated keeps manual input and blocks old application | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-047](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-048 outdated manual fallback remains editable | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-048](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-049 timetable empty keeps manual input and blocks old application | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-049](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-050 empty manual fallback remains editable | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-050](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-051 missing course place preserves exact clocks in preview | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-051](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-052 missing course place only asks destination | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-052](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-053 mismatch does not generate conversion conditions | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-053](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-054 calendar-missing does not generate conversion conditions | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-054](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-055 equal course boundary produces legal zero window | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-055](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-056 overlapping courses return MappingError without mutation | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-056](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-057 reversed course order never auto-swaps courses | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-057](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-058 old timetable success after manual entry is ignored | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-058](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-059 old timetable failed after manual entry is ignored | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-059](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-060 authorization denial rejects old successful read | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-060](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-061 changed course choice rejects old conversion | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-061](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-062 mode change rejects old clarification success | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-062](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-063 old clarification failure does not replace new mode state | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-063](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-064 natural-language MOCK keeps both explicit cross-day constraints | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-064](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-065 return from P03 retains deadline while editing invalidates old context | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-065](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-066 direct legacy guide keeps U1 deadline and masks unsupported route display | NOT EXECUTED / SUITE ABORT | SUPERSEDED BY NEW SPEC | [U1-CHECK-066](default-u1/interaction-checks.json) | PASS | 旧交接中转节点被新版直接结果层取代；仍须保留条件并隐藏未匹配可信素材的旧行程。 |
| U1-067 manual course-place correction retains both mapped clocks | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-067](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-068 no JavaScript/HTTP errors | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-068](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U1-069 no external service requests | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U1-CHECK-069](default-u1/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-001 Loading is an actual pending operation | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-001](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-002 normal result has seven complete steps | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-002](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-003 actual condition summary has timezone identity preferences and full date | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-003](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-004 result binds actual input and current revision | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-004](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-005 normal deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-005](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-006 no_match deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-006](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-007 data_insufficient deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-007](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-008 data_service_failed deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-008](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-009 partial_map_failed deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-009](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-010 unknown_fare deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-010](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-011 explanation_failed deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-011](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-012 deadline_blocked deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-012](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-013 arrival_only deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-013](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-014 zero deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-014](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-015 crossday deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-015](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-016 diagnosis_failed deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-016](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-017 trial_failed deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-017](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-018 hard_bound deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-018](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-019 version_changed deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-019](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-020 old_trial deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-020](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-021 past_adjustment deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-021](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-022 partial_insufficient deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-022](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-023 now_0 deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-023](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-024 now_1 deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-024](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-025 now_2 deterministic expected state | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-025](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-026 partial coverage retains applicable itinerary | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-026](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-027 partial missing facts retain another usable scheme | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-027](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-028 unknown total fare never presented as zero | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-028](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-029 legal zero window has no fabricated feasible route | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-029](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-030 arrival only keeps upper bound and asks departure | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-030](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-031 U1 handoff includes selected course IDs | PASS BEFORE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-031](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-032 U1 context is preserved exactly in U2 | NOT EXECUTED / SUITE ABORT | SUPERSEDED BY NEW SPEC | [U2-032](default-u2/interaction-checks.json) | PASS | 从P01查询直接进入P03，取消旧中转点击，条件仍逐字段一致。 |
| U2-033 U1 course precision stays campus, no classroom invented | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-033](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-034 U1 unmatched context yields no trusted synthetic result | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-034](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-035 U1 source revision and selection survive | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-035](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-036 interaction metadata passes through unchanged | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-036](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-037 source cannot overwrite confirmed conditions | NOT EXECUTED / SUITE ABORT | SUPERSEDED BY NEW SPEC | [U2-037](default-u2/interaction-checks.json) | PASS | 新查询增加修订；保留传入条件，不要求沿用旧常量修订号。 |
| U2-038 diagnosis exposes blocked leg, shortfall, source and version | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-038](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-039 diagnosis does not expose unfiltered trial suggestion | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-039](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-040 diagnosis failure preserves usable result | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-040](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-041 missing detailed evidence says no reliable basis | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-041](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-042 Proposed Adjustment does not mutate active conditions | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-042](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-043 Trial Calculation is visible | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-043](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-044 trial proof has same version and zero arrival margin | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-044](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-045 successful trial does not auto apply or query | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-045](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-046 acceptance opens explicit original versus proposed confirmation | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-046](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-047 closing confirmation leaves original active condition | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-047](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-048 confirmed acceptance creates revision and new query | NOT EXECUTED / SUITE ABORT | SUPERSEDED BY NEW SPEC | [U2-048](default-u2/interaction-checks.json) | PASS | 编辑和执行查询分别增加修订，query增加一次，截止保持。 |
| U2-049 accepted proof not reused as old-query result | NOT EXECUTED / SUITE ABORT | SUPERSEDED BY NEW SPEC | [U2-049](default-u2/interaction-checks.json) | PASS | 改用U3动态查询标识；断言结果和行程关联同次新query，不绑定旧U2字面ID。 |
| U2-050 reject leaves original condition result and query untouched | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-050](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-051 ordinary adjustment below earliest bound is filtered | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-051](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-052 hard-bound proposal explicitly changes hard constraint | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-052](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-053 hard-bound confirmation shows old and new bounds | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-053](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-054 confirmed new lower bound preserves deadline and mode | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-054](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-055 past departure suggestion is filtered at synthetic reference clock | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-055](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-056 failed trial cannot unlock acceptance | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-056](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-057 manual edit invalidates old suggestion and result | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-057](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-058 edited unmatched condition never receives old route | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-058](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-059 old query normal cannot replace current state | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-059](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-060 old query data_service_failed cannot replace current state | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-060](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-061 old diagnose after edit is ignored | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-061](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-062 old diagnose-fail after edit is ignored | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-062](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-063 old trial after edit is ignored | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-063](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-064 old trial-fail after edit is ignored | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-064](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-065 old explain after edit is ignored | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-065](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-066 old explain-fail after edit is ignored | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-066](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-067 rejected late trial cannot revive proposal | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-067](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-068 cancelled task rejects delayed success | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-068](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-069 cancelled task rejects delayed failure | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-069](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-070 old result after acceptance cannot replace new revision | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-070](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-071 P04 keeps selected result revision query and version | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-071](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-072 P04 shows service date nodes walking and waiting | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-072](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-073 P04 keeps missing reservation conditions explicit | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-073](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-074 map failure retains complete guide | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-074](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-075 explanation failure does not trigger query | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-075](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-076 P04 back returns same result association | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-076](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-077 cross-midnight guide has both complete dates | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-077](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-078 next-day ride uses its own service date | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-078](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-079 version change keeps complete old guide and source | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-079](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-080 requery cannot pretend that old material is a new version | NOT EXECUTED / SUITE ABORT | SUPERSEDED BY NEW SPEC | [U2-080](default-u2/interaction-checks.json) | PASS | 保留原查看版和stale提示，按新版文案核对原版本。 |
| U2-081 guide rejects mixed version snapshot | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-081](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-082 direct P04 never fabricates a selected P03 result | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-082](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-083 390px page has no horizontal overflow | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-083](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-084 320px long-date guide has no horizontal overflow | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-084](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-085 no JavaScript or local HTTP errors | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-085](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |
| U2-086 no external service requests | NOT EXECUTED / SUITE ABORT | RETAINED WITH EXPLICIT FIXTURE SCOPE | [U2-086](default-u2/interaction-checks.json) | PASS | 保留原需求，在新版入口执行原等价行为。 |

## Legacy与P05正式协议迁移

修复前原Legacy实际68 PASS。修复后原脚本24 PASS后等待missing变failed而超时退出，后续44项未执行；[原样退出记录](legacy-original/aborted-checks.json)和日志保留。新Legacy仅把该项前置素材换为明确失败证明failed，原68项要求和名称保持，实际68 PASS。P05专项F-missing/F-pending/F-unknown及F-07/08分别检查非终态与明确失败；不以兼容入口恢复错误规则。

| 旧ID／名称 | 处理 | 新ID | 结果 |
| --- | --- | --- | --- |
| L-001 home page opens | RETAINED | R4C-L-001 | PASS |
| L-002 ai page opens | RETAINED | R4C-L-002 | PASS |
| L-003 comparison page opens | RETAINED | R4C-L-003 | PASS |
| L-004 guide page opens | RETAINED | R4C-L-004 | PASS |
| L-005 feedback page opens | RETAINED | R4C-L-005 | PASS |
| L-006 dashboard page opens | RETAINED | R4C-L-006 | PASS |
| L-007 review page opens | RETAINED | R4C-L-007 | PASS |
| L-008 P01 location asks for user action | RETAINED | R4C-L-008 | PASS |
| L-009 P01 failed location retains manual place | RETAINED | R4C-L-009 | PASS |
| L-010 P01 manual place wins over delayed location | RETAINED | R4C-L-010 | PASS |
| L-011 P02 skipped for complete valid conditions | RETAINED | R4C-L-011 | PASS |
| L-012 P02 only lists missing fields | RETAINED | R4C-L-012 | PASS |
| L-013 P03 none distinct | RETAINED | R4C-L-013 | PASS |
| L-014 P03 mixed distinct | RETAINED | R4C-L-014 | PASS |
| L-015 P03 failed distinct | RETAINED | R4C-L-015 | PASS |
| L-016 P03 loading visible | RETAINED | R4C-L-016 | PASS |
| L-017 P03 explanation failure retains scheme and retry | RETAINED | R4C-L-017 | PASS |
| L-018 P03 requery opens condition editing | RETAINED | R4C-L-018 | PASS |
| L-019 P04 map failure retains guide, source and version | RETAINED | R4C-L-019 | PASS |
| L-020 P04 changed version prompts requery | RETAINED | R4C-L-020 | PASS |
| L-021 P05 submitted visible | RETAINED | R4C-L-021 | PASS |
| L-022 P05 failed visible | RETAINED | R4C-L-022 | PASS |
| L-023 P05 unknown visible | RETAINED | R4C-L-023 | PASS |
| L-024 P05 unknown has no direct retry | RETAINED | R4C-L-024 | PASS |
| L-025 P05 retry only after confirmed not saved | SUPERSEDED BY NEW SPEC / explicit-failure fixture | R4C-L-025 | PASS |
| L-026 P06 loading visible | RETAINED | R4C-L-026 | PASS |
| L-027 P06 ready visible | RETAINED | R4C-L-027 | PASS |
| L-028 P06 empty visible | RETAINED | R4C-L-028 | PASS |
| L-029 P06 load-failed visible | RETAINED | R4C-L-029 | PASS |
| L-030 P06 access-denied visible | RETAINED | R4C-L-030 | PASS |
| L-031 P06 session-expired visible | RETAINED | R4C-L-031 | PASS |
| L-032 P06 no restricted actions without permission | RETAINED | R4C-L-032 | PASS |
| L-033 P07 edit invalidates prior check | RETAINED | R4C-L-033 | PASS |
| L-034 P07 invalid check cannot publish | RETAINED | R4C-L-034 | PASS |
| L-035 P07 verification change invalidates prior check | RETAINED | R4C-L-035 | PASS |
| L-036 P07 publishing blocks repeated publish | RETAINED | R4C-L-036 | PASS |
| L-037 P07 published version visible | RETAINED | R4C-L-037 | PASS |
| L-038 P07 publish failure preserves draft | RETAINED | R4C-L-038 | PASS |
| L-039 P07 publish unknown blocks repeated publish | RETAINED | R4C-L-039 | PASS |
| L-040 P07 check result can confirm published | RETAINED | R4C-L-040 | PASS |
| L-041 P07 feedback recovery does not offer republish | RETAINED | R4C-L-041 | PASS |
| L-042 P07 feedback record recovery preserves version | RETAINED | R4C-L-042 | PASS |
| L-043 P07 withdrawn state visible | RETAINED | R4C-L-043 | PASS |
| L-044 P07 restricted workspace hidden | RETAINED | R4C-L-044 | PASS |
| L-045 P01 manual place ignores delayed failed | RETAINED | R4C-L-045 | PASS |
| L-046 P01 manual place ignores delayed denied | RETAINED | R4C-L-046 | PASS |
| L-047 P01 manual place ignores delayed timeout | RETAINED | R4C-L-047 | PASS |
| L-048 P03 single explanation excludes absent candidate | RETAINED | R4C-L-048 | PASS |
| L-049 P03 mixed explanation excludes absent candidate | RETAINED | R4C-L-049 | PASS |
| L-050 P03 unknown fare has no unsupported price ranking | RETAINED | R4C-L-050 | PASS |
| L-051 P03 explanation still describes both applicable schemes | RETAINED | R4C-L-051 | PASS |
| L-052 P05 whitespace description is rejected and retained | RETAINED | R4C-L-052 | PASS |
| L-053 P05 valid description can submit after correction | RETAINED | R4C-L-053 | PASS |
| L-054 P07 publishing locks edit and check controls | RETAINED | R4C-L-054 | PASS |
| L-055 P07 publishing rejects edit/check state bypass | RETAINED | R4C-L-055 | PASS |
| L-056 P07 publishing preserves pending state across other actions | RETAINED | R4C-L-056 | PASS |
| L-057 P07 publish-checking locks edit and check controls | RETAINED | R4C-L-057 | PASS |
| L-058 P07 publish-checking rejects edit/check state bypass | RETAINED | R4C-L-058 | PASS |
| L-059 P07 publish-checking preserves pending state across other actions | RETAINED | R4C-L-059 | PASS |
| L-060 P07 publish-unknown locks edit and check controls | RETAINED | R4C-L-060 | PASS |
| L-061 P07 publish-unknown rejects edit/check state bypass | RETAINED | R4C-L-061 | PASS |
| L-062 P07 publish-unknown preserves pending state across other actions | RETAINED | R4C-L-062 | PASS |
| L-063 P07 feedback-record-failed locks edit and check controls | RETAINED | R4C-L-063 | PASS |
| L-064 P07 feedback-record-failed rejects edit/check state bypass | RETAINED | R4C-L-064 | PASS |
| L-065 P07 feedback-record-failed preserves pending state across other actions | RETAINED | R4C-L-065 | PASS |
| L-066 P07 new draft check retains the actual published version | RETAINED | R4C-L-066 | PASS |
| L-067 no JavaScript page errors | RETAINED | R4C-L-067 | PASS |
| L-068 no external requests | RETAINED | R4C-L-068 | PASS |
