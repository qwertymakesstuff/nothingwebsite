// The campaign as data. Every level is drawn and simulated from this file alone.
//
// Level fields
//   id        stable save key (never rename one that has shipped: saves are keyed by it)
//   name      shown on the level select and in the HUD
//   theme     a key of THEMES in themes.js (colours, sky and parallax)
//   bounds    { minX, maxX, maxY }: invisible walls are generated at minX and maxX
//   killY     falling below this height (torso centre) is a fail: limp, lose a life, reset
//   terrain   static pieces: boxes { x, y, w, h, kind } with x, y the bottom-left corner, or
//             convex polygons { points: [[x, y], ...] (counter-clockwise), kind }.
//             `kind` only picks the look (see themes.js). Any gap in the ground is a pit.
//             Phase 8: `ceiling: true` marks a piece as overhead (solid, a head hit is a crash,
//             but never a surface: surfaceY skips it). See world3.js for buildings and glass.
//   crates    loose boxes { x, y, size } (x = centre, y = bottom); all reset on every respawn
//   objectives, in order:
//     name, spawn { x, y } (y = the surface under the feet), facing (-1 = facing left, so a
//     backflip travels right and a front flip left), finish zone { x, y, w, h } (both feet must end inside it),
//     optional jump { vy, vx, spin } overriding the take-off (limits: JUMP_LIMITS in tuning.js),
//     optional minRotation: degrees the landing needs to count (e.g. 700 = a double is required),
//     optional trick: a key of TRICKS in tuning.js ('back' if missing; 'front' = a front flip,
//     which turns forwards and travels the way the player faces)
//   stars     [twoStarScore, threeStarScore]; one star is completing the level. Derived from the
//             solver (see README): two = every objective landed Good at the lowest Good score of
//             its widest single window (its double window where one is required); three = 90 % of
//             every objective landed Perfect in its best window, rounded down to 100.
//
// Zones and overrides were placed by measurement with tools/solve.mjs (hold windows, grades and
// scores per objective, every attempt from a fresh world); the solved windows are listed in
// HANDOFF.md. Re-run it after changing anything here.

export const LEVELS = [
  // ── 1 ─ The Yard ────────────────────────────────────────────────────────────
  // The Phase 1 level and layout: flat ground, up onto a 1 m box, down off a 2.5 m platform.
  // (Phase 3's wider windows cost the optional double here; doubles are now set per objective.)
  {
    id: 'yard',
    name: 'The Yard',
    theme: 'yard',
    bounds: { minX: -3, maxX: 31, maxY: 14 },
    killY: -3,
    terrain: [
      { x: -3, y: -1, w: 34, h: 1, kind: 'ground' },
      { x: 10.6, y: 0, w: 3.6, h: 1.0, kind: 'box' },
      { x: 17.0, y: 0, w: 3.4, h: 2.5, kind: 'platform' },
    ],
    crates: [
      { x: 5.9, y: 0, size: 0.5 }, { x: 6.5, y: 0, size: 0.5 }, { x: 6.2, y: 0.5, size: 0.5 },
      { x: 13.8, y: 1.0, size: 0.45 },
      { x: 25.6, y: 0, size: 0.6 }, { x: 26.3, y: 0, size: 0.5 },
    ],
    objectives: [
      { name: 'Flat ground', spawn: { x: 1.5, y: 0 }, facing: -1, finish: { x: 2.2, y: 0, w: 3.0, h: 0.8 } },
      { name: 'Up on the box', spawn: { x: 10.1, y: 0 }, facing: -1, finish: { x: 10.65, y: 1.0, w: 2.6, h: 0.8 } },
      { name: 'Off the platform', spawn: { x: 20.3, y: 2.5 }, facing: -1, finish: { x: 21.2, y: 0, w: 3.8, h: 0.8 } },
    ],
    stars: [4300, 5300],    // Good sum 4314; Perfect sum 5924
  },

  // ── 2 ─ Rooftops ────────────────────────────────────────────────────────────
  // Gentle: wide zones, a low air-con unit, a one-metre alley and a two-metre step down.
  // Roofs are 'ground' (the theme draws them as tar and brick); the alleys between are pits.
  {
    id: 'rooftops',
    name: 'Rooftops',
    theme: 'rooftops',
    bounds: { minX: -3, maxX: 39, maxY: 14 },
    killY: -6,
    terrain: [
      { x: -3, y: -8, w: 22, h: 8, kind: 'ground' },          // first roof, to the alley at 19
      { x: 11.0, y: 0, w: 3.4, h: 0.8, kind: 'box' },          // air-con unit
      { x: 20.0, y: -8, w: 19, h: 8, kind: 'ground' },         // second roof
      { x: 27.0, y: 0, w: 3.1, h: 2.0, kind: 'platform' },     // stair tower
    ],
    crates: [
      { x: 7.6, y: 0, size: 0.5 }, { x: 8.2, y: 0, size: 0.5 },
      { x: 16.0, y: 0, size: 0.45 },
      { x: 36.5, y: 0, size: 0.6 },
    ],
    objectives: [
      { name: 'Warm-up', spawn: { x: 1.5, y: 0 }, facing: -1, finish: { x: 2.4, y: 0, w: 4.0, h: 0.8 } },
      // the first front flip: facing right, so it turns forwards and travels right
      { name: 'First front flip', spawn: { x: 3.6, y: 0 }, facing: 1, trick: 'front', finish: { x: 4.0, y: 0, w: 3.0, h: 0.8 } },
      { name: 'Onto the air-con', spawn: { x: 10.5, y: 0 }, facing: -1, finish: { x: 11.05, y: 0.8, w: 3.3, h: 0.8 } },
      // a slightly longer take-off (vx 1.6) carries the flip over the alley
      { name: 'Across the alley', spawn: { x: 18.7, y: 0 }, facing: -1, jump: { vx: 1.6 }, finish: { x: 20.2, y: 0, w: 3.8, h: 0.8 } },
      { name: 'Down a floor', spawn: { x: 30.0, y: 2.0 }, facing: -1, finish: { x: 31.0, y: 0, w: 4.2, h: 0.8 } },
    ],
    stars: [7100, 8800],    // Good sum 7156; Perfect sum 9778
  },

  // ── 3 ─ Building Site ───────────────────────────────────────────────────────
  // Higher steps, the first slope (a plank ramp), a trench and a narrow steel girder.
  {
    id: 'site',
    name: 'Building Site',
    theme: 'site',
    bounds: { minX: -3, maxX: 47, maxY: 14 },
    killY: -5,
    terrain: [
      { x: -3, y: -8, w: 23, h: 8, kind: 'ground' },               // up to the trench at 20
      { x: 3.0, y: 0, w: 3.2, h: 1.2, kind: 'box' },                // concrete blocks
      { points: [[10.5, 0], [15.5, 0], [15.5, 0.88]], kind: 'ramp' }, // plank ramp, 10° up
      { x: 15.5, y: 0, w: 1.2, h: 0.88, kind: 'box' },              // blocks holding the ramp up
      { x: 21.5, y: -8, w: 25.5, h: 8, kind: 'ground' },            // after the 1.5 m trench
      { x: 26.0, y: 0, w: 3.1, h: 3.0, kind: 'platform' },          // scaffold
      { x: 36.0, y: 0, w: 2.6, h: 3.0, kind: 'platform' },          // second scaffold
      { x: 40.2, y: 1.5, w: 1.8, h: 0.3, kind: 'beam' },            // girder on its own, 1.5 m up
      { x: 40.95, y: 0, w: 0.3, h: 1.5, kind: 'beam' },             // its post
    ],
    crates: [
      { x: 8.0, y: 0, size: 0.5 }, { x: 17.3, y: 0, size: 0.5 }, { x: 17.85, y: 0, size: 0.45 }, { x: 35.2, y: 0, size: 0.6 },
    ],
    objectives: [
      { name: 'Onto the blocks', spawn: { x: 2.5, y: 0 }, facing: -1, jump: { vy: 6.2 }, finish: { x: 3.2, y: 1.2, w: 2.6, h: 0.8 } },
      { name: 'Land on the ramp', spawn: { x: 9.5, y: 0 }, facing: -1, finish: { x: 10.8, y: 0, w: 3.0, h: 1.0 } },
      { name: 'Over the trench', spawn: { x: 19.7, y: 0 }, facing: -1, jump: { vx: 2.0 }, finish: { x: 21.8, y: 0, w: 3.0, h: 0.8 } },
      // forwards off the scaffold's left edge, travelling left; the longer take-off keeps an
      // under-rotated landing (which leans back) from falling into the scaffold
      { name: 'Front off the scaffold', spawn: { x: 26.15, y: 3.0 }, facing: -1, trick: 'front', jump: { vx: 1.6 }, finish: { x: 22.2, y: 0, w: 3.0, h: 0.8 } },
      { name: 'Off the scaffold', spawn: { x: 29.0, y: 3.0 }, facing: -1, finish: { x: 30.6, y: 0, w: 3.0, h: 0.8 } },
      { name: 'Stick the girder', spawn: { x: 38.5, y: 3.0 }, facing: -1, finish: { x: 40.2, y: 1.8, w: 1.8, h: 0.8 } },
    ],
    stars: [8500, 10600],   // Good sum 8595; Perfect sum 11784
  },

  // ── 4 ─ Harbour at Dusk ─────────────────────────────────────────────────────
  // Gaps between piers over the water, a container's narrow top, a slip way sloping down to the
  // sea, and a container stack where only a double counts.
  {
    id: 'harbour',
    name: 'Harbour at Dusk',
    theme: 'harbour',
    bounds: { minX: -3, maxX: 49, maxY: 14 },
    killY: -3.5,
    terrain: [
      { x: -3, y: -6, w: 6.3, h: 6, kind: 'ground' },               // first pier, to 3.3
      { x: 5.1, y: -6, w: 8.9, h: 6, kind: 'ground' },              // after a 1.8 m gap
      { x: 9.5, y: 0, w: 2.4, h: 1.3, kind: 'container' },          // one container, 2.4 m top
      { x: 16.0, y: -6, w: 4.0, h: 6, kind: 'ground' },             // pier head above the slip
      { points: [[20.0, -2.5], [26.0, -1.42], [20.0, -0.15]], kind: 'ramp' }, // slip way, 12° down
      { x: 20.0, y: -6, w: 6.0, h: 3.5, kind: 'ramp' },             // slip foundations
      { x: 28.0, y: -6, w: 9.0, h: 6, kind: 'ground' },             // container quay
      { x: 28.0, y: 0, w: 3.0, h: 3.5, kind: 'platform' },          // two-high container stack
      { x: 38.4, y: -6, w: 1.6, h: 6, kind: 'ground' },             // the last bollard, 1.6 m
      { x: 43.0, y: -6, w: 6, h: 6, kind: 'ground' },               // far quay
    ],
    crates: [{ x: 0.6, y: 0, size: 0.45 }, { x: 12.6, y: 0, size: 0.45 }, { x: 45.5, y: 0, size: 0.6 }],
    objectives: [
      { name: 'Mind the gap', spawn: { x: 3.0, y: 0 }, facing: -1, jump: { vx: 2.0 }, finish: { x: 5.4, y: 0, w: 2.8, h: 0.8 } },
      { name: 'Container top', spawn: { x: 9.0, y: 0 }, facing: -1, jump: { vy: 6.4 }, finish: { x: 9.55, y: 1.3, w: 2.3, h: 0.8 } },
      // a front flip forwards over the 2 m of water to the pier head
      { name: 'Front flip the water', spawn: { x: 13.7, y: 0 }, facing: 1, trick: 'front', jump: { vx: 2.6 }, finish: { x: 16.0, y: 0, w: 3.0, h: 0.8 } },
      { name: 'Down the slip', spawn: { x: 19.7, y: 0 }, facing: -1, finish: { x: 20.6, y: -1.2, w: 3.0, h: 1.2 } },
      { name: 'Double off the stack', spawn: { x: 30.9, y: 3.5 }, facing: -1, minRotation: 700, jump: { spin: 60 }, finish: { x: 32.4, y: 0, w: 3.0, h: 0.8 } },
      { name: 'The last bollard', spawn: { x: 36.7, y: 0 }, facing: -1, jump: { vx: 1.6 }, finish: { x: 38.4, y: 0, w: 1.6, h: 0.8 } },
    ],
    stars: [10000, 12400],  // Good sum 10093; Perfect sum 13782
  },

  // ── 5 ─ Night City ──────────────────────────────────────────────────────────
  // The hardest: a 2.5 m gap, a high narrow ledge, a steep pitched roof, a tall drop where only a
  // double counts, a double over a gap onto a narrow ledge, and a double on flat ground to finish.
  {
    id: 'night',
    name: 'Night City',
    theme: 'night',
    bounds: { minX: -3, maxX: 57, maxY: 16 },
    killY: -7,
    terrain: [
      { x: -3, y: -9, w: 7.3, h: 9, kind: 'ground' },               // first roof, to 4.3
      { x: 6.8, y: -9, w: 9.2, h: 9, kind: 'ground' },              // after a 2.5 m gap
      { x: 12.5, y: 0, w: 2.0, h: 1.5, kind: 'ledge' },             // sign ledge, 1.5 up, 2.0 wide
      { x: 18.0, y: -9, w: 4.0, h: 10.4, kind: 'ground' },          // a taller block, roof at 1.4
      { points: [[22.0, -9], [27.0, -9], [27.0, 0.06], [22.0, 1.4]], kind: 'platform' }, // pitched roof, 15° down
      { x: 27.0, y: -9, w: 9.0, h: 9, kind: 'ground' },
      { x: 30.0, y: 0, w: 3.0, h: 4.2, kind: 'platform' },          // tower
      { x: 36.0, y: -9, w: 6.0, h: 9, kind: 'ground' },
      { x: 39.0, y: 0, w: 3.0, h: 4.2, kind: 'platform' },          // billboard tower
      { x: 44.8, y: -9, w: 2.2, h: 9, kind: 'ground' },             // narrow ledge after a gap
      { x: 49.4, y: -9, w: 7.6, h: 9, kind: 'ground' },             // last roof, after a 2.4 m gap
    ],
    crates: [{ x: 10.4, y: 0, size: 0.5 }, { x: 11.0, y: 0, size: 0.5 }, { x: 28.5, y: 0, size: 0.5 }, { x: 56.2, y: 0, size: 0.6 }],
    objectives: [
      { name: 'Roof to roof', spawn: { x: 4.0, y: 0 }, facing: -1, jump: { vx: 2.6 }, finish: { x: 7.0, y: 0, w: 2.6, h: 0.8 } },
      { name: 'Up to the sign', spawn: { x: 12.0, y: 0 }, facing: -1, jump: { vy: 6.6 }, finish: { x: 12.5, y: 1.5, w: 2.0, h: 0.8 } },
      { name: 'Pitched roof', spawn: { x: 21.7, y: 1.4 }, facing: -1, finish: { x: 22.6, y: 0.35, w: 3.0, h: 1.2 } },
      { name: 'Tower double', spawn: { x: 32.9, y: 4.2 }, facing: -1, minRotation: 700, jump: { spin: 58 }, finish: { x: 34.4, y: 0, w: 3.6, h: 0.8 } },
      { name: 'Double to the ledge', spawn: { x: 41.9, y: 4.2 }, facing: -1, minRotation: 700, jump: { vx: 1.6, spin: 58 }, finish: { x: 44.8, y: 0, w: 2.2, h: 0.8 } },
      // forwards off the narrow ledge, over the last gap
      { name: 'Front flip the gap', spawn: { x: 46.75, y: 0 }, facing: 1, trick: 'front', jump: { vx: 2.6, vy: 6.6 }, finish: { x: 49.4, y: 0, w: 3.0, h: 0.8 } },
      // the only flat-ground double in the game: the highest allowed jump (vy 6.6) and a big spin
      { name: 'Flat-ground double', spawn: { x: 50.6, y: 0 }, facing: -1, minRotation: 700, jump: { vy: 6.6, spin: 72 }, finish: { x: 52.4, y: 0, w: 2.6, h: 0.8 } },
    ],
    stars: [14500, 17700],  // Good sum 14520; Perfect sum 19764
  },
];

// Height of the highest terrain surface under x (the top of a box, or the top edge of a
// polygon), or null over a pit. `below` ignores surfaces above that height.
// Ceilings (Phase 8: terrain with `ceiling: true`, a roof or the underside of a storey) are not
// the ground under anything inside: an open query (no `below`) skips them, so the floor of a room
// is found, never its roof. A query from a point (`below` = that point's height, as for the ground
// under a spawn) counts a ceiling only when the point is on or above its top: a player standing on
// a roof stands on it, a player inside does not.
export function surfaceY(level, x, below = Infinity) {
  let best = null;
  for (const t of level.terrain) {
    if (t.ceiling && below === Infinity) continue;
    let top = null;
    if (!t.points) { if (x >= t.x && x <= t.x + t.w) top = t.y + t.h; }
    else {
      const ps = t.points;
      for (let i = 0; i < ps.length; i++) {
        const [x1, y1] = ps[i], [x2, y2] = ps[(i + 1) % ps.length];
        if (x1 === x2 || x < Math.min(x1, x2) || x > Math.max(x1, x2)) continue;
        const y = y1 + (y2 - y1) * (x - x1) / (x2 - x1);
        if (top === null || y > top) top = y;
      }
    }
    if (top !== null && top <= below + 1e-9 && (best === null || top > best)) best = top;
  }
  return best;
}

export const levelIndex = id => LEVELS.findIndex(l => l.id === id);

// Phase 5 helpers (used by every world).
// The trampoline terrain piece the spawn stands on, or null.
export function trampolineAt(level, spawn) {
  return level.terrain.find(t => t.kind === 'trampoline' && !t.points && spawn.x >= t.x && spawn.x <= t.x + t.w && Math.abs(t.y + t.h - spawn.y) < 1e-6) || null;
}
// The shapes an objective allows: its `shapes` list (known ids only), else every shape.
export function allowedShapes(objective, all) {
  const list = Array.isArray(objective?.shapes) ? all.filter(id => objective.shapes.includes(id)) : [];
  return list.length ? list : all;
}
// The required rotation as a flip count word for the HUD (700 = a double, 1060 = a triple).
export const flipsWord = need => (need >= 1060 ? 'a triple' : need >= 700 ? 'a double' : null);

// Stars for a completed level: 1 for finishing, 2 and 3 at the level's score thresholds.
export function starsFor(level, score) {
  const [two, three] = level.stars;
  return score >= three ? 3 : score >= two ? 2 : 1;
}
