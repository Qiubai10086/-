// Hark2 P1–P5: fixed, frontend-only Android Chrome comparison. Node 24, no packages.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const {EventEmitter}=require('node:events'),{performance}=require('node:perf_hooks');
const option=name=>{const i=process.argv.indexOf('--'+name);return i<0?undefined:process.argv[i+1];};
const base=option('base'),endpoint=option('cdp')||'http://127.0.0.1:9223',out=option('out'),adb=option('adb'),serial=option('serial');
if(require.main===module&&(!base||!out||!adb||!serial))throw Error('Required: --base --out --adb --serial');
const variants=(option('cases')||'d008e2a,c4b02a4,7e347fb,7878f07,noglow,noblur,nocontain,noodo').split(',');
const allowed=new Set(['d008e2a','c4b02a4','7e347fb','7878f07','noglow','noblur','nocontain','noodo','control','jsheader','nohighlight','u4a','u4b','u4c','origin-scale']);
const switchRef=option('switch-ref')||'7878f07';
if(!/^[a-f0-9]{7}$/.test(switchRef))throw Error('Switch ref must be an explicit seven-character snapshot');
if(variants.some(v=>['u4a','u4b','u4c'].includes(v))&&!option('switch-ref'))throw Error('U4 ablation requires --switch-ref pointing to the U4 snapshot');
if(variants.some(v=>!allowed.has(v)&&!/^[a-f0-9]{7}$/.test(v)))throw Error('Unknown comparison case');
const selected=new Set((option('sections')||'week,sheet,classrooms,exams,animation,scroll').split(','));
if([...selected].some(name=>!['week','sheet','classrooms','exams','animation','scroll','f8','slider','theme','building'].includes(name)))throw Error('Unknown measurement section');
const appearance=option('appearance'),glass=option('glass')||'clear';
if(appearance&&!['dark','light'].includes(appearance))throw Error('Unknown appearance');
if(!['clear','frosted'].includes(glass))throw Error('Unknown glass');
const beginFrameTarget=option('begin-frame-ms');
if(beginFrameTarget&&!['8.3','16.7'].includes(beginFrameTarget))throw Error('Expected BeginFrame must be8.3 or16.7ms');
if(require.main===module)fs.mkdirSync(out,{recursive:true});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const categories='devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.frame,blink.user_timing,cc,benchmark,viz,gpu';
function display(){const text=execFileSync(adb,['-s',serial,'shell','dumpsys','display'],{encoding:'utf8'});return {activeModeId:Number(text.match(/mActiveModeId=(\d+)/)?.[1]),renderHz:Number(text.match(/renderFrameRate\s+([\d.]+)/)?.[1])};}
function usbConditions(){
  const battery=execFileSync(adb,['-s',serial,'shell','dumpsys','battery'],{encoding:'utf8'});
  const thermal=execFileSync(adb,['-s',serial,'shell','dumpsys','thermalservice'],{encoding:'utf8'});
  const number=name=>Number(battery.match(new RegExp('(?:^|\\n)\\s*'+name+':\\s*(\\d+)'))?.[1]);
  return {utc:new Date().toISOString(),batteryTemperatureC:number('temperature')/10,batteryLevel:number('level'),batteryStatus:number('status'),usbPowered:/USB powered:\s*true/.test(battery),acPowered:/AC powered:\s*true/.test(battery),wirelessPowered:/Wireless powered:\s*true/.test(battery),thermalStatus:Number(thermal.match(/Thermal Status:\s*(\d+)/)?.[1])};
}
function assertUsbConditions(value){
  if(!value.usbPowered||value.acPowered||value.wirelessPowered)throw Error('USB supply changed; invalidate and repeat the whole item');
  if(!Number.isFinite(value.batteryTemperatureC)||value.batteryTemperatureC>38)throw Error('Battery temperature invalid or above38C; pause until<=36C before another item');
  if(!Number.isFinite(value.thermalStatus)||value.thermalStatus>0)throw Error('Thermal warning; retain evidence and invalidate the whole item');
}

async function connect(){
  const ver=await(await fetch(endpoint+'/json/version')).json(),ws=new WebSocket(ver.webSocketDebuggerUrl),pending=new Map(),events=new EventEmitter();let id=0,session;
  ws.onmessage=event=>{const m=JSON.parse(event.data);if(m.id){const p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}}else if(!m.sessionId||m.sessionId===session)events.emit(m.method,m.params);};
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  const send=(method,params={})=>{const n=++id;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(n);reject(Error('CDP timeout '+method));},20000);pending.set(n,{resolve,reject,timer});ws.send(JSON.stringify({id:n,method,params,sessionId:session}));});};
  const target=(await send('Target.getTargets')).targetInfos.find(t=>t.type==='page'&&t.url.startsWith(base+'/'));
  if(!target)throw Error('Manually opened project test tab not found');
  session=(await send('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;
  const evaluate=async(fn,arg)=>{const r=await send('Runtime.evaluate',{expression:`(${fn.toString()})(${JSON.stringify(arg)??'undefined'})`,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  return {send,evaluate,events,version:ver.Browser,close:()=>ws.close()};
}

function analyze(events){
  const marks=events.filter(e=>e.name==='h2-p-start'||e.name==='h2-p-end');
  const start=marks.find(e=>e.name==='h2-p-start'),end=marks.find(e=>e.name==='h2-p-end');if(!start||!end)throw Error('Measurement time marks missing');
  const pid=start.pid,inside=e=>e.ts>=start.ts&&e.ts<=end.ts;
  const records=events.filter(e=>e.pid===pid&&e.name==='PipelineReporter'&&e.args?.frame_reporter&&inside(e));
  const rank={STATE_NO_UPDATE_DESIRED:0,STATE_DROPPED:1,STATE_PRESENTED_PARTIAL:2,STATE_PRESENTED_ALL:3},frames=new Map();
  for(const e of records){const f=e.args.frame_reporter,key=[f.layer_tree_host_id,f.frame_source,f.frame_sequence].join(':');if(!(f.state in rank))throw Error('Unknown frame state '+f.state);const old=frames.get(key);if(!old||rank[f.state]>rank[old.state])frames.set(key,{ts:e.ts,sequence:f.frame_sequence,state:f.state,type:f.frame_type||'NORMAL',affectsSmoothness:!!f.affects_smoothness});else if(old.state===f.state&&f.affects_smoothness)old.affectsSmoothness=true;}
  const ordered=[...frames.values()].sort((a,b)=>a.ts-b.ts),expected=ordered.filter(f=>f.state!=='STATE_NO_UPDATE_DESIRED');
  if(!expected.length)throw Error('No expected frames; cannot invent a presentation percentage');
  const presented=expected.filter(f=>f.state.startsWith('STATE_PRESENTED_')).length,partial=expected.filter(f=>f.state==='STATE_PRESENTED_PARTIAL').length;
  let worst=0,run=0;const droppedRuns=[];for(const frame of ordered){if(frame.state==='STATE_DROPPED'){run++;worst=Math.max(worst,run);}else if(run){droppedRuns.push(run);run=0;}}if(run)droppedRuns.push(run);
  const sortedRuns=[...droppedRuns].sort((a,b)=>a-b),p95=sortedRuns.length?sortedRuns[Math.ceil(sortedRuns.length*.95)-1]:0;
  const threadNames=new Map(events.filter(e=>e.name==='thread_name').map(e=>[[e.pid,e.tid].join(':'),e.args.name]));
  const gpuPids=new Set(events.filter(e=>e.name==='process_name'&&/GPU Process/.test(e.args.name)).map(e=>e.pid));
  const timed=events.filter(e=>e.ph==='X'&&e.dur>=0&&inside(e));
  const gpu=timed.filter(e=>gpuPids.has(e.pid)&&/CrGpuMain|VizCompositorThread|CompositorGpuThread/.test(threadNames.get([e.pid,e.tid].join(':'))||'')&&/^(RunTask|ThreadControllerImpl::RunTask)$/.test(e.name));
  const raster=timed.filter(e=>e.pid===pid&&/^RasterTask$/.test(e.name));
  const longest=list=>list.length?list.reduce((a,b)=>a.dur>b.dur?a:b):null;
  const task=e=>e?{ms:e.dur/1000,cpuMs:e.tdur===undefined?null:e.tdur/1000,thread:threadNames.get([e.pid,e.tid].join(':')),name:e.name}:null;
  const beginTimes=events.filter(e=>e.pid===pid&&inside(e)&&e.args?.chrome_graphics_pipeline?.step==='STEP_RECEIVE_BEGIN_FRAME').map(e=>e.ts).sort((a,b)=>a-b);
  const intervals=beginTimes.slice(1).map((ts,i)=>(ts-beginTimes[i])/1000).filter(n=>n>0).sort((a,b)=>a-b);
  const result={durationMs:(end.ts-start.ts)/1000,expectedFrames:expected.length,presentedFrames:presented,partialFrames:partial,presentedPercent:presented/expected.length*100,worstConsecutiveDropped:worst,gpuLongest:task(longest(gpu)),rasterLongest:task(longest(raster)),rasterTaskCount:raster.length,rawDroppedFrameEvents:events.filter(e=>e.pid===pid&&e.name==='DroppedFrame'&&inside(e)).length,noUpdateFrames:ordered.length-expected.length,droppedAffectingSmoothness:expected.filter(f=>f.state==='STATE_DROPPED'&&f.affectsSmoothness).length,droppedNotAffectingSmoothness:expected.filter(f=>f.state==='STATE_DROPPED'&&!f.affectsSmoothness).length,browserBeginFrameMedianIntervalMs:intervals.length?intervals[Math.floor(intervals.length/2)]:null};
  result.p95ConsecutiveDropped=p95;result.droppedRunCount=droppedRuns.length;
  return {result,evidence:{frames:ordered,droppedRuns,gpuTasks:gpu.map(task),rasterTasks:raster.map(task)}};
}

async function main(){const c=await connect(),report={browser:c.version,systemDisplay:display(),setting:option('setting')||'not-specified',categories,cases:[]};
try{
  if(await c.evaluate(()=>document.visibilityState)!=='visible')throw Error('Keep the project Chrome tab in the foreground');
  async function tap(selector,settle=600){const r=await c.evaluate(s=>{const e=document.querySelector(s);if(!e)throw Error('Missing '+s);const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+Math.min(r.height/2,20)};},selector);await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[r]});await wait(65);await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await wait(settle);}
  async function drag(x,y,dx,dy){const begin=performance.now();await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});for(let i=1;i<=12;i++){await wait(Math.max(0,begin+i*50-performance.now()));await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/12,y:y+dy*i/12}]});}await wait(130);await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await wait(600);}
  const rect=selector=>c.evaluate(s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};},selector);
  async function tab(id){await tap('#tab-'+id,1000);await c.evaluate(()=>scrollTo(0,0));}
  async function record(variant,name,action){
    const condition=option('usb-conditions')==='true'?{before:usbConditions()}:null;
    if(condition){report.cases.at(-1).conditions??={};report.cases.at(-1).conditions[name]=condition;fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));assertUsbConditions(condition.before);}
    const tracePath=path.join(out,variant+'-'+name+'.trace.json');
    const completed=new Promise(r=>c.events.once('Tracing.tracingComplete',r));
    await c.send('Tracing.start',{categories,options:'record-as-much-as-possible',transferMode:'ReturnAsStream'});
    await c.evaluate(()=>{performance.clearMarks();performance.mark('h2-p-start');});await action();
    await c.evaluate(()=>performance.mark('h2-p-end'));await wait(150);await c.send('Tracing.end');
    const {stream}=await completed;let raw='';for(;;){const chunk=await c.send('IO.read',{handle:stream});raw+=chunk.base64Encoded?Buffer.from(chunk.data,'base64').toString():chunk.data;if(chunk.eof)break;}await c.send('IO.close',{handle:stream});
    // Raw browser metadata can contain unrelated URLs, so keep it local only.
    fs.writeFileSync(tracePath,raw);
    if(condition)condition.after=usbConditions();
    const {result,evidence}=analyze(JSON.parse(raw).traceEvents);fs.writeFileSync(path.join(out,variant+'-'+name+'.frames.json'),JSON.stringify(evidence));console.log(JSON.stringify({variant,name,...result}));
    report.cases.at(-1).sections[name]=result;fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
    if(condition)assertUsbConditions(condition.after);
    if(beginFrameTarget){const gap=result.browserBeginFrameMedianIntervalMs,range=beginFrameTarget==='8.3'?[7.8,9]:[15,18];if(!(gap>=range[0]&&gap<=range[1]))throw Error(`BeginFrame ${gap}ms is outside the required ${beginFrameTarget}ms cohort; stop without changing display settings`);}
    return result;
  }
  for(const variant of variants){
    const control=variant==='control',mode=control||variant.length===7?null:variant,snapshot=control?null:mode?switchRef:variant;
    const targetUrl=new URL(control?`${base}/perf/control`:`${base}/perf/${snapshot}/app${mode?'?perf='+mode:''}`);
    if(!control&&appearance){targetUrl.searchParams.set('theme',appearance);targetUrl.searchParams.set('glass',glass);}
    const buildingMenu=!control&&selected.has('building');
    if(buildingMenu)targetUrl.searchParams.set('buildings','demo');
    const url=targetUrl.href;
    await c.send('Page.navigate',{url});await wait(700);
    let loaded=false;for(let n=0;n<60;n++){loaded=await c.evaluate(({url,control,buildingMenu})=>{
      const target=new URL(url);
      const samePage=buildingMenu?location.origin===target.origin&&[target.pathname,'/classrooms'].includes(location.pathname):location.href===url;
      return samePage&&document.readyState==='complete'&&(control?!!globalThis.runControlAnimation:!!document.querySelector(buildingMenu?'#mobile-building-picker:not(:disabled)':'.tt-pager-current [data-course]'));
    },{url,control,buildingMenu});if(loaded)break;await wait(200);}if(!loaded)throw Error('Snapshot did not initialize '+variant);await wait(1200);
    const row={variant,snapshot,displayBefore:display(),viewport:await c.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio})),sections:{}};
    if(!control){
      row.appearance=await c.evaluate(()=>({theme:document.documentElement.dataset.theme||'legacy-dark',glass:document.documentElement.dataset.glass||'legacy-clear'}));
      if(appearance&&variant===switchRef&&(row.appearance.theme!==appearance||row.appearance.glass!==glass))throw Error('Requested appearance did not initialize');
    }
    row.screenWakeLock=await c.evaluate(async()=>{
      try{globalThis.__perfScreenLock=await navigator.wakeLock.request('screen');return {held:!__perfScreenLock.released};}
      catch(error){return {held:false,error:error.name};}
    });
    if(!row.screenWakeLock.held)throw Error('Screen wake lock unavailable; cannot record while the phone may sleep');
    report.cases.push(row);
    if(control){
      if(selected.has('animation'))row.sections.animation=await record(variant,'animation',()=>c.evaluate(()=>globalThis.runControlAnimation()));
      if(selected.has('scroll')){
        await c.evaluate(()=>{scrollTo(0,0);document.querySelector('#native-list').scrollTop=0;});const r=await rect('#native-list'),height=await c.evaluate(()=>innerHeight),x=r.x+r.width/2;
        row.sections.scroll=await record(variant,'scroll',async()=>{for(let i=0;i<3;i++)await drag(x,Math.min(r.y+r.height-30,height-40),0,-280);for(let i=0;i<3;i++)await drag(x,r.y+30,0,280);});
      }
    }else{
      // Standalone segments use the same warmed data as the original multi-segment run.
      if(option('warm-caches')==='true'){
        if(selected.has('classrooms'))await tab('classrooms');
        if(selected.has('exams')||selected.has('slider'))await tab('exams');
        if(selected.has('slider'))await tab('classrooms');
        row.warmCaches=true;
      }
      if(selected.has('week')&&mode!=='origin-scale'){
        await tab('classrooms');row.sections.week=await record(variant,'week',async()=>{await tab('timetable');for(let i=0;i<4;i++){await drag(290,340,-210,0);await drag(70,340,210,0);}});
        if(!/8/.test(await c.evaluate(()=>document.querySelector('#week-picker').textContent)))throw Error('Week round trips did not return to 8');
      }
      if(buildingMenu){
        const trigger='#mobile-building-picker',menu='#mobile-building-picker-menu';
        await tab('classrooms');
        row.sections.building=await record(variant,'building',async()=>{
          for(let n=0;n<10;n++){
            await tap(trigger,420);
            if(!await c.evaluate(s=>document.querySelector(s).getAttribute('aria-expanded')==='true',trigger))throw Error('Building menu failed to open');
            await tap(`${menu} [aria-checked="true"]`,320);
            if(!await c.evaluate(s=>document.querySelector(s).hidden,menu))throw Error('Building menu failed to close');
          }
        });
      }
      if(selected.has('sheet')){
        await tab('exams');row.sections.sheet=await record(variant,'sheet',async()=>{await tab('timetable');for(let i=0;i<2;i++){await c.evaluate(()=>document.querySelector('.tt-pager-current [data-course]').click());await wait(600);let r=await rect('.tt-course-body');await drag(180,r.y+15,0,-150);if(await c.evaluate(()=>document.querySelector('.tt-course-sheet').dataset.detent)!=='1')throw Error('50% stop missing');r=await rect('.tt-course-body');await drag(180,r.y+15,0,-280);if(await c.evaluate(()=>document.querySelector('.tt-course-sheet').dataset.detent)!=='2')throw Error('90% stop missing');await tap('[aria-label="关闭课程详情"]');}});
      }
      if(selected.has('classrooms')){
        await tab('timetable');row.sections.classrooms=await record(variant,'classrooms',async()=>{await tab('classrooms');for(let i=0;i<3;i++)await drag(300,370,-280,0);for(let i=0;i<3;i++)await drag(60,370,280,0);});
      }
      if(selected.has('exams')){
        await tab('classrooms');row.sections.exams=await record(variant,'exams',async()=>{await tab('exams');for(let i=0;i<3;i++){await tap('.exam-next-card[data-exam-detail]');await tap('[aria-label="关闭考试详情"]');}});
      }
      if(selected.has('f8')){
        await tab('timetable');row.sections.f8=await record(variant,'f8',async()=>{
          await tab('classrooms');await tap('.mobile-all-rooms');
          let r=await rect('.room-list-sheet [data-detail-handle]');await drag(180,r.y+22,0,-150);
          r=await rect('.room-list-sheet [data-detail-handle]');await drag(180,r.y+22,0,-280);
          r=await rect('.room-list-sheet .tt-course-body');await drag(180,r.y+r.height-40,0,-280);
          await tap('[data-select-room]:last-child');
          row.f8HighlightDuring=await c.evaluate(()=>!!document.querySelector('.mobile-room-target-frame'));
          if(!row.f8HighlightDuring)throw Error('F8 highlight did not appear');
          await wait(1500);
        });
        row.f8Final=await c.evaluate(()=>{const v=document.querySelector('.mobile-room-pages');return {page:Math.round(v.scrollLeft/v.clientWidth)+1,highlightFrames:document.querySelectorAll('.mobile-room-target-frame').length,targetLabels:document.querySelectorAll('.is-room-target').length};});
        if(row.f8Final.page!==4||row.f8Final.highlightFrames||row.f8Final.targetLabels)throw Error('F8 jump or highlight cleanup failed');
      }
      if(selected.has('slider')){
        await tab('timetable');const r=await rect('#tab-timetable');
        // The P baseline has no drag-to-switch. Both receive the same target
        // tap after each sweep, so every version actually changes content.
        row.sections.slider=await record(variant,'slider',async()=>{for(let i=0;i<2;i++){await tab('timetable');await drag(r.x+r.width/2,r.y+r.height/2,r.width,0);await tab('exams');await tab('timetable');await drag(r.x+r.width/2,r.y+r.height/2,-r.width,0);await tab('classrooms');}});
      }
      if(selected.has('theme')){
        await tab('timetable');await c.evaluate(()=>document.querySelector('#reconnect').scrollIntoView({block:'center'}));await wait(300);await tap('#reconnect');
        const next=row.appearance.theme==='light'?'dark':'light',selector=`[data-appearance="${next}"]`;
        await c.evaluate(s=>document.querySelector(s).scrollIntoView({block:'center'}),selector);await wait(300);
        await c.evaluate(()=>{globalThis.__themeTrace=[];const native=document.startViewTransition;if(!native)throw Error('View Transition API unavailable');document.startViewTransition=function(update){performance.mark('h2-vt-call');const vt=native.call(this,update);globalThis.__themeFinished=vt.finished;__themeTrace.push({called:true});vt.ready.then(()=>performance.mark('h2-vt-start'));vt.finished.then(()=>performance.mark('h2-vt-end'));return vt;};});
        row.sections.theme=await record(variant,'theme',async()=>{await tap(selector,0);await c.evaluate(()=>__themeFinished);await wait(100);});
        row.themeTransition=await c.evaluate(()=>({calls:__themeTrace.length,theme:document.documentElement.dataset.theme}));
        if(row.themeTransition.calls!==1||row.themeTransition.theme!==next)throw Error('Theme transition did not execute once');
        const vtEvents=JSON.parse(fs.readFileSync(path.join(out,variant+'-theme.trace.json'),'utf8')).traceEvents.filter(e=>!['h2-p-start','h2-p-end'].includes(e.name)).map(e=>e.name==='h2-vt-start'?{...e,name:'h2-p-start'}:e.name==='h2-vt-end'?{...e,name:'h2-p-end'}:e);
        row.themeTransition.animationWindow=analyze(vtEvents).result;
        const fullVtEvents=JSON.parse(fs.readFileSync(path.join(out,variant+'-theme.trace.json'),'utf8')).traceEvents.filter(e=>!['h2-p-start','h2-p-end'].includes(e.name)).map(e=>e.name==='h2-vt-call'?{...e,name:'h2-p-start'}:e.name==='h2-vt-end'?{...e,name:'h2-p-end'}:e);
        row.themeTransition.completeWindow=analyze(fullVtEvents).result;
      }
    }
    row.screenWakeLock.releasedAtEnd=await c.evaluate(()=>__perfScreenLock.released||document.visibilityState!=='visible');
    if(row.screenWakeLock.releasedAtEnd)throw Error('Device screen lock or foreground changed during measurement');
    row.displayAfter=display();row.complete=true;fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
  }
}finally{try{await c.evaluate(async()=>{await globalThis.__perfScreenLock?.release();delete globalThis.__perfScreenLock;});}finally{c.close();}}}
module.exports={analyze};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
