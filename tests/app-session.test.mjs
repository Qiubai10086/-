import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const source=(await readFile(new URL('../web/app.mjs',import.meta.url),'utf8')).replace(/^import .+\r?\n/gm,'');
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const configuration=account=>({connected:true,account,schoolDate:today,minDate:today,maxDate:today,week:7,weekday:7,defaults:{xnm:'2026',xqm:'3'},buildings:[{value:'11',text:'测试楼'}]});

async function app(){
  const elements=new Map(),storage=new Map(),calls=[],events={},timetable={current:null,
    reset(){this.current=null;},configure(value){this.current=value;},cancel(){},setConnected(){},load(){},isBusy(){return false;},completedAt(){}};
  const exams={...timetable};
  function element(id){
    if(!elements.has(id))elements.set(id,{value:'',textContent:'',innerHTML:'',disabled:false,hidden:true,checked:false,selectedOptions:[],handlers:{},
      addEventListener(name,callback){this.handlers[name]=callback;},replaceChildren(){},setAttribute(){},focus(){},scrollIntoView(){}});
    return elements.get(id);
  }
  class QueryError extends Error{constructor(message,code){super(message);this.code=code;}}
  const day={complete:true,periods:Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{complete:true,rooms:[],checkedAt:new Date().toISOString()}])),completedAt:new Date().toISOString()};
  const harness={response:async path=>path==='/api/config'?{connected:false}:path==='/api/day'?day:{}};
  const context=vm.createContext({
    document:{hidden:false,getElementById:element,createElement:()=>({}),querySelectorAll:()=>[],addEventListener:(name,cb)=>events[name]=cb},
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    createAccountBook:()=>({list:async()=>[]}),createTimetable:()=>timetable,createExams:()=>exams,
    QueryError,roomRows:()=>[],roomLabel:value=>value,readJson:async response=>response.json(),
    fetch:async(path,options)=>{calls.push({path,options});return {json:async()=>harness.response(path,options)};},
    Option:function(text,value){this.text=text;this.value=value;},AbortController,AbortSignal,crypto,performance,setInterval,clearInterval,setTimeout,clearTimeout,console,
  });
  await vm.runInContext(source,context);
  return {...harness,element,timetable,exams,context,calls,events,setResponse:callback=>harness.response=callback,day};
}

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
});


test('three tabs load only the selected personal view and keyboard navigation wraps',async()=>{
  const state=await app(),loads=[];
  state.timetable.load=()=>loads.push('timetable');state.exams.load=()=>loads.push('exams');
  state.setResponse(async path=>path==='/api/config'?configuration('account-A'):state.day);
  await vm.runInContext('init()',state.context);
  state.element('tab-exams').handlers.click();
  assert.deepEqual(loads,['exams']);
  assert.equal(state.element('exams-panel').hidden,false);
  assert.equal(state.element('timetable-panel').hidden,true);
  state.element('tab-exams').handlers.keydown({key:'ArrowRight',preventDefault(){}});
  assert.equal(state.element('classrooms-panel').hidden,false);
  state.element('tab-classrooms').handlers.keydown({key:'End',preventDefault(){}});
  assert.equal(state.element('exams-panel').hidden,false);
});
