// The player's state machine: Stand -> Crouch -> Jump -> Air -> Landing -> (Stand | Limp).
// It picks the ragdoll's pose, applies the take-off impulses, measures rotation and judges the
// landing. No DOM, no canvas: the Node tests drive it directly.

import { Vec2 } from '../vendor/planck.mjs';
import { Ragdoll, TORSO, FEET } from './ragdoll.js';
import * as T from './tuning.js';
import { landingOffset, gradeLanding, gradeLimits, trickScore } from './scoring.js';

const DEG = Math.PI / 180;
const wrap = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };

// The direction for an objective's `trick` field (unknown or missing: the backflip).
export function trickFor(id) { return T.TRICKS[id] || T.TRICKS[T.DEFAULT_TRICK]; }
// The shape for a player's choice (unknown or missing: the tuck).
export function shapeFor(id) { return T.SHAPES[id] || T.SHAPES[T.DEFAULT_SHAPE]; }
// What the HUD calls a direction x shape: "Tuck backflip", "Layout front flip".
export const trickName = (trick, shape) => `${shape.name} ${trick.name.toLowerCase()}`;

// The take-off for one objective: the direction's defaults from tuning.js, with any per-objective
// overrides from the level data clamped to T.JUMP_LIMITS, then the shape's spin adjustment
// (clamped again). source 'trampoline' (Phase 5: the spawn stands on a trampoline bed) takes
// vy from T.TRAMPOLINE instead; vx and spin are the same either way.
export function jumpParams(over = {}, trick = trickFor(), shape = shapeFor(), source = 'ground') {
  const clamp = (v, [lo, hi], d) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  over = over || {};
  const spin = clamp(over.spin, T.JUMP_LIMITS.spin, trick.jump.spin);
  const bed = source === 'trampoline';
  return {
    vy: bed ? clamp(over.vy, T.TRAMPOLINE.limits.vy, T.TRAMPOLINE.vy) : clamp(over.vy, T.JUMP_LIMITS.vy, trick.jump.vy),
    vx: clamp(over.vx, T.JUMP_LIMITS.vx, trick.jump.vx),
    spin: shape.spinAdd ? clamp(spin + shape.spinAdd, T.JUMP_LIMITS.spin, spin) : spin,
  };
}

export class Player {
  // source: 'ground' or 'trampoline' (what the take-off pushes off; see jumpParams)
  constructor(world, touching, spawn, facing, jump = undefined, trick = undefined, shape = undefined, source = 'ground') {
    this.world = world;
    this.touching = touching;
    this.facing = facing;          // 1 = facing right
    this.trick = typeof trick === 'object' && trick ? trick : trickFor(trick);
    // world-space signs: spinDir +1 = counter-clockwise (a backflip facing right, a front flip
    // facing left); travelDir +1 = the take-off pushes toward +x
    this.spinDir = this.trick.spin * facing;
    this.travelDir = this.trick.travel * facing;
    this.body = new Ragdoll(world, spawn.x, spawn.y, facing);
    this.jumpOver = jump;
    this.source = source;
    this.setShape(shape, true);
    this.state = 'stand';
    this.time = 0;                 // seconds in the current state
    this.held = false;
    this.takeoffAngle = 0;
    this.rotation = 0;             // degrees rotated in the flip direction since take-off
    this.airTime = 0;
    this.touchdown = null;         // { offset, grade, rotation } at the first foot touch
    this.lastOffset = null;
    this.events = [];
  }

  // The shape can change only while standing at the spawn (before the crouch). Returns whether
  // it changed.
  setShape(shape, force = false) {
    if (!force && this.state !== 'stand') return false;
    this.shape = typeof shape === 'object' && shape ? shape : shapeFor(shape);
    this.jump = jumpParams(this.jumpOver, this.trick, this.shape, this.source);
    this.name = trickName(this.trick, this.shape);
    return true;
  }

  get torso() { return this.body.torso; }
  restingOnSomething() {
    if (!Object.values(this.touching).some(n => n > 0)) return false;
    let m = 0, vx = 0, vy = 0;
    for (const b of this.body.list) { const v = b.getLinearVelocity(), bm = b.getMass(); m += bm; vx += v.x * bm; vy += v.y * bm; }
    return Math.hypot(vx / m, vy / m) < T.REST_SPEED;
  }
  feetDown() { return FEET.some(f => this.touching[f] > 0); }
  bothFeetDown() { return FEET.every(f => this.touching[f] > 0); }
  torsoHit() { for (const n of TORSO) if (this.touching[n] > 0) return n; return null; }
  // Torso angle from upright in degrees, positive = rotated in the flip direction.
  tiltDeg() { return wrap(this.torso.getAngle()) / DEG * this.spinDir; }

  go(state, pose) {
    this.state = state;
    this.time = 0;
    if (pose) this.body.setPose(pose);
  }

  // Called before every physics substep.
  prePhysics() {
    this.body.drive();
    const t = this.torso;
    const lean = T.TORSO_LEAN[this.body.pose];
    // 'done' (a landing that has already counted, shown until the next objective) keeps the
    // landing's support, so the player stays in the landing crouch instead of toppling while
    // standing up during the result pause. Nothing is judged in 'done'.
    const held = this.state === 'landing' || this.state === 'done';
    if (lean !== undefined && (held || ((this.state === 'stand' || this.state === 'crouch') && this.feetDown()))) {
      const firm = held;
      const max = firm ? T.ASSIST.landMax : T.ASSIST.max;
      let err = lean * DEG * this.facing - wrap(t.getAngle());
      // standing still: leave small errors alone so the assist never pushes against a body at rest
      if (!firm) err = Math.sign(err) * Math.max(0, Math.abs(err) - T.ASSIST.deadband * DEG);
      const tq = Math.max(-max, Math.min(max, T.ASSIST.kp * err - T.ASSIST.kd * t.getAngularVelocity()));
      if (Math.abs(tq) > 0.5) this.wholeBodyTorque(tq);
      if (held) this.balance(T.BALANCE.max);
    }
    if ((this.state === 'jump' || this.state === 'air') && this.airTime < T.SPIN_TIME) t.applyTorque(this.jump.spin / T.SPIN_TIME * this.spinDir, true);
    if (this.state === 'air' && this.held && T.TUCK_TORQUE) t.applyTorque(T.TUCK_TORQUE * this.spinDir, true);
  }

  // Applies a torque to the whole body as one rigid rotation about its centre of mass (each part
  // gets its share of force and torque), so the joints are not wrenched by it.
  wholeBodyTorque(tq) {
    const com = this.body.centerOfMass();
    let I = 0;
    for (const b of this.body.list) { const c = b.getWorldCenter(), dx = c.x - com.x, dy = c.y - com.y; I += b.getInertia() + b.getMass() * (dx * dx + dy * dy); }
    const alpha = tq / I;
    for (const b of this.body.list) {
      const c = b.getWorldCenter(), dx = c.x - com.x, dy = c.y - com.y, m = b.getMass();
      b.applyForce(new Vec2(-m * alpha * dy, m * alpha * dx), c, true);
      b.applyTorque(b.getInertia() * alpha, true);
    }
  }

  // Pulls the centre of mass horizontally toward the middle of the feet (capped).
  balance(max) {
    let m = 0, x = 0, vx = 0;
    for (const b of this.body.list) { const bm = b.getMass(); m += bm; x += b.getWorldCenter().x * bm; vx += b.getLinearVelocity().x * bm; }
    x /= m; vx /= m;
    const support = FEET.reduce((s, f) => s + this.body.parts[f].getWorldCenter().x, 0) / FEET.length;
    const f = Math.max(-max, Math.min(max, T.BALANCE.kp * (support - x) - T.BALANCE.kd * vx));
    const pelvis = this.body.parts.LowerTorso;
    pelvis.applyForce(new Vec2(f, 0), pelvis.getWorldCenter(), true);
  }

  // Called once per 60 Hz tick, after physics. held: button down; pressed: went down this tick.
  update(dt, held, pressed) {
    this.held = held;
    this.time += dt;
    const ev = e => this.events.push(e);
    if (this.state !== 'stand' && this.state !== 'crouch' && this.state !== 'limp' && this.state !== 'done') {
      this.rotation = (this.torso.getAngle() - this.takeoffAngle) / DEG * this.spinDir;
    }
    switch (this.state) {
      case 'stand':
        if (pressed) { this.go('crouch', 'Crouch'); ev({ type: 'crouch', trick: this.trick.id, shape: this.shape.id }); }
        break;
      case 'crouch':
        if (this.time >= T.CROUCH_TIME) {
          this.takeoffAngle = this.torso.getAngle();
          this.rotation = 0;
          this.airTime = 0;
          this.touchdown = null;
          this.restTime = 0;
          this.body.addVelocity(this.travelDir * this.jump.vx, this.jump.vy);
          this.go('jump', this.trick.poses.jump);
          ev({ type: 'takeoff', trick: this.trick.id, shape: this.shape.id, source: this.source });
        }
        break;
      case 'jump':
      case 'air': {
        this.airTime += dt;
        if (this.state === 'jump' && this.time >= T.JUMP_POSE_TIME) this.go('air');
        if (this.state === 'air') this.body.setPose(held ? this.shape.pose : (this.shape.release || this.trick.poses.open));
        const hit = this.airTime > T.MIN_AIR_TIME ? this.torsoHit() : null;
        if (hit) { this.fail('crash', hit); break; }
        if (this.airTime > T.MIN_AIR_TIME && this.feetDown()) {
          const offset = landingOffset(this.tiltDeg());
          const grade = gradeLanding(offset, gradeLimits(this.trick, this.shape));
          this.lastOffset = offset;
          this.touchdown = { offset, grade, rotation: this.rotation, trick: trickScore(this.rotation), trickId: this.trick.id, shape: this.shape.id };
          // how hard the feet came down (m/s, the hips' speed), for the landing sound only
          const v = this.body.parts.LowerTorso.getLinearVelocity();
          ev({ type: 'touchdown', ...this.touchdown, impact: Math.hypot(v.x, v.y) });
          if (grade === 'fail') { this.fail(offset > 0 ? 'over' : 'under'); break; }
          this.go('landing', 'Land');
          break;
        }
        // came to rest on knees, hands or a crate without the feet down: that's a fall
        if (this.airTime > T.MIN_AIR_TIME && this.restingOnSomething()) this.restTime += dt; else this.restTime = 0;
        if (this.restTime > T.REST_TIME) { this.fail('fell'); break; }
        if (this.airTime > T.AIR_TIMEOUT) this.fail('lost');
        break;
      }
      case 'landing': {
        const hit = this.torsoHit();
        if (hit) { this.fail('crash', hit); break; }
        if (Math.abs(this.tiltDeg()) > T.FALL_TILT) { this.fail('fell'); break; }
        if (this.time >= T.LAND_SETTLE && this.feetDown()) {
          this.go('done');            // keeps the Land pose (see prePhysics)
          ev({ type: 'landed', ...this.touchdown, feet: this.feetPositions() });
        } else if (this.time >= T.LAND_SETTLE + 1) this.fail('fell');
        break;
      }
      case 'limp':
      case 'done':
        break;
    }
  }

  fail(reason, part = null) {
    this.go('limp', 'Limp');
    this.events.push({ type: 'fail', reason, part, rotation: this.rotation, touchdown: this.touchdown });
  }

  feetPositions() {
    return FEET.map(f => { const p = this.body.parts[f].getWorldCenter(); return { x: p.x, y: p.y }; });
  }

  // The point the camera follows: under the hips, at roughly foot level when standing.
  anchor() {
    const p = this.body.parts.LowerTorso.getWorldCenter();
    return { x: p.x, y: p.y - 0.99 };
  }

  destroy() { this.body.destroy(); }
}
