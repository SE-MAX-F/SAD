import unittest

from recognize import InvalidInput, extract_course_fields, prepare_courses, read_context


class TimetableOcrReviewTests(unittest.TestCase):
    def test_online_attendance_uses_location_and_ignores_default_campus(self):
        context = read_context({'context': {'week1_monday': '2026-09-14', 'travel_date': '2026-12-20',
                                            'campus': '嘉定校区'}})
        cards = [(7, [3, 4], '示例课(7)(12345678)[1-16]在线体育课，开学关注Canvas公告'),
                 (7, [5, 6], '线上教学研究(12345679)[1-16]教学楼101'),
                 (7, [7, 8], '外语示例(12345680)[1-16]关注Canvas公告')]
        output = prepare_courses(cards, context)
        remote, onsite, note = output['courses']
        self.assertEqual(remote, dict(course_name='示例课(7)', date='2026-12-20',
                                      start_time='10:00', end_time='11:35', attendance='online',
                                      campus=None, campus_code=None, room=None))
        self.assertFalse(any(issue['field'].startswith('courses[0].') for issue in output['field_issues']))
        self.assertNotIn('attendance', onsite)
        self.assertNotIn('attendance', note)
        self.assertEqual(onsite['room'], '教学楼101')

    def test_weekly_review_includes_calendar_without_assigning_a_date(self):
        context = read_context({'context': {'week1_monday': '2026-09-14'}})
        output = prepare_courses([(2, [3, 4], '合成科目(12345678}[2-16双]教学楼101')], context)
        self.assertEqual(output['calendar']['teaching_week_count'], 16)
        self.assertEqual(output['periods'][3]['end_time'], '11:35')
        self.assertIsNone(output['courses'][0]['date'])
        self.assertEqual(output['courses'][0]['course_name'], '合成科目')
        self.assertEqual(output['course_details'][0]['teaching_weeks'], list(range(2, 17, 2)))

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

    def test_autumn_week_15_uses_school_hours_and_filters_even_weeks(self):
        cards = [
            (1, [1, 2], '示例课甲(12345678)[1-16]嘉定校区A101'),
            (1, [5, 6], '示例课乙(12345679)[15]四平路校区B202'),
            (1, [7, 8], '示例课丙(12345680)[2-16双]嘉定校区A103'),
        ]
        context = read_context({'context': {'week1_monday': '2026-09-14', 'travel_date': '2026-12-21'}})
        output = prepare_courses(cards, context)
        self.assertEqual(output['field_issues'], [])
        self.assertEqual([(c['campus_code'], c['start_time'], c['end_time']) for c in output['courses']],
                         [('3', '08:00', '09:35'), ('1', '13:30', '15:05')])

    def test_autumn_term_boundaries(self):
        def clocks(day):
            return read_context({'context': {'week1_monday': '2026-09-14', 'travel_date': day}})[3]

        self.assertEqual(clocks('2026-09-14')['3', 3], ('10:00', '10:45'))
        self.assertEqual(clocks('2027-01-03')['1', 11], ('20:10', '20:55'))
        self.assertEqual(clocks('2027-01-04'), {})
        self.assertEqual(clocks('2027-01-15'), {})
        for day in ('2026-09-13', '2027-01-16'):
            with self.subTest(day=day), self.assertRaises(InvalidInput):
                clocks(day)

    def test_autumn_hours_do_not_override_explicit_clocks_or_other_terms(self):
        data = {'week1_monday': '2026-09-14', 'travel_date': '2026-12-21'}
        special = [{'campus_code': '3', 'period': 1, 'start_time': '08:10', 'end_time': '08:55'}]
        self.assertEqual(read_context({'context': dict(data, period_clock=special)})[3],
                         {('3', 1): ('08:10', '08:55')})
        self.assertEqual(read_context({'context': dict(data, week1_monday='2026-09-07')})[3], {})


if __name__ == '__main__':
    unittest.main()
