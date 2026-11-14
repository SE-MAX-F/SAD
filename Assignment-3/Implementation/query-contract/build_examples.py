"""从已核对算例生成查询交换样例；所有资料均为合成数据。"""
from copy import deepcopy
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parents[2]
TARGET = REPO / 'Assignment-2/Interfaces/query-examples.json'
calculation = json.loads((ROOT.parent/'query-design/results.json').read_text(encoding='utf-8'))

request = dict(query_id='Q-DEMO-01', request_revision=1, conditions=dict(
    origin=dict(place_id='O', name='测试起点O', longitude=121.0, latitude=31.0,
                coordinate_system='GCJ-02', selection_source='manual'),
    destination=dict(place_id='D', name='测试终点D', longitude=121.01, latitude=31.01,
                     coordinate_system='GCJ-02', selection_source='manual'),
    departure_at='2026-11-02T17:50:00+08:00', timezone='Asia/Shanghai',
    identity_category='student', luggage='携带行李', preferences=['duration_s']))

itinerary = deepcopy(calculation['examples']['normal']['itinerary'])
itinerary['itinerary_id'] = 'I-DEMO-A1'
itinerary['source_refs'] = ['E-DEMO-01']
itinerary['feedback_context'] = dict(plan_id='P-DEMO-A', viewed_version_id='V-DEMO-A1')
for step in itinerary['steps']:
    n = step['sequence']
    locations = [('O','S1'),('S1','S1'),('S1','S2'),('S2','S3'),('S3','S3'),('S3','S4'),('S4','D')]
    step['from'], step['to'] = locations[n-1]
    step['leg_id'] = {3:'L1',4:'W-MIDDLE',6:'L2'}.get(n)
    step['trip_id'] = step.get('trip_id')
    step['service_date'] = step.get('service_date')
    step['walk_estimate_id'] = f'WE-{n}' if step['type']=='walk' else None


def base(case_id):
    req = deepcopy(request)
    req['query_id'] = f'Q-{case_id}'
    response = dict(query_id=req['query_id'], request_revision=req['request_revision'],
        result_id=f'R-{case_id}', overall_state='results', conditions=deepcopy(req['conditions']),
        coverage_complete=True, field_issues=[],
        version_refs=[dict(plan_id='P-DEMO-A', version_id='V-DEMO-A1')],
        candidate_outcomes=[deepcopy(calculation['examples']['normal'])],
        ranking=dict(preferences_used=['duration_s'], ranked=['I-DEMO-A1'], unranked=[]),
        sources=[dict(evidence_id='E-DEMO-01', kind='synthetic', title='合成班次与费用',
                      reference='Assignment-3/Implementation/query-design/fixtures.json',
                      publisher='测试资料编制者',published_at='2026-10-31T09:00:00+08:00',
                      checked_at='2026-10-31T10:00:00+08:00',valid_from='2026-11-01',valid_to='2026-11-30')],
        explanation=dict(state='not_requested', result_id=f'R-{case_id}', text=None),
        recovery=dict(action='none', stage=None))
    response['candidate_outcomes'][0]['candidate_id'] = 'C-DEMO-A'
    response['candidate_outcomes'][0]['itinerary'] = deepcopy(itinerary)
    response['candidate_outcomes'][0]['itinerary']['query_id'] = req['query_id']
    return dict(case_id=case_id, data_setup='使用已核对正常合成行程；坐标和来源元数据仅用于字段示范。', request=req, response=response)


def no_itinerary(case, state, reason):
    response = case['response']
    response['overall_state'] = state
    response['candidate_outcomes'][0].update(state=state if state!='no_match' else 'ineligible', reasons=[reason], itinerary=None)
    response['ranking'].update(ranked=[], unranked=[])
    response['coverage_complete'] = state == 'no_match'


cases = []
cases.append(base('normal'))
for case_id, state, field, code, message in [
    ('missing','needs_input','departure_at','required','补填出发日期时间'),
    ('invalid','invalid_input','departure_at','invalid_datetime','提供合法日期时间'),
    ('ambiguous','needs_input','destination','ambiguous','选择虹桥火车站或具体航站楼'),
    ('unsupported','unsupported_condition','booking_request','not_supported','首版不提供购票或代预约，不支持该请求'),
    ('outside','out_of_scope','destination','outside_coverage','所选终点不在首版收录范围')
]:
    case = base(case_id)
    value = {'missing':None,'invalid':'2026-11-32T17:50:00+08:00','ambiguous':{'name':'虹桥'},
             'unsupported':True,'outside':{'name':'测试范围外地点'}}[case_id]
    case['request']['conditions'][field] = value
    r = case['response']
    r.update(conditions=None, overall_state=state, coverage_complete=False, version_refs=[], candidate_outcomes=[], sources=[])
    r['ranking'].update(preferences_used=[], ranked=[], unranked=[])
    r['field_issues'] = [dict(field=field, code=code, message=message)]
    r['recovery'] = dict(action='edit_conditions', stage='input')
    cases.append(case)

case = base('no_match')
no_itinerary(case,'no_match','已收录有效方案均不满足本次条件')
case['data_setup']='在基础合成资料中将本次日期设为停运，资料完整且服务正常。'
case['response']['recovery'] = dict(action='edit_conditions', stage='eligibility')
cases.append(case)
case = base('data_insufficient')
no_itinerary(case,'data_insufficient','资格依据缺失')
case['data_setup']='在基础合成资料中移除资格依据；不将其视为用户身份缺失。'
case['response']['recovery'] = dict(action='refresh_or_edit', stage='data')
cases.append(case)
case = base('data_service_failed')
no_itinerary(case,'service_failed','资料读取失败，尚未取得可信候选和版本')
case['data_setup']='在读取资料前模拟服务失败；未建立版本集合。'
case['response'].update(version_refs=[],candidate_outcomes=[],sources=[])
case['response']['recovery'] = dict(action='retry_query',stage='data')
cases.append(case)
case = base('partial_map_failed')
case['data_setup']='保留 A 的完整结果，另设已读取的候选 B 在必要步行调用阶段失败。'
case['response']['coverage_complete'] = False
case['response']['version_refs'].append(dict(plan_id='P-DEMO-B',version_id='V-DEMO-B1'))
case['response']['candidate_outcomes'].append(dict(candidate_id='C-DEMO-B',plan_id='P-DEMO-B',
    version_id='V-DEMO-B1',state='service_failed',reasons=['该候选必要步行调用失败'],itinerary=None))
case['response']['recovery'] = dict(action='retry_query',stage='walking')
cases.append(case)
case = base('unknown_fare')
case['data_setup']='将 A 的第二计费项设为未知；用户按费用比较，时间计算不变。'
case['request']['conditions']['preferences']=['total_fare_fen']
r=case['response']
r['conditions']=deepcopy(case['request']['conditions'])
i=r['candidate_outcomes'][0]['itinerary']
i['fare_components'][1].update(state='unknown',amount_fen=None)
i.update(known_fare_subtotal_fen=600,total_fare_fen=None,fare_complete=False)
r['ranking'].update(preferences_used=['total_fare_fen'],ranked=[],unranked=['I-DEMO-A1'])
cases.append(case)
case=base('explanation_failed')
case['data_setup']='查询结果已经取得，仅后续解释调用失败。'
case['response']['explanation'].update(state='failed',text=None)
case['response']['recovery']=dict(action='retry_explanation',stage='explanation')
cases.append(case)

case=base('deadline_ok')
case['data_setup']='用户提供 latest_arrival_at=19:25，恰好等于已核对行程的到达时刻，仍为适用。'
case['request']['conditions']['latest_arrival_at']='2026-11-02T19:25:00+08:00'
r=case['response']
r['conditions']=deepcopy(case['request']['conditions'])
cases.append(case)

case=base('deadline_blocked')
case['data_setup']='用户提供 latest_arrival_at=19:15；固定出发时刻下最早只能 19:25 到达，候选不可行并附经试算验证的调整建议。'
case['request']['conditions']['latest_arrival_at']='2026-11-02T19:15:00+08:00'
r=case['response']
r['conditions']=deepcopy(case['request']['conditions'])
r.update(overall_state='no_match', coverage_complete=True)
candidate = deepcopy(calculation['examples']['deadline_blocked'])
candidate['candidate_id'] = 'C-DEMO-A'
trial = candidate['diagnosis']['trial_adjustment']
trial['original_conditions'] = deepcopy(case['request']['conditions'])
trial['adjusted_conditions'] = dict(trial['original_conditions'], departure_at=trial['suggested_departure_at'])
trial['verification']['itinerary']['query_id'] = case['request']['query_id']
r['candidate_outcomes'] = [candidate]
r['ranking'].update(ranked=[],unranked=[])
r['recovery']=dict(action='edit_conditions',stage='input')
cases.append(case)

case=base('arrival_only')
case['data_setup']='仅给出最晚到达时刻，返回补填出发条件。'
case['request']['conditions'].pop('departure_at')
case['request']['conditions']['latest_arrival_at']='2026-11-02T19:15:00+08:00'
r=case['response']
r.update(conditions=None,overall_state='needs_input',coverage_complete=False,version_refs=[],candidate_outcomes=[],sources=[])
r['field_issues']=[dict(field='departure_at',code='required',message='补填固定出发时刻或最早可离开时间')]
r['ranking'].update(preferences_used=[],ranked=[],unranked=[])
r['recovery']=dict(action='edit_conditions',stage='input')
cases.append(case)

payload=dict(schema_version='design-1', notice='本文件是作者分稿的交换样例，未接入网络服务；所有坐标、班次、费用与来源均为合成数据。',
    cases=cases,
    context_checks=[
        dict(case_id='late_query_response',active_query_id='Q-NEW',active_request_revision=2,
             incoming_query_id='Q-normal',incoming_request_revision=1,expected='discard'),
        dict(case_id='late_explanation',active_result_id='R-NEW',incoming_result_id='R-normal',expected='discard'),
        dict(case_id='feedback_after_new_publish',plan_id='P-DEMO-A',viewed_version_id='V-DEMO-A1',
             current_version_id='V-DEMO-A2',feedback_version_id='V-DEMO-A1',expected='retain_viewed_version')])
TARGET.parent.mkdir(parents=True,exist_ok=True)
TARGET.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(f'{len(cases)} exchange examples written')
