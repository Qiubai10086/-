// Browser plugin not available. Real geometry, fictional courses, and school-format locations.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const fixture=JSON.parse(fs.readFileSync('tests/fixtures/timetable-motion.json')),exams=JSON.parse(fs.readFileSync('tests/fixtures/exams-motion.json'));
const longest='本部知行楼-A1203-智慧教室';
for(const c of fixture.data.courses)c.location=longest;
fixture.data.courses.push({...fixture.data.courses[0],name:'虚构单节测试课程',weekday:5,periods:[5],periodText:'第5节'}, {...fixture.data.courses[0],name:'虚构周末课程',weekday:6}, {...fixture.data.courses[0],name:'虚构待排课程',periods:null,periodText:'待公布'});
for(const e of exams.exams)e.location=longest;
const day={complete:true,periods:Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{complete:true,rooms:[{name:longest,id:'fictional-room'}],checkedAt:'2026-10-25T23:50:00Z'}])),completedAt:'2026-10-25T23:50:00Z'};
(async()=>{const browser=await chromium.launch({channel:'msedge',headless:true}),reports=[],errors=[];try{
for(const width of [360,390])for(const style of ['warm','mono'])for(const appearance of ['dark','light'])for(const glass of ['clear','frosted']){
 const ctx=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});
 await ctx.addInitScript(p=>localStorage.setItem('cev-appearance-v1',JSON.stringify(p)),{style,appearance,glass});
 await ctx.route('**/api/**',async r=>{const op=new URL(r.request().url()).pathname.split('/').at(-1);const value=op==='config'?{...fixture.config,account:'2026000000',name:'虚构同学'}:op==='timetable'?fixture.data:op==='exams'?exams:op==='day'?day:{};await r.fulfill({contentType:'application/json',body:JSON.stringify(value)});});
 const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.clock.install({time:new Date('2026-10-25T23:50:00Z')});await p.goto('http://127.0.0.1:3047/timetable');await p.locator('.tt-pager-current .x-c').first().waitFor();await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(100);
 const check=async(selector,owner)=>p.locator(selector).evaluateAll((elements,owner)=>elements.filter(el=>el.getClientRects().length&&el.getBoundingClientRect().width).map(el=>{
  const bounds=el.getBoundingClientRect(),clip=el.closest(owner).getBoundingClientRect(),range=document.createRange();range.selectNodeContents(el);const rects=[...range.getClientRects()].filter(r=>r.width&&r.height),s=getComputedStyle(el);
  return {text:el.textContent,ellipsis:s.textOverflow==='ellipsis',fits:bounds.width<=clip.width+.5&&rects.every(r=>r.left>=clip.left-.5&&r.right<=clip.right+.5&&r.top>=clip.top-.5&&r.bottom<=clip.bottom+.5),rects:rects.length};
 }),owner);
 const timetable=await check('.tt-pager-current .r .location-code','.x-c'),next=await check('.tt-next-location','#timetable-next'),weekend=await check('.tt-weekend .location-code','.x-wkd'),other=await check('.tt-extra .location-code','.x-wkd');
 assert.ok(timetable.length&&next.length&&weekend.length&&other.length);assert.ok(timetable.every(r=>r.text==='A1203'&&!r.ellipsis&&r.fits&&r.rects===1),JSON.stringify({width,style,appearance,glass,timetable}));assert.ok(next.every(r=>!r.ellipsis&&r.fits),JSON.stringify({width,next}));assert.ok(weekend.every(r=>!r.ellipsis&&r.fits));assert.ok(other.every(r=>!r.ellipsis&&r.fits));
 if(width===390&&style==='warm'&&appearance==='light'&&glass==='clear'){fs.mkdirSync('.local/artifacts/hark2-fix',{recursive:true});await p.screenshot({path:'.local/artifacts/hark2-fix/places-browser-390.jpg',quality:75});}
 await p.locator('#tab-exams').click();await p.locator('.exam-row-card').first().waitFor();const exam=await check('.exam-row-copy .location-code','.exam-row-card');assert.ok(exam.length&&exam.every(r=>!r.ellipsis&&r.fits&&r.rects===1),JSON.stringify({width,exam}));
 await p.locator('#tab-classrooms').click();await p.locator('.mobile-room-head-page .location-code').first().waitFor();const rooms=await check('.mobile-room-head-page .location-code','.x-dh');assert.ok(rooms.length&&rooms.every(r=>!r.ellipsis&&r.fits&&r.rects===1),JSON.stringify({width,rooms}));
 reports.push({width,style,appearance,glass,timetableRooms:timetable.length,nextPlaces:next.length,weekendRooms:weekend.length,otherArrangements:other.length,examRooms:exam.length,roomHeaders:rooms.length,passed:true});await ctx.close();
}
assert.deepEqual(errors,[]);fs.writeFileSync('docs/hark2-fix/location-checks.json',JSON.stringify({sample:longest,reports,errors},null,2));console.log('Location geometry: '+reports.length+' combinations passed; no ellipsis, clipping, or split room codes.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
