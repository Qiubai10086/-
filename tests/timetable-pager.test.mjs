import test from 'node:test';
import assert from 'node:assert/strict';
import {createWeekPager,timetableParts,weekDates} from '../web/timetable.mjs';
import {readFile} from 'node:fs/promises';

let frameId=0;
const frameQueue=new Map();
globalThis.requestAnimationFrame=callback=>{const id=++frameId;frameQueue.set(id,callback);return id;};
globalThis.cancelAnimationFrame=id=>frameQueue.delete(id);
function flushFrames(){const callbacks=[...frameQueue.values()];frameQueue.clear();for(const callback of callbacks)callback();}
const idleQueue=new Map();let idleId=0;
globalThis.requestIdleCallback=(callback,options)=>{const id=++idleId;idleQueue.set(id,{callback,options});return id;};
globalThis.cancelIdleCallback=id=>idleQueue.delete(id);
function flushIdle(){const callbacks=[...idleQueue.values()];idleQueue.clear();for(const {callback} of callbacks)callback();}

function harness({week=5,maxWeek=20,reducedMotion=false,mobile=false,resetOnCommit=false,renderPage=value=>`<p>Week ${value}</p>`}={}){
  const animations=[],commits=[],rendered=[],targets=[];
  const media={matches:reducedMotion,handlers:new Map(),addEventListener(name,cb){this.handlers.set(name,cb);},removeEventListener(name){this.handlers.delete(name);}};
  class Animation{
    constructor(frames,options){this.frames=frames;this.options=options;this.effect={setKeyframes:value=>this.frames=value};animations.push(this);}
    get finished(){return this.promise??=new Promise((resolve,reject)=>{this.resolve=resolve;this.reject=reject;});}
    pause(){this.paused=true;}
    cancel(){this.cancelled=true;this.reject?.(new Error('cancelled'));}
    finish(){this.resolve?.();}
  }
  const classes=new Set(),attrs=new Map(),captured=new Set(),handlers=new Map();
  function pageNode(value){
    const names=new Set();return {dataset:{pagerWeek:String(value)},innerHTML:'',children:[],querySelectorAll:()=>[],append(node){node.parentElement=this;this.children.push(node);},prepend(node){node.parentElement=this;this.children.unshift(node);},replaceChildren(...nodes){this.children=[];for(const node of nodes)this.append(node);},get firstElementChild(){return this.children[0];},get lastElementChild(){return this.children.at(-1);},classList:{toggle(name,on){if(on)names.add(name);else names.delete(name);},contains:name=>names.has(name)},setAttribute(){},removeAttribute(){},remove(){this.parentElement.children=this.parentElement.children.filter(node=>node!==this);this.parentElement=null;}};
  }
  const viewport={
    clientWidth:400,html:'',classList:{add:value=>classes.add(value),remove:value=>classes.delete(value)},
    ownerDocument:{timeline:{currentTime:42},createElement:()=>{
      const node=pageNode(0);node.dataset={};
      node.animate=(frames,options)=>Object.assign(new Animation(frames,options),{heading:true});
      return node;
    }},
    animate:(frames,options)=>new Animation(frames,options),
    set innerHTML(value){this.html=value;this.glass=pageNode(0);this.track=Object.assign(pageNode(0),{visualOffset:0,visualOpacity:1,getBoundingClientRect(){return {left:-400+this.visualOffset,width:400};},animate:(frames,options)=>new Animation(frames,options)});for(const match of value.matchAll(/data-pager-week="(-?\d+)"/g))this.track.append(pageNode(Number(match[1])));},
    get innerHTML(){return this.html;},querySelector(selector){return selector==='.tt-week-glass'?this.glass:this.track;},
    getBoundingClientRect:()=>({left:0,width:400}),
    setAttribute:(name,value)=>attrs.set(name,value),removeAttribute:name=>attrs.delete(name),
    setPointerCapture:id=>captured.add(id),hasPointerCapture:id=>captured.has(id),releasePointerCapture:id=>captured.delete(id),
    addEventListener(name,cb){handlers.set(name,cb);},removeEventListener(name){handlers.delete(name);},
  };
  const phoneMedia={matches:mobile,handlers:new Map(),addEventListener(name,cb){this.handlers.set(name,cb);},removeEventListener(name){this.handlers.delete(name);}};
  const previous=globalThis.matchMedia;globalThis.matchMedia=query=>query.includes('max-width')?phoneMedia:media;
  const pager=createWeekPager({viewport,renderPage:value=>{rendered.push(value);return renderPage(value);},onTarget:value=>targets.push(value),onCommit:value=>{commits.push(value);if(resetOnCommit)pager.set({week:value,maxWeek});}});
  globalThis.matchMedia=previous;
  pager.set({week,maxWeek});
  function event(name,props={},flush=true){
    const value={pointerId:1,pointerType:'touch',isPrimary:true,button:0,clientX:200,clientY:200,timeStamp:0,cancelable:true,detail:1,
      preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;},...props};
    handlers.get(name)?.(value);if(flush)flushFrames();return value;
  }
  const moving=()=>animations.findLast(a=>!a.heading&&!a.paused&&!a.cancelled);
  return {pager,viewport,media,phoneMedia,animations,commits,rendered,targets,event,moving,handlers,flushFrames};
}

test('U4 publishes the target on the frame after settle starts, before commit, and not on a cancelled drag',async()=>{
  const h=harness();const pending=h.pager.goTo(6);
  assert.ok(h.moving());assert.deepEqual(h.targets,[]);
  h.flushFrames();
  assert.deepEqual(h.targets,[6]);assert.deepEqual(h.commits,[]);
  h.moving().finish();await pending;assert.deepEqual(h.commits,[6]);
  h.event('pointerdown');h.event('pointermove',{clientX:170,timeStamp:200});h.event('pointerup',{clientX:170,timeStamp:500});
  assert.deepEqual(h.targets,[6]);h.moving().finish();await Promise.resolve();assert.deepEqual(h.commits,[6]);
});

test('U4 cancels stale target frames on interruption or account clearing',async()=>{
  const h=harness(),first=h.pager.goTo(6),second=h.pager.goTo(7);
  assert.equal(await first,false);h.flushFrames();assert.deepEqual(h.targets,[7]);
  h.moving().finish();await second;
  const pending=h.pager.goTo(8);h.pager.clear();h.flushFrames();
  assert.equal(await pending,false);assert.deepEqual(h.targets,[7]);
});

test('U4 cancellation before the deferred target restores navigation intent',async()=>{
  const h=harness(),pending=h.pager.goTo(6);
  assert.equal(h.pager.targetWeek,6);h.pager.cancel();h.flushFrames();
  assert.equal(await pending,false);assert.equal(h.pager.targetWeek,5);assert.deepEqual(h.targets,[]);
  const next=h.pager.goTo(h.pager.targetWeek+1);h.flushFrames();h.moving().finish();
  assert.equal(await next,true);assert.deepEqual(h.commits,[6]);
});

test('U4 crossing the mobile breakpoint restores an announced but uncommitted target',async()=>{
  const h=harness({mobile:true}),pending=h.pager.goTo(6);h.flushFrames();
  assert.deepEqual(h.targets,[6]);h.phoneMedia.matches=false;h.phoneMedia.handlers.get('change')();
  assert.equal(await pending,false);assert.equal(h.pager.targetWeek,5);
  assert.deepEqual(h.targets,[6,5]);assert.deepEqual(h.commits,[]);
});

test('phone headings and courses use synchronized track animations for dragging and settling',async()=>{
  const h=harness({mobile:true});
  h.event('pointerdown');h.event('pointermove',{clientX:40,timeStamp:100});
  assert.deepEqual(h.animations[0].frames[0],{transform:'translateX(calc(-100% + -160px))',opacity:1});
  assert.deepEqual(h.animations[0].frames,h.animations[1].frames);
  assert.equal(h.animations[0].currentTime,h.animations[1].currentTime);
  h.event('pointerup',{clientX:40,timeStamp:120});
  assert.equal(h.moving().options.duration,320);
  assert.equal(h.moving().frames[1].transform,'translateX(-200%)');
  const companion=h.animations.at(-1);
  assert.equal(h.moving().startTime,companion.startTime);
  assert.deepEqual(h.moving().frames,companion.frames);
  h.moving().finish();await Promise.resolve();
  assert.deepEqual(h.viewport.glass.children[0].children.map(node=>Number(node.dataset.headingWeek)),[5,6,7]);
  assert.equal(h.viewport.glass.children[0].children[1].classList.contains('tt-heading-current'),true);
  h.pager.clear();
});

test('phone commit keeps the already rendered target DOM and prepares only the new neighbor in idle time',async()=>{
  const h=harness({mobile:true});const target=h.viewport.track.children[2];
  const next=h.pager.goTo(6);h.moving().finish();await next;
  assert.equal(h.viewport.track.children[1],target);
  assert.equal(target.classList.contains('tt-pager-current'),true);
  assert.deepEqual(h.rendered,[4,5,6]);
  assert.equal([...idleQueue.values()].at(-1).options.timeout,300);
  flushIdle();assert.deepEqual(h.rendered,[4,5,6,7]);
  assert.equal(h.viewport.track.children[2].innerHTML,'<p>Week 7</p>');
});

test('a new pointer intent flushes a pending neighbor, and account clearing cancels queued personal rendering',async()=>{
  const h=harness({mobile:true});let next=h.pager.goTo(6);h.moving().finish();await next;
  h.event('pointerdown');assert.deepEqual(h.rendered,[4,5,6,7]);h.event('pointerup');
  next=h.pager.goTo(7);h.moving().finish();await next;
  const pending=[...idleQueue.values()].at(-1);h.pager.clear();pending.callback();
  assert.deepEqual(h.rendered,[4,5,6,7]);assert.equal(h.viewport.innerHTML,'');
});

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

test('Android fractional resting pixels never create a drag layer on an ordinary course tap',()=>{
  const h=harness();h.viewport.track.visualOffset=.000003814697265625;
  h.event('pointerdown');h.event('pointerup',{timeStamp:65});
  assert.equal(h.animations.length,0);assert.equal(h.event('click').prevented,undefined);
});

test('pager batches multiple move events into the last transform write in one frame',()=>{
  const h=harness();h.event('pointerdown');
  h.event('pointermove',{clientX:170,timeStamp:10},false);
  h.event('pointermove',{clientX:100,timeStamp:15},false);
  assert.equal(h.animations.length,0);h.flushFrames();assert.equal(h.animations.length,1);
  assert.match(h.animations[0].frames[0].transform,/-100px/);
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

test('implicit touch capture moving from a course child to the pager does not cancel the swipe',async()=>{
  const h=harness();h.event('pointerdown');
  h.event('pointermove',{clientX:180,timeStamp:30});
  h.event('lostpointercapture',{type:'lostpointercapture',target:{},clientX:160,timeStamp:50});
  h.event('pointermove',{clientX:40,timeStamp:150});h.event('pointerup',{clientX:40,timeStamp:170});
  assert.ok(h.moving());h.moving().finish();await Promise.resolve();assert.deepEqual(h.commits,[6]);
});

test('a deliberate horizontal drag settles for 320ms before committing and swallows its course click',async()=>{
  const h=harness();h.event('pointerdown');
  const drag=h.event('pointermove',{clientX:50,clientY:205,timeStamp:500});
  assert.equal(drag.prevented,true);
  assert.match(h.animations[0].frames[0].transform,/-150px/);
  h.event('pointerup',{clientX:50,clientY:205,timeStamp:520});
  assert.deepEqual(h.commits,[]);
  assert.equal(h.moving().options.duration,320);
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

test('an interrupted neighbor settle retargets from its visible offset without an old commit',async()=>{
  const h=harness();const first=h.pager.goTo(6),oldAnimation=h.moving();
  h.viewport.track.visualOffset=-140;
  const latest=h.pager.goTo(4);
  assert.equal(await first,false);
  assert.match(h.moving().frames[0].transform,/-140px/);
  assert.equal(h.moving().options.duration,320);
  oldAnimation.finish();await Promise.resolve();assert.deepEqual(h.commits,[]);
  h.moving().finish();assert.equal(await latest,true);assert.deepEqual(h.commits,[4]);
});

test('a mouse takes over an active settle at its visible position and continues one to one',async()=>{
  const h=harness();const pending=h.pager.goTo(6);
  h.viewport.track.visualOffset=-140;
  h.event('pointerdown',{pointerType:'mouse'});
  assert.equal(await pending,false);
  assert.match(h.animations.at(-1).frames[0].transform,/-140px/);
  h.event('pointermove',{pointerType:'mouse',clientX:170,timeStamp:100});
  assert.match(h.animations.at(-1).frames[0].transform,/-170px/);
  h.event('pointerup',{pointerType:'mouse',clientX:170,timeStamp:120});
  assert.match(h.moving().frames[0].transform,/-170px/);
  h.moving().finish();await Promise.resolve();assert.deepEqual(h.commits,[6]);
});

test('a click or vertical intent resumes the interrupted target rather than stranding a half page',async()=>{
  for(const vertical of [false,true]){
    const h=harness();const pending=h.pager.goTo(6);
    h.viewport.track.visualOffset=-140;
    h.event('pointerdown',{pointerType:'mouse'});
    if(vertical)h.event('pointermove',{pointerType:'mouse',clientY:260,timeStamp:100});
    else h.event('pointerup',{pointerType:'mouse',timeStamp:100});
    assert.equal(await pending,false);
    assert.match(h.moving().frames[0].transform,/-140px/);
    h.moving().finish();await Promise.resolve();assert.deepEqual(h.commits,[6]);
  }
});

test('taking over a boundary bounce does not damp its existing offset a second time',async()=>{
  const h=harness({week:1,maxWeek:3});
  h.event('pointerdown',{pointerType:'mouse'});
  h.event('pointermove',{pointerType:'mouse',clientX:300,timeStamp:100});
  h.event('pointerup',{pointerType:'mouse',clientX:300,timeStamp:120});
  h.viewport.track.visualOffset=35;
  h.event('pointerdown',{pointerType:'mouse'});
  h.event('pointermove',{pointerType:'mouse',clientX:210,timeStamp:100});
  assert.match(h.animations.at(-1).frames[0].transform,/38\.5px/);
  h.event('pointerup',{pointerType:'mouse',clientX:210,timeStamp:500});
  h.moving().finish();await Promise.resolve();assert.deepEqual(h.commits,[]);
});

test('an interrupted multiweek fade retains opacity and never rebuilds the old committed week',async()=>{
  const previousStyle=globalThis.getComputedStyle;
  globalThis.getComputedStyle=element=>({opacity:String(element.visualOpacity)});
  try{
    const h=harness();const first=h.pager.goTo(12);
    h.viewport.track.visualOpacity=.42;
    const latest=h.pager.goTo(14);
    assert.equal(await first,false);
    assert.deepEqual(h.rendered,[4,5,6,11,12,13,13,14,15]);
    assert.deepEqual(h.moving().frames,[{opacity:.42},{opacity:1}]);
    assert.equal(h.moving().options.duration,140);
    h.moving().finish();assert.equal(await latest,true);assert.deepEqual(h.commits,[14]);
  }finally{if(previousStyle===undefined)delete globalThis.getComputedStyle;else globalThis.getComputedStyle=previousStyle;}
});

test('dragging a partially visible multiweek target uses that rendered week as the gesture base',async()=>{
  const previousStyle=globalThis.getComputedStyle;
  globalThis.getComputedStyle=element=>({opacity:String(element.visualOpacity)});
  try{
    const h=harness();const pending=h.pager.goTo(12);
    h.viewport.track.visualOpacity=.42;
    h.event('pointerdown',{pointerType:'mouse'});assert.equal(await pending,false);
    h.event('pointermove',{pointerType:'mouse',clientX:100,timeStamp:100});
    h.event('pointerup',{pointerType:'mouse',clientX:100,timeStamp:120});
    assert.equal(h.moving().frames[0].opacity,.42);
    assert.equal(h.moving().options.duration,320);
    h.moving().finish();await Promise.resolve();assert.deepEqual(h.commits,[13]);
  }finally{if(previousStyle===undefined)delete globalThis.getComputedStyle;else globalThis.getComputedStyle=previousStyle;}
});

test('mouse drag and next arrow render the same new week, dates, courses and weekend arrangements',async()=>{
  const fixture=JSON.parse(await readFile(new URL('./fixtures/timetable-motion.json',import.meta.url),'utf8'));
  const {config,data}=fixture;
  const renderPage=week=>timetableParts(data,config,week).grid;
  const drag=harness({week:8,renderPage}),arrow=harness({week:8,renderPage});
  const initial=timetableParts(data,config,8);
  assert.notEqual(initial.grid,renderPage(9));
  // The adjacent page is already the next week's filtered production rendering.
  assert.ok(drag.viewport.innerHTML.includes(renderPage(9)));
  drag.event('pointerdown',{pointerType:'mouse'});
  drag.event('pointermove',{pointerType:'mouse',clientX:40,timeStamp:100});
  drag.event('pointerup',{pointerType:'mouse',clientX:40,timeStamp:120});
  drag.event('lostpointercapture',{pointerType:'mouse',timeStamp:121});
  const next=arrow.pager.goTo(9);
  drag.moving().finish();arrow.moving().finish();await next;await Promise.resolve();
  assert.deepEqual(drag.commits,[9]);assert.deepEqual(drag.commits,arrow.commits);
  assert.equal(drag.viewport.innerHTML,arrow.viewport.innerHTML);
  const result=week=>({week,dates:weekDates(config,week),...timetableParts(data,config,week),progress:week/20});
  assert.deepEqual(result(drag.commits[0]),result(arrow.commits[0]));
  const target=result(9);
  assert.match(target.grid,/11\/2/);assert.doesNotMatch(target.grid,/class="x-dh[^\"]* today/);
  assert.match(target.grid,/第9周专属课程/);assert.doesNotMatch(target.grid,/aria-label="铁路旅客运输，周一/);
  assert.match(target.arrangements,/第9周周末安排/);assert.notEqual(target.arrangements,initial.arrangements);
});
