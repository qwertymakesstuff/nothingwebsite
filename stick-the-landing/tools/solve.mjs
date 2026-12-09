// Level-design helper (Node only; the game never loads it). For one objective it plays every
// hold length from a fresh world and reports what happens, so zones, jump overrides and star
// thresholds can be placed by measurement instead of guesswork.
//
//   node stick-the-landing/tools/solve.mjs                       every level, tuck, one strip per objective
//   node stick-the-landing/tools/solve.mjs harbour               one level
//   node stick-the-landing/tools/solve.mjs harbour --shape pike  one level, one shape
//   node stick-the-landing/tools/solve.mjs --shape all           every shape, objective by objective
//
// Strip legend, one character per hold length (in 60 Hz ticks, crouch included, from 1):
//   P perfect  G good  S sloppy  o feet down outside the zone  s in the zone but short of
//   minRotation  . fail (crash, over / under-rotated, fell, pit)

import { Game } from '../js/game.js';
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

// Every objective of a level, plus the score sums the star thresholds are derived from.
export function solveLevel(level, opts) {
  const objectives = level.objectives.map((_, i) => solveObjective(level, i, opts));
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
  const only = args[0];
  const line = o => o.windows.map(w => `${w.from}-${w.to}${w.perfect ? ` P${w.perfect.from}-${w.perfect.to}` : ' noP'} max ${w.maxRotation.toFixed(0)}° best ${w.best.points}`).join(' | ') || 'UNSOLVABLE';
  for (const level of LEVELS.filter(l => !only || l.id === only)) {
    const rs = shapes.map(shape => solveLevel(level, { shape }));
    const head = rs.map((r, i) => `${shapes.length > 1 ? shapes[i] + ' ' : ''}best ${r.bestScore}  middle ${r.middleScore}`).join(' · ');
    console.log(`\n${level.id} (${level.name})  ${head}  stars ${level.stars.join(' / ')}`);
    level.objectives.forEach((_, i) => {
      for (const [k, r] of rs.entries()) {
        const o = r.objectives[i];
        const tag = shapes.length > 1 ? `${shapes[k].padEnd(6)} ` : '';
        console.log(`  ${k === 0 ? String(i + 1) : ' '} ${k === 0 ? o.name.padEnd(22) : ''.padEnd(22)} ${tag}${line(o)}`);
        console.log(`    ${tag ? ''.padEnd(7) : ''}${o.strip}`);
      }
    });
  }
}
