"""通过子进程与多方案样例核验 run_query.py 的单方案/多方案查询、排序、状态聚合与错误约定；不改写仓库文件。"""
from copy import deepcopy
from datetime import datetime
import json
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parents[2]
SCRIPT = ROOT / 'run_query.py'
NORMAL_DIR = ROOT / 'samples' / 'normal'
MULTI_DIR = ROOT / 'samples' / 'multi-plan'

if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from run_query import run_query  # noqa: E402

INPUT_STATES = {'needs_input', 'invalid_input', 'unsupported_condition', 'out_of_scope'}
FINAL_STATES = {'results', 'no_match', 'data_insufficient', 'service_failed'}
METRICS = {'duration_s', 'travel_s', 'walk_distance_m', 'transfer_count', 'total_fare_fen'}


def load_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def run_cli(stdin_text, *extra_args):
    proc = subprocess.run(
        [sys.executable, '-B', str(SCRIPT), *extra_args],
        input=stdin_text.encode('utf-8'),
        capture_output=True,
        check=False,
    )
    return (
        proc.returncode,
        proc.stdout.decode('utf-8'),
        proc.stderr.decode('utf-8'),
    )


def check(checks, name, actual, expected):
    if actual != expected:
        raise AssertionError(f'{name}: {actual!r} != {expected!r}')
    checks.append(name)


def assert_contract_valid(request, response):
    """按 query-contract/check_contract.py 同等规则核对单次响应的跨字段契约。"""
    def require(cond, msg):
        if not cond:
            raise AssertionError(f'契约校验失败({request.get("query_id")}): {msg}')

    require((request['query_id'], request['request_revision']) == (response['query_id'], response['request_revision']), '请求关联不一致')
    require(response['overall_state'] in INPUT_STATES | FINAL_STATES, '未知整体状态')
    require(response['explanation']['result_id'] == response['result_id'], '解释结果关联错误')

    if response['overall_state'] in INPUT_STATES:
        require(response['conditions'] is None and bool(response['field_issues']), '输入状态缺 field_issues 或泄露 conditions')
        require(not response['candidate_outcomes'] and not response['version_refs'] and not response['sources'], '输入状态泄露候选或版本')
        return

    require(response['conditions'] == request['conditions'], '条件摘要与请求不一致')
    require(not response['field_issues'], '计算结果混入 field_issues')
    refs = {(x['plan_id'], x['version_id']) for x in response['version_refs']}
    require(len(refs) == len(response['version_refs']), '重复 version_refs')
    sources = {x['evidence_id'] for x in response['sources']}

    items = {}
    cids = set()
    for c in response['candidate_outcomes']:
        require(c['candidate_id'] not in cids, '重复 candidate_id')
        cids.add(c['candidate_id'])
        require((c['plan_id'], c['version_id']) in refs, '候选不在 version_refs 中')
        require(c['state'] in {'applicable', 'ineligible', 'data_insufficient', 'service_failed'}, '非法候选状态')
        if c['state'] != 'applicable':
            require(c['itinerary'] is None, '非适用候选带 itinerary')
            continue
        it = c['itinerary']
        require(it is not None and it['itinerary_id'] not in items, '适用候选缺 itinerary 或重复 itinerary_id')
        items[it['itinerary_id']] = it
        steps = it['steps']
        require([s['sequence'] for s in steps] == list(range(1, len(steps) + 1)), '步骤序号不连续')
        require(steps[0]['start_at'] == response['conditions']['departure_at'], '首步起点不等于 departure_at')
        require(steps[-1]['end_at'] == it['arrive_at'], '末步终点不等于 arrive_at')
        require(sum(s['duration_s'] for s in steps) == it['duration_s'], '总耗时与步骤之和不一致')
        require(all(a['end_at'] == b['start_at'] and a['to'] == b['from'] for a, b in zip(steps, steps[1:])), '步骤时间或端点断裂')
        for s in steps:
            delta = (datetime.fromisoformat(s['end_at']) - datetime.fromisoformat(s['start_at'])).total_seconds()
            require(delta == s['duration_s'] >= 0, '单步时长不一致')
        fares = it['fare_components']
        require(sum(f['amount_fen'] for f in fares if f['state'] == 'known') == it['known_fare_subtotal_fen'], '费用小计错误')
        complete = all(f['state'] == 'known' for f in fares)
        require(it['fare_complete'] == complete, 'fare_complete 错误')
        require(it['total_fare_fen'] == (it['known_fare_subtotal_fen'] if complete else None), '未知费用冒充总价')
        require(it['feedback_context'] == dict(plan_id=c['plan_id'], viewed_version_id=c['version_id']), '反馈版本错配')
        require(bool(it['source_refs']) and set(it['source_refs']) <= sources, '来源引用失联')

    rk = response['ranking']
    require(set(rk['preferences_used']) <= METRICS, '未知排序指标')
    ids = rk['ranked'] + rk['unranked']
    require(len(ids) == len(set(ids)) and set(ids) == set(items), 'ranking 覆盖不完整或重复')
    for iid in rk['ranked']:
        require(all(items[iid].get(m) is not None for m in rk['preferences_used']), '缺项指标进入 ranked')
    for iid in rk['unranked']:
        require(any(items[iid].get(m) is None for m in rk['preferences_used']), '完整指标进入 unranked')

    if response['overall_state'] == 'results':
        require(bool(items), 'results 状态缺适用行程')
    else:
        require(not items, '非 results 状态带适用行程')
    if response['overall_state'] == 'no_match':
        require(response['coverage_complete'] and all(c['state'] == 'ineligible' for c in response['candidate_outcomes']), 'no_match 状态边界错误')
    if any(c['state'] in {'service_failed', 'data_insufficient'} for c in response['candidate_outcomes']):
        require(not response['coverage_complete'], '覆盖不完整未标记')


def check_success(checks, name, stdin_obj, expected_obj, *extra_args):
    code, out, err = run_cli(json.dumps(stdin_obj, ensure_ascii=False), *extra_args)
    check(checks, f'{name}（退出码 0）', code, 0)
    check(checks, f'{name}（stderr 为空）', err, '')
    actual_obj = json.loads(out)
    req_obj = stdin_obj['payload'] if isinstance(stdin_obj, dict) and 'payload' in stdin_obj else stdin_obj
    assert_contract_valid(req_obj, actual_obj)
    check(checks, f'{name}（响应一致）', actual_obj, expected_obj)


def check_cli_error(checks, name, stdin_text, expected_code, expected_error_code, *extra_args):
    code, out, err = run_cli(stdin_text, *extra_args)
    check(checks, f'{name}（退出码 {expected_code}）', code, expected_code)
    check(checks, f'{name}（stdout 为空）', out, '')
    err_obj = json.loads(err)
    check(checks, f'{name}（错误码 {expected_error_code}）', err_obj.get('error_code'), expected_error_code)
    check(checks, f'{name}（含错误说明）', bool(err_obj.get('message')), True)


def main():
    checks = []
    normal_req = load_json(NORMAL_DIR / 'query-request.json')
    normal_exp = load_json(NORMAL_DIR / 'expected-response.json')
    normal_data = load_json(NORMAL_DIR / 'plan-data.json')
    multi_req = load_json(MULTI_DIR / 'query-request.json')
    multi_data = load_json(MULTI_DIR / 'plan-data.json')
    examples = {c['case_id']: c for c in load_json(REPO / 'Assignment-2/Interfaces/query-examples.json')['cases']}

    # 1. normal 样例直通与信封格式
    check_success(checks, 'normal 直接传入 query-request.json', normal_req, normal_exp)
    check_success(
        checks,
        'normal 信封格式 mode=query',
        dict(mode='query', payload=normal_req),
        normal_exp,
    )
    custom_exp = deepcopy(normal_exp)
    custom_exp['result_id'] = 'R-CUSTOM-01'
    custom_exp['explanation']['result_id'] = 'R-CUSTOM-01'
    check_success(
        checks,
        'normal 显式 --mode --data --result-id',
        normal_req,
        custom_exp,
        '--mode',
        'query',
        '--data',
        str(NORMAL_DIR / 'plan-data.json'),
        '--result-id',
        'R-CUSTOM-01',
    )

    # 2. 与 query-examples.json 关键场景逐字段一致
    for case_id in ('deadline_ok', 'deadline_blocked', 'missing', 'arrival_only', 'invalid', 'unsupported'):
        case = examples[case_id]
        check_success(checks, f'交换样例 {case_id}', case['request'], case['response'])

    # 3. 只有限乘线路时，缺身份仍需补填。
    missing_id_req = deepcopy(normal_req)
    missing_id_req['query_id'] = 'Q-missing-id'
    missing_id_req['conditions']['identity_category'] = None
    code, out, err = run_cli(json.dumps(missing_id_req, ensure_ascii=False))
    check(checks, '受限方案身份缺失退出码 0', code, 0)
    check(checks, '受限方案身份缺失 stderr 空', err, '')
    missing_id_res = json.loads(out)
    assert_contract_valid(missing_id_req, missing_id_res)
    check(
        checks,
        '受限方案身份缺失转整体 needs_input',
        [
            missing_id_res['overall_state'],
            missing_id_res['conditions'],
            missing_id_res['candidate_outcomes'],
            missing_id_res['field_issues'][0]['field'],
        ],
        ['needs_input', None, [], 'identity_category'],
    )

    # 4. 覆盖范围外与地点不完整
    outside_req = deepcopy(normal_req)
    outside_req['query_id'] = 'Q-outside-coord'
    outside_req['conditions']['destination']['place_id'] = 'OUTSIDE-1'
    code, out, err = run_cli(json.dumps(outside_req, ensure_ascii=False))
    outside_res = json.loads(out)
    assert_contract_valid(outside_req, outside_res)
    check(checks, '范围外退出码 0', code, 0)
    check(checks, '范围外状态与错误码', [outside_res['overall_state'], outside_res['field_issues'][0]['code']], ['out_of_scope', 'outside_coverage'])

    incomplete_place_req = deepcopy(normal_req)
    incomplete_place_req['query_id'] = 'Q-incomplete-place'
    incomplete_place_req['conditions']['destination'] = dict(name='虹桥')
    code, out, err = run_cli(json.dumps(incomplete_place_req, ensure_ascii=False))
    inc_res = json.loads(out)
    assert_contract_valid(incomplete_place_req, inc_res)
    check(checks, '未选具体地点退出码 0', code, 0)
    check(checks, '未选具体地点转 needs_input', [inc_res['overall_state'], inc_res['field_issues'][0]['field']], ['needs_input', 'destination'])

    # 5. 多方案 CLI 端到端与排序分组（samples/multi-plan）
    code, out, err = run_cli(
        json.dumps(multi_req, ensure_ascii=False),
        '--mode',
        'query',
        '--data',
        str(MULTI_DIR / 'plan-data.json'),
    )
    check(checks, '多方案费用排序 CLI 退出码 0', code, 0)
    check(checks, '多方案费用排序 CLI stderr 空', err, '')
    multi_fare_res = json.loads(out)
    assert_contract_valid(multi_req, multi_fare_res)
    check(checks, '多方案仅纳入目标方向 3 个版本并隔离其他方向',
          [v['plan_id'] for v in multi_fare_res['version_refs']],
          ['P-DEMO-A', 'P-DEMO-B', 'P-DEMO-C'])
    check(checks, '多方案来源仅含已读取方向且排除 E-DEMO-99',
          [s['evidence_id'] for s in multi_fare_res['sources']],
          ['E-DEMO-01', 'E-DEMO-02', 'E-DEMO-03'])
    check(checks, '多方案按费用排序并将未知费用归入 unranked',
          multi_fare_res['ranking'],
          dict(preferences_used=['total_fare_fen'], ranked=['I-DEMO-B1', 'I-DEMO-A1'], unranked=['I-DEMO-C1']))

    # 6. 多方案直接调用 run_query 覆盖多种偏好、身份、截止时间及状态聚合优先级
    req_empty_pref = deepcopy(multi_req)
    req_empty_pref['query_id'] = 'Q-multi-default'
    req_empty_pref['conditions']['preferences'] = []
    res_default = run_query(req_empty_pref, multi_data)
    assert_contract_valid(req_empty_pref, res_default)
    check(checks, '多方案空偏好按耗时排序且未知费用仍参与耗时排名',
          res_default['ranking'],
          dict(preferences_used=['duration_s'], ranked=['I-DEMO-A1', 'I-DEMO-C1', 'I-DEMO-B1'], unranked=[]))

    req_walk = deepcopy(multi_req)
    req_walk['query_id'] = 'Q-multi-walk'
    req_walk['conditions']['preferences'] = ['walk_distance_m']
    res_walk = run_query(req_walk, multi_data)
    assert_contract_valid(req_walk, res_walk)
    check(checks, '多方案按步行距离排序',
          res_walk['ranking'],
          dict(preferences_used=['walk_distance_m'], ranked=['I-DEMO-B1', 'I-DEMO-C1', 'I-DEMO-A1'], unranked=[]))

    req_multi_pref = deepcopy(multi_req)
    req_multi_pref['query_id'] = 'Q-multi-tie'
    req_multi_pref['conditions']['preferences'] = ['transfer_count', 'duration_s']
    res_tie = run_query(req_multi_pref, multi_data)
    assert_contract_valid(req_multi_pref, res_tie)
    check(checks, '多方案按换乘与耗时复合偏好排序',
          res_tie['ranking'],
          dict(preferences_used=['transfer_count', 'duration_s'], ranked=['I-DEMO-B1', 'I-DEMO-A1', 'I-DEMO-C1'], unranked=[]))

    req_visitor = deepcopy(multi_req)
    req_visitor['query_id'] = 'Q-multi-visitor'
    req_visitor['conditions']['identity_category'] = 'visitor'
    req_visitor['conditions']['preferences'] = ['duration_s']
    res_visitor = run_query(req_visitor, multi_data)
    assert_contract_valid(req_visitor, res_visitor)
    check(checks, '多方案中受限方案资格不符时保留其余适用方案',
          [res_visitor['overall_state'], res_visitor['coverage_complete'],
           {c['plan_id']: c['state'] for c in res_visitor['candidate_outcomes']},
           res_visitor['ranking']['ranked']],
          ['results', True, {'P-DEMO-A': 'ineligible', 'P-DEMO-B': 'applicable', 'P-DEMO-C': 'applicable'},
           ['I-DEMO-C1', 'I-DEMO-B1']])

    req_multi_no_id = deepcopy(multi_req)
    req_multi_no_id['query_id'] = 'Q-multi-no-id'
    req_multi_no_id['conditions']['identity_category'] = None
    res_multi_no_id = run_query(req_multi_no_id, multi_data)
    assert_contract_valid(req_multi_no_id, res_multi_no_id)
    check(checks, '身份留空时只比较不限身份的方案，费用未知的行程仍可查看',
          [res_multi_no_id['overall_state'], res_multi_no_id['coverage_complete'],
           res_multi_no_id['can_add_identity'], res_multi_no_id['ranking'],
           [v['plan_id'] for v in res_multi_no_id['version_refs']],
           [s['evidence_id'] for s in res_multi_no_id['sources']]],
          ['results', False, True, dict(preferences_used=['total_fare_fen'],
           ranked=['I-DEMO-B1'], unranked=['I-DEMO-C1']), ['P-DEMO-B', 'P-DEMO-C'],
           ['E-DEMO-02', 'E-DEMO-03']])
    public_data = dict(multi_data, plans=[p for p in multi_data['plans'] if p['plan_id'] == 'P-DEMO-B'])
    public_only = run_query(req_multi_no_id, public_data)
    check(checks, '只有不限身份的线路时不提示补身份',
          [public_only['overall_state'], public_only['coverage_complete'], public_only.get('can_add_identity', False)],
          ['results', True, False])

    req_multi_deadline = deepcopy(multi_req)
    req_multi_deadline['query_id'] = 'Q-multi-deadline'
    req_multi_deadline['conditions']['preferences'] = ['duration_s']
    req_multi_deadline['conditions']['latest_arrival_at'] = '2026-11-02T19:28:00+08:00'
    res_deadline = run_query(req_multi_deadline, multi_data)
    assert_contract_valid(req_multi_deadline, res_deadline)
    outcome_b = next(c for c in res_deadline['candidate_outcomes'] if c['plan_id'] == 'P-DEMO-B')
    check(checks, '多方案带截止时间：A/C 适用，B 不可行并附诊断',
          [res_deadline['overall_state'], res_deadline['ranking']['ranked'],
           outcome_b['state'], outcome_b['diagnosis']['shortfall_s'], outcome_b['diagnosis']['trial_status']],
          ['results', ['I-DEMO-A1', 'I-DEMO-C1'], 'ineligible', 240, 'no_feasible_same_day_departure'])

    # 7. 多方案部分失败、来源缺失降级、聚合优先级（service_failed > data_insufficient > no_match）
    partial_fail_data = deepcopy(multi_data)
    partial_fail_data['plans'][1]['walks'][0].update(state='failed', duration_s=None, distance_m=None)
    res_partial_fail = run_query(req_empty_pref, partial_fail_data)
    assert_contract_valid(req_empty_pref, res_partial_fail)
    check(checks, '多方案部分步行失败仍返回 results 且标记 coverage_complete=false',
          [res_partial_fail['overall_state'], res_partial_fail['coverage_complete'],
           res_partial_fail['ranking']['ranked'], res_partial_fail['recovery']],
          ['results', False, ['I-DEMO-A1', 'I-DEMO-C1'], dict(action='retry_query', stage='walking')])

    missing_src_data = deepcopy(multi_data)
    missing_src_data['plans'][2]['source_refs'] = ['E-MISSING']
    res_missing_src = run_query(req_empty_pref, missing_src_data)
    assert_contract_valid(req_empty_pref, res_missing_src)
    outcome_c = next(c for c in res_missing_src['candidate_outcomes'] if c['plan_id'] == 'P-DEMO-C')
    check(checks, '来源依据缺失的候选降级为 data_insufficient 不泄露行程',
          [res_missing_src['overall_state'], res_missing_src['coverage_complete'],
           outcome_c['state'], outcome_c['itinerary'], res_missing_src['ranking']['ranked']],
          ['results', False, 'data_insufficient', None, ['I-DEMO-A1', 'I-DEMO-B1']])

    prio_fail_data = deepcopy(multi_data)
    prio_fail_data['plans'][0]['legs'][0]['calendar']['exceptions']['2026-11-02'] = 'stop'  # A: ineligible
    prio_fail_data['plans'][1]['walks'][0].update(state='failed', duration_s=None, distance_m=None)  # B: service_failed
    prio_fail_data['plans'][2]['eligibility_state'] = 'missing'  # C: data_insufficient
    res_prio_fail = run_query(req_empty_pref, prio_fail_data)
    assert_contract_valid(req_empty_pref, res_prio_fail)
    check(checks, '无适用行程时 service_failed 优先于 data_insufficient 与 ineligible',
          [res_prio_fail['overall_state'], res_prio_fail['coverage_complete'],
           {c['plan_id']: c['state'] for c in res_prio_fail['candidate_outcomes']}],
          ['service_failed', False, {'P-DEMO-A': 'ineligible', 'P-DEMO-B': 'service_failed', 'P-DEMO-C': 'data_insufficient'}])

    prio_insuff_data = deepcopy(multi_data)
    prio_insuff_data['plans'][0]['legs'][0]['calendar']['exceptions']['2026-11-02'] = 'stop'  # A: ineligible
    prio_insuff_data['plans'][1]['legs'][0]['calendar']['exceptions']['2026-11-02'] = 'stop'  # B: ineligible
    prio_insuff_data['plans'][2]['eligibility_state'] = 'missing'  # C: data_insufficient
    res_prio_insuff = run_query(req_empty_pref, prio_insuff_data)
    assert_contract_valid(req_empty_pref, res_prio_insuff)
    check(checks, '无服务失败且含资料不足时返回 data_insufficient 并保留全部候选原因',
          [res_prio_insuff['overall_state'], res_prio_insuff['coverage_complete'],
           {c['plan_id']: c['state'] for c in res_prio_insuff['candidate_outcomes']}],
          ['data_insufficient', False, {'P-DEMO-A': 'ineligible', 'P-DEMO-B': 'ineligible', 'P-DEMO-C': 'data_insufficient'}])

    all_stopped_data = deepcopy(multi_data)
    for idx in range(3):
        all_stopped_data['plans'][idx]['legs'][0]['calendar']['exceptions']['2026-11-02'] = 'stop'
    res_all_stopped = run_query(req_empty_pref, all_stopped_data)
    assert_contract_valid(req_empty_pref, res_all_stopped)
    check(checks, '全部候选完整筛选均停运时返回 no_match 且 coverage_complete=true',
          [res_all_stopped['overall_state'], res_all_stopped['coverage_complete'],
           len(res_all_stopped['candidate_outcomes'])],
          ['no_match', True, 3])

    only_unknown_fare_data = deepcopy(multi_data)
    only_unknown_fare_data['plans'] = [only_unknown_fare_data['plans'][2]]
    res_only_unranked = run_query(multi_req, only_unknown_fare_data)
    assert_contract_valid(multi_req, res_only_unranked)
    check(checks, '仅有未知费用方案按费用排序时仍为 results 且归入 unranked',
          [res_only_unranked['overall_state'], res_only_unranked['ranking']],
          ['results', dict(preferences_used=['total_fare_fen'], ranked=[], unranked=['I-DEMO-C1'])])

    # 8. 使用临时资料文件验证单方案 CLI 异常状态与重复 plan_id 拦截
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)

        stopped_data = deepcopy(normal_data)
        stopped_data['plans'][0]['legs'][0]['calendar']['exceptions']['2026-11-02'] = 'stop'
        stopped_path = tmp / 'stopped.json'
        stopped_path.write_text(json.dumps(stopped_data, ensure_ascii=False), encoding='utf-8')
        code, out, err = run_cli(json.dumps(normal_req, ensure_ascii=False), '--data', str(stopped_path))
        res = json.loads(out)
        assert_contract_valid(normal_req, res)
        check(checks, '停运场景返回 no_match', [code, err, res['overall_state'], res['coverage_complete']], [0, '', 'no_match', True])

        insuff_data = deepcopy(normal_data)
        insuff_data['plans'][0]['eligibility_state'] = 'missing'
        insuff_path = tmp / 'insuff.json'
        insuff_path.write_text(json.dumps(insuff_data, ensure_ascii=False), encoding='utf-8')
        code, out, err = run_cli(json.dumps(normal_req, ensure_ascii=False), '--data', str(insuff_path))
        res = json.loads(out)
        assert_contract_valid(normal_req, res)
        check(checks, '资格依据缺失返回 data_insufficient', [code, err, res['overall_state'], res['coverage_complete']], [0, '', 'data_insufficient', False])

        failed_data = deepcopy(normal_data)
        failed_data['plans'][0]['walks'][0].update(state='failed', duration_s=None, distance_m=None)
        failed_path = tmp / 'failed.json'
        failed_path.write_text(json.dumps(failed_data, ensure_ascii=False), encoding='utf-8')
        code, out, err = run_cli(json.dumps(normal_req, ensure_ascii=False), '--data', str(failed_path))
        res = json.loads(out)
        assert_contract_valid(normal_req, res)
        check(checks, '首段步行失败返回 service_failed', [code, err, res['overall_state'], res['coverage_complete']], [0, '', 'service_failed', False])

        dup_data = deepcopy(normal_data)
        dup_data['plans'].append(deepcopy(dup_data['plans'][0]))
        dup_path = tmp / 'dup.json'
        dup_path.write_text(json.dumps(dup_data, ensure_ascii=False), encoding='utf-8')
        check_cli_error(checks, '重复 plan_id 资料文件拒绝加载', json.dumps(normal_req), 3, 'DATA_LOAD_FAILED', '--data', str(dup_path))

    # 9. trial 模式（诊断筛选 evaluate 与确认采纳 confirm）
    dl_req = examples['deadline_blocked']['request']

    # 9.1 evaluate：准时可采纳
    code, out, err = run_cli(
        json.dumps(dict(mode='trial', payload=dict(action='evaluate', request=dl_req, confirmed_at='2026-11-02T17:47:00+08:00')), ensure_ascii=False)
    )
    ev_ok = json.loads(out)
    assert_contract_valid(dl_req, ev_ok['query_response'])
    check(checks, 'trial evaluate 17:47 筛选出可采纳候选', [code, err, ev_ok['adjustment_options'], ev_ok['adjustment_issues']], [0, '', ['C-DEMO-A'], []])

    # 9.2 evaluate：建议过时
    code, out, err = run_cli(
        json.dumps(dict(mode='trial', payload=dict(action='evaluate', request=dl_req, confirmed_at='2026-11-02T17:49:00+08:00')), ensure_ascii=False)
    )
    ev_stale = json.loads(out)
    check(checks, 'trial evaluate 17:49 排除过时建议', [code, err, ev_stale['adjustment_options'], ev_stale['adjustment_issues'][0]['code']], [0, '', [], 'departure_in_past'])

    # 9.3 evaluate：earliest 模式下自动识别最早离开下界
    dl_earliest_req = deepcopy(dl_req)
    dl_earliest_req['conditions']['departure_mode'] = 'earliest'
    code, out, err = run_cli(
        json.dumps(dict(mode='trial', payload=dict(action='evaluate', request=dl_earliest_req, confirmed_at='2026-11-02T17:45:00+08:00')), ensure_ascii=False)
    )
    ev_bound = json.loads(out)
    check(checks, 'trial evaluate 排除早于最早离开下界的建议', [code, err, ev_bound['adjustment_options'], ev_bound['adjustment_issues'][0]['code']], [0, '', [], 'before_earliest_departure'])

    # 9.4 evaluate：当日无可行提前班次
    dl_unr_req = deepcopy(dl_req)
    dl_unr_req['query_id'] = 'Q-dl-unr'
    dl_unr_req['conditions']['latest_arrival_at'] = '2026-11-02T18:00:00+08:00'
    code, out, err = run_cli(
        json.dumps(dict(mode='trial', payload=dict(action='evaluate', request=dl_unr_req, confirmed_at='2026-11-02T17:45:00+08:00')), ensure_ascii=False)
    )
    ev_unr = json.loads(out)
    check(checks, 'trial evaluate 当日无可行班次记入 adjustment_issues', [code, err, ev_unr['adjustment_options'], ev_unr['adjustment_issues'][0]['code']], [0, '', [], 'no_feasible_same_day_departure'])

    # 9.5 confirm：准时采纳并完整重算
    confirm_payload = dict(
        action='confirm',
        request=dl_req,
        suggested_departure_at='2026-11-02T17:48:00+08:00',
        confirmed_at='2026-11-02T17:47:00+08:00',
        target_plan_id='P-DEMO-A',
        expected_version_id='V-DEMO-A1',
    )
    code, out, err = run_cli(json.dumps(confirm_payload, ensure_ascii=False), '--mode', 'trial')
    cf_ok = json.loads(out)
    expected_adj_req = dict(query_id='Q-deadline_blocked-adj', request_revision=2, conditions=cf_ok['adjusted_conditions'])
    assert_contract_valid(expected_adj_req, cf_ok['query_response'])
    check(
        checks,
        'trial confirm 17:47 采纳并完整重算通过',
        [code, err, cf_ok['trial_decision'], cf_ok['applied'], cf_ok['version_changed'],
         cf_ok['verification']['itinerary']['selected_trips'], cf_ok['verification']['itinerary']['arrive_at'],
         cf_ok['verification']['arrival_margin_s']],
        [0, '', 'applied', True, False, ['A1800', 'B1845'], '2026-11-02T19:15:00+08:00', 0],
    )

    # 9.6 confirm：17:49 过时拒绝并保留原条件
    stale_payload = dict(confirm_payload, confirmed_at='2026-11-02T17:49:00+08:00')
    code, out, err = run_cli(json.dumps(stale_payload, ensure_ascii=False), '--mode', 'trial')
    cf_stale = json.loads(out)
    check(
        checks,
        'trial confirm 17:49 过时拒绝且保留原条件',
        [code, err, cf_stale['trial_decision'], cf_stale['applied'], cf_stale['rejection_reasons'][0]['code'],
         cf_stale['preserved_conditions'], cf_stale['query_response']],
        [0, '', 'rejected', False, 'departure_in_past', dl_req['conditions'], None],
    )

    # 9.7 confirm：违反最早离开下界拒绝
    bound_payload = dict(confirm_payload, earliest_departure_at='2026-11-02T17:50:00+08:00')
    code, out, err = run_cli(json.dumps(bound_payload, ensure_ascii=False), '--mode', 'trial')
    cf_bound = json.loads(out)
    check(
        checks,
        'trial confirm 违反最早离开下界拒绝',
        [code, err, cf_bound['trial_decision'], cf_bound['rejection_reasons'][0]['code']],
        [0, '', 'rejected', 'before_earliest_departure'],
    )

    # 9.8 confirm：发布新版本后旧试算失效，按新版重算返回 not_applicable
    with tempfile.TemporaryDirectory() as tmpdir:
        v2_data = deepcopy(normal_data)
        v2_data['plans'][0]['version_id'] = 'V-DEMO-A2'
        v2_data['plans'][0]['itinerary_id'] = 'I-DEMO-A2'
        v2_data['plans'][0]['legs'][0]['trips'] = [v2_data['plans'][0]['legs'][0]['trips'][1]]  # 移除 A1800
        v2_path = Path(tmpdir) / 'v2.json'
        v2_path.write_text(json.dumps(v2_data, ensure_ascii=False), encoding='utf-8')
        code, out, err = run_cli(json.dumps(confirm_payload, ensure_ascii=False), '--mode', 'trial', '--data', str(v2_path))
        cf_v2 = json.loads(out)
        check(
            checks,
            'trial confirm 检测版本更新并按新版重算返回 not_applicable',
            [code, err, cf_v2['trial_decision'], cf_v2['version_changed'], cf_v2['current_version_id'], cf_v2['verification']],
            [0, '', 'not_applicable', True, 'V-DEMO-A2', None],
        )

    # 10. timetable 模式（单门课、两门相邻课、教室映射表及 MappingError 缺项处理）
    tt_dir = ROOT.parent / 'timetable-mapping'
    tt_courses = load_json(tt_dir / 'samples/cross-campus/courses.json')
    tt_single_exp = load_json(tt_dir / 'samples/cross-campus/single-course-expected.json')
    tt_between_exp = load_json(tt_dir / 'samples/cross-campus/between-courses-expected.json')
    tt_fixtures = load_json(tt_dir / 'fixtures.json')
    tt_by_code = {c['courseCode']: c for c in tt_fixtures['courses']}

    # 10.1 单门课（已有起点和出发时刻 -> query_ready）
    tt_single_ready_payload = dict(
        action='single',
        after_date=tt_courses['after_date'],
        target_course=tt_courses['raw_courses'][1],
        academic_calendar=tt_courses['academic_calendar'],
        campus_period_clock=tt_courses['campus_period_clock'],
        known_conditions=tt_single_exp['interface_examples']['with_known_origin_and_departure']['request']['known_conditions'],
        query_id='Q-TT-SINGLE-READY',
        request_revision=1,
    )
    code, out, err = run_cli(json.dumps(dict(mode='timetable', payload=tt_single_ready_payload), ensure_ascii=False))
    tt_sr = json.loads(out)
    check(
        checks,
        'timetable 单门课已有出发条件返回 query_ready 且与样例包一致',
        [code, err, tt_sr['state'], tt_sr['mapping_result'], tt_sr['condition_origins'], tt_sr['place_precision']],
        [0, '', 'query_ready', tt_single_exp['mapping_output'],
         dict(origin='user', departure_at='user', destination='course', latest_arrival_at='course'),
         dict(origin='campus', destination='campus')],
    )

    # 10.2 单门课（缺出发时刻 -> needs_input 补问）
    tt_single_missing_dep = deepcopy(tt_single_ready_payload)
    tt_single_missing_dep['known_conditions']['departure_at'] = None
    code, out, err = run_cli(json.dumps(tt_single_missing_dep, ensure_ascii=False), '--mode', 'timetable')
    tt_sm = json.loads(out)
    check(
        checks,
        'timetable 单门课缺出发钟点返回 needs_input 并保留到课时间',
        [code, err, tt_sm['state'], tt_sm['clarification']['field'], tt_sm['form_conditions']['latest_arrival_at']],
        [0, '', 'needs_input', 'departure_at', '2026-11-06T14:00:00+08:00'],
    )

    # 10.3 单门课提供教室→乘车点映射表时提升精度为 building
    tt_single_mapped = deepcopy(tt_single_ready_payload)
    tt_single_mapped['room_stop_map'] = {
        '1:3102': dict(place_id='STOP-SP-3102', name='四平路测试教学楼乘车点', longitude=121.02, latitude=31.02, coordinate_system='GCJ-02')
    }
    code, out, err = run_cli(json.dumps(tt_single_mapped, ensure_ascii=False), '--mode', 'timetable')
    tt_map_res = json.loads(out)
    check(
        checks,
        'timetable 命中 room_stop_map 时精度升为 building',
        [code, err, tt_map_res['place_precision']['destination'], tt_map_res['form_conditions']['destination']['place_id']],
        [0, '', 'building', 'STOP-SP-3102'],
    )

    # 10.4 两门相邻跨校区课 -> query_ready
    tt_between_payload = dict(
        action='between',
        after_date=tt_courses['after_date'],
        previous_course=tt_courses['raw_courses'][0],
        target_course=tt_courses['raw_courses'][1],
        academic_calendar=tt_courses['academic_calendar'],
        campus_period_clock=tt_courses['campus_period_clock'],
        known_conditions=tt_between_exp['interface_example']['request']['known_conditions'],
        query_id='Q-TT-BETWEEN-READY',
        request_revision=1,
    )
    code, out, err = run_cli(json.dumps(dict(mode='timetable', payload=tt_between_payload), ensure_ascii=False))
    tt_bt = json.loads(out)
    check(
        checks,
        'timetable 两门相邻跨校区课返回 query_ready 且与样例包一致',
        [code, err, tt_bt['state'], tt_bt['departure_intent'], tt_bt['mapping_result'],
         tt_bt['form_conditions']['departure_mode'], tt_bt['condition_origins']['departure_at']],
        [0, '', 'query_ready', 'scheduled', tt_between_exp['mapping_output'], 'earliest', 'course'],
    )

    # 10.5 倒序选课、缺节次时刻表、classTime 缺失分别映射为 needs_input / data_insufficient
    tt_rev = dict(tt_between_payload, previous_course=tt_courses['raw_courses'][1], target_course=tt_courses['raw_courses'][0])
    code, out, err = run_cli(json.dumps(tt_rev, ensure_ascii=False), '--mode', 'timetable')
    tt_rev_res = json.loads(out)
    check(checks, 'timetable 倒序选课返回 needs_input/mapping_error', [code, err, tt_rev_res['state'], tt_rev_res['field_issues'][0]['code']], [0, '', 'needs_input', 'mapping_error'])

    tt_no_clock = dict(action='single', after_date='2026-11-01', target_course=tt_by_code['300401'])
    code, out, err = run_cli(json.dumps(tt_no_clock, ensure_ascii=False), '--mode', 'timetable')
    tt_nc_res = json.loads(out)
    check(checks, 'timetable 缺校区节次时刻返回 data_insufficient', [code, err, tt_nc_res['state'], tt_nc_res['field_issues'][0]['code']], [0, '', 'data_insufficient', 'missing_period_clock'])

    tt_no_ct = dict(action='single', after_date='2026-11-01', target_course=tt_by_code['400501'])
    code, out, err = run_cli(json.dumps(tt_no_ct, ensure_ascii=False), '--mode', 'timetable')
    tt_nct_res = json.loads(out)
    check(checks, 'timetable 缺 classTime 返回 needs_input', [code, err, tt_nct_res['state'], tt_nct_res['field_issues'][0]['code']], [0, '', 'needs_input', 'mapping_error'])

    # 11. 协议与参数错误（非 0 退出码 + stderr JSON 错误码）
    check_cli_error(checks, 'trial confirm 缺 confirmed_at', json.dumps(dict(mode='trial', payload=dict(action='confirm', request=dl_req, suggested_departure_at='2026-11-02T17:48:00+08:00'))), 2, 'INVALID_REQUEST')
    check_cli_error(checks, 'timetable 缺 after_date', json.dumps(dict(mode='timetable', payload=dict(action='single', target_course=tt_by_code['101019']))), 2, 'INVALID_REQUEST')
    check_cli_error(checks, '空 stdin', '', 2, 'EMPTY_STDIN')
    check_cli_error(checks, '非法 JSON', '{bad', 2, 'INVALID_JSON')
    check_cli_error(checks, '顶层数组', '[1, 2]', 2, 'INVALID_REQUEST_ENVELOPE')
    check_cli_error(checks, '未知 mode', json.dumps(dict(mode='unknown', payload={})), 2, 'INVALID_MODE')
    check_cli_error(checks, 'mode 冲突', json.dumps(dict(mode='trial', payload={})), 2, 'MODE_CONFLICT', '--mode', 'query')
    check_cli_error(checks, '缺少 query_id', json.dumps(dict(request_revision=1, conditions={})), 2, 'INVALID_REQUEST')
    check_cli_error(checks, '非法 CLI 参数', '{}', 2, 'INVALID_ARGS', '--unknown-flag')
    check_cli_error(checks, '资料文件不存在', json.dumps(normal_req), 3, 'DATA_LOAD_FAILED', '--data', str(ROOT / 'samples/normal/not-exists.json'))

    print(f'{len(checks)}/{len(checks)} run_query CLI and multi-plan checks passed')


if __name__ == '__main__':
    main()
