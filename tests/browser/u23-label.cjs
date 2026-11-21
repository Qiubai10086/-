const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

const origin=process.env.U23_PREVIEW||'http://127.0.0.1:3064';
const out=process.env.U23_OUT||'.local/artifacts/u23-v3/before';
const baseline=process.argv.includes('--baseline');
fs.mkdirSync(out,{recursive:true});

async function scenario(browser,width,changed){
  const page=await browser.newPage({viewport:{width,height:844},colorScheme:'light'});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.stack));
  try{
    await page.goto(origin+'/classrooms?buildings=demo&theme=light');
    const id=width===360?'mobile-building-picker':'desktop-building-picker';
    const trigger=page.locator('#'+id),menu=page.locator('#'+id+'-menu');
    await trigger.waitFor();
    await page.locator('.room-window').first().waitFor({state:'attached'});
    await page.evaluate(menuId=>{
      const animate=Element.prototype.animate;
      Element.prototype.animate=function(...args){
        const animation=animate.apply(this,args);
        if(this.closest('#'+menuId))animation.pause();
        return animation;
      };
    },id+'-menu');
    await trigger.click();
    const selected=changed?'siyuan':'sample';
    const result={width,selection:selected};
    for(const phase of ['open','close']){
      if(phase==='close')await menu.locator('[data-building='+selected+']').evaluate(row=>row.click());
      const duration=phase==='open'?360:240;
      const frames=await menu.evaluate((element,duration)=>{
        const target=document.getElementById(element.id.replace(/-menu$/,''));
        const animations=element.getAnimations({subtree:true});
        const node=selector=>element.querySelector(selector);
        const locate=el=>{
          if(!el)return null;
          const rect=el.getBoundingClientRect();
          const range=document.createRange();
          range.selectNodeContents(el);
          const glyph=range.getBoundingClientRect();
          let opacity=1;
          for(let parent=el;parent&&parent!==element.parentElement;parent=parent.parentElement){
            const style=getComputedStyle(parent);
            if(style.visibility!=='visible'||style.display==='none')opacity=0;
            opacity*=Number(style.opacity);
          }
          return {text:el.textContent,x:rect.x,y:rect.y,width:rect.width,height:rect.height,opacity,
            glyph:{x:glyph.x,y:glyph.y,width:glyph.width,height:glyph.height}};
        };
        const selectedName=()=>node('[aria-checked="true"] span:first-child');
        return Array.from({length:duration+1},(_,ms)=>{
          for(const animation of animations)animation.currentTime=ms;
          return {ms,clone:locate(node('.origin-pop-shared-name,.origin-pop-label span:first-child')),
            selected:locate(selectedName()),trigger:locate(target.firstElementChild)};
        });
      },duration);
      result[phase]=frames;
      for(const ms of phase==='open'?[0,90,180,360]:[0,100,180,240]){
        await menu.evaluate((element,time)=>{for(const animation of element.getAnimations({subtree:true}))animation.currentTime=time;},ms);
        await page.screenshot({path:path.join(out,`${width}-${selected}-${phase}-${ms}ms.jpg`),quality:85});
      }
    }
    assert.deepEqual(errors,[]);
    if(baseline){
      assert.ok(result.open.some(frame=>frame.ms>=90&&frame.clone.opacity===0&&frame.selected.opacity===0),'expected the old open gap');
      assert.ok(result.close.some(frame=>frame.clone.opacity===0&&frame.selected.opacity===0),'expected the old close gap');
      assert.notDeepEqual([result.open[0].clone.x,result.open[0].clone.y],[result.open.at(-1).selected.x,result.open.at(-1).selected.y]);
    }else{
      const aligned=(a,b)=>{
        for(const key of ['x','y','width','height'])assert.ok(Math.abs(a.glyph[key]-b.glyph[key])<.1,`${key}: ${JSON.stringify({a,b})}`);
      };
      for(const phase of ['open','close'])for(const frame of result[phase]){
        assert.equal(frame.clone.opacity,1,`${width} ${phase} ${frame.ms}ms`);
        assert.equal(frame.selected.opacity,0,`${width} ${phase} ${frame.ms}ms`);
        assert.equal(frame.trigger.opacity,0,`${width} ${phase} ${frame.ms}ms`);
        assert.equal(frame.clone.text,phase==='close'&&changed?'思源楼':'知行楼');
      }
      assert.equal(result.close[0].clone.text,result.close[0].selected.text);
      aligned(result.open[0].clone,result.open[0].trigger);
      aligned(result.open.at(-1).clone,result.open.at(-1).selected);
      aligned(result.close[0].clone,result.close[0].selected);
      aligned(result.close.at(-1).clone,result.close.at(-1).trigger);
    }
    return result;
  }finally{await page.close();}
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    const results=[];
    for(const width of [1280,360])for(const changed of [false,true])results.push(await scenario(browser,width,changed));
    fs.writeFileSync(path.join(out,'frames.json'),JSON.stringify(results));
    console.log(`Recorded ${results.length} opening and closing cases.`);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
