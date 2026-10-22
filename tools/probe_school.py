"""Interactive, memory-only session probe. Never writes credentials or cookies."""
from getpass import getpass
from html.parser import HTMLParser
from urllib.parse import urljoin, urlparse
import importlib
import re
import requests


class Page(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.forms = []
        self.scripts = []
        self.links = []
        self.current = None
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'form':
            self.current = {'attrs': a, 'fields': {}}
            self.forms.append(self.current)
        elif tag == 'input' and self.current is not None and a.get('name'):
            self.current['fields'][a['name']] = a.get('value', '')
        elif tag == 'script' and a.get('src'):
            self.scripts.append(a['src'])
        elif tag == 'a' and a.get('href'):
            self.links.append(a['href'])

    def handle_endtag(self, tag):
        if tag == 'form':
            self.current = None


def main():
    session = requests.Session()
    session.headers['User-Agent'] = 'ClassroomEasyView/0.1 (personal integration probe)'
    url = 'https://vpn.czjtu.edu.cn/users/sign_in'
    response = session.get(url, timeout=25)
    response.raise_for_status()
    page = Page(response.text)
    form = next(f for f in page.forms if 'user[login]' in f['fields'])
    payload = form['fields'].copy()
    payload['user[login]'] = getpass('VPN account (hidden): ')
    payload['user[password]'] = getpass('VPN password (hidden): ')
    action = urljoin(response.url, form['attrs']['action'])
    if urlparse(action).hostname != 'vpn.czjtu.edu.cn':
        raise RuntimeError('Unexpected VPN form destination')
    response = session.post(action, data=payload, timeout=25,
                            headers={'Referer': url, 'Origin': 'https://vpn.czjtu.edu.cn'})
    payload.clear()
    response.raise_for_status()
    home = Page(response.text)
    if any('user[login]' in f['fields'] for f in home.forms):
        raise RuntimeError('VPN login did not succeed; no retry performed')
    print('VPN_LOGIN_OK', flush=True)
    response = session.get('https://jw.vpn.czjtu.edu.cn/xtgl/login_slogin.html', timeout=30)
    response.raise_for_status()
    if urlparse(response.url).hostname != 'jw.vpn.czjtu.edu.cn':
        raise RuntimeError('JW request redirected away from the expected host')
    page = Page(response.text)
    for f in page.forms:
        print('JW_FORM', {'action': f['attrs'].get('action'),
                          'method': f['attrs'].get('method'),
                          'fields': list(f['fields'])}, flush=True)
    for path in page.scripts:
        if re.search(r'login|rsa|base64', path, re.I):
            source_url = urljoin(response.url, path)
            print('LOGIN_SCRIPT', source_url, flush=True)
            source = session.get(source_url, timeout=25)
            source.raise_for_status()
            if 'login' in path.lower():
                for line in source.text.splitlines():
                    if re.search(r'publickey|modulus|exponent|encrypt|csrf|slogin|jQuery.ajax|url\s*:', line, re.I):
                        print(line[:500], flush=True)
    print('STAGE1_READY: waiting for continuation', flush=True)
    if input().strip() != 'continue':
        return
    importlib.import_module('probe_school_stage2').run(session, response, Page)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        # Avoid tracebacks containing request payloads or session state.
        print('PROBE_STOPPED', type(exc).__name__, str(exc)[:180], flush=True)
