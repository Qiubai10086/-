// Existing trace files only. No browser, ADB, network or school API calls.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function parseTrace(text){return JSON.parse(text,(key,value,context)=>typeof value==='number'&&Number.isInteger(value)&&!Number.isSafeInteger(value)?context.source:value);}
function stats(values){if(!values.length)return {count:0,p50:null,p95:null,max:null};const a=[...values].sort((a,b)=>a-b);return {count:a.length,p50:a[Math.ceil(a.length*.5)-1],p95:a[Math.ceil(a.length*.95)-1],max:a.at(-1)};}
function union(intervals){const a=intervals.filter(([s,e])=>Number.isFinite(s)&&Number.isFinite(e)&&e>s).sort((a,b)=>a[0]-b[0]||a[1]-b[1]),out=[];for(const [s,e]of a){const last=out.at(-1);if(last&&s<=last[1])last[1]=Math.max(last[1],e);else out.push([s,e]);}return out;}
function busy(intervals,buckets){const a=union(intervals);let first=0;return buckets.map(({start,end})=>{while(first<a.length&&a[first][1]<=start)first++;let sum=0;for(let i=first;i<a.length&&a[i][0]<end;i++)sum+=Math.max(0,Math.min(end,a[i][1])-Math.max(start,a[i][0]));return sum/1000;});}
function bucketsFor(events,pid,start,end){
  const points=[...new Map(events.filter(e=>e.pid===pid&&e.args?.chrome_graphics_pipeline?.step==='STEP_RECEIVE_BEGIN_FRAME').map(e=>[e.ts,{ts:e.ts,seq:e.args.chrome_graphics_pipeline.frame_sequence}])).values()].sort((a,b)=>a.ts-b.ts);
  if(!points.length)return [{start,end,measurable:false,weight:1,reason:'no-begin-frame'}];
  if(points[0].ts>start)points.unshift({ts:start,synthetic:true});if(points.at(-1).ts<end)points.push({ts:end,synthetic:true});
  const out=[];for(let i=0;i<points.length-1;i++){
    const a=points[i],b=points[i+1];if(b.ts<=start||a.ts>=end)continue;
    const truncated=a.synthetic||b.synthetic||a.ts<start||b.ts>end;
    const delta=b.seq-a.seq;
    // A source sequence can advance while this renderer does not request frames.
    // Such a jump is not proof of lost trace data or extra interval boundaries.
    out.push({start:Math.max(start,a.ts),end:Math.min(end,b.ts),measurable:!truncated,weight:1,sequenceJump:Number.isSafeInteger(delta)&&delta!==1,reason:truncated?'window-edge':null});
  }return out;
}
function measure(events){
  const begin=events.find(e=>e.name==='h2-p-start'),finish=events.find(e=>e.name==='h2-p-end');assert.ok(begin&&finish&&finish.ts>begin.ts,'Missing measurement window');
  const pid=begin.pid,buckets=bucketsFor(events,pid,begin.ts,finish.ts),total=buckets.reduce((s,b)=>s+b.weight,0),timed=events.filter(e=>e.ph==='X'&&e.dur>=0);
  const names=new Map(events.filter(e=>e.name==='thread_name').map(e=>[[e.pid,e.tid].join(':'),e.args.name]));
  const gpuPids=new Set(events.filter(e=>e.name==='process_name'&&/GPU Process/.test(e.args.name)).map(e=>e.pid));
  const roots=timed.filter(e=>/^(RunTask|ThreadControllerImpl::RunTask)$/.test(e.name));
  const gpuSchedulerThreads=new Set(timed.filter(e=>gpuPids.has(e.pid)&&e.name==='Scheduler::RunTask').map(e=>[e.pid,e.tid].join(':')));
  const rasterKeys=new Set(timed.filter(e=>e.pid===pid&&e.name==='RasterTask').map(e=>[e.pid,e.tid].join(':')));
  const groups=new Map();for(const [key,name]of names){const [p]=key.split(':').map(Number);let role;if(p===pid&&name==='CrRendererMain')role='renderer-main';if(p===pid&&name==='Compositor')role='compositor';if(gpuPids.has(p)&&gpuSchedulerThreads.has(key))role='gpu:'+name;if(role){let a=groups.get(role);if(!a)groups.set(role,a=[]);a.push(key);}}
  for(const role of ['renderer-main','compositor'])if(!groups.has(role))groups.set(role,[]);
  if(![...groups.keys()].some(k=>k.startsWith('gpu:')))groups.set('gpu:missing',[]);
  const taskIntervals=key=>roots.filter(e=>[e.pid,e.tid].join(':')===key).map(e=>[e.ts,e.ts+e.dur]);
  const groupsResult={};
  function resultFor(intervals,available,reason){const values=busy(intervals,buckets),valid=buckets.map(b=>available&&b.measurable);const measured=buckets.reduce((s,b,i)=>s+(valid[i]?1:0),0);return {available,reason:available?null:reason,coverage:{candidateBuckets:buckets.length,expectedIntervals:total,measurableIntervals:measured,unmeasurableIntervals:total-measured,percent:measured/total*100},statisticsMs:stats(values.filter((v,i)=>valid[i]))};}
  for(const [role,keys]of groups){
    // Distinct GPU threads are never silently merged into a single gate.
    if(!keys.length){groupsResult[role]=resultFor([],false,'thread-missing');continue;}
    keys.sort();for(let i=0;i<keys.length;i++){const list=taskIntervals(keys[i]),label=keys.length===1?role:role+'#'+(i+1);groupsResult[label]=resultFor(list,list.length>0,'top-level-task-events-missing');}
  }
  const rasterRoots=[...rasterKeys].map(taskIntervals),allRasterRoots=rasterRoots.flat(),rasterComplete=rasterKeys.size>0&&rasterRoots.every(a=>a.length>0);
  groupsResult['raster-union']=resultFor(allRasterRoots,rasterComplete,rasterKeys.size?'worker-top-level-task-events-missing':'raster-thread-missing');
  const rasterSumValues=rasterRoots.map(a=>busy(a,buckets));
  const validBuckets=buckets.map(b=>b.measurable);
  const rasterSum=stats(buckets.map((b,i)=>rasterSumValues.reduce((s,a)=>s+a[i],0)).filter((v,i)=>rasterComplete&&validBuckets[i]));
  // Reference only: all recorded X slices on raster workers, including GC and
  // task-set completion. Without RunTask envelopes this remains a lower bound.
  const observedByWorker=[...rasterKeys].map(key=>timed.filter(e=>[e.pid,e.tid].join(':')===key).map(e=>[e.ts,e.ts+e.dur]));
  const observedUnion=busy(observedByWorker.flat(),buckets),observedSums=observedByWorker.map(a=>busy(a,buckets));
  return {windowMs:(finish.ts-begin.ts)/1000,windowDefinition:'Original h2-p-start/end scripted episode, including fixed gesture settling/tab waits; no active-only subgesture marks exist. Not relabelled as active-only.',beginFrameCoverage:{candidateBuckets:buckets.length,expectedIntervals:total,fullIntervals:buckets.filter(b=>b.measurable).length,windowEdgeBuckets:buckets.filter(b=>b.reason==='window-edge').length,sequenceJumpDiagnosticOnly:buckets.filter(b=>b.sequenceJump).length,intervalDurationMs:stats(buckets.filter(b=>b.measurable).map(b=>(b.end-b.start)/1000))},groups:groupsResult,rasterSumStatisticsMs:rasterSum,rasterEvidence:{workerThreads:rasterKeys.size,topLevelTaskCounts:rasterRoots.map(a=>a.length),observedUnionMs:stats(observedUnion.filter((v,i)=>validBuckets[i])),observedSumMs:stats(buckets.map((b,i)=>observedSums.reduce((s,a)=>s+a[i],0)).filter((v,i)=>validBuckets[i])),observedIsLowerBoundOnly:true},criticalPath:null};
}
function summarize(values){if(values.length!==3||!values.every(Number.isFinite))return {median:null,range:null};const a=[...values].sort((a,b)=>a-b);return {median:a[1],range:a[2]-a[0]};}
function aggregate(runs){
  const roles=[...new Set(runs.flatMap(r=>Object.keys(r.groups)))],groups={};
  for(const role of roles){const rows=runs.map(r=>r.groups[role]);const coverage=rows.map(r=>r?.coverage.percent??0);const allMeasurable=rows.every(r=>r?.available)&&coverage.every(v=>v>=95);groups[role]={measurable:allMeasurable,coveragePercent:coverage,p50:summarize(rows.map(r=>r?.statisticsMs.p50)),p95:summarize(rows.map(r=>r?.statisticsMs.p95)),max:summarize(rows.map(r=>r?.statisticsMs.max))};}
  const rasterObserved={};for(const type of ['observedUnionMs','observedSumMs']){rasterObserved[type]={};for(const q of ['p50','p95','max'])rasterObserved[type][q]=summarize(runs.map(r=>r.rasterEvidence[type][q]));}
  const overallCoveragePercent=[0,1,2].map(i=>Math.min(...Object.values(groups).map(g=>g.coveragePercent[i])));
  return {groups,overallCoveragePercent,rasterObservedReferenceOnly:rasterObserved,rasterSumReferenceOnly:Object.fromEntries(['p50','p95','max'].map(q=>[q,summarize(runs.map(r=>r.rasterSumStatisticsMs[q]))]))};
}
function gates(baseline,current){const roles=[...new Set([...Object.keys(baseline.groups),...Object.keys(current.groups)])],result={};for(const role of roles){const a=baseline.groups[role],b=current.groups[role];if(!a?.measurable||!b?.measurable){result[role]={measurable:false,absolute:null,relative:null,passed:null};continue;}const allowedIncreaseMs=Math.max(a.p95.median*.1,.3),increaseMs=b.p95.median-a.p95.median;result[role]={measurable:true,baselineP95Ms:a.p95.median,currentP95Ms:b.p95.median,increaseMs,allowedIncreaseMs,absolute:b.p95.median<=7,relative:increaseMs<=allowedIncreaseMs,passed:b.p95.median<=7&&increaseMs<=allowedIncreaseMs};}return result;}
function main(){
  const source=path.resolve(process.argv[2]||'.local/artifacts/hark2-t-native-20261105/standard-local'),out=path.resolve(process.argv[3]||'docs/hark2-t-offline-busy');
  const manifest=JSON.parse(fs.readFileSync('docs/hark2-t-native/metrics.json','utf8'));assert.equal(manifest.units.length,14);assert.equal(manifest.uiCommit,'485d4a587137ff1addce0f748eb92019b7407fbe');
  const report={instruction:6661340363,obsoleteInstruction:6661057499,sourceEvidenceCommit:'30f2e29698e42d5f1d6ff6ea5b37dc14cd4bc6cd',uiCommit:manifest.uiCommit,baselineCommit:manifest.baselineCommit,phoneUsed:false,newRecordings:0,percentile:'nearest-rank per interval; three-run median and full range',scope:'Throughput headroom only, not end-to-end latency; original scripted episodes include settling waits; raster incomplete envelopes are unknown, never zero.',allItemsPassed:null,items:[]};fs.mkdirSync(out,{recursive:true});
  for(const unit of manifest.units){const item={name:unit.name};for(const [label,variant]of[['baseline','d564365'],['current','485d4a5']]){const runs=[];for(let n=1;n<=3;n++){const file=path.join(source,unit.name,'repeat-'+n,variant+'-'+unit.section+'.trace.json'),raw=parseTrace(fs.readFileSync(file,'utf8')),r=measure(raw.traceEvents);runs.push(r);console.log(unit.name+' '+variant+' '+n);}item[label]={runs,...aggregate(runs)};}item.gates=gates(item.baseline,item.current);item.result=Object.values(item.gates).some(g=>!g.measurable)?'unmeasurable':Object.values(item.gates).every(g=>g.passed)?'within-budget':'over-budget';report.items.push(item);fs.writeFileSync(path.join(out,'metrics.json'),JSON.stringify(report,null,2)+'\n');}
  report.allItemsPassed=report.items.every(i=>i.result==='within-budget');fs.writeFileSync(path.join(out,'metrics.json'),JSON.stringify(report,null,2)+'\n');console.log('OFFLINE_BUSY_COMPLETE '+JSON.stringify({items:report.items.length,results:report.items.map(i=>({name:i.name,result:i.result}))}));
}
module.exports={parseTrace,stats,union,busy,bucketsFor,measure,summarize,aggregate,gates};if(require.main===module)main();
