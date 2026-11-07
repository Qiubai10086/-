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
// A1 has no device vault. Do not advertise persistent encrypted credentials.
const index=resolve(target,'index.html');
await writeFile(index,(await readFile(index,'utf8')).replace('记住账号，下次自动登录','临时记住账号，仅本次使用').replace('仅加密保存在这台设备上','仅保留在内存，关闭应用后需重新登录').replace(/<template id="privacy-copy">[\s\S]*?<\/template>/,'<template id="privacy-copy">安卓 A1 仅在内存中保留账号、密码和学校登录状态，关闭应用后清除；不写入浏览器账号本，不云端同步。本应用直接通过学校官方 HTTPS 页面登录和查询，不经过网站服务器。</template>'));
await writeFile(index,(await readFile(index,'utf8')).replaceAll('href="/diagnostics"','href="/diagnostics.html"').replace('v15 · 8cfdced','Android A1 · 0.1.0'));
const diagnostics=resolve(target,'diagnostics.html');
const nativeDiagnostics=(await readFile(diagnostics,'utf8')).replaceAll('\r\n','\n').replace("let timer;","const api=(await import('./native/entry.mjs')).createNativeApi();\nlet timer;").replace("const response=await fetch('/api/probe',{cache:'no-store',signal:AbortSignal.timeout(45000)});\n    if(!response.ok)throw new Error();\n    const data=await response.json();","const data=await api('/api/probe');").replace('查之 / 个人网站版','查之 / 安卓版');
if(!nativeDiagnostics.includes("const data=await api('/api/probe');"))throw new Error('Android diagnostics adapter was not applied');
await writeFile(diagnostics,nativeDiagnostics);
console.log('Android frontend prepared (warm + mono; RAM-only accounts).');
