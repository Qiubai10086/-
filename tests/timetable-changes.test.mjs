import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createQueryCache} from '../web/query-cache.mjs';
import {advanceTimetableChanges,projectTimetable} from '../web/timetable-changes.mjs';
import {courseChangeDetails,timetableParts} from '../web/timetable.mjs';

const {config,before,after,expected}=JSON.parse(readFileSync(new URL('./fixtures/timetable-changes.json',import.meta.url)));
const now='2026-10-26T02:22:30Z';
const result=(courses,checkedAt=now)=>({complete:true,checkedAt,courses,extraCourses:[]});
const clock={...config,maxDate:'2026-11-25'};
const storage=()=>{const values=new Map();return {getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};};

for(const [kind,name,fields] of expected)test('timetable marks '+kind+' '+name+' '+fields.join(','),()=>{
  const marks=advanceTimetableChanges(result(before),result(after),config);
  const matching=marks.filter(mark=>(mark.after||mark.before).name===name);
  assert.equal(matching.length,1);
  assert.equal(matching[0].kind,kind);
  assert.deepEqual(matching[0].fields,fields);
});

test('initial snapshot, new term and different account have no changes',()=>{
  const cache=createQueryCache(storage());
  assert.equal(cache.put(config,'timetable',result(before)).courseChanges,undefined);
  const changed=cache.put(config,'timetable',result(after));
  assert.equal(changed.courseChanges.length,expected.length);
  assert.equal(cache.put({...config,defaults:{...config.defaults,xqm:'12'}},'timetable',result(after)).courseChanges,undefined);
  assert.equal(cache.put({...config,account:'other'},'timetable',result(after)).courseChanges,undefined);
});

test('opening one occurrence clears only that mark across reloads and unchanged refreshes',()=>{
  const disk=storage(),cache=createQueryCache(disk);
  cache.put(config,'timetable',result(before));
  const changes=cache.put(config,'timetable',result(after)).courseChanges;
  const opened=changes.find(mark=>mark.after?.name==='工程制图');
  cache.dismissTimetableChanges(config,new Set([opened.id]));
  const reopened=createQueryCache(disk);
  assert.equal(reopened.get(config,'timetable').courseChanges.some(mark=>mark.id===opened.id),false);
  const refreshed=reopened.put(config,'timetable',result(after));
  assert.equal(refreshed.courseChanges.length,expected.length-1);
  assert.equal(refreshed.courseChanges.some(mark=>mark.id===opened.id),false);
  assert.equal(reopened.put(config,'timetable',{...result([]),complete:false}),null);
  assert.equal(reopened.get(config,'timetable').courses.length,after.length);
});

test('past-week marks expire, moved class has no ghost and cancelled rows are display-only',()=>{
  const snapshot={...result(after),courseChanges:advanceTimetableChanges(result(before),result(after),config)};
  const shown=projectTimetable(snapshot,clock,8,Date.parse(now));
  assert.equal(shown.courses.filter(course=>course.name==='材料力学').length,1);
  assert.equal(shown.courses.find(course=>course.name==='材料力学').weekday,5);
  assert.equal(shown.courses.filter(course=>course.mark?.kind==='cancelled').length,1);
  assert.equal(snapshot.courses.some(course=>course.name==='信息技术'),false);
  assert.equal(projectTimetable(snapshot,clock,8,Date.parse('2026-11-02T00:00:00Z')),snapshot);
  const past=advanceTimetableChanges(result(before),result(after,'2026-11-02T00:00:00Z'),config);
  assert.equal(past.length,0);
});

test('change details show only changed fields and keep the school adjustment note',()=>{
  const mark=advanceTimetableChanges(result(before),result(after),config).find(change=>change.fields.includes('location'));
  const html=courseChangeDetails(mark);
  assert.match(html,/学校 10\/26 改了这节课/);
  assert.match(html,/<del>示例楼 A301<\/del> → .*示例楼 A405/);
  assert.doesNotMatch(html,/<b>时间|<b>老师/);
  const cancelled=advanceTimetableChanges(result(before),result(after),config).find(change=>change.kind==='cancelled');
  assert.match(courseChangeDetails(cancelled),/学校 10\/26 停了这节课/);
  const {grid}=timetableParts(result([{...mark.after,mark}]),clock,8);
  assert.match(grid,/有调课记录/);
  assert.match(grid,/tt-badge-changed/);
});


test('a unique cross-week move is one time change, not a new class and a cancelled class',()=>{
  const old=before[0],moved={...old,weeks:[9]};
  const marks=advanceTimetableChanges(result([old]),result([moved]),config);
  assert.equal(marks.length,1);
  assert.deepEqual([marks[0].kind,marks[0].beforeWeek,marks[0].week,marks[0].fields],['changed',8,9,['time']]);
  assert.match(courseChangeDetails(marks[0]),/第 8 周.*第 9 周/);
  const ambiguous=advanceTimetableChanges(result([{...old,weeks:[8,9]}]),result([{...old,weeks:[10,11]}]),config);
  assert.deepEqual(ambiguous.map(mark=>mark.kind).sort(),['cancelled','cancelled','new','new']);
});
