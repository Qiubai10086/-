"""Standalone-login routes and browser-isolated, secret-free login progress."""
import sys
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'web'))
import server as portal


class LoginRouteTests(unittest.TestCase):
    def setUp(self):
        self.server = portal.make_server(('127.0.0.1', 0))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.origin = f'http://127.0.0.1:{self.server.server_port}'
        self.browser = requests.Session()
        self.browser.get(self.origin + '/api/config')

    def tearDown(self):
        self.browser.close()
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)

    def test_all_function_routes_serve_login_capable_shell_without_exposing_files(self):
        for route in ('/login', '/classrooms', '/timetable', '/exams'):
            response = self.browser.get(self.origin + route)
            self.assertEqual(response.status_code, 200)
            self.assertIn('<template id="authenticated-navigation">', response.text)
            self.assertIn('id="login-title"', response.text)
        self.assertEqual(self.browser.get(self.origin + '/vendor/school_auth.py').status_code, 404)

    def test_exam_calendar_module_is_served_for_all_login_routes(self):
        response = self.browser.get(self.origin + '/exam-calendar.mjs')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers['Content-Type'], 'text/javascript; charset=utf-8')
        self.assertIn('export function makeExamCalendar', response.text)

    def test_progress_is_bound_to_browser_and_request_and_removed_after_success(self):
        started, finish = threading.Event(), threading.Event()
        result = []
        def authenticate(account, vpn, jw, progress):
            progress('正在连接 VPN')
            progress('VPN 已连接，正在连接教务系统')
            started.set()
            finish.wait(timeout=5)
            progress('教务已连接，正在读取查询条件')
            return requests.Session(), {'connected': True}
        def login():
            result.append(self.browser.post(self.origin + '/api/connect',
                headers={'Origin': self.origin}, json={'account': 'synthetic-student',
                'vpnPassword': 'synthetic-vpn', 'jwPassword': 'synthetic-jw', 'loginId': 'test-progress'}))
        with patch.object(portal, 'authenticate', side_effect=authenticate):
            worker = threading.Thread(target=login)
            worker.start()
            try:
                self.assertTrue(started.wait(timeout=3))
                url = self.origin + '/api/login-progress?request=test-progress'
                self.assertEqual(self.browser.get(url).json(), {'step': '登录教务…'})
                self.assertEqual(requests.get(url).json(), {'step': None})
                self.assertEqual(self.browser.get(url + '-other').json(), {'step': None})
                self.assertNotIn('synthetic', self.browser.get(url).text)
            finally:
                finish.set()
                worker.join(timeout=5)
        self.assertEqual(result[0].status_code, 200)
        self.assertEqual(self.browser.get(url).json(), {'step': None})

    def test_auth_error_keeps_existing_message_and_cleans_progress(self):
        def denied(*_args, progress):
            progress('正在连接 VPN')
            raise portal.AuthError('学校需要验证码，请先在官方页面完成验证')
        with patch.object(portal, 'authenticate', side_effect=denied):
            response = self.browser.post(self.origin + '/api/connect', headers={'Origin': self.origin},
                json={'account': 'synthetic', 'vpnPassword': 'synthetic', 'jwPassword': 'synthetic', 'loginId': 'failed'})
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()['error'], '学校需要验证码，请先在官方页面完成验证')
        self.assertEqual(self.browser.get(self.origin + '/api/login-progress?request=failed').json(), {'step': None})


if __name__ == '__main__':
    unittest.main()
