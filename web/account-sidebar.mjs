import {POP_EASE,POP_OPEN,POP_CLOSE,POP_CONTENT} from './origin-pop.mjs';
import {settleOdometers} from './odometer.mjs';
const person='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>';

export function avatarHtml(name){
  const last=Array.from(String(name||'').trim()).at(-1);
  return last?last.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])):person;
}

// Native modal semantics provide focus containment; history owns the Back key.
export function createAccountSidebar({dialog,trigger}){
  const sheet=dialog.querySelector('.account-drawer'),scrim=dialog.querySelector('.account-scrim');
  const content=[...sheet.children];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let animations=[],closing=null,resolveClose,gesture=null,frame=null,suppressClick=false,motionRevision=0;
  if(history.state?.cevAccountDrawer)history.replaceState({...history.state,cevAccountDrawer:false},'');
  const cancelAnimations=()=>{motionRevision++;for(const a of animations)a.cancel();animations=[];};
  function animate(element,frames,duration=POP_OPEN,delay=0){
    const a=element.animate(frames,{duration,delay,easing:POP_EASE,fill:'both'});animations.push(a);return a.finished.catch(()=>{});
  }
  function open(){
    if(dialog.open)return;
    settleOdometers();
    cancelAnimations();closing=null;dialog.showModal();
    document.documentElement.classList.add('account-modal-open');trigger.setAttribute('aria-expanded','true');
    history.pushState({...history.state,cevAccountDrawer:true},'');
    sheet.style.transform='translateX(0)';scrim.style.opacity='1';
    const revision=motionRevision;
    const fade=reduced.matches?[]:content.map(element=>animate(element,[{opacity:0},{opacity:1}],POP_CONTENT,POP_OPEN*.4));
    Promise.all([animate(sheet,reduced.matches?[{opacity:0},{opacity:1}]:[{transform:'translateX(-100%)'},{transform:'translateX(0)'}]),animate(scrim,[{opacity:0},{opacity:1}]),...fade]).then(()=>{if(revision===motionRevision&&!closing)cancelAnimations();});
  }
  function finishClose(){
    cancelAnimations();dialog.close();sheet.style.removeProperty('transform');scrim.style.removeProperty('opacity');
    document.documentElement.classList.remove('account-modal-open');trigger.setAttribute('aria-expanded','false');
    if(trigger.isConnected)trigger.focus({preventScroll:true});
    const done=resolveClose;closing=null;resolveClose=null;done?.();
  }
  function startClose(){
    if(!dialog.open){finishClose();return;}
    settleOdometers();
    const style=getComputedStyle(sheet),transform=style.transform,sheetOpacity=style.opacity,opacity=getComputedStyle(scrim).opacity;
    const contentOpacity=content.map(element=>getComputedStyle(element).opacity);
    cancelAnimations();
    const revision=motionRevision;
    const fade=reduced.matches?[]:content.map((element,i)=>animate(element,[{opacity:contentOpacity[i]},{opacity:0}],POP_CONTENT));
    Promise.all([animate(sheet,reduced.matches?[{opacity:sheetOpacity},{opacity:0}]:[{transform},{transform:'translateX(-100%)'}],POP_CLOSE),animate(scrim,[{opacity},{opacity:0}],POP_CLOSE),...fade]).then(()=>{if(revision===motionRevision)finishClose();});
  }
  function close(){
    if(!dialog.open)return Promise.resolve();
    if(closing)return closing;
    closing=new Promise(resolve=>resolveClose=resolve);
    if(history.state?.cevAccountDrawer)history.back();else startClose();
    return closing;
  }
  addEventListener('popstate',()=>{
    // Forward may revisit an old drawer entry after it has closed. Consume that
    // marker, rather than stacking a second "open" entry which Back cannot close.
    if(history.state?.cevAccountDrawer&&(!dialog.open||closing))history.replaceState({...history.state,cevAccountDrawer:false},'');
    if(dialog.open&&!history.state?.cevAccountDrawer){
      closing??=new Promise(resolve=>resolveClose=resolve);startClose();
    }
  });
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.addEventListener('keydown',event=>{
    if(event.key!=='Tab')return;
    const targets=[...sheet.querySelectorAll('button:not([disabled]),a[href],summary,input:not([disabled]),select:not([disabled])')].filter(el=>el.getClientRects().length&&!el.hidden);
    const first=targets[0],last=targets.at(-1);if(!first)return;
    if(event.shiftKey&&(document.activeElement===first||!sheet.contains(document.activeElement))){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  });
  dialog.addEventListener('click',event=>{
    if(suppressClick){event.preventDefault();event.stopImmediatePropagation();return;}
    if(event.target===dialog||event.target.closest('[data-close-account]'))close();
  },true);
  trigger.addEventListener('click',open);
  sheet.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||closing||event.button!==0)return;
    const transform=getComputedStyle(sheet).transform,initial=transform==='none'?0:new DOMMatrixReadOnly(transform).m41;
    gesture={id:event.pointerId,x:event.clientX,y:event.clientY,lastX:event.clientX,lastT:event.timeStamp,velocity:0,width:sheet.getBoundingClientRect().width,initial,offset:initial,locked:false,vertical:false};
  });
  sheet.addEventListener('pointermove',event=>{
    const g=gesture;if(!g||event.pointerId!==g.id||g.vertical)return;
    const dx=event.clientX-g.x,dy=event.clientY-g.y;
    if(!g.locked){
      if(Math.abs(dy)>=8&&Math.abs(dy)>=Math.abs(dx)){g.vertical=true;return;}
      if(dx>-8||Math.abs(dx)<=Math.abs(dy))return;
      g.locked=true;cancelAnimations();sheet.setPointerCapture?.(g.id);
    }
    event.preventDefault();
    if(event.timeStamp>g.lastT)g.velocity=(event.clientX-g.lastX)/(event.timeStamp-g.lastT);
    g.lastX=event.clientX;g.lastT=event.timeStamp;g.offset=Math.max(-g.width,Math.min(0,g.initial+dx));
    if(frame===null)frame=requestAnimationFrame(()=>{frame=null;if(gesture===g){sheet.style.transform=`translateX(${g.offset}px)`;scrim.style.opacity=String(1+g.offset/g.width);}});
  },{passive:false});
  function end(event,cancelled){
    const g=gesture;if(!g||event.pointerId!==g.id)return;
    if(frame!==null){cancelAnimationFrame(frame);frame=null;}
    gesture=null;
    if(!g.locked)return;
    sheet.style.transform=`translateX(${g.offset}px)`;scrim.style.opacity=String(1+g.offset/g.width);
    suppressClick=true;setTimeout(()=>suppressClick=false,0);
    if(!cancelled&&(-g.offset>=g.width*.4||(event.timeStamp-g.lastT<=100&&g.velocity<-.5))){close();return;}
    if(reduced.matches){sheet.style.transform='translateX(0)';scrim.style.opacity='1';return;}
    const revision=motionRevision;
    Promise.all([animate(sheet,[{transform:`translateX(${g.offset}px)`},{transform:'translateX(0)'}],320),animate(scrim,[{opacity:1+g.offset/g.width},{opacity:1}],320)]).then(()=>{if(revision===motionRevision){cancelAnimations();sheet.style.transform='translateX(0)';scrim.style.opacity='1';}});
  }
  sheet.addEventListener('pointerup',event=>end(event,false));sheet.addEventListener('pointercancel',event=>end(event,true));
  return {open,close,get isOpen(){return dialog.open;}};
}
