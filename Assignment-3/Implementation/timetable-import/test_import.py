"""Focused checks for authentication boundaries and course conversion; no API calls."""

from datetime import date, datetime
from pathlib import Path
import secrets
import time
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlparse

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

import app as server
from normalizer import normalize, ZONE
from school_client import ISSUER, SchoolClient, SchoolError
from page_import import import_page_export
from export_miniprogram import export_sessions
from campus import load_dictionary


SYNTHETIC = [{"courseName": "合成课程", "campus": "1", "campusI18n": "四平路校区",
              "classTime": "星期五 3-4节 [1-17],星期三 5-6节 [1-17]",
              "classRoom": "2515", "classRoomI18n": "北115", "timeTableList": [
                  {"dayOfWeek": 3, "timeStart": 5, "timeEnd": 6,
                   "weeks": list(range(1, 18)), "roomIdI18n": "北116"},
                  {"dayOfWeek": 5, "timeStart": 3, "timeEnd": 4,
                   "weeks": list(range(1, 18))}]}]
CALENDAR = {"name": "合成学期", "schoolCalendar": {"beginDay": "2026-09-07", "endDay": "2027-01-10"}}


class ImportChecks(unittest.TestCase):
    def setUp(self):
        server.app.config["TESTING"] = True
        server.states.clear()
        self.client_patch = patch.object(server, 'client', SchoolClient('synthetic-client', server.BASE + '/auth/callback'))
        self.client_patch.start()
        self.addCleanup(self.client_patch.stop)
        self.browser = server.app.test_client()
        self.status = self.browser.get("/api/status", base_url=server.BASE).get_json()
        self.headers = {"Origin": server.BASE, "X-CSRF-Token": self.status["csrf"]}

    def current(self):
        with self.browser.session_transaction(base_url=server.BASE) as session:
            return server.states[session["sid"]]

    def test_start_has_pkce_and_local_callback(self):
        response = self.browser.post("/api/auth/start", base_url=server.BASE, headers=self.headers)
        params = parse_qs(urlparse(response.get_json()["url"]).query)
        self.assertEqual(params["redirect_uri"], [server.BASE + "/auth/callback"])
        self.assertEqual(params["code_challenge_method"], ["S256"])
        self.assertIn("rt_onetongji_student_timetable", params["scope"][0])
        self.assertNotIn("client_secret", params)

    def test_external_post_cannot_start_login(self):
        response = self.browser.post("/api/auth/start", base_url=server.BASE,
                                     headers={"Origin": "https://other.example"})
        self.assertEqual(response.status_code, 403)

    def test_wrong_state_does_not_exchange_code(self):
        self.current()["flow"], _ = server.client.authorize()
        with patch.object(server.client, "exchange") as exchange:
            self.browser.get("/auth/callback?state=wrong&code=fake", base_url=server.BASE)
            exchange.assert_not_called()
        self.assertIsNone(self.current()["flow"])

    def test_callback_is_consumed_and_data_imported(self):
        current = self.current()
        current["flow"], _ = server.client.authorize()
        query = {"state": current["flow"]["state"], "code": "synthetic-code"}
        with patch.object(server.client, "exchange", return_value={"access_token": "synthetic", "expires_at": time.time() + 300}) as exchange:
            with patch.object(server.client, "read_dataset", side_effect=[SYNTHETIC, CALENDAR]):
                response = self.browser.get("/auth/callback", query_string=query, base_url=server.BASE)
            self.assertEqual(response.status_code, 303)
            self.assertEqual(current["result"]["session_count"], 2)
            self.browser.get("/auth/callback", query_string=query, base_url=server.BASE)
            self.assertEqual(exchange.call_count, 1)

    def test_disconnect_clears_private_data(self):
        self.current().update(credentials={"access_token": "synthetic"}, result={"private": True})
        self.browser.post("/api/disconnect", base_url=server.BASE, headers=self.headers)
        status = self.browser.get("/api/status", base_url=server.BASE).get_json()
        self.assertFalse(status["connected"])
        self.assertIsNone(status["result"])
        self.assertNotIn("access_token", str(status))

    def test_course_sessions_and_readable_rooms(self):
        result = normalize(SYNTHETIC, CALENDAR, datetime(2026, 11, 15, tzinfo=ZONE))
        sessions = result["courses"][0]["sessions"]
        self.assertEqual([x["next_date"] for x in sessions], ["2026-11-18", "2026-11-20"])
        self.assertEqual([x["room"] for x in sessions], ["北116", "北115"])
        self.assertEqual(result["issues"], [])

    def test_room_id_does_not_become_display_address(self):
        raw = {"courseName": "合成课程", "campus": "1", "classRoom": "2515",
               "classTime": "星期一 1-2节 [1-17]"}
        result = normalize([raw], CALENDAR)
        self.assertEqual(result["courses"][0]["room"], "")

    def test_week_lists_and_even_weeks_from_live_format(self):
        courses = [
            {"courseName": "合成列表周课程", "classTime": "星期五 3-4节 [1,3,5-7],星期三 5-6节 [2-16双]"},
            {"courseName": "合成单周课程", "classTime": "星期五 3-4节 [1-17单]"},
        ]
        result = normalize(courses, CALENDAR, datetime(2026, 9, 7, tzinfo=ZONE))
        self.assertEqual(result["issues"], [])
        self.assertEqual(result["session_count"], 3)
        self.assertEqual(result["courses"][0]["sessions"][0]["weeks"], [1, 3, 5, 6, 7])
        self.assertEqual(result["courses"][0]["sessions"][1]["weeks"], list(range(2, 17, 2)))
        self.assertEqual(result["courses"][1]["sessions"][0]["weeks"], list(range(1, 18, 2)))

    def test_signed_token_with_wrong_nonce_rejected(self):
        client = SchoolClient("synthetic-client", server.BASE + "/auth/callback")
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        jwk = jwt.algorithms.RSAAlgorithm.to_jwk(key.public_key(), as_dict=True)
        jwk.update(kid="synthetic-key", use="sig")
        token = jwt.encode({"iss": ISSUER, "aud": "synthetic-client", "sub": "synthetic-user",
                            "iat": int(time.time()), "exp": int(time.time()) + 300,
                            "nonce": "wrong"}, key, algorithm="RS256", headers={"kid": "synthetic-key"})
        with patch.object(client, "token", return_value={"id_token": token, "access_token": "synthetic"}):
            with patch.object(client, "request_json", return_value={"keys": [jwk]}):
                with self.assertRaises(SchoolError):
                    client.exchange("synthetic-code", {"verifier": secrets.token_urlsafe(), "nonce": "expected"})

    def test_review_export_preserves_middle_course_without_room(self):
        raw = [
            {'courseName': '合成第一门', 'classTime': '星期五 1-2节 [1]', 'campus': '3', 'classRoomI18n': '合成教室一'},
            {'courseName': '合成第二门', 'classTime': '星期五 3-4节 [1]', 'campus': '1'},
            {'courseName': '合成第三门', 'classTime': '星期五 5-6节 [1]', 'campus': '1', 'classRoomI18n': '合成教室三'},
        ]
        timetable = normalize(raw, {'schoolCalendar': {'beginDay': '2026-11-02', 'endDay': '2026-11-22'}})
        clocks = [
            dict(campus_code=code, period=period, start_time=start, end_time=end)
            for code, period, start, end in [
                ('3', 1, '08:00', '08:45'), ('3', 2, '08:55', '09:40'),
                ('1', 3, '10:00', '10:45'), ('1', 4, '10:55', '11:40'),
                ('1', 5, '14:00', '14:45'), ('1', 6, '14:55', '15:40'),
            ]
        ]
        rows, skipped = export_sessions(timetable, date(2026, 11, 6), clocks)
        self.assertEqual(skipped, 0)
        self.assertEqual([row['course_name'] for row in rows], ['合成第一门', '合成第二门', '合成第三门'])
        self.assertEqual(rows[1], dict(date='2026-11-06', course_name='合成第二门', start_time='10:00',
                                       end_time='11:40', campus='四平路校区', campus_code='1', room=None))


    def test_miniprogram_export_selects_travel_day_and_keeps_unverified_fields_empty(self):
        timetable = {
            'calendar': {'begin_date': '2026-11-02', 'end_date': '2026-11-22'},
            'courses': [{'name': '合成课程', 'sessions': [
                {'kind': 'period', 'weekday': 5, 'weeks': [1, 2], 'period_start': 3, 'period_end': 4,
                 'campus_code': '3', 'campus_name': '嘉定校区', 'campus_state': 'resolved', 'room': '合成教室',
                 'next_date': '2026-11-06'},
                {'kind': 'period', 'weekday': 5, 'weeks': [2], 'period_start': 3, 'period_end': 4,
                 'campus_code': '3', 'campus_name': '嘉定校区', 'campus_state': 'conflict'},
                {'kind': 'period', 'weekday': 4, 'weeks': [2], 'period_start': 3, 'period_end': 4},
                {'kind': 'range'},
            ]}],
        }
        clocks = [
            {'campus_code': '3', 'period': 3, 'start_time': '09:40', 'end_time': '10:25'},
            {'campus_code': '3', 'period': 4, 'start_time': '10:30', 'end_time': '11:15'},
        ]
        rows, skipped = export_sessions(timetable, date(2026, 11, 13), clocks)
        self.assertEqual(skipped, 1)
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0], {
            'date': '2026-11-13', 'course_name': '合成课程', 'start_time': '09:40', 'end_time': '11:15',
            'campus': '嘉定校区', 'campus_code': '3', 'room': '合成教室',
        })
        self.assertIsNone(rows[1]['campus'])
        self.assertIsNone(rows[1]['start_time'])
        self.assertIsNone(rows[1]['room'])
        self.assertIsNone(export_sessions(timetable, date(2026, 11, 13), [])[0][0]['end_time'])
        with self.assertRaises(ValueError):
            export_sessions(timetable, date(2026, 11, 27), clocks)

    def test_page_file_import_needs_no_school_client_and_drops_private_fields(self):
        payload = {'format': 'tongji-page-timetable/v1',
                   'source': {'host': '1.tongji.edu.cn', 'method': 'loaded_page_component'},
                   'calendar': {'id': 'synthetic', 'name': '合成学期'},
                   'courses': [{**SYNTHETIC[0], 'studentId': 'must-not-retain', 'token': 'must-not-retain'}],
                   'inspection': {'course_count': 999}}
        with patch.object(server, 'client', SchoolClient('', server.BASE + '/auth/callback')):
            with patch.object(server.client, 'read_dataset') as read:
                response = self.browser.post('/api/file-import', json=payload, headers=self.headers, base_url=server.BASE)
                read.assert_not_called()
                self.assertEqual(self.browser.post('/api/auth/start', headers=self.headers, base_url=server.BASE).status_code, 409)
        self.assertEqual(response.status_code, 200)
        result = response.get_json()['result']
        self.assertEqual(result['source_mode'], 'school_page_bookmarklet')
        self.assertEqual(result['course_count'], 1)
        self.assertEqual(result['session_count'], 2)
        self.assertEqual(result['extraction_check']['exported_course_count'], 1)
        self.assertFalse(result['extraction_check']['semester_start_available'])
        self.assertNotIn('must-not-retain', str(self.current()))

    def test_file_parse_error_keeps_course_and_summary_marks_missing_fields(self):
        payload = {'format': 'tongji-page-timetable/v1',
                   'source': {'host': '1.tongji.edu.cn', 'method': 'loaded_page_component'},
                   'calendar': {}, 'courses': [{'courseName': '合成未排课课程'}]}
        result = import_page_export(payload)
        self.assertEqual(result['course_count'], 1)
        self.assertEqual(result['session_count'], 0)
        self.assertEqual(len(result['issues']), 1)
        self.assertEqual(result['extraction_check']['courses_without_structured_sessions'], 1)

    def test_session_campus_code_overrides_course_campus(self):
        raw = {'courseName': '合成跨校区课程', 'campus': 'A', 'campusI18n': '合成甲校区',
               'timeTableList': [{'dayOfWeek': 1, 'timeStart': 1, 'timeEnd': 2, 'weeks': [1], 'campus': 'B'},
                                 {'dayOfWeek': 2, 'timeStart': 1, 'timeEnd': 2, 'weeks': [1]}]}
        result = normalize([raw], CALENDAR, campus_dictionary={'A': '合成甲校区', 'B': '合成乙校区'})
        sessions = result['courses'][0]['sessions']
        self.assertEqual([s['campus_name'] for s in sessions], ['合成乙校区', '合成甲校区'])
        self.assertEqual([s['campus_code'] for s in sessions], ['B', 'A'])
        self.assertEqual(result['campus_audit']['verified_session_count'], 2)

    def test_unknown_session_code_is_not_replaced_by_course_campus(self):
        raw = {'courseName': '合成课程', 'campus': 'A', 'campusI18n': '合成甲校区',
               'timeTableList': [{'dayOfWeek': 1, 'timeStart': 1, 'timeEnd': 2, 'weeks': [1], 'campus': 'UNKNOWN'}]}
        result = normalize([raw], CALENDAR, campus_dictionary={'A': '合成甲校区'})
        session = result['courses'][0]['sessions'][0]
        self.assertEqual(session['campus_code'], 'UNKNOWN')
        self.assertEqual(session['campus_name'], '')
        self.assertEqual(session['campus_state'], 'unmapped')
        self.assertEqual(result['campus_audit']['unverified_session_count'], 1)

    def test_unknown_code_with_known_name_remains_unverified(self):
        payload = {'format': 'tongji-page-timetable/v1',
                   'source': {'host': '1.tongji.edu.cn', 'method': 'loaded_page_component'},
                   'courses': [{'courseName': '合成跨校区课程', 'campus': '1', 'campusI18n': '四平路校区',
                                'timeTableList': [{'dayOfWeek': 1, 'timeStart': 1, 'timeEnd': 2,
                                                   'weeks': [1], 'campus': 'UNKNOWN', 'campusI18n': '嘉定校区'}]}]}
        result = import_page_export(payload)
        session = result['courses'][0]['sessions'][0]
        self.assertEqual(session['campus_code'], 'UNKNOWN')
        self.assertEqual(session['campus_name'], '嘉定校区')
        self.assertEqual(session['campus_state'], 'unmapped')
        self.assertEqual(result['campus_audit']['verified_session_count'], 0)
        self.assertEqual(result['campus_audit']['unverified_session_count'], 1)
        self.assertEqual(result['extraction_check']['sessions_without_campus'], 0)
        self.assertEqual(result['extraction_check']['sessions_with_unverified_campus'], 1)

    def test_evidence_records_import_mode_independently_of_campus_audit(self):
        payload = {'format': 'tongji-page-timetable/v1',
                   'source': {'host': '1.tongji.edu.cn', 'method': 'loaded_page_component'},
                   'courses': SYNTHETIC}
        for mode in ('school_oauth', 'school_page_browser', 'school_page_bookmarklet'):
            for keep_audit in (True, False):
                with self.subTest(mode=mode, campus_audit=keep_audit):
                    result = import_page_export(payload)
                    result.update(source_mode=mode, request_elapsed_ms=10)
                    if not keep_audit:
                        result.pop('campus_audit')
                    self.current()['result'] = result
                    with TemporaryDirectory(prefix='jigo-evidence-') as directory:
                        with patch.object(server, 'HERE', Path(directory)):
                            response = self.browser.post('/api/evidence', json={}, headers=self.headers,
                                                         base_url=server.BASE)
                            self.assertEqual(response.status_code, 200)
                            record = response.get_json()['record']
                    self.assertEqual('campus_audit' in record, keep_audit)
                    if mode == 'school_oauth':
                        self.assertEqual(record['mode'], 'real_school_oauth')
                        for key in ('oauth_identity_verified', 'timetable_read', 'calendar_read'):
                            self.assertIs(record[key], True)
                        self.assertNotIn('school_api_called_by_local_server', record)
                    else:
                        self.assertEqual(record['mode'], mode)
                        self.assertIs(record['school_api_called_by_local_server'], False)
                        self.assertIs(record['elapsed_includes_user_login'], mode == 'school_page_browser')
                        for key in ('oauth_identity_verified', 'timetable_read', 'calendar_read'):
                            self.assertNotIn(key, record)

    def test_conflicting_code_and_name_are_marked_for_review(self):
        raw = {'courseName': '合成课程', 'campus': 'A', 'campusI18n': '合成乙校区', 'classTime': '星期一 1节 [1]'}
        result = normalize([raw], CALENDAR, campus_dictionary={'A': '合成甲校区'})
        self.assertEqual(result['courses'][0]['sessions'][0]['campus_state'], 'conflict')
        self.assertEqual(result['courses'][0]['sessions'][0]['campus_name'], '')

    def test_real_school_codes_distinguish_jiading_from_huxi(self):
        dictionary = load_dictionary()
        raw = [{'courseName': '合成编号课程', 'campus': code, 'classTime': '星期一 1节 [1]'}
               for code in ('3', '4')]
        result = normalize(raw, CALENDAR, campus_dictionary=dictionary)
        self.assertEqual([c['campus_name'] for c in result['courses']], ['嘉定校区', '沪西校区'])
        self.assertEqual(result['campus_audit']['verified_session_count'], 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
