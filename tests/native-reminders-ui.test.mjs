import test from 'node:test';import assert from 'node:assert/strict';import {reminderEnabled,reminderDefaultsHint,reminderDescriptions} from '../web/native/reminders-ui.mjs';
test('new exams enable their own bell, have separate descriptions, and granted hints never invent enabled settings',()=>{
 const state={permission:true,defaultsHintPending:['exams','timetable','classrooms'],preferences:{classLead:15,firstOnly:false,examLeadMinutes:60},effective:{classes:true,classChanges:true,examNew:true,examChanges:true,examDayBefore:true,examLead:true}};
 assert.equal(reminderEnabled({permission:true,effective:{examNew:true}},'exams'),true);
 assert.equal(reminderDescriptions.examNew,'教务新发布考试时提醒你');assert.equal(reminderDescriptions.examChanges,'已有考试改时间或换教室时提醒你');
 assert.match(reminderDefaultsHint(state,'exams'),/有新考试、考试时间地点变动、考前一天 20:00、考前 60 分钟，可随时关闭/);assert.match(reminderDefaultsHint(state,'timetable'),/每节课/);assert.match(reminderDefaultsHint(state,'classrooms'),/默认关闭/);
 assert.ok(!reminderDefaultsHint({...state,effective:{...state.effective,examLead:false}},'exams').includes('考前 60 分钟'));assert.equal(reminderDefaultsHint({...state,permission:false},'exams'),'');assert.equal(reminderDefaultsHint({...state,defaultsHintPending:[]},'exams'),'');
 for(const key of ['classes','classChanges','tomorrow','examNew','examChanges','examDayBefore','examLead','examStudy','roomSummary','favoritesOnly'])assert.ok(reminderDescriptions[key]);
});
test('bells reflect granted and enabled reminders for their own page only',()=>{const state={permission:true,effective:{classes:true,classChanges:false,tomorrow:false,examChanges:false,examDayBefore:false,examLead:false,examStudy:false,roomSummary:true}};assert.equal(reminderEnabled(state,'timetable'),true);assert.equal(reminderEnabled(state,'exams'),false);assert.equal(reminderEnabled(state,'classrooms'),true);assert.equal(reminderEnabled({...state,permission:false},'timetable'),false);assert.equal(reminderEnabled(null,'timetable'),false);});
