/* Harx ambient effects engine.
 * One full-window <canvas> sits behind the glass chrome. Each theme names an effect type;
 * this file owns the particle systems. Everything is time-based (dt), DPR-aware, pauses when
 * the window is hidden and draws a single still frame when the OS asks for reduced motion.
 */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];

  /** Pre-rendered soft glow dot, tinted. Much cheaper than shadowBlur per particle. */
  const spriteCache = new Map();
  function glowSprite(color, core = 0.18) {
    const key = color + core;
    if (spriteCache.has(key)) return spriteCache.get(key);
    const s = 64;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, color);
    grad.addColorStop(core, color);
    grad.addColorStop(1, color.replace(/,\s*[\d.]+\)$/, ',0)')); // fade to the same hue, not black
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
    spriteCache.set(key, c);
    return c;
  }

  /* ---------------------------------------------------------------- systems */
  const pinesCache = { key: '', canvas: null }; // the painted forest is reused across theme switches

  // Each system: create(env) -> { step(dt, env), draw(ctx, env) }
  // env: { w, h, t, density, pointer }

  const systems = {
    none: () => ({ step() {}, draw() {} }),

    snow(env) {
      const flakes = [];
      const n = Math.round((env.w * env.h) / 5200 * env.density);
      const make = (anyY) => {
        const depth = Math.random();
        const crystal = Math.random() < 0.06;
        return {
          x: rand(0, env.w),
          y: anyY ? rand(0, env.h) : rand(-40, -5),
          r: crystal ? rand(4, 7.5) : 0.7 + depth * depth * 3.2,
          vy: 0.35 + depth * 1.1,
          ph: rand(0, TAU),
          amp: rand(0.2, 0.9),
          a: 0.45 + depth * 0.5,
          rot: rand(0, TAU),
          vr: rand(-0.01, 0.01),
          crystal,
        };
      };
      for (let i = 0; i < n; i++) flakes.push(make(true));
      const soft = glowSprite('rgba(255,255,255,1)', 0.35);
      return {
        step(dt, e) {
          const wind = Math.sin(e.t * 0.00025) * 0.45 + e.pointer.wind;
          for (const f of flakes) {
            f.y += f.vy * dt;
            f.x += (Math.sin(e.t * 0.0012 + f.ph) * f.amp + wind * (0.5 + f.vy)) * dt;
            f.rot += f.vr * dt;
            if (f.y > e.h + 10 || f.x < -20 || f.x > e.w + 20) Object.assign(f, make(false), { x: rand(0, e.w) });
          }
        },
        draw(ctx) {
          ctx.lineCap = 'round';
          for (const f of flakes) {
            if (f.crystal) {
              ctx.save();
              ctx.translate(f.x, f.y);
              ctx.rotate(f.rot);
              ctx.strokeStyle = `rgba(255,255,255,${f.a})`;
              ctx.lineWidth = 1;
              ctx.shadowColor = 'rgba(120,170,220,0.6)';
              ctx.shadowBlur = 3;
              for (let k = 0; k < 6; k++) {
                ctx.rotate(TAU / 6);
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(0, f.r);
                ctx.moveTo(0, f.r * 0.55);
                ctx.lineTo(f.r * 0.28, f.r * 0.78);
                ctx.moveTo(0, f.r * 0.55);
                ctx.lineTo(-f.r * 0.28, f.r * 0.78);
                ctx.stroke();
              }
              ctx.restore();
            } else {
              ctx.globalAlpha = f.a;
              const s = f.r * 3;
              ctx.drawImage(soft, f.x - s / 2, f.y - s / 2, s, s);
            }
          }
          ctx.globalAlpha = 1;
        },
      };
    },

    petals(env) {
      const colors = ['#ffc1d6', '#ffb0cb', '#ffd6e4', '#f79bbd', '#fff0f5'];
      const petals = [];
      const n = Math.round((env.w * env.h) / 26000 * env.density);
      const make = (anyY) => ({
        x: rand(-50, env.w),
        y: anyY ? rand(0, env.h) : rand(-60, -10),
        s: rand(5, 11),
        rot: rand(0, TAU),
        vr: rand(-0.025, 0.025),
        flip: rand(0, TAU),
        vf: rand(0.02, 0.05),
        vx: rand(0.3, 0.9),
        vy: rand(0.5, 1.1),
        ph: rand(0, TAU),
        color: pick(colors),
      });
      for (let i = 0; i < n; i++) petals.push(make(true));
      return {
        step(dt, e) {
          for (const p of petals) {
            p.x += (p.vx + Math.sin(e.t * 0.0009 + p.ph) * 0.6 + e.pointer.wind * 1.5) * dt;
            p.y += p.vy * dt;
            p.rot += p.vr * dt;
            p.flip += p.vf * dt;
            if (p.y > e.h + 20 || p.x > e.w + 40) Object.assign(p, make(false));
          }
        },
        draw(ctx) {
          for (const p of petals) {
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.scale(1, Math.max(0.15, Math.abs(Math.cos(p.flip))));
            const s = p.s;
            ctx.beginPath();
            ctx.moveTo(0, s);
            ctx.bezierCurveTo(s * 0.95, s * 0.45, s * 0.7, -s * 0.75, s * 0.18, -s);
            ctx.lineTo(0, -s * 0.72); // the little notch every cherry petal has
            ctx.lineTo(-s * 0.18, -s);
            ctx.bezierCurveTo(-s * 0.7, -s * 0.75, -s * 0.95, s * 0.45, 0, s);
            ctx.fillStyle = p.color;
            ctx.globalAlpha = 0.88;
            ctx.fill();
            ctx.globalAlpha = 0.35;
            ctx.strokeStyle = '#e0628f';
            ctx.lineWidth = 0.6;
            ctx.beginPath();
            ctx.moveTo(0, s * 0.8);
            ctx.lineTo(0, -s * 0.5);
            ctx.stroke();
            ctx.restore();
          }
          ctx.globalAlpha = 1;
        },
      };
    },

    neon(env) {
      const streaks = [];
      const n = Math.round(env.w / 22 * env.density);
      const palette = ['255,61,201', '25,240,255', '160,90,255'];
      const make = (anyY) => ({
        x: Math.round(rand(0, env.w) / 6) * 6,
        y: anyY ? rand(-env.h, env.h) : rand(-env.h * 0.6, -40),
        len: rand(40, 180),
        v: rand(2.5, 7),
        c: pick(palette),
        w: Math.random() < 0.15 ? 2 : 1,
      });
      for (let i = 0; i < n; i++) streaks.push(make(true));
      let offset = 0;
      return {
        step(dt, e) {
          offset = (offset + 0.6 * dt) % 60;
          for (const s of streaks) {
            s.y += s.v * dt;
            if (s.y - s.len > e.h) Object.assign(s, make(false));
          }
        },
        draw(ctx, e) {
          ctx.globalCompositeOperation = 'lighter';
          for (const s of streaks) {
            const g = ctx.createLinearGradient(0, s.y - s.len, 0, s.y);
            g.addColorStop(0, `rgba(${s.c},0)`);
            g.addColorStop(1, `rgba(${s.c},0.55)`);
            ctx.strokeStyle = g;
            ctx.lineWidth = s.w;
            ctx.beginPath();
            ctx.moveTo(s.x, s.y - s.len);
            ctx.lineTo(s.x, s.y);
            ctx.stroke();
          }
          // Synth-wave floor grid in the lower third.
          const horizon = e.h * 0.66;
          const cx = e.w / 2;
          ctx.lineWidth = 1;
          ctx.strokeStyle = 'rgba(255,61,201,0.16)';
          for (let i = -24; i <= 24; i++) {
            ctx.beginPath();
            ctx.moveTo(cx + i * 8, horizon);
            ctx.lineTo(cx + i * e.w * 0.12, e.h);
            ctx.stroke();
          }
          for (let i = 0; i < 14; i++) {
            const p = ((i * 60 + offset) / (14 * 60));
            const y = horizon + (e.h - horizon) * p * p;
            ctx.strokeStyle = `rgba(25,240,255,${0.04 + p * 0.18})`;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(e.w, y);
            ctx.stroke();
          }
          ctx.globalCompositeOperation = 'source-over';
        },
      };
    },

    aurora(env) {
      const stars = Array.from({ length: Math.round(env.w * env.h / 9000 * env.density) }, () => ({
        x: rand(0, env.w), y: rand(0, env.h * 0.8), r: rand(0.3, 1.3), ph: rand(0, TAU), sp: rand(0.001, 0.003),
      }));
      const ribbons = [
        { color: '62,240,176', base: 0.30, amp: 60, f1: 0.0028, f2: 0.0011, s1: 0.00035, s2: 0.00022, h: 0.42 },
        { color: '120,140,255', base: 0.22, amp: 45, f1: 0.0021, f2: 0.0017, s1: 0.00027, s2: 0.0003, h: 0.32 },
        { color: '40,210,220', base: 0.40, amp: 70, f1: 0.0016, f2: 0.0024, s1: 0.0002, s2: 0.00033, h: 0.36 },
      ];
      // Curtain texture: bright at the lower edge, fading up.
      const curtains = ribbons.map((r) => {
        const c = document.createElement('canvas');
        c.width = 1; c.height = 256;
        const g = c.getContext('2d');
        const grad = g.createLinearGradient(0, 0, 0, 256);
        grad.addColorStop(0, `rgba(${r.color},0)`);
        grad.addColorStop(0.7, `rgba(${r.color},0.35)`);
        grad.addColorStop(0.95, `rgba(${r.color},0.9)`);
        grad.addColorStop(1, `rgba(${r.color},0)`);
        g.fillStyle = grad;
        g.fillRect(0, 0, 1, 256);
        return c;
      });
      return {
        step() {},
        draw(ctx, e) {
          for (const s of stars) {
            ctx.globalAlpha = 0.35 + 0.45 * Math.sin(e.t * s.sp + s.ph) ** 2;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(s.x, s.y, s.r, s.r);
          }
          ctx.globalCompositeOperation = 'lighter';
          const step = 6;
          ribbons.forEach((r, i) => {
            const height = e.h * r.h;
            for (let x = 0; x < e.w + step; x += step) {
              const y = e.h * r.base
                + Math.sin(x * r.f1 + e.t * r.s1) * r.amp
                + Math.sin(x * r.f2 - e.t * r.s2) * r.amp * 0.6;
              const shimmer = 0.5 + 0.5 * Math.sin(x * 0.02 + e.t * 0.0012 + i);
              ctx.globalAlpha = 0.14 + shimmer * 0.26;
              ctx.drawImage(curtains[i], x, y - height, step + 1, height);
            }
          });
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = 1;
        },
      };
    },

    bubbles(env) {
      const bubbles = [];
      const n = Math.round((env.w * env.h) / 30000 * env.density);
      const make = (anyY) => ({
        x: rand(0, env.w),
        y: anyY ? rand(0, env.h) : env.h + rand(10, 80),
        r: Math.random() < 0.85 ? rand(1.5, 5) : rand(6, 14),
        vy: rand(0.4, 1.3),
        ph: rand(0, TAU),
      });
      for (let i = 0; i < n; i++) bubbles.push(make(true));
      const motes = Array.from({ length: Math.round(n * 1.5) }, () => ({
        x: rand(0, env.w), y: rand(0, env.h), vx: rand(-0.1, 0.1), vy: rand(-0.05, 0.08), a: rand(0.1, 0.35),
      }));
      return {
        step(dt, e) {
          for (const b of bubbles) {
            b.y -= b.vy * dt * (1 + b.r * 0.04);
            b.x += Math.sin(e.t * 0.002 + b.ph) * 0.35 * dt;
            if (b.y < -20) Object.assign(b, make(false));
          }
          for (const m of motes) {
            m.x = (m.x + m.vx * dt + e.w) % e.w;
            m.y = (m.y + m.vy * dt + e.h) % e.h;
          }
        },
        draw(ctx, e) {
          // Light shafts from the surface.
          ctx.globalCompositeOperation = 'lighter';
          for (let i = 0; i < 6; i++) {
            const x = e.w * (0.1 + i * 0.16) + Math.sin(e.t * 0.0003 + i * 1.7) * 60;
            const spread = 90 + i * 14;
            const g = ctx.createLinearGradient(0, 0, 0, e.h * 0.9);
            const a = 0.05 + 0.04 * Math.sin(e.t * 0.0007 + i);
            g.addColorStop(0, `rgba(140,230,255,${a})`);
            g.addColorStop(1, 'rgba(140,230,255,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(x - 20, 0);
            ctx.lineTo(x + 20, 0);
            ctx.lineTo(x + spread, e.h * 0.9);
            ctx.lineTo(x - spread * 0.4, e.h * 0.9);
            ctx.closePath();
            ctx.fill();
          }
          ctx.globalCompositeOperation = 'source-over';
          ctx.fillStyle = '#bfefff';
          for (const m of motes) {
            ctx.globalAlpha = m.a;
            ctx.fillRect(m.x, m.y, 1.2, 1.2);
          }
          ctx.globalAlpha = 1;
          for (const b of bubbles) {
            ctx.strokeStyle = 'rgba(190,240,255,0.45)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.arc(b.x, b.y, b.r, 0, TAU);
            ctx.stroke();
            ctx.fillStyle = 'rgba(190,240,255,0.08)';
            ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.75)';
            ctx.beginPath();
            ctx.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, Math.max(0.6, b.r * 0.22), 0, TAU);
            ctx.fill();
          }
        },
      };
    },

    embers(env) {
      const sprites = [glowSprite('rgba(255,140,50,1)', 0.12), glowSprite('rgba(255,200,90,1)', 0.12), glowSprite('rgba(255,90,30,1)', 0.12)];
      const embers = [];
      const n = Math.round((env.w * env.h) / 14000 * env.density);
      const make = (anyY) => {
        const life = rand(260, 620);
        return {
          x: rand(0, env.w),
          y: anyY ? rand(env.h * 0.2, env.h) : env.h + rand(0, 30),
          vx: rand(-0.3, 0.3),
          vy: rand(0.6, 1.6),
          size: rand(4, 12),
          life: anyY ? rand(0, life) : life,
          max: life,
          ph: rand(0, TAU),
          sprite: pick(sprites),
        };
      };
      for (let i = 0; i < n; i++) embers.push(make(true));
      return {
        step(dt, e) {
          for (const p of embers) {
            p.x += (p.vx + Math.sin(e.t * 0.003 + p.ph) * 0.5 + e.pointer.wind) * dt;
            p.y -= p.vy * dt;
            p.life -= dt;
            if (p.life <= 0 || p.y < -20) Object.assign(p, make(false));
          }
        },
        draw(ctx, e) {
          ctx.globalCompositeOperation = 'lighter';
          for (const p of embers) {
            const k = p.life / p.max;
            const flicker = 0.7 + 0.3 * Math.sin(e.t * 0.02 + p.ph * 7);
            ctx.globalAlpha = Math.min(1, k * 1.4) * flicker;
            const s = p.size * (0.5 + k * 0.6);
            ctx.drawImage(p.sprite, p.x - s / 2, p.y - s / 2, s, s);
          }
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = 1;
        },
      };
    },

    sand(env) {
      const grains = [];
      const n = Math.round((env.w * env.h) / 3200 * env.density);
      const make = (anyX) => ({
        x: anyX ? rand(0, env.w) : rand(-60, -2),
        y: rand(0, env.h),
        v: rand(0.8, 3.2),
        s: rand(0.6, 1.9),
        a: rand(0.18, 0.55),
        ph: rand(0, TAU),
        dark: Math.random() < 0.5,
      });
      for (let i = 0; i < n; i++) grains.push(make(true));
      const dust = glowSprite('rgba(255,235,200,1)', 0.05);
      const clouds = Array.from({ length: 4 }, (_, i) => ({ x: rand(0, env.w), y: env.h * (0.25 + i * 0.2), r: rand(200, 380), v: rand(0.2, 0.45) }));
      return {
        step(dt, e) {
          const gust = 1 + 0.8 * Math.max(0, Math.sin(e.t * 0.0004)) + e.pointer.wind * 2;
          for (const g of grains) {
            g.x += g.v * gust * dt;
            g.y += Math.sin(e.t * 0.002 + g.ph) * 0.25 * dt;
            if (g.x > e.w + 10) Object.assign(g, make(false));
          }
          for (const c of clouds) {
            c.x += c.v * gust * dt;
            if (c.x - c.r > e.w) c.x = -c.r;
          }
        },
        draw(ctx) {
          for (const c of clouds) {
            ctx.globalAlpha = 0.14;
            ctx.drawImage(dust, c.x - c.r, c.y - c.r * 0.35, c.r * 2, c.r * 0.7);
          }
          for (const g of grains) {
            ctx.globalAlpha = g.a;
            ctx.fillStyle = g.dark ? '#8a5428' : '#fff3dc';
            ctx.fillRect(g.x, g.y, g.s * 2.2, g.s);
          }
          ctx.globalAlpha = 1;
        },
      };
    },

    fireflies(env) {
      const glow = glowSprite('rgba(220,255,120,1)', 0.1);
      const flies = Array.from({ length: Math.round((env.w * env.h) / 26000 * env.density) }, () => ({
        x: rand(0, env.w), y: rand(env.h * 0.15, env.h), a: rand(0, TAU), v: rand(0.2, 0.6),
        ph: rand(0, TAU), sp: rand(0.0015, 0.004), size: rand(10, 22),
      }));
      const leaves = Array.from({ length: Math.round(6 * env.density) }, () => ({
        x: rand(0, env.w), y: rand(-env.h, env.h), s: rand(6, 10), rot: rand(0, TAU), vr: rand(-0.02, 0.02),
        vy: rand(0.3, 0.7), ph: rand(0, TAU), c: pick(['#6f9f3a', '#9bbf4a', '#c9a73d']),
      }));
      return {
        step(dt, e) {
          for (const f of flies) {
            f.a += rand(-0.08, 0.08) * dt;
            if (e.pointer.active) {
              const dx = e.pointer.x - f.x;
              const dy = e.pointer.y - f.y;
              const d = Math.hypot(dx, dy);
              if (d < 260 && d > 1) f.a += Math.sin(Math.atan2(dy, dx) - f.a) * 0.04 * dt;
            }
            f.x += Math.cos(f.a) * f.v * dt;
            f.y += Math.sin(f.a) * f.v * dt;
            if (f.x < -20) f.x = e.w + 20;
            if (f.x > e.w + 20) f.x = -20;
            if (f.y < -20) f.y = e.h + 20;
            if (f.y > e.h + 20) f.y = -20;
          }
          for (const l of leaves) {
            l.y += l.vy * dt;
            l.x += Math.sin(e.t * 0.001 + l.ph) * 0.6 * dt;
            l.rot += l.vr * dt;
            if (l.y > e.h + 20) { l.y = -20; l.x = rand(0, e.w); }
          }
        },
        draw(ctx, e) {
          for (const l of leaves) {
            ctx.save();
            ctx.translate(l.x, l.y);
            ctx.rotate(l.rot);
            ctx.globalAlpha = 0.55;
            ctx.fillStyle = l.c;
            ctx.beginPath();
            ctx.ellipse(0, 0, l.s * 0.45, l.s, 0, 0, TAU);
            ctx.fill();
            ctx.restore();
          }
          ctx.globalCompositeOperation = 'lighter';
          for (const f of flies) {
            const p = Math.sin(e.t * f.sp + f.ph);
            ctx.globalAlpha = Math.max(0, p) ** 2 * 0.95 + 0.04;
            ctx.drawImage(glow, f.x - f.size / 2, f.y - f.size / 2, f.size, f.size);
          }
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = 1;
        },
      };
    },

    stars(env) {
      const layers = [0.05, 0.12, 0.25].map((speed, i) => ({
        speed,
        stars: Array.from({ length: Math.round(env.w * env.h / (4000 + i * 4000) * env.density) }, () => ({
          x: rand(0, env.w), y: rand(0, env.h), r: rand(0.4, 1 + i * 0.6), ph: rand(0, TAU),
          c: pick(['#ffffff', '#ffffff', '#cdd6ff', '#ffd9f0']),
        })),
      }));
      let shooter = null;
      let nextShot = rand(2000, 6000);
      return {
        step(dt, e) {
          for (const l of layers) {
            for (const s of l.stars) {
              s.x -= (l.speed + e.pointer.wind * l.speed * 4) * dt;
              if (s.x < -2) { s.x = e.w + 2; s.y = rand(0, e.h); }
              if (s.x > e.w + 2) { s.x = -2; s.y = rand(0, e.h); }
            }
          }
          nextShot -= dt * 16.67;
          if (!shooter && nextShot <= 0) {
            shooter = { x: rand(e.w * 0.2, e.w), y: rand(0, e.h * 0.4), vx: -rand(9, 14), vy: rand(3, 5), life: 1 };
            nextShot = rand(4000, 9000);
          }
          if (shooter) {
            shooter.x += shooter.vx * dt;
            shooter.y += shooter.vy * dt;
            shooter.life -= 0.012 * dt;
            if (shooter.life <= 0) shooter = null;
          }
        },
        draw(ctx, e) {
          for (const l of layers) {
            for (const s of l.stars) {
              ctx.globalAlpha = 0.45 + 0.55 * Math.sin(e.t * 0.002 + s.ph) ** 2;
              ctx.fillStyle = s.c;
              ctx.beginPath();
              ctx.arc(s.x, s.y, s.r, 0, TAU);
              ctx.fill();
            }
          }
          if (shooter) {
            const tail = 16;
            const g = ctx.createLinearGradient(shooter.x, shooter.y, shooter.x - shooter.vx * tail, shooter.y - shooter.vy * tail);
            g.addColorStop(0, `rgba(255,255,255,${shooter.life})`);
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.globalAlpha = 1;
            ctx.strokeStyle = g;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(shooter.x, shooter.y);
            ctx.lineTo(shooter.x - shooter.vx * tail, shooter.y - shooter.vy * tail);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        },
      };
    },

    /** Aerial view of a snow-covered pine forest, painted once, then drifted like a slow drone shot. */
    pines(env) {
      const pad = 80;
      const tw = env.w + pad * 2;
      const th = env.h + pad * 2;
      const key = `${tw}x${th}@${env.density.toFixed(1)}`;
      const forest = pinesCache.key === key ? pinesCache.canvas : paintForest();
      pinesCache.key = key;
      pinesCache.canvas = forest;

      function paintForest() {
      const forest = document.createElement('canvas');
      forest.width = tw;
      forest.height = th;
      const g = forest.getContext('2d');

      // Ground: dark blue-grey with soft snow clearings.
      const ground = g.createLinearGradient(0, 0, tw, th);
      ground.addColorStop(0, '#16222f');
      ground.addColorStop(1, '#0b121b');
      g.fillStyle = ground;
      g.fillRect(0, 0, tw, th);
      const snowSoft = glowSprite('rgba(200,220,240,1)', 0.05);
      for (let i = 0; i < 26; i++) {
        const r = rand(120, 320);
        g.globalAlpha = rand(0.05, 0.14);
        g.drawImage(snowSoft, rand(-r, tw), rand(-r, th), r * 2, r * 1.4);
      }
      g.globalAlpha = 1;

      // Trees seen from above: a dark shadow, then radial snow-laden branches.
      const shadow = glowSprite('rgba(2,6,12,1)', 0.25);
      const count = Math.round((tw * th) / 1100 * Math.min(1.4, env.density));
      const trees = Array.from({ length: count }, () => ({ x: rand(0, tw), y: rand(0, th), r: rand(16, 42) }))
        .sort((a, b) => a.r - b.r);
      // Paint trees on their own layer (batched: one path per tree for branches, one for needles),
      // then composite it with a single blur pass for aerial-photo softness.
      const layer = document.createElement('canvas');
      layer.width = tw;
      layer.height = th;
      const L = layer.getContext('2d');
      L.lineCap = 'round';
      L.lineJoin = 'round';
      for (const t of trees) {
        L.globalAlpha = 0.85;
        L.drawImage(shadow, t.x - t.r * 0.6, t.y - t.r * 0.5, t.r * 2.6, t.r * 2.6);
        L.globalAlpha = 1;
        const spokes = 9 + ((Math.random() * 6) | 0);
        const rot = rand(0, TAU);
        const branches = new Path2D();
        const needles = new Path2D();
        for (let k = 0; k < spokes; k++) {
          const a = rot + (k / spokes) * TAU + rand(-0.15, 0.15);
          const len = t.r * rand(0.65, 1);
          branches.moveTo(t.x, t.y);
          branches.lineTo(t.x + Math.cos(a) * len, t.y + Math.sin(a) * len);
          for (let n = 0.3; n < 1; n += 0.16) {
            const bx = t.x + Math.cos(a) * len * n;
            const by = t.y + Math.sin(a) * len * n;
            const nl = t.r * 0.26 * (1.1 - n);
            needles.moveTo(bx + Math.cos(a + 0.9) * nl, by + Math.sin(a + 0.9) * nl);
            needles.lineTo(bx, by);
            needles.lineTo(bx + Math.cos(a - 0.9) * nl, by + Math.sin(a - 0.9) * nl);
          }
        }
        L.strokeStyle = `rgba(${rand(70, 100) | 0},${rand(95, 120) | 0},${rand(125, 150) | 0},0.7)`;
        L.lineWidth = 3;
        L.stroke(branches);
        L.strokeStyle = `rgba(215,230,245,${rand(0.22, 0.5).toFixed(2)})`;
        L.lineWidth = 1.6;
        L.stroke(needles);
      }
      g.filter = 'blur(0.7px)';
      g.drawImage(layer, 0, 0);
      g.filter = 'none';
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(10,16,26,0.32)'; // overall dusk tint so glass + text always read
      g.fillRect(0, 0, tw, th);

      // Cold blue light from the top-right and a vignette so glass panels read clearly.
      const light = g.createRadialGradient(tw * 0.75, th * 0.15, 0, tw * 0.75, th * 0.15, tw * 0.7);
      light.addColorStop(0, 'rgba(90,150,220,0.28)');
      light.addColorStop(1, 'rgba(90,150,220,0)');
      g.fillStyle = light;
      g.fillRect(0, 0, tw, th);
      const vig = g.createRadialGradient(tw / 2, th / 2, Math.min(tw, th) * 0.3, tw / 2, th / 2, Math.max(tw, th) * 0.75);
      vig.addColorStop(0, 'rgba(6,10,16,0)');
      vig.addColorStop(1, 'rgba(6,10,16,0.55)');
      g.fillStyle = vig;
      g.fillRect(0, 0, tw, th);
      return forest;
      }

      const fog = glowSprite('rgba(215,230,245,1)', 0.05);
      const banks = Array.from({ length: 5 }, () => ({ x: rand(0, env.w), y: rand(0, env.h), r: rand(260, 480), v: rand(0.08, 0.2), a: rand(0.06, 0.13) }));
      const flakes = Array.from({ length: Math.round((env.w * env.h) / 14000 * env.density) }, () => ({
        x: rand(0, env.w), y: rand(0, env.h), r: rand(0.6, 2.2), vy: rand(0.3, 0.9), ph: rand(0, TAU),
      }));
      const soft = glowSprite('rgba(255,255,255,1)', 0.35);
      return {
        step(dt, e) {
          for (const b of banks) {
            b.x += b.v * dt;
            if (b.x - b.r > e.w) b.x = -b.r;
          }
          for (const f of flakes) {
            f.y += f.vy * dt;
            f.x += (Math.sin(e.t * 0.001 + f.ph) * 0.3 + e.pointer.wind) * dt;
            if (f.y > e.h + 4) { f.y = -4; f.x = rand(0, e.w); }
          }
        },
        draw(ctx, e) {
          // Slow "drone" drift + gentle zoom breathing, never revealing the edge.
          const ox = -pad + Math.sin(e.t * 0.00005) * pad * 0.8 - e.pointer.wind * 6;
          const oy = -pad + Math.cos(e.t * 0.00004) * pad * 0.6;
          ctx.drawImage(forest, ox, oy);
          for (const b of banks) {
            ctx.globalAlpha = b.a;
            ctx.drawImage(fog, b.x - b.r, b.y - b.r * 0.4, b.r * 2, b.r * 0.8);
          }
          for (const f of flakes) {
            ctx.globalAlpha = 0.8;
            const sz = f.r * 3;
            ctx.drawImage(soft, f.x - sz / 2, f.y - sz / 2, sz, sz);
          }
          ctx.globalAlpha = 1;
        },
      };
    },

    rain(env, opts) {
      const drops = [];
      const n = Math.round((env.w * env.h) / 5000 * env.density);
      const angle = 0.18;
      const make = (anyY) => ({
        x: rand(-env.h * angle, env.w),
        y: anyY ? rand(-env.h, env.h) : rand(-200, -20),
        len: rand(10, 26),
        v: rand(9, 16),
        a: rand(0.15, 0.4),
      });
      for (let i = 0; i < n; i++) drops.push(make(true));
      const ripples = [];
      let flash = 0;
      let nextFlash = rand(9000, 20000);
      return {
        step(dt, e) {
          for (const d of drops) {
            d.y += d.v * dt;
            d.x += d.v * angle * dt;
            if (d.y > e.h) {
              if (ripples.length < 60 && Math.random() < 0.35) ripples.push({ x: d.x, y: e.h - rand(2, 40), r: 1, a: 0.4 });
              Object.assign(d, make(false));
            }
          }
          for (let i = ripples.length - 1; i >= 0; i--) {
            const r = ripples[i];
            r.r += 0.6 * dt;
            r.a -= 0.012 * dt;
            if (r.a <= 0) ripples.splice(i, 1);
          }
          if (!opts.reduced) {
            nextFlash -= dt * 16.67;
            if (nextFlash <= 0) { flash = 1; nextFlash = rand(12000, 26000); }
            flash = Math.max(0, flash - 0.03 * dt);
          }
        },
        draw(ctx, e) {
          ctx.lineWidth = 1;
          ctx.lineCap = 'round';
          for (const d of drops) {
            ctx.strokeStyle = `rgba(190,220,240,${d.a})`;
            ctx.beginPath();
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(d.x - d.len * angle, d.y - d.len);
            ctx.stroke();
          }
          for (const r of ripples) {
            ctx.strokeStyle = `rgba(190,220,240,${r.a})`;
            ctx.beginPath();
            ctx.ellipse(r.x, r.y, r.r * 2, r.r * 0.5, 0, 0, TAU);
            ctx.stroke();
          }
          if (flash > 0) {
            ctx.fillStyle = `rgba(220,235,255,${flash * flash * 0.14})`;
            ctx.fillRect(0, 0, e.w, e.h);
          }
        },
      };
    },
  };

  /* ---------------------------------------------------------------- engine */

  const Effects = {
    canvas: null,
    ctx: null,
    type: 'none',
    system: null,
    enabled: true,
    intensity: 1,
    running: false,
    last: 0,
    env: { w: 0, h: 0, t: 0, density: 1, pointer: { x: 0, y: 0, wind: 0, active: false } },
    reducedQuery: window.matchMedia('(prefers-reduced-motion: reduce)'),

    init(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.resize();
      let resizeTimer = null;
      window.addEventListener('resize', () => {
        this.resize();
        this.renderFrame(0);
        clearTimeout(resizeTimer); // rebuild particle fields once the user stops dragging
        resizeTimer = setTimeout(() => this.rebuild(), 180);
      });
      document.addEventListener('visibilitychange', () => this.sync());
      this.reducedQuery.addEventListener('change', () => { this.rebuild(); this.sync(); });
      let lastX = null;
      window.addEventListener('pointermove', (ev) => {
        const p = this.env.pointer;
        p.x = ev.clientX;
        p.y = ev.clientY;
        p.active = true;
        if (lastX !== null) p.wind = Math.max(-1.5, Math.min(1.5, p.wind + (ev.clientX - lastX) * 0.004));
        lastX = ev.clientX;
      });
      window.addEventListener('pointerleave', () => { this.env.pointer.active = false; lastX = null; });
    },

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      this.dpr = dpr;
      this.env.w = window.innerWidth;
      this.env.h = window.innerHeight;
      this.canvas.width = Math.round(this.env.w * dpr);
      this.canvas.height = Math.round(this.env.h * dpr);
    },

    get reduced() { return this.reducedQuery.matches; },

    set(type, { enabled = this.enabled, intensity = this.intensity } = {}) {
      this.type = systems[type] ? type : 'none';
      this.enabled = enabled;
      this.intensity = intensity;
      this.rebuild();
      this.sync();
    },

    rebuild() {
      this.env.density = Math.max(0.1, this.intensity);
      this.system = this.enabled ? systems[this.type](this.env, { reduced: this.reduced }) : systems.none();
      this.canvas.dataset.effect = this.enabled ? this.type : 'off';
      this.renderFrame(0);
    },

    sync() {
      const shouldRun = this.enabled && this.type !== 'none' && !document.hidden && !this.reduced;
      if (shouldRun && !this.running) {
        this.running = true;
        this.last = performance.now();
        requestAnimationFrame((t) => this.loop(t));
      } else if (!shouldRun) {
        this.running = false;
        this.renderFrame(0); // still frame (reduced motion) or clear (off)
      }
    },

    loop(now) {
      if (!this.running) return;
      const dt = Math.min(3, (now - this.last) / 16.67);
      this.last = now;
      this.env.pointer.wind *= 0.96;
      this.renderFrame(dt, now);
      requestAnimationFrame((t) => this.loop(t));
    },

    renderFrame(dt, now = performance.now()) {
      const { ctx } = this;
      if (!ctx) return;
      this.env.t = now;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.env.w, this.env.h);
      if (!this.system) return;
      if (dt) this.system.step(dt, this.env);
      this.system.draw(ctx, this.env);
    },

    types: Object.keys(systems),
  };

  window.AuraEffects = Effects;
})();
