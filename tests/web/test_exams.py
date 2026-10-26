"""Synthetic student exam responses; no real accounts or school sessions."""
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools'))
import exams_client as exams


PAGE = '''<input id="isXs" value="true"><input id="xh_id" value="internal-student-id">
<input id="xskszh" value="1"><select id="cx_xnm"></select><select id="cx_xqm"></select>
<table id="tabGrid"></table>'''
CONFIG = {'account': 'synthetic-account', 'defaults': {'xnm': '2026', 'xqm': '3'}}
EXAM = {'kcmc': '测试课程', 'kssj': '2026-12-01 09:00-11:00', 'cdmc': '测试楼101',
        'zwh': '12', 'ksmc': '期末考试', 'ksbz': '带证件', 'ksfs': '闭卷', 'khfs': '考试',
        'xnm': '2026', 'xqm': '3', 'xh_id': 'internal-student-id', 'xm': 'private-student-name'}


def response(data=None, *, text='', status=200, url=exams.QUERY_URL, mime='application/json'):
    result = Mock(status_code=status, text=text, url=url, headers={'Content-Type': mime})
    result.json.return_value = data
    return result


def grid(items, current=1, pages=1, total=None):
    return {'items': items, 'currentPage': current, 'totalPage': pages,
            'totalResult': len(items) if total is None else total}


def session_for(*pages, html=PAGE):
    session = Mock()
    session.get.return_value = response(text=html, url=exams.INDEX_URL, mime='text/html')
    session.post.side_effect = [response(page) for page in pages or (grid([EXAM]),)]
    return session


class ExamsTests(unittest.TestCase):
    def test_official_request_and_display_only_mapping(self):
        session = session_for()
        value = exams.fetch_exams(session, CONFIG)
        self.assertEqual(value['exams'], [{'name': '测试课程', 'time': '2026-12-01 09:00-11:00',
                         'location': '测试楼101', 'seat': '12', 'kind': '期末考试',
                         'note': '备注：带证件；考试方式：闭卷；考核方式：考试'}])
        self.assertTrue(value['complete'])
        self.assertEqual(value['termLabel'], '2026-2027学年第1学期')
        self.assertIn('checkedAt', value)
        self.assertNotIn('internal-student', str(value))
        self.assertNotIn('private-student', str(value))
        self.assertNotIn('synthetic-account', str(value))
        call = session.post.call_args
        self.assertEqual(call.args[0], exams.QUERY_URL)
        payload = call.kwargs['data']
        self.assertEqual({key: payload[key] for key in ('xnm', 'xqm', 'ksmcdmb_id', 'kch', 'kc', 'ksrq', 'kkbm_id')},
                         {'xnm': '2026', 'xqm': '3', 'ksmcdmb_id': '', 'kch': '', 'kc': '', 'ksrq': '', 'kkbm_id': ''})
        self.assertNotIn('xh_id', payload)
        self.assertNotIn('account', payload)

    def test_empty_is_valid_only_with_complete_grid_metadata(self):
        for pages in (0, 1):
            with self.subTest(pages=pages):
                self.assertEqual(exams.fetch_exams(session_for(grid([], pages=pages)), CONFIG)['exams'], [])
        for invalid in ({}, [], {'items': []}, grid([], total=1), grid([EXAM], pages=0)):
            with self.subTest(invalid=invalid), self.assertRaises(exams.QueryError):
                exams.fetch_exams(session_for(invalid), CONFIG)

    def test_complete_pagination(self):
        session = session_for(grid([EXAM], pages=2, total=2),
                              grid([{**EXAM, 'kcmc': '另一课程'}], current=2, pages=2, total=2))
        with patch.object(exams.time, 'sleep'):
            value = exams.fetch_exams(session, CONFIG)
        self.assertEqual(len(value['exams']), 2)
        self.assertEqual([call.kwargs['data']['queryModel.currentPage'] for call in session.post.call_args_list], ['1', '2'])

    def test_reject_duplicate_unstable_or_incomplete_pagination(self):
        second_pages = [grid([EXAM], current=2, pages=2, total=2),
                        grid([{**EXAM, 'kcmc': '其他'}], current=2, pages=2, total=3),
                        grid([], current=2, pages=2, total=2),
                        grid([{**EXAM, 'kcmc': '其他'}], current=1, pages=2, total=2)]
        for second in second_pages:
            with self.subTest(second=second), patch.object(exams.time, 'sleep'), self.assertRaises(exams.QueryError):
                exams.fetch_exams(session_for(grid([EXAM], pages=2, total=2), second), CONFIG)

    def test_unarranged_courses_are_retained_when_school_has_grid(self):
        session = session_for(grid([]), grid([{'kcmc': '待安排课程', 'ksmc': '期末考试', 'ksfs': '闭卷'}]),
                              html=PAGE + '<table id="wpkskcGrid"></table>')
        value = exams.fetch_exams(session, CONFIG)
        self.assertEqual(value['exams'][0]['time'], '')
        self.assertEqual(value['exams'][0]['note'], '尚未安排考试；考试方式：闭卷')
        self.assertEqual(session.post.call_args.args[0], exams.UNARRANGED_URL)

    def test_term_and_student_identity_must_match(self):
        for changes in ({'xnm': '2025'}, {'xqm': '12'}, {'xh_id': 'another-id'}, {'xh': 'other-account'}):
            with self.subTest(changes=changes), self.assertRaises(exams.QueryError):
                exams.fetch_exams(session_for(grid([{**EXAM, **changes}])), CONFIG)
        value = exams.fetch_exams(session_for(grid([{**EXAM, 'xh': 'synthetic-account'}])), CONFIG)
        self.assertEqual(len(value['exams']), 1)

    def test_school_seat_visibility_and_text_normalization(self):
        row = {**EXAM, 'kcmc': '<b>测试课程</b>', 'cdmc': '测试楼<br>101', 'ksbz': None}
        value = exams.fetch_exams(session_for(grid([row]), html=PAGE.replace('value="1"', 'value="0"')), CONFIG)
        self.assertEqual(value['exams'][0]['name'], '测试课程')
        self.assertEqual(value['exams'][0]['location'], '测试楼 101')
        self.assertEqual(value['exams'][0]['seat'], '')
        for changes in ({'kcmc': ''}, {'kssj': []}, {'zwh': True}):
            with self.subTest(changes=changes), self.assertRaises(exams.QueryError):
                exams.fetch_exams(session_for(grid([{**EXAM, **changes}])), CONFIG)

    def test_admin_permission_error_or_unrecognized_page_is_not_empty(self):
        for html in (PAGE.replace('value="true"', 'value="false"'), '<h1>无权限</h1>'):
            session = session_for(html=html)
            with self.assertRaises(exams.QueryError) as caught:
                exams.fetch_exams(session, CONFIG)
            self.assertEqual(caught.exception.code, 'EXAMS_UNAVAILABLE')
            session.post.assert_not_called()

    def test_login_redirect_and_login_html_expire_session(self):
        responses = [response(status=403), response(url='https://webvpn.czjtu.edu.cn/users/sign_in'),
                     response(text='<input name="yhm">', mime='text/html')]
        for bad in responses:
            with self.subTest(bad=bad):
                session = session_for()
                session.post.side_effect = [bad]
                with self.assertRaises(exams.QueryError) as caught:
                    exams.fetch_exams(session, CONFIG)
                self.assertEqual(caught.exception.code, 'AUTH_EXPIRED')

    def test_upstream_error_timeout_and_malformed_json_do_not_look_empty(self):
        for bad in (response(status=500), response(text='无权限', mime='text/html'), response(data='error')):
            session = session_for()
            session.post.side_effect = [bad]
            with self.assertRaises(exams.QueryError):
                exams.fetch_exams(session, CONFIG)
        session = session_for()
        session.post.side_effect = requests.Timeout()
        with self.assertRaises(exams.QueryError) as caught:
            exams.fetch_exams(session, CONFIG)
        self.assertEqual(caught.exception.code, 'UPSTREAM_TIMEOUT')
        with patch.object(exams.time, 'monotonic', side_effect=[0, 51]), self.assertRaises(exams.QueryError) as caught:
            exams.fetch_exams(session_for(), CONFIG)
        self.assertEqual(caught.exception.code, 'UPSTREAM_TIMEOUT')


if __name__ == '__main__':
    unittest.main()
