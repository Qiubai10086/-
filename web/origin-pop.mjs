import {settleOdometers} from './odometer.mjs';

export const POP_EASE='cubic-bezier(.2,.8,.2,1)';
export const POP_OPEN=360,POP_CLOSE=240,POP_CONTENT=120;
const easing=POP_EASE,openTime=POP_OPEN,closeTime=POP_CLOSE,itemsTime=POP_CONTENT,labelTime=80,moveFadeOutTime=90;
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

export function createOriginPop(trigger,panel,{triggerName,triggerArrow,selectedName,floating=false,keepOpen,onClose,onClosed}={}){
  const content=panel.firstElementChild;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let animations=[],sourceName,outgoing,anchor=trigger,face=trigger;
  const pop={close};
  if(!floating)trigger.setAttribute('aria-expanded','false');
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
    outgoing?.remove();
    outgoing=null;
  }

  function position(){
    panel.style.width='';
    const target=anchor.getBoundingClientRect();
    const width=document.documentElement.clientWidth,height=document.documentElement.clientHeight;
    if(floating)content.style.maxHeight='';
    const bounds=panel.getBoundingClientRect();
    if(floating){
      const gap=8,margin=16;
      const above=target.top-gap-margin,below=height-target.bottom-gap-margin;
      const useAbove=bounds.height<=above||(bounds.height>below&&above>=below);
      const padding=bounds.height-content.getBoundingClientRect().height;
      content.style.maxHeight=`${Math.max(0,(useAbove?above:below)-padding)}px`;
      const h=panel.getBoundingClientRect().height;
      panel.style.left=`${Math.max(margin,Math.min(target.left+(target.width-bounds.width)/2,width-bounds.width-margin))}px`;
      panel.style.top=`${useAbove?target.top-gap-h:target.bottom+gap}px`;
    }else{
      const w=Math.max(target.width,bounds.width),h=bounds.height;
      panel.style.left=`${Math.max(0,Math.min(target.left,width-w))}px`;
      panel.style.top=`${Math.max(0,Math.min(target.top,height-h))}px`;
      panel.style.width=`${w}px`;
    }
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

  function finishClose(){
    clearSharedText();
    panel.hidden=true;
    panel.style.height='';
    if(!floating)anchor.classList.remove('origin-pop-anchor');
    onClosed?.();
  }

  function animate(target,frames,duration,delay=0){
    const animation=target.animate(frames,{duration,delay,easing,fill:'both'});
    animations.push(animation);
    return animation;
  }

  function transition(opening){
    const motion=!reduced.matches;
    const running=animations.length>0,name=selectedName?.();
    const clip=running?getComputedStyle(panel).clipPath:null;
    const transform=running?getComputedStyle(panel).transform:'none';
    const opacity=running?getComputedStyle(panel).opacity:1;
    const itemOpacity=running?getComputedStyle(content).opacity:1;
    const nameTransform=sourceName===name?getComputedStyle(label).transform:null;
    const arrowOpacity=arrow.hidden?0:getComputedStyle(arrow).opacity;
    reset();
    const duration=opening?openTime:closeTime;
    let cycle;
    if(motion){
      const box=panel.getBoundingClientRect(),source=face.getBoundingClientRect();
      const radius=Math.min(parseFloat(getComputedStyle(face).borderRadius)||0,source.height/2,source.width/2);
      const x=floating?Math.max(0,Math.min(source.left-box.left,box.width-source.width)):source.left-box.left;
      const y=floating?Math.max(0,Math.min(source.top-box.top,box.height-source.height)):source.top-box.top;
      const inset=`inset(${y}px ${box.width-x-source.width}px ${box.height-y-source.height}px ${x}px round ${radius}px)`;
      const end=`inset(0px round ${getComputedStyle(panel).borderTopLeftRadius})`;
      const atSource={clipPath:inset},atEnd={clipPath:end},atCurrent={clipPath:clip&&clip!=='none'?clip:end};
      if(floating){
        atSource.transform=`translate(${source.left-box.left-x}px,${source.top-box.top-y}px)`;
        atEnd.transform='translate(0,0)';
        atCurrent.transform=transform;
      }
      panel.style.willChange=floating?'clip-path, transform':'clip-path';
      cycle=animate(panel,opening?[atSource,atEnd]:[atCurrent,atSource],duration);
      if(name){
        const atTrigger=shareName(name,box),atRow='translate(0px,0px) scale(1,1)';
        label.style.willChange='transform';
        animate(label,opening?[{transform:atTrigger},{transform:atRow}]:[{transform:nameTransform??atRow},{transform:atTrigger}],duration);
      }
      content.style.willChange='opacity';
      if(triggerArrow){
        placeText(arrow,triggerArrow,box);
        arrow.style.willChange='opacity';
        if(opening)animate(arrow,[{opacity:1},{opacity:0}],labelTime);
        else animate(arrow,[{opacity:arrowOpacity},{opacity:1}],labelTime,closeTime-labelTime);
      }
      if(opening){
        animate(content,[{opacity:0},{opacity:1}],itemsTime,openTime*.4);
      }else{
        animate(content,[{opacity:itemOpacity},{opacity:0}],itemsTime);
      }
    }else{
      clearSharedText();
      panel.style.willChange='opacity';
      cycle=animate(panel,opening?[{opacity:0},{opacity:1}]:[{opacity},{opacity:0}],duration);
    }
    cycle.finished.then(()=>{
      if(animations[0]!==cycle)return;
      if(opening)clearSharedText();
      else finishClose();
      panel.style.willChange=content.style.willChange='';
      reset();
    },()=>{});
  }

  function open({focus,button=trigger,visual=button}={}){
    if(current===pop)return;
    settleOdometers();
    current?.close();
    reset();current=pop;
    anchor=button;face=visual;
    panel.hidden=panel.inert=false;
    panel.style.height='';
    anchor.setAttribute('aria-expanded','true');
    position();
    if(!floating)anchor.classList.add('origin-pop-anchor');
    transition(true);
    focus?.focus({preventScroll:true});
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('keydown',escape);
    window.addEventListener('resize',dismiss);
    window.addEventListener('scroll',dismiss,{passive:true});
  }

  function moveTo(button,visual,{update,animateMove=true}={}){
    const before=panel.getBoundingClientRect();
    // During a slide, the fixed box can be taller than the painted card.
    const previousBottom=panel.style.height?parseFloat(getComputedStyle(panel).clipPath.split(' round ')[0].split(' ')[2])||0:0;
    const oldHeight=before.height-previousBottom;
    const switching=Boolean(update&&animateMove);
    const visibleContent=switching&&outgoing&&Number(getComputedStyle(outgoing).opacity)>0?outgoing:content;
    const opacity=switching?getComputedStyle(visibleContent).opacity:0;
    const previous=switching&&Number(opacity)>0?visibleContent.cloneNode(true):null;
    reset();
    panel.style.height='';
    anchor.setAttribute('aria-expanded','false');
    anchor=button;face=visual;
    anchor.setAttribute('aria-expanded','true');
    update?.();
    position();
    panel.style.willChange=content.style.willChange='';
    if(!animateMove)return;
    const after=panel.getBoundingClientRect();
    if(previous){
      outgoing=previous;
      outgoing.classList.add('origin-pop-outgoing');
      outgoing.inert=true;
      outgoing.setAttribute('aria-hidden','true');
      panel.append(outgoing);
      animate(outgoing,[{opacity},{opacity:0}],moveFadeOutTime);
    }
    if(switching)animate(content,[{opacity:0},{opacity:1}],closeTime-moveFadeOutTime,moveFadeOutTime);
    const motion=!reduced.matches;
    let cycle=animations.at(-1);
    if(motion){
      const from={transform:`translate(${before.left-after.left}px,${before.top-after.top}px)`},to={transform:'translate(0,0)'};
      const resizing=Math.abs(oldHeight-after.height)>.1;
      if(resizing){
        const height=Math.max(oldHeight,after.height),radius=getComputedStyle(panel).borderTopLeftRadius;
        panel.style.height=`${height}px`;
        from.clipPath=`inset(0px 0px ${height-oldHeight}px 0px round ${radius})`;
        to.clipPath=`inset(0px 0px ${height-after.height}px 0px round ${radius})`;
      }
      panel.style.willChange=resizing?'transform, clip-path':'transform';
      cycle=animate(panel,[from,to],closeTime);
    }
    content.style.willChange=switching?'opacity':'';
    cycle?.finished.then(()=>{
      if(!animations.includes(cycle))return;
      panel.style.willChange=content.style.willChange='';
      panel.style.height='';
      reset();
    },()=>{});
  }

  function dismiss(){close();}
  function outside(event){if(!panel.contains(event.target)&&!anchor.contains(event.target)&&!keepOpen?.(event))close();}
  function escape(event){if(event.key==='Escape'&&!event.defaultPrevented&&current===pop&&!(floating&&document.querySelector('dialog[open]'))){event.preventDefault();close(true);}}

  function close(restoreFocus=false,{immediate=false}={}){
    if(current!==pop){
      if(immediate&&!panel.hidden){reset();finishClose();}
      return;
    }
    settleOdometers();
    current=null;
    document.removeEventListener('pointerdown',outside,true);
    document.removeEventListener('keydown',escape);
    window.removeEventListener('resize',dismiss);
    window.removeEventListener('scroll',dismiss);
    anchor.setAttribute('aria-expanded','false');
    panel.inert=true;
    if(restoreFocus&&anchor.isConnected)anchor.focus({preventScroll:true});
    onClose?.();
    if(immediate){reset();finishClose();}
    else transition(false);
  }

  return {open,close,moveTo,isOpen:()=>current===pop};
}
