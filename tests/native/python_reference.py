"""Run unchanged Python adapters against fictional responses; no network allowed."""
import json
import sys
from pathlib import Path
from urllib.parse import urlencode, urljoin, urlsplit, parse_qsl
from unittest.mock import patch
import requests

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools'))
import school_auth
import school_protocol
import classroom_client
import timetable_client
import exams_client

def normalized_url(url):
    u = urlsplit(url)
    return u.scheme + '://' + u.netloc + u.path + ('?' + urlencode(sorted((k,v) for k,v in parse_qsl(u.query) if k != 'time')) if any(k != 'time' for k,v in parse_qsl(u.query)) else '')

class Response:
    def __init__(self, raw, url):
        self.status_code = raw.get('status', 200)
        self.url = url
        self.headers = {'Content-Type': raw.get('mime', 'text/html')}
        self.text = raw.get('text', json.dumps(raw.get('data'), ensure_ascii=False))
    def json(self): return json.loads(self.text)
    def raise_for_status(self):
        if self.status_code >= 400: raise requests.HTTPError('synthetic HTTP error')

class Session:
    def __init__(self, responses): self.responses=list(responses); self.headers={}; self.calls=[]; self.closed=False
    def close(self): self.closed=True
    def request(self, method, url, data=None, params=None, **kwargs):
        if params: url += '?' + urlencode(params)
        for _ in range(11):
            payload = dict(data) if data is not None else None
            if payload is not None:
                payload.pop('nd', None)
                if 'mm' in payload: payload['mm'] = '<rsa-ciphertext>'
            self.calls.append({'method':method,'url':normalized_url(url),'data':payload})
            if not self.responses: raise AssertionError('Missing fictional response')
            raw=self.responses.pop(0)
            if 'expectedPath' in raw: assert urlsplit(url).path==raw['expectedPath'], url
            response=Response(raw, raw.get('url',url))
            if response.status_code not in (301,302,303,307,308): return response
            url=urljoin(url,raw['location'])
            if response.status_code==303 or (method=='POST' and response.status_code in (301,302)): method='GET'; data=None
        raise AssertionError('Fictional redirect loop')
    def get(self,url,**kwargs): return self.request('GET',url,**kwargs)
    def post(self,url,**kwargs): return self.request('POST',url,**kwargs)

def run(case):
    session=Session(case.get('responses',[])); progress=[]
    try:
        op=case['operation']
        with patch.object(school_auth.requests,'Session',return_value=session), patch.object(classroom_client.time,'sleep'):
            if op=='auth': value=school_auth.authenticate('synthetic-account','synthetic-vpn','synthetic-jw',progress.append)[1]
            elif op=='configuration': value=school_auth.read_configuration(session)
            elif op=='rooms': value=classroom_client.fetch_all(session,case.get('conditions',{}),page_size=case.get('pageSize',15))
            elif op=='timetable': value=timetable_client.fetch_timetable(session,case['config'])
            elif op=='exams': value=exams_client.fetch_exams(session,case['config'])
            elif op=='weeks': value=timetable_client.parse_weeks(case['value'])
            elif op=='rsa':
                with patch.object(school_protocol.secrets,'randbelow',return_value=6): value=school_protocol.encrypt_password(case['value'],case['modulus'],case['exponent'])
            else: raise AssertionError(op)
        if isinstance(value,dict): value.pop('checkedAt',None)
        result={'value':value}
    except school_auth.AuthError as e: result={'error':str(e),'code':'AUTH_REQUIRED','diagnostic':e.diagnostic}
    except classroom_client.QueryError as e: result={'error':str(e),'code':e.code}
    result.update(calls=session.calls,progress=progress)
    return result

if __name__=='__main__':
    cases=json.loads(sys.stdin.read())
    print(json.dumps([run(case) for case in cases],ensure_ascii=False))
