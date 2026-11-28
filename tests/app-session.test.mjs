import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {createQueryCache,cacheCopy,appCacheCopy,datedCacheTime} from '../web/query-cache.mjs';
import {createQueryRefresh,createRoomRefreshQueue,remainingPeriods,roomDayBatches,freshRoomOpen,schoolWeekStart} from '../web/query-refresh.mjs';

const source=(await readFile(new URL('../web/app.mjs',import.meta.url),'utf8')).replace(/^import .+\r?\n/gm,'').replace(/^export /gm,'');
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const fixedTime=Date.parse(today+'T06:46:00Z');
class FixedDate extends Date{constructor(...args){super(...(args.length?args:[fixedTime]));}static now(){return fixedTime;}}
const configuration=account=>({connected:true,account,schoolDate:today,minDate:today,maxDate:today,week:7,weekday:7,defaults:{xnm:'2026',xqm:'3'},buildings:[{value:'11',text:'测试楼'}]});

async function app(){
  const elements=new Map(),storage=new Map(),calls=[],events={},timetable={current:null,cancellations:[],loads:[],
    reset(){this.current=null;},configure(value){this.current=value;},cancel(options){this.cancellations.push(options);},setConnected(){},load(force){this.loads.push(force);return {ok:true};},refreshLocal(){},isBusy(){return false;},completedAt(){}};
  const exams={...timetable,cancellations:[],loads:[]};
  const localStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key),
    get length(){return storage.size;},key:index=>[...storage.keys()][index]??null};
  const mediaListeners=new Set();
  const media={matches:false,addEventListener(name,callback){if(name==='change')mediaListeners.add(callback);},change(event){for(const callback of mediaListeners)callback(event);}};
  function element(id){
    if(!elements.has(id)){
      const classes=new Set(),attributes=new Map();
      elements.set(id,{id,value:'',textContent:'',innerHTML:'',disabled:false,hidden:true,checked:false,options:[],selectedOptions:[],firstElementChild:{},handlers:{},dataset:{},
        classList:{add:name=>classes.add(name),remove:name=>classes.delete(name),contains:name=>classes.has(name)},
        content:{textContent:'',querySelectorAll(){return [];}},append(){},addEventListener(name,callback){this.handlers[name]=callback;},querySelector(selector){return id==='app-navigation'&&selector==='.x-tabs'?element('tab-list'):null;},querySelectorAll(){return [];},getBoundingClientRect(){return {left:0,top:0,width:0,height:0};},replaceChildren(...children){if(id==='building'){this.options=children;this.selectedOptions=children.slice(0,1);this.value=children[0]?.value||'';}},getAttribute(name){return attributes.get(name)??null;},setAttribute(name,value){attributes.set(name,String(value));},removeAttribute(name){attributes.delete(name);},focus(){},scrollIntoView(){}});
    }
    return elements.get(id);
  }
  class QueryError extends Error{constructor(message,code){super(message);this.code=code;}}
  const day={complete:true,periods:Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{complete:true,rooms:[],checkedAt:new Date(fixedTime).toISOString()}])),completedAt:new Date(fixedTime).toISOString()};
  const harness={response:async path=>path==='/api/config'?{connected:false}:path==='/api/day'?day:{}};
  const book={list:async()=>[],profile:async()=>({}),updateProfile:async()=>{},preferred:async()=>null,setPreferred:async()=>{}};
  const context=vm.createContext({
    document:{hidden:false,getElementById:element,createElement:()=>element('created-'+elements.size),querySelectorAll:()=>[],addEventListener:(name,cb)=>events[name]=cb,removeEventListener:(name,cb)=>{if(events[name]===cb)delete events[name];},dispatchEvent:event=>events[event.type]?.(event)},
    localStorage,
    createQueryCache:()=>createQueryCache(localStorage),webCacheCopy:cacheCopy,appCacheCopy,datedCacheTime,createRoomRefreshQueue,remainingPeriods,roomDayBatches,schoolWeekStart,
    freshRoomOpen:(stamp,at=fixedTime)=>freshRoomOpen(stamp,at),setRefreshButton(){},cleanLocation:value=>value,Date:FixedDate,CustomEvent,
    createQueryRefresh:options=>createQueryRefresh({...options,now:()=>fixedTime,hidden:()=>context.document.hidden,
      setTimer(callback,delay){const timer=setTimeout(callback,delay);timer.unref();return timer;}}),
    createAccountSidebar:()=>({close:async()=>{},open(){}}),avatarHtml:()=>'',createOriginPop:()=>({}),closeOriginPop(){},
    createClassroomsView:()=>({render(){return [];},cancel(){},refreshTime(){}}),createScheduleAxis:()=>({show(){}}),createAccountBook:()=>book,createTimetable:()=>timetable,createExams:()=>exams,
    QueryError,roomRows:()=>[],roomLabel:value=>value,readJson:async response=>response.json(),matchMedia:()=>media,
    fetch:async(path,options)=>{calls.push({path,options});return {json:async()=>{const value=await harness.response(path,options),requested=options.body&&JSON.parse(options.body).periods;return value?.periods&&requested?{...value,periods:Object.fromEntries(requested.map(n=>[n,value.periods[n]]))}:value;}};},
    location:{pathname:'/',search:''},history:{replaceState(_state,_title,path){context.location.pathname=path;context.location.search='';}},addEventListener(){},
    Option:function(text,value){this.text=text;this.value=value;},AbortController,AbortSignal,crypto,performance,setInterval,clearInterval,setTimeout,clearTimeout,console,
  });
  await vm.runInContext(source,context);
  return {...harness,element,timetable,exams,context,calls,events,media,setResponse:callback=>harness.response=callback,day,book,storage};
}

test('B1 a failed local preferred-account write cannot undo a successful school-session switch',async()=>{
  const state=await app(),target={...configuration('account-B'),accountRoute:'/api/accounts/'+ 'b'.repeat(32)};
  state.book.profile=async()=>({accountRoute:target.accountRoute});
  state.book.setPreferred=async()=>{throw Error('synthetic local write failure');};
  state.setResponse(async path=>path.endsWith('/select')?target:state.day);
  await vm.runInContext('switchAccount("account-B")',state.context);
  assert.equal(state.timetable.current.account,'account-B');
  assert.equal(vm.runInContext('apiBase',state.context),target.accountRoute);
  assert.match(state.element('account-feedback').textContent,/账号已切换/);
});

test('B1 logout clears only this account cache even if its account-book write fails',async()=>{
  const state=await app();
  state.setResponse(async path=>path==='/api/config'?configuration('account-A'):state.day);
  await vm.runInContext('init()',state.context);
  state.storage.set('cev-complete-v1:account-A','A');state.storage.set('cev-complete-v1:account-B','B');
  const resultA='cev-results-v1:'+encodeURIComponent('account-A|2026|3')+':timetable';
  const resultB='cev-results-v1:'+encodeURIComponent('account-B|2026|3')+':exams';
  state.storage.set(resultA,'A');state.storage.set(resultB,'B');
  state.book.setPreferred=async()=>{throw Error('synthetic local write failure');};
  await vm.runInContext('logout(false)',state.context);
  assert.equal(state.storage.has('cev-complete-v1:account-A'),false);
  assert.equal(state.storage.get('cev-complete-v1:account-B'),'B');
  assert.equal(state.storage.has(resultA),false);assert.equal(state.storage.get(resultB),'B');
  assert.equal(state.element('login-section').hidden,false);
  assert.equal(vm.runInContext('lastComplete',state.context),null);
});

test('B1 a late profile response cannot change the newly selected accounts avatar or saved profile',async()=>{
  const state=await app(),a={...configuration('account-A'),accountRoute:'/api/accounts/a'},b={...configuration('account-B'),accountRoute:'/api/accounts/b',name:'示例乙'};
  state.setResponse(async path=>path==='/api/config'?a:state.day);await vm.runInContext('init()',state.context);
  let complete,entered;const started=new Promise(resolve=>entered=resolve),writes=[];state.book.updateProfile=async(account,value)=>writes.push({account,value});
  state.setResponse(async path=>path.endsWith('/timetable')?new Promise(resolve=>{complete=resolve;entered();}):state.day);
  const old=vm.runInContext('api("/api/timetable",{})',state.context);await started;
  vm.runInContext(`setConfig(${JSON.stringify(b)})`,state.context);complete({profile:{name:'示例甲'}});await old;
  assert.equal(state.element('account-name').textContent,'示例乙');
  assert.equal(writes.some(w=>w.value.name==='示例甲'),false);
});

test('Q3 a slow release selects the nearest label while a flick crosses at most one from its origin',async()=>{
  const {context}=await app();
  assert.equal(vm.runInContext('tabSliderSnap(0,1.8,.4)',context),2);
  assert.equal(vm.runInContext('tabSliderSnap(0,1.8,.41)',context),1);
  assert.equal(vm.runInContext('tabSliderSnap(2,.1,-.41)',context),1);
  assert.equal(vm.runInContext('tabSliderSnap(2,2.4,.6)',context),2);
  assert.equal(vm.runInContext('tabSliderSnap(0,-.2,-.6)',context),0);
});
test('Q3 release velocity uses the last 100ms rather than stale movement',async()=>{
  const {context}=await app();
  assert.equal(vm.runInContext('tabSliderVelocity([{x:0,t:0},{x:20,t:150},{x:40,t:200}],200)',context),.4);
  assert.equal(vm.runInContext('tabSliderVelocity([{x:0,t:0},{x:100,t:100},{x:100,t:250}],250)',context),0);
});

test('a late config response cannot overwrite a newly connected account',async()=>{
  const state=await app();let resolveOld;
  state.setResponse(async path=>{
    if(path==='/api/config')return new Promise(resolve=>resolveOld=resolve);
    if(path==='/api/connect')return configuration('account-B');
    return state.day;
  });
  const old=vm.runInContext('init()',state.context);
  await Promise.resolve();await Promise.resolve();
  const pending=state.calls.findLast(call=>call.path==='/api/config');
  state.element('account').value='account-B';state.element('vpn-password').value='synthetic';state.element('jw-password').value='synthetic';
  await state.element('login-form').handlers.submit({preventDefault(){}});
  assert.equal(pending.options.signal.aborted,true);
  resolveOld(configuration('account-A'));await old;
  assert.equal(vm.runInContext('config.account',state.context),'account-B');
  assert.equal(state.timetable.current.account,'account-B');
  assert.equal(state.exams.current.account,'account-B');
});

test('failed disconnect restores timetable configuration and enabled query controls',async()=>{
  const state=await app();
  state.setResponse(async path=>{
    if(path==='/api/config')return configuration('account-A');
    if(path==='/api/disconnect')throw new TypeError('synthetic network failure');
    return state.day;
  });
  await vm.runInContext('init()',state.context);
  await state.element('disconnect').handlers.click();
  assert.equal(state.timetable.current.account,'account-A');
  assert.equal(state.timetable.current.connected,true);
  assert.equal(state.exams.current.account,'account-A');
  assert.equal(state.element('refresh').disabled,false);
  assert.equal(state.element('login-button').disabled,false);
  assert.equal(state.element('error').hidden,false);
  assert.equal(vm.runInContext('queryRefresh.stats().active',state.context),true);
});

test('B2 failed account selection keeps the original account and restores automatic refresh',async()=>{
  const state=await app();
  state.setResponse(async path=>{
    if(path==='/api/config')return configuration('account-A');
    if(path.endsWith('/select'))throw new TypeError('synthetic selection failure');
    return state.day;
  });
  await vm.runInContext('init()',state.context);
  state.book.profile=async()=>({accountRoute:'/api/accounts/'+'b'.repeat(32)+'/'+'c'.repeat(32)});
  await vm.runInContext('switchAccount("account-B")',state.context);
  assert.equal(vm.runInContext('config.account',state.context),'account-A');
  assert.equal(vm.runInContext('queryRefresh.stats().active',state.context),true);
});

test('B2 a new school configuration supersedes an unfinished day query instead of waiting for its completion',async()=>{
  const state=await app();let releaseOld,dayCalls=0;
  state.setResponse(async path=>{
    if(path==='/api/config')return configuration('account-A');
    if(path==='/api/day'&&++dayCalls===1)return new Promise(resolve=>releaseOld=resolve);
    return state.day;
  });
  await vm.runInContext('init()',state.context);await new Promise(resolve=>setImmediate(resolve));
  const old=state.calls.findLast(call=>call.path==='/api/day');
  await vm.runInContext('init()',state.context);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(old.options.signal.aborted,true);assert.equal(dayCalls,3);
  releaseOld({...state.day,completedAt:'2000-01-01T00:00:00Z'});await new Promise(resolve=>setImmediate(resolve));
  assert.equal(vm.runInContext('lastComplete.completedAt',state.context),state.day.completedAt);
  vm.runInContext('queryRefresh.stop()',state.context);
});


test('B2 all three queries start on connection and tabs only switch display without aborting them; keyboard navigation wraps',async()=>{
  const state=await app(),loads=[];
  let finishTimetable,finishExams,finishDay;
  state.timetable.load=()=>{loads.push('timetable');return new Promise(resolve=>finishTimetable=resolve);};
  state.exams.load=()=>{loads.push('exams');return new Promise(resolve=>finishExams=resolve);};
  state.setResponse(async path=>path==='/api/config'?configuration('account-A'):finishDay?state.day:new Promise(resolve=>finishDay=resolve));
  await vm.runInContext('init()',state.context);
  await new Promise(resolve=>setImmediate(resolve));
  try{
    assert.deepEqual(loads,['exams','timetable']);
    const dayRequest=state.calls.findLast(call=>call.path==='/api/day');
    assert.ok(dayRequest);
    assert.equal(dayRequest.options.signal.aborted,false);
    assert.equal(typeof finishTimetable,'function');assert.equal(typeof finishExams,'function');assert.equal(typeof finishDay,'function');
    const timetableCancelStart=state.timetable.cancellations.length,examsCancelStart=state.exams.cancellations.length;
    state.element('tab-exams').handlers.click();
    assert.deepEqual(loads,['exams','timetable']);
    assert.equal(state.element('exams-panel').hidden,false);
    assert.equal(state.element('timetable-panel').hidden,true);
    state.element('tab-exams').handlers.keydown({key:'ArrowRight',preventDefault(){}});
    assert.equal(state.element('classrooms-panel').hidden,false);
    state.element('tab-classrooms').handlers.keydown({key:'End',preventDefault(){}});
    assert.equal(state.element('exams-panel').hidden,false);
    assert.equal(dayRequest.options.signal.aborted,false);
    for(const options of state.timetable.cancellations.slice(timetableCancelStart))assert.equal(options.query,false);
    for(const options of state.exams.cancellations.slice(examsCancelStart))assert.equal(options.query,false);
  }finally{
    finishDay?.(state.day);finishTimetable?.({ok:true});finishExams?.({ok:true});
    await new Promise(resolve=>setImmediate(resolve));
    vm.runInContext('queryRefresh.stop()',state.context);
  }
  assert.equal(state.element('room-status').dataset.phase,'complete');
});

test('new login cancels the incoming motion and never reveals the previous personal panel',async()=>{
  const state=await app();let connect;
  state.setResponse(async path=>path==='/api/config'?configuration('account-A'):path==='/api/connect'?new Promise(resolve=>connect=resolve):state.day);
  await vm.runInContext('init()',state.context);
  const animations=[];
  for(const name of ['classrooms','timetable'])state.element(`${name}-panel`).animate=()=>{
    let reject;const animation={finished:new Promise((resolve,fail)=>reject=fail),cancel(){this.cancelled=true;reject(new Error('cancelled'));}};
    animations.push(animation);return animation;
  };
  state.element('tab-timetable').handlers.click();
  assert.equal(state.element('classrooms-panel').hidden,true);
  assert.equal(animations.length,1);
  state.element('account').value='account-B';state.element('vpn-password').value='synthetic';state.element('jw-password').value='synthetic';
  const pending=state.element('login-form').handlers.submit({preventDefault(){}});
  assert.equal(state.element('classrooms-panel').classList.contains('view-leaving'),false);
  assert.equal(state.element('classrooms-panel').hidden,true);
  assert.equal(animations.every(animation=>animation.cancelled),true);
  await new Promise(resolve=>setImmediate(resolve));
  connect(configuration('account-B'));await pending;
  assert.equal(state.timetable.current.account,'account-B');
});

test('enabling reduced motion cancels the incoming tab motion and skips the next transition',async()=>{
  const state=await app();
  state.setResponse(async path=>path==='/api/config'?configuration('account-A'):state.day);
  await vm.runInContext('init()',state.context);
  const animations=[];
  for(const name of ['classrooms','timetable','exams'])state.element(`${name}-panel`).animate=()=>{
    let reject;const animation={finished:new Promise((resolve,fail)=>reject=fail),cancel(){this.cancelled=true;reject(new Error('cancelled'));}};
    animations.push(animation);return animation;
  };
  state.element('tab-timetable').handlers.click();
  assert.equal(state.element('classrooms-panel').hidden,true);
  state.media.matches=true;state.media.change({matches:true});
  assert.equal(state.element('classrooms-panel').hidden,true);
  assert.equal(state.element('timetable-panel').hidden,false);
  assert.equal(animations.every(animation=>animation.cancelled),true);
  state.element('tab-exams').handlers.click();
  assert.equal(animations.length,1);
  assert.equal(state.element('exams-panel').hidden,false);
});

test('phone tab switching keeps only the target in layout and uses the shared Hark blur motion',async()=>{
  const state=await app(),animations=[];
  state.setResponse(async path=>path==='/api/config'?configuration('account-A'):state.day);
  await vm.runInContext('init()',state.context);
  for(const name of ['classrooms','timetable','exams'])state.element(`${name}-panel`).animate=(frames,options)=>{
    let reject;const animation={name,frames,options,finished:new Promise((resolve,fail)=>reject=fail),cancel(){this.cancelled=true;reject(new Error('cancelled'));}};
    animations.push(animation);return animation;
  };
  state.element('tab-timetable').handlers.click();
  assert.equal(animations.length,1);
  assert.equal(animations[0].options.duration,360);
  assert.equal(animations[0].options.easing,'cubic-bezier(.32,.72,0,1)');
  assert.equal(JSON.stringify(animations[0].frames),JSON.stringify([{opacity:0,filter:'blur(12px)'},{opacity:1,filter:'blur(0px)'}]));
  state.element('tab-classrooms').handlers.click();
  assert.equal(animations[0].cancelled,true);
  assert.equal(animations[1].frames[0].filter,'blur(12px)');
  assert.ok(animations.every(animation=>animation.frames.every(frame=>!('transform' in frame))));
  assert.deepEqual(['classrooms','timetable','exams'].filter(name=>!state.element(`${name}-panel`).hidden),['classrooms']);
});

for(const desktop of [false,true])test(`${desktop?'desktop':'phone'} shared P7 animates opacity/filter without transforms and staggers at most six cards by 40ms`,async()=>{
  const state=await app(),animated=[];
  const animate=name=>(frames,options)=>{animated.push({name,frames,options});return {finished:new Promise(()=>{}),cancel(){}};};
  const cards=Array.from({length:9},(_,i)=>({parentElement:{closest(){return null;}},animate:animate(`card-${i}`)}));
  const panel=state.element('timetable-panel');panel.hidden=false;
  panel.animate=animate('content');
  panel.querySelectorAll=selector=>selector==='.x-glass'?cards:[];
  state.element('shared-schedule-axis').animate=()=>{throw new Error('shared axis must not animate');};
  vm.runInContext(`desktopLayout=${desktop};animateView('classrooms','timetable',1)`,state.context);
  assert.equal(animated.length,7);
  assert.equal(JSON.stringify(animated[0].frames),JSON.stringify([{opacity:0,filter:'blur(12px)'},{opacity:1,filter:'blur(0px)'}]));
  for(const [i,entry] of animated.entries()){
    assert.equal(entry.options.duration,360);assert.equal(entry.options.easing,'cubic-bezier(.32,.72,0,1)');
    assert.equal(entry.options.delay,i===0?0:(i-1)*40);
    assert.ok(entry.frames.every(frame=>!('transform' in frame)));
    if(i)assert.equal(JSON.stringify(entry.frames),JSON.stringify([{opacity:0},{opacity:1}]));
  }
});

for(const desktop of [false,true])test(`${desktop?'desktop':'phone'} departing content is an inert fixed clone and is canceled before a later selection`,async()=>{
  const state=await app(),animations=[],appended=[];
  function animate(frames,options){
    let reject;
    const animation={frames,options,finished:new Promise((resolve,fail)=>reject=fail),cancel(){this.cancelled=true;reject(new Error('cancelled'));}};
    animations.push(animation);return animation;
  }
  const clone={style:{setProperty(){}},querySelectorAll:()=>[],removeAttribute(){},setAttribute(){},remove(){this.removed=true;},animate};
  const source=state.element('classrooms-panel');source.hidden=false;
  source.getBoundingClientRect=()=>({left:356,top:24,width:828,height:800});source.cloneNode=()=>clone;
  state.context.document.body={append:node=>appended.push(node)};
  state.context.getComputedStyle=()=>({*[Symbol.iterator](){yield 'opacity';},getPropertyValue:()=>1});
  vm.runInContext(`desktopLayout=${desktop};captureDepartingView()`,state.context);
  assert.equal(appended[0],clone);assert.equal(clone.inert,true);assert.equal(source.hidden,false);
  assert.equal(clone.style.position,'fixed');assert.equal(clone.style.left,'356px');assert.equal(clone.style.top,'24px');
  assert.equal(animations.length,1);assert.equal(animations[0].options.duration,160);
  assert.equal(JSON.stringify(animations[0].frames),JSON.stringify([{opacity:1,filter:'blur(0px)'},{opacity:0,filter:'blur(10px)'}]));
  vm.runInContext('clearViewMotion()',state.context);
  assert.equal(animations[0].cancelled,true);assert.equal(clone.removed,true);
  assert.equal(vm.runInContext('viewMotion.length',state.context),0);
});

for(const [view,offset] of [['classrooms',718],['exams',264]])test(`phone ${view} exit clone keeps the scrolled page before its first animation frame`,async()=>{
  const state=await app();let attached=false,animated=false;
  const source=state.element(`${view}-panel`);source.hidden=false;source.scrollLeft=12;source.scrollTop=36;
  const originalChildren=[{scrollLeft:offset,scrollTop:0},{scrollLeft:0,scrollTop:85}];
  const copiedChildren=originalChildren.map(()=>scrollNode());
  function scrollNode(){
    let left=0,top=0;
    return {style:{setProperty(){}},
      get scrollLeft(){return left;},set scrollLeft(value){if(attached)left=value;},
      get scrollTop(){return top;},set scrollTop(value){if(attached)top=value;}};
  }
  const clone=Object.assign(scrollNode(),{
    querySelectorAll:selector=>selector==='*'?copiedChildren:[],removeAttribute(){},setAttribute(){},remove(){},
    animate(){
      animated=true;
      assert.equal(attached,true);
      assert.deepEqual([this.scrollLeft,this.scrollTop],[12,36]);
      assert.deepEqual(copiedChildren.map(node=>[node.scrollLeft,node.scrollTop]),[[offset,0],[0,85]]);
      return {finished:new Promise(()=>{}),cancel(){}};
    },
  });
  source.querySelectorAll=selector=>selector==='*'?originalChildren:[];
  source.getBoundingClientRect=()=>({left:16,top:96,width:343,height:680});source.cloneNode=()=>clone;
  state.context.document.body={append(node){assert.equal(node,clone);attached=true;}};
  state.context.getComputedStyle=()=>({*[Symbol.iterator](){yield 'overflow';},getPropertyValue:()=> 'auto'});
  vm.runInContext(`activeView='${view}';desktopLayout=false;captureDepartingView()`,state.context);
  assert.equal(animated,true);
  assert.deepEqual(originalChildren.map(node=>[node.scrollLeft,node.scrollTop]),[[offset,0],[0,85]]);
});

test('U10 simultaneous final authentication failures return to login only once',async()=>{
 const state=await app();vm.runInContext(`setConfig(${JSON.stringify(configuration('account-A'))})`,state.context);
 let cleared=0;const remove=state.context.localStorage.removeItem;state.context.localStorage.removeItem=key=>{if(key==='cev-results-v1:active')cleared++;remove(key);};
 vm.runInContext('requireConnection();requireConnection();requireConnection()',state.context);
 assert.equal(cleared,1);assert.equal(state.element('login-section').hidden,false);assert.equal(state.context.location.pathname,'/login');vm.runInContext('queryRefresh.stop()',state.context);
});

test('U10 a fresh focus batch cannot make stale or missing remaining periods count as fresh',async()=>{
 const state=await app();state.element('building').value='11';state.element('date').value=today;const snapshot={...state.day,date:today,building:'11'};
 snapshot.periods[12].checkedAt=new Date(fixedTime-11*60000).toISOString();
 state.storage.set('cev-complete-v1',JSON.stringify({[today+'|11']:snapshot}));
 assert.equal(vm.runInContext('roomCacheTime()',state.context),snapshot.periods[12].checkedAt);
 delete snapshot.periods[12];state.storage.set('cev-complete-v1',JSON.stringify({[today+'|11']:snapshot}));assert.equal(vm.runInContext('roomCacheTime()',state.context),undefined);
});

test('U31 reads a fresh building before the menu closes and queries stale data before painting it',async()=>{
  const state=await app(),config=configuration('account-A'),frames=new Map();
  config.buildings.push({value:'22',text:'示例楼二'},{value:'33',text:'示例楼三'});
  const stamped=(building,age=0)=>({...state.day,date:today,building,periods:Object.fromEntries(
    Object.entries(state.day.periods).map(([index,period])=>[index,{...period,checkedAt:new Date(fixedTime-age).toISOString()}]))});
  state.storage.set('cev-complete-v1:account-A',JSON.stringify({
    [today+'|11']:stamped('11'),[today+'|22']:stamped('22'),[today+'|33']:stamped('33',301000),
  }));
  let id=0;
  state.context.requestAnimationFrame=fn=>{frames.set(++id,fn);return id;};
  state.context.cancelAnimationFrame=key=>frames.delete(key);
  vm.runInContext(`setConfig(${JSON.stringify(config)})`,state.context);
  const input=state.element('building'),pick=building=>{
    input.value=building;input.selectedOptions=[input.options.find(option=>option.value===building)];
    input.handlers.change({detail:{afterMenu:true}});
  };
  const displayed=()=>vm.runInContext('lastComplete.building',state.context);
  const calls=()=>state.calls.filter(call=>call.path==='/api/day').length;
  const flush=()=>{const batch=[...frames.values()];frames.clear();for(const fn of batch)fn();};
  const count=calls();
  pick('22');
  assert.equal(displayed(),'22');
  assert.equal(frames.size,0);
  assert.equal(calls(),count);
  state.setResponse(path=>path==='/api/day'?new Promise(()=>{}):{});
  pick('33');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls(),count+1);
  assert.equal(displayed(),'22');
  flush();
  assert.equal(displayed(),'22');
  flush();
  assert.equal(displayed(),'33');
  vm.runInContext('queryRefresh.stop()',state.context);
});
