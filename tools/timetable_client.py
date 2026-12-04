"""Read the signed-in student's timetable using the school's own query contract.

The main request and fields come from the school's xskbcx.js (2026-10-25).
Lab grids use the already verified school-wide jqGrid pagination contract.
Only display fields are returned; student identifiers and raw responses are not.
"""
import re
import time
from datetime import datetime, timezone
from html.parser import HTMLParser
from urllib.parse import urlsplit

import requests

from classroom_client import ORIGIN, QueryError


INDEX_URL = ORIGIN + '/kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N253508&layout=default'
QUERY_URL = ORIGIN + '/kbcx/xskbcx_cxXsgrkb.html?gnmkdm=N253508'
LAB_QUERIES = (
    ('sycjlrtabGrid', '/xssygl/sykbcx_cxSykbcxxsIndex.html?doType=query&gnmkdm=N253508',
     '实验课程', 'xmz_id', ('kcmc', 'xmmc', 'syfzmc', 'sksjdd', 'jsxm', 'dycdxq')),
    ('kfxsycjlrtabGrid', '/jssygl/sykbcx_cxKfxSykbcxIndex.html?doType=query&gnmkdm=N253508',
     '开放性实验课程', 'id', ('xmmc', 'sysmc', 'cdmc', 'kfsjdd', 'skxx', 'jsxm')),
)


class _Page(HTMLParser):
    def __init__(self, source):
        super().__init__(convert_charrefs=True)
        self.fields = {}
        self.ids = set()
        self.login = False
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get('id'):
            self.ids.add(attrs['id'])
        if tag == 'input':
            name = attrs.get('id') or attrs.get('name')
            if name in ('xsdm', 'sfxyyzm', 'xskbcxsfklsx', 'kbddsfxsxq', 'kbsfxslh'):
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
        raise QueryError('学校课表字段格式异常，请稍后重新查询')
    return ' '.join(''.join(_Text(str(value)).parts).split())


def parse_weeks(value):
    """Return explicit weeks, or None when the school's notation is unknown."""
    if not isinstance(value, str) or not value.strip():
        return None
    value = re.sub(r'\s+', '', value).translate(str.maketrans('（）、，－—–～~', '(),,-----'))
    weeks = set()
    for part in value.split(','):
        match = re.fullmatch(r'第?(\d+)(?:-(\d+))?(?:周)?(?:\(([单双])(?:周)?\)|([单双])周?)?', part)
        if not match:
            return None
        start = int(match[1])
        end = int(match[2] or match[1])
        if not 1 <= start <= end <= 60:
            return None
        parity = match[3] or match[4]
        weeks.update(n for n in range(start, end + 1)
                     if parity is None or n % 2 == (1 if parity == '单' else 0))
    return sorted(weeks) if weeks else None


def _periods(value):
    # jcor, not jcs, supplies the grid's start/end period in school xskbcx.js.
    if not isinstance(value, str):
        return None
    match = re.fullmatch(r'\s*(\d+)(?:\s*-\s*(\d+))?\s*', value)
    if not match:
        return None
    start, end = int(match[1]), int(match[2] or match[1])
    return list(range(start, end + 1)) if 1 <= start <= end <= 12 else None


def _flag(value):
    if value in (True, 1, '1', 'true'):
        return True
    if value in (False, 0, '0', 'false'):
        return False
    return None


def _request(session, method, url, payload=None, *, deadline):
    if time.monotonic() >= deadline:
        raise QueryError('本次课表查询超时，尚未查全，请稍后重试', 'UPSTREAM_TIMEOUT')
    try:
        if method == 'GET':
            response = session.get(url, timeout=(6, 18))
        else:
            response = session.post(url, data=payload, timeout=(6, 18),
                                    headers={'Referer': INDEX_URL, 'X-Requested-With': 'XMLHttpRequest'})
    except requests.Timeout as exc:
        raise QueryError('学校课表查询超时，请稍后重试', 'UPSTREAM_TIMEOUT') from exc
    except requests.RequestException as exc:
        raise QueryError('暂时无法连接学校，请稍后重试', 'UPSTREAM_NETWORK') from exc
    if (response.status_code in (401, 403, 901) or '/users/sign_in' in response.url
            or '/login_' in response.url or urlsplit(response.url).hostname != 'jw.vpn.czjtu.edu.cn'):
        raise QueryError('学校登录已失效，请重新连接学校', 'AUTH_EXPIRED')
    if response.status_code != 200:
        raise QueryError(f'学校课表服务返回错误（{response.status_code}）', 'UPSTREAM_HTTP')
    if method == 'GET':
        page = _Page(response.text)
        if page.login:
            raise QueryError('学校登录已失效，请重新连接学校', 'AUTH_EXPIRED')
        if 'ajaxForm' not in page.ids or 'search_go' not in page.ids:
            raise QueryError('学校未返回个人课表页面，请重新连接学校后重试', 'AUTH_REQUIRED')
        if page.fields.get('sfxyyzm') == '1':
            raise QueryError('学校课表查询需要验证码，请到学校页面完成验证', 'CAPTCHA_REQUIRED')
        return page
    if 'json' not in response.headers.get('Content-Type', '').lower():
        if _Page(response.text).login:
            raise QueryError('学校登录已失效，请重新连接学校', 'AUTH_EXPIRED')
        raise QueryError('学校没有返回课表数据，请到学校页面确认后重试')
    try:
        data = response.json()
    except (TypeError, ValueError) as exc:
        raise QueryError('学校课表数据无法读取，请稍后重试') from exc
    if not isinstance(data, dict):
        raise QueryError('学校课表返回格式异常，请稍后重试')
    return data


def _rows(data, name):
    value = data.get(name, [])
    if value is None:
        return []
    if not isinstance(value, list) or any(not isinstance(row, dict) for row in value):
        raise QueryError('学校课表列表格式异常，请稍后重试')
    return value


def _lab_rows(session, url, payload, identity, *, deadline):
    rows, seen, expected = [], set(), None
    for page in range(1, 101):
        data = _request(session, 'POST', ORIGIN + url,
                        {**payload, '_search': 'false', 'queryModel.currentPage': str(page),
                         'queryModel.showCount': '100'}, deadline=deadline)
        try:
            current, pages, total = (int(data[key]) for key in ('currentPage', 'totalPage', 'totalResult'))
            items = data['items']
        except (KeyError, TypeError, ValueError) as exc:
            raise QueryError('学校实验课分页格式异常，未能查全') from exc
        if (current != page or not isinstance(items, list) or not 0 <= pages <= 100
                or total < 0 or (total > 0 and pages == 0)):
            raise QueryError('学校实验课分页异常，未能查全')
        if expected is None:
            expected = (pages, total)
        elif expected != (pages, total):
            raise QueryError('学校实验课结果在查询期间发生变化，请刷新')
        for item in items:
            if not isinstance(item, dict):
                raise QueryError('学校实验课记录格式异常，未能查全')
            key = _text(item.get(identity))
            if key and key in seen:
                raise QueryError('学校实验课分页有重复记录，未能查全')
            if key:
                seen.add(key)
            rows.append(item)
        if page >= pages:
            if len(rows) != total or (total == 0 and pages not in (0, 1)):
                raise QueryError('学校实验课数量不一致，未能查全')
            return rows
        if not items:
            raise QueryError('学校实验课分页缺少记录，未能查全')
        time.sleep(0.2)
    raise QueryError('学校实验课超过查询页数上限，未能查全')


def grade_courses(data):
    # The timetable's untimed practice/teaching sections can contain real enrolments.
    result = []
    for key in ('kbList', 'sjkList', 'jxhjkcList'):
        for row in _rows(data, key):
            if (_text(row.get('khfsmc')) in ('无考核', '不考核', '无需考核') or
                    _text(row.get('cjsfzf')) in ('是', '1', '作废', '已作废')):
                continue
            name = _text(row.get('kcmc'))
            code = _text(row.get('kch') or row.get('kch_id'))
            if not (name or code):
                return None
            result.append({'name': name, 'code': code})
    return result or None


def fetch_timetable(session, config, on_profile=None):
    deadline = time.monotonic() + 50
    page = _request(session, 'GET', INDEX_URL, deadline=deadline)
    payload = {'xnm': str(config['defaults']['xnm']), 'xqm': str(config['defaults']['xqm']),
               'kzlx': 'ck', 'xsdm': page.fields.get('xsdm', '')}
    data = _request(session, 'POST', QUERY_URL, payload, deadline=deadline)
    if not isinstance(data.get('xsxx'), dict) or not data['xsxx']:
        raise QueryError('学校未返回本学期学生信息，暂时不能查询课程表', 'TIMETABLE_UNAVAILABLE')
    student = data['xsxx']
    if config.get('account') and student.get('XH') and str(config['account']).strip() != str(student['XH']).strip():
        raise QueryError('学校返回的账号与当前登录账号不一致，请重新连接学校', 'AUTH_REQUIRED')
    for key, requested in (('XNM', payload['xnm']), ('XQM', payload['xqm'])):
        if student.get(key) and str(student[key]) != requested:
            raise QueryError('学校返回的课表学期与查询学期不一致，请重新查询')
    if _flag(data.get('xnxqsfkz')) is True:
        raise QueryError('学校当前不允许查看本学期课表', 'TIMETABLE_UNAVAILABLE')
    for flag, message in (('xkkg', '学校尚未开放本学期课表'), ('jfckbkg', '学校暂未允许查询课表，请到教务系统确认')):
        state = _flag(data.get(flag))
        if state is None:
            raise QueryError('学校课表查询状态不完整，请稍后重试')
        if not state:
            raise QueryError(message, 'TIMETABLE_UNAVAILABLE')
    courses = []
    for row in _rows(data, 'kbList'):
        name = _text(row.get('kcmc'))
        if not name:
            raise QueryError('学校课表缺少课程名称，未能完整读取')
        weekday = row.get('xqj')
        if isinstance(weekday, str) and re.fullmatch(r'[1-7]', weekday):
            weekday = int(weekday)
        if type(weekday) is not int or not 1 <= weekday <= 7:
            weekday = None
        week_text = _text(row.get('zcd'))
        location = []
        if page.fields.get('kbddsfxsxq') == '1':
            location.append(_text(row.get('xqmc')))
        if page.fields.get('kbsfxslh') == '1':
            location.append(_text(row.get('lh')))
        location.append(_text(row.get('cdmc')))
        courses.append({'name': name, 'teacher': _text(row.get('xm')),
                        'location': ' '.join(part for part in location if part),
                        'weekday': weekday, 'periods': _periods(row.get('jcor')),
                        'weeks': parse_weeks(week_text), 'weekText': week_text,
                        'periodText': _text(row.get('jc') or row.get('jcs')),
                        'adjusted': _flag(row.get('jxbsftkbj')) is True,
                        'tentative': page.fields.get('xskbcxsfklsx') == '1' and _flag(row.get('sxbj')) is not True})
    extra = []
    for row in _rows(data, 'sjkList'):
        practice = _flag(row.get('sfsjk')) is True
        text = _text(row.get('sjkcgs' if practice else 'qtkcgs'))
        if not text:
            raise QueryError('学校实践或其它课程信息不完整，未能完整读取')
        extra.append({'kind': '实践课程' if practice else '其它课程', 'text': text})
    for row in _rows(data, 'jxhjkcList'):
        text = _text(row.get('jxhjkcgs'))
        if not text:
            raise QueryError('学校教学环节信息不完整，未能完整读取')
        extra.append({'kind': '教学环节', 'text': text})
    for grid_id, url, kind, identity, fields in LAB_QUERIES:
        if grid_id not in page.ids:
            continue
        for row in _lab_rows(session, url, payload, identity, deadline=deadline):
            values = [_text(row.get(field)) for field in fields]
            text = ' · '.join(value for value in values if value)
            if not text:
                raise QueryError('学校实验课程内容为空，未能完整读取')
            extra.append({'kind': kind, 'text': text})
    year, term = _text(student.get('XNMC')), _text(student.get('XQMMC'))
    term_label = f'{year}学年第{term}学期' if year and term else '本学期'
    # The account sidebar may opt in to this browser's verified name. The shared
    # normalized timetable continues to exclude student details by default.
    if on_profile and config.get('account') and student.get('XH') and str(config['account']).strip() == str(student['XH']).strip():
        name = _text(student.get('XM'))
        if name:
            on_profile({'name': name})
    enrolled = grade_courses(data) if all(str(student.get(k, '')) == payload[term_key]
                                          for k, term_key in (('XNM', 'xnm'), ('XQM', 'xqm'))) else None
    return {'courses': courses, 'extraCourses': extra, 'complete': True,
            'checkedAt': datetime.now(timezone.utc).isoformat(), 'termLabel': term_label,
            **({'gradeCourses': enrolled} if enrolled else {})}
