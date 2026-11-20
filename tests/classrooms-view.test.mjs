import test from 'node:test';
import assert from 'node:assert/strict';
import {classroomGridHtml,classroomMobilePagesHtml,classroomRoomListHtml,desktopRoomColumns} from '../web/classrooms.mjs';

test('desktop columns preserve source strings safely and keep capacity-free headers the same height',()=>{
  const room={code:'<code>',name:'示例楼 <script>',capacity:null,favorite:true,group:0,spans:[{start:3,end:6,free:true,matches:true,known:true},{start:7,end:12,free:false,known:false}]};
  const html=classroomGridHtml({rows:[room],page:1},'示例楼');
  assert.doesNotMatch(html,/<script>|data-room-detail="<code>"/);
  assert.match(html,/&lt;script&gt;/);assert.match(html,/data-room-detail="&lt;code&gt;"/);
  assert.match(html,/<small class="room-capacity">&nbsp;<\/small>/);assert.doesNotMatch(html,/null 座/);
  assert.equal((html.match(/class="x-dh /g)||[]).length,10);
  assert.match(html,/room-free room-col-0 tt-start-3 tt-length-5/);
  assert.match(html,/room-unknown/);assert.match(html,/第7–12节，未知/);
});

test('a favorite separator appears only after actual leading favorites and never on later pages',()=>{
  const r=(code,group)=>({code,name:code,capacity:40,favorite:group===0,group,spans:[]});
  assert.match(classroomGridHtml({rows:[r('A',0),r('B',1)],page:1},''),/room-divider room-col-1/);
  assert.doesNotMatch(classroomGridHtml({rows:[r('B',1)],page:1},''),/class="room-divider/);
  assert.doesNotMatch(classroomGridHtml({rows:[r('A',0),r('B',1)],page:2},''),/class="room-divider/);
});


test('phone classroom pages have four stable columns and only the axis handle may drag time',()=>{
 const rows=Array.from({length:5},(_,i)=>({code:`room-${i}`,name:`示例楼 A10${i}`,capacity:40,group:i<3?0:1,favorite:i<3,spans:[{start:1,end:12,free:true,matches:true,known:true}],cells:Array(12).fill('free')}));
 const html=classroomMobilePagesHtml(rows,'示例楼');
 assert.equal((html.match(/data-mobile-room-page=/g)||[]).length,2);
 const head=html.slice(0,html.indexOf('<div class="mobile-room-pages"'));
 assert.equal((head.match(/class="x-dh /g)||[]).length,8);
 assert.equal((html.match(/data-room-time-handle/g)||[]).length,0);
 for(const row of rows)assert.ok(html.includes(`data-room-detail="${row.code}"`));
 assert.equal((classroomGridHtml({rows:rows.slice(0,4),page:1},'示例楼').match(/class="x-dh /g)||[]).length,10);
});

test('all-room mini strips preserve unknown periods and escape full source names',()=>{
 const room={code:'<code>',name:'示例楼 <script>',favorite:true,cells:['free','unknown',...Array(10).fill('unavailable')]};
 const html=classroomRoomListHtml([room],{position:2.5},'示例楼');
 assert.doesNotMatch(html,/<script>|data-select-room="<code>"/);
 assert.match(html,/data-select-room="&lt;code&gt;"/);assert.match(html,/&lt;script&gt;/);
 assert.equal((html.match(/class="mobile-room-mini-cell /g)||[]).length,12);
 assert.match(html,/is-unknown/);assert.match(html,/第2节未知/);assert.match(html,/mobile-room-mini-now/);
 assert.match(html,/data-mini-now="0.20833333333333334"/);assert.doesNotMatch(html,/style=/);
 assert.match(html,/<span class="room-list-star" aria-hidden="true">★<\/span><span class="mobile-room-list-name">/);
 assert.match(classroomRoomListHtml([{...room,favorite:false}],{position:2.5}),
   /<span class="room-list-star" aria-hidden="true"><\/span><span class="mobile-room-list-name">/);
});


test('desktop column count uses the longest label plus 6px, respects exact boundaries and keeps 6–10 columns',()=>{
 assert.equal(desktopRoomColumns(438.9,45.02),8);
 assert.equal(desktopRoomColumns(450,44),9);
 assert.equal(desktopRoomColumns(449.99,44),8);
 assert.equal(desktopRoomColumns(800,44),10);
 assert.equal(desktopRoomColumns(200,44),6);
 const html=classroomGridHtml({rows:[],page:1},'知行楼',{columns:8});
 assert.match(html,/--room-columns:8/);assert.equal((html.match(/class="x-dh /g)||[]).length,8);
});
