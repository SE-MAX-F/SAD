"""脱敏的十列表头、时刻和备注。无须模型或外部图片。"""
import unittest

from notice import compact, extract_table, ink_color


def word(text, column, y, color='black', score=1):
    return dict(text=text, key=compact(text), x=100+100*column, y=y,
                color=color, score=score, box=[0, 0, 1, 1])


def sheet():
    header = [word(name, i, 40) for i, name in (
        (.5, '北安跨线'), (3.5, '定班车'), (7.5, '教师班车'),
        (2.5, '工作日'), (4.5, '双休日、法定节假日'), (6.5, '工作日'), (8.5, '双休日、法定节假日'))]
    for i in range(10):
        header += [word('四平路' if i % 2 else '嘉定', i, 100), word('返回' if i % 2 else '出发', i, 130)]
    notes = [
        word('·嘉定出发站：甲·四平路返回站：乙·票价2元，预计行驶80~125min·中途仅停靠丙、丁', 0, 840),
        word('·嘉定出发站：广楼·四平路返回站：西南门·蓝色班次仅周六开行，小长假不开行·预计行驶45~75min·无需预约', 3, 840),
        word('·嘉定出发站：复楼·四平路返回站：西南门·黑色班次中环直达，45~75min，8:XX于8:00~8:45坐满发车，'
             '蓝色班次、红色班次走内环途经曹杨八村，65~95min·学生乘车需提前在小程序预约', 7, 840),
        word('教职工2元，学生5元', 4, 1200),
    ]
    return header + notes


class NoticeTests(unittest.TestCase):
    def test_route_period_direction_and_fare(self):
        table = extract_table(sheet() + [
            word('6:00', 0, 200), word('8：XX', 7, 280), word('15:30', 5, 520, 'blue'),
            word('17:20', 6, 600), word('17:20', 6, 640, 'red'), word('16:30', 8, 700, 'blue'),
        ])
        bus, window, saturday, straight, inner, weekend = table['rows']
        self.assertEqual((bus['start'], bus['stops']), ('06:00', ['丙', '丁']))
        self.assertEqual((window['start'], window['end'], window['reverse']), ('08:00', '08:45', True))
        self.assertEqual(saturday['weekdays'], [6])
        self.assertIn('停运', saturday['period'])
        self.assertEqual(straight['duration'], (45, 75))
        self.assertEqual(inner['duration'], (65, 95))
        self.assertEqual(inner['stops'], ['曹杨八村'])
        self.assertEqual(weekend['weekdays'], [6, 7])
        self.assertEqual(table['groups'][0]['rules'], ['票价 2 元'])
        self.assertEqual(table['groups'][1]['points'], ['广楼', '西南门'])
        self.assertEqual(table['groups'][2]['rules'], ['教职工 2 元', '学生 5 元', '学生需提前预约'])
        self.assertFalse(any(row['issues'] for row in table['rows']))

    def test_unrecognized_header_or_uncertain_values(self):
        cells = [word('9:XX', 7, 300), word('10:10', 6, 400, 'unknown'),
                 word('12:15', 2, 500, score=.75), word('8:65', 0, 670)]
        self.assertIsNone(extract_table(sheet()[1:] + cells))
        self.assertIsNone(extract_table([word('教师班车', 3, 45)] + cells))
        table = extract_table(sheet() + cells)
        self.assertEqual(table['skipped'], ['8:65'])
        self.assertTrue(all(row['issues'] for row in table['rows']))

    def test_ink_on_magenta(self):
        import numpy as np
        box = np.array([[0, 0], [20, 0], [20, 10], [0, 10]])
        pixels = np.full((10, 20, 3), [248, 76, 250], dtype=np.uint8)
        for rgb, expected in [((248, 76, 250), 'unknown'), ((225, 35, 50), 'red'),
                              ((20, 35, 180), 'blue'), ((25, 15, 25), 'black')]:
            pixels[1:8, 3:7] = rgb[::-1]
            self.assertEqual(ink_color(pixels, box), expected)

    def test_grayscale_does_not_assign_a_teacher_route(self):
        table = extract_table(sheet() + [word('17:20', 6, 600), word('17:20', 6, 640)])
        for row in table['rows']:
            self.assertIn('请核对文字颜色', row['issues'])
            self.assertFalse(row['route'])


if __name__ == '__main__':
    unittest.main()
