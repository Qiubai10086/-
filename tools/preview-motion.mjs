// Preview-only observation. Never imported by the real website.
const records=[];
const r1Samples=[0,80,160,240,320],glowSamples=[0,120,240,360,480];
const samples=[...new Set([...r1Samples,...glowSamples,700,840])].sort((a,b)=>a-b);
const identities=new WeakMap();let identitySequence=0;
const identity=element=>{if(!element)return null;if(!identities.has(element))identities.set(element,++identitySequence);return identities.get(element);};
const rect=element=>{if(!element)return null;const r=element.getBoundingClientRect();return {top:r.top,left:r.left,width:r.width,height:r.height};};
const top=selector=>document.querySelector(selector)?.getBoundingClientRect().top??null;
const timingValue=value=>value!==null&&typeof value==='object'?String(value):value;
const animationDetails=element=>(element?.getAnimations({subtree:true})??[]).map(a=>{
  const timing=a.effect.getTiming();
  return {currentTime:timingValue(a.currentTime),playState:a.playState,duration:timingValue(timing.duration),delay:timingValue(timing.delay),easing:timing.easing,progress:timingValue(a.effect.getComputedTiming().progress),frames:a.effect.getKeyframes().map(({opacity,transform,filter,borderRadius,offset})=>({opacity,transform,filter,borderRadius,offset}))};
});
const observed=element=>element?{nodeId:identity(element),rect:rect(element)}:null;
const visible=element=>Boolean(element&&!element.closest('[data-view-exit]')&&!element.hidden&&element.getBoundingClientRect().width&&element.getBoundingClientRect().height&&getComputedStyle(element).visibility!=='hidden');
function examSnapshot(){
  const heading=document.querySelector('#exam-heading'),distribution=document.querySelector('#exam-distribution'),next=document.querySelector('#exam-next'),months=document.querySelector('#exam-months');
  const filters=[...document.querySelectorAll('[data-exam-filter]')].map(element=>({value:element.dataset.examFilter,text:element.textContent,selected:element.getAttribute('aria-pressed')==='true'||element.getAttribute('aria-selected')==='true'}));
  const headingText=heading?.textContent??'',upcoming=headingText.match(/(\d+)\s*场未考/);
  const updated=document.querySelector('#exams-updated'),error=document.querySelector('#exams-error');
  return {visible:visible(heading),heading:{...observed(heading),text:headingText},distribution:observed(distribution),next:{...observed(next),title:next?.querySelector('.exam-next-copy strong,h2,h3')?.textContent??null,summary:next?.innerText??null},months:{...observed(months),animations:animationDetails(months),rows:[...months?.querySelectorAll('[data-exam-detail]')??[]].map(element=>({index:element.dataset.examDetail,text:element.textContent,...rect(element)}))},filters,filter:filters.find(item=>item.selected)?.value??null,displayedRows:months?.querySelectorAll('[data-exam-detail]').length??0,totalUpcoming:upcoming?Number(upcoming[1]):null,updated:{text:updated?.textContent??null,visible:visible(updated)},error:{text:error?.textContent??null,visible:visible(error)}};
}
function snapshot(){
  const panel=document.querySelector('[role="tabpanel"]:not([hidden])');
  const columns=panel?.querySelector('.tt-pager-current .x-grid, #classroom-grid .x-grid');
  const controls=document.querySelector(panel?.id==='classrooms-panel'?'#classroom-tools':panel?.id==='exams-panel'?'#exams-tools':'#timetable-tools');
  const rects={header:rect(document.querySelector('.x-top')),tabs:rect(document.querySelector('.x-tabs')),content:rect(document.querySelector('.x-panes')),controls:rect(controls),grid:rect(columns)};
  const host=document.querySelector('.tt-panel-host[open]'),sheet=host?.querySelector('.tt-course-sheet');
  let detail=null;
  if(sheet){
    const style=getComputedStyle(host),r=host.getBoundingClientRect();
    detail={sheetId:identity(sheet),title:sheet.querySelector('h2')?.textContent,modal:host.getAttribute('aria-modal'),position:style.position,top:style.top,right:style.right,bottom:style.bottom,width:r.width,radius:getComputedStyle(sheet).borderRadius,animations:animationDetails(sheet)};
  }
  const axisHost=document.querySelector('#shared-schedule-axis');
  const axis=axisHost?{nodeId:identity(axisHost),visible:!axisHost.hidden&&getComputedStyle(axisHost).display!=='none',rect:rect(axisHost),grid:rect(axisHost.querySelector('.x-grid')),rows:[...axisHost.querySelectorAll('.x-p')].map(element=>({nodeId:identity(element),period:Number(element.querySelector('b')?.textContent),...rect(element)}))}:null;
  const glowElement=document.querySelector('.x-bgl .a');
  let glow=null;
  if(glowElement){
    const style=getComputedStyle(glowElement),transform=style.transform;
    const translateX=transform==='none'?0:new DOMMatrixReadOnly(transform).m41;
    glow={transform,translateX,centerOffsetX:translateX+parseFloat(style.width)/2,targetOffset:style.getPropertyValue('--glow-x'),width:style.width,height:style.height,left:style.left,top:style.top,filter:style.filter,color:style.backgroundColor,pointerEvents:getComputedStyle(glowElement.parentElement).pointerEvents,transitionProperty:style.transitionProperty,transitionDuration:style.transitionDuration,transitionTimingFunction:style.transitionTimingFunction,animations:animationDetails(glowElement)};
  }
  const cards=[...panel?.querySelectorAll('.x-glass')??[]].filter(visible).map(element=>({...observed(element),id:element.id,className:element.className}));
  const numbers=[...document.querySelectorAll('[data-odo-key]')].filter(visible).map(element=>({...observed(element),key:element.dataset.odoKey,value:element.dataset.odoValue,moving:element.hasAttribute('data-odo-moving'),animations:animationDetails(element)}));
  const next=document.querySelector('#timetable-next'),line=document.querySelector('.room-now');
  const polish={cards,numbers,next:visible(next)?{...observed(next),text:next.innerText,progress:getComputedStyle(next).getPropertyValue('--lesson-progress')}:null,gridBottom:columns?columns.getBoundingClientRect().bottom:null,flip:observed(document.querySelector('.tt-exam-flip')),flipAnimations:animationDetails(document.querySelector('.tt-exam-flip')),roomLine:visible(line)?{...observed(line),text:line.textContent}:null,roomHeaders:[...document.querySelectorAll('[data-room-header]')].map(e=>({code:e.dataset.roomHeader,state:e.dataset.timeState,text:e.innerText,rect:rect(e)}))};
  return {header:top('.x-top'),tabs:top('.x-tabs'),content:top('.x-panes'),grid:rects.grid?.top??null,background:top('.x-bgl'),scrollY,viewport:{width:innerWidth,height:innerHeight},rects,detail,axis,glow,polish,exam:examSnapshot(),reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,visiblePanels:[...document.querySelectorAll('[role="tabpanel"]:not([hidden])')].map(e=>e.id),animations:animationDetails(panel),columns:columns?{nodeId:identity(columns),rect:rect(columns),headers:[...columns.querySelectorAll('.x-dh')].map(element=>({text:element.textContent,...rect(element)})),animations:animationDetails(columns)}:null};
}
function start(name,before,began){
  const record={name,before,r1Samples,glowSamples,frames:[]};records.push(record);
  const publish=()=>parent.postMessage({type:'hark-motion-evidence',records},location.origin);
  function read(ms){
    record.frames.push({ms,actualMs:performance.now()-began,r1Sample:r1Samples.includes(ms),glowSample:glowSamples.includes(ms),...snapshot()});
    publish();
  }
  // Read after all handlers for this real event, before the next painted frame.
  queueMicrotask(()=>{
    read(0);
    for(const ms of samples.slice(1))setTimeout(()=>read(ms),Math.max(0,ms-(performance.now()-began)));
    const finite=document.getAnimations().filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime));
    Promise.allSettled([...finite.map(a=>a.finished),new Promise(resolve=>setTimeout(resolve,Math.max(0,840-(performance.now()-began))))]).then(()=>{
      record.settled={actualMs:performance.now()-began,...snapshot(),week:document.querySelector('#week-label')?.textContent,range:document.querySelector('#week-range')?.textContent,headers:[...document.querySelectorAll('.tt-pager-current .x-dh')].map(e=>e.textContent),courses:[...document.querySelectorAll('.tt-pager-current [data-course]')].map(e=>e.getAttribute('aria-label')),arrangements:document.querySelector('#timetable-arrangements')?.innerText,progress:document.querySelector('#week-progress')?.getAttribute('aria-valuenow')};publish();
    });
  });
}
const captured=new WeakMap();
function identify(event){
  const target=event.target;
  if(event.type==='keydown')return event.key==='Escape'&&document.querySelector('.tt-panel-host[open]')?'panel-escape-close':'';
  if(event.type==='pointerup'){
    if(target.closest('[data-room-time-handle]'))return 'room-time-release';
    if(target.closest('.tt-pager'))return 'week-pointerup';
    if(target.closest('.tt-course-top'))return 'detail-pointerup';
    return '';
  }
  const filter=target.closest('[data-exam-filter]');if(filter)return 'exam-filter-'+filter.dataset.examFilter;
  if(target.closest('.room-return-now'))return 'room-return-now';
  const exam=target.closest('[data-exam-detail]');if(exam)return 'exam-detail-open';
  const tab=target.closest('.x-tab');if(tab)return 'tab-'+tab.id;
  if(target.closest('#week-next'))return 'week-next';
  if(target.closest('#week-prev'))return 'week-prev';
  if(target.closest('#week-picker'))return 'week-panel-open';
  if(target.closest('[data-pick-week]'))return 'week-panel-select';
  if(target.closest('[data-detail-handle]'))return 'detail-detent';
  if(target.closest('[data-close-panel],.tt-panel-scrim'))return 'panel-close';
  if(target.closest('[data-course]'))return 'detail-open';
  if(target.closest('#rooms-prev'))return 'rooms-prev';
  if(target.closest('#rooms-next'))return 'rooms-next';
  if(target.closest('[data-room-detail]'))return 'room-detail-open';
  if(target.closest('[data-room-favorite]'))return 'room-favorite';
  if(target.closest('#timetable-refresh,#exams-refresh,#refresh'))return 'refresh';
  const desktop=document.querySelector('.tt-panel-host.is-desktop-panel[open]');
  if(desktop&&!desktop.contains(target))return 'desktop-outside-close';
  return '';
}
const seenNumbers=new WeakSet();
new MutationObserver(()=>{
  for(const element of document.querySelectorAll('[data-odo-moving]')){
    if(seenNumbers.has(element)||!visible(element))continue;seenNumbers.add(element);
    start('number-'+element.dataset.odoKey,snapshot(),performance.now());
  }
}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-odo-moving']});
for(const kind of ['click','pointerup','keydown']){
  document.addEventListener(kind,event=>{const name=identify(event);if(name)captured.set(event,{name,before:snapshot(),began:performance.now()});},true);
  document.addEventListener(kind,event=>{const found=captured.get(event);if(found)start(found.name,found.before,found.began);});
}
