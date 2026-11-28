import {createClassroomsView} from './classrooms.mjs';
import {orderedRoomBuildings} from './classrooms-data.mjs';
import {createOriginPop,closeOriginPop} from './origin-pop.mjs';
import {createScheduleAxis} from './schedule-axis.mjs';
import {roomLabel,QueryError,readJson} from './core.mjs';
import {createAccountBook} from './account-book.mjs';
import {createAccountSidebar,avatarHtml} from './account-sidebar.mjs';
import {createTimetable,createTimetablePanels,sidebarTextHtml,weekDates,termWeeks,shortLocation,coursePalette,setRefreshButton,cleanLocation,cleanRoomName} from './timetable.mjs';
import {createExams} from './exams.mjs';
import {createQueryCache,cacheCopy as webCacheCopy,appCacheCopy,datedCacheTime} from './query-cache.mjs';
import {createQueryRefresh,createRoomRefreshQueue,freshRoomOpen,remainingPeriods,roomDayBatches,schoolWeekStart} from './query-refresh.mjs';
// Only the APK loads the native adapter; websites retain the existing /api path.
let nativeApiPromise,nativeModulePromise;
const nativeModule=()=>nativeModulePromise??=import('./native/entry.mjs');
let manualCredentialEntry=false,nativeAuthFailure=null,captchaPending=false;
const nativeApi=globalThis.Capacitor?.isNativePlatform?.()?((...args)=>(nativeApiPromise??=nativeModule().then(module=>module.createNativeApi())).then(api=>api(...args))):null;
const cacheCopy=nativeApi?appCacheCopy:webCacheCopy;
// Query results and building preferences survive an App restart; credentials
// use native SecureVault; SchoolHttp Cookie jars remain in memory.
const appStorage=globalThis.localStorage;

// Keep authenticated controls out of the document until a session is confirmed.
// References live in inert templates while the standalone login page is active.
const authFragments=['authenticated-navigation','authenticated-actions'].map(id=>document.getElementById(id).content);
const authElements=new Map(authFragments.flatMap(fragment=>[...fragment.querySelectorAll('[id]')].map(el=>[el.id,el])));
const $=id=>document.getElementById(id)||authElements.get(id),storageKey='cev-complete-v1';
function mountBuildingPicker(trigger){
  const input=$('building'),panel=document.createElement('div'),options=document.createElement('div');
  panel.id=trigger.id+'-menu';
  panel.className='building-option-menu';
  options.setAttribute('role','menu');
  options.setAttribute('aria-label','教学楼');
  panel.append(options);
  trigger.setAttribute('aria-haspopup','menu');
  trigger.setAttribute('aria-controls',panel.id);
  const pop=createOriginPop(trigger,panel,{
    triggerName:trigger.firstElementChild,triggerArrow:trigger.lastElementChild,
    selectedName:()=>options.querySelector('[aria-checked="true"] span:first-child')
  });
  const open=keyboard=>{
    if(input.disabled||!input.options.length)return;
    const buildings=orderedRoomBuildings([...input.options].map(option=>({value:option.value,text:option.text})));
    options.replaceChildren(...buildings.map(building=>{
      const row=document.createElement('button'),name=document.createElement('span'),check=document.createElement('span');
      row.type='button';row.tabIndex=-1;row.dataset.building=building.value;
      row.setAttribute('role','menuitemradio');
      row.setAttribute('aria-checked',String(building.value===input.value));
      name.textContent=building.text;check.textContent='✓';check.setAttribute('aria-hidden','true');
      row.append(name,check);
      return row;
    }));
    pop.open({focus:keyboard?options.querySelector('[aria-checked="true"]')||options.firstElementChild:null});
  };
  trigger.addEventListener('click',event=>{if(pop.isOpen())pop.close(true);else open(event.detail===0);});
  trigger.addEventListener('keydown',event=>{
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(!pop.isOpen())open(true);}
  });
  options.addEventListener('click',event=>{
    const row=event.target.closest('button');if(!row)return;
    if(!input.disabled&&input.value!==row.dataset.building){
      options.querySelector('[aria-checked="true"]')?.setAttribute('aria-checked','false');
      row.setAttribute('aria-checked','true');
      input.value=row.dataset.building;
      input.dispatchEvent(new CustomEvent('change',{bubbles:true,detail:{afterMenu:true}}));
    }
    pop.close(true);
  });
  options.addEventListener('keydown',event=>{
    const rows=[...options.children],index=rows.indexOf(document.activeElement);
    const next={ArrowDown:(index+1)%rows.length,ArrowUp:(index+rows.length-1)%rows.length,Home:0,End:rows.length-1}[event.key];
    if(event.key==='Tab'){pop.close(true);return;}
    if(next!==undefined){event.preventDefault();rows[next].focus();}
  });
}
mountBuildingPicker($('desktop-building-picker'));
document.addEventListener('classroom-controls-mounted',()=>{
  const trigger=$('mobile-building-picker');
  if(trigger&&!trigger.hasAttribute('aria-controls'))mountBuildingPicker(trigger);
});
function syncBuildingPickers(){
  const input=$('building'),name=input.selectedOptions[0]?.textContent||'教学楼';
  for(const id of ['desktop-building-picker','mobile-building-picker']){
    const button=$(id);if(!button)continue;
    if(button.firstElementChild.textContent!==name)button.firstElementChild.textContent=name;
    const label=`选择教学楼：${name}`,disabled=input.disabled||!input.options.length;
    if(button.getAttribute('aria-label')!==label)button.setAttribute('aria-label',label);
    if(button.disabled!==disabled)button.disabled=disabled;
  }
}
let addingAccount=false,loginBusy=false;
let apiBase='';
const accountSidebar=createAccountSidebar({dialog:$('account-dialog'),trigger:$('account-toggle')});
const pageViews=['classrooms','timetable','exams'];
const requestedView=location.pathname.slice(1);
function route(path){if(location.pathname+location.search!==path)history.replaceState(null,'',path);}
function mountAuthShell(connected){
  if(!document.body)return;
  document.body.classList.toggle('login-screen',!connected);
  if(connected){
    $('desktop-sidebar').prepend($('app-navigation'));
    document.body.append($('account-dialog'));
    document.dispatchEvent(new Event('appearance-controls-mounted'));
  }else{
    closeOriginPop();
    authFragments[0].append($('app-navigation'));
    accountSidebar.close();authFragments[1].append($('account-dialog'));
  }
}
let config,periods={},minimum=1,cacheMode=false,lastComplete=null;
const roomQueue=createRoomRefreshQueue(),roomPlans=new Map(),roomFailures=new Set();
let roomEpoch=0,roomCacheFrame=null;
let sessionConfirmed=false,queryRefresh,roomBusy=false;
const resultCache=createQueryCache(appStorage);
let backgroundHintRead=0;
async function readNativeBackground(expected=config){
  if(!nativeApi||!expected?.connected)return;
  const hintRead=++backgroundHintRead;
  try{
    const module=await nativeModule(),{result,health,roomWeek}=await module.backgroundRefresh.read({account:expected.account});
    if(config!==expected)return;
    const merged=module.mergeBackgroundResults(appStorage,resultCache,expected,result,roomWeek);
    if(merged.rooms&&!roomBusy)showCache();
    if(merged.exams)exams.adoptCache();
    timetable.adoptCache?.();
    queryRefresh?.adopt({classrooms:roomCacheTime(),timetable:timetable.completedAt(),exams:exams.completedAt()});
    if(merged.backgroundAt){const text='后台更新于 '+datedCacheTime(merged.backgroundAt);if($('status').textContent!=='正在确认登录')$('status').textContent=text;syncMobileLayout();classrooms.refreshTime?.();}
    if(health){const guide=await module.reminders.guideStatus();if(config===expected&&hintRead===backgroundHintRead)showBackgroundHint(health,guide);}
  }catch{/* A missing background result cannot prevent foreground queries. */}
}
let nativeReminderUI;
function showBackgroundHint(health,guide){
 let hint=$('background-limit-hint');
 if(!hint){
   hint=document.createElement('button');hint.id='background-limit-hint';hint.type='button';hint.className='x-tbtn x-help';
   hint.textContent='后台可能被系统限制';
   hint.addEventListener('click',event=>{void nativeReminderUI?.openGuide(event.currentTarget).catch(()=>{});});
 }
 const target=desktopPreference?.matches?$('updated').parentElement:$('mobile-room-update');
 if(target&&hint.parentElement!==target)target.append(hint);
 hint.hidden=!health.enabled||(guide.battery&&guide.notifications&&guide.exact&&guide.configured&&health.missedRuns<3);
}
globalThis.addEventListener('reminder-guide-configured',({detail})=>{
  if(detail?.configured&&detail.battery&&detail.notifications&&detail.exact&&$('background-limit-hint'))$('background-limit-hint').hidden=true;
  void readNativeBackground();
});
globalThis.addEventListener('school-login-confirming',()=>{if(config?.connected){$('status').textContent='正在确认登录';$('status').setAttribute('aria-busy','true');}});
function configureNativeBackground(){
  if(nativeApi&&sessionConfirmed&&config?.account){const account=config.account,building=$('building').value;nativeModule().then(m=>m.backgroundRefresh.configure({account,building})).catch(()=>{});}
}
let nativeReminderPanels;
async function readNativeReminder(){
  if(!nativeApi||!sessionConfirmed||!config?.connected)return;
  try{
    const module=await nativeModule();if(!module.reminders?.consumeTap)return;
    await readNativeBackground(config);
    const {target}=await module.reminders.consumeTap();if(!target||!pageViews.includes(target.view))return;
    await accountSidebar.close();
    for(const dialog of document.querySelectorAll('dialog[open]'))await new Promise(resolve=>{dialog.addEventListener('close',resolve,{once:true});const event=new Event('cancel',{cancelable:true});if(dialog.dispatchEvent(event))dialog.close();});
    selectView(target.view);
    const panels=nativeReminderPanels??=createTimetablePanels({weekDates,termWeeks,shortLocation,coursePalette}),trigger=$(`tab-${target.view}`);
    if(target.view==='classrooms'){
      if(target.building&&config.buildings.some(b=>b.value===target.building))$('building').value=target.building;
      if(target.date&&target.date>=config.minDate&&target.date<=config.maxDate){$('date').value=target.date;
        if(validSnapshot(readCache()[key()]))showCache();else{lastComplete=null;periods={};cacheMode=false;setUpdatedCopy('该日期没有完整缓存');render();}
      }
      if(target.favoritesOnly)classrooms.onlyFavorites?.(true);
    }else if(target.view==='timetable'&&target.course){
      const data=resultCache.get(config,'timetable');if(data){const course=data.courses.find(c=>c.name===target.course.name&&JSON.stringify(c.periods)===JSON.stringify(target.course.periods))||target.course;panels.openCourse({course,data,config,week:target.week||config.week,trigger});}
    }else if(target.view==='exams'&&target.exam){const data=resultCache.get(config,'exams');const exam=data?.exams.find(e=>e.name===target.exam.name&&e.kind===target.exam.kind)||target.exam;panels.openExam({exam,date:target.date,weekday:'',label:'考试安排',trigger});}
  }catch{error('上次打开提醒详情未完成，请从对应页面查看');}
}
const querySuccess=view=>queryRefresh?.success(view);
const queryFailure=error=>queryRefresh?.failure(error);
const manualRefresh=()=>{error('');queryRefresh?.manual();};
let activeView=pageViews.includes(requestedView)?requestedView:'classrooms';
let configGeneration=0,configController;
const timetable=createTimetable({api,onAuthRequired:requireConnection,onReconnect:showLogin,cache:resultCache,cacheLabel:cacheCopy,onQuerySuccess:querySuccess,onQueryError:queryFailure,onManualRefresh:manualRefresh});
const exams=createExams({api,onAuthRequired:requireConnection,cache:resultCache,onQuerySuccess:querySuccess,onQueryError:queryFailure,onManualRefresh:manualRefresh,calendar:!nativeApi});
const classrooms=createClassroomsView();
queryRefresh=createQueryRefresh({
  ...(nativeApi?{order:values=>[activeView,...['timetable','exams','classrooms'].filter(view=>view!==activeView)].filter(view=>values.includes(view)),beforeBurst:values=>nativeApi('/api/query-burst',{views:values,view:activeView},null,apiBase),onSettled:view=>nativeApi('/api/query-complete',{view},null,apiBase)}:{}),
  load:view=>!sessionConfirmed||!$('login-section').hidden?{skipped:true}:view==='classrooms'
    ?activeView==='classrooms'?refresh():{skipped:true}
    :view==='timetable'?timetable.load(true):exams.load(true),
  onDayChange:()=>init(),
  onBlocked:()=>{error('学校查询未完成，自动刷新已暂停。请查看对应页面的提示，处理后手动刷新。');},
});
// No account identifiers, request bodies or credentials enter these counters.
globalThis.__cevQueryStats=()=>queryRefresh.stats();
const views=['classrooms','timetable','exams'];
// Q2: vivo Chrome accepts the syntax but did not render displacement in QA.
// Keep the approved blur fallback; do not equate CSS.supports with visibility.
const glassIndicator=$('app-navigation').querySelector('.x-ind');
const desktopPreference=globalThis.matchMedia?.('(min-width:900px)');
const mobileTabs=$('app-navigation').querySelector('.x-tabs');
const safeArea=$('app-safe-area');
const mobileTabHeight=44,mobileTabDuration=240;
let mobileChromeFrame=null,lastMobileY=0,tabRevealY=0,mobileTabMotion,mobileTabEasing,roomChrome;
function mobileTabOffset(){
  if(!mobileTabMotion)return document.body.classList.contains('mobile-tabs-collapsed')?0:mobileTabHeight;
  const {animation,from,to}=mobileTabMotion;
  if(animation.playState==='finished')return to;
  return from+(to-from)*(animation.effect.getComputedTiming().progress??0);
}
function setMobileTabsCollapsed(collapsed,{animate=true}={}){
  const body=document.body;
  if(body.classList.contains('mobile-tabs-collapsed')===collapsed&&(animate||!mobileTabMotion))return;
  const from=mobileTabOffset(),to=collapsed?0:mobileTabHeight;
  mobileTabMotion?.room?.animation.cancel();
  mobileTabMotion?.animation.cancel();mobileTabMotion=null;
  body.classList.toggle('mobile-tabs-collapsed',collapsed);
  if(!animate||viewMotionPreference?.matches||!mobileTabEasing||from===to)return;
  const frame=height=>({transform:`translateY(${height-mobileTabHeight}px)`,opacity:height/mobileTabHeight});
  const animation=mobileTabs.animate([frame(from),frame(to)],{duration:mobileTabDuration,easing:mobileTabEasing});
  mobileTabMotion={animation,from,to};
  animation.onfinish=()=>{
    if(mobileTabMotion?.animation!==animation)return;
    mobileTabMotion=null;scheduleMobileChrome();
  };
}
function followMobileTabs(y){
  if(!roomChrome)return;
  // The layout pass caches the sticky bounds. Scrolling only offsets the painted block.
  const {sticky,top,bottom,height,safe}=roomChrome;
  const stickAt=offset=>Math.min(Math.max(top-y,safe+offset),bottom-y-height);
  const translate=offset=>offset?`translateY(${offset}px)`:'';
  const motion=mobileTabMotion;
  let transform;
  if(motion&&stickAt(mobileTabHeight)-stickAt(0)===mobileTabHeight){
    if(motion.room?.sticky!==sticky){
      motion.room?.animation.cancel();
      const animation=sticky.animate({transform:[translate(motion.from)||'none',translate(motion.to)||'none']},
        {duration:mobileTabDuration,easing:mobileTabEasing});
      if(motion.animation.startTime!==null)animation.startTime=motion.animation.startTime;
      motion.room={sticky,animation};
    }
    transform=translate(motion.to);
  }else{
    if(motion?.room){motion.room.animation.cancel();motion.room=null;}
    transform=translate(stickAt(mobileTabOffset())-stickAt(0));
  }
  if(sticky.style.transform!==transform)sticky.style.transform=transform;
}
function syncMobileChrome(){
  const body=document.body;
  const mobile=!desktopPreference?.matches&&body.classList.contains('mobile-connected');
  const y=mobile?Math.max(0,scrollY):0;
  safeArea.classList.toggle('is-scrolled',y>0);
  if(mobile&&classrooms.isDraggingTime()){
    tabRevealY=y;
  }else if(!y){
    setMobileTabsCollapsed(false,{animate:mobile});
    tabRevealY=0;
  }else if(y<lastMobileY){
    setMobileTabsCollapsed(false);
    tabRevealY=y;
  }else if(y-tabRevealY>8&&!mobileTabs.querySelector(':focus-visible')){
    setMobileTabsCollapsed(true);
  }
  lastMobileY=y;
  if(mobile){followMobileTabs(y);if(mobileTabMotion)scheduleMobileChrome();}
}
function scheduleMobileChrome(){
  if(mobileChromeFrame!==null)return;
  mobileChromeFrame=requestAnimationFrame(()=>{
    mobileChromeFrame=null;
    syncMobileChrome();
  });
}
globalThis.addEventListener('scroll',scheduleMobileChrome,{passive:true});
mobileTabs.addEventListener('focusin',()=>{
  if(!document.body.classList.contains('mobile-tabs-collapsed'))return;
  tabRevealY=lastMobileY=Math.max(0,scrollY);
  setMobileTabsCollapsed(false);scheduleMobileChrome();
});
let desktopLayout=false,desktopView='';
const scheduleAxis=createScheduleAxis();
function syncDesktopLayout(){
  if(!document.body)return;
  const next=Boolean(desktopPreference?.matches&&config?.connected&&$('login-section').hidden);
  scheduleAxis.show(Boolean(config?.connected&&$('login-section').hidden&&activeView!=='exams'));
  if(next===desktopLayout&&desktopView===activeView){syncMobileLayout();return;}
  const focus=document.activeElement;
  desktopLayout=next;desktopView=activeView;document.body.classList.toggle('desktop-timetable',next);
  $('desktop-exams-tools').hidden=!(next&&activeView==='exams');
  if(next&&activeView==='exams'){
    $('desktop-exams-tools').append($('exams-tools'));
    $('exam-refresh-slot').append($('exams-refresh'));
    $('exam-query-slot').append($('exams-query-status'));
    $('exam-source-slot').append($('exams-source'));
  }else{
    $('exams-panel').insertBefore($('exams-tools'),$('exam-desktop'));
    $('exam-mobile-actions').append($('exams-refresh'));
    $('exams-panel').insertBefore($('exams-query-status'),$('exams-results'));
    $('exams-panel').append($('exams-source'));
  }
  if(next&&activeView==='classrooms')$('desktop-classroom-tools').append($('classroom-tools'));
  else $('workspace').insertBefore($('classroom-tools'),$('classroom-grid-card'));
  $('desktop-classroom-tools').hidden=!(next&&activeView==='classrooms');
  $('desktop-timetable-tools').hidden=!(next&&activeView==='timetable');
  $('desktop-arrangements').hidden=!(next&&activeView==='timetable');
  if(next&&activeView==='timetable'){
    $('desktop-timetable-tools').append($('timetable-tools'));
    $('desktop-arrangements').append($('timetable-arrangements'));
  }else{
    $('timetable-card').insertBefore($('timetable-tools'),$('timetable-results'));
    $('timetable-panel').append($('timetable-arrangements'));
  }
  syncMobileLayout();
  if(focus?.isConnected&&document.activeElement!==focus)focus.focus({preventScroll:true});
}

let mobileHeightReady=false,mobileViewport='',mobileStatusHome;
function syncMobileTimetableToolbar(){
  if(!document.body)return;
  const enabled=!desktopPreference?.matches&&config?.connected&&$('login-section').hidden;
  let row=$('timetable-mobile-sync');
  if(enabled&&!row){
    row=document.createElement('div');row.id='timetable-mobile-sync';
    row.innerHTML='<div class="tt-sync-copy"><span id="timetable-mobile-status"></span><span id="timetable-sync-stamp" class="x-help"></span></div><div id="timetable-mobile-actions"></div>';
    $('timetable-panel').insertBefore(row,$('timetable-next'));
    document.dispatchEvent(new Event('timetable-controls-mounted'));
  }
  if(!row)return;
  row.hidden=!enabled;
  const bar=$('timetable-tools').querySelector('.x-bar'),refresh=$('timetable-refresh'),bell=document.querySelector('[data-reminder-bell="timetable"]');
  if(enabled){$('timetable-mobile-actions').append(refresh);if(bell)$('timetable-mobile-actions').append(bell);}
  else{if(bell?.parentElement!==bar)bar.append(refresh,...(bell?[bell]:[]));else bar.insertBefore(refresh,bell);}
  if(enabled&&activeView==='timetable'){
    mobileStatusHome??={parent:$('status').parentNode,next:$('status').nextSibling};
    $('timetable-mobile-status').append($('status'));
  }else if(mobileStatusHome){mobileStatusHome.parent.insertBefore($('status'),mobileStatusHome.next);mobileStatusHome=null;}
}
function syncMobileLayout(){
  syncMobileTimetableToolbar();
  if(!document.body||desktopPreference?.matches)return;
  const connected=Boolean(config?.connected&&$('login-section').hidden);
  if(connected!==document.body.classList.contains('mobile-connected')){
    document.body.classList.toggle('mobile-connected',connected);
    scheduleMobileChrome();
  }
  if(!connected)return;
  mobileTabEasing??=getComputedStyle(document.documentElement).getPropertyValue('--ez').trim();
  const workspace=$('workspace');
  let feedback=$('mobile-room-feedback');
  if(!feedback){feedback=document.createElement('div');feedback.id='mobile-room-feedback';feedback.innerHTML='';workspace.insertBefore(feedback,$('classroom-grid-card'));}
  feedback.append($('room-status'),$('room-error'));
  workspace.insertBefore(feedback,$('classroom-grid-card'));
  if(activeView==='classrooms'){feedback.prepend($('status'));if($('background-limit-hint'))$('mobile-room-update')?.append($('background-limit-hint'));}
  updateRoomProgress();
  const viewport=`${innerWidth}|${innerHeight}`;
  if(viewport!==mobileViewport){mobileViewport=viewport;mobileHeightReady=false;}
  if(!mobileHeightReady){
    const measure=(id,selector)=>{
      const panel=$(id),hidden=panel.hidden,style=panel.getAttribute('style');
      if(hidden){panel.hidden=false;Object.assign(panel.style,{position:'absolute',top:'0',left:'0',width:'100%',visibility:'hidden',pointerEvents:'none'});}
      const row=panel.querySelector(selector),grid=panel.querySelector('.x-grid');
      const top=row?row.getBoundingClientRect().top+scrollY:grid?grid.getBoundingClientRect().top+scrollY+44:null;
      if(hidden){panel.hidden=true;panel.style.cssText=style||'';}
      return top;
    };
    const tt=measure('timetable-panel','.tt-pager-current .x-p.tt-start-1'),room=measure('classrooms-panel','.mobile-room-page .x-p.tt-start-1');
    if(room!==null&&(tt!==null||innerWidth<340)){
      const probe=document.createElement('div');probe.style.cssText='position:fixed;visibility:hidden;pointer-events:none;height:100dvh;padding-bottom:env(safe-area-inset-bottom);box-sizing:content-box';document.body.append(probe);
      const computed=getComputedStyle(probe),height=CSS.supports('height','100dvh')?parseFloat(computed.height):globalThis.visualViewport?.height||innerHeight,safe=parseFloat(computed.paddingBottom)||0;probe.remove();
      const forTop=top=>Math.max(48,Math.min(58,(height-safe-top-20)/8));
      document.body.style.setProperty('--mobile-period-height',`${Math.min(forTop(tt??room),forTop(room))}px`);
      document.body.dataset.mobileGridTops=JSON.stringify({timetable:tt,classrooms:room,viewport:height,safeBottom:safe});mobileHeightReady=true;
    }
  }
  const host=$('shared-schedule-axis'),panel=$(`${activeView}-panel`);
  const grid=panel?.querySelector('.tt-pager-current .x-grid,.mobile-room-page .x-grid');
  roomChrome=null;
  if(grid&&!host.hidden){
    const root=document.querySelector('.x-panes').getBoundingClientRect(),r=grid.getBoundingClientRect();
    const heading=activeView==='classrooms'?44:0;
    host.style.top=`${r.top-root.top-heading}px`;
    if(activeView==='classrooms'){
      const sticky=$('classroom-grid').querySelector('.mobile-room-sticky');
      if(sticky){
        const bounds=$('classroom-grid').getBoundingClientRect(),y=scrollY;
        roomChrome={sticky,top:bounds.top+y,bottom:bounds.bottom+y,height:sticky.getBoundingClientRect().height,
          safe:parseFloat(getComputedStyle(document.querySelector('main')).paddingTop)||0};
        scheduleMobileChrome();
      }
    }
  }
}
function restoreMobileLayout(){
  if(!document.body||!desktopPreference?.matches)return;
  document.body?.classList.remove('mobile-connected');document.body?.style.removeProperty('--mobile-period-height');
  roomChrome=null;
  scheduleMobileChrome();
  const tools=$('classroom-tools');if($('room-status').parentElement!==tools){tools.prepend($('room-status'),$('room-error'));}
  $('shared-schedule-axis').style.removeProperty('top');mobileHeightReady=false;
}
desktopPreference?.addEventListener('change',()=>{restoreMobileLayout();syncMobileLayout();});
globalThis.addEventListener?.('resize',()=>{if(!desktopPreference?.matches){mobileHeightReady=false;syncMobileLayout();timetable.refreshLocal();exams.refreshLocal?.();classrooms.refreshTime();}});
if(globalThis.ResizeObserver){
  const mobileObserver=new ResizeObserver(()=>{if(!classrooms.isDraggingTime())syncMobileLayout();});
  mobileObserver.observe($('timetable-results'));mobileObserver.observe($('classroom-grid'));
  mobileObserver.observe(document.querySelector('main'),{box:'border-box'});
  document.addEventListener('lostpointercapture',event=>{
    if(!desktopPreference?.matches&&event.target.matches('#shared-schedule-axis [data-room-time-handle]'))syncMobileLayout();
  },{passive:true});
}
desktopPreference?.addEventListener('change',syncDesktopLayout);
function showLogin(){
  if(loginBusy)return;
  queryRefresh.stop();
  clearViewMotion();classrooms.cancel();stopRooms();timetable.cancel();exams.cancel();
  addingAccount=Boolean(config?.connected);clearLoginFields();error('');
  $('login-back').hidden=!addingAccount;$('login-section').hidden=false;
  for(const view of views)$(`${view}-panel`).hidden=true;
  showAccounts();syncDesktopLayout();mountAuthShell(false);
  route(addingAccount?'/login?add=1':'/login');scrollTo({top:0,behavior:'instant'});
}
let viewMotion=[];
let departingView;
let viewSwitchTimer=null;
const viewScrollPositions=new Map();
const viewMotionPreference=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
viewMotionPreference?.addEventListener('change',event=>{if(event.matches)clearViewMotion();});
function clearViewMotion(){
  if(viewSwitchTimer!==null){clearTimeout(viewSwitchTimer);viewSwitchTimer=null;}
  for(const view of views){
    $(`${view}-panel`).style?.removeProperty('visibility');
    $(`tab-${view}`).setAttribute('aria-selected',String(view===activeView));$(`tab-${view}`).tabIndex=view===activeView?0:-1;
  }
  for(const {animation} of viewMotion)animation.cancel();
  viewMotion=[];
  departingView?.remove();departingView=null;
}
function captureDepartingView(){
  if(viewMotionPreference?.matches)return;
  const source=$(`${activeView}-panel`);if(!source||source.hidden)return;
  const rect=source.getBoundingClientRect();if(!rect.width||!rect.height)return;
  const clone=source.cloneNode(true),originals=[source,...source.querySelectorAll('[id]')],copies=[clone,...clone.querySelectorAll('[id]')];
  const descendants=[...source.querySelectorAll('*')],clonedDescendants=[...clone.querySelectorAll('*')];
  const frozenProperties=['display','visibility','font','font-size','font-weight','line-height','color','background-color','padding','margin','gap','grid-template-columns','grid-template-rows','align-items','justify-content','flex-direction','overflow','white-space'];
  descendants.forEach((element,i)=>{const style=getComputedStyle(element);for(const property of frozenProperties)clonedDescendants[i].style.setProperty(property,style.getPropertyValue(property));});
  for(let i=0;i<copies.length;i++){
    const style=getComputedStyle(originals[i]);
    for(const property of style)copies[i].style.setProperty(property,style.getPropertyValue(property));
    copies[i].removeAttribute('id');
  }
  clone.removeAttribute('role');clone.removeAttribute('aria-labelledby');clone.setAttribute('aria-hidden','true');clone.setAttribute('data-view-exit','');clone.inert=true;
  Object.assign(clone.style,{position:'fixed',left:`${rect.left}px`,top:`${rect.top}px`,width:`${rect.width}px`,height:`${rect.height}px`,margin:'0',pointerEvents:'none',zIndex:'3',transform:'none',opacity:'1',filter:'none'});
  document.body.append(clone);departingView=clone;
  if(!desktopPreference?.matches){
    clone.scrollLeft=source.scrollLeft;clone.scrollTop=source.scrollTop;
    descendants.forEach((element,i)=>{clonedDescendants[i].scrollLeft=element.scrollLeft;clonedDescendants[i].scrollTop=element.scrollTop;});
  }
  const exit=clone.animate([{opacity:1,filter:'blur(0px)'},{opacity:0,filter:'blur(10px)'}],{duration:160,easing:'cubic-bezier(.32,.72,0,1)',fill:'forwards'});
  viewMotion.push({animation:exit});exit.finished.then(()=>{clone.remove();if(departingView===clone)departingView=null;},()=>{});
}
function animateView(previous,view,direction){
  const incoming=$(`${view}-panel`);
  if(incoming.hidden||!incoming.animate||viewMotionPreference?.matches)return;
  {
    const options={duration:360,easing:'cubic-bezier(.32,.72,0,1)'};
    const targets=[incoming,...incoming.querySelectorAll('.x-glass')].filter((element,i)=>i===0||!element.parentElement.closest('.x-glass')).slice(0,7);
    targets.forEach((target,i)=>{
      const animation=target.animate(i===0?[{opacity:0,filter:'blur(12px)'},{opacity:1,filter:'blur(0px)'}]:[{opacity:0},{opacity:1}],{...options,delay:i===0?0:(i-1)*40,fill:'backwards'});
      viewMotion.push({animation,panel:incoming});animation.finished.then(()=>{animation.cancel();viewMotion=viewMotion.filter(item=>item.animation!==animation);},()=>{});
    });
    return;
  }
}
const accountBook=createAccountBook();let bookGeneration=0;
let privacyPanels;
const privacyCopy=$('privacy-copy').content.textContent;
const privacyDetails=document.createElement('details');privacyDetails.className='privacy-details';
const privacySummary=document.createElement('summary');privacySummary.textContent='账号和密码怎么保存';
const privacyText=document.createElement('p');privacyText.className='x-help';privacyText.textContent=privacyCopy;
privacyDetails.append(privacySummary,privacyText,$('clear-accounts'));$('account-management').append(privacyDetails);
$('login-privacy-more').addEventListener('click',event=>{
  privacyPanels??=createTimetablePanels({focusFallback:()=>$('login-privacy-more')});
  privacyPanels.openInfo({title:'账号和密码怎么保存',text:privacyCopy,trigger:event.currentTarget});
});
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function setUpdatedCopy(value){if(desktopPreference?.matches)$('updated').innerHTML=sidebarTextHtml(value);else $('updated').textContent=value;}
const key=()=>`${$('date').value}|${$('building').value}`;
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

async function api(path,body,signal,timeout=45000,base=apiBase){
  const account=config?.account;
  const timer=AbortSignal.timeout(timeout);
  const combined=signal?AbortSignal.any([signal,timer]):timer;
  try{
    queryRefresh?.record(path.split('/').at(-1));
    const value=nativeApi?await nativeApi(path,body,combined,base):await readJson(await fetch((base||'/api')+path.slice(4),{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store',signal:combined}));
    if(value.profile?.name&&config?.connected&&account===config.account&&base===apiBase){config.name=value.profile.name;updateProfileHeader(config);accountBook.updateProfile(account,{name:value.profile.name}).catch(()=>{});}
    if(nativeApi&&value.configuration&&value.configuration.account===config?.account){
      const next=value.configuration,changed=next.schoolDate!==config.schoolDate||JSON.stringify(next.defaults)!==JSON.stringify(config.defaults);
      Object.assign(config,next);resultCache.activate(config);
      if(changed){timetable.configure(config);exams.configure(config);}
      if($('status').textContent==='正在确认登录'){$('status').textContent='';$('status').setAttribute('aria-busy','false');}
      const {configuration,...result}=value;return result;
    }
    if(nativeApi&&['day','timetable','exams'].includes(path.split('/').at(-1))&&$('status').textContent==='正在确认登录'){$('status').textContent='';$('status').setAttribute('aria-busy','false');}
    return value;
  }
  catch(error){if(nativeApi&&error.account){nativeAuthFailure={account:error.account,message:error.message};captchaPending=error.needsCaptcha===true;}if(timer.aborted)throw new QueryError('请求超时，请检查连接后重试','TIMEOUT');if(error instanceof TypeError)throw new QueryError('无法连接网站，请检查网络','NETWORK');throw error;}
}
function error(message){const inLogin=!$('login-section').hidden;for(const id of ['error','login-error']){$(id).textContent=message;$(id).hidden=!message||(id==='login-error'?!inLogin:inLogin);}$('login-verify').hidden=!inLogin||!message?.includes('验证码');}
function roomError(message){$('room-error').textContent=message;$('room-error').hidden=!message;}
function cancelInit(){configGeneration++;configController?.abort();configController=null;}
function stopRooms(){
  cancelRoomCachePaint();
  roomEpoch++;roomQueue.clear();roomPlans.clear();roomFailures.clear();roomBusy=false;
  if($('background-limit-hint'))$('background-limit-hint').hidden=true;
  $('refresh').disabled=!config?.connected;$('cancel').hidden=true;
}
function requireConnection(){
  if(!sessionConfirmed&&!config?.connected)return;
  queryRefresh.stop();sessionConfirmed=false;resultCache.deactivate(config?.account);
  clearViewMotion();classrooms.cancel();
  cancelInit();
  config={...config,connected:false};stopRooms();timetable.setConnected(false);exams.setConnected(false);
  $('login-section').hidden=false;$('status').textContent='学校登录已失效，请重新连接';
  if(nativeAuthFailure){$('account').value=nativeAuthFailure.account;error(nativeAuthFailure.message);$('login-button').textContent=captchaPending?'重新登录':'登录';nativeAuthFailure=null;}else error('学校登录已失效，请重新连接');syncDesktopLayout();
  $('workspace').hidden=true;
  for(const view of views)$(`${view}-panel`).hidden=true;
  $('status').setAttribute('aria-busy','false');
  for(const name of ['date','building','refresh'])$(name).disabled=true;
  addingAccount=false;$('login-back').hidden=true;mountAuthShell(false);route('/login');
}
function selectView(view){
  if(!config?.connected||!$('login-section').hidden)return;
  if(nativeApi)nativeApi('/api/request-view',{view},null,apiBase).catch(queryFailure);
  if(activeView===view){if(viewSwitchTimer!==null)clearViewMotion();return;}
  closeOriginPop();
  if(!desktopPreference?.matches&&config?.connected&&document.body){
    clearViewMotion();const previous=activeView;
    viewScrollPositions.set(previous,scrollY);
    captureDepartingView();
    const old=$(`${previous}-panel`);old.style.visibility='hidden';
    for(const name of views){$(`tab-${name}`).setAttribute('aria-selected',String(name===view));$(`tab-${name}`).tabIndex=name===view?0:-1;}
    const commit=()=>{
      viewSwitchTimer=null;
      const root=document.documentElement,minimum=root.style.minHeight;
      root.style.minHeight=`${Math.max(scrollY,viewScrollPositions.get(view)||0)+innerHeight}px`;
      commitView(view,previous);old.style.removeProperty('visibility');
      scrollTo({top:viewScrollPositions.get(view)||0,behavior:'instant'});
      root.style.minHeight=minimum;
      animateView(previous,view,0);
    };
    if(viewMotionPreference?.matches)commit();else viewSwitchTimer=setTimeout(commit,160);
    return;
  }
  clearViewMotion();const previous=activeView,direction=views.indexOf(view)>views.indexOf(previous)?1:-1;
  captureDepartingView();
  commitView(view,previous);animateView(previous,view,direction);
}
function commitView(view,previous){
  if(view!=='classrooms')classrooms.cancel();
  if(view!=='timetable')timetable.cancel({query:false});
  if(view!=='exams')exams.cancel({query:false});
  activeView=view;
  route('/'+view);
  for(const name of views){
    $(`${name}-panel`).hidden=name!==view||!config?.connected;
    $(`tab-${name}`).setAttribute('aria-selected',String(name===view));
    $(`tab-${name}`).tabIndex=name===view?0:-1;
  }
  syncDesktopLayout();
  if(view==='timetable')timetable.refreshLocal();
  if(view==='classrooms'){classrooms.refreshTime();void refresh();}
  if(view==='exams')exams.refreshLocal?.();
}

// P12 uses the existing border only; never a moving card or an outer glow.
const edgePreference=globalThis.matchMedia?.('(min-width:900px) and (hover:hover) and (pointer:fine)');
let edgeCard;
function clearEdgeLight(){edgeCard?.classList.remove('has-edge-light');edgeCard=null;}
function moveEdgeLight(event){
  if(viewMotionPreference?.matches){clearEdgeLight();return;}
  const card=event.target.closest('.x-glass');
  if(card!==edgeCard){clearEdgeLight();edgeCard=card;}
  if(!card)return;
  if(getComputedStyle(card).position==='static')card.style.position='relative';
  card.classList.add('has-edge-light');const rect=card.getBoundingClientRect();
  card.style.setProperty('--edge-x',`${event.clientX-rect.left}px`);card.style.setProperty('--edge-y',`${event.clientY-rect.top}px`);
}
function syncEdgeLight(){
  if(edgePreference?.matches)document.addEventListener('pointermove',moveEdgeLight);
  else{document.removeEventListener('pointermove',moveEdgeLight);clearEdgeLight();}
}
document.addEventListener('pointerout',event=>{if(!event.relatedTarget)clearEdgeLight();});
edgePreference?.addEventListener('change',syncEdgeLight);
syncEdgeLight();
viewMotionPreference?.addEventListener('change',clearEdgeLight);
function accountNotice(message){$('account-notice').textContent=message;$('account-notice').hidden=!message;}
function syncAccountChips(){document.querySelectorAll('[data-account]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.account===$('saved-account').value)));}
function resetPasswordVisibility(){document.querySelectorAll('[data-password]').forEach(button=>{const input=$(button.dataset.password);input.type='password';button.setAttribute('aria-pressed','false');button.setAttribute('aria-label',`显示${input.id==='vpn-password'?' VPN 密码':'教务密码'}`);});}
function clearLoginFields(){bookGeneration++;resetPasswordVisibility();for(const id of ['account','vpn-password','jw-password'])$(id).value='';$('remember-account').checked=!$('remember-account').disabled;$('saved-account').value='';syncAccountChips();$('forget-account').disabled=true;}
const maskedAccount=account=>account.length>6?account.slice(0,4)+'****'+account.slice(-2):'*'.repeat(Math.max(0,account.length-2))+account.slice(-2);
function updateProfileHeader(value){
  for(const host of [$('app-navigation'),$('account-actions')])for(const avatar of host.querySelectorAll('[data-avatar]'))avatar.innerHTML=avatarHtml(value.name);
  $('account-name').textContent=value.name||'学校账号';$('account-number').textContent=maskedAccount(value.account||'');
}
async function showAccounts(selected=''){
  try{
    const accounts=await accountBook.list();
    const profiles=await Promise.all(accounts.map(account=>accountBook.profile(account)));
    $('saved-accounts').hidden=accounts.length===0;
    $('saved-account').replaceChildren(new Option('请选择学号',''),...accounts.map(account=>new Option(account,account)));
    $('saved-account').value=accounts.includes(selected)?selected:'';
    $('saved-account-chips').innerHTML=accounts.map(account=>`<button type="button" class="x-chip login-account" data-account="${esc(account)}" aria-pressed="${account===$('saved-account').value}"><span class="login-account-avatar" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg></span>${esc(maskedAccount(account))}</button>`).join('');
    $('account-delete-list').innerHTML=accounts.map((account,i)=>`<div class="account-entry"><button type="button" data-switch-account="${esc(account)}" aria-current="${account===config?.account}"><span class="account-avatar" aria-hidden="true">${avatarHtml(profiles[i].name)}</span><span class="account-entry-copy">${profiles[i].name?`<span>${esc(profiles[i].name)}</span>`:''}<small>${esc(maskedAccount(account))}</small></span>${account===config?.account?'<span class="account-check" aria-label="当前账号">✓</span>':''}</button><button class="x-tbtn" type="button" data-forget="${esc(account)}" aria-label="删除账号 ${esc(maskedAccount(account))}">删除</button><span class="account-delete-confirm" hidden><button class="x-tbtn" type="button" data-confirm-forget="${esc(account)}">确认</button><button class="x-tbtn" type="button" data-cancel-forget>取消</button></span></div>`).join('');
    $('forget-account').disabled=!$('saved-account').value;
    $('book-note').textContent=accounts.length?'选择已保存的学号，即可填入两套密码。':'首次填写后，可勾选记住；登录成功才会保存。';
  }catch(e){$('book-note').textContent=e.message;$('book-note').className='x-help';$('remember-account').checked=false;$('remember-account').disabled=true;}
}
const cacheStorageKey=account=>account?`${storageKey}:${encodeURIComponent(account)}`:storageKey;
function readCache(){try{return JSON.parse(appStorage.getItem(cacheStorageKey(config?.account))||'{}');}catch{return {};}}
function validSnapshot(value){const entries=Object.entries(value?.periods||{});return value&&Number.isFinite(Date.parse(value.completedAt))&&entries.length>0&&entries.every(([n,p])=>Number.isInteger(Number(n))&&Number(n)>=1&&Number(n)<=12&&p?.complete===true&&Array.isArray(p.rooms));}
function roomSnapshotTime(value,date){
  if(!validSnapshot(value))return;
  const requested=date===today()?remainingPeriods(Date.now()):Array.from({length:12},(_,i)=>i+1);
  if(!requested.length)return value.completedAt;
  const times=requested.map(n=>value.periods[n]?.complete===true?Date.parse(value.periods[n].checkedAt):NaN);
  return times.every(Number.isFinite)?new Date(Math.min(...times)).toISOString():undefined;
}
function roomCacheTime(){return roomSnapshotTime(readCache()[key()],$('date').value);}
function cancelRoomCachePaint(){
  if(roomCacheFrame===null)return;
  cancelAnimationFrame(roomCacheFrame);
  roomCacheFrame=null;
}
function showCache(value=readCache()[key()]){
  cancelRoomCachePaint();
  roomError('');
  lastComplete=validSnapshot(value)?value:null;
  periods=lastComplete?.periods||{};cacheMode=Boolean(lastComplete);
  updateRoomProgress();
  render();
}
function showRoomCacheAfterMenu(){
  cancelRoomCachePaint();
  roomCacheFrame=requestAnimationFrame(()=>{
    roomCacheFrame=requestAnimationFrame(()=>showCache());
  });
}
function saveCache(value,cacheKey=key()){
  try{
    const cache=readCache();cache[cacheKey]=value;
    const entries=Object.entries(cache).filter(([,item])=>item.date>=schoolWeekStart(today()))
      .sort((a,b)=>b[1].completedAt.localeCompare(a[1].completedAt)).slice(0,Math.max(8,(config?.buildings?.length||1)*8));
    appStorage.setItem(cacheStorageKey(config?.account),JSON.stringify(Object.fromEntries(entries)));
  }catch{/* Query remains valid if storage is unavailable. */}
}
function updateRoomProgress(){
  const building=$('building').value,plan=roomPlans.get(building);
  roomBusy=Boolean(plan);
  const progress=plan?`正在更新 ${plan.completed}/${plan.total} 天`:roomFailures.has(building)?'部分更新失败':'';
  const time=lastComplete?`${lastComplete.backgroundAt?'后台更新于':'更新于'} ${datedCacheTime(lastComplete.completedAt)}`:'';
  const copy=[time,progress].filter(Boolean).join(' · ');
  $('room-status').textContent=progress;
  $('room-status').dataset.phase=plan?'loading':progress?'failed':'complete';
  $('refresh').disabled=roomBusy||!sessionConfirmed;$('cancel').hidden=!roomBusy;
  setUpdatedCopy(copy||' ');
  if($('mobile-room-stamp'))$('mobile-room-stamp').textContent=copy;
  if($('mobile-room-refresh'))setRefreshButton($('mobile-room-refresh'),'空教室',roomBusy,sessionConfirmed);
}
function render(){
  const rows=classrooms.render({periods,minimum,date:$('date').value,building:$('building').selectedOptions[0]?.textContent||'',buildingValue:$('building').value,buildings:config?.buildings.filter(item=>item.value)||[],cacheMode,account:config?.account});
  syncBuildingPickers();
  syncMobileLayout();classrooms.refreshTime?.();
  if(!desktopPreference.matches)return;
  const done=Object.keys(periods).length;
  if(!rows.length){$('results').innerHTML=`<p class="empty">${!done?'尚无可确认的空闲结果':done<12?'正在查询，未查到的节次保持未知':'当前完整结果中没有符合条件的教室'}</p>`;return;}
  const building=$('building').value?$('building').selectedOptions[0]?.textContent:'';
  const body=rows.map(room=>`<tr><th scope="row" title="${esc(cleanRoomName(room.name))}">${esc(cleanLocation(roomLabel(cleanRoomName(room.name),building)))}</th>${room.spans.map(s=>{
    const pending=Array.from({length:s.end-s.start+1},(_,i)=>s.start+i).some(n=>!periods[n]);
    const state=s.matches?'空闲':s.free?`空闲但不足连续${minimum}节`:pending?'尚未查询，状态未知':'未返回空闲';
    return `<td colspan="${s.end-s.start+1}" class="${s.matches?'free':s.free?'short':pending?'pending':''}" title="第${s.start}至${s.end}节：${state}" aria-label="第${s.start}至${s.end}节：${state}">${s.free?(s.start===s.end?s.start:`${s.start}—${s.end}`):''}</td>`;
  }).join('')}</tr>`).join('');
  $('results').innerHTML=`<div class="table-wrap"><table><colgroup><col class="room-col">${'<col>'.repeat(12)}</colgroup><thead><tr><th rowspan="2">教室</th><th colspan="4">上午</th><th colspan="4">下午</th><th colspan="4">晚上</th></tr><tr>${Array.from({length:12},(_,i)=>`<th>${i+1}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
}
function setConfig(value,selectedDate,{cachedOnly=false,scheduleBackground=true}={}){
  queryRefresh.stop();stopRooms();sessionConfirmed=Boolean(value.connected&&!cachedOnly);
  clearViewMotion();
  $('status').setAttribute('aria-busy','false');
  config=value;$('login-section').hidden=Boolean(value.connected);$('workspace').hidden=!value.connected;
  if(value.connected){
    apiBase=value.accountRoute||'';updateProfileHeader(value);showAccounts();
    accountBook.updateProfile(value.account,{...(value.accountRoute?{accountRoute:value.accountRoute}:{}),...(value.name?{name:value.name}:{})}).catch(()=>{});
    accountBook.profile(value.account).then(profile=>{if(config===value&&!value.name&&profile.name){value.name=profile.name;updateProfileHeader(value);}}).catch(()=>{});
  }
  mountAuthShell(Boolean(value.connected));route(value.connected?'/'+activeView:'/login');
  syncDesktopLayout();
  for(const view of views)$(`${view}-panel`).hidden=view!==activeView||!value.connected;
  if(!value.connected){classrooms.resetFavorites?.();resultCache.deactivate();addingAccount=false;$('login-back').hidden=true;stopRooms();timetable.reset();exams.reset();$('status').textContent=value.message||'请先登录';if(nativeApi&&value.account){$('account').value=value.account;captchaPending=value.needsCaptcha===true;error(value.message||'请重新输入密码');$('login-button').textContent=captchaPending?'重新登录':'登录';}return;}
  $('status').textContent='';error('');timetable.configure({...value,connected:!cachedOnly,cacheOnly:cachedOnly});exams.configure({...value,connected:!cachedOnly,cacheOnly:cachedOnly});
  for(const id of ['date','building','refresh'])$(id).disabled=cachedOnly;
  $('date').min=value.minDate;$('date').max=value.maxDate;$('date').value=selectedDate&&value.minDate<=selectedDate&&selectedDate<=value.maxDate?selectedDate:today();
  const availableBuildings=value.buildings.filter(item=>item.value);
  $('building').replaceChildren(...availableBuildings.map(item=>{const option=document.createElement('option');option.value=item.value;option.textContent=item.text;return option;}));
  const favorite=appStorage.getItem('cev-building');if(availableBuildings.some(b=>b.value===favorite))$('building').value=favorite;else {const zhixing=availableBuildings.find(b=>b.text.includes('知行'));if(zhixing)$('building').value=zhixing.value;}
  showCache();
  if(cachedOnly){
    const checkedAt=activeView==='classrooms'?lastComplete?.completedAt:resultCache.get(value,activeView)?.checkedAt;
    $('status').textContent=nativeApi&&checkedAt?appCacheCopy(checkedAt):'先显示本机缓存';
    return;
  }
  resultCache.activate(value);
  if(scheduleBackground)configureNativeBackground();
  readNativeBackground(value);void readNativeReminder();
  const roomTime=roomCacheTime();
  queryRefresh.start({classrooms:freshRoomOpen(roomTime)?roomTime:undefined,timetable:timetable.completedAt(),exams:exams.completedAt()});
}
async function init(selectedDate){
  $('status').setAttribute('aria-busy','true');
  cancelInit();const id=configGeneration,request=new AbortController();configController=request;
  try{
    let value=await api('/api/config',undefined,request.signal,45000,'');
    if(value.accountRoute&&!value.connected)value=await api('/api/config',undefined,request.signal,45000,value.accountRoute);
    if(id===configGeneration)setConfig(value,selectedDate);
  }
  catch(e){if(id===configGeneration&&!request.signal.aborted){if(!config?.connected)setConfig({connected:false});error(e.message);$('status').textContent='连接网站失败，本机旧结果尚未刷新，请重新打开页面';}}
  finally{if(id===configGeneration){configController=null;$('status').setAttribute('aria-busy','false');}}
}
async function refreshRoomDay(building,date,{manual,signal,epoch}){
  const requestBase=apiBase,requestKey=date+'|'+building,previous=readCache()[requestKey];
  const batches=roomDayBatches(date,Date.now(),manual);
  let merged={...(validSnapshot(previous)?previous.periods:{})},failure;
  for(const [index,requested] of batches.entries()){
    if(epoch!==roomEpoch||signal.aborted)return false;
    const queryId=crypto.randomUUID();
    try{
      const result=await api('/api/day',{building,date,queryId,periods:requested},signal,105000);
      if(epoch!==roomEpoch||signal.aborted)return false;
      if(result.complete!==true||requested.some(n=>result.periods?.[n]?.complete!==true||!Array.isArray(result.periods[n].rooms))
        ||Object.keys(result.periods||{}).length!==requested.length)throw new QueryError('未查全所请求的节次');
      merged={...merged,...result.periods};
      const value={periods:merged,date,building,completedAt:result.completedAt||new Date().toISOString(),partialRefresh:Object.keys(merged).length<12};
      saveCache(value,requestKey);
      if(requestKey===key()&&roomCacheFrame===null){
        lastComplete=value;periods=value.periods;cacheMode=false;
        render();
      }
      document.dispatchEvent(new CustomEvent('school-room-stage',{detail:{date,building,priority:index===0,complete:index===batches.length-1,periods:requested.length}}));
    }catch(error){
      if(signal.aborted||epoch!==roomEpoch)return false;
      if(['AUTH_REQUIRED','AUTH_EXPIRED','CAPTCHA_REQUIRED'].includes(error.code))throw error;
      failure=error;
    }finally{
      if(signal.aborted&&!nativeApi)fetch((requestBase||'/api')+'/stop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({queryId}),credentials:'same-origin',keepalive:true}).catch(()=>{});
    }
  }
  if(failure)throw failure;
  return true;
}

function refresh({manual=false,extra,cacheFresh}={}){
  if(!sessionConfirmed||!config?.connected)return {skipped:true};
  const building=$('building').value,date=extra||$('date').value,epoch=roomEpoch;
  if(!date||!building)return {skipped:true};
  roomQueue.prioritize(building);
  const fresh=cacheFresh??freshRoomOpen(roomSnapshotTime(readCache()[date+'|'+building],date));
  const current=roomPlans.get(building);
  if(current){
    if(!current.dates.has(date)&&(manual||!fresh))current.add(date,manual);
    return current.promise;
  }
  if(!manual&&fresh)return {skipped:true};
  const plan={total:0,completed:0,failed:0,dates:new Map()};
  roomPlans.set(building,plan);roomFailures.delete(building);roomError('');
  const update=()=>{if(epoch===roomEpoch&&building===$('building').value)updateRoomProgress();};
  plan.add=(date,manual)=>{
    plan.total++;
    const work=roomQueue.add(building,date,signal=>refreshRoomDay(building,date,{manual,signal,epoch}))
      .then(ok=>{if(ok===true)plan.completed++;})
      .catch(error=>{
        if(epoch!==roomEpoch)return;
        plan.failed++;
        if(['AUTH_REQUIRED','AUTH_EXPIRED'].includes(error.code)){requireConnection();return;}
        if(building===$('building').value)roomError(error.message);
      }).finally(update);
    plan.dates.set(date,work);
  };
  plan.add(date,manual);
  update();
  return plan.promise=(async()=>{
    let count;
    do{count=plan.dates.size;await Promise.all(plan.dates.values());}while(count!==plan.dates.size);
    if(epoch!==roomEpoch)return {skipped:true};
    roomPlans.delete(building);
    if(plan.failed)roomFailures.add(building);
    if(building===$('building').value)querySuccess('classrooms');
    update();
    return {ok:true};
  })();
}
export function requestClassroomDate(date){
  if(!config?.connected||date<schoolWeekStart(today())||date>config.maxDate)return Promise.resolve({skipped:true});
  return Promise.resolve(refresh({extra:date}));
}
function loginTransition(){
  const source=$('login-section');if(source.hidden||viewMotionPreference?.matches||!source.animate)return ()=>{};
  const rect=source.getBoundingClientRect(),clone=source.cloneNode(true);
  // The page's login-screen class is removed during the crossfade. Retain its
  // typography on this inert snapshot so the outgoing title never shrinks.
  clone.classList.add('login-screen');
  for(const element of [clone,...clone.querySelectorAll('[id]')])element.removeAttribute('id');
  for(const input of clone.querySelectorAll('input'))input.value='';
  clone.inert=true;clone.setAttribute('aria-hidden','true');
  Object.assign(clone.style,{position:'fixed',top:`${rect.top}px`,left:`${rect.left}px`,width:`${rect.width}px`,margin:'0',padding:'0',pointerEvents:'none',zIndex:'30'});
  document.body.append(clone);
  return ()=>{
    const options={duration:280,easing:'cubic-bezier(.32,.72,0,1)'};
    const outgoing=clone.animate([{opacity:1},{opacity:0}],options);
    viewMotion.push({animation:outgoing});
    outgoing.finished.then(()=>{clone.remove();viewMotion=viewMotion.filter(item=>item.animation!==outgoing);},()=>clone.remove());
    for(const target of [$('app-navigation'),$(`${activeView}-panel`)]){
      const animation=target.animate([{opacity:0},{opacity:1}],options);viewMotion.push({animation});
      animation.finished.then(()=>{animation.cancel();viewMotion=viewMotion.filter(item=>item.animation!==animation);},()=>{});
    }
  };
}
async function connectAccount(credentials,remember,{manual=true}={}){
  if(loginBusy)return;
  const moveFocus=Boolean(document.activeElement&&$('login-form').contains(document.activeElement));
  const rememberDisabled=$('remember-account').disabled;
  queryRefresh.stop();sessionConfirmed=false;
  loginBusy=true;cancelInit();clearViewMotion();error('');resetPasswordVisibility();
  const loginId=crypto.randomUUID(),progressController=new AbortController();
  let progressTimer;
  const setProgress=text=>{$('login-button').textContent=text;$('status').textContent=text;};
  async function poll(){
    try{const value=await api('/api/login-progress?request='+loginId,undefined,progressController.signal,45000,'');if(value.step&&!progressController.signal.aborted)setProgress(value.step);}catch{/* The login request owns errors; progress never retries authentication. */}
    if(!progressController.signal.aborted)progressTimer=setTimeout(poll,500);
  }
  for(const id of ['date','building','reconnect','disconnect','login-back','login-button','account','vpn-password','jw-password'])$(id).disabled=true;
  $('remember-account').disabled=true;
  for(const button of $('saved-account-chips').querySelectorAll('button'))button.disabled=true;
  $('status').setAttribute('aria-busy','true');$('login-form').setAttribute('aria-busy','true');setProgress('连接 VPN…');
  progressTimer=setTimeout(poll,500);
  $('vpn-password').value='';$('jw-password').value='';
  try{
    const value=await api('/api/connect',{...credentials,loginId,...(nativeApi?{manualLogin:manual}:{})},undefined,150000,'');
    captchaPending=false;nativeAuthFailure=null;
    progressController.abort();clearTimeout(progressTimer);setProgress('正在查询…');
    if(remember){
      try{await accountBook.save({...credentials,accountRoute:value.accountRoute,name:value.name,...(nativeApi?{manualLogin:manual}:{})});await accountBook.setPreferred(credentials.account);await showAccounts();accountNotice('');}
      catch{accountNotice('学校已连接，但本浏览器未能保存账号；下次需要重新填写。');}
    }else{await accountBook.setPreferred(null).catch(()=>{});accountNotice('');}
    const transition=loginTransition();
    classrooms.cancel();stopRooms();timetable.reset();exams.reset();periods={};lastComplete=null;
    // Never render another account's classroom cache after a switch.
    try{appStorage.removeItem(storageKey);}catch{/* Blocked storage cannot supply an old cache either. */}
    viewScrollPositions.clear();addingAccount=false;
    setConfig(value);clearLoginFields();transition();
    if(moveFocus)$('tab-'+activeView).focus({preventScroll:true});
  }catch(e){error(e.message);$('status').textContent='学校登录未完成';}
  finally{
    progressController.abort();clearTimeout(progressTimer);credentials.account='';credentials.vpnPassword='';credentials.jwPassword='';
    loginBusy=false;$('status').setAttribute('aria-busy','false');$('login-form').setAttribute('aria-busy','false');
    for(const id of ['login-back','login-button','account','vpn-password','jw-password','reconnect','disconnect'])$(id).disabled=false;
    $('remember-account').disabled=rememberDisabled;
    for(const button of $('saved-account-chips').querySelectorAll('button'))button.disabled=false;
    $('login-button').textContent=captchaPending?'重新登录':'登录';manualCredentialEntry=false;
  }
}
$('login-form').addEventListener('submit',e=>{
  e.preventDefault();
  return connectAccount({account:$('account').value.trim(),vpnPassword:$('vpn-password').value,jwPassword:$('jw-password').value},$('remember-account').checked,{manual:!nativeApi||manualCredentialEntry});
});
for(const id of ['vpn-password','jw-password'])$(id).addEventListener('input',()=>{manualCredentialEntry=true;});
$('login-back').addEventListener('click',()=>{
  if(!addingAccount||loginBusy)return;addingAccount=false;clearLoginFields();error('');
  $('login-section').hidden=true;mountAuthShell(true);
  for(const view of views)$(`${view}-panel`).hidden=view!==activeView;
  syncDesktopLayout();route('/'+activeView);$('account-toggle').focus({preventScroll:true});
  if(sessionConfirmed)queryRefresh.start({classrooms:roomCacheTime(),timetable:timetable.completedAt(),exams:exams.completedAt()});
});
$('saved-account').addEventListener('change',async()=>{
  if(loginBusy)return;
  resetPasswordVisibility();
  manualCredentialEntry=false;
  const account=$('saved-account').value,id=++bookGeneration;
  syncAccountChips();
  $('vpn-password').value='';$('jw-password').value='';$('forget-account').disabled=!account;
  if(!account){$('account').value='';$('remember-account').checked=false;return;}
  $('book-note').textContent='正在填入所选账号…';let value;
  try{
    value=await accountBook.load(account);if(id!==bookGeneration)return;
    $('account').value=value.account;$('vpn-password').value=value.vpnPassword;$('jw-password').value=value.jwPassword;$('remember-account').checked=true;
    $('book-note').textContent='两套密码已填入，点击“登录”即可。';
  }catch(e){if(id===bookGeneration){$('book-note').textContent=e.message;$('book-note').className='x-help';if(nativeApi){$('account').value=account;captchaPending=e.needsCaptcha===true;error(e.message);$('login-button').textContent=captchaPending?'重新登录':'登录';}}}
  finally{if(value){value.vpnPassword='';value.jwPassword='';}}
});
// Presentation controls reuse the existing account selector and login flow.
$('saved-account-chips').addEventListener('click',event=>{
  if(loginBusy)return;
  const button=event.target.closest('[data-account]');if(!button)return;
  $('saved-account').value=button.dataset.account;$('saved-account').dispatchEvent(new Event('change',{bubbles:true}));
});
document.querySelectorAll('[data-password]').forEach(button=>button.addEventListener('click',()=>{
  const input=$(button.dataset.password),visible=input.type==='password';
  input.type=visible?'text':'password';button.setAttribute('aria-pressed',String(visible));
  button.setAttribute('aria-label',`${visible?'隐藏':'显示'}${input.id==='vpn-password'?' VPN 密码':'教务密码'}`);
}));
document.querySelectorAll('[data-dismiss]').forEach(button=>button.addEventListener('click',()=>$(button.dataset.dismiss).hidden=true));
$('account').addEventListener('input',()=>{
  bookGeneration++;
  if($('saved-account').value&&$('account').value!==$('saved-account').value){$('saved-account').value='';syncAccountChips();$('forget-account').disabled=true;$('vpn-password').value='';$('jw-password').value='';$('remember-account').checked=false;}
});
async function forgetAccount(account){
  if(!account)return;bookGeneration++;
  if(account===config?.account)return logout(true);
  try{
    const profile=await accountBook.profile(account);
    if(profile.accountRoute)await api('/api/disconnect',{},undefined,45000,profile.accountRoute);
    await accountBook.forget(account);resultCache.remove(account);try{appStorage.removeItem(cacheStorageKey(account));}catch{}
    clearLoginFields();await showAccounts();sidebarFeedback('已删除该账号及两套密码');
  }catch(e){sidebarFeedback(e.message);}
}
$('forget-account').addEventListener('click',()=>forgetAccount($('saved-account').value));
$('account-delete-list').addEventListener('click',event=>{
  const row=event.target.closest('.account-entry');if(!row)return;
  const remove=row.querySelector('[data-forget]'),confirmation=row.querySelector('.account-delete-confirm');
  if(event.target.closest('[data-forget]')){remove.hidden=true;confirmation.hidden=false;confirmation.querySelector('button').focus();}
  else if(event.target.closest('[data-cancel-forget]')){confirmation.hidden=true;remove.hidden=false;remove.focus();}
  else{const button=event.target.closest('[data-confirm-forget]');if(button)forgetAccount(button.dataset.confirmForget);}
});
$('clear-accounts').addEventListener('click',async()=>{
  if(!confirm('清空这台设备保存的所有账号和两套密码？'))return;
  bookGeneration++;
  try{
    for(const account of await accountBook.list())if(account!==config?.account){const profile=await accountBook.profile(account);if(profile.accountRoute)await api('/api/disconnect',{},undefined,45000,profile.accountRoute);resultCache.remove(account);try{appStorage.removeItem(cacheStorageKey(account));}catch{}}
    await accountBook.clear();clearLoginFields();await showAccounts();sidebarFeedback('已清空本机账号本，当前连接仍保留');
  }catch(e){sidebarFeedback(e.message);}
});
$('filters').addEventListener('submit',e=>{e.preventDefault();manualRefresh();void refresh({manual:true});});
$('cancel').addEventListener('click',()=>{stopRooms();updateRoomProgress();});
$('building').addEventListener('change',event=>{
  $('date').value=today();
  appStorage.setItem('cev-building',$('building').value);configureNativeBackground();
  const cached=readCache()[key()]??null,fresh=freshRoomOpen(roomSnapshotTime(cached,$('date').value));
  if(event.detail?.afterMenu&&!fresh){syncBuildingPickers();showRoomCacheAfterMenu();}else showCache(cached);
  void refresh({cacheFresh:fresh});
});
$('date').addEventListener('change',()=>{
  showCache();
  void refresh({extra:$('date').value});
});
document.querySelectorAll('#classroom-continuity [data-min]').forEach(button=>button.addEventListener('click',()=>{
  minimum=Number(button.dataset.min);
  $('classroom-continuity').querySelectorAll('[data-min]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  render();
}));
document.addEventListener('click',event=>{
  if(!event.target.closest('[data-reset-room-filter]'))return;
  const all=$('room-filter-all');
  all.click();
  (all.getClientRects().length?all:document.querySelector('.mobile-all-rooms'))?.focus();
});
$('reconnect').addEventListener('click',async()=>{await accountSidebar.close();showLogin();});
function sidebarFeedback(message){$('account-feedback').textContent=message;$('account-feedback').hidden=!message;}
let switchingAccount=false;
async function switchAccount(account){
  if(switchingAccount||loginBusy||account===config?.account)return;
  switchingAccount=true;sidebarFeedback('正在切换账号…');
  queryRefresh.stop();cancelInit();stopRooms();timetable.cancel();exams.cancel();
  try{
    const profile=await accountBook.profile(account);let value;
    if(profile.accountRoute){
      try{value=await api('/api/select',{},undefined,45000,profile.accountRoute);}catch(e){if(!['AUTH_REQUIRED','AUTH_EXPIRED'].includes(e.code))throw e;}
    }
    if(value?.connected){
      if(value.account!==account)throw new QueryError('学校返回的账号与所选账号不一致，请重新登录','AUTH_REQUIRED');
      classrooms.cancel();timetable.reset();exams.reset();periods={};lastComplete=null;viewScrollPositions.clear();
      setConfig(value);
      try{await accountBook.setPreferred(account);sidebarFeedback('');await accountSidebar.close();}
      catch{sidebarFeedback('账号已切换，但下次自动登录的设置未能保存');}
    }else{
      const credentials=await accountBook.load(account);await accountSidebar.close();showLogin();
      $('account').value=account;await connectAccount(credentials,true,{manual:false});
    }
  }catch(e){sidebarFeedback(e.message);if(sessionConfirmed&&$('login-section').hidden)queryRefresh.resume();}
  finally{switchingAccount=false;}
}
$('account-delete-list').addEventListener('click',event=>{const button=event.target.closest('[data-switch-account]');if(button)switchAccount(button.dataset.switchAccount);});
$('account-toggle').addEventListener('click',()=>{sidebarFeedback('');showAccounts();});
async function logout(removeSaved){
  if(loginBusy||switchingAccount)return;
  queryRefresh.stop();clearViewMotion();classrooms.cancel();cancelInit();const previous=config;stopRooms();timetable.cancel();exams.cancel();
  let disconnected=false;
  for(const id of ['date','building','login-button','reconnect','disconnect'])$(id).disabled=true;
  try{
    await api('/api/disconnect',{});disconnected=true;sessionConfirmed=false;resultCache.remove(previous.account);
    try{appStorage.removeItem(cacheStorageKey(previous.account));appStorage.removeItem(storageKey);}catch{}
    periods={};lastComplete=null;
    await accountBook.setPreferred(null);
    if(removeSaved)await accountBook.forget(previous.account);
    await accountSidebar.close();apiBase='';periods={};lastComplete=null;clearLoginFields();setConfig({connected:false});await showAccounts();
  }
  catch(e){
    if(disconnected){await accountSidebar.close();apiBase='';clearLoginFields();setConfig({connected:false});error('学校已退出，但本机账号设置未能更新：'+e.message);return;}
    config=previous;if(config?.connected){timetable.configure(config);exams.configure(config);}syncDesktopLayout();
    for(const id of ['date','building','refresh'])$(id).disabled=!config?.connected;
    if(sessionConfirmed&&$('login-section').hidden)queryRefresh.resume();
    error(e.message);sidebarFeedback(e.message);
  }finally{for(const id of ['login-button','reconnect','disconnect'])$(id).disabled=false;}
}
$('disconnect').addEventListener('click',async()=>{
  const saved=(await accountBook.list()).includes(config?.account);
  const remove=saved&&confirm('退出时是否同时删除这个账号和两套密码？\n确定：删除并退出\n取消：保留账号并退出');
  return logout(remove);
});
for(const view of views){
  const tab=$(`tab-${view}`);
  tab.addEventListener('pointerdown',()=>tab.setAttribute('data-pointer-focus',''));
  tab.addEventListener('click',()=>selectView(view));
  tab.addEventListener('keydown',event=>{
    tab.removeAttribute('data-pointer-focus');
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();const next=event.key==='Home'?views[0]:event.key==='End'?views.at(-1):views[(views.indexOf(view)+(event.key==='ArrowRight'?1:-1)+views.length)%views.length];
    selectView(next);$(`tab-${next}`).focus();
  });
}
document.addEventListener('keydown',event=>{if(event.key==='Tab')for(const view of views)$(`tab-${view}`).removeAttribute('data-pointer-focus');});
// Hark2 Q3, 6595652589: drag only the currently selected label.
function tabSliderSnap(start,position,velocity){
  return Math.max(0,Math.min(2,Math.abs(velocity)>.4?start+Math.sign(velocity):Math.round(position)));
}
function tabSliderVelocity(samples,now){
  const recent=samples.filter(sample=>sample.t>=now-100),first=recent[0],last=recent.at(-1);
  return first&&last.t>first.t?(last.x-first.x)/(last.t-first.t):0;
}
const sliderTabs=$('app-navigation').querySelector('.x-tabs');
if(sliderTabs&&glassIndicator){
  const reduce=globalThis.matchMedia('(prefers-reduced-motion: reduce)');
  let gesture=null,frame=null,snap=null,blockClick=false;
  function cancelFrame(){if(frame!==null)cancelAnimationFrame(frame);frame=null;}
  function clearPreview(){for(const name of views)$(`tab-${name}`).classList.remove('is-slider-target');}
  function draw(){
    frame=null;if(!gesture)return;const g=gesture;
    if(g.dragging){glassIndicator.style.transform=`translateX(${g.position}px)`;clearPreview();$(`tab-${views[Math.round(g.position/g.unit)]}`).classList.add('is-slider-target');}
    glassIndicator.style.setProperty('--px',`${g.lastX-g.origin-g.position}px`);glassIndicator.style.setProperty('--py',`${g.lastY-g.top}px`);
  }
  function queueDraw(){if(frame===null)frame=requestAnimationFrame(draw);}
  function stopSnap(){if(snap){const previous=snap;snap=null;previous.cancel();}}
  function settle(g,target){
    clearPreview();glassIndicator.classList.remove('is-slider-held');
    glassIndicator.style.transform=`translateX(${target*g.unit}px)`;
    if(reduce.matches){glassIndicator.style.removeProperty('transform');glassIndicator.style.removeProperty('transition');return;}
    const animation=glassIndicator.animate([{transform:`translateX(${g.position}px)`},{transform:`translateX(${target*g.unit}px)`}],{duration:320,easing:getComputedStyle(document.documentElement).getPropertyValue('--ez').trim()});snap=animation;
    animation.finished.then(()=>{if(snap!==animation)return;snap=null;glassIndicator.style.removeProperty('transform');glassIndicator.style.removeProperty('transition');},()=>{});
  }
  function finish(event,cancelled){
    if(!gesture||event.pointerId!==gesture.id)return;const g=gesture;
    cancelFrame();draw();gesture=null;clearPreview();glassIndicator.classList.remove('is-slider-held');
    if(g.dragging){
      blockClick=true;g.samples.push({x:event.clientX??g.lastX,t:event.timeStamp});
      const target=cancelled?g.start:tabSliderSnap(g.start,g.position/g.unit,tabSliderVelocity(g.samples,event.timeStamp));
      settle(g,target);
      if(!cancelled&&target!==g.start){navigator.vibrate?.(8);selectView(views[target]);}
    }else{glassIndicator.style.removeProperty('transition');glassIndicator.style.removeProperty('transform');}
    if(sliderTabs.hasPointerCapture?.(g.id))sliderTabs.releasePointerCapture(g.id);
  }
  sliderTabs.addEventListener('pointerdown',event=>{
    blockClick=false;if(event.isPrimary===false||event.button>0)return;
    const tab=event.target.closest('[role=tab]');if(!tab)return;
    if(tab.getAttribute('aria-selected')!=='true'){stopSnap();glassIndicator.style.removeProperty('transform');glassIndicator.style.removeProperty('transition');return;}
    const rect=glassIndicator.getBoundingClientRect(),matrix=new DOMMatrixReadOnly(getComputedStyle(glassIndicator).transform),position=matrix.m41;
    stopSnap();glassIndicator.style.transition='none';glassIndicator.style.transform=`translateX(${position}px)`;
    gesture={id:event.pointerId,start:views.indexOf(tab.id.replace('tab-','')),x:event.clientX,y:event.clientY,lastX:event.clientX,lastY:event.clientY,position,initial:position,unit:rect.width,origin:rect.left-position,top:rect.top,samples:[{x:event.clientX,t:event.timeStamp}],dragging:false};
    glassIndicator.classList.add('is-slider-held');queueDraw();
  });
  sliderTabs.addEventListener('pointermove',event=>{
    const g=gesture;if(!g||g.id!==event.pointerId)return;
    const dx=event.clientX-g.x,dy=event.clientY-g.y;
    if(!g.dragging&&Math.abs(dy)>=8&&Math.abs(dy)>=Math.abs(dx)){finish(event,true);return;}
    if(!g.dragging&&Math.abs(dx)>=8&&Math.abs(dx)>Math.abs(dy)){g.dragging=true;sliderTabs.setPointerCapture(event.pointerId);}
    g.lastX=event.clientX;g.lastY=event.clientY;g.samples.push({x:event.clientX,t:event.timeStamp});g.samples=g.samples.filter(sample=>sample.t>=event.timeStamp-100);
    if(g.dragging){event.preventDefault();g.position=Math.max(0,Math.min(g.unit*2,g.initial+dx));}queueDraw();
  },{passive:false});
  sliderTabs.addEventListener('pointerup',event=>finish(event,false));
  sliderTabs.addEventListener('pointercancel',event=>finish(event,true));
  sliderTabs.addEventListener('lostpointercapture',event=>{if(event.target===sliderTabs)finish(event,true);});
  sliderTabs.addEventListener('click',event=>{if(blockClick){blockClick=false;event.preventDefault();event.stopImmediatePropagation();}},true);
  sliderTabs.addEventListener('keydown',()=>{blockClick=false;if(gesture)finish({pointerId:gesture.id,timeStamp:performance.now()},true);stopSnap();glassIndicator.style.removeProperty('transform');glassIndicator.style.removeProperty('transition');});
}
document.addEventListener('visibilitychange',()=>{if(nativeApi&&document.visibilityState==='visible')readNativeBackground().finally(()=>queryRefresh.visibility());else queryRefresh.visibility();});
globalThis.addEventListener('popstate',()=>{
  if(!config?.connected){route('/login');return;}
  if(location.pathname==='/login'){showLogin();return;}
  const view=location.pathname.slice(1);
  if(!$('login-section').hidden)$('login-back').click();
  if(views.includes(view))selectView(view);else route('/'+activeView);
});
async function start(){
  // Cached results render synchronously, before native module/listener setup.
  // Native cold start restores only local metadata/cookies; the first query owns renewal.
  const cached=resultCache.active();if(cached)setConfig(cached,undefined,{cachedOnly:true});
  if(nativeApi){
    const {App,createBackHandler,createDiagnosticsPanel,createReminderUI,createRoomFavorites,reminders}=await nativeModule();
    void App.getInfo?.().then(({version,build})=>{
      if(!version||!build)return;
      $('account-version').textContent=`查之 ${version} (${build})`;
      $('account-version').hidden=false;
    }).catch(()=>{});
    if(createRoomFavorites)classrooms.setFavoriteStore(createRoomFavorites(appStorage));
    nativeReminderUI=createReminderUI?.({document,plugin:reminders,panels:createTimetablePanels({}),App,beforeOpen:()=>accountSidebar.isOpen?accountSidebar.close():Promise.resolve()});
    const diagnostics=createDiagnosticsPanel({document,api:nativeApi});
    const back=createBackHandler({diagnostics,sidebar:accountSidebar,
      closeDialog(){const dialog=[...document.querySelectorAll('dialog[open]')].at(-1);if(!dialog)return closeOriginPop();const event=new Event('cancel',{cancelable:true});if(dialog.dispatchEvent(event))dialog.close();return true;},
      returnToAccount(){if(!$('login-back').hidden){$('login-back').click();return true;}return false;},
      view:()=>config?.connected&&$('login-section').hidden?activeView:'classrooms',home:()=>new Promise(resolve=>{selectView('classrooms');setTimeout(resolve,160);}),exit:()=>App.exitApp()});
    await App.addListener('backButton',back);
    await App.addListener('appStateChange',event=>{if(event.isActive)void readNativeReminder();});
    await reminders?.addListener?.('tapReady',()=>void readNativeReminder());
    document.addEventListener('click',event=>{
      const link=event.target.closest('a[href]');if(!link)return;
      if(new URL(link.href,location.href).pathname==='/diagnostics'){event.preventDefault();diagnostics.open(link);}
    });
  }
  await showAccounts();
  if(nativeApi&&cached&&cached.minDate<=today()&&today()<=cached.maxDate){
    try{
      await readNativeBackground(config);
      const restored=await api('/api/restore',{config:cached});
      setConfig(restored,undefined,{scheduleBackground:false});
    }catch(e){requireConnection();error(e.message);}
    return;
  }
  await init();
  if(config?.connected||nativeApi)return;
  try{
    const account=await accountBook.preferred();if(!account||loginBusy||$('account').value)return;
    const credentials=await accountBook.load(account);await connectAccount(credentials,true);
  }catch(e){error(e.message);}
}
start();
