const test=require('node:test'),assert=require('node:assert/strict');
const {parseTrace,stats,union,busy,bucketsFor,measure,gates}=require('../tools/measure-offline-busy.cjs');
test('union clips crossing and nested tasks without double-counting',()=>{
  const tasks=[[0,8000],[1000,3000],[6000,12000],[15000,19000]];
  assert.deepEqual(union(tasks),[[0,12000],[15000,19000]]);
  assert.deepEqual(busy(tasks,[{start:0,end:10000},{start:10000,end:20000}]),[10,6]);
  // Workers overlap for 2ms: their union is4ms, their sum is6ms.
  assert.deepEqual(busy([[0,3000],[1000,4000]],[{start:0,end:5000}]),[4]);
  assert.equal(busy([[0,3000]],[{start:0,end:5000}])[0]+busy([[1000,4000]],[{start:0,end:5000}])[0],6);
});
test('window edges are unmeasurable but sequence jumps do not invent trace gaps',()=>{
  const events=[[0,1],[10000,2],[20000,4],[30000,5]].map(([ts,seq])=>({pid:1,ts,args:{chrome_graphics_pipeline:{step:'STEP_RECEIVE_BEGIN_FRAME',frame_sequence:seq}}}));
  const b=bucketsFor(events,1,2000,28000);
  assert.deepEqual(b.map(x=>({ok:x.measurable,weight:x.weight,reason:x.reason})),[{ok:false,weight:1,reason:'window-edge'},{ok:true,weight:1,reason:null},{ok:false,weight:1,reason:'window-edge'}]);assert.equal(b[1].sequenceJump,true);
});
test('64-bit trace identifiers retain adjacent exact values',()=>{
  const r=parseTrace('{"a":9007199254740992,"b":9007199254740993,"small":5}');assert.equal(r.a,'9007199254740992');assert.equal(r.b,'9007199254740993');assert.notEqual(r.a,r.b);assert.equal(r.small,5);
});
test('missing worker task envelopes are unknown, not zero load',()=>{
  const es=[{name:'h2-p-start',pid:1,ts:0},{name:'h2-p-end',pid:1,ts:20000},{name:'thread_name',pid:1,tid:2,args:{name:'ThreadPoolForegroundWorker'}},...[0,10000,20000].map((ts,i)=>({pid:1,ts,args:{chrome_graphics_pipeline:{step:'STEP_RECEIVE_BEGIN_FRAME',frame_sequence:i+1}}})),{name:'RasterTask',ph:'X',pid:1,tid:2,ts:1000,dur:1000}];
  const r=measure(es);assert.equal(r.groups['raster-union'].available,false);assert.equal(r.groups['raster-union'].coverage.percent,0);assert.equal(r.groups['raster-union'].statisticsMs.p95,null);assert.equal(r.rasterEvidence.observedUnionMs.p95,1);assert.equal(r.rasterEvidence.observedIsLowerBoundOnly,true);
});
test('gate uses unrounded threshold and coverage, with both increase alternatives',()=>{
  const a={groups:{main:{measurable:true,p95:{median:2}}}},b={groups:{main:{measurable:true,p95:{median:2.30000001}}}};assert.equal(gates(a,b).main.relative,false);
  assert.equal(gates({groups:{main:{measurable:true,p95:{median:6}}}},{groups:{main:{measurable:true,p95:{median:6.5}}}}).main.passed,true);
  assert.equal(gates({groups:{main:{measurable:true,p95:{median:7}}}},{groups:{main:{measurable:true,p95:{median:7.00000001}}}}).main.absolute,false);
  assert.equal(gates(a,{groups:{main:{measurable:false,p95:{median:0}}}}).main.passed,null);
  assert.equal(stats([]).p95,null);assert.equal(stats([4,1,2,3]).p95,4);
});
