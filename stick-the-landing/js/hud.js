// The DOM layer over the canvas: score, lives, objective, the live trick score, landing grades,
// the debug readout, and the start, level select, pause, level failed and level complete screens.

import { GRADE_LABEL, multiplier, trickScore } from './scoring.js';
import { SHAPES, SHAPE_ORDER } from './tuning.js';
import { trickName } from './player.js';

const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString('en-US');
const FAIL_TEXT = {
  crash: 'Wipeout', over: 'Over-rotated', under: 'Under-rotated', fell: 'Lost balance', lost: 'Lost in the air', pit: 'Fell in',
};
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
      completeStars: $('complete-stars'), completeUnlock: $('complete-unlock'), shapeChip: $('shape-chip'), completeThresholds: $('complete-thresholds'), next: $('btn-next'),
    };
    this.last = {};
    this.gradeTimer = 0;
    this.unlocked = ['tuck'];   // set by main.js from the stars saved
    this.el.shapeChip.innerHTML = SHAPE_ORDER.map(id => `<button type="button" data-shape="${id}" aria-pressed="false"></button>`).join('');
    this.shapeButtons = [...this.el.shapeChip.querySelectorAll('button')];
  }

  // The chooser: the chosen shape lit, locked shapes with their star requirement, dimmed (and
  // refusing changes) unless the player stands at a spawn.
  updateShapeChip(game) {
    const key = `${game.shape}|${game.canChangeShape}|${this.unlocked.join()}`;
    if (this.last.chip === key) return;
    this.last.chip = key;
    this.el.shapeChip.classList.toggle('busy', !game.canChangeShape);
    for (const b of this.shapeButtons) {
      const sh = SHAPES[b.dataset.shape], open = this.unlocked.includes(sh.id), on = sh.id === game.shape;
      b.innerHTML = open ? sh.name : `${sh.name}<small>🔒 ${sh.unlock}★</small>`;
      b.classList.toggle('locked', !open);
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-disabled', String(!open || !game.canChangeShape));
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
      this.popup(`<b>${GRADE_LABEL[e.grade]}</b><span>${e.name} ×${e.mult}${shapeX}</span><span>${fmt(e.trick)} → +${fmt(e.points)}</span>`, e.grade);
    } else if (e.type === 'short') {
      this.popup(`<b>Not enough spin</b><span>This one needs ${e.need >= 700 ? 'a double' : `${e.need}°`}: ${Math.round(e.rotation)}°</span>`, 'outside');
    } else if (e.type === 'outside') {
      this.popup('<b>Missed the zone</b><span>Land inside the green zone</span>', 'outside');
    } else if (e.type === 'fail') {
      this.popup(`<b>${FAIL_TEXT[e.reason] || 'Wipeout'}</b><span>−1 life</span>`, 'fail');
    } else if (e.type === 'takeoff') {
      this.el.hint.classList.add('gone');
    }
  }

  update(game, dt) {
    const p = game.player;
    this.set('score', this.el.score, fmt(game.score));
    this.set('lives', this.el.lives, '♥'.repeat(Math.max(0, game.lives)) + '♡'.repeat(Math.max(0, game.maxLives - game.lives)));
    this.set('levelName', this.el.levelName, game.level.name);
    const o = game.objective;
    this.set('objective', this.el.objective, `${game.index + 1}/${game.objectiveCount} · ${o.name}${o.minRotation >= 700 ? ' (double!)' : ''}`);
    // the trick cue: name and a turning arrow (the way the body will turn on screen) while
    // standing at the spawn and through the crouch
    const ready = game.phase === 'play' && (p.state === 'stand' || p.state === 'crouch');
    this.set('trickName', this.el.trickName, trickName(p.trick, p.shape));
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
    for (const k of ['start', 'select', 'pause', 'failed', 'complete']) this.el[k].hidden = k !== name;
    if (name === 'failed') this.el.failedScore.textContent = fmt(game.score);
    if (name === 'complete') {
      const r = info.result;
      this.el.completeScore.textContent = fmt(game.score);
      this.el.completeBest.textContent = fmt(r.best);
      this.el.completeNew.hidden = !r.newBest;
      this.el.completeStars.innerHTML = starsHtml(r.earned);
      this.el.completeStars.setAttribute('aria-label', `${r.earned} of 3 stars`);
      const [two, three] = game.level.stars;
      this.el.completeThresholds.textContent = `★★ ${fmt(two)} · ★★★ ${fmt(three)}`;
      this.el.completeList.innerHTML = game.results.map(x =>
        `<li><span>${game.level.objectives[x.objective].name}</span><span>${x.name ? `${x.name} · ` : ''}${Math.round(x.rotation)}° · ${GRADE_LABEL[x.grade]}</span><b>+${fmt(x.points)}</b></li>`).join('');
      this.el.next.hidden = !info.hasNext;
      const u = info.unlocks || [];
      this.el.completeUnlock.hidden = !u.length;
      this.el.completeUnlock.textContent = u.length
        ? `New trick unlocked: ${u.map(id => SHAPES[id].name).join(' and ')}! Pick it at any spawn with Q / E, 1–3 or the shape buttons.` : '';
    }
    if (name === 'start') this.el.startProgress.textContent = info.totalStars ? `★ ${info.totalStars} / ${info.maxStars}` : '';
    if (name === 'select') this.renderLevelList(info);
    const btn = name && (name === 'select' ? this.el.levelList.querySelector(`[data-level="${info.focus ?? 0}"]`) : null) || (name && this.el[name].querySelector('button:not([hidden])'));
    if (btn) btn.focus({ preventScroll: true });
  }

  // info: { levels: [{ name, unlocked, best, stars }], focus }
  renderLevelList(info) {
    this.el.levelList.innerHTML = info.levels.map((l, i) => `<li><button type="button" data-level="${i}" ${l.unlocked ? '' : 'disabled'}
      aria-label="Level ${i + 1}: ${l.name}${l.unlocked ? `, ${l.stars} of 3 stars, best ${fmt(l.best)}` : ', locked'}">
      <span class="num">${i + 1}</span><span class="name">${l.name}</span>
      <span class="meta">${l.unlocked ? (l.best ? `Best ${fmt(l.best)}` : 'Not finished yet') : '🔒 Finish level ' + i + ' to unlock'}</span>
      <span class="stars">${starsHtml(l.stars)}</span></button></li>`).join('');
  }
}
