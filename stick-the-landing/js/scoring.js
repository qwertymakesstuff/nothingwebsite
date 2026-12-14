// Trick score and landing grade. Pure functions, no physics.

import { GRADE, MULTIPLIER } from './tuning.js';

export const POINTS_PER_TURN = 1000;

// 1000 points per 360° of torso rotation since take-off.
export function trickScore(rotationDeg) {
  return Math.max(0, Math.round((rotationDeg / 360) * POINTS_PER_TURN));
}

// The torso's angle away from upright, in (-180, 180]. Input is the torso's world angle in degrees
// measured in the flip direction, so positive means over-rotated, negative under-rotated.
export function landingOffset(angleDeg) {
  let a = ((angleDeg % 360) + 360) % 360; // [0, 360)
  if (a > 180) a -= 360;
  return a;
}

// 'perfect' | 'good' | 'sloppy' | 'fail'. Boundaries are inclusive. `limits` defaults to GRADE; a
// trick may lower its fail limits (gradeLimits), which then also cut the Good band short.
export function gradeLanding(offsetDeg, limits = GRADE) {
  const a = Math.abs(offsetDeg);
  if (offsetDeg > 0 ? offsetDeg > limits.sloppyOver : a > limits.sloppyUnder) return 'fail';
  if (a <= limits.perfect) return 'perfect';
  if (a <= limits.good) return 'good';
  return 'sloppy';
}

// The grade limits for a direction and a shape: GRADE, then the direction's own `grade`, then the
// shape's `grade[direction]` (each only where given).
export function gradeLimits(trick, shape) {
  const t = trick && trick.grade, s = shape && shape.grade && trick && shape.grade[trick.id];
  return t || s ? { ...GRADE, ...t, ...s } : GRADE;
}

export const multiplier = grade => MULTIPLIER[grade] ?? 0;

// Landing points = trick score x the grade's multiplier x the shape's multiplier.
export function landingPoints(rotationDeg, grade, shapeMultiplier = 1) {
  return Math.round(trickScore(rotationDeg) * multiplier(grade) * shapeMultiplier);
}

export const GRADE_LABEL = { perfect: 'Perfect!', good: 'Good', sloppy: 'Sloppy', fail: 'Wipeout' };

// ── Bonuses (Phase 6) ─────────────────────────────────────────────────────────
// Streak: each Perfect in a row within one level attempt adds 10 % to that landing's points, up to
// 50 % (the 2nd Perfect in a row +10 %, the 3rd +20 %, ... the 6th and later +50 %). Any landing
// that is not Perfect (or a fail, a miss, a short one) resets it.
// Lives: 250 points for every life left when the level is complete.
// Stars are judged on the base score (the landing points without either bonus).
export const STREAK_STEP = 10;
export const STREAK_MAX = 50;
export const LIVES_BONUS = 250;
export const streakPercent = streak => Math.max(0, Math.min(STREAK_MAX, (streak - 1) * STREAK_STEP));
export const streakBonus = (base, streak) => Math.round(base * streakPercent(streak) / 100);
export const livesBonus = lives => Math.max(0, lives) * LIVES_BONUS;
