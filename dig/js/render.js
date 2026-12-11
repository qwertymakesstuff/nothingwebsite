// DOM output for Dig. Every function here only writes to the page from the state it is given;
// game rules live in run.js / match.js / scoring.js, and input and timing in main.js. Phase 2's
// mining visuals, animation and sound can hook in next to these functions.

import { CONFIG, GAME_NAME } from './config.js';
import { tierById } from './scoring.js';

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
  bar.classList.toggle('low', msLeft <= 5000);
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
}

const quote = s => `“${s}”`;
const pts = n => `${n} ${n === 1 ? 'pt' : 'pts'}`;

export function renderResult(result, isLast, config = CONFIG) {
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

export function renderSummary(rows, points, depth) {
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
