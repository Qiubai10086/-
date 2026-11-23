import {registerPlugin,SystemBars} from '@capacitor/core';
export {App} from '@capacitor/app';
export {createBackHandler,createDiagnosticsPanel} from './navigation.mjs';
export {createReminderUI} from './reminders-ui.mjs';
export {createRoomFavorites} from './room-favorites.mjs';
import {createNativeApi as createApi} from './api.mjs';
import {createSecureAccountBook,createRememberedApi} from './vault.mjs';
import {createNativeBenchmark} from './benchmark.mjs';
export {mergeBackgroundResults} from './background.mjs';
import {syncStatusBarTheme} from './navigation.mjs';
syncStatusBarTheme(document,SystemBars);
export const backgroundRefresh=registerPlugin('BackgroundRefresh');
export const reminders=registerPlugin('Reminders');
const accountBook=createSecureAccountBook(registerPlugin('SecureVault'));
export const createNativeAccountBook=()=>accountBook;
export const createNativeApi=()=>{
  const transport=registerPlugin('SchoolHttp'),raw=createApi(transport),api=createRememberedApi(raw,accountBook,{onRenew:()=>globalThis.dispatchEvent(new Event('school-login-confirming'))}),accounts=new Map(),configs=new Map();let active='',queries=0;
  // An unapproved login experiment must not invalidate otherwise valid saved passwords.
  const diagnosticApi=async(path,body,...args)=>{
    if(!body?.parallelKeyTrial||path!=='/api/connect')return api(path,body,...args);
    try{return await raw(path,body,...args);}catch(error){
      await transport.forgetSession({account:body.account});
      if(error.authReason==='CAPTCHA_REQUIRED'||error.code==='CAPTCHA_REQUIRED')await accountBook.block(body.account,'CAPTCHA_REQUIRED');
      throw error;
    }
  };
  const benchmark=createNativeBenchmark(diagnosticApi,accountBook,report=>transport.exportTiming({report}));
  return async(path,body,signal,base='')=>{
    const op=path.split('?')[0].split('/').at(-1);
    if(op==='benchmark')return benchmark(body);
    if(op==='disconnect'){const account=accounts.get(base)||active;if(account){await backgroundRefresh.cancel({account});await reminders.deactivate({account});}}
    const query=['timetable','exams','day'].includes(op);if(query)queries++;
    let value,ticket;
    const account=accounts.get(base)||active,config=configs.get(account);
    const room=op==='day'&&account?{account,building:body.building,date:body.date}:null;
    try{
      if(room){
        for(let attempt=0;attempt<2&&!ticket&&!value;attempt++){
          const claim=await backgroundRefresh.claimRoomDay(room);ticket=claim.ticket;
          if(!ticket){
            const requested=body.periods||Array.from({length:12},(_,i)=>i+1);
            if(claim.day?.complete&&requested.every(period=>claim.day.periods?.[period]?.complete)){
              const periods=Object.fromEntries(requested.map(period=>[period,claim.day.periods[period]]));
              value={...claim.day,periods,queriedPeriods:requested,fullDay:requested.length===12};
            }
          }
        }
        if(!ticket&&!value)throw Object.assign(new Error('同一日期查询未完成，请稍后刷新'),{code:'UPSTREAM_NETWORK'});
      }
      if(!value)value=await api(path,body,signal,base);
      if(query&&config&&value.complete&&(op!=='day'||value.fullDay)){
        const {profile,configuration,...data}=value;
        // Existing query results only; reminders never initiate a foreground school request.
        await reminders.record({account,kind:op==='day'?'rooms':op,config:{...config,...(op==='day'?{date:body.date,building:body.building}:{})},data}).catch(()=>{globalThis.dispatchEvent(new Event('reminder-storage-error'));});
      }
    }finally{
      if(ticket){
        const {profile,configuration,...day}=value||{};
        await backgroundRefresh.finishRoomDay({...room,ticket,day:value?.complete?day:null}).catch(()=>{
          globalThis.dispatchEvent(new Event('reminder-storage-error'));
        });
      }
      if(query&&--queries===0)void reminders.commitRefresh().catch(()=>{globalThis.dispatchEvent(new Event('reminder-storage-error'));});}
    if(value.connected&&value.account){accounts.set(value.accountRoute,value.account);active=value.account;const {defaults,schoolDate,week,weekday,minDate,maxDate,buildings}=value;configs.set(value.account,{defaults,schoolDate,week,weekday,minDate,maxDate,buildings});await reminders.activate({account:value.account});}
    if(op==='disconnect'&&(!base||accounts.get(base)===active))active='';
    return value;
  };
};
