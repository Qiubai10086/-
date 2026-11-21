const easing='cubic-bezier(.32,.72,0,1)';
let current;

export function closeOriginPop(){
  if(!current)return false;
  current.close(true);
  return true;
}

export function createOriginPop(trigger,panel,content=panel.firstElementChild){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let animation,textAnimation;
  const pop={close};
  trigger.setAttribute('aria-expanded','false');
  panel.classList.add('origin-pop');
  panel.hidden=true;
  document.body.append(panel);

  function reset(){
    animation?.cancel();textAnimation?.cancel();
    animation=textAnimation=null;
    panel.style.willChange=content.style.willChange='';
  }

  function open({focus}={}){
    if(current===pop)return;
    current?.close();
    reset();content.style.opacity='';current=pop;
    panel.hidden=panel.inert=false;
    trigger.setAttribute('aria-expanded','true');
    const anchor=trigger.getBoundingClientRect();
    const width=document.documentElement.clientWidth,height=document.documentElement.clientHeight;
    const bounds=panel.getBoundingClientRect();
    const left=Math.max(8,Math.min(anchor.left,width-bounds.width-8));
    const top=Math.max(8,Math.min(anchor.top,height-bounds.height-8));
    panel.style.left=`${left}px`;panel.style.top=`${top}px`;
    panel.style.transformOrigin=`${anchor.left+anchor.width/2-left}px ${anchor.top+anchor.height/2-top}px`;
    const motion=!reduced.matches;
    panel.style.willChange=motion?'transform, opacity':'opacity';
    animation=panel.animate(motion?[{transform:'scale(.4)',opacity:0},{transform:'scale(1)',opacity:1}]:[{opacity:0},{opacity:1}],{duration:280,easing,fill:'both'});
    if(motion){
      content.style.willChange='opacity';
      textAnimation=content.animate([{opacity:0},{opacity:1}],{duration:220,delay:60,easing,fill:'both'});
    }
    const started=animation;
    started.finished.then(()=>{if(animation===started)reset();},()=>{});
    focus?.focus({preventScroll:true});
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('keydown',escape);
    window.addEventListener('resize',dismiss);
    window.addEventListener('scroll',dismiss,{passive:true});
  }

  function dismiss(){close();}
  function outside(event){if(!panel.contains(event.target)&&!trigger.contains(event.target))close();}
  function escape(event){if(event.key==='Escape'&&current===pop){event.preventDefault();close(true);}}

  function close(restoreFocus=false){
    if(current!==pop)return;
    current=null;
    document.removeEventListener('pointerdown',outside,true);
    document.removeEventListener('keydown',escape);
    window.removeEventListener('resize',dismiss);
    window.removeEventListener('scroll',dismiss);
    trigger.setAttribute('aria-expanded','false');
    panel.inert=true;
    if(restoreFocus&&trigger.isConnected)trigger.focus({preventScroll:true});
    const motion=!reduced.matches;
    const style=animation&&getComputedStyle(panel);
    const from={opacity:style?.opacity??1};
    const to={opacity:0};
    if(motion){from.transform=style?.transform??'scale(1)';to.transform='scale(.4)';}
    const textOpacity=textAnimation&&getComputedStyle(content).opacity;
    reset();
    if(textOpacity)content.style.opacity=textOpacity;
    panel.style.willChange=motion?'transform, opacity':'opacity';
    animation=panel.animate([from,to],{duration:200,easing,fill:'both'});
    const started=animation;
    started.finished.then(()=>{
      if(animation!==started)return;
      panel.hidden=true;content.style.opacity='';reset();
    },()=>{});
  }

  return {open,close,isOpen:()=>current===pop};
}
