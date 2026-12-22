/* Stroke icons drawn on a 24px grid, 1.75px stroke, round caps — one consistent weight everywhere. */
(function () {
  'use strict';
  const wrap = (body) =>
    `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

  window.AuraIcons = {
    back: wrap('<path d="M15 18l-6-6 6-6"/>'),
    forward: wrap('<path d="M9 18l6-6-6-6"/>'),
    reload: wrap('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>'),
    stop: wrap('<path d="M6 6l12 12M18 6L6 18"/>'),
    home: wrap('<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/>'),
    pencil: wrap('<path d="M15.5 5.5l3 3L8 19H5v-3z"/><path d="M13.5 7.5l3 3"/>'),
    plus: wrap('<path d="M12 5v14M5 12h14"/>'),
    close: wrap('<path d="M7 7l10 10M17 7L7 17"/>'),
    lock: wrap('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
    unlock: wrap('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>'),
    search: wrap('<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>'),
    globe: wrap('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.6 5.4 3.6 8.5s-1.1 5.9-3.6 8.5c-2.5-2.6-3.6-5.4-3.6-8.5S9.5 6.1 12 3.5z"/>'),
    star: wrap('<path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.8l-5.1 2.6 1-5.6-4.1-4 5.7-.8z"/>'),
    starFilled: `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.8l-5.1 2.6 1-5.6-4.1-4 5.7-.8z"/></svg>`,
    palette: wrap('<path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.2-1-1.6-1-2.6 0-1 .8-1.7 1.8-1.7h2.2a3.7 3.7 0 0 0 3.7-3.7C20.5 6.9 16.7 3.5 12 3.5z"/><circle cx="7.6" cy="11" r="1.1"/><circle cx="10" cy="7.4" r="1.1"/><circle cx="14.4" cy="7.4" r="1.1"/>'),
    settings: wrap('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>'),
    split: wrap('<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M12 5v14"/>'),
    translate: wrap('<path d="M4 6h9M8.5 4v2M6 6c0 3.5 2.5 6 6 7M12 6c0 3.5-2.5 6-6.5 7.5"/><path d="M12.5 20l4-9 4 9M13.9 17h5.2"/>'),
    reader: wrap('<path d="M6.5 4h8l3.5 3.5V20h-11.5z"/><path d="M9 11h6.5M9 14h6.5M9 17h4"/>'),
    download: wrap('<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19.5h14"/>'),
    pause: wrap('<path d="M9 6v12M15 6v12"/>'),
    play: wrap('<path d="M8 5.5v13l10-6.5z"/>'),
    folder: wrap('<path d="M3.5 7.5a1.5 1.5 0 0 1 1.5-1.5h4l2 2.2h7.5a1.5 1.5 0 0 1 1.5 1.5v8.3a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z"/>'),
    minimize: wrap('<path d="M6 12h12"/>'),
    maximize: wrap('<rect x="6" y="6" width="12" height="12" rx="1.5"/>'),
    restore: wrap('<rect x="6" y="9" width="9" height="9" rx="1.5"/><path d="M9 6h7.5A1.5 1.5 0 0 1 18 7.5V15"/>'),
    chevronUp: wrap('<path d="M6 15l6-6 6 6"/>'),
    chevronDown: wrap('<path d="M6 9l6 6 6-6"/>'),
    history: wrap('<path d="M4 12a8 8 0 1 0 2.3-5.7"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>'),
    sparkle: wrap('<path d="M12 4v4M12 16v4M4 12h4M16 12h4M6.5 6.5l2 2M15.5 15.5l2 2M6.5 17.5l2-2M15.5 8.5l2-2"/>'),
    alert: wrap('<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.01"/>'),
    mic: wrap('<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/>'),
    send: wrap('<path d="M5 12h13M13 6l6 6-6 6"/>'),
    stopSquare: `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="2.5"/></svg>`,
    chatPlus: wrap('<path d="M20 12a7.5 7.5 0 0 1-11 6.6L4.5 20l1.3-4A7.5 7.5 0 1 1 20 12z"/><path d="M12.5 9v6M9.5 12h6"/>'),
    aura: wrap('<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z"/><path d="M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>'),
  };
})();
