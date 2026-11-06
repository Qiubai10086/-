const box=document.getElementById('animation-box'),button=document.getElementById('run-animation');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let running;
globalThis.runControlAnimation=()=>running??=(async()=>{
  button.disabled=true;
  const distance=box.parentElement.clientWidth-box.clientWidth;
  try{
    for(let i=0;i<8;i++){
      const from=i%2?distance:0,to=i%2?0:distance;
      const animation=box.animate([{transform:`translateX(${from}px)`},{transform:`translateX(${to}px)`}],{duration:600,easing:'linear',fill:'forwards'});
      await animation.finished;box.style.transform=`translateX(${to}px)`;animation.cancel();
      await wait(730);
    }
  }finally{button.disabled=false;running=null;}
})();
button.addEventListener('click',()=>globalThis.runControlAnimation());
document.getElementById('native-list').innerHTML=Array.from({length:80},(_,i)=>`<li>对照条目 ${i+1}</li>`).join('');
