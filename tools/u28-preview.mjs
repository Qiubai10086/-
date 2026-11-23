import {classroomRows,orderedRoomBuildings,schoolClock,classroomTimeLabel,CLASSROOM_TIMES} from '/classrooms-data.mjs';
import {cleanLocation,courseTime,setRefreshButton,termWeeks,weekDates} from '/timetable.mjs';
import {examCurrentWeek,examSchedule} from '/exams.mjs';

const $=(selector,root=document)=>root.querySelector(selector);
const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const mins=time=>Number(time.slice(0,2))*60+Number(time.slice(3));
const ranges=CLASSROOM_TIMES.map(pair=>pair.map(mins));
const dayStart=ranges[0][0],dayEnd=ranges.at(-1)[1];
const percent=minute=>Math.max(0,Math.min(100,(minute-dayStart)/(dayEnd-dayStart)*100));
const startOf=span=>ranges[span.start-1][0],endOf=span=>ranges[span.end-1][1];
const weekday=date=>'周'+'日一二三四五六'[new Date(date+'T00:00:00Z').getUTCDay()];
const dayDiff=(date,base)=>(Date.parse(date)-Date.parse(base))/86400000;
const dateLabel=(date,today)=>({0:'今天',1:'明天',2:'后天'}[dayDiff(date,today)]??weekday(date));
const timeAt=min=>classroomTimeLabel(min);
const lessonText=(first,last)=>first===last?'第 '+first+' 节':'第 '+first+'–'+last+' 节';
const buildingName=(name,buildings)=>buildings.find(item=>name.includes(item.text))?.text;
function locationParts(value,buildings){
  const name=cleanLocation(value,''),building=buildingName(name,buildings);
  const match=name.match(/[A-Z]?\s*[-－]?\s*\d{3,5}(?!\d)/i);
  return {name,building,room:match?.[0].replace(/[\s\-－]/g,'')??name,floor:match?Math.floor(Number(match[0].match(/\d+/)[0])/100):null};
}
const awake=(room,min)=>room.spans.find(span=>span.free&&startOf(span)<=min&&endOf(span)>min);
const upcoming=(room,min)=>room.spans.find(span=>span.free&&startOf(span)>min);
const rangeData=(start,end)=>'data-left="'+percent(start)+'" data-width="'+(percent(end)-percent(start))+'"';
const slotOrder=(a,b)=>a.start-b.start||b.end-a.end;
const duration=min=>{const rounded=Math.ceil(min),h=Math.floor(rounded/60),m=rounded%60;return (h?h+'小时':'')+(m||!h?m+'分':'');};
const symbol={
  timeline:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h12M8 12h12M4 18h9"/></svg>',
  floors:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></svg>'
};
const choice=(key,label,active)=>'<button type="button" class="x-chip" data-u28-slot="'+key+'" aria-pressed="'+active+'">'+label+'</button>';
const copyCard=(label,copy,suffix,data='')=>'<'+(data?'button type="button" '+data:'div')+' class="u28-course-card '+(data.includes('exam')?'is-exam':'')+'"><span><small>'+esc(label)+'</small><strong>'+esc(copy)+'</strong></span>'+(suffix?'<b>'+esc(suffix)+'</b>':'')+'</'+(data?'button':'div')+'>';

export function installU28(samples,{day,demoReminderMinutes}){
  document.documentElement.dataset.u28='';
  const css=document.createElement('link');css.rel='stylesheet';css.href='/u28-preview.css';document.head.append(css);
  const config=samples['/api/config'],data=samples['/api/timetable'],examData=samples['/api/exams'];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),key='chazhi-preview-u28-room-view';
  const buildings=orderedRoomBuildings(config.buildings);
  let mode=localStorage.getItem(key),slot=null,selected=null,card,content,recommendation,frame,fade=[];
  const formDate=$('#date'),formBuilding=$('#building');
  const activeMode=()=>['timeline','floors'].includes(mode)?mode:document.documentElement.dataset.style==='mono'?'floors':'timeline';
  const selectedDate=()=>formDate.value||schoolClock().date;
  const selectedBuilding=()=>formBuilding.value||buildings[0].value;
  const minimum=()=>Number($('#classroom-continuity [aria-pressed=true]')?.dataset.min||1);
  function roomState(favorites=new Set(JSON.parse(localStorage.getItem('cev-favorite-rooms-v1')||'[]'))){
    const date=selectedDate(),id=selectedBuilding(),clock=schoolClock(new Date(),date);
    const snapshot=day(id,date);
    return {clock,snapshot,building:buildings.find(item=>item.value===id)?.text,
      rows:classroomRows(snapshot?.periods||{},{clock,favorites,minimum:minimum()})};
  }
  function setValue(input,value){
    if(input.value===value)return;
    input.value=value;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  }

  function timeBand({rows,clock,snapshot},allowFocus=false){
    if(!snapshot)return {html:'<p class="u28-empty" role="status">正在读取这一天的空教室。</p>'};
    if(!rows.length)return {html:'<p class="u28-empty">没有符合条件的教室。</p>'};
    const today=clock.isToday,min=Math.floor(clock.minute);
    const rowSlots=rows.map(room=>({room,current:today?awake(room,min):null,next:today?upcoming(room,min):room.spans.find(span=>span.free)}));
    const active=rowSlots.filter(entry=>entry.current);
    const next=rowSlots.filter(entry=>entry.next).sort((a,b)=>slotOrder(a.next,b.next))[0];
    const longest=today?null:rows.flatMap(room=>room.spans.filter(span=>span.free).map(span=>({room,span})))
      .sort((a,b)=>(endOf(b.span)-startOf(b.span))-(endOf(a.span)-startOf(a.span))||slotOrder(a.span,b.span))[0];
    const rec=today?active[0]:longest&&{room:longest.room,current:longest.span};
    let hero='';
    if(rec){
      const {room,current}=rec,loc=locationParts(room.name,buildings),end=endOf(current),start=startOf(current);
      const elapsed=today?Math.max(0,Math.min(1,(min-start)/(end-start))):0;
      hero='<div class="u28-hero-main"><div><span class="u28-kicker">'+(today?'现在去这间 · '+timeAt(min):'这天空得最久')+'</span>'+
        '<div class="u28-hero-room"><button type="button" data-room-detail="'+esc(room.code)+'">'+esc(loc.room)+'</button>'+
        '<span>'+[loc.floor?loc.floor+' 层':'',room.favorite?'已收藏':''].filter(Boolean).join(' · ')+'</span></div></div>'+
        (today&&active.length>1?'<button type="button" class="u28-more" data-u28-more>还有 '+(active.length-1)+' 间 ›</button>':'')+'</div>'+
        '<div class="u28-hero-time"><strong>'+duration(end-(today?min:start))+'</strong><span>一直空到 '+timeAt(end)+'（第 '+current.end+' 节）</span></div>'+
        (today?'<div class="u28-hero-progress" role="progressbar" aria-label="当前空闲段已过" aria-valuenow="'+Math.round(elapsed*100)+'"><i data-progress="'+elapsed+'"></i></div>':'');
    }else{
      hero='<div class="u28-hero-main"><div><span class="u28-kicker">'+(today?'现在 · '+timeAt(min):'这一天')+'</span><h2>现在没有空教室</h2></div></div>'+
        '<p>'+(next?'最早空出来 · '+esc(locationParts(next.room.name,buildings).room)+' · '+timeAt(startOf(next.next))+' 起':'今天没有剩余空闲时段')+'</p>';
    }
    const ticks=['08:00','12:00','16:00','21:00'];
    const axis='<div id="u28-room-list" tabindex="-1" class="u28-band-axis"><div aria-hidden="true">'+ticks.map(t=>'<span data-left="'+percent(mins(t))+'">'+t+'</span>').join('')+'</div></div>';
    const lines=rowSlots.map(({room,current,next})=>{
      const location=locationParts(room.name,buildings),unknown=!current&&!next&&room.cells.includes('unknown');
      const status=current?timeAt(endOf(current)):next?timeAt(startOf(next))+'起':unknown?'待查询':today?'今天满':'无空闲';
      const tone=current?'now':next?'later':'full';
      const spans=room.spans.filter(span=>span.free).map(span=>'<i class="u28-free-range'+(span===current?' is-current':'')+'" '+rangeData(startOf(span),endOf(span))+'></i>');
      const breaks=[[3,4],[7,8]].map(([before,after])=>'<i class="u28-band-break" '+rangeData(ranges[before][1],ranges[after][0])+'></i>');
      const line=today&&min>=dayStart&&min<=dayEnd?'<i class="u28-band-now" data-left="'+percent(min)+'"></i>':'';
      return '<button type="button" class="u28-band-row" data-room-detail="'+esc(room.code)+'" data-u28-tone="'+tone+'" '+(allowFocus&&selected===room.code?'data-u28-selected ':'')+
        'aria-label="'+esc([room.favorite?'已收藏':'',room.name,current?'空闲到 '+status:status].filter(Boolean).join(' · '))+'"><strong>'+
        (room.favorite?'<i aria-hidden="true">★</i>':'')+esc(location.room)+'</strong><span class="u28-band" aria-hidden="true">'+spans.join('')+breaks.join('')+line+'</span><span>'+status+'</span></button>';
    }).join('');
    return {hero:'<section class="u28-hero">'+hero+'</section>',html:axis+'<div class="u28-band-rows">'+lines+'</div>'};
  }

  function floorGrid({rows,clock,snapshot}){
    const ref=clock.period??Math.min(clock.nextPeriod??1,12);
    const pair=Math.min(11,Math.floor((ref-1)/2)*2+3);
    const choices=clock.isToday?[['now','现在',ref,ref],['next',lessonText(pair,pair+1),pair,pair+1]]:[['am','上午',1,4]];
    choices.push(['pm','下午',5,8],['eve','晚上',9,12]);
    const [active,,first,last]=choices.find(([id])=>id===slot)??choices[0];
    const status=room=>{
      const missing=room.cells[first-1]==='unknown';
      const span=room.spans.find(item=>item.free&&item.start<=first&&item.end>=first);
      if(!span)return missing?{state:'unknown',text:'待查询',free:false}:{state:'busy',text:'上课',free:false};
      return {state:span.end-first+1>=2?'free':'soon',text:span.end===12?'到晚上':'到'+timeAt(endOf(span)),free:true};
    };
    const statuses=rows.map(room=>({room,location:locationParts(room.name,buildings),...status(room)}));
    const counts=statuses.filter(item=>item.free).length;
    const groups=new Map();
    for(const item of statuses){
      const floor=item.location.floor;
      if(!groups.has(floor))groups.set(floor,[]);
      groups.get(floor).push(item);
    }
    const decks=[...groups].sort(([a],[b])=>(b??-1)-(a??-1)).map(([floor,items])=>{
      const cards=items.map(({room,location,state,text})=>'<button type="button" class="u28-cell" data-u28-state="'+state+'" data-room-detail="'+esc(room.code)+'"'+(selected===room.code?' data-u28-selected':'')+' aria-label="'+esc([room.favorite?'已收藏':'',room.name,text].filter(Boolean).join(' · '))+'"><strong>'+(room.favorite?'<i aria-hidden="true">★</i>':'')+esc(location.room)+'</strong><small>'+esc(text)+'</small></button>').join('');
      return '<section class="u28-floor"><h3>'+(floor==null?'楼层未知':floor+' 层')+'<span>空 '+items.filter(item=>item.free).length+' / '+items.length+'</span></h3><div class="u28-floor-grid">'+cards+'</div></section>';
    }).join('');
    const date=selectedDate(),headline='<div class="u28-floor-head"><div><strong>'+(snapshot?counts:'–')+'</strong> 间空着</div><span>'+weekday(date)+' · '+Number(date.slice(5,7))+'/'+Number(date.slice(8))+(active==='now'?' · '+timeAt(clock.minute):'')+'<br>'+lessonText(first,last)+'</span></div>';
    return headline+'<div class="u28-slots" role="group" aria-label="查看时段">'+choices.map(([id,label])=>choice(id,label,id===active)).join('')+'</div>'+
      (snapshot?decks||'<p class="u28-empty">没有符合条件的教室。</p>':'<p class="u28-empty" role="status">正在读取这一天的空教室。</p>')+
      (decks?'<div class="u28-legend"><span data-u28-state="free"><i></i>空 2 节以上</span><span data-u28-state="soon"><i></i>快要有课</span><span data-u28-state="busy"><i></i>上课中</span></div>':'');
  }

  function render(){
    if(!card?.isConnected)mount();
    if(!card?.isConnected||$('#workspace').hidden||$('#classrooms-panel').hidden)return;
    const state=roomState(),active=activeMode(),date=selectedDate(),today=state.clock.date;
    $('[data-u28-building] span',card).textContent=state.building;
    $('.mobile-all-rooms',card).textContent=state.rows.length+' 间';
    for(const control of card.querySelectorAll('[data-u28-mode]'))control.setAttribute('aria-pressed',String(control.dataset.u28Mode===active));
    const rail=$('.u28-dates',card),max=formDate.max||today,dates=[];
    for(let index=0;index<7;index++){
      const value=new Date(Date.parse(today)+index*86400000).toISOString().slice(0,10);
      if(value<=max)dates.push(value);
    }
    if(!dates.includes(date))dates.push(date);
    const dateHtml=dates.map(value=>'<button type="button" class="x-chip" data-u28-date="'+value+'" aria-pressed="'+(date===value)+'">'+dateLabel(value,today)+'</button>').join('')+
      '<button type="button" class="x-chip" data-room-calendar>日历</button>';
    if(rail.dataset.markup!==dateHtml){rail.innerHTML=dateHtml;rail.dataset.markup=dateHtml;}
    const filter=$('[data-u28-continuity]',card);
    filter.textContent=minimum()===1?'连续空闲 ▾':'连续 ≥'+minimum()+' 节 ▾';
    const stamp=$('#mobile-room-stamp')?.textContent||[$('#updated')?.textContent,$('#room-status')?.textContent].filter(Boolean).join(' · ');
    $('.u28-status span',card).textContent=stamp;
    setRefreshButton($('[data-u28-refresh]',card),'空教室',$('#room-status')?.dataset.phase==='loading',!$('#refresh').disabled);
    if(document.querySelector('dialog.u27-dialog[open]'))return;
    const {hero='',html}=active==='timeline'?timeBand(state,true):{html:floorGrid(state)};
    if(recommendation.dataset.markup!==hero){
      recommendation.innerHTML=hero;recommendation.dataset.markup=hero;recommendation.hidden=!hero;
      const progress=$('[data-progress]',recommendation);
      if(progress)progress.style.transform='scaleX('+progress.dataset.progress+')';
    }
    if(content.dataset.markup!==html){
      const focused=document.activeElement,slotKey=focused?.dataset.u28Slot,code=content.contains(focused)?focused?.dataset.roomDetail:null;
      content.innerHTML=html;content.dataset.markup=html;
      for(const node of content.querySelectorAll('[data-left]')){
        node.style.setProperty('--u28-left',node.dataset.left+'%');
        if(node.dataset.width)node.style.setProperty('--u28-width',node.dataset.width+'%');
      }
      if(slotKey)$(`[data-u28-slot="${CSS.escape(slotKey)}"]`,content)?.focus({preventScroll:true});
      if(code)$(`[data-room-detail="${CSS.escape(code)}"]`,content)?.focus({preventScroll:true});
    }
  }
  function schedule(){
    if(frame)return;
    frame=requestAnimationFrame(()=>{frame=0;render();});
  }
  function mount(){
    const workspace=$('#workspace');
    if(!workspace)return;
    card=document.createElement('div');card.className='u28-rooms';
    card.innerHTML='<header class="u28-tools"><div class="u28-pickers"><button type="button" class="x-chip" data-u28-building aria-label="选择教学楼"><span></span> ▾</button>'+
      '<div class="u28-modes" role="group" aria-label="空教室看法"><button type="button" data-u28-mode="timeline" aria-label="时间带" title="时间带">'+symbol.timeline+'</button><button type="button" data-u28-mode="floors" aria-label="楼层格" title="楼层格">'+symbol.floors+'</button></div>'+
      '<button type="button" class="x-chip mobile-all-rooms" aria-label="查看全部教室小格"></button></div>'+
      '<div class="u28-tools-actions"><button type="button" class="x-ico refresh-button" data-u28-refresh aria-label="刷新空教室"></button><div data-u28-bell-slot></div></div></header>'+
      '<p class="u28-status"><span role="status"></span><small>演示数据</small></p><div class="u28-recommendation" hidden></div>'+
      '<div class="u28-date-controls"><div class="u28-dates" role="group" aria-label="查询日期"></div><button type="button" class="x-chip" data-u28-continuity></button></div>'+
      '<div class="u28-room-content"></div>';
    workspace.append(card);content=$('.u28-room-content',card);recommendation=$('.u28-recommendation',card);
    card.addEventListener('click',event=>{
      const target=event.target.closest('button');
      if(!target)return;
      if(target.dataset.u28Mode){
        const next=target.dataset.u28Mode;
        localStorage.setItem(key,next);
        fade.forEach(animation=>animation.cancel());
        if(activeMode()===next)return;
        if(reduced.matches){mode=next;render();return;}
        const sections=[content,recommendation];
        fade=sections.map(section=>section.animate([{opacity:1},{opacity:0}],{duration:75,fill:'forwards'}));
        Promise.all(fade.map(animation=>animation.finished)).then(()=>{
          mode=next;render();fade.forEach(animation=>animation.cancel());
          fade=sections.map(section=>section.animate([{opacity:0},{opacity:1}],{duration:75}));
        },()=>{});
      }else if(target.dataset.u28Slot){slot=target.dataset.u28Slot;render();}
      else if(target.dataset.u28Date){slot=null;setValue(formDate,target.dataset.u28Date);schedule();}
      else if(target.hasAttribute('data-u28-refresh'))$('#filters').requestSubmit();
      else if(target.hasAttribute('data-u28-more')){
        const list=$('#u28-room-list');
        list?.focus({preventScroll:true});
        list?.scrollIntoView({behavior:reduced.matches?'instant':'smooth',block:'start'});
      }
    });
  }
  const observer=new MutationObserver(schedule);
  for(const parent of ['#classroom-grid','#room-status','#updated','#classroom-continuity','#building'])
    observer.observe($(parent),{childList:true,subtree:true,attributes:parent==='#classroom-continuity',attributeFilter:parent==='#classroom-continuity'?['aria-pressed']:undefined});
  observer.observe($('#classrooms-panel'),{attributes:true,attributeFilter:['hidden']});
  observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-style','data-theme']});
  formBuilding.addEventListener('change',schedule);formDate.addEventListener('change',schedule);
  document.addEventListener('visibilitychange',schedule);
  setInterval(schedule,15000);
  mount();schedule();

  function selectRoom(code){
    selected=code;
    content.querySelectorAll('[data-room-detail]').forEach(button=>button.toggleAttribute('data-u28-selected',button.dataset.roomDetail===code));
  }
  function locateRoom(code,{building,date}={}){
    $('#tab-classrooms').click();
    if(building)setValue(formBuilding,building);
    if(date)setValue(formDate,date);
    // A recommended room exists in the date cache; reveal it even if a current filter excludes it.
    if(!roomState().rows.some(room=>room.code===code))$('#room-filter-all').click();
    render();selectRoom(code);
    const row=content.querySelector(`[data-room-detail="${CSS.escape(code)}"]:not(.u28-hero-room button)`);
    row?.scrollIntoView({block:'center',behavior:reduced.matches?'instant':'smooth'});
    row?.focus({preventScroll:true});
  }

  function courseContent(course,viewWeek,reminderEnabled){
    const now=new Date(),today=schoolClock(now).date,dates=weekDates(config,viewWeek),date=dates[course.weekday-1];
    const location=locationParts(course.location,buildings),info=courseTime(course),clock=info.clock.split('–');
    const same=data.courses.filter(item=>item.name===course.name);
    const sessions=same.flatMap(item=>Array.isArray(item.weeks)?item.weeks.flatMap(week=>{
      if(!item.weekday||!item.periods?.length)return [];
      const d=weekDates(config,week)[item.weekday-1],r=ranges[item.periods.at(-1)-1];
      if(!d||!r)return [];
      return [{item,week,date:d,starts:Date.parse(d+'T'+CLASSROOM_TIMES[item.periods[0]-1][0]+':00+08:00'),ends:Date.parse(d+'T'+timeAt(r[1])+':00+08:00')}];
    }):[]).sort((a,b)=>a.starts-b.starts);
    const occurrence=sessions.find(item=>item.item===course&&item.week===viewWeek);
    const next=sessions.find(item=>item.starts>Math.max(now.getTime(),occurrence?.starts??0));
    const total=termWeeks(config),currentWeek=examCurrentWeek(config,now)??config.week;
    const finished=sessions.filter(item=>item.ends<=now.getTime()).length;
    const exam=examSchedule(examData,config,now).find(item=>item.exam.name===course.name&&!item.past);
    const byWeek=new Set(sessions.map(item=>item.week));
    const progress=sessions.length?'<div class="u28-term"><div><span>这学期 第 '+currentWeek+' / '+total+' 周</span><span>已上 '+finished+' 次 · 剩 '+(sessions.length-finished)+' 次</span></div><div class="u28-weeks">'+
      Array.from({length:total},(_,index)=>{
        const week=index+1,state=exam?.week===week?'exam':week===currentWeek?'focus':byWeek.has(week)&&week<currentWeek?'past':byWeek.has(week)?'future':'none';
        return '<i data-state="'+state+'" aria-label="第 '+week+' 周'+(state==='exam'?' · 考试':'')+'"></i>';
      }).join('')+'</div></div>':'';
    const examCard=exam?copyCard(exam.exam.kind||'考试',[exam.date?Number(exam.date.slice(5,7))+' 月 '+Number(exam.date.slice(8))+' 日':'时间待公布',cleanLocation(exam.exam.location,'')].filter(Boolean).join(' · '),
      exam.countdown===null?'':exam.countdown===0?'今天':'还有 '+exam.countdown+' 天',`data-u28-exam="${exam.index}"`):'';
    const nextCard=next?copyCard('下次上课',[courseTime(next.item).label.replace(/^星期/,'周'),cleanLocation(next.item.location,'')].filter(Boolean).join(' · '),dateLabel(next.date,today)):'';
    const end=course.periods?.length?ranges[course.periods.at(-1)-1]?.[1]:null;
    const choices=date&&location.building&&end!=null?buildings.flatMap(building=>{
      const cached=day(building.value,date);
      if(!cached)return [];
      return classroomRows(cached.periods).flatMap(room=>{
        const span=awake(room,end),loc=locationParts(room.name,buildings),sameBuilding=building.text===location.building;
        if(!span||sameBuilding&&loc.room===location.room)return [];
        return [{room,span,loc,building,sameBuilding,sameFloor:sameBuilding&&location.floor!=null&&loc.floor===location.floor}];
      });
    }):[];
    choices.sort((a,b)=>Number(b.sameBuilding)-Number(a.sameBuilding)||Number(b.sameFloor)-Number(a.sameFloor)||endOf(b.span)-endOf(a.span));
    const study=choices[0];
    const studyCard=study?copyCard('下课后就近自习',[(study.sameBuilding?'':study.building.text+' ')+study.loc.room+(study.sameFloor?' 同层':''),'空到 '+timeAt(endOf(study.span))].join(' · '),'去看 ›',
      `data-u28-study="${esc(study.room.code)}" data-u28-study-building="${esc(study.building.value)}" data-u28-study-date="${esc(date)}"`):'';
    const overlap=date&&course.periods?.length?data.courses.filter(item=>item!==course&&item.weekday===course.weekday&&item.weeks?.includes(viewWeek)&&item.periods?.some(p=>course.periods.includes(p))):null;
    const footer=[overlap?'同一节还有：'+(overlap.length?overlap.length+' 门课':'无冲突'):'',reminderEnabled?'提醒：课前 '+demoReminderMinutes+' 分钟':''].filter(Boolean);
    const timeCard=date&&info.clock!=='时间待核实'?'<div><small>'+esc(dateLabel(date,today)+' · '+info.label.replace(/^星期\S+\s*/,''))+'</small><strong>'+esc(clock[0])+'</strong>'+(clock[1]?'<span> – '+esc(clock[1])+'</span>':'')+'</div>':'';
    const locCard=location.name?'<div>'+ (location.building?'<small>'+esc(location.building)+'</small>':'')+'<strong>'+esc(location.room)+'</strong>'+(location.floor?'<span> '+location.floor+' 层</span>':'')+'</div>':'';
    const meta=[cleanLocation(course.teacher,''),[course.category,Number.isFinite(course.credits)?course.credits+' 学分':null].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
    return {meta,html:'<div class="u28-course-content">'+(timeCard||locCard?'<div class="u28-course-facts">'+timeCard+locCard+'</div>':'')+progress+examCard+nextCard+studyCard+
      (footer.length?'<div class="u28-course-foot">'+footer.map(item=>'<span>'+esc(item)+'</span>').join('')+'</div>':'')+'</div>'};
  }

  return {roomState,selectRoom,locateRoom,courseContent};
}
