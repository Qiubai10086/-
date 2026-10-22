import test from 'node:test';
import assert from 'node:assert/strict';
import {encryptCredentials,decryptCredentials} from '../web/account-book.mjs';

test('account book encrypts both passwords, uses distinct IVs and authenticates the account',async()=>{
  const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const credentials={account:'test-20260001',vpnPassword:'synthetic-vpn-password',jwPassword:'synthetic-school-password'};
  const record=await encryptCredentials(credentials,key),again=await encryptCredentials(credentials,key);
  assert.deepEqual(await decryptCredentials(record,key),credentials);
  assert.notDeepEqual(record.iv,again.iv);
  assert.notDeepEqual(record.encrypted,again.encrypted);
  assert.equal(Object.hasOwn(record,'vpnPassword'),false);
  assert.equal(Object.hasOwn(record,'jwPassword'),false);
  assert.equal(new TextDecoder().decode(record.encrypted).includes(credentials.vpnPassword),false);
  assert.equal(key.extractable,false);
  await assert.rejects(()=>decryptCredentials({...record,account:'another-account'},key));
  const corrupted=record.encrypted.slice(0);new Uint8Array(corrupted)[0]^=1;
  await assert.rejects(()=>decryptCredentials({...record,encrypted:corrupted},key));
  const other=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  await assert.rejects(()=>decryptCredentials(record,other));
});
