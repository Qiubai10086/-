import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createRequestScheduler,requestKind} from '../web/native/request-scheduler.mjs';
import {createNativeApi} from '../web/native/api.mjs';
import {configuration,ttPage,ttData,exPage,grid} from './native/fixtures.mjs';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('15 second fallback releases pending even when no caller settles',async()=>{
 const timers=new Map();let sequence=0;const scheduler=createRequestScheduler({setTimer:(fn,ms)=>{assert.equal(ms,15000);timers.set(++sequence,fn);return sequence;},clearTimer:id=>timers.delete(id)});
 await scheduler.begin(['timetable','exams']);assert.equal(scheduler.snapshot().primaryPending,true);for(const fn of [...timers.values()])fn();await flush();assert.equal(scheduler.snapshot().primaryPending,false);assert.equal(timers.size,0);
});
for(const view of ['classrooms','timetable','exams'])test(`actual foreground session prioritizes ${view}`,()=>{
 const result=spawnSync(process.execPath,['tests/native/request-priority-jvm.mjs',view],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);const value=JSON.parse(result.stdout);
 assert.equal(value.first,{classrooms:'room-focus',timetable:'timetable',exams:'exams'}[view]);
});
test('two room reservations remain until every primary POST (including lab) is dispatched',async()=>{
 const contexts=[],s=createRequestScheduler({configure:async value=>contexts.push(value)});await s.begin(['timetable','exams']);
 s.expect('timetable',['https://jw.vpn.czjtu.edu.cn/kbcx/main','https://jw.vpn.czjtu.edu.cn/xssygl/lab']);s.expect('exams',['https://jw.vpn.czjtu.edu.cn/kwgl/main']);
 const starts=[],release=[],jobs=Array.from({length:4},(_,i)=>s.run('room-bulk',()=>{starts.push(i);return new Promise(resolve=>release.push(resolve));}));await flush();
 assert.deepEqual(starts,[0,1]);assert.equal(s.snapshot().activeRooms,2);
 s.sent('POST','https://jw.vpn.czjtu.edu.cn/kbcx/main');s.sent('POST','https://jw.vpn.czjtu.edu.cn/kwgl/main');await flush();assert.equal(starts.length,2);
 s.sent('POST','https://jw.vpn.czjtu.edu.cn/xssygl/lab');await flush();assert.equal(starts.length,4);assert.equal(s.snapshot().active,4);
 release.forEach(fn=>fn());await Promise.all(jobs);assert.equal(contexts.at(-1).primaryPending,false);
});
test('switch only reprioritizes waiting requests; failures free all four slots',async()=>{
 const s=createRequestScheduler(),release=[],started=[];
 const blockers=Array.from({length:4},()=>s.run('background',()=>new Promise(resolve=>release.push(resolve))));await flush();
 const rooms=s.run('room-bulk',()=>started.push('rooms')),tt=s.run('timetable',()=>started.push('tt')),ex=s.run('exams',()=>{started.push('ex');throw Error('fictional school failure');});
 const checked=assert.rejects(ex,/fictional school failure/);await s.setView('exams');assert.deepEqual(started,[]);
 release.shift()();await flush();assert.deepEqual(started,['ex','tt','rooms']);release.forEach(fn=>fn());await Promise.all([...blockers,rooms,tt,checked]);await flush();assert.equal(s.snapshot().active,0);
});
test('primary failure releases reservation; context updates preserve another in-flight primary',async()=>{
 const s=createRequestScheduler();await s.begin(['timetable','exams']);s.complete('timetable');await s.begin(['classrooms']);assert.equal(s.snapshot().primaryPending,true);s.complete('exams');assert.equal(s.snapshot().primaryPending,false);
});
test('focused period is current/next, or next lesson during a break',()=>{
 const classify=(period,time)=>requestKind('POST','https://jw.vpn.czjtu.edu.cn/cdjy/day',{jcd:String(2**(period-1))},Date.parse('2026-11-12T'+time+'+08:00'));
 assert.equal(classify(1,'08:10:00'),'room-focus');assert.equal(classify(2,'08:10:00'),'room-focus');assert.equal(classify(3,'08:10:00'),'room-bulk');assert.equal(classify(5,'12:30:00'),'room-focus');assert.equal(classify(6,'12:30:00'),'room-focus');
});
test('real API three-view startup keeps exactly 12 room calls, focused periods first and total <=4',async()=>{
 const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date()),oldNow=Date.now;
 Date.now=()=>Date.parse(date+'T08:10:00+08:00');
 try{for(const view of ['classrooms','timetable','exams']){
  let active=0,maximum=0,activeRooms=0,pending=false;const calls=[];
  const plugin={async clearAll(){},async clearAccount(){},async beginSession(){return {restored:true};},async endSession(){},async setRequestContext(value){pending=value.primaryPending;},async request(req){
   const path=new URL(req.url).pathname,fields=new URLSearchParams(req.body),isRoom=req.method==='POST'&&path.startsWith('/cdjy/');
   const entry={kind:req.requestKind,path,method:req.method,...(isRoom?{period:Math.log2(Number(fields.get('jcd')))+1}:{}),pending};calls.push(entry);
   maximum=Math.max(maximum,++active);if(isRoom){activeRooms++;if(pending)assert.ok(activeRooms<=2);}
   try{await new Promise(resolve=>setTimeout(resolve,3));
    let body,mime='text/html';
    if(path.startsWith('/cdjy/')&&req.method==='GET')body=configuration.replaceAll('2026-10-26',date).replace('2027-01-17',date);
    else if(req.method==='GET')body=path.startsWith('/kbcx/')?ttPage:exPage;
    else{mime='application/json';body=JSON.stringify(path.startsWith('/kbcx/')?ttData:grid([]));}
    return {status:200,body,headers:{'Content-Type':mime}};
   }finally{active--;if(isRoom)activeRooms--;}
  }};
  const api=createNativeApi(plugin);await api('/api/connect',{account:'synthetic-account',vpnPassword:'synthetic',jwPassword:'synthetic',manualLogin:false});calls.length=0;
  await api('/api/query-burst',{view,views:['classrooms','timetable','exams']});
  const order=[view,...['timetable','exams','classrooms'].filter(v=>v!==view)];
  await Promise.all(order.map(v=>api('/api/'+(v==='classrooms'?'day':v),v==='classrooms'?{date,building:'11',queryId:'synthetic-s4'}:{})));
  assert.ok(maximum<=4);const rooms=calls.filter(c=>'period'in c);assert.equal(rooms.length,12);assert.deepEqual(rooms.map(c=>c.period).sort((a,b)=>a-b),Array.from({length:12},(_,i)=>i+1));assert.deepEqual(rooms.slice(0,2).map(c=>c.period),[1,2]);
  if(view==='classrooms')assert.deepEqual(calls.slice(0,2).map(c=>c.kind),['room-focus','room-focus']);else assert.equal(calls[0].kind,view);
  const primary=calls.filter(c=>c.method==='POST'&&['timetable','exams'].includes(c.kind));assert.equal(primary.length,2);assert.equal(primary[0].kind,view==='exams'?'exams':'timetable');
  assert.equal(pending,false);
 }}finally{Date.now=oldNow;}
});
