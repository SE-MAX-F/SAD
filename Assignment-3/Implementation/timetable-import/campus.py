"""Resolve campus values using the teaching system's own X_XQ dictionary."""

from collections import Counter
import json
from pathlib import Path


DICTIONARY_PATH = Path(__file__).with_name('campus_dictionary.json')


def clean(value):
    return '' if value is None else str(value).strip()


def dictionary_entries(value):
    if not isinstance(value, dict):
        raise ValueError('校区字典格式错误。')
    result = {}
    for code, name in value.items():
        if not isinstance(name, str):
            continue
        code, name = clean(code), clean(name)
        if code and name and len(code) <= 64 and len(name) <= 100:
            result[code] = name
    return result


def load_dictionary():
    if not DICTIONARY_PATH.exists():
        return {}
    record = json.loads(DICTIONARY_PATH.read_text(encoding='utf-8-sig'))
    if record.get('dictionary_key') != 'X_XQ':
        raise ValueError('校区字典来源不符合教学系统约定。')
    return dictionary_entries(record.get('entries'))


def resolve(value, dictionary):
    code, name = clean(value.get('campus')), clean(value.get('campusI18n'))
    if not name and (code in dictionary.values() or '校区' in code):
        name, code = code, ''
    expected = dictionary.get(code)
    if expected and name and name != expected:
        return {'campus': '', 'campus_code': code, 'campus_name': '', 'campus_state': 'conflict'}
    if expected:
        name, status = expected, 'resolved'
    elif code:
        status = 'unmapped'
    elif name:
        codes = [key for key, label in dictionary.items() if label == name]
        if not code and len(codes) == 1:
            code = codes[0]
        status = 'resolved' if name in dictionary.values() else 'provided_name'
    else:
        status = 'unmapped' if code else 'missing'
    return {'campus': name, 'campus_code': code, 'campus_name': name, 'campus_state': status}


def session_campus(entry, course, dictionary):
    # An explicit session code is authoritative even when it has no display name.
    source = entry if clean(entry.get('campus')) or clean(entry.get('campusI18n')) else course
    return resolve(source, dictionary)


def audit(raw_courses, courses, dictionary):
    raw = Counter()
    for course in raw_courses:
        if not isinstance(course, dict):
            continue
        raw[('course', clean(course.get('campus')), clean(course.get('campusI18n')))] += 1
        for entry in course.get('timeTableList') or []:
            if isinstance(entry, dict):
                raw[('session', clean(entry.get('campus')), clean(entry.get('campusI18n')))] += 1
    sessions = [session for course in courses for session in course['sessions']]
    resolved = Counter((s['campus_code'], s['campus_name'], s['campus_state']) for s in sessions)
    return {
        'dictionary_key': 'X_XQ', 'dictionary_entry_count': len(dictionary),
        'raw_values': [{'level': level, 'code': code, 'name': name, 'count': count}
                       for (level, code, name), count in sorted(raw.items())],
        'session_values': [{'code': code, 'name': name, 'state': state, 'count': count}
                           for (code, name, state), count in sorted(resolved.items())],
        'verified_session_count': sum(s['campus_state'] == 'resolved' for s in sessions),
        'unverified_session_count': sum(s['campus_state'] != 'resolved' for s in sessions),
    }
