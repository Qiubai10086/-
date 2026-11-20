import {schoolClock} from '../classrooms-data.mjs';

const views=new Set(['classrooms','timetable','exams']);
const room=kind=>kind==='room-focus'||kind==='room-bulk';
const key=(method,url)=>method+' '+new URL(url).pathname;
export function requestKind(method,url,data,now=Date.now()){
 const path=new URL(url).pathname;
 if(path.startsWith('/kbcx/')||path.startsWith('/xssygl/')||path.startsWith('/jssygl/'))return 'timetable';
 if(path.startsWith('/kwgl/'))return 'exams';
 if(method==='POST'&&path.startsWith('/cdjy/')){const clock=schoolClock(new Date(now)),first=clock.period??clock.nextPeriod;const period=Math.log2(Number(data?.jcd))+1;return first<=12&&(period===first||period===first+1)?'room-focus':'room-bulk';}
 return 'auth';
}
export function requestPriority(kind,view){
 if(kind==='auth')return -1;
 if(view==='classrooms'){if(kind==='room-focus')return 0;return {timetable:1,exams:2,'room-bulk':3,background:4}[kind]??4;}
 if(kind===view)return 0;
 return {timetable:1,exams:1,'room-focus':2,'room-bulk':3,background:4}[kind]??4;
}
/** Four slots; pending room work can never occupy the two primary reservations. */
export function createRequestScheduler({limit=4,view='classrooms',configure=async()=>{},setTimer=setTimeout,clearTimer=clearTimeout}={}){
 let active=0,activeRooms=0,sequence=0,failure=null,previous='';const queue=[],pending=new Set(),expected=new Map(),deadlines=new Map();
 function complete(kind){clearTimer(deadlines.get(kind));deadlines.delete(kind);if(pending.delete(kind)){expected.delete(kind);update();}}
 const context=()=>({view,primaryPending:pending.size>0});
 function publish(){const value=context(),serialized=JSON.stringify(value);if(serialized===previous)return Promise.resolve();previous=serialized;
  return Promise.resolve(configure(value)).catch(error=>{failure=error;pump();throw error;});
 }
 function update(){void publish().catch(()=>{});pump();}
 function pump(){
  if(failure){for(const ticket of queue.splice(0))ticket.reject(failure);return;}
  while(active<limit){
   const candidates=queue.filter(t=>!room(t.kind)||!pending.size||activeRooms<2).sort((a,b)=>requestPriority(a.kind,view)-requestPriority(b.kind,view)||a.order-b.order);
   const ticket=candidates[0];if(!ticket)return;queue.splice(queue.indexOf(ticket),1);active++;if(room(ticket.kind))activeRooms++;
   Promise.resolve().then(ticket.run).then(ticket.resolve,ticket.reject).finally(()=>{active--;if(room(ticket.kind))activeRooms--;pump();});
  }
 }
 return {
  async begin(kinds,nextView=view){if(!views.has(nextView)||!Array.isArray(kinds)||kinds.some(kind=>!views.has(kind)))throw Error('Invalid request view');view=nextView;for(const kind of kinds)if(['timetable','exams'].includes(kind)){pending.add(kind);expected.delete(kind);clearTimer(deadlines.get(kind));const timer=setTimer(()=>complete(kind),15000);timer?.unref?.();deadlines.set(kind,timer);}await publish();pump();},
  async setView(next){if(!views.has(next))throw Error('Invalid request view');view=next;await publish();pump();},
  expect(kind,urls){if(pending.has(kind))expected.set(kind,new Set(urls.map(url=>key('POST',url))));},
  sent(method,url){const token=key(method,url);for(const [kind,items] of expected)if(items.delete(token)&&!items.size)complete(kind);},
  complete,
  kind:requestKind,
  run(kind,run){return new Promise((resolve,reject)=>{queue.push({kind,run,resolve,reject,order:++sequence});pump();});},
  snapshot:()=>({...context(),active,activeRooms,queued:queue.map(t=>t.kind)}),
 };
}
