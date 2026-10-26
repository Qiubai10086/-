import test from 'node:test';
import assert from 'node:assert/strict';
import {weekDates,termWeeks,weekCourses,lessonGroups,timetableHtml,coursePalette,courseDetailHtml,shortLocation} from '../web/timetable.mjs';

const config={schoolDate:'2026-10-25',week:7,weekday:7,maxDate:'2027-01-24'};
const course={name:'合成测试课程',teacher:'测试教师',location:'测试楼101',weekday:1,periods:[1,2],weeks:[7,9],weekText:'7-9周(单)',periodText:'1-2节',adjusted:false,tentative:false};

test('teaching weeks use school anchor across month and year boundaries',()=>{
  assert.deepEqual(weekDates(config,8),['2026-10-26','2026-10-27','2026-10-28','2026-10-29','2026-10-30','2026-10-31','2026-11-01']);
  assert.equal(weekDates(config,20)[6],'2027-01-24');
  assert.equal(termWeeks(config),20);
});

test('week filtering preserves uncertain courses without calling them free time',()=>{
  const data={courses:[course,{...course,name:'待定课程',weeks:null},{...course,name:'未知节次',periods:null}]};
  assert.equal(weekCourses(data,7).placed.length,1);
  assert.equal(weekCourses(data,7).unplaced.length,2);
  assert.equal(weekCourses(data,8).placed.length,0);
  assert.deepEqual(weekCourses(data,8).unplaced.map(c=>c.name),['待定课程']);
});

test('overlapping and noncontiguous lessons stay visible',()=>{
  const second={...course,name:'重叠课程',periods:[2,3]};
  const third={...course,name:'分段课程',periods:[4,6]};
  const groups=lessonGroups([third,second,course]);
  assert.deepEqual(groups.map(g=>[g.start,g.end,g.courses.length]),[[1,3,2],[4,4,1],[6,6,1]]);
  const html=timetableHtml({courses:[course,second,third],extraCourses:[]},config,7);
  for(const item of [course,second,third])assert.ok(html.includes(item.name));
  assert.match(html,/时间重叠/);
});

test('render escapes school strings and preserves adjusted, tentative and extra courses',()=>{
  const data={courses:[{...course,name:'<img src=x onerror=alert(1)>',adjusted:true,tentative:true}],extraCourses:[{kind:'实践课程',text:'合成实践 & 17-18周'}]};
  const html=timetableHtml(data,config,7);
  assert.ok(!html.includes('<img'));
  assert.match(html,/&lt;img/);assert.match(html,/有调课记录/);assert.match(html,/待筛选/);
  assert.match(html,/合成实践 &amp; 17-18周/);
});

test('empty week and unresolved time have different messages',()=>{
  assert.match(timetableHtml({courses:[],extraCourses:[]},config,7),/本周没有固定节次的课程/);
  const html=timetableHtml({courses:[{...course,weeks:null}],extraCourses:[]},config,7);
  assert.match(html,/时间待核对/);
  assert.match(html,/本周没有能准确放入格子的课程/);
  assert.match(html,/合成测试课程/);
});

test('weekend lessons remain visible outside the five weekday columns',()=>{
  const data={courses:[course,{...course,name:'周六课程',weekday:6},{...course,name:'周日课程',weekday:7}],extraCourses:[]};
  const html=timetableHtml(data,config,7);
  const boundary=html.indexOf('<section class="tt-weekend">');
  assert.ok(boundary>0);
  const weekdays=html.slice(0,boundary),weekend=html.slice(boundary);
  assert.match(weekdays,/合成测试课程/);
  assert.doesNotMatch(weekdays,/周六课程|周日课程/);
  assert.match(weekend,/周六课程/);assert.match(weekend,/周日课程/);
  assert.match(weekend,/10\/24/);assert.match(weekend,/10\/25/);
});

test('course colors use the full term consistently across ordering and week changes',()=>{
  const names=Array.from({length:8},(_,i)=>`合成课程${i}`);
  const courses=names.map((name,i)=>({...course,name,weeks:[i%2?7:8]}));
  const palette=coursePalette(courses);
  assert.deepEqual(palette,coursePalette([...courses].reverse()));
  assert.equal(new Set(palette.values()).size,8);
  const repeated={...courses[0],weekday:2,weeks:[7]};
  const data={courses:[...courses,repeated],extraCourses:[]};
  const color=palette.get(repeated.name);
  assert.match(timetableHtml(data,config,7),new RegExp(`tt-color-${color}[^>]*data-course="8"`));
  assert.match(timetableHtml(data,config,8),new RegExp(`tt-color-${color}[^>]*data-course="0"`));
});

test('compact location keeps full original details available and escaped',()=>{
  const full={...course,name:'课程 <script>',location:'本部知行楼-C308-智慧教室',teacher:'教师 & 助教',adjusted:true,tentative:true};
  assert.equal(shortLocation(full.location),'知行 C308');
  const detail=courseDetailHtml(full);
  for(const text of ['本部知行楼-C308-智慧教室','教师 &amp; 助教','7-9周(单)','1-2节','有调课记录','待筛选'])assert.ok(detail.includes(text));
  assert.match(detail,/课程 &lt;script&gt;/);assert.doesNotMatch(detail,/<script>/);
});
