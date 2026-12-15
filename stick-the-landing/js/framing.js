// The portrait camera (Phase 6). Pure, so tests can check every objective without a canvas.
//
// When the screen is taller than wide, the view is a tall strip at least PORTRAIT_MIN_W metres
// wide. It is widened when needed so that the spawn (the standing player) and the finish zone,
// including the whole path of a zone that rides on a moving platform, fit with FRAME_MARGIN to
// spare. The camera then holds still sideways on that frame and only moves up and down: up when
// the player flies above the top, down when the player falls into a pit. Landscape keeps the
// original 11.8 m follow camera (render.js) unchanged.
//
// `aspect` is the width / height of the area the world is drawn in: the canvas below the HUD band
// (the HUD sits above the play area in portrait, so it never covers the spawn or the zone).

import { zoneInside } from './buildings.js';

export const PORTRAIT_MIN_W = 7;     // m
export const FRAME_MARGIN = 0.6;     // m on every side of the spawn-and-zone box
export const PLAYER_W = 0.5;         // m either side of the spawn x (arms and feet)
export const PLAYER_TOP = 1.9;       // m above the spawn surface (the standing player's head)
export const GROUND_BELOW = 1.2;     // m of ground (or pit) shown under the lowest of spawn and zone

// The box the spawn and the zone (over its whole path) take up: { minX, maxX, minY, maxY }.
// Phase 8: when the zone is inside a building (level.buildings), the box also reaches up to that
// building's roof, so the ceiling and any skylight above the landing are in the frame. Levels
// without buildings frame exactly as before.
export function objectiveBox(level, o) {
  const s = o.spawn, z = o.finish;
  let zx0 = z.x, zx1 = z.x + z.w, zy0 = z.y, zy1 = z.y + z.h;
  const p = z.on && (level.platforms || []).find(q => q.id === z.on);
  if (p) {                      // the zone moves with its platform from the start to `to` and back
    const dx = p.to.x - p.x, dy = p.to.y - p.y;
    zx0 = Math.min(zx0, zx0 + dx); zx1 = Math.max(zx1, zx1 + dx);
    zy0 = Math.min(zy0, zy0 + dy); zy1 = Math.max(zy1, zy1 + dy);
  }
  let roofY = -Infinity;
  for (const bd of level.buildings || []) if (zoneInside(bd, z)) roofY = Math.max(roofY, bd.roof + bd.t);
  return {
    minX: Math.min(s.x - PLAYER_W, zx0), maxX: Math.max(s.x + PLAYER_W, zx1),
    minY: Math.min(s.y, zy0), maxY: Math.max(s.y + PLAYER_TOP, zy1, roofY),
  };
}

// The portrait frame for one objective: { w, h, cx, cy, box, widened, fits }.
//   w, h    the view in metres (w / h = aspect)
//   cx, cy  the view's centre at the spawn
//   widened whether the frame is wider than PORTRAIT_MIN_W to fit the box
//   fits    whether the box (with its margin) is inside the frame after clamping to the level
export function portraitFrame(level, o, aspect, minW = PORTRAIT_MIN_W) {
  const box = objectiveBox(level, o), m = FRAME_MARGIN;
  const bw = box.maxX - box.minX + 2 * m, bh = box.maxY - box.minY + 2 * m;
  const w = Math.max(minW, bw, bh * aspect), h = w / aspect;
  const b = level.bounds;
  let cx = (box.minX + box.maxX) / 2;
  if (b.maxX - b.minX >= w) cx = Math.max(b.minX + w / 2, Math.min(b.maxX - w / 2, cx));
  // the ground low in the view, so the flight has the sky above it
  // (raised only if the box would otherwise reach past the top)
  const cy = Math.max(box.minY - GROUND_BELOW + h / 2, box.maxY + m - h / 2);
  const eps = 1e-6;
  const fits = box.minX - m >= cx - w / 2 - eps && box.maxX + m <= cx + w / 2 + eps
    && box.minY - m >= cy - h / 2 - eps && box.maxY + m <= cy + h / 2 + eps;
  return { w, h, cx, cy, box, widened: w > minW + eps, fits };
}

// The portrait camera's height for the player's hips at y (m): the frame's centre, raised while
// the player's head is in the top `top` metres of the view, lowered (down to the pit's bottom) when
// the player falls below the frame.
export function portraitCameraY(frame, y, killY, top = 1.2) {
  let cy = frame.cy;
  const head = y + 1.0, feet = y - 1.0;
  if (head > cy + frame.h / 2 - top) cy = head - frame.h / 2 + top;
  if (feet < cy - frame.h / 2 + 0.5) cy = feet + frame.h / 2 - 0.5;
  return Math.max(cy, killY + frame.h / 2 - 1.2);
}
