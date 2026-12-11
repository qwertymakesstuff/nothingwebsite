// Dig's controller: owns the current run, the clock and the input events, and hands state to
// render.js. All rules live in run.js, so this file only decides *when* things happen.

import { CONFIG } from './config.js';
import { PROMPTS } from './prompts.js';
import {
  startRun, submitGuess, expire, advance, canAdvance, currentPrompt, timeLeft, depthOf, totalPoints, summarize,
} from './run.js';
import { showScreen, renderStart, renderHud, renderTime, renderAsking, renderResult, renderSummary } from './render.js';

const $ = id => document.getElementById(id);
const input = $('answer');
let run = null;
let clock = null;
let summaryShownAt = 0;

function focusInput() {
  // preventScroll keeps mobile browsers from jumping the page when the keyboard is already open.
  input.focus({ preventScroll: true });
}

function begin() {
  run = startRun(PROMPTS, { now: performance.now() });
  showScreen('play');
  showAsking();
  clearInterval(clock);
  clock = setInterval(tick, 100);
}

function showAsking() {
  renderHud(run, depthOf(run));
  renderAsking(currentPrompt(run, PROMPTS));
  renderTime(timeLeft(run, performance.now()));
  focusInput();
}

function showResult() {
  const last = run.results[run.results.length - 1];
  renderHud(run, depthOf(run));
  renderTime(0);
  input.value = '';
  renderResult(last, run.index === run.promptIds.length - 1);
  focusInput();
}

function tick() {
  if (!run || run.phase !== 'asking') return;
  const now = performance.now();
  const next = expire(run, now);
  if (next !== run) { run = next; showResult(); return; }
  renderTime(timeLeft(run, now));
}

function next() {
  const now = performance.now();
  if (!canAdvance(run, now)) return;
  run = advance(run, now);
  if (run.phase === 'done') return finish();
  showAsking();
}

function finish() {
  clearInterval(clock);
  renderSummary(summarize(run, PROMPTS), totalPoints(run), depthOf(run));
  showScreen('summary');
  summaryShownAt = performance.now();
  $('btn-again').focus();
  window.scrollTo(0, 0);
}

// Enter in the input (or the on-screen keyboard's Go key) submits a guess, or moves on once the
// result is showing, so focus never has to leave the input.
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

// Tapping Next must not take focus away from the input, or phones would close the keyboard.
$('btn-next').addEventListener('pointerdown', e => e.preventDefault());
$('btn-next').addEventListener('click', () => { next(); focusInput(); });

$('btn-start').addEventListener('click', begin);
$('btn-again').addEventListener('click', () => {
  if (performance.now() - summaryShownAt < CONFIG.advanceGuardMs) return;
  begin();
});

// If the page was hidden past the deadline, settle the prompt as soon as it is visible again.
document.addEventListener('visibilitychange', tick);

renderStart();
showScreen('start');
$('btn-start').focus();
