// Every feel value in one place. NONE of these numbers are original game data: the reference
// research could not extract landing thresholds, pose angles, torques, jump strength or camera
// smoothing, so all of them were chosen for this game and tuned by play-testing and by the
// scripted simulations in tests/music/stick-the-landing.test.mjs.
//
// Angles are in degrees for a player FACING RIGHT (+x). Joint angle = child angle - parent
// angle; positive is counter-clockwise. For a player facing left everything is mirrored in code.

// ── Body ──────────────────────────────────────────────────────────────────────
// Part masses in kg (about 73 kg in total) chosen from rough human proportions. Shapes and sizes
// are in ragdoll.js; densities are derived from these masses.
export const MASS = {
  Head: 5, UpperTorso: 14, MiddleTorso: 10, LowerTorso: 11,
  Arm: 2, Forearm: 1.3, Hand: 0.5,
  Thigh: 8, Calf: 3.7, Foot: 1.2,
};

export const FRICTION = { foot: 1.4, body: 0.6, ground: 0.9, crate: 0.6 };
export const RESTITUTION = 0.0;

// Joint limits [min, max] (degrees, facing right). Head ±45 and lower torso -15..135 are from the
// research; the rest are chosen to look human and keep the ragdoll stable.
export const LIMITS = {
  Neck: [-45, 45],
  Chest: [-40, 25],        // MiddleTorso -> UpperTorso (negative curls the chest forward)
  Belly: [-15, 135],       // MiddleTorso -> LowerTorso (positive folds the body forward)
  Shoulder: [-80, 175],    // UpperTorso -> Arm (positive raises the arm forward)
  Elbow: [-5, 150],
  Wrist: [-40, 40],
  Hip: [-30, 135],         // LowerTorso -> Thigh (positive lifts the knee forward)
  Knee: [-150, 3],         // Thigh -> Calf (negative bends the knee)
  Ankle: [-35, 40],
};

// Motor strength: maximum torque each joint motor may use (N·m) at strength 1.
export const TORQUE = {
  Neck: 90, Chest: 700, Belly: 900, Shoulder: 160, Elbow: 90, Wrist: 25,
  Hip: 1500, Knee: 1500, Ankle: 500,
};

// Each motor is a P-controller: motorSpeed = clamp(GAIN * error, ±MAX_SPEED) (rad/s per rad).
export const MOTOR_GAIN = 16;
export const MOTOR_MAX_SPEED = 18;
export const MOTOR_DEADBAND = 0.6;    // degrees; closer than this the motor just holds
// Limp keeps a little joint friction so the body folds instead of flailing.
export const LIMP_TORQUE = 6;

// Poses: target angles per joint (degrees, facing right) and a strength multiplier for torque.
// speed scales MOTOR_MAX_SPEED for the pose. The crouch is weak, slow and shallow on purpose: it
// reaches its pose and holds it before take-off, so every jump starts from the same state.
export const POSES = {
  Stand:  { strength: 1, angles: { Neck: 0, Chest: 0, Belly: 0, Shoulder: 6, Elbow: 12, Wrist: 0, Hip: 2, Knee: -4, Ankle: 2 } },
  Crouch: { strength: 0.6, speed: 0.5, angles: { Neck: 5, Chest: 0, Belly: 8, Shoulder: -45, Elbow: 20, Wrist: 0, Hip: 45, Knee: -60, Ankle: 22 } },
  Jump:   { strength: 1, angles: { Neck: 0, Chest: 10, Belly: -5, Shoulder: 165, Elbow: 5, Wrist: 0, Hip: -5, Knee: 0, Ankle: -25 } },
  // Phase 3: less compact than Phase 1's tuck (hip 110 / knee -125), so each tick of holding adds
  // less rotation (about 4.5° instead of 7°) and the timing windows are wider.
  Tuck:   { strength: 1, angles: { Neck: -18, Chest: -18, Belly: 28, Shoulder: 58, Elbow: 70, Wrist: 0, Hip: 100, Knee: -112, Ankle: 0 } },
  // Phase 4 shapes. Pike: hips folded, legs straight, hands at the shins. Layout: body straight,
  // a slight arch, arms by the sides.
  Pike:   { strength: 1, angles: { Neck: -12, Chest: -12, Belly: 20, Shoulder: 65, Elbow: 5, Wrist: 0, Hip: 105, Knee: 0, Ankle: -20 } },
  Layout: { strength: 1, angles: { Neck: 0, Chest: 0, Belly: -5, Shoulder: 0, Elbow: 0, Wrist: 0, Hip: -5, Knee: 0, Ankle: -20 } },
  Open:   { strength: 1, angles: { Neck: 0, Chest: 5, Belly: 0, Shoulder: 165, Elbow: 5, Wrist: 0, Hip: 12, Knee: -12, Ankle: 5 } },
  Land:   { strength: 1.6, speed: 0.8, angles: { Neck: 5, Chest: -5, Belly: 15, Shoulder: 80, Elbow: 15, Wrist: 0, Hip: 45, Knee: -60, Ankle: 22 } },
};

// ── Move ──────────────────────────────────────────────────────────────────────
export const CROUCH_TIME = 0.22;      // s in the crouch before take-off
export const JUMP_POSE_TIME = 0.08;   // s the Jump pose is held after take-off before Air
// Take-off: every part gets this velocity change (an impulse of mass * dv) ...
export const JUMP_VY = 5.7;           // m/s up
export const JUMP_VX = 1.15;          // m/s backwards (the direction the backflip travels)
// ... and the middle torso gets an angular impulse (N·m·s) that starts the spin. It is delivered
// as a constant torque over SPIN_TIME: all at once, the light middle torso alone would spin at
// hundreds of rad/s for one step and the joint solver would lose most of the jump.
export const SPIN_IMPULSE = 45;
export const SPIN_TIME = 0.12;
// While tucked, an optional extra torque on the middle torso (N·m), applied only while the button
// is held in the air. Phase 3 set it to 0: it made each held tick worth more rotation the earlier
// it came, which made single-flip windows off drops very narrow. The tuck pose alone now sets how
// much holding speeds the spin.
export const TUCK_TORQUE = 0;

// ── Tricks ────────────────────────────────────────────────────────────────────
// A trick in play is a direction (TRICKS, set by the objective's `trick` field) times a shape
// (SHAPES, chosen by the player). Both are data.
//
// Directions. Signs are relative to the way the player faces:
//   spin    +1 = the torso turns backwards (head toward the back): a backflip; -1 = forwards
//   travel  -1 = the take-off pushes backwards; +1 = forwards
//   poses   which POSES the jump and the released button (open) use
//   jump    default take-off { vy, vx, spin } (vx and spin are magnitudes; the signs give the way)
//   grade   optional: lower fail limits than GRADE where this direction's landings survive less
//           (the Sloppy-limit rule below: at least 90 % of touchdowns inside a limit stay up)
// Every trick uses the same tools: joint motors, the take-off velocity change, the spin impulse
// over SPIN_TIME and (if TUCK_TORQUE > 0) the tuck torque. Nothing else acts on the body in the air.
export const TRICKS = {
  back:  { id: 'back',  name: 'Backflip',   spin: 1,  travel: -1,
           poses: { jump: 'Jump', open: 'Open' }, jump: { vy: JUMP_VY, vx: JUMP_VX, spin: SPIN_IMPULSE } },
  front: { id: 'front', name: 'Front flip', spin: -1, travel: 1,
           poses: { jump: 'Jump', open: 'Open' }, jump: { vy: JUMP_VY, vx: JUMP_VX, spin: SPIN_IMPULSE },
           // over-rotating a front flip pitches you onto your face: 18-21° survived 56 of 59
           // touchdowns, 21-24° only 26 of 39 (Phase 3), so past 21° is a fail
           grade: { sloppyOver: 21 } },
};
export const DEFAULT_TRICK = 'back';

// Shapes: the body held while the button is down.
//   pose        a key of POSES, held while the button is down
//   release     optional: the pose when the button is up (default: the direction's `open`)
//   spinAdd     optional: added to the take-off spin (default or the objective's override), the
//               sum clamped to JUMP_LIMITS.spin
//   grade       optional, per direction: { back: { ... }, front: { ... } } fail limits that
//               replace GRADE / the direction's where this shape's landings survive less
//   multiplier  on the landing points (points = trick score x grade multiplier x this)
//   unlock      total stars (over all levels) needed to choose it
export const SHAPES = {
  tuck:   { id: 'tuck',   name: 'Tuck',   pose: 'Tuck',   spinAdd: 0,  multiplier: 1,   unlock: 0 },
  // Pike: slower than the tuck, so +10 spin brings its windows level with the tuck's (12-15 ticks,
  // 5-8 Perfect). Landing short on a backflip survives less: 30-33° under stayed up 26 of 31 (84 %).
  pike:   { id: 'pike',   name: 'Pike',   pose: 'Pike',   spinAdd: 10, multiplier: 1.1, unlock: 5,
            grade: { back: { sloppyUnder: 30 } } },
  // Layout: straight, so holding barely speeds the spin (about 1.5°/tick backwards, 0.5° forwards,
  // against the tuck's 4.5°): the flip is set at take-off. +30 is the most JUMP_LIMITS allows (75).
  // Too little spin for some step-ups and too much for some drops: see HANDOFF.md.
  layout: { id: 'layout', name: 'Layout', pose: 'Layout', spinAdd: 30, multiplier: 1.25, unlock: 10 },
};
export const SHAPE_ORDER = Object.keys(SHAPES);
export const DEFAULT_SHAPE = 'tuck';

// Per-objective take-off overrides (levels.js `jump: { vy, vx, spin }`) must stay inside these
// limits. They exist so a level can ask for a longer or higher jump (to clear a pit or reach a
// high top), or more spin where a double is required, without touching the global feel above.
// Defaults are JUMP_VY, JUMP_VX, SPIN_IMPULSE.
export const JUMP_LIMITS = {
  vy: [4.8, 6.6],     // m/s up
  vx: [0.6, 2.6],     // m/s backwards
  spin: [35, 75],     // N·m·s (doubles need 55-72 since Phase 3's looser tuck)
};

// ── Phase 5: trampolines, platforms, gravity ──────────────────────────────────
// An objective whose spawn stands on a terrain piece of kind 'trampoline' takes off from the bed:
// the same velocity change as any take-off, with a higher default `vy` and its own vy range (an
// objective's jump.vy is clamped to TRAMPOLINE.vy instead of JUMP_LIMITS.vy; vx and spin keep
// JUMP_LIMITS). Set by measurement: see HANDOFF.md.
export const TRAMPOLINE = { vy: 8.0, limits: { vy: [6.6, 9.0] } };
// Moving platforms: top speed allowed in level data (m/s).
export const PLATFORM_MAX_SPEED = 1.5;
// A level's `gravity` (share of Earth gravity) is clamped to this range.
export const GRAVITY_LIMITS = [0.4, 1.0];

// ── Landing ───────────────────────────────────────────────────────────────────
// Landing grade from the torso's angle when the first foot touches (degrees from upright;
// positive = over-rotated, negative = under-rotated). Boundaries are inclusive.
export const GRADE = {
  perfect: 14,      // Phase 3: was 12
  good: 24,
  sloppyOver: 24,   // over-rotation beyond this lands you on your back: fail (Phase 3: was 28)
  sloppyUnder: 33,  // under-rotation beyond this lands you on your face: fail (Phase 3: was 40)
  // Sloppy limits = where at least 90 % of touchdowns stay up (measured in Phase 3, HANDOFF.md)
};
export const MULTIPLIER = { perfect: 2, good: 1.5, sloppy: 1, fail: 0 };

export const MIN_AIR_TIME = 0.12;     // s after take-off before a foot touch counts as a landing
export const LAND_SETTLE = 0.5;       // s after touchdown the body must stay up to count
export const FALL_TILT = 60;          // degrees of torso tilt during settle that counts as falling
export const AIR_TIMEOUT = 4;         // s in the air before the attempt is abandoned
export const REST_TIME = 0.5;         // s resting on knees / hands (not feet) before it counts as a fall
export const REST_SPEED = 0.6;        // m/s: slower than this counts as resting
export const LIMP_TIME = 1.5;         // s limp after a fail
export const RESULT_TIME = 1.1;       // s the result shows before the next objective / reset

// Balance assist: a capped torque that turns the body toward the pose's torso lean. It is applied
// to the whole body as one rigid rotation (not to a single part, which would just bend a joint).
// Active in Stand / Crouch while a foot is down (cap `max`, with a small deadband so a body at
// rest can sleep) and for the whole Landing state and the pause after a counted landing (cap
// `landMax`). Real bodies balance with ankle
// torque and small steps; this is the stand-in. Capped so a bad landing still falls: without it
// the ragdoll cannot stand at all.
export const ASSIST = { kp: 900, kd: 480, max: 260, landMax: 1500, deadband: 0.75 };
export const TORSO_LEAN = { Stand: -1.5, Crouch: -8, Land: -10 };
// The second half of the balance assist: a capped horizontal force at the pelvis that pulls the
// centre of mass back over the feet (N per m of offset, N per m/s, N). Landing only: standing
// still the torque above is enough, and this force made the feet creep; in the crouch it tipped
// the body backwards.
export const BALANCE = { kp: 2200, kd: 420, max: 520 };

// ── Camera ── (the parallax factor of the background is per theme, in themes.js)
export const CAMERA_SMOOTH_X = 0.14;  // s, exponential follow time constant
export const CAMERA_SMOOTH_Y = 0.22;
