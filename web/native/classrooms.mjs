// Port of tools/classroom_client.py; no partial results are reported as complete.
import {ORIGIN,SchoolError,isObject,sleep} from './protocol.mjs';
import {parsed} from './timing.mjs';
export const QUERY_URL=ORIGIN+'/cdjy/cdjy_cxKxcdlb.html?doType=query&gnmkdm=N2155';
export function mask(numbers,upper){const values=new Set(numbers);if(!values.size||[...values].some(n=>!Number.isInteger(n)||n<1||n>upper))throw new Error('Selection is empty or outside the supported range');return [...values].reduce((sum,n)=>sum+2**(n-1),0);}
export async function fetchAll(session,conditions,{pageSize=15,maxPages=100,cancelled=()=>false,onPage=()=>{},pause=sleep}={}){
  const rooms=[],seen=new Set();let expected=null;
  for(let current=1;current<=maxPages;current++){
    if(cancelled())throw new SchoolError('查询已取消','CANCELLED');onPage(current,expected?.[0]??null);
    const r=await session.request('POST',QUERY_URL,{...conditions,_search:'false',nd:String(Date.now()),'queryModel.showCount':String(pageSize),'queryModel.currentPage':String(current),'queryModel.sortName':'cdbh','queryModel.sortOrder':'asc',time:'1'},{Referer:ORIGIN+'/cdjy/cdjy_cxKxcdlb.html?gnmkdm=N2155&layout=default','X-Requested-With':'XMLHttpRequest'});
    if(cancelled())throw new SchoolError('查询已取消','CANCELLED');
    if([401,403,901].includes(r.status)||r.url.includes('/users/sign_in')||r.url.includes('/login_'))throw new SchoolError('学校登录已失效，请点击“连接学校”重新连接','AUTH_EXPIRED');
    if(r.status!==200)throw new SchoolError(`学校服务返回错误（${r.status}），请稍后重试`,'UPSTREAM_HTTP');
    if(!r.headers['content-type']?.toLowerCase().includes('json'))throw new SchoolError('学校未返回查询数据，请重新连接学校后重试','AUTH_REQUIRED');
    let data;try{data=parsed(r,()=>JSON.parse(r.text));}catch{throw new SchoolError('School response schema changed');}
    const rows=data?.items,keys=['currentPage','totalPage','totalResult'];
    if(!isObject(data)||keys.some(k=>data[k]==null||!Number.isInteger(Number(data[k]))))throw new SchoolError('School response schema changed');
    const [page,pages,total]=keys.map(k=>Number(data[k]));
    if(!Array.isArray(rows)||page!==current||pages<0||total<0||(total>0&&pages===0))throw new SchoolError('Invalid pagination metadata');
    if(!expected){expected=[pages,total];if(pages>maxPages)throw new SchoolError('School result exceeds the explicit page limit');}
    else if(expected[0]!==pages||expected[1]!==total)throw new SchoolError('Result totals changed during pagination; refresh required');
    for(const row of rows){
      if(!isObject(row))throw new SchoolError('Invalid classroom row');
      const code=String(row.cdbh||''),name=String(row.cdmc||'');
      if(!code||!name||seen.has(code))throw new SchoolError('Missing identity or duplicate classroom across pages');
      seen.add(code);rooms.push({code,name,building:String(row.lh||''),campus:String(row.xqmc||''),capacity:row.zws??null});
    }
    if(current>=pages){if(rooms.length!==total||(total===0&&![0,1].includes(pages)))throw new SchoolError('Incomplete result: unique classroom count differs from total');return {rooms,pages,total,complete:true};}
    if(!rows.length)throw new SchoolError('An intermediate page is empty');await pause(200);
  }
  throw new SchoolError('Page limit reached without completing the query');
}
