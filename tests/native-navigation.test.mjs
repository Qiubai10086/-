import test from 'node:test';
import assert from 'node:assert/strict';
import {createBackHandler,createDiagnosticsPanel} from '../web/native/navigation.mjs';

test('Back closes diagnostics, sidebar, sheet, account-add view, then returns home and exits',async()=>{
  const calls=[],diagnostics={isOpen:true,close(){calls.push('diagnostics');this.isOpen=false;}},sidebar={isOpen:true,async close(){calls.push('sidebar');this.isOpen=false;}};
  let sheet=true,adding=true,view='exams';
  const back=createBackHandler({diagnostics,sidebar,closeDialog(){if(!sheet)return false;sheet=false;calls.push('sheet');return true;},returnToAccount(){if(!adding)return false;adding=false;calls.push('account');return true;},view:()=>view,home(){view='classrooms';calls.push('home');},exit(){calls.push('exit');}});
  for(let i=0;i<6;i++)await back();
  assert.deepEqual(calls,['diagnostics','sidebar','sheet','account','home','exit']);
});

test('Back does not dismiss another layer during an asynchronous close',async()=>{
  let complete,exits=0;const sidebar={isOpen:true,close:()=>new Promise(resolve=>complete=()=>{sidebar.isOpen=false;resolve();})};
  const back=createBackHandler({diagnostics:{isOpen:false},sidebar,closeDialog:()=>false,returnToAccount:()=>false,view:()=> 'classrooms',home(){},exit(){exits++;}});
  const closing=back();await back();assert.equal(exits,0);complete();await closing;await back();assert.equal(exits,1);
});

test('Diagnostics remains in the same document, restores focus without scrolling and ignores stale results',async()=>{
  const elements=new Map(),node=()=>({children:[],handlers:{},style:{},className:'',textContent:'',setAttribute(){},addEventListener(name,fn){this.handlers[name]=fn;},querySelector(key){if(!elements.has(key))elements.set(key,node());return elements.get(key);},append(...children){this.children.push(...children);},replaceChildren(){this.children=[];},showModal(){this.open=true;},close(){this.open=false;}});
  const host=node(),document={body:{append(el){assert.equal(el,host);}},createElement:tag=>tag==='dialog'?host:node()};
  let resolve,requests=0,focus;const panel=createDiagnosticsPanel({document,api:()=>{requests++;return new Promise(r=>resolve=r);}});
  panel.open({focus:options=>focus=options});panel.open();assert.equal(requests,1);assert.equal(panel.isOpen,true);
  panel.close();assert.equal(panel.isOpen,false);assert.deepEqual(focus,{preventScroll:true});
  resolve({state:'complete',results:[{name:'old',reachable:true}]});await Promise.resolve();
  assert.equal(elements.get('[data-diagnostics-results]').children.length,0);
  panel.open();resolve({state:'complete',results:[{name:'VPN',reachable:true,message:'OK'}]});await Promise.resolve();
  assert.equal(elements.get('[data-diagnostics-results]').children.length,1);
  host.handlers.cancel({preventDefault(){}});assert.equal(panel.isOpen,false);
});
