// Names and tunable rules for Dig. The working title lives here only (index.html's <title> and
// <h1> are overwritten from GAME_NAME at start-up), so a rename is one edit here plus the folder
// name, the banner and the site listings.

export const GAME_NAME = 'Dig';
export const SLUG = 'dig';

// Ore tiers from most obvious to most niche. `points` grows steeply so one niche answer outweighs
// a run of obvious ones. `color` is used by the UI only.
export const TIERS = [
  { id: 'dirt',    name: 'Dirt',    points: 1,    color: '#8a6a4a' },
  { id: 'stone',   name: 'Stone',   points: 3,    color: '#9a9a9a' },
  { id: 'coal',    name: 'Coal',    points: 8,    color: '#4a4a4a' },
  { id: 'iron',    name: 'Iron',    points: 20,   color: '#d8a07a' },
  { id: 'gold',    name: 'Gold',    points: 50,   color: '#f2c94c' },
  { id: 'emerald', name: 'Emerald', points: 120,  color: '#2ecc71' },
  { id: 'diamond', name: 'Diamond', points: 300,  color: '#6ee7f9' },
  { id: 'painite', name: 'Painite', points: 1000, color: '#c0392b' },
];

export const CONFIG = {
  tiers: TIERS,
  timerSeconds: 25,
  promptsPerRun: 7,
  // Depth reached = total points × metresPerPoint.
  metresPerPoint: 1,
  // Typo tolerance: guesses (and the answers they are compared with) need at least this many
  // letters/digits, ignoring spaces, before one edit is forgiven. Shorter answers must be exact.
  minTypoLength: 6,
  maxTypoDistance: 1,
  // How many of the most niche answers the end-of-run summary lists per prompt.
  summaryBestCount: 3,
  // After an answer, Enter is ignored for this long so a double-tap can't skip the result.
  advanceGuardMs: 400,
};
