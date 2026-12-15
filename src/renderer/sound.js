/* Aura ambient soundscapes — generated live with Web Audio (no audio files, nothing downloaded).
 * Each theme's effect maps to a scape: wind for snow, rain for Monsoon, crackling fire for Ember,
 * crickets for Verdant, a slow drone for Cosmos / Aurora, a synth hum for Neon Noir …
 */
(function () {
  'use strict';

  const SCAPE_FOR = {
    snow: 'wind', pines: 'wind', sand: 'desert', rain: 'rain', embers: 'fire', bubbles: 'underwater',
    fireflies: 'night', stars: 'space', aurora: 'space', neon: 'city', petals: 'chimes', none: null,
  };
  const PENTATONIC = [1046.5, 1174.7, 1318.5, 1568, 1760, 2093];

  let ac = null;
  let master = null;
  let noise = null;
  let active = null; // { out: GainNode, stop() }
  let state = { type: 'none', enabled: false, volume: 0.4 };

  function ctx() {
    if (ac) return ac;
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain();
    master.gain.value = 0;
    master.connect(ac.destination);
    // Two seconds of white noise, looped by every source that needs it.
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    // Browsers start audio suspended until the user interacts; resume on the first gesture.
    window.addEventListener('pointerdown', () => ac.state === 'suspended' && ac.resume(), { capture: true });
    return ac;
  }

  function noiseSource() {
    const src = ac.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.loopStart = Math.random();
    return src;
  }

  function filter(type, frequency, Q = 0.7) {
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = Q;
    return f;
  }

  function lfo(target, rate, depth) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.frequency.value = rate;
    g.gain.value = depth;
    o.connect(g).connect(target);
    o.start();
    return o;
  }

  function gain(v) { const g = ac.createGain(); g.gain.value = v; return g; }

  /** Builds a scape; returns { out, nodes, tick?(t) } — tick schedules one-shot events. */
  const SCAPES = {
    wind() {
      const out = gain(1);
      const src = noiseSource();
      const lp = filter('lowpass', 520, 1.2);
      const g = gain(0.55);
      const l1 = lfo(lp.frequency, 0.07, 320);
      const l2 = lfo(g.gain, 0.11, 0.22);
      src.connect(lp).connect(g).connect(out);
      src.start();
      return { out, nodes: [src, l1, l2] };
    },
    desert() {
      const s = SCAPES.wind();
      const src = noiseSource();
      const bp = filter('bandpass', 2400, 0.8);
      const g = gain(0.05);
      const l = lfo(g.gain, 0.09, 0.04);
      src.connect(bp).connect(g).connect(s.out);
      src.start();
      s.nodes.push(src, l);
      return s;
    },
    rain() {
      const out = gain(1);
      const a = noiseSource();
      const hp = filter('highpass', 900);
      const lp = filter('lowpass', 7000);
      const g = gain(0.32);
      a.connect(hp).connect(lp).connect(g).connect(out);
      const b = noiseSource();
      const rumble = filter('lowpass', 180);
      const g2 = gain(0.35);
      b.connect(rumble).connect(g2).connect(out);
      a.start(); b.start();
      return {
        out, nodes: [a, b],
        tick(t) { // a heavier drop on the glass now and then
          if (Math.random() < 0.25) blip(out, t, 'sine', 2400 + Math.random() * 1800, 600, 0.03, 0.05);
        },
      };
    },
    fire() {
      const out = gain(1);
      const src = noiseSource();
      const lp = filter('lowpass', 260);
      const g = gain(0.5);
      const l = lfo(g.gain, 0.3, 0.15);
      src.connect(lp).connect(g).connect(out);
      src.start();
      return {
        out, nodes: [src, l],
        tick(t) { // crackles: tiny bright noise bursts
          const n = Math.random() < 0.5 ? 1 : 0;
          for (let i = 0; i <= n; i++) crackle(out, t + Math.random() * 0.05);
        },
      };
    },
    underwater() {
      const out = gain(1);
      const src = noiseSource();
      const lp = filter('lowpass', 320, 2);
      const g = gain(0.6);
      const l = lfo(lp.frequency, 0.05, 120);
      src.connect(lp).connect(g).connect(out);
      src.start();
      return {
        out, nodes: [src, l],
        tick(t) { if (Math.random() < 0.3) blip(out, t, 'sine', 280 + Math.random() * 200, 900 + Math.random() * 400, 0.09, 0.07); },
      };
    },
    night() {
      const s = SCAPES.wind();
      s.out.gain.value = 0.5;
      return {
        ...s,
        tick(t) { // a cricket: three quick chirps
          if (Math.random() < 0.35) {
            const f = 4200 + Math.random() * 500;
            for (let i = 0; i < 3; i++) blip(s.out, t + i * 0.06, 'sine', f, f, 0.025, 0.05);
          }
        },
      };
    },
    space() {
      const out = gain(1);
      const lp = filter('lowpass', 520);
      const g = gain(0.18);
      const nodes = [55, 82.4, 110.3].map((f, i) => {
        const o = ac.createOscillator();
        o.type = i === 2 ? 'triangle' : 'sine';
        o.frequency.value = f;
        o.detune.value = (Math.random() - 0.5) * 12;
        o.connect(lp);
        o.start();
        return o;
      });
      nodes.push(lfo(g.gain, 0.04, 0.08), lfo(lp.frequency, 0.03, 200));
      lp.connect(g).connect(out);
      return { out, nodes };
    },
    city() {
      const out = gain(1);
      const saw = ac.createOscillator();
      saw.type = 'sawtooth';
      saw.frequency.value = 55;
      const lp = filter('lowpass', 240, 4);
      const g = gain(0.07);
      saw.connect(lp).connect(g).connect(out);
      saw.start();
      const l = lfo(lp.frequency, 0.08, 140);
      const hiss = noiseSource();
      const hp = filter('highpass', 6500);
      const g2 = gain(0.025);
      hiss.connect(hp).connect(g2).connect(out);
      hiss.start();
      return { out, nodes: [saw, l, hiss] };
    },
    chimes() {
      const s = SCAPES.wind();
      s.out.gain.value = 0.45;
      return {
        ...s,
        tick(t) { if (Math.random() < 0.12) bell(s.out, t, PENTATONIC[(Math.random() * PENTATONIC.length) | 0]); },
      };
    },
  };

  function blip(dest, t, type, f0, f1, dur, level) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function crackle(dest, t) {
    const src = noiseSource();
    const hp = filter('highpass', 1800 + Math.random() * 2000);
    const g = ac.createGain();
    const level = 0.08 + Math.random() * 0.25;
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.02 + Math.random() * 0.04);
    src.connect(hp).connect(g).connect(dest);
    src.start(t);
    src.stop(t + 0.08);
  }

  function bell(dest, t, f) {
    [1, 2.76, 5.4].forEach((m, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.frequency.value = f * m;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05 / (i + 1), t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4 / (i + 1));
      o.connect(g).connect(dest);
      o.start(t);
      o.stop(t + 2.6);
    });
  }

  let ticker = null;
  function stopActive(fade = 0.8) {
    if (!active) return;
    const old = active;
    active = null;
    clearInterval(ticker);
    const t = ac.currentTime;
    old.out.gain.cancelScheduledValues(t);
    old.out.gain.setValueAtTime(old.out.gain.value, t);
    old.out.gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => {
      old.nodes.forEach((n) => { try { n.stop(); } catch { /* already stopped */ } });
      old.out.disconnect();
    }, fade * 1000 + 100);
  }

  function apply() {
    const scape = SCAPE_FOR[state.type] || null;
    if (!state.enabled || !scape) {
      if (ac) {
        stopActive();
        master.gain.setTargetAtTime(0, ac.currentTime, 0.3);
      }
      document.documentElement.dataset.sound = 'off';
      return;
    }
    ctx();
    if (ac.state === 'suspended') ac.resume();
    master.gain.setTargetAtTime(state.volume * 0.7, ac.currentTime, 0.3);
    if (active && active.scape === scape) { document.documentElement.dataset.sound = scape; return; }
    stopActive();
    const built = SCAPES[scape]();
    built.scape = scape;
    const level = built.out.gain.value;
    built.out.gain.value = 0;
    built.out.gain.linearRampToValueAtTime(level, ac.currentTime + 1.2);
    built.out.connect(master);
    active = built;
    if (built.tick) ticker = setInterval(() => built.tick(ac.currentTime + 0.05), 220);
    document.documentElement.dataset.sound = scape;
  }

  window.AuraSound = {
    set(type, { enabled = state.enabled, volume = state.volume } = {}) {
      state = { type, enabled, volume };
      apply();
    },
    scapeFor: (type) => SCAPE_FOR[type] || null,
  };
})();
