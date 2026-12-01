"""核验 normal 交接样例包与基线及 calculator.py 实算结果一致；只读执行，不写入任何文件。"""
from copy import deepcopy
from datetime import datetime
import json
from pathlib import Path
import sys

SAMPLE_DIR = Path(__file__).resolve().parent
QUERY_DESIGN_DIR = SAMPLE_DIR.parents[1]
REPO_ROOT = SAMPLE_DIR.parents[4]

if str(QUERY_DESIGN_DIR) not in sys.path:
    sys.path.insert(0, str(QUERY_DESIGN_DIR))

from calculator import calculate, rank, summarize  # noqa: E402


def load_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def check(checks, name, actual, expected):
    if actual != expected:
        raise AssertionError(f'{name}: {actual!r} != {expected!r}')
    checks.append(name)


def build_calc_query(request):
    cond = request['conditions']
    query = dict(
        query_id=request['query_id'],
        request_revision=request['request_revision'],
        origin=cond['origin']['name'],
        destination=cond['destination']['name'],
        departure_at=cond['departure_at'],
        timezone=cond['timezone'],
        identity_category=cond.get('identity_category'),
        luggage=cond.get('luggage'),
        preferences=list(cond.get('preferences') or []),
    )
    if 'departure_mode' in cond:
        query['departure_mode'] = cond['departure_mode']
    if 'latest_arrival_at' in cond:
        query['latest_arrival_at'] = cond['latest_arrival_at']
    return query


def project_steps(raw_steps, plan):
    projected = []
    walk_index = 0
    leg_index = 0
    for step in raw_steps:
        item = deepcopy(step)
        kind = item['type']
        if kind == 'walk':
            walk = plan['walks'][walk_index]
            walk_index += 1
            item['from'] = walk['from']
            item['to'] = walk['to']
            item['leg_id'] = walk['leg_id']
            item['trip_id'] = None
            item['service_date'] = None
            item['walk_estimate_id'] = walk['walk_estimate_id']
        elif kind == 'wait':
            stop_id = plan['legs'][leg_index]['from']
            item['from'] = stop_id
            item['to'] = stop_id
            item['leg_id'] = None
            item['trip_id'] = None
            item['service_date'] = None
            item['walk_estimate_id'] = None
        elif kind == 'ride':
            leg = plan['legs'][leg_index]
            leg_index += 1
            item['from'] = leg['from']
            item['to'] = leg['to']
            item['walk_estimate_id'] = None
        else:
            raise AssertionError(f'未知步骤类型: {kind}')
        projected.append(item)
    return projected


def assemble_response(request, plan_data, result_id):
    calc_query = build_calc_query(request)
    outcomes = []
    applicable_itineraries = []
    version_refs = []
    used_source_ids = set()

    for plan in plan_data['plans']:
        version_refs.append(dict(plan_id=plan['plan_id'], version_id=plan['version_id']))
        used_source_ids.update(plan.get('source_refs', []))
        outcome = calculate(calc_query, plan)
        outcome['candidate_id'] = plan['candidate_id']
        if outcome['state'] == 'applicable':
            itinerary = outcome['itinerary']
            itinerary['steps'] = project_steps(itinerary['steps'], plan)
            itinerary['itinerary_id'] = plan['itinerary_id']
            itinerary['source_refs'] = list(plan['source_refs'])
            itinerary['feedback_context'] = dict(
                plan_id=plan['plan_id'],
                viewed_version_id=plan['version_id'],
            )
            applicable_itineraries.append(itinerary)
        outcomes.append(outcome)

    summary = summarize(outcomes)
    preferences_used = list(request['conditions'].get('preferences') or ['duration_s'])
    ranked = rank(applicable_itineraries, preferences_used)
    sources = [s for s in plan_data['sources'] if s['evidence_id'] in used_source_ids]

    return dict(
        query_id=request['query_id'],
        request_revision=request['request_revision'],
        result_id=result_id,
        overall_state=summary['overall_state'],
        conditions=deepcopy(request['conditions']),
        coverage_complete=summary['coverage_complete'],
        field_issues=[],
        version_refs=version_refs,
        candidate_outcomes=outcomes,
        ranking=dict(
            preferences_used=preferences_used,
            ranked=[item['itinerary_id'] for item in ranked['ranked']],
            unranked=[item['itinerary_id'] for item in ranked['unranked']],
        ),
        sources=sources,
        explanation=dict(state='not_requested', result_id=result_id, text=None),
        recovery=dict(action='none', stage=None),
    )


def main():
    checks = []
    plan_data = load_json(SAMPLE_DIR / 'plan-data.json')
    query_request = load_json(SAMPLE_DIR / 'query-request.json')
    expected_response = load_json(SAMPLE_DIR / 'expected-response.json')

    fixtures = load_json(QUERY_DESIGN_DIR / 'fixtures.json')
    examples = load_json(REPO_ROOT / 'Assignment-2/Interfaces/query-examples.json')
    normal_case = next(c for c in examples['cases'] if c['case_id'] == 'normal')

    # 1. 与作业 2 权威基线一致
    check(checks, '合成测试数据标注存在', '合成测试数据' in plan_data.get('notice', ''), True)
    check(checks, '请求样例与 query-examples.json 一致', query_request, normal_case['request'])
    check(checks, '预期结果与 query-examples.json 一致', expected_response, normal_case['response'])
    check(checks, '样例包仅含 1 个基准方案', len(plan_data['plans']), 1)

    sample_plan = plan_data['plans'][0]
    fixture_plan = fixtures['plan']
    core_keys = (
        'plan_id',
        'version_id',
        'valid_from',
        'valid_to',
        'published',
        'critical_issue',
        'eligibility_state',
        'allowed_identity_categories',
        'reservation_missing_fields',
        'reservation_blocks_eligibility',
        'fare_components',
    )
    check(
        checks,
        '方案核心字段与 fixtures.json 一致',
        {k: sample_plan[k] for k in core_keys},
        {k: fixture_plan[k] for k in core_keys},
    )
    check(
        checks,
        '步行核心字段与 fixtures.json 一致',
        [{k: w[k] for k in ('state', 'duration_s', 'distance_m')} for w in sample_plan['walks']],
        fixture_plan['walks'],
    )
    check(
        checks,
        '乘车段与班次数据与 fixtures.json 一致',
        [{k: leg[k] for k in ('leg_id', 'calendar', 'trips')} for leg in sample_plan['legs']],
        fixture_plan['legs'],
    )
    check(checks, '来源元数据与预期结果一致', plan_data['sources'], expected_response['sources'])

    # 2. 上下车点与起终点连通检查
    places = {p['place_id']: p for p in plan_data['places']}
    cond = query_request['conditions']
    for key in ('origin', 'destination'):
        place = places[cond[key]['place_id']]
        check(
            checks,
            f'地点 {key} 与请求坐标和名称一致',
            {k: place[k] for k in ('place_id', 'name', 'longitude', 'latitude', 'coordinate_system')},
            {k: cond[key][k] for k in ('place_id', 'name', 'longitude', 'latitude', 'coordinate_system')},
        )
    check(
        checks,
        '步行与乘车路段端点连续',
        [
            (sample_plan['walks'][0]['from'], sample_plan['walks'][0]['to']),
            (sample_plan['legs'][0]['from'], sample_plan['legs'][0]['to']),
            (sample_plan['walks'][1]['from'], sample_plan['walks'][1]['to']),
            (sample_plan['legs'][1]['from'], sample_plan['legs'][1]['to']),
            (sample_plan['walks'][2]['from'], sample_plan['walks'][2]['to']),
        ],
        [('O', 'S1'), ('S1', 'S2'), ('S2', 'S3'), ('S3', 'S4'), ('S4', 'D')],
    )

    # 3. 使用 calculator.py 实算复核
    rebuilt = assemble_response(query_request, plan_data, expected_response['result_id'])
    itinerary = rebuilt['candidate_outcomes'][0]['itinerary']
    check(checks, '实算选中班次', itinerary['selected_trips'], ['A1810', 'B1855'])
    check(
        checks,
        '实算核心指标（19:25 到达、95 分钟、1.65 千米、换乘 1 次、10 元）',
        [
            itinerary['arrive_at'],
            itinerary['duration_s'],
            itinerary['walk_distance_m'],
            itinerary['transfer_count'],
            itinerary['known_fare_subtotal_fen'],
            itinerary['total_fare_fen'],
            itinerary['fare_complete'],
        ],
        ['2026-11-02T19:25:00+08:00', 5700, 1650, 1, 1000, 1000, True],
    )
    check(
        checks,
        '实算完整响应与 expected-response.json 逐字段一致',
        rebuilt,
        expected_response,
    )

    # 4. 跨字段时间轴与版本关联复核
    steps = itinerary['steps']
    check(checks, '步骤序号连续', [s['sequence'] for s in steps], list(range(1, len(steps) + 1)))
    check(checks, '首步起点等于出发时刻', steps[0]['start_at'], cond['departure_at'])
    check(checks, '末步终点等于到达时刻', steps[-1]['end_at'], itinerary['arrive_at'])
    check(checks, '步骤耗时和等于总耗时', sum(s['duration_s'] for s in steps), itinerary['duration_s'])
    for step in steps:
        delta = int((datetime.fromisoformat(step['end_at']) - datetime.fromisoformat(step['start_at'])).total_seconds())
        check(checks, f'步骤 {step["sequence"]} 时长与起止一致', delta, step['duration_s'])
    check(
        checks,
        '相邻步骤时间与端点连续',
        all(a['end_at'] == b['start_at'] and a['to'] == b['from'] for a, b in zip(steps, steps[1:])),
        True,
    )
    check(
        checks,
        '反馈版本绑定当前方案版本',
        itinerary['feedback_context'],
        dict(plan_id='P-DEMO-A', viewed_version_id='V-DEMO-A1'),
    )
    check(checks, '排名覆盖全部适用行程', rebuilt['ranking'], dict(preferences_used=['duration_s'], ranked=['I-DEMO-A1'], unranked=[]))

    print(f'{len(checks)}/{len(checks)} normal sample checks passed')


if __name__ == '__main__':
    main()
