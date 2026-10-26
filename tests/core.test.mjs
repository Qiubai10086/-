import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {queryAll, mask, schoolDay, roomRows, roomLabel, readJson} from '../src/core.mjs';

const row = n => ({cdbh:String(n),cdmc:`C${n}`,lh:'11'});

test('room labels remove only the selected building prefix and preserve room identifiers',()=>{
  assert.equal(roomLabel('思源楼101','思源楼'),'101');
  assert.equal(roomLabel('思源楼—201-1','思源楼'),'201-1');
  assert.equal(roomLabel('知行楼-C307-智慧教室','知行楼'),'C307-智慧教室');
  assert.equal(roomLabel('天佑楼 401','天佑楼'),'401');
  assert.equal(roomLabel('思源楼101','全部'),'思源楼101');
  assert.equal(roomLabel('思源楼101','知行楼'),'思源楼101');
  assert.equal(roomLabel('思源楼','思源楼'),'思源楼');
});
const page = (n,items,total=3,pages=2)=>({currentPage:n,totalPage:pages,totalResult:total,items});
test('single-period masks, duplicate selections and school date mapping',()=>{
  assert.equal(mask([1,3,3]),5); assert.equal(mask([12]),2048);
  assert.throws(()=>mask([0])); assert.throws(()=>mask([]));
  assert.deepEqual(schoolDay('2026-10-26',{schoolDate:'2026-10-21',week:7,weekday:3,minDate:'2026-10-21',maxDate:'2027-01-24'}),{week:8,weekday:1});
});
test('collect every page and check the total',async()=>{
  const requested=[];
  const result = await queryAll(async(_,n)=>{requested.push(n); return n===1?page(1,[row(1),row(2)]):page(2,[row(3)]);},{});
  assert.deepEqual(requested,[1,2]); assert.equal(result.rooms.length,3); assert.equal(result.complete,true);
});
test('duplicate pages, shifting totals and truncated data fail closed',async()=>{
  await assert.rejects(queryAll(async(_,n)=>n===1?page(1,[row(1),row(2)]):page(2,[row(2)]),{}),/重复/);
  await assert.rejects(queryAll(async(_,n)=>n===1?page(1,[row(1),row(2)]):page(2,[row(3)],4),{}),/数量发生变化/);
  await assert.rejects(queryAll(async()=>page(1,[row(1)],2,1),{}),/不完整/);
});
test('zero rooms is a complete empty result; HTML login is not',async()=>{
  assert.equal((await queryAll(async()=>page(1,[],0,0),{})).total,0);
  await assert.rejects(readJson(new Response('<html>登录</html>',{headers:{'content-type':'text/html'}})),/重新登录/);
});
test('backend error detail and auth code survive HTTP errors',async()=>{
  const response=new Response(JSON.stringify({error:'请重新连接学校',code:'AUTH_EXPIRED'}),{status:401,headers:{'content-type':'application/json'}});
  await assert.rejects(readJson(response),error=>error.message==='请重新连接学校' && error.code==='AUTH_EXPIRED');
});
test('unqueried periods never become available, and consecutive availability merges',()=>{
  const rows=roomRows({1:{complete:true,rooms:[{code:'1',name:'C301'}]},2:{complete:true,rooms:[{code:'1',name:'C301'}]}});
  assert.deepEqual([...rows[0].free],[1,2]);
  assert.deepEqual(rows[0].spans,[{start:1,end:2,free:true,matches:true},{start:3,end:12,free:false,matches:false}]);
  assert.equal(roomRows({1:{complete:true,rooms:[{code:'1',name:'C301'}]}},2).length,0);
});

const freePeriods = values => Object.fromEntries(values.map(n => [n, {complete:true, rooms:[{code:'1',name:'C301'}]}]));
const matchingWindows = (periods, minimum) => roomRows(periods, minimum).flatMap(room => room.spans.filter(s => s.matches).map(s => [s.start,s.end]));

test('four-period filter highlights only eligible windows in a matching room',()=>{
  const periods=freePeriods([1,2,3,4,11,12]);
  const rooms=roomRows(periods,4);
  assert.deepEqual(matchingWindows(periods,4),[[1,4]]);
  assert.deepEqual([...rooms[0].free],[1,2,3,4,11,12]);
  assert.equal(rooms[0].spans.find(s=>s.start===11).matches,false);
  assert.deepEqual(matchingWindows(periods,2),[[1,4],[11,12]]);
  assert.deepEqual(matchingWindows(periods,1),[[1,4],[11,12]]);
});

test('two-period filter does not highlight isolated free periods',()=>{
  const periods=freePeriods([1,2,5,9]);
  assert.deepEqual(matchingWindows(periods,2),[[1,2]]);
  assert.deepEqual(matchingWindows(periods,1),[[1,2],[5,5],[9,9]]);
  assert.equal(roomRows(periods,4).length,0);
});

test('consecutive means at least the selected count and may cross lunch or dinner',()=>{
  assert.deepEqual(matchingWindows(freePeriods([3,4,5,6]),4),[[3,6]]);
  assert.deepEqual(matchingWindows(freePeriods([7,8,9,10]),4),[[7,10]]);
  assert.deepEqual(matchingWindows(freePeriods([1,2,3,4,5,6]),4),[[1,6]]);
});

test('unknown, incomplete and confirmed unavailable periods interrupt a window',()=>{
  const periods=freePeriods([1,2,4,5]);
  assert.equal(roomRows(periods,4).length,0);
  periods[3]={complete:false,rooms:[{code:'1',name:'C301'}]};
  assert.equal(roomRows(periods,4).length,0);
  periods[3]={complete:true,rooms:[]};
  assert.equal(roomRows(periods,4).length,0);
  periods[3]=freePeriods([3])[3];
  assert.deepEqual(matchingWindows(periods,4),[[1,5]]);
});

test('school index-first array overrides cannot corrupt masks, rooms or pagination checks',async()=>{
  const source=fs.readFileSync(new URL('../src/core.mjs',import.meta.url),'utf8').replace(/^export /gm,'');
  const result=await vm.runInNewContext(`
    Array.prototype.some=function(callback){for(let i=0;i<this.length;i++)if(callback(i,this[i],this))return true;return false};
    Array.prototype.filter=function(callback){const out=[];for(let i=0;i<this.length;i++)if(callback(i,this[i],this))out.push(this[i]);return out};
    Array.prototype.every=function(){return true};
    ${source}
    (async()=>{
      const room={code:'1',name:'思源楼-119'};
      const periods={1:{complete:true,rooms:[room]},2:{complete:true,rooms:[room]},3:{complete:true,rooms:[]}};
      const rows=roomRows(periods,2);
      const spans=filterValues(rows[0].spans,s=>s.matches);
      let invalidMask=false, invalidPage=false, invalidCalls=0;
      try{mask([0])}catch{invalidMask=true}
      try{await queryAll(async()=>{invalidCalls++;return{currentPage:1,totalPage:'invalid',totalResult:1,items:[{cdbh:'1',cdmc:'119'}]}},{})}catch(error){invalidPage=error.message.includes('格式或分页')}
      const pages=await queryAll(async(_,page)=>({currentPage:page,totalPage:2,totalResult:2,items:[{cdbh:String(page),cdmc:'教室'+page}]}),{});
      return{weekMask:mask([7],20),periodMask:mask([12]),rooms:rows.length,spans:spans.length,start:spans[0].start,end:spans[0].end,invalidMask,invalidPage,invalidCalls,paged:pages.rooms.length,originalSome:[7].some(v=>v===0)};
    })()
  `,{DOMException});
  assert.deepEqual(JSON.parse(JSON.stringify(result)),{weekMask:64,periodMask:2048,rooms:1,spans:1,start:1,end:2,invalidMask:true,invalidPage:true,invalidCalls:1,paged:2,originalSome:true});
});
