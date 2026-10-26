import {roomLabel} from './core.mjs';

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
