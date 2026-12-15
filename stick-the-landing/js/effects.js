// Phase 7: flip effects, drawn in world coordinates by render.js. They only ever read the game
// (positions, events) and keep their own particles, so the simulation never sees them.
//
//   dust    a puff at the feet on touchdown, sized by the impact speed, in the surface's colour
//   flash   a soft white glow and a ring on a Perfect
//   burst   sparks for a double or more (stronger with a Perfect)
//   shake   a small camera shake on hard landings and fails (capped; off with reduced motion)

import { rng } from './backdrop.js';

export const MAX_PARTICLES = { high: 220, low: 60 };
export const SHAKE_MAX = 0.12;      // m
export const HARD_LANDING = 6.5;    // m/s: touchdowns harder than this shake the camera

export class Effects {
  constructor() {
    this.parts = [];
    this.rings = [];
    this.shakeA = 0;
    this.time = 0;
    this.r = rng(12345);
    this.quality = 'high';
    this.reduced = false;
  }

  reset() { this.parts.length = 0; this.rings.length = 0; this.shakeA = 0; }

  get cap() { return MAX_PARTICLES[this.quality] || MAX_PARTICLES.low; }

  add(p) { if (this.parts.length < this.cap) this.parts.push(p); }

  // impact: m/s at touchdown; color: the surface's colour; x, y: between the feet
  dust(x, y, impact, color) {
    const n = Math.round(Math.min(28, Math.max(5, impact * 3)) * (this.quality === 'high' ? 1 : 0.4));
    const r = this.r;
    for (let i = 0; i < n; i++) {
      const dir = r() < 0.5 ? -1 : 1, sp = (0.6 + r() * 1.6) * Math.min(1.6, 0.4 + impact / 8);
      this.add({ kind: 'dust', x: x + (r() - 0.5) * 0.3, y: y + 0.02, vx: dir * sp, vy: 0.3 + r() * 0.9 * Math.min(1.5, impact / 6), life: 0.5 + r() * 0.5, age: 0, size: 0.06 + r() * 0.1, color, drag: 3 });
    }
  }

  flash(x, y, strong) {
    this.rings.push({ x, y, age: 0, life: strong ? 0.55 : 0.4, r0: 0.3, r1: strong ? 2.4 : 1.6, glow: strong ? 1 : 0.7 });
  }

  burst(x, y, strong) {
    const r = this.r, n = (strong ? 34 : 20) * (this.quality === 'high' ? 1 : 0.4);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, sp = 2 + r() * (strong ? 5 : 3.5);
      this.add({ kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + 1, life: 0.45 + r() * 0.45, age: 0, size: 0.04 + r() * 0.04, color: strong ? (i % 3 ? '#fff3a0' : '#7dffb0') : '#fff7d0', drag: 2.5, g: -4 });
    }
  }

  shake(amount) {
    if (this.reduced) return;
    this.shakeA = Math.min(SHAKE_MAX, Math.max(this.shakeA, amount));
  }

  // the camera offset for this frame (m)
  get offset() {
    if (this.shakeA < 1e-3) return { x: 0, y: 0 };
    const t = this.time;
    return { x: this.shakeA * Math.sin(t * 71.3) * Math.cos(t * 13.1), y: this.shakeA * Math.cos(t * 59.7) };
  }

  update(dt) {
    this.time += dt;
    this.shakeA *= Math.exp(-dt / 0.09);
    for (const p of this.parts) {
      p.age += dt;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy = p.vy * k + (p.g ?? -1.5) * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    this.parts = this.parts.filter(p => p.age < p.life);
    for (const g of this.rings) g.age += dt;
    this.rings = this.rings.filter(g => g.age < g.life);
  }

  draw(ctx) {
    for (const g of this.rings) {
      const u = g.age / g.life, rr = g.r0 + (g.r1 - g.r0) * Math.sqrt(u);
      ctx.globalAlpha = (1 - u) * 0.5 * g.glow;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(g.x, g.y, rr * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = (1 - u) * 0.9;
      ctx.strokeStyle = '#7dffb0';
      ctx.lineWidth = 0.06 * (1 - u) + 0.01;
      ctx.beginPath(); ctx.arc(g.x, g.y, rr, 0, Math.PI * 2); ctx.stroke();
    }
    for (const p of this.parts) {
      const u = p.age / p.life;
      ctx.globalAlpha = p.kind === 'dust' ? (1 - u) * 0.6 : 1 - u;
      ctx.fillStyle = p.color;
      const z = p.kind === 'dust' ? p.size * (1 + u * 1.5) : p.size;
      if (p.kind === 'dust') { ctx.beginPath(); ctx.arc(p.x, p.y, z, 0, Math.PI * 2); ctx.fill(); }
      else ctx.fillRect(p.x - z / 2, p.y - z / 2, z, z);
    }
    ctx.globalAlpha = 1;
  }
}
