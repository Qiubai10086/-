import {classroomRows,classroomPage,roomFilterEmptyMessage,orderedRoomBuildings,schoolClock,classroomClockAtMinute,snapClassroomMinute,classroomTimeLabel,classroomStatusAt,CLASSROOM_TIMES} from './classrooms-data.mjs';
import {scheduleAxisHtml,periodRow} from './schedule-axis.mjs';
import {roomLabel} from './core.mjs';
import {createTimetablePanels,reconcileRoomNodes,locationHtml,shortLocation,cleanRoomName,cleanLocation} from './timetable.mjs';
import {odometerHtml,createOdometer} from './odometer.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function desktopRoomColumns(availableWidth,longestLabelWidth){
  return Math.max(6,Math.min(10,Math.floor(availableWidth/(longestLabelWidth+6))));
}
export function classroomGridHtml(page,building,{columns=10,mobile=false}={}){
  let pinned=0;
  if(page.page===1)while(pinned<3&&page.rows[pinned]?.group===0)pinned++;
  const headers=Array.from({length:columns},(_,i)=>{
    const room=page.rows[i],separator=pinned>0&&i===pinned;
    if(mobile)return `<div data-room-header="${room?esc(room.code):''}" class="x-dh room-col-${i}${separator?' room-separator':''}">${room?`<button type="button" data-room-detail="${esc(room.code)}" title="${esc(cleanRoomName(room.name))}" aria-label="${esc(cleanRoomName(room.name))}，查看教室详情"><b>${room.favorite?'★ ':''}${locationHtml(roomLabel(cleanRoomName(room.name),building))}</b><small class="room-time-status" hidden></small></button>`:'<b aria-hidden="true"></b><small aria-hidden="true">&nbsp;</small>'}</div>`;
    return `<div data-room-header="${room?esc(room.code):''}" class="x-dh room-col-${i}${separator?' room-separator':''}">${room?`<b><button type="button" data-room-detail="${esc(room.code)}" title="${esc(cleanRoomName(room.name))}" aria-label="${esc(cleanRoomName(room.name))}，查看教室详情">${room.favorite?'★ ':''}${locationHtml(roomLabel(cleanRoomName(room.name),building))}</button></b><small class="room-capacity">${cleanLocation(room.capacity,'')?`${esc(cleanLocation(room.capacity,''))} 座`:'&nbsp;'}</small><small class="room-time-status" hidden></small>`:'<b aria-hidden="true"></b><small aria-hidden="true">&nbsp;</small>'}</div>`;
  }).join('');
  const blocks=page.rows.map((room,i)=>room.spans.map(span=>{
    const size=periodRow(span.end)-periodRow(span.start)+1;
    const state=span.free?span.matches?'room-free':'room-short':span.known?'room-unavailable':'room-unknown';
    const description=span.free?span.matches?'空闲':'空闲但不足所选长度':span.known?'学校未返回空闲':'未知';
    return `<button type="button" class="x-c room-window ${state} room-col-${i} tt-start-${span.start} tt-length-${size}" data-room-detail="${esc(room.code)}" data-span-start="${span.start}" data-span-end="${span.end}" aria-label="${esc(cleanRoomName(room.name))}，第${span.start}–${span.end}节，${description}，查看详情"><span class="n">${span.free?`${span.start===span.end?span.start:`${span.start}–${span.end}`}节`:span.known?'':'未知'}</span></button>`;
  }).join('')).join('');
  return `<div class="x-page room-schedule${mobile?' mobile-room-page':''}"${mobile?` data-mobile-room-page="${page.page}"`:columns!==10?` style="--room-columns:${columns}"`:''}><div class="x-grid"><div class="tt-corner"></div>${headers}${scheduleAxisHtml()}<div class="x-band tt-lunch">午休</div><div class="x-band tt-evening">晚间</div>${blocks}${pinned>0&&pinned<page.rows.length?`<div class="room-divider room-col-${pinned} tt-start-1 tt-length-14" aria-hidden="true"></div>`:''}</div><div class="room-now"${mobile?'':' data-room-time-handle'} hidden><span class="tt-course-tag">现在</span></div></div>`;
}


export function classroomMobilePagesHtml(rows,building){
  const totalPages=Math.max(1,Math.ceil(rows.length/4));
  const pages=Array.from({length:totalPages},(_,i)=>{
    const current=classroomPage(rows,i+1,4),html=classroomGridHtml(current,building,{columns:4,mobile:true});
    const headings=html.slice(html.indexOf('<div class="tt-corner">'),html.indexOf('<div class="x-p '));
    return {html,headings:`<div class="mobile-room-head-page" data-mobile-head-page="${i+1}">${headings}</div>`};
  });
  return `<div class="mobile-room-sticky"><div class="mobile-room-headings" aria-label="教室列头"><div class="mobile-room-head-track">${pages.map(p=>p.headings).join('')}</div></div></div><div class="mobile-room-pages" role="region" aria-label="左右滑动查看每页四间教室">${pages.map(p=>p.html).join('')}</div>`;
}

function copyRoomAttributes(node,desired,names){
  for(const name of names){
    const value=desired.getAttribute(name);
    if(node.getAttribute(name)!==value)node.setAttribute(name,value);
  }
}

function patchRoomHeadings(current,desired){
  const headers=parent=>[...parent.querySelectorAll(':scope > [data-room-header]')];
  reconcileRoomNodes(current,headers(current),headers(desired),node=>node.dataset.roomHeader||node.className,(node,next)=>{
    copyRoomAttributes(node,next,['class']);
    const button=node.querySelector('button'),nextButton=next.querySelector('button');
    if(!button||!nextButton)return;
    copyRoomAttributes(button,nextButton,['title','aria-label']);
    const name=button.querySelector('b'),nextName=nextButton.querySelector('b');
    if(name.innerHTML!==nextName.innerHTML)name.replaceChildren(...nextName.childNodes);
  },current.querySelector(':scope > .tt-corner').nextElementSibling);
}

function patchMobileRoomGrid(grid,html){
  const template=document.createElement('template');template.innerHTML=html;
  const patchPages=(selector,key,update)=>{
    const live=grid.querySelector(selector),next=template.content.querySelector(selector);
    reconcileRoomNodes(live,[...live.children],[...next.children],node=>node.dataset[key],update);
  };
  patchPages('.mobile-room-head-track','mobileHeadPage',patchRoomHeadings);
  patchPages('.mobile-room-pages','mobileRoomPage',(page,next)=>{
    const live=page.querySelector('.x-grid'),desired=next.querySelector('.x-grid');
    patchRoomHeadings(live,desired);
    const blocks=parent=>[...parent.querySelectorAll(':scope > .room-window')];
    const divider=live.querySelector('.room-divider'),newDivider=desired.querySelector('.room-divider');
    reconcileRoomNodes(live,blocks(live),blocks(desired),node=>node.dataset.roomDetail+'|'+node.dataset.spanStart,(node,wanted)=>{
      copyRoomAttributes(node,wanted,['class','data-span-end','aria-label']);
      if(node.firstElementChild.textContent!==wanted.firstElementChild.textContent)
        node.firstElementChild.textContent=wanted.firstElementChild.textContent;
    },divider);
    if(divider&&newDivider)copyRoomAttributes(divider,newDivider,['class']);
    else if(newDivider)live.append(newDivider);
    else divider?.remove();
  });
}

function miniClockPosition(clock){
  return Math.max(0,Math.min(12,clock.position??(clock.phase==='after'?12:0)))/12;
}
function updateRoomListClock(clock){
  const position=miniClockPosition(clock);
  for(const mini of document.querySelectorAll('.room-list-sheet [data-mini-now]')){
    if(+mini.dataset.miniNow===position)continue;
    mini.dataset.miniNow=position;
    mini.style.setProperty('--mini-now',position);
  }
}
export function classroomRoomListHtml(rows,clock,building=''){
  const position=miniClockPosition(clock);
  return rows.map(room=>`<button type="button" class="tt-course-slot mobile-room-list-row${room.favorite?' is-favorite':''}" data-select-room="${esc(room.code)}" aria-label="${room.favorite?'已收藏，':''}${esc(cleanRoomName(room.name))}，查看所在页"><span class="mobile-room-list-name"><span class="mobile-room-list-label">${locationHtml(roomLabel(cleanRoomName(room.name),building))}</span></span><span class="mobile-room-mini" role="img" aria-label="${esc(room.cells.map((cell,i)=>`第${i+1}节${cell==='free'?'空闲':cell==='unknown'?'未知':'学校未返回空闲'}`).join('，'))}" data-mini-now="${position}">${room.cells.map(cell=>`<span class="mobile-room-mini-cell is-${cell}" aria-hidden="true"></span>`).join('')}<i class="mobile-room-mini-now" aria-hidden="true"></i></span></button>`).join('');
}

export function createClassroomsView(){
  const $=id=>document.getElementById(id),favoriteKey='cev-favorite-rooms-v1';
  let saved=[];try{saved=JSON.parse(localStorage.getItem(favoriteKey)||'[]');}catch{}
  const favorites=new Set(Array.isArray(saved)?saved.filter(code=>typeof code==='string'):[]);
  let favoriteStore=null,favoriteAccount='',favoriteNames=new Map(),favoritesOnly=false;
  function favoriteObjects(){return [...favorites].map(code=>({code,name:rows.find(r=>r.code===code)?.name||favoriteNames.get(code)||code}));}
  function saveNativeFavorites(){if(!favoriteStore||!favoriteAccount)return;const value=favoriteObjects();favoriteStore.save(favoriteAccount,value);document.dispatchEvent(new CustomEvent('room-favorites-changed',{detail:{account:favoriteAccount,favorites:value}}));}
  document.addEventListener('reminder-favorites-restored',event=>{
    if(!favoriteStore||!state||event.detail.account!==favoriteAccount)return;
    const local=favoriteObjects(),incoming=event.detail.favorites||[];
    if(!incoming.length&&local.length){saveNativeFavorites();return;}
    if(JSON.stringify(local)===JSON.stringify(incoming))return;
    favorites.clear();favoriteNames=new Map(incoming.map(r=>[r.code,r.name]));for(const r of incoming)favorites.add(r.code);favoriteStore.save(favoriteAccount,incoming);render();
  });
  let filterEmpty='',detailCode='',clockState='',selectedMinute=null,drag=null,dragFrame=null,snapMotion=[];
  const freeNumbers=createOdometer();
  const panels=createTimetablePanels({focusFallback:()=>$('classroom-grid').querySelector(`[data-room-detail="${CSS.escape(detailCode)}"]`)||$('tab-classrooms')});
  let state,rows=[],page=1,jumpFrame=null,jumpAnimation=null,highlightAnimation=null,desktopColumns=10,labelCanvas,mobileMarkup;
  const desktop=globalThis.matchMedia('(min-width:900px)');
  const reducedMotion=globalThis.matchMedia('(prefers-reduced-motion: reduce)');
  reducedMotion.addEventListener('change',event=>{if(event.matches)stopSnap();});
  function cancel(){panels.closeAll({immediate:true});finishDrag(true);stopSnap();stopRoomJump();freeNumbers.settle();axisHandle()?.setAttribute('hidden','');}
  function axisHandle(){return document.querySelector('#shared-schedule-axis [data-room-time-handle]');}
  function ensureHandle(){
    const host=document.querySelector('#shared-schedule-axis .x-page');
    if(!host)return null;
    let handle=axisHandle();
    if(!handle){handle=document.createElement('button');handle.type='button';handle.className='tt-course-tag room-axis-time-handle';handle.dataset.roomTimeHandle='';handle.textContent='↕';handle.setAttribute('aria-label','上下拖动查看教室时间');handle.hidden=true;host.append(handle);}
    if(!desktop.matches&&!handle.querySelector('span')){handle.style.removeProperty('top');handle.innerHTML='<span aria-hidden="true">↕</span>';}
    else if(desktop.matches&&handle.querySelector('span'))handle.textContent='↕';
    return handle;
  }
  function active(){return !$('classrooms-panel').hidden;}
  function inspectClock(){
    const now=schoolClock(new Date(),state?.date);
    if(selectedMinute!==null)return classroomClockAtMinute(selectedMinute,state?.date);
    if(!now.isToday)return classroomClockAtMinute(480,state?.date);
    return now;
  }
  function stopSnap(){for(const animation of snapMotion)animation.cancel();snapMotion=[];}

  function measuredColumns(){
    const grid=$('classroom-grid').querySelector('.room-schedule .x-grid');
    if(!grid||!grid.clientWidth)return desktopColumns;
    const axis=grid.querySelector('.tt-corner').getBoundingClientRect().width;
    const reference=grid.querySelector('[data-room-header] button');
    if(!reference)return 10;
    const style=getComputedStyle(reference);
    labelCanvas??=document.createElement('canvas').getContext('2d');
    labelCanvas.font=`600 15px ${style.fontFamily}`;
    const longest=Math.max(0,...rows.map(room=>labelCanvas.measureText((room.favorite?'★ ':'')+shortLocation(roomLabel(cleanRoomName(room.name),state.building))).width));
    return desktopRoomColumns(grid.getBoundingClientRect().width-axis,longest);
  }
  function fitDesktopColumns(){
    if(!desktop.matches||!state)return;
    const count=measuredColumns();
    if(count!==desktopColumns){desktopColumns=count;render();}
  }

  function render(next=state){
    if(!next)return;
    if(drag&&!desktop.matches)finishDrag(true);
    if(favoriteStore&&next.account&&next.account!==favoriteAccount){favoriteAccount=next.account;favoritesOnly=false;const value=favoriteStore.read(favoriteAccount);favorites.clear();favoriteNames=new Map(value.map(r=>[r.code,r.name]));for(const r of value)favorites.add(r.code);}
    const newBuilding=state&&state.buildingValue!==next.buildingValue;
    if(state&&(state.date!==next.date||newBuilding)){page=1;selectedMinute=null;finishDrag(true);}
    state=next;
    $('desktop-room-calendar').textContent=next.date;
    $('desktop-room-calendar').disabled=false;
    const clock=schoolClock(new Date(),next.date);clockState=`${clock.date}|${clock.phase}|${clock.period}|${clock.nextPeriod}`;
    rows=classroomRows(next.periods,{minimum:next.minimum,favorites,clock});
    if(favoritesOnly)rows=rows.filter(room=>favorites.has(room.code));
    filterEmpty=next.minimum>1&&!rows.length
      ?favoritesOnly?'常用教室中没有符合条件的教室':roomFilterEmptyMessage(next.periods,next.minimum,clock)
      :'';
    const empty=$('classroom-filter-empty');
    empty.hidden=!filterEmpty;
    const emptyHtml=roomFilterEmptyHtml();
    if(empty.innerHTML!==emptyHtml)empty.innerHTML=emptyHtml;
    const duration=next.minimum>1?`有连续 ${next.minimum} 节空闲（${clock.isToday?'从当前节次起':'全天'}）`:'';
    $('filter-summary').textContent=`${next.cacheMode?'上次缓存 · ':''}${rows.length} 间教室${duration}；按节次编号连续，可跨午休。`;
    $('desktop-room-list').disabled=!rows.length;
    panels.updateRoomList(roomListOptions);
    let current=classroomPage(rows,page,desktop.matches?desktopColumns:4);page=current.page;
    const grid=$('classroom-grid'),bar=$('classroom-time-bar');
    if(desktop.matches){
      mobileMarkup=null;
      if(grid.contains(bar))$('classroom-grid-card').before(bar);
      grid.innerHTML=classroomGridHtml(current,next.building,{columns:desktopColumns});
      const count=measuredColumns();
      if(count!==desktopColumns){desktopColumns=count;current=classroomPage(rows,page,count);page=current.page;$('classroom-grid').innerHTML=classroomGridHtml(current,next.building,{columns:count});}
    }
    else{
      const html=classroomMobilePagesHtml(rows,next.building),existing=grid.querySelector('.mobile-room-pages');
      if(!existing||newBuilding){
        stopRoomJump();
        highlightAnimation?.cancel();
        const focused=bar.contains(document.activeElement)?document.activeElement:null;
        grid.innerHTML=html;
        grid.querySelector('.mobile-room-sticky').prepend(bar);
        focused?.focus({preventScroll:true});
        const viewport=grid.querySelector('.mobile-room-pages');
        viewport.addEventListener('scroll',syncMobilePage,{passive:true});
        viewport.addEventListener('pointerdown',stopRoomJump,{passive:true});
      }else if(html!==mobileMarkup){
        stopRoomJump();
        highlightAnimation?.cancel();
        patchMobileRoomGrid(grid,html);
      }
      mobileMarkup=html;
      const viewport=grid.querySelector('.mobile-room-pages');
      const left=(page-1)*viewport.clientWidth;
      if(viewport.scrollLeft!==left)viewport.scrollLeft=left;
      syncMobilePage();
      ensureMobileControls();
    }
    document.querySelector('[data-room-favorites-filter]')?.remove();
    if(favoritesOnly){
      const button=document.createElement('button');button.type='button';button.className='x-chip';
      button.dataset.roomFavoritesFilter='';button.textContent='只看常用 ×';button.setAttribute('aria-label','取消只看常用教室');
      button.addEventListener('click',()=>{favoritesOnly=false;render();});
      (desktop.matches?$('classroom-tools'):$('mobile-classroom-controls').querySelector('.mobile-room-dates')).prepend(button);
    }
    $('rooms-page').textContent=`${current.page} / ${current.totalPages}`;
    $('rooms-prev').disabled=page<=1;$('rooms-next').disabled=page>=current.totalPages;
    if(!rows.length)$('rooms-page').textContent=Object.keys(next.periods).length===12?'暂无符合条件的教室':'等待读取完整结果';
    updateNow(inspectClock());
    return rows;
  }
  function syncMobilePage(){
    if(desktop.matches)return;
    const viewport=$('classroom-grid').querySelector('.mobile-room-pages'),track=$('classroom-grid').querySelector('.mobile-room-head-track');
    if(!viewport||!track)return;
    track.style.transform=`translateX(${-viewport.scrollLeft}px)`;
    const nextPage=Math.max(1,Math.round(viewport.scrollLeft/Math.max(1,viewport.clientWidth))+1);
    page=nextPage;
    $('rooms-page').textContent=`${page} / ${Math.max(1,Math.ceil(rows.length/4))}`;
  }
  function stopRoomJump(){
    if(jumpFrame!==null){cancelAnimationFrame(jumpFrame);jumpFrame=null;}
    jumpAnimation?.cancel();jumpAnimation=null;
    $('classroom-grid').querySelector('.mobile-room-pages')?.classList.remove('is-room-jumping');
  }
  function highlightRoom(code,index){
    highlightAnimation?.cancel();
    for(const old of $('classroom-grid').querySelectorAll('.mobile-room-target-frame'))old.remove();
    for(const old of $('classroom-grid').querySelectorAll('.is-room-target'))old.classList.remove('is-room-target');
    const schedule=$('classroom-grid').querySelector(`[data-mobile-room-page="${Math.floor(index/4)+1}"] .x-grid`);
    if(!schedule)return;
    const frame=document.createElement('i');frame.className=`mobile-room-target-frame room-col-${index%4}`;frame.setAttribute('aria-hidden','true');schedule.append(frame);
    const header=$('classroom-grid').querySelector(`.mobile-room-headings [data-room-header="${CSS.escape(code)}"]`);header?.classList.add('is-room-target');
    if(reducedMotion.matches){frame.remove();header?.classList.remove('is-room-target');return;}
    const animation=frame.animate([{opacity:0,offset:0,easing:'cubic-bezier(.32,.72,0,1)'},{opacity:1,offset:160/1520,easing:'linear'},{opacity:1,offset:1160/1520,easing:'cubic-bezier(.32,.72,0,1)'},{opacity:0,offset:1}],{duration:1520,fill:'both'});highlightAnimation=animation;
    animation.finished.then(()=>{frame.remove();header?.classList.remove('is-room-target');},()=>{frame.remove();header?.classList.remove('is-room-target');});
  }
  function jumpToRoom(code,index){
    stopRoomJump();const viewport=$('classroom-grid').querySelector('.mobile-room-pages');if(!viewport)return;
    const target=Math.floor(index/4)*viewport.clientWidth,from=viewport.scrollLeft;
    const finish=()=>{viewport.scrollLeft=target;viewport.classList.remove('is-room-jumping');syncMobilePage();highlightRoom(code,index);};
    if(reducedMotion.matches){finish();return;}
    viewport.classList.add('is-room-jumping');
    jumpAnimation=viewport.animate([{opacity:1},{opacity:1}],{duration:360,easing:'cubic-bezier(.32,.72,0,1)',fill:'both'});
    const animation=jumpAnimation;
    const tick=()=>{if(jumpAnimation!==animation)return;const progress=animation.effect.getComputedTiming().progress??0;viewport.scrollLeft=from+(target-from)*progress;syncMobilePage();jumpFrame=requestAnimationFrame(tick);};
    jumpFrame=requestAnimationFrame(tick);
    animation.finished.then(()=>{if(jumpAnimation!==animation)return;stopRoomJump();finish();},()=>{});
  }
  function roomCountLabel(){return `${state.building||'教学楼'} · ${rows.length} 间`;}
  function roomFilterEmptyHtml(){
    return filterEmpty?`<div class="room-filter-empty"><p role="status">${esc(filterEmpty)}</p><button type="button" class="x-chip" data-reset-room-filter>查看全部</button></div>`:'';
  }
  function roomListOptions(){
    return {html:filterEmpty?roomFilterEmptyHtml():classroomRoomListHtml(rows,inspectClock(),state.building),title:roomCountLabel(),building:state.buildingValue};
  }
  $('desktop-room-list').addEventListener('click',event=>{
    if(!state)return;
    panels.openRoomList({...roomListOptions(),trigger:event.currentTarget,onSelect:code=>{
      const index=rows.findIndex(room=>room.code===code);
      if(index<0)return;
      const target=Math.floor(index/desktopColumns)+1;
      if(page!==target){page=target;render();}
      $('classroom-grid').querySelector(`[data-room-header="${CSS.escape(code)}"] button`)?.focus();
    }});
  });
  function chooseDate(trigger,mobile){
    if(!state)return;
    const input=$('date');
    panels.openDatePicker({date:state.date,min:mobile?schoolClock(new Date()).date:input.min,max:input.max,trigger,onSelect:date=>{
      if(input.value===date)return;
      input.value=date;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }});
  }
  $('desktop-room-calendar').addEventListener('click',event=>chooseDate(event.currentTarget,false));
  function ensureMobileControls(){
    if(desktop.matches)return;
    let controls=$('mobile-classroom-controls');
    if(!controls){
      controls=document.createElement('div');controls.id='mobile-classroom-controls';
      controls.innerHTML='<div class="mobile-room-title"><div class="room-picker-controls"><button id="mobile-building-picker" type="button" class="x-chip building-picker" aria-label="选择教学楼" disabled><span>教学楼</span><span aria-hidden="true">▾</span></button><button type="button" class="x-chip mobile-all-rooms" aria-haspopup="dialog"></button></div><div id="mobile-room-actions"><button id="mobile-room-refresh" type="button" class="x-ico refresh-button" aria-label="刷新空教室"></button></div></div><div class="mobile-room-dates" role="group" aria-label="教室查询日期"></div><div id="mobile-room-update"><span id="mobile-room-stamp" aria-live="polite"></span></div>';
      ($('mobile-room-feedback')||$('classroom-grid-card')).before(controls);
      controls.querySelector('#mobile-room-refresh').addEventListener('click',()=>$('filters').requestSubmit());
      controls.querySelector('.mobile-all-rooms').addEventListener('click',event=>{
        panels.openRoomList({...roomListOptions(),buildings:orderedRoomBuildings(state.buildings),
          controls:[$('classroom-tools').querySelector('.segments'),$('cancel')],trigger:event.currentTarget,onBuilding:building=>{
          const input=$('building');if(input.value===building)return;
          input.value=building;input.dispatchEvent(new Event('change',{bubbles:true}));
        },onSelect:code=>{
          const index=rows.findIndex(room=>room.code===code);if(index<0)return;
          jumpToRoom(code,index);
        }});
      });
      controls.querySelector('.mobile-room-dates').addEventListener('click',event=>{
        const calendar=event.target.closest('[data-room-calendar]');
        if(calendar){chooseDate(calendar,true);return;}
        const button=event.target.closest('[data-room-date]');if(!button)return;
        const input=$('date');if(input.value===button.dataset.roomDate)return;
        input.value=button.dataset.roomDate;input.dispatchEvent(new Event('change',{bubbles:true}));
      });
      document.dispatchEvent(new Event('classroom-controls-mounted'));
    }
    const roomListButton=controls.querySelector('.mobile-all-rooms');
    roomListButton.textContent=`${rows.length} 间`;
    roomListButton.setAttribute('aria-label',`${roomCountLabel()}，查看教室列表`);
    controls.querySelector('.mobile-all-rooms').disabled=false;
    const input=$('date'),dates=controls.querySelector('.mobile-room-dates'),today=schoolClock(new Date()).date;
    const extraDate=Date.parse(`${state.date}T00:00:00Z`)-Date.parse(`${today}T00:00:00Z`)>=7*86400000?state.date:'';
    const range=`${today}|${input.max}|${extraDate}`;
    if(dates.dataset.range!==range){
      const first=Date.parse(`${today}T00:00:00Z`),last=Date.parse(`${input.max||today}T00:00:00Z`);
      const count=Math.max(1,Math.min(7,Math.round((last-first)/86400000)+1)),values=Array.from({length:count},(_,i)=>new Date(first+i*86400000).toISOString().slice(0,10));
      if(state.date>=today&&!values.includes(state.date))values.push(state.date);
      dates.innerHTML=values.map((date,i)=>{
        const weekday=new Date(`${date}T00:00:00Z`).getUTCDay(),label=i===0?'今天':i===1?'明天':i===2?'后天':`周${'日一二三四五六'[weekday]}`;
        return `<button type="button" class="x-chip" data-room-date="${date}" aria-pressed="${date===state.date}"><span>${label}</span><span>${Number(date.slice(5,7))}·${Number(date.slice(8))}</span></button>`;
      }).join('')+'<button type="button" class="x-chip" data-room-calendar>日历</button>';dates.dataset.range=range;
    }
    for(const button of dates.querySelectorAll('[data-room-date]'))button.setAttribute('aria-pressed',String(button.dataset.roomDate===state.date));
    if(dates.dataset.selected!==state.date){dates.querySelector(`[data-room-date="${state.date}"]`)?.scrollIntoView({block:'nearest',inline:'nearest'});dates.dataset.selected=state.date;}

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
  function minuteAtPointer(clientY,g=geometry()){if(!g)return null;
    const y=clientY-g.root.top,points=g.anchors;if(y<=points[0].y)return points[0].minute;
    for(let i=1;i<points.length;i++)if(y<=points[i].y){const a=points[i-1],b=points[i];return Math.round(a.minute+(b.minute-a.minute)*(y-a.y)/(b.y-a.y));}
    return points.at(-1).minute;
  }
  function updateNow(clock=inspectClock()){
    if(filterEmpty){
      $('classroom-time-bar').hidden=true;
      axisHandle()?.setAttribute('hidden','');
      return;
    }
    if(!desktop.matches){updateMobileNow(clock);return;}
    updateRoomListClock(clock);
    const grid=$('classroom-grid'),line=grid.querySelector('.room-now'),handle=ensureHandle();
    if(!line||!desktop.matches){if(handle)handle.hidden=true;return;}
    const inspecting=selectedMinute!==null||!clock.isToday;
    const y=yAtMinute(clock.minute),g=geometry();if(!g||y===null)return;
    const now=schoolClock(new Date(),state?.date);
    const lineVisible=Boolean(clock.line)||inspecting;
    line.style.removeProperty('transform');line.hidden=!lineVisible;line.style.top=`${y}px`;
    line.querySelector('span').textContent=inspecting?classroomTimeLabel(clock.minute):`现在 ${classroomTimeLabel(clock.minute)}`;
    line.setAttribute('aria-label',`上下拖动查看教室时间，${classroomTimeLabel(clock.minute)}`);
    if(handle){
      const handleRoot=handle.parentElement.getBoundingClientRect();
      handle.style.removeProperty('transform');handle.hidden=!active();handle.style.top=`${g.root.top+y-handleRoot.top}px`;
      const labels=document.querySelector('#shared-schedule-axis .x-p b');
      if(labels)handle.style.left=`${labels.getBoundingClientRect().right-handleRoot.left}px`;
      handle.setAttribute('aria-label',`上下拖动查看教室时间，${classroomTimeLabel(clock.minute)}`);
    }
    const bar=$('classroom-time-bar');
    if(bar){
      if(!bar.querySelector('.room-bar-clock')){
        bar.innerHTML='<span class="tt-next-copy"><i class="tt-course-dot" aria-hidden="true"></i><span class="room-bar-clock"></span><span>· 空闲 </span><span class="tt-next-minutes room-bar-count"></span><span> 间</span></span><button type="button" class="room-return-now x-chip" hidden>回到现在</button>';
        bar.querySelector('.room-return-now').addEventListener('click',()=>{selectedMinute=null;stopSnap();render();});
        document.dispatchEvent(new Event('classroom-controls-mounted'));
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
  function mobileSummary(){
    const bar=$('classroom-time-bar');
    if(!bar.querySelector('.room-bar-clock')){
      bar.innerHTML='<span class="tt-next-copy"><i class="tt-course-dot" aria-hidden="true"></i><span class="room-bar-clock"></span><span class="room-bar-total"><span>· 空闲 </span><span class="tt-next-minutes room-bar-count"></span><span> 间</span></span></span><button type="button" class="room-return-now x-chip" hidden>回到现在</button>';
      bar.querySelector('.room-return-now').addEventListener('click',()=>{selectedMinute=null;stopSnap();render();});
    }
    return {bar,copy:bar.querySelector('.tt-next-copy'),clock:bar.querySelector('.room-bar-clock'),
      total:bar.querySelector('.room-bar-total'),number:bar.querySelector('.room-bar-count'),button:bar.querySelector('.room-return-now')};
  }

  // Read the visible grid once. Rows and bands share the same y coordinates on
  // every horizontally snapped page; only the page being displayed moves.
  function measureMobileTimeline(summary,handle,{pageIndex=page-1,g=geometry(),dragging=false}={}){
    if(!g)return null;
    const grid=$('classroom-grid'),schedule=grid.querySelectorAll('.room-schedule')[pageIndex];
    if(!schedule)return null;
    const root=schedule.getBoundingClientRect(),line=schedule.querySelector('.room-now'),tag=line.querySelector('span');
    const spanSize=getComputedStyle(tag),half=parseFloat(spanSize.lineHeight)/2;
    const axis=handle?.parentElement.getBoundingClientRect(),axisNumber=document.querySelector('#shared-schedule-axis .x-p b')?.getBoundingClientRect();
    const lineInset=parseFloat(getComputedStyle(line).left),gridLeft=grid.getBoundingClientRect().left;
    const bands=[...document.querySelectorAll('#shared-schedule-axis .x-band')].map(el=>{
      const rect=el.getBoundingClientRect(),range=document.createRange();
      range.selectNodeContents(el);
      const text=range.getBoundingClientRect();
      const left=Math.max(0,text.left-gridLeft-lineInset-6);
      return {top:rect.top-root.top,bottom:rect.bottom-root.top,left,right:Math.max(left,text.right-gridLeft-lineInset+6)};
    });
    const blocks=[...schedule.querySelectorAll('.room-window')].map(el=>{
      const r=el.getBoundingClientRect(),label=el.querySelector('.n');
      const height=parseFloat(getComputedStyle(label).lineHeight);
      return {el,label,height,hasText:Boolean(label.textContent),top:r.top-root.top,bottom:r.bottom-root.top};
    });
    const byCode=new Map(rows.map(room=>[room.code,room]));
    const headers=[...grid.querySelectorAll('.mobile-room-head-page')][pageIndex];
    const targets=[...(headers?.querySelectorAll('[data-room-header]')||[])].flatMap(el=>{
      const room=byCode.get(el.dataset.roomHeader);
      return room?[{el,room,label:el.querySelector('.room-time-status')}]:[];
    });
    const measured={g,root,line,tag,half,bands,blocks,targets,handle,handleOffset:axis?root.top-axis.top:0,
      handleLeft:axis&&axisNumber?axisNumber.right-axis.left:0,summary,scroll:scrollY};
    if(!dragging)return measured;
    const canvas=document.createElement('canvas').getContext('2d');
    const font=getComputedStyle(summary.clock).font;
    canvas.font=font;
    const copyStyle=getComputedStyle(summary.copy),gap=parseFloat(copyStyle.columnGap)||4;
    const countText=summary.number.dataset.count;
    const countWidth=summary.number.getBoundingClientRect().width;
    const digitStyle=getComputedStyle(summary.number.querySelector('.odo')||summary.number);
    // Measure the finite set of glyphs once. The drag only adds cached widths.
    const clockWidths=new Map([...new Set('0123456789: 正在午休课间·按第节今天课已结束')].map(char=>[char,canvas.measureText(char).width]));
    canvas.font=digitStyle.font;
    const digitWidths=new Map([...('0123456789—')].map(char=>[char,canvas.measureText(char).width]));
    const summaryWidth=summary.copy.clientWidth;
    const fixedWidth=(summary.copy.querySelector('i')?.getBoundingClientRect().width||0)+2*gap+
      summary.total.getBoundingClientRect().width-countWidth;
    return {...measured,summaryWidth,fixedWidth,clockWidths,digitWidths,countText,countWidth};
  }

  function mobileCount(clock){
    const known=clock.phase==='after'||state?.periods?.[clock.period??clock.nextPeriod]?.complete===true;
    return known?rows.filter(room=>classroomStatusAt(room,clock).state==='free').length:null;
  }

  function writeMobileSummary(clock,summary,inspecting,{measured=null,settle=false}={}){
    const {bar,copy,clock:clockCopy,number,button}=summary;
    const time=classroomTimeLabel(clock.minute),atBreak=clock.phase==='break';
    const base=clock.phase==='after'?'今天课已结束':atBreak?`${time} ${clock.nextPeriod===5?'午休':'课间'}`:`${inspecting?'':'现在 '}${time}`;
    const full=base+(atBreak?` · 按第${clock.nextPeriod}节`:'');
    const period=clock.period??clock.nextPeriod;
    if(measured&&measured.countPeriod!==period){
      measured.countPeriod=period;measured.count=mobileCount(clock);
    }
    const count=measured?measured.count:mobileCount(clock),key=String(count);
    if(number.dataset.count!==key||settle&&number.classList.contains('is-static')){
      if(measured){
        number.classList.toggle('is-static',count!==null);
        number.textContent=count??'—';
      }else{
        number.classList.remove('is-static');
        number.innerHTML=count===null?'—':odometerHtml(count,'room-free-count');
      }
      number.dataset.count=key;
    }
    const hideReturn=selectedMinute===null;
    if(button.hidden!==hideReturn)button.hidden=hideReturn;
    if(bar.hidden)bar.hidden=false;
    if(measured){
      const width=(text,glyphs)=>Array.from(text).reduce((total,char)=>total+(glyphs.get(char)??0),0);
      const digitWidth=key===measured.countText?measured.countWidth:width(String(count??'—'),measured.digitWidths);
      const fits=text=>measured.fixedWidth+digitWidth+width(text,measured.clockWidths)<=measured.summaryWidth;
      const showFull=fits(full),text=showFull?full:base;
      const clockText=clockCopy.firstChild;
      if(!clockText)clockCopy.textContent=text;
      else if(clockText.data!==text)clockText.data=text;
      bar.classList.toggle('room-bar-wrap',!showFull&&(text===full||!fits(text)));
      return;
    }
    if(clockCopy.textContent!==full)clockCopy.textContent=full;
    freeNumbers.mount(bar,{active:active()});
    bar.classList.remove('room-bar-wrap');
    if(copy.scrollWidth>copy.clientWidth){
      clockCopy.textContent=base;
      bar.classList.toggle('room-bar-wrap',copy.scrollWidth>copy.clientWidth);
    }
  }

  function paintMobileTimeline(clock,measured,inspecting,{dragging=false,dimAll=false}={}){
    const {g,root,line,tag,half,bands,blocks,targets,handle,handleOffset,handleLeft}=measured;
    const y=yAtMinute(clock.minute,g),visible=Boolean(clock.line)||inspecting;
    if(line.hidden===visible)line.hidden=!visible;
    line.style.transform=`translateY(${y}px)`;
    const time=classroomTimeLabel(clock.minute),tagText=inspecting?time:`现在 ${time}`;
    if(tag.firstChild.data!==tagText)tag.firstChild.data=tagText;
    let center=Math.max(half+6,Math.min(root.height-half-6,y));
    for(const band of bands)if(center+half>=band.top-6&&center-half<=band.bottom+6)center=band.bottom+6+half;
    tag.style.transform=`translateY(${center-y-half}px)`;
    const gap=bands.find(band=>y>=band.top&&y<=band.bottom);
    line.classList.toggle('has-rest-gap',Boolean(gap));
    if(gap){
      line.style.setProperty('--line-gap-left',`${gap.left}px`);
      line.style.setProperty('--line-gap-right',`${gap.right}px`);
    }
    // Snap the fade to the last completed lesson while moving. A boundary
    // change can repaint blocks; intermediate frames only move the labels.
    const boundary=g.anchors.filter((_,i)=>i%2===1).findLast(anchor=>anchor.minute<=clock.minute);
    const fadeY=dragging?(boundary?.y??0):y;
    const fadeKey=`${visible}|${dimAll}|${fadeY}|${dragging}`;
    const updateShade=measured.fadeKey!==fadeKey;
    measured.fadeKey=fadeKey;
    for(const block of blocks){
      const {el,label,height,hasText,top,bottom}=block;
      const cut=Math.max(0,Math.min(bottom-top,fadeY-top));
      if(updateShade){
        el.style.opacity=visible?'1':dimAll?'.3':'1';
        el.style.maskImage=visible?`linear-gradient(to bottom,rgba(0,0,0,.3) 0px,rgba(0,0,0,.3) ${cut}px,#000 ${cut}px,#000 100%)`:'none';
      }
      if(!hasText)continue;
      const natural=(top+bottom-height)/2;
      let labelTop=natural;
      if(visible){
        const intersects=natural+height>=center-half-6&&natural<=center+half+6;
        if(y>top||intersects)labelTop=Math.max(labelTop,center+half+6);
        for(const band of bands)if(labelTop+height>=band.top-6&&labelTop<=band.bottom+6)labelTop=band.bottom+6;
      }
      const hide=visible&&labelTop+height>bottom;
      if(label.hidden!==hide)label.hidden=hide;
      const displacement=labelTop-natural;
      if(block.displacement!==displacement){
        block.displacement=displacement;
        label.style.transform=displacement?`translateY(${displacement}px)`:'';
      }
    }
    if(handle){
      const hideHandle=!active()||!visible;
      if(handle.hidden!==hideHandle)handle.hidden=hideHandle;
      handle.style.transform=`translateY(calc(${handleOffset+y}px - 50%))`;
      const left=`${handleLeft}px`;
      if(handle.style.left!==left)handle.style.left=left;
      const aria=`上下拖动查看教室时间，${time}`;
      if(handle.getAttribute('aria-label')!==aria)handle.setAttribute('aria-label',aria);
    }
    const statusKey=clock.period??clock.nextPeriod;
    if(measured.statusKey!==statusKey){
      measured.statusKey=statusKey;
      for(const {el,room,label} of targets){
        const status=classroomStatusAt(room,clock),text=status.state==='free'?status.text.replace(/^空闲至\s*/,'至'):status.text;
        label.hidden=false;
        if(label.textContent!==text)label.textContent=text;
        if(el.title!==status.text)el.title=status.text;
        if(el.dataset.timeState!==status.state)el.dataset.timeState=status.state;
      }
    }
  }

  function updateMobileNow(clock=inspectClock(),settle=false){
    if(drag)return;
    const summary=mobileSummary(),handle=ensureHandle(),inspecting=selectedMinute!==null||!clock.isToday;
    writeMobileSummary(clock,summary,inspecting,{settle});
    const g=geometry();
    const pages=g?[...$('classroom-grid').querySelectorAll('.room-schedule')].map((_,pageIndex)=>
      measureMobileTimeline(summary,pageIndex===page-1?handle:null,{pageIndex,g})).filter(Boolean):[];
    const dimAll=['past','after'].includes(schoolClock(new Date(),state?.date).phase);
    for(const measured of pages)paintMobileTimeline(clock,measured,inspecting,{dimAll});
    if(!pages.length&&handle)handle.hidden=true;
    updateRoomListClock(clock);
  }

  function paintDraggedTime(current){
    const minute=minuteAtPointer(current.clientY+current.scroll-current.measured.scroll,current.measured.g);
    if(minute===null||minute===selectedMinute)return;
    selectedMinute=minute;
    const clock=classroomClockAtMinute(minute,state?.date);
    writeMobileSummary(clock,current.measured.summary,true,{measured:current.measured});
    paintMobileTimeline(clock,current.measured,true,{dragging:true});
  }

  function finishDrag(cancelled=false){
    if(!drag)return;
    const currentDrag=drag;drag=null;
    try{currentDrag.target.releasePointerCapture(currentDrag.id);}catch{}
    if(dragFrame!==null){cancelAnimationFrame(dragFrame);dragFrame=null;}
    if(currentDrag.measured&&currentDrag.moved){
      const {measured}=currentDrag;
      const oldY=yAtMinute(currentDrag.paintedMinute??(currentDrag.initialMinute??inspectClock().minute),measured.g);
      if(cancelled)selectedMinute=currentDrag.initialMinute;
      else{paintDraggedTime(currentDrag);selectedMinute=snapClassroomMinute(selectedMinute);}
      updateMobileNow(inspectClock(),true);
      if(!cancelled){
        navigator.vibrate?.(8);
        if(!reducedMotion.matches){
          const offset=oldY-yAtMinute(selectedMinute,measured.g);
          for(const el of [measured.line,measured.handle]){
            const base=el.style.transform;
            const animation=el.animate([{transform:`translateY(${offset}px) ${base}`},{transform:base}],{duration:200,easing:'cubic-bezier(.32,.72,0,1)'});
            animation.finished.catch(()=>{});snapMotion.push(animation);
          }
        }
      }
      return;
    }
    if(cancelled||(!desktop.matches&&!currentDrag.moved))return;
    if(!desktop.matches&&typeof navigator.vibrate==='function')navigator.vibrate(8);
    const line=$('classroom-grid').querySelector('.room-now'),handle=axisHandle();
    const elements=desktop.matches?[line,handle]:[...$('classroom-grid').querySelectorAll('.room-now'),handle];
    const before=elements.map(element=>element?.getBoundingClientRect().top);
    selectedMinute=snapClassroomMinute(selectedMinute);updateNow();
    if(reducedMotion.matches)return;
    elements.forEach((element,index)=>{
      if(!element||element.hidden)return;const offset=before[index]-element.getBoundingClientRect().top;
      const base=getComputedStyle(element).transform;
      const animation=element.animate([{transform:`translateY(${offset}px) ${base==='none'?'':base}`},{transform:base}],{duration:200,easing:'cubic-bezier(.32,.72,0,1)'});
      animation.finished.catch(()=>{});snapMotion.push(animation);
    });
  }
  document.addEventListener('pointerdown',event=>{
    const target=event.target.closest('[data-room-time-handle]');
    if(!target||!active()||event.button!==0||event.isPrimary===false)return;
    if(!desktop.matches&&!target.classList.contains('room-axis-time-handle'))return;
    if(!desktop.matches){
      stopSnap();
      const measured=measureMobileTimeline(mobileSummary(),target,{dragging:true});
      if(!measured)return;
      event.preventDefault();
      target.setPointerCapture(event.pointerId);
      freeNumbers.settle();
      drag={id:event.pointerId,target,startY:event.clientY,clientY:event.clientY,
        initialMinute:selectedMinute,moved:false,measured,scroll:measured.scroll};
      return;
    }
    const minute=minuteAtPointer(event.clientY);if(minute===null)return;
    event.preventDefault();stopSnap();if(desktop.matches)selectedMinute=minute;drag={id:event.pointerId,target,startY:event.clientY,moved:false};target.setPointerCapture(event.pointerId);updateNow();
  });
  document.addEventListener('pointermove',event=>{
    if(!drag||drag.id!==event.pointerId)return;
    if(event.clientY===drag.startY&&!drag.moved)return;drag.moved=true;
    if(drag.measured){
      drag.clientY=event.clientY;
      if(dragFrame===null)dragFrame=requestAnimationFrame(()=>{
        dragFrame=null;
        if(!drag?.measured)return;
        paintDraggedTime(drag);
        drag.paintedMinute=selectedMinute;
      });
      return;
    }
    const minute=minuteAtPointer(event.clientY);if(minute!==null){selectedMinute=minute;updateNow();}
  });
  globalThis.addEventListener('scroll',()=>{if(drag?.measured)drag.scroll=scrollY;},{passive:true});
  document.addEventListener('pointerup',event=>{if(drag?.id===event.pointerId)finishDrag();});
  document.addEventListener('pointercancel',event=>{if(drag?.id===event.pointerId)finishDrag(true);});
  function showRoom(code,trigger){
    const room=rows.find(row=>row.code===code);if(!room)return;detailCode=code;
    panels.openRoom({room,date:state.date,cacheMode:state.cacheMode,availabilityLabel:classroomStatusAt(room,inspectClock()).text,trigger,onFavorite:()=>{
      if(favoriteStore&&!favorites.has(code)&&favorites.size>=8){const body=document.querySelector('.tt-panel-host[open] .tt-course-body');let hint=body.querySelector('[data-favorite-limit]');if(!hint){hint=document.createElement('p');hint.className='x-help';hint.dataset.favoriteLimit='';hint.setAttribute('role','alert');body.append(hint);}hint.textContent='最多收藏 8 间教室，请先取消一间收藏';return;}
      if(favorites.has(code))favorites.delete(code);else favorites.add(code);
      try{if(favoriteStore)saveNativeFavorites();else localStorage.setItem(favoriteKey,JSON.stringify([...favorites]));}catch{document.dispatchEvent(new Event('reminder-storage-error'));}
      const favorite=favorites.has(code),button=document.querySelector('.tt-panel-host[open] [data-room-favorite]');
      button.setAttribute('aria-pressed',String(favorite));button.textContent=favorite?'★ 已收藏':'☆ 收藏教室';
      const sourceSelector=`[data-room-detail="${CSS.escape(code)}"]${trigger?.hasAttribute('data-span-start')?`[data-span-start="${trigger.dataset.spanStart}"]`:':not([data-span-start])'}`;
      render();
      const source=[...$('classroom-grid').querySelectorAll(sourceSelector)].find(element=>element.getClientRects().length&&element.getBoundingClientRect().right>0&&element.getBoundingClientRect().left<innerWidth);
      panels.updateDetailOrigin(source);
    }});
  }
  $('classroom-grid').addEventListener('click',event=>{
    const target=event.target.closest('[data-room-detail]');if(target)showRoom(target.dataset.roomDetail,target);
  });
  for(const [id,delta] of [['rooms-prev',-1],['rooms-next',1]])$(id).addEventListener('click',()=>{
    page+=delta;render();
    if(!globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches)$('classroom-grid').animate([{opacity:0},{opacity:1}],{duration:140,easing:'cubic-bezier(.32,.72,0,1)'});
  });
  desktop.addEventListener('change',()=>{cancel();selectedMinute=null;render();});
  if(globalThis.ResizeObserver)new ResizeObserver(()=>{fitDesktopColumns();updateNow();}).observe($('classroom-grid'));
  if(globalThis.MutationObserver)new MutationObserver(fitDesktopColumns).observe(document.documentElement,{attributes:true,attributeFilter:['data-style','data-theme']});
  document.fonts?.addEventListener('loadingdone',fitDesktopColumns);
  // Update only the visible foreground view; school data is never polled here.
  setInterval(()=>{
    if(document.hidden||$('classrooms-panel').hidden||!state||drag)return;
    const clock=schoolClock(new Date(),state.date);
    if(clock.isToday&&clockState!==`${clock.date}|${clock.phase}|${clock.period}|${clock.nextPeriod}`)render();
    else updateNow(selectedMinute!==null||!clock.isToday?inspectClock():clock);
  },60000);
  return {render,cancel,isDraggingTime:()=>Boolean(drag?.measured),setFavoriteStore(store){favoriteStore=store;if(state)render();},resetFavorites(){freeNumbers.reset();if(favoriteStore){favorites.clear();favoriteNames.clear();favoriteAccount='';favoritesOnly=false;}},onlyFavorites(value){favoritesOnly=Boolean(value);page=1;render();},refreshTime:updateNow};
}
