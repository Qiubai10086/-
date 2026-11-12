// ego-browser CLI / Browser plugin unavailable; installed Playwright/Edge fallback.
// Fictional cache only. No device, real account, credentials, or school requests.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/timetable-motion.json'));
const exams=JSON.parse(fs.readFileSync('tests/fixtures/exams-motion.json'));
const out='.local/artifacts/hark2-102/s4';fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true});const results=[],errors=[];
try{for(const view of ['classrooms','timetable'])for(const width of [390,1280]){
 const context=await browser.newContext({viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
 await context.addInitScript(({fixture,exams})=>{
  const checkedAt='2026-10-26T01:58:00Z',config={...fixture.config,account:'synthetic',name:'虚构同学'};
  window.Capacitor={isNativePlatform:()=>true};window.__nativeReady=false;window.__requests=[];
  const periods=Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{complete:true,rooms:[{code:'synthetic-room',name:'示例楼-A1203'}],checkedAt}]));
  localStorage.setItem('cev-results-v1:active',JSON.stringify(config));
  const key='cev-results-v1:'+encodeURIComponent('synthetic|2026|3')+':';
  localStorage.setItem(key+'timetable',JSON.stringify({...fixture.data,checkedAt}));localStorage.setItem(key+'exams',JSON.stringify({...exams,checkedAt}));
  localStorage.setItem('cev-building','sample');localStorage.setItem('cev-complete-v1:synthetic',JSON.stringify({'2026-10-26|sample':{date:'2026-10-26',building:'sample',periods,completedAt:checkedAt}}));
  window.__config=config;window.__api=async(path,body)=>{
   const op=path.split('?')[0].split('/').at(-1);window.__requests.push({op,view:body?.view});
   if(op==='config')return new Promise(resolve=>window.__confirm=()=>resolve(config));
   if(op==='timetable')return {...fixture.data,checkedAt:new Date().toISOString()};
   if(op==='exams')return {...exams,checkedAt:new Date().toISOString()};
   if(op==='day')return {complete:true,fullDay:true,periods,completedAt:new Date().toISOString()};
   return {ok:true};
  };
 },{fixture,exams});
 let release;const nativeReady=new Promise(resolve=>release=resolve);
 await context.route('**/native/entry.mjs',async route=>{await nativeReady;await route.fulfill({contentType:'text/javascript',body:`
  window.__nativeReady=true;
  export {createBackHandler,createDiagnosticsPanel} from './navigation.mjs';
  export const App={addListener:async()=>{},exitApp:async()=>{}};
  export const createNativeApi=()=>window.__api;
  export const createNativeAccountBook=()=>({list:async()=>[],profile:async()=>({}),preferred:async()=>null,updateProfile:async()=>{}});
  export const backgroundRefresh={read:async()=>({}),configure:async()=>{}};
  export const mergeBackgroundResults=()=>({});`});});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.clock.install({time:new Date('2026-10-26T02:00:00Z')});
 const started=Date.now();await page.goto('http://127.0.0.1:3047/'+view,{waitUntil:'domcontentloaded'});
 const cached=page.locator(view==='timetable'?'.tt-pager-current [data-course]':'#classroom-grid .room-window').first();await cached.waitFor({state:'visible',timeout:1500});
 const cachedMs=Date.now()-started;assert.equal(await page.evaluate(()=>window.__nativeReady),false);assert.deepEqual(await page.evaluate(()=>window.__requests),[]);
 const label=await page.locator('#status').textContent();assert.equal(await page.locator('#status').isVisible(),true);assert.match(label,/更新于 \d{2}:\d{2} · 正在刷新/);assert.ok(!label.includes('分钟前'));
 const routeBefore=new URL(page.url()).pathname;assert.equal(routeBefore,'/'+view);await page.screenshot({path:`${out}/${view}-cached-${width}.jpg`,type:'jpeg',quality:75});
 release();await page.waitForFunction(()=>typeof window.__confirm==='function');assert.equal(await cached.isVisible(),true);
 await page.evaluate(()=>window.__confirm());await page.waitForFunction(()=>document.getElementById('room-status').dataset.phase==='complete'&&document.getElementById('timetable-status').textContent==='课程表已更新');
 const calls=await page.evaluate(()=>window.__requests);const burst=calls.find(c=>c.op==='query-burst');assert.equal(burst.view,view);
 assert.deepEqual(calls.filter(c=>['day','timetable','exams'].includes(c.op)).map(c=>c.op),view==='classrooms'?['day','timetable','exams']:['timetable','exams','day']);
 results.push({view,width,cachedBrowserMs:cachedMs,nativeModuleWasReady:false,earlySchoolCalls:0,label,firstBurst:calls.filter(c=>['day','timetable','exams'].includes(c.op)).map(c=>c.op)});await context.close();
 }assert.deepEqual(errors,[]);fs.writeFileSync(out+'/browser.json',JSON.stringify({browser:'Playwright/Edge; ego-browser CLI absent, Browser plugin unavailable',results,errors,phoneMeasured:false},null,2));console.log(JSON.stringify({results,errors},null,2));
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
