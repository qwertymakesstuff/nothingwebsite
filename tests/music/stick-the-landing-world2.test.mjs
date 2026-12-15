// Stick the Landing, Phase 5: World 2 (levels 6-10). A separate file from
// stick-the-landing.test.mjs so neither runs much over 90 s.
import test from 'node:test';
import assert from 'node:assert/strict';

const dir = new URL('../../stick-the-landing/js/', import.meta.url);
const load = f => import(new URL(f, dir));
const { Game } = await load('game.js');
const { LEVELS, surfaceY, starsFor, trampolineAt, allowedShapes, flipsWord } = await load('levels.js');
const { WORLD2 } = await load('world2.js');
const { WORLDS, CAMPAIGN, worldOf, campaignIndex } = await load('worlds.js');
const { THEMES } = await load('themes.js');
const { trickScore } = await load('scoring.js');
const { SHAPES, SHAPE_ORDER, JUMP_LIMITS, TRAMPOLINE, PLATFORM_MAX_SPEED, GRAVITY_LIMITS, DEFAULT_TRICK, TRICKS } = await load('tuning.js');
const { jumpParams, trickFor, shapeFor } = await load('player.js');
const { gravityScale, platformCycle, platformOffset } = await load('physics.js');
const { memoryStorage, loadProgress, recordResult, isUnlocked, lockReason, totalStars, levelStars, shapeUnlocked } = await load('save.js');
const { SAVE_KEY, TICK, GRAVITY } = await load('config.js');
const { saveSettings, defaultSettings } = await load('settings.js');
const { createAudio } = await load('audio.js');
const { solveObjective, solvePresses, attemptObjective } = await import(new URL('../../stick-the-landing/tools/solve.mjs', import.meta.url));

const key = (level, o) => `${level.id}/${o.name}`;
const isTimed = o => !!o.finish.on;
const progressWith = stars => {   // every level given, by id, the stars listed
  const s = memoryStorage(), p = loadProgress(s);
  for (const [id, n] of Object.entries(stars)) p.levels[id] = { best: 1000 * n, stars: n };
  return p;
};

// ── World data ───────────────────────────────────────────────────────────────
test('two worlds: World 1 is the five Phase 4 levels, World 2 five new ones behind 10 stars', () => {
  // (Phase 8 added World 3 after them: stick-the-landing-world3.test.mjs)
  assert.deepEqual(WORLDS.slice(0, 2).map(w => [w.id, w.levels.length, w.stars]), [[1, 5, 0], [2, 5, 10]]);
  assert.equal(WORLDS[0].levels, LEVELS);
  assert.equal(WORLDS[1].levels, WORLD2);
  assert.deepEqual(CAMPAIGN.slice(0, 10), [...LEVELS, ...WORLD2]);
  assert.deepEqual(LEVELS.map(l => l.id), ['yard', 'rooftops', 'site', 'harbour', 'night']);
  assert.deepEqual(WORLD2.map(l => l.id), ['park', 'quarry', 'moon', 'bigtop', 'summit']);
  assert.equal(new Set(CAMPAIGN.map(l => l.id)).size, CAMPAIGN.length);
  for (const l of WORLD2) assert.equal(worldOf(l).id, 2);
  assert.equal(campaignIndex('park'), 5);
  assert.equal(campaignIndex('nope'), -1);
});

test('World 2 levels are well formed: themes, spawns on static ground, platforms, gravity, shapes', () => {
  let pikeOnly = 0, layoutOnly = 0, beds = 0, platforms = 0, low = 0;
  for (const level of WORLD2) {
    assert.ok(THEMES[level.theme], `${level.id}: theme ${level.theme}`);
    assert.ok(!LEVELS.some(l => l.theme === level.theme), `${level.id}: a new theme`);
    assert.equal(level.stars.length, 2);
    if (level.gravity !== undefined) { assert.ok(level.gravity >= GRAVITY_LIMITS[0] && level.gravity <= GRAVITY_LIMITS[1]); if (level.gravity < 1) low++; }
    for (const p of level.platforms || []) {
      platforms++;
      assert.ok(p.speed > 0 && p.speed <= PLATFORM_MAX_SPEED, `${level.id}/${p.id}: speed ${p.speed}`);
      assert.ok(p.pause >= 0);
      assert.ok(p.to.x === p.x || p.to.y === p.y, 'a straight horizontal or vertical path');
    }
    beds += level.terrain.filter(t => t.kind === 'trampoline').length;
    for (const o of level.objectives) {
      const k = key(level, o);
      // spawns stand on static terrain (never on a platform): its surface is right under the feet
      assert.ok(Math.abs(surfaceY(level, o.spawn.x, o.spawn.y + 0.01) - o.spawn.y) < 1e-6, `${k}: spawn on static ground`);
      // a zone on a platform names one that exists; no zone is ever on a trampoline bed
      if (o.finish.on) assert.ok((level.platforms || []).some(p => p.id === o.finish.on), `${k}: ${o.finish.on}`);
      for (const t of level.terrain.filter(t => t.kind === 'trampoline')) {
        const over = o.finish.x < t.x + t.w && o.finish.x + o.finish.w > t.x && Math.abs(o.finish.y - (t.y + t.h)) < 0.3;
        assert.ok(!over, `${k}: a zone on a bed`);
      }
      if (o.shapes) {
        assert.ok(o.shapes.length && o.shapes.every(s => SHAPE_ORDER.includes(s)), k);
        if (o.shapes.join() === 'pike') pikeOnly++;
        if (o.shapes.join() === 'layout') layoutOnly++;
      }
      if (o.jump) {
        const bed = trampolineAt(level, o.spawn);
        if (o.jump.vy !== undefined) {
          const [lo, hi] = bed ? TRAMPOLINE.limits.vy : JUMP_LIMITS.vy;
          assert.ok(o.jump.vy >= lo && o.jump.vy <= hi, `${k}: vy ${o.jump.vy}`);
        }
        if (o.jump.spin !== undefined) assert.ok(o.jump.spin >= JUMP_LIMITS.spin[0] && o.jump.spin <= JUMP_LIMITS.spin[1]);
      }
    }
  }
  assert.ok(pikeOnly >= 2, `pike-only objectives: ${pikeOnly}`);
  assert.ok(layoutOnly >= 2, `layout-only objectives: ${layoutOnly}`);
  assert.ok(beds >= 4 && platforms >= 3 && low >= 1);
  assert.ok(WORLD2.some(l => l.objectives.some(o => o.minRotation >= 1060)), 'a triple');
});

// ── Unlocks ──────────────────────────────────────────────────────────────────
test('unlock order: each level needs the one before; World 2 also needs 10 stars in all', () => {
  const W1 = Object.fromEntries(LEVELS.map(l => [l.id, 1]));            // World 1 done: 5 stars
  let p = progressWith({});
  assert.ok(isUnlocked(p, 0));
  assert.deepEqual(lockReason(p, 5), { level: 4 });                    // fresh: Night City first
  p = progressWith(W1);
  assert.equal(totalStars(p), 5);
  assert.deepEqual(lockReason(p, 5), { stars: 10 });                   // World 1 done, 5 stars
  assert.ok(!isUnlocked(p, 5));
  p = progressWith({ ...W1, yard: 3, rooftops: 3, site: 2 });          // 5 + 2 + 2 + 1 = 10
  assert.equal(totalStars(p), 10);
  assert.ok(isUnlocked(p, 5));
  assert.deepEqual(lockReason(p, 6), { level: 5 });
  p = progressWith({ ...W1, yard: 3, rooftops: 3, site: 2, park: 1 });
  assert.ok(isUnlocked(p, 6) && !isUnlocked(p, 7));
  // stars in World 2 count too, so a World 2 level never locks again once open
  p = progressWith({ yard: 3, rooftops: 3, site: 3, harbour: 1, night: 0 });
  assert.deepEqual(lockReason(p, 5), { level: 4 });                    // 10 stars, but Night City not done
  // shapes still open at 5 and 10 stars over every level
  assert.ok(shapeUnlocked(progressWith({ park: 3, quarry: 2 }), 'pike'));
  assert.ok(!shapeUnlocked(progressWith({ park: 3, quarry: 2 }), 'layout'));
});

// ── Trampolines ──────────────────────────────────────────────────────────────
test('trampoline take-off: its own vy default and limits; vx and spin as on the ground', () => {
  const back = trickFor(DEFAULT_TRICK), tuck = shapeFor('tuck');
  assert.equal(jumpParams({}, back, tuck, 'trampoline').vy, TRAMPOLINE.vy);
  assert.equal(jumpParams({ vy: 20 }, back, tuck, 'trampoline').vy, TRAMPOLINE.limits.vy[1]);
  assert.equal(jumpParams({ vy: 1 }, back, tuck, 'trampoline').vy, TRAMPOLINE.limits.vy[0]);
  assert.equal(jumpParams({ vy: 20 }, back, tuck, 'ground').vy, JUMP_LIMITS.vy[1]);
  assert.equal(jumpParams({}, back, tuck).vy, back.jump.vy);            // ground default untouched
  assert.deepEqual(TRAMPOLINE.limits.vy, [6.6, 9.0]);
  const a = jumpParams({ vx: 2, spin: 60 }, back, tuck, 'trampoline'), b = jumpParams({ vx: 2, spin: 60 }, back, tuck, 'ground');
  assert.equal(a.vx, b.vx); assert.equal(a.spin, b.spin);
  // in a game: an objective spawned on a bed takes off from it, and says so
  const park = WORLD2[0];
  const g = new Game({ level: park });
  assert.equal(g.source, 'trampoline');
  let takeoff = null, vy = 0;
  for (let t = 0; t < 120 && !takeoff; t++) {
    g.step({ held: t >= 10 && t < 70 });
    for (const e of g.drainEvents()) if (e.type === 'takeoff') { takeoff = e; vy = g.player.torso.getLinearVelocity().y; }
  }
  assert.equal(takeoff?.source, 'trampoline');
  assert.ok(vy > 6, `bed take-off vy ${vy}`);
  // a spawn off any bed is a ground take-off
  const moon = WORLD2.find(l => l.id === 'moon');
  assert.equal(new Game({ level: moon }).source, 'ground');
});

// ── Moving platforms ─────────────────────────────────────────────────────────
test('platforms follow their path by velocity, reset on every respawn, and run the same twice', () => {
  const quarry = WORLD2.find(l => l.id === 'quarry');
  const run = () => {
    const g = new Game({ level: quarry });
    const trace = [];
    for (let t = 0; t < 400; t++) {
      g.step({ held: false });
      for (const b of g.platforms) {
        const d = b.getUserData().def, o = platformOffset(d, g.clock * TICK), c = b.getPosition();
        // on its path every tick (no drift), and no faster than the limit
        assert.ok(Math.abs(c.x - (d.x + d.w / 2 + o.x)) < 1e-6 && Math.abs(c.y - (d.y + d.h / 2 + o.y)) < 1e-6, `${d.id} off its path at ${t}`);
        const v = b.getLinearVelocity();
        assert.ok(Math.hypot(v.x, v.y) <= PLATFORM_MAX_SPEED + 0.05, `${d.id}: ${Math.hypot(v.x, v.y)} m/s`);
        assert.equal(b.getAngle(), 0);
      }
      trace.push(g.platforms.map(b => [b.getPosition().x, b.getPosition().y]));
    }
    return { g, trace };
  };
  const a = run(), b = run();
  assert.deepEqual(a.trace, b.trace);
  // the top speed is reached on the way (half-cosine profile)
  const top = Math.max(...a.trace.slice(1).map((r, i) => Math.abs(r[0][0] - a.trace[i][0][0]) / TICK));
  assert.ok(top > 0.9 * quarry.platforms[0].speed && top <= quarry.platforms[0].speed + 1e-6, `top ${top}`);
  // respawn: back at the start, clock at 0
  a.g.restartObjective();
  assert.equal(a.g.clock, 0);
  for (const p of a.g.platforms) {
    const d = p.getUserData().def;
    assert.deepEqual([p.getPosition().x, p.getPosition().y], [d.x + d.w / 2, d.y + d.h / 2]);
  }
  // a zone on a platform moves with it
  const z0 = a.g.zone;
  for (let t = 0; t < 120; t++) a.g.step({ held: false });
  const z1 = a.g.zone, p0 = a.g.platform(a.g.objective.finish.on), d = p0.getUserData().def;
  assert.ok(Math.abs(z1.x - z0.x - (p0.getPosition().x - (d.x + d.w / 2))) < 1e-9);
  assert.ok(z1.x !== z0.x);
  // a platform's cycle: pause, move, pause, move back
  const c = platformCycle(d);
  assert.ok(Math.abs(c.period - 2 * (c.move + c.pause)) < 1e-12);
  assert.deepEqual(platformOffset(d, 0), { x: 0, y: 0 });
  assert.ok(Math.abs(platformOffset(d, c.pause + c.move + c.pause / 2).x - (d.to.x - d.x)) < 1e-9);
});

test('a fall from a platform into the pit costs a life and respawns with the platforms reset', () => {
  const quarry = WORLD2.find(l => l.id === 'quarry');
  const g = new Game({ level: quarry });
  // a good flip, pressed late: the ferry has gone to its far end, so the feet come down in the pit
  let fail = null;
  for (let t = 0; t < 900 && !fail; t++) {
    g.step({ held: t >= 230 && t < 292 });
    for (const e of g.drainEvents()) if (['fail', 'outside', 'complete'].includes(e.type)) fail = e;
  }
  assert.equal(fail?.type, 'fail');
  assert.equal(fail.reason, 'pit');
  for (let t = 0; t < 200; t++) g.step({ held: false });
  assert.equal(g.lives, g.maxLives - 1);
  assert.equal(g.index, 0, 'the same objective again');
  assert.ok(g.clock < 200, `respawned: clock ${g.clock}`);
  const b = g.platforms[0], d = b.getUserData().def, o = platformOffset(d, g.clock * TICK);
  assert.ok(Math.abs(b.getPosition().x - (d.x + d.w / 2 + o.x)) < 1e-6, 'the ferry restarted its cycle with the spawn');
});

// ── Gravity ──────────────────────────────────────────────────────────────────
test('gravity: per level, clamped to 0.4-1.0; World 1 keeps full gravity', () => {
  assert.equal(gravityScale(undefined), 1);
  assert.equal(gravityScale(0.1), GRAVITY_LIMITS[0]);
  assert.equal(gravityScale(3), GRAVITY_LIMITS[1]);
  assert.equal(gravityScale(0.5), 0.5);
  for (const l of LEVELS) assert.equal(new Game({ level: l }).world.getGravity().y, GRAVITY);
  const moon = WORLD2.find(l => l.id === 'moon');
  assert.ok(Math.abs(new Game({ level: moon }).world.getGravity().y - GRAVITY * moon.gravity) < 1e-9);
});

// ── Shape restrictions ───────────────────────────────────────────────────────
test('a shape-restricted objective plays its allowed shape; the player\'s own comes back after', () => {
  assert.deepEqual(allowedShapes({}, SHAPE_ORDER), SHAPE_ORDER);
  assert.deepEqual(allowedShapes({ shapes: ['pike'] }, SHAPE_ORDER), ['pike']);
  assert.deepEqual(allowedShapes({ shapes: ['nope'] }, SHAPE_ORDER), SHAPE_ORDER);   // nothing valid: no restriction
  const level = {
    ...WORLD2.find(l => l.id === 'bigtop'),
    objectives: [
      { ...WORLD2.find(l => l.id === 'bigtop').objectives[0] },                         // pike only
      { name: 'free', spawn: { x: 40.0, y: 0 }, facing: -1, finish: { x: 41.4, y: 0, w: 2.2, h: 0.8 } },
      { name: 'two', spawn: { x: 40.0, y: 0 }, facing: -1, shapes: ['pike', 'layout'], finish: { x: 41.4, y: 0, w: 2.2, h: 0.8 } },
    ],
  };
  const g = new Game({ level, shape: 'layout' });
  assert.equal(g.choice, 'layout');
  assert.equal(g.shape, 'pike');
  assert.equal(g.player.shape, SHAPES.pike);
  assert.ok(g.restricted);
  assert.equal(g.setShape('tuck'), false);
  assert.equal(g.setShape('layout'), false);
  assert.equal(g.choice, 'layout');
  g.index = 1; g.spawn();                       // the next objective allows every shape
  assert.equal(g.shape, 'layout');
  assert.ok(!g.restricted);
  assert.equal(g.setShape('tuck'), true);        // a free choice sticks
  assert.equal(g.choice, 'tuck');
  g.index = 2; g.spawn();                       // tuck not allowed: first allowed
  assert.equal(g.shape, 'pike');
  assert.equal(g.setShape('layout'), true);      // allowed, but only for this objective
  assert.equal(g.choice, 'tuck');
  g.index = 1; g.spawn();
  assert.equal(g.shape, 'tuck');
});

// ── Triples ──────────────────────────────────────────────────────────────────
test('triples: 1080° scores 3,000; the HUD wording says triple', () => {
  assert.equal(trickScore(1080), 3000);
  assert.equal(trickScore(1110), 3083);
  assert.equal(flipsWord(1060), 'a triple');
  assert.equal(flipsWord(700), 'a double');
  assert.equal(flipsWord(300), null);
  // the moon triple lands with more than 1060° (and the trick score of a triple)
  const moon = WORLD2.find(l => l.id === 'moon');
  const i = moon.objectives.findIndex(o => o.minRotation >= 1060);
  // (the pike's window is a triple; the tuck's widest is a quadruple: see HANDOFF.md)
  const [from, to] = W2_WINDOWS.pike[key(moon, moon.objectives[i])];
  const a = attemptObjective(moon, i, Math.round((from + to) / 2), { shape: 'pike' });
  assert.equal(a.outcome, 'complete');
  assert.ok(a.rotation >= 1060 && a.rotation < 1420 && a.points >= 3000, `${a.rotation}° ${a.points}`);
  const [qf, qt] = W2_WINDOWS.tuck[key(moon, moon.objectives[i])];
  const q = attemptObjective(moon, i, Math.round((qf + qt) / 2), { shape: 'tuck' });
  assert.equal(q.outcome, 'complete');
  assert.ok(q.rotation >= 1420, `a quadruple: ${q.rotation}°`);
});

// ── Windows and targets ──────────────────────────────────────────────────────
// From `node tools/solve.mjs --world 2 --shape all` (holds from 1; the widest window that meets the
// objective): [from, to, perfectFrom, perfectTo]. For an objective whose zone rides a platform
// (timed), the window at its best press tick, and that press: [from, to, pFrom, pTo, press].
// Layout is pinned only where the objective requires it.
const W2_WINDOWS = {
  tuck: {
    'park/First bounce': [43, 54, 47, 52],
    'park/Bounce up': [48, 59, 52, 57],
    'park/Front bounce': [38, 49, 43, 48],
    'park/Bounce double': [85, 94, 88, 92],
    'quarry/Catch the ferry': [58, 70, 63, 68, 31],
    'quarry/Going up': [63, 76, 68, 74, 217],
    'quarry/Head to head': [58, 69, 62, 67, 157],
    'moon/One small step': [57, 72, 63, 69],
    'moon/Moon double': [110, 121, 113, 119],
    'moon/Front double': [104, 111, 104, 109],
    'moon/Big air': [163, 173, 167, 172],
    'summit/Bounce single': [109, 121, 113, 119],
    'summit/Last ferry': [52, 64, 56, 62, 55],
    'summit/Summit double': [83, 91, 85, 89],
  },
  pike: {
    'park/First bounce': [39, 50, 43, 48],
    'park/Bounce up': [45, 56, 49, 53],
    'park/Front bounce': [26, 41, 34, 40],
    'park/Bounce double': [89, 99, 92, 97],
    'quarry/Catch the ferry': [56, 67, 60, 65, 7],
    'quarry/Going up': [60, 72, 64, 70, 217],
    'quarry/Head to head': [55, 65, 58, 64, 157],
    'moon/One small step': [49, 62, 53, 60],
    'moon/Moon double': [108, 119, 111, 117],
    'moon/Front double': [100, 108, 100, 107],
    'moon/Big air': [135, 145, 138, 143],
    'bigtop/Pike in the ring': [55, 65, 59, 64],
    'bigtop/Pike bounce double': [89, 99, 92, 97],
    'summit/Bounce single': [22, 35, 24, 32],
    'summit/Last ferry': [49, 60, 52, 58, 43],
    'summit/Pike off the peak': [87, 97, 90, 95],
    'summit/Summit double': [85, 95, 88, 93],
  },
  layout: {
    'bigtop/Layout off the stand': [1, 46, 1, 41],
    'bigtop/Layout in the ring': [52, 87, 70, 82],
  },
};
// Press tolerance (timed objectives): a run of press ticks, every one with a window of 8+ ticks.
const W2_PRESSES = {
  tuck: {
    'quarry/Catch the ferry': [1, 52],
    'quarry/Going up': [1, 355],
    'quarry/Head to head': [139, 175],
    'summit/Last ferry': [1, 91],
  },
  pike: {
    'quarry/Catch the ferry': [1, 49],
    'quarry/Going up': [25, 349],
    'quarry/Head to head': [145, 169],
    'summit/Last ferry': [1, 91],
  },
};

const TARGETS = { single: { tuck: [12, 5], pike: [10, 4], layout: [8, 3] }, double: [8, 3], layoutOnly: [8, 3] };
const target = (o, shape) => (o.shapes && o.shapes.join() === 'layout' ? TARGETS.layoutOnly : o.minRotation >= 700 ? TARGETS.double : TARGETS.single[shape]);

test('every World 2 objective meets the window targets for each shape it allows (within 1 tick)', () => {
  let n = 0;
  for (const level of WORLD2) {
    level.objectives.forEach((o, i) => {
      const shapes = (o.shapes || ['tuck', 'pike']).filter(s => s !== 'layout' || (o.shapes || []).includes('layout'));
      for (const shape of shapes) {
        const k = key(level, o), want = W2_WINDOWS[shape][k];
        assert.ok(want, `${shape} ${k}: no recorded window`);
        const [from, to, pf, pt, press = 30] = want;
        const r = solveObjective(level, i, { min: Math.max(1, from - 4), max: to + 4, wait: press, shape });
        const w = r.windows.reduce((b, x) => (!b || x.length > b.length ? x : b), null);
        assert.ok(w, `${shape} ${k}: no window`);
        const got = [w.from, w.to, w.perfect?.from, w.perfect?.to];
        assert.ok(got.every((v, j) => Math.abs(v - want[j]) <= 1), `${shape} ${k}: ${got} vs ${want.slice(0, 4)}`);
        const [len, perf] = target(o, shape);
        assert.ok(to - from + 1 >= len && pt - pf + 1 >= perf, `${shape} ${k}: ${to - from + 1} ticks, ${pt - pf + 1} Perfect`);
        n++;
      }
    });
  }
  assert.equal(n, Object.values(W2_WINDOWS).reduce((s, t) => s + Object.keys(t).length, 0));
});

test('timed objectives: 10+ consecutive press ticks each give a window of 8+ ticks (coarse grid)', () => {
  let n = 0;
  for (const level of WORLD2) {
    level.objectives.forEach((o, i) => {
      if (!isTimed(o)) return;
      for (const shape of o.shapes || ['tuck', 'pike']) {
        const k = key(level, o), run = W2_PRESSES[shape][k];
        assert.ok(run && run[1] - run[0] + 1 >= 10, `${shape} ${k}: press run ${run}`);
        const best = W2_WINDOWS[shape][k][4];
        // the 10-tick run around the best press, every third tick and both ends
        const lo = Math.max(run[0], Math.min(best - 4, run[1] - 9)), ticks = [lo, lo + 3, lo + 6, lo + 9];
        const r = solvePresses(level, i, { shape, presses: [lo, lo + 9], step: 3, holds: [W2_WINDOWS[shape][k][0] - 10, W2_WINDOWS[shape][k][1] + 10] });
        assert.deepEqual(r.presses.map(p => p.press), ticks);
        for (const p of r.presses) assert.ok(p.window && p.window.length >= 8, `${shape} ${k} press ${p.press}: ${p.window?.length}`);
        n++;
      }
    });
  }
  assert.ok(n >= 6, `timed objective checks: ${n}`);
});

test('no flat-ground double at default values: a plain take-off from a bed or the ground is a single', () => {
  const flat = { id: 'f', theme: 'park', bounds: { minX: -3, maxX: 30, maxY: 16 }, killY: -3, stars: [1, 2], crates: [],
    terrain: [{ x: -3, y: -1, w: 33, h: 1, kind: 'ground' }, { x: 0.8, y: 0, w: 2.2, h: 0.5, kind: 'trampoline' }],
    objectives: [{ name: 'bed', spawn: { x: 1.9, y: 0.5 }, facing: -1, finish: { x: 3.9, y: 0, w: 2.6, h: 0.8 } }] };
  for (const shape of ['tuck', 'pike']) {
    let max = 0;
    for (const h of [60, 100, 140, 180]) max = Math.max(max, attemptObjective(flat, 0, h, { shape }).rotation);
    assert.ok(max < 700, `${shape} from a bed at default values: ${max}°`);
  }
});

// ── Stars ────────────────────────────────────────────────────────────────────
// Derived like World 1 (README), from the pinned solves: two = the sum of the lowest Good score in
// each objective's window, three = 90 % of the sum of the lowest Perfect in its best window, both
// rounded down to 100. Tuck where allowed, else the objective's first allowed shape.
const W2_STARS = {
  park: [7200, 8800, 10332],
  quarry: [4300, 5300, 6336],
  moon: [11800, 16000, 18328],
  bigtop: [8500, 10300, 12135],
  summit: [9000, 12800, 14834],
};
test('World 2 star thresholds: as derived, ordered and reachable', () => {
  for (const level of WORLD2) {
    const [two, three] = level.stars;
    assert.deepEqual([two, three], W2_STARS[level.id].slice(0, 2), level.id);
    assert.ok(two > 0 && two < three && three <= W2_STARS[level.id][2], `${level.id}: ${two} / ${three} / best ${W2_STARS[level.id][2]}`);
    assert.equal(starsFor(level, two - 1), 1);
    assert.equal(starsFor(level, two), 2);
    assert.equal(starsFor(level, three), 3);
  }
});

// ── Saving ───────────────────────────────────────────────────────────────────
test('the progress save stays v2: World 2 results are ordinary level entries', () => {
  const s = memoryStorage(), p = loadProgress(s);
  recordResult(s, p, LEVELS[0], LEVELS[0].stars[1]);
  const before = s.getItem(SAVE_KEY);
  recordResult(s, p, WORLD2[0], WORLD2[0].stars[0]);
  const after = JSON.parse(s.getItem(SAVE_KEY));
  assert.deepEqual(Object.keys(after), ['version', 'levels']);
  assert.equal(after.version, 2);
  assert.deepEqual(after.levels.yard, JSON.parse(before).levels.yard);       // untouched
  assert.deepEqual(after.levels.park, { best: WORLD2[0].stars[0], stars: 2 });
  const again = s.getItem(SAVE_KEY);
  assert.ok(saveSettings(s, { ...defaultSettings(), shape: 'pike' }));
  assert.equal(s.getItem(SAVE_KEY), again, 'settings never touch the progress save');
  assert.equal(levelStars(loadProgress(s), 'park'), 2);
});

// ── Sound ────────────────────────────────────────────────────────────────────
// The same stand-in for WebAudio as stick-the-landing.test.mjs.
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

test('sound: the trampoline boing, and the platform hum stops for pause, hidden, mute and 0', () => {
  const { Ctx, endAll } = fakeAudioContext();
  const a = createAudio({ AudioContextClass: Ctx });
  a.unlock();
  assert.equal(a.play('boing'), true);
  endAll();
  assert.equal(a.stats().live, 0);
  for (const stop of [() => a.hum(0), () => a.setPaused(true), () => a.setHidden(true), () => a.configure({ sound: false })]) {
    a.setPaused(false); a.setHidden(false); a.configure({ sound: true });
    a.hum(0.5); a.hum(1); a.hum(0.3);
    assert.equal(a.stats().hum, true);
    stop();
    assert.equal(a.stats().hum, false);
    endAll();
    assert.equal(a.stats().live, 0, 'the hum released its nodes');
  }
  a.configure({ sound: true }); a.setHidden(false); a.setPaused(true);
  a.hum(1);
  assert.equal(a.stats().hum, false, 'no hum while paused');
  assert.equal(a.play('boing'), false, 'the boing is a world sound: silent while paused');
});
