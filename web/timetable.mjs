import {scheduleAxisHtml,periodStarts,periodEnds,periodRow} from './schedule-axis.mjs';
import {odometerHtml,createOdometer,settleOdometers} from './odometer.mjs';
import {cacheCopy} from './query-cache.mjs';
import {createOriginPop,POP_EASE,POP_OPEN,POP_CLOSE,POP_CONTENT} from './origin-pop.mjs';
const dayNames=['周一','周二','周三','周四','周五','周六','周日'];
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function sidebarTextHtml(value){
  return esc(value).replace(/(?:\d{4}[/-])?\d{1,2}[/-]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?|地点待定|时间待定|待核对|未更新成功|上次完整缓存|本次完整更新|更新于|读取时间|旧结果|更新|待定/g,word=>`<span class="sidebar-nowrap">${word}</span>`);
}
const dayMs=86400000;
const dateValue=value=>Date.parse(`${value}T00:00:00Z`);
const md=value=>value.slice(5).split('-').map(Number).join('/');
const gridRow=periodRow;
// All twelve periods confirmed by Hark 6430160865 (school 2026-09-02 notice).
const starts=periodStarts;
const colorNames=['铁路旅客运输','铁路站场与枢纽','交通运输自动控制原理','交通运输系统规划','习近平新时代中国特色社会主义思想概论','科技论文写作与文献检索','铁路货物运输','集装箱运输与多式联运'];
const shortNames=new Map([
  ['习近平新时代中国特色社会主义思想概论','习近平思想概论'],
  ['交通运输自动控制原理','自动控制原理'],
  ['科技论文写作与文献检索','科技论文写作'],
  ['集装箱运输与多式联运','集装箱多式联运'],
  ['交通运输系统规划','运输系统规划'],
]);
// Keep each known word together; break opportunities affect the grid only.
const gridWords=new Map([
  ['铁路旅客运输',['铁路','旅客','运输']],
  ['铁路站场与枢纽',['铁路','站场','与枢纽']],
  ['自动控制原理',['自动','控制','原理']],
  ['运输系统规划',['运输','系统','规划']],
  ['习近平思想概论',['习近平','思想','概论']],
  ['科技论文写作',['科技','论文','写作']],
  ['铁路货物运输',['铁路','货物','运输']],
  ['集装箱多式联运',['集装箱','多式','联运']],
  ['交通运输自动控制原理',['交通','运输','自动','控制','原理']],
  ['交通运输系统规划',['交通','运输','系统','规划']],
  ['习近平新时代中国特色社会主义思想概论',['习近平','新时代','中国','特色','社会','主义','思想','概论']],
  ['科技论文写作与文献检索',['科技','论文','写作','与','文献','检索']],
  ['集装箱运输与多式联运',['集装箱','运输','与','多式','联运']],
]);
const courseWords=new Intl.Segmenter('zh-CN',{granularity:'word'});
function mobileCourseNameHtml(name){
  const words=gridWords.get(name)||Array.from(courseWords.segment(name),part=>part.segment);
  return words.map(word=>`<span class="tt-word">${esc(word)}</span>`).join('<wbr>');
}

export function weekDates(config,week){
  const monday=dateValue(config.schoolDate)+(7*(week-config.week)-config.weekday+1)*dayMs;
  return Array.from({length:7},(_,i)=>new Date(monday+i*dayMs).toISOString().slice(0,10));
}

export function termWeeks(config){
  return Math.max(config.week,Math.floor(((dateValue(config.maxDate)-dateValue(config.schoolDate))/dayMs+config.weekday-1)/7)+config.week);
}

export function weekCourses(data,week){
  const placed=[],unplaced=[];
  for(const course of data.courses){
    if(Array.isArray(course.weeks)&&!course.weeks.includes(week))continue;
    if(!Array.isArray(course.weeks)||!Number.isInteger(course.weekday)||course.weekday<1||course.weekday>7||!Array.isArray(course.periods)||!course.periods.length){unplaced.push(course);continue;}
    placed.push(course);
  }
  return {placed,unplaced};
}

// Preserve each overlapping lesson's own start/end; the subgrid places simultaneous lessons side by side.
export function lessonGroups(courses){
  const groups=[];
  for(let weekday=1;weekday<=7;weekday++){
    const spans=[];
    for(const course of courses.filter(c=>c.weekday===weekday)){
      const periods=[...new Set(course.periods)].sort((a,b)=>a-b);
      for(let i=0;i<periods.length;i++){
        const start=periods[i];let end=start;
        while(periods[i+1]===end+1&&end!==4&&end!==8)end=periods[++i];
        spans.push({start,end,course});
      }
    }
    spans.sort((a,b)=>a.start-b.start||a.end-b.end);
    let current;
    for(const span of spans){
      if(!current||span.start>current.end){current={weekday,start:span.start,end:span.end,courses:[span.course],spans:[span]};groups.push(current);}
      else{current.end=Math.max(current.end,span.end);current.spans.push(span);if(!current.courses.includes(span.course))current.courses.push(span.course);}
    }
  }
  return groups;
}

// Known courses use the supplied palette. Unknown colors depend only on that name,
// so adding a different course cannot shift an existing identity's color.
export function coursePalette(courses){
  return new Map(courses.map(course=>{
    const name=String(course.name||'');let color=colorNames.indexOf(name);
    if(color<0){let hash=0;for(const char of name)hash=(Math.imul(hash,31)+char.codePointAt(0))>>>0;color=hash%colorNames.length;}
    return [name,color];
  }));
}

export function shortCourseName(value){
  const name=String(value||'');
  if(shortNames.has(name))return shortNames.get(name);
  if(Array.from(name).length<=7)return name;
  return Array.from(name.split('与')[0]||name).slice(0,7).join('');
}

export function cleanLocation(value,fallback='地点待定'){
  return String(value??'').replace(/[（(][\s\u200B-\u200D\uFEFF]*[）)]/g,'')
    .replace(/^[\s·‐‑‒–—―−－-]+|[\s·‐‑‒–—―−－-]+$/g,'').replace(/^[()（）]+$/g,'')||fallback;
}

export function cleanRoomName(value){
  return cleanLocation(cleanLocation(value).replace(/[（(]\s*智慧教室\s*[）)]/g,'').replace(/[-－]?智慧教室/g,''));
}

export function shortLocation(value){
  return cleanLocation(cleanRoomName(value).replace(/^本部\s*/,'').replace(/(知行|思源)楼[-－\s]*/g,'$1'));
}

export function locationHtml(value,{short=true}={}){
  const text=short?shortLocation(value):cleanLocation(value);
  return text.split(/((?:[A-Za-z][-－]?)?\d{3,5})/).map((part,i)=>i%2?`<wbr><span class="location-code">${esc(part)}</span><wbr>`:esc(part)).join('');
}

function courseCard(course,index,palette,classes,start,end){
  const name=shortCourseName(course.name),words=gridWords.get(name);
  const nameHtml=words?words.map(word=>`<span class="tt-word">${esc(word)}</span>`).join('<wbr>'):esc(name);
  const fullLocation=cleanRoomName(course.location);
  const time=`${dayNames[course.weekday-1]||'星期未明确'} · ${course.periodText||'节次未明确'}`;
  const flags=[course.adjusted?'有调课记录':'',course.tentative?'待筛选课程':''].filter(Boolean).join('，');
  const color=palette.get(String(course.name||''));
  return `<button type="button" class="x-c tt-color-${color} ${classes}" data-course="${index}" data-live-lesson="${course.weekday}:${start}:${end}" aria-haspopup="dialog" aria-label="${esc(`${course.name}，${time}，${cleanLocation(course.location)}${flags?'，'+flags:''}，查看详情`)}"><span class="mobile-course-fields"><span class="n">${nameHtml}</span><span class="r">${locationHtml(course.location)}</span></span><span class="desktop-course-fields"><span class="tt-full-name">${esc(course.name)}</span><span class="tt-full-room">${locationHtml(fullLocation,{short:false})}</span>${cleanLocation(course.teacher,'')?`<span class="tt-full-teacher">${esc(cleanLocation(course.teacher,''))}</span>`:''}</span></button>`;
}

function mergedCourseCard(group,data,palette){
  const courses=group.courses,first=palette.get(String(courses[0].name||'')),second=palette.get(String(courses[1].name||''));
  const indices=courses.map(course=>data.courses.indexOf(course)).join(',');
  const label=`${courses.length} 门课重叠：${courses.map(course=>`${course.name} ${shortLocation(course.location)}`).join('；')}，查看详情`;
  const ranges=group.spans.map(({start,end})=>`${start}:${end}`).join(',');
  return `<button type="button" class="x-c tt-merged-card tt-color-${first}" style="--overlap-second:var(--course-${second}-hue)" data-live-lesson="${group.weekday}:${group.start}:${group.end}" data-live-spans="${ranges}" data-course-group="${indices}" aria-haspopup="dialog" aria-label="${esc(label)}"><b class="tt-merged-count">${courses.length} 门课</b>${courses.map(course=>`<span class="tt-merged-place">${locationHtml(course.location)}</span>`).join('')}<span class="tt-merged-more" hidden></span></button>`;
}

export function courseDetailHtml(course){
  const rows=[['时间',`${dayNames[course.weekday-1]||'星期未明确'} · ${course.periodText||'节次未明确'}`],['地点',cleanLocation(course.location,'地点未安排')],['教师',cleanLocation(course.teacher,'教师未注明')],['周次',course.weekText||'周次未明确']];
  const flags=[course.adjusted?'有调课记录，请以学校最新安排为准。':'',course.tentative?'待筛选课程，请核对学校安排。':''].filter(Boolean);
  return `<div class="course-dialog-heading"><h2 id="course-detail-title">${esc(course.name)}</h2><button type="button" data-close-detail aria-label="关闭课程详情">关闭</button></div><dl>${rows.map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>${flags.map(flag=>`<p class="course-detail-note">${esc(flag)}</p>`).join('')}`;
}

function timetableGridHtml(config,week,lessons,noWeekdays=false,empty=''){
  const dates=weekDates(config,week);
  const headers=dayNames.slice(0,5).map((name,i)=>`<div class="x-dh tt-day-${i+1}${dates[i]===config.schoolDate?' today':''}"><b>${name.slice(1)}</b><small>${dates[i]===config.schoolDate?'今天':md(dates[i])}</small></div>`).join('');
  const slots=scheduleAxisHtml();
  return `<div class="tt-schedule x-page" role="region" aria-label="第${week}周，周一至周五课程表"><div class="x-grid${noWeekdays?' x-grid-empty':''}"><div class="tt-corner"></div>${headers}${noWeekdays?'':`${slots}<div class="x-band tt-lunch">午休</div><div class="x-band tt-evening">晚间</div>${lessons}`}</div>${empty}</div>`;
}

export function timetableLoadingHtml(config,week){
  const blocks=[[1,1],[1,5],[2,3],[2,7],[3,1],[3,9],[4,3],[4,5],[5,7],[5,11]].map(([day,start])=>`<div class="tt-loading-block tt-day-${day} tt-start-${start} tt-length-2" aria-hidden="true"></div>`).join('');
  return timetableGridHtml(config,week,blocks)+'<p class="tt-loading-note">正在读取学校课程表…</p>';
}

export function timetableDayListHtml(data,config,week,selectedDay){
  const dates=weekDates(config,week),{placed}=weekCourses(data,week);
  const days=placed.some(course=>course.weekday>5)?[1,2,3,4,5,6,7]:[1,2,3,4,5];
  const today=dates.indexOf(config.schoolDate)+1;
  const chosen=days.includes(selectedDay)?selectedDay:today>0&&placed.some(course=>course.weekday===today)?today:1;
  const tabs=days.map(day=>`<button type="button" class="x-chip tt-day-choice" data-tiny-day="${day}" aria-pressed="${day===chosen}"><b>${dayNames[day-1].slice(1)}</b><small>${md(dates[day-1])}</small></button>`).join('');
  const lists=days.map(day=>{
    const lessons=placed.filter(course=>course.weekday===day).sort((a,b)=>a.periods[0]-b.periods[0]);
    const rows=lessons.map(course=>{
      const time=courseTime(course),periods=time.label.replace(/^星期\S+\s*第/,'');
      return `<button type="button" class="x-li x-wkd tt-day-course" data-course="${data.courses.indexOf(course)}" aria-haspopup="dialog" aria-label="${esc(`${course.name}，${time.label}，${cleanLocation(course.location)}，查看详情`)}"><span class="tt-day-time">${esc(periods)} · ${periodStarts[course.periods[0]-1]}</span><span class="tt-day-course-name">${esc(course.name)}</span><span class="tt-day-location">${locationHtml(course.location,{short:false})}</span></button>`;
    }).join('');
    return `<div data-day-list="${day}"${day===chosen?'':' hidden'}>${rows||'<p class="x-help">当天没有课程安排</p>'}</div>`;
  }).join('');
  return `<section class="tt-day-view" aria-label="第${week}周单日课表"><div class="tt-day-tabs" role="group" aria-label="选择日期">${tabs}</div>${lists}</section>`;
}

export function timetableParts(data,config,week,{desktop=false,skipGrid=false,selectedDay,tiny=false}={}){
  const dates=weekDates(config,week),{placed,unplaced}=weekCourses(data,week),palette=coursePalette(data.courses);
  const weekdays=placed.filter(c=>c.weekday<=5);
  const lessons=skipGrid?'':lessonGroups(weekdays).map(group=>{
    const size=gridRow(group.end)-gridRow(group.start)+1;
    return `<div class="tt-lessons tt-day-${group.weekday} tt-start-${group.start} tt-length-${size}">${group.spans.map(span=>courseCard(span.course,data.courses.indexOf(span.course),palette,`tt-offset-${gridRow(span.start)-gridRow(group.start)+1} tt-length-${gridRow(span.end)-gridRow(span.start)+1}`,span.start,span.end)).join('')}${group.courses.length>1?mergedCourseCard(group,data,palette):''}</div>`;
  }).join('');
  const noWeekdays=!weekdays.length;
  const empty=noWeekdays?`<div class="x-empty">${placed.length?'本周工作日没有课程安排':unplaced.length?'本周没有能准确放入格子的课程，请查看下方待核对安排。':'本周没有课程安排'}</div>`:'';
  const grid=skipGrid?'':tiny?timetableDayListHtml(data,config,week,selectedDay):timetableGridHtml(config,week,lessons,noWeekdays,empty);
  const weekend=placed.filter(c=>c.weekday>5).sort((a,b)=>a.weekday-b.weekday||a.periods[0]-b.periods[0]);
  const weekends=weekend.length?`<section class="x-glass x-card x-sec tt-weekend"><h3>周末安排</h3>${weekend.map(course=>`<button type="button" class="x-li x-wkd" data-course="${data.courses.indexOf(course)}" aria-haspopup="dialog">${esc(course.name)} · ${esc(course.periodText||'节次未明确')} · ${locationHtml(course.location)}<small>${dayNames[course.weekday-1]} ${md(dates[course.weekday-1])}${dates[course.weekday-1]===config.schoolDate?' · 今天':''}</small></button>`).join('')}</section>`:'';
  const unplacedRows=unplaced.map(course=>`<button type="button" class="x-li x-wkd" data-course="${data.courses.indexOf(course)}" aria-haspopup="dialog">${esc(course.name)}<small>时间待核对 · ${[esc(course.weekText||''),esc(course.periodText||''),course.location?locationHtml(course.location,{short:false}):''].filter(Boolean).join(' · ')||'学校未明确时间'}</small></button>`).join('');
  const extraRows=data.extraCourses.map(course=>`<div class="x-li">${(desktop?sidebarTextHtml:esc)(course.kind)} · ${(desktop?sidebarTextHtml:esc)(course.text)}</div>`).join('');
  const extras=unplacedRows||extraRows?`<section class="x-glass x-card x-sec tt-extra"><h3>学期其他安排</h3>${unplacedRows}${extraRows}</section>`:'';
  return {grid,arrangements:weekends+extras};
}

export function timetableHtml(data,config,week){const parts=timetableParts(data,config,week);return parts.grid+parts.arrangements;}

const schoolClock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const clock=s=>Number(s.slice(0,2))*60+Number(s.slice(3));
function lessonClock(config,now){
  const parts=Object.fromEntries(schoolClock.formatToParts(now).map(p=>[p.type,p.value]));
  const date=`${parts.year}-${parts.month}-${parts.day}`,weekday=new Date(`${date}T00:00:00Z`).getUTCDay()||7;
  const actualWeek=Math.floor((dateValue(date)-dateValue(weekDates(config,1)[0]))/dayMs/7)+1;
  return {date,weekday,actualWeek,minute:Number(parts.hour)*60+Number(parts.minute)};
}

export function lessonFill(start,end,minute){
  const from=clock(periodStarts[start-1]),to=clock(periodEnds[end-1]);
  return minute>=from&&minute<to?(minute-from)/(to-from):null;
}

// Today's actual lessons, independent of the teaching week currently being browsed.
export function nextLessonState(data,config,now=new Date()){
  if(!data||!config)return {visible:false};
  const {date,weekday,actualWeek,minute}=lessonClock(config,now);
  const forDay=(day,w)=>lessonGroups(weekCourses(data,w).placed.filter(c=>c.weekday===day)).flatMap(group=>group.spans.map(span=>({...span,group,startMinute:clock(periodStarts[span.start-1]),endMinute:clock(periodEnds[span.end-1])}))).sort((a,b)=>a.startMinute-b.startMinute);
  const spans=forDay(weekday,actualWeek);
  const current=spans.find(span=>span.startMinute<=minute&&span.endMinute>minute),next=current||spans.find(span=>span.startMinute>minute);
  if(next)return {visible:true,phase:current?'current':'next',date,week:actualWeek,course:next.course,firstCourse:next.group.courses[0],overlapCount:next.group.courses.length,start:periodStarts[next.start-1],minutes:(current?next.endMinute:next.startMinute)-minute,progress:current?(minute-next.startMinute)/(next.endMinute-next.startMinute):0};
  // The revised P10 always reserves its slot, including days without a lesson.
  let future=null;
  const end=Math.max(0,Math.ceil((dateValue(config.maxDate||date)-dateValue(date))/dayMs));
  for(let delta=1;delta<=end&&!future;delta++){
    const futureDate=new Date(dateValue(date)+delta*dayMs).toISOString().slice(0,10),day=new Date(`${futureDate}T00:00:00Z`).getUTCDay()||7;
    const w=actualWeek+Math.floor((weekday-1+delta)/7),span=forDay(day,w)[0];
    if(span)future={course:span.course,firstCourse:span.group.courses[0],overlapCount:span.group.courses.length,period:span.start,week:w,date:futureDate,day:dayNames[day-1],tomorrow:delta===1};
  }
  return {visible:true,phase:spans.length&&weekday<=5?'done':'later',date,future};
}

export function setRefreshButton(button,label,busy,connected){
  if(!button.querySelector?.('svg'))button.innerHTML='<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/></svg>';
  button.disabled=busy||!connected;
  button.setAttribute('aria-label',busy?'正在读取'+label:'刷新'+label);
  button.setAttribute('aria-busy',String(busy));
}

export function createTimetable({api,onAuthRequired,onReconnect=onAuthRequired,cache,cacheLabel=cacheCopy,onQuerySuccess,onQueryError,onManualRefresh}){
  const $=id=>document.getElementById(id);
  let config,data,week=1,identity='',generation=0,controller,busy=false,stale=false,failed=false,progressValue=0,progressAnimation,progressFrom=0,progressTo=0;
  const daySelections=new Map(),tinyPreference=globalThis.matchMedia('(max-width:339.98px)');
  const desktopPreference=globalThis.matchMedia('(min-width:900px)');
  const nextNumbers=createOdometer();let nextSignature='',nextDetail=null;
  let liveLessons=new Set();
  function updateLessonFills(){
    const active=new Set();
    if(config&&data){
      const now=new Date(),{weekday,actualWeek,minute}=lessonClock(config,now);
      const time=minute+now.getUTCSeconds()/60+now.getUTCMilliseconds()/60000;
      const page=$('timetable-results').querySelector(`[data-pager-week="${actualWeek}"]`);
      for(const card of page?.querySelectorAll(`[data-live-lesson^="${weekday}:"]`)||[]){
        const [,start,end]=card.dataset.liveLesson.split(':').map(Number);
        if(card.dataset.liveSpans&&!card.dataset.liveSpans.split(',').some(range=>lessonFill(...range.split(':').map(Number),time)!==null))continue;
        const fill=lessonFill(start,end,time);
        if(fill===null)continue;
        active.add(card);
        const value=String(fill);
        if(!liveLessons.has(card))card.setAttribute('data-lesson-ongoing','');
        if(card.style.getPropertyValue('--lesson-fill')!==value)card.style.setProperty('--lesson-fill',value);
      }
    }
    for(const card of liveLessons)if(!active.has(card)){
      card.removeAttribute('data-lesson-ongoing');
      card.style.removeProperty('--lesson-fill');
    }
    liveLessons=active;
  }
  function updateNext(){
    const bar=$('timetable-next');if(!bar)return;
    const state=config?.connected?nextLessonState(data,config):{visible:false};
    if(!desktopPreference.matches&&state.overlapCount>1)state.course=state.firstCourse;
    const visible=Boolean(config?.connected);
    bar.hidden=!visible;
    if(!visible){nextSignature='';nextDetail=null;return;}
    const future=state.future,course=state.course||(future&&(!desktopPreference.matches&&future.overlapCount>1?future.firstCourse:future.course));
    nextDetail=course?{course,week:state.course?state.week:future.week}:null;
    if(course){bar.setAttribute('role','button');bar.tabIndex=0;bar.setAttribute('aria-haspopup','dialog');bar.setAttribute('aria-label',`查看课程详情：${course.name}，${cleanLocation(course.location,'地点待公布')}`);}
    else{for(const attr of ['role','tabindex','aria-haspopup','aria-label'])bar.removeAttribute(attr);}
    const signature=JSON.stringify([state.phase,state.date,state.course?.name,state.course?.location,state.overlapCount,state.minutes,state.future,desktopPreference.matches]);
    if(signature!==nextSignature){
      const following=future?`${future.tomorrow?'明天':future.day} 第${future.period}节 ${shortCourseName(course.name)}${!desktopPreference.matches&&future.overlapCount>1?' 等 '+future.overlapCount+' 门':''}`:'下一节待公布';
      const plain=state.phase==='done'?`今天的课上完了 · ${following}`:state.phase==='later'?`下一节 · ${following}`:'下一节 · 正在读取课程表…';
      bar.innerHTML=!course?`<span>${esc(plain)}</span>`:`<span class="tt-next-copy"><span class="tt-next-course"><i class="tt-course-dot" aria-hidden="true"></i>${state.course?`${state.phase==='current'?'正在上课':'下一节'} · ${esc(shortCourseName(course.name))}${!desktopPreference.matches&&state.overlapCount>1?' 等 '+state.overlapCount+' 门':''}`:esc(plain)}</span><span class="tt-next-place"><span class="tt-next-separator"> · </span><span class="tt-next-location">${locationHtml(course.location)}</span>${state.phase==='next'?`<span class="tt-next-separator"> · </span><span class="tt-next-start">${state.start}</span>`:''}</span></span>${state.course?`<span class="tt-next-minutes">${state.phase==='current'?'还剩 ':''}${odometerHtml(state.minutes,'timetable-next-minutes')}<span>${state.phase==='current'?' 分钟':' 分钟后'}</span></span>`:''}`;
      nextSignature=signature;
    }
    bar.style.setProperty('--lesson-progress',state.progress||0);
    bar.classList.toggle('is-current',state.phase==='current');
    nextNumbers.mount(bar,{active:!$('timetable-panel').hidden});
    fitNextLocation();
  }
  function fitNextLocation(){
    const bar=$('timetable-next'),copy=bar.querySelector('.tt-next-copy'),course=bar.querySelector('.tt-next-course'),place=bar.querySelector('.tt-next-place');
    if(!copy||!course||!place||!copy.clientWidth)return;
    bar.classList.remove('tt-next-two-lines');
    bar.classList.toggle('tt-next-two-lines',course.scrollWidth+place.scrollWidth>copy.clientWidth);
  }
  function fitMergedLocations(card){
    const places=[...card.querySelectorAll('.tt-merged-place')],more=card.querySelector('.tt-merged-more'),heading=card.querySelector('.tt-merged-count');
    for(const place of places)place.hidden=false;more.hidden=true;
    const style=getComputedStyle(card),available=card.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom)-heading.getBoundingClientRect().height;
    const heights=places.map(place=>place.getBoundingClientRect().height);
    const lineHeight=parseFloat(getComputedStyle(more).lineHeight);
    if(heights.every(height=>height<=lineHeight*2)&&heights.reduce((sum,height)=>sum+height,0)<=available)return;
    let remaining=available-lineHeight,visible=0;
    for(let i=0;i<places.length;i++){
      const fits=visible===i&&heights[i]<=lineHeight*2&&heights[i]<=remaining;places[i].hidden=!fits;
      if(fits){remaining-=heights[i];visible++;}
    }
    more.textContent='+'+(places.length-visible);more.hidden=false;
  }
  function fitDesktopCourses(){
    fitNextLocation();
    if(!config?.connected||tinyPreference.matches)return;
    for(const group of $('timetable-results').querySelectorAll('.tt-lessons:has(.tt-merged-card)')){
      group.classList.remove('is-merged');
      const cards=[...group.querySelectorAll('[data-course]')];
      const merge=!desktopPreference.matches&&cards.some(card=>{const style=getComputedStyle(card);return card.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)<40;});
      group.classList.toggle('is-merged',merge);
      if(merge)fitMergedLocations(group.querySelector('.tt-merged-card'));
    }
    for(const card of $('timetable-results').querySelectorAll('.x-c')){
      const desktop=desktopPreference.matches;
      card.classList.remove('tt-hide-teacher','tt-flow-fields','tt-location-priority','tt-no-name');
      card.style.removeProperty('--course-name-lines');
      if(desktop){
        if(card.scrollHeight>card.clientHeight)card.classList.add('tt-hide-teacher');
        if(card.scrollHeight>card.clientHeight)card.classList.add('tt-flow-fields');
      }
      const room=card.querySelector(desktop?'.tt-full-room':'.r'),name=card.querySelector(desktop?'.tt-full-name':'.n');
      if(!room||!name||!card.clientHeight)continue;
      const bounds=card.getBoundingClientRect(),r=room.getBoundingClientRect();
      if(desktop&&r.bottom<=bounds.bottom&&r.top>=bounds.top)continue;
      card.classList.remove('tt-flow-fields');card.classList.add('tt-location-priority');
      const style=getComputedStyle(card),fields=room.parentElement,space=card.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom)-room.getBoundingClientRect().height-parseFloat(getComputedStyle(fields).rowGap||0);
      const lineHeight=parseFloat(getComputedStyle(name).lineHeight);
      const capacity=Math.max(0,Math.floor(space/lineHeight));
      const lines=desktop?Math.min(2,capacity):card.classList.contains('tt-length-1')?Math.min(1,capacity):capacity;
      card.style.setProperty('--course-name-lines',Math.max(1,lines));card.classList.toggle('tt-no-name',lines===0);
      if(!desktop){
        const full=String(data.courses[Number(card.dataset.course)]?.name||''),short=shortNames.get(full);
        name.innerHTML=mobileCourseNameHtml(full);
        if(lines){
          // Measure unclamped text only during fitting, never during a gesture.
          name.style.display='block';
          const fits=()=>name.getBoundingClientRect().height<=lines*lineHeight+.01&&name.scrollWidth<=name.clientWidth;
          if(!fits()&&short){
            name.innerHTML=mobileCourseNameHtml(short);
            if(!fits())name.innerHTML=mobileCourseNameHtml(full);
          }
          name.style.removeProperty('display');
        }
      }
    }
  }
  if(globalThis.ResizeObserver)new ResizeObserver(fitDesktopCourses).observe($('timetable-results'));
  desktopPreference.addEventListener('change',()=>{fitDesktopCourses();updateNext();headingSizeKey='';controls();});
  const motionPreference=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const reduced=()=>motionPreference?.matches;
  motionPreference?.addEventListener('change',event=>{if(event.matches&&['running','paused'].includes(progressAnimation?.playState))progressAnimation.finish();});
  const panels=createTimetablePanels({weekDates,termWeeks,shortLocation,coursePalette,onWeekSelect:next=>changeWeek(next)});
  const openNext=()=>{if(nextDetail)panels.openCourse({...nextDetail,data,config,trigger:$('timetable-next')});};
  $('timetable-next').addEventListener('click',openNext);
  $('timetable-next').addEventListener('keydown',event=>{if(nextDetail&&['Enter',' '].includes(event.key)){event.preventDefault();openNext();}});
  const pager=createWeekPager({viewport:$('timetable-results'),renderPage:next=>{const html=timetableParts(data,config,next,{selectedDay:daySelections.get(next),tiny:tinyPreference.matches}).grid;globalThis.requestAnimationFrame?.(fitDesktopCourses);return html;},onTarget:next=>{if(config){updateProgress(next,termWeeks(config));updateWeekHeading(next);}},onCommit:next=>{week=next;render({pagerCommitted:!desktopPreference.matches});}});
  tinyPreference.addEventListener('change',()=>{if(config&&data)render();});
  function updateProgress(value,max){
    const progress=$('week-progress'),fill=$('week-progress-fill'),fraction=max?value/max:0;
    progress.setAttribute('aria-valuenow',String(value));progress.setAttribute('aria-valuemax',String(max||1));
    progress.setAttribute('aria-valuetext',config?`第 ${value} 周，共 ${max} 周`:'尚未连接学校');
    if(fraction===progressValue)return;
    if(fill.animate){
      let start=progressValue;
      if(globalThis.__cevPreviewPerf==='u4a'){
        const width=fill.parentElement.clientWidth;start=width?fill.getBoundingClientRect().width/width:progressValue;
      }else if(['running','paused'].includes(progressAnimation?.playState)){
        const progress=progressAnimation.effect.getComputedTiming().progress;
        if(progress!==null)start=progressFrom+(progressTo-progressFrom)*progress;
      }
      progressAnimation?.cancel();
      progressFrom=start;progressTo=fraction;
      progressAnimation=fill.animate([{transform:`scaleX(${start})`},{transform:`scaleX(${fraction})`}],{duration:reduced()?0:320,easing:globalThis.__cevPreviewPerf==='u4a'?globalThis.getComputedStyle?.(fill).getPropertyValue?.('--ez')?.trim()||easing:easing,fill:'forwards'});
    }
    progressValue=fraction;
  }
  const stamp=value=>new Date(value).toLocaleString('zh-CN',{hour12:false});
  const shortStamp=value=>new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value));
  let headingAnimations=[],headingCopy;
  const navigationWeek=()=>data?pager.targetWeek:week;
  let headingSizeKey='',headingNaturalWidth=0;
  const headingObserver=globalThis.ResizeObserver?new ResizeObserver(entries=>{for(const entry of entries){const width=entry.borderBoxSize?.[0]?.inlineSize??entry.contentRect.width;entry.target.classList.toggle('tt-hide-week-range',!desktopPreference.matches&&width+1<headingNaturalWidth);}}):null;
  headingObserver?.observe($('week-picker'));
  function isolateWeekHeading(){
    if(!config||globalThis.__cevPreviewPerf==='u4b')return;
    const key=JSON.stringify([weekDates(config,1),termWeeks(config),desktopPreference.matches]);
    if(key===headingSizeKey)return;
    const picker=$('week-picker'),measure=picker.cloneNode(false);measure.removeAttribute('id');
    measure.style.cssText='position:fixed;left:-10000px;top:0;visibility:hidden;width:max-content;max-width:none;margin:0;contain:none';
    measure.innerHTML=Array.from({length:termWeeks(config)},(_,i)=>{
      const dates=weekDates(config,i+1);
      const content=`<b>第 ${i+1} 周 ▾</b><small>${md(dates[0])}–${md(dates[6])}</small>`;return desktopPreference.matches?content:`<span class="tt-week-measure-row">${content}</span>`;
    }).join('');
    document.body.append(measure);
    const width=Math.ceil(measure.getBoundingClientRect().width);
    if(!desktopPreference.matches){
      picker.style.setProperty('--week-title-width',`${Math.ceil(Math.max(...[...measure.querySelectorAll('b')].map(el=>el.getBoundingClientRect().width)))}px`);
      picker.style.setProperty('--week-range-width',`${Math.ceil(Math.max(...[...measure.querySelectorAll('small')].map(el=>el.getBoundingClientRect().width)))}px`);
    }
    measure.remove();headingNaturalWidth=width;
    picker.style.setProperty('--week-picker-width',`${width}px`);
    picker.classList.add('tt-week-isolated');headingSizeKey=key;
  }
  function updateWeekHeading(value){
    $('week-current').hidden=!desktopPreference.matches&&(!config||value===config.week);
    $('week-current').textContent=desktopPreference.matches?'本周':'回本周';
    $('week').value=String(value);
    $('week-prev').disabled=!config||value<=1;
    $('week-next').disabled=!config||value>=termWeeks(config);
    const label=$('week-label'),range=$('week-range'),picker=$('week-picker');
    const title=config?`第 ${value} 周 ▾`:'教学周',dates=config?`${md(weekDates(config,value)[0])}–${md(weekDates(config,value)[6])}`:'';
    if(label.textContent===title&&range.textContent===dates)return;
    for(const animation of headingAnimations)animation.cancel();headingAnimations=[];headingCopy?.remove();headingCopy=null;
    if(config&&label.textContent&&range.textContent&&!reduced()&&label.animate){
      headingCopy=document.createElement('span');headingCopy.className='tt-week-outgoing';headingCopy.setAttribute('aria-hidden','true');
      headingCopy.innerHTML=`<b>${esc(label.textContent)}</b><small>${esc(range.textContent)}</small>`;picker.append(headingCopy);
      const copy=headingCopy,old=copy.animate([{opacity:1},{opacity:0}],{duration:120,fill:'both'});headingAnimations.push(old);
      old.finished.then(()=>{copy.remove();old.cancel();if(headingCopy===copy)headingCopy=null;},()=>{});
      for(const node of [label,range]){const animation=node.animate([{opacity:0},{opacity:1}],{duration:120,fill:'both'});headingAnimations.push(animation);animation.finished.then(()=>animation.cancel(),()=>{});}
    }
    label.textContent=title;range.textContent=dates;
    picker.setAttribute('aria-label',config?`第 ${value} 周，${md(weekDates(config,value)[0])}至${md(weekDates(config,value)[6])}，选择教学周`:'选择教学周');
  }
  function controls(){
    setRefreshButton($('timetable-refresh'),'课程表',busy,config?.connected);
    $('timetable-results').setAttribute('aria-busy',String(busy));
    $('week').disabled=!config;
    $('week-picker').disabled=!config;
    $('week-prev').disabled=!config||week<=1;
    $('week-next').disabled=!config||week>=termWeeks(config);
    $('week-current').disabled=!config;
    $('week').value=String(week);
    isolateWeekHeading();updateWeekHeading(week);
    updateProgress(config?week:0,config?termWeeks(config):1);
  }
  function render({pagerCommitted=false}={}){
    controls();
    updateNext();
    if(!config){$('timetable-results').innerHTML='<div class="x-empty">连接学校后，即可查看个人课程表。</div>';$('timetable-arrangements').innerHTML='';$('timetable-summary').textContent='';return;}
    const term=(data?.termLabel||'当前学期').replace('学年',' ');
    const summary=`${term}${data?` · ${stale?cacheLabel(data.checkedAt,{refreshing:busy||(!config.connected&&!config.cacheOnly),old:failed}):`${shortStamp(data.checkedAt)} 更新`}`:''}`;
    if(desktopPreference.matches)$('timetable-summary').innerHTML=sidebarTextHtml(summary);else $('timetable-summary').textContent=summary;
    const syncStamp=$('timetable-sync-stamp');if(syncStamp)syncStamp.textContent=data?`更新于 ${new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(data.checkedAt))}`:'正在读取课程表…';
    if(data){
      const parts=timetableParts(data,config,week,{desktop:desktopPreference.matches,skipGrid:pagerCommitted});if(!pagerCommitted)pager.set({week,maxWeek:termWeeks(config)});$('timetable-arrangements').innerHTML=parts.arrangements;
      globalThis.requestAnimationFrame?.(fitDesktopCourses);
      if(!reduced())$('timetable-arrangements').animate?.([{opacity:0},{opacity:1}],{duration:140,easing:'cubic-bezier(.32,.72,0,1)'});
    }
    else{$('timetable-results').innerHTML=busy?timetableLoadingHtml(config,week):failed?'<div class="x-empty tt-failed-empty"><h3>课程表未能读取</h3><p>尚未取得可用课表，请重新连接学校后再试。</p><button type="button" data-reconnect-school>重新连接</button></div>':'<div class="x-empty">尚未取得课程表。</div>';$('timetable-arrangements').innerHTML='';}
    updateLessonFills();
    $('timetable-updated').textContent=data?(stale?cacheLabel(data.checkedAt,{refreshing:busy||(!config.connected&&!config.cacheOnly),old:failed}):`读取时间 ${stamp(data.checkedAt)}`):'';
  }
  function cancel({query=true}={}){
    nextNumbers.settle();
    pager.cancel();panels.closeAll({immediate:true});
    if(!query||!busy)return;
    generation++;controller?.abort();busy=false;stale=Boolean(data);
    $('timetable-status').textContent='读取已停止';render();
  }
  function reset(){
    daySelections.clear();pager.clear();panels.closeAll({immediate:true});
    generation++;controller?.abort();busy=false;data=null;config=null;identity='';stale=false;failed=false;
    nextNumbers.reset();nextSignature='';
    $('timetable-status').textContent='';$('timetable-error').hidden=true;$('timetable-updated').textContent='';render();
  }
  function configure(value){
    const nextIdentity=`${value.account||''}|${value.defaults.xnm}|${value.defaults.xqm}`;
    const wasCurrent=!config||week===config.week;
    if(identity!==nextIdentity){reset();week=value.week;}else if(wasCurrent)week=value.week;
    identity=nextIdentity;config=value;week=Math.min(Math.max(1,week),termWeeks(value));
    if(!data){data=cache?.get(value,'timetable')||null;stale=Boolean(data);}
    $('week').replaceChildren(...Array.from({length:termWeeks(value)},(_,i)=>new Option(`第 ${i+1} 周`,String(i+1))));render();
  }
  function setConnected(connected){if(config)config={...config,connected};if(!connected){cancel();stale=Boolean(data);}render();}
  async function load(force=false){
    if(!config?.connected||busy||(!force&&data))return {skipped:true};
    const id=++generation;controller=new AbortController();busy=true;stale=Boolean(data);failed=false;
    $('timetable-error').hidden=true;$('timetable-status').textContent='正在读取学校课程表…';render();
    try{
      const result=await api('/api/timetable',{},controller.signal,90000);
      if(id!==generation)return;
      if(result.complete!==true||!Array.isArray(result.courses)||!Array.isArray(result.extraCourses)||!Number.isFinite(Date.parse(result.checkedAt)))throw new Error('学校课程表未读取完整，请刷新重试');
      data=result;stale=false;cache?.put(config,'timetable',result);onQuerySuccess?.('timetable',result.checkedAt);$('timetable-status').textContent='课程表已更新';
      return {ok:true};
    }catch(e){
      if(id!==generation)return;
      failed=true;$('timetable-status').textContent='课程表未更新';$('timetable-error').textContent=e.message;$('timetable-error').hidden=false;
      onQueryError?.(e);
      if(['AUTH_REQUIRED','AUTH_EXPIRED'].includes(e.code))onAuthRequired();
      return {error:e};
    }finally{if(id===generation){busy=false;render();}}
  }
  function changeWeek(next){
    if(!config)return;
    if(data)return pager.goTo(next);
    week=Math.min(Math.max(1,next),termWeeks(config));render();
  }
  function openDetail(event){
    const dayButton=event.target.closest('[data-tiny-day]');
    if(dayButton){
      const page=dayButton.closest('[data-pager-week]'),day=Number(dayButton.dataset.tinyDay);
      daySelections.set(Number(page.dataset.pagerWeek),day);
      for(const button of page.querySelectorAll('[data-tiny-day]'))button.setAttribute('aria-pressed',String(button===dayButton));
      for(const list of page.querySelectorAll('[data-day-list]'))list.hidden=Number(list.dataset.dayList)!==day;
      return;
    }
    if(event.target.closest('[data-reconnect-school]')){onReconnect?.();return;}
    const merged=event.target.closest('[data-course-group]');
    if(merged&&data){
      const courses=merged.dataset.courseGroup.split(',').map(index=>data.courses[Number(index)]).filter(Boolean);
      panels.openCourseGroup({courses,data,config,week,trigger:merged});return;
    }
    const target=event.target.closest('[data-course]');
    if(!target||!data)return;
    const course=data.courses[Number(target.dataset.course)];
    if(!course)return;
    panels.openCourse({course,data,config,week,trigger:target});
  }
  $('timetable-results').addEventListener('click',openDetail);
  $('timetable-arrangements').addEventListener('click',openDetail);
  $('week').addEventListener('change',()=>changeWeek(Number($('week').value)));
  $('week-picker').addEventListener('click',()=>{if(config)panels.openWeeks({config,week:navigationWeek(),trigger:$('week-picker')});});
  $('week-prev').addEventListener('click',()=>changeWeek(navigationWeek()-1));
  $('week-next').addEventListener('click',()=>changeWeek(navigationWeek()+1));
  $('week-current').addEventListener('click',()=>changeWeek(config.week));
  $('timetable-refresh').addEventListener('click',()=>{onManualRefresh?.();load(true);});
  document.addEventListener('keydown',event=>{
    if(!desktopPreference.matches||!config?.connected||event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||!['ArrowLeft','ArrowRight'].includes(event.key))return;
    if(!event.target.closest('#timetable-panel,#desktop-timetable-tools')||event.target.closest('input,select,textarea,[contenteditable]'))return;
    event.preventDefault();changeWeek(navigationWeek()+(event.key==='ArrowRight'?1:-1));
  });
  setInterval(()=>{if(!document.hidden&&config?.connected){updateNext();updateLessonFills();}},60000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){updateNext();updateLessonFills();}});
  reset();
  function adoptCache(){const next=config&&cache?.get(config,'timetable');if(!busy&&next&&(!data||Date.parse(next.checkedAt)>Date.parse(data.checkedAt))){data=next;stale=true;render();}}
  return {configure,load,cancel,reset,setConnected,adoptCache,refreshLocal(){updateNext();updateLessonFills();},isBusy:()=>busy,completedAt:()=>data?.checkedAt};
}


// Stage two: week pager (no additional static URL required).
const easing='cubic-bezier(.32,.72,0,1)';

// Owns only the three rendered week pages, never the school request or account state.
export function createWeekPager({viewport,renderPage,onCommit,onTarget}){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const phone=matchMedia('(max-width:899px)');
  let week=1,renderedWeek=1,maxWeek=1,track=null,drag=null,paint=null,motion=null,revision=0,suppressClick=false,paintFrame=null,pendingPaint;
  let idleNeighbors=null,pendingNeighbors=[],headingTrack=null;
  let announcedWeek=1,targetFrame=null;
  const announceTarget=target=>{if(target!==announcedWeek){announcedWeek=target;onTarget?.(target);}};

  function splitHeading(page){
    const value=page.dataset.pagerWeek,heading=viewport.ownerDocument.createElement('div');
    heading.className='tt-heading-page';heading.dataset.headingWeek=value;
    heading.append(viewport.ownerDocument.createElement('div'));
    for(const cell of page.querySelectorAll('.x-dh')){
      const day=[...cell.classList].find(name=>/^tt-day-\d$/.test(name)).slice(-1);
      cell.id=`tt-week-${value}-day-${day}`;
      for(const course of page.querySelectorAll(`.tt-day-${day} [data-course]`))course.setAttribute('aria-describedby',cell.id);
      heading.append(cell);
    }
    return heading;
  }
  function markCurrent(target){
    for(const page of [...track.children,...(headingTrack?.children||[])]){
      const current=Number(page.dataset.pagerWeek??page.dataset.headingWeek)===target;
      page.classList.toggle(page.dataset.headingWeek?'tt-heading-current':'tt-pager-current',current);page.inert=!current;
      if(current)page.removeAttribute('aria-hidden');else page.setAttribute('aria-hidden','true');
    }
  }
  const frame=(x,opacity)=>({transform:`translateX(${x})`,opacity});
  function animate(frames,options){
    const content=track.animate(frames,options);
    if(!headingTrack)return content;
    const heading=headingTrack.animate(frames,options),timelineTime=viewport.ownerDocument.timeline?.currentTime;
    if(timelineTime!=null)content.startTime=heading.startTime=timelineTime;
    return {
      finished:content.finished,
      cancel(){content.cancel();heading.cancel();},
      pause(){content.pause();heading.pause();},
      set currentTime(time){content.currentTime=heading.currentTime=time;},
      effect:{setKeyframes(value){content.effect.setKeyframes(value);heading.effect.setKeyframes(value);}},
    };
  }

  function cancelNeighbors(){
    if(idleNeighbors!==null){
      if(idleNeighbors.native)cancelIdleCallback(idleNeighbors.id);else clearTimeout(idleNeighbors.id);
      idleNeighbors=null;
    }
  }
  function fillNeighbors(){
    cancelNeighbors();const nodes=pendingNeighbors;pendingNeighbors=[];
    for(const {node,value,heading} of nodes)if(node.parentElement===track){
      node.innerHTML=value>=1&&value<=maxWeek?renderPage(value):'';
      const replacement=splitHeading(node);heading.replaceChildren(...replacement.children);
    }
  }
  function recenter(target){
    const direction=target-renderedWeek;
    if(!direction)return;
    const children=[...track.children];
    const obsolete=direction>0?children[0]:children[2];obsolete.remove();
    (direction>0?headingTrack.firstElementChild:headingTrack.lastElementChild).remove();
    const node=viewport.ownerDocument.createElement('div'),value=target+(direction>0?1:-1);
    node.className='tt-pager-page';node.dataset.pagerWeek=String(value);node.inert=true;node.setAttribute('aria-hidden','true');
    if(direction>0)track.append(node);else track.prepend(node);
    const heading=splitHeading(node);
    if(direction>0)headingTrack.append(heading);else headingTrack.prepend(heading);
    markCurrent(target);
    renderedWeek=target;pendingNeighbors=[{node,value,heading}];
    idleNeighbors=typeof requestIdleCallback==='function'?{native:true,id:requestIdleCallback(fillNeighbors,{timeout:300})}:{native:false,id:setTimeout(fillNeighbors,0)};
  }

  function rebuild(center=week){
    cancelNeighbors();pendingNeighbors=[];
    renderedWeek=center;
    viewport.innerHTML=`<div class="tt-week-glass" aria-hidden="true"></div><div class="tt-pager-track">${[center-1,center,center+1].map(value=>{
      const current=value===center;
      const content=value>=1&&value<=maxWeek?renderPage(value):'';
      return `<div class="tt-pager-page${current?' tt-pager-current':''}" data-pager-week="${value}"${current?'':' inert aria-hidden="true"'}>${content}</div>`;
    }).join('')}</div>`;
    track=viewport.querySelector('.tt-pager-track');
    headingTrack=null;
    if(phone.matches){
      const glass=viewport.querySelector('.tt-week-glass');glass.removeAttribute('aria-hidden');
      headingTrack=viewport.ownerDocument.createElement('div');headingTrack.className='tt-heading-track';glass.append(headingTrack);
      for(const page of track.children)headingTrack.append(splitHeading(page));
      markCurrent(center);
    }
  }
  function releaseDrag(){
    if(paintFrame!==null){cancelAnimationFrame(paintFrame);paintFrame=null;}pendingPaint=null;
    const old=drag;drag=null;
    viewport.classList.remove('tt-pager-dragging');
    if(old&&viewport.hasPointerCapture(old.id))viewport.releasePointerCapture(old.id);
    paint?.cancel();paint=null;
  }
  function presentation(){
    // At rest the CSS -100% is exact by definition. Android fractional CSS
    // pixels must not turn a tap into a transient drag animation/hit-test layer.
    if(!paint&&!motion)return {offset:0,opacity:1};
    const rect=track.getBoundingClientRect(),viewportRect=viewport.getBoundingClientRect();
    return {offset:rect.left-viewportRect.left+rect.width,opacity:Number(globalThis.getComputedStyle?.(track).opacity??1)};
  }
  function stop({restore=true}={}){
    revision++;
    if(targetFrame!==null){cancelAnimationFrame(targetFrame);targetFrame=null;}
    releaseDrag();
    const old=motion;motion=null;
    old?.animation.cancel();old?.resolve(false);
    viewport.removeAttribute('data-pager-moving');
    if(restore&&renderedWeek!==week)rebuild();
  }
  function cancel(){stop();if(announcedWeek!==week){announcedWeek=week;onTarget?.(week);}}
  function clear(){
    cancelNeighbors();pendingNeighbors=[];
    stop();track=null;viewport.innerHTML='';viewport.classList.remove('tt-pager');
  }
  function set(value){
    stop();
    maxWeek=Math.max(1,Math.trunc(value.maxWeek));
    week=Math.min(maxWeek,Math.max(1,Math.trunc(value.week)));
    announcedWeek=week;
    viewport.classList.add('tt-pager');
    rebuild();
  }
  function paintDrag(offset,opacity=1){
    if(reduced.matches)return;
    pendingPaint={offset,opacity};
    if(paintFrame===null)paintFrame=requestAnimationFrame(flushPaint);
  }
  function flushPaint(){
    paintFrame=null;if(!pendingPaint||!track)return;
    const {offset,opacity}=pendingPaint;pendingPaint=null;
    const frames=[frame(`calc(-100% + ${offset}px)`,opacity),frame(`calc(-100% + ${offset}px)`,opacity)];
    if(!paint){
      paint=animate(frames,{duration:1,fill:'both'});paint.finished.catch(()=>{});paint.pause();paint.currentTime=0;
    }
    else paint.effect.setKeyframes(frames);
  }
  function finish(current){
    if(motion!==current||current.revision!==revision)return;
    if(targetFrame!==null){cancelAnimationFrame(targetFrame);targetFrame=null;}
    announceTarget(current.target);
    motion=null;current.animation.cancel();
    viewport.removeAttribute('data-pager-moving');
    const changed=current.target!==week;
    week=current.target;
    if(phone.matches)recenter(week);else rebuild();
    if(changed)onCommit(week);
    current.resolve(changed);
  }
  function move(next,offset){
    if(!track||!Number.isFinite(next))return Promise.resolve(false);
    fillNeighbors();
    const from=presentation(),wasFading=motion?.previewed;
    offset??=from.offset;
    stop({restore:false});
    const target=Math.min(maxWeek,Math.max(1,Math.trunc(next))),distance=target-renderedWeek;
    const previewed=Math.abs(distance)>1||wasFading||(!distance&&!offset&&from.opacity<1);
    if(!distance&&!offset&&!previewed&&target===week)return Promise.resolve(false);
    if(globalThis.__cevPreviewPerf==='u4c')announceTarget(target);
    if(reduced.matches){
      announceTarget(target);
      const changed=target!==week;week=target;rebuild();
      if(changed)onCommit(week);
      return Promise.resolve(changed);
    }
    if(previewed)rebuild(target);
    const frames=previewed?[{opacity:wasFading||from.opacity<1?from.opacity:0},{opacity:1}]:[
      frame(`calc(-100% + ${offset}px)`,from.opacity),
      frame(`${distance>0?-200:distance<0?0:-100}%`,1),
    ];
    const animation=animate(frames,{duration:previewed?140:320,easing:globalThis.getComputedStyle?.(viewport).getPropertyValue?.('--ez')?.trim()||easing,fill:'forwards'});
    viewport.setAttribute('data-pager-moving','true');
    return new Promise(resolve=>{
      const current={animation,target,previewed,resolve,revision};motion=current;
      if(target!==announcedWeek)targetFrame=requestAnimationFrame(()=>{
        targetFrame=null;
        if(motion===current&&current.revision===revision)announceTarget(target);
      });
      animation.finished.then(()=>finish(current),()=>{
        if(motion===current){motion=null;viewport.removeAttribute('data-pager-moving');resolve(false);}
      });
    });
  }
  function down(event){
    if(event.isPrimary===false||(event.pointerType==='mouse'&&event.button!==0)||!track)return;
    fillNeighbors();
    const from=presentation(),pendingTarget=motion?.target??drag?.pendingTarget;
    stop({restore:false});suppressClick=false;
    const edge=(renderedWeek===1&&from.offset>0)||(renderedWeek===maxWeek&&from.offset<0);
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,lastX:event.clientX,lastTime:event.timeStamp,velocity:0,moves:0,offset:from.offset,baseOffset:edge?from.offset/.35:from.offset,baseWeek:renderedWeek,opacity:from.opacity,pendingTarget,width:viewport.clientWidth,locked:false};
    if(pendingTarget!==undefined||from.offset)paintDrag(from.offset,from.opacity);
  }
  function resumePending(){
    if(drag?.pendingTarget!==undefined)move(drag.pendingTarget,drag.offset);
    else releaseDrag();
  }
  function pointerMove(event){
    if(!drag||drag.id!==event.pointerId)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!drag.locked){
      if(Math.abs(dx)>Math.abs(dy)+8){
        drag.locked=true;suppressClick=true;viewport.classList.add('tt-pager-dragging');
        try{viewport.setPointerCapture(event.pointerId);}catch{}
      }else if(Math.abs(dy)>Math.abs(dx)+8){resumePending();return;}
      else return;
    }
    if(event.cancelable)event.preventDefault();
    const elapsed=event.timeStamp-drag.lastTime;
    if(elapsed>0){
      const velocity=(event.clientX-drag.lastX)/elapsed;
      drag.velocity=drag.moves?drag.velocity*.4+.6*velocity:velocity;drag.moves++;
    }
    drag.lastX=event.clientX;drag.lastTime=event.timeStamp;
    const requested=drag.baseOffset+dx;
    drag.offset=((drag.baseWeek===1&&requested>0)||(drag.baseWeek===maxWeek&&requested<0))?requested*.35:requested;
    paintDrag(drag.offset,drag.opacity);
  }
  function up(event){
    if(!drag||drag.id!==event.pointerId)return;
    const last=drag;
    if(!last.locked){resumePending();return;}
    // A held finger is no longer a fast swipe, even if its last move was quick.
    const velocity=event.timeStamp-last.lastTime<=100?last.velocity:0;
    let next=last.baseWeek;
    if(last.offset<-last.width*.25||velocity<-.4)next++;
    else if(last.offset>last.width*.25||velocity>.4)next--;
    move(next,last.offset);
  }
  function pointerCancel(event){
    // Touch starts with implicit capture on the course child. Its normal transfer
    // to the pager bubbles lostpointercapture; only losing our own capture cancels.
    if(event.type==='lostpointercapture'&&event.target!==viewport)return;
    if(drag?.id===event.pointerId)cancel();
  }
  function click(event){
    if(suppressClick&&event.detail!==0){suppressClick=false;event.preventDefault();event.stopImmediatePropagation();}
  }
  function reduceChanged(){
    if(!reduced.matches)return;
    if(motion)finish(motion);
    else if(drag)cancel();
  }
  const listeners=[['pointerdown',down],['pointermove',pointerMove],['pointerup',up],['pointercancel',pointerCancel],['lostpointercapture',pointerCancel]];
  for(const [name,listener] of listeners)viewport.addEventListener(name,listener);
  viewport.addEventListener('click',click,true);
  reduced.addEventListener('change',reduceChanged);
  const resize=()=>{if(track){stop({restore:false});announceTarget(week);rebuild();}};
  phone.addEventListener('change',resize);
  return {set,goTo:next=>move(next),get targetWeek(){return motion?.target??drag?.pendingTarget??week;},cancel,clear,destroy(){
    cancel();for(const [name,listener] of listeners)viewport.removeEventListener(name,listener);
    viewport.removeEventListener('click',click,true);reduced.removeEventListener('change',reduceChanged);
    phone.removeEventListener('change',resize);
  }};
}

// Stage two: week picker and two-height course details.
const DAYS=['星期一','星期二','星期三','星期四','星期五','星期六','星期日'];
const START=periodStarts;
const END=periodEnds;
const EASE='cubic-bezier(.32,.72,0,1)';

export function courseTime(course){
  const periods=[...new Set((Array.isArray(course.periods)?course.periods:[]).filter(n=>Number.isInteger(n)&&n>=1&&n<=12))].sort((a,b)=>a-b);
  const spans=[];
  for(const n of periods){const last=spans.at(-1);if(last&&n===last[1]+1)last[1]=n;else spans.push([n,n]);}
  const fallback=spans.length?`第${spans.map(([a,b])=>a===b?a:`${a}–${b}`).join('、')}节`:'节次未明确';
  const clock=spans.map(([a,b])=>START[a-1]&&END[b-1]?`${START[a-1]}–${END[b-1]}`:'时间待核实').join(' / ')||'时间待核实';
  return {label:`${DAYS[course.weekday-1]||'星期未明确'} ${spans.length?fallback:course.periodText||fallback}`,clock};
}

export function remainingCourseWeeks(courses,name,week){
  const same=courses.filter(course=>course.name===name);
  if(!same.length||same.some(course=>!Array.isArray(course.weeks)||!course.weeks.length||course.weeks.some(n=>!Number.isInteger(n)||n<1)))return null;
  const weeks=[...new Set(same.flatMap(course=>course.weeks))];
  return {remaining:weeks.filter(n=>n>week).length,last:Math.max(...weeks)};
}

// H2-R4: close below the lowest stop or on a downward flick; otherwise nearest stop.
export function mobileDetailSnap(level,dy,velocity,startHeight,viewport){
  const height=startHeight-dy;
  if(height<viewport*.32||velocity>.4)return -1;
  return [.32,.5,.9].reduce((best,value,index,stops)=>Math.abs(value-height/viewport)<Math.abs(stops[best]-height/viewport)?index:best,0);
}

export function reconcileRoomNodes(parent,previous,next,key,update,end=null){
  const remaining=new Map(previous.map(node=>[key(node),node]));
  let cursor=previous[0]??end;
  for(const desired of next){
    const id=key(desired),existing=remaining.get(id);
    if(existing){remaining.delete(id);update(existing,desired);}
    const node=existing??desired;
    if(node!==cursor)parent.insertBefore(node,cursor);
    cursor=node.nextElementSibling;
  }
  for(const node of remaining.values())node.remove();
}

export function createTimetablePanels({weekDates,termWeeks,shortLocation,coursePalette,onWeekSelect,focusFallback}){
  let host,scrim,sheet,trigger,kind='',expanded=false,desktopCourse=false,closing=false,generation=0,drag=null,dragAnimation,scrimDragAnimation,suppressClickUntil=0;
  let contentAnimations=[],detent=0,smallPopup,sheetFrame=null,pendingSheetFrame=null;
  let roomNameObserver,anchored=false,anchorFrame=null,anchorEntry=[],originSkin;
  const roomLabelWidths=new Map();
  let roomLabelViewport;
  const polishDesktop=globalThis.matchMedia('(min-width:900px)');
  const animations=new Set();
  const motion=globalThis.matchMedia('(prefers-reduced-motion: reduce)');
  const desktop=globalThis.matchMedia('(min-width:900px)');
  const reduced=()=>motion.matches;
  const fallbackFocus=()=>focusFallback?.()||document.getElementById('week-picker')||document.getElementById('week-current')||document.getElementById('tab-timetable');

  function animate(element,frames,duration,{easing=POP_EASE,delay=0}={}){
    const animation=element.animate(frames,{duration,easing,delay,fill:'both'});
    animations.add(animation);
    animation.finished.then(()=>animations.delete(animation),()=>animations.delete(animation));
    return animation;
  }
  function cancelAnchorFrame(){
    if(anchorFrame!==null){cancelAnimationFrame(anchorFrame);anchorFrame=null;}
  }
  function cancelAnimations(){
    cancelAnchorFrame();anchorEntry=[];
    for(const animation of animations)animation.cancel();
    animations.clear();
    originSkin?.remove();originSkin=null;
  }
  function settleAnchorEntry(){
    cancelAnchorFrame();
    for(const animation of anchorEntry)animation.cancel();
    anchorEntry=[];
    originSkin?.remove();originSkin=null;
  }
  function contentOrigin(card){
    if(!card?.isConnected||card.closest('.tt-pager-page:not(.tt-pager-current)'))return null;
    const rect=card.getBoundingClientRect();
    if(!rect.width||!rect.height||rect.right<=0||rect.bottom<=0||rect.left>=innerWidth||rect.top>=innerHeight)return null;
    const style=getComputedStyle(card);
    const radii=['TopLeft','TopRight','BottomRight','BottomLeft'].map(corner=>parseFloat(style[`border${corner}Radius`])||0);
    const colors=[];
    for(let node=card;node&&node!==document.documentElement;node=node.parentElement){
      const color=node===card?style.backgroundColor:getComputedStyle(node).backgroundColor;
      if(color==='transparent'||color==='rgba(0, 0, 0, 0)')continue;
      colors.push(color);
      if(color.startsWith('rgb(')||!color.startsWith('rgba(')&&!color.includes('/'))break;
    }
    return {rect,radii,colors,edge:style.borderTopColor,edgeWidth:parseFloat(style.borderTopWidth)||0};
  }
  function anchorPoses(origin){
    const box=sheet.getBoundingClientRect(),style=getComputedStyle(sheet);
    const base=new DOMMatrixReadOnly(style.transform==='none'?undefined:style.transform);
    const height=Math.min(box.height,innerHeight-box.top);
    const {rect,radii}=origin;
    const scaleX=Math.max(1,rect.width/box.width),scaleY=Math.max(1,rect.height/height);
    const width=rect.width/scaleX,localHeight=rect.height/scaleY;
    const x=Math.max(0,Math.min(rect.left-box.left,box.width-width));
    const y=Math.max(0,Math.min(rect.top-box.top,height-localHeight));
    const clipped=(edge=0)=>{
      const horizontal=edge/scaleX,vertical=edge/scaleY;
      const values=radii.map(radius=>Math.max(0,Math.min(radius,rect.width/2,rect.height/2)-edge));
      const rx=values.map(value=>`${value/scaleX}px`).join(' ');
      const ry=values.map(value=>`${value/scaleY}px`).join(' ');
      return `inset(${y+vertical}px ${box.width-x-width+horizontal}px ${box.height-y-localHeight+vertical}px ${x+horizontal}px round ${rx}${rx===ry?'':' / '+ry})`;
    };
    return {
      anchor:{
        clipPath:clipped(),
        transform:`translate(${base.m41+rect.left-box.left-x*scaleX}px,${base.m42+rect.top-box.top-y*scaleY}px) scale(${scaleX},${scaleY})`
      },
      dock:{
        clipPath:`inset(0px 0px ${box.height-height}px 0px round ${style.borderRadius})`,
        transform:style.transform
      },
      fillClip:clipped(origin.edgeWidth)
    };
  }
  function paintOrigin(origin,poses,opening,previousOpacity){
    const surface=document.createElement('span'),fill=document.createElement('span');
    surface.className='tt-origin-skin';surface.setAttribute('aria-hidden','true');
    const layers=origin.colors.map(color=>`linear-gradient(${color},${color})`);
    const material=[...layers,'var(--bg)'].join(',');
    fill.style.background=material;
    surface.style.background=origin.edgeWidth?`linear-gradient(${origin.edge},${origin.edge}),${material}`:material;
    surface.append(fill);sheet.append(surface);originSkin=surface;
    const opacity=animate(surface,opening?[{opacity:1},{opacity:0}]:[{opacity:previousOpacity},{opacity:1}],opening?POP_OPEN*.4:POP_CLOSE*.4,{delay:opening?0:POP_CLOSE*.6});
    const clip=[{clipPath:poses.fillClip},{clipPath:poses.dock.clipPath}];
    const shape=animate(fill,opening?clip:clip.reverse(),opening?POP_OPEN:POP_CLOSE);
    return [opacity,shape];
  }
  function openFromCourse(origin){
    const poses=reduced()?null:anchorPoses(origin);
    const entry=animate(sheet,poses?[poses.anchor,poses.dock]:[{opacity:0},{opacity:1}],POP_OPEN);
    const shade=animate(scrim,[{opacity:0},{opacity:1}],POP_OPEN);
    const content=poses?[...sheet.children].map(child=>animate(child,[{opacity:0},{opacity:1}],POP_CONTENT,{delay:POP_OPEN*.4})):[];
    if(poses)content.push(...paintOrigin(origin,poses,true));
    const group=[entry,shade,...content];
    if(poses){
      anchorEntry=group;
      for(const animation of group){animation.pause();animation.currentTime=0;}
      anchorFrame=requestAnimationFrame(()=>{
        anchorFrame=null;for(const animation of group)animation.play();
      });
    }
    Promise.all(group.map(animation=>animation.finished)).then(()=>{
      for(const animation of group)animation.cancel();
      if(anchorEntry===group){anchorEntry=[];originSkin?.remove();originSkin=null;}
    },()=>{});
  }
  const timeLines=(original,first,second)=>`<span class="tt-time-original">${esc(original)}</span><span class="tt-time-lines"><span>${esc(first)}</span><span>${esc(second)}</span></span>`;
  function dateWeekday(date){
    const parsed=/^\d{4}-\d{2}-\d{2}$/.test(date)?new Date(`${date}T00:00:00+08:00`):null;
    return parsed&&Number.isFinite(parsed.getTime())?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',weekday:'long'}).format(parsed):'';
  }
  function stopDrag(){
    if(sheetFrame!==null){cancelAnimationFrame(sheetFrame);sheetFrame=null;}pendingSheetFrame=null;
    drag=null;dragAnimation?.cancel();scrimDragAnimation?.cancel();dragAnimation=null;scrimDragAnimation=null;
    sheet?.classList.remove('is-dragging');
  }
  function ensureHost(){
    if(host)return;
    host=document.createElement('dialog');host.className='tt-panel-host';host.setAttribute('aria-modal','true');
    document.body.append(host);
    host.addEventListener('cancel',event=>{event.preventDefault();closeAll();});
    host.addEventListener('click',event=>{if(performance.now()<suppressClickUntil){event.preventDefault();event.stopImmediatePropagation();}},true);
    document.addEventListener('keydown',event=>{if(host.open&&desktopCourse&&event.key==='Escape'){event.preventDefault();closeAll();}});
    document.addEventListener('click',event=>{
      const path=event.composedPath();
      if(host.open&&desktopCourse&&!path.includes(host)&&!path.includes(trigger)&&!event.target.closest('#timetable-results [data-course],#timetable-results [data-course-group],#timetable-arrangements [data-course],[data-room-detail],[data-exam-detail]'))closeAll();
    });
    host.addEventListener('click',event=>{
      if(performance.now()<suppressClickUntil)return;
      if(event.target===host||event.target.closest('[data-close-panel]')){closeAll();return;}
      if(event.target.closest('[data-detail-handle]')||(kind==='course'&&event.target.closest('.tt-course-top')))setDetent((detent+1)%3);
    });
    // Keep a touch sequence through native body scrolling and pointercancel,
    // so reaching scrollTop=0 can hand the same finger back to the sheet.
    const touchEvent=(event,touch)=>({nativeTouch:true,pointerId:touch.identifier,clientX:touch.clientX,clientY:touch.clientY,timeStamp:event.timeStamp,target:event.target,pointerType:'touch',cancelable:event.cancelable,preventDefault:()=>event.preventDefault()});
    host.addEventListener('touchstart',event=>{if(event.touches.length===1)pointerDown(touchEvent(event,event.changedTouches[0]));},{passive:true});
    host.addEventListener('touchmove',event=>{if(event.touches.length===1)pointerMove(touchEvent(event,event.changedTouches[0]));},{passive:false});
    host.addEventListener('touchend',event=>pointerEnd(touchEvent(event,event.changedTouches[0]),false));
    host.addEventListener('touchcancel',event=>pointerEnd(touchEvent(event,event.changedTouches[0]),true));
    host.addEventListener('pointerdown',event=>{if(event.pointerType!=='touch')pointerDown(event);});
    host.addEventListener('pointermove',event=>{if(event.pointerType!=='touch')pointerMove(event);},{passive:false});
    host.addEventListener('pointerup',event=>{if(event.pointerType!=='touch')pointerEnd(event,false);});
    host.addEventListener('pointercancel',event=>{if(event.pointerType!=='touch')pointerEnd(event,true);});
    host.addEventListener('wheel',event=>{
      if(kind!=='course')return;
      if(desktopCourse){if(!event.target.closest('.tt-course-body'))event.preventDefault();return;}
      if(event.target.closest('.tt-course-body'))return;
      if(Math.abs(event.deltaY)>4){event.preventDefault();setDetent(Math.max(0,Math.min(2,detent+(event.deltaY>0?1:-1))));}
    },{passive:false});
  }
  function begin(type,html,newTrigger,{initialDetent=0,fromContent=false,bottom=false}={}){
    settleOdometers();
    roomNameObserver?.disconnect();
    if(!fromContent&&!bottom&&!anchored&&type==='course'&&desktop.matches&&desktopCourse&&host?.open&&kind==='course'){
      const from=getComputedStyle(sheet),transform=from.transform,opacity=from.opacity;
      const wasClosing=closing;
      generation++;closing=false;trigger=newTrigger;
      if(wasClosing)cancelAnimations();
      for(const animation of contentAnimations)animation.cancel();
      const template=document.createElement('template');template.innerHTML=html;
      const next=template.content.firstElementChild;
      sheet.className=next.className;sheet.classList.add('is-expanded');sheet.innerHTML=next.innerHTML;
      sheet.querySelector('.tt-course-body').tabIndex=0;
      contentAnimations=[...sheet.children].map(element=>{
        const fade=animate(element,[{opacity:0},{opacity:1}],140);
        fade.finished.then(()=>fade.cancel(),()=>{});return fade;
      });
      if(wasClosing){
        const resume=animate(sheet,[{transform,opacity},{transform:'translate(0)',opacity:1}],320);
        resume.finished.then(()=>resume.cancel(),()=>{});
      }
      return;
    }
    closeAll({immediate:true});ensureHost();
    const origin=fromContent&&contentOrigin(newTrigger);
    generation++;closing=false;kind=type;trigger=newTrigger;desktopCourse=type==='course'&&desktop.matches&&!bottom;detent=initialDetent;expanded=desktopCourse||detent>0;
    anchored=Boolean(origin);
    host.classList.toggle('is-course-panel',type==='course');
    host.classList.toggle('is-anchored-course',anchored);
    host.classList.toggle('is-bottom-tool',bottom||type==='week');
    host.classList.toggle('is-desktop-panel',desktopCourse);host.setAttribute('aria-modal',String(!desktopCourse));
    host.setAttribute('aria-labelledby',type==='course'?'tt-course-title':'tt-week-title');
    host.innerHTML=`<div class="tt-panel-scrim" data-close-panel></div>${html}`;
    scrim=host.querySelector('.tt-panel-scrim');sheet=host.querySelector('.tt-panel-sheet');
    if(type==='course'&&!desktopCourse){
      sheet.dataset.detent=String(detent);
      if(expanded)sheet.classList.add('is-expanded');
      if(!sheet.querySelector('[data-detail-handle]')){
        const handle=document.createElement('button');handle.type='button';handle.className='tt-detail-handle';handle.dataset.detailHandle='';handle.setAttribute('aria-label',detent===2?'收起详情':'展开详情');handle.setAttribute('aria-expanded',String(expanded));handle.innerHTML='<span class="tt-sheet-handle" aria-hidden="true"></span>';
        sheet.querySelector('.tt-course-top').prepend(handle);
      }
      sheet.querySelector('.tt-course-body').tabIndex=0;
    }
    if(desktopCourse){
      host.show();sheet.classList.add('is-expanded');
      sheet.querySelector('.tt-course-body').tabIndex=0;
    }else{host.showModal();document.documentElement.classList.add('tt-modal-open');}
    if(anchored){openFromCourse(origin);return;}
    const settled=getComputedStyle(sheet).transform;
    const entry=animate(sheet,reduced()?[{opacity:0},{opacity:1}]:[{transform:desktopCourse?'translateX(calc(100% + 24px))':'translateY(calc(100% + 16px))'},{transform:settled}],POP_OPEN);
    const shade=animate(scrim,[{opacity:0},{opacity:1}],POP_OPEN);
    const amount=reduced()?[]:[...sheet.children].map(child=>animate(child,[{opacity:0},{opacity:1}],POP_CONTENT,{delay:POP_OPEN*.4}));
    const group=[entry,shade,...amount];
    Promise.all(group.map(animation=>animation.finished)).then(()=>group.forEach(animation=>animation.cancel()),()=>{});
  }
  function closeAll({immediate=false,fromDrag=false}={}){
    if(smallPopup){if(immediate)smallPopup.action=null;smallPopup.pop.close(false,{immediate});}
    if(anchored&&closing&&!immediate)return Promise.resolve(false);
    if(host?.open)settleOdometers();
    const id=++generation;
    const from=sheet?getComputedStyle(sheet):null,fromTransform=from?.transform||'none',fromOpacity=from?.opacity||1,fromClip=from?.clipPath||'none';
    const shadeOpacity=scrim?getComputedStyle(scrim).opacity:1;
    const skinOpacity=originSkin?Number(getComputedStyle(originSkin).opacity):0;
    const content=sheet&&!immediate&&!fromDrag&&!reduced()?[...sheet.children].filter(child=>child!==originSkin).map(child=>[child,getComputedStyle(child).opacity]):[];
    let exit,shade;
    stopDrag();cancelAnimations();
    if(!host?.open)return Promise.resolve(false);
    const restoreFocus=!desktopCourse||host.contains(document.activeElement);
    closing=true;
    const finish=()=>{
      if(id!==generation)return false;
      exit?.cancel();shade?.cancel();
      roomNameObserver?.disconnect();
      host.close();host.innerHTML='';kind='';sheet=null;scrim=null;
      document.documentElement.classList.remove('tt-modal-open');
      desktopCourse=false;anchored=false;closing=false;contentAnimations=[];detent=0;
      const focus=trigger?.isConnected?trigger:fallbackFocus();trigger=null;
      if(restoreFocus)focus?.focus({preventScroll:true});
      return true;
    };
    if(immediate)return Promise.resolve(finish());
    if(reduced()){
      exit=animate(sheet,[{opacity:fromOpacity},{opacity:0}],POP_CLOSE);
      shade=animate(scrim,[{opacity:shadeOpacity},{opacity:0}],POP_CLOSE);
      return Promise.all([exit.finished,shade.finished]).then(finish,()=>false);
    }
    const origin=anchored&&!fromDrag&&contentOrigin(trigger);
    for(const [child,opacity] of content)animate(child,[{opacity},{opacity:0}],POP_CONTENT);
    if(origin){
      const poses=anchorPoses(origin);
      exit=animate(sheet,[{transform:fromTransform,clipPath:fromClip==='none'?poses.dock.clipPath:fromClip},poses.anchor],POP_CLOSE);
      shade=animate(scrim,[{opacity:shadeOpacity},{opacity:0}],POP_CLOSE);
      paintOrigin(origin,poses,false,skinOpacity);
      return Promise.all([exit.finished,shade.finished]).then(finish,()=>false);
    }
    const duration=fromDrag?320:POP_CLOSE;
    const options=fromDrag?{easing:EASE}:{};
    exit=animate(sheet,[{transform:fromTransform,opacity:fromOpacity},{transform:desktopCourse&&!anchored?'translateX(calc(100% + 24px))':'translateY(calc(100% + 16px))',opacity:0}],duration,options);
    shade=animate(scrim,[{opacity:shadeOpacity},{opacity:0}],duration,options);
    return Promise.all([exit.finished,shade.finished]).then(finish,()=>false);
  }
  function openSmall(trigger,{name,markup,role='dialog',label,focus,select,prepare}){
    if(smallPopup?.trigger===trigger&&smallPopup.pop.isOpen()){smallPopup.pop.close(true);return;}
    closeAll({immediate:true});
    const panel=document.createElement('section');
    panel.id=`${trigger.id||name}-pop`;panel.className=`schedule-popup ${name}`;
    panel.setAttribute('role',role);panel.setAttribute('aria-label',label);
    panel.innerHTML=`<div>${markup}</div>`;
    trigger.setAttribute('aria-haspopup',role);trigger.setAttribute('aria-controls',panel.id);
    const beforeClose=prepare?.(panel);
    const state={trigger,panel,action:null,pop:createOriginPop(trigger,panel,{
      onClosed:()=>{
        beforeClose?.();
        panel.remove();
        if(smallPopup===state)smallPopup=null;
        state.action?.();
      }
    })};
    smallPopup=state;
    const dismiss=action=>{state.action=action;state.pop.close(true);};
    panel.addEventListener('click',event=>{
      if(event.target.closest('[data-close-schedule-popup]'))dismiss(null);
      else select?.(event.target,panel,dismiss);
    });
    const item=panel.querySelector(focus);
    state.pop.open({focus:item});
    if(role==='menu'&&item){
      const list=panel.firstElementChild;
      list.scrollTop=item.offsetTop-(list.clientHeight-item.offsetHeight)/2;
      panel.addEventListener('keydown',event=>{
        if(!['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
        const rows=[...panel.querySelectorAll('[role=menuitemradio]')],current=rows.indexOf(document.activeElement);
        const index=event.key==='Home'?0:event.key==='End'?rows.length-1:(current+(event.key==='ArrowDown'?1:-1)+rows.length)%rows.length;
        event.preventDefault();rows[index]?.focus();
      });
    }
    return panel;
  }
  function openWeeks({config,week,trigger:newTrigger}){
    const total=termWeeks(config);
    const chips=Array.from({length:total},(_,i)=>{
      const w=i+1,start=md(weekDates(config,w)[0]),current=w===config.week;
      return `<button type="button" role="menuitemradio" tabindex="-1" data-pick-week="${w}" aria-checked="${w===week}"${current?' aria-current="true"':''}><span>第 ${w} 周 · ${esc(start)}${current?' · 本周':''}</span><span aria-hidden="true">✓</span></button>`;
    }).join('');
    openSmall(newTrigger,{name:'week-popup',label:'选择教学周',role:'menu',markup:chips,focus:`[data-pick-week="${week}"]`,select(target,panel,dismiss){
      const item=target.closest('[data-pick-week]');
      if(item)dismiss(()=>onWeekSelect(Number(item.dataset.pickWeek)));
    }});
  }
  function openInfo({title,text,trigger:newTrigger}){
    begin('week',`<section class="tt-panel-sheet tt-week-sheet x-glass"><div class="tt-sheet-handle" aria-hidden="true"></div><div class="tt-week-heading"><h2 id="tt-week-title">${esc(title)}</h2><button type="button" class="tt-sheet-close" data-close-panel aria-label="关闭说明">×</button></div><p class="tt-week-sub">${esc(text)}</p></section>`,newTrigger);
    host.querySelector('button[data-close-panel]').focus({preventScroll:true});
  }
  function openCourse({course,data,config,week,trigger:newTrigger}){
    const time=courseTime(course),palette=coursePalette(data.courses),color=palette.get(String(course.name||''))||0;
    const same=data.courses.filter(item=>item.name===course.name&&Array.isArray(item.weeks)&&item.weeks.includes(week)).sort((a,b)=>(a.weekday||8)-(b.weekday||8)||(a.periods?.[0]||13)-(b.periods?.[0]||13));
    const slots=same.map(item=>{
      const itemTime=courseTime(item),current=item===course;
      return `<div class="tt-course-slot${current?' is-current':''}"${current?' aria-current="true"':''}><div>${esc(itemTime.label)}<small>${esc(itemTime.clock)} · ${esc(shortLocation(item.location))}</small></div>${current?'<span class="tt-course-tag">当前</span>':''}</div>`;
    }).join('');
    const remaining=remainingCourseWeeks(data.courses,course.name,week);
    const courseDate=weekDates(config,week)[course.weekday-1]||'日期未明确';
    const courseTimeLines=timeLines(`${time.label} · ${time.clock}`,`${courseDate} ${DAYS[course.weekday-1]||'星期未明确'}`,`${time.clock} · ${time.label.replace(/^星期\S+\s*/, '')}`);
    begin('course',`<section class="tt-panel-sheet tt-course-sheet tt-sheet-color-${color} x-glass"><div class="tt-course-top"><button type="button" class="tt-detail-handle" data-detail-handle aria-label="展开详情" aria-expanded="false"><span class="tt-sheet-handle" aria-hidden="true"></span></button><div class="tt-course-heading"><span class="tt-course-dot" aria-hidden="true"></span><h2 id="tt-course-title">${esc(course.name)}</h2><button type="button" class="tt-course-close" data-close-panel aria-label="关闭课程详情"><span>×</span></button></div></div><div class="tt-course-body" tabindex="-1" role="region" aria-label="课程详情内容"><dl class="tt-course-grid"><div class="tt-time-field"><dt>时间</dt><dd>${courseTimeLines}</dd></div><div><dt>周次</dt><dd>${esc(course.weekText||'周次未明确')}</dd></div><div class="is-wide"><dt>地点</dt><dd>${esc(cleanLocation(course.location,'地点未安排'))}</dd></div></dl><div class="tt-course-more"><div class="tt-course-separator"></div><p class="tt-course-label">老师</p><p class="tt-course-value">${esc(cleanLocation(course.teacher,'教师未注明'))}</p>${course.adjusted?'<p class="tt-course-warning">本课程有调课，以学校通知为准</p>':''}${course.tentative?'<p class="tt-course-warning">待筛选课程，请核对学校安排</p>':''}<section class="tt-course-section"><h3>${week===config.week?'本周这门课':`第 ${week} 周这门课`}${same.length?` · ${same.length} 次`:''}</h3>${slots||'<p class="tt-course-value">暂无可核对的当周记录。</p>'}</section>${remaining?`<section class="tt-course-section"><h3>剩余</h3><p class="tt-course-value">还有 ${remaining.remaining} 周，第 ${remaining.last} 周结课</p></section>`:''}</div></div></section>`,newTrigger,{fromContent:newTrigger?.matches("[data-course],[data-course-group],#timetable-next")});
    host.querySelector('[aria-label="关闭课程详情"]').focus({preventScroll:true});
  }
  function openCourseGroup({courses,data,trigger:newTrigger}){
    const palette=coursePalette(data.courses),color=palette.get(String(courses[0].name||''))||0;
    const rows=courses.map(course=>{
      const time=courseTime(course);
      return `<details class="tt-course-slot tt-group-course"><summary><div><strong>${esc(course.name)}</strong><small>${esc(time.label)} · ${esc(time.clock)}</small><small>${locationHtml(course.location,{short:false})}</small><small>${esc(cleanLocation(course.teacher,'教师未注明'))}</small></div></summary><dl class="tt-course-grid"><div class="is-wide"><dt>周次</dt><dd>${esc(course.weekText||'周次未明确')}</dd></div>${course.adjusted?'<div class="is-wide"><dt>调课</dt><dd>有调课记录，请以学校最新安排为准</dd></div>':''}${course.tentative?'<div class="is-wide"><dt>安排</dt><dd>待筛选课程，请核对学校安排</dd></div>':''}</dl></details>`;
    }).join('');
    begin('course',`<section class="tt-panel-sheet tt-course-sheet tt-sheet-color-${color} x-glass"><div class="tt-course-top"><div class="tt-course-heading"><h2 id="tt-course-title">${courses.length} 门课重叠</h2><button type="button" class="tt-course-close" data-close-panel aria-label="关闭重叠课程"><span>×</span></button></div></div><div class="tt-course-body" tabindex="0" role="region" aria-label="重叠课程列表">${rows}</div></section>`,newTrigger,{fromContent:newTrigger?.matches("[data-course],[data-course-group],#timetable-next")});
    host.querySelector('[aria-label="关闭重叠课程"]').focus({preventScroll:true});
  }
  function openRoom({room,date,cacheMode,availabilityLabel,trigger:newTrigger,onFavorite}){
    const availability=availabilityLabel||(room.nowFree?`空到第${room.availableUntil}节`:room.nextStart!==null?`第${room.nextStart}节起空闲`:room.availability==='unknown'?'部分节次未知':'今天没有剩余空闲');
    const windows=room.spans.filter(span=>span.free).map(span=>`<div class="x-li">第${span.start}${span.end===span.start?'':`–${span.end}`}节${span.matches?'':' · 不足所选连续长度'}</div>`).join('');
    begin('course',`<section class="tt-panel-sheet tt-course-sheet room-detail-sheet x-glass"><div class="tt-course-top"><div class="tt-course-heading"><span class="tt-course-dot" aria-hidden="true"></span><h2 id="tt-course-title">${esc(cleanRoomName(room.name))}</h2><button type="button" class="tt-course-close" data-close-panel aria-label="关闭教室详情"><span>×</span></button></div></div><div class="tt-course-body" tabindex="0" role="region" aria-label="教室详情内容"><dl class="tt-course-grid"><div class="tt-time-field"><dt>日期</dt><dd>${timeLines(date,`${date} ${dateWeekday(date)}`,`${START[0]}–${END.at(-1)} · 第1–12节`)}</dd></div>${cleanLocation(room.capacity,'')?`<div><dt>座位</dt><dd>${esc(cleanLocation(room.capacity,''))}</dd></div>`:''}<div class="is-wide"><dt>当前安排</dt><dd>${esc(availability)}</dd></div></dl><button class="x-chip" type="button" data-room-favorite aria-pressed="${room.favorite}">${room.favorite?'★ 已收藏':'☆ 收藏教室'}</button><section class="tt-course-section"><h3>全天空闲</h3>${windows||'<p class="tt-course-value">没有可确认的空闲节次。</p>'}</section><p class="x-help">${cacheMode?'上次完整缓存，不是本次实时结果。':'学校查询结果，仅表示返回空闲的节次。'}未返回空闲不等同于已占用，未知节次不合并。</p></div></section>`,newTrigger,{fromContent:newTrigger?.matches('[data-room-detail]')});
    host.querySelector('[data-room-favorite]').addEventListener('click',onFavorite);
    host.querySelector('[aria-label="关闭教室详情"]').focus({preventScroll:true});
  }
  function openExam({exam,date,weekday,week,label,changed,clock,trigger:newTrigger}){
    const seat=cleanLocation(exam.seat,'');
    const fields=[['时间',exam.time||'待公布'],['地点',cleanLocation(exam.location,'待公布')],['类型',exam.kind||'考试安排'],...(seat?[['座位',seat]]:[]),['状态',label],...(date?[['日期',`${date} ${weekday}${Number.isInteger(week)&&week>0?` · 第${week}周`:''}`]]:[])];
    begin('course',`<section class="tt-panel-sheet tt-course-sheet exam-detail-sheet x-glass"><div class="tt-course-top"><div class="tt-course-heading"><span class="tt-course-dot" aria-hidden="true"></span><h2 id="tt-course-title">${esc(exam.name)}</h2><button type="button" class="tt-course-close" data-close-panel aria-label="关闭考试详情"><span>×</span></button></div></div><div class="tt-course-body" tabindex="0" role="region" aria-label="考试详情内容"><dl class="tt-course-grid">${fields.map(([name,value])=>`<div class="is-wide${name==='时间'?' tt-time-field':''}"><dt>${esc(name)}</dt><dd>${name==='时间'?timeLines(value,date?`${date} ${weekday}`:'日期待公布',clock||exam.time||'时间待公布'):esc(value)}</dd></div>`).join('')}</dl>${changed?'<p class="tt-course-warning">考试安排有更新，请以学校最新安排为准</p>':''}${exam.note?`<section class="tt-course-section"><h3>备注</h3><p class="tt-course-value">${esc(exam.note)}</p></section>`:''}</div></section>`,newTrigger,{fromContent:newTrigger?.matches("[data-room-detail],[data-exam-detail]")});
    host.querySelector('[aria-label="关闭考试详情"]').focus({preventScroll:true});
  }
  function openRoomList({html,title,trigger:newTrigger,onSelect,buildings,building,onBuilding,controls=[]}){
    const choices=buildings?.length?`<div class="room-building-chips" role="group" aria-label="教学楼">${buildings.map(item=>`<button type="button" class="x-chip" data-room-building="${esc(item.value)}" aria-pressed="${building===item.value}">${esc(item.text)}</button>`).join('')}</div>`:'';
    const list=openSmall(newTrigger,{name:'room-list-sheet',label:'全部教室',focus:'[data-close-schedule-popup]',
      markup:`<div class="tt-course-heading"><h2>${esc(title)}</h2><button type="button" class="tt-course-close" data-close-schedule-popup aria-label="关闭全部教室"><span>×</span></button></div><div class="room-list-popup-content">${choices}<div class="room-list-controls"></div><div data-room-list-rows>${html}</div></div>`,
      select(target,panel,dismiss){
        const room=target.closest('[data-select-room]'),buildingChoice=target.closest('[data-room-building]');
        if(room)dismiss(()=>onSelect(room.dataset.selectRoom));
        if(buildingChoice)onBuilding?.(buildingChoice.dataset.roomBuilding);
      },
      prepare(panel){
        const rows=panel.querySelector('[data-room-list-rows]');
        rows.dataset.rendered=html;
        for(const mini of rows.querySelectorAll('[data-mini-now]'))mini.style.setProperty('--mini-now',mini.dataset.miniNow);
        const positions=controls.filter(Boolean).map(element=>({element,parent:element.parentNode,next:element.nextSibling}));
        panel.querySelector('.room-list-controls').append(...positions.map(({element})=>element));
        return ()=>{
          roomNameObserver?.disconnect();
          for(const {element,parent,next} of positions.reverse())parent.insertBefore(element,next?.parentNode===parent?next:null);
        };
      }
    });
    if(list){measureRoomListNames(list.querySelector('[data-room-list-rows]'));revealRoomBuilding();}
  }
  function measureRoomListNames(rows){
    roomNameObserver?.disconnect();
    const labels=[...rows.querySelectorAll('.mobile-room-list-label')];
    if(!labels.length){rows.style.removeProperty('--room-list-name-width');return;}
    const update=()=>{
      if(roomLabelViewport!==innerWidth){roomLabelViewport=innerWidth;roomLabelWidths.clear();}
      const width=Math.max(...labels.map(label=>{
        const key=label.innerHTML;
        if(!roomLabelWidths.has(key))roomLabelWidths.set(key,label.getBoundingClientRect().width);
        return roomLabelWidths.get(key);
      }));
      const value=`${width}px`;
      if(rows.style.getPropertyValue('--room-list-name-width')!==value)rows.style.setProperty('--room-list-name-width',value);
    };
    update();
    if(document.fonts?.status==='loading')document.fonts.ready.then(()=>{
      if(rows.isConnected){roomLabelWidths.clear();measureRoomListNames(rows);}
    });
    if(globalThis.ResizeObserver){
      roomNameObserver=new ResizeObserver(update);
      roomNameObserver.observe(document.documentElement);
    }
  }
  function revealRoomBuilding(){
    const selected=smallPopup?.panel.querySelector('[data-room-building][aria-pressed=true]');
    if(!selected)return;
    const rail=selected.parentElement,button=selected.getBoundingClientRect(),bounds=rail.getBoundingClientRect();
    if(button.left<bounds.left)rail.scrollLeft+=button.left-bounds.left;
    else if(button.right>bounds.right)rail.scrollLeft+=button.right-bounds.right;
  }
  function updateRoomList(options){
    const panel=smallPopup?.panel,rows=panel?.querySelector('[data-room-list-rows]');
    if(!rows)return;
    const {html,title,building}=options();
    if(rows.dataset.rendered!==html){
      const template=document.createElement('template');template.innerHTML=html;
      if(!rows.firstElementChild?.hasAttribute('data-select-room')||!template.content.firstElementChild?.hasAttribute('data-select-room')){
        rows.replaceChildren(template.content);
      }else reconcileRoomNodes(rows,[...rows.children],[...template.content.children],row=>row.dataset.selectRoom,(row,next)=>{
        if(row.className!==next.className)row.className=next.className;
        if(row.getAttribute('aria-label')!==next.getAttribute('aria-label'))row.setAttribute('aria-label',next.getAttribute('aria-label'));
        if(row.firstElementChild.innerHTML!==next.firstElementChild.innerHTML)row.firstElementChild.replaceChildren(...next.firstElementChild.childNodes);
        const mini=row.lastElementChild,newMini=next.lastElementChild;
        const description=newMini.getAttribute('aria-label');
        if(mini.getAttribute('aria-label')!==description){
          mini.setAttribute('aria-label',description);
          for(let i=0;i<mini.children.length;i++){
            const value=newMini.children[i].className;
            if(mini.children[i].className!==value)mini.children[i].className=value;
          }
        }
        if(mini.dataset.miniNow!==newMini.dataset.miniNow)mini.dataset.miniNow=newMini.dataset.miniNow;
      });
      rows.dataset.rendered=html;
      for(const mini of rows.querySelectorAll('[data-mini-now]')){
        if(mini.style.getPropertyValue('--mini-now')!==mini.dataset.miniNow)mini.style.setProperty('--mini-now',mini.dataset.miniNow);
      }
      measureRoomListNames(rows);
    }
    const heading=panel.querySelector('h2');
    if(heading.textContent!==title)heading.textContent=title;
    const previous=panel.querySelector('[data-room-building][aria-pressed=true]')?.dataset.roomBuilding;
    if(previous!==building){
      for(const chip of panel.querySelectorAll('[data-room-building]'))
        chip.setAttribute('aria-pressed',String(chip.dataset.roomBuilding===building));
      revealRoomBuilding();
    }
  }
  function openDatePicker({date,min,max,trigger:newTrigger,onSelect}){
    openSmall(newTrigger,{name:'room-date-sheet',label:'选择日期',focus:'[data-close-schedule-popup]',
      markup:`<div class="tt-course-heading"><h2>选择日期</h2><button type="button" class="tt-course-close" data-close-schedule-popup aria-label="关闭日期选择"><span>×</span></button></div><div class="room-date-popup-fields"><label>日期<input type="date" data-room-picked-date value="${esc(date)}" min="${esc(min)}" max="${esc(max)}" required></label><button type="button" data-confirm-room-date>确认</button></div>`,
      select(target,panel,dismiss){
        if(!target.closest('[data-confirm-room-date]'))return;
        const input=panel.querySelector('[data-room-picked-date]');
        if(!input.reportValidity())return;
        const value=input.value;
        dismiss(()=>onSelect(value));
      }
    });
  }
  function openReminder({title,trigger:newTrigger,full=false}){
    begin('course',`<section class="tt-panel-sheet tt-course-sheet x-glass"><div class="tt-course-top"><div class="tt-course-heading"><h2 id="tt-reminder-title">${esc(title)}</h2><button type="button" class="tt-course-close" data-close-panel aria-label="关闭提醒设置"><span>×</span></button></div></div><div class="tt-course-body" tabindex="0" role="region" aria-label="${esc(title)}"></div></section>`,newTrigger,{initialDetent:full?2:0,bottom:true});
    host.setAttribute('aria-labelledby','tt-reminder-title');
    host.querySelector('[aria-label="关闭提醒设置"]').focus({preventScroll:true});
    return sheet.querySelector('.tt-course-body');
  }
  function setDetent(level,{fromHeight,fromOffset=0}={}){
    if(kind!=='course'||!host.open||desktopCourse)return;
    if(anchorEntry.length)settleAnchorEntry();
    const viewport=host.getBoundingClientRect().height;
    const before=fromHeight!==undefined?viewport*.9-fromHeight+fromOffset:new DOMMatrixReadOnly(getComputedStyle(sheet).transform).m42;
    stopDrag();cancelAnimations();detent=Math.max(0,Math.min(2,Number(level)));expanded=detent>0;
    sheet.dataset.detent=String(detent);sheet.classList.toggle('is-expanded',expanded);
    const handle=sheet.querySelector('[data-detail-handle]');
    handle.setAttribute('aria-expanded',String(expanded));handle.setAttribute('aria-label',detent===2?'收起详情':'展开详情');
    sheet.querySelector('.tt-course-body').tabIndex=0;
    const target=viewport*(.9-[.32,.5,.9][detent]);
    if(!reduced()){
      const resize=animate(sheet,[{transform:`translateY(${before}px)`},{transform:`translateY(${target}px)`}],320,{easing:EASE});
      resize.finished.then(()=>resize.cancel(),()=>{});
    }
  }
  function pointerDown(event){
    if(kind!=='course'||!host.open||desktopCourse||event.isPrimary===false||(event.pointerType!=='touch'&&event.button!==0))return;
    if(!event.target.closest('.tt-course-sheet'))return;
    if(event.target.closest('[data-close-panel]'))return;
    if(event.target.closest('input,select,summary,a'))return;
    if(anchorEntry.length)settleAnchorEntry();
    const body=event.target.closest('.tt-course-body');
    const viewport=host.getBoundingClientRect().height,offset=new DOMMatrixReadOnly(getComputedStyle(sheet).transform).m42;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,lastY:event.clientY,lastTime:event.timeStamp,velocity:0,dy:0,locked:false,level:detent,viewport,startHeight:viewport*.9-offset,body,scrolling:detent===2&&Boolean(body)};
  }
  function pointerMove(event){
    if(!drag||drag.id!==event.pointerId)return;
    if(drag.scrolling){
      const downward=event.clientY-drag.lastY;
      if(drag.body.scrollTop>0||downward<=0){
        drag.x=event.clientX;drag.y=event.clientY;drag.lastY=event.clientY;drag.lastTime=event.timeStamp;return;
      }
      drag.scrolling=false;
    }
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!drag.locked){
      if(Math.abs(dx)>Math.abs(dy)+8){drag=null;return;}
      if(Math.abs(dy)<=Math.abs(dx)+8)return;
      drag.locked=true;cancelAnimations();sheet.classList.add('is-dragging');if(!event.nativeTouch)sheet.setPointerCapture(event.pointerId);
    }
    if(event.cancelable!==false)event.preventDefault();
    const delta=event.timeStamp-drag.lastTime;
    if(delta>0)drag.velocity=.4*drag.velocity+.6*(event.clientY-drag.lastY)/delta;
    drag.lastY=event.clientY;drag.lastTime=event.timeStamp;drag.dy=dy;
    const viewport=drag.viewport,low=viewport*.32,high=viewport*.9;
    const requested=drag.startHeight-dy,offset=requested>high?-(requested-high)*.35:high-requested;
    const opacity=offset>viewport*.58?Math.max(0,requested/low):1;
    pendingSheetFrame={offset,opacity};
    if(sheetFrame===null)sheetFrame=requestAnimationFrame(flushSheetFrame);
  }
  function flushSheetFrame(){
    sheetFrame=null;if(!pendingSheetFrame||!sheet)return;
    const {offset,opacity}=pendingSheetFrame;pendingSheetFrame=null;
    const frame={transform:`translateY(${offset}px)`},frames=[frame,frame];
    if(!dragAnimation){dragAnimation=sheet.animate(frames,{duration:reduced()?0:1,fill:'both'});dragAnimation.pause();}
    else dragAnimation.effect.setKeyframes(frames);
    if(!scrimDragAnimation){scrimDragAnimation=scrim.animate([{opacity},{opacity}],{duration:reduced()?0:1,fill:'both'});scrimDragAnimation.pause();}
    else scrimDragAnimation.effect.setKeyframes([{opacity},{opacity}]);
  }
  function pointerEnd(event,cancelled){
    if(!drag||drag.id!==event.pointerId)return;
    const state=drag;
    if(!state.locked){drag=null;return;}
    const height=state.startHeight-state.dy;
    const velocity=event.timeStamp-state.lastTime>100?0:state.velocity;
    suppressClickUntil=performance.now()+200;
    if(cancelled){setDetent(state.level,{fromHeight:height});return;}
    const viewport=state.viewport;
    const level=mobileDetailSnap(state.level,state.dy,velocity,state.startHeight,viewport);
    if(level<0){closeAll({fromDrag:true});return;}
    setDetent(level,{fromHeight:height});
  }
  motion.addEventListener('change',()=>{if(motion.matches)for(const animation of animations)animation.finish();});
  desktop.addEventListener('change',()=>closeAll({immediate:true}));
  polishDesktop.addEventListener('change',()=>closeAll({immediate:true}));
  return {openWeeks,openInfo,openCourse,openCourseGroup,openRoom,openExam,openRoomList,updateRoomList,openReminder,openDatePicker,closeAll,updateDetailOrigin(next){if(anchored)trigger=next;}};
}
