"""U33 personal grades adapter, using only synthetic school rows."""
import unittest
from unittest.mock import patch

from test_exams import grid, session_for, CONFIG
from grades_client import QueryError, grade_row, fetch_grades, makeup_terms

HTML = '<input id="jsxx" value="xs"><select id="xnm"></select><select id="xqm"></select><table id="tabGrid"></table>'
ROW = {'kcmc': '测试课程甲', 'kch': 'A', 'xnm': '2025', 'xqm': '12',
       'cj': '合格', 'bfzcj': '59', 'xf': '2', 'xh': 'synthetic-account', 'xm': 'private-name'}


class GradeTests(unittest.TestCase):
    def test_personal_grade_schema_and_pagination(self):
        session = session_for(grid([ROW], pages=2, total=2),
                              grid([{**ROW, 'kcmc': '乙', 'kch': 'B', 'bfzcj': '', 'cj': '优秀'}],
                                   current=2, pages=2, total=2), html=HTML)
        with patch('exams_client.time.sleep'):
            value = fetch_grades(session, CONFIG)
        self.assertTrue(value['complete'])
        self.assertEqual(value['terms'][0]['rows'], [])
        self.assertEqual([row['failed'] for row in value['terms'][1]['rows']], [True, False])
        self.assertNotIn('private-name', str(value))
        self.assertNotIn('synthetic-account', str(value))
        self.assertNotIn('bfzcj', str(value))
        calls = [call.kwargs['data'] for call in session.post.call_args_list]
        self.assertEqual([c['queryModel.currentPage'] for c in calls], ['1', '2'])
        self.assertTrue(all((c['xnm'], c['xqm'], c['kcbj']) == ('', '', '') for c in calls))

    def test_incomplete_or_other_person_data_are_rejected(self):
        for session in (session_for(grid([{**ROW, 'xh': 'wrong'}]), html=HTML),
                        session_for(grid([ROW], total=2), html=HTML),
                        session_for(grid([ROW]), html=HTML.replace('value="xs"', 'value="teacher"'))):
            with self.assertRaises(QueryError):
                fetch_grades(session, CONFIG)

    def test_grade_entry_time_prefers_school_entry_and_does_not_invent_time(self):
        self.assertEqual(grade_row({**ROW, 'cjbdsj': '2027-01-06 09:07:01', 'tjsj': '2027-01-07 18:00:11'})['enteredAt'],
                         '2027-01-06 09:07')
        self.assertEqual(grade_row({**ROW, 'cjbdsj': '2027-02-31', 'tjsj': '2027-01-07'})['enteredAt'], '2027-01-07')
        self.assertNotIn('enteredAt', grade_row(ROW))
        session = session_for(grid([{**ROW, 'cjsfzf': '是'}]), html=HTML)
        previous = fetch_grades(session, CONFIG)['terms'][1]
        self.assertEqual(previous['rows'], [])
        self.assertEqual(previous['voidedCourses'], [{'name': ROW['kcmc'], 'code': ROW['kch']}])

    def test_only_adjacent_terms_may_be_queried(self):
        self.assertEqual(makeup_terms(CONFIG, 'next'), [('2026', '3'), ('2026', '12')])
        self.assertEqual(makeup_terms(CONFIG, 'previous'), [('2025', '12'), ('2026', '3')])
        with self.assertRaises(QueryError):
            makeup_terms(CONFIG, 'any')
