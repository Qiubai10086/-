"""Credential-free deployment probe. Not a classroom data source."""
import argparse
import copy
import json
import threading
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener


TARGETS = (
    ('学校 VPN', 'https://vpn.czjtu.edu.cn/users/sign_in'),
    ('教务入口', 'https://jw.vpn.czjtu.edu.cn/xtgl/login_slogin.html'),
)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def check_target(name, url):
    """GET official login page, discard body; no cookies or redirect following."""
    started = time.monotonic()
    result = {'name': name, 'url': url, 'reachable': False}
    try:
        opener = build_opener(NoRedirect())
        request = Request(url, headers={'User-Agent': 'ClassroomEasyView/0.3 connectivity check'})
        try:
            response = opener.open(request, timeout=15)
        except HTTPError as exc:
            response = exc
        with response:
            result['status'] = response.code
            result['reachable'] = 200 <= response.code < 400
            location = response.headers.get('Location')
            if location:
                result['redirectHost'] = urlparse(location).hostname
            response.read(1024)
        result['message'] = '入口可达；尚未验证登录或查询' if result['reachable'] else '学校入口返回错误状态'
    except (URLError, TimeoutError, OSError):
        result['message'] = '连接失败或超时；尚不能从该环境访问学校入口'
    result['elapsedSeconds'] = round(time.monotonic() - started, 2)
    return result


class Probe:
    def __init__(self, checker=check_target):
        self.lock = threading.Lock()
        self.checker = checker
        self.started = None
        self.data = {'state': 'idle', 'results': [], 'checkedAt': None}

    def state(self):
        with self.lock:
            return copy.deepcopy(self.data)

    def start(self):
        with self.lock:
            if self.started is not None and time.monotonic() - self.started < 300:
                return False
            self.started = time.monotonic()
            self.data = {'state': 'running', 'results': [], 'checkedAt': None}
        # Keep an HTTP invocation active throughout the check. Serverless hosts
        # may suspend background work once a response has already been sent.
        self.run()
        return True

    def run(self):
        for name, url in TARGETS:
            try:
                result = self.checker(name, url)
            except Exception:
                result = {'name': name, 'url': url, 'reachable': False, 'message': '检测未完成'}
            with self.lock:
                self.data['results'].append(result)
        with self.lock:
            self.data['state'] = 'complete'
            self.data['checkedAt'] = datetime.now(timezone.utc).isoformat()


def make_server(address, probe):
    page = Path(__file__).with_name('index.html').read_bytes()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args):
            pass

        def setup(self):
            super().setup()
            self.connection.settimeout(10)

        def send(self, status, value, mime='application/json'):
            body = json.dumps(value, ensure_ascii=False).encode() if mime == 'application/json' else value
            self.send_response(status)
            self.send_header('Content-Type', mime + '; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Referrer-Policy', 'no-referrer')
            self.end_headers()
            try:
                self.wfile.write(body)
            except (ConnectionError, OSError):
                pass

        def do_GET(self):
            path = urlparse(self.path).path
            if path == '/':
                return self.send(200, page, 'text/html')
            if path == '/api/health':
                return self.send(200, {'ok': True, 'stage': 'connectivity-only', 'version': '0.3.0-probe'})
            if path == '/api/probe':
                if probe.state()['state'] == 'idle':
                    probe.start()
                return self.send(200, probe.state())
            return self.send(404, {'error': '页面不存在'})

    server = ThreadingHTTPServer(address, Handler)
    server.daemon_threads = True
    return server


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=3015)
    args = parser.parse_args()
    probe = Probe()
    server = make_server((args.host, args.port), probe)
    print(f'Connectivity check ready on port {args.port}; no school credentials used', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
