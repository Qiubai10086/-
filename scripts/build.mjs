import fs from 'node:fs';
import {roomLabel} from '../src/core.mjs';
fs.mkdirSync('dist',{recursive:true});
const core = fs.readFileSync('src/core.mjs','utf8').replace(/^export /gm,'');
const local=fs.readFileSync('src/local-client.mjs','utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
const app = fs.readFileSync('src/app.mjs','utf8').replace(/^import .*;\r?\n/gm,'');
const meta = `// ==UserScript==
// @name 教室易视 · 沧州交通学院
// @namespace classroom-easyview.local
// @version 0.2.3
// @description 在已登录的学校空教室页面查全分页并显示手机课表
// @match https://jw.vpn.czjtu.edu.cn/cdjy/cdjy_cxKxcdlb.html*
// @grant none
// @run-at document-idle
// ==/UserScript==
`;
const output=`${meta}\n(()=>{'use strict';\n${core}\n${local}\n${app}\n})();\n`;
fs.writeFileSync('dist/classroom-easyview.user.js',output);
fs.writeFileSync('dist/bookmarklet.txt','javascript:'+encodeURIComponent(`(()=>{${core}\n${local}\n${app}})();`));
const patch = fs.readFileSync('src/room-label-patch.mjs','utf8').replace(/^import .*;\r?\n/gm,'');
const patchMeta = meta.replace('// @name 教室易视 · 沧州交通学院','// @name Classroom EasyView - Room Labels').replace('// @namespace classroom-easyview.local','// @namespace classroom-easyview.room-labels');
fs.writeFileSync('dist/room-label-fix.user.js',`${patchMeta}\n(()=>{${roomLabel.toString()}\n${patch}})();\n`);
console.log('Built self-contained userscript and bookmarklet; no external runtime dependencies.');
