import test from 'node:test';
import assert from 'node:assert/strict';
import {examTimeParts,examSchedule,examCurrentWeek,nextExamRow,filterExamRows,examMonthGroups,changedExamKeys,examChangeKey} from '../web/exams.mjs';

const config={schoolDate:'2026-10-26',week:8,weekday:1};
const data=exams=>({complete:true,exams});
const exam=(name,time,other={})=>({name,time,kind:'期末考试',location:'示例楼 A101',seat:'12',note:'示例',...other});

test('school date and clock forms are validated without discarding the source',()=>{
  const raw='2026年11月8日（星期日）19：00～20：30';
  assert.deepEqual(examTimeParts(raw),{raw,date:'2026-11-08',start:'19:00',end:'20:30',dateKnown:true,timeKnown:true});
  assert.equal(examTimeParts('2026-11-08(19:00-20:30)').end,'20:30');
  assert.equal(examTimeParts('2026/11/08 9:00—11:00').start,'09:00');
  assert.equal(examTimeParts('2026-02-30 09:00–11:00').date,null);
  for(const raw of ['学校尚未安排','2026-11-08 25:00–26:00','2026-11-08 09:00–','2026-11-08 23:00–01:00'])assert.equal(examTimeParts(raw).timeKnown,false);
  assert.equal(examTimeParts('2026-11-08').dateKnown,true);
  assert.equal(examTimeParts('2026-11-08').timeKnown,false);
});

test('the supplied Sunday date belongs to week nine from the actual semester anchor',()=>{
  const reference=exam('日期锚点样例','2026-11-08(19:00–20:30)',{location:'示例楼 A101'});
  const [row]=examSchedule(data([reference]),config,new Date('2026-10-26T02:22:30Z'));
  assert.equal(row.exam,reference);assert.equal(row.index,0);assert.equal(row.weekday,7);
  assert.equal(row.weekdayLabel,'周日');assert.equal(row.semesterWeek,9);assert.equal(row.days,13);
  assert.equal(row.countdown,13);assert.equal(row.status,'upcoming');
  assert.equal(examSchedule(data([reference]),{schoolDate:'2026-09-14',week:1,weekday:1},new Date('2026-10-26T02:22:30Z'))[0].week,8);
});

test('Shanghai date difference changes at Beijing midnight, not UTC midnight',()=>{
  const exams=data([exam('明日考','2026-11-08 19:00–20:30')]);
  const before=examSchedule(exams,config,new Date('2026-11-07T15:59:59Z'))[0];
  const after=examSchedule(exams,config,new Date('2026-11-07T16:00:00Z'))[0];
  assert.equal(before.days,1);assert.equal(after.days,0);assert.equal(after.past,false);
});

test('passed status waits for the published end time; unpublished times never invent a countdown',()=>{
  const exams=data([exam('今晚考','2026-11-08 19:00–20:30'),exam('仅日期','2026-11-08'),exam('待公布',''),exam('仅开始','2026-11-08 19:00')]);
  const during=examSchedule(exams,config,new Date('2026-11-08T12:00:00Z'));
  assert.equal(during.find(r=>r.exam.name==='今晚考').past,false);
  const ended=examSchedule(exams,config,new Date('2026-11-08T12:30:00Z'));
  assert.equal(ended.find(r=>r.exam.name==='今晚考').past,true);
  assert.equal(ended.find(r=>r.exam.name==='今晚考').countdown,null);
  for(const name of ['仅日期','待公布']){
    const row=ended.find(r=>r.exam.name===name);assert.equal(row.past,false);assert.equal(row.countdown,null);
  }
  assert.equal(ended.find(r=>r.exam.name==='仅开始').past,false);
  assert.equal(examSchedule(exams,config,new Date('2026-11-08T16:00:00Z')).find(r=>r.exam.name==='仅开始').past,true);
});

test('filters and month groups preserve all source rows, with cross-year labels and pending dates last',()=>{
  const exams=data([exam('待定',''),exam('明年','2027-01-05 10:00–11:00'),exam('已考','2026-10-20 09:00–10:00'),exam('下一场','2026-11-08 19:00–20:30')]);
  const rows=examSchedule(exams,config,new Date('2026-10-26T02:22:30Z'));
  assert.deepEqual(rows.map(r=>r.exam.name),['已考','下一场','明年','待定']);
  assert.deepEqual(filterExamRows(rows).map(r=>r.exam.name),['下一场','明年','待定']);
  assert.deepEqual(filterExamRows(rows,'past').map(r=>r.exam.name),['已考']);
  assert.equal(filterExamRows(rows,'all').length,4);
  assert.deepEqual(examMonthGroups(filterExamRows(rows)).map(g=>[g.label,g.rows.length]),[['11月',1],['2027年1月',1],['时间待公布',1]]);
  assert.throws(()=>examSchedule({complete:false,exams:[]},config),/未查询完整/);
});

test('change markers compare course groups as multisets and do not leak a first-fetch badge',()=>{
  const a=exam('同课程','2026-11-08 19:00–20:30'),b=exam('同课程','2026-11-09 19:00–20:30');
  const previous=data([a,b,exam('另一门','2026-11-11 09:00–10:00')]);
  assert.equal(changedExamKeys(null,previous).size,0);
  assert.equal(changedExamKeys(previous,data([...previous.exams].reverse())).size,0);
  const changed=data([{...a,location:'示例楼 A202'},b,exam('另一门','2026-11-11 09:00–10:00'),exam('新安排','2026-12-01 09:00–10:00')]);
  assert.deepEqual(changedExamKeys(previous,changed),new Set([examChangeKey(a),examChangeKey(changed.exams[3])]));
  assert.deepEqual(changedExamKeys(previous,data([a])),new Set([examChangeKey(a)]));
});

test('current-week badge advances from the same school anchor at Beijing Monday',()=>{
  assert.equal(examCurrentWeek(config,new Date('2026-11-01T15:59:59Z')),8);
  assert.equal(examCurrentWeek(config,new Date('2026-11-01T16:00:00Z')),9);
  assert.equal(examCurrentWeek({},new Date('2026-11-01T16:00:00Z')),null);
});

test('next exam never skips an earlier announced date just because its clock is pending',()=>{
  const rows=examSchedule(data([exam('时刻待公布','2026-11-01'),exam('完整时间','2026-11-08 19:00–20:30')]),config,new Date('2026-10-26T02:22:30Z'));
  const next=nextExamRow(rows);assert.equal(next.exam.name,'时刻待公布');assert.equal(next.countdown,null);
});
