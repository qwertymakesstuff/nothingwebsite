// Phase 7: instant replays. main.js records every body after each game tick into a capped ring
// buffer (Recorder.capture reads positions and angles; it never writes to a body). A Replay plays a
// stretch of that record back in slow motion with its own camera. Nothing is simulated again, so a
// replay is exactly what happened, and the game itself waits (main.js does not step it) until the
// replay ends or is skipped: results, scores, lives and saves are decided before it starts.

import { PARTS } from './ragdoll.js';

export const REPLAY_CAP = 1200;       // ticks kept (20 s at 60 Hz)
export const REPLAY_RATE = 0.35;      // playback speed
export const REPLAY_LEAD = 0.6;       // s of the result shown live before an automatic replay
export const REPLAY_PRE = 12;         // ticks before take-off (the end of the crouch)
export const REPLAY_POST = 40;        // ticks after the landing
export const APEX_RATE = 0.12;        // the brief hold at the top of the flight
export const APEX_HOLD = 0.45;        // s (real time) of that hold
export const REPLAY_ZOOM = 1.45;      // the cinematic camera's zoom
export const EDGE_RATE = 0.7;         // the crouch before take-off and the tail after the landing
export const MAX_AIR = 5.5;           // s: very long flights (low gravity) play a little faster
export const DOUBLE_AT = 700;         // rotation (degrees) that counts as a double

export const PART_NAMES = PARTS.map(p => p.name);
const STATES = ['stand', 'crouch', 'jump', 'air', 'landing', 'done', 'limp'];
const HEAD = 5;                       // tick, serial, facing, state, (spare)

// When an automatic replay plays: in the campaign only, after a landing in the zone of a double or
// more, a Perfect with a streak of 3 or more, or on an objective marked `replay: true` (Phase 8
// setpieces). Never in practice (replays there are on request) or the tutorial; never when auto
// replays are switched off or the player prefers reduced motion.
export function autoReplayWanted({ mode, event, objective, autoReplay = true, reduced = false }) {
  if (mode !== 'campaign' || !event || event.type !== 'complete' || !autoReplay || reduced) return false;
  return objective?.replay === true || event.rotation >= DOUBLE_AT || (event.grade === 'perfect' && event.streak >= 3);
}

export class Recorder {
  constructor(game, cap = REPLAY_CAP) {
    this.cap = cap;
    this.nCrates = game.crates.length;
    this.nPlatforms = game.platforms.length;
    this.stride = HEAD + PART_NAMES.length * 3 + this.nCrates * 4 + this.nPlatforms * 3;
    this.buf = new Float64Array(cap * this.stride);
    this.start = 0;       // ring index of the oldest frame
    this.size = 0;
    this.serial = 0;
    this.player = null;
  }

  // the ring slot of frame i (0 = oldest)
  slot(i) { return ((this.start + i) % this.cap) * this.stride; }

  clear() { this.start = 0; this.size = 0; }

  // Called by main.js after each game.step: reads every body, writes only to the buffer.
  capture(game) {
    const pl = game.player;
    if (pl !== this.player) { this.player = pl; this.serial++; }
    let o;
    if (this.size < this.cap) o = this.slot(this.size++);
    else { o = this.slot(0); this.start = (this.start + 1) % this.cap; }
    const b = this.buf;
    b[o] = game.tick; b[o + 1] = this.serial; b[o + 2] = pl.facing; b[o + 3] = STATES.indexOf(pl.state); b[o + 4] = 0;
    let k = o + HEAD;
    for (const name of PART_NAMES) {
      const body = pl.body.parts[name], p = body.getPosition();
      b[k++] = p.x; b[k++] = p.y; b[k++] = body.getAngle();
    }
    for (const c of game.crates) { const p = c.getPosition(); b[k++] = p.x; b[k++] = p.y; b[k++] = c.getAngle(); b[k++] = c.isActive() ? 1 : 0; }
    for (const q of game.platforms) { const p = q.getPosition(); b[k++] = p.x; b[k++] = p.y; b[k++] = q.getAngle(); }
  }

  tick(i) { return this.buf[this.slot(i)]; }
  serialAt(i) { return this.buf[this.slot(i) + 1]; }
  stateAt(i) { return STATES[this.buf[this.slot(i) + 3]]; }
  facingAt(i) { return this.buf[this.slot(i) + 2]; }

  // the frame index recorded at a game tick, or -1
  indexOf(tick) {
    if (!this.size) return -1;
    const i = tick - this.tick(0);
    return i >= 0 && i < this.size && this.tick(i) === tick ? i : -1;
  }

  // One frame as plain data: { tick, facing, state, parts: { name: {x, y, a} }, crates, platforms }
  frame(i) {
    const o = this.slot(i), b = this.buf;
    const f = { tick: b[o], serial: b[o + 1], facing: b[o + 2], state: STATES[b[o + 3]], parts: {}, crates: [], platforms: [] };
    let k = o + HEAD;
    for (const name of PART_NAMES) { f.parts[name] = { x: b[k], y: b[k + 1], a: b[k + 2] }; k += 3; }
    for (let c = 0; c < this.nCrates; c++) { f.crates.push({ x: b[k], y: b[k + 1], a: b[k + 2], active: b[k + 3] === 1 }); k += 4; }
    for (let c = 0; c < this.nPlatforms; c++) { f.platforms.push({ x: b[k], y: b[k + 1], a: b[k + 2] }); k += 3; }
    return f;
  }

  // A frame between two recorded ones (pos is a fractional frame index), for smooth slow motion.
  // At a whole index it is exactly the recorded frame.
  pose(pos) {
    const i = Math.max(0, Math.min(this.size - 1, Math.floor(pos))), u = Math.min(1, Math.max(0, pos - i));
    const a = this.frame(i);
    if (u === 0 || i + 1 >= this.size || this.serialAt(i + 1) !== a.serial) return a;
    const b = this.frame(i + 1), L = (p, q) => ({ x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u, a: p.a + (q.a - p.a) * u });
    for (const n of PART_NAMES) a.parts[n] = L(a.parts[n], b.parts[n]);
    a.crates = a.crates.map((c, k) => ({ ...L(c, b.crates[k]), active: c.active }));
    a.platforms = a.platforms.map((c, k) => L(c, b.platforms[k]));
    return a;
  }

  // The stretch to replay: from a little before take-off to a little after the end, within the
  // record and within one spawn. null when the take-off is no longer in the buffer.
  segment(takeoffTick, endTick) {
    const t0 = this.indexOf(takeoffTick);
    if (t0 < 0) return null;
    const serial = this.serialAt(t0);
    let from = Math.max(0, t0 - REPLAY_PRE);
    while (from < t0 && this.serialAt(from) !== serial) from++;
    const e = this.indexOf(endTick);
    let to = Math.min(this.size - 1, (e < 0 ? this.size - 1 : e) + REPLAY_POST);
    while (to > t0 && this.serialAt(to) !== serial) to--;
    return to > from ? { from, to } : null;
  }
}

// A playback of frames [from, to] of a Recorder. update(dt) moves the play head by real time;
// every recorded frame in the stretch is shown in order (none is skipped at these speeds).
export class Replay {
  constructor(rec, { from, to }, { touchdownTick = null, reduced = false, rate = REPLAY_RATE } = {}) {
    this.rec = rec;
    this.from = from;
    this.to = to;
    this.pos = from;
    this.rate = rate;
    this.reduced = reduced;
    this.real = 0;
    this.done = false;
    this.hold = 0;
    this.held = false;
    // the apex: the highest point of the torso between take-off and touchdown
    const td = touchdownTick !== null ? rec.indexOf(touchdownTick) : -1;
    this.touchdown = td >= from && td <= to ? td : null;
    let apex = from, best = -Infinity;
    for (let i = from; i <= (this.touchdown ?? to); i++) { const y = rec.frame(i).parts.LowerTorso.y; if (y > best) { best = y; apex = i; } }
    this.apex = apex;
    this.cam = null;
    // the flight proper (take-off to touchdown) plays at the replay rate, or a little faster when
    // it would take longer than MAX_AIR; the lead-in and the tail play at EDGE_RATE
    this.takeoff = Math.min(apex, from + REPLAY_PRE);
    const air = (this.touchdown ?? to) - this.takeoff;
    this.airRate = Math.max(rate, air / (60 * MAX_AIR));
  }

  // the frames per real second right now (slower for a moment at the apex)
  get speed() {
    if (this.hold > 0) return 60 * APEX_RATE;
    const edge = this.pos < this.takeoff || (this.touchdown !== null && this.pos >= this.touchdown + 6);
    return 60 * (edge ? Math.max(EDGE_RATE, this.rate) : this.airRate);
  }

  update(dt) {
    if (this.done) return;
    this.real += dt;
    const before = this.pos;
    this.pos = Math.min(this.to, this.pos + dt * this.speed);
    if (this.hold > 0) this.hold -= dt;
    if (!this.held && before < this.apex && this.pos >= this.apex) { this.held = true; this.hold = APEX_HOLD; }
    this.crossedTouchdown = this.touchdown !== null && before < this.touchdown && this.pos >= this.touchdown;
    if (this.pos >= this.to) this.done = true;
  }

  get pose() { return this.rec.pose(this.pos); }

  // How far into the cinematic look we are (0 at the ends, 1 in the middle): an ease in over the
  // first 0.35 s and out over the last frames, so the camera starts and ends on the live view.
  get blend() {
    if (this.reduced) return 0;
    const ein = Math.min(1, this.real / 0.35), left = (this.to - this.pos) / this.speed;
    const eout = Math.min(1, left / 0.35);
    const e = Math.min(ein, eout);
    return e * e * (3 - 2 * e);
  }

  // The cinematic camera: closer, on the torso with a little lead in the direction of travel, and
  // a gentle drift. live: { x, y } of the game's own camera.
  // frame: { floorY, viewH } keeps the landing surface in view (floorY: the lower of the spawn and
  // the zone; viewH: the view's height in metres at zoom 1).
  camera(live, dt, frame = null) {
    const f = this.pose, t = f.parts.LowerTorso;
    const nxt = this.rec.pose(Math.min(this.to, this.pos + 3)).parts.LowerTorso;
    let y = t.y + 0.35;
    if (frame) y = Math.min(y, frame.floorY + frame.viewH / (2 * REPLAY_ZOOM) - 0.5);
    const target = { x: t.x + (nxt.x - t.x) * 4 + 0.25 * Math.sin(this.real * 0.6), y };
    if (!this.cam) this.cam = { ...target };
    const k = 1 - Math.exp(-dt / 0.25);
    this.cam.x += (target.x - this.cam.x) * k;
    this.cam.y += (target.y - this.cam.y) * k;
    const e = this.blend;
    return { x: live.x + (this.cam.x - live.x) * e, y: live.y + (this.cam.y - live.y) * e, zoom: 1 + (REPLAY_ZOOM - 1) * e };
  }
}
