const assert=require('node:assert/strict');
const {mkdirSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PNG}=require(process.env.PNG_MODULE||'pngjs');

const origin=process.env.U27_PREVIEW||'http://127.0.0.1:3069';
const out=process.env.U27_OUT||'.local/artifacts/u27-supplement';
const report={frames:{},contrast:{}};
const room='.mobile-room-page[data-mobile-room-page="1"] .room-free';
const header='.mobile-room-head-page[data-mobile-head-page="1"] button[data-room-detail]';
const course='.tt-pager-current .x-c[data-course]';
const list='.u27-inline-list';
const sheet='.u27-legacy-detail';
mkdirSync(out,{recursive:true});

async function pageFor(browser,view,style,theme='light',scale=1){
  const page=await browser.newPage({viewport:{width:360,height:844},deviceScaleFactor:scale});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`${origin}/${view}?u27=1&buildings=1&exams=u24&view=${view}&style=${style}&theme=${theme}`);
  await page.locator('#'+view+'-panel').waitFor();
  assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
  assert.equal(await page.locator('html').getAttribute('data-style'),style);
  await page.waitForFunction(()=>Array.from(document.styleSheets).some(css=>css.href?.endsWith('/u27-preview.css')));
  await page.evaluate(()=>document.fonts.ready);
  if(view==='classrooms')await page.waitForFunction(()=>document.querySelector('.room-free')&&
    document.querySelector('#mobile-room-stamp').textContent.includes('更新于')&&!document.querySelector('#mobile-room-stamp').textContent.includes('正在更新'));
  return {page,errors};
}

async function tap(page,selector){
  const node=page.locator(selector).first();
  await node.scrollIntoViewIfNeeded();
  await node.click();
}

async function capture(page,trigger,target,key,duration){
  await page.evaluate(()=>{
    const animate=Element.prototype.animate;
    Element.prototype.animate=function(...args){
      const motion=animate.apply(this,args);
      if(this.matches('.u27-inline-list,.u27-sheet,.u27-dimmer')){
        motion.pause();motion.currentTime=0;
        motion.play=()=>{};
      }
      return motion;
    };
  });
  await tap(page,trigger);
  const locator=page.locator(target),shots=[],data=[];
  for(const time of [0,duration/2,duration]){
    data.push(await locator.evaluate((node,time)=>{
      const motions=(node.closest('dialog')||node).getAnimations({subtree:true});
      for(const motion of motions)motion.currentTime=time;
      const css=getComputedStyle(node);
      return {time,height:node.offsetHeight,transform:css.transform,opacity:Number(css.opacity),blur:css.backdropFilter,
        motions:motions.map(({effect})=>({duration:effect.getTiming().duration,
          properties:Object.keys(effect.getKeyframes()[0]).filter(key=>!['offset','computedOffset','easing','composite'].includes(key))}))};
    },time));
    shots.push(await page.screenshot());
  }
  assert.ok(data[0].motions.length);
  assert.notEqual(data[0].transform,data[2].transform);
  assert.ok(data.every(frame=>frame.height===data[0].height&&frame.blur==='none'&&
    frame.motions.every(motion=>motion.duration===duration&&motion.properties.every(property=>['transform','opacity'].includes(property)))));
  report.frames[key]=data;
  const images=shots.map(data=>PNG.sync.read(data)),{width,height}=images[0],gap=10;
  const board=new PNG({width:width*3+gap*2,height});
  board.data.fill(255);
  images.forEach((image,index)=>PNG.bitblt(image,board,0,0,width,height,index*(width+gap),0));
  writeFileSync(join(out,key+'-frames.png'),PNG.sync.write(board));
  writeFileSync(join(out,key+'.png'),shots[2]);
}

async function contrast(page){
  return page.locator(list).evaluate(panel=>{
    const color=(node,property,pseudo)=>getComputedStyle(node,pseudo)[property];
    const luminance=value=>value.match(/[\d.]+/g).slice(0,3).map(Number).map(c=>{
      const s=c/255;
      return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;
    }).reduce((total,v,i)=>total+[.2126,.7152,.0722][i]*v,0);
    const ratio=(a,b)=>{
      const [low,high]=[luminance(a),luminance(b)].sort((a,b)=>a-b);
      return (high+.05)/(low+.05);
    };
    const cells=[...panel.querySelectorAll('.mobile-room-mini-cell')];
    const boundary=cells.map(node=>{
      const row=node.closest('button');
      const plate=color(panel,'backgroundColor'),fill=color(node,'backgroundColor'),edge=color(node,'borderTopColor');
      const surrounding=row.getAttribute('aria-current')==='true'?color(row,'backgroundColor'):plate;
      return Math.min(ratio(edge,surrounding),...(fill===edge?[]:[ratio(edge,fill)]));
    });
    const free=panel.querySelector('.is-free.mobile-room-mini-cell');
    const busy=panel.querySelector('.is-unavailable.mobile-room-mini-cell');
    const selected=panel.querySelector('[aria-current=true] .mobile-room-list-label');
    return {cells:cells.length,minimum:Math.min(...boundary),freeVsBusy:ratio(color(free,'backgroundColor'),color(busy,'backgroundColor')),
      favorite:color(panel.querySelector('.is-favorite'),'content','::before'),selected:color(selected,'content','::after')};
  });
}

async function collect(browser,style){
  const roomList=await pageFor(browser,'classrooms',style);
  await capture(roomList.page,'.mobile-all-rooms',list,style+'-classroom-list',200);
  const details=await roomList.page.locator(list).evaluate(panel=>({
    below:panel.parentElement.previousElementSibling.matches('.mobile-room-title'),
    grid:[...panel.querySelectorAll('.mobile-room-mini')].map(row=>row.querySelectorAll('.mobile-room-mini-cell').length)
  }));
  assert.ok(details.below&&details.grid.length&&details.grid.every(count=>count===12));
  assert.deepEqual(roomList.errors,[]);
  await roomList.page.close();

  const roomDetails=await pageFor(browser,'classrooms',style);
  const {page}=roomDetails;
  await tap(page,room);
  await page.locator(sheet+' .tt-course-section').waitFor({state:'attached'});
  await page.waitForTimeout(410);
  assert.equal(await page.locator('.u27-bubble').count(),0);
  await page.screenshot({path:join(out,style+'-classroom-detail.png')});
  await page.keyboard.press('Escape');
  await page.locator(sheet).waitFor({state:'detached'});
  await tap(page,header);
  assert.match(await page.locator(sheet).textContent(),/全天空闲/);
  assert.deepEqual(roomDetails.errors,[]);
  await page.close();

  const timetable=await pageFor(browser,'timetable',style);
  await capture(timetable.page,course,sheet,style+'-course-detail',300);
  assert.match(await timetable.page.locator(sheet).textContent(),/周次.*地点/s);
  assert.equal(await timetable.page.locator('.u27-bubble').count(),0);
  assert.deepEqual(timetable.errors,[]);
  await timetable.page.close();
}

async function interactions(browser){
  const {page}=await pageFor(browser,'timetable','warm');
  await tap(page,course);
  await page.waitForTimeout(420);
  const handle=page.locator('.u27-handle');
  const {x,y,width}=await handle.boundingBox();
  await page.mouse.move(x+width/2,y+13);
  await page.mouse.down();
  await page.mouse.move(x+width/2,y+173,{steps:12});
  await page.mouse.up();
  await page.locator(sheet).waitFor({state:'detached'});
  await page.close();
  for(const theme of ['light','dark']){
    const {page}=await pageFor(browser,'classrooms','mono',theme,2);
    await tap(page,'.mobile-all-rooms');
    await page.waitForTimeout(250);
    const row=page.locator(list+' [data-select-room]').first();
    const code=await row.getAttribute('data-select-room');
    await row.click();
    await page.locator(list).waitFor({state:'detached'});
    await page.locator(`.u27-room-head[data-room-header="${code}"]`).waitFor();
    await tap(page,'.mobile-all-rooms');
    await page.waitForTimeout(250);
    report.contrast[theme]=await contrast(page);
    assert.ok(report.contrast[theme].minimum>=3&&report.contrast[theme].freeVsBusy>=3);
    assert.equal(report.contrast[theme].favorite,'"★"');
    assert.equal(report.contrast[theme].selected,'"✓"');
    if(theme==='light')await page.locator(list).screenshot({path:join(out,'mono-classroom-squares-2x.png')});
    await page.close();
  }
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    for(const style of ['warm','mono'])await collect(browser,style);
    await interactions(browser);
    writeFileSync(join(out,'measurements.json'),JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify({frameSets:Object.keys(report.frames).length,contrast:report.contrast}));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
