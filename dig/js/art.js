// Code-drawn art for Dig (no image files): ore shapes, the pick, the block, and the failure icons.
// Each function draws centred on (x, y) with `s` = half the item's size, on a 2D canvas context.
// Shapes differ per tier so tiers can be told apart without colour.

function poly(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.closePath();
}

function star(ctx, x, y, r, alpha = 1, color = '#ffffff') {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
  ctx.restore();
}
export { star as drawSparkle };

const OUTLINE = 'rgba(0,0,0,0.55)';

function finish(ctx, s) {
  ctx.lineWidth = Math.max(1, s * 0.06);
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();
}

// Dirt: a soft round clod with darker crumbs.
function clod(ctx, x, y, s) {
  ctx.beginPath();
  ctx.ellipse(x, y + s * 0.1, s * 0.85, s * 0.62, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#8a6a4a';
  ctx.fill();
  finish(ctx, s);
  ctx.fillStyle = '#5e452e';
  for (const [dx, dy, r] of [[-0.4, 0, 0.12], [0.2, -0.2, 0.1], [0.35, 0.25, 0.13], [-0.1, 0.35, 0.09]]) {
    ctx.beginPath(); ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
  }
}

// Stone: a flat-shaded angular rock.
function rock(ctx, x, y, s, light = '#a8a8a8', dark = '#7c7c7c') {
  const pts = [[-0.8, 0.45], [-0.6, -0.35], [-0.1, -0.7], [0.55, -0.45], [0.85, 0.2], [0.4, 0.6], [-0.3, 0.65]];
  poly(ctx, pts.map(([a, b]) => [x + a * s, y + b * s]));
  ctx.fillStyle = dark; ctx.fill(); finish(ctx, s);
  poly(ctx, [[-0.6, -0.35], [-0.1, -0.7], [0.55, -0.45], [0.1, 0]].map(([a, b]) => [x + a * s, y + b * s]));
  ctx.fillStyle = light; ctx.fill();
}

// Coal: a matte black lump with faint facets.
function lump(ctx, x, y, s) {
  rock(ctx, x, y, s, '#3a3a3a', '#1c1c1c');
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = Math.max(1, s * 0.04);
  ctx.beginPath(); ctx.moveTo(x - 0.3 * s, y - 0.1 * s); ctx.lineTo(x + 0.2 * s, y + 0.35 * s); ctx.stroke();
}

// Iron: grey rock with rusty-tan veins and a metal glint.
function vein(ctx, x, y, s) {
  rock(ctx, x, y, s, '#8d8d8d', '#666666');
  ctx.strokeStyle = '#d8a07a';
  ctx.lineWidth = Math.max(2, s * 0.13);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 0.55 * s, y + 0.2 * s); ctx.lineTo(x - 0.1 * s, y - 0.1 * s); ctx.lineTo(x + 0.5 * s, y + 0.1 * s);
  ctx.moveTo(x - 0.1 * s, y - 0.1 * s); ctx.lineTo(x + 0.05 * s, y - 0.5 * s);
  ctx.stroke();
  ctx.fillStyle = '#f5e2d2';
  ctx.beginPath(); ctx.arc(x + 0.05 * s, y - 0.5 * s, s * 0.07, 0, Math.PI * 2); ctx.fill();
}

// Gold: a bumpy nugget with a bright metallic gradient.
function nugget(ctx, x, y, s) {
  const g = ctx.createLinearGradient(x - s, y - s, x + s, y + s);
  g.addColorStop(0, '#fff3b0'); g.addColorStop(0.45, '#f2c94c'); g.addColorStop(1, '#a87412');
  ctx.beginPath();
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = s * (0.7 + 0.13 * Math.sin(i * 2.7));
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r * 0.8;
    if (i === 0) ctx.moveTo(px, py); else ctx.quadraticCurveTo(x + Math.cos(a - 0.35) * r * 1.12, y + Math.sin(a - 0.35) * r * 0.9, px, py);
  }
  ctx.closePath();
  ctx.fillStyle = g; ctx.fill(); finish(ctx, s);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath(); ctx.ellipse(x - 0.25 * s, y - 0.3 * s, s * 0.18, s * 0.08, -0.6, 0, Math.PI * 2); ctx.fill();
}

// Emerald: an emerald-cut (cut-corner rectangle) with a step facet and a shine stripe.
function prism(ctx, x, y, s) {
  const w = 0.62, h = 0.85, c = 0.22;
  const outer = [[-w + c, -h], [w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c]];
  const g = ctx.createLinearGradient(x - s, y - s, x + s, y + s);
  g.addColorStop(0, '#8ff5b8'); g.addColorStop(0.5, '#2ecc71'); g.addColorStop(1, '#136b3a');
  poly(ctx, outer.map(([a, b]) => [x + a * s, y + b * s]));
  ctx.fillStyle = g; ctx.fill(); finish(ctx, s);
  const k = 0.55;
  poly(ctx, outer.map(([a, b]) => [x + a * s * k, y + b * s * k]));
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = Math.max(1, s * 0.04); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  poly(ctx, [[-0.45, -0.7], [-0.25, -0.7], [0.35, 0.7], [0.15, 0.7]].map(([a, b]) => [x + a * s, y + b * s]));
  ctx.fill();
}

// Diamond: a brilliant cut (flat crown over a pointed pavilion) with facet lines.
function gem(ctx, x, y, s) {
  const top = -0.55, girdle = -0.15, w = 0.9, tw = 0.5;
  const g = ctx.createLinearGradient(x, y - s, x, y + s);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.4, '#bff6ff'); g.addColorStop(1, '#46b8d6');
  poly(ctx, [[-tw, top], [tw, top], [w, girdle], [0, 0.85], [-w, girdle]].map(([a, b]) => [x + a * s, y + b * s]));
  ctx.fillStyle = g; ctx.fill(); finish(ctx, s);
  ctx.strokeStyle = 'rgba(30,110,140,0.55)';
  ctx.lineWidth = Math.max(1, s * 0.035);
  ctx.beginPath();
  ctx.moveTo(x - w * s, y + girdle * s); ctx.lineTo(x + w * s, y + girdle * s);
  for (const a of [-tw, 0, tw]) { ctx.moveTo(x + a * s, y + top * s); ctx.lineTo(x + a * 0.6 * s, y + girdle * s); }
  for (const a of [-0.55, -0.18, 0.18, 0.55]) { ctx.moveTo(x + a * s, y + girdle * s); ctx.lineTo(x, y + 0.85 * s); }
  ctx.stroke();
}

// Painite: a tall hexagonal crystal with pointed ends, deep red to pink, lit from inside.
function crystal(ctx, x, y, s) {
  const pts = [[0, -1], [0.42, -0.62], [0.42, 0.62], [0, 1], [-0.42, 0.62], [-0.42, -0.62]];
  const g = ctx.createLinearGradient(x - s * 0.5, y, x + s * 0.5, y);
  g.addColorStop(0, '#5a0f1e'); g.addColorStop(0.45, '#e0457b'); g.addColorStop(0.55, '#ff9ab8'); g.addColorStop(1, '#7a1028');
  poly(ctx, pts.map(([a, b]) => [x + a * s, y + b * s]));
  ctx.fillStyle = g; ctx.fill(); finish(ctx, s);
  ctx.strokeStyle = 'rgba(255,200,220,0.5)'; ctx.lineWidth = Math.max(1, s * 0.035);
  ctx.beginPath();
  ctx.moveTo(x, y - s); ctx.lineTo(x, y + s);
  ctx.moveTo(x - 0.42 * s, y - 0.62 * s); ctx.lineTo(x, y - 0.35 * s); ctx.lineTo(x + 0.42 * s, y - 0.62 * s);
  ctx.moveTo(x - 0.42 * s, y + 0.62 * s); ctx.lineTo(x, y + 0.35 * s); ctx.lineTo(x + 0.42 * s, y + 0.62 * s);
  ctx.stroke();
}

const SHAPES = { clod, rock, lump, vein, nugget, prism, gem, crystal };
export const ORE_SHAPES = Object.keys(SHAPES);

export function drawOre(ctx, shape, x, y, s) {
  const f = SHAPES[shape];
  if (!f) throw new Error(`Unknown ore shape: ${shape}`);
  ctx.save();
  f(ctx, x, y, s);
  ctx.restore();
}

// A soft halo behind an ore, strength 0-1.
export function drawGlow(ctx, x, y, r, color, strength) {
  if (strength <= 0) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, hexA(color, 0.55 * strength));
  g.addColorStop(1, hexA(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

export function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// The block that hides each answer: a bevelled square of the current rock, with cracks 0-1.
export function drawBlock(ctx, x, y, s, wall, cracks = 0, split = 0) {
  ctx.save();
  const halves = split > 0 ? [[-1, -split * s * 0.35], [1, split * s * 0.35]] : [[0, 0]];
  for (const [side, dx] of halves) {
    ctx.save();
    ctx.beginPath();
    if (side === -1) ctx.rect(x - s + dx, y - s, s, s * 2);
    else if (side === 1) ctx.rect(x + dx, y - s, s, s * 2);
    else ctx.rect(x - s, y - s, s * 2, s * 2);
    ctx.clip();
    ctx.fillStyle = wall;
    ctx.fillRect(x - s + dx, y - s, s * 2, s * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(x - s + dx, y - s, s * 2, s * 0.18);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(x - s + dx, y + s * 0.82, s * 2, s * 0.18);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = Math.max(1, s * 0.05);
    ctx.strokeRect(x - s + dx, y - s, s * 2, s * 2);
    if (cracks > 0) {
      ctx.lineWidth = Math.max(1, s * 0.06);
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.beginPath();
      const L = cracks;
      ctx.moveTo(x + dx + s * 0.1, y - s); ctx.lineTo(x + dx - s * 0.2 * L, y - s * (1 - 0.7 * L));
      ctx.lineTo(x + dx + s * 0.25 * L, y - s * (1 - 1.3 * L)); ctx.lineTo(x + dx - s * 0.1 * L, y + s * (2 * L - 1));
      ctx.moveTo(x + dx - s * 0.2 * L, y - s * (1 - 0.7 * L)); ctx.lineTo(x + dx - s * 0.75 * L, y - s * (1 - 1.1 * L));
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

// A question mark, for the ambiguous split.
export function drawQuestion(ctx, x, y, s, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `800 ${Math.round(s * 1.1)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(2, s * 0.12);
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.strokeText('?', x, y);
  ctx.fillStyle = '#ffe08a';
  ctx.fillText('?', x, y);
  ctx.restore();
}

// The pick: handle from the grip at (x, y) along `angle` (0 = pointing right, radians).
export function drawPick(ctx, x, y, angle, s, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#5b3a1e'; ctx.lineWidth = s * 0.14;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(s * 1.25, 0); ctx.stroke();
  ctx.strokeStyle = '#8a5a30'; ctx.lineWidth = s * 0.06;
  ctx.beginPath(); ctx.moveTo(s * 0.05, -s * 0.03); ctx.lineTo(s * 1.2, -s * 0.03); ctx.stroke();
  ctx.fillStyle = '#c9ccd1'; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = Math.max(1, s * 0.04);
  ctx.beginPath();
  ctx.moveTo(s * 1.25, -s * 0.12);
  ctx.quadraticCurveTo(s * 1.55, -s * 0.5, s * 1.95, -s * 0.62);
  ctx.quadraticCurveTo(s * 1.55, -s * 0.28, s * 1.38, s * 0.02);
  ctx.quadraticCurveTo(s * 1.15, -s * 0.28, s * 0.6, -s * 0.62);
  ctx.quadraticCurveTo(s * 1.0, -s * 0.48, s * 1.25, -s * 0.12);
  ctx.fill(); ctx.stroke();
  ctx.restore();
}

// Summary icons for prompts that gave no ore.
export function drawRubble(ctx, x, y, s) {
  ctx.save();
  for (const [dx, dy, r, c] of [[-0.45, 0.35, 0.38, '#6e6a66'], [0.4, 0.4, 0.34, '#55524f'], [0, 0.05, 0.42, '#827d78'], [-0.2, -0.4, 0.28, '#5f5b57'], [0.35, -0.25, 0.25, '#747070']]) {
    rock(ctx, x + dx * s, y + dy * s, r * s, c, '#3e3b39');
  }
  ctx.restore();
}

export function drawSplit(ctx, x, y, s, wall = '#6b6864') {
  drawBlock(ctx, x, y, s * 0.8, wall, 0, 1);
  drawQuestion(ctx, x - s * 0.55, y, s * 0.55);
  drawQuestion(ctx, x + s * 0.55, y, s * 0.55);
}

export function drawLantern(ctx, x, y, s, lit = 1) {
  ctx.save();
  if (lit > 0) drawGlow(ctx, x, y + s * 0.1, s * 2.4, '#ffb347', lit);
  ctx.strokeStyle = '#2b2b2b'; ctx.lineWidth = Math.max(1, s * 0.1);
  ctx.beginPath(); ctx.arc(x, y - s * 0.75, s * 0.28, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = '#3a3a3a';
  ctx.fillRect(x - s * 0.45, y - s * 0.55, s * 0.9, s * 0.18);
  ctx.fillRect(x - s * 0.45, y + s * 0.55, s * 0.9, s * 0.18);
  ctx.fillStyle = lit > 0 ? `rgba(255,${170 + 60 * lit},${80 + 60 * lit},${0.35 + 0.6 * lit})` : 'rgba(90,90,110,0.5)';
  ctx.fillRect(x - s * 0.35, y - s * 0.37, s * 0.7, s * 0.92);
  ctx.strokeStyle = '#2b2b2b'; ctx.lineWidth = Math.max(1, s * 0.07);
  ctx.strokeRect(x - s * 0.35, y - s * 0.37, s * 0.7, s * 0.92);
  if (lit > 0) {
    ctx.fillStyle = `rgba(255,240,200,${lit})`;
    ctx.beginPath(); ctx.ellipse(x, y + s * 0.12, s * 0.1, s * 0.2, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ── The miner (original character, drawn in code) ────────────────────────────────────────────
// A lanky digger in a yellow helmet with a headlamp, orange shirt, blue overalls and a red
// neckerchief. Poses are plain numbers so they can be blended:
//   lean    torso angle from upright (radians, + = leaning forward / right)
//   crouch  0-1 knee bend
//   hand    [dx, dy] where both hands grip the pick, from the shoulder, in miner heights
//   pick    the pick handle's angle (radians, 0 = pointing right, negative = up)
//   head    extra head tilt; stride  -1..1 leg swing while walking; mood  face to draw
export const POSES = {
  idle:   { lean: 0.12,  crouch: 0.1,  hand: [0.17, 0.15],  pick: -0.55, head: 0,    stride: 0, mood: 'focus' },
  windup: { lean: -0.2,  crouch: 0.18, hand: [-0.05, -0.3], pick: -2.35, head: -0.1, stride: 0, mood: 'focus' },
  strike: { lean: 0.42,  crouch: 0.32, hand: [0.32, 0.07],  pick: 0.3,   head: 0.1,  stride: 0, mood: 'grit' },
  recoil: { lean: -0.2,  crouch: 0.22, hand: [0.1, -0.14],  pick: -1.75, head: -0.15, stride: 0, mood: 'surprised' },
  flinch: { lean: -0.1,  crouch: 0.6,  hand: [0.03, -0.25], pick: -1.35, head: 0.25, stride: 0, mood: 'scared' },
  slump:  { lean: 0.55,  crouch: 0.38, hand: [0.14, 0.36],  pick: 1.15,  head: 0.55, stride: 0, mood: 'sad' },
  cheer:  { lean: -0.06, crouch: 0,    hand: [0.03, -0.42], pick: -1.45, head: -0.2, stride: 0, mood: 'happy' },
  amazed: { lean: -0.18, crouch: 0.15, hand: [-0.04, -0.36], pick: -2.1, head: -0.3, stride: 0, mood: 'amazed' },
};

export function blendPose(a, b, t) {
  const l = (x, y) => x + (y - x) * t;
  return {
    lean: l(a.lean, b.lean), crouch: l(a.crouch, b.crouch), hand: [l(a.hand[0], b.hand[0]), l(a.hand[1], b.hand[1])],
    pick: l(a.pick, b.pick), head: l(a.head, b.head), stride: l(a.stride, b.stride), mood: t < 0.5 ? a.mood : b.mood,
  };
}

const INK = '#2a1a0c';

// A thick limb with a dark outline, cartoon style.
function limb(ctx, pts, w, color) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = INK; ctx.lineWidth = w + Math.max(2, w * 0.45); ctx.stroke();
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
}

// Two-bone reach from `from` to `to`; the elbow or knee bends to `side` (1 or -1).
function joint(from, to, len, side) {
  const dx = to[0] - from[0], dy = to[1] - from[1];
  const d = Math.min(Math.hypot(dx, dy), len * 1.98);
  const a = Math.atan2(dy, dx);
  const off = Math.acos(Math.min(1, d / (2 * len))) * side;
  return [from[0] + Math.cos(a + off) * len, from[1] + Math.sin(a + off) * len];
}

export function drawPickaxe(ctx, hx, hy, angle, h) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const back = [hx - c * h * 0.1, hy - s * h * 0.1], end = [hx + c * h * 0.46, hy + s * h * 0.46];
  limb(ctx, [back, end], h * 0.035, '#9a6532');
  // the head: a curved double pick across the end of the handle
  const px = -s, py = c;                       // perpendicular
  const L = h * 0.24, bend = h * 0.06;
  ctx.beginPath();
  ctx.moveTo(end[0] + px * L - c * bend * 0.2, end[1] + py * L - s * bend * 0.2);
  ctx.quadraticCurveTo(end[0] + c * bend, end[1] + s * bend, end[0] - px * L - c * bend * 0.2, end[1] - py * L - s * bend * 0.2);
  ctx.quadraticCurveTo(end[0] + c * bend * 2.2, end[1] + s * bend * 2.2, end[0] + px * L - c * bend * 0.2, end[1] + py * L - s * bend * 0.2);
  ctx.closePath();
  ctx.fillStyle = '#c3c8cf'; ctx.fill();
  ctx.lineWidth = Math.max(1.5, h * 0.014); ctx.strokeStyle = INK; ctx.stroke();
  return end;
}

// Feet on the floor at (x, y); h = full height to the top of the helmet. `lamp` 0-1 is the
// headlamp's brightness.
export function drawMiner(ctx, x, y, h, pose, { lamp = 1 } = {}) {
  ctx.save();
  const leg = h * 0.2, torsoLen = h * 0.3, headR = h * 0.085;
  const hip = [x, y - leg * 2 * (1 - 0.22 * pose.crouch)];
  const up = [Math.sin(pose.lean), -Math.cos(pose.lean)];
  const neck = [hip[0] + up[0] * torsoLen, hip[1] + up[1] * torsoLen];
  const shoulder = [neck[0] - up[0] * h * 0.04, neck[1] - up[1] * h * 0.04];
  const hand = [shoulder[0] + pose.hand[0] * h, shoulder[1] + pose.hand[1] * h];
  const ha = pose.lean + pose.head;
  const head = [neck[0] + Math.sin(ha) * (headR + h * 0.03), neck[1] - Math.cos(ha) * (headR + h * 0.03)];
  const stride = pose.stride * h * 0.09;

  // back arm and back leg first (a shade darker)
  const backShoulder = [shoulder[0] - h * 0.02, shoulder[1]];
  limb(ctx, [backShoulder, joint(backShoulder, hand, h * 0.17, 1), hand], h * 0.05, '#c4562c');
  const backFoot = [x - h * 0.06 - stride, y];
  const backKnee = joint(hip, backFoot, leg, -1);
  limb(ctx, [hip, backKnee, backFoot], h * 0.075, '#2f4f7a');
  boot(ctx, backFoot, h, '#3a2412');

  // the pick, held in both hands
  drawPickaxe(ctx, hand[0], hand[1], pose.pick, h);

  // front leg, then the body
  const frontFoot = [x + h * 0.07 + stride, y];
  const frontKnee = joint(hip, frontFoot, leg, -1);
  limb(ctx, [hip, frontKnee, frontFoot], h * 0.08, '#3b6296');
  boot(ctx, frontFoot, h, '#4a2e16');
  limb(ctx, [hip, neck], h * 0.15, '#e07a3c');            // shirt
  limb(ctx, [hip, [hip[0] + up[0] * torsoLen * 0.55, hip[1] + up[1] * torsoLen * 0.55]], h * 0.13, '#3b6296'); // overall bib
  // neckerchief
  ctx.fillStyle = '#c8322e'; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, h * 0.012);
  ctx.beginPath(); ctx.ellipse(neck[0], neck[1] + h * 0.01, h * 0.055, h * 0.03, pose.lean, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  // head, face and helmet
  ctx.save();
  ctx.translate(head[0], head[1]); ctx.rotate(ha);
  ctx.fillStyle = '#f1c39a'; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, h * 0.014);
  ctx.beginPath(); ctx.arc(0, 0, headR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(headR * 0.95, headR * 0.15, headR * 0.32, headR * 0.26, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); // nose
  face(ctx, headR, pose.mood);
  // helmet: dome, brim, lamp
  ctx.fillStyle = '#f2c230';
  ctx.beginPath(); ctx.arc(0, -headR * 0.15, headR * 1.08, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(headR * 0.2, -headR * 0.15, headR * 1.45, headR * 0.2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = lamp > 0.2 ? `rgba(255,${200 + 55 * lamp},${120 + 100 * lamp},1)` : '#8a8a7a';
  ctx.beginPath(); ctx.arc(headR * 0.95, -headR * 0.62, headR * 0.26, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();

  // front arm last, over the handle
  limb(ctx, [shoulder, joint(shoulder, hand, h * 0.17, 1), hand], h * 0.055, '#e07a3c');
  ctx.fillStyle = '#f1c39a'; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, h * 0.012);
  ctx.beginPath(); ctx.arc(hand[0], hand[1], h * 0.032, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.restore();
  // where the headlamp is, for the lighting
  return { lamp: [head[0] + Math.cos(ha) * headR * 0.95 + Math.sin(ha) * headR * 0.62, head[1] + Math.sin(ha) * headR * 0.95 - Math.cos(ha) * headR * 0.62], hand };
}

function boot(ctx, [fx, fy], h, color) {
  ctx.fillStyle = color; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.5, h * 0.012);
  ctx.beginPath(); ctx.ellipse(fx + h * 0.03, fy - h * 0.02, h * 0.06, h * 0.03, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
}

function face(ctx, r, mood) {
  ctx.fillStyle = INK; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(1.2, r * 0.13); ctx.lineCap = 'round';
  const eye = [r * 0.38, -r * 0.08];
  if (mood === 'happy' || mood === 'amazed') {
    ctx.beginPath(); ctx.arc(eye[0], eye[1] + r * 0.05, r * 0.14, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  } else if (mood === 'sad') {
    ctx.beginPath(); ctx.moveTo(eye[0] - r * 0.15, eye[1]); ctx.lineTo(eye[0] + r * 0.12, eye[1] + r * 0.06); ctx.stroke();
  } else {
    const big = mood === 'surprised' || mood === 'scared';
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(eye[0], eye[1], r * (big ? 0.2 : 0.15), 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = Math.max(1, r * 0.06); ctx.stroke();
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(eye[0] + r * 0.05, eye[1], r * 0.08, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = Math.max(1.2, r * 0.13);
  }
  // mouth
  ctx.beginPath();
  if (mood === 'happy') ctx.arc(r * 0.45, r * 0.35, r * 0.25, 0.1, Math.PI * 0.8);
  else if (mood === 'amazed' || mood === 'surprised') { ctx.ellipse(r * 0.48, r * 0.5, r * 0.11, r * 0.16, 0, 0, Math.PI * 2); }
  else if (mood === 'sad' || mood === 'scared') ctx.arc(r * 0.45, r * 0.72, r * 0.22, Math.PI * 1.15, Math.PI * 1.85);
  else { ctx.moveTo(r * 0.3, r * 0.5); ctx.lineTo(r * 0.62, r * 0.46); }
  ctx.stroke();
}

// A wooden distance marker on the tunnel floor: a post with a sign board.
export function drawSign(ctx, x, y, h, text) {
  ctx.save();
  ctx.font = `700 ${Math.round(h * 0.3)}px system-ui, sans-serif`;
  const w = Math.max(h * 0.9, ctx.measureText(text).width + h * 0.3);
  ctx.lineWidth = Math.max(1.5, h * 0.04); ctx.strokeStyle = INK;
  ctx.fillStyle = '#7a4e26';
  ctx.fillRect(x - h * 0.05, y - h * 0.9, h * 0.1, h * 0.9); ctx.strokeRect(x - h * 0.05, y - h * 0.9, h * 0.1, h * 0.9);
  ctx.fillStyle = '#c89356';
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y - h * 1.25); ctx.lineTo(x + w / 2, y - h * 1.25); ctx.lineTo(x + w / 2 + h * 0.18, y - h * 1.04);
  ctx.lineTo(x + w / 2, y - h * 0.83); ctx.lineTo(x - w / 2, y - h * 0.83); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x + h * 0.04, y - h * 1.04);
  ctx.restore();
}
