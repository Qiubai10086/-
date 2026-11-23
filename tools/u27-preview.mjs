import {classroomRows,orderedRoomBuildings,schoolClock,CLASSROOM_TIMES} from '/classrooms-data.mjs';
import {classroomRoomListHtml} from '/classrooms.mjs';
import {courseTime,nextLessonState,weekDates,shortLocation,cleanLocation,cleanRoomName,remainingCourseWeeks,coursePalette} from '/timetable.mjs';
import {closeOriginPop} from '/origin-pop.mjs';
import {settleOdometers} from '/odometer.mjs';

const openEase='cubic-bezier(.2,.8,.2,1)',closeEase='cubic-bezier(.4,0,1,1)';
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const $=(selector,root=document)=>root.querySelector(selector);
const clamp=(value,min,max)=>Math.min(Math.max(value,min),max);
const fullTitle={classrooms:'空教室提醒',timetable:'课程提醒',exams:'考试提醒'};
const bell='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 6-3 7-3 9h18c0-2-3-3-3-9m-8 12a2 2 0 0 0 4 0"/></svg>';
const field=(title,value,full=false)=>`<div${full?' class="u27-full"':''}><dt>${esc(title)}</dt><dd>${esc(value)}</dd></div>`;
const lessonRange=(start,end)=>start===end?`第 ${start} 节`:`第 ${start}–${end} 节`;

export function installU27(samples,{original=false,preview}={}){
  const css=document.createElement('link');
  css.rel='stylesheet';css.href='/u27-preview.css';
  document.head.append(css);
  document.documentElement.dataset.u27='';
  if(!original)document.documentElement.dataset.u27Supplement='';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)'),wide=matchMedia('(min-width:900px)');
  const config=samples['/api/config'],timetable=samples['/api/timetable'],examRows=samples['/api/exams'].exams;
  const favorites=new Set(JSON.parse(localStorage.getItem('cev-favorite-rooms-v1')||'[]'));
  const preferences=new Map();
  let current,selectedRoom;

  function remove(layer,restoreFocus=false){
    layer.animations.forEach(animation=>animation.cancel());
    if(layer.host instanceof HTMLDialogElement)layer.host.close();
    layer.host.remove();
    layer.anchor.removeAttribute('aria-expanded');
    if(current===layer)current=null;
    if(restoreFocus&&layer.anchor.isConnected)layer.anchor.focus({preventScroll:true});
  }

  function movement(layer,opening,{from}={}){
    const key=opening?'open':'close';
    const duration=reduced.matches?0:layer.dim?(opening?300:220):(opening?200:150);
    const options={duration,easing:opening?openEase:closeEase,fill:'both'};
    const motion=layer.dim?wide.matches?'translateX(calc(100% + 32px))':'translateY(90dvh)'
      :layer.kind==='inline'?'translateY(-10px)':`translateY(${layer.below?-5:5}px) scale(.96)`;
    const rest=layer.dim?layer.rest:layer.kind==='inline'?'translateY(0)':'translateY(0) scale(1)';
    const start={opacity:layer.dim?1:0,transform:motion};
    const end={opacity:1,transform:rest};
    const frames=reduced.matches?(opening?[{opacity:0},{opacity:1}]:[{opacity:1},{opacity:0}])
      :opening?[start,end]:[from??end,start];
    const dimOpacity=!opening&&layer.dim?Number(getComputedStyle(layer.dim).opacity):1;
    const kinds=[[layer.panel,frames],...(layer.dim?[[layer.dim,opening?[{opacity:0},{opacity:1}]:[{opacity:dimOpacity},{opacity:0}]]]:[])];
    settleOdometers();
    for(const animation of layer.animations)animation.cancel();
    const animations=kinds.map(([node,states])=>node.animate(states,options));
    layer.animations=animations;
    // Paint the mounted layer at frame zero. Timeline markers cover the movement
    // interval after its first keyframe and layer promotion.
    for(const animation of animations){animation.pause();animation.currentTime=0;}
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(layer.animations!==animations||current!==layer)return;
      performance.mark(`u27:${layer.kind}:${key}:start`);
      for(const animation of animations)animation.play();
    }));
    return Promise.all(animations.map(animation=>animation.finished)).then(()=>{
      performance.mark(`u27:${layer.kind}:${key}:end`);
      if(layer.animations===animations){for(const animation of animations)animation.cancel();layer.animations=[];}
      return true;
    },()=>false);
  }

  function dismiss({restoreFocus=false,immediate=false,next,from}={}){
    const layer=current;
    if(!layer||layer.closing&&!immediate)return;
    layer.closing=true;
    if(immediate){remove(layer,restoreFocus);next?.();return;}
    performance.mark(`u27:${layer.kind}:close:mount`);
    const style=getComputedStyle(layer.panel);
    const pose=from??{transform:style.transform,opacity:Number(style.opacity)};
    movement(layer,false,{from:pose}).then(finished=>{
      if(finished){remove(layer,restoreFocus);next?.();}
    });
  }

  function begin(kind,anchor,host,panel,dim=null,after=null){
    dismiss({immediate:true});
    closeOriginPop();
    const layer={kind,host,anchor,panel,dim,animations:[],rest:wide.matches?'none':'translateY(40dvh)'};
    current=layer;
    performance.mark(`u27:${kind}:open:mount`);
    if(after)after.after(host);else document.body.append(host);
    anchor.setAttribute('aria-expanded','true');
    return layer;
  }

  function popup(anchor,{kind='bubble',label,html,select}){
    if(current?.anchor===anchor){dismiss();return;}
    const panel=document.createElement('section');
    panel.className=`u27-popup u27-${kind==='bubble'?'bubble':'menu'}`;
    panel.setAttribute('role',kind==='menu'&&html.includes('menuitemradio')?'menu':'dialog');
    panel.setAttribute('aria-label',label);
    panel.innerHTML=html;
    const layer=begin(kind,anchor,panel,panel);
    const from=anchor.getBoundingClientRect(),box=panel.getBoundingClientRect();
    const center=from.left+from.width/2,gap=kind==='bubble'?10:6;
    const below=from.top-box.height-gap<10;
    layer.below=below;
    const left=clamp(center-box.width/2,12,document.documentElement.clientWidth-box.width-12);
    let top=below?from.bottom+gap:from.top-box.height-gap;
    top=clamp(top,10,innerHeight-box.height-10);
    panel.style.left=`${left}px`;
    panel.style.top=`${top}px`;
    panel.style.setProperty('--u27-tip',`${clamp(center-left,15,box.width-15)}px`);
    panel.style.setProperty('--u27-origin',below?'top':'bottom');
    panel.dataset.tip=below?'below':'above';
    if(kind==='menu')panel.removeAttribute('data-tip');
    const active=$('[aria-checked=true]',panel);
    if(active){
      const options=active.parentElement;
      options.scrollTop=Math.max(0,active.offsetTop-(options.clientHeight-active.offsetHeight)/2);
    }
    panel.addEventListener('click',event=>select?.(event.target,panel));
    panel.addEventListener('keydown',event=>{
      if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
      const options=[...panel.querySelectorAll('[role=menuitemradio]')];
      if(!options.length)return;
      const here=options.indexOf(document.activeElement);
      const index=event.key==='Home'?0:event.key==='End'?options.length-1:(here+(event.key==='ArrowDown'?1:-1)+options.length)%options.length;
      event.preventDefault();options[index].focus();
    });
    movement(layer,true);
    (active||$('button, input',panel))?.focus({preventScroll:true});
  }

  function sheet(anchor,title,html,select,{compact=false,color,initial,meta,roomPanel=false,headerAction,opened}={}){
    const host=document.createElement('dialog');
    host.className='u27-dialog';
    host.setAttribute('aria-label',title);
    host.innerHTML=`<div class="u27-dimmer"></div><section class="u27-sheet">
      <header class="u27-sheet-heading"><button type="button" class="u27-handle" aria-label="展开面板"><span aria-hidden="true"></span></button>
      <h2>${esc(title)}</h2><button type="button" class="u27-close" data-u27-close aria-label="关闭">×</button></header>
      <div class="u27-sheet-body">${html}</div></section>`;
    const panel=$('.u27-sheet',host),dim=$('.u27-dimmer',host),handle=$('.u27-handle',host);
    if(initial){
      panel.classList.add(roomPanel?'u28-room-sheet':'u28-course-sheet');
      if(color!==undefined)panel.classList.add('tt-sheet-color-'+color);
      panel.style.setProperty('--u28-sheet-stop',initial*100+'dvh');
      panel.style.setProperty('--u28-sheet-shift',(90-initial*100)+'dvh');
      if(meta) $('h2',panel).insertAdjacentHTML('afterend','<p class="u28-sheet-meta">'+esc(meta)+'</p>');
      if(headerAction)$('[data-u27-close]',panel).insertAdjacentHTML('beforebegin',headerAction);
    }else if(compact){
      panel.classList.add('u27-legacy-detail',`tt-sheet-color-${color??0}`);
      panel.dataset.compact='';
      if(color!==undefined)$('h2',panel).classList.add('u27-colored-title');
    }
    const layer=begin('sheet',anchor,host,panel,dim);
    const stops=initial?[initial,.9]:compact?[.32,.5,.9]:[.5,.9];
    const pose=level=>`translateY(${Math.round((.9-stops[level])*100)}dvh)`;
    let level=0;
    if(!wide.matches)layer.rest=pose(0);
    host.showModal();
    panel.style.setProperty('--u27-heading',`${$('.u27-sheet-heading',host).offsetHeight}px`);
    host.addEventListener('cancel',event=>{event.preventDefault();dismiss({restoreFocus:true});});
    host.addEventListener('click',event=>{
      if(event.target===dim||event.target===host||event.target.closest('[data-u27-close]'))dismiss({restoreFocus:event.detail===0});
      else select?.(event.target,host);
    });
    $('[data-u27-close]',host).focus({preventScroll:true});
    const opening=movement(layer,true);
    if(opened)void opening.then(()=>{if(host.isConnected&&!layer.closing)void opened(host);});

    function snap(target,from){
      const expanded=stops[target]===.9,rest=pose(target);
      const applyStop=()=>{
        panel.toggleAttribute('data-compact',stops[target]===.32);
        panel.toggleAttribute('data-expanded',expanded);
        panel.style.transform='';
      };
      if(reduced.matches){
        applyStop();
      }else{
        const animation=panel.animate([{transform:from},{transform:rest}],{duration:220,easing:openEase,fill:'both'});
        layer.animations=[animation];
        animation.finished.then(()=>{
          applyStop();animation.cancel();
        },()=>{});
      }
      layer.rest=rest;
      level=target;
      handle.setAttribute('aria-label',expanded?'收起面板':'展开面板');
    }
    let drag,frame;
    handle.addEventListener('pointerdown',event=>{
      if(wide.matches||event.button!==0||layer.closing)return;
      const base=new DOMMatrixReadOnly(getComputedStyle(panel).transform).m42;
      panel.style.transform=`translateY(${base}px)`;
      for(const animation of layer.animations)animation.cancel();
      layer.animations=[];
      drag={id:event.pointerId,y:event.clientY,last:event.clientY,time:event.timeStamp,base,position:base,velocity:0};
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove',event=>{
      if(drag?.id!==event.pointerId)return;
      const diff=event.clientY-drag.last,delta=event.timeStamp-drag.time;
      if(delta>0)drag.velocity=diff/delta;
      drag.last=event.clientY;drag.time=event.timeStamp;
      drag.position=Math.max(0,drag.base+event.clientY-drag.y);
      if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(drag)panel.style.transform=`translateY(${drag.position}px)`;});
    });
    function finishDrag(event){
      if(drag?.id!==event.pointerId)return;
      const state=drag;
      drag=null;cancelAnimationFrame(frame);frame=0;
      const change=event.clientY-state.y,velocity=event.timeStamp-state.time>90?0:state.velocity;
      const from=`translateY(${state.position}px)`;
      if(event.type==='pointercancel'){snap(level,from);return;}
      if(change>12&&(velocity>.4||state.position>innerHeight*(.9-stops[0]+.14))){dismiss({from:{transform:from,opacity:1}});return;}
      if(Math.abs(change)<5){snap((level+1)%stops.length,from);return;}
      const height=.9-state.position/innerHeight;
      snap(stops.reduce((best,stop,index)=>Math.abs(stop-height)<Math.abs(stops[best]-height)?index:best,0),from);
    }
    handle.addEventListener('pointerup',finishDrag);
    handle.addEventListener('pointercancel',finishDrag);
    handle.addEventListener('click',event=>{
      if(event.detail===0)snap((level+1)%stops.length,getComputedStyle(panel).transform);
    });
    return host;
  }

  function roomState(){
    if(preview)return preview.roomState(favorites);
    const clock=schoolClock(new Date(),$('#date')?.value);
    const minimum=Number($('#classroom-continuity [aria-pressed=true]')?.dataset.min||1);
    return {clock,rows:classroomRows(samples['/api/day'].periods,{clock,favorites,minimum})};
  }
  const roomName=room=>room.name.replace(/^.*?楼\s*/,'');
  const freeNow=(room,clock)=>{
    const period=clock.period??clock.nextPeriod;
    return room.spans.find(span=>span.free&&period>=span.start&&period<=span.end);
  };
  function roomStatus(room,clock){
    const span=freeNow(room,clock);
    return span?`空到第 ${span.end} 节`:room.nextStart?`第 ${room.nextStart} 节起空闲`:'暂无连续空闲';
  }

  function roomBubble(anchor){
    const {clock,rows}=roomState(),room=rows.find(item=>item.code===anchor.dataset.roomDetail);
    if(!room)return;
    const start=Number(anchor.dataset.spanStart),end=Number(anchor.dataset.spanEnd);
    const status=start?`${lessonRange(start,end)}${anchor.matches('.room-free,.room-short')?'空闲':anchor.matches('.room-unknown')?'待查询':'有课'}`:roomStatus(room,clock);
    const favorite=favorites.has(room.code);
    popup(anchor,{label:'教室信息',html:`<div class="u27-bubble-copy"><strong>${esc(roomName(room))}</strong><p>${esc(status)}</p></div>
      <button type="button" data-u27-action aria-pressed="${favorite}">${favorite?'★ 取消收藏':'☆ 收藏教室'}</button>`,
      select(target){
        const action=target.closest('[data-u27-action]');
        if(!action)return;
        if(favorites.has(room.code))favorites.delete(room.code);else favorites.add(room.code);
        action.textContent=favorites.has(room.code)?'★ 取消收藏':'☆ 收藏教室';
        action.setAttribute('aria-pressed',String(favorites.has(room.code)));
      }});
  }

  function courseSheet(anchor,courses){
    const markup=courses.map(course=>{
      const time=courseTime(course);
      return `<section>${courses.length>1?`<h3>${esc(course.name)}</h3>`:''}<dl class="u27-fields">${field('时间',time.label+' · '+time.clock,true)}${field('地点',course.location,true)}${field('教师',course.teacher||'待公布')}${field('周次',course.weekText||'待公布')}</dl></section>`;
    }).join('');
    sheet(anchor,courses.length===1?courses[0].name:`${courses.length} 节课`,markup);
  }

  const detailField=(label,value,wide=false)=>`<div${wide?' class="is-wide"':''}><dt>${label}</dt><dd>${value}</dd></div>`;
  const timeLines=(date,time)=>`<span class="tt-time-line">${esc(date)}</span><span class="tt-time-line">${esc(time)}</span>`;
  const weekday=date=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',weekday:'long'}).format(new Date(date+'T00:00:00+08:00'));
  function legacyRoom(anchor){
    const {rows}=roomState();
    const room=rows.find(item=>item.code===anchor.dataset.roomDetail);
    if(!room)return;
    if(preview){openPreviewRoom(anchor,room);return;}
    const date=$('#date').value;
    const availability=room.nowFree?`空到第${room.availableUntil}节`:room.nextStart!=null?`第${room.nextStart}节起空闲`
      :room.availability==='unknown'?'部分节次未知':'今天没有剩余空闲';
    const windows=room.spans.filter(span=>span.free).map(span=>`<div class="x-li">${esc(lessonRange(span.start,span.end))}${span.matches?'':' · 不足所选连续长度'}</div>`).join('');
    const favoriteLabel=()=>favorites.has(room.code)?'★ 已收藏':'☆ 收藏教室';
    const dateValue=timeLines(`${date} ${weekday(date)}`,`${CLASSROOM_TIMES[0][0]}–${CLASSROOM_TIMES.at(-1)[1]} · 第1–12节`);
    sheet(anchor,cleanRoomName(room.name),`<dl class="tt-course-grid">${detailField('日期',dateValue)}
      ${room.capacity?detailField('座位',esc(room.capacity)):''}${detailField('当前安排',esc(availability),true)}</dl>
      <button type="button" class="x-chip u27-room-favorite" aria-pressed="${favorites.has(room.code)}">${favoriteLabel()}</button>
      <section class="tt-course-section"><h3>全天空闲</h3>${windows||'<p class="tt-course-value">没有可确认的空闲节次。</p>'}</section>
      <p class="x-help">学校查询结果，仅表示返回空闲的节次。未返回空闲不等同于已占用，未知节次不合并。</p>`,target=>{
        const favorite=target.closest('.u27-room-favorite');
        if(!favorite)return;
        if(favorites.has(room.code))favorites.delete(room.code);else favorites.add(room.code);
        favorite.textContent=favoriteLabel();
        favorite.setAttribute('aria-pressed',String(favorites.has(room.code)));
      },{compact:true,color:0});
  }

  function openPreviewRoom(anchor,room){
    preview.selectRoom(room.code);
    const detail=preview.roomDetail(room);
    const favoriteLabel=()=>favorites.has(room.code)?'★ 已收藏':'☆ 收藏';
    const favorite='<button type="button" class="x-chip u27-room-favorite" aria-pressed="'+favorites.has(room.code)+'">'+favoriteLabel()+'</button>';
    const host=sheet(anchor,detail.title,detail.html,(target,host)=>{
      const button=target.closest('.u27-room-favorite');
      if(!button){detail.choose(target,host);return;}
      if(favorites.has(room.code))favorites.delete(room.code);else favorites.add(room.code);
      localStorage.setItem('cev-favorite-rooms-v1',JSON.stringify([...favorites]));
      button.textContent=favoriteLabel();
      button.setAttribute('aria-pressed',String(favorites.has(room.code)));
    },{initial:.72,meta:detail.meta,roomPanel:true,headerAction:favorite,opened:detail.fill});
    detail.position(host);
  }

  function legacyCourse(anchor,courses,week){
    const course=courses[0],color=coursePalette(timetable.courses).get(String(course.name||''))||0;
    const options={compact:true,color};
    if(courses.length>1){
      const groups=courses.map(item=>{
        const {label,clock}=courseTime(item);
        return `<details class="tt-course-slot tt-group-course"><summary><div><strong>${esc(item.name)}</strong><small>${esc(label)} · ${esc(clock)}</small>
          <small>${esc(cleanLocation(item.location,'地点未安排'))}</small><small>${esc(cleanLocation(item.teacher,'教师未注明'))}</small></div></summary>
          <dl class="tt-course-grid">${detailField('周次',esc(item.weekText||'周次未明确'),true)}
          ${item.adjusted?detailField('调课','有调课记录，请以学校最新安排为准',true):''}
          ${item.tentative?detailField('安排','待筛选课程，请核对学校安排',true):''}</dl></details>`;
      }).join('');
      sheet(anchor,`${courses.length} 门课重叠`,groups,null,options);
      return;
    }
    const {label,clock}=courseTime(course),date=weekDates(config,week)[course.weekday-1];
    const time=timeLines(date?`${date} ${weekday(date)}`:label,`${clock} · ${label.replace(/^星期\S+\s*/,'')}`);
    const same=timetable.courses.filter(item=>item.name===course.name&&item.weeks?.includes(week))
      .sort((a,b)=>a.weekday-b.weekday||a.periods[0]-b.periods[0]);
    const slots=same.map(item=>{
      const {label,clock}=courseTime(item),current=item===course;
      return `<div class="tt-course-slot${current?' is-current':''}"${current?' aria-current="true"':''}><div>${esc(label)}
        <small>${esc(clock)} · ${esc(shortLocation(item.location))}</small></div>${current?'<span class="tt-course-tag">当前</span>':''}</div>`;
    }).join('');
    const remaining=remainingCourseWeeks(timetable.courses,course.name,week);
    sheet(anchor,course.name,`<dl class="tt-course-grid">${detailField('时间',time)}${detailField('周次',esc(course.weekText||'周次未明确'))}
      ${detailField('地点',esc(cleanLocation(course.location,'地点未安排')),true)}</dl>
      <div class="tt-course-more"><div class="tt-course-separator"></div><p class="tt-course-label">老师</p>
      <p class="tt-course-value">${esc(cleanLocation(course.teacher,'教师未注明'))}</p>
      ${course.adjusted?'<p class="tt-course-warning">本课程有调课，以学校通知为准</p>':''}
      ${course.tentative?'<p class="tt-course-warning">待筛选课程，请核对学校安排</p>':''}
      <section class="tt-course-section"><h3>${week===config.week?'本周这门课':`第 ${week} 周这门课`}${same.length?` · ${same.length} 次`:''}</h3>
        ${slots||'<p class="tt-course-value">暂无可核对的当周记录。</p>'}</section>
      ${remaining?`<section class="tt-course-section"><h3>剩余</h3><p class="tt-course-value">还有 ${remaining.remaining} 周，第 ${remaining.last} 周结课</p></section>`:''}</div>`,null,options);
  }

  function openCourse(anchor){
    if(anchor.id==='timetable-next'){
      const state=nextLessonState(timetable,config),course=state.course||state.future?.course;
      if(course){
        if(preview)openPreviewCourse(anchor,course,state.future?.week??config.week);
        else courseSheet(anchor,[course]);
      }
      return;
    }
    const ids=(anchor.dataset.courseGroup||anchor.dataset.course).split(',').map(Number);
    const courses=ids.map(index=>timetable.courses[index]).filter(Boolean);
    if(!courses.length)return;
    if(preview){
      const week=Number($('#week')?.value)||config.week;
      if(courses.length===1)openPreviewCourse(anchor,courses[0],week);
      else sheet(anchor,courses.length+' 门课重叠',courses.map((course,index)=>'<button type="button" class="tt-course-slot" data-u28-overlap="'+index+'">'+esc(course.name)+'</button>').join(''),target=>{
        const button=target.closest('[data-u28-overlap]');
        if(button)openPreviewCourse(anchor,courses[Number(button.dataset.u28Overlap)],week);
      });
      return;
    }
    if(!original&&anchor.matches('.x-c')){legacyCourse(anchor,courses,Number($('#week')?.value)||config.week);return;}
    if(!anchor.matches('.x-c')){courseSheet(anchor,courses);return;}
    const course=courses[0],time=courseTime(course);
    popup(anchor,{label:'课程信息',html:`<div class="u27-bubble-copy"><strong>${esc(course.name)}${courses.length>1?`等 ${courses.length} 门`:''}</strong>
      <p>${esc(course.location)} · ${esc(time.label.replace(/^星期.\s*/,''))}</p><p>${esc(time.clock)}</p></div>
      <button type="button" data-u27-action>详情</button>`,
      select(target){if(target.closest('[data-u27-action]'))courseSheet(anchor,courses);}});
  }

  function openPreviewCourse(anchor,course,week){
    const {html,meta}=preview.courseContent(course,week,preferences.get('课前提醒')!==false);
    const color=coursePalette(timetable.courses).get(String(course.name||''))||0;
    sheet(anchor,course.name,html,target=>{
      const exam=target.closest('[data-u28-exam]'),study=target.closest('[data-u28-study]');
      if(exam){
        const index=exam.dataset.u28Exam;
        $('#tab-exams').click();
        openExam($('#tab-exams'),{index});
      }else if(study){
        const {u28Study:code,u28StudyBuilding:building,u28StudyDate:date}=study.dataset;
        dismiss({next:()=>preview.locateRoom(code,{building,date})});
      }
    },{initial:.76,color,meta});
  }

  function openExam(anchor,{index=anchor.dataset.examDetail}={}){
    const exam=examRows[Number(index)];
    if(!exam)return;
    sheet(anchor,exam.name,`<dl class="u27-fields">${field('时间',exam.time||'待公布',true)}${field('地点',exam.location||'待公布',true)}
      ${field('类型',exam.kind||'考试')}${exam.seat?field('座位',exam.seat):''}</dl>${exam.note?`<p>${esc(exam.note)}</p>`:''}`);
  }

  function locateRoom(code){
    if(preview){preview.locateRoom(code);return;}
    const headerSelector=`[data-room-header="${CSS.escape(code)}"]`;
    const viewport=$('.mobile-room-pages');
    function flash(header){
      if(!header)return;
      header.classList.add('u27-room-head');
      const highlight=document.createElement('span');highlight.className='u27-room-flash';
      highlight.setAttribute('aria-hidden','true');header.append(highlight);
      highlight.animate([{opacity:.8},{opacity:0}],{duration:300,easing:openEase}).finished.then(()=>highlight.remove());
    }
    if(viewport){
      const target=$(headerSelector,viewport)?.closest('.mobile-room-page');
      if(!target)return;
      const index=Number(target.dataset.mobileRoomPage);
      const getHeader=()=>$(`[data-mobile-head-page="${index}"] ${headerSelector}`);
      const left=(index-1)*viewport.clientWidth;
      if(Math.abs(left-viewport.scrollLeft)<1){flash(getHeader());return;}
      viewport.addEventListener('scrollend',()=>flash(getHeader()),{once:true});
      viewport.scrollTo({left,behavior:reduced.matches?'instant':'smooth'});
      return;
    }
    const desktopGrid=$('#classroom-grid');
    for(let i=0;!$(headerSelector,desktopGrid)&&i<30&&!$('#rooms-prev').disabled;i++)$('#rooms-prev').click();
    for(let i=0;!$(headerSelector,desktopGrid)&&i<30&&!$('#rooms-next').disabled;i++)$('#rooms-next').click();
    flash($(headerSelector,desktopGrid));
  }

  function roomList(anchor){
    const {clock,rows}=roomState();
    const groups=Map.groupBy(rows,room=>Number(roomName(room).match(/\d+/)?.[0]?.slice(0,-2))||0);
    const markup=[...groups].sort(([a],[b])=>a-b).map(([floor,list])=>`<section class="u27-room-section">
      <h3>${floor?floor+' 层':'楼层待核对'} · 空闲 ${list.filter(room=>freeNow(room,clock)).length} 间</h3>
      ${list.map(room=>`<button type="button" class="u27-room-row" data-u27-room="${esc(room.code)}"><b>${esc(roomName(room))}</b>
        <small>${esc(roomStatus(room,clock))}</small><span aria-label="${room.favorite?'已收藏':'未收藏'}">${room.favorite?'★':''}</span></button>`).join('')}</section>`).join('');
    sheet(anchor,'全部教室',markup||'<p>没有符合条件的教室。</p>',target=>{
      const row=target.closest('[data-u27-room]');
      if(row)dismiss({next:()=>locateRoom(row.dataset.u27Room)});
    });
  }

  function inlineRooms(anchor){
    if(current?.anchor===anchor){dismiss();return;}
    const clip=document.createElement('div');
    clip.className='u27-inline-clip';
    clip.innerHTML=`<section id="u27-inline-rooms" class="u27-inline-list room-list-sheet" aria-label="全部教室">
      <div class="u27-inline-heading"><strong>全部教室</strong><button type="button" class="u27-close" data-u27-close aria-label="关闭全部教室">×</button></div>
      <div class="room-building-chips" role="group" aria-label="教学楼"></div>
      <div class="u27-inline-filters room-list-controls" role="group" aria-label="连续空闲"></div>
      <div data-room-list-rows></div></section>`;
    const panel=$('section',clip),select=$('#building');
    const buildings=$('.room-building-chips',panel),filters=$('.u27-inline-filters',panel),list=$('[data-room-list-rows]',panel);
    buildings.innerHTML=orderedRoomBuildings(config.buildings).map(({value,text})=>`<button type="button" class="x-chip" data-u27-building="${esc(value)}">${esc(text)}</button>`).join('');
    filters.innerHTML=[...document.querySelectorAll('#classroom-continuity [data-min]')].map(button=>
      `<button type="button" class="x-chip" data-u27-min="${esc(button.dataset.min)}">${esc(button.textContent)}</button>`).join('');
    function render(){
      const {clock,rows,building:chosen}=roomState(),building=chosen??select.selectedOptions[0]?.textContent;
      $('strong',panel).textContent=`${building||'全部教室'} · ${rows.length} 间教室`;
      list.innerHTML=classroomRoomListHtml(rows,clock,chosen??'知行楼')||'<p>没有符合条件的教室。</p>';
      list.querySelectorAll('[data-mini-now]').forEach(mini=>mini.style.setProperty('--mini-now',mini.dataset.miniNow));
      const selected=list.querySelector(`[data-select-room="${CSS.escape(selectedRoom??'')}"]`);
      selected?.setAttribute('aria-current','true');
      const minimum=$('#classroom-continuity [aria-pressed=true]')?.dataset.min;
      for(const chip of buildings.children)chip.setAttribute('aria-pressed',String(chip.dataset.u27Building===select.value));
      for(const chip of filters.children)chip.setAttribute('aria-pressed',String(chip.dataset.u27Min===minimum));
      const labels=[...list.querySelectorAll('.mobile-room-list-label')];
      if(labels.length)list.style.setProperty('--room-list-name-width',`${Math.max(...labels.map(label=>label.getBoundingClientRect().width))}px`);
    }
    anchor.removeAttribute('aria-haspopup');
    anchor.setAttribute('aria-controls',panel.id);
    const layer=begin('inline',anchor,clip,panel,null,anchor.closest('.u28-tools,.mobile-room-title,.actions')||anchor);
    render();
    const selectedBuilding=$('[aria-pressed=true]',buildings);
    if(selectedBuilding)buildings.scrollLeft=Math.max(0,selectedBuilding.offsetLeft-buildings.offsetLeft);
    panel.addEventListener('click',event=>{
      const row=event.target.closest('[data-select-room]');
      const building=event.target.closest('[data-u27-building]');
      const filter=event.target.closest('[data-u27-min]');
      if(event.target.closest('[data-u27-close]'))dismiss({restoreFocus:true});
      else if(row){
        selectedRoom=row.dataset.selectRoom;
        dismiss({next:()=>locateRoom(selectedRoom)});
      }else if(building){
        update(select,building.dataset.u27Building);render();
      }else if(filter){
        $(`#classroom-continuity [data-min="${CSS.escape(filter.dataset.u27Min)}"]`)?.click();render();
      }
    });
    movement(layer,true);
  }

  function menu(anchor,{label,items,value,choose}){
    const html=`<div class="u27-options">${items.map(([id,text])=>`<button type="button" role="menuitemradio" data-u27-value="${esc(id)}" aria-checked="${String(id)===String(value)}"><span>${esc(text)}</span><span aria-hidden="true">${String(id)===String(value)?'✓':''}</span></button>`).join('')}</div>`;
    popup(anchor,{kind:'menu',label,html,select(target){
      const option=target.closest('[data-u27-value]');
      if(option)dismiss({next:()=>choose(option.dataset.u27Value)});
    }});
  }

  function update(element,value){
    if(element.value===String(value))return;
    element.value=value;element.dispatchEvent(new Event('change',{bubbles:true}));
  }

  function dateMenu(anchor){
    const input=$('#date');
    popup(anchor,{kind:'menu',label:'选择日期',html:`<div class="u27-date"><label>选择日期<input type="date" value="${esc(input.value)}" min="${esc(input.min)}" max="${esc(input.max)}" required></label><button type="button" data-u27-date>确认</button></div>`,
      select(target,panel){
        if(!target.closest('[data-u27-date]'))return;
        const choice=$('input',panel);
        if(choice.reportValidity())dismiss({next:()=>update(input,choice.value)});
      }});
  }

  function reminders(anchor,view){
    const options={classrooms:['空教室每日摘要','只看常用教室'],timetable:['课前提醒','课程变动','明日预告'],exams:['新考试','考试时间地点变动','考前提醒','复习提醒']};
    if(preview&&!preferences.has('课前提醒'))preferences.set('课前提醒',true);
    sheet(anchor,fullTitle[view],`<div class="u27-preferences">${options[view].map(label=>`<label>${esc(label)}<input type="checkbox" ${preferences.get(label)?'checked':''}></label>`).join('')}</div><button type="button" class="x-tbtn" data-u27-guide>提醒不准时？</button>`,target=>{
      if(target.matches('input[type=checkbox]'))preferences.set(target.parentElement.textContent.trim(),target.checked);
      if(target.closest('[data-u27-guide]'))sheet(anchor,'让提醒更准时','<p>在手机设置里打开通知，并允许查之在后台运行。</p>');
    });
  }

  function mountBells(){
    const slots=wide.matches
      ?{classrooms:'#classroom-tools .actions',timetable:'#timetable-tools .x-bar',exams:'#exam-refresh-slot'}
      :{classrooms:'#mobile-room-actions',timetable:'#timetable-mobile-actions',exams:'#exam-mobile-actions'};
    if(preview)slots.classrooms='[data-u28-bell-slot]';
    for(const [view,selector] of Object.entries(slots)){
      const slot=$(selector);
      if(!slot)continue;
      let button=$(`[data-u27-bell="${view}"]`);
      if(!button){
        button=document.createElement('button');
        button.type='button';button.className='x-ico u27-bell';
        button.dataset.u27Bell=view;button.setAttribute('aria-label',fullTitle[view]);
        button.innerHTML=bell;
      }
      if(button.parentElement!==slot)slot.append(button);
    }
  }
  new MutationObserver(mountBells).observe(document.body,{childList:true,subtree:true});
  mountBells();

  document.addEventListener('pointerdown',event=>{
    if(current&&!current.dim&&!current.host.contains(event.target)&&!current.anchor.contains(event.target))dismiss();
  },true);
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&current){event.preventDefault();event.stopImmediatePropagation();dismiss({restoreFocus:true});}
    if(['Enter',' '].includes(event.key)&&event.target.id==='timetable-next'&&event.target.getAttribute('role')==='button'){
      event.preventDefault();event.stopImmediatePropagation();openCourse(event.target);
    }
  },true);
  window.addEventListener('resize',()=>dismiss({immediate:true}));
  window.addEventListener('scroll',()=>{if(current&&!current.dim&&current.kind!=='inline')dismiss();},{passive:true});
  document.addEventListener('click',event=>{
    const anchor=event.target.closest('[data-room-detail],[data-course],[data-course-group],[data-exam-detail],#timetable-next,#week-picker,#desktop-building-picker,#mobile-building-picker,[data-u28-building],[data-u28-continuity],#desktop-room-calendar,[data-room-calendar],.mobile-all-rooms,#desktop-room-list,[data-u27-bell],#login-privacy-more');
    if(!anchor||anchor.disabled)return;
    if(anchor.id==='timetable-next'&&anchor.getAttribute('role')!=='button')return;
    event.preventDefault();event.stopImmediatePropagation();
    if(anchor.hasAttribute('data-room-detail'))(original?roomBubble:legacyRoom)(anchor);
    else if(anchor.hasAttribute('data-exam-detail'))openExam(anchor);
    else if(anchor.matches('#timetable-next,[data-course],[data-course-group]'))openCourse(anchor);
    else if(anchor.matches('#desktop-room-list,.mobile-all-rooms'))(original?roomList:inlineRooms)(anchor);
    else if(anchor.matches('#desktop-room-calendar,[data-room-calendar]'))dateMenu(anchor);
    else if(anchor.matches('#week-picker')){
      const select=$('#week');
      menu(anchor,{label:'选择教学周',value:select.value,items:[...select.options].map(({value})=>[value,`第 ${value} 周 · ${weekDates(config,Number(value))[0].slice(5).replace('-','/')}`]),choose:value=>update(select,value)});
    }else if(anchor.matches('[data-u28-continuity]')){
      const options=[...document.querySelectorAll('#classroom-continuity [data-min]')];
      menu(anchor,{label:'连续空闲',value:options.find(button=>button.getAttribute('aria-pressed')==='true')?.dataset.min,
        items:options.map(button=>[button.dataset.min,button.textContent]),choose:value=>options.find(button=>button.dataset.min===value)?.click()});
    }else if(anchor.matches('#desktop-building-picker,#mobile-building-picker,[data-u28-building]')){
      const select=$('#building');
      menu(anchor,{label:'选择教学楼',value:select.value,items:orderedRoomBuildings(config.buildings).map(item=>[item.value,item.text]),choose:value=>update(select,value)});
    }else if(anchor.dataset.u27Bell)reminders(anchor,anchor.dataset.u27Bell);
    else sheet(anchor,'账号和密码怎么保存',`<p>${esc($('#privacy-copy')?.content.textContent.trim())}</p>`);
  },true);
}
