"""Convert the desktop importer's course export into one day of JiGo sessions."""

import argparse
from datetime import date
import json
from pathlib import Path
import re
import sys

def export_sessions(timetable, travel_day, clock_table):
    calendar = timetable.get('calendar') or {}
    start = date.fromisoformat(calendar.get('begin_date') or '')
    end = date.fromisoformat(calendar['end_date']) if calendar.get('end_date') else None
    if start.weekday() != 0 or travel_day < start or (end and travel_day > end):
        raise ValueError('请选择已知学期范围内的日期，并核对学期第一周周一。')
    day_offset = (travel_day - start).days
    week, weekday = day_offset // 7 + 1, travel_day.isoweekday()

    clocks = {}
    for row in clock_table:
        key = (str(row['campus_code']), row['period'])
        start_time, end_time = row['start_time'], row['end_time']
        if key in clocks or not all(re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d', value)
                                    for value in (start_time, end_time)) or end_time <= start_time:
            raise ValueError('校区节次时刻重复或无效。')
        clocks[key] = (start_time, end_time)

    rows, skipped = [], 0
    for course in timetable['courses']:
        for session in course['sessions']:
            if session.get('kind') != 'period':
                skipped += 1
                continue
            if session['weekday'] != weekday or week not in session['weeks']:
                continue
            code = session.get('campus_code') if session.get('campus_state') == 'resolved' else None
            start_time = clocks.get((code, session['period_start']), (None, None))[0]
            end_time = clocks.get((code, session['period_end']), (None, None))[1]
            name = course.get('name')
            rows.append({
                'date': travel_day.isoformat(),
                'course_name': name if name != '未命名课程' else None,
                'start_time': start_time,
                'end_time': end_time,
                'campus': session.get('campus_name') if code else None,
                'campus_code': code,
                'room': session.get('room') or None,
            })
    return rows, skipped


def main():
    parser = argparse.ArgumentParser(description='把电脑端课表转换为指定日期的小程序课次。')
    parser.add_argument('timetable', type=Path, help='电脑端导出的 my-timetable.json')
    parser.add_argument('day', type=date.fromisoformat, help='实际出行日期 YYYY-MM-DD')
    parser.add_argument('clocks', type=Path, help='所选学期、校区已核实的节次 JSON 数组')
    parser.add_argument('output', type=Path, help='要新建的课次 JSON 文件')
    args = parser.parse_args()
    try:
        timetable = json.loads(args.timetable.read_text(encoding='utf-8-sig'))
        if not timetable.get('calendar', {}).get('begin_date'):
            raise ValueError('缺少学期起始日期，请先核对学校课表。')
        clocks = json.loads(args.clocks.read_text(encoding='utf-8-sig'))
        rows, skipped = export_sessions(timetable, args.day, clocks)
        if not 1 <= len(rows) <= 500:
            raise ValueError('指定日期须包含 1 至 500 条节次制课程，请检查选定日期。')
        with args.output.open('x', encoding='utf-8') as output:
            json.dump(rows, output, ensure_ascii=False, indent=2)
            output.write('\n')
    except FileExistsError:
        parser.exit(1, '输出文件已存在，请使用新的文件名。\n')
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        parser.exit(1, '导出失败。请核对输入文件、学期起始周、出行日期、校区节次时刻和输出路径。\n')

    missing = [index for index, row in enumerate(rows, 1) if any(not value for value in row.values())]
    print(f'已导出 {len(rows)} 条课次。区间制跳过 {skipped} 条。')
    if timetable.get('issues'):
        print(f'源课表含 {len(timetable["issues"])} 条解析问题，请在电脑端查看。')
    if missing:
        print('请在导入前补齐以下课次行的空值：' + '、'.join(map(str, missing)))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
