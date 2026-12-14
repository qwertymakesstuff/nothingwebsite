// Campaign progress in localStorage, under keys prefixed with the game's slug:
//   stick-the-landing.progress = { version: 2, levels: { <level id>: { best, stars } } }
// Bests and stars only ever go up. The Phase 1 save (stick-the-landing.best = { best }) is
// migrated into level 1 and its key removed only after the new save has been written and read
// back. Every storage access is wrapped in try/catch: private browsing, a full disk or a blocked
// storage API just means nothing is kept; a corrupt save falls back to a fresh one.

import { BEST_KEY, SAVE_KEY } from './config.js';
import { LEVELS, starsFor } from './levels.js';
import { SHAPES, SHAPE_ORDER } from './tuning.js';
import { CAMPAIGN, worldOf } from './worlds.js';

export const SAVE_VERSION = 2;

export function memoryStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}

export function defaultStorage() {
  try { return globalThis.localStorage ?? memoryStorage(); } catch { return memoryStorage(); }
}

export const emptyProgress = () => ({ version: SAVE_VERSION, levels: {} });

const cleanScore = n => (Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), 1e9) : 0);

// Keeps only well-formed entries; anything else (wrong version, wrong types) gives a fresh save.
function sanitize(v) {
  const out = emptyProgress();
  if (!v || typeof v !== 'object' || v.version !== SAVE_VERSION || !v.levels || typeof v.levels !== 'object') return null;
  for (const [id, e] of Object.entries(v.levels)) {
    if (!e || typeof e !== 'object') continue;
    const stars = Number.isInteger(e.stars) ? Math.max(0, Math.min(3, e.stars)) : 0;
    const best = cleanScore(e.best);
    if (stars || best) out.levels[id] = { best, stars };
  }
  return out;
}

function read(storage, key) {
  try { const raw = storage.getItem(key); return raw ? JSON.parse(raw) : null; } catch { return undefined; }
}

function write(storage, progress) {
  try {
    const text = JSON.stringify(progress);
    storage.setItem(SAVE_KEY, text);
    return storage.getItem(SAVE_KEY) === text;
  } catch { return false; }
}

// The Phase 1 single best (a number or { best }), or 0.
export function loadOldBest(storage) {
  const v = read(storage, BEST_KEY);
  return cleanScore(typeof v === 'number' ? v : v?.best);
}

export function loadProgress(storage) {
  const progress = sanitize(read(storage, SAVE_KEY)) || emptyProgress();
  const old = loadOldBest(storage);
  if (old > 0) {
    // a Phase 1 best was only ever saved on completing the level, so it is at least one star
    const id = LEVELS[0].id, e = progress.levels[id] || { best: 0, stars: 0 };
    progress.levels[id] = { best: Math.max(e.best, old), stars: Math.max(e.stars, starsFor(LEVELS[0], old)) };
    if (write(storage, progress)) { try { storage.removeItem(BEST_KEY); } catch { /* ignore */ } }
  }
  return progress;
}

// Records a completed level. Returns what changed; the stored best and stars never go down.
// score: the total (base + streak and lives bonuses, Phase 6), stored as the best.
// base: the landing points without bonuses; the stars are judged on it (default: the score, as
// before Phase 6). Bests saved before Phase 6 were base-only; they stay as they are.
export function recordResult(storage, progress, level, score, base = score) {
  const e = progress.levels[level.id] || { best: 0, stars: 0 };
  const s = cleanScore(score), stars = starsFor(level, cleanScore(base));
  const result = { best: Math.max(e.best, s), stars: Math.max(e.stars, stars), earned: stars, newBest: s > e.best, newStars: stars > e.stars };
  progress.levels[level.id] = { best: result.best, stars: result.stars };
  write(storage, progress);
  return result;
}

export const levelStars = (progress, id) => progress.levels[id]?.stars || 0;
export const levelBest = (progress, id) => progress.levels[id]?.best || 0;
// Level 1 is always open; each later level opens when the one before it has been completed, and
// a world's levels also need the world's total-star requirement (World 2: 10). i indexes CAMPAIGN
// (World 1 first, so World 1's indexes are unchanged).
export const isUnlocked = (progress, i) => !lockReason(progress, i);
// Why level i is locked ({ level } = finish that level first, { stars } = earn that many stars
// in total), or null when it is open. Both can apply; the level comes first.
export function lockReason(progress, i) {
  const lv = CAMPAIGN[i];
  if (!lv) return { level: i };
  if (i > 0 && levelStars(progress, CAMPAIGN[i - 1].id) < 1) return { level: i - 1 };
  const need = worldOf(lv).stars;
  if (totalStars(progress) < need) return { stars: need };
  return null;
}

// Shape unlocks (Phase 4) are derived from the stars already saved, so they need no save data:
// a player who already has enough stars has the shape at once.
export const totalStars = progress => CAMPAIGN.reduce((sum, lv) => sum + levelStars(progress, lv.id), 0);
export const shapeUnlocked = (progress, id) => !!SHAPES[id] && totalStars(progress) >= SHAPES[id].unlock;
export const unlockedShapes = progress => SHAPE_ORDER.filter(id => shapeUnlocked(progress, id));
// Shapes whose star requirement a result has just crossed (before < unlock <= after) and whose
// notice has not been shown yet (`seen`, from the settings). Order as SHAPE_ORDER.
export const newUnlocks = (before, after, seen = []) =>
  SHAPE_ORDER.filter(id => SHAPES[id].unlock > before && SHAPES[id].unlock <= after && !seen.includes(id));
