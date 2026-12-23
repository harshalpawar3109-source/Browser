/* Sync, window side: gathers what is synced, asks the main process to merge it with the chosen folder, and applies
 * what comes back. Runs at start, a few seconds after a change, every five minutes and when the window gets focus. */
(function () {
  'use strict';

  let ctx = null; // { bridge, store, profile, collect(), apply(data) }
  let running = null;
  let timer = null;
  let error = '';
  let state = { folder: '', ready: false, remembers: false, lastSync: null };
  const listeners = [];
  const notify = () => listeners.forEach((fn) => fn());
  const json = (v) => JSON.stringify(v);

  async function refresh() {
    if (ctx) state = (await ctx.bridge.status(ctx.profile)) || state;
    return state;
  }

  async function once() {
    await refresh();
    if (!state.ready) return false;
    // If something changes here while the folder is being read, go round again instead of overwriting it.
    for (let attempt = 0; attempt < 3; attempt++) {
      const sent = ctx.collect();
      const r = await ctx.bridge.run(ctx.profile, sent, ctx.store.get('syncBase', null));
      if (!r || !r.ok) { error = (r && r.error) || 'Sync failed.'; notify(); return false; }
      if (json(ctx.collect()) !== json(sent)) continue;
      ctx.apply(r.merged);
      ctx.store.set('syncBase', r.merged);
      error = '';
      await refresh();
      notify();
      return true;
    }
    return false;
  }

  /** Sync now. Calls made while one is running wait for it and then run once more. */
  function now() {
    if (!ctx) return Promise.resolve(false);
    running = (running || Promise.resolve()).then(once).catch(() => false);
    return running;
  }

  function touch() {
    if (!ctx || !state.ready) return;
    clearTimeout(timer);
    timer = setTimeout(now, 2000);
  }

  async function connect(passphrase) {
    const r = await ctx.bridge.connect(ctx.profile, passphrase);
    if (!r || !r.ok) return r || { ok: false, error: 'Sync is not available here.' };
    if (r.fresh) ctx.store.set('syncBase', null); // another folder: what was synced before says nothing about it
    await now();
    return error ? { ok: false, error } : { ok: true };
  }

  async function disconnect() {
    clearTimeout(timer);
    await ctx.bridge.disconnect(ctx.profile);
    ctx.store.set('syncBase', null);
    error = '';
    await refresh();
    notify();
  }

  function init(context) {
    ctx = context;
    window.addEventListener('focus', now);
    setInterval(now, 5 * 60 * 1000);
    now();
  }

  window.AuraSync = {
    init, now, touch, connect, disconnect, refresh,
    chooseFolder: () => ctx.bridge.chooseFolder(ctx.profile),
    status: () => ({ ...state, error }),
    onChange: (fn) => listeners.push(fn),
  };
})();
