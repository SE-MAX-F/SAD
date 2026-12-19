"""公告全文 OCR 和嘉定校区出行时刻表的列、颜色及原句定位。"""
import json
import re
import sys
import unicodedata

from recognize import InvalidInput, read_image

TYPES = ('beian_bus', 'fixed_shuttle', 'teacher_shuttle')
LABELS = ('北安跨线', '定班车', '教师班车')
TIMES = re.compile(r'([01]?\d|2[0-3]):([0-5]\d|XX)')
COLORS = {'black': '黑', 'blue': '蓝', 'red': '红'}


def compact(text):
    return re.sub(r'\s+', '', unicodedata.normalize('NFKC', text)).replace('∶', ':')


def ink_color(pixels, box):
    import numpy as np

    x0, y0 = np.maximum(box.min(axis=0).astype(int), 0)
    x1, y1 = box.max(axis=0).astype(int)
    # 只统计深色笔画，排除粉色底纹和表格细线。
    b, g, r = pixels[y0:y1, x0:x1].astype('int16').transpose(2, 0, 1)
    dark = g < 95
    votes = {
        'blue': ((b - r > 70) & dark).sum(),
        'red': ((r - b > 60) & dark).sum(),
        'black': ((r < 105) & (b < 105) & dark).sum(),
    }
    winner = max(votes, key=votes.get)
    return winner if votes[winner] >= max(6, g.size * .018, sum(votes.values()) * .54) else 'unknown'


def layout(words):
    # 只在车型、日期分组和十个方向列都吻合时解析专用模板。
    if not all(any(label in w['key'] for w in words) for label in LABELS):
        return None
    headings = sorted((w for w in words if w['key'] in ('嘉定', '四平路')), key=lambda w: w['x'])
    if [w['key'] for w in headings] != ['嘉定', '四平路'] * 5:
        return None
    centers = [w['x'] for w in headings]
    pitch = (centers[-1] - centers[0]) / 9
    top = max(w['y'] for w in headings)
    if pitch <= 0 or any(abs(x - centers[0] - i * pitch) > .18 * pitch for i, x in enumerate(centers)):
        return None
    for i, x in enumerate(centers):
        expected = '返回' if i % 2 else '出发'
        if not any(w['key'] == expected and abs(w['x']-x) < .4*pitch and top < w['y'] < top+.6*pitch for w in words):
            return None
    for col, label in [(0.5, '北安跨线'), (3.5, '定班车'), (7.5, '教师班车'),
                       (2.5, '工作日'), (4.5, '双休日'), (6.5, '工作日'), (8.5, '双休日')]:
        if not any(w['key'].startswith(label) and abs(w['x']-centers[0]-col*pitch) < .55*pitch
                   and w['y'] < top for w in words):
            return None
    bottom = min((w['y'] for w in words if '嘉定出发站' in w['key'] and w['y'] > top), default=None)
    if bottom is None:
        return None
    return centers, pitch, top, bottom


def notes_by_type(words, centers, pitch, bottom):
    notes = [[], [], [], []]
    for w in words:
        if w['y'] < bottom or w['x'] < centers[0] - .5*pitch:
            continue
        if w['x'] < centers[1] + .5*pitch:
            index = 0
        elif w['y'] > bottom + 3.4*pitch:
            index = 3
        else:
            index = 1 if w['x'] < centers[5] + .5*pitch else 2
        notes[index].append(w['text'])
    return [''.join(parts).strip() for parts in notes]


def details(note, shared):
    text = compact(note)
    locations = re.findall(r'(?:嘉定出发站|四平路返回站):([^•·]+)', text)
    durations = [(int(a), int(b)) for a, b in re.findall(r'(\d+)[~～\-至—](\d+)(?:min|分钟)', text)]
    fare = re.search(r'票价(\d+)元', text)
    fares = re.findall(r'(教职工|学生)(\d+)元', compact(shared))
    rules = []
    if fare:
        rules.append('票价 ' + fare[1] + ' 元')
    else:
        rules.extend(f'{name} {price} 元' for name, price in fares)
    if '无需预约' in text:
        rules.append('无需预约')
    elif '学生乘车需提前' in text and '小程序预约' in text:
        rules.append('学生需提前预约')
        if '若无预约' in text and '有座也可排队上车' in text:
            rules.append('未预约时临发车有座可排队')
    elif '预约' in text and '学生' in text:
        rules.append('学生预约规则见备注')
    return {'points': locations[:2], 'durations': durations, 'rules': rules}


def extract_table(words):
    geometry = layout(words)
    if not geometry:
        return None
    centers, pitch, top, bottom = geometry
    notes = notes_by_type(words, centers, pitch, bottom)
    groups = [dict(type=name, text=notes[i], **details(notes[i], notes[3] if i else ''))
              for i, name in enumerate(TYPES)]
    rows, skipped = [], []
    # 灰阶截图已丢失区分走向和停运规则所需的文字颜色。
    has_color = any(w['color'] in ('red', 'blue') and TIMES.fullmatch(w['key']) for w in words)
    for w in words:
        if not top+.55*pitch < w['y'] < bottom or w['x'] < centers[0] - .5*pitch:
            continue
        col = min(range(10), key=lambda i: abs(w['x'] - centers[i]))
        match = TIMES.fullmatch(w['key'].upper())
        if not match or abs(w['x'] - centers[col]) > .4*pitch:
            skipped.append(w['text'])
            continue
        group = 0 if col < 2 else 1 if col < 6 else 2
        time = match[1].zfill(2) + ':' + match[2]
        color = w['color'] if has_color or not group else 'unknown'
        issues = []
        start, end = time, None
        if match[2] == 'XX':
            window = re.search(r'(\d{1,2}:\d\d)[~～\-至—](\d{1,2}:\d\d)坐满发车', compact(notes[group]))
            if (window and window[1].split(':')[0].zfill(2) == time[:2]
                    and all(re.fullmatch(r'([01]?\d|2[0-3]):[0-5]\d', x) for x in window.groups())
                    and window[1].zfill(5) < window[2].zfill(5)):
                start, end = window[1].zfill(5), window[2].zfill(5)
            else:
                issues.append('请核对坐满发车时段')
        if w['score'] < .9:
            issues.append('时刻识别置信度低')
        if group and (color == 'unknown' or (group == 1 and color == 'red')):
            issues.append('请核对文字颜色')
        period = ['未标运行日', '工作日', '双休日及法定节假日', '工作日', '双休日及法定节假日'][col//2]
        days = [] if not group else [6, 7] if col//2 in (2, 4) else [1, 2, 3, 4, 5]
        if group == 1 and color == 'blue':
            if '仅周六' in notes[1] and '不开行' in notes[1]:
                period, days = '仅周六，法定节假日所在小长假停运', [6]
            else:
                issues.append('蓝色班次开行规则不明')
        route, stops, duration_index = '', [], 0
        if group == 2:
            if color == 'black' and '中环直达' in notes[2]:
                route = '中环直达'
            elif color in ('red', 'blue') and all(s in notes[2] for s in (COLORS[color]+'色班次', '内环', '曹杨八村')):
                route, stops, duration_index = '内环线，途经曹杨八村', ['曹杨八村'], 1
            else:
                issues.append('请核对走向与经停站')
        if group == 0:
            sequence = re.search(r'仅停靠(.+)', compact(notes[0]))
            if sequence:
                stops = sequence[1].strip('。').split('、')
        durations = groups[group]['durations']
        duration = durations[duration_index] if duration_index < len(durations) else None
        direction = '四平路返回' if col % 2 else '嘉定出发'
        rows.append(dict(type=TYPES[group], reverse=bool(col % 2), period=period, weekdays=days,
                         time=time, start=start, end=end, color=color, route=route, stops=stops,
                         duration=duration, issues=issues, box=w['box'],
                         quote=' · '.join([LABELS[group], direction, period, w['text'],
                                           COLORS[color]+'字' if color in COLORS else '颜色不清'])))
    if not rows:
        return None
    return dict(rows=rows, groups=groups, shared=notes[3], skipped=skipped)


def recognize(image):
    import cv2
    import numpy as np
    from rapidocr import RapidOCR

    pixels = cv2.cvtColor(np.asarray(image), cv2.COLOR_RGB2BGR)
    ocr = RapidOCR(params={'Global.max_side_len': 2400,
                           'EngineConfig.onnxruntime.intra_op_num_threads': 2,
                           'EngineConfig.onnxruntime.inter_op_num_threads': 2})
    result = ocr(pixels)
    if result.txts is None or not len(result.txts):
        raise InvalidInput('图片中没有识别到文字，请使用清晰的原图。')
    words = []
    for text, box, score in zip(result.txts, result.boxes, result.scores):
        x, y = box.mean(axis=0)
        bounds = np.concatenate((box.min(axis=0), box.max(axis=0))) / ([image.width, image.height] * 2)
        words.append(dict(text=text, key=compact(text), x=float(x), y=float(y), score=float(score),
                          box=bounds.round(5).tolist(), color=ink_color(pixels, box)))
    words.sort(key=lambda item: (item['y'], item['x']))
    text = '\n'.join(word['text'] for word in words)
    return dict(text=text, table=extract_table(words), count=len(words))


if __name__ == '__main__':
    try:
        output = recognize(read_image(json.load(sys.stdin)))
    except InvalidInput as exc:
        output = dict(error=str(exc))
    except ImportError:
        output = dict(unavailable=True)
    print(json.dumps(output, ensure_ascii=True))
