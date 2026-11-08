// Fictional frontend only; two assembled 390px-wide review images.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),assert=require('node:assert/strict');
const base=process.env.G_BASE_URL||'http://127.0.0.1:3052',out='.local/artifacts/g',corrections=process.argv.includes('--corrections');fs.mkdirSync(out,{recursive:true});
const report={checks:[],errors:[],contrasts:[],effects:[],fonts:[],colorRule:'All non-neutral colors, including cool hues; only dangerous-action red is exempt.'};
function audit(){
 const rgb=s=>{const m=s.match(/[\d.]+/g);return m?[+m[0],+m[1],+m[2],m[3]===undefined?1:+m[3]]:[0,0,0,0];};
 const blend=(a,b)=>a.slice(0,3).map((v,i)=>v*a[3]+b[i]*(1-a[3]));
 const lum=c=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
 const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
 const background=e=>{
  const tab=e?.closest('.x-tab[aria-selected=true]');if(tab)return rgb(getComputedStyle(document.querySelector('.x-ind')).backgroundColor);
  const filter=e?.closest('.exam-filter-card .segments button[aria-pressed=true]');if(filter)return rgb(getComputedStyle(filter.parentElement,'::after').backgroundColor);
  const ancestors=[];for(let p=e;p;p=p.parentElement)ancestors.unshift(p);return ancestors.reduce((bg,p)=>blend(rgb(getComputedStyle(p).backgroundColor),bg),[255,255,255]);};
 const visible=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[hidden],[aria-hidden=true],[data-view-exit]');};
 let minText=Infinity,minControl=Infinity,count=0,controls=0;const colored=[],effects=[],low=[],controlLow=[],roomBorders=[];
 // Inspect every non-neutral hue, including SVG/decorative nodes and pseudo-elements.
 // aria-hidden affects assistive technology, not whether a color is painted.
 for(const e of document.body.querySelectorAll('*')){
  const r=e.getBoundingClientRect();if(!r.width||!r.height||e.closest('[hidden],[data-view-exit]')||getComputedStyle(e).visibility==='hidden')continue;
  const danger=!!e.closest('.x-dgr,[data-confirm-forget]');
  for(const pseudo of [null,'::before','::after']){
   const s=getComputedStyle(e,pseudo);if(pseudo&&['none','normal'].includes(s.content))continue;
   for(const property of ['color','backgroundColor','borderTopColor','borderRightColor','borderBottomColor','borderLeftColor','outlineColor','textDecorationColor','fill','stroke']){
    const c=rgb(s[property]||'none'),redException=danger&&c[0]>c[1]&&c[0]>c[2];
    if(c[3]&&Math.max(...c.slice(0,3))-Math.min(...c.slice(0,3))>1&&!redException)colored.push({element:e.className?.baseVal||e.className||e.id,pseudo,property,value:s[property]});
   }
  }
 }
 const modal=document.querySelector('dialog[open]');
 for(const e of (modal||document.body).querySelectorAll('*')){
  if(!visible(e))continue;const s=getComputedStyle(e);
  if(s.backdropFilter!=='none'||s.filter!=='none'||s.backgroundImage!=='none'||s.boxShadow!=='none')effects.push({element:e.className||e.id,backdrop:s.backdropFilter,filter:s.filter,image:s.backgroundImage,shadow:s.boxShadow});
  if(e.matches(':disabled')||e.closest('button:disabled'))continue;
  if(e.matches('.room-free')){
   const outside=background(e.parentElement),border=rgb(s.borderTopColor),label=e.querySelector('.n')||e;
   const contrast=ratio(blend(border,outside),outside);minControl=Math.min(minControl,contrast);
   roomBorders.push({border:s.borderTopColor,background:outside,fill:s.backgroundColor,width:s.borderTopWidth,contrast,text:getComputedStyle(label).color,weight:getComputedStyle(label).fontWeight});
  }
  if([...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())){
   const bg=background(e),fg=rgb(s.color);let opacity=1;for(let p=e;p;p=p.parentElement)opacity*=+getComputedStyle(p).opacity;
   if(opacity<.01)continue;fg[3]*=opacity;const value=ratio(blend(fg,bg),bg);minText=Math.min(minText,value);count++;
   if(value<4.5)low.push({element:e.className||e.id,text:e.textContent.trim().slice(0,12),value,fg:s.color,opacity});
  }
  if(e.matches('button,input,select')&&!e.matches('[type=checkbox]')){
   const outside=background(e.parentElement),border=rgb(s.borderTopColor),fill=rgb(s.backgroundColor),ink=rgb(s.color);
   const marks=[e,...e.querySelectorAll('span,svg')].filter(mark=>mark.getClientRects().length&&getComputedStyle(mark).visibility!=='hidden').map(mark=>{const cs=getComputedStyle(mark);return ratio(blend(rgb(cs.color),background(mark)),background(mark));});
   const value=Math.max(s.borderTopStyle==='solid'?ratio(blend(border,outside),outside):1,ratio(blend(fill,outside),outside),...marks);
   minControl=Math.min(minControl,value);controls++;if(value<3)controlLow.push({element:e.className||e.id,label:e.getAttribute('aria-label'),value,color:s.color,background:s.backgroundColor});
  }
 }
 let roomGrid=null;
 if(!document.getElementById('classrooms-panel')?.hidden){
  const axis=document.querySelector('#shared-schedule-axis .x-p'),edge=axis?.getBoundingClientRect().right;
  const rules=[...document.querySelectorAll('#shared-schedule-axis .x-p,#shared-schedule-axis .x-band')];
  const bands=[...document.querySelectorAll('#shared-schedule-axis .x-band')];
  const headerRules=[...document.querySelectorAll('#classroom-grid [data-room-header],#classroom-grid .room-separator')];
  const dividers=[...document.querySelectorAll('#classroom-grid .room-divider')];
  const noRoomGridLines=rules.every(e=>e.getBoundingClientRect().right<=edge+.5)&&headerRules.every(e=>{const s=getComputedStyle(e);return ['borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth'].every(p=>parseFloat(s[p])===0);})&&dividers.every(e=>getComputedStyle(e).display==='none');
  const blocks=[...document.querySelectorAll('#classroom-grid .room-free')],samples=[];
  for(const block of blocks){const r=block.getBoundingClientRect();if(r.left<edge||r.right>innerWidth)continue;
   for(const band of bands){const gap=band.getBoundingClientRect();if(r.top<gap.top-3&&r.bottom>gap.bottom+3)samples.push([gap.top-2,(gap.top+gap.bottom)/2,gap.bottom+2].map(y=>({x:Math.floor(r.right-8+scrollX),y:Math.floor(y+scrollY)})));}
  }
  roomGrid={noRoomGridLines,continuousFreeBlocks:noRoomGridLines&&blocks.every(e=>e.getClientRects().length===1&&getComputedStyle(e).maskImage==='none'),axisRulesRetained:rules.filter(e=>e.matches('.x-p')).every(e=>parseFloat(getComputedStyle(e).borderBottomWidth)>0),bands:bands.map(e=>({text:e.textContent,width:e.getBoundingClientRect().width,font:getComputedStyle(e).fontSize,color:getComputedStyle(e).color,background:getComputedStyle(e).backgroundColor})),samples};
 }
 return {minText,minControl,count,controls,colored,effects,low,controlLow,roomBorders,roomGrid};
}
async function sameInteriorPixels(browser,buffer,groups){
 const context=await browser.newContext(),p=await context.newPage();
 try{return await p.evaluate(async({image,groups})=>{const img=new Image();img.src=image;await img.decode();const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);return groups.map(points=>points.map(({x,y})=>[...ctx.getImageData(x,y,1,1).data]));},{image:'data:image/png;base64,'+buffer.toString('base64'),groups});}finally{await context.close();}
}
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true});try{
 for(const theme of ['dark','light']){
  const context=await browser.newContext({viewport:{width:390,height:844},colorScheme:theme,reducedMotion:'reduce'}),p=await context.newPage(),shots=[];
  p.on('pageerror',e=>report.errors.push(e.message));p.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
  let roomCapture;
  const check=async state=>{await p.waitForTimeout(160);const a=await p.evaluate(audit);report.contrasts.push({theme,state,minText:a.minText,minControl:a.minControl,count:a.count,controls:a.controls,low:a.low,controlLow:a.controlLow,roomBorders:a.roomBorders,roomGrid:a.roomGrid});report.effects.push({theme,state,colored:a.colored,effects:a.effects});if(state==='classrooms'){
   assert.ok(a.roomBorders.length);assert.ok(a.roomBorders.every(r=>r.contrast>=3&&r.width==='1px'&&r.weight==='600'));
   assert.equal(a.roomGrid.noRoomGridLines,true);assert.equal(a.roomGrid.continuousFreeBlocks,true);assert.equal(a.roomGrid.axisRulesRetained,true);assert.ok(a.roomGrid.bands.every(b=>b.font==='12px'&&b.background==='rgba(0, 0, 0, 0)'));
   assert.ok(a.roomGrid.samples.length);roomCapture=await p.screenshot({fullPage:true});const pixels=await sameInteriorPixels(browser,roomCapture,a.roomGrid.samples);assert.ok(pixels.every(group=>group.every(pixel=>pixel.every((v,i)=>Math.abs(v-group[0][i])<=1))));a.roomGrid.pixels=pixels;
  }};
  await p.goto(base+`/login?style=mono&theme=${theme}`);await p.waitForSelector('#login-form');await p.evaluate(()=>document.fonts.ready);
  assert.equal(await p.title(),'查之');assert.equal(await p.locator('#login-title').innerText(),'查之');assert.equal(await p.locator('.x-tabs').count(),0);
  assert.equal(await p.evaluate(()=>document.documentElement.dataset.style),'mono');
  assert.deepEqual(await p.locator('.login-diagnostics').evaluate(e=>({color:getComputedStyle(e).color,weight:getComputedStyle(e).fontWeight})),{color:theme==='dark'?'rgb(237, 237, 237)':'rgb(23, 23, 23)',weight:'500'});
  for(const color of ['rgb(0, 128, 160)','rgb(0, 160, 80)','rgb(120, 80, 200)']){
   await p.evaluate(color=>{const probe=document.createElement('span');probe.id='non-neutral-probe';probe.textContent='颜色检查';probe.style.color=color;document.body.append(probe);},color);
   assert.ok((await p.evaluate(audit)).colored.some(c=>c.element==='non-neutral-probe'));
   await p.locator('#non-neutral-probe').evaluate(e=>e.remove());
  }
  const font=await p.evaluate(()=>({family:getComputedStyle(document.body).fontFamily,loaded:[...document.fonts].filter(f=>f.family==='Geist Sans').some(f=>f.status==='loaded')}));assert.ok(font.loaded);report.fonts.push({theme,...font});
  await check('login');if(!corrections)shots.push(await p.screenshot({fullPage:true}));
  await p.locator('#login-privacy-more').click();await p.waitForSelector('.tt-week-sheet');await check('privacy');await p.locator('button[data-close-panel]').click();
  await p.goto(base+`/app?style=mono&theme=${theme}`);await p.waitForSelector('[data-course]');
  for(const view of ['timetable','classrooms','exams']){
   await p.locator('#tab-'+view).click();await p.waitForTimeout(80);await p.evaluate(()=>scrollTo(0,0));await check(view);if(!corrections)shots.push(await p.screenshot({fullPage:true}));
   if(corrections&&view==='classrooms')fs.writeFileSync(`${out}/classrooms-${theme}-390.png`,roomCapture);
   if(view==='timetable'){
    const course=await p.locator('#timetable-results [data-course]').all();let clicked=false;for(const c of course){const r=await c.boundingBox();if(r&&r.x>=0&&r.x+r.width<=390&&r.y>0&&r.y+r.height<844){await c.click();clicked=true;break;}}assert.ok(clicked);await p.waitForSelector('.tt-course-sheet');await check('course-detail');await p.locator('button[data-close-panel]').click();
    await p.locator('#week-picker').click();await p.waitForSelector('.tt-week-sheet');await check('week-picker');await p.locator('button[data-close-panel]').click();
   }else if(view==='classrooms'){
    await p.locator('[data-room-calendar]').click();await p.waitForSelector('.room-date-sheet');await check('calendar');await p.locator('button[data-close-panel]').click();
    await p.locator('.mobile-all-rooms').click();await p.waitForSelector('.room-list-sheet');await check('all-rooms');await p.locator('button[data-close-panel]').click();
    await p.locator('[data-room-detail]').first().click();await p.waitForSelector('.tt-course-sheet');await check('room-detail');await p.locator('button[data-close-panel]').click();
   }else{await p.locator('[data-exam-detail]').first().click();await p.waitForSelector('.tt-course-sheet');await check('exam-detail');await p.locator('button[data-close-panel]').click();}
  }
  await p.setViewportSize({width:390,height:1200});await p.locator('#account-toggle').click();await p.waitForSelector('#account-dialog[open]');
  assert.equal(await p.locator('#glass-settings').isVisible(),false);assert.equal(await p.locator('[data-style-choice=mono]').getAttribute('aria-pressed'),'true');await check('sidebar');if(!corrections)shots.push(await p.screenshot());
  await p.locator('[data-style-choice=warm]').click();assert.equal(await p.locator('#glass-settings').isVisible(),true);await p.locator('[data-glass-choice=frosted]').click();await p.locator('[data-style-choice=mono]').click();assert.equal(await p.locator('#glass-settings').isVisible(),false);
  await p.reload();await p.waitForSelector('#account-toggle');assert.equal(await p.evaluate(()=>document.documentElement.dataset.style),'mono');
  report.checks.push(`${theme}: rename/login/3 pages/sidebars/popups, theme persistence, glass visibility, self-hosted Geist`);
  if(!corrections){const assembly=await context.newPage();await assembly.setViewportSize({width:390,height:844});await assembly.setContent('<style>html,body{margin:0;padding:0;background:'+ (theme==='dark'?'#0A0A0A':'#FFFFFF') +'}img{display:block;width:390px;height:auto}</style>'+shots.map(b=>`<img src="data:image/png;base64,${b.toString('base64')}">`).join(''));
  await assembly.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())));await assembly.screenshot({path:`${out}/mono-${theme}-390-long.png`,fullPage:true});}
  await context.close();
 }
 fs.writeFileSync(out+'/checks.json',JSON.stringify(report,null,2));
 const violations=report.effects.filter(r=>r.colored.length||r.effects.length);const low=report.contrasts.filter(r=>r.low.length||r.minControl<3);
 console.log(JSON.stringify({checks:report.checks,errors:report.errors,violations,low,fonts:report.fonts},null,2));
 assert.deepEqual(report.errors,[]);assert.deepEqual(violations,[]);assert.deepEqual(low,[]);
}finally{await browser.close();}})().catch(e=>{console.error(e.message);process.exitCode=1;});
