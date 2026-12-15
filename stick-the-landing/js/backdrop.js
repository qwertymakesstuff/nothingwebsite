// Phase 7: the layered background, generated from a theme's `scene` (themes.js). Pure data: no
// DOM or canvas, so it can be tested in Node and the same seed always gives the same scene.
//
// buildScene(theme) -> {
//   layers:     [{ ...def, prims, blink, beacons, hooks, shimmer, top, bottom, span }]  far first
//   foreground: { ...def, items: [{ x, w, h, prims }], span } or null
// }
// Everything is in metres. A layer's x runs over [0, span) and repeats; y is up from the layer's
// base line (its `base`, placed with parallax by scenery.js). Primitives:
//   { t: 'rect', c, x, y, w, h }   { t: 'poly', c, p: [x0, y0, x1, y1, ...] }
//   { t: 'circ', c, x, y, r }      { t: 'line', c, lw, p: [...], seg (pairs of points, not a polyline) }
// The moving details are lists of points, animated by scenery.js from the time alone:
//   blink   windows that switch on and off     beacons  blinking lights (aircraft warning, strings)
//   hooks   crane trolleys that run along jibs  shimmer  glints on a sea band

export const SPAN = 80;                 // m: one repeat of a layer
const TAU = Math.PI * 2;

// A small, fast seeded generator (mulberry32): the same seed always gives the same sequence.
export function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const range = (r, [a, b]) => a + r() * (b - a);

// A periodic height profile over the span: a sum of cosines with whole periods, so the layer tiles
// without a seam. `peaky` folds the waves into ridges (mountains) instead of rounded hills.
function profile(r, { h = [1, 2], waves = [2, 9], peaky = false, rough = 0 }, span) {
  const parts = [];
  const [k0, k1] = waves;
  for (let k = k0; k <= k1; k++) parts.push({ k, amp: (0.4 + r()) / Math.pow(k, peaky ? 0.75 : 0.9), ph: r() * TAU });
  const raw = x => parts.reduce((s, w) => s + w.amp * (peaky ? 1 - Math.abs(Math.cos((w.k * Math.PI * x) / span + w.ph)) : Math.cos((w.k * TAU * x) / span + w.ph)), 0);
  let lo = Infinity, hi = -Infinity;
  const N = Math.round(span * 2);
  const xs = [];
  for (let i = 0; i <= N; i++) { const x = (i / N) * span, y = raw(x); xs.push([x, y]); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  return xs.map(([x, y], i) => {
    const jag = rough && i % N ? (r() - 0.5) * rough : 0;
    return [x, h[0] + ((y - lo) / (hi - lo || 1)) * (h[1] - h[0]) + jag];
  });
}

const polyFrom = (pts, bottom, c) => ({ t: 'poly', c, p: [0, bottom, ...pts.flat(), pts[pts.length - 1][0], bottom] });

const GEN = {
  // rounded humps (hills, dunes, the moon's far rim)
  hills(r, L, span) {
    const pts = profile(r, L, span);
    const prims = [polyFrom(pts, -2, L.color)];
    if (L.crest) { // a lighter rim along the top
      const rim = pts.map(([x, y]) => [x, y - 0.12]);
      prims.push({ t: 'line', c: L.crest, lw: 0.08, p: pts.flat() }, polyFrom(rim, -2, L.color));
    }
    if (L.trees) prims.push(...GEN.trees(r, { color: L.trees, h: L.treeH || [0.5, 1], gap: L.treeGap, pine: L.pine, ground: pts }, span).prims);
    return { prims };
  },

  // jagged ridges with optional snow above a snow line
  ridge(r, L, span) {
    const pts = profile(r, { ...L, peaky: true }, span);
    const prims = [polyFrom(pts, -2, L.color)];
    if (L.snow) {
      const line = L.snowLine ?? (L.h[0] + (L.h[1] - L.h[0]) * 0.65);
      let seg = [];
      const flush = () => {
        if (seg.length > 2) {
          const back = seg.slice().reverse().map(([x], i) => [x, line - 0.15 - (i % 2) * 0.25 * r()]);
          prims.push({ t: 'poly', c: L.snow, p: [...seg.flat(), ...back.flat()] });
        }
        seg = [];
      };
      for (const p of pts) (p[1] > line ? seg.push(p) : flush());
      flush();
    }
    if (L.shade) { // the far side of each peak in shadow: a darker copy offset down-right
      prims.unshift(polyFrom(pts.map(([x, y]) => [x + 0.6, y - 0.1]), -2, L.shade));
    }
    return { prims };
  },

  // city blocks with windows, setbacks, water tanks and aerials
  skyline(r, L, span) {
    const prims = [], blink = [], beacons = [];
    const win = L.windows;
    for (let x = range(r, [0, 1]); x < span - 1.2;) {
      const w = range(r, L.w || [1.4, 3]), h = range(r, L.h || [2, 5]);
      if (x + w > span - 0.2) break;
      prims.push({ t: 'rect', c: L.color, x, y: -2, w, h: h + 2 });
      let top = h;
      if (r() < (L.setback ?? 0.3) && w > 1.6) { // a narrower storey on top
        const sw = w * range(r, [0.45, 0.7]), sh = range(r, [0.5, 1.4]);
        prims.push({ t: 'rect', c: L.color, x: x + (w - sw) / 2, y: h, w: sw, h: sh });
        top = h + sh;
      }
      if (L.tanks && r() < 0.35) { // a water tank on legs
        const tx = x + w * range(r, [0.2, 0.6]);
        prims.push({ t: 'rect', c: L.color, x: tx, y: h + 0.15, w: 0.45, h: 0.38 }, { t: 'rect', c: L.color, x: tx + 0.04, y: h, w: 0.05, h: 0.16 }, { t: 'rect', c: L.color, x: tx + 0.36, y: h, w: 0.05, h: 0.16 });
      }
      if (r() < (L.aerials ?? 0.25)) {
        const ax = x + w * range(r, [0.3, 0.7]), ah = range(r, [0.5, 1.4]);
        prims.push({ t: 'line', c: L.color, lw: 0.05, p: [ax, top, ax, top + ah] });
        if (L.beacon) beacons.push({ x: ax, y: top + ah, c: L.beacon, period: range(r, [1.4, 2.6]), phase: r() });
      }
      if (win) {
        const lit = r() < (win.lit ?? 0.7);
        for (let wy = 0.35; wy < h - 0.3; wy += win.dy || 0.55) {
          for (let wx = 0.2; wx < w - 0.3; wx += win.dx || 0.42) {
            const on = lit && r() > (win.dark ?? 0.3);
            const cell = { x: x + wx, y: wy, w: win.w || 0.18, h: win.h || 0.24 };
            if (on) prims.push({ t: 'rect', c: win.color, ...cell });
            else if (win.off) prims.push({ t: 'rect', c: win.off, ...cell });
            if (win.blink && r() < win.blink) blink.push({ ...cell, on: win.color, off: win.off || L.color, period: range(r, [3, 9]), phase: r() });
          }
        }
      }
      x += w + range(r, L.gap || [0.1, 0.8]);
    }
    return { prims, blink, beacons };
  },

  // rounded trees or pines standing on a ground line (y = 0 or the given profile)
  trees(r, L, span) {
    const prims = [];
    const groundAt = x => {
      if (!L.ground) return 0;
      const g = L.ground, i = Math.max(0, Math.min(g.length - 1, Math.round((x / span) * (g.length - 1))));
      return g[i][1] - 0.05;
    };
    for (let x = range(r, [0, 2]); x < span - 0.8; x += range(r, L.gap || [0.6, 2.4])) {
      const h = range(r, L.h || [0.8, 1.6]), y = groundAt(x);
      if (L.pine) {
        const w = h * 0.42;
        for (let k = 0; k < 3; k++) {
          const yy = y + h * (0.15 + k * 0.25), ww = w * (1 - k * 0.25);
          prims.push({ t: 'poly', c: L.color, p: [x - ww, yy, x + ww, yy, x, yy + h * 0.45] });
        }
        prims.push({ t: 'rect', c: L.color, x: x - 0.04, y, w: 0.08, h: h * 0.2 });
      } else {
        prims.push({ t: 'rect', c: L.color, x: x - 0.04, y, w: 0.08, h: h * 0.55 });
        const rr = h * 0.32;
        prims.push({ t: 'circ', c: L.color, x, y: y + h * 0.65, r: rr }, { t: 'circ', c: L.color, x: x - rr * 0.6, y: y + h * 0.5, r: rr * 0.75 }, { t: 'circ', c: L.color, x: x + rr * 0.6, y: y + h * 0.52, r: rr * 0.8 });
      }
    }
    return { prims };
  },

  // tower cranes; each jib carries a trolley and hook that move (hooks)
  cranes(r, L, span) {
    const prims = [], hooks = [];
    const n = L.count || 4;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.2 + r() * 0.6) * (span / n), h = range(r, L.h || [4, 6]), c = L.color;
      const jib = range(r, [3.2, 4.4]), back = 1.4;
      prims.push(
        { t: 'rect', c, x: x - 0.12, y: -2, w: 0.24, h: h + 2 },                  // tower
        { t: 'rect', c, x: x - back, y: h, w: back + jib, h: 0.14 },              // jib and counter-jib
        { t: 'rect', c, x: x + 0.1, y: h, w: 0.07, h: 0.9 },                       // mast top
        { t: 'line', c, lw: 0.04, p: [x + 0.13, h + 0.9, x + jib, h + 0.12] },     // ties
        { t: 'line', c, lw: 0.04, p: [x + 0.13, h + 0.9, x - back + 0.1, h + 0.12] },
        { t: 'rect', c, x: x - back, y: h - 0.4, w: 0.7, h: 0.4 },                // counterweight
        { t: 'rect', c, x: x + 0.15, y: h - 0.5, w: 0.5, h: 0.45 },               // cab
      );
      for (let k = 0.3; k < h - 0.2; k += 0.45) prims.push({ t: 'line', c, lw: 0.025, p: [x - 0.12, k, x + 0.12, k + 0.4] }); // lattice
      hooks.push({ x0: x + 0.7, x1: x + jib - 0.3, y: h, drop: range(r, [1.2, 2.6]), period: range(r, [14, 26]), phase: r(), c });
      if (L.beacon) prims.push({ t: 'circ', c: L.beacon, x: x + jib, y: h + 0.14, r: 0.06 });
    }
    return { prims, hooks };
  },

  // boats with masts on the sea line
  masts(r, L, span) {
    const prims = [];
    const n = L.count || 5;
    for (let i = 0; i < n; i++) {
      const x = (i + r() * 0.5) * (span / n), w = range(r, [2.2, 3.4]), mh = range(r, [1.8, 3]), c = L.color;
      prims.push({ t: 'poly', c, p: [x, 0.4, x + w, 0.4, x + w - 0.35, 0, x + 0.25, 0] });
      prims.push({ t: 'rect', c, x: x + w * 0.55, y: 0.4, w: w * 0.25, h: 0.4 });
      prims.push({ t: 'line', c, lw: 0.05, p: [x + w * 0.3, 0.4, x + w * 0.3, 0.4 + mh] });
      prims.push({ t: 'line', c, lw: 0.025, seg: true, p: [x + w * 0.3, 0.4 + mh, x + 0.1, 0.4, x + w * 0.3, 0.4 + mh, x + w * 0.9, 0.4] });
    }
    return { prims };
  },

  // a band of sea from the base line down, with glints that come and go
  sea(r, L, span) {
    const prims = [{ t: 'rect', c: L.color, x: 0, y: -6, w: span, h: 6 }];
    if (L.band) prims.push({ t: 'rect', c: L.band, x: 0, y: -0.25, w: span, h: 0.25 });
    const shimmer = [];
    for (let i = 0; i < (L.glints || 40); i++) shimmer.push({ x: r() * span, y: -range(r, [0.05, 2.5]), w: range(r, [0.4, 1.6]), period: range(r, [1.5, 4]), phase: r(), c: L.glint });
    return { prims, shimmer };
  },

  // circus tents: striped cones with pennants and strings of lights between them
  tents(r, L, span) {
    const prims = [], beacons = [];
    const n = L.count || 6;
    let lastTop = null;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.1 + r() * 0.5) * (span / n), w = range(r, [2.4, 4.2]), h = range(r, [1.6, 2.8]);
      const wall = h * 0.4, cx = x + w / 2;
      prims.push({ t: 'rect', c: L.color, x, y: 0, w, h: wall });
      prims.push({ t: 'poly', c: L.color, p: [x - 0.15, wall, x + w + 0.15, wall, cx, h] });
      for (let k = 1; k < 6; k += 2) { // stripes on the roof
        const a = x - 0.15 + ((w + 0.3) * k) / 6, b = x - 0.15 + ((w + 0.3) * (k + 1)) / 6;
        prims.push({ t: 'poly', c: L.stripe, p: [a, wall, b, wall, cx, h] });
      }
      prims.push({ t: 'line', c: L.color, lw: 0.04, p: [cx, h, cx, h + 0.5] }, { t: 'poly', c: L.flag || L.stripe, p: [cx, h + 0.5, cx + 0.35, h + 0.4, cx, h + 0.3] });
      if (lastTop && L.lights) for (let k = 1; k < 8; k++) {
        const t = k / 8, sag = Math.sin(t * Math.PI) * 0.5;
        beacons.push({ x: lastTop[0] + (cx - lastTop[0]) * t, y: lastTop[1] + (h - lastTop[1]) * t - sag, c: L.lights[k % L.lights.length], period: 1.2 + (k % 3) * 0.4, phase: r(), soft: true });
      }
      lastTop = [cx, h];
    }
    return { prims, beacons };
  },

  // the moon base: domes and towers with windows and warning lights
  domes(r, L, span) {
    const prims = [], beacons = [];
    const n = L.count || 5;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.2 + r() * 0.6) * (span / n), rr = range(r, [0.8, 1.6]);
      prims.push({ t: 'circ', c: L.color, x, y: 0, r: rr });
      if (L.window) for (let k = -1; k <= 1; k++) prims.push({ t: 'rect', c: L.window, x: x + k * rr * 0.4 - 0.08, y: rr * 0.25, w: 0.16, h: 0.1 });
      if (r() < 0.6) { // a mast with a light
        const mx = x + rr * 0.9, mh = range(r, [1.2, 2.2]);
        prims.push({ t: 'line', c: L.color, lw: 0.06, p: [mx, 0, mx, mh] }, { t: 'rect', c: L.color, x: mx - 0.3, y: mh - 0.1, w: 0.6, h: 0.08 });
        beacons.push({ x: mx, y: mh, c: L.beacon || '#ff5a4a', period: range(r, [1.5, 2.5]), phase: r() });
      }
    }
    return { prims, beacons };
  },

  // quarry terraces: stepped rock with strata lines
  terraces(r, L, span) {
    const pts = [];
    let y = range(r, L.h || [1, 3]);
    for (let x = 0; x < span; x += range(r, [2, 5])) {
      pts.push([x, y]);
      const ny = Math.max(L.h[0], Math.min(L.h[1], y + (r() < 0.5 ? -1 : 1) * range(r, [0.3, 0.9])));
      pts.push([x + 0.3, ny]);
      y = ny;
    }
    pts.push([span, pts[0][1]]);
    const prims = [polyFrom(pts, -2, L.color)];
    // strata: the terrace outline repeated lower down, so the lines follow the steps
    if (L.strata) for (let k = 0.4; k < 2.4; k += 0.55) prims.push({ t: 'line', c: L.strata, lw: 0.05, p: pts.flatMap(([x, y]) => [x, y - k]) });
    if (L.crest) prims.push({ t: 'line', c: L.crest, lw: 0.07, p: pts.flat() });
    return { prims };
  },
};

// Foreground silhouettes: small pieces near the bottom edge (bushes, posts, rocks), each its own
// sprite so it can fade on its own.
const FG = {
  grass(r, c) { const p = []; for (let i = 0; i < 9; i++) { const x = r() * 0.9, h = 0.25 + r() * 0.45; p.push({ t: 'poly', c, p: [x - 0.04, 0, x + 0.04, 0, x + (r() - 0.5) * 0.2, h] }); } return { w: 1, h: 0.7, prims: p }; },
  bush(r, c) { const w = 0.9 + r() * 0.8; return { w, h: 0.7, prims: [{ t: 'circ', c, x: w * 0.3, y: 0.15, r: 0.35 }, { t: 'circ', c, x: w * 0.65, y: 0.2, r: 0.42 }, { t: 'rect', c, x: 0, y: -0.2, w, h: 0.35 }] }; },
  post(r, c) { const h = 0.9 + r() * 0.6; return { w: 1.2, h, prims: [{ t: 'rect', c, x: 0, y: 0, w: 0.12, h }, { t: 'rect', c, x: 0, y: h * 0.75, w: 1.2, h: 0.06 }, { t: 'rect', c, x: 1.08, y: 0, w: 0.12, h }] }; },
  rock(r, c) { const w = 0.6 + r() * 0.9, h = 0.3 + r() * 0.4; return { w, h, prims: [{ t: 'poly', c, p: [0, 0, w * 0.15, h * 0.7, w * 0.5, h, w * 0.85, h * 0.6, w, 0] }] }; },
  vent(r, c) { const h = 0.6 + r() * 0.7; return { w: 0.5, h, prims: [{ t: 'rect', c, x: 0.12, y: 0, w: 0.16, h }, { t: 'rect', c, x: 0, y: h, w: 0.4, h: 0.1 }] }; },
  cone(r, c) { return { w: 0.45, h: 0.55, prims: [{ t: 'poly', c, p: [0, 0, 0.45, 0, 0.26, 0.55, 0.19, 0.55] }, { t: 'rect', c, x: -0.05, y: 0, w: 0.55, h: 0.06 }] }; },
  bollard(r, c) { return { w: 0.5, h: 0.6, prims: [{ t: 'rect', c, x: 0.08, y: 0, w: 0.34, h: 0.45 }, { t: 'rect', c, x: 0, y: 0.45, w: 0.5, h: 0.12 }] }; },
  rail(r, c) { return { w: 1.6, h: 0.9, prims: [{ t: 'rect', c, x: 0, y: 0, w: 0.07, h: 0.9 }, { t: 'rect', c, x: 0.8, y: 0, w: 0.07, h: 0.9 }, { t: 'rect', c, x: 0, y: 0.85, w: 1.6, h: 0.06 }, { t: 'rect', c, x: 0, y: 0.45, w: 1.6, h: 0.04 }] }; },
  pine(r, c) { const h = 1 + r() * 0.8, w = h * 0.4; return { w: w * 2, h, prims: [0, 1, 2].map(k => ({ t: 'poly', c, p: [0 + k * w * 0.2, h * k * 0.25, w * 2 - k * w * 0.2, h * k * 0.25, w, h * (0.45 + k * 0.25)] })) }; },
  drum(r, c) { return { w: 0.55, h: 0.7, prims: [{ t: 'rect', c, x: 0, y: 0, w: 0.55, h: 0.7 }] }; },
};

export function buildScene(theme) {
  const sc = theme.scene;
  if (!sc) return { layers: [], foreground: null };
  const layers = sc.layers.map((L, i) => {
    const r = rng((sc.seed || 1) * 7919 + i * 1013);
    const span = L.span || SPAN;
    const out = GEN[L.kind](r, L, span);
    let top = 0.5, bottom = 0;
    for (const p of out.prims) {
      const ys = p.t === 'rect' ? [p.y, p.y + p.h] : p.t === 'circ' ? [p.y - p.r, p.y + p.r] : p.p.filter((_, k) => k % 2);
      for (const y of ys) { top = Math.max(top, y); bottom = Math.min(bottom, y); }
    }
    for (const b of out.beacons || []) top = Math.max(top, b.y + 0.2);
    return { ...L, span, prims: out.prims, blink: out.blink || [], beacons: out.beacons || [], hooks: out.hooks || [], shimmer: out.shimmer || [], top: top + 0.3, bottom: Math.max(bottom, -2) };
  });
  let foreground = null;
  if (sc.foreground) {
    const F = sc.foreground, r = rng((sc.seed || 1) * 104729 + 17);
    const span = F.span || 60, items = [];
    for (let x = range(r, [0, 3]); x < span - 1.5; x += range(r, F.gap || [4, 9])) {
      const kind = F.kinds[Math.floor(r() * F.kinds.length)];
      items.push({ x, kind, ...FG[kind](r, F.color) });
    }
    foreground = { ...F, span, items };
  }
  return { layers, foreground };
}

// How visible a foreground piece is: fully at `far` or more from every protected rectangle (the
// player, the spawn mark, the finish zone), not at all within `near`. Rectangles are
// { x0, y0, x1, y1 } in the same units (screen pixels in the game).
export function rectGap(a, b) {
  const dx = Math.max(0, a.x0 - b.x1, b.x0 - a.x1), dy = Math.max(0, a.y0 - b.y1, b.y0 - a.y1);
  return Math.hypot(dx, dy);
}
export function foregroundAlpha(item, protect, near, far) {
  let a = 1;
  for (const p of protect) a = Math.min(a, Math.max(0, Math.min(1, (rectGap(item, p) - near) / (far - near))));
  return a;
}

// Sky helpers for scenery.js: the colour of a time-varying light (0..1 brightness), pure.
export const blinkOn = (b, t) => ((t / b.period + b.phase) % 1) < (b.duty ?? 0.5);
export const pulse = (b, t) => 0.5 + 0.5 * Math.sin(TAU * (t / b.period + b.phase));
