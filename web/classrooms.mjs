import {classroomRows,classroomPage,schoolClock} from './classrooms-data.mjs';
import {scheduleAxisHtml,periodRow} from './schedule-axis.mjs';
import {roomLabel} from './core.mjs';
import {createTimetablePanels} from './timetable.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function classroomGridHtml(page,building){
  const pinned=page.page===1?page.rows.filter(r=>r.group===0).length:0;
  const headers=Array.from({length:10},(_,i)=>{
    const room=page.rows[i],separator=pinned>0&&i===pinned;
    return `<div class="x-dh room-col-${i}${separator?' room-separator':''}">${room?`<b><button type="button" data-room-detail="${esc(room.code)}" title="${esc(room.name)}" aria-label="${esc(room.name)}，查看教室详情">${room.favorite?'★ ':''}${esc(roomLabel(room.name,building))}</button></b><small>${room.capacity!==null&&room.capacity!==undefined&&room.capacity!==''?`${esc(room.capacity)} 座`:'&nbsp;'}</small>`:'<b aria-hidden="true"></b><small aria-hidden="true">&nbsp;</small>'}</div>`;
  }).join('');
  const blocks=page.rows.map((room,i)=>room.spans.map(span=>{
    const size=periodRow(span.end)-periodRow(span.start)+1;
    const state=span.free?span.matches?'room-free':'room-short':span.known?'room-unavailable':'room-unknown';
    const description=span.free?span.matches?'空闲':'空闲但不足所选长度':span.known?'学校未返回空闲':'未知';
    return `<button type="button" class="x-c room-window ${state} room-col-${i} tt-start-${span.start} tt-length-${size}" data-room-detail="${esc(room.code)}" aria-label="${esc(room.name)}，第${span.start}–${span.end}节，${description}，查看详情"><span class="n">${span.free?`${span.start===span.end?span.start:`${span.start}–${span.end}`}节`:span.known?'':'未知'}</span></button>`;
  }).join('')).join('');
  return `<div class="x-page room-schedule"><div class="x-grid"><div class="tt-corner"></div>${headers}${scheduleAxisHtml()}<div class="x-band tt-lunch">午休</div><div class="x-band tt-evening">晚间</div>${blocks}${pinned>0&&pinned<page.rows.length?`<div class="room-divider room-col-${pinned} tt-start-1 tt-length-14" aria-hidden="true"></div>`:''}</div><div class="room-now" hidden><span class="tt-course-tag">现在</span></div></div>`;
}

export function createClassroomsView(){
  const $=id=>document.getElementById(id),favoriteKey='cev-favorite-rooms-v1';
  let saved=[];try{saved=JSON.parse(localStorage.getItem(favoriteKey)||'[]');}catch{}
  const favorites=new Set(Array.isArray(saved)?saved.filter(code=>typeof code==='string'):[]);
  let detailCode='',clockState='';
  const panels=createTimetablePanels({focusFallback:()=>$('classroom-grid').querySelector(`[data-room-detail="${CSS.escape(detailCode)}"]`)||$('tab-classrooms')});
  let state,rows=[],page=1;
  const desktop=globalThis.matchMedia('(min-width:900px)');
  function cancel(){panels.closeAll({immediate:true});}
  function render(next=state){
    if(!next)return;
    if(state&&(state.date!==next.date||state.building!==next.building))page=1;
    state=next;
    const clock=schoolClock(new Date(),next.date);clockState=`${clock.date}|${clock.phase}|${clock.period}|${clock.nextPeriod}`;
    rows=classroomRows(next.periods,{minimum:next.minimum,favorites,clock});
    const current=classroomPage(rows,page,10);page=current.page;
    $('classroom-grid').innerHTML=classroomGridHtml(current,next.building);
    $('rooms-page').textContent=`${current.page} / ${current.totalPages}`;
    $('rooms-prev').disabled=page<=1;$('rooms-next').disabled=page>=current.totalPages;
    if(!rows.length)$('rooms-page').textContent=Object.keys(next.periods).length===12?'暂无符合条件的教室':'等待读取完整结果';
    updateNow(clock);
  }
  function updateNow(clock=schoolClock(new Date(),state?.date)){
    const grid=$('classroom-grid'),line=grid.querySelector('.room-now');
    if(!line||!desktop.matches)return;
    if(!clock.line){
      line.hidden=true;
      for(const block of grid.querySelectorAll('.room-window')){block.style.maskImage='none';block.style.opacity=['past','after'].includes(clock.phase)?'.3':'1';}
      return;
    }
    const schedule=grid.querySelector('.room-schedule'),root=schedule.getBoundingClientRect();
    const p=clock.line.period??clock.line.afterPeriod;
    const cell=grid.querySelector(`.x-p.tt-start-${p}`)?.getBoundingClientRect();
    if(!cell)return;
    let y=cell.top-root.top+cell.height*(clock.line.period?clock.line.progress:1);
    if(clock.line.afterPeriod){
      const next=grid.querySelector(`.x-p.tt-start-${p+1}`)?.getBoundingClientRect();
      if(next)y+=(next.top-cell.bottom)*clock.line.progress;
    }
    line.hidden=false;line.style.top=`${y}px`;
    for(const block of grid.querySelectorAll('.room-window')){
      const r=block.getBoundingClientRect(),cut=Math.max(0,Math.min(r.height,y-(r.top-root.top)));
      block.style.opacity='1';
      block.style.maskImage=`linear-gradient(to bottom,rgba(0,0,0,.3) 0px,rgba(0,0,0,.3) ${cut}px,#000 ${cut}px,#000 100%)`;
    }
  }
  function showRoom(code,trigger){
    const room=rows.find(row=>row.code===code);if(!room)return;detailCode=code;
    panels.openRoom({room,date:state.date,cacheMode:state.cacheMode,trigger,onFavorite:()=>{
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
  desktop.addEventListener('change',()=>{cancel();updateNow();});
  if(globalThis.ResizeObserver)new ResizeObserver(()=>updateNow()).observe($('classroom-grid'));
  // Update only the visible foreground view; school data is never polled here.
  setInterval(()=>{
    if(document.hidden||$('classrooms-panel').hidden||!state)return;
    const clock=schoolClock(new Date(),state.date);
    if(clockState!==`${clock.date}|${clock.phase}|${clock.period}|${clock.nextPeriod}`)render();else updateNow(clock);
  },60000);
  return {render,cancel};
}
