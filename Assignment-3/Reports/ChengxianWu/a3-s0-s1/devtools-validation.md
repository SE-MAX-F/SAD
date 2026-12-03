# 微信开发者工具验收

**DT-01 至 DT-06 通过。微信真机 NOT TESTED。**

ChengxianWu 于 2026-12-03 补交模拟器和 Network 截图。开发者工具版本为 2.02.2609250 Stable，私有项目配置记录基础库 3.18.2。编译结果沿用 2026-12-02 实际操作，查询与恢复采用本轮截图。 [运行时与回归](s2-closeout-report.md)

| 验收项 | 结果 | 依据 |
| --- | --- | --- |
| DT-01 编译 | PASS | 开发者工具执行 Ctrl+R 后重新渲染 P01。 [首页](devtools-evidence/DT-01-query.png) |
| DT-02 健康检查 | PASS | 本轮 Network 列出一条 `health` XHR，HTTP 200，P01 显示「/health 响应正常」。 [健康复测](devtools-evidence/DT-02-health-retest.png) |
| DT-03 提交一次 | PASS | 提交前 Network 为空，P01 已填入 normal 的起终点、2026-11-02 17:50、学生和携带行李。提交后 Network 仅一条 `queries` XHR，HTTP 200，P03 同时显示方案卡片。API 服务固定发送 `POST /api/v1/queries`，方案卡片只在 `overall_state=results` 时渲染。目标环境回归逐字段核对正式 normal 条件。 [输入与空列表](devtools-evidence/DT-03-normal-input.png) · [单请求及结果](devtools-evidence/DT-03-query-response-retest.png) · [API 方法](../../../Implementation/miniprogram/services/query.js) · [渲染分支](../../../Implementation/miniprogram/pages/results/index.wxml) |
| DT-04 指标 | PASS | P03 显示 19:25、95 分钟、10 元、1.65 千米、换乘 1 次和版本 `V-DEMO-A1`。 [方案复测](devtools-evidence/DT-04-results-retest.png) |
| DT-05 同次攻略与返回 | PASS | 首屏和末屏合计七步，含 A1810、B1855、版本 `V-DEMO-A1`、来源 `E-DEMO-01`。返回 P03 后原方案显示「已选」。随后离线截图的累计列表仍只有原成功请求和新失败请求。Node 页面回归也核对返回时没有新查询。 [攻略上半](devtools-evidence/DT-05-guide-top.png) · [攻略下半及来源](devtools-evidence/DT-05-guide-bottom.png) · [返回](devtools-evidence/DT-05-return.png) · [后续累计列表](devtools-evidence/DT-06-offline.png) |
| DT-06 断线及恢复 | PASS | 停服务后 Network 新增 `queries (failed)`，P03 显示连接失败、原路线与出发时间，页面保持 API 模式。重启并重试后列表新增一条 HTTP 200，原方案指标恢复。Node 补查对首请求注入连接失败，再让重试直达 Express，确认完整条件与交互上下文保持一致、查询标识和修订更新。 [停服务](devtools-evidence/DT-06-offline.png) · [重试成功](devtools-evidence/DT-06-retry-success.png) |

## 截图索引补充

- DT-03 单请求证据实际文件名为 `DT-03-query-response-retest.png`。截图记录请求列表及页面，未展开 Network 的 Headers、Payload 或 Response。DT-05 的返回图记录选中状态，请求次数由前后累计列表和页面回归共同核对。
- 2026-12-02 的 `DT-03-query-response.png` 记录「现在出发」超出 normal 资料有效期。该图用于追溯资料不足提示修正。 [资料过期](devtools-evidence/DT-03-query-response.png)
- 首轮的健康提示、方案卡片和攻略首屏保留用于对照。 [初次健康提示](devtools-evidence/DT-02-health.png) · [初次方案](devtools-evidence/DT-04-results.png) · [初次攻略](devtools-evidence/DT-05-guide.png)
