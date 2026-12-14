// Practice mode helpers (Phase 6). Pure.
//
// The fixed-step clock: real time goes in, simulation ticks come out. Slow motion (0.5x) only
// scales the real time fed in, so the same presses on the same ticks give exactly the same
// simulation; nothing inside a tick changes.
import { TICK } from './config.js';

export const SLOW_MOTION = 0.5;
export const MAX_STEPS = 5;      // ticks per frame at most; a longer backlog is dropped (a slow frame)

export class FixedClock {
  constructor() { this.acc = 0; }
  reset() { this.acc = 0; }
  // Adds `dt` seconds of real time at `rate` (1, or SLOW_MOTION) and returns how many ticks to run.
  advance(dt, rate = 1) {
    this.acc += dt * rate;
    let steps = 0;
    while (this.acc >= TICK && steps < MAX_STEPS) { this.acc -= TICK; steps++; }
    if (steps === MAX_STEPS) this.acc = 0;
    return steps;
  }
  get alpha() { return this.acc / TICK; }
}

const span = runs => runs.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(' or ');
const inRuns = (runs, h) => runs.some(([a, b]) => h >= a && h <= b);

// The line shown after an attempt at an objective whose zone stands still:
//   "Released at hold 63 · Perfect is 64–67 · Lands 60–69"
// entry: windows.js data for the objective and shape; hold: ticks held. Perfect / Lands give the
// holds that work whenever the press comes; when none do, the holds that work for some press
// times, marked "sometimes".
export function practiceFeedback(entry, hold) {
  if (!entry) return null;
  const parts = [hold > 0 ? `Released at hold ${hold}` : 'No flip'];
  if (entry.perfect.length) parts.push(`Perfect is ${span(entry.perfect)}`);
  else if (entry.canPerfect.length) parts.push(`Perfect is sometimes ${span(entry.canPerfect)}`);
  else parts.push('No Perfect hold');
  if (entry.lands.length) parts.push(`Lands ${span(entry.lands)}`);
  else if (entry.canLand.length) parts.push(`Lands sometimes ${span(entry.canLand)}`);
  else parts.push('No hold lands');
  return parts.join(' · ');
}

// Where the hold was against the windows:
//   'perfect' (always Perfect) | 'maybe' (Perfect for some press times) | 'lands' | 'early' | 'late' | 'between'
export function holdVerdict(entry, hold) {
  if (!entry || !entry.canLand.length) return null;
  if (inRuns(entry.perfect, hold)) return 'perfect';
  if (inRuns(entry.canPerfect, hold)) return 'maybe';
  if (inRuns(entry.canLand, hold)) return 'lands';
  if (hold < entry.canLand[0][0]) return 'early';
  if (hold > entry.canLand[entry.canLand.length - 1][1]) return 'late';
  return 'between';
}
