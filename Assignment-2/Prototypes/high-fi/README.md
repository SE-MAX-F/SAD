# JiGo Assignment 2 High-Fi 原型

## 结论与运行步骤

本目录保存 Assignment 2 当前 P01—P07 静态交互原型。**Baseline Source：**`Assignment-1/Prototypes/high-fi/`。继承七页 HTML、CSS、JavaScript、图标及合成数据，在本目录定向同步 Step 1—6 的交互设计；Assignment 1 不变。P02 原 HTML 与基线逐字节一致，其补问逻辑通过共用脚本保持。

在仓库根目录执行：

```powershell
node Assignment-2/Prototypes/high-fi/tools/build.cjs
node Assignment-2/Prototypes/high-fi/tools/server.cjs
# 另一终端，使用服务实际输出的端口；默认 5173
node Assignment-2/Prototypes/high-fi/tools/verify.cjs
node Assignment-2/Prototypes/high-fi/tools/render.cjs
```

若端口变化，先设置 `JIGO_A2_HIFI_URL` 为服务实际输出地址。工具复用本机 Chrome／Edge 与缓存的 Puppeteer；页面是静态 HTML／CSS／JS，不连接外部服务。`build` 检查七页、演示 JSON、本地链接、脚本解析及 P02 源哈希；`verify` 在浏览器检查页面转场与关键状态；`render` 生成本版截图及清单。所有检查结果只属于本地 Web 合成数据原型。

已有 Playwright 环境时，可将 `JIGO_PLAYWRIGHT_PATH` 设置为其模块路径，`verify` 与 `render` 使用该环境运行；未设置时继续使用缓存的 Puppeteer。浏览器检查当前为 **68 项**，包括 22 项新增回归：维护结果不明时不能通过编辑或检查再次发布，解释仅使用当前候选及已知指标，纯空白反馈被拒绝，手选后迟到的定位成功与失败均不更新页面。

## 页面和同步状态

| 页面 | 源文件 | 当前截图 | 同步结论 |
| --- | --- | --- | --- |
| P01 查询首页 | [HTML](src/p01-query.html) | [PNG](final/mobile/P01_query_home.png) | REFINE → SYNCED：主动定位、拒绝／失败手选、手选优先 |
| P02 必要补问 | [HTML](src/p02-ai-confirm.html) | [PNG](final/mobile/P02_ai_confirm.png) | KEEP → VERIFIED KEEP：完整条件跳过，缺失／歧义按需补问 |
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

[构建清单](final/build-manifest.json) · [浏览器交互检查](final/interaction-checks.json) · [截图清单](final/render-manifest.json) · [逐图视觉核对](final/visual-audit.json) · [设计说明](design-notes.md)。截图位于 `final/mobile/`、`final/admin/` 和 `final/showcase/`，均为本版重新渲染。

演示日期、地点、路线、版本、维护事项与操作结果均为 **Synthetic Demo Data**。真实 AI、查询服务、反馈数据库、资料发布、微信定位、地图入口均 **NOT CONNECTED**。微信开发者工具 **NOT TESTED**；微信真机 **NOT TESTED**；Step 4b **MANUAL EVIDENCE TODO**。浏览器静态检查不升级为上述能力的通过证据。
