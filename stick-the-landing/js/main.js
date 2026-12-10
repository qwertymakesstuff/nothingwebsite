// Browser entry point: the fixed-timestep loop, input, screens, level select, saving and sound.
//
// Screens: start -> level select -> play (pause / level failed / level complete on top).
// Esc goes back: from the level select to the start screen, from play to pause, from a result
// screen to the level select. Behind the menus the selected level is drawn, standing still.

import { Game } from './game.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { CAMPAIGN as LEVELS, WORLDS, worldOf } from './worlds.js';   // every level, World 1 first
import { THEMES } from './themes.js';
import { defaultStorage, loadProgress, recordResult, isUnlocked, lockReason, levelBest, levelStars, totalStars, shapeUnlocked, unlockedShapes, newUnlocks } from './save.js';
import { SHAPE_ORDER, DEFAULT_SHAPE, PLATFORM_MAX_SPEED } from './tuning.js';
import { loadSettings, saveSettings } from './settings.js';
import { createAudio } from './audio.js';
import { TICK, GAME_NAME } from './config.js';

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
let acc = 0;
let last = performance.now();
let fps = 60, fpsAcc = 0, fpsFrames = 0;

function useLevel(i) {
  levelIdx = i;
  game = new Game({ level: LEVELS[i], shape: playShape() });
  frameEl.style.background = (THEMES[LEVELS[i].theme] || THEMES.yard).sky[0];
  renderer.snapCamera();
  acc = 0;
}

function show(name, info) {
  screen = name;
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
function openStart() { show('start', { totalStars: totalStars(progress), maxStars: LEVELS.length * 3 }); }
function openSelect(focus = firstOpenUnfinished()) {
  if (!isUnlocked(progress, focus)) focus = 0;
  if (levelIdx !== focus || !game) useLevel(focus);
  shownWorld = worldOf(LEVELS[focus]).id;
  show('select', levelInfo(focus));
}
function playLevel(i) {
  if (!isUnlocked(progress, i)) return;
  useLevel(i);
  hud.resetHint(i === 0);
  show('play');
}

function setPaused(on) {
  if (on && screen === 'play' && game.phase === 'play') show('pause');
  else if (!on && screen === 'pause') show('play');
}

function restartObjective() {
  if (screen !== 'play' && screen !== 'pause') return;
  if (screen === 'pause') show('play');
  game.restartObjective();
}

function back() {
  if (screen === 'select') openStart();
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
    case 'fail': audio.play(e.reason === 'pit' ? ((THEMES[game.level.theme] || THEMES.yard).water ? 'splash' : 'fall') : 'wipeout'); break;
    case 'short': audio.play('short'); break;
    case 'outside': audio.play('miss'); break;
    case 'complete': audio.play('complete'); break;
  }
}

for (const [id, fn] of Object.entries({
  'btn-play': () => openSelect(),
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
list.addEventListener('click', e => { const i = levelOf(e.target); if (i !== null) playLevel(i); });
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

document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPaused(true);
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
  if (running) {
    acc += dt;
    let steps = 0;
    while (acc >= TICK && steps < 5) {
      game.step({ held: input.held });
      acc -= TICK;
      steps++;
    }
    if (steps === 5) acc = 0; // too far behind (a slow frame): drop the backlog instead of spiralling
    for (const e of game.drainEvents()) {
      hud.event(e);
      playEvent(e);
      if (e.type === 'levelComplete') {
        const before = totalStars(progress);
        const result = recordResult(storage, progress, game.level, e.score);
        // a "New trick unlocked" notice, once per shape: the seen list is in the settings
        const unlocks = newUnlocks(before, totalStars(progress), settings.seenUnlocks);
        if (unlocks.length) { settings.seenUnlocks = [...settings.seenUnlocks, ...unlocks]; saveSettings(storage, settings); }
        hud.unlocked = unlockedShapes(progress);
        show('complete', { result, unlocks, hasNext: levelIdx + 1 < LEVELS.length && isUnlocked(progress, levelIdx + 1) });
        audio.play('stars', result.earned);
      } else if (e.type === 'levelFailed') { show('failed'); audio.play('failed'); }
    }
  }
  // the whoosh follows the torso's spin while flying (and stops everywhere else)
  const st = game.player.state;
  audio.spin(running && (st === 'jump' || st === 'air') ? Math.abs(game.player.torso.getAngularVelocity()) : 0);
  audio.hum(running ? platformHum(game) : 0);
  renderer.draw(game, running ? acc / TICK : 1, dt);
  hud.update(game, dt);
  hud.debug(game, debug, fps);
  requestAnimationFrame(frame);
}

useLevel(0);
openStart();
requestAnimationFrame(t => { last = t; frame(t); });

// for poking at the game from the console and the browser play-tests
window.stickTheLanding = {
  get game() { return game; }, get screen() { return screen; }, renderer, hud, input, progress, settings, audio, playLevel, openSelect, chooseShape,
};
