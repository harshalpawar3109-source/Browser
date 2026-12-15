/* Aura command palette (Ctrl+K): one box to jump to any tab, bookmark, page you visited, theme,
 * profile or action. The app provides the items; this file owns the overlay and keyboard handling.
 */
(function () {
  'use strict';

  let provider = () => [];
  let items = [];
  let index = 0;
  const $ = (s) => document.querySelector(s);

  function score(item, q) {
    if (!q) return item.weight || 0;
    const hay = `${item.title} ${item.hint || ''} ${item.keywords || ''}`.toLowerCase();
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.every((w) => hay.includes(w))) return -1;
    const t = item.title.toLowerCase();
    return (t.startsWith(words[0]) ? 30 : t.includes(words[0]) ? 15 : 0) + (item.weight || 0);
  }

  function refresh() {
    const q = $('#palette-input').value.trim();
    items = provider(q)
      .map((it) => ({ ...it, s: score(it, q) }))
      .filter((it) => it.s >= 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 9);
    index = 0;
    draw();
  }

  function draw() {
    const list = $('#palette-list');
    list.replaceChildren(...items.map((it, i) => {
      const li = document.createElement('li');
      li.className = i === index ? 'active' : '';
      li.setAttribute('role', 'option');
      li.dataset.testid = `palette-item-${i}`;
      li.innerHTML = '<span class="p-kind"></span><span class="p-title"></span><span class="p-hint"></span>';
      li.querySelector('.p-kind').textContent = it.kind;
      li.querySelector('.p-title').textContent = it.title;
      li.querySelector('.p-hint').textContent = it.hint || '';
      li.addEventListener('mousedown', (e) => { e.preventDefault(); run(i); });
      li.addEventListener('mousemove', () => { if (index !== i) { index = i; draw(); } });
      return li;
    }));
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'Nothing matches — press Enter to search the web';
      list.append(li);
    }
  }

  function run(i) {
    const it = items[i];
    const q = $('#palette-input').value;
    close();
    if (it) it.run();
    else if (q.trim()) provider.search(q);
  }

  function open() {
    $('#palette').hidden = false;
    const input = $('#palette-input');
    input.value = '';
    refresh();
    requestAnimationFrame(() => input.focus());
  }
  function close() { $('#palette').hidden = true; }
  const isOpen = () => !$('#palette').hidden;

  function init(getItems, search) {
    provider = getItems;
    provider.search = search;
    const input = $('#palette-input');
    input.addEventListener('input', refresh);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); index = (index + 1) % Math.max(1, items.length); draw(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); index = (index - 1 + items.length) % Math.max(1, items.length); draw(); }
      else if (e.key === 'Enter') { e.preventDefault(); run(index); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    $('#palette').addEventListener('mousedown', (e) => { if (e.target.id === 'palette') close(); });
  }

  window.AuraPalette = { init, open, close, toggle: () => (isOpen() ? close() : open()), isOpen };
})();
