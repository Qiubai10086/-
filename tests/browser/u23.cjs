const assert=require('node:assert/strict');
const {mkdirSync}=require('node:fs');
const {join}=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

const url=new URL('/classrooms?buildings=demo',process.env.U23_PREVIEW||'http://127.0.0.1:3062');
const out=process.env.U23_OUT||'.local/artifacts/u23-v2/preview';
mkdirSync(out,{recursive:true});

async function openPage(browser,{width=360,theme='light',reducedMotion='no-preference',perf}={}){
  const context=await browser.newContext({viewport:{width,height:844},colorScheme:theme,reducedMotion});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.stack));
  const preview=new URL(url);preview.searchParams.set('theme',theme);
  if(perf)preview.searchParams.set('perf',perf);
  await page.goto(preview.href);
  const trigger=page.locator(width<900?'#mobile-building-picker':'#desktop-building-picker');
  await trigger.waitFor();
  await page.waitForFunction(id=>!document.getElementById(id).disabled,await trigger.getAttribute('id'));
  await page.locator('.room-window').first().waitFor({state:'attached'});
  const panel=page.locator('#'+await trigger.getAttribute('aria-controls'));
  assert.equal(await page.locator('#building').isVisible(),false);
  return {page,context,trigger,panel,errors};
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    const {page,context,trigger,panel,errors}=await openPage(browser);
    await trigger.focus();await page.keyboard.press('ArrowDown');
    await panel.waitFor();await page.waitForFunction(()=>!document.getElementById('mobile-building-picker-menu').style.willChange);
    const rows=panel.getByRole('menuitemradio');
    assert.deepEqual(await rows.locator('span:first-child').allTextContents(),['知行楼','思源楼','通方楼','实验教学楼']);
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.building),'sample');
    const metrics=await panel.evaluate(element=>{
      const style=getComputedStyle(element);
      return {row:element.querySelector('button').getBoundingClientRect().height,background:style.backgroundColor,blur:style.backdropFilter};
    });
    assert.equal(metrics.row,44);assert.equal(metrics.blur,'none');
    assert.doesNotMatch(metrics.background,/(^rgba\(|\/)/);
    await page.evaluate(()=>{window.u23Changes=0;document.querySelector('#building').addEventListener('change',()=>window.u23Changes++);});
    await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
    await panel.waitFor({state:'hidden'});
    assert.equal(await page.locator('#building').inputValue(),'siyuan');
    assert.equal(await page.evaluate(()=>window.u23Changes),1);
    assert.match(await trigger.innerText(),/思源楼/);
    await trigger.click();await page.waitForFunction(()=>!document.getElementById('mobile-building-picker-menu').style.willChange);
    await page.keyboard.press('Escape');await panel.waitFor({state:'hidden'});
    await trigger.click();await page.mouse.click(350,400);await panel.waitFor({state:'hidden'});
    await page.locator('.mobile-all-rooms').click();await page.locator('.room-list-sheet').waitFor();
    assert.deepEqual(errors,[]);await context.close();

    const desktop=await openPage(browser,{width:1280,reducedMotion:'reduce'});
    await desktop.trigger.click();
    const keys=await desktop.panel.evaluate(el=>el.getAnimations()[0].effect.getKeyframes().map(frame=>Object.keys(frame)));
    assert.ok(keys.every(frame=>frame.includes('opacity')&&!frame.includes('transform')&&!frame.includes('clipPath')));
    await desktop.page.keyboard.press('Escape');await desktop.panel.waitFor({state:'hidden'});
    assert.deepEqual(desktop.errors,[]);await desktop.context.close();

    const scale=await openPage(browser,{perf:'origin-scale'});
    await scale.trigger.click();
    const counterScale=await scale.panel.evaluate(el=>el.querySelector('.origin-pop-items').getAnimations().some(animation=>
      animation.effect.getKeyframes().some(frame=>frame.transform?.startsWith('scale('))));
    assert.ok(counterScale);
    await scale.page.keyboard.press('Escape');await scale.panel.waitFor({state:'hidden'});
    assert.deepEqual(scale.errors,[]);await scale.context.close();

    const light=await openPage(browser);
    await light.page.evaluate(()=>{
      const animate=Element.prototype.animate;
      Element.prototype.animate=function(...args){
        const animation=animate.apply(this,args);
        if(this.closest('#mobile-building-picker-menu'))animation.pause();
        return animation;
      };
    });
    await light.trigger.click();
    for(const frame of [0,90,180,360]){
      const pose=await light.panel.evaluate((el,frame)=>{
        for(const animation of el.getAnimations({subtree:true}))animation.currentTime=frame;
        const style=getComputedStyle(el),box=el.getBoundingClientRect();
        const trigger=document.querySelector('#mobile-building-picker'),anchor=trigger.getBoundingClientRect();
        const values=style.clipPath.split('round')[0].match(/-?[\d.]+(?=px)/g)?.map(Number)||[];
        const [top,right,bottom,left]=values;
        return {opacity:style.opacity,triggerOpacity:getComputedStyle(trigger).opacity,transform:style.transform,
          label:getComputedStyle(el.querySelector('.origin-pop-label')).opacity,items:getComputedStyle(el.querySelector('.origin-pop-items')).opacity,
          startError:Math.max(Math.abs(box.left+left-anchor.left),Math.abs(box.top+top-anchor.top),Math.abs(box.right-right-anchor.right),Math.abs(box.bottom-bottom-anchor.bottom))};
      },frame);
      assert.equal(pose.opacity,'1');assert.equal(pose.triggerOpacity,'0');assert.equal(pose.transform,'none');
      if(frame===0){assert.ok(pose.startError<.05,JSON.stringify(pose));assert.equal(pose.label,'1');assert.equal(pose.items,'0');}
      if(frame===90){assert.equal(pose.label,'0');assert.equal(pose.items,'0');}
      if(frame===180)assert.ok(Number(pose.items)>0&&Number(pose.items)<1);
      if(frame===360)assert.equal(pose.items,'1');
      await light.page.screenshot({path:join(out,`light-open-${frame}ms.png`)});
    }
    assert.deepEqual(light.errors,[]);await light.context.close();
    const dark=await openPage(browser,{theme:'dark'});
    await dark.trigger.click();await dark.page.waitForFunction(()=>!document.getElementById('mobile-building-picker-menu').style.willChange);
    await dark.page.screenshot({path:join(out,'dark-open.png')});
    assert.deepEqual(dark.errors,[]);await dark.context.close();
    console.log('U23 browser checks passed; five screenshots saved.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
