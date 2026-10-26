import test from 'node:test';
import assert from 'node:assert/strict';
import {createWeekPager} from '../web/timetable.mjs';

function harness({week=5,maxWeek=20,reducedMotion=false,resetOnCommit=false}={}){
  const animations=[],commits=[],rendered=[];
  const media={matches:reducedMotion,handlers:new Map(),addEventListener(name,cb){this.handlers.set(name,cb);},removeEventListener(name){this.handlers.delete(name);}};
  class Animation{
    constructor(frames,options){this.frames=frames;this.options=options;this.effect={setKeyframes:value=>this.frames=value};animations.push(this);}
    get finished(){return this.promise??=new Promise((resolve,reject)=>{this.resolve=resolve;this.reject=reject;});}
    pause(){this.paused=true;}
    cancel(){this.cancelled=true;this.reject?.(new Error('cancelled'));}
    finish(){this.resolve?.();}
  }
  const classes=new Set(),attrs=new Map(),captured=new Set(),handlers=new Map();
  const viewport={
    clientWidth:400,html:'',classList:{add:value=>classes.add(value),remove:value=>classes.delete(value)},
    set innerHTML(value){this.html=value;this.track={animate:(frames,options)=>new Animation(frames,options)};},
    get innerHTML(){return this.html;},querySelector(){return this.track;},
    setAttribute:(name,value)=>attrs.set(name,value),removeAttribute:name=>attrs.delete(name),
    setPointerCapture:id=>captured.add(id),hasPointerCapture:id=>captured.has(id),releasePointerCapture:id=>captured.delete(id),
    addEventListener(name,cb){handlers.set(name,cb);},removeEventListener(name){handlers.delete(name);},
  };
  const previous=globalThis.matchMedia;globalThis.matchMedia=()=>media;
  const pager=createWeekPager({viewport,renderPage:value=>{rendered.push(value);return `<p>Week ${value}</p>`;},onCommit:value=>{commits.push(value);if(resetOnCommit)pager.set({week:value,maxWeek});}});
  globalThis.matchMedia=previous;
  pager.set({week,maxWeek});
  function event(name,props={}){
    const value={pointerId:1,pointerType:'touch',isPrimary:true,button:0,clientX:200,clientY:200,timeStamp:0,cancelable:true,detail:1,
      preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;},...props};
    handlers.get(name)?.(value);return value;
  }
  const moving=()=>animations.findLast(a=>!a.paused&&!a.cancelled);
  return {pager,viewport,media,animations,commits,rendered,event,moving,handlers};
}

test('pager renders only current and adjacent valid weeks and makes offscreen pages inert',()=>{
  const h=harness({week:1,maxWeek:3});
  assert.deepEqual(h.rendered,[1,2]);
  assert.equal((h.viewport.innerHTML.match(/tt-pager-current/g)||[]).length,1);
  assert.equal((h.viewport.innerHTML.match(/inert aria-hidden="true"/g)||[]).length,2);
  h.pager.set({week:3,maxWeek:3});
  assert.deepEqual(h.rendered.slice(-2),[2,3]);
});

test('clearing an account removes the old track and ignores swipes until new data is set',async()=>{
  const h=harness();
  const pending=h.pager.goTo(6);h.pager.clear();
  assert.equal(await pending,false);
  assert.equal(h.viewport.innerHTML,'');
  const count=h.animations.length;
  h.event('pointerdown');h.event('pointermove',{clientX:0,timeStamp:100});h.event('pointerup',{clientX:0,timeStamp:120});
  assert.equal(h.animations.length,count);assert.deepEqual(h.commits,[]);
  h.pager.set({week:2,maxWeek:10});
  const next=h.pager.goTo(3);h.moving().finish();assert.equal(await next,true);
  assert.deepEqual(h.commits,[3]);
});

test('vertical and indecisive diagonal gestures do not capture scrolling or turn a week',()=>{
  const h=harness();
  h.event('pointerdown');
  const vertical=h.event('pointermove',{clientX:220,clientY:300,timeStamp:30});
  h.event('pointerup',{clientX:220,clientY:300,timeStamp:50});
  assert.equal(vertical.prevented,undefined);
  h.event('pointerdown');
  const diagonal=h.event('pointermove',{clientX:225,clientY:220,timeStamp:30});
  h.event('pointerup',{timeStamp:50});
  assert.equal(diagonal.prevented,undefined);
  assert.deepEqual(h.commits,[]);assert.equal(h.animations.length,0);
});

test('a deliberate horizontal drag settles for 360ms before committing and swallows its course click',async()=>{
  const h=harness();h.event('pointerdown');
  const drag=h.event('pointermove',{clientX:50,clientY:205,timeStamp:500});
  assert.equal(drag.prevented,true);
  assert.match(h.animations[0].frames[0].transform,/-150px/);
  h.event('pointerup',{clientX:50,clientY:205,timeStamp:520});
  assert.deepEqual(h.commits,[]);
  assert.equal(h.moving().options.duration,360);
  assert.equal(h.moving().options.easing,'cubic-bezier(.32,.72,0,1)');
  const click=h.event('click');assert.equal(click.prevented,true);assert.equal(click.stopped,true);
  h.moving().finish();await Promise.resolve();
  assert.deepEqual(h.commits,[6]);
  assert.equal(h.event('click',{detail:0}).prevented,undefined);
});

test('a recent fast flick turns a week, but holding the same short movement does not',async()=>{
  const h=harness();h.event('pointerdown');
  h.event('pointermove',{clientX:150,timeStamp:100});h.event('pointerup',{clientX:150,timeStamp:125});
  h.moving().finish();await Promise.resolve();assert.deepEqual(h.commits,[6]);
  h.pager.set({week:5,maxWeek:20});h.event('pointerdown');
  h.event('pointermove',{clientX:170,timeStamp:20});h.event('pointerup',{clientX:170,timeStamp:500});
  h.moving().finish();await Promise.resolve();assert.deepEqual(h.commits,[6]);
});

test('first and last week edges damp to 35 percent and bounce without leaving the term',async()=>{
  const h=harness({week:1,maxWeek:3});h.event('pointerdown');
  h.event('pointermove',{clientX:300,timeStamp:20});
  assert.match(h.animations[0].frames[0].transform,/35px/);
  h.event('pointerup',{clientX:300,timeStamp:25});h.moving().finish();await Promise.resolve();
  assert.deepEqual(h.commits,[]);
  h.pager.set({week:3,maxWeek:3});h.event('pointerdown');h.event('pointermove',{clientX:100,timeStamp:20});
  assert.match(h.animations.findLast(a=>a.paused).frames[0].transform,/-35px/);
  h.event('pointerup',{clientX:100,timeStamp:25});h.moving().finish();await Promise.resolve();
  assert.deepEqual(h.commits,[]);
});

test('pointer cancellation resets the drag and never commits a swipe',async()=>{
  const h=harness();h.event('pointerdown');h.event('pointermove',{clientX:40,timeStamp:30});
  h.event('pointercancel',{timeStamp:40});
  assert.equal(h.animations[0].cancelled,true);assert.equal(h.moving(),undefined);
  await Promise.resolve();assert.deepEqual(h.commits,[]);
});

test('rapid jumps cancel old transitions and multiweek navigation uses one 140ms fade',async()=>{
  const h=harness();const old=h.pager.goTo(6),oldAnimation=h.moving();
  const latest=h.pager.goTo(12);
  assert.equal(await old,false);assert.equal(oldAnimation.cancelled,true);
  assert.equal(h.moving().options.duration,140);
  assert.deepEqual(h.moving().frames,[{opacity:0},{opacity:1}]);
  assert.match(h.viewport.innerHTML,/Week 12/);
  h.moving().finish();assert.equal(await latest,true);assert.deepEqual(h.commits,[12]);
});

test('a config reset cancels even an already-finished queued animation before its late commit',async()=>{
  const h=harness();const pending=h.pager.goTo(6);h.moving().finish();
  h.pager.set({week:2,maxWeek:8});
  assert.equal(await pending,false);await Promise.resolve();
  assert.deepEqual(h.commits,[]);assert.match(h.viewport.innerHTML,/Week 2/);
  const next=h.pager.goTo(3);h.pager.cancel();assert.equal(await next,false);
});

test('reduced motion commits directly and an owner rerender cannot re-enable the drag click',async()=>{
  const h=harness({reducedMotion:true,resetOnCommit:true});
  assert.equal(await h.pager.goTo(7),true);assert.deepEqual(h.commits,[7]);assert.equal(h.animations.length,0);
  h.event('pointerdown');h.event('pointermove',{clientX:40,timeStamp:30});h.event('pointerup',{clientX:40,timeStamp:40});
  assert.deepEqual(h.commits,[7,8]);assert.equal(h.animations.length,0);
  assert.equal(h.event('click').prevented,true);
  h.event('pointerdown');h.event('pointerup');assert.equal(h.event('click').prevented,undefined);
});

test('changing reduced-motion preference finishes the active transition without a later double commit',async()=>{
  const h=harness();const pending=h.pager.goTo(6);h.media.matches=true;h.media.handlers.get('change')();
  assert.equal(await pending,true);await Promise.resolve();assert.deepEqual(h.commits,[6]);
  h.pager.destroy();assert.equal(h.handlers.size,0);assert.equal(h.media.handlers.size,0);
});
