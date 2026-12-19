"""离线班次衔接设计试验：仅处理已展开服务日期的测试班次与固定步行数据。"""
from datetime import date, datetime, time, timedelta, timezone
from itertools import groupby

SHANGHAI = timezone(timedelta(hours=8))


def running(calendar, service_date):
    day = date.fromisoformat(service_date)
    if not calendar['valid_from'] <= service_date <= calendar['valid_to']:
        return False
    exception = calendar['exceptions'].get(service_date)
    if exception is not None:
        return exception == 'run'
    return day.isoweekday() in calendar['weekdays']


def trip_times(trip):
    midnight = datetime.combine(date.fromisoformat(trip['service_date']), time(), SHANGHAI)
    return (midnight + timedelta(seconds=trip['departure_offset_s']),
            midnight + timedelta(seconds=trip['arrival_offset_s']))


def _search_group(choices, walks, start, deadline, apply_deadline, require_same_day_first_leg, earliest_arrival=False):
    """按发车顺序回退搜索完整可衔接班次组；`deadline` 仅在 `apply_deadline` 时约束末段到达。

    后续段只接续服务日期不晚于本段就绪日期的班次：上一段到达后可在午夜后接续当天服务日期的班次，
    但不在换乘点跨过午夜等待下一服务日期的班次（错过末班即无衔接）。
    """
    def rec(index, current):
        if index == len(choices):
            return []
        ready = current + timedelta(seconds=walks[index]['duration_s'])
        last_leg = index == len(choices) - 1
        best = None
        for dep, arr, trip in choices[index]:
            if dep < ready:
                continue
            if index == 0 and require_same_day_first_leg and dep.date() != start.date():
                continue
            if index > 0 and trip['service_date'] > ready.date().isoformat():
                continue
            if apply_deadline and last_leg and deadline is not None:
                final_arrival = arr + timedelta(seconds=walks[-1]['duration_s'])
                if final_arrival > deadline:
                    continue
            suffix = rec(index + 1, arr)
            if suffix is not None:
                group = [(dep, arr, trip)] + suffix
                if not earliest_arrival:
                    return group
                if best is None or group[-1][1] < best[-1][1]:
                    best = group
        return best
    return rec(0, start)


def _diagnose_deadline(query, plan, choices, start, deadline, unconstrained_group):
    """返回最早到达证据，并按首段班次就绪时刻搜索当日提前出发建议。"""
    final_arrival = unconstrained_group[-1][1] + timedelta(seconds=plan['walks'][-1]['duration_s'])
    candidates = sorted({
        dep - timedelta(seconds=plan['walks'][0]['duration_s'])
        for dep, _, _ in choices[0]
        if (dep - timedelta(seconds=plan['walks'][0]['duration_s'])).date() == start.date()
        and dep - timedelta(seconds=plan['walks'][0]['duration_s']) < start
    }, reverse=True)
    trial_adjustment = None
    trial_issues = []
    for candidate in candidates:
        adjusted_query = dict(query, departure_at=candidate.isoformat())
        result = calculate(adjusted_query, plan, diagnose=False)
        if result['state'] in {'data_insufficient', 'service_failed', 'needs_input'}:
            trial_issues.append(dict(departure_at=candidate.isoformat(), state=result['state'], reasons=result['reasons']))
        if result['state'] == 'applicable':
            itinerary = result['itinerary']
            trial_adjustment = dict(
                kind='earlier_departure', suggested_departure_at=candidate.isoformat(),
                changed_fields=['departure_at'], original_conditions=dict(query),
                adjusted_conditions=adjusted_query, verified=True,
                verification=dict(state='applicable', plan_id=plan['plan_id'],
                    version_id=plan['version_id'], itinerary=itinerary,
                    arrival_margin_s=int((deadline - datetime.fromisoformat(itinerary['arrive_at'])).total_seconds())))
            break
    return dict(blocked_leg_id=plan['legs'][-1]['leg_id'],
                reason_code='arrival_deadline_exceeded',
                earliest_possible_arrival=final_arrival.isoformat(),
                earliest_arrival_trip_ids=[trip['trip_id'] for _, _, trip in unconstrained_group],
                shortfall_s=int((final_arrival - deadline).total_seconds()),
                trial_status=('verified' if trial_adjustment else 'incomplete' if trial_issues else 'no_feasible_same_day_departure'),
                trial_issues=trial_issues,
                trial_adjustment=trial_adjustment)


def calculate(query, plan, *, diagnose=True):
    """调用前已完成输入校验、范围匹配、版本读取；保留候选级状态。

    `query['departure_mode']` 为 `fixed`（默认，固定出发时刻）或 `earliest`
    （最早可离开时间，搜索起点相同，仅影响诊断与页面展示的措辞）。
    `query.get('latest_arrival_at')` 为可选的最晚须到达时刻；不提供时沿用
    仅出发时间的查询行为。
    """
    def outcome(state, reason, itinerary=None, diagnosis=None):
        result = dict(plan_id=plan['plan_id'], version_id=plan['version_id'],
                    state=state, reasons=[reason], itinerary=itinerary)
        if diagnosis is not None:
            result['diagnosis'] = diagnosis
        return result

    start = datetime.fromisoformat(query['departure_at']).astimezone(SHANGHAI)
    deadline_raw = query.get('latest_arrival_at')
    deadline = datetime.fromisoformat(deadline_raw).astimezone(SHANGHAI) if deadline_raw else None
    if not plan['published'] or plan['critical_issue']:
        return outcome('data_insufficient', '资料未发布、撤下或存在关键问题')
    if not plan['valid_from'] <= start.date().isoformat() <= plan['valid_to']:
        return outcome('data_insufficient', '方案资料不在适用期')
    if plan['eligibility_state'] not in ('unrestricted', 'restricted'):
        return outcome('data_insufficient', '资格依据缺失或冲突')
    identity = query.get('identity_category')
    exemptions = plan.get('reservation_exempt_identities', [])
    if not isinstance(exemptions, list) or not all(isinstance(role, str) and role for role in exemptions):
        return outcome('data_insufficient', '免预约身份资料格式错误')
    if plan['reservation_blocks_eligibility']:
        return outcome('data_insufficient', '预约前提缺项影响必要资格判断')
    if plan['eligibility_state'] == 'restricted':
        if not identity:
            return outcome('needs_input', '补填资格判断所需身份')
        if identity not in plan['allowed_identity_categories']:
            return outcome('ineligible', '乘车资格不符')
    if len(plan['walks']) != len(plan['legs']) + 1 or not plan['legs']:
        return outcome('data_insufficient', '首末段或中间步行记录不完整')
    for walk in plan['walks']:
        if walk['state'] == 'failed':
            return outcome('service_failed', '必要步行计算服务失败')
        if walk['state'] != 'success' or any(
            not isinstance(walk.get(k), int) or walk[k] < 0
            for k in ('duration_s', 'distance_m')
        ):
            return outcome('data_insufficient', '缺少可用步行数据')

    choices = []
    for leg in plan['legs']:
        if leg.get('trips') is None:
            return outcome('data_insufficient', '班次资料缺失')
        options = []
        for trip in leg['trips']:
            dep, arr = trip_times(trip)
            if arr < dep:
                return outcome('data_insufficient', '班次到达早于发车')
            if (running(leg['calendar'], trip['service_date'])
                    and plan['valid_from'] <= trip['service_date'] <= plan['valid_to']):
                options.append((dep, arr, trip))
        choices.append(sorted(options, key=lambda item: (item[0], item[1], item[2]['trip_id'])))

    selected = _search_group(choices, plan['walks'], start, deadline,
                              apply_deadline=True, require_same_day_first_leg=True)
    if selected is None:
        if deadline is not None and diagnose:
            unconstrained = _search_group(choices, plan['walks'], start, deadline,
                                           apply_deadline=False, require_same_day_first_leg=True, earliest_arrival=True)
            if unconstrained is not None:
                return outcome('ineligible', '满足最晚须到达的时刻前没有完整可衔接的班次组',
                                diagnosis=_diagnose_deadline(query, plan, choices, start, deadline, unconstrained))
        return outcome('ineligible', '收录班次中没有当日开始且完整可衔接的班次组')
    steps = []
    current = start

    def append_step(kind, end, **fields):
        nonlocal current
        steps.append(dict(sequence=len(steps) + 1, type=kind,
                          start_at=current.isoformat(), end_at=end.isoformat(),
                          duration_s=int((end-current).total_seconds()), **fields))
        current = end

    for i, (dep, arr, trip) in enumerate(selected):
        walk = plan['walks'][i]
        parking = walk.get('parking_s', 0)
        append_step(walk.get('access_mode', 'walk'), current + timedelta(seconds=walk['duration_s'] - parking),
                    distance_m=walk['distance_m'])
        if parking:
            append_step('park', current + timedelta(seconds=parking))
        append_step('wait', dep)
        append_step('ride', arr, leg_id=plan['legs'][i]['leg_id'],
                    trip_id=trip['trip_id'], service_date=trip['service_date'])
    walk = plan['walks'][-1]
    append_step('walk', current + timedelta(seconds=walk['duration_s']), distance_m=walk['distance_m'])

    covered = []
    fare_ids = set()
    fare_components = []
    known_fare = 0
    complete = True
    for component in plan['fare_components']:
        # 只向行程和试算证明写入本次票价，保留公开版本中的原始计费规则。
        fare = component.copy()
        prices = fare.pop('amount_fen_by_identity', {})
        if not isinstance(prices, dict):
            return outcome('data_insufficient', '身份票价资料格式错误')
        fare['amount_fen'] = prices.get(identity, fare['amount_fen'])
        fare_components.append(fare)
        if fare['fare_id'] in fare_ids:
            return outcome('data_insufficient', '计费项标识重复')
        fare_ids.add(fare['fare_id'])
        covered.extend(fare['covered_leg_ids'])
        amount = fare['amount_fen']
        if fare['state'] == 'known' and type(amount) is int and amount >= 0:
            known_fare += amount
        elif fare['state'] == 'unknown' and amount is None:
            complete = False
        else:
            return outcome('data_insufficient', '计费状态与金额不一致')
    if sorted(covered) != sorted(leg['leg_id'] for leg in plan['legs']):
        return outcome('data_insufficient', '计费项未完整覆盖乘车段或重复覆盖')
    # 试验输入的每个乘车段均为独立乘车服务；同车拆段须在输入前合并。
    # 出门前可自行安排的时间不计入在途耗时。只推迟到首个定点班次或官方首班车，
    # 保留步行、骑行、停车、至少两分钟候车及全部换乘。原步骤和到达约束不变。
    board, _, service = selected[0]
    fixed = not service.get('window_id')
    first_train = plan['legs'][0].get('official_first_train') == board.strftime('%H:%M')
    leave = start
    if fixed or first_train:
        target = board - timedelta(seconds=plan['walks'][0]['duration_s'] + 120)
        leave = max(start, target.replace(second=0, microsecond=0))
    return outcome('applicable', '适用', dict(
        **(dict(travel_s=int((current-leave).total_seconds()), leave_at=leave.isoformat())
           if query.get('with_timing') or 'travel_s' in (query.get('preferences') or []) else {}),
        query_id=query['query_id'], plan_id=plan['plan_id'], version_id=plan['version_id'],
        steps=steps, selected_trips=[trip['trip_id'] for _, _, trip in selected],
        arrive_at=current.isoformat(), duration_s=int((current-start).total_seconds()),
        walk_distance_m=sum(step['distance_m'] for step in steps if step['type'] == 'walk'),
        transfer_count=len(selected)-1, fare_components=fare_components,
        known_fare_subtotal_fen=known_fare, total_fare_fen=known_fare if complete else None,
        fare_complete=complete, reservation_missing_fields=[] if identity in exemptions else plan['reservation_missing_fields']))


def summarize(outcomes):
    states = {item['state'] for item in outcomes}
    if 'needs_input' in states:
        return dict(overall_state='needs_input', coverage_complete=False)
    complete = not states.intersection({'service_failed', 'data_insufficient'})
    if 'applicable' in states:
        state = 'results'
    elif 'service_failed' in states:
        state = 'service_failed'
    elif 'data_insufficient' in states:
        state = 'data_insufficient'
    else:
        state = 'no_match'
    return dict(overall_state=state, coverage_complete=complete)


def rank(itineraries, preferences):
    keys = preferences or ['duration_s']
    supported = {'duration_s', 'travel_s', 'total_fare_fen', 'walk_distance_m', 'transfer_count'}
    if any(key not in supported for key in keys) or len(set(keys)) != len(keys):
        raise ValueError('偏好须为不重复的已支持指标')
    def known(item, key):
        return item.get(key) is not None and (key != 'total_fare_fen' or item.get('fare_complete', True))

    def priority(item):
        return tuple(item[key] for key in keys)

    comparable, incomplete = [], []
    for item in itineraries:
        (comparable if all(known(item, key) for key in keys) else incomplete).append(item)
    # 先稳定排列完全并列的方案。编号只决定展示顺序，不产生推荐理由。
    comparable.sort(key=lambda item: priority(item) + (item['plan_id'],))
    result = dict(ranked=[], unranked=sorted(incomplete, key=lambda item: item['plan_id']))
    secondary = 'total_fare_fen' if keys[0] == 'duration_s' else 'duration_s'
    for _, group in groupby(comparable, key=priority):
        peers = list(group)
        # 多项偏好遵循用户给出的顺序。附加指标缺项时只跳过这一组的二次比较。
        if (len(keys) == 1 and len(peers) > 1 and all(known(row, secondary) for row in peers)
                and len({row[secondary] for row in peers}) > 1):
            peers.sort(key=lambda row: row[secondary])
            result['tie_breaker'] = secondary
        result['ranked'].extend(peers)
    return result
