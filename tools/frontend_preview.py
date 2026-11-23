"""Explicit static frontend snapshot, no school adapters or backend imports."""
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import subprocess, json, mimetypes, argparse

ROOT=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--ref',default='HEAD')
parser.add_argument('--port',type=int,default=3042)
parser.add_argument('--worktree',action='store_true',help='Local QA only; final shared preview uses a committed ref')
parser.add_argument('--compare-refs',nargs='*',default=[],help='Explicit frontend-only snapshots under /perf/<short-ref>/app')
args=parser.parse_args()
COMMIT=subprocess.check_output(['git','rev-parse',args.ref],cwd=ROOT,text=True).strip()
def read_source(path):
    return (ROOT/path).read_bytes() if args.worktree else subprocess.check_output(['git','show',f'{COMMIT}:{path}'],cwd=ROOT)
OUT=ROOT/f'.local/artifacts/public-preview-{COMMIT[:7]}'
OUT.mkdir(parents=True,exist_ok=True)
FILES={}
for name in ['index.html','style.css','app.mjs','core.mjs','timetable.mjs','schedule-axis.mjs','classrooms.mjs','classrooms-data.mjs','exams.mjs','odometer.mjs','icon.svg','manifest.webmanifest']:
    FILES['/'+name]=read_source('web/'+name)
html=FILES.pop('/index.html').decode().replace('src="/app.mjs"','src="/preview-boot.mjs"').replace('沧州交通学院 · 个人工具','纯前端脱敏预览 · 虚构数据')
if args.worktree or subprocess.run(['git','cat-file','-e',f'{COMMIT}:web/account-sidebar.mjs'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0:
    FILES['/account-sidebar.mjs']=read_source('web/account-sidebar.mjs')
for name in ('query-cache.mjs','query-refresh.mjs','exam-calendar.mjs','origin-pop.mjs'):
    if args.worktree or subprocess.run(['git','cat-file','-e',f'{COMMIT}:web/{name}'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0:
        FILES['/'+name]=read_source('web/'+name)
for name in ('fonts/geist-latin-variable.woff2','fonts/OFL.txt'):
    if args.worktree or subprocess.run(['git','cat-file','-e',f'{COMMIT}:web/{name}'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0:
        FILES['/'+name]=read_source('web/'+name)
html=html.replace('href="/diagnostics"','href="#"').replace('>连接检测<','>脱敏预览<')
import re
html=re.sub(r'href="https://jw[^\"]+"','href="#"',html)
def add_preview_appearance(html):
    if 'src="/theme.js"' in html:
        html=html.replace('<script src="/theme.js"></script>','<script src="/preview-appearance.js"></script><script src="/theme.js"></script>')
    return html
html=add_preview_appearance(html)
FILES['/app']=html.encode()
for route in ('/login','/classrooms','/timetable','/exams'):
    FILES[route]=FILES['/app']
FILES['/preview-appearance.js']=(ROOT/'tools/preview-appearance.js').read_bytes()
if args.worktree or subprocess.run(['git','cat-file','-e',f'{COMMIT}:web/theme.js'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0:
    FILES['/theme.js']=read_source('web/theme.js')
FILES['/account-book.mjs']="const accounts=['2026000171','2026000272'],profiles={'2026000171':{name:'林小雨',accountRoute:'/api/accounts/'+ 'a'.repeat(32)+'/'+'c'.repeat(32)},'2026000272':{name:'陈明',accountRoute:'/api/accounts/'+'b'.repeat(32)+'/'+'d'.repeat(32)}};export function createAccountBook(){return {list:async()=>accounts.slice(),profile:async account=>profiles[account]||{},updateProfile:async(account,value)=>{profiles[account]={...profiles[account],...value}},preferred:async()=>null,setPreferred:async()=>{},load:async account=>({account,vpnPassword:'fictional-preview',jwPassword:'fictional-preview'}),save:async()=>{},forget:async account=>{const i=accounts.indexOf(account);if(i>=0)accounts.splice(i,1);},clear:async()=>{accounts.length=0;}};}".encode()
FILES['/preview-motion.mjs']=read_source('tools/preview-motion.mjs')
fixture=json.loads(read_source('tests/fixtures/timetable-motion.json'))
exam_fixture=json.loads(read_source('tests/fixtures/exams-motion.json'))
rooms=[dict(code=f'example-{i}',name=f'示例楼 A{100+i}',building='sample',capacity=None if i==13 else 40+i*5) for i in range(1,14)]
# Fictional complete day: current, future, and no remaining free windows.
windows={1:[1,2,3,4,5,6],2:[3,4,5],3:[3,4],4:[3,4,5,6,7,8],5:[3,4,5,6,7],6:[4,5],7:[5,6,7,8],8:[8,9,10],9:[9,10],10:[11,12],11:[1,2],12:[1],13:[2]}
stamp='2026-10-26T02:22:30Z'

data={
 '/api/config':fixture['config'],
 '/api/timetable':dict(fixture['data'],checkedAt=stamp),
 '/api/exams':exam_fixture,
 '/api/day':dict(complete=True,periods={str(p):dict(complete=True,rooms=[r for i,r in enumerate(rooms) if p in windows[i+1]],checkedAt=stamp) for p in range(1,13)},completedAt=stamp),
 '/api/stop':dict(stopped=True)}
boot='''const samples=DATA;
const previewQuery=new URLSearchParams(location.search);
const u28=previewQuery.has('u28')?(await import('/u28-fixture.mjs')).u28Fixture():null;
if(u28){
  for(const method of ['pushState','replaceState']){
    const navigate=history[method].bind(history);
    history[method]=(state,title,target)=>{
      if(!target)return navigate(state,title,target);
      const url=new URL(target,location.href);
      for(const [key,value] of previewQuery)if(!url.searchParams.has(key))url.searchParams.set(key,value);
      if(['/classrooms','/timetable','/exams'].includes(url.pathname))url.searchParams.set('view',url.pathname.slice(1));
      return navigate(state,title,url);
    };
  }
}
const sampleBuildings=previewQuery.has('buildings');
if(sampleBuildings){
  samples['/api/config'].buildings=[{value:'east',text:'实验教学楼'},{value:'tongfang',text:'通方楼'},{value:'sample',text:'知行楼'},{value:'siyuan',text:'思源楼'}];
  for(const period of Object.values(samples['/api/day'].periods))for(const room of period.rooms)room.name=room.name.replace('示例楼','知行楼');
}
let previewConnected=location.pathname!=='/login'&&!previewQuery.has('login'),previewStage='连接 VPN…';
if(!previewConnected)localStorage.removeItem('cev-results-v1:active');
let previewAccount='2026000171';
const previewSessions=new Set(['2026000171','2026000272']);
const previewProfile=account=>({...samples['/api/config'],account,name:account==='2026000171'?'林小雨':'陈明',accountRoute:'/api/accounts/'+(account==='2026000171'?'a':'b').repeat(32)+'/'+(account==='2026000171'?'c':'d').repeat(32)});
// Freeze a public, fictional Monday at period 3; never expose local real data.
const NativeDate=Date,lessonCase=previewQuery.get('lesson');
const u25Start=NativeDate.parse('2026-10-26T00:00:00Z'),u25Duration=95*60000;
let sampleNow=({next:'2026-10-25T23:40:00Z',current:'2026-10-26T00:20:00Z',done:'2026-10-26T14:00:00Z',weekend:'2026-10-31T14:00:00Z',u25:u25Start})[lessonCase]??'2026-10-26T02:22:30Z';
if(u28&&previewQuery.get('u28case')==='before')sampleNow='2026-10-25T23:40:00Z';
const previewStarted=performance.now(),clockTime=()=>new NativeDate(sampleNow).getTime()+(u28?performance.now()-previewStarted:0);
globalThis.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[clockTime()]));}static now(){return clockTime();}};
if(lessonCase==='u25'){
  for(const [i,course] of samples['/api/timetable'].courses.entries()){
    course.location=`${'ABC'[i%3]}${123+i*3}`;
    course.teacher='周老师';
  }
  addEventListener('message',event=>{
    const value=event.data?.value;
    if(event.origin!==location.origin||event.source!==parent||event.data?.kind!=='u25-time'||!Number.isInteger(value)||value<0||value>101)return;
    sampleNow=u25Start+(value===100?u25Duration-1:u25Duration*value/100);
    document.dispatchEvent(new Event('visibilitychange'));
  });
}
if(previewQuery.has('u27')){
  const codes=['A101','A106','A203','A208','A216','C301','C305','C311','C318','C404','C408','C413','C416'];
  for(const period of Object.values(samples['/api/day'].periods))for(const room of period.rooms)
    room.name='知行楼 '+codes[Number(room.code.split('-').at(-1))-1];
  const first=samples['/api/timetable'].courses[0];
  Object.assign(first,{name:'高等数学',location:'知行楼 A201',teacher:'周老师'});
}
if(!u28||!localStorage.getItem('cev-favorite-rooms-v1'))
  localStorage.setItem('cev-favorite-rooms-v1',JSON.stringify(u28?u28.favorites:['example-1','example-2','example-3','example-4','example-7']));
if(!u28)localStorage.removeItem('cev-complete-v1');
const examScenario=new URLSearchParams(location.search).get('exams')||'normal';
if(examScenario==='u24'){
  samples['/api/exams'].exams=[
    ['工程力学','2026-10-22 10:00–11:30','C204'],
    ['铁路运输组织','2026-10-28 14:00–15:30','A203'],
    ['工程测量','2026-11-03 09:00–10:30','B206'],
    ['概率论与数理统计','2026-11-05 14:00–16:00','C305'],
    ['交通运输系统分析','2026-11-12 10:00–11:30','A302'],
    ['运筹学','2026-11-17 09:00–11:30','B201']
  ].map(([name,time,location])=>({name,time,location,kind:'期末考试'}));
}
if(examScenario==='empty')samples['/api/exams'].exams=[];
if(['today','tomorrow'].includes(examScenario))samples['/api/exams'].exams[3].time=`2026-10-${examScenario==='today'?'26':'27'} 19:00–20:30`;
if(examScenario==='pending')samples['/api/exams'].exams=[{name:'待安排课程（示例）',time:'',location:'',kind:'待公布 · 虚构样例',seat:'',note:'时间地点尚未公布的虚构样例'}];
if(u28)u28.prepare(samples);
const roomDemoInFlight=new Map(),roomDemoDetailCache=new Map();
const allDemoPeriods=Array.from({length:12},(_,i)=>i+1);
const roomDemoKey=(account,building,date)=>JSON.stringify([account,building,date]);
function demoRoomRequest(account,{building,date,periods=allDemoPeriods}){
  const key=JSON.stringify([roomDemoKey(account,building,date),periods]);
  let work=roomDemoInFlight.get(key);
  const started=!work;
  if(!work){
    work=new Promise(resolve=>setTimeout(resolve,300)).then(()=>{
      const data=u28.day(building,date);
      return {...data,queriedPeriods:periods,fullDay:periods.length===12,periods:Object.fromEntries(periods.map(n=>[n,data.periods[n]]))};
    }).finally(()=>roomDemoInFlight.delete(key));
    roomDemoInFlight.set(key,work);
  }
  return {work,started};
}
const readDemoDay=(building,date)=>{
  const main=JSON.parse(localStorage.getItem('cev-complete-v1:'+encodeURIComponent(previewAccount))||'{}')[date+'|'+building];
  const detail=roomDemoDetailCache.get(roomDemoKey(previewAccount,building,date));
  return main&&detail?{...main,periods:{...detail.periods,...main.periods}}:main??detail;
};
async function loadDemoDay(building,date){
  const account=previewAccount,key=roomDemoKey(account,building,date);
  const {work,started}=demoRoomRequest(account,{building,date});
  roomDemoDetailCache.set(key,await work);
  return started;
}
let examFetches=0;
window.fetch=async(input,options={})=>{let path=new URL(typeof input==='string'?input:input.url,location.href).pathname;const scope=new RegExp('^/api/accounts/([ab]{32})/[cd]{32}(/.*)$').exec(path);if(scope)path='/api'+scope[2];
const scopedAccount=scope?.[1][0]==='b'?'2026000272':'2026000171';
if(u28&&path==='/api/day')return Response.json(await demoRoomRequest(scope?scopedAccount:previewAccount,JSON.parse(options.body||'{}')).work);
await new Promise(r=>setTimeout(r,300));
if(path==='/api/config')return Response.json(scope?(previewSessions.has(scopedAccount)?previewProfile(scopedAccount):{connected:false}):(previewConnected?previewProfile(previewAccount):{connected:false}));
if(path==='/api/select'){if(!previewSessions.has(scopedAccount))return Response.json({error:'示例会话已退出，请重新登录',code:'AUTH_REQUIRED'},{status:401});previewAccount=scopedAccount;previewConnected=true;return Response.json(previewProfile(previewAccount));}
if(path==='/api/disconnect'){const account=scope?scopedAccount:previewAccount;previewSessions.delete(account);if(account===previewAccount)previewConnected=false;return Response.json({ok:true});}
if(path==='/api/login-progress')return Response.json({step:previewStage});
if(path==='/api/connect'){previewStage='登录教务…';await new Promise(r=>setTimeout(r,700));previewStage='正在查询…';await new Promise(r=>setTimeout(r,500));previewAccount=JSON.parse(options.body||'{}').account||previewAccount;previewSessions.add(previewAccount);previewConnected=true;return Response.json(previewProfile(previewAccount));}
if(path==='/api/day'){const query=JSON.parse(options.body||'{}'),requested=query.periods||Array.from({length:12},(_,i)=>i+1);
  const day=samples[path];
  return Response.json({...day,queriedPeriods:requested,fullDay:requested.length===12,periods:Object.fromEntries(requested.map(n=>[n,day.periods[n]]))});}
if(path==='/api/exams'&&++examFetches>1&&samples[path].exams.length)samples[path].exams.find(e=>e.name==='轨道交通基础（示例）')&&(samples[path].exams.find(e=>e.name==='轨道交通基础（示例）').location='示例楼 B202 · 示例校区（变动样例）');return new Response(JSON.stringify(samples[path]??{error:'这是纯前端预览，不提供登录或学校连接'}),{status:samples[path]?200:403,headers:{'Content-Type':'application/json'}});};
// Every request is intercepted; the CSP independently blocks network connections.
document.querySelector('#account').value='2026000171';for(const id of ['vpn-password','jw-password'])document.getElementById(id).value='fictional-preview';
document.addEventListener('click',e=>{if(e.target.closest('a[href="#"]')){e.preventDefault();e.stopImmediatePropagation();}},true);
if(['noglow','noblur','nocontain','noodo','jsheader','nohighlight','u4a','u4b','u4c'].includes(new URLSearchParams(location.search).get('perf')))await import('/preview-perf.mjs');
if(previewQuery.get('perf')==='origin-scale')await import('/preview-origin-scale-app.mjs');else await import('/app.mjs');
if(u28){
  const demo=(await import('/u28-preview.mjs')).installU28(samples,{
    day:readDemoDay,loadDay:loadDemoDay,
    demoReminderMinutes:u28.reminderMinutes
  });
  (await import('/u27-preview.mjs')).installU27(samples,{preview:demo});
}else if(previewQuery.has('u27'))(await import('/u27-preview.mjs')).installU27(samples,{original:previewQuery.get('u27')==='original'});
if(previewConnected){await new Promise(resolve=>{const ready=()=>{if(document.querySelector('#tab-timetable')){resolve();return true;}};if(ready())return;const observer=new MutationObserver(()=>{if(ready())observer.disconnect();});observer.observe(document.body,{childList:true,subtree:true});});document.querySelector(u28||previewQuery.has('u27')?'#tab-'+(previewQuery.get('view')||'classrooms'):lessonCase==='u25'?'#tab-timetable':sampleBuildings?'#tab-classrooms':previewQuery.has('exams')?'#tab-exams':'#tab-timetable').click();}if(previewQuery.has('motion'))await import('/preview-motion.mjs');
'''.replace('DATA',json.dumps(data,ensure_ascii=False))
FILES['/preview-boot.mjs']=boot.encode()
FILES['/preview-perf.mjs']=(ROOT/'tools/preview-perf.mjs').read_bytes()
FILES['/preview-perf-noglow.css']=b'.x-bgl{display:none!important}'
FILES['/preview-perf-noblur.css']=b'body *,body *::before,body *::after,#app-navigation .x-tabs,#app-navigation .x-ind,.tt-week-glass,.exam-filter-card{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}'
FILES['/preview-perf-nocontain.css']=b'#timetable-results,.mobile-room-pages,.tt-course-body{contain:none!important}'
FILES['/preview-perf-jsheader.css']=b'.mobile-room-head-track{animation:none!important;animation-timeline:auto!important}'
for name in ['control.html','control.css','control.mjs']:
    FILES['/perf/control' if name=='control.html' else '/perf/'+name]=(ROOT/'tools'/('preview-'+name)).read_bytes()

# All versions use the same fictional fixtures, frozen clock and preview boot.
# Only explicitly supplied refs are exposed, never arbitrary repository paths.
for snapshot_ref in args.compare_refs:
    snapshot_commit=subprocess.check_output(['git','rev-parse','--verify',snapshot_ref+'^{commit}'],cwd=ROOT,text=True).strip()
    prefix='/perf/'+snapshot_commit[:7]
    snapshot_html=subprocess.check_output(['git','show',f'{snapshot_commit}:web/index.html'],cwd=ROOT).decode()
    snapshot_html=snapshot_html.replace('src="/app.mjs"','src="/preview-boot.mjs"').replace('沧州交通学院 · 个人工具','纯前端脱敏预览 · 虚构数据').replace('href="/diagnostics"','href="#"').replace('>连接检测<','>脱敏预览<')
    snapshot_html=re.sub(r'href="https://jw[^\"]+"','href="#"',snapshot_html)
    snapshot_html=add_preview_appearance(snapshot_html)
    snapshot_html=re.sub(r'(src|href)="/',lambda match:match.group(1)+'="'+prefix+'/',snapshot_html)
    FILES[prefix+'/app']=snapshot_html.encode()
    if subprocess.run(['git','cat-file','-e',f'{snapshot_commit}:web/account-sidebar.mjs'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0:
        FILES[prefix+'/account-sidebar.mjs']=subprocess.check_output(['git','show',f'{snapshot_commit}:web/account-sidebar.mjs'],cwd=ROOT)
    for name in ('query-cache.mjs','query-refresh.mjs','exam-calendar.mjs','origin-pop.mjs'):
        if subprocess.run(['git','cat-file','-e',f'{snapshot_commit}:web/{name}'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0:
            FILES[prefix+'/'+name]=subprocess.check_output(['git','show',f'{snapshot_commit}:web/{name}'],cwd=ROOT)
    for name in ('fonts/geist-latin-variable.woff2','fonts/OFL.txt'):
        if subprocess.run(['git','cat-file','-e',f'{snapshot_commit}:web/{name}'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0:
            FILES[prefix+'/'+name]=subprocess.check_output(['git','show',f'{snapshot_commit}:web/{name}'],cwd=ROOT)
    for name in ['style.css','app.mjs','core.mjs','timetable.mjs','schedule-axis.mjs','classrooms.mjs','classrooms-data.mjs','exams.mjs','odometer.mjs','theme.js','icon.svg','manifest.webmanifest']:
        if name=='theme.js' and subprocess.run(['git','cat-file','-e',f'{snapshot_commit}:web/theme.js'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode:
            continue
        FILES[prefix+'/'+name]=subprocess.check_output(['git','show',f'{snapshot_commit}:web/{name}'],cwd=ROOT)
    for name in ['account-book.mjs','preview-motion.mjs','preview-perf.mjs','preview-perf-noglow.css','preview-perf-noblur.css','preview-perf-nocontain.css','preview-perf-jsheader.css','preview-appearance.js']:
        FILES[prefix+'/'+name]=FILES['/'+name]
    FILES[prefix+'/preview-boot.mjs']=boot.replace("import('/","import('"+prefix+'/').encode()

for prefix in ['',*{route.removesuffix('/origin-pop.mjs') for route in FILES if route.endswith('/origin-pop.mjs')}]:
    pop=FILES.get(prefix+'/origin-pop.mjs',b'')
    selected_shape=b'const animateShape=clipShape;'
    if selected_shape not in pop:
        continue
    FILES[prefix+'/preview-origin-scale.mjs']=(ROOT/'tools/preview-origin-scale.mjs').read_bytes()
    FILES[prefix+'/preview-origin-scale-pop.mjs']=b"import {scaleShape} from './preview-origin-scale.mjs';\n"+pop.replace(selected_shape,b'const animateShape=scaleShape;')
    FILES[prefix+'/preview-origin-scale-app.mjs']=FILES[prefix+'/app.mjs'].replace(b'./origin-pop.mjs',b'./preview-origin-scale-pop.mjs')
FILES['/']=f'''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>查之 · Hark 动效预览</title><link rel="stylesheet" href="/preview.css"><header><strong>查之 · 纯前端脱敏预览</strong><span>第8周 · 全部虚构 · 不连接学校</span><div><button id="wide" aria-pressed="true">电脑宽度</button><button id="phone" aria-pressed="false">手机宽度 · 鼠标试手势</button><button id="restart">重新开始第8周</button></div><div>考试样例：<button data-exams-scenario="normal">正常</button><button data-exams-scenario="today">今天</button><button data-exams-scenario="tomorrow">明天</button><button data-exams-scenario="pending">待公布</button><button data-exams-scenario="empty">无安排</button></div><div>课程条样例：<button data-lesson-scenario="next">下一节</button><button data-lesson-scenario="current">上课中</button><button data-lesson-scenario="done">今天已结束</button><button data-lesson-scenario="weekend">周末</button></div><p id="hint">考试页点刷新演示地点变动；切三个标签看光晕；电脑详情在右侧。课表可左右拖动，手机详情请选“手机宽度”。</p><small>对应 redesign {COMMIT}</small></header><section><iframe title="查之动效预览" src="/app"></iframe></section><details><summary>动效测量记录（供对稿）</summary><pre id="motion-evidence">[]</pre></details><script src="/preview-controls.js"></script></html>'''.encode()
FILES['/preview.css']='''*{box-sizing:border-box}body{margin:0;background:#0e0b09;color:#edeae5;font:14px "Microsoft YaHei",system-ui,sans-serif}header{padding:14px 20px;border-bottom:1px solid #ffffff1a}strong{font-size:17px}span{margin-left:16px;color:#edeae5b3}header div{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}button{min-height:44px;border:1px solid #ffffff26;border-radius:999px;padding:8px 16px;background:#ffffff0a;color:inherit;cursor:pointer}button[aria-pressed=true]{background:#f4f1ec;color:#14110f}p{margin:10px 0;line-height:1.6;color:#edeae5b3}small{font-size:12px;color:#edeae5b3}section{display:flex;justify-content:center;padding:16px}iframe{border:1px solid #ffffff1a;width:100%;height:900px;border-radius:16px;background:#0e0b09}body.phone iframe{box-sizing:content-box;width:390px;height:844px;flex-shrink:0}'''.encode()
FILES['/preview-controls.js']='''window.addEventListener('message',e=>{if(e.origin===location.origin&&e.data?.type==='hark-motion-evidence')document.querySelector('#motion-evidence').textContent=JSON.stringify(e.data.records);});const f=document.querySelector('iframe');const initialCase=new URLSearchParams(location.search).get('exams');if(initialCase)f.src='/app?exams='+encodeURIComponent(initialCase);const initialLesson=new URLSearchParams(location.search).get('lesson');if(initialLesson)f.src='/app?lesson='+encodeURIComponent(initialLesson);for(const button of document.querySelectorAll('[data-lesson-scenario]'))button.onclick=()=>{document.querySelector('#motion-evidence').textContent='[]';f.src='/app?lesson='+button.dataset.lessonScenario;};for(const button of document.querySelectorAll('[data-exams-scenario]'))button.onclick=()=>{document.querySelector('#motion-evidence').textContent='[]';f.src='/app?exams='+button.dataset.examsScenario;};for(const id of ['wide','phone'])document.getElementById(id).onclick=()=>{document.body.classList.toggle('phone',id==='phone');for(const key of ['wide','phone'])document.getElementById(key).setAttribute('aria-pressed',String(key===id));document.querySelector('#hint').textContent=id==='phone'?'鼠标按住课表左右拖翻周；点课程后，按住面板顶部把手上拖展开、下拖收起，再下拖关闭。':'考试页点刷新演示地点变动；切三个标签看光晕；电脑详情在右侧。课表可左右拖动，手机详情请选“手机宽度”。';};document.querySelector('#restart').onclick=()=>{f.src='/app';};'''.encode()
FILES['/']=FILES['/'].replace('对应 redesign '.encode(),'对应提交 '.encode())
FILES['/']=FILES['/'].decode().replace('<div>考试样例：','<div>外观与玻璃：<button data-preview-theme="auto">自动</button><button data-preview-theme="dark">深色</button><button data-preview-glow="a">浅色 A · 柔桃</button><button data-preview-glass="clear">通透</button><button data-preview-glass="frosted">磨砂</button></div><div>考试样例：').encode()
FILES['/preview-controls.js']+='''
function changePreview(values){const url=new URL(f.src,location.href);for(const [key,value]of Object.entries(values))url.searchParams.set(key,value);f.src=url.pathname+url.search;document.querySelector('#motion-evidence').textContent='[]';}
for(const b of document.querySelectorAll('[data-preview-theme]'))b.onclick=()=>changePreview({theme:b.dataset.previewTheme});
for(const b of document.querySelectorAll('[data-preview-glow]'))b.onclick=()=>changePreview({theme:'light',glow:b.dataset.previewGlow});
for(const b of document.querySelectorAll('[data-preview-glass]'))b.onclick=()=>changePreview({glass:b.dataset.previewGlass});
for(const b of document.querySelectorAll('[data-exams-scenario]'))b.onclick=()=>changePreview({exams:b.dataset.examsScenario});
for(const b of document.querySelectorAll('[data-lesson-scenario]'))b.onclick=()=>changePreview({lesson:b.dataset.lessonScenario});
const appearanceQuery=new URLSearchParams(location.search);if(['theme','glow','glass'].some(k=>appearanceQuery.has(k))){const values={};for(const k of['theme','glow','glass','lesson','exams'])if(appearanceQuery.has(k))values[k]=appearanceQuery.get(k);changePreview(values);}
'''.encode()
FILES['/u24']=f'''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>查之 · 考试周卡片预览</title><link rel="stylesheet" href="/preview.css"><link rel="stylesheet" href="/u24-preview.css">
<header><strong>查之 · 考试周卡片预览</strong><span>虚构考试数据</span><div><button data-width="360" aria-pressed="true">手机 360px</button><button data-width="1280" aria-pressed="false">电脑 1280px</button><button data-theme="light" aria-pressed="true">浅色</button><button data-theme="dark" aria-pressed="false">深色</button></div><p>点第 8 周打开，再点第 9 周看卡片移过去。点同一周或按 Esc 收回。</p><small>提交 {COMMIT[:7]}</small></header>
<main data-width="360"><iframe title="考试周卡片交互预览" src="/exams?exams=u24&amp;theme=light"></iframe></main><script src="/u24-preview.js"></script></html>'''.encode()
FILES['/u24-preview.css']=b'main{overflow:auto;padding:16px}main iframe{display:block;margin:0 auto;height:844px;box-sizing:content-box}main[data-width="360"] iframe{width:360px}main[data-width="1280"] iframe{width:1280px}'
FILES['/u24-preview.js']='''
const frame=document.querySelector('iframe'),stage=document.querySelector('main');
for(const name of ['width','theme']){
  const buttons=document.querySelectorAll('button[data-'+name+']');
  for(const button of buttons)button.onclick=()=>{
    const value=button.dataset[name];
    for(const peer of buttons)peer.setAttribute('aria-pressed',String(peer===button));
    if(name==='width')stage.dataset.width=value;
    else {const url=new URL(frame.src);url.searchParams.set('theme',value);frame.src=url;}
  };
}
'''.encode()
FILES['/u25']=f'''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>查之 · U25 / U26 预览</title><link rel="stylesheet" href="/preview.css"><link rel="stylesheet" href="/u24-preview.css">
<header><strong>查之 · U25 / U26 预览</strong><span>虚构数据</span><div><button data-width="360" aria-pressed="true">手机 360px</button><button data-width="1280" aria-pressed="false">电脑 1280px</button><button data-theme="light" aria-pressed="true">浅色</button><button data-theme="dark" aria-pressed="false">深色</button></div>
<p><label for="demo-time">模拟时间</label> <input id="demo-time" type="range" min="0" max="101" value="0"> <output for="demo-time">08:00 · 0%</output></p>
<p>课程表可点课块、「正在上课」或周数。空教室可点时段色块或「日历」，考试可点「下一场」或考试行。拖动模拟时间看课块进度。</p><small>提交 {COMMIT[:7]}</small></header>
<main data-width="360"><iframe title="课程表交互预览" src="/timetable?lesson=u25&amp;buildings=1&amp;exams=u24&amp;theme=light"></iframe></main><script src="/u24-preview.js"></script><script src="/u25-preview.js"></script></html>'''.encode()
FILES['/u25-preview.js']='''
const demoTime=document.querySelector('#demo-time'),demoOutput=document.querySelector('output');
function syncDemoTime(){
  const value=Number(demoTime.value),minute=Math.min(575,480+Math.floor(value*.95));
  const clock=String(Math.floor(minute/60)).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');
  demoOutput.value=clock+(value===101?' · 已下课':' · '+value+'%');
  frame.contentWindow.postMessage({kind:'u25-time',value},location.origin);
}
demoTime.addEventListener('input',syncDemoTime);
frame.addEventListener('load',syncDemoTime);
'''.encode()
FILES['/u27']=f'''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>查之 · U27 弹层对照</title><link rel="stylesheet" href="/preview.css"><link rel="stylesheet" href="/u24-preview.css">
<header><strong>查之 · U27 弹层对照</strong><span>虚构数据</span>
<div role="group" aria-label="预览宽度"><button data-width="360" aria-pressed="true">手机 360px</button><button data-width="1280" aria-pressed="false">电脑 1280px</button></div>
<div role="group" aria-label="主题"><button data-style="warm" aria-pressed="true">暖色</button><button data-style="mono" aria-pressed="false">黑白</button><button data-theme="light" aria-pressed="true">浅色</button><button data-theme="dark" aria-pressed="false">深色</button></div>
<p data-u27-hint>点「N 间」展开教室小格。点时段、列头或课块打开详情，拖动顶部把手可以调整高度。</p><small>提交 {COMMIT[:7]} · <a href="/u27?original=1">U27 气泡版</a> · <a href="http://127.0.0.1:3067/u25">对照 U26</a></small></header>
<main data-width="360"><iframe title="U27 三页交互预览" src="/classrooms?u27=1&amp;buildings=1&amp;exams=u24&amp;style=warm&amp;theme=light"></iframe></main><script src="/u27-controls.js"></script></html>'''.encode()
FILES['/u27-controls.js']='''
const frame=document.querySelector('iframe'),stage=document.querySelector('main');
if(new URLSearchParams(location.search).has('original')){
  const url=new URL(frame.src);url.searchParams.set('u27','original');frame.src=url;
  document.querySelector('[data-u27-hint]').textContent='U27 原预览。点空教室色块或课块查看气泡。';
}
for(const name of ['width','style','theme']){
  const buttons=document.querySelectorAll('button[data-'+name+']');
  for(const button of buttons)button.onclick=()=>{
    const value=button.dataset[name];
    for(const peer of buttons)peer.setAttribute('aria-pressed',String(peer===button));
    if(name==='width'){stage.dataset.width=value;return;}
    const url=new URL(frame.src),view=frame.contentWindow?.location.pathname.slice(1);
    if(['classrooms','timetable','exams'].includes(view))url.searchParams.set('view',view);
    url.searchParams.set(name,value);frame.src=url;
  };
}
'''.encode()
if args.worktree or subprocess.run(['git','cat-file','-e',f'{COMMIT}:tools/u27-preview.mjs'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0:
    for filename in ('u27-preview.mjs','u27-preview.css'):
        FILES['/'+filename]=read_source('tools/'+filename)
else:
    FILES.pop('/u27')
    FILES.pop('/u27-controls.js')
if '/u27' in FILES and (args.worktree or subprocess.run(['git','cat-file','-e',f'{COMMIT}:tools/u28-preview.mjs'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0):
    for filename in ('u28-preview.mjs','u28-preview.css','u28-fixture.mjs'):
        FILES['/'+filename]=read_source('tools/'+filename)
    FILES['/u28']=FILES['/u27'].decode().replace('U27 弹层对照','U28 空教室与课程详情').replace(
        '点「N 间」展开教室小格。点时段、列头或课块打开详情，拖动顶部把手可以调整高度。',
        '在空教室切换「时间带 / 楼层格」。到课程表点「高等数学」看新版课程详情。'
    ).replace('<a href="/u27?original=1">U27 气泡版</a> · <a href="http://127.0.0.1:3067/u25">对照 U26</a>',
        '<a href="http://127.0.0.1:3071/u27">对照 U27 补充 1</a>').replace('u27=1&amp;buildings=1','u28=1&amp;buildings=1').encode()
for route,content in FILES.items():
    (OUT/('preview.html' if route=='/' else route.lstrip('/').replace('/','_'))).write_bytes(content)
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        route=self.path.split('?',1)[0]
        payload=FILES.get(route)
        self.send_response(200 if payload else 404)
        self.send_header('Content-Type','text/html; charset=utf-8' if route in ['/','/app','/login','/classrooms','/timetable','/exams','/perf/control','/u24','/u25','/u27','/u28'] or route.endswith('/app') else ('text/javascript' if route.endswith(('.mjs','.js')) else mimetypes.guess_type(route)[0] or 'text/plain'))
        self.send_header('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; frame-src 'self'; frame-ancestors 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'")
        self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff')
        self.end_headers();self.wfile.write(payload or b'Not found')
    def do_POST(self):
        self.send_error(405)
    def log_message(self,*args):pass
print(f'Static-only frontend preview: http://127.0.0.1:{args.port}/ commit {COMMIT}',flush=True)
ThreadingHTTPServer(('127.0.0.1',args.port),Handler).serve_forever()
