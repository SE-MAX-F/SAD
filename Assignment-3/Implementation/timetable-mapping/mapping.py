"""课表接入字段转换设计试验：合成课程记录 → 出行条件；不调用同济教务接口。"""
from datetime import date, datetime, time, timedelta

WEEKDAY_CN = {'一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 7, '天': 7}


class MappingError(Exception):
    """表示缺项或资料不足，不生成出行条件；调用方按第 9.8.3 节处理。"""


def parse_class_time(raw):
    """解析 classTime；区间制返回 {kind: 'range', ...}，节次制返回 {kind: 'period', ...}。"""
    if not raw:
        raise MappingError('classTime 为空')
    raw = raw.strip()
    if raw[:4].isdigit() and '-' in raw and ':' in raw:
        start_str, end_str = raw.split('-', 1)
        return dict(kind='range', start=start_str.strip(), end=end_str.strip())
    if not raw.startswith('星期'):
        raise MappingError(f'classTime 格式无法解析: {raw!r}')
    weekday_char = raw[2]
    weekday = WEEKDAY_CN.get(weekday_char)
    if weekday is None:
        raise MappingError(f'无法识别的星期: {raw!r}')
    rest = raw[3:].strip()
    if '节' not in rest or '[' not in rest:
        raise MappingError(f'缺少节次或教学周: {raw!r}')
    period_part, week_part = rest.split('节', 1)
    period_part = period_part.strip()
    if '-' in period_part:
        p_start, p_end = period_part.split('-', 1)
    else:
        p_start = p_end = period_part
    try:
        period_start, period_end = int(p_start), int(p_end)
    except ValueError:
        raise MappingError(f'节次不是数字: {raw!r}')
    week_part = week_part.strip()
    if not (week_part.startswith('[') and week_part.endswith(']')):
        raise MappingError(f'教学周格式错误: {raw!r}')
    week_range = week_part[1:-1]
    if '-' in week_range:
        w_start, w_end = week_range.split('-', 1)
        teaching_weeks = list(range(int(w_start), int(w_end) + 1))
    else:
        teaching_weeks = [int(week_range)]
    return dict(kind='period', weekday=weekday, period_start=period_start,
                period_end=period_end, teaching_weeks=teaching_weeks)


def next_occurrence_date(parsed, week1_monday, after_date):
    """返回不早于 after_date 的下一次上课日期；教学周集合用尽时返回 None。"""
    if parsed['kind'] != 'period':
        raise MappingError('区间制 classTime 不生成具体节次出行条件')
    monday = date.fromisoformat(week1_monday)
    for week in sorted(parsed['teaching_weeks']):
        day = monday + timedelta(days=(week - 1) * 7 + (parsed['weekday'] - 1))
        if day >= after_date:
            return day
    return None


def period_clock(campus_code, period, clock_table):
    for row in clock_table:
        if row['campus_code'] == campus_code and row['period'] == period:
            return row
    raise MappingError(f'校区 {campus_code} 节次 {period} 缺少节次时刻')


def course_session_window(course, academic_calendar, clock_table, after_date):
    """返回该课程下一次上课的 (start_datetime, end_datetime)；缺项时抛出 MappingError。"""
    parsed = parse_class_time(course.get('classTime'))
    day = next_occurrence_date(parsed, academic_calendar['week1_monday'], after_date)
    if day is None:
        raise MappingError('教学周集合中没有不早于参照日期的课次')
    start_row = period_clock(course['campus'], parsed['period_start'], clock_table)
    end_row = period_clock(course['campus'], parsed['period_end'], clock_table)
    start_dt = datetime.combine(day, time.fromisoformat(start_row['start_time']))
    end_dt = datetime.combine(day, time.fromisoformat(end_row['end_time']))
    return start_dt, end_dt


def to_single_course_condition(course, academic_calendar, clock_table, after_date):
    """单门课：终点为该课校区，latest_arrival_at 为上课时间；不生成出发条件，交由用户或定位补填。"""
    start_dt, _ = course_session_window(course, academic_calendar, clock_table, after_date)
    return dict(destination_campus=course['campus'], destination_campus_name=course['campusI18n'],
                latest_arrival_at=start_dt.isoformat())


def to_between_courses_condition(course_a, course_b, academic_calendar, clock_table, after_date):
    """课间出行：A 下课到 B 上课；仅当两门课为同一次具体日期时生成，跨校区示例按不同校区字段体现。"""
    _, end_a = course_session_window(course_a, academic_calendar, clock_table, after_date)
    start_b, _ = course_session_window(course_b, academic_calendar, clock_table, after_date)
    if end_a.date() != start_b.date():
        raise MappingError('两门课下一次上课日期不一致，不能直接组成课间出行条件')
    return dict(origin_campus=course_a['campus'], origin_campus_name=course_a['campusI18n'],
                destination_campus=course_b['campus'], destination_campus_name=course_b['campusI18n'],
                departure_mode='earliest', departure_at=end_a.isoformat(),
                latest_arrival_at=start_b.isoformat())
