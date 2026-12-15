// Browser entry point: the fixed-timestep loop, input, screens, level select, saving and sound.
//
// Screens: start -> level select -> play (pause / level failed / level complete on top).
// Esc goes back: from the level select to the start screen, from play to pause, from a result
// screen to the level select. Behind the menus the selected level is drawn, standing still.

import { Game } from './game.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { Input, isUiTarget } from './input.js';
import { CAMPAIGN as LEVELS, WORLDS, worldOf } from './worlds.js';   // every level, World 1 first
import { THEMES } from './themes.js';
import { defaultStorage, loadProgress, recordResult, isUnlocked, lockReason, levelBest, levelStars, totalStars, shapeUnlocked, unlockedShapes, newUnlocks } from './save.js';
import { SHAPE_ORDER, DEFAULT_SHAPE, PLATFORM_MAX_SPEED, RESULT_TIME } from './tuning.js';
import { loadSettings, saveSettings, loadDisplay, saveDisplay, slowWatch } from './settings.js';
import { createAudio } from './audio.js';
import { GAME_NAME } from './config.js';
// Phase 6
import { FixedClock, SLOW_MOTION, practiceFeedback, holdVerdict } from './practice.js';
import { Tutorial } from './tutorial.js';
import { outfitById, activeOutfit, outfitUnlocked, newOutfitUnlocks } from './outfits.js';
import { loadStats, saveStats, countEvent, addTime, resetStats } from './stats.js';
import { WINDOWS } from './windows.js';
import { GRADE_LABEL } from './scoring.js';
import { flipsWord } from './levels.js';
// Phase 7
import { breakFromRecord } from './buildings.js';
import { Recorder, Replay, autoReplayWanted, isSetpiece, REPLAY_LEAD } from './replay.js';

const storage = defaultStorage();
const canvas = document.getElementById('view');
const frameEl = document.getElementById('frame');
const renderer = new Renderer(canvas);
const hud = new Hud();
const input = new Input(window);

document.title = GAME_NAME;
const progress = loadProgress(storage);
const settings = loadSettings(storage);   // sound, volume, shape, seen unlocks: a separate key from progress
const audio = createAudio();
audio.configure(settings);
let levelIdx = 0;
let game = null;
let screen = null;     // 'start' | 'select' | 'play' | 'pause' | 'failed' | 'complete'
let debug = false;
const clock = new FixedClock();   // real time -> 60 Hz ticks (practice's slow motion scales the real time only)
let slow = false;                 // practice: slow motion on
let practiceOn = false;           // the level select's Practice toggle: a level opens its objectives
let tutorial = null;              // the Tutorial while one runs
let tutorialFrom = 'select';      // where the tutorial goes when skipped: 'select' (first Play) or 'start' (How to play)
let stats = loadStats(storage);   // Phase 6: its own key (stats.js)
let statsDirty = false, statsAt = 0;
let last = performance.now();
let fps = 60, fpsAcc = 0, fpsFrames = 0;
// Phase 7: replays and display settings
const display = loadDisplay(storage);     // quality, auto replays (their own key, settings.js)
const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
let reduced = !!motionQuery?.matches;
let recorder = null;                      // every body after every tick (replay.js)
let replay = null;                        // the Replay playing, or null
let replayQueue = null;                   // an automatic replay waiting for its lead-in
let flight = null;                        // the last attempt: { takeoff, touchdown, impact, end } ticks
let frameWatch = null;                    // the automatic switch to Low (settings.js slowWatch)
renderer.setQuality(display.quality);
renderer.setReduced(reduced);
motionQuery?.addEventListener?.('change', e => { reduced = e.matches; renderer.setReduced(reduced); });

// mode / objective: practice and the tutorial (Phase 6); the campaign plays from objective 1
function useLevel(i, { mode = 'campaign', objective = 0 } = {}) {
  endReplay();
  levelIdx = i;
  game = new Game({ level: LEVELS[i], shape: playShape(), mode, objective });
  recorder = new Recorder(game);
  frameWatch = null;                 // the auto-Low watch starts again (with its grace period)
  renderer.recorder = recorder;
  replayQueue = null;
  flight = null;
  frameEl.style.background = (THEMES[LEVELS[i].theme] || THEMES.yard).sky[0];
  renderer.snapCamera();
  clock.reset();
  hud.feedback(null);
  hud.coach(null);
  hud.clearPopup();
}

// stats are written every few seconds of play and whenever a screen changes
function flushStats() {
  if (!statsDirty) return;
  saveStats(storage, stats);
  statsDirty = false;
}
const statSection = () => (game.mode === 'campaign' ? 'campaign' : 'practice');

function show(name, info) {
  flushStats();
  if (name !== 'play' && name !== 'pause') endReplay();
  if (name === 'play' && screen !== 'play') frameWatch = null;   // a fresh auto-Low watch after any menu
  screen = name;
  if (name !== 'play' && name !== 'pause') { hud.coach(null); hud.feedback(null); }
  input.setEnabled(name === 'play');
  audio.setPaused(name !== 'play');          // the world is silent behind every menu
  hud.showScreen(name === 'play' ? null : name, game, info);
  if (name === 'play' && document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

const firstOpenUnfinished = () => {
  for (let i = 0; i < LEVELS.length; i++) if (isUnlocked(progress, i) && !levelStars(progress, LEVELS[i].id)) return i;
  return Math.min(levelIdx, LEVELS.length - 1);
};
// The level select shows one world at a time (tabs), with per-world and total stars.
let shownWorld = 1;
const levelInfo = focus => ({
  focus,
  world: shownWorld,
  total: totalStars(progress),
  maxTotal: LEVELS.length * 3,
  worlds: WORLDS.map(w => {
    const first = LEVELS.indexOf(w.levels[0]);
    return {
      id: w.id, name: w.name, max: w.levels.length * 3, need: w.stars, firstLevel: first,
      stars: w.levels.reduce((n, l) => n + levelStars(progress, l.id), 0),
      lock: first >= 0 ? lockReason(progress, first) : { level: 0 },
    };
  }),
  levels: LEVELS.map((l, i) => ({ index: i, world: worldOf(l).id, name: l.name, unlocked: isUnlocked(progress, i), lock: lockReason(progress, i), best: levelBest(progress, l.id), stars: levelStars(progress, l.id) })),
});
function showWorld(id, focusTab = false) {
  if (!WORLDS.some(w => w.id === id) || screen !== 'select') return;
  shownWorld = id;
  const open = LEVELS.map((l, i) => i).filter(i => worldOf(LEVELS[i]).id === id && isUnlocked(progress, i));
  const focus = open.find(i => !levelStars(progress, LEVELS[i].id)) ?? open[open.length - 1];
  if (focus !== undefined && focus !== levelIdx) useLevel(focus);
  hud.renderLevelList(levelInfo(focus ?? levelIdx));
  const target = focusTab || focus === undefined ? hud.el.worldTabs.querySelector(`[data-world="${id}"]`) : list.querySelector(`[data-level="${focus}"]`);
  target?.focus({ preventScroll: true });
}
function openStart() {
  if (game.mode !== 'campaign') useLevel(levelIdx);
  tutorial = null;
  renderOutfits();
  show('start', { totalStars: totalStars(progress), maxStars: LEVELS.length * 3 });
}
function openSelect(focus = firstOpenUnfinished()) {
  if (!isUnlocked(progress, focus)) focus = 0;
  tutorial = null;
  if (levelIdx !== focus || !game || game.mode !== 'campaign') useLevel(focus);
  renderOutfits();
  shownWorld = worldOf(LEVELS[focus]).id;
  show('select', levelInfo(focus));
}
function playLevel(i) {
  if (!isUnlocked(progress, i)) return;
  tutorial = null;
  useLevel(i);
  hud.resetHint(i === 0);
  show('play');
}

// ── Practice (Phase 6) ────────────────────────────────────────────────────────
// Any objective of an open level, no lives, nothing saved to the progress. After each attempt the
// game waits: R or a press retries. On an objective whose zone stands still the result line gives
// the hold against the solver's windows (js/windows.js); on a moving zone, the outcome only.
const objectiveCue = (level, o) => {
  const bits = [o.trick === 'front' ? 'Front flip' : 'Backflip'];
  if (o.minRotation) bits.push(flipsWord(o.minRotation).slice(2));
  if (o.shapes) bits.push(o.shapes.map(id => id[0].toUpperCase() + id.slice(1)).join(' or ') + ' only');
  if (o.finish.on) bits.push('moving zone');
  return bits.join(' · ');
};
function openPractice(i) {
  if (!isUnlocked(progress, i)) return;
  if (i !== levelIdx || game.mode !== 'campaign') useLevel(i);
  const level = LEVELS[i];
  show('practice', { level, index: i, objectives: level.objectives.map(o => ({ name: o.name, cue: objectiveCue(level, o) })) });
}
function startPractice(i, objective) {
  if (!isUnlocked(progress, i)) return;
  tutorial = null;
  useLevel(i, { mode: 'practice', objective });
  hud.resetHint(false);
  show('play');
}
function setPracticeToggle(on) {
  practiceOn = on;
  hud.el.practiceToggle.textContent = on ? 'Practice: on (pick a level)' : 'Practice: off';
  hud.el.practiceToggle.setAttribute('aria-pressed', String(on));
  list.classList.toggle('practice-mode', on);
}
function setSlow(on) {
  slow = on;
  hud.setSlow(on);
}
const FAIL_WORDS = { crash: 'Wipeout', over: 'Over-rotated', under: 'Under-rotated', fell: 'Lost balance', lost: 'Lost in the air', pit: 'Fell in' };
function showPracticeFeedback(e) {
  const entry = WINDOWS[game.level.id]?.[game.index]?.[game.shape] ?? null;
  const outcome = e.outcome === 'complete' ? `${GRADE_LABEL[e.grade]} ${Math.round(e.rotation)}°`
    : e.outcome === 'outside' ? 'Missed the zone' : e.outcome === 'short' ? `Not enough spin (${Math.round(e.rotation)}°)` : FAIL_WORDS[e.reason] || 'Wipeout';
  let line = null;
  if (entry && e.hold > 0) {
    line = practiceFeedback(entry, e.hold);
    const v = holdVerdict(entry, e.hold);
    if (v === 'early') line += ' · let go later';
    else if (v === 'late') line += ' · let go earlier';
    else if (v === 'maybe') line += ' · Perfect only for some press timings';
  } else if (!entry) line = 'Moving zone: the timing depends on the platform, so only the outcome is shown';
  hud.feedback({ outcome, line, cls: e.outcome === 'complete' ? e.grade : 'fail' });
}

// ── Tutorial (Phase 6) ────────────────────────────────────────────────────────
// The first press of Play runs it once (skippable); "How to play" replays it. The Yard's first
// objective with no lives to lose; it ends after one landing in the zone. Nothing is saved but
// the settings' tutorialDone.
function startTutorial(from) {
  tutorialFrom = from;
  tutorial = new Tutorial();
  useLevel(0, { mode: 'tutorial', objective: 0 });
  hud.resetHint(false);
  show('play');
}
function markTutorialDone() {
  if (!settings.tutorialDone) { settings.tutorialDone = true; saveSettings(storage, settings); }
}
function skipTutorial() {
  markTutorialDone();
  tutorial = null;
  if (tutorialFrom === 'start') openStart(); else openSelect();
}

// ── Outfits (Phase 6) ─────────────────────────────────────────────────────────
function wearOutfit() { renderer.setOutfit(outfitById(activeOutfit(settings.outfit, totalStars(progress)))); }
function renderOutfits() { hud.renderOutfits({ current: activeOutfit(settings.outfit, totalStars(progress)), stars: totalStars(progress) }); }
function chooseOutfit(id) {
  if (!outfitUnlocked(id, totalStars(progress))) return false;
  settings.outfit = id;
  saveSettings(storage, settings);
  wearOutfit();
  renderOutfits();
  return true;
}

function setPaused(on) {
  if (on && screen === 'play' && game.phase === 'play') show('pause');
  else if (!on && screen === 'pause') show('play');
}

function restartObjective() {
  if (screen !== 'play' && screen !== 'pause') return;
  endReplay();
  replayQueue = null;
  if (screen === 'pause') show('play');
  game.restartObjective();
}

function back() {
  if (screen === 'select') openStart();
  else if (screen === 'practice') openSelect(levelIdx);
  else if (screen === 'stats') openStart();
  else if (screen === 'tutorial') openSelect();
  else if (screen === 'play') setPaused(true);
  else if (screen === 'pause') setPaused(false);
  else if (screen === 'failed' || screen === 'complete') openSelect(levelIdx);
}

// ── Shapes ────────────────────────────────────────────────────────────────────
// The chosen shape lives in the settings (it persists across objectives, levels and reloads);
// which shapes are open comes from the stars saved. A saved shape that is not open plays as tuck.
const playShape = () => (shapeUnlocked(progress, settings.shape) ? settings.shape : DEFAULT_SHAPE);
hud.unlocked = unlockedShapes(progress);
// An objective that allows only some shapes (World 2) plays them without touching the saved choice.
function chooseShape(id, sound) {
  if (screen !== 'play' || !game.canChangeShape || !shapeUnlocked(progress, id) || id === game.shape) return false;
  if (!game.setShape(id)) return false;
  if (!game.restricted) { settings.shape = id; saveSettings(storage, settings); }
  audio.play(sound);
  return true;
}
input.on('shape', k => {
  const open = unlockedShapes(progress).filter(id => game.allowedShapes.includes(id));
  if (!open.length) return;
  if (k.index !== undefined) chooseShape(SHAPE_ORDER[k.index], 'move');
  else chooseShape(open[(open.indexOf(game.shape) + k.step + open.length) % open.length], 'move');
});
// the chip is a button row, so Input never treats a press on it as the flip button
hud.el.shapeChip.addEventListener('click', e => {
  const b = e.target instanceof Element && e.target.closest('button[data-shape]');
  if (b) chooseShape(b.dataset.shape, 'select');
  if (b && document.activeElement === b) b.blur();   // so Space goes back to flipping
});

input.on('pause', back);
input.on('restart', restartObjective);
input.on('debug', () => { debug = !debug; renderer.debug = debug; });
input.on('mute', () => setSound(!settings.sound));

// ── Sound ─────────────────────────────────────────────────────────────────────
// The audio context starts on the first gesture (browsers refuse it before one).
for (const type of ['pointerdown', 'keydown', 'touchend', 'click']) {
  window.addEventListener(type, () => { if (settings.sound) audio.unlock(); }, { capture: true, passive: true });
}
const soundButtons = [...document.querySelectorAll('.sound-toggle')];
const volumeInputs = [...document.querySelectorAll('.volume input')];
function syncSoundUi() {
  for (const b of soundButtons) { b.textContent = settings.sound ? 'Sound: on' : 'Sound: off'; b.setAttribute('aria-pressed', String(settings.sound)); }
  for (const r of volumeInputs) { r.value = String(Math.round(settings.volume * 100)); r.disabled = !settings.sound; }
}
function setSound(on) {
  settings.sound = on;
  audio.configure(settings);
  if (on) { audio.unlock(); audio.play('select'); }
  saveSettings(storage, settings);
  syncSoundUi();
}
for (const b of soundButtons) b.addEventListener('click', () => setSound(!settings.sound));
for (const r of volumeInputs) {
  r.addEventListener('input', () => { settings.volume = Number(r.value) / 100; audio.configure(settings); syncSoundUi(); });
  r.addEventListener('change', () => { saveSettings(storage, settings); audio.play('move'); });
}
syncSoundUi();

// menu clicks: a tick when the keyboard moves the focus, a click when a button is pressed
let navAt = -1e9;
document.addEventListener('keydown', e => { if (['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) navAt = performance.now(); }, true);
document.addEventListener('focusin', e => {
  if (performance.now() - navAt < 200 && e.target instanceof Element && e.target.closest('.screen button')) audio.play('move');
});
document.addEventListener('click', e => {
  if (e.target instanceof Element && e.target.closest('.screen button:not(.sound-toggle), #hud button:not([data-shape])')) audio.play('select');
});

// what the world sounds like: one call per game event
function playEvent(e) {
  switch (e.type) {
    case 'crouch': audio.play('crouch'); break;
    case 'takeoff': audio.play('takeoff'); if (e.source === 'trampoline') audio.play('boing'); break;
    case 'touchdown': audio.play(e.grade === 'fail' ? 'impact' : 'land', e.grade === 'fail' ? { speed: e.impact } : { impact: e.impact, grade: e.grade }); break;
    case 'impact': audio.play('impact', e); break;
    case 'glass': audio.play('shatter', { speed: Math.hypot(e.vx, e.vy) }); break;
    case 'fail': audio.play(e.reason === 'pit' ? ((THEMES[game.level.theme] || THEMES.yard).water ? 'splash' : 'fall') : 'wipeout'); break;
    case 'short': audio.play('short'); break;
    case 'outside': audio.play('miss'); break;
    case 'complete': audio.play('complete'); break;
  }
}

for (const [id, fn] of Object.entries({
  'btn-play': () => (settings.tutorialDone ? openSelect() : startTutorial('select')),
  'btn-howto': () => startTutorial('start'),
  'btn-stats': () => show('stats', { stats }),
  'btn-stats-back': openStart,
  'btn-stats-reset': () => { hud.el.statsConfirm.hidden = false; hud.el.statsReset.hidden = true; document.getElementById('btn-stats-no').focus(); },
  'btn-stats-no': () => { hud.el.statsConfirm.hidden = true; hud.el.statsReset.hidden = false; hud.el.statsReset.focus(); },
  'btn-stats-yes': () => { stats = resetStats(storage); statsDirty = false; hud.renderStats(stats); hud.el.statsReset.focus(); },
  'btn-practice-toggle': () => setPracticeToggle(!practiceOn),
  'btn-practice-back': () => openSelect(levelIdx),
  'btn-pause-leave': () => openSelect(levelIdx),
  'btn-pause-skip': skipTutorial,
  'btn-skip-tutorial': skipTutorial,
  'btn-tutorial-done': () => openSelect(),
  'btn-slow': () => { if (game.practice) setSlow(!slow); },
  'btn-replay': watchReplay,
  'btn-select-back': openStart,
  'btn-pause': () => setPaused(true),
  'btn-restart': restartObjective,
  'btn-resume': () => setPaused(false),
  'btn-pause-restart': restartObjective,
  'btn-pause-level': () => playLevel(levelIdx),
  'btn-pause-select': () => openSelect(levelIdx),
  'btn-retry': () => playLevel(levelIdx),
  'btn-failed-select': () => openSelect(levelIdx),
  'btn-next': () => playLevel(Math.min(levelIdx + 1, LEVELS.length - 1)),   // shown only when open
  'btn-again': () => playLevel(levelIdx),
  'btn-complete-select': () => openSelect(levelIdx),
})) document.getElementById(id).addEventListener('click', fn);

// Level select: click / tap / Enter plays; focusing or hovering a level shows it behind the menu;
// arrow keys move between the open levels.
const list = document.getElementById('level-list');
const levelOf = el => { const b = el instanceof Element && el.closest('button[data-level]'); return b && !b.disabled ? Number(b.dataset.level) : null; };
list.addEventListener('click', e => { const i = levelOf(e.target); if (i !== null) (practiceOn ? openPractice(i) : playLevel(i)); });
document.getElementById('practice-list').addEventListener('click', e => {
  const b = e.target instanceof Element && e.target.closest('button[data-objective]');
  if (b) startPractice(levelIdx, Number(b.dataset.objective));
});
// outfit pickers: click / tap a swatch; arrow keys move between the open ones (and choose them)
for (const picker of document.querySelectorAll('.outfit-picker')) {
  picker.addEventListener('click', e => {
    const b = e.target instanceof Element && e.target.closest('button[data-outfit]');
    if (b && chooseOutfit(b.dataset.outfit)) picker.querySelector(`[data-outfit="${b.dataset.outfit}"]`)?.focus();
  });
  picker.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    const open = [...picker.querySelectorAll('button[data-outfit]:not([aria-disabled="true"])')];
    const at = open.indexOf(document.activeElement), step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
    const next = open[at < 0 ? 0 : (at + step + open.length) % open.length];
    if (next && chooseOutfit(next.dataset.outfit)) picker.querySelector(`[data-outfit="${next.dataset.outfit}"]`)?.focus();
  });
}
// Practice retry on the press itself: a quick tap can go down and up between two ticks, which the
// game's own "press after the result" would miss. Buttons and menus are left alone.
// ── Replays (Phase 7) ─────────────────────────────────────────────────────────
// The game is not stepped while a replay plays, so the next spawn waits for it; results, scores,
// lives and saves were all decided before it started. Tap, click or any key skips it.
function startReplay(f) {
  if (!f || f.takeoff === null) return false;
  // take-off to landing; a setpiece (Phase 8) from the run-up, with the path camera
  const path = isSetpiece(game.objective);
  const seg = recorder.segment(f.takeoff, f.touchdown ?? f.end ?? game.tick, path);
  if (!seg) return false;
  replay = new Replay(recorder, seg, { touchdownTick: f.touchdown, takeoffTick: f.takeoff, reduced, path });
  replay.impact = f.impact;
  renderer.replay = replay;
  hud.replayBadge(true);
  hud.replayButton(false); replayButtonShown = false;   // the frame loop shows it again afterwards
  frameEl.classList.add('replaying');
  input.releaseAll();
  return true;
}
function endReplay() {
  if (!replay) return;
  replay = null;
  renderer.replay = null;
  hud.replayBadge(false);
  frameEl.classList.remove('replaying');
  clock.reset();
  input.releaseAll();
}
// practice: replays only on request (V or the button), of the attempt just finished
function watchReplay() {
  if (screen !== 'play' || !game.practice || !game.outcome || replay || !flight) return;
  startReplay(flight);
}
function skipReplay(e) {
  if (!replay || screen !== 'play') return;
  if (e.type === 'pointerdown' && isUiTarget(e.target)) return;   // the HUD's buttons still work
  if (e.type === 'keydown' && e.repeat) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  endReplay();
}
window.addEventListener('pointerdown', skipReplay, true);
window.addEventListener('keydown', skipReplay, true);
document.addEventListener('keydown', e => { if (e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) watchReplay(); });

// ── Display settings (Phase 7) ────────────────────────────────────────────────
function setDisplay(change) {
  Object.assign(display, change);
  saveDisplay(storage, display);
  renderer.setQuality(display.quality);
  hud.syncDisplay(display);
}
for (const b of document.querySelectorAll('.quality-toggle')) b.addEventListener('click', () => setDisplay({ quality: display.quality === 'high' ? 'low' : 'high' }));
for (const b of document.querySelectorAll('.replay-toggle')) b.addEventListener('click', () => setDisplay({ autoReplay: !display.autoReplay }));
hud.syncDisplay(display);

function retryOnPress(e) {
  if (replay || screen !== 'play' || !game.practice || !game.retryReady) return;
  if (e.type === 'keydown' && (e.code !== 'Space' || e.repeat)) return;
  if (e.type === 'pointerdown' && isUiTarget(e.target)) return;
  game.restartObjective();
}
window.addEventListener('pointerdown', retryOnPress, true);
window.addEventListener('keydown', retryOnPress, true);
// S: slow motion in practice
document.addEventListener('keydown', e => {
  if (e.code !== 'KeyS' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || screen !== 'play' || !game.practice) return;
  setSlow(!slow);
  audio.play('move');
});
const preview = e => { const i = levelOf(e.target); if (i !== null && i !== levelIdx && screen === 'select') useLevel(i); };
list.addEventListener('focusin', preview);
list.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') preview(e); });
// world tabs: click / tap, or Q / E on the level select
hud.el.worldTabs.addEventListener('click', e => {
  const b = e.target instanceof Element && e.target.closest('button[data-world]');
  if (b) showWorld(Number(b.dataset.world), true);
});
document.addEventListener('keydown', e => {
  if (screen !== 'select' || e.repeat || !['KeyQ', 'KeyE'].includes(e.code)) return;
  // Q the world before, E the one after (no wrapping)
  const at = WORLDS.findIndex(w => w.id === shownWorld), next = WORLDS[at + (e.code === 'KeyE' ? 1 : -1)];
  if (!next) return;
  showWorld(next.id);
  audio.play('move');
});
document.addEventListener('keydown', e => {
  if (screen !== 'select' || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
  const open = [...list.querySelectorAll('button[data-level]:not(:disabled)')];
  if (!open.length) return;
  e.preventDefault();
  const at = open.indexOf(document.activeElement);
  const step = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1;
  open[at < 0 ? 0 : (at + step + open.length) % open.length].focus();
});

window.addEventListener('pagehide', flushStats);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { setPaused(true); flushStats(); }
  audio.setHidden(document.hidden);
});

// The platform motors: loudest for a platform moving at top speed near the player.
function platformHum(g) {
  const at = g.player.torso.getPosition();
  let lvl = 0;
  for (const b of g.platforms) {
    const v = b.getLinearVelocity(), p = b.getPosition();
    const near = Math.max(0, Math.min(1, (20 - Math.hypot(p.x - at.x, p.y - at.y)) / 8));
    lvl = Math.max(lvl, near * Math.min(1, Math.hypot(v.x, v.y) / PLATFORM_MAX_SPEED));
  }
  return lvl;
}
function frame(now) {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  fpsAcc += dt; fpsFrames++;
  if (fpsAcc >= 0.5) { fps = fpsFrames / fpsAcc; fpsAcc = 0; fpsFrames = 0; }

  const running = screen === 'play' && game.phase === 'play';
  // Low quality, once, when High cannot keep up (frames over 20 ms for 3 s)
  if (screen === 'play' && display.quality === 'high' && !display.autoLowDone) {
    frameWatch = slowWatch(frameWatch, dt);
    if (frameWatch.trip) {
      setDisplay({ quality: 'low', autoLowDone: true });
      hud.notice('Switched to Low quality to keep the game smooth. You can change it in the pause menu.');
    }
  }
  if (running && replay) {
    replay.update(dt);
    // the shatter again when the play head crosses a break (the shards come from render.js)
    for (const g of replay.glassCrossed()) {
      const i = game.panes.findIndex((_, k) => g.bits & (1 << k));
      const b = i >= 0 ? breakFromRecord(recorder, g.index, game.panes[i].getUserData().def) : null;
      audio.play('shatter', { speed: b ? Math.hypot(b.vx, b.vy) : 5 });
    }
    if (replay.done) endReplay();
  } else if (running) {
    // Slow motion (practice) feeds the clock half the real time: the ticks themselves are the same.
    // A frame too far behind drops its backlog instead of spiralling (FixedClock).
    const steps = clock.advance(dt, game.practice && slow ? SLOW_MOTION : 1);
    for (let i = 0; i < steps; i++) {
      game.step({ held: input.held });
      recorder.capture(game);       // reads every body; the game never sees it
      // an automatic replay starts once the result has shown for a moment (the game then waits)
      if (replayQueue && game.pending && game.pending.time <= RESULT_TIME - REPLAY_LEAD + 1e-9) {
        startReplay(replayQueue);
        replayQueue = null;
        break;
      }
    }
    addTime(stats, statSection(), dt);
    statsDirty = true;
    if (now - statsAt > 10000) { statsAt = now; flushStats(); }
    for (const e of game.drainEvents()) {
      hud.event(e);
      playEvent(e);
      renderer.onEvent(game, e);
      if (e.type === 'takeoff') flight = { takeoff: e.tick, touchdown: null, impact: 0, end: null };
      else if (flight && e.type === 'touchdown' && flight.touchdown === null) { flight.touchdown = e.tick; flight.impact = e.impact; }
      else if (flight && (e.type === 'landed' || e.type === 'fail') && flight.end === null) flight.end = e.tick;
      if (e.type === 'complete' && flight && autoReplayWanted({ mode: game.mode, event: e, objective: game.objective, autoReplay: display.autoReplay, reduced })) replayQueue = { ...flight, end: flight.end ?? e.tick };
      countEvent(stats, statSection(), e);
      if (tutorial) tutorial.event(e);
      if (e.type === 'attemptOver' && game.practice) showPracticeFeedback(e);
      else if (e.type === 'levelComplete' && game.mode === 'campaign') {
        // stars from the base score, the best from the total (save.js); never from practice or the tutorial
        const before = totalStars(progress);
        const result = recordResult(storage, progress, game.level, e.score, e.base);
        const after = totalStars(progress);
        // a "New trick unlocked" notice, once per shape: the seen list is in the settings
        const unlocks = newUnlocks(before, after, settings.seenUnlocks);
        if (unlocks.length) { settings.seenUnlocks = [...settings.seenUnlocks, ...unlocks]; saveSettings(storage, settings); }
        // the same once-only notice for outfits
        const outfits = newOutfitUnlocks(before, after, settings.seenOutfits);
        if (outfits.length) { settings.seenOutfits = [...settings.seenOutfits, ...outfits]; saveSettings(storage, settings); }
        hud.unlocked = unlockedShapes(progress);
        show('complete', { result, unlocks, outfits, hasNext: levelIdx + 1 < LEVELS.length && isUnlocked(progress, levelIdx + 1) });
        audio.play('stars', result.earned);
      } else if (e.type === 'levelFailed') { show('failed'); audio.play('failed'); }
      else if (e.type === 'tutorialDone') { markTutorialDone(); show('tutorial'); audio.play('stars', 3); }
    }
    if (game.practice && !game.outcome) hud.feedback(null);   // a retry clears the result line
    const canReplay = game.practice && !!game.outcome && !replay && !!flight;
    if (canReplay !== replayButtonShown) { replayButtonShown = canReplay; hud.replayButton(canReplay); }
    if (tutorial && screen === 'play') {
      const p = game.player;
      tutorial.update({ state: p.state, held: input.held, rotation: p.rotation });
      hud.coach(tutorial.prompt);
    }
  }
  // the whoosh follows the torso's spin while flying (and stops everywhere else)
  const st = game.player.state;
  audio.spin(running && (st === 'jump' || st === 'air') ? Math.abs(game.player.torso.getAngularVelocity()) : 0);
  audio.hum(running && !replay ? platformHum(game) : 0);
  // portrait: the world is drawn below the HUD band (framing.js)
  const inset = hudEl.offsetTop + hudEl.offsetHeight;
  if (inset !== renderer.insetTop) { renderer.insetTop = inset; frameEl.style.setProperty('--hud-h', inset + 'px'); }
  renderer.draw(game, running ? clock.alpha : 1, dt);
  hud.update(game, dt);
  hud.debug(game, debug, fps);
  requestAnimationFrame(frame);
}

const hudEl = document.getElementById('hud');
let replayButtonShown = null;
wearOutfit();
useLevel(0);
openStart();
requestAnimationFrame(t => { last = t; frame(t); });

// for poking at the game from the console and the browser play-tests
window.stickTheLanding = {
  get game() { return game; }, get screen() { return screen; }, renderer, hud, input, progress, settings, audio, playLevel, openSelect, chooseShape,
  get stats() { return stats; }, get tutorial() { return tutorial; }, get slow() { return slow; }, startPractice, startTutorial, chooseOutfit, openPractice, setPracticeToggle,
  // Phase 7
  display, setDisplay, get replay() { return replay; }, get recorder() { return recorder; }, get replayQueue() { return replayQueue; }, get flight() { return flight; }, watchReplay, endReplay,
  get frameWatch() { return frameWatch; },
};
