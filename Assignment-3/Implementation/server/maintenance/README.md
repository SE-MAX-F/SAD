# 班次维护、公告发布与反馈核对

后台保存班次或车型规则后生成草稿。核对、试算并确认发布后，小程序的时刻表和路线查询才会读取新版本。旧攻略和已提交的反馈保留原查看版本。

首次使用请按 [Windows 运行说明](../../demo/README.md)启动。**脚本已启动时，直接到[复现一次公告调整](#复现一次公告调整)**。如需从旧攻略提交文字反馈，可用[浏览器提交预览](http://127.0.0.1:3001/maintenance/feedback-demo.html)，按[完整流程](../../../../济时出发_完整体验指南.md#从旧攻略提交反馈)操作。

手动开发时才使用以下命令。在仓库根目录启动本机预览，运行环境为 Node.js 22.23.5 和 Python 3.13。

```powershell
Set-Location -LiteralPath 'Assignment-3/Implementation/server'
npm.cmd ci --registry=https://registry.npmjs.org/ --ignore-scripts --no-audit --no-fund
node maintenance/preview.js
```

使用真实公告提取时，在维护进程配置项目的 DeepSeek 环境变量。已有个人配置文件时，可用 `node --env-file=../../../.env.ai.local maintenance/preview.js`。离线演练可在启动前设置 `$env:JIGO_MAINTENANCE_EXTRACTION = 'sample'`，此时「填入示例」使用合成提取结果。两种模式都支持手动录入。

在另一个终端进入同一 `server` 目录，运行 `node server.js`。如需小程序一句话查询和 AI 建议，也给该进程加载模型环境变量。联调时两个进程指向同一份数据库，普通查询进程若显式指定了 JSON 样例，请改为公开版本库的绝对路径。独立演练可在两个终端都把 `JIGO_MAINTENANCE_DB` 指向新的本机 SQLite 文件，避免改动日常数据。

## 复现一次公告调整

1. 用新建的演示库打开[公告与发布](http://127.0.0.1:3001/maintenance/#import)。点击「填入示例」和「AI 提取字段」。核对关联的 16:30 定班车，点击 16:40 可定位原句。核对后将勾选的值带入编辑窗口。缺项和冲突须按原公告处理，AI 不会改写车型的共用规则。
2. 确认上下车点、运行日、例外日期与预计车程，点击「保存草稿」。在「待发布」核对公开版与草稿的差异。小程序「班车时刻表」按定班车筛选，刷新后仍显示 16:30。
3. 选择 2026-12-04、16:26 出发、学生，勾选核对项，点击「检查并试算」。教师班车、昌吉东路地铁和北安跨线保持不变，新增 16:40 定班车后，可选方案由 3 条变为 4 条，最早到校时间从 18:20 提前至 17:40。「查看行程」分开列出 17:35 下车和 5 分钟步行。修改条件、草稿或公开版后重新试算。
4. 仅在演示库点击「确认发布」。在「发布记录」查看版本号、原文和字段差异。小程序刷新时刻表，再按上述条件重新查询，核对 16:40 发车、17:40 到校、学生 5 元。重发同一次确认只返回原回执。
5. 在攻略中选择这段车程提交反馈，进入[反馈工作台](http://127.0.0.1:3001/maintenance/feedback.html)。点击「核对反馈 → 查看对应班次」，核对 16:40 后点弹窗左下角的「返回原反馈」，回到同一条反馈登记依据、结论和处理结果。

## 反馈附图与时刻表导入

按[本地 OCR 环境](../../timetable-ocr/README.md#本地启动)安装依赖。分别启动查询服务和维护后台，两者使用同一份 SQLite 库及同一套图片组件。查询服务只需 Pillow 即可处理反馈附图。新表 `feedback_photos` 在启动时自动创建，旧反馈按无附图处理。

1. 在小程序用学生身份查询嘉定到四平，选择直达定班车，在攻略底部点「反馈问题」并选择该段。填写问题，添加公告截图，点开预览、移除一张，再提交。核对「已收到反馈」。
2. 在[反馈工作台](http://127.0.0.1:3001/maintenance/feedback.html)打开原记录，核对当时的班次和版本。点「开始核验」，打开附图，选择「提取核验依据」，对照原图删减文字后点「加入核验依据」。填写结论并保存处理结果。需要改班次时，从大图点「用此图核对公告」，新标签页保留返回原反馈的入口。
3. 也可直接在[导入公告](http://127.0.0.1:3001/maintenance/#import)选择 PNG、JPEG，或按 Ctrl+V 粘贴截图。单张限制 5 MiB、1200 万像素。可以更换、移除和重新识别。普通公告先在本机识别，核对文字并去除个人信息，填写资料来源后点击「AI 提取字段」。在线模式只发送公告文字，使用上面的试算发布流程。
4. 对嘉定校区往返四平的十列彩色时刻表，保留车型、工作日、方向表头和底部备注。按车型、方向、运行日筛选，点时刻定位原图。黑色和红色的教师班车 17:20 分别核对中环及内环，返程 8:XX 按备注核对坐满发车时段。颜色、时间或站点不清的班次请手动核对。其他版式保留文字供核对。
5. 勾选后填写来源、核对并点「保存所选草稿」。同一每日班次跨栏只保存一次。筛选切换保留已选项，可点「清空选择」重选。已有关联草稿或核对期间被别人修改时，先处理原草稿再识别。图片不覆盖车型票价、乘车资格及预约规则。核验每条草稿的方向、站点、特殊日期和最长车程后单独试算。返程可存草稿，当前发布流程仅支持嘉定至四平。
6. 确认发布后重新查询。回到原反馈，点「重新读取」，核对新旧版本，确认解决后选择「已有新版解决，完成处理」并保存。校友整理的时刻表仅用于核对，演练改时使用内置示例。

## 维护班次

1. 打开[班次维护](http://127.0.0.1:3001/maintenance/)，按车型或方向筛选，点击「查看与编辑」核对班次信息。
2. 点击「新增班次」，选择教师班车、定班车或北安跨线。填写方向、上下车点、发车时刻和经停站。坐满发车填写起止时刻，同刻发车的不同班次分别保存。
3. 设置每周运行日、节假日和适用期。加班或停班用例外日期覆盖。填写资料来源及班次补充说明。「查看此车型的乘车规则」显示当前车型共用的资格、预约、票价与说明。
4. 点击「保存草稿」，按上述流程核对并发布。首次启动从公开库导入已有班次。当前可发布嘉定至四平的定班车、教师班车与北安跨线，沿用各自已建模的方向和上下车点。在编辑窗口可保留其他资料，未配套站点坐标和接驳数据的线路会在试算前被拦截。

在列表上方点「车型规则」，统一修改乘车资格、预约、学生及教职工票价、通用乘车说明和规则来源。规则单独试算并发布，影响该车型所有班次。运行日和临时调整按班次设置。法定节假日按公告逐日登记例外日期，发布时选择「沿用每周运行日」。坐满发车按时段开始前到站、最晚发车和最长车程计算。

班次和车型规则草稿分别存放在 SQLite 的 `maintenance_trips`、`maintenance_trip_rules` 表。默认库为项目根目录下的 `local-data/maintenance.sqlite`，由 Git 忽略。启动时终端会显示实际路径。可用 `JIGO_MAINTENANCE_DB` 指定其他文件，用 `JIGO_MAINTENANCE_PORT` 指定端口。检查凭据保存在 `maintenance_release_checks`。发布时在一个事务内写入 `published_plan_versions` 和 `maintenance_releases`，保留原版本。

### 将已有数据库迁入项目目录

首次启动新版服务前，关闭仍写入旧库的维护预览及共用该库的 Express 服务。从要保存数据的项目根目录执行以下命令。若原库仍在工作树的 `tmp` 目录，末尾参数改成原文件路径。

```powershell
python Assignment-3/Implementation/server/maintenance/migrate_database.py "$HOME/.jigo/maintenance.sqlite"
```

迁移使用 SQLite 备份接口复制整个数据库，包括班次、规则、公开版本、草稿和反馈。校验通过后写入默认位置，保留旧文件作为备份。目标已存在时，迁移会停在原处，报告目标路径。启动维护预览后，在终端核对实际路径并打开班次维护页。使用自定义位置时，迁移命令可加 `--destination`，启动时把 `JIGO_MAINTENANCE_DB` 指向该文件。

## 班次接口

`preview.js` 挂载班次接口。本机预览检查请求来源，部署时沿用维护会话及写入防护。

- `GET /api/v1/admin/trips` 返回班次列表和按车型索引的共用规则，两类记录分别记录修订号。
- `PUT /api/v1/admin/trips/{id}` 保存单条班次。新增时生成唯一编号并传 `revision: 0`，编辑时提交列表返回的修订号。服务端校验发车时刻、运行日、例外日期及必要字段。成功返回已保存班次，修订冲突返回 HTTP 409。
- `PUT /api/v1/admin/trips/rules/{type}` 保存车型规则草稿。提交修订号、说明字段 `eligibility`、`reservation`、`fare`、`boarding_note` 和计算字段 `access`、`booking`、`student_fen`、`staff_fen`，用 `source_rule` 记录依据。
- `GET /api/v1/admin/release` 返回当前公开资料、待发布修改和近期发布记录。以下操作均使用该路径下的 POST 接口。
- `/extract` 提交公告 `text`，返回候选值、段落、引用、缺项和冲突。
- `/preview` 提交 `kind`、`id`、`revision`、`date`、`time`、`identity` 和 `verified`。服务端读取对应草稿，调用查询引擎比较 `before` 和 `after`，返回 `ticket`。
- `/publish` 只提交 `ticket`。草稿或公开版本变更会返回 HTTP 409，重新读取并试算。响应中断后可重试相同凭据，或在发布记录核对已有版本。

## 既有草稿和发布接口

`drafts.js` 导出 `createDraftRouter`。在 Express 服务上挂载到 `/api/v1/admin`，传入 SQLite 连接、维护权限中间件 `authorizeMaintenance`、公开资料读取函数 `readDraftBase` 和发布适配器 `runPublish`。本机预览只接受回环地址请求，采用合成公告和演示班次。

`web-router.js` 导出 `createMaintenanceWebRouter`，挂载到 `/maintenance` 后提供班次维护页和作业 2 原型的共享样式。

- `GET /api/v1/admin/drafts/{draft_id}` 读取公开版、草稿和当前修订的检查结果。首次编辑返回初始内容，草稿修订值为 `0`。
- `PUT /api/v1/admin/drafts/{draft_id}` 提交 `base_version_id`、`draft_revision`、`departure_time` 和 `change_summary`，并可附 `review` 保存核对字段、原文依据和人工确认状态。成功后返回新修订和字段提示，旧修订或旧公开版本返回 HTTP 409。
- `POST /api/v1/admin/drafts/{draft_id}/checks` 提交当前已保存草稿的 `base_version_id` 和 `draft_revision`。服务端从 SQLite 读取草稿并保存检查结果，按关键问题和一般提醒返回。重新保存后按新修订检查。旧版草稿可继续按原接口读取和保存。
- `POST /api/v1/admin/drafts/{draft_id}/impact` 使用通过检查的 `base_version_id` 和 `draft_revision`。后台读取演示条件，返回当前公开方案 `before` 和内存试算方案 `after`。两组按 `plan_id` 配对。试算不写入公开库，不生成用户查询凭据。版本、修订或检查已变化时返回 HTTP 409，须重新读取并检查。
- `POST /api/v1/admin/drafts/{draft_id}/extractions` 使用当前修订和公告快照提取字段。结果回传候选值与原句，由维护者选择采用。
- `POST /api/v1/admin/drafts/{draft_id}/publications` 使用已通过检查的草稿修订、原公开版本和 `operation_key`。同一操作重复到达时返回原记录。响应中断后，从读取草稿接口核查同次操作保存的结果。

部署入口的维护会话按共用服务约定接入。[维护接口约定](../../../../Assignment-2/Interfaces/服务接口与恢复约定.md#6-维护权限操作标识与恢复) · [草稿与发布设计](../../../../Assignment-2/反馈与发布设计.md#41-草稿与检查记录)

## 本地验证

从 `Assignment-3/Implementation/server` 运行 `node --test maintenance/*.test.js feedback/*.test.js`。检查覆盖启动顺序、修订冲突、草稿隔离、旧接口兼容、公告提取、试算、重复发布、版本查询、车型计价和反馈核验。

## 反馈工作台

从反馈进入对应班次后，弹窗左下角显示「返回原反馈」。修改内容再返回时，点「继续编辑」可保留输入，点「放弃修改并返回」会直接回到原反馈。要保留修改，请先点「保存草稿」，再从页面顶部返回原反馈。直接从班次管理打开编辑窗口时，底部只显示「保存草稿」。

从[提交反馈预览](http://127.0.0.1:3001/maintenance/feedback-demo.html)打开实际查询生成的演示攻略，选择问题并填写描述。提交后打开[反馈工作台](http://127.0.0.1:3001/maintenance/feedback.html)。核对页并排显示用户原查看版本、当前公开版本和核验结果。核验者可保存待补充依据、待资料更新或已处理的结论。已有公开新版解决问题时，核对后关联已有版本。

使用发布接口演练新版时，原攻略提交的反馈仍关联原查看版本。后台保存本次乘车段、班次、原资料版本和来源标题。

维护预览的反馈与公开版本存入同一 SQLite 文件。和普通 Express 联调时，维护预览设置 `JIGO_MAINTENANCE_DB`，普通 Express 设置 `JISHICHUFA_PLAN_DATA`，两者指向同一个 `.sqlite` 文件。普通 Express 的反馈库默认沿用这个文件。已设置 `JIGO_FEEDBACK_DB` 或 `JIGO_MAINTENANCE_DB` 时，也将它们指向同一文件。预览的工作台使用本机权限检查，部署后由维护会话授权。

### 小程序反馈对接

小程序从当前攻略取得 `result_id`、`itinerary_id` 和实际乘车步骤的 `step_index`，保留用户原来看到的 `plan_id` 与 `viewed_version_id`。

| 操作 | 请求与凭据 | 返回及页面动作 |
| --- | --- | --- |
| 建立提交上下文 | `POST /api/v1/feedback-submissions`，正文传 `result_id`、`itinerary_id`。整个方案省略 `step_index`，单段反馈传该乘车步骤在 `steps` 中的下标。用查询的 `result_access.token` 作为 Bearer 凭据 | 取得 `submission_key` 和 `submission_access.token`，在反馈页保留两者。后台按范围显示原查看版本的全部乘车段或所选段 |
| 保存正文 | `POST /api/v1/feedback`，正文传 `submission_key`、`plan_id`、`viewed_version_id`、`issue_type`、`description`，用 `submission_access.token` 作为 Bearer 凭据 | `saved` 返回 `feedback_id`；`failed` 表示明确未保存。响应中断时保留输入和原凭据，进入核查 |
| 核查原提交 | `GET /api/v1/feedback-submissions/{submission_key}`，用同一提交凭据 | `saved` 返回原反馈编号，小程序显示“已收到反馈”。`pending` 或无法取得结果时继续保留原提交，`failed` 后可修改并重试 |
| 明确失败后重试 | `POST /api/v1/feedback-submissions`，正文只传 `previous_submission_key`，用原提交凭据 | 取得新键和新凭据，原查看版本沿用此前记录 |

问题类型使用 `schedule`（班次）、`fare`（费用）、`reservation`（预约）、`boarding_point`（乘车点）或 `other`（其他）。描述须非空且最多 500 字。同次保存重复到达时返回原结果，核查接口只返回保存状态和反馈编号。

### 反馈检查

从 `Assignment-3/Implementation/server` 运行 `node --test feedback/feedback.test.js`。检查覆盖旧版本关联、重复提交去重、重开服务后核查、凭据隔离、明确失败后重试和后台核验。浏览器演示在正文实际保存后中断响应，随后从 P05 核查到原编号，P06 表中只有一笔反馈。
