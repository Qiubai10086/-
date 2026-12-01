"""Read the student's exams using the official cxXsksxxIndex.js query contract."""
import json
import time
from datetime import datetime, timezone
from html.parser import HTMLParser
from urllib.parse import urlsplit

import requests

from classroom_client import ORIGIN, QueryError


INDEX_URL = ORIGIN + '/kwgl/kscx_cxXsksxxIndex.html?gnmkdm=N358105&layout=default'
QUERY_URL = ORIGIN + '/kwgl/kscx_cxXsksxxIndex.html?doType=query&gnmkdm=N358105'
UNARRANGED_URL = ORIGIN + '/kwgl/kscx_cxWpkskcList.html?doType=query&gnmkdm=N358105'


class _Page(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.ids = set()
        self.fields = {}
        self.login = False
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get('id'):
            self.ids.add(attrs['id'])
        if tag == 'input':
            name = attrs.get('id') or attrs.get('name')
            if name in ('isXs', 'xh_id', 'xskszh', 'jsxx'):
                self.fields[name] = attrs.get('value', '')
            if attrs.get('name') in ('user[login]', 'yhm', 'mm'):
                self.login = True


class _Text(HTMLParser):
    def __init__(self, value):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.feed(value)

    def handle_data(self, data):
        self.parts.append(data)

    def handle_starttag(self, tag, attrs):
        if tag in ('br', 'p', 'div'):
            self.parts.append(' ')


def _text(value):
    if value is None:
        return ''
    if not isinstance(value, (str, int, float)) or isinstance(value, bool):
        raise QueryError('学校考试字段格式异常，请稍后重新查询')
    return ' '.join(''.join(_Text(str(value)).parts).split())


def _request(session, url, deadline, payload=None, *, index=INDEX_URL, module='考试', required=('tabGrid', 'cx_xnm', 'cx_xqm')):
    if time.monotonic() >= deadline:
        raise QueryError(f'{module}查询超时，尚未查全，请稍后重试', 'UPSTREAM_TIMEOUT')
    try:
        if payload is None:
            response = session.get(url, timeout=(6, 18))
        else:
            response = session.post(url, data=payload, timeout=(6, 18),
                                    headers={'Referer': index, 'X-Requested-With': 'XMLHttpRequest'})
    except requests.Timeout as exc:
        raise QueryError(f'学校{module}查询超时，请稍后重试', 'UPSTREAM_TIMEOUT') from exc
    except requests.RequestException as exc:
        raise QueryError('暂时无法连接学校，请稍后重试', 'UPSTREAM_NETWORK') from exc
    if (response.status_code in (401, 403, 901) or '/users/sign_in' in response.url
            or '/login_' in response.url or urlsplit(response.url).hostname != 'jw.vpn.czjtu.edu.cn'):
        raise QueryError('学校登录已失效，请重新连接学校', 'AUTH_EXPIRED')
    if response.status_code != 200:
        raise QueryError(f'学校{module}服务返回错误（{response.status_code}）', 'UPSTREAM_HTTP')
    if payload is None:
        page = _Page(response.text)
        if page.login:
            raise QueryError('学校登录已失效，请重新连接学校', 'AUTH_EXPIRED')
        role, expected = ('isXs', 'true') if module == '考试' else ('jsxx', 'xs')
        if not set(required) <= page.ids or page.fields.get(role) != expected:
            if module != '考试':
                raise QueryError('学校未返回个人成绩查询页面', 'GRADES_UNAVAILABLE')
            raise QueryError('学校未开放个人考试查询，请到学校页面确认', 'EXAMS_UNAVAILABLE')
        return page
    if 'json' not in response.headers.get('Content-Type', '').lower():
        if _Page(response.text).login:
            raise QueryError('学校登录已失效，请重新连接学校', 'AUTH_EXPIRED')
        raise QueryError(f'学校没有返回{module}数据，请到学校页面确认后重试')
    try:
        data = response.json()
    except (TypeError, ValueError) as exc:
        raise QueryError(f'学校{module}数据无法读取，请稍后重试') from exc
    if not isinstance(data, dict):
        raise QueryError(f'学校{module}返回格式异常，请稍后重试')
    return data


def _rows(session, url, conditions, deadline, *, index=INDEX_URL, module='考试'):
    rows, seen = [], set()
    expected = None
    for page in range(1, 101):
        payload = {**conditions, '_search': 'false', 'nd': str(int(time.time() * 1000)),
                   'queryModel.currentPage': str(page), 'queryModel.showCount': '100',
                   'queryModel.sortName': '', 'queryModel.sortOrder': 'asc', 'time': '1'}
        data = _request(session, url, deadline, payload) if module == '考试' else _request(session, url, deadline, payload, index=index, module=module)
        try:
            counts = [data[key] for key in ('currentPage', 'totalPage', 'totalResult')]
            if any(isinstance(value, bool) or not str(value).isdigit() for value in counts):
                raise ValueError()
            current, pages, total = map(int, counts)
            items = data['items']
        except (KeyError, TypeError, ValueError) as exc:
            raise QueryError(f'学校{module}分页格式异常，尚未查全') from exc
        if (current != page or not 0 <= pages <= 100 or total < 0 or (total > 0 and pages == 0)
                or not isinstance(items, list) or any(not isinstance(item, dict) for item in items)):
            raise QueryError(f'学校{module}分页格式异常，尚未查全')
        if expected is not None and expected != (pages, total):
            raise QueryError(f'学校{module}列表发生变化，请重新查询')
        expected = (pages, total)
        for item in items:
            fingerprint = json.dumps(item, ensure_ascii=False, sort_keys=True, separators=(',', ':'))
            if fingerprint in seen:
                raise QueryError(f'学校{module}分页出现重复记录，尚未查全')
            seen.add(fingerprint)
            rows.append(item)
        if page >= pages:
            if len(rows) != total:
                raise QueryError(f'学校{module}记录数量不完整，请重新查询')
            return rows
        if not items:
            raise QueryError(f'学校{module}分页缺少记录，尚未查全')
        time.sleep(0.2)
    raise QueryError(f'学校{module}分页超出查询范围，尚未查全')


def fetch_exams(session, config, *, year=None, term=None, include_course_code=False, scheduled_only=False):
    deadline = time.monotonic() + 50
    page = _request(session, INDEX_URL, deadline)
    year = str(year or config['defaults']['xnm'])
    term = str(term or config['defaults']['xqm'])
    conditions = {'xnm': year, 'xqm': term, 'ksmcdmb_id': '', 'kch': '',
                  'kc': '', 'ksrq': '', 'kkbm_id': ''}
    sources = [(QUERY_URL, False)]
    if not scheduled_only and 'wpkskcGrid' in page.ids:
        sources.append((UNARRANGED_URL, True))
    exams = []
    for url, unarranged in sources:
        for row in _rows(session, url, conditions, deadline):
            for key, expected in (('xnm', year), ('xqm', term)):
                if row.get(key) not in (None, '') and str(row[key]) != expected:
                    raise QueryError('学校返回的考试学期不一致，请重新查询')
            if row.get('xh_id') not in (None, ''):
                if str(row['xh_id']) != page.fields.get('xh_id'):
                    raise QueryError('学校返回的考试账号不一致，请重新连接学校', 'AUTH_REQUIRED')
            if row.get('xh') not in (None, '') and str(row['xh']) != str(config.get('account', '')):
                raise QueryError('学校返回的考试账号不一致，请重新连接学校', 'AUTH_REQUIRED')
            name = _text(row.get('kcmc'))
            if not name:
                raise QueryError('学校考试记录缺少课程名称，请重新查询')
            notes = ['尚未安排考试'] if unarranged else []
            for key, label in (('ksbz', '备注'), ('ksfs', '考试方式'), ('khfs', '考核方式')):
                value = _text(row.get(key))
                if value:
                    notes.append(f'{label}：{value}')
            exams.append({'name': name, 'time': _text(row.get('kssj')),
                          'location': _text(row.get('cdmc')),
                          'seat': _text(row.get('zwh')) if page.fields.get('xskszh') == '1' else '',
                          'kind': _text(row.get('ksmc')), 'note': '；'.join(notes),
                          **({'code': _text(row.get('kch'))} if include_course_code else {})})
    term_number = {'3': '1', '12': '2', '16': '3'}.get(term)
    term_label = f'{year}-{int(year) + 1}学年第{term_number}学期' if term_number else f'{year}学年'
    return {'complete': True, 'exams': exams, 'checkedAt': datetime.now(timezone.utc).isoformat(),
            'termLabel': term_label}
