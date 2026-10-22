"""Verified read-only CZJTU classroom adapter. Caller owns the authenticated session."""
import time
import requests

ORIGIN = 'https://jw.vpn.czjtu.edu.cn'
QUERY_URL = ORIGIN + '/cdjy/cdjy_cxKxcdlb.html?doType=query&gnmkdm=N2155'


class QueryError(RuntimeError):
    def __init__(self, message, code='INVALID_RESPONSE'):
        super().__init__(message)
        self.code = code


class QueryCancelled(QueryError):
    def __init__(self):
        super().__init__('查询已取消', 'CANCELLED')


def mask(numbers, upper):
    values = set(numbers)
    if not values or any(type(n) is not int or n < 1 or n > upper for n in values):
        raise ValueError('Selection is empty or outside the supported range')
    return sum(1 << (n - 1) for n in values)


def fetch_all(session, conditions, page_size=15, max_pages=100, *, cancelled=None, on_page=None):
    rooms, seen = [], set()
    expected = None
    for page in range(1, max_pages + 1):
        if cancelled and cancelled():
            raise QueryCancelled()
        if on_page:
            on_page(page, expected[0] if expected else None)
        payload = dict(conditions)
        payload.update({'_search': 'false', 'nd': str(int(time.time() * 1000)),
                        'queryModel.showCount': str(page_size), 'queryModel.currentPage': str(page),
                        'queryModel.sortName': 'cdbh', 'queryModel.sortOrder': 'asc', 'time': '1'})
        try:
            response = session.post(QUERY_URL, data=payload, timeout=(6, 18),
                                    headers={'Referer': ORIGIN + '/cdjy/cdjy_cxKxcdlb.html?gnmkdm=N2155&layout=default',
                                             'X-Requested-With': 'XMLHttpRequest'})
        except requests.Timeout as exc:
            raise QueryError('学校本次响应超时，请稍后重新查询', 'UPSTREAM_TIMEOUT') from exc
        except requests.RequestException as exc:
            raise QueryError('暂时无法连接学校服务，请检查网络后重试', 'UPSTREAM_NETWORK') from exc
        if cancelled and cancelled():
            raise QueryCancelled()
        if response.status_code in (401, 403, 901) or '/users/sign_in' in response.url or '/login_' in response.url:
            raise QueryError('学校登录已失效，请点击“连接学校”重新连接', 'AUTH_EXPIRED')
        if response.status_code != 200:
            raise QueryError(f'学校服务返回错误（{response.status_code}），请稍后重试', 'UPSTREAM_HTTP')
        if 'json' not in response.headers.get('Content-Type', '').lower():
            raise QueryError('学校未返回查询数据，请重新连接学校后重试', 'AUTH_REQUIRED')
        try:
            result = response.json()
            rows = result['items']
            current, pages, total = (int(result[k]) for k in ['currentPage', 'totalPage', 'totalResult'])
        except (ValueError, TypeError, KeyError) as exc:
            raise QueryError('School response schema changed') from exc
        if not isinstance(rows, list) or current != page or pages < 0 or total < 0 or (total > 0 and pages == 0):
            raise QueryError('Invalid pagination metadata')
        if expected is None:
            expected = (pages, total)
            if pages > max_pages:
                raise QueryError('School result exceeds the explicit page limit')
        elif expected != (pages, total):
            raise QueryError('Result totals changed during pagination; refresh required')
        for row in rows:
            if not isinstance(row, dict):
                raise QueryError('Invalid classroom row')
            code = str(row.get('cdbh') or '')
            name = str(row.get('cdmc') or '')
            if not code or not name or code in seen:
                raise QueryError('Missing identity or duplicate classroom across pages')
            seen.add(code)
            rooms.append({'code': code, 'name': name, 'building': str(row.get('lh') or ''),
                          'campus': str(row.get('xqmc') or ''), 'capacity': row.get('zws')})
        if page >= pages:
            if len(rooms) != total or (total == 0 and pages not in (0, 1)):
                raise QueryError('Incomplete result: unique classroom count differs from total')
            return {'rooms': rooms, 'pages': pages, 'total': total, 'complete': True}
        if not rows:
            raise QueryError('An intermediate page is empty')
        time.sleep(0.2)
    raise QueryError('Page limit reached without completing the query')
