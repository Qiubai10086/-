// Read-only W0 browser instrumentation. Never reads form values, response bodies,
// headers, credentials, school records, or cookies. Only emits timing/statelike data.
function installQueryLatencyRecorder({parallel=false}={}){
  if(window.__cevQueryTiming)window.__cevQueryTiming.stop();
  const paths=new Set(['connect','day','timetable','exams']),pending=new Set();
  let state;
  const byId=id=>document.getElementById(id);
  const visible=element=>Boolean(element&&!element.hidden&&element.getClientRects().length);
  const endpoint=view=>({login:'connect',classrooms:'day',timetable:'timetable',exams:'exams'})[view];
  function request(view){const action=state.actions[view];return state.requests.find(r=>r.endpoint===endpoint(view)&&r.start>=action-1);}
  function ready(view){
    if(!request(view))return false;
    if(view==='login')return Boolean(byId('login-section')?.hidden);
    if(view==='classrooms')return (parallel||visible(byId('classrooms-panel')))&&byId('room-status')?.dataset.phase==='complete';
    if(view==='timetable')return (parallel||visible(byId('timetable-panel')))&&byId('timetable-status')?.textContent==='课程表已更新'&&byId('timetable-error')?.hidden;
    return (parallel||visible(byId('exams-panel')))&&/^已读取 \d+ 项安排$/.test(byId('exams-status')?.textContent||'')&&byId('exams-error')?.hidden;
  }
  function check(){
    if(state.phase!=='running')return;
    for(const [name,id]of [['login','login-error'],['classrooms','room-error'],['timetable','timetable-error'],['exams','exams-error']]){
      if((parallel?!byId(id)?.hidden:visible(byId(id)))&&byId(id)?.textContent){state.error=name+'-error';state.phase='failed';return;}
    }
    for(const view of ['login','classrooms','timetable','exams']){
      if(state.actions[view]===undefined||state.paints[view]!==undefined||pending.has(view)||!ready(view))continue;
      pending.add(view);
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        pending.delete(view);if(state.phase!=='running'||!ready(view))return;
        state.paints[view]=performance.now();
        if(['login','classrooms','timetable','exams'].every(v=>state.paints[v]!==undefined))state.phase='complete';
      }));
    }
  }
  const performanceObserver=new PerformanceObserver(list=>{
    if(!state||state.phase!=='running')return;
    for(const entry of list.getEntries()){
      let url;try{url=new URL(entry.name);}catch{continue;}
      if(url.origin!==location.origin||!url.pathname.startsWith('/api/'))continue;
      const name=url.pathname.split('/').at(-1);if(!paths.has(name)||entry.startTime<state.submitAt-1)continue;
      state.requests.push({endpoint:name,start:entry.startTime,end:entry.responseEnd,duration:entry.duration,headersMs:entry.responseStart-entry.startTime,status:entry.responseStatus||null});
      if(entry.responseStatus>=400){state.phase='failed';state.error=name+'-http-'+entry.responseStatus;}
    }
    check();
  });
  performanceObserver.observe({type:'resource',buffered:true});
  const mutationObserver=new MutationObserver(check);
  mutationObserver.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','disabled','data-phase','aria-selected']});
  function submit(event){if(event.target.id!=='login-form'||state.phase!=='armed')return;state.phase='running';state.submitAt=performance.now();state.actions={login:state.submitAt,classrooms:state.submitAt,...(parallel?{timetable:state.submitAt,exams:state.submitAt}:{})};}
  function click(event){if(parallel||state.phase!=='running')return;const target=event.target.closest('#tab-timetable,#tab-exams');if(target){const view=target.id.slice(4);state.actions[view]=performance.now();delete state.paints[view];}}
  document.addEventListener('submit',submit,true);document.addEventListener('click',click,true);
  function arm(round){pending.clear();state={round,phase:'armed',requests:[],actions:{},paints:{},error:null};}
  function summary(){
    const result={round:state.round,phase:state.phase,error:state.error,login:null,classrooms:null,timetable:null,exams:null};
    for(const view of ['login','classrooms','timetable','exams']){
      const r=request(view);if(!r||state.paints[view]===undefined)continue;
      result[view]={requestMs:r.duration,firstDataPaintMs:state.paints[view]-state.actions[view],fromLoginMs:state.paints[view]-state.submitAt,requestToPaintMs:state.paints[view]-r.start,status:r.status};
    }
    return result;
  }
  function stop(){performanceObserver.disconnect();mutationObserver.disconnect();document.removeEventListener('submit',submit,true);document.removeEventListener('click',click,true);pending.clear();delete window.__cevQueryTiming;}
  arm(1);window.__cevQueryTiming={arm,summary,stop};
}
module.exports={installQueryLatencyRecorder};
