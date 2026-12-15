# 演示线路资料：嘉定校区 → 四平路校区（主线）与嘉定校区 → 上海虹桥火车站（补充查询）

## 结论

[demo-route.json](demo-route.json) 统一收录期末演示所需的两条跨区域方向，共 5 条可比较方案，单一数据文件即可同时支撑 Express 服务的完整主流程演示与补充查询：

- **主流程演示线路「嘉定校区 → 四平路校区」**（3 条方案：直达定班车、教师班车、北安跨线）：与 [同日跨校区课次样例](../../timetable-mapping/samples/cross-campus/README.md)、[主线演示预期结果包](expected/README.md) 及后台 P07 改班次发布演示保持同一方向。
- **补充查询线路「嘉定校区 → 上海虹桥火车站」**（2 条多段换乘方案：11号线短驳车 + 地铁 11/2 号线、嘉定DZ1线 + 地铁 14/2 号线）：覆盖周五增开短驳车、访客身份筛选、2026 年 12 月 1 日上海地铁新票价及完整费用/步行距离比较。
- **未收录与歧义边界**：未消歧的「虹桥」及未收录目的地（如浦东机场）均不匹配，返回 `out_of_scope`。

### 已核实官方资料与离线计算参数边界

- **已核实官方资料**（2026-12-03 直接核验 `jiading.tongji.edu.cn` 与 `service.shmetro.com`，2026-12-14 实乘核实补齐北安跨线及短驳车票价）：全部上下车点与地铁换乘站名称（前端展示采用学生常用简称并在 `official_labels` 保留官方称谓）、运行日期与国庆调休例外、校车/北安跨线/11号线短驳车/嘉定DZ1线全部发车时刻、乘车资格与预约规则、校车票价（学生 5 元 / 教职工 2 元）、北安跨线全程 2 元、11 号线短驳车面向同济师生免费、嘉定DZ1线单一票价 2 元、上海地铁 2026 年 12 月 1 日起执行的一票通乘票价（10 元 / 8 元）、地铁官方站间行车耗时与站内换乘耗时（江苏路 7 分钟、静安寺 5 分钟）、官方首末班车与各时段平均运行间隔。
- **离线演示计算参数**（文件内单独标注，不冒充官方发布值）：校车、北安跨线及定制公交官方时刻表未公布固定到达时刻，离线计算使用参考行车时长（定班车/中环教师班车 55 分钟、内环教师班车 65 分钟、北安跨线 75 分钟、11号线短驳车 10 分钟、嘉定DZ1线 25 分钟）；地铁单趟时刻按官方首末班车与官方分时段平均间隔（`trip_windows`）均匀展开；首末段与接驳步行及换乘步行距离为离线演示固定值（真实联调接入高德步行服务后替换步行项）；2 个校区级中心坐标取公开高德 GCJ-02 坐标，上海虹桥火车站于 2026-12-14 修正为高德 GCJ-02 坐标（`121.320081, 31.193964`），13 个具体上下车点与地铁站中 11 个基于 2026-12-07 OpenStreetMap 实测节点（WGS-84）换算为 GCJ-02（`coordinate_basis="osm_wgs84_to_gcj02"`），地铁 14 号线封浜站与封浜公交站于 2026-12-14 修正原国铁封浜站误配并改用 14 号线封浜站及 5 号口/翔封路参考 GCJ-02 坐标。

## 运行与检查命令

在 `Assignment-3/Implementation` 目录下执行：

```powershell
python -B query-design/data/check_demo_route.py
python -B query-design/data/expected/check_demo_expected.py
```

使用 [run_query.py](../run_query.py) 查询主线（周五 `09:40 → 14:00` 嘉定至四平）与补充线（周五 `15:55` 嘉定至上海虹桥火车站）：

```powershell
'{"query_id":"Q-DEMO-JD-SP","request_revision":1,"conditions":{"origin":{"place_id":"CAMPUS-JD","name":"同济大学嘉定校区","longitude":121.21416,"latitude":31.286012,"coordinate_system":"GCJ-02","selection_source":"manual"},"destination":{"place_id":"CAMPUS-SP","name":"同济大学四平路校区","longitude":121.50225,"latitude":31.282587,"coordinate_system":"GCJ-02","selection_source":"manual"},"departure_mode":"earliest","departure_at":"2026-12-04T09:40:00+08:00","latest_arrival_at":"2026-12-04T14:00:00+08:00","timezone":"Asia/Shanghai","identity_category":"student","luggage":null,"preferences":["duration_s"]}}' | python -B query-design/run_query.py --mode query --data query-design/data/demo-route.json

'{"query_id":"Q-DEMO-JD-HQ","request_revision":1,"conditions":{"origin":{"place_id":"CAMPUS-JD","name":"同济大学嘉定校区","longitude":121.21416,"latitude":31.286012,"coordinate_system":"GCJ-02","selection_source":"manual"},"destination":{"place_id":"HUB-HQ-RAIL","name":"上海虹桥火车站","longitude":121.320081,"latitude":31.193964,"coordinate_system":"GCJ-02","selection_source":"manual"},"departure_mode":"fixed","departure_at":"2026-12-04T15:55:00+08:00","timezone":"Asia/Shanghai","identity_category":"student","luggage":"行李箱","preferences":["duration_s"]}}' | python -B query-design/run_query.py --mode query --data query-design/data/demo-route.json
```

Express 后端通过环境变量 `JISHICHUFA_PLAN_DATA` 指向 `demo-route.json` 的绝对路径，即可同时响应两条方向的查询；切换为后台发布的 SQLite 公开版本库时，通过 [published_store.py](../published_store.py) 用 `demo-route.json` 初始化 SQLite 并把 `JISHICHUFA_PLAN_DATA` 指向该 `.sqlite` 文件，`run_query.py` 自动按 `published_plan_versions(is_current=1)` 读取当前公开版并隔离 `maintenance_drafts` 未发布草稿，执行 `python -B query-design/check_published_store.py` 可完整复测发布前 `V1` 与发布后 `V2` 的切换流程。维护后台通过 [run_publish.py](../README.md#维护后台发布入口run_publishpy) 初始化该 SQLite、读取原公开版并发布新版，`python -B query-design/check_run_publish.py` 复测这一调用流程。

## 主流程线路：嘉定校区 → 四平路校区（3 条方案）

查询先核对乘车资格，再按当次身份取价。两条校车的计费项以 `amount_fen` 记录学生票价 500 分，`amount_fen_by_identity` 记录教职工票价 200 分。计算结果、调整试算和费用排序共用当次金额。教师班车的 `reservation_exempt_identities` 包含 `staff`，教职工攻略显示免预约。学生攻略说明预约渠道、开放时间及持校医院转诊单可免预约乘坐一次的规则。

这些规则随方案写入公开版本。已初始化的 SQLite 保留原有资料和历史版本。复测时用当前 `demo-route.json` 或用新文件名初始化隔离库，查询和维护服务指向同一文件。

| 方案（`plan_id` / `version_id`） | 上车点 → 下车点 | 运行日期与发车时刻（嘉定出发） | 资格、预约与票价 | 来源编号 |
| --- | --- | --- | --- | --- |
| 嘉定—四平直达定班车（`P-JD-SP-SHUTTLE` / `V-JD-SP-SHUTTLE-1`） | 广楼南侧（G楼南侧）→ 四平校区西南门（赤峰路200号停车场），直达不停靠 | 周一至周五：`06:30`、`12:15`、`16:30`；周六日及除春节外法定节假日：`06:30`、`12:15`；寒暑假另行通知 | 限师生（`student`/`staff`），**无需预约**，学生单程 5 元（刷一卡通，不收现金；教职工 2 元） | `E-TJ-STUDENT-BUS-202605`、`E-TJ-TEACHER-BUS-202609`、`E-TJ-HOLIDAY-202610-STUDENT` |
| 嘉定—四平教师班车（`P-JD-SP-TEACHER` / `V-JD-SP-TEACHER-1`） | F楼南侧（复楼南侧）→ 四平校区西南门（赤峰路200号停车场） | 周一至周五 12 班：中环直达 `06:20`、`07:00`、`08:00`、`10:00`、`14:00`、`15:30`、`16:30`、`17:20`；内环停靠曹杨八村/三汽公司 `12:15`、`19:35`、`20:25`、`21:20`。周六日 1 班：`16:30`（内环） | 限师生（`student`/`staff`），**在校学生须提前预约**（微信「同济大学移动门户」小程序「班车预约」，每天 6:00 开放次日预约），学生单程 5 元、教职工 2 元；持校医院转诊单学生免预约乘一次 | `E-TJ-TEACHER-BUS-202609`、`E-TJ-HOLIDAY-202610-TEACHER` |
| 北安跨线（`P-JD-SP-BEIAN` / `V-JD-SP-BEIAN-1`） | 嘉定校区正门东侧（曹安公路绿苑路站）→ 四平校区北门外（国康路四平路站）（中途停靠封浜、真如西村、曹杨八村、曹杨路兰溪路） | 周一至周日 15 班：`06:00`、`07:00`、`08:00`、`09:00`、`10:10`、`11:20`、`12:30`、`13:30`、`14:30`、`15:30`、`16:30`、`17:40`、`18:50`、`19:50`、`20:50`（社会公交，以公交公司公布为准） | 不限身份（`unrestricted`），**无需预约**；全程单一票价 **2 元**（200 分，2026-12-14 实乘核实） | `E-TJ-STUDENT-BUS-202605` |

## 补充查询线路：嘉定校区 → 上海虹桥火车站（2 条多段换乘方案）

| 方案（`plan_id` / `version_id`） | 换乘路径与上下车点 | 运行日期与官方时刻/间隔 | 资格、预约与票价（2026-12-01 新票价） | 来源编号 |
| --- | --- | --- | --- | --- |
| 11号线短驳车 → 地铁11号线 → 地铁2号线（`P-JD-HQ-L11-METRO` / `V-JD-HQ-L11-METRO-1`） | 友园7号楼旁（嘉三路）→ 上海汽车城站旁公交站（曹安公路安谐路）→ 地铁11号线上海汽车城站（往迪士尼方向，16站）→ 江苏路站站内换乘（官方 7 分钟）→ 地铁2号线虹桥火车站（往蟠祥路·国家会计学院方向，7站；全程换乘 2 次，地铁段官方 75 分钟 / 23 站） | 短驳车工作日 28 班（首班 `06:25`、末班 `21:45`），**周五增开 `16:00`**（共 29 班）；双休日及国定节假日取消 `06:25`、`07:10`、`12:55`、`15:15`（首班 `06:40`，共 24 班）。11号线上海汽车城首末班 `05:37–22:11`；2号线江苏路往蟠祥路 `05:44–23:38` | 限师生（`student`/`staff`，短驳车凭校园一卡通），**无需预约**；短驳车面向同济师生**免费**（0 分，2026-12-14 实乘核实）+ 地铁一票通乘 **10 元** = 总计 **10 元**（1000 分，费用完整） | `E-TJ-STUDENT-BUS-202605`、`E-TJ-HOLIDAY-202610-STUDENT`、`E-SHMETRO-PLANTRIP-202612`、`E-SHMETRO-TIMETABLE-202612` |
| 嘉定DZ1线 → 地铁14号线 → 地铁2号线（`P-JD-HQ-DZ1-METRO` / `V-JD-HQ-DZ1-METRO-1`） | 友园7号楼旁（嘉三路）→ 封浜公交站（近14号线封浜站5号口）→ 地铁14号线封浜站（往桂桥路方向，13站）→ 静安寺站站内换乘（官方 5 分钟）→ 地铁2号线虹桥火车站（往蟠祥路·国家会计学院方向，8站；全程换乘 2 次，地铁段官方 60 分钟 / 21 站） | 嘉定DZ1线每日及国庆节正常运行 6 班：`06:50`、`08:10`、`09:50`、`16:10`、`17:35`、`19:10`。14号线封浜往桂桥路首末班 `05:30–22:30`；2号线静安寺往蟠祥路 `05:41–23:35` | 不限身份（`unrestricted`，访客可用），**无需预约**；嘉定DZ1线单一票价 **2 元** + 地铁一票通乘 **8 元** = 总计 **10 元**（1000 分，费用完整） | `E-TJ-STUDENT-BUS-202605`、`E-TJ-HOLIDAY-202610-STUDENT`、`E-SHMETRO-PLANTRIP-202612`、`E-SHMETRO-TIMETABLE-202612` |

### 攻略中的地面交通停靠点

2026 年 12 月 15 日核对嘉定校区出发的五条线路。方案比较和攻略共用本次选中班次的站序。班次有单独记录时优先采用，直达用空列表，未收录用空值。以下站点用于查看乘车过程，查询仍按原上下车点和时刻计算。

| 线路 | 途中停靠情况 | 依据 |
| --- | --- | --- |
| 定班车 | 直达四平路校区 | [同济大学学生班车时刻表](https://jiading.tongji.edu.cn/83/8a/c5916a295818/page.htm) |
| 教师班车 | 工作日 12:15、19:35、20:25、21:20 和周末 16:30 走内环，依次停靠曹杨八村、三汽公司。其余收录班次走中环直达 | [教师班车时刻表，表 2、表 13](https://jiading.tongji.edu.cn/83/86/c5916a295814/page.htm) |
| 北安跨线 | 封浜 → 真如西村 → 曹杨八村 → 曹杨路兰溪路 | [同济大学学生班车时刻表](https://jiading.tongji.edu.cn/83/8a/c5916a295818/page.htm) |
| 11 号线短驳车 | 仰望星空、学校大门口两处招手即停。时刻表采用友园 7 号楼旁的发车时间 | [同济大学访客交通指南](https://www.tongji.edu.cn/xglj/fk.htm) |
| 嘉定 DZ1 线 | 直达封浜站 | [上海市政府线路说明](https://www.shanghai.gov.cn/nw17239/20250416/bb4e41141c4d4f66803519bde8e9a5bc.html) |

### 攻略中的地铁站序

2026 年 12 月 14 日按[高德上海地铁线路图](https://ditu.amap.com/ssr/subway/shanghai-3100)核对四个乘车段。`stop_count` 从上车后的第一站算到下车站。`intermediate_stops` 按行车顺序只列上下车站之间的站名，供用户展开查看。站名随本次查询的方案版本返回。

| 乘车段 | 乘坐站数 | 展开的中间站数 | 交叉核对 |
| --- | ---: | ---: | --- |
| 11 号线 上海汽车城 → 江苏路 | 16 | 15 | [地铁通 11 号线](https://www.metroman.cn/cities/shanghai/lines/line-11) · 沿花桥支线经上海赛车场到嘉定新城，继续往迪士尼方向 |
| 2 号线 江苏路 → 虹桥火车站 | 7 | 6 | [地铁通 2 号线](https://www.metroman.cn/cities/shanghai/lines/line-2) · 中山公园为第一站 |
| 14 号线 封浜 → 静安寺 | 13 | 12 | [静安区政府公布的 14 号线站序](https://www.jingan.gov.cn/rmtzx/003008/003008003/20210626/8068051d-a1ed-4a30-8040-dd44675bde0b.html) · 武定路后到静安寺 |
| 2 号线 静安寺 → 虹桥火车站 | 8 | 7 | [地铁通 2 号线](https://www.metroman.cn/cities/shanghai/lines/line-2) · 比江苏路上车多一站，第一站为江苏路 |

## 官方资料来源清单（核验时间 `2026-12-03`）

1. `E-TJ-STUDENT-BUS-202605`：[同济大学嘉定校区学生班车时刻表](https://jiading.tongji.edu.cn/83/8a/c5916a295818/page.htm)（[原图海报](https://jiading.tongji.edu.cn/_upload/article/images/f0/eb/9b60eb9f4049a6d8981872c57525/dc6480c9-6ecc-44f9-a200-58c8c5075e6c_d.jpg)，列表发布日 `2025-09-15`，海报落款 `2026年5月`）。
2. `E-TJ-TEACHER-BUS-202609`：[嘉定校区教师班车时刻表](https://jiading.tongji.edu.cn/83/86/c5916a295814/page.htm)（[原图海报](https://jiading.tongji.edu.cn/_upload/article/images/df/04/adebbccc4c6982a418c045e01a72/10229ba9-ea87-43bb-8e9e-969bc961358d_d.jpg)，页面发布日 `2024-05-05`，海报落款 `2026年9月`）。
3. `E-TJ-HOLIDAY-202610-STUDENT`：[关于2026年国庆节期间嘉定校区学生班车安排的通知](https://jiading.tongji.edu.cn/d4/e4/c5453a382180/page.htm)（原文落款 `2026年9月`，未标注具体日期时刻）。
4. `E-TJ-HOLIDAY-202610-TEACHER`：[关于2026年国庆节期间嘉定校区教师班车安排的通知](https://jiading.tongji.edu.cn/d4/e5/c5453a382181/page.htm)（原文落款 `2026年9月`，未标注具体日期时刻）。
5. `E-SHMETRO-PLANTRIP-202612`：[上海地铁官方路径与票价查询](https://service.shmetro.com/cphc/index.htm)（上海申通地铁集团有限公司，已生效 2026 年 12 月 1 日新票价标准）。
6. `E-SHMETRO-TIMETABLE-202612`：[上海地铁官方车站首末班车](https://service.shmetro.com/czxx/index.htm) 与 [列车运行间隔](https://service.shmetro.com/hcskb/index.htm)（上海申通地铁集团有限公司）。

## 站点名称与 GCJ-02 坐标交接表（供小程序攻略页与地图入口联调）

全部 16 个地点节点已补齐非空位置说明（`address`）与 GCJ-02 经纬度。展示名称改为学生常用称谓，原官方称谓保留在 `official_labels` 中。2026-12-14 修正了地铁 14 号线封浜站、封浜公交站及上海虹桥火车站 3 处坐标偏差，其余节点基于 `2026-12-07` 核查的 OpenStreetMap 实测节点（WGS-84）换算为 GCJ-02；微信真机导航落点由前端调用 `wx.openLocation` 实测复核。

| `place_id` | 展示名称 | 位置说明（`address`） | GCJ-02 经度 | GCJ-02 纬度 | 坐标来源说明 |
| --- | --- | --- | --- | --- | --- |
| `CAMPUS-JD` | 同济大学嘉定校区 | 上海市嘉定区曹安公路4800号 | `121.21416` | `31.286012` | 公开高德 GCJ-02 坐标 |
| `STOP-JD-GUANGLOU` | 广楼南侧（G楼南侧） | 同济大学嘉定校区广楼（G楼）南侧班车候车点 | `121.216022` | `31.284957` | `osm_wgs84_to_gcj02`（OSM 定班车候车点） |
| `STOP-JD-F-SOUTH` | F楼南侧（复楼南侧） | 同济大学嘉定校区复楼（F楼）南侧门外班车候车点 | `121.215702` | `31.28573` | `osm_wgs84_to_gcj02`（OSM 复楼实体中心位，真机复核南侧路边点） |
| `STOP-JD-SOUTH-GATE-EAST` | 嘉定校区正门东侧（曹安公路绿苑路站） | 上海市嘉定区曹安公路4800号，嘉定校区正门（南门）外东侧公交站台 | `121.212307` | `31.281754` | `osm_wgs84_to_gcj02`（OSM 曹安公路绿苑路东侧站台） |
| `STOP-SP-CHIFENG200` | 四平校区西南门（赤峰路200号停车场） | 上海市杨浦区赤峰路200号，同济大学四平路校区西南门内停车场 | `121.497161` | `31.28209` | `osm_wgs84_to_gcj02`（OSM 四平校区班车候车点） |
| `STOP-SP-GUOKANG` | 四平校区北门外（国康路四平路站） | 上海市杨浦区国康路近四平路路口，同济大学四平路校区北门外公交站 | `121.502835` | `31.286524` | `osm_wgs84_to_gcj02`（OSM 国康路四平路站台） |
| `CAMPUS-SP` | 同济大学四平路校区 | 上海市杨浦区四平路1239号 | `121.50225` | `31.282587` | 公开高德 GCJ-02 坐标 |
| `STOP-JD-JIA3-B7` | 友园7号楼旁（嘉三路） | 同济大学嘉定校区嘉三路，近友园7号楼入口处 | `121.217726` | `31.285303` | `osm_wgs84_to_gcj02`（OSM 嘉定校区7号楼短驳车候车点） |
| `STOP-JD-ANXIE822` | 上海汽车城站旁公交站（曹安公路安谐路） | 上海市嘉定区曹安公路安谐路，822路公交站台（靠地铁11号线上海汽车城站一侧） | `121.181259` | `31.286742` | `osm_wgs84_to_gcj02`（OSM 曹安公路安谐路站台，真机复核南侧站台） |
| `METRO-SH-AUTOCITY` | 地铁上海汽车城站（11号线） | 上海市嘉定区曹安公路南侧（安悦路与安谐路之间，近1/4号口） | `121.180712` | `31.285434` | `osm_wgs84_to_gcj02`（OSM 地铁上海汽车城站） |
| `METRO-JIANGSULU` | 地铁江苏路站（11号线换乘2号线） | 上海市长宁区江苏路与愚园路交叉口（11号线与2号线站内换乘） | `121.430882` | `31.219688` | `osm_wgs84_to_gcj02`（OSM 地铁江苏路站） |
| `STOP-FENGBANG-BUS` | 封浜公交站（近14号线封浜站5号口） | 上海市嘉定区翔封路，地铁14号线封浜站5号口对面公交站 | `121.295175` | `31.269075` | `amap_gcj02_ref`（2026-12-14 修正原国铁误配，真机复核站牌落点） |
| `METRO-FENGBANG` | 地铁封浜站（14号线） | 上海市嘉定区曹安公路与封杨路、翔封路交叉口（14号线终点站，近5号口） | `121.294227` | `31.267884` | `wgs84_to_gcj02`（2026-12-14 按14号线封浜站坐标修正） |
| `METRO-JINGANSI` | 地铁静安寺站（14号线换乘2号线） | 上海市静安区南京西路与华山路交叉口（14号线与2号线站内换乘） | `121.446748` | `31.22342` | `osm_wgs84_to_gcj02`（OSM 地铁静安寺站） |
| `METRO-HONGQIAO-RAIL` | 地铁虹桥火车站（2号线） | 上海市闵行区申贵路1500号，上海虹桥站地下一层地铁2号线站厅 | `121.31824` | `31.194027` | `osm_wgs84_to_gcj02`（OSM 地铁虹桥火车站） |
| `HUB-HQ-RAIL` | 上海虹桥火车站 | 上海市闵行区申贵路1500号 | `121.320081` | `31.193964` | `amap_gcj02`（2026-12-14 修正高德 GCJ-02 坐标） |

## 与选课查询、后台改班次及预期结果包的串联

- **选课查询与预期结果复算**：详见 [data/expected/README.md](expected/README.md)，完整覆盖 [cross-campus/courses.json](../../timetable-mapping/samples/cross-campus/courses.json)（`200301 → 102031`）跨校区查询、最晚到达受阻诊断与 `run_trial` 确认、不同身份费用排序与访客身份筛选、后台发布 `V-JD-SP-SHUTTLE-1 → V-JD-SP-SHUTTLE-2` 版本切换以及 AI 解释事实核对基准。
