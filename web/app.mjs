import {roomRows,roomLabel,QueryError,readJson} from './core.mjs';
import {createAccountBook} from './account-book.mjs';

const $=id=>document.getElementById(id),storageKey='cev-complete-v1';
let config,periods={},minimum=1,generation=0,controller,cacheMode=false,lastComplete=null;
const accountBook=createAccountBook();let bookGeneration=0;
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const stamp=iso=>new Date(iso).toLocaleString('zh-CN',{hour12:false});
const key=()=>`${$('date').value}|${$('building').value}`;
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

async function api(path,body,signal,timeout=45000){
  const timer=AbortSignal.timeout(timeout);
  const combined=signal?AbortSignal.any([signal,timer]):timer;
  try{return await readJson(await fetch(path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store',signal:combined}));}
  catch(error){if(timer.aborted)throw new QueryError('请求超时，请检查连接后重试','TIMEOUT');if(error instanceof TypeError)throw new QueryError('无法连接网站，请检查网络','NETWORK');throw error;}
}
function error(message){$('error').textContent=message;$('error').hidden=!message;}
function accountNotice(message){$('account-notice').textContent=message;$('account-notice').hidden=!message;}
function clearLoginFields(){bookGeneration++;for(const id of ['account','vpn-password','jw-password'])$(id).value='';$('remember-account').checked=false;$('saved-account').value='';$('forget-account').disabled=true;}
async function showAccounts(selected=''){
  try{
    const accounts=await accountBook.list();
    $('saved-accounts').hidden=accounts.length===0;
    $('saved-account').replaceChildren(new Option('请选择学号',''),...accounts.map(account=>new Option(account,account)));
    $('saved-account').value=accounts.includes(selected)?selected:'';
    $('forget-account').disabled=!$('saved-account').value;
    $('book-note').textContent=accounts.length?'选择已保存的学号，即可填入两套密码。':'首次填写后，可勾选记住；登录成功才会保存。';
  }catch(e){$('book-note').textContent=e.message;$('remember-account').checked=false;$('remember-account').disabled=true;}
}
function readCache(){try{return JSON.parse(localStorage.getItem(storageKey)||'{}');}catch{return {};}}
function validSnapshot(value){return value&&Object.keys(value.periods||{}).length===12&&Array.from({length:12},(_,i)=>value.periods[i+1]).every(p=>p?.complete===true&&Array.isArray(p.rooms));}
function showCache(){
  const value=readCache()[key()];lastComplete=null;periods={};cacheMode=false;
  if(validSnapshot(value)){periods=value.periods;lastComplete=value;cacheMode=true;$('updated').textContent=`上次完整缓存 ${stamp(value.completedAt)} · 不是本次实时结果`;}else $('updated').textContent='当前条件还没有完整成功记录';
  render();
}
function saveCache(value){try{const cache=readCache();cache[key()]=value;const entries=Object.entries(cache).sort((a,b)=>b[1].completedAt.localeCompare(a[1].completedAt)).slice(0,8);localStorage.setItem(storageKey,JSON.stringify(Object.fromEntries(entries)));}catch{/* Query remains valid if storage is unavailable. */}}
function render(){
  const rows=roomRows(periods,minimum),done=Object.keys(periods).length;
  $('filter-summary').textContent=`${cacheMode?'上次完整缓存 · ':''}${rows.length} 间教室${minimum>1?`有至少连续 ${minimum} 节空闲`:''}；按节次编号连续，可跨午休。`;
  if(!rows.length){$('results').innerHTML=`<p class="empty">${!done?'尚无可确认的空闲结果':done<12?'正在查询，未查到的节次保持未知':'当前完整结果中没有符合条件的教室'}</p>`;return;}
  const building=$('building').value?$('building').selectedOptions[0]?.textContent:'';
  const body=rows.map(room=>`<tr><th scope="row" title="${esc(room.name)}">${esc(roomLabel(room.name,building))}</th>${room.spans.map(s=>{
    const pending=Array.from({length:s.end-s.start+1},(_,i)=>s.start+i).some(n=>!periods[n]);
    const state=s.matches?'空闲':s.free?`空闲但不足连续${minimum}节`:pending?'尚未查询，状态未知':'未返回空闲';
    return `<td colspan="${s.end-s.start+1}" class="${s.matches?'free':s.free?'short':pending?'pending':''}" title="第${s.start}至${s.end}节：${state}" aria-label="第${s.start}至${s.end}节：${state}">${s.free?(s.start===s.end?s.start:`${s.start}—${s.end}`):''}</td>`;
  }).join('')}</tr>`).join('');
  $('results').innerHTML=`<div class="table-wrap"><table><colgroup><col class="room-col">${'<col>'.repeat(12)}</colgroup><thead><tr><th rowspan="2">教室</th><th colspan="4">上午</th><th colspan="4">下午</th><th colspan="4">晚上</th></tr><tr>${Array.from({length:12},(_,i)=>`<th>${i+1}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
}
function setConfig(value,selectedDate){
  config=value;$('login-section').hidden=Boolean(value.connected);$('workspace').hidden=!value.connected;
  if(!value.connected){$('status').textContent=value.message||'请先连接学校';return;}
  for(const id of ['date','building','refresh'])$(id).disabled=false;
  $('date').min=value.minDate;$('date').max=value.maxDate;$('date').value=selectedDate&&value.minDate<=selectedDate&&selectedDate<=value.maxDate?selectedDate:today();
  $('building').replaceChildren(...value.buildings.map(item=>{const option=document.createElement('option');option.value=item.value;option.textContent=item.text;return option;}));
  const favorite=localStorage.getItem('cev-building');if(value.buildings.some(b=>b.value===favorite))$('building').value=favorite;else if(value.buildings.some(b=>b.value==='11'))$('building').value='11';
  showCache();refresh();
}
async function init(selectedDate){try{setConfig(await api('/api/config'),selectedDate);}catch(e){error(e.message);$('status').textContent='连接网站失败，请重新打开页面';}}
async function refresh(){
  controller?.abort();const taskController=new AbortController();controller=taskController;const signal=taskController.signal,id=++generation;
  const selected={date:$('date').value,building:$('building').value,queryId:crypto.randomUUID()};const requestKey=key();
  error('');$('refresh').disabled=true;$('refresh').textContent='正在查全分页…';$('cancel').hidden=false;
  const fresh={},started=performance.now();let failure,completedAt;
  const report=()=>{if(id===generation)$('status').textContent=`正在获取全天 12 节 · 已等待 ${Math.round((performance.now()-started)/1000)} 秒`;};
  const ticker=setInterval(report,1000);
  const deadline=setTimeout(()=>{if(id===generation){failure=new QueryError('本次查询超过两分钟，尚未查全，请稍后重试','TIMEOUT');taskController.abort();}},120000);
  if(validSnapshot(lastComplete)){periods=lastComplete.periods;cacheMode=true;$('updated').textContent=`上次完整缓存 ${stamp(lastComplete.completedAt)} · 正在更新，不是本次实时结果`;render();}
  report();if(!cacheMode){periods={};render();}
  try{
    const result=await api('/api/day',selected,signal,105000);
    if(id!==generation||key()!==requestKey)return;
    if(failure)throw failure;
    if(signal.aborted)throw new QueryError('查询已停止，尚未获得本次完整结果','CANCELLED');
    if(result.complete!==true)throw new QueryError('全天查询不完整');
    Object.assign(fresh,result.periods);completedAt=result.completedAt;
    if(!validSnapshot({periods:fresh}))throw new QueryError('未查全全部 12 节');
    periods=fresh;cacheMode=false;const value={periods:fresh,completedAt:completedAt||new Date().toISOString(),firstCheckedAt:Object.values(fresh).map(p=>p.checkedAt).sort()[0]};lastComplete=value;saveCache(value);
    $('status').textContent=`已查全 12/12 节 · ${Math.round((performance.now()-started)/1000)} 秒`;
    $('updated').textContent=`本次完整更新 ${stamp(value.completedAt)} · 各节次为查询期间的学校返回结果`;
  }catch(e){
    if(id!==generation)return;
    if(failure)e=failure;else if(signal.aborted)e=new QueryError('查询已停止，尚未获得本次完整结果','CANCELLED');
    const count=Object.keys(fresh).length;
    $('status').textContent=`${e.code==='CANCELLED'?'已停止':'本次查询未完成'} · ${count}/12 节`;
    if(cacheMode)$('updated').textContent=`仍展示上次完整缓存 ${stamp(lastComplete.completedAt)} · 本次没有更新成功`;
    else{$('updated').textContent='仅显示本次已完成节次，其余未知';periods=fresh;}
    error(e.message);
    if(['AUTH_REQUIRED','AUTH_EXPIRED'].includes(e.code)){
      config.connected=false;$('login-section').hidden=false;
      for(const name of ['date','building','refresh'])$(name).disabled=true;
      $('login-section').scrollIntoView({block:'start',behavior:'smooth'});
    }
  }finally{
    clearInterval(ticker);clearTimeout(deadline);
    if(signal.aborted)fetch('/api/stop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({queryId:selected.queryId}),credentials:'same-origin',keepalive:true}).catch(()=>{});
    if(id===generation){$('refresh').disabled=config.connected===false;$('refresh').textContent='刷新空教室';$('cancel').hidden=true;render();}
  }
}
$('login-form').addEventListener('submit',async e=>{
  e.preventDefault();error('');$('login-button').disabled=true;$('status').textContent='正在正常登录学校 VPN 和教务系统，请稍候…';
  const credentials={account:$('account').value.trim(),vpnPassword:$('vpn-password').value,jwPassword:$('jw-password').value},remember=$('remember-account').checked;$('vpn-password').value='';$('jw-password').value='';$('saved-account').value='';$('forget-account').disabled=true;
  try{
    const value=await api('/api/connect',credentials,undefined,150000);
    if(remember){
      try{await accountBook.save(credentials);await showAccounts();accountNotice(`已在此浏览器记住学号 ${credentials.account}，可在“账号与登录”中删除。`);}
      catch{accountNotice('学校已连接，但本浏览器未能保存账号；下次需要重新填写。');}
    }else accountNotice('');
    setConfig(value);
  }catch(e){error(e.message);$('status').textContent='学校连接未完成';}
  finally{credentials.account='';credentials.vpnPassword='';credentials.jwPassword='';$('login-button').disabled=false;}
});
$('saved-account').addEventListener('change',async()=>{
  const account=$('saved-account').value,id=++bookGeneration;
  $('vpn-password').value='';$('jw-password').value='';$('forget-account').disabled=!account;
  if(!account){$('account').value='';$('remember-account').checked=false;return;}
  $('book-note').textContent='正在填入所选账号…';let value;
  try{
    value=await accountBook.load(account);if(id!==bookGeneration)return;
    $('account').value=value.account;$('vpn-password').value=value.vpnPassword;$('jw-password').value=value.jwPassword;$('remember-account').checked=true;
    $('book-note').textContent='两套密码已填入，点击“连接学校并查询今天”即可。';
  }catch(e){if(id===bookGeneration)$('book-note').textContent=e.message;}
  finally{if(value){value.vpnPassword='';value.jwPassword='';}}
});
$('account').addEventListener('input',()=>{
  bookGeneration++;
  if($('saved-account').value&&$('account').value!==$('saved-account').value){$('saved-account').value='';$('forget-account').disabled=true;$('vpn-password').value='';$('jw-password').value='';$('remember-account').checked=false;}
});
$('forget-account').addEventListener('click',async()=>{
  const account=$('saved-account').value;if(!account)return;bookGeneration++;
  try{await accountBook.forget(account);clearLoginFields();await showAccounts();$('book-note').textContent='已从此浏览器删除该账号及两套密码。';accountNotice('');}catch(e){$('book-note').textContent=e.message;}
});
$('clear-accounts').addEventListener('click',async()=>{
  bookGeneration++;
  try{await accountBook.clear();clearLoginFields();await showAccounts();$('book-note').textContent='已清空此浏览器的账号本。';accountNotice('');}catch(e){$('book-note').textContent=e.message;}
});
$('filters').addEventListener('submit',e=>{e.preventDefault();refresh();});
$('cancel').addEventListener('click',()=>controller?.abort());
for(const id of ['date','building'])$(id).addEventListener('change',()=>{controller?.abort();generation++;if(id==='building')localStorage.setItem('cev-building',$('building').value);showCache();refresh();});
document.querySelectorAll('[data-min]').forEach(button=>button.addEventListener('click',()=>{minimum=Number(button.dataset.min);document.querySelectorAll('[data-min]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));render();}));
$('reconnect').addEventListener('click',()=>{$('login-section').hidden=false;showAccounts();$('login-section').scrollIntoView({block:'start',behavior:'smooth'});});
$('disconnect').addEventListener('click',async()=>{controller?.abort();generation++;try{await api('/api/disconnect',{});localStorage.removeItem(storageKey);periods={};await init();}catch(e){error(e.message);}});
// Via can reuse an existing tab for a home-screen shortcut. Refresh stale
// results on return, without polling while the phone is in the background.
let resuming=false;
document.addEventListener('visibilitychange',async()=>{
  if(document.hidden||resuming||!config?.connected||!$('cancel').hidden||$('login-button').disabled)return;
  if(config.schoolDate===today()&&Date.now()-Date.parse(lastComplete?.completedAt||'')<60000)return;
  const selectedDate=$('date').value===config.schoolDate?undefined:$('date').value;
  resuming=true;
  if(validSnapshot(lastComplete)){cacheMode=true;$('updated').textContent=`上次完整缓存 ${stamp(lastComplete.completedAt)} · 正在重新连接，不是本次实时结果`;render();}
  $('status').textContent='正在恢复学校连接并更新课表…';
  try{await init(selectedDate);}finally{resuming=false;}
});
showAccounts();init();
