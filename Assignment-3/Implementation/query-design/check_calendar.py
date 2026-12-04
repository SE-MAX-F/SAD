"""离线核验 calendar_expand.py 的运行日历展开、例外冲突与 run_query 集成；只读不写仓库文件。"""
from copy import deepcopy
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from calendar_expand import (  # noqa: E402
    CalendarDataError,
    expand_leg_trips,
    expand_service_dates,
    is_service_running,
)
from run_query import run_query  # noqa: E402

NORMAL_DIR = ROOT / 'samples' / 'normal'
MULTI_DIR = ROOT / 'samples' / 'multi-plan'


def load_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def check(checks, name, actual, expected):
    if actual != expected:
        raise AssertionError(f'{name}: {actual!r} != {expected!r}')
    checks.append(name)


def expect_error(checks, name, fn):
    try:
        fn()
    except CalendarDataError:
        checks.append(name)
    else:
        raise AssertionError(f'{name}: 未抛出 CalendarDataError')


def main():
    checks = []

    # 1. weekdays 与 exceptions 展开基础规则
    cal_workdays = dict(
        valid_from='2026-11-01',
        valid_to='2026-11-30',
        weekdays=[1, 2, 3, 4, 5],
        exceptions={},
    )
    check(
        checks,
        '工作日星期规则展开一周（排除周末）',
        expand_service_dates(cal_workdays, '2026-11-02', '2026-11-08'),
        ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06'],
    )

    cal_exc = deepcopy(cal_workdays)
    cal_exc['exceptions'] = {'2026-11-04': 'stop', '2026-11-07': 'run'}
    check(
        checks,
        '停运与补班运行例外覆盖星期规则',
        expand_service_dates(cal_exc, '2026-11-02', '2026-11-08'),
        ['2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06', '2026-11-07'],
    )

    cal_list_exc = deepcopy(cal_workdays)
    cal_list_exc['exceptions'] = [
        dict(service_date='2026-11-04', action='stop', reason='临时停运'),
        dict(service_date='2026-11-07', action='run', reason='调休补班'),
    ]
    check(
        checks,
        '列表形式 exceptions 展开结果与映射形式一致',
        expand_service_dates(cal_list_exc, '2026-11-02', '2026-11-08'),
        ['2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06', '2026-11-07'],
    )

    cal_short = dict(valid_from='2026-11-01', valid_to='2026-11-06', weekdays=[1, 2, 3, 4, 5], exceptions={'2026-11-07': 'run'})
    check(
        checks,
        '运行例外不能绕过日历有效期',
        [is_service_running(cal_short, '2026-11-07'), expand_service_dates(cal_short, '2026-11-05', '2026-11-08')],
        [False, ['2026-11-05', '2026-11-06']],
    )
    check(
        checks,
        '运行例外不能绕过方案有效期',
        [
            is_service_running(cal_exc, '2026-11-07', plan_valid_from='2026-11-01', plan_valid_to='2026-11-05'),
            expand_service_dates(cal_exc, '2026-11-02', '2026-11-08', plan_valid_from='2026-11-01', plan_valid_to='2026-11-05'),
        ],
        [False, ['2026-11-02', '2026-11-03', '2026-11-05']],
    )
    check(
        checks,
        '查询窗口与日历有效期无交集时返回空列表',
        expand_service_dates(cal_workdays, '2026-12-01', '2026-12-05'),
        [],
    )

    # 2. 非法日历与冲突例外拒绝
    expect_error(checks, '拒绝日历有效期倒序', lambda: expand_service_dates(dict(cal_workdays, valid_from='2026-11-10', valid_to='2026-11-01'), '2026-11-02', '2026-11-05'))
    expect_error(checks, '拒绝展开日期范围倒序', lambda: expand_service_dates(cal_workdays, '2026-11-08', '2026-11-02'))
    expect_error(checks, '拒绝非法日期字符串', lambda: is_service_running(cal_workdays, '2026-02-30'))
    expect_error(checks, '拒绝超出 1-7 的星期值', lambda: expand_service_dates(dict(cal_workdays, weekdays=[0, 8]), '2026-11-02', '2026-11-03'))
    expect_error(checks, '拒绝布尔类型星期值', lambda: expand_service_dates(dict(cal_workdays, weekdays=[True]), '2026-11-02', '2026-11-03'))
    expect_error(checks, '拒绝非法例外动作', lambda: expand_service_dates(dict(cal_workdays, exceptions={'2026-11-02': 'conflict'}), '2026-11-02', '2026-11-03'))
    expect_error(
        checks,
        '拒绝同日冲突例外（不自行选取）',
        lambda: expand_service_dates(
            dict(
                cal_workdays,
                exceptions=[
                    dict(service_date='2026-11-04', action='run'),
                    dict(service_date='2026-11-04', action='stop'),
                ],
            ),
            '2026-11-02',
            '2026-11-06',
        ),
    )

    # 3. expand_leg_trips 模板班次展开与已有 service_date 兼容
    leg_tpl = dict(
        leg_id='L1',
        calendar=cal_exc,
        trips=[
            dict(trip_id='T1', service_run_key='RUN-T1', departure_offset_s=28800, arrival_offset_s=30600),
            dict(trip_id='T2', service_run_key='RUN-T2', departure_offset_s=32400, arrival_offset_s=34200),
        ],
    )
    expanded = expand_leg_trips(leg_tpl, '2026-11-03', '2026-11-05')
    check(
        checks,
        '模板班次按有效运行日展开（跳过 11-04 停运）',
        [(t['trip_id'], t['service_date']) for t in expanded],
        [('T1', '2026-11-03'), ('T1', '2026-11-05'), ('T2', '2026-11-03'), ('T2', '2026-11-05')],
    )
    leg_fixed = dict(
        leg_id='L1',
        calendar=cal_workdays,
        trips=[dict(trip_id='FIXED', service_run_key='F1', service_date='2026-11-02', departure_offset_s=28800, arrival_offset_s=30600)],
    )
    check(checks, '已含 service_date 的班次原样保留不重复展开', expand_leg_trips(leg_fixed, '2026-11-01', '2026-11-05'), leg_fixed['trips'])
    check(checks, 'trips 为 None 时返回 None 交由上游判资料不足', expand_leg_trips(dict(leg_id='L1', calendar=cal_workdays, trips=None), '2026-11-02', '2026-11-03'), None)
    expect_error(
        checks,
        '拒绝到达偏移早于发车偏移的模板班次',
        lambda: expand_leg_trips(
            dict(leg_id='L1', calendar=cal_workdays, trips=[dict(trip_id='BAD', service_run_key='B', departure_offset_s=30000, arrival_offset_s=29000)]),
            '2026-11-02',
            '2026-11-02',
        ),
    )

    # 4. 与 run_query 集成：未填 service_date 的模板班次自动展开并复算
    normal_req = load_json(NORMAL_DIR / 'query-request.json')
    tpl_plan_data = load_json(NORMAL_DIR / 'plan-data.json')
    for leg in tpl_plan_data['plans'][0]['legs']:
        leg['calendar']['weekdays'] = [1, 2, 3, 4, 5]
        for trip in leg['trips']:
            trip.pop('service_date', None)

    res_mon = run_query(normal_req, tpl_plan_data)
    it_mon = res_mon['candidate_outcomes'][0]['itinerary']
    check(
        checks,
        '模板班次周一查询展开后复算结果与 normal 一致',
        [res_mon['overall_state'], it_mon['selected_trips'], it_mon['arrive_at'], it_mon['duration_s']],
        ['results', ['A1810', 'B1855'], '2026-11-02T19:25:00+08:00', 5700],
    )

    req_sat = deepcopy(normal_req)
    req_sat['query_id'] = 'Q-sat-stop'
    req_sat['conditions']['departure_at'] = '2026-11-07T17:50:00+08:00'
    res_sat_no = run_query(req_sat, tpl_plan_data)
    check(checks, '模板班次周六未列入工作日返回 no_match', [res_sat_no['overall_state'], res_sat_no['coverage_complete']], ['no_match', True])

    sat_run_data = deepcopy(tpl_plan_data)
    for leg in sat_run_data['plans'][0]['legs']:
        leg['calendar']['exceptions'] = [dict(service_date='2026-11-07', action='run', reason='调休补班')]
    res_sat_ok = run_query(req_sat, sat_run_data)
    check(
        checks,
        '模板班次周六补班例外展开后可查询且到达 11-07 19:25',
        [res_sat_ok['overall_state'], res_sat_ok['candidate_outcomes'][0]['itinerary']['arrive_at']],
        ['results', '2026-11-07T19:25:00+08:00'],
    )

    req_deadline = deepcopy(normal_req)
    req_deadline['query_id'] = 'Q-tpl-deadline'
    req_deadline['conditions']['latest_arrival_at'] = '2026-11-02T19:15:00+08:00'
    res_dl = run_query(req_deadline, tpl_plan_data)
    trial = res_dl['candidate_outcomes'][0]['diagnosis']['trial_adjustment']
    check(
        checks,
        '模板班次展开后截止时间诊断与提前试算正常通过',
        [res_dl['overall_state'], trial['suggested_departure_at'], trial['verified']],
        ['no_match', '2026-11-02T17:48:00+08:00', True],
    )

    # 5. 跨午夜模板班次按各自服务日期独立展开
    overnight_data = deepcopy(tpl_plan_data)
    overnight_data['plans'][0]['legs'][0]['trips'] = [
        dict(trip_id='N1', service_run_key='NIGHT-1', departure_offset_s=85800, arrival_offset_s=87600),
    ]
    overnight_data['plans'][0]['legs'][1]['trips'] = [
        dict(trip_id='N2', service_run_key='NIGHT-2', departure_offset_s=2100, arrival_offset_s=3600),
    ]
    req_fri_night = deepcopy(normal_req)
    req_fri_night['query_id'] = 'Q-fri-overnight'
    req_fri_night['conditions']['departure_at'] = '2026-11-06T23:30:00+08:00'
    res_fri_no = run_query(req_fri_night, overnight_data)
    check(checks, '周五跨午夜接续周六停运返回 no_match', [res_fri_no['overall_state'], res_fri_no['coverage_complete']], ['no_match', True])

    overnight_run = deepcopy(overnight_data)
    overnight_run['plans'][0]['legs'][1]['calendar']['exceptions'] = {'2026-11-07': 'run'}
    res_fri_ok = run_query(req_fri_night, overnight_run)
    it_night = res_fri_ok['candidate_outcomes'][0]['itinerary']
    check(
        checks,
        '周五跨午夜且次日例外运行按独立服务日期衔接（01:05 到达）',
        [
            res_fri_ok['overall_state'],
            it_night['arrive_at'],
            [s['service_date'] for s in it_night['steps'] if s['type'] == 'ride'],
        ],
        ['results', '2026-11-07T01:05:00+08:00', ['2026-11-06', '2026-11-07']],
    )

    # 6. 多方案中单候选日历冲突仅降级该候选为 data_insufficient，保留其他适用方案
    multi_data = load_json(MULTI_DIR / 'plan-data.json')
    multi_data['plans'][1]['legs'][0]['calendar']['exceptions'] = [
        dict(service_date='2026-11-02', action='run'),
        dict(service_date='2026-11-02', action='stop'),
    ]
    res_iso = run_query(normal_req, multi_data)
    outcome_b = next(c for c in res_iso['candidate_outcomes'] if c['plan_id'] == 'P-DEMO-B')
    check(
        checks,
        '多方案中单候选日历冲突降级为 data_insufficient 并保留其余方案',
        [res_iso['overall_state'], res_iso['coverage_complete'], outcome_b['state'], outcome_b['itinerary'], res_iso['ranking']['ranked']],
        ['results', False, 'data_insufficient', None, ['I-DEMO-A1', 'I-DEMO-C1']],
    )

    # 7. 班次级 calendar_id 展开与缺失日历引用拦截
    leg_per_trip = dict(
        leg_id='L-MIX',
        calendar=dict(valid_from='2026-11-01', valid_to='2026-11-30', weekdays=[1, 2, 3, 4, 5, 6, 7], exceptions={}),
        trips=[
            dict(trip_id='DAILY', service_run_key='R-D', calendar_id='C-DAILY', departure_offset_s=23400, arrival_offset_s=26700),
            dict(trip_id='WORKDAY', service_run_key='R-W', calendar_id='C-WD', departure_offset_s=59400, arrival_offset_s=62700),
        ],
    )
    cals = {
        'C-DAILY': dict(valid_from='2026-11-01', valid_to='2026-11-30', weekdays=[1, 2, 3, 4, 5, 6, 7], exceptions={}),
        'C-WD': dict(valid_from='2026-11-01', valid_to='2026-11-30', weekdays=[1, 2, 3, 4, 5], exceptions={}),
    }
    sat_trips = expand_leg_trips(leg_per_trip, '2026-11-07', '2026-11-07', plan_calendars=cals)
    check(checks, '班次级 calendar_id 周六仅展开每日班次不展开工作日班次',
          [(t['trip_id'], t['service_date']) for t in sat_trips],
          [('DAILY', '2026-11-07')])
    expect_error(
        checks,
        '班次引用不存在的 calendar_id 抛出 CalendarDataError',
        lambda: expand_leg_trips(
            dict(leg_per_trip, trips=[dict(trip_id='X', service_run_key='X', calendar_id='MISSING', departure_offset_s=100, arrival_offset_s=200)]),
            '2026-11-02',
            '2026-11-02',
            plan_calendars=cals,
        ),
    )

    # 8. 频率窗口 trip_windows 展开（含末班保底、工作日/双休日切换、非法间隔拦截）
    leg_win = dict(
        leg_id='L-METRO',
        calendar=dict(valid_from='2026-11-01', valid_to='2026-11-30', weekdays=[1, 2, 3, 4, 5, 6, 7], exceptions={}),
        trip_windows=[
            dict(window_id='W-WD', calendar_id='C-WD', first_departure_s=21600, last_departure_s=22500,
                 headway_s=600, ride_duration_s=1200, trip_id_prefix='M-WD', include_last=True),
            dict(window_id='W-WE', calendar_id='C-WE', first_departure_s=21600, last_departure_s=22200,
                 headway_s=600, ride_duration_s=1200, trip_id_prefix='M-WE', include_last=True),
        ],
    )
    win_cals = dict(cals, **{'C-WE': dict(valid_from='2026-11-01', valid_to='2026-11-30', weekdays=[6, 7], exceptions={})})
    wd_win_trips = expand_leg_trips(leg_win, '2026-11-02', '2026-11-02', plan_calendars=win_cals)
    check(checks, '频率窗口工作日按间隔展开并保留末班时刻',
          [(t['trip_id'], t['departure_offset_s'], t['arrival_offset_s']) for t in wd_win_trips],
          [('M-WD-0600', 21600, 22800), ('M-WD-0610', 22200, 23400), ('M-WD-0615', 22500, 23700)])
    we_win_trips = expand_leg_trips(leg_win, '2026-11-07', '2026-11-07', plan_calendars=win_cals)
    check(checks, '频率窗口周六切换双休日窗口',
          [t['trip_id'] for t in we_win_trips],
          ['M-WE-0600', 'M-WE-0610'])
    expect_error(
        checks,
        '频率窗口 headway_s <= 0 抛出 CalendarDataError',
        lambda: expand_leg_trips(
            dict(leg_win, trip_windows=[dict(window_id='BAD', first_departure_s=0, last_departure_s=600, headway_s=0, ride_duration_s=60)]),
            '2026-11-02',
            '2026-11-02',
            plan_calendars=win_cals,
        ),
    )

    print(f'{len(checks)}/{len(checks)} calendar expansion checks passed')


if __name__ == '__main__':
    main()
