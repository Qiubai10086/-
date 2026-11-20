import test from 'node:test';
import assert from 'node:assert/strict';
import {schoolClock,classroomRows,roomFilterEmptyMessage,orderedRoomBuildings,classroomPage,CLASSROOM_TIMES,classroomClockAtMinute,snapClassroomMinute,classroomTimeLabel,classroomStatusAt} from '../web/classrooms-data.mjs';

const room=code=>({code,name:`示例楼 ${code}`,capacity:80,building:'example'});
function periods(windows,missing=[]){
  return Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{complete:!missing.includes(i+1),rooms:Object.entries(windows).filter(([,free])=>free.includes(i+1)).map(([code])=>room(code))}]));
}
const clock={period:3,progress:.5,nextPeriod:3};

test('U21 lesson time prioritizes the current run, then the earliest future run',()=>{
  const data=periods({A:[3,4],B:[3,4,5,6],C:[3,4,5],D:[5,6],E:[4],F:[1,2],G:[7,8]});
  const rows=classroomRows(data,{favorites:new Set(['A','B','D','G']),clock});
  assert.deepEqual(rows.map(r=>r.code),['B','C','A','E','D','G','F']);
  assert.equal(rows[0].remaining,3.5);assert.equal(rows[0].availableUntil,6);
  assert.equal(rows.find(r=>r.code==='F').availability,'none-left');
  assert.equal(rows.find(r=>r.code==='E').nextStart,4);
});

const order=(windows,{favorites=[],minimum=1,at=clock}={})=>
  classroomRows(periods(windows),{favorites:new Set(favorites),minimum,clock:at}).map(r=>r.code);

test('U21 the current run outranks more total free periods and a later longer run',()=>{
  assert.deepEqual(order({A102:[3,4,5],C405:[3,5,7,9,10,11,12]}),['A102','C405']);
});
test('U21 rooms starting later use the length of the first run to break a tie',()=>{
  assert.deepEqual(order({A102:[4,7,8,9,10,11,12],C405:[4,5,6,7],C102:[5,6,7,8,9,10,11,12]}),
    ['C405','A102','C102']);
  assert.deepEqual(order({A102:[3,7,8,9,10],C405:[4,5,6,7,8,9]},{minimum:4}),['A102','C405']);
});
test('U21 a break ranks rooms from the next lesson',()=>{
  const at=schoolClock(new Date('2026-11-20T02:46:00Z'));
  assert.deepEqual(order({A102:[3,5,6,7,8],C405:[4,5],C108:[3,4,5,6]},{at}),['C108','C405','A102']);
});
test('U21 lunch ranks C310, C108, then C211, with or without the four-period filter',()=>{
  const at=schoolClock(new Date('2026-11-20T04:30:00Z'));
  const windows={C108:[5,6,7,8],C211:[7,8,9,10,11,12],C310:[5,6,7,8,9,10,11,12]};
  for(const minimum of [1,4])assert.deepEqual(order(windows,{at,minimum}),['C310','C108','C211']);
});
test('U21 after the last class only favorites, floor and room numbers break ties',()=>{
  const at=schoolClock(new Date('2026-11-20T13:36:00Z'));
  assert.deepEqual(order({A101:[1],A201:[10,11,12],C405:[7]},{at,favorites:['C405']}),['C405','A101','A201']);
});
test('favorites are the next tiebreaker even if on a higher floor',()=>{
  assert.deepEqual(order({A102:[4,5],C405:[4,5]},{favorites:['C405']}),['C405','A102']);
});
test('lower floors precede wings, then same-floor room codes sort A before C and numerically',()=>{
  assert.deepEqual(order({C409:[3],A206:[3],C105:[3],A110:[3],A102:[3],A109:[3],C102:[3]}),
    ['A102','A109','A110','C102','C105','A206','C409']);
});
test('today clips a running span, other dates count the full day, and filtering keeps the order',()=>{
  const windows={A102:[1,2,3,4,5],C405:[5,6,7,8],A109:[1,2,3,4]};
  const at={...clock,period:5,nextPeriod:5,isToday:true};
  const rows=classroomRows(periods(windows),{clock:at,minimum:4});
  assert.deepEqual(rows.map(r=>[r.code,r.freePeriods,r.longestFree]),[['C405',4,4]]);
  assert.deepEqual(order(windows,{at:{...at,isToday:false},minimum:4}),['A102','A109','C405']);
});
test('U20 counts only the current and later periods during a lesson',()=>{
  const at=schoolClock(new Date('2026-11-20T02:41:00Z'));
  const windows={A102:[1,2,3,4,5,6]};
  assert.equal(at.currentPeriod,3);
  assert.deepEqual(order(windows,{at,minimum:4}),['A102']);
  assert.deepEqual(order(windows,{at,minimum:6}),[]);
});

test('U20 a break starts the count from the next lesson, including across lunch',()=>{
  const at=schoolClock(new Date('2026-11-20T02:46:00Z'));
  const windows={A102:[3,4,5,6,7,8,9]};
  assert.equal(at.phase,'break');
  assert.equal(at.nextPeriod,4);
  assert.deepEqual(order(windows,{at,minimum:6}),['A102']);
  assert.deepEqual(order(windows,{at,minimum:8}),[]);
});

test('U20 tomorrow counts all twelve periods irrespective of the current time of day',()=>{
  const at=schoolClock(new Date('2026-11-20T12:20:00Z'),'2026-11-21');
  assert.deepEqual(order({A102:[1,2,3,4,5,6,7,8]},{at,minimum:8}),['A102']);
  assert.deepEqual(order({A102:[1,2,3,4,5,6,7]},{at,minimum:8}),[]);
});

test('U20 an empty today, tomorrow or pending query uses the appropriate message',()=>{
  const now=new Date('2026-11-20T02:41:00Z');
  const at=schoolClock(now);
  assert.equal(roomFilterEmptyMessage(periods({}),8,at),'今天剩下的时间没有连续 8 节空闲的教室');
  assert.equal(roomFilterEmptyMessage(periods({},[4]),8,at),'尚无可确认的空闲结果');
  assert.equal(roomFilterEmptyMessage(periods({},[1,2]),8,at),'今天剩下的时间没有连续 8 节空闲的教室');
  assert.equal(roomFilterEmptyMessage({},4,schoolClock(new Date('2026-11-20T14:00:00Z'))),'今天剩下的时间没有连续 4 节空闲的教室');
  assert.equal(roomFilterEmptyMessage(periods({}),8,schoolClock(now,'2026-11-21')),'当天没有连续 8 节空闲的教室');
});

test('top buildings follow the school labels and keep the rest stable',()=>{
  const names=['操场','通方楼','第二实验楼','思源楼','知行楼','报告厅'];
  assert.deepEqual(orderedRoomBuildings(names.map(text=>({text}))).map(x=>x.text),
    ['知行楼','思源楼','通方楼','操场','第二实验楼','报告厅']);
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


test('inspection clock maps lesson/gap times and snaps to actual start/end boundaries',()=>{
  const at1500=classroomClockAtMinute(15*60,'2026-10-26');
  assert.equal(at1500.period,6);assert.equal(at1500.progress,40/45);
  assert.equal(snapClassroomMinute(900),905);assert.equal(classroomTimeLabel(905),'15:05');
  assert.equal(snapClassroomMinute(600),600);assert.equal(snapClassroomMinute(479),480);
  const atEnd=classroomClockAtMinute(905);assert.equal(atEnd.phase,'break');assert.equal(atEnd.nextPeriod,7);
  assert.equal(atEnd.line.afterPeriod,6);assert.equal(atEnd.line.progress,0);
  assert.equal(classroomClockAtMinute(480).period,1);assert.equal(classroomTimeLabel(1295),'21:35');
});

test('inspection statuses retain the room order and use complete contiguous availability',()=>{
  const data=periods({A:[3,4,5,6,7,8],B:[5,6],C:[1,2]},[12]);
  const rows=classroomRows(data,{clock});const order=rows.map(row=>row.code);
  const status=rows.map(row=>[row.code,classroomStatusAt(row,classroomClockAtMinute(900))]);
  assert.deepEqual(status.find(([code])=>code==='A')[1],{state:'free',text:'空闲至 17:05'});
  assert.deepEqual(status.find(([code])=>code==='B')[1],{state:'free',text:'空闲至 15:05'});
  assert.deepEqual(status.find(([code])=>code==='C')[1],{state:'busy',text:'有课'});
  assert.deepEqual(classroomStatusAt(rows[0],classroomClockAtMinute(1250)),{state:'unknown',text:'待查询'});
  assert.deepEqual(rows.map(row=>row.code),order);
});


test('inspection break uses the next lesson and final end leaves every known room free',()=>{
  const rows=classroomRows(periods({A:[4,5,6],B:[4],C:[7]}),{clock});
  const noon=classroomClockAtMinute(750);
  assert.equal(noon.phase,'break');assert.equal(noon.nextPeriod,5);
  assert.deepEqual(classroomStatusAt(rows.find(r=>r.code==='A'),noon),{state:'free',text:'空闲至 15:05'});
  assert.deepEqual(classroomStatusAt(rows.find(r=>r.code==='B'),noon),{state:'busy',text:'有课'});
  const end=classroomClockAtMinute(1295);
  assert.equal(end.phase,'after');
  for(const row of rows)assert.deepEqual(classroomStatusAt(row,end),{state:'free',text:'空闲'});
  // Display-only end-of-day status never alters source availability.
  assert.equal(rows.find(r=>r.code==='B').cells[11],'unavailable');
});
