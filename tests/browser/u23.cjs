const assert=require('node:assert/strict');
const {mkdirSync}=require('node:fs');
const {join}=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

const url=new URL('/classrooms?buildings=demo',process.env.U23_PREVIEW||'http://127.0.0.1:3062');
const out=process.env.U23_OUT||'.local/artifacts/u23/preview';
mkdirSync(out,{recursive:true});

async function openPage(browser,{width=360,theme='light',reducedMotion='no-preference'}={}){
  const context=await browser.newContext({viewport:{width,height:844},colorScheme:theme,reducedMotion});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.stack));
  const preview=new URL(url);preview.searchParams.set('theme',theme);
  await page.goto(preview.href);
  const trigger=page.locator(width<900?'#mobile-building-picker':'#desktop-building-picker');
  await trigger.waitFor();
  await page.waitForFunction(id=>!document.getElementById(id).disabled,await trigger.getAttribute('id'));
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
      const style=getComputedStyle(element),box=element.getBoundingClientRect(),trigger=document.querySelector('#mobile-building-picker').getBoundingClientRect();
      const [x,y]=style.transformOrigin.split(' ').map(parseFloat);
      return {row:element.querySelector('button').getBoundingClientRect().height,background:style.backgroundColor,blur:style.backdropFilter,
        dx:Math.abs(box.left+x-trigger.left-trigger.width/2),dy:Math.abs(box.top+y-trigger.top-trigger.height/2)};
    });
    assert.equal(metrics.row,44);assert.equal(metrics.blur,'none');
    assert.doesNotMatch(metrics.background,/(^rgba\(|\/)/);
    assert.ok(metrics.dx<.05&&metrics.dy<.05,JSON.stringify(metrics));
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
    assert.ok(keys.every(frame=>!frame.includes('transform')));
    await desktop.page.keyboard.press('Escape');await desktop.panel.waitFor({state:'hidden'});
    assert.deepEqual(desktop.errors,[]);await desktop.context.close();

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
    for(const frame of [25,75,140,280]){
      await light.panel.evaluate((el,frame)=>{for(const animation of el.getAnimations({subtree:true}))animation.currentTime=frame;},frame);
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
