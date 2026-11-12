// Query results only. Authentication material stays in HttpOnly cookies/account-book.
const prefix='cev-results-v1:',activeKey=prefix+'active';
const dayMs=86400000;
export function cacheCopy(checkedAt,{refreshing=false,old=false,now=Date.now()}={}){
  const age=now-Date.parse(checkedAt),minutes=Math.max(0,Math.floor(age/60000));
  const outdated=old||!Number.isFinite(age)||age>dayMs;
  return `${outdated?'旧数据 · ':''}${minutes||0} 分钟前更新${refreshing?' · 正在刷新':''}`;
}
export function appCacheCopy(checkedAt,{refreshing=false,now=Date.now()}={}){
  const time=new Date(checkedAt),valid=Number.isFinite(time.getTime()),date=valid&&now-time.getTime()>dayMs?`${time.getMonth()+1}/${time.getDate()} `:'';
  const clock=valid?new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(time):'未知';
  return `更新于 ${date}${clock}${refreshing?' · 正在刷新':''}`;
}
export function queryIdentity(config){return `${config?.account||''}|${config?.defaults?.xnm||''}|${config?.defaults?.xqm||''}`;}
export function validQueryResult(kind,data){
  return data?.complete===true&&Number.isFinite(Date.parse(data.checkedAt))&&(kind==='timetable'?Array.isArray(data.courses)&&Array.isArray(data.extraCourses):Array.isArray(data.exams));
}
export function createQueryCache(storage=globalThis.localStorage){
  function read(key){try{return JSON.parse(storage.getItem(key)||'null');}catch{return null;}}
  function write(key,value){try{storage.setItem(key,JSON.stringify(value));}catch{/* A failed local write must not invalidate fresh data. */}}
  const key=(config,kind)=>prefix+encodeURIComponent(queryIdentity(config))+':'+kind;
  return {
    get(config,kind){const data=read(key(config,kind));return validQueryResult(kind,data)?data:null;},
    put(config,kind,data){if(validQueryResult(kind,data)){const {profile,...result}=data;write(key(config,kind),result);}},
    activate(config){
      // Explicit allowlist: never persist cookies, passwords, tokens or login epochs.
      const {account,name,accountRoute,defaults,week,weekday,schoolDate,minDate,maxDate,buildings}=config;
      write(activeKey,{account,name,accountRoute,defaults,week,weekday,schoolDate,minDate,maxDate,buildings,connected:true});
    },
    active(){const c=read(activeKey);return c?.account&&c.defaults&&Array.isArray(c.buildings)&&Number.isInteger(c.week)&&c.schoolDate&&c.minDate&&c.maxDate?c:null;},
    deactivate(account){const c=read(activeKey);if(!account||c?.account===account)try{storage.removeItem(activeKey);}catch{}},
    remove(account){
      try{for(let i=storage.length-1;i>=0;i--){const name=storage.key(i);if(name?.startsWith(prefix+encodeURIComponent(account+'|')))storage.removeItem(name);}}catch{}
      this.deactivate(account);
    },
  };
}
