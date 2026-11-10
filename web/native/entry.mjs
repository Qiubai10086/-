import {registerPlugin} from '@capacitor/core';
export {App} from '@capacitor/app';
export {createBackHandler,createDiagnosticsPanel} from './navigation.mjs';
import {createNativeApi as createApi} from './api.mjs';
import {createSecureAccountBook,createRememberedApi} from './vault.mjs';
export {mergeBackgroundResults} from './background.mjs';
export const backgroundRefresh=registerPlugin('BackgroundRefresh');
const accountBook=createSecureAccountBook(registerPlugin('SecureVault'));
export const createNativeAccountBook=()=>accountBook;
export const createNativeApi=()=>{
  const api=createRememberedApi(createApi(registerPlugin('SchoolHttp')),accountBook),accounts=new Map();let active='';
  return async(path,body,signal,base='')=>{
    const op=path.split('?')[0].split('/').at(-1);
    if(op==='disconnect'){const account=accounts.get(base)||active;if(account)await backgroundRefresh.cancel({account});}
    const value=await api(path,body,signal,base);
    if(value.connected&&value.account){accounts.set(value.accountRoute,value.account);active=value.account;}
    if(op==='disconnect'&&(!base||accounts.get(base)===active))active='';
    return value;
  };
};
