// Test APK only; never accepts a real Storage or credential book to mutate.
import {createMemoryStorage} from '../web/account-book.mjs';
export function createS4Storage(){
 const storage=createMemoryStorage();
 storage.clear=()=>{while(storage.length)storage.removeItem(storage.key(0));};
 return storage;
}
export function installS4Storage(target){
 const storage=createS4Storage();
 Object.defineProperty(target,'localStorage',{configurable:true,value:storage});
 return storage;
}
