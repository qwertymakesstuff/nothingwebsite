// Names and fixed settings. The game's name lives here only, so a rename is one edit
// (plus index.html's <title>, the banner and the site listings).

export const GAME_NAME = 'Stick the Landing';
export const SLUG = 'stick-the-landing';

// localStorage keys are prefixed with the slug so they never clash with other games on the site.
export const STORAGE_PREFIX = SLUG + '.';
// Phase 1 kept one number here ({ best }). It is migrated into SAVE_KEY's level 1 and removed.
export const BEST_KEY = STORAGE_PREFIX + 'best';
// Campaign progress: { version: 2, levels: { <level id>: { best, stars } } }
export const SAVE_KEY = STORAGE_PREFIX + 'progress';
// Sound settings { sound, volume }: kept apart from progress, so neither can touch the other.
export const SETTINGS_KEY = STORAGE_PREFIX + 'settings';
export const STATS_KEY = STORAGE_PREFIX + 'stats';   // Phase 6: play statistics (stats.js)

// Simulation clock. The game ticks at 60 Hz; each tick runs SUBSTEPS physics steps.
export const TICK_HZ = 60;
export const TICK = 1 / TICK_HZ;
export const SUBSTEPS = 2;
export const VELOCITY_ITERATIONS = 10;
export const POSITION_ITERATIONS = 8;

export const GRAVITY = -9.81;
export const LIVES = 5;               // Phase 4: was 3

// Camera: the default frame is about 11.8 x 6.6 m (16:9) with the player 1.94 m below its centre.
export const VIEW_W = 11.8;
export const VIEW_H = 6.6375; // 11.8 * 9 / 16
export const CAMERA_OFFSET_Y = 1.94;
