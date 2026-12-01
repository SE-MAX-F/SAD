"""只读核验同日跨校区课次交接样例包与 mapping.py 实算及 fixtures.json 一致；不写任何文件。"""
from datetime import date, datetime
import json
from pathlib import Path
import sys

SAMPLE_DIR = Path(__file__).resolve().parent
MAPPING_DIR = SAMPLE_DIR.parents[1]
IMPL_DIR = SAMPLE_DIR.parents[2]

if str(MAPPING_DIR) not in sys.path:
    sys.path.insert(0, str(MAPPING_DIR))

from mapping import MappingError, to_between_courses_condition, to_single_course_condition  # noqa: E402


def load_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def check(checks, name, actual, expected):
    if actual != expected:
        raise AssertionError(f'{name}: {actual!r} != {expected!r}')
    checks.append(name)


def main():
    checks = []
    courses_doc = load_json(SAMPLE_DIR / 'courses.json')
    single_doc = load_json(SAMPLE_DIR / 'single-course-expected.json')
    between_doc = load_json(SAMPLE_DIR / 'between-courses-expected.json')

    fixtures = load_json(MAPPING_DIR / 'fixtures.json')
    campus_dict = load_json(IMPL_DIR / 'timetable-import/campus_dictionary.json')

    # 1. 合成测试数据标注与校区字典一致
    for label, doc in [('courses.json', courses_doc), ('single', single_doc), ('between', between_doc)]:
        check(checks, f'{label} 含合成测试数据标注', '合成测试数据' in doc.get('notice', ''), True)

    code_to_name = campus_dict['entries']
    for item in courses_doc['imported_courses']:
        check(checks, f'课次 {item["course_session_id"]} 校区代码与学校字典一致',
              code_to_name.get(item['campus_code']), item['campus'])

    # 2. 与 fixtures.json 同日跨校区基线一致
    fixture_courses = {c['courseCode']: c for c in fixtures['courses']}
    raw_by_code = {c['courseCode']: c for c in courses_doc['raw_courses']}
    check(checks, '样例包校历与 fixtures.json 一致', courses_doc['academic_calendar'], fixtures['academic_calendar'])
    check(checks, '样例包节次时刻表与 fixtures.json 一致', courses_doc['campus_period_clock'], fixtures['campus_period_clock'])
    for code in ('200301', '102031'):
        for field in ('teachingClassId', 'courseCode', 'courseName', 'campus', 'campusI18n', 'classTime', 'classRoom'):
            check(checks, f'课程 {code}.{field} 与 fixtures.json 一致', raw_by_code[code][field], fixture_courses[code][field])

    # 3. 实算复核单门课与两门相邻课
    after = date.fromisoformat(courses_doc['after_date'])
    calendar = courses_doc['academic_calendar']
    clock = courses_doc['campus_period_clock']

    actual_single = to_single_course_condition(raw_by_code['102031'], calendar, clock, after)
    check(checks, '单门课实算与 single-course-expected.json 一致', actual_single, single_doc['mapping_output'])
    check(checks, '单门课实算与 fixtures.json handover_cases 一致',
          actual_single, fixtures['handover_cases']['same_day_cross_campus']['single_course_expected'])

    actual_between = to_between_courses_condition(raw_by_code['200301'], raw_by_code['102031'], calendar, clock, after)
    check(checks, '两门相邻课实算与 between-courses-expected.json 一致', actual_between, between_doc['mapping_output'])
    check(checks, '两门相邻课实算与 fixtures.json handover_cases 一致',
          actual_between, fixtures['handover_cases']['same_day_cross_campus']['between_courses_expected'])

    # 4. 倒序选课拒绝
    try:
        to_between_courses_condition(raw_by_code['102031'], raw_by_code['200301'], calendar, clock, after)
    except MappingError:
        check(checks, '倒序选课抛出 MappingError', True, True)
    else:
        check(checks, '倒序选课抛出 MappingError', False, True)

    # 5. 规范化课次与接口示例语义一致
    sess_prev, sess_target = courses_doc['imported_courses']
    check(checks, '两门课为同日跨校区',
          [sess_prev['date'] == sess_target['date'], sess_prev['campus_code'] != sess_target['campus_code']],
          [True, True])
    check(checks, '前课下课时刻对应 departure_at',
          f"{sess_prev['date']}T{sess_prev['end_time']}:00+08:00",
          actual_between['departure_at'])
    check(checks, '后课上课时刻对应 latest_arrival_at',
          f"{sess_target['date']}T{sess_target['start_time']}:00+08:00",
          actual_between['latest_arrival_at'])

    dep_dt = datetime.fromisoformat(actual_between['departure_at'])
    arr_dt = datetime.fromisoformat(actual_between['latest_arrival_at'])
    check(checks, '上海时区偏移 +08:00', [dep_dt.utcoffset().total_seconds(), arr_dt.utcoffset().total_seconds()], [28800, 28800])
    check(checks, '前课结束早于后课开始', dep_dt < arr_dt, True)

    # 单课接口示例：已有出发条件 -> query_ready；缺少出发钟点 -> needs_input 且保留课程终点和到课时间
    s_ready = single_doc['interface_examples']['with_known_origin_and_departure']['expected_response']
    check(checks, '单课已有出发条件为 query_ready', s_ready['state'], 'query_ready')
    check(checks, '单课保留用户起点与出发时刻来源',
          [s_ready['condition_origins']['origin'], s_ready['condition_origins']['departure_at']],
          ['user', 'user'])
    check(checks, '单课带入课程终点与到课时刻',
          [s_ready['form_conditions']['destination']['room'], s_ready['form_conditions']['latest_arrival_at']],
          ['3102', '2026-11-06T14:00:00+08:00'])

    s_needs = single_doc['interface_examples']['missing_departure_time']['expected_response']
    check(checks, '单课缺出发钟点返回 needs_input',
          [s_needs['state'], s_needs['form_conditions']['departure_at'], s_needs['clarification']['field']],
          ['needs_input', None, 'departure_at'])

    # 两门课接口示例
    b_ready = between_doc['interface_example']['expected_response']
    check(checks, '两门课生成完整条件为 query_ready',
          [
              b_ready['state'],
              b_ready['departure_intent'],
              b_ready['form_conditions']['departure_mode'],
              b_ready['form_conditions']['origin']['room'],
              b_ready['form_conditions']['destination']['room'],
              b_ready['form_conditions']['departure_at'],
              b_ready['form_conditions']['latest_arrival_at'],
          ],
          [
              'query_ready',
              'scheduled',
              'earliest',
              'A101',
              '3102',
              '2026-11-06T09:40:00+08:00',
              '2026-11-06T14:00:00+08:00',
          ])

    print(f'{len(checks)}/{len(checks)} cross-campus timetable sample checks passed')


if __name__ == '__main__':
    main()
