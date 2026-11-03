// Synchronous head script: resolve appearance before the first stylesheet paints.
(()=>{
  const key='cev-appearance-v1',root=document.documentElement;
  const color=matchMedia('(prefers-color-scheme: dark)'),transparency=matchMedia('(prefers-reduced-transparency: reduce)');
  const appearances=['light','dark','auto'],glasses=['clear','frosted'];
  let preference={appearance:'auto',glass:'clear'};
  try{
    const saved=JSON.parse(localStorage.getItem(key)||'null');
    if(appearances.includes(saved?.appearance))preference.appearance=saved.appearance;
    if(glasses.includes(saved?.glass))preference.glass=saved.glass;
  }catch{/* Unavailable storage must not prevent the app from opening. */}
  function apply(){
    const theme=preference.appearance==='auto'?(color.matches?'dark':'light'):preference.appearance;
    root.dataset.theme=theme;root.dataset.glass=transparency.matches?'frosted':preference.glass;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#0E0B09':'#F6F3EE');
    syncControls();
  }
  function syncControls(){
    for(const button of document.querySelectorAll('#appearance-settings [data-appearance]'))button.setAttribute('aria-pressed',String(button.dataset.appearance===preference.appearance));
    for(const button of document.querySelectorAll('#appearance-settings [data-glass-choice]')){
      button.setAttribute('aria-pressed',String(button.dataset.glassChoice===root.dataset.glass));
      button.disabled=transparency.matches&&button.dataset.glassChoice==='clear';
    }
    const notice=document.getElementById('transparency-note');if(notice)notice.hidden=!transparency.matches;
  }
  function choose(event){
    const button=event.target.closest('[data-appearance],[data-glass-choice]');if(!button||button.disabled)return;
    if(appearances.includes(button.dataset.appearance))preference.appearance=button.dataset.appearance;
    else if(glasses.includes(button.dataset.glassChoice))preference.glass=button.dataset.glassChoice;
    else return;
    try{localStorage.setItem(key,JSON.stringify(preference));}catch{/* The current choice still applies when persistence is blocked. */}
    apply();
  }
  apply();
  color.addEventListener('change',()=>{if(preference.appearance==='auto')apply();});
  transparency.addEventListener('change',apply);
  document.addEventListener('DOMContentLoaded',()=>{
    document.getElementById('appearance-settings')?.addEventListener('click',choose);syncControls();
  },{once:true});
})();
