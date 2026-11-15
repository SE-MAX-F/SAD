# 截图阶段与源码索引

结论：所有下列原型图像均标记 **AUTOMATED BROWSER EVIDENCE**。没有本次用户人工操作截图。本轮不重绘任何原型截图。

| 阶段 | 专项图数 | 用途 |
| --- | ---: | --- |
| R4B1 | 15 | 维护公告核对与恢复 |
| R4B2-U1 | 14 | 时间输入、课表与必要补问 |
| R4B2-U2 | 17 | 结果、诊断试算与攻略 |
| R4B2-U3 | 15 | now、scheduled及执行取时 |
| R4C-A | 24 | 当前七页三视口21图及反馈恢复3图 |

85条专项图像记录均存在且匹配各自清单哈希。当前源码截图使用R4C-A的24图，记录源码哈希匹配c788df1；其他阶段保留其当时源码和交互范围。

根目录旧render-manifest列23张主图，其中10张后来被对应阶段授权更新，已不匹配旧全局清单的初始哈希；这10张均能匹配R4B1/U2/U3专项清单。不能用旧全局清单证明当前主图统一版本。[23张主图核对](main-screenshot-audit.json)已按实际阶段分流，旧清单不改。

## 专项图像逐项索引

| 图像 | 阶段清单 | 哈希核对 | 标记 |
| --- | --- | --- | --- |
| [01-dashboard.png](../r4b1/01-dashboard.png) | [r4b1/render-manifest.json](../r4b1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [02-announcement-input.png](../r4b1/02-announcement-input.png) | [r4b1/render-manifest.json](../r4b1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [03-normal-review.png](../r4b1/03-normal-review.png) | [r4b1/render-manifest.json](../r4b1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [04-critical-missing.png](../r4b1/04-critical-missing.png) | [r4b1/render-manifest.json](../r4b1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [05-unknown-fare.png](../r4b1/05-unknown-fare.png) | [r4b1/render-manifest.json](../r4b1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [06-source-conflict.png](../r4b1/06-source-conflict.png) | [r4b1/render-manifest.json](../r4b1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [07-human-correction.png](../r4b1/07-human-correction.png) | [r4b1/render-manifest.json](../r4b1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [08-check-invalidated.png](../r4b1/08-check-invalidated.png) | [r4b1/render-manifest.json](../r4b1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [09-publish-confirmation.png](../r4b1/09-publish-confirmation.png) | [r4b1/render-manifest.json](../r4b1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [10-publish-unknown.png](../r4b1/10-publish-unknown.png) | [r4b1/render-manifest.json](../r4b1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [11-relation-failed.png](../r4b1/11-relation-failed.png) | [r4b1/render-manifest.json](../r4b1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [12-publish-failed.png](../r4b1/12-publish-failed.png) | [r4b1/render-manifest.json](../r4b1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [13-narrow-long-text.png](../r4b1/13-narrow-long-text.png) | [r4b1/render-manifest.json](../r4b1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [14-desktop-long-source.png](../r4b1/14-desktop-long-source.png) | [r4b1/render-manifest.json](../r4b1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [15-dashboard-narrow.png](../r4b1/15-dashboard-narrow.png) | [r4b1/render-manifest.json](../r4b1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [01-p01-manual.png](../r4b2-u1/01-p01-manual.png) | [r4b2-u1/render-manifest.json](../r4b2-u1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [02-mode-a.png](../r4b2-u1/02-mode-a.png) | [r4b2-u1/render-manifest.json](../r4b2-u1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [03-mode-b.png](../r4b2-u1/03-mode-b.png) | [r4b2-u1/render-manifest.json](../r4b2-u1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [04-mode-c.png](../r4b2-u1/04-mode-c.png) | [r4b2-u1/render-manifest.json](../r4b2-u1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [05-mode-d.png](../r4b2-u1/05-mode-d.png) | [r4b2-u1/render-manifest.json](../r4b2-u1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [06-zero-window.png](../r4b2-u1/06-zero-window.png) | [r4b2-u1/render-manifest.json](../r4b2-u1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [07-cross-midnight.png](../r4b2-u1/07-cross-midnight.png) | [r4b2-u1/render-manifest.json](../r4b2-u1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [08-course-selection.png](../r4b2-u1/08-course-selection.png) | [r4b2-u1/render-manifest.json](../r4b2-u1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [09-multi-session.png](../r4b2-u1/09-multi-session.png) | [r4b2-u1/render-manifest.json](../r4b2-u1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [10-denied-manual.png](../r4b2-u1/10-denied-manual.png) | [r4b2-u1/render-manifest.json](../r4b2-u1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [11-p02-time-missing.png](../r4b2-u1/11-p02-time-missing.png) | [r4b2-u1/render-manifest.json](../r4b2-u1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [12-p02-course-place.png](../r4b2-u1/12-p02-course-place.png) | [r4b2-u1/render-manifest.json](../r4b2-u1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [13-p02-arrival-only.png](../r4b2-u1/13-p02-arrival-only.png) | [r4b2-u1/render-manifest.json](../r4b2-u1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [14-narrow-crossday.png](../r4b2-u1/14-narrow-crossday.png) | [r4b2-u1/render-manifest.json](../r4b2-u1/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [01-normal-comparison.png](../r4b2-u2/01-normal-comparison.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [02-data-insufficient.png](../r4b2-u2/02-data-insufficient.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [03-no-match.png](../r4b2-u2/03-no-match.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [04-query-failed.png](../r4b2-u2/04-query-failed.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [05-partial-insufficient.png](../r4b2-u2/05-partial-insufficient.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [06-diagnosis.png](../r4b2-u2/06-diagnosis.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [07-trial-difference.png](../r4b2-u2/07-trial-difference.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [08-accept-confirmation.png](../r4b2-u2/08-accept-confirmation.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [09-accepted-new-result.png](../r4b2-u2/09-accepted-new-result.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [10-rejected.png](../r4b2-u2/10-rejected.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [11-same-version-guide.png](../r4b2-u2/11-same-version-guide.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [12-cross-midnight-guide.png](../r4b2-u2/12-cross-midnight-guide.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [13-old-version.png](../r4b2-u2/13-old-version.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [14-explanation-failed.png](../r4b2-u2/14-explanation-failed.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [15-map-failed.png](../r4b2-u2/15-map-failed.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [16-hard-bound-proposal.png](../r4b2-u2/16-hard-bound-proposal.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [17-narrow-full-page.png](../r4b2-u2/17-narrow-full-page.png) | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [01-p01-default-now.png](../r4b2-u3/01-p01-default-now.png) | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [02-scheduled-missing.png](../r4b2-u3/02-scheduled-missing.png) | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [03-p02-future-clock.png](../r4b2-u3/03-p02-future-clock.png) | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [04-p02-cleared-clock.png](../r4b2-u3/04-p02-cleared-clock.png) | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [05-clear-then-now.png](../r4b2-u3/05-clear-then-now.png) | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [06-incomplete-period.png](../r4b2-u3/06-incomplete-period.png) | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [07-arrival-now.png](../r4b2-u3/07-arrival-now.png) | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [08-arrival-future.png](../r4b2-u3/08-arrival-future.png) | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [09-course-priority.png](../r4b2-u3/09-course-priority.png) | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [10-p03-actual-clock.png](../r4b2-u3/10-p03-actual-clock.png) | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [11-p04-original-clock.png](../r4b2-u3/11-p04-original-clock.png) | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [12-p03-requery-clock.png](../r4b2-u3/12-p03-requery-clock.png) | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [13-scheduled-result.png](../r4b2-u3/13-scheduled-result.png) | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [14-narrow-now.png](../r4b2-u3/14-narrow-now.png) | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [15-narrow-actual-result.png](../r4b2-u3/15-narrow-actual-result.png) | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P05-lookup-pending.png](../r4c-a/P05-lookup-pending.png) | [r4c-a/feedback-render.json](../r4c-a/feedback-render.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P05-not-found.png](../r4c-a/P05-not-found.png) | [r4c-a/feedback-render.json](../r4c-a/feedback-render.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P05-explicit-failed.png](../r4c-a/P05-explicit-failed.png) | [r4c-a/feedback-render.json](../r4c-a/feedback-render.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P01-390.png](../r4c-a/P01-390.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P02-390.png](../r4c-a/P02-390.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P03-390.png](../r4c-a/P03-390.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P04-390.png](../r4c-a/P04-390.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P05-390.png](../r4c-a/P05-390.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P06-390.png](../r4c-a/P06-390.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P07-390.png](../r4c-a/P07-390.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P01-320.png](../r4c-a/P01-320.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P02-320.png](../r4c-a/P02-320.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P03-320.png](../r4c-a/P03-320.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P04-320.png](../r4c-a/P04-320.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P05-320.png](../r4c-a/P05-320.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P06-320.png](../r4c-a/P06-320.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P07-320.png](../r4c-a/P07-320.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P01-1440.png](../r4c-a/P01-1440.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P02-1440.png](../r4c-a/P02-1440.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P03-1440.png](../r4c-a/P03-1440.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P04-1440.png](../r4c-a/P04-1440.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P05-1440.png](../r4c-a/P05-1440.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P06-1440.png](../r4c-a/P06-1440.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |
| [P07-1440.png](../r4c-a/P07-1440.png) | [r4c-a/visual-checks.json](../r4c-a/visual-checks.json) | MATCH | AUTOMATED BROWSER EVIDENCE |

## 主图范围

| 主图 | 旧全局清单哈希 | 实际阶段依据 |
| --- | --- | --- |
| [P01_query_home.png](../mobile/P01_query_home.png) | 已由后续阶段更新 | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) |
| [P02_ai_confirm.png](../mobile/P02_ai_confirm.png) | 已由后续阶段更新 | [r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) |
| [P03_scheme_comparison.png](../mobile/P03_scheme_comparison.png) | 已由后续阶段更新 | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json)；[r4b2-u3/render-manifest.json](../r4b2-u3/render-manifest.json) |
| [P04_travel_guide.png](../mobile/P04_travel_guide.png) | 已由后续阶段更新 | [r4b2-u2/render-manifest.json](../r4b2-u2/render-manifest.json) |
| [P05_feedback.png](../mobile/P05_feedback.png) | MATCH（原阶段） | 根目录原阶段清单；不标当前源码截图 |
| [P06_maintainer_dashboard.png](../admin/P06_maintainer_dashboard.png) | 已由后续阶段更新 | [r4b1/render-manifest.json](../r4b1/render-manifest.json) |
| [P07_maintainer_review.png](../admin/P07_maintainer_review.png) | 已由后续阶段更新 | [r4b1/render-manifest.json](../r4b1/render-manifest.json) |
| [P01_location_failed.png](../mobile/P01_location_failed.png) | MATCH（原阶段） | 根目录原阶段清单；不标当前源码截图 |
| [P03_no_applicable.png](../mobile/P03_no_applicable.png) | MATCH（原阶段） | 根目录原阶段清单；不标当前源码截图 |
| [P03_data_insufficient.png](../mobile/P03_data_insufficient.png) | MATCH（原阶段） | 根目录原阶段清单；不标当前源码截图 |
| [P03_query_failed.png](../mobile/P03_query_failed.png) | MATCH（原阶段） | 根目录原阶段清单；不标当前源码截图 |
| [P03_explanation_failed.png](../mobile/P03_explanation_failed.png) | MATCH（原阶段） | 根目录原阶段清单；不标当前源码截图 |
| [P04_map_failed.png](../mobile/P04_map_failed.png) | MATCH（原阶段） | 根目录原阶段清单；不标当前源码截图 |
| [P05_feedback_submitted.png](../mobile/P05_feedback_submitted.png) | MATCH（原阶段） | 根目录原阶段清单；不标当前源码截图 |
| [P05_feedback_failed.png](../mobile/P05_feedback_failed.png) | MATCH（原阶段） | 根目录原阶段清单；不标当前源码截图 |
| [P05_feedback_unknown.png](../mobile/P05_feedback_unknown.png) | MATCH（原阶段） | 根目录原阶段清单；不标当前源码截图 |
| [P06_empty.png](../admin/P06_empty.png) | MATCH（原阶段） | 根目录原阶段清单；不标当前源码截图 |
| [P06_permission_failure.png](../admin/P06_permission_failure.png) | MATCH（原阶段） | 根目录原阶段清单；不标当前源码截图 |
| [P07_check_invalidated.png](../admin/P07_check_invalidated.png) | 已由后续阶段更新 | [r4b1/render-manifest.json](../r4b1/render-manifest.json) |
| [P07_publish_failed.png](../admin/P07_publish_failed.png) | 已由后续阶段更新 | [r4b1/render-manifest.json](../r4b1/render-manifest.json) |
| [P07_publish_unknown.png](../admin/P07_publish_unknown.png) | 已由后续阶段更新 | [r4b1/render-manifest.json](../r4b1/render-manifest.json) |
| [P07_feedback_record_failed.png](../admin/P07_feedback_record_failed.png) | 已由后续阶段更新 | [r4b1/render-manifest.json](../r4b1/render-manifest.json) |
| [traveller_showcase.png](../showcase/traveller_showcase.png) | MATCH（原阶段） | 根目录原阶段清单；不标当前源码截图 |
