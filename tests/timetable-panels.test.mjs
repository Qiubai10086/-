import test from 'node:test';
import assert from 'node:assert/strict';
import {courseTime,remainingCourseWeeks} from '../web/timetable.mjs';
import {readFile} from 'node:fs/promises';

test('detail clock ranges retain noncontiguous periods and use the twelve confirmed times',()=>{
  assert.deepEqual(courseTime({weekday:2,periods:[3,4]}),{label:'星期二 第3–4节',clock:'10:00–11:35'});
  assert.deepEqual(courseTime({weekday:1,periods:[1,2],periodText:'1-2节'}),{label:'星期一 第1–2节',clock:'08:00–09:35'});
  assert.equal(courseTime({weekday:1,periods:[1,2,5,6]}).clock,'08:00–09:35 / 13:30–15:05');
  assert.equal(courseTime({weekday:5,periods:[9,10]}).clock,'18:00–19:35');
  assert.equal(courseTime({weekday:5,periods:[11,12]}).clock,'20:00–21:35');
  assert.equal(courseTime({periods:null,periodText:'学校原文待核对'}).label,'星期未明确 学校原文待核对');
});

test('remaining weeks count the union of actual teaching weeks rather than elapsed calendar gaps',()=>{
  const courses=[{name:'课A',weeks:[1,3,5,7]},{name:'课A',weeks:[3,5,7,9]},{name:'课B',weeks:[20]}];
  assert.deepEqual(remainingCourseWeeks(courses,'课A',3),{remaining:3,last:9});
  assert.deepEqual(remainingCourseWeeks(courses,'课A',9),{remaining:0,last:9});
  assert.equal(remainingCourseWeeks([...courses,{name:'课A',weeks:null}],'课A',3),null);
  assert.equal(remainingCourseWeeks([{name:'课A',weeks:[]}],'课A',3),null);
});

test('preview courses labelled only week eight also finish in week eight across repeated sessions',async()=>{
  const {data}=JSON.parse(await readFile(new URL('./fixtures/timetable-motion.json',import.meta.url),'utf8'));
  const names=new Set(data.courses.filter(c=>c.weekText==='仅第8周').map(c=>c.name));
  assert.ok(names.size>0);
  for(const name of names){
    assert.ok(data.courses.filter(c=>c.name===name).every(c=>c.weekText==='仅第8周'&&JSON.stringify(c.weeks)==='[8]'));
    assert.deepEqual(remainingCourseWeeks(data.courses,name,8),{remaining:0,last:8});
  }
});
