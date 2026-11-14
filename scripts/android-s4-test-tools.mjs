// Bundled into the explicitly requested test APK only; never part of web/ or final APK.
import {App} from '@capacitor/app';
import {registerPlugin} from '@capacitor/core';
import {createRoomFavorites} from '../web/native/room-favorites.mjs';
import {createMemoryAccountBook} from '../web/account-book.mjs';
import {createS4Storage,installS4Storage} from './android-s4-storage.mjs';
const tools=registerPlugin('S4Tools'),launch=await App.getLaunchUrl(),url=new URL(launch?.url||'chazhi://s4/classrooms');
const reminderFixture=!location.search.includes('s4cleared')&&(location.search.includes('s4reminders=1')||url.pathname==='/reminders'||(await tools.fixtureStatus()).active);
const fixture=!location.search.includes('s4cleared')&&(reminderFixture||url.pathname==='/n5'),view=url.pathname==='/timetable'?'timetable':'classrooms';
history.replaceState(null,'','/'+view);globalThis.__s4Fixture=fixture;
const storage=fixture?installS4Storage(window):createS4Storage();
const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date()),tomorrow=new Date(Date.parse(date+'T00:00:00Z')+86400000).toISOString().slice(0,10),checkedAt=new Date().toISOString();
const rooms=[{code:'s4-room-a',name:'示例楼-A1203'},{code:'s4-room-b',name:'示例楼-C1204'}],periods=Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{complete:true,rooms,checkedAt}]));
let config={connected:true,account:'s4-isolated-fixture',name:'虚构同学',defaults:{xnm:'2026',xqm:'3'},schoolDate:date,week:8,weekday:1,minDate:date,maxDate:tomorrow,buildings:[{value:'s4-building',text:'示例楼'}]};
if(reminderFixture)config=(await tools.fixtureEnter()).config;
if(fixture){
 storage.setItem('cev-results-v1:active',JSON.stringify(config));storage.setItem('cev-building','s4-building');
 storage.setItem('cev-complete-v1:s4-isolated-fixture',JSON.stringify(Object.fromEntries([date,tomorrow].map(date=>[date+'|s4-building',{date,building:'s4-building',periods,completedAt:checkedAt}]))));
 createRoomFavorites(storage).save(config.account,rooms);
}
export const s4Book=createMemoryAccountBook();
let consumed=false;
export function s4Native(module){
 if(!fixture)return module;
 const reminders={state:async()=>({account:config.account,permission:true,preferences:{favorites:rooms},effective:{}}),addListener:async()=>{},consumeTap:async()=>({target:consumed?null:(consumed=true,{view:'classrooms',date:tomorrow,building:'s4-building',favoritesOnly:true})})};
 if(reminderFixture)Object.assign(reminders,{state:()=>tools.fixtureState(),update:value=>tools.fixtureUpdate(value),requestNotifications:()=>tools.fixturePermission(),acknowledgeDefaults:()=>tools.fixtureState(),consumeTap:()=>tools.fixtureConsumeTap(),addListener:(...args)=>tools.addListener(...args),openSettings:async()=>{throw Error('本轮不修改系统设置');}});
 return {...module,createNativeAccountBook:()=>s4Book,reminders,createRoomFavorites,backgroundRefresh:{read:async()=>({}),configure:async()=>{}},mergeBackgroundResults:()=>({}),createNativeApi:()=>async(path)=>{
  if(reminderFixture){const value=await tools.fixtureData(),op=path.split('?')[0].split('/').at(-1);return op==='config'?config:op==='timetable'?value.timetable:op==='exams'?value.exams:op==='day'?value.day:{ok:true};}
  const op=path.split('/').at(-1);if(op==='config')return config;if(op==='day')return {complete:true,fullDay:true,periods,completedAt:checkedAt};if(op==='timetable')return {complete:true,courses:[],extraCourses:[],checkedAt};if(op==='exams')return {complete:true,exams:[],checkedAt};return {ok:true};
 }};
}
export function s4Start({api}){
 const report={view,fixture,cacheAtEpochMs:null};
 const observer=new MutationObserver(check);function check(){const panel=document.querySelector(`#${view}-panel`),card=panel?.querySelector(view==='timetable'?'[data-course]':'.room-window');if(!card||!card.getClientRects().length||report.cacheAtEpochMs)return;observer.disconnect();requestAnimationFrame(()=>requestAnimationFrame(()=>{report.cacheAtEpochMs=Date.now();}));}
 observer.observe(document,{childList:true,subtree:true});check();
 globalThis.__s4={report,timings:()=>api('/api/timing'),postN5:()=>tools.postN5(),clear:async()=>{if(reminderFixture)await tools.fixtureClear();storage.clear();await s4Book.clear();await tools.clear();location.replace('/?s4cleared=1');}};
 if(reminderFixture){
  const refresh=async operation=>{const state=await operation();document.dispatchEvent(new Event('appearance-controls-mounted'));return state;};
  Object.assign(globalThis.__s4,{prepare:()=>refresh(()=>tools.fixturePrepare()),move:()=>refresh(()=>tools.fixtureMove()),replan:()=>refresh(()=>tools.fixtureReplan()),reminderReport:()=>tools.fixtureState(),
   addExam:async()=>{document.getElementById('tab-classrooms').click();return refresh(()=>tools.fixtureAddExam({view:'classrooms'}));}});
  const panel=document.createElement('section');panel.className='x-group';panel.dataset.d4Controls='';panel.innerHTML='<h3>虚构提醒测试</h3><p class="x-help">不连接学校；先开通知，再准备两分钟后的提醒。完成后清除并覆盖无入口包。</p>';
  const output=document.createElement('pre');output.style.whiteSpace='pre-wrap';
  for(const [label,method]of [['准备定时提醒','prepare'],['移动 MOVE 一分钟','move'],['追加 NEW（先回空教室）','addExam'],['重新排程','replan'],['读取测试记录','reminderReport']]){const button=document.createElement('button');button.textContent=label;button.className='x-chip';button.dataset.d4Control=method;button.addEventListener('click',async()=>{try{output.textContent=JSON.stringify((await globalThis.__s4[method]()).report,null,2);}catch{output.textContent='测试未完成，请检查通知授权及本地07:00–22:50时段；不改系统设置。';}});panel.append(button);}
  panel.append(output);document.body.append(panel);
 }
 if(fixture){const clear=document.createElement('button');clear.textContent='清除虚构夹具';clear.dataset.s4Clear='';clear.addEventListener('click',()=>globalThis.__s4.clear());document.body.append(clear);}
 else{const enter=document.createElement('button');enter.textContent='进入D4虚构提醒测试';enter.dataset.d4Enter='';enter.addEventListener('click',()=>location.assign('/?s4reminders=1'));document.body.append(enter);}
}
