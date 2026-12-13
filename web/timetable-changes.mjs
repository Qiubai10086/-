const dayMs=86400000;
const chinaOffset=8*60*60*1000;
const dateMs=value=>Date.parse(value+'T00:00:00Z');
const text=value=>String(value??'').trim();

export function timetableChangeWeek(config,now=Date.now()){
  const today=new Date(now+chinaOffset).toISOString().slice(0,10);
  return config.week+Math.floor(((dateMs(today)-dateMs(config.schoolDate))/dayMs+config.weekday-1)/7);
}

function occurrence(course,week){
  if(!Number.isInteger(course.weekday)||course.weekday<1||course.weekday>7||!Array.isArray(course.periods)||!course.periods.length||
     course.periods.some(period=>!Number.isInteger(period)||period<1||period>12))return null;
  const periods=[...new Set(course.periods)].sort((a,b)=>a-b);
  const time=[course.weekday,...periods].join(',');
  const location=text(course.location),teacher=text(course.teacher);
  return {course,week,time,location,teacher,id:JSON.stringify([week,text(course.name),time,location,teacher])};
}

function occurrences(data,minWeek){
  const result=new Map();
  for(const course of data.courses){
    for(const week of new Set(Array.isArray(course.weeks)?course.weeks:[])){
      if(!Number.isInteger(week)||week<minWeek)continue;
      const row=occurrence(course,week);
      if(!row)continue;
      const key=JSON.stringify([week,text(course.name)]);
      if(!result.has(key))result.set(key,[]);
      result.get(key).push(row);
    }
  }
  for(const group of result.values())group.sort((a,b)=>a.course.weekday-b.course.weekday||
    Math.min(...a.course.periods)-Math.min(...b.course.periods));
  return result;
}

// Match exact occurrences first, then time, then day, then remaining occurrences
// of the same subject in the same week. Pair a cross-week move only when
// exactly one old and one new occurrence remain for the subject.
// Keep this in step with ReminderPlan.courseChanges.
export function advanceTimetableChanges(previous,next,config){
  if(!previous)return [];
  const minWeek=timetableChangeWeek(config,Date.parse(next.checkedAt));
  const old=occurrences(previous,minWeek),fresh=occurrences(next,minWeek);
  const active=new Set([...fresh.values()].flatMap(group=>group.map(row=>row.id)));
  const marks=new Map((previous.courseChanges||[]).filter(mark=>mark.week>=minWeek&&
    (mark.kind==='cancelled'?!active.has(mark.id):active.has(mark.id))).map(mark=>[mark.id,mark]));
  const unmatched=new Map();
  function collect(row,side){
    const name=text(row.course.name);
    if(!unmatched.has(name))unmatched.set(name,{before:[],after:[]});
    unmatched.get(name)[side].push(row);
  }
  const record=(before,after)=>{
    const current=after||before;
    const fields=before&&after?['time','location','teacher'].filter(field=>before[field]!==after[field]||
      field==='time'&&before.week!==after.week):[];
    if(before&&after&&!fields.length)return;
    marks.set(current.id,{id:current.id,week:current.week,kind:!before?'new':!after?'cancelled':'changed',
      before:before?.course,after:after?.course,beforeWeek:before?.week,fields,detectedAt:next.checkedAt});
  };
  for(const key of new Set([...old.keys(),...fresh.keys()])){
    const before=[...(old.get(key)||[])],after=[...(fresh.get(key)||[])];
    for(const matches of [(a,b)=>a.id===b.id,(a,b)=>a.time===b.time,
      (a,b)=>a.course.weekday===b.course.weekday,()=>true]){
      for(let i=0;i<before.length;){
        const j=after.findIndex(row=>matches(before[i],row));
        if(j<0){i++;continue;}
        record(before.splice(i,1)[0],after.splice(j,1)[0]);
      }
    }
    for(const row of before)collect(row,'before');
    for(const row of after)collect(row,'after');
  }
  for(const {before,after} of unmatched.values()){
    if(before.length===1&&after.length===1)record(before[0],after[0]);
    else{
      for(const row of before)record(row,null);
      for(const row of after)record(null,row);
    }
  }
  return [...marks.values()];
}

export function projectTimetable(data,config,week,now=Date.now()){
  if(week<timetableChangeWeek(config,now)||!data.courseChanges?.length)return data;
  const changes=new Map(data.courseChanges.filter(mark=>mark.week===week).map(mark=>[mark.id,mark]));
  if(!changes.size)return data;
  const courses=data.courses.map(course=>{
    const mark=Array.isArray(course.weeks)&&course.weeks.includes(week)&&changes.get(occurrence(course,week)?.id);
    return mark?{...course,mark}:course;
  });
  for(const mark of changes.values())if(mark.kind==='cancelled')courses.push({...mark.before,weeks:[week],mark});
  return {...data,courses};
}

