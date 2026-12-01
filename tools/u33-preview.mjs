import {createTimetablePanels} from './timetable.mjs';

const states=['regular','finished','all','makeup','reminder'];
const updatedAt='2027-01-14T18:40:00+08:00';
const makeupCheckedAt='2027-02-21T10:00:00+08:00';
const makeupTermStart='2027-03-01T00:00:00+08:00';
const current={
  label:'2026–2027 学年第一学期',
  rows:[
    {name:'运输组织基础', code:'U33-01', type:'必修', credits:3, score:'56', fresh:true},
    {name:'工程测量', type:'必修', credits:2, score:'不及格'},
    {name:'工程制图与计算机辅助设计', type:'必修', credits:2.5, score:'良好', fresh:true},
    {name:'概率论与数理统计', type:'必修', credits:3, score:'86'},
    {name:'城市交通导论', type:'选修', credits:1.5, score:'82'},
    {name:'大学体育', type:'必修', credits:1, score:'通过'},
    {name:'交通设计实践', type:'必修', credits:2, score:null},
    {name:'现代物流概论', type:'选修', credits:2, score:null},
  ],
};
const previous={
  label:'2025–2026 学年第二学期',
  rows:[
    {name:'应用数学', type:'必修', credits:3, score:'89'},
    {name:'机械基础实训', type:'必修', credits:2, score:'优秀'},
    {name:'沟通与写作', type:'选修', credits:2, score:'合格'},
  ],
};
const esc=value=>String(value??'').replace(/[&<>"']/g,key=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[key]));
// All preview timestamps are ISO 8601 values with the school's +08:00 offset.
const timestamp=iso=>`<time datetime="${iso}">${iso.slice(0,16).replace('T',' ')}</time>`;
const numberScore=score=>/^\d+(?:\.\d+)?$/.test(score)?Number(score):null;
export function isU33Failed(row){
  const score=String(row.score??'').trim(),number=numberScore(score);
  return score==='不及格'||(number!==null&&number<60);
}
const gradeEarnsCredit=row=>{
  const score=String(row.score??'').trim(),number=numberScore(score);
  return number!==null?number>=60:['优','良','中','优秀','良好','中等','及格','合格','通过'].includes(score);
};
const stats=rows=>({
  issued:rows.filter(row=>row.score!==null).length,
  failed:rows.filter(isU33Failed).length,
  credits:rows.reduce((total,row)=>total+(gradeEarnsCredit(row)?row.credits:0),0),
  fresh:rows.filter(row=>row.fresh).length,
});
const compare=(a,b)=>Number(isU33Failed(b))-Number(isU33Failed(a))||Number(Boolean(b.fresh))-Number(Boolean(a.fresh))||Number(a.score===null)-Number(b.score===null);
const sorted=rows=>rows.slice().sort(compare);
const rowsHtml=rows=>`<ul class="u33-grade-rows">${rows.map(row=>`<li><div><strong>${esc(row.name)}</strong><small>${esc(row.type)} · ${row.credits} 学分</small></div><span class="u33-grade-mark${isU33Failed(row)?' is-failed':''}${row.score===null?' is-pending':''}">${row.fresh?'<i>新</i>':''}<b>${esc(row.score??'未出分')}</b></span></li>`).join('')}</ul>`;

const normalizeCourse=value=>String(value??'').normalize('NFKC').replace(/\s+/gu,'').toUpperCase();
function sameCourse(exam,grade){
  const examCode=normalizeCourse(exam.code),gradeCode=normalizeCourse(grade.code);
  if(examCode&&gradeCode)return examCode===gradeCode;
  const name=normalizeCourse(exam.name);
  return name!==''&&name===normalizeCourse(grade.name);
}
export function matchU33Exams(currentTerm,previousTerm,grades,termStart){
  const failed=grades.filter(isU33Failed);
  const opening=Date.parse(termStart),window=14*24*60*60*1000;
  const foundAroundOpening=exam=>{
    const seen=Date.parse(exam.seenAt);
    return Math.abs(seen-opening)<=window&&Date.parse(exam.start)>=seen;
  };
  const byOccurrence=new Map();
  for(const exam of [...currentTerm,...previousTerm.filter(foundAroundOpening)]){
    const key=JSON.stringify([normalizeCourse(exam.name),exam.start,exam.end,exam.location]);
    if(!byOccurrence.has(key))byOccurrence.set(key,{
      ...exam,makeup:foundAroundOpening(exam)&&failed.some(grade=>sameCourse(exam,grade)),
    });
  }
  return [...byOccurrence.values()];
}

export function prepareU33(samples,key){
  if(!states.includes(key))return null;
  const isFinished=key==='finished'||key==='all';
  const hasMakeups=key==='makeup';
  const data=samples['/api/exams'];
  let makeupIndexes=new Set();
  if(isFinished){
    data.exams=data.exams.filter(exam=>/^\d{4}-\d{2}-\d{2}/.test(exam.time));
    data.checkedAt=updatedAt;
  }
  if(hasMakeups){
    const previousTermExams=[
      {name:'运输组织基础',code:'U33-01',start:'2027-03-03T09:00:00+08:00',end:'2027-03-03T10:30:00+08:00',location:'示例楼 A203',seenAt:makeupCheckedAt},
      {name:'运输组织基础',code:'U33-01',start:'2027-01-04T09:00:00+08:00',end:'2027-01-04T10:30:00+08:00',location:'示例楼 A203',seenAt:'2026-12-20T10:00:00+08:00'},
    ];
    const currentTermExams=[
      {name:'工程测量',start:'2027-03-05T14:00:00+08:00',end:'2027-03-05T15:30:00+08:00',location:'示例楼 C402',seenAt:makeupCheckedAt},
      {name:'应用统计',start:'2027-03-08T14:00:00+08:00',end:'2027-03-08T15:30:00+08:00',location:'示例楼 A302',seenAt:makeupCheckedAt},
    ];
    const exams=matchU33Exams(currentTermExams,previousTermExams,current.rows,makeupTermStart);
    makeupIndexes=new Set(exams.flatMap((exam,index)=>exam.makeup?[index]:[]));
    // The original exam list accepts a school display string rather than ISO timestamps.
    data.exams=exams.map(exam=>({...exam,
      time:`${exam.start.slice(0,10)} ${exam.start.slice(11,16)}–${exam.end.slice(11,16)}`,
    }));
    data.checkedAt=makeupCheckedAt;
    data.termLabel='2026–2027 学年第二学期';
    samples['/api/config']={...samples['/api/config'],semesterStart:'2027-03-01',week:1,schoolDate:'2027-03-01'};
  }
  return {key,isFinished,hasMakeups,now:isFinished?updatedAt:hasMakeups?'2027-03-01T10:15:00+08:00':null,makeupIndexes,checkedAt:data.checkedAt};
}

export function mountU33(state){
  const panel=document.querySelector('#exams-panel');
  const desktop=matchMedia('(min-width:900px)');
  const panels=createTimetablePanels({});
  const term=state.key==='regular'||state.key==='reminder'?{...current,rows:current.rows.map(row=>({...row,score:null,fresh:false}))}:current;
  const gradeTerms=state.hasMakeups?[{label:'2026–2027 学年第二学期',rows:[]},term]:[term,previous];
  const {issued,failed,fresh}=stats(term.rows);
  let layout;
  const examUpdate=document.getElementById('exams-updated');
  const calendarButton=document.querySelector('#exams-tools .exam-calendar-button');
  function formatExamUpdate(){
    if(layout==='mobile'&&state.checkedAt&&examUpdate.textContent.startsWith('更新于 ')&&!examUpdate.querySelector('time')){
      const checkedAt=new Date(new Date(state.checkedAt).getTime()+8*60*60*1000).toISOString().slice(0,19)+'+08:00';
      examUpdate.innerHTML=`更新于 ${timestamp(checkedAt)}`;
    }
  }
  function openGrades(trigger){
    const body=panels.openReminder({title:'全部成绩',trigger,full:true});
    const host=body.closest('.tt-panel-host');
    host.classList.add('u33-grade-host');
    if(layout==='desktop')host.querySelector('[data-close-panel].tt-course-close').setAttribute('aria-label','关闭全部成绩');
    body.classList.add('u33-grade-body');
    body.innerHTML=`<div class="segments u33-grade-terms" role="group" aria-label="成绩学期"><button type="button" aria-pressed="true">本学期</button><button type="button" aria-pressed="false">上学期</button></div><div class="u33-grade-term-results" aria-live="polite"></div>`;
    const buttons=[...body.querySelectorAll('button')];
    function select(index){
      const record=gradeTerms[index];
      const {issued,failed,credits}=stats(record.rows);
      buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
      body.querySelector('.u33-grade-term-results').innerHTML=`<p class="u33-term-name">${esc(record.label)} · 示意数据</p><dl class="u33-grade-stats"><div><dt>已出分</dt><dd>${issued}<small> 门</small></dd></div><div><dt>已得学分</dt><dd>${credits}</dd></div><div><dt>不及格</dt><dd class="${failed?'is-failed':''}">${failed}<small> 门</small></dd></div></dl>${record.rows.length?rowsHtml(sorted(record.rows)):'<p class="u33-term-name">还没出分</p>'}`;
    }
    buttons.forEach((button,index)=>button.addEventListener('click',()=>select(index)));
    select(state.hasMakeups?1:0);
  }
  function remindCard(){
    const card=document.createElement('section');
    card.className='x-glass x-card exam-reminder u33-reminder';
    card.innerHTML='<h3><span class="tt-course-dot" aria-hidden="true"></span>查之考试提醒</h3><p>教务新发布考试时提醒你</p><p>考试时间或地点变化时提醒你</p><p>前一天 20:00、提前 60 分钟提醒你</p><p>出成绩时提醒你</p>'+(state.key==='reminder'?'<div class="u33-notification"><span>通知示意</span><strong>有 2 门新出分</strong></div>':'');
    return card;
  }
  function addBadges(){
    if(!state.hasMakeups||!layout)return;
    for(const button of panel.querySelectorAll('[data-exam-detail]')){
      if(!state.makeupIndexes.has(Number(button.dataset.examDetail)))continue;
      const title=button.querySelector('.exam-row-title,.exam-next-copy strong,.exam-week-detail strong');
      if(title&&!title.querySelector('.u33-makeup-badge')){
        const tag=document.createElement('span');
        tag.className='u33-makeup-badge';
        tag.textContent='补考';
        title.append(tag);
      }
    }
  }
  function sync(){
    const nextLayout=desktop.matches?'desktop':'mobile';
    if(layout===nextLayout)return;
    if(layout){
      panels.closeAll({immediate:true});
      panel.querySelectorAll('[data-u33-added],.u33-makeup-badge').forEach(node=>node.remove());
    }
    layout=nextLayout;
    if(state.isFinished&&calendarButton)calendarButton.disabled=layout==='desktop';
    panel.dataset.u33=state.key;
    const insert=(element,selector,position)=>{
      element.dataset.u33Added='';
      if(layout==='desktop')panel.querySelector(selector).insertAdjacentElement(position,element);
      else panel.append(element);
      return element;
    };
    const badge=document.createElement('p');
    badge.className='u33-sample';badge.textContent='示意数据';
    insert(badge,'#exam-heading','beforeend');
    if(state.isFinished||state.hasMakeups){
      const status=document.createElement('section');
      status.className='x-glass x-card u33-status';
      status.innerHTML=state.hasMakeups?`<strong>补考安排已发布 · ${state.makeupIndexes.size} 场</strong><p>查之 ${timestamp(makeupCheckedAt)} 查到</p>`:
        `<strong>本学期考试已全部结束</strong>${failed?`<p>有 <b class="is-failed">${failed}</b> 门不及格。补考安排一般在新学期开学前 1–2 周发布，发布后会出现在这里，也会提醒你。</p>`:''}`;
      insert(status,'#exam-heading','afterend');
    }
    if(state.isFinished){
      const count=layout==='desktop'?6:4;
      const card=document.createElement('section');
      card.className='x-glass x-card u33-grade-card';
      card.innerHTML=`<p class="u33-grade-kicker">本学期成绩 · ${esc(term.label)}</p><div class="u33-grade-summary"><div><h3 class="${failed?'is-failed':''}">${failed?`${failed} 门不及格`:'全部通过'}</h3><p>新出 ${fresh} 门 · 更新于 ${timestamp(updatedAt)}</p></div><p><strong>${issued}/${term.rows.length}</strong><span>门已出分</span></p></div>${rowsHtml(sorted(term.rows).slice(0,count))}<footer><span>还有 ${term.rows.length-count} 门</span><button type="button" class="x-chip" aria-haspopup="dialog">全部成绩 ›</button></footer>`;
      insert(card,'#exam-months','beforebegin');
      const trigger=card.querySelector('button');
      trigger.addEventListener('click',()=>openGrades(trigger));
      if(state.key==='all'){
        if(layout==='mobile')trigger.scrollIntoView({block:'center'});
        openGrades(trigger);
      }
    }else{
      const entry=document.createElement('button');
      entry.type='button';entry.className='x-glass x-card u33-grade-entry';entry.setAttribute('aria-haspopup','dialog');
      entry.innerHTML=state.hasMakeups?`<span><strong>${esc(term.label)}成绩</strong><small>${issued}/${term.rows.length} 门已出分 · <span class="is-failed">${failed} 门不及格</span></small></span><span>查看 ›</span>`:
        '<span><strong>本学期成绩 ›</strong><small>考完出分后会提到最上面</small></span><span>还没出分 ›</span>';
      entry.addEventListener('click',()=>openGrades(entry));
      insert(entry,'#exam-months','afterend');
    }
    if(layout==='mobile'){
      const reminder=insert(remindCard());
      if(state.key==='reminder')reminder.scrollIntoView({block:'center'});
    }
    addBadges();
    formatExamUpdate();
  }
  const observer=new MutationObserver(addBadges);
  if(state.hasMakeups)for(const id of ['exam-months','exam-next','exam-week-card'])observer.observe(document.getElementById(id),{childList:true,subtree:true});
  new MutationObserver(formatExamUpdate).observe(examUpdate,{childList:true});
  desktop.addEventListener('change',sync);
  sync();
}
