const periods={'3':'1','12':'2','16':'3'};
// Student instruction dates from the 2026–2027 calendar pinned in the school portal.
const schoolTermStarts={'2026|3':'2026-09-07','2026|12':'2027-03-08'};
const day=86400000;
const normalize=value=>String(value??'').normalize('NFKC').replace(/\s+/gu,'').toUpperCase();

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
export function uniqueGradeRows(rows){
  const kept=[];
  for(const row of rows){
    const at=kept.findIndex(item=>sameGradeCourse(item,row));
    if(at<0)kept.push(row);
    else if((kept[at].score==null&&row.score!=null)||(kept[at].failed&&row.score!=null&&!row.failed))kept[at]=row;
  }
  return kept;
}
export function gradeSnapshot(data,previous){
  return {...data,terms:data.terms.map(term=>{
    const old=previous?.terms.find(p=>p.year===term.year&&p.term===term.term);
    return {...term,rows:uniqueGradeRows(term.rows).map(row=>{
      const prior=old?.rows.find(item=>sameGradeCourse(item,row));
      return {...row,fresh:row.score!=null&&Boolean(old&&prior?.score==null)};
    })};
  })};
}
export function gradeRoster(record,timetable,exams){
  const grades=record?.rows??[],knownNames=[...(timetable?.courses??[]),...(exams??[])];
  const pending=uniqueGradeRows(knownNames.filter(course=>course?.name&&!grades.some(grade=>sameGradeCourse(course,grade))))
    .map(course=>({name:course.name,code:course.code,type:'',credits:null,score:null,failed:false}));
  return [...grades,...pending];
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
