# 济时出发 JiGo

**同济师生的出行查询与乘车攻略微信小程序。** 说出「明天上午九点四十从嘉定校区去四平路校区，我是学生」，也可以手动填写或从课表查询。系统结合上车点、班次、换乘、票价和预约条件，算出能赶上的车、建议出门时间和预计到达时间。

[作业 3 报告与演示](Assignment-3/Submission/README.md) · [Windows 运行说明](Assignment-3/Implementation/demo/README.md) · [完整体验指南](济时出发_完整体验指南.md) · [独立复现记录](Assignment-3/Reports/SE-MAX-F/独立复现记录.md) · [实现与接口](Assignment-3/Implementation/README.md)

## 在 Windows 上运行

从[项目仓库](https://github.com/SE-MAX-F/SAD)选择「Code → Download ZIP」并解压，或用 Git 克隆完整仓库。准备 Node.js `22.23.5`（含 npm）和 Python `3.13.x`。在含 `Assignment-3` 的仓库根目录打开 PowerShell。首次安装依赖需要联网。

```powershell
node --version
py -3.13 --version
npm.cmd ci --prefix ".\Assignment-3\Implementation\server" --registry=https://registry.npmjs.org/ --ignore-scripts --no-audit --no-fund
$env:JIGO_DEMO_LOCAL_ONLY = '1'
& '.\Assignment-3\Implementation\启动演示环境.bat'
```

**只核对查询和维护流程，无需微信开发者工具或 API 密钥。** 看到「查询服务」「维护后台」均正常后，按以下顺序核对。

1. 打开[健康检查](http://127.0.0.1:3000/health)，应返回 `{"status":"ok"}`。打开[维护后台](http://127.0.0.1:3001/maintenance/)，找到广楼南侧 16:30 的直达定班车。
2. 复制[固定查询命令](Assignment-3/Implementation/demo/README.md#不用微信也能核对查询)。学生 16:26 从嘉定校区去四平路校区，初始有 **3 条方案，最早 18:20 到校**。
3. 在[提交预览](http://127.0.0.1:3001/maintenance/feedback-demo.html)提交文字反馈，按[改时步骤](Assignment-3/Implementation/demo/README.md#用定班车快速核对)核验并试算。保存草稿后查询结果不变。确认发布 16:40 的班次后，重查得到 **4 条方案，最早 17:40 到校**。

结束时双击 `Assignment-3\Implementation\停止演示环境.bat`。再次启动沿用上一轮进度。要从头演练，停止后双击 `重置彩排数据.bat`，输入 `RESET` 再启动。[旧库会保留](Assignment-3/Implementation/demo/README.md#数据和日志)。以上命令仅启动本机服务，真机使用另见[日常启动与扫码](Assignment-3/Implementation/demo/README.md#日常启动与扫码)。

## 实现范围

| 入口 | 可以体验的内容 | 运行条件 |
| --- | --- | --- |
| [微信小程序](Assignment-3/Implementation/miniprogram/README.md) | 手动查询、从课表查询、比较方案、查看攻略、提交反馈 | 微信开发者工具导入 `Assignment-3/Implementation/miniprogram`。内置资料支持嘉定校区出发去四平路校区、上海虹桥火车站 |
| [在线功能](Assignment-3/Implementation/demo/README.md#第一次在自己的电脑上使用) | 一句话提取条件、语音输入、自选地点、步行与骑行接驳 | 按需自配 DeepSeek、豆包语音、高德 Web 服务。课表及公告图片识别另装本地 OCR 组件 |
| [查询服务](Assignment-3/Implementation/README.md#课表与诊断试算联调) | 从两门课提取出发和到达时间限制，按指定偏好排序 | Node.js 接收请求，Python 计算行程。示例课程数据可直接导入 |
| [网页维护后台](Assignment-3/Implementation/server/maintenance/README.md) | 核对用户看到的版本、处理反馈、编辑草稿、试算和发布 | 与查询服务共用本轮 SQLite 库。无密钥时可用内置公告示例 |

小程序可按最早到达、耗时最短、少步行、少换乘、费用最低比较方案。课堂原型使用本机服务与局域网真机网关，未提供公网试用地址或共享账号。固定算例采用仓库内的演示班次，实际出行请核对学校公告。

### 小程序实测画面

<p>
  <img src="Assignment-3/Reports/RC2/screens/student-duration_s.png" width="215" alt="学生身份下按最早到达比较方案">
  <img src="Assignment-3/Reports/RC2/screens/bike-map.png" width="215" alt="从校区北门到昌吉东路站的骑行路线">
  <img src="Assignment-3/Reports/RC2/screens/feedback-form.png" width="215" alt="从攻略提交问题反馈">
</p>

以上为[微信开发者工具联调记录](Assignment-3/Reports/RC2/README.md)中的画面，其中骑行路线使用高德服务。另见[真机操作记录与已知问题](Assignment-3/Reports/SE-MAX-F/evidence/README.md)。

## 课程材料与协作

| 阶段 | 主要材料 |
| --- | --- |
| [作业 3 · 设计优化与实现](Assignment-3/README.md) | [实现代码](Assignment-3/Implementation/) · [验证材料](Assignment-3/Reports/README.md) · [课堂反馈](Assignment-3/Feedback.md) · [分工与验收](Assignment-3/最终提交分工与验收.md) |
| [作业 2 · 系统设计](Assignment-2/README.md) | [系统设计](Assignment-2/济时出发_系统设计.md) · [AI 使用记录](Assignment-2/AI-Usage.md) |
| [作业 1 · 创意构思与需求分析](Assignment-1/README.md) | [需求与竞品分析](Assignment-1/济时出发_需求与竞品分析.md) · [核心业务规则](Assignment-1/济时出发_需求与竞品分析.md#41-核心业务规则) · [任务分工与验收](Assignment-1/Ideate/任务认领与验收.md) · [反馈与调整](Assignment-1/Feedback.md) · [AI 使用记录](Assignment-1/AI-Usage.md) |

[项目状态与决定](PROJECT_CONTEXT.md) · [仓库写作规范](AGENTS.md) · [实现开发约定](Assignment-3/Implementation/AGENTS.md)

### 团队协作

- 修改前同步最新内容并保存本地工作，提交前检查文件范围。
- 每份材料明确负责人；多人编辑同一文件前同步，PPT 由负责人集中编辑。
- 核心功能、共享接口、数据结构或运行配置的变更在短分支开发，提交 PR 后由一名组员复核再合并。错字和局部文档修订可直接提交 `main`。
- 涉及项目范围、共享目录或共享文件删除的调整先由团队讨论。
- 任务表记录阶段目标和分工。课程反馈、阶段计划或联调中需要分工或持续跟进的事项，由发现问题或拆分任务的组员发起 Issue。写明任务来源、要做的事和验收条件，开工前记下负责人。缺陷附复现步骤和实际表现。
- 改动共享接口、数据结构或运行配置会影响其他模块时，开工前在 Issue 中写明改动和受影响的模块，与相关组员对齐接口和验证方式。
- PR 按[模板](.github/pull_request_template.md)填写改动、影响范围、验证方法和实际结果。有关联 Issue 时写上编号，完整解决时填写 `Closes #编号`，合并到默认分支 `main` 后自动关闭。
- 课程材料提交前全员复核，另安排一名组员通读完整材料。

### 文件管理

源文档放对应 Assignment 目录，应用代码统一放 [Assignment-3/Implementation](Assignment-3/Implementation/README.md)，正式导出放各阶段 Submission。临时预览放 tmp，长期资料与工具按用途分类保存。

个人路径说明通过 .git/info/exclude 排除，公共 .gitignore 管理临时文件及环境配置。
