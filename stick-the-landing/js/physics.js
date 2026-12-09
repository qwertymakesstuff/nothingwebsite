// The planck.js world: static level geometry, loose crates, and contact bookkeeping that tells the
// player which of its parts are touching the world (and, for the sound, how hard things hit).

import { World, Vec2, Box, Edge, Polygon } from '../vendor/planck.mjs';
import { GRAVITY, TICK, SUBSTEPS, VELOCITY_ITERATIONS, POSITION_ITERATIONS } from './config.js';
import { FRICTION } from './tuning.js';

export function createWorld() {
  const world = new World({ gravity: new Vec2(0, GRAVITY) });
  // touching[partName] = number of contacts between that part and non-player fixtures
  const touching = Object.create(null);
  // impacts: { speed, crate } for each new contact of a body part or crate with something else,
  // speed = the two bodies' relative speed (m/s). Read-only bookkeeping for the sound; the game
  // empties it every tick. It never changes the simulation.
  const impacts = [];
  const isPart = f => f.getBody().getUserData()?.kind === 'part';
  const isCrate = f => f.getBody().getUserData()?.kind === 'crate';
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
  world.on('begin-contact', c => { count(c, 1); impact(c); });
  world.on('end-contact', c => count(c, -1));
  return { world, touching, impacts };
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

// One 60 Hz tick: SUBSTEPS physics steps, calling before() ahead of each (to run the motors).
export function stepWorld(world, before) {
  const h = TICK / SUBSTEPS;
  for (let i = 0; i < SUBSTEPS; i++) {
    before?.(h);
    world.step(h, VELOCITY_ITERATIONS, POSITION_ITERATIONS);
  }
}
