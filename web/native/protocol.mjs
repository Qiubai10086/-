// Port of tools/school_protocol.py. HTML is parsed without executing scripts.
import {Parser} from 'htmlparser2';
import {requestName} from './timing.mjs';
export const ORIGIN='https://jw.vpn.czjtu.edu.cn';
export const VPN='https://vpn.czjtu.edu.cn';
export const SCHOOL_HOSTS=new Set(['vpn.czjtu.edu.cn','jw.vpn.czjtu.edu.cn']);
export class SchoolError extends Error{constructor(message,code='INVALID_RESPONSE',diagnostic=null){super(message);this.code=code;this.diagnostic=diagnostic;}}
export function allowedUrl(value){const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||(u.port&&u.port!=='443')||!SCHOOL_HOSTS.has(u.hostname))throw new SchoolError('学校请求地址不在白名单内','BLOCKED_URL');return u;}
export function page(source){
  const out={forms:[],fields:{},ids:new Set(),login:false,buildings:[]};let form=null,active=false,option=null;
  const parser=new Parser({onopentag(tag,a){
    if(a.id)out.ids.add(a.id);
    if(tag==='form'){form={attrs:a,fields:{}};out.forms.push(form);}
    if(tag==='input'){
      if(form&&a.name)form.fields[a.name]=a.value||'';
      if(a.id||a.name)out.fields[a.id||a.name]=a.value||'';
      if(['user[login]','yhm','mm'].includes(a.name))out.login=true;
    }
    if(tag==='select')active=a.id==='lh';
    if(tag==='option'&&active)option={value:a.value||'',text:''};
  },ontext(text){if(option)option.text+=text;},onclosetag(tag){if(tag==='form')form=null;if(tag==='option'&&option){out.buildings.push(option);option=null;}if(tag==='select')active=false;}},{decodeEntities:true});
  parser.end(source);return out;
}
export function text(value,kind='课表'){
  if(value==null)return '';
  if(!['string','number'].includes(typeof value))throw new SchoolError(`学校${kind}字段格式异常，请稍后重新查询`);
  const parts=[];new Parser({ontext:s=>parts.push(s),onopentag:t=>{if(['br','p','div'].includes(t))parts.push(' ');}},{decodeEntities:true}).end(String(value));
  return parts.join('').trim().replace(/\s+/gu,' ');
}
export const flag=value=>[true,1,'1','true'].includes(value)?true:[false,0,'0','false'].includes(value)?false:null;
export const isObject=value=>Boolean(value&&typeof value==='object'&&!Array.isArray(value));
const bytes64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const bigint=bytes=>BigInt('0x'+[...bytes].map(n=>n.toString(16).padStart(2,'0')).join(''));
function powmod(base,exp,n){let out=1n;for(;exp;exp>>=1n,base=base*base%n)if(exp&1n)out=out*base%n;return out;}
export function encryptPassword(password,modulus,exponent,random=bytes=>crypto.getRandomValues(bytes)){
  const n=bigint(bytes64(modulus)),e=bigint(bytes64(exponent)),width=Math.ceil(n.toString(2).length/8),message=new TextEncoder().encode(password),count=width-message.length-3;
  if(count<8)throw new SchoolError('Password exceeds RSA input length','INVALID_REQUEST');
  const encoded=new Uint8Array(width);encoded[1]=2;
  // Rejection sampling yields uniform non-zero PKCS#1 v1.5 padding.
  const sample=new Uint8Array(1);for(let i=0;i<count;i++){do{random(sample);}while(sample[0]===0);encoded[i+2]=sample[0];}
  encoded.set(message,count+3);
  const hex=powmod(bigint(encoded),e,n).toString(16).padStart(width*2,'0');
  return btoa(String.fromCharCode(...Uint8Array.from(hex.match(/../g),s=>parseInt(s,16))));
}
export const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export const stamp=()=>new Date().toISOString();

// One shared bound, matching the website's four upstream request slots.
export function createSession(plugin,accountId,{limit=4,timings=null,scheduler=null}={}){
  let active=0,closed=false;const waiting=[];
  async function slot(fn){if(active>=limit)await new Promise(resolve=>waiting.push(resolve));else active++;try{if(closed)throw new SchoolError('学校登录已失效，请重新连接学校','AUTH_EXPIRED');return await fn();}finally{if(waiting.length)waiting.shift()();else active--;}}
  return {async request(method,url,data=null,headers={}){
    const queuedAt=performance.now();
    const kind=scheduler?.kind(method,url,data),schedule=scheduler?fn=>scheduler.run(kind,fn):slot;
    return schedule(async()=>{
      if(closed)throw new SchoolError('学校登录已失效，请重新连接学校','AUTH_EXPIRED');
      const jsQueueMs=performance.now()-queuedAt;
      let current=allowedUrl(url),verb=method,body=data==null?undefined:new URLSearchParams(data).toString(),h={...headers};
      if(body!=null)h['Content-Type']='application/x-www-form-urlencoded';
      for(let hop=0;hop<=10;hop++){
        const started=performance.now();
        let raw;try{const response=plugin.request({accountId,url:current.href,method:verb,headers:h,...(scheduler?{requestKind:kind}:{}),...(body!=null?{body}:{})});scheduler?.sent(verb,current.href);raw=await response;}catch(e){
          const failed=timings?.request(requestName(verb,current.href),e.data?.timing,hop?0:jsQueueMs,performance.now()-started);if(failed)failed.failed=true;
          throw new SchoolError(e.code==='UPSTREAM_TIMEOUT'?'学校连接超时，请稍后重试':'暂时无法连接学校，请稍后重试',e.code==='UPSTREAM_TIMEOUT'?'UPSTREAM_TIMEOUT':'UPSTREAM_NETWORK');
        }
        const measured=timings?.request(requestName(verb,current.href),raw.timing,hop?0:jsQueueMs,performance.now()-started);
        const response={status:raw.status,url:current.href,text:raw.body||'',headers:Object.fromEntries(Object.entries(raw.headers||{}).map(([k,v])=>[k.toLowerCase(),Array.isArray(v)?v.join(', '):String(v)]))};
        if(timings)response.onParse=ms=>timings.parse(measured,ms);
        if(![301,302,303,307,308].includes(response.status))return response;
        if(hop===10||!response.headers.location)throw new SchoolError('学校登录重定向异常','UPSTREAM_HTTP');
        const next=allowedUrl(new URL(response.headers.location,current).href);
        if(next.origin!==current.origin){delete h.Authorization;delete h.authorization;delete h.Origin;}
        if(response.status===303||(verb==='POST'&&[301,302].includes(response.status))){verb='GET';body=undefined;delete h['Content-Type'];}
        current=next;
      }
    });
  },expectPrimary(kind,urls){scheduler?.expect(kind,urls);},
  async begin(account,restore=true){return plugin.beginSession?(await plugin.beginSession({accountId,account,restore})).restored:false;},
  async end(){if(plugin.endSession)await plugin.endSession({accountId});},
  async discard(){if(plugin.discardSession)await plugin.discardSession({accountId});},
  async close(){closed=true;await plugin.clearAccount({accountId});}};
}
