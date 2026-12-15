// Phase 8: drawing buildings, glass and shards. Pure drawing and pure maths: nothing here touches
// the simulation (render.js calls it with what the game or a replay frame says).
//
//   The facade (a building's outer wall facing the camera) is drawn only: no body ever touches it.
//   Its opacity eases between 1 and FADE_MIN:
//     FADE_MIN  while the objective's finish zone is inside the building (every setpiece), from the
//               spawn on, so the room is in view before the glass breaks and the whole time the
//               player is inside; also while the player's torso is inside the building
//     1         otherwise (objectives outside the building fade it back)
//   A replay of an objective uses the same rule, so the facade is already faded on its first frame
//   and the replay camera never looks through an opaque wall.
//
//   Shards: a broken pane throws SHARDS pieces. Where each one is at any moment is a function of
//   the break (pane, tick, where and how fast the body went through, taken from the recorded frames)
//   and of the game time since the break, so a replay draws exactly the same shards as the live
//   attempt. They fall, land on the surface below and lie there until the next spawn.

import { rng } from './backdrop.js';
import { surfaceY } from './levels.js';

export const FADE_MIN = 0.15;        // the facade's opacity when see-through
export const FADE_TIME = 0.16;       // s: the ease's time constant (about 0.5 s from 1 to FADE_MIN)
export const SHARDS = { high: 16, low: 7 };
export const SHARD_G = 9.8;          // m/s² (the shards' own fall; drawing only)
export const SHARD_LIFE = 8;         // s on the floor before they fade

const hash = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; };

// Is the zone inside the building (its centre between the side walls, its surface between the
// floor and the roof)?
export function zoneInside(b, z) {
  const cx = z.x + z.w / 2;
  return cx > b.x && cx < b.x + b.w && z.y >= b.floor - 0.05 && z.y < b.roof;
}

// Is a point inside the building's walls (pad: metres of slack)?
export function pointInside(b, p, pad = 0) {
  return p.x > b.x - pad && p.x < b.x + b.w + pad && p.y > b.floor - pad && p.y < b.roof + pad;
}

// The facade's target opacity. torso: the player's lower torso (live or the replay frame).
export function fadeTarget(b, zone, torso) {
  return zoneInside(b, zone) || (torso && pointInside(b, torso, 0.1)) ? FADE_MIN : 1;
}

// One step of the ease towards the target (snap: start on the target).
export function easeFade(current, target, dt, snap = false) {
  if (snap || current === undefined) return target;
  return target + (current - target) * Math.exp(-dt / FADE_TIME);
}

// A break as the shards need it, from the recorded frames around its tick: the pane, the tick, the
// point the body went through (the middle torso, kept inside the pane) and the torso's velocity.
// rec: a Recorder; i: the frame index of the break tick.
export function breakFromRecord(rec, i, pane) {
  const f = rec.frame(i), p = f.parts.MiddleTorso;
  const q = i > 0 && rec.serialAt(i - 1) === f.serial ? rec.frame(i - 1).parts.MiddleTorso : p;
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  return {
    id: pane.id, tick: f.tick, pane,
    x: cl(p.x, pane.x, pane.x + pane.w), y: cl(p.y, pane.y, pane.y + pane.h),
    vx: (p.x - q.x) * 60, vy: (p.y - q.y) * 60,
  };
}

// The shards of one break at `age` seconds after it: [{ x, y, a, s, alpha }] (s: size in m).
// level: for the surface the shards land on. n: how many (quality).
export function shardsAt(level, brk, age, n = SHARDS.high) {
  const { pane } = brk, r = rng(hash(pane.id) ^ (brk.tick * 2654435761 >>> 0));
  const out = [], flat = pane.w > pane.h;      // a skylight (flat) or a window (upright)
  for (let k = 0; k < n; k++) {
    // where on the pane it starts: spread along the pane, bunched near the break
    const along = (r() - 0.5) * (flat ? pane.w : pane.h) * 0.8;
    const x0 = flat ? Math.max(pane.x, Math.min(pane.x + pane.w, brk.x + along * 0.7)) : pane.x + pane.w / 2;
    const y0 = flat ? pane.y + pane.h / 2 : Math.max(pane.y, Math.min(pane.y + pane.h, brk.y + along * 0.7));
    const vx = brk.vx * (0.35 + r() * 0.3) + (r() - 0.5) * 2.4;
    const vy = brk.vy * (0.3 + r() * 0.3) + (r() - 0.2) * 1.6;
    const spin = (r() - 0.5) * 18, a0 = r() * Math.PI, s = 0.08 + r() * 0.12;
    // the landing: the first surface under the shard's path (found where it would come down)
    const xGuess = x0 + vx * 0.6;
    const floor = surfaceY(level, xGuess, y0 - 0.05) ?? surfaceY(level, x0, y0 - 0.05) ?? (level.killY ?? -10);
    const dy = y0 - floor;
    const tl = dy > 0 ? (vy + Math.sqrt(vy * vy + 2 * SHARD_G * dy)) / SHARD_G : 0;
    const t = Math.min(age, tl);
    const x = x0 + vx * t, y = Math.max(floor + 0.015, y0 + vy * t - 0.5 * SHARD_G * t * t);
    const a = a0 + spin * t;
    const rest = Math.max(0, age - tl);
    const alpha = rest < SHARD_LIFE ? 1 : Math.max(0, 1 - (rest - SHARD_LIFE) / 2);
    if (alpha > 0) out.push({ x, y, a, s, alpha, landed: age >= tl });
  }
  return out;
}

// ── Drawing (world coordinates, y up) ─────────────────────────────────────────

// The room behind the facade: back wall, floor strip, lamps and the furniture of its kind.
export function drawInterior(ctx, b, look, high) {
  const L = { ...look, ...(b.interior || {}) };
  const x0 = b.x + b.t, x1 = b.x + b.w - b.t, y0 = b.floor, y1 = b.roof;
  ctx.fillStyle = L.back;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  if (high) { // the light from above: brighter under the ceiling, darker at the floor
    const g = ctx.createLinearGradient(0, y1, 0, y0);
    g.addColorStop(0, 'rgba(255, 255, 255, 0.10)'); g.addColorStop(1, 'rgba(0, 0, 0, 0.16)');
    ctx.fillStyle = g; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
  // skirting and a dado line
  ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.fillRect(x0, y0, x1 - x0, 0.12);
  ctx.fillRect(x0, y0 + 1.0, x1 - x0, 0.03);
  // a mezzanine's front: a rail along its edge
  if (b.mezzanine) {
    const m = b.mezzanine;
    ctx.fillStyle = L.propEdge;
    ctx.fillRect(m.x, m.y, m.w, 0.04);
    ctx.fillRect(m.x, m.y + 0.95, m.w, 0.05);
    for (let x = m.x + 0.3; x < m.x + m.w; x += 0.5) ctx.fillRect(x, m.y, 0.03, 0.95);
  }
  // props along the back wall (drawn only), per kind
  const r = rng(hash(b.id));
  const props = PROPS[L.kind] || PROPS.office;
  props({ ctx, x0, x1, y0, y1, b, L, r });
  // ceiling lamps every 3 m, with a soft cone on High
  for (let x = x0 + 1.2; x < x1 - 0.6; x += 3) {
    const skip = b.skylight && x > b.skylight[0] - 0.3 && x < b.skylight[1] + 0.3;
    if (skip) continue;
    ctx.fillStyle = L.propEdge;
    ctx.fillRect(x - 0.02, y1 - 0.25, 0.04, 0.25);
    ctx.fillStyle = L.light;
    ctx.fillRect(x - 0.3, y1 - 0.32, 0.6, 0.08);
    if (high) {
      const g = ctx.createLinearGradient(0, y1 - 0.3, 0, y0);
      g.addColorStop(0, hexA(L.light, 0.28)); g.addColorStop(1, hexA(L.light, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(x - 0.3, y1 - 0.32); ctx.lineTo(x + 0.3, y1 - 0.32); ctx.lineTo(x + 1.4, y0); ctx.lineTo(x - 1.4, y0); ctx.closePath(); ctx.fill();
    }
  }
  // daylight through a skylight
  if (b.skylight && high) {
    const [s0, s1] = b.skylight;
    const g = ctx.createLinearGradient(0, y1, 0, y0);
    g.addColorStop(0, 'rgba(255, 255, 240, 0.30)'); g.addColorStop(1, 'rgba(255, 255, 240, 0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(s0, y1); ctx.lineTo(s1, y1); ctx.lineTo(s1 + 0.8, y0); ctx.lineTo(s0 + 0.8, y0); ctx.closePath(); ctx.fill();
  }
}

const hexA = (c, a) => {
  if (c.startsWith('rgba')) return c.replace(/[\d.]+\)$/, `${a})`);
  if (c.startsWith('#') && c.length === 7) { const n = parseInt(c.slice(1), 16); return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`; }
  return c;
};

// Furniture silhouettes, drawn on the back wall (no collision: a desk you can land on is terrain).
const box = (ctx, x, y, w, h, fill, edge) => { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = 0.03; ctx.strokeRect(x, y, w, h); } };
const PROPS = {
  shop({ ctx, x0, x1, y0, y1, L, r }) {   // shelves of goods and a counter
    for (let x = x0 + 0.6; x < x1 - 1.4; x += 2.2) {
      box(ctx, x, y0, 1.2, 2.0, L.propEdge);
      for (let s = 0.4; s < 2; s += 0.5) {
        box(ctx, x + 0.05, y0 + s, 1.1, 0.04, '#00000033');
        for (let i = 0; i < 4; i++) box(ctx, x + 0.1 + i * 0.27, y0 + s + 0.04, 0.18, 0.12 + r() * 0.18, i % 2 ? L.prop : L.light);
      }
    }
    ctx.fillStyle = L.prop; ctx.fillRect(x0, y1 - 0.7, x1 - x0, 0.12);   // a sign band
  },
  office({ ctx, x0, x1, y0, L, r }) {    // desks with screens and chairs, a plant
    for (let x = x0 + 0.5; x < x1 - 1.2; x += 2.4) {
      box(ctx, x, y0 + 0.7, 1.3, 0.06, L.propEdge);
      box(ctx, x + 0.08, y0, 0.06, 0.7, L.propEdge); box(ctx, x + 1.16, y0, 0.06, 0.7, L.propEdge);
      box(ctx, x + 0.35, y0 + 0.78, 0.5, 0.34, '#1d2433'); box(ctx, x + 0.39, y0 + 0.82, 0.42, 0.26, r() < 0.5 ? '#7fb2d9' : '#9fd8b0');
      box(ctx, x + 1.4, y0, 0.06, 0.45, L.prop); box(ctx, x + 1.3, y0 + 0.45, 0.4, 0.06, L.prop); box(ctx, x + 1.62, y0 + 0.45, 0.06, 0.45, L.prop);
    }
    ctx.fillStyle = '#4f8a4a';
    ctx.beginPath(); ctx.ellipse(x1 - 0.5, y0 + 1.0, 0.3, 0.5, 0, 0, Math.PI * 2); ctx.fill();
    box(ctx, x1 - 0.7, y0, 0.4, 0.5, L.propEdge);
  },
  print({ ctx, x0, x1, y0, L }) {         // copiers and filing cabinets
    for (let x = x0 + 0.4; x < x1 - 1; x += 1.9) {
      box(ctx, x, y0, 1.0, 1.0, L.prop, L.propEdge); box(ctx, x + 0.1, y0 + 1.0, 0.8, 0.12, L.propEdge);
      box(ctx, x + 1.2, y0, 0.5, 1.3, '#9aa0ab', L.propEdge);
      for (let s = 0.3; s < 1.3; s += 0.32) box(ctx, x + 1.25, y0 + s, 0.4, 0.02, L.propEdge);
    }
  },
  stair({ ctx, x0, x1, y0, y1, L }) {     // a stair rising along the back wall
    const n = Math.floor((y1 - y0) / 0.3) - 2;
    for (let i = 0; i < n; i++) box(ctx, x1 - 0.5 - (i + 1) * 0.35, y0, 0.35, (i + 1) * 0.3, i % 2 ? L.prop : L.propEdge);
    ctx.fillStyle = L.propEdge; ctx.fillRect(x0 + 0.5, y0 + 1.0, 1.8, 0.05);
  },
  atrium({ ctx, x0, x1, y0, y1, L }) {    // columns, tall plants and a banner
    for (let x = x0 + 1.5; x < x1 - 0.5; x += 4) {
      box(ctx, x, y0, 0.35, y1 - y0, '#00000014');
      ctx.fillStyle = L.prop;
      ctx.beginPath(); ctx.ellipse(x + 1.6, y0 + 1.1, 0.45, 0.8, 0, 0, Math.PI * 2); ctx.fill();
      box(ctx, x + 1.35, y0, 0.5, 0.45, L.propEdge);
    }
    ctx.fillStyle = hexA(L.light, 0.6); ctx.fillRect(x1 - 3, y1 - 1.6, 1.2, 1.2);
  },
  lab({ ctx, x0, x1, y0, L, r }) {        // server racks with blinking lights
    for (let x = x0 + 0.5; x < x1 - 0.8; x += 1.1) {
      box(ctx, x, y0, 0.8, 2.0, '#1a2034', L.propEdge);
      for (let s = 0.2; s < 1.9; s += 0.18) box(ctx, x + 0.08, y0 + s, 0.05, 0.05, r() < 0.5 ? L.prop : '#ffd889');
    }
  },
  suite({ ctx, x0, x1, y0, L }) {         // a sofa, a lamp and a picture
    const x = x0 + 1.2;
    box(ctx, x, y0, 2.2, 0.45, L.prop, L.propEdge); box(ctx, x, y0 + 0.45, 2.2, 0.4, L.prop, L.propEdge);
    box(ctx, x + 2.6, y0, 0.05, 1.5, L.propEdge); box(ctx, x + 2.4, y0 + 1.5, 0.45, 0.3, L.light);
    box(ctx, Math.min(x1 - 1.6, x + 3.4), y0 + 1.4, 1.2, 0.8, L.propEdge); box(ctx, Math.min(x1 - 1.5, x + 3.5), y0 + 1.5, 1.0, 0.6, L.light);
  },
  penthouse({ ctx, x0, x1, y0, L }) {     // bookshelves, an armchair, a rug
    for (let x = x0 + 0.4; x < x1 - 1.4; x += 3.2) {
      box(ctx, x, y0, 1.2, 2.2, L.propEdge);
      for (let s = 0.3; s < 2.1; s += 0.45) box(ctx, x + 0.06, y0 + s, 1.08, 0.3, L.prop);
      box(ctx, x + 1.6, y0, 0.9, 0.5, L.prop, L.propEdge); box(ctx, x + 1.6, y0 + 0.5, 0.2, 0.4, L.prop, L.propEdge);
    }
    ctx.fillStyle = hexA(L.light, 0.35); ctx.fillRect(x0 + 0.5, y0 + 0.01, x1 - x0 - 1, 0.04);
  },
};

// The facade: the outer wall facing the camera, drawn over the room at `alpha`, with its painted
// windows (style: wall.windows) and trim.
export function drawFacade(ctx, b, look, alpha, high) {
  if (alpha <= 0.001) return;
  const W = { ...look, ...(b.wall || {}) };
  const fill = W.color || W.facade, trim = W.trim || look.trim;
  ctx.globalAlpha = alpha;
  const top = b.roof + b.t;
  ctx.fillStyle = fill;
  ctx.fillRect(b.x, b.floor, b.w, top - b.floor);
  // painted windows: a grid, by style
  const style = W.windows || 'office';
  const rows = Math.max(1, Math.floor((b.roof - b.floor - 0.4) / 1.5));
  const r = rng(hash(b.id) + 7);
  if (style === 'shopfront') {
    ctx.fillStyle = W.pane || look.pane;
    ctx.fillRect(b.x + 0.5, b.floor + 0.3, b.w - 1, Math.min(2.4, b.roof - b.floor - 1));
    ctx.fillStyle = trim;
    for (let x = b.x + 0.5; x <= b.x + b.w - 0.5 + 1e-6; x += (b.w - 1) / 3) ctx.fillRect(x - 0.04, b.floor + 0.3, 0.08, Math.min(2.4, b.roof - b.floor - 1));
    // a striped awning
    const ay = b.floor + Math.min(2.8, b.roof - b.floor - 0.6);
    for (let x = b.x + 0.3, i = 0; x < b.x + b.w - 0.3; x += 0.5, i++) { ctx.fillStyle = i % 2 ? '#ffffff' : (look.prop || '#d86a4a'); ctx.fillRect(x, ay, 0.5, 0.35); }
  } else if (style === 'atrium') {
    ctx.fillStyle = W.pane || look.pane;
    ctx.fillRect(b.x + 0.6, b.floor + 0.4, b.w - 1.2, b.roof - b.floor - 0.8);
    ctx.fillStyle = trim;
    for (let x = b.x + 0.6; x < b.x + b.w - 0.5; x += 1.2) ctx.fillRect(x, b.floor + 0.4, 0.06, b.roof - b.floor - 0.8);
    for (let y = b.floor + 0.4; y < b.roof - 0.3; y += 1.5) ctx.fillRect(b.x + 0.6, y, b.w - 1.2, 0.06);
  } else {
    for (let row = 0; row < rows; row++) {
      const y = b.floor + 0.5 + row * 1.5;
      for (let x = b.x + 0.6; x + 0.9 <= b.x + b.w - 0.4; x += 1.5) {
        const lit = style === 'night' ? r() < 0.55 : r() < 0.15;
        ctx.fillStyle = lit ? (W.lit || look.lit) : (W.pane || look.pane);
        ctx.fillRect(x, y, 0.9, 1.0);
        ctx.fillStyle = trim;
        ctx.fillRect(x - 0.05, y - 0.08, 1.0, 0.08);
        if (style === 'tower') ctx.fillRect(x - 0.2, y - 0.2, 1.4, 0.05);
      }
    }
  }
  // cornice and base
  ctx.fillStyle = trim;
  ctx.fillRect(b.x - 0.08, top - 0.18, b.w + 0.16, 0.18);
  ctx.fillRect(b.x, b.floor, b.w, 0.1);
  if (high) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
    ctx.fillRect(b.x + b.w - 0.25, b.floor, 0.25, top - b.floor);
  }
  ctx.globalAlpha = 1;
}

// A whole pane: tinted glass in a thin frame, with a highlight.
export function drawPane(ctx, pane, look) {
  const flat = pane.w > pane.h, g = look.glass || 'rgba(200, 230, 255, 0.35)', e = look.glassEdge || '#ffffff';
  if (flat) {
    ctx.fillStyle = g; ctx.fillRect(pane.x, pane.y - 0.02, pane.w, pane.h + 0.04);
    ctx.fillStyle = e; ctx.fillRect(pane.x, pane.y + pane.h, pane.w, 0.025);
    for (let x = pane.x + 0.6; x < pane.x + pane.w - 0.2; x += 0.8) ctx.fillRect(x, pane.y, 0.03, pane.h);
  } else {
    const cx = pane.x + pane.w / 2;
    ctx.fillStyle = g; ctx.fillRect(cx - 0.07, pane.y, 0.14, pane.h);
    ctx.fillStyle = e; ctx.fillRect(cx - 0.015, pane.y, 0.03, pane.h);
    ctx.globalAlpha = 0.6; ctx.fillRect(cx - 0.06, pane.y + pane.h * 0.55, 0.12, 0.04); ctx.globalAlpha = 1;
  }
}

// The frame left after a pane breaks: jagged stubs at its ends.
export function drawBrokenPane(ctx, pane, look) {
  const flat = pane.w > pane.h;
  ctx.fillStyle = look.glass || 'rgba(200, 230, 255, 0.35)';
  ctx.beginPath();
  if (flat) {
    const y = pane.y, h = pane.h;
    ctx.moveTo(pane.x, y); ctx.lineTo(pane.x + 0.25, y + h / 2); ctx.lineTo(pane.x + 0.12, y + h); ctx.lineTo(pane.x, y + h);
    ctx.moveTo(pane.x + pane.w, y); ctx.lineTo(pane.x + pane.w - 0.3, y + h / 2); ctx.lineTo(pane.x + pane.w - 0.1, y + h); ctx.lineTo(pane.x + pane.w, y + h);
  } else {
    const cx = pane.x + pane.w / 2, y0 = pane.y, y1 = pane.y + pane.h;
    ctx.moveTo(cx - 0.07, y0); ctx.lineTo(cx + 0.07, y0); ctx.lineTo(cx + 0.07, y0 + 0.2); ctx.lineTo(cx, y0 + 0.4); ctx.lineTo(cx - 0.07, y0 + 0.15);
    ctx.moveTo(cx - 0.07, y1); ctx.lineTo(cx + 0.07, y1); ctx.lineTo(cx + 0.07, y1 - 0.3); ctx.lineTo(cx, y1 - 0.15); ctx.lineTo(cx - 0.07, y1 - 0.4);
  }
  ctx.fill();
}

// Shards (from shardsAt), and a brief white flash at the break for the first 0.12 s.
export function drawShards(ctx, list, look, flash = null) {
  const e = look.glassEdge || '#ffffff';
  for (const s of list) {
    ctx.globalAlpha = s.alpha * (s.landed ? 0.75 : 0.95);
    ctx.fillStyle = e;
    const c = Math.cos(s.a), n = Math.sin(s.a), z = s.s;
    ctx.beginPath();
    ctx.moveTo(s.x + c * z, s.y + n * z);
    ctx.lineTo(s.x - n * z * 0.5, s.y + c * z * 0.5);
    ctx.lineTo(s.x - c * z * 0.7, s.y - n * z * 0.7);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(40, 70, 110, 0.55)'; ctx.lineWidth = 0.012; ctx.stroke();   // reads on pale rooms too
  }
  if (flash && flash.age < 0.12) {
    ctx.globalAlpha = 0.6 * (1 - flash.age / 0.12);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(flash.x, flash.y, 0.5 + flash.age * 4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
