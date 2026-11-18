import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createMemoryStorage} from '../web/account-book.mjs';
import {createRoomFavorites} from '../web/native/room-favorites.mjs';
import {installS4Storage} from '../scripts/android-s4-storage.mjs';
const digest=s=>createHash('sha256').update(JSON.stringify(Array.from({length:s.length},(_,i)=>s.key(i)).sort().map(k=>[k,s.getItem(k)]))).digest('hex');
test('actual fixture storage install, editing and clear preserve real preferences, caches and favorites hashes',()=>{
 const real=createMemoryStorage();real.setItem('cev-appearance-v1',JSON.stringify({appearance:'light',style:'mono'}));real.setItem('cev-results-v1:active',JSON.stringify({account:'fictional-existing',connected:true}));real.setItem('cev-complete-v1:fictional-existing','{"cached":true}');createRoomFavorites(real).save('fictional-existing',[{code:'old-fictional',name:'原有示例A1203'}]);
 const before=digest(real),target={localStorage:real};const fixture=installS4Storage(target);assert.notEqual(fixture,real);assert.equal(target.localStorage.length,0);
 target.localStorage.setItem('cev-appearance-v1','{"appearance":"dark"}');target.localStorage.setItem('cev-complete-v1:fictional-existing','{}');createRoomFavorites(target.localStorage).save('fictional-existing',[{code:'new-fictional',name:'隔离示例C1204'}]);
 assert.equal(digest(real),before);fixture.clear();assert.equal(fixture.length,0);assert.equal(digest(real),before);Object.defineProperty(target,'localStorage',{configurable:true,value:real});assert.equal(digest(target.localStorage),before);
});
test('fixture frontend bypasses the real native api, vault and background refresh; clear has no real-storage fallback',async()=>{
 const source=await readFile('scripts/android-s4-test-tools.mjs','utf8');assert.ok(source.includes('fixture?installS4Storage(window)'));assert.ok(source.includes('createNativeAccountBook:()=>s4Book'));assert.ok(source.includes('backgroundRefresh:{read:async()=>({}),configure:async()=>{}}'));assert.ok(source.includes('fixtureClear()'));assert.ok(!source.includes('localStorage.clear('));assert.ok(!source.includes('module.createNativeApi('));
});
test('receiver and notification tap routing stay behind the test compilation constant',async()=>{
 const center=await readFile('android/app/src/main/java/io/github/qiubai10086/chazhi/ReminderCenter.kt','utf8'),context=await readFile('tests/android-s4/S4FixtureContext.kt','utf8'),files=await readFile('android/app/src/main/java/io/github/qiubai10086/chazhi/ReminderFiles.kt','utf8');assert.ok(center.includes('if(BuildConfig.S4_TEST_TOOLS)'));assert.match(center,/ReminderCenter\.deliver\(ReminderCenter\.intentContext\(context,\s*intent\)/);assert.ok(context.includes('override fun getNoBackupFilesDir():File=storage.noBackup'));assert.ok(files.includes('File(context.noBackupFilesDir,"reminders")'));
});
