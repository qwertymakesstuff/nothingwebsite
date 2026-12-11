// Pure presentation helpers: turn a result or a depth into what to draw and play. No DOM, no
// canvas, no audio, so these are unit tested. Rules are only read, never changed.

import { TIERS, OUTCOMES, ROCK_ZONES, FX_TIMING } from './config.js';

// Every result maps to one key: a tier id ('dirt' ... 'painite') or 'miss' | 'ambiguous' | 'timeout'.
export function effectKey(result) {
  return result.status === 'match' ? result.tier : result.status;
}

// { key, kind: 'tier' | 'outcome', name, color, fx, sfx?, points, durationMs }
export function effectFor(result) {
  const key = effectKey(result);
  const tier = TIERS.find(t => t.id === key);
  if (tier) {
    const durationMs = FX_TIMING.revealMs + (FX_TIMING.celebrateMs[tier.fx.celebrate] || FX_TIMING.settleMs);
    return { key, kind: 'tier', name: tier.name, color: tier.color, fx: tier.fx, sfx: tier.sfx, points: result.points, durationMs };
  }
  const outcome = OUTCOMES[key];
  if (!outcome) throw new Error(`No effect for result status: ${result.status}`);
  return { key, kind: 'outcome', name: outcome.name, color: outcome.color, fx: outcome.fx, points: 0, durationMs: FX_TIMING.revealMs + FX_TIMING.settleMs };
}

// How far (in tunnel heights) the tunnel advances for this result. Failures don't dig.
export function advanceFor(result) {
  return effectFor(result).fx.advance || 0;
}

const BLEND = 2;

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

// The rock zone at a point `x` tunnel heights along, blended into the next zone over the last
// BLEND before it starts. Returns { name, base, pebble, edge, pebbles, dark }.
export function zoneAt(x, zones = ROCK_ZONES) {
  let i = 0;
  while (i + 1 < zones.length && x >= zones[i + 1].from) i++;
  const cur = zones[i], next = zones[i + 1];
  const t = next ? Math.min(1, Math.max(0, (x - (next.from - BLEND)) / BLEND)) : 0;
  if (!next || t === 0) return { ...cur };
  return {
    name: t < 0.5 ? cur.name : next.name,
    base: mix(cur.base, next.base, t),
    pebble: mix(cur.pebble, next.pebble, t),
    edge: mix(cur.edge, next.edge, t),
    pebbles: Math.round(cur.pebbles + (next.pebbles - cur.pebbles) * t),
    dark: cur.dark + (next.dark - cur.dark) * t,
  };
}

// Where the tunnel starts (its first stretch, before any answer) in tunnel heights.
export const TUNNEL_START = 1.6;

// The tunnel laid out from a list of results: each gets { index, key, effect, x0, x1 } where
// x0..x1 is the stretch it dug (x0 === x1 for a failure, which digs nothing).
export function tunnelSegments(results, start = TUNNEL_START) {
  let x = start;
  return results.map((result, index) => {
    const effect = effectFor(result);
    const x0 = x;
    x += effect.fx.advance || 0;
    return { index, key: effect.key, effect, x0, x1: x };
  });
}
