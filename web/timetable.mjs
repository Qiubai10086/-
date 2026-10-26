const dayNames=['周一','周二','周三','周四','周五','周六','周日'];
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dayMs=86400000;
const dateValue=value=>Date.parse(`${value}T00:00:00Z`);
const md=value=>value.slice(5).split('-').map(Number).join('/');
const gridRow=period=>period+1+(period>4?1:0)+(period>8?1:0);
// Only confirmed start times are shown; periods 11 and 12 have none.
const starts=['08:00','08:50','10:00','10:50','13:30','14:20','15:30','16:20','18:00','18:50'];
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
]);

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

export function shortLocation(value){
  return String(value||'地点待定').replace(/^本部\s*/,'').replace(/(知行|思源)楼[-－\s]*/g,'$1').replace(/[-－]?智慧教室/g,'').trim();
}

function courseCard(course,index,palette,classes=''){
  const name=shortCourseName(course.name),words=gridWords.get(name);
  const nameHtml=words?words.map(word=>`<span class="tt-word">${esc(word)}</span>`).join('<wbr>'):esc(name);
  const time=`${dayNames[course.weekday-1]||'星期未明确'} · ${course.periodText||'节次未明确'}`;
  const flags=[course.adjusted?'有调课记录':'',course.tentative?'待筛选课程':''].filter(Boolean).join('，');
  return `<button type="button" class="x-c tt-color-${palette.get(String(course.name||''))} ${classes}" data-course="${index}" aria-haspopup="dialog" aria-label="${esc(`${course.name}，${time}，${course.location||'地点待定'}${flags?'，'+flags:''}，查看详情`)}"><span class="n">${nameHtml}</span><span class="r">${esc(shortLocation(course.location))}</span></button>`;
}

export function courseDetailHtml(course){
  const rows=[['时间',`${dayNames[course.weekday-1]||'星期未明确'} · ${course.periodText||'节次未明确'}`],['地点',course.location||'地点未安排'],['教师',course.teacher||'教师未注明'],['周次',course.weekText||'周次未明确']];
  const flags=[course.adjusted?'有调课记录，请以学校最新安排为准。':'',course.tentative?'待筛选课程，请核对学校安排。':''].filter(Boolean);
  return `<div class="course-dialog-heading"><h2 id="course-detail-title">${esc(course.name)}</h2><button type="button" data-close-detail aria-label="关闭课程详情">关闭</button></div><dl>${rows.map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>${flags.map(flag=>`<p class="course-detail-note">${esc(flag)}</p>`).join('')}`;
}

export function timetableParts(data,config,week){
  const dates=weekDates(config,week),{placed,unplaced}=weekCourses(data,week),palette=coursePalette(data.courses);
  const weekdays=placed.filter(c=>c.weekday<=5);
  const headers=dayNames.slice(0,5).map((name,i)=>`<div class="x-dh tt-day-${i+1}${dates[i]===config.schoolDate?' today':''}"><b>${name.slice(1)}</b><small>${dates[i]===config.schoolDate?'今天':md(dates[i])}</small></div>`).join('');
  const slots=Array.from({length:12},(_,i)=>`<div class="x-p tt-start-${i+1}"><b>${i+1}</b>${starts[i]?`<small>${starts[i]}</small>`:''}</div>`).join('');
  const lessons=lessonGroups(weekdays).map(group=>{
    const size=gridRow(group.end)-gridRow(group.start)+1;
    return `<div class="tt-lessons tt-day-${group.weekday} tt-start-${group.start} tt-length-${size}">${group.spans.map(span=>courseCard(span.course,data.courses.indexOf(span.course),palette,`tt-offset-${gridRow(span.start)-gridRow(group.start)+1} tt-length-${gridRow(span.end)-gridRow(span.start)+1}`)).join('')}</div>`;
  }).join('');
  const noWeekdays=!weekdays.length;
  const empty=noWeekdays?`<div class="x-empty">${placed.length?'本周工作日没有课程安排':unplaced.length?'本周没有能准确放入格子的课程，请查看下方待核对安排。':'本周没有课程安排'}</div>`:'';
  const grid=`<div class="tt-schedule x-page" role="region" aria-label="第${week}周，周一至周五课程表"><div class="x-grid${noWeekdays?' x-grid-empty':''}"><div class="tt-corner"></div>${headers}${noWeekdays?'':`${slots}<div class="x-band tt-lunch">午休</div><div class="x-band tt-evening">晚间</div>${lessons}`}</div>${empty}</div>`;
  const weekend=placed.filter(c=>c.weekday>5).sort((a,b)=>a.weekday-b.weekday||a.periods[0]-b.periods[0]);
  const weekends=weekend.length?`<section class="x-glass x-card x-sec tt-weekend"><h3>周末安排</h3>${weekend.map(course=>`<button type="button" class="x-li x-wkd" data-course="${data.courses.indexOf(course)}" aria-haspopup="dialog">${esc(course.name)} · ${esc(course.periodText||'节次未明确')} · ${esc(shortLocation(course.location))}<small>${dayNames[course.weekday-1]} ${md(dates[course.weekday-1])}${dates[course.weekday-1]===config.schoolDate?' · 今天':''}</small></button>`).join('')}</section>`:'';
  const unplacedRows=unplaced.map(course=>`<button type="button" class="x-li x-wkd" data-course="${data.courses.indexOf(course)}" aria-haspopup="dialog">${esc(course.name)}<small>时间待核对 · ${esc([course.weekText,course.periodText,course.location].filter(Boolean).join(' · ')||'学校未明确时间')}</small></button>`).join('');
  const extraRows=data.extraCourses.map(course=>`<div class="x-li">${esc(course.kind)} · ${esc(course.text)}</div>`).join('');
  const extras=unplacedRows||extraRows?`<section class="x-glass x-card x-sec tt-extra"><h3>学期其他安排</h3>${unplacedRows}${extraRows}</section>`:'';
  return {grid,arrangements:weekends+extras};
}

export function timetableHtml(data,config,week){const parts=timetableParts(data,config,week);return parts.grid+parts.arrangements;}

export function createTimetable({api,onAuthRequired}){
  const $=id=>document.getElementById(id);
  let config,data,week=1,identity='',generation=0,controller,busy=false,stale=false,detail,detailTrigger;
  const stamp=value=>new Date(value).toLocaleString('zh-CN',{hour12:false});
  const shortStamp=value=>new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value));
  function controls(){
    $('timetable-refresh').disabled=busy||!config?.connected;
    $('timetable-refresh').innerHTML='<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/></svg>';
    $('timetable-refresh').setAttribute('aria-label',busy?'正在读取课程表':'刷新课程表');
    $('timetable-refresh').setAttribute('aria-busy',String(busy));
    $('timetable-results').setAttribute('aria-busy',String(busy));
    $('week').disabled=!config;
    $('week-prev').disabled=!config||week<=1;
    $('week-next').disabled=!config||week>=termWeeks(config);
    $('week-current').disabled=!config;
    $('week').value=String(week);
    $('week-label').textContent=config?`第 ${week} 周 ▾`:'教学周';
    $('week-range').textContent=config?`${md(weekDates(config,week)[0])}–${md(weekDates(config,week)[6])}`:'';
    $('week-progress').max=config?termWeeks(config):1;
    $('week-progress').value=config?week:0;
  }
  function render(){
    controls();
    if(!config){$('timetable-results').innerHTML='<div class="x-empty">连接学校后，即可查看个人课程表。</div>';$('timetable-arrangements').innerHTML='';$('timetable-summary').textContent='';return;}
    const term=(data?.termLabel||'当前学期').replace('学年',' ');
    $('timetable-summary').textContent=`${term}${data?` · ${stale?'旧结果 · ':''}${shortStamp(data.checkedAt)} 更新`:''}`;
    if(data){const parts=timetableParts(data,config,week);$('timetable-results').innerHTML=parts.grid;$('timetable-arrangements').innerHTML=parts.arrangements;}
    else{$('timetable-results').innerHTML=busy?'<div class="tt-skeleton" aria-hidden="true"><div class="skeleton-grid">'+'<div class="skeleton-block"></div>'.repeat(15)+'</div></div>':'<div class="x-empty">尚未取得课程表。</div>';$('timetable-arrangements').innerHTML='';}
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
  function openDetail(event){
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
  }
  $('timetable-results').addEventListener('click',openDetail);
  $('timetable-arrangements').addEventListener('click',openDetail);
  $('week').addEventListener('change',()=>changeWeek(Number($('week').value)));
  $('week-prev').addEventListener('click',()=>changeWeek(week-1));
  $('week-next').addEventListener('click',()=>changeWeek(week+1));
  $('week-current').addEventListener('click',()=>changeWeek(config.week));
  $('timetable-refresh').addEventListener('click',()=>load(true));
  reset();
  return {configure,load,cancel,reset,setConnected,isBusy:()=>busy,completedAt:()=>data?.checkedAt};
}
