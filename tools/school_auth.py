"""Normal official school form authentication. All secrets remain in RAM."""
import re
import time
from urllib.parse import urljoin, urlparse
import requests
from school_protocol import Page, encrypt_password, BuildingParser


class AuthError(RuntimeError):
    def __init__(self, message, diagnostic=None):
        super().__init__(message)
        self.diagnostic = diagnostic


def authenticate(account, vpn_password, jw_password, progress=lambda _: None):
    session = requests.Session()
    session.headers['User-Agent'] = 'ClassroomEasyView/0.2 (personal use)'
    try:
        progress('正在连接 VPN')
        url = 'https://vpn.czjtu.edu.cn/users/sign_in'
        response = session.get(url, timeout=(6, 18)); response.raise_for_status()
        form = next(f for f in Page(response.text).forms if 'user[login]' in f['fields'])
        action = urljoin(response.url, form['attrs']['action'])
        if urlparse(action).hostname != 'vpn.czjtu.edu.cn': raise AuthError('VPN 登录地址异常')
        payload = {**form['fields'], 'user[login]': account, 'user[password]': vpn_password}
        response = session.post(action, data=payload, timeout=(6, 18), headers={'Origin':'https://vpn.czjtu.edu.cn','Referer':url})
        payload.clear(); response.raise_for_status()
        if any('user[login]' in f['fields'] for f in Page(response.text).forms):
            raise AuthError('VPN 登录未成功，请核对 VPN 账号和密码；如需验证码，请先在学校页面处理')
        progress('VPN 已连接，正在连接教务系统')
        origin = 'https://jw.vpn.czjtu.edu.cn'
        response = session.get(origin+'/xtgl/login_slogin.html', timeout=(6,18)); response.raise_for_status()
        if urlparse(response.url).hostname != 'jw.vpn.czjtu.edu.cn': raise AuthError('VPN 会话不可用，请重新连接')
        form = next(f for f in Page(response.text).forms if 'yhm' in f['fields'] and 'mm' in f['fields'])
        if any(k.lower() in ('yzm','captcha','kaptcha') for k in form['fields']):
            raise AuthError('学校需要验证码，请先在官方页面完成验证')
        key = session.get(origin+'/xtgl/login_getPublicKey.html', params={'time':int(time.time()*1000)}, timeout=(6,18))
        key.raise_for_status(); key = key.json()
        payload = {**form['fields'], 'yhm':account, 'mm':encrypt_password(jw_password,key['modulus'],key['exponent'])}
        action = urljoin(response.url,form['attrs']['action'])
        if urlparse(action).hostname != 'jw.vpn.czjtu.edu.cn': raise AuthError('教务登录地址异常')
        response = session.post(action,data=payload,timeout=(6,18),headers={'Origin':origin,'Referer':response.url})
        payload.clear(); response.raise_for_status()
        if any('yhm' in f['fields'] for f in Page(response.text).forms):
            raise AuthError('教务登录未成功，请核对教务密码（与 VPN 密码不同）')
        progress('教务已连接，正在读取查询条件')
        return session, read_configuration(session)
    except Exception:
        session.close()
        raise


def read_configuration(session):
    origin = 'https://jw.vpn.czjtu.edu.cn'
    response = session.get(origin+'/cdjy/cdjy_cxKxcdlb.html',params={'gnmkdm':'N2155','layout':'default'},timeout=(6,18))
    response.raise_for_status(); source = response.text
    week = re.search(r'var dqzc=.*?parseInt\("(\d+)"\)',source)
    day = re.search(r'var dqxq=.*?parseInt\("(\d+)"\)',source)
    today = re.search(r'ZXRQ=(\d{4}-\d{2}-\d{2})',source)
    end = re.search(r'ZDRQ=(\d{4}-\d{2}-\d{2})',source)
    if not all([week,day,today,end]):
        page = Page(source)
        diagnostic = {'status':response.status_code,'host':urlparse(response.url).hostname,
                      'path':urlparse(response.url).path,
                      'formIds':[f['attrs'].get('id','') for f in page.forms],
                      'loginForm':any('yhm' in f['fields'] or 'user[login]' in f['fields'] for f in page.forms),
                      'queryForm':any(f['attrs'].get('id')=='searchForm' for f in page.forms),
                      'flags':[word for word in ['验证码','其他地方','登录','权限','异常','失败','维护','会话','终端','连接','非法','禁止','超时','上限'] if word in source],
                      'metadataTokens':{name:name in source for name in ['dqzc','dqxq','ZXRQ','ZDRQ']}}
        raise AuthError('学校登录状态需要重新确认，未能读取查询条件', diagnostic)
    fields = next(f['fields'] for f in Page(source).forms if f['attrs'].get('id')=='searchForm')
    base = {k:'' for k in ['cdlb_id','cdejlb_id','qszws','jszws','cdmc','cd_id','cdjylx','sfbhkc']}
    base.update({k:fields[k] for k in ['fwzt','xnm','xqm']}); base.update(xqh_id='1',jyfs='0')
    config = {'connected':True,'schoolDate':today[1],'minDate':today[1],'maxDate':end[1],
              'week':int(week[1]),'weekday':int(day[1]),'buildings':BuildingParser(source).buildings,'defaults':base}
    return config
