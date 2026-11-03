const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../web/theme.js'),'utf8');
function app({dark=true,reducedTransparency=false,saved=null,storageBlocked=false}={}){
 const data={},events={},store=new Map(saved===null?[]:[['cev-appearance-v1',saved]]),meta={};
 const buttons=[...['light','dark','auto'].map(appearance=>({dataset:{appearance}})),...['clear','frosted'].map(glassChoice=>({dataset:{glassChoice}}))];
 for(const b of buttons){b.attributes={};b.setAttribute=(k,v)=>b.attributes[k]=v;b.closest=()=>b;}
 const settings={addEventListener:(k,v)=>events[k]=v},notice={};
 const media=Object.fromEntries([['(prefers-color-scheme: dark)',dark],['(prefers-reduced-transparency: reduce)',reducedTransparency]].map(([query,matches])=>[query,{matches,addEventListener(k,cb){this.listener=cb;},change(value){this.matches=value;this.listener?.({matches:value});}}]));
 const document={documentElement:{dataset:data},querySelector:()=>({setAttribute:(k,v)=>meta[k]=v}),querySelectorAll:s=>buttons.filter(b=>s.includes('[data-appearance]')?b.dataset.appearance:b.dataset.glassChoice),getElementById:id=>id==='appearance-settings'?settings:notice,addEventListener:(k,v)=>events[k]=v};
 vm.runInNewContext(source,{document,matchMedia:q=>media[q],localStorage:{getItem:k=>{if(storageBlocked)throw Error('blocked');return store.get(k)||null;},setItem:(k,v)=>{if(storageBlocked)throw Error('blocked');store.set(k,v);}}});
 const boot={...data};events.DOMContentLoaded();
 return {data,boot,meta,store,media,buttons,notice,click(value){const b=buttons.find(b=>b.dataset.appearance===value||b.dataset.glassChoice===value);events.click({target:b});}};
}
test('appearance resolves saved choices before DOMContentLoaded and updates the browser theme color',()=>{
 const a=app({saved:JSON.stringify({appearance:'light',glass:'frosted'})});
 assert.deepEqual(a.boot,{theme:'light',glass:'frosted'});assert.equal(a.meta.content,'#F6F3EE');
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
 for(const saved of['{',JSON.stringify({appearance:'other',glass:'other'})])assert.deepEqual(app({saved}).boot,{theme:'dark',glass:'clear'});
});
