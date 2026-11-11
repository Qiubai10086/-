import test from 'node:test';import assert from 'node:assert/strict';
import {authenticate} from '../web/native/auth.mjs';import {createSession} from '../web/native/protocol.mjs';import {cases} from './native/fixtures.mjs';import {createNativeBenchmark} from '../web/native/benchmark.mjs';
const auth=cases.find(c=>c.name==='auth-success').responses;
test('parallel candidate requests key before the login page resolves',async()=>{
 let keyStarted=false,release;const pageWait=new Promise(r=>release=r);const events=[];
 const p={clearAccount:async()=>{},async request(r){const path=new URL(r.url).pathname;events.push(r.method+' '+path);let response;
 if(path==='/users/sign_in')response=r.method==='GET'?auth[0]:auth[1];else if(path==='/xtgl/login_slogin.html'&&r.method==='GET'){await pageWait;response=auth[2];}
 else if(path==='/xtgl/login_getPublicKey.html'){keyStarted=true;release();response=auth[3];}else response=path==='/xtgl/login_slogin.html'?auth[4]:auth[5];
 return {status:200,headers:{'Content-Type':response.mime||'text/html'},body:response.text??JSON.stringify(response.data)};}};
 const result=await authenticate(createSession(p,'synthetic'),'synthetic-account','fictional-vpn','fictional-jw',()=>{},{parallelKey:true});assert.equal(result.connected,true);assert.equal(keyStarted,true);assert.ok(events.indexOf('GET /xtgl/login_getPublicKey.html')<events.indexOf('POST /xtgl/login_slogin.html'));
});
test('failed key experiment never submits a password or retries the key',async()=>{
 let keys=0,posts=0,closed=false;
 const p={clearAccount:async()=>{closed=true;},async request(r){let response;const path=new URL(r.url).pathname;if(path==='/users/sign_in')response=r.method==='GET'?auth[0]:auth[1];else if(path==='/xtgl/login_getPublicKey.html'){keys++;return {status:200,headers:{},body:'not a key'};}else if(r.method==='POST'){posts++;response=auth[4];}else response=auth[2];return {status:200,headers:{},body:response.text};}};
 await assert.rejects(authenticate(createSession(p,'synthetic'),'synthetic-account','fictional-vpn','fictional-jw',()=>{},{parallelKey:true}),e=>e.code==='UPSTREAM_HTTP');assert.equal(keys,1);assert.equal(posts,0);assert.equal(closed,true);
});
test('key independence needs all three actual send timestamps to precede login-page headers',async()=>{
 for(const valid of [true,false]){let round=0;const api=async(path,body)=>{if(path.endsWith('/config')||path.endsWith('/connect'))return {connected:true,account:'synthetic',accountRoute:'same',schoolDate:'2026-11-11',buildings:[{value:'sample'}]};if(path.endsWith('/timing-round'))round=body.round;if(path.endsWith('/timing'))return {stages:[],requests:[1,2,3].flatMap(round=>[{round,name:'GET 教务公钥',sentAtMs:valid||round!==2?100:300},{round,name:'GET 教务登录页',headersAtMs:200}])};return {};};
 let exported;const run=createNativeBenchmark(api,{load:async()=>({account:'synthetic',vpnPassword:'fictional',jwPassword:'fictional'})},async r=>exported=r);
 const report=await run({parallelKeyTrial:true});assert.equal(round,3);assert.equal(report.keyTrialPassed,valid);assert.equal(exported.keyTrialPassed,valid);}
});
