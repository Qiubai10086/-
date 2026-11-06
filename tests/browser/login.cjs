const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.cwd(),out=path.join(root,'.local/artifacts/b0');fs.mkdirSync(out,{recursive:true});
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/timetable-motion.json')),exam=JSON.parse(fs.readFileSync('tests/fixtures/exams-motion.json'));
const base=process.env.B0_BASE_URL || 'http://127.0.0.1:3043',errors=[],checks=[];
(async()=>{
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
const context=await browser.newContext({viewport:{width:390,height:844},colorScheme:'dark',reducedMotion:'reduce'});
let connected=false,account='',connects=0,stage='',reject=false,hold=false,release;
await context.route('**/api/**',async route=>{
 const req=route.request(),url=new URL(req.url());let value,status=200;
 if(url.pathname==='/api/config')value=connected?{...fixture.config,account}:{connected:false};
 else if(url.pathname==='/api/connect'){
  connects++;stage='登录教务…';const body=req.postDataJSON();
  if(hold)await new Promise(r=>release=r);else await new Promise(r=>setTimeout(r,850));
  if(reject){status=401;value={error:'学校需要验证码，请先在官方页面完成验证',code:'AUTH_REQUIRED'};}
  else{connected=true;account=body.account;value={...fixture.config,account};}
 }else if(url.pathname==='/api/login-progress')value={step:stage};
 else if(url.pathname==='/api/disconnect'){connected=false;value={ok:true};}
 else if(url.pathname==='/api/timetable')value=fixture.data;
 else if(url.pathname==='/api/exams')value=exam;
 else if(url.pathname==='/api/day')value={complete:true,periods:Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{complete:true,rooms:[]}])) ,completedAt:new Date().toISOString()};
 else value={};
 await route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
});
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('401'))errors.push(m.text());});
page.on('dialog',dialog=>dialog.dismiss());
const openSidebar=async()=>{await page.locator('#account-toggle').click();await page.waitForSelector('#account-dialog[open]');};
const addAccount=async()=>{await openSidebar();await page.locator('#reconnect').click();await page.waitForSelector('#login-section:not([hidden])');};
const logout=async()=>{await openSidebar();await page.locator('#disconnect').click();await page.waitForURL('**/login');};
for(const route of ['/classrooms','/timetable','/exams']){
 await page.goto(base+route);await page.waitForURL('**/login');await page.waitForSelector('#login-section');
 assert.equal(await page.locator('.x-tabs,#app-navigation,#account-actions').count(),0);
 assert.equal(await page.locator('#remember-account').isChecked(),true);
 checks.push('unauth route '+route+' redirects with no navigation DOM');
}
await page.locator('#login-privacy-more').click();await page.waitForSelector('dialog[open]');
assert.equal(await page.locator('dialog[open] .tt-week-sub').innerText(),await page.locator('#privacy-copy').evaluate(e=>e.content.textContent));
await page.locator('dialog[open] button[data-close-panel]').click();await page.waitForSelector('dialog[open]',{state:'detached'});checks.push('privacy sheet shares the account-management explanation and closes');
for(const theme of ['dark','light']){
 await page.evaluate(theme=>{localStorage.setItem('cev-appearance-v1',JSON.stringify({appearance:theme,glass:'clear'}));},theme);
 await page.reload();await page.waitForURL('**/login');await page.screenshot({path:path.join(out,'login-'+theme+'-390x844.png'),fullPage:true});
}
await page.locator('#account').fill('2026000171');await page.locator('#vpn-password').fill('synthetic-vpn');await page.locator('#jw-password').fill('synthetic-jw');
await page.locator('#login-button').click();await page.waitForFunction(()=>document.querySelector('#login-button').textContent==='登录教务…');
await page.waitForURL('**/classrooms');assert.equal(await page.locator('.x-tabs').count(),1);checks.push('real progress label and login success');
await addAccount();assert.equal(await page.locator('#login-back').isVisible(),true);assert.equal(await page.locator('.x-tabs').count(),0);
assert.match(await page.locator('#saved-account-chips').innerText(),/2026\*\*\*\*71/);
await page.screenshot({path:path.join(out,'login-saved-390x844.png'),fullPage:false});
await page.locator('[data-account]').click();await page.waitForFunction(()=>document.querySelector('#vpn-password').value==='synthetic-vpn');
checks.push('saved account masked and fills existing local credentials');
await page.locator('#login-back').click();await page.waitForURL('**/classrooms');checks.push('add account back retains original connection');
await addAccount();reject=true;
await page.locator('#account').fill('2026000272');await page.locator('#vpn-password').fill('synthetic-other');await page.locator('#jw-password').fill('synthetic-other');await page.locator('#login-button').click();
await page.waitForSelector('#login-verify:not([hidden])');assert.match(await page.locator('#login-error').innerText(),/验证码/);
const errorBox=await page.locator('#login-error').boundingBox(),button=await page.locator('#login-button').boundingBox();assert.ok(errorBox.y<button.y);checks.push('AuthError above button and school verification link');
await page.locator('#login-back').click();assert.equal(account,'2026000171');reject=false;
await addAccount();await page.locator('#account').fill('2026000272');await page.locator('#vpn-password').fill('synthetic-other');await page.locator('#jw-password').fill('synthetic-other');await page.locator('#login-button').click();await page.waitForURL('**/classrooms');assert.equal(account,'2026000272');checks.push('add account success switches account');
await openSidebar();await page.locator('[data-appearance=dark]').click();
assert.equal(await page.locator('[data-appearance=dark]').getAttribute('aria-pressed'),'true');
await page.locator('[data-glass-choice=frosted]').click();assert.equal(await page.locator('html').getAttribute('data-glass'),'frosted');
await page.locator('[data-glass-choice=clear]').click();
await page.goto(base+'/timetable');await page.waitForSelector('#tab-timetable[aria-selected=true]');assert.equal(await page.locator('#timetable-panel').isVisible(),true);checks.push('authenticated direct timetable route and theme controls');
connected=false;const before=connects;await page.reload();await page.waitForFunction(()=>!document.querySelector('#login-section').hidden);await page.waitForURL('**/timetable');assert.equal(connects,before+1);assert.equal(account,'2026000272');checks.push('saved preferred account auto-login once');
await logout();assert.equal(await page.locator('.x-tabs,#account-actions').count(),0);
const loggedOutCount=connects;await page.reload();await page.waitForURL('**/login');await page.waitForTimeout(100);assert.equal(connects,loggedOutCount);checks.push('logout remains on login and does not auto-login');
await page.locator('[data-account]').first().click();await page.waitForFunction(()=>document.querySelector('#vpn-password').value.length>0);await page.locator('#remember-account').uncheck();await page.locator('#login-button').click();await page.waitForURL('**/classrooms');
const preferred=await page.evaluate(async()=>{const b=await import('/account-book.mjs');return b.createAccountBook().preferred();});assert.equal(preferred,null);checks.push('unchecked remember does not enable auto-login');
await logout();await page.emulateMedia({reducedMotion:'no-preference'});
await page.locator('#account').fill('2026000171');await page.locator('#vpn-password').fill('synthetic-vpn');await page.locator('#jw-password').fill('synthetic-jw');
await page.evaluate(()=>{const o=new MutationObserver(()=>{const el=document.querySelector('body > .x-login.login-screen');if(!el)return;window.b0Fade={font:getComputedStyle(el.querySelector('h1')).fontSize,padding:getComputedStyle(el).padding,duration:el.getAnimations()[0]?.effect.getTiming().duration,inert:el.inert};o.disconnect();});o.observe(document.body,{childList:true});});
await page.locator('#login-button').click();await page.waitForFunction(()=>window.b0Fade,{timeout:4000});
const fade=await page.evaluate(()=>window.b0Fade);
assert.deepEqual(fade,{font:'28px',padding:'0px',duration:280,inert:true});
await page.evaluate(()=>document.querySelector('#tab-exams').click());await page.waitForSelector('body > .x-login.login-screen',{state:'detached'});checks.push('280ms crossfade retains login typography and can be interrupted');
assert.deepEqual(errors,[]);
fs.writeFileSync(path.join(out,'browser-results.json'),JSON.stringify({browser:'Edge Chromium / Playwright (Browser plugin not available)',viewport:'390x844',checks,errors},null,2));
console.log(JSON.stringify({checks,errors}));
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
