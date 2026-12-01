import {queryIdentity,validQueryResult} from '../query-cache.mjs';

const newer=(incoming,current)=>Number.isFinite(Date.parse(incoming))&&(!Number.isFinite(Date.parse(current))||Date.parse(incoming)>Date.parse(current));
const fullDay=value=>value?.complete===true&&value.fullDay===true&&Array.from({length:12},(_,i)=>value.periods?.[i+1]).every(p=>p?.complete===true&&Array.isArray(p.rooms)&&Number.isFinite(Date.parse(p.checkedAt)));
// Background results never supply sessions/routes or credentials.
export function mergeBackgroundResults(storage,cache,config,result){
  const unchanged={rooms:false,exams:false,backgroundAt:null};
  if(!config?.account||!result||queryIdentity(result)!==queryIdentity(config))return unchanged;
  const roomKey='cev-complete-v1:'+encodeURIComponent(config.account),key=`${result.date}|${result.building}`;
  let snapshots;try{snapshots=JSON.parse(storage.getItem(roomKey)||'{}');}catch{snapshots={};}
  if(!snapshots||typeof snapshots!=='object'||Array.isArray(snapshots))snapshots={};
  const day=result.day;let rooms=false,exams=false;
  if(fullDay(day)&&/^\d{4}-\d{2}-\d{2}$/.test(result.date)&&typeof result.building==='string'&&config.buildings.some(b=>b.value===result.building)&&newer(day.completedAt,snapshots[key]?.completedAt)){
    snapshots[key]={periods:day.periods,date:result.date,building:result.building,completedAt:day.completedAt,firstCheckedAt:Object.values(day.periods).map(p=>p.checkedAt).sort()[0],partialRefresh:false,backgroundAt:result.checkedAt};
    const kept=Object.entries(snapshots).sort((a,b)=>Date.parse(b[1].completedAt)-Date.parse(a[1].completedAt)).slice(0,Math.max(8,config.buildings.length*8));
    storage.setItem(roomKey,JSON.stringify(Object.fromEntries(kept)));rooms=true;
  }
  const exam=result.exams;
  if(validQueryResult('exams',exam)&&newer(exam.checkedAt,cache.get(config,'exams')?.checkedAt)){
    cache.put(config,'exams',{...exam,backgroundAt:result.checkedAt});exams=true;
  }
  const timetable=result.timetable;
  if(validQueryResult('timetable',timetable)&&newer(timetable.checkedAt,cache.get(config,'timetable')?.checkedAt))cache.put(config,'timetable',{...timetable,backgroundAt:result.checkedAt});
  for(const kind of ['grades','makeups']){
    const incoming=result[kind],current=cache.get(config,kind);
    if(!validQueryResult(kind,incoming)||!newer(incoming.checkedAt,current?.checkedAt))continue;
    if(kind==='grades'&&current){
      const terms=[...incoming.terms,...current.terms.filter(term=>!incoming.terms.some(row=>row.year===term.year&&row.term===term.term))];
      cache.put(config,kind,{...incoming,terms});
    }else cache.put(config,kind,incoming);
    exams=true;
  }
  const backgroundAt=[snapshots[key]?.backgroundAt,cache.get(config,'exams')?.backgroundAt,cache.get(config,'timetable')?.backgroundAt].filter(t=>Number.isFinite(Date.parse(t))).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]||null;
  return {rooms,exams,backgroundAt};
}
