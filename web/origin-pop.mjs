const easing='cubic-bezier(.2,.8,.2,1)';
const openTime=360,closeTime=240,labelTime=80,itemsTime=120;
let current;

function textBounds(element){
  const range=document.createRange();
  range.selectNodeContents(element);
  return range.getBoundingClientRect();
}

export function closeOriginPop(){
  if(!current)return false;
  current.close(true);
  return true;
}

export function createOriginPop(trigger,panel,{triggerName,triggerArrow,selectedName}){
  const content=panel.firstElementChild;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let animations=[],sourceName;
  const pop={close};
  trigger.setAttribute('aria-expanded','false');
  panel.classList.add('origin-pop');
  content.classList.add('origin-pop-items');
  panel.hidden=true;
  document.body.append(panel);
  const label=document.createElement('span'),arrow=document.createElement('span');
  label.className='origin-pop-shared-name';
  label.setAttribute('aria-hidden','true');
  arrow.className='origin-pop-arrow';
  arrow.setAttribute('aria-hidden','true');
  label.hidden=arrow.hidden=true;
  panel.append(label,arrow);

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
  }

  function placeText(copy,source,panelBox){
    const style=getComputedStyle(source);
    const target=textBounds(source);
    const left=target.left-panelBox.left-panel.clientLeft,top=target.top-panelBox.top-panel.clientTop;
    copy.hidden=false;
    copy.textContent=source.textContent;
    copy.style.font=style.font;
    copy.style.color=style.color;
    copy.style.letterSpacing=style.letterSpacing;
    copy.style.left=`${left}px`;copy.style.top=`${top}px`;
    const rendered=textBounds(copy),box=copy.getBoundingClientRect();
    copy.style.left=`${left+target.left-rendered.left}px`;
    copy.style.top=`${top+target.top-rendered.top}px`;
    return {target,glyphX:rendered.left-box.left,glyphY:rendered.top-box.top};
  }

  function shareName(name,panelBox){
    sourceName?.classList.remove('origin-pop-replaced-name');
    sourceName=name;
    const area=content.getBoundingClientRect(),row=name.getBoundingClientRect();
    if(row.top<area.top)content.scrollTop+=row.top-area.top;
    else if(row.bottom>area.bottom)content.scrollTop+=row.bottom-area.bottom;
    const {target,glyphX,glyphY}=placeText(label,name,panelBox);
    sourceName.classList.add('origin-pop-replaced-name');
    const buttonText=textBounds(triggerName);
    const scaleX=buttonText.width/target.width,scaleY=buttonText.height/target.height;
    return `translate(${buttonText.left-target.left+glyphX*(1-scaleX)}px,${buttonText.top-target.top+glyphY*(1-scaleY)}px) scale(${scaleX},${scaleY})`;
  }

  function clearSharedText(){
    sourceName?.classList.remove('origin-pop-replaced-name');
    sourceName=null;
    label.hidden=arrow.hidden=true;
    label.style.willChange=arrow.style.willChange='';
  }

  function animate(target,frames,duration,delay=0){
    const animation=target.animate(frames,{duration,delay,easing,fill:'both'});
    animations.push(animation);
    return animation;
  }

  function transition(opening){
    const motion=!reduced.matches;
    const running=animations.length>0,name=selectedName();
    const clip=running?getComputedStyle(panel).clipPath:null;
    const opacity=running?getComputedStyle(panel).opacity:1;
    const itemOpacity=running?getComputedStyle(content).opacity:1;
    const nameTransform=sourceName===name?getComputedStyle(label).transform:null;
    const arrowOpacity=arrow.hidden?0:getComputedStyle(arrow).opacity;
    reset();
    const duration=opening?openTime:closeTime;
    let cycle;
    if(motion){
      const box=panel.getBoundingClientRect(),anchor=trigger.getBoundingClientRect();
      const radius=Math.min(parseFloat(getComputedStyle(trigger).borderRadius)||0,anchor.height/2,anchor.width/2);
      const inset=`inset(${anchor.top-box.top}px ${box.right-anchor.right}px ${box.bottom-anchor.bottom}px ${anchor.left-box.left}px round ${radius}px)`;
      const end=`inset(0px round ${getComputedStyle(panel).borderTopLeftRadius})`;
      panel.style.willChange='clip-path';
      cycle=animate(panel,opening?[{clipPath:inset},{clipPath:end}]:[{clipPath:clip&&clip!=='none'?clip:end},{clipPath:inset}],duration);
      if(name){
        const atTrigger=shareName(name,box),atRow='translate(0px,0px) scale(1,1)';
        label.style.willChange='transform';
        animate(label,opening?[{transform:atTrigger},{transform:atRow}]:[{transform:nameTransform??atRow},{transform:atTrigger}],duration);
      }
      placeText(arrow,triggerArrow,box);
      content.style.willChange=arrow.style.willChange='opacity';
      if(opening){
        animate(arrow,[{opacity:1},{opacity:0}],labelTime);
        animate(content,[{opacity:0},{opacity:1}],itemsTime,openTime*.4);
      }else{
        animate(content,[{opacity:itemOpacity},{opacity:0}],itemsTime);
        animate(arrow,[{opacity:arrowOpacity},{opacity:1}],labelTime,closeTime-labelTime);
      }
    }else{
      clearSharedText();
      panel.style.willChange='opacity';
      cycle=animate(panel,opening?[{opacity:0},{opacity:1}]:[{opacity},{opacity:0}],duration);
    }
    cycle.finished.then(()=>{
      if(animations[0]!==cycle)return;
      clearSharedText();
      if(!opening){
        panel.hidden=true;
        trigger.classList.remove('origin-pop-anchor');
      }
      panel.style.willChange=content.style.willChange='';
      reset();
    },()=>{});
  }

  function open({focus}={}){
    if(current===pop)return;
    current?.close();
    reset();current=pop;
    panel.hidden=panel.inert=false;
    trigger.setAttribute('aria-expanded','true');
    position();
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
    transition(false);
  }

  return {open,close,isOpen:()=>current===pop};
}
