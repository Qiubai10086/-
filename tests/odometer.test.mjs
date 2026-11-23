import test from 'node:test';
import assert from 'node:assert/strict';
import {createOdometer,odometerHtml,odometerSteps,settleOdometers} from '../web/odometer.mjs';

test('numeric strips finish at their real digit and units travel furthest',()=>{
  for(const [before,after] of [[null,13],[99,100],[13,12],[8,8]]){
    const strips=odometerSteps(before,after);
    assert.equal(strips.map(strip=>strip.at(-1)).join(''),String(after));
    for(let i=1;i<strips.length;i++)assert.ok(strips[i].length>strips[i-1].length);
  }
  const html=odometerHtml(13,'course<"');
  assert.match(html,/aria-label="13"/);assert.match(html,/course&lt;&quot;/);
  assert.match(html,/odo-placeholder[^>]*>13/);
  assert.equal(odometerHtml('<text>','x'),'&lt;text&gt;');
});

test('same-value remounts do not replay; reset and reduced motion settle immediately',()=>{
  const saved=globalThis.matchMedia;
  const desktop={matches:true,addEventListener(){}},motion={matches:false,addEventListener(name,callback){this.change=callback;}};
  globalThis.matchMedia=query=>query.includes('min-width')?desktop:motion;
  const calls=[];
  function box(value){
    const attributes=new Map(),strips=[...String(value)].map(()=>({innerHTML:'',style:{},animate(frames,options){let resolve;const animation={cancelled:false,finished:new Promise(r=>resolve=r),cancel(){this.cancelled=true;},resolve};calls.push({frames,options,animation});return animation;}}));
    return {dataset:{odoKey:'example',odoValue:String(value)},isConnected:true,setAttribute(name,v){attributes.set(name,v);},removeAttribute(name){attributes.delete(name);},querySelectorAll(){return strips.map(strip=>({querySelector(){return strip;}}));},strips};
  }
  const mount=(view,node)=>view.mount({querySelectorAll:()=>[node]});
  try{
    const view=createOdometer(),first=box(13);mount(view,first);
    assert.equal(calls.length,2);assert.equal(calls[0].options.duration,700);
    assert.deepEqual(calls[0].frames.map(f=>f.filter),['blur(2px)','blur(0px)']);
    mount(view,box(13));assert.equal(calls.length,2);
    const changed=box(12);mount(view,changed);assert.equal(calls.length,4);
    motion.matches=true;motion.change({matches:true});
    assert.ok(calls.every(call=>call.animation.cancelled));
    assert.ok(changed.strips.every(strip=>strip.style.filter==='none'&&strip.style.transform==='none'));
    mount(view,box(11));assert.equal(calls.length,4);
    motion.matches=false;desktop.matches=false;mount(view,box(10));assert.equal(calls.length,6);
    desktop.matches=true;mount(view,box(10));assert.equal(calls.length,6);
    view.reset();mount(view,box(10));assert.equal(calls.length,8);
    const secondView=createOdometer(),second=box(8);mount(secondView,second);
    settleOdometers();
    assert.ok(calls.every(call=>call.animation.cancelled));
    assert.ok(second.strips.every(strip=>strip.style.transform==='none'));
    mount(view,box(10));mount(secondView,box(8));assert.equal(calls.length,9);
    view.mount({querySelectorAll:()=>[box(20)]},{animate:false});assert.equal(calls.length,9);
    mount(view,box(20));assert.equal(calls.length,9);
  }finally{globalThis.matchMedia=saved;}
});
