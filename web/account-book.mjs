// Opt-in device-local credential book. No server upload or cloud sync.
const encoder = new TextEncoder(), decoder = new TextDecoder();
const prefix = 'account:';

export async function encryptCredentials(value, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const account = value.account;
  const encrypted = await crypto.subtle.encrypt({name:'AES-GCM', iv,
    additionalData:encoder.encode(`cev-login-v1|${account}`)}, key,
    encoder.encode(JSON.stringify({vpnPassword:value.vpnPassword,jwPassword:value.jwPassword})));
  return {account, iv, encrypted};
}

export async function decryptCredentials(record, key) {
  const bytes = await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,
    additionalData:encoder.encode(`cev-login-v1|${record.account}`)},key,record.encrypted);
  const value = JSON.parse(decoder.decode(bytes));
  if(typeof value.vpnPassword!=='string'||typeof value.jwPassword!=='string')throw new Error('Invalid saved credentials');
  return {account:record.account,...value};
}

export function createAccountBook() {
  if(globalThis.Capacitor?.isNativePlatform?.()){
    const book=import('./native/entry.mjs').then(module=>module.createNativeAccountBook());
    return Object.fromEntries(['profile','updateProfile','preferred','setPreferred','list','save','load','forget','clear'].map(method=>[method,async(...args)=>(await book)[method](...args)]));
  }
  let opened;
  function database(){
    if(!globalThis.indexedDB||!globalThis.crypto?.subtle)throw new Error('此浏览器不支持保存账号，仍可手动登录');
    if(!opened)opened=new Promise((resolve,reject)=>{
      const request=indexedDB.open('cev-login-book-v1',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('vault');
      request.onerror=()=>{opened=null;reject(new Error('无法打开本机账号本'));};
      request.onblocked=()=>{opened=null;reject(new Error('请关闭其他查之页面后重试'));};
      request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();opened=null;};resolve(db);};
    });
    return opened;
  }
  async function operation(mode, action){
    const db=await database();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('vault',mode),store=tx.objectStore('vault');let value;
      tx.oncomplete=()=>resolve(value);
      tx.onerror=tx.onabort=()=>reject(new Error('本机账号本未能完成操作'));
      action(store,result=>{value=result;});
    });
  }
  async function read(id){return operation('readonly',(store,done)=>{const r=store.get(id);r.onsuccess=()=>done(r.result);});}
  async function key(){
    const existing=await read('key');if(existing)return existing;
    const generated=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
    // Recheck atomically so two tabs cannot replace each other's encryption key.
    return operation('readwrite',(store,done)=>{const r=store.get('key');r.onsuccess=()=>{if(r.result)done(r.result);else{store.put(generated,'key');done(generated);}};});
  }
  return {
    async profile(account){return (await read(prefix+account))?.profile||{};},
    async updateProfile(account,value){
      await operation('readwrite',store=>{const r=store.get(prefix+account);r.onsuccess=()=>{if(r.result)store.put({...r.result,profile:{...r.result.profile,...value}},prefix+account);};});
    },
    async preferred(){return await read('preferred')||null;},
    async setPreferred(account){await operation('readwrite',store=>{if(account)store.put(account,'preferred');else store.delete('preferred');});},
    async list(){return operation('readonly',(store,done)=>{const r=store.getAllKeys();r.onsuccess=()=>done(r.result.filter(k=>typeof k==='string'&&k.startsWith(prefix)).map(k=>k.slice(prefix.length)).sort());});},
    async save(value){
      if(!value.account||!value.vpnPassword||!value.jwPassword)throw new Error('账号与两套密码不能为空');
      const record=await encryptCredentials(value,await key());
      await operation('readwrite',store=>{const r=store.get(prefix+value.account);r.onsuccess=()=>store.put({...record,profile:{...r.result?.profile,...(value.name?{name:value.name}:{}),...(value.accountRoute?{accountRoute:value.accountRoute}:{})}},prefix+value.account);});
    },
    async load(account){
      const record=await read(prefix+account);const savedKey=await read('key');
      if(!record||!savedKey)throw new Error('已保存的账号不可用，请重新填写');
      try{return await decryptCredentials(record,savedKey);}catch{throw new Error('此账号无法解密，请删除后重新保存');}
    },
    async forget(account){await operation('readwrite',store=>{store.delete(prefix+account);const r=store.get('preferred');r.onsuccess=()=>{if(r.result===account)store.delete('preferred');};});},
    async clear(){await operation('readwrite',store=>store.clear());}
  };
}

// Legacy RAM helper retained for unit fixtures; native runtime uses SecureVault.
export function createMemoryAccountBook(){
  const records=new Map();let preferred=null;
  return {
    async profile(account){return {...records.get(account)?.profile};},
    async updateProfile(account,value){const r=records.get(account);if(r)Object.assign(r.profile,value);},
    async preferred(){return preferred;},async setPreferred(account){preferred=account;},
    async list(){return [...records.keys()].sort();},
    async save(value){if(!value.account||!value.vpnPassword||!value.jwPassword)throw new Error('账号与两套密码不能为空');records.set(value.account,{credentials:{account:value.account,vpnPassword:value.vpnPassword,jwPassword:value.jwPassword},profile:{...records.get(value.account)?.profile,...(value.name?{name:value.name}:{}),...(value.accountRoute?{accountRoute:value.accountRoute}:{})}});},
    async load(account){const r=records.get(account);if(!r)throw new Error('临时账号已清除，请重新填写');return {...r.credentials};},
    async forget(account){records.delete(account);if(preferred===account)preferred=null;},
    async clear(){records.clear();preferred=null;},
  };
}
export function createMemoryStorage(){const values=new Map();return {get length(){return values.size;},key:i=>[...values.keys()][i]??null,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};}
