import {mountGrades} from './grade-view.mjs';

const states=['regular','finished','all','makeup','reminder'];
const updatedAt='2027-01-14T18:40:00+08:00';
const makeupCheckedAt='2027-02-21T10:00:00+08:00';
const makeupTermStart='2027-03-01T00:00:00+08:00';
const current={
  label:'2026–2027 学年第一学期',
  rows:[
    {name:'运输组织基础', code:'U33-01', type:'必修', credits:3, score:'56', fresh:true},
    {name:'工程测量', type:'必修', credits:2, score:'不及格'},
    {name:'工程制图与计算机辅助设计', type:'必修', credits:2.5, score:'良好', fresh:true},
    {name:'概率论与数理统计', type:'必修', credits:3, score:'86'},
    {name:'城市交通导论', type:'选修', credits:1.5, score:'82'},
    {name:'大学体育', type:'必修', credits:1, score:'通过'},
    {name:'交通设计实践', type:'必修', credits:2, score:null},
    {name:'现代物流概论', type:'选修', credits:2, score:null},
  ],
};
const previous={
  label:'2025–2026 学年第二学期',
  rows:[
    {name:'应用数学', type:'必修', credits:3, score:'89'},
    {name:'机械基础实训', type:'必修', credits:2, score:'优秀'},
    {name:'沟通与写作', type:'选修', credits:2, score:'合格'},
  ],
};
const numberScore=score=>/^\d+(?:\.\d+)?$/.test(score)?Number(score):null;
export function isU33Failed(row){
  const score=String(row.score??'').trim(),number=numberScore(score);
  return score==='不及格'||(number!==null&&number<60);
}
const normalizeCourse=value=>String(value??'').normalize('NFKC').replace(/\s+/gu,'').toUpperCase();
function sameCourse(exam,grade){
  const examCode=normalizeCourse(exam.code),gradeCode=normalizeCourse(grade.code);
  if(examCode&&gradeCode)return examCode===gradeCode;
  const name=normalizeCourse(exam.name);
  return name!==''&&name===normalizeCourse(grade.name);
}
export function matchU33Exams(currentTerm,previousTerm,grades,termStart){
  const failed=grades.filter(isU33Failed);
  const opening=Date.parse(termStart),window=14*24*60*60*1000;
  const foundAroundOpening=exam=>{
    const seen=Date.parse(exam.seenAt);
    return Math.abs(seen-opening)<=window&&Date.parse(exam.start)>=seen;
  };
  const byOccurrence=new Map();
  for(const exam of [...currentTerm,...previousTerm.filter(foundAroundOpening)]){
    const key=JSON.stringify([normalizeCourse(exam.name),exam.start,exam.end,exam.location]);
    if(!byOccurrence.has(key))byOccurrence.set(key,{
      ...exam,makeup:foundAroundOpening(exam)&&failed.some(grade=>sameCourse(exam,grade)),
    });
  }
  return [...byOccurrence.values()];
}

export function prepareU33(samples,key){
  if(!states.includes(key))return null;
  const isFinished=key==='finished'||key==='all';
  const hasMakeups=key==='makeup';
  const data=samples['/api/exams'];
  let makeupIndexes=new Set();
  if(isFinished){
    data.exams=data.exams.filter(exam=>/^\d{4}-\d{2}-\d{2}/.test(exam.time));
    data.checkedAt=updatedAt;
  }
  if(hasMakeups){
    const previousTermExams=[
      {name:'运输组织基础',code:'U33-01',start:'2027-03-03T09:00:00+08:00',end:'2027-03-03T10:30:00+08:00',location:'示例楼 A203',seenAt:makeupCheckedAt},
      {name:'运输组织基础',code:'U33-01',start:'2027-01-04T09:00:00+08:00',end:'2027-01-04T10:30:00+08:00',location:'示例楼 A203',seenAt:'2026-12-20T10:00:00+08:00'},
    ];
    const currentTermExams=[
      {name:'工程测量',start:'2027-03-05T14:00:00+08:00',end:'2027-03-05T15:30:00+08:00',location:'示例楼 C402',seenAt:makeupCheckedAt},
      {name:'应用统计',start:'2027-03-08T14:00:00+08:00',end:'2027-03-08T15:30:00+08:00',location:'示例楼 A302',seenAt:makeupCheckedAt},
    ];
    const exams=matchU33Exams(currentTermExams,previousTermExams,current.rows,makeupTermStart);
    makeupIndexes=new Set(exams.flatMap((exam,index)=>exam.makeup?[index]:[]));
    // The original exam list accepts a school display string rather than ISO timestamps.
    data.exams=exams.map(exam=>({...exam,
      time:`${exam.start.slice(0,10)} ${exam.start.slice(11,16)}–${exam.end.slice(11,16)}`,
    }));
    data.checkedAt=makeupCheckedAt;
    data.termLabel='2026–2027 学年第二学期';
    samples['/api/config']={...samples['/api/config'],semesterStart:'2027-03-01',week:1,schoolDate:'2027-03-01'};
  }
  return {key,isFinished,hasMakeups,now:isFinished?updatedAt:hasMakeups?'2027-03-01T10:15:00+08:00':null,makeupIndexes,checkedAt:data.checkedAt};
}

export function mountU33(state){
  const term=state.key==='regular'||state.key==='reminder'?{...current,rows:current.rows.map(row=>({...row,score:null,fresh:false}))}:current;
  const gradeTerms=state.hasMakeups?[{label:'2026–2027 学年第二学期',rows:[]},term]:[term,previous];
  mountGrades({...state,gradeTerms:gradeTerms.map(item=>({...item,rows:item.rows.map(row=>({...row,failed:isU33Failed(row)}))})),updatedAt,makeupCheckedAt,latestGradeEntry:'2027-01-14 17:30',gradeProgress:{issued:6,total:8},demo:true});
}
