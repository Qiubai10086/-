const assert=require('node:assert/strict');
const {mkdirSync}=require('node:fs');
const {join}=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

const origin=process.env.U26_PREVIEW||'http://127.0.0.1:3069';
const out=process.env.U26_OUT||'.local/artifacts/u26';
mkdirSync(out,{recursive:true});
const details='.is-anchored-course .tt-course-sheet';
const lesson='.tt-pager-current [data-live-lesson="1:1:2"]';
const cases=[
  {name:'exam',path:'/exams?exams=u24',source:'.exam-next-card',panel:details},
  {name:'room',path:'/classrooms?buildings=1',source:'.room-window.room-free',panel:details},
  {name:'week',path:'/timetable?lesson=u25',source:'#week-picker',panel:'.week-popup'},
  {name:'date',path:'/classrooms?buildings=1',source:'[data-room-calendar]',desktop:'#desktop-room-calendar',panel:'.room-date-sheet'}
];
const rect=node=>node.evaluate(el=>{
  const {x,y,width,height}=el.getBoundingClientRect();
  return [x,y,width,height];
});
const closeEnough=(actual,expected)=>actual.forEach((value,i)=>assert.ok(Math.abs(value-expected[i])<1,`${actual} vs ${expected}`));
const tick=page=>page.waitForTimeout(430);

async function openPage(browser,width,path){
  const page=await browser.newPage({viewport:{width,height:844},colorScheme:'light'});
  page.setDefaultTimeout(8000);
  const faults=[];page.on('pageerror',error=>faults.push(error.message));
  await page.goto(origin+path+'&theme=light');
  return {page,faults};
}

async function freeze(page,selector){
  await page.evaluate(selector=>{
    const animate=Element.prototype.animate;
    Element.prototype.animate=function(...args){
      const animation=animate.apply(this,args);
      if(this.closest(selector)){animation.pause();animation.currentTime=0;animation.play=()=>{};}
      return animation;
    };
  },selector);
}

async function seek(panel,time){
  return panel.evaluate((node,time)=>{
    for(const animation of node.getAnimations({subtree:true}))animation.currentTime=time;
    const style=getComputedStyle(node),{x,y,width,height}=node.getBoundingClientRect();
    const boxScaleX=width/node.offsetWidth,boxScaleY=height/node.offsetHeight;
    const insets=style.clipPath.split(' round ')[0].match(/-?[\d.]+(?=px)/g)?.map(Number)||[0];
    const [top,right=top,bottom=top,left=right]=insets;
    return {rect:[x+left*boxScaleX,y+top*boxScaleY,width-(right+left)*boxScaleX,height-(top+bottom)*boxScaleY],
      content:Number(getComputedStyle(node.firstElementChild).opacity),
      skin:node.querySelector('.tt-origin-skin')?Number(getComputedStyle(node.querySelector('.tt-origin-skin')).opacity):null,
      blur:style.backdropFilter,shadow:style.boxShadow,radius:style.borderTopLeftRadius,
      transitions:node.getAnimations({subtree:true}).map(animation=>({duration:animation.effect.getTiming().duration,keys:Object.keys(animation.effect.getKeyframes()[0])}))};
  },time);
}

async function screenshotFrames(browser,{name,path,source,desktop,panel:selector},width){
  const {page,faults}=await openPage(browser,width,path);
  const anchor=page.locator(width>=900&&desktop?desktop:source).filter({visible:true}).first();
  await anchor.scrollIntoViewIfNeeded();
  await page.waitForTimeout(120);
  const start=await rect(anchor),panel=page.locator(selector);
  await freeze(page,selector);
  await anchor.click();
  await panel.waitFor();
  closeEnough((await seek(panel,0)).rect,start);
  if(width<900){
    for(const time of [0,180,360]){
      const frame=await seek(panel,time);
      assert.equal(frame.blur,'none');assert.equal(frame.radius,'22px');
      assert.ok(frame.transitions.some(animation=>animation.duration===360&&animation.keys.includes('clipPath')));
      if(time===0){
        closeEnough(frame.rect,start);
        assert.equal(frame.content,0);
        if(selector===details)assert.equal(frame.skin,1);
      }
      if(time===180&&selector===details)assert.equal(frame.skin,0);
      await page.screenshot({path:join(out,`${name}-360-open-${time}ms.png`)});
    }
    await page.keyboard.press('Escape');
    const closing=await seek(panel,120);
    assert.equal(closing.content,0);
    assert.ok(closing.transitions.some(animation=>animation.duration===240&&animation.keys.includes('clipPath')));
    await page.screenshot({path:join(out,`${name}-360-close-120ms.png`)});
    const returned=await seek(panel,240);
    closeEnough(returned.rect,start);
    if(selector===details)assert.equal(returned.skin,1);
  }else{
    await panel.evaluate(node=>node.getAnimations({subtree:true}).forEach(animation=>animation.finish()));
    await tick(page);
    const shown=await seek(panel,360);
    if(selector===details)assert.ok(Math.abs(shown.rect[2]-360)<1);
    else assert.ok(shown.rect[0]>=0&&shown.rect[0]+shown.rect[2]<=1280);
    await page.screenshot({path:join(out,`${name}-1280-open.png`)});
  }
  assert.deepEqual(faults,[]);
  await page.close();
}

async function checkEntries(browser){
  const {page,faults}=await openPage(browser,360,'/timetable?lesson=u25');
  await page.locator(lesson).waitFor();
  await page.locator('#timetable-next').click();
  await page.locator(details).waitFor();
  await page.keyboard.press('Escape');
  await page.locator(details).waitFor({state:'hidden'});
  await page.locator('#week-picker').click();
  const weeks=page.locator('.week-popup'),selected=weeks.locator('[aria-checked=true]');
  assert.equal(await selected.getAttribute('data-pick-week'),'8');
  assert.match(await selected.innerText(),/✓/);
  const geometry=await selected.evaluate(row=>{
    const list=row.parentElement.getBoundingClientRect(),item=row.getBoundingClientRect();
    return {height:item.height,h:list.height,visible:item.top>=list.top&&item.bottom<=list.bottom};
  });
  assert.ok(geometry.height===44&&geometry.h<844*.6&&geometry.visible);
  await page.keyboard.press('ArrowDown');
  assert.equal(await weeks.locator(':focus').getAttribute('data-pick-week'),'9');
  await page.keyboard.press('Enter');
  await page.locator('.tt-pager-current[data-pager-week="9"]').waitFor();
  await page.locator('#tab-exams').click();
  await page.locator('.exam-months .exam-row-card, #exam-months .exam-row-card').first().click();
  await page.locator(details).waitFor();
  await page.keyboard.press('Escape');
  await page.locator(details).waitFor({state:'hidden'});
  await page.locator('#tab-classrooms').click();
  await tick(page);
  await page.locator('.mobile-all-rooms').click();
  const roomList=page.locator('.room-list-sheet');
  await roomList.locator('.room-building-chips').waitFor();
  await tick(page);
  assert.ok(await roomList.locator('[data-select-room]').count()>4);
  await roomList.locator('[data-select-room]').first().click();
  await roomList.waitFor({state:'hidden'});
  const calendar=page.locator('[data-room-calendar]');
  await calendar.scrollIntoViewIfNeeded();await page.waitForTimeout(120);await calendar.click();
  const date=page.locator('.room-date-sheet');
  await date.locator('input').fill('2026-10-28');
  await date.getByRole('button',{name:'确认'}).click();
  await date.waitFor({state:'hidden'});
  assert.equal(await page.locator('#date').inputValue(),'2026-10-28');
  await page.locator('#account-toggle').click();
  const drawer=page.locator('.account-drawer');
  assert.ok((await seek(drawer,180)).transitions.some(animation=>animation.duration===360&&animation.keys.includes('transform')));
  await page.keyboard.press('Escape');
  await drawer.waitFor({state:'hidden'});
  assert.deepEqual(faults,[]);
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    for(const entry of cases)for(const width of [360,1280])await screenshotFrames(browser,entry,width);
    await checkEntries(browser);
    console.log('U26 Edge interaction checks passed; 20 screenshots saved.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
