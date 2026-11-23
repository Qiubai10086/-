import test from 'node:test';
import assert from 'node:assert/strict';
import {createQueryRefresh,remainingPeriods,nextSchoolBoundary,freshQuery,createRoomRefreshQueue,roomWeekDates,roomDayBatches,freshRoomOpen,schoolWeekStart} from '../web/query-refresh.mjs';
import {createRequestScheduler} from '../web/native/request-scheduler.mjs';
import {createQueryCache,cacheCopy,appCacheCopy} from '../web/query-cache.mjs';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('U29 sends current and next periods first, then only remaining periods in order',()=>{
  const now=Date.parse('2026-11-23T02:22:00Z');
  assert.deepEqual(roomDayBatches('2026-11-23',now),[[3,4],[5,6,7,8,9,10,11,12]]);
  assert.deepEqual(roomDayBatches('2026-11-23',now,true),[[3,4],[1,2,5,6,7,8,9,10,11,12]]);
  assert.deepEqual(roomDayBatches('2026-11-24',now),[[1,2],[3,4,5,6,7,8,9,10,11,12]]);
  assert.deepEqual(roomDayBatches('2026-11-23',Date.parse('2026-11-23T13:36:00Z')),[]);
});
test('U29 classroom entry cache expires at exactly five minutes and the week begins on Monday',()=>{
  const stamp='2026-11-23T02:22:00Z',start=Date.parse(stamp);
  assert.equal(freshRoomOpen(stamp,start+299999),true);
  assert.equal(freshRoomOpen(stamp,start+300000),false);
  assert.equal(freshRoomOpen(stamp,start-1),false);
  assert.equal(schoolWeekStart('2026-11-29'),'2026-11-23');
});
test('App prepares reservations before starting a current-page-first burst, stop cancels pending preparation',async()=>{
 const events=[];let ready;
 const h=setup({beforeBurst:views=>{events.push(['prepare',...views]);return new Promise(resolve=>ready=resolve);},order:values=>['classrooms','timetable','exams'].filter(v=>values.includes(v)),load:async view=>(events.push(['load',view]),{ok:true})});
 h.refresh.start();await flush();assert.deepEqual(events,[['prepare','classrooms','timetable','exams']]);ready();await flush();assert.deepEqual(events.slice(1),[['load','classrooms'],['load','timetable'],['load','exams']]);
 h.refresh.start();await flush();h.refresh.stop();ready();await flush();assert.equal(events.filter(e=>e[0]==='load').length,3);
});
test('App cached copy always identifies the school date, never duplicates age',()=>{
 const time='2026-11-12T00:10:00Z',value=appCacheCopy(time,{now:Date.parse(time)+120000,refreshing:true});
 assert.match(value,/^更新于 今天 \d{2}:\d{2} · 正在刷新$/);assert.match(appCacheCopy(time,{now:Date.parse(time)+25*3600000,refreshing:true}),/^更新于 昨天 \d{2}:\d{2} · 正在刷新$/);assert.ok(!value.includes('分钟前'));
});
for(const outcome of ['skipped','throw','cancel'])test(`pending released when refresh load ${outcome}`,async()=>{
 const scheduler=createRequestScheduler();const h=setup({beforeBurst:views=>scheduler.begin(views),onSettled:view=>scheduler.complete(view),load:async()=>{if(outcome==='throw')throw Error('fixture');if(outcome==='cancel')return new Promise(()=>{});return {skipped:true};}});
 h.refresh.start();await flush();if(outcome==='cancel'){assert.equal(scheduler.snapshot().primaryPending,true);h.refresh.stop();await flush();}
 assert.equal(scheduler.snapshot().primaryPending,false);h.refresh.stop();
});
function setup(extra={}){
  let ms=Date.parse('2026-11-07T03:40:00Z'),hidden=false,next=0;
  const tasks=new Map(),calls=[];
  const refresh=createQueryRefresh({now:()=>ms,hidden:()=>hidden,
    setTimer:(fn,delay)=>{tasks.set(++next,{fn,at:ms+delay});return next;},clearTimer:id=>tasks.delete(id),
    load:async(view,reason)=>{calls.push({view,reason});return {ok:true};},...extra});
  return {refresh,calls,setHidden:v=>{hidden=v;refresh.visibility();},
    async advance(delta){const target=ms+delta;for(;;){const t=[...tasks].sort((a,b)=>a[1].at-b[1].at)[0];if(!t||t[1].at>target)break;ms=t[1].at;tasks.delete(t[0]);t[1].fn();await flush();}ms=target;await flush();},
  };
}
test('open starts all three independently, fast exams do not wait for slow day',async()=>{
  const pending=[],finished=[];
  const h=setup({load:(view)=>view==='exams'?Promise.resolve({ok:true}).then(r=>{finished.push(view);return r;}):new Promise(resolve=>pending.push({view,resolve}))});
  h.refresh.start();await flush();assert.deepEqual(finished,['exams']);assert.equal(pending.length,2);
  for(const p of pending)p.resolve({ok:true});await flush();assert.equal(h.refresh.stats().blocked,false);
});
test('U17 hourly classrooms and exams; timetable remains six hours',async()=>{
  const h=setup();h.refresh.start();await flush();await h.advance(60*60000-1);
  assert.equal(h.calls.length,3);await h.advance(1);
  assert.equal(h.calls.filter(c=>c.view==='classrooms').length,2);
  assert.equal(h.calls.filter(c=>c.view==='exams').length,2);
  assert.equal(h.calls.filter(c=>c.view==='timetable').length,1);
  await h.advance(5*3600000);
  assert.equal(h.calls.filter(c=>c.view==='timetable').length,2);assert.equal(h.calls.filter(c=>c.view==='exams').length,7);
});
test('class boundaries do not bypass the one-hour TTL; remaining periods exclude finished classes',async()=>{
  const calls=[];
  let now=Date.parse('2026-11-07T00:44:59Z'),callback;
  const r=createQueryRefresh({now:()=>now,hidden:()=>false,setTimer:fn=>(callback=fn,1),clearTimer:()=>{},load:async(view,reason)=>(calls.push({view,reason}),{ok:true})});
  r.start();await flush();now+=1000;callback();await flush();
  assert.equal(calls.length,3);assert.equal(calls.at(-1).reason,'open');
  assert.deepEqual(remainingPeriods(now),[2,3,4,5,6,7,8,9,10,11,12]);
  assert.deepEqual(remainingPeriods(Date.parse('2026-11-07T14:00:00Z')),[]);
  assert.ok(nextSchoolBoundary(now)>now);
});
test('hidden/locked pauses requests; resume honours each view TTL',async()=>{
  const h=setup();h.refresh.start();await flush();h.setHidden(true);await h.advance(61*60000);assert.equal(h.calls.length,3);
  h.setHidden(false);await flush();assert.equal(h.calls.length,5);assert.ok(h.calls.slice(3).every(c=>c.reason==='resume'));
  h.setHidden(true);await h.advance(60000);h.setHidden(false);await flush();assert.equal(h.calls.length,5);
});
test('opening hidden waits until visible, even when less than 5 minutes old',async()=>{
  const h=setup();h.setHidden(true);h.refresh.start();await flush();assert.equal(h.calls.length,0);h.setHidden(false);await flush();assert.equal(h.calls.length,3);
});
test('school error stops automatic attempts without aborting independent siblings; manual permits retry',async()=>{
  let fail=true;const calls=[];
  const h=setup({load:async(view,reason)=>{calls.push({view,reason});return view==='exams'&&fail?{error:new Error('captcha')}:{ok:true};}});
  h.refresh.start();await flush();assert.equal(calls.length,3);assert.equal(h.refresh.stats().blocked,true);
  await h.advance(3600000);assert.equal(calls.length,3);h.setHidden(true);h.setHidden(false);await flush();assert.equal(calls.length,3);
  fail=false;h.refresh.manual();await h.advance(1000);assert.ok(calls.length>3);
});
test('stop prevents background work and stale completions do not restart it',async()=>{
  const pending=[],h=setup({load:()=>new Promise(resolve=>pending.push(resolve))});h.refresh.start();h.refresh.stop();pending.forEach(r=>r({ok:true}));await flush();await h.advance(3600000);assert.equal(h.refresh.stats().active,false);
});
test('failed logout/switch can resume the previous cadence without a duplicate full query',async()=>{
  const h=setup();h.refresh.start();await flush();h.refresh.stop();h.refresh.resume();await flush();assert.equal(h.calls.length,3);
  await h.advance(60*60000);assert.equal(h.calls.filter(c=>c.view==='classrooms').length,2);
});
test('per-account/per-term local results; logout clears only current account and active pointer; excludes profile/secrets',()=>{
  const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k),key:i=>[...map.keys()][i],get length(){return map.size;}};
  const cache=createQueryCache(storage),a={account:'fictional-a',defaults:{xnm:'2026',xqm:'3'},week:8,schoolDate:'2026-11-07',minDate:'2026-11-01',maxDate:'2026-12-01',buildings:[],password:'forbidden'},b={...a,account:'fictional-b'};
  const data={complete:true,courses:[],extraCourses:[],checkedAt:new Date().toISOString(),profile:{name:'not-in-results'}};
  cache.put(a,'timetable',data);cache.activate(a);assert.ok(cache.get(a,'timetable'));assert.equal(cache.get(b,'timetable'),null);
  assert.equal(cache.active().password,undefined);assert.equal(cache.get(a,'timetable').profile,undefined);
  assert.equal(cache.get({...a,defaults:{xnm:'2027',xqm:'3'}},'timetable'),null);
  cache.put(b,'timetable',data);cache.remove(a.account);assert.equal(cache.active(),null);assert.equal(cache.get(a,'timetable'),null);assert.ok(cache.get(b,'timetable'));
});
test('stale copy always labels >24h or non-today rooms as old, refreshing is explicit',()=>{
  const now=Date.parse('2026-11-07T00:00:00Z');assert.equal(cacheCopy(new Date(now-120000).toISOString(),{now,refreshing:true}),'2 分钟前更新 · 正在刷新');
  assert.match(cacheCopy(new Date(now-25*3600000).toISOString(),{now}),/^旧数据/);
  assert.match(cacheCopy(new Date(now).toISOString(),{now,old:true}),/^旧数据/);
});

test('U10 fresh caches produce no school burst on open or resume; exact TTL boundaries expire',async()=>{
 const time=Date.parse('2026-11-07T03:40:00Z'),recent=new Date(time-60000).toISOString();const h=setup();
 h.refresh.start({classrooms:recent,timetable:recent,exams:recent});await flush();assert.equal(h.calls.length,0);
 h.setHidden(true);await h.advance(60000);h.setHidden(false);await flush();assert.equal(h.calls.length,0);
 assert.equal(freshQuery('classrooms',recent,time+59*60000),false);assert.equal(freshQuery('timetable',recent,time+6*3600000-60001),true);
 assert.equal(freshQuery('exams',recent,time+59*60000),false);assert.equal(freshQuery('classrooms','invalid',time),false);
 h.refresh.stop();
});

test('U10 newer background caches update cadence before foreground resume without pretending stale data is fresh',async()=>{
 const h=setup();h.refresh.start();await flush();h.setHidden(true);await h.advance(11*60000);
 h.refresh.adopt({classrooms:new Date(Date.parse('2026-11-07T03:40:00Z')+10*60000).toISOString(),exams:'invalid'});h.setHidden(false);await flush();assert.equal(h.calls.length,3);
 await h.advance(59*60000);assert.equal(h.calls.filter(x=>x.view==='classrooms').length,2);h.refresh.stop();
});


test('U17 prioritizes the new building, coalesces a duplicate date and retains queued days after a failure',async()=>{
  const queue=createRoomRefreshQueue(),dates=roomWeekDates('2026-11-18','2026-11-24');
  assert.equal(dates.length,7);
  assert.deepEqual(roomWeekDates('2026-11-23','2026-11-24'),dates.slice(-2));
  const calls=[];let finish;
  queue.prioritize('zhixing');
  const first=queue.add('zhixing',dates[0],()=>{calls.push('zhixing0');return new Promise(resolve=>finish=resolve);});
  const otherDay=queue.add('zhixing',dates[1],()=>{calls.push('zhixing1');return true;});
  assert.equal(queue.add('zhixing',dates[1],()=>assert.fail('duplicate')),otherDay);
  queue.prioritize('siyuan');
  const next=queue.add('siyuan',dates[0],()=>{calls.push('siyuan0');throw Error('pagination incomplete');});
  const check=assert.rejects(next,/pagination/);
  const following=queue.add('siyuan',dates[1],()=>{calls.push('siyuan1');return true;});
  finish(true);
  await Promise.all([first,otherDay,check,following]);
  assert.deepEqual(calls,['zhixing0','siyuan0','siyuan1','zhixing1']);
});
