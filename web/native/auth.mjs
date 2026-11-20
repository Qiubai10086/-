// Port of tools/school_auth.py. Redirects are handled by protocol.createSession.
import {ORIGIN,VPN,page,encryptPassword,SchoolError} from './protocol.mjs';
import {parsed} from './timing.mjs';
const authPage=response=>parsed(response,()=>page(response.text));
const authError=(message,diagnostic=null,reason=null)=>Object.assign(new SchoolError(message,'AUTH_REQUIRED',diagnostic),reason?{authReason:reason}:{});
const requiresCaptcha=p=>p.forms.some(f=>Object.keys(f.fields).some(k=>/captcha|kaptcha|yzm|verify.?code/i.test(k)));
function ok(response){if(response.status<200||response.status>=400)throw new SchoolError('学校连接失败或超时，请稍后重试','UPSTREAM_NETWORK');return response;}
export function readConfiguration(response){
  ok(response);const source=response.text,p=authPage(response);
  if(requiresCaptcha(p))throw authError('学校需要验证码，请先在官方页面完成验证',null,'CAPTCHA_REQUIRED');
  const week=/var dqzc=.*?parseInt\("(\d+)"\)/.exec(source),day=/var dqxq=.*?parseInt\("(\d+)"\)/.exec(source),today=/ZXRQ=(\d{4}-\d{2}-\d{2})/.exec(source),end=/ZDRQ=(\d{4}-\d{2}-\d{2})/.exec(source);
  if(!week||!day||!today||!end){
    const u=new URL(response.url),tokens=['dqzc','dqxq','ZXRQ','ZDRQ'];
    throw authError('学校登录状态需要重新确认，未能读取查询条件',{status:response.status,host:u.hostname,path:u.pathname,formIds:p.forms.map(f=>f.attrs.id||''),loginForm:p.forms.some(f=>'yhm'in f.fields||'user[login]'in f.fields),queryForm:p.forms.some(f=>f.attrs.id==='searchForm'),flags:['验证码','其他地方','登录','权限','异常','失败','维护','会话','终端','连接','非法','禁止','超时','上限'].filter(w=>source.includes(w)),metadataTokens:Object.fromEntries(tokens.map(t=>[t,source.includes(t)]))});
  }
  const fields=p.forms.find(f=>f.attrs.id==='searchForm')?.fields;
  if(!fields||['fwzt','xnm','xqm'].some(k=>!(k in fields)))throw authError('学校登录状态需要重新确认，未能读取查询条件');
  const defaults=Object.fromEntries(['cdlb_id','cdejlb_id','qszws','jszws','cdmc','cd_id','cdjylx','sfbhkc'].map(k=>[k,'']));
  for(const k of ['fwzt','xnm','xqm'])defaults[k]=fields[k];Object.assign(defaults,{xqh_id:'1',jyfs:'0'});
  return {connected:true,schoolDate:today[1],minDate:today[1],maxDate:end[1],week:Number(week[1]),weekday:Number(day[1]),buildings:p.buildings,defaults};
}
export async function validateSession(session){
  const response=await session.request('GET',ORIGIN+'/cdjy/cdjy_cxKxcdlb.html?gnmkdm=N2155&layout=default');
  if([401,403,901].includes(response.status))throw authError('学校会话已失效');
  return readConfiguration(response);
}
export async function authenticate(session,account,vpnPassword,jwPassword,progress=()=>{},{parallelKey=false}={}){
  try{
    progress('正在连接 VPN');const url=VPN+'/users/sign_in';
    let response=ok(await session.request('GET',url));
    let form=authPage(response).forms.find(f=>'user[login]'in f.fields);
    if(!form)throw authError('学校未返回 VPN 登录表单');
    if(requiresCaptcha(authPage(response)))throw authError('学校需要验证码，请先在官方页面完成验证',null,'CAPTCHA_REQUIRED');
    let action=new URL(form.attrs.action||'',response.url);
    if(action.hostname!=='vpn.czjtu.edu.cn')throw authError('VPN 登录地址异常');
    response=ok(await session.request('POST',action.href,{...form.fields,'user[login]':account,'user[password]':vpnPassword},{Origin:VPN,Referer:url}));
    if(authPage(response).forms.some(f=>'user[login]'in f.fields))throw authError('VPN 登录未成功，请核对 VPN 账号和密码；如需验证码，请先在学校页面处理',null,requiresCaptcha(authPage(response))?'CAPTCHA_REQUIRED':'PASSWORD_INVALID');
    progress('VPN 已连接，正在连接教务系统');
    const loginPage=session.request('GET',ORIGIN+'/xtgl/login_slogin.html');
    const publicKey=parallelKey?session.request('GET',ORIGIN+'/xtgl/login_getPublicKey.html?time='+Date.now()):null;
    // allSettled observes both failures; there is no password retry here.
    let parallelResponse;
    if(publicKey){
      const [loginResult,keyResult]=await Promise.allSettled([loginPage,publicKey]);
      if(loginResult.status==='rejected')throw loginResult.reason;
      if(keyResult.status==='rejected')throw keyResult.reason;
      response=ok(loginResult.value);parallelResponse=keyResult.value;
    }else response=ok(await loginPage);
    if(new URL(response.url).hostname!=='jw.vpn.czjtu.edu.cn')throw authError('VPN 会话不可用，请重新连接');
    form=authPage(response).forms.find(f=>'yhm'in f.fields&&'mm'in f.fields);
    if(!form)throw authError('学校未返回教务登录表单');
    if(Object.keys(form.fields).some(k=>['yzm','captcha','kaptcha'].includes(k.toLowerCase())))throw authError('学校需要验证码，请先在官方页面完成验证',null,'CAPTCHA_REQUIRED');
    const keyResponse=ok(parallelResponse||await session.request('GET',ORIGIN+'/xtgl/login_getPublicKey.html?time='+Date.now()));
    let key;
    try{key=parsed(keyResponse,()=>JSON.parse(keyResponse.text));if(typeof key?.modulus!=='string'||!key.modulus||typeof key.exponent!=='string'||!key.exponent)throw Error('invalid public key');}
    catch{throw new SchoolError('学校公钥无法读取，请稍后重试','UPSTREAM_HTTP');}
    action=new URL(form.attrs.action||'',response.url);
    if(action.hostname!=='jw.vpn.czjtu.edu.cn')throw authError('教务登录地址异常');
    response=ok(await session.request('POST',action.href,{...form.fields,yhm:account,mm:encryptPassword(jwPassword,key.modulus,key.exponent)},{Origin:ORIGIN,Referer:response.url}));
    if(authPage(response).forms.some(f=>'yhm'in f.fields))throw authError('教务登录未成功，请核对教务密码（与 VPN 密码不同）',null,requiresCaptcha(authPage(response))?'CAPTCHA_REQUIRED':'PASSWORD_INVALID');
    progress('教务已连接，正在读取查询条件');
    return readConfiguration(await session.request('GET',ORIGIN+'/cdjy/cdjy_cxKxcdlb.html?gnmkdm=N2155&layout=default'));
  }catch(error){await session.close();throw error;}
}
