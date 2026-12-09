// Game rules for one level: objectives, score, lives and outcomes. Drives the physics at a fixed
// 60 Hz tick. No DOM or canvas, so tests can run whole attempts in Node.

import { createWorld, addTerrain, addWall, addCrate, resetCrate, stepWorld } from './physics.js';
import { Player } from './player.js';
import { LEVELS } from './levels.js';
import { TICK, LIVES } from './config.js';
import { landingPoints, multiplier } from './scoring.js';
import { LIMP_TIME, RESULT_TIME } from './tuning.js';

export function insideZone(feet, z) {
  return feet.every(f => f.x >= z.x && f.x <= z.x + z.w && f.y >= z.y - 0.05 && f.y <= z.y + z.h);
}

export class Game {
  constructor({ level = LEVELS[0], lives = LIVES } = {}) {
    this.level = level;
    this.maxLives = lives;
    const { world, touching, impacts } = createWorld();
    this.world = world;
    this.touching = touching;
    this.impacts = impacts;
    const b = level.bounds;
    // terrain first, then the two side walls generated from the bounds (down past killY, so
    // nothing can slip out sideways while falling into a pit)
    for (const t of level.terrain) addTerrain(world, t);
    addWall(world, b.minX, level.killY - 2, b.minX, b.maxY);
    addWall(world, b.maxX, level.killY - 2, b.maxX, b.maxY);
    this.crates = level.crates.map(c => addCrate(world, c));
    this.player = null;
    this.events = [];
    this.restartLevel();
  }

  get objective() { return this.level.objectives[this.index]; }
  get objectiveCount() { return this.level.objectives.length; }

  restartLevel() {
    this.index = 0;
    this.score = 0;
    this.lives = this.maxLives;
    this.phase = 'play';          // 'play' | 'failed' | 'complete'
    this.tick = 0;
    this.results = [];
    this.spawn();
  }

  // Puts the player back at the current objective's spawn and resets the crates.
  spawn() {
    if (this.player) this.player.destroy();
    for (const k of Object.keys(this.touching)) delete this.touching[k];
    this.impacts.length = 0;
    for (const c of this.crates) resetCrate(c);
    const o = this.objective;
    this.player = new Player(this.world, this.touching, o.spawn, o.facing, o.jump, o.trick);
    this.pending = null;
    this.message = null;
    this.prevHeld = true;         // a button already down at spawn must be released first
    this.snapshot();
    this.snapshot();
  }

  restartObjective() {
    if (this.phase !== 'play') return;
    this.spawn();
  }

  later(time, fn) { this.pending = { time, fn }; }

  snapshot() {
    for (let b = this.world.getBodyList(); b; b = b.getNext()) {
      if (!b.isDynamic()) continue;
      const u = b.getUserData();
      const p = b.getPosition();
      u.prev = u.cur || { x: p.x, y: p.y, a: b.getAngle() };
      u.cur = { x: p.x, y: p.y, a: b.getAngle() };
    }
  }

  // One 60 Hz tick. input: { held: boolean }
  step(input = {}) {
    const held = !!input.held;
    const pressed = held && !this.prevHeld;
    this.prevHeld = held;
    this.tick++;
    const pl = this.player;
    stepWorld(this.world, () => pl.prePhysics());
    pl.update(TICK, held, pressed && this.phase === 'play' && !this.pending);
    // falling into a pit: below killY is a fail (limp, then a life is lost and the objective resets)
    if (pl.state !== 'limp' && pl.torso.getPosition().y < this.level.killY) pl.fail('pit');
    for (const c of this.crates) if (c.isActive() && c.getPosition().y < this.level.killY - 2) c.setActive(false);
    for (const e of pl.events.splice(0)) this.handle(e);
    // for the sound: the hardest new contact this tick (bodies and crates hitting things)
    if (this.impacts.length) {
      let hit = this.impacts[0];
      for (const i of this.impacts) if (i.speed > hit.speed) hit = i;
      this.impacts.length = 0;
      if (hit.speed >= 1) this.emit({ type: 'impact', speed: hit.speed, crate: hit.crate });
    }
    if (this.pending) {
      this.pending.time -= TICK;
      if (this.pending.time <= 0) { const fn = this.pending.fn; this.pending = null; fn(); }
    }
    this.snapshot();
  }

  emit(e) { this.events.push({ ...e, tick: this.tick }); }

  handle(e) {
    if (this.phase !== 'play') return;
    this.emit(e);
    if (e.type === 'landed') {
      const need = this.objective.minRotation || 0;
      if (insideZone(e.feet, this.objective.finish) && e.rotation < need) {
        // in the zone but not enough rotation (e.g. a single where a double is required)
        this.emit({ type: 'short', need, rotation: e.rotation });
        this.message = { kind: 'short', need };
        this.later(RESULT_TIME, () => this.spawn());
      } else if (insideZone(e.feet, this.objective.finish)) {
        const points = landingPoints(e.rotation, e.grade);
        this.score += points;
        this.results.push({ objective: this.index, grade: e.grade, rotation: e.rotation, points });
        this.emit({ type: 'complete', grade: e.grade, points, trick: e.trick, mult: multiplier(e.grade) });
        this.message = { kind: 'grade', grade: e.grade, points };
        this.later(RESULT_TIME, () => {
          if (this.index + 1 >= this.objectiveCount) { this.phase = 'complete'; this.emit({ type: 'levelComplete', score: this.score }); }
          else { this.index++; this.spawn(); }
        });
      } else {
        this.emit({ type: 'outside' });
        this.message = { kind: 'outside' };
        this.later(RESULT_TIME, () => this.spawn());
      }
    } else if (e.type === 'fail') {
      this.message = { kind: 'fail', reason: e.reason };
      this.later(LIMP_TIME, () => {
        this.lives--;
        this.emit({ type: 'lifeLost', lives: this.lives });
        if (this.lives <= 0) { this.phase = 'failed'; this.emit({ type: 'levelFailed', score: this.score }); }
        else this.spawn();
      });
    }
  }

  drainEvents() { return this.events.splice(0); }
}
