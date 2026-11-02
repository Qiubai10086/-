// Preview-only diagnostic switches; this file is never part of web/ or deployment.
const mode=new URLSearchParams(location.search).get('perf');
if(['noglow','noblur','nocontain'].includes(mode)){
  const css=document.createElement('link');css.rel='stylesheet';
  css.href=new URL(`preview-perf-${mode}.css`,import.meta.url).href;
  await new Promise((resolve,reject)=>{css.onload=resolve;css.onerror=()=>reject(new Error('Preview diagnostic CSS unavailable'));document.head.append(css);});
}
if(mode==='noodo'){
  const animate=Element.prototype.animate;
  Element.prototype.animate=function(frames,options){
    return animate.call(this,frames,this.matches('.odo-strip')?{...options,duration:0}:options);
  };
}
