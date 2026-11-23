import test from 'node:test';
import assert from 'node:assert/strict';
import {weekDates,termWeeks,weekCourses,lessonGroups,timetableHtml,timetableParts,timetableDayListHtml,timetableLoadingHtml,coursePalette,courseDetailHtml,shortLocation,locationHtml,shortCourseName,nextLessonState,lessonFill,sidebarTextHtml} from '../web/timetable.mjs';

test('live course fill uses the whole consecutive class, including its short break',()=>{
  assert.equal(lessonFill(1,2,479),null);
  assert.equal(lessonFill(1,2,480),0);
  assert.equal(lessonFill(1,2,527.5),.5);
  assert.equal(lessonFill(1,2,575),null);
});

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
});
test('render escapes school strings and preserves adjusted, tentative and extra courses',()=>{
  const data={courses:[{...course,name:'<img src=x onerror=alert(1)>',adjusted:true,tentative:true}],extraCourses:[{kind:'实践课程',text:'合成实践 & 17-18周'}]};
  const html=timetableHtml(data,config,7);
  assert.ok(!html.includes('<img'));
  assert.match(html,/&lt;img/);assert.match(html,/有调课记录/);assert.match(html,/待筛选/);
  assert.match(html,/合成实践 &amp; 17-18周/);assert.match(html,/tt-start-1 tt-length-2/);
});
test('empty week and unresolved time have different messages',()=>{
  assert.match(timetableHtml({courses:[],extraCourses:[]},config,7),/本周没有课程安排/);
  const html=timetableHtml({courses:[{...course,weeks:null}],extraCourses:[]},config,7);
  assert.match(html,/时间待核对/);assert.doesNotMatch(html,/本周没有课程安排/);
});

test('weekend lessons remain visible outside the five weekday columns',()=>{
  const {grid:weekdayPart,arrangements:weekendPart}=timetableParts({courses:[course,{...course,name:'周六课程',weekday:6},{...course,name:'周日课程',weekday:7}],extraCourses:[]},config,7);
  assert.match(weekdayPart,/合成测试课程/);
  assert.doesNotMatch(weekdayPart,/周六课程|周日课程/);
  assert.match(weekendPart,/周六课程/);assert.match(weekendPart,/周日课程/);
  assert.match(weekendPart,/10\/24/);assert.match(weekendPart,/10\/25/);
  assert.equal(timetableParts({courses:[course],extraCourses:[]},config,7).arrangements,'');
  const weekendOnly=timetableParts({courses:[{...course,weekday:6}],extraCourses:[]},config,7);
  assert.match(weekendOnly.grid,/本周工作日没有课程安排/);
  assert.match(weekendOnly.arrangements,/周六/);
});

test('prescribed course colors stay fixed and unknown identities do not shift when courses are added',()=>{
  const names=['铁路旅客运输','铁路站场与枢纽','交通运输自动控制原理','交通运输系统规划','习近平新时代中国特色社会主义思想概论','科技论文写作与文献检索','铁路货物运输','集装箱运输与多式联运'];
  const courses=names.map((name,i)=>({...course,name,weeks:[i%2?7:8]}));
  const palette=coursePalette(courses);
  assert.deepEqual(palette,coursePalette([...courses].reverse()));
  for(const [i,name] of names.entries())assert.equal(palette.get(name),i);
  const unknown={...course,name:'新增选修课程'};
  assert.equal(coursePalette([unknown]).get(unknown.name),coursePalette([...courses,unknown,{...course,name:'另一门新课程'}]).get(unknown.name));
  const repeated={...courses[0],weekday:2,weeks:[8]};
  const data={courses:[...courses,repeated],extraCourses:[]};
  const color=palette.get(repeated.name);
  assert.match(timetableHtml(data,config,8),new RegExp(`tt-color-${color}[^>]*data-course="8"`));
});

test('compact location keeps full original details available and escaped',()=>{
  const full={...course,name:'课程 <script>',location:'本部知行楼-C308-智慧教室',teacher:'教师 & 助教',adjusted:true,tentative:true};
  assert.equal(shortLocation(full.location),'知行C308');
  assert.equal(shortLocation('本部思源楼-307'),'思源307');
  assert.equal(shortLocation('本部知行楼-C000-智慧教室'),'知行C000');
  assert.equal(shortLocation('本部思源楼-000'),'思源000');
  const grid=timetableParts({courses:[full],extraCourses:[]},config,7).grid;
  assert.match(grid,/<span class="tt-full-room">本部知行楼-<wbr><span class="location-code">C308<\/span><wbr><\/span>/);
  assert.match(grid,/<span class="tt-full-teacher">教师 &amp; 助教<\/span>/);
  assert.doesNotMatch(grid,/<span class="tt-full-room">[^<]*智慧/);
  const detail=courseDetailHtml(full);
  assert.match(detail,/本部知行楼-C308-智慧教室/);
  assert.match(detail,/教师 &amp; 助教/);
  assert.match(detail,/7-9周\(单\)/);
  assert.match(detail,/有调课记录/);assert.match(detail,/待筛选/);
  assert.match(detail,/课程 &lt;script&gt;/);assert.doesNotMatch(detail,/<script>/);
});

test('grid abbreviations never replace full source names or details',()=>{
  const name='习近平新时代中国特色社会主义思想概论';
  const full={...course,name};
  assert.equal(shortCourseName(name),'习近平思想概论');
  assert.equal(shortCourseName('集装箱运输与多式联运'),'集装箱多式联运');
  assert.equal(shortCourseName('短课程名称'),'短课程名称');
  assert.equal(shortCourseName('新课程非常长的名称与实验'),'新课程非常长的');
  const html=timetableHtml({courses:[full],extraCourses:[]},config,7);
  assert.match(html,/<span class="n"><span class="tt-word">习近平<\/span><wbr><span class="tt-word">思想<\/span><wbr><span class="tt-word">概论<\/span><\/span>/);
  assert.match(html,new RegExp(`aria-label="${name}`));
  assert.match(courseDetailHtml(full),new RegExp(name));
  assert.equal(full.name,name);
});

test('rest dividers do not hide lessons and the confirmed late times are shared',()=>{
  const spanning={...course,periods:[4,5,8,9],periodText:'4-5,8-9节'};
  const groups=lessonGroups([spanning]);
  assert.deepEqual(groups.map(g=>[g.start,g.end]),[[4,4],[5,5],[8,8],[9,9]]);
  const html=timetableHtml({courses:[spanning],extraCourses:[]},config,7);
  assert.match(html,/class="x-band tt-lunch">午休/);
  assert.match(html,/class="x-band tt-evening">晚间/);
  assert.equal((html.match(/data-course="0"/g)||[]).length,4);
  assert.match(html,/class="x-p tt-start-10"><b>10<\/b><small><span class="tt-clock-start">18:50<\/span><span class="tt-clock-end">19:35<\/span><\/small>/);
  assert.match(html,/class="x-p tt-start-11"><b>11<\/b><small><span class="tt-clock-start">20:00/);
  assert.match(html,/class="x-p tt-start-12"><b>12<\/b><small><span class="tt-clock-start">20:50/);
  assert.match(html,/21:35/);
});

test('loading preserves all twelve period lines without claiming an empty personal week',()=>{
  const html=timetableLoadingHtml(config,8);
  assert.equal((html.match(/class="x-p tt-start-/g)||[]).length,12);
  assert.match(html,/tt-loading-block/);assert.match(html,/正在读取学校课程表/);
  assert.doesNotMatch(html,/data-course=|本周没有课程安排/);
});


test('next lesson uses Shanghai today independently of browsed week, includes progress and stops after last class',()=>{
 const anchor={schoolDate:'2026-10-26',week:8,weekday:1};
 const data={courses:[{...course,weeks:[8],periods:[1,2]}]};
 const upcoming=nextLessonState(data,anchor,new Date('2026-10-25T23:40:00Z'));
 assert.equal(upcoming.phase,'next');assert.equal(upcoming.minutes,20);assert.equal(upcoming.start,'08:00');
 const current=nextLessonState(data,anchor,new Date('2026-10-26T00:20:00Z'));
 assert.equal(current.phase,'current');assert.equal(current.minutes,75);assert.equal(current.progress,20/95);
 assert.equal(nextLessonState(data,anchor,new Date('2026-10-26T01:35:00Z')).phase,'done');
 assert.equal(nextLessonState(data,anchor,new Date('2026-10-27T00:00:00Z')).phase,'later');
 assert.equal(nextLessonState(data,anchor,new Date('2026-10-31T00:00:00Z')).phase,'later');
});

test('next lesson splits noncontiguous periods and never fabricates unresolved course time',()=>{
 const anchor={schoolDate:'2026-10-26',week:8,weekday:1};
 const source={courses:[{...course,weeks:[8],periods:[4,6]},{...course,weeks:null,periods:null}]};
 const gap=nextLessonState(source,anchor,new Date('2026-10-26T04:00:00Z'));
 assert.equal(gap.phase,'next');assert.equal(gap.start,'14:20');assert.equal(gap.minutes,140);
 assert.equal(nextLessonState({courses:[{...course,weeks:null}]},anchor,new Date('2026-10-26T00:00:00Z')).phase,'later');
});


test('sidebar no-wrap atoms preserve timestamps and known words while escaping source HTML',()=>{
 const html=sidebarTextHtml('<img src=x> · 10/26 11:22 更新 · 地点待定');
 assert.doesNotMatch(html,/<img/);assert.match(html,/&lt;img src=x&gt;/);
 assert.match(html,/<span class="sidebar-nowrap">10\/26 11:22<\/span>/);
 assert.match(html,/<span class="sidebar-nowrap">更新<\/span>/);
 assert.match(html,/<span class="sidebar-nowrap">地点待定<\/span>/);
 const data={courses:[],extraCourses:[{kind:'实践课',text:'地点待定'}]};
 assert.doesNotMatch(timetableParts(data,config,8).arrangements,/sidebar-nowrap/);
 assert.match(timetableParts(data,config,8,{desktop:true}).arrangements,/sidebar-nowrap/);
});


test('room numbers remain an atomic escaped token at a natural building boundary',()=>{
 assert.equal(shortLocation('本部知行楼-A1203-智慧教室'),'知行A1203');
 assert.equal(locationHtml('本部知行楼-A1203-智慧教室'),'知行<wbr><span class="location-code">A1203</span><wbr>');
 assert.equal(locationHtml('思源楼-307'),'思源<wbr><span class="location-code">307</span><wbr>');
 assert.equal(locationHtml('<script>A1203</script>',{short:false}),'&lt;script&gt;<wbr><span class="location-code">A1203</span><wbr>&lt;/script&gt;');
});


test('overlap markup retains all course identities, room codes, and the union of periods',()=>{
 const courses=[{...course,name:'虚构课一',weeks:[8],periods:[1,2],location:'知行楼-A1203-智慧教室'},{...course,name:'虚构课二',weeks:[8],periods:[2,3],location:'思源楼-B201'},{...course,name:'虚构课三',weeks:[8],periods:[3],location:'知行楼-C309'}];
 const html=timetableHtml({courses,extraCourses:[]},config,8);
 assert.match(html,/tt-lessons tt-day-1 tt-start-1 tt-length-3/);
 assert.match(html,/data-course-group="0,1,2"/);
 assert.match(html,/3 门课重叠：虚构课一 知行A1203；虚构课二 思源B201；虚构课三 知行C309，查看详情/);
 assert.match(html,/<span class="location-code">A1203<\/span>/);
 for(let i=0;i<3;i++)assert.ok(html.includes(`data-course="${i}"`));
});

test('next lesson identifies the overlapping group without changing desktop active-course timing',()=>{
 const courses=[{...course,name:'虚构课一',weeks:[8],periods:[1,2]},{...course,name:'虚构课二',weeks:[8],periods:[2,3]}];
 const value=nextLessonState({courses},config,new Date('2026-10-26T02:05:00Z'));
 assert.equal(value.course.name,'虚构课二');assert.equal(value.firstCourse.name,'虚构课一');assert.equal(value.overlapCount,2);
});


test('tiny day lists select today only on a teaching day, otherwise Monday, and retain weekend dates',()=>{
 const c={...config,schoolDate:'2026-10-20',week:7,weekday:2};
 const data={courses:[course,{...course,name:'周二重叠一',weekday:2},{...course,name:'周二重叠二',weekday:2},{...course,name:'周末',weekday:6}],extraCourses:[]};
 const html=timetableDayListHtml(data,c,7);
 assert.match(html,/data-tiny-day="2" aria-pressed="true"/);
 assert.match(html,/data-tiny-day="6"/);assert.match(html,/data-tiny-day="7"/);
 assert.equal((html.match(/class="x-li x-wkd tt-day-course"/g)||[]).length,4);
 assert.doesNotMatch(timetableParts(data,c,7,{tiny:true}).grid,/class="x-grid"/);
 assert.match(timetableDayListHtml(data,{...c,schoolDate:'2026-10-25',weekday:7},7),/data-tiny-day="1" aria-pressed="true"/);
 assert.match(timetableDayListHtml(data,c,7,3),/data-tiny-day="3" aria-pressed="true"/);
});

test('future next lesson retains full room and actual teaching week for the shared details panel',()=>{
 const future={...course,name:'虚构未来课',location:'本部知行楼-C1203-智慧教室',weekday:1,weeks:[9],periods:[1,2]};
 const value=nextLessonState({courses:[future]},{...config,maxDate:'2026-12-31'},new Date('2026-10-30T14:00:00Z'));
 assert.equal(value.phase,'later');assert.equal(value.future.week,9);assert.equal(value.future.date,'2026-11-02');assert.equal(value.future.course.location,future.location);
 const current=nextLessonState({courses:[{...future,weeks:[8]}]},config,new Date('2026-10-26T00:20:00Z'));
 assert.equal(current.week,8);
});


test('school C209 keeps its full number when an optional type is removed',async()=>{
  const {cleanRoomName,shortLocation,locationHtml}=await import('../web/timetable.mjs');
  const original='知行楼-C209-（智慧教室）';
  assert.equal(cleanRoomName(original),'知行楼-C209');
  assert.equal(shortLocation(original),'知行C209');
  assert.equal(shortLocation('知行楼-C209－（\u200b）'),'知行C209');
  assert.match(locationHtml(original),/>C209<\/span>/);
  assert.doesNotMatch(locationHtml(original),/[（）]/);
});
