import {QueryError, readJson} from './core.mjs';

export async function requestJson(url, options={}, signal, timeout=10000) {
  const controller=new AbortController(); let timedOut=false;
  const cancel=()=>controller.abort();
  if(signal?.aborted) throw new DOMException('Cancelled','AbortError');
  signal?.addEventListener('abort',cancel,{once:true});
  const timer=setTimeout(()=>{timedOut=true;controller.abort();},timeout);
  try { return await readJson(await fetch(url,{...options,signal:controller.signal})); }
  catch(error) {
    if(signal?.aborted) throw new DOMException('Cancelled','AbortError');
    if(timedOut) throw new QueryError(url.startsWith('/api/')?'本地服务没有响应，请重新启动本地服务':'学校响应超时，请稍后重试','REQUEST_TIMEOUT');
    if(error instanceof TypeError) throw new QueryError(url.startsWith('/api/')?'无法连接本地服务，请重新启动本地服务':'暂时无法连接学校，请检查网络后重试','NETWORK');
    throw error;
  } finally {clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
}

function pause(signal,ms=800) {
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(new DOMException('Cancelled','AbortError'));return;}
    const onAbort=()=>{clearTimeout(timer);reject(new DOMException('Cancelled','AbortError'));};
    const timer=setTimeout(()=>{signal?.removeEventListener('abort',onAbort);resolve();},ms);
    signal?.addEventListener('abort',onAbort,{once:true});
  });
}

export async function connectLocal(credentials,onProgress) {
  await requestJson('/api/connect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(credentials)});
  for(;;) {
    const config=await requestJson('/api/config');
    onProgress(config.connection?.message || '正在连接学校');
    if(config.connected && config.connection?.state==='ready') return config;
    if(config.connection?.state==='failed') throw new QueryError(config.connection.message,'AUTH_REQUIRED');
    await pause(undefined,900);
  }
}

export async function queryLocalDay(date,building,signal,onProgress) {
  const {id}=await requestJson('/api/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({date,building})},signal);
  try {
    for(;;) {
      const state=await requestJson(`/api/jobs/${id}`,{},signal);
      onProgress(state);
      if(state.status==='complete') return state;
      if(state.status==='failed') throw new QueryError(state.error?.message || '查询失败',state.error?.code);
      if(state.status==='cancelled') throw new QueryError('查询已取消，请重新刷新','CANCELLED');
      await pause(signal);
    }
  } finally {
    if(signal.aborted) fetch(`/api/jobs/${id}/cancel`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',keepalive:true}).catch(()=>{});
  }
}
