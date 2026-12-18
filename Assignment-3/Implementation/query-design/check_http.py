"""用隔离的 Express 服务复测多方案查询、双课转换及同次攻略。仅连接本机。"""
from contextlib import contextmanager
from pathlib import Path
import json
import os
import socket
import subprocess
import tempfile
from urllib.request import ProxyHandler, Request, build_opener

from check_run_query import assert_contract_valid, load_json

ROOT = Path(__file__).resolve().parent
SERVER = ROOT.parent / 'server'
DEMO = ROOT / 'data/demo-route.json'
MULTI = ROOT / 'samples/multi-plan/plan-data.json'
EXPECTED = ROOT / 'data/expected'
LOCAL = build_opener(ProxyHandler({}))


def check(label, actual, expected):
    if actual != expected:
        raise AssertionError(f'{label}: {actual!r} != {expected!r}')


@contextmanager
def service(plan_data):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    url = f'http://127.0.0.1:{port}'

    def call(path, body=None, token=None, status=200):
        headers = {'Content-Type': 'application/json'}
        if token:
            headers['Authorization'] = f'Bearer {token}'
        data = json.dumps(body).encode() if body is not None else None
        with LOCAL.open(Request(url + path, data, headers), timeout=15) as response:
            check(path, response.status, status)
            return json.load(response)

    with tempfile.TemporaryDirectory() as tmp:
        env = dict(os.environ, PORT=str(port), JISHICHUFA_PLAN_DATA=str(plan_data),
                   JIGO_FEEDBACK_DB=str(Path(tmp) / 'feedback.sqlite'))
        with subprocess.Popen(['node', 'server.js'], cwd=SERVER, env=env, stdout=subprocess.PIPE) as process:
            try:
                if url.encode() not in process.stdout.readline():
                    raise RuntimeError('Express 启动失败，请在 server 目录执行 npm ci 并检查 Node.js 版本')
                check('健康检查', call('/health'), {'status': 'ok'})
                yield call
            finally:
                process.terminate()


def query(call, request):
    result = call('/api/v1/queries', request)
    assert_contract_valid(request, result)
    print(request['query_id'], result['result_id'], result['overall_state'], result['ranking']['ranked'])
    return result


def check_multi(call):
    sample = load_json(MULTI.with_name('query-request.json'))
    duration = load_json(ROOT / 'samples/normal/query-request.json')
    check('两种排序仅偏好不同', duration['conditions'], dict(sample['conditions'], preferences=['duration_s']))
    result = query(call, duration)
    check('耗时排名', result['ranking'], dict(preferences_used=['duration_s'],
          ranked=['I-DEMO-A1', 'I-DEMO-C1', 'I-DEMO-B1'], unranked=[]))
    check('排除其他方向来源', sorted(s['evidence_id'] for s in result['sources']),
          ['E-DEMO-01', 'E-DEMO-02', 'E-DEMO-03'])
    trips = {c['plan_id']: c['itinerary'] for c in result['candidate_outcomes']}
    check('班次、到达、耗时与费用', {
        pid: (it['selected_trips'], it['arrive_at'][11:16], it['duration_s'], it['total_fare_fen'])
        for pid, it in trips.items()
    }, {
        'P-DEMO-A': (['A1810', 'B1855'], '19:25', 5700, 1000),
        'P-DEMO-C': (['C1810', 'C1858'], '19:28', 5880, None),
        'P-DEMO-B': (['D1815'], '19:32', 6120, 800),
    })
    check('C 的已知小计', trips['P-DEMO-C']['known_fare_subtotal_fen'], 600)
    check('费用排名', query(call, sample)['ranking'], dict(preferences_used=['total_fare_fen'],
          ranked=['I-DEMO-B1', 'I-DEMO-A1'], unranked=['I-DEMO-C1']))
    visitor = query(call, dict(duration, query_id='Q-visitor',
                               conditions=dict(duration['conditions'], identity_category='visitor')))
    check('访客资格', {c['plan_id']: c['state'] for c in visitor['candidate_outcomes']},
          {'P-DEMO-A': 'ineligible', 'P-DEMO-B': 'applicable', 'P-DEMO-C': 'applicable'})
    check('访客排名', visitor['ranking']['ranked'], ['I-DEMO-C1', 'I-DEMO-B1'])
    missing = query(call, dict(duration, query_id='Q-missing',
                               conditions=dict(duration['conditions'], identity_category=None)))
    check('身份留空先返回公共交通', (missing['overall_state'], missing['can_add_identity'],
          missing['conditions']['identity_category'], missing['ranking']['ranked']),
          ('results', True, None, ['I-DEMO-C1', 'I-DEMO-B1']))


def check_page_records(call):
    """重放页面模块保存的双课请求。保留历史记录原貌，核对班次耗时一致且票价排名对齐当前预期。"""
    records = load_json(ROOT.parents[1] / 'Reports/ChengxianWu/a3-s3/express-s3b.json')
    sample = load_json(EXPECTED / '01-timetable-cross-campus.json')
    expected_candidates = sample['expected_output']['candidates']
    for key in ('ranking_by_duration', 'ranking_by_fare'):
        ranking = sample['expected_output'][key]
        conditions = dict(sample['query_request_by_duration']['conditions'], preferences=ranking['preferences_used'])
        matches = [r for r in records if r['request']['conditions'] == conditions]
        check(f'{key} 记录数', len(matches), 1)
        request, original = matches[0]['request'], matches[0]['response']
        check('原请求 HTTP 状态', matches[0]['status'], 200)
        assert_contract_valid(request, original)
        replay = query(call, request)
        check('重查生成新结果', replay['result_id'] != original['result_id'], True)
        for field in ('overall_state', 'coverage_complete'):
            check(f"{request['query_id']} {field}", replay[field], original[field])
        # 记录之后新增的方案只追加在末尾，记录中已有方案的版本、来源与行程保持不变。
        recorded = [v['plan_id'] for v in original['version_refs']]
        check(f"{request['query_id']} version_refs", replay['version_refs'],
              original['version_refs'] + [v for v in sample['expected_output']['version_refs'] if v['plan_id'] not in recorded])
        check(f"{request['query_id']} sources 保留原记录", [s for s in original['sources'] if s not in replay['sources']], [])
        check(f"{request['query_id']} ranking", replay['ranking'], ranking)
        orig_by_plan = {c['plan_id']: c for c in original['candidate_outcomes']}
        replay_by_plan = {c['plan_id']: c for c in replay['candidate_outcomes']}
        check(f"{request['query_id']} 候选方案集合", list(replay_by_plan),
              [v['plan_id'] for v in sample['expected_output']['version_refs']])
        for pid, orig_cand in orig_by_plan.items():
            cand = replay_by_plan[pid]
            for field in ('version_id', 'state', 'reasons'):
                check(f"{request['query_id']} {pid} {field}", cand[field], orig_cand[field])
            for field in ('selected_trips', 'steps', 'arrive_at', 'duration_s', 'walk_distance_m', 'transfer_count'):
                check(f"{request['query_id']} {pid} {field}", cand['itinerary'][field], orig_cand['itinerary'][field])
            for field in ('known_fare_subtotal_fen', 'total_fare_fen', 'fare_complete'):
                check(f"{request['query_id']} {pid} {field}", cand['itinerary'][field], expected_candidates[pid][field])


def check_timetable(call):
    sample = load_json(EXPECTED / '01-timetable-cross-campus.json')
    expected = sample['expected_output']
    courses = load_json(ROOT.parent / 'timetable-mapping/samples/cross-campus/courses.json')
    imported = call('/api/v1/timetables/imports', {'courses': courses['imported_courses']}, status=201)
    previous, target = imported['courses']
    selection = dict(query_id='Q-PAIR', request_revision=1,
                     previous_course_session_id=previous['course_session_id'],
                     target_course_session_id=target['course_session_id'],
                     known_conditions=sample['timetable_request']['known_conditions'])
    prepared = call(f"/api/v1/timetables/{imported['timetable_id']}/conditions", selection,
                    imported['timetable_access']['token'])
    fields = dict(prepared['mapping_result'], state=prepared['state'], place_precision=prepared['place_precision'])
    for key, value in sample['expected_timetable_output'].items():
        check(key, fields[key], value)
    request = prepared['query_request']
    public = query(call, dict(request, query_id='Q-PUBLIC',
                              conditions=dict(request['conditions'], identity_category=None)))
    check('课表未选身份时仅返回北安跨线与昌吉东路地铁', (public['can_add_identity'], public['ranking']['ranked']),
          (True, ['I-JD-SP-BEIAN-1', 'I-JD-SP-CJDL-METRO-1']))
    check('保留课表时间', public['conditions']['latest_arrival_at'], request['conditions']['latest_arrival_at'])
    student = query(call, request)
    check('双课排名', student['ranking'], expected['ranking_by_duration'])
    check('资料版本', student['version_refs'], expected['version_refs'])
    for candidate in student['candidate_outcomes']:
        trip = candidate['itinerary']
        guide_url = f"/api/v1/results/{student['result_id']}/guides?itinerary_id={trip['itinerary_id']}"
        guide = call(guide_url, token=student['result_access']['token'])
        if len([s for s in trip['steps'] if s['type'] == 'ride']) > 1:
            # 多段地铁方案先返回待选乘车段，再按第一段取攻略。
            check('多段方案返回待选乘车段', guide['state'], 'needs_selection')
            first = guide['segment_options'][0]
            guide = call(f"{guide_url}&step_index={first['step_index']}", token=student['result_access']['token'])
        check('攻略版本', guide['version_id'], trip['version_id'])
        check('攻略上下车点地址与方向', (bool(guide['boarding_point']['address']),
              bool(guide['alighting_point']['address']), bool(guide['direction'])), (True, True, True))
        if candidate['plan_id'] == 'P-JD-SP-TEACHER':
            check('教师班车攻略路线说明', guide['route_note'], '中环直达')
        values = dict(trip, state=candidate['state'], step_durations_s=[s['duration_s'] for s in trip['steps']],
                      reservation_state=guide['reservation']['status'])
        for key, value in expected['candidates'][candidate['plan_id']].items():
            check(f"{candidate['plan_id']} {key}", values[key], value)

    staff = query(call, dict(request, query_id='Q-STAFF', request_revision=2,
                             conditions=dict(request['conditions'], identity_category='staff')))
    # 切换身份后再读取学生攻略，核对每份结果均使用各自的身份和版本。
    for result, amount, status in [(staff, 200, 'not_required'), (student, 500, 'required')]:
        check('教师班车标题不混入预约规则', result['plan_display']['P-JD-SP-TEACHER']['name'], '嘉定—四平教师班车')
        check('已填写身份不再提示补充', result.get('can_add_identity', False), False)
        trips = {c['plan_id']: c['itinerary'] for c in result['candidate_outcomes']}
        for pid in ('P-JD-SP-SHUTTLE', 'P-JD-SP-TEACHER'):
            check(pid, trips[pid]['total_fare_fen'], amount)
            expected_status = status if pid == 'P-JD-SP-TEACHER' else 'not_required'
            check(f"{pid} 攻略初次显示的预约要求", result['plan_display'][pid]['reservation_state'], expected_status)
        trip = trips['P-JD-SP-TEACHER']
        index = next(i for i, step in enumerate(trip['steps']) if step['type'] == 'ride')
        body = dict(query_id=result['query_id'], request_revision=result['request_revision'],
                    itinerary_id=trip['itinerary_id'], step_index=index,
                    question='在哪上车，要预约吗？', guide_operation_id='ASK-' + result['query_id'])
        answer = call(f"/api/v1/results/{result['result_id']}/guide-answers", body, result['result_access']['token'])
        check('追问关联', (answer['result_id'], answer['version_id'], answer['source_refs']),
              (result['result_id'], trip['version_id'], trip['source_refs']))
        check('教师班车上车点和预约', (answer['boarding_point']['name'], answer['reservation']['status']),
              ('F楼南侧（复楼南侧）', status))
        if status == 'required':
            check('学生预约渠道', answer['reservation']['channel'], '微信「同济大学移动门户」小程序「班车预约」')
            standby = '未预约的学生可现场排队，临发车时仍有余座方可上车。'
            check('学生候补乘车说明', answer['reservation']['standby_note'], standby)
            for fact in (answer['reservation']['channel'], '提前预约', '6:00', '转诊单', '一次', standby):
                check(f'学生预约回答须包括{fact}', fact in answer['text'], True)
        else:
            check('教职工免预约', answer['reservation'], dict(status='not_required', channel=None, deadline_rule=None))
            check('教职工预约回答', '无需预约' in answer['text'], True)


def check_deadline(call):
    case = load_json(EXPECTED / '02-deadline-diagnosis-trial.json')['variants']['all_blocked_adjustable_1225_to_1345']
    request = case['request']
    fixed = query(call, request)
    check('超过截止时间', fixed['overall_state'], 'no_match')
    for candidate in fixed['candidate_outcomes']:
        diagnosis = candidate['diagnosis']
        trial = diagnosis['trial_adjustment']
        proof = trial['verification']
        actual = dict(diagnosis, suggested_departure_at=trial['suggested_departure_at'],
                      verification_arrive_at=proof['itinerary']['arrive_at'], arrival_margin_s=proof['arrival_margin_s'])
        for key, value in case['expected_output']['diagnoses'][candidate['plan_id']].items():
            check(key, actual[key], value)
    # 历史日期会同时触发过时提示，必须另有独立的最早离开限制。
    earliest = query(call, dict(request, query_id='Q-LOWER-BOUND',
                               conditions=dict(request['conditions'], departure_mode='earliest')))
    check('下界前的建议不可采纳', earliest['adjustment_options'], [])
    check('全部线路的下界判断',
          {i['plan_id'] for i in earliest['adjustment_issues'] if i['code'] == 'before_earliest_departure'},
          set(case['expected_output']['diagnoses']))


def check_hongqiao_guide(call):
    request = dict(
        query_id='Q-HQ-GUIDE-HTTP',
        request_revision=1,
        conditions=dict(
            origin=dict(place_id='CAMPUS-JD', name='同济大学嘉定校区',
                        longitude=121.21416, latitude=31.286012,
                        coordinate_system='GCJ-02', selection_source='manual'),
            destination=dict(place_id='HUB-HQ-RAIL', name='上海虹桥火车站',
                             longitude=121.320081, latitude=31.193964,
                             coordinate_system='GCJ-02', selection_source='manual'),
            departure_mode='fixed',
            departure_at='2026-12-04T15:55:00+08:00',
            timezone='Asia/Shanghai',
            identity_category='student',
            luggage='行李箱',
            preferences=['total_fare_fen'],
        ),
    )
    result = query(call, request)
    check('虹桥费用排序双方案均完整入榜', result['ranking'], dict(
        preferences_used=['total_fare_fen'],
        ranked=['I-JD-HQ-L11-METRO-1', 'I-JD-HQ-DZ1-METRO-1', 'I-JD-HQ-CJDL-METRO-1'], tie_breaker='duration_s',
        unranked=[],
    ))
    l11_trip = next(c['itinerary'] for c in result['candidate_outcomes'] if c['plan_id'] == 'P-JD-HQ-L11-METRO')
    check('11号线短驳免费且地铁10元总价完整', (l11_trip['fare_components'][0]['amount_fen'],
          l11_trip['total_fare_fen'], l11_trip['fare_complete']), (0, 1000, True))
    l11_disp = result['plan_display']['P-JD-HQ-L11-METRO']
    check('plan_display 输出地铁方向、站数与首末班',
          (l11_disp['leg_details']['LEG-JD-HQ-M11']['direction'],
           l11_disp['leg_details']['LEG-JD-HQ-M11']['stop_count'],
           l11_disp['leg_details']['LEG-JD-HQ-M11']['first_train'],
           l11_disp['leg_details']['LEG-JD-HQ-M11']['last_train']),
          ('往迪士尼方向', 16, '05:37', '22:11'))
    check('plan_display 输出优化后站名、地址与原官方称谓',
          (l11_disp['place_details']['STOP-JD-JIA3-B7']['name'],
           bool(l11_disp['place_details']['STOP-JD-JIA3-B7']['address']),
           l11_disp['place_details']['STOP-JD-JIA3-B7']['official_labels']),
          ('友园7号楼旁（嘉三路）', True, ['嘉三路近七号楼入口处']))
    token = result['result_access']['token']
    multi_guide = call(f"/api/v1/results/{result['result_id']}/guides?itinerary_id=I-JD-HQ-L11-METRO-1", token=token)
    check('多段攻略返回待选列表与每段方向站数',
          (multi_guide['state'], len(multi_guide['segment_options']),
           multi_guide['segment_options'][1]['direction'],
           multi_guide['segment_options'][1]['stop_count'],
           multi_guide['segment_options'][1]['boarding_point']['place_id'],
           multi_guide['segment_options'][1]['alighting_point']['place_id']),
          ('needs_selection', 3, '往迪士尼方向', 16, 'METRO-SH-AUTOCITY', 'METRO-JIANGSULU'))
    m11_step = multi_guide['segment_options'][1]['step_index']
    single_guide = call(
        f"/api/v1/results/{result['result_id']}/guides?itinerary_id=I-JD-HQ-L11-METRO-1&step_index={m11_step}",
        token=token,
    )
    check('指定步骤攻略返回地铁方向、站数、首末班与上下车站地址',
          (single_guide['state'], single_guide['direction'], single_guide['stop_count'],
           single_guide['first_train'], single_guide['last_train'],
           single_guide['boarding_point']['place_id'], bool(single_guide['boarding_point']['address']),
           single_guide['alighting_point']['place_id']),
          ('ready', '往迪士尼方向', 16, '05:37', '22:11', 'METRO-SH-AUTOCITY', True, 'METRO-JIANGSULU'))


if __name__ == '__main__':
    with service(MULTI) as multi:
        check_multi(multi)
    with service(DEMO) as demo:
        check_page_records(demo)
        check_timetable(demo)
        check_deadline(demo)
        check_hongqiao_guide(demo)
    print('多方案、身份、双课查询、攻略和到达期限 HTTP 核对通过')
