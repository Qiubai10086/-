const EASE='cubic-bezier(.32,.72,0,1)';
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const activeOdometers=new Set();

export function settleOdometers(){
  for(const settle of activeOdometers)settle();
}

// Width and baseline come from an invisible, real text run. Only each digit's
// one-line viewport clips its vertical strip; units remain normal inline text.
export function odometerHtml(value,key){
  if(!Number.isSafeInteger(value)||value<0)return esc(value??'');
  const text=String(value);
  return `<span class="odo" data-odo-key="${esc(key)}" data-odo-value="${text}" role="img" aria-label="${text}"><span class="odo-placeholder" aria-hidden="true">${text}</span><span class="odo-live" aria-hidden="true">${[...text].map(digit=>`<span class="odo-digit"><span class="odo-strip"><span>${digit}</span></span></span>`).join('')}</span></span>`;
}

// Export the actual strip positions for data-level verification as well as use
// by the renderer. The units digit always makes the most complete turns.
export function odometerSteps(previous,value){
  const text=String(value),from=String(previous??0).padStart(text.length,'0').slice(-text.length);
  return [...text].map((digit,index)=>{
    const start=Number(from[index]),steps=(index+1)*10+(Number(digit)-start+10)%10;
    return Array.from({length:steps+1},(_,i)=>(start+i)%10);
  });
}

export function createOdometer(){
  const previous=new Map(),running=new Set();
  const desktop=globalThis.matchMedia?.('(min-width:900px)');
  const motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  function finish(record){
    if(!running.delete(record))return;
    record.animation.cancel();record.strip.innerHTML=`<span>${record.digit}</span>`;
    record.strip.style.transform='none';record.strip.style.filter='none';
    if(![...running].some(other=>other.box===record.box))record.box.removeAttribute('data-odo-moving');
    if(!running.size)activeOdometers.delete(settle);
  }
  function settle(){for(const record of [...running])finish(record);}
  motion?.addEventListener('change',event=>{if(event.matches)settle();});
  desktop?.addEventListener('change',settle);
  function mount(container,{active=true,animate=true}={}){
    for(const record of [...running])if(!record.box.isConnected)finish(record);
    if(!active||!container?.querySelectorAll)return;
    for(const box of container.querySelectorAll('[data-odo-key]')){
      const key=box.dataset.odoKey,value=Number(box.dataset.odoValue),old=previous.get(key);
      previous.set(key,value);
      if(old===value||motion?.matches||!animate)continue;
      const strips=odometerSteps(old,value),windows=[...box.querySelectorAll('.odo-digit')];
      for(const [index,window] of windows.entries()){
        const strip=window.querySelector('.odo-strip'),digits=strips[index],digit=digits.at(-1);
        if(!strip?.animate)continue;
        strip.innerHTML=digits.map(n=>`<span>${n}</span>`).join('');
        const distance=(digits.length-1)*1.25;
        strip.style.transform=`translateY(-${distance}em)`;
        const animation=strip.animate([{transform:'translateY(0)',filter:'blur(2px)'},{transform:`translateY(-${distance}em)`,filter:'blur(0px)'}],{duration:700,easing:EASE});
        const record={box,strip,animation,digit};running.add(record);box.setAttribute('data-odo-moving','true');
        activeOdometers.add(settle);
        animation.finished.then(()=>finish(record),()=>finish(record));
      }
    }
  }
  return {mount,settle,reset(){settle();previous.clear();}};
}
