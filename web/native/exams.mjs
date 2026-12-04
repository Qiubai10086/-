// Port of tools/exams_client.py, retaining unarranged examinations.
import {ORIGIN,SchoolError,text,isObject,sleep,stamp} from './protocol.mjs';
import {queryRequest} from './query.mjs';
export const INDEX_URL=ORIGIN+'/kwgl/kscx_cxXsksxxIndex.html?gnmkdm=N358105&layout=default';
export const QUERY_URL=ORIGIN+'/kwgl/kscx_cxXsksxxIndex.html?doType=query&gnmkdm=N358105';
export const UNARRANGED_URL=ORIGIN+'/kwgl/kscx_cxWpkskcList.html?doType=query&gnmkdm=N358105';
const t=value=>text(value,'考试');
const ordered=value=>Array.isArray(value)?value.map(ordered):isObject(value)?Object.fromEntries(Object.keys(value).sort().map(k=>[k,ordered(value[k])])):value;
const fingerprint=value=>JSON.stringify(ordered(value));
export async function fetchRows(session,url,conditions,deadline,pause,{kind='考试',index=INDEX_URL}={}){
  const rows=[],seen=new Set();let expected;
  for(let page=1;page<=100;page++){
    const d=await queryRequest(session,kind,index,url,{...conditions,_search:'false',nd:String(Date.now()),'queryModel.currentPage':String(page),'queryModel.showCount':'100','queryModel.sortName':'','queryModel.sortOrder':'asc',time:'1'},deadline);
    const keys=['currentPage','totalPage','totalResult'];
    if(keys.some(k=>typeof d[k]==='boolean'||!/^\d+$/.test(String(d[k]))))throw new SchoolError('学校考试分页格式异常，尚未查全');
    const [current,pages,total]=keys.map(k=>Number(d[k])),items=d.items;
    if(current!==page||pages<0||pages>100||total<0||(total>0&&pages===0)||!Array.isArray(items)||items.some(r=>!isObject(r)))throw new SchoolError('学校考试分页格式异常，尚未查全');
    if(expected&&(expected[0]!==pages||expected[1]!==total))throw new SchoolError('学校考试列表发生变化，请重新查询');expected=[pages,total];
    for(const row of items){const key=fingerprint(row);if(seen.has(key))throw new SchoolError('学校考试分页出现重复记录，尚未查全');seen.add(key);rows.push(row);}
    if(page>=pages){if(rows.length!==total)throw new SchoolError('学校考试记录数量不完整，请重新查询');return rows;}
    if(!items.length)throw new SchoolError('学校考试分页缺少记录，尚未查全');await pause(200);
  }
  throw new SchoolError('学校考试分页超出查询范围，尚未查全');
}
export async function fetchExams(session,config,{pause=sleep,year=String(config.defaults.xnm),term=String(config.defaults.xqm),scheduledOnly=false}={}){
  const deadline=Date.now()+50000,p=await queryRequest(session,'考试',INDEX_URL,INDEX_URL,null,deadline);
  const conditions={xnm:year,xqm:term,ksmcdmb_id:'',kch:'',kc:'',ksrq:'',kkbm_id:''},sources=[[QUERY_URL,false]];
  if(!scheduledOnly&&p.ids.has('wpkskcGrid'))sources.push([UNARRANGED_URL,true]);
  session.expectPrimary?.('exams',[QUERY_URL]);
  const exams=[];
  for(const [url,unarranged] of sources)for(const row of await fetchRows(session,url,conditions,deadline,pause)){
    for(const [key,wanted] of [['xnm',year],['xqm',term]])if(row[key]!=null&&row[key]!==''&&String(row[key])!==wanted)throw new SchoolError('学校返回的考试学期不一致，请重新查询');
    if((row.xh_id!=null&&row.xh_id!==''&&String(row.xh_id)!==p.fields.xh_id)||(row.xh!=null&&row.xh!==''&&String(row.xh)!==String(config.account||'')))throw new SchoolError('学校返回的考试账号不一致，请重新连接学校','AUTH_REQUIRED');
    const name=t(row.kcmc);if(!name)throw new SchoolError('学校考试记录缺少课程名称，请重新查询');
    const notes=unarranged?['尚未安排考试']:[];
    for(const [key,label] of [['ksbz','备注'],['ksfs','考试方式'],['khfs','考核方式']]){const value=t(row[key]);if(value)notes.push(`${label}：${value}`);}
    exams.push({name,time:t(row.kssj),location:t(row.cdmc),seat:p.fields.xskszh==='1'?t(row.zwh):'',kind:t(row.ksmc),note:notes.join('；'),...(scheduledOnly?{code:t(row.kch)}:{})});
  }
  const termNumber={'3':'1','12':'2','16':'3'}[term];
  return {complete:true,exams,checkedAt:stamp(),termLabel:termNumber?`${year}-${Number(year)+1}学年第${termNumber}学期`:`${year}学年`};
}
