// Port of tools/timetable_client.py, including both laboratory grids.
import {ORIGIN,SchoolError,text,flag,isObject,sleep,stamp} from './protocol.mjs';
import {queryRequest} from './query.mjs';
export const INDEX_URL=ORIGIN+'/kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N253508&layout=default';
export const QUERY_URL=ORIGIN+'/kbcx/xskbcx_cxXsgrkb.html?gnmkdm=N253508';
const LABS=[['sycjlrtabGrid','/xssygl/sykbcx_cxSykbcxxsIndex.html?doType=query&gnmkdm=N253508','实验课程','xmz_id',['kcmc','xmmc','syfzmc','sksjdd','jsxm','dycdxq']],['kfxsycjlrtabGrid','/jssygl/sykbcx_cxKfxSykbcxIndex.html?doType=query&gnmkdm=N253508','开放性实验课程','id',['xmmc','sysmc','cdmc','kfsjdd','skxx','jsxm']]];
export function parseWeeks(value){
  if(typeof value!=='string'||!value.trim())return null;
  value=value.replace(/\s/gu,'').replace(/[（）、，－—–～~]/g,c=>({'（':'(', '）':')','、':',','，':','}[c]||'-'));
  const weeks=new Set();
  for(const part of value.split(',')){
    const m=/^第?(\d+)(?:-(\d+))?(?:周)?(?:\(([单双])(?:周)?\)|([单双])周?)?$/.exec(part);
    if(!m)return null;const start=Number(m[1]),end=Number(m[2]||m[1]),parity=m[3]||m[4];
    if(start<1||start>end||end>60)return null;
    for(let n=start;n<=end;n++)if(!parity||n%2===(parity==='单'?1:0))weeks.add(n);
  }
  return weeks.size?[...weeks].sort((a,b)=>a-b):null;
}
export function periods(value){const m=typeof value==='string'&&/^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(value);if(!m)return null;const a=+m[1],b=+(m[2]||m[1]);return a>=1&&a<=b&&b<=12?Array.from({length:b-a+1},(_,i)=>a+i):null;}
function rows(data,name){const a=data[name]??[];if(!Array.isArray(a)||a.some(r=>!isObject(r)))throw new SchoolError('学校课表列表格式异常，请稍后重试');return a;}
async function labs(session,url,payload,identity,deadline,pause,stopped=()=>false){
  const out=[],seen=new Set();let expected;
  for(let page=1;page<=100;page++){
    if(stopped())throw new SchoolError('课表查询已停止','CANCELLED');
    const d=await queryRequest(session,'课表',INDEX_URL,ORIGIN+url,{...payload,_search:'false','queryModel.currentPage':String(page),'queryModel.showCount':'100'},deadline);
    const keys=['currentPage','totalPage','totalResult'];
    if(keys.some(k=>d[k]==null||!Number.isInteger(Number(d[k]))))throw new SchoolError('学校实验课分页格式异常，未能查全');
    const [current,pages,total]=keys.map(k=>Number(d[k])),items=d.items;
    if(current!==page||!Array.isArray(items)||pages<0||pages>100||total<0||(total>0&&pages===0))throw new SchoolError('学校实验课分页异常，未能查全');
    if(!expected)expected=[pages,total];else if(expected[0]!==pages||expected[1]!==total)throw new SchoolError('学校实验课结果在查询期间发生变化，请刷新');
    for(const item of items){if(!isObject(item))throw new SchoolError('学校实验课记录格式异常，未能查全');const key=text(item[identity]);if(key&&seen.has(key))throw new SchoolError('学校实验课分页有重复记录，未能查全');if(key)seen.add(key);out.push(item);}
    if(page>=pages){if(out.length!==total||(total===0&&![0,1].includes(pages)))throw new SchoolError('学校实验课数量不一致，未能查全');return out;}
    if(!items.length)throw new SchoolError('学校实验课分页缺少记录，未能查全');await pause(200);
  }
  throw new SchoolError('学校实验课超过查询页数上限，未能查全');
}
export async function fetchTimetable(session,config,onProfile=null,{pause=sleep}={}){
  const deadline=Date.now()+50000,p=await queryRequest(session,'课表',INDEX_URL,INDEX_URL,null,deadline);
  const payload={xnm:String(config.defaults.xnm),xqm:String(config.defaults.xqm),kzlx:'ck',xsdm:p.fields.xsdm||''};
  const enabled=LABS.filter(([grid])=>p.ids.has(grid));let stopped=false;
  session.expectPrimary?.('timetable',[QUERY_URL,...enabled.map(([,url])=>ORIGIN+url)]);
  const [data,...laboratories]=await Promise.all([
    queryRequest(session,'课表',INDEX_URL,QUERY_URL,payload,deadline),
    ...enabled.map(([,url,,identity])=>labs(session,url,payload,identity,deadline,pause,()=>stopped)),
  ]).catch(error=>{stopped=true;throw error;});
  const student=data.xsxx;
  if(!isObject(student)||!Object.keys(student).length)throw new SchoolError('学校未返回本学期学生信息，暂时不能查询课程表','TIMETABLE_UNAVAILABLE');
  if(config.account&&student.XH&&String(config.account).trim()!==String(student.XH).trim())throw new SchoolError('学校返回的账号与当前登录账号不一致，请重新连接学校','AUTH_REQUIRED');
  for(const [key,wanted] of [['XNM',payload.xnm],['XQM',payload.xqm]])if(student[key]&&String(student[key])!==wanted)throw new SchoolError('学校返回的课表学期与查询学期不一致，请重新查询');
  if(flag(data.xnxqsfkz)===true)throw new SchoolError('学校当前不允许查看本学期课表','TIMETABLE_UNAVAILABLE');
  for(const [key,message] of [['xkkg','学校尚未开放本学期课表'],['jfckbkg','学校暂未允许查询课表，请到教务系统确认']]){
    const state=flag(data[key]);if(state==null)throw new SchoolError('学校课表查询状态不完整，请稍后重试');if(!state)throw new SchoolError(message,'TIMETABLE_UNAVAILABLE');
  }
  const courses=rows(data,'kbList').map(row=>{
    const name=text(row.kcmc);if(!name)throw new SchoolError('学校课表缺少课程名称，未能完整读取');
    const day=typeof row.xqj==='string'&&/^[1-7]$/.test(row.xqj)?Number(row.xqj):row.xqj;
    const location=[];if(p.fields.kbddsfxsxq==='1')location.push(text(row.xqmc));if(p.fields.kbsfxslh==='1')location.push(text(row.lh));location.push(text(row.cdmc));
    const weekText=text(row.zcd);
    return {name,teacher:text(row.xm),location:location.filter(Boolean).join(' '),weekday:Number.isInteger(day)&&day>=1&&day<=7?day:null,periods:periods(row.jcor),weeks:parseWeeks(weekText),weekText,periodText:text(row.jc||row.jcs),adjusted:flag(row.jxbsftkbj)===true,tentative:p.fields.xskbcxsfklsx==='1'&&flag(row.sxbj)!==true};
  });
  const extraCourses=[];
  for(const row of rows(data,'sjkList')){const practice=flag(row.sfsjk)===true,t=text(row[practice?'sjkcgs':'qtkcgs']);if(!t)throw new SchoolError('学校实践或其它课程信息不完整，未能完整读取');extraCourses.push({kind:practice?'实践课程':'其它课程',text:t});}
  for(const row of rows(data,'jxhjkcList')){const t=text(row.jxhjkcgs);if(!t)throw new SchoolError('学校教学环节信息不完整，未能完整读取');extraCourses.push({kind:'教学环节',text:t});}
  for(const [i,[,,kind,,fields]] of enabled.entries())for(const row of laboratories[i]){const t=fields.map(f=>text(row[f])).filter(Boolean).join(' · ');if(!t)throw new SchoolError('学校实验课程内容为空，未能完整读取');extraCourses.push({kind,text:t});}
  const roster=[...rows(data,'kbList'),...rows(data,'sjkList'),...rows(data,'jxhjkcList')]
    .filter(row=>!['无考核','不考核','无需考核'].includes(text(row.khfsmc))&&!['是','1','作废','已作废'].includes(text(row.cjsfzf)))
    .map(row=>({name:text(row.kcmc),code:text(row.kch)||text(row.kch_id)}));
  const gradeCourses=String(student.XNM??'')===payload.xnm&&String(student.XQM??'')===payload.xqm&&
    roster.length&&roster.every(row=>row.name||row.code)?roster:null;
  const year=text(student.XNMC),term=text(student.XQMMC);
  if(onProfile&&config.account&&student.XH&&String(config.account).trim()===String(student.XH).trim()){const name=text(student.XM);if(name)onProfile({name});}
  return {courses,extraCourses,complete:true,checkedAt:stamp(),termLabel:year&&term?`${year}学年第${term}学期`:'本学期',...(gradeCourses?{gradeCourses}:{})};
}
