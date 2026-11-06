// Fictional sessions only. Run against the local web server, not the live site.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const origin=process.env.B1_BASE_URL||'http://127.0.0.1:3043';
const out=path.resolve('.local/artifacts/b1');fs.mkdirSync(out,{recursive:true});
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/timetable-motion.json'));
const exam=JSON.parse(fs.readFileSync('tests/fixtures/exams-motion.json'));
const accounts={A:{account:'2026000171',name:'林小雨',route:'/api/accounts/'+ 'a'.repeat(32)+'/'+ 'c'.repeat(32)},B:{account:'2026000272',name:'陈明',route:'/api/accounts/'+ 'b'.repeat(32)+'/'+ 'd'.repeat(32)}};
const config=k=>({...fixture.config,account:accounts[k].account,name:accounts[k].name,accountRoute:accounts[k].route});
const day={complete:true,periods:Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{complete:true,rooms:[],checkedAt:new Date().toISOString()}])),completedAt:new Date().toISOString()};
const results={checks:[],errors:[],contrasts:[],geometry:[],animation:[]};
function contrast(a,b){const lum=c=>{const [r,g,b]=c.match(/[\d.]+/g).slice(0,3).map(Number).map(n=>{n/=255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;});return r*.2126+g*.7152+b*.0722;};const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true});try{
const context=await browser.newContext({viewport:{width:390,height:844},colorScheme:'dark',reducedMotion:'reduce'});
let active=null,valid=new Set(['A','B']),connectCount=0,removeOnLogout=false;const confirmations=[];
await context.route('**/api/**',async route=>{
 const request=route.request(),pathname=new URL(request.url()).pathname,k=Object.keys(accounts).find(k=>pathname.startsWith(accounts[k].route+'/'));
 const api=k?'/api'+pathname.slice(accounts[k].route.length):pathname;let value,status=200;
 if(api==='/api/config')value=k?(valid.has(k)?config(k):{connected:false}):(active?{accountRoute:accounts[active].route}:{connected:false});
 else if(api==='/api/select'){if(valid.has(k)){active=k;value=config(k);}else{status=401;value={code:'AUTH_REQUIRED',error:'示例会话已过期'};}}
 else if(api==='/api/connect'){connectCount++;const body=request.postDataJSON();active=body.account===accounts.B.account?'B':'A';valid.add(active);value=config(active);}
 else if(api==='/api/disconnect'){valid.delete(k||active);if(!k||active===k)active=null;value={ok:true};}
 else if(api==='/api/login-progress')value={step:'登录教务…'};
 else if(api==='/api/timetable')value={...fixture.data,profile:{name:accounts[k||active].name}};
 else if(api==='/api/exams')value=exam;
 else if(api==='/api/day')value=day;
 else value={};
 await route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
});
const p=await context.newPage();p.on('pageerror',e=>results.errors.push(e.message));
p.on('dialog',async d=>{confirmations.push(d.message());await (removeOnLogout?d.accept():d.dismiss());});
await p.goto(origin+'/login');await p.waitForSelector('#login-section');
await p.evaluate(async records=>{const book=(await import('/account-book.mjs')).createAccountBook();for(const v of Object.values(records))await book.save({account:v.account,name:v.name,accountRoute:v.route,vpnPassword:'synthetic-vpn',jwPassword:'synthetic-jw'});},accounts);
active='A';await p.goto(origin+'/timetable');await p.waitForSelector('#tab-timetable[aria-selected=true]');await p.waitForSelector('[data-course]');
assert.equal(await p.locator('#account-toggle [data-avatar]').innerText(),'雨');
const open=async()=>{await p.locator('#account-toggle').click();await p.waitForSelector('#account-dialog[open]');await p.waitForTimeout(150);};
const closed=()=>p.waitForSelector('#account-dialog[open]',{state:'detached'});
const maskClose=async()=>{const r=await p.locator('.account-scrim').boundingBox();assert.equal(await p.locator('#account-dialog').evaluate(e=>e.matches(':modal')),true);await p.locator('.account-scrim').click({position:{x:r.width-30,y:100}});await closed();};
const stableBefore=await p.locator('#app-navigation').boundingBox();await open();
assert.equal(await p.locator('#account-name').innerText(),'林小雨');assert.equal(await p.locator('#account-number').innerText(),'2026****71');
assert.equal(await p.locator('[data-switch-account="2026000171"]').getAttribute('aria-current'),'true');
assert.deepEqual(await p.locator('#app-navigation').boundingBox(),stableBefore);
for(let i=0;i<24;i++){await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.querySelector('#account-dialog').contains(document.activeElement)),true);}
results.checks.push('own-name avatar, masked identity, current check, native focus containment, stationary underlying navigation');
await maskClose();assert.equal(await p.locator('#account-toggle').evaluate(e=>e===document.activeElement),true);
await p.goForward();await p.waitForTimeout(30);await open();await maskClose();results.checks.push('mask/Back consumes history and Forward cannot strand a second open marker');
await open();await p.goBack();await closed();await open();await p.keyboard.press('Escape');await closed();results.checks.push('browser Back and Escape close and return focus');
for(const [width,height]of [[390,844],[1280,900]]){
 await p.setViewportSize({width,height});await open();
 for(const theme of ['dark','light']){
  await p.locator(`[data-appearance=${theme}]`).click();await p.locator('[data-glass-choice=clear]').click();
  const data=await p.evaluate(()=>{const q=s=>document.querySelector(s),r=q('.account-drawer').getBoundingClientRect(),style=getComputedStyle(q('.account-drawer')),a=getComputedStyle(q('#account-toggle .account-avatar')),logout=q('#disconnect').getBoundingClientRect();return {theme:document.documentElement.dataset.theme,width:innerWidth,height:innerHeight,panel:{left:r.left,top:r.top,width:r.width,height:r.height},corners:[style.borderTopLeftRadius,style.borderTopRightRadius,style.borderBottomLeftRadius,style.borderBottomRightRadius],avatarBg:a.backgroundColor,avatarFg:a.color,avatarSize:q('#account-toggle .account-avatar').getBoundingClientRect().width,hit:q('#account-toggle').getBoundingClientRect().height,logoutBottom:logout.bottom,glass:style.backgroundColor};});
  assert.equal(data.panel.left,0);assert.equal(data.panel.top,0);assert.equal(data.panel.width,Math.min(width*.75,360));assert.equal(data.panel.height,height);assert.deepEqual(data.corners,['0px','22px','0px','22px']);assert.equal(data.avatarSize,32);assert.ok(data.hit>=44);assert.ok(Math.abs(height-20-data.logoutBottom)<=1);
  const ratio=contrast(data.avatarBg,data.avatarFg);assert.ok(ratio>=4.5);results.contrasts.push({theme,width,bg:data.avatarBg,fg:data.avatarFg,ratio});results.geometry.push(data);
  await p.screenshot({path:path.join(out,`sidebar-${theme}-${width}x${height}.png`)});
  const clear=data.glass;await p.locator('[data-glass-choice=frosted]').click();assert.notEqual(await p.locator('.account-drawer').evaluate(e=>getComputedStyle(e).backgroundColor),clear);await p.locator('[data-glass-choice=clear]').click();
 }
 await maskClose();
}
results.checks.push('390/1280 geometry, both themes and glass choices, fixed logout, avatar contrast');
await p.setViewportSize({width:390,height:844});await open();
await p.mouse.move(220,80);await p.mouse.down();await p.waitForTimeout(100);await p.mouse.move(200,80);await p.waitForTimeout(150);await p.mouse.up();await p.waitForTimeout(350);assert.equal(await p.locator('#account-dialog').evaluate(e=>e.open),true);
await p.mouse.move(220,80);await p.mouse.down();await p.mouse.move(70,80,{steps:10});await p.mouse.up();await closed();results.checks.push('short slow left drag snaps back, deliberate left swipe closes');
await p.emulateMedia({reducedMotion:'no-preference'});
results.animation.push(await p.evaluate(()=>{document.querySelector('#account-toggle').click();const a=document.querySelector('.account-drawer').getAnimations()[0];return {kind:'open',duration:a.effect.getTiming().duration,frames:a.effect.getKeyframes()};}));
assert.equal(results.animation.at(-1).duration,320);await p.waitForTimeout(350);
results.animation.push(await p.evaluate(()=>new Promise(resolve=>{addEventListener('popstate',()=>{const a=document.querySelector('.account-drawer').getAnimations()[0];resolve({kind:'close',duration:a.effect.getTiming().duration,frames:a.effect.getKeyframes()});},{once:true});document.querySelector('.account-scrim').click();})));
assert.equal(results.animation.at(-1).duration,240);await closed();
await p.emulateMedia({reducedMotion:'reduce'});
results.animation.push(await p.evaluate(()=>{document.querySelector('#account-toggle').click();const a=document.querySelector('.account-drawer').getAnimations()[0];return{kind:'reduced',duration:a.effect.getTiming().duration,frames:a.effect.getKeyframes()};}));
assert.equal(results.animation.at(-1).duration,120);assert.ok(results.animation.at(-1).frames.every(f=>!f.transform));await p.waitForTimeout(150);await maskClose();results.checks.push('320ms entry and reduced-motion 120ms opacity-only');
await open();await p.locator('[data-switch-account="2026000272"]').click();await closed();await p.waitForFunction(()=>document.querySelector('#account-toggle [data-avatar]').textContent==='明');assert.equal(active,'B');assert.equal(connectCount,0);
await open();await p.locator('[data-switch-account="2026000171"]').click();await closed();assert.equal(active,'A');assert.equal(connectCount,0);results.checks.push('A/B/A reuses separately saved school sessions without another password login');
await p.evaluate(()=>{localStorage.setItem('cev-complete-v1:2026000171','A-current');localStorage.setItem('cev-complete-v1:2026000272','B-preserved');});
await open();await p.locator('#disconnect').click();await p.waitForSelector('#login-section:not([hidden])');assert.equal(await p.locator('.x-tabs,#account-dialog').count(),0);
assert.equal(await p.evaluate(()=>localStorage.getItem('cev-complete-v1:2026000171')),null);assert.equal(await p.evaluate(()=>localStorage.getItem('cev-complete-v1:2026000272')),'B-preserved');assert.equal(valid.has('B'),true);assert.equal(valid.has('A'),false);assert.match(confirmations.at(-1),/同时删除/);results.checks.push('logout asks, clears only current cache/session and keeps other account');
for(const theme of ['dark','light']){await p.evaluate(t=>localStorage.setItem('cev-appearance-v1',JSON.stringify({appearance:t,glass:'clear'})),theme);await p.reload();await p.waitForSelector('#login-section:not([hidden])');await p.screenshot({path:path.join(out,`login-after-${theme}-390x844.png`)});}
await p.locator('[data-account="2026000272"]').click();await p.waitForFunction(()=>document.querySelector('#vpn-password').value==='synthetic-vpn');await p.locator('#login-button').click();await p.waitForSelector('#account-toggle');
removeOnLogout=true;await open();await p.locator('#disconnect').click();await p.waitForSelector('#login-section:not([hidden])');const saved=await p.evaluate(async()=>await (await import('/account-book.mjs')).createAccountBook().list());assert.deepEqual(saved,['2026000171']);results.checks.push('delete-and-logout removes only selected saved credentials');
assert.deepEqual(results.errors,[]);fs.writeFileSync(path.join(out,'sidebar-results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify({checks:results.checks,errors:results.errors,contrasts:results.contrasts}));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
