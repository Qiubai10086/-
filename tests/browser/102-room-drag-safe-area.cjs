const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {setup}=require('./102-cache-room-regressions.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs');
const out=process.env.ROOM_MOTION_OUT||'docs/hark2-102/u12-u13';
async function traceDrag(browser,revision,traceOut='.local/artifacts/hark2-102/u12-u13'){
  const {p,c}=await setup(browser,{revision,dragFixture:true,motion:'no-preference'});
  const client=await c.newCDPSession(p);
  await client.send('Emulation.setCPUThrottlingRate',{rate:6});
  const handle=p.locator('#shared-schedule-axis [data-room-time-handle]');
  await handle.scrollIntoViewIfNeeded();
  const h=await handle.boundingBox();
  await p.mouse.move(h.x+8,h.y+h.height/2);
  await client.send('Tracing.start',{categories:'devtools.timeline,blink.user_timing,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.stack',transferMode:'ReturnAsStream'});
  await p.mouse.down();
  const sample=await p.evaluate(async({x,y})=>{
    const handle=document.querySelector('#shared-schedule-axis [data-room-time-handle]');
    let frames=[],moves=0,bursts=0,done=false;
    const head=document.querySelector('.mobile-room-page .room-now span');
    const before=head.textContent;
    const sentinel=document.createElement('i');
    sentinel.style.cssText='position:fixed;inset:0 auto auto 0;width:1px;height:1px;background:#888;z-index:100';
    document.body.append(sentinel);
    const pulse=sentinel.animate([{transform:'translateX(0px)'},{transform:'translateX(10px)'}],{duration:500,iterations:Infinity});
    const collect=t=>{if(!done){frames.push(t);requestAnimationFrame(collect);}};
    const start=performance.now();
    console.timeStamp('u12-start');
    requestAnimationFrame(collect);
    await new Promise(resolve=>{
      const timer=setInterval(()=>{
        const t=performance.now()-start;
        if(t>=3000){clearInterval(timer);done=true;console.timeStamp('u12-end');resolve();return;}
        for(let i=0;i<3;i++){
          const dy=Math.sin((t+i)*Math.PI/500)*235;
          handle.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerId:1,clientX:x,clientY:y+dy,isPrimary:true}));moves++;
        }
        bursts++;
      },1000/60);
    });
    pulse.cancel();sentinel.remove();
    return {frames,moves,bursts,start,before,after:head.textContent};
  },{x:h.x+8,y:h.y+h.height/2});
  await p.mouse.up();
  const complete=new Promise(resolve=>client.once('Tracing.tracingComplete',resolve));
  await client.send('Tracing.end');
  const {stream}=await complete;let raw='';
  for(;;){const chunk=await client.send('IO.read',{handle:stream});raw+=chunk.data;if(chunk.eof)break;}
  await client.send('IO.close',{handle:stream});
  fs.mkdirSync(traceOut,{recursive:true});
  fs.writeFileSync(traceOut+'/'+(revision?'before':'after')+'.trace.json',raw);
  const events=JSON.parse(raw).traceEvents,lo=events.find(e=>e.args?.data?.message==='u12-start'),hi=events.find(e=>e.args?.data?.message==='u12-end');
  assert.ok(lo&&hi,JSON.stringify({marks:events.filter(e=>e.name.includes('u12')).slice(0,8),moves:sample.moves}));
  assert.ok(sample.moves>0);
  const limit=lo.ts+3000000;
  const main=events.filter(e=>e.pid===lo.pid&&e.tid===lo.tid&&e.ph==='X'&&e.ts>=lo.ts&&e.ts<limit);
  const tasks=main.filter(e=>e.name==='RunTask'||e.name==='ThreadControllerImpl::RunTask');
  const callbacks=main.filter(e=>['TimerFire','FireAnimationFrame','EventDispatch','FunctionCall'].includes(e.name));
  const layouts=main.filter(e=>e.name==='Layout');
  const forced=layouts.filter(e=>callbacks.some(t=>e.ts>=t.ts&&e.ts<(t.ts+t.dur)));
  const slots=new Set(sample.frames.filter(t=>t>=sample.start&&t<sample.start+3000).map(t=>Math.floor((t-sample.start)/(1000/60))));
  const dropped=180-slots.size;
  assert.notEqual(sample.after,sample.before,'drag did not move the actual time label');
  const result={durationMs:3000,actualTimerEndMs:(hi.ts-lo.ts)/1000,inputEvents:sample.moves,inputBursts:sample.bursts,
    observedFrameSlots:slots.size,dropped,maxTaskMs:Math.max(0,...tasks.map(e=>e.dur/1000)),forcedLayouts:forced.length,totalLayouts:layouts.length};
  await c.close();return result;
}
async function dragBehavior(browser){
  const {p,c}=await setup(browser,{dragFixture:true,motion:'no-preference'});
  const handle=p.locator('#shared-schedule-axis [data-room-time-handle]');
  await handle.scrollIntoViewIfNeeded();
  const h=await handle.boundingBox();
  const x=h.x+8,y=h.y+h.height/2;
  const counter=p.locator('.room-bar-count');
  await p.waitForTimeout(750);
  const start=await counter.getAttribute('data-count');
  await p.mouse.move(x,y);
  await p.mouse.down();
  let targetY=y;
  for(const dy of [100,-110,180,-165]){
    targetY=y+dy;
    await p.mouse.move(x,targetY);
    await p.waitForTimeout(55);
    if(await counter.getAttribute('data-count')!==start)break;
  }
  assert.notEqual(await counter.getAttribute('data-count'),start);
  assert.equal(await counter.locator('[data-odo-moving]').count(),0);
  assert.equal(await counter.evaluate(el=>el.classList.contains('is-static')),true);
  const repeated=await counter.evaluate(async(el,{x,y})=>{
    let writes=0;
    const observer=new MutationObserver(records=>{writes+=records.length;});
    observer.observe(el,{subtree:true,childList:true,attributes:true,characterData:true});
    const target=document.querySelector('#shared-schedule-axis [data-room-time-handle]');
    for(let i=0;i<8;i++)target.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:x,clientY:y,pointerId:1}));
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    observer.disconnect();
    return writes;
  },{x,y:targetY});
  assert.equal(repeated,0);
  await p.mouse.up();
  assert.equal(await counter.locator('[data-odo-moving]').count(),1);
  await p.waitForTimeout(750);
  assert.equal(await counter.locator('[data-odo-moving]').count(),0);
  await c.close();
  return {sameCountDomMutations:repeated,animationDuringDrag:0,animationsAfterRelease:1};
}
async function safeAreaScreenshots(browser){
  const {p,c}=await setup(browser);
  const entries=[];
  for(const [style,theme,label] of [['warm','light','warm-light'],['warm','dark','warm-dark'],['mono','light','mono-light']]){
    await p.evaluate(({style,theme})=>{
      Object.assign(document.documentElement.dataset,{style,theme});
      document.documentElement.style.setProperty('--safe-area-inset-top','28px');
      scrollTo(0,0);
    },{style,theme});
    const cover=p.locator('#app-safe-area');
    await p.waitForFunction(()=>!document.getElementById('app-safe-area').classList.contains('is-scrolled'));
    assert.equal(await cover.isVisible(),false);
    const expectedStyle=theme==='dark'?'DARK':'LIGHT';
    assert.deepEqual(await p.evaluate(()=>window.__statusBarStyle),{bar:'StatusBar',style:expectedStyle});
    await p.screenshot({path:`${out}/${label}-top.jpg`,type:'jpeg',quality:87});
    await p.evaluate(()=>scrollTo(0,180));
    await p.waitForFunction(()=>document.getElementById('app-safe-area').classList.contains('is-scrolled'));
    const props=await cover.evaluate(el=>{
      const css=getComputedStyle(el);
      return {height:el.getBoundingClientRect().height,gradient:css.backgroundImage,blur:css.backdropFilter,
        top:document.querySelector('.mobile-room-sticky').getBoundingClientRect().top};
    });
    assert.equal(props.height,44);
    assert.equal(props.blur,'none');
    assert.match(props.gradient,/linear-gradient.*28px.*rgba\(0, 0, 0, 0\)/);
    assert.ok(props.top>=28);
    await p.screenshot({path:`${out}/${label}-scrolled.jpg`,type:'jpeg',quality:87});
    entries.push({style,theme,expectedStyle,...props});
  }
  await p.evaluate(()=>{document.documentElement.dataset.theme='dark';});
  assert.equal(await p.evaluate(()=>window.__statusBarStyle.style),'DARK');
  await c.close();
  return entries;
}
module.exports={traceDrag,dragBehavior};
if(require.main===module)(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
  try{
    const before=await traceDrag(browser,'da4165c');
    if(process.argv.includes('--baseline-only')){console.log({before});return;}
    const after=await traceDrag(browser,'');
    const drag=await dragBehavior(browser);
    const safeArea=await safeAreaScreenshots(browser);
    const result={browser:browser.version(),cpuThrottle:6,width:360,before,after,drag,safeArea};
    console.log(result);
    fs.writeFileSync(out+'/measurements.json',JSON.stringify(result,null,2)+'\n');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
