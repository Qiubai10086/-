const assert=require('node:assert/strict');
const {mkdirSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const origin=process.env.U28_PREVIEW||'http://127.0.0.1:3073';
const out=process.env.U28_OUT||'.local/artifacts/u28';
mkdirSync(out,{recursive:true});
const errors=[],contrasts={};
const sheet='.u28-course-sheet';
const shot=(page,name)=>page.screenshot({path:join(out,name+'.png')});
const minHeight=844;

async function setup(browser,{view='classrooms',style='warm',theme='light',width=360,before=false}={}){
  const page=await browser.newPage({viewport:{width,height:width>=900?900:minHeight},reducedMotion:'no-preference'});
  page.setDefaultTimeout(7000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/'+view+'?u28=1&buildings=1&exams=u24&view='+view+'&style='+style+'&theme='+theme+(before?'&u28case=before':''));
  await page.locator('#'+view+'-panel').waitFor();
  await page.waitForFunction(()=>[...document.styleSheets].some(css=>css.href?.endsWith('/u28-preview.css')));
  if(view==='classrooms'){
    await page.locator('.u28-rooms [data-room-detail]').first().waitFor();
    await page.locator('[data-u28-refresh][aria-busy=false]').waitFor();
  }
  await page.evaluate(()=>document.fonts.ready);
  return page;
}
async function mode(page,value){
  await page.locator('[data-u28-mode='+value+']').click();
  await page.locator(value==='floors'?'.u28-floor-head':'.u28-band-rows').waitFor();
  await page.waitForTimeout(100);
}
async function contrast(page){
  return page.evaluate(()=>{
    function lum(rgb){
      return rgb.match(/\d+/g).slice(0,3).reduce((sum,c,i)=>{
        const s=Number(c)/255;
        return sum+[.2126,.7152,.0722][i]*(s<=.04045?s/12.92:((s+.055)/1.055)**2.4);
      },0);
    }
    function ratio(a,b){const l=lum(a),r=lum(b);return (Math.max(l,r)+.05)/(Math.min(l,r)+.05);}
    const read=node=>getComputedStyle(node),fills=[];
    const table=Object.fromEntries(['free','soon','busy'].map(state=>{
      const tile=document.querySelector('.u28-cell[data-u28-state='+state+']'),css=read(tile);
      fills.push(css.backgroundColor);
      return [state,{edge:ratio(css.borderTopColor,read(tile.closest('.u28-floor')).backgroundColor),text:ratio(css.color,css.backgroundColor)}];
    }));
    return {...table,freeSoon:ratio(fills[0],fills[1]),soonBusy:ratio(fills[1],fills[2])};
  });
}
async function checkSize(page){
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),await page.evaluate(()=>innerWidth));
  assert.equal(await page.locator('.u28-tools').evaluate(el=>[...el.querySelectorAll('button')].every(button=>button.getBoundingClientRect().right<=el.getBoundingClientRect().right+.5)),true);
  assert.deepEqual(await page.locator('.u28-cell').evaluateAll(nodes=>nodes.filter(node=>node.scrollWidth>node.clientWidth).map(node=>node.textContent)),[]);
}
async function roomScreens(browser){
  for(const [style,theme] of [['warm','light'],['mono','dark'],['warm','dark'],['mono','light']]){
    const page=await setup(browser,{style,theme});
    const initial=style==='mono'?'floors':'timeline';
    assert.equal(await page.locator('[data-u28-mode='+initial+']').getAttribute('aria-pressed'),'true');
    for(const view of [initial,initial==='floors'?'timeline':'floors']){
      await mode(page,view);await checkSize(page);
      if(style==='mono'&&view==='floors'){
        contrasts[theme]=await contrast(page);
        for(const state of ['free','soon','busy']){
          assert.ok(contrasts[theme][state].edge>=3,JSON.stringify(contrasts));
          assert.ok(contrasts[theme][state].text>=4.5,JSON.stringify(contrasts));
        }
        assert.ok(contrasts[theme].freeSoon>=3&&contrasts[theme].soonBusy>=3,JSON.stringify(contrasts));
        if(theme==='dark'){
          await page.locator('.u28-cell[data-room-detail="sample-A208"]').click();
          await page.locator('.u27-legacy-detail').waitFor();
          await page.keyboard.press('Escape');
          await page.locator('dialog.u27-dialog').waitFor({state:'detached'});
          await page.locator('.u28-cell[data-u28-selected]').waitFor();
        }
      }
      if(style==='warm'&&theme==='light'||style==='mono'&&theme==='dark')
        await shot(page,style+'-'+theme+'-'+view+'-360');
    }
    if(style==='warm'&&theme==='light'){
      await mode(page,'timeline');
      assert.equal(await page.locator('.u28-band-now').count(),24);
      assert.ok(await page.locator('.u28-free-range').first().evaluate(node=>node.getBoundingClientRect().width>10));
      const status='.u28-band-row[data-u28-tone=';
      for(const value of ['now','later','full'])assert.ok(await page.locator(status+value+']').count());
      await page.evaluate(()=>{
        const image=document.createElement('div');image.className='u28-room-content';
        image.style.cssText='position:fixed;left:8px;right:8px;top:110px;z-index:50;padding:10px;background:var(--sheet-surface);border-radius:16px';
        for(const tone of ['now','later','full']){
          const rows=[...document.querySelectorAll('.u28-band-row[data-u28-tone='+tone+']')];
          const row=tone==='later'?rows.find(item=>item.textContent.endsWith('13:30起')):rows[0];
          image.append(row.cloneNode(true));
        }
        document.body.append(image);image.dataset.capture='states';
      });
      await page.locator('[data-capture=states]').screenshot({path:join(out,'timeline-states-360.png')});
      await page.locator('[data-capture=states]').evaluate(el=>el.remove());
      await page.locator('.u28-hero [data-u28-more]').click();
      assert.equal(await page.locator('#u28-room-list').evaluate(el=>document.activeElement===el),true);
      await page.locator('.u28-band-row').first().click();
      await page.locator('.u27-legacy-detail').waitFor();
      const before=await page.locator('.u27-room-favorite').getAttribute('aria-pressed');
      await page.locator('.u27-room-favorite').click();
      assert.notEqual(await page.locator('.u27-room-favorite').getAttribute('aria-pressed'),before);
      await page.keyboard.press('Escape');
      await page.locator('dialog.u27-dialog').waitFor({state:'detached'});
      await page.locator('.u28-tools .mobile-all-rooms').click();
      await page.locator('.u27-inline-list .mobile-room-mini-cell').first().waitFor();
      await page.keyboard.press('Escape');
      await page.locator('.u27-inline-list').waitFor({state:'detached'});
      await page.locator('[data-u28-building]').click();
      await page.locator('[data-u27-value=siyuan]').click();
      await page.waitForFunction(()=>document.querySelector('.u28-band-row')?.dataset.roomDetail.startsWith('siyuan-'));
      await page.locator('[data-u28-continuity]').click();
      await page.locator('[data-u27-value="4"]').click();
      await page.waitForFunction(()=>document.querySelector('[data-u28-continuity]').textContent.includes('4'));
      await page.locator('[data-u27-bell=classrooms]').click();
      await page.getByRole('heading',{name:'空教室提醒'}).waitFor();
      await page.keyboard.press('Escape');
      await page.locator('dialog.u27-dialog').waitFor({state:'detached'});
      await page.locator('.u28-dates [data-u28-date]').nth(1).click();
      await page.getByText('这天空得最久',{exact:true}).waitFor();
      assert.equal(await page.locator('.u28-band-now').count(),0);
      await mode(page,'floors');
      await page.locator('[data-u28-slot=am][aria-pressed=true]').waitFor();
      assert.equal(await page.locator('[data-u28-slot=now]').count(),0);
      await page.reload();
      await page.locator('.u28-floor').first().waitFor();
      await page.locator('[data-u28-mode=floors][aria-pressed=true]').waitFor();
      await page.locator('[data-u28-refresh]:enabled').click();
      await page.locator('[data-u28-refresh][aria-busy=true]').waitFor();
    }
    await page.close();
  }
  const early=await setup(browser,{before:true});
  await early.getByRole('heading',{name:'现在没有空教室'}).waitFor();
  assert.match(await early.locator('.u28-hero p').textContent(),/08:00/);
  await shot(early,'no-room-now-360');await early.close();

  const wide=await setup(browser,{width:1280});
  await shot(wide,'timeline-1280');
  await mode(wide,'floors');await shot(wide,'floor-grid-1280');await wide.close();
}
async function courseScreens(browser){
  for(const options of [{},{style:'mono',theme:'dark'},{width:1280}]){
    const page=await setup(browser,options);
    await page.locator('#tab-timetable').click();
    await page.locator('#timetable-panel').waitFor();
    await page.locator('.tt-pager-current .x-c[data-course="0"]').click();
    await page.locator(sheet).waitFor();
    await page.waitForTimeout(380);
    assert.match(await page.locator(sheet).innerText(),/学分/);
    assert.equal(await page.locator('.u28-weeks i[data-state=exam]').count(),1);
    assert.equal(await page.locator('[data-u28-study]').count(),1);
    await shot(page,options.width?'course-1280':options.style?'course-mono-360':'course-warm-360');
    if(!options.width){
      await page.locator('[data-u28-exam]').click();
      await page.locator('#exams-panel').waitFor();
      await page.getByRole('dialog',{name:'高等数学'}).waitFor();
      await page.keyboard.press('Escape');
      await page.locator('dialog.u27-dialog').waitFor({state:'detached'});
    }
    if(!options.width&&!options.style){
      await page.locator('#tab-timetable').click();
      await page.locator('.tt-pager-current .x-c[data-course="0"]').click();
      await page.locator('[data-u28-study]').click();
      await page.locator('.u28-band-row[data-u28-selected]').waitFor();
      await page.locator('#tab-timetable').click();
      await page.locator('.tt-pager-current .x-c[data-course="1"]').click();
      await page.locator(sheet).waitFor();
      assert.equal(await page.locator('[data-u28-exam]').count(),0);
      await page.waitForTimeout(380);
      await shot(page,'course-no-exam-360');
    }
    await page.close();
  }
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    await roomScreens(browser);
    await courseScreens(browser);
    assert.deepEqual(errors,[]);
    const report={browser:browser.version(),contrasts};
    writeFileSync(join(out,'contrast.json'),JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);if(errors.length)console.error(errors);process.exitCode=1;});
