import test from 'node:test';
import assert from 'node:assert/strict';
import {gradeRoster,gradeSnapshot,gradeCoverage,gradeEntryTime,makeupWindow,matchMakeups} from '../web/grade-model.mjs';
import {gradeRow,fetchGrades} from '../web/native/grades.mjs';
import {examReminderCopy} from '../web/native/reminders-ui.mjs';

const config={account:'fictional-account',defaults:{xnm:2026,xqm:3}};
const grade={kcmc:'测试课程甲',kch:'TEST01',xnm:'2026',xqm:'12',cj:'合格',bfzcj:'59',xf:'2'};
const snapshot=rows=>({complete:true,checkedAt:'2027-03-04T01:00:00Z',terms:[{year:'2026',term:'3',rows}]});

test('school percentage overrides the displayed mark; fallback, blanks, and voided rows are distinct',()=>{
  assert.deepEqual(gradeRow(grade),{name:'测试课程甲',code:'TEST01',type:'',credits:2,score:'合格',failed:true});
  assert.equal(gradeRow({...grade,bfzcj:'62',cj:'不及格'}).failed,false);
  assert.equal(gradeRow({...grade,bfzcj:null,cj:'59'}).failed,true);
  assert.equal(gradeRow({...grade,bfzcj:null,cj:'不及格'}).failed,true);
  assert.equal(gradeRow({...grade,cj:''}).score,null);
  assert.equal(gradeRow({...grade,cjsfzf:'是'}),null);
});

test('first read or new term does not mark history as fresh; newly issued courses and missing roster rows are distinct',()=>{
  const a={name:'课程甲',code:'A',score:null},b={name:'课程乙',code:'B',score:'优秀'};
  const now=snapshot([{...a,score:'合格'},b]);
  assert.deepEqual(gradeSnapshot(now,null).terms[0].rows.map(row=>row.fresh),[false,false]);
  assert.deepEqual(gradeSnapshot(now,snapshot([a,b])).terms[0].rows.map(row=>row.fresh),[true,false]);
  assert.deepEqual(gradeRoster(now.terms[0],{courses:[a,{name:'课程丙'}]},[b]).map(row=>row.score),['合格','优秀',null]);
});

test('first verified day is 2027-02-15; either adjacent term matches by course code or name without duplicates',()=>{
  assert.equal(makeupWindow(config,Date.parse('2027-02-14T23:59:59+08:00')),null);
  const window=makeupWindow(config,Date.parse('2027-02-15T00:00:00+08:00'));
  assert.deepEqual(window.terms.map(term=>term.key),['2026|3','2026|12']);
  const changedName={name:'课程新名',code:'A',time:'2027-03-04 09:00-11:00',location:'测试楼'};
  const sameName={...changedName,name:'课程甲',code:'A2',time:'2027-03-05 09:00-11:00'};
  const unrelated={...changedName,name:'其他',code:'C'};
  const value={complete:true,terms:[{exams:[changedName]},{exams:[changedName,sameName,unrelated]}]};
  assert.deepEqual(matchMakeups(value,window,[{name:'课程甲',code:'A'}]),[{...changedName,makeup:true},{...sameName,makeup:true}]);
  const after=makeupWindow({...config,defaults:{xnm:2026,xqm:12}},Date.parse('2027-03-08T12:00:00+08:00'));
  assert.equal(after.direction,'previous');
  assert.deepEqual(after.terms,window.terms);
});

test('native grade query paginates personal grid, exposes no account fields and excludes a mismatched student',async()=>{
  const page='<input id="jsxx" value="xs"><select id="xnm"></select><select id="xqm"></select><table id="tabGrid"></table>';
  function session(other=false){
    const calls=[];
    return {calls,request:async(method,url,fields)=>{
      if(method==='GET')return {status:200,url,text:page,headers:{'content-type':'text/html'}};
      const index=Number(fields['queryModel.currentPage']);calls.push(fields);
      const row={...grade,kcmc:'虚构'+index,xh:other?'wrong':config.account,xm:'private-name'};
      return {status:200,url,headers:{'content-type':'application/json'},text:JSON.stringify({totalPage:2,totalResult:2,currentPage:index,items:[row]})};
    }};
  }
  const wire=session(),value=await fetchGrades(wire,config,{pause:async()=>{}});
  assert.deepEqual(wire.calls.map(call=>[call.xnm,call.xqm,call.kcbj,call['queryModel.currentPage']]),[['','','','1'],['','','','2']]);
  assert.equal(value.terms.find(term=>term.term==='12').rows.length,2);
  assert.doesNotMatch(JSON.stringify(value),/private-name|fictional-account|bfzcj/);
  await assert.rejects(fetchGrades(session(true),config,{pause:async()=>{}}),{code:'AUTH_REQUIRED'});
});

test('only the App card includes the enabled grade reminder',()=>{
  const state={permission:true,preferences:{},effective:{examNew:true,examChanges:true,gradeNew:true}};
  assert.deepEqual(examReminderCopy(state).lines,['教务新发布考试时提醒你','考试时间或地点变化时提醒你','出成绩时提醒你','点右上角铃铛调整']);
  assert.ok(!examReminderCopy({...state,permission:false}).lines.includes('出成绩时提醒你'));
});

test('selected term courses are deduplicated by code, void-only courses are excluded and exams do not set the total',()=>{
  const first={name:'甲',code:'A'}, renamed={name:'甲改名',code:'A'}, second={name:'甲',code:'B'}, practice={name:'实训'}, voided={name:'作废',code:'Z'};
  const timetable={complete:true,gradeCourses:[first,renamed,second,practice,voided]};
  const record={rows:[{...renamed,score:'70'},{...practice,score:'优秀'}],voidedCourses:[voided]};
  assert.deepEqual(gradeCoverage(record,timetable),{issued:2,total:3,knownTotal:3,complete:false,pending:[second]});
  const complete={...record,rows:[...record.rows,{...second,score:'良好'}]};
  assert.equal(gradeCoverage(complete,timetable).complete,true);
  assert.equal(gradeCoverage(complete,{complete:true,courses:timetable.gradeCourses}).total,null);
  const over={...complete,rows:[...complete.rows,{name:'仅见于成绩页',code:'X',score:'60'}]};
  assert.equal(gradeCoverage(over,timetable).total,null);
  assert.equal(gradeCoverage(over,timetable).knownTotal,4);
  assert.equal(gradeCoverage({...record,rows:[...record.rows,over.rows.at(-1)]},timetable).knownTotal,4);
  assert.equal(gradeCoverage(over,{complete:true,courses:timetable.gradeCourses}).knownTotal,null);
  const ambiguous={rows:[{name:'甲',score:'80'}]};
  assert.equal(gradeCoverage(ambiguous,{complete:true,gradeCourses:[first,second]}).knownTotal,null);
  assert.equal(gradeCoverage(over,timetable).complete,false);
});

test('grade entry text keeps date-only precision, uses school entry before submission and skips unknown values',()=>{
  assert.equal(gradeEntryTime('2027-01-06'),'2027-01-06');
  assert.equal(gradeEntryTime('2027-01-06 09:07:55'),'2027-01-06 09:07');
  assert.equal(gradeEntryTime('2027-02-31 09:07'),null);
  assert.equal(gradeRow({...grade,cjbdsj:'2027-01-06 09:07:55',tjsj:'2027-01-07 10:30:00'}).enteredAt,'2027-01-06 09:07');
  assert.equal(gradeRow({...grade,cjbdsj:'',tjsj:'2027-01-07'}).enteredAt,'2027-01-07');
  const rows=[{name:'虚构',code:'X',score:'80',enteredAt:'2027-01-06 09:00'},{name:'虚构',code:'X',score:'60',enteredAt:'2027-01-07'}];
  assert.equal(gradeSnapshot(snapshot(rows),null).terms[0].latestEntry,'2027-01-07');
});
