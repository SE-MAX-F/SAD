"""识别同济 1 系统紫色课程卡片，返回可核对的课次。"""
import base64
from datetime import date
from io import BytesIO
import json
from pathlib import Path
import re
import sys
import unicodedata


MAX_BYTES = 5 * 1024 * 1024
MAX_PIXELS = 12_000_000
WEEKDAYS = dict(zip('一二三四五六日', range(1, 8))) | {'天': 7}
PERIOD = re.compile(r'^第?(\d{1,2})节(?:课)?$')
CLOCK = re.compile(r'(?:[01]\d|2[0-3]):[0-5]\d')
COURSE_CODE = re.compile(r'\(\d{7,18}[)}]\[')
ONLINE = re.compile(r'^(?:在线(?:体育|教学|授课|课程|课|学习|上课)|线上(?:体育|教学|授课|课|学习|上课)?|网络授课|网课|无需到场)')
TEACHER = re.compile(r'[\u4e00-\u9fff·]{2,8}\(\d{4,6}\)')
WEEK_PREFIX = re.compile(r'([\d,、周单双\-–~至]+)(\]?)')
CAMPUSES = json.loads((Path(__file__).parent / '../timetable-import/campus_dictionary.json')
                     .read_text(encoding='utf-8'))['entries']
AUTUMN_2026 = json.loads((Path(__file__).parent / '../timetable-mapping/tongji-2026-autumn.json')
                        .read_text(encoding='utf-8'))


class InvalidInput(ValueError):
    pass


def compact(text):
    return re.sub(r'\s+', '', unicodedata.normalize('NFKC', text))


def teaching_weeks(text):
    weeks = set()
    for part in compact(text).rstrip('周').replace('、', ',').split(','):
        match = re.fullmatch(r'(\d{1,2})(?:[-–~至](\d{1,2}))?([单双]?)', part)
        if not match:
            return None
        start, end, parity = match.groups()
        start, end = int(start), int(end or start)
        if not 1 <= start <= end <= 30:
            return None
        weeks.update(week for week in range(start, end + 1)
                     if not parity or week % 2 == (parity == '单'))
    return sorted(weeks) or None


def read_context(payload):
    data = payload.get('context', {})
    if not isinstance(data, dict):
        raise InvalidInput('context 须为对象。')
    travel = data.get('travel_date')
    monday = data.get('week1_monday')
    for value in (travel, monday):
        if value is not None and (not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d\d-\d\d', value)):
            raise InvalidInput('日期须为 YYYY-MM-DD。')
    try:
        travel = date.fromisoformat(travel) if travel else None
        monday = date.fromisoformat(monday) if monday else None
    except ValueError as exc:
        raise InvalidInput('日期无效。') from exc
    if (monday and monday.weekday() != 0) or (travel and monday and not 0 <= (travel - monday).days < 210):
        raise InvalidInput('请核对学期第一周周一及出行日期。')
    campus = data.get('campus')
    if campus is not None and (campus == '其他' or campus not in CAMPUSES.values()):
        raise InvalidInput('请填写已确认的校区全称。')
    clocks = {}
    rows = data.get('period_clock', [])
    term = AUTUMN_2026['academic_calendar']
    if travel and monday and monday.isoformat() == term['week1_monday']:
        if travel > date.fromisoformat(term['end_date']):
            raise InvalidInput('所选日期超过本学期结束日，请核对学期和出行日期。')
        # 校历作息仅供四平路（1）和嘉定（3）演示。调用方提供的作息表整份优先。
        if 'period_clock' not in data and (travel - monday).days < 7 * term['teaching_week_count']:
            rows = [dict(row, campus_code=code) for code in ('1', '3') for row in AUTUMN_2026['periods']]
    if not isinstance(rows, list) or len(rows) > 100:
        raise InvalidInput('period_clock 须为不超过 100 条的节次时刻数组。')
    for row in rows:
        if not isinstance(row, dict):
            raise InvalidInput('节次时刻记录须为对象。')
        code, period = row.get('campus_code'), row.get('period')
        start, end = row.get('start_time'), row.get('end_time')
        if (not isinstance(code, str) or code not in CAMPUSES or type(period) is not int or not 1 <= period <= 20
                or not all(isinstance(clock, str) and CLOCK.fullmatch(clock) for clock in (start, end))
                or end <= start or (code, period) in clocks):
            raise InvalidInput('请核对校区节次时刻和重复记录。')
        clocks[code, period] = (start, end)
    return travel, monday, campus, clocks


def read_image(payload):
    from PIL import Image, ImageOps, UnidentifiedImageError

    try:
        encoded = payload.get('image_base64')
        if not isinstance(encoded, str) or len(encoded) > 4 * ((MAX_BYTES + 2) // 3):
            raise InvalidInput('请上传不超过 5 MiB 的 PNG 或 JPEG 截图。')
        raw = base64.b64decode(encoded, validate=True)
        if len(raw) > MAX_BYTES:
            raise InvalidInput('请上传不超过 5 MiB 的 PNG 或 JPEG 截图。')
        with Image.open(BytesIO(raw)) as image:
            if image.format not in ('PNG', 'JPEG') or image.width * image.height > MAX_PIXELS:
                raise InvalidInput('请上传不超过 1200 万像素的 PNG 或 JPEG 截图。')
            return ImageOps.exif_transpose(image).convert('RGB')
    except InvalidInput:
        raise
    except (ValueError, OSError, UnidentifiedImageError, Image.DecompressionBombError) as exc:
        raise InvalidInput('截图数据无效，请重新上传 PNG 或 JPEG。') from exc


def extract_cards(image):
    import cv2
    import numpy as np
    from rapidocr import RapidOCR

    pixels = np.asarray(image)
    hsv = cv2.cvtColor(pixels, cv2.COLOR_RGB2HSV)
    purple = cv2.inRange(hsv, (118, 45, 75), (156, 255, 255))
    count, _, stats, _ = cv2.connectedComponentsWithStats(purple)
    boxes = [tuple(int(value) for value in row[:4]) for row in stats[1:count]
             if row[2] >= 45 and row[3] >= 15 and row[4] >= 650]
    if not boxes or len(boxes) > 45:
        return []

    ocr = RapidOCR(params={'Global.max_side_len': 2400,
                           'EngineConfig.onnxruntime.intra_op_num_threads': 2,
                           'EngineConfig.onnxruntime.inter_op_num_threads': 2})

    def read(patch):
        result = ocr(cv2.cvtColor(patch, cv2.COLOR_RGB2BGR))
        if result.txts is None:
            return []
        return [(compact(text), float(box[:, 0].mean()), float(box[:, 1].mean()))
                for text, box in zip(result.txts, result.boxes)]

    # 表头和节次栏保留原始坐标；遮住卡片，避免课程文字干扰表格定位。
    labels = pixels.copy()
    for x, y, width, height in boxes:
        labels[y:y + height, x:x + width] = 255
    weekdays, periods = {}, {}
    for text, x, y in read(labels):
        if '排课信息' in text:
            raise InvalidInput('排课信息浮窗遮住了课表。请移开鼠标后重新截图。')
        if text in ('周-', '周—', '周–'):
            text = '周一'
        if len(text) == 2 and text[0] in '周週' and text[1] in WEEKDAYS:
            weekdays[WEEKDAYS[text[1]]] = x
        match = PERIOD.fullmatch(text)
        if match and x < min(box[0] for box in boxes):
            periods[int(match.group(1))] = y
    cards = []
    for x, y, width, height in sorted(boxes, key=lambda box: (box[0], box[1])):
        center = x + width / 2
        day = min(weekdays, key=lambda key: abs(weekdays[key] - center), default=None)
        if day is not None and abs(weekdays[day] - center) > width * 0.45:
            day = None
        # 有的行因文字换行被撑高，卡片底边会落在最后一节的标签中心上方 1–2 像素。
        slots = sorted(number for number, anchor in periods.items() if y <= anchor < y + height + width * .013)
        if slots and slots != list(range(slots[0], slots[-1] + 1)):
            slots = []
        patch = pixels[y:y + height, x:x + width]
        # 白字在紫底上，转换为白底深色文字后再放大。
        gray = cv2.cvtColor(patch, cv2.COLOR_RGB2GRAY)
        binary = np.where(gray > 170, 0, 255).astype('uint8')
        binary = cv2.copyMakeBorder(binary, 8, 8, 8, 8, cv2.BORDER_CONSTANT, value=255)
        enlarged = cv2.resize(binary, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
        lines = read(cv2.cvtColor(enlarged, cv2.COLOR_GRAY2RGB))
        lines.sort(key=lambda line: (round(line[2] / 12), line[1]))
        cards.append((day, slots, ''.join(line[0] for line in lines)))
    return cards


def extract_course_fields(text):
    markers = list(COURSE_CODE.finditer(text))
    matches = []
    for index, marker in enumerate(markers):
        before = text[markers[index - 1].end() if index else 0:marker.start()]
        teachers = list(TEACHER.finditer(before))
        teacher = teachers[-1] if teachers else None
        name = before[teacher.end():] if teacher else before if index == 0 else ''
        start = marker.start() - len(before) + teacher.start() if teacher else marker.start() - len(name)
        matches.append((start, marker.end(), name.strip(' 、,;；:')))
    seen = set()
    for index, (_, content_start, name) in enumerate(matches):
        content_end = matches[index + 1][0] if index + 1 < len(matches) else len(text)
        content = text[content_start:content_end]
        prefix = WEEK_PREFIX.match(content)
        weeks = teaching_weeks(prefix.group(1)) if prefix and prefix.group(2) else None
        room_text = content[prefix.end():].strip(' ，,;；:') if prefix and prefix.group(2) else ''
        explicit = [label for label in CAMPUSES.values() if label != '其他' and label in room_text]
        campus = explicit[0] if len(explicit) == 1 else None
        room = room_text.replace(campus, '').strip(' ，,;；:') if campus else room_text
        # 可见片段保留作教室候选；含编号括号的片段交给人工核对。
        room = room if room and len(room) <= 32 and not re.search(r'\(\d', room) else None
        key = name, room, tuple(weeks or ())
        if key not in seen:
            seen.add(key)
            yield name or None, weeks, campus, room
    if not matches:
        yield None, None, None, None


def prepare_courses(cards, context):
    travel, monday, confirmed_campus, clocks = context
    courses, details, issues = [], [], []
    week = (travel - monday).days // 7 + 1 if travel and monday else None
    for weekday, slots, text in cards:
        fields = list(extract_course_fields(text))
        grouped = len(fields) > 1
        for name, weeks, indicated_campus, room in fields:
            if travel and weekday and travel.isoweekday() != weekday:
                continue
            if week and weeks and week not in weeks:
                continue
            day = travel.isoformat() if travel and week and weeks and weekday else None
            # 仅按地点栏明确写出的授课方式判断。课程名或“关注 Canvas”不能单独证明是网课。
            online = bool(room and ONLINE.match(room))
            campus = None if online else indicated_campus or confirmed_campus
            code = next((code for code, known in CAMPUSES.items() if campus == known), None)
            first, last = (slots[0], slots[-1]) if slots else (None, None)
            def slot_time(period, offset):
                if grouped:
                    return None
                if not online:
                    return clocks.get((code, period), (None, None))[offset]
                # 线上课只使用各校区一致的时刻，不绑定校区。
                values = {value[offset] for (_, slot), value in clocks.items() if slot == period}
                return values.pop() if len(values) == 1 else None

            start = slot_time(first, 0)
            end = slot_time(last, 1)
            if start and end and start >= end:
                start = end = None
            row = dict(date=day, start_time=start, end_time=end, campus=campus,
                       campus_code=code, room=None if online else room, course_name=name)
            if online:
                row['attendance'] = 'online'
            index = len(courses)
            courses.append(row)
            details.append(dict(weekday=weekday, period_start=first, period_end=last,
                                teaching_weeks=weeks, shared_block=grouped))
            for field in ('date', 'campus', 'start_time', 'end_time', 'room', 'course_name'):
                if row[field] is None and not (online and field in ('campus', 'room')):
                    issues.append({'field': f'courses[{index}].{field}', 'code': 'needs_review',
                                   'message': '请对照课表补充或确认此字段。'})
    if not courses:
        issues.append(dict(field='context.travel_date', code='no_course_on_requested_date',
                           message='截图中的课次与所选日期不匹配。'))
    output = dict(state='needs_review' if courses else 'no_matches',
                  courses=courses, course_details=details, field_issues=issues)
    if not travel and monday and monday.isoformat() == AUTUMN_2026['academic_calendar']['week1_monday']:
        output['calendar'] = AUTUMN_2026['academic_calendar']
        output['periods'] = AUTUMN_2026['periods']
    return output


def main():
    sys.stdin.reconfigure(encoding='utf-8')
    sys.stdout.reconfigure(encoding='utf-8')
    try:
        payload = json.load(sys.stdin)
        if not isinstance(payload, dict):
            raise InvalidInput('请求须为对象。')
        context = read_context(payload)
        cards = extract_cards(read_image(payload))
        output = prepare_courses(cards, context) if cards else {
            'state': 'no_matches', 'courses': [], 'course_details': [],
            'field_issues': [{'field': 'image_base64', 'code': 'layout_not_found',
                              'message': '未识别到课程块，请保留星期表头和左侧节次后重新截图。'}],
        }
    except InvalidInput as exc:
        output = {'error_code': 'INVALID_OCR_INPUT', 'message': str(exc)}
    except ImportError:
        output = {'error_code': 'OCR_DEPENDENCIES_MISSING'}
    print(json.dumps(output, ensure_ascii=False))


if __name__ == '__main__':
    main()
