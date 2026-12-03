# 演示线路资料：嘉定校区 → 四平路校区

## 结论

[demo-route.json](demo-route.json) 收录期末主流程演示线路**「同济大学嘉定校区 → 同济大学四平路校区」**的三条可比较方案（直达定班车、教师班车、北安跨线），直接接入 [run_query.py](../run_query.py) 与 [calendar_expand.py](../calendar_expand.py) 按查询日期自动展开班次，并与 [同日跨校区课次样例](../../timetable-mapping/samples/cross-campus/README.md) 及后台 P07 班次更新演示保持同一方向。

- **已核实官方资料**（2026-12-03 直接核对 `jiading.tongji.edu.cn` 官方网页与原图海报）：全部上下车点名称、运行日期与国庆调休例外、全部发车时刻、乘车资格与预约规则、校车票价（学生 5 元 / 教职工 2 元）以及北安跨线票价缺项状态。
- **离线演示计算参数**（明确单列，不冒充官方发布值）：官方时刻表未公布固定到达时刻与步行耗时，离线计算使用参考行车时长（中环直达定班车/教师班车 55 分钟、内环停靠班次 65 分钟、北安跨线大站车 75 分钟）与离线固定首末段步行；真实联调接入高德步行服务后替换步行项。
- **补充查询边界**：「嘉定校区 → 上海虹桥火车站」不在本文件内，当前在 `demo-route.json` 下返回 `out_of_scope`，按补充查询另行核对收录。

## 运行与检查命令

在 `Assignment-3/Implementation` 目录下执行：

```powershell
python -B query-design/data/check_demo_route.py
```

使用 [run_query.py](../run_query.py) 直接查演示线路（示例：周五 `2026-12-04T09:40:00+08:00` 嘉定下课后前往四平，14:00 前到达）：

```powershell
'{"query_id":"Q-DEMO-JD-SP","request_revision":1,"conditions":{"origin":{"place_id":"CAMPUS-JD","name":"同济大学嘉定校区","longitude":121.21416,"latitude":31.286012,"coordinate_system":"GCJ-02","selection_source":"manual"},"destination":{"place_id":"CAMPUS-SP","name":"同济大学四平路校区","longitude":121.50225,"latitude":31.282587,"coordinate_system":"GCJ-02","selection_source":"manual"},"departure_mode":"earliest","departure_at":"2026-12-04T09:40:00+08:00","latest_arrival_at":"2026-12-04T14:00:00+08:00","timezone":"Asia/Shanghai","identity_category":"student","luggage":null,"preferences":["duration_s"]}}' | python -B query-design/run_query.py --mode query --data query-design/data/demo-route.json
```

## 三条方案与官方资料对照

| 方案（`plan_id` / `version_id`） | 上车点 → 下车点 | 运行日期与发车时刻（嘉定出发） | 资格、预约与票价 | 来源编号 |
| --- | --- | --- | --- | --- |
| 嘉定—四平直达定班车（`P-JD-SP-SHUTTLE` / `V-JD-SP-SHUTTLE-1`） | 广楼南侧（G楼南侧）→ 赤峰路200号停车场（四平校区西南门停车场），直达不停靠 | 周一至周五：`06:30`、`12:15`、`16:30`；周六日及除春节外法定节假日：`06:30`、`12:15`；寒暑假另行通知 | 限师生（`student`/`staff`），**无需预约**，学生单程 5 元（刷一卡通，不收现金；教职工 2 元） | `E-TJ-STUDENT-BUS-202605`、`E-TJ-TEACHER-BUS-202609`、`E-TJ-HOLIDAY-202610-STUDENT` |
| 嘉定—四平教师班车（`P-JD-SP-TEACHER` / `V-JD-SP-TEACHER-1`） | F楼南侧 → 赤峰路200号停车场 | 周一至周五 12 班：中环直达 `06:20`、`07:00`、`08:00`、`10:00`、`14:00`、`15:30`、`16:30`、`17:20`；内环停靠曹杨八村/三汽公司 `12:15`、`19:35`、`20:25`、`21:20`。周六日 1 班：`16:30`（内环） | 限师生（`student`/`staff`），**在校学生须提前预约**（微信「同济大学移动门户」小程序「班车预约」，每天 6:00 开放次日预约），学生单程 5 元、教职工 2 元；持校医院转诊单学生免预约乘一次 | `E-TJ-TEACHER-BUS-202609`、`E-TJ-HOLIDAY-202610-TEACHER` |
| 北安跨线（`P-JD-SP-BEIAN` / `V-JD-SP-BEIAN-1`） | 嘉定校区正门东侧站牌 → 四平校区北门外国康路站牌（中途停靠封浜、真如西村、曹杨八村、曹杨路兰溪路） | 周一至周日 15 班：`06:00`、`07:00`、`08:00`、`09:00`、`10:10`、`11:20`、`12:30`、`13:30`、`14:30`、`15:30`、`16:30`、`17:40`、`18:50`、`19:50`、`20:50`（社会公交，以公交公司公布为准） | 不限身份（`unrestricted`），**无需预约**；官方海报未标注票价，记录为 `state="unknown"`、`amount_fen=null`（按费用排序归入 `unranked`） | `E-TJ-STUDENT-BUS-202605` |

## 官方资料来源清单

1. `E-TJ-STUDENT-BUS-202605`：[同济大学嘉定校区学生班车时刻表](https://jiading.tongji.edu.cn/83/8a/c5916a295818/page.htm)（[原图海报](https://jiading.tongji.edu.cn/_upload/article/images/f0/eb/9b60eb9f4049a6d8981872c57525/dc6480c9-6ecc-44f9-a200-58c8c5075e6c_d.jpg)，列表发布日 `2025-09-15`，海报落款 `2026年5月`，核验时间 `2026-12-03`）。
2. `E-TJ-TEACHER-BUS-202609`：[嘉定校区教师班车时刻表](https://jiading.tongji.edu.cn/83/86/c5916a295814/page.htm)（[原图海报](https://jiading.tongji.edu.cn/_upload/article/images/df/04/adebbccc4c6982a418c045e01a72/10229ba9-ea87-43bb-8e9e-969bc961358d_d.jpg)，页面发布日 `2024-05-05`，海报落款 `2026年9月`，核验时间 `2026-12-03`）。
3. `E-TJ-HOLIDAY-202610-STUDENT`：[关于2026年国庆节期间嘉定校区学生班车安排的通知](https://jiading.tongji.edu.cn/d4/e4/c5453a382180/page.htm)（原文落款 `2026年9月`，未标注具体日期时刻，核验时间 `2026-12-03`）。
4. `E-TJ-HOLIDAY-202610-TEACHER`：[关于2026年国庆节期间嘉定校区教师班车安排的通知](https://jiading.tongji.edu.cn/d4/e5/c5453a382181/page.htm)（原文落款 `2026年9月`，未标注具体日期时刻，核验时间 `2026-12-03`）。

## 与选课查询、后台改班次的串联

- **选课查询串联**：使用 [cross-campus/courses.json](../../timetable-mapping/samples/cross-campus/courses.json) 中同日跨校区两门课（前课 `200301` 嘉定校区 1–2 节 `08:00–09:40` → 后课 `102031` 四平路校区 5–6 节 `14:00–15:40`），经 `run_query.py --mode timetable` 生成 `departure_mode="earliest"`、`09:40 → 14:00` 条件并补齐 `campus_default_places` 坐标后送入 `demo-route.json` 查询，直接返回 3 条可用方案：教师班车 `10:00`（80 分钟，须预约）、北安跨线 `10:10`（111 分钟，费用未知）、定班车 `12:15`（215 分钟，无需预约）。
- **后台更新班次演示**：以 `P-JD-SP-SHUTTLE`（`V-JD-SP-SHUTTLE-1`，定班车工作日末班 `16:30`）为公开基线；学生 `16:26` 出发时原版无法赶上 `16:30`（到站 `16:32`），后台将 `16:30` 调整为 `16:40` 并发布 `V-JD-SP-SHUTTLE-2` 后，新查询读取 `V-JD-SP-SHUTTLE-2` 并命中 `16:40` 班次。
