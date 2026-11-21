const easing='cubic-bezier(.2,.8,.2,1)';
const openTime=360,closeTime=240,labelTime=80,itemsTime=120;
let current;

function clipShape({panel,geometry,animate,opening,duration,clip}){
  panel.style.willChange='clip-path';
  const {inset,end}=geometry;
  return animate(panel,opening?[{clipPath:inset},{clipPath:end}]:[{clipPath:clip&&clip!=='none'?clip:end},{clipPath:inset}],duration);
}

const animateShape=clipShape;

export function closeOriginPop(){
  if(!current)return false;
  current.close(true);
  return true;
}

export function createOriginPop(trigger,panel,content=panel.firstElementChild){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let animations=[],geometry;
  const pop={close};
  trigger.setAttribute('aria-expanded','false');
  panel.classList.add('origin-pop');
  content.classList.add('origin-pop-items');
  panel.hidden=true;
  document.body.append(panel);
  const label=document.createElement('div');
  label.className='origin-pop-label';
  label.setAttribute('aria-hidden','true');
  label.inert=true;
  panel.append(label);

  function reset(){
    for(const animation of animations)animation.cancel();
    animations=[];
  }

  function position(){
    panel.style.width='';
    const anchor=trigger.getBoundingClientRect();
    const width=document.documentElement.clientWidth,height=document.documentElement.clientHeight;
    const bounds=panel.getBoundingClientRect();
    const w=Math.max(anchor.width,bounds.width),h=bounds.height;
    const left=Math.max(0,Math.min(anchor.left,width-w));
    const top=Math.max(0,Math.min(anchor.top,height-h));
    panel.style.left=`${left}px`;panel.style.top=`${top}px`;panel.style.width=`${w}px`;
    const startRadius=Math.min(parseFloat(getComputedStyle(trigger).borderRadius)||0,anchor.height/2,anchor.width/2);
    const endRadius=getComputedStyle(panel).borderTopLeftRadius;
    const x=anchor.left-left,y=anchor.top-top;
    const inset=`inset(${y}px ${w-x-anchor.width}px ${h-y-anchor.height}px ${x}px round ${startRadius}px)`;
    const end=`inset(0px round ${endRadius})`;
    const style=getComputedStyle(trigger);
    label.style.cssText=`left:${x-panel.clientLeft}px;top:${y-panel.clientTop}px;width:${anchor.width}px;height:${anchor.height}px;`;
    label.style.font=style.font;
    label.style.color=style.color;
    label.style.lineHeight=style.lineHeight;
    label.style.padding=style.padding;
    label.style.borderWidth=style.borderWidth;
    label.style.display=style.display;
    label.style.alignItems=style.alignItems;
    label.style.justifyContent=style.justifyContent;
    label.style.gap=style.gap;
    label.style.textAlign=style.textAlign;
    return {inset,end,x,y,w,h,startRadius,endRadius:parseFloat(endRadius),buttonWidth:anchor.width,buttonHeight:anchor.height};
  }

  function copyLabel(){
    label.replaceChildren(...[...trigger.childNodes].map(node=>node.cloneNode(true)));
  }

  function animate(target,frames,duration,delay=0){
    const animation=target.animate(frames,{duration,delay,easing,fill:'both'});
    animations.push(animation);
    return animation;
  }

  function transition(opening){
    const motion=!reduced.matches;
    const from=animations.length?getComputedStyle(panel):null;
    const clip=from?.clipPath,opacity=from?.opacity;
    const progress=animations[0]?.effect.getComputedTiming().progress??1;
    const itemOpacity=animations.length?getComputedStyle(content).opacity:1;
    const labelOpacity=animations.length?getComputedStyle(label).opacity:0;
    reset();
    const duration=opening?openTime:closeTime;
    panel.style.willChange='opacity';
    if(motion)content.style.willChange=label.style.willChange='opacity';
    const cycle=motion
      ?animateShape({panel,content,label,geometry,animate,opening,duration,clip,progress})
      :animate(panel,opening?[{opacity:0},{opacity:1}]:[{opacity:opacity??1},{opacity:0}],duration);
    if(motion){
      if(opening){
        animate(label,[{opacity:1},{opacity:0}],labelTime);
        animate(content,[{opacity:0},{opacity:1}],itemsTime,openTime*.4);
      }else{
        animate(content,[{opacity:itemOpacity},{opacity:0}],itemsTime);
        animate(label,[{opacity:labelOpacity},{opacity:1}],labelTime,closeTime-labelTime);
      }
    }
    cycle.finished.then(()=>{
      if(animations[0]!==cycle)return;
      if(!opening){
        panel.hidden=true;
        trigger.classList.remove('origin-pop-anchor');
      }
      panel.style.willChange=content.style.willChange=label.style.willChange='';
      reset();
    },()=>{});
  }

  function open({focus}={}){
    if(current===pop)return;
    current?.close();
    reset();current=pop;
    panel.hidden=panel.inert=false;
    trigger.setAttribute('aria-expanded','true');
    geometry=position();
    copyLabel();
    trigger.classList.add('origin-pop-anchor');
    transition(true);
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
    copyLabel();
    transition(false);
  }

  return {open,close,isOpen:()=>current===pop};
}
