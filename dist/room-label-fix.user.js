// ==UserScript==
// @name Classroom EasyView - Room Labels
// @namespace classroom-easyview.room-labels
// @version 0.2.3
// @description 在已登录的学校空教室页面查全分页并显示手机课表
// @match https://jw.vpn.czjtu.edu.cn/cdjy/cdjy_cxKxcdlb.html*
// @grant none
// @run-at document-idle
// ==/UserScript==

(()=>{function roomLabel(name, buildingName = '') {
  const full = String(name).trim(), prefix = String(buildingName).trim();
  if (!prefix || prefix === '全部' || !full.startsWith(prefix)) return full;
  const short = full.slice(prefix.length).replace(/^[\s\-—–_:：]+/u, '').trim();
  return short || full;
}

// Compatibility update for an already installed 0.2.1 userscript.
// Reuse full school names from the original row title, never from a guess.
const bound = new WeakSet();
function bindRoomLabels() {
  const root = document.getElementById('classroom-easyview')?.shadowRoot;
  if (!root || bound.has(root)) return;
  bound.add(root);
  const update = () => {
    const select = root.getElementById('building');
    const building = select?.value ? select.selectedOptions[0]?.textContent : '';
    for (const cell of root.querySelectorAll('tbody th[scope="row"]')) {
      const full = cell.title || cell.textContent;
      const label = roomLabel(full, building);
      if (cell.textContent !== label) cell.textContent = label;
      cell.setAttribute('aria-label', full);
      Object.assign(cell.style, {whiteSpace:'normal', overflowWrap:'anywhere', padding:'5px 3px'});
    }
  };
  new MutationObserver(update).observe(root, {childList:true, subtree:true});
  update();
}
new MutationObserver(bindRoomLabels).observe(document.documentElement, {childList:true, subtree:true});
bindRoomLabels();
})();
