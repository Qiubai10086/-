"""Per-account HttpOnly school sessions; all identities/cookies here are fictional."""
import sys
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'web'))
import server as portal


class AccountSessionTests(unittest.TestCase):
    def setUp(self):
        self.server = portal.make_server(('127.0.0.1', 0))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.origin = f'http://127.0.0.1:{self.server.server_port}'
        self.headers = {'Origin': self.origin}
        self.browser = requests.Session()
        self.browser.get(self.origin + '/api/config')

    def tearDown(self):
        self.browser.close()
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)

    @staticmethod
    def config(account):
        return {'connected': True, 'account': account, 'schoolDate': portal.school_today(),
                'defaults': {'xnm': '2026', 'xqm': '3'}}

    def login(self, account):
        def authenticate(account, _vpn, _jw, progress):
            progress('正在连接 VPN')
            school = requests.Session()
            school.cookies.set('synthetic-school', 'session-for-' + account, domain='.czjtu.edu.cn')
            return school, self.config(account)
        with patch.object(portal, 'authenticate', side_effect=authenticate):
            response = self.browser.post(self.origin + '/api/connect', headers=self.headers,
                json={'account': account, 'vpnPassword': 'synthetic-vpn', 'jwPassword': 'synthetic-jw'})
        self.assertEqual(response.status_code, 200)
        self.assertIn('HttpOnly', response.headers['Set-Cookie'])
        self.assertIn('SameSite=Strict', response.headers['Set-Cookie'])
        self.assertNotIn('synthetic-vpn', response.text)
        self.assertNotIn('synthetic-jw', response.text)
        return response.json()['accountRoute']

    def token(self, route):
        return self.browser.cookies.get('cev_account', domain='127.0.0.1', path=route)

    def select(self, route):
        return self.browser.post(self.origin + route + '/select', json={}, headers=self.headers)

    def test_two_accounts_survive_reload_and_only_selected_cookie_is_sent(self):
        first, second = self.login('synthetic-A'), self.login('synthetic-B')
        self.assertNotEqual(first, second)
        self.assertEqual(self.browser.get(self.origin + '/api/config').json()['accountRoute'], second)
        self.assertEqual(self.browser.get(self.origin + first + '/config').json()['account'], 'synthetic-A')
        self.assertEqual(self.browser.get(self.origin + second + '/config').json()['account'], 'synthetic-B')
        self.assertEqual(self.select(first).json()['account'], 'synthetic-A')
        self.assertEqual(self.browser.get(self.origin + '/api/config').json()['accountRoute'], first)
        request = self.browser.prepare_request(requests.Request('GET', self.origin + first + '/config'))
        self.assertIn(self.token(first), request.headers['Cookie'])
        self.assertNotIn(self.token(second), request.headers['Cookie'])
        root = self.browser.prepare_request(requests.Request('GET', self.origin + '/api/config'))
        self.assertNotIn('cev_account=', root.headers['Cookie'])
        self.assertNotIn('cev_school', self.browser.cookies)

    def test_removing_one_session_keeps_other_account_and_active_selection(self):
        first, second = self.login('synthetic-A'), self.login('synthetic-B')
        removed = self.browser.post(self.origin + first + '/disconnect', json={}, headers=self.headers)
        self.assertEqual(removed.status_code, 200)
        self.assertIsNone(self.token(first))
        self.assertIsNotNone(self.token(second))
        self.assertEqual(self.browser.get(self.origin + '/api/config').json()['accountRoute'], second)
        self.assertFalse(self.browser.get(self.origin + first + '/config').json()['connected'])
        self.assertEqual(self.select(first).status_code, 401)
        self.assertEqual(self.select(second).json()['account'], 'synthetic-B')
        self.browser.post(self.origin + '/api/disconnect', json={}, headers=self.headers)
        self.assertIsNone(self.token(second))
        self.assertFalse(self.browser.get(self.origin + '/api/config').json()['connected'])

    def test_current_account_logout_preserves_noncurrent_session(self):
        first, second = self.login('synthetic-A'), self.login('synthetic-B')
        self.browser.post(self.origin + second + '/disconnect', json={}, headers=self.headers)
        self.assertFalse(self.browser.get(self.origin + '/api/config').json()['connected'])
        self.assertIsNotNone(self.token(first))
        self.assertEqual(self.select(first).json()['account'], 'synthetic-A')

    def test_other_browser_or_wrong_scope_cannot_restore_account_cookie(self):
        first, second = self.login('synthetic-A'), self.login('synthetic-B')
        first_token = self.token(first)
        with requests.Session() as other:
            other.get(self.origin + '/api/config')
            other.cookies.set('cev_account', first_token, domain='127.0.0.1', path=first)
            self.assertFalse(other.get(self.origin + first + '/config').json()['connected'])
            self.assertEqual(other.post(self.origin + first + '/select', json={}, headers=self.headers).status_code, 401)
        self.browser.cookies.set('cev_account', first_token, domain='127.0.0.1', path=second)
        self.assertFalse(self.browser.get(self.origin + second + '/config').json()['connected'])
        self.assertEqual(self.select(second).status_code, 401)
        self.assertEqual(self.select(first).json()['account'], 'synthetic-A')

    def test_legacy_current_account_migrates_without_password_or_shared_root_token(self):
        code = self.browser.cookies.get('cev_client')
        with requests.Session() as school:
            token = portal.seal(school, self.config('synthetic-legacy'), code)
        self.browser.cookies.set('cev_school', token, domain='127.0.0.1', path='/')
        value = self.browser.get(self.origin + '/api/config').json()
        route = value['accountRoute']
        self.assertEqual(value['account'], 'synthetic-legacy')
        self.assertNotIn('cev_school', self.browser.cookies)
        self.assertIsNotNone(self.token(route))
        self.assertEqual(self.browser.get(self.origin + '/api/config').json()['accountRoute'], route)
        self.assertEqual(self.browser.get(self.origin + route + '/config').json()['account'], 'synthetic-legacy')

    def test_explicit_selection_requires_same_origin_post(self):
        route = self.login('synthetic-A')
        self.assertEqual(self.browser.post(self.origin + route + '/select', json={}).status_code, 403)
        self.assertEqual(self.browser.get(self.origin + route + '/select').status_code, 404)
        self.assertEqual(self.browser.post(self.origin + '/api/select', json={}, headers=self.headers).status_code, 404)

    def test_late_profile_refresh_updates_own_cookie_without_switching_active_account(self):
        first, second = self.login('synthetic-A'), self.login('synthetic-B')
        self.select(first)
        entered, finish = threading.Event(), threading.Event()
        responses = []
        def timetable(_session, config, on_profile):
            self.assertEqual(config['account'], 'synthetic-A')
            entered.set()
            finish.wait(timeout=5)
            on_profile({'name': '示例甲'})
            return {'complete': True, 'courses': []}
        def query():
            responses.append(self.browser.post(self.origin + first + '/timetable', json={}, headers=self.headers))
        with patch.object(portal, 'fetch_timetable', side_effect=timetable):
            worker = threading.Thread(target=query)
            worker.start()
            try:
                self.assertTrue(entered.wait(timeout=3))
                self.assertEqual(self.select(second).status_code, 200)
            finally:
                finish.set()
                worker.join(timeout=5)
        self.assertEqual(responses[0].status_code, 200)
        self.assertEqual(responses[0].json()['profile'], {'name': '示例甲'})
        self.assertNotIn('cev_active=', responses[0].headers['Set-Cookie'])
        self.assertEqual(self.browser.get(self.origin + '/api/config').json()['accountRoute'], second)
        self.assertEqual(self.browser.get(self.origin + first + '/config').json()['name'], '示例甲')
        self.assertNotIn('name', self.browser.get(self.origin + second + '/config').json())

    def test_late_exam_response_cannot_restore_a_logged_out_account(self):
        first, second = self.login('synthetic-A'), self.login('synthetic-B')
        self.select(first)
        entered, finish = threading.Event(), threading.Event()
        responses = []
        def exams(_session, _config):
            entered.set(); finish.wait(timeout=5)
            return {'complete': True, 'exams': []}
        def query():
            responses.append(self.browser.post(self.origin + first + '/exams', json={}, headers=self.headers))
        with patch.object(portal, 'fetch_exams', side_effect=exams):
            worker = threading.Thread(target=query); worker.start()
            try:
                self.assertTrue(entered.wait(timeout=3))
                self.browser.post(self.origin + first + '/disconnect', json={}, headers=self.headers)
                self.assertFalse(self.browser.get(self.origin + first + '/config').json()['connected'])
            finally:
                finish.set(); worker.join(timeout=5)
        self.assertEqual(responses[0].status_code, 200)
        self.assertNotIn('cev_epoch=', responses[0].headers['Set-Cookie'])
        self.assertFalse(self.browser.get(self.origin + first + '/config').json()['connected'])
        self.assertEqual(self.select(first).status_code, 401)
        self.assertEqual(self.select(second).json()['account'], 'synthetic-B')

    def test_existing_root_api_clients_follow_selected_session_with_post_body_preserved(self):
        route = self.login('synthetic-A')
        self.assertTrue(self.browser.get(self.origin + '/api/config').json()['connected'])
        data = {'complete': True, 'exams': []}
        with patch.object(portal, 'fetch_exams', return_value=data) as fetcher:
            response = self.browser.post(self.origin + '/api/exams', json={}, headers=self.headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), data)
        self.assertEqual(response.history[0].status_code, 307)
        self.assertEqual(response.url, self.origin + route + '/exams')
        self.assertEqual(fetcher.call_args.args[1]['account'], 'synthetic-A')
        self.assertEqual(self.browser.post(self.origin + '/api/exams', json={}).status_code, 403)

    def test_late_old_response_cannot_overwrite_a_new_login_of_the_same_account(self):
        old = self.login('synthetic-A')
        entered, finish = threading.Event(), threading.Event()
        def exams(_session, _config):
            entered.set(); finish.wait(timeout=5)
            return {'complete': True, 'exams': []}
        def query():
            self.browser.post(self.origin + old + '/exams', json={}, headers=self.headers)
        with patch.object(portal, 'fetch_exams', side_effect=exams):
            worker = threading.Thread(target=query); worker.start()
            try:
                self.assertTrue(entered.wait(timeout=3))
                new = self.login('synthetic-A')
                self.assertNotEqual(old, new)
            finally:
                finish.set(); worker.join(timeout=5)
        self.assertFalse(self.browser.get(self.origin + old + '/config').json()['connected'])
        self.assertEqual(self.browser.get(self.origin + new + '/config').json()['account'], 'synthetic-A')

    def test_late_legacy_response_cannot_remigrate_after_logout(self):
        code = self.browser.cookies.get('cev_client')
        with requests.Session() as school:
            token = portal.seal(school, self.config('synthetic-legacy'), code)
        self.browser.cookies.set('cev_school', token, domain='127.0.0.1', path='/')
        entered, finish = threading.Event(), threading.Event()
        def exams(_session, _config):
            entered.set(); finish.wait(timeout=5)
            return {'complete': True, 'exams': []}
        def query():
            self.browser.post(self.origin + '/api/exams', json={}, headers=self.headers)
        with patch.object(portal, 'fetch_exams', side_effect=exams):
            worker = threading.Thread(target=query); worker.start()
            try:
                self.assertTrue(entered.wait(timeout=3))
                route = self.browser.get(self.origin + '/api/config').json()['accountRoute']
                self.browser.post(self.origin + route + '/disconnect', json={}, headers=self.headers)
            finally:
                finish.set(); worker.join(timeout=5)
        self.assertFalse(self.browser.get(self.origin + '/api/config').json()['connected'])


if __name__ == '__main__':
    unittest.main()
