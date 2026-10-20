# JiGo 当前 SRS High-Fi

阶段说明（2026-10-20）：上游关于创意阶段及 P02 固定确认的说明适用于历史原型。本分支当前源与 `final/` 已按 V1.5 同步必要补问、完整条件直查及修改重查；历史通过记录不计为本轮验收。当前规则见[负责人决定](../../SRS/设计取舍记录.md#1-ai-是否减少查询负担)。

本目录是可编辑静态原型。正式基线为 `origin/main 044a040` 的[设计取舍记录](../../SRS/设计取舍记录.md) §1.1/§2.1，页面职责和追踪见[本人分稿](../../SRS/用例流程与界面.md)。页面、时钟、行程和资料均为合成演示；不连接 AI、交通、地图、权限、存储或发布服务。

在仓库 `Assignment-1` 目录执行：

```powershell
node Prototypes/high-fi/tools/server.cjs
# 另一终端，使用服务实际输出的端口；默认 5173
node Prototypes/high-fi/tools/verify-srs.cjs
node Prototypes/high-fi/tools/render-srs.cjs
node Prototypes/high-fi/tools/render-models.cjs
node Prototypes/high-fi/tools/audit-srs.cjs
```

端口改变时设置 `JIGO_HIFI_URL`。工具复用本机 Chrome/Edge、Puppeteer、Mermaid CLI 和临时 PlantUML；不安装项目依赖。视觉检查需实际打开导出图，记录在本轮清单；自动脚本不自行宣称 Visual PASS。

仅模型局部变化时使用 `node Prototypes/high-fi/tools/render-models.cjs --models=B01,B04` 定向导出；未改模型保留原解析与视觉记录，复核源和预览哈希。原型文本源哈希在内存中统一 CRLF/LF 后计算，图片仍按原始字节计算；不改写工作区换行。

| 页面 | 源与当前图 |
| --- | --- |
| P01 | [HTML](src/p01-query.html) / [PNG](final/mobile/P01_query_home.png) |
| P02 必要补问 | [HTML](src/p02-ai-confirm.html) / [PNG](final/mobile/P02_ai_confirm.png) |
| P03 系统方案比较 | [HTML](src/p03-comparison.html) / [PNG](final/mobile/P03_scheme_comparison.png) |
| P04 系统攻略 | [HTML](src/p04-guide.html) / [完整 PNG](final/mobile/P04_travel_guide_full.png) |
| P05 反馈 | [HTML](src/p05-feedback.html) / [PNG](final/mobile/P05_feedback.png) |
| P06 维护工作台 | [HTML](src/p06-maintainer-dashboard.html) / [PNG](final/admin/P06_maintainer_dashboard.png) |
| P07 核验编辑 | [HTML](src/p07-maintainer-review.html) / [PNG](final/admin/P07_maintainer_review.png) |

| URL 状态 | 演示与预期 |
| --- | --- |
| `p01-query.html` | 当前明确选好的演示条件；进入 AI 只补充变化。 |
| `p01-query.html?empty=1` | 空条件；未表达日期时间时补问。 |
| `p02-ai-confirm.html` | 已有起点、周五日期、身份及偏好，仅补具体终点与时间。 |
| `p02-ai-confirm.html?state=correction` | 只修正一个错误字段；完整条件无固定确认页。 |
| `p02-ai-confirm.html?state=timeout` / `unavailable` / `parse-failed` | 保留原文与可信已知值回普通表单。 |
| `p03-comparison.html?source=ai` | 助手依据系统返回呈现方案、理由及攻略入口。 |
| `p03-comparison.html?state=none` / `failed` / `mixed` | 无适用、共同服务失败、部分关键资料不足分别处理。 |
| `p03-comparison.html?source=ai&explain=unavailable` | 解释不可用，原始结果及攻略保留。 |
| `p04-guide.html?state=updated` / `map-failed` | 旧版刷新或导航入口失败保留文字。 |
| `p05-feedback.html?state=unknown&check-result=saved` / `missing` | 先核查本次提交，再转已保存或明确失败；空结果继续未知。 |
| `p07-maintainer-review.html?state=publish-failed&previous=invalid` | 新稿未发布，失效旧版不继续推荐。 |

演示时钟由程序上下文对象提供，默认 `2026-10-20T12:00:00+08:00`、`Asia/Shanghai`；可用 `contextNow` 参数检查上海跨日。静态解析只处理代码中列明的表达，不代表真实模型能力。合成方案仅覆盖 2026-10-23 嘉定示例地点 A→虹桥火车站，其他地点/日期显示资料不足，不复用原路线冒充新结果。

[交互证据](rendered/srs-final-interaction-checks.json) · [渲染清单](rendered/srs-final-render-manifest.json) · [最终审计](rendered/srs-final-audit.json) · [设计说明](design-notes.md)。`final/render-manifest.json`、`final/interaction-checks.json` 与本轮记录同步。

历史材料（Historical）：旧 `tools/build.cjs` 模板、`tools/verify.cjs`、`rendered/mobile`、`rendered/states` 和旧普通命名 JSON 保留原阶段用途。旧模板/检查脚本需显式 `--historical` 才能运行。旧 WB 和完整确认规则不覆盖当前源；`tools/render.cjs --final` 委托当前渲染器。
