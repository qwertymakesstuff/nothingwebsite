// The DOM layer over the canvas: score, lives, objective, the live trick score, landing grades,
// the debug readout, and the start, level select, pause, level failed and level complete screens.

import { GRADE_LABEL, multiplier, trickScore, streakPercent } from './scoring.js';
import { SHAPES, SHAPE_ORDER } from './tuning.js';
import { trickName } from './player.js';
import { flipsWord } from './levels.js';
import { OUTFITS } from './outfits.js';

const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString('en-US');
const FAIL_TEXT = {
  crash: 'Wipeout', over: 'Over-rotated', under: 'Under-rotated', fell: 'Lost balance', lost: 'Lost in the air', pit: 'Fell in',
};
const duration = t => { t = Math.floor(t); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60; return h ? `${h} h ${m} min` : m ? `${m} min ${sec} s` : `${sec} s`; };
const starsHtml = n => [1, 2, 3].map(i => `<span class="${i <= n ? 'on' : ''}">★</span>`).join('');

export class Hud {
  constructor() {
    this.el = {
      score: $('score'), lives: $('lives'), objective: $('objective'), trick: $('trick'), trickPts: $('trick-points'),
      trickDeg: $('trick-deg'), trickCue: $('trick-cue'), trickName: $('trick-name'), grade: $('grade'), hint: $('hint'), debug: $('debug'),
      pause: $('screen-pause'), failed: $('screen-failed'), complete: $('screen-complete'),
      failedScore: $('failed-score'), completeScore: $('complete-score'), completeBest: $('complete-best'),
      completeNew: $('complete-new'), completeList: $('complete-list'), levelName: $('level-name'),
      start: $('screen-start'), select: $('screen-select'), levelList: $('level-list'), startProgress: $('start-progress'),
      worldTabs: $('world-tabs'), worldLock: $('world-lock'), totalStars: $('total-stars'),
      completeStars: $('complete-stars'), completeUnlock: $('complete-unlock'), shapeChip: $('shape-chip'), completeThresholds: $('complete-thresholds'), next: $('btn-next'),
      // Phase 6
      practice: $('screen-practice'), tutorial: $('screen-tutorial'), stats: $('screen-stats'),
      practiceList: $('practice-list'), practiceLevel: $('practice-level'),
      completeBase: $('complete-base'), completeStreak: $('complete-streak'), completeLives: $('complete-lives'),
      streak: $('streak'), streakText: $('streak-text'), hudMode: $('hud-mode'), modeName: $('mode-name'),
      livesBox: document.querySelector('.hud-lives'), slow: $('btn-slow'),
      coach: $('tutorial'), coachText: $('tutorial-text'), coachResult: $('tutorial-result'),
      feedback: $('practice-feedback'), feedbackOutcome: $('practice-outcome'), feedbackLine: $('practice-line'),
      statsTable: $('stats-table'), statsConfirm: $('stats-confirm'), statsReset: $('btn-stats-reset'),
      pauseLevel: $('btn-pause-level'), pauseSelect: $('btn-pause-select'), pauseLeave: $('btn-pause-leave'), pauseSkip: $('btn-pause-skip'),
      practiceToggle: $('btn-practice-toggle'),
    };
    this.outfitPickers = [...document.querySelectorAll('.outfit-picker')];
    this.last = {};
    this.gradeTimer = 0;
    this.unlocked = ['tuck'];   // set by main.js from the stars saved
    this.el.shapeChip.innerHTML = SHAPE_ORDER.map(id => `<button type="button" data-shape="${id}" aria-pressed="false"></button>`).join('');
    this.shapeButtons = [...this.el.shapeChip.querySelectorAll('button')];
  }

  // The chooser: the chosen shape lit, locked shapes with their star requirement, dimmed (and
  // refusing changes) unless the player stands at a spawn. An objective that allows only some
  // shapes (World 2) shows only those.
  updateShapeChip(game) {
    const allowed = game.allowedShapes;
    const key = `${game.shape}|${game.canChangeShape}|${this.unlocked.join()}|${allowed.join()}`;
    if (this.last.chip === key) return;
    this.last.chip = key;
    this.el.shapeChip.classList.toggle('busy', !game.canChangeShape);
    for (const b of this.shapeButtons) {
      const sh = SHAPES[b.dataset.shape], open = this.unlocked.includes(sh.id), on = sh.id === game.shape;
      b.innerHTML = open ? sh.name : `${sh.name}<small>🔒 ${sh.unlock}★</small>`;
      b.classList.toggle('locked', !open);
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-disabled', String(!open || !game.canChangeShape));
      b.hidden = !allowed.includes(sh.id);
      b.title = open ? `${sh.name}${sh.multiplier !== 1 ? ` (points ×${sh.multiplier})` : ''}` : `${sh.name}: unlocks at ${sh.unlock} stars`;
    }
  }

  set(key, el, value, prop = 'textContent') {
    if (this.last[key] === value) return;
    this.last[key] = value;
    el[prop] = value;
  }

  popup(html, cls) {
    const g = this.el.grade;
    g.innerHTML = html;
    g.className = 'grade show ' + (cls || '');
    this.gradeTimer = 1.4;
  }

  event(e) {
    if (e.type === 'complete') {
      // "Perfect! / Layout backflip ×2 ×1.6 / 1,234 → +3,949" (the shape multiplier only when not 1)
      const shapeX = e.shapeMult && e.shapeMult !== 1 ? ` ×${e.shapeMult}` : '';
      // a tag for the big ones: "Triple!" from 1060°, "Quadruple!" from 1420°
      const tag = e.rotation >= 1420 ? ' <i class="tag">Quadruple!</i>' : e.rotation >= 1060 ? ' <i class="tag">Triple!</i>' : '';
      // the streak bonus (Phase 6): "Streak ×3 +20% → +790"
      const streak = e.pct > 0 ? `<span class="streak-line">Streak ×${e.streak} +${e.pct}% → +${fmt(e.bonus)}</span>` : '';
      this.popup(`<b>${GRADE_LABEL[e.grade]}${tag}</b><span>${e.name} ×${e.mult}${shapeX}</span><span>${fmt(e.trick)} → +${fmt(e.points)}</span>${streak}`, e.grade);
    } else if (e.type === 'short') {
      this.popup(`<b>Not enough spin</b><span>This one needs ${flipsWord(e.need) || `${e.need}°`}: ${Math.round(e.rotation)}°</span>`, 'outside');
    } else if (e.type === 'outside') {
      this.popup('<b>Missed the zone</b><span>Land inside the green zone</span>', 'outside');
    } else if (e.type === 'fail') {
      this.popup(`<b>${FAIL_TEXT[e.reason] || 'Wipeout'}</b>${this.usesLives === false ? '' : '<span>−1 life</span>'}`, 'fail');
    } else if (e.type === 'takeoff') {
      this.el.hint.classList.add('gone');
    }
  }

  update(game, dt) {
    const p = game.player;
    this.set('score', this.el.score, fmt(game.score));
    this.set('lives', this.el.lives, '♥'.repeat(Math.max(0, game.lives)) + '♡'.repeat(Math.max(0, game.maxLives - game.lives)));
    // Phase 6: practice and the tutorial have no lives (and practice no score); the streak badge
    this.usesLives = game.usesLives;
    this.set('mode', this.el.hudMode, game.mode === 'campaign', 'hidden');
    this.set('modeName', this.el.modeName, game.practice ? 'Practice' : 'Tutorial');
    this.set('livesBox', this.el.livesBox, !game.usesLives, 'hidden');
    this.set('scoreBox', this.el.score.parentElement, game.practice, 'hidden');
    this.set('slowBtn', this.el.slow, !game.practice, 'hidden');
    const st = game.streak >= 2 && game.phase === 'play';
    this.set('streakOn', this.el.streak, !st, 'hidden');
    if (st) this.set('streakText', this.el.streakText, `×${game.streak} · next +${streakPercent(game.streak + 1)}%`);
    this.set('levelName', this.el.levelName, game.level.name);
    const o = game.objective;
    this.set('objective', this.el.objective, `${game.index + 1}/${game.objectiveCount} · ${o.name}${o.minRotation >= 700 ? ` (${flipsWord(o.minRotation).slice(2)}!)` : ''}`);
    // the trick cue: name and a turning arrow (the way the body will turn on screen) while
    // standing at the spawn and through the crouch
    const ready = game.phase === 'play' && (p.state === 'stand' || p.state === 'crouch');
    // an objective that allows only some shapes says so: "Pike backflip · Pike only"
    const only = game.restricted ? ` · ${game.allowedShapes.map(id => SHAPES[id].name).join(' or ')} only` : '';
    this.set('trickName', this.el.trickName, trickName(p.trick, p.shape) + only);
    this.set('trickCue', this.el.trickCue, `trick-cue ${p.trick.id}${p.spinDir < 0 ? ' cw' : ''}${ready ? ' show' : ''}${p.state === 'crouch' ? ' crouch' : ''}`, 'className');
    this.updateShapeChip(game);
    const flying = p.state === 'jump' || p.state === 'air' || p.state === 'landing';
    this.set('trickOn', this.el.trick, flying ? 'trick show' : 'trick', 'className');
    if (flying) {
      this.set('trickPts', this.el.trickPts, fmt(trickScore(p.rotation)));
      this.set('trickDeg', this.el.trickDeg, Math.max(0, Math.round(p.rotation)) + '°');
    }
    if (this.gradeTimer > 0) {
      this.gradeTimer -= dt;
      if (this.gradeTimer <= 0) this.el.grade.className = 'grade';
    }
  }

  // a new level, practice run or tutorial never inherits the last run's grade popup
  clearPopup() { this.gradeTimer = 0; this.el.grade.className = 'grade'; }

  // The controls hint shows at the start of level 1 and goes away at the first take-off.
  resetHint(show) { this.el.hint.classList.toggle('gone', !show); }

  debug(game, on, fps) {
    this.el.debug.hidden = !on;
    if (!on) return;
    const p = game.player, t = p.torso;
    const td = p.touchdown;
    this.el.debug.textContent = [
      `state     ${p.state}  pose ${p.body.pose}`,
      `rotation  ${p.rotation.toFixed(1)}°  trick ${trickScore(p.rotation)}`,
      `ang vel   ${(t.getAngularVelocity() * 180 / Math.PI * p.spinDir).toFixed(0)}°/s`,
      `tilt      ${p.tiltDeg().toFixed(1)}°`,
      `landing   ${td ? `${td.offset.toFixed(1)}° ${td.grade} ×${multiplier(td.grade)}` : '—'}`,
      `touching  ${Object.entries(game.touching).filter(([, v]) => v > 0).map(([k]) => k).join(' ') || '—'}`,
      `tick      ${game.tick}   fps ${fps.toFixed(0)}`,
    ].join('\n');
  }

  // name: null | 'start' | 'select' | 'pause' | 'failed' | 'complete'. info carries what the
  // screen shows (the level-complete result, the progress for the level list).
  showScreen(name, game, info = {}) {
    for (const k of ['start', 'select', 'pause', 'failed', 'complete', 'practice', 'tutorial', 'stats']) this.el[k].hidden = k !== name;
    if (name === 'pause') {
      // practice: leave practice; the tutorial: skip it; the campaign: restart level, level select
      const mode = game.mode;
      this.el.pauseLevel.hidden = mode !== 'campaign';
      this.el.pauseSelect.hidden = mode !== 'campaign';
      this.el.pauseLeave.hidden = mode !== 'practice';
      this.el.pauseSkip.hidden = mode !== 'tutorial';
    }
    if (name === 'practice') this.renderPractice(info);
    if (name === 'stats') this.renderStats(info.stats);
    if (name === 'failed') this.el.failedScore.textContent = fmt(game.score);
    if (name === 'complete') {
      const r = info.result;
      this.el.completeScore.textContent = fmt(game.score);
      this.el.completeBase.textContent = fmt(game.baseScore);
      this.el.completeStreak.textContent = '+' + fmt(game.bonus.streak);
      this.el.completeLives.textContent = `+${fmt(game.bonus.lives)} (${game.lives} × 250)`;
      this.el.completeBest.textContent = fmt(r.best);
      this.el.completeNew.hidden = !r.newBest;
      this.el.completeStars.innerHTML = starsHtml(r.earned);
      this.el.completeStars.setAttribute('aria-label', `${r.earned} of 3 stars`);
      const [two, three] = game.level.stars;
      this.el.completeThresholds.textContent = `Stars from the base score: ★★ ${fmt(two)} · ★★★ ${fmt(three)}`;
      this.el.completeList.innerHTML = game.results.map(x =>
        `<li><span>${game.level.objectives[x.objective].name}</span><span>${x.name ? `${x.name} · ` : ''}${Math.round(x.rotation)}° · ${GRADE_LABEL[x.grade]}</span><b>+${fmt(x.points)}${x.bonus ? ` <small>+${fmt(x.bonus)}</small>` : ''}</b></li>`).join('');
      this.el.next.hidden = !info.hasNext;
      const u = info.unlocks || [], o = info.outfits || [];
      const lines = [];
      if (u.length) lines.push(`New trick unlocked: ${u.map(id => SHAPES[id].name).join(' and ')}! Pick it at any spawn with Q / E, 1–3 or the shape buttons.`);
      if (o.length) lines.push(`New outfit unlocked: ${o.map(id => OUTFITS.find(x => x.id === id).name).join(' and ')}! Choose it on the start screen or the level select.`);
      this.el.completeUnlock.hidden = !lines.length;
      this.el.completeUnlock.textContent = lines.join(' ');
    }
    if (name === 'start') this.el.startProgress.textContent = info.totalStars ? `★ ${info.totalStars} / ${info.maxStars}` : '';
    if (name === 'select') this.renderLevelList(info);
    const btn = name && (name === 'select' ? this.el.levelList.querySelector(`[data-level="${info.focus ?? 0}"]`) : null) || (name && this.el[name].querySelector('button:not([hidden])'));
    if (btn) btn.focus({ preventScroll: true });
  }

  // info: { focus, world (id shown), total, maxTotal,
  //   worlds: [{ id, name, stars, max, lock: null | { level } | { stars } }],
  //   levels: [{ index, world, name, unlocked, lock, best, stars }] }  (index = campaign index)
  renderLevelList(info) {
    const lockText = (lock, i) => (lock.level !== undefined ? `Finish level ${lock.level + 1} to unlock` : `Needs ${lock.stars} ★ in total`);
    this.el.totalStars.textContent = `★ ${info.total} / ${info.maxTotal}`;
    this.el.worldTabs.innerHTML = info.worlds.map(w => `<button type="button" role="tab" data-world="${w.id}"
      aria-selected="${w.id === info.world}" class="${w.lock ? 'locked' : ''}" aria-label="${w.name}: ${w.stars} of ${w.max} stars${w.lock ? ', locked' : ''}">
      <span>${w.lock ? '🔒 ' : ''}${w.name}</span><span class="tab-stars">★ ${w.stars} / ${w.max}</span></button>`).join('');
    const cur = info.worlds.find(w => w.id === info.world);
    this.el.worldLock.hidden = !cur.lock;
    this.el.worldLock.textContent = cur.lock ? `🔒 ${cur.name} opens after level ${cur.firstLevel} is finished and with ${cur.need} ★ in total (you have ${info.total}).` : '';
    this.el.levelList.innerHTML = info.levels.filter(l => l.world === info.world).map(l => { const i = l.index; return `<li><button type="button" data-level="${i}" ${l.unlocked ? '' : 'disabled'}
      aria-label="Level ${i + 1}: ${l.name}${l.unlocked ? `, ${l.stars} of 3 stars, best ${fmt(l.best)}` : ', locked'}">
      <span class="num">${i + 1}</span><span class="name">${l.name}</span>
      <span class="meta">${l.unlocked ? (l.best ? `Best ${fmt(l.best)}` : 'Not finished yet') : '🔒 ' + lockText(l.lock, i)}</span>
      <span class="stars">${starsHtml(l.stars)}</span></button></li>`; }).join('');
  }

  // ── Phase 6 ──────────────────────────────────────────────────────────────────
  // Outfit pickers (start screen and level select): one swatch per outfit; locked ones show their
  // star requirement and cannot be chosen. info: { current, stars }
  renderOutfits(info) {
    for (const el of this.outfitPickers) {
      el.innerHTML = '<span class="outfit-label">Outfit</span>' + OUTFITS.map(o => {
        const open = info.stars >= o.unlock, on = o.id === info.current;
        return `<button type="button" role="radio" data-outfit="${o.id}" aria-checked="${on}" aria-disabled="${!open}" tabindex="${on ? 0 : -1}"
          class="swatch${open ? '' : ' locked'}${o.finish ? ' ' + o.finish : ''}" title="${o.name}${open ? '' : `: unlocks at ${o.unlock} stars`}"
          aria-label="${o.name}${open ? '' : `, locked, needs ${o.unlock} stars`}"
          style="--a:${o.hoodie};--b:${o.pants};--c:${o.shoe}"><span class="sw"></span>${open ? '' : `<small>🔒${o.unlock}★</small>`}</button>`;
      }).join('') + `<span class="outfit-name">${OUTFITS.find(o => o.id === info.current)?.name || ''}</span>`;
    }
  }

  // The practice objective list. info: { level, index, objectives: [{ name, cue }] }
  renderPractice(info) {
    this.el.practiceLevel.textContent = `${info.index + 1}. ${info.level.name}`;
    this.el.practiceList.innerHTML = info.objectives.map((o, i) => `<li><button type="button" data-objective="${i}">
      <span class="num">${i + 1}</span><span class="name">${o.name}</span><span class="meta">${o.cue}</span></button></li>`).join('');
    this.el.practiceList.querySelector('button')?.focus({ preventScroll: true });
  }

  // The tutorial prompt: { text, result } or null to hide
  coach(prompt) {
    this.el.coach.hidden = !prompt;
    if (!prompt) return;
    this.set('coachText', this.el.coachText, prompt.text);
    this.set('coachResultOn', this.el.coachResult, !prompt.result, 'hidden');
    this.set('coachResult', this.el.coachResult, prompt.result || '');
    this.set('coachStep', this.el.coach, `coach step-${prompt.step}${prompt.result ? ' has-result' : ''}`, 'className');
  }

  // Practice's result line: { outcome, line, cls } or null to hide
  feedback(f) {
    this.el.feedback.hidden = !f;
    if (!f) return;
    this.el.feedbackOutcome.textContent = f.outcome;
    this.el.feedbackOutcome.className = 'coach-result ' + (f.cls || '');
    this.el.feedbackLine.textContent = f.line || '';
    this.el.feedbackLine.hidden = !f.line;
  }

  // Phase 7: the replay badge, a short notice, and the practice Replay button
  replayBadge(on) { $('replay-badge').hidden = !on; }
  notice(text, seconds = 5) {
    const n = $('notice');
    n.textContent = text;
    n.hidden = !text;
    clearTimeout(this.noticeTimer);
    if (text) this.noticeTimer = setTimeout(() => { n.hidden = true; }, seconds * 1000);
  }
  replayButton(on) { $('btn-replay').hidden = !on; }
  // the Quality and Replays buttons on the start and pause screens
  syncDisplay(d) {
    for (const b of document.querySelectorAll('.quality-toggle')) { b.textContent = `Quality: ${d.quality === 'low' ? 'Low' : 'High'}`; b.setAttribute('aria-pressed', String(d.quality === 'high')); }
    for (const b of document.querySelectorAll('.replay-toggle')) { b.textContent = `Replays: ${d.autoReplay ? 'on' : 'off'}`; b.setAttribute('aria-pressed', String(d.autoReplay)); }
  }

  setSlow(on) {
    this.el.slow.setAttribute('aria-pressed', String(on));
    this.el.slow.classList.toggle('on', on);
  }

  renderStats(stats) {
    const rows = [
      ['Flips attempted', s => fmt(s.flips)],
      ['Perfect landings', s => fmt(s.landings.perfect)],
      ['Good landings', s => fmt(s.landings.good)],
      ['Sloppy landings', s => fmt(s.landings.sloppy)],
      ['Missed the zone', s => fmt(s.missed)],
      ['Wipeouts', s => fmt(s.wipeouts)],
      ['Pit falls', s => fmt(s.pits)],
      ['Best rotation', s => `${fmt(s.bestRotation)}°`],
      ['Longest Perfect streak', s => fmt(s.bestStreak)],
      ['Levels completed', (s, k) => (k === 'practice' ? '—' : fmt(s.levels))],
      ['Time played', s => duration(s.time)],
    ];
    this.el.statsTable.innerHTML = `<thead><tr><th></th><th>Campaign</th><th>Practice</th></tr></thead><tbody>${
      rows.map(([label, f]) => `<tr><th>${label}</th><td>${f(stats.campaign, 'campaign')}</td><td>${f(stats.practice, 'practice')}</td></tr>`).join('')}</tbody>`;
    this.el.statsConfirm.hidden = true;
    this.el.statsReset.hidden = false;
  }
}
