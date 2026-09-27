# 同侪 — 高校玩家组队匹配平台

系统分析与设计课程项目。先在同济大学验证单校需求，首版以《无畏契约》国服预约组队为试点。

## 项目目标

帮助用户找到时间和玩法兼容的队友，完成“需求发布 → 申请与接受 → 组队 → 组队后反馈”的业务闭环。拟围绕多维度匹配、平台内履约信用和 AI 匹配助手开展设计。

当前痛点是待访谈验证的需求假设。尚未开展或未提供证据的访谈、测试和效果，不作为已证实结论。

## 当前阶段

正在准备 Assignment 1 的创意提交。本仓库目前包含项目说明与文档结构，尚无可运行应用。正式 SRS 将在收到反馈后完善，技术栈尚未确定。

| 交付 | 截止时间（北京时间） |
| --- | --- |
| 创意提交（所有小组；课堂展示自愿） | 2026-10-12 13:30 |
| SRS 与建模文件 | 2026-10-23 19:00 |

以上来自当前课程 Assignment 1，若老师更新要求，以最新通知为准。

## 目录导航

- [项目当前状态与决定](PROJECT_CONTEXT.md)
- [第一次作业：创意构思与需求分析](Assignment-1/README.md)
- [第二次作业：系统设计](Assignment-2/README.md)
- [第三次作业：设计优化与实现](Assignment-3/README.md)
- [创意提交提纲](Assignment-1/Ideate/README.md)
- [教师反馈与调整](Assignment-1/Feedback.md)
- [AI 使用记录](Assignment-1/AI-Usage.md)
- [AI 协作规则](AGENTS.md)

仓库按 Assignment 组织。PROJECT_CONTEXT.md 位于根目录，记录跨阶段的项目状态。软件实现统一维护在 Assignment-3/Implementation；即使提前开发，也不在不同作业目录重复复制代码。第二、第三阶段已预留说明入口，详细内容待老师发布要求后补充。

## 本地资料与个人说明

课程资料副本可保存在仓库根目录的 `ClassDocument/`。每个人的资料目录可以不同，使用自己的 `.git/info/exclude` 忽略，不将个人目录名加入团队公共忽略规则。

克隆后，在仓库根目录的 PowerShell 中执行：

```powershell
Add-Content -LiteralPath .git/info/exclude -Value @('/ClassDocument/', '/本地说明.md')
Copy-Item -LiteralPath 本地说明.example.md -Destination 本地说明.md
```

填写本地说明中的实际路径，并根据个人目录名调整忽略规则。文件已存在时，直接编辑，避免重复复制覆盖。个人忽略规则不会随克隆同步，成员需要各自配置。

- 公共 `.gitignore`：团队共用的临时文件和本地环境配置规则。
- 本地 `.git/info/exclude`：个人课程资料目录与本地说明。
- `Assignment-1/`、`Assignment-2/`、`Assignment-3/`：各阶段项目成果。
- `tmp/`：预览、渲染及其他中间文件。
- `Assignment-1/Submission/`：确认提交的最终文件，不存每一次临时导出。

提交前检查暂存文件，确保个人资料没有被纳入。忽略规则不会自动移除已经跟踪的文件。
