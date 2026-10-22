"""Loopback desktop QA proxy for the owned HTTPS Meoo site; no credential storage.

Useful when browser tooling cannot inspect a remote page. Both page assets and
API responses come from the deployed version, not mock school data.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import requests

ORIGIN = 'https://classroom.example.invalid'
PATHS = {'/', '/app.mjs', '/core.mjs', '/account-book.mjs', '/style.css', '/manifest.webmanifest', '/icon.svg',
         '/api/config', '/api/health', '/api/connect', '/api/day', '/api/period',
         '/api/stop', '/api/disconnect', '/api/probe', '/diagnostics'}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def reply(self, status, raw, mime):
        self.send_response(status)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(raw)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(raw)

    def forward(self, method):
        if self.path not in PATHS:
            return self.reply(404, b'Not found', 'text/plain')
        if method == 'POST':
            local_origin = f'http://127.0.0.1:{self.server.server_port}'
            if self.headers.get('Host') != local_origin.removeprefix('http://') or self.headers.get('Origin') != local_origin:
                return self.reply(403, b'Invalid origin', 'text/plain')
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 <= size <= 16000:
                return self.reply(413, b'Request too large', 'text/plain')
            raw = self.rfile.read(size) if method == 'POST' else None
            headers = {'Cookie': self.headers.get('Cookie', ''), 'Origin': ORIGIN,
                       'Content-Type': self.headers.get('Content-Type', 'application/json')}
            with requests.Session() as client:
                response = client.request(method, ORIGIN + self.path, data=raw, headers=headers, timeout=(8, 150), allow_redirects=False)
                raw = response.content
                print(f'Cloud QA {method} {self.path}: {response.status_code} {response.headers.get("Content-Type", "")}', flush=True)
                if method == 'GET' and self.path == '/' and response.status_code == 200:
                    raw = raw.replace(b'<main>', '<main><p class="note">电脑调试入口：页面和查询来自线上个人网站。</p>'.encode(), 1)
                self.send_response(response.status_code)
                for cookie in response.raw.headers.getlist('Set-Cookie'):
                    # This listener is loopback only. Production cookies retain Secure.
                    self.send_header('Set-Cookie', cookie.replace('; Secure', ''))
                self.send_header('Content-Type', response.headers.get('Content-Type', 'application/json'))
                self.send_header('Content-Length', str(len(raw)))
                self.send_header('Cache-Control', 'no-store')
                self.send_header('X-Content-Type-Options', 'nosniff')
                self.send_header('Referrer-Policy', 'no-referrer')
                self.end_headers()
                self.wfile.write(raw)
        except requests.RequestException:
            self.reply(502, b'{"error":"Cloud preview unavailable"}', 'application/json')
        except (ConnectionError, BrokenPipeError, OSError):
            pass

    def do_GET(self):
        self.forward('GET')

    def do_POST(self):
        self.forward('POST')


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 3017), Handler)
    server.daemon_threads = True
    print('Owned cloud site desktop QA: http://127.0.0.1:3017/', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
