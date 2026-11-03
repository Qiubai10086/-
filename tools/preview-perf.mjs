// Preview-only diagnostic switches; this file is never part of web/ or deployment.
const mode=new URLSearchParams(location.search).get('perf');
if(['u4a','u4b','u4c'].includes(mode))globalThis.__cevPreviewPerf=mode;
if(['noglow','noblur','nocontain','jsheader'].includes(mode)){
  const css=document.createElement('link');css.rel='stylesheet';
  css.href=new URL(`preview-perf-${mode}.css`,import.meta.url).href;
  await new Promise((resolve,reject)=>{css.onload=resolve;css.onerror=()=>reject(new Error('Preview diagnostic CSS unavailable'));document.head.append(css);});
}
if(mode==='jsheader'){
  const supports=CSS.supports;
  CSS.supports=function(...args){return args.length===1&&args[0]==='animation-timeline: scroll()'?false:supports.apply(this,args);};
}
if(mode==='nohighlight'){
  const add=EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener=function(type,listener,options){
    // F8's only listener on ordinary horizontal swipes. Other room controls stay intact.
    if(type==='pointerdown'&&this instanceof Element&&this.matches('.mobile-room-pages')&&listener?.name==='stopRoomJump')return;
    return add.call(this,type,listener,options);
  };
}
if(mode==='noodo'||mode==='nohighlight'){
  const animate=Element.prototype.animate;
  Element.prototype.animate=function(frames,options){
    const disabled=mode==='noodo'?this.matches('.odo-strip'):this.matches('.mobile-room-target-frame');
    return animate.call(this,frames,disabled?{...options,duration:0}:options);
  };
}
