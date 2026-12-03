"""运行日历展开模块：按 weekdays、exceptions 与 valid_from/valid_to 生成班次 service_date。

遵循《数据与查询设计》第 3.2 节与第 9.2 节：
- 星期集合使用 1—7 表示周一至周日，不将星期规则自动当作法定节假日安排。
- 例外日期（run / stop）覆盖当天星期规则，但不得绕过日历有效期和方案有效期。
- 同一日历同一天出现冲突例外、非法动作或日期范围倒序时抛出 CalendarDataError，
  不自行选取一条。
- 既支持未展开 service_date 的模板班次，也兼容已含 service_date 的离线算例班次。
"""
from copy import deepcopy
from datetime import date, timedelta


class CalendarDataError(ValueError):
    """日历或班次模板结构非法、日期倒序或例外冲突。"""


def _parse_iso_date(value, field_name):
    if isinstance(value, date) and not hasattr(value, 'hour'):
        return value
    if not isinstance(value, str):
        raise CalendarDataError(f'{field_name} 须为 YYYY-MM-DD 日期字符串')
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise CalendarDataError(f'{field_name} 不是合法日期: {value!r}') from exc


def _normalize_exceptions(raw_exceptions):
    if raw_exceptions is None:
        return {}
    if isinstance(raw_exceptions, dict):
        normalized = {}
        for day_str, action in raw_exceptions.items():
            day = _parse_iso_date(day_str, 'exceptions 日期')
            if action not in ('run', 'stop'):
                raise CalendarDataError(f'日历例外动作非法或冲突 ({day.isoformat()}): {action!r}')
            iso = day.isoformat()
            if iso in normalized and normalized[iso] != action:
                raise CalendarDataError(f'同一日期存在冲突例外: {iso}')
            normalized[iso] = action
        return normalized
    if isinstance(raw_exceptions, list):
        normalized = {}
        for item in raw_exceptions:
            if not isinstance(item, dict):
                raise CalendarDataError('列表形式 exceptions 的元素须为对象')
            day = _parse_iso_date(item.get('service_date'), 'exceptions.service_date')
            action = item.get('action')
            if action not in ('run', 'stop'):
                raise CalendarDataError(f'日历例外动作非法 ({day.isoformat()}): {action!r}')
            iso = day.isoformat()
            if iso in normalized:
                if normalized[iso] != action:
                    raise CalendarDataError(f'同一日期存在冲突例外，不自行选取: {iso}')
                raise CalendarDataError(f'同一日历同一天存在重复例外记录: {iso}')
            normalized[iso] = action
        return normalized
    raise CalendarDataError('exceptions 须为日期映射对象或例外列表')


def validate_calendar(calendar):
    """校验运行日历并返回 (valid_from_date, valid_to_date, weekday_set, exceptions_dict)。"""
    if not isinstance(calendar, dict):
        raise CalendarDataError('calendar 缺失或不是对象')
    valid_from = _parse_iso_date(calendar.get('valid_from'), 'calendar.valid_from')
    valid_to = _parse_iso_date(calendar.get('valid_to'), 'calendar.valid_to')
    if valid_from > valid_to:
        raise CalendarDataError(f'日历有效期倒序: {valid_from.isoformat()} > {valid_to.isoformat()}')

    raw_weekdays = calendar.get('weekdays')
    if not isinstance(raw_weekdays, list):
        raise CalendarDataError('calendar.weekdays 须为 1—7 的整数数组')
    weekdays = set()
    for w in raw_weekdays:
        if type(w) is not int or not 1 <= w <= 7:
            raise CalendarDataError(f'calendar.weekdays 含非法星期值: {w!r}')
        weekdays.add(w)

    exceptions = _normalize_exceptions(calendar.get('exceptions'))
    return valid_from, valid_to, weekdays, exceptions


def is_service_running(calendar, service_date, *, plan_valid_from=None, plan_valid_to=None):
    """判断单个服务日期是否运行：先查有效期，再查例外，最后查星期规则。"""
    valid_from, valid_to, weekdays, exceptions = validate_calendar(calendar)
    day = _parse_iso_date(service_date, 'service_date')

    if plan_valid_from is not None:
        p_from = _parse_iso_date(plan_valid_from, 'plan.valid_from')
        if day < p_from:
            return False
    if plan_valid_to is not None:
        p_to = _parse_iso_date(plan_valid_to, 'plan.valid_to')
        if day > p_to:
            return False
    if not (valid_from <= day <= valid_to):
        return False

    iso = day.isoformat()
    if iso in exceptions:
        return exceptions[iso] == 'run'
    return day.isoweekday() in weekdays


def expand_service_dates(calendar, start_date, end_date, *, plan_valid_from=None, plan_valid_to=None):
    """展开 [start_date, end_date] 内符合日历及方案有效期的全部运行日期（YYYY-MM-DD 升序）。"""
    valid_from, valid_to, weekdays, exceptions = validate_calendar(calendar)
    start = _parse_iso_date(start_date, 'start_date')
    end = _parse_iso_date(end_date, 'end_date')
    if start > end:
        raise CalendarDataError(f'展开日期范围倒序: {start.isoformat()} > {end.isoformat()}')

    eff_start = max(start, valid_from)
    eff_end = min(end, valid_to)
    if plan_valid_from is not None:
        p_from = _parse_iso_date(plan_valid_from, 'plan.valid_from')
        eff_start = max(eff_start, p_from)
    if plan_valid_to is not None:
        p_to = _parse_iso_date(plan_valid_to, 'plan.valid_to')
        eff_end = min(eff_end, p_to)
    if plan_valid_from is not None and plan_valid_to is not None:
        if _parse_iso_date(plan_valid_from, 'plan.valid_from') > _parse_iso_date(plan_valid_to, 'plan.valid_to'):
            raise CalendarDataError('方案有效期倒序')

    if eff_start > eff_end:
        return []

    dates = []
    cur = eff_start
    while cur <= eff_end:
        iso = cur.isoformat()
        if iso in exceptions:
            runs = exceptions[iso] == 'run'
        else:
            runs = cur.isoweekday() in weekdays
        if runs:
            dates.append(iso)
        cur += timedelta(days=1)
    return dates


def _resolve_trip_calendar(trip, leg_calendar, plan_calendars):
    if 'calendar' in trip and trip['calendar'] is not None:
        return trip['calendar']
    cal_id = trip.get('calendar_id')
    if cal_id is not None:
        if not isinstance(plan_calendars, dict) or cal_id not in plan_calendars:
            raise CalendarDataError(f"班次 {trip.get('trip_id')!r} 引用的日历不存在: {cal_id!r}")
        return plan_calendars[cal_id]
    return leg_calendar


def expand_leg_trips(leg, start_date, end_date, *, plan_valid_from=None, plan_valid_to=None, plan_calendars=None):
    """按运行日历展开单条乘车段的模板班次；支持班次级 calendar_id/calendar，已含 service_date 的班次原样保留。"""
    if not isinstance(leg, dict):
        raise CalendarDataError('leg 须为对象')
    raw_trips = leg.get('trips')
    if raw_trips is None:
        return None
    if not isinstance(raw_trips, list):
        raise CalendarDataError('leg.trips 须为数组或 null')

    leg_calendar = leg.get('calendar')
    validate_calendar(leg_calendar)
    default_dates = expand_service_dates(
        leg_calendar,
        start_date,
        end_date,
        plan_valid_from=plan_valid_from,
        plan_valid_to=plan_valid_to,
    )
    dates_cache = {}

    expanded = []
    for trip in raw_trips:
        if not isinstance(trip, dict):
            raise CalendarDataError('trip 须为对象')
        if trip.get('service_date') is not None:
            _parse_iso_date(trip['service_date'], 'trip.service_date')
            expanded.append(deepcopy(trip))
            continue
        dep_off = trip.get('departure_offset_s')
        arr_off = trip.get('arrival_offset_s')
        if type(dep_off) is not int or type(arr_off) is not int or dep_off < 0 or arr_off < dep_off:
            raise CalendarDataError(f"班次时间偏移非法: {trip.get('trip_id')!r}")

        trip_cal = _resolve_trip_calendar(trip, leg_calendar, plan_calendars)
        if trip_cal is leg_calendar:
            active_dates = default_dates
        else:
            cal_key = trip.get('calendar_id')
            if cal_key is not None and cal_key in dates_cache:
                active_dates = dates_cache[cal_key]
            else:
                active_dates = expand_service_dates(
                    trip_cal,
                    start_date,
                    end_date,
                    plan_valid_from=plan_valid_from,
                    plan_valid_to=plan_valid_to,
                )
                if cal_key is not None:
                    dates_cache[cal_key] = active_dates

        for service_day in active_dates:
            item = deepcopy(trip)
            item['service_date'] = service_day
            expanded.append(item)

    return expanded


def expand_plan_for_query(plan, departure_date, *, lookback_days=1, lookahead_days=1):
    """为单次查询展开方案全部路段的运行日历，返回可供 calculator.calculate 使用的新方案副本。"""
    if not isinstance(plan, dict):
        raise CalendarDataError('plan 须为对象')
    if not plan.get('published') or plan.get('critical_issue'):
        return deepcopy(plan)

    dep_day = _parse_iso_date(departure_date, 'departure_date')
    plan_from = _parse_iso_date(plan.get('valid_from'), 'plan.valid_from')
    plan_to = _parse_iso_date(plan.get('valid_to'), 'plan.valid_to')
    if plan_from > plan_to:
        raise CalendarDataError(f"方案有效期倒序: {plan['valid_from']} > {plan['valid_to']}")

    plan_calendars = plan.get('calendars')
    if plan_calendars is not None:
        if not isinstance(plan_calendars, dict):
            raise CalendarDataError('plan.calendars 须为对象')
        for cal in plan_calendars.values():
            validate_calendar(cal)

    window_start = dep_day - timedelta(days=lookback_days)
    window_end = dep_day + timedelta(days=lookahead_days)

    expanded_plan = deepcopy(plan)
    legs = expanded_plan.get('legs')
    if not isinstance(legs, list):
        return expanded_plan

    for leg in legs:
        if not isinstance(leg, dict):
            raise CalendarDataError('plan.legs 项须为对象')
        if leg.get('trips') is None:
            continue
        _, _, _, norm_exceptions = validate_calendar(leg.get('calendar'))
        trips = expand_leg_trips(
            leg,
            window_start,
            window_end,
            plan_valid_from=plan_from,
            plan_valid_to=plan_to,
            plan_calendars=plan_calendars,
        )
        leg['calendar']['exceptions'] = norm_exceptions
        leg['trips'] = trips
    return expanded_plan
