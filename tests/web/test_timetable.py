"""Synthetic school responses; no real accounts, sessions, or course records."""
import copy
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import requests

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools'))
import timetable_client as timetable


PAGE = '''<form id="ajaxForm"><input id="xsdm" value="synthetic-student-selector">
<input id="sfxyyzm" value="0"><input id="xskbcxsfklsx" value="1">
<input id="kbddsfxsxq" value="1"><button id="search_go">查询</button></form>'''
CONFIG = {'defaults': {'xnm': '2026', 'xqm': '3'}, 'account': 'synthetic-student'}
COURSE = {'kcmc': '测试课程', 'xm': '测试教师', 'cdmc': '测试楼101', 'xqmc': '测试校区',
          'xqj': '3', 'jcor': '5-6', 'jcs': '99', 'jc': '5-6节', 'zcd': '1-16周',
          'jxbsftkbj': '0', 'sxbj': '1'}


def response(data=None, text='', url=timetable.QUERY_URL, status=200, mime='application/json'):
    result = Mock(status_code=status, text=text, url=url, headers={'Content-Type': mime})
    result.json.return_value = data
    return result


def school_data(**changes):
    data = {'xsxx': {'XNMC': '2026-2027', 'XQMMC': '1', 'XNM': '2026', 'XQM': '3', 'XH': 'synthetic-student',
                     'XM': 'private-synthetic-name'},
            'xkkg': True, 'jfckbkg': True, 'xnxqsfkz': 'false',
            'kbList': [dict(COURSE)], 'sjkList': [], 'jxhjkcList': []}
    data.update(changes)
    return data


def session_for(data=None, page=PAGE, lab_pages=()):
    session = Mock()
    session.get.return_value = response(text=page, url=timetable.INDEX_URL, mime='text/html')
    session.post.side_effect = [response(data if data is not None else school_data()),
                                *(response(item) for item in lab_pages)]
    return session


def grid(items, current=1, pages=1, total=None):
    return {'items': items, 'currentPage': current, 'totalPage': pages,
            'totalResult': len(items) if total is None else total}


class TimetableTests(unittest.TestCase):
    def test_sidebar_can_receive_only_the_verified_current_students_name(self):
        profile = Mock()
        result = timetable.fetch_timetable(session_for(), CONFIG, on_profile=profile)
        profile.assert_called_once_with({'name': 'private-synthetic-name'})
        self.assertNotIn('private-synthetic', str(result))
        profile.reset_mock()
        with self.assertRaises(timetable.QueryError):
            timetable.fetch_timetable(session_for(school_data(xsxx={'XH':'another-account','XM':'wrong-student'})), CONFIG, on_profile=profile)
        profile.assert_not_called()

    def test_request_and_normalized_fields_keep_jcor_and_remove_student_details(self):
        session = session_for()
        value = timetable.fetch_timetable(session, CONFIG)
        self.assertTrue(value['complete'])
        self.assertEqual(value['termLabel'], '2026-2027学年第1学期')
        self.assertEqual(value['courses'][0]['periods'], [5, 6])
        self.assertEqual(value['courses'][0]['periodText'], '5-6节')
        self.assertEqual(value['courses'][0]['weeks'], list(range(1, 17)))
        self.assertEqual(value['courses'][0]['location'], '测试校区 测试楼101')
        self.assertNotIn('private-synthetic', str(value))
        self.assertNotIn('synthetic-student', str(value))
        call = session.post.call_args
        self.assertEqual(call.args[0], timetable.QUERY_URL)
        self.assertEqual(call.kwargs['data'], {'xnm': '2026', 'xqm': '3', 'kzlx': 'ck',
                                             'xsdm': 'synthetic-student-selector'})
        self.assertNotIn('account', call.kwargs['data'])

    def test_grade_roster_contains_untimed_course_but_excludes_explicit_no_assessment(self):
        data = school_data(kbList=[{**COURSE, 'kch': 'A'}, {**COURSE, 'kch': 'B', 'khfsmc': '无考核'}],
                           sjkList=[{'kcmc': '测试实训', 'sfsjk': '1', 'sjkcgs': '虚构实训'}])
        self.assertEqual(timetable.fetch_timetable(session_for(data), CONFIG)['gradeCourses'],
                         [{'name': COURSE['kcmc'], 'code': 'A'}, {'name': '测试实训', 'code': ''}])
        data['sjkList'][0].pop('kcmc')
        self.assertNotIn('gradeCourses', timetable.fetch_timetable(session_for(data), CONFIG))

    def test_week_ranges_single_odd_even_and_unknown_notation(self):
        cases = {'1-5周(单),8、10-12周(双)': [1, 3, 5, 8, 10, 12],
                 '2－6周（双）': [2, 4, 6], '11周': [11], '1,3,5周': [1, 3, 5],
                 '第2-4周': [2, 3, 4], '待定': None, '1-9999周': None,
                 '3-1周': None, '0周': None, '': None}
        for text, expected in cases.items():
            with self.subTest(text=text):
                self.assertEqual(timetable.parse_weeks(text), expected)

    def test_adjusted_weeks_are_used_as_returned_and_tentative_is_preserved(self):
        adjusted = {**COURSE, 'zcd': '11周', 'jxbsftkbj': '1'}
        tentative = {**COURSE, 'sxbj': '0', 'zcd': '1-5周(双)'}
        value = timetable.fetch_timetable(session_for(school_data(kbList=[adjusted, tentative])), CONFIG)
        self.assertEqual(value['courses'][0]['weeks'], [11])
        self.assertTrue(value['courses'][0]['adjusted'])
        self.assertFalse(value['courses'][0]['tentative'])
        self.assertEqual(value['courses'][1]['weeks'], [2, 4])
        self.assertTrue(value['courses'][1]['tentative'])

    def test_unknown_times_keep_course_for_unplaced_display(self):
        course = {**COURSE, 'xqj': '待定', 'jcor': '待定', 'jc': '另行通知', 'zcd': '集中安排'}
        value = timetable.fetch_timetable(session_for(school_data(kbList=[course])), CONFIG)
        self.assertEqual(len(value['courses']), 1)
        actual = value['courses'][0]
        self.assertIsNone(actual['weekday'])
        self.assertIsNone(actual['periods'])
        self.assertIsNone(actual['weeks'])
        self.assertEqual(actual['periodText'], '另行通知')
        self.assertEqual(actual['weekText'], '集中安排')

    def test_practice_other_and_teaching_components_are_not_lost(self):
        data = school_data(kbList=[], sjkList=[
            {'sfsjk': '1', 'sjkcgs': '测试实践课<br>17-18周'},
            {'sfsjk': '0', 'qtkcgs': '测试其它课 / 17-18周'}],
            jxhjkcList=[{'jxhjkcgs': '测试教学环节'}])
        value = timetable.fetch_timetable(session_for(data), CONFIG)
        self.assertEqual(value['courses'], [])
        self.assertEqual(value['extraCourses'], [
            {'kind': '实践课程', 'text': '测试实践课 17-18周'},
            {'kind': '其它课程', 'text': '测试其它课 / 17-18周'},
            {'kind': '教学环节', 'text': '测试教学环节'}])

    def test_both_experiment_grids_query_all_pages_even_without_main_courses(self):
        page = PAGE + '<table id="sycjlrtabGrid"></table><table id="kfxsycjlrtabGrid"></table>'
        pages = [grid([{'xmz_id': 'a', 'kcmc': '合成实验一', 'sksjdd': '第9周 星期三',
                        'xh': 'private-student'}], pages=2, total=2),
                 grid([{'xmz_id': 'b', 'kcmc': '合成实验二'}], current=2, pages=2, total=2),
                 grid([{'id': 'c', 'xmmc': '合成开放实验', 'kfsjdd': '第10周', 'skxx': '9-10节'}])]
        session = session_for(school_data(kbList=[]), page, pages)
        with patch.object(timetable.time, 'sleep'):
            value = timetable.fetch_timetable(session, CONFIG)
        self.assertEqual(len(value['extraCourses']), 3)
        self.assertEqual(value['extraCourses'][2]['kind'], '开放性实验课程')
        self.assertNotIn('private-student', str(value))
        calls = session.post.call_args_list
        self.assertEqual(calls[1].kwargs['data']['queryModel.currentPage'], '1')
        self.assertEqual(calls[2].kwargs['data']['queryModel.currentPage'], '2')
        self.assertEqual(calls[3].kwargs['data']['queryModel.currentPage'], '1')
        self.assertIn('sykbcx_cxKfxSykbcxIndex.html?doType=query&gnmkdm=N253508', calls[3].args[0])

    def test_empty_response_is_distinct_from_unavailable_and_invalid(self):
        empty = timetable.fetch_timetable(session_for(school_data(kbList=[])), CONFIG)
        self.assertTrue(empty['complete'])
        self.assertEqual(empty['courses'], [])
        for changes in ({'xsxx': None}, {'xkkg': False}, {'jfckbkg': False}, {'xnxqsfkz': 'true'}):
            with self.subTest(changes=changes), self.assertRaises(timetable.QueryError) as caught:
                timetable.fetch_timetable(session_for(school_data(**changes)), CONFIG)
            self.assertEqual(caught.exception.code, 'TIMETABLE_UNAVAILABLE')
        for changes in ({'xkkg': None}, {'kbList': {}}, {'kbList': [{}]}, {'sjkList': [None]}):
            with self.subTest(changes=changes), self.assertRaises(timetable.QueryError) as caught:
                timetable.fetch_timetable(session_for(school_data(**changes)), CONFIG)
            self.assertEqual(caught.exception.code, 'INVALID_RESPONSE')

    def test_null_optional_lists_follow_school_empty_list_semantics(self):
        value = timetable.fetch_timetable(session_for(school_data(kbList=None, sjkList=None, jxhjkcList=None)), CONFIG)
        self.assertTrue(value['complete'])
        self.assertEqual(value['courses'], [])
        self.assertEqual(value['extraCourses'], [])

    def test_response_account_and_term_must_match_when_present(self):
        for key, value, code in (('XH', 'another-synthetic-student', 'AUTH_REQUIRED'),
                                 ('XNM', '2025', 'INVALID_RESPONSE'),
                                 ('XQM', '12', 'INVALID_RESPONSE')):
            data = school_data()
            data['xsxx'][key] = value
            with self.subTest(key=key), self.assertRaises(timetable.QueryError) as caught:
                timetable.fetch_timetable(session_for(data), CONFIG)
            self.assertEqual(caught.exception.code, code)
            self.assertNotIn(value, str(caught.exception))
        data = school_data()
        for key in ('XH', 'XNM', 'XQM'):
            del data['xsxx'][key]
        self.assertTrue(timetable.fetch_timetable(session_for(data), CONFIG)['complete'])
        self.assertTrue(timetable.fetch_timetable(session_for(), {**CONFIG, 'account': ''})['complete'])

    def test_overall_budget_stops_before_another_school_request(self):
        page = PAGE + '<table id="sycjlrtabGrid"></table>'
        first = grid([{'xmz_id': 'a', 'kcmc': '合成实验'}], pages=2, total=2)
        session = session_for(school_data(), page, [first])
        with patch.object(timetable.time, 'sleep'), patch.object(timetable.time, 'monotonic',
                          side_effect=[0, 0, 20, 40, 50]), self.assertRaises(timetable.QueryError) as caught:
            timetable.fetch_timetable(session, CONFIG)
        self.assertEqual(caught.exception.code, 'UPSTREAM_TIMEOUT')
        self.assertEqual(session.get.call_count, 1)
        self.assertEqual(session.post.call_count, 2)
        self.assertEqual(session.post.call_args.kwargs['timeout'], (6, 18))

    def test_login_and_captcha_stop_before_query(self):
        for page, expected in ((PAGE.replace('id="sfxyyzm" value="0"', 'id="sfxyyzm" value="1"'), 'CAPTCHA_REQUIRED'),
                               ('<form><input name="yhm"><input name="mm"></form>', 'AUTH_EXPIRED')):
            session = session_for(page=page)
            with self.subTest(code=expected), self.assertRaises(timetable.QueryError) as caught:
                timetable.fetch_timetable(session, CONFIG)
            self.assertEqual(caught.exception.code, expected)
            session.post.assert_not_called()
        session = session_for()
        session.get.return_value.url = 'https://vpn.czjtu.edu.cn/users/sign_in'
        with self.assertRaises(timetable.QueryError) as caught:
            timetable.fetch_timetable(session, CONFIG)
        self.assertEqual(caught.exception.code, 'AUTH_EXPIRED')

    def test_html_error_timeout_and_bad_json_are_not_empty_timetables(self):
        for failure in (response(text='<html>学校维护</html>', mime='text/html'), response(data=[]),
                        response(status=500), requests.Timeout()):
            session = session_for()
            session.post.side_effect = [failure]
            with self.subTest(failure=type(failure).__name__), self.assertRaises(timetable.QueryError):
                timetable.fetch_timetable(session, CONFIG)

    def test_incomplete_changed_or_duplicate_lab_pages_fail_whole_query(self):
        page = PAGE + '<table id="sycjlrtabGrid"></table>'
        first = grid([{'xmz_id': 'a', 'kcmc': '合成实验'}], pages=2, total=2)
        bad_cases = [
            [first, grid([{'xmz_id': 'a', 'kcmc': '重复实验'}], current=2, pages=2, total=2)],
            [first, grid([], current=2, pages=2, total=3)],
            [first, grid([], current=2, pages=2, total=2)],
            [grid([], current=2, pages=0)],
            [{'items': []}],
        ]
        for pages in bad_cases:
            with self.subTest(pages=len(pages)), patch.object(timetable.time, 'sleep'), self.assertRaises(timetable.QueryError):
                timetable.fetch_timetable(session_for(school_data(), page, copy.deepcopy(pages)), CONFIG)


if __name__ == '__main__':
    unittest.main()
