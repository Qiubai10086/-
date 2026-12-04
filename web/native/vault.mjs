import {SchoolError} from './protocol.mjs';
export const SEVEN_DAYS=7*24*60*60*1000;
export const eligible=(record,now=Date.now())=>Boolean(record&&!record.invalid&&record.autoLoginEnabled&&Number.isFinite(record.lastManualLogin)&&now>=record.lastManualLogin&&now-record.lastManualLogin<SEVEN_DAYS);
export function reenter(account,captcha=false){const e=new SchoolError(captcha?'需要验证码，打开学校页面手动验证；验证后请重新输入密码，再点“重新登录”':'请重新输入密码','AUTH_REQUIRED');e.account=account;e.needsCaptcha=captcha;return e;}
export function createSecureAccountBook(vault){
  const routes=new Map();
  const entries=async()=>(await vault.list()).accounts;
  return {
    async list(){return (await entries()).map(r=>r.account).sort();},
    async info(account){return (await entries()).find(r=>r.account===account)||null;},
    async profile(account){const r=await this.info(account);return {name:r?.name||'',...(routes.has(account)?{accountRoute:routes.get(account)}:{})};},
    async updateProfile(account,value){if(value.accountRoute)routes.set(account,value.accountRoute);if(value.name&&await this.info(account))await vault.save({account,name:value.name});},
    async preferred(){return (await entries()).find(r=>r.preferred)?.account||null;},
    async setPreferred(account){for(const r of await entries())if(r.preferred!== (r.account===account))await vault.save({account:r.account,preferred:r.account===account,...(!account?{autoLoginEnabled:false}:{})});},
    async save(value){
      const manualLogin=value.manualLogin!==false;
      await vault.save({account:value.account,...(manualLogin?{vpnPassword:value.vpnPassword,jwPassword:value.jwPassword}:{}),manualLogin,autoLoginEnabled:true,invalidReason:'',...(value.name?{name:value.name}:{})});
      if(value.accountRoute)routes.set(value.account,value.accountRoute);
    },
    async load(account,{automatic=false}={}){
      try{const r=await vault.load({account,automatic});return {account:r.account,vpnPassword:r.vpnPassword,jwPassword:r.jwPassword};}
      catch(e){throw reenter(account,e.code==='CAPTCHA_REQUIRED');}
    },
    async block(account,reason){if(await this.info(account))await vault.save({account,autoLoginEnabled:false,invalidReason:reason});},
    async forget(account){routes.delete(account);await vault.forget({account});globalThis.localStorage?.removeItem('cev-room-favorites-v2:'+encodeURIComponent(account));},
    async clear(){routes.clear();await vault.clear();},
  };
}

// The raw API owns RAM Cookie sessions. This wrapper retries an expired query
// once, deduplicates simultaneous renewal, and never changes lastManualLogin.
export function createRememberedApi(raw,book,{now=Date.now,onRenew=()=>{}}={}){
  let active=null,startupAttempted=false;const routes=new Map(),versions=new Map(),renewing=new Map();
  const authFailure=e=>['AUTH_REQUIRED','AUTH_EXPIRED','CAPTCHA_REQUIRED'].includes(e.code);
  const captcha=e=>e.code==='CAPTCHA_REQUIRED'||e.authReason==='CAPTCHA_REQUIRED'||e.needsCaptcha===true;
  function connected(value){active=value.account;for(const [route,account] of routes)if(account===value.account&&route!==value.accountRoute)routes.delete(route);routes.set(value.accountRoute,value.account);versions.set(value.account,(versions.get(value.account)||0)+1);return value;}
  async function blocked(account,e){
    if(e.name==='AbortError'||e.code==='CANCELLED')throw e;
    await book.block(account,captcha(e)?'CAPTCHA_REQUIRED':e.authReason==='PASSWORD_INVALID'?'PASSWORD_INVALID':'RELOGIN_FAILED');
    throw reenter(account,captcha(e));
  }
  async function renew(account,base,signal){
    const record=await book.info(account);
    if(!eligible(record,now()))throw reenter(account,record?.invalidReason==='CAPTCHA_REQUIRED');
    onRenew();
    let credentials;
    try{
      credentials=await book.load(account,{automatic:true});
      const resumeRoute=base||[...routes].find(([,id])=>id===account)?.[0]||'';
      const value=connected(await raw('/api/connect',{...credentials,resumeRoute,manualLogin:false},signal,''));
      await book.updateProfile(account,{accountRoute:value.accountRoute,...(value.name?{name:value.name}:{})});return value;
    }catch(e){return blocked(account,e);}
    finally{if(credentials){credentials.account='';credentials.vpnPassword='';credentials.jwPassword='';}}
  }
  async function query(path,body,signal,base,operation){
    const account=routes.get(base)||active,version=versions.get(account)||0;
    try{const value=await raw(path,body,signal,base);if(operation==='select'&&value.connected)active=value.account;return value;}
    catch(e){
      const replaced=(versions.get(account)||0)!==version;
      const cancelledByRenewal=active===account&&(replaced||renewing.has(account))&&['CANCELLED','UPSTREAM_NETWORK'].includes(e.code);
      if(!account||signal?.aborted||(!authFailure(e)&&!cancelledByRenewal))throw e;
      if(captcha(e))return blocked(account,e);
      if((versions.get(account)||0)===version){
        if(!renewing.has(account))renewing.set(account,renew(account,base,signal).finally(()=>renewing.delete(account)));
        await renewing.get(account);
      }
      // One retry only, even if the renewed session is rejected again.
      try{return await raw(path,body,signal,base);}catch(error){if(authFailure(error))return blocked(account,error);throw error;}
    }
  }
  return async(path,body,signal,base='')=>{
    const operation=path.split('?')[0].split('/').at(-1);
    if(operation==='restore'){
      startupAttempted=true;const account=body?.config?.account,preferred=await book.preferred(),record=account&&await book.info(account);
      if(account!==preferred||!eligible(record,now()))return {connected:false,account,message:'请重新输入密码'};
      return connected(await raw(path,body,signal,base));
    }
    if(operation==='connect'){
      try{return connected(await raw(path,body,signal,base));}
      catch(e){
        if(captcha(e)||e.authReason==='PASSWORD_INVALID'){await book.block(body.account,captcha(e)?'CAPTCHA_REQUIRED':'PASSWORD_INVALID');throw reenter(body.account,captcha(e));}
        throw e;
      }
    }
    if(operation==='config'){
      const value=active?await query(path,body,signal,base,operation):await raw(path,body,signal,base);if(value.connected)return value;
      if(!startupAttempted&&!base){
        startupAttempted=true;const account=await book.preferred();
        if(account){try{return await renew(account,'',signal);}catch(e){if(e.name==='AbortError')throw e;return {connected:false,account,message:e.message,needsCaptcha:e.needsCaptcha===true};}}
      }
      return value;
    }
    const account=routes.get(base)||active;
    if(operation==='disconnect'){
      const value=await raw(path,body,signal,base);if(account)versions.set(account,(versions.get(account)||0)+1);if(account===active)active=null;return value;
    }
    if(['day','period','timetable','exams','grades','makeup-exams','select'].includes(operation))return query(path,body,signal,base,operation);
    return raw(path,body,signal,base);
  };
}
