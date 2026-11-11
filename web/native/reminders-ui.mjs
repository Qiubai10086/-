// Android only: reuse the existing controls, sheet geometry and motion values.
const groups={
 timetable:{title:'课表提醒',keys:[['classes','上课提醒'],['classChanges','调课与换教室'],['tomorrow','明日预告']]},
 exams:{title:'考试提醒',keys:[['examChanges','考试变动'],['examDayBefore','考前一天 20:00'],['examLead','考前提醒'],['examStudy','考前 7 天复习提醒']]},
 classrooms:{title:'空教室提醒',keys:[['roomSummary','每日空教室摘要']]},
};
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const reminderEnabled=(state,group)=>Boolean(state?.permission&&groups[group]?.keys.some(([key])=>state.effective?.[key]));
export const classLeadChoices=[5,10,15,20,30];
export const examLeadChoices=[30,60,90];
export function createReminderUI({document,plugin,panels,App,beforeOpen}){
 let state,current='',body,busy=false,failure='';const buttons=new Map();
 const bell=active=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="${active?'currentColor':'none'}" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z"/><path d="M10 21h4"/></svg>`;
 function inject(){
  const desktop=matchMedia('(min-width:900px)').matches;
  for(const group of Object.keys(groups)){
   const target=group==='timetable'?document.querySelector('#timetable-tools>.x-bar'):group==='exams'?document.querySelector(desktop?'#exam-heading':'#exam-mobile-heading'):document.querySelector(desktop?'#classroom-time-bar:has(.room-bar-clock)':'.mobile-room-title');
   if(!target)continue;let button=buttons.get(group);
   if(!button){button=document.createElement('button');button.type='button';button.className='x-ico';button.setAttribute('aria-label',groups[group].title);button.setAttribute('aria-haspopup','dialog');button.addEventListener('click',()=>open(group,button));buttons.set(group,button);}
   if(button!==target.lastElementChild)target.append(button);button.hidden=!state?.account;button.innerHTML=bell(reminderEnabled(state,group));
  }
  const links=document.querySelector('.account-links');
  if(links&&!links.querySelector('[data-reminders-sidebar]')){const button=document.createElement('button');button.type='button';button.className='x-tbtn';button.dataset.remindersSidebar='';button.textContent='通知与后台';button.addEventListener('click',()=>open('all',button));links.insertBefore(button,links.querySelector('#account-version'));}
 }
 function switchHtml(key,label){return `<label class="x-group x-swg"><span>${esc(label)}</span><span class="x-switch-hit"><input type="checkbox" role="switch" data-reminder-key="${key}"${state.effective[key]?' checked':''}><span class="x-sw" aria-hidden="true"></span></span></label>`;}
 function choices(key,label,values){return `<p class="x-help">${label}</p><div class="segments" role="group" aria-label="${label}">${values.map(([value,text])=>`<button type="button" data-reminder-choice="${key}" data-value="${esc(JSON.stringify(value))}" aria-pressed="${state.preferences[key]===value}">${text}</button>`).join('')}</div>`;}
 function controls(key){
  if(key==='classes')return choices('classLead','提前时间',classLeadChoices.map(n=>[n,`${n} 分钟`]))+choices('firstOnly','提醒范围',[[false,'每节课'],[true,'只提醒每天第一节']]);
  if(key==='tomorrow')return '<p class="x-help">每晚 21:00 发送；明天没课时不发送。</p>';
  if(key==='examLead')return choices('examLeadMinutes','考前提前时间',examLeadChoices.map(n=>[n,`${n} 分钟`]));
  if(key==='examDayBefore')return '<p class="x-help">考试前一天 20:00 提醒，附完整时间和地点，并提醒带学生证。</p>';
  if(key==='examStudy')return '<p class="x-help">考试前 7 天提醒复习；未公布时间的考试不安排定时提醒。</p>';
  if(key==='roomSummary')return `<label class="x-group"><span>摘要时间</span><input type="time" data-reminder-value="roomTime" value="${esc(state.preferences.roomTime)}"></label><p class="x-help">18:00 前发当天，18:00 起发明天；教学楼沿用后台刷新设置。</p>${switchHtml('favoritesOnly','只看常用教室')}<p class="x-help">${state.preferences.favoritesOnly&&!state.preferences.favorites.length?'还没有常用教室，请先在空教室页点星标收藏':'最多收藏 8 间教室'}。系统可能延迟几分钟</p>`;
  return '';
 }
 function render(){
  inject();if(!body?.closest('dialog')?.open)return;
  const scroll=body.scrollTop,focus=document.activeElement?.dataset?.reminderKey;
  const errorHtml=failure?`<p class="error" role="alert">${esc(failure)}</p><button type="button" class="x-tbtn" data-reminder-dismiss aria-label="关闭提醒提示">×</button>`:'';
  if(!state){body.innerHTML=errorHtml;return;}
  const label=state.permission?'通知已开启':state.asked?'通知未授权':'通知未开启';
  body.innerHTML=errorHtml+`<div class="x-bar"><span class="x-help">${label}</span>${state.permission?'':`<button type="button" class="x-tbtn" data-reminder-permission>${state.asked?'去设置':'开启'}</button>`}</div>`;
  const selected=current==='all'?Object.keys(groups):[current];
  for(const group of selected){const section=document.createElement('section');if(current==='all'){const h=document.createElement('h3');h.className='x-help';h.textContent=groups[group].title;section.append(h);}section.insertAdjacentHTML('beforeend',groups[group].keys.map(([key,label])=>switchHtml(key,label)+controls(key)).join(''));body.append(section);}
  if(current==='all'){const guide=document.createElement('section');guide.innerHTML='<h3 class="x-help">vivo 后台设置</h3><p class="x-help">允许查之发送通知；在后台耗电管理中选择允许后台耗电，并在自启动管理中允许查之自启动。系统可能延迟后台任务。</p><button type="button" class="x-tbtn" data-reminder-system>打开应用设置</button><button type="button" class="x-tbtn" data-reminder-notifications>通知设置</button>';body.append(guide);}
  body.scrollTop=scroll;if(focus)body.querySelector(`[data-reminder-key="${focus}"]`)?.focus({preventScroll:true});
 }
 async function refresh(){try{state=await plugin.state();document.dispatchEvent(new CustomEvent('reminder-favorites-restored',{detail:{account:state.account,favorites:state.preferences.favorites}}));render();}catch{failure='上次读取提醒设置未完成，请稍后重试';render();}}
 async function permission(){try{if(state?.asked&&!state.permission){await plugin.openSettings({notifications:true});return false;}state=await plugin.requestNotifications();render();return state.permission;}catch{failure='上次开启通知未完成，请稍后重试';render();return false;}}
 async function open(group,trigger){await refresh();if(!state?.account&&!failure)return;await beforeOpen?.();current=group;body=panels.openReminder({title:group==='all'?'通知与后台':groups[group].title,trigger:group==='all'?document.getElementById('account-toggle'):trigger});render();
  body.addEventListener('change',async event=>{const key=event.target.dataset.reminderKey||event.target.dataset.reminderValue;if(!key)return;const toggle=Boolean(event.target.dataset.reminderKey),value=toggle?event.target.checked:event.target.value;if(toggle)event.target.checked=Boolean(state.effective[key]);if(busy)return;busy=true;try{if(toggle&&!state.permission&&!await permission())return;state=await plugin.update({account:state.account,key,value});render();}catch{failure='上次保存提醒设置未完成，请重试';render();}finally{busy=false;}});
  body.addEventListener('click',async event=>{try{const choice=event.target.closest('[data-reminder-choice]');if(choice){state=await plugin.update({account:state.account,key:choice.dataset.reminderChoice,value:JSON.parse(choice.dataset.value)});render();}if(event.target.closest('[data-reminder-dismiss]')){failure='';render();}if(event.target.closest('[data-reminder-permission]'))await permission();if(event.target.closest('[data-reminder-system]'))await plugin.openSettings({notifications:false});if(event.target.closest('[data-reminder-notifications]'))await plugin.openSettings({notifications:true});}catch{failure='上次更新提醒设置未完成，请重试';render();}});
 }
 document.addEventListener('appearance-controls-mounted',()=>{inject();void refresh();});
 document.addEventListener('classroom-controls-mounted',inject);
 document.addEventListener('room-favorites-changed',async event=>{if(event.detail.account!==state?.account)return;try{state=await plugin.update({account:state.account,key:'favorites',value:event.detail.favorites});render();}catch{failure='上次保存常用教室未完成，请重试';render();}});
 globalThis.addEventListener('resize',inject);
 globalThis.addEventListener('reminder-storage-error',()=>{failure='上次保存提醒安排未完成，请重新查询后再试';render();});
 void App.addListener('appStateChange',event=>{if(event.isActive)void refresh();});
 void refresh();return {refresh,open};
}
