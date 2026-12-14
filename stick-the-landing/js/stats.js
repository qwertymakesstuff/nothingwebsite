// Play statistics (Phase 6), under their own key, never inside the progress save or the settings:
//   stick-the-landing.stats = { version: 1, campaign: <section>, practice: <section> }
//   section = { flips, landings: { perfect, good, sloppy }, missed, wipeouts, pits, bestRotation,
//               bestStreak, levels, time }
//     flips         take-offs (every flip attempted)
//     landings      feet down in the zone, by grade
//     missed        feet down outside the zone, or in it without enough spin
//     wipeouts      fails other than a pit (crash, over- / under-rotated, lost balance)
//     pits          falls into a pit
//     bestRotation  the most rotation of a landing in the zone (degrees)
//     bestStreak    the longest run of Perfects in a row
//     levels        levels completed (campaign only; stays 0 in practice)
//     time          seconds played (the game running, not menus or pause)
// Practice and the tutorial count in `practice`; the campaign in `campaign`. Anything missing,
// negative or unreadable loads as 0; a corrupt key loads as all zeros. Resetting writes zeros here
// and nothing anywhere else.

import { STATS_KEY } from './config.js';

export const STATS_VERSION = 1;
export const STAT_SECTIONS = ['campaign', 'practice'];
const GRADES = ['perfect', 'good', 'sloppy'];

export const emptySection = () => ({ flips: 0, landings: { perfect: 0, good: 0, sloppy: 0 }, missed: 0, wipeouts: 0, pits: 0, bestRotation: 0, bestStreak: 0, levels: 0, time: 0 });
export const emptyStats = () => ({ version: STATS_VERSION, campaign: emptySection(), practice: emptySection() });

const count = n => (Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 1e9) : 0);
const amount = n => (Number.isFinite(n) && n > 0 ? Math.min(Math.round(n * 10) / 10, 1e9) : 0);

function sanitizeSection(raw) {
  const s = emptySection();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return s;
  for (const k of ['flips', 'missed', 'wipeouts', 'pits', 'bestStreak', 'levels']) s[k] = count(raw[k]);
  s.bestRotation = amount(raw.bestRotation);
  s.time = amount(raw.time);
  if (raw.landings && typeof raw.landings === 'object') for (const g of GRADES) s.landings[g] = count(raw.landings[g]);
  return s;
}

export function sanitizeStats(raw) {
  const s = emptyStats();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.version !== STATS_VERSION) return s;
  for (const k of STAT_SECTIONS) s[k] = sanitizeSection(raw[k]);
  return s;
}

export function loadStats(storage) {
  try { return sanitizeStats(JSON.parse(storage.getItem(STATS_KEY) || 'null')); } catch { return emptyStats(); }
}

export function saveStats(storage, stats) {
  try { storage.setItem(STATS_KEY, JSON.stringify(sanitizeStats(stats))); return true; } catch { return false; }
}

// Counts one game event into a section ('campaign' | 'practice'). Returns whether anything changed.
export function countEvent(stats, section, e) {
  const s = stats[section];
  if (!s) return false;
  switch (e.type) {
    case 'takeoff': s.flips++; return true;
    case 'complete':
      if (GRADES.includes(e.grade)) s.landings[e.grade]++;
      s.bestRotation = Math.max(s.bestRotation, Math.round((e.rotation || 0) * 10) / 10);
      s.bestStreak = Math.max(s.bestStreak, e.streak || 0);
      return true;
    case 'short': case 'outside': s.missed++; return true;
    case 'fail': if (e.reason === 'pit') s.pits++; else s.wipeouts++; return true;
    case 'levelComplete': if (section === 'campaign') { s.levels++; return true; } return false;
    default: return false;
  }
}

export function addTime(stats, section, seconds) {
  if (stats[section] && Number.isFinite(seconds) && seconds > 0) stats[section].time += seconds;
}

// Reset: zeros under the stats key only (progress and settings are never touched).
export function resetStats(storage) {
  const s = emptyStats();
  saveStats(storage, s);
  return s;
}
