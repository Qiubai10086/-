import {periodStarts,periodEnds} from './schedule-axis.mjs';
const minute=60000;
export const queryIntervals={classrooms:10*minute,timetable:6*60*minute,exams:6*60*minute};
export function freshQuery(view,stamp,now=Date.now()){const time=typeof stamp==='number'?stamp:Date.parse(stamp);return Number.isFinite(time)&&now>=time&&now-time<queryIntervals[view];}
export const schoolDate=ms=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
const clock=ms=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(ms));
export function remainingPeriods(ms){const time=clock(ms);return periodEnds.flatMap((end,i)=>end>time?[i+1]:[]);}
export function nextSchoolBoundary(ms){
  const date=schoolDate(ms);
  const boundaries=[...periodStarts,...periodEnds,'24:00'].map(time=>Date.parse(`${date}T${time}:00+08:00`));
  return Math.min(...boundaries.filter(time=>time>ms));
}
// One owner for automatic query cadence. Hidden pages never start school work.
export function createQueryRefresh({load,beforeBurst,onSettled,order=values=>values,now=()=>Date.now(),hidden=()=>document.hidden,setTimer=setTimeout,clearTimer=clearTimeout,onDayChange=()=>{},onBlocked=()=>{}}){
  let timer=null,active=false,blocked=false,epoch=0,day='',boundary=0,needsOpen=false;
  const updated={},busy=new Set(),preparing=new Set(),counts={day:0,timetable:0,exams:0},events=[];
  const intervals=queryIntervals;
  function clear(){if(timer!==null)clearTimer(timer);timer=null;}
  function release(view){if(onSettled)Promise.resolve().then(()=>onSettled(view)).catch(error=>{if(active){blocked=true;clear();onBlocked(error);}});}
  function schedule(){
    clear();if(!active||blocked||hidden())return;
    const time=now(),due=Math.min(boundary,...Object.entries(intervals).map(([view,interval])=>(updated[view]??time)+interval));
    timer=setTimer(tick,Math.max(1000,due-time));
  }
  async function run(view,reason){
    if(!active||hidden()||busy.has(view)||(blocked&&reason!=='open')){release(view);return;}
    const id=epoch;busy.add(view);
    try{
      const result=await load(view,reason);
      if(id!==epoch)return;
      if(result?.ok)updated[view]=now();
      else if(result?.error){blocked=true;onBlocked(result.error);}
    }catch(error){if(id===epoch){blocked=true;onBlocked(error);}}
    finally{if(id===epoch){release(view);busy.delete(view);schedule();}}
  }
  function launch(values,reason){
    if(!active||blocked||hidden())return;
    const selected=order(values.filter(view=>!busy.has(view)&&!preparing.has(view))),id=epoch;
    if(!selected.length)return;
    selected.forEach(view=>preparing.add(view));
    const send=()=>{if(id!==epoch)return;selected.forEach(view=>preparing.delete(view));if(active&&!blocked&&!hidden())for(const view of selected)void run(view,typeof reason==='function'?reason(view):reason);else selected.forEach(release);};
    if(beforeBurst)Promise.resolve().then(()=>id===epoch&&active?beforeBurst(selected):undefined).then(send,error=>{if(id===epoch){selected.forEach(view=>{preparing.delete(view);release(view);});blocked=true;clear();onBlocked(error);}});
    else send();
  }
  function tick(){
    clear();if(!active||blocked||hidden())return;
    const time=now();
    if(schoolDate(time)!==day){stop();onDayChange();return;}
    const atBoundary=time>=boundary;if(atBoundary)boundary=nextSchoolBoundary(time);
    launch(['exams','timetable','classrooms'].filter(view=>!freshQuery(view,updated[view],time)),view=>atBoundary&&view==='classrooms'?'boundary':'interval');
    schedule();
  }
  function stop(){for(const view of new Set([...busy,...preparing]))release(view);epoch++;active=false;clear();busy.clear();preparing.clear();}
  function start(values={}){
    stop();active=true;blocked=false;needsOpen=hidden();day=schoolDate(now());boundary=nextSchoolBoundary(now());
    for(const view of Object.keys(intervals))updated[view]=Number.isFinite(Date.parse(values[view]))?Date.parse(values[view]):0;
    // Website keeps its existing order; the App reserves current-page slots first.
    launch(['exams','timetable','classrooms'].filter(view=>!freshQuery(view,updated[view],now())),'open');
    schedule();
  }
  return {start,stop,
    resume(){active=true;schedule();},
    visibility(){
      clear();if(!active||blocked||hidden())return;
      if(schoolDate(now())!==day){stop();onDayChange();return;}
      boundary=nextSchoolBoundary(now());
      if(needsOpen){needsOpen=false;launch(['exams','timetable','classrooms'].filter(view=>!freshQuery(view,updated[view],now())),'open');schedule();return;}
      launch(['exams','timetable','classrooms'].filter(view=>!freshQuery(view,updated[view],now())),'resume');
      schedule();
    },
    adopt(values){for(const [view,stamp] of Object.entries(values)){const time=Date.parse(stamp);if(view in intervals&&Number.isFinite(time)&&time<=now()&&time>(updated[view]??0))updated[view]=time;}schedule();},
    success(view){updated[view]=now();schedule();},
    failure(error){if(active){blocked=true;clear();onBlocked(error);}},
    manual(){if(active){blocked=false;schedule();}},
    record(endpoint){if(endpoint in counts){counts[endpoint]++;events.push({endpoint,at:now()});if(events.length>30)events.shift();}},
    stats:()=>({active,blocked,hidden:hidden(),counts:{...counts},events:[...events],updated:{...updated}}),
  };
}
