import {registerPlugin} from '@capacitor/core';
export {App} from '@capacitor/app';
export {createBackHandler,createDiagnosticsPanel} from './navigation.mjs';
export {createReminderUI} from './reminders-ui.mjs';
import {createNativeApi as createApi} from './api.mjs';
import {createSecureAccountBook,createRememberedApi} from './vault.mjs';
import {createNativeBenchmark} from './benchmark.mjs';
export {mergeBackgroundResults} from './background.mjs';
export const backgroundRefresh=registerPlugin('BackgroundRefresh');
export const reminders=registerPlugin('Reminders');
const accountBook=createSecureAccountBook(registerPlugin('SecureVault'));
export const createNativeAccountBook=()=>accountBook;
export const createNativeApi=()=>{
  const transport=registerPlugin('SchoolHttp'),raw=createApi(transport),api=createRememberedApi(raw,accountBook),accounts=new Map();let active='';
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
    const value=await api(path,body,signal,base);
    if(value.connected&&value.account){accounts.set(value.accountRoute,value.account);active=value.account;await reminders.activate({account:value.account});}
    if(op==='disconnect'&&(!base||accounts.get(base)===active))active='';
    return value;
  };
};
