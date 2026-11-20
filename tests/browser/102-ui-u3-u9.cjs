// Browser plugin absent and ego-browser CLI unavailable: installed Playwright/Edge.
// Fictional data only; no school connection, notification permission or device access.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/timetable-motion.json')),exam=JSON.parse(fs.readFileSync('tests/fixtures/exams-motion.json'));
const out='docs/hark2-102/u3-u9';fs.mkdirSync(out,{recursive:true});
const errors=[],result={browser:'Playwright/Edge fallback: ego-browser CLI missing; Browser plugin absent'};
async function setup(browser,width,height=844,time='2026-10-26T06:15:00Z'){
 const c=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
 await c.addInitScript(({fixture,exam})=>{
  window.Capacitor={isNativePlatform:()=>true};window.__callbacks={};window.__allowed=false;window.__asked=false;window.__permissionRequests=0;window.__accept=true;window.__seen=[];
  window.__prefs={schema:2,examBefore:true,examDayBeforeTime:'20:00',examStudyDays:7,examStudyTime:'20:00',tomorrowTime:'21:00',classes:true,classChanges:true,tomorrow:false,examNew:true,examChanges:true,examDayBefore:true,examLead:true,examStudy:false,roomSummary:false,classLead:15,firstOnly:false,examLeadMinutes:60,roomTime:'07:30',favoritesOnly:false,favorites:[]};
  const state=()=>({account:'synthetic',permission:window.__allowed,asked:window.__asked,preferences:window.__prefs,defaultsHintPending:window.__allowed?['timetable','exams','classrooms'].filter(g=>!window.__seen.includes(g)):[],effective:Object.fromEntries(Object.entries({...window.__prefs,...(!window.__prefs.examBefore?{examDayBefore:false,examLead:false}:{})}).map(([k,v])=>[k,typeof v==='boolean'&&!window.__allowed?false:v]))});
  window.__reminders={state:async()=>state(),consumeTap:async()=>({target:null}),requestNotifications:async()=>{window.__asked=true;window.__allowed=window.__accept;window.__permissionRequests++;return state();},update:async({key,value})=>{window.__prefs[key]=value;if(['examDayBefore','examLead'].includes(key))window.__prefs.examBefore=window.__prefs.examDayBefore||window.__prefs.examLead;if(key==='examBefore'&&value&&!window.__prefs.examDayBefore&&!window.__prefs.examLead){window.__prefs.examDayBefore=true;window.__prefs.examLead=true;}return state();},acknowledgeDefaults:async({groups})=>{window.__seen.push(...groups);return state();},openSettings:async()=>{throw Error('No system settings allowed in browser fixture');}};
  window.__api=async(path)=>{const op=path.split('?')[0].split('/').at(-1);if(op==='config')return {...fixture.config,account:'synthetic',name:'虚构同学'};if(op==='timetable')return fixture.data;if(op==='exams')return exam;if(op==='day')return {complete:true,fullDay:true,periods:Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{complete:true,rooms:Array.from({length:13},(_,n)=>({code:'synthetic-room-'+n,name:'示例楼-A'+(1203+n)})),checkedAt:'2026-10-26T02:00:00Z'}])),completedAt:'2026-10-26T02:00:00Z'};return {ok:true};};
 },{fixture,exam});
 await c.route('**/native/entry.mjs',r=>r.fulfill({contentType:'text/javascript',body:`
 export {createBackHandler,createDiagnosticsPanel} from './navigation.mjs';export {createReminderUI} from './reminders-ui.mjs';
 export const reminders=window.__reminders;export const App={addListener:async(n,fn)=>{const prev=window.__callbacks[n];window.__callbacks[n]=async(...args)=>{await prev?.(...args);return fn(...args);};},exitApp:async()=>{}};
 export const createNativeApi=()=>window.__api;export const createNativeAccountBook=()=>({list:async()=>[],profile:async()=>({}),preferred:async()=>null,updateProfile:async()=>{}});
 export const backgroundRefresh={read:async()=>({}),configure:async()=>{}};export const mergeBackgroundResults=()=>({});`}));
 const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.clock.install({time:new Date(time)});await p.goto('http://127.0.0.1:3047/timetable');await p.waitForSelector('.tt-pager-current [data-course]');await p.waitForFunction(()=>document.getElementById('timetable-status').textContent==='课程表已更新');await p.waitForTimeout(120);await p.evaluate(()=>Object.assign(document.documentElement.dataset,{theme:'dark',style:'warm',glass:'clear'}));
 return {c,p};
}

const snap=async(p,item,theme)=>{
 await p.evaluate(t=>document.documentElement.dataset.theme=t,theme);
 if(item.startsWith('U5'))await p.evaluate(()=>{for(const b of document.querySelectorAll('[data-reminder-bell]')){const r=b.getBoundingClientRect();if(!r.width||!r.height)continue;const guide=document.createElement('div');guide.dataset.qaCenter='';guide.style.cssText=`position:fixed;left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px;z-index:9999;pointer-events:none;color:var(--t1)`;guide.innerHTML=`<svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true"><path d="M0 22H44M22 0V44" stroke="currentColor" stroke-width="1" stroke-dasharray="2 2"/></svg>`;document.body.append(guide);}});
 await p.screenshot({path:`${out}/${item}-${theme}-360.jpg`,type:'jpeg',quality:85});
 await p.locator('[data-qa-center]').evaluateAll(els=>els.forEach(el=>el.remove()));
};
const close=async p=>{await p.locator('dialog[open] .tt-sheet-close,dialog[open] .tt-course-close').first().click();};
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true});try{
 result.items=[];
 // After today's last lesson, the next actual course still exposes its entire room and shared details.
 {const {p,c}=await setup(browser,360,844,'2026-10-26T14:00:00Z');
 await p.locator('#week-next').click();await p.waitForFunction(()=>document.getElementById('week-label').textContent.includes('9'));
 const bar=p.locator('#timetable-next');assert.match(await bar.innerText(),/明天/);assert.match(await bar.innerText(),/A101/);
 const location=await bar.locator('.tt-next-location').evaluate(el=>{const r=el.getBoundingClientRect(),b=el.closest('#timetable-next').getBoundingClientRect();return {text:el.textContent,ellipsis:getComputedStyle(el).textOverflow,fits:r.right<=b.right&&r.bottom<=b.bottom};});assert.equal(location.fits,true);assert.notEqual(location.ellipsis,'ellipsis');
 for(const theme of ['dark','light'])await snap(p,'U3',theme);
 await bar.click();await p.locator('.tt-panel-host[open].is-course-panel').waitFor();const detail=await p.locator('.tt-panel-host[open]').innerText();assert.match(detail,/铁路站场与枢纽/);assert.match(detail,/A101/);assert.match(detail,/10[·/.月-]27/);await close(p);
 await bar.focus();await p.keyboard.press('Enter');await p.locator('.tt-panel-host[open].is-course-panel').waitFor();await close(p);result.items.push({item:'U3',location,details:detail});await c.close();}
 {const {p,c}=await setup(browser,360);
 const metrics=async()=>p.locator('#timetable-mobile-actions button').evaluateAll(els=>els.map(el=>{const b=el.getBoundingClientRect(),s=el.querySelector('svg').getBoundingClientRect(),css=getComputedStyle(el);return {label:el.getAttribute('aria-label'),width:b.width,height:b.height,svg:s.width,dx:s.x+s.width/2-b.x-b.width/2,dy:s.y+s.height/2-b.y-b.height/2,bg:css.backgroundColor,shadow:css.boxShadow,ring:getComputedStyle(el,'::after').content};}));
 const icons=await metrics();assert.equal(icons.length,2);for(const icon of icons){assert.equal(icon.width,44);assert.equal(icon.height,44);assert.equal(icon.svg,21);assert.ok(Math.abs(icon.dx)<=1&&Math.abs(icon.dy)<=1);assert.notEqual(icon.shadow,'none');assert.notEqual(icon.bg,'rgba(0, 0, 0, 0)');assert.notEqual(icon.ring,'none');}
 assert.equal(await p.locator('#timetable-mobile-actions').evaluate(el=>getComputedStyle(el).gap),'4px');for(const theme of ['dark','light'])await snap(p,'U4',theme);result.items.push({item:'U4',icons});
 const positions=()=>p.evaluate(()=>Object.fromEntries(['week-prev','week-picker','week-label','week-next'].map(id=>{const r=document.getElementById(id).getBoundingClientRect();return[id,{x:r.x,width:r.width}];})));
 const before=await positions();await p.locator('#week-next').click();await p.waitForFunction(()=>document.getElementById('week-label').textContent.includes('9'));const after=await positions();for(const id of Object.keys(before)){assert.ok(Math.abs(before[id].x-after[id].x)<=.5,JSON.stringify({id,before,after}));assert.ok(Math.abs(before[id].width-after[id].width)<=.5);}
 const pill=await p.locator('#week-current').evaluate(el=>({padding:getComputedStyle(el).paddingLeft,radius:getComputedStyle(el).borderRadius,shadow:getComputedStyle(el).boxShadow}));assert.equal(pill.padding,'14px');assert.notEqual(pill.shadow,'none');for(const theme of ['dark','light'])await snap(p,'U6',theme);result.items.push({item:'U6',before,after,pill});await c.close();}
 {const {p,c}=await setup(browser,360);await p.locator('#tab-classrooms').click();await p.locator('.mobile-room-page .room-free').first().waitFor();
 const centers=[];for(const view of ['classrooms','exams']){await p.locator('#tab-'+view).click();const b=p.locator(`[data-reminder-bell="${view}"]:visible`);const m=await b.evaluate(el=>{const b=el.getBoundingClientRect(),s=el.querySelector('svg').getBoundingClientRect();return {view:el.dataset.reminderBell,width:b.width,height:b.height,svg:s.width,dx:s.x+s.width/2-b.x-b.width/2,dy:s.y+s.height/2-b.y-b.height/2};});assert.equal(m.svg,20);assert.ok(Math.abs(m.dx)<=1&&Math.abs(m.dy)<=1);centers.push(m);}
 // U5: both pages receive measured centre guide lines, without changing production UI.
 await p.locator('#tab-classrooms').click();
 for(const theme of ['dark','light'])await snap(p,'U5',theme);await p.locator('#tab-exams').click();for(const theme of ['dark','light'])await snap(p,'U5-exams',theme);await p.locator('#tab-classrooms').click();result.items.push({item:'U5',centers});
 // Real pointer drag, not direct mutation of the return button or time line.
 const handle=p.locator('#shared-schedule-axis [data-room-time-handle]');await handle.scrollIntoViewIfNeeded();const b=await handle.boundingBox();await p.mouse.move(b.x+b.width/2,b.y+b.height/2);await p.mouse.down();await p.mouse.move(b.x+b.width/2,b.y+b.height/2-75,{steps:8});await p.mouse.up();await p.locator('.room-return-now:visible').waitFor();await p.evaluate(()=>scrollTo(0,0));
 const pill=await p.locator('.room-return-now:visible').evaluate(el=>{const b=el.getBoundingClientRect();return {width:b.width,height:b.height,padding:getComputedStyle(el).paddingLeft,shadow:getComputedStyle(el).boxShadow,text:el.textContent,overflow:(()=>{const r=document.createRange();r.selectNodeContents(el);const t=r.getBoundingClientRect();return t.left<b.left+14||t.right>b.right-14;})()};});assert.equal(pill.padding,'14px');assert.equal(pill.overflow,false);assert.ok(pill.width>pill.height);for(const theme of ['dark','light'])await snap(p,'U7',theme);result.items.push({item:'U7',pill});
 await p.locator('.room-return-now:visible').click();await p.evaluate(()=>{document.documentElement.style.setProperty('--safe-area-inset-top','28px');});await p.setViewportSize({width:360,height:845});await p.waitForTimeout(80);await p.evaluate(()=>scrollTo(0,300));
 const layers=await p.evaluate(()=>{const css=getComputedStyle(document.body,'::before'),tabs=document.querySelector('.x-tabs').getBoundingClientRect();return {safeCoverHeight:css.height,coverPosition:css.position,coverZ:css.zIndex,tabsTop:tabs.top,scrollY};});assert.equal(layers.safeCoverHeight,'28px');assert.ok(layers.tabsTop>=28-1);
 const labels=await p.locator('.mobile-room-page').first().evaluate(el=>{const time=el.querySelector('.room-now span').getBoundingClientRect(),label=el.querySelector('.room-free .n'),r=label.getBoundingClientRect(),block=label.closest('.room-free').getBoundingClientRect();return {time:{top:time.top,bottom:time.bottom},label:{top:r.top,bottom:r.bottom,text:label.textContent,hidden:label.hidden},blockBottom:block.bottom};});assert.equal(labels.label.hidden,false);assert.ok(labels.label.top>=labels.time.bottom+5);assert.ok(labels.label.bottom<=labels.blockBottom);for(const theme of ['dark','light'])await snap(p,'U9',theme);result.items.push({item:'U9',layers,labels});await c.close();}
 {const {p,c}=await setup(browser,360);await p.locator('#tab-exams').click();
 const bell=p.locator('[data-reminder-bell="exams"]:visible');await bell.click();await p.getByRole('button',{name:'开启',exact:true}).click();await close(p);
 await p.evaluate(async()=>{Object.assign(window.__prefs,{examDayBeforeTime:'23:30',examLeadMinutes:180,examStudy:true,examStudyDays:14,examStudyTime:'06:00'});await window.__callbacks.appStateChange?.({isActive:true});});
 await bell.click();await close(p);const copy=await p.locator('[data-exam-reminder-copy]').innerText();assert.match(copy,/23:30/);assert.match(copy,/180/);assert.match(copy,/14 天 06:00/);assert.doesNotMatch(copy,/Hark/);await p.locator('.exam-reminder').scrollIntoViewIfNeeded();for(const theme of ['dark','light'])await snap(p,'U8',theme);
 await p.evaluate(async()=>{window.__allowed=false;await window.__callbacks.appStateChange?.({isActive:true});});await bell.click();await close(p);assert.match(await p.locator('[data-exam-reminder-copy]').innerText(),/通知未开启/);result.items.push({item:'U8',copy});await c.close();}

 result.responsive=[];
 for(const width of [280,320,390,900,1280]){const {p,c}=await setup(browser,width,900);for(const view of ['timetable','classrooms','exams']){await p.locator('#tab-'+view).click();await p.waitForTimeout(80);const value=await p.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));assert.ok(value.scrollWidth<=width,JSON.stringify({view,...value}));result.responsive.push({view,...value});}await c.close();}
 assert.deepEqual(errors,[]);result.errors=errors;fs.writeFileSync(out+'/browser.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result.items,null,2));
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
