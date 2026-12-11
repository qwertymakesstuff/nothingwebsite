// Names and tunable rules for Dig. The working title lives here only (index.html's <title> and
// <h1> are overwritten from GAME_NAME at start-up), so a rename is one edit here plus the folder
// name, the banner and the site listings.

export const GAME_NAME = 'Dig';
export const SLUG = 'dig';

// Ore tiers from most obvious to most niche. `points` grows steeply so one niche answer outweighs
// a run of obvious ones. Everything after `points` is presentation only (Phase 2):
//   color   the tier's chip and ore colour
//   fx      the dig on the tunnel canvas (js/scene.js, js/art.js):
//             shape     ore silhouette, different per tier so tiers read without colour
//             sparkles  twinkles around the ore; glow 0-1 halo behind it
//             chips     rock chunks knocked off the face
//             advance   how far the tunnel advances, in tunnel heights. It grows with the tier's
//                       rank, not its points, so a whole run stays a sensible length on screen
//             ores      ore pieces exposed in the newly cut rock (diamond: the gems of its wall)
//             celebrate null | 'diamond' (a wall of diamonds) | 'painite' (a glowing crystal pocket)
//   sfx     the reveal sound (js/sound.js): notes (semitones over `root` Hz) played `gap` s apart
//           on `wave`; shimmer 0-1 adds high partials. Pitch and brightness rise with the tier.
export const TIERS = [
  { id: 'dirt',    name: 'Dirt',    points: 1,    color: '#8a6a4a',
    fx: { shape: 'clod',    sparkles: 0,  glow: 0,    chips: 6,  advance: 0.6, ores: 2,   celebrate: null },
    sfx: { root: 98,  notes: [0],                      wave: 'sine',     gap: 0,    shimmer: 0 } },
  { id: 'stone',   name: 'Stone',   points: 3,    color: '#9a9a9a',
    fx: { shape: 'rock',    sparkles: 0,  glow: 0,    chips: 8,  advance: 0.8, ores: 2,   celebrate: null },
    sfx: { root: 131, notes: [0],                      wave: 'triangle', gap: 0,    shimmer: 0 } },
  { id: 'coal',    name: 'Coal',    points: 8,    color: '#4a4a4a',
    fx: { shape: 'lump',    sparkles: 0,  glow: 0,    chips: 10, advance: 1.0, ores: 3, celebrate: null },
    sfx: { root: 165, notes: [0, 7],                   wave: 'triangle', gap: 0.07, shimmer: 0 } },
  { id: 'iron',    name: 'Iron',    points: 20,   color: '#d8a07a',
    fx: { shape: 'vein',    sparkles: 3,  glow: 0.2,  chips: 10, advance: 1.3, ores: 3, celebrate: null },
    sfx: { root: 220, notes: [0, 7, 12],               wave: 'square',   gap: 0.06, shimmer: 0.1 } },
  { id: 'gold',    name: 'Gold',    points: 50,   color: '#f2c94c',
    fx: { shape: 'nugget',  sparkles: 8,  glow: 0.45, chips: 12, advance: 1.6, ores: 4, celebrate: null },
    sfx: { root: 262, notes: [0, 4, 7, 12],            wave: 'triangle', gap: 0.06, shimmer: 0.3 } },
  { id: 'emerald', name: 'Emerald', points: 120,  color: '#2ecc71',
    fx: { shape: 'prism',   sparkles: 14, glow: 0.6,  chips: 12, advance: 2.0, ores: 5,   celebrate: null },
    sfx: { root: 330, notes: [0, 4, 7, 11, 14],        wave: 'sine',     gap: 0.06, shimmer: 0.6 } },
  { id: 'diamond', name: 'Diamond', points: 300,  color: '#6ee7f9',
    fx: { shape: 'gem',     sparkles: 30, glow: 0.9,  chips: 14, advance: 2.6, ores: 16, celebrate: 'diamond' },
    sfx: { root: 392, notes: [0, 4, 7, 12, 16, 19, 24], wave: 'triangle', gap: 0.05, shimmer: 1 } },
  { id: 'painite', name: 'Painite', points: 1000, color: '#c0392b',
    fx: { shape: 'crystal', sparkles: 36, glow: 1,    chips: 16, advance: 3.2, ores: 7,   celebrate: 'painite' },
    sfx: { root: 147, notes: [0, 3, 7, 10, 14, 17],    wave: 'sine',     gap: 0.11, shimmer: 1 } },
];

// The three ways a prompt can end without ore; none of them advances the tunnel. Presentation only.
//   miss       wrong answer: rocks drop from the roof, a short shake, the miner flinches (cave-in)
//   ambiguous  the pick bounces off the face with a "tink" and a spark; "?" cracks and a crumble
//   timeout    the miner stops and slumps, the lantern flickers low
export const OUTCOMES = {
  miss:      { name: 'Cave-in!',          color: '#7a2e22', fx: { rocks: 12, shake: 7, advance: 0 } },
  ambiguous: { name: 'Be more specific',  color: '#8a6d1f', fx: { bounce: true, dust: 14, advance: 0 } },
  timeout:   { name: 'Time\'s up',        color: '#5a4a6a', fx: { flicker: 5, advance: 0 } },
};

// The rock gets darker and denser the further the tunnel goes. `from` is the tunnel length in
// tunnel heights; colours blend over the last 2 before each zone starts.
//   base      rock between the pebbles; pebble  the cobbles; edge  their outlines
//   pebbles   cobbles per tile (density); dark  0-1 how much the lanterns have to fight
export const ROCK_ZONES = [
  { from: 0,  name: 'Soft earth',  base: '#a8743f', pebble: '#c08a50', edge: '#6b4420', pebbles: 26, dark: 0.0 },
  { from: 4,  name: 'Clay',        base: '#94612f', pebble: '#ad7743', edge: '#5a3818', pebbles: 34, dark: 0.12 },
  { from: 9,  name: 'Hard rock',   base: '#6f5134', pebble: '#86654a', edge: '#3f2b18', pebbles: 44, dark: 0.3 },
  { from: 15, name: 'Deep rock',   base: '#4a3a2d', pebble: '#5e4b3c', edge: '#271b12', pebbles: 56, dark: 0.5 },
];

// The tunnel cavity and floor colours (smooth and lighter than the rock).
export const TUNNEL_STYLE = { cavity: '#e3c28c', cavityDeep: '#b99566', floor: '#8a6038', outline: '#4a2c12' };

// When things happen in a strike, in ms after the answer is sent. The sound uses the same times.
export const FX_TIMING = {
  impactMs: 180,       // the pick hits the block
  revealMs: 380,       // the ore (or failure) shows; the result label appears
  advanceMs: 520,      // the face moves back (and the miner steps forward), from impactMs on
  celebrateMs: { diamond: 1600, painite: 2600 },
  settleMs: 1100,      // any other result's animation length
  painitePulseMs: 5000, // the painite glow pulses this long, then holds still (the loop stops)
};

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
  // After a timeout, "Time's up" stays up at least this long even if Enter is held down.
  timeoutGuardMs: 1200,
  // The timer turns urgent (colour, pulse, a tick each second) for this many final seconds.
  urgentSeconds: 5,
  // Particle cap for the tunnel canvas, so phones stay smooth.
  maxParticles: 80,
};

// localStorage key for the mute toggle ('1' = muted). Prefixed with the slug like other games.
export const MUTE_KEY = SLUG + '.muted';
