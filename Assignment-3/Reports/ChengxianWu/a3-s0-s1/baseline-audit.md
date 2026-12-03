# Git 基线核查

2026-12-02 开工时，个人分支 `feat/a3-miniprogram-user` 的 HEAD 与 `origin/main` 同为 `f1ec0dcb22d3752813e5c2790b92bfc47442ead0`，左右差异 `0 0`，工作区干净。本地 `main` 为 `6ec23b0`，相对远端先行 1、落后 66。在个人短分支上开发。

| 基线 | 内容 |
| --- | --- |
| PR #19 · `d46a4b4` | Express 启动、状态页、健康检查 |
| PR #20 · `ea2b991` | `run_query.py` 三模式、日历展开、normal 与课次样例、复算检查 |
| PR #22 · `016a803` | Express 普通查询、实际取时、HTTP 和业务错误响应 |
| PR #16 · `fc54d28` | 作业 2 P01–P07 原型和交互模型 |
| `60b928c`、`44f4e17` | 两笔提交均通过 `git merge-base --is-ancestor <commit> origin/main`，对应 RF-01–04 |

核查命令包括 `git branch --show-current`、`git status --short`、`git branch -vv`、`git rev-parse HEAD`、`git rev-parse origin/main`、`git rev-list --left-right --count HEAD...origin/main`、`git log -8 --oneline`。

GitHub 连接对仓库元数据返回 404，对仓库 Issue 搜索返回 422。本轮在本地保留 Issue 内容和后续 PR 验证稿。 [协作约定](../../../../README.md#团队协作) · [Issue 与 PR 草稿](implementation-plan.md)
