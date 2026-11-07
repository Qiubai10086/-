import json
import secrets
import sys
import threading
import time
import unittest
import zlib
from unittest.mock import patch
from pathlib import Path
import requests

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'web'))
import server as portal


class SecurityTests(unittest.TestCase):
    def setUp(self):
        self.code = secrets.token_urlsafe(32)

    def test_encrypted_session_roundtrip_tampering_expiry_and_browser_binding(self):
        with requests.Session() as session:
            session.cookies.set('test_school', 'test-session-value', domain='.vpn.czjtu.edu.cn', secure=True)
            config = {'connected': True, 'schoolDate': portal.school_today()}
            token = portal.seal(session, config, self.code)
            self.assertNotIn('test-session-value', token)
            restored, actual = portal.restore(token, self.code)
            self.assertEqual(actual, config)
            self.assertEqual(restored.cookies.get('test_school'), 'test-session-value')
            restored.close()
            for invalid, code in ((token[:-5] + 'wrong', self.code), (token, 'different-owner-' + 'y' * 40)):
                with self.assertRaises(portal.QueryError):
                    portal.restore(invalid, code)
            expired = portal.cipher(self.code).encrypt_at_time(json.dumps({'cookies': [], 'config': config}).encode(), int(time.time()) - portal.MAX_AGE - 60).decode()
            with self.assertRaises(portal.QueryError):
                portal.restore(expired, self.code)

    def test_cookie_size_fails_closed(self):
        with requests.Session() as session:
            session.cookies.set('oversized', secrets.token_urlsafe(4000), domain='.vpn.czjtu.edu.cn')
            with self.assertRaises(portal.QueryError) as caught:
                portal.seal(session, {}, self.code)
            self.assertEqual(caught.exception.code, 'SESSION_TOO_LARGE')

    def test_foreign_cookie_domain_rejected(self):
        with requests.Session() as session:
            session.cookies.set('test', 'value', domain='example.com')
            token = portal.seal(session, {}, self.code)
            with self.assertRaises(portal.QueryError):
                portal.restore(token, self.code)

    def test_session_decompression_is_bounded_and_rejects_invalid_data(self):
        for payload in (zlib.compress(b'x'*(portal.MAX_SESSION_BYTES+1)),b'not-zlib',zlib.compress(b'{}')[:-2]):
            token=portal.cipher(self.code).encrypt(portal.SESSION_PREFIX+payload).decode()
            with self.assertRaises(portal.QueryError):portal.restore(token,self.code)
        with requests.Session() as session:
            with self.assertRaises(portal.QueryError):portal.seal(session,{'padding':'x'*portal.MAX_SESSION_BYTES},self.code)

    def test_whole_day_covers_twelve_periods_with_at_most_four_workers(self):
        config = {'schoolDate':portal.school_today(),'minDate':portal.school_today(),'maxDate':portal.school_today(),
                  'week':7,'weekday':4,'buildings':[{'value':'07'}],'defaults':{}}
        with requests.Session() as session:
            token = portal.seal(session, config, self.code)
        active = [0,0]
        lock = threading.Lock()
        def fetcher(session, conditions, **options):
            with lock:
                active[0] += 1
                active[1] = max(active)
            try:
                time.sleep(.015)
                return {'rooms':[], 'pages':0, 'total':0, 'complete':True}
            finally:
                with lock:
                    active[0] -= 1
        value = portal.query_day(token, self.code, {'date':config['schoolDate'],'building':'07'}, config, fetcher)
        self.assertTrue(value['complete'])
        self.assertEqual(set(value['periods']), {str(n) for n in range(1,13)})
        self.assertLessEqual(active[1], 4)
        self.assertGreater(active[1], 1)
        def broken(*args, **kwargs):
            raise portal.QueryError('Incomplete page', 'INVALID_RESPONSE')
        with self.assertRaises(portal.QueryError):
            portal.query_day(token, self.code, {'date':config['schoolDate'],'building':'07'}, config, broken)
        stopped = threading.Event()
        stopped.set()
        def cancelled_fetcher(*args, **options):
            if options['cancelled']():
                raise portal.QueryError('Stopped', 'CANCELLED')
            self.fail('A cancelled query must not execute')
        with self.assertRaises(portal.QueryError) as caught:
            portal.query_day(token, self.code, {'date':config['schoolDate'],'building':'07'}, config, cancelled_fetcher, stopped)
        self.assertEqual(caught.exception.code, 'CANCELLED')

    def test_private_routes_origin_checks_and_http_only_cookie(self):
        server = portal.make_server(('127.0.0.1', 0))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        origin = f'http://127.0.0.1:{server.server_port}'
        try:
            with requests.Session() as client:
                initial = client.get(origin + '/api/config')
                self.assertFalse(initial.json()['connected'])
                self.assertNotIn('owner', initial.json())
                self.assertIn('HttpOnly', initial.headers['Set-Cookie'])
                self.assertIn('SameSite=Strict', initial.headers['Set-Cookie'])
                self.assertEqual(client.get(origin + '/owner.json').status_code, 404)
                self.assertEqual(client.get(origin + '/vendor/school_auth.py').status_code, 404)
                self.assertEqual(client.post(origin + '/api/connect', json={}).status_code, 403)
                self.assertEqual(client.post(origin + '/api/period', json={}, headers={'Origin': origin}).status_code, 401)
                self.assertEqual(client.get(origin + '/account-book.mjs').status_code, 200)
                for asset in ('schedule-axis.mjs','classrooms-data.mjs','classrooms.mjs','theme.js'):
                    response=client.get(origin+'/'+asset)
                    self.assertEqual(response.status_code,200)
                    self.assertIn('text/javascript',response.headers['Content-Type'])
                font=client.get(origin+'/fonts/geist-latin-variable.woff2')
                self.assertEqual(font.status_code,200)
                self.assertIn('font/woff2',font.headers['Content-Type'])
                self.assertTrue(font.content.startswith(b'wOF2'))
                self.assertIn('SIL OPEN FONT LICENSE',client.get(origin+'/fonts/OFL.txt').text)
                manifest=client.get(origin+'/manifest.webmanifest').json()
                self.assertEqual((manifest['name'],manifest['short_name']),('查之','查之'))
                self.assertEqual((manifest['theme_color'],manifest['background_color']),('#0E0B09','#0E0B09'))
                self.assertEqual(client.post(origin + '/api/unlock', json={'code': self.code}, headers={'Origin': origin}).status_code, 404)
                with requests.Session() as other, requests.Session() as school:
                    other.get(origin + '/api/config')
                    first_key=client.cookies.get('cev_client')
                    self.assertNotEqual(first_key,other.cookies.get('cev_client'))
                    token=portal.seal(school,{'connected':True,'schoolDate':portal.school_today()},first_key)
                    for browser in (client,other):
                        browser.cookies.set('cev_school',token,domain='127.0.0.1',path='/')
                    self.assertTrue(client.get(origin+'/api/config').json()['connected'])
                    self.assertFalse(other.get(origin+'/api/config').json()['connected'])
                bad = client.post(origin + '/api/period', json=5, headers={'Origin': origin})
                self.assertEqual(bad.status_code, 400)
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)

    def test_legacy_browser_session_migrates_without_manual_access_code(self):
        server=portal.make_server(('127.0.0.1',0))
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        origin=f'http://127.0.0.1:{server.server_port}'
        try:
            with requests.Session() as browser, requests.Session() as school:
                config={'connected':True,'schoolDate':portal.school_today(),'padding':'x'*2400}
                legacy=portal.cipher(self.code).encrypt(json.dumps({'cookies':[],'config':config}).encode()).decode()
                self.assertGreater(len(legacy),3300)
                browser.cookies.set('cev_owner',self.code,domain='127.0.0.1',path='/')
                browser.cookies.set('cev_school',legacy,domain='127.0.0.1',path='/')
                result=browser.get(origin+'/api/config').json()
                self.assertTrue(result['connected'])
                self.assertEqual(browser.cookies.get('cev_client'),self.code)
                self.assertNotIn('cev_owner',browser.cookies)
                self.assertLess(len(browser.cookies.get('cev_school')),1000)
                restored,actual=portal.restore(browser.cookies.get('cev_school'),self.code)
                self.assertEqual(actual,config);restored.close()
        finally:
            server.shutdown();server.server_close();thread.join(timeout=2)

    def test_another_browser_cannot_stop_the_current_browsers_query(self):
        entered=threading.Event();release=threading.Event()
        config={'connected':True,'schoolDate':portal.school_today(),'minDate':portal.school_today(),'maxDate':portal.school_today(),
                'week':7,'weekday':4,'buildings':[{'value':'07'}],'defaults':{}}
        def fetcher(*args, **options):
            entered.set()
            if not release.wait(3):raise RuntimeError('Test request did not release')
            if options['cancelled']():raise portal.QueryError('Cancelled','CANCELLED')
            return {'rooms':[],'pages':0,'total':0,'complete':True}
        server=portal.make_server(('127.0.0.1',0))
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        origin=f'http://127.0.0.1:{server.server_port}'
        try:
            with requests.Session() as first, requests.Session() as second, requests.Session() as school, patch.object(portal,'fetch_all',fetcher), portal.ThreadPoolExecutor(max_workers=1) as pool:
                for browser in (first,second):browser.get(origin+'/api/config')
                first.cookies.set('cev_school',portal.seal(school,config,first.cookies.get('cev_client')),domain='127.0.0.1',path='/')
                pending=pool.submit(first.post,origin+'/api/day',json={'date':config['schoolDate'],'building':'07','queryId':'same-test-id'},headers={'Origin':origin},timeout=5)
                self.assertTrue(entered.wait(2))
                stopped=second.post(origin+'/api/stop',json={'queryId':'same-test-id'},headers={'Origin':origin})
                self.assertEqual(stopped.status_code,200)
                release.set()
                result=pending.result(timeout=5)
                self.assertEqual(result.status_code,200)
                self.assertTrue(result.json()['complete'])
        finally:
            release.set();server.shutdown();server.server_close();thread.join(timeout=2)


if __name__ == '__main__':
    unittest.main()
