// Game rules for one level: objectives, score, lives and outcomes. Drives the physics at a fixed
// 60 Hz tick. No DOM or canvas, so tests can run whole attempts in Node.

import { createWorld, addTerrain, addWall, addCrate, resetCrate, stepWorld, addPlatform, resetPlatform, drivePlatform } from './physics.js';
import { Player } from './player.js';
import { LEVELS, trampolineAt, allowedShapes } from './levels.js';
import { TICK, LIVES } from './config.js';
import { landingPoints, multiplier } from './scoring.js';
import { LIMP_TIME, RESULT_TIME, SHAPES, SHAPE_ORDER, DEFAULT_SHAPE } from './tuning.js';

export function insideZone(feet, z) {
  return feet.every(f => f.x >= z.x && f.x <= z.x + z.w && f.y >= z.y - 0.05 && f.y <= z.y + z.h);
}

export class Game {
  // shape: the player's chosen shape id (see setShape); it carries across objectives.
  //   this.choice  the player's own choice
  //   this.shape   the shape in play: the choice, unless the objective allows only other shapes
  //                (Phase 5 `shapes`), then the first allowed one. The choice comes back at the
  //                next objective that allows it.
  constructor({ level = LEVELS[0], lives = LIVES, shape = DEFAULT_SHAPE } = {}) {
    this.level = level;
    this.maxLives = lives;
    this.choice = SHAPES[shape] ? shape : DEFAULT_SHAPE;
    this.shape = this.choice;
    const { world, touching, impacts } = createWorld(level.gravity);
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
    this.platforms = (level.platforms || []).map(p => addPlatform(world, p));
    this.player = null;
    this.events = [];
    this.restartLevel();
  }

  get objective() { return this.level.objectives[this.index]; }
  // The shapes the current objective allows (every shape unless it has a `shapes` list).
  get allowedShapes() { return allowedShapes(this.objective, SHAPE_ORDER); }
  get restricted() { return this.allowedShapes.length < SHAPE_ORDER.length; }
  // The platform body with this id, or null.
  platform(id) { return this.platforms.find(b => b.getUserData().def.id === id) || null; }
  // The finish zone now: a zone with `on: <platform id>` rides on that platform (it is given at the
  // platform's start position and moves with it), so the landing is judged in the platform's frame.
  get zone() {
    const z = this.objective.finish;
    if (!z.on) return z;
    const b = this.platform(z.on);
    if (!b) return z;
    const p = b.getUserData().def, c = b.getPosition();
    return { ...z, x: z.x + c.x - (p.x + p.w / 2), y: z.y + c.y - (p.y + p.h / 2) };
  }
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

  // Puts the player back at the current objective's spawn and resets the crates and platforms
  // (the only bodies ever moved by hand, and only here).
  spawn() {
    if (this.player) this.player.destroy();
    for (const k of Object.keys(this.touching)) delete this.touching[k];
    this.impacts.length = 0;
    for (const c of this.crates) resetCrate(c);
    for (const p of this.platforms) resetPlatform(p);
    this.clock = 0;               // ticks since this spawn: the platforms' time
    const o = this.objective;
    const allowed = this.allowedShapes;
    this.shape = allowed.includes(this.choice) ? this.choice : allowed[0];
    this.source = trampolineAt(this.level, o.spawn) ? 'trampoline' : 'ground';
    this.player = new Player(this.world, this.touching, o.spawn, o.facing, o.jump, o.trick, this.shape, this.source);
    this.pending = null;
    this.message = null;
    this.prevHeld = true;         // a button already down at spawn must be released first
    this.snapshot();
    this.snapshot();
  }

  // Whether the shape can be changed now: standing at the spawn, before the crouch, with nothing
  // pending (not during a result or a reset).
  get canChangeShape() { return this.phase === 'play' && !this.pending && this.player.state === 'stand'; }

  // Chooses the shape. Only at the spawn and only a shape the objective allows; returns whether it
  // changed. At an unrestricted objective it is also the player's choice for later objectives; at
  // a restricted one it lasts for this objective only.
  // (Unlocks are checked by the caller: the game itself knows nothing about saved stars.)
  setShape(id) {
    if (!SHAPES[id] || id === this.shape || !this.canChangeShape || !this.allowedShapes.includes(id)) return false;
    this.shape = id;
    if (!this.restricted) this.choice = id;
    return this.player.setShape(id);
  }

  restartObjective() {
    if (this.phase !== 'play') return;
    this.spawn();
  }

  later(time, fn) { this.pending = { time, fn }; }

  snapshot() {
    for (let b = this.world.getBodyList(); b; b = b.getNext()) {
      if (b.isStatic()) continue;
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
    for (const p of this.platforms) drivePlatform(p, this.clock * TICK, TICK);
    stepWorld(this.world, () => pl.prePhysics());
    this.clock++;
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
      const zone = this.zone;
      if (insideZone(e.feet, zone) && e.rotation < need) {
        // in the zone but not enough rotation (e.g. a single where a double is required)
        this.emit({ type: 'short', need, rotation: e.rotation });
        this.message = { kind: 'short', need };
        this.later(RESULT_TIME, () => this.spawn());
      } else if (insideZone(e.feet, zone)) {
        const pl = this.player, shapeMult = pl.shape.multiplier;
        const points = landingPoints(e.rotation, e.grade, shapeMult);
        this.score += points;
        this.results.push({ objective: this.index, grade: e.grade, rotation: e.rotation, points, trick: pl.trick.id, shape: pl.shape.id, name: pl.name });
        this.emit({ type: 'complete', grade: e.grade, points, trick: e.trick, rotation: e.rotation, mult: multiplier(e.grade), shapeMult, name: pl.name, shape: pl.shape.id });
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
