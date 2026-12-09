import {createTimetablePanels} from './timetable.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,key=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[key]));
const timestamp=iso=>{
  const time=Date.parse(iso);
  if(!Number.isFinite(time))return '';
  const local=new Date(time+8*3600000).toISOString().slice(0,16).replace('T',' ');
  return `<time datetime="${esc(iso)}">${local}</time>`;
};
const isU33Failed=row=>row.failed===true;
const gradeEarnsCredit=row=>row.score!=null&&!row.failed&&Number.isFinite(row.credits);
const stats=rows=>({
  issued:rows.filter(row=>row.score!==null).length,
  failed:rows.filter(isU33Failed).length,
  credits:rows.reduce((total,row)=>total+(gradeEarnsCredit(row)?row.credits:0),0),
  fresh:rows.filter(row=>row.fresh).length,
});
const compare=(a,b)=>Number(isU33Failed(b))-Number(isU33Failed(a))||Number(Boolean(b.fresh))-Number(Boolean(a.fresh))||Number(a.score===null)-Number(b.score===null);
const sorted=rows=>rows.slice().sort(compare);
const rowsHtml=rows=>`<ul class="u33-grade-rows">${rows.map(row=>`<li><div><strong>${esc(row.name)}</strong><small>${esc([row.type,Number.isFinite(row.credits)?row.credits+' 学分':''].filter(Boolean).join(' · '))}</small></div><span class="u33-grade-mark${isU33Failed(row)?' is-failed':''}${row.score===null?' is-pending':''}">${row.fresh?'<i>新</i>':''}<b>${esc(row.score??'未出分')}</b></span></li>`).join('')}</ul>`;

export function mountGrades(state){
  const panel=document.querySelector('#exams-panel');
  const desktop=matchMedia('(min-width:900px)');
  const panels=createTimetablePanels({});
  const {gradeTerms}=state,term=gradeTerms[state.hasMakeups?1:0];
  const {issued,failed,fresh}=stats(term.rows);
  const progress=state.gradeProgress;
  const failureCopy=state.loadFailed?'成绩暂时取不到':'';
  const gradesUnavailable=Boolean(failureCopy&&!state.updatedAt);
  const recent=state.latestGradeEntry;
  const count=progress?.knownTotal??progress?.total;
  const gradeStatus=[
    recent?`最近出分 <time datetime="${esc(recent.replace(' ','T')+(recent.includes(' ')?'+08:00':''))}">${esc(recent)}</time>`:
      state.updatedAt?`查之 ${timestamp(state.updatedAt)} 查到`:'',
    progress?(count==null?`已出 ${progress.issued} 门`:`已出 ${progress.issued} / 共 ${count} 门`):'',
  ].filter(Boolean).join(' · ');
  const allPassed=state.demo?issued&&issued===term.rows.length:progress?.complete;
  let layout;
  const examUpdate=document.getElementById('exams-updated');
  const calendarButton=document.querySelector('#exams-tools .exam-calendar-button');
  function formatExamUpdate(){
    if(state.demo&&layout==='mobile'&&state.checkedAt&&examUpdate.textContent.startsWith('更新于 ')&&!examUpdate.querySelector('time')){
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
    const buttons=[...body.querySelectorAll('button')].slice(0,gradeTerms.length);
    const termButtons=body.querySelector('.u33-grade-terms');
    if(gradeTerms.length<2)termButtons.lastElementChild.remove();
    const history=document.createElement('select');
    if(gradeTerms.length>2){
      history.setAttribute('aria-label','往年学期');
      history.append(new Option('往年学期',''),...gradeTerms.slice(2).map((item,index)=>new Option(item.label,index+2)));
      termButtons.after(history);
      history.addEventListener('change',()=>{if(history.value)select(Number(history.value));});
    }
    function select(index){
      const record=gradeTerms[index];
      if(gradesUnavailable){
        body.querySelector('.u33-grade-term-results').textContent=failureCopy;
        return;
      }
      const {issued,failed,credits}=stats(record.rows);
      history.value=index>=2?String(index):'';
      buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
      body.querySelector('.u33-grade-term-results').innerHTML=`<p class="u33-term-name">${esc(record.label)}${state.demo?' · 示意数据':''}</p><dl class="u33-grade-stats"><div><dt>已出分</dt><dd>${issued}<small> 门</small></dd></div><div><dt>已得学分</dt><dd>${credits}</dd></div><div><dt>不及格</dt><dd class="${failed?'is-failed':''}">${failed}<small> 门</small></dd></div></dl>${record.rows.length?rowsHtml(sorted(record.rows)):'<p class="u33-term-name">还没出分</p>'}`;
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
    if(state.demo){
      panel.dataset.gradeDemo='';
      const badge=document.createElement('p');
      badge.className='u33-sample';badge.textContent='示意数据';
      insert(badge,'#exam-heading','beforeend');
    }
    if(state.isFinished||state.hasMakeups){
      const status=document.createElement('section');
      status.className='x-glass x-card u33-status';
      status.innerHTML=state.hasMakeups?`<strong>补考安排已发布 · ${state.makeupIndexes.size} 场</strong><p>查之 ${timestamp(state.makeupCheckedAt)} 查到</p>`:
        `<strong>本学期考试已全部结束</strong>${gradeStatus?`<p>${gradeStatus}</p>`:''}${failed?`<p>有 <b class="is-failed">${failed}</b> 门不及格。补考安排一般在新学期开学前 1–2 周发布，发布后会出现在这里${state.demo||state.showReminders?'，也会提醒你':''}。</p>`:''}`;
      insert(status,'#exam-heading','afterend');
    }
    if(state.isFinished){
      const count=layout==='desktop'?6:4;
      const card=document.createElement('section');
      card.className='x-glass x-card u33-grade-card';
      const summary=gradesUnavailable?`<p class="x-help">${failureCopy}</p>`:
        `<div class="u33-grade-summary"><div><h3 class="${failed?'is-failed':''}">${failed?`${failed} 门不及格`:allPassed?'全部通过':'等学校出分'}</h3><p>${failureCopy||`新出 ${fresh} 门 · ${state.updatedAt?`更新于 ${timestamp(state.updatedAt)}`:'等待学校出分'}`}</p></div><p><strong>${progress?.issued??issued}/${state.demo?term.rows.length:progress?.total??'—'}</strong><span>门已出分</span></p></div>${rowsHtml(sorted(term.rows).slice(0,count))}`;
      card.innerHTML=`<p class="u33-grade-kicker">本学期成绩 · ${esc(term.label)}</p>${summary}<footer>${!gradesUnavailable&&term.rows.length>count?`<span>还有 ${term.rows.length-count} 门</span>`:'<span></span>'}<button type="button" class="x-chip" aria-haspopup="dialog">全部成绩 ›</button></footer>`;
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
      entry.innerHTML=state.hasMakeups?`<span><strong>${esc(term.label)}成绩</strong><small>${failureCopy||`${issued}/${term.rows.length} 门已出分 · <span class="is-failed">${failed} 门不及格</span>`}</small></span><span>查看 ›</span>`:
        `<span><strong>本学期成绩 ›</strong><small>${failureCopy||'考完出分后会提到最上面'}</small></span><span>${issued?issued+' 门已出分':failureCopy?'查看':'还没出分'} ›</span>`;
      entry.addEventListener('click',()=>openGrades(entry));
      insert(entry,'#exam-months','afterend');
    }
    if(state.demo&&layout==='mobile'){
      const reminder=insert(remindCard());
      if(state.key==='reminder')reminder.scrollIntoView({block:'center'});
    }
    addBadges();
    formatExamUpdate();
  }
  const observer=new MutationObserver(addBadges);
  if(state.hasMakeups)for(const id of ['exam-months','exam-next','exam-week-card'])observer.observe(document.getElementById(id),{childList:true,subtree:true});
  const updates=new MutationObserver(formatExamUpdate);
  if(state.demo)updates.observe(examUpdate,{childList:true});
  desktop.addEventListener('change',sync);
  sync();
  return ()=>{
    desktop.removeEventListener('change',sync);
    observer.disconnect();updates.disconnect();
    panels.closeAll({immediate:true});
    panel.querySelectorAll('[data-u33-added],.u33-makeup-badge').forEach(node=>node.remove());
    delete panel.dataset.u33;delete panel.dataset.gradeDemo;
    if(state.isFinished&&calendarButton)calendarButton.disabled=false;
  };
}
