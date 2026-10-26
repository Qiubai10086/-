// Preview-only observation. Never imported by the real website.
const records=[];
const samples=[0,80,160,240,320];
const top=selector=>document.querySelector(selector)?.getBoundingClientRect().top??null;
const sheets=new WeakMap();let sheetSequence=0;
const snapshot=()=>{
  const rects={};
  for(const [name,selector] of Object.entries({header:'.x-top',tabs:'.x-tabs',controls:'#timetable-tools',grid:'#timetable-results'})){
    const r=document.querySelector(selector)?.getBoundingClientRect();rects[name]=r?{top:r.top,left:r.left}:null;
  }
  const host=document.querySelector('.tt-panel-host[open]'),sheet=host?.querySelector('.tt-course-sheet');
  let detail=null;
  if(sheet){
    if(!sheets.has(sheet))sheets.set(sheet,++sheetSequence);
    const style=getComputedStyle(host),r=host.getBoundingClientRect();
    detail={sheetId:sheets.get(sheet),title:sheet.querySelector('h2')?.textContent,modal:host.getAttribute('aria-modal'),position:style.position,top:style.top,right:style.right,bottom:style.bottom,width:r.width,radius:getComputedStyle(sheet).borderRadius,animations:sheet.getAnimations({subtree:true}).map(a=>({duration:a.effect.getTiming().duration,easing:a.effect.getTiming().easing,frames:a.effect.getKeyframes().map(({opacity,transform})=>({opacity,transform}))}))};
  }
  return {header:top('.x-top'),tabs:top('.x-tabs'),content:top('.x-panes'),grid:top('#timetable-results'),background:top('.x-bgl'),scrollY,viewport:{width:innerWidth,height:innerHeight},rects,detail};
};
function start(name,before){
  const began=performance.now(),record={name,before,frames:[]};records.push(record);
  const publish=()=>parent.postMessage({type:'hark-motion-evidence',records},location.origin);
  function read(ms){
    const panel=document.querySelector('[role="tabpanel"]:not([hidden])');
    record.frames.push({ms,actualMs:performance.now()-began,...snapshot(),visiblePanels:[...document.querySelectorAll('[role="tabpanel"]:not([hidden])')].map(e=>e.id),animations:panel?.getAnimations().map(a=>({frames:a.effect.getKeyframes().map(({opacity,transform})=>({opacity,transform})),duration:a.effect.getTiming().duration,easing:a.effect.getTiming().easing}))??[]});
    if(ms===320)publish();
  }
  read(0);for(const ms of samples.slice(1))setTimeout(()=>read(ms),ms);
  Promise.allSettled(document.getAnimations().filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished)).then(()=>{
    record.settled={...snapshot(),week:document.querySelector('#week-label')?.textContent,range:document.querySelector('#week-range')?.textContent,headers:[...document.querySelectorAll('.tt-pager-current .x-dh')].map(e=>e.textContent),courses:[...document.querySelectorAll('.tt-pager-current [data-course]')].map(e=>e.getAttribute('aria-label')),arrangements:document.querySelector('#timetable-arrangements')?.innerText,progress:document.querySelector('#week-progress')?.getAttribute('aria-valuenow')};publish();
  });
}
const captured=new WeakMap();
function identify(event){
  const target=event.target;
  if(event.type==='keydown')return event.key==='Escape'&&document.querySelector('.tt-panel-host[open]')?'panel-escape-close':'';
  if(event.type==='pointerup'){
    if(target.closest('.tt-pager'))return 'week-pointerup';
    if(target.closest('.tt-course-top'))return 'detail-pointerup';
    return '';
  }
  const tab=target.closest('.x-tab');if(tab)return 'tab-'+tab.id;
  if(target.closest('#week-next'))return 'week-next';
  if(target.closest('#week-prev'))return 'week-prev';
  if(target.closest('#week-picker'))return 'week-panel-open';
  if(target.closest('[data-pick-week]'))return 'week-panel-select';
  if(target.closest('[data-detail-handle]'))return 'detail-detent';
  if(target.closest('[data-close-panel],.tt-panel-scrim'))return 'panel-close';
  if(target.closest('[data-course]'))return 'detail-open';
  if(target.closest('#timetable-refresh,#exams-refresh,#refresh'))return 'refresh';
  const desktop=document.querySelector('.tt-panel-host.is-desktop-panel[open]');
  if(desktop&&!desktop.contains(target))return 'desktop-outside-close';
  return '';
}
for(const kind of ['click','pointerup','keydown']){
  document.addEventListener(kind,event=>{const name=identify(event);if(name)captured.set(event,{name,before:snapshot()});},true);
  document.addEventListener(kind,event=>{const found=captured.get(event);if(found)start(found.name,found.before);});
}
