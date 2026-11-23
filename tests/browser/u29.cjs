const assert=require('node:assert/strict');
const {mkdirSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PNG}=require(process.env.PNG_MODULE||'pngjs');
const origin=process.env.U29_PREVIEW||'http://127.0.0.1:3073';
const output=process.env.U29_OUT||'.local/artifacts/u29';
mkdirSync(output,{recursive:true});
const errors=[];
const readStages=page=>page.evaluate(()=>window.u29Stages.map(item=>item));
const phase=page=>page.locator('#room-status[data-phase=complete]').waitFor({state:'attached'});

async function setup(browser,theme='light'){
  const page=await browser.newPage({viewport:{width:360,height:844},reducedMotion:'no-preference'});
  page.setDefaultTimeout(9500);
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    window.u29Stages=[];
    document.addEventListener('school-room-stage',({detail})=>window.u29Stages.push({...detail,at:Math.round(performance.now())}));
  });
  await page.goto(origin+'/classrooms?u28=1&u29case=delta&buildings=1&exams=u24&view=classrooms&style=warm&theme='+theme);
  await page.locator('.u28-hero-room button').first().waitFor();
  await phase(page);
  return page;
}

async function run(browser){
  const page=await setup(browser),stages=await readStages(page);
  assert.deepEqual(stages.map(s=>[s.date,s.priority,s.complete,s.periods]),[
    ['2026-10-26',true,false,2],['2026-10-26',false,true,8]
  ]);
  await page.reload();
  await page.locator('.u28-hero-room button').first().waitFor();
  await phase(page);
  await page.waitForTimeout(500);
  await page.locator('#tab-exams').evaluate(button=>button.click());
  await page.locator('#exams-panel').waitFor();
  await page.locator('#tab-classrooms').evaluate(button=>button.click());
  await page.locator('#tab-classrooms[aria-selected=true]').waitFor();
  await page.waitForTimeout(400);
  const hotRequests=await page.evaluate(()=>__cevQueryStats().counts.day);
  assert.equal(hotRequests,0);
  const refreshed=page.locator('[data-u28-refresh]');
  await refreshed.click();
  await page.waitForFunction(()=>window.u29Stages.length===2);
  await phase(page);
  assert.deepEqual((await readStages(page)).map(item=>item.periods),[2,10]);

  const room=page.locator('.u28-band-row[data-room-detail="sample-A203"]');
  await room.scrollIntoViewIfNeeded();
  const cell=room.locator('[data-u29-cell="9"]');
  assert.equal(await cell.getAttribute('data-state'),'unavailable');
  await page.evaluate(()=>{
    const animate=Element.prototype.animate;
    window.u29Flashes=[];
    const selected=document.querySelector('.u28-band-row[data-room-detail="sample-A203"]');
    window.u29Stable={row:selected,cell:selected.querySelector('[data-u29-cell="9"]'),adjacent:selected.querySelector('[data-u29-cell="8"]')};
    Element.prototype.animate=function(...args){
      const motion=animate.apply(this,args);
      if(this.matches('[data-u29-cell]')){
        motion.pause();motion.currentTime=0;
        window.u29Flashes.push({target:this,motion});
      }
      return motion;
    };
    document.dispatchEvent(new Event('u29-demo-change'));
    document.querySelector('[data-u28-refresh]').click();
  });
  await page.waitForFunction(()=>window.u29Flashes.length>0);
  await phase(page);
  const delta=await page.evaluate(()=>{
    const {row,cell,adjacent}=window.u29Stable;
    return {flashes:window.u29Flashes.length,sameRow:row===document.querySelector('.u28-band-row[data-room-detail="sample-A203"]'),
      sameCell:cell===row.querySelector('[data-u29-cell="9"]'),sameAdjacent:adjacent===row.querySelector('[data-u29-cell="8"]'),
      durations:window.u29Flashes.map(({motion})=>motion.effect.getTiming().duration),
      target:window.u29Flashes[0].target.dataset.u29Cell,properties:window.u29Flashes[0].motion.effect.getKeyframes().map(k=>Object.keys(k).filter(p=>!['offset','computedOffset','easing','composite'].includes(p)))};
  });
  assert.deepEqual(delta,{flashes:1,sameRow:true,sameCell:true,sameAdjacent:true,durations:[300],target:'9',properties:[['opacity'],['opacity'],['opacity']]});
  const frames=[];
  for(const time of [0,150,300]){
    await page.evaluate(time=>{window.u29Flashes[0].motion.currentTime=time;},time);
    frames.push(PNG.sync.read(await room.screenshot()));
  }
  const tile=frames[0],gap=8,board=new PNG({width:tile.width,height:tile.height*3+gap*2});
  board.data.fill(255);
  frames.forEach((img,i)=>PNG.bitblt(img,board,0,0,img.width,img.height,0,i*(tile.height+gap)));
  writeFileSync(join(output,'one-cell-0-150-300ms.png'),PNG.sync.write(board));

  await room.click();
  const sheet=page.locator('.u28-room-sheet');
  await sheet.waitFor();
  await page.waitForTimeout(370);
  const rows=sheet.locator('.u28-room-week-rows');
  assert.equal(await rows.locator('.u29-room-missing').count(),6);
  assert.equal(await page.evaluate(()=>__cevQueryStats().counts.day),4);
  await rows.locator('button').nth(1).click();
  await page.waitForFunction(()=>window.u29Stages.some(s=>s.date==='2026-10-27'&&s.complete));
  assert.deepEqual((await readStages(page)).filter(s=>s.date!=='2026-10-26').map(s=>[s.date,s.periods]),[['2026-10-27',2],['2026-10-27',10]]);
  await rows.locator('button').nth(2).click();
  await page.waitForFunction(()=>window.u29Stages.some(s=>s.date==='2026-10-28'&&s.complete));
  const geometry=await rows.evaluate(node=>{
    const buttons=[...node.querySelectorAll('button')],cached=buttons.find(button=>button.querySelector('i'));
    const a=buttons[0].getBoundingClientRect(),b=buttons[1].getBoundingClientRect();
    return {rowGap:b.top-a.bottom,tile:cached.querySelector('i').getBoundingClientRect().height,
      stamp:node.closest('.u28-room-chart').querySelector('.u29-week-stamp').textContent};
  });
  assert.equal(geometry.rowGap,4);assert.equal(geometry.tile,16);
  assert.match(geometry.stamp,/这周数据更新于 10-26 \d{2}:\d{2}/);
  await page.screenshot({path:join(output,'room-week-compact-360.png')});
  assert.deepEqual(errors,[]);
  await page.close();
  return {clock:'虚构第3节',coldStages:stages,hotRequests,delta,geometry};
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{const report=await run(browser);writeFileSync(join(output,'browser.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}
  finally{await browser.close();}
})().catch(error=>{console.error(error,errors);process.exitCode=1;});
