import {classroomRows,classroomPage,schoolClock,classroomClockAtMinute,snapClassroomMinute,classroomTimeLabel,classroomStatusAt,CLASSROOM_TIMES} from './classrooms-data.mjs';
import {scheduleAxisHtml,periodRow} from './schedule-axis.mjs';
import {roomLabel} from './core.mjs';
import {createTimetablePanels,locationHtml,shortLocation} from './timetable.mjs';
import {odometerHtml,createOdometer} from './odometer.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function desktopRoomColumns(availableWidth,longestLabelWidth){
  return Math.max(6,Math.min(10,Math.floor(availableWidth/(longestLabelWidth+6))));
}
export function classroomGridHtml(page,building,{columns=10,mobile=false}={}){
  const pinned=page.page===1?page.rows.filter(r=>r.group===0).length:0;
  const headers=Array.from({length:columns},(_,i)=>{
    const room=page.rows[i],separator=pinned>0&&i===pinned;
    if(mobile)return `<div data-room-header="${room?esc(room.code):''}" class="x-dh room-col-${i}${separator?' room-separator':''}">${room?`<button type="button" data-room-detail="${esc(room.code)}" title="${esc(room.name)}" aria-label="${esc(room.name)}，查看教室详情"><b>${room.favorite?'★ ':''}${locationHtml(roomLabel(room.name,building))}</b><small class="room-time-status" hidden></small></button>`:'<b aria-hidden="true"></b><small aria-hidden="true">&nbsp;</small>'}</div>`;
    return `<div data-room-header="${room?esc(room.code):''}" class="x-dh room-col-${i}${separator?' room-separator':''}">${room?`<b><button type="button" data-room-detail="${esc(room.code)}" title="${esc(room.name)}" aria-label="${esc(room.name)}，查看教室详情">${room.favorite?'★ ':''}${locationHtml(roomLabel(room.name,building))}</button></b><small class="room-capacity">${room.capacity!==null&&room.capacity!==undefined&&room.capacity!==''?`${esc(room.capacity)} 座`:'&nbsp;'}</small><small class="room-time-status" hidden></small>`:'<b aria-hidden="true"></b><small aria-hidden="true">&nbsp;</small>'}</div>`;
  }).join('');
  const blocks=page.rows.map((room,i)=>room.spans.map(span=>{
    const size=periodRow(span.end)-periodRow(span.start)+1;
    const state=span.free?span.matches?'room-free':'room-short':span.known?'room-unavailable':'room-unknown';
    const description=span.free?span.matches?'空闲':'空闲但不足所选长度':span.known?'学校未返回空闲':'未知';
    return `<button type="button" class="x-c room-window ${state} room-col-${i} tt-start-${span.start} tt-length-${size}" data-room-detail="${esc(room.code)}" data-span-start="${span.start}" data-span-end="${span.end}" aria-label="${esc(room.name)}，第${span.start}–${span.end}节，${description}，查看详情"><span class="n">${span.free?`${span.start===span.end?span.start:`${span.start}–${span.end}`}节`:span.known?'':'未知'}</span></button>`;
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
  return `<div class="mobile-room-headings" aria-label="教室列头"><div class="mobile-room-head-track">${pages.map(p=>p.headings).join('')}</div></div><div class="mobile-room-pages" role="region" aria-label="左右滑动查看每页四间教室">${pages.map(p=>p.html).join('')}</div>`;
}

export function classroomRoomListHtml(rows,clock,building=''){
  const position=Math.max(0,Math.min(12,clock.position??(clock.phase==='after'?12:0)));
  return rows.map(room=>`<button type="button" class="tt-course-slot mobile-room-list-row" data-select-room="${esc(room.code)}" aria-label="${esc(room.name)}，查看所在页"><span class="mobile-room-list-name">${room.favorite?'★ ':''}${locationHtml(roomLabel(room.name,building))}</span><span class="mobile-room-mini" role="img" aria-label="${esc(room.cells.map((cell,i)=>`第${i+1}节${cell==='free'?'空闲':cell==='unknown'?'未知':'学校未返回空闲'}`).join('，'))}" data-mini-now="${position/12}">${room.cells.map(cell=>`<span class="mobile-room-mini-cell is-${cell}" aria-hidden="true"></span>`).join('')}<i class="mobile-room-mini-now" aria-hidden="true"></i></span></button>`).join('');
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
  let detailCode='',clockState='',selectedMinute=null,drag=null,snapMotion=[];
  const freeNumbers=createOdometer();
  const panels=createTimetablePanels({focusFallback:()=>$('classroom-grid').querySelector(`[data-room-detail="${CSS.escape(detailCode)}"]`)||$('tab-classrooms')});
  let state,rows=[],page=1,jumpFrame=null,jumpAnimation=null,highlightAnimation=null,desktopColumns=10,labelCanvas;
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
    if(!desktop.matches&&!handle.querySelector('span'))handle.innerHTML='<span aria-hidden="true">↕</span>';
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
    const longest=Math.max(0,...rows.map(room=>labelCanvas.measureText((room.favorite?'★ ':'')+shortLocation(roomLabel(room.name,state.building))).width));
    return desktopRoomColumns(grid.getBoundingClientRect().width-axis,longest);
  }
  function fitDesktopColumns(){
    if(!desktop.matches||!state)return;
    const count=measuredColumns();
    if(count!==desktopColumns){desktopColumns=count;render();}
  }

  function render(next=state){
    if(!next)return;
    if(favoriteStore&&next.account&&next.account!==favoriteAccount){favoriteAccount=next.account;favoritesOnly=false;const value=favoriteStore.read(favoriteAccount);favorites.clear();favoriteNames=new Map(value.map(r=>[r.code,r.name]));for(const r of value)favorites.add(r.code);}
    if(state&&(state.date!==next.date||state.building!==next.building)){page=1;selectedMinute=null;finishDrag(true);}
    state=next;
    const clock=schoolClock(new Date(),next.date);clockState=`${clock.date}|${clock.phase}|${clock.period}|${clock.nextPeriod}`;
    rows=classroomRows(next.periods,{minimum:next.minimum,favorites,clock});
    if(favoritesOnly)rows=rows.filter(room=>favorites.has(room.code));
    document.querySelector('[data-room-favorites-filter]')?.remove();
    if(favoritesOnly){const button=document.createElement('button');button.type='button';button.className='x-chip';button.dataset.roomFavoritesFilter='';button.textContent='只看常用 ×';button.setAttribute('aria-label','取消只看常用教室');button.addEventListener('click',()=>{favoritesOnly=false;render();});($('classroom-tools')||$('classroom-grid')).prepend(button);}
    let current=classroomPage(rows,page,desktop.matches?desktopColumns:4);page=current.page;
    if(desktop.matches){
      $('classroom-grid').innerHTML=classroomGridHtml(current,next.building,{columns:desktopColumns});
      const count=measuredColumns();
      if(count!==desktopColumns){desktopColumns=count;current=classroomPage(rows,page,count);page=current.page;$('classroom-grid').innerHTML=classroomGridHtml(current,next.building,{columns:count});}
    }
    else{
      $('classroom-grid').innerHTML=classroomMobilePagesHtml(rows,next.building);
      const viewport=$('classroom-grid').querySelector('.mobile-room-pages');
      viewport.scrollLeft=(page-1)*viewport.clientWidth;syncMobilePage();
      viewport.addEventListener('scroll',syncMobilePage,{passive:true});
      viewport.addEventListener('pointerdown',stopRoomJump,{passive:true});
      ensureMobileControls();
    }
    $('rooms-page').textContent=`${current.page} / ${current.totalPages}`;
    $('rooms-prev').disabled=page<=1;$('rooms-next').disabled=page>=current.totalPages;
    if(!rows.length)$('rooms-page').textContent=Object.keys(next.periods).length===12?'暂无符合条件的教室':'等待读取完整结果';
    updateNow(inspectClock());
  }
  function syncMobilePage(){
    if(desktop.matches)return;
    const viewport=$('classroom-grid').querySelector('.mobile-room-pages'),track=$('classroom-grid').querySelector('.mobile-room-head-track');
    if(!viewport||!track)return;
    track.style.transform=`translateX(${-viewport.scrollLeft}px)`;
    page=Math.max(1,Math.round(viewport.scrollLeft/Math.max(1,viewport.clientWidth))+1);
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
  function ensureMobileControls(){
    if(desktop.matches)return;
    let controls=$('mobile-classroom-controls');
    if(!controls){
      controls=document.createElement('div');controls.id='mobile-classroom-controls';
      controls.innerHTML='<div class="mobile-room-title"><h2>空教室</h2><button type="button" class="x-chip mobile-all-rooms">全部 0 间</button></div><div class="mobile-room-dates" role="group" aria-label="教室查询日期"></div>';
      $('classroom-time-bar').before(controls);
      controls.querySelector('.mobile-all-rooms').addEventListener('click',event=>{
        panels.openRoomList({html:classroomRoomListHtml(rows,inspectClock(),state.building),title:`全部 ${rows.length} 间教室`,trigger:event.currentTarget,onSelect:code=>{
          const index=rows.findIndex(room=>room.code===code);if(index<0)return;
          jumpToRoom(code,index);
        }});
      });
      controls.querySelector('.mobile-room-dates').addEventListener('click',event=>{
        const calendar=event.target.closest('[data-room-calendar]');
        if(calendar){
          const input=$('date'),today=schoolClock(new Date()).date;
          panels.openDatePicker({date:state.date,min:today,max:input.max,trigger:calendar,onSelect:date=>{
            if(input.value===date)return;input.value=date;input.dispatchEvent(new Event('change',{bubbles:true}));
          }});return;
        }
        const button=event.target.closest('[data-room-date]');if(!button)return;
        const input=$('date');if(input.value===button.dataset.roomDate)return;
        input.value=button.dataset.roomDate;input.dispatchEvent(new Event('change',{bubbles:true}));
      });
      document.dispatchEvent(new Event('classroom-controls-mounted'));
    }
    controls.querySelector('.mobile-all-rooms').textContent=`全部 ${rows.length} 间`;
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
  function minuteAtPointer(clientY){
    const g=geometry();if(!g)return null;
    const y=clientY-g.root.top,points=g.anchors;if(y<=points[0].y)return points[0].minute;
    for(let i=1;i<points.length;i++)if(y<=points[i].y){const a=points[i-1],b=points[i];return Math.round(a.minute+(b.minute-a.minute)*(y-a.y)/(b.y-a.y));}
    return points.at(-1).minute;
  }
  function updateNow(clock=inspectClock()){
    if(!desktop.matches){updateMobileNow(clock);return;}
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
  function updateMobileNow(clock=inspectClock()){
    const grid=$('classroom-grid'),schedules=[...grid.querySelectorAll('.room-schedule')],handle=ensureHandle();
    const inspecting=selectedMinute!==null||!clock.isToday;
    const bar=$('classroom-time-bar');
    if(!bar.querySelector('.room-bar-clock')){
      bar.innerHTML='<span class="tt-next-copy"><i class="tt-course-dot" aria-hidden="true"></i><span class="room-bar-clock"></span><span class="room-bar-total"><span>· 空闲 </span><span class="tt-next-minutes room-bar-count"></span><span> 间</span></span></span><button type="button" class="room-return-now x-chip" hidden>回到现在</button>';
      bar.querySelector('.room-return-now').addEventListener('click',()=>{selectedMinute=null;stopSnap();render();});
    }
    const clockCopy=bar.querySelector('.room-bar-clock');
    const base=clock.phase==='after'?'今天课已结束':clock.phase==='break'?`${classroomTimeLabel(clock.minute)} ${clock.nextPeriod===5?'午休':'课间'}`:`${inspecting?'':'现在 '}${classroomTimeLabel(clock.minute)}`;
    clockCopy.textContent=base+(clock.phase==='break'?` · 按第${clock.nextPeriod}节`:'');
    const known=clock.phase==='after'||state?.periods?.[clock.period??clock.nextPeriod]?.complete===true;
    const count=known?rows.filter(room=>classroomStatusAt(room,clock).state==='free').length:null,number=bar.querySelector('.room-bar-count');
    if(number.dataset.count!==String(count)){number.innerHTML=count===null?'—':odometerHtml(count,'room-free-count');number.dataset.count=String(count);}
    bar.querySelector('.room-return-now').hidden=selectedMinute===null;bar.hidden=false;freeNumbers.mount(bar,{active:active()});
    bar.classList.remove('room-bar-wrap');
    const copy=bar.querySelector('.tt-next-copy');
    if(copy.scrollWidth>copy.clientWidth){clockCopy.textContent=base;if(copy.scrollWidth>copy.clientWidth)bar.classList.add('room-bar-wrap');}
    const g=geometry();
    if(!schedules.length||!g){if(handle)handle.hidden=true;return;}
    const y=yAtMinute(clock.minute,g),now=schoolClock(new Date(),state?.date),lineVisible=Boolean(clock.line)||inspecting;
    const bands=[...document.querySelectorAll('#shared-schedule-axis .x-band')].map(el=>({el,rect:el.getBoundingClientRect()}));
    for(const schedule of schedules){
      const line=schedule.querySelector('.room-now');line.hidden=!lineVisible;line.style.top=`${y}px`;
      const timeTag=line.querySelector('span');
      timeTag.textContent=inspecting?classroomTimeLabel(clock.minute):`现在 ${classroomTimeLabel(clock.minute)}`;
      const root=schedule.getBoundingClientRect(),half=timeTag.offsetHeight/2;
      let tagCenter=Math.max(half+6,Math.min(root.height-half-6,y));
      for(const {rect} of bands)if(root.top+tagCenter+half>=rect.top-6&&root.top+tagCenter-half<=rect.bottom+6)tagCenter=rect.bottom-root.top+6+half;
      timeTag.style.top=`${tagCenter-y}px`;
      // Keep the line at the true time, but leave a gap under a rest-band's text.
      line.classList.remove('has-rest-gap');
      for(const {el,rect} of bands)if(root.top+y>=rect.top&&root.top+y<=rect.bottom){const range=document.createRange();range.selectNodeContents(el);const text=range.getBoundingClientRect(),left=Math.max(0,text.left-root.left-38-6),right=Math.max(left,text.right-root.left-38+6);line.style.setProperty('--line-gap-left',`${left}px`);line.style.setProperty('--line-gap-right',`${right}px`);line.classList.add('has-rest-gap');}
      const clearance=tagCenter-y+half+6;
      for(const block of schedule.querySelectorAll('.room-window')){
        const r=block.getBoundingClientRect(),root=schedule.getBoundingClientRect(),cut=Math.max(0,Math.min(r.height,y-(r.top-root.top))),label=block.querySelector('.n');
        block.style.opacity=lineVisible?'1':['past','after'].includes(now.phase)?'.3':'1';
        block.style.maskImage=lineVisible?`linear-gradient(to bottom,rgba(0,0,0,.3) 0px,rgba(0,0,0,.3) ${cut}px,#000 ${cut}px,#000 100%)`:'none';
        label.hidden=false;label.style.position='';label.style.top='';label.style.left='';label.style.right='';
        if(lineVisible&&label.textContent){
          const height=parseFloat(getComputedStyle(label).lineHeight),labelRect=label.getBoundingClientRect();
          let top=labelRect.top-root.top;
          const intersectsTime=labelRect.bottom>=root.top+tagCenter-half-6&&labelRect.top<=root.top+tagCenter+half+6;
          if(cut>0||intersectsTime)top=Math.max(top,y+clearance);
          for(const {rect} of bands)if(root.top+top+height>=rect.top-6&&root.top+top<=rect.bottom+6)top=rect.bottom-root.top+6;
          if(top+height>r.bottom-root.top){label.hidden=true;}
          else{label.style.position='absolute';label.style.top=`${top-(r.top-root.top)}px`;label.style.left='0';label.style.right='0';}
        }
      }
    }
    if(handle){
      const root=handle.parentElement.getBoundingClientRect(),label=document.querySelector('#shared-schedule-axis .x-p b');
      handle.hidden=!active()||!lineVisible;handle.style.top=`${g.root.top+y-root.top}px`;
      if(label)handle.style.left=`${label.getBoundingClientRect().right-root.left}px`;
      handle.setAttribute('aria-label',`上下拖动查看教室时间，${classroomTimeLabel(clock.minute)}`);
    }
    for(const header of grid.querySelectorAll('[data-room-header]')){
      const room=rows.find(row=>row.code===header.dataset.roomHeader);if(!room)continue;
      const status=classroomStatusAt(room,clock),text=header.querySelector('.room-time-status');
      text.hidden=false;text.textContent=status.state==='free'?status.text.replace(/^空闲至\s*/, '至'):status.text;header.title=status.text;header.dataset.timeState=status.state;
    }
    const list=document.querySelector('.room-list-sheet');if(list)for(const mini of list.querySelectorAll('.mobile-room-mini'))mini.style.setProperty('--mini-now',Math.max(0,Math.min(12,clock.position??(clock.phase==='after'?12:0)))/12);
  }
  function finishDrag(cancelled=false){
    if(!drag)return;
    const currentDrag=drag;drag=null;
    try{currentDrag.target.releasePointerCapture(currentDrag.id);}catch{}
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
    const minute=minuteAtPointer(event.clientY);if(minute===null)return;
    event.preventDefault();stopSnap();if(desktop.matches)selectedMinute=minute;drag={id:event.pointerId,target,startY:event.clientY,moved:false};target.setPointerCapture(event.pointerId);updateNow();
  });
  document.addEventListener('pointermove',event=>{
    if(!drag||drag.id!==event.pointerId)return;
    if(event.clientY===drag.startY&&!drag.moved)return;drag.moved=true;
    const minute=minuteAtPointer(event.clientY);if(minute!==null){selectedMinute=minute;updateNow();}
  });
  document.addEventListener('pointerup',event=>{if(drag?.id===event.pointerId)finishDrag();});
  document.addEventListener('pointercancel',event=>{if(drag?.id===event.pointerId)finishDrag(true);});
  function showRoom(code,trigger){
    const room=rows.find(row=>row.code===code);if(!room)return;detailCode=code;
    panels.openRoom({room,date:state.date,cacheMode:state.cacheMode,availabilityLabel:classroomStatusAt(room,inspectClock()).text,trigger,onFavorite:()=>{
      if(favoriteStore&&!favorites.has(code)&&favorites.size>=8){const body=document.querySelector('.tt-panel-host[open] .tt-course-body');let hint=body.querySelector('[data-favorite-limit]');if(!hint){hint=document.createElement('p');hint.className='x-help';hint.dataset.favoriteLimit='';hint.setAttribute('role','alert');body.append(hint);}hint.textContent='最多收藏 8 间教室，请先取消一间收藏';return;}
      if(favorites.has(code))favorites.delete(code);else favorites.add(code);
      try{if(favoriteStore)saveNativeFavorites();else localStorage.setItem(favoriteKey,JSON.stringify([...favorites]));}catch{document.dispatchEvent(new Event('reminder-storage-error'));}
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
  desktop.addEventListener('change',()=>{cancel();selectedMinute=null;render();});
  if(globalThis.ResizeObserver)new ResizeObserver(()=>{fitDesktopColumns();updateNow();}).observe($('classroom-grid'));
  if(globalThis.MutationObserver)new MutationObserver(fitDesktopColumns).observe(document.documentElement,{attributes:true,attributeFilter:['data-style','data-theme']});
  document.fonts?.addEventListener('loadingdone',fitDesktopColumns);
  // Update only the visible foreground view; school data is never polled here.
  setInterval(()=>{
    if(document.hidden||$('classrooms-panel').hidden||!state)return;
    const clock=schoolClock(new Date(),state.date);
    if(selectedMinute!==null||!clock.isToday)updateNow();else if(clockState!==`${clock.date}|${clock.phase}|${clock.period}|${clock.nextPeriod}`)render();else updateNow(clock);
  },60000);
  return {render,cancel,setFavoriteStore(store){favoriteStore=store;if(state)render();},resetFavorites(){if(favoriteStore){favorites.clear();favoriteNames.clear();favoriteAccount='';favoritesOnly=false;}},onlyFavorites(value){favoritesOnly=Boolean(value);page=1;render();},refreshTime(replay=false){if(replay)freeNumbers.reset();updateNow();}};
}
