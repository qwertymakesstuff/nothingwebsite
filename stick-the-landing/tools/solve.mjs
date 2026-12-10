// Level-design helper (Node only; the game never loads it). For one objective it plays every
// hold length from a fresh world and reports what happens, so zones, jump overrides and star
// thresholds can be placed by measurement instead of guesswork.
//
//   node stick-the-landing/tools/solve.mjs                       every level, tuck, one strip per objective
//   node stick-the-landing/tools/solve.mjs harbour               one level
//   node stick-the-landing/tools/solve.mjs harbour --shape pike  one level, one shape
//   node stick-the-landing/tools/solve.mjs --shape all           every shape, objective by objective
//   node stick-the-landing/tools/solve.mjs --world 2             one world (default: every level)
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
  let td = null, out = null, first = null;
  for (let tick = 0; tick < maxTicks && !out; tick++) {
    game.step({ held: tick >= wait && tick < wait + hold });
    for (const e of game.drainEvents()) {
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

const isMain = typeof process !== 'undefined' && process.argv?.[1] && import.meta.url === 'file://' + process.argv[1];
if (isMain) {
  const args = process.argv.slice(2);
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
