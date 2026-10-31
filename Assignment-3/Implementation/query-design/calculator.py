"""离线班次衔接设计试验：仅处理已展开服务日期的测试班次与固定步行数据。"""
from datetime import date, datetime, time, timedelta, timezone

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


def calculate(query, plan):
    """调用前已完成输入校验、范围匹配、版本读取；保留候选级状态。"""
    def outcome(state, reason, itinerary=None):
        return dict(plan_id=plan['plan_id'], version_id=plan['version_id'],
                    state=state, reasons=[reason], itinerary=itinerary)

    start = datetime.fromisoformat(query['departure_at']).astimezone(SHANGHAI)
    if not plan['published'] or plan['critical_issue']:
        return outcome('data_insufficient', '资料未发布、撤下或存在关键问题')
    if not plan['valid_from'] <= start.date().isoformat() <= plan['valid_to']:
        return outcome('data_insufficient', '方案资料不在适用期')
    if plan['eligibility_state'] not in ('unrestricted', 'restricted'):
        return outcome('data_insufficient', '资格依据缺失或冲突')
    if plan['reservation_blocks_eligibility']:
        return outcome('data_insufficient', '预约前提缺项影响必要资格判断')
    if plan['eligibility_state'] == 'restricted':
        identity = query.get('identity_category')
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

    def search(index, current):
        if index == len(choices):
            return []
        ready = current + timedelta(seconds=plan['walks'][index]['duration_s'])
        for dep, arr, trip in choices[index]:
            if dep < ready or (index == 0 and dep.date() != start.date()):
                continue
            suffix = search(index + 1, arr)
            if suffix is not None:
                return [(dep, arr, trip)] + suffix
        return None

    selected = search(0, start)
    if selected is None:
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
        append_step('walk', current + timedelta(seconds=walk['duration_s']), distance_m=walk['distance_m'])
        append_step('wait', dep)
        append_step('ride', arr, leg_id=plan['legs'][i]['leg_id'],
                    trip_id=trip['trip_id'], service_date=trip['service_date'])
    walk = plan['walks'][-1]
    append_step('walk', current + timedelta(seconds=walk['duration_s']), distance_m=walk['distance_m'])

    covered = []
    fare_ids = set()
    known_fare = 0
    complete = True
    for fare in plan['fare_components']:
        if fare['fare_id'] in fare_ids:
            return outcome('data_insufficient', '计费项标识重复')
        fare_ids.add(fare['fare_id'])
        covered.extend(fare['covered_leg_ids'])
        amount = fare['amount_fen']
        if fare['state'] == 'known' and isinstance(amount, int) and amount >= 0:
            known_fare += amount
        elif fare['state'] == 'unknown' and amount is None:
            complete = False
        else:
            return outcome('data_insufficient', '计费状态与金额不一致')
    if sorted(covered) != sorted(leg['leg_id'] for leg in plan['legs']):
        return outcome('data_insufficient', '计费项未完整覆盖乘车段或重复覆盖')
    # 试验输入的每个乘车段均为独立乘车服务；同车拆段须在输入前合并。
    return outcome('applicable', '适用', dict(
        query_id=query['query_id'], plan_id=plan['plan_id'], version_id=plan['version_id'],
        steps=steps, selected_trips=[trip['trip_id'] for _, _, trip in selected],
        arrive_at=current.isoformat(), duration_s=int((current-start).total_seconds()),
        walk_distance_m=sum(w['distance_m'] for w in plan['walks']),
        transfer_count=len(selected)-1, fare_components=plan['fare_components'],
        known_fare_subtotal_fen=known_fare, total_fare_fen=known_fare if complete else None,
        fare_complete=complete, reservation_missing_fields=plan['reservation_missing_fields']))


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
    supported = {'duration_s', 'total_fare_fen', 'walk_distance_m', 'transfer_count'}
    if any(key not in supported for key in keys) or len(set(keys)) != len(keys):
        raise ValueError('偏好须为不重复的已支持指标')
    comparable = [item for item in itineraries if all(item.get(key) is not None for key in keys)]
    incomplete = [item for item in itineraries if any(item.get(key) is None for key in keys)]
    return dict(
        ranked=sorted(comparable, key=lambda item: tuple(item[key] for key in keys)+(item['plan_id'],)),
        unranked=sorted(incomplete, key=lambda item: item['plan_id']))
