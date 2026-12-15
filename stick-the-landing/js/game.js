// Game rules for one level: objectives, score, lives and outcomes. Drives the physics at a fixed
// 60 Hz tick. No DOM or canvas, so tests can run whole attempts in Node.

import { createWorld, addTerrain, addWall, addCrate, resetCrate, stepWorld, addPlatform, resetPlatform, drivePlatform, addGlass, resetGlass } from './physics.js';
import { Player } from './player.js';
import { LEVELS, trampolineAt, allowedShapes } from './levels.js';
import { TICK, LIVES } from './config.js';
import { landingPoints, multiplier, streakBonus, streakPercent, livesBonus } from './scoring.js';
import { LIMP_TIME, RESULT_TIME, SHAPES, SHAPE_ORDER, DEFAULT_SHAPE } from './tuning.js';

export function insideZone(feet, z) {
  return feet.every(f => f.x >= z.x && f.x <= z.x + z.w && f.y >= z.y - 0.05 && f.y <= z.y + z.h);
}

export const MODES = ['campaign', 'practice', 'tutorial'];
// practice: how long after an attempt resolves a new press starts the retry (so the press that
// was still down, or a nervous double tap, does not skip the result)
export const RETRY_DELAY = 0.35;

export class Game {
  // shape: the player's chosen shape id (see setShape); it carries across objectives.
  //   this.choice  the player's own choice
  //   this.shape   the shape in play: the choice, unless the objective allows only other shapes
  //                (Phase 5 `shapes`), then the first allowed one. The choice comes back at the
  //                next objective that allows it.
  //
  // mode (Phase 6): 'campaign' (lives, score, the level in order), 'practice' (one objective, no
  // lives, no score; after each attempt it waits for a retry: R or a new press) or 'tutorial'
  // (one objective, no lives; misses and fails respawn as usual; done after one success).
  // objective: the objective to start at (practice and the tutorial play only that one).
  // None of this touches the simulation: the same presses give the same ticks in every mode.
  constructor({ level = LEVELS[0], lives = LIVES, shape = DEFAULT_SHAPE, mode = 'campaign', objective = 0 } = {}) {
    this.level = level;
    this.maxLives = lives;
    this.mode = MODES.includes(mode) ? mode : 'campaign';
    this.startObjective = Math.max(0, Math.min(level.objectives.length - 1, objective | 0));
    this.choice = SHAPES[shape] ? shape : DEFAULT_SHAPE;
    this.shape = this.choice;
    const { world, touching, impacts, glass } = createWorld(level.gravity);
    this.world = world;
    this.touching = touching;
    this.impacts = impacts;
    this.shattered = glass;       // panes broken this tick (physics.js), drained in step()
    const b = level.bounds;
    // terrain first, then the two side walls generated from the bounds (down past killY, so
    // nothing can slip out sideways while falling into a pit)
    for (const t of level.terrain) addTerrain(world, t);
    addWall(world, b.minX, level.killY - 2, b.minX, b.maxY);
    addWall(world, b.maxX, level.killY - 2, b.maxX, b.maxY);
    this.crates = level.crates.map(c => addCrate(world, c));
    this.platforms = (level.platforms || []).map(p => addPlatform(world, p));
    // Phase 8: glass panes (sensors: they break, they never push), in level order
    this.panes = (level.glass || []).map(g => addGlass(world, g));
    this.player = null;
    this.events = [];
    this.restartLevel();
  }

  get objective() { return this.level.objectives[this.index]; }
  // Phase 8: whether the pane with this index is broken
  paneBroken(i) { return !!this.panes[i]?.getUserData().broken; }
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
  get practice() { return this.mode === 'practice'; }
  get tutorial() { return this.mode === 'tutorial'; }
  // practice and the tutorial never cost a life
  get usesLives() { return this.mode === 'campaign'; }

  restartLevel() {
    this.index = this.startObjective;
    this.score = 0;               // base + bonuses (what the HUD shows and the best stores)
    this.baseScore = 0;           // landing points only: stars are judged on this
    this.bonus = { streak: 0, lives: 0 };
    this.streak = 0;              // Perfects in a row in this level attempt
    this.bestStreak = 0;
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
    for (const g of this.panes) resetGlass(g);   // every pane whole again
    this.shattered.length = 0;
    this.clock = 0;               // ticks since this spawn: the platforms' time
    const o = this.objective;
    const allowed = this.allowedShapes;
    this.shape = allowed.includes(this.choice) ? this.choice : allowed[0];
    this.source = trampolineAt(this.level, o.spawn) ? 'trampoline' : 'ground';
    this.player = new Player(this.world, this.touching, o.spawn, o.facing, o.jump, o.trick, this.shape, this.source);
    this.pending = null;
    this.message = null;
    this.retryReady = false;      // practice: the attempt is over and a press retries
    this.outcome = null;          // practice / tutorial: how the last attempt ended
    this.holding = false;         // the press that started this flip is still down
    this.hold = 0;                // ticks that press has been held (crouch included), as tools/solve.mjs counts
    this.pressAt = null;          // ticks after the spawn that press came (solve.mjs's `wait`)
    this.tookOff = false;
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

  // R. Giving up on a flip that has left the ground ends a streak; restarting at the spawn does not.
  restartObjective() {
    if (this.phase !== 'play') return;
    if (this.tookOff && !this.outcome) this.streak = 0;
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
    let pressed = held && !this.prevHeld;
    this.prevHeld = held;
    this.tick++;
    // practice: once the attempt is over, a new press starts the retry (that press only respawns)
    if (this.retryReady && pressed) { this.spawn(); pressed = false; }
    const pl = this.player;
    for (const p of this.platforms) drivePlatform(p, this.clock * TICK, TICK);
    stepWorld(this.world, () => pl.prePhysics());
    this.clock++;
    pl.update(TICK, held, pressed && this.phase === 'play' && !this.pending);
    // falling into a pit: below killY is a fail (limp, then a life is lost and the objective resets)
    if (pl.state !== 'limp' && pl.torso.getPosition().y < this.level.killY) pl.fail('pit');
    for (const c of this.crates) if (c.isActive() && c.getPosition().y < this.level.killY - 2) c.setActive(false);
    for (const e of pl.events.splice(0)) this.handle(e);
    // glass broken this tick: one event per pane, with where it broke and how fast the body was
    // going (for the shards and the sound; nothing in the rules reads it)
    for (const { pane, body } of this.shattered.splice(0)) {
      const p = body.getPosition(), v = body.getLinearVelocity();
      this.emit({ type: 'glass', id: pane.id, x: p.x, y: p.y, vx: v.x, vy: v.y, crate: body.getUserData()?.kind === 'crate' });
    }
    // the hold the solver counts: ticks with the button down from the press that crouched
    if (this.holding) { if (held) this.hold++; else this.holding = false; }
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

  // The end of an attempt outside the campaign: practice waits for a retry, the tutorial and the
  // campaign carry on as given. `then` is what the campaign (and the tutorial) does next.
  resolve(outcome, time, then) {
    if (this.practice) {
      this.outcome = outcome;
      this.emit({ type: 'attemptOver', ...outcome, hold: this.hold, pressAt: this.pressAt });
      this.later(RETRY_DELAY, () => { this.retryReady = true; });
      return;
    }
    if (this.tutorial) { this.outcome = outcome; this.emit({ type: 'attemptOver', ...outcome, hold: this.hold, pressAt: this.pressAt }); }
    this.later(time, then);
  }

  handle(e) {
    if (this.phase !== 'play' || this.outcome && this.practice) return;
    this.emit(e);
    if (e.type === 'crouch') { this.holding = true; this.hold = 0; this.pressAt = this.clock - 1; }
    if (e.type === 'takeoff') this.tookOff = true;
    if (e.type === 'landed') {
      const need = this.objective.minRotation || 0;
      const zone = this.zone;
      if (insideZone(e.feet, zone) && e.rotation < need) {
        // in the zone but not enough rotation (e.g. a single where a double is required)
        this.streak = 0;
        this.emit({ type: 'short', need, rotation: e.rotation });
        this.message = { kind: 'short', need };
        this.resolve({ outcome: 'short', rotation: e.rotation }, RESULT_TIME, () => this.spawn());
      } else if (insideZone(e.feet, zone)) {
        const pl = this.player, shapeMult = pl.shape.multiplier;
        // points: the landing's base points (what the stars are judged on); bonus: the streak's
        this.streak = e.grade === 'perfect' ? this.streak + 1 : 0;
        this.bestStreak = Math.max(this.bestStreak, this.streak);
        const points = landingPoints(e.rotation, e.grade, shapeMult);
        const pct = streakPercent(this.streak), bonus = streakBonus(points, this.streak);
        if (!this.practice) {
          this.baseScore += points;
          this.bonus.streak += bonus;
          this.score += points + bonus;
          this.results.push({ objective: this.index, grade: e.grade, rotation: e.rotation, points, bonus, streak: this.streak, trick: pl.trick.id, shape: pl.shape.id, name: pl.name });
        }
        this.emit({ type: 'complete', grade: e.grade, points, bonus, pct, streak: this.streak, total: points + bonus, trick: e.trick, rotation: e.rotation, mult: multiplier(e.grade), shapeMult, name: pl.name, shape: pl.shape.id });
        this.message = { kind: 'grade', grade: e.grade, points };
        this.resolve({ outcome: 'complete', grade: e.grade, rotation: e.rotation }, RESULT_TIME, () => {
          if (this.tutorial) { this.phase = 'complete'; this.emit({ type: 'tutorialDone' }); }
          else if (this.index + 1 >= this.objectiveCount) {
            this.bonus.lives = livesBonus(this.lives);
            this.score += this.bonus.lives;
            this.phase = 'complete';
            this.emit({ type: 'levelComplete', score: this.score, base: this.baseScore, streakBonus: this.bonus.streak, livesBonus: this.bonus.lives, lives: this.lives });
          } else { this.index++; this.spawn(); }
        });
      } else {
        this.streak = 0;
        this.emit({ type: 'outside' });
        this.message = { kind: 'outside' };
        this.resolve({ outcome: 'outside', rotation: e.rotation }, RESULT_TIME, () => this.spawn());
      }
    } else if (e.type === 'fail') {
      this.streak = 0;
      this.message = { kind: 'fail', reason: e.reason };
      this.resolve({ outcome: 'fail', reason: e.reason, rotation: e.rotation }, LIMP_TIME, () => {
        if (!this.usesLives) { this.spawn(); return; }
        this.lives--;
        this.emit({ type: 'lifeLost', lives: this.lives });
        if (this.lives <= 0) { this.phase = 'failed'; this.emit({ type: 'levelFailed', score: this.score }); }
        else this.spawn();
      });
    }
  }

  drainEvents() { return this.events.splice(0); }
}
