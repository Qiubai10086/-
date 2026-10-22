"""Only reads classroom availability; records non-secret request/response evidence."""
import importlib
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin


def run(session, page_response, fields):
    origin = 'https://jw.vpn.czjtu.edu.cn'
    source = session.get(origin + '/js/plugins/jqGrid4.6/jquery.jqgrid.settings.js?ver=29875186', timeout=25)
    source.raise_for_status()
    lines = source.text.splitlines()
    for i, line in enumerate(lines):
        if any(word in line for word in ['prmNames', 'currentPage', 'showCount', 'jsonReader', 'items', 'totalPage', 'totalResult', 'mtype']):
            print('GRID_CONTRACT', f'{i+1}: {line[:600]}', flush=True)
    week = re.search(r'var dqzc=.*?parseInt\("(\d+)"\)', page_response.text)
    day = re.search(r'var dqxq=.*?parseInt\("(\d+)"\)', page_response.text)
    date = re.search(r'ZXRQ=(\d{4}-\d{2}-\d{2})', page_response.text)
    if not all([week, day, date]):
        raise RuntimeError('School current-date metadata could not be read')
    week, day, date = int(week[1]), int(day[1]), date[1]
    base = {key: '' for key in ['cdlb_id', 'cdejlb_id', 'qszws', 'jszws', 'cdmc', 'cd_id',
                               'cdjylx', 'zysx', 'sflb', 'hbsl', 'bbsl', 'sfyzz', 'sfjtjs',
                               'tjsl', 'tymbsl', 'yczb', 'zws', 'sfbhkc', 'kszws1']}
    base.update(fwzt=fields['fwzt'], xnm=fields['xnm'], xqm=fields['xqm'],
                xqh_id='1', lh='11', jyfs='0', zcd=str(2 ** (week - 1)), xqj=str(day), jcd='1')
    data = dict(base)
    data.update({'_search': 'false', 'nd': str(int(time.time() * 1000)),
                 'queryModel.showCount': '15', 'queryModel.currentPage': '1',
                 'queryModel.sortName': 'cdbh', 'queryModel.sortOrder': 'asc', 'time': '1'})
    response = session.post(origin + '/cdjy/cdjy_cxKxcdlb.html?doType=query&gnmkdm=N2155',
                            data=data, timeout=30,
                            headers={'Referer': page_response.url, 'X-Requested-With': 'XMLHttpRequest'})
    response.raise_for_status()
    content = response.json()
    if not isinstance(content, dict) or not isinstance(content.get('items'), list):
        raise RuntimeError('Classroom response does not contain an items list')
    print('QUERY_HTTP_OK', response.status_code, response.headers.get('Content-Type'), flush=True)
    print('RESPONSE_KEYS', list(content), flush=True)
    print('PAGINATION', json.dumps({k: v for k, v in content.items()
                                   if not isinstance(v, (dict, list))}), flush=True)
    print('ITEM_KEYS', list(content['items'][0]) if content['items'] else [], flush=True)
    print('ROOM_SAMPLE', json.dumps([{k: row.get(k) for k in ['cdbh', 'cdmc', 'lh', 'xqmc', 'zws']}
                                     for row in content['items'][:3]], ensure_ascii=False), flush=True)
    evidence = {'observedAt': datetime.now(timezone.utc).isoformat(), 'schoolDate': date,
                'schoolWeek': week, 'schoolWeekday': day, 'request': {'method': 'POST',
                'url': origin + '/cdjy/cdjy_cxKxcdlb.html?doType=query&gnmkdm=N2155', 'form': data},
                'response': {'keys': list(content), 'pagination': {k: v for k, v in content.items()
                    if not isinstance(v, (dict, list))}, 'itemKeys': list(content['items'][0]) if content['items'] else [],
                    'rooms': [{k: row.get(k) for k in ['cdbh', 'cdmc', 'lh', 'xqmc', 'zws']} for row in content['items']]}}
    folder = Path(__file__).resolve().parents[1] / 'docs' / 'evidence'
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'first-query.json').write_text(json.dumps(evidence, ensure_ascii=False, indent=2), encoding='utf-8')
    print('STAGE3_READY: waiting for pagination continuation', flush=True)
    if input().strip() == 'continue':
        importlib.import_module('probe_school_stage4').run(session, page_response, base, evidence)
