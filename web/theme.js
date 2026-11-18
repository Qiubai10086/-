// Synchronous head script: resolve appearance before the first stylesheet paints.
(()=>{
  const key='cev-appearance-v1',root=document.documentElement;
  const color=matchMedia('(prefers-color-scheme: dark)'),transparency=matchMedia('(prefers-reduced-transparency: reduce)');
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const appearances=['light','dark','auto'],glasses=['clear','frosted'],styles=['warm','mono'];
  let preference={appearance:'auto',glass:'clear',style:'warm'};
  let painted=false,transition=null,revision=0;
  try{
    const saved=JSON.parse(localStorage.getItem(key)||'null');
    if(appearances.includes(saved?.appearance))preference.appearance=saved.appearance;
    if(glasses.includes(saved?.glass))preference.glass=saved.glass;
    if(styles.includes(saved?.style))preference.style=saved.style;
  }catch{/* Unavailable storage must not prevent the app from opening. */}
  function apply(animate=false){
    const theme=preference.appearance==='auto'?(color.matches?'dark':'light'):preference.appearance;
    const glass=transparency.matches?'frosted':preference.glass,changed=root.dataset.theme!==theme||root.dataset.glass!==glass||root.dataset.style!==preference.style,current=++revision;
    transition?.skipTransition();transition=null;
    const update=()=>{
      if(current!==revision)return;
      root.dataset.theme=theme;root.dataset.glass=glass;root.dataset.style=preference.style;
      const backgrounds=preference.style==='mono'?{dark:'#0A0A0A',light:'#FFFFFF'}:{dark:'#0E0B09',light:'#F6F3EE'};
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content',backgrounds[theme]);
      syncControls();
    };
    if(!animate||!painted||!changed||reducedMotion.matches||typeof document.startViewTransition!=='function'){update();return;}
    try{
      const active=document.startViewTransition(update);transition=active;
      active.finished.then(()=>{if(transition===active)transition=null;},()=>{if(transition===active)transition=null;});
    }catch{update();}
  }
  function syncControls(){
    for(const button of document.querySelectorAll('#appearance-settings [data-style-choice]'))button.setAttribute('aria-pressed',String(button.dataset.styleChoice===preference.style));
    const glassSettings=document.getElementById('glass-settings');if(glassSettings)glassSettings.hidden=preference.style==='mono';
    for(const button of document.querySelectorAll('#appearance-settings [data-appearance]'))button.setAttribute('aria-pressed',String(button.dataset.appearance===preference.appearance));
    for(const button of document.querySelectorAll('#appearance-settings [data-glass-choice]')){
      button.setAttribute('aria-pressed',String(button.dataset.glassChoice===root.dataset.glass));
      button.disabled=transparency.matches&&button.dataset.glassChoice==='clear';
    }
    const notice=document.getElementById('transparency-note');if(notice)notice.hidden=preference.style==='mono'||!transparency.matches;
  }
  function choose(event){
    const button=event.target.closest('[data-appearance],[data-glass-choice],[data-style-choice]');if(!button||button.disabled)return;
    if(appearances.includes(button.dataset.appearance))preference.appearance=button.dataset.appearance;
    else if(glasses.includes(button.dataset.glassChoice))preference.glass=button.dataset.glassChoice;
    else if(styles.includes(button.dataset.styleChoice))preference.style=button.dataset.styleChoice;
    else return;
    try{localStorage.setItem(key,JSON.stringify(preference));}catch{/* The current choice still applies when persistence is blocked. */}
    apply(true);
  }
  apply();
  document.addEventListener('appearance-controls-mounted',syncControls);
  color.addEventListener('change',()=>{if(preference.appearance==='auto')apply(true);});
  transparency.addEventListener('change',()=>apply(true));
  reducedMotion.addEventListener('change',()=>{if(reducedMotion.matches)transition?.skipTransition();});
  document.addEventListener('DOMContentLoaded',()=>{
    painted=true;document.addEventListener('click',event=>{if(event.target.closest('#appearance-settings'))choose(event);});syncControls();
    const safeArea=document.getElementById('app-safe-area');
    if(safeArea){
      const sync=()=>safeArea.classList.toggle('is-scrolled',scrollY>0);
      sync();
      addEventListener('scroll',sync,{passive:true});
    }
  },{once:true});
})();
