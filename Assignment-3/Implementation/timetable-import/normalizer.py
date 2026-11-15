"""Convert actual school records with the existing course-session parser."""

from datetime import date, datetime, timedelta, timezone
import importlib.util
from pathlib import Path
from campus import audit, load_dictionary, resolve, session_campus


ZONE = timezone(timedelta(hours=8))
mapping_path = Path(__file__).parent.parent / "timetable-mapping" / "mapping.py"
spec = importlib.util.spec_from_file_location("course_mapping", mapping_path)
mapping = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mapping)


def calendar_date(value):
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        seconds = value / 1000 if abs(value) > 100_000_000_000 else value
        return datetime.fromtimestamp(seconds, ZONE).date().isoformat()
    if isinstance(value, str) and value:
        if value.isdigit():
            return calendar_date(int(value))
        return date.fromisoformat(value[:10]).isoformat()
    return None


def room_name(entry, course):
    # Internal roomId/classRoom values are not building names or coordinates.
    for obj, keys in [(entry, ("roomIdI18n",)), (course, ("classRoomI18n", "classRoomName", "classRoomPractice")),
                      (entry, ("roomLabel", "roomLable")), (course, ("roomLabel", "roomLable"))]:
        for key in keys:
            value = obj.get(key)
            if value and str(value).strip() != "0":
                return str(value).strip()
    return ""


def normalize(raw_courses, raw_calendar, now=None, campus_dictionary=None):
    if not isinstance(raw_courses, list):
        raise ValueError("课表返回值不是课程列表。")
    now = now or datetime.now(ZONE)
    dictionary = load_dictionary() if campus_dictionary is None else campus_dictionary
    current = raw_calendar if isinstance(raw_calendar, dict) else {}
    school = current.get("schoolCalendar") or {}
    try:
        begin = calendar_date(school.get("beginDay"))
        end = calendar_date(school.get("endDay"))
    except (ValueError, OverflowError, OSError):
        begin = end = None
    calendar = {"name": str(current.get("name") or "本学期"),
                "week": current.get("week"), "begin_date": begin, "end_date": end}
    courses, issues = [], []
    for index, raw in enumerate(raw_courses):
        if not isinstance(raw, dict):
            issues.append({"course_index": index, "message": "课程记录不是对象。"})
            continue
        item = {"id": str(index), "name": str(raw.get("courseName") or "未命名课程"),
                **resolve(raw, dictionary),
                "room": room_name({}, raw), "schedule_text": str(raw.get("classTime") or ""),
                "sessions": []}
        try:
            sessions = mapping.expand_sessions(raw)
        except mapping.MappingError as error:
            issues.append({"course_index": index, "message": str(error)})
            courses.append(item)
            continue
        entries = raw.get("timeTableList") or []
        for number, parsed in enumerate(sessions):
            if parsed["kind"] == "range":
                item["sessions"].append({"kind": "range", "start": parsed["start"],
                                         "end": parsed["end"], "room": item["room"],
                                         **resolve(raw, dictionary)})
                continue
            entry = entries[number] if number < len(entries) and isinstance(entries[number], dict) else {}
            session = {"kind": "period", "weekday": parsed["weekday"],
                       "period_start": parsed["period_start"], "period_end": parsed["period_end"],
                       "weeks": parsed["teaching_weeks"],
                       **session_campus(entry, raw, dictionary),
                       "room": room_name(entry, raw), "next_date": None}
            if begin and date.fromisoformat(begin).weekday() == 0:
                day = mapping.next_occurrence_date(parsed, begin, now.date())
                if day and (not end or day <= date.fromisoformat(end)):
                    session["next_date"] = day.isoformat()
            item["sessions"].append(session)
        courses.append(item)
    return {"calendar": calendar, "courses": courses, "issues": issues,
            "course_count": len(courses),
            "session_count": sum(len(c["sessions"]) for c in courses),
            "imported_at": now.isoformat(), 'campus_audit': audit(raw_courses, courses, dictionary)}
