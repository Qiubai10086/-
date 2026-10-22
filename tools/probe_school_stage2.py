"""Normal JW form login using its published RSA public key; no persistent secrets."""
import base64
import importlib
import json
import secrets
import time
from getpass import getpass
from urllib.parse import urljoin, urlparse


def encrypt_password(password, modulus, exponent):
    n = int.from_bytes(base64.b64decode(modulus), 'big')
    e = int.from_bytes(base64.b64decode(exponent), 'big')
    width = (n.bit_length() + 7) // 8
    message = password.encode('utf-8')
    padding_length = width - len(message) - 3
    if padding_length < 8:
        raise ValueError('Password exceeds RSA input length')
    padding = bytes(secrets.randbelow(255) + 1 for _ in range(padding_length))
    encoded = b'\x00\x02' + padding + b'\x00' + message
    encrypted = pow(int.from_bytes(encoded, 'big'), e, n)
    return base64.b64encode(encrypted.to_bytes(width, 'big')).decode('ascii')


def run(session, login_response, parser):
    origin = 'https://jw.vpn.czjtu.edu.cn'
    page = parser(login_response.text)
    form = next(f for f in page.forms if 'yhm' in f['fields'] and 'mm' in f['fields'])
    payload = form['fields'].copy()
    payload['yhm'] = getpass('JW account (hidden): ')
    password = getpass('JW password (hidden): ')
    key = session.get(origin + '/xtgl/login_getPublicKey.html',
                      params={'time': int(time.time() * 1000)}, timeout=25)
    key.raise_for_status()
    key = key.json()
    payload['mm'] = encrypt_password(password, key['modulus'], key['exponent'])
    del password
    action = urljoin(login_response.url, form['attrs']['action'])
    if urlparse(action).hostname != 'jw.vpn.czjtu.edu.cn':
        raise RuntimeError('Unexpected JW form destination')
    response = session.post(action, data=payload, timeout=30,
                            headers={'Referer': login_response.url, 'Origin': origin})
    payload.clear()
    response.raise_for_status()
    if any('yhm' in f['fields'] for f in parser(response.text).forms):
        raise RuntimeError('JW login did not succeed; no retry performed')
    print('JW_LOGIN_OK', flush=True)
    response = session.get(origin + '/cdjy/cdjy_cxKxcdlb.html',
                           params={'gnmkdm': 'N2155', 'layout': 'default'}, timeout=30)
    response.raise_for_status()
    if 'selectTR_JC' not in response.text or 'searchForm' not in response.text:
        raise RuntimeError('Expected classroom form not present')
    print('CLASSROOM_PAGE_OK', flush=True)
    page = parser(response.text)
    fields = next(f['fields'] for f in page.forms if f['attrs'].get('id') == 'searchForm')
    allowed = ['fwzt', 'xnm', 'xqm', 'cdjylx', 'qszws', 'jszws', 'cdmc']
    print('QUERY_DEFAULTS', json.dumps({k: fields.get(k) for k in allowed}), flush=True)
    for path in page.scripts:
        if '/pkgl/cdjy/' in path:
            source = session.get(urljoin(response.url, path), timeout=25)
            source.raise_for_status()
            print('QUERY_SCRIPT', path, flush=True)
            lines = source.text.splitlines()
            for i, line in enumerate(lines):
                if any(word in line for word in ['Grid', 'url', 'jsonReader', 'currentPage', 'showCount', 'records', 'total', 'items', 'rowNum', 'datatype', 'mtype', 'prmNames']):
                    print(f'{i + 1}: {line[:800]}', flush=True)
    print('STAGE2_READY: waiting for query continuation', flush=True)
    if input().strip() == 'continue':
        importlib.import_module('probe_school_stage3').run(session, response, fields)
