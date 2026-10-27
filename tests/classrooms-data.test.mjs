import test from 'node:test';
import assert from 'node:assert/strict';
import {schoolClock,classroomRows,classroomPage,CLASSROOM_TIMES} from '../web/classrooms-data.mjs';

const room=code=>({code,name:`示例楼 ${code}`,capacity:80,building:'example'});
function periods(windows,missing=[]){
  return Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{complete:!missing.includes(i+1),rooms:Object.entries(windows).filter(([,free])=>free.includes(i+1)).map(([code])=>room(code))}]));
}
const clock={period:3,progress:.5,nextPeriod:3};

test('four groups use remaining availability, not a favorite-only prefix',()=>{
  const data=periods({A:[3,4],B:[3,4,5,6],C:[3,4,5],D:[5,6],E:[4],F:[1,2],G:[7,8]});
  const rows=classroomRows(data,{favorites:new Set(['A','B','D','G']),clock});
  assert.deepEqual(rows.map(r=>r.code),['B','A','C','E','D','G','F']);
  assert.deepEqual(rows.map(r=>r.group),[0,0,1,2,2,2,3]);
  assert.equal(rows[0].remaining,3.5);assert.equal(rows[0].availableUntil,6);
  assert.equal(rows.find(r=>r.code==='D').favorite,true);
  assert.equal(rows.find(r=>r.code==='F').availability,'none-left');
  assert.equal(rows.find(r=>r.code==='E').nextStart,4);
});

test('only three current favorites lead; extras mix by remaining length without duplication',()=>{
  const data=periods({A:[3,4],B:[3,4,5],C:[3,4,5,6],D:[3,4,5,6,7],E:[3,4,5,6,7,8],F:[3,4,5,6],G:[5,6]});
  const rows=classroomRows(data,{favorites:new Set(['A','B','C','D','G']),clock});
  assert.deepEqual(rows.map(r=>r.code),['D','C','B','E','F','A','G']);
  assert.deepEqual(rows.map(r=>r.group),[0,0,0,1,1,1,2]);
  assert.equal(rows.find(r=>r.code==='A').favorite,true);
  assert.equal(new Set(rows.map(r=>r.code)).size,rows.length);
});

test('unknown and incomplete periods cannot bridge a free run',()=>{
  const rows=classroomRows(periods({A:[1,2,3,4]},[2]),{clock:{period:1,progress:0,nextPeriod:1}});
  assert.equal(rows.length,1);assert.equal(rows[0].remaining,1);
  assert.deepEqual(rows[0].cells.slice(0,4),['free','unknown','free','free']);
  assert.deepEqual(rows[0].spans.slice(0,3).map(s=>[s.start,s.end,s.free,s.known]),[[1,1,true,true],[2,2,false,false],[3,4,true,true]]);
  assert.equal(classroomRows(periods({B:[2]},[2])).length,0);
});

test('minimum filter keeps shorter windows for a matching room and crosses lunch by period number',()=>{
  const data=periods({A:[1,4,5,6,7],B:[1,2],C:[8,9,10,11]});
  const rows=classroomRows(data,{minimum:4,clock});
  assert.deepEqual(new Set(rows.map(r=>r.code)),new Set(['A','C']));
  assert.ok(rows.find(r=>r.code==='A').spans.some(s=>s.start===1&&s.free&&!s.matches));
  assert.ok(rows.find(r=>r.code==='A').spans.some(s=>s.start===4&&s.end===7&&s.matches));
});

test('optional catalog supports no-free rows without inventing unseen rooms',()=>{
  const data=periods({A:[1]});
  assert.deepEqual(classroomRows(data).map(r=>r.code),['A']);
  const rows=classroomRows(data,{catalog:[room('A'),{...room('B'),capacity:null}],clock});
  assert.deepEqual(rows.map(r=>r.code),['A','B']);
  assert.equal(rows[1].availability,'none-today');assert.equal(rows[1].capacity,null);
  assert.equal(rows[0].capacity,80);
  assert.equal(classroomRows(periods({},[11]),{catalog:[room('B')],clock})[0].availability,'unknown');
});

test('Shanghai clock uses all twelve confirmed lessons and interpolates gaps',()=>{
  const lesson=schoolClock(new Date('2026-10-27T02:22:30Z'),'2026-10-27');
  assert.equal(lesson.date,'2026-10-27');assert.equal(lesson.period,3);assert.equal(lesson.progress,.5);
  assert.equal(lesson.currentPeriod,3);assert.equal(lesson.position,2.5);assert.equal(lesson.isToday,true);
  assert.deepEqual(lesson.line,{period:3,progress:.5});
  const gap=schoolClock(new Date('2026-10-27T01:45:00Z'));
  assert.equal(gap.phase,'break');assert.equal(gap.period,null);assert.equal(gap.nextPeriod,3);
  assert.equal(gap.position,2);
  assert.deepEqual(gap.line,{afterPeriod:2,progress:.4});
  const lunch=schoolClock(new Date('2026-10-27T04:32:30Z'));
  assert.deepEqual(lunch.line,{afterPeriod:4,progress:.5});
  const dinner=schoolClock(new Date('2026-10-27T09:32:30Z'));
  assert.deepEqual(dinner.line,{afterPeriod:8,progress:.5});
  assert.equal(schoolClock(new Date('2026-10-27T12:00:00Z')).period,11);
  const twelfth=schoolClock(new Date('2026-10-27T13:12:30Z'));
  assert.equal(twelfth.period,12);assert.equal(twelfth.position,11.5);
  assert.deepEqual(CLASSROOM_TIMES.slice(10),[['20:00','20:45'],['20:50','21:35']]);
  assert.equal(CLASSROOM_TIMES.length,12);
});

test('now line disappears at 21:35 and stays absent until 08:00',()=>{
  assert.equal(schoolClock(new Date('2026-10-27T13:34:59Z')).period,12);
  const after=schoolClock(new Date('2026-10-27T13:35:00Z'));
  assert.equal(after.phase,'after');assert.equal(after.line,null);assert.equal(after.nextPeriod,13);
  const before=schoolClock(new Date('2026-10-27T23:59:59Z'));
  assert.equal(before.phase,'before');assert.equal(before.line,null);assert.equal(before.nextPeriod,1);
  const first=schoolClock(new Date('2026-10-28T00:00:00Z'));
  assert.equal(first.period,1);assert.deepEqual(first.line,{period:1,progress:0});
  assert.equal(classroomRows(periods({A:[11,12]}),{clock:after})[0].nowFree,false);
});

test('other selected dates do not claim a current lesson or draw a now line',()=>{
  const instant=new Date('2026-10-27T02:22:30Z');
  const future=schoolClock(instant,'2026-10-28'),past=schoolClock(instant,'2026-10-26');
  assert.equal(future.phase,'future');assert.equal(future.nextPeriod,1);assert.equal(future.line,null);
  assert.equal(future.isToday,false);
  assert.equal(past.phase,'past');assert.equal(past.nextPeriod,13);assert.equal(past.line,null);
  assert.equal(classroomRows(periods({A:[3,4]}),{clock:future})[0].group,2);
  assert.equal(classroomRows(periods({A:[3,4]}),{clock:past})[0].availability,'none-left');
});

test('pagination shares stable order across desktop ten and future mobile four',()=>{
  const rows=Array.from({length:13},(_,i)=>({code:i}));
  const desktop=classroomPage(rows,2,10);assert.deepEqual(desktop.rows.map(r=>r.code),[10,11,12]);assert.equal(desktop.totalPages,2);
  const mobile=classroomPage(rows,2,4);assert.deepEqual(mobile.rows.map(r=>r.code),[4,5,6,7]);assert.equal(mobile.totalPages,4);
  assert.equal(classroomPage(rows,100,4).page,4);assert.equal(classroomPage([],1,10).totalPages,1);
  assert.throws(()=>classroomPage(rows,1,0),RangeError);
});
