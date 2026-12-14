import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const dir = new URL('../../stick-the-landing/js/', import.meta.url);
const load = f => import(new URL(f, dir));
const { Game, insideZone } = await load('game.js');
const { LEVELS, surfaceY, starsFor } = await load('levels.js');
const { THEMES } = await load('themes.js');
const { trickScore, landingOffset, gradeLanding, gradeLimits, multiplier, landingPoints } = await load('scoring.js');
const { GRADE, MULTIPLIER, JUMP_LIMITS, JUMP_VX, JUMP_VY, SPIN_IMPULSE, LIMP_TIME, TRICKS, DEFAULT_TRICK, SHAPES, SHAPE_ORDER, DEFAULT_SHAPE, POSES } = await load('tuning.js');
const { PARTS, JOINTS } = await load('ragdoll.js');
const { jumpParams, trickFor, shapeFor, trickName } = await load('player.js');
const { memoryStorage, loadProgress, recordResult, isUnlocked, levelStars, levelBest, emptyProgress, totalStars, shapeUnlocked, unlockedShapes, newUnlocks } = await load('save.js');
const { Input, isUiTarget, shapeKey, UI_SELECTOR } = await load('input.js');
const { BEST_KEY, SAVE_KEY, SETTINGS_KEY, SLUG, TICK, LIVES } = await load('config.js');
const { defaultSettings, sanitizeSettings, loadSettings, saveSettings } = await load('settings.js');
const { createAudio } = await load('audio.js');
const { solveLevel, attemptObjective } = await import(new URL('../../stick-the-landing/tools/solve.mjs', import.meta.url));

// ── Helpers ──────────────────────────────────────────────────────────────────
// Plays one attempt at objective `obj`: wait 30 ticks, hold the button for `hold` ticks, then let
// go and run until the attempt resolves. Returns the events and a per-tick NaN check.
function attempt(obj, hold, { game = new Game(), maxTicks = 420 } = {}) {
  if (game.index !== obj) { game.index = obj; game.spawn(); }
  const events = [];
  let nan = false, done = null;
  for (let t = 0; t < maxTicks && !done; t++) {
    game.step({ held: t >= 30 && t < 30 + hold });
    if (game.player.body.hasNaN()) { nan = true; break; }
    for (const e of game.drainEvents()) {
      events.push(e);
      if (['complete', 'outside', 'fail'].includes(e.type)) done = e;
    }
  }
  return { game, events, nan, done };
}

const snapshot = g => { const out = []; for (let b = g.world.getBodyList(); b; b = b.getNext()) { const p = b.getPosition(); out.push([p.x, p.y, b.getAngle()]); } return out; };

// ── Modules ──────────────────────────────────────────────────────────────────
test('every stick-the-landing module has valid syntax', () => {
  const root = new URL('../../stick-the-landing/', import.meta.url).pathname;
  const files = [];
  const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) f.isDirectory() ? walk(path.join(d, f.name)) : /\.(m?js)$/.test(f.name) && files.push(path.join(d, f.name)); };
  walk(root);
  assert.ok(files.length >= 14, `found ${files.length} files`);
  for (const f of files) {
    const r = spawnSync(process.execPath, ['--check', f]);
    assert.equal(r.status, 0, `${f}: ${r.stderr}`);
  }
});

test('the game folder uses only relative paths and has no build files', () => {
  const root = new URL('../../stick-the-landing/', import.meta.url);
  const html = fs.readFileSync(new URL('index.html', root), 'utf8');
  assert.doesNotMatch(html, /(href|src)="\//, 'index.html has a root-absolute path');
  for (const f of [...fs.readdirSync(new URL('js/', root)).map(f => 'js/' + f), ...fs.readdirSync(new URL('tools/', root)).map(f => 'tools/' + f)]) {
    const src = fs.readFileSync(new URL(f, root), 'utf8');
    assert.doesNotMatch(src, /from '\//, `${f} imports from a root-absolute path`);
    assert.doesNotMatch(src, /Backflip Madness/i);
  }
  assert.ok(!fs.existsSync(new URL('package.json', root)));
  assert.ok(fs.existsSync(new URL('vendor/planck.mjs', root)) && fs.existsSync(new URL('vendor/planck-LICENSE.txt', root)));
});

test('the ragdoll has 16 parts and 15 hinges', () => {
  assert.equal(PARTS.length, 16);
  assert.equal(JOINTS.length, 15);
  const g = new Game();
  assert.equal(g.player.body.list.length, 16);
  assert.equal(Object.keys(g.player.body.joints).length, 15);
  const top = Math.max(...PARTS.map(p => p.y + (p.circle ?? p.hh)));
  assert.ok(Math.abs(top - 1.82) < 0.005, `height ${top}`);
});

// ── Scoring and grading ──────────────────────────────────────────────────────
test('trick score is 1000 per 360°', () => {
  assert.equal(trickScore(0), 0);
  assert.equal(trickScore(-30), 0);
  assert.equal(trickScore(180), 500);
  assert.equal(trickScore(360), 1000);
  assert.equal(trickScore(720), 2000);
  assert.equal(trickScore(371), 1031);
  for (let d = 10; d < 1100; d += 7.3) assert.ok(Math.abs(trickScore(d) - d / 0.36) <= Math.max(1, d / 0.36 * 0.01));
});

test('landing offset wraps to (-180, 180]', () => {
  assert.equal(landingOffset(0), 0);
  assert.equal(landingOffset(370), 10);
  assert.equal(landingOffset(350), -10);
  assert.equal(landingOffset(720), 0);
  assert.equal(landingOffset(180), 180);
  assert.equal(landingOffset(-190), 170);
  assert.equal(landingOffset(-10), -10);
});

test('landing grades at and around every boundary', () => {
  const eps = 0.001;
  assert.equal(gradeLanding(0), 'perfect');
  assert.equal(gradeLanding(GRADE.perfect), 'perfect');
  assert.equal(gradeLanding(-GRADE.perfect), 'perfect');
  assert.equal(gradeLanding(GRADE.perfect + eps), 'good');
  assert.equal(gradeLanding(-GRADE.perfect - eps), 'good');
  assert.equal(gradeLanding(GRADE.good), 'good');
  assert.equal(gradeLanding(-GRADE.good), 'good');
  // over-rotated: Good runs right up to the fail limit (Phase 3 measured no survivable Sloppy band
  // past 24°); under-rotated: Sloppy between Good and the fail limit
  assert.equal(gradeLanding(GRADE.sloppyOver), GRADE.sloppyOver > GRADE.good ? 'sloppy' : 'good');
  assert.equal(gradeLanding(GRADE.sloppyOver + eps), 'fail');
  assert.equal(gradeLanding(-GRADE.good - eps), 'sloppy');
  assert.equal(gradeLanding(-GRADE.sloppyUnder), 'sloppy');
  assert.equal(gradeLanding(-GRADE.sloppyUnder - eps), 'fail');
  assert.equal(gradeLanding(180), 'fail');
  assert.ok(GRADE.perfect < GRADE.good && GRADE.good <= GRADE.sloppyOver && GRADE.good < GRADE.sloppyUnder);
  // Phase 3 widened the grades only within the brief's bounds (Perfect <= ±16, Good <= ±28)
  assert.ok(GRADE.perfect <= 16 && GRADE.good <= 28);
  // a trick's own fail limit cuts the Good band short; the backflip uses GRADE unchanged
  const front = gradeLimits(TRICKS.front);
  assert.equal(gradeLimits(TRICKS.back), GRADE);
  assert.ok(front.sloppyOver < GRADE.sloppyOver && front.perfect === GRADE.perfect && front.sloppyUnder === GRADE.sloppyUnder);
  assert.equal(gradeLanding(front.sloppyOver, front), 'good');
  assert.equal(gradeLanding(front.sloppyOver + eps, front), 'fail');
  assert.equal(gradeLanding(-GRADE.sloppyUnder, front), 'sloppy');
});

test('multipliers and landing points', () => {
  assert.deepEqual(MULTIPLIER, { perfect: 2, good: 1.5, sloppy: 1, fail: 0 });
  assert.equal(multiplier('perfect'), 2);
  assert.equal(multiplier('nonsense'), 0);
  assert.equal(landingPoints(360, 'perfect'), 2000);
  assert.equal(landingPoints(360, 'good'), 1500);
  assert.equal(landingPoints(360, 'sloppy'), 1000);
  assert.equal(landingPoints(360, 'fail'), 0);
});

// ── Physics ──────────────────────────────────────────────────────────────────
test('a scripted jump rotates at least 300° with no NaN, and the live score matches the rotation', () => {
  const g = new Game();
  let unwrapped = 0, lastA = null, nan = false, landed = null, checked = 0;
  for (let t = 0; t < 300 && !landed; t++) {
    g.step({ held: t >= 30 && t < 93 });   // 63 ticks: the middle of the flat-ground window
    const p = g.player;
    if (p.body.hasNaN()) { nan = true; break; }
    // independent measurement: sum the wrapped per-tick change of the torso angle
    const a = p.torso.getAngle();
    if (p.state === 'jump' || p.state === 'air') {
      if (lastA === null) lastA = p.takeoffAngle; // first tick of the flight
      let d = a - lastA; d = Math.atan2(Math.sin(d), Math.cos(d));
      unwrapped += d * p.spinDir * 180 / Math.PI;
      if (unwrapped > 30) {
        const live = trickScore(p.rotation), expected = unwrapped / 360 * 1000;
        assert.ok(Math.abs(live - expected) <= expected * 0.01 + 1, `live ${live} vs ${expected.toFixed(1)}`);
        checked++;
      }
    }
    lastA = p.state === 'jump' || p.state === 'air' ? a : null;
    for (const e of g.drainEvents()) if (e.type === 'touchdown') landed = e;
  }
  assert.ok(!nan, 'NaN position');
  assert.ok(checked > 20);
  assert.ok(landed, 'never touched down');
  assert.ok(landed.rotation >= 300, `rotation ${landed.rotation}`);
});

test('a tap (no tuck) under-rotates and fails, costing a life', () => {
  const { game, done, nan, events } = attempt(0, 1);
  assert.ok(!nan);
  assert.equal(done.type, 'fail');
  for (let i = 0; i < 120; i++) game.step({});
  assert.equal(game.lives, LIVES - 1);
  assert.ok(game.drainEvents().some(e => e.type === 'lifeLost'));
  assert.equal(game.player.state, 'stand', 'respawned at the same objective');
  assert.equal(game.index, 0);
  assert.ok(events.some(e => e.type === 'takeoff'));
});

test('holding through the whole flight over-rotates and fails', () => {
  const { done } = attempt(0, 200);
  assert.equal(done.type, 'fail');
});

test('standing idle for 10 000 steps drifts less than 0.05 m', () => {
  for (let o = 0; o < 3; o++) {
    const g = new Game();
    g.index = o; g.spawn();
    const p0 = g.player.torso.getPosition().clone();
    let max = 0;
    for (let i = 0; i < 10000; i++) {
      g.step({});
      const p = g.player.torso.getPosition();
      max = Math.max(max, Math.hypot(p.x - p0.x, p.y - p0.y));
    }
    assert.ok(max < 0.05, `objective ${o + 1}: drift ${max}`);
    assert.equal(g.player.state, 'stand');
    assert.ok(Math.abs(g.player.tiltDeg()) < 5);
  }
});

test('the same input script gives the same result twice', () => {
  const run = () => {
    const g = new Game();
    const trace = [];
    for (let t = 0; t < 600; t++) {
      g.step({ held: (t >= 30 && t < 77) || (t >= 260 && t < 300) });
      for (const e of g.drainEvents()) trace.push(JSON.stringify(e));
    }
    return { trace, bodies: snapshot(g), score: g.score, lives: g.lives, index: g.index };
  };
  assert.deepEqual(run(), run());
});

// ── Rules ────────────────────────────────────────────────────────────────────
// Hold lengths that complete an objective, found by search so retuning keeps the tests valid.
// Returns the first run of consecutive successful holds, with `hold` in its middle: outcomes at the
// very edge of a window can change with the world's history (earlier attempts in the same game).
function solve(obj, { min = 1, max = 130, accept = () => true } = {}) {
  const ok = [];
  for (let h = min; h <= max; h++) {
    const r = attempt(obj, h);
    if (r.done?.type === 'complete' && accept(r)) ok.push({ hold: h, ...r });
    else if (ok.length) break;
  }
  return ok.length ? { ...ok[Math.floor(ok.length / 2)], window: ok.length } : null;
}

// (Phase 3: level 1's optional double off the platform is gone: the wider single windows leave
// too little spin for one. Doubles are set per objective with a spin override, see the tests below.)
test('every level 1 objective can be completed in the same game, with a window of 12+ ticks', () => {
  const sols = [0, 1, 2].map(o => solve(o));
  sols.forEach((s, o) => assert.ok(s, `objective ${o + 1} cannot be completed`));
  sols.forEach((s, o) => assert.ok(s.window >= 12, `objective ${o + 1}: success window only ${s.window} ticks`));
});

test('with the default jump no double fits on flat ground (it tops out well under 700°)', () => {
  const flat = { ...LEVELS[0], objectives: [{ ...LEVELS[0].objectives[0], finish: { x: -2.9, y: 0, w: 33, h: 1 } }] };
  let max = 0;
  for (let h = 30; h <= 200; h += 2) {
    const r = attempt(0, h, { game: new Game({ level: flat }) });
    const e = r.events.find(x => x.type === 'touchdown' || x.type === 'fail');
    max = Math.max(max, e?.rotation ?? 0);
    assert.ok(!(r.done?.type === 'complete' && e.rotation >= 700), `hold ${h} landed a double`);
  }
  assert.ok(max <= 660, `flat ground reaches ${max.toFixed(0)}°`);
});

test('the same hold lands the same way however long the player stood first', () => {
  const { hold } = solve(0);
  const rots = [];
  for (const wait of [20, 45, 90, 160, 400]) {
    const g = new Game();
    let done = null, td = null;
    for (let t = 0; t < wait + 400 && !done; t++) {
      g.step({ held: t >= wait && t < wait + hold });
      for (const e of g.drainEvents()) { if (e.type === 'touchdown') td = e; if (['complete', 'outside', 'fail'].includes(e.type)) done = e; }
    }
    assert.equal(done.type, 'complete', `wait ${wait}: ${done.type} ${done.reason || ''}`);
    rots.push(td.rotation);
  }
  assert.ok(Math.max(...rots) - Math.min(...rots) < 25, `rotation spread ${rots.map(Math.round).join(', ')}`);
});

test('holding longer rotates more (around the landing window)', () => {
  const rot = h => attempt(0, h).events.find(e => e.type === 'touchdown' || e.type === 'fail')?.rotation ?? 0;
  const rs = [50, 56, 62, 68].map(rot);
  for (let i = 1; i < rs.length; i++) assert.ok(rs[i] > rs[i - 1], `rotations ${rs.join(', ')}`);
});

test('completing all three objectives completes the level with the summed score', () => {
  const g = new Game();
  const holds = [0, 1, 2].map(o => solve(o).hold);
  let sum = 0;
  for (let o = 0; o < 3; o++) {
    const r = attempt(o, holds[o], { game: g });
    assert.equal(r.done.type, 'complete', `objective ${o + 1}`);
    sum += r.done.points;
    for (let i = 0; i < 90; i++) g.step({});
    const evs = g.drainEvents();
    if (o < 2) assert.equal(g.index, o + 1);
    else assert.ok(evs.some(e => e.type === 'levelComplete'));
  }
  assert.equal(g.phase, 'complete');
  // Phase 6: the score adds the streak and lives bonuses; the base score is the landing points
  assert.equal(g.baseScore, sum);
  assert.equal(g.score, sum + g.bonus.streak + g.bonus.lives);
  assert.equal(g.bonus.lives, LIVES * 250);
  assert.equal(g.results.length, 3);
  assert.equal(g.lives, LIVES);
});

test('feet down outside the zone scores nothing and resets to the same spawn without losing a life', () => {
  const level = structuredClone(LEVELS[0]);
  level.objectives[0].finish = { x: 8, y: 0, w: 2, h: 0.8 }; // far past where the flip lands
  const g = new Game({ level });
  const hold = solve(0).hold;
  const r = attempt(0, hold, { game: g });
  assert.equal(r.done.type, 'outside');
  for (let i = 0; i < 90; i++) g.step({});
  assert.equal(g.score, 0);
  assert.equal(g.lives, LIVES);
  assert.equal(g.index, 0);
  assert.equal(g.player.state, 'stand');
  assert.ok(Math.abs(g.player.body.parts.LowerTorso.getPosition().x - level.objectives[0].spawn.x) < 0.1);
});

// (Phase 4: five lives, was three)
test('losing every life ends the level; retry starts over', () => {
  assert.equal(LIVES, 5);
  const g = new Game();
  for (let i = 0; i < LIVES; i++) {
    attempt(0, 1, { game: g });
    for (let k = 0; k < 120; k++) g.step({});
  }
  assert.equal(g.lives, 0);
  assert.equal(g.phase, 'failed');
  assert.ok(g.drainEvents().some(e => e.type === 'levelFailed'));
  g.restartLevel();
  assert.equal(g.phase, 'play');
  assert.equal(g.lives, LIVES);
  assert.equal(g.score, 0);
  assert.equal(g.index, 0);
});

test('crates react to the world and return to their start on reset', () => {
  const g = new Game();
  const c = g.crates[0];
  const start = c.getPosition().clone();
  c.applyLinearImpulse({ x: -60, y: 40 }, c.getWorldCenter(), true); // away from the rest of the stack
  for (let i = 0; i < 60; i++) g.step({});
  assert.ok(Math.hypot(c.getPosition().x - start.x, c.getPosition().y - start.y) > 0.3, 'crate did not move');
  g.restartObjective();
  assert.ok(Math.hypot(c.getPosition().x - start.x, c.getPosition().y - start.y) < 1e-9);
  assert.equal(c.getAngle(), 0);
  assert.equal(c.getLinearVelocity().length(), 0);
});

test('the player knocks crates over', () => {
  // throw a limp ragdoll into the crate stack next to objective 1
  const g = new Game();
  const crates = g.crates.filter(c => c.getPosition().x < 8);
  const before = crates.map(c => c.getPosition().clone());
  g.player.body.setPose('Limp');
  g.player.state = 'limp';
  for (const b of g.player.body.list) b.setLinearVelocity({ x: 7, y: 3 });
  for (let i = 0; i < 120; i++) g.step({});
  const moved = crates.some((c, i) => Math.hypot(c.getPosition().x - before[i].x, c.getPosition().y - before[i].y) > 0.05);
  assert.ok(moved, 'no crate moved');
});

// ── Level data ───────────────────────────────────────────────────────────────
// (Phase 2: rewritten for the terrain model. Phase 1 checked `level.solids` against a flat
// ground at y = 0 and exactly three objectives; terrain now includes pits and slopes.)
test('level data: spawns stand on a surface, zones sit on a clear surface inside the bounds', () => {
  const ids = new Set();
  for (const level of LEVELS) {
    const b = level.bounds, tag = level.id;
    assert.ok(!ids.has(level.id), `duplicate id ${tag}`); ids.add(level.id);
    assert.ok(THEMES[level.theme], `${tag}: unknown theme ${level.theme}`);
    assert.ok(level.killY < 0 && level.killY > -12, `${tag}: killY`);
    for (const t of level.terrain) {
      if (!t.points) continue;
      // convex and counter-clockwise (what planck needs)
      const p = t.points;
      for (let i = 0; i < p.length; i++) {
        const [a, c, d] = [p[i], p[(i + 1) % p.length], p[(i + 2) % p.length]];
        assert.ok((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0]) > 0, `${tag}: polygon not convex / CCW`);
      }
    }
    level.objectives.forEach((o, i) => {
      const n = `${tag} objective ${i + 1}`;
      assert.ok([1, -1].includes(o.facing), `${n} facing`);
      for (let x = o.spawn.x - 0.06; x <= o.spawn.x + 0.06; x += 0.03) assert.ok(Math.abs((surfaceY(level, x) ?? -99) - o.spawn.y) < 1e-9, `${n}: spawn not on a surface at ${x}`);
      for (let x = o.spawn.x - 0.17; x <= o.spawn.x + 0.17; x += 0.017) assert.ok((surfaceY(level, x) ?? -99) <= o.spawn.y + 1e-9, `${n}: spawn inside terrain`);
      const z = o.finish;
      assert.ok(z.x > b.minX && z.x + z.w < b.maxX && z.y + z.h < b.maxY, `${n} zone outside bounds`);
      assert.ok(z.w >= 1.5 && z.w <= 4.4 && z.h >= 0.5 && z.h <= 1.2, `${n} zone size`);
      for (let x = z.x + 0.02; x <= z.x + z.w - 0.02; x += 0.05) {
        const top = surfaceY(level, x);
        assert.ok(top !== null && top >= z.y - 1e-9 && top <= z.y + z.h - 0.2, `${n}: no surface to land on inside the zone at ${x.toFixed(2)}`);
      }
      assert.ok(!insideZone([{ x: o.spawn.x, y: o.spawn.y }], z), `${n} starts inside its zone`);
      if (o.minRotation) assert.ok(o.minRotation >= 360 && o.minRotation <= 1080, `${n} minRotation`);
      if (o.trick !== undefined) assert.ok(TRICKS[o.trick], `${n}: unknown trick ${o.trick}`);
    });
    for (const c of level.crates) {
      assert.ok(c.x > b.minX && c.x < b.maxX && c.size > 0, `${tag}: crate outside bounds`);
      const onCrate = level.crates.some(d => d !== c && Math.abs(d.y + d.size - c.y) < 1e-9 && Math.abs(d.x - c.x) < (d.size + c.size) / 2);
      assert.ok(onCrate || Math.abs((surfaceY(level, c.x) ?? -99) - c.y) < 1e-9, `${tag}: crate at ${c.x} not on a surface`);
      for (const o of level.objectives) assert.ok(c.x + c.size / 2 < o.finish.x - 0.25 || c.x - c.size / 2 > o.finish.x + o.finish.w + 0.25 || c.y > o.finish.y + 1, `${tag}: crate at ${c.x} in ${o.name}'s zone`);
    }
  }
  assert.equal(LEVELS.length, 5);
  assert.equal(LEVELS[0].objectives.length, 3);
  for (const level of LEVELS.slice(1)) assert.ok(level.objectives.length >= 4 && level.objectives.length <= 7, `${level.id}: ${level.objectives.length} objectives`);
  assert.equal(new Set(LEVELS.map(l => l.theme)).size, 5, 'five distinct themes');
  // and in the simulation: the player settles standing on every spawn
  for (const level of LEVELS) {
    level.objectives.forEach((o, i) => {
      const g = new Game({ level });
      g.index = i; g.spawn();
      for (let t = 0; t < 120; t++) g.step({});
      assert.ok(g.player.bothFeetDown(), `${level.id} ${i + 1}: feet not on the ground`);
      const foot = g.player.body.parts.FootR.getPosition();
      assert.ok(Math.abs(foot.y - (o.spawn.y + 0.04)) < 0.03, `${level.id} ${i + 1}: foot at ${foot.y}`);
      assert.equal(g.player.state, 'stand');
    });
  }
});

test('the campaign has pits, a slope landing, required doubles and rising difficulty', () => {
  const pits = l => { // gaps between ground-level pieces wider than 0.5 m
    let n = 0;
    for (let x = l.bounds.minX + 0.1; x < l.bounds.maxX - 0.1; x += 0.1) if (surfaceY(l, x) === null && surfaceY(l, x - 0.1) !== null) n++;
    return n;
  };
  const slopeZone = l => l.objectives.some(o => l.terrain.some(t => t.points && surfaceY({ terrain: [t] }, o.finish.x + o.finish.w / 2) !== null));
  const doubles = l => l.objectives.filter(o => o.minRotation >= 700).length;
  const narrowest = l => Math.min(...l.objectives.map(o => o.finish.w));
  assert.equal(pits(LEVELS[0]), 0);
  assert.ok(LEVELS.slice(1).some(l => pits(l) > 0), 'a level with a pit');
  assert.ok(LEVELS.some(slopeZone), 'a slope landing');
  assert.ok(LEVELS.some(l => doubles(l) > 0), 'a double-required objective');
  // difficulty: more objectives, narrower zones and more required doubles later on
  for (let i = 1; i < LEVELS.length; i++) {
    assert.ok(LEVELS[i].objectives.length >= LEVELS[i - 1].objectives.length, `${LEVELS[i].id}: fewer objectives`);
    assert.ok(doubles(LEVELS[i]) >= doubles(LEVELS[i - 1]), `${LEVELS[i].id}: fewer doubles`);
  }
  assert.ok(narrowest(LEVELS[1]) >= narrowest(LEVELS[0]), 'level 2 stays gentle');
  assert.ok(narrowest(LEVELS[4]) < narrowest(LEVELS[1]) && narrowest(LEVELS[3]) < narrowest(LEVELS[1]));
});

// ── Terrain, pits and jump overrides ────────────────────────────────────────
test('the world is built from the terrain: one static body per piece plus two generated walls', () => {
  for (const level of LEVELS) {
    const g = new Game({ level });
    const kinds = {};
    for (let b = g.world.getBodyList(); b; b = b.getNext()) { const k = b.getUserData()?.kind; kinds[k] = (kinds[k] || 0) + 1; }
    assert.equal(kinds.solid, level.terrain.length, level.id);
    assert.equal(kinds.wall, 2, level.id);
    assert.equal(kinds.crate, level.crates.length, level.id);
  }
  // a slope is a real polygon: a box dropped on the site ramp rests at the ramp's height there
  const site = LEVELS.find(l => l.id === 'site');
  const ramp = site.terrain.find(t => t.points);
  const x = (ramp.points[0][0] + ramp.points[1][0]) / 2;
  assert.ok(surfaceY(site, x) > 0.3 && surfaceY(site, x) < 0.6);
  const level = { ...site, crates: [{ x, y: 2, size: 0.3 }] };
  const g = new Game({ level });
  for (let t = 0; t < 120; t++) g.step({});
  const c = g.crates[0];
  assert.ok(Math.abs(c.getPosition().y - surfaceY(site, c.getPosition().x)) < 0.35, `crate at ${c.getPosition().y}`);
});

test('falling into a pit (below killY) is a fail that costs a life and resets the objective', () => {
  const level = LEVELS.find(l => l.id === 'harbour');
  const g = new Game({ level });
  const o = g.objective;
  assert.equal(surfaceY(level, o.spawn.x + 1.0), null, 'there is a pit just ahead of objective 1');
  // shove the standing player (and a crate) into the gap
  g.player.body.addVelocity(1.6, 1.5);
  const crate = g.crates[0];
  crate.setTransform({ x: o.spawn.x + 1.0, y: 0.5 }, 0);
  const events = [];
  for (let t = 0; t < 60 * (LIMP_TIME + 2) && !events.some(e => e.type === 'lifeLost'); t++) { g.step({}); events.push(...g.drainEvents()); }
  const fail = events.find(e => e.type === 'fail');
  assert.ok(fail, 'no fail');
  assert.equal(fail.reason, 'pit');
  assert.ok(events.some(e => e.type === 'lifeLost'));
  assert.equal(g.lives, LIVES - 1);
  assert.equal(g.index, 0);
  assert.equal(g.player.state, 'stand', 'respawned');
  assert.ok(Math.abs(g.player.body.parts.LowerTorso.getPosition().x - o.spawn.x) < 0.1);
  // the crate fell out of the world, was switched off, and is back after the reset
  assert.ok(crate.isActive());
  assert.ok(Math.abs(crate.getPosition().x - level.crates[0].x) < 1e-9);
  // and no fall on level 1 can reach its killY: the ground is continuous
  for (let x = LEVELS[0].bounds.minX + 0.01; x < LEVELS[0].bounds.maxX; x += 0.1) assert.ok(surfaceY(LEVELS[0], x) !== null);
});

test('crates that fall below killY are switched off until the next reset', () => {
  const level = LEVELS.find(l => l.id === 'night');
  const g = new Game({ level });
  const c = g.crates[0];
  c.setTransform({ x: 5.5, y: 0.5 }, 0); // over the first gap
  for (let t = 0; t < 240; t++) g.step({});
  assert.equal(c.isActive(), false);
  g.restartObjective();
  assert.equal(c.isActive(), true);
});

test('per-objective jump overrides stay inside JUMP_LIMITS; no override means the Phase 1 jump', () => {
  assert.deepEqual(jumpParams(), { vy: JUMP_VY, vx: JUMP_VX, spin: SPIN_IMPULSE });
  assert.deepEqual(jumpParams({}), { vy: JUMP_VY, vx: JUMP_VX, spin: SPIN_IMPULSE });
  for (const k of ['vy', 'vx', 'spin']) {
    const [lo, hi] = JUMP_LIMITS[k];
    assert.ok(lo < hi);
    assert.equal(jumpParams({ [k]: hi + 100 })[k], hi);
    assert.equal(jumpParams({ [k]: lo - 100 })[k], lo);
    assert.equal(jumpParams({ [k]: NaN })[k], jumpParams()[k]);
  }
  assert.ok(JUMP_LIMITS.vy[0] <= JUMP_VY && JUMP_VY <= JUMP_LIMITS.vy[1]);
  assert.ok(JUMP_LIMITS.vx[0] <= JUMP_VX && JUMP_VX <= JUMP_LIMITS.vx[1]);
  assert.ok(JUMP_LIMITS.spin[0] <= SPIN_IMPULSE && SPIN_IMPULSE <= JUMP_LIMITS.spin[1]);
  for (const level of LEVELS) for (const o of level.objectives) {
    if (!o.jump) continue;
    for (const [k, v] of Object.entries(o.jump)) {
      assert.ok(k in JUMP_LIMITS, `${level.id} ${o.name}: unknown override ${k}`);
      assert.ok(v >= JUMP_LIMITS[k][0] && v <= JUMP_LIMITS[k][1], `${level.id} ${o.name}: ${k} ${v} outside the limits`);
    }
  }
  assert.ok(LEVELS[0].objectives.every(o => !o.jump), 'level 1 uses the Phase 1 jump');
  // the override is what the player uses: a longer take-off lands further away
  const flat = { ...LEVELS[0], objectives: [{ ...LEVELS[0].objectives[0], finish: { x: -2.9, y: 0, w: 33, h: 1 } }] };
  const far = { ...flat, objectives: [{ ...flat.objectives[0], jump: { vx: 2.0 } }] };
  const feet = lv => { const g = new Game({ level: lv }); assert.ok(g.player.jump.vx === (lv.objectives[0].jump?.vx ?? JUMP_VX)); return attempt(0, 50, { game: g }).game.player.feetPositions()[0].x; };
  assert.ok(feet(far) - feet(flat) > 0.6, 'vx 2.0 should land clearly further than the default');
});

// ── Every objective is solvable, and the stars are reachable ─────────────────
// (tools/solve.mjs, every attempt from a fresh world; holds from 30 ticks up, which skips only
// a couple of stray early landings that are not part of any real window)
const solved = LEVELS.map(level => ({ ...solveLevel(level, { min: 30 }), level }));

test('every objective of every level has a Perfect window of at least 2 ticks', () => {
  for (const { level, objectives } of solved) {
    for (const o of objectives) {
      const n = `${level.id} ${o.objective + 1} (${o.name})`;
      assert.ok(o.windows.length, `${n} cannot be completed:\n${o.strip}`);
      assert.ok(o.windows.some(w => w.perfect && w.perfect.length >= 2), `${n}: no Perfect window of 2+ ticks\n${o.strip}`);
      const need = level.objectives[o.objective].minRotation || 0;
      for (const w of o.windows) assert.ok(w.attempts.every(a => a.rotation >= need), `${n}: a landing under ${need}° counted`);
    }
  }
});

// Phase 3 targets: singles succeed over 12+ hold lengths with 5+ of them Perfect; required
// doubles over 8+ with 3+ Perfect. Front flips are held to the same targets.
test('timing windows meet the Phase 3 targets on every objective', () => {
  for (const { level, objectives } of solved) {
    for (const o of objectives) {
      const n = `${level.id} ${o.objective + 1} (${o.name})`;
      const dbl = (level.objectives[o.objective].minRotation || 0) >= 700;
      const w = o.windows.reduce((b, x) => (x.length > b.length ? x : b));
      assert.ok(w.length >= (dbl ? 8 : 12), `${n}: window ${w.from}-${w.to} is ${w.length} ticks\n${o.strip}`);
      assert.ok(w.perfect && w.perfect.length >= (dbl ? 3 : 5), `${n}: Perfect ${w.perfect ? w.perfect.length : 0} ticks\n${o.strip}`);
    }
  }
});

// The tuck after the Phase 3 trick refactor and the Phase 4 shape refactor: every window as
// measured in Phase 3 ([from, to, perfectFrom, perfectTo], holds from 30), to within 1 tick.
// (Phase 4 added the four front flips; Phase 3 pinned only the backflips.)
const BACKFLIP_WINDOWS = {
  'yard/Flat ground': [57, 69, 62, 67],
  'yard/Up on the box': [62, 73, 67, 71],
  'yard/Off the platform': [49, 60, 53, 58],
  'rooftops/Warm-up': [57, 69, 62, 67],
  'rooftops/Onto the air-con': [63, 75, 68, 73],
  'rooftops/Across the alley': [59, 70, 63, 68],
  'rooftops/Down a floor': [50, 61, 54, 59],
  'site/Onto the blocks': [59, 70, 64, 69],
  'site/Land on the ramp': [60, 71, 64, 69],
  'site/Over the trench': [59, 70, 63, 68],
  'site/Off the scaffold': [48, 59, 52, 57],
  'site/Stick the girder': [54, 65, 58, 63],
  'harbour/Mind the gap': [57, 69, 62, 67],
  'harbour/Container top': [60, 71, 65, 70],
  'harbour/Down the slip': [56, 68, 61, 66],
  'harbour/Double off the stack': [94, 102, 96, 101],
  'harbour/The last bollard': [57, 69, 62, 67],
  'night/Roof to roof': [57, 69, 62, 67],
  'night/Up to the sign': [58, 69, 63, 67],
  'night/Pitched roof': [56, 69, 61, 66],
  'night/Tower double': [94, 103, 97, 101],
  'night/Double to the ledge': [94, 103, 97, 101],
  'night/Flat-ground double': [84, 91, 86, 90],
  'rooftops/First front flip': [55, 68, 60, 66],
  'site/Front off the scaffold': [43, 54, 48, 53],
  'harbour/Front flip the water': [55, 68, 60, 66],
  'night/Front flip the gap': [49, 62, 54, 60],
};
test('the tuck is unchanged by the trick and shape refactors (every window within 1 tick)', () => {
  let n = 0;
  for (const { level, objectives } of solved) {
    for (const o of objectives) {
      const want = BACKFLIP_WINDOWS[`${level.id}/${o.name}`];
      assert.ok(want, `${level.id}/${o.name}: no recorded window`);
      const w = o.windows[0];
      const got = [w.from, w.to, w.perfect?.from, w.perfect?.to];
      assert.ok(got.every((v, i) => Math.abs(v - want[i]) <= 1), `${level.id}/${o.name}: ${got} vs ${want}`);
      n++;
    }
  }
  assert.equal(n, Object.keys(BACKFLIP_WINDOWS).length);
});

test('star thresholds: reachable, ordered, and derived from the solved scores', () => {
  const f100 = n => Math.floor(n / 100) * 100;
  for (const { level, objectives, bestScore } of solved) {
    const [two, three] = level.stars;
    assert.ok(two > 0 && two < three, `${level.id}: ${two} / ${three}`);
    assert.ok(three <= bestScore, `${level.id}: three stars (${three}) above the best possible ${bestScore}`);
    // two = every objective Good, at the lowest Good score of its single window
    const good = objectives.reduce((s, o) => s + Math.min(...o.windows.find(w => w.attempts.some(a => a.grade === 'good')).attempts.filter(a => a.grade === 'good').map(a => a.points)), 0);
    // three = 90 % of every objective Perfect in its best window
    const perf = objectives.reduce((s, o) => { const w = o.windows.reduce((b, x) => (x.best.points > b.best.points ? x : b)); return s + Math.min(...w.attempts.filter(a => a.grade === 'perfect').map(a => a.points)); }, 0);
    assert.ok(Math.abs(two - f100(good)) <= 100, `${level.id}: two ${two} vs derived ${f100(good)}`);
    assert.ok(Math.abs(three - f100(perf * 0.9)) <= 100, `${level.id}: three ${three} vs derived ${f100(perf * 0.9)}`);
    assert.ok(three > good, `${level.id}: all Good would already give three stars`);
    // where a double is optional, three stars need it: all-Perfect singles are not enough
    const singlesBest = objectives.reduce((s, o) => s + Math.max(...o.windows[0].attempts.map(a => a.points)), 0);
    if (objectives.some(o => o.windows.length > 1)) assert.ok(three > singlesBest, `${level.id}: three stars without the double`);
  }
  assert.equal(starsFor(LEVELS[0], 0), 1);
  assert.equal(starsFor(LEVELS[0], LEVELS[0].stars[0] - 1), 1);
  assert.equal(starsFor(LEVELS[0], LEVELS[0].stars[0]), 2);
  assert.equal(starsFor(LEVELS[0], LEVELS[0].stars[1]), 3);
});

// ── Saving ───────────────────────────────────────────────────────────────────
// (Phase 2: replaces the Phase 1 test of loadBest / saveBest, which the per-level save replaced.)
test('progress is saved per level under the game prefix; bests and stars only go up', () => {
  assert.ok(SAVE_KEY.startsWith(SLUG + '.') && BEST_KEY.startsWith(SLUG + '.') && SAVE_KEY !== BEST_KEY);
  const s = memoryStorage();
  const p = loadProgress(s);
  assert.deepEqual(p, emptyProgress());
  const [yard, roofs] = LEVELS;
  let r = recordResult(s, p, yard, yard.stars[0] + 10);
  assert.deepEqual([r.best, r.stars, r.earned, r.newBest, r.newStars], [yard.stars[0] + 10, 2, 2, true, true]);
  r = recordResult(s, p, yard, 100);                         // worse run: nothing goes down
  assert.deepEqual([r.best, r.stars, r.earned, r.newBest, r.newStars], [yard.stars[0] + 10, 2, 1, false, false]);
  r = recordResult(s, p, roofs, roofs.stars[1] + 1);
  assert.equal(r.stars, 3);
  const again = loadProgress(s);                             // survives a reload
  assert.deepEqual(again.levels, { [yard.id]: { best: yard.stars[0] + 10, stars: 2 }, [roofs.id]: { best: roofs.stars[1] + 1, stars: 3 } });
  assert.equal(JSON.parse(s.getItem(SAVE_KEY)).version, 2);
  assert.equal(levelBest(again, roofs.id), roofs.stars[1] + 1);
  assert.equal(levelStars(again, 'nope'), 0);
});

test('levels unlock in order: level 1 always, each next one when the previous is completed', () => {
  const s = memoryStorage();
  const p = loadProgress(s);
  assert.deepEqual(LEVELS.map((_, i) => isUnlocked(p, i)), [true, false, false, false, false]);
  recordResult(s, p, LEVELS[0], 1);
  assert.deepEqual(LEVELS.map((_, i) => isUnlocked(p, i)), [true, true, false, false, false]);
  recordResult(s, p, LEVELS[2], 1);                          // can't happen in play, but it doesn't skip level 2
  assert.equal(isUnlocked(p, 2), false);
  assert.equal(isUnlocked(p, 3), true);
  recordResult(s, p, LEVELS[1], 1);
  assert.deepEqual(LEVELS.map((_, i) => isUnlocked(loadProgress(s), i)), [true, true, true, true, false]);
});

test('the Phase 1 best score migrates into level 1 and the old key goes only after the new save', () => {
  const yard = LEVELS[0];
  for (const [old, best] of [[JSON.stringify({ best: 7311.4 }), 7311], ['5000', 5000], [JSON.stringify({ best: 1200 }), 1200]]) {
    const s = memoryStorage();
    s.setItem(BEST_KEY, old);
    const p = loadProgress(s);
    assert.deepEqual(p.levels[yard.id], { best, stars: starsFor(yard, best) });
    assert.equal(s.getItem(BEST_KEY), null, 'old key removed');
    assert.deepEqual(JSON.parse(s.getItem(SAVE_KEY)).levels[yard.id], { best, stars: starsFor(yard, best) });
    assert.equal(isUnlocked(p, 1), true, 'a Phase 1 completion unlocks level 2');
  }
  // a better v2 best is kept; the old one only fills in what is missing
  const s = memoryStorage();
  s.setItem(SAVE_KEY, JSON.stringify({ version: 2, levels: { [yard.id]: { best: 9000, stars: 3 } } }));
  s.setItem(BEST_KEY, JSON.stringify({ best: 4000 }));
  assert.deepEqual(loadProgress(s).levels[yard.id], { best: 9000, stars: 3 });
  // if the new save can't be written, the old key stays so nothing is lost
  const ro = memoryStorage();
  ro.setItem(BEST_KEY, JSON.stringify({ best: 6000 }));
  const failing = { getItem: k => ro.getItem(k), setItem() { throw new Error('quota'); }, removeItem: k => ro.removeItem(k) };
  assert.equal(loadProgress(failing).levels[yard.id].best, 6000, 'still shown this session');
  assert.equal(JSON.parse(ro.getItem(BEST_KEY)).best, 6000, 'old key kept');
});

test('a corrupt or unreadable save falls back to a fresh one without throwing', () => {
  for (const bad of ['{nope', '[]', '42', 'null', JSON.stringify({ version: 1, levels: {} }), JSON.stringify({ version: 2 }), JSON.stringify({ version: 2, levels: 'x' })]) {
    const s = memoryStorage();
    s.setItem(SAVE_KEY, bad);
    assert.deepEqual(loadProgress(s), emptyProgress(), bad);
  }
  const s = memoryStorage();
  s.setItem(SAVE_KEY, JSON.stringify({ version: 2, levels: { yard: { best: -5, stars: 9 }, rooftops: 'x', site: { best: 'lots' }, harbour: { best: 3000, stars: 2.5 } } }));
  assert.deepEqual(loadProgress(s).levels, { yard: { best: 0, stars: 3 }, harbour: { best: 3000, stars: 0 } });
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };
  const p = loadProgress(broken);
  assert.deepEqual(p, emptyProgress());
  assert.equal(recordResult(broken, p, LEVELS[0], 100).best, 100, 'still tracked for the session');
});

test('the clock is 60 Hz', () => {
  assert.ok(Math.abs(TICK - 1 / 60) < 1e-12);
});

// ── Phase 3: tricks ──────────────────────────────────────────────────────────
// (Phase 4: the held pose moved from the direction to the shape, so directions list jump / open)
test('tricks are data: the backflip is the default; the front flip spins and travels the other way', () => {
  for (const t of Object.values(TRICKS)) {
    assert.ok(t.id && t.name && [1, -1].includes(t.spin) && [1, -1].includes(t.travel), t.id);
    for (const k of ['jump', 'open']) assert.ok(t.poses[k], `${t.id} pose ${k}`);
    for (const k of ['vy', 'vx', 'spin']) assert.ok(t.jump[k] >= JUMP_LIMITS[k][0] && t.jump[k] <= JUMP_LIMITS[k][1], `${t.id} ${k}`);
  }
  assert.equal(DEFAULT_TRICK, 'back');
  assert.equal(trickFor(undefined), TRICKS.back);
  assert.equal(trickFor('nonsense'), TRICKS.back);
  assert.deepEqual([TRICKS.back.spin, TRICKS.back.travel], [1, -1]);
  assert.deepEqual([TRICKS.front.spin, TRICKS.front.travel], [-1, 1]);
  assert.deepEqual(jumpParams(undefined, TRICKS.front), TRICKS.front.jump);
});

test('a front flip turns forwards (clockwise facing right) and lands ahead of the player', () => {
  for (const facing of [1, -1]) {
    const o = { name: 'front', spawn: { x: 12, y: 0 }, facing, trick: 'front', finish: { x: -2.9, y: 0, w: 33, h: 1 } };
    const level = { ...LEVELS[0], terrain: [LEVELS[0].terrain[0]], crates: [], objectives: [o] };
    const g = new Game({ level });
    assert.equal(g.player.trick.id, 'front');
    const a0 = g.player.torso.getAngle();
    const r = attempt(0, 62, { game: g });
    // the torso's world angle: facing right a forward turn is clockwise (negative)
    assert.ok(r.events.some(e => e.type === 'takeoff' && e.trick === 'front'));
    const td = r.events.find(e => e.type === 'touchdown');
    assert.ok(td && td.rotation > 300, `facing ${facing}: rotation ${td?.rotation}`);
    assert.equal(r.done.type, 'complete', `facing ${facing}: ${r.done.type} ${r.done.reason || ''}`);
    const turned = g.player.torso.getAngle() - a0;
    assert.ok(Math.sign(turned) === -facing && Math.abs(turned) > 5, `facing ${facing}: torso turned ${turned}`);
    const feet = g.player.feetPositions()[0].x;
    assert.ok((feet - o.spawn.x) * facing > 0.4, `facing ${facing}: landed at ${feet.toFixed(2)} from ${o.spawn.x}`);
  }
});

test('levels 2-5 each have a front-flip objective; one jumps forwards across a pit', () => {
  const fronts = LEVELS.map(l => l.objectives.filter(o => o.trick === 'front'));
  assert.equal(fronts[0].length, 0, 'level 1 is backflips only');
  for (let i = 1; i < 5; i++) assert.ok(fronts[i].length >= 1, `${LEVELS[i].id}: no front flip`);
  const acrossPit = LEVELS.some(l => l.objectives.some(o => {
    if (o.trick !== 'front') return false;
    const to = o.finish.x + 0.05 * o.facing;
    for (let x = o.spawn.x; (to - x) * o.facing > 0; x += 0.05 * o.facing) if (surfaceY(l, x) === null) return true;
    return false;
  }));
  assert.ok(acrossPit, 'no front flip across a pit');
  // and they are really front flips in the simulation: solved landings travel the way they face
  for (const { level, objectives } of solved) for (const o of objectives) {
    const ob = level.objectives[o.objective];
    if (ob.trick !== 'front') continue;
    const a = o.windows[0].middle;
    assert.ok((a.feet[0].x - ob.spawn.x) * ob.facing > 1, `${level.id} ${ob.name}: travelled the wrong way`);
  }
});

test('stars saved under the old thresholds are kept: stored stars never go down', () => {
  const s = memoryStorage();
  // a Phase 2 save: 3 stars everywhere, with bests that are below some Phase 3 thresholds
  const levels = Object.fromEntries(LEVELS.map(l => [l.id, { best: 1000, stars: 3 }]));
  s.setItem(SAVE_KEY, JSON.stringify({ version: 2, levels }));
  const p = loadProgress(s);
  for (const l of LEVELS) assert.equal(levelStars(p, l.id), 3, l.id);
  const r = recordResult(s, p, LEVELS[4], 50);
  assert.deepEqual([r.stars, r.best, r.earned], [3, 1000, 1]);
  assert.equal(levelStars(loadProgress(s), LEVELS[4].id), 3);
});

// ── Phase 3: sound settings and audio ───────────────────────────────────────
test('sound settings are sanitized and live under their own key, apart from progress', () => {
  assert.ok(SETTINGS_KEY.startsWith(SLUG + '.') && SETTINGS_KEY !== SAVE_KEY && SETTINGS_KEY !== BEST_KEY);
  assert.deepEqual(defaultSettings(), { sound: true, volume: 0.6, shape: 'tuck', seenUnlocks: [], tutorialDone: false, outfit: 'classic', seenOutfits: [] });   // Phase 6 adds the last three
  const D = defaultSettings();
  for (const bad of [null, 42, 'x', [], { sound: 'yes', volume: 'loud' }, { volume: NaN }, { volume: Infinity }]) assert.deepEqual(sanitizeSettings(bad), defaultSettings(), JSON.stringify(bad));
  assert.deepEqual(sanitizeSettings({ sound: false, volume: 3, extra: 1 }), { ...D, sound: false, volume: 1 });
  assert.deepEqual(sanitizeSettings({ volume: -1 }), { ...D, volume: 0 });
  const s = memoryStorage();
  for (const raw of ['{nope', '[]', '"x"']) { s.setItem(SETTINGS_KEY, raw); assert.deepEqual(loadSettings(s), defaultSettings()); }
  // saving settings leaves the progress alone, and the other way round
  s.setItem(SAVE_KEY, JSON.stringify({ version: 2, levels: { yard: { best: 5000, stars: 2 } } }));
  const before = s.getItem(SAVE_KEY);
  assert.ok(saveSettings(s, { sound: false, volume: 0.25 }));
  assert.equal(s.getItem(SAVE_KEY), before);
  assert.deepEqual(loadSettings(s), { ...D, sound: false, volume: 0.25 });
  const p = loadProgress(s);
  recordResult(s, p, LEVELS[0], 9000);
  assert.deepEqual(loadSettings(s), { ...D, sound: false, volume: 0.25 });
  assert.ok(!('sound' in JSON.parse(s.getItem(SAVE_KEY))) && !('levels' in JSON.parse(s.getItem(SETTINGS_KEY))));
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.deepEqual(loadSettings(broken), defaultSettings());
  assert.equal(saveSettings(broken, defaultSettings()), false);
});

test('without WebAudio (Node) every audio call is a silent no-op', () => {
  assert.equal(globalThis.AudioContext, undefined);
  const a = createAudio();
  assert.equal(a.unlock(), false);
  for (const n of ['crouch', 'takeoff', 'land', 'impact', 'stars', 'select', 'nope']) assert.equal(a.play(n, {}), false);
  a.spin(20); a.setPaused(true); a.setHidden(true); a.configure({ sound: false, volume: 0.3 });
  assert.deepEqual(a.stats(), { live: 0, made: 0, whoosh: false, hum: false, state: 'none' });
});

// A minimal stand-in for the WebAudio API: enough to count nodes and end them.
function fakeAudioContext() {
  const made = { contexts: 0, sources: [] };
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = extra => ({ connect() {}, disconnect() {}, ...extra });
  class Ctx {
    constructor() { made.contexts++; made.ctx = this; this.state = 'running'; this.currentTime = 0; this.sampleRate = 8000; this.destination = node(); }
    createGain() { return node({ gain: param() }); }
    createBiquadFilter() { return node({ frequency: param(), Q: param(), type: '' }); }
    createBuffer(c, len) { return { getChannelData: () => new Float32Array(len) }; }
    source(extra) { const s = node({ ...extra, stopped: false, start() {}, stop() { if (!this.stopped) { this.stopped = true; made.sources.push(this); } } }); return s; }
    createOscillator() { return this.source({ frequency: param(), type: '' }); }
    createBufferSource() { return this.source({ buffer: null, loop: false }); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
  }
  // stop() is scheduled; "time passing" ends every stopped source
  const endAll = () => { for (const s of made.sources.splice(0)) s.onended?.(); };
  return { Ctx, made, endAll };
}

test('audio: no context before a gesture, nodes end and are released, the whoosh never sticks', () => {
  const { Ctx, made, endAll } = fakeAudioContext();
  const a = createAudio({ AudioContextClass: Ctx });
  a.configure({ sound: true, volume: 0.6 });
  assert.equal(a.play('takeoff'), false, 'nothing plays before unlock');
  assert.equal(made.contexts, 0, 'no context before the first gesture');
  assert.equal(a.unlock(), true);
  assert.equal(made.contexts, 1);
  a.unlock();
  assert.equal(made.contexts, 1, 'one context only');
  for (const n of ['crouch', 'takeoff', 'complete', 'short', 'miss', 'wipeout', 'splash', 'fall', 'failed', 'move', 'select']) assert.equal(a.play(n), true, n);
  for (const g of ['perfect', 'good', 'sloppy']) assert.equal(a.play('land', { impact: 6, grade: g }), true, g);
  a.play('stars', 3);
  assert.ok(a.stats().live > 20);
  endAll();
  assert.equal(a.stats().live, 0, 'every one-shot ended');
  // impacts are rate-limited (a landing also holds them back for 0.1 s: the feet are in its thud)
  made.ctx.currentTime = 1;
  let n = 0;
  for (let i = 0; i < 50; i++) if (a.play('impact', { speed: 5 })) n++;
  assert.equal(n, 1, 'impacts in the same instant collapse to one');
  // the whoosh: one looping source, stopped by spin(0), pause, hidden and mute
  for (const stop of [() => a.spin(0), () => a.setPaused(true), () => a.setHidden(true), () => a.configure({ sound: false })]) {
    a.setPaused(false); a.setHidden(false); a.configure({ sound: true });
    a.spin(12); a.spin(15); a.spin(9);
    assert.equal(a.stats().whoosh, true);
    stop();
    assert.equal(a.stats().whoosh, false);
    endAll();
    assert.equal(a.stats().live, 0);
  }
  // paused: the world is silent, menu clicks still answer; muted: nothing plays
  a.configure({ sound: true }); a.setHidden(false);
  a.setPaused(true);
  assert.equal(a.play('takeoff'), false);
  assert.equal(a.play('select'), true);
  assert.equal(a.play('stars', 2), true, 'the level-complete jingle plays over the result screen');
  a.setPaused(false);
  a.configure({ sound: false });
  assert.equal(a.play('select'), false);
  a.spin(20);
  assert.equal(a.stats().whoosh, false);
  endAll();
  assert.equal(a.stats().live, 0);
});

test('a jump emits crouch, takeoff and touchdown (with impact) events for the sound', () => {
  const { events } = attempt(0, 63);
  const types = events.map(e => e.type);
  for (const t of ['crouch', 'takeoff', 'touchdown']) assert.ok(types.includes(t), t);
  assert.ok(types.indexOf('crouch') < types.indexOf('takeoff') && types.indexOf('takeoff') < types.indexOf('touchdown'));
  const td = events.find(e => e.type === 'touchdown');
  assert.ok(td.impact > 1 && td.impact < 20, `impact ${td.impact}`);
  assert.ok(events.some(e => e.type === 'impact' && e.speed >= 1));
});

// ── Phase 4: shapes ──────────────────────────────────────────────────────────

test('shapes are data: tuck (default, unchanged), pike and layout, with valid poses and limits', () => {
  assert.deepEqual(SHAPE_ORDER, ['tuck', 'pike', 'layout']);
  assert.equal(DEFAULT_SHAPE, 'tuck');
  // the tuck is exactly the Phase 3 tuck: its pose, no release override, no spin change, ×1, open
  assert.deepEqual(SHAPES.tuck, { id: 'tuck', name: 'Tuck', pose: 'Tuck', spinAdd: 0, multiplier: 1, unlock: 0 });
  assert.deepEqual(POSES.Tuck.angles, { Neck: -18, Chest: -18, Belly: 28, Shoulder: 58, Elbow: 70, Wrist: 0, Hip: 100, Knee: -112, Ankle: 0 });
  const joints = Object.keys(POSES.Tuck.angles);
  for (const id of SHAPE_ORDER) {
    const sh = SHAPES[id];
    assert.equal(sh.id, id);
    assert.match(sh.name, /^[A-Z][a-z]+$/);
    for (const pose of [sh.pose, sh.release].filter(Boolean)) {
      assert.ok(POSES[pose], `${id}: pose ${pose}`);
      assert.deepEqual(Object.keys(POSES[pose].angles).sort(), [...joints].sort(), `${id}: ${pose} sets every joint`);
    }
    assert.ok(Number.isFinite(sh.spinAdd) && Number.isFinite(sh.multiplier) && sh.multiplier >= 1 && Number.isInteger(sh.unlock));
    for (const [dir, g] of Object.entries(sh.grade || {})) {
      assert.ok(TRICKS[dir], `${id}: grade for a known direction`);
      for (const [k, v] of Object.entries(g)) assert.ok(k in GRADE && v > 0 && v <= GRADE[k], `${id} ${dir} ${k} only ever tightens`);
    }
    // the shape's spin stays inside JUMP_LIMITS for the default and for every override
    for (const lv of LEVELS) for (const o of lv.objectives) {
      const j = jumpParams(o.jump, trickFor(o.trick), sh);
      assert.ok(j.spin >= JUMP_LIMITS.spin[0] && j.spin <= JUMP_LIMITS.spin[1]);
    }
  }
  // pike folds at the hips with straight knees; layout is nearly straight
  assert.ok(POSES.Pike.angles.Hip >= 90 && POSES.Pike.angles.Hip <= 110 && Math.abs(POSES.Pike.angles.Knee) <= 5);
  for (const j of ['Hip', 'Knee', 'Chest', 'Belly']) assert.ok(Math.abs(POSES.Layout.angles[j]) <= 15, `layout ${j}`);
  assert.deepEqual([SHAPES.pike.unlock, SHAPES.layout.unlock], [5, 10]);
  assert.ok(SHAPES.layout.multiplier > SHAPES.pike.multiplier);
  assert.equal(shapeFor('nope'), SHAPES.tuck);
  assert.equal(trickName(TRICKS.back, SHAPES.pike), 'Pike backflip');
  assert.equal(trickName(TRICKS.front, SHAPES.layout), 'Layout front flip');
});

test('points = trick score x grade multiplier x shape multiplier', () => {
  for (const m of SHAPE_ORDER.map(id => SHAPES[id].multiplier)) {
    for (const [rot, grade] of [[360, 'perfect'], [372, 'good'], [701, 'sloppy'], [355, 'fail']]) {
      assert.equal(landingPoints(rot, grade, m), Math.round(trickScore(rot) * multiplier(grade) * m));
    }
  }
  assert.equal(landingPoints(360, 'perfect'), landingPoints(360, 'perfect', 1));
});

test('shape unlocks come from total stars (5 for pike, 10 for layout); no save data is added', () => {
  const prog = stars => {
    const p = emptyProgress(); let left = stars;
    for (const lv of LEVELS) { const n = Math.min(3, left); if (n) p.levels[lv.id] = { best: 1000 * n, stars: n }; left -= n; }
    return p;
  };
  assert.equal(totalStars(emptyProgress()), 0);
  assert.equal(totalStars({ version: 2, levels: { yard: { best: 1, stars: 3 }, nowhere: { best: 1, stars: 3 } } }), 3, 'unknown levels do not count');
  for (const [n, open] of [[0, ['tuck']], [4, ['tuck']], [5, ['tuck', 'pike']], [9, ['tuck', 'pike']], [10, ['tuck', 'pike', 'layout']], [15, ['tuck', 'pike', 'layout']]]) {
    assert.equal(totalStars(prog(n)), n);
    assert.deepEqual(unlockedShapes(prog(n)), open, `${n} stars`);
  }
  assert.ok(!shapeUnlocked(prog(15), 'nope'));
  // the notice: only shapes whose requirement this result crossed, and only once
  assert.deepEqual(newUnlocks(4, 5), ['pike']);
  assert.deepEqual(newUnlocks(3, 11), ['pike', 'layout']);
  assert.deepEqual(newUnlocks(5, 9), []);
  assert.deepEqual(newUnlocks(9, 10, ['layout']), []);
  assert.deepEqual(newUnlocks(4, 10, ['pike']), ['layout']);
  assert.deepEqual(newUnlocks(10, 10), [], 'an existing save already past the threshold gets no notice');
});

test('shape settings are sanitized; the progress save stays v2 and byte-identical', () => {
  const D = defaultSettings();
  for (const shape of ['nope', '__proto__', 'constructor', 7, null, 'Pike']) assert.equal(sanitizeSettings({ shape }).shape, 'tuck', String(shape));
  assert.equal(sanitizeSettings({ shape: 'layout' }).shape, 'layout');
  assert.deepEqual(sanitizeSettings({ seenUnlocks: ['layout', 'x', 'pike', 'pike', 3] }).seenUnlocks, ['pike', 'layout']);
  for (const bad of ['pike', { pike: true }, null]) assert.deepEqual(sanitizeSettings({ seenUnlocks: bad }).seenUnlocks, []);
  const s = memoryStorage();
  const p = loadProgress(s);
  recordResult(s, p, LEVELS[0], LEVELS[0].stars[1]);
  recordResult(s, p, LEVELS[1], LEVELS[1].stars[0]);
  const before = s.getItem(SAVE_KEY);
  assert.deepEqual(Object.keys(JSON.parse(before)), ['version', 'levels']);
  assert.equal(JSON.parse(before).version, 2);
  for (const e of Object.values(JSON.parse(before).levels)) assert.deepEqual(Object.keys(e), ['best', 'stars']);
  assert.ok(saveSettings(s, { ...D, shape: 'pike', seenUnlocks: ['pike'] }));
  assert.equal(s.getItem(SAVE_KEY), before, 'choosing a shape never touches the progress save');
  assert.deepEqual(loadSettings(s), { ...D, shape: 'pike', seenUnlocks: ['pike'] });
  assert.deepEqual(loadProgress(s), JSON.parse(before));
});

test('input: shape keys, and a press on the shape chip (a button) never holds the flip button', () => {
  assert.deepEqual(shapeKey('KeyQ'), { step: -1 });
  assert.deepEqual(shapeKey('KeyE'), { step: 1 });
  assert.deepEqual(['Digit1', 'Digit2', 'Digit3', 'Numpad3'].map(shapeKey), [{ index: 0 }, { index: 1 }, { index: 2 }, { index: 2 }]);
  assert.equal(shapeKey('Space'), null);
  // isUiTarget needs no DOM: anything with closest() is asked about the UI selector
  const chip = { closest: sel => (sel === UI_SELECTOR ? chip : null) };
  const canvas = { closest: () => null };
  assert.ok(isUiTarget(chip));
  assert.ok(!isUiTarget(canvas) && !isUiTarget(null) && !isUiTarget({}) && !isUiTarget(window0()));
  // the real Input class on a stand-in event target
  const listeners = {};
  const input = new Input({ addEventListener: (type, fn) => { listeners[type] = fn; } });
  const fired = [];
  input.on('shape', k => fired.push(k));
  const ev = (target, extra = {}) => ({ target, pointerId: 1, pointerType: 'touch', button: 0, preventDefault() {}, ...extra });
  listeners.pointerdown(ev(chip));
  assert.equal(input.held, false, 'tapping the chip does not start a flip');
  listeners.pointerdown(ev(canvas));
  assert.equal(input.held, true, 'tapping anywhere else still does');
  listeners.pointerup(ev(canvas));
  assert.equal(input.held, false);
  listeners.keydown({ code: 'KeyE', repeat: false, preventDefault() {} });
  listeners.keydown({ code: 'Digit3', repeat: false, preventDefault() {} });
  assert.deepEqual(fired, [{ step: 1 }, { index: 2 }]);
  input.setEnabled(false);
  listeners.keydown({ code: 'KeyQ', repeat: false, preventDefault() {} });
  assert.equal(fired.length, 2, 'no shape keys behind a menu');
});
function window0() { return { closest: undefined }; }

test('the shape changes only at a spawn, applies to the take-off and carries across objectives', () => {
  const g = new Game({ shape: 'pike' });
  assert.equal(g.shape, 'pike');
  assert.equal(g.player.shape, SHAPES.pike);
  assert.equal(g.player.name, 'Pike backflip');
  assert.equal(new Game({ shape: 'bogus' }).shape, 'tuck');
  assert.ok(g.canChangeShape);
  assert.equal(g.setShape('layout'), true);
  assert.equal(g.player.jump.spin, jumpParams(g.objective.jump, g.player.trick, SHAPES.layout).spin);
  assert.equal(g.setShape('nope'), false);
  g.step({ held: false });                // a button down at spawn must be released first
  g.step({ held: true });                 // crouching now: no changes until the next spawn
  assert.equal(g.player.state, 'crouch');
  assert.equal(g.canChangeShape, false);
  assert.equal(g.setShape('tuck'), false);
  assert.equal(g.player.shape, SHAPES.layout);
  g.restartObjective();
  assert.equal(g.player.shape, SHAPES.layout, 'a restart keeps the shape');
  g.index = 1; g.spawn();
  assert.equal(g.player.shape, SHAPES.layout, 'the next objective keeps the shape');
  assert.equal(g.setShape('tuck'), true);
  assert.equal(g.player.shape, SHAPES.tuck);
});

// Phase 4 windows per shape, from `node tools/solve.mjs <level> --shape <id>` (holds from 1; the
// widest window): [from, to, perfectFrom, perfectTo], null where the shape cannot complete it.
const SHAPE_WINDOWS = {
  pike: {
    'yard/Flat ground': [55, 65, 59, 64],
    'yard/Up on the box': [59, 70, 64, 69],
    'yard/Off the platform': [45, 56, 49, 54],
    'rooftops/Warm-up': [55, 65, 59, 64],
    'rooftops/First front flip': [49, 63, 54, 61],
    'rooftops/Onto the air-con': [60, 71, 64, 70],
    'rooftops/Across the alley': [56, 66, 60, 64],
    'rooftops/Down a floor': [47, 58, 51, 56],
    'site/Onto the blocks': [57, 68, 61, 66],
    'site/Land on the ramp': [57, 67, 60, 65],
    'site/Over the trench': [56, 66, 60, 64],
    'site/Front off the scaffold': [35, 47, 40, 46],
    'site/Off the scaffold': [45, 56, 48, 53],
    'site/Stick the girder': [51, 61, 54, 59],
    'harbour/Mind the gap': [55, 65, 59, 64],
    'harbour/Container top': [58, 68, 61, 66],
    'harbour/Front flip the water': [49, 63, 54, 61],
    'harbour/Down the slip': [53, 64, 57, 62],
    'harbour/Double off the stack': [98, 106, 102, 106],
    'harbour/The last bollard': [55, 65, 59, 64],
    'night/Roof to roof': [55, 65, 59, 64],
    'night/Up to the sign': [56, 66, 60, 64],
    'night/Pitched roof': [53, 65, 57, 63],
    'night/Tower double': [98, 107, 101, 107],
    'night/Double to the ledge': [98, 107, 101, 107],
    'night/Front flip the gap': [42, 56, 47, 54],
    'night/Flat-ground double': null,
  },
  layout: {
    'yard/Flat ground': [47, 84, 65, 81],
    'yard/Up on the box': [74, 80, null, null],
    'yard/Off the platform': [1, 34, 1, 23],
    'rooftops/Warm-up': [47, 84, 65, 81],
    'rooftops/First front flip': [32, 93, 53, 93],
    'rooftops/Onto the air-con': [73, 83, null, null],
    'rooftops/Across the alley': [52, 87, 70, 82],
    'rooftops/Down a floor': [1, 44, 1, 36],
    'site/Onto the blocks': [68, 84, 78, 84],
    'site/Land on the ramp': [58, 91, 72, 84],
    'site/Over the trench': [52, 87, 70, 82],
    'site/Front off the scaffold': null,
    'site/Off the scaffold': [1, 23, null, null],
    'site/Stick the girder': [1, 64, 37, 59],
    'harbour/Mind the gap': [47, 84, 65, 81],
    'harbour/Container top': [68, 84, 79, 84],
    'harbour/Front flip the water': [32, 93, 53, 93],
    'harbour/Down the slip': [33, 82, 55, 76],
    'harbour/Double off the stack': null,
    'harbour/The last bollard': [53, 84, 65, 81],
    'night/Roof to roof': [47, 84, 65, 81],
    'night/Up to the sign': [63, 85, 75, 85],
    'night/Pitched roof': [37, 82, 55, 78],
    'night/Tower double': null,
    'night/Double to the ledge': null,
    'night/Front flip the gap': [1, 49, 1, 42],
    'night/Flat-ground double': null,
  },
};
// The single objectives where the layout misses its target (8+ ticks, 3+ Perfect). It is set at
// take-off (holding adds only ~1.5°/tick), so it is short of spin on these step-ups and has too
// much off the 3 m scaffold. Pinned so a change shows up; see HANDOFF.md.
const LAYOUT_MISSES = ['yard/Up on the box', 'rooftops/Onto the air-con', 'site/Front off the scaffold', 'site/Off the scaffold'];
const TARGET = { pike: [10, 4], layout: [8, 3] };

test('pike and layout windows: targets on paper, and every recorded edge holds to within 1 tick', () => {
  for (const shape of ['pike', 'layout']) {
    const misses = [];
    let checked = 0;
    for (const level of LEVELS) {
      level.objectives.forEach((o, i) => {
        const key = `${level.id}/${o.name}`;
        assert.ok(key in SHAPE_WINDOWS[shape], `${shape}: ${key} has no recorded window`);
        const w = SHAPE_WINDOWS[shape][key];
        const double = (o.minRotation || 0) >= 700;
        if (!double) {
          const [len, perf] = TARGET[shape];
          if (!w || w[1] - w[0] + 1 < len || !w[2] || w[3] - w[2] + 1 < perf) misses.push(key);
        }
        if (!w) return;
        const at = h => attemptObjective(level, i, h, { shape });
        for (const h of [w[0] + 1, w[1] - 1]) assert.equal(at(h).outcome, 'complete', `${shape} ${key}: hold ${h} completes`);
        if (w[0] > 2) assert.notEqual(at(w[0] - 2).outcome, 'complete', `${shape} ${key}: hold ${w[0] - 2} is too short`);
        // (a window that runs into holds the landing comes before has no firm upper edge)
        if (!at(w[1]).stillHeld) assert.notEqual(at(w[1] + 2).outcome, 'complete', `${shape} ${key}: hold ${w[1] + 2} is too long`);
        if (w[2]) {
          const a = at(Math.round((w[2] + w[3]) / 2));
          assert.equal(a.grade, 'perfect', `${shape} ${key}: middle of the Perfect run`);
          assert.equal(a.points, landingPoints(a.rotation, 'perfect', SHAPES[shape].multiplier), 'points include the shape multiplier');
        }
        checked++;
      });
    }
    assert.deepEqual(misses, shape === 'pike' ? [] : LAYOUT_MISSES, `${shape}: singles below target`);
    assert.ok(checked > 20);
  }
  // which shapes can do the required doubles: the tuck all four, the pike three, the layout none
  const doubles = LEVELS.flatMap(l => l.objectives.filter(o => (o.minRotation || 0) >= 700).map(o => `${l.id}/${o.name}`));
  assert.equal(doubles.length, 4);
  assert.deepEqual(doubles.filter(k => SHAPE_WINDOWS.pike[k]), ['harbour/Double off the stack', 'night/Tower double', 'night/Double to the ledge']);
  assert.deepEqual(doubles.filter(k => SHAPE_WINDOWS.layout[k]), []);
});

test('no shape can double on flat ground with the default jump', () => {
  const flat = LEVELS[0];
  assert.equal(flat.objectives[0].jump, undefined);
  for (const shape of SHAPE_ORDER) {
    let max = 0;
    for (let h = 40; h <= 160; h += 10) max = Math.max(max, attemptObjective(flat, 0, h, { shape }).rotation);
    assert.ok(max < 600, `${shape}: tops out at ${max.toFixed(0)}°`);
  }
});
