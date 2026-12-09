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

// The grade limits for a trick: GRADE with the trick's own `grade` overrides (if any).
export const gradeLimits = trick => (trick && trick.grade ? { ...GRADE, ...trick.grade } : GRADE);

export const multiplier = grade => MULTIPLIER[grade] ?? 0;

export function landingPoints(rotationDeg, grade) {
  return Math.round(trickScore(rotationDeg) * multiplier(grade));
}

export const GRADE_LABEL = { perfect: 'Perfect!', good: 'Good', sloppy: 'Sloppy', fail: 'Wipeout' };
