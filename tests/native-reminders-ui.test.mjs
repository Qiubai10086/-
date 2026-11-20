import test from 'node:test';import assert from 'node:assert/strict';import {examReminderCopy,reminderEnabled,reminderDefaultsHint,reminderDescriptions,reminderDescription,examBeforeParts,examLeadChoices,examStudyDayChoices} from '../web/native/reminders-ui.mjs';
const preferences={classLead:15,firstOnly:false,examBefore:true,examDayBefore:true,examDayBeforeTime:'20:00',examLead:true,examLeadMinutes:60,examStudyDays:7,examStudyTime:'20:00',tomorrowTime:'21:00',roomTime:'07:30',favoritesOnly:false};
test('new exams retain their own description; granted hints list the combined card and actual enabled choices only',()=>{
 const state={permission:true,defaultsHintPending:['exams','timetable','classrooms'],preferences,effective:{classes:true,classChanges:true,examNew:true,examChanges:true,examBefore:true}};
 assert.equal(reminderEnabled({permission:true,effective:{examNew:true}},'exams'),true);
 assert.equal(reminderDescriptions.examNew,'教务新发布考试时提醒你');assert.equal(reminderDescriptions.examChanges,'已有考试改时间或换教室时提醒你');
 assert.equal(reminderDefaultsHint(state,'exams'),'已为你开启：有新考试、考试时间地点变动、考前提醒（前一天 20:00、提前 60 分钟），可随时关闭');
 assert.match(reminderDefaultsHint(state,'timetable'),/每节课/);assert.match(reminderDefaultsHint(state,'classrooms'),/默认关闭/);
 assert.ok(!reminderDefaultsHint({...state,effective:{...state.effective,examBefore:false}},'exams').includes('考前提醒'));
 assert.equal(reminderDefaultsHint({...state,permission:false},'exams'),'');assert.equal(reminderDefaultsHint({...state,defaultsHintPending:[]},'exams'),'');
});
test('descriptions track saved choices, including hidden options, without resetting user values',()=>{
 const p={...preferences,examDayBeforeTime:'23:30',examLeadMinutes:180,examStudyDays:14,examStudyTime:'06:00',tomorrowTime:'22:30',classLead:20,firstOnly:true,roomTime:'08:15',favoritesOnly:true};
 assert.equal(reminderDescription('examBefore',p),'前一天 23:30、提前 180 分钟提醒你');
 assert.equal(reminderDescription('examBefore',{...p,examDayBefore:false}),'提前 180 分钟提醒你');
 assert.equal(reminderDescription('examBefore',{...p,examLead:false}),'前一天 23:30提醒你');
 assert.equal(examBeforeParts({...p,examDayBefore:false,examLead:false}),'');
 assert.equal(reminderDescription('examStudy',p),'考前 14 天 06:00 提醒你开始复习');
 assert.equal(reminderDescription('tomorrow',p),'每晚 22:30 预告明天的课，没课不发送');
 assert.equal(reminderDescription('classes',p),'提前 20 分钟，只提醒每天第一节');
 assert.equal(reminderDescription('roomSummary',p),'每天 08:15 发送常用教室摘要，系统可能延迟几分钟');
 assert.deepEqual(examLeadChoices,[30,60,90,120,180]);assert.deepEqual(examStudyDayChoices,[1,3,5,7,14]);
});
test('bells reflect granted and enabled main reminders for their own page only',()=>{const state={permission:true,effective:{classes:true,classChanges:false,tomorrow:false,examChanges:false,examBefore:false,examDayBefore:true,examLead:true,examStudy:false,roomSummary:true}};assert.equal(reminderEnabled(state,'timetable'),true);assert.equal(reminderEnabled(state,'exams'),false);assert.equal(reminderEnabled(state,'classrooms'),true);assert.equal(reminderEnabled({...state,permission:false},'timetable'),false);assert.equal(reminderEnabled(null,'timetable'),false);});

test('exam page copy follows actual permission, enabled children and customized times',()=>{
 const p={...preferences,examDayBeforeTime:'23:30',examLeadMinutes:180,examStudyDays:14,examStudyTime:'06:00'};
 const s={permission:true,preferences:p,effective:{examNew:true,examChanges:false,examBefore:true,examDayBefore:true,examLead:false,examStudy:true}};
 const copy=examReminderCopy(s);
 assert.equal(copy.title,'查之考试提醒');
 assert.deepEqual(copy.lines,['教务新发布考试时提醒你','前一天 23:30提醒你','考前 14 天 06:00 提醒你复习','点右上角铃铛调整']);
 assert.deepEqual(examReminderCopy({...s,effective:{}}).lines,['考试提醒已关闭','点右上角铃铛调整']);
 assert.deepEqual(examReminderCopy({...s,permission:false}).lines,['通知未开启，考试提醒暂不发送','点右上角铃铛调整']);
 assert.doesNotMatch(JSON.stringify(copy),/Hark|提前 7 天|1–2/);
 assert.match(examReminderCopy(null).lines[0],/正在读取/);
});
