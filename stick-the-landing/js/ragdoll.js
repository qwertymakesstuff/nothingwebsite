// The player's body: 16 rigid parts joined by 15 motorised hinges, built in code from boxes and
// a circle. Measurements are in meters for a 1.82 m tall, 0.34 m wide figure standing with its
// ankles at (0, 0) and facing right; facing left mirrors every x, joint limit and pose angle.
//
// The parts never collide with each other (one negative collision group), only with the world.

import { Vec2, Box, Circle, RevoluteJoint } from '../vendor/planck.mjs';
import { MASS, FRICTION, RESTITUTION, LIMITS, TORQUE, MOTOR_GAIN, MOTOR_MAX_SPEED, MOTOR_DEADBAND, LIMP_TORQUE, POSES } from './tuning.js';

const DEG = Math.PI / 180;
export const PLAYER_GROUP = -1;

// name, mass key, shape, centre (x, y), half width / height or radius, side ('L' far, 'R' near)
export const PARTS = [
  { name: 'Head', mass: 'Head', circle: 0.125, x: 0.01, y: 1.695 },
  { name: 'UpperTorso', mass: 'UpperTorso', hw: 0.17, hh: 0.13, x: 0, y: 1.43 },
  { name: 'MiddleTorso', mass: 'MiddleTorso', hw: 0.14, hh: 0.10, x: 0, y: 1.20 },
  { name: 'LowerTorso', mass: 'LowerTorso', hw: 0.15, hh: 0.11, x: 0, y: 0.99 },
];
for (const s of ['L', 'R']) {
  PARTS.push(
    { name: 'Arm' + s, mass: 'Arm', hw: 0.045, hh: 0.15, x: 0, y: 1.35, side: s },
    { name: 'Forearm' + s, mass: 'Forearm', hw: 0.04, hh: 0.125, x: 0, y: 1.075, side: s },
    { name: 'Hand' + s, mass: 'Hand', hw: 0.035, hh: 0.045, x: 0, y: 0.905, side: s },
    { name: 'Thigh' + s, mass: 'Thigh', hw: 0.07, hh: 0.21, x: 0, y: 0.73, side: s },
    { name: 'Calf' + s, mass: 'Calf', hw: 0.055, hh: 0.22, x: 0, y: 0.30, side: s },
    { name: 'Foot' + s, mass: 'Foot', hw: 0.13, hh: 0.04, x: 0.035, y: 0.04, side: s, foot: true },
  );
}

// joint name (and kind for limits/torque/poses), parent, child, anchor (x, y)
export const JOINTS = [
  { name: 'Neck', kind: 'Neck', a: 'UpperTorso', b: 'Head', x: 0, y: 1.56 },
  { name: 'Chest', kind: 'Chest', a: 'MiddleTorso', b: 'UpperTorso', x: 0, y: 1.30 },
  { name: 'Belly', kind: 'Belly', a: 'MiddleTorso', b: 'LowerTorso', x: 0, y: 1.10 },
];
for (const s of ['L', 'R']) {
  JOINTS.push(
    { name: 'Shoulder' + s, kind: 'Shoulder', a: 'UpperTorso', b: 'Arm' + s, x: 0, y: 1.50 },
    { name: 'Elbow' + s, kind: 'Elbow', a: 'Arm' + s, b: 'Forearm' + s, x: 0, y: 1.20 },
    { name: 'Wrist' + s, kind: 'Wrist', a: 'Forearm' + s, b: 'Hand' + s, x: 0, y: 0.95 },
    { name: 'Hip' + s, kind: 'Hip', a: 'LowerTorso', b: 'Thigh' + s, x: 0, y: 0.94 },
    { name: 'Knee' + s, kind: 'Knee', a: 'Thigh' + s, b: 'Calf' + s, x: 0, y: 0.52 },
    { name: 'Ankle' + s, kind: 'Ankle', a: 'Calf' + s, b: 'Foot' + s, x: 0, y: 0.08 },
  );
}

export const TORSO = new Set(['Head', 'UpperTorso', 'MiddleTorso', 'LowerTorso']);
export const FEET = ['FootL', 'FootR'];

export class Ragdoll {
  // x, y: where the ankles' ground point goes; facing: 1 right, -1 left.
  constructor(world, x, y, facing = 1) {
    this.world = world;
    this.facing = facing;
    this.parts = {};
    this.joints = {};
    this.list = [];
    for (const p of PARTS) {
      const body = world.createBody({ type: 'dynamic', position: new Vec2(x + p.x * facing, y + p.y), angle: 0 });
      const area = p.circle ? Math.PI * p.circle * p.circle : 4 * p.hw * p.hh;
      const shape = p.circle ? new Circle(p.circle) : new Box(p.hw, p.hh);
      body.createFixture(shape, {
        density: MASS[p.mass] / area,
        friction: p.foot ? FRICTION.foot : FRICTION.body,
        restitution: RESTITUTION,
        filterGroupIndex: PLAYER_GROUP,
      });
      body.setUserData({ kind: 'part', part: p.name, def: p });
      this.parts[p.name] = body;
      this.list.push(body);
    }
    for (const j of JOINTS) {
      const [lo, hi] = LIMITS[j.kind];
      const joint = world.createJoint(new RevoluteJoint({
        enableLimit: true,
        lowerAngle: (facing > 0 ? lo : -hi) * DEG,
        upperAngle: (facing > 0 ? hi : -lo) * DEG,
        enableMotor: true,
        maxMotorTorque: TORQUE[j.kind],
        motorSpeed: 0,
      }, this.parts[j.a], this.parts[j.b], new Vec2(x + j.x * facing, y + j.y)));
      this.joints[j.name] = { joint, def: j };
    }
    this.pose = null;
    this.setPose('Stand');
  }

  setPose(name) {
    this.pose = name;
    this.limp = name === 'Limp';
  }

  // Runs the P-controllers once (call before every physics step).
  drive() {
    const pose = POSES[this.pose];
    for (const { joint, def } of Object.values(this.joints)) {
      if (this.limp || !pose) {
        joint.setMotorSpeed(0);
        joint.setMaxMotorTorque(LIMP_TORQUE);
        continue;
      }
      const target = pose.angles[def.kind] * DEG * this.facing;
      const err = target - joint.getJointAngle();
      const max = MOTOR_MAX_SPEED * (pose.speed ?? 1);
      // Inside the deadband the motor holds still at full torque, which is rigid and lets a body
      // at rest fall asleep instead of creeping from tiny corrections.
      const speed = Math.abs(err) < MOTOR_DEADBAND * DEG ? 0 : Math.max(-max, Math.min(max, MOTOR_GAIN * err));
      joint.setMotorSpeed(speed);
      joint.setMaxMotorTorque(TORQUE[def.kind] * pose.strength);
    }
  }

  get torso() { return this.parts.MiddleTorso; }

  totalMass() { return this.list.reduce((m, b) => m + b.getMass(), 0); }

  centerOfMass() {
    let m = 0, x = 0, y = 0;
    for (const b of this.list) { const bm = b.getMass(), c = b.getWorldCenter(); m += bm; x += c.x * bm; y += c.y * bm; }
    return { x: x / m, y: y / m };
  }

  // Applies the same velocity change to every part (impulse = mass * dv).
  addVelocity(dvx, dvy) {
    for (const b of this.list) b.applyLinearImpulse(new Vec2(b.getMass() * dvx, b.getMass() * dvy), b.getWorldCenter(), true);
  }

  hasNaN() {
    return this.list.some(b => { const p = b.getPosition(); return !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(b.getAngle()); });
  }

  destroy() {
    for (const b of this.list) this.world.destroyBody(b);
    this.list = [];
  }
}
