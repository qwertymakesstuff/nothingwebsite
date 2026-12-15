// Stick the Landing, Phase 7: backgrounds, effects and instant replays. DOM-free: the scene
// generator, the foreground fade, the replay recorder and playback, the trigger rules, the display
// settings, and a proof that rendering and recording never change the simulation (the renderer runs
// against a stub canvas).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dir = new URL('../../stick-the-landing/js/', import.meta.url);
const load = f => import(new URL(f, dir));
const { Game } = await load('game.js');
const { CAMPAIGN } = await load('worlds.js');
const { THEMES } = await load('themes.js');
const { buildScene, foregroundAlpha, rectGap, rng, SPAN } = await load('backdrop.js');
const { Recorder, Replay, autoReplayWanted, PART_NAMES, REPLAY_CAP, DOUBLE_AT, REPLAY_PRE } = await load('replay.js');
const { Effects, SHAKE_MAX, MAX_PARTICLES } = await load('effects.js');
const { TEXTURES } = await load('scenery.js');
const { defaultSettings, defaultDisplay, sanitizeDisplay, loadDisplay, saveDisplay, DISPLAY_KEY, slowWatch, SLOW_FOR, SLOW_GRACE } = await load('settings.js');
const { memoryStorage } = await load('save.js');
const { SETTINGS_KEY } = await load('config.js');

const level = id => CAMPAIGN.find(l => l.id === id);
const KINDS = ['hills', 'ridge', 'skyline', 'trees', 'cranes', 'masts', 'sea', 'tents', 'domes', 'terraces'];

// A canvas stand-in: every method is a no-op that returns the stub itself (gradients, patterns).
const stub = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive || k === 'then' ? undefined : stub), apply: () => stub, set: () => true });
const makeCanvas = (w, h) => ({ width: w, height: h, getContext: () => stub });
async function renderer() {
  globalThis.window ??= { devicePixelRatio: 1 };
  const { Renderer } = await load('render.js');
  const canvas = { width: 0, height: 0, getContext: () => stub, getBoundingClientRect: () => ({ width: 1280, height: 720 }) };
  return new Renderer(canvas, { makeCanvas });
}

// the state of every dynamic body, exactly
const bodies = g => {
  const out = [];
  for (let b = g.world.getBodyList(); b; b = b.getNext()) {
    if (b.isStatic()) continue;
    const p = b.getPosition(), v = b.getLinearVelocity();
    out.push([p.x, p.y, b.getAngle(), v.x, v.y, b.getAngularVelocity()]);
  }
  return out;
};

// ── 1. Scenes ────────────────────────────────────────────────────────────────
test('every theme has a layered scene: 4-6 layers far to near, known kinds, capped weather, a foreground', () => {
  for (const [key, t] of Object.entries(THEMES)) {
    const sc = t.scene;
    assert.ok(sc, key);
    assert.ok(sc.layers.length >= 4 && sc.layers.length <= 6, `${key}: ${sc.layers.length} layers`);
    for (let i = 0; i < sc.layers.length; i++) {
      const L = sc.layers[i];
      assert.ok(KINDS.includes(L.kind), `${key}: kind ${L.kind}`);
      assert.ok(L.factor > 0 && L.factor < 1, `${key}: factor`);
      if (i) assert.ok(L.factor > sc.layers[i - 1].factor, `${key}: layers go far to near`);
    }
    assert.ok(sc.layers.some(L => L.detail), `${key}: at least one layer is dropped on Low`);
    if (sc.weather) assert.ok(sc.weather.count > 0 && sc.weather.count <= 120, `${key}: weather capped`);
    assert.ok(sc.foreground && sc.foreground.factor > 1, `${key}: foreground`);
    assert.ok(sc.sky.stops.length >= 3, `${key}: multi-stop sky`);
    assert.ok(sc.light && [-1, 1].includes(sc.light.dir) && sc.light.outline, `${key}: light`);
    for (const k of [t.ground.texture, t.ground.topTexture, ...Object.values(t.solids).map(s => s.texture)]) assert.ok(TEXTURES[k], `${key}: texture ${k}`);
  }
  // all 15 levels (World 3 since Phase 8) use a theme with a scene
  for (const l of CAMPAIGN) assert.ok(THEMES[l.theme].scene, l.id);
  assert.equal(CAMPAIGN.length, 15);
});

test('scene generation is seeded: the same scene on every visit, a different one per theme', () => {
  const seen = new Set();
  for (const [key, t] of Object.entries(THEMES)) {
    const a = JSON.stringify(buildScene(t)), b = JSON.stringify(buildScene(t));
    assert.equal(a, b, `${key}: deterministic`);
    assert.ok(a.length > 1000, `${key}: has content`);
    seen.add(a);
    const s = buildScene(t);
    for (const L of s.layers) {
      assert.ok(L.prims.length > 0, `${key} ${L.kind}: primitives`);
      for (const p of L.prims) {
        const xs = p.t === 'rect' ? [p.x, p.x + p.w] : p.t === 'circ' ? [p.x] : p.p.filter((_, i) => i % 2 === 0);
        for (const x of xs) assert.ok(x >= -1 && x <= L.span + 1, `${key} ${L.kind}: inside its span (${x})`);
      }
      assert.ok(L.top > 0, `${key}: top`);
    }
  }
  assert.equal(seen.size, Object.keys(THEMES).length);
  // the generator itself
  const r1 = rng(42), r2 = rng(42), r3 = rng(43);
  const a = Array.from({ length: 5 }, r1), b = Array.from({ length: 5 }, r2), c = Array.from({ length: 5 }, r3);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.ok(a.every(x => x >= 0 && x < 1));
  assert.equal(SPAN, 80);
});

// ── 2. Foreground fade ───────────────────────────────────────────────────────
test('foreground pieces fade near the player, the spawn, the zone and the pits (pure geometry)', () => {
  const protect = [{ x0: 500, y0: 300, x1: 560, y1: 480 }];
  const at = x => ({ x0: x, y0: 420, x1: x + 80, y1: 720 });   // overlaps the player's rows
  assert.equal(rectGap({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 5, y0: 5, x1: 20, y1: 20 }), 0, 'overlap');
  assert.equal(rectGap({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 13, y0: 14, x1: 20, y1: 20 }), 5, '3-4-5');
  assert.equal(foregroundAlpha({ x0: 510, y0: 400, x1: 540, y1: 500 }, protect, 25, 115), 0, 'over the player: hidden');
  assert.equal(foregroundAlpha(at(1000), protect, 25, 115), 1, 'far away: fully shown');
  const near = foregroundAlpha(at(350), protect, 25, 115), nearer = foregroundAlpha(at(380), protect, 25, 115);
  assert.ok(near > 0 && near < 1 && nearer < near, `fades smoothly (${near}, ${nearer})`);
  assert.equal(foregroundAlpha(at(1000), [...protect, { x0: 1050, y0: 650, x1: 1100, y1: 720 }], 25, 115), 0, 'the nearest protected rectangle wins');
  // render.js protects the player, the zone, the spawn and every pit, and draws the foreground last
  const src = readFileSync(new URL('render.js', dir), 'utf8');
  assert.match(src, /protectRects\(game, alpha\) \{[\s\S]*?DRAW_ORDER[\s\S]*?zoneOf\(game\)[\s\S]*?spawn[\s\S]*?pitGaps/);
  assert.match(src, /this\.scenery\.drawFront\(ctx, v, this\.protectRects\(game, alpha\)\);\n    ctx\.setTransform\(1, 0, 0, 1, 0, 0\);\n  \}/);
});

// ── 3. The replay recorder and playback ──────────────────────────────────────
// a flip on a game, recording each tick, with an exact copy of the parts kept alongside
function recordFlip(g, rec, hold, ticks, copy) {
  const events = [];
  for (let t = 0; t < ticks; t++) {
    g.step({ held: t >= 30 && t < 30 + hold });
    rec.capture(g);
    if (copy) copy.set(g.tick, Object.fromEntries(PART_NAMES.map(n => { const b = g.player.body.parts[n], p = b.getPosition(); return [n, { x: p.x, y: p.y, a: b.getAngle() }]; })));
    events.push(...g.drainEvents());
  }
  return events;
}

test('the replay buffer is a capped ring: the oldest frames drop out, ticks stay in order', () => {
  const g = new Game({ level: level('yard') });
  const rec = new Recorder(g, 50);
  assert.equal(REPLAY_CAP, 1200);
  for (let t = 0; t < 120; t++) { g.step({ held: false }); rec.capture(g); }
  assert.equal(rec.size, 50, 'capped');
  assert.equal(rec.buf.length, 50 * rec.stride, 'no growth');
  assert.equal(rec.tick(0), 71);
  assert.equal(rec.tick(49), 120);
  for (let i = 1; i < 50; i++) assert.equal(rec.tick(i), rec.tick(i - 1) + 1);
  assert.equal(rec.indexOf(70), -1, 'dropped');
  assert.equal(rec.indexOf(100), 29);
  assert.equal(rec.stride, 5 + PART_NAMES.length * 3 + g.crates.length * 4 + g.platforms.length * 3);
  // the full-size buffer of the busiest level stays small
  const big = new Recorder(new Game({ level: level('quarry') }));
  assert.ok(big.buf.byteLength < 1.5e6, `${big.buf.byteLength} bytes`);
});

test('a replay plays the recorded flight frame for frame: every frame, in order, exactly as it happened', () => {
  const g = new Game({ level: level('moon'), objective: 1, mode: 'campaign' });
  const rec = new Recorder(g), copy = new Map();
  const events = recordFlip(g, rec, 116, 420, copy);
  const off = events.find(e => e.type === 'takeoff'), td = events.find(e => e.type === 'touchdown');
  assert.ok(off && td, 'a flight with a touchdown');
  const seg = rec.segment(off.tick, td.tick);
  assert.equal(rec.tick(seg.from), off.tick - REPLAY_PRE);
  const rp = new Replay(rec, seg, { touchdownTick: td.tick });
  assert.ok(rp.apex > seg.from && rp.apex < rec.indexOf(td.tick), 'the apex is in the air');
  const visited = [];
  let crossed = 0;
  for (let n = 0; n < 5000 && !rp.done; n++) {
    const i = Math.floor(rp.pos);
    if (visited[visited.length - 1] !== i) visited.push(i);
    if (Number.isInteger(rp.pos)) {
      const f = rp.pose, want = copy.get(rec.tick(i));
      for (const name of PART_NAMES) assert.deepEqual(f.parts[name], want[name], `frame ${i} ${name}`);
    }
    rp.update(1 / 60);
    if (rp.crossedTouchdown) crossed++;
  }
  assert.ok(rp.done, 'it ends');
  visited.push(Math.floor(rp.pos));
  const want = Array.from({ length: seg.to - seg.from + 1 }, (_, k) => seg.from + k);
  assert.deepEqual([...new Set(visited)], want, 'no frame skipped or repeated out of order');
  assert.equal(crossed, 1, 'the landing is crossed once (the replay dust)');
  // every whole frame of the record matches the game at that tick
  for (let i = 0; i < rec.size; i++) {
    const f = rec.frame(i), w = copy.get(f.tick);
    for (const name of PART_NAMES) assert.deepEqual(f.parts[name], w[name]);
  }
  // between two frames: in between, and the camera eases in from the live view and back out
  const mid = rec.pose(seg.from + 0.5).parts.Head, a = rec.frame(seg.from).parts.Head, b = rec.frame(seg.from + 1).parts.Head;
  assert.ok(Math.abs(mid.x - (a.x + b.x) / 2) < 1e-12);
  const r2 = new Replay(rec, seg, { touchdownTick: td.tick });
  const live = { x: -3, y: 2 };
  const c0 = r2.camera(live, 1 / 60);
  assert.deepEqual([c0.x, c0.y, c0.zoom], [live.x, live.y, 1], 'starts on the live camera');
  const r3 = new Replay(rec, seg, { touchdownTick: td.tick, reduced: true });
  for (let k = 0; k < 120; k++) r3.update(1 / 60);
  assert.equal(r3.camera(live, 1 / 60).zoom, 1, 'reduced motion: no zoom or pan');
});

test('a replay segment stays inside one spawn and inside the buffer', () => {
  const g = new Game({ level: level('yard'), mode: 'practice' });
  const rec = new Recorder(g);
  const ev = recordFlip(g, rec, 50, 260);       // an early release: a wipeout
  const off = ev.find(e => e.type === 'takeoff'), fail = ev.find(e => e.type === 'fail' || e.type === 'attemptOver');
  g.restartObjective();
  for (let t = 0; t < 40; t++) { g.step({ held: false }); rec.capture(g); }
  const seg = rec.segment(off.tick, fail.tick);
  assert.ok(seg, 'found');
  const serial = rec.serialAt(rec.indexOf(off.tick));
  for (let i = seg.from; i <= seg.to; i++) assert.equal(rec.serialAt(i), serial, 'never runs into the respawn');
  assert.equal(rec.segment(-5, 10), null, 'a take-off no longer recorded: no replay');
});

// ── 4. Rendering, recording and replays never touch the simulation ────────────
test('the simulation is identical with rendering, effects, recording and replays on or off', async () => {
  const r = await renderer();
  for (const [id, holds] of [['yard', [65, 70, 56]], ['quarry', [64, 70, 63]], ['moon', [66, 116]]]) {
    const script = [];
    let t = 0;
    for (const h of holds) { script.push([t + 40, t + 40 + h]); t += 40 + h + 420; }
    const held = k => script.some(([a, b]) => k >= a && k < b);
    const plain = new Game({ level: level(id) }), shown = new Game({ level: level(id) });
    const rec = new Recorder(shown);
    r.recorder = rec;
    const evA = [], evB = [];
    for (let k = 0; k < t; k++) {
      plain.step({ held: held(k) });
      evA.push(...plain.drainEvents());
      shown.step({ held: held(k) });
      rec.capture(shown);
      for (const e of shown.drainEvents()) { evB.push(e); r.onEvent(shown, e); }
      r.draw(shown, 0.5, 1 / 60);
      if (k % 97 === 0) r.setQuality(k % 2 ? 'low' : 'high');
      // a replay of whatever was just recorded, drawn for a few frames between two ticks
      if (k % 150 === 149 && rec.size > 60) {
        const rp = new Replay(rec, { from: rec.size - 60, to: rec.size - 1 });
        r.replay = rp;
        for (let f = 0; f < 20; f++) { rp.update(1 / 30); r.draw(shown, 1, 1 / 30); }
        r.replay = null;
      }
    }
    assert.deepEqual(evB, evA, `${id}: the same events`);
    assert.deepEqual(bodies(shown), bodies(plain), `${id}: the same bodies`);
    assert.deepEqual([shown.score, shown.baseScore, shown.lives, shown.index, shown.phase], [plain.score, plain.baseScore, plain.lives, plain.index, plain.phase], `${id}: the same result`);
    assert.ok(evA.some(e => e.type === 'complete'), `${id}: the script lands`);
  }
});

test('the simulation never imports the renderer, the scenery, the effects or the replays', () => {
  const sim = ['game.js', 'physics.js', 'player.js', 'ragdoll.js', 'levels.js', 'world2.js', 'worlds.js', 'scoring.js', 'tuning.js', 'config.js'];
  for (const f of sim) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    assert.doesNotMatch(src, /from '\.\/(render|scenery|backdrop|effects|replay|themes|hud|main)\.js'/, f);
    assert.doesNotMatch(src, /document\.|window\.|getContext/, f);
  }
  const solver = readFileSync(new URL('../tools/solve.mjs', dir), 'utf8');
  assert.doesNotMatch(solver, /render\.js|scenery\.js|replay\.js|effects\.js/);
  // the recorder reads bodies only
  const rsrc = readFileSync(new URL('replay.js', dir), 'utf8');
  const cap = rsrc.slice(rsrc.indexOf('  capture(game) {'), rsrc.indexOf('\n  }\n', rsrc.indexOf('  capture(game) {')));
  assert.doesNotMatch(cap, /\.set[A-Z]\w*\(|applyForce|applyTorque|\.step\(/);
  // and no World 1-2 objective asks for a replay: the flag is for the Phase 8 setpieces (World 3)
  for (const l of CAMPAIGN.slice(0, 10)) for (const o of l.objectives) assert.equal(o.replay, undefined, `${l.id}: ${o.name}`);
});

// ── 5. Replay triggers ────────────────────────────────────────────────────────
test('automatic replays: doubles and up, a Perfect at streak 3+, or replay: true; campaign only, setting on, motion allowed', () => {
  const c = (o = {}) => ({ type: 'complete', rotation: 360, grade: 'good', streak: 0, ...o });
  const want = (o = {}) => autoReplayWanted({ mode: 'campaign', event: c(), objective: {}, autoReplay: true, reduced: false, ...o });
  assert.equal(want(), false, 'a plain single');
  assert.equal(want({ event: c({ rotation: DOUBLE_AT }) }), true, 'a double');
  assert.equal(want({ event: c({ rotation: 1085 }) }), true, 'a triple');
  assert.equal(want({ event: c({ rotation: 699 }) }), false, 'just short of a double');
  assert.equal(want({ event: c({ grade: 'perfect', streak: 3 }) }), true, 'Perfect, streak 3');
  assert.equal(want({ event: c({ grade: 'perfect', streak: 2 }) }), false, 'Perfect, streak 2');
  assert.equal(want({ event: c({ grade: 'good', streak: 5 }) }), false, 'not Perfect');
  assert.equal(want({ objective: { replay: true } }), true, 'a setpiece');
  for (const mode of ['practice', 'tutorial']) assert.equal(want({ mode, event: c({ rotation: 1085 }), objective: { replay: true } }), false, mode);
  assert.equal(want({ autoReplay: false, event: c({ rotation: 1085 }) }), false, 'switched off');
  assert.equal(want({ reduced: true, event: c({ rotation: 1085 }) }), false, 'reduced motion');
  for (const type of ['outside', 'short', 'fail', 'touchdown']) assert.equal(want({ event: { ...c({ rotation: 1085 }), type } }), false, type);
  // main.js: the game is not stepped during a replay, the replay starts after the lead-in, the
  // practice replay is on request only, and any key or tap skips
  const main = readFileSync(new URL('main.js', dir), 'utf8');
  assert.match(main, /if \(running && replay\) \{\n    replay\.update\(dt\);/);
  assert.match(main, /autoReplayWanted\(\{ mode: game\.mode, event: e, objective: game\.objective, autoReplay: display\.autoReplay, reduced \}\)/);
  assert.match(main, /function watchReplay\(\) \{\n  if \(screen !== 'play' \|\| !game\.practice \|\| !game\.outcome/);
  assert.match(main, /window\.addEventListener\('keydown', skipReplay, true\);/);
});

// ── 6. Settings, quality, effects ────────────────────────────────────────────
test('display settings: their own sanitized key; the Phase 6 settings are untouched', () => {
  assert.deepEqual(defaultDisplay(), { quality: 'high', autoReplay: true, autoLowDone: false });
  assert.notEqual(DISPLAY_KEY, SETTINGS_KEY);
  assert.equal(DISPLAY_KEY, 'stick-the-landing.display');
  for (const bad of [null, 3, 'x', [], { quality: 'ultra' }, { quality: 'HIGH' }, { autoReplay: 'yes' }, { autoLowDone: 1 }]) {
    const d = sanitizeDisplay(bad);
    assert.ok(['high', 'low'].includes(d.quality) && typeof d.autoReplay === 'boolean' && typeof d.autoLowDone === 'boolean', JSON.stringify(bad));
  }
  assert.deepEqual(sanitizeDisplay({ quality: 'low', autoReplay: false, autoLowDone: true, extra: 1 }), { quality: 'low', autoReplay: false, autoLowDone: true });
  const s = memoryStorage();
  assert.deepEqual(loadDisplay(s), defaultDisplay());
  assert.ok(saveDisplay(s, { quality: 'low', autoReplay: false }));
  assert.deepEqual(loadDisplay(s), { quality: 'low', autoReplay: false, autoLowDone: false });
  s.setItem(DISPLAY_KEY, '{nope');
  assert.deepEqual(loadDisplay(s), defaultDisplay());
  assert.equal(s.getItem(SETTINGS_KEY), null, 'nothing written to the settings key');
  assert.deepEqual(Object.keys(defaultSettings()), ['sound', 'volume', 'shape', 'seenUnlocks', 'tutorialDone', 'outfit', 'seenOutfits']);
});

test('the switch to Low trips after 3 s of slow frames on High, not on a single hitch or at 60 fps', () => {
  const run = frames => { let st = null; for (const dt of frames) st = slowWatch(st, dt); return st.trip; };
  assert.equal(SLOW_FOR, 3);
  assert.equal(SLOW_GRACE, 1);
  assert.equal(run(Array(600).fill(1 / 60)), false, '60 fps for 10 s');
  assert.equal(run(Array(300).fill(1 / 30)).valueOf(), true, '30 fps for 10 s');
  assert.equal(run(Array(100).fill(0.025)), false, '25 ms frames for 2.5 s');
  assert.equal(run(Array(180).fill(0.025)), true, '25 ms frames for 4.5 s (after the 1 s grace)');
  assert.equal(run(Array(150).fill(0.025)), false, '25 ms frames for 3.75 s: 1 s of it is the grace');
  assert.equal(run([...Array(5).fill(0.2), ...Array(100).fill(0.025)]), false, 'a slow level start (1 s, caches) is not counted');
  assert.equal(run([...Array(5).fill(0.2), ...Array(140).fill(0.025)]), true, 'but slowness that goes on is');
  assert.equal(run([...Array(60).fill(1 / 60), 0.25, ...Array(240).fill(1 / 60)]), false, 'one long hitch');
  assert.equal(run(Array(600).fill(0.019)), false, '19 ms frames');
});

test('effects: particles are capped, the shake is capped and off with reduced motion', () => {
  const fx = new Effects();
  for (let i = 0; i < 40; i++) { fx.dust(0, 0, 12, '#fff'); fx.burst(0, 1, true); }
  assert.equal(fx.parts.length, MAX_PARTICLES.high);
  fx.quality = 'low'; fx.reset();
  for (let i = 0; i < 40; i++) fx.dust(0, 0, 12, '#fff');
  assert.equal(fx.parts.length, MAX_PARTICLES.low);
  fx.shake(5);
  assert.equal(fx.shakeA, SHAKE_MAX);
  const o = fx.offset;
  assert.ok(Math.hypot(o.x, o.y) <= SHAKE_MAX * Math.SQRT2 + 1e-9);
  for (let i = 0; i < 120; i++) fx.update(1 / 60);
  assert.equal(fx.parts.length, 0, 'everything fades');
  assert.ok(fx.shakeA < 1e-3);
  const calm = new Effects();
  calm.reduced = true;
  calm.shake(0.1);
  assert.equal(calm.shakeA, 0);
  assert.deepEqual(calm.offset, { x: 0, y: 0 });
});
