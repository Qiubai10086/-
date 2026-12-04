"""Read the student's own N305005 result grid, using its actual score fields."""
from datetime import date, datetime, timezone
import math
import re
import time

from exams_client import _request, _rows, _text, fetch_exams
from classroom_client import ORIGIN, QueryError

INDEX = ORIGIN + '/cjcx/cjcx_cxDgXscj.html?gnmkdm=N305005&layout=default'
QUERY = ORIGIN + '/cjcx/cjcx_cxXsgrcj.html?doType=query&gnmkdm=N305005'
TERMS = {'3': '1', '12': '2', '16': '3'}
VOID_MARKS = {'是', '1', '作废', '已作废'}


def _number(value):
    text = _text(value)
    if not re.fullmatch(r'[0-9]+(?:\.[0-9]+)?', text):
        return None
    result = float(text)
    return result if math.isfinite(result) else None


def grade_entry_time(value):
    text = _text(value)
    match = re.fullmatch(r'([0-9]{4})[-/]([0-9]{1,2})[-/]([0-9]{1,2})(?:[ T]([01]?[0-9]|2[0-3]):([0-5][0-9])(?::[0-5][0-9](?:\.[0-9]+)?)?)?', text)
    if not match:
        return None
    try:
        day = date(*map(int, match.groups()[:3])).isoformat()
    except ValueError:
        return None
    return f'{day} {int(match[4]):02d}:{match[5]}' if match[4] is not None else day


def grade_row(row):
    if _text(row.get('cjsfzf')) in VOID_MARKS:
        return None
    name, score = _text(row.get('kcmc')), _text(row.get('cj'))
    if not name:
        raise QueryError('学校成绩记录缺少课程名称，请重新查询', 'GRADES_UNAVAILABLE')
    canonical = _number(row.get('bfzcj'))
    displayed = _number(score)
    failed = bool(score) and (canonical < 60 if canonical is not None else
                              displayed < 60 if displayed is not None else score == '不及格')
    entered_at = (grade_entry_time(row.get('cjbdsj')) or grade_entry_time(row.get('tjsj'))) if score else None
    return {'name': name, 'code': _text(row.get('kch') or row.get('kch_id')), 'type': _text(row.get('kcxzmc')),
            'credits': _number(row.get('xf')), 'score': score or None, 'failed': failed,
            **({'enteredAt': entered_at} if entered_at else {})}


def fetch_grades(session, config):
    deadline = time.monotonic() + 50
    _request(session, INDEX, deadline, index=INDEX, module='成绩', required=('tabGrid', 'xnm', 'xqm'))
    year, term = (str(config['defaults'][k]) for k in ('xnm', 'xqm'))
    by_term = {(year, term): []}
    voided = {}
    for row in _rows(session, QUERY, {'xnm': '', 'xqm': '', 'kcbj': ''}, deadline, index=INDEX, module='成绩'):
        row_year, row_term = (_text(row.get(k)) for k in ('xnm', 'xqm'))
        if not row_year.isdecimal() or len(row_year) != 4 or row_term not in TERMS:
            raise QueryError('学校成绩记录学期无效，请重新查询', 'GRADES_UNAVAILABLE')
        if row.get('xh') not in (None, '') and str(row['xh']) != str(config.get('account', '')):
            raise QueryError('学校返回的成绩账号不一致，请重新连接学校', 'AUTH_REQUIRED')
        parsed = grade_row(row)
        key = (row_year, row_term)
        rows = by_term.setdefault(key, [])
        if parsed:
            rows.append(parsed)
        else:
            name, code = _text(row.get('kcmc')), _text(row.get('kch') or row.get('kch_id'))
            if name or code:
                voided.setdefault(key, []).append({'name': name, 'code': code})
    return {'complete': True, 'checkedAt': datetime.now(timezone.utc).isoformat(),
            'terms': [{'year': y, 'term': t, 'label': f'{y}-{int(y)+1}学年第{TERMS[t]}学期', 'rows': rows,
                       **({'voidedCourses': voided[(y, t)]} if (y, t) in voided else {})}
                      for (y, t), rows in sorted(by_term.items(), reverse=True)]}


def fetch_makeup_exams(session, config, terms):
    return {'complete': True, 'terms': [
        {'year': year, 'term': term, **fetch_exams(session, config, year=year, term=term,
                                                 include_course_code=True, scheduled_only=True)}
        for year, term in terms],
        'checkedAt': datetime.now(timezone.utc).isoformat()}


def makeup_terms(config, direction):
    year, term = (str(config['defaults'][key]) for key in ('xnm', 'xqm'))
    if term not in ('3', '12') or direction not in ('previous', 'next'):
        raise QueryError('补考学期无效', 'INVALID_REQUEST')
    if direction == 'previous':
        other = (str(int(year) - 1), '12') if term == '3' else (year, '3')
        return [other, (year, term)]
    other = (str(int(year) + 1), '3') if term == '12' else (year, '12')
    return [(year, term), other]
