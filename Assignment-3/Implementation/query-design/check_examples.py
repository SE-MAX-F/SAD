"""执行合成算例，输出逐段结果和断言记录；不调用外部服务。"""
import hashlib
import json
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path

from calculator import calculate, rank, summarize

ROOT = Path(__file__).resolve().parent
data = json.loads((ROOT / 'fixtures.json').read_text(encoding='utf-8'))
checks = []


def check(name, actual, expected):
    passed = actual == expected
    checks.append(dict(name=name, passed=passed, actual=actual, expected=expected))
    if not passed:
        raise AssertionError(f'{name}: {actual!r} != {expected!r}')


def fresh():
    return deepcopy(data['query']), deepcopy(data['plan'])


query, plan = fresh()
normal = calculate(query, plan)
itinerary = normal['itinerary']
check('正常行程选择', itinerary['selected_trips'], ['A1810', 'B1855'])
check('正常行程指标', [itinerary[k] for k in ('duration_s', 'arrive_at', 'walk_distance_m', 'transfer_count', 'total_fare_fen')],
      [5700, '2026-11-02T19:25:00+08:00', 1650, 1, 1000])
check('逐段时间不重复', [step['duration_s'] for step in itinerary['steps']], [720, 480, 1800, 480, 420, 1500, 300])
check('一般预约缺项仍适用', [normal['state'], itinerary['reservation_missing_fields']], ['applicable', ['reservation_channel']])

q, p = fresh()
q['departure_at'] = '2026-11-02T17:58:00+08:00'
check('恰好到站可衔接', calculate(q, p)['itinerary']['selected_trips'][0], 'A1810')
q['departure_at'] = '2026-11-02T17:58:01+08:00'
check('晚一秒且当日无后续班次', calculate(q, p)['state'], 'ineligible')
p['legs'][0]['trips'][1]['service_date'] = '2026-11-03'
check('不自动改查次日首段', calculate(q, p)['state'], 'ineligible')

q, p = fresh()
p['legs'][0]['calendar']['exceptions']['2026-11-02'] = 'stop'
check('停运覆盖星期规则', calculate(q, p)['state'], 'ineligible')
p['legs'][0]['calendar']['weekdays'] = []
p['legs'][0]['calendar']['exceptions']['2026-11-02'] = 'run'
check('明确运行例外覆盖星期规则', calculate(q, p)['state'], 'applicable')
p['legs'][0]['calendar']['valid_to'] = '2026-11-01'
check('运行例外不绕过日历有效期', calculate(q, p)['state'], 'ineligible')

q, p = fresh()
q['identity_category'] = None
check('身份缺失补填', calculate(q, p)['state'], 'needs_input')
q['identity_category'] = 'visitor'
check('身份不符排除', calculate(q, p)['state'], 'ineligible')
p['eligibility_state'] = 'missing'
check('资格依据缺失单列', calculate(q, p)['state'], 'data_insufficient')
q, p = fresh()
p['reservation_blocks_eligibility'] = True
check('必要预约资格前提缺失', calculate(q, p)['state'], 'data_insufficient')

q, p = fresh()
p['fare_components'][1].update(state='unknown', amount_fen=None)
unknown = calculate(q, p)['itinerary']
check('未知费用不计零', [unknown['known_fare_subtotal_fen'], unknown['total_fare_fen'], unknown['fare_complete']], [600, None, False])
p['fare_components'] = [dict(fare_id='FT', covered_leg_ids=['L1', 'L2'], state='known', amount_fen=800)]
check('联程费用只计一次', calculate(q, p)['itinerary']['total_fare_fen'], 800)
p['fare_components'].append(dict(fare_id='FD', covered_leg_ids=['L1'], state='known', amount_fen=600))
check('拒绝重复收费覆盖', calculate(q, p)['state'], 'data_insufficient')

q, p = fresh()
p['walks'][0].update(state='failed', duration_s=None, distance_m=None)
failed = calculate(q, p)
check('关键步行失败无完整行程', [failed['state'], failed['itinerary']], ['service_failed', None])
check('部分失败保留有效结果', summarize([normal, failed]), dict(overall_state='results', coverage_complete=False))
check('全失败不记无结果', summarize([failed]), dict(overall_state='service_failed', coverage_complete=False))
p['walks'][0]['state'] = 'no_route'
insufficient = calculate(q, p)
check('无可用步行数据不记接口故障', insufficient['state'], 'data_insufficient')
check('资料不足不记正常空结果', summarize([insufficient]), dict(overall_state='data_insufficient', coverage_complete=False))

q, p = fresh()
q['departure_at'] = '2026-11-02T23:30:00+08:00'
p['legs'][0]['trips'] = [dict(trip_id='N1', service_run_key='N1', service_date='2026-11-02', departure_offset_s=85800, arrival_offset_s=87600)]
p['legs'][1]['trips'] = [dict(trip_id='N2', service_run_key='N2', service_date='2026-11-03', departure_offset_s=2100, arrival_offset_s=3600)]
overnight = calculate(q, p)
check('跨午夜实际到达', [overnight['itinerary']['duration_s'], overnight['itinerary']['arrive_at']], [5700, '2026-11-03T01:05:00+08:00'])
check('跨午夜独立服务日期', [s['service_date'] for s in overnight['itinerary']['steps'] if s['type']=='ride'], ['2026-11-02', '2026-11-03'])
p['legs'][1]['calendar']['exceptions']['2026-11-03'] = 'stop'
check('接续按次日停运判断', calculate(q, p)['state'], 'ineligible')

q, p = fresh()
q['departure_at'] = '2026-11-02T21:30:00+08:00'
p['legs'][0]['trips'] = [dict(trip_id='N2200', service_run_key='N2200', service_date='2026-11-02', departure_offset_s=79200, arrival_offset_s=81000)]
p['legs'][1]['trips'] = [  # 22:38 就绪时 11 月 2 日末班 22:30 已开出，另一班属于 11 月 3 日。
    dict(trip_id='B2230', service_run_key='B2230', service_date='2026-11-02', departure_offset_s=81000, arrival_offset_s=82500),
    dict(trip_id='B0545', service_run_key='B0545', service_date='2026-11-03', departure_offset_s=20700, arrival_offset_s=22200),
]
missed_last = calculate(q, p)
check('错过末班不在换乘点等待次日班次', [missed_last['state'], missed_last['reasons'], missed_last['itinerary']],
      ['ineligible', ['收录班次中没有当日开始且完整可衔接的班次组'], None])
q['latest_arrival_at'] = '2026-11-03T08:00:00+08:00'
missed_last = calculate(q, p)
check('次日班次不进入截止时间诊断', [missed_last['state'], 'diagnosis' in missed_last], ['ineligible', False])
del q['latest_arrival_at']
p['legs'][1]['trips'][1] = dict(trip_id='B0015', service_run_key='B0015', service_date='2026-11-02', departure_offset_s=87300, arrival_offset_s=88800)
late_run = calculate(q, p)['itinerary']
check('同一服务日期的午夜后班次仍可接续', [late_run['selected_trips'], late_run['arrive_at']],
      [['N2200', 'B0015'], '2026-11-03T00:45:00+08:00'])

q, p = fresh()
p['legs'][0]['trips'][1]['arrival_offset_s'] = 69300  # 18:10 发、19:15 到，接不上末班。
p['legs'][0]['trips'].append(dict(trip_id='A1820', service_run_key='A1820', service_date='2026-11-02', departure_offset_s=66000, arrival_offset_s=67200))
check('前班无法完成时回退到后班', calculate(q, p)['itinerary']['selected_trips'], ['A1820', 'B1855'])
p['legs'][0]['trips'][1]['arrival_offset_s'] = 67200  # 早班恢复可接续。
p['legs'][0]['trips'][2]['arrival_offset_s'] = 66900
check('选择最早可衔接组而非最快到达组', calculate(q, p)['itinerary']['selected_trips'], ['A1810', 'B1855'])

cheaper = deepcopy(itinerary)
cheaper.update(plan_id='P-DEMO-B', total_fare_fen=800, duration_s=6120)
unknown['plan_id'] = 'P-DEMO-C'
ordered = rank([unknown, itinerary, cheaper], ['total_fare_fen'])
check('费用排序及不可比较组', [[x['plan_id'] for x in ordered[k]] for k in ('ranked','unranked')], [['P-DEMO-B', 'P-DEMO-A'], ['P-DEMO-C']])
check('无偏好按耗时排序', [x['plan_id'] for x in rank([cheaper, itinerary], [])['ranked']], ['P-DEMO-A', 'P-DEMO-B'])
cheaper.update(duration_s=5700, walk_distance_m=1200)
check('同耗时按完整票价比较', rank([itinerary, cheaper], [])['ranked'][0]['plan_id'], 'P-DEMO-B')
for key in ('total_fare_fen', 'transfer_count', 'walk_distance_m'):
    faster = dict(itinerary, plan_id='P-FAST', duration_s=5400)
    check('单项相同再比较耗时 ' + key, rank([itinerary, faster], [key])['ranked'][0]['plan_id'], 'P-FAST')
unknown_price = dict(cheaper, total_fare_fen=None, fare_complete=False)
check('同耗时有未知票价时保留并列', 'tie_breaker' in rank([itinerary, unknown_price], []), False)
check('完全相同按编号稳定展示', [t['plan_id'] for t in rank(
    [dict(itinerary, plan_id='Z'), itinerary], ['transfer_count'])['ranked']], ['P-DEMO-A', 'Z'])
check('明确选择两项时不插入额外指标', rank([itinerary, dict(faster, walk_distance_m=3000)],
      ['transfer_count', 'walk_distance_m'])['ranked'][0]['plan_id'], 'P-DEMO-A')
check('按明确优先级比较多个指标', [x['plan_id'] for x in rank([itinerary, cheaper], ['duration_s','walk_distance_m'])['ranked']], ['P-DEMO-B','P-DEMO-A'])
try:
    rank([itinerary], ['unsupported'])
except ValueError:
    check('不静默忽略不支持的偏好', True, True)
else:
    check('不静默忽略不支持的偏好', False, True)

q, p = fresh()
q['latest_arrival_at'] = '2026-11-02T19:25:00+08:00'
deadline_ok = calculate(q, p)
check('最晚到达恰好等于到达时刻仍可行', [deadline_ok['state'], deadline_ok['itinerary']['selected_trips']],
      ['applicable', ['A1810', 'B1855']])

q, p = fresh()
q['latest_arrival_at'] = '2026-11-02T19:15:00+08:00'
blocked = calculate(q, p)
check('固定出发时刻无法满足最晚到达', blocked['state'], 'ineligible')
check('诊断指出受阻路段与缺口', [blocked['diagnosis']['blocked_leg_id'], blocked['diagnosis']['shortfall_s'],
      blocked['diagnosis']['earliest_possible_arrival']], ['L2', 600, '2026-11-02T19:25:00+08:00'])
trial = blocked['diagnosis']['trial_adjustment']
check('经试算验证的最晚提前出发建议', [trial['suggested_departure_at'], trial['verified']],
      ['2026-11-02T17:48:00+08:00', True])
check('试算保留其他条件', trial['adjusted_conditions'],
      dict(trial['original_conditions'], departure_at=trial['suggested_departure_at']))
check('试算完整结果可重复计算', trial['verification']['itinerary'],
      calculate(trial['adjusted_conditions'], p)['itinerary'])
check('试算版本和到达余量', [trial['verification']['version_id'], trial['verification']['arrival_margin_s']],
      ['V-DEMO-A1', 0])

q, p = fresh()
q['departure_at'] = '2026-11-02T17:48:00+08:00'
q['latest_arrival_at'] = '2026-11-02T19:15:00+08:00'
adjusted = calculate(q, p)
check('采纳建议后可行且按早班衔接', [adjusted['state'], adjusted['itinerary']['selected_trips'],
      adjusted['itinerary']['arrive_at']],
      ['applicable', ['A1800', 'B1845'], '2026-11-02T19:15:00+08:00'])

q, p = fresh()
q['latest_arrival_at'] = '2026-11-02T18:00:00+08:00'
unreachable = calculate(q, p)
check('缺口过大时诊断仍返回受阻路段', [unreachable['diagnosis']['blocked_leg_id'], unreachable['diagnosis']['shortfall_s']],
      ['L2', 5100])
check('候选资料下不可行时不编造验证通过的建议', unreachable['diagnosis']['trial_adjustment'], None)

q, p = fresh()
q['latest_arrival_at'] = '2026-11-02T19:24:00+08:00'
check('缺口一分钟仍搜索班次边界', calculate(q, p)['diagnosis']['trial_adjustment']['suggested_departure_at'],
      '2026-11-02T17:48:00+08:00')

q, p = fresh()
p['legs'][1]['trips'].append(dict(p['legs'][1]['trips'][-1], trip_id='B1900',
                                departure_offset_s=68400, arrival_offset_s=68760))
q['latest_arrival_at'] = '2026-11-02T19:15:00+08:00'
check('后班满足截止时间时不遗漏', calculate(q, p)['itinerary']['selected_trips'], ['A1810', 'B1900'])
q['latest_arrival_at'] = '2026-11-02T19:00:00+08:00'
check('诊断搜索真正最早到达', [calculate(q, p)['diagnosis'][k] for k in ('earliest_possible_arrival', 'shortfall_s')],
      ['2026-11-02T19:11:00+08:00', 660])

q, p = fresh()
q['departure_at'] = '2026-11-02T00:01:00+08:00'
q['latest_arrival_at'] = '2026-11-02T18:00:00+08:00'
check('当日无更早就绪时刻则不跨日建议', calculate(q, p)['diagnosis']['trial_status'],
      'no_feasible_same_day_departure')

q, p = fresh()
q['latest_arrival_at'] = '2026-11-02T19:15:00+08:00'
p['fare_components'][0]['state'] = 'invalid'
check('试算全流程校验费用失败时不标成功', calculate(q, p)['diagnosis']['trial_adjustment'], None)
check('试算资料不足单独记录', [calculate(q,p)['diagnosis']['trial_status'],
      calculate(q,p)['diagnosis']['trial_issues'][0]['state']], ['incomplete','data_insufficient'])


report = dict(
    executed_at_utc=datetime.now(timezone.utc).isoformat(),
    scope='离线合成算例；不含 API、持久存储、并发、微信或性能验收',
    source_sha256={n: hashlib.sha256((ROOT/n).read_bytes()).hexdigest() for n in ('fixtures.json','calculator.py','check_examples.py')},
    passed=len(checks), total=len(checks), checks=checks,
    examples=dict(normal=normal, overnight=overnight, deadline_blocked=blocked))
(ROOT/'results.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
print(f'{len(checks)}/{len(checks)} checks passed; results.json written')
