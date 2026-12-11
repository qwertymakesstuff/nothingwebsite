// Run state for Dig: pure functions over a plain object, no DOM and no timers. Callers pass the
// current time (ms) in, so tests can drive a whole run without waiting.
//
// A run: { promptIds, index, phase: 'asking' | 'result' | 'done', deadline, resultAt, results }
// Each result: { promptId, guess, status: 'match' | 'miss' | 'ambiguous' | 'timeout',
//                answer, candidates, typo, tier, points }
// Every function returns a new run object; the one passed in is never changed.

import { CONFIG } from './config.js';
import { buildIndex, matchAnswer } from './match.js';
import { pointsFor, depthFor, nichestAnswers } from './scoring.js';

const indexCache = new WeakMap();
function indexFor(prompt) {
  let index = indexCache.get(prompt);
  if (!index) indexCache.set(prompt, index = buildIndex(prompt));
  return index;
}

export function shuffled(items, rng = Math.random) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function promptById(bank, id) {
  const p = bank.find(q => q.id === id);
  if (!p) throw new Error(`Unknown prompt: ${id}`);
  return p;
}

export function startRun(bank, { now = 0, rng = Math.random, config = CONFIG } = {}) {
  const count = Math.min(config.promptsPerRun, bank.length);
  return {
    promptIds: shuffled(bank.map(p => p.id), rng).slice(0, count),
    index: 0,
    phase: 'asking',
    deadline: now + config.timerSeconds * 1000,
    resultAt: null,
    results: [],
  };
}

export function currentPrompt(run, bank) {
  return run.phase === 'done' ? null : promptById(bank, run.promptIds[run.index]);
}

export function timeLeft(run, now) {
  return run.phase === 'asking' ? Math.max(0, run.deadline - now) : 0;
}

function withResult(run, result, now) {
  return { ...run, phase: 'result', resultAt: now, results: [...run.results, result] };
}

function timeoutResult(promptId) {
  return { promptId, guess: '', status: 'timeout', answer: null, candidates: [], typo: false, tier: null, points: 0 };
}

// The player's one attempt. An empty guess changes nothing (the attempt is not used up).
// A guess sent at or after the deadline counts as a timeout.
export function submitGuess(run, bank, guess, now, config = CONFIG) {
  if (run.phase !== 'asking') return run;
  const promptId = run.promptIds[run.index];
  if (now >= run.deadline) return withResult(run, timeoutResult(promptId), now);
  const m = matchAnswer(indexFor(promptById(bank, promptId)), guess, config);
  if (m.status === 'empty') return run;
  const hit = m.status === 'match';
  return withResult(run, {
    promptId,
    guess: String(guess).trim(),
    status: m.status,
    answer: hit ? m.answer : null,
    candidates: m.candidates || [],
    typo: hit ? m.typo : false,
    tier: hit ? m.answer.tier : null,
    points: hit ? pointsFor(m.answer.tier, config) : 0,
  }, now);
}

// Called by the UI's clock: once the deadline passes, the prompt scores 0.
export function expire(run, now) {
  if (run.phase !== 'asking' || now < run.deadline) return run;
  return withResult(run, timeoutResult(run.promptIds[run.index]), now);
}

// Enter is ignored for advanceGuardMs after a result (so a double press can't skip it), and for
// timeoutGuardMs after a timeout (so someone typing through the deadline sees "Time's up").
export function advanceGuardFor(run, config = CONFIG) {
  const last = run.results[run.results.length - 1];
  return last && last.status === 'timeout' ? Math.max(config.timeoutGuardMs, config.advanceGuardMs) : config.advanceGuardMs;
}

export function canAdvance(run, now, config = CONFIG) {
  return run.phase === 'result' && now - run.resultAt >= advanceGuardFor(run, config);
}

export function advance(run, now, config = CONFIG) {
  if (run.phase !== 'result') return run;
  const index = run.index + 1;
  if (index >= run.promptIds.length) return { ...run, index, phase: 'done', resultAt: null };
  return { ...run, index, phase: 'asking', resultAt: null, deadline: now + config.timerSeconds * 1000 };
}

export function totalPoints(run) {
  return run.results.reduce((sum, r) => sum + r.points, 0);
}

export function depthOf(run, config = CONFIG) {
  return depthFor(totalPoints(run), config);
}

// End-of-run rows: every prompt played, what was typed, what it scored, and the most niche
// answers that were on the list.
export function summarize(run, bank, config = CONFIG) {
  return run.results.map(r => {
    const prompt = promptById(bank, r.promptId);
    return { prompt, result: r, nichest: nichestAnswers(prompt, config.summaryBestCount, r.answer, config) };
  });
}
