# 维护后台草稿预览

从仓库根目录运行以下命令，启动网页和 SQLite 草稿服务。

```powershell
cd Assignment-3/Implementation/server
npm ci
node maintenance/preview.js
```

打开 [本机维护后台](http://127.0.0.1:3001/maintenance/)。页面沿用作业 2 P07 的三栏布局。左栏显示嘉定至四平合成班次的公告原文和原公开版本，中栏编辑发车时间和变更摘要，右栏保存、重新读取草稿并显示修订号。刷新页面或重启服务后可读回保存的草稿。

草稿允许保留空值或待修正的发车时间，页面显示相应提示。保存时核对页面持有的原公开版本和草稿修订，发生冲突时保留输入并提示重新读取。数据默认写入仓库忽略的 `tmp/a3-maintenance-drafts/drafts.sqlite`。预览端口可用 `JIGO_MAINTENANCE_PORT` 调整。

## 接入共用服务

`drafts.js` 导出 `createDraftRouter`。在共用 Express 服务上挂载到 `/api/v1/admin`，传入 SQLite 连接、维护权限中间件 `authorizeMaintenance` 和原公开资料读取函数 `readDraftBase`。预览入口监听本机地址、读取合成资料，供独立开发验证。

`web-router.js` 导出 `createMaintenanceWebRouter`，挂载到 `/maintenance` 后提供核对页和作业 2 原型的共享样式。

- `GET /api/v1/admin/drafts/{draft_id}` 读取公开版和草稿。首次编辑返回初始内容，草稿修订值为 `0`。
- `PUT /api/v1/admin/drafts/{draft_id}` 提交 `base_version_id`、`draft_revision`、`departure_time` 和 `change_summary`。成功后返回新修订和字段提示，旧修订或旧公开版本返回 HTTP 409。

共用入口的维护会话、真实资料读取和发布联调按分工接续。[维护接口约定](../../../../Assignment-2/Interfaces/服务接口与恢复约定.md#6-维护权限操作标识与恢复) · [草稿与发布设计](../../../../Assignment-2/反馈与发布设计.md#41-草稿与检查记录)

[公告提取接口样例](extractions/README.md)提供正常公告和缺少乘车资格两份预期响应，供 P07 联调原文定位和缺项提示。

## 本地验证

- 在 P07 核对页将合成班次从 17:10 改为 17:15 并输入变更摘要，右栏显示「草稿已保存」。刷新后读回两个字段，左栏的公开发车时间为 17:10。清空草稿发车时间后可保存，页面提示「发车时间待补充」。
- 重启草稿服务后读回已保存的草稿。旧页面保存遇到修订冲突时保留了本次输入。
- 在同一个本地测试 Express 进程中挂载查询和草稿接口，两者使用 `normal` 合成算例的同一公开版本。保存 18:15 的班次草稿后，查询仍返回公开资料的 18:10 班次，19:25 到达，耗时 95 分钟，换乘一次。查询读取样例 JSON，草稿写入测试 SQLite。
