"""执行课表字段转换合成样例，核对节次解析、单课与课间条件生成、缺项处理；不调用外部接口。"""
import hashlib
import json
from datetime import date, datetime, timezone
from pathlib import Path

from mapping import (MappingError, to_between_courses_condition,
                      to_single_course_condition)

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
check('节次制单课到课时刻', cond_101019['latest_arrival_at'], '2026-11-06T10:00:00')

# 区间制课程不生成具体节次出行条件。
try:
    to_single_course_condition(courses['100165'], calendar, clock, after)
except MappingError as e:
    check('区间制课程拒绝生成节次条件', True, True)
else:
    check('区间制课程拒绝生成节次条件', False, True)

# 跨校区课间出行：嘉定校区示例课程（4校区 1-2节）与四平路校区课程（101019，3-4节）
# 嘉定课程星期五 1-2 节 [1-17]，起点为嘉定校区，终点为四平路校区。
cond_between = to_between_courses_condition(courses['200301'], courses['101019'], calendar, clock, after)
check('课间出行起终点', [cond_between['origin_campus'], cond_between['destination_campus']], ['4', '1'])
check('课间出行出发模式与时刻', [cond_between['departure_mode'], cond_between['departure_at']],
      ['earliest', '2026-11-06T09:40:00'])
check('课间出行到课时刻', cond_between['latest_arrival_at'], '2026-11-06T10:00:00')

# 缺少校区节次时刻的课程：资料不足，不生成条件。
try:
    to_single_course_condition(courses['300401'], calendar, clock, after)
except MappingError as e:
    check('缺节次时刻标记资料不足', True, True)
else:
    check('缺节次时刻标记资料不足', False, True)

# classTime 为空：缺项，不生成条件。
try:
    to_single_course_condition(courses['400501'], calendar, clock, after)
except MappingError as e:
    check('classTime 缺失标记缺项', True, True)
else:
    check('classTime 缺失标记缺项', False, True)

report = dict(
    executed_at_utc=datetime.now(timezone.utc).isoformat(),
    scope='离线合成课表字段转换；不含同济教务接口调用、授权流程或真实课表数据',
    source_sha256={n: hashlib.sha256((ROOT / n).read_bytes()).hexdigest()
                   for n in ('fixtures.json', 'mapping.py', 'check_mapping.py')},
    passed=len(checks), total=len(checks), checks=checks)
(ROOT / 'results.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(f'{len(checks)}/{len(checks)} checks passed; results.json written')
