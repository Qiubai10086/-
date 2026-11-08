// Fictional preview only; production theme.js never reads URL preferences.
(()=>{
 const query=new URLSearchParams(location.search),appearance=query.get('theme'),glass=query.get('glass'),style=query.get('style');
 document.documentElement.dataset.lightGlow='a';
 if(!['light','dark','auto'].includes(appearance)&&!['clear','frosted'].includes(glass)&&!['warm','mono'].includes(style))return;
 let saved={};try{saved=JSON.parse(localStorage.getItem('cev-appearance-v1')||'{}')||{};}catch{}
 if(['light','dark','auto'].includes(appearance))saved.appearance=appearance;
 if(['clear','frosted'].includes(glass))saved.glass=glass;
 if(['warm','mono'].includes(style))saved.style=style;
 try{localStorage.setItem('cev-appearance-v1',JSON.stringify(saved));}catch{}
})();
