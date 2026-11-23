"""B2 partial-day responses and shared school-query concurrency budget."""
import secrets
import sys
import threading
import time
import unittest
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'web'))
import server as portal


class B2QueryTests(unittest.TestCase):
    def setUp(self):
        self.code = secrets.token_urlsafe(32)
        self.config = {'connected': True, 'schoolDate': portal.school_today(),
                       'minDate': portal.school_today(), 'maxDate': portal.school_today(),
                       'week': 8, 'weekday': 5, 'buildings': [{'value': '07'}], 'defaults': {}}
        with requests.Session() as school:
            self.token = portal.seal(school, self.config, self.code)
        self.body = {'date': self.config['schoolDate'], 'building': '07'}

    def test_u29_week_rows_allow_current_monday_but_not_previous_week(self):
        config = {**self.config, 'schoolDate': '2026-11-25', 'minDate': '2026-11-25',
                  'maxDate': '2026-11-28', 'weekday': 3}
        body = {**self.body, 'period': 1}
        self.assertEqual(portal.conditions_for({**body, 'date': '2026-11-23'}, config)['xqj'], '1')
        for outside in ('2026-11-22', '2026-11-29'):
            with self.subTest(date=outside), self.assertRaises(ValueError):
                portal.conditions_for({**body, 'date': outside}, config)

    def test_remaining_periods_are_deduplicated_and_do_not_invent_other_results(self):
        queried = []

        def fetcher(_session, conditions, **_options):
            queried.append(conditions['jcd'])
            return {'rooms': [], 'complete': True}

        result = portal.query_day(self.token, self.code,
                                  {**self.body, 'periods': [12, 11, 11]}, self.config, fetcher)
        self.assertCountEqual(queried, [str(2 ** 10), str(2 ** 11)])
        self.assertEqual(result['queriedPeriods'], [11, 12])
        self.assertEqual(set(result['periods']), {'11', '12'})
        self.assertTrue(result['complete'])
        self.assertFalse(result['fullDay'])
        for number, value in result['periods'].items():
            self.assertEqual(value['period'], int(number))
            self.assertTrue(value['checkedAt'])
        full = portal.query_day(self.token, self.code, self.body, self.config, fetcher)
        self.assertTrue(full['fullDay'])
        self.assertEqual(full['queriedPeriods'], list(range(1, 13)))

    def test_invalid_period_ranges_fail_before_any_school_fetch(self):
        def forbidden(*_args, **_kwargs):
            self.fail('Invalid period selection reached school adapter')

        for selection in (None, [], '1,2', [True], [1.0], [0], [13], ['1'], [1] * 13):
            with self.subTest(selection=selection), self.assertRaises(ValueError):
                portal.query_day(self.token, self.code,
                                 {**self.body, 'periods': selection}, self.config, forbidden)

    def test_day_failure_and_waiting_cancellation_release_the_shared_budget(self):
        budget = threading.BoundedSemaphore(4)

        def broken(*_args, **_kwargs):
            raise portal.QueryError('Synthetic failure', 'INVALID_RESPONSE')

        with self.assertRaises(portal.QueryError):
            portal.query_day(self.token, self.code, self.body, self.config,
                             broken, upstream_slots=budget)
        held = []
        try:
            for _ in range(4):
                self.assertTrue(budget.acquire(blocking=False))
                held.append(True)
            stopped = threading.Event()
            started = threading.Event()

            def forbidden(*_args, **_kwargs):
                self.fail('Cancelled waiting query reached school')

            def run():
                started.set()
                return portal.query_day(self.token, self.code, self.body, self.config,
                                        forbidden, stopped, upstream_slots=budget)

            with ThreadPoolExecutor(max_workers=1) as pool:
                pending = pool.submit(run)
                self.assertTrue(started.wait(1))
                stopped.set()
                while held:
                    held.pop()
                    budget.release()
                with self.assertRaises(portal.QueryError) as caught:
                    pending.result(timeout=3)
                self.assertEqual(caught.exception.code, 'CANCELLED')
            for _ in range(4):
                self.assertTrue(budget.acquire(blocking=False))
                held.append(True)
            self.assertFalse(budget.acquire(blocking=False))
        finally:
            while held:
                held.pop()
                budget.release()

    def test_parallel_http_day_timetable_exams_share_four_school_slots(self):
        server = portal.make_server(('127.0.0.1', 0))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        origin = f'http://127.0.0.1:{server.server_port}'
        lock = threading.Lock()
        active = 0
        peak = 0
        counts = Counter()

        def school_work(kind):
            nonlocal active, peak
            with lock:
                active += 1
                peak = max(peak, active)
                counts[kind] += 1
            try:
                time.sleep(.025)
                return {'complete': True, 'rooms': []} if kind == 'day' else {'checkedAt': 'synthetic'}
            finally:
                with lock:
                    active -= 1

        def post(endpoint):
            with requests.Session() as browser:
                browser.cookies.set('cev_client', self.code, domain='127.0.0.1', path='/')
                browser.cookies.set('cev_school', self.token, domain='127.0.0.1', path='/')
                return browser.post(origin + '/api/' + endpoint,
                                    json={**self.body, 'queryId': 'synthetic-parallel-test'},
                                    headers={'Origin': origin}, timeout=5)

        try:
            with patch.object(portal, 'fetch_all', lambda *_args, **_kwargs: school_work('day')), \
                    patch.object(portal, 'fetch_timetable', lambda *_args, **_kwargs: school_work('timetable')), \
                    patch.object(portal, 'fetch_exams', lambda *_args, **_kwargs: school_work('exams')):
                with ThreadPoolExecutor(max_workers=3) as pool:
                    responses = list(pool.map(post, ['exams', 'timetable', 'day']))
                self.assertEqual([r.status_code for r in responses], [200, 200, 200])
                self.assertEqual(counts, {'day': 12, 'timetable': 1, 'exams': 1})
                self.assertGreater(peak, 1)
                self.assertLessEqual(peak, 4)
                self.assertEqual(active, 0)
                with patch.object(portal, 'fetch_timetable', side_effect=portal.QueryError('Synthetic failure')):
                    self.assertEqual(post('timetable').status_code, 502)
                with ThreadPoolExecutor(max_workers=3) as pool:
                    self.assertEqual([r.status_code for r in pool.map(post, ['exams', 'timetable', 'day'])],
                                     [200, 200, 200])
                self.assertLessEqual(peak, 4)
                self.assertEqual(active, 0)
                with requests.Session() as browser:
                    browser.cookies.set('cev_client', self.code, domain='127.0.0.1', path='/')
                    browser.cookies.set('cev_school', self.token, domain='127.0.0.1', path='/')
                    invalid = browser.post(origin + '/api/day', json={**self.body, 'queryId': 'invalid', 'periods': [13]},
                                           headers={'Origin': origin}, timeout=3)
                    self.assertEqual(invalid.status_code, 400)
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)


if __name__ == '__main__':
    unittest.main()
