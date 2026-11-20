import test from 'node:test';
import assert from 'node:assert/strict';
import {createSchoolTimings,requestName,parsed} from '../web/native/timing.mjs';
import {createSession} from '../web/native/protocol.mjs';
import {createNativeBenchmark} from '../web/native/benchmark.mjs';
test('timing labels and snapshots retain no URLs, queries, headers or accounts',()=>{
 const t=createSchoolTimings();t.round(2);const label=requestName('POST','https://jw.vpn.czjtu.edu.cn/kbcx/xskbcx_cxXsgrkb.html?account=private-value');
 const r=t.request(label,{queueMs:3,connectionMs:2,waitHeadersMs:7,downloadMs:1,body:'private-value'},4,20);t.parse(r,2);
 const report=t.snapshot();assert.equal(report.requests[0].queueMs,7);assert.equal(report.requests[0].parseMs,2);assert.equal(report.requests[0].round,2);assert.equal(report.requests[0].name,'POST 主课表');assert.ok(!JSON.stringify(report).includes('private-value'));assert.equal(requestName('GET','https://vpn.czjtu.edu.cn/private-value'),'GET 学校其他跳转');report.requests[0].parseMs=99;assert.equal(t.snapshot().requests[0].parseMs,2);
});
test('missing network phases remain unmeasured, not zero; records are bounded and resettable',()=>{
 const t=createSchoolTimings();for(let i=0;i<405;i++)t.request('GET 学校其他跳转',undefined,0,1);const rows=t.snapshot().requests;assert.equal(rows.length,400);assert.equal(rows[0].connectionMs,null);assert.equal(rows[0].waitHeadersMs,null);t.reset();assert.equal(t.snapshot().requests.length,0);
});
test('parse and stage measurements preserve successful results and original failures',async()=>{
 const calls=[];assert.equal(parsed({onParse:ms=>calls.push(ms)},()=>42),42);assert.throws(()=>parsed({onParse:ms=>calls.push(ms)},()=>{throw Error('synthetic');}));assert.equal(calls.length,2);assert.ok(calls.every(x=>x>=0));let tick=0;const t=createSchoolTimings({clock:()=>tick});t.round(1);assert.equal(await t.stage('课表',async()=>{tick=8;return 1;}),1);await assert.rejects(t.stage('考试',async()=>{tick=11;throw Error('synthetic');}));assert.deepEqual(t.snapshot().stages,[{round:1,name:'课表',totalMs:8},{round:1,name:'考试',failed:true,totalMs:3}]);
});
test('session times redirects independently and records failed requests without leaking request data',async()=>{
 const t=createSchoolTimings();let count=0;const plugin={clearAccount:async()=>{},request:async()=>{if(++count===1)return {status:302,body:'',headers:{Location:'/done'},timing:{connectionMs:1,waitHeadersMs:2,downloadMs:3}};if(count===2)return {status:200,body:'{}',headers:{}};throw {code:'UPSTREAM_TIMEOUT',data:{timing:{queueMs:4}}};}};
 const s=createSession(plugin,'synthetic',{timings:t});await s.request('GET','https://vpn.czjtu.edu.cn/users/sign_in');await assert.rejects(s.request('POST','https://vpn.czjtu.edu.cn/users/sign_in',{password:'not-a-real-password'}));assert.equal(t.snapshot().requests.length,3);assert.equal(t.snapshot().requests[2].failed,true);assert.ok(!JSON.stringify(t.snapshot()).includes('not-a-real-password'));
});
function setup(fail=false){const calls=[],exports=[],credentials={account:'synthetic',vpnPassword:'fictional-vpn',jwPassword:'fictional-jw'};let tick=0;
 const api=async(path,body,signal,base)=>{calls.push({path,body:body?{...body}:undefined,base});tick+=10;if(path.endsWith('/config')||path.endsWith('/connect'))return {connected:true,account:'synthetic',accountRoute:'same-route',schoolDate:'2026-11-11',buildings:[{value:'sample'}]};if(path.endsWith('/timing'))return {requests:[],stages:[]};if(fail&&path.endsWith('/timetable'))throw Error('synthetic unavailable');return {};};
 return {calls,exports,credentials,run:createNativeBenchmark(api,{load:async()=>credentials},async r=>exports.push(r),{clock:()=>tick})};}
test('benchmark performs exactly three complete logins and equivalent three-query batches',async()=>{
 const s=setup(),report=await s.run({building:'sample'});assert.equal(report.rounds.length,3);assert.equal(s.calls.filter(c=>c.path==='/api/connect').length,3);assert.equal(s.calls.filter(c=>['/api/timetable','/api/exams','/api/day'].includes(c.path)).length,9);assert.ok(s.calls.filter(c=>c.path==='/api/connect').every(c=>c.body.resumeRoute==='same-route'&&c.body.manualLogin===false));assert.equal(s.exports.length,1);assert.ok(!JSON.stringify(report).includes('fictional-vpn'));assert.deepEqual(s.credentials,{account:'',vpnPassword:'',jwPassword:''});
});
test('benchmark stops and exports partial failure without automatic retries',async()=>{const s=setup(true);await assert.rejects(s.run());assert.equal(s.calls.filter(c=>c.path==='/api/connect').length,1);assert.equal(s.exports[0].failed,true);assert.equal(s.credentials.vpnPassword,'');});
