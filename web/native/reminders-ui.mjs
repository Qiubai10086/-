import {createReminderGuide} from './reminder-guide.mjs';

// Android only: reuse the existing controls, sheet geometry and motion values.
const groups={
 timetable:{title:'课表提醒',keys:[['classes','上课提醒'],['classChanges','调课与换教室'],['tomorrow','明日预告']]},
 exams:{title:'考试提醒',keys:[['examNew','有新考试'],['examChanges','考试时间地点变动'],['examBefore','考前提醒'],['examStudy','复习提醒']]},
 classrooms:{title:'空教室提醒',keys:[['roomSummary','每日空教室摘要']]},
};
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const reminderEnabled=(state,group)=>Boolean(state?.permission&&groups[group]?.keys.some(([key])=>state.effective?.[key]));
export const classLeadChoices=[5,10,15,20,30];
export const examLeadChoices=[30,60,90,120,180];
export const examStudyDayChoices=[1,3,5,7,14];
export const reminderDescriptions={classChanges:'课程调课或更换教室时提醒你',examNew:'教务新发布考试时提醒你',examChanges:'已有考试改时间或换教室时提醒你',favoritesOnly:'摘要只统计已收藏的常用教室'};
export function examBeforeParts(p){return [p.examDayBefore?`前一天 ${p.examDayBeforeTime}`:'',p.examLead?`提前 ${p.examLeadMinutes} 分钟`:''].filter(Boolean).join('、');}
export function examReminderCopy(state){
 const title='查之考试提醒',adjust='点右上角铃铛调整';
 if(!state)return {title,lines:['正在读取本机提醒设置…',adjust]};
 if(!state.permission)return {title,lines:['通知未开启，考试提醒暂不发送',adjust]};
 const p=state.preferences,e=state.effective,lines=[];
 if(e.examNew)lines.push('教务新发布考试时提醒你');
 if(e.examChanges)lines.push('考试时间或地点变化时提醒你');
 if(e.examBefore){const parts=examBeforeParts({...p,examDayBefore:p.examDayBefore&&e.examDayBefore,examLead:p.examLead&&e.examLead});if(parts)lines.push(`${parts}提醒你`);}
 if(e.examStudy)lines.push(`考前 ${p.examStudyDays} 天 ${p.examStudyTime} 提醒你复习`);
 return {title,lines:[...(lines.length?lines:['考试提醒已关闭']),adjust]};
}
export function reminderDescription(key,p){
 if(key==='classes')return `提前 ${p.classLead} 分钟，${p.firstOnly?'只提醒每天第一节':'每节课都提醒'}`;
 if(key==='tomorrow')return `每晚 ${p.tomorrowTime} 预告明天的课，没课不发送`;
 if(key==='examBefore')return examBeforeParts(p)?`${examBeforeParts(p)}提醒你`:'选择前一天或当天提前提醒';
 if(key==='examStudy')return `考前 ${p.examStudyDays} 天 ${p.examStudyTime} 提醒你开始复习`;
 if(key==='roomSummary')return `每天 ${p.roomTime} 发送${p.favoritesOnly?'常用教室':'空教室'}摘要，系统可能延迟几分钟`;
 return reminderDescriptions[key];
}
export function reminderDefaultsHint(state,group){
 const selected=group==='all'?Object.keys(groups):[group],pending=selected.filter(name=>state.permission&&state.defaultsHintPending?.includes(name));
 if(!pending.length)return '';
 const labels=pending.flatMap(name=>groups[name].keys.filter(([key])=>state.effective[key]).map(([key,label])=>key==='classes'?`上课前 ${state.preferences.classLead} 分钟（${state.preferences.firstOnly?'每天第一节':'每节课'}）`:key==='examBefore'?`考前提醒（${examBeforeParts(state.preferences)}）`:label));
 return labels.length?`已为你开启：${labels.join('、')}，可随时关闭`:'本页提醒默认关闭，开启后可随时关闭';
}
export function createReminderUI({document,plugin,panels,App,beforeOpen}){
 let state,current='',body,busy=false,failure='';const buttons=new Map(),shownHints=new Set();
 const guide=createReminderGuide({plugin,panels,beforeOpen});
 const automaticGuide=trigger=>guide.open(trigger,{automatic:true,hint:reminderDefaultsHint(state,current)}).catch(()=>{});
 const bell=active=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="${active?'currentColor':'none'}" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z"/><path d="M10 21h4"/></svg>`;
 function inject(){
  const copy=examReminderCopy(state),title=document.querySelector('[data-exam-reminder-title]'),content=document.querySelector('[data-exam-reminder-copy]');
  if(title)title.textContent=copy.title;
  if(content){const signature=JSON.stringify(copy.lines);if(content.dataset.copy!==signature){content.replaceChildren(...copy.lines.map(line=>{const p=document.createElement('p');p.textContent=line;return p;}));content.dataset.copy=signature;}}
  const desktop=matchMedia('(min-width:900px)').matches;
  for(const group of Object.keys(groups)){
   const target=group==='timetable'?document.querySelector(desktop?'#timetable-tools>.x-bar':'#timetable-mobile-actions')||document.querySelector('#timetable-tools>.x-bar'):group==='exams'?document.querySelector(desktop?'#exam-heading':'#exam-mobile-actions'):document.querySelector(desktop?'#classroom-time-bar:has(.room-bar-clock)':'#mobile-room-actions');
   if(!target)continue;let button=buttons.get(group);
   if(!button){button=document.createElement('button');button.type='button';button.className='x-ico';button.dataset.reminderBell=group;button.setAttribute('aria-label',groups[group].title);button.setAttribute('aria-haspopup','dialog');button.addEventListener('click',()=>open(group,button));buttons.set(group,button);}
   if(button!==target.lastElementChild)target.append(button);button.hidden=!state?.account;button.innerHTML=bell(reminderEnabled(state,group));
  }
  const links=document.querySelector('.account-links');
  if(links&&!links.querySelector('[data-reminders-sidebar]')){const button=document.createElement('button');button.type='button';button.className='x-tbtn';button.dataset.remindersSidebar='';button.textContent='通知与后台';button.addEventListener('click',()=>open('all',button));links.insertBefore(button,links.querySelector('#account-version'));}
  const version=links?.querySelector('#account-version');
  if(version&&state?.versionName&&Number.isInteger(state.versionCode))version.textContent=`查之 ${state.versionName} (${state.versionCode})`;
 }
 function switchHtml(key,label){return `<section class="x-group reminder-card" data-reminder-card="${key}"><label class="x-swg reminder-card-heading"><span class="reminder-card-copy"><span>${esc(label)}</span><small class="x-help" id="reminder-note-${key}">${esc(reminderDescription(key,state.preferences))}</small></span><span class="x-switch-hit"><input type="checkbox" role="switch" aria-label="${esc(label)}" aria-describedby="reminder-note-${key}" data-reminder-key="${key}"${state.effective[key]?' checked':''}><span class="x-sw" aria-hidden="true"></span></span></label>${state.effective[key]?`<div class="reminder-options">${controls(key)}</div>`:''}</section>`;}
 function clock(key,label,compact=false){return `<label class="reminder-clock"><span${compact?' class="sr-only"':''}>${esc(label)}</span><input type="time" aria-label="${esc(label)}" min="06:00" max="23:30" step="60" data-reminder-value="${key}" value="${esc(state.preferences[key])}"></label>`;}
 function child(key,label,content){return `<div class="reminder-child"><label><input type="checkbox" data-reminder-key="${key}"${state.preferences[key]?' checked':''}>${label}</label>${state.preferences[key]?content:''}</div>`;}
 function choices(key,label,values){return `<p class="x-help">${label}</p><div class="segments" role="group" aria-label="${label}">${values.map(([value,text])=>`<button type="button" data-reminder-choice="${key}" data-value="${esc(JSON.stringify(value))}" aria-pressed="${state.preferences[key]===value}">${text}</button>`).join('')}</div>`;}
 function controls(key){
  if(key==='classes')return choices('classLead','提前时间',classLeadChoices.map(n=>[n,`${n} 分钟`]))+choices('firstOnly','提醒范围',[[false,'每节课'],[true,'只提醒每天第一节']]);
  if(key==='tomorrow')return clock('tomorrowTime','预告时间');
  if(key==='examBefore')return child('examDayBefore','前一天',clock('examDayBeforeTime','前一天提醒时间',true))+child('examLead','当天提前',choices('examLeadMinutes','考前提前时间',examLeadChoices.map(n=>[n,`${n} 分钟`])));
  if(key==='examStudy')return choices('examStudyDays','提前天数',examStudyDayChoices.map(n=>[n,`${n} 天`]))+clock('examStudyTime','复习提醒时间')+'<p class="x-help">未公布时间的考试不安排定时提醒。</p>';
  if(key==='roomSummary')return clock('roomTime','摘要时间')+`<p class="x-help">18:00 前发当天，18:00 起发明天；教学楼沿用后台刷新设置。</p>${switchHtml('favoritesOnly','只看常用教室')}<p class="x-help">${state.preferences.favoritesOnly&&!state.preferences.favorites.length?'还没有常用教室，请先在空教室页点星标收藏':'最多收藏 8 间教室'}。系统可能延迟几分钟</p>`;
  return '';
 }
 function render(){
  inject();if(!body?.closest('dialog')?.open)return;
  const scroll=body.scrollTop,focus=document.activeElement?.dataset?.reminderKey;
  const errorHtml=failure?`<p class="error" role="alert">${esc(failure)}</p><button type="button" class="x-tbtn" data-reminder-dismiss aria-label="关闭提醒提示">×</button>`:'';
  if(!state){body.innerHTML=errorHtml;return;}
  const label=state.permission?'通知已开启':state.asked?'通知未授权':'通知未开启';
  body.innerHTML=errorHtml+`<div class="x-bar"><span class="x-help">${label}</span>${state.permission?'':`<button type="button" class="primary" data-reminder-permission>${state.asked?'去设置':'开启'}</button>`}</div>`;
  const selected=current==='all'?Object.keys(groups):[current];
  const hint=reminderDefaultsHint(state,current);if(hint){const p=document.createElement('p');p.className='x-help';p.dataset.reminderDefaultsHint='';p.setAttribute('role','status');p.textContent=hint;body.append(p);for(const group of selected)if(state.defaultsHintPending?.includes(group))shownHints.add(group);}
  for(const group of selected){const section=document.createElement('section');if(current==='all'){const h=document.createElement('h3');h.className='x-help';h.textContent=groups[group].title;section.append(h);}section.insertAdjacentHTML('beforeend',groups[group].keys.map(([key,label])=>switchHtml(key,label)).join(''));body.append(section);}
  if(current==='all'){const entry=document.createElement('button');entry.type='button';entry.className='x-tbtn';entry.dataset.openReminderGuide='';entry.textContent='提醒不准时？';body.append(entry);}
  body.scrollTop=scroll;if(focus)body.querySelector(`[data-reminder-key="${focus}"]`)?.focus({preventScroll:true});
 }
 async function refresh(){try{state=await plugin.state();document.dispatchEvent(new CustomEvent('reminder-favorites-restored',{detail:{account:state.account,favorites:state.preferences.favorites}}));render();}catch{failure='上次读取提醒设置未完成，请稍后重试';render();}}
 async function permission(){try{if(state?.asked&&!state.permission){await plugin.openSettings({notifications:true});return false;}state=await plugin.requestNotifications();render();return state.permission;}catch{failure='上次开启通知未完成，请稍后重试';render();return false;}}
 async function open(group,trigger){await refresh();if(!state?.account&&!failure)return;await beforeOpen?.();current=group;shownHints.clear();body=panels.openReminder({title:group==='all'?'通知与后台':groups[group].title,trigger:group==='all'?document.getElementById('account-toggle'):trigger});render();
  body.closest('dialog').addEventListener('close',()=>{if(shownHints.size&&plugin.acknowledgeDefaults){const groups=[...shownHints];shownHints.clear();plugin.acknowledgeDefaults({groups}).catch(()=>{failure='上次保存提醒说明未完成，下次会再次显示';});}},{once:true});
  body.addEventListener('change',async event=>{const key=event.target.dataset.reminderKey||event.target.dataset.reminderValue;if(!key)return;const toggle=Boolean(event.target.dataset.reminderKey),value=toggle?event.target.checked:event.target.value;if(toggle)event.target.checked=Boolean(state.effective[key]);else if(!event.target.checkValidity()){event.target.reportValidity();event.target.value=state.preferences[key];return;}if(busy)return;busy=true;try{if(toggle&&!state.permission&&!await permission())return;state=await plugin.update({account:state.account,key,value});render();if(toggle&&value&&key!=='favoritesOnly')void automaticGuide(trigger);}catch{failure='上次保存提醒设置未完成，请重试';render();}finally{busy=false;}});
  body.addEventListener('click',async event=>{try{const choice=event.target.closest('[data-reminder-choice]');if(choice){state=await plugin.update({account:state.account,key:choice.dataset.reminderChoice,value:JSON.parse(choice.dataset.value)});render();}if(event.target.closest('[data-reminder-dismiss]')){failure='';render();}if(event.target.closest('[data-reminder-permission]')&&await permission())void automaticGuide(trigger);if(event.target.closest('[data-open-reminder-guide]'))await guide.open(document.getElementById('account-toggle'));}catch{failure='上次更新提醒设置未完成，请重试';render();}});
 }
 document.addEventListener('appearance-controls-mounted',()=>{inject();void refresh();});
 document.addEventListener('classroom-controls-mounted',inject);
 document.addEventListener('timetable-controls-mounted',inject);
 document.addEventListener('room-favorites-changed',async event=>{if(event.detail.account!==state?.account)return;try{state=await plugin.update({account:state.account,key:'favorites',value:event.detail.favorites});render();}catch{failure='上次保存常用教室未完成，请重试';render();}});
 globalThis.addEventListener('resize',inject);
 globalThis.addEventListener('reminder-storage-error',()=>{failure='上次保存提醒安排未完成，请重新查询后再试';render();});
 void App.addListener('appStateChange',event=>{if(event.isActive){void refresh();void guide.refresh();}});
 void refresh();return {refresh,open,openGuide:guide.open};
}
