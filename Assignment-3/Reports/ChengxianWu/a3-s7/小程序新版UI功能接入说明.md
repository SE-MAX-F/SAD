# 小程序新版 UI 功能接入说明

负责人 ChengxianWu · 2026-12-14

## S7B 首次提交前核对

| 项目 | 核对结果 |
| --- | --- |
| Git 与 PR | `git fetch origin` 成功。`feat/a3-miniprogram-s7` 的 `HEAD` 与 `origin/main` 均为 `b7d699e5b90570d7b119f385dcc5cb847670e9aa`，双方差异为 0。PR #31 已通过 `f32b7e9` 合入。精确分支和标题关键词的 PR 搜索均无结果，远端无同名分支。 |
| 正式模板 | P01 已绑定演示课表、粘贴 JSON、课次选择、预览和确认。P04 已绑定乘车段选择。定位、地图和会话文件选择的按钮由组长接入，三个事件与本说明中的字段已对照 JS 核验。 |
| 微信定位与匹配 | `app.json` 已声明 `requiredPrivateInfos: ["getLocation"]` 和 `permission.scope.userLocation`。正式 AppID 的接口开通和隐私指引由管理员核对。当前查询继续使用手选收录起点，GPS 自动匹配需要覆盖数据和命中规则。 |
| 正式预览与手机验收 | `PENDING`。PR 提交后，在正式账号、新工作树和手机可达后端就绪时验证预览扫码、首页、手机 `/health`、普通查询、定位允许与拒绝、地图打开与实际导航、返回攻略，以及真实和演示课表查询。 |
| 本人课表与学校直连 | `PENDING`。本人登录学校系统后按下文导出、换算、导入。小程序直连依赖学校对 JiGo 的应用授权。 |
| 回归 | 小程序 59/59，服务端 7/7，Python 行程与课表 95/95，AI 解析校验 9/9，电脑课表提取 26/26。Express HTTP 另核对了身份、双课查询、攻略和到达期限。四页 WXML 与独立接入片段均经开发者工具附带的编译器检查。 |

## PR #33 审核修复

2026-12-14 · 原 PR 基线 `b55b70f` · `origin/main` 为 `29012aa`。主线 PR #32 更新了攻略数据和相关断言，两个审核修复沿用 S7 分支的课表接口与新版页面结构。

| 问题 | 复现与修复 |
| --- | --- |
| 缺项课次导致相邻关系错误 | 电脑端导出的三门课包含第二门课及其空教室字段。正式接口返回两条有效课次与 `courses[1].room`，旧页面用缩短后的列表判断相邻，错误生成第一门和第三门的 `09:40–14:00` 窗口。现按原输入顺序重建完整列表，缺项课次仍参与相邻判定，选中后提示补项。起止顺序无法确定时停止生成双课条件。 |
| 重导失败后旧课表来源不清 | 原页面保留有效课表和凭据，但错误提示随条件预览清空。现在分别记录导入任务和有效课表。新导入失败时保留有效旧课表的课次、选择和凭据，持续显示当前来源和时间。新导入成功后替换整批数据，过期与凭据失效时清除有效课表并提示重导。 |

### 状态和事件

| 场景 | 字段和事件 | 页面行为 |
| --- | --- | --- |
| 课次列表 | `courses[].entryId`、`inputIndex`、`course_session_id`、`missingFields`、`canSelect` | `entryId` 是当前原课次的本地关联。`inputIndex` 为零基输入行号。缺项课次的 `course_session_id` 为空，`canSelect=false` 表示不能参加正式转换，仍可在选择器点选以查看和补齐字段。 |
| 选课与补充 | `officialCourseMissing[]` 的 `id`、`key`、`field`、`label`、`course`、`value`，`courseError`，`changeOfficialCourseField`、`saveCourseRepairs` | `buildCoursePreview` 选中缺项课次时填入补充项，课次还未通过接口时不发条件转换请求。`changeOfficialCourseField` 接收 `data-id`、`data-field`、`detail.value`，日期和时间用对应 picker，校区填学校校区名称，教室用文本。`courseRepairPending` 表示有待提交的补项。`saveCourseRepairs` 将改动覆盖回原行，提交完整序列并更新正式课次 ID，保留原课次位置及选择。成功后重新生成条件。 |
| 双课顺序 | `courseError`、`coursePreview` | 非相邻、跨日、倒序、重叠或时间不足以确认相邻时显示原因，清空预览。单课和其他顺序明确的合法选择仍可转换。 |
| 导入任务 | `importStatus`、`importMessage`、`importIssues`、`courseBusy` | `importStatus` 取 `idle`、`loading`、`succeeded`、`failed`、`expired`。`importIssues` 是最近一次导入回执的按行提示。处理中禁用重复导入和课表条件生成。 |
| 有效课表 | `activeCourseImport.source` 和 `activeCourseImport.importedAt`、`previousIndex`、`targetIndex` | 有正式课表时展示来源和服务端成功时间，详情可将 ISO 时间格式化为本地时间。失败后直接按原来的 `changeCourse`、`buildCoursePreview` 和 `applyCourse` 继续使用有效旧课表。重新导入沿用 `importCourseFile` 或粘贴后的 `importOfficialCourses`。新课表成功后清空上次选课与预览、取消旧转换、替换凭据。无有效课表时隐藏选课操作。 |

现行正式接口对缺项行返回 `field_issues`，有有效行时为 `201`，整批没有有效行时为 `400`。部分成功时页面保留所有输入行，补项提交使用新回执的 `timetable_id`、凭据和正式课次 ID。整批失败时可按反馈在导入输入中修正文件或 JSON，再重试。正式接口无需改动。若其他客户端也需要约束完整序列，Jambity11 可在后续接口版本中评估保留缺项行及服务端相邻校验。

### 审核修复绑定片段

```xml
<view wx:if="{{activeCourseImport}}">
  当前课表 · {{activeCourseImport.source}} · {{activeCourseImport.importedAt}}
</view>
<view wx:if="{{importMessage && importMessage !== courseError}}">{{importMessage}}</view>
<view wx:for="{{officialCourseMissing}}" wx:key="key">
  <view>{{item.course}} · 补充{{item.label}}</view>
  <picker wx:if="{{item.field === 'date'}}" mode="date" value="{{item.value}}"
    data-id="{{item.id}}" data-field="{{item.field}}" bindchange="changeOfficialCourseField">选择日期</picker>
  <picker wx:elif="{{item.field === 'start_time' || item.field === 'end_time'}}" mode="time" value="{{item.value}}"
    data-id="{{item.id}}" data-field="{{item.field}}" bindchange="changeOfficialCourseField">选择时间</picker>
  <input wx:else value="{{item.value}}" data-id="{{item.id}}" data-field="{{item.field}}"
    bindinput="changeOfficialCourseField" />
</view>
<button wx:if="{{courseRepairPending}}" disabled="{{courseBusy}}" bindtap="saveCourseRepairs">提交补充信息</button>
```

保留现有 `courseError` 区块供旧模板显示失败提示。新版增加 `importMessage` 后，上面的条件可避免重复显示。

### 核验

- 修复前两条复现均失败。修复后新增 4 项小程序回归通过，其中 3 项调用本机正式 Express 接口，1 项注入迟到回执。新增 1 项 Python 测试通过，覆盖电脑端同日三门课提取结果的导出。
- 真实 HTTP 核对保留三门课、第一和第三门拦截、缺项课程不发转换请求、补录教室后 `09:40–10:00` 条件、不受影响单课、重导失败使用 A 原凭据和课次、成功切换 B 以及过期恢复。
- 模拟器点击和真机验收 `PENDING`，本轮证据来自页面模块、正式 HTTP 和 WXML 编译。
## 接入步骤

1. 组长在 P01 起点选择旁绑定定位，在 P04 乘车段选择后绑定上车点地图，在 P01 课表区接入文件选择与来源标签。沿用现有单课、双课、冲突选择和默认身份交互。
2. 使用获准的正式 AppID 和调试地址编译。依次验证手选查询、定位允许与拒绝、打开地图并返回、导入与选课。地图实测分别记录打开站点和从微信地图发起导航。
3. Jambity11 提供已核对的当学期校历、校区节次时刻和脱敏课表示例。Shalom0919 在手机上核对上车点坐标和位置说明，再由组长收口页面布局。

## 页面接口

| 功能 | 页面 | 事件方法和参数 | data 字段 | 接口或平台能力 | 状态 |
| --- | --- | --- | --- | --- | --- |
| 主动定位 | P01 `pages/query/index` | `locateOrigin` 无参数。手选沿用 `changePlace`，传 `data-field="originIndex"` 和 picker 下标。 | `locating`、`locationStatus`、`locationMessage`、`originName` | `wx.getLocation({type: 'gcj02'})` | `loading` 时禁用按钮。`denied`、`failed` 以后保留手选。`located` 表示取得坐标，用户继续手选正式起点。 |
| 打开上车点 | P04 `pages/guide/index` | `pickAskStep` 接收 `data-step` 零基乘车段下标。`openBoardingMap` 无参数。 | `liveGuide.state`、`liveGuide.segment_options`、`stepIndex`、`openingMap`、`mapError`、`mapTarget` | `GET /api/v1/results/{result_id}/guides?itinerary_id=…&step_index=…`、`wx.openLocation` | 单段使用当前详情，多段先选段。缺坐标、返回不关联或打开失败保留文字。地图返回保留原方案、已选乘车段和追问，继续核对攻略资料版本。 |
| 正式课表导入 | P01 `#course-entry` | `importCourseFile` 无参数，选择会话中的 `.json`。粘贴沿用 `changeCourseJson`、`importOfficialCourses`。演示入口带 `data-sample="complete"`。 | `courseBusy`、`courseMode`、`courseImportSource`、`courseJson`、`courses`、`importIssues`、`courseError` | `wx.chooseMessageFile`、`wx.getFileSystemManager().readFile`、`POST /api/v1/timetables/imports` | 文件最多 100 KB，1 至 500 条规范化课次。导入部分成功时保留完整课次列表，并标记待补项。取消文件选择保留原课次。失效后重新选文件或修正 JSON 再导入。 |
| 单课、双课 | P01 `#course-entry` | `changeCourse` 接收 `data-field="targetIndex"` 或 `data-field="previousIndex"` 和 picker 下标。`buildCoursePreview` 和 `applyCourse` 无参数。 | `courseOptions`、`targetIndex`、`previousIndex`、`coursePreview`、`courseMissing`、`courseError` | `POST /api/v1/timetables/{timetable_id}/conditions` | 仅选目标课为单课。双课须同日且时段不重叠。`coursePreview.canQuery` 为真且用户确认后发起查询。缺起点时沿用手选补齐。课表转换遇到逾期或凭据失效时清除课次列表并提示重导。 |

P01 使用正式的地点选择器。现有查询服务按 `place_id` 和收录资料中的别名匹配，缺少 GCJ‑02 范围匹配数据。定位结果留在 P01 页面内存，用户手选后以原地点与查询规则生成条件。重新定位、换起点或新建查询时清除旧坐标，迟到响应按当前表单修订处理。

P04 的 `mapTarget` 来自当前段的 `boarding_point`，字段为 `place_id`、`name`、`address`、`coordinates.latitude`、`coordinates.longitude` 和 `coordinates.coordinate_system`。接口响应须匹配当前行程、方案、版本和乘车段。只有合法 GCJ‑02 坐标交给地图。目标站与来源见[站点交接表](../../../Implementation/query-design/data/README.md#站点名称与-gcj-02-坐标交接表供小程序攻略页与地图入口联调)。F 楼南侧当前坐标取 OSM 建筑节点转换值，实际候车位置由 Shalom0919 在手机地图上复核。

课次列表的 `courses` 含 `course_session_id`、`course_name`、`date`、`start_time`、`end_time`、`campus`、`campus_code`、`room`。`courseOptions` 第 0 项为「请选择」，其余项与 `courses` 顺序一致。`coursePreview` 展示 `route`、`departure`、`departureLabel`、`arrival`、`previous`、`target`、`identity`、`preference`、`luggage` 和 `canQuery`。正式接口拒绝缺项课次时，由页面按 `field_issues` 保留其原输入行。部分成功可从选课字段补项后重导，整批失败可按报告修正文件或 JSON 再导入。`courseMissing` 和 `fillCourseField` 继续用于合成缺项入口。

### WXML 绑定片段

```xml
<!-- P01 放在现有起点选择器旁 -->
<button loading="{{locating}}" disabled="{{locating || opening || timeChoice || courseChoice}}" bindtap="locateOrigin">
  获取当前位置
</button>
<view wx:if="{{locationMessage}}">{{locationMessage}}</view>

<!-- P01 放在现有课表区，保留 JSON 修正、演示和课次选择入口 -->
<button loading="{{courseBusy}}" disabled="{{courseBusy || timeChoice || courseChoice}}" bindtap="importCourseFile">
  从会话选择课次 JSON
</button>
<view wx:if="{{courseImportSource && courses.length}}">来源 · {{courseImportSource}}</view>
<view wx:for="{{importIssues}}" wx:key="*this">{{item}}</view>

<!-- P04 放在已绑定 pickAskStep 的乘车段选择器之后 -->
<button wx:if="{{liveGuide}}" loading="{{openingMap}}"
  disabled="{{openingMap || (liveGuide.state === 'needs_selection' && stepIndex === null)}}" bindtap="openBoardingMap">
  查看上车点地图
</button>
<view wx:if="{{mapTarget.name}}">{{mapTarget.name}} {{mapTarget.address}}</view>
<view wx:if="{{mapError}}">{{mapError}}</view>
```

## 课表实测步骤

1. 在新工作树的 `Assignment-3/Implementation/timetable-import` 目录启动本机服务，使用已安装依赖的 Python 和 Microsoft Edge。打开[本机课表提取工具](http://127.0.0.1:8765/)，点击「登录1系统并导入」，由本人在新开的学校窗口完成认证。原始课表由本地服务在内存处理。核对页面学期和字段后点击「导出课程 JSON」，将浏览器下载的 `my-timetable.json` 保存到工作树之外的个人目录。既有实测记录了 11 门课程和 12 个课次安排。 [电脑端课表自动导入实测](../../课表自动导入实测.md)

   ```powershell
   Set-Location 'C:\Users\wuche\.codex\worktrees\a3-miniprogram-s7\SAD\Assignment-3\Implementation\timetable-import'
   $jigoPython = Join-Path $env:LOCALAPPDATA 'JiGo/a3-s7-timetable-venv/Scripts/python.exe'
   $jigoPrivate = Join-Path $env:LOCALAPPDATA 'JiGo/S7B-Timetable'
   New-Item -ItemType Directory -Path $jigoPrivate -Force | Out-Null
   $jigoPrivate
   & $jigoPython -B app.py
   ```
2. 在另一个 PowerShell 切到同一目录。把 `my-timetable.json` 与经核实的 `period-clocks.json` 放在个人目录。时刻文件为 JSON 数组，每项提供 `campus_code`、整数 `period`、`start_time`、`end_time`。转换器从导出的课表读取学期和第一教学周周一，命令只接收实际日期。输入日期前核对调课和停课记录。输出文件仅创建一次，重复导出时改用新文件名。区间制课和源课表解析问题在电脑端核对，缺项以本人课表和校区作息记录补齐。

   ```powershell
   $jigoPython = Join-Path $env:LOCALAPPDATA 'JiGo/a3-s7-timetable-venv/Scripts/python.exe'
   $jigoPrivate = Join-Path $env:LOCALAPPDATA 'JiGo/S7B-Timetable'
   $jigoTravelDate = Read-Host '出行日期 YYYY-MM-DD'
   $jigoCourseFile = Join-Path $jigoPrivate "jigo-courses-$jigoTravelDate.json"
   & $jigoPython -B export_miniprogram.py (Join-Path $jigoPrivate 'my-timetable.json') $jigoTravelDate (Join-Path $jigoPrivate 'period-clocks.json') $jigoCourseFile
   ```

3. 现有 P01 可点击「展开开发测试」，粘贴转换后的课次 JSON，点击「导入填写的课次」。组长接入按钮后，从本人获准使用的微信会话选择 `jigo-courses-YYYY-MM-DD.json`，在 P01 点击「从会话选择课次 JSON」。先只选目标课，生成条件，核对终点和最晚到达并补齐起点，再确认查询。双课选择同日、时段不重叠的相邻前课和目标课，核对最早离开及最晚到达再查询。记录真实课程名称、日期、钟点、校区和教室的核对结果。真实课表无跨校区相邻课时保留真实导入回执，另用标明来源的演示课表验证跨校区查询。缺项按行核对，课表过期后重新导入。
4. 学校开放平台的学生课表接口支持客户端模式和授权码模式。JiGo 直连接入需项目应用授权、本人账号绑定及服务端令牌处理，当前采用电脑提取后导入。 [学生学期课表接口](https://api.tongji.edu.cn/docs/interface/teaching_management_data/educational_administration_data/teach_timetable/v1_rt_onetongji_student_timetable) · [学校开放平台申请说明](https://api.tongji.edu.cn/docs/intro/apply)

## 真机接续

1. 登录微信开发者工具，导入 `C:\Users\wuche\.codex\worktrees\a3-miniprogram-s7\SAD\Assignment-3\Implementation\miniprogram`。在「详情 → 基本信息」核对目录和团队正式 AppID，确认账号拥有编译、预览和真机调试权限。正式 AppID 已写入忽略的本地私有配置。若界面仍使用游客值，在导入界面从团队项目中选择正式 AppID。公众平台管理员在定位接口设置和隐私保护指引核对 `getLocation`，并按所接文件能力更新隐私保护指引。 [微信定位接口](https://developers.weixin.qq.com/miniprogram/dev/api/location/wx.getLocation.html) · [微信地图接口](https://developers.weixin.qq.com/miniprogram/dev/api/location/wx.openLocation.html) · [微信文件选择接口](https://developers.weixin.qq.com/miniprogram/dev/api/media/image/wx.chooseMessageFile.html)
2. 从新工作树根目录启动后端。以下命令只复用旧目录下的运行时，入口、线路数据和工作目录都取新工作树。普通查询与地图联调用演示线路资料。AI 读取新工作树根目录的 `.env.ai.local`，或当前后端进程中的 `DEEPSEEK_API_KEY`、`DEEPSEEK_BASE_URL`、`DEEPSEEK_MODEL`。本轮检查时新工作树根目录没有 `.env.ai.local`。需要 AI 时用个人授权的环境配置，查询回归使用合成输入。`runtime.js` 的请求地址在本地调试副本中按本次环境设置。

   ```powershell
   $env:Path = "D:\SAD\tmp\jigo-a3\python-3.13.17-nuget\tools;D:\SAD\tmp\jigo-a3\node-v22.23.5-win-x64;$env:Path"
   $env:JIGO_FEEDBACK_DB = Join-Path ([IO.Path]::GetTempPath()) ('jigo-s7-phone-' + [guid]::NewGuid() + '.sqlite')
   $env:JISHICHUFA_PLAN_DATA = (Resolve-Path 'Assignment-3/Implementation/query-design/data/demo-route.json').Path
   $env:PORT = '3000'
   node Assignment-3/Implementation/server/server.js
   ```

3. 优先使用团队获准的 HTTPS 测试地址。若局域网入口已获准，在另一终端以新的工作树根目录运行下方命令，填入同一网络的两个 IPv4。网关只允许该手机和用户端 API，转到本机 `127.0.0.1:3000`。手机浏览器先取得 `/health` 的 `{"status":"ok"}` 回执，再在本地调试副本切换请求地址。 [微信网络通信](https://developers.weixin.qq.com/miniprogram/dev/framework/ability/network.html)

   ```powershell
   $jigoComputerIp = Read-Host '电脑 Wi-Fi IPv4'
   $jigoPhoneIp = Read-Host '手机 Wi-Fi IPv4'
   & 'D:/SAD/tmp/jigo-a3/node-v22.23.5-win-x64/node.exe' 'Assignment-3/Reports/ChengxianWu/a3-s7/lan-gateway.cjs' $jigoComputerIp $jigoPhoneIp
   ```

4. 在正式项目点「预览」或「真机调试」，本人扫码。验证首页、`/health`、普通查询、定位允许与拒绝后手选、地图打开后返回时仍显示原段和追问、课表单课与双课。记录系统、微信版本、网络和实际结果。上一轮微信开发者工具停在登录界面。正式项目编译和扫码权限、局域网绑定、手机位置授权、导航和本人真实课表扫码联调均为 `PENDING`。 [微信真机调试](https://developers.weixin.qq.com/miniprogram/dev/devtools/remote-debug.html)

## 组员接口交接

| 组员 | 提供项 | 联调通过标准 |
| --- | --- | --- |
| Jambity11 | 当前学期起始周周一、课程日历、分校区起止节次时刻、双课脱敏示例。样例用同日嘉定前课和四平路后课，保留完整校区与教室，用合成课程名替代真实名称。 | 电脑端导出、转换、正式导入各取得回执。缺项按输入行修正。单课保留目标课截止，双课保留同日窗口。课表失效可重导。 |
| Shalom0919 | `boarding_point` 的发布版字段和两段换乘样例。逐段给出 `step_index`、`place_id`、中文名、地址和 GCJ‑02 坐标。若接入定位查询，再提供 GCJ‑02 覆盖多边形或经复核的中心点与半径、每个范围映射的 `place_id`、重叠顺序、无命中回执及内外边界样例。 | 嘉定 F 楼南侧与换乘线路的每个乘车段均在实际候车地点附近打开。缺坐标可继续读文字。任意定位点仍由现有手选流程恢复。 |
