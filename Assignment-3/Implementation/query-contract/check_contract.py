"""校验本地交换样例的跨字段约束；不是运行中的 HTTP 接口测试。"""
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parent
REPO=ROOT.parents[2]
SAMPLE=REPO/'Assignment-2/Interfaces/query-examples.json'
INPUT_STATES={'needs_input','invalid_input','unsupported_condition','out_of_scope'}
FINAL_STATES={'results','no_match','data_insufficient','service_failed'}
METRICS={'duration_s', 'travel_s','walk_distance_m','transfer_count','total_fare_fen'}


def require(value, message):
    if not value:
        raise ValueError(message)


def validate_itinerary(i, conditions, query_id, plan_id, version_id):
    require(i is not None, '适用结果缺行程')
    require((i['query_id'],i['plan_id'],i['version_id'])==(query_id,plan_id,version_id), '行程跨请求或混版')
    require(bool(i['steps']), '完整行程缺步骤')
    steps=i['steps']
    require([s['sequence'] for s in steps]==list(range(1,len(steps)+1)),'步骤顺序错误')
    require(steps[0]['start_at']==conditions['departure_at'],'行程未从查询时刻开始')
    require(all(a['end_at']==b['start_at'] and ('to' not in a and 'from' not in b or a.get('to')==b.get('from')) for a,b in zip(steps,steps[1:])),'步骤时间或端点断裂')
    require(sum(s['duration_s'] for s in steps)==i['duration_s'],'总耗时不匹配')
    require(steps[-1]['end_at']==i['arrive_at'],'到达时间不匹配')
    for s in steps:
        require((datetime.fromisoformat(s['end_at'])-datetime.fromisoformat(s['start_at'])).total_seconds()==s['duration_s']>=0,'步骤时长错误')
    fares=i['fare_components']
    require(sum(f['amount_fen'] for f in fares if f['state']=='known')==i['known_fare_subtotal_fen'],'费用小计错误')
    complete=all(f['state']=='known' for f in fares)
    require(i['fare_complete']==complete,'费用完整性错误')
    require(i['total_fare_fen']==(i['known_fare_subtotal_fen'] if complete else None),'未知费用冒充总价')

def validate(case):
    q,r=case['request'],case['response']
    require((q['query_id'],q['request_revision'])==(r['query_id'],r['request_revision']),'请求关联不一致')
    require(type(q['request_revision']) is int and q['request_revision']>=1,'请求序号不合法')
    require(r['overall_state'] in INPUT_STATES|FINAL_STATES,'未知整体状态')
    require(r['explanation']['result_id']==r['result_id'],'解释结果关联错误')
    if r['overall_state'] in INPUT_STATES:
        require(r['conditions'] is None and r['field_issues'],'非法条件不能冒充实际计算条件')
        require(not r['candidate_outcomes'] and not r['version_refs'],'输入未通过却生成候选')
    else:
        require(r['conditions']==q['conditions'],'条件摘要未对应实际请求')
        require(not r['field_issues'],'合法计算结果混入输入错误')
        require(r['conditions']['timezone']=='Asia/Shanghai','时区错误')
        require(datetime.fromisoformat(r['conditions']['departure_at']).utcoffset().total_seconds()==28800,'日期时区不一致')
    refs={(x['plan_id'],x['version_id']) for x in r['version_refs']}
    require(len(refs)==len(r['version_refs']),'重复版本引用')
    sources={x['evidence_id'] for x in r['sources']}
    items={}
    candidate_ids=set()
    for c in r['candidate_outcomes']:
        require(c['candidate_id'] not in candidate_ids,'重复候选标识')
        candidate_ids.add(c['candidate_id'])
        require((c['plan_id'],c['version_id']) in refs,'候选不属于本次版本集合')
        require(c['state'] in {'applicable','ineligible','data_insufficient','service_failed'},'未知候选状态')
        diagnosis = c.get('diagnosis')
        if diagnosis and diagnosis.get('trial_adjustment'):
            trial = diagnosis['trial_adjustment']
            require(trial['verified'] and trial['changed_fields']==['departure_at'],'试算变更字段错误')
            require(trial['original_conditions']==q['conditions'],'试算原条件错配')
            require(trial['adjusted_conditions']==dict(q['conditions'],departure_at=trial['suggested_departure_at']),
                    '试算改动了其他明确条件')
            proof = trial['verification']
            require(proof['state']=='applicable' and (proof['plan_id'],proof['version_id'])==(c['plan_id'],c['version_id']),
                    '试算证明状态或版本错误')
            validate_itinerary(proof['itinerary'], trial['adjusted_conditions'], q['query_id'], c['plan_id'], c['version_id'])
            arrive = datetime.fromisoformat(proof['itinerary']['arrive_at'])
            deadline = datetime.fromisoformat(q['conditions']['latest_arrival_at'])
            require(proof['arrival_margin_s']==(deadline-arrive).total_seconds()>=0,'试算到达余量错误')
            require(proof['itinerary']['steps'][0]['start_at']==trial['suggested_departure_at'],'试算起点时间错误')
        if c['state']!='applicable':
            require(c['itinerary'] is None,'非适用候选泄露完整攻略')
            continue
        i=c['itinerary']
        require(i is not None,'适用候选缺行程')
        require(i['itinerary_id'] not in items,'行程标识重复')
        items[i['itinerary_id']]=i
        require(all('from' in step and 'to' in step for step in i['steps']), '交换行程缺少步骤端点')
        validate_itinerary(i, r['conditions'], q['query_id'], c['plan_id'], c['version_id'])
        require(i['feedback_context']==dict(plan_id=c['plan_id'],viewed_version_id=c['version_id']),'反馈换绑版本')
        require(set(i['source_refs'])<=sources and i['source_refs'],'来源引用失联')
    rk=r['ranking']
    require(set(rk['preferences_used'])<=METRICS,'不支持的排序指标')
    if 'tie_breaker' in rk:
        prefs = rk['preferences_used']
        require(len(prefs) == 1 and rk['tie_breaker'] == (
            'total_fare_fen' if prefs[0] == 'duration_s' else 'duration_s'), '并列排序指标不符')
    ids=rk['ranked']+rk['unranked']
    require(len(ids)==len(set(ids)) and set(ids)==set(items),'排序项不完整或重复')
    for key in rk['ranked']:
        require(all(items[key].get(m) is not None for m in rk['preferences_used']),'未知指标进入排名')
    for key in rk['unranked']:
        require(any(items[key].get(m) is None for m in rk['preferences_used']),'完整指标错误归入缺项组')
    if r['overall_state']=='results':
        require(bool(items),'有结果状态缺适用行程')
    else:
        require(not items,'异常或无结果状态带完整行程')
    if r['overall_state']=='no_match':
        require(r['coverage_complete'] and all(c['state']=='ineligible' for c in r['candidate_outcomes']),'失败混为正常无结果')
    if any(c['state'] in {'service_failed','data_insufficient'} for c in r['candidate_outcomes']):
        require(not r['coverage_complete'],'覆盖不完整未标明')
    if r['explanation']['state']=='failed':
        require(r['overall_state']=='results' and r['recovery']['action']=='retry_explanation','解释失败污染查询状态')


data=json.loads(SAMPLE.read_text(encoding='utf-8'))
checks=[]
for case in data['cases']:
    validate(case)
    checks.append(dict(name=case['case_id'],passed=True))
for c in data['context_checks']:
    if c['case_id']=='late_query_response':
        require((c['active_query_id'],c['active_request_revision'])!=(c['incoming_query_id'],c['incoming_request_revision']),'旧响应场景未发生请求切换')
        require(c['expected']=='discard','旧响应处理错误')
    elif c['case_id']=='late_explanation':
        require(c['active_result_id']!=c['incoming_result_id'] and c['expected']=='discard','旧解释处理错误')
    else:
        require(c['feedback_version_id']==c['viewed_version_id']!=c['current_version_id'],'反馈版本错误')
    checks.append(dict(name=c['case_id'],passed=True))

# 注入五类错配，确认检查器能拦截相应跨字段错误。
for name in ['wrong_version','unknown_as_zero','late_request','lost_ranking','failed_with_itinerary']:
    c=deepcopy(next(x for x in data['cases'] if x['case_id']==('unknown_fare' if name=='unknown_as_zero' else 'normal')))
    r=c['response']
    if name=='wrong_version':r['candidate_outcomes'][0]['itinerary']['version_id']='OTHER'
    elif name=='unknown_as_zero':r['candidate_outcomes'][0]['itinerary']['total_fare_fen']=600
    elif name=='late_request':r['request_revision']=0
    elif name=='lost_ranking':r['ranking']['ranked']=[]
    else:r['candidate_outcomes'][0]['state']='service_failed'
    try:validate(c)
    except ValueError:checks.append(dict(name='reject_'+name,passed=True))
    else:raise AssertionError(name+' 未被拦截')

for name in ['changed_identity', 'proof_wrong_version', 'wrong_margin', 'proof_itinerary_version',
             'proof_negative_duration', 'proof_broken_timeline', 'proof_wrong_fare']:
    case = deepcopy(next(x for x in data['cases'] if x['case_id']=='deadline_blocked'))
    trial = case['response']['candidate_outcomes'][0]['diagnosis']['trial_adjustment']
    if name == 'changed_identity':
        trial['adjusted_conditions']['identity_category'] = 'staff'
    elif name == 'proof_wrong_version':
        trial['verification']['version_id'] = 'OTHER'
    elif name == 'wrong_margin':
        trial['verification']['arrival_margin_s'] = 60
    elif name == 'proof_itinerary_version':
        trial['verification']['itinerary']['version_id'] = 'OTHER'
    elif name == 'proof_negative_duration':
        trial['verification']['itinerary']['steps'][2]['duration_s'] = -100
    elif name == 'proof_broken_timeline':
        trial['verification']['itinerary']['steps'][2]['start_at'] = '2026-11-02T17:00:00+08:00'
    else:
        trial['verification']['itinerary']['total_fare_fen'] = 0
    try:
        validate(case)
    except ValueError:
        checks.append(dict(name='reject_'+name, passed=True))
    else:
        raise AssertionError(name+' 未被拦截')


report=dict(executed_at_utc=datetime.now(timezone.utc).isoformat(),
    scope='15 组本地交换样例、3 组上下文关联和 12 组错配拒绝检查；未调用 HTTP 服务或操作页面',
    passed=len(checks),total=len(checks),checks=checks,
    source_sha256={str(p.relative_to(REPO)).replace('\\','/'):hashlib.sha256(p.read_bytes()).hexdigest()
                   for p in [SAMPLE,ROOT/'build_examples.py',ROOT/'check_contract.py',ROOT.parent/'query-design/results.json']})
(ROOT/'contract-checks.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(f'{len(checks)}/{len(checks)} contract checks passed')
