// Settings, saved under their own key (SETTINGS_KEY), never inside the progress save:
//   stick-the-landing.settings = { sound: true, volume: 0.6, shape: 'tuck', seenUnlocks: [] }
//   shape        the shape last chosen (Phase 4); whether it is unlocked is checked on use
//   seenUnlocks  shapes whose "New trick unlocked" notice has been shown, so it shows once
// Phase 6 (same key, same rules):
//   tutorialDone  the tutorial was finished or skipped (it then only runs from "How to play")
//   outfit        the outfit last chosen (outfits.js); whether it is unlocked is checked on use
//   seenOutfits   outfits whose "New outfit unlocked" notice has been shown
// Anything missing, out of range or unreadable falls back to the defaults.

import { SETTINGS_KEY, STORAGE_PREFIX } from './config.js';
import { SHAPES, SHAPE_ORDER, DEFAULT_SHAPE } from './tuning.js';
import { OUTFIT_IDS, DEFAULT_OUTFIT } from './outfits.js';

export const defaultSettings = () => ({ sound: true, volume: 0.6, shape: DEFAULT_SHAPE, seenUnlocks: [], tutorialDone: false, outfit: DEFAULT_OUTFIT, seenOutfits: [] });

export function sanitizeSettings(raw) {
  const s = defaultSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return s;
  if (typeof raw.sound === 'boolean') s.sound = raw.sound;
  if (typeof raw.volume === 'number' && Number.isFinite(raw.volume)) s.volume = Math.round(Math.min(1, Math.max(0, raw.volume)) * 100) / 100;
  if (typeof raw.shape === 'string' && Object.hasOwn(SHAPES, raw.shape)) s.shape = raw.shape;
  if (Array.isArray(raw.seenUnlocks)) s.seenUnlocks = SHAPE_ORDER.filter(id => raw.seenUnlocks.includes(id));
  if (typeof raw.tutorialDone === 'boolean') s.tutorialDone = raw.tutorialDone;
  if (typeof raw.outfit === 'string' && OUTFIT_IDS.includes(raw.outfit)) s.outfit = raw.outfit;
  if (Array.isArray(raw.seenOutfits)) s.seenOutfits = OUTFIT_IDS.filter(id => raw.seenOutfits.includes(id));
  return s;
}

export function loadSettings(storage) {
  try { return sanitizeSettings(JSON.parse(storage.getItem(SETTINGS_KEY) || 'null')); } catch { return defaultSettings(); }
}

export function saveSettings(storage, settings) {
  try { storage.setItem(SETTINGS_KEY, JSON.stringify(sanitizeSettings(settings))); return true; } catch { return false; }
}

// ── Display settings (Phase 7) ────────────────────────────────────────────────
// Kept in settings.js but under their own key, so the settings object above (and the tests that
// pin it) is unchanged:
//   stick-the-landing.display = { quality: 'high', autoReplay: true, autoLowDone: false }
//   quality      'high' | 'low': Low drops weather, the motion trail, the detail layers and the
//                shading (render.js / scenery.js)
//   autoReplay   automatic instant replays in the campaign (replay.js)
//   autoLowDone  the one-time switch to Low on a slow device has happened (it never happens twice)
export const DISPLAY_KEY = STORAGE_PREFIX + 'display';
export const QUALITY_IDS = ['high', 'low'];
export const defaultDisplay = () => ({ quality: 'high', autoReplay: true, autoLowDone: false });

export function sanitizeDisplay(raw) {
  const d = defaultDisplay();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return d;
  if (typeof raw.quality === 'string' && QUALITY_IDS.includes(raw.quality)) d.quality = raw.quality;
  if (typeof raw.autoReplay === 'boolean') d.autoReplay = raw.autoReplay;
  if (typeof raw.autoLowDone === 'boolean') d.autoLowDone = raw.autoLowDone;
  return d;
}

export function loadDisplay(storage) {
  try { return sanitizeDisplay(JSON.parse(storage.getItem(DISPLAY_KEY) || 'null')); } catch { return defaultDisplay(); }
}

export function saveDisplay(storage, display) {
  try { storage.setItem(DISPLAY_KEY, JSON.stringify(sanitizeDisplay(display))); return true; } catch { return false; }
}

// The automatic switch to Low: true once frames have stayed slower than SLOW_FRAME for SLOW_FOR
// seconds on High. Pure: feed it every frame's dt; `ema` smooths single hitches away, and the
// first SLOW_GRACE seconds (a level start, while the caches are drawn) are not counted.
export const SLOW_FRAME = 0.020, SLOW_FOR = 3, SLOW_GRACE = 1;
export function slowWatch(state, dt) {
  const st = state || { ema: 1 / 60, slow: 0, grace: SLOW_GRACE };
  if (st.grace > 0) { st.grace -= dt; st.trip = false; return st; }
  st.ema += (dt - st.ema) * 0.15;
  st.slow = st.ema > SLOW_FRAME ? st.slow + dt : 0;
  st.trip = st.slow >= SLOW_FOR;
  return st;
}
