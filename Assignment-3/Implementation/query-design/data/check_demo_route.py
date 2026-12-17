"""只读离线核验 demo-route.json（嘉定→四平主线与嘉定→虹桥火车站补充线）班次、运行日历、选课串联及版本更新。"""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys

DATA_DIR = Path(__file__).resolve().parent
QUERY_DESIGN_DIR = DATA_DIR.parent
IMPL_DIR = QUERY_DESIGN_DIR.parent

if str(QUERY_DESIGN_DIR) not in sys.path:
    sys.path.insert(0, str(QUERY_DESIGN_DIR))

from run_query import _guide_snapshot, load_plan_data, run_query, run_timetable  # noqa: E402


def load_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def check(checks, name, actual, expected):
    if actual != expected:
        raise AssertionError(f'{name}: {actual!r} != {expected!r}')
    checks.append(name)


def make_jd_request(query_id, destination, departure_at, *, departure_mode='fixed',
                    latest_arrival_at=None, identity_category='student',
                    luggage=None, preferences=None):
    cond = dict(
        origin=dict(
            place_id='CAMPUS-JD',
            name='同济大学嘉定校区',
            longitude=121.21416,
            latitude=31.286012,
            coordinate_system='GCJ-02',
            selection_source='manual',
        ),
        destination=destination,
        departure_at=departure_at,
        departure_mode=departure_mode,
        timezone='Asia/Shanghai',
        identity_category=identity_category,
        luggage=luggage,
        preferences=list(preferences if preferences is not None else ['duration_s']),
    )
    if latest_arrival_at is not None:
        cond['latest_arrival_at'] = latest_arrival_at
    return dict(query_id=query_id, request_revision=1, conditions=cond)


def make_jd_sp_request(query_id, departure_at, *, departure_mode='fixed', latest_arrival_at=None,
                       identity_category='student', preferences=None):
    dest_sp = dict(
        place_id='CAMPUS-SP',
        name='同济大学四平路校区',
        longitude=121.50225,
        latitude=31.282587,
        coordinate_system='GCJ-02',
        selection_source='manual',
    )
    return make_jd_request(
        query_id,
        dest_sp,
        departure_at,
        departure_mode=departure_mode,
        latest_arrival_at=latest_arrival_at,
        identity_category=identity_category,
        preferences=preferences,
    )


def make_jd_hq_request(query_id, departure_at, *, departure_mode='fixed', latest_arrival_at=None,
                       identity_category='student', luggage='行李箱', preferences=None):
    dest_hq = dict(
        place_id='HUB-HQ-RAIL',
        name='上海虹桥火车站',
        longitude=121.320081,
        latitude=31.193964,
        coordinate_system='GCJ-02',
        selection_source='manual',
    )
    return make_jd_request(
        query_id,
        dest_hq,
        departure_at,
        departure_mode=departure_mode,
        latest_arrival_at=latest_arrival_at,
        identity_category=identity_category,
        luggage=luggage,
        preferences=preferences,
    )


def main():
    checks = []
    demo_path = DATA_DIR / 'demo-route.json'
    demo = load_plan_data(demo_path)

    # 1. 核对七条方案（嘉定→四平 4 条 + 嘉定→虹桥火车站 3 条）、官方发车时刻数量及来源链接完整性
    plans_by_id = {p['plan_id']: p for p in demo['plans']}
    check(checks, '收录主线 4 条与补充线 3 条共 7 条方案', list(plans_by_id.keys()),
          ['P-JD-SP-SHUTTLE', 'P-JD-SP-TEACHER', 'P-JD-SP-BEIAN',
           'P-JD-HQ-L11-METRO', 'P-JD-HQ-DZ1-METRO', 'P-JD-SP-CJDL-METRO', 'P-JD-HQ-CJDL-METRO'])
    check(checks, '定班车官方发车时刻核对',
          [t['departure_time_official'] for t in plans_by_id['P-JD-SP-SHUTTLE']['legs'][0]['trips']],
          ['06:30', '12:15', '16:30'])
    check(checks, '教师班车官方发车时刻核对（工作日 12 班 + 双休日 1 班）',
          [(t['trip_id'], t['departure_time_official']) for t in plans_by_id['P-JD-SP-TEACHER']['legs'][0]['trips']],
          [
              ('JD-SP-JS-0620', '06:20'),
              ('JD-SP-JS-0700', '07:00'),
              ('JD-SP-JS-0800', '08:00'),
              ('JD-SP-JS-1000', '10:00'),
              ('JD-SP-JS-1215', '12:15'),
              ('JD-SP-JS-1400', '14:00'),
              ('JD-SP-JS-1530', '15:30'),
              ('JD-SP-JS-1630-WD', '16:30'),
              ('JD-SP-JS-1630-WE', '16:30'),
              ('JD-SP-JS-1720', '17:20'),
              ('JD-SP-JS-1935', '19:35'),
              ('JD-SP-JS-2025', '20:25'),
              ('JD-SP-JS-2120', '21:20'),
          ])
    check(checks, '北安跨线官方发车时刻核对（15 班）',
          [t['departure_time_official'] for t in plans_by_id['P-JD-SP-BEIAN']['legs'][0]['trips']],
          ['06:00', '07:00', '08:00', '09:00', '10:10', '11:20', '12:30', '13:30',
           '14:30', '15:30', '16:30', '17:40', '18:50', '19:50', '20:50'])
    check(checks, '11号线短驳车官方发车时刻核对（29 班含周五增开 16:00）',
          [t['departure_time_official'] for t in plans_by_id['P-JD-HQ-L11-METRO']['legs'][0]['trips']],
          ['06:25', '06:40', '06:55', '07:10', '07:30', '07:50', '08:20', '08:55',
           '09:30', '10:10', '10:45', '11:45', '12:20', '12:55', '13:30', '14:05',
           '14:40', '15:15', '16:00', '16:40', '17:35', '18:15', '18:45', '19:15',
           '19:45', '20:15', '20:45', '21:15', '21:45'])
    check(checks, '嘉定DZ1线官方发车时刻核对（6 班）',
          [t['departure_time_official'] for t in plans_by_id['P-JD-HQ-DZ1-METRO']['legs'][0]['trips']],
          ['06:50', '08:10', '09:50', '16:10', '17:35', '19:10'])

    source_ids = {s['evidence_id'] for s in demo['sources']}
    check(checks, '官方来源均为同济、上海市政府或上海地铁 HTTPS 链接，开放地图数据来自 OpenStreetMap',
          all(s['reference'].startswith(('https://www.openstreetmap.org/',) if s['kind'] == 'open_map_data' else
                                        ('https://jiading.tongji.edu.cn/', 'https://www.tongji.edu.cn/',
                                         'https://www.shanghai.gov.cn/', 'https://service.shmetro.com/'))
              and s['kind'] in ('official_web', 'open_map_data')
              for s in demo['sources']),
          True)
    for plan in demo['plans']:
        check(checks, f'{plan["plan_id"]} 来源引用均存在于 sources',
              bool(plan['source_refs']) and set(plan['source_refs']) <= source_ids,
              True)

    # 1.5 核对全部 20 个站点坐标与方案步行/乘车路段地点引用完整性
    places_by_id = {}
    for place in demo['places']:
        pid = place['place_id']
        if pid in places_by_id:
            raise AssertionError(f'重复地点标识: {pid}')
        places_by_id[pid] = place
    check(checks, '收录 20 个地点节点（3 个校区/枢纽级 + 17 个具体上下车点、出校门与地铁站）',
          len(demo['places']), 20)
    coords_valid = all(
        place.get('coordinate_system') == 'GCJ-02'
        and isinstance(place.get('longitude'), (int, float))
        and not isinstance(place.get('longitude'), bool)
        and isinstance(place.get('latitude'), (int, float))
        and not isinstance(place.get('latitude'), bool)
        and 121.1 <= place['longitude'] <= 121.6
        and 31.1 <= place['latitude'] <= 31.4
        for place in demo['places']
    )
    check(checks, '全部 20 个地点节点具备有效上海范围 GCJ-02 经纬度', coords_valid, True)
    check(checks, '全部 20 个地点节点具备非空位置说明 address',
          all(isinstance(place.get('address'), str) and bool(place['address'].strip()) for place in demo['places']),
          True)
    check(checks, '常用站点名称与原官方称谓 official_labels 核对',
          {
              'STOP-JD-JIA3-B7': (places_by_id['STOP-JD-JIA3-B7']['name'], places_by_id['STOP-JD-JIA3-B7']['official_labels']),
              'STOP-JD-F-SOUTH': (places_by_id['STOP-JD-F-SOUTH']['name'], places_by_id['STOP-JD-F-SOUTH']['official_labels']),
              'STOP-SP-CHIFENG200': (places_by_id['STOP-SP-CHIFENG200']['name'], places_by_id['STOP-SP-CHIFENG200']['official_labels']),
          },
          {
              'STOP-JD-JIA3-B7': ('友园7号楼旁（嘉三路）', ['嘉三路近七号楼入口处']),
              'STOP-JD-F-SOUTH': ('F楼南侧（复楼南侧）', ['F楼南侧']),
              'STOP-SP-CHIFENG200': ('四平校区西南门（赤峰路200号停车场）', ['赤峰路200号停车场', '四平校区西南门停车场']),
          })
    check(checks, '已修正 14号线封浜站、封浜公交站与上海虹桥火车站 GCJ-02 坐标',
          [
              121.290 <= places_by_id['METRO-FENGBANG']['longitude'] <= 121.298,
              31.265 <= places_by_id['METRO-FENGBANG']['latitude'] <= 31.272,
              121.290 <= places_by_id['STOP-FENGBANG-BUS']['longitude'] <= 121.298,
              31.265 <= places_by_id['STOP-FENGBANG-BUS']['latitude'] <= 31.272,
              [places_by_id['HUB-HQ-RAIL']['longitude'], places_by_id['HUB-HQ-RAIL']['latitude']],
          ],
          [True, True, True, True, [121.320081, 31.193964]])
    referenced_place_ids = {
        endpoint
        for plan in demo['plans']
        for seg in plan['walks'] + plan['legs']
        for endpoint in (seg['from'], seg['to'])
    }
    check(checks, '全部方案步行与乘车段起终点均存在于 places',
          referenced_place_ids <= set(places_by_id), True)

    # 1.6 昌吉东路方案：北门与出入口坐标、上海地铁公布坐标、站序、首末班车、票价与步行依据
    north_gate = places_by_id['STOP-JD-NORTH-GATE']
    cjdl = places_by_id['METRO-CHANGJIDONGLU']
    cjdl_entrances = {e['entrance_id']: e for e in cjdl['entrances']}
    check(checks, '嘉定校区北门与昌吉东路站坐标（OSM 换算与上海地铁公布高德坐标）',
          [[north_gate['longitude'], north_gate['latitude'], north_gate['coordinate_basis']],
           [cjdl['longitude'], cjdl['latitude'], cjdl['coordinate_basis'], cjdl['shmetro_station_id']]],
          [[121.217688, 31.291064, 'osm_wgs84_to_gcj02'],
           [121.200384, 31.293581, 'shmetro_official_gcj02', '1119']])
    check(checks, '昌吉东路站 1号口昌吉东路、2号口雅丹路坐标，北门步行取1号口',
          {k: (e['name'], e['street'], e['longitude'], e['latitude'], e.get('recommended_from'))
           for k, e in cjdl_entrances.items()},
          {'1': ('1号出入口', '昌吉东路', 121.200946, 31.294229, 'STOP-JD-NORTH-GATE'),
           '2': ('2号出入口', '雅丹路', 121.200035, 31.293745, None)})
    check(checks, '昌吉东路两个出入口距车站坐标均在 120 米内',
          all(abs(e['longitude'] - cjdl['longitude']) < 0.0012 and abs(e['latitude'] - cjdl['latitude']) < 0.0011
              for e in cjdl['entrances']), True)
    check(checks, '交通大学、同济大学两站取上海地铁公布的高德坐标',
          [(places_by_id[pid]['shmetro_station_id'], places_by_id[pid]['longitude'], places_by_id[pid]['latitude'])
           for pid in ('METRO-JIAOTONGDAXUE', 'METRO-TONGJIDAXUE')],
          [('1148/1050', 121.434564, 31.202204), ('1062', 121.506479, 31.282562)])
    cjdl_sp = plans_by_id['P-JD-SP-CJDL-METRO']
    cjdl_hq = plans_by_id['P-JD-HQ-CJDL-METRO']
    check(checks, '昌吉东路方案均经北门步行至昌吉东路站（OSM 2636 米，取整 34 分钟）',
          [(p['walks'][0]['from'], p['walks'][0]['to'], p['walks'][0]['via'], p['walks'][0]['distance_m'],
            p['walks'][0]['duration_s'], p['walks'][0]['walk_basis']) for p in (cjdl_sp, cjdl_hq)],
          [('CAMPUS-JD', 'METRO-CHANGJIDONGLU', ['STOP-JD-NORTH-GATE'], 2636, 2040, 'osm_foot_route_estimate')] * 2)
    check(checks, '昌吉东路方案不限身份、无需预约、一票通乘 10 元',
          [(p['eligibility_state'], p['reservation_state'], [(f['covered_leg_ids'], f['amount_fen']) for f in p['fare_components']])
           for p in (cjdl_sp, cjdl_hq)],
          [('unrestricted', 'not_required', [(['LEG-JD-SP-CJDL-M11', 'LEG-JD-SP-M10-FROM-JTDX'], 1000)]),
           ('unrestricted', 'not_required', [(['LEG-JD-HQ-CJDL-M11', 'LEG-JD-HQ-CJDL-M2-FROM-JSL'], 1000)])])
    check(checks, '昌吉东路方案各段官方行车耗时、首末班车与站内换乘耗时',
          [[(l['leg_id'], l['official_ride_duration_s'], l['official_first_train'], l['official_last_train'])
            for l in p['legs']] + [p['walks'][1]['duration_s']] for p in (cjdl_sp, cjdl_hq)],
          [[('LEG-JD-SP-CJDL-M11', 2820, '05:40', '22:14'), ('LEG-JD-SP-M10-FROM-JTDX', 1620, '05:45', '22:50'), 240],
           [('LEG-JD-HQ-CJDL-M11', 2580, '05:40', '22:14'), ('LEG-JD-HQ-CJDL-M2-FROM-JSL', 1320, '05:44', '23:38'), 420]])
    m11_shift = {w['window_id'].split('-', 1)[1]: (w['first_departure_s'], w['last_departure_s'], w['headway_s'])
                 for w in plans_by_id['P-JD-HQ-L11-METRO']['legs'][1]['trip_windows']}
    check(checks, '11号线昌吉东路班次与上海汽车城同一列车顺延 3 分钟',
          all((w['first_departure_s'] - 180, w['last_departure_s'] - 180, w['headway_s'])
              == m11_shift[w['window_id'].split('-', 3)[3]]
              for p in (cjdl_sp, cjdl_hq) for w in p['legs'][0]['trip_windows']), True)

    # 2. 工作日（周五 2026-12-04）课间跨校区查询：09:40 最早离开、14:00 前到达
    req_fri = make_jd_sp_request(
        'Q-DEMO-FRI-DUR',
        '2026-12-04T09:40:00+08:00',
        departure_mode='earliest',
        latest_arrival_at='2026-12-04T14:00:00+08:00',
        preferences=['duration_s'],
    )
    res_fri = run_query(req_fri, demo)
    by_plan = {c['plan_id']: c for c in res_fri['candidate_outcomes']}
    check(checks, '周五 09:40→14:00 四条方案均适用',
          [res_fri['overall_state'], res_fri['coverage_complete'],
           {k: v['state'] for k, v in by_plan.items()}],
          ['results', True, {'P-JD-SP-SHUTTLE': 'applicable', 'P-JD-SP-TEACHER': 'applicable', 'P-JD-SP-BEIAN': 'applicable',
                             'P-JD-SP-CJDL-METRO': 'applicable'}])
    check(checks, '周五 09:40→14:00 各方案选中班次与到达时刻',
          {k: (v['itinerary']['selected_trips'], v['itinerary']['arrive_at'], v['itinerary']['duration_s'])
           for k, v in by_plan.items()},
          {
              'P-JD-SP-TEACHER': (['JD-SP-JS-1000'], '2026-12-04T11:00:00+08:00', 4800),
              'P-JD-SP-BEIAN': (['BEIAN-JD-SP-1010'], '2026-12-04T11:31:00+08:00', 6660),
              'P-JD-SP-SHUTTLE': (['JD-SP-DB-1215'], '2026-12-04T13:15:00+08:00', 12900),
              'P-JD-SP-CJDL-METRO': (['M11-CJDL-JTDX-1015', 'M10-JTDX-TJDX-1108'], '2026-12-04T11:42:00+08:00', 7320),
          })
    check(checks, '周五昌吉东路方案：10:14 到站赶 10:15 的11号线，交通大学 11:06 换乘赶 11:08 的10号线',
          [(s['type'], s['start_at'][11:16], s['end_at'][11:16]) for s in by_plan['P-JD-SP-CJDL-METRO']['itinerary']['steps']]
          + [by_plan['P-JD-SP-CJDL-METRO']['itinerary']['transfer_count'],
             by_plan['P-JD-SP-CJDL-METRO']['itinerary']['walk_distance_m']],
          [('walk', '09:40', '10:14'), ('wait', '10:14', '10:15'), ('ride', '10:15', '11:02'),
           ('walk', '11:02', '11:06'), ('wait', '11:06', '11:08'), ('ride', '11:08', '11:35'),
           ('walk', '11:35', '11:42'), 1, 3365])
    check(checks, '周五按耗时排序：教师班车 → 北安跨线 → 昌吉东路地铁 → 定班车',
          res_fri['ranking'],
          dict(preferences_used=['duration_s'],
               ranked=['I-JD-SP-TEACHER-1', 'I-JD-SP-BEIAN-1', 'I-JD-SP-CJDL-METRO-1', 'I-JD-SP-SHUTTLE-1'],
               unranked=[]))

    # 3. 北安跨线 2 元排第一，两条校车同价时按耗时排序。
    req_fare = make_jd_sp_request(
        'Q-DEMO-FRI-FARE',
        '2026-12-04T09:40:00+08:00',
        departure_mode='earliest',
        latest_arrival_at='2026-12-04T14:00:00+08:00',
        preferences=['total_fare_fen'],
    )
    res_fare = run_query(req_fare, demo)
    fare_by_plan = {c['plan_id']: c['itinerary'] for c in res_fare['candidate_outcomes']}
    check(checks, '按费用排序：北安跨线 2 元排第一，同为 5 元的校车中教师班车更快，地铁 10 元排最后',
          [res_fare['ranking'], fare_by_plan['P-JD-SP-BEIAN']['total_fare_fen'],
           fare_by_plan['P-JD-SP-BEIAN']['fare_complete']],
          [dict(preferences_used=['total_fare_fen'],
                ranked=['I-JD-SP-BEIAN-1', 'I-JD-SP-TEACHER-1', 'I-JD-SP-SHUTTLE-1', 'I-JD-SP-CJDL-METRO-1'],
                tie_breaker='duration_s',
                unranked=[]),
           200, True])

    # 3.5 注入单条票价缺项回归：任一方案票价未知时仍应归入 unranked 且不得以 0 元参与比价
    demo_unknown_beian = deepcopy(demo)
    beian_plan_u = next(p for p in demo_unknown_beian['plans'] if p['plan_id'] == 'P-JD-SP-BEIAN')
    beian_plan_u['fare_components'][0].update(state='unknown', amount_fen=None)
    res_unknown_fare = run_query(req_fare, demo_unknown_beian)
    beian_u_it = next(c for c in res_unknown_fare['candidate_outcomes'] if c['plan_id'] == 'P-JD-SP-BEIAN')['itinerary']
    check(checks, '注入未知票价回归：缺项方案归入 unranked 且 total_fare_fen=None',
          [res_unknown_fare['ranking'], beian_u_it['total_fare_fen'], beian_u_it['fare_complete']],
          [dict(preferences_used=['total_fare_fen'],
                ranked=['I-JD-SP-TEACHER-1', 'I-JD-SP-SHUTTLE-1', 'I-JD-SP-CJDL-METRO-1'], tie_breaker='duration_s',
                unranked=['I-JD-SP-BEIAN-1']),
           None, False])

    # 4. 同一份公开资料切换身份，核对计费明细、攻略预约及试算依据。
    req_staff = deepcopy(req_fare)
    req_staff['query_id'] = 'Q-DEMO-STAFF'
    req_staff['conditions']['identity_category'] = 'staff'
    for request, fare, channel in [(req_staff, 200, None), (req_fare, 500, '微信「同济大学移动门户」小程序「班车预约」')]:
        result = run_query(request, demo)
        identity = result['conditions']['identity_category']
        itineraries = {c['plan_id']: c['itinerary'] for c in result['candidate_outcomes']}
        check(checks, f'{identity} 两条校车的分项、小计和总价按本次身份计费',
              [(it['fare_components'][0]['amount_fen'], it['known_fare_subtotal_fen'], it['total_fare_fen'])
               for it in (itineraries['P-JD-SP-SHUTTLE'], itineraries['P-JD-SP-TEACHER'])],
              [(fare, fare, fare)] * 2)
        check(checks, f'{identity} 北安跨线总价为 200 分且参与费用排序',
              [itineraries['P-JD-SP-BEIAN']['total_fare_fen'], itineraries['P-JD-SP-BEIAN']['fare_complete'],
               result['ranking']],
              [200, True, dict(res_fare['ranking'], ranked=[
                  'I-JD-SP-TEACHER-1', 'I-JD-SP-BEIAN-1', 'I-JD-SP-SHUTTLE-1', 'I-JD-SP-CJDL-METRO-1'
              ]) if identity == 'staff' else res_fare['ranking']])
        guide = _guide_snapshot(result, demo)['I-JD-SP-TEACHER-1'][0]
        reservation = guide['reservation']
        check(checks, f'{identity} 教师班车上车点、方向、路线说明及预约提示与身份一致',
              [guide['boarding_point']['name'], bool(guide['boarding_point']['address']),
               guide['direction'], guide['route_note'],
               reservation['status'], reservation['channel'], bool(reservation['deadline_rule']),
               reservation.get('standby_note'), '仍有余座方可上车' in (reservation['deadline_rule'] or '')],
              ['F楼南侧（复楼南侧）', True, '往四平路校区', '中环直达',
               'required' if channel else 'not_required', channel, bool(channel),
               '未预约的学生可现场排队，临发车时仍有余座方可上车。' if channel else None, bool(channel)])
    blocked = run_query(make_jd_sp_request(
        'Q-DEMO-STAFF-TRIAL', '2026-12-04T12:25:00+08:00', identity_category='staff',
        latest_arrival_at='2026-12-04T13:45:00+08:00'), demo)
    check(checks, '教职工提前出发的试算行程沿用本人票价',
          {c['plan_id']: c['diagnosis']['trial_adjustment']['verification']['itinerary']['total_fare_fen']
           for c in blocked['candidate_outcomes']},
          {'P-JD-SP-SHUTTLE': 200, 'P-JD-SP-TEACHER': 200, 'P-JD-SP-BEIAN': 200, 'P-JD-SP-CJDL-METRO': 1000})

    # 只破坏教师班车的资料，其他方案仍应可查。
    base_fare = plans_by_id['P-JD-SP-TEACHER']['fare_components'][0]
    for label, change in [
        ('免预约名单格式错误', {'reservation_exempt_identities': 'staff'}),
        ('身份票价表格式错误', {'fare_components': [dict(base_fare, amount_fen_by_identity=200)]}),
        ('身份票价不是整数金额', {'fare_components': [dict(base_fare, amount_fen_by_identity={'staff': True})]}),
    ]:
        invalid = deepcopy(demo)
        teacher = next(p for p in invalid['plans'] if p['plan_id'] == 'P-JD-SP-TEACHER')
        teacher.update(change)
        partial = run_query(req_staff, invalid)
        check(checks, label, [partial['overall_state'], partial['coverage_complete'],
              {c['plan_id']: c['state'] for c in partial['candidate_outcomes']}],
              ['results', False, {'P-JD-SP-TEACHER': 'data_insufficient', 'P-JD-SP-SHUTTLE': 'applicable',
                                  'P-JD-SP-BEIAN': 'applicable', 'P-JD-SP-CJDL-METRO': 'applicable'}])

    req_visitor = make_jd_sp_request('Q-DEMO-VISITOR', '2026-12-04T09:40:00+08:00', identity_category='visitor')
    res_visitor = run_query(req_visitor, demo)
    check(checks, 'visitor 身份仅北安跨线与昌吉东路地铁适用',
          [{c['plan_id']: c['state'] for c in res_visitor['candidate_outcomes']}, res_visitor['ranking']['ranked']],
          [{'P-JD-SP-SHUTTLE': 'ineligible', 'P-JD-SP-TEACHER': 'ineligible', 'P-JD-SP-BEIAN': 'applicable',
            'P-JD-SP-CJDL-METRO': 'applicable'},
           ['I-JD-SP-BEIAN-1', 'I-JD-SP-CJDL-METRO-1']])

    # 5. 周六（2026-12-05）15:50 出发：定班车无 16:30 班次，教师班车走周六内环 16:30，北安跨线 16:30
    req_sat = make_jd_sp_request('Q-DEMO-SAT', '2026-12-05T15:50:00+08:00')
    res_sat = run_query(req_sat, demo)
    sat_by_plan = {c['plan_id']: c for c in res_sat['candidate_outcomes']}
    check(checks, '周六 15:50 定班车已无班次，教师班车匹配周末内环 16:30',
          [
              sat_by_plan['P-JD-SP-SHUTTLE']['state'],
              sat_by_plan['P-JD-SP-TEACHER']['itinerary']['selected_trips'],
              sat_by_plan['P-JD-SP-TEACHER']['itinerary']['arrive_at'],
              sat_by_plan['P-JD-SP-BEIAN']['itinerary']['selected_trips'],
          ],
          ['ineligible', ['JD-SP-JS-1630-WE'], '2026-12-05T17:40:00+08:00', ['BEIAN-JD-SP-1630']])

    # 6. 国庆节（2026-10-01 周四）与调休上课日（2026-10-10 周六）官方例外验证
    res_nat = run_query(make_jd_sp_request('Q-DEMO-NAT', '2026-10-01T15:50:00+08:00'), demo)
    nat_by_plan = {c['plan_id']: c for c in res_nat['candidate_outcomes']}
    check(checks, '国庆 10月1日（周四）定班车停开 16:30，教师班车按周日表仅开 16:30 内环',
          [nat_by_plan['P-JD-SP-SHUTTLE']['state'], nat_by_plan['P-JD-SP-TEACHER']['itinerary']['selected_trips']],
          ['ineligible', ['JD-SP-JS-1630-WE']])

    res_makeup = run_query(make_jd_sp_request('Q-DEMO-MAKEUP', '2026-10-10T15:50:00+08:00'), demo)
    mk_by_plan = {c['plan_id']: c for c in res_makeup['candidate_outcomes']}
    check(checks, '调休补课 10月10日（周六）按工作日表：定班车 16:30 与教师班车中环 16:30 均运行',
          [mk_by_plan['P-JD-SP-SHUTTLE']['itinerary']['selected_trips'],
           mk_by_plan['P-JD-SP-TEACHER']['itinerary']['selected_trips']],
          [['JD-SP-DB-1630'], ['JD-SP-JS-1630-WD']])

    for label, sample, stops in [
        ('调休工作日', res_makeup, []),
        ('周末', res_sat, ['曹杨八村', '三汽公司']),
        ('国庆假日', res_nat, ['曹杨八村', '三汽公司']),
    ]:
        ride = _guide_snapshot(sample, demo)['I-JD-SP-TEACHER-1'][0]
        check(checks, f'{label} 16:30 教师班车按实际选中班次展示停靠点',
              ride['intermediate_stops'], stops)

    # 7. 串联：timetable-mapping 同日跨校区课次样例 (200301 → 102031) → demo-route.json 查询
    tt_courses = load_json(IMPL_DIR / 'timetable-mapping/samples/cross-campus/courses.json')
    tt_out = run_timetable(dict(
        action='between',
        after_date=tt_courses['after_date'],
        previous_course=tt_courses['raw_courses'][0],
        target_course=tt_courses['raw_courses'][1],
        academic_calendar=tt_courses['academic_calendar'],
        campus_period_clock=tt_courses['campus_period_clock'],
        known_conditions=dict(timezone='Asia/Shanghai', identity_category='student', preferences=['duration_s']),
    ))
    check(checks, '选两门跨校区课返回 query_ready', tt_out['state'], 'query_ready')
    fc = tt_out['form_conditions']
    orig_default = demo['campus_default_places'][fc['origin']['campus_code']]
    dest_default = demo['campus_default_places'][fc['destination']['campus_code']]
    chained_req = dict(
        query_id='Q-CHAIN-TT-TO-DEMO',
        request_revision=1,
        conditions=dict(
            origin=dict(place_id=orig_default['place_id'], name=orig_default['name'],
                        longitude=orig_default['longitude'], latitude=orig_default['latitude'],
                        coordinate_system=orig_default['coordinate_system'], selection_source='manual'),
            destination=dict(place_id=dest_default['place_id'], name=dest_default['name'],
                             longitude=dest_default['longitude'], latitude=dest_default['latitude'],
                             coordinate_system=dest_default['coordinate_system'], selection_source='manual'),
            departure_mode=fc['departure_mode'],
            departure_at=fc['departure_at'],
            latest_arrival_at=fc['latest_arrival_at'],
            timezone=fc['timezone'],
            identity_category=fc['identity_category'],
            luggage=None,
            preferences=fc['preferences'],
        ),
    )
    chained_res = run_query(chained_req, demo)
    check(checks, '选课生成条件直连 demo-route.json 查出 4 条适用方案（2026-11-06 09:40→14:00）',
          [chained_res['overall_state'], chained_res['ranking']['ranked']],
          ['results', ['I-JD-SP-TEACHER-1', 'I-JD-SP-BEIAN-1', 'I-JD-SP-CJDL-METRO-1', 'I-JD-SP-SHUTTLE-1']])

    # 8. 串联：后台更新定班车 16:30 → 16:40 发布新版 V-JD-SP-SHUTTLE-2 前后对比
    req_1626 = make_jd_sp_request('Q-DEMO-PUB-CHECK', '2026-12-04T16:26:00+08:00')
    res_v1 = run_query(req_1626, demo)
    v1_shuttle = next(c for c in res_v1['candidate_outcomes'] if c['plan_id'] == 'P-JD-SP-SHUTTLE')
    check(checks, '发布前 V1（16:30 班次）：16:26 出发步行 6 分钟赶不上定班车',
          [v1_shuttle['version_id'], v1_shuttle['state']],
          ['V-JD-SP-SHUTTLE-1', 'ineligible'])

    demo_v2 = deepcopy(demo)
    shuttle_v2 = next(p for p in demo_v2['plans'] if p['plan_id'] == 'P-JD-SP-SHUTTLE')
    shuttle_v2['version_id'] = 'V-JD-SP-SHUTTLE-2'
    shuttle_v2['itinerary_id'] = 'I-JD-SP-SHUTTLE-2'
    shuttle_v2['legs'][0]['trips'][2].update(
        trip_id='JD-SP-DB-1640',
        departure_time_official='16:40',
        departure_offset_s=60000,
        arrival_offset_s=63300,
    )
    res_v2 = run_query(req_1626, demo_v2)
    v2_shuttle = next(c for c in res_v2['candidate_outcomes'] if c['plan_id'] == 'P-JD-SP-SHUTTLE')
    check(checks, '发布后 V2（改至 16:40）：新查询读取 V2 并命中 16:40 班次',
          [v2_shuttle['version_id'], v2_shuttle['state'], v2_shuttle['itinerary']['selected_trips'],
           v2_shuttle['itinerary']['arrive_at'], v2_shuttle['itinerary']['feedback_context']['viewed_version_id']],
          ['V-JD-SP-SHUTTLE-2', 'applicable', ['JD-SP-DB-1640'], '2026-12-04T17:40:00+08:00', 'V-JD-SP-SHUTTLE-2'])

    # 9. 补充查询方向：嘉定校区 → 上海虹桥火车站（周五增开、周四对比、费用/步行排序、访客、国庆、受阻试算）
    req_hq_fri = make_jd_hq_request('Q-DEMO-HQ-FRI-DUR', '2026-12-04T15:55:00+08:00', preferences=['duration_s'])
    res_hq_fri = run_query(req_hq_fri, demo)
    hq_fri_by_id = {c['plan_id']: c for c in res_hq_fri['candidate_outcomes']}
    check(checks, '虹桥周五 15:55（耗时优先）命中周五增开 16:00 11号线短驳车排第一',
          [
              res_hq_fri['overall_state'],
              res_hq_fri['ranking']['ranked'],
              hq_fri_by_id['P-JD-HQ-L11-METRO']['itinerary']['selected_trips'],
              hq_fri_by_id['P-JD-HQ-L11-METRO']['itinerary']['arrive_at'],
              hq_fri_by_id['P-JD-HQ-L11-METRO']['itinerary']['transfer_count'],
              hq_fri_by_id['P-JD-HQ-DZ1-METRO']['itinerary']['selected_trips'],
              hq_fri_by_id['P-JD-HQ-DZ1-METRO']['itinerary']['arrive_at'],
          ],
          [
              'results',
              ['I-JD-HQ-L11-METRO-1', 'I-JD-HQ-DZ1-METRO-1', 'I-JD-HQ-CJDL-METRO-1'],
              ['JD-HQ-L11-1600', 'M11-AC-JSL-1624', 'M2-JSL-HQ-1718'],
              '2026-12-04T17:46:00+08:00',
              2,
              ['JD-HQ-DZ1-1610', 'M14-FB-JAS-1640', 'M2-JAS-HQ-1718'],
              '2026-12-04T17:50:00+08:00',
          ])
    check(checks, '虹桥周五 15:55 昌吉东路方案：16:29 到站赶 16:39 的11号线，江苏路换乘 2号线 17:31:30',
          [hq_fri_by_id['P-JD-HQ-CJDL-METRO']['itinerary']['selected_trips'],
           hq_fri_by_id['P-JD-HQ-CJDL-METRO']['itinerary']['arrive_at'],
           hq_fri_by_id['P-JD-HQ-CJDL-METRO']['itinerary']['transfer_count'],
           hq_fri_by_id['P-JD-HQ-CJDL-METRO']['itinerary']['total_fare_fen']],
          [['M11-CJDL-JSL-1639', 'M2-JSL-HQ-173130'], '2026-12-04T17:59:30+08:00', 1, 1000])

    req_hq_fare = make_jd_hq_request('Q-DEMO-HQ-FRI-FARE', '2026-12-04T15:55:00+08:00', preferences=['total_fare_fen'])
    res_hq_fare = run_query(req_hq_fare, demo)
    hq_fare_by_id = {c['plan_id']: c for c in res_hq_fare['candidate_outcomes']}
    check(checks, '虹桥按费用排序：DZ1+14/2号线（2元+8元=10元）与11号线短驳免费+11/2号线（0元+10元=10元）均完整入榜',
          [
              res_hq_fare['ranking']['ranked'],
              res_hq_fare['ranking']['unranked'],
              hq_fare_by_id['P-JD-HQ-DZ1-METRO']['itinerary']['total_fare_fen'],
              hq_fare_by_id['P-JD-HQ-L11-METRO']['itinerary']['fare_components'][0]['amount_fen'],
              hq_fare_by_id['P-JD-HQ-L11-METRO']['itinerary']['known_fare_subtotal_fen'],
              hq_fare_by_id['P-JD-HQ-L11-METRO']['itinerary']['total_fare_fen'],
              hq_fare_by_id['P-JD-HQ-L11-METRO']['itinerary']['fare_complete'],
          ],
          [['I-JD-HQ-L11-METRO-1', 'I-JD-HQ-DZ1-METRO-1', 'I-JD-HQ-CJDL-METRO-1'], [], 1000, 0, 1000, 1000, True])

    req_hq_walk = make_jd_hq_request('Q-DEMO-HQ-FRI-WALK', '2026-12-04T15:55:00+08:00', preferences=['walk_distance_m'])
    res_hq_walk = run_query(req_hq_walk, demo)
    check(checks, '虹桥按步行少排序：静安寺换乘路径（1330m）优于江苏路换乘路径（1380m），步行至昌吉东路（3436m）排最后',
          res_hq_walk['ranking']['ranked'],
          ['I-JD-HQ-DZ1-METRO-1', 'I-JD-HQ-L11-METRO-1', 'I-JD-HQ-CJDL-METRO-1'])

    req_hq_thu = make_jd_hq_request('Q-DEMO-HQ-THU-DUR', '2026-12-03T15:55:00+08:00', preferences=['duration_s'])
    res_hq_thu = run_query(req_hq_thu, demo)
    hq_thu_by_id = {c['plan_id']: c for c in res_hq_thu['candidate_outcomes']}
    check(checks, '虹桥周四 15:55 无周五增开 16:00 短驳车：DZ1线 16:10 更快排第一',
          [
              res_hq_thu['ranking']['ranked'],
              hq_thu_by_id['P-JD-HQ-L11-METRO']['itinerary']['selected_trips'][0],
              hq_thu_by_id['P-JD-HQ-DZ1-METRO']['itinerary']['selected_trips'][0],
          ],
          [['I-JD-HQ-DZ1-METRO-1', 'I-JD-HQ-CJDL-METRO-1', 'I-JD-HQ-L11-METRO-1'], 'JD-HQ-L11-1640', 'JD-HQ-DZ1-1610'])

    req_public = make_jd_hq_request('Q-HQ-PUBLIC', '2026-12-14T09:40:00+08:00', identity_category=None)
    public = run_query(req_public, demo)
    check(checks, '未填身份先查虹桥公共交通，不把校内短驳车判成资格不符',
          [public['overall_state'], public['can_add_identity'], public['ranking']['ranked'],
           [c['plan_id'] for c in public['candidate_outcomes']]],
          ['results', True, ['I-JD-HQ-DZ1-METRO-1', 'I-JD-HQ-CJDL-METRO-1'], ['P-JD-HQ-DZ1-METRO', 'P-JD-HQ-CJDL-METRO']])
    req_limit = make_jd_sp_request('Q-SP-LIMIT', '2026-11-06T09:40:00+08:00',
                                   identity_category=None, latest_arrival_at='2026-11-06T11:05:00+08:00')
    limited = run_query(req_limit, demo)
    check(checks, '公共交通赶不上且校车有身份要求时提示补填，再按原截止时间筛选',
          [limited['overall_state'], limited['field_issues'][0]['field'],
           run_query(dict(req_limit, conditions=dict(req_limit['conditions'], identity_category='student')),
                     demo)['ranking']['ranked']],
          ['needs_input', 'identity_category', ['I-JD-SP-TEACHER-1']])

    req_hq_vis = make_jd_hq_request('Q-DEMO-HQ-VISITOR', '2026-12-04T16:00:00+08:00', identity_category='visitor')
    res_hq_vis = run_query(req_hq_vis, demo)
    hq_vis_by_id = {c['plan_id']: c for c in res_hq_vis['candidate_outcomes']}
    check(checks, '虹桥校外访客查询：11号线短驳车资格不符，嘉定DZ1线+地铁适用',
          [hq_vis_by_id['P-JD-HQ-L11-METRO']['state'], hq_vis_by_id['P-JD-HQ-DZ1-METRO']['state']],
          ['ineligible', 'applicable'])

    req_hq_oct1 = make_jd_hq_request('Q-DEMO-HQ-OCT1', '2026-10-01T06:15:00+08:00')
    res_hq_oct1 = run_query(req_hq_oct1, demo)
    hq_oct1_by_id = {c['plan_id']: c for c in res_hq_oct1['candidate_outcomes']}
    check(checks, '虹桥 2026-10-01 国庆节 06:15：11号线短驳车取消 06:25 按双休首班 06:40，DZ1线 06:50 正常运行',
          [
              hq_oct1_by_id['P-JD-HQ-L11-METRO']['itinerary']['selected_trips'][0],
              hq_oct1_by_id['P-JD-HQ-DZ1-METRO']['itinerary']['selected_trips'][0],
          ],
          ['JD-HQ-L11-0640', 'JD-HQ-DZ1-0650'])

    req_hq_dl = make_jd_hq_request(
        'Q-DEMO-HQ-DEADLINE',
        '2026-12-04T16:00:00+08:00',
        latest_arrival_at='2026-12-04T17:30:00+08:00',
    )
    res_hq_dl = run_query(req_hq_dl, demo)
    hq_dl_by_id = {c['plan_id']: c for c in res_hq_dl['candidate_outcomes']}
    check(checks, '虹桥到达期限受阻返回精确诊断与经试算验证的提前出发建议',
          [
              res_hq_dl['overall_state'],
              hq_dl_by_id['P-JD-HQ-L11-METRO']['diagnosis']['trial_status'],
              hq_dl_by_id['P-JD-HQ-L11-METRO']['diagnosis']['trial_adjustment']['suggested_departure_at'],
              hq_dl_by_id['P-JD-HQ-DZ1-METRO']['diagnosis']['trial_status'],
              hq_dl_by_id['P-JD-HQ-DZ1-METRO']['diagnosis']['trial_adjustment']['suggested_departure_at'],
          ],
          ['no_match', 'verified', '2026-12-04T15:10:00+08:00', 'verified', '2026-12-04T09:45:00+08:00'])

    # 10. 未收录方向与未消歧「虹桥」均返回 out_of_scope
    for label, pid, pname, lng, lat in [
        ('未消歧「虹桥」不匹配虹桥火车站', 'HUB-HQ-AMBIG', '虹桥', 121.320081, 31.193964),
        ('未收录方向（浦东机场）返回 out_of_scope', 'HUB-PVG', '上海浦东国际机场', 121.808603, 31.144344),
    ]:
        req_oos = make_jd_request(
            f'Q-DEMO-OOS-{pid}',
            dict(place_id=pid, name=pname, longitude=lng, latitude=lat,
                 coordinate_system='GCJ-02', selection_source='manual'),
            '2026-12-04T15:55:00+08:00',
        )
        res_oos = run_query(req_oos, demo)
        check(checks, label, [res_oos['overall_state'], res_oos['field_issues'][0]['code']],
              ['out_of_scope', 'outside_coverage'])

    # 11. 子进程 CLI 调用验证（主线与补充线均通过同一 demo-route.json，含 --with-guide / trial 边界）
    for cli_label, cli_req, cli_expected in [
        ('主线（嘉定→四平）', req_fri, res_fri),
        ('补充线（嘉定→虹桥火车站）', req_hq_fri, res_hq_fri),
    ]:
        proc = subprocess.run(
            [sys.executable, '-B', str(QUERY_DESIGN_DIR / 'run_query.py'), '--mode', 'query', '--data', str(demo_path)],
            input=json.dumps(cli_req, ensure_ascii=False).encode('utf-8'),
            capture_output=True,
            check=False,
        )
        check(checks, f'CLI 调用 {cli_label} 退出码 0 且 stderr 空', [proc.returncode, proc.stderr.decode('utf-8')], [0, ''])
        check(checks, f'CLI 返回 {cli_label} 与 run_query 一致', json.loads(proc.stdout.decode('utf-8')), cli_expected)

    hq_dl_proc = subprocess.run(
        [sys.executable, '-B', str(QUERY_DESIGN_DIR / 'run_query.py'),
         '--mode', 'query', '--with-guide', '--data', str(demo_path)],
        input=json.dumps(req_hq_dl, ensure_ascii=False).encode('utf-8'),
        capture_output=True,
        check=False,
    )
    check(checks, 'CLI 虹桥受阻诊断 --with-guide 退出码 0 且 stderr 空',
          [hq_dl_proc.returncode, hq_dl_proc.stderr.decode('utf-8')], [0, ''])
    hq_dl_out = json.loads(hq_dl_proc.stdout.decode('utf-8'))
    check(checks, '虹桥受阻 plan_display.earliest_rides 保留短驳官方发车时刻且地铁段不编造时刻',
          hq_dl_out['plan_display']['P-JD-HQ-L11-METRO']['earliest_rides'],
          [
              {'line_name': '11号线短驳车（上海汽车城）', 'departure': '16:40'},
              {'line_name': '上海地铁11号线', 'departure': None},
              {'line_name': '上海地铁2号线', 'departure': None},
          ])

    hq_guide_proc = subprocess.run(
        [sys.executable, '-B', str(QUERY_DESIGN_DIR / 'run_query.py'),
         '--mode', 'query', '--with-guide', '--data', str(demo_path)],
        input=json.dumps(req_hq_fri, ensure_ascii=False).encode('utf-8'),
        capture_output=True,
        check=False,
    )
    check(checks, 'CLI 虹桥适用方案 --with-guide 退出码 0 且 stderr 空',
          [hq_guide_proc.returncode, hq_guide_proc.stderr.decode('utf-8')], [0, ''])
    hq_guide_out = json.loads(hq_guide_proc.stdout.decode('utf-8'))
    l11_disp = hq_guide_out['plan_display']['P-JD-HQ-L11-METRO']
    for route, segment, stops, note in [
        ('L11', 'L11-SHUTTLE', ['仰望星空', '学校大门口'], '招手即停'),
        ('DZ1', 'DZ1', [], '直达'),
    ]:
        plan = hq_guide_out['plan_display'][f'P-JD-HQ-{route}-METRO']
        detail = plan['leg_details'][f'LEG-JD-HQ-{segment}']
        ride = hq_guide_out['_guide_snapshot'][f'I-JD-HQ-{route}-METRO-1'][0]
        for label, part in [('方案', detail), ('攻略', ride)]:
            check(checks, f'{route} {label}的途中站点及停靠方式',
                  (part['intermediate_stops'], note in part['route_note']), (stops, True))
        check(checks, f'{route} 接驳首段标明固定发车', detail.get('fixed_departure'), True)
    m11_detail = l11_disp['leg_details']['LEG-JD-HQ-M11']
    b7_detail = l11_disp['place_details']['STOP-JD-JIA3-B7']
    check(checks, '虹桥地铁段输出方向、站数及首末班车，间隔展开的车次不标固定发车',
          [m11_detail['direction'], m11_detail['stop_count'], m11_detail['first_train'], m11_detail['last_train'],
           m11_detail.get('fixed_departure')],
          ['往迪士尼方向', 16, '05:37', '22:11', None])
    check(checks, '虹桥 plan_display.place_details 输出站点地址、官方称谓与 GCJ-02 坐标',
          [b7_detail['name'], bool(b7_detail['address']), b7_detail['official_labels'],
           b7_detail['coordinates']['coordinate_system']],
          ['友园7号楼旁（嘉三路）', True, ['嘉三路近七号楼入口处'], 'GCJ-02'])
    m11_guide = hq_guide_out['_guide_snapshot']['I-JD-HQ-L11-METRO-1'][1]
    check(checks, '虹桥 guides 快照输出地铁方向、站数与下车点信息',
          [m11_guide['direction'], m11_guide['stop_count'], m11_guide['alighting_point']['place_id']],
          ['往迪士尼方向', 16, 'METRO-JIANGSULU'])

    # 乘坐站数包含下车站。两段 2 号线共用江苏路以后的站序，只有静安寺上车才把江苏路列为中间站。
    after_jsl = '中山公园 娄山关路 威宁路 北新泾 淞虹路 虹桥2号航站楼'.split()
    metro_segments = [
        ('L11', 1, 'M11', ('昌吉东路 上海赛车场 嘉定新城 马陆 陈翔公路 南翔 桃浦新村 武威路 '
                           '祁连山路 李子园 上海西站 真如 枫桥路 曹杨路 隆德路').split()),
        ('L11', 2, 'M2-FROM-JSL', after_jsl),
        ('DZ1', 1, 'M14', '乐秀路 临洮路 嘉怡路 定边路 真新新村 真光路 铜川路 真如 中宁路 曹杨路 武宁路 武定路'.split()),
        ('DZ1', 2, 'M2-FROM-JAS', ['江苏路', *after_jsl]),
        ('CJDL', 0, 'CJDL-M11', ('上海赛车场 嘉定新城 马陆 陈翔公路 南翔 桃浦新村 武威路 '
                                 '祁连山路 李子园 上海西站 真如 枫桥路 曹杨路 隆德路').split()),
        ('CJDL', 1, 'CJDL-M2-FROM-JSL', after_jsl),
    ]
    for route, ride_index, segment, stops in metro_segments:
        plan = hq_guide_out['plan_display'][f'P-JD-HQ-{route}-METRO']
        detail = plan['leg_details'][f'LEG-JD-HQ-{segment}']
        guide = hq_guide_out['_guide_snapshot'][f'I-JD-HQ-{route}-METRO-1'][ride_index]
        for label, ride in [('方案', detail), ('攻略', guide)]:
            check(checks, f'{segment} {label}的乘坐站数与中间站顺序',
                  (ride['stop_count'], ride['intermediate_stops']), (len(stops) + 1, stops))

    sp_guide_proc = subprocess.run(
        [sys.executable, '-B', str(QUERY_DESIGN_DIR / 'run_query.py'),
         '--mode', 'query', '--with-guide', '--data', str(demo_path)],
        input=json.dumps(req_fri, ensure_ascii=False).encode('utf-8'),
        capture_output=True,
        check=False,
    )
    check(checks, 'CLI 主线适用方案 --with-guide 退出码 0 且 stderr 空',
          [sp_guide_proc.returncode, sp_guide_proc.stderr.decode('utf-8')], [0, ''])
    sp_guide_out = json.loads(sp_guide_proc.stdout.decode('utf-8'))
    check(checks, '主线 plan_display.leg_details 输出选中班次 route_note 与中途停靠站',
          [
              sp_guide_out['plan_display']['P-JD-SP-TEACHER']['leg_details']['LEG-JD-SP-TEACHER']['route_note'],
              sp_guide_out['plan_display']['P-JD-SP-SHUTTLE']['leg_details']['LEG-JD-SP-SHUTTLE']['route_note'],
              sp_guide_out['plan_display']['P-JD-SP-BEIAN']['leg_details']['LEG-JD-SP-BEIAN']['intermediate_stops'],
          ],
          ['中环直达', '中途不停靠，直达', ['封浜', '真如西村', '曹杨八村', '曹杨路兰溪路']])
    check(checks, '主线标明定班车、教师班车与北安跨线的固定发车',
          [sp_guide_out['plan_display'][f'P-JD-SP-{route}']['leg_details'][f'LEG-JD-SP-{route}'].get('fixed_departure')
           for route in ('SHUTTLE', 'TEACHER', 'BEIAN')], [True, True, True])
    sp_cjdl = sp_guide_out['plan_display']['P-JD-SP-CJDL-METRO']
    for ride_index, segment, direction, stops in [
        (0, 'CJDL-M11', '往迪士尼方向', ('上海赛车场 嘉定新城 马陆 陈翔公路 南翔 桃浦新村 武威路 祁连山路 '
                                     '李子园 上海西站 真如 枫桥路 曹杨路 隆德路 江苏路').split()),
        (1, 'M10-FROM-JTDX', '往新江湾城/基隆路方向', ('上海图书馆 陕西南路 一大会址·新天地 老西门 豫园 '
                                                '南京东路 天潼路 四川北路 海伦路 邮电新村 四平路').split()),
    ]:
        detail = sp_cjdl['leg_details'][f'LEG-JD-SP-{segment}']
        guide = sp_guide_out['_guide_snapshot']['I-JD-SP-CJDL-METRO-1'][ride_index]
        for label, ride in [('方案', detail), ('攻略', guide)]:
            check(checks, f'四平 {segment} {label}的方向、乘坐站数与中间站顺序',
                  (ride['direction'], ride['stop_count'], ride['intermediate_stops']), (direction, len(stops) + 1, stops))
    cjdl_board = sp_guide_out['_guide_snapshot']['I-JD-SP-CJDL-METRO-1'][0]['boarding_point']
    check(checks, '四平昌吉东路攻略上车点为昌吉东路站并带上海地铁公布坐标',
          [cjdl_board['place_id'], cjdl_board['name'], cjdl_board['coordinates']['longitude'],
           cjdl_board['coordinates']['latitude'], cjdl_board['coordinates']['coordinate_system']],
          ['METRO-CHANGJIDONGLU', '地铁昌吉东路站（11号线）', 121.200384, 31.293581, 'GCJ-02'])

    for ident, expected_res_state in [('staff', 'not_required'), ('student', 'required')]:
        trial_req = dict(
            action='confirm',
            confirmed_at='2026-12-04T12:08:00+08:00',
            target_plan_id='P-JD-SP-TEACHER',
            expected_version_id='V-JD-SP-TEACHER-1',
            suggested_departure_at='2026-12-04T12:10:00+08:00',
            request=make_jd_sp_request(
                f'Q-DEMO-TRIAL-DISPLAY-{ident}',
                '2026-12-04T12:25:00+08:00',
                departure_mode='fixed',
                latest_arrival_at='2026-12-04T13:45:00+08:00',
                identity_category=ident,
            ),
        )
        trial_proc = subprocess.run(
            [sys.executable, '-B', str(QUERY_DESIGN_DIR / 'run_query.py'),
             '--mode', 'trial', '--with-guide', '--data', str(demo_path)],
            input=json.dumps(trial_req, ensure_ascii=False).encode('utf-8'),
            capture_output=True,
            check=False,
        )
        check(checks, f'CLI trial --with-guide ({ident}) 退出码 0 且 stderr 空',
              [trial_proc.returncode, trial_proc.stderr.decode('utf-8')], [0, ''])
        trial_out = json.loads(trial_proc.stdout.decode('utf-8'))
        t_display = trial_out['query_response']['plan_display']['P-JD-SP-TEACHER']
        check(checks, f'CLI trial --with-guide ({ident}) plan_display 保留版本、名称与预约状态',
              [trial_out['applied'], t_display['version_id'], t_display['name'], t_display['reservation_state']],
              [True, 'V-JD-SP-TEACHER-1', '嘉定—四平教师班车', expected_res_state])

    print(f'{len(checks)}/{len(checks)} demo-route checks passed')


if __name__ == '__main__':
    main()
