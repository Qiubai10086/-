// Fictional browser QA only. Never run with a real school account.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const origin=process.env.B2_BASE_URL||'http://127.0.0.1:3047';
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/timetable-motion.json'));
const exam=JSON.parse(fs.readFileSync('tests/fixtures/exams-motion.json'));
const out='.local/artifacts/b2';fs.mkdirSync(out,{recursive:true});
const results={browserPath:'Browser plugin not available; installed Playwright/Edge',checks:[],errors:[],cache:[],parallel:[]};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true});try{
 for(const [width,height]of [[390,844],[1280,900]]){
  const context=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'}),p=await context.newPage();
  p.on('pageerror',e=>results.errors.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!m.text().includes('500'))results.errors.push(m.text());});
  await p.clock.install({time:new Date('2026-10-26T02:00:00Z')});
  let connected=false,slowConfig=false,failExams=false;const requests=[];
  const config={...fixture.config,account:'2026000171',name:'林小雨',accountRoute:'/api/accounts/'+'a'.repeat(32)+'/'+'c'.repeat(32)};
  const checkedAt=()=>new Date('2026-10-26T02:00:00Z').toISOString();
  await context.route('**/api/**',async route=>{
   const req=route.request(),end=new URL(req.url()).pathname.split('/').at(-1);let value,status=200;
   if(end==='config'){if(slowConfig)await delay(2000);value=connected?config:{connected:false};}
   else if(end==='connect'){connected=true;value=config;}
   else if(end==='login-progress')value={step:'正在查询…'};
   else if(end==='disconnect'){connected=false;value={ok:true};}
   else if(['day','timetable','exams'].includes(end)){
    const entry={endpoint:end,start:Date.now()};requests.push(entry);
    await delay({exams:120,timetable:600,day:900}[end]);
    if(end==='exams'&&failExams){status=500;value={error:'虚构学校错误',code:'UPSTREAM_NETWORK'};}
    else if(end==='timetable')value={...fixture.data,checkedAt:checkedAt()};
    else if(end==='exams')value={...exam,checkedAt:checkedAt()};
    else{const selected=req.postDataJSON().periods||Array.from({length:12},(_,i)=>i+1);value={complete:true,fullDay:selected.length===12,queriedPeriods:selected,periods:Object.fromEntries(selected.map(n=>[n,{complete:true,rooms:[{name:'知行C101',id:'fictional-room'}],checkedAt:checkedAt()}])),completedAt:checkedAt()};entry.periods=selected;}
    entry.endMs=Date.now();
   }else value={};
   await route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)}).catch(()=>{});
  });
  await p.goto(origin+'/login');assert.match(await p.title(),/教室易视/);await p.waitForSelector('#login-form');assert.equal(await p.locator('.x-tabs').count(),0);
  await p.locator('#account').fill(config.account);await p.locator('#vpn-password').fill('synthetic-vpn');await p.locator('#jw-password').fill('synthetic-jw');await p.locator('#remember-account').uncheck();await p.locator('#login-button').click();
  await p.waitForFunction(()=>document.getElementById('exams-status').textContent.startsWith('已读取'));
  assert.notEqual(await p.locator('#room-status').getAttribute('data-phase'),'complete');
  await p.locator('#tab-timetable').click();
  await p.waitForFunction(()=>document.getElementById('room-status').dataset.phase==='complete'&&document.getElementById('timetable-status').textContent==='课程表已更新');
  assert.equal(requests.length,3);assert.ok(Math.max(...requests.map(r=>r.start))-Math.min(...requests.map(r=>r.start))<200);
  assert.equal(requests.toSorted((a,b)=>a.endMs-b.endMs)[0].endpoint,'exams');
  results.parallel.push({width,requestStarts:requests.map(({endpoint,start})=>({endpoint,start})),spreadMs:Math.max(...requests.map(r=>r.start))-Math.min(...requests.map(r=>r.start))});
  results.checks.push(`${width}: login starts 3 requests without tab clicks; exams appears while rooms still loading; tab switch does not abort requests`);
  for(const view of ['timetable','classrooms','exams']){await p.locator('#tab-'+view).click();await p.waitForTimeout(40);await p.screenshot({path:`${out}/${view}-${width}.png`});}
  // Cache must render before slow session confirmation, with zero early school calls.
  slowConfig=true;const before=requests.length;
  const ready=Date.now();await p.goto(origin+'/timetable',{waitUntil:'domcontentloaded'});
  await p.waitForSelector('[data-course]',{timeout:1000});
  const cacheMs=Date.now()-ready;assert.ok(cacheMs<1000);assert.match(await p.locator('#timetable-summary').innerText(),/分钟前更新 · 正在刷新/);assert.equal(requests.length,before);
  results.cache.push({width,navigationToCachedGridMs:cacheMs,requestsBeforeSessionConfirmed:requests.length-before});
  await p.waitForFunction(()=>document.getElementById('room-status').dataset.phase==='complete'&&document.getElementById('timetable-status').textContent==='课程表已更新');
  results.checks.push(`${width}: cached grid <1s before /config; fresh 3-way refresh after session confirmation`);
  // A failed independent endpoint preserves cached exam rows and blocks automatic repeats.
  slowConfig=false;failExams=true;await p.reload();await p.waitForFunction(()=>window.__cevQueryStats().blocked);
  await p.waitForFunction(()=>document.getElementById('room-status').dataset.phase==='complete');
  assert.equal(await p.locator('#timetable-status').innerText(),'课程表已更新');assert.match(await p.locator('#exams-updated').innerText(),/旧数据/);
  const failedCount=requests.length;await p.clock.fastForward(30*60000);await delay(30);assert.equal(requests.length,failedCount);
  results.checks.push(`${width}: school error preserves other results and stops automatic queries`);
  // Existing saved accounts stay intact; deleting is now explicitly confirmed in-row.
  await p.evaluate(async c=>{const book=(await import('/account-book.mjs')).createAccountBook();await book.save({account:c.account,name:c.name,accountRoute:c.accountRoute,vpnPassword:'synthetic',jwPassword:'synthetic'});await book.save({account:'2026000272',name:'陈明',vpnPassword:'synthetic',jwPassword:'synthetic'});},config);
  await p.locator('#account-toggle').click();await p.waitForSelector('[data-forget="2026000272"]');
  await p.locator('[data-forget="2026000272"]').click();assert.equal(await p.locator('[data-confirm-forget="2026000272"]').isVisible(),true);
  assert.equal(await p.locator('[data-switch-account="2026000272"]').count(),1);
  await p.locator('.account-entry').filter({has:p.locator('[data-confirm-forget="2026000272"]')}).locator('[data-cancel-forget]').click();assert.equal(await p.locator('[data-forget="2026000272"]').isVisible(),true);
  await p.locator('[data-forget="2026000272"]').click();await p.locator('[data-confirm-forget="2026000272"]').click();await p.waitForSelector('[data-forget="2026000272"]',{state:'detached'});
  assert.equal(await p.locator('[data-switch-account="2026000171"] .account-check').count(),1);
  for(const theme of ['dark','light']){await p.evaluate(t=>{document.documentElement.dataset.theme=t;},theme);await p.screenshot({path:`${out}/sidebar-${theme}-${width}.png`});}
  results.checks.push(`${width}: delete cancel keeps account, confirmation removes only selected row, current ✓ remains`);
  const scrim=await p.locator('.account-scrim').boundingBox();await p.locator('.account-scrim').click({position:{x:scrim.width-24,y:100}});await p.waitForSelector('#account-dialog[open]',{state:'detached'});
  p.on('dialog',d=>d.dismiss());await p.locator('#disconnect').evaluate(e=>e.click());await p.waitForSelector('#login-form:visible');
  assert.equal(await p.locator('.x-tabs').count(),0);assert.equal(await p.evaluate(()=>localStorage.getItem('cev-results-v1:active')),null);
  const keys=await p.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('cev-results-v1:')&&k!=='cev-results-v1:active'));assert.equal(keys.length,0);
  results.checks.push(`${width}: logout removes active pointer and only current results, standalone login restored`);
  await context.close();
 }
 assert.deepEqual(results.errors,[]);fs.writeFileSync(out+'/browser.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
