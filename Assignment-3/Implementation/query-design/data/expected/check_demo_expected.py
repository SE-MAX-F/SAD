"""只读离线核验 query-design/data/expected/ 嘉定→四平主线演示预期结果包；不写入任何文件。"""
from copy import deepcopy
import json
from pathlib import Path
import sys

EXPECTED_DIR = Path(__file__).resolve().parent
DATA_DIR = EXPECTED_DIR.parent
QUERY_DESIGN_DIR = DATA_DIR.parent
IMPL_DIR = QUERY_DESIGN_DIR.parent

if str(QUERY_DESIGN_DIR) not in sys.path:
    sys.path.insert(0, str(QUERY_DESIGN_DIR))

from run_query import load_plan_data, run_query, run_timetable, run_trial  # noqa: E402


def load_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def check(checks, name, actual, expected):
    if actual != expected:
        raise AssertionError(f'{name}: {actual!r} != {expected!r}')
    checks.append(name)


def main():
    checks = []
    demo = load_plan_data(DATA_DIR / 'demo-route.json')
    courses = load_json(IMPL_DIR / 'timetable-mapping/samples/cross-campus/courses.json')

    # 场景 1：选课跨校区正常查询（courses.json → run_timetable → demo-route.json）
    s1 = load_json(EXPECTED_DIR / '01-timetable-cross-campus.json')
    tt_req = s1['timetable_request']
    by_code = {c['courseCode']: c for c in courses['raw_courses']}
    tt_out = run_timetable(dict(
        action=tt_req['action'],
        after_date=tt_req['after_date'],
        previous_course=by_code[tt_req['previous_course_code']],
        target_course=by_code[tt_req['target_course_code']],
        academic_calendar=courses['academic_calendar'],
        campus_period_clock=courses['campus_period_clock'],
        known_conditions=tt_req['known_conditions'],
    ))
    mr = tt_out['mapping_result']
    check(
        checks,
        '01 选课转换结果与预期一致',
        dict(
            state=tt_out['state'],
            origin_campus=mr['origin_campus'],
            origin_room=mr['origin_room'],
            destination_campus=mr['destination_campus'],
            destination_room=mr['destination_room'],
            departure_mode=mr['departure_mode'],
            departure_at=mr['departure_at'],
            latest_arrival_at=mr['latest_arrival_at'],
            place_precision=tt_out['place_precision'],
        ),
        s1['expected_timetable_output'],
    )

    req1_dur = s1['query_request_by_duration']
    res1_dur = run_query(req1_dur, demo)
    exp1 = s1['expected_output']
    check(checks, '01 主线选课查询总体状态、覆盖与版本一致',
          [res1_dur['overall_state'], res1_dur['coverage_complete'], res1_dur['version_refs']],
          [exp1['overall_state'], exp1['coverage_complete'], exp1['version_refs']])
    check(checks, '01 耗时优先排序一致', res1_dur['ranking'], exp1['ranking_by_duration'])

    req1_fare = deepcopy(req1_dur)
    req1_fare['query_id'] = 'Q-DEMO-SP-01-FARE'
    req1_fare['conditions']['preferences'] = ['total_fare_fen']
    res1_fare = run_query(req1_fare, demo)
    check(checks, '01 费用优先排序一致', res1_fare['ranking'], exp1['ranking_by_fare'])

    plans_by_id = {p['plan_id']: p for p in demo['plans']}
    cands1 = {c['plan_id']: c for c in res1_dur['candidate_outcomes']}
    for pid, expected_cand in exp1['candidates'].items():
        it = cands1[pid]['itinerary']
        check(
            checks,
            f'01 方案 {pid} 人工复算指标一致',
            dict(
                state=cands1[pid]['state'],
                selected_trips=it['selected_trips'],
                step_durations_s=[st['duration_s'] for st in it['steps']],
                arrive_at=it['arrive_at'],
                duration_s=it['duration_s'],
                walk_distance_m=it['walk_distance_m'],
                transfer_count=it['transfer_count'],
                known_fare_subtotal_fen=it['known_fare_subtotal_fen'],
                total_fare_fen=it['total_fare_fen'],
                fare_complete=it['fare_complete'],
                reservation_state=plans_by_id[pid]['reservation_state'],
            ),
            expected_cand,
        )

    # 场景 2：最晚到达受阻诊断、试算与采纳确认
    s2 = load_json(EXPECTED_DIR / '02-deadline-diagnosis-trial.json')
    v2a = s2['variants']['partial_blocked_1215_to_1430']
    res2a = run_query(v2a['request'], demo)
    c2a = {c['plan_id']: c for c in res2a['candidate_outcomes']}
    exp2a = v2a['expected_output']
    d_sh = c2a['P-JD-SP-SHUTTLE']['diagnosis']
    d_te = c2a['P-JD-SP-TEACHER']['diagnosis']
    it_bn = c2a['P-JD-SP-BEIAN']['itinerary']
    check(
        checks,
        '02A 部分受阻（12:15→14:30）适用方案与双校车诊断一致',
        dict(
            overall_state=res2a['overall_state'],
            coverage_complete=res2a['coverage_complete'],
            ranked=res2a['ranking']['ranked'],
            beian_applicable=dict(
                selected_trips=it_bn['selected_trips'],
                arrive_at=it_bn['arrive_at'],
                duration_s=it_bn['duration_s'],
            ),
            shuttle_diagnosis=dict(
                state=c2a['P-JD-SP-SHUTTLE']['state'],
                reason_code=d_sh['reason_code'],
                blocked_leg_id=d_sh['blocked_leg_id'],
                earliest_possible_arrival=d_sh['earliest_possible_arrival'],
                earliest_arrival_trip_ids=d_sh['earliest_arrival_trip_ids'],
                shortfall_s=d_sh['shortfall_s'],
                trial_status=d_sh['trial_status'],
                suggested_departure_at=d_sh['trial_adjustment']['suggested_departure_at'],
                verification_arrive_at=d_sh['trial_adjustment']['verification']['itinerary']['arrive_at'],
                arrival_margin_s=d_sh['trial_adjustment']['verification']['arrival_margin_s'],
            ),
            teacher_diagnosis=dict(
                state=c2a['P-JD-SP-TEACHER']['state'],
                reason_code=d_te['reason_code'],
                blocked_leg_id=d_te['blocked_leg_id'],
                earliest_possible_arrival=d_te['earliest_possible_arrival'],
                earliest_arrival_trip_ids=d_te['earliest_arrival_trip_ids'],
                shortfall_s=d_te['shortfall_s'],
                trial_status=d_te['trial_status'],
                suggested_departure_at=d_te['trial_adjustment']['suggested_departure_at'],
                verification_arrive_at=d_te['trial_adjustment']['verification']['itinerary']['arrive_at'],
                arrival_margin_s=d_te['trial_adjustment']['verification']['arrival_margin_s'],
            ),
        ),
        exp2a,
    )

    v2b = s2['variants']['all_blocked_adjustable_1225_to_1345']
    res2b = run_query(v2b['request'], demo)
    c2b = {c['plan_id']: c for c in res2b['candidate_outcomes']}
    check(
        checks,
        '02B 全部受阻（12:25→13:45）三方案诊断与试算验证一致',
        dict(
            overall_state=res2b['overall_state'],
            coverage_complete=res2b['coverage_complete'],
            diagnoses={
                pid: dict(
                    earliest_possible_arrival=c2b[pid]['diagnosis']['earliest_possible_arrival'],
                    earliest_arrival_trip_ids=c2b[pid]['diagnosis']['earliest_arrival_trip_ids'],
                    shortfall_s=c2b[pid]['diagnosis']['shortfall_s'],
                    trial_status=c2b[pid]['diagnosis']['trial_status'],
                    suggested_departure_at=c2b[pid]['diagnosis']['trial_adjustment']['suggested_departure_at'],
                    verification_arrive_at=c2b[pid]['diagnosis']['trial_adjustment']['verification']['itinerary']['arrive_at'],
                    arrival_margin_s=c2b[pid]['diagnosis']['trial_adjustment']['verification']['arrival_margin_s'],
                )
                for pid in v2b['expected_output']['diagnoses']
            },
        ),
        v2b['expected_output'],
    )

    conf = v2b['confirm_checks']
    c_ok_cfg = conf['applied_teacher_at_1208']
    c_ok = run_trial(dict(
        action='confirm',
        request=v2b['request'],
        suggested_departure_at=c_ok_cfg['suggested_departure_at'],
        confirmed_at=c_ok_cfg['confirmed_at'],
        target_plan_id=c_ok_cfg['target_plan_id'],
        expected_version_id=c_ok_cfg['expected_version_id'],
    ), demo)
    check(
        checks,
        '02B 教师班车 12:08 确认采纳 12:10 重算成功',
        [
            c_ok['trial_decision'],
            c_ok['verification']['itinerary']['selected_trips'],
            c_ok['verification']['itinerary']['arrive_at'],
            c_ok['verification']['arrival_margin_s'],
        ],
        [
            c_ok_cfg['expected_decision'],
            c_ok_cfg['expected_selected_trips'],
            c_ok_cfg['expected_arrive_at'],
            c_ok_cfg['expected_arrival_margin_s'],
        ],
    )

    c_stale_cfg = conf['rejected_stale_at_1212']
    c_stale = run_trial(dict(
        action='confirm',
        request=v2b['request'],
        suggested_departure_at=c_stale_cfg['suggested_departure_at'],
        confirmed_at=c_stale_cfg['confirmed_at'],
        target_plan_id=c_stale_cfg['target_plan_id'],
    ), demo)
    check(checks, '02B 12:12 过时确认被拒绝（departure_in_past）',
          [c_stale['trial_decision'], c_stale['rejection_reasons'][0]['code']],
          [c_stale_cfg['expected_decision'], c_stale_cfg['expected_rejection_code']])

    c_bound_cfg = conf['rejected_before_class_end_1215']
    c_bound = run_trial(dict(
        action='confirm',
        request=v2b['request'],
        suggested_departure_at=c_bound_cfg['suggested_departure_at'],
        confirmed_at=c_bound_cfg['confirmed_at'],
        earliest_departure_at=c_bound_cfg['earliest_departure_at'],
        target_plan_id=c_bound_cfg['target_plan_id'],
    ), demo)
    check(checks, '02B 早于前课下课限制 12:15 被拒绝（before_earliest_departure）',
          [c_bound['trial_decision'], c_bound['rejection_reasons'][0]['code']],
          [c_bound_cfg['expected_decision'], c_bound_cfg['expected_rejection_code']])

    v2c = s2['variants']['unreachable_0630_to_0710']
    res2c = run_query(v2c['request'], demo)
    c2c = {c['plan_id']: c for c in res2c['candidate_outcomes']}
    check(
        checks,
        '02C 当日无可行调整（06:30→07:10）三方案均返回 no_feasible_same_day_departure',
        dict(
            overall_state=res2c['overall_state'],
            coverage_complete=res2c['coverage_complete'],
            diagnoses={
                pid: dict(
                    earliest_possible_arrival=c2c[pid]['diagnosis']['earliest_possible_arrival'],
                    shortfall_s=c2c[pid]['diagnosis']['shortfall_s'],
                    trial_status=c2c[pid]['diagnosis']['trial_status'],
                    trial_adjustment=c2c[pid]['diagnosis']['trial_adjustment'],
                )
                for pid in v2c['expected_output']['diagnoses']
            },
        ),
        v2c['expected_output'],
    )

    # 场景 3：费用排序与身份筛选
    s3 = load_json(EXPECTED_DIR / '03-unknown-fare-and-identity.json')
    v3a = s3['variants']['student_rank_by_fare']
    res3a = run_query(v3a['request'], demo)
    bn3a = next(c for c in res3a['candidate_outcomes'] if c['plan_id'] == 'P-JD-SP-BEIAN')['itinerary']
    check(
        checks,
        '03A 按费用排序北安跨线 200 分排第一，双校车 500 分并列',
        dict(
            overall_state=res3a['overall_state'],
            coverage_complete=res3a['coverage_complete'],
            ranking=res3a['ranking'],
            beian_fare=dict(
                known_fare_subtotal_fen=bn3a['known_fare_subtotal_fen'],
                total_fare_fen=bn3a['total_fare_fen'],
                fare_complete=bn3a['fare_complete'],
            ),
        ),
        v3a['expected_output'],
    )

    v3b = s3['variants']['visitor_identity_filter']
    res3b = run_query(v3b['request'], demo)
    bn3b = next(c for c in res3b['candidate_outcomes'] if c['plan_id'] == 'P-JD-SP-BEIAN')['itinerary']
    check(
        checks,
        '03B visitor 身份仅北安跨线适用',
        dict(
            overall_state=res3b['overall_state'],
            coverage_complete=res3b['coverage_complete'],
            candidate_states={c['plan_id']: c['state'] for c in res3b['candidate_outcomes']},
            ranking=res3b['ranking'],
            beian_arrive_at=bn3b['arrive_at'],
        ),
        v3b['expected_output'],
    )

    v3c = s3['variants']['staff_identity_fare_and_exemption']
    res3c = run_query(v3c['request'], demo)
    check(
        checks,
        '03C staff 身份三条方案均 200 分入榜且按 plan_id 稳定排序',
        dict(
            overall_state=res3c['overall_state'],
            coverage_complete=res3c['coverage_complete'],
            ranking=res3c['ranking'],
            fares_by_plan={c['plan_id']: c['itinerary']['total_fare_fen'] for c in res3c['candidate_outcomes']},
        ),
        v3c['expected_output'],
    )

    v3d = s3['variants']['unspecified_identity_public_first']
    res3d = run_query(v3d['request'], demo)
    check(
        checks,
        '03D 未填身份先返回北安跨线并标记 can_add_identity',
        dict(
            overall_state=res3d['overall_state'],
            coverage_complete=res3d['coverage_complete'],
            can_add_identity=res3d.get('can_add_identity'),
            ranking=res3d['ranking'],
            version_refs=res3d['version_refs'],
            recovery=res3d['recovery'],
        ),
        v3d['expected_output'],
    )

    v3e = s3['variants']['unspecified_identity_deadline_needs_input']
    res3e = run_query(v3e['request'], demo)
    req3e_student = deepcopy(v3e['request'])
    req3e_student['query_id'] = 'Q-DEMO-SP-03-UNSPECIFIED-LIMIT-STUDENT'
    req3e_student['conditions']['identity_category'] = 'student'
    res3e_student = run_query(req3e_student, demo)
    check(
        checks,
        '03E 公共交通赶不上时未填身份返回 needs_input，补填学生后命中教师班车',
        dict(
            overall_state=res3e['overall_state'],
            missing_field=res3e['field_issues'][0]['field'],
            student_followup_ranked=res3e_student['ranking']['ranked'],
        ),
        v3e['expected_output'],
    )

    # 场景 4：后台 P07 发布新版 V-JD-SP-SHUTTLE-2 前后对比
    s4 = load_json(EXPECTED_DIR / '04-publish-version-update.json')
    req4_v1 = dict(query_id=s4['expected_before_publish']['query_id'], request_revision=1,
                   conditions=s4['shared_query_conditions'])
    res4_v1 = run_query(req4_v1, demo)
    c4_v1 = {c['plan_id']: c for c in res4_v1['candidate_outcomes']}
    check(
        checks,
        '04 发布前 V1 查询结果一致',
        dict(
            query_id=res4_v1['query_id'],
            overall_state=res4_v1['overall_state'],
            version_refs=res4_v1['version_refs'],
            ranking=res4_v1['ranking'],
            shuttle_outcome=dict(
                version_id=c4_v1['P-JD-SP-SHUTTLE']['version_id'],
                state=c4_v1['P-JD-SP-SHUTTLE']['state'],
            ),
            teacher_arrive_at=c4_v1['P-JD-SP-TEACHER']['itinerary']['arrive_at'],
            beian_arrive_at=c4_v1['P-JD-SP-BEIAN']['itinerary']['arrive_at'],
        ),
        s4['expected_before_publish'],
    )

    patch = s4['published_change_patch']
    demo_v2 = deepcopy(demo)
    sh_v2 = next(p for p in demo_v2['plans'] if p['plan_id'] == patch['target_plan_id'])
    sh_v2['version_id'] = patch['to_version_id']
    sh_v2['itinerary_id'] = patch['to_itinerary_id']
    upd = patch['updated_trip']
    trip_target = next(t for t in sh_v2['legs'][0]['trips'] if t['trip_id'] == upd['from_trip_id'])
    trip_target.update(
        trip_id=upd['to_trip_id'],
        departure_time_official=upd['to_departure_time'],
        departure_offset_s=upd['departure_offset_s'],
        arrival_offset_s=upd['arrival_offset_s'],
    )
    req4_v2 = dict(query_id=s4['expected_after_publish']['query_id'], request_revision=2,
                   conditions=s4['shared_query_conditions'])
    res4_v2 = run_query(req4_v2, demo_v2)
    c4_v2 = {c['plan_id']: c for c in res4_v2['candidate_outcomes']}
    it4_v2 = c4_v2['P-JD-SP-SHUTTLE']['itinerary']
    check(
        checks,
        '04 发布后 V2 查询读取新版并命中 16:40 班次排第一',
        dict(
            query_id=res4_v2['query_id'],
            overall_state=res4_v2['overall_state'],
            version_refs=res4_v2['version_refs'],
            ranking=res4_v2['ranking'],
            shuttle_outcome=dict(
                version_id=c4_v2['P-JD-SP-SHUTTLE']['version_id'],
                state=c4_v2['P-JD-SP-SHUTTLE']['state'],
                selected_trips=it4_v2['selected_trips'],
                step_durations_s=[st['duration_s'] for st in it4_v2['steps']],
                arrive_at=it4_v2['arrive_at'],
                duration_s=it4_v2['duration_s'],
                walk_distance_m=it4_v2['walk_distance_m'],
                total_fare_fen=it4_v2['total_fare_fen'],
                viewed_version_id=it4_v2['feedback_context']['viewed_version_id'],
            ),
        ),
        s4['expected_after_publish'],
    )

    # 场景 5：AI 解释事实核对基准逐项与实算核验
    s5 = load_json(EXPECTED_DIR / '05-explanation-facts.json')
    cases = {c['case_id']: c for c in s5['cases']}
    check(checks, '05 解释核对基准覆盖 5 类演示场景', len(cases), 5)

    f1 = {f['fact_id']: f['value'] for f in cases['sp_timetable_compare_three']['facts']}
    check(checks, '05 sp_timetable_compare_three 与实算一致',
          [f1['F-SP1-RANK-DUR'], f1['F-SP1-TEACHER']['duration_s'], f1['F-SP1-TEACHER']['arrive_at'],
           f1['F-SP1-BEIAN']['total_fare_fen'], f1['F-SP1-SHUTTLE']['duration_s']],
          [res1_dur['ranking']['ranked'], cands1['P-JD-SP-TEACHER']['itinerary']['duration_s'],
           cands1['P-JD-SP-TEACHER']['itinerary']['arrive_at'],
           cands1['P-JD-SP-BEIAN']['itinerary']['total_fare_fen'],
           cands1['P-JD-SP-SHUTTLE']['itinerary']['duration_s']])

    f2 = {f['fact_id']: f['value'] for f in cases['sp_fare_unknown_ranking']['facts']}
    check(checks, '05 sp_fare_unknown_ranking 与实算一致',
          [f2['F-SP2-RANK-FARE']['ranked'], f2['F-SP2-RANK-FARE']['unranked'], f2['F-SP2-BEIAN-FARE']['fare_complete']],
          [res3a['ranking']['ranked'], res3a['ranking']['unranked'], bn3a['fare_complete']])

    f3 = {f['fact_id']: f['value'] for f in cases['sp_deadline_blocked_adjustable']['facts']}
    check(checks, '05 sp_deadline_blocked_adjustable 与实算一致',
          [f3['F-SP3-STATE'], f3['F-SP3-TEACHER']['shortfall_s'], f3['F-SP3-TEACHER']['suggested_departure_at'],
           f3['F-SP3-SHUTTLE']['shortfall_s'], f3['F-SP3-SHUTTLE']['suggested_departure_at']],
          [res2b['overall_state'], c2b['P-JD-SP-TEACHER']['diagnosis']['shortfall_s'],
           c2b['P-JD-SP-TEACHER']['diagnosis']['trial_adjustment']['suggested_departure_at'],
           c2b['P-JD-SP-SHUTTLE']['diagnosis']['shortfall_s'],
           c2b['P-JD-SP-SHUTTLE']['diagnosis']['trial_adjustment']['suggested_departure_at']])

    f4 = {f['fact_id']: f['value'] for f in cases['sp_deadline_no_feasible']['facts']}
    check(checks, '05 sp_deadline_no_feasible 与实算一致',
          [f4['F-SP4-STATE'], f4['F-SP4-TEACHER']['shortfall_s'], f4['F-SP4-TEACHER']['trial_status'],
           f4['F-SP4-SHUTTLE']['shortfall_s'], f4['F-SP4-SHUTTLE']['trial_status']],
          [res2c['overall_state'], c2c['P-JD-SP-TEACHER']['diagnosis']['shortfall_s'],
           c2c['P-JD-SP-TEACHER']['diagnosis']['trial_status'],
           c2c['P-JD-SP-SHUTTLE']['diagnosis']['shortfall_s'],
           c2c['P-JD-SP-SHUTTLE']['diagnosis']['trial_status']])

    f5 = {f['fact_id']: f['value'] for f in cases['sp_publish_version_switch']['facts']}
    check(checks, '05 sp_publish_version_switch 与实算一致',
          [f5['F-SP5-V1']['shuttle_state'], f5['F-SP5-V1']['ranked'],
           f5['F-SP5-V2']['version_id'], f5['F-SP5-V2']['selected_trips'], f5['F-SP5-V2']['ranked']],
          [c4_v1['P-JD-SP-SHUTTLE']['state'], res4_v1['ranking']['ranked'],
           c4_v2['P-JD-SP-SHUTTLE']['version_id'], it4_v2['selected_trips'], res4_v2['ranking']['ranked']])

    for cid, case in cases.items():
        check(checks, f'05 {cid} 含必要要点、限制与禁止结论',
              bool(case['required_points']) and bool(case['required_limitations']) and bool(case['forbidden_claims']),
              True)

    print(f'{len(checks)}/{len(checks)} demo expected result checks passed')


if __name__ == '__main__':
    main()
