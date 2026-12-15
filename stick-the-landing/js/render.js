// Canvas 2D drawing: the layered background (scenery.js), terrain, crates, the finish zone, the
// player and the flip effects (effects.js). Everything is drawn in code. Colours and the background
// come from the level's theme (themes.js); the player's colours from the outfit. Bodies are drawn
// between their last two physics states (interpolated) so motion is smooth at any refresh rate.
//
// Phase 7: the renderer only reads the game. During a replay (replay.js) every body is drawn from
// the recorded frame instead (this.pose), with the replay's own camera; the live camera is left
// as it was, so the view picks up exactly where it stopped.
//
// Draw order: sky and parallax layers -> pits, zone fill, terrain, platforms, crates -> the
// light's grade wash (High) -> zone lines and flag, motion trail, player, effects -> weather ->
// foreground silhouettes (faded near the player, the spawn, the zone and the pits).
//
// Phase 8 (buildings.js): a building's room (back wall, lamps, furniture) is drawn after the pits,
// behind the terrain; after the crates come the facades (at their fade opacity), the panes (whole
// or broken) and the shards. Glass and shards are drawn from the game (live) or from the replay
// frame's pane bits and the recorded breaks, so a replay shows exactly what happened.

import { VIEW_W, VIEW_H, CAMERA_OFFSET_Y } from './config.js';
import { CAMERA_SMOOTH_X, CAMERA_SMOOTH_Y } from './tuning.js';
import { THEMES, COMMON } from './themes.js';
import { surfaceY } from './levels.js';
import { OUTFITS } from './outfits.js';
import { portraitFrame, portraitCameraY } from './framing.js';
import { Scenery, mix } from './scenery.js';
import { Effects, HARD_LANDING } from './effects.js';
import { drawInterior, drawFacade, drawPane, drawBrokenPane, drawShards, shardsAt, breakFromRecord, fadeTarget, easeFade, SHARDS } from './buildings.js';

// The skin is the same in every outfit; the rest comes from the outfit (outfits.js, Phase 6).
const SKIN = { skin: '#f2c6a0', skinDark: '#d9a47c', sole: '#30333a' };
let COLORS = { ...SKIN, ...OUTFITS[0] };

// part name -> [fill, fill for the far side], for the outfit worn
const partColors = C => ({
  Head: [C.skin], UpperTorso: [C.hoodie], MiddleTorso: [C.hoodie], LowerTorso: [C.pants],
  Arm: [C.hoodie, C.hoodieDark], Forearm: [C.hoodie, C.hoodieDark], Hand: [C.skin, C.skinDark],
  Thigh: [C.pants, C.pantsDark], Calf: [C.pants, C.pantsDark], Foot: [C.shoe, C.shoeDark],
});
let PART_COLORS = partColors(COLORS);
const FAR = ['ArmL', 'ForearmL', 'HandL', 'ThighL', 'CalfL', 'FootL'];
const MID = ['LowerTorso', 'MiddleTorso', 'UpperTorso', 'Head'];
const NEAR = ['ThighR', 'CalfR', 'FootR', 'ArmR', 'ForearmR', 'HandR'];
const DRAW_ORDER = [...FAR, ...MID, ...NEAR];

const lerpAngle = (a, b, t) => a + (b - a) * t;

function interp(body, alpha) {
  const u = body.getUserData();
  const p = u.prev, c = u.cur;
  if (!p || !c) { const q = body.getPosition(); return { x: q.x, y: q.y, a: body.getAngle() }; }
  return { x: p.x + (c.x - p.x) * alpha, y: p.y + (c.y - p.y) * alpha, a: lerpAngle(p.a, c.a, alpha) };
}

// Looks for World 2's pieces in themes that do not set their own (solids.trampoline / mover).
const TRAMPOLINE_LOOK = { fill: '#cfd6e3', edge: '#3d4b66', bed: '#1d2333' };
const BUILDING_LOOK = { facade: '#c9d3df', trim: '#8e9cb0', pane: '#7fa6c9', lit: '#fff1c8', back: '#efe6d6', floor: '#b79f80', light: '#fff6dc', prop: '#d86a4a', propEdge: '#7a3524', glass: 'rgba(190, 225, 255, 0.38)', glassEdge: 'rgba(240, 250, 255, 0.9)' };
const PLATFORM_LOOK = { fill: '#7f8aa0', edge: '#4c5568', pattern: 'girder', stripe: '#ffd23f' };

// an offscreen canvas for the caches
const browserCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// Low quality draws at most this many canvas pixels per CSS pixel (High: 2). The framing is in
// canvas pixels throughout, so only the sharpness changes.
export const LOW_DPR = 1.5;

export class Renderer {
  // opts.makeCanvas: offscreen canvases (tests pass a stub)
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.scenery = new Scenery(opts.makeCanvas || browserCanvas);
    this.fx = new Effects();
    this.quality = 'high';      // 'high' | 'low' (settings.js display settings)
    this.reduced = false;       // prefers-reduced-motion: no shake, no automatic replays
    this.replay = null;         // a Replay while one plays (main.js)
    this.recorder = null;       // the Recorder, for the motion trail
    this.pose = null;           // the replay frame being drawn
    this.view = null;           // the last frame's view (camera, scale), for tests and effects
    this.cam = { x: 0, y: 0, snap: true };
    this.debug = false;
    this.layers = null;
    this.themeKey = null;
    this.outfit = OUTFITS[0].id;
    // Portrait (Phase 6): the HUD band's height in CSS pixels (set by main.js); the world is drawn
    // below it, in a frame from framing.js.
    this.insetTop = 0;
    this.portrait = false;
    this.frame = null;
    this.frameKey = null;
    this.cy = 0;           // canvas y of the camera's centre
    // Phase 8: facade opacities by level and building id, the breaks of the current spawn (live)
    // and of the replay playing
    this.fades = new Map();
    this.breaks = [];
    this.breakPlayer = null;
    this.replayBreaks = null;
  }

  // Colours only: the outfit's palette for the player.
  setOutfit(outfit) {
    if (!outfit || outfit.id === this.outfit) return;
    this.outfit = outfit.id;
    COLORS = { ...SKIN, ...outfit };
    PART_COLORS = partColors(COLORS);
  }

  // The theme's scene: generated once from its fixed seed (backdrop.js), painted by scenery.js.
  setTheme(key) {
    if (this.themeKey !== key) { this.themeKey = key; this.theme = THEMES[key] || THEMES.yard; this.fx.reset(); }
    this.scenery.setTheme(this.theme, this.quality);
  }

  setQuality(q) { this.quality = q === 'low' ? 'low' : 'high'; this.fx.quality = this.quality; if (this.theme) this.scenery.setTheme(this.theme, this.quality); }
  setReduced(on) { this.reduced = !!on; this.fx.reduced = this.reduced; }
  get high() { return this.quality === 'high'; }

  // A body's position: from the replay frame while one plays, else interpolated live.
  // key: a part name, 'c<i>' (crate) or 'p<i>' (platform)
  at(body, key, alpha) {
    if (this.pose) {
      if (/^c\d+$/.test(key)) return this.pose.crates[+key.slice(1)];
      if (/^p\d+$/.test(key)) return this.pose.platforms[+key.slice(1)];
      return this.pose.parts[key];
    }
    return interp(body, alpha);
  }

  // The zone as drawn: on a moving platform during a replay it follows the recorded platform.
  zoneOf(game) {
    const z = game.objective.finish;
    if (!this.pose || !z.on) return game.zone;
    const i = game.platforms.findIndex(b => b.getUserData().def.id === z.on);
    if (i < 0) return game.zone;
    const d = game.platforms[i].getUserData().def, c = this.pose.platforms[i];
    return { ...z, x: z.x + c.x - (d.x + d.w / 2), y: z.y + c.y - (d.y + d.h / 2) };
  }

  // Sizes the canvas to its CSS box at device resolution.
  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality === 'low' ? LOW_DPR : 2);   // Low: fewer pixels, same framing
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    // Landscape (and desktop): the 16:9 frame, 11.8 m wide, exactly as before. Portrait: the
    // frame from framing.js in the area below the HUD band.
    this.portrait = h > w;
    this.dpr = dpr;
    if (!this.portrait) { this.scale = w / VIEW_W; this.cy = h / 2; this.frame = null; return; }
    const inset = Math.min(h * 0.4, Math.max(0, this.insetTop * dpr));
    this.usable = { top: inset, h: h - inset };
    this.cy = inset + (h - inset) / 2;
  }

  // The portrait frame for the objective being played (cached per objective and screen shape).
  portraitFrameFor(game) {
    const { width: w } = this.canvas, aspect = w / this.usable.h;
    const key = `${game.level.id}|${game.index}|${aspect.toFixed(3)}`;
    if (this.frameKey !== key) {
      this.frameKey = key;
      const changed = !this.frame;
      this.frame = portraitFrame(game.level, game.objective, aspect);
      if (changed) this.cam.snap = true;
    }
    this.scale = w / this.frame.w;
    return this.frame;
  }

  snapCamera() { this.cam.snap = true; }

  updateCamera(game, alpha, dt) {
    const lt = game.player.body.parts.LowerTorso;
    const p = interp(lt, alpha);
    if (this.portrait) {
      // still sideways on the objective's frame; up for a high flight, down into a pit
      const f = this.portraitFrameFor(game);
      const ty = portraitCameraY(f, p.y, game.level.killY);
      if (this.cam.snap) { this.cam.x = f.cx; this.cam.y = ty; this.cam.snap = false; return; }
      const kx = 1 - Math.exp(-dt / CAMERA_SMOOTH_X), ky = 1 - Math.exp(-dt / CAMERA_SMOOTH_Y);
      this.cam.x += (f.cx - this.cam.x) * kx;
      this.cam.y += (ty - this.cam.y) * ky;
      return;
    }
    const tx = p.x;
    let ty = p.y - 0.99 + CAMERA_OFFSET_Y;
    // Frame the landing zone too: lower the view until the zone's surface is in it, as long as
    // the player's head stays on screen (on a 4 m drop the zone would otherwise be out of sight).
    const z = game.zone;
    ty = Math.max(Math.min(ty, z.y - 0.35 + VIEW_H / 2), p.y - 0.99 + 2.4 - VIEW_H / 2);
    const b = game.level.bounds;
    const clampX = x => Math.max(b.minX + VIEW_W / 2, Math.min(b.maxX - VIEW_W / 2, x));
    // don't follow a fall into a pit all the way down: stop with the pit's bottom in view
    const clampY = y => Math.max(game.level.killY + VIEW_H / 2 - 1.2, y);
    if (this.cam.snap) { this.cam.x = clampX(tx); this.cam.y = clampY(ty); this.cam.snap = false; return; }
    const kx = 1 - Math.exp(-dt / CAMERA_SMOOTH_X), ky = 1 - Math.exp(-dt / CAMERA_SMOOTH_Y);
    this.cam.x = clampX(this.cam.x + (tx - this.cam.x) * kx);
    this.cam.y = clampY(this.cam.y + (ty - this.cam.y) * ky);
  }

  // world -> canvas pixels
  sx(x) { return (x - this.cam.x) * this.scale + this.canvas.width / 2; }
  sy(y) { return this.cy - (y - this.cam.y) * this.scale; }

  draw(game, alpha, dt) {
    this.resize();
    this.setTheme(game.level.theme);
    this.updateCamera(game, alpha, dt);      // the live camera, exactly as before (frozen in a replay)
    const { ctx, canvas } = this;
    const W = canvas.width, H = canvas.height;
    let cam = this.cam, zoom = 1;
    if (this.replay) {
      this.pose = this.replay.pose;
      const z = this.zoneOf(game);
      const c = this.replay.camera(this.cam, dt, { floorY: Math.min(z.y, game.objective.spawn.y), viewH: (canvas.height / this.scale) });
      cam = c; zoom = c.zoom;
      if (this.replay.crossedTouchdown) this.landingDust(game, this.pose.parts, this.replay.impact || 4);
    } else this.pose = null;
    this.fx.update(dt);
    const sh = this.fx.offset, s = this.scale * zoom;
    const v = { W, H, s, zoom, camX: cam.x + sh.x, camY: cam.y + sh.y, cy: this.cy, t: performance.now() / 1000, dpr: this.dpr || 1 };
    this.view = v;
    this.scenery.texScale = this.scale;      // texture tiles at their on-screen size (unzoomed)
    const world = () => ctx.setTransform(s, 0, 0, -s, W / 2 - v.camX * s, this.cy + v.camY * s);

    this.scenery.drawBack(ctx, v);
    ctx.save();
    world();
    this.drawPits(game);
    const buildings = game.level.buildings || [];
    if (buildings.length) this.updateFades(game, alpha, dt, buildings);
    for (const b of buildings) drawInterior(ctx, b, this.buildingLook, this.high);
    this.drawZoneBack(game);
    this.drawLevel(game);
    this.drawPlatforms(game, alpha);
    game.crates.forEach((c, i) => { if (this.pose ? this.pose.crates[i].active : c.isActive()) this.drawCrate(c, alpha, 'c' + i); });
    if (buildings.length || game.panes?.length) this.drawBuildings(game, alpha, buildings);
    const grade = this.theme.scene?.light?.grade;
    if (this.high && grade) { // the light's colour wash over the scene (not the zone or the player)
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const key = `${W}x${H}|${grade}`;
      if (!this.gradeCache || this.gradeCache.key !== key) {   // drawn once per size, then copied
        const cv = this.scenery.makeCanvas(W, H), g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, H);
        gr.addColorStop(0, grade[0]); gr.addColorStop(1, grade[1]);
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
        this.gradeCache = { key, canvas: cv };
      }
      ctx.drawImage(this.gradeCache.canvas, 0, 0);
      world();
    }
    this.drawZone(game);
    if (this.high) this.drawTrail(game);
    this.drawPlayer(game.player, alpha);
    this.fx.draw(ctx);
    if (this.debug) this.drawColliders(game);
    ctx.restore();
    this.scenery.drawWeather(ctx, v, dt);
    this.scenery.drawFront(ctx, v, this.protectRects(game, alpha));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  // ── Phase 8: buildings and glass ───────────────────────────────────────────────
  get buildingLook() { return this.theme.building || BUILDING_LOOK; }

  // Each facade eases towards its target (buildings.js): see-through while the zone or the player
  // is inside. The player is the replay frame's during a replay.
  updateFades(game, alpha, dt, buildings) {
    const torso = this.pose ? this.pose.parts.LowerTorso : interp(game.player.body.parts.LowerTorso, alpha);
    const z = this.zoneOf(game);
    for (const b of buildings) {
      const key = `${game.level.id}|${b.id}`;
      this.fades.set(key, easeFade(this.fades.get(key) ?? 1, fadeTarget(b, z, torso), dt));
    }
  }
  fadeOf(game, b) { return this.fades.get(`${game.level.id}|${b.id}`) ?? 1; }

  // A glass event (live): the break as recorded, for the shards. Cleared at the next spawn.
  addBreak(game, e) {
    if (this.breakPlayer !== game.player) { this.breaks = []; this.breakPlayer = game.player; }
    const i = this.recorder ? this.recorder.indexOf(e.tick) : -1;
    const pane = game.panes.find(p => p.getUserData().def.id === e.id)?.getUserData().def;
    if (!pane) return;
    const brk = i >= 0 ? breakFromRecord(this.recorder, i, pane) : { id: pane.id, tick: e.tick, pane, x: e.x, y: e.y, vx: e.vx, vy: e.vy };
    this.breaks.push(brk);
  }

  // The breaks inside the replay's stretch (from the recorded pane bits), once per replay.
  breaksOfReplay(game) {
    const r = this.replay;
    if (this.replayBreaks?.replay === r) return this.replayBreaks.list;
    const list = [], rec = r.rec;
    for (let i = r.from + 1; i <= r.to; i++) {
      const bits = rec.glassAt(i) & ~rec.glassAt(i - 1);
      if (!bits) continue;
      game.panes.forEach((p, k) => { if (bits & (1 << k)) list.push(breakFromRecord(rec, i, p.getUserData().def)); });
    }
    this.replayBreaks = { replay: r, list };
    return list;
  }

  // Facades, panes and shards. Pane state: the game's (live) or the replay frame's bits.
  drawBuildings(game, alpha, buildings) {
    const { ctx } = this, look = this.buildingLook;
    for (const b of buildings) drawFacade(ctx, b, look, this.fadeOf(game, b), this.high);
    let breaks, now;
    if (this.pose) {
      breaks = this.breaksOfReplay(game);
      const pos = this.replay.pos, i = Math.floor(pos);
      now = this.replay.rec.tick(i) + (pos - i);
    } else {
      if (this.breakPlayer !== game.player) { this.breaks = []; this.breakPlayer = game.player; }
      breaks = this.breaks;
      now = game.tick - 1 + alpha;    // between the last two ticks, like the bodies
    }
    game.panes.forEach((p, k) => {
      const def = p.getUserData().def;
      const broken = this.pose ? !!(this.pose.glass & (1 << k)) : game.paneBroken(k);
      (broken ? drawBrokenPane : drawPane)(ctx, def, look);
    });
    const n = this.high ? SHARDS.high : SHARDS.low;
    for (const brk of breaks) {
      const age = (now - brk.tick) / 60;
      if (age < 0) continue;
      drawShards(ctx, shardsAt(game.level, brk, age, n), look, { x: brk.x, y: brk.y, age });
    }
  }

  // Screen rectangles the foreground must never cover: the player, the spawn mark, the finish zone
  // (with its flag) and every pit opening.
  protectRects(game, alpha) {
    const v = this.view, X = x => (x - v.camX) * v.s + v.W / 2, Y = y => v.cy - (y - v.camY) * v.s;
    const rect = (x0, y0, x1, y1) => ({ x0: X(x0), y0: Y(y1), x1: X(x1), y1: Y(y0) });
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const name of DRAW_ORDER) {
      const b = game.player.body.parts[name]; if (!b) continue;
      const p = this.at(b, name, alpha);
      x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
    }
    const z = this.zoneOf(game), sp = game.objective.spawn;
    const out = [rect(x0 - 0.4, y0 - 0.4, x1 + 0.4, y1 + 0.4), rect(z.x, z.y - 0.2, z.x + z.w, z.y + z.h + 1.4), rect(sp.x - 0.5, sp.y, sp.x + 0.5, sp.y + 2.1)];
    for (const g of this.pitGaps(game)) out.push(rect(g.x0, game.level.killY, g.x1, g.top));
    return out;
  }

  // gaps between ground pieces (pits), cached per level
  pitGaps(game) {
    if (this.gapsFor === game.level) return this.gaps;
    const gr = game.level.terrain.filter(t => t.kind === 'ground').sort((a, b) => a.x - b.x);
    this.gaps = [];
    for (let i = 1; i < gr.length; i++) {
      const a = gr[i - 1], b = gr[i];
      if (b.x > a.x + a.w + 0.05) this.gaps.push({ x0: a.x + a.w, x1: b.x, top: Math.max(a.y + a.h, b.y + b.h) });
    }
    this.gapsFor = game.level;
    return this.gaps;
  }

  // ── Effects (Phase 7): fed the game's events by main.js; they read positions only ──
  onEvent(game, e) {
    const parts = game.player.body.parts;
    if (e.type === 'glass') { this.addBreak(game, e); return; }
    const pt = name => { const p = parts[name].getPosition(); return { x: p.x, y: p.y }; };
    if (e.type === 'touchdown') {
      this.landingDust(game, { FootL: pt('FootL'), FootR: pt('FootR') }, e.impact);
      if (e.impact > HARD_LANDING) this.fx.shake(Math.min(0.1, (e.impact - HARD_LANDING) * 0.025));
    } else if (e.type === 'fail' && e.reason !== 'pit') this.fx.shake(0.07);
    else if (e.type === 'complete') {
      const t = pt('MiddleTorso'), dbl = e.rotation >= 700;
      if (e.grade === 'perfect') this.fx.flash(t.x, t.y, dbl);
      if (dbl) this.fx.burst(t.x, t.y, e.grade === 'perfect');
    }
  }

  landingDust(game, feet, impact) {
    const x = (feet.FootL.x + feet.FootR.x) / 2, y = Math.min(feet.FootL.y, feet.FootR.y) - 0.03;
    this.fx.dust(x, y, impact, mix(this.surfaceColor(game, x, y), '#ffffff', 0.25));
  }

  // the colour of whatever is under (x, y): terrain top, a trampoline bed, a platform deck
  surfaceColor(game, x, y) {
    const th = this.theme;
    for (const t of game.level.terrain) {
      if (t.points || x < t.x - 0.05 || x > t.x + t.w + 0.05 || Math.abs(t.y + t.h - y) > 0.35) continue;
      if (t.kind === 'ground') return th.ground.top;
      if (t.kind === 'trampoline') return '#ffffff';
      return (th.solids[t.kind] || th.solids.box).fill;
    }
    for (const b of game.platforms) {
      const p = b.getPosition(), d = b.getUserData().def;
      if (Math.abs(x - p.x) < d.w / 2 + 0.1 && Math.abs(p.y + d.h / 2 - y) < 0.35) return (th.solids.mover || PLATFORM_LOOK).fill;
    }
    return th.ground.top;
  }

  // The dark below the ground, which shows through any gap in the terrain (pits).
  drawPits(game) {
    const { ctx, theme } = this;
    const b = game.level.bounds, k = game.level.killY;
    const g = ctx.createLinearGradient(0, 0, 0, k);
    g.addColorStop(0, theme.pit + '00');
    g.addColorStop(0.35, theme.pit + 'cc');
    g.addColorStop(1, theme.pit);
    ctx.fillStyle = g;
    ctx.fillRect(b.minX - 30, k, b.maxX - b.minX + 60, -k);
    ctx.fillStyle = theme.pit;
    ctx.fillRect(b.minX - 30, k - 40, b.maxX - b.minX + 60, 40);
    if (theme.water) {
      const t = performance.now() / 1000, sea = k + 2.5; // the sea surface, in view from the piers
      ctx.fillStyle = '#2c3f6e';
      ctx.fillRect(b.minX - 30, k - 40, b.maxX - b.minX + 60, sea - k + 40);
      ctx.fillStyle = 'rgba(255, 170, 110, 0.5)';
      for (let x = b.minX - 2; x < b.maxX + 2; x += 0.9) ctx.fillRect(x + Math.sin(t * 1.5 + x) * 0.15, sea - 0.04, 0.45, 0.05);
    }
  }

  drawLevel(game) {
    const { ctx, theme } = this;
    const level = game.level, b = level.bounds;
    for (const t of level.terrain) {
      if (t.kind === 'ground') { this.drawGround(t, b, t.building ? this.buildingLook : null); continue; }
      if (t.kind === 'trampoline') { this.drawTrampoline(t, game); continue; }
      const st = theme.solids[t.kind] || theme.solids.box;
      if (t.points) {
        ctx.fillStyle = this.scenery.pattern(ctx, st.texture, st.fill) || st.fill;
        ctx.beginPath();
        t.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = st.edge;
        ctx.lineWidth = 0.06;
        ctx.stroke();
        // planks across a ramp: short lines down from the top surface
        ctx.lineWidth = 0.035;
        const xs = t.points.map(p => p[0]);
        for (let x = Math.min(...xs) + 0.35; x < Math.max(...xs) - 0.1; x += 0.35) {
          const y = surfaceY({ terrain: [t] }, x);
          if (y === null) continue;
          ctx.beginPath(); ctx.moveTo(x, y - 0.02); ctx.lineTo(x, y - 0.22); ctx.stroke();
        }
        continue;
      }
      this.drawBox(t, st);
    }
    // boundary fences
    ctx.fillStyle = theme.fence;
    for (const x of [b.minX, b.maxX]) {
      const y0 = surfaceY(level, x === b.minX ? x + 0.05 : x - 0.05) ?? 0;
      ctx.fillRect(x - (x === b.minX ? 0.3 : 0), y0 - 0.1, 0.3, 3.2);
      for (let y = 0.4; y < 3; y += 0.7) ctx.fillRect(x - (x === b.minX ? 0.5 : -0.0), y0 + y, 0.5, 0.08);
    }
  }

  // Ground: filled down out of view, so gaps between ground pieces read as pits. Pieces that
  // reach a boundary carry on past it.
  // inside: a building's floor slab (Phase 8): the room's floor colour on top
  drawGround(t, b, inside = null) {
    const { ctx, theme } = this;
    const x0 = t.x <= b.minX + 1e-6 ? t.x - 30 : t.x, x1 = t.x + t.w >= b.maxX - 1e-6 ? t.x + t.w + 30 : t.x + t.w;
    const top = t.y + t.h, G = inside ? { ...theme.ground, top: inside.floor, topTexture: 'wood', topH: 0.14 } : theme.ground;
    ctx.fillStyle = this.scenery.pattern(ctx, G.texture, G.fill) || G.fill;
    ctx.fillRect(x0, top - 60, x1 - x0, 60);
    if (this.high) { // the soil darkens just under the top strip
      const g = ctx.createLinearGradient(0, top - G.topH, 0, top - G.topH - 0.5);
      g.addColorStop(0, 'rgba(0, 0, 0, 0.22)'); g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g; ctx.fillRect(x0, top - G.topH - 0.5, x1 - x0, 0.5);
    }
    ctx.fillStyle = this.scenery.pattern(ctx, G.topTexture, G.top) || G.top;
    ctx.fillRect(x0, top - G.topH, x1 - x0, G.topH);
    if (this.high) { ctx.fillStyle = 'rgba(255, 255, 255, 0.22)'; ctx.fillRect(x0, top - 0.025, x1 - x0, 0.025); }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)'; // shaded pit walls, with a bright lip so a pit's edge reads
    if (x0 === t.x) ctx.fillRect(t.x, top - 60, 0.14, 60 - G.topH);
    if (x1 === t.x + t.w) ctx.fillRect(x1 - 0.14, top - 60, 0.14, 60 - G.topH);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    if (x0 === t.x) ctx.fillRect(t.x, top - G.topH, 0.04, G.topH);
    if (x1 === t.x + t.w) ctx.fillRect(x1 - 0.04, top - G.topH, 0.04, G.topH);
  }

  drawBox(s, st) {
    const { ctx } = this;
    ctx.fillStyle = this.scenery.pattern(ctx, st.texture, st.fill) || st.fill;
    ctx.fillRect(s.x, s.y, s.w, s.h);
    if (this.high) { // light from the theme's side: a lit top edge and a shaded far side
      const dir = this.theme.scene?.light?.dir ?? -1;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
      ctx.fillRect(dir < 0 ? s.x + s.w - Math.min(0.14, s.w / 4) : s.x, s.y, Math.min(0.14, s.w / 4), s.h);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.fillRect(s.x, s.y + s.h - 0.05, s.w, 0.05);
    }
    ctx.strokeStyle = st.edge;
    ctx.lineWidth = 0.06;
    ctx.strokeRect(s.x + 0.03, s.y + 0.03, s.w - 0.06, s.h - 0.06);
    ctx.fillStyle = st.edge;
    if (st.pattern !== 'girder') ctx.fillRect(s.x, s.y + s.h - 0.1, s.w, 0.1);
    switch (st.pattern) {
      case 'planks':
        for (let x = s.x + 0.6; x < s.x + s.w - 0.2; x += 0.6) ctx.fillRect(x, s.y + 0.05, 0.04, s.h - 0.15);
        break;
      case 'courses':
        for (let y = 0.6; y < s.h - 0.2; y += 0.6) ctx.fillRect(s.x + 0.1, s.y + y, s.w - 0.2, 0.04);
        break;
      case 'bricks':
        for (let y = 0.25, row = 0; y < s.h - 0.12; y += 0.25, row++) {
          ctx.fillRect(s.x + 0.05, s.y + y, s.w - 0.1, 0.03);
          for (let x = s.x + (row % 2 ? 0.25 : 0.5); x < s.x + s.w - 0.1; x += 0.5) ctx.fillRect(x, s.y + y - 0.22, 0.03, 0.22);
        }
        break;
      case 'slats':
        for (let y = 0.15; y < s.h - 0.15; y += 0.12) ctx.fillRect(s.x + 0.12, s.y + y, s.w - 0.24, 0.035);
        break;
      case 'ribs':
        for (let x = s.x + 0.2; x < s.x + s.w - 0.1; x += 0.22) ctx.fillRect(x, s.y + 0.06, 0.06, s.h - 0.16);
        break;
      case 'girder': {
        ctx.fillRect(s.x, s.y + s.h - 0.1, s.w, 0.1);
        ctx.fillRect(s.x, s.y, s.w, 0.1);
        ctx.lineWidth = 0.05;
        ctx.beginPath();
        const step = Math.max(0.3, s.h - 0.2);
        for (let x = s.x + 0.05, up = true; x < s.x + s.w - 0.05; x += step, up = !up) {
          const x2 = Math.min(s.x + s.w - 0.05, x + step);
          ctx.moveTo(x, up ? s.y + 0.1 : s.y + s.h - 0.1); ctx.lineTo(x2, up ? s.y + s.h - 0.1 : s.y + 0.1);
        }
        ctx.stroke();
        break;
      }
      default:
    }
  }

  // A trampoline: a frame on legs and a bed that dips under the crouch and springs back after a
  // take-off from it (drawing only: the body under it is a plain static box).
  drawTrampoline(t, game) {
    const { ctx } = this;
    const st = this.theme.solids.trampoline || TRAMPOLINE_LOOK;
    const top = t.y + t.h, p = game.player, sp = game.objective.spawn;
    let dip = 0;
    if (game.source === 'trampoline' && sp.x >= t.x && sp.x <= t.x + t.w) {
      if (p.state === 'crouch') dip = 0.16 * Math.min(1, p.time / 0.12);
      else if (p.state !== 'stand') { const u = p.airTime; dip = 0.2 * Math.exp(-5 * u) * Math.cos(16 * u); }
    }
    ctx.fillStyle = st.edge;
    for (const x of [t.x + 0.12, t.x + t.w - 0.2]) ctx.fillRect(x, t.y, 0.08, t.h - 0.05);
    ctx.fillRect(t.x + 0.12, t.y + 0.12, t.w - 0.24, 0.05);
    ctx.fillStyle = st.fill;
    ctx.fillRect(t.x, top - 0.12, 0.16, 0.12);
    ctx.fillRect(t.x + t.w - 0.16, top - 0.12, 0.16, 0.12);
    ctx.strokeStyle = st.bed;
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    ctx.moveTo(t.x + 0.12, top - 0.05);
    ctx.quadraticCurveTo(t.x + t.w / 2, top - 0.05 - 2 * dip, t.x + t.w - 0.12, top - 0.05);
    ctx.stroke();
    // springs: short zigzags from the frame to the bed's ends
    ctx.strokeStyle = st.fill;
    ctx.lineWidth = 0.025;
    for (const x of [t.x + 0.2, t.x + t.w - 0.2]) {
      ctx.beginPath(); ctx.moveTo(x, top - 0.05);
      for (let i = 1; i <= 4; i++) ctx.lineTo(x + (i % 2 ? 0.05 : -0.05) * Math.sign(t.x + t.w / 2 - x), top - 0.05 - i * 0.02);
      ctx.stroke();
    }
  }

  // Moving platforms: a faint line along each path, then the platform (interpolated like the
  // player, since it moves).
  drawPlatforms(game, alpha) {
    if (!game.platforms.length) return;
    const { ctx } = this;
    const st = this.theme.solids.mover || PLATFORM_LOOK;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 0.04;
    ctx.setLineDash([0.12, 0.14]);
    for (const b of game.platforms) {
      const d = b.getUserData().def, cy = d.h / 2;
      const a = { x: d.x + d.w / 2, y: d.y + cy }, e = { x: d.to.x + d.w / 2, y: d.to.y + cy };
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(e.x, e.y); ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const b of game.platforms) {
      const d = b.getUserData().def;
      for (const q of [{ x: d.x, y: d.y }, d.to]) { ctx.beginPath(); ctx.arc(q.x + d.w / 2, q.y + d.h / 2, 0.07, 0, Math.PI * 2); ctx.fill(); }
    }
    game.platforms.forEach((b, i) => {
      const d = b.getUserData().def, p = this.at(b, 'p' + i, alpha);
      this.drawBox({ x: p.x - d.w / 2, y: p.y - d.h / 2, w: d.w, h: d.h }, st);
      // hazard stripes on the front edge
      ctx.fillStyle = st.stripe || '#ffd23f';
      for (let x = p.x - d.w / 2 + 0.1; x < p.x + d.w / 2 - 0.15; x += 0.4) ctx.fillRect(x, p.y - d.h / 2 + 0.06, 0.18, 0.06);
    });
  }

  // The landing surface under x inside the zone: the zone's own floor when it rides a platform.
  zoneSurface(game, z, x) {
    return z.on ? z.y : surfaceY(game.level, x, z.y + z.h);
  }

  // The zone's fill sits behind the terrain, so on a slope only the part above the surface shows.
  drawZoneBack(game) {
    const { ctx } = this;
    const z = this.zoneOf(game);
    ctx.fillStyle = COMMON.zone;
    ctx.fillRect(z.x, z.y, z.w, z.h);
  }

  drawZone(game) {
    const { ctx } = this;
    const z = this.zoneOf(game), surf = x => this.zoneSurface(game, z, x);
    const t = performance.now() / 1000;
    const top = z.y + z.h;
    ctx.strokeStyle = COMMON.zoneEdge;
    ctx.lineWidth = 0.05;
    ctx.setLineDash([0.18, 0.12]);
    ctx.lineDashOffset = -t * 0.3;
    ctx.beginPath();
    ctx.moveTo(z.x, surf(z.x + 0.01) ?? z.y); ctx.lineTo(z.x, top); ctx.lineTo(z.x + z.w, top);
    ctx.lineTo(z.x + z.w, surf(z.x + z.w - 0.01) ?? z.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // a bright line along the landing surface inside the zone
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    for (let x = z.x, i = 0; x <= z.x + z.w + 1e-6; x += z.w / 24, i++) {
      const y = (surf(Math.min(x, z.x + z.w - 0.01)) ?? z.y) + 0.015;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
    // flag at the far end of the zone
    const fx = z.x + z.w - 0.15, fy = surf(fx) ?? z.y;
    ctx.fillStyle = COMMON.flagPole;
    ctx.fillRect(fx, fy, 0.05, 1.3);
    ctx.fillStyle = COMMON.zoneEdge;
    ctx.beginPath();
    const wave = Math.sin(t * 4) * 0.05;
    ctx.moveTo(fx, fy + 1.3); ctx.lineTo(fx - 0.5, fy + 1.15 + wave); ctx.lineTo(fx, fy + 1.0);
    ctx.fill();
    // spawn mark
    const sp = game.objective.spawn;
    ctx.strokeStyle = COMMON.spawn;
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.moveTo(sp.x - 0.25, sp.y + 0.02); ctx.lineTo(sp.x + 0.25, sp.y + 0.02);
    ctx.stroke();
  }

  drawCrate(body, alpha, key) {
    const { ctx } = this;
    const p = this.at(body, key, alpha), h = body.getUserData().def.size / 2;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.a);
    ctx.fillStyle = this.theme.crate.fill;
    ctx.fillRect(-h, -h, 2 * h, 2 * h);
    ctx.strokeStyle = this.theme.crate.edge;
    ctx.lineWidth = 0.04;
    ctx.strokeRect(-h + 0.02, -h + 0.02, 2 * h - 0.04, 2 * h - 0.04);
    ctx.beginPath();
    ctx.moveTo(-h + 0.04, -h + 0.04); ctx.lineTo(h - 0.04, h - 0.04);
    ctx.moveTo(-h + 0.04, h - 0.04); ctx.lineTo(h - 0.04, -h + 0.04);
    ctx.stroke();
    ctx.restore();
  }

  // A part's outline as a path in its own frame (grow: extra size all round, for the outline).
  partPath(name, def, grow) {
    const { ctx } = this;
    const kind = name.replace(/[LR]$/, '');
    if (def.circle) { ctx.moveTo(def.circle + grow, 0); ctx.arc(0, 0, def.circle + grow, 0, Math.PI * 2); return; }
    // Drawn a little larger than the collider so neighbouring parts overlap at the joints:
    // limbs as capsules, torso pieces as blocks with soft corners.
    const limb = kind === 'Arm' || kind === 'Forearm' || kind === 'Thigh' || kind === 'Calf';
    const torso = MID.includes(name);
    const hw = def.hw * (torso ? 1.0 : 1.05) + grow, hh = def.hh + (limb ? def.hw * 0.9 : torso ? 0.035 : 0) + grow;
    const r = limb ? hw : torso ? 0.06 + grow : Math.min(hw, hh) * 0.6;
    if (ctx.roundRect) ctx.roundRect(-hw, -hh, 2 * hw, 2 * hh, r); else ctx.rect(-hw, -hh, 2 * hw, 2 * hh);
  }

  drawPlayer(player, alpha) {
    const { ctx } = this;
    const parts = player.body.parts;
    const f = this.pose ? this.pose.facing : player.facing;
    const light = this.theme.scene?.light || {};
    // 1. one outline behind every part, in a colour that reads against this theme's sky
    ctx.fillStyle = light.outline || '#1a2238';
    ctx.beginPath();
    for (const name of DRAW_ORDER) {
      const body = parts[name]; if (!body) continue;
      const p = this.at(body, name, alpha);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a);
      this.partPath(name, body.getUserData().def, 0.024);
      ctx.restore();
    }
    ctx.fill();
    // 2. the parts, far side first, each with soft shading from the theme's light (High)
    const lx = (light.dir ?? -1) * 0.6, ly = 0.8;
    for (const name of DRAW_ORDER) {
      const body = parts[name];
      if (!body) continue;
      const def = body.getUserData().def;
      const p = this.at(body, name, alpha);
      const kind = name.replace(/[LR]$/, '');
      const far = def.side === 'L';
      const [fill, farFill] = PART_COLORS[kind];
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.fillStyle = far && farFill ? farFill : fill;
      ctx.beginPath(); this.partPath(name, def, 0); ctx.fill();
      if (this.high) {
        const c = Math.cos(-p.a), sn = Math.sin(-p.a), ux = lx * c - ly * sn, uy = lx * sn + ly * c;
        const R = def.circle || Math.max(def.hw, def.hh);
        const g = ctx.createLinearGradient(ux * R, uy * R, -ux * R, -uy * R);
        g.addColorStop(0, 'rgba(255, 255, 255, 0.18)'); g.addColorStop(0.5, 'rgba(255, 255, 255, 0)'); g.addColorStop(1, 'rgba(0, 0, 0, 0.2)');
        ctx.fillStyle = g; ctx.fill();
      }
      if (def.circle) {
        const r = def.circle;
        // hair on the back and top of the head, an eye and an ear
        ctx.fillStyle = COLORS.hair;
        // from the top-front, over the top, to the back (mirrored when facing left)
        ctx.beginPath();
        if (f > 0) ctx.arc(0, 0, r * 1.02, Math.PI / 3, Math.PI * 1.15, false);
        else ctx.arc(0, 0, r * 1.02, Math.PI * 2 / 3, -Math.PI * 0.15, true);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#222';
        ctx.beginPath(); ctx.arc(f * 0.065, 0.02, 0.017, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = COLORS.skinDark;
        ctx.beginPath(); ctx.arc(-f * 0.01, -0.005, 0.025, 0, Math.PI * 2); ctx.fill();
      } else {
        const hw = def.hw * (MID.includes(name) ? 1.0 : 1.05), hh = def.hh + (kind === 'Arm' || kind === 'Forearm' || kind === 'Thigh' || kind === 'Calf' ? def.hw * 0.9 : MID.includes(name) ? 0.035 : 0);
        if (kind === 'Foot') { ctx.fillStyle = COLORS.sole; ctx.fillRect(-hw, -hh, 2 * hw, 0.025); }
        if (name === 'UpperTorso') { ctx.fillStyle = COLORS.hoodieDark; ctx.fillRect(-f * hw * 0.2 - 0.02, -hh + 0.02, 0.04, 2 * hh - 0.04); }
        if (name === 'LowerTorso') { ctx.fillStyle = '#1b2440'; ctx.fillRect(-hw, hh - 0.04, 2 * hw, 0.04); }
      }
      ctx.restore();
    }
  }

  // The motion trail (High): ghost silhouettes from the recorded frames a few ticks back, as strong
  // as the spin is fast. Read from the Recorder only.
  drawTrail(game) {
    const rec = this.recorder;
    if (!rec || rec.size < 14) return;
    const at = this.replay ? Math.floor(this.replay.pos) : rec.size - 1;
    if (at < 13) return;
    const state = rec.stateAt(at);
    if (state !== 'jump' && state !== 'air') return;
    const a0 = rec.frame(at).parts.LowerTorso.a, a1 = rec.frame(at - 2).parts.LowerTorso.a;
    const spin = Math.abs(a0 - a1) * 30;           // rad/s
    const strength = Math.max(0, Math.min(1, (spin - 2) / 8));
    if (strength <= 0) return;
    const { ctx } = this, parts = game.player.body.parts, serial = rec.serialAt(at);
    ctx.fillStyle = COLORS.hoodie;
    for (let k = 4; k >= 1; k--) {
      const i = at - k * 3;
      if (rec.serialAt(i) !== serial) continue;
      const fr = rec.frame(i);
      ctx.globalAlpha = strength * (0.42 - k * 0.08);
      ctx.beginPath();
      for (const name of DRAW_ORDER) {
        const body = parts[name]; if (!body) continue;
        const p = fr.parts[name];
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a);
        this.partPath(name, body.getUserData().def, 0);
        ctx.restore();
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawColliders(game) {
    const { ctx } = this;
    ctx.lineWidth = 0.015;
    for (let b = game.world.getBodyList(); b; b = b.getNext()) {
      const kind = b.getUserData()?.kind;
      ctx.strokeStyle = kind === 'part' ? (game.touching[b.getUserData().part] > 0 ? '#ff2bd6' : '#00e5ff') : kind === 'crate' ? '#ffe600' : '#ffffff';
      for (let fx = b.getFixtureList(); fx; fx = fx.getNext()) {
        const sh = fx.getShape(), type = sh.getType();
        ctx.beginPath();
        if (type === 'circle') {
          const c = b.getWorldPoint(sh.getCenter());
          ctx.arc(c.x, c.y, sh.getRadius(), 0, Math.PI * 2);
          const e = b.getWorldPoint({ x: sh.getRadius(), y: 0 });
          ctx.moveTo(c.x, c.y); ctx.lineTo(e.x, e.y);
        } else if (type === 'polygon') {
          const vs = sh.m_vertices;
          vs.forEach((v, i) => { const w = b.getWorldPoint(v); i ? ctx.lineTo(w.x, w.y) : ctx.moveTo(w.x, w.y); });
          ctx.closePath();
        } else if (type === 'edge') {
          const a = b.getWorldPoint(sh.m_vertex1), c = b.getWorldPoint(sh.m_vertex2);
          ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y);
        }
        ctx.stroke();
      }
    }
    for (let j = game.world.getJointList(); j; j = j.getNext()) {
      const a = j.getAnchorA();
      ctx.fillStyle = '#ff2bd6';
      ctx.fillRect(a.x - 0.02, a.y - 0.02, 0.04, 0.04);
    }
    const z = game.zone;
    ctx.strokeStyle = '#ff9900';
    ctx.strokeRect(z.x, z.y, z.w, z.h);
  }
}
