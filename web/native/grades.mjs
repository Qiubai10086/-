import {ORIGIN,SchoolError,text,sleep,stamp} from './protocol.mjs';
import {queryRequest} from './query.mjs';
import {fetchRows,fetchExams} from './exams.mjs';
import {gradeTerm,borderTerms,gradeEntryTime} from '../grade-model.mjs';

const index=ORIGIN+'/cjcx/cjcx_cxDgXscj.html?gnmkdm=N305005&layout=default';
const query=ORIGIN+'/cjcx/cjcx_cxXsgrcj.html?doType=query&gnmkdm=N305005';
const read=value=>text(value,'成绩');
const numeric=value=>/^\d+(?:\.\d+)?$/.test(value)?Number(value):null;

export function gradeRow(row){
  if(['是','1','作废','已作废'].includes(read(row.cjsfzf)))return null;
  const name=read(row.kcmc),score=read(row.cj),percentage=numeric(read(row.bfzcj))??numeric(score);
  if(!name)throw new SchoolError('学校成绩记录缺少课程名称，请重新查询','GRADES_UNAVAILABLE');
  const enteredAt=score&&(gradeEntryTime(read(row.cjbdsj))||gradeEntryTime(read(row.tjsj)));
  return {
    name,code:read(row.kch)||read(row.kch_id),type:read(row.kcxzmc),credits:numeric(read(row.xf)),score:score||null,
    failed:Boolean(score)&&(percentage!==null?percentage<60:score==='不及格'),...(enteredAt?{enteredAt}:{}),
  };
}

export async function fetchGrades(session,config,{pause=sleep}={}){
  const deadline=Date.now()+50000;
  await queryRequest(session,'成绩',index,index,null,deadline);
  const current=gradeTerm(config.defaults.xnm,config.defaults.xqm);
  const terms=new Map([[current.key,{...current,rows:[]}]]);
  for(const row of await fetchRows(session,query,{xnm:'',xqm:'',kcbj:''},deadline,pause,{kind:'成绩',index})){
    if(row.xh!=null&&row.xh!==''&&String(row.xh)!==String(config.account))throw new SchoolError('学校返回的成绩账号不一致，请重新连接学校','AUTH_REQUIRED');
    const term=gradeTerm(read(row.xnm),read(row.xqm)),grade=gradeRow(row);
    if(!term)throw new SchoolError('学校成绩记录学期无效，请重新查询','GRADES_UNAVAILABLE');
    if(!terms.has(term.key))terms.set(term.key,{...term,rows:[]});
    const record=terms.get(term.key);
    if(grade)record.rows.push(grade);
    else{
      const name=read(row.kcmc),code=read(row.kch)||read(row.kch_id);
      if(name||code)(record.voidedCourses??=[]).push({name,code});
    }
  }
  return {complete:true,terms:[...terms.values()],checkedAt:stamp()};
}

export async function fetchMakeupExams(session,config,direction){
  const terms=borderTerms(config,direction);
  if(!terms)throw new SchoolError('补考学期无效','INVALID_REQUEST');
  const results=[];
  for(const {year,term} of terms)results.push({year,term,...await fetchExams(session,config,{year,term,scheduledOnly:true})});
  return {complete:true,terms:results,checkedAt:stamp()};
}
