// Android Back closes one layer without navigating/recreating the WebView.
export function createBackHandler({diagnostics,sidebar,closeDialog,returnToAccount,view,home,exit}){
  let handling=false;
  return async()=>{
    if(handling)return;
    handling=true;
    try{
      if(diagnostics.isOpen){diagnostics.close();return;}
      if(sidebar.isOpen){await sidebar.close();return;}
      if(closeDialog())return;
      if(returnToAccount())return;
      if(view()!=='classrooms'){await home();return;}
      await exit();
    }finally{handling=false;}
  };
}

export function createDiagnosticsPanel({document,api}){
  const host=document.createElement('dialog');host.className='diagnostics-panel';host.setAttribute('aria-labelledby','diagnostics-title');
  host.innerHTML='<div class="x-bgl" aria-hidden="true"><i class="a"></i><i class="b"></i><i class="c"></i></div><div class="diagnostics-content"><button type="button" class="x-tbtn" data-diagnostics-back>‹ 返回</button><p class="x-help">连接检测</p><h1 id="diagnostics-title">检查学校能否连上</h1><p class="x-help">只检测学校登录入口能不能打开，不用账号密码，不代表登录一定成功</p><p data-diagnostics-status role="status" aria-live="polite"></p><div data-diagnostics-results></div><p class="x-help" data-diagnostics-notice></p><button type="button" class="x-primary" data-diagnostics-refresh>重新检测</button></div>';
  document.body.append(host);
  const status=host.querySelector('[data-diagnostics-status]'),results=host.querySelector('[data-diagnostics-results]'),notice=host.querySelector('[data-diagnostics-notice]'),button=host.querySelector('[data-diagnostics-refresh]');
  const timing=document.createElement('section'),timingTitle=document.createElement('h2'),timingCopy=document.createElement('p'),timingButton=document.createElement('button'),timingResult=document.createElement('p');
  timing.className='x-glass x-card';timingTitle.textContent='查询耗时';timingCopy.className='x-help';timingCopy.textContent='重新连接并查询三轮，只保存耗时，不记录账号、密码或 Cookie。';timingButton.type='button';timingButton.className='x-tbtn';timingButton.textContent='开始三轮测速';timingResult.className='x-help';timingResult.style.whiteSpace='pre-wrap';timing.append(timingTitle,timingCopy,timingButton,timingResult);host.querySelector('.diagnostics-content').append(timing);
  const keyButton=document.createElement('button');keyButton.type='button';keyButton.className='x-tbtn';keyButton.textContent='验证公钥并行（3轮）';timing.append(keyButton);
  async function measure(parallelKeyTrial=false){
    timingButton.disabled=true;keyButton.disabled=true;button.disabled=true;timingResult.textContent='测速中，请保持页面打开…';
    try{
      const report=await api('/api/benchmark',{building:document.querySelector('#building')?.value,parallelKeyTrial});
      const ms=value=>Number.isFinite(value)?value.toFixed(1):'未测';
      timingResult.textContent=report.rounds.map(r=>`第${r.round}轮：登录 ${(r.loginMs/1000).toFixed(2)}秒 · 课表 ${(r.timetableMs/1000).toFixed(2)}秒 · 考试 ${(r.examsMs/1000).toFixed(2)}秒 · 空教室 ${(r.classroomsMs/1000).toFixed(2)}秒`).join('\n')+
        '\n\n登录分段（毫秒）\n'+report.stages.filter(r=>r.name.startsWith('登录/')).map(r=>`第${r.round}轮 ${r.name}：${ms(r.totalMs)}`).join('\n')+
        '\n\n每个学校请求（毫秒；等待响应头为首字节近似）\n'+report.requests.map(r=>`第${r.round}轮 ${r.name}：排队 ${ms(r.queueMs)} / 连接 ${ms(r.connectionMs)} / 等待响应头 ${ms(r.waitHeadersMs)} / 下载 ${ms(r.downloadMs)} / JS解析 ${ms(r.parseMs)} / 合计 ${ms(r.totalMs)}`).join('\n')+'\n脱敏统计已保存。'+
        (parallelKeyTrial?`\n公钥并行验证${report.keyTrialPassed?'通过，待正式启用':'未通过，保持串行'}`:'');
    }catch{timingResult.textContent=parallelKeyTrial?'公钥并行未通过，保持串行登录，统计已保存。':'测速未完成，请确认已登录且七天免登有效，再手动重试。';}
    finally{timingButton.disabled=false;keyButton.disabled=false;button.disabled=false;}
  }
  timingButton.addEventListener('click',()=>measure());keyButton.addEventListener('click',()=>measure(true));
  let timer,revision=0,trigger;
  async function update(){
    clearTimeout(timer);const id=++revision;button.disabled=true;status.textContent='正在检测…';
    try{
      const data=await api('/api/probe');if(id!==revision||!host.open)return;
      status.textContent=data.state==='complete'?'本轮入口检测已结束':data.state==='running'?'正在检测，每个入口最多等待约 15 秒…':'检测尚未开始';
      results.replaceChildren();
      for(const item of data.results){
        const card=document.createElement('article'),title=document.createElement('h2'),detail=document.createElement('p'),meta=document.createElement('p');
        card.className='x-glass x-card';title.textContent=item.name+' · '+(item.reachable?'入口可达':'未连通');if(!item.reachable)title.className='diagnostics-failed';
        detail.className='x-help';detail.textContent=item.message;meta.className='x-help';meta.textContent=[item.status?'HTTP '+item.status:'',item.elapsedSeconds!==undefined?item.elapsedSeconds+' 秒':'',item.redirectHost?'跳转到 '+item.redirectHost:''].filter(Boolean).join(' · ');
        card.append(title,detail,meta);results.append(card);
      }
      notice.textContent=data.checkedAt?'入口检测时间：'+new Date(data.checkedAt).toLocaleString('zh-CN'):'';
      if(data.state==='running')timer=setTimeout(update,1500);
    }catch{if(id===revision)status.textContent='无法读取检测进度，请检查网络后重试。';}
    finally{if(id===revision)button.disabled=false;}
  }
  function close(){revision++;clearTimeout(timer);host.close();trigger?.focus({preventScroll:true});}
  host.querySelector('[data-diagnostics-back]').addEventListener('click',close);
  host.addEventListener('cancel',event=>{event.preventDefault();close();});
  button.addEventListener('click',update);
  return {get isOpen(){return host.open;},open(from){if(host.open)return;trigger=from;host.showModal();host.scrollTop=0;update();},close};
}
export function syncStatusBarTheme(document,systemBars){
  const root=document.documentElement;
  let applied;
  const apply=()=>{
    const style=root.dataset.theme==='dark'?'DARK':'LIGHT';
    if(style===applied)return;
    applied=style;
    void systemBars.setStyle({bar:'StatusBar',style}).catch(()=>{});
  };
  apply();
  new MutationObserver(apply).observe(root,{attributes:true,attributeFilter:['data-theme']});
}
