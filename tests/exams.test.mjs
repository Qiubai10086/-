import test from 'node:test';
import assert from 'node:assert/strict';
import {examsHtml,createExams,examSchedule,examNextHtml,examMonthListHtml,examDistributionHtml,examWeekCardHtml,centerExamWeek} from '../web/exams.mjs';

const config=account=>({connected:true,account,defaults:{xnm:'2026',xqm:'3'}});
const result=name=>({complete:true,exams:[{name,time:'2026-12-20 09:00–11:00',location:'测试楼101',seat:'12',kind:'期末考试',note:'携带证件'}],checkedAt:'2026-10-25T07:00:00Z',termLabel:'测试学期'});

test('exam rendering retains official details and escapes all school strings',()=>{
  const html=examsHtml(result('<img src=x>'));
  assert.doesNotMatch(html,/<img/);assert.match(html,/&lt;img/);
  const visible=html.replace(/<[^>]*>/g,'');
  for(const text of ['2026-12-20','测试楼101','12','期末考试','携带证件'])assert.ok(visible.includes(text));
  assert.match(examsHtml({complete:true,exams:[]}),/学校暂未公布/);
  assert.throws(()=>examsHtml({complete:false,exams:[]}),/未查询完整/);
});

test('late exam response cannot fill a new account and failures preserve marked older results',async()=>{
  const elements=new Map(),oldDocument=globalThis.document,oldInterval=globalThis.setInterval;
  globalThis.setInterval=()=>0;
  globalThis.document={querySelectorAll(){return [];},addEventListener(){},getElementById(id){if(!elements.has(id))elements.set(id,{textContent:'',innerHTML:'',hidden:false,classList:{add(){},remove(){}},setAttribute(){},removeAttribute(){},addEventListener(){}});return elements.get(id);}};
  let resolve,response=()=>new Promise(r=>resolve=r);
  try{
    const exams=createExams({api:()=>response(),onAuthRequired(){}});
    exams.configure(config('A'));const first=exams.load();
    exams.configure(config('B'));resolve(result('旧账号课程'));await first;
    assert.doesNotMatch(elements.get('exams-results').innerHTML,/旧账号课程/);
    response=async()=>result('当前账号课程');await exams.load();
    response=async()=>{throw new Error('学校暂不可用');};await exams.load(true);
    assert.match(elements.get('exams-results').innerHTML,/当前账号课程/);
    assert.match(elements.get('exams-updated').textContent,/尚未更新成功/);
    assert.equal(elements.get('exams-error').hidden,false);
    exams.reset();assert.doesNotMatch(elements.get('exams-results').innerHTML,/当前账号课程/);
  }finally{globalThis.document=oldDocument;globalThis.setInterval=oldInterval;}
});

test('desktop exam view keeps unpublished dates honest and retains full text safely',()=>{
  const source={complete:true,exams:[{name:'课程 <img>',time:'',location:'',kind:'未安排'}]};
  const rows=examSchedule(source,{schoolDate:'2026-10-26',week:8,weekday:1},new Date('2026-10-26T02:22:30Z'));
  const next=examNextHtml(rows[0]);
  assert.doesNotMatch(next,/<img>|<b>0<\/b>|天后/);assert.match(next,/&lt;img&gt;/);assert.match(next,/待公布/);
  assert.match(examMonthListHtml(rows),/时间待公布/);
  assert.match(examNextHtml(null),/暂时没有考试安排，教务发布后可刷新查看/);
  const distribution=examDistributionHtml(rows,8,8);
  assert.equal((distribution.match(/data-exam-week=/g)||[]).length,20);
  assert.match(distribution,/<button[^>]+data-exam-week="8" aria-current="true" aria-pressed="true"/);
});

test('week preview uses the school anchor, retains past exams and handles missing dates',()=>{
  const term={schoolDate:'2026-10-26',week:8,weekday:1};
  const rows=examSchedule({complete:true,exams:[
    {name:'运输经济学 <img>',time:'2026-10-26 09:00–10:30',location:'知行楼 A301'},
    {name:'铁路行车组织',time:'2026-10-30 14:00–16:00',location:'思源楼 C209'},
    {name:'运筹学',time:'2026-11-02 14:00–16:00'}
  ]},term,new Date('2026-10-28T04:00:00Z'));
  const current=examWeekCardHtml(rows,term,8,8);
  assert.match(current,/第 8 周 · 本周 · 10月26日–11月1日/);
  assert.match(current,/运输经济学 &lt;img&gt;/);
  assert.match(current,/周一 09:00–10:30/);
  assert.match(current,/已考/);
  assert.match(current,/铁路行车组织/);
  assert.doesNotMatch(current,/<img|运筹学/);
  assert.match(examWeekCardHtml(rows,term,10,8),/第 10 周 · 11月9日–15日.*这周没有考试/);
  assert.equal(examWeekCardHtml([],{},8,null),'<h4>第 8 周</h4><p>这周没有考试</p>');
});

test('phone exam week centering changes only the explicit scroll track and clamps its edges',()=>{
  const cell={left:190,width:25},track={clientWidth:343,scrollWidth:560,scrollLeft:17,getBoundingClientRect:()=>({left:16}),querySelector:()=>({getBoundingClientRect:()=>cell})};
  centerExamWeek(track);assert.equal(track.scrollLeft,32);
  cell.left=-100;centerExamWeek(track);assert.equal(track.scrollLeft,0);
  cell.left=800;centerExamWeek(track);assert.equal(track.scrollLeft,217);
  track.clientWidth=0;track.scrollLeft=12;centerExamWeek(track);assert.equal(track.scrollLeft,12);
});

test('phone exam centers its week only on first display, preserving later user scroll through data renders',async()=>{
  const saved={document:globalThis.document,Date:globalThis.Date,setInterval:globalThis.setInterval,matchMedia:globalThis.matchMedia};
  const realDate=globalThis.Date,now='2026-10-26T02:22:30Z',media={matches:false,addEventListener(){}};
  globalThis.Date=class extends realDate{constructor(...args){super(...(args.length?args:[now]));}static now(){return new realDate(now).getTime();}};
  globalThis.setInterval=()=>0;globalThis.matchMedia=()=>media;
  const elements=new Map();let left=0,scrollWrites=0;
  const element=id=>{
    if(!elements.has(id))elements.set(id,{id,innerHTML:'',textContent:'',hidden:false,classList:{add(){},remove(){}},setAttribute(){},removeAttribute(){},addEventListener(){},querySelectorAll:()=>[]});
    return elements.get(id);
  };
  const track=element('exam-distribution');track.clientWidth=343;track.scrollWidth=537;
  track.getBoundingClientRect=()=>({left:16});track.querySelector=()=>track.innerHTML.includes('aria-current="true"')?{getBoundingClientRect:()=>({left:205-left,width:24})}:null;
  Object.defineProperty(track,'scrollLeft',{get:()=>left,set:value=>{left=value;scrollWrites++;}});
  globalThis.document={hidden:false,getElementById:element,querySelectorAll:()=>[],addEventListener(){}};
  try{
    const view=createExams({api:async()=>result('示例课程'),onAuthRequired(){}});
    view.configure({...config('sample'),schoolDate:'2026-10-26',week:8,weekday:1});
    assert.equal(left,29.5);assert.equal(scrollWrites,1);
    left=150;await view.load();view.refreshLocal();
    assert.equal(left,150);assert.equal(scrollWrites,1);
    view.reset();view.configure({...config('sample'),schoolDate:'2026-10-26',week:8,weekday:1});
    assert.equal(left,29.5);assert.equal(scrollWrites,2);
  }finally{for(const [name,value] of Object.entries(saved))globalThis[name]=value;}
});

test('desktop filters change only the month list, use 140ms opacity, and reduce mode skips it',async()=>{
  const original={document:globalThis.document,Date:globalThis.Date,setInterval:globalThis.setInterval,matchMedia:globalThis.matchMedia};
  let current='2026-10-26T02:22:30Z',tick,mediaChange,fetches=0;const media={matches:false,addEventListener(name,callback){mediaChange=callback;}};
  globalThis.Date=class extends original.Date{constructor(...args){super(...(args.length?args:[current]));}static now(){return new original.Date(current).getTime();}};
  globalThis.setInterval=callback=>{tick=callback;return 0;};globalThis.matchMedia=()=>media;
  const elements=new Map(),animations=[];
  const element=id=>{
    if(!elements.has(id)){
      let html='';const e={id,textContent:'',hidden:false,classList:{add(){},remove(){}},removeAttribute(){},writes:0,handlers:{},attributes:{},setAttribute(name,value){this.attributes[name]=value;},addEventListener(name,callback){this.handlers[name]=callback;}};
      Object.defineProperty(e,'innerHTML',{get:()=>html,set:value=>{html=value;e.writes++;}});elements.set(id,e);
    }
    return elements.get(id);
  };
  const buttons=['upcoming','past','all'].map(mode=>Object.assign(element(mode),{dataset:{examFilter:mode}}));
  element('exam-months').animate=(frames,options)=>{const a={frames,options,finished:new Promise(()=>{}),cancel(){this.cancelled=true;}};animations.push(a);return a;};
  globalThis.document={hidden:false,getElementById:element,querySelectorAll:()=>buttons,addEventListener(){}};
  try{
    const view=createExams({api:async()=>{fetches++;return {complete:true,exams:[{name:'下一场样例',time:'2026-11-08 19:00–20:30',location:'示例楼'},{name:'已考样例',time:'2026-10-20 09:00–10:00'}],checkedAt:current,termLabel:'2026-2027学年第1学期'};},onAuthRequired(){}});
    view.configure({...config('sample'),schoolDate:'2026-10-26',week:8,weekday:1});await view.load();
    const baseline=[element('exam-distribution').writes,element('exam-next').writes];
    buttons[1].handlers.click();assert.match(element('exam-months').innerHTML,/已考样例/);assert.doesNotMatch(element('exam-months').innerHTML,/下一场样例/);
    assert.deepEqual([element('exam-distribution').writes,element('exam-next').writes],baseline);
    assert.equal(animations[0].options.duration,140);assert.deepEqual(animations[0].frames,[{opacity:0},{opacity:1}]);
    media.matches=true;mediaChange({matches:true});assert.equal(animations[0].cancelled,true);
    buttons[2].handlers.click();assert.equal(animations.length,1);assert.match(element('exam-months').innerHTML,/下一场样例/);
    current='2026-11-08T12:30:00Z';tick();assert.match(element('exam-desktop-subtitle').textContent,/0 场未考/);assert.equal(fetches,1);
    assert.equal(element('exam-current-week').textContent,'现在第 9 周');
    await view.load();assert.equal(fetches,2);await view.load();assert.equal(fetches,2);
  }finally{for(const [name,value] of Object.entries(original))globalThis[name]=value;}
});
