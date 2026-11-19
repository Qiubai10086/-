const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base='5d9ac0cbd1a82f6e355a4c860f5fbface64fcb19';
const out=process.env.ROOM_U17_OUT||'.local/artifacts/u17/browser';
const source=JSON.parse(fs.readFileSync('tests/fixtures/timetable-motion.json'));
const exam=JSON.parse(fs.readFileSync('tests/fixtures/exams-motion.json'));
const date='2026-10-26',now='2026-10-26T02:10:00Z',stamp='2026-10-26T02:05:00Z';
const config={...source.config,account:'fictional',name:'示例同学',buildings:[
  {value:'sample',text:'知行楼'},{value:'east',text:'思源楼'},{value:'third',text:'交通运输实验教学楼'}
]};
const rooms=Array.from({length:13},(_,i)=>({code:'c'+i,name:i===0?'知行C209 - ()':'知行C'+(210+i)}));
const periods=Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{complete:true,rooms,checkedAt:stamp}]));
const days=Array.from({length:7},(_,i)=>new Date(Date.parse(date)+i*86400000).toISOString().slice(0,10));
const appOrigin='http://127.0.0.1:3047';
const result={errors:[],network:[],headings:[],desktop:[],fixture:[],backgroundHints:{}};
const nativeEntry=`
export {createBackHandler,createDiagnosticsPanel} from './navigation.mjs';
export {createReminderUI} from './reminders-ui.mjs';export {mergeBackgroundResults} from './background.mjs';
export const createNativeApi=()=>window.__api, backgroundRefresh=window.__background, reminders=window.__reminders;
export const App={addListener:async()=>{},exitApp:async()=>{}};
export const createNativeAccountBook=()=>({list:async()=>['fictional'],profile:async()=>({name:'示例同学'}),preferred:async()=> 'fictional',updateProfile:async()=>{}});
`;
const mime=file=>file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'text/javascript';
const baselineFiles=['index.html','app.mjs','timetable.mjs','exams.mjs','classrooms.mjs','query-refresh.mjs','style.css','native/background.mjs','native/reminder-guide.mjs','native/reminders-ui.mjs'];
const oldSources=new Map(baselineFiles.map(file=>[file,execFileSync('git',['show',base+':web/'+file])]));
async function setup(browser,{theme='dark',width=360,cached=true,baseline=false}={}){
  const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',colorScheme:theme});
  if(baseline)await context.route('**/*',route=>{
    const url=new URL(route.request().url()),file=url.pathname.slice(1);
    const name=['classrooms','timetable','exams'].includes(file)?'index.html':file;
    return oldSources.has(name)?route.fulfill({body:oldSources.get(name),contentType:mime(name)}):route.fallback();
  });
  await context.route('**/native/entry.mjs',route=>route.fulfill({body:nativeEntry,contentType:'text/javascript'}));
  await context.addInitScript(({config,source,exam,rooms,days,stamp,periods,date,theme,cached,now,baseline})=>{
    window.Capacitor={isNativePlatform:()=>true};
    window.__queryLog=[];
    window.__render=[];
    window.__guide={brand:'vivo',battery:true,notifications:true,exact:true,configured:true};
    window.__health={enabled:true,missedRuns:0};
    window.__failed='';
    const log=(name,body)=>window.__queryLog.push({name,building:body?.building,date:body?.date,periods:body?.periods,at:performance.now()});
    window.__api=async(address,body)=>{
      const name=address.split('/').at(-1);
      if(['day','config','connect','exams','timetable'].includes(name))log(name,body);
      if(name==='restore'||name==='config')return config;
      if(name==='exams')return {...exam,checkedAt:now};
      if(name==='timetable')return {...source.data,checkedAt:now};
      if(name==='day'){
        await new Promise(resolve=>setTimeout(resolve,180));
        if(body.date===window.__failed)throw new Error('模拟某一天分页不完整');
        return {complete:true,completedAt:now,periods:Object.fromEntries(body.periods.map(n=>[n,{
          ...periods[n],checkedAt:now,rooms:body.building==='east'?[{code:'b',name:'思源A108'}]:rooms
        }]))};
      }
      return {ok:true};
    };
    window.__background={read:async()=>({result:null,health:window.__health}),configure:async()=>({ok:true})};
    const prefs={schema:2,favorites:[]};
    window.__reminders={state:async()=>({account:'fictional',preferences:prefs,effective:{},permission:true,versionName:'1.0.4',versionCode:10}),
      guideStatus:async()=>window.__guide,consumeTap:async()=>({target:null})};
    localStorage.setItem('cev-results-v1:active',JSON.stringify(config));
    localStorage.setItem('cev-results-v1:fictional%7C2026%7C3:timetable',JSON.stringify({...source.data,checkedAt:stamp}));
    localStorage.setItem('cev-results-v1:fictional%7C2026%7C3:exams',JSON.stringify({...exam,checkedAt:stamp}));
    if(cached){
      const snapshots=Object.fromEntries(days.map(day=>[day+'|sample',{periods:innerWidth>=900?Object.fromEntries(Object.entries(periods).map(([n,p])=>[n,{...p,rooms:p.rooms.map(r=>({...r,name:r.name.replace(' - ()','')}))}])):periods,date:day,building:'sample',completedAt:stamp,backgroundAt:stamp}]));
      localStorage.setItem('cev-complete-v1:fictional',JSON.stringify(snapshots));
    }
    localStorage.setItem('cev-building','sample');
    // Capture changes to the actual grid, independently of API completion.
    const observer=new MutationObserver(()=>{
      const grid=document.getElementById('classroom-grid');
      const heading=grid?.querySelector('[data-room-header=c0]');
      if(heading&&grid.querySelector('.room-free')&&(!window.__render.length||window.__render.at(-1).body!==heading.innerText))
        window.__render.push({at:performance.now(),body:heading.innerText});
      if(grid?.querySelector('[data-room-header=b]')&&!window.__render.some(item=>item.body==='思源A108'))
        window.__render.push({at:performance.now(),body:'思源A108'});
    });
    observer.observe(document,{childList:true,subtree:true});
  },{config,source,exam,rooms,days,stamp,periods,date,theme,cached,now,baseline});
  const page=await context.newPage();page.setDefaultTimeout(7000);
  page.on('pageerror',error=>result.errors.push(error.message));
  await page.clock.setFixedTime(new Date(now));
  await page.goto(appOrigin+'/classrooms');
  await page.locator('.x-tabs').waitFor();
  await page.locator('[data-reminder-bell="classrooms"]').waitFor();
  return {context,page};
}
const rect=(page,selector)=>page.locator(selector).boundingBox();
async function shot(page,label){await page.screenshot({path:path.join(out,label+'.png')});}
const tab=(page,name)=>page.locator('#tab-'+name).click();
(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    for(const theme of ['dark','light']){
      const {page,context}=await setup(browser,{theme});
      await page.evaluate(t=>{document.documentElement.dataset.theme=t;document.documentElement.style.setProperty('--safe-area-inset-top','28px');},theme);
      await page.locator('.mobile-all-rooms').waitFor();
      await page.waitForTimeout(250);
      for(const [view,action] of [['classrooms','mobile-room'],['timetable','timetable-mobile'],['exams','exam-mobile']]){
        await tab(page,view);
        const actionBox=await rect(page,'#'+action+'-actions'),refresh=await rect(page,'#'+action+'-actions .refresh-button'),bell=await rect(page,'#'+action+'-actions [data-reminder-bell]');
        const heading={theme,view,actionBox,refresh,bell,gap:bell.x-(refresh.x+refresh.width)};
        assert.equal(heading.gap,8,JSON.stringify(heading));
        result.headings.push(heading);
        await shot(page,view+'-'+theme);
      }
      const dimensions=result.headings.filter(x=>x.theme===theme);
      for(const {refresh,bell} of dimensions){
        assert.equal(refresh.x,dimensions[0].refresh.x);assert.equal(bell.x,dimensions[0].bell.x);
        assert.equal(refresh.y,dimensions[0].refresh.y);assert.equal(bell.y,dimensions[0].bell.y);
      }
      await tab(page,'classrooms');
      for(let i=0;i<3;i++){
        await page.locator('[data-room-date="2026-10-27"]').click();
        await page.locator('[data-room-date="2026-10-26"]').click();
        await tab(page,'exams');await tab(page,'timetable');await tab(page,'classrooms');
      }
      const callsBefore=await page.evaluate(()=>window.__queryLog);
      assert.deepEqual(callsBefore,[]);
      result.network.push({theme,dateRoundTrips:3,tabRoundTrips:3,calls:callsBefore});
      assert.match(await page.locator('#mobile-room-stamp').innerText(),/后台更新于 今天 10:05/);
      await page.locator('.mobile-all-rooms').click();
      assert.match(await page.locator('.room-building-chips').innerText(),/知行楼[\s\S]*思源楼/);
      assert.equal(await page.locator('dialog[open] summary').count(),0);
      assert.equal(await page.locator('[data-select-room=c0] .mobile-room-list-name').innerText(),'知行C209');
      await shot(page,'buildings-'+theme);
      await page.getByRole('button',{name:'关闭全部教室'}).click();
      const heading=await page.locator('.mobile-room-headings [data-room-header=c0]').first().innerText();
      assert.match(heading,/C209/);assert.doesNotMatch(heading,/\(\)/);
      await page.locator('.mobile-room-headings [data-room-header=c0] button').first().click();
      assert.equal(await page.locator('dialog[open] h2').innerText(),'知行C209');
      await shot(page,'room-c209-'+theme);
      await page.getByRole('button',{name:'关闭教室详情'}).click();
      const dateBox=await rect(page,'.mobile-room-dates'),building=await rect(page,'.mobile-all-rooms');
      assert.equal(dateBox.x,building.x);
      await page.evaluate(()=>scrollTo(0,500));
      await page.waitForFunction(()=>document.getElementById('app-safe-area').classList.contains('is-scrolled'));
      const sticky=await page.locator('.mobile-room-sticky').boundingBox();
      assert.equal(sticky.y,28);
      const hit=await page.locator('.mobile-room-headings .tt-corner').first().evaluate(node=>{
        const r=node.getBoundingClientRect();return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('.tt-corner')===node;
      });
      assert.equal(hit,true);
      await page.evaluate(()=>scrollTo(0,0));
      await page.waitForFunction(()=>!document.getElementById('app-safe-area').classList.contains('is-scrolled'));
      await page.evaluate(()=>{window.__health.missedRuns=3;window.dispatchEvent(new Event('reminder-guide-configured'));});
      await page.locator('#background-limit-hint:visible').waitFor();
      result.backgroundHints[theme]=await page.locator('#background-limit-hint').innerText();
      await page.evaluate(()=>{window.__health.missedRuns=0;window.dispatchEvent(new Event('reminder-guide-configured'));});
      await page.locator('#background-limit-hint').waitFor({state:'hidden'});
      await page.evaluate(()=>{window.__queryLog=[];window.__failed='2026-10-27';});
      await page.locator('#mobile-room-refresh').click();
      await page.waitForFunction(()=>document.getElementById('mobile-room-stamp').textContent.includes('部分更新失败'));
      const manual=await page.evaluate(()=>({calls:window.__queryLog,
        saved:JSON.parse(localStorage.getItem('cev-complete-v1:fictional'))['2026-10-27|sample'].completedAt}));
      assert.deepEqual(manual.calls.map(x=>x.date),days);
      assert.ok(manual.calls.every(x=>x.periods.length===12));
      assert.equal(manual.saved,stamp);
      await tab(page,'exams');
      await page.locator('#exams-refresh').click();
      await page.waitForFunction(()=>window.__queryLog.filter(x=>x.name==='exams').length===1);
      result.network.at(-1).manual={days:manual.calls.length,failedDayCachePreserved:true,exams:1};
      await context.close();
      const cold=await setup(browser,{theme,cached:false});
      await cold.page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      await cold.page.waitForFunction(()=>/正在更新 1\/7/.test(document.getElementById('mobile-room-stamp').textContent));
      await shot(cold.page,'updating-'+theme);
      await cold.page.waitForFunction(()=>!document.getElementById('mobile-room-refresh').disabled);
      const sample=await cold.page.evaluate(()=>({calls:window.__queryLog,render:window.__render,count:Object.keys(JSON.parse(localStorage.getItem('cev-complete-v1:fictional'))).length,time:performance.now()}));
      assert.deepEqual(sample.calls.map(call=>call.date),days);
      assert.equal(sample.calls[0].periods.length,12);assert.equal(sample.count,7);
      await cold.page.locator('.mobile-all-rooms').click();await cold.page.locator('[data-room-building=east]').click();
      await cold.page.locator('[data-select-room=b]').waitFor();
      const change=await cold.page.evaluate(()=>({calls:window.__queryLog.slice(7),render:window.__render}));
      assert.equal(change.calls[0].building,'east');assert.equal(change.calls[0].date,date);
      result.fixture.push({theme,...sample,change});
      await cold.context.close();
    }
    for(const width of [900,1280])for(const theme of ['dark','light'])for(const baseline of [true,false]){
      const {page,context}=await setup(browser,{theme,width,baseline});
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      for(const view of ['classrooms','timetable','exams']){
        await tab(page,view);
        await page.locator('#'+view+'-panel').waitFor();
        await page.evaluate(()=>document.fonts.ready);
        const name=['desktop',width,theme,view,baseline?'before':'after'].join('-');
        await shot(page,name);
        const updated=view==='classrooms'?await rect(page,'#updated'):null;
        result.desktop.push({name,updated});
      }
      await context.close();
    }
    assert.deepEqual(result.errors,[]);
  }finally{
    fs.writeFileSync(path.join(out,'browser.json'),JSON.stringify(result,null,2));
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
