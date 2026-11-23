const assert=require('node:assert/strict');
const {mkdirSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PNG}=require(process.env.PNG_MODULE||'pngjs');

const origin=process.env.U25_PREVIEW||'http://127.0.0.1:3067';
const out=process.env.U25_OUT||'.local/artifacts/u25';
mkdirSync(out,{recursive:true});
const course='.tt-pager-current [data-live-lesson="1:1:2"]';
const panel='.is-anchored-course .tt-course-sheet';
const near=(actual,expected,tolerance=.08)=>assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} vs ${expected}`);
const shot=(page,file)=>page.screenshot({path:join(out,file+'.png')});
const delay=(page,ms)=>page.waitForTimeout(ms);
const errors=[];

async function setup(browser,width=360,theme='light',path='/timetable?lesson=u25',motion='no-preference',scale=1){
  const page=await browser.newPage({viewport:{width,height:844},colorScheme:theme,reducedMotion:motion,deviceScaleFactor:scale});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+path+(path.includes('?')?'&':'?')+'theme='+theme);
  return page;
}

async function frozenFrames(page){
  await page.evaluate(()=>{
    const nativeAnimate=Element.prototype.animate;
    Element.prototype.animate=function(...args){
      const animation=nativeAnimate.apply(this,args);
      if(this.closest('.is-anchored-course')){
        animation.pause();animation.currentTime=0;animation.play=()=>{};
      }
      return animation;
    };
  });
}

const box=target=>target.evaluate(node=>{
  const {x,y,width,height}=node.getBoundingClientRect();
  return {rect:[x,y,width,height],radius:parseFloat(getComputedStyle(node).borderRadius)};
});

async function phase(sheet,time){
  return sheet.evaluate((node,time)=>{
    for(const animation of node.parentElement.getAnimations({subtree:true}))animation.currentTime=time;
    const style=getComputedStyle(node),r=node.getBoundingClientRect();
    const [insets,radius]=style.clipPath.split(' round ');
    const values=insets.match(/-?[\d.]+(?=px)/g)?.map(Number)||[0];
    const [top,right=top,bottom=top,left=right]=values;
    return {
      rect:[r.x+left,r.y+top,r.width-right-left,r.height-top-bottom],
      radius:parseFloat(radius),
      opacity:Number(getComputedStyle(node.firstElementChild).opacity),
      blur:style.backdropFilter,
      opaque:style.backgroundColor,
      motion:node.getAnimations().map(animation=>({
        duration:animation.effect.getTiming().duration,
        easing:animation.effect.getTiming().easing,
        properties:Object.keys(animation.effect.getKeyframes()[0])
      }))
    };
  },time);
}

async function animationEvidence(browser,theme){
  const page=await setup(browser,360,theme),target=page.locator(course),sheet=page.locator(panel);
  await target.waitFor();
  await frozenFrames(page);
  const source=await box(target);
  await target.evaluate(node=>node.click());
  const start=await phase(sheet,0);
  start.rect.forEach((value,i)=>near(value,source.rect[i]));
  near(start.radius,source.radius);
  assert.equal(start.blur,'none');
  assert.match(start.opaque,/^rgb\(/);
  assert.equal(start.motion[0].duration,360);
  assert.equal(start.motion[0].easing,'cubic-bezier(0.2, 0.8, 0.2, 1)');
  assert.equal((await phase(sheet,144)).opacity,0);
  assert.ok((await phase(sheet,180)).opacity>0);
  const expanded=await phase(sheet,360);
  near(expanded.rect[0],0);
  near(expanded.rect[1],844*.68);
  near(expanded.rect[2],360);
  near(expanded.rect[3],844*.32);
  for(const time of theme==='light'?[0,90,180,360]:[180]){
    await phase(sheet,time);
    await shot(page,`a-${theme}-open-${time}ms`);
  }
  await phase(sheet,360);
  await sheet.locator('[data-close-panel]').evaluate(node=>node.click());
  for(const time of [0,120,240]){
    const frame=await phase(sheet,time);
    assert.equal(frame.motion[0].duration,240);
    if(time===240){
      frame.rect.forEach((value,i)=>near(value,source.rect[i]));
      near(frame.radius,source.radius);
    }
    if(theme==='light')await shot(page,`a-light-close-${time}ms`);
  }
  await page.close();
}

async function dismissal(browser){
  const mobile=await setup(browser),target=mobile.locator(course),sheet=mobile.locator(panel);
  assert.deepEqual(await target.evaluate(node=>{
    node.click();
    const start=document.querySelector('.is-anchored-course .tt-course-sheet').getAnimations()[0];
    return [start.playState,start.currentTime];
  }),['paused',0]);
  await delay(mobile,410);
  await mobile.mouse.click(10,160);
  await sheet.waitFor({state:'hidden'});
  await target.click();
  await delay(mobile,410);
  await frozenFrames(mobile);
  const handle=await sheet.locator('[data-detail-handle]').boundingBox();
  await mobile.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);
  await mobile.mouse.down();
  await mobile.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2+120,{steps:8});
  await mobile.mouse.up();
  const drag=await phase(sheet,100);
  assert.equal(drag.motion[0].duration,320);
  assert.ok(!drag.motion[0].properties.includes('clipPath'));
  await mobile.close();

  const desktop=await setup(browser,1280),block=desktop.locator(course),side=desktop.locator(panel);
  await frozenFrames(desktop);
  await block.waitFor();
  const source=await box(block);
  await block.evaluate(node=>node.click());
  (await phase(side,0)).rect.forEach((value,i)=>near(value,source.rect[i]));
  const dock=await phase(side,360);
  near(dock.rect[0],await side.evaluate(node=>node.parentElement.getBoundingClientRect().left));
  near(dock.rect[2],360);
  await desktop.keyboard.press('Escape');
  (await phase(side,240)).rect.forEach((value,i)=>near(value,source.rect[i]));
  await desktop.close();

  const detached=await setup(browser,1280),removed=detached.locator(course),visible=detached.locator(panel);
  await removed.click();
  await delay(detached,410);
  await frozenFrames(detached);
  await removed.evaluate(node=>node.remove());
  await detached.keyboard.press('Escape');
  const fallback=await phase(visible,100);
  assert.equal(fallback.motion[0].duration,240);
  assert.ok(!fallback.motion[0].properties.includes('clipPath'));
  assert.ok(fallback.rect[1]>24);
  await detached.close();

  const reduced=await setup(browser,360,'light','/timetable?lesson=u25','reduce');
  await frozenFrames(reduced);
  await reduced.locator(course).click();
  const staticSheet=reduced.locator(panel);
  const before=await phase(staticSheet,0),after=await phase(staticSheet,360);
  assert.deepEqual(after.rect,before.rect);
  assert.ok(!after.motion[0].properties.includes('clipPath'));
  assert.ok(!after.motion[0].properties.includes('transform'));
  await reduced.close();
}

const fill=target=>target.evaluate(node=>Number(node.style.getPropertyValue('--lesson-fill')));
async function setTime(page,value){
  await page.locator('#demo-time').evaluate((node,value)=>{
    node.value=String(value);node.dispatchEvent(new Event('input'));
  },value);
}

async function progressEvidence(browser){
  const page=await setup(browser,1330,'light','/u25');
  const frame=page.frameLocator('iframe'),target=frame.locator(course);
  await target.waitFor();
  const referenceText=await target.innerText();
  for(const theme of ['light','dark']){
    await page.locator(`button[data-theme="${theme}"]`).click();
    await frame.locator(`html[data-theme=${theme}]`).waitFor();
    for(const value of [0,50,100]){
      await setTime(page,value);
      await delay(page,680);
      near(await fill(target),value/100,.0001);
      assert.equal(await target.innerText(),referenceText);
      assert.equal(await frame.locator('.tt-pager-current [data-lesson-ongoing]').count(),1);
      const embedding=page.frames().find(candidate=>candidate.parentFrame()===page.mainFrame());
      assert.equal(await embedding.evaluate(()=>innerWidth),360);
      await embedding.evaluate(()=>scrollTo(0,0));
      const viewport=await page.locator('iframe').boundingBox();
      await page.screenshot({path:join(out,`b-${theme}-${value}.png`),clip:{x:viewport.x+1,y:viewport.y+1,width:360,height:844}});
    }
  }
  await setTime(page,101);
  await target.evaluate(node=>new Promise(resolve=>{
    const check=()=>node.hasAttribute('data-lesson-ongoing')?requestAnimationFrame(check):resolve();
    check();
  }));
  await page.locator('button[data-width="1280"]').click();
  assert.equal(await frame.locator('body').evaluate(()=>innerWidth),1280);
  await frame.locator('#week-next').click();
  await frame.locator('.tt-pager-current[data-pager-week="9"]').waitFor();
  assert.equal(await frame.locator('.tt-pager-current [data-lesson-ongoing]').count(),0);
  await page.close();
}

async function corners(browser){
  const result={};
  for(const [name,url,trigger,container,row] of [
    ['building','/classrooms?buildings=1','#mobile-building-picker','#mobile-building-picker-menu','[role=menuitemradio]'],
    ['exam','/exams?exams=u24','[data-exam-week="8"]','#exam-week-card','.exam-week-detail']
  ]){
    const page=await setup(browser,360,'light',url,'no-preference',3);
    await page.locator(trigger).click();
    const card=page.locator(container),option=card.locator(row).first();
    await option.waitFor();
    await card.evaluate(node=>Promise.all(node.getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>{}))));
    const metrics=await option.evaluate((node,container)=>{
      const style=getComputedStyle(node.closest(container));
      return {inner:parseFloat(getComputedStyle(node).borderRadius),outer:parseFloat(style.borderRadius),padding:[style.paddingTop,style.paddingRight,style.paddingBottom,style.paddingLeft].map(parseFloat)};
    },container);
    assert.equal(metrics.inner,0);
    assert.equal(metrics.outer,22);
    if(name==='building'){
      assert.ok(await option.getAttribute('aria-checked')==='true');
      assert.match(await option.innerText(),/✓/);
      assert.equal(await option.evaluate(node=>getComputedStyle(node).outlineStyle),'none');
    }
    const {x,y,width,height}=await card.boundingBox();
    await page.screenshot({path:join(out,`c-light-${name}-corner.png`),clip:{x:Math.max(0,x-6),y:Math.max(0,y-6),width:Math.min(width+12,360-x+6),height:Math.min(height+12,140)}});
    result[name]=metrics;
    await page.close();
  }
  return result;
}

const linear=value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4;
const luminance=rgb=>rgb.slice(0,3).reduce((sum,value,i)=>sum+linear(value/255)*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>{
  const first=luminance(a),second=luminance(b);
  return (Math.max(first,second)+.05)/(Math.min(first,second)+.05);
};
function lightness(rgb){
  const [r,g,b]=rgb.map(value=>linear(value/255));
  return .2104542553*Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b)
    +.793617785*Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b)
    -.0040720468*Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
}

async function contrastSamples(browser){
  const results={};
  for(const width of [360,1280])for(const theme of ['light','dark']){
    const page=await setup(browser,width,theme,'/timetable?lesson=u25','reduce');
    await page.locator(course).waitFor();
    const cards=await page.locator('.tt-pager-current .x-c:not(.tt-merged-card)').evaluateAll((nodes,width)=>{
      const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
      const swatch=canvas.getContext('2d',{willReadFrequently:true});
      const selectors=width>=900?['.tt-full-name','.tt-full-room','.tt-full-teacher']:['.n','.r'];
      return nodes.filter(node=>node.getClientRects().length).map((node,i)=>{
        const card=node.getBoundingClientRect(),text=selectors.flatMap(selector=>{
          const field=node.querySelector(selector);
          if(!field?.getClientRects().length)return [];
          const style=getComputedStyle(field);
          swatch.clearRect(0,0,1,1);swatch.fillStyle=style.color;swatch.fillRect(0,0,1,1);
          const [r,g,b,alpha]=swatch.getImageData(0,0,1,1).data;
          const range=document.createRange();
          range.selectNodeContents(field);
          const points=[...range.getClientRects()].flatMap(rect=>{
            const y=Math.floor((rect.top+rect.bottom)/2-card.top);
            return [.2,.5,.8].map(column=>[Math.floor(rect.left-card.left+column*rect.width),y]);
          }).filter(([x,y])=>x>=2&&y>=2&&x<card.width-2&&y<card.height-2);
          return [{color:[r,g,b,Number(style.opacity)*alpha/255],points}];
        });
        node.dataset.contrastCard=i;
        for(const field of node.children)field.style.visibility='hidden';
        return text;
      });
    },width);
    const palettes={};
    for(const [i,fields] of cards.entries()){
      const card=page.locator(`[data-contrast-card="${i}"]`);
      await card.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
      const read=async()=>PNG.sync.read(await card.screenshot());
      await card.evaluate(node=>node.removeAttribute('data-lesson-ongoing'));
      const plain=await read();
      await card.evaluate(node=>{
        node.style.setProperty('--lesson-fill','1');
        node.setAttribute('data-lesson-ongoing','');
      });
      const filled=await read();
      const key=(await card.getAttribute('class')).match(/tt-color-(\d)/)[1];
      const values=palettes[key]??={plain:Infinity,filled:Infinity,deltaL:Infinity};
      const pixel=(png,x,y)=>[...png.data.subarray(4*(y*png.width+x),4*(y*png.width+x)+3)];
      const center=[Math.floor(plain.width/2),Math.floor(plain.height/2)];
      values.deltaL=Math.min(values.deltaL,lightness(pixel(plain,...center))-lightness(pixel(filled,...center)));
      for(const [key,frame] of Object.entries({plain,filled})){
        for(const {color,points} of fields)for(const [x,y] of points){
          if(x>=frame.width||y>=frame.height)continue;
          const background=pixel(frame,x,y);
          const displayed=background.map((value,index)=>value*(1-color[3])+color[index]*color[3]);
          values[key]=Math.min(values[key],contrast(displayed,background));
        }
      }
    }
    assert.equal(Object.keys(palettes).length,8);
    for(const values of Object.values(palettes)){
      assert.ok(values.deltaL>=.08&&values.plain>=4.5&&values.filled>=4.5,JSON.stringify({theme,width,palettes}));
    }
    results[`${theme}-${width}`]=palettes;
    await page.close();
  }
  return results;
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    await animationEvidence(browser,'light');
    await animationEvidence(browser,'dark');
    await dismissal(browser);
    await progressEvidence(browser);
    const result={corners:await corners(browser),contrast:await contrastSamples(browser)};
    assert.deepEqual(errors,[]);
    writeFileSync(join(out,'measurements.json'),JSON.stringify(result,null,2)+'\n');
    console.log('U25 Edge motion, dismissal, progress, corners and contrast passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
