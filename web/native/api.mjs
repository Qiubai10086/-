import {createSession,SchoolError,stamp} from './protocol.mjs';
import {authenticate,readConfiguration,validateSession} from './auth.mjs';
import {fetchAll} from './classrooms.mjs';
import {fetchTimetable} from './timetable.mjs';
import {fetchExams} from './exams.mjs';
import {fetchGrades,fetchMakeupExams} from './grades.mjs';
import {createSchoolTimings} from './timing.mjs';
import {createRequestScheduler} from './request-scheduler.mjs';

export function conditionsFor(body,config){
  const date=String(body.date||''),ms=Date.parse(date+'T00:00:00Z'),building=String(body.building||''),period=body.period;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date)throw new SchoolError('日期无效','INVALID_REQUEST');
  if(!Number.isInteger(period)||period<1||period>12)throw new SchoolError('节次无效','INVALID_REQUEST');
  if(date<config.minDate||date>config.maxDate)throw new SchoolError('日期超出学校允许范围','INVALID_REQUEST');
  if(!config.buildings.some(b=>b.value===building))throw new SchoolError('教学楼无效','INVALID_REQUEST');
  const anchor=(config.week-1)*7+config.weekday-1+(ms-Date.parse(config.schoolDate+'T00:00:00Z'))/86400000;
  if(anchor<0||anchor>=140)throw new SchoolError('教学周无效','INVALID_REQUEST');
  return {...config.defaults,lh:building,zcd:String(2**Math.floor(anchor/7)),xqj:String(anchor%7+1),jcd:String(2**(period-1))};
}
export function dayPeriods(body){const a=body.periods??Array.from({length:12},(_,i)=>i+1);if(!Array.isArray(a)||a.length<1||a.length>12||a.some(n=>!Number.isInteger(n)||n<1||n>12))throw new SchoolError('节次范围无效','INVALID_REQUEST');return [...new Set(a)].sort((a,b)=>a-b);}
const elapsed=start=>Math.round((performance.now()-start)/10)/100;
// S3 candidate stays off until the authorized physical-device trial proves independence.
const PARALLEL_JW_KEY=false;
export function createNativeApi(plugin){
  const timings=createSchoolTimings();
  const sessions=new Map(),progress=new Map();let active='',connecting=false,currentView='classrooms';
  const ready=plugin.clearAll();
  const configValue=state=>({...state.config,accountRoute:state.route,schoolToday:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date())});
  async function api(path,body,signal,base=''){
    await ready;if(signal?.aborted)throw signal.reason;
    const name=path.split('?')[0].split('/').at(-1);
    if(name==='timing')return timings.snapshot();
    if(name==='timing-reset'){timings.reset();return {ok:true};}
    if(name==='timing-round'){timings.round(body.round);return {ok:true};}
    if(name==='login-progress')return {step:progress.get(new URL('https://localhost'+path).searchParams.get('request'))||null};
    if(name==='restore'){
      // Local bootstrap only: the vault wrapper has checked the account's seven-day eligibility.
      // Do not validate cookies here; the first real query owns AUTH_EXPIRED and its single retry.
      const cached=body?.config;
      if(!cached?.account||!cached.defaults||!Array.isArray(cached.buildings)||!Number.isInteger(cached.week)||!cached.schoolDate)throw new SchoolError('本机查询条件无效','INVALID_REQUEST');
      const {account,name:studentName,defaults,week,weekday,schoolDate,minDate,maxDate,buildings,termStarts}=cached;
      const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
      const offset=(week-1)*7+weekday-1+(Date.parse(today)-Date.parse(schoolDate))/86400000;
      const route=cached.accountRoute||'/api/accounts/'+crypto.randomUUID().replaceAll('-','')+'/'+crypto.randomUUID().replaceAll('-','');
      const scheduler=createRequestScheduler({view:currentView,configure:value=>plugin.setRequestContext?.(value)}),session=createSession(plugin,crypto.randomUUID(),{timings,scheduler});
      try{await session.begin(account,true);}catch(error){await session.close();throw error;}finally{await session.end();}
      const state={session,scheduler,route,stopped:false,day:null,restored:true,config:{connected:true,account,name:studentName,defaults,schoolDate:today,week:Math.floor(offset/7)+1,weekday:offset%7+1,minDate,maxDate,buildings,termStarts}};
      sessions.set(route,state);active=route;return configValue(state);
    }
    if(name==='connect'){
      if(connecting)throw new SchoolError('已有学校登录请求，请稍后重试','BUSY');
      if(['account','vpnPassword','jwPassword'].some(k=>typeof body?.[k]!=='string'||!body[k]||body[k].length>200))throw new SchoolError('请填写学校账号和两套密码','INVALID_REQUEST');
      const previous=sessions.get(body.resumeRoute);
      if(previous&&previous.config.account!==body.account)throw new SchoolError('学校会话与账号不一致','AUTH_REQUIRED');
      connecting=true;const scheduler=createRequestScheduler({view:currentView,configure:value=>plugin.setRequestContext?.(value)}),id=crypto.randomUUID(),session=createSession(plugin,id,{timings,scheduler}),account=body.account,route=previous?.route||'/api/accounts/'+crypto.randomUUID().replaceAll('-','')+'/'+crypto.randomUUID().replaceAll('-','');
      let part='登录/VPN',partStart=performance.now();
      try{
        const restored=await session.begin(account,body.manualLogin===false&&body.forceLogin!==true);
        let config,reused=false;
        if(restored){
          part='登录/会话验证';partStart=performance.now();
          try{config=await validateSession(session);reused=true;}
          catch(error){
            if(error.authReason==='CAPTCHA_REQUIRED'||!['AUTH_REQUIRED','AUTH_EXPIRED'].includes(error.code))throw error;
            await session.discard();
          }
        }
        config??=await authenticate(session,account,body.vpnPassword,body.jwPassword,message=>{
          const next=message==='正在连接 VPN'?'登录/VPN':message==='VPN 已连接，正在连接教务系统'?'登录/教务':'登录/查询条件';
          if(next!==part){timings.recordStage(part,performance.now()-partStart);part=next;partStart=performance.now();}
          progress.set(body.loginId,message==='正在连接 VPN'?'连接 VPN…':message==='VPN 已连接，正在连接教务系统'?'登录教务…':'正在查询…');
        },{parallelKey:PARALLEL_JW_KEY||body.parallelKeyTrial===true});
        if(signal?.aborted){await session.close();throw signal.reason;}
        if(previous?.stopped){await session.close();throw new SchoolError('查询已取消','CANCELLED');}
        for(const [key,state] of sessions)if(state.config.account===account){state.stopped=true;await state.session.close();sessions.delete(key);}
        const state={session,scheduler,config:{...config,account,...(plugin.beginSession?{sessionReused:reused}:{})},route,stopped:false,day:null};sessions.set(route,state);active=route;return configValue(state);
      }catch(error){if(['PASSWORD_INVALID','CAPTCHA_REQUIRED'].includes(error.authReason))await plugin.forgetSession?.({account});await session.close();throw error;}
      finally{await session.end();timings.recordStage(part,performance.now()-partStart);connecting=false;progress.delete(body.loginId);}
    }
    if(name==='probe'){
      const session=createSession(plugin,crypto.randomUUID());
      try{const results=[];for(const [label,url] of [['学校 VPN','https://vpn.czjtu.edu.cn/users/sign_in'],['教务系统','https://jw.vpn.czjtu.edu.cn/xtgl/login_slogin.html']]){const start=performance.now();try{const r=await session.request('GET',url);results.push({name:label,reachable:r.status>=200&&r.status<400,message:r.status===200?'入口可以连接；尚未验证登录或查询':'学校入口返回非正常状态',status:r.status,elapsedSeconds:elapsed(start),redirectHost:new URL(r.url).hostname});}catch{results.push({name:label,reachable:false,message:'无法连接学校入口，请检查网络'});}}return {state:'complete',results,checkedAt:stamp()};}finally{await session.close();}
    }
    const state=sessions.get(base||active);
    if(name==='request-view'){
      if(!['classrooms','timetable','exams'].includes(body?.view))throw new SchoolError('页面参数无效','INVALID_REQUEST');
      currentView=body.view;if(state)await state.scheduler.setView(currentView);else await plugin.setRequestContext?.({view:currentView,primaryPending:false});return {ok:true};
    }
    if(name==='query-burst'){
      if(!state)throw new SchoolError('学校登录已失效，请重新连接学校','AUTH_REQUIRED');
      await state.scheduler.begin(body.views,body.view);currentView=body.view;return {ok:true};
    }
    if(name==='query-complete'){state?.scheduler.complete(body?.view);return {ok:true};}
    if(state&&!['disconnect','stop'].includes(name)){
      const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
      if(state.config.schoolDate!==today){
        state.refresh??=(async()=>{const config=readConfiguration(await state.session.request('GET','https://jw.vpn.czjtu.edu.cn/cdjy/cdjy_cxKxcdlb.html?gnmkdm=N2155&layout=default'));state.config={...config,account:state.config.account,...(state.config.name?{name:state.config.name}:{})};})().finally(()=>{state.refresh=null;});
        await state.refresh;
      }
    }
    if(name==='config')return state?configValue(state):{connected:false,message:'请登录学校账号'};
    if(!state)throw new SchoolError('学校登录已失效，请重新连接学校','AUTH_REQUIRED');
    if(name==='disconnect'){state.stopped=true;if(state.day)state.day.stopped=true;await plugin.forgetSession?.({account:state.config.account});await state.session.close();sessions.delete(state.route);if(active===state.route)active='';return {ok:true};}
    if(name==='select'){active=state.route;return configValue(state);}
    if(name==='stop'){if(state.day?.id===body.queryId)state.day.stopped=true;return {stopped:true};}
    const cancelled=()=>state.stopped||signal?.aborted;
    if(name==='timetable'){try{let profile;const value=await fetchTimetable(state.session,state.config,p=>{profile=p;state.config.name=p.name;});if(cancelled())throw new SchoolError('查询已取消','CANCELLED');return {...value,...(profile?{profile}:{})};}finally{state.scheduler.complete('timetable');}}
    if(name==='exams'){try{const value=await fetchExams(state.session,state.config);if(cancelled())throw new SchoolError('查询已取消','CANCELLED');return value;}finally{state.scheduler.complete('exams');}}
    if(name==='grades'||name==='makeup-exams'){
      const value=await (name==='grades'?fetchGrades(state.session,state.config):fetchMakeupExams(state.session,state.config,body?.direction));
      if(cancelled())throw new SchoolError('查询已取消','CANCELLED');
      return value;
    }
    if(name==='period'||name==='day'){
      conditionsFor({...body,period:name==='day'?1:body.period},state.config);
      const start=performance.now(),day=name==='day'?{id:body.queryId,stopped:false}:null;
      if(day){if(typeof day.id!=='string'||day.id.length<1||day.id.length>80)throw new SchoolError('查询编号无效','INVALID_REQUEST');if(state.day)state.day.stopped=true;state.day=day;}
      const requested=day?dayPeriods(body):[body.period],values={};
      const focus=period=>state.scheduler.kind('POST','https://jw.vpn.czjtu.edu.cn/cdjy/cdjy_cxKxcdlb.html',conditionsFor({...body,period},state.config))==='room-focus';
      const queue=[...requested].sort((a,b)=>Number(focus(b))-Number(focus(a)));
      const stopped=()=>{if(performance.now()-start>50000)throw new SchoolError(day?'教室查询超时，尚未查全所选节次':'本节次查询超过时间限制，尚未查全分页','UPSTREAM_TIMEOUT');return cancelled()||day?.stopped;};
      try{
        await Promise.all(Array.from({length:Math.min(4,queue.length)},async()=>{while(queue.length){const period=queue.shift(),tick=performance.now();const result=await fetchAll(state.session,conditionsFor({...body,period},state.config),{pageSize:100,cancelled:stopped});values[period]={...result,period,elapsedSeconds:elapsed(tick),checkedAt:stamp()};}}));
        if(!day)return values[body.period];
        return {periods:values,queriedPeriods:requested,fullDay:requested.length===12,complete:true,completedAt:stamp(),elapsedSeconds:elapsed(start)};
      }catch(error){if(day)day.stopped=true;throw error;}finally{if(day&&state.day===day)state.day=null;}
    }
    throw new SchoolError('接口不存在','NOT_FOUND');
  }
  // Match fetch's prompt AbortSignal rejection. Existing in-flight native reads
  // may finish, but cancelled day workers stop and their results cannot commit.
  return (path,body,signal,base)=>{
    const op=path.split('?')[0].split('/').at(-1),label={connect:'登录',timetable:'课表',exams:'考试',day:'空教室'}[op];
    const invoke=async()=>{
      const value=await (label?timings.stage(label,()=>api(path,body,signal,base)):api(path,body,signal,base));
      const state=sessions.get(base||active);
      return state?.restored&&['timetable','exams','day'].includes(op)?{...value,configuration:configValue(state)}:value;
    };
    if(!signal)return invoke();
    if(signal.aborted)return Promise.reject(signal.reason);
    return new Promise((resolve,reject)=>{
      const abort=()=>reject(signal.reason);
      signal.addEventListener('abort',abort,{once:true});
      invoke().then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
    });
  };
}
