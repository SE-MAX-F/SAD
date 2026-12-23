"""F-002 假日延误独立复算脚本（只读 demo-route.json，不修改仓库数据）。

运行方式（从仓库根目录）：
    python -B Assignment-3/Reports/Shalom0919/evidence/holiday_delay_recalc.py
"""
from __future__ import annotations

import copy
import json
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
QUERY_DESIGN = ROOT / 'Assignment-3' / 'Implementation' / 'query-design'
DEMO_DATA = QUERY_DESIGN / 'data' / 'demo-route.json'
OUTPUT_JSON = Path(__file__).resolve().parent / '2026-12-23-holiday-delay-recalc.json'

sys.path.insert(0, str(QUERY_DESIGN))
from run_query import load_plan_data, run_query  # noqa: E402


def place_ref(data: dict, place_id: str) -> dict:
    for item in data['places']:
        if item['place_id'] == place_id:
            return {
                'place_id': item['place_id'],
                'name': item['name'],
                'longitude': item['longitude'],
                'latitude': item['latitude'],
                'coordinate_system': item['coordinate_system'],
                'selection_source': 'manual',
            }
    raise KeyError(f'missing place_id: {place_id}')


def minutes_diff(later_iso: str, earlier_iso: str) -> float:
    return round((datetime.fromisoformat(later_iso) - datetime.fromisoformat(earlier_iso)).total_seconds() / 60, 2)


def run_delay_case(data: dict, base_req: dict, plan_id: str, walk_index: int, delay_min: int) -> dict:
    mutated = copy.deepcopy(data)
    for plan in mutated['plans']:
        if plan['plan_id'] == plan_id:
            plan['walks'][walk_index]['duration_s'] += delay_min * 60
            break

    deadline = base_req['conditions']['latest_arrival_at']
    req_with_deadline = copy.deepcopy(base_req)
    req_with_deadline['query_id'] = f"{base_req['query_id']}-D{delay_min}"
    res_limited = run_query(req_with_deadline, mutated)

    req_no_deadline = copy.deepcopy(req_with_deadline)
    req_no_deadline['query_id'] = f"{base_req['query_id']}-D{delay_min}-OPEN"
    req_no_deadline['conditions'].pop('latest_arrival_at', None)
    res_open = run_query(req_no_deadline, mutated)

    cand_limited = next(c for c in res_limited['candidate_outcomes'] if c['plan_id'] == plan_id)
    cand_open = next(c for c in res_open['candidate_outcomes'] if c['plan_id'] == plan_id)
    it_open = cand_open.get('itinerary')
    arrive_at = it_open['arrive_at'] if it_open else None
    margin_min = minutes_diff(deadline, arrive_at) if arrive_at else None

    if margin_min is None:
        verdict = '当日无可衔接班次'
    elif margin_min > 0:
        verdict = '按时'
    elif margin_min == 0:
        verdict = '压线'
    else:
        verdict = f'迟到 {abs(margin_min):g} 分钟'

    return {
        'delay_min': delay_min,
        'limited_overall_state': res_limited['overall_state'],
        'limited_plan_state': cand_limited['state'],
        'limited_ranked': res_limited['ranking']['ranked'],
        'open_ranked': res_open['ranking']['ranked'],
        'selected_trips': it_open['selected_trips'] if it_open else [],
        'arrive_at': arrive_at,
        'arrive_hhmm': arrive_at[11:19] if arrive_at else None,
        'margin_to_deadline_min': margin_min,
        'verdict': verdict,
    }


def main() -> None:
    data = load_plan_data(str(DEMO_DATA))

    sp_req = {
        'query_id': 'Q-F002-SP-1210',
        'request_revision': 1,
        'conditions': {
            'origin': place_ref(data, 'CAMPUS-JD'),
            'destination': place_ref(data, 'CAMPUS-SP'),
            'departure_mode': 'fixed',
            'departure_at': '2026-12-04T12:10:00+08:00',
            'latest_arrival_at': '2026-12-04T13:45:00+08:00',
            'timezone': 'Asia/Shanghai',
            'identity_category': 'student',
            'luggage': None,
            'preferences': ['duration_s'],
        },
    }

    hq_req = {
        'query_id': 'Q-F002-HQ-1555',
        'request_revision': 1,
        'conditions': {
            'origin': place_ref(data, 'CAMPUS-JD'),
            'destination': place_ref(data, 'HUB-HQ-RAIL'),
            'departure_mode': 'fixed',
            'departure_at': '2026-12-04T15:55:00+08:00',
            'latest_arrival_at': '2026-12-04T18:00:00+08:00',
            'timezone': 'Asia/Shanghai',
            'identity_category': 'student',
            'luggage': '行李箱',
            'preferences': ['duration_s'],
        },
    }

    sp_base = run_query(sp_req, data)
    sp_open_req = copy.deepcopy(sp_req)
    sp_open_req['query_id'] = 'Q-F002-SP-1210-OPEN'
    sp_open_req['conditions'].pop('latest_arrival_at', None)
    sp_open_base = run_query(sp_open_req, data)
    hq_base = run_query(hq_req, data)

    report = {
        'generated_on': '2026-12-23',
        'repo_head': 'b8ba6a3',
        'implementation_baseline': '81a73af',
        'data_source': 'Assignment-3/Implementation/query-design/data/demo-route.json',
        'engine': 'Assignment-3/Implementation/query-design/run_query.py + calculator.py',
        'groups': {
            'sp_1210_teacher_egress_or_enroute_delay': {
                'description': '场景 B（02-deadline-diagnosis-trial.json 采纳提前至 12:10 出发、13:45 截止）：教师班车发车后在途或末段延误',
                'plan_id': 'P-JD-SP-TEACHER',
                'version_id': 'V-JD-SP-TEACHER-1',
                'base_request': sp_req,
                'base_itinerary': next(c['itinerary'] for c in sp_base['candidate_outcomes'] if c['plan_id'] == 'P-JD-SP-TEACHER'),
                'open_base_itineraries': {
                    c['plan_id']: {
                        'version_id': c['version_id'],
                        'selected_trips': c['itinerary']['selected_trips'],
                        'arrive_at': c['itinerary']['arrive_at'],
                        'duration_s': c['itinerary']['duration_s'],
                    }
                    for c in sp_open_base['candidate_outcomes'] if c.get('itinerary')
                },
                'cases': [run_delay_case(data, sp_req, 'P-JD-SP-TEACHER', -1, m) for m in (0, 10, 20, 25, 26, 30)],
            },
            'sp_1210_teacher_pre_boarding_delay': {
                'description': '场景 B 同基准：上车前首段延误（验证 0 分钟候车缓冲下 +1 分钟即错过 12:15 班次）',
                'plan_id': 'P-JD-SP-TEACHER',
                'version_id': 'V-JD-SP-TEACHER-1',
                'cases': [run_delay_case(data, sp_req, 'P-JD-SP-TEACHER', 0, m) for m in (0, 1, 5)],
            },
            'hq_1555_l11_pre_boarding_delay': {
                'description': '周五 15:55 嘉定→上海虹桥火车站（18:00 截止）：11 号线短驳车上车前首段延误（原缓冲 0 分钟，+1 分钟即错过 16:00 班次）',
                'plan_id': 'P-JD-HQ-L11-METRO',
                'version_id': 'V-JD-HQ-L11-METRO-1',
                'base_request': hq_req,
                'base_ranking': hq_base['ranking'],
                'base_itineraries': {
                    c['plan_id']: {
                        'version_id': c['version_id'],
                        'selected_trips': c['itinerary']['selected_trips'],
                        'arrive_at': c['itinerary']['arrive_at'],
                        'duration_s': c['itinerary']['duration_s'],
                    }
                    for c in hq_base['candidate_outcomes'] if c.get('itinerary')
                },
                'cases': [run_delay_case(data, hq_req, 'P-JD-HQ-L11-METRO', 0, m) for m in (0, 1)],
            },
            'hq_1555_l11_first_transfer_delay': {
                'description': '周五 15:55 嘉定→上海虹桥火车站（18:00 截止）：11 号线短驳车至上海汽车城站首次换乘前延误（原缓冲 11 分钟）',
                'plan_id': 'P-JD-HQ-L11-METRO',
                'version_id': 'V-JD-HQ-L11-METRO-1',
                'cases': [run_delay_case(data, hq_req, 'P-JD-HQ-L11-METRO', 1, m) for m in (0, 5, 11, 12, 23, 24)],
            },
            'hq_1555_l11_second_transfer_delay': {
                'description': '周五 15:55 嘉定→上海虹桥火车站（18:00 截止）：江苏路站 11 号线换乘 2 号线前延误（原缓冲 1 分钟）',
                'plan_id': 'P-JD-HQ-L11-METRO',
                'version_id': 'V-JD-HQ-L11-METRO-1',
                'cases': [run_delay_case(data, hq_req, 'P-JD-HQ-L11-METRO', 2, m) for m in (0, 1, 2, 10, 14, 15)],
            },
            'hq_1555_dz1_first_transfer_delay': {
                'description': '周五 15:55 嘉定→上海虹桥火车站（18:00 截止）：次选嘉定 DZ1 线至封浜站首次换乘前延误（原缓冲 2 分钟，核验备选方案自身脆弱点）',
                'plan_id': 'P-JD-HQ-DZ1-METRO',
                'version_id': 'V-JD-HQ-DZ1-METRO-1',
                'cases': [run_delay_case(data, hq_req, 'P-JD-HQ-DZ1-METRO', 1, m) for m in (0, 2, 3, 10, 11)],
            },
        },
    }

    # 断言核对线性末段延误算式与六组关键临界点
    for row in report['groups']['sp_1210_teacher_egress_or_enroute_delay']['cases']:
        expected_margin = 20 - row['delay_min']
        assert row['margin_to_deadline_min'] == expected_margin, row
    sp_25 = next(r for r in report['groups']['sp_1210_teacher_egress_or_enroute_delay']['cases'] if r['delay_min'] == 25)
    sp_26 = next(r for r in report['groups']['sp_1210_teacher_egress_or_enroute_delay']['cases'] if r['delay_min'] == 26)
    assert sp_25['limited_overall_state'] == 'no_match' and sp_25['open_ranked'][0] == 'I-JD-SP-TEACHER-1', sp_25
    assert sp_26['limited_overall_state'] == 'no_match' and sp_26['open_ranked'][0] == 'I-JD-SP-BEIAN-1', sp_26
    sp_pre_1 = next(r for r in report['groups']['sp_1210_teacher_pre_boarding_delay']['cases'] if r['delay_min'] == 1)
    assert sp_pre_1['selected_trips'] == ['JD-SP-JS-1400'] and sp_pre_1['arrive_hhmm'] == '15:00:00', sp_pre_1
    l11_p1 = next(r for r in report['groups']['hq_1555_l11_pre_boarding_delay']['cases'] if r['delay_min'] == 1)
    assert l11_p1['selected_trips'] == ['JD-HQ-L11-1640', 'M11-AC-JSL-1700', 'M2-JSL-HQ-1754'] and l11_p1['arrive_hhmm'] == '18:22:00' and l11_p1['limited_plan_state'] == 'ineligible', l11_p1
    l11_f12 = next(r for r in report['groups']['hq_1555_l11_first_transfer_delay']['cases'] if r['delay_min'] == 12)
    l11_f24 = next(r for r in report['groups']['hq_1555_l11_first_transfer_delay']['cases'] if r['delay_min'] == 24)
    assert l11_f12['arrive_hhmm'] == '17:59:30' and l11_f12['limited_ranked'] == ['I-JD-HQ-DZ1-METRO-1', 'I-JD-HQ-CJDL-METRO-1', 'I-JD-HQ-L11-METRO-1'], l11_f12
    assert l11_f24['limited_plan_state'] == 'ineligible' and l11_f24['arrive_hhmm'] == '18:13:00', l11_f24
    l11_s2 = next(r for r in report['groups']['hq_1555_l11_second_transfer_delay']['cases'] if r['delay_min'] == 2)
    l11_s15 = next(r for r in report['groups']['hq_1555_l11_second_transfer_delay']['cases'] if r['delay_min'] == 15)
    assert l11_s2['arrive_hhmm'] == '17:50:30' and l11_s2['limited_ranked'][0] == 'I-JD-HQ-DZ1-METRO-1', l11_s2
    assert l11_s15['limited_plan_state'] == 'ineligible' and l11_s15['arrive_hhmm'] == '18:04:00', l11_s15
    dz1_3 = next(r for r in report['groups']['hq_1555_dz1_first_transfer_delay']['cases'] if r['delay_min'] == 3)
    dz1_11 = next(r for r in report['groups']['hq_1555_dz1_first_transfer_delay']['cases'] if r['delay_min'] == 11)
    assert dz1_3['arrive_hhmm'] == '17:54:30' and dz1_3['limited_plan_state'] == 'applicable', dz1_3
    assert dz1_11['limited_plan_state'] == 'ineligible' and dz1_11['arrive_hhmm'] == '18:03:30', dz1_11

    OUTPUT_JSON.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    for name, group in report['groups'].items():
        print(f'=== {name} ===')
        for row in group['cases']:
            print(
                f"  +{row['delay_min']:>2}m | trips={row['selected_trips']} | arrive={row['arrive_hhmm']}"
                f" | margin={row['margin_to_deadline_min']}m | {row['verdict']}"
                f" | limited_ranked={row['limited_ranked']} | open_ranked={row['open_ranked']}"
            )


if __name__ == '__main__':
    main()
