"""只读离线核验 query-design/expected/ 四个场景的人工复算正确结果集；不写入任何文件。"""
from copy import deepcopy
from datetime import datetime
import json
from pathlib import Path
import sys

EXPECTED_DIR = Path(__file__).resolve().parent
QUERY_DESIGN_DIR = EXPECTED_DIR.parent
if str(QUERY_DESIGN_DIR) not in sys.path:
    sys.path.insert(0, str(QUERY_DESIGN_DIR))

from run_query import run_query, run_trial  # noqa: E402

NORMAL_DATA_PATH = QUERY_DESIGN_DIR / 'samples' / 'normal' / 'plan-data.json'
NORMAL_EXP_PATH = QUERY_DESIGN_DIR / 'samples' / 'normal' / 'expected-response.json'
MULTI_DATA_PATH = QUERY_DESIGN_DIR / 'samples' / 'multi-plan' / 'plan-data.json'


def load_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def check(checks, name, actual, expected):
    if actual != expected:
        raise AssertionError(f'{name}: {actual!r} != {expected!r}')
    checks.append(name)


def main():
    checks = []
    normal_data = load_json(NORMAL_DATA_PATH)
    normal_expected_resp = load_json(NORMAL_EXP_PATH)
    multi_data = load_json(MULTI_DATA_PATH)

    # 场景 1：正常行程
    s1 = load_json(EXPECTED_DIR / '01-normal.json')
    res1 = run_query(s1['request'], normal_data)
    check(checks, '01-normal 完整响应与样例包一致', res1, normal_expected_resp)
    it1 = res1['candidate_outcomes'][0]['itinerary']
    exp1 = s1['expected_output']
    check(
        checks,
        '01-normal 人工复算指标一致',
        dict(
            overall_state=res1['overall_state'],
            coverage_complete=res1['coverage_complete'],
            version_refs=res1['version_refs'],
            selected_trips=it1['selected_trips'],
            step_durations_s=[step['duration_s'] for step in it1['steps']],
            arrive_at=it1['arrive_at'],
            duration_s=it1['duration_s'],
            walk_distance_m=it1['walk_distance_m'],
            transfer_count=it1['transfer_count'],
            known_fare_subtotal_fen=it1['known_fare_subtotal_fen'],
            total_fare_fen=it1['total_fare_fen'],
            fare_complete=it1['fare_complete'],
            reservation_missing_fields=it1['reservation_missing_fields'],
            ranking=res1['ranking'],
        ),
        exp1,
    )

    # 场景 2：到达期限受阻（可调整 19:15 + 不可调整 18:00 + confirm 边界）
    s2 = load_json(EXPECTED_DIR / '02-deadline-blocked.json')
    v_adj = s2['variants']['adjustable_1915']
    res2a = run_query(v_adj['request'], normal_data)
    cand2a = res2a['candidate_outcomes'][0]
    diag2a = cand2a['diagnosis']
    trial2a = diag2a['trial_adjustment']
    proof2a = trial2a['verification']
    exp2a = v_adj['expected_output']
    check(
        checks,
        '02-deadline-blocked(19:15) 诊断与试算证明一致',
        dict(
            overall_state=res2a['overall_state'],
            coverage_complete=res2a['coverage_complete'],
            candidate_state=cand2a['state'],
            diagnosis=dict(
                reason_code=diag2a['reason_code'],
                blocked_leg_id=diag2a['blocked_leg_id'],
                earliest_possible_arrival=diag2a['earliest_possible_arrival'],
                earliest_arrival_trip_ids=diag2a['earliest_arrival_trip_ids'],
                shortfall_s=diag2a['shortfall_s'],
                trial_status=diag2a['trial_status'],
                suggested_departure_at=trial2a['suggested_departure_at'],
                verified=trial2a['verified'],
                changed_fields=trial2a['changed_fields'],
                verification_plan_id=proof2a['plan_id'],
                verification_version_id=proof2a['version_id'],
                verification_selected_trips=proof2a['itinerary']['selected_trips'],
                verification_arrive_at=proof2a['itinerary']['arrive_at'],
                verification_duration_s=proof2a['itinerary']['duration_s'],
                arrival_margin_s=proof2a['arrival_margin_s'],
            ),
        ),
        exp2a,
    )

    conf = v_adj['confirm_checks']
    c_ok = run_trial(
        dict(
            action='confirm',
            request=v_adj['request'],
            suggested_departure_at=trial2a['suggested_departure_at'],
            confirmed_at=conf['applied_at_1747']['confirmed_at'],
            target_plan_id='P-DEMO-A',
            expected_version_id='V-DEMO-A1',
        ),
        normal_data,
    )
    check(
        checks,
        '02-deadline-blocked 17:47 确认采纳重算成功',
        [c_ok['trial_decision'], c_ok['verification']['itinerary']['arrive_at'], c_ok['verification']['arrival_margin_s']],
        [
            conf['applied_at_1747']['expected_decision'],
            conf['applied_at_1747']['expected_arrive_at'],
            conf['applied_at_1747']['expected_arrival_margin_s'],
        ],
    )

    c_stale = run_trial(
        dict(
            action='confirm',
            request=v_adj['request'],
            suggested_departure_at=trial2a['suggested_departure_at'],
            confirmed_at=conf['rejected_stale_at_1749']['confirmed_at'],
            target_plan_id='P-DEMO-A',
        ),
        normal_data,
    )
    check(
        checks,
        '02-deadline-blocked 17:49 过时建议被拒绝',
        [c_stale['trial_decision'], c_stale['rejection_reasons'][0]['code']],
        [
            conf['rejected_stale_at_1749']['expected_decision'],
            conf['rejected_stale_at_1749']['expected_rejection_code'],
        ],
    )

    c_bound = run_trial(
        dict(
            action='confirm',
            request=v_adj['request'],
            suggested_departure_at=trial2a['suggested_departure_at'],
            confirmed_at=conf['rejected_earliest_bound_1750']['confirmed_at'],
            earliest_departure_at=conf['rejected_earliest_bound_1750']['earliest_departure_at'],
            target_plan_id='P-DEMO-A',
        ),
        normal_data,
    )
    check(
        checks,
        '02-deadline-blocked 早于最早离开下界被拒绝',
        [c_bound['trial_decision'], c_bound['rejection_reasons'][0]['code']],
        [
            conf['rejected_earliest_bound_1750']['expected_decision'],
            conf['rejected_earliest_bound_1750']['expected_rejection_code'],
        ],
    )

    v_unr = s2['variants']['unreachable_1800']
    res2b = run_query(v_unr['request'], normal_data)
    cand2b = res2b['candidate_outcomes'][0]
    diag2b = cand2b['diagnosis']
    check(
        checks,
        '02-deadline-blocked(18:00) 无可行当日调整一致',
        dict(
            overall_state=res2b['overall_state'],
            coverage_complete=res2b['coverage_complete'],
            candidate_state=cand2b['state'],
            diagnosis=dict(
                reason_code=diag2b['reason_code'],
                blocked_leg_id=diag2b['blocked_leg_id'],
                earliest_possible_arrival=diag2b['earliest_possible_arrival'],
                earliest_arrival_trip_ids=diag2b['earliest_arrival_trip_ids'],
                shortfall_s=diag2b['shortfall_s'],
                trial_status=diag2b['trial_status'],
                trial_adjustment=diag2b['trial_adjustment'],
            ),
        ),
        v_unr['expected_output'],
    )

    # 场景 3：费用缺项
    s3 = load_json(EXPECTED_DIR / '03-unknown-fare.json')
    v_single_fare = s3['variants']['single_plan_unknown_second_leg']
    unk_data = deepcopy(normal_data)
    unk_data['plans'][0]['fare_components'][1].update(state='unknown', amount_fen=None)
    res3a = run_query(v_single_fare['request'], unk_data)
    it3a = res3a['candidate_outcomes'][0]['itinerary']
    check(
        checks,
        '03-unknown-fare 单方案费用缺项复算一致',
        dict(
            overall_state=res3a['overall_state'],
            coverage_complete=res3a['coverage_complete'],
            arrive_at=it3a['arrive_at'],
            duration_s=it3a['duration_s'],
            known_fare_subtotal_fen=it3a['known_fare_subtotal_fen'],
            total_fare_fen=it3a['total_fare_fen'],
            fare_complete=it3a['fare_complete'],
            ranking=res3a['ranking'],
        ),
        v_single_fare['expected_output'],
    )

    v_multi_fare = s3['variants']['multi_plan_fare_and_duration_comparison']
    req_multi_fare = deepcopy(v_single_fare['request'])
    req_multi_fare['query_id'] = 'Q-exp-multi-fare'
    res3b_fare = run_query(req_multi_fare, multi_data)
    check(checks, '03-unknown-fare 多方案按费用排序分组一致', res3b_fare['ranking'], v_multi_fare['expected_ranking_by_fare'])

    req_multi_dur = deepcopy(req_multi_fare)
    req_multi_dur['query_id'] = 'Q-exp-multi-dur'
    req_multi_dur['conditions']['preferences'] = ['duration_s']
    res3b_dur = run_query(req_multi_dur, multi_data)
    check(checks, '03-unknown-fare 多方案按耗时排序分组一致', res3b_dur['ranking'], v_multi_fare['expected_ranking_by_duration'])

    # 场景 4：AI 解释事实核对（6 类对照场景逐项实算复核）
    s4 = load_json(EXPECTED_DIR / '04-explanation-facts.json')
    cases_by_id = {c['case_id']: c for c in s4['cases']}
    check(checks, '04-explanation-facts 覆盖 6 类对照场景', len(cases_by_id), 6)

    # 4.1 normal_two_leg
    f_norm = {f['fact_id']: f['value'] for f in cases_by_id['normal_two_leg']['facts']}
    check(checks, '04 normal_two_leg 数值与实算一致',
          [f_norm['F-NORM-TRIPS'], f_norm['F-NORM-DURATION']['duration_s'], f_norm['F-NORM-ARRIVE'],
           f_norm['F-NORM-WALK']['walk_distance_m'], f_norm['F-NORM-TRANSFER'], f_norm['F-NORM-FARE']['total_fare_fen'],
           f_norm['F-NORM-RESV']['reservation_missing_fields']],
          [it1['selected_trips'], it1['duration_s'], it1['arrive_at'], it1['walk_distance_m'],
           it1['transfer_count'], it1['total_fare_fen'], it1['reservation_missing_fields']])

    # 4.2 overnight_connection
    night_data = deepcopy(normal_data)
    night_data['plans'][0]['legs'][0]['trips'] = [
        dict(trip_id='N1', service_run_key='N1', service_date='2026-11-02', departure_offset_s=85800, arrival_offset_s=87600)
    ]
    night_data['plans'][0]['legs'][1]['trips'] = [
        dict(trip_id='N2', service_run_key='N2', service_date='2026-11-03', departure_offset_s=2100, arrival_offset_s=3600)
    ]
    req_night = deepcopy(s1['request'])
    req_night['query_id'] = 'Q-exp-overnight'
    req_night['conditions']['departure_at'] = '2026-11-02T23:30:00+08:00'
    res_night = run_query(req_night, night_data)
    it_night = res_night['candidate_outcomes'][0]['itinerary']
    f_night = {f['fact_id']: f['value'] for f in cases_by_id['overnight_connection']['facts']}
    check(checks, '04 overnight_connection 数值与实算一致',
          [f_night['F-NIGHT-TRIPS'], f_night['F-NIGHT-DURATION']['duration_s'], f_night['F-NIGHT-ARRIVE'], f_night['F-NIGHT-DATES']],
          [it_night['selected_trips'], it_night['duration_s'], it_night['arrive_at'],
           [st['service_date'] for st in it_night['steps'] if st['type'] == 'ride']])

    # 4.3 unknown_fare
    f_fare = {f['fact_id']: f['value'] for f in cases_by_id['unknown_fare']['facts']}
    check(checks, '04 unknown_fare 数值与实算一致',
          [f_fare['F-FARE-SUBTOTAL']['known_fare_subtotal_fen'], f_fare['F-FARE-TOTAL']['total_fare_fen'],
           f_fare['F-FARE-TOTAL']['fare_complete'], f_fare['F-FARE-GROUP']['ranking_group']],
          [it3a['known_fare_subtotal_fen'], it3a['total_fare_fen'], it3a['fare_complete'],
           'unranked' if 'I-DEMO-A1' in res3a['ranking']['unranked'] else 'ranked'])

    # 4.4 deadline_exact
    req_exact = deepcopy(s1['request'])
    req_exact['query_id'] = 'Q-exp-deadline-exact'
    req_exact['conditions']['latest_arrival_at'] = '2026-11-02T19:25:00+08:00'
    res_exact = run_query(req_exact, normal_data)
    cand_exact = res_exact['candidate_outcomes'][0]
    margin_exact = int((datetime.fromisoformat('2026-11-02T19:25:00+08:00')
                        - datetime.fromisoformat(cand_exact['itinerary']['arrive_at'])).total_seconds())
    f_exact = {f['fact_id']: f['value'] for f in cases_by_id['deadline_exact']['facts']}
    check(checks, '04 deadline_exact 数值与实算一致',
          [f_exact['F-EXACT-STATE'], f_exact['F-EXACT-ARRIVE'], f_exact['F-EXACT-MARGIN']['arrival_margin_s']],
          [cand_exact['state'], cand_exact['itinerary']['arrive_at'], margin_exact])

    # 4.5 deadline_blocked_adjustable
    f_adj = {f['fact_id']: f['value'] for f in cases_by_id['deadline_blocked_adjustable']['facts']}
    check(checks, '04 deadline_blocked_adjustable 数值与实算一致',
          [f_adj['F-ADJ-EARLIEST'], f_adj['F-ADJ-SHORTFALL']['shortfall_s'], f_adj['F-ADJ-SHORTFALL']['blocked_leg_id'],
           f_adj['F-ADJ-TRIAL']['suggested_departure_at'], f_adj['F-ADJ-TRIAL']['arrive_at'],
           f_adj['F-ADJ-TRIAL']['arrival_margin_s'], f_adj['F-ADJ-TRIAL']['selected_trips']],
          [diag2a['earliest_possible_arrival'], diag2a['shortfall_s'], diag2a['blocked_leg_id'],
           trial2a['suggested_departure_at'], proof2a['itinerary']['arrive_at'],
           proof2a['arrival_margin_s'], proof2a['itinerary']['selected_trips']])

    # 4.6 deadline_blocked_no_feasible
    f_unr = {f['fact_id']: f['value'] for f in cases_by_id['deadline_blocked_no_feasible']['facts']}
    check(checks, '04 deadline_blocked_no_feasible 数值与实算一致',
          [f_unr['F-UNR-EARLIEST'], f_unr['F-UNR-SHORTFALL']['shortfall_s'],
           f_unr['F-UNR-TRIAL']['trial_status'], f_unr['F-UNR-TRIAL']['trial_adjustment']],
          [diag2b['earliest_possible_arrival'], diag2b['shortfall_s'],
           diag2b['trial_status'], diag2b['trial_adjustment']])

    # 所有 6 个解释场景均具备完整 required_points / required_limitations / forbidden_claims
    for cid, case in cases_by_id.items():
        check(checks, f'04 {cid} 含必要要点、限制与禁止结论',
              bool(case['required_points']) and bool(case['required_limitations']) and bool(case['forbidden_claims']),
              True)

    print(f'{len(checks)}/{len(checks)} expected result checks passed')


if __name__ == '__main__':
    main()
