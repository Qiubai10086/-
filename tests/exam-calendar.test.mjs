import test from 'node:test';
import assert from 'node:assert/strict';
import {examSchedule} from '../web/exams.mjs';
import {calendarExamRows,makeExamCalendar} from '../web/exam-calendar.mjs';

const now=new Date('2026-11-06T12:00:00Z');
const exams=items=>examSchedule({complete:true,exams:items},{},now);
const fixture={name:'交通,工程;示例',kind:'期末',location:'示例楼\\A301\n东门',time:'2026-11-08 09:00–10:30'};
const exportRows=rows=>makeExamCalendar(rows,{term:'2026|3',now});

test('calendar uses Asia/Shanghai event times and both RFC 5545 alarms',()=>{
  const file=exportRows(exams([fixture]));
  assert.match(file,/TZID:Asia\/Shanghai\r\n/);
  assert.match(file,/DTSTART;TZID=Asia\/Shanghai:20261108T090000\r\nDTEND;TZID=Asia\/Shanghai:20261108T103000/);
  assert.equal((file.match(/BEGIN:VALARM/g)||[]).length,2);
  assert.match(file,/TRIGGER;VALUE=DATE-TIME:20261107T120000Z/);
  assert.match(file,/TRIGGER:-PT60M/);
  assert.match(file,/SUMMARY:交通\\,工程\\;示例/);
  assert.match(file,/LOCATION:示例楼\\\\A301\\n东门/);
});

test('calendar skips ended and unpublished exams without inventing a finish time',()=>{
  const rows=exams([fixture,{...fixture,name:'已考',time:'2026-11-06 09:00–10:30'},
    {...fixture,name:'待公布',time:'2026-11-08'},{...fixture,name:'未给结束',time:'2026-11-08 13:00'}]);
  assert.equal(calendarExamRows(rows).length,1);
  assert.doesNotMatch(exportRows(rows),/已考|待公布|未给结束/);
  assert.equal(exportRows(rows.filter(r=>r.exam.name!==fixture.name)),'');
});

test('identical imports use stable UIDs, and different sessions of one course keep distinct UIDs',()=>{
  const idList=file=>[...file.matchAll(/^UID:(.+)$/gm)].map(m=>m[1]);
  const rows=exams([fixture,{...fixture,time:'2026-11-09 09:00–10:30'},fixture]);
  const uids=idList(exportRows(rows));
  assert.equal(uids.length,2);
  assert.equal(new Set(uids).size,2);
  assert.deepEqual(idList(exportRows(rows.slice().reverse())).sort(),uids.sort());
  assert.deepEqual(idList(exportRows(exams([fixture]))),
    idList(exportRows(exams([{...fixture,location:'另一个教室',time:'2026-11-13 09:00–10:30'}]))));
});

test('UTF-8 line folding keeps 75-byte physical lines and restores the text',()=>{
  const name='虚构考试科目'.repeat(18);
  const file=exportRows(exams([{...fixture,name}]));
  assert.ok(file.split('\r\n').every(line=>Buffer.byteLength(line,'utf8')<=75));
  assert.ok(file.replaceAll('\r\n ','').includes('SUMMARY:'+name+'\r\n'));
});
