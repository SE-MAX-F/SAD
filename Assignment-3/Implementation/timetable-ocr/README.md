# 同济 1 系统截图识别

OCR 入口接收保留星期表头、左侧节次和紫色课程块的同济 1 系统截图，返回现有课表导入接口使用的课次字段。课程名、教室和教学周来自可见截图，日期、校区和上下课钟点缺失时留空待核对。本入口返回草稿供确认，确认后再提交现有导入接口。

## 本地启动

从仓库根目录为启动 Express 所用的 Python 安装 OCR 依赖。

```powershell
python -m pip install -r Assignment-3/Implementation/timetable-ocr/requirements.txt
cd Assignment-3/Implementation/server
npm.cmd run dev
```

已有独立 OCR Python 环境时，启动前可将 `JIGO_OCR_PYTHON` 设为其解释器绝对路径。常规启动沿用 `python`。RapidOCR 在服务所在电脑识别，截图通过子进程标准输入传递，服务不写入截图或识别原文。

## 请求和响应

`POST /api/v1/timetables/ocr` 接收 JSON 对象。必填 `image_base64` 为 PNG 或 JPEG 的 Base64 正文，图片上限 5 MiB、1200 万像素。

先用截图验证识别，从任意目录执行以下 PowerShell 命令。把文件路径换成要测试的截图。

```powershell
$image = [Convert]::ToBase64String([IO.File]::ReadAllBytes('D:\课表截图.png'))
$body = @{ image_base64 = $image } | ConvertTo-Json -Compress
$preview = Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:3000/api/v1/timetables/ocr' -ContentType 'application/json' -Body $body
$preview.courses
$preview.field_issues
```

可选的 `context` 支持以下已核实信息。

| 字段 | 用途 |
| --- | --- |
| `week1_monday`、`travel_date` | 学期第一周周一与本次出行日，格式为 `YYYY-MM-DD`。同时提供后，按截图星期和教学周选出当天的课次。 |
| `campus` | 已确认适用于整张截图的同济校区全称。截图明确标有校区的课程优先使用该课程的校区。跨校区截图逐条核对。 |
| `period_clock` | 已核实的校区作息数组，每项有 `campus_code`、`period`、`start_time`、`end_time`。 |

### 2026 年秋季演示

小程序从相册或微信聊天选择截图，发送 `context.week1_monday = "2026-09-14"`，省略 `travel_date`。服务端返回每周安排、`calendar` 和 `periods`。小程序按星期、节次和教学周预览时间，待用户核对和确认后才展开为具体日期，调用课表导入接口。检测到「排课信息」浮窗时会提示移开鼠标后重新截图。

地点栏明确标注「在线体育课」「线上授课」等方式时，课次带有 `attendance: "online"`，无需校区和教室。仅凭课程名称或「关注 Canvas」不判定为线上课。可在核对页手动切换授课方式。线上课只参与周课表显示，用作上一门课或目标课时，条件转换接口返回 HTTP 400 和 `ONLINE_COURSE`。

确认截图属于同济大学 2026—2027 学年第一学期后，按[校历和作息时间表](../timetable-mapping/tongji-2026-autumn.json)填写首周周一。下面的请求选取第 15 周周一，沿用上面的 `$image`。

```powershell
$context = @{ week1_monday = '2026-09-14'; travel_date = '2026-12-21' }
$body = @{ image_base64 = $image; context = $context } | ConvertTo-Json -Depth 4 -Compress
$preview = Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:3000/api/v1/timetables/ocr' -ContentType 'application/json' -Body $body
$preview.courses
$preview.field_issues
```

第 1–16 周为理论教学周。嘉定、四平路两校区的演示课次采用校历列出的 11 节作息，例如第 3–4 节为 10:00–11:35。校区不明确时保留缺项。单独传入 `period_clock` 时只用传入的时刻表。

第 17–18 周为考试周，学期于 2027 年 1 月 15 日结束。考试周不自动套用平时作息。停课、调课按课程通知核对。

### 核对识别结果

`courses` 里的条目沿用 `date`、`start_time`、`end_time`、`campus`、`campus_code`、`room`、`course_name`。`course_details` 按同一顺序标注星期、节次、教学周和课程是否同在一个可见块。周次截断和叠在同一块的课程保留供核对。用 `field_issues` 的课次数组下标定位缺项。核对过的条目可作为 `POST /api/v1/timetables/imports` 的 `courses`，随后沿用选课和查询流程。

成功识别返回 `needs_review`，无匹配课次或布局返回 `no_matches`。无效截图或上下文返回 HTTP 400，组件未安装或繁忙返回 HTTP 503，识别超时返回 HTTP 504。用户可以重新上传清晰截图或使用手动导入。

[现有课表导入与查询联调](../README.md#课表与诊断试算联调) · [RapidOCR 项目](https://github.com/RapidAI/RapidOCR)
