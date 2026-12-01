"""课表接入字段转换设计试验：合成课程记录 → 出行条件；不调用同济教务接口。"""
from datetime import date, datetime, time, timedelta, timezone
import re

SHANGHAI = timezone(timedelta(hours=8))

WEEKDAY_CN = {'一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 7, '天': 7}


class MappingError(Exception):
    """表示缺项或资料不足，不生成出行条件；调用方按第 9.8.3 节处理。"""


def _clean_room(*values):
    for value in values:
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def parse_class_time(raw):
    """解析 classTime；区间制返回 {kind: 'range', ...}，节次制返回 {kind: 'period', ...}。"""
    if not isinstance(raw, str) or not raw.strip():
        raise MappingError('classTime 缺失或不是文本')
    raw = raw.strip()
    interval = re.fullmatch(r'(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})\s*-\s*(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})', raw)
    if interval:
        try:
            start, end = (datetime.fromisoformat(value) for value in interval.groups())
        except ValueError as exc:
            raise MappingError('classTime 区间日期时间错误') from exc
        if end < start:
            raise MappingError('classTime 区间结束早于开始')
        return dict(kind='range', start=interval[1], end=interval[2])
    match = re.fullmatch(r'星期([一二三四五六日天])\s*(\d+)(?:-(\d+))?节\s*\[([^\[\]]+)\]', raw)
    if match is None:
        raise MappingError(f'classTime 格式无法解析: {raw!r}')
    weekday, p_start, p_end, week_text = match.groups()
    period_start, period_end = int(p_start), int(p_end or p_start)
    if not 1 <= period_start <= period_end:
        raise MappingError('节次须为正整数且开始不晚于结束')
    weeks = set()
    for part in re.split(r'[,，、]', week_text):
        week_match = re.fullmatch(r'\s*(\d+)(?:\s*-\s*(\d+))?\s*([单双])?\s*', part)
        if not week_match:
            raise MappingError(f'教学周格式无法解析: {week_text!r}')
        first, last, parity = week_match.groups()
        first, last = int(first), int(last or first)
        if not 1 <= first <= last:
            raise MappingError('教学周须为正整数且开始不晚于结束')
        weeks.update(w for w in range(first, last + 1)
                     if not parity or w % 2 == (1 if parity == '单' else 0))
    if not weeks:
        raise MappingError('教学周集合为空')
    return dict(kind='period', weekday=WEEKDAY_CN[weekday], period_start=period_start,
                period_end=period_end, teaching_weeks=sorted(weeks))


def _split_class_time(raw):
    """把 classTime 按逗号/分号拆成逐课次文本；区间制整串保留，拆出空段视为格式错误。"""
    if not isinstance(raw, str) or not raw.strip():
        raise MappingError('classTime 缺失或不是文本')
    if re.match(r'\s*\d{4}-', raw):
        return [raw]
    parts, start, depth = [], 0, 0
    for index, char in enumerate(raw):
        if char == '[':
            depth += 1
        elif char == ']':
            depth -= 1
        elif char in ',，;；' and depth == 0:
            parts.append(raw[start:index].strip())
            start = index + 1
        if depth not in (0, 1):
            raise MappingError('classTime 教学周括号不完整')
    if depth:
        raise MappingError('classTime 教学周括号不完整')
    parts.append(raw[start:].strip())
    if not all(parts):
        raise MappingError(f'classTime 含空课次: {raw!r}')
    return parts


def _session_from_entry(entry, course):
    """把官方 timeTableList 的一项转为课次；字段缺失或不合法统一返回 MappingError。"""
    if not isinstance(entry, dict):
        raise MappingError('timeTableList 项不是对象')
    try:
        weekday, p_start, p_end = int(entry['dayOfWeek']), int(entry['timeStart']), int(entry['timeEnd'])
        weeks = sorted({int(w) for w in entry['weeks']})
    except (KeyError, TypeError, ValueError) as exc:
        raise MappingError('timeTableList 项缺少或错误的 dayOfWeek/timeStart/timeEnd/weeks') from exc
    if not 1 <= weekday <= 7 or not 1 <= p_start <= p_end or not weeks or weeks[0] < 1:
        raise MappingError('timeTableList 项的星期、节次或教学周不合法')
    return dict(kind='period', weekday=weekday, period_start=p_start, period_end=p_end,
                teaching_weeks=weeks, campus=entry.get('campus') or course.get('campus'),
                campus_name=entry.get('campusI18n') or course.get('campusI18n'),
                room=_clean_room(entry.get('classRoom'), entry.get('room'), course.get('classRoom'), course.get('room')))


def expand_sessions(course):
    """把一门课展开为逐课次列表（每项含 weekday/节次/教学周/校区/教室）。

    有非空 timeTableList 时以其为准，并与 classTime 逐项核对；否则只用 classTime 拆分。
    区间制只允许单项，且不得与节次制混用。"""
    table = course.get('timeTableList')
    if table:
        sessions = [_session_from_entry(e, course) for e in table]
        raw = course.get('classTime')
        if isinstance(raw, str) and raw.strip():
            texts = [parse_class_time(t) for t in _split_class_time(raw)]
            key = lambda s: (s['weekday'], s['period_start'], s['period_end'], tuple(s['teaching_weeks']))
            if any(t['kind'] != 'period' for t in texts) or \
                    sorted(map(key, texts)) != sorted(map(key, sessions)):
                raise MappingError('classTime 与 timeTableList 的课次不一致，不生成出行条件')
        return sessions
    parsed = [parse_class_time(t) for t in _split_class_time(course.get('classTime'))]
    if any(p['kind'] == 'range' for p in parsed) and len(parsed) > 1:
        raise MappingError('区间制与其他课次混用，无法解析')
    room = _clean_room(course.get('classRoom'), course.get('room'))
    for p in parsed:
        p['campus'], p['campus_name'] = course.get('campus'), course.get('campusI18n')
        p['room'] = room
    return parsed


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


def _session_windows_detailed(course, academic_calendar, clock_table, after_date):
    windows = []
    for s in expand_sessions(course):
        day = next_occurrence_date(s, academic_calendar['week1_monday'], after_date)
        if day is None:
            continue
        start_row = period_clock(s['campus'], s['period_start'], clock_table)
        end_row = period_clock(s['campus'], s['period_end'], clock_table)
        start_dt = datetime.combine(day, time.fromisoformat(start_row['start_time']), SHANGHAI)
        end_dt = datetime.combine(day, time.fromisoformat(end_row['end_time']), SHANGHAI)
        if end_dt < start_dt:
            raise MappingError('课程结束早于开始，检查校区节次时刻表')
        windows.append(dict(
            start_dt=start_dt,
            end_dt=end_dt,
            campus=s['campus'],
            campus_name=s['campus_name'],
            room=s.get('room'),
        ))
    if not windows:
        raise MappingError('教学周集合中没有不早于参照日期的课次')
    return sorted(windows, key=lambda w: (w['start_dt'], w['end_dt'], w['campus'] or '', w['room'] or ''))


def session_windows(course, academic_calendar, clock_table, after_date):
    """逐课次计算各自下一次上课，返回按开始时间升序的 [(start, end, campus, campus_name)]。

    无后续课次的课次跳过；全部用尽或缺节次时刻时抛出 MappingError。"""
    return [
        (w['start_dt'], w['end_dt'], w['campus'], w['campus_name'])
        for w in _session_windows_detailed(course, academic_calendar, clock_table, after_date)
    ]


def course_session_window(course, academic_calendar, clock_table, after_date):
    """返回该课程各课次中最近一次上课的 (start_datetime, end_datetime)；缺项时抛出 MappingError。"""
    start_dt, end_dt, _, _ = session_windows(course, academic_calendar, clock_table, after_date)[0]
    return start_dt, end_dt


def to_single_course_condition(course, academic_calendar, clock_table, after_date):
    """单门课：取最近一次课次；终点为该课次校区及教室，latest_arrival_at 为上课时间；不生成出发条件。"""
    w = _session_windows_detailed(course, academic_calendar, clock_table, after_date)[0]
    return dict(
        destination_campus=w['campus'],
        destination_campus_name=w['campus_name'],
        destination_room=w['room'],
        latest_arrival_at=w['start_dt'].isoformat(),
    )


def to_between_courses_condition(course_a, course_b, academic_calendar, clock_table, after_date):
    """课间出行：在两门课的各课次中，取最早的同一具体日期且前课结束不晚于后课开始的一对。"""
    wins_a = _session_windows_detailed(course_a, academic_calendar, clock_table, after_date)
    wins_b = _session_windows_detailed(course_b, academic_calendar, clock_table, after_date)
    same_day = [(a, b) for a in wins_a for b in wins_b if a['end_dt'].date() == b['start_dt'].date()]
    if not same_day:
        raise MappingError('两门课下一次上课日期不一致，不能直接组成课间出行条件')
    valid = sorted(
        ((a, b) for a, b in same_day if a['end_dt'] <= b['start_dt']),
        key=lambda pair: (pair[0]['start_dt'], pair[0]['end_dt'], pair[1]['start_dt'], pair[1]['end_dt']),
    )
    if not valid:
        raise MappingError('前课结束晚于后课开始，课程倒序或重叠，请重新选择课程或手动填写')
    a, b = valid[0]
    return dict(
        origin_campus=a['campus'],
        origin_campus_name=a['campus_name'],
        origin_room=a['room'],
        destination_campus=b['campus'],
        destination_campus_name=b['campus_name'],
        destination_room=b['room'],
        departure_mode='earliest',
        departure_at=a['end_dt'].isoformat(),
        latest_arrival_at=b['start_dt'].isoformat(),
    )
