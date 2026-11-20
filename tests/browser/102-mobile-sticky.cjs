const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {setup}=require('./102-cache-room-regressions.cjs');
const {traceDrag,dragBehavior}=require('./102-room-drag-safe-area.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs');
const out=process.env.ROOM_U14_OUT||'.local/artifacts/hark2-102/u14';
const baseline='d0b9778';
const near=(a,b,tol=.5)=>assert.ok(Math.abs(a-b)<=tol,JSON.stringify({actual:a,expected:b,tolerance:tol}));
const scroll=(p,y)=>p.evaluate(y=>scrollTo(0,y),y);
const tabsHidden=(p,value)=>p.waitForFunction(value=>document.body.classList.contains('mobile-tabs-collapsed')===value,value);
const tabOpacity=(p,v)=>p.waitForFunction(v=>Number(getComputedStyle(document.querySelector('.x-tabs')).opacity)===v,v);

async function ready(browser,options={}){
  const {p,c}=await setup(browser,{motion:'no-preference',dragFixture:true,...options});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.evaluate(()=>{document.documentElement.style.setProperty('--safe-area-inset-top','28px');});
  assert.equal(await p.title(),'查之');
  await p.locator('.x-tabs').waitFor();
  await p.waitForTimeout(280);
  return {p,c,errors};
}
const photo=(p,name)=>p.screenshot({path:out+'/'+name+'.jpg',type:'jpeg',quality:88});
const roomState=p=>p.evaluate(()=>{
  const head=document.querySelector('.mobile-room-sticky'),cols=head.querySelector('.mobile-room-headings');
  const nav=document.querySelector('.x-tabs'),mask=document.getElementById('app-safe-area');
  const bar=head.querySelector('#classroom-time-bar');
  const r=cols.getBoundingClientRect(),h=head.getBoundingClientRect();
  const axis=document.querySelector('#shared-schedule-axis .x-p.tt-start-1');
  const mark=[...axis.querySelectorAll('b,small')].map(el=>{
    const glyph=document.createRange();
    glyph.selectNodeContents(el);const r=glyph.getBoundingClientRect();
    return {x:r.left+r.width/2,y:r.top+r.height/2};
  });
  const corners=mark.filter(({y})=>y>=r.top&&y<r.bottom).map(({x,y})=>({x,y,hit:document.elementFromPoint(x,y)?.className}));
  return {scrollY,top:h.top,columnsTop:r.top,barBottom:bar.getBoundingClientRect().bottom,
    navTop:nav.getBoundingClientRect().top,navBottom:nav.getBoundingClientRect().bottom,
    coversAxis:corners,fill:getComputedStyle(head).backgroundColor,
    maskHeight:mask.getBoundingClientRect().height,maskZ:Number(getComputedStyle(mask).zIndex),
    navigationZ:Number(getComputedStyle(document.getElementById('app-navigation')).zIndex),
    blur:getComputedStyle(head).backdropFilter
  };
});
async function roomQA(browser){
  const entries=[];
  for(const theme of ['light','dark']){
    const {p,c,errors}=await ready(browser);
    await p.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    const top=await roomState(p);
    assert.equal(top.scrollY,0);assert.equal(top.maskHeight,0);
    await photo(p,'classrooms-'+theme+'-top');

    await scroll(p,8);await p.waitForTimeout(40);
    assert.equal(await p.locator('body').evaluate(el=>el.classList.contains('mobile-tabs-collapsed')),false);
    await scroll(p,9);await tabsHidden(p,true);
    const animation=await p.locator('.x-tabs').evaluate(el=>{
      const [motion]=el.getAnimations(),{duration,easing}=motion.effect.getTiming();
      const properties=Object.keys(motion.effect.getKeyframes()[0]).filter(key=>['transform','opacity','top','height'].includes(key));
      return {duration,easing,properties};
    });
    assert.equal(animation.duration,240);
    assert.match(animation.easing,/cubic-bezier\(0.32, 0.72, 0, 1\)/);
    assert.deepEqual(animation.properties.sort(),['opacity','transform']);
    await scroll(p,9999);await tabOpacity(p,0);await p.waitForTimeout(50);
    const down=await roomState(p);
    near(down.top,28);near(down.navBottom,28);
    near(down.barBottom,down.columnsTop);
    assert.equal(down.maskHeight,44);assert.ok(down.maskZ>down.navigationZ);
    assert.equal(down.blur,'none');
    assert.equal(down.fill,theme==='light'?'rgb(250, 248, 244)':'rgb(28, 24, 22)');
    assert.ok(down.coversAxis.length>0,JSON.stringify(down));
    assert.ok(down.coversAxis.every(({hit})=>hit==='tt-corner'),JSON.stringify(down));
    await photo(p,'classrooms-'+theme+'-collapsed');

    const transition=await p.evaluate(async()=>{
      const root=document.querySelector('.mobile-room-sticky'),tabs=document.querySelector('.x-tabs');
      scrollBy(0,-14);
      while(document.body.classList.contains('mobile-tabs-collapsed'))await new Promise(requestAnimationFrame);
      const start=performance.now(),gaps=[];
      while(performance.now()-start<245){
        await new Promise(requestAnimationFrame);
        gaps.push(root.getBoundingClientRect().top-tabs.getBoundingClientRect().bottom);
      }
      return gaps;
    });
    assert.ok(transition.length>=4);
    const maxGap=Math.max(...transition.map(Math.abs));
    near(maxGap,0,1);
    const up=await roomState(p);
    near(up.top,72);near(up.navBottom,up.top);near(up.barBottom,up.columnsTop);
    await photo(p,'classrooms-'+theme+'-revealed');
    assert.deepEqual(errors,[]);
    entries.push({theme,top,down,up,animation,maxTransitionGapPx:maxGap});
    await c.close();
  }
  const {p,c}=await ready(browser);
  await scroll(p,9999);await tabsHidden(p,true);
  await p.locator('#tab-classrooms').focus();await tabsHidden(p,false);
  await p.keyboard.press('ArrowRight');
  await p.waitForURL('**/timetable');
  await scroll(p,9999);await p.locator('#tab-timetable').evaluate(el=>el.blur());await scroll(p,0);
  await tabsHidden(p,false);
  await c.close();

  const drag=await ready(browser);
  const handle=drag.p.locator('#shared-schedule-axis [data-room-time-handle]');
  await scroll(drag.p,180);await tabsHidden(drag.p,true);await tabOpacity(drag.p,0);
  const rect=await handle.boundingBox();
  await drag.p.mouse.move(rect.x+8,rect.y+rect.height/2);await drag.p.mouse.down();
  await drag.p.evaluate(()=>scrollBy(0,-24));await drag.p.waitForTimeout(260);
  const tabStayedHidden=await drag.p.locator('body').evaluate(el=>el.classList.contains('mobile-tabs-collapsed'));
  assert.equal(tabStayedHidden,true);
  await drag.p.mouse.up();await drag.p.evaluate(()=>scrollBy(0,-10));await tabsHidden(drag.p,false);
  await drag.c.close();
  return {entries,keyboardReveal:true,tabStayedHidden};
}

async function otherPages(browser){
  const cases=[];
  for(const view of ['timetable','exams']){
    const {p,c,errors}=await ready(browser,{view});
    await p.evaluate(()=>document.documentElement.dataset.theme='light');
    if(view==='exams') await p.locator('[data-exam-filter=all]').click();
    await scroll(p,9999);await tabsHidden(p,true);await tabOpacity(p,0);
    await photo(p,view+'-collapsed');
    const y=await p.evaluate(()=>scrollY);assert.ok(y>8);
    await p.locator('#tab-'+view).evaluate(el=>el.focus({preventScroll:true}));await tabsHidden(p,false);
    assert.deepEqual(errors,[]);
    cases.push({view,scrollY:y,programmaticFocusReveal:true});
    await c.close();
  }
  return cases;
}

async function desktopPhotos(browser){
  for(const width of [900,1280])for(const view of ['classrooms','timetable','exams']){
    for(const rev of [baseline,'']){
      const {p,c}=await setup(browser,{width,view,revision:rev});
      await p.evaluate(()=>document.fonts.ready);
      await p.screenshot({path:out+'/desktop-'+width+'-'+view+'-'+(rev?'base':'after')+'.png'});
      await c.close();
    }
  }
}

async function traceScroll(browser,revision){
  const {p,c}=await ready(browser,{revision});
  const client=await c.newCDPSession(p);
  await client.send('Emulation.setCPUThrottlingRate',{rate:6});
  await p.mouse.move(180,700);
  await client.send('Tracing.start',{categories:'devtools.timeline,blink.user_timing,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.stack',transferMode:'ReturnAsStream'});
  const range=await p.evaluate(()=>{
    const range=Math.min(340,document.scrollingElement.scrollHeight-innerHeight),frames=[];
    const start=performance.now();
    console.timeStamp('u14-scroll-start');
    window.__u14ScrollSample={start,frames};
    const collect=t=>{if(t-start<3000){frames.push(t);requestAnimationFrame(collect);}};
    requestAnimationFrame(collect);
    return range;
  });
  const start=performance.now();let bursts=0,previous=0;
  const positions=[60,145,245,range,265,170,75,0];
  for(let i=0;i<40;i++){
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,75*i-(performance.now()-start))));
    const y=positions[i%positions.length];
    await p.mouse.wheel(0,y-previous);bursts++;previous=y;
  }
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,3000-(performance.now()-start))));
  const sample=await p.evaluate(()=>window.__u14ScrollSample);
  const complete=new Promise(resolve=>client.once('Tracing.tracingComplete',resolve));
  await client.send('Tracing.end');
  const {stream}=await complete;let raw='';
  for(;;){
    const chunk=await client.send('IO.read',{handle:stream});raw+=chunk.data;
    if(chunk.eof)break;
  }
  await client.send('IO.close',{handle:stream});
  fs.writeFileSync(out+'/scroll-'+(revision?'base':'after')+'.trace.json',raw);
  const events=JSON.parse(raw).traceEvents;
  const mark=events.find(e=>e.args?.data?.message==='u14-scroll-start');
  assert.ok(mark&&range===340&&bursts>0);
  const main=events.filter(e=>e.pid===mark.pid&&e.tid===mark.tid&&e.ph==='X'&&e.ts>=mark.ts&&e.ts<mark.ts+3e6);
  const tasks=main.filter(e=>e.name==='RunTask'||e.name==='ThreadControllerImpl::RunTask');
  const callbacks=main.filter(e=>['TimerFire','FireAnimationFrame','EventDispatch','FunctionCall'].includes(e.name));
  const forced=main.filter(e=>e.name==='Layout'&&callbacks.some(cb=>e.ts>=cb.ts&&e.ts<cb.ts+cb.dur));
  const slots=new Set(sample.frames.filter(t=>t>=sample.start&&t<sample.start+3000).map(t=>Math.floor((t-sample.start)/(1000/60))));
  await c.close();
  return {durationMs:3000,scrollRangePx:range,inputBursts:bursts,observedFrameSlots:slots.size,dropped:180-slots.size,maxTaskMs:Math.max(0,...tasks.map(e=>e.dur/1000)),forcedLayouts:forced.length};
}

(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']});
  try{
    if(!process.argv.includes('--perf-only')){
      const mobile=await roomQA(browser);
      const other=await otherPages(browser);
      await desktopPhotos(browser);
      fs.writeFileSync(out+'/layout.json',JSON.stringify({browser:browser.version(),viewport:[360,900],mockSafeAreaTopPx:28,mobile,other},null,2)+'\n');
      console.log('U14 mobile layout, focus, drag locking, hit-testing and desktop captures passed.');
    }
    if(!process.argv.includes('--layout-only')){
      const dragRuns=[];
      for(let i=1;i<=3;i++){
        const pair=out+'/drag-pair-'+i;
        if(i===2){
          const after=await traceDrag(browser,'',pair);
          dragRuns.push({before:await traceDrag(browser,baseline,pair),after});
        }else{
          const before=await traceDrag(browser,baseline,pair);
          dragRuns.push({before,after:await traceDrag(browser,'',pair)});
        }
      }
      const median=side=>Object.fromEntries(['dropped','maxTaskMs','forcedLayouts'].map(key=>[key,dragRuns.map(pair=>pair[side][key]).sort((a,b)=>a-b)[1]]));
      const dragBefore=median('before'),dragAfter=median('after');
      const drag=await dragBehavior(browser);
      const scrollBefore=await traceScroll(browser,baseline);
      const scrollAfter=await traceScroll(browser,'');
      fs.writeFileSync(out+'/performance.json',JSON.stringify({browser:browser.version(),cpuThrottle:6,baseline,dragBefore,dragAfter,dragRuns,drag,scrollBefore,scrollAfter},null,2)+'\n');
      console.log({dragBefore,dragAfter,scrollBefore,scrollAfter});
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
