import test from 'node:test';import assert from 'node:assert/strict';
import {createSession} from '../web/native/protocol.mjs';import {fetchTimetable} from '../web/native/timetable.mjs';import {config,ttPage,ttData,grid} from './native/fixtures.mjs';
const page=ttPage+'<table id="sycjlrtabGrid"></table><table id="kfxsycjlrtabGrid"></table>';
test('main query and both lab streams start together; each lab retains ordered pagination',async()=>{
 let release;const allStarted=new Promise(r=>release=r),started=new Set(),events=[];let active=0,max=0;
 const plugin={clearAccount:async()=>{},async request(req){active++;max=Math.max(max,active);try{const path=new URL(req.url).pathname;if(req.method==='GET')return {status:200,headers:{},body:page};
 const params=new URLSearchParams(req.body),n=Number(params.get('queryModel.currentPage')||1);events.push([path,n]);started.add(path);if(started.size===3)release();await allStarted;
 const data=path.includes('xskbcx_cxXsgrkb')?ttData:path.startsWith('/xssygl/')?grid([{xmz_id:'lab-'+n,kcmc:'虚构实验'+n}],n,2,2):grid([{id:'open',xmmc:'虚构开放实验'}]);return {status:200,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)};
 }finally{active--;}}};
 const result=await fetchTimetable(createSession(plugin,'synthetic'),config,null,{pause:async()=>{}});assert.equal(started.size,3);assert.ok(max<=4&&max>=3);assert.equal(result.extraCourses.length,3);assert.equal(result.complete,true);assert.deepEqual(events.filter(([path])=>path.startsWith('/xssygl/')).map(([,n])=>n),[1,2]);assert.equal(new Set(events.slice(0,3).map(([path])=>path)).size,3);
});
test('a failed parallel laboratory prevents a partial timetable from being committed',async()=>{
 const plugin={clearAccount:async()=>{},async request(req){if(req.method==='GET')return {status:200,headers:{},body:page};const path=new URL(req.url).pathname;return {status:200,headers:{'Content-Type':'application/json'},body:JSON.stringify(path.includes('xskbcx_cxXsgrkb')?ttData:path.startsWith('/xssygl/')?{items:[],currentPage:1,totalPage:1,totalResult:1}:grid([]))};}};let profile=false;
 await assert.rejects(fetchTimetable(createSession(plugin,'synthetic'),config,()=>profile=true,{pause:async()=>{}}));assert.equal(profile,false);
});
