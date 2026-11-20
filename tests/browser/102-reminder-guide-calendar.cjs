const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {setup}=require('./102-cache-room-regressions.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const exams=JSON.parse(fs.readFileSync('tests/fixtures/exams-motion.json'));
const out=process.env.U15_U16_OUT||'.local/artifacts/hark2-102/u15-u16';
const base='c66698c';
const useTheme=(p,theme,style='warm')=>p.evaluate(({theme,style})=>Object.assign(document.documentElement.dataset,{theme,style}),{theme,style});
const ready=(browser,options)=>setup(browser,{view:'exams',dragFixture:true,...options});

async function guideQA(browser){
  const {p,c}=await ready(browser,{guideFixture:true});
  await p.locator('#account-toggle').click();
  assert.equal(await p.locator('#account-version').innerText(),'查之 1.0.3 (9)');
  await p.keyboard.press('Escape');
  await p.getByRole('button',{name:'考试提醒',exact:true}).click();
  await p.locator('[data-reminder-card=examBefore] [role=switch]').click();
  const sheet=p.getByRole('region',{name:'让提醒更准时'});
  await sheet.waitFor();
  assert.match(await sheet.innerText(),/vivo \/ iQOO/);
  assert.match(await sheet.innerText(),/尽量准时/);
  for(const [theme,style] of [['light','warm'],['dark','warm'],['light','mono']]){
    await useTheme(p,theme,style);
    await p.screenshot({path:out+'/guide-'+style+'-'+theme+'.jpg',type:'jpeg',quality:88});
  }
  await sheet.getByRole('button',{name:'允许后台耗电',exact:true}).click();
  await p.evaluate(()=>window.__callbacks.appStateChange({isActive:true}));
  await sheet.getByText('已允许',{exact:false}).waitFor();
  await sheet.getByRole('button',{name:'打开设置',exact:true}).click();
  await sheet.getByText('已打开查之的应用详情',{exact:false}).waitFor();
  await sheet.locator('[data-guide-confirm=autoStart]').click();
  assert.equal(await sheet.locator('[data-guide-confirm=autoStart]').getAttribute('aria-pressed'),'true');
  await sheet.getByRole('button',{name:'发一条测试提醒'}).click();
  await sheet.getByText('最快约 10 秒',{exact:false}).waitFor();
  assert.deepEqual(await p.evaluate(()=>window.__guideCalls),['battery','autoStart','test']);
  await p.getByRole('button',{name:'关闭提醒设置'}).click();
  await p.getByRole('button',{name:'考试提醒',exact:true}).click();
  const toggle=p.locator('[data-reminder-card=examBefore] [role=switch]');
  await toggle.uncheck();await toggle.check();await p.waitForTimeout(120);
  assert.equal(await sheet.count(),0);
  await p.getByRole('button',{name:'关闭提醒设置'}).click();
  await p.locator('#account-toggle').click();
  await p.getByRole('button',{name:'通知与后台',exact:true}).click();
  await p.getByRole('button',{name:'提醒不准时？',exact:true}).click();
  await sheet.waitFor();
  assert.equal(await sheet.locator('[data-guide-confirm=autoStart]').getAttribute('aria-pressed'),'true');
  assert.match(await p.locator('[data-exam-reminder-title]').innerText(),/查之考试提醒/);
  assert.equal(await p.locator('.exam-calendar-button').count(),0);
  await c.close();
}

async function calendarQA(browser){
  const {p,c}=await ready(browser,{webMode:true});
  assert.equal(await p.title(),'查之');assert.match(p.url(),/\/exams$/);
  const card=p.locator('.exam-reminder'),button=card.getByRole('button',{name:'加到日历'});
  assert.match(await card.innerText(),/加到手机日历，考前一天和开考前 1 小时会响铃。/);
  assert.match(await card.innerText(),/安卓 App 可以自动提醒，时间也能自己调。/);
  await button.scrollIntoViewIfNeeded();
  for(const theme of ['light','dark']){
    await useTheme(p,theme);
    await p.screenshot({path:out+'/calendar-mobile-'+theme+'.jpg',type:'jpeg',quality:88});
  }
  await useTheme(p,'light','mono');
  const [file]=await Promise.all([p.waitForEvent('download'),button.click()]);
  assert.equal(file.suggestedFilename(),'chazhi-exams.ics');
  await file.saveAs(out+'/downloaded.ics');
  const ics=fs.readFileSync(out+'/downloaded.ics','utf8');
  assert.equal((ics.match(/BEGIN:VEVENT/g)||[]).length,4);
  assert.equal((ics.match(/BEGIN:VALARM/g)||[]).length,8);
  assert.match(ics,/DTSTART;TZID=Asia\/Shanghai:/);
  assert.doesNotMatch(ics,/学习方法|基础写作|计算工具/);
  await c.close();
  const empty=await ready(browser,{webMode:true,examsFixture:{...exams,exams:[]}});
  assert.equal(await empty.p.locator('.exam-reminder').isVisible(),false);
  await empty.c.close();
}

async function desktopQA(browser){
  const boxes={};
  for(const width of [900,1280])for(const theme of ['light','dark']){
    const key=width+'-'+theme;boxes[key]={};
    for(const revision of [base,'']){
      const {p,c}=await ready(browser,{width,webMode:true,revision,time:'2026-11-20T06:46:00Z'});
      await useTheme(p,theme);
      await p.evaluate(()=>document.fonts.ready);
      let card=p.locator('.exam-reminder'),rect=await card.boundingBox();
      const label=revision?'before':'after';boxes[key][label]=rect;
      if(!revision){
        const geo=await card.evaluate(el=>{
          const parent=el.getBoundingClientRect(),first=el.querySelector('.exam-calendar-copy p').getBoundingClientRect();
          const last=el.querySelector('.exam-calendar-copy p:last-child').getBoundingClientRect();
          const btn=el.querySelector('.exam-calendar-button').getBoundingClientRect();
          const padding=parseFloat(getComputedStyle(el).paddingBottom);
          return {leadingOffset:first.top-btn.bottom,bottom:parent.bottom-last.bottom,padding};
        });
        assert.ok(geo.leadingOffset>=-.5,JSON.stringify(geo));
        assert.ok(geo.bottom>=geo.padding,JSON.stringify(geo));
      }
      await p.screenshot({path:out+'/desktop-'+key+'-'+label+'.png'});
      await c.close();
    }
    assert.deepEqual(boxes[key].after,boxes[key].before);
  }
  for(const width of [900,1280])for(const view of ['classrooms','timetable']){
    for(const revision of [base,'']){
      const {p,c}=await ready(browser,{width,webMode:true,view,revision});
      await p.evaluate(()=>document.fonts.ready);
      await p.screenshot({path:out+'/desktop-'+width+'-'+view+'-'+(revision?'before':'after')+'.png'});
      await c.close();
    }
  }
  return boxes;
}

(async()=>{
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try{
    await guideQA(browser);
    await calendarQA(browser);
    const boxes=await desktopQA(browser);
    fs.writeFileSync(out+'/layout.json',JSON.stringify({browser:browser.version(),boxes},null,2)+'\n');
    console.log('Guide lifecycle, settings fallback, three themes, web download, no-exam state and desktop card bounds passed.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
