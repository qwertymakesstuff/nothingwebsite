// Stick the Landing, Phase 6: bonuses, practice, tutorial, outfits, stats and the portrait camera.
// DOM-free: the game rules, the pure helpers and the generated window data. A separate file so no
// test file runs much over 90 s.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dir = new URL('../../stick-the-landing/js/', import.meta.url);
const load = f => import(new URL(f, dir));
const { Game, RETRY_DELAY } = await load('game.js');
const { LEVELS, starsFor, allowedShapes } = await load('levels.js');
const { CAMPAIGN } = await load('worlds.js');
const { streakPercent, streakBonus, livesBonus, LIVES_BONUS, landingPoints } = await load('scoring.js');
const { SHAPES, SHAPE_ORDER, RESULT_TIME, LIMP_TIME } = await load('tuning.js');
const { memoryStorage, loadProgress, recordResult, totalStars } = await load('save.js');
const { SAVE_KEY, SETTINGS_KEY, STATS_KEY, STORAGE_PREFIX, LIVES, TICK, VIEW_W, VIEW_H } = await load('config.js');
const { sanitizeSettings, saveSettings, loadSettings, defaultSettings } = await load('settings.js');
const { FixedClock, SLOW_MOTION, practiceFeedback, holdVerdict } = await load('practice.js');
const { WINDOWS, WINDOWS_SOURCE, WINDOWS_WAIT, WINDOWS_WAITS } = await load('windows.js');
const { Tutorial, explainResult, TUTORIAL_TEXT, LET_GO_AT } = await load('tutorial.js');
const { OUTFITS, OUTFIT_IDS, DEFAULT_OUTFIT, activeOutfit, outfitUnlocked, newOutfitUnlocks, outfitById } = await load('outfits.js');
const { emptyStats, sanitizeStats, loadStats, saveStats, countEvent, addTime, resetStats } = await load('stats.js');
const { portraitFrame, objectiveBox, portraitCameraY, PORTRAIT_MIN_W, FRAME_MARGIN } = await load('framing.js');
const solve = await import(new URL('../../stick-the-landing/tools/solve.mjs', import.meta.url));

const yard = LEVELS[0];
const mid = ([a, b]) => Math.floor((a + b) / 2);
const perfectHold = (level, i, shape = 'tuck') => mid(WINDOWS[level.id][i][shape].perfect[0]);
// a hold that lands Good (not Perfect) pressing at WINDOWS_WAIT, found with the solver
const goodHold = (level, i, shape = 'tuck') => {
  const e = WINDOWS[level.id][i][shape];
  for (let h = e.canLand[0][0]; h <= e.canLand[0][1]; h++) if (solve.attemptObjective(level, i, h, { wait: WINDOWS_WAIT, shape }).grade === 'good') return h;
  throw new Error('no Good hold');
};
// One attempt on a running game: stand `wait` ticks, hold `hold` ticks, then run until the game
// has moved on (next objective, level over) or `ticks` run out. Returns the events.
function play(g, hold, { wait = WINDOWS_WAIT, ticks = 700, until } = {}) {
  const events = [], start = { index: g.index, phase: g.phase };
  for (let t = 0; t < ticks; t++) {
    g.step({ held: t >= wait && t < wait + hold });
    events.push(...g.drainEvents());
    if (until ? until(events) : (g.index !== start.index || g.phase !== start.phase || events.some(e => e.type === 'lifeLost' || e.type === 'attemptOver'))) break;
  }
  return events;
}
const finish = (g, n = 120) => { const ev = []; for (let i = 0; i < n; i++) { g.step({}); ev.push(...g.drainEvents()); } return ev; };

// ── 1. Bonuses ───────────────────────────────────────────────────────────────
test('streak: +10 % per Perfect in a row from the 2nd, capped at +50 %; lives: 250 each', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 20].map(streakPercent), [0, 0, 10, 20, 30, 40, 50, 50, 50]);
  assert.equal(streakBonus(2000, 1), 0);
  assert.equal(streakBonus(2000, 2), 200);
  assert.equal(streakBonus(1999, 3), 400);       // rounded
  assert.equal(streakBonus(3000, 9), 1500);
  assert.equal(LIVES_BONUS, 250);
  assert.deepEqual([0, 1, 5, -2].map(livesBonus), [0, 250, 1250, 0]);
});

test('a level of Perfects: the streak grows, the result splits into base, streak and lives bonus', () => {
  const g = new Game({ level: yard });
  const completes = [], all = [];
  for (let i = 0; i < 3; i++) {
    const ev = play(g, perfectHold(yard, i));
    all.push(...ev);
    const c = ev.find(e => e.type === 'complete');
    assert.equal(c?.grade, 'perfect', `objective ${i + 1}`);
    completes.push(c);
    if (i < 2) assert.equal(g.index, i + 1);
  }
  const done = all.concat(finish(g)).find(e => e.type === 'levelComplete');
  assert.deepEqual(completes.map(c => [c.streak, c.pct]), [[1, 0], [2, 10], [3, 20]]);
  for (const c of completes) {
    assert.equal(c.points, landingPoints(c.rotation, 'perfect', 1), 'points stay the base landing points');
    assert.equal(c.bonus, streakBonus(c.points, c.streak));
    assert.equal(c.total, c.points + c.bonus);
  }
  const base = completes.reduce((s, c) => s + c.points, 0), streak = completes.reduce((s, c) => s + c.bonus, 0);
  assert.equal(g.phase, 'complete');
  assert.equal(g.baseScore, base);
  assert.equal(g.bonus.streak, streak);
  assert.equal(g.bonus.lives, LIVES * 250);
  assert.equal(g.score, base + streak + LIVES * 250);
  assert.ok(done, 'levelComplete');
  assert.deepEqual([done.score, done.base, done.streakBonus, done.livesBonus], [g.score, base, streak, LIVES * 250]);
  assert.deepEqual(g.results.map(r => r.streak), [1, 2, 3]);
});

test('any landing that is not Perfect, and any fail, resets the streak', () => {
  const g = new Game({ level: yard });
  play(g, perfectHold(yard, 0));
  assert.equal(g.streak, 1);
  const good = play(g, goodHold(yard, 1)).find(e => e.type === 'complete');
  assert.notEqual(good.grade, 'perfect');
  assert.equal(good.streak, 0);
  assert.equal(good.bonus, 0);
  assert.equal(g.streak, 0);
  const p = play(g, perfectHold(yard, 2), { until: ev => ev.some(e => e.type === 'complete') }).find(e => e.type === 'complete');
  assert.deepEqual([p.streak, p.pct], [1, 0], 'a new run starts at 1');
  // a fail ends a streak (and costs a life in the campaign)
  const h = new Game({ level: yard });
  play(h, perfectHold(yard, 0));
  play(h, 200);                                   // holding on: over-rotates
  assert.equal(h.streak, 0);
  assert.equal(h.lives, LIVES - 1);
  // so does a miss outside the zone
  const m = new Game({ level: yard });
  play(m, perfectHold(yard, 0));
  m.streak = 3;
  m.handle({ type: 'landed', feet: [{ x: -50, y: 0 }, { x: -50, y: 0 }], rotation: 360, grade: 'perfect' });
  assert.equal(m.streak, 0);
});

test('stars are judged on the base score; the best stores the total; old base-only bests stand', () => {
  const s = memoryStorage(), p = loadProgress(s);
  const [two, three] = yard.stars;
  // a total over three stars from a base just under two: one star, the total is the best
  let r = recordResult(s, p, yard, three + 100, two - 1);
  assert.equal(r.earned, 1);
  assert.equal(r.best, three + 100);
  assert.deepEqual(p.levels.yard, { best: three + 100, stars: 1 });
  r = recordResult(s, p, yard, two + 500, two);    // base at two stars: stars go up, best does not
  assert.deepEqual([r.earned, r.stars, r.best, r.newBest], [2, 2, three + 100, false]);
  // without a base (as before Phase 6) the score is the base
  r = recordResult(s, p, yard, three);
  assert.equal(r.earned, 3);
  // the save is still v2 with { best, stars } only
  const saved = JSON.parse(s.getItem(SAVE_KEY));
  assert.equal(saved.version, 2);
  assert.deepEqual(Object.keys(saved.levels.yard).sort(), ['best', 'stars']);
  // the star thresholds and starsFor are unchanged by the bonuses
  assert.equal(starsFor(yard, two - 1), 1);
  assert.equal(starsFor(yard, three), 3);
});

// ── 2. Practice ──────────────────────────────────────────────────────────────
test('practice: any objective, no lives, no score, no level end; R or a press retries', () => {
  const lv = LEVELS[3];
  const g = new Game({ level: lv, mode: 'practice', objective: 4 });
  assert.equal(g.index, 4);
  assert.equal(g.usesLives, false);
  const all = [];
  // a fail: no life lost, the game waits on the result
  let ev = play(g, 200);
  all.push(...ev);
  const over = ev.find(e => e.type === 'attemptOver');
  assert.equal(over.outcome, 'fail');
  ev = finish(g, Math.ceil((LIMP_TIME + 1) / TICK));
  all.push(...ev);
  assert.equal(g.lives, LIVES);
  assert.ok(g.retryReady && g.outcome, 'waiting for a retry, not respawned');
  // a press retries: the same objective, at its spawn; the press does not start a flip
  g.step({ held: true });
  assert.equal(g.outcome, null);
  assert.equal(g.player.state, 'stand');
  assert.equal(g.index, 4);
  g.step({ held: false });
  // a landing: still no score, no results, no level end; R retries too
  ev = play(g, perfectHold(lv, 4));
  all.push(...ev, ...finish(g, 200));
  assert.equal(ev.find(e => e.type === 'attemptOver').outcome, 'complete');
  assert.equal(g.index, 4);
  assert.deepEqual([g.score, g.baseScore, g.results.length, g.phase], [0, 0, 0, 'play']);
  g.restartObjective();
  assert.equal(g.outcome, null);
  assert.ok(!all.some(e => ['lifeLost', 'levelComplete', 'levelFailed'].includes(e.type)));
  assert.ok(RETRY_DELAY > 0 && RETRY_DELAY < 1);
});

test('practice and the tutorial never write progress: only a campaign levelComplete does (main.js)', () => {
  const src = readFileSync(new URL('main.js', dir), 'utf8');
  const calls = src.split('\n').filter(l => l.includes('recordResult('));
  assert.equal(calls.length, 1, 'one recordResult call');
  const at = src.indexOf('recordResult(storage');
  const guard = src.lastIndexOf("else if (e.type === 'levelComplete' && game.mode === 'campaign')", at);
  assert.ok(guard > 0 && at - guard < 400, 'the call sits under the campaign-only levelComplete branch');
  assert.ok(!/SAVE_KEY/.test(src), 'main.js never writes the progress key itself');
  // and the game itself never emits levelComplete outside the campaign
  for (const mode of ['practice', 'tutorial']) {
    const g = new Game({ level: yard, mode, objective: 2 });
    const ev = play(g, perfectHold(yard, 2)).concat(finish(g, 200));
    assert.ok(!ev.some(e => e.type === 'levelComplete'), mode);
  }
});

test('slow motion maps real time to ticks only: the same presses give identical ticks', () => {
  // the clock: at 0.5x, twice the real time makes the same number of ticks
  const a = new FixedClock(), b = new FixedClock();
  let na = 0, nb = 0;
  for (let i = 0; i < 600; i++) na += a.advance(1 / 60);
  for (let i = 0; i < 1200; i++) nb += b.advance(1 / 60, SLOW_MOTION);
  assert.equal(SLOW_MOTION, 0.5);
  assert.ok(Math.abs(na - nb) <= 1 && na >= 599, `${na} ${nb}`);
  // a whole attempt driven through the clock at 1x and at 0.5x (uneven frames), with the button
  // pressed on the same ticks: every event and the final bodies are identical
  const run = (rate, frames) => {
    const g = new Game({ level: CAMPAIGN[7], objective: 3 }), clock = new FixedClock(), log = [];
    let f = 0;
    while (g.tick < 420) {
      const n = clock.advance(frames[f++ % frames.length], rate);
      for (let i = 0; i < n; i++) { g.step({ held: g.tick >= 30 && g.tick < 30 + 104 }); log.push(...g.drainEvents()); }
    }
    while (g.tick < 440) { g.step({}); log.push(...g.drainEvents()); }
    const bodies = [];
    for (let bd = g.world.getBodyList(); bd; bd = bd.getNext()) { const p = bd.getPosition(); bodies.push([p.x, p.y, bd.getAngle()]); }
    return { log: JSON.stringify(log), bodies, tick: g.tick };
  };
  const full = run(1, [1 / 60, 1 / 60, 1 / 50, 1 / 75]);
  const half = run(SLOW_MOTION, [1 / 60, 1 / 144, 1 / 30, 1 / 90]);
  assert.equal(half.tick, full.tick);
  assert.equal(half.log, full.log);
  assert.deepEqual(half.bodies, full.bodies);
  assert.ok(full.log.includes('"complete"') || full.log.includes('"fail"'));
});

test('the game counts a hold the way the solver does (crouch included, from the press)', () => {
  for (const [lv, i, shape, h] of [[yard, 0, 'tuck', 64], [LEVELS[4], 3, 'pike', 120], [CAMPAIGN[8], 0, 'pike', 60]]) {
    const a = solve.attemptObjective(lv, i, h, { wait: WINDOWS_WAIT, shape });
    const g = new Game({ level: lv, shape, mode: 'practice', objective: i });
    const over = play(g, h).find(e => e.type === 'attemptOver');
    assert.equal(over.hold, h, `${lv.id} ${i + 1}`);
    assert.equal(over.pressAt, WINDOWS_WAIT);
    assert.equal(over.outcome, a.outcome);
    assert.equal(over.grade ?? null, a.grade);
  }
});

test('practice feedback reads the window data', () => {
  const e = { perfect: [[64, 67]], lands: [[60, 69]], canPerfect: [[62, 68]], canLand: [[57, 71]] };
  assert.equal(practiceFeedback(e, 63), 'Released at hold 63 · Perfect is 64–67 · Lands 60–69');
  assert.equal(practiceFeedback({ perfect: [[105, 106], [171, 172]], lands: [[103, 108], [165, 173]], canPerfect: [[102, 108]], canLand: [[100, 175]] }, 90),
    'Released at hold 90 · Perfect is 105–106 or 171–172 · Lands 103–108 or 165–173');
  assert.equal(practiceFeedback({ perfect: [], lands: [[74, 80]], canPerfect: [[77, 77]], canLand: [[73, 81]] }, 70), 'Released at hold 70 · Perfect is sometimes 77 · Lands 74–80');
  assert.equal(practiceFeedback({ perfect: [], lands: [], canPerfect: [], canLand: [[74, 76]] }, 70), 'Released at hold 70 · No Perfect hold · Lands sometimes 74–76');
  assert.equal(practiceFeedback(null, 70), null);
  assert.deepEqual([50, 58, 61, 63, 65, 68, 70, 80].map(h => holdVerdict(e, h)), ['early', 'lands', 'lands', 'maybe', 'perfect', 'maybe', 'lands', 'late']);
  assert.equal(holdVerdict({ perfect: [], lands: [], canPerfect: [], canLand: [[1, 5], [9, 12]] }, 7), 'between');
});

test('the generated window data is current: source hash, coverage and re-solved samples', async () => {
  assert.equal(WINDOWS_SOURCE, await solve.sourceHash(), 'the simulation changed: run `node stick-the-landing/tools/solve.mjs --windows`');
  assert.equal(WINDOWS_WAIT, solve.WINDOWS_WAIT);
  // every objective of every level: null for a moving zone, else every allowed shape
  assert.deepEqual(Object.keys(WINDOWS), CAMPAIGN.map(l => l.id));
  let entries = 0;
  const noLanding = [];
  for (const l of CAMPAIGN) {
    assert.equal(WINDOWS[l.id].length, l.objectives.length, l.id);
    l.objectives.forEach((o, i) => {
      const w = WINDOWS[l.id][i];
      if (o.finish.on) { assert.equal(w, null, `${l.id} ${i + 1}`); return; }
      assert.deepEqual(Object.keys(w), allowedShapes(o, SHAPE_ORDER), `${l.id} ${i + 1}`);
      for (const [shape, e] of Object.entries(w)) {
        entries++;
        const within = (inner, outer) => inner.every(([a, b]) => outer.some(([c, d]) => a >= c && b <= d));
        assert.ok(within(e.perfect, e.lands) && within(e.perfect, e.canPerfect) && within(e.lands, e.canLand) && within(e.canPerfect, e.canLand), `${l.id} ${i + 1} ${shape}: nested runs`);
        if (!e.canLand.length) noLanding.push(`${l.id} ${i + 1} ${shape}`);
      }
    });
  }
  assert.ok(entries >= 90, `${entries} entries`);
  // shapes with no landing hold at all (known since Phase 4: the layout cannot make these)
  assert.deepEqual(noLanding, NO_LANDING);
  assert.deepEqual(WINDOWS_WAITS, solve.WINDOWS_WAITS);
  // re-solve samples across both worlds and all three shapes: exactly the file's data
  for (const [id, i, shape] of [['yard', 0, 'tuck'], ['bigtop', 0, 'pike'], ['night', 3, 'layout']]) {
    const l = CAMPAIGN.find(x => x.id === id);
    assert.deepEqual(solve.windowEntry(l, i, shape), WINDOWS[id][i][shape], `${id} ${i + 1} ${shape}`);
  }
  // the reference press (0.5 s) gives the pinned Phase 4 yard tuck window: 57-69, Perfect 62-67
  const y = WINDOWS.yard[0].tuck;
  assert.ok(y.canLand.some(([a, b]) => a <= 57 && b >= 69) && y.canPerfect.some(([a, b]) => a <= 62 && b >= 67));
});

// objective / shape pairs with no landing hold at any press time: the layout's known gaps (step-ups,
// the scaffold, doubles, big bounces) and the pike's flat-ground double (Phase 4); see HANDOFF
const NO_LANDING = ['site 4 layout', 'harbour 5 layout', 'night 4 layout', 'night 5 layout', 'night 7 pike', 'night 7 layout',
  'park 1 layout', 'park 3 layout', 'park 4 layout', 'moon 3 layout', 'moon 4 layout', 'summit 1 layout'];

// ── 3. Tutorial ──────────────────────────────────────────────────────────────
test('tutorial steps follow the player: press, hold, let go, land; results are explained', () => {
  const t = new Tutorial();
  assert.equal(t.prompt.step, 'press');
  assert.equal(t.prompt.text, TUTORIAL_TEXT.press);
  t.update({ state: 'stand', held: false, rotation: 0 });
  assert.equal(t.step, 'press');
  t.event({ type: 'crouch' });
  assert.equal(t.step, 'hold');
  t.update({ state: 'air', held: true, rotation: 90 });
  assert.equal(t.step, 'hold');
  t.update({ state: 'air', held: true, rotation: LET_GO_AT });
  assert.equal(t.step, 'release');
  t.update({ state: 'air', held: false, rotation: 250 });
  assert.equal(t.step, 'land');
  // a fail: explained until the next press, then the prompts start over
  t.event({ type: 'attemptOver', outcome: 'fail', reason: 'under', rotation: 180 });
  assert.equal(t.prompt.result, 'Too early: let go later');
  t.update({ state: 'stand', held: false, rotation: 0 });
  assert.equal(t.prompt.result, 'Too early: let go later', 'the explanation stays while standing');
  t.event({ type: 'crouch' });
  assert.equal(t.prompt.result, null);
  assert.equal(t.attempts, 2);
  t.event({ type: 'attemptOver', outcome: 'complete', grade: 'good', rotation: 300 });
  assert.ok(t.done);
  assert.equal(t.step, 'done');
  // every result has a line
  assert.equal(explainResult({ outcome: 'fail', reason: 'over' }), 'Too late: let go earlier');
  assert.match(explainResult({ outcome: 'outside' }), /Missed the zone/);
  assert.match(explainResult({ outcome: 'fail', reason: 'crash', rotation: 100 }), /too early/);
  assert.match(explainResult({ outcome: 'fail', reason: 'crash', rotation: 400 }), /too late/);
  assert.match(explainResult({ outcome: 'fail', reason: 'fell' }), /balance/);
  assert.equal(explainResult(null), null);
});

test('tutorial game: The Yard objective 1, no lives lost, done after one landing in the zone', () => {
  const g = new Game({ level: yard, mode: 'tutorial' }), t = new Tutorial();
  const feed = ev => { for (const e of ev) t.event(e); };
  // too early: a fail, explained, no life lost, back at the spawn by itself
  let ev = play(g, 40, { until: e => e.some(x => x.type === 'attemptOver') });
  feed(ev);
  assert.match(t.prompt.result, /early/, 'a hold of 40 is too early');
  ev = finish(g, Math.ceil((LIMP_TIME + 0.5) / TICK));
  feed(ev);
  assert.equal(g.lives, LIVES);
  assert.equal(g.player.state, 'stand');
  assert.equal(g.index, 0);
  // a Perfect: the tutorial ends, nothing else is played
  ev = play(g, perfectHold(yard, 0), { until: e => e.some(x => x.type === 'tutorialDone') });
  feed(ev);
  assert.ok(ev.some(e => e.type === 'tutorialDone'));
  assert.ok(t.done);
  assert.equal(g.phase, 'complete');
  assert.equal(g.index, 0);
  assert.ok(!ev.some(e => e.type === 'levelComplete' || e.type === 'lifeLost'));
});

test('tutorialDone lives in the settings, sanitized', () => {
  assert.equal(defaultSettings().tutorialDone, false);
  assert.equal(sanitizeSettings({ tutorialDone: true }).tutorialDone, true);
  for (const bad of ['yes', 1, null, {}]) assert.equal(sanitizeSettings({ tutorialDone: bad }).tutorialDone, false, String(bad));
  const s = memoryStorage();
  saveSettings(s, { ...defaultSettings(), tutorialDone: true });
  assert.equal(loadSettings(s).tutorialDone, true);
  assert.equal(s.getItem(SAVE_KEY), null, 'no progress written');
});

// ── 4. Outfits ───────────────────────────────────────────────────────────────
test('eight outfits unlock at 0, 0, 5, 10, 15, 20, 25 and 30 stars; the last is gold', () => {
  assert.equal(OUTFITS.length, 8);
  assert.deepEqual(OUTFITS.map(o => o.unlock), [0, 0, 5, 10, 15, 20, 25, 30]);
  assert.equal(new Set(OUTFIT_IDS).size, 8);
  assert.equal(DEFAULT_OUTFIT, OUTFITS[0].id);
  assert.equal(OUTFITS[7].finish, 'gold');
  // colours only: every other field is a #rrggbb colour
  for (const o of OUTFITS) {
    for (const [k, v] of Object.entries(o)) {
      if (['id', 'name', 'unlock', 'finish'].includes(k)) continue;
      assert.match(v, /^#[0-9a-f]{6}$/, `${o.id}.${k}`);
    }
    assert.deepEqual(Object.keys(o).filter(k => !['id', 'name', 'unlock', 'finish'].includes(k)).sort(), ['hair', 'hoodie', 'hoodieDark', 'pants', 'pantsDark', 'shoe', 'shoeDark']);
  }
  // the classic outfit is the Phase 1-5 player
  assert.deepEqual([OUTFITS[0].hoodie, OUTFITS[0].pants, OUTFITS[0].shoe], ['#ff6b4a', '#2b3a67', '#f4f4f4']);
  const open = stars => OUTFIT_IDS.filter(id => outfitUnlocked(id, stars)).length;
  assert.deepEqual([0, 4, 5, 9, 10, 15, 20, 25, 29, 30].map(open), [2, 2, 3, 3, 4, 5, 6, 7, 7, 8]);
  assert.equal(totalStars({ levels: {} }), 0);
});

test('the outfit setting is sanitized and falls back to the default when unknown or locked', () => {
  assert.equal(sanitizeSettings({ outfit: 'gold' }).outfit, 'gold');
  for (const bad of ['nope', '__proto__', 'Gold', 3, null]) assert.equal(sanitizeSettings({ outfit: bad }).outfit, 'classic', String(bad));
  assert.deepEqual(sanitizeSettings({ seenOutfits: ['gold', 'x', 'lime', 'lime'] }).seenOutfits, ['lime', 'gold']);
  assert.deepEqual(sanitizeSettings({ seenOutfits: 'gold' }).seenOutfits, []);
  assert.equal(activeOutfit('gold', 29), 'classic');
  assert.equal(activeOutfit('gold', 30), 'gold');
  assert.equal(activeOutfit('teal', 0), 'teal');
  assert.equal(activeOutfit('nope', 30), 'classic');
  assert.equal(outfitById('nope').id, 'classic');
  // the one-time notice: crossed thresholds not yet seen (the free ones never)
  assert.deepEqual(newOutfitUnlocks(4, 10, []), ['lime', 'berry']);
  assert.deepEqual(newOutfitUnlocks(4, 10, ['lime']), ['berry']);
  assert.deepEqual(newOutfitUnlocks(0, 3, []), []);
  assert.deepEqual(newOutfitUnlocks(29, 30, []), ['gold']);
  // persists across a reload, in the settings key only
  const s = memoryStorage();
  saveSettings(s, { ...defaultSettings(), outfit: 'violet', seenOutfits: ['lime'] });
  assert.deepEqual([loadSettings(s).outfit, loadSettings(s).seenOutfits], ['violet', ['lime']]);
  assert.equal(s.getItem(SAVE_KEY), null);
});

test('outfits change colours only: render.js takes the palette from outfits.js, nothing else', () => {
  const src = readFileSync(new URL('render.js', dir), 'utf8');
  const at = src.indexOf('setOutfit(outfit) {'), fn = src.slice(at, src.indexOf('\n  }\n', at));
  assert.ok(at > 0 && fn.length > 50);
  assert.match(fn, /COLORS = \{ \.\.\.SKIN, \.\.\.outfit \}/);
  assert.doesNotMatch(fn, /pose|body|physics|scale/i);
});

// ── 5. Stats ─────────────────────────────────────────────────────────────────
test('stats count flips, landings by grade, misses, wipeouts, pits, best rotation, streaks, levels and time', () => {
  const st = emptyStats();
  const g = new Game({ level: yard });
  for (let i = 0; i < 3; i++) for (const e of play(g, perfectHold(yard, i))) countEvent(st, 'campaign', e);
  for (const e of finish(g)) countEvent(st, 'campaign', e);
  const c = st.campaign;
  assert.equal(c.flips, 3);
  assert.deepEqual(c.landings, { perfect: 3, good: 0, sloppy: 0 });
  assert.equal(c.bestStreak, 3);
  assert.equal(c.levels, 1);
  assert.ok(c.bestRotation > 250 && c.bestRotation < 400, String(c.bestRotation));
  // fails and misses, into the practice section only
  const p = new Game({ level: CAMPAIGN[1], mode: 'practice', objective: 0 });
  for (const e of play(p, 300)) countEvent(st, 'practice', e);
  for (const e of [{ type: 'fail', reason: 'pit' }, { type: 'outside' }, { type: 'short' }, { type: 'levelComplete' }, { type: 'complete', grade: 'good', rotation: 1100, streak: 0 }]) countEvent(st, 'practice', e);
  assert.deepEqual([st.practice.flips, st.practice.wipeouts, st.practice.pits, st.practice.missed, st.practice.levels, st.practice.landings.good, st.practice.bestRotation], [1, 1, 1, 2, 0, 1, 1100]);
  assert.equal(st.campaign.wipeouts, 0, 'sections are separate');
  addTime(st, 'campaign', 2.5); addTime(st, 'campaign', -4); addTime(st, 'campaign', NaN);
  assert.equal(st.campaign.time, 2.5);
});

test('stats: own key, sanitized, survive a reload, reset only after confirming, never touch progress or settings', () => {
  assert.equal(STATS_KEY, STORAGE_PREFIX + 'stats');
  assert.ok(![SAVE_KEY, SETTINGS_KEY].includes(STATS_KEY));
  const s = memoryStorage();
  s.setItem(SAVE_KEY, JSON.stringify({ version: 2, levels: { yard: { best: 5000, stars: 2 } } }));
  saveSettings(s, { ...defaultSettings(), outfit: 'teal', tutorialDone: true });
  const progress = s.getItem(SAVE_KEY), settings = s.getItem(SETTINGS_KEY);
  const st = emptyStats();
  countEvent(st, 'campaign', { type: 'takeoff' });
  countEvent(st, 'campaign', { type: 'complete', grade: 'perfect', rotation: 333.33, streak: 4 });
  addTime(st, 'practice', 61);
  assert.ok(saveStats(s, st));
  const back = loadStats(s);
  assert.deepEqual(back, sanitizeStats(st));
  assert.deepEqual([back.campaign.flips, back.campaign.bestStreak, back.campaign.bestRotation, back.practice.time], [1, 4, 333.3, 61]);
  // corrupt or foreign values load as zeros
  for (const raw of ['{nope', '[]', '"x"', 'null', JSON.stringify({ version: 9, campaign: { flips: 5 } })]) { s.setItem(STATS_KEY, raw); assert.deepEqual(loadStats(s), emptyStats(), raw); }
  s.setItem(STATS_KEY, JSON.stringify({ version: 1, campaign: { flips: -3, wipeouts: 'many', landings: { perfect: 2.7, good: Infinity }, time: NaN }, practice: [] }));
  const odd = loadStats(s);
  assert.deepEqual([odd.campaign.flips, odd.campaign.wipeouts, odd.campaign.landings.perfect, odd.campaign.landings.good, odd.campaign.time], [0, 0, 2, 0, 0]);
  assert.deepEqual(odd.practice, emptyStats().practice);
  // reset (main.js calls it only from the confirmation's "Yes"): zeros under the stats key only
  saveStats(s, st);
  assert.deepEqual(resetStats(s), emptyStats());
  assert.deepEqual(loadStats(s), emptyStats());
  assert.equal(s.getItem(SAVE_KEY), progress);
  assert.equal(s.getItem(SETTINGS_KEY), settings);
  const main = readFileSync(new URL('main.js', dir), 'utf8');
  assert.deepEqual(main.split('\n').filter(l => l.includes('resetStats(')).map(l => l.trim().slice(0, 15)), ["'btn-stats-yes'"], 'reset only from the confirmation');
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.deepEqual(loadStats(broken), emptyStats());
  assert.equal(saveStats(broken, st), false);
});

// ── 6. Portrait camera ──────────────────────────────────────────────────────
test('portrait: every objective frames its spawn and zone (moving zones over their whole path)', () => {
  // usable areas below the HUD band: iPhone 390 x 844 (HUD about 130 px), 360 x 640, 430 x 932, a tall 9:21
  const aspects = [390 / (844 - 130), 360 / (640 - 120), 430 / (932 - 130), 9 / 21];
  let objectives = 0;
  const widened = new Set();
  // Worlds 1-2 (World 3's interiors: stick-the-landing-world3.test.mjs)
  for (const l of CAMPAIGN.slice(0, 10)) l.objectives.forEach((o, i) => {
    objectives++;
    for (const aspect of aspects) {
      const f = portraitFrame(l, o, aspect);
      assert.ok(f.fits, `${l.id} ${i + 1} at ${aspect.toFixed(2)}`);
      assert.ok(f.w >= PORTRAIT_MIN_W && Math.abs(f.w / f.h - aspect) < 1e-9);
      const b = f.box, m = FRAME_MARGIN;
      assert.ok(b.minX - m >= f.cx - f.w / 2 - 1e-6 && b.maxX + m <= f.cx + f.w / 2 + 1e-6);
      assert.ok(b.minY - m >= f.cy - f.h / 2 - 1e-6 && b.maxY + m <= f.cy + f.h / 2 + 1e-6);
      // inside the level's walls
      assert.ok(f.cx - f.w / 2 >= l.bounds.minX - 1e-6 && f.cx + f.w / 2 <= l.bounds.maxX + 1e-6, `${l.id} ${i + 1} walls`);
      if (f.widened) widened.add(`${l.id} ${i + 1}`);
    }
  });
  assert.equal(objectives, 46);
  // widened (the zone is more than ~5.8 m from the spawn, or rides a long path): recorded in HANDOFF
  assert.deepEqual([...widened].sort(), ['moon 4', 'night 1', 'night 6', 'quarry 1', 'quarry 3', 'summit 1', 'summit 2']);
});

test('portrait: a moving zone counts its whole path; the camera rises for a high flight and drops into a pit', () => {
  const quarry = CAMPAIGN.find(l => l.id === 'quarry');
  for (const [i, o] of quarry.objectives.entries()) {
    const p = quarry.platforms.find(q => q.id === o.finish.on), b = objectiveBox(quarry, o);
    for (const dx of [0, p.to.x - p.x]) assert.ok(o.finish.x + dx >= b.minX - 1e-9 && o.finish.x + o.finish.w + dx <= b.maxX + 1e-9, `${i}`);
    for (const dy of [0, p.to.y - p.y]) assert.ok(o.finish.y + dy >= b.minY - 1e-9, `${i}`);
  }
  const f = portraitFrame(yard, yard.objectives[0], 0.55);
  assert.equal(portraitCameraY(f, yard.objectives[0].spawn.y + 0.99, yard.killY), f.cy, 'standing: the frame as it is');
  assert.ok(portraitCameraY(f, f.cy + f.h / 2, yard.killY) > f.cy, 'a flight above the top raises it');
  const pit = CAMPAIGN.find(l => l.id === 'quarry');
  const fp = portraitFrame(pit, pit.objectives[0], 0.55);
  const low = portraitCameraY(fp, fp.cy - fp.h, pit.killY);
  assert.ok(low < fp.cy && low >= pit.killY + fp.h / 2 - 1.2 - 1e-9, 'a fall follows down to the pit bottom');
});

test('landscape and desktop framing are unchanged: 11.8 m x 6.6375 m', () => {
  assert.equal(VIEW_W, 11.8);
  assert.equal(VIEW_H, 6.6375);
  const src = readFileSync(new URL('render.js', dir), 'utf8');
  assert.match(src, /if \(!this\.portrait\) \{ this\.scale = w \/ VIEW_W; this\.cy = h \/ 2;/);
});
