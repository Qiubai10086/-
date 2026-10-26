"""HTTP session and privacy checks for the personal exams route."""
import sys
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'web'))
import server as portal


class ExamsRouteTests(unittest.TestCase):
    def test_exams_require_own_session_ignore_injected_account_and_term(self):
        server = portal.make_server(('127.0.0.1', 0))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        origin = f'http://127.0.0.1:{server.server_port}'
        headers = {'Origin': origin}
        config = {'connected': True, 'schoolDate': portal.school_today(),
                  'account': 'synthetic-owner', 'defaults': {'xnm': '2026', 'xqm': '3'}}
        result = {'complete': True, 'exams': [], 'checkedAt': '2026-10-25T00:00:00+00:00',
                  'termLabel': '2026-2027学年第1学期'}
        try:
            with requests.Session() as browser, requests.Session() as other, requests.Session() as school, patch.object(portal, 'fetch_exams', return_value=result) as fetcher:
                for client in (browser, other):
                    client.get(origin + '/api/config')
                self.assertEqual(browser.post(origin + '/api/exams', json={}, headers=headers).status_code, 401)
                self.assertEqual(browser.post(origin + '/api/exams', json={}, headers={'Origin': 'https://other.example'}).status_code, 403)
                fetcher.assert_not_called()
                token = portal.seal(school, config, browser.cookies.get('cev_client'))
                for client in (browser, other):
                    client.cookies.set('cev_school', token, domain='127.0.0.1', path='/')
                self.assertEqual(other.post(origin + '/api/exams', json={}, headers=headers).status_code, 401)
                fetcher.assert_not_called()
                response = browser.post(origin + '/api/exams', json={'account': 'other', 'xnm': '1900', 'xqm': '12'}, headers=headers)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json(), result)
                self.assertEqual(fetcher.call_args.args[1], config)
                self.assertIn('HttpOnly', response.headers['Set-Cookie'])
                self.assertEqual(browser.get(origin + '/vendor/exams_client.py').status_code, 404)
                fetcher.side_effect = portal.QueryError('学校登录已失效', 'AUTH_EXPIRED')
                expired = browser.post(origin + '/api/exams', json={}, headers=headers)
                self.assertEqual(expired.status_code, 401)
                self.assertEqual(expired.json()['code'], 'AUTH_EXPIRED')
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)


if __name__ == '__main__':
    unittest.main()
