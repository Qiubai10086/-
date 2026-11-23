const assert=require('node:assert/strict');
const {mkdirSync}=require('node:fs');
const {join}=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

const origin=process.env.U24_PREVIEW||'http://127.0.0.1:3066';
const out=process.env.U24_OUT||'.local/artifacts/u24/frames';
mkdirSync(out,{recursive:true});

async function openPage(browser,width=360,theme='light',reducedMotion='no-preference'){
  const page=await browser.newPage({viewport:{width,height:844},colorScheme:theme,reducedMotion});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.stack));
  await page.goto(`${origin}/exams?exams=u24&theme=${theme}`);
  await page.locator('.exam-next-card[data-exam-detail]').waitFor();
  const result={page,errors,card:page.locator('#exam-week-card'),week:n=>page.locator(`[data-exam-week="${n}"]`)};
  await result.week(8).waitFor();
  return result;
}

const near=(a,b)=>assert.ok(Math.abs(a-b)<.06,`${a} != ${b}`);
const rect=element=>element.evaluate(el=>{
  const {x,y,width,height}=el.getBoundingClientRect();
  return [x,y,width,height];
});
const originalContent=card=>card.locator('.origin-pop-items:not(.origin-pop-outgoing)');
const pageLayout=page=>page.evaluate(()=>['exam-distribution-section','exam-distribution','exam-next','exam-months'].map(id=>{
  const {x,y,width,height}=document.getElementById(id).getBoundingClientRect();
  return [x,y,width,height];
}));
async function settle(card){await card.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{}))));}

async function freeze(page){
  await page.evaluate(()=>{
    const nativeAnimate=Element.prototype.animate;
    Element.prototype.animate=function(...args){
      const animation=nativeAnimate.apply(this,args);
      if(this.closest('#exam-week-card'))animation.pause();
      return animation;
    };
  });
}
async function phase(card,time){
  return card.evaluate((el,time)=>{
    const animations=el.getAnimations({subtree:true});
    for(const animation of animations)animation.currentTime=time;
    const style=getComputedStyle(el),r=el.getBoundingClientRect();
    const values=style.clipPath.split('round')[0].match(/-?[\d.]+(?=px)/g)?.map(Number)||[0];
    const [top,right=top,bottom=top,left=right]=values;
    const incoming=el.firstElementChild,outgoing=el.querySelector('.origin-pop-outgoing');
    return {bounds:[r.x,r.y,r.width,r.height],clip:[r.x+left,r.y+top,r.width-left-right,r.height-top-bottom],
      incoming:Number(getComputedStyle(incoming).opacity),outgoing:outgoing?Number(getComputedStyle(outgoing).opacity):null,
      blur:style.backdropFilter,opaque:style.backgroundColor,outline:style.borderTopColor,shadow:style.boxShadow,
      properties:animations.map(a=>a.effect.getKeyframes().map(frame=>Object.keys(frame)))};
  },time);
}

async function checkFrames(browser){
  const {page,card,week,errors}=await openPage(browser);
  await page.waitForFunction(()=>!document.querySelector('[data-odo-moving]'));
  await freeze(page);
  const base=await pageLayout(page);
  const snap=async(name,time)=>{
    const pose=await phase(card,time);
    assert.deepEqual(await pageLayout(page),base);
    if(name==='open'&&time===360||name==='move'&&time===240){
      await card.evaluate(async el=>{
        const animations=el.getAnimations({subtree:true});
        for(const animation of animations)animation.finish();
        await Promise.all(animations.map(a=>a.finished));
      });
    }
    await page.screenshot({path:join(out,`light-${name}-${time}ms.png`)});
    return pose;
  };
  const source=await rect(week(8).locator('.exam-week'));
  await week(8).click();
  const start=await snap('open',0);
  start.clip.forEach((v,i)=>near(v,source[i]));assert.equal(start.incoming,0);
  assert.equal(start.blur,'none');assert.doesNotMatch(start.opaque,/(rgba|\/)/);
  assert.equal(start.outline,'rgba(0, 0, 0, 0.06)');
  assert.equal(start.shadow,'rgba(0, 0, 0, 0.14) 0px 8px 28px 0px, rgba(0, 0, 0, 0.08) 0px 1px 3px 0px');
  const waiting=await snap('open',90);assert.equal(waiting.incoming,0);
  const faded=await snap('open',180);assert.ok(faded.incoming>0&&faded.incoming<1);
  const end=await snap('open',360);assert.equal(end.incoming,1);
  assert.ok(end.bounds[1]+end.bounds[3] < (await rect(week(8)))[1]);
  await week(9).click();
  const slideStart=await snap('move',0);
  near(slideStart.bounds[0],end.bounds[0]);near(slideStart.bounds[1],end.bounds[1]);
  near(slideStart.clip[1]+slideStart.clip[3],end.clip[1]+end.clip[3]);
  assert.equal(slideStart.incoming,0);assert.equal(slideStart.outgoing,1);
  const overlaps=await card.evaluate(el=>{
    const animations=el.getAnimations({subtree:true}),incoming=el.firstElementChild,outgoing=el.querySelector('.origin-pop-outgoing');
    const failures=[];
    for(let ms=0;ms<=240;ms++){
      for(const animation of animations)animation.currentTime=ms;
      const next=Number(getComputedStyle(incoming).opacity),old=Number(getComputedStyle(outgoing).opacity);
      if((ms<=90&&next>0)||(ms>=90&&old>0))failures.push({ms,old,next});
    }
    return failures;
  });
  assert.deepEqual(overlaps,[]);
  const sliding=await snap('move',120);
  assert.ok(sliding.clip[1]+sliding.clip[3] < (await rect(week(9)))[1]);
  assert.ok(sliding.incoming>0&&sliding.incoming<1);assert.equal(sliding.outgoing,0);
  const slideEnd=await snap('move',240);
  assert.ok(slideEnd.bounds[0] > slideStart.bounds[0]);
  assert.equal(slideEnd.incoming,1);assert.equal(slideEnd.outgoing,0);
  await week(9).click();
  await snap('close',0);await snap('close',120);
  const closed=await snap('close',240);
  const target=await rect(week(9).locator('.exam-week'));
  closed.clip.forEach((v,i)=>near(v,target[i]));
  assert.deepEqual(errors,[]);
  await page.close();

  const dark=await openPage(browser,360,'dark');
  await dark.page.waitForFunction(()=>!document.querySelector('[data-odo-moving]'));
  await dark.week(8).click();await settle(dark.card);
  assert.equal(await dark.card.evaluate(el=>getComputedStyle(el).borderTopColor),'rgba(255, 255, 255, 0.08)');
  await dark.page.screenshot({path:join(out,'dark-open.png')});
  assert.deepEqual(dark.errors,[]);await dark.page.close();
}

async function checkInteraction(browser){
  for(const width of [360,1280]){
    const {page,errors,card,week}=await openPage(browser,width);
    const before=await pageLayout(page);
    await week(8).focus();await page.keyboard.press('Enter');await settle(card);
    assert.equal(await originalContent(card).locator('h4').textContent(),'第 8 周 · 本周 · 10月26日–11月1日');
    assert.equal(await week(8).getAttribute('aria-expanded'),'true');
    await week(9).click();await settle(card);
    assert.match(await originalContent(card).locator('h4').textContent(),/第 9 周/);
    assert.equal(await page.locator('[data-exam-week][aria-pressed=true]').count(),1);
    assert.equal(await week(8).getAttribute('aria-current'),'true');
    assert.equal(await week(8).getAttribute('aria-expanded'),'false');
    assert.deepEqual(await pageLayout(page),before);
    await card.getByRole('button',{name:/工程测量/}).click();
    const details=page.locator('.tt-panel-host[open]');
    await details.getByRole('heading',{name:'工程测量',exact:true}).waitFor();
    await details.getByRole('button',{name:'关闭考试详情',exact:true}).click();
    await details.waitFor({state:'hidden'});
    await page.keyboard.press('Escape');
    await card.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.examWeek),'9');
    await week(8).click();await settle(card);
    await page.mouse.click(1,1);await card.waitFor({state:'hidden'});
    await week(8).click();await settle(card);
    assert.equal(await page.evaluate(async()=> (await import('/origin-pop.mjs')).closeOriginPop()),true);
    await card.waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);await page.close();
  }
  const reduced=await openPage(browser,360,'light','reduce');
  await freeze(reduced.page);
  await reduced.week(8).click();
  const pose=await phase(reduced.card,180);
  const frames=pose.properties.flat(2);
  assert.ok(frames.includes('opacity')&&!frames.includes('clipPath')&&!frames.includes('transform'));
  await reduced.week(9).click();
  const moved=await phase(reduced.card,120);
  assert.ok(!moved.properties.flat(2).includes('transform'));
  assert.ok(moved.incoming>0&&moved.incoming<1);assert.equal(moved.outgoing,0);
  assert.deepEqual(reduced.errors,[]);await reduced.page.close();

  const rapid=await openPage(browser);
  await rapid.week(8).click();await settle(rapid.card);
  await freeze(rapid.page);
  await rapid.week(9).click();await phase(rapid.card,45);
  await rapid.week(10).click();
  const interrupted=await phase(rapid.card,0);
  assert.ok(interrupted.outgoing>0);assert.equal(interrupted.incoming,0);
  assert.match(await rapid.card.locator('.origin-pop-outgoing h4').textContent(),/第 8 周/);
  assert.deepEqual(rapid.errors,[]);await rapid.page.close();

  const below=await openPage(browser);
  await below.week(9).evaluate(el=>window.scrollBy({top:el.getBoundingClientRect().top-115,behavior:'instant'}));
  await below.page.waitForFunction(()=>document.querySelector('[data-exam-week="9"]').getBoundingClientRect().top<130);
  await below.week(9).evaluate(el=>el.click());await settle(below.card);
  const cell=await rect(below.week(9));
  assert.ok((await rect(below.card))[1]>=cell[1]+cell[3]);
  assert.deepEqual(below.errors,[]);await below.page.close();

  const wrapper=await browser.newPage({viewport:{width:1450,height:1000}});
  await wrapper.goto(origin+'/u24');
  const frame=wrapper.frameLocator('iframe');
  await frame.locator('.exam-next-card[data-exam-detail]').waitFor();
  assert.equal(await frame.locator('body').evaluate(()=>innerWidth),360);
  await wrapper.getByRole('button',{name:'电脑 1280px'}).click();
  await frame.locator('body').evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
  assert.equal(await frame.locator('body').evaluate(()=>innerWidth),1280);
  await wrapper.getByRole('button',{name:'深色',exact:true}).click();
  await frame.locator('html[data-theme=dark]').waitFor();
  await wrapper.close();
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{await checkFrames(browser);await checkInteraction(browser);console.log('U24 browser checks passed; 11 frames saved.');}
  finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
