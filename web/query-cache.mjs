import {advanceTimetableChanges} from './timetable-changes.mjs';
// Query results only. Authentication material stays in HttpOnly cookies/account-book.
const prefix='cev-results-v1:',activeKey=prefix+'active';
const dayMs=86400000;
export function cacheCopy(checkedAt,{refreshing=false,old=false,now=Date.now()}={}){
  const age=now-Date.parse(checkedAt),minutes=Math.max(0,Math.floor(age/60000));
  const outdated=old||!Number.isFinite(age)||age>dayMs;
  return `${outdated?'旧数据 · ':''}${minutes||0} 分钟前更新${refreshing?' · 正在刷新':''}`;
}
export function datedCacheTime(checkedAt,now=Date.now()){
 const time=new Date(checkedAt);if(!Number.isFinite(time.getTime()))return '未知';
 const date=value=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
 const day=date(time),today=date(now),yesterday=date(now-86400000),label=day===today?'今天':day===yesterday?'昨天':day.slice(5).replace('-','/');
 return `${label} ${new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(time)}`;
}
export function appCacheCopy(checkedAt,{refreshing=false,now=Date.now()}={}){return `更新于 ${datedCacheTime(checkedAt,now)}${refreshing?' · 正在刷新':''}`;}
export function queryIdentity(config){return `${config?.account||''}|${config?.defaults?.xnm||''}|${config?.defaults?.xqm||''}`;}
export function validQueryResult(kind,data){
  return data?.complete===true&&Number.isFinite(Date.parse(data.checkedAt))&&(kind==='timetable'?Array.isArray(data.courses)&&Array.isArray(data.extraCourses):kind==='grades'?Array.isArray(data.terms)&&data.terms.every(t=>Array.isArray(t.rows)):Array.isArray(data.exams));
}
export function createQueryCache(storage=globalThis.localStorage){
  function read(key){try{return JSON.parse(storage.getItem(key)||'null');}catch{return null;}}
  function write(key,value){try{storage.setItem(key,JSON.stringify(value));}catch{/* A failed local write must not invalidate fresh data. */}}
  const key=(config,kind)=>prefix+encodeURIComponent(queryIdentity(config))+':'+kind;
  return {
    get(config,kind){const data=read(key(config,kind));return validQueryResult(kind,data)?data:null;},
    put(config,kind,data){
      if(!validQueryResult(kind,data))return null;
      const {profile,...result}=data;
      if(kind==='timetable'){
        const previous=this.get(config,kind);
        if(previous&&Date.parse(previous.checkedAt)>Date.parse(result.checkedAt))return previous;
        const changes=advanceTimetableChanges(previous,result,config);
        if(changes.length)result.courseChanges=changes;else delete result.courseChanges;
      }
      write(key(config,kind),result);
      return result;
    },
    dismissTimetableChanges(config,ids){
      const data=this.get(config,'timetable');
      if(data?.courseChanges?.some(mark=>ids.has(mark.id))){
        write(key(config,'timetable'),{...data,courseChanges:data.courseChanges.filter(mark=>!ids.has(mark.id))});
      }
    },
    activate(config){
      // Explicit allowlist: never persist cookies, passwords, tokens or login epochs.
      const {account,name,accountRoute,defaults,week,weekday,schoolDate,minDate,maxDate,buildings,termStarts}=config;
      write(activeKey,{account,name,accountRoute,defaults,week,weekday,schoolDate,minDate,maxDate,buildings,termStarts,connected:true});
    },
    active(){const c=read(activeKey);return c?.account&&c.defaults&&Array.isArray(c.buildings)&&Number.isInteger(c.week)&&c.schoolDate&&c.minDate&&c.maxDate?c:null;},
    deactivate(account){const c=read(activeKey);if(!account||c?.account===account)try{storage.removeItem(activeKey);}catch{}},
    remove(account){
      try{for(let i=storage.length-1;i>=0;i--){const name=storage.key(i);if(name?.startsWith(prefix+encodeURIComponent(account+'|')))storage.removeItem(name);}}catch{}
      this.deactivate(account);
    },
  };
}
