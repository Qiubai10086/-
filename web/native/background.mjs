import {queryIdentity,validQueryResult} from '../query-cache.mjs';

const newer=(incoming,current)=>Number.isFinite(Date.parse(incoming))&&(!Number.isFinite(Date.parse(current))||Date.parse(incoming)>Date.parse(current));
const fullDay=value=>value?.complete===true&&value.fullDay===true&&Array.from({length:12},(_,i)=>value.periods?.[i+1]).every(p=>p?.complete===true&&Array.isArray(p.rooms)&&Number.isFinite(Date.parse(p.checkedAt)));
// Background results never supply sessions/routes or credentials.
export function mergeBackgroundResults(storage,cache,config,result,roomWeek=[]){
  const unchanged={rooms:false,exams:false,backgroundAt:null};
  if(!config?.account||result&&queryIdentity(result)!==queryIdentity(config))return unchanged;
  result??={};
  const roomKey='cev-complete-v1:'+encodeURIComponent(config.account),key=`${result.date}|${result.building}`;
  let snapshots;try{snapshots=JSON.parse(storage.getItem(roomKey)||'{}');}catch{snapshots={};}
  if(!snapshots||typeof snapshots!=='object'||Array.isArray(snapshots))snapshots={};
  let rooms=false,exams=false;
  for(const {date,building,data:day,backgroundAt} of [...roomWeek,{date:result.date,building:result.building,data:result.day,backgroundAt:result.checkedAt}]){
    if(!fullDay(day)||!Number.isFinite(Date.parse(day.completedAt))||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!config.buildings.some(item=>item.value===building))continue;
    const id=date+'|'+building,previous=snapshots[id],periods={...previous?.periods};
    if(previous&&!previous.partialRefresh&&!newer(day.completedAt,previous.completedAt))continue;
    let changed=false;
    for(const [number,period] of Object.entries(day.periods)){
      if(!newer(period.checkedAt,periods[number]?.checkedAt))continue;
      periods[number]=period;changed=true;
    }
    if(!changed)continue;
    snapshots[id]={periods,date,building,completedAt:newer(day.completedAt,previous?.completedAt)?day.completedAt:previous.completedAt,
      firstCheckedAt:Object.values(periods).map(p=>p.checkedAt).sort()[0],partialRefresh:false,backgroundAt:backgroundAt||previous?.backgroundAt};
    rooms=true;
  }
  if(rooms){
    const kept=Object.entries(snapshots).sort((a,b)=>Date.parse(b[1].completedAt)-Date.parse(a[1].completedAt)).slice(0,Math.max(8,config.buildings.length*8));
    storage.setItem(roomKey,JSON.stringify(Object.fromEntries(kept)));
  }
  const exam=result.exams;
  if(validQueryResult('exams',exam)&&newer(exam.checkedAt,cache.get(config,'exams')?.checkedAt)){
    cache.put(config,'exams',{...exam,backgroundAt:result.checkedAt});exams=true;
  }
  const timetable=result.timetable;
  if(validQueryResult('timetable',timetable)&&newer(timetable.checkedAt,cache.get(config,'timetable')?.checkedAt))cache.put(config,'timetable',{...timetable,backgroundAt:result.checkedAt});
  const backgroundAt=[snapshots[key]?.backgroundAt,cache.get(config,'exams')?.backgroundAt,cache.get(config,'timetable')?.backgroundAt].filter(t=>Number.isFinite(Date.parse(t))).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]||null;
  return {rooms,exams,backgroundAt};
}
