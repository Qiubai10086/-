import {classroomRows,classroomPage,schoolClock,classroomClockAtMinute,snapClassroomMinute,classroomTimeLabel,classroomStatusAt,CLASSROOM_TIMES} from './classrooms-data.mjs';
import {scheduleAxisHtml,periodRow} from './schedule-axis.mjs';
import {roomLabel} from './core.mjs';
import {createTimetablePanels} from './timetable.mjs';
import {odometerHtml,createOdometer} from './odometer.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function classroomGridHtml(page,building){
  const pinned=page.page===1?page.rows.filter(r=>r.group===0).length:0;
  const headers=Array.from({length:10},(_,i)=>{
    const room=page.rows[i],separator=pinned>0&&i===pinned;
    return `<div data-room-header="${room?esc(room.code):''}" class="x-dh room-col-${i}${separator?' room-separator':''}">${room?`<b><button type="button" data-room-detail="${esc(room.code)}" title="${esc(room.name)}" aria-label="${esc(room.name)}，查看教室详情">${room.favorite?'★ ':''}${esc(roomLabel(room.name,building))}</button></b><small class="room-capacity">${room.capacity!==null&&room.capacity!==undefined&&room.capacity!==''?`${esc(room.capacity)} 座`:'&nbsp;'}</small><small class="room-time-status" hidden></small>`:'<b aria-hidden="true"></b><small aria-hidden="true">&nbsp;</small>'}</div>`;
  }).join('');
  const blocks=page.rows.map((room,i)=>room.spans.map(span=>{
    const size=periodRow(span.end)-periodRow(span.start)+1;
    const state=span.free?span.matches?'room-free':'room-short':span.known?'room-unavailable':'room-unknown';
    const description=span.free?span.matches?'空闲':'空闲但不足所选长度':span.known?'学校未返回空闲':'未知';
    return `<button type="button" class="x-c room-window ${state} room-col-${i} tt-start-${span.start} tt-length-${size}" data-room-detail="${esc(room.code)}" data-span-start="${span.start}" data-span-end="${span.end}" aria-label="${esc(room.name)}，第${span.start}–${span.end}节，${description}，查看详情"><span class="n">${span.free?`${span.start===span.end?span.start:`${span.start}–${span.end}`}节`:span.known?'':'未知'}</span></button>`;
  }).join('')).join('');
  return `<div class="x-page room-schedule"><div class="x-grid"><div class="tt-corner"></div>${headers}${scheduleAxisHtml()}<div class="x-band tt-lunch">午休</div><div class="x-band tt-evening">晚间</div>${blocks}${pinned>0&&pinned<page.rows.length?`<div class="room-divider room-col-${pinned} tt-start-1 tt-length-14" aria-hidden="true"></div>`:''}</div><div class="room-now" data-room-time-handle hidden><span class="tt-course-tag">现在</span></div></div>`;
}

export function createClassroomsView(){
  const $=id=>document.getElementById(id),favoriteKey='cev-favorite-rooms-v1';
  let saved=[];try{saved=JSON.parse(localStorage.getItem(favoriteKey)||'[]');}catch{}
  const favorites=new Set(Array.isArray(saved)?saved.filter(code=>typeof code==='string'):[]);
  let detailCode='',clockState='',selectedMinute=null,drag=null,snapMotion=[];
  const freeNumbers=createOdometer();
  const panels=createTimetablePanels({focusFallback:()=>$('classroom-grid').querySelector(`[data-room-detail="${CSS.escape(detailCode)}"]`)||$('tab-classrooms')});
  let state,rows=[],page=1;
  const desktop=globalThis.matchMedia('(min-width:900px)');
  const reducedMotion=globalThis.matchMedia('(prefers-reduced-motion: reduce)');
  reducedMotion.addEventListener('change',event=>{if(event.matches)stopSnap();});
  function cancel(){panels.closeAll({immediate:true});finishDrag(true);stopSnap();freeNumbers.settle();axisHandle()?.setAttribute('hidden','');}
  function axisHandle(){return document.querySelector('#shared-schedule-axis [data-room-time-handle]');}
  function ensureHandle(){
    const host=document.querySelector('#shared-schedule-axis .x-page');
    if(!host)return null;
    let handle=axisHandle();
    if(!handle){handle=document.createElement('button');handle.type='button';handle.className='tt-course-tag room-axis-time-handle';handle.dataset.roomTimeHandle='';handle.textContent='↕';handle.setAttribute('aria-label','上下拖动查看教室时间');handle.hidden=true;host.append(handle);}
    return handle;
  }
  function active(){return desktop.matches&&!$('classrooms-panel').hidden;}
  function inspectClock(){
    const now=schoolClock(new Date(),state?.date);
    if(selectedMinute!==null)return classroomClockAtMinute(selectedMinute,state?.date);
    if(!now.isToday)return classroomClockAtMinute(480,state?.date);
    return now;
  }
  function stopSnap(){for(const animation of snapMotion)animation.cancel();snapMotion=[];}

  function render(next=state){
    if(!next)return;
    if(state&&(state.date!==next.date||state.building!==next.building)){page=1;selectedMinute=null;finishDrag(true);}
    state=next;
    const clock=schoolClock(new Date(),next.date);clockState=`${clock.date}|${clock.phase}|${clock.period}|${clock.nextPeriod}`;
    rows=classroomRows(next.periods,{minimum:next.minimum,favorites,clock});
    const current=classroomPage(rows,page,10);page=current.page;
    $('classroom-grid').innerHTML=classroomGridHtml(current,next.building);
    $('rooms-page').textContent=`${current.page} / ${current.totalPages}`;
    $('rooms-prev').disabled=page<=1;$('rooms-next').disabled=page>=current.totalPages;
    if(!rows.length)$('rooms-page').textContent=Object.keys(next.periods).length===12?'暂无符合条件的教室':'等待读取完整结果';
    updateNow(inspectClock());
  }
  function geometry(){
    const schedule=$('classroom-grid').querySelector('.room-schedule');if(!schedule)return null;
    const root=schedule.getBoundingClientRect(),anchors=[];
    for(let p=1;p<=12;p++){
      const cell=schedule.querySelector(`.x-p.tt-start-${p}`)?.getBoundingClientRect();if(!cell)return null;
      const mins=CLASSROOM_TIMES[p-1].map(value=>Number(value.slice(0,2))*60+Number(value.slice(3)));
      anchors.push({minute:mins[0],y:cell.top-root.top},{minute:mins[1],y:cell.bottom-root.top});
    }
    return {root,anchors};
  }
  function yAtMinute(minute,g=geometry()){
    if(!g)return null;
    const points=g.anchors;if(minute<=points[0].minute)return points[0].y;
    for(let i=1;i<points.length;i++)if(minute<=points[i].minute){const a=points[i-1],b=points[i];return a.y+(b.y-a.y)*(minute-a.minute)/(b.minute-a.minute);}
    return points.at(-1).y;
  }
  function minuteAtPointer(clientY){
    const g=geometry();if(!g)return null;
    const y=clientY-g.root.top,points=g.anchors;if(y<=points[0].y)return points[0].minute;
    for(let i=1;i<points.length;i++)if(y<=points[i].y){const a=points[i-1],b=points[i];return Math.round(a.minute+(b.minute-a.minute)*(y-a.y)/(b.y-a.y));}
    return points.at(-1).minute;
  }
  function updateNow(clock=inspectClock()){
    const grid=$('classroom-grid'),line=grid.querySelector('.room-now'),handle=ensureHandle();
    if(!line||!desktop.matches){if(handle)handle.hidden=true;return;}
    const inspecting=selectedMinute!==null||!clock.isToday;
    const y=yAtMinute(clock.minute),g=geometry();if(!g||y===null)return;
    const now=schoolClock(new Date(),state?.date);
    const lineVisible=Boolean(clock.line)||inspecting;
    line.hidden=!lineVisible;line.style.top=`${y}px`;
    line.querySelector('span').textContent=inspecting?classroomTimeLabel(clock.minute):`现在 ${classroomTimeLabel(clock.minute)}`;
    line.setAttribute('aria-label',`上下拖动查看教室时间，${classroomTimeLabel(clock.minute)}`);
    if(handle){
      const handleRoot=handle.parentElement.getBoundingClientRect();
      handle.hidden=!active();handle.style.top=`${g.root.top+y-handleRoot.top}px`;
      const labels=document.querySelector('#shared-schedule-axis .x-p b');
      if(labels)handle.style.left=`${labels.getBoundingClientRect().right-handleRoot.left}px`;
      handle.setAttribute('aria-label',`上下拖动查看教室时间，${classroomTimeLabel(clock.minute)}`);
    }
    const bar=$('classroom-time-bar');
    if(bar){
      if(!bar.querySelector('.room-bar-clock')){
        bar.innerHTML='<span class="tt-next-copy"><i class="tt-course-dot" aria-hidden="true"></i><span class="room-bar-clock"></span><span>· 空闲 </span><span class="tt-next-minutes room-bar-count"></span><span> 间</span></span><button type="button" class="room-return-now" hidden>回到现在</button>';
        bar.querySelector('.room-return-now').addEventListener('click',()=>{selectedMinute=null;stopSnap();render();});
      }
      const clockText=clock.phase==='after'?'今天课已结束':clock.phase==='break'?`${classroomTimeLabel(clock.minute)} ${clock.nextPeriod===5?'午休':'课间'} · 按第${clock.nextPeriod}节`:`${inspecting?'':'现在 '}${classroomTimeLabel(clock.minute)}`;
      bar.querySelector('.room-bar-clock').textContent=clockText;
      const count=rows.filter(room=>classroomStatusAt(room,clock).state==='free').length;
      const number=bar.querySelector('.room-bar-count');
      if(number.dataset.count!==String(count)){number.innerHTML=odometerHtml(count,'room-free-count');number.dataset.count=String(count);}
      bar.querySelector('.room-return-now').hidden=selectedMinute===null;
      bar.hidden=false;freeNumbers.mount(bar,{active:active()});
    }
    for(const block of grid.querySelectorAll('.room-window')){
      const r=block.getBoundingClientRect(),cut=Math.max(0,Math.min(r.height,y-(r.top-g.root.top))),label=block.querySelector('.n');
      block.style.opacity='1';
      block.style.maskImage=lineVisible?`linear-gradient(to bottom,rgba(0,0,0,.3) 0px,rgba(0,0,0,.3) ${cut}px,#000 ${cut}px,#000 100%)`:'none';
      if(!lineVisible)block.style.opacity=['past','after'].includes(now.phase)?'.3':'1';
      if(block.classList.contains('room-free')||block.classList.contains('room-short')){
        const crossing=cut>0&&cut<r.height;
        label.hidden=lineVisible&&(cut>=r.height||(crossing&&r.height-cut<28));
        label.style.position=crossing?'absolute':'';label.style.top=crossing?`${cut+6}px`:'';label.style.left=crossing?'0':'';label.style.right=crossing?'0':'';
      }
    }
    for(const header of grid.querySelectorAll('[data-room-header]')){
      const room=rows.find(row=>row.code===header.dataset.roomHeader);if(!room)continue;
      const status=classroomStatusAt(room,clock),text=header.querySelector('.room-time-status');
      text.hidden=false;text.textContent=status.state==='free'?status.text.replace(/^空闲至\s*/, '至'):status.text;
      header.title=status.text;
      header.dataset.timeState=status.state;header.classList.add('room-has-time-status');
    }
  }
  function finishDrag(cancelled=false){
    if(!drag)return;
    const currentDrag=drag;drag=null;
    try{currentDrag.target.releasePointerCapture(currentDrag.id);}catch{}
    if(cancelled)return;
    const line=$('classroom-grid').querySelector('.room-now'),handle=axisHandle();
    const before=[line,handle].map(element=>element?.getBoundingClientRect().top);
    selectedMinute=snapClassroomMinute(selectedMinute);updateNow();
    if(reducedMotion.matches)return;
    [line,handle].forEach((element,index)=>{
      if(!element||element.hidden)return;const offset=before[index]-element.getBoundingClientRect().top;
      const base=getComputedStyle(element).transform;
      const animation=element.animate([{transform:`translateY(${offset}px) ${base==='none'?'':base}`},{transform:base}],{duration:200,easing:'cubic-bezier(.32,.72,0,1)'});
      animation.finished.catch(()=>{});snapMotion.push(animation);
    });
  }
  document.addEventListener('pointerdown',event=>{
    const target=event.target.closest('[data-room-time-handle]');
    if(!target||!active()||event.button!==0)return;
    const minute=minuteAtPointer(event.clientY);if(minute===null)return;
    event.preventDefault();stopSnap();selectedMinute=minute;drag={id:event.pointerId,target};target.setPointerCapture(event.pointerId);updateNow();
  });
  document.addEventListener('pointermove',event=>{
    if(!drag||drag.id!==event.pointerId)return;
    const minute=minuteAtPointer(event.clientY);if(minute!==null){selectedMinute=minute;updateNow();}
  });
  document.addEventListener('pointerup',event=>{if(drag?.id===event.pointerId)finishDrag();});
  document.addEventListener('pointercancel',event=>{if(drag?.id===event.pointerId)finishDrag(true);});
  function showRoom(code,trigger){
    const room=rows.find(row=>row.code===code);if(!room)return;detailCode=code;
    panels.openRoom({room,date:state.date,cacheMode:state.cacheMode,availabilityLabel:classroomStatusAt(room,inspectClock()).text,trigger,onFavorite:()=>{
      if(favorites.has(code))favorites.delete(code);else favorites.add(code);
      try{localStorage.setItem(favoriteKey,JSON.stringify([...favorites]));}catch{/* Availability still works without local storage. */}
      render();showRoom(code,$('classroom-grid').querySelector(`[data-room-detail="${CSS.escape(code)}"]`));
    }});
  }
  $('classroom-grid').addEventListener('click',event=>{
    const target=event.target.closest('[data-room-detail]');if(target)showRoom(target.dataset.roomDetail,target);
  });
  for(const [id,delta] of [['rooms-prev',-1],['rooms-next',1]])$(id).addEventListener('click',()=>{
    page+=delta;render();
    if(!globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches)$('classroom-grid').animate([{opacity:0},{opacity:1}],{duration:140,easing:'cubic-bezier(.32,.72,0,1)'});
  });
  desktop.addEventListener('change',()=>{cancel();if(!desktop.matches)selectedMinute=null;updateNow();});
  if(globalThis.ResizeObserver)new ResizeObserver(()=>updateNow()).observe($('classroom-grid'));
  // Update only the visible foreground view; school data is never polled here.
  setInterval(()=>{
    if(document.hidden||$('classrooms-panel').hidden||!state)return;
    const clock=schoolClock(new Date(),state.date);
    if(selectedMinute!==null||!clock.isToday)updateNow();else if(clockState!==`${clock.date}|${clock.phase}|${clock.period}|${clock.nextPeriod}`)render();else updateNow(clock);
  },60000);
  return {render,cancel,refreshTime:updateNow};
}
