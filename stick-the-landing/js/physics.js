// The planck.js world: static level geometry, loose crates, moving platforms (Phase 5), and
// contact bookkeeping that tells the player which of its parts are touching the world (and, for
// the sound, how hard things hit).

import { World, Vec2, Box, Edge, Polygon } from '../vendor/planck.mjs';
import { GRAVITY, TICK, SUBSTEPS, VELOCITY_ITERATIONS, POSITION_ITERATIONS } from './config.js';
import { FRICTION, GRAVITY_LIMITS, PLATFORM_MAX_SPEED } from './tuning.js';

// gravity: the level's share of Earth gravity (Phase 5: 0.4-1.0, default 1). Only the world's
// gravity changes; nothing else in the tuning scales with it.
export const gravityScale = g => (Number.isFinite(g) ? Math.max(GRAVITY_LIMITS[0], Math.min(GRAVITY_LIMITS[1], g)) : 1);

export function createWorld(gravity = 1) {
  const world = new World({ gravity: new Vec2(0, GRAVITY * gravityScale(gravity)) });
  // touching[partName] = number of contacts between that part and non-player fixtures
  const touching = Object.create(null);
  // impacts: { speed, crate } for each new contact of a body part or crate with something else,
  // speed = the two bodies' relative speed (m/s). Read-only bookkeeping for the sound; the game
  // empties it every tick. It never changes the simulation.
  const impacts = [];
  // glass: panes broken this tick, { pane, body } in the order they broke (Phase 8; game.js
  // drains it every tick). A pane is a sensor: it breaks on the first overlap with a body part or
  // a crate and never pushes back, so contacts with it are left out of everything below.
  const glass = [];
  const isPart = f => f.getBody().getUserData()?.kind === 'part';
  const isCrate = f => f.getBody().getUserData()?.kind === 'crate';
  const isGlass = f => f.isSensor() && f.getBody().getUserData()?.kind === 'glass';
  const shatter = c => {
    const a = c.getFixtureA(), b = c.getFixtureB();
    const pane = isGlass(a) ? a : isGlass(b) ? b : null;
    if (!pane || !c.isTouching()) return;
    const other = pane === a ? b : a, u = pane.getBody().getUserData();
    if (u.broken || !(isPart(other) || isCrate(other))) return;
    u.broken = true;
    glass.push({ pane: u.def, body: other.getBody() });
  };
  const impact = c => {
    if (!c.isTouching()) return;
    const a = c.getFixtureA(), b = c.getFixtureB();
    if (isPart(a) && isPart(b)) return;
    if (!isPart(a) && !isPart(b) && !isCrate(a) && !isCrate(b)) return;
    const va = a.getBody().getLinearVelocity(), vb = b.getBody().getLinearVelocity();
    if (impacts.length < 32) impacts.push({ speed: Math.hypot(va.x - vb.x, va.y - vb.y), crate: isCrate(a) || isCrate(b) });
  };
  const count = (c, d) => {
    if (!c.isTouching() && d > 0) return;
    const a = c.getFixtureA(), b = c.getFixtureB();
    if (isPart(a) && !isPart(b)) { const n = a.getBody().getUserData().part; touching[n] = Math.max(0, (touching[n] || 0) + d); }
    if (isPart(b) && !isPart(a)) { const n = b.getBody().getUserData().part; touching[n] = Math.max(0, (touching[n] || 0) + d); }
  };
  // sensor contacts (glass) never count as touching and never make an impact sound
  const sensor = c => c.getFixtureA().isSensor() || c.getFixtureB().isSensor();
  world.on('begin-contact', c => { if (sensor(c)) { shatter(c); return; } count(c, 1); impact(c); });
  world.on('end-contact', c => { if (!sensor(c)) count(c, -1); });
  return { world, touching, impacts, glass };
}

// One piece of level terrain: a box { x, y, w, h } (x, y = bottom-left corner) or a convex
// polygon { points: [[x, y], ...] } listed counter-clockwise.
export function addTerrain(world, t) {
  if (!t.points) return addSolid(world, t);
  const body = world.createBody({ type: 'static' });
  body.createFixture(new Polygon(t.points.map(([x, y]) => new Vec2(x, y))), { friction: FRICTION.ground });
  body.setUserData({ kind: 'solid', def: t });
  return body;
}

// Static axis-aligned box; x, y is the bottom-left corner.
export function addSolid(world, s) {
  const body = world.createBody({ type: 'static', position: new Vec2(s.x + s.w / 2, s.y + s.h / 2) });
  body.createFixture(new Box(s.w / 2, s.h / 2), { friction: FRICTION.ground });
  body.setUserData({ kind: 'solid', def: s });
  return body;
}

export function addWall(world, x1, y1, x2, y2) {
  const body = world.createBody({ type: 'static' });
  body.createFixture(new Edge(new Vec2(x1, y1), new Vec2(x2, y2)), { friction: FRICTION.ground });
  body.setUserData({ kind: 'wall' });
  return body;
}

// ── Glass (Phase 8) ───────────────────────────────────────────────────────────
// A pane { id, x, y, w, h } (x, y = bottom-left; a skylight is wide and thin, a window tall and
// thin) is a static sensor: no collision response, so a body passes through it exactly as if it
// were not there. createWorld's listener marks it broken at the first overlap with a body part or
// a crate (crates pass through too). resetGlass makes it whole again (every spawn).
export function addGlass(world, g) {
  const body = world.createBody({ type: 'static', position: new Vec2(g.x + g.w / 2, g.y + g.h / 2) });
  body.createFixture(new Box(g.w / 2, g.h / 2), { isSensor: true });
  body.setUserData({ kind: 'glass', def: g, broken: false });
  return body;
}
export function resetGlass(body) { body.getUserData().broken = false; }

export function addCrate(world, c) {
  const body = world.createBody({ type: 'dynamic', position: new Vec2(c.x, c.y + c.size / 2), angle: 0 });
  body.createFixture(new Box(c.size / 2, c.size / 2), { density: c.density ?? 60, friction: FRICTION.crate });
  body.setUserData({ kind: 'crate', def: c });
  return body;
}

export function resetCrate(body) {
  const c = body.getUserData().def;
  body.setTransform(new Vec2(c.x, c.y + c.size / 2), 0);
  body.setLinearVelocity(new Vec2(0, 0));
  body.setAngularVelocity(0);
  if (!body.isActive()) body.setActive(true);
  body.setAwake(true);
}

// ── Moving platforms (Phase 5) ────────────────────────────────────────────────
// A platform { id, x, y, w, h, to: { x, y }, speed, pause } is a kinematic box that starts with its
// bottom-left corner at (x, y), travels to `to` and back, forever: it waits `pause` s at each end
// and moves with a smooth (half-cosine) speed profile whose top speed is `speed` m/s. Its
// position is a pure function of the time since the objective's spawn (platformOffset), and the
// body is moved only by setting its velocity each tick (drivePlatform), never by teleporting.
// resetPlatform puts it back at the start on every respawn.
export function platformCycle(p) {
  const d = Math.hypot(p.to.x - p.x, p.to.y - p.y);
  const speed = Math.min(Math.max(p.speed || 0, 0.05), PLATFORM_MAX_SPEED);   // clamped (tuning.js)
  const move = d > 0 ? (Math.PI * d) / (2 * speed) : 0;      // s for one way at top speed `speed`
  const pause = p.pause || 0;
  return { d, move, pause, period: 2 * (move + pause) };
}

// Displacement { x, y } from the start at time t (s).
export function platformOffset(p, t) {
  const { move, pause, period } = platformCycle(p);
  if (!period) return { x: 0, y: 0 };
  let u = ((t % period) + period) % period, k;
  if (u < pause) k = 0;
  else if ((u -= pause) < move) k = (1 - Math.cos(Math.PI * u / move)) / 2;
  else if ((u -= move) < pause) k = 1;
  else { u -= pause; k = (1 + Math.cos(Math.PI * u / move)) / 2; }
  return { x: (p.to.x - p.x) * k, y: (p.to.y - p.y) * k };
}

export function addPlatform(world, p) {
  const body = world.createBody({ type: 'kinematic', position: new Vec2(p.x + p.w / 2, p.y + p.h / 2) });
  body.createFixture(new Box(p.w / 2, p.h / 2), { friction: FRICTION.ground });
  body.setUserData({ kind: 'platform', def: p });
  return body;
}

export function resetPlatform(body) {
  const p = body.getUserData().def;
  body.setTransform(new Vec2(p.x + p.w / 2, p.y + p.h / 2), 0);
  body.setLinearVelocity(new Vec2(0, 0));
  body.setAngularVelocity(0);
  body.setAwake(true);
}

// Sets the velocity that carries the platform to where it should be one tick after time t.
// (Correcting toward the exact path each tick keeps it from drifting; it is still only a velocity.)
export function drivePlatform(body, t, dt) {
  const p = body.getUserData().def, o = platformOffset(p, t + dt), c = body.getPosition();
  body.setLinearVelocity(new Vec2((p.x + p.w / 2 + o.x - c.x) / dt, (p.y + p.h / 2 + o.y - c.y) / dt));
}

// One 60 Hz tick: SUBSTEPS physics steps, calling before() ahead of each (to run the motors).
export function stepWorld(world, before) {
  const h = TICK / SUBSTEPS;
  for (let i = 0; i < SUBSTEPS; i++) {
    before?.(h);
    world.step(h, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }
}
