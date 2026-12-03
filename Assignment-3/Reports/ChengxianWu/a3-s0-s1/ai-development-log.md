# AI 辅助开发记录

| 工作 | 采用的产出与复核 |
| --- | --- |
| 基线和协作核查 | Codex 比较分支、主线及 A2 两笔修复；检查 A3 后端提交和已有课程材料，形成个人阶段范围 |
| Express 实测 | Codex 执行锁文件安装、真实 HTTP 请求及错误路径。修正启动终端 Python 查找顺序，使用正常返回逐字段核对行程 |
| 原生前端 | Codex 实现页面、请求与状态模块，使用已有样例构造表单；比较页消费服务排序，攻略复用响应步骤和版本 |
| 测试修订 | 首轮来源追踪测试将作业 2 JSON 集合键读错。对照原文件修正为 `cases` 后重跑全组模块和 HTTP 联调检查 |
| 证据来源 | Node 用测试替身执行页面逻辑和导航，HTTP 请求实际到达 Express。开发者工具验收采用平台截图和 Network 记录，真机状态为 NOT TESTED |

ChengxianWu 提供同步后的 Git 基线、实现边界、验收指标和开发者工具截图。开发记录采用实际命令和结果。 [联调记录](stage-report.md) · [测试结果](test-results.json)

## S2 收尾

- Codex 在项目临时目录配置目标运行时，将其放在启动终端 PATH 前列，复测正式 normal HTTP、Node 回归和 Python 样例。
- Codex 对照用户截图复盘了资料过期提示，修正状态展示，并复现、修正了合法本地 AppID 导致的测试误报。
- Codex 用已登录的开发者工具执行编译，并用 Express 响应日志核对模拟器的健康请求。用户停止界面自动操作后，按已看到的内容保存分项记录。 [S2 收尾报告](s2-closeout-report.md) · [微信验收记录](devtools-validation.md)

## S2 最终验收

- ChengxianWu 完成开发者工具操作并保存本轮九张截图，覆盖健康、normal 查询、两屏攻略、返回和断线重试。
- Codex 核对新旧截图和有限的 Network 字段，结合页面渲染条件、实际接口响应和 Node 补查确认结果。目标运行时下 Node 13/13、Python normal 28/28。
- Codex 归档旧进程命中 Python 2.7 的语法错误和退出码，核对一键启动与命令文本。共享 AppID 恢复游客值，原本地私有配置保持原样。 [验收证据](devtools-validation.md) · [收尾报告](s2-closeout-report.md)
