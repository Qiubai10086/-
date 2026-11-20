import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createSecureAccountBook,createRememberedApi,eligible,SEVEN_DAYS} from '../web/native/vault.mjs';
import {SchoolError} from '../web/native/protocol.mjs';
import {createSession} from '../web/native/protocol.mjs';
import {authenticate} from '../web/native/auth.mjs';
import {cases} from './native/fixtures.mjs';

function fixture(){
  let clock=1000;const rows=new Map();
  const vault={async list(){return {accounts:[...rows.values()].map(({vpnPassword,jwPassword,...r})=>({...r}))};},async save(v){
    const old=rows.get(v.account);if(!old&&!v.manualLogin)throw Error('not found');
    const next=v.manualLogin?{account:v.account,vpnPassword:v.vpnPassword,jwPassword:v.jwPassword,savedAt:clock,lastManualLogin:clock,invalid:false,invalidReason:'',autoLoginEnabled:true,preferred:old?.preferred||false}: {...old};
    for(const key of ['name','preferred','autoLoginEnabled','invalidReason'])if(key in v)next[key]=v[key];
    if(v.invalidReason==='PASSWORD_INVALID')next.invalid=true;rows.set(v.account,next);return next;
  },async load({account,automatic}){const r=rows.get(account);if(!r||r.invalid||clock-r.lastManualLogin>=SEVEN_DAYS||clock<r.lastManualLogin||(automatic&&!r.autoLoginEnabled))throw Object.assign(Error('ineligible'),{code:r?.invalidReason==='CAPTCHA_REQUIRED'?'CAPTCHA_REQUIRED':'REENTER_PASSWORD'});return {...r};},async forget({account}){rows.delete(account);},async clear(){rows.clear();}};
  const book=createSecureAccountBook(vault);let connections=0,queries=0,connected=false,queryFailures=0,loginError=null;
  const value={connected:true,account:'synthetic-a',accountRoute:'/api/accounts/a/session'};
  const raw=async(path,body)=>{
    if(path==='/api/config')return connected?value:{connected:false};
    if(path==='/api/connect'){connections++;await new Promise(r=>setTimeout(r,2));if(loginError)throw loginError;connected=true;return value;}
    if(path==='/api/disconnect'){connected=false;return {ok:true};}
    queries++;if(queryFailures-->0)throw new SchoolError('expired','AUTH_EXPIRED');return {complete:true};
  };
  return {rows,vault,book,raw,api:createRememberedApi(raw,book,{now:()=>clock}),get connections(){return connections;},get queries(){return queries;},get clock(){return clock;},set clock(n){clock=n;},failQueries(n){queryFailures=n;},failLogin(e){loginError=e;}};
}
async function remember(f){await f.book.save({account:'synthetic-a',vpnPassword:'test-vpn',jwPassword:'test-jw',manualLogin:true});await f.book.setPreferred('synthetic-a');}
test('A2 seven day boundary is exclusive; rollback and invalid records are not eligible',()=>{
  const r={lastManualLogin:1000,invalid:false,autoLoginEnabled:true};
  assert.equal(eligible(r,1000+SEVEN_DAYS-1),true);assert.equal(eligible(r,1000+SEVEN_DAYS),false);assert.equal(eligible(r,999),false);assert.equal(eligible({...r,invalid:true},2000),false);
});
test('A2 cold start silently reconnects once without sliding the manual clock',async()=>{
  const f=fixture();await remember(f);f.clock+=10000;assert.equal((await f.api('/api/config')).connected,true);
  assert.equal(f.connections,1);assert.equal(f.rows.get('synthetic-a').lastManualLogin,1000);await f.api('/api/config');assert.equal(f.connections,1);
});
test('A2 expired cold start pre-fills account and never submits saved passwords',async()=>{
  const f=fixture();await remember(f);f.clock+=SEVEN_DAYS;const v=await f.api('/api/config');assert.equal(v.connected,false);assert.equal(v.account,'synthetic-a');assert.match(v.message,/请重新输入密码/);await f.api('/api/config');assert.equal(f.connections,0);
});
test('A2 an expired query retries only once; next query cannot start another login loop',async()=>{
  const f=fixture();await remember(f);await f.api('/api/config');f.failQueries(10);
  await assert.rejects(f.api('/api/day',{},undefined,'/api/accounts/a/session'),e=>e.code==='AUTH_REQUIRED');
  assert.equal(f.connections,2);assert.equal(f.queries,2);await assert.rejects(f.api('/api/exams',{},undefined,'/api/accounts/a/session'));assert.equal(f.connections,2);
});
test('A2 simultaneous session expirations share one renewal and each retry once',async()=>{
  const f=fixture();await remember(f);await f.api('/api/config');f.failQueries(3);
  await Promise.all(['day','timetable','exams'].map(k=>f.api('/api/'+k,{},undefined,'/api/accounts/a/session')));
  assert.equal(f.connections,2);assert.equal(f.queries,6);
});
test('A2 password error marks the encrypted record invalid and forbids another automatic attempt',async()=>{
  const f=fixture();await remember(f);f.failLogin(Object.assign(new SchoolError('wrong','AUTH_REQUIRED'),{authReason:'PASSWORD_INVALID'}));
  const v=await f.api('/api/config');assert.equal(v.connected,false);assert.equal(f.rows.get('synthetic-a').invalid,true);
  const restarted=createRememberedApi(f.raw,f.book,{now:()=>f.clock});await restarted('/api/config');assert.equal(f.connections,1);await assert.rejects(f.book.load('synthetic-a'));
});
test('A2 captcha stops automatic login and offers manual verification rather than another login',async()=>{
  const f=fixture();await remember(f);f.failLogin(Object.assign(new SchoolError('captcha','AUTH_REQUIRED'),{authReason:'CAPTCHA_REQUIRED'}));
  const v=await f.api('/api/config');assert.equal(v.needsCaptcha,true);assert.match(v.message,/打开学校页面手动验证/);assert.equal(f.rows.get('synthetic-a').autoLoginEnabled,false);await f.api('/api/config');assert.equal(f.connections,1);
});
test('A2 network login failure stops automatic login but does not label a password wrong',async()=>{
  const f=fixture();await remember(f);f.failLogin(new SchoolError('network','UPSTREAM_NETWORK'));await f.api('/api/config');assert.equal(f.rows.get('synthetic-a').invalid,false);assert.equal(f.rows.get('synthetic-a').autoLoginEnabled,false);assert.equal(f.connections,1);
});
test('A2 profile updates and saved-account selection never renew lastManualLogin',async()=>{
  const f=fixture();await remember(f);f.clock+=10000;await f.book.save({account:'synthetic-a',manualLogin:false,name:'虚构姓名'});await f.book.updateProfile('synthetic-a',{name:'另一个合成名',accountRoute:'/api/accounts/a/session'});assert.equal(f.rows.get('synthetic-a').lastManualLogin,1000);assert.equal((await f.book.profile('synthetic-a')).accountRoute,'/api/accounts/a/session');
});
test('A2 logout keeps credentials unless forgotten and disables startup auto login',async()=>{
  const f=fixture();await remember(f);await f.api('/api/config');await f.api('/api/disconnect',{});await f.book.setPreferred(null);
  assert.equal(f.rows.size,1);assert.equal(await f.book.preferred(),null);assert.equal(f.rows.get('synthetic-a').autoLoginEnabled,false);await f.book.forget('synthetic-a');assert.equal(f.rows.size,0);
});
test('A2 native book uses SecureVault and the existing external verification link remains external',async()=>{
  const book=await readFile('web/account-book.mjs','utf8'),entry=await readFile('web/native/entry.mjs','utf8'),html=await readFile('web/index.html','utf8');
  assert.match(book,/createNativeAccountBook/);assert.match(entry,/registerPlugin\('SecureVault'\)/);assert.match(html,/id="login-verify"[^>]+https:\/\/vpn.czjtu.edu.cn[^>]+target="_blank"/);
});
test('A2 actual auth parser distinguishes wrong passwords from captcha without posting a captcha form',async()=>{
  for(const [name,reason] of [['auth-vpn-password-error','PASSWORD_INVALID'],['auth-jw-password-error','PASSWORD_INVALID'],['auth-captcha','CAPTCHA_REQUIRED']]){
    const rows=structuredClone(cases.find(c=>c.name===name).responses);let requests=0;
    const session=createSession({clearAccount:async()=>{},request:async()=>{requests++;const r=rows.shift();return {status:r.status??200,headers:{'Content-Type':r.mime||'text/html'},body:r.text??JSON.stringify(r.data)};}},'synthetic-a');
    await assert.rejects(authenticate(session,'synthetic-a','v','j'),e=>e.authReason===reason);
  }
  let requests=0;const session=createSession({clearAccount:async()=>{},request:async()=>{requests++;return {status:200,headers:{'Content-Type':'text/html'},body:'<form action="/users/sign_in"><input name="user[login]"><input name="user[password]"><input name="captcha"></form>'};}},'synthetic-a');
  await assert.rejects(authenticate(session,'synthetic-a','v','j'),e=>e.authReason==='CAPTCHA_REQUIRED');assert.equal(requests,1);
});
test('A2 captcha during a query stops immediately without an automatic login attempt',async()=>{
  const f=fixture();await remember(f);let connects=0;
  const raw=async(path,...args)=>{if(path==='/api/day')throw new SchoolError('captcha','CAPTCHA_REQUIRED');if(path==='/api/connect')connects++;return f.raw(path,...args);};
  const api=createRememberedApi(raw,f.book,{now:()=>f.clock});await api('/api/config');
  await assert.rejects(api('/api/day',{},undefined,'/api/accounts/a/session'),e=>e.needsCaptcha===true);assert.equal(connects,1);assert.equal(f.rows.get('synthetic-a').autoLoginEnabled,false);
});
test('A2 configuration refresh after session expiry also renews at most once',async()=>{
  const f=fixture();await remember(f);let expired=false,resumed;
  const raw=async(path,...args)=>{if(path==='/api/config'&&expired){expired=false;throw new SchoolError('expired','AUTH_EXPIRED');}if(path==='/api/connect')resumed=args[0].resumeRoute;return f.raw(path,...args);};
  const api=createRememberedApi(raw,f.book,{now:()=>f.clock});await api('/api/config');expired=true;assert.equal((await api('/api/config')).connected,true);assert.equal(f.connections,2);assert.equal(resumed,'/api/accounts/a/session');
});
test('A2 a parallel request cancelled by session replacement waits for the existing renewal',async()=>{
  const f=fixture();await remember(f);let fail=true,examCalls=0;
  const raw=async(path,...args)=>{
    if(path==='/api/day'&&fail){fail=false;throw new SchoolError('expired','AUTH_EXPIRED');}
    if(path==='/api/exams'&&examCalls++===0){await new Promise(r=>setTimeout(r,1));throw new SchoolError('old cookie client closed','UPSTREAM_NETWORK');}
    return f.raw(path,...args);
  };
  const api=createRememberedApi(raw,f.book,{now:()=>f.clock});await api('/api/config');
  await Promise.all([api('/api/day',{},undefined,'/api/accounts/a/session'),api('/api/exams',{},undefined,'/api/accounts/a/session')]);assert.equal(f.connections,2);assert.equal(examCalls,2);
});

test('U10 restore checks seven days locally, never logs in until a query rejects the saved session',async()=>{
 const f=fixture();await remember(f);let requests=[],renews=0;
 const raw=async(path,...args)=>{requests.push(path);if(path==='/api/restore')return {connected:true,account:'synthetic-a',accountRoute:'/api/accounts/a/session'};return f.raw(path,...args);};
 const api=createRememberedApi(raw,f.book,{now:()=>f.clock,onRenew:()=>renews++});
 assert.equal((await api('/api/restore',{config:{account:'synthetic-a'}})).connected,true);assert.deepEqual(requests,['/api/restore']);assert.equal(f.connections,0);
 f.failQueries(3);await Promise.all(['timetable','exams','day'].map(k=>api('/api/'+k,{},undefined,'/api/accounts/a/session')));
 assert.equal(f.connections,1);assert.equal(renews,1);assert.equal(f.queries,6);assert.equal(f.rows.get('synthetic-a').lastManualLogin,1000);
 f.clock+=SEVEN_DAYS;requests=[];assert.equal((await api('/api/restore',{config:{account:'synthetic-a'}})).connected,false);assert.deepEqual(requests,[]);
});
test('U10 a rejected retry never starts a second login and other account caches cannot restore',async()=>{
 const f=fixture();await remember(f);let renews=0;
 const api=createRememberedApi(async(path,...args)=>path==='/api/restore'?{connected:true,account:'synthetic-a',accountRoute:'/api/accounts/a/session'}:f.raw(path,...args),f.book,{now:()=>f.clock,onRenew:()=>renews++});
 assert.equal((await api('/api/restore',{config:{account:'other'}})).connected,false);
 await api('/api/restore',{config:{account:'synthetic-a'}});f.failQueries(10);await assert.rejects(api('/api/day',{},undefined,'/api/accounts/a/session'),e=>e.code==='AUTH_REQUIRED');
 await assert.rejects(api('/api/exams',{},undefined,'/api/accounts/a/session'));assert.equal(f.connections,1);assert.equal(renews,1);
});
