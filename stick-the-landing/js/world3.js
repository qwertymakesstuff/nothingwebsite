// World 3 (Phase 8), levels 11-15: downtown, glass and building interiors. The level format of
// levels.js and world2.js, plus:
//   glass       panes { id, x, y, w, h } (x, y = bottom-left): a skylight (wide, thin) or a window
//               (tall, thin). A pane is a sensor: the first body part or crate to overlap it breaks
//               it (a `glass` event), and nothing ever bounces off it: crates fall straight through
//               (and break it). Never a spawn or landing surface. Whole again on every spawn.
//   buildings   drawing only: { id, x, y, w, h, wall, interior } where (x, y, w, h) is the facade
//               (the outer wall facing the camera). The facade fades to see-through while the
//               objective's zone or the player is inside the building, so a setpiece's room is in
//               view from the spawn on (buildings.js); outside objectives fade it back.
//               wall: { color, trim, windows: the painted window style: 'shopfront', 'office',
//               'atrium', 'night' or 'tower' }; interior: { kind: the furniture drawn in code
//               ('shop', 'office', 'print', 'stair', 'atrium', 'lab', 'suite', 'penthouse') and any
//               colour of the theme's `building` look to override }. Built by shell() below.
//   terrain     as before; a building's collision is ordinary terrain: its floors, side walls with
//               openings, and its roof, marked `ceiling: true` (solid, a head hit is a crash, never
//               a surface for surfaceY).
// shell() below builds one building's terrain, glass and facade from a short description, so the
// pieces always line up. Zones, take-offs, panes and ceilings were placed by measurement with
// tools/solve.mjs (which also reports the glass broken and the headroom under a ceiling for every
// hold): see HANDOFF.md, "Phase 8".

// A building: walls `t` thick, a floor slab whose top is at `floor`, a roof slab from `roof` to
// `roof + t`, from x to x + w.
//   left / right   [y0, y1]: an opening in that side wall (a window; glass fills it if `pane`)
//   skylight       [x0, x1]: an opening in the roof (glass fills it)
//   mezzanine      { x, w, y }: an inner floor (its top at y), t thick
//   ground         the floor slab reaches down to this (default floor - 8: out of view)
// Returns { terrain, glass, building } to spread into a level.
export function shell({ id, x, w, floor, roof, t = 0.3, left = null, right = null, skylight = null, mezzanine = null, ground = floor - 8, wall = {}, interior = {}, panes = true }) {
  const terrain = [], glass = [];
  terrain.push({ x, y: ground, w, h: floor - ground, kind: 'ground', building: id });   // `building`: drawn with the room's floor
  const side = (sx, open, name) => {
    if (!open) { terrain.push({ x: sx, y: floor, w: t, h: roof - floor, kind: 'wall' }); return; }
    const [y0, y1] = open;
    if (y0 > floor) terrain.push({ x: sx, y: floor, w: t, h: y0 - floor, kind: 'wall' });
    if (y1 < roof) terrain.push({ x: sx, y: y1, w: t, h: roof - y1, kind: 'wall', ceiling: true });
    if (panes) glass.push({ id: `${id}-${name}`, x: sx + t * 0.35, y: y0, w: t * 0.3, h: y1 - y0 });
  };
  side(x, left, 'left');
  side(x + w - t, right, 'right');
  if (!skylight) terrain.push({ x, y: roof, w, h: t, kind: 'roof', ceiling: true });
  else {
    const [s0, s1] = skylight;
    terrain.push({ x, y: roof, w: s0 - x, h: t, kind: 'roof', ceiling: true });
    terrain.push({ x: s1, y: roof, w: x + w - s1, h: t, kind: 'roof', ceiling: true });
    if (panes) glass.push({ id: `${id}-sky`, x: s0, y: roof + t * 0.3, w: s1 - s0, h: t * 0.4 });
  }
  if (mezzanine) terrain.push({ x: mezzanine.x, y: mezzanine.y - t, w: mezzanine.w, h: t, kind: 'floor' });
  const building = { id, x, y: floor, w, h: roof + t - floor, t, roof, floor, wall, interior, skylight, left, right, mezzanine };
  return { terrain, glass, building };
}

// Puts buildings and plain pieces together into a level's terrain, glass and buildings.
export function city(...parts) {
  const out = { terrain: [], glass: [], buildings: [] };
  for (const p of parts) {
    if (p.building) { out.terrain.push(...p.terrain); out.glass.push(...p.glass); out.buildings.push(p.building); }
    else out.terrain.push(p);
  }
  return out;
}

const roof = (x, w, top, kind = 'ground') => ({ x, y: top - 8, w, h: 8, kind });   // a plain roof block
const SKY = { from: 'spawn' };   // setpieces: the replay starts at the spawn (the run-up)

export const WORLD3 = [
  // ── 11 ─ Glass Street ───────────────────────────────────────────────────────
  // Daytime downtown. Two warm-ups on a roof, the first window: a front flip off a balcony
  // through a floor-to-ceiling shop window, then a drop off the shop's roof.
  {
    id: 'glassstreet',
    name: 'Glass Street',
    theme: 'downtown',
    bounds: { minX: -3, maxX: 40, maxY: 18 },
    killY: -3,
    ...city(
      roof(-3, 17, 3.0),
      { x: 14.8, y: 2.6, w: 2.2, h: 0.4, kind: 'balcony' },
      shell({ id: 'shop', x: 17, w: 9, floor: 3.0, roof: 7.6, left: [3.0, 7.3], wall: { color: '#c9d3df', trim: '#8e9cb0', windows: 'shopfront' }, interior: { kind: 'shop' } }),
      roof(26.6, 13.4, 5.4),
    ),
    crates: [{ x: 13.2, y: 3.0, size: 0.5 }, { x: 22.6, y: 3.0, size: 0.45 }, { x: 37.5, y: 5.4, size: 0.6 }],
    objectives: [
      { name: 'Rooftop warm-up', spawn: { x: 1.5, y: 3.0 }, facing: -1, finish: { x: 2.2, y: 3.0, w: 3.0, h: 0.8 } },
      { name: 'Front flip', spawn: { x: 8.6, y: 3.0 }, facing: 1, trick: 'front', finish: { x: 9.0, y: 3.0, w: 3.0, h: 0.8 } },
      { name: 'Shop window', spawn: { x: 16.0, y: 3.0 }, facing: 1, trick: 'front', shapes: ['tuck', 'pike'], jump: { vx: 2.0 }, glass: ['shop-left'], replay: SKY, finish: { x: 17.4, y: 3.0, w: 3.2, h: 0.8 } },
      { name: 'Off the shop', spawn: { x: 25.9, y: 7.9 }, facing: -1, finish: { x: 26.8, y: 5.4, w: 3.8, h: 0.8 } },
    ],
    stars: [5600, 6900],   // ★★ / ★★★ (derived: see HANDOFF.md)
  },

  // ── 12 ─ Office Block ───────────────────────────────────────────────────────
  // Inside a tall open-plan office (flips under a ceiling), the first skylight flip off the
  // neighbouring tower, and a backflip through a fire-escape door.
  {
    id: 'offices',
    name: 'Office Block',
    theme: 'offices',
    bounds: { minX: -3, maxX: 50, maxY: 18 },
    killY: -3,
    ...city(
      shell({ id: 'open', x: 0, w: 16, floor: 0, roof: 5.6, wall: { color: '#b7a58c', trim: '#7d6b55', windows: 'office' }, interior: { kind: 'office' } }),
      { x: 10.6, y: 0, w: 3.6, h: 1.0, kind: 'desk' },
      roof(17, 9, 4.5),
      shell({ id: 'print', x: 27, w: 10, floor: 0, roof: 3.2, skylight: [27.5, 30.6], wall: { color: '#a9b4a0', trim: '#6f7a66', windows: 'office' }, interior: { kind: 'print' } }),
      { x: 37.8, y: 1.6, w: 2.2, h: 0.4, kind: 'balcony' },
      shell({ id: 'stair', x: 40, w: 9, floor: 2.0, roof: 6.6, left: [2.0, 6.3], wall: { color: '#c0a48f', trim: '#7e6250', windows: 'office' }, interior: { kind: 'stair' } }),
    ),
    crates: [{ x: 6.5, y: 0, size: 0.5 }, { x: 15.0, y: 0, size: 0.45 }, { x: 34.5, y: 0, size: 0.5 }],
    objectives: [
      { name: 'Open plan', spawn: { x: 3.0, y: 0 }, facing: -1, finish: { x: 3.7, y: 0, w: 3.0, h: 0.8 } },
      { name: 'Up on the desk', spawn: { x: 9.85, y: 0 }, facing: -1, finish: { x: 10.65, y: 1.0, w: 2.6, h: 0.8 } },
      { name: 'Skylight', spawn: { x: 25.0, y: 4.5 }, facing: -1, shapes: ['tuck', 'pike'], jump: { vx: 2.0, vy: 5.0 }, glass: ['print-sky'], replay: SKY, finish: { x: 28.0, y: 0, w: 3.4, h: 0.8 } },
      { name: 'Fire door', spawn: { x: 39.0, y: 2.0 }, facing: -1, shapes: ['tuck', 'pike'], jump: { vx: 1.2 }, glass: ['stair-left'], replay: SKY, finish: { x: 40.4, y: 2.0, w: 3.2, h: 0.8 } },
    ],
    stars: [5700, 7100],   // ★★ / ★★★ (derived: see HANDOFF.md)
  },

  // ── 13 ─ The Atrium ─────────────────────────────────────────────────────────
  // A tower roof, then through the atrium's skylight onto its mezzanine, then two flips in the
  // lobby under the high glass roof.
  {
    id: 'atrium',
    name: 'The Atrium',
    theme: 'atrium',
    bounds: { minX: -3, maxX: 32, maxY: 20 },
    killY: -3,
    ...city(
      roof(-3, 12, 7.5),
      shell({ id: 'atrium', x: 10, w: 18, floor: 0, roof: 6.2, skylight: [10.5, 13.6], mezzanine: { x: 10.3, w: 6.7, y: 3.0 }, wall: { color: '#d8cfc0', trim: '#9b8f7c', windows: 'atrium' }, interior: { kind: 'atrium' } }),
      { x: 22.0, y: 0, w: 3.6, h: 1.0, kind: 'desk' },
    ),
    crates: [{ x: 5.5, y: 7.5, size: 0.5 }, { x: 16.4, y: 3.0, size: 0.45 }],
    objectives: [
      { name: 'Tower top', spawn: { x: 1.5, y: 7.5 }, facing: -1, finish: { x: 2.2, y: 7.5, w: 3.0, h: 0.8 } },
      { name: 'Into the atrium', spawn: { x: 8.0, y: 7.5 }, facing: -1, shapes: ['tuck', 'pike'], jump: { vx: 2.0, vy: 5.0 }, glass: ['atrium-sky'], replay: SKY, finish: { x: 11.0, y: 3.0, w: 3.4, h: 0.8 } },
      { name: 'Lobby front flip', spawn: { x: 18.0, y: 0 }, facing: 1, trick: 'front', finish: { x: 18.4, y: 0, w: 3.0, h: 0.8 } },
      { name: 'Reception desk', spawn: { x: 21.5, y: 0 }, facing: -1, finish: { x: 22.05, y: 1.0, w: 2.6, h: 0.8 } },
    ],
    stars: [5600, 7000],   // ★★ / ★★★ (derived: see HANDOFF.md)
  },

  // ── 14 ─ Night Shift ────────────────────────────────────────────────────────
  // Night: a roof, a double down to the next roof, a skylight into the night-lit print room, and a
  // fire door.
  {
    id: 'nightshift',
    name: 'Night Shift',
    theme: 'nightshift',
    bounds: { minX: -3, maxX: 50, maxY: 20 },
    killY: -5,
    ...city(
      roof(-3, 15, 6.0),
      roof(12.8, 11.2, 3.0),
      shell({ id: 'lab', x: 25, w: 10, floor: -1.5, roof: 1.7, skylight: [25.5, 28.6], wall: { color: '#4b5670', trim: '#2f3850', windows: 'night' }, interior: { kind: 'lab' } }),
      { x: 35.8, y: 0.6, w: 2.2, h: 0.4, kind: 'balcony' },
      shell({ id: 'late', x: 38, w: 9, floor: 1.0, roof: 5.6, left: [1.0, 5.3], wall: { color: '#55506a', trim: '#363149', windows: 'night' }, interior: { kind: 'office' } }),
    ),
    crates: [{ x: 6.0, y: 6.0, size: 0.5 }, { x: 21.0, y: 3.0, size: 0.5 }],
    objectives: [
      { name: 'Night roof', spawn: { x: 1.5, y: 6.0 }, facing: -1, finish: { x: 2.2, y: 6.0, w: 3.0, h: 0.8 } },
      { name: 'Double down', spawn: { x: 11.9, y: 6.0 }, facing: -1, minRotation: 700, shapes: ['tuck', 'pike'], jump: { vy: 6.2, spin: 65 }, finish: { x: 13.6, y: 3.0, w: 3.8, h: 0.8 } },
      { name: 'Night skylight', spawn: { x: 23.0, y: 3.0 }, facing: -1, shapes: ['tuck', 'pike'], jump: { vx: 2.0, vy: 5.0 }, glass: ['lab-sky'], replay: SKY, finish: { x: 26.0, y: -1.5, w: 3.4, h: 0.8 } },
      { name: 'Late window', spawn: { x: 37.0, y: 1.0 }, facing: -1, shapes: ['tuck', 'pike'], jump: { vx: 1.2 }, glass: ['late-left'], replay: SKY, finish: { x: 38.4, y: 1.0, w: 3.2, h: 0.8 } },
    ],
    stars: [7200, 8900],   // ★★ / ★★★ (derived: see HANDOFF.md)
  },

  // ── 15 ─ Penthouse ──────────────────────────────────────────────────────────
  // The finale, high up at dusk: a sky deck, a glass balcony, a double down onto a tower, and the
  // penthouse skylight as a double.
  {
    id: 'penthouse',
    name: 'Penthouse',
    theme: 'penthouse',
    bounds: { minX: -3, maxX: 50, maxY: 26 },
    killY: 2,
    ...city(
      roof(-3, 16, 8.0),
      { x: 13.8, y: 7.6, w: 2.2, h: 0.4, kind: 'balcony' },
      shell({ id: 'suite', x: 16, w: 9, floor: 8.0, roof: 12.6, left: [8.0, 12.3], wall: { color: '#d9c9b3', trim: '#a08a6e', windows: 'tower' }, interior: { kind: 'suite' } }),
      roof(25.8, 10.2, 9.9),
      shell({ id: 'pent', x: 37, w: 10, floor: 5.4, roof: 8.6, skylight: [37.5, 40.6], wall: { color: '#cdbfae', trim: '#8f7d68', windows: 'tower' }, interior: { kind: 'penthouse' } }),
    ),
    crates: [{ x: 9.0, y: 8.0, size: 0.5 }, { x: 31.0, y: 9.9, size: 0.5 }],
    objectives: [
      { name: 'Sky deck', spawn: { x: 3.6, y: 8.0 }, facing: 1, trick: 'front', finish: { x: 4.0, y: 8.0, w: 3.0, h: 0.8 } },
      { name: 'Glass balcony', spawn: { x: 15.0, y: 8.0 }, facing: 1, trick: 'front', shapes: ['tuck', 'pike'], jump: { vx: 2.0 }, glass: ['suite-left'], replay: SKY, finish: { x: 16.4, y: 8.0, w: 3.2, h: 0.8 } },
      { name: 'Roof double', spawn: { x: 24.9, y: 12.9 }, facing: -1, minRotation: 700, shapes: ['tuck', 'pike'], jump: { vy: 6.2, spin: 65 }, finish: { x: 26.6, y: 9.9, w: 3.8, h: 0.8 } },
      { name: 'Penthouse double', spawn: { x: 35.0, y: 9.9 }, facing: -1, minRotation: 700, shapes: ['tuck', 'pike'], jump: { vx: 2.0, spin: 55 }, glass: ['pent-sky'], replay: SKY, finish: { x: 38.0, y: 5.4, w: 3.4, h: 0.8 } },
    ],
    stars: [8600, 10500],   // ★★ / ★★★ (derived: see HANDOFF.md)
  },
];
