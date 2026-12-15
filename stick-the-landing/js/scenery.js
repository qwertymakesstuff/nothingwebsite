// Phase 7: paints the layered background from backdrop.js, the weather, the foreground and the
// terrain textures. Canvas only; it reads the camera and never touches the game.
//
// Caches (all offscreen canvases, rebuilt on a resize, a theme change or a quality change):
//   sky      the gradient, the sun or moon glow and the still stars, one full-screen image
//   layers   each parallax layer drawn once into a strip a little wider than the screen; the strip
//            is redrawn only when the camera has moved past its margin (rarely: far layers move
//            slowly). A replay's zoom scales the strips instead of redrawing them.
//   sprites  clouds and foreground pieces
//   textures one small repeating tile per (texture kind, colour), used as a pattern
// Per frame only the moving details are drawn: twinkling stars, clouds, aircraft, birds, blinking
// windows and beacons, crane hooks, sea glints and the weather particles (capped).

import { buildScene, rng, blinkOn, pulse, foregroundAlpha } from './backdrop.js';

export const QUALITIES = ['high', 'low'];
export const REF_CAM_Y = 1.94;   // the live camera's height above a spawn on the ground (render.js)
const TAU = Math.PI * 2;

// '#rrggbb' or 'rgba(...)' -> [r, g, b, a]
export function parseColor(c) {
  if (c[0] === '#') {
    const n = c.length === 4 ? c.slice(1).split('').map(x => x + x).join('') : c.slice(1, 7);
    return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16), 1];
  }
  const m = c.match(/[\d.]+/g).map(Number);
  return [m[0], m[1], m[2], m[3] ?? 1];
}
export const mix = (a, b, t) => {
  const A = parseColor(a), B = parseColor(b);
  const v = A.map((x, i) => x + (B[i] - x) * t);
  return `rgba(${Math.round(v[0])}, ${Math.round(v[1])}, ${Math.round(v[2])}, ${v[3].toFixed(3)})`;
};

// ── Terrain textures ──────────────────────────────────────────────────────────
// A tile is TEX_PX pixels for TEX_M metres, drawn from a seeded generator so it is the same every
// time. Each kind adds its own grain on top of the solid's colour.
export const TEX_PX = 160, TEX_M = 1.2;
export const TEXTURES = {
  soil(g, r, n) { speckle(g, r, n, 420, 1.6, 'rgba(0,0,0,0.16)'); speckle(g, r, n, 160, 1.4, 'rgba(255,255,255,0.08)'); pebbles(g, r, n, 10, 'rgba(0,0,0,0.12)'); },
  grass(g, r, n) { for (let i = 0; i < 260; i++) { const x = r() * n, y = r() * n; g.fillStyle = r() < 0.5 ? 'rgba(0,40,0,0.16)' : 'rgba(255,255,200,0.12)'; g.fillRect(x, y, 1.6, 4 + r() * 7); } },
  tar(g, r, n) { speckle(g, r, n, 600, 1.2, 'rgba(255,255,255,0.10)'); speckle(g, r, n, 200, 2, 'rgba(0,0,0,0.18)'); },
  brick(g, r, n) { g.fillStyle = 'rgba(0,0,0,0.10)'; for (let y = 0; y < n; y += n / 8) { g.fillRect(0, y, n, 1.5); for (let x = ((y / (n / 8)) % 2) * n / 8; x < n; x += n / 4) g.fillRect(x, y, 1.5, n / 8); } speckle(g, r, n, 300, 1.3, 'rgba(0,0,0,0.10)'); speckle(g, r, n, 120, 1.3, 'rgba(255,230,210,0.10)'); },
  concrete(g, r, n) { blotch(g, r, n, 6, 'rgba(0,0,0,0.035)'); speckle(g, r, n, 500, 1.1, 'rgba(0,0,0,0.10)'); speckle(g, r, n, 200, 1.1, 'rgba(255,255,255,0.09)'); },
  metal(g, r, n) { for (let y = 0; y < n; y += 2) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${(0.03 + r() * 0.05).toFixed(3)})`; g.fillRect(0, y, n, 1); } speckle(g, r, n, 60, 1.4, 'rgba(0,0,0,0.12)'); },
  wood(g, r, n) { for (let y = 2; y < n; y += 5 + r() * 6) { g.strokeStyle = `rgba(60,30,10,${(0.08 + r() * 0.1).toFixed(3)})`; g.lineWidth = 1 + r(); g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= n; x += 16) g.lineTo(x, y + Math.sin(x * 0.05 + y) * 1.5); g.stroke(); } },
  rock(g, r, n) { blotch(g, r, n, 10, 'rgba(0,0,0,0.06)'); blotch(g, r, n, 5, 'rgba(255,255,255,0.04)'); speckle(g, r, n, 300, 1.5, 'rgba(0,0,0,0.12)'); cracks(g, r, n, 4); },
  snow(g, r, n) { speckle(g, r, n, 260, 1.5, 'rgba(120,150,200,0.12)'); speckle(g, r, n, 120, 1.2, 'rgba(255,255,255,0.4)'); },
  regolith(g, r, n) { speckle(g, r, n, 700, 1.2, 'rgba(0,0,0,0.12)'); speckle(g, r, n, 260, 1.2, 'rgba(255,255,255,0.10)'); for (let i = 0; i < 6; i++) { const x = r() * n, y = r() * n, rr = 3 + r() * 8; g.strokeStyle = 'rgba(0,0,0,0.15)'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, rr, 0, TAU); g.stroke(); g.strokeStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); g.arc(x - 1, y - 1, rr, Math.PI, Math.PI * 1.6); g.stroke(); } },
  sand(g, r, n) { speckle(g, r, n, 900, 1.1, 'rgba(0,0,0,0.10)'); speckle(g, r, n, 300, 1.1, 'rgba(255,255,255,0.12)'); },
  sawdust(g, r, n) { for (let i = 0; i < 400; i++) { g.fillStyle = r() < 0.5 ? 'rgba(120,70,20,0.18)' : 'rgba(255,240,200,0.18)'; g.fillRect(r() * n, r() * n, 2 + r() * 3, 1); } },
  fabric(g, r, n) { g.fillStyle = 'rgba(0,0,0,0.07)'; for (let i = 0; i < n; i += 4) { g.fillRect(i, 0, 1, n); g.fillRect(0, i, n, 1); } speckle(g, r, n, 80, 1.2, 'rgba(255,255,255,0.08)'); },
};
function speckle(g, r, n, count, size, c) { g.fillStyle = c; for (let i = 0; i < count; i++) g.fillRect(r() * n, r() * n, size, size); }
function blotch(g, r, n, count, c) { g.fillStyle = c; for (let i = 0; i < count; i++) { const x = r() * n, y = r() * n, rr = 8 + r() * 26; for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) { g.beginPath(); g.ellipse(x + dx, y + dy, rr, rr * 0.6, r() * 3, 0, TAU); g.fill(); } } }
function pebbles(g, r, n, count, c) { g.fillStyle = c; for (let i = 0; i < count; i++) { g.beginPath(); g.ellipse(r() * n, r() * n, 2 + r() * 3, 1.5 + r() * 2, 0, 0, TAU); g.fill(); } }
function cracks(g, r, n, count) { g.strokeStyle = 'rgba(0,0,0,0.16)'; g.lineWidth = 1; for (let i = 0; i < count; i++) { let x = r() * n, y = r() * n; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (r() - 0.5) * 30; y += r() * 14; g.lineTo(x, y); } g.stroke(); } }

// ── The painter ───────────────────────────────────────────────────────────────
export class Scenery {
  // makeCanvas(w, h): an offscreen canvas (document.createElement in the browser; a stub in tests)
  constructor(makeCanvas) {
    this.makeCanvas = makeCanvas;
    this.theme = null;
    this.scene = null;
    this.quality = 'high';
    this.caches = new Map();     // layer index -> { canvas, x0, sc, w, h }
    this.sky = null;
    this.patterns = new Map();
    this.weather = [];
    this.sprites = { clouds: [], fg: [] };
    this.key = '';
    this.camPrev = null;
  }

  setTheme(theme, quality) {
    if (this.theme === theme && this.quality === quality) return;
    if (this.theme !== theme) { this.scene = buildScene(theme); this.patterns.clear(); }
    this.theme = theme;
    this.quality = quality;
    this.key = '';                 // rebuild the sized caches at the next draw
    this.weather = [];
  }

  get high() { return this.quality === 'high'; }
  // the layers drawn at this quality (Low drops the ones marked `detail`)
  get layers() { return this.scene.layers.filter(L => this.high || !L.detail); }

  // The scale a layer moves at: a replay's zoom moves near layers more than far ones.
  layerScale(L, v) { return (v.s / v.zoom) * (1 + (v.zoom - 1) * L.factor); }
  // Distant layers are drawn smaller: a layer's content is scaled by its depth (or its `size`).
  depth(L) { return L.size ?? (0.5 + 0.8 * L.factor); }
  // Pixels per metre of a layer's content.
  contentScale(L, v) { return this.layerScale(L, v) * this.depth(L); }
  // Where the layer's base line sits: `base` m above the ground line as seen from a camera at the
  // usual standing height (REF_CAM_Y), moving with the camera by its factor.
  baseY(L) { return L.base - REF_CAM_Y * (1 - L.factor); }

  // Rebuilds the caches that depend on the canvas size.
  ensure(v) {
    const key = `${v.W}x${v.H}|${Math.round(v.s / v.zoom)}|${this.quality}`;
    if (key === this.key) return;
    this.key = key;
    this.caches.clear();
    this.buildSky(v);
    this.buildSprites(v);
  }

  buildSky(v) {
    const sc = this.theme.scene, res = 1;   // copied 1:1 every frame (scaling a full-screen image is slow)
    const w = Math.max(1, Math.round(v.W * res)), h = Math.max(1, Math.round(v.H * res));
    const cv = this.makeCanvas(w, h), g = cv.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, h);
    for (const [at, c] of sc.sky.stops) grad.addColorStop(at, c);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    const r = rng(sc.seed * 31 + 5);
    this.stars = [];
    for (let i = 0; i < (sc.sky.stars || 0); i++) {
      const st = { x: r(), y: r() * 0.75, size: 0.6 + r() * 1.4, a: 0.35 + r() * 0.65, period: 1.5 + r() * 3, phase: r() };
      if (i % 5 === 0) this.stars.push(st);   // every fifth star twinkles (drawn per frame)
      else { g.fillStyle = `rgba(255, 255, 255, ${st.a.toFixed(2)})`; g.fillRect(st.x * w, st.y * h, st.size * res * (v.dpr || 1), st.size * res * (v.dpr || 1)); }
    }
    const gl = sc.sky.glow;
    if (gl) {
      const x = gl.x * w, y = gl.y * h, rr = gl.r * w;
      if (gl.halo) {
        const hg = g.createRadialGradient(x, y, rr * 0.5, x, y, rr * 6);
        hg.addColorStop(0, gl.halo); hg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        g.fillStyle = hg; g.fillRect(x - rr * 6, y - rr * 6, rr * 12, rr * 12);
      }
      g.fillStyle = gl.color;
      g.beginPath(); g.arc(x, y, rr, 0, TAU); g.fill();
      if (gl.earth) { // land on the far planet, and its night side
        g.save(); g.beginPath(); g.arc(x, y, rr, 0, TAU); g.clip();
        g.fillStyle = '#4fbf7a';
        for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(x + (r() - 0.5) * rr * 1.4, y + (r() - 0.5) * rr * 1.4, rr * (0.2 + r() * 0.3), rr * (0.12 + r() * 0.2), r() * 3, 0, TAU); g.fill(); }
        g.fillStyle = 'rgba(255, 255, 255, 0.5)';
        g.beginPath(); g.ellipse(x, y - rr * 0.85, rr * 0.7, rr * 0.18, 0, 0, TAU); g.fill();
        g.fillStyle = 'rgba(0, 5, 20, 0.55)';
        g.beginPath(); g.arc(x + rr * 0.55, y + rr * 0.15, rr * 1.05, 0, TAU); g.fill();
        g.restore();
      } else if (gl.y < 0.4 && sc.sky.stars) { // a moon: a few soft craters
        g.fillStyle = 'rgba(0, 0, 0, 0.07)';
        for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(x + (r() - 0.5) * rr, y + (r() - 0.5) * rr, rr * (0.12 + r() * 0.18), 0, TAU); g.fill(); }
      }
    }
    this.sky = { canvas: cv, w, h };
  }

  buildSprites(v) {
    const sc = this.theme.scene, s = v.s / v.zoom;
    const r = rng(sc.seed * 53 + 9);
    this.sprites.clouds = [];
    const cl = sc.sky.clouds;
    if (cl) for (let i = 0; i < cl.count; i++) {
      const wm = cl.size * (1 + r() * 1.2), hm = cl.size * (cl.flat ? 0.22 : 0.5);
      const w = Math.max(2, Math.round(wm * s * 0.6)), h = Math.max(2, Math.round(hm * s * 0.6 * 2));
      const cv = this.makeCanvas(w, h), g = cv.getContext('2d');
      g.fillStyle = cl.color;
      // a flat base and round tops, all inside the sprite
      g.beginPath(); g.ellipse(w / 2, h * 0.68, w * 0.46, h * (cl.flat ? 0.2 : 0.18), 0, 0, TAU); g.fill();
      const n = cl.flat ? 2 : 3 + Math.floor(r() * 2);
      for (let k = 0; k < n; k++) {
        const rr = h * (cl.flat ? 0.16 : 0.2 + r() * 0.14), cx = w * (0.25 + 0.5 * (n === 1 ? 0.5 : k / (n - 1))) + (r() - 0.5) * w * 0.08;
        g.beginPath(); g.ellipse(cx, h * 0.66 - rr * 0.55, Math.min(rr * (cl.flat ? 2.4 : 1.25), cx, w - cx), rr, 0, 0, TAU); g.fill();
      }
      this.sprites.clouds.push({ canvas: cv, w, h, x: r() * 60, y: cl.y[0] + r() * (cl.y[1] - cl.y[0]), speed: cl.speed * (0.6 + r() * 0.8) });
    }
    this.sprites.fg = [];
    const F = this.scene.foreground;
    if (F) {
      const fs = this.fgScale(v);
      for (const it of F.items) {
        const w = Math.max(2, Math.ceil((it.w + 0.2) * fs)), h = Math.max(2, Math.ceil((it.h + 0.4) * fs));
        const cv = this.makeCanvas(w, h), g = cv.getContext('2d');
        g.setTransform(fs, 0, 0, -fs, 0.1 * fs, it.h * fs + 0.2 * fs);
        paint(g, it.prims, 0);
        this.sprites.fg.push({ canvas: cv, w, h, it });
      }
    }
  }

  // foreground pieces stay small: at most 11% of the canvas height
  fgScale(v) {
    const F = this.scene.foreground, s = v.s / v.zoom;
    const tallest = Math.max(0.5, ...F.items.map(i => i.h));
    return Math.min(s * 1.0, (v.H * 0.11) / tallest);
  }

  // A layer's strip: redrawn when the camera leaves it (or the size changed).
  cache(i, L, v) {
    const sL = (v.s / v.zoom) * this.depth(L);   // strips are drawn at the unzoomed scale
    // full resolution: at the usual zoom the strip is then copied 1:1 (the fast path), never scaled
    const res = 1;   // (Low saves its pixels through a smaller canvas: Renderer.resize)
    const sc = sL * res;
    const cx = (v.camX * L.factor) / this.depth(L), halfW = v.W / 2 / sL;
    let c = this.caches.get(i);
    const lo = cx - halfW * 1.05, hi = cx + halfW * 1.05;   // a replay's zoom only narrows the view
    if (c && c.sc === sc && lo >= c.x0 && hi <= c.x0 + c.wm) return c;
    const margin = halfW * 0.5;
    const x0 = cx - halfW - margin, wm = 2 * (halfW + margin);
    const hm = L.top - L.bottom;
    const w = Math.max(1, Math.ceil(wm * sc)), h = Math.max(1, Math.ceil(hm * sc));
    const canvas = c && c.canvas.width === w && c.canvas.height === h ? c.canvas : this.makeCanvas(w, h);
    const g = canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, w, h);
    g.setTransform(sc, 0, 0, -sc, -x0 * sc, L.top * sc);
    for (let k = Math.floor(x0 / L.span); k * L.span < x0 + wm; k++) paint(g, L.prims, k * L.span);
    if (this.high && L.haze) { // a fade to the haze colour at the layer's foot
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalCompositeOperation = 'source-atop';
      const hg = g.createLinearGradient(0, 0, 0, h);
      hg.addColorStop(0, 'rgba(0,0,0,0)'); hg.addColorStop(1, L.haze);
      g.fillStyle = hg; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'source-over';
    }
    c = { canvas, x0, wm, sc, h: hm };
    this.caches.set(i, c);
    return c;
  }

  // layer x (m) -> screen x; layer y (m above the base) -> screen y
  lx(L, v, x) { return (x * this.depth(L) - v.camX * L.factor) * this.layerScale(L, v) + v.W / 2; }
  ly(L, v, y) { return v.cy - (this.baseY(L) + y * this.depth(L) - v.camY * L.factor) * this.layerScale(L, v); }

  // the sky, the clouds and every parallax layer, far to near
  drawBack(ctx, v) {
    this.ensure(v);
    const sc = this.theme.scene, t = v.t;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.sky.canvas, 0, 0);
    // twinkling stars
    for (const st of this.stars) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(st.a * (0.35 + 0.65 * pulse(st, t))).toFixed(2)})`;
      const z = st.size * (v.dpr || 1);
      ctx.fillRect(st.x * v.W, st.y * v.H, z, z);
    }
    // clouds drift slowly and barely move with the camera
    for (const c of this.sprites.clouds) {
      const span = 60, sx = (((c.x + t * c.speed - v.camX * 0.03) % span) + span) % span;
      const x = (sx / span) * (v.W + c.w * 2) - c.w, y = c.y * v.H - c.h / 2;
      ctx.drawImage(c.canvas, x, y);
    }
    if (this.high) this.drawFlyers(ctx, v, sc);
    this.layers.forEach((L, i) => {
      const c = this.cache(i, L, v);
      const s = this.contentScale(L, v), k = s / c.sc;
      const x = this.lx(L, v, c.x0), y = this.ly(L, v, L.top);
      if (Math.abs(k - 1) < 1e-6) ctx.drawImage(c.canvas, Math.round(x), Math.round(y));   // 1:1, whole pixels
      else ctx.drawImage(c.canvas, x, y, c.canvas.width * k, c.canvas.height * k);         // a replay's zoom
      const bottom = y + c.canvas.height * k;
      if ((i === 0 || L.fill) && bottom < v.H) { ctx.fillStyle = L.color; ctx.fillRect(0, bottom - 1, v.W, v.H - bottom + 1); }
      this.drawLife(ctx, v, L, s);
    });
  }

  // calls fn(screenX) for each repeat of layer x that is on screen
  repeats(L, v, x, pad, fn) {
    const s = this.contentScale(L, v), cx = (v.camX * L.factor) / this.depth(L), half = v.W / 2 / s + pad;
    for (let k = Math.ceil((cx - half - x) / L.span); x + k * L.span <= cx + half; k++) fn(this.lx(L, v, x + k * L.span));
  }

  // blinking windows, beacons, crane hooks and sea glints
  drawLife(ctx, v, L, s) {
    const t = v.t;
    for (const b of L.blink) {
      if (!this.high) break;
      ctx.fillStyle = blinkOn({ ...b, duty: 0.7 }, t) ? b.on : b.off;
      const y = this.ly(L, v, b.y + b.h);
      this.repeats(L, v, b.x, 1, x => ctx.fillRect(x, y, b.w * s, b.h * s));
    }
    for (const b of L.beacons) {
      const on = b.soft ? 0.45 + 0.55 * pulse(b, t) : (blinkOn({ ...b, duty: 0.25 }, t) ? 1 : 0.12);
      const y = this.ly(L, v, b.y), r = Math.max(1.5, 0.06 * s);
      ctx.fillStyle = b.c;
      ctx.globalAlpha = on;
      this.repeats(L, v, b.x, 1, x => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); if (this.high && on > 0.5) { ctx.globalAlpha = on * 0.25; ctx.beginPath(); ctx.arc(x, y, r * 3, 0, TAU); ctx.fill(); ctx.globalAlpha = on; } });
      ctx.globalAlpha = 1;
    }
    for (const h of L.hooks) {
      const u = 0.5 - 0.5 * Math.cos(TAU * (t / h.period + h.phase));
      const hx = h.x0 + (h.x1 - h.x0) * u, drop = h.drop * (0.75 + 0.25 * Math.sin(TAU * (t / (h.period * 0.7) + h.phase)));
      const y0 = this.ly(L, v, h.y), y1 = this.ly(L, v, h.y - drop);
      ctx.fillStyle = h.c; ctx.strokeStyle = h.c; ctx.lineWidth = Math.max(1, 0.03 * s);
      this.repeats(L, v, hx, 5, x => {
        ctx.fillRect(x - 0.15 * s, y0, 0.3 * s, 0.1 * s);
        ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke();
        ctx.fillRect(x - 0.12 * s, y1, 0.24 * s, 0.14 * s);
      });
    }
    if (L.shimmer.length) {
      for (const g of L.shimmer) {
        const a = pulse(g, t);
        if (a < 0.35) continue;
        ctx.fillStyle = g.c;
        ctx.globalAlpha = (a - 0.35) / 0.65;
        const y = this.ly(L, v, g.y);
        this.repeats(L, v, g.x + Math.sin(t * 0.3 + g.phase * 6) * 0.3, 2, x => ctx.fillRect(x, y, g.w * s, Math.max(1, 0.035 * s)));
      }
      ctx.globalAlpha = 1;
    }
  }

  // aircraft lights crossing the sky and the odd bird
  drawFlyers(ctx, v, sc) {
    const t = v.t, r = rng(sc.seed * 97);
    for (let i = 0; i < (sc.sky.aircraft || 0); i++) {
      const period = 70 + r() * 40, ph = r(), y = (0.08 + r() * 0.2) * v.H;
      const u = ((t / period + ph) % 1) * 1.3 - 0.15, x = u * v.W;
      const on = ((t * 1.1 + ph * 7) % 1) < 0.15;
      ctx.fillStyle = on ? '#ff4040' : 'rgba(255, 255, 255, 0.85)';
      const z = Math.max(2, (v.dpr || 1) * 1.6);
      ctx.fillRect(x, y, z, z);
      if (on) { ctx.fillStyle = 'rgba(255, 255, 255, 0.9)'; ctx.fillRect(x - 6 * z, y + z, z, z); }
    }
    const nb = sc.sky.birds || 0;
    if (nb) {
      ctx.strokeStyle = 'rgba(30, 30, 50, 0.55)';
      ctx.lineWidth = Math.max(1, (v.dpr || 1) * 1.2);
      ctx.beginPath();
      for (let i = 0; i < nb; i++) {
        const period = 28 + r() * 20, ph = r(), y0 = (0.12 + r() * 0.25) * v.H, dir = r() < 0.5 ? 1 : -1;
        const u = ((t / period + ph) % 1) * 1.6 - 0.3;
        if (u < -0.05 || u > 1.05) continue;
        const x = dir > 0 ? u * v.W : (1 - u) * v.W, y = y0 + Math.sin(t * 0.7 + ph * 9) * 8;
        const w = 7 * (v.dpr || 1), flap = Math.sin(t * 9 + ph * 20) * 0.6 * w;
        ctx.moveTo(x - w, y - flap); ctx.lineTo(x, y); ctx.lineTo(x + w, y - flap);
      }
      ctx.stroke();
    }
  }

  // Weather: screen-space particles, capped by the theme's count. Off on Low and in tests that
  // do not ask for it. Moves a little against the camera so it reads as part of the scene.
  drawWeather(ctx, v, dt) {
    const W = this.theme.scene.weather;
    if (!W || !this.high) return;
    if (!this.weather.length || this.weather.W !== v.W || this.weather.H !== v.H) this.weather = this.makeWeather(W, v);
    const P = this.weather, d = v.dpr || 1;
    const dx = this.camPrev ? (v.camX - this.camPrev.x) * v.s * 0.6 : 0, dy = this.camPrev ? (v.camY - this.camPrev.y) * v.s * 0.6 : 0;
    this.camPrev = { x: v.camX, y: v.camY };
    const wrap = (p, m) => { if (p.x < -m) p.x += v.W + 2 * m; else if (p.x > v.W + m) p.x -= v.W + 2 * m; if (p.y > v.H + m) p.y -= v.H + 2 * m; else if (p.y < -m) p.y += v.H + 2 * m; };
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const t = v.t;
    if (W.kind === 'rain') {
      ctx.strokeStyle = W.color; ctx.lineWidth = Math.max(1, d); ctx.beginPath();
      for (const p of P) { p.x += p.vx * dt - dx; p.y += p.vy * dt + dy; wrap(p, 40); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.02); }
      ctx.stroke();
    } else if (W.kind === 'haze') {
      for (const p of P) {
        p.x += p.vx * dt - dx * 0.3; wrap(p, p.w);
        if (!p.sprite) {   // each band is drawn once, then copied (a gradient fill per frame is slow)
          const w = Math.max(1, Math.round(p.w)), h = Math.max(1, Math.round(p.h * 2));
          p.sprite = this.makeCanvas(w, h);
          const g = p.sprite.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, h);
          gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, W.color); gr.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gr; g.fillRect(0, 0, w, h);
          g.globalCompositeOperation = 'destination-in';   // soft ends too, so no band has a hard edge
          const gx = g.createLinearGradient(0, 0, w, 0);
          gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(0.3, '#000'); gx.addColorStop(0.7, '#000'); gx.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = gx; g.fillRect(0, 0, w, h);
          g.globalCompositeOperation = 'source-over';
        }
        ctx.drawImage(p.sprite, Math.round(p.x - p.w / 2), Math.round(p.y - p.h));
      }
    } else {
      const colors = Array.isArray(W.color) ? W.color : [W.color];
      for (let ci = 0; ci < colors.length; ci++) {
        ctx.fillStyle = colors[ci];
        if (W.kind === 'snow') ctx.beginPath();      // one path for all the flakes of a colour
        for (let i = ci; i < P.length; i += colors.length) {
          const p = P[i];
          p.x += (p.vx + Math.sin(t * p.f + p.ph) * p.sway) * dt - dx; p.y += p.vy * dt + dy; wrap(p, 20);
          if (W.kind === 'confetti') { const w = p.size * Math.abs(Math.cos(t * p.f * 2 + p.ph)); ctx.fillRect(p.x - w / 2, p.y, Math.max(1, w), p.size * 0.6); }
          else if (W.kind === 'snow') { ctx.moveTo(p.x + p.size / 2, p.y); ctx.arc(p.x, p.y, p.size / 2, 0, TAU); }
          else ctx.fillRect(p.x, p.y, p.size, p.size);
        }
        if (W.kind === 'snow') ctx.fill();
      }
    }
  }

  makeWeather(W, v) {
    const r = rng(this.theme.scene.seed * 13 + 3), d = v.dpr || 1, P = [];
    for (let i = 0; i < W.count; i++) {
      const p = { x: r() * v.W, y: r() * v.H, ph: r() * TAU, f: 0.5 + r() * 1.5 };
      if (W.kind === 'rain') Object.assign(p, { vx: -60 * d, vy: (700 + r() * 300) * d });
      else if (W.kind === 'snow') Object.assign(p, { vx: -10 * d, vy: (25 + r() * 35) * d, sway: 18 * d, size: (2 + r() * 3) * d });
      else if (W.kind === 'dust') Object.assign(p, { vx: (25 + r() * 35) * d, vy: (r() - 0.5) * 10 * d, sway: 10 * d, size: (1 + r() * 2) * d });
      else if (W.kind === 'motes') Object.assign(p, { vx: 8 * d, vy: (-6 + r() * 4) * d, sway: 12 * d, size: (1.5 + r() * 1.5) * d });
      else if (W.kind === 'confetti') Object.assign(p, { vx: 6 * d, vy: (30 + r() * 30) * d, sway: 25 * d, size: (4 + r() * 3) * d });
      else if (W.kind === 'haze') Object.assign(p, { vx: (6 + r() * 8) * d, w: v.W * (0.5 + r() * 0.6), h: v.H * (0.04 + r() * 0.06), y: v.H * (0.35 + r() * 0.5) });
      P.push(p);
    }
    P.W = v.W; P.H = v.H;
    return P;
  }

  // Foreground silhouettes along the bottom edge, faded near the protected rectangles.
  drawFront(ctx, v, protect) {
    const F = this.scene.foreground;
    if (!F || !this.sprites.fg.length) return;
    const fs = this.fgScale(v) * (1 + (v.zoom - 1) * 0.5), k = fs / this.fgScale({ ...v, zoom: 1, s: v.s / v.zoom });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const half = v.W / 2 / fs, cx = v.camX * F.factor * (v.s / v.zoom) / fs;
    const shownAt = [];
    for (const sp of this.sprites.fg) {
      for (let n = Math.ceil((cx - half - sp.it.x - sp.it.w - 2) / F.span); sp.it.x + n * F.span <= cx + half + 1; n++) {
        const x = (sp.it.x + n * F.span - cx) * fs + v.W / 2 - 0.1 * fs, w = sp.w * k, h = sp.h * k, y = v.H - h + 0.2 * fs;
        const a = foregroundAlpha({ x0: x, y0: y, x1: x + w, y1: v.H }, protect, v.W * 0.02, v.W * 0.09);
        if (a <= 0.01) continue;
        ctx.globalAlpha = a * 0.95;
        ctx.drawImage(sp.canvas, x, y, w, h);
        shownAt.push(a);
      }
    }
    ctx.globalAlpha = 1;
    return shownAt;
  }

  // A repeating texture for a terrain colour (null on Low: flat colours).
  // A texture fill, drawn in world units. The tile is generated at about the size it appears on
  // screen (texScale: canvas pixels per metre, set by the renderer), so filling with it samples
  // close to 1:1 rather than shrinking a large tile every frame.
  pattern(ctx, kind, color) {
    if (!kind || !TEXTURES[kind] || !ctx.createPattern || !this.high) return null;   // Low: flat fills
    const tint = this.theme.scene?.light?.tint;
    const px = Math.max(48, Math.min(320, Math.round(TEX_M * (this.texScale || TEX_PX / TEX_M))));
    const key = `${kind}|${color}|${tint}|${px}`;
    let p = this.patterns.get(key);
    if (p !== undefined) return p;
    if (this.patterns.size > 64) this.patterns.clear();   // sizes change only on a resize
    const cv = this.makeCanvas(px, px), g = cv.getContext('2d');
    g.fillStyle = tint ? mix(color, tint, 0.08) : color;
    g.fillRect(0, 0, px, px);
    let h = 0; for (const ch of `${kind}|${color}|${tint}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    TEXTURES[kind](g, rng(h), px);
    p = ctx.createPattern(cv, 'repeat');
    if (p && p.setTransform && typeof DOMMatrix !== 'undefined') p.setTransform(new DOMMatrix().scale(TEX_M / px, -TEX_M / px));
    this.patterns.set(key, p);
    return p;
  }
}

// draws primitives (metres) with an x offset, in whatever transform the context has
export function paint(g, prims, ox) {
  for (const p of prims) {
    if (p.t === 'rect') { g.fillStyle = p.c; g.fillRect(p.x + ox, p.y, p.w, p.h); }
    else if (p.t === 'circ') { g.fillStyle = p.c; g.beginPath(); g.arc(p.x + ox, p.y, p.r, 0, TAU); g.fill(); }
    else if (p.t === 'poly') {
      g.fillStyle = p.c; g.beginPath();
      for (let i = 0; i < p.p.length; i += 2) (i ? g.lineTo(p.p[i] + ox, p.p[i + 1]) : g.moveTo(p.p[i] + ox, p.p[i + 1]));
      g.closePath(); g.fill();
    } else if (p.t === 'line' && p.p.length) {
      g.strokeStyle = p.c; g.lineWidth = p.lw; g.beginPath();
      for (let i = 0; i < p.p.length; i += 2) ((p.seg ? i % 4 === 0 : i === 0) ? g.moveTo(p.p[i] + ox, p.p[i + 1]) : g.lineTo(p.p[i] + ox, p.p[i + 1]));
      g.stroke();
    }
  }
}
