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
// Android uses Keystore rather than the website's browser credential book.
const index=resolve(target,'index.html');
await writeFile(index,(await readFile(index,'utf8')).replace(/<template id="privacy-copy">[\s\S]*?<\/template>/,'<template id="privacy-copy">账号密码使用本机 Android Keystore 加密保存，密钥不可导出，密文不参与备份，不云端同步。从最近一次手动输入密码并登录成功算起，七天内可自动登录；超过七天、密码错误或需要验证码时，请重新输入密码。退出可选择保留或删除账号；忘记账号会删除保存的密码。本应用直接通过学校官方 HTTPS 页面登录和查询，不经过网站服务器。</template>'));
await writeFile(index,(await readFile(index,'utf8')).replaceAll('href="/diagnostics"','href="/diagnostics.html"').replace('v15 · 8cfdced','查之 Android · 1.0.0'));
const diagnostics=resolve(target,'diagnostics.html');
const nativeDiagnostics=(await readFile(diagnostics,'utf8')).replaceAll('\r\n','\n').replace("let timer;","const api=(await import('./native/entry.mjs')).createNativeApi();\nlet timer;").replace("const response=await fetch('/api/probe',{cache:'no-store',signal:AbortSignal.timeout(45000)});\n    if(!response.ok)throw new Error();\n    const data=await response.json();","const data=await api('/api/probe');").replace('查之 / 个人网站版','查之 / 安卓版');
if(!nativeDiagnostics.includes("const data=await api('/api/probe');"))throw new Error('Android diagnostics adapter was not applied');
await writeFile(diagnostics,nativeDiagnostics);
console.log('Android frontend prepared (warm + mono; Keystore account vault).');
