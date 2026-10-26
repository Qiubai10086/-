"""Responsive loopback app with cancellable query jobs and in-memory login."""
import copy
import json
import secrets
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse
import requests
from classroom_client import fetch_all, QueryCancelled, QueryError
from school_auth import authenticate, AuthError


class App:
    def __init__(self, *, session=None, config=None, fetcher=fetch_all, authenticator=authenticate):
        self.lock = threading.RLock()
        self.session = session
        self.config = config or {'connected':False}
        self.connection = {'state':'ready' if session else 'disconnected','message':'已连接学校' if session else '请先连接学校'}
        self.fetcher = fetcher
        self.authenticator = authenticator
        self.jobs = {}
        self.active = None
        self.worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix='school-query')

    def configuration(self):
        with self.lock:
            return copy.deepcopy({**self.config,'connection':self.connection})

    def connect(self, body):
        with self.lock:
            if self.connection['state']=='connecting': raise ValueError('正在连接学校，请稍候')
            values = [body.get(k) for k in ('account','vpnPassword','jwPassword')]
            if any(not isinstance(v,str) or not v or len(v)>200 for v in values): raise ValueError('请填写完整的学校账号、VPN 密码和教务密码')
            self.cancel_active()
            self.connection = {'state':'connecting','message':'正在连接 VPN'}
            self.config['connected']=False
        def progress(message):
            with self.lock: self.connection['message']=message
        def login():
            try:
                session, config = self.authenticator(*values,progress=progress)
                with self.lock:
                    self.session=session; self.config=config
                    self.connection={'state':'ready','message':'已连接学校，可以查询'}
            except AuthError as exc:
                with self.lock: self.connection={'state':'failed','message':str(exc)}
            except requests.Timeout:
                with self.lock: self.connection={'state':'failed','message':'连接学校超时，请检查网络后重试'}
            except Exception:
                with self.lock: self.connection={'state':'failed','message':'学校连接失败，请检查网络或学校服务后重试'}
            finally:
                values.clear(); body.clear()
        threading.Thread(target=login,daemon=True,name='school-login').start()

    def cancel_active(self):
        if self.active and self.active in self.jobs:
            self.jobs[self.active]['cancel'].set()

    def start(self, body):
        with self.lock:
            if not self.session or not self.config.get('connected'): raise QueryError('请先点击“连接学校”建立查询连接','AUTH_REQUIRED')
            chosen = str(body.get('date','')); building = str(body.get('building',''))
            config = self.config
            try: chosen_date = date.fromisoformat(chosen)
            except ValueError: raise ValueError('请选择有效日期')
            if not config['minDate']<=chosen<=config['maxDate']: raise ValueError('日期超出学校允许查询范围')
            if building not in {b['value'] for b in config['buildings']}: raise ValueError('请选择有效教学楼')
            key=(chosen,building)
            if self.active:
                old=self.jobs[self.active]
                if old['key']==key and old['status'] in ('queued','running') and not old['cancel'].is_set():
                    return self.active
            self.cancel_active()
            if len(self.jobs)>32:
                self.jobs={k:v for k,v in self.jobs.items() if v['status'] in ('queued','running')}
            job_id=secrets.token_urlsafe(18)
            offset=(chosen_date-date.fromisoformat(config['schoolDate'])).days
            anchor=(config['week']-1)*7+config['weekday']-1+offset
            conditions={**config['defaults'],'lh':building,'zcd':str(2**(anchor//7)),'xqj':str(anchor%7+1)}
            job={'id':job_id,'key':key,'status':'queued','periods':{},'progress':{'period':1,'page':1,'pages':None},
                 'cancel':threading.Event(),'started':time.monotonic(),'error':None,'completedAt':None}
            self.jobs[job_id]=job; self.active=job_id
            session=self.session
            self.worker.submit(self.run,job,session,conditions)
            return job_id

    def run(self, job, session, conditions):
        try:
            with self.lock: job['status']='running'
            for period in range(1,13):
                if job['cancel'].is_set(): raise QueryCancelled()
                def progress(page,pages):
                    with self.lock: job['progress']={'period':period,'page':page,'pages':pages}
                value=self.fetcher(session,{**conditions,'jcd':str(2**(period-1))},cancelled=job['cancel'].is_set,on_page=progress)
                if job['cancel'].is_set(): raise QueryCancelled()
                with self.lock: job['periods'][str(period)]=value
            with self.lock:
                job['status']='complete'; job['completedAt']=datetime.now(timezone.utc).isoformat()
        except QueryCancelled:
            with self.lock: job['status']='cancelled'
        except QueryError as exc:
            with self.lock:
                job['status']='failed'; job['error']={'code':exc.code,'message':str(exc)}
                if exc.code in ('AUTH_EXPIRED','AUTH_REQUIRED'): self.config['connected']=False
            print(json.dumps({'event':'query_failed','code':exc.code,'completedPeriods':len(job['periods'])}),flush=True)
        except Exception:
            with self.lock:
                job['status']='failed'; job['error']={'code':'INTERNAL','message':'本地查询出现异常，请重新连接学校后重试'}
            print(json.dumps({'event':'query_failed','code':'INTERNAL'}),flush=True)

    def state(self, job_id):
        with self.lock:
            job=self.jobs.get(job_id)
            if not job: return None
            return copy.deepcopy({k:job[k] for k in ['id','status','periods','progress','error','completedAt']} | {'elapsed':int(time.monotonic()-job['started'])})

    def cancel(self, job_id):
        with self.lock:
            if job_id in self.jobs: self.jobs[job_id]['cancel'].set()

    def close(self):
        with self.lock: self.cancel_active()
        self.worker.shutdown(wait=False,cancel_futures=True)


def make_server(app, address=('127.0.0.1',8765)):
    root=Path(__file__).resolve().parents[1]
    static={'/':('index.html','text/html'),'/src/app.mjs':('src/app.mjs','text/javascript'),
            '/src/core.mjs':('src/core.mjs','text/javascript'),'/src/local-client.mjs':('src/local-client.mjs','text/javascript'),
            '/classroom-easyview.user.js':('dist/classroom-easyview.user.js','text/javascript')}
    class Handler(BaseHTTPRequestHandler):
        def log_message(self,*_args): pass
        def setup(self):
            super().setup(); self.connection.settimeout(15)
        def send(self, code, value, mime='application/json'):
            body=json.dumps(value,ensure_ascii=False).encode() if mime=='application/json' else value
            try:
                self.send_response(code); self.send_header('Content-Type',mime+'; charset=utf-8')
                self.send_header('Content-Length',str(len(body))); self.send_header('Cache-Control','no-store')
                self.send_header('X-Content-Type-Options','nosniff'); self.end_headers(); self.wfile.write(body)
            except (ConnectionError,OSError): pass
        def do_GET(self):
            path=urlparse(self.path).path
            if path=='/api/config': return self.send(200,app.configuration())
            if path=='/api/health': return self.send(200,{'ok':True,'version':'0.2.0'})
            if path.startswith('/api/jobs/'):
                state=app.state(path.removeprefix('/api/jobs/'))
                return self.send(200,state) if state else self.send(404,{'error':'这次查询已结束，请重新刷新'})
            if path in static:
                file,mime=static[path]; return self.send(200,(root/file).read_bytes(),mime)
            return self.send(404,{'error':'页面不存在'})
        def do_POST(self):
            host=self.headers.get('Host',''); origin='http://'+host
            if host not in {f'127.0.0.1:{self.server.server_port}',f'localhost:{self.server.server_port}'} or self.headers.get('Origin')!=origin or self.headers.get('Content-Type','').split(';')[0]!='application/json':
                return self.send(403,{'error':'只允许本地界面发起请求'})
            try:
                size=int(self.headers.get('Content-Length','0'))
                if not 0<size<=16000: raise ValueError('请求大小异常')
                body=json.loads(self.rfile.read(size))
                if not isinstance(body,dict): raise ValueError('请求格式异常')
                if self.path=='/api/connect': app.connect(body); return self.send(202,{'accepted':True})
                if self.path=='/api/jobs': return self.send(202,{'id':app.start(body)})
                if self.path.startswith('/api/jobs/') and self.path.endswith('/cancel'):
                    app.cancel(self.path[len('/api/jobs/'):-len('/cancel')]); return self.send(200,{'cancelled':True})
                return self.send(404,{'error':'接口不存在'})
            except QueryError as exc: return self.send(401,{'error':str(exc),'code':exc.code})
            except (ValueError,KeyError,TypeError) as exc: return self.send(400,{'error':str(exc)})
            except Exception: return self.send(500,{'error':'本地服务出现异常，请重试'})
    server=ThreadingHTTPServer(address,Handler)
    server.daemon_threads=True
    return server


def main():
    app=App(); server=make_server(app)
    print('Classroom EasyView 0.2 ready: http://127.0.0.1:8765/',flush=True)
    try: server.serve_forever()
    except KeyboardInterrupt: pass
    finally: app.close(); server.server_close()


if __name__=='__main__': main()
