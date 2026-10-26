import test from 'node:test';
import assert from 'node:assert/strict';
import {examsHtml,createExams} from '../web/exams.mjs';

const config=account=>({connected:true,account,defaults:{xnm:'2026',xqm:'3'}});
const result=name=>({complete:true,exams:[{name,time:'2026-12-20 09:00–11:00',location:'测试楼101',seat:'12',kind:'期末考试',note:'携带证件'}],checkedAt:'2026-10-25T07:00:00Z',termLabel:'测试学期'});

test('exam rendering retains official details and escapes all school strings',()=>{
  const html=examsHtml(result('<img src=x>'));
  assert.doesNotMatch(html,/<img/);assert.match(html,/&lt;img/);
  for(const text of ['2026-12-20','测试楼101','12','期末考试','携带证件'])assert.ok(html.includes(text));
  assert.match(examsHtml({complete:true,exams:[]}),/学校暂未公布/);
  assert.throws(()=>examsHtml({complete:false,exams:[]}),/未查询完整/);
});

test('late exam response cannot fill a new account and failures preserve marked older results',async()=>{
  const elements=new Map(),oldDocument=globalThis.document;
  globalThis.document={getElementById(id){if(!elements.has(id))elements.set(id,{textContent:'',innerHTML:'',hidden:false,addEventListener(){}});return elements.get(id);}};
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
  }finally{globalThis.document=oldDocument;}
});
