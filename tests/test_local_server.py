"""Regression checks for the preview timeout, cancellation and auth recovery."""
import sys
import threading
import time
import unittest
from pathlib import Path
import requests
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools'))
from classroom_client import QueryError
from local_server import App, make_server

CONFIG={'connected':True,'schoolDate':'2026-10-21','minDate':'2026-10-21','maxDate':'2027-01-24',
        'week':7,'weekday':3,'buildings':[{'value':'11','text':'知行楼'}],'defaults':{'xnm':'2026','xqm':'3'}}


class PreviewTests(unittest.TestCase):
    def setUp(self):
        self.entered=threading.Event();self.release=threading.Event();self.calls=0
        def fetcher(session,conditions,**options):
            self.calls+=1;options['on_page'](1,None);self.entered.set();self.release.wait(3)
            return {'rooms':[{'code':'1','name':'C301'}],'total':1,'pages':1,'complete':True}
        self.app=App(session=object(),config=CONFIG.copy(),fetcher=fetcher)
        self.server=make_server(self.app,('127.0.0.1',0))
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True);self.thread.start()
        self.url=f'http://127.0.0.1:{self.server.server_port}'
        self.http=requests.Session();self.http.trust_env=False
        self.http.headers['Origin']=self.url

    def tearDown(self):
        self.release.set();self.app.close();self.server.shutdown();self.server.server_close();self.http.close()

    def post(self,path,body): return self.http.post(self.url+path,json=body,timeout=1)
    def get(self,path): return self.http.get(self.url+path,timeout=1).json()
    def start(self): return self.post('/api/jobs',{'date':'2026-10-21','building':'11'}).json()['id']
    def wait_done(self,job):
        deadline=time.monotonic()+2
        while time.monotonic()<deadline:
            state=self.get('/api/jobs/'+job)
            if state['status'] not in ('running','queued'): return state
            time.sleep(.01)
        self.fail('Job never completed')

    def test_slow_school_does_not_block_health_and_cancel_cannot_publish_results(self):
        job=self.start();self.assertTrue(self.entered.wait(1))
        started=time.monotonic();self.assertTrue(self.get('/api/health')['ok'])
        self.assertLess(time.monotonic()-started,.5)
        self.assertTrue(self.get('/api/config')['connected'])
        self.post('/api/jobs/'+job+'/cancel',{});self.release.set()
        state=self.wait_done(job);self.assertEqual(state['status'],'cancelled')
        self.assertEqual(state['periods'],{});self.assertIsNone(state['completedAt'])

    def test_duplicate_tabs_share_one_running_query(self):
        job=self.start();self.assertTrue(self.entered.wait(1));self.assertEqual(self.start(),job)
        self.release.set();state=self.wait_done(job)
        self.assertEqual(state['status'],'complete');self.assertEqual(len(state['periods']),12)
        self.assertEqual(self.calls,12)

    def test_expired_auth_is_specific_and_server_stays_available(self):
        def expired(*args,**kwargs): raise QueryError('登录已失效，请重新连接','AUTH_EXPIRED')
        self.app.fetcher=expired
        state=self.wait_done(self.start());self.assertEqual(state['error']['code'],'AUTH_EXPIRED')
        self.assertFalse(self.get('/api/config')['connected']);self.assertTrue(self.get('/api/health')['ok'])

    def test_connection_runs_outside_http_handler_and_discards_credentials(self):
        received=[]
        def authenticate(*args,progress):
            received.append(True);progress('测试连接');return object(),CONFIG.copy()
        self.app.authenticator=authenticate
        response=self.post('/api/connect',{'account':'test','vpnPassword':'test-vpn','jwPassword':'test-jw'})
        self.assertEqual(response.status_code,202)
        limit=time.monotonic()+1
        while self.get('/api/config')['connection']['state']!='ready' and time.monotonic()<limit: time.sleep(.01)
        value=self.get('/api/config');self.assertTrue(value['connected']);self.assertTrue(received)
        self.assertNotIn('test-vpn',str(value));self.assertNotIn('test-jw',str(value))


if __name__=='__main__':unittest.main()
