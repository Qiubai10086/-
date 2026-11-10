// Browser plugin not available: installed Playwright/Edge, fictional upstream only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const source=JSON.parse(fs.readFileSync('tests/fixtures/timetable-motion.json'));
const full='习近平新时代中国特色社会主义思想概论',short='习近平思想概论',location='本部知行楼-A1203-智慧教室';
const samples=[{name:full,weekday:1,periods:[1]},{name:full,weekday:2,periods:[1,2]},{name:full,weekday:3,periods:[1,2,3,4]},{name:'铁路旅客运输',weekday:4,periods:[1,2]},{name:'虚构超长课程名称用于验证没有简称时只在最后整行添加省略号',weekday:5,periods:[1,2]}];
const fixture={config:source.config,data:{...source.data,courses:samples.map(s=>({...source.data.courses[0],...s,location,weeks:[8,9]})),extraCourses:[]}};
const checkedAt='2026-10-25T23:50:00Z';
const day={complete:true,periods:Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{complete:true,rooms:[],checkedAt}])),completedAt:checkedAt};
(async()=>{const b=await chromium.launch({channel:'msedge',headless:true}),reports=[],errors=[],branches=new Set();try{
for(const width of [360,390])for(const height of [700,844])for(const style of ['warm','mono'])for(const appearance of ['dark','light'])for(const glass of ['clear','frosted']){
const c=await b.newContext({viewport:{width,height},reducedMotion:'reduce'});await c.addInitScript(p=>localStorage.setItem('cev-appearance-v1',JSON.stringify(p)),{style,appearance,glass});
await c.route('**/api/**',r=>{const op=new URL(r.request().url()).pathname.split('/').at(-1);return r.fulfill({contentType:'application/json',body:JSON.stringify(op==='config'?fixture.config:op==='timetable'?fixture.data:op==='day'?day:op==='exams'?{complete:true,exams:[],checkedAt}:{})});});
const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.clock.install({time:new Date('2026-10-25T23:50:00Z')});await p.goto('http://127.0.0.1:3047/timetable');await p.locator('.tt-pager-current [data-course]').first().waitFor();await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(120);
const cards=await p.locator('.tt-pager-current [data-course]').evaluateAll(es=>es.map(card=>{
 const n=card.querySelector('.n'),r=card.querySelector('.r'),s=getComputedStyle(card),ns=getComputedStyle(n),rs=getComputedStyle(r),bounds=card.getBoundingClientRect(),room=r.getBoundingClientRect(),name=n.getBoundingClientRect();
 const lineHeight=parseFloat(ns.lineHeight),single=card.classList.contains('tt-length-1'),available=card.clientHeight-parseFloat(s.paddingTop)-parseFloat(s.paddingBottom)-room.height-2;
 const capacity=Math.max(0,Math.floor(available/lineHeight)),cap=single?Math.min(1,capacity):capacity,shown=ns.display!=='none';
 let naturalHeight=0;if(shown){n.style.display='block';naturalHeight=n.getBoundingClientRect().height;n.style.removeProperty('display');}
 const range=document.createRange();range.selectNodeContents(r);const rects=[...range.getClientRects()].filter(r=>r.width&&r.height);
 return {index:Number(card.dataset.course),single,text:n.textContent,aria:card.getAttribute('aria-label'),cap,cssCap:Number(card.style.getPropertyValue('--course-name-lines')),shown,fontSize:ns.fontSize,weight:ns.fontWeight,lineHeight,roomLineHeight:parseFloat(rs.lineHeight),paddingTop:parseFloat(s.paddingTop),paddingBottom:parseFloat(s.paddingBottom),nameHeight:name.height,naturalHeight,roomHeight:room.height,place:r.textContent,topGap:(shown?name.top:room.top)-bounds.top-parseFloat(s.borderTopWidth),roomGeometry:{sw:r.scrollWidth,cw:r.clientWidth,sh:r.scrollHeight,ch:r.clientHeight,bounds:bounds.toJSON(),rects:rects.map(t=>t.toJSON())},roomFits:rects.every(t=>t.left>=bounds.left&&t.right<=bounds.right&&t.top>=bounds.top&&t.bottom<=bounds.bottom),cardFits:card.scrollWidth<=card.clientWidth&&card.scrollHeight<=card.clientHeight,nowrapNumber:r.querySelector('.location-code').textContent,clamped:shown&&naturalHeight>cap*lineHeight+.1,ellipsis:ns.textOverflow};
}));
for(const card of cards){const context=JSON.stringify({width,height,style,appearance,glass,card});assert.ok(card.roomFits&&card.cardFits,context);assert.equal(card.nowrapNumber,'A1203',context);assert.equal(card.fontSize,'12px');assert.equal(card.weight,'600');assert.equal(card.cssCap,Math.max(1,card.cap));assert.equal(card.shown,card.cap>0);assert.ok(Math.abs(card.topGap-card.paddingTop)<.05,context);assert.equal(card.paddingTop,card.single?3:5);assert.equal(card.paddingBottom,card.single?3:5);assert.ok(Math.abs(card.lineHeight-(card.single?14.4:15))<.01);assert.ok(Math.abs(card.roomLineHeight-card.lineHeight)<.01);if(!card.single)assert.ok(card.cap>=2);assert.ok(card.aria.includes(samples[card.index].name));if(card.shown){const visible=Math.min(card.cap,Math.round(card.naturalHeight/card.lineHeight));assert.ok(Math.abs(card.nameHeight-visible*card.lineHeight)<.15,context);if(card.clamped)assert.equal(card.ellipsis,'ellipsis');}
 if(card.index===1)assert.equal(card.text,short,context);if(card.index===2){assert.equal(card.text,full,context);assert.equal(card.clamped,false,context);}if(card.index===4){assert.equal(card.text,samples[4].name,context);assert.equal(card.clamped,true,context);}if(card.single&&card.shown)assert.equal(card.text,full,context);
 const mode=card.text===short?'short':card.clamped?'full-clamped':card.shown?'full':'hidden';branches.add(mode);card.mode=mode;
}
if(width===390&&height===844&&style==='warm'&&appearance==='light'&&glass==='clear')await p.screenshot({path:'.local/artifacts/hark2-fix/course9-browser-390.jpg',type:'jpeg',quality:75});
reports.push({width,height,style,appearance,glass,cards,passed:true});await c.close();
}
for(const branch of ['full','short','full-clamped'])assert.ok(branches.has(branch),branch);assert.deepEqual(errors,[]);
fs.writeFileSync('docs/hark2-fix/course9-checks.json',JSON.stringify({sample:full,location,reports,branches:[...branches],errors},null,2));console.log('Course9: '+reports.length+' viewport/appearance combinations; complete locations, whole-line capacities and full/short/clamped branches passed.');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
