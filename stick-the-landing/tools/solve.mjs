// Level-design helper (Node only; the game never loads it). For one objective it plays every
// hold length from a fresh world and reports what happens, so zones, jump overrides and star
// thresholds can be placed by measurement instead of guesswork.
//
//   node stick-the-landing/tools/solve.mjs                       every level, tuck, one strip per objective
//   node stick-the-landing/tools/solve.mjs harbour               one level
//   node stick-the-landing/tools/solve.mjs harbour --shape pike  one level, one shape
//   node stick-the-landing/tools/solve.mjs --shape all           every shape, objective by objective
//   node stick-the-landing/tools/solve.mjs --world 2             one world (default: every level)
//   node stick-the-landing/tools/solve.mjs --windows             write js/windows.js (practice feedback, Phase 6)
//
// Phase 5: trampolines and gravity need nothing special (the game handles them). An objective
// that allows only some shapes is solved with the shape asked for if allowed, else its first
// allowed shape (shown as [pike] etc.). A timed objective (its zone rides on a moving platform:
// finish.on) also depends on when the button is pressed, so it is solved for every press tick
// over one platform cycle (`wait` = ticks after the spawn): the report gives the best press, and
// the press tolerance (the longest run of consecutive press ticks whose window is 8+ ticks).
//
// Strip legend, one character per hold length (in 60 Hz ticks, crouch included, from 1):
//   P perfect  G good  S sloppy  o feet down outside the zone  s in the zone but short of
//   minRotation  . fail (crash, over / under-rotated, fell, pit)

import { Game } from '../js/game.js';
import { CAMPAIGN, WORLDS } from '../js/worlds.js';
import { allowedShapes } from '../js/levels.js';
import { platformCycle } from '../js/physics.js';
import { TICK_HZ } from '../js/config.js';
import { LEVELS } from '../js/levels.js';
import { SHAPE_ORDER } from '../js/tuning.js';

// One attempt: stand `wait` ticks, hold for `hold` ticks, let go, run until it resolves.
// shape: the player's shape (default tuck).
export function attemptObjective(level, obj, hold, { wait = 30, maxTicks = 480, shape } = {}) {
  const game = new Game({ level, shape });   // a fresh world every time
  if (obj) { game.index = obj; game.spawn(); }
  let td = null, out = null, first = null, headroom = null, tookOff = false;
  const glass = [];
  // Phase 8: the least room between any body part and a ceiling above it (m), from take-off until
  // the attempt resolves; null if it never flies under a ceiling.
  const ceilings = level.terrain.filter(t => t.ceiling && !t.points);
  const room = () => {
    for (const b of game.player.body.list) {
      for (let f = b.getFixtureList(); f; f = f.getNext()) {
        const bb = f.getAABB(0), x0 = bb.lowerBound.x, x1 = bb.upperBound.x, top = bb.upperBound.y;
        for (const c of ceilings) {
          if (x1 < c.x || x0 > c.x + c.w || top > c.y + c.h) continue;   // not under it
          if (bb.lowerBound.y > c.y) continue;                            // above it
          const gap = c.y - top;
          if (headroom === null || gap < headroom) headroom = gap;
        }
      }
    }
  };
  for (let tick = 0; tick < maxTicks && !out; tick++) {
    game.step({ held: tick >= wait && tick < wait + hold });
    if (tookOff && ceilings.length) room();
    for (const e of game.drainEvents()) {
      if (e.type === 'takeoff') tookOff = true;
      if (e.type === 'glass') glass.push(e.id);
      if (e.type === 'touchdown') td = e;
      if (e.type === 'complete' || e.type === 'outside' || e.type === 'short' || e.type === 'fail') out = e;
      if ((e.type === 'touchdown' || e.type === 'fail') && first === null) first = tick;
    }
  }
  const p = game.player;
  return {
    hold,
    outcome: out ? out.type : 'none',
    grade: out?.type === 'complete' ? out.grade : null,
    reason: out?.reason ?? null,
    points: out?.points ?? 0,
    rotation: td?.rotation ?? p.rotation,
    offset: td?.offset ?? null,
    feet: p.feetPositions(),
    // the flight ended (touchdown or fail) before the button was let go: longer holds are the same
    stillHeld: first !== null && first < wait + hold,
    glass,                 // Phase 8: pane ids broken, in order
    headroom,              // Phase 8: least gap to a ceiling (m), or null
  };
}

// Scans hold lengths from `min` up and stops once holding longer cannot change anything (the
// attempt resolved while still held, several times in a row) or at `max`.
export function solveObjective(level, obj, { min = 1, max = 220, wait = 30, shape } = {}) {
  const attempts = [];
  let late = 0;
  for (let h = min; h <= max; h++) {
    const a = attemptObjective(level, obj, h, { wait, shape });
    attempts.push(a);
    late = a.stillHeld ? late + 1 : 0;
    if (late >= 4) break;
  }
  // windows = runs of consecutive successful holds
  const windows = [];
  for (const a of attempts) {
    const w = windows[windows.length - 1];
    if (a.outcome !== 'complete') continue;
    if (w && w.to === a.hold - 1) { w.to = a.hold; w.attempts.push(a); } else windows.push({ from: a.hold, to: a.hold, attempts: [a] });
  }
  for (const w of windows) {
    w.length = w.to - w.from + 1;
    const perf = w.attempts.filter(a => a.grade === 'perfect');
    w.perfect = perf.length ? { from: perf[0].hold, to: perf[perf.length - 1].hold, length: perf.length } : null;
    w.best = w.attempts.reduce((b, a) => (a.points > b.points ? a : b));
    w.maxRotation = Math.max(...w.attempts.map(a => a.rotation));
    w.middle = w.attempts[Math.floor(w.attempts.length / 2)];
  }
  const best = windows.length ? windows.reduce((b, w) => (w.best.points > b.points ? w.best : b), windows[0].best) : null;
  const strip = attempts.map(a => a.outcome === 'complete' ? a.grade[0].toUpperCase() : a.outcome === 'outside' ? 'o' : a.outcome === 'short' ? 's' : '.').join('');
  return { level: level.id, objective: obj, name: level.objectives[obj].name, shape: shape || 'tuck', attempts, windows, best, strip };
}

// The shape an objective is solved with: the one asked for if the objective allows it, else its
// first allowed shape.
export function shapeFor(level, obj, shape = 'tuck') {
  const ok = allowedShapes(level.objectives[obj], SHAPE_ORDER);
  return ok.includes(shape) ? shape : ok[0];
}
export const isTimed = (level, obj) => !!level.objectives[obj].finish.on;

// One platform cycle of press ticks for a timed objective (at least 1, so the button starts up).
export function pressRange(level, obj) {
  const z = level.objectives[obj].finish, p = (level.platforms || []).find(q => q.id === z.on);
  const period = p ? Math.round(platformCycle(p).period * TICK_HZ) : 60;
  return [1, period];
}

// Timed objectives: the widest window for every press tick in `presses` (default: one cycle).
// Each press scans holds outward from the last press's window, so a cycle costs about 20
// attempts per press. Returns { presses: [{ press, window }], best, tolerance }:
//   best       the press whose window has the most Perfect ticks (then the most ticks)
//   tolerance  { from, to, length }: the longest run of consecutive presses with an 8+ tick window
export function solvePresses(level, obj, { shape, presses = pressRange(level, obj), step = 1, holds = [20, 160] } = {}) {
  const out = [];
  let guess = null;
  for (let press = presses[0]; press <= presses[1]; press += step) {
    const lo = guess ? Math.max(holds[0], guess.from - 6) : holds[0];
    let o = solveObjective(level, obj, { min: lo, max: guess ? Math.min(holds[1], guess.to + 8) : holds[1], wait: press, shape });
    let w = o.windows.reduce((b, x) => (!b || x.length > b.length ? x : b), null);
    // the window reaches the scan's edge: scan the whole range instead
    if (guess && (!w || w.from === lo || w.to >= guess.to + 8)) {
      o = solveObjective(level, obj, { min: holds[0], max: holds[1], wait: press, shape });
      w = o.windows.reduce((b, x) => (!b || x.length > b.length ? x : b), null);
    }
    out.push({ press, window: w, solved: o });
    guess = w || null;
  }
  const score = r => (r.window ? (r.window.perfect?.length || 0) * 1000 + r.window.length : -1);
  const best = out.reduce((b, r) => (score(r) > score(b) ? r : b), out[0]);
  let tolerance = { from: null, to: null, length: 0 }, run = null;
  for (const r of out) {
    if (r.window && r.window.length >= 8) {
      run = run && run.to === r.press - step ? { ...run, to: r.press } : { from: r.press, to: r.press };
      const len = run.to - run.from + 1;     // in press ticks (with step > 1, sampled)
      if (len > tolerance.length) tolerance = { ...run, length: len };
    } else run = null;
  }
  return { presses: out, best, tolerance };
}

// Every objective of a level, plus the score sums the star thresholds are derived from. Timed
// objectives use their best press tick.
export function solveLevel(level, opts = {}) {
  const objectives = level.objectives.map((_, i) => {
    const shape = shapeFor(level, i, opts.shape);
    if (!isTimed(level, i)) return solveObjective(level, i, { ...opts, shape });
    const ps = solvePresses(level, i, { ...opts, shape });
    return { ...ps.best.solved, press: ps.best.press, tolerance: ps.tolerance, presses: ps.presses };
  });
  const sum = pick => objectives.reduce((s, o) => s + (o.windows.length ? pick(o) : 0), 0);
  return {
    level: level.id,
    objectives,
    bestScore: sum(o => o.best.points),            // the most each objective can give
    // every objective landed at the middle of its first (single) window
    middleScore: sum(o => o.windows[0].middle.points),
  };
}

// ── Practice window data (Phase 6) ──────────────────────────────────────────────
// `node stick-the-landing/tools/solve.mjs --windows` writes js/windows.js: for every objective
// whose zone stands still and every shape it allows, the hold lengths that land and that land
// Perfect, as [from, to] runs. The standing player sways a little until it settles (about 6 s),
// so the windows move by a tick or so with the time between the spawn and the press. They are
// solved for every press time in WINDOWS_WAITS (0.25 s to 3 s after the spawn):
//   perfect / lands        holds that are Perfect / land in the zone at EVERY sampled press time
//   canPerfect / canLand   holds that are Perfect / land at SOME sampled press time
// Practice mode shows them after each attempt. `source` is a hash of the files the simulation is
// built from; the features test checks it, so a change to any of them asks for a regeneration.
export const WINDOWS_WAIT = 30;                                        // the reference press time
export const WINDOWS_WAITS = [15, 30, 45, 60, 75, 90, 120, 150, 180];  // ticks after the spawn
export const WINDOWS_MIN_HOLD = 1;
export const WINDOW_SOURCES = ['js/config.js', 'js/tuning.js', 'js/levels.js', 'js/world2.js', 'js/world3.js', 'js/worlds.js', 'js/physics.js', 'js/player.js', 'js/ragdoll.js', 'js/scoring.js', 'js/game.js', 'vendor/planck.mjs'];
const ROOT = new URL('..', import.meta.url);

// FNV-1a over the sources (line endings normalized), as 8 hex digits.
export async function sourceHash() {
  const { readFileSync } = await import('node:fs');
  let h = 0x811c9dc5;
  for (const f of WINDOW_SOURCES) {
    const text = readFileSync(new URL(f, ROOT), 'utf8').replace(/\r\n/g, '\n');
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  }
  return h.toString(16).padStart(8, '0');
}

const runsOf = holds => {
  const out = [];
  for (const h of [...holds].sort((a, b) => a - b)) { const r = out[out.length - 1]; if (r && r[1] === h - 1) r[1] = h; else out.push([h, h]); }
  return out;
};

// One objective and shape at one press time: the sets of holds that land and that land Perfect.
// The reference press time scans every hold; the others scan around its landings (`near`) with
// 8 ticks to spare, which the windows never move by.
export function holdSets(level, obj, shape, wait, near = null) {
  const range = near && near.length ? { min: Math.max(1, near[0] - 8), max: near[near.length - 1] + 8 } : { min: WINDOWS_MIN_HOLD };
  const o = solveObjective(level, obj, { ...range, wait, shape });
  const ok = o.attempts.filter(a => a.outcome === 'complete');
  return { lands: new Set(ok.map(a => a.hold)), perfect: new Set(ok.filter(a => a.grade === 'perfect').map(a => a.hold)) };
}

// One objective and shape: { perfect, lands, canPerfect, canLand } as [from, to] runs.
export function windowEntry(level, obj, shape, waits = WINDOWS_WAITS) {
  const ref = holdSets(level, obj, shape, WINDOWS_WAIT);
  const near = [...ref.lands].sort((a, b) => a - b);
  const all = waits.map(w => (w === WINDOWS_WAIT ? ref : holdSets(level, obj, shape, w, near)));
  const every = k => [...all[0][k]].filter(h => all.every(x => x[k].has(h)));
  const some = k => all.flatMap(x => [...x[k]]);
  return { perfect: runsOf(every('perfect')), lands: runsOf(every('lands')), canPerfect: runsOf(new Set(some('perfect'))), canLand: runsOf(new Set(some('lands'))) };
}

// { <level id>: [ per objective: null (timed) | { <shape>: entry } ] }
export function windowTable(levels = CAMPAIGN, onProgress) {
  const table = {};
  for (const level of levels) {
    table[level.id] = level.objectives.map((o, i) => {
      if (isTimed(level, i)) return null;
      const out = {};
      for (const shape of allowedShapes(o, SHAPE_ORDER)) { out[shape] = windowEntry(level, i, shape); onProgress?.(level.id, i, shape); }
      return out;
    });
  }
  return table;
}

export function windowsModule(table, hash) {
  const lines = Object.entries(table).map(([id, objs]) => `  ${id}: [\n${objs.map(o => `    ${JSON.stringify(o)},`).join('\n')}\n  ],`);
  return `// Generated by \`node stick-the-landing/tools/solve.mjs --windows\` (Phase 6). Do not edit by hand.
// Practice-mode feedback: per level id, per objective, per allowed shape, hold lengths in ticks
// (crouch included) as [from, to] runs, solved for presses ${WINDOWS_WAITS.join(', ')} ticks after the spawn:
//   perfect / lands        Perfect / in the zone whenever the press comes (every sampled time)
//   canPerfect / canLand   Perfect / in the zone for some press times
// null = the zone rides on a moving platform (timed: outcome only).
export const WINDOWS_WAIT = ${WINDOWS_WAIT};
export const WINDOWS_WAITS = ${JSON.stringify(WINDOWS_WAITS)};
export const WINDOWS_SOURCE = '${hash}';
export const WINDOWS = {
${lines.join('\n')}
};
`;
}

const isMain = typeof process !== 'undefined' && process.argv?.[1] && import.meta.url === 'file://' + process.argv[1];
if (isMain) {
  const args = process.argv.slice(2);
  if (args.includes('--windows')) {
    const { writeFileSync } = await import('node:fs');
    const t0 = Date.now();
    const table = windowTable(CAMPAIGN, (id, i, shape) => process.stderr.write(`${id} ${i + 1} ${shape}\n`));
    writeFileSync(new URL('js/windows.js', ROOT), windowsModule(table, await sourceHash()));
    console.log(`wrote js/windows.js in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    process.exit(0);
  }
  const at = args.indexOf('--shape');
  const shapeArg = at >= 0 ? args.splice(at, 2)[1] : 'tuck';
  const shapes = shapeArg === 'all' ? SHAPE_ORDER : [shapeArg];
  if (!shapes.every(s => SHAPE_ORDER.includes(s))) { console.error(`unknown shape ${shapeArg}; shapes: ${SHAPE_ORDER.join(', ')}, all`); process.exit(1); }
  const wat = args.indexOf('--world');
  const world = wat >= 0 ? Number(args.splice(wat, 2)[1]) : null;
  const only = args[0];
  const line = o => o.windows.map(w => `${w.from}-${w.to}${w.perfect ? ` P${w.perfect.from}-${w.perfect.to}` : ' noP'} max ${w.maxRotation.toFixed(0)}° best ${w.best.points}`).join(' | ') || 'UNSOLVABLE';
  const pool = world ? (WORLDS.find(w => w.id === world)?.levels || []) : CAMPAIGN;
  for (const level of pool.filter(l => !only || l.id === only)) {
    const rs = shapes.map(shape => solveLevel(level, { shape }));
    const head = rs.map((r, i) => `${shapes.length > 1 ? shapes[i] + ' ' : ''}best ${r.bestScore}  middle ${r.middleScore}`).join(' · ');
    console.log(`\n${level.id} (${level.name})  ${head}  stars ${level.stars.join(' / ')}`);
    level.objectives.forEach((_, i) => {
      for (const [k, r] of rs.entries()) {
        const o = r.objectives[i];
        const tag = shapes.length > 1 ? `${shapes[k].padEnd(6)} ` : '';
        const used = o.shape !== shapes[k] ? `[${o.shape}] ` : '';
        const timed = o.press ? ` · press ${o.press} · tolerance ${o.tolerance.length} (${o.tolerance.from ?? '-'}-${o.tolerance.to ?? '-'})` : '';
        console.log(`  ${k === 0 ? String(i + 1) : ' '} ${k === 0 ? o.name.padEnd(22) : ''.padEnd(22)} ${tag}${used}${line(o)}${timed}`);
        console.log(`    ${tag ? ''.padEnd(7) : ''}${o.strip}`);
      }
    });
  }
}
