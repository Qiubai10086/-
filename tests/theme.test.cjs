const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../web/theme.js'),'utf8');
function app({dark=true,reducedTransparency=false,reducedMotion=false,saved=null,storageBlocked=false,viewTransitions=false}={}){
 const data={},events={},store=new Map(saved===null?[]:[['cev-appearance-v1',saved]]),meta={};
 const buttons=[...['light','dark','auto'].map(appearance=>({dataset:{appearance}})),...['clear','frosted'].map(glassChoice=>({dataset:{glassChoice}})),...['warm','mono'].map(styleChoice=>({dataset:{styleChoice}}))];
 for(const b of buttons){b.attributes={};b.setAttribute=(k,v)=>b.attributes[k]=v;b.closest=()=>b;}
 const settings={addEventListener:(k,v)=>events[k]=v},notice={},glassSettings={};
 const pending=[],transitionState={calls:0,skips:0};
 const media=Object.fromEntries([['(prefers-color-scheme: dark)',dark],['(prefers-reduced-transparency: reduce)',reducedTransparency],['(prefers-reduced-motion: reduce)',reducedMotion]].map(([query,matches])=>[query,{matches,addEventListener(k,cb){this.listener=cb;},change(value){this.matches=value;this.listener?.({matches:value});}}]));
 const document={documentElement:{dataset:data},querySelector:()=>({setAttribute:(k,v)=>meta[k]=v}),querySelectorAll:s=>buttons.filter(b=>s.includes('[data-appearance]')?b.dataset.appearance:s.includes('[data-style-choice]')?b.dataset.styleChoice:b.dataset.glassChoice),getElementById:id=>id==='appearance-settings'?settings:id==='glass-settings'?glassSettings:id==='transparency-note'?notice:null,addEventListener:(k,v)=>events[k]=v};
 if(viewTransitions)document.startViewTransition=callback=>{transitionState.calls++;if(viewTransitions==='throws')throw Error('unavailable');pending.push(callback);return{finished:Promise.resolve(),skipTransition(){transitionState.skips++;}};};
 vm.runInNewContext(source,{document,matchMedia:q=>media[q],localStorage:{getItem:k=>{if(storageBlocked)throw Error('blocked');return store.get(k)||null;},setItem:(k,v)=>{if(storageBlocked)throw Error('blocked');store.set(k,v);}}});
 const boot={...data};events.DOMContentLoaded();
 return {data,boot,meta,store,media,buttons,notice,glassSettings,transitionState,flush(){for(const callback of pending.splice(0))callback();},click(value){const b=buttons.find(b=>b.dataset.appearance===value||b.dataset.glassChoice===value||b.dataset.styleChoice===value);events.click({target:b});}};
}
test('appearance resolves saved choices before DOMContentLoaded and updates the browser theme color',()=>{
 const a=app({saved:JSON.stringify({appearance:'light',glass:'frosted'})});
 assert.deepEqual(a.boot,{theme:'light',glass:'frosted',style:'warm'});assert.equal(a.meta.content,'#F6F3EE');
});
test('auto follows the system while a manual choice stays independent, persists, and reloads',()=>{
 const a=app();assert.equal(a.data.theme,'dark');a.media['(prefers-color-scheme: dark)'].change(false);assert.equal(a.data.theme,'light');
 a.click('dark');a.click('frosted');assert.equal(a.data.theme,'dark');assert.equal(a.data.glass,'frosted');
 a.media['(prefers-color-scheme: dark)'].change(true);a.media['(prefers-color-scheme: dark)'].change(false);assert.equal(a.data.theme,'dark');
 const b=app({dark:false,saved:a.store.get('cev-appearance-v1')});assert.equal(b.data.theme,'dark');assert.equal(b.data.glass,'frosted');
 a.click('auto');assert.equal(a.data.theme,'light');
});
test('reduced transparency forces frosted without overwriting the saved clear preference',()=>{
 const a=app({reducedTransparency:true,saved:JSON.stringify({appearance:'auto',glass:'clear'})});assert.equal(a.data.glass,'frosted');assert.equal(a.notice.hidden,false);
 assert.equal(a.buttons.find(b=>b.dataset.glassChoice==='clear').disabled,true);a.click('clear');assert.equal(a.data.glass,'frosted');
 a.media['(prefers-reduced-transparency: reduce)'].change(false);assert.equal(a.data.glass,'clear');assert.equal(a.notice.hidden,true);
});
test('blocked persistence does not prevent choosing a theme for the current page',()=>{
 const a=app({storageBlocked:true});a.click('light');assert.equal(a.data.theme,'light');assert.equal(a.store.size,0);
});
test('malformed and unknown stored values keep valid defaults',()=>{
 for(const saved of['{',JSON.stringify({appearance:'other',glass:'other',style:'other'})])assert.deepEqual(app({saved}).boot,{theme:'dark',glass:'clear',style:'warm'});
});
test('view transitions are skipped on first paint and stale callbacks cannot override the latest choice',()=>{
 const a=app({viewTransitions:true});assert.equal(a.transitionState.calls,0);a.click('light');assert.equal(a.transitionState.calls,1);a.click('dark');a.flush();assert.equal(a.data.theme,'dark');assert.equal(a.transitionState.skips,1);
 a.click('light');a.flush();assert.equal(a.data.theme,'light');
});
test('reduced motion or a failing view transition API switches directly',()=>{
 for(const options of[{viewTransitions:true,reducedMotion:true},{viewTransitions:'throws'}]){const a=app(options);a.click('light');assert.equal(a.data.theme,'light');if(options.reducedMotion)assert.equal(a.transitionState.calls,0);}
});
test('mono loads before first paint, hides glass choices, preserves warm glass, and uses neutral browser colors',()=>{
 const a=app({saved:JSON.stringify({appearance:'auto',glass:'frosted',style:'mono'})});
 assert.deepEqual(a.boot,{theme:'dark',glass:'frosted',style:'mono'});assert.equal(a.meta.content,'#0A0A0A');assert.equal(a.glassSettings.hidden,true);
 a.media['(prefers-color-scheme: dark)'].change(false);assert.equal(a.data.theme,'light');assert.equal(a.meta.content,'#FFFFFF');
 a.click('warm');assert.equal(a.glassSettings.hidden,false);assert.equal(a.data.glass,'frosted');assert.equal(a.meta.content,'#F6F3EE');
 a.click('mono');const b=app({dark:false,saved:a.store.get('cev-appearance-v1')});assert.equal(b.boot.style,'mono');assert.equal(b.glassSettings.hidden,true);
});
