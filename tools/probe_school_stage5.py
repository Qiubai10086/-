"""Loopback-only preview server. School cookies stay in this Python process."""
import json
import re
import threading
from datetime import date, timedelta
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlparse
from classroom_client import fetch_all, QueryError


class BuildingParser(HTMLParser):
    def __init__(self, html):
        super().__init__(); self.active = False; self.option = None; self.buildings = []; self.feed(html)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'select': self.active = a.get('id') == 'lh'
        if tag == 'option' and self.active: self.option = {'value': a.get('value', ''), 'text': ''}

    def handle_data(self, text):
        if self.option is not None: self.option['text'] += text

    def handle_endtag(self, tag):
        if tag == 'option' and self.option is not None:
            self.buildings.append(self.option); self.option = None
        if tag == 'select': self.active = False


def run(session, page_response, base, result):
    root = Path(__file__).resolve().parents[1]
    allowed_buildings = BuildingParser(page_response.text).buildings
    end = re.search(r'ZDRQ=(\d{4}-\d{2}-\d{2})', page_response.text)[1]
    config = {'schoolDate': result['schoolDate'], 'minDate': result['schoolDate'], 'maxDate': end,
              'week': result['week'], 'weekday': result['weekday'], 'buildings': allowed_buildings,
              'defaults': {k: v for k, v in base.items() if k not in ['lh', 'zcd', 'xqj', 'jcd']}}
    origin = 'http://127.0.0.1:8765'
    static = {'/': ('index.html', 'text/html'), '/src/app.mjs': ('src/app.mjs', 'text/javascript'),
              '/src/core.mjs': ('src/core.mjs', 'text/javascript'),
              '/classroom-easyview.user.js': ('dist/classroom-easyview.user.js', 'text/javascript'),
              '/bookmarklet.txt': ('dist/bookmarklet.txt', 'text/plain')}

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_args): pass

        def send(self, status, content, mime='application/json'):
            body = json.dumps(content, ensure_ascii=False).encode() if mime == 'application/json' else content
            self.send_response(status); self.send_header('Content-Type', mime + '; charset=utf-8')
            self.send_header('Content-Length', str(len(body))); self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff'); self.end_headers()
            try: self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError): pass

        def do_GET(self):
            path = urlparse(self.path).path
            if path == '/api/config': return self.send(200, config)
            if path in static:
                relative, mime = static[path]
                return self.send(200, (root / relative).read_bytes(), mime)
            return self.send(404, {'error': '页面不存在'})

        def do_POST(self):
            if self.path != '/api/query': return self.send(404, {'error': '接口不存在'})
            if self.headers.get('Origin') != origin or self.headers.get('Content-Type') != 'application/json':
                return self.send(403, {'error': '只允许本地界面发起查询'})
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= 8000: return self.send(400, {'error': '请求大小异常'})
            try:
                body = json.loads(self.rfile.read(size))
                week_mask, period_mask = int(body['zcd']), int(body['jcd'])
                weekday = int(body['xqj'])
                building = str(body['lh'])
                if week_mask < 1 or week_mask & (week_mask - 1) or week_mask > 2**19:
                    raise ValueError('Invalid week')
                if period_mask < 1 or period_mask & (period_mask - 1) or period_mask > 2**11 or not 1 <= weekday <= 7:
                    raise ValueError('Invalid period or weekday')
                if building not in {b['value'] for b in allowed_buildings}: raise ValueError('Invalid building')
                week = week_mask.bit_length()
                chosen_date = date.fromisoformat(config['schoolDate']) + timedelta(days=(week-config['week'])*7+weekday-config['weekday'])
                if not config['minDate'] <= chosen_date.isoformat() <= config['maxDate']: raise ValueError('Out of date range')
                conditions = {**base, 'zcd': str(week_mask), 'jcd': str(period_mask), 'xqj': str(weekday), 'lh': building}
                value = fetch_all(session, conditions)
                self.send(200, value)
            except (ValueError, KeyError, TypeError): self.send(400, {'error': '查询条件无效'})
            except QueryError: self.send(502, {'error': '学校登录可能失效、分页不完整或服务异常，请返回学校页面核对'})
            except Exception: self.send(502, {'error': '学校查询失败，请稍后重试'})

    server = HTTPServer(('127.0.0.1', 8765), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    print('LIVE_APP_READY http://127.0.0.1:8765 (type stop to close session)', flush=True)
    try:
        while input().strip() != 'stop': pass
    finally:
        server.shutdown(); session.close()
