import {periodStarts,periodEnds} from './schedule-axis.mjs';
export const PERIOD_STARTS=periodStarts;
export const PERIOD_ENDS=periodEnds;
export const CLASSROOM_TIMES=periodStarts.map((start,i)=>[start,periodEnds[i]]);
const minutes=value=>Number(value.slice(0,2))*60+Number(value.slice(3));
const ranges=CLASSROOM_TIMES.map(([start,end])=>[minutes(start),minutes(end)]);

// Lesson positions are zero based. A gap carries its own progress so the
// renderer interpolates between the preceding row's bottom and next row's top,
// including the lunch/evening spacing. Outside school hours there is no line.
export function schoolClock(instant=new Date(),selectedDate){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(instant).map(({type,value})=>[type,value]));
  const date=`${parts.year}-${parts.month}-${parts.day}`;
  const minute=Number(parts.hour)*60+Number(parts.minute)+Number(parts.second)/60;
  if(selectedDate&&selectedDate!==date)return {...classroomClockAtMinute(minute,date),phase:selectedDate>date?'future':'past',nextPeriod:selectedDate>date?1:13,line:null,isToday:false,comparable:false,period:null,currentPeriod:null,progress:0,position:null};
  return {...classroomClockAtMinute(minute,date),isToday:true};
}

// The desktop inspection line uses the exact same lesson/gap mapping as now.
export function classroomClockAtMinute(minute,date=''){
  const base={date,minute,isToday:false,comparable:true,period:null,currentPeriod:null,progress:0,position:null,nextPeriod:null,line:null};
  if(minute<ranges[0][0])return {...base,phase:'before',nextPeriod:1};
  for(let i=0;i<ranges.length;i++){
    const [start,end]=ranges[i];
    if(minute>=start&&minute<end){
      const progress=(minute-start)/(end-start);
      return {...base,phase:'lesson',period:i+1,currentPeriod:i+1,progress,position:i+progress,nextPeriod:i+1,line:{period:i+1,progress}};
    }
    const next=ranges[i+1]?.[0];
    if(next!==undefined&&minute>=end&&minute<next)return {...base,phase:'break',position:i+1,nextPeriod:i+2,line:{afterPeriod:i+1,progress:(minute-end)/(next-end)}};
  }
  return {...base,phase:'after',nextPeriod:13};
}

export function snapClassroomMinute(minute){
  return ranges.flat().reduce((best,value)=>Math.abs(value-minute)<Math.abs(best-minute)?value:best,ranges[0][0]);
}
export function classroomTimeLabel(minute){
  const rounded=Math.max(0,Math.min(1439,Math.floor(minute)));
  return `${String(Math.floor(rounded/60)).padStart(2,'0')}:${String(rounded%60).padStart(2,'0')}`;
}
export function classroomStatusAt(room,clock){
  const period=clock.period??clock.nextPeriod;
  if(clock.phase==='after'||!period||period>12)return {state:'free',text:'空闲'};
  const cell=room.cells[period-1];
  if(cell==='unknown')return {state:'unknown',text:'待查询'};
  if(cell!=='free')return {state:'busy',text:'有课'};
  const span=room.spans.find(span=>span.free&&span.start<=period&&span.end>=period);
  return {state:'free',text:`空闲至 ${CLASSROOM_TIMES[span.end-1][1]}`};
}

const priorityBuildings=['知行楼','思源楼','通方楼'];
export function orderedRoomBuildings(buildings=[]){
  const rank=building=>{const i=priorityBuildings.indexOf(building.text?.trim());return i<0?priorityBuildings.length:i;};
  return [...buildings].sort((a,b)=>rank(a)-rank(b));
}

function roomOrder(name){
  const normalized=String(name??'').normalize('NFKC');
  const match=normalized.match(/([A-Z])?[-－]?\s*(\d{3,5})(?!\d)/i);
  if(!match)return {floor:Infinity,wing:'',number:Infinity};
  const number=Number(match[2]);
  return {floor:Math.floor(number/100),wing:match[1]?.toUpperCase()||'',number};
}

function compareRoomNumbers(a,b){
  const first=roomOrder(a.name),second=roomOrder(b.name);
  return first.floor-second.floor||first.wing.localeCompare(second.wing)||first.number-second.number
    ||a.name.localeCompare(b.name,'zh-CN',{numeric:true})||String(a.code).localeCompare(String(b.code));
}

function firstRoomPeriod(clock){
  return clock.isToday===false?1:Math.min(13,clock.currentPeriod??clock.period??clock.nextPeriod??1);
}

export function roomFilterEmptyMessage(periods,minimum,clock){
  const from=firstRoomPeriod(clock),remaining=Math.max(0,13-from);
  const complete=remaining<minimum||Array.from({length:remaining},(_,i)=>periods[from+i])
    .every(period=>period?.complete===true&&Array.isArray(period.rooms));
  if(!complete)return '尚无可确认的空闲结果';
  return `${clock.isToday?'今天剩下的时间':'当天'}没有连续 ${minimum} 节空闲的教室`;
}

export function classroomRows(periods,{favorites=new Set(),minimum=1,catalog=[],clock={period:null,progress:0,nextPeriod:1}}={}){
  const favoriteCodes=new Set(favorites),rooms=new Map(catalog.map(room=>[room.code,{...room}]));
  const known=Array.from({length:12},(_,i)=>periods[i+1]?.complete===true&&Array.isArray(periods[i+1].rooms));
  for(let p=1;p<=12;p++)if(known[p-1])for(const room of periods[p].rooms)if(!rooms.has(room.code))rooms.set(room.code,{...room});
  const rows=[],from=firstRoomPeriod(clock);
  for(const room of rooms.values()){
    const cells=known.map((complete,i)=>!complete?'unknown':periods[i+1].rooms.some(item=>item.code===room.code)?'free':'unavailable');
    const free=new Set(cells.flatMap((state,i)=>state==='free'?[i+1]:[])),spans=[];
    let longestFree=0;
    for(let start=1;start<=12;){
      const state=cells[start-1];let end=start;
      while(end<12&&cells[end]===state)end++;
      const length=state==='free'?Math.max(0,end-Math.max(start,from)+1):0;
      longestFree=Math.max(longestFree,length);
      spans.push({start,end,free:state==='free',known:state!=='unknown',matches:state==='free'&&(minimum===1||length>=minimum)});
      start=end+1;
    }
    if(minimum>1&&longestFree<minimum)continue;
    const favorite=favoriteCodes.has(room.code),current=clock.period;
    const active=current?spans.find(span=>span.free&&span.start<=current&&span.end>=current):null;
    const remaining=active?active.end-current+1-(clock.progress||0):0;
    const lower=clock.nextPeriod??1;
    const upcoming=spans.find(span=>span.free&&span.end>=lower);
    const nextStart=active?null:upcoming?Math.max(lower,upcoming.start):null;
    const freePeriods=cells.slice(from-1).filter(state=>state==='free').length;
    const firstFreeSpan=spans.find(span=>span.free&&span.end>=from);
    const firstFreePeriod=firstFreeSpan?Math.max(from,firstFreeSpan.start):13;
    const firstFreeLength=firstFreeSpan?firstFreeSpan.end-firstFreePeriod+1:0;
    const futureUnknown=cells.slice(Math.max(0,lower-1)).includes('unknown');
    const group=active?(favorite?0:1):nextStart!==null?2:3;
    const availability=active?'now':nextStart!==null?'later':futureUnknown?'unknown':free.size?'none-left':'none-today';
    rows.push({...room,free,cells,spans,favorite,freePeriods,longestFree,firstFreePeriod,firstFreeLength,group,remaining,nextStart,nowFree:Boolean(active),availableUntil:active?.end??null,availability});
  }
  return rows.sort((a,b)=>a.firstFreePeriod-b.firstFreePeriod
    ||b.firstFreeLength-a.firstFreeLength
    ||Number(b.favorite)-Number(a.favorite)||compareRoomNumbers(a,b));
}

export function classroomPage(rows,page=1,pageSize=10){
  if(!Number.isInteger(pageSize)||pageSize<1)throw new RangeError('每页教室数必须为正整数');
  const totalPages=Math.max(1,Math.ceil(rows.length/pageSize));
  const current=Math.max(1,Math.min(Number.isInteger(page)?page:1,totalPages));
  return {rows:rows.slice((current-1)*pageSize,current*pageSize),page:current,totalPages,total:rows.length,pageSize};
}
