const dayNames=['周一','周二','周三','周四','周五','周六','周日'];
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dayMs=86400000;
const dateValue=value=>Date.parse(`${value}T00:00:00Z`);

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

// Put overlapping lessons in one visible stack so neither can cover the other.
export function lessonGroups(courses){
  const groups=[];
  for(let weekday=1;weekday<=7;weekday++){
    const spans=[];
    for(const course of courses.filter(c=>c.weekday===weekday)){
      const periods=[...new Set(course.periods)].sort((a,b)=>a-b);
      for(let i=0;i<periods.length;i++){
        const start=periods[i];let end=start;
        while(periods[i+1]===end+1)end=periods[++i];
        spans.push({start,end,course});
      }
    }
    spans.sort((a,b)=>a.start-b.start||a.end-b.end);
    let current;
    for(const span of spans){
      if(!current||span.start>current.end){current={weekday,start:span.start,end:span.end,courses:[span.course]};groups.push(current);}
      else{current.end=Math.max(current.end,span.end);if(!current.courses.includes(span.course))current.courses.push(span.course);}
    }
  }
  return groups;
}

// Use the whole term, not the selected week, so colors survive week changes.
export function coursePalette(courses){
  const colors=new Map(),used=new Set();
  for(const name of [...new Set(courses.map(c=>String(c.name||'')))].sort()){
    let hash=0;for(const char of name)hash=(Math.imul(hash,31)+char.codePointAt(0))>>>0;
    let color=hash%8;
    if(used.size<8)while(used.has(color))color=(color+1)%8;
    used.add(color);colors.set(name,color);
  }
  return colors;
}

export function shortLocation(value){
  return String(value||'地点待定').replace(/^本部\s*/,'').replace(/(知行|思源)楼[-－\s]*/g,'$1 ').replace(/[-－]?智慧教室/g,'').trim();
}

function courseCard(course,index,palette,showDay=false){
  const flags=[course.adjusted?'<small class="tt-badge" title="有调课记录">调课</small>':'',course.tentative?'<small class="tt-badge">待筛选</small>':''].join('');
  const time=`${dayNames[course.weekday-1]||'星期未明确'} · ${course.periodText||'节次未明确'}`;
  return `<button type="button" class="tt-course tt-color-${palette.get(String(course.name||''))}${course.tentative?' tt-tentative':''}" data-course="${index}" aria-haspopup="dialog" aria-label="${esc(`${course.name}，${time}，${course.location||'地点待定'}，查看详情`)}"><strong>${esc(course.name)}</strong>${showDay?`<span class="tt-period">${esc(time)}</span>`:''}<span class="tt-location">${esc(shortLocation(course.location))}</span>${flags?`<span class="tt-flags">${flags}</span>`:''}</button>`;
}

export function courseDetailHtml(course){
  const rows=[['时间',`${dayNames[course.weekday-1]||'星期未明确'} · ${course.periodText||'节次未明确'}`],['地点',course.location||'地点未安排'],['教师',course.teacher||'教师未注明'],['周次',course.weekText||'周次未明确']];
  const flags=[course.adjusted?'有调课记录，请以学校最新安排为准。':'',course.tentative?'待筛选课程，请核对学校安排。':''].filter(Boolean);
  return `<div class="course-dialog-heading"><h2 id="course-detail-title">${esc(course.name)}</h2><button type="button" data-close-detail aria-label="关闭课程详情">关闭</button></div><dl>${rows.map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>${flags.map(flag=>`<p class="course-detail-note">${esc(flag)}</p>`).join('')}`;
}

export function timetableHtml(data,config,week){
  const dates=weekDates(config,week),{placed,unplaced}=weekCourses(data,week),palette=coursePalette(data.courses);
  const card=(course,showDay=false)=>courseCard(course,data.courses.indexOf(course),palette,showDay);
  const headers=dayNames.slice(0,5).map((name,i)=>`<div class="tt-heading tt-day-${i+1}${dates[i]===config.schoolDate?' tt-today':''}"><span>${name.slice(1)}</span><small>${dates[i].slice(5).replace('-','/')}</small></div>`).join('');
  const slots=Array.from({length:12},(_,i)=>`<div class="tt-time tt-start-${i+1}">${i+1}</div>${dayNames.slice(0,5).map((_,j)=>`<div aria-hidden="true" class="tt-slot tt-day-${j+1} tt-start-${i+1}"></div>`).join('')}`).join('');
  const lessons=lessonGroups(placed.filter(c=>c.weekday<=5)).map(g=>`<div class="tt-lessons tt-day-${g.weekday} tt-start-${g.start} tt-length-${g.end-g.start+1}"><span class="sr-only">${dayNames[g.weekday-1]}，第${g.start}至${g.end}节</span>${g.courses.length>1?'<small class="tt-conflict">时间重叠</small>':''}${g.courses.map(c=>card(c,g.courses.length>1)).join('')}</div>`).join('');
  const empty=!placed.length?`<p class="empty">${unplaced.length?'本周没有能准确放入格子的课程，请查看下方待核对安排。':'本周没有固定节次的课程。'}</p>`:'';
  const weekend=placed.filter(c=>c.weekday>5);
  const weekends=`<section class="tt-weekend"><h3>周末安排</h3>${weekend.length?`<div class="tt-weekend-days">${[6,7].map(day=>`<div><h4>${dayNames[day-1]} <span>${dates[day-1].slice(5).replace('-','/')}</span></h4>${weekend.filter(c=>c.weekday===day).sort((a,b)=>a.periods[0]-b.periods[0]).map(c=>card(c,true)).join('')||'<p class="tt-day-empty">暂无课程</p>'}</div>`).join('')}</div>`:'<p class="tt-day-empty">本周末没有固定节次的课程</p>'}</section>`;
  const unresolved=unplaced.length?`<section class="tt-extra"><h3>时间待核对</h3><p class="help">以下课程请按学校原文核对时间。</p><div class="tt-unplaced">${unplaced.map(c=>card(c,true)).join('')}</div></section>`:'';
  const extra=data.extraCourses.length?`<section class="tt-extra"><h3>学期其他安排</h3><p class="help">实践、实验及其他安排按学校原文列出，请留意各自周次。</p><ul>${data.extraCourses.map(c=>`<li><strong>${esc(c.kind)}</strong> · ${esc(c.text)}</li>`).join('')}</ul></section>`:'';
  return `${empty}<div class="tt-schedule" role="region" aria-label="第${week}周，周一至周五课程表"><div class="tt-grid"><div class="tt-corner">节次</div>${headers}${slots}${lessons}</div></div>${weekends}${unresolved}${extra}`;
}

export function createTimetable({api,onAuthRequired}){
  const $=id=>document.getElementById(id);
  let config,data,week=1,identity='',generation=0,controller,busy=false,stale=false,detail,detailTrigger;
  const stamp=value=>new Date(value).toLocaleString('zh-CN',{hour12:false});
  function controls(){
    $('timetable-refresh').disabled=busy||!config?.connected;
    $('timetable-refresh').textContent=busy?'读取中…':'刷新';
    $('week').disabled=!config;
    $('week-prev').disabled=!config||week<=1;
    $('week-next').disabled=!config||week>=termWeeks(config);
    $('week-current').disabled=!config;
    $('week').value=String(week);
  }
  function render(){
    controls();
    if(!config){$('timetable-results').innerHTML='<p class="empty">连接学校后，即可查看个人课程表。</p>';$('timetable-summary').textContent='';return;}
    const dates=weekDates(config,week);
    $('timetable-summary').textContent=`${data?.termLabel||'当前学期'} · ${dates[0].slice(5).replace('-','/')} — ${dates[6].slice(5).replace('-','/')}`;
    $('timetable-results').innerHTML=data?timetableHtml(data,config,week):'<p class="empty">尚未取得课程表。</p>';
    $('timetable-updated').textContent=data?`${stale?'上次读取':'读取时间'} ${stamp(data.checkedAt)}${stale?' · 尚未更新成功':''}`:'';
  }
  function cancel(){
    if(!busy)return;
    generation++;controller?.abort();busy=false;stale=Boolean(data);
    $('timetable-status').textContent='读取已停止';render();
  }
  function reset(){
    if(detail?.open)detail.close();
    if(detail)detail.innerHTML='';
    generation++;controller?.abort();busy=false;data=null;config=null;identity='';stale=false;
    $('timetable-status').textContent='';$('timetable-error').hidden=true;$('timetable-updated').textContent='';render();
  }
  function configure(value){
    const nextIdentity=`${value.account||''}|${value.defaults.xnm}|${value.defaults.xqm}`;
    const wasCurrent=!config||week===config.week;
    if(identity!==nextIdentity){reset();week=value.week;}else if(wasCurrent)week=value.week;
    identity=nextIdentity;config=value;week=Math.min(Math.max(1,week),termWeeks(value));
    $('week').replaceChildren(...Array.from({length:termWeeks(value)},(_,i)=>new Option(`第 ${i+1} 周`,String(i+1))));render();
  }
  function setConnected(connected){if(config)config={...config,connected};if(!connected){cancel();stale=Boolean(data);}render();}
  async function load(force=false){
    if(!config?.connected||busy||(!force&&data))return;
    const id=++generation;controller=new AbortController();busy=true;stale=Boolean(data);
    $('timetable-error').hidden=true;$('timetable-status').textContent='正在读取学校课程表…';render();
    try{
      const result=await api('/api/timetable',{},controller.signal,90000);
      if(id!==generation)return;
      if(result.complete!==true||!Array.isArray(result.courses)||!Array.isArray(result.extraCourses)||!Number.isFinite(Date.parse(result.checkedAt)))throw new Error('学校课程表未读取完整，请刷新重试');
      data=result;stale=false;$('timetable-status').textContent='课程表已更新';
    }catch(e){
      if(id!==generation)return;
      $('timetable-status').textContent='课程表未更新';$('timetable-error').textContent=e.message;$('timetable-error').hidden=false;
      if(['AUTH_REQUIRED','AUTH_EXPIRED'].includes(e.code))onAuthRequired();
    }finally{if(id===generation){busy=false;render();}}
  }
  function changeWeek(next){week=next;render();}
  $('timetable-results').addEventListener('click',event=>{
    const target=event.target.closest('[data-course]');
    if(!target||!data)return;
    const course=data.courses[Number(target.dataset.course)];
    if(!course)return;
    if(!detail){
      detail=document.createElement('dialog');detail.className='course-dialog';detail.setAttribute('aria-labelledby','course-detail-title');
      detail.addEventListener('click',event=>{if(event.target.closest('[data-close-detail]')||event.target===detail)detail.close();});
      detail.addEventListener('close',()=>{detail.innerHTML='';if(detailTrigger?.isConnected)detailTrigger.focus();});
      document.body.append(detail);
    }
    detailTrigger=target;detail.innerHTML=courseDetailHtml(course);detail.showModal();
  });
  $('week').addEventListener('change',()=>changeWeek(Number($('week').value)));
  $('week-prev').addEventListener('click',()=>changeWeek(week-1));
  $('week-next').addEventListener('click',()=>changeWeek(week+1));
  $('week-current').addEventListener('click',()=>changeWeek(config.week));
  $('timetable-refresh').addEventListener('click',()=>load(true));
  reset();
  return {configure,load,cancel,reset,setConnected,isBusy:()=>busy,completedAt:()=>data?.checkedAt};
}
