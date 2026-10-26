"""HTTP session and privacy checks for the personal timetable route."""
import secrets
import sys
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'web'))
import server as portal


class TimetableRouteTests(unittest.TestCase):
    def test_personal_query_requires_own_browser_session_and_uses_its_account(self):
        server = portal.make_server(('127.0.0.1', 0))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        origin = f'http://127.0.0.1:{server.server_port}'
        headers = {'Origin': origin}
        config = {'connected': True, 'schoolDate': portal.school_today(),
                  'account': 'synthetic-owner', 'defaults': {'xnm': '2026', 'xqm': '3'}}
        result = {'complete': True, 'courses': [], 'extraCourses': [], 'checkedAt': '2026-10-25T00:00:00+00:00'}
        try:
            with requests.Session() as browser, requests.Session() as other, requests.Session() as school, patch.object(portal, 'fetch_timetable', return_value=result) as fetcher:
                for client in (browser, other):
                    client.get(origin + '/api/config')
                self.assertEqual(browser.post(origin + '/api/timetable', json={}, headers=headers).status_code, 401)
                self.assertEqual(browser.post(origin + '/api/timetable', json={}).status_code, 403)
                fetcher.assert_not_called()
                token = portal.seal(school, config, browser.cookies.get('cev_client'))
                for client in (browser, other):
                    client.cookies.set('cev_school', token, domain='127.0.0.1', path='/')
                self.assertEqual(other.post(origin + '/api/timetable', json={}, headers=headers).status_code, 401)
                fetcher.assert_not_called()
                response = browser.post(origin + '/api/timetable', json={'account': 'another-account', 'xnm': '1900'}, headers=headers)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json(), result)
                self.assertEqual(fetcher.call_args.args[1], config)
                self.assertIn('HttpOnly', response.headers['Set-Cookie'])
                self.assertEqual(browser.get(origin + '/timetable.mjs').status_code, 200)
                self.assertEqual(browser.get(origin + '/vendor/timetable_client.py').status_code, 404)
                fetcher.side_effect = portal.QueryError('学校登录已失效', 'AUTH_EXPIRED')
                expired = browser.post(origin + '/api/timetable', json={}, headers=headers)
                self.assertEqual(expired.status_code, 401)
                self.assertEqual(expired.json()['code'], 'AUTH_EXPIRED')
        finally:
            server.shutdown(); server.server_close(); thread.join(timeout=2)


if __name__ == '__main__':
    unittest.main()
