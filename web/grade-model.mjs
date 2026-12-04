const periods={'3':'1','12':'2','16':'3'};
// Student instruction dates from the 2026–2027 calendar pinned in the school portal.
const schoolTermStarts={'2026|3':'2026-09-07','2026|12':'2027-03-08'};
const day=86400000;
const normalize=value=>String(value??'').normalize('NFKC').replace(/\s+/gu,'').toUpperCase();

export function gradeEntryTime(value){
  const m=/^([0-9]{4})[-/]([0-9]{1,2})[-/]([0-9]{1,2})(?:[ T]([01]?[0-9]|2[0-3]):([0-5][0-9])(?::[0-5][0-9](?:\.[0-9]+)?)?)?$/.exec(value??'');
  if(!m)return null;
  const day=`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;
  const time=Date.parse(day);
  if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==day)return null;
  return m[4]?`${day} ${m[4].padStart(2,'0')}:${m[5]}`:day;
}

export function gradeTerm(year,term){
  year=String(year??'');term=String(term??'');
  if(!/^\d{4}$/.test(year)||!periods[term])return null;
  return {year,term,key:`${year}|${term}`,label:`${year}-${Number(year)+1}学年第${periods[term]}学期`};
}
export const currentGradeTerm=config=>gradeTerm(config?.defaults?.xnm,config?.defaults?.xqm);

export function borderTerms(config,direction){
  const current=currentGradeTerm(config);
  if(!current||!['3','12'].includes(current.term))return null;
  const year=Number(current.year);
  if(direction==='previous')return [gradeTerm(year-(current.term==='3'?1:0),current.term==='3'?'12':'3'),current];
  if(direction==='next')return [current,gradeTerm(year+(current.term==='12'?1:0),current.term==='12'?'3':'12')];
  return null;
}

export function makeupWindow(config,now=Date.now()){
  const current=currentGradeTerm(config);
  const today=Date.parse(`${config?.schoolDate}T00:00:00+08:00`);
  const currentStart=Number.isInteger(config?.week)&&Number.isInteger(config?.weekday)?
    today-((config.week-1)*7+config.weekday-1)*day:NaN;
  for(const direction of ['previous','next']){
    const terms=borderTerms(config,direction);
    if(!terms)continue;
    const opening=Date.parse(`${config.termStarts?.[terms[1].key]??schoolTermStarts[terms[1].key]}T00:00:00+08:00`);
    const startsAt=Number.isFinite(opening)?opening:terms[1].key===current.key?currentStart:NaN;
    if(now>=startsAt-21*day&&now<startsAt+15*day)return {direction,terms,startsAt};
  }
  return null;
}

export function sameGradeCourse(a,b){
  const code=normalize(a?.code),otherCode=normalize(b?.code);
  return Boolean(code&&code===otherCode||normalize(a?.name)&&normalize(a.name)===normalize(b?.name));
}
const courseCode=row=>normalize(row?.code);
const courseName=row=>normalize(row?.name);
function matchCourse(course,rows,sameNameAllowed=true){
  const code=courseCode(course),name=courseName(course);
  const exact=code?rows.find(row=>courseCode(row)===code):null;
  if(exact)return exact;
  if(!name||!sameNameAllowed)return null;
  const candidates=rows.filter(row=>courseName(row)===name&&(!code||!courseCode(row)));
  return candidates.length===1?candidates[0]:null;
}
function uniqueRoster(rows){
  const coded=new Map(),uncoded=new Map();
  for(const row of rows){
    const code=courseCode(row),name=courseName(row);
    if(code&&!coded.has(code))coded.set(code,row);
    else if(!code&&name&&!uncoded.has(name))uncoded.set(name,row);
  }
  const names=new Set([...coded.values()].map(courseName));
  return [...coded.values(),...[...uncoded].filter(([name])=>!names.has(name)).map(([,row])=>row)];
}
export function uniqueGradeRows(rows){
  const enrolled=uniqueRoster(rows);
  return enrolled.map(item=>{
    const candidates=rows.filter(row=>courseCode(item)?courseCode(item)===courseCode(row):courseName(item)===courseName(row));
    return candidates.find(row=>row.score!=null&&!row.failed)??candidates.find(row=>row.score!=null)??item;
  });
}
export function gradeSnapshot(data,previous){
  return {...data,terms:data.terms.map(term=>{
    const old=previous?.terms.find(p=>p.year===term.year&&p.term===term.term);
    const latestEntry=term.rows.map(row=>row.enteredAt).filter(Boolean).sort().at(-1);
    return {...term,latestEntry,rows:uniqueGradeRows(term.rows).map(row=>{
      const prior=matchCourse(row,old?.rows??[]);
      return {...row,fresh:row.score!=null&&Boolean(old&&prior?.score==null)};
    })};
  })};
}
export function gradeCoverage(record,timetable){
  const grades=uniqueGradeRows(record?.rows??[]);
  const scores=grades.filter(row=>row.score!=null);
  const roster=timetable?.complete===true&&Array.isArray(timetable.gradeCourses)?uniqueRoster(timetable.gradeCourses):[];
  const countName=course=>roster.filter(item=>courseName(item)===courseName(course)).length;
  const used=new Set(),pending=[];
  for(const course of roster){
    const allowName=countName(course)===1;
    const score=matchCourse(course,scores,allowName);
    if(score&&!used.has(score))used.add(score);
    else if(!matchCourse(course,record?.voidedCourses??[],allowName))pending.push(course);
  }
  const total=roster.length&&used.size===scores.length?used.size+pending.length:null;
  // An unmatched score is outside the roster only if no unresolved enrolment could match it.
  const uncertain=scores.some(score=>!used.has(score)&&pending.some(course=>courseName(course)&&
    courseName(course)===courseName(score)&&(!courseCode(course)||!courseCode(score))));
  const knownTotal=roster.length&&!uncertain?scores.length+pending.length:null;
  return {issued:scores.length,total,knownTotal,complete:Boolean(record&&total>0&&used.size===total),pending};
}
export function gradeRoster(record,timetable,exams){
  const grades=record?.rows??[];
  const verified=timetable?.complete===true&&Array.isArray(timetable.gradeCourses);
  const pending=verified?gradeCoverage(record,timetable).pending:
    uniqueRoster([...(timetable?.courses??[]),...(exams??[])]).filter(course=>!matchCourse(course,grades));
  return [...grades,...pending.filter(course=>!matchCourse(course,grades))
    .map(course=>({name:course.name,code:course.code,type:'',credits:null,score:null,failed:false}))];
}

export function matchMakeups(data,window,failures){
  if(!window||!failures.length||data?.complete!==true)return [];
  const byOccurrence=new Map();
  for(const {exams} of data.terms){
    for(const exam of exams){
      const date=Date.parse(`${exam.time?.slice(0,10)}T00:00:00+08:00`);
      if(!Number.isFinite(date)||date<window.startsAt-21*day||date>=window.startsAt+15*day)continue;
      if(!failures.some(row=>sameGradeCourse(exam,row)))continue;
      const key=[normalize(exam.name),exam.time,normalize(exam.location)].join('|');
      if(!byOccurrence.has(key))byOccurrence.set(key,{...exam,makeup:true});
    }
  }
  return [...byOccurrence.values()];
}
