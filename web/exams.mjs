import {mountGrades} from './grade-view.mjs';
import {currentGradeTerm,borderTerms,gradeCoverage,gradeRoster,gradeSnapshot,makeupWindow,matchMakeups,sameGradeCourse} from './grade-model.mjs';
import {validQueryResult} from './query-cache.mjs';
import {createTimetablePanels,sidebarTextHtml,locationHtml,cleanLocation,setRefreshButton} from './timetable.mjs';
import {createOdometer,odometerHtml} from './odometer.mjs';
import {cacheCopy} from './query-cache.mjs';
import {calendarExamRows,makeExamCalendar,downloadExamCalendar} from './exam-calendar.mjs';
const EXAM_DAY_MS=86400000;
const examDateValue=value=>{
  const ms=Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value?ms:null;
};
const examSchoolDate=value=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(value);

// Parse the school's date and HH:mm forms only. Preserve every source string;
// unfamiliar or incomplete times remain unpublished, rather than guessed.
export function examTimeParts(value){
  const raw=String(value??''),text=raw.normalize('NFKC');
  const match=text.match(/(?<!\d)(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?(?!\d)/);
  const candidate=match?`${match[1]}-${match[2].padStart(2,'0')}-${match[3].padStart(2,'0')}`:null;
  const date=candidate&&examDateValue(candidate)!==null?candidate:null;
  const tail=match?text.slice(match.index+match[0].length):text;
  const clocks=[...tail.matchAll(/(?<![\d:])(\d{1,2}):(\d{2})(?![\d:])/g)];
  let start=null,end=null;
  if(clocks.length>=1&&clocks.length<=2&&clocks.every(item=>Number(item[1])<24&&Number(item[2])<60)){
    const format=item=>`${item[1].padStart(2,'0')}:${item[2]}`;
    const between=clocks.length===2?tail.slice(clocks[0].index+clocks[0][0].length,clocks[1].index):null;
    const unfinished=clocks.length===1&&/^\s*[-–—~～至]/.test(tail.slice(clocks[0].index+clocks[0][0].length));
    if(!unfinished&&(between===null||/^\s*[-–—~～至]\s*$/.test(between))){
      start=format(clocks[0]);end=clocks[1]?format(clocks[1]):null;
      // Overnight exams need an explicit end date; do not invent one here.
      if(end&&end<start){start=null;end=null;}
    }
  }
  return {raw,date,start,end,dateKnown:date!==null,timeKnown:start!==null};
}

export function examChangeKey(exam){return JSON.stringify([String(exam.name??''),String(exam.kind??'')]);}

const examSemesterAnchor=config=>{
  const schoolMs=typeof config.schoolDate==='string'?examDateValue(config.schoolDate):null;
  return schoolMs!==null&&Number.isInteger(config.week)&&config.week>=1&&Number.isInteger(config.weekday)&&config.weekday>=1&&config.weekday<=7?schoolMs-((config.week-1)*7+config.weekday-1)*EXAM_DAY_MS:null;
};
export function examCurrentWeek(config={},now=new Date()){
  const anchor=examSemesterAnchor(config);
  return anchor===null?null:Math.floor((examDateValue(examSchoolDate(now))-anchor)/EXAM_DAY_MS/7)+1;
}

export function examSchedule(data,config={},now=new Date()){
  if(data.complete!==true||!Array.isArray(data.exams))throw new Error('考试信息尚未查询完整');
  const today=examSchoolDate(now),todayMs=examDateValue(today),nowMs=new Date(now).getTime();
  const anchor=examSemesterAnchor(config);
  return data.exams.map((exam,index)=>{
    const parts=examTimeParts(exam.time),dateMs=parts.date?examDateValue(parts.date):null;
    const days=dateMs===null?null:Math.round((dateMs-todayMs)/EXAM_DAY_MS);
    const endMs=parts.date&&parts.end?Date.parse(`${parts.date}T${parts.end}:00+08:00`):null;
    const past=parts.dateKnown&&parts.timeKnown&&(endMs!==null?endMs<=nowMs:days<0);
    const weekday=dateMs===null?null:(new Date(dateMs).getUTCDay()||7);
    const month=parts.date?.slice(0,7)??null;
    const monthLabel=month?`${month.slice(0,4)===today.slice(0,4)?'':month.slice(0,4)+'年'}${Number(month.slice(5))}月`:'时间待公布';
    const week=dateMs!==null&&anchor!==null?Math.floor((dateMs-anchor)/EXAM_DAY_MS/7)+1:null;
    const sortTime=parts.date?Date.parse(`${parts.date}T${parts.start||'23:59'}:00+08:00`):Infinity;
    return {...parts,exam,index,key:examChangeKey(exam),days,past,status:past?'past':'upcoming',weekday,weekdayLabel:weekday?`周${'一二三四五六日'[weekday-1]}`:'',dayOfMonth:parts.date?Number(parts.date.slice(8)):null,month,monthLabel,week,semesterWeek:week,countdown:parts.dateKnown&&parts.timeKnown&&!past?days:null,sortTime};
  }).sort((a,b)=>a.sortTime-b.sortTime||a.index-b.index);
}

export function filterExamRows(rows,mode='upcoming'){
  return mode==='all'?rows.slice():rows.filter(row=>mode==='past'?row.past:!row.past);
}

export function examMonthGroups(rows){
  const groups=new Map();
  for(const row of rows){
    const key=row.month||'pending';
    if(!groups.has(key))groups.set(key,{key,label:row.monthLabel,rows:[]});
    groups.get(key).rows.push(row);
  }
  return [...groups.values()];
}

// The school does not expose a stable row id. Compare a course/kind group as
// a multiset; if it changes, mark that group's remaining rows, without guessing
// which of several sessions was moved. The first fetch has no change badge.
export function changedExamKeys(previous,current){
  if(!previous)return new Set();
  const collect=data=>{
    const groups=new Map();
    for(const exam of data.exams){
      const key=examChangeKey(exam),values=groups.get(key)||[];
      values.push(JSON.stringify(['time','location','seat','note'].map(field=>String(exam[field]??''))));groups.set(key,values);
    }
    return new Map([...groups].map(([key,values])=>[key,JSON.stringify(values.sort())]));
  };
  const old=collect(previous),next=collect(current);
  return new Set([...next].filter(([key,value])=>old.get(key)!==value).map(([key])=>key));
}

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function nextExamRow(rows){
  const upcoming=filterExamRows(rows);
  return upcoming.find(row=>row.dateKnown&&row.days>=0)||upcoming[0];
}

const examDayLabel=row=>row.past?'已考':row.countdown===null?'待公布':row.countdown===0?'今天':row.countdown===1?'明天':`${row.countdown}天后`;
const examDayHtml=row=>row.countdown!==null&&row.countdown>1&&!row.past?`${odometerHtml(row.countdown,`exam-row:${row.key}:${row.index}`)}<span>天后</span>`:esc(examDayLabel(row));
const examClockLabel=row=>row.timeKnown?`${row.start}${row.end?'–'+row.end:''}`:'时间待公布';
export function examTermLabel(value){
  const match=String(value||'').match(/^(\d{4})[-–](\d{4})学年第([123])学期$/);
  return match?`${match[1]}–${match[2]} 第${'一二三'[Number(match[3])-1]}学期`:String(value||'当前学期');
}
export function examDistributionHtml(rows,week,selectedWeek=null){
  const counts=Array.from({length:20},(_,i)=>rows.filter(row=>row.semesterWeek===i+1).length);
  return `<ol class="exam-week-track">${counts.map((count,i)=>{
    const number=i+1,label=`第${number}周，${count}场考试`;
    return `<li><button type="button" class="exam-week-button" data-exam-week="${number}"${number===week?' aria-current="true"':''} aria-pressed="${number===selectedWeek}" aria-label="${label}" title="${label}"><span class="exam-week${number<week?' is-past':''}${count?' has-exam':''}" aria-hidden="true"></span></button></li>`;
  }).join('')}</ol><div class="exam-week-ticks" aria-hidden="true">${[1,5,10,15,20].map(n=>`<span class="exam-tick-${n}">${n}</span>`).join('')}</div>`;
}

export function examWeekCardHtml(rows,config,week,currentWeek){
  const anchor=examSemesterAnchor(config);
  let heading=`第 ${week} 周`;
  if(anchor!==null){
    const first=new Date(anchor+(week-1)*7*EXAM_DAY_MS),last=new Date(first.getTime()+6*EXAM_DAY_MS);
    const month=first.getUTCMonth()+1,lastMonth=last.getUTCMonth()+1;
    heading+=`${week===currentWeek?' · 本周':''} · ${month}月${first.getUTCDate()}日–${month===lastMonth?'':lastMonth+'月'}${last.getUTCDate()}日`;
  }
  const title=`<h4>${heading}</h4>`;
  if(!rows)return title+'<p>尚未取得考试安排</p>';
  const exams=rows.filter(row=>row.semesterWeek===week);
  if(!exams.length)return title+'<p>这周没有考试</p>';
  const items=exams.map(row=>{
    const time=esc(`${row.weekdayLabel} ${examClockLabel(row)}`);
    const location=locationHtml(cleanLocation(row.exam.location,'地点待公布'),{short:false});
    const status=row.past?'<small class="exam-week-past">已考</small>':'';
    return `<li><button type="button" class="exam-week-detail" data-exam-detail="${row.index}"><span><strong>${esc(row.exam.name)}</strong><small>${time} · ${location}</small></span>${status}</button></li>`;
  }).join('');
  return `${title}<ul class="exam-week-list">${items}</ul>`;
}
// The week track is the phone's explicit horizontal scroll region. Do not
// scroll the document or the month list when centering its current marker.
export function centerExamWeek(container){
  const current=container?.querySelector?.('[aria-current="true"]');
  if(!current||!container.clientWidth)return false;
  const frame=container.getBoundingClientRect(),cell=current.getBoundingClientRect();
  container.scrollLeft=Math.max(0,Math.min(container.scrollWidth-container.clientWidth,container.scrollLeft+cell.left-frame.left+(cell.width-container.clientWidth)/2));
  return true;
}
export function examNextHtml(row,changes=new Set()){
  if(!row)return '<div class="x-glass x-card exam-next-card exam-next-empty"><p>暂时没有考试安排，教务发布后可刷新查看</p></div>';
  const countdown=row.countdown===null?'<span class="exam-countdown-pending">待公布</span>':`<b>${odometerHtml(row.countdown,`exam-next:${row.key}:${row.index}`)}</b><small>${row.countdown===0?'今天':row.countdown===1?'明天':'天后'}</small>`;
  return `<button type="button" class="x-glass x-card exam-next-card" data-exam-detail="${row.index}" aria-label="下一场，${esc(row.exam.name)}，${esc(examDayLabel(row))}，查看考试详情"><span class="exam-next-copy"><span class="exam-next-label">下一场${changes.has(row.key)?'<span class="tt-course-tag exam-change">有更新</span>':''}</span><strong>${esc(row.exam.name)}</strong><span>${esc(row.date?`${row.date} ${row.weekdayLabel} ${examClockLabel(row)}`:'时间待公布')}</span><span>${locationHtml(cleanLocation(row.exam.location,'地点待公布'),{short:false})}</span></span><span class="exam-countdown">${countdown}</span></button>`;
}
export function examMonthListHtml(rows,{mode='upcoming',nextIndex,changes=new Set()}={}){
  const filtered=filterExamRows(rows,mode);
  if(!filtered.length)return `<p class="exam-list-empty">${mode==='past'?'暂时没有已考记录':mode==='all'?'暂时没有考试记录':'暂时没有未考记录'}</p>`;
  return examMonthGroups(filtered).map(group=>`<section class="exam-month"><h3>${esc(group.label)}</h3><div class="exam-month-rows">${group.rows.map(row=>`<div class="exam-row${row.past?' is-past':''}"><div class="exam-date"><b>${row.dayOfMonth??'—'}</b><small>${esc(row.weekdayLabel||'待公布')}</small></div><button type="button" class="x-glass exam-row-card${row.index===nextIndex?' is-next':''}" data-exam-detail="${row.index}" aria-label="${esc(`${row.exam.name}，${row.exam.time||'时间待公布'}，${cleanLocation(row.exam.location,'地点待公布')}，${examDayLabel(row)}，查看考试详情`)}"><span class="exam-row-copy"><span class="exam-row-title"><strong>${esc(row.exam.name)}</strong>${changes.has(row.key)&&!row.past?'<span class="tt-course-tag exam-change">有更新</span>':''}</span><small>${esc(examClockLabel(row))} · ${locationHtml(cleanLocation(row.exam.location,'地点待公布'),{short:false})}</small></span><span class="exam-row-remaining">${examDayHtml(row)}</span></button></div>`).join('')}</div></section>`).join('');
}

export function examsHtml(data){
  if(data.complete!==true||!Array.isArray(data.exams))throw new Error('考试信息尚未查询完整');
  if(!data.exams.length)return '<div class="empty exam-empty"><h3>学校暂未公布考试安排</h3><p>当前学期没有查到记录。之后可刷新查看，以学校通知为准。</p></div>';
  return `<ol class="exam-list">${data.exams.map((exam,i)=>`<li class="exam-card"><div class="exam-card-top"><span class="exam-number" aria-hidden="true">${String(i+1).padStart(2,'0')}</span><div><p class="exam-kind">${esc(exam.kind||'考试安排')}</p><h3>${esc(exam.name)}</h3></div></div><dl><div><dt>时间</dt><dd>${esc(exam.time||'学校尚未公布')}</dd></div><div><dt>地点</dt><dd>${locationHtml(cleanLocation(exam.location,'学校尚未公布'),{short:false})}</dd></div>${cleanLocation(exam.seat,'')?`<div><dt>座位</dt><dd>${esc(cleanLocation(exam.seat,''))}</dd></div>`:''}</dl>${exam.note?`<p class="exam-note">${esc(exam.note)}</p>`:''}</li>`).join('')}</ol>`;
}

export function createExams({api,onAuthRequired,cache,onQuerySuccess,onQueryError,onManualRefresh,calendar=false,gradesEnabled=false}){
  const $=id=>document.getElementById(id);
  let config,data,identity='',generation=0,controller,busy=false,stale=false,mode='upcoming',rows=[],changes=new Set(),panels,listMotion,detailIndex,renderedDay='',loadedAt=0,weekCentered=false;
  let selectedWeek=null,currentWeek=null;
  let grades,makeups,gradeAbort,gradeView,gradeSignature='',gradeFailed=false;
  const gradePreview=!gradesEnabled||globalThis.__chazhiGradePreview===true;
  const courseKey=(a,b)=>sameGradeCourse(a,b)&&a.time===b.time&&a.location===b.location;
  function gradeReset(){
    gradeAbort?.abort();gradeAbort=null;gradeView?.();gradeView=null;grades=null;makeups=null;
    gradeSignature='';gradeFailed=false;
  }
  function renderGrades(){
    if(gradePreview||!config?.account)return;
    const current=currentGradeTerm(config);
    if(!current)return;
    const history=grades?.terms??[],window=makeupWindow(config);
    const stored=history.find(t=>t.year===current.year&&t.term===current.term);
    const following=borderTerms(config,'previous')?.[0];
    const previous=history.find(t=>t.year===following?.year&&t.term===following?.term);
    const hasMakeups=Boolean(window&&makeups?.window===window.terms[1].key&&makeups.exams.length);
    const finished=!hasMakeups&&rows.length>0&&rows.every(row=>row.past);
    const selectedTerm=window?.direction==='next'&&hasMakeups?window.terms[1]:current;
    const previousRecord=window?.direction==='next'&&hasMakeups?stored:previous;
    const timetable=cache?.get(config,'timetable');
    const currentRecord={
      ...selectedTerm,
      rows:selectedTerm.key===current.key?gradeRoster(stored,timetable,data?.exams):[],
    };
    const gradeTerms=[currentRecord];
    if(previousRecord)gradeTerms.push(previousRecord);
    else if(hasMakeups)gradeTerms.push({...window.terms[0],rows:[]});
    const otherTerms=history.filter(row=>!gradeTerms.some(t=>t.year===row.year&&t.term===row.term));
    otherTerms.sort((a,b)=>Number(b.year)-Number(a.year)||Number(b.term)-Number(a.term));
    gradeTerms.push(...otherTerms);
    const state={
      key:hasMakeups?'makeup':finished?'finished':'regular',isFinished:finished,hasMakeups,gradeTerms,
      makeupIndexes:new Set(rows.filter(row=>row.exam.makeup).map(row=>row.index)),
      gradeProgress:stored?gradeCoverage(stored,timetable):null,latestGradeEntry:stored?.latestEntry,
      makeupCheckedAt:makeups?.firstSeenAt||makeups?.checkedAt,updatedAt:grades?.checkedAt,loadFailed:gradeFailed,showReminders:!calendar,
    };
    const signature=JSON.stringify({...state,makeupIndexes:[...state.makeupIndexes]});
    if(signature===gradeSignature)return;
    gradeView?.();gradeSignature=signature;gradeView=mountGrades(state);
  }
  async function loadGrades(force=false){
    if(gradePreview||!config?.connected||!config.account||$('exams-panel').hidden||gradeAbort)return;
    const now=Date.now(),window=makeupWindow(config,now);
    const refreshGrades=force||!grades||now-Date.parse(grades.checkedAt)>=3600000;
    const refreshMakeups=window&&(force||makeups?.window!==window.terms[1].key||now-Date.parse(makeups.checkedAt)>=86400000);
    if(!refreshGrades&&!refreshMakeups)return;
    const expected=config,request=new AbortController();
    gradeAbort=request;let makeupChanged=false;
    try{
      if(refreshGrades){
        try{
          const fresh=await api('/api/grades',{},request.signal,90000);
          if(request.signal.aborted)return;
          if(!validQueryResult('grades',fresh))throw new Error('学校未返回完整成绩');
          grades=gradeSnapshot(fresh,grades);cache?.put(expected,'grades',grades);gradeFailed=false;
        }catch{
          if(!request.signal.aborted)gradeFailed=true;
          return;
        }
      }
      if(refreshMakeups){
        const old=window.terms[0];
        const failures=grades?.terms.find(t=>t.year===old.year&&t.term===old.term)?.rows.filter(row=>row.failed)??[];
        if(failures.length){
          const incoming=await api('/api/makeup-exams',{direction:window.direction},request.signal,120000);
          if(request.signal.aborted)return;
          const exams=matchMakeups(incoming,window,failures);
          makeups={complete:true,exams,checkedAt:incoming.checkedAt,window:window.terms[1].key,
            firstSeenAt:exams.length&&makeups?.window===window.terms[1].key&&makeups.exams.length?makeups.firstSeenAt:incoming.checkedAt};
          cache?.put(expected,'makeups',makeups);makeupChanged=true;
        }
      }
    }catch(error){
      if(!request.signal.aborted&&['AUTH_REQUIRED','AUTH_EXPIRED'].includes(error.code))onAuthRequired();
    }finally{
      if(gradeAbort===request){gradeAbort=null;if(makeupChanged)render();else renderGrades();}
    }
  }
  const odometer=createOdometer();
  const mountNumbers=(container,animate=true)=>odometer.mount(container,{active:!$('exams-panel').hidden,animate});
  const desktop=globalThis.matchMedia?.('(min-width:900px)');
  const reminder=calendar?document.querySelector('.exam-reminder'):null;
  if(reminder){
    reminder.dataset.calendarCard='';
    reminder.dataset.calendarEmpty='';
    const legacy=document.createElement('div');
    legacy.className='exam-reminder-layout';
    legacy.setAttribute('aria-hidden','true');
    legacy.append(...reminder.children);
    const copy=document.createElement('div');
    copy.className='exam-calendar-copy';
    copy.innerHTML='<h3><span class="tt-course-dot" aria-hidden="true"></span>考试提醒</h3><div><p>加到手机日历，考前一天和开考前 1 小时会响铃。</p><p><small>安卓 App 可以自动提醒，时间也能自己调。</small></p></div><button type="button" class="x-chip exam-calendar-button">加到日历</button>';
    copy.querySelector('button').addEventListener('click',()=>{
      if(!data)return;
      const now=new Date(),term=`${config?.defaults?.xnm||''}|${config?.defaults?.xqm||''}`;
      const freshRows=examSchedule(data,config,now);
      const file=makeExamCalendar(freshRows,{term,now});
      if(file)downloadExamCalendar(file);
      else reminder.dataset.calendarEmpty='';
    });
    reminder.append(legacy,copy);
  }
  // Sample the marker only at the sticky boundary, not on every scroll frame.
  // The sticky shell itself owns the backdrop so child contexts cannot isolate it.
  let stickyObserver;
  function observeFilter(){
    if(typeof IntersectionObserver!=='function')return;
    stickyObserver?.disconnect();
    const marker=$('exam-sticky-marker'),shell=marker.parentElement;
    shell.classList.remove('is-not-stuck');
    if(desktop.matches)return;
    const top=parseFloat(getComputedStyle(shell).top)||0;
    stickyObserver=new IntersectionObserver(([entry])=>shell.classList.toggle('is-not-stuck',entry.isIntersecting),{rootMargin:`-${top}px 0px 0px 0px`,threshold:0});
    stickyObserver.observe(marker);
  }
  observeFilter();
  globalThis.addEventListener?.('resize',observeFilter);
  desktop?.addEventListener('change',()=>render());
  const motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const reduced=()=>motion?.matches;
  motion?.addEventListener('change',event=>{if(event.matches)listMotion?.cancel();});
  function renderList(animate=false){
    const next=nextExamRow(rows);listMotion?.cancel();
    $('exam-months').innerHTML=data?examMonthListHtml(rows,{mode,nextIndex:next?.index,changes}):'';
    mountNumbers($('exam-months'),!animate);
    for(const button of document.querySelectorAll('[data-exam-filter]'))button.setAttribute('aria-pressed',String(button.dataset.examFilter===mode));
    if(animate&&!reduced()&&$('exam-months').animate){
      listMotion=$('exam-months').animate([{opacity:0},{opacity:1}],{duration:140,easing:'cubic-bezier(.32,.72,0,1)'});
      listMotion.finished.catch(()=>{});
    }
  }
  function render(){
    $('exams-refresh').disabled=busy||!config?.connected;
    if(desktop?.matches){
      $('exams-refresh').classList.remove('x-ico','refresh-button');
      $('exams-refresh').textContent=busy?'读取中…':'刷新';
      $('exams-refresh').removeAttribute('aria-busy');$('exams-refresh').removeAttribute('aria-label');
    }else{
      $('exams-refresh').classList.add('x-ico','refresh-button');
      setRefreshButton($('exams-refresh'),'考试',busy,config?.connected);
    }
    $('exams-summary').textContent=data?.termLabel||'当前学期';
    $('exams-results').innerHTML=data?examsHtml(data):`<p class="empty">${config?.connected?'点击刷新，查看学校公布的考试安排。':'连接学校后查看考试安排。'}</p>`;
    const updateText=data?(stale?`${cacheCopy(data.checkedAt,{refreshing:busy||(!config.connected&&!config.cacheOnly),old:!$('exams-error').hidden})}${!$('exams-error').hidden?' · 尚未更新成功':''}`:`更新于 ${new Date(data.checkedAt).toLocaleString('zh-CN',{hour12:false})}`):'';
    if(globalThis.matchMedia?.('(min-width:900px)').matches)$('exams-updated').innerHTML=sidebarTextHtml(updateText);else $('exams-updated').textContent=updateText;
    const now=new Date();renderedDay=examSchoolDate(now);
    const makeupKey=makeupWindow(config,now.getTime())?.terms[1].key;
    const pendingMakeups=makeupKey&&makeups?.window===makeupKey?makeups.exams:[];
    const displayed=data?{...data,exams:[
      ...data.exams.map(exam=>pendingMakeups.some(item=>courseKey(exam,item))?{...exam,makeup:true}:exam),
      ...pendingMakeups.filter(exam=>!data.exams.some(item=>courseKey(exam,item))),
    ]}:null;
    rows=displayed?examSchedule(displayed,config,now):[];
    reminder?.toggleAttribute('data-calendar-empty',!calendarExamRows(rows).length);
    currentWeek=examCurrentWeek(config||{},now);
    $('exam-desktop-subtitle').textContent=data?`${examTermLabel(data.termLabel)} · ${filterExamRows(rows).length} 场未考`:'正在读取考试安排';
    $('exam-current-week').textContent=currentWeek&&currentWeek>0?`现在第 ${currentWeek} 周`:'';
    $('exam-distribution').innerHTML=examDistributionHtml(rows,currentWeek,selectedWeek);
    renderWeekCard();
    $('exam-next').innerHTML=data?examNextHtml(nextExamRow(rows),changes):`<div class="x-glass x-card exam-next-card exam-next-empty"><p>${busy?'正在读取学校考试安排…':config?.connected?'尚未取得完整考试安排。':'连接学校后查看考试安排。'}</p></div>`;
    mountNumbers($('exam-next'));
    renderList();
    centerMobileWeek();
    renderGrades();
  }
  function renderWeekCard(){
    $('exam-week-hint').hidden=selectedWeek!==null;
    const card=$('exam-week-card');
    const html=selectedWeek===null?'':examWeekCardHtml(data?rows:null,config||{},selectedWeek,currentWeek);
    if(card.innerHTML!==html)card.innerHTML=html;
  }
  function selectWeek(week){
    if(week===selectedWeek)return;
    const track=$('exam-distribution');
    track.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
    selectedWeek=week;
    if(week!==null)track.querySelector(`[data-exam-week="${week}"]`)?.setAttribute('aria-pressed','true');
    renderWeekCard();
  }
  function centerMobileWeek(){
    if(weekCentered||desktop?.matches||$('exams-panel').hidden)return;
    weekCentered=centerExamWeek($('exam-distribution'));
  }
  function refreshLocal(replay=false){
    if($('exams-panel').hidden)return;
    if(replay)odometer.reset();
    centerMobileWeek();
    mountNumbers($('exam-next'));mountNumbers($('exam-months'),replay);
    renderGrades();
    if(replay)loadGrades();
  }
  function cancel({query=true}={}){selectWeek(null);odometer.settle();panels?.closeAll({immediate:true});listMotion?.cancel();if(!query||!busy)return;generation++;controller?.abort();busy=false;stale=Boolean(data);$('exams-status').textContent='读取已停止';render();}
  function reset(){gradeReset();odometer.reset();panels?.closeAll({immediate:true});listMotion?.cancel();generation++;controller?.abort();config=null;data=null;identity='';busy=false;stale=false;mode='upcoming';changes=new Set();rows=[];loadedAt=0;weekCentered=false;selectedWeek=null;$('exams-status').textContent='';$('exams-error').hidden=true;render();}
  function configure(value){const next=`${value.account||''}|${value.defaults.xnm}|${value.defaults.xqm}`;if(identity!==next)reset();identity=next;config=value;if(!data){data=cache?.get(value,'exams')||null;stale=Boolean(data);}grades??=cache?.get(value,'grades');makeups??=cache?.get(value,'makeups');render();}
  function setConnected(connected){if(config)config={...config,connected};if(!connected){cancel();gradeAbort?.abort();gradeAbort=null;stale=Boolean(data);}render();}
  async function load(force=false){
    if(!config?.connected||busy||(!force&&data&&Date.now()-loadedAt<60000))return {skipped:true};
    const id=++generation;controller=new AbortController();busy=true;stale=Boolean(data);
    $('exams-error').hidden=true;$('exams-status').textContent='正在读取学校考试安排…';render();
    try{
      const result=await api('/api/exams',{},controller.signal,90000);
      if(id!==generation)return;
      if(result.complete!==true||!Array.isArray(result.exams))throw new Error('学校考试信息未返回完整，请刷新重试');
      changes=changedExamKeys(data,result);data=result;loadedAt=Date.now();stale=false;cache?.put(config,'exams',result);onQuerySuccess?.('exams',result.checkedAt);$('exams-status').textContent=`已读取 ${result.exams.length} 项安排`;
      return {ok:true};
    }catch(e){
      if(id!==generation)return;
      $('exams-error').textContent=e.message;$('exams-error').hidden=false;$('exams-status').textContent='考试信息未更新';
      onQueryError?.(e);
      if(['AUTH_REQUIRED','AUTH_EXPIRED'].includes(e.code))onAuthRequired();
      return {error:e};
    }finally{if(id===generation){busy=false;render();}}
  }
  function openDetail(event){
    const target=event.target.closest('[data-exam-detail]');if(!target)return;
    const index=Number(target.dataset.examDetail),row=rows.find(item=>item.index===index);if(!row)return;detailIndex=index;
    panels??=createTimetablePanels({focusFallback:()=>$('exam-desktop').querySelector(`[data-exam-detail="${detailIndex}"]`)||$('tab-exams')});
    panels.openExam({exam:row.exam,date:row.date,weekday:row.weekdayLabel,clock:row.timeKnown?`${row.start}${row.end?'–'+row.end:''}`:'',week:row.semesterWeek,label:examDayLabel(row),changed:changes.has(row.key),trigger:target});
  }
  for(const button of document.querySelectorAll('[data-exam-filter]'))button.addEventListener('click',()=>{mode=button.dataset.examFilter;panels?.closeAll({immediate:true});renderList(true);});
  $('exam-next').addEventListener('click',openDetail);$('exam-months').addEventListener('click',openDetail);
  $('exam-week-card').addEventListener('click',openDetail);
  $('exam-distribution').addEventListener('click',event=>{
    const button=event.target.closest('[data-exam-week]');
    if(!button)return;
    const week=Number(button.dataset.examWeek);
    selectWeek(selectedWeek===week?null:week);
  });
  document.addEventListener('click',event=>{
    if(selectedWeek===null||$('exam-week-card').contains(event.target)||event.target.closest('[data-exam-week]'))return;
    if(!event.composedPath().some(node=>node.matches?.('.tt-panel-host')))selectWeek(null);
  });
  $('exam-distribution-section').addEventListener('keydown',event=>{
    if(event.key!=='Escape'||selectedWeek===null)return;
    $('exam-distribution').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    selectWeek(null);
  });
  $('exams-refresh').addEventListener('click',()=>{onManualRefresh?.();load(true);loadGrades(true);});
  setInterval(()=>{
    if(!config?.connected||!data||document.hidden||$('exams-panel').hidden)return;
    const fresh=examSchedule(data,config);
    if(examSchoolDate(new Date())!==renderedDay||fresh.some((row,i)=>row.days!==rows[i]?.days||row.past!==rows[i]?.past))render();
  },60000);
  reset();
  function adoptCache(){
    const next=config&&cache?.get(config,'exams');
    let changed=false;
    if(!busy&&next&&(!data||Date.parse(next.checkedAt)>Date.parse(data.checkedAt))){data=next;stale=true;changed=true;}
    const scores=config&&cache?.get(config,'grades'),resits=config&&cache?.get(config,'makeups');
    if(scores&&(!grades||Date.parse(scores.checkedAt)>Date.parse(grades.checkedAt))){grades=scores;changed=true;}
    if(resits&&(!makeups||Date.parse(resits.checkedAt)>Date.parse(makeups.checkedAt))){makeups=resits;changed=true;}
    if(changed)render();
  }
  return {configure,reset,cancel,setConnected,load,refreshLocal,loadGrades,adoptCache,refreshGradeRoster:renderGrades,isBusy:()=>busy,completedAt:()=>data?.checkedAt};
}
