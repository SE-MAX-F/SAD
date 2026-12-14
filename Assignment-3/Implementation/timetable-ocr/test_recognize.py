import unittest

from recognize import extract_course_fields, prepare_courses, read_context


class TimetableOcrReviewTests(unittest.TestCase):
    def test_truncated_week_list_does_not_borrow_another_courses_weeks(self):
        card = ('示例教师(11111)体育(5)(12345678)[1,3,5,7体育'
                '示例老师(22222)软件工程(87654321)[2-16双]博楼B116'
                '示例老师(22222)软件工程(87654321)[2-16双]博楼B116')
        courses = list(extract_course_fields(card))
        self.assertEqual([course[0] for course in courses], ['体育(5)', '软件工程'])
        self.assertIsNone(courses[0][1])
        self.assertIsNone(courses[0][3])
        self.assertEqual(courses[1][1], list(range(2, 17, 2)))

    def test_missing_context_preserves_rows_with_empty_fields(self):
        card = (1, [7, 8], '示例教师(11111)系统设计(12345678)[1-16]安楼A308')
        output = prepare_courses([card], read_context({}))
        self.assertEqual(output['state'], 'needs_review')
        self.assertEqual(output['courses'][0]['room'], '安楼A308')
        self.assertEqual({item['field'] for item in output['field_issues']},
                         {'courses[0].date', 'courses[0].campus',
                          'courses[0].start_time', 'courses[0].end_time'})

    def test_confirmed_date_and_period_data_produce_import_rows(self):
        card = (1, [7, 8], '示例教师(11111)系统设计(12345678)[1-16]安楼A308')
        context = read_context({'context': {
            'travel_date': '2026-11-02', 'week1_monday': '2026-11-02', 'campus': '嘉定校区',
            'period_clock': [
                {'campus_code': '3', 'period': 7, 'start_time': '14:00', 'end_time': '14:45'},
                {'campus_code': '3', 'period': 8, 'start_time': '14:55', 'end_time': '15:40'},
            ],
        }})
        row = prepare_courses([card], context)['courses'][0]
        self.assertEqual(row, dict(date='2026-11-02', start_time='14:00', end_time='15:40',
                                  campus='嘉定校区', campus_code='3', room='安楼A308',
                                  course_name='系统设计'))


if __name__ == '__main__':
    unittest.main()
