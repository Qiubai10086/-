import test from 'node:test';
import assert from 'node:assert/strict';
import {classroomGridHtml} from '../web/classrooms.mjs';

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
