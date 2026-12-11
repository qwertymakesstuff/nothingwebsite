// Dig's controller: owns the current run, the clock and the input events, and hands state to
// render.js (page and tunnel) and sound.js. All rules live in run.js, so this file only decides
// *when* things happen.

import { CONFIG } from './config.js';
import { PROMPTS } from './prompts.js';
import {
  startRun, submitGuess, expire, advance, canAdvance, currentPrompt, timeLeft, depthOf, totalPoints, summarize,
} from './run.js';
import {
  showScreen, renderStart, renderHud, renderTime, renderAsking, renderResult, renderSummary, renderSound,
  initScene, setReducedMotion, sceneReset, sceneNext, sceneSkip, sceneStats,
} from './render.js';
import { createSound } from './sound.js';

const $ = id => document.getElementById(id);
const input = $('answer');
const sound = createSound();
let run = null;
let clock = null;
let summaryShownAt = 0;
let lastTick = null;

const motionQuery = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
initScene({ reduced: !!motionQuery?.matches });
motionQuery?.addEventListener?.('change', e => setReducedMotion(e.matches));

// Audio may only start after a user gesture: the first click, tap or key press unlocks it.
const unlock = () => sound.unlock();
addEventListener('pointerdown', unlock, { capture: true });
addEventListener('keydown', unlock, { capture: true });

function focusInput() {
  // preventScroll keeps mobile browsers from jumping the page when the keyboard is already open.
  input.focus({ preventScroll: true });
}

function begin() {
  run = startRun(PROMPTS, { now: performance.now() });
  showScreen('play');
  sceneReset();          // after the screen is shown, so the canvas has its size
  showAsking();
  clearInterval(clock);
  clock = setInterval(tick, 100);
}

// The prompt (and only then its timer, which startRun/advance set) is shown here.
function showAsking(previous = null) {
  lastTick = null;
  renderHud(run, depthOf(run));
  if (previous) sceneNext();
  renderAsking(currentPrompt(run, PROMPTS));
  renderTime(timeLeft(run, performance.now()));
  focusInput();
}

function showResult() {
  const last = run.results[run.results.length - 1];
  renderHud(run, depthOf(run));
  renderTime(0);
  input.value = '';
  renderResult(last, run.index === run.promptIds.length - 1, depthOf(run));
  sound.playResult(last);
  focusInput();
}

function tick() {
  if (!run || run.phase !== 'asking') return;
  const now = performance.now();
  const next = expire(run, now);
  if (next !== run) { run = next; showResult(); return; }
  const left = timeLeft(run, now);
  renderTime(left);
  const secs = Math.ceil(left / 1000);
  if (secs <= CONFIG.urgentSeconds && secs > 0 && secs !== lastTick) {
    lastTick = secs;
    sound.play('tick', secs);
  }
}

function next() {
  const now = performance.now();
  if (!canAdvance(run, now)) return;
  const previous = run.results[run.results.length - 1];
  sceneSkip();
  run = advance(run, now);
  if (run.phase === 'done') return finish();
  showAsking(previous);
}

function finish() {
  clearInterval(clock);
  showScreen('summary');   // first, so the tunnel strip has its size when it is drawn
  renderSummary(summarize(run, PROMPTS), totalPoints(run), depthOf(run));
  summaryShownAt = performance.now();
  $('btn-again').focus();
  window.scrollTo(0, 0);
}

// Enter in the input (or the on-screen keyboard's Go key) submits a guess, or moves on once the
// result is showing, so focus never has to leave the input. Animations never hold input up:
// Enter after the guard (canAdvance) skips whatever is left of them.
$('answer-form').addEventListener('submit', e => {
  e.preventDefault();
  if (!run) return;
  if (run.phase === 'asking') {
    const before = run;
    run = submitGuess(run, PROMPTS, input.value, performance.now());
    if (run !== before) showResult();
    else focusInput();
  } else if (run.phase === 'result') {
    next();
  }
});

// Some browsers don't submit a form from a read-only field, so Enter during a result is handled
// here as well.
input.addEventListener('keydown', e => {
  if (e.key === 'Enter' && run && run.phase === 'result') { e.preventDefault(); next(); }
});

// Tapping Next or the sound button must not take focus away from the input, or phones would
// close the keyboard.
for (const b of [$('btn-next'), ...document.querySelectorAll('.icon-btn')]) b.addEventListener('pointerdown', e => e.preventDefault());
$('btn-next').addEventListener('click', () => { next(); focusInput(); });

for (const b of document.querySelectorAll('.sound-toggle')) {
  b.addEventListener('click', () => {
    const muted = sound.setMuted(!sound.isMuted());
    if (!muted) sound.unlock();
    renderSound(muted);
    if (run && run.phase !== 'done' && !$('screen-play').hidden) focusInput();
  });
}

$('btn-start').addEventListener('click', begin);
$('btn-again').addEventListener('click', () => {
  if (performance.now() - summaryShownAt < CONFIG.advanceGuardMs) return;
  begin();
});

// If the page was hidden past the deadline, settle the prompt as soon as it is visible again.
document.addEventListener('visibilitychange', tick);

// Read-only hooks for automated play-testing: open the page with ?debug.
if (new URLSearchParams(location.search).has('debug')) {
  globalThis.__dig = { prompts: PROMPTS, run: () => run, scene: sceneStats, sound: () => sound.stats(), muted: () => sound.isMuted() };
}

renderStart();
renderSound(sound.isMuted());
showScreen('start');
$('btn-start').focus();
