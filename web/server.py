"""Browser-isolated portal. School passwords are used for login then discarded."""
import argparse
import base64
import hashlib
import json
import re
import secrets
import sys
import threading
import time
import zlib
from concurrent.futures import ThreadPoolExecutor, as_completed
from contextlib import nullcontext
from datetime import date, datetime, timedelta, timezone
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs
import requests
from cryptography.fernet import Fernet, InvalidToken

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / 'vendor'))
from school_auth import authenticate, read_configuration, AuthError
from classroom_client import fetch_all, QueryError
from timetable_client import fetch_timetable
from exams_client import fetch_exams
from grades_client import fetch_grades, fetch_makeup_exams, makeup_terms
from connectivity import Probe

PUBLIC_ORIGIN = 'https://classroom.example.invalid'
MAX_AGE = 7 * 86400
SESSION_PREFIX = b'CEV2\0'
MAX_SESSION_BYTES = 16384


def school_today():
    return datetime.now(timezone(timedelta(hours=8))).date().isoformat()


def account_route(account, code, epoch=None):
    identity = hashlib.sha256((code + '\0' + account).encode()).hexdigest()[:32]
    generation = hashlib.sha256(epoch.encode()).hexdigest()[:32] if epoch else ''
    return '/api/accounts/' + identity + ('/' + generation if generation else '')


def cipher(code):
    key = hashlib.sha256(b'classroom-easyview-school-session-v1\0' + code.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def seal(session, config, code):
    cookies = [{'name': c.name, 'value': c.value, 'domain': c.domain, 'path': c.path,
                'secure': c.secure, 'expires': c.expires} for c in session.cookies]
    raw = json.dumps({'cookies': cookies, 'config': config}, ensure_ascii=False, separators=(',', ':')).encode()
    if len(raw) > MAX_SESSION_BYTES:
        raise QueryError('学校会话超过浏览器安全存储大小，当前版本无法保持登录', 'SESSION_TOO_LARGE')
    value = cipher(code).encrypt(SESSION_PREFIX + zlib.compress(raw)).decode()
    # Leave space for CSP and migration cookies within the cloud gateway's
    # response-header budget, not only the browser's single-cookie limit.
    if len(value) > 3000:
        raise QueryError('学校会话超过浏览器安全存储大小，当前版本无法保持登录', 'SESSION_TOO_LARGE')
    return value


def restore(token, code):
    session = None
    try:
        raw = cipher(code).decrypt(token.encode(), ttl=MAX_AGE)
        if raw.startswith(SESSION_PREFIX):
            inflater = zlib.decompressobj()
            raw = inflater.decompress(raw[len(SESSION_PREFIX):], MAX_SESSION_BYTES + 1)
            if len(raw) > MAX_SESSION_BYTES or not inflater.eof or inflater.unused_data:
                raise ValueError('Invalid or oversized compressed session')
        if len(raw) > MAX_SESSION_BYTES:
            raise ValueError('Oversized session')
        data = json.loads(raw)
        config = data['config']
        session = requests.Session()
        session.headers['User-Agent'] = 'ClassroomEasyView/0.3 (personal use)'
        for item in data['cookies']:
            domain = item['domain'].lstrip('.')
            if domain != 'czjtu.edu.cn' and not domain.endswith('.czjtu.edu.cn'):
                raise ValueError('Unexpected session domain')
            session.cookies.set_cookie(requests.cookies.create_cookie(**item))
        return session, config
    except (InvalidToken, ValueError, KeyError, TypeError, AttributeError, zlib.error):
        if session:
            session.close()
        raise QueryError('学校连接需要重新建立，请填写两套学校密码', 'AUTH_REQUIRED') from None


def conditions_for(body, config):
    chosen = str(body.get('date', ''))
    selected = date.fromisoformat(chosen)
    building = str(body.get('building', ''))
    period = body.get('period')
    if type(period) is not int or not 1 <= period <= 12:
        raise ValueError('节次无效')
    if not config['minDate'] <= chosen <= config['maxDate']:
        raise ValueError('日期超出学校允许范围')
    if building not in {b['value'] for b in config['buildings']}:
        raise ValueError('教学楼无效')
    offset = (selected - date.fromisoformat(config['schoolDate'])).days
    anchor = (config['week'] - 1) * 7 + config['weekday'] - 1 + offset
    if not 0 <= anchor < 20 * 7:
        raise ValueError('教学周无效')
    return {**config['defaults'], 'lh': building, 'zcd': str(2 ** (anchor // 7)),
            'xqj': str(anchor % 7 + 1), 'jcd': str(2 ** (period - 1))}


def day_periods(body):
    requested = body.get('periods', list(range(1, 13)))
    if (not isinstance(requested, list) or not 1 <= len(requested) <= 12
            or any(type(number) is not int or not 1 <= number <= 12 for number in requested)):
        raise ValueError('节次范围无效')
    return sorted(set(requested))


def query_day(token, code, body, config, fetcher=None, stopped=None, upstream_slots=None):
    # One active HTTP request keeps the serverless container running. Each
    # worker owns its Session/cookie jar; only read-only school queries run.
    conditions_for({**body, 'period': 1}, config)
    requested = day_periods(body)
    started = time.monotonic()
    stopped = stopped or threading.Event()
    fetcher = fetcher or fetch_all
    def cancelled():
        if stopped.is_set():
            return True
        if time.monotonic() - started > 50:
            raise QueryError('教室查询超时，尚未查全所选节次', 'UPSTREAM_TIMEOUT')
        return False
    def period(number):
        session, _ = restore(token, code)
        try:
            tick = time.monotonic()
            with upstream_slots if upstream_slots is not None else nullcontext():
                if cancelled():
                    raise QueryError('查询已取消', 'CANCELLED')
                value = fetcher(session, conditions_for({**body, 'period': number}, config), page_size=100, cancelled=cancelled)
            if value.get('complete') is not True:
                raise QueryError('本节次分页不完整', 'INVALID_RESPONSE')
            return str(number), {**value, 'period': number, 'elapsedSeconds': round(time.monotonic() - tick, 2),
                                 'checkedAt': datetime.now(timezone.utc).isoformat()}
        finally:
            session.close()
    values = {}
    with ThreadPoolExecutor(max_workers=4, thread_name_prefix='school-day') as pool:
        futures = [pool.submit(period, number) for number in requested]
        try:
            for future in as_completed(futures):
                number, value = future.result()
                values[number] = value
        except Exception:
            stopped.set()
            for future in futures:
                future.cancel()
            raise
    if len(values) != len(requested):
        raise QueryError('教室查询未覆盖所选节次', 'INVALID_RESPONSE')
    return {'periods': values, 'queriedPeriods': requested, 'fullDay': len(requested) == 12,
            'complete': True, 'completedAt': datetime.now(timezone.utc).isoformat(),
            'elapsedSeconds': round(time.monotonic() - started, 2)}


def make_server(address):
    probe = Probe()
    slots = threading.BoundedSemaphore(2)
    day_slot = threading.BoundedSemaphore(1)
    # All school adapters share the existing four-worker upstream budget. The
    # two lightweight HTTP slots and the one day request retain their limits.
    upstream_slots = threading.BoundedSemaphore(4)
    day_lock = threading.Lock()
    latest_day = {}
    login_lock = threading.Lock()
    login_steps = {}
    static = {'/': ('index.html', 'text/html'), '/app.mjs': ('app.mjs', 'text/javascript'),
              '/theme.js': ('theme.js', 'text/javascript'),
              '/fonts/geist-latin-variable.woff2': ('fonts/geist-latin-variable.woff2', 'font/woff2'),
              '/fonts/OFL.txt': ('fonts/OFL.txt', 'text/plain'),
              '/core.mjs': ('core.mjs', 'text/javascript'), '/style.css': ('style.css', 'text/css'),
              '/account-book.mjs': ('account-book.mjs', 'text/javascript'),
              '/account-sidebar.mjs': ('account-sidebar.mjs', 'text/javascript'),
              '/query-cache.mjs': ('query-cache.mjs', 'text/javascript'),
              '/query-refresh.mjs': ('query-refresh.mjs', 'text/javascript'),
              '/timetable.mjs': ('timetable.mjs', 'text/javascript'),
              '/timetable-changes.mjs': ('timetable-changes.mjs', 'text/javascript'),
              '/schedule-axis.mjs': ('schedule-axis.mjs', 'text/javascript'),
              '/classrooms-data.mjs': ('classrooms-data.mjs', 'text/javascript'),
              '/classrooms.mjs': ('classrooms.mjs', 'text/javascript'),
              '/exams.mjs': ('exams.mjs', 'text/javascript'),
              '/exam-calendar.mjs': ('exam-calendar.mjs', 'text/javascript'),
              '/grade-model.mjs': ('grade-model.mjs', 'text/javascript'),
              '/grade-view.mjs': ('grade-view.mjs', 'text/javascript'),
              '/grades.css': ('grades.css', 'text/css'),
              '/odometer.mjs': ('odometer.mjs', 'text/javascript'),
              '/diagnostics': ('diagnostics.html', 'text/html'),
              '/manifest.webmanifest': ('manifest.webmanifest', 'application/manifest+json'),
              '/icon.svg': ('icon.svg', 'image/svg+xml')}
    for route in ('/login', '/classrooms', '/timetable', '/exams'):
        static[route] = ('index.html', 'text/html')

    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            super().setup()
            self.connection.settimeout(15)

        def log_message(self, *_args):
            pass

        def send(self, status, value, mime='application/json', cookies=()):
            raw = json.dumps(value, ensure_ascii=False).encode() if mime == 'application/json' else value
            self.send_response(status)
            for cookie in cookies:
                name, val = cookie[:2]
                path = cookie[2] if len(cookie) == 3 else '/'
                secure = '' if self.server.server_address[0] == '127.0.0.1' else '; Secure'
                age = MAX_AGE if val else 0
                self.send_header('Set-Cookie', f'{name}={val}; Path={path}; HttpOnly; SameSite=Strict; Max-Age={age}{secure}')
            self.send_header('Content-Type', mime + '; charset=utf-8')
            self.send_header('Content-Length', str(len(raw)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Referrer-Policy', 'no-referrer')
            if self.path != '/diagnostics':
                self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'")
            self.end_headers()
            try:
                self.wfile.write(raw)
            except (ConnectionError, OSError):
                pass

        def cookie_values(self):
            values = SimpleCookie()
            try:
                values.load(self.headers.get('Cookie', ''))
            except Exception:
                pass
            return {k: v.value for k, v in values.items()}

        def browser_key(self, optional=False):
            cookies = self.cookie_values()
            # This random browser cookie is not a shared site password.
            # School cookies remain the upstream authorization. The fallback
            # preserves old browser sessions when removing the manual gate.
            code = cookies.get('cev_client', cookies.get('cev_owner', ''))
            if not re.fullmatch(r'[A-Za-z0-9_-]{43}', code):
                if optional:
                    return None
                raise QueryError('浏览器登录信息已清除，请重新打开页面后连接学校', 'AUTH_REQUIRED')
            return code

        def api_path(self):
            path = urlparse(self.path).path
            match = re.fullmatch(r'(/api/accounts/[0-9a-f]{32}/[0-9a-f]{32})/(config|connect|disconnect|select|stop|day|period|timetable|exams|grades|makeup-exams|login-progress)', path)
            self.account_scope = match[1] if match else None
            return '/api/' + match[2] if match else path

        def session_cookie(self, session, config, code):
            token = seal(session, config, code)
            return ('cev_account', token, self.account_scope) if self.account_scope else ('cev_school', token)

        def config_value(self, config):
            public = {key: value for key, value in config.items() if key != '_loginEpoch'}
            return {**public, 'accountRoute': self.account_scope} if self.account_scope else public

        def active_scope(self):
            value = self.cookie_values().get('cev_active', '')
            return '/api/accounts/' + value.replace('.', '/') if re.fullmatch(r'[0-9a-f]{32}\.[0-9a-f]{32}', value) else None

        def selection_cookie(self):
            return ('cev_active', self.account_scope.removeprefix('/api/accounts/').replace('/', '.'))

        def redirect_account(self, scope, path):
            # Preserve the existing root API for already-open v15 clients. A 307
            # retains POST/body and lets the browser attach only this path's cookie.
            self.send_response(307)
            self.send_header('Location', scope + path.removeprefix('/api'))
            self.send_header('Content-Length', '0')
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()

        def school(self, code):
            if not self.account_scope and self.cookie_values().get('cev_scoped') == '1':
                raise QueryError('请使用当前账号的学校会话', 'AUTH_REQUIRED')
            session, config = restore(self.cookie_values().get('cev_account' if self.account_scope else 'cev_school', ''), code)
            try:
                if self.account_scope and (not isinstance(config.get('account'), str) or account_route(config['account'], code, config.get('_loginEpoch')) != self.account_scope):
                    raise QueryError('学校会话与所选账号不一致，请重新连接', 'AUTH_REQUIRED')
                if self.account_scope and (not config.get('_loginEpoch') or config['_loginEpoch'] != self.cookie_values().get('cev_epoch')):
                    raise QueryError('这个账号已退出，请重新连接', 'AUTH_REQUIRED')
                if config['schoolDate'] != school_today():
                    with upstream_slots:
                        config = {**read_configuration(session), 'account':config.get('account', ''),
                                  **({'name': config['name']} if config.get('name') else {}),
                                  **({'_loginEpoch': config['_loginEpoch']} if config.get('_loginEpoch') else {})}
                return session, config
            except Exception:
                session.close()
                raise QueryError('学校连接已过期，请重新连接', 'AUTH_REQUIRED') from None

        def do_GET(self):
            path = self.api_path()
            if path in static:
                file, mime = static[path]
                return self.send(200, (ROOT / file).read_bytes(), mime)
            if path == '/api/health':
                return self.send(200, {'ok': True, 'version': '0.6.0', 'stage': 'personal-preview'})
            if path == '/api/probe':
                if probe.state()['state'] == 'idle':
                    probe.start()
                return self.send(200, probe.state())
            if path == '/api/login-progress':
                code = self.browser_key(optional=True)
                request_id = parse_qs(urlparse(self.path).query).get('request', [''])[0]
                with login_lock:
                    step = login_steps.get((code, request_id)) if code else None
                return self.send(200, {'step': step})
            if path == '/api/config':
                session = None
                code = self.browser_key(optional=True) or secrets.token_urlsafe(32)
                cookies = [('cev_client', code)]
                if 'cev_owner' in self.cookie_values():
                    cookies.append(('cev_owner', ''))
                active = self.active_scope()
                if not self.account_scope and active:
                    return self.redirect_account(active, path)
                try:
                    session, config = self.school(code)
                    if not self.account_scope and isinstance(config.get('account'), str) and config['account']:
                        config = {**config, '_loginEpoch': secrets.token_urlsafe(16)}
                        self.account_scope = account_route(config['account'], code, config['_loginEpoch'])
                        cookies.extend([('cev_school', ''), self.selection_cookie(),
                            ('cev_scoped', '1'), ('cev_epoch', config['_loginEpoch'], self.account_scope.rsplit('/', 1)[0])])
                    return self.send(200, self.config_value(config), cookies=[*cookies, self.session_cookie(session, config, code)])
                except QueryError:
                    return self.send(200, self.config_value({'connected': False, 'message':'请连接学校；已保存的账号可直接选择填入'}), cookies=cookies)
                finally:
                    if session:
                        session.close()
            return self.send(404, {'error': '页面不存在'})

        def do_POST(self):
            path = self.api_path()
            allowed = {PUBLIC_ORIGIN, f'http://127.0.0.1:{self.server.server_port}', f'http://localhost:{self.server.server_port}'}
            if self.headers.get('Origin') not in allowed or self.headers.get('Content-Type', '').split(';')[0] != 'application/json':
                return self.send(403, {'error': '请求来源无效'})
            active = self.active_scope()
            if not self.account_scope and active and path in ('/api/period', '/api/day', '/api/timetable', '/api/exams', '/api/grades', '/api/makeup-exams', '/api/stop'):
                return self.redirect_account(active, path)
            session = None
            body = {}
            acquired = False
            day_acquired = False
            day_event = None
            browser_id = None
            login_key = None
            try:
                size = int(self.headers.get('Content-Length', '0'))
                if not 0 < size <= 16000:
                    raise ValueError('请求大小无效')
                body = json.loads(self.rfile.read(size))
                if not isinstance(body, dict):
                    raise ValueError('请求格式无效')
                code = self.browser_key()
                browser_id = hashlib.sha256((code + '|' + (self.account_scope or 'legacy')).encode()).hexdigest()
                if path == '/api/disconnect':
                    active = self.active_scope()
                    scope = self.account_scope or active
                    cookies = [('cev_account', '', scope), ('cev_epoch', '', scope.rsplit('/', 1)[0])] if scope else [('cev_school', '')]
                    if not self.account_scope or (active and self.account_scope.rsplit('/', 1)[0] == active.rsplit('/', 1)[0]):
                        cookies.append(('cev_active', ''))
                    return self.send(200, {'ok': True}, cookies=cookies)
                if path == '/api/stop':
                    with day_lock:
                        previous = latest_day.get(browser_id)
                        if previous and previous[0] == body.get('queryId'):
                            previous[1].set()
                    return self.send(200, {'stopped': True})
                if path not in ('/api/connect', '/api/select', '/api/period', '/api/day', '/api/timetable', '/api/exams', '/api/grades', '/api/makeup-exams'):
                    return self.send(404, {'error': '接口不存在'})
                if path == '/api/day':
                    session, config = self.school(code)
                    conditions_for({**body, 'period': 1}, config)
                    day_periods(body)
                    query_id = body.get('queryId')
                    if not isinstance(query_id, str) or not 1 <= len(query_id) <= 80:
                        raise ValueError('查询编号无效')
                    with day_lock:
                        previous = latest_day.get(browser_id)
                        if previous:
                            previous[1].set()
                        day_event = threading.Event()
                        latest_day[browser_id] = (query_id, day_event)
                    day_acquired = day_slot.acquire(timeout=25)
                    if not day_acquired:
                        return self.send(429, {'error': '上次学校请求尚未结束，请稍后刷新', 'code': 'BUSY'})
                    if day_event.is_set():
                        raise QueryError('查询已被新的条件替换', 'CANCELLED')
                    return self.send(200, query_day(seal(session, config, code), code, body, config,
                                                   stopped=day_event, upstream_slots=upstream_slots))
                acquired = slots.acquire(blocking=False)
                if not acquired:
                    return self.send(429, {'error': '已有两个学校请求，请稍后重试', 'code': 'BUSY'})
                if path == '/api/select':
                    if not self.account_scope:
                        return self.send(404, {'error': '接口不存在'})
                    session, config = self.school(code)
                    return self.send(200, self.config_value(config), cookies=[self.session_cookie(session, config, code),
                        self.selection_cookie()])
                if path == '/api/connect':
                    values = [body.get(k) for k in ('account', 'vpnPassword', 'jwPassword')]
                    if any(not isinstance(v, str) or not v or len(v) > 200 for v in values):
                        raise ValueError('请填写学校账号和两套密码')
                    login_id = body.get('loginId')
                    if login_id is not None and (not isinstance(login_id, str) or not re.fullmatch(r'[a-zA-Z0-9-]{1,80}', login_id)):
                        raise ValueError('登录进度编号无效')
                    if login_id:
                        login_key = (code, login_id)
                    def progress(message):
                        # Only the three public stage labels enter this short-lived map.
                        step = '连接 VPN…' if message == '正在连接 VPN' else '登录教务…' if message == 'VPN 已连接，正在连接教务系统' else '正在查询…'
                        if login_key:
                            with login_lock:
                                login_steps[login_key] = step
                    try:
                        with upstream_slots:
                            session, config = authenticate(*values, progress=progress)
                        config = {**config, 'account':values[0]}
                    finally:
                        values.clear()
                        body.clear()
                    config = {**config, '_loginEpoch': secrets.token_urlsafe(16)}
                    self.account_scope = account_route(config['account'], code, config['_loginEpoch'])
                    return self.send(200, self.config_value(config), cookies=[self.session_cookie(session, config, code),
                        self.selection_cookie(), ('cev_school', ''),
                        ('cev_scoped', '1'), ('cev_epoch', config['_loginEpoch'], self.account_scope.rsplit('/', 1)[0])])
                session, config = self.school(code)
                if path == '/api/timetable':
                    profile = {}
                    def on_profile(value):
                        name = value.get('name') if isinstance(value, dict) else None
                        if isinstance(name, str) and name.strip():
                            profile['name'] = name.strip()
                            config['name'] = profile['name']
                    with upstream_slots:
                        result = fetch_timetable(session, config, on_profile=on_profile)
                    return self.send(200, {**result, **({'profile': profile} if profile else {})}, cookies=[self.session_cookie(session, config, code)])
                if path == '/api/exams':
                    with upstream_slots:
                        result = fetch_exams(session, config)
                    return self.send(200, result, cookies=[self.session_cookie(session, config, code)])
                if path in ('/api/grades', '/api/makeup-exams'):
                    with upstream_slots:
                        result = (fetch_grades(session, config) if path == '/api/grades' else
                                  fetch_makeup_exams(session, config, makeup_terms(config, body.get('direction'))))
                    return self.send(200, result, cookies=[self.session_cookie(session, config, code)])
                conditions = conditions_for(body, config)
                started = time.monotonic()
                def deadline():
                    if time.monotonic() - started > 50:
                        raise QueryError('本节次查询超过时间限制，尚未查全分页', 'UPSTREAM_TIMEOUT')
                    return False
                with upstream_slots:
                    result = fetch_all(session, conditions, page_size=100, cancelled=deadline)
                return self.send(200, {**result, 'period': body['period'], 'elapsedSeconds': round(time.monotonic() - started, 2),
                                       'checkedAt': datetime.now(timezone.utc).isoformat()})
            except QueryError as exc:
                return self.send(401 if exc.code in ('AUTH_REQUIRED', 'AUTH_EXPIRED') else 502, {'error': str(exc), 'code': exc.code})
            except AuthError as exc:
                return self.send(401, {'error': str(exc), 'code': 'AUTH_REQUIRED', 'diagnostic': exc.diagnostic})
            except requests.RequestException:
                return self.send(502, {'error': '学校连接失败或超时，请稍后重试', 'code': 'UPSTREAM_NETWORK'})
            except (ValueError, TypeError, KeyError):
                return self.send(400, {'error': '查询条件或请求格式无效'})
            except Exception:
                return self.send(500, {'error': '服务未能完成请求，请稍后重试'})
            finally:
                if login_key:
                    with login_lock:
                        login_steps.pop(login_key, None)
                if isinstance(body, dict):
                    body.clear()
                if session:
                    session.close()
                if acquired:
                    slots.release()
                if day_acquired:
                    day_slot.release()
                if day_event:
                    with day_lock:
                        previous = latest_day.get(browser_id)
                        if previous and previous[1] is day_event:
                            latest_day.pop(browser_id, None)

    server = ThreadingHTTPServer(address, Handler)
    server.daemon_threads = True
    return server


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=3015)
    args = parser.parse_args()
    server = make_server((args.host, args.port))
    print(f'Private Classroom EasyView ready on port {args.port}', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
