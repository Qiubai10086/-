import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {cases,configuration,ttPage,ttData,exPage,exam,room,grid} from './native/fixtures.mjs';
import {createSession,encryptPassword,SchoolError,allowedUrl} from '../web/native/protocol.mjs';
import {authenticate,readConfiguration} from '../web/native/auth.mjs';
import {fetchAll} from '../web/native/classrooms.mjs';
import {fetchTimetable,parseWeeks} from '../web/native/timetable.mjs';
import {fetchExams} from '../web/native/exams.mjs';
import {createNativeApi,conditionsFor,dayPeriods} from '../web/native/api.mjs';
import {createMemoryAccountBook,createMemoryStorage} from '../web/account-book.mjs';
import {createQueryCache} from '../web/query-cache.mjs';

const py=process.env.CHAZHI_PYTHON||'python';
const reference=spawnSync(py,['-B','tests/native/python_reference.py'],{input:JSON.stringify(cases),encoding:'utf8',env:{...process.env,PYTHONIOENCODING:'utf-8'},maxBuffer:8*1024*1024});
if(reference.status!==0)throw new Error('Python reference could not run. Set CHAZHI_PYTHON to the website Python environment.\n'+reference.stderr);
const expected=JSON.parse(reference.stdout);
assert.equal(expected[cases.findIndex(c=>c.name==='auth-success')].value.connected,true);
assert.equal(expected[cases.findIndex(c=>c.name==='auth-redirect-303')].value.connected,true);
assert.equal(expected[cases.findIndex(c=>c.name==='timetable-normal')].value.courses.length,1);
assert.equal(expected[cases.findIndex(c=>c.name==='exams-normal')].value.exams.length,1);
function normalUrl(value){const u=new URL(value);u.searchParams.delete('time');u.searchParams.sort();return u.href.replace(/\?$/,'');}
function fake(responses){
  const pending=structuredClone(responses),calls=[];let cleared=false;
  return {calls,pending,async clearAll(){},async clearAccount(){cleared=true;},get cleared(){return cleared;},async request(req){
    const payload=req.body==null?null:Object.fromEntries(new URLSearchParams(req.body));
    if(payload){delete payload.nd;if('mm'in payload)payload.mm='<rsa-ciphertext>';}
    calls.push({method:req.method,url:normalUrl(req.url),data:payload});
    assert.ok(pending.length,'missing fictional response');
    const matched=pending.findIndex(r=>r.expectedPath===new URL(req.url).pathname&&(!r.expectedPage||r.expectedPage===payload?.['queryModel.currentPage']));
    const r=matched>=0?pending.splice(matched,1)[0]:pending.shift();
    if(r.expectedPath)assert.equal(new URL(req.url).pathname,r.expectedPath);
    if(r.expectedPage)assert.equal(payload?.['queryModel.currentPage'],r.expectedPage);
    return {status:r.status??200,headers:{'Content-Type':r.mime||'text/html',...(r.location?{Location:r.location}:{})},body:r.text??JSON.stringify(r.data)};
  }};
}
for(const [i,c] of cases.entries())test('Python ↔ JS: '+c.name,async()=>{
  const plugin=fake(c.responses||[]),session=createSession(plugin,'synthetic-account'),progress=[];let result;
  try{
    let value;
    if(c.operation==='auth')value=await authenticate(session,'synthetic-account','synthetic-vpn','synthetic-jw',s=>progress.push(s));
    else if(c.operation==='configuration')value=readConfiguration(await session.request('GET','https://jw.vpn.czjtu.edu.cn/cdjy/cdjy_cxKxcdlb.html?gnmkdm=N2155&layout=default'));
    else if(c.operation==='rooms')value=await fetchAll(session,c.conditions||{},{pageSize:c.pageSize||15,pause:async()=>{}});
    else if(c.operation==='timetable')value=await fetchTimetable(session,c.config,null,{pause:async()=>{}});
    else if(c.operation==='exams')value=await fetchExams(session,c.config,{pause:async()=>{}});
    else if(c.operation==='weeks')value=parseWeeks(c.value);
    else if(c.operation==='rsa')value=encryptPassword(c.value,c.modulus,c.exponent,b=>b.fill(7));
    if(value&&typeof value==='object'&&'checkedAt'in value){assert.ok(Number.isFinite(Date.parse(value.checkedAt)));delete value.checkedAt;}
    result={value};
  }catch(e){if(!(e instanceof SchoolError))throw e;result={error:e.message,code:e.code,...(c.operation==='auth'||c.operation==='configuration'?{diagnostic:e.diagnostic}:{})};}
  result.calls=plugin.calls;result.progress=progress;
  if(c.name==='timetable-labs'){
    // Cross-grid interleaving is intentionally different; each grid's payloads
    // and ordered pages, and the complete parsed output, must remain identical.
    const group=calls=>Object.fromEntries([...new Set(calls.map(c=>c.url))].sort().map(url=>[url,calls.filter(c=>c.url===url)]));
    assert.deepEqual({...result,calls:group(result.calls)},{...expected[i],calls:group(expected[i].calls)});
  }else assert.deepEqual(result,expected[i]);
});

test('native redirects: 307 retains POST; 302 drops POST; unknown hosts and downgrade never reached',async()=>{
  const plugin=fake([{status:307,location:'/step2'},{status:302,location:'/done'},{text:'ok'}]);
  await createSession(plugin,'a').request('POST','https://vpn.czjtu.edu.cn/start',{k:'value'});
  assert.deepEqual(plugin.calls.map(c=>[c.method,c.data]),[['POST',{k:'value'}],['POST',{k:'value'}],['GET',null]]);
  for(const url of ['https://outside.invalid/x','http://vpn.czjtu.edu.cn/x','https://vpn.czjtu.edu.cn:8443/x','https://user:password@vpn.czjtu.edu.cn/']){
    const p=fake([{status:302,location:url}]);await assert.rejects(createSession(p,'a').request('GET','https://vpn.czjtu.edu.cn/start'),e=>e.code==='BLOCKED_URL');assert.equal(p.calls.length,1);
    assert.throws(()=>allowedUrl(url),e=>e.code==='BLOCKED_URL');
  }
});
test('native redirect loop is bounded; session close does not allow queued requests to reopen cookies',async()=>{
  const p=fake(Array.from({length:11},()=>({status:302,location:'/again'}))),s=createSession(p,'a');
  await assert.rejects(s.request('GET','https://vpn.czjtu.edu.cn/again'),e=>e.code==='UPSTREAM_HTTP');assert.equal(p.calls.length,11);
  await s.close();await assert.rejects(s.request('GET','https://vpn.czjtu.edu.cn/'),e=>e.code==='AUTH_EXPIRED');
});
test('native session limits simultaneous requests to four',async()=>{
  let count=0,max=0;const s=createSession({request:async()=>{max=Math.max(max,++count);await new Promise(r=>setTimeout(r,5));count--;return {status:200,body:'ok'};}},'a');
  await Promise.all(Array.from({length:12},()=>s.request('GET','https://jw.vpn.czjtu.edu.cn/test')));assert.equal(max,4);
});
test('legacy RAM account-book helper returns copies of saved values',async()=>{
  const book=createMemoryAccountBook(),storage=createMemoryStorage();
  await book.save({account:'synthetic-a',vpnPassword:'synthetic-v',jwPassword:'synthetic-j',accountRoute:'/api/accounts/a/b'});
  await book.setPreferred('synthetic-a');const value=await book.load('synthetic-a');value.jwPassword='changed';
  assert.equal((await book.load('synthetic-a')).jwPassword,'synthetic-j');assert.equal(await book.preferred(),'synthetic-a');
  await book.forget('synthetic-a');assert.deepEqual(await book.list(),[]);assert.equal(await book.preferred(),null);await assert.rejects(book.load('synthetic-a'));
  storage.setItem('a','value');assert.equal(storage.length,1);assert.equal(storage.key(0),'a');storage.removeItem('a');assert.equal(storage.getItem('a'),null);
});
test('native day conditions preserve masks, school date bounds and period validation',()=>{
  const c={defaults:{xnm:'2026'},schoolDate:'2026-10-26',minDate:'2026-10-26',maxDate:'2026-11-01',week:8,weekday:1,buildings:[{value:'11'}]};
  assert.deepEqual(conditionsFor({date:'2026-10-27',building:'11',period:12},c),{xnm:'2026',lh:'11',zcd:'128',xqj:'2',jcd:'2048'});
  for(const b of [{date:'2026-10-25',building:'11',period:1},{date:'2026-10-26',building:'foreign',period:1},{date:'2026-10-26',building:'11',period:true}])assert.throws(()=>conditionsFor(b,c));
  assert.deepEqual(dayPeriods({periods:[3,1,3]}),[1,3]);assert.throws(()=>dayPeriods({periods:[0]}));
});
test('native facade /api shape: login, all three queries, selection and independent logout',async()=>{
  const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
  const htmlConfig=configuration.replaceAll('2026-10-26',date).replace('2027-01-17',date);
  const p=fake([...cases[0].responses.slice(0,5),{text:htmlConfig}]);const api=createNativeApi(p);
  assert.deepEqual(await api('/api/config'),{connected:false,message:'请登录学校账号'});
  const login=await api('/api/connect',{account:'synthetic-account',vpnPassword:'synthetic-vpn',jwPassword:'synthetic-jw',loginId:'a'});
  assert.equal(login.connected,true);assert.match(login.accountRoute,/^\/api\/accounts\/[0-9a-f]{32}\/[0-9a-f]{32}$/);
  p.pending.push({text:ttPage},{data:ttData,mime:'application/json'});
  const timetable=await api('/api/timetable',{},undefined,login.accountRoute);assert.equal(timetable.courses.length,1);assert.deepEqual(timetable.profile,{name:'虚构同学'});
  p.pending.push({text:exPage},{data:grid([exam]),mime:'application/json'});assert.equal((await api('/api/exams',{})).exams.length,1);
  p.pending.push({data:grid([room]),mime:'application/json'});
  const day=await api('/api/day',{date,building:'11',periods:[1],queryId:'q1'});assert.equal(day.fullDay,false);assert.equal(day.periods[1].rooms[0].code,'TEST-101');assert.deepEqual(day.queriedPeriods,[1]);
  assert.equal((await api('/api/select',{},undefined,login.accountRoute)).account,'synthetic-account');
  await api('/api/disconnect',{});assert.equal(p.cleared,true);assert.equal((await api('/api/config')).connected,false);await assert.rejects(api('/api/exams',{}),e=>e.code==='AUTH_REQUIRED');
});
test('A1 browser path has no backend change and native non-secret cache uses localStorage',async()=>{
  const source=await readFile(new URL('../web/app.mjs',import.meta.url),'utf8');
  assert.ok(source.includes('nativeApi?await nativeApi(path,body,combined,base):await readJson(await fetch('));
  assert.ok(source.includes('const appStorage=globalThis.localStorage;'));assert.ok(source.includes('createQueryCache(appStorage)'));
});
test('native API reconstruction preserves localStorage results and building preference, not the credential book',async()=>{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),storage=createMemoryStorage();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
  try{
    const api=createNativeApi(fake([]));await api('/api/config');
    const snapshot={complete:true,periods:{1:{complete:true,rooms:[room]}},completedAt:'2026-11-07T00:00:00Z'};
    storage.setItem('cev-complete-v1:synthetic-account',JSON.stringify(snapshot));storage.setItem('cev-building','11');
    const cacheConfig={account:'synthetic-account',defaults:{xnm:'2026',xqm:'3'}},timetable={courses:[],extraCourses:[],complete:true,checkedAt:'2026-11-07T00:00:00Z'};
    createQueryCache().put(cacheConfig,'timetable',timetable);
    const book=createMemoryAccountBook();await book.save({account:'synthetic-account',vpnPassword:'synthetic-vpn',jwPassword:'synthetic-jw'});
    const rebuilt=createNativeApi(fake([]));assert.equal((await rebuilt('/api/config')).connected,false);
    assert.deepEqual(JSON.parse(storage.getItem('cev-complete-v1:synthetic-account')),snapshot);
    assert.equal(storage.getItem('cev-building'),'11');assert.deepEqual(createQueryCache().get(cacheConfig,'timetable'),timetable);
    assert.deepEqual(await createMemoryAccountBook().list(),[]);
    assert.ok(![...Array(storage.length)].map((_,i)=>storage.getItem(storage.key(i))).join('').includes('synthetic-vpn'));
  }finally{if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else delete globalThis.localStorage;}
});
test('native abort rejects promptly without waiting for the pending school response',async()=>{
  let release;const p={clearAll:()=>new Promise(r=>{release=r;})};
  const api=createNativeApi(p),controller=new AbortController(),request=api('/api/config',undefined,controller.signal);
  controller.abort();await assert.rejects(request,e=>e.name==='AbortError');release();
});

test('U10 native cold restore performs zero school requests, then uses the saved query configuration',async()=>{
 const c={connected:true,account:'synthetic-a',accountRoute:'/api/accounts/a/session',defaults:{xnm:'2026',xqm:'3'},week:8,weekday:1,schoolDate:'2026-10-26',minDate:'2026-09-07',maxDate:'2027-01-24',buildings:[{value:'11',text:'示例楼'}]};
 let school=0,begins=0,ends=0;
 const api=createNativeApi({clearAll:async()=>{},clearAccount:async()=>{},beginSession:async({account,restore})=>{assert.equal(account,'synthetic-a');assert.equal(restore,true);begins++;return {restored:true};},endSession:async()=>{ends++;},request:async()=>{school++;throw Error('fixture forbids an eager school request');}});
 const restored=await api('/api/restore',{config:c});assert.equal(restored.connected,true);assert.equal(restored.accountRoute,c.accountRoute);assert.equal(school,0);assert.equal(begins,1);assert.equal(ends,1);
 assert.equal((await api('/api/query-burst',{views:['classrooms'],view:'classrooms'},null,c.accountRoute)).ok,true);assert.equal(school,0);
});
