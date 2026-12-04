import {ORIGIN,SchoolError,page,isObject} from './protocol.mjs';
import {parsed} from './timing.mjs';
export async function queryRequest(session,kind,index,url,payload,deadline){
  const timetable=kind==='课表';
  if(Date.now()>=deadline)throw new SchoolError(`${timetable?'本次':''}${kind}查询超时，尚未查全，请稍后重试`,'UPSTREAM_TIMEOUT');
  let r;try{r=await session.request(payload==null?'GET':'POST',url,payload,payload==null?{}:{Referer:index,'X-Requested-With':'XMLHttpRequest'});}catch(e){
    if(e.code==='UPSTREAM_TIMEOUT')throw new SchoolError(`学校${kind}查询超时，请稍后重试`,'UPSTREAM_TIMEOUT');throw e;
  }
  if([401,403,901].includes(r.status)||r.url.includes('/users/sign_in')||r.url.includes('/login_')||new URL(r.url).origin!==ORIGIN)throw new SchoolError('学校登录已失效，请重新连接学校','AUTH_EXPIRED');
  if(r.status!==200)throw new SchoolError(`学校${kind}服务返回错误（${r.status}）`,'UPSTREAM_HTTP');
  return parsed(r,()=>{
  const p=page(r.text);
  if(payload==null){
    if(p.login)throw new SchoolError('学校登录已失效，请重新连接学校','AUTH_EXPIRED');
    if(timetable){
      if(!p.ids.has('ajaxForm')||!p.ids.has('search_go'))throw new SchoolError('学校未返回个人课表页面，请重新连接学校后重试','AUTH_REQUIRED');
      if(p.fields.sfxyyzm==='1')throw new SchoolError('学校课表查询需要验证码，请到学校页面完成验证','CAPTCHA_REQUIRED');
    }else if(kind==='成绩'){
      if(!['tabGrid','xnm','xqm'].every(id=>p.ids.has(id))||p.fields.jsxx!=='xs')throw new SchoolError('学校未返回个人成绩查询页面','GRADES_UNAVAILABLE');
    }else if(!['tabGrid','cx_xnm','cx_xqm'].every(id=>p.ids.has(id))||p.fields.isXs!=='true')throw new SchoolError('学校未开放个人考试查询，请到学校页面确认','EXAMS_UNAVAILABLE');
    return p;
  }
  if(!r.headers['content-type']?.toLowerCase().includes('json')){
    if(p.login)throw new SchoolError('学校登录已失效，请重新连接学校','AUTH_EXPIRED');
    throw new SchoolError(`学校没有返回${kind}数据，请到学校页面确认后重试`);
  }
  let data;try{data=JSON.parse(r.text);}catch{throw new SchoolError(`学校${kind}数据无法读取，请稍后重试`);}
  if(!isObject(data))throw new SchoolError(`学校${kind}返回格式异常，请稍后重试`);return data;
  });
}
