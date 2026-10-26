const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function examsHtml(data){
  if(data.complete!==true||!Array.isArray(data.exams))throw new Error('考试信息尚未查询完整');
  if(!data.exams.length)return '<div class="empty exam-empty"><h3>学校暂未公布考试安排</h3><p>当前学期没有查到记录。之后可刷新查看，以学校通知为准。</p></div>';
  return `<ol class="exam-list">${data.exams.map((exam,i)=>`<li class="exam-card"><div class="exam-card-top"><span class="exam-number" aria-hidden="true">${String(i+1).padStart(2,'0')}</span><div><p class="exam-kind">${esc(exam.kind||'考试安排')}</p><h3>${esc(exam.name)}</h3></div></div><dl><div><dt>时间</dt><dd>${esc(exam.time||'学校尚未公布')}</dd></div><div><dt>地点</dt><dd>${esc(exam.location||'学校尚未公布')}</dd></div>${exam.seat?`<div><dt>座位</dt><dd>${esc(exam.seat)}</dd></div>`:''}</dl>${exam.note?`<p class="exam-note">${esc(exam.note)}</p>`:''}</li>`).join('')}</ol>`;
}

export function createExams({api,onAuthRequired}){
  const $=id=>document.getElementById(id);
  let config,data,identity='',generation=0,controller,busy=false,stale=false;
  function render(){
    $('exams-refresh').disabled=busy||!config?.connected;
    $('exams-refresh').textContent=busy?'读取中…':'刷新';
    $('exams-summary').textContent=data?.termLabel||'当前学期';
    $('exams-results').innerHTML=data?examsHtml(data):`<p class="empty">${config?.connected?'点击刷新，查看学校公布的考试安排。':'连接学校后查看考试安排。'}</p>`;
    $('exams-updated').textContent=data?`${stale?'上次读取':'更新于'} ${new Date(data.checkedAt).toLocaleString('zh-CN',{hour12:false})}${stale?' · 尚未更新成功':''}`:'';
  }
  function cancel(){if(!busy)return;generation++;controller?.abort();busy=false;stale=Boolean(data);$('exams-status').textContent='读取已停止';render();}
  function reset(){generation++;controller?.abort();config=null;data=null;identity='';busy=false;stale=false;$('exams-status').textContent='';$('exams-error').hidden=true;render();}
  function configure(value){const next=`${value.account||''}|${value.defaults.xnm}|${value.defaults.xqm}`;if(identity!==next)reset();identity=next;config=value;render();}
  function setConnected(connected){if(config)config={...config,connected};if(!connected){cancel();stale=Boolean(data);}render();}
  async function load(force=false){
    if(!config?.connected||busy||(!force&&data))return;
    const id=++generation;controller=new AbortController();busy=true;stale=Boolean(data);
    $('exams-error').hidden=true;$('exams-status').textContent='正在读取学校考试安排…';render();
    try{
      const result=await api('/api/exams',{},controller.signal,90000);
      if(id!==generation)return;
      if(result.complete!==true||!Array.isArray(result.exams))throw new Error('学校考试信息未返回完整，请刷新重试');
      data=result;stale=false;$('exams-status').textContent=`已读取 ${result.exams.length} 项安排`;
    }catch(e){
      if(id!==generation)return;
      $('exams-error').textContent=e.message;$('exams-error').hidden=false;$('exams-status').textContent='考试信息未更新';
      if(['AUTH_REQUIRED','AUTH_EXPIRED'].includes(e.code))onAuthRequired();
    }finally{if(id===generation){busy=false;render();}}
  }
  $('exams-refresh').addEventListener('click',()=>load(true));reset();
  return {configure,reset,cancel,setConnected,load,isBusy:()=>busy,completedAt:()=>data?.checkedAt};
}
