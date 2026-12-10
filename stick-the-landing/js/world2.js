// World 2 (Phase 5), levels 6-10: trampolines, moving platforms, low gravity and objectives that
// allow only some shapes. The same level format as levels.js, plus (see its header):
//   terrain kind 'trampoline'  a bed: an objective whose spawn stands on it takes off from it
//   platforms   moving platforms { id, x, y, w, h, to: { x, y }, speed, pause, kind } (physics.js)
//   gravity     share of Earth gravity, 0.4-1.0 (default 1)
//   objective `shapes`  the shapes it allows, e.g. ['pike'] (default: every shape)
//   finish `on`         a platform id: the zone rides on that platform
// Zones, take-offs and platform paths were placed by measurement with tools/solve.mjs.

//
// Windows (hold ticks that land) and stars: see HANDOFF.md, "Phase 5 summary".

export const WORLD2 = [
  // ── 6 ─ Bounce Park ─────────────────────────────────────────────────────────
  // Trampolines, gently: every objective takes off from a bed (8 m/s up instead of the ground's 6).
  // The beds are plain static boxes underneath, so a body that comes down on one in the air lands
  // on it like any other solid; no zone is ever on a bed.
  {
    id: 'park',
    name: 'Bounce Park',
    theme: 'park',
    bounds: { minX: -3, maxX: 50, maxY: 16 },
    killY: -3,
    terrain: [
      { x: -3, y: -1, w: 53, h: 1, kind: 'ground' },
      { x: 0.8, y: 0, w: 2.2, h: 0.5, kind: 'trampoline' },
      { x: 12.0, y: 0, w: 2.2, h: 0.5, kind: 'trampoline' },
      { x: 14.9, y: 0, w: 3.4, h: 1.2, kind: 'box' },
      { x: 26.0, y: 0, w: 2.2, h: 0.5, kind: 'trampoline' },
      { x: 38.0, y: 0, w: 2.2, h: 0.5, kind: 'trampoline' },
    ],
    crates: [
      { x: 8.6, y: 0, size: 0.5 }, { x: 22.4, y: 0, size: 0.5 }, { x: 47.0, y: 0, size: 0.6 },
    ],
    objectives: [
      { name: 'First bounce', spawn: { x: 1.9, y: 0.5 }, facing: -1, finish: { x: 3.9, y: 0, w: 2.6, h: 0.8 } },
      { name: 'Bounce up', spawn: { x: 13.1, y: 0.5 }, facing: -1, finish: { x: 14.9, y: 1.2, w: 3.4, h: 0.8 } },
      { name: 'Front bounce', spawn: { x: 27.1, y: 0.5 }, facing: 1, trick: 'front', jump: { vx: 2.0 }, finish: { x: 29.0, y: 0, w: 2.4, h: 0.8 } },
      { name: 'Bounce double', spawn: { x: 39.1, y: 0.5 }, facing: -1, minRotation: 700, jump: { vy: 9, spin: 60 }, finish: { x: 41.6, y: 0, w: 2.6, h: 0.8 } },
    ],
    stars: [7200, 8800],    // derived (README); most possible 10,332
  },

  // ── 7 ─ The Quarry ──────────────────────────────────────────────────────────
  // Moving platforms over wide pits: a ferry across, a lift up and down, and one coming at you.
  // Every zone rides on its platform and every spawn is on rock. The platforms start moving at
  // the spawn, so when you press matters as well as how long you hold (see HANDOFF.md).
  {
    id: 'quarry',
    name: 'The Quarry',
    theme: 'quarry',
    bounds: { minX: -3, maxX: 53, maxY: 16 },
    killY: -6,
    terrain: [
      { x: -3, y: -6, w: 6, h: 6, kind: 'ground' },
      { x: 13.0, y: -6, w: 7, h: 6, kind: 'ground' },
      { x: 28.0, y: -6, w: 8, h: 6, kind: 'ground' },
      { x: 45.0, y: -6, w: 8, h: 6, kind: 'ground' },
    ],
    platforms: [
      { id: 'ferry', x: 4.0, y: -0.4, w: 2.6, h: 0.4, to: { x: 7.0, y: -0.4 }, speed: 1.0, pause: 0.6 },
      { id: 'lift', x: 21.0, y: -1.6, w: 2.6, h: 0.4, to: { x: 21.0, y: 0.6 }, speed: 0.8, pause: 0.8 },
      { id: 'cart', x: 41.0, y: -0.4, w: 2.6, h: 0.4, to: { x: 38.0, y: -0.4 }, speed: 1.3, pause: 0.6 },
    ],
    crates: [
      { x: 15.5, y: 0, size: 0.5 }, { x: 48.5, y: 0, size: 0.5 },
    ],
    objectives: [
      { name: 'Catch the ferry', spawn: { x: 2.6, y: 0 }, facing: -1, jump: { vx: 2.0 }, finish: { x: 4.05, y: 0, w: 2.5, h: 0.8, on: 'ferry' } },
      { name: 'Going up', spawn: { x: 19.6, y: 0 }, facing: -1, jump: { vx: 2.0 }, finish: { x: 21.05, y: -1.2, w: 2.5, h: 0.8, on: 'lift' } },
      { name: 'Head to head', spawn: { x: 35.4, y: 0 }, facing: -1, jump: { vx: 2.0 }, finish: { x: 41.05, y: 0, w: 2.5, h: 0.8, on: 'cart' } },
    ],
    stars: [4300, 5300],    // derived (README); most possible 6,336
  },

  // ── 8 ─ Moon Base ───────────────────────────────────────────────────────────
  // Half gravity: twice the time in the air. A soft single, a double, a front double and a triple
  // (the hardest jump the game allows: 6.6 m/s up, spin 75).
  {
    id: 'moon',
    name: 'Moon Base',
    theme: 'moon',
    gravity: 0.5,
    bounds: { minX: -3, maxX: 50, maxY: 22 },
    killY: -3,
    terrain: [
      { x: -3, y: -1, w: 53, h: 1, kind: 'ground' },
      { x: 9.0, y: 0, w: 2.6, h: 1.0, kind: 'box' },
      { x: 33.0, y: 0, w: 2.6, h: 1.0, kind: 'box' },
    ],
    crates: [],
    objectives: [
      { name: 'One small step', spawn: { x: 2.0, y: 0 }, facing: -1, jump: { vy: 4.8, spin: 35 }, finish: { x: 4.0, y: 0, w: 2.4, h: 0.8 } },
      { name: 'Moon double', spawn: { x: 14.0, y: 0 }, facing: -1, minRotation: 700, finish: { x: 16.4, y: 0, w: 2.4, h: 0.8 } },
      { name: 'Front double', spawn: { x: 26.0, y: 0 }, facing: 1, trick: 'front', minRotation: 700, finish: { x: 27.3, y: 0, w: 2.6, h: 0.8 } },
      { name: 'Big air', spawn: { x: 40.0, y: 0 }, facing: -1, minRotation: 1060, jump: { vy: 6.6, spin: 75 }, finish: { x: 43.0, y: 0, w: 2.4, h: 0.8 } },
    ],
    stars: [11800, 16000],    // derived (README); most possible 18,328
  },

  // ── 9 ─ Big Top ─────────────────────────────────────────────────────────────
  // Shape objectives: two that allow only the pike and two only the layout. The chip shows only
  // the allowed shape; the player's own choice comes back at the next objective that allows it.
  {
    id: 'bigtop',
    name: 'Big Top',
    theme: 'bigtop',
    bounds: { minX: -3, maxX: 50, maxY: 16 },
    killY: -3,
    terrain: [
      { x: -3, y: -1, w: 53, h: 1, kind: 'ground' },
      { x: 12.0, y: 0, w: 3.0, h: 2.0, kind: 'platform' },
      { x: 26.0, y: 0, w: 2.2, h: 0.5, kind: 'trampoline' },
    ],
    crates: [
      { x: 8.0, y: 0, size: 0.5 }, { x: 36.5, y: 0, size: 0.5 },
    ],
    objectives: [
      { name: 'Pike in the ring', spawn: { x: 2.0, y: 0 }, facing: -1, shapes: ['pike'], finish: { x: 3.3, y: 0, w: 2.2, h: 0.8 } },
      { name: 'Layout off the stand', spawn: { x: 14.6, y: 2.0 }, facing: -1, shapes: ['layout'], finish: { x: 16.4, y: 0, w: 2.4, h: 0.8 } },
      { name: 'Pike bounce double', spawn: { x: 27.1, y: 0.5 }, facing: -1, shapes: ['pike'], minRotation: 700, jump: { vy: 9, spin: 60 }, finish: { x: 29.5, y: 0, w: 2.6, h: 0.8 } },
      { name: 'Layout in the ring', spawn: { x: 40.0, y: 0 }, facing: -1, shapes: ['layout'], finish: { x: 41.4, y: 0, w: 2.2, h: 0.8 } },
    ],
    stars: [8500, 10300],    // derived (README); most possible 12,135
  },

  // ── 10 ─ The Summit ─────────────────────────────────────────────────────────
  // The finale, at 0.8 gravity: a bed, a moving ferry over the chasm, a pike-only double off the
  // peak and a double from a bed to finish.
  {
    id: 'summit',
    name: 'The Summit',
    theme: 'summit',
    gravity: 0.8,
    bounds: { minX: -3, maxX: 52, maxY: 20 },
    killY: -6,
    terrain: [
      { x: -3, y: -6, w: 15, h: 6, kind: 'ground' },
      { x: 1.0, y: 0, w: 2.2, h: 0.5, kind: 'trampoline' },
      { x: 21.0, y: -6, w: 31, h: 6, kind: 'ground' },
      { x: 24.0, y: 0, w: 3.0, h: 3.0, kind: 'platform' },
      { x: 41.0, y: 0, w: 2.2, h: 0.5, kind: 'trampoline' },
    ],
    platforms: [
      { id: 'ferry', x: 13.0, y: -0.4, w: 2.6, h: 0.4, to: { x: 16.0, y: -0.4 }, speed: 1.0, pause: 0.6 },
    ],
    crates: [],
    objectives: [
      { name: 'Bounce single', spawn: { x: 2.1, y: 0.5 }, facing: -1, jump: { vx: 1.6 }, finish: { x: 6.3, y: 0, w: 2.6, h: 0.8 } },
      { name: 'Last ferry', spawn: { x: 11.6, y: 0 }, facing: -1, jump: { vx: 2.0 }, finish: { x: 13.05, y: 0, w: 2.5, h: 0.8, on: 'ferry' } },
      { name: 'Pike off the peak', spawn: { x: 26.4, y: 3.0 }, facing: -1, shapes: ['pike'], minRotation: 700, jump: { spin: 60 }, finish: { x: 28.7, y: 0, w: 2.6, h: 0.8 } },
      { name: 'Summit double', spawn: { x: 42.1, y: 0.5 }, facing: -1, minRotation: 700, jump: { vy: 8.4, spin: 55 }, finish: { x: 44.8, y: 0, w: 2.6, h: 0.8 } },
    ],
    stars: [9000, 12800],    // derived (README); most possible 14,834
  },
];
