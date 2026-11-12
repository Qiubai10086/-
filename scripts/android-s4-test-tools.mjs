// Bundled into the explicitly requested test APK only; never part of web/ or final APK.
import {App} from '@capacitor/app';
import {registerPlugin} from '@capacitor/core';
import {createRoomFavorites} from '../web/native/room-favorites.mjs';
const tools=registerPlugin('S4Tools'),launch=await App.getLaunchUrl(),url=new URL(launch?.url||'chazhi://s4/classrooms');
const fixture=url.pathname==='/n5'&&!location.search.includes('s4cleared'),view=url.pathname==='/timetable'?'timetable':'classrooms';
history.replaceState(null,'','/'+view);globalThis.__s4Fixture=fixture;
const memory=new Map(),storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k),clear:()=>memory.clear(),key:i=>[...memory.keys()][i]??null,get length(){return memory.size;}};
const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date()),tomorrow=new Date(Date.parse(date+'T00:00:00Z')+86400000).toISOString().slice(0,10),checkedAt=new Date().toISOString();
const rooms=[{code:'s4-room-a',name:'示例楼-A1203'},{code:'s4-room-b',name:'示例楼-C1204'}],periods=Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{complete:true,rooms,checkedAt}]));
const config={connected:true,account:'s4-isolated-fixture',name:'虚构同学',defaults:{xnm:'2026',xqm:'3'},schoolDate:date,week:8,weekday:1,minDate:date,maxDate:tomorrow,buildings:[{value:'s4-building',text:'示例楼'}]};
if(fixture){
 Object.defineProperty(window,'localStorage',{configurable:true,value:storage});
 storage.setItem('cev-results-v1:active',JSON.stringify(config));storage.setItem('cev-building','s4-building');
 storage.setItem('cev-complete-v1:s4-isolated-fixture',JSON.stringify(Object.fromEntries([date,tomorrow].map(date=>[date+'|s4-building',{date,building:'s4-building',periods,completedAt:checkedAt}]))));
 createRoomFavorites(storage).save(config.account,rooms);
}
export const s4Book={list:async()=>[],profile:async()=>({}),preferred:async()=>null,updateProfile:async()=>{}};
let consumed=false;
export function s4Native(module){
 if(!fixture)return module;
 const reminders={state:async()=>({account:config.account,permission:true,preferences:{favorites:rooms},effective:{}}),addListener:async()=>{},consumeTap:async()=>({target:consumed?null:(consumed=true,{view:'classrooms',date:tomorrow,building:'s4-building',favoritesOnly:true})})};
 return {...module,reminders,createRoomFavorites,backgroundRefresh:{read:async()=>({}),configure:async()=>{}},mergeBackgroundResults:()=>({}),createNativeApi:()=>async(path)=>{
  const op=path.split('/').at(-1);if(op==='config')return config;if(op==='day')return {complete:true,fullDay:true,periods,completedAt:checkedAt};if(op==='timetable')return {complete:true,courses:[],extraCourses:[],checkedAt};if(op==='exams')return {complete:true,exams:[],checkedAt};return {ok:true};
 }};
}
export function s4Start({api}){
 const report={view,fixture,cacheAtEpochMs:null};
 const observer=new MutationObserver(check);function check(){const panel=document.querySelector(`#${view}-panel`),card=panel?.querySelector(view==='timetable'?'[data-course]':'.room-window');if(!card||!card.getClientRects().length||report.cacheAtEpochMs)return;observer.disconnect();requestAnimationFrame(()=>requestAnimationFrame(()=>{report.cacheAtEpochMs=Date.now();}));}
 observer.observe(document,{childList:true,subtree:true});check();
 globalThis.__s4={report,timings:()=>api('/api/timing'),postN5:()=>tools.postN5(),clear:async()=>{memory.clear();await tools.clear();location.replace('/?s4cleared=1');}};
 if(fixture){const clear=document.createElement('button');clear.textContent='清除虚构夹具';clear.dataset.s4Clear='';clear.addEventListener('click',()=>globalThis.__s4.clear());document.body.append(clear);}
}
