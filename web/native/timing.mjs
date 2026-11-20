// Sanitized diagnostics: controlled route names and durations, never request data.
const routes=new Map([
 ['/users/sign_in','VPN登录'],['/','VPN跳转'],['/xtgl/login_slogin.html','教务登录页'],
 ['/xtgl/login_getPublicKey.html','教务公钥'],['/xtgl/index_initMenu.html','教务跳转'],
 ['/cdjy/cdjy_cxKxcdlb.html','空教室/查询条件'],['/kbcx/xskbcx_cxXskbcxIndex.html','课表首页'],
 ['/kbcx/xskbcx_cxXsgrkb.html','主课表'],['/xssygl/sykbcx_cxSykbcxxsIndex.html','实验课'],
 ['/jssygl/sykbcx_cxKfxSykbcxIndex.html','开放实验课'],['/kwgl/kscx_cxXsksxxIndex.html','考试'],
 ['/kwgl/kscx_cxWpkskcList.html','未排考试'],
]);
export const requestName=(method,url)=>`${method==='POST'?'POST':'GET'} ${routes.get(new URL(url).pathname)||'学校其他跳转'}`;
export function createSchoolTimings({clock=()=>performance.now()}={}){
 let round=0,requests=[],stages=[],sequence=0;
 const positive=n=>Number.isFinite(n)&&n>=0?n:0;
 return {
  reset(){round=0;requests=[];stages=[];sequence=0;},
  round(value){round=value;},
  recordStage(name,totalMs){stages.push({round,name,totalMs:positive(totalMs)});if(stages.length>120)stages.shift();},
  request(name,native,queueMs=0,elapsedMs=0){
   const measured=key=>Number.isFinite(native?.[key])&&native[key]>=0?native[key]:null;
   const record={id:++sequence,round,name,queueMs:positive(queueMs)+positive(native?.queueMs),connectionMs:measured('connectionMs'),waitHeadersMs:measured('waitHeadersMs'),downloadMs:measured('downloadMs'),parseMs:0,totalMs:positive(elapsedMs)+positive(queueMs),sentAtMs:measured('sentAtMs'),headersAtMs:measured('headersAtMs')};
   requests.push(record);if(requests.length>400)requests.shift();return record;
  },
  parse(record,ms){if(record)record.parseMs+=positive(ms);},
  async stage(name,fn){const start=clock(),record={round,name};try{return await fn();}catch(error){record.failed=true;throw error;}finally{stages.push({...record,totalMs:clock()-start});if(stages.length>120)stages.shift();}},
  snapshot(){return {schema:1,unit:'ms',firstByte:'响应头读取完成的近似值；含响应头接收时间，不是逐字节抓包',requests:requests.map(r=>({...r})),stages:stages.map(r=>({...r}))};},
 };
}
export function parsed(response,reader){const start=performance.now();try{return reader();}finally{response.onParse?.(performance.now()-start);}}
