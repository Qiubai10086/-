const assert=require('node:assert/strict');
const {mkdirSync}=require('node:fs');
const {join}=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

const origin=process.env.U26_PREVIEW||'http://127.0.0.1:3067';
const out=process.env.U26_OUT||'.local/artifacts/u26-supplement';
mkdirSync(out,{recursive:true});
const examSource='.exam-next-card[data-exam-detail]';
const examPanel='.tt-panel-host[open] .exam-detail-sheet';

async function setup(browser,width=360,path='/exams?exams=u24'){
  const page=await browser.newPage({viewport:{width,height:844},deviceScaleFactor:2,colorScheme:'light'});
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    window.odoStarts={};
    const animate=Element.prototype.animate;
    Element.prototype.animate=function(...args){
      const animation=animate.apply(this,args);
      const key=this.matches('.odo-strip')&&this.closest('.odo')?.dataset.odoKey;
      if(key){
        window.odoStarts[key]=(window.odoStarts[key]||0)+1;
        animation.pause();
      }
      return animation;
    };
  });
  await page.goto(origin+path+'&theme=light');
  return {page,errors};
}

const starts=page=>page.evaluate(()=>window.odoStarts);
const appearance=source=>source.evaluate(node=>{
  const style=getComputedStyle(node);
  return {border:style.border,background:style.backgroundColor,shadow:style.boxShadow};
});

async function assertSettled(page,selector){
  const numbers=await page.locator(`${selector} .odo`).evaluateAll(elements=>elements.filter(node=>node.getClientRects().length).map(node=>{
    const digits=node.querySelector('.odo-placeholder');
    const rect=digits.getBoundingClientRect();
    return {
      expected:node.dataset.odoValue,
      text:digits.textContent,
      complete:rect.width>0&&rect.height>0&&getComputedStyle(digits).visibility==='visible'
        &&getComputedStyle(node.querySelector('.odo-live')).display==='none',
      moving:node.hasAttribute('data-odo-moving')
    };
  }));
  assert.ok(numbers.length);
  for(const number of numbers){
    assert.equal(number.text,number.expected);
    assert.equal(number.complete,true);
    assert.equal(number.moving,false);
  }
}

async function examEvidence(browser){
  const {page,errors}=await setup(browser);
  const source=page.locator(examSource),panel=page.locator(examPanel);
  await source.locator('.odo[data-odo-moving]').waitFor({state:'attached'});
  const before=await starts(page),look=await appearance(source);
  await source.click();
  await panel.waitFor();
  await assertSettled(page,'#exams-panel');
  assert.deepEqual(await starts(page),before);
  await page.waitForFunction(()=>document.querySelector('.exam-detail-sheet')?.getAnimations({subtree:true}).length===0);
  assert.deepEqual(await appearance(source),look);
  assert.equal(await page.locator('.exam-selection-outline').count(),0);
  await page.screenshot({path:join(out,'exam-open-360ms.png'),scale:'css'});
  await source.screenshot({path:join(out,'exam-source-open-360ms-detail.png'),scale:'device'});

  await page.keyboard.press('Escape');
  await panel.waitFor({state:'hidden'});
  await assertSettled(page,'#exams-panel');
  assert.deepEqual(await starts(page),before);
  await page.screenshot({path:join(out,'exam-closed-240ms.png'),scale:'css'});

  // The list renderer also runs on a refresh. Identical numbers keep their
  // previous values even though the nodes are replaced.
  const refresh=page.locator('#exams-refresh');
  await refresh.click();
  await page.waitForFunction(()=>!document.querySelector('#exams-refresh').disabled);
  assert.deepEqual(await starts(page),before);
  const week=page.locator('[data-exam-week="8"]');
  await week.click();await page.locator('#exam-week-card').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#exam-week-card').waitFor({state:'hidden'});
  assert.deepEqual(await starts(page),before);

  const prefixes={exams:'exam-',timetable:'timetable-',classrooms:'room-'};
  const viewCounts=(values,view)=>Object.fromEntries(Object.entries(values).filter(([key])=>key.startsWith(prefixes[view])));
  const visited={exams:viewCounts(before,'exams')};
  for(const view of ['timetable','classrooms','exams','timetable','classrooms','exams']){
    await page.locator(`#tab-${view}`).click();
    await page.locator(`#${view}-panel`).waitFor();
    if(view==='timetable'){
      await page.locator('#timetable-next .odo').waitFor();
      await page.locator('#week-picker').click();
      const menu=page.locator('.week-popup');
      await menu.locator('[data-pick-week="9"]').click();
      await menu.waitFor({state:'hidden'});
      await page.locator('.tt-pager-current[data-pager-week="9"]').waitFor();
    }else if(view==='classrooms'){
      await page.locator('#classrooms-panel .odo').first().waitFor();
      await page.locator('.mobile-all-rooms').click();
      await page.locator('.room-list-sheet').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.room-list-sheet').waitFor({state:'hidden'});
    }
    await assertSettled(page,`#${view}-panel`);
    const current=viewCounts(await starts(page),view);
    if(visited[view])assert.deepEqual(current,visited[view]);
    else visited[view]=current;
  }
  const counts=await starts(page);
  await page.locator('#account-toggle').click();
  await page.locator('#account-dialog[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#account-dialog[open]').waitFor({state:'hidden'});
  assert.deepEqual(await starts(page),counts);
  assert.deepEqual(errors,[]);
  await page.close();
}

async function realChange(browser){
  const {page,errors}=await setup(browser,1280,'/timetable?lesson=u25');
  const number=page.locator('#timetable-next .odo');
  await number.waitFor();
  const key='timetable-next-minutes';
  assert.equal(await number.getAttribute('data-odo-value'),'95');
  const before=(await starts(page))[key];
  assert.equal(before,2);
  await page.evaluate(()=>postMessage({kind:'u25-time',value:50},location.origin));
  await page.waitForFunction(()=>document.querySelector('#timetable-next .odo')?.dataset.odoValue==='48');
  const changed=(await starts(page))[key];
  assert.equal(changed,before+2);
  await page.locator('#timetable-next').click();
  await assertSettled(page,'#timetable-panel');
  await page.keyboard.press('Escape');
  await page.locator('.tt-panel-host[open]').waitFor({state:'hidden'});
  assert.equal((await starts(page))[key],changed);
  assert.deepEqual(errors,[]);
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    await examEvidence(browser);
    await realChange(browser);
    console.log('U26 supplement: no replay, settled digits, original source appearance and real value changes verified. Three screenshots saved.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
