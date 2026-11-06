import test from 'node:test';
import assert from 'node:assert/strict';
import {mobileDetailSnap} from '../web/timetable.mjs';

test('H2-R4 sheets settle to the nearest of 32, 50 and 90 percent, including multi-stop drags',()=>{
  const viewport=844;
  assert.equal(mobileDetailSnap(0,-80,0,viewport*.32,viewport),1);
  assert.equal(mobileDetailSnap(1,-200,0,viewport*.5,viewport),2);
  assert.equal(mobileDetailSnap(2,200,0,viewport*.9,viewport),1);
  assert.equal(mobileDetailSnap(1,80,0,viewport*.5,viewport),0);
  assert.equal(mobileDetailSnap(0,-500,-1,viewport*.32,viewport),2);
});

test('the lowest mobile detail stop closes downward; small drags return to their original stop',()=>{
  const viewport=812;
  assert.equal(mobileDetailSnap(0,80,0,viewport*.32,viewport),-1);
  assert.equal(mobileDetailSnap(0,10,.6,viewport*.32,viewport),-1);
  assert.equal(mobileDetailSnap(0,-10,-.6,viewport*.32,viewport),0);
  for(const [level,fraction] of [[0,.32],[1,.5],[2,.9]]){
    assert.equal(mobileDetailSnap(level,8,0,viewport*fraction,viewport),level===0?-1:level);
    assert.equal(mobileDetailSnap(level,-8,0,viewport*fraction,viewport),level);
  }
});

test('H2-R4 a downward flick closes from every stop, and a long slow drag can close from 90%',()=>{
  for(const [level,fraction] of [[0,.32],[1,.5],[2,.9]])assert.equal(mobileDetailSnap(level,10,.401,844*fraction,844),-1);
  assert.equal(mobileDetailSnap(2,500,0,844*.9,844),-1);
  assert.equal(mobileDetailSnap(1,0,.4,844*.5,844),1);
});
