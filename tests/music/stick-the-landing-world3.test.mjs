// Stick the Landing, Phase 8: glass, building interiors, the skylight flip and World 3 (levels
// 11-15). DOM-free: glass as a sensor, contact classification, panes resetting, ceilings, headroom,
// the World 3 data, targets and star gate, the replay segment with glass, deterministic shards, the
// continuous-shot check (the real renderer against a stub canvas), the shatter sound, portrait
// framing and the World 1-2 window data staying exactly as it was.
import test from 'node:test';
import assert from 'node:assert/strict';

const dir = new URL('../../stick-the-landing/js/', import.meta.url);
const load = f => import(new URL(f, dir));
const { Game } = await load('game.js');
const { surfaceY, starsFor } = await load('levels.js');
const { WORLD3, shell, city } = await load('world3.js');
const { WORLDS, CAMPAIGN, worldOf } = await load('worlds.js');
const { THEMES } = await load('themes.js');
const { SHAPE_ORDER, RESULT_TIME } = await load('tuning.js');
const { allowedShapes } = await load('levels.js');
const { createWorld, addGlass, stepWorld } = await load('physics.js');
const { memoryStorage, loadProgress, lockReason, isUnlocked, totalStars } = await load('save.js');
const { Recorder, Replay, glassMask, isSetpiece, autoReplayWanted, recorderBytes, SPAWN_PRE, REPLAY_CAP, REPLAY_LEAD } = await load('replay.js');
const { shardsAt, breakFromRecord, fadeTarget, zoneInside, FADE_MIN, SHARDS } = await load('buildings.js');
const { portraitFrame, FRAME_MARGIN } = await load('framing.js');
const { WINDOWS } = await load('windows.js');
const { createAudio } = await load('audio.js');
const { Vec2, Box } = await import(new URL('../../stick-the-landing/vendor/planck.mjs', import.meta.url));
const { attemptObjective } = await import(new URL('../../stick-the-landing/tools/solve.mjs', import.meta.url));

const level = id => CAMPAIGN.find(l => l.id === id);
const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };

// every dynamic body's state, exactly
const bodies = g => {
  const out = [];
  for (let b = g.world.getBodyList(); b; b = b.getNext()) {
    if (b.isStatic()) continue;
    const p = b.getPosition(), v = b.getLinearVelocity();
    out.push([p.x, p.y, b.getAngle(), v.x, v.y, b.getAngularVelocity()]);
  }
  return out;
};

// One attempt tick by tick: the button held for `hold` ticks from `wait`. each(game, tick, events)
function run(lv, obj, hold, { wait = 30, ticks = 330, shape, each } = {}) {
  const g = new Game({ level: lv, shape });
  if (obj) { g.index = obj; g.spawn(); }
  const events = [];
  for (let t = 0; t < ticks; t++) {
    g.step({ held: t >= wait && t < wait + hold });
    const ev = g.drainEvents();
    events.push(...ev);
    each?.(g, t, ev);
  }
  return { game: g, events };
}

// The setpieces: [level id, objective index, a hold in the middle of its Perfect run]
const SETPIECES = [['glassstreet', 2, 63], ['offices', 2, 50], ['offices', 3, 64], ['atrium', 1, 50], ['nightshift', 2, 50], ['nightshift', 3, 64], ['penthouse', 1, 63], ['penthouse', 3, 105]];

// ── 1. Glass is a sensor ──────────────────────────────────────────────────────
test('glass exerts no force: every flight through a pane is identical, tick by tick, to the same flight without it', () => {
  for (const [id, k, h] of [['offices', 2, 50], ['glassstreet', 2, 63], ['penthouse', 3, 105], ['offices', 2, 12], ['atrium', 1, 90]]) {
    const lv = level(id), bare = { ...lv, glass: [] };
    const a = [], b = [];
    let broke = 0;
    run(lv, k, h, { each: (g, t, ev) => { a.push(JSON.stringify(bodies(g))); broke += ev.filter(e => e.type === 'glass').length; } });
    run(bare, k, h, { each: g => b.push(JSON.stringify(bodies(g))) });
    assert.ok(broke >= 1, `${id} ${k + 1}: the pane broke`);
    for (let t = 0; t < a.length; t++) assert.equal(a[t], b[t], `${id} ${k + 1} hold ${h}: tick ${t} differs`);
  }
});

test('crates pass through glass and break it; nothing else does, and a pane breaks once', () => {
  // a skylight with a crate falling onto it, beside the same drop without the pane
  const c = city(shell({ id: 't', x: 0, w: 8, floor: 0, roof: 3, skylight: [2, 6] }));
  const base = { id: 'glasscrate', name: 't', theme: 'downtown', bounds: { minX: -2, maxX: 12, maxY: 12 }, killY: -3, stars: [1, 2], ...c,
    crates: [{ x: 4, y: 5, size: 0.5 }], objectives: [{ name: 't', spawn: { x: 1, y: 0 }, facing: -1, finish: { x: 4, y: 0, w: 2, h: 0.8 } }] };
  const runCrate = lv => {
    const g = new Game({ level: lv }), ys = [], ev = [];
    for (let t = 0; t < 120; t++) { g.step({ held: false }); ev.push(...g.drainEvents()); ys.push(g.crates[0].getPosition().y); }
    return { g, ys, ev };
  };
  const a = runCrate(base), b = runCrate({ ...base, glass: [] });
  assert.deepEqual(a.ys, b.ys, 'the crate falls exactly as without the pane');
  assert.ok(a.ys[a.ys.length - 1] < 1, 'it lands on the floor under the skylight');
  const gl = a.ev.filter(e => e.type === 'glass');
  assert.equal(gl.length, 1);
  assert.equal(gl[0].id, 't-sky');
  assert.equal(gl[0].crate, true);
  for (const k of ['tick', 'x', 'y', 'vx', 'vy']) assert.ok(Number.isFinite(gl[0][k]), k);

  // contact classification, at the physics level: a body part through a pane never counts as
  // touching, makes no impact and breaks the pane once; a body that is neither part nor crate
  // does not break it
  const { world, touching, impacts, glass } = createWorld();
  const pane = addGlass(world, { id: 'p', x: -1, y: 2, w: 2, h: 0.1 });
  const head = world.createBody({ type: 'dynamic', position: new Vec2(0, 4) });
  head.createFixture(new Box(0.1, 0.1), { density: 1 });
  head.setUserData({ kind: 'part', part: 'Head' });
  const other = world.createBody({ type: 'dynamic', position: new Vec2(0.6, 4) });
  other.createFixture(new Box(0.1, 0.1), { density: 1 });
  other.setUserData({ kind: 'solid' });
  let maxTouch = 0;
  for (let i = 0; i < 90; i++) { stepWorld(world); maxTouch = Math.max(maxTouch, touching.Head || 0); }
  assert.equal(maxTouch, 0, 'glass never counts as touching (feet, torsoHit, rest)');
  assert.equal(impacts.length, 0, 'no impact sound from glass');
  assert.equal(glass.length, 1, 'one break, by the body part');
  assert.equal(glass[0].body, head);
  assert.ok(head.getPosition().y < 0, 'the part fell straight through');
  // up through it again: still one break
  head.setPosition(new Vec2(0, 1)); head.setLinearVelocity(new Vec2(0, 6));
  for (let i = 0; i < 30; i++) stepWorld(world);
  assert.equal(glass.length, 1);
});

test('a head through glass is not a crash, and glass is never under a spawn or a zone', () => {
  for (const [id, k, h] of SETPIECES) {
    const lv = level(id), o = lv.objectives[k];
    const { events } = run(lv, k, h, { shape: allowedShapes(o, SHAPE_ORDER)[0] });
    const gl = events.filter(e => e.type === 'glass');
    assert.deepEqual(gl.map(e => e.id), o.glass, `${id} ${k + 1}: the objective's panes broke`);
    assert.ok(!events.some(e => e.type === 'fail'), `${id} ${k + 1}: no crash`);
    assert.ok(events.some(e => e.type === 'complete'), `${id} ${k + 1}: landed`);
  }
  for (const lv of WORLD3) for (const o of lv.objectives) {
    for (const p of lv.glass) {
      const onTop = (x, y) => x >= p.x - 0.05 && x <= p.x + p.w + 0.05 && Math.abs(y - (p.y + p.h)) < 0.2;
      assert.ok(!onTop(o.spawn.x, o.spawn.y), `${lv.id} ${o.name}: spawn on glass`);
      assert.ok(!onTop(o.finish.x + o.finish.w / 2, o.finish.y), `${lv.id} ${o.name}: zone on glass`);
    }
    assert.ok(Math.abs(surfaceY(lv, o.spawn.x, o.spawn.y + 1e-6) - o.spawn.y) < 1e-9, `${lv.id} ${o.name}: spawn on terrain (a roof counts from above)`);
  }
});

test('panes are whole again on every spawn: after a break, a fail, a retry and a restart', () => {
  const lv = level('offices');
  const { game } = run(lv, 2, 50, { ticks: 200 });
  assert.equal(game.paneBroken(lv.glass.findIndex(p => p.id === 'print-sky')), true);
  game.spawn();
  assert.ok(game.panes.every((_, i) => !game.paneBroken(i)));
  // a fail (a very short hold under-rotates), then the retry: whole again
  const g = new Game({ level: lv });
  g.index = 2; g.spawn();
  let failed = false;
  for (let t = 0; t < 600 && !failed; t++) { g.step({ held: t >= 30 && t < 32 }); failed = g.drainEvents().some(e => e.type === 'fail'); }
  assert.ok(failed, 'the short hold fails');
  assert.ok(g.panes.some((_, i) => g.paneBroken(i)), 'it broke the skylight on the way');
  let respawned = false;
  for (let t = 0; t < 400 && !respawned; t++) { g.step({ held: false }); respawned = g.player.state === 'stand' && !g.pending; }
  assert.ok(respawned);
  assert.ok(g.panes.every((_, i) => !g.paneBroken(i)), 'whole for the retry');
  g.restartLevel();
  assert.ok(g.panes.every((_, i) => !g.paneBroken(i)));
  assert.equal(g.shattered.length, 0);
});

// ── 2. Interiors and ceilings ─────────────────────────────────────────────────
test('surfaceY and every "ground under the spawn" helper ignore ceilings', () => {
  for (const lv of WORLD3) for (const b of lv.buildings) {
    for (let x = b.x + b.t + 0.2; x < b.x + b.w - b.t - 0.1; x += 0.5) {
      // inside: the floor, the mezzanine or a desk, never the roof (open query and from inside)
      const y = surfaceY(lv, x), y2 = surfaceY(lv, x, b.roof - 0.5);
      const mezz = b.mezzanine && x >= b.mezzanine.x && x <= b.mezzanine.x + b.mezzanine.w;
      assert.ok(y >= b.floor && y < b.roof, `${lv.id} ${b.id} at ${x.toFixed(1)}: ${y}`);
      assert.equal(y2, y);
      if (mezz) assert.equal(y, b.mezzanine.y);
      // from on top of the roof: the roof (or the skylight's opening, where there is none)
      const sky = b.skylight && x > b.skylight[0] && x < b.skylight[1];
      if (!sky) assert.equal(surfaceY(lv, x, b.roof + b.t), b.roof + b.t, `${lv.id} ${b.id} roof at ${x.toFixed(1)}`);
    }
  }
  // the roofs are marked, solid terrain
  for (const lv of WORLD3) for (const b of lv.buildings) assert.ok(lv.terrain.some(t => t.ceiling && t.kind === 'roof' && Math.abs(t.y - b.roof) < 1e-9), `${lv.id} ${b.id}`);
});

test('a head or torso hit on a ceiling is a crash', () => {
  const c = city(shell({ id: 'low', x: -3, w: 12, floor: 0, roof: 2.3 }));
  const lv = { id: 'lowroom', name: 't', theme: 'offices', bounds: { minX: -3, maxX: 9, maxY: 6 }, killY: -3, stars: [1, 2], crates: [], ...c,
    objectives: [{ name: 't', spawn: { x: 2, y: 0 }, facing: -1, finish: { x: 2.4, y: 0, w: 3, h: 0.8 } }] };
  const { events } = run(lv, 0, 40, { ticks: 200 });
  const f = events.find(e => e.type === 'fail');
  assert.ok(f, 'failed');
  assert.equal(f.reason, 'crash');
  assert.ok(['Head', 'UpperTorso', 'MiddleTorso', 'LowerTorso'].includes(f.part), f.part);
});

test('headroom: every landing hold of every World 3 objective clears its ceilings and breaks its panes', () => {
  let n = 0;
  for (const lv of WORLD3) lv.objectives.forEach((o, k) => {
    for (const shape of allowedShapes(o, SHAPE_ORDER)) {
      const e = WINDOWS[lv.id][k][shape];
      for (const [a, b] of e.lands) for (let h = a; h <= b; h += 2) {
        const r = attemptObjective(lv, k, h, { shape });
        n++;
        assert.equal(r.outcome, 'complete', `${lv.id} ${k + 1} ${shape} hold ${h}`);
        assert.ok(r.headroom === null || r.headroom > 0.2, `${lv.id} ${k + 1} ${shape} hold ${h}: headroom ${r.headroom}`);
        for (const id of o.glass || []) assert.ok(r.glass.includes(id), `${lv.id} ${k + 1} ${shape} hold ${h}: ${id} broke`);
      }
    }
  });
  assert.ok(n > 200, `${n} holds`);
});

// ── 3. World 3 ────────────────────────────────────────────────────────────────
test('World 3: five levels after World 2, behind level 10 and 20 stars; 45 stars in all', () => {
  assert.deepEqual(WORLDS.map(w => [w.id, w.levels.length, w.stars]), [[1, 5, 0], [2, 5, 10], [3, 5, 20]]);
  assert.equal(WORLDS[2].levels, WORLD3);
  assert.deepEqual(WORLD3.map(l => l.id), ['glassstreet', 'offices', 'atrium', 'nightshift', 'penthouse']);
  assert.equal(new Set(CAMPAIGN.map(l => l.id)).size, 15);
  assert.equal(CAMPAIGN.length * 3, 45);
  for (const l of WORLD3) assert.equal(worldOf(l).id, 3);
  const p = ids => { const s = memoryStorage(), q = loadProgress(s); for (const [id, n] of Object.entries(ids)) q.levels[id] = { best: 1000 * n, stars: n }; return q; };
  const w12 = CAMPAIGN.slice(0, 10).map(l => l.id);
  const first = CAMPAIGN.indexOf(WORLD3[0]);
  assert.equal(first, 10);
  // 20 stars but level 10 not finished
  const no10 = Object.fromEntries(w12.slice(0, 9).map(id => [id, 2])); no10.yard = 3; no10.rooftops = 3;
  assert.equal(totalStars(p(no10)), 20);
  assert.deepEqual(lockReason(p(no10), first), { level: 9 });
  // level 10 finished, 19 stars
  const s19 = Object.fromEntries(w12.map(id => [id, 2])); s19.yard = 1;
  assert.equal(totalStars(p(s19)), 19);
  assert.deepEqual(lockReason(p(s19), first), { stars: 20 });
  assert.equal(isUnlocked(p(s19), first), false);
  const s20 = Object.fromEntries(w12.map(id => [id, 2]));
  assert.equal(lockReason(p(s20), first), null);
  assert.equal(isUnlocked(p(s20), first), true);
  assert.equal(isUnlocked(p(s20), first + 1), false, 'then one level at a time');
});

test('World 3 levels are well formed: themes, 4-7 objectives, glass in each, the setpieces', () => {
  let skylights = 0, windows = 0;
  for (const lv of WORLD3) {
    const th = THEMES[lv.theme];
    assert.ok(th && th.scene && th.building, `${lv.id}: theme ${lv.theme}`);
    for (const k of ['roof', 'wall', 'floor', 'desk', 'balcony']) assert.ok(th.solids[k], `${lv.id}: solids.${k}`);
    assert.ok(lv.objectives.length >= 4 && lv.objectives.length <= 7, lv.id);
    assert.ok(lv.objectives.some(o => o.glass?.length), `${lv.id}: a glass objective`);
    assert.equal(new Set(lv.glass.map(p => p.id)).size, lv.glass.length, `${lv.id}: pane ids`);
    for (const o of lv.objectives) {
      for (const id of o.glass || []) assert.ok(lv.glass.some(p => p.id === id), `${lv.id} ${o.name}: pane ${id}`);
      if (!o.glass) { assert.equal(o.replay, undefined); continue; }
      assert.ok(isSetpiece(o), `${lv.id} ${o.name}: replays from the spawn`);
      const b = lv.buildings.find(x => zoneInside(x, o.finish));
      assert.ok(b, `${lv.id} ${o.name}: lands inside`);
      if (o.glass.some(id => id.endsWith('-sky'))) { skylights++; assert.ok(o.spawn.y > b.roof, 'from a roof above'); }
      if (o.glass.some(id => /-(left|right)$/.test(id))) windows++;
    }
    assert.ok(lv.terrain.every(t => !t.points), `${lv.id}: boxes only`);
  }
  assert.ok(skylights >= 2, `${skylights} roof-skylight-floor flips`);
  assert.ok(windows >= 1, `${windows} side-window entries`);
  assert.equal(autoReplayWanted({ mode: 'campaign', event: { type: 'complete', rotation: 360, grade: 'good', streak: 0 }, objective: WORLD3[1].objectives[2] }), true);
  assert.equal(autoReplayWanted({ mode: 'practice', event: { type: 'complete', rotation: 360, grade: 'good', streak: 0 }, objective: WORLD3[1].objectives[2] }), false);
});

// From the windows data (every press time from 0.25 to 3 s): the widest run of holds that land and
// the widest Perfect run, against the targets (single tuck 12 / 5, pike 10 / 4; doubles 8 / 3).
const run_ = rs => rs.reduce((m, [a, b]) => Math.max(m, b - a + 1), 0);
test('World 3 windows meet the targets, and the star thresholds are as derived', () => {
  const TARGET = { tuck: [12, 5], pike: [10, 4], layout: [8, 3] };
  for (const lv of WORLD3) lv.objectives.forEach((o, k) => {
    const e = WINDOWS[lv.id][k];
    assert.ok(e, `${lv.id} ${k + 1}: window data`);
    for (const shape of allowedShapes(o, SHAPE_ORDER)) {
      if (shape === 'layout' && !(o.shapes || []).includes('layout')) continue;   // pinned only where required
      const [len, perf] = o.minRotation >= 700 ? [8, 3] : TARGET[shape];
      assert.ok(run_(e[shape].canLand) >= len, `${lv.id} ${k + 1} ${shape}: lands ${JSON.stringify(e[shape].canLand)}`);
      assert.ok(run_(e[shape].canPerfect) >= perf, `${lv.id} ${k + 1} ${shape}: Perfect ${JSON.stringify(e[shape].canPerfect)}`);
      // and a window that holds whenever the press comes: World 1-2's ordinary objectives have 6-10
      // ticks here (tuck), so World 3 must be no worse than 7 for singles and 6 for doubles
      const robust = o.minRotation >= 700 ? 6 : 7;
      assert.ok(run_(e[shape].lands) >= robust, `${lv.id} ${k + 1} ${shape}: lands at every press time ${JSON.stringify(e[shape].lands)}`);
    }
  });
  // derived from the solver (README): two = the lowest Good in each widest window, three = 90 % of the
  // lowest Perfect in each best window, both rounded down to 100
  const W3_STARS = { glassstreet: [5600, 6900, 8298], offices: [5700, 7100, 8432], atrium: [5600, 7000, 8336], nightshift: [7200, 8900, 10418], penthouse: [8600, 10500, 12270] };
  for (const lv of WORLD3) {
    const [two, three] = lv.stars;
    assert.deepEqual([two, three], W3_STARS[lv.id].slice(0, 2), lv.id);
    assert.ok(two < three && three <= W3_STARS[lv.id][2]);
    assert.equal(starsFor(lv, two - 1), 1);
    assert.equal(starsFor(lv, two), 2);
    assert.equal(starsFor(lv, three), 3);
  }
});

// ── 4. Replays and shards ─────────────────────────────────────────────────────
function recorded(id, k, h) {
  const lv = level(id), g = new Game({ level: lv });
  g.index = k; g.spawn();
  const rec = new Recorder(g);
  const ev = [];
  for (let t = 0; t < 330; t++) { g.step({ held: t >= 30 && t < 30 + h }); rec.capture(g); ev.push(...g.drainEvents()); }
  return { g, rec, ev, lv };
}

test('the replay records the panes every tick, and a setpiece replays from the run-up', () => {
  const { g, rec, ev } = recorded('offices', 2, 50);
  const brk = ev.find(e => e.type === 'glass'), to = ev.find(e => e.type === 'takeoff'), td = ev.find(e => e.type === 'touchdown');
  const bit = 1 << g.panes.findIndex(p => p.getUserData().def.id === 'print-sky');
  const i = rec.indexOf(brk.tick);
  assert.equal(rec.frame(i - 1).glass & bit, 0, 'whole before the break');
  assert.equal(rec.frame(i).glass & bit, bit, 'broken from the break tick');
  assert.equal(rec.frame(rec.size - 1).glass, glassMask(g));
  const short = rec.segment(to.tick, td.tick), long = rec.segment(to.tick, td.tick, true);
  assert.ok(long.from < short.from && rec.indexOf(to.tick) - long.from <= SPAWN_PRE);
  assert.equal(rec.serialAt(long.from), rec.serialAt(rec.indexOf(to.tick)), 'within one spawn');
  const r = new Replay(rec, long, { touchdownTick: td.tick, takeoffTick: to.tick, path: true });
  const crossed = [];
  while (!r.done) { r.update(1 / 60); crossed.push(...r.glassCrossed()); }
  assert.deepEqual(crossed.map(c => c.tick), [brk.tick], 'the play head crosses the break once');
  // memory: one record of REPLAY_CAP frames for this level
  const bytes = recorderBytes(rec);
  assert.equal(bytes, REPLAY_CAP * rec.stride * 8);
  assert.ok(bytes < 1024 * 1024, `${bytes} bytes`);
});

test('shards are deterministic: the same break gives the same shards, live and in the replay', () => {
  const a = recorded('atrium', 1, 50), b = recorded('atrium', 1, 50);
  const brk = r => { const e = r.ev.find(x => x.type === 'glass'); return breakFromRecord(r.rec, r.rec.indexOf(e.tick), r.lv.glass.find(p => p.id === e.id)); };
  const A = brk(a), B = brk(b);
  assert.deepEqual(A, B);
  for (const age of [0, 0.1, 0.4, 1, 3, 12]) {
    for (const n of [SHARDS.high, SHARDS.low]) assert.deepEqual(shardsAt(a.lv, A, age, n), shardsAt(b.lv, B, age, n));
  }
  // they fall, land on the mezzanine or the floor, and never go under it
  const late = shardsAt(a.lv, A, 3);
  assert.equal(late.length, SHARDS.high);
  for (const s of late) { assert.ok(s.landed); assert.ok(s.y >= 0, `${s.y}`); assert.ok(s.y < A.y); }
  assert.ok(shardsAt(a.lv, A, 30).length === 0, 'gone after a while');
});

// The continuous-shot rule: the real renderer (stub canvas) draws a setpiece live and its replay.
// Live: the facade is see-through (at most a little over FADE_MIN) from before the glass breaks to
// after the landing, and the camera moves smoothly. Replay: one continuous move (no step over
// 0.25 m between frames, no zoom jump), with the facade see-through on every frame.
const stub = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive || k === 'then' ? undefined : stub), apply: () => stub, set: () => true });
test('the continuous shot: no cut, no opaque wall, live and in the replay', async () => {
  globalThis.window ??= { devicePixelRatio: 1 };
  const { Renderer } = await load('render.js');
  for (const [id, k, h] of SETPIECES) {
    const canvas = { width: 0, height: 0, getContext: () => stub, getBoundingClientRect: () => ({ width: 1280, height: 720 }) };
    const r = new Renderer(canvas, { makeCanvas: (w, hh) => ({ width: w, height: hh, getContext: () => stub }) });
    const lv = level(id), g = new Game({ level: lv });
    g.index = k; g.spawn();
    const rec = new Recorder(g);
    r.recorder = rec;
    const b = lv.buildings.find(x => zoneInside(x, lv.objectives[k].finish));
    const key = `${lv.id}|${b.id}`;
    const live = [];
    let to = null, td = null, brk = null;
    // as main.js: the replay starts once the result has shown for REPLAY_LEAD
    for (let t = 0; t < 400 && !(td !== null && g.pending && g.pending.time <= RESULT_TIME - REPLAY_LEAD + 1e-9); t++) {
      g.step({ held: t >= 60 && t < 60 + h });
      rec.capture(g);
      for (const e of g.drainEvents()) {
        r.onEvent(g, e);
        if (e.type === 'takeoff') to = e.tick;
        if (e.type === 'touchdown' && td === null) td = e.tick;
        if (e.type === 'glass') brk = e.tick;
      }
      r.draw(g, 1, 1 / 60);
      live.push({ tick: g.tick, x: r.view.camX, y: r.view.camY, fade: r.fades.get(key) });
    }
    assert.ok(to && td && brk, `${id} ${k + 1}`);
    const at = tick => live.find(f => f.tick === tick);
    assert.ok(at(brk - 20).fade <= FADE_MIN + 0.01, `${id} ${k + 1}: the room is in view before the break (${at(brk - 20).fade})`);
    for (const f of live) if (f.tick >= brk - 20 && f.tick <= td + 30) assert.ok(f.fade <= FADE_MIN + 0.01, `${id} ${k + 1}: faded at tick ${f.tick}`);
    for (let i = 1; i < live.length && live[i].tick <= td + 30; i++) assert.ok(Math.hypot(live[i].x - live[i - 1].x, live[i].y - live[i - 1].y) < 0.25, `${id} ${k + 1}: live camera step at ${live[i].tick}`);
    // the replay, through the renderer, at 60 fps
    const rp = new Replay(rec, rec.segment(to, td, true), { touchdownTick: td, takeoffTick: to, path: true });
    r.replay = rp;
    const rep = [];
    while (!rp.done) {
      rp.update(1 / 60);
      r.draw(g, 1, 1 / 60);
      rep.push({ x: r.view.camX, y: r.view.camY, z: r.view.zoom, fade: r.fades.get(key), pos: rp.pos });
      for (const [nm, p] of Object.entries(r.pose.parts)) assert.ok(Number.isFinite(p.x + p.y), nm);
    }
    r.replay = null;
    assert.ok(rep.length > 100);
    for (let i = 1; i < rep.length; i++) {
      assert.ok(Math.hypot(rep[i].x - rep[i - 1].x, rep[i].y - rep[i - 1].y) < 0.25, `${id} ${k + 1}: replay camera step at ${rep[i].pos.toFixed(1)}`);
      assert.ok(Math.abs(rep[i].z - rep[i - 1].z) < 0.02, `${id} ${k + 1}: zoom step`);
    }
    for (const f of rep) assert.ok(f.fade <= FADE_MIN + 0.01, `${id} ${k + 1}: the wall is see-through on every replay frame`);
    assert.ok(rp.rec.tick(rp.from) < to - 30, `${id} ${k + 1}: the replay shows the run-up`);
  }
});

test('the facade fades back for objectives outside it', () => {
  const lv = level('glassstreet'), shop = lv.buildings[0];
  assert.equal(fadeTarget(shop, lv.objectives[0].finish, { x: 1.5, y: 4 }), 1, 'the warm-up, far away');
  assert.equal(fadeTarget(shop, lv.objectives[3].finish, { x: 25.9, y: 8.9 }), 1, 'standing on its roof');
  assert.equal(fadeTarget(shop, lv.objectives[2].finish, { x: 16, y: 4 }), FADE_MIN, 'the shop window');
  assert.equal(fadeTarget(shop, lv.objectives[0].finish, { x: 20, y: 4 }), FADE_MIN, 'anyone inside');
});

// ── 5. Sound ──────────────────────────────────────────────────────────────────
function fakeAudioContext() {
  const made = { sources: [] };
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = extra => ({ connect() {}, disconnect() {}, ...extra });
  class Ctx {
    constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 8000; this.destination = node(); }
    createGain() { return node({ gain: param() }); }
    createBiquadFilter() { return node({ frequency: param(), Q: param(), type: '' }); }
    createBuffer(c, len) { return { getChannelData: () => new Float32Array(len) }; }
    source(extra) { return node({ ...extra, stopped: false, start() {}, stop() { if (!this.stopped) { this.stopped = true; made.sources.push(this); } } }); }
    createOscillator() { return this.source({ frequency: param(), type: '' }); }
    createBufferSource() { return this.source({ buffer: null, loop: false }); }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
  }
  const endAll = () => { for (const s of made.sources.splice(0)) s.onended?.(); };
  return { Ctx, made, endAll };
}
test('sound: the shatter (crack, burst and tinkle tail) is a world sound: silent while paused or hidden', () => {
  const { Ctx, made, endAll } = fakeAudioContext();
  const a = createAudio({ AudioContextClass: Ctx });
  assert.equal(a.play('shatter', { speed: 6 }), false, 'no context before a gesture');
  a.unlock();
  assert.equal(a.play('shatter', { speed: 6 }), true);
  assert.ok(made.sources.length >= 10, `${made.sources.length} voices: crack, burst and the tail`);
  endAll();
  assert.equal(a.stats().live, 0, 'every node released');
  a.setPaused(true);
  assert.equal(a.play('shatter'), false);
  a.setPaused(false); a.setHidden(true);
  assert.equal(a.play('shatter'), false);
});

// ── 6. Framing and the window data ────────────────────────────────────────────
test('portrait: World 3 frames fit, interiors show their ceiling; Worlds 1-2 frame exactly as before', () => {
  const aspects = [390 / (844 - 130), 360 / (640 - 120), 430 / (932 - 130), 9 / 21];
  for (const lv of WORLD3) lv.objectives.forEach((o, k) => {
    const inside = lv.buildings.find(b => zoneInside(b, o.finish));
    for (const aspect of aspects) {
      const f = portraitFrame(lv, o, aspect);
      assert.ok(f.fits, `${lv.id} ${k + 1} at ${aspect.toFixed(2)}`);
      if (inside) {
        assert.ok(f.box.maxY >= inside.roof + inside.t - 1e-9, `${lv.id} ${k + 1}: the ceiling is in the box`);
        assert.ok(f.cy + f.h / 2 >= inside.roof + inside.t + FRAME_MARGIN - 1e-6, `${lv.id} ${k + 1}: and in the frame`);
      }
    }
  });
  // hash of every World 1-2 frame (these aspects and landscape 16:9), as the Phase 7 framing.js made them
  const all = [...aspects, 16 / 9];
  const frames = JSON.stringify(CAMPAIGN.slice(0, 10).flatMap(l => l.objectives.flatMap(o => [390 / (844 - 130), 360 / (640 - 120), 430 / (932 - 130), 9 / 21, 16 / 9].map(a => portraitFrame(l, o, a)))));
  assert.equal(all.length, 5);
  assert.equal(fnv(frames), '087577e6');
});

test('windows.js: World 1-2 entries are exactly those committed before Phase 8; World 3 is covered', () => {
  const ids = CAMPAIGN.slice(0, 10).map(l => l.id);
  // FNV-1a of the World 1-2 entries in the Phase 7 commit's js/windows.js
  assert.equal(fnv(JSON.stringify(ids.map(id => [id, WINDOWS[id]]))), 'f7b07bca');
  for (const lv of WORLD3) {
    assert.equal(WINDOWS[lv.id].length, lv.objectives.length, lv.id);
    lv.objectives.forEach((o, k) => assert.deepEqual(Object.keys(WINDOWS[lv.id][k]), allowedShapes(o, SHAPE_ORDER), `${lv.id} ${k + 1}`));
  }
});
