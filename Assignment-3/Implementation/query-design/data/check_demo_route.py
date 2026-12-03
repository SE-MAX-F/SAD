"""只读离线核验 demo-route.json（嘉定校区 → 四平路校区）班次数据、运行日历、选课串联及版本更新演示。"""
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

from run_query import load_plan_data, run_query, run_timetable  # noqa: E402


def load_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def check(checks, name, actual, expected):
    if actual != expected:
        raise AssertionError(f'{name}: {actual!r} != {expected!r}')
    checks.append(name)


def make_jd_sp_request(query_id, departure_at, *, departure_mode='fixed', latest_arrival_at=None,
                       identity_category='student', preferences=None):
    cond = dict(
        origin=dict(
            place_id='CAMPUS-JD',
            name='同济大学嘉定校区',
            longitude=121.21416,
            latitude=31.286012,
            coordinate_system='GCJ-02',
            selection_source='manual',
        ),
        destination=dict(
            place_id='CAMPUS-SP',
            name='同济大学四平路校区',
            longitude=121.50225,
            latitude=31.282587,
            coordinate_system='GCJ-02',
            selection_source='manual',
        ),
        departure_at=departure_at,
        departure_mode=departure_mode,
        timezone='Asia/Shanghai',
        identity_category=identity_category,
        luggage=None,
        preferences=list(preferences if preferences is not None else ['duration_s']),
    )
    if latest_arrival_at is not None:
        cond['latest_arrival_at'] = latest_arrival_at
    return dict(query_id=query_id, request_revision=1, conditions=cond)


def main():
    checks = []
    demo_path = DATA_DIR / 'demo-route.json'
    demo = load_plan_data(demo_path)

    # 1. 核对三条方案、官方发车时刻数量及来源链接完整性
    plans_by_id = {p['plan_id']: p for p in demo['plans']}
    check(checks, '收录三条嘉定至四平可比较方案', list(plans_by_id.keys()),
          ['P-JD-SP-SHUTTLE', 'P-JD-SP-TEACHER', 'P-JD-SP-BEIAN'])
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

    source_ids = {s['evidence_id'] for s in demo['sources']}
    check(checks, '全部来源均为同济官方 HTTPS 链接',
          all(s['reference'].startswith('https://jiading.tongji.edu.cn/') for s in demo['sources']),
          True)
    for plan in demo['plans']:
        check(checks, f'{plan["plan_id"]} 来源引用均存在于 sources',
              bool(plan['source_refs']) and set(plan['source_refs']) <= source_ids,
              True)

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
    check(checks, '周五 09:40→14:00 三条方案均适用',
          [res_fri['overall_state'], res_fri['coverage_complete'],
           {k: v['state'] for k, v in by_plan.items()}],
          ['results', True, {'P-JD-SP-SHUTTLE': 'applicable', 'P-JD-SP-TEACHER': 'applicable', 'P-JD-SP-BEIAN': 'applicable'}])
    check(checks, '周五 09:40→14:00 各方案选中班次与到达时刻',
          {k: (v['itinerary']['selected_trips'], v['itinerary']['arrive_at'], v['itinerary']['duration_s'])
           for k, v in by_plan.items()},
          {
              'P-JD-SP-TEACHER': (['JD-SP-JS-1000'], '2026-12-04T11:00:00+08:00', 4800),
              'P-JD-SP-BEIAN': (['BEIAN-JD-SP-1010'], '2026-12-04T11:31:00+08:00', 6660),
              'P-JD-SP-SHUTTLE': (['JD-SP-DB-1215'], '2026-12-04T13:15:00+08:00', 12900),
          })
    check(checks, '周五按耗时排序：教师班车 → 北安跨线 → 定班车',
          res_fri['ranking'],
          dict(preferences_used=['duration_s'],
               ranked=['I-JD-SP-TEACHER-1', 'I-JD-SP-BEIAN-1', 'I-JD-SP-SHUTTLE-1'],
               unranked=[]))

    # 3. 按费用排序：北安跨线票价未知自动归入 unranked
    req_fare = make_jd_sp_request(
        'Q-DEMO-FRI-FARE',
        '2026-12-04T09:40:00+08:00',
        departure_mode='earliest',
        latest_arrival_at='2026-12-04T14:00:00+08:00',
        preferences=['total_fare_fen'],
    )
    res_fare = run_query(req_fare, demo)
    check(checks, '按费用排序：校车 5 元进 ranked，票价未知的北安跨线进 unranked',
          res_fare['ranking'],
          dict(preferences_used=['total_fare_fen'],
               ranked=['I-JD-SP-SHUTTLE-1', 'I-JD-SP-TEACHER-1'],
               unranked=['I-JD-SP-BEIAN-1']))

    # 4. 身份切换：校外访客仅北安跨线适用
    req_visitor = make_jd_sp_request('Q-DEMO-VISITOR', '2026-12-04T09:40:00+08:00', identity_category='visitor')
    res_visitor = run_query(req_visitor, demo)
    check(checks, 'visitor 身份仅社会公交北安跨线适用',
          [{c['plan_id']: c['state'] for c in res_visitor['candidate_outcomes']}, res_visitor['ranking']['ranked']],
          [{'P-JD-SP-SHUTTLE': 'ineligible', 'P-JD-SP-TEACHER': 'ineligible', 'P-JD-SP-BEIAN': 'applicable'},
           ['I-JD-SP-BEIAN-1']])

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
    check(checks, '选课生成条件直连 demo-route.json 查出 3 条适用方案（2026-11-06 09:40→14:00）',
          [chained_res['overall_state'], chained_res['ranking']['ranked']],
          ['results', ['I-JD-SP-TEACHER-1', 'I-JD-SP-BEIAN-1', 'I-JD-SP-SHUTTLE-1']])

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

    # 9. 补充方向边界：嘉定 → 虹桥火车站暂不在本文件，返回 out_of_scope
    req_hq = deepcopy(req_fri)
    req_hq['query_id'] = 'Q-DEMO-HQ-SCOPE'
    req_hq['conditions']['destination'] = dict(
        place_id='HONGQIAO-RAILWAY',
        name='上海虹桥火车站',
        longitude=121.320403,
        latitude=31.194041,
        coordinate_system='GCJ-02',
        selection_source='manual',
    )
    res_hq = run_query(req_hq, demo)
    check(checks, '未收录补充方向（嘉定→虹桥火车站）返回 out_of_scope',
          [res_hq['overall_state'], res_hq['field_issues'][0]['code']],
          ['out_of_scope', 'outside_coverage'])

    # 10. 子进程 CLI 调用验证
    proc = subprocess.run(
        [sys.executable, '-B', str(QUERY_DESIGN_DIR / 'run_query.py'), '--mode', 'query', '--data', str(demo_path)],
        input=json.dumps(req_fri, ensure_ascii=False).encode('utf-8'),
        capture_output=True,
        check=False,
    )
    check(checks, 'CLI 调用 demo-route.json 退出码 0 且 stderr 空', [proc.returncode, proc.stderr.decode('utf-8')], [0, ''])
    check(checks, 'CLI 返回与 run_query 一致', json.loads(proc.stdout.decode('utf-8')), res_fri)

    print(f'{len(checks)}/{len(checks)} demo-route checks passed')


if __name__ == '__main__':
    main()
