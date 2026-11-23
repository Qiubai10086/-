const assert=require('node:assert/strict');
const {mkdirSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const {PNG}=require(process.env.PNG_MODULE||'pngjs');
const origin=process.env.U27_PREVIEW||'http://127.0.0.1:3069';
const out=process.env.U27_OUT||'.local/artifacts/u27';
mkdirSync(out,{recursive:true});

const room='.mobile-room-page[data-mobile-room-page="1"] .room-free';
const course='.tt-pager-current .x-c[data-course]';
const bubble='.u27-bubble',sheet='.u27-sheet',menu='.u27-menu';
const delay=(page,ms)=>page.waitForTimeout(ms);
const numberState=page=>page.locator('[data-odo-moving]').count();
const still=(page,name)=>page.screenshot({path:join(out,name+'.png')});

async function setup(browser,{view='classrooms',style='warm',theme='light',width=360}={}){
  const page=await browser.newPage({viewport:{width,height:844},colorScheme:theme});
  page.setDefaultTimeout(7500);
  const faults=[];
  page.on('pageerror',error=>faults.push(error.message));
  await page.goto(`${origin}/${view}?u27=original&buildings=1&exams=u24&view=${view}&style=${style}&theme=${theme}`);
  try{await page.locator(`#${view}-panel`).waitFor();}
  catch(error){if(faults.length)throw new Error(faults.join('\n'));throw error;}
  await page.waitForFunction(()=>[...document.styleSheets].some(s=>s.href?.endsWith('/u27-preview.css')));
  await page.evaluate(()=>document.fonts.ready);
  if(view==='classrooms')await page.waitForFunction(()=>{
    const label=document.getElementById('mobile-room-stamp');
    return !!document.querySelector('.room-free')&&label?.textContent&&!label.textContent.includes('正在更新');
  });
  return {page,faults};
}

async function tap(page,selector){
  const node=page.locator(selector).first();
  await node.scrollIntoViewIfNeeded();await delay(page,100);await node.click();
  return node;
}

async function freeze(page){
  await page.evaluate(()=>{
    const animate=Element.prototype.animate;
    Element.prototype.animate=function(...args){
      const animation=animate.apply(this,args);
      if(this.closest('.u27-popup,.u27-dialog')){
        animation.pause();animation.currentTime=0;animation.play=()=>{};
      }
      return animation;
    };
  });
}

async function seek(locator,time){
  return locator.evaluate((node,time)=>{
    const host=node.closest('dialog')||node;
    for(const animation of host.getAnimations({subtree:true}))animation.currentTime=time;
    const style=getComputedStyle(node),box=node.getBoundingClientRect();
    return {x:box.x,y:box.y,opacity:Number(style.opacity),clip:style.clipPath,blur:style.backdropFilter,radius:style.borderRadius,
      w:node.offsetWidth,h:node.offsetHeight,background:style.backgroundColor,pointer:node.dataset.tip,
      active:host.getAnimations({subtree:true}).map(a=>({duration:a.effect.getTiming().duration,ease:a.effect.getTiming().easing,
        keys:Object.keys(a.effect.getKeyframes()[0]).filter(key=>!['offset','computedOffset','easing','composite'].includes(key))}))};
  },time);
}

function montage(shots,path){
  const images=shots.map(data=>PNG.sync.read(data));
  const cols=3,spacing=10,first=images[0],rows=Math.ceil(images.length/cols);
  const board=new PNG({width:first.width*cols+spacing*(cols-1),height:first.height*rows+spacing*(rows-1)});
  board.data.fill(255);
  images.forEach((img,i)=>PNG.bitblt(img,board,0,0,img.width,img.height,(i%cols)*(img.width+spacing),Math.floor(i/cols)*(img.height+spacing)));
  writeFileSync(path,PNG.sync.write(board));
}

async function collectFrames(page,style,label,locator,duration){
  const shots=[],close=duration===200?150:220;
  let owned;
  for(const time of [0,100,duration]){
    const state=await seek(locator,time);
    owned??=state;
    for(const prop of ['w','h','radius','background'])assert.equal(state[prop],owned[prop]);
    assert.equal(state.clip,'none');assert.equal(state.blur,'none');
    assert.ok(state.active.every(a=>a.duration===duration&&a.ease==='cubic-bezier(0.2, 0.8, 0.2, 1)'&&a.keys.every(key=>['opacity','transform'].includes(key))));
    const data=await page.screenshot();
    shots.push(data);
    if(time===duration)writeFileSync(join(out,`${style}-${label}.png`),data);
  }
  await page.keyboard.press('Escape');
  for(const time of [0,close/2,close]){
    const state=await seek(locator,time);
    assert.ok(state.active.every(a=>a.duration===close&&a.ease==='cubic-bezier(0.4, 0, 1, 1)'));
    shots.push(await page.screenshot());
  }
  writeFileSync(join(out,`${style}-${label}-times.json`),JSON.stringify({open:[0,100,duration],close:[0,close/2,close]}));
  montage(shots,join(out,`${style}-${label}-frames.png`));
}

async function captureTheme(browser,style){
  for(const [label,view,selector,target] of [
    ['room-bubble','classrooms',room,bubble],
    ['course-bubble','timetable',course,bubble],
    ['course-sheet','timetable',course,sheet],
    ['exam-sheet','exams','.exam-next-card[data-exam-detail]',sheet],
    ['room-list','classrooms','.mobile-all-rooms',sheet],
    ['building-menu','classrooms','#mobile-building-picker',menu]
  ]){
    const {page,faults}=await setup(browser,{view,style});
    const selected=label==='room-bubble'||label==='course-sheet';
    if(label==='course-sheet'){await tap(page,selector);await delay(page,270);await freeze(page);await page.getByRole('button',{name:'详情',exact:true}).click();}
    else {if(selected)await freeze(page);await tap(page,selector);}
    const layer=page.locator(target);
    await layer.waitFor();
    if(selected)await collectFrames(page,style,label,layer,label==='room-bubble'?200:300);
    else {await delay(page,370);await still(page,`${style}-${label}`);}
    assert.deepEqual(faults,[]);
    await page.close();
  }
}

async function interaction(browser){
  const {page,faults}=await setup(browser);
  const source=await tap(page,room);
  await page.locator(bubble).waitFor();
  const [anchor,layer]=await Promise.all([source.boundingBox(),page.locator(bubble).boundingBox()]);
  assert.ok(layer.y+layer.height<=anchor.y+1||layer.y>=anchor.y+anchor.height-1);
  await delay(page,250);
  assert.equal(await numberState(page),0);
  const favorite=page.locator('[data-u27-action]'),favoriteBefore=await favorite.getAttribute('aria-pressed');
  await favorite.click();
  assert.notEqual(await favorite.getAttribute('aria-pressed'),favoriteBefore);
  await source.click();
  await page.locator(bubble).waitFor({state:'hidden'});
  await tap(page,'.mobile-all-rooms');
  assert.ok(await page.locator('.u27-room-section').count()>=3);
  const row=page.locator('.u27-room-row').last();
  assert.equal((await row.boundingBox()).height,44);
  await page.evaluate(()=>{
    const observe=new MutationObserver(()=>{
      if(document.querySelector('.u27-room-flash')){window.roomFlash=true;observe.disconnect();}
    });
    observe.observe(document.body,{childList:true,subtree:true});
  });
  await row.click();
  await page.locator(sheet).waitFor({state:'hidden'});
  await page.waitForFunction(()=>window.roomFlash);
  const roomPages=page.locator('.mobile-room-pages');
  assert.ok(await roomPages.evaluate(el=>el.scrollLeft>0));
  await page.locator('#tab-timetable').click();
  await page.locator('#timetable-panel').waitFor();
  await tap(page,course);
  await page.getByRole('button',{name:'详情',exact:true}).click();
  await delay(page,340);
  const handle=page.locator('.u27-handle'),box=await handle.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();await page.mouse.move(box.x+box.width/2,box.y-220,{steps:8});await page.mouse.up();
  await page.locator('.u27-sheet[data-expanded]').waitFor();
  const expanded=await handle.boundingBox();
  await page.mouse.move(expanded.x+expanded.width/2,expanded.y+expanded.height/2);
  await page.mouse.down();await page.mouse.move(expanded.x+expanded.width/2,expanded.y+490,{steps:8});await page.mouse.up();
  await page.locator(sheet).waitFor({state:'hidden'});
  await page.locator('#week-picker').click();
  await page.locator('[data-u27-value="9"]').click();
  await page.locator('.tt-pager-current[data-pager-week="9"]').waitFor();
  await delay(page,340);
  assert.equal(await numberState(page),0);
  await page.locator('[data-u27-bell=timetable]').click();
  await page.locator(sheet).getByRole('heading',{name:'课程提醒'}).waitFor();
  await page.keyboard.press('Escape');await page.locator(sheet).waitFor({state:'hidden'});
  assert.deepEqual(faults,[]);
  await page.close();
}

async function previewControls(browser){
  const page=await browser.newPage({viewport:{width:1360,height:1000}});
  await page.goto(origin+'/u27');
  const frame=page.frameLocator('iframe');
  await frame.locator('#classrooms-panel').waitFor();
  assert.equal(await frame.locator('body').evaluate(()=>innerWidth),360);
  await page.getByRole('button',{name:'黑白',exact:true}).click();
  await frame.locator('html[data-style=mono][data-theme=light]').waitFor();
  await page.getByRole('button',{name:'深色',exact:true}).click();
  await frame.locator('html[data-style=mono][data-theme=dark]').waitFor();
  await page.getByRole('button',{name:'电脑 1280px',exact:true}).click();
  assert.equal(await frame.locator('body').evaluate(()=>innerWidth),1280);
  await page.close();
}

const linear=value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4;
function contrast(a,b){
  const l=value=>(value.match(/\d+/g)||[]).slice(0,3).reduce((sum,rgb,i)=>sum+[.2126,.7152,.0722][i]*linear(Number(rgb)/255),0);
  const [first,second]=[l(a),l(b)].sort((x,y)=>y-x);
  return (first+.05)/(second+.05);
}
async function contrastCheck(browser,theme){
  const {page}=await setup(browser,{style:'mono',theme});
  const result={};
  const style=selector=>page.locator(selector).first().evaluate(node=>{
    const {backgroundColor,borderTopColor,color,borderTopWidth,borderBottomWidth}=getComputedStyle(node);
    return {fill:backgroundColor,line:borderTopColor,ink:color,top:borderTopWidth,bottom:borderBottomWidth};
  });
  const fill=await style(room),empty=await style('.mobile-room-page .room-unavailable');
  result.freeVsUnavailable=contrast(fill.fill,empty.fill);
  result.freeEdge=contrast(fill.line,fill.fill);result.freeInk=contrast(fill.ink,fill.fill);
  await tap(page,room);
  const bubbleCss=await style(bubble);
  result.bubble=contrast(bubbleCss.line,bubbleCss.fill);
  await page.keyboard.press('Escape');await page.locator(bubble).waitFor({state:'hidden'});
  await tap(page,'#mobile-building-picker');
  const menuCss=await style(menu),selected=await style('.u27-menu [aria-checked=true]');
  result.menu=contrast(menuCss.line,menuCss.fill);result.menuSelected=contrast(menuCss.line,selected.fill);
  await page.keyboard.press('Escape');await page.locator(menu).waitFor({state:'hidden'});
  await tap(page,'.mobile-all-rooms');
  const sheetCss=await style(sheet),rowCss=await style('.u27-room-row');
  result.sheet=contrast(sheetCss.line,sheetCss.fill);result.roomRow=contrast(rowCss.line,rowCss.fill);
  await page.keyboard.press('Escape');await page.locator(sheet).waitFor({state:'hidden'});
  await page.locator('#tab-exams').click();await page.locator('#exams-panel').waitFor();
  await tap(page,'[data-exam-week="8"]');
  const weekCss=await style('#exam-week-card');
  result.examWeekCard=contrast(weekCss.line,weekCss.fill);
  assert.ok(Object.values(result).every(value=>value>=3),JSON.stringify({theme,...result}));
  assert.ok(result.freeInk>=4.5);
  assert.equal(rowCss.top,'1px');
  await page.close();
  return result;
}

async function trace(browser,kind){
  const {page}=await setup(browser,{view:kind==='bubble'?'classrooms':'timetable'});
  const source=kind==='bubble'?room:course;
  if(kind==='sheet'){await tap(page,source);await delay(page,300);}
  else {await page.locator(source).first().scrollIntoViewIfNeeded();await delay(page,450);}
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Tracing.start',{categories:'devtools.timeline,blink.user_timing,disabled-by-default-devtools.timeline,cc',transferMode:'ReturnAsStream'});
  if(kind==='sheet')await page.getByRole('button',{name:'详情',exact:true}).click();
  else await page.locator(source).first().click();
  await delay(page,530);
  await page.keyboard.press('Escape');
  await page.locator(kind==='bubble'?bubble:sheet).waitFor({state:'hidden'});
  const completed=new Promise(resolve=>cdp.on('Tracing.tracingComplete',resolve));
  await cdp.send('Tracing.end');
  const {stream}=await completed;
  let data='',part;
  do{part=await cdp.send('IO.read',{handle:stream});data+=part.base64Encoded?Buffer.from(part.data,'base64').toString():part.data;}while(!part.eof);
  await cdp.send('IO.close',{handle:stream});
  const events=JSON.parse(data).traceEvents;
  writeFileSync(join(out,`trace-${kind}.json`),data);
  const summary={};
  for(const phase of ['open','close']){
    const points=Object.fromEntries(['mount','start','end'].map(key=>[key,events.find(event=>event.name===`u27:${kind}:${phase}:${key}`)]));
    const {start,end,mount}=points;
    assert.ok(start&&end&&mount);
    const inspect=(from,to)=>Object.fromEntries(['Layout','Paint','RasterTask','UpdateLayoutTree','DrawLayers.FrameViewerTracing'].map(name=>[name,events.filter(event=>event.ts>=from&&event.ts<to&&event.ph==='X'&&event.name===name).length]));
    summary[phase]={motionMs:(end.ts-start.ts)/1000,setup:inspect(mount.ts,start.ts),movement:inspect(start.ts,end.ts)};
  }
  await page.close();
  return summary;
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try{
    if(process.env.U27_TRACE_ONLY!=='1'){
      for(const style of ['warm','mono'])await captureTheme(browser,style);
      const desktop=await setup(browser,{view:'timetable',width:1280});
      await tap(desktop.page,course);await desktop.page.getByRole('button',{name:'详情',exact:true}).click();await delay(desktop.page,420);
      assert.equal((await desktop.page.locator(sheet).boundingBox()).width,360);
      await still(desktop.page,'desktop-course-sheet');await desktop.page.close();
      await interaction(browser);
      await previewControls(browser);
      const contrastReport={light:await contrastCheck(browser,'light'),dark:await contrastCheck(browser,'dark')};
      writeFileSync(join(out,'contrast.json'),JSON.stringify(contrastReport,null,2)+'\n');
    }
    const report={browser:browser.version(),bubble:await trace(browser,'bubble'),courseSheet:await trace(browser,'sheet')};
    writeFileSync(join(out,'performance.json'),JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report));
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
