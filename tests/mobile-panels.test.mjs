import test from 'node:test';
import assert from 'node:assert/strict';
import {mobileDetailSnap} from '../web/timetable.mjs';

test('mobile detail gestures step through 32, 50 and 90 percent without skipping a stop',()=>{
  const viewport=844;
  assert.equal(mobileDetailSnap(0,-80,0,viewport*.32,viewport),1);
  assert.equal(mobileDetailSnap(1,-80,0,viewport*.5,viewport),2);
  assert.equal(mobileDetailSnap(2,80,0,viewport*.9,viewport),1);
  assert.equal(mobileDetailSnap(1,80,0,viewport*.5,viewport),0);
  assert.equal(mobileDetailSnap(0,-500,-1,viewport*.32,viewport),1);
});

test('the lowest mobile detail stop closes downward; small drags return to their original stop',()=>{
  const viewport=812;
  assert.equal(mobileDetailSnap(0,80,0,viewport*.32,viewport),-1);
  assert.equal(mobileDetailSnap(0,10,.6,viewport*.32,viewport),-1);
  assert.equal(mobileDetailSnap(0,-10,-.6,viewport*.32,viewport),1);
  for(const [level,fraction] of [[0,.32],[1,.5],[2,.9]]){
    assert.equal(mobileDetailSnap(level,8,0,viewport*fraction,viewport),level);
    assert.equal(mobileDetailSnap(level,-8,0,viewport*fraction,viewport),level);
  }
});
