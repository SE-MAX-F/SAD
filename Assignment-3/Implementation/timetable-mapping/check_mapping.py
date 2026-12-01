"""执行课表字段转换合成样例，核对节次解析、单课与课间条件生成、缺项处理；不调用外部接口。"""
from copy import deepcopy
import hashlib
import json
from datetime import date, datetime, timezone
from pathlib import Path

from mapping import (MappingError, expand_sessions, parse_class_time, session_windows,
                      to_between_courses_condition, to_single_course_condition)

ROOT = Path(__file__).resolve().parent
data = json.loads((ROOT / 'fixtures.json').read_text(encoding='utf-8'))
checks = []


def check(name, actual, expected):
    passed = actual == expected
    checks.append(dict(name=name, passed=passed, actual=actual, expected=expected))
    if not passed:
        raise AssertionError(f'{name}: {actual!r} != {expected!r}')


courses = {c['courseCode']: c for c in data['courses']}
calendar = data['academic_calendar']
clock = data['campus_period_clock']
after = date(2026, 11, 1)

# 节次制单课：101019 第 3-4 节，星期五，教学周 1-17，学期首周一 2026-09-07。
cond_101019 = to_single_course_condition(courses['101019'], calendar, clock, after)
check('节次制单课终点与校区', [cond_101019['destination_campus'], cond_101019['destination_campus_name']],
      ['1', '四平路校区'])
check('节次制单课到课时刻', cond_101019['latest_arrival_at'], '2026-11-06T10:00:00+08:00')
check('节次制单课保留教室', cond_101019['destination_room'], '2515')

# 区间制课程不生成具体节次出行条件。
try:
    to_single_course_condition(courses['100165'], calendar, clock, after)
except MappingError:
    check('区间制课程拒绝生成节次条件', True, True)
else:
    check('区间制课程拒绝生成节次条件', False, True)

# 跨校区课间出行：嘉定校区示例课程（3校区 1-2节）与四平路校区课程（101019，3-4节）
# 嘉定课程星期五 1-2 节 [1-17]，起点为嘉定校区，终点为四平路校区。
cond_between = to_between_courses_condition(courses['200301'], courses['101019'], calendar, clock, after)
check('课间出行起终点', [cond_between['origin_campus'], cond_between['destination_campus']], ['3', '1'])
check('课间出行起终教室', [cond_between['origin_room'], cond_between['destination_room']], ['A101', '2515'])
check('课间出行出发模式与时刻', [cond_between['departure_mode'], cond_between['departure_at']],
      ['earliest', '2026-11-06T09:40:00+08:00'])
check('课间出行到课时刻', cond_between['latest_arrival_at'], '2026-11-06T10:00:00+08:00')

# 同日跨校区交接样例（嘉定 1-2 节 08:00-09:40 A101 → 四平 5-6 节 14:00-15:40 3102）
handover = data['handover_cases']
handover_after = date.fromisoformat(handover['after_date'])
pair = handover['same_day_cross_campus']
prev_course = courses[pair['previous_course_code']]
target_course = courses[pair['target_course_code']]

single_handover = to_single_course_condition(target_course, calendar, clock, handover_after)
check('跨校区交接样例单门课完整条件', single_handover, pair['single_course_expected'])
check('单门课转换不自动填入起点或出发时刻',
      any(k in single_handover for k in ('origin_campus', 'origin_room', 'departure_at', 'departure_mode')),
      False)

between_handover = to_between_courses_condition(prev_course, target_course, calendar, clock, handover_after)
check('跨校区交接样例两门相邻课完整条件', between_handover, pair['between_courses_expected'])

# 缺少校区节次时刻的课程：资料不足，不生成条件。
try:
    to_single_course_condition(courses['300401'], calendar, clock, after)
except MappingError:
    check('缺节次时刻标记资料不足', True, True)
else:
    check('缺节次时刻标记资料不足', False, True)

# classTime 为空：缺项，不生成条件。
try:
    to_single_course_condition(courses['400501'], calendar, clock, after)
except MappingError:
    check('classTime 缺失标记缺项', True, True)
else:
    check('classTime 缺失标记缺项', False, True)


def expect_mapping_error(name, action):
    try:
        action()
    except MappingError:
        check(name, True, True)
    else:
        check(name, False, True)


expect_mapping_error('拒绝倒序课程', lambda: to_between_courses_condition(
    courses['101019'], courses['200301'], calendar, clock, after))
expect_mapping_error('交接样例倒序选课拒绝', lambda: to_between_courses_condition(
    target_course, prev_course, calendar, clock, handover_after))
overlap_clock = deepcopy(clock)
overlap_clock[0]['start_time'] = '09:30'
expect_mapping_error('拒绝重叠课程', lambda: to_between_courses_condition(
    courses['200301'], courses['101019'], calendar, overlap_clock, after))
touching_clock = deepcopy(clock)
touching_clock[0]['start_time'] = '09:40'
touching = to_between_courses_condition(courses['200301'], courses['101019'], calendar, touching_clock, after)
check('课程边界相等保留零出行窗口供查询判断', touching['departure_at'], touching['latest_arrival_at'])
check('课表输出显式上海时区', [datetime.fromisoformat(cond_between[k]).utcoffset().total_seconds()
      for k in ('departure_at', 'latest_arrival_at')], [28800, 28800])

no_room_course = dict(target_course, classRoom=None)
check('教室缺失时保留 null 且继续按校区生成条件',
      [to_single_course_condition(no_room_course, calendar, clock, handover_after)['destination_room'],
       to_single_course_condition(no_room_course, calendar, clock, handover_after)['destination_campus']],
      [None, '1'])

for name, raw in [
    ('星期字段截断', '星期'), ('教学周非数字', '星期五 3-4节 [x]'),
    ('教学周空值', '星期五 3-4节 []'), ('教学周倒序', '星期五 3-4节 [17-1]'),
    ('节次倒序', '星期五 4-3节 [1-17]'), ('零节次', '星期五 0节 [1]'),
    ('零教学周', '星期五 3节 [0]'), ('文本类型错误', 123),
    ('空白文本', '  '), ('区间日期非法', '2026-99-01 00:00:00-2026-11-20 00:00:00')
]:
    expect_mapping_error(name + '统一返回MappingError', lambda raw=raw: parse_class_time(raw))
check('单节单周正常解析', parse_class_time('星期五 3节 [1]')['teaching_weeks'], [1])
check('区间制保留完整起止日期', parse_class_time(courses['100165']['classTime'])['start'],
      '2026-11-09 00:00:00')


# 多课次：官方示例 "星期五 3-4节 [1-17],星期三 5-6节 [1-17]" 附 timeTableList。
multi = data['multi_session_courses'][0]
sess = expand_sessions(multi)
check('多课次展开为两次课', [[s['weekday'], s['period_start'], s['period_end']] for s in sess],
      [[5, 3, 4], [3, 5, 6]])
check('多课次逐次换算且按时间升序', [w[0].isoformat() for w in session_windows(multi, calendar, clock, after)],
      ['2026-11-04T14:00:00+08:00', '2026-11-06T10:00:00+08:00'])
check('多课次单课条件取最近一次', to_single_course_condition(multi, calendar, clock, after)['latest_arrival_at'],
      '2026-11-04T14:00:00+08:00')
check('多课次参照日后移则取下一次', to_single_course_condition(multi, calendar, clock, date(2026, 11, 5))['latest_arrival_at'],
      '2026-11-06T10:00:00+08:00')
override_multi = deepcopy(multi)
override_multi['timeTableList'][1]['classRoom'] = '南楼402'
check('多课次独立教室优先于课程默认教室',
      to_single_course_condition(override_multi, calendar, clock, after)['destination_room'],
      '南楼402')
text_only = {k: v for k, v in multi.items() if k != 'timeTableList'}
check('无 timeTableList 时按 classTime 拆分', len(expand_sessions(text_only)), 2)
check('多课次课间出行选同日可行的一对', to_between_courses_condition(
    courses['200301'], multi, calendar, clock, after)['latest_arrival_at'], '2026-11-06T10:00:00+08:00')
mismatch = dict(multi, classTime='星期五 3-4节 [1-17],星期一 5-6节 [1-17]')
expect_mapping_error('classTime 与 timeTableList 不一致', lambda: expand_sessions(mismatch))
bad_entry = dict(multi, timeTableList=[{'dayOfWeek': 5, 'timeStart': 4, 'timeEnd': 3, 'weeks': [1]}])
expect_mapping_error('timeTableList 节次倒序', lambda: expand_sessions(bad_entry))
expect_mapping_error('多课次末尾空课次', lambda: expand_sessions(dict(text_only, classTime='星期五 3-4节 [1-17],')))
expect_mapping_error('区间制与节次制混用', lambda: expand_sessions(dict(
    text_only, classTime='2026-11-09 00:00:00-2026-11-20 00:00:00,星期五 3-4节 [1-17]')))

report = dict(
    executed_at_utc=datetime.now(timezone.utc).isoformat(),
    scope='离线合成课表字段转换；不含同济教务接口调用、授权流程或真实课表数据',
    source_sha256={n: hashlib.sha256((ROOT / n).read_bytes()).hexdigest()
                   for n in ('fixtures.json', 'mapping.py', 'check_mapping.py')},
    passed=len(checks), total=len(checks), checks=checks)
(ROOT / 'results.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(f'{len(checks)}/{len(checks)} checks passed; results.json written')
