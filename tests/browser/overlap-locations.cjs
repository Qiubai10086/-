// Browser plugin not available: installed Playwright, fictional data only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),fs=require('node:fs'),assert=require('node:assert/strict'),cp=require('node:child_process');
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/timetable-motion.json'));
const all=[['虚构交通规划','本部知行楼-A1203-智慧教室'],['虚构运输组织','本部思源楼-B1204-智慧教室'],['虚构课程三','本部知行楼-C1205-智慧教室']].map(([name,location])=>({...fixture.data.courses[0],name,location,teacher:'虚构教师',periods:[1,2],periodText:'第1–2节',weekday:1,weeks:[8],weekText:'第8周'}));
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true}),reports=[],errors=[];try{
for(const [width,count,expanded=false,periodCount=2] of [[360,2],[360,3],[390,2],[590,2],[600,2],[1280,2],[860,2,true],[360,3,false,1]])for(const style of ['warm','mono'])for(const appearance of ['dark','light']){
 const ctx=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});
 await ctx.addInitScript(p=>localStorage.setItem('cev-appearance-v1',JSON.stringify(p)),{style,appearance,glass:'clear'});
 await ctx.route('**/api/**',async r=>{const op=new URL(r.request().url()).pathname.split('/').at(-1);await r.fulfill({contentType:'application/json',body:JSON.stringify(op==='config'?{...fixture.config,account:'2026000000',name:'虚构同学'}:op==='timetable'?{...fixture.data,courses:all.slice(0,count).map(c=>({...c,periods:periodCount===1?[1]:[1,2],periodText:periodCount===1?'第1节':'第1–2节'})),extraCourses:[]}:op==='exams'?{complete:true,exams:[]}:op==='day'?{complete:true,periods:Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{complete:true,rooms:[],checkedAt:'2026-10-25T23:50:00Z'}])),completedAt:'2026-10-25T23:50:00Z'}:{})});});
 const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.clock.install({time:new Date('2026-10-25T23:50:00Z')});await p.goto('http://127.0.0.1:3047/timetable');await p.locator('.tt-pager-current .tt-merged-card').waitFor({state:'attached'});await p.evaluate(()=>document.fonts.ready);if(expanded)await p.addStyleTag({content:'main{max-width:none}'});await p.waitForTimeout(100);
 const result=await p.locator('.tt-pager-current .tt-lessons').evaluate(group=>{
  const wasMerged=group.classList.contains('is-merged');group.classList.remove('is-merged');const widths=[...group.querySelectorAll('[data-course]')].map(el=>{const s=getComputedStyle(el);return el.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight);});group.classList.toggle('is-merged',wasMerged);
  const card=group.querySelector('.tt-merged-card'),bounds=card.getBoundingClientRect(),style=getComputedStyle(card),visible=[...card.querySelectorAll('.tt-merged-place:not([hidden]),.tt-merged-more:not([hidden]),.tt-merged-count')];
  return {wasMerged,widths,padding:style.padding,font:style.fontSize,line:style.lineHeight,overflow:card.scrollWidth>card.clientWidth||card.scrollHeight>card.clientHeight,aria:card.getAttribute('aria-label'),rows:visible.map(el=>{const r=el.getBoundingClientRect(),code=el.querySelector('.location-code');return {text:el.textContent,ellipsis:getComputedStyle(el).textOverflow==='ellipsis',fits:r.top>=bounds.top-.5&&r.bottom<=bounds.bottom+.5,codeFits:!code||(code.getBoundingClientRect().right<=bounds.right+.5&&code.getBoundingClientRect().left>=bounds.left-.5),height:r.height};})};
 });
 const shouldMerge=width<900&&result.widths.some(w=>w<40);assert.equal(result.wasMerged,shouldMerge,JSON.stringify({width,count,style,result}));
 if(shouldMerge){
 assert.equal(result.overflow,false,JSON.stringify({width,count,style,result}));assert.equal(result.padding,'5px 3px');assert.equal(result.font,'12px');assert.equal(result.line,'15px');assert.ok(result.rows.every(r=>r.height<=30),JSON.stringify(result.rows));assert.ok(result.rows.every(r=>!r.ellipsis&&r.fits&&r.codeFits),JSON.stringify({width,count,result}));
 for(const [i,c] of all.slice(0,count).entries())assert.ok(result.aria.includes(c.name)&&result.aria.includes(['A1203','B1204','C1205'][i]));
 assert.match(await p.locator('.tt-next-course').innerText(),new RegExp('等 '+count+' 门'));assert.ok((await p.locator('.tt-next-location').innerText()).includes('A1203'));
 if(width===390&&style==='warm'&&appearance==='light'){fs.mkdirSync('.local/artifacts/hark2-fix',{recursive:true});await p.screenshot({path:'.local/artifacts/hark2-fix/overlap-preview-390.jpg',quality:75});}
 await p.locator('.tt-pager-current .tt-merged-card').click();await p.locator('.tt-panel-host[open] .tt-group-course').first().waitFor();assert.equal(await p.locator('.tt-group-course').count(),count);
 for(const c of all.slice(0,count)){const text=await p.locator('.tt-panel-host[open]').innerText();for(const part of [c.name,c.location,c.teacher,periodCount===1?'08:00–08:45':'08:00–09:35'])assert.ok(text.includes(part),part);}
 await p.locator('.tt-group-course summary').first().click();assert.equal(await p.locator('.tt-group-course[open]').count(),1);assert.ok(await p.locator('.tt-group-course[open]').innerText().then(t=>t.includes('第8周')));await p.locator('[aria-label="关闭重叠课程"]').click();await p.waitForSelector('.tt-panel-host[open]',{state:'hidden'});
 }
 reports.push({width,count,expanded,periodCount,style,appearance,merge:result.wasMerged,contentWidths:result.widths,visibleRows:result.rows.map(r=>r.text),passed:true});await ctx.close();
}
assert.deepEqual(errors,[]);fs.writeFileSync('docs/hark2-fix/overlap-checks.json',JSON.stringify({reports,errors},null,2));console.log('Overlap checks: '+reports.length+' cases passed (40px trigger, whole rows, group details, next-lesson label).');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
