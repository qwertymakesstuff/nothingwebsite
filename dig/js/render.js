// DOM output for Dig. Every function here only writes to the page (and the tunnel canvas) from the
// state it is given; game rules live in run.js / match.js / scoring.js, input and timing in
// main.js, sound in sound.js. Visual parameters come from config.js via fx.js.

import { CONFIG, GAME_NAME, FX_TIMING } from './config.js';
import { tierById } from './scoring.js';
import { effectFor, tunnelSegments } from './fx.js';
import { Tunnel } from './scene.js';
import { drawOre, drawRubble, drawSplit, drawLantern } from './art.js';

const $ = id => document.getElementById(id);

function chip(el, text, tierId = null, extraClass = '') {
  el.textContent = text;
  el.className = 'chip' + (extraClass ? ' ' + extraClass : '');
  el.style.removeProperty('--tier');
  if (tierId) el.style.setProperty('--tier', tierById(tierId).color);
}

function makeChip(text, tierId = null, extraClass = '') {
  const el = document.createElement('span');
  chip(el, text, tierId, extraClass);
  return el;
}

export function showScreen(name) {
  for (const id of ['screen-start', 'screen-play', 'screen-summary']) $(id).hidden = id !== 'screen-' + name;
}

export function renderStart(config = CONFIG) {
  document.title = GAME_NAME;
  for (const el of document.querySelectorAll('.game-name')) el.textContent = GAME_NAME;
  $('rule-count').textContent = config.promptsPerRun;
  $('rule-seconds').textContent = config.timerSeconds;
  const key = $('tier-key');
  key.replaceChildren(...config.tiers.map(t => {
    const li = document.createElement('li');
    // Painite stays a secret on the start screen.
    li.append(makeChip(t.id === 'painite' ? '???' : `${t.name} ${t.points}`, t.id === 'painite' ? null : t.id));
    return li;
  }));
}

export function renderHud(run, depth, config = CONFIG) {
  $('hud-count').textContent = `${Math.min(run.index + 1, run.promptIds.length)}/${run.promptIds.length}`;
  $('hud-depth').textContent = depth;
}

export function renderTime(msLeft, config = CONFIG) {
  const total = config.timerSeconds * 1000;
  $('hud-time').textContent = Math.ceil(msLeft / 1000);
  const bar = $('timer-bar');
  bar.style.transform = `scaleX(${Math.max(0, msLeft / total)})`;
  const urgent = msLeft > 0 && msLeft <= config.urgentSeconds * 1000;
  $('timer').classList.toggle('urgent', urgent);
  document.querySelector('.hud-time').classList.toggle('urgent', urgent);
}

// ── The tunnel ────────────────────────────────────────────────────────────────────────────────
let scene = null;

// The tunnel is drawn behind the whole play screen, in the band left free for it between the HUD
// and the prompt (the .tunnel-band spacer), so the prompt and input never sit on top of it.
function band() {
  const c = $('shaft').getBoundingClientRect(), b = $('tunnel-band').getBoundingClientRect();
  return { top: b.top - c.top, height: b.height };
}

// On narrow screens the tunnel is a window above the prompt rather than the whole background:
// a smaller canvas keeps slow phones smooth. The window ends just under the tunnel band.
const narrow = globalThis.matchMedia?.('(max-width: 520px)');
function fitScene() {
  const el = document.querySelector('.scene');
  if (!narrow?.matches || $('screen-play').hidden) { el.style.removeProperty('height'); el.classList.remove('window'); return; }
  el.classList.add('window');
  const top = el.getBoundingClientRect().top, bottom = $('tunnel-band').getBoundingClientRect().bottom;
  el.style.height = Math.round(bottom - top + 10) + 'px';
}

export function initScene({ reduced = false } = {}) {
  scene = new Tunnel($('shaft'), { reduced, getBand: band });
  addEventListener('resize', () => { fitScene(); scene.redraw(); });
  // the play screen changes height when the result box opens: redraw at the new size
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => scene.redraw()).observe($('shaft'));
  return scene;
}

export function setReducedMotion(reduced) {
  scene?.setReduced(reduced);
}

export function sceneReset() {
  fitScene();
  scene?.reset();
}

// The next prompt: the miner gets ready at the face the last answer left.
export function sceneNext() {
  scene?.next();
  $('scene-label').hidden = true;
}

export function sceneSkip() {
  scene?.skip();
}

export function sceneStats() {
  return scene ? { frames: scene.frames, running: scene.running, particles: scene.particles.length, face: scene.face, segments: scene.segments.length, scale: scene.maxScale } : null;
}

export function renderAsking(prompt) {
  $('prompt-text').textContent = prompt.text;
  $('prompt-note').textContent = prompt.note || '';
  const input = $('answer');
  input.value = '';
  input.readOnly = false;
  input.placeholder = 'Type an answer, press Enter';
  $('btn-submit').hidden = false;
  $('result').hidden = true;
  $('scene-label').hidden = true;
}

const quote = s => `“${s}”`;
const pts = n => `${n} ${n === 1 ? 'pt' : 'pts'}`;

// The dig in the tunnel and its floating label. The label and the written result appear at
// FX_TIMING.revealMs (a timeout shows at once), via the --reveal-delay CSS variable.
function renderReveal(result, depth) {
  const effect = effectFor(result);
  scene?.play(effect, depth);
  const delay = result.status === 'timeout' ? 0 : FX_TIMING.revealMs;
  const label = $('scene-label');
  label.style.setProperty('--reveal-delay', delay + 'ms');
  $('result').style.setProperty('--reveal-delay', delay + 'ms');
  label.style.setProperty('--tier', effect.color);
  label.className = 'scene-label ' + effect.key;
  const special = effect.fx.celebrate;
  $('scene-label-name').textContent = special === 'painite' ? 'PAINITE' : special === 'diamond' ? 'DIAMOND!' : effect.name;
  $('scene-label-points').textContent = effect.kind === 'tier' ? `+${pts(effect.points)}` : '';
  // restart the CSS animation even when the same kind of result repeats
  label.hidden = true;
  void label.offsetWidth;
  label.hidden = false;
  const box = $('result');
  box.hidden = true;
  void box.offsetWidth;
}

export function renderResult(result, isLast, depth, config = CONFIG) {
  renderReveal(result, depth);
  const input = $('answer');
  input.readOnly = true;
  input.placeholder = '';
  $('btn-submit').hidden = true;
  const head = $('result-chip');
  let detail;
  if (result.status === 'match') {
    const tier = tierById(result.tier);
    chip(head, tier.name, tier.id);
    detail = `${quote(result.answer.name)} is on the list.` + (result.typo ? ' (One-letter slip forgiven.)' : '');
  } else if (result.status === 'timeout') {
    chip(head, 'Time\'s up', null, 'timeout');
    detail = `No answer in ${config.timerSeconds} seconds.`;
  } else if (result.status === 'ambiguous') {
    chip(head, 'Cave-in!', null, 'miss');
    detail = `${quote(result.guess)} could be ${result.candidates.map(a => a.name).join(' or ')}. Answers have to be specific.`;
  } else {
    chip(head, 'Cave-in!', null, 'miss');
    detail = `${quote(result.guess)} isn't on the list.`;
  }
  $('result-points').textContent = `+${pts(result.points)}`;
  $('result-detail').textContent = detail;
  $('btn-next').firstChild.textContent = isLast ? 'See results ' : 'Next ';
  $('result').hidden = false;
}

function describe(result) {
  if (result.status === 'match') return [makeChip(tierById(result.tier).name, result.tier), ` ${result.answer.name}, +${pts(result.points)}`];
  if (result.status === 'timeout') return [makeChip('Time\'s up', null, 'timeout'), ' no answer, +0 pts'];
  const reason = result.status === 'ambiguous' ? 'ambiguous' : 'not on the list';
  return [makeChip('Cave-in', null, 'miss'), ` ${quote(result.guess)}: ${reason}, +0 pts`];
}

// The finished tunnel as a strip (numbered by prompt), then the run's ore: one small drawing per prompt (rubble, a split block or a dead lantern
// for the prompts that gave none), with its name under it, so it reads without colour too.
let stripScene = null;

// Call with the summary screen showing, so the strip canvas has its size.
function renderVein(rows, depth) {
  if (!stripScene) {
    stripScene = new Tunnel($('tunnel-strip'), { strip: true });
    const redraw = () => stripScene.redraw();
    addEventListener('resize', redraw);
    if (typeof ResizeObserver === 'function') new ResizeObserver(redraw).observe($('tunnel-strip'));
  }
  stripScene.showFinished(tunnelSegments(rows.map(r => r.result)), depth);
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const size = 56;
  $('vein').replaceChildren(...rows.map(({ result }) => {
    const fig = document.createElement('figure');
    const c = document.createElement('canvas');
    c.width = c.height = size * dpr;
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    const effect = effectFor(result);
    const mid = size / 2, s = size * 0.38;
    if (effect.kind === 'tier') drawOre(ctx, effect.fx.shape, mid, mid, s);
    else if (effect.key === 'miss') drawRubble(ctx, mid, mid, s);
    else if (effect.key === 'ambiguous') drawSplit(ctx, mid, mid, s);
    else drawLantern(ctx, mid, mid + 2, s * 0.9, 0);
    const cap = document.createElement('figcaption');
    cap.textContent = effect.kind === 'tier' ? effect.name : effect.key === 'miss' ? 'Cave-in' : effect.key === 'ambiguous' ? 'Unclear' : 'Time';
    fig.append(c, cap);
    return fig;
  }));
  $('vein').setAttribute('aria-label', 'Ore collected this run: ' + rows.map(({ result }) => effectFor(result).name).join(', '));
}

export function renderSound(muted) {
  for (const b of document.querySelectorAll('.sound-toggle')) {
    b.setAttribute('aria-pressed', String(muted));
    if (b.classList.contains('icon-btn')) b.setAttribute('aria-label', muted ? 'Sound: off' : 'Sound: on');
    else b.textContent = muted ? 'Sound: off' : 'Sound: on';
  }
}

export function renderSummary(rows, points, depth) {
  renderVein(rows, depth);
  $('final-depth').textContent = depth;
  $('final-points').textContent = points;
  $('summary-list').replaceChildren(...rows.map(({ prompt, result, nichest }) => {
    const li = document.createElement('li');
    const p = document.createElement('div');
    p.className = 's-prompt';
    p.textContent = prompt.text;
    const line = document.createElement('div');
    line.className = 's-line';
    line.append(...describe(result));
    const best = document.createElement('div');
    best.className = 's-best';
    best.append(result.status === 'match' ? 'Most niche others: ' : 'You could have dug: ');
    nichest.forEach((a, i) => {
      if (i) best.append(', ');
      best.append(`${a.name} `, makeChip(tierById(a.tier).name, a.tier));
    });
    li.append(p, line, best);
    return li;
  }));
}
