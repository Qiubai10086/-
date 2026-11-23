import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemoryStorage} from '../web/account-book.mjs';
import {createQueryCache} from '../web/query-cache.mjs';
import {mergeBackgroundResults} from '../web/native/background.mjs';

const stamp='2026-11-08T02:00:00Z',older='2026-11-08T01:00:00Z',newer='2026-11-08T03:00:00Z';
const config={account:'synthetic-a',defaults:{xnm:'2026',xqm:'3'},buildings:[{value:'11'}]};
function result(){return {...structuredClone(config),date:'2026-11-08',building:'11',checkedAt:stamp,day:{complete:true,fullDay:true,completedAt:stamp,periods:Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{complete:true,period:i+1,checkedAt:stamp,rooms:[],pages:0,total:0}]))},exams:{complete:true,checkedAt:stamp,exams:[],termLabel:'2026-2027学年第1学期'}};}
const setup=()=>{const storage=createMemoryStorage();return {storage,cache:createQueryCache(storage)};};
test('U29 imports weekly days and keeps newer foreground periods',()=>{
  const {storage,cache}=setup(),value=result().day;
  const date='2026-11-10',key='cev-complete-v1:synthetic-a',id=date+'|11';
  storage.setItem(key,JSON.stringify({[id]:{periods:{3:{...value.periods[3],checkedAt:newer}},completedAt:newer,partialRefresh:true}}));
  const output=mergeBackgroundResults(storage,cache,config,null,[{date,building:'11',data:value,backgroundAt:stamp}]);
  assert.equal(output.rooms,true);
  const snapshot=JSON.parse(storage.getItem(key))[id];
  assert.equal(snapshot.periods[3].checkedAt,newer);
  assert.equal(Object.keys(snapshot.periods).length,12);
  assert.equal(snapshot.backgroundAt,stamp);
});
test('background import merges newer complete room and exam caches, never creates a session or timetable',()=>{
  const {storage,cache}=setup(),r=mergeBackgroundResults(storage,cache,config,result());
  assert.deepEqual(r,{rooms:true,exams:true,backgroundAt:stamp});
  assert.equal(cache.get(config,'exams').backgroundAt,stamp);assert.equal(cache.active(),null);assert.equal(cache.get(config,'timetable'),null);
  const saved=JSON.parse(storage.getItem('cev-complete-v1:synthetic-a'))['2026-11-08|11'];assert.equal(Object.keys(saved.periods).length,12);assert.equal(saved.date,'2026-11-08');
  assert.deepEqual(mergeBackgroundResults(storage,cache,config,result()),{rooms:false,exams:false,backgroundAt:stamp});
});
test('background import cannot overwrite more recent foreground results, including equal timestamps',()=>{
  const {storage,cache}=setup();mergeBackgroundResults(storage,cache,config,result());
  for(const t of [stamp,newer]){
    cache.put(config,'exams',{complete:true,checkedAt:t,exams:[{name:'new foreground'}]});
    storage.setItem('cev-complete-v1:synthetic-a',JSON.stringify({'2026-11-08|11':{periods:{},completedAt:t}}));
    assert.deepEqual(mergeBackgroundResults(storage,cache,config,result()),{rooms:false,exams:false,backgroundAt:null});assert.equal(cache.get(config,'exams').exams[0].name,'new foreground');
  }
});
test('background import rejects another account or semester and incomplete rooms',()=>{
  const {storage,cache}=setup();
  for(const patch of [{account:'synthetic-b'},{defaults:{xnm:'2025',xqm:'3'}}])assert.deepEqual(mergeBackgroundResults(storage,cache,config,{...result(),...patch}),{rooms:false,exams:false,backgroundAt:null});
  const incomplete=result();delete incomplete.day.periods[12];assert.equal(mergeBackgroundResults(storage,cache,config,incomplete).rooms,false);assert.equal(storage.getItem('cev-complete-v1:synthetic-a'),null);
});
test('background merge compares rooms and exams separately and survives reconstructed caches',()=>{
  const {storage,cache}=setup();cache.put(config,'exams',{complete:true,checkedAt:newer,exams:[]});
  const r=mergeBackgroundResults(storage,cache,config,result());assert.equal(r.rooms,true);assert.equal(r.exams,false);
  const reconstructed=createQueryCache(storage);assert.equal(reconstructed.get(config,'exams').checkedAt,newer);
  const next=result();next.day.completedAt=older;next.exams.checkedAt='2026-11-08T04:00:00Z';assert.equal(mergeBackgroundResults(storage,reconstructed,config,next).exams,true);
});
test('background timetable only merges a newer complete matching-account result',()=>{
 const {storage,cache}=setup(),value=result();value.timetable={complete:true,checkedAt:stamp,courses:[{name:'虚构课程'}],extraCourses:[]};mergeBackgroundResults(storage,cache,config,value);assert.equal(cache.get(config,'timetable').courses[0].name,'虚构课程');assert.equal(cache.get(config,'timetable').backgroundAt,stamp);value.timetable.checkedAt=older;value.timetable.courses=[];mergeBackgroundResults(storage,cache,config,value);assert.equal(cache.get(config,'timetable').courses.length,1);value.account='other';value.timetable.checkedAt=newer;mergeBackgroundResults(storage,cache,config,value);assert.equal(cache.get(config,'timetable').checkedAt,stamp);
});
