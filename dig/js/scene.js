// The tunnel: a cartoon cross-section of the earth, drawn in code on one canvas. A miner digs a
// horizontal tunnel to the right; each answer is one dig. It never reads or changes game rules:
// render.js hands it effects (fx.effectFor) and the metres to show, and it animates them.
//
// - Rock is procedural cobbles, seeded per tile so it never shimmers, rendered once into cached
//   tile canvases (with each neighbour's overlapping pebbles, so tiles join without seams).
//   Zones (config ROCK_ZONES) make it darker and denser the further the tunnel goes.
// - One requestAnimationFrame loop runs only while something moves, then stops.
// - Particles are capped (CONFIG.maxParticles).
// - `reduced` (prefers-reduced-motion): no swing, shake, flash, flying debris or scrolling; the
//   face and camera jump, ore fades in, the miner simply takes his final pose.
// - `strip` mode draws the whole finished tunnel, static, for the summary screen.

import { CONFIG, FX_TIMING, TIERS, TUNNEL_STYLE } from './config.js';
import { zoneAt, TUNNEL_START } from './fx.js';
import { drawOre, drawGlow, drawSparkle, drawQuestion, drawLantern, drawMiner, POSES, blendPose, drawSign, hexA } from './art.js';

const clamp01 = t => Math.max(0, Math.min(1, t));
const easeOut = t => 1 - (1 - clamp01(t)) ** 3;
const easeIn = t => clamp01(t) ** 2;
const easeOutBack = t => { t = clamp01(t); const c = 1.7; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
const lerp = (a, b, t) => a + (b - a) * t;
const TILE = 3;               // tunnel heights per cached rock tile (wide)
const TILE_H = 10;            // and high
const MINER_BACK = 0.42;      // the miner's feet stand this far behind the face

// Seeded random numbers (mulberry32).
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth 1-D noise in -1..1 for the hand-drawn wobble of the tunnel outline.
function wobble(x, seed) {
  const i = Math.floor(x), f = x - i;
  const h = n => rng(n * 7919 + seed * 104729)() * 2 - 1;
  const t = (1 - Math.cos(f * Math.PI)) / 2;
  return h(i) * (1 - t) + h(i + 1) * t;
}

// A wobbly closed blob (pebbles, rubble) of `n` points.
function blob(ctx, x, y, rx, ry, rand, n = 7) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const k = 0.8 + 0.35 * rand();
    pts.push([x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k]);
  }
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n], r = pts[(i + 2) % n];
    if (i === 0) ctx.moveTo((p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    ctx.quadraticCurveTo(q[0], q[1], (q[0] + r[0]) / 2, (q[1] + r[1]) / 2);
  }
  ctx.closePath();
}

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}

export class Tunnel {
  constructor(canvas, { reduced = false, now = () => performance.now(), getBand = null, strip = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.reduced = reduced;
    this.now = now;
    this.getBand = getBand;
    this.strip = strip;
    this.running = false;
    this.frames = 0;
    this.tiles = new Map();
    // Resolution cap. Drawing is limited by fill rate on slow phones, so if digs run below ~45 fps
    // the cap steps down (2 → 1.5 → 1.25 → 1) and stays down for the session.
    this.maxScale = 2;
    this.slow = [];
    this.reset();
  }

  setReduced(reduced) { this.reduced = reduced; this.particles = []; this.redraw(); }

  // A new run: a short starting tunnel at the foot of the entry shaft.
  reset() {
    this.segments = [];
    this.face = TUNNEL_START;
    this.effect = null; this.seg = null; this.t0 = 0;
    this.particles = []; this.spawned = {};
    this.metres = 0; this.metresNext = 0;
    this.redraw();
    this.warm();
  }

  // Play one result's dig from now. `metres` is the distance to show once it lands.
  play(effect, metres) {
    this.finishCurrent();
    const x0 = this.face, x1 = x0 + (effect.fx.advance || 0);
    this.seg = { index: this.segments.length, key: effect.key, effect, x0, x1 };
    this.segments.push(this.seg);
    this.effect = effect;
    this.metresNext = metres;
    this.t0 = this.now();
    this.particles = []; this.spawned = {};
    this.start();
  }

  // The next prompt: the miner gets ready again (the tunnel stays as dug).
  next() {
    this.finishCurrent();
    this.effect = null; this.seg = null;
    this.particles = []; this.spawned = {};
    this.redraw();
    this.warm();
  }

  // Jump the current dig to its end (Enter after the guard skips the rest).
  skip() {
    if (this.effect) this.t0 = Math.min(this.t0, this.now() - this.effect.durationMs - FX_TIMING.painitePulseMs);
    this.particles = []; this.spawned = { all: true };
    this.redraw();
  }

  finishCurrent() {
    if (this.seg) this.face = this.seg.x1;
    this.metres = this.metresNext;
  }

  // Draws a finished run (summary): segments from fx.tunnelSegments, the final metres.
  showFinished(segments, metres) {
    this.segments = segments.map(s => ({ ...s }));
    this.face = segments.length ? segments[segments.length - 1].x1 : TUNNEL_START;
    this.metres = this.metresNext = metres;
    this.effect = null; this.seg = null; this.particles = [];
    this.draw(this.now());
  }

  busy(now) {
    if (this.particles.length) return true;
    if (!this.effect) return false;
    const extra = this.effect.fx.celebrate === 'painite' && !this.reduced ? FX_TIMING.painitePulseMs : 0;
    return now - this.t0 < this.effect.durationMs + extra;
  }

  start() {
    if (this.running || typeof requestAnimationFrame !== 'function') { this.redraw(); return; }
    this.running = true;
    this.last = this.now();
    let first = true;
    const frame = () => {
      const now = this.now();
      const dt = Math.min(0.05, (now - this.last) / 1000);
      if (!first) this.adapt(now - this.last);
      first = false;
      this.last = now;
      this.update(now, dt);
      this.draw(now);
      if (this.busy(now)) requestAnimationFrame(frame);
      else { this.running = false; this.draw(now); this.warm(); }
    };
    requestAnimationFrame(frame);
  }

  redraw() { if (!this.running) this.draw(this.now()); }

  adapt(frameMs) {
    if (this.maxScale <= 1) return;
    this.slow.push(frameMs);
    if (this.slow.length < 12) return;
    const avg = this.slow.reduce((a, b) => a + b, 0) / this.slow.length;
    this.slow = [];
    if (avg > 22) this.maxScale = this.maxScale > 1.5 ? 1.5 : this.maxScale > 1.25 ? 1.25 : 1;
  }

  // ── Geometry ───────────────────────────────────────────────────────────────────────────────
  layout() {
    const c = this.canvas;
    const r = c.getBoundingClientRect();
    const dpr = Math.min(this.maxScale, globalThis.devicePixelRatio || 1);
    const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    let U, ceil, camX;
    if (this.strip) {
      const end = this.face + 0.9;
      U = Math.min(H * 0.55, W / (end + 0.7));
      ceil = (H - U) / 2 + U * 0.12;   // centred, with room above for the numbered badges
      camX = -0.6;
    } else {
      const band = this.getBand ? this.getBand() : { top: 0, height: r.height };
      const bandTop = band.top * dpr, bandH = band.height * dpr;
      U = bandH * 0.58;
      ceil = bandTop + bandH * 0.33;   // room above for the result label
      camX = Math.max(-0.7, this.faceAt(this.now()) - (W / U) * 0.62);
    }
    return { W, H, dpr, U, ceil, floor: ceil + U, camX };
  }

  sx(g, x) { return (x - g.camX) * g.U; }

  // Where the face is at time `now` during a dig.
  faceAt(now) {
    const s = this.seg;
    if (!s) return this.face;
    const e = now - this.t0;
    if (this.reduced) return e >= FX_TIMING.revealMs ? s.x1 : s.x0;
    return lerp(s.x0, s.x1, easeOut((e - FX_TIMING.impactMs) / FX_TIMING.advanceMs));
  }

  // ── Rock tiles (cached) ────────────────────────────────────────────────────────────────────
  pebblesFor(tileIndex, U, H) {
    const zone0 = zoneAt((tileIndex + 0.5) * TILE);
    const rand = rng(tileIndex * 2654435761 + 97);
    const count = Math.round(zone0.pebbles * TILE * (H / U) / 3);
    const list = [];
    for (let i = 0; i < count; i++) {
      const px = rand();
      const zone = zoneAt((tileIndex + px) * TILE);
      const r = U * (0.07 + 0.13 * rand()) * (30 / zone.pebbles) ** 0.35;
      list.push({ x: px * TILE * U, y: rand() * H, rx: r * (1 + 0.4 * rand()), ry: r * (0.75 + 0.3 * rand()), shade: rand(), seed: (rand() * 1e9) | 0, zone });
    }
    return list;
  }

  tileSize(g) { return String(Math.round(g.U)); }

  tile(i, g) {
    // Tiles are built for one size (key). After a resize, old tiles are drawn scaled while
    // anything animates; warm() rebuilds them at the new size once the scene is idle.
    const key = this.tileSize(g);
    let c = this.tiles.get(i);
    if (c && (c.key === key || this.running)) return c;
    const w = Math.ceil(TILE * g.U), th = Math.ceil(TILE_H * g.U);
    c = makeCanvas(w, th);
    c.key = key;
    const ctx = c.getContext('2d');
    // the base colour blends continuously along the tunnel, so tiles meet without a step
    const fill = ctx.createLinearGradient(0, 0, w, 0);
    for (let k = 0; k <= 4; k++) fill.addColorStop(k / 4, zoneAt((i + k / 4) * TILE).base);
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, w, th);
    // neighbours' pebbles (left, right, and wrapped top and bottom) are drawn too, so tiles join
    for (const j of [i - 1, i, i + 1]) for (const dy of [-th, 0, th]) {
      const dx = (j - i) * TILE * g.U;
      for (const p of this.pebblesFor(j, g.U, th)) {
        if (p.x + dx + p.rx * 1.2 < 0 || p.x + dx - p.rx * 1.2 > w) continue;
        if (p.y + dy + p.ry * 1.2 < 0 || p.y + dy - p.ry * 1.2 > th) continue;
        blob(ctx, p.x + dx, p.y + dy, p.rx, p.ry, rng(p.seed));
        ctx.fillStyle = p.shade < 0.33 ? p.zone.base : p.zone.pebble;
        ctx.fill();
        ctx.lineWidth = Math.max(1, g.U * 0.018);
        ctx.strokeStyle = p.zone.edge;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,240,210,0.12)';
        ctx.beginPath(); ctx.ellipse(p.x + dx - p.rx * 0.25, p.y + dy - p.ry * 0.3, p.rx * 0.35, p.ry * 0.2, -0.4, 0, Math.PI * 2); ctx.fill();
      }
    }
    this.tiles.delete(i);
    this.tiles.set(i, c);
    if (this.tiles.size > 40) this.tiles.delete(this.tiles.keys().next().value);
    return c;
  }

  // Renders the rock tiles the next dig could scroll into, one per idle moment, so a dig never
  // has to build tiles mid-animation (that is what costs frames on slow phones).
  warm() {
    clearTimeout(this.warmTimer);
    const g = this.geo;
    if (!g || this.strip) return;
    const maxAdvance = Math.max(...TIERS.map(t => t.fx.advance || 0));
    const from = Math.floor(g.camX / TILE) - 1;
    const to = Math.ceil((Math.max(-0.7, this.face + maxAdvance - (g.W / g.U) * 0.62) + g.W / g.U) / TILE) + 1;
    const step = () => {
      if (this.running) { this.warmTimer = setTimeout(step, 200); return; }
      for (let i = from; i <= to; i++) {
        const t = this.tiles.get(i);
        if (!t || t.key !== this.tileSize(g)) { this.tile(i, g); this.warmTimer = setTimeout(step, 30); return; }
      }
    };
    this.warmTimer = setTimeout(step, 60);
  }

  // ── Update (particles) ─────────────────────────────────────────────────────────────────────
  add(p) { if (this.particles.length < CONFIG.maxParticles) this.particles.push({ age: 0, delay: 0, ...p }); }

  spawnOnce(key, fn) {
    if (this.spawned[key] || this.spawned.all) return;
    this.spawned[key] = true;
    if (!this.reduced) fn();
  }

  update(now, dt) {
    const g = this.geo;
    const ef = this.effect;
    if (!g) return;
    if (ef) {
      const e = now - this.t0;
      const { U } = g;
      const face = this.faceAt(now);
      const fx = this.sx(g, face), mid = g.ceil + U * 0.5;
      const zone = zoneAt(face);
      if (e >= FX_TIMING.impactMs && (ef.kind === 'tier' || ef.key === 'miss')) {
        this.spawnOnce('chips', () => {
          const n = ef.kind === 'tier' ? ef.fx.chips : 5;
          for (let i = 0; i < n; i++) {
            const a = Math.PI * (0.75 + 0.5 * Math.random());
            const v = U * (1.5 + 2.5 * Math.random());
            this.add({ kind: 'chip', x: fx, y: mid + (Math.random() - 0.5) * U * 0.7, vx: Math.cos(a) * v, vy: Math.sin(a) * v - U, life: 0.8, size: U * (0.05 + 0.07 * Math.random()), color: Math.random() < 0.5 ? zone.pebble : zone.base, floor: g.floor - U * 0.03 });
          }
        });
      }
      if (ef.key === 'ambiguous' && e >= FX_TIMING.impactMs) {
        this.spawnOnce('sparks', () => {
          for (let i = 0; i < 8; i++) {
            const a = Math.PI * (0.6 + 0.8 * Math.random());
            this.add({ kind: 'spark', x: fx, y: mid - U * 0.1, vx: Math.cos(a) * U * 3, vy: Math.sin(a) * U * 3, life: 0.25 + 0.15 * Math.random(), size: U * 0.06, color: '#ffe27a' });
          }
        });
        if (e >= FX_TIMING.revealMs) this.spawnOnce('dust', () => {
          for (let i = 0; i < ef.fx.dust; i++) {
            this.add({ kind: 'dust', x: fx + U * 0.05, y: mid + (Math.random() - 0.5) * U * 0.8, vx: -U * (0.1 + 0.4 * Math.random()), vy: U * (0.3 + 0.5 * Math.random()), life: 0.9, delay: Math.random() * 0.3, size: U * (0.03 + 0.04 * Math.random()), color: '#cdb08a', floor: g.floor - U * 0.02 });
          }
        });
      }
      if (e >= FX_TIMING.revealMs && ef.kind === 'tier') {
        this.spawnOnce('sparkles', () => {
          for (let i = 0; i < ef.fx.sparkles; i++) {
            this.add({ kind: 'sparkle', x: fx + U * (-0.3 + 1.2 * Math.random()), y: g.ceil + U * (-0.2 + 1.3 * Math.random()), vx: 0, vy: -U * 0.08, life: 0.6 + 0.5 * Math.random(), delay: Math.random() * 1.0, size: U * (0.05 + 0.08 * Math.random()), color: ef.fx.celebrate === 'painite' ? '#ffc2d6' : '#ffffff' });
          }
        });
        if (ef.fx.celebrate === 'painite') this.spawnOnce('embers', () => {
          for (let i = 0; i < 22; i++) {
            this.add({ kind: 'ember', x: fx + U * (0.1 + 0.8 * Math.random()), y: g.floor - U * 0.1 * Math.random(), vx: (Math.random() - 0.5) * U * 0.2, vy: -U * (0.3 + 0.5 * Math.random()), life: 1.5 + Math.random(), delay: Math.random() * 1.4, size: U * (0.02 + 0.03 * Math.random()), color: '#ff5d8f' });
          }
        });
      }
      if (ef.key === 'miss' && e >= FX_TIMING.revealMs) {
        this.spawnOnce('rocks', () => {
          for (let i = 0; i < ef.fx.rocks; i++) {
            this.add({ kind: 'rock', x: fx - U * (0.1 + 1.2 * Math.random()), y: g.ceil + U * 0.05, vx: 0, vy: U * Math.random(), life: 1.6, delay: Math.random() * 0.3, size: U * (0.06 + 0.08 * Math.random()), color: Math.random() < 0.5 ? zone.pebble : zone.edge, floor: g.floor - U * (0.04 + 0.06 * Math.random()) });
          }
        });
      }
    }
    for (const p of this.particles) {
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.age += dt;
      if (p.kind === 'chip' || p.kind === 'rock' || p.kind === 'dust') p.vy += g.U * (p.kind === 'dust' ? 2 : 9) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.floor && p.y > p.floor) { p.y = p.floor; p.vy = 0; p.vx *= 0.6; }
    }
    this.particles = this.particles.filter(p => p.delay > 0 || p.age < p.life);
  }

  // ── Drawing ────────────────────────────────────────────────────────────────────────────────
  draw(now) {
    const g = this.layout();
    if (g.U < 4 || g.W < 4 || g.H < 4) return;   // hidden (display: none) or not laid out yet
    this.geo = g;
    this.frames++;
    const { ctx } = this;
    const { W, H, U } = g;
    const ef = this.effect;
    const e = ef ? now - this.t0 : 0;
    const face = this.strip ? this.face : this.faceAt(now);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (ef && ef.key === 'miss' && !this.reduced) {
      const k = (e - FX_TIMING.revealMs) / 350;
      if (k >= 0 && k < 1) {
        const amp = ef.fx.shake * g.dpr * (1 - k);
        ctx.translate(Math.sin(e * 0.09) * amp, Math.cos(e * 0.11) * amp * 0.6);
      }
    }

    // Rock: cached tiles.
    const first = Math.floor(g.camX / TILE) - 1, last = Math.ceil((g.camX + W / U) / TILE);
    // tiles have a fixed height (TILE_H tunnel heights), stacked to fill the canvas, so the cache
    // survives the play screen changing height
    const th = Math.ceil(TILE_H * U);
    const y0 = ((((g.ceil - U * 4.5) % th) + th) % th) - th;
    for (let i = first; i <= last; i++) {
      const t = this.tile(i, g), x = Math.floor(this.sx(g, i * TILE));
      for (let y = y0; y < H; y += th) ctx.drawImage(t, x, y, Math.ceil(TILE * U), th);
    }

    // Ore exposed in the rock (behind the cavity, so the cut edge shows them half embedded).
    for (const s of this.segments) this.drawDeposit(g, s, s === this.seg ? e : Infinity);

    this.drawCavity(g, face);
    for (const s of this.segments) this.drawMarks(g, s, s === this.seg ? e : Infinity, face);

    // Lanterns hung along the tunnel; the light fights the dark of deeper rock.
    const lit = this.lanternLevel(e);
    const lanterns = [];
    for (let x = 1.1; x < face - 0.7; x += 3.2) lanterns.push(x);
    if (!lanterns.length) lanterns.push(0.5);
    for (const x of lanterns) {
      const lx = this.sx(g, x);
      if (lx < -U || lx > W + U) continue;
      ctx.strokeStyle = '#2a1a0c'; ctx.lineWidth = Math.max(1, U * 0.015);
      ctx.beginPath(); ctx.moveTo(lx, g.ceil); ctx.lineTo(lx, g.ceil + U * 0.12); ctx.stroke();
      drawLantern(ctx, lx, g.ceil + U * 0.25, U * 0.11, lit);
    }

    // The distance marker behind the miner.
    const signX = face - MINER_BACK - 0.95;
    if (signX > 0.35 || this.strip) drawSign(ctx, this.sx(g, Math.max(0.6, signX)), g.floor, U * 0.32, `${this.metresShown(e)} m`);

    // Lighting, then the miner on top so he stays readable.
    this.drawLighting(g, face, lanterns, lit);
    drawMiner(ctx, this.sx(g, face - MINER_BACK), g.floor, U * 0.8, this.poseAt(e), { lamp: lit });

    if (ef) this.drawCelebration(g, e, face);
    this.drawParticles();
    if (this.strip) this.drawBadges(g);
    ctx.restore();
  }

  metresShown(e) {
    if (this.strip || !this.effect) return this.metres;
    return e >= FX_TIMING.revealMs ? this.metresNext : this.metres;
  }

  lanternLevel(e) {
    const ef = this.effect;
    if (!ef || ef.key !== 'timeout') return 1;
    if (this.reduced) return lerp(1, 0.3, easeOut(e / 600));
    if (e > 800) return 0.3;
    const flick = Math.sin(e * 0.06) * Math.sin(e * 0.023);
    return Math.max(0.12, 0.75 - e / 2000 + 0.3 * flick);
  }

  // Darkness with pools of light (lanterns and the headlamp), through a reused mask canvas.
  drawLighting(g, face, lanterns, lit) {
    if (this.strip) return;
    const dark = Math.min(0.9, zoneAt(face).dark + (1 - lit) * 0.55);
    if (dark < 0.02) return;
    const { W, H } = g;
    // Light is soft, so the mask is drawn at a quarter of the resolution and scaled up: much cheaper.
    const Q = 4, mw = Math.ceil(W / Q), mh = Math.ceil(H / Q), U = g.U / Q;
    if (!this.mask || this.mask.width !== mw || this.mask.height !== mh) this.mask = makeCanvas(mw, mh);
    const m = this.mask.getContext('2d');
    const sx = x => this.sx(g, x) / Q, ceil = g.ceil / Q;
    m.globalCompositeOperation = 'source-over';
    m.clearRect(0, 0, mw, mh);
    m.fillStyle = `rgba(10,5,0,${dark})`;
    m.fillRect(0, 0, mw, mh);
    m.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r, a) => {
      const gr = m.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      m.fillStyle = gr; m.fillRect(x - r, y - r, r * 2, r * 2);
    };
    for (const x of lanterns) hole(sx(x), ceil + U * 0.3, U * 1.6 * Math.max(0.2, lit), 0.95);
    hole(sx(face - 0.1), ceil + U * 0.45, U * 1.3 * Math.max(0.2, lit), 0.9);   // the headlamp on the face
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.drawImage(this.mask, 0, 0, W, H);
  }

  drawCavity(g, face) {
    const { ctx } = this;
    const { U, ceil, floor } = g;
    const left = Math.max(g.camX - 0.5, 0.15);
    const step = 0.2;
    // the entry shaft down from the surface (off the top of the view), with a ladder
    const sl = this.sx(g, 0.05), sr = this.sx(g, 0.95);
    if (sr > 0) {
      ctx.fillStyle = TUNNEL_STYLE.cavityDeep;
      ctx.fillRect(sl, -10, sr - sl, floor + 10);
      ctx.strokeStyle = TUNNEL_STYLE.outline; ctx.lineWidth = Math.max(1.5, U * 0.025);
      ctx.beginPath(); ctx.moveTo(sl, -10); ctx.lineTo(sl, floor); ctx.moveTo(sr, -10); ctx.lineTo(sr, ceil); ctx.stroke();
      ctx.strokeStyle = '#6b4520'; ctx.lineWidth = Math.max(2, U * 0.03);
      const lx1 = this.sx(g, 0.3), lx2 = this.sx(g, 0.65);
      ctx.beginPath(); ctx.moveTo(lx1, -10); ctx.lineTo(lx1, floor); ctx.moveTo(lx2, -10); ctx.lineTo(lx2, floor);
      for (let y = floor - U * 0.15; y > -10; y -= U * 0.2) { ctx.moveTo(lx1, y); ctx.lineTo(lx2, y); }
      ctx.stroke();
    }
    // the tunnel: a wobbly roof, a flat floor and a rounded face
    ctx.beginPath();
    ctx.moveTo(this.sx(g, left), floor);
    for (let x = left; x <= face - 0.25; x += step) ctx.lineTo(this.sx(g, x), ceil + wobble(x * 2.3, 3) * U * 0.05);
    const fx = this.sx(g, face);
    ctx.bezierCurveTo(fx + U * 0.12, ceil - U * 0.02, fx + U * 0.22, ceil + U * 0.35, fx + U * 0.18, ceil + U * 0.6);
    ctx.bezierCurveTo(fx + U * 0.14, ceil + U * 0.85, fx + U * 0.08, floor, fx - U * 0.05, floor);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, ceil, 0, floor);
    grad.addColorStop(0, TUNNEL_STYLE.cavityDeep); grad.addColorStop(0.35, TUNNEL_STYLE.cavity); grad.addColorStop(1, TUNNEL_STYLE.cavity);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = Math.max(2, U * 0.03); ctx.strokeStyle = TUNNEL_STYLE.outline; ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fillStyle = TUNNEL_STYLE.floor;
    ctx.fillRect(this.sx(g, left), floor - U * 0.07, fx - this.sx(g, left), U * 0.07);
    ctx.lineWidth = Math.max(1.5, U * 0.02);
    ctx.beginPath(); ctx.moveTo(this.sx(g, left), floor - U * 0.07); ctx.lineTo(fx, floor - U * 0.07); ctx.stroke();
  }

  // Ore pieces in the rock of a dug stretch; a diamond wall; a painite crystal pocket.
  drawDeposit(g, s, e) {
    if (s.effect.kind !== 'tier') return;
    const R = FX_TIMING.revealMs;
    if (e < R) return;
    const { ctx } = this;
    const { U, ceil, floor } = g;
    const k = clamp01((e - R) / 260);
    const scale = this.reduced ? 1 : easeOutBack(k);
    const fx = s.effect.fx, shape = fx.shape;
    const rank = TIERS.findIndex(t => t.id === s.key);
    const rand = rng(s.index * 7349 + 11);
    ctx.save();
    ctx.globalAlpha = this.reduced ? k : 1;
    if (fx.celebrate === 'painite') {
      // a glowing pocket opened just past the face, lined with crystals
      const cx = this.sx(g, s.x1 + 0.45), cy = ceil + U * 0.5;
      const pulse = this.reduced || e === Infinity ? 1 : 0.8 + 0.2 * Math.sin(Math.min(e - R, FX_TIMING.painitePulseMs) * 0.0075);
      const pg = ctx.createRadialGradient(cx, cy, 0, cx, cy, U * 0.7);
      pg.addColorStop(0, `rgba(255,120,170,${0.9 * pulse})`); pg.addColorStop(0.6, '#7a1030'); pg.addColorStop(1, '#3a0614');
      ctx.fillStyle = pg;
      ctx.beginPath(); ctx.ellipse(cx, cy, U * 0.62 * scale, U * 0.66 * scale, 0, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = Math.max(2, U * 0.03); ctx.strokeStyle = '#2a0610'; ctx.stroke();
      for (let i = 0; i < fx.ores; i++) {
        const a = (i / fx.ores) * Math.PI * 2 + 0.3;
        ctx.save();
        ctx.translate(cx + Math.cos(a) * U * 0.5 * scale, cy + Math.sin(a) * U * 0.54 * scale);
        ctx.rotate(a - Math.PI / 2);
        drawOre(ctx, 'crystal', 0, 0, U * (0.15 + 0.05 * rand()) * scale);
        ctx.restore();
      }
      drawOre(ctx, 'crystal', cx, cy, U * 0.26 * scale);
    } else if (fx.celebrate === 'diamond') {
      // a wall of diamonds: the face breaks through into packed gems
      const n = fx.ores, cols = 5, rows = Math.ceil(n / cols);
      for (let i = 0; i < n; i++) {
        const c = i % cols, r = Math.floor(i / cols);
        const x = s.x1 - 0.1 + (c + 0.5 + (rand() - 0.5) * 0.4) * (1.2 / cols);
        const y = ceil - U * 0.28 + (r + 0.5 + (rand() - 0.5) * 0.4) * (U * 1.5 / rows);
        ctx.save(); ctx.translate(this.sx(g, x), y); ctx.rotate((rand() - 0.5) * 0.7); ctx.scale(scale, scale);
        drawOre(ctx, 'gem', 0, 0, U * (0.1 + 0.05 * rand()));
        ctx.restore();
      }
      for (let i = 0; i < 6; i++) {   // and a few along the cut walls
        const x = lerp(s.x0, s.x1, rand());
        const y = i % 2 ? ceil - U * (0.02 + 0.08 * rand()) : floor + U * (0.04 + 0.1 * rand());
        ctx.save(); ctx.translate(this.sx(g, x), y); ctx.rotate((rand() - 0.5) * 0.7); ctx.scale(scale, scale);
        drawOre(ctx, 'gem', 0, 0, U * 0.09); ctx.restore();
      }
    } else {
      for (let i = 0; i < fx.ores; i++) {
        let x, y;
        if (i % 3 === 2) { x = s.x1 + 0.12 + 0.12 * rand(); y = ceil + U * (0.25 + 0.5 * rand()); }   // in the new face
        else {
          x = lerp(s.x0, s.x1, (i + 0.5) / fx.ores + (rand() - 0.5) * 0.2);
          y = i % 3 === 0 ? ceil - U * (0.0 + 0.1 * rand()) : floor + U * (0.03 + 0.1 * rand());
        }
        ctx.save(); ctx.translate(this.sx(g, x), y); ctx.rotate((rand() - 0.5) * 1.2); ctx.scale(scale, scale);
        drawOre(ctx, shape, 0, 0, U * (0.08 + 0.012 * rank + 0.03 * rand()));
        ctx.restore();
      }
    }
    ctx.restore();
  }

  // Rubble from a cave-in on the floor; a crack and "?" marks from an ambiguous answer.
  drawMarks(g, s, e, face) {
    const { ctx } = this;
    const { U, ceil, floor } = g;
    const R = FX_TIMING.revealMs;
    if (s.key === 'miss' && (this.reduced || this.spawned.all || e > R + 1400 || e === Infinity)) {
      const rand = rng(s.index * 31 + 5);
      const zone = zoneAt(s.x1);
      ctx.save();
      ctx.globalAlpha = this.reduced && e !== Infinity ? clamp01((e - R) / 300) : 1;
      for (let i = 0; i < 7; i++) {
        const x = this.sx(g, s.x1 - MINER_BACK - 0.55 + rand() * 0.7), y = floor - U * (0.05 + 0.08 * (i % 3));
        blob(ctx, x, y, U * (0.08 + 0.05 * rand()), U * (0.06 + 0.03 * rand()), rand);
        ctx.fillStyle = i % 2 ? zone.pebble : zone.base; ctx.fill();
        ctx.lineWidth = Math.max(1, U * 0.018); ctx.strokeStyle = zone.edge; ctx.stroke();
      }
      ctx.restore();
    }
    if (s.key === 'ambiguous' && e >= FX_TIMING.impactMs && Math.abs(s.x1 - face) < 0.01) {
      const done = this.reduced || this.strip || e === Infinity;
      const x = this.sx(g, s.x1) + U * 0.16;
      ctx.save();
      ctx.globalAlpha = done ? 1 : clamp01((e - FX_TIMING.impactMs) / 200);
      ctx.strokeStyle = 'rgba(40,20,5,0.8)'; ctx.lineWidth = Math.max(1.5, U * 0.025);
      ctx.beginPath(); ctx.moveTo(x - U * 0.05, ceil + U * 0.2); ctx.lineTo(x + U * 0.02, ceil + U * 0.35); ctx.lineTo(x - U * 0.03, ceil + U * 0.5); ctx.lineTo(x + U * 0.03, ceil + U * 0.7); ctx.stroke();
      ctx.restore();
      if (e >= R) {
        const q = done ? 1 : clamp01((e - R) / 250);
        const bob = done ? 0 : Math.sin((e - R) * 0.008) * U * 0.03;
        drawQuestion(ctx, x + U * 0.25, ceil + U * 0.25 + bob, U * 0.18, q);
        drawQuestion(ctx, x + U * 0.42, ceil + U * 0.5 - bob, U * 0.14, q);
      }
    }
  }

  drawCelebration(g, e, face) {
    const ef = this.effect;
    if (ef.kind !== 'tier' || e < FX_TIMING.revealMs) return;
    const { ctx } = this;
    const { U, ceil } = g;
    const R = FX_TIMING.revealMs;
    const fx = this.sx(g, face) + U * 0.3, cy = ceil + U * 0.5;
    drawGlow(ctx, fx, cy, U * (0.8 + 0.8 * ef.fx.glow), ef.color, ef.fx.glow * clamp01((e - R) / 300) * 0.8);
    if (this.reduced) return;
    if (ef.fx.celebrate === 'diamond' && e < R + 450) {
      // a soft, local burst of light (never a full-screen flash)
      const f = 1 - (e - R) / 450;
      const fl = ctx.createRadialGradient(fx, cy, 0, fx, cy, U * 1.8);
      fl.addColorStop(0, `rgba(255,255,255,${0.6 * f})`); fl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = fl; ctx.fillRect(fx - U * 1.8, cy - U * 1.8, U * 3.6, U * 3.6);
    }
    if (ef.fx.celebrate === 'painite') {
      const k = easeOut((e - R) / 600);
      ctx.save();
      ctx.translate(this.sx(g, this.seg.x1 + 0.45), cy);
      ctx.rotate(Math.min(e, FX_TIMING.painitePulseMs) * 0.0003);
      ctx.fillStyle = `rgba(255,93,143,${0.14 * k})`;
      for (let i = 0; i < 9; i++) {
        ctx.rotate((Math.PI * 2) / 9);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-U * 0.18, -U * 2.2); ctx.lineTo(U * 0.18, -U * 2.2); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  }

  poseAt(e) {
    const ef = this.effect;
    const P = POSES;
    if (this.strip) return this.segments.some(s => s.effect.fx.celebrate) ? P.cheer : P.idle;
    if (!ef) return P.idle;
    const I = FX_TIMING.impactMs, R = FX_TIMING.revealMs;
    const final = { miss: P.flinch, ambiguous: P.idle, timeout: P.slump }[ef.key]
      || (ef.fx.celebrate === 'diamond' ? P.cheer : ef.fx.celebrate === 'painite' ? P.amazed : P.idle);
    if (this.reduced) return ef.key === 'ambiguous' && e < R + 600 ? P.recoil : final;
    if (ef.key === 'timeout') return blendPose(P.idle, P.slump, easeOut(e / 600));
    if (e < I * 0.45) return blendPose(P.idle, P.windup, easeOut(e / (I * 0.45)));
    if (e < I) return blendPose(P.windup, P.strike, easeIn((e - I * 0.45) / (I * 0.55)));
    if (ef.key === 'ambiguous') {
      if (e < I + 180) return blendPose(P.strike, P.recoil, easeOut((e - I) / 180));
      return blendPose(P.recoil, P.idle, easeOut((e - R) / 600));
    }
    if (ef.key === 'miss') return e < R ? P.strike : blendPose(P.strike, P.flinch, easeOut((e - R) / 200));
    // a dig: step forward after the face, then settle (or celebrate)
    const walk = clamp01((e - I) / FX_TIMING.advanceMs);
    const base = blendPose(P.strike, P.idle, easeOut(walk));
    if (walk < 1) base.stride = Math.sin(walk * Math.PI * 2 * Math.max(1, ef.fx.advance)) * (1 - walk);
    if (final === P.idle || e < R + 300) return base;
    return blendPose(base, final, easeOut((e - R - 300) / 250));
  }

  drawParticles() {
    const { ctx } = this;
    for (const p of this.particles) {
      if (p.delay > 0) continue;
      const fade = 1 - p.age / p.life;
      if (p.kind === 'sparkle') drawSparkle(ctx, p.x, p.y, p.size * (0.6 + 0.4 * Math.sin(p.age * 12)), Math.max(0, Math.sin(Math.PI * p.age / p.life)), p.color);
      else if (p.kind === 'ember' || p.kind === 'dust') {
        ctx.fillStyle = hexA(p.color, (p.kind === 'dust' ? 0.7 : 0.85) * fade);
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'spark') {
        ctx.strokeStyle = hexA(p.color, fade); ctx.lineWidth = Math.max(1.5, p.size * 0.4); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.stroke();
      } else {
        if (!p.seed) p.seed = (Math.random() * 1e9) | 0;
        blob(ctx, p.x, p.y, p.size, p.size * 0.8, rng(p.seed), 5);
        ctx.fillStyle = p.color; ctx.fill();
        ctx.lineWidth = Math.max(1, p.size * 0.2); ctx.strokeStyle = 'rgba(40,20,5,0.7)'; ctx.stroke();
      }
    }
  }

  // Summary strip: a numbered badge over each answer's place in the tunnel.
  drawBadges(g) {
    const { ctx } = this;
    const { U, ceil } = g;
    const stacks = new Map();
    for (const s of this.segments) {
      const x = s.x1 > s.x0 ? (s.x0 + s.x1) / 2 : s.x1;
      const key = x.toFixed(2);
      const stack = stacks.get(key) || 0;
      stacks.set(key, stack + 1);
      const r = Math.max(7 * g.dpr, U * 0.12);
      const px = this.sx(g, x) + stack * r * 2.2, py = ceil - U * 0.3;
      ctx.fillStyle = s.effect.color; ctx.strokeStyle = '#2a1a0c'; ctx.lineWidth = Math.max(1.5, g.dpr);
      ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.font = `700 ${Math.round(r * 1.2)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(2, r * 0.25); ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.fillStyle = '#fff';
      ctx.strokeText(String(s.index + 1), px, py + r * 0.05); ctx.fillText(String(s.index + 1), px, py + r * 0.05);
    }
  }
}
