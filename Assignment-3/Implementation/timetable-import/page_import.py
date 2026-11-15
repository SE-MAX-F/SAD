"""Import the bookmarklet's course-only export, never the full school page state."""

from normalizer import normalize
from campus import dictionary_entries


COURSE_KEYS = {'courseCode', 'newCourseCode', 'courseName', 'campus', 'campusI18n', 'classTime',
               'classRoomI18n', 'classRoomName', 'classRoomPractice', 'roomLabel', 'roomLable'}
SESSION_KEYS = {'dayOfWeek', 'timeStart', 'timeEnd', 'campus', 'campusI18n', 'roomIdI18n',
                'roomLabel', 'roomLable', 'roomCategory', 'timeTab'}


def scalar_fields(value, keys):
    return {key: item for key, item in value.items()
            if key in keys and (item is None or isinstance(item, (str, int, float, bool)))}


def import_page_export(payload):
    if not isinstance(payload, dict) or payload.get('format') != 'tongji-page-timetable/v1':
        raise ValueError('请选择“提取1系统课表”书签下载的 JSON 文件。')
    source = payload.get('source')
    if not isinstance(source, dict) or source.get('host') != '1.tongji.edu.cn' or source.get('method') != 'loaded_page_component':
        raise ValueError('文件来源格式不符合课表提取约定。')
    raw = payload.get('courses')
    if not isinstance(raw, list) or not 1 <= len(raw) <= 500:
        raise ValueError('课程列表须包含 1 至 500 条记录。')
    courses = []
    for item in raw:
        if not isinstance(item, dict):
            raise ValueError('课程记录格式错误。')
        course = scalar_fields(item, COURSE_KEYS)
        table = item.get('timeTableList')
        if table is not None:
            if not isinstance(table, list) or len(table) > 200:
                raise ValueError('课次列表格式错误。')
            course['timeTableList'] = []
            for entry in table:
                if not isinstance(entry, dict):
                    raise ValueError('课次记录格式错误。')
                session = scalar_fields(entry, SESSION_KEYS)
                weeks = entry.get('weeks')
                if weeks is not None:
                    if not isinstance(weeks, list) or len(weeks) > 100:
                        raise ValueError('教学周列表格式错误。')
                    session['weeks'] = [w for w in weeks if isinstance(w, (int, str)) and not isinstance(w, bool)]
                course['timeTableList'].append(session)
        courses.append(course)
    calendar = payload.get('calendar') or {}
    if not isinstance(calendar, dict):
        raise ValueError('学期信息格式错误。')
    dictionary = payload.get('campus_dictionary')
    if dictionary is not None:
        dictionary = dictionary_entries(dictionary)
    result = normalize(courses, {'name': str(calendar.get('name') or '所选学期'),
                                'schoolCalendar': scalar_fields(calendar, {'beginDay', 'endDay'})},
                       campus_dictionary=dictionary)
    entries = [entry for course in courses for entry in course.get('timeTableList', [])]
    result['source_mode'] = 'school_page_bookmarklet'
    result['source_calendar_id'] = str(calendar.get('id') or '')
    page_path = source.get('page_path')
    if page_path in {'/GraduateStudentTimeTable', '/StudentSchedule', '/studentTimeTable'}:
        result['source_page_path'] = page_path
    # Recompute counts from accepted course fields; uploaded inspection totals are not trusted.
    result['extraction_check'] = {
        'exported_course_count': len(courses), 'structured_session_count': len(entries),
        'parsed_session_count': result['session_count'],
        'courses_without_structured_sessions': sum(not c.get('timeTableList') for c in courses),
        'missing_course_names': sum(not c.get('courseName') for c in courses),
        'missing_weekday': sum(e.get('dayOfWeek') in (None, '') for e in entries),
        'missing_period_start': sum(e.get('timeStart') in (None, '') for e in entries),
        'missing_period_end': sum(e.get('timeEnd') in (None, '') for e in entries),
        'missing_weeks': sum(not e.get('weeks') for e in entries),
        'sessions_without_readable_room': sum(not s.get('room') for c in result['courses'] for s in c['sessions']),
        'courses_without_campus': sum(not c['campus'] and not any(s.get('campus') for s in c['sessions']) for c in result['courses']),
        'sessions_without_campus': sum(not s.get('campus_name') for s in entries_of(result)),
        'sessions_with_unverified_campus': result['campus_audit']['unverified_session_count'],
        'semester_start_available': bool(result['calendar']['begin_date']),
    }
    return result


def entries_of(result):
    return [session for course in result['courses'] for session in course['sessions']]
