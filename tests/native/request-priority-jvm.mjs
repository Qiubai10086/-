// JVM drives the actual JS session queue with a fictional SchoolHttp boundary.
import assert from 'node:assert/strict';
import {createSession} from '../../web/native/protocol.mjs';
import {createRequestScheduler,requestPriority} from '../../web/native/request-scheduler.mjs';
const view=process.argv[2],flush=()=>new Promise(resolve=>setImmediate(resolve));
if(view==='table'){console.log(JSON.stringify(Object.fromEntries(['classrooms','timetable','exams'].map(view=>[view,Object.fromEntries(['auth','timetable','exams','room-focus','room-bulk','background'].map(kind=>[kind,requestPriority(kind,view)]))]))));process.exit(0);}
if(!['classrooms','timetable','exams'].includes(view))throw Error('Invalid fictional view');
const starts=[],releases=[];
const scheduler=createRequestScheduler();await scheduler.begin(['timetable','exams'],view);
const session=createSession({request:request=>{starts.push(request.requestKind);return new Promise(resolve=>releases.push(()=>resolve({status:200,body:'{}'})));}},'synthetic',{scheduler});
const blockers=Array.from({length:4},()=>session.request('GET','https://jw.vpn.czjtu.edu.cn/auth-placeholder'));
await flush();
const queued=[
 session.request('POST','https://jw.vpn.czjtu.edu.cn/cdjy/bulk',{jcd:'not-a-period'}),
 session.request('POST','https://jw.vpn.czjtu.edu.cn/kwgl/exams'),
 session.request('POST','https://jw.vpn.czjtu.edu.cn/kbcx/timetable'),
];
// A focused room uses a real school-clock period; pin only the fixture clock.
const oldNow=Date.now;Date.now=()=>Date.parse('2026-11-12T00:10:00Z');
queued.push(session.request('POST','https://jw.vpn.czjtu.edu.cn/cdjy/focus',{jcd:'1'}));Date.now=oldNow;
await flush();
releases.shift()();await flush();const first=starts[4];
assert.equal(first,{classrooms:'room-focus',timetable:'timetable',exams:'exams'}[view]);
// Keep three original slots occupied, so every following start is observable.
for(let i=0;i<4;i++){releases.splice(3,1)[0]?.();await flush();}
releases.splice(0).forEach(release=>release());await Promise.all([...blockers,...queued]);
console.log(JSON.stringify({view,first,order:starts.slice(4),maximum:scheduler.snapshot().active}));
