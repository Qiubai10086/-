import {mkdir,copyFile,readdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build} from 'esbuild';

// Package only the actual frontend. No vendor Python, previews, logs or state.
const source=resolve('web'),target=resolve('.local/tmp/android-web');
await mkdir(target,{recursive:true});
for(const entry of await readdir(source,{withFileTypes:true})){
  if(entry.isFile()&&/\.(mjs|js|css|html|svg|webmanifest)$/.test(entry.name))await copyFile(resolve(source,entry.name),resolve(target,entry.name));
}
await mkdir(resolve(target,'fonts'),{recursive:true});
for(const name of await readdir(resolve(source,'fonts')))if(/\.woff2$/.test(name))await copyFile(resolve(source,'fonts',name),resolve(target,'fonts',name));
await copyFile(resolve(source,'fonts/OFL.txt'),resolve(target,'fonts/OFL.txt'));
await build({entryPoints:['web/native/entry.mjs'],outfile:resolve(target,'native/entry.mjs'),bundle:true,format:'esm',target:'chrome100',legalComments:'eof'});
if(process.env.CHAZHI_S4_TEST_TOOLS==='1'){
 await build({entryPoints:['scripts/android-s4-test-tools.mjs'],outfile:resolve(target,'s4-test-tools.mjs'),bundle:true,format:'esm',target:'chrome100'});
 const path=resolve(target,'app.mjs'),source=await readFile(path,'utf8');
 await writeFile(path,"import {s4Native,s4Book,s4Start} from './s4-test-tools.mjs';\n"+source.replace("import('./native/entry.mjs');","import('./native/entry.mjs').then(s4Native);").replace('const accountBook=createAccountBook();','const accountBook=globalThis.__s4Fixture?s4Book:createAccountBook();').replace(/^start\(\);$/m,'s4Start({api:nativeApi});\nstart();'));
}else{
 // An earlier test build must not leave an entry in a subsequent final package.
 const {rm}=await import('node:fs/promises');await rm(resolve(target,'s4-test-tools.mjs'),{force:true});
}
// Android uses Keystore rather than the website's browser credential book.
const index=resolve(target,'index.html');
await writeFile(index,(await readFile(index,'utf8')).replace(/<template id="privacy-copy">[\s\S]*?<\/template>/,'<template id="privacy-copy">账号密码使用本机 Android Keystore 加密保存，密钥不可导出，密文不参与备份，不云端同步。从最近一次手动输入密码并登录成功算起，七天内可自动登录；超过七天、密码错误或需要验证码时，请重新输入密码。退出可选择保留或删除账号；忘记账号会删除保存的密码。本应用直接通过学校官方 HTTPS 页面登录和查询，不经过网站服务器。</template>'));
await writeFile(index,(await readFile(index,'utf8')).replace('v15 · 8cfdced','查之 Android · 1.0.2'));
console.log('Android frontend prepared (warm + mono; Keystore account vault).');
