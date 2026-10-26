// ==UserScript==
// @name 教室易视 · 沧州交通学院
// @namespace classroom-easyview.local
// @version 0.2.3
// @description 在已登录的学校空教室页面查全分页并显示手机课表
// @match https://jw.vpn.czjtu.edu.cn/cdjy/cdjy_cxKxcdlb.html*
// @grant none
// @run-at document-idle
// ==/UserScript==

(()=>{'use strict';
class QueryError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

// The school page replaces Array#some/filter with index-first callbacks and
// Array#every with an implementation that always returns true. Keep these
// operations local so official-page globals remain untouched.
function anyValue(values, predicate) {
  for (const value of values) if (predicate(value)) return true;
  return false;
}

function filterValues(values, predicate) {
  const result = [];
  for (const value of values) if (predicate(value)) result.push(value);
  return result;
}

function allValues(values, predicate) {
  for (const value of values) if (!predicate(value)) return false;
  return true;
}

function mask(values, upper = 12) {
  const unique = [...new Set(values)];
  if (!unique.length || anyValue(unique, n => !Number.isInteger(n) || n < 1 || n > upper)) throw new QueryError('所选节次或周次无效');
  return unique.reduce((sum, n) => sum + 2 ** (n - 1), 0);
}

function dateOffset(date, days) {
  const value = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(value.getTime()) || value.toISOString().slice(0, 10) !== date) throw new QueryError('日期无效');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function schoolDay(date, config) {
  if (date < config.minDate || date > config.maxDate) throw new QueryError('日期超出学校当前允许查询的范围');
  const anchor = dateOffset(config.schoolDate, -((config.week - 1) * 7 + config.weekday - 1));
  const delta = (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${anchor}T00:00:00Z`)) / 86400000;
  if (!Number.isInteger(delta) || delta < 0) throw new QueryError('无法确定教学周，请重新打开学校查询页');
  return {week: Math.floor(delta / 7) + 1, weekday: delta % 7 + 1};
}

async function queryAll(fetchPage, conditions, {signal, pageSize = 15, maxPages = 100} = {}) {
  const rooms = [], seen = new Set();
  let totals;
  for (let page = 1; page <= maxPages; page++) {
    if(signal?.aborted) throw new DOMException('Cancelled','AbortError');
    const data = await fetchPage(conditions, page, pageSize, signal);
    const current = Number(data?.currentPage), pages = Number(data?.totalPage), total = Number(data?.totalResult);
    if (!Array.isArray(data?.items) || !allValues([current, pages, total], Number.isInteger) || current !== page || pages < 0 || total < 0 || (total > 0 && pages === 0)) throw new QueryError('学校响应格式或分页信息异常');
    if (pages > maxPages) throw new QueryError('结果页数超过安全上限，请缩小查询范围');
    if (totals && (totals[0] !== pages || totals[1] !== total)) throw new QueryError('翻页过程中结果数量发生变化，请刷新重查');
    totals = [pages, total];
    for (const row of data.items) {
      const code = String(row?.cdbh || ''), name = String(row?.cdmc || '');
      if (!code || !name || seen.has(code)) throw new QueryError('分页出现重复记录或缺少教室编号，结果不完整');
      seen.add(code);
      rooms.push({code, name, building: String(row.lh || ''), capacity: row.zws ?? null});
    }
    if (page >= pages) {
      if (rooms.length !== total || (!total && pages > 1)) throw new QueryError('实际教室数量与学校总数不符，结果不完整');
      return {rooms, pages, total, complete: true};
    }
    if (!data.items.length) throw new QueryError('中间分页为空，结果不完整');
  }
  throw new QueryError('未能取完全部分页');
}

function roomLabel(name, buildingName = '') {
  const full = String(name).trim(), prefix = String(buildingName).trim();
  if (!prefix || prefix === '全部' || !full.startsWith(prefix)) return full;
  const short = full.slice(prefix.length).replace(/^[\s\-—–_:：]+/u, '').trim();
  return short || full;
}

function roomRows(periods, minimum = 1) {
  const rooms = new Map();
  for (const [period, value] of Object.entries(periods)) {
    if (!value.complete) continue;
    for (const room of value.rooms) {
      if (!rooms.has(room.code)) rooms.set(room.code, {...room, free: new Set()});
      rooms.get(room.code).free.add(Number(period));
    }
  }
  return filterValues([...rooms.values()].map(room => {
    const spans = [];
    for (let i = 1; i <= 12;) {
      const free = room.free.has(i), start = i;
      // A matching room may also contain shorter free windows. Preserve their
      // availability separately from whether each window meets the filter.
      while (++i <= 12 && room.free.has(i) === free) {}
      spans.push({start, end: i - 1, free, matches: free && i - start >= minimum});
    }
    return {...room, spans};
  }), room => anyValue(room.spans, s => s.matches))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', {numeric: true}));
}

async function readJson(response) {
  if (/\/users\/sign_in|\/login_slogin/.test(response.url || '')) throw new QueryError('登录已失效，请重新连接学校', 'AUTH_EXPIRED');
  if (!(response.headers.get('content-type') || '').includes('json')) throw new QueryError('未收到查询数据，可能需要重新登录 VPN 或教务系统','AUTH_REQUIRED');
  let value;
  try { value = await response.json(); } catch { throw new QueryError('服务返回的数据格式异常，请重试','INVALID_RESPONSE'); }
  if (!response.ok || value?.error) throw new QueryError(typeof value?.error==='string' ? value.error : `服务请求失败（${response.status}）`,value?.code);
  return value;
}


async function requestJson(url, options={}, signal, timeout=10000) {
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

async function connectLocal(credentials,onProgress) {
  await requestJson('/api/connect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(credentials)});
  for(;;) {
    const config=await requestJson('/api/config');
    onProgress(config.connection?.message || '正在连接学校');
    if(config.connected && config.connection?.state==='ready') return config;
    if(config.connection?.state==='failed') throw new QueryError(config.connection.message,'AUTH_REQUIRED');
    await pause(undefined,900);
  }
}

async function queryLocalDay(date,building,signal,onProgress) {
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


const ROOT_ID = 'classroom-easyview';
const existing = document.getElementById(ROOT_ID);
if (existing) existing.hidden = false;
else boot().catch(error => alert(`教室易视：${error.message}`));

async function boot() {
  const preview = location.hostname === '127.0.0.1';
  if (!preview && (location.hostname !== 'jw.vpn.czjtu.edu.cn' || !location.pathname.includes('cdjy_cxKxcdlb.html'))) throw new QueryError('请先打开学校的空教室查询页面');
  let config = preview ? await requestJson('/api/config') : readSchoolConfig();
  const schoolToday = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  if(config.connected !== false && config.schoolDate !== schoolToday()) {
    if(preview) config={...config,connected:false,connection:{state:'expired',message:'日期已变化，请重新连接学校'}};
    else throw new QueryError('学校页面日期已经变化，请重新载入学校页面');
  }
  const previousViewport = document.querySelector('meta[name="viewport"]');
  const previousViewportContent = previousViewport?.content;
  let createdViewport;
  if (!preview) {
    const meta = previousViewport || document.createElement('meta');
    meta.name = 'viewport'; meta.content = 'width=device-width,initial-scale=1';
    if (!previousViewport) { document.head.append(meta); createdViewport = meta; }
  }
  const host = document.createElement('div'); host.id = ROOT_ID;
  Object.assign(host.style, {position:'fixed', inset:'0', zIndex:'2147483646', background:'#fff', overflow:'auto'});
  document.body.append(host);
  const root = host.attachShadow({mode:'open'});
  root.innerHTML = `<style>${styles()}</style><main>
    <header><h1>教室易视</h1><div>${preview?'<button class="link" id="connect-toggle" type="button">连接学校</button> ':''}<button class="link" id="official">官方页面</button></div></header>
    ${preview ? '<p class="preview">电脑本地实测版 · 登录状态仅保存在当前进程</p>' : ''}
    ${preview ? `<section id="connection" class="connection"><h2>连接学校</h2><form id="connect-form" autocomplete="off"><label>学校账号<input id="account" type="text" autocomplete="off" required></label><label>VPN 密码<input id="vpn-password" type="password" autocomplete="new-password" required></label><label>教务密码<input id="jw-password" type="password" autocomplete="new-password" required></label><button id="connect-submit" class="primary" type="submit">连接并验证</button><p id="connect-status" role="status">登录信息仅用于本机连接学校，不会保存。</p></form></section>`:''}
    <form id="filters"><div class="fields"><label>日期<input id="date" type="date" required></label><label>教学楼<select id="building" aria-label="教学楼"></select></label></div>
    <button id="refresh" type="submit" class="primary">刷新空教室</button></form>
    <div class="status" role="status" aria-live="polite"><strong id="status">尚未查询</strong><p id="updated">还没有成功更新记录</p></div>
    <div class="segments" aria-label="连续空闲筛选"><button data-min="1" class="active" aria-pressed="true">全部</button><button data-min="2" aria-pressed="false">至少连续2节</button><button data-min="4" aria-pressed="false">至少连续4节</button></div>
    <p id="filter-summary" class="filter-summary" role="status"></p>
    <section aria-labelledby="table-title"><h2 id="table-title">今日空闲课表</h2><div id="results"></div></section>
    <div class="legend"><span><i class="free"></i><span id="free-legend">空闲</span></span><span id="short-legend" hidden><i class="short-free"></i>空闲但不足所选节数</span><span><i></i>未返回空闲</span></div>
    <p class="note">查询结果来自学校教务系统；现场情况可能变化。</p>
    <p class="note">灰格不代表已占用；查询未完成时，未查询节次为未知。连续节次不等于连续小时。</p>
    <p id="error" class="error" role="alert" hidden></p>
  </main>`;
  const $ = id => root.getElementById(id);
  function applyConfig(value) {
    config=value;
    const ready=config.connected!==false;
    if(preview) $('connection').hidden=ready;
    $('date').disabled=!ready; $('building').disabled=!ready; $('refresh').disabled=!ready;
    if(!ready) { $('status').textContent=config.connection?.message || '尚未连接学校'; return; }
    $('date').min=config.minDate; $('date').max=config.maxDate; $('date').value=config.schoolDate;
    $('building').replaceChildren();
    for(const b of config.buildings){const option=document.createElement('option');option.value=b.value;option.textContent=b.text;$('building').append(option);}
    $('building').value=anyValue(config.buildings,b=>b.value==='11')?'11':config.buildings[0].value;
  }
  applyConfig(config);
  let periods = {}, minimum = 1, controller, generation = 0, lastSuccess = null, lastKey = '';
  const esc = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const currentKey = () => `${$('date').value}|${$('building').value}`;
  if(preview) {
    $('connect-toggle').addEventListener('click',()=>{$('connection').hidden=!$('connection').hidden;});
    $('connect-form').addEventListener('submit',async event=>{
      event.preventDefault(); invalidate(); $('refresh').disabled=true; $('connect-submit').disabled=true;
      const credentials={account:$('account').value,vpnPassword:$('vpn-password').value,jwPassword:$('jw-password').value};
      $('vpn-password').value=''; $('jw-password').value='';
      try {
        const next=await connectLocal(credentials,message=>{$('connect-status').textContent=message;});
        applyConfig(next); render(); $('status').textContent='已连接学校，请刷新空教室';
      } catch(error) {$('connect-status').textContent=error.message;$('status').textContent='连接失败';}
      finally {credentials.account='';credentials.vpnPassword='';credentials.jwPassword='';$('connect-submit').disabled=false;}
    });
  }
  const time = value => new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(new Date(value));
  function render() {
    const rows = roomRows(periods, minimum), count = Object.keys(periods).length;
    const matches = rows.reduce((sum, room) => sum + filterValues(room.spans,s => s.matches).length, 0);
    $('filter-summary').textContent = `按节次编号连续计算，可跨午休。${count ? `${minimum > 1 ? '绿色仅标出达标时段；' : ''}${count < 12 ? '已完成节次中：' : ''}${rows.length}间教室，${matches}段${minimum > 1 ? '达标' : '空闲'}时段。` : ''}`;
    $('free-legend').textContent = minimum > 1 ? `空闲且至少连续${minimum}节` : '空闲';
    $('short-legend').hidden = minimum === 1;
    $('table-title').textContent = !$('date').value || $('date').value === schoolToday() ? '今日空闲课表' : `${$('date').value} 空闲课表`;
    if (!count) { $('results').innerHTML = '<div class="empty">选择日期和教学楼，刷新后查看空闲节次。</div>'; return; }
    if (!rows.length) { $('results').innerHTML = `<div class="empty">${count === 12 ? '没有符合当前筛选条件的空教室。' : '查询尚未完成，已完成的节次中暂无匹配结果。'}</div>`; return; }
    const body = rows.map(room => {
      const buildingName = $('building').value ? $('building').selectedOptions[0]?.textContent : '';
      const short = roomLabel(room.name, buildingName);
      const cells = room.spans.map(s => {
        const pending = anyValue(Array.from({length:s.end-s.start+1},(_,i)=>s.start+i),n=>!periods[n]);
        const label = s.free ? (s.start === s.end ? s.start : `${s.start}—${s.end}`) : '';
        const state = s.matches ? '空闲' : s.free ? `空闲，但不足连续${minimum}节` : pending ? '包含未查询节次，状态未知' : '未返回空闲';
        return `<td colspan="${s.end-s.start+1}" class="${s.matches?'available':s.free?'short-free':pending?'pending':''}" aria-label="第${s.start}至${s.end}节：${state}" title="第${s.start}至${s.end}节：${state}">${label}</td>`;
      }).join('');
      return `<tr><th scope="row" title="${esc(room.name)}" aria-label="${esc(room.name)}">${esc(short)}</th>${cells}</tr>`;
    }).join('');
    $('results').innerHTML = `<div class="table-wrap"><table><colgroup><col class="room-col">${'<col>'.repeat(12)}</colgroup><thead><tr><th rowspan="2" scope="col">教室</th><th colspan="4">上午（1-4）</th><th colspan="4">下午（5-8）</th><th colspan="4">晚上（9-12）</th></tr><tr>${Array.from({length:12},(_,i)=>`<th scope="col">${i+1}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
  }
  function invalidate() {
    controller?.abort(); generation++; periods = {}; lastSuccess = null; lastKey = '';
    $('status').textContent = '条件已变化，请刷新'; $('updated').textContent = '当前条件还没有成功更新记录';
    $('refresh').disabled = false; $('refresh').textContent = '刷新空教室'; $('error').hidden = true; render();
  }
  $('date').addEventListener('change',invalidate); $('building').addEventListener('change',invalidate);
  root.querySelectorAll('[data-min]').forEach(button=>button.addEventListener('click',()=>{
    minimum = Number(button.dataset.min);
    root.querySelectorAll('[data-min]').forEach(b=>{ b.classList.toggle('active',b===button); b.setAttribute('aria-pressed',String(b===button)); }); render();
  }));
  $('official').addEventListener('click',()=>{controller?.abort(); generation++; if(preview) window.open('https://jw.vpn.czjtu.edu.cn/cdjy/cdjy_cxKxcdlb.html?gnmkdm=N2155&layout=default','_blank','noopener'); else {host.remove(); if(createdViewport) createdViewport.remove(); else if(previousViewport) previousViewport.content=previousViewportContent;} });
  $('filters').addEventListener('submit',event=>{event.preventDefault(); refresh();});
  async function refresh() {
    controller?.abort(); controller = new AbortController(); const signal = controller.signal, id = ++generation;
    const key = currentKey(); periods = {}; $('error').hidden = true; $('refresh').disabled = true; $('refresh').textContent = '正在查全分页…';
    $('status').textContent = '正在查询 0/12 节'; $('updated').textContent = lastSuccess && lastKey === key ? `上次完整成功 ${time(lastSuccess)} · 本次查询中` : '本次查询尚未完成'; render();
    try {
      if(config.schoolDate !== schoolToday()) throw new QueryError(preview?'日期已变化，请重新连接学校':'日期已变化，请重新载入学校页面',preview?'AUTH_REQUIRED':'STALE_DATE');
      const day = schoolDay($('date').value, config);
      let completedAt;
      if(preview) {
        const final=await queryLocalDay($('date').value,$('building').value,signal,state=>{
          if(id!==generation)return;
          periods=state.periods || {}; const done=Object.keys(periods).length, p=state.progress;
          $('status').textContent=state.status==='queued'?'正在结束上一次请求，请稍候':`正在查询 ${done}/12 节 · 第${p.period}节，第${p.page}${p.pages?'/'+p.pages:''}页（${state.elapsed}秒）`;
          render();
        });
        if(Object.keys(final.periods).length!==12)throw new QueryError('返回结果未覆盖全部节次');
        completedAt=final.completedAt;
      } else {
        for(let period=1;period<=12;period++) {
          if(signal.aborted)throw new DOMException('Cancelled','AbortError');
          const conditions={...config.defaults,lh:$('building').value,zcd:String(mask([day.week],20)),xqj:String(day.weekday),jcd:String(mask([period]))};
          const result=await queryAll(schoolFetch,conditions,{signal});
          if(id!==generation)return;
          periods[period]=result;$('status').textContent=`正在查询 ${period}/12 节`;render();
        }
      }
      if(id!==generation)return;
      lastSuccess = completedAt || new Date().toISOString(); lastKey = key;
      $('status').textContent = '已查全 12/12 节'; $('updated').textContent = `最后成功更新 ${time(lastSuccess)}`;
    } catch(error) {
      if(id!==generation || signal.aborted) return;
      const count = Object.keys(periods).length;
      $('status').textContent = count ? `数据不完整 · 已完成 ${count}/12 节` : '查询失败';
      $('updated').textContent = lastSuccess && lastKey === key ? `上次完整成功 ${time(lastSuccess)} · 本次失败，当前表格仅含本次已完成节次` : '本次没有完整成功更新';
      $('error').textContent = error.name === 'TimeoutError' ? '学校查询超时，请稍后重试。' : error.message; $('error').hidden = false;
      if(preview && ['AUTH_EXPIRED','AUTH_REQUIRED'].includes(error.code)) $('connection').hidden=false;
    } finally { if(id===generation){$('refresh').disabled=false;$('refresh').textContent='刷新空教室';render();} }
  }
  async function schoolFetch(conditions,page,size,signal) {
    const body = new URLSearchParams({...conditions,_search:'false',nd:String(Date.now()),'queryModel.showCount':String(size),'queryModel.currentPage':String(page),'queryModel.sortName':'cdbh','queryModel.sortOrder':'asc',time:'1'});
    return requestJson('/cdjy/cdjy_cxKxcdlb.html?doType=query&gnmkdm=N2155',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8','X-Requested-With':'XMLHttpRequest'},body},signal,30000);
  }
  render();
}

function readSchoolConfig() {
  if (!document.getElementById('searchForm')) throw new QueryError('请先登录并打开空教室查询页');
  const scripts = filterValues(Array.from(document.scripts),s=>!s.src).map(s=>s.textContent).join('\n');
  const current = scripts.match(/ZXRQ=(\d{4}-\d{2}-\d{2})/), max = scripts.match(/ZDRQ=(\d{4}-\d{2}-\d{2})/);
  const week = scripts.match(/var dqzc=.*?parseInt\("(\d+)"\)/), weekday = scripts.match(/var dqxq=.*?parseInt\("(\d+)"\)/);
  if(!current||!max||!week||!weekday) throw new QueryError('学校日期信息格式发生变化，请重新载入官方页面');
  const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  if(today!==current[1]) throw new QueryError('学校页面日期不是今天，请先刷新官方页面再运行工具');
  const value = id => document.getElementById(id)?.value || '';
  const ids = ['fwzt','xnm','xqm','xqh_id'];
  const defaults = Object.fromEntries(ids.map(id=>[id,value(id)])); defaults.jyfs='0';
  // No invisible capacity/category/name filters are inherited from the old form.
  for(const id of ['cdlb_id','cdejlb_id','qszws','jszws','cdmc','cd_id','cdjylx','sfbhkc']) defaults[id]='';
  // Personal display names, account IDs and hidden login fields are never read.
  return {schoolDate:current[1],minDate:current[1],maxDate:max[1],week:Number(week[1]),weekday:Number(weekday[1]),defaults,
    buildings:Array.from(document.querySelector('#lh').options).map(o=>({value:o.value,text:o.textContent}))};
}

function styles(){return `
:host{--ink:#183c33;--accent:#185849;--mint:#e5f2ea;--muted:#87918c;--line:#dce2df;color:#1b2923;font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif}*{box-sizing:border-box}main{width:100%;max-width:850px;margin:auto;padding:28px 20px 48px;background:#fff}[hidden]{display:none!important}.connection{border:1px solid #dce2df;border-radius:5px;padding:16px;margin-bottom:20px;background:#f7f9f8}.connection h2{margin:0 0 12px}.connection label{margin-bottom:12px}.connection p{font-size:12px;color:#59655f}.link+.link{margin-left:12px}header{display:flex;align-items:center;justify-content:space-between;margin-bottom:27px}h1{font-size:28px;letter-spacing:.5px;line-height:1.2;margin:0;color:var(--ink);font-weight:750}h2{font-size:21px;line-height:1.4;margin:23px 0 13px;color:var(--ink)}button,input,select{font:inherit;line-height:1.4}button{cursor:pointer;border:1px solid var(--line);border-radius:5px;background:#f8faf9;color:#1b2923;padding:10px 14px}button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #9cc6b8;outline-offset:3px}.link{border:0;background:transparent;color:var(--accent);padding:4px 0;font-weight:600;font-size:13px}.fields{display:grid;grid-template-columns:1fr 1fr;gap:16px}label{display:flex;min-width:0;flex-direction:column;gap:7px;font-size:13px;font-weight:600}input,select{width:100%;min-width:0;height:38px;border:1px solid #d2dbd6;border-radius:5px;padding:7px 10px;background:#fff;color:#1b2923;font-size:15px;font-weight:400}input[type=date]{appearance:none;-webkit-appearance:none}.primary{display:block;width:100%;margin:18px 0 12px;background:var(--accent);border-color:var(--accent);color:white;font-size:16px;font-weight:600;height:42px;padding:8px 10px}button:disabled{opacity:.65;cursor:wait}.status{margin:0 0 20px}.status strong{font-size:16px}.status p{margin:3px 0 0;color:var(--muted);font-size:13px}.segments{display:flex;gap:8px;flex-wrap:wrap}.segments button{font-size:14px;padding:8px 12px;min-height:38px}.segments .active{background:var(--accent);border-color:var(--accent);color:#fff}.table-wrap{overflow:auto;border:1px solid var(--line);border-radius:4px}table{border-collapse:collapse;width:100%;min-width:320px;table-layout:fixed;font-size:12px}.room-col{width:56px}th,td{height:34px;text-align:center;border-right:1px solid white;border-bottom:1px solid var(--line);overflow:hidden;white-space:nowrap}thead th{background:#f5f7f6;font-weight:500;height:28px;font-size:11px}thead tr:first-child th{height:34px;border-right:1px solid var(--line)}tbody th{background:#fff;font-weight:500;font-size:13px;border-right:1px solid var(--line);white-space:normal;overflow-wrap:anywhere;padding:5px 3px}td{background:#f0f2f1;font-size:12px}td.available{background:var(--mint);color:#1b392e}td.short-free{background:#fff;color:#707973;box-shadow:inset 0 0 0 1px #d8dfda}td.pending{background:repeating-linear-gradient(135deg,#f7f8f7,#f7f8f7 4px,#ebefed 4px,#ebefed 5px)}tbody tr:last-child>*{border-bottom:0}.filter-summary{font-size:12px;color:#59655f;margin:10px 0 0;line-height:1.7}.legend{display:flex;flex-wrap:wrap;column-gap:18px;row-gap:8px;margin:18px 0 28px;color:#59655f;font-size:13px}.legend span{display:flex;gap:8px;align-items:center}.legend i{width:17px;height:17px;border-radius:3px;background:#f0f2f1}.legend i.free{background:var(--mint)}.legend i.short-free{background:#fff;border:1px solid #d8dfda}.note{font-size:11px;color:#7b8580;margin:8px 0;line-height:1.7}.preview{font-size:11px;color:#7b8580;margin:-14px 0 16px}.empty{padding:32px 16px;background:#f7f9f8;color:#718078;font-size:13px;text-align:center;border-radius:4px}.error{padding:12px;border:1px solid #ead6b5;border-radius:5px;background:#fff8ed;color:#805919;font-size:13px}.error[hidden]{display:none}@media(min-width:650px){main{padding:40px 32px}h1{font-size:32px}.fields{max-width:600px}.primary{max-width:600px}th,td{height:45px;font-size:14px}thead th{font-size:13px}.room-col{width:85px}tbody th{font-size:15px}}@media(max-width:365px){main{padding-inline:12px}.fields{gap:10px}.room-col{width:50px}table{min-width:304px}}
`;}

})();
