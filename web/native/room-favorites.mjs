// Non-secret per-account room preferences. The website's original global list is untouched.
export function createRoomFavorites(storage){
 const key=account=>'cev-room-favorites-v2:'+encodeURIComponent(account),owner='cev-room-favorites-v2:legacy-owner';
 const read=name=>{try{return JSON.parse(storage.getItem(name)||'null');}catch{return null;}};
 const valid=value=>Array.isArray(value)?value.filter(r=>r&&typeof r.code==='string'&&typeof r.name==='string').slice(0,8):[];
 return {
  read(account){let value=read(key(account));if(value===null&&!storage.getItem(owner)){
   const legacy=read('cev-favorite-rooms-v1');if(Array.isArray(legacy)){value=legacy.filter(x=>typeof x==='string').slice(0,8).map(code=>({code,name:code}));this.save(account,value);}storage.setItem(owner,account);
  }return valid(value);},
  save(account,rooms){if(!account)throw Error('尚未连接账号');const result=valid(rooms);if(rooms.length>8)throw Error('最多收藏 8 间教室');storage.setItem(key(account),JSON.stringify(result));return result;},
  forget(account){storage.removeItem(key(account));},
 };
}
