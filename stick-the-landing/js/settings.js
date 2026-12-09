// Settings, saved under their own key (SETTINGS_KEY), never inside the progress save:
//   stick-the-landing.settings = { sound: true, volume: 0.6, shape: 'tuck', seenUnlocks: [] }
//   shape        the shape last chosen (Phase 4); whether it is unlocked is checked on use
//   seenUnlocks  shapes whose "New trick unlocked" notice has been shown, so it shows once
// Anything missing, out of range or unreadable falls back to the defaults.

import { SETTINGS_KEY } from './config.js';
import { SHAPES, SHAPE_ORDER, DEFAULT_SHAPE } from './tuning.js';

export const defaultSettings = () => ({ sound: true, volume: 0.6, shape: DEFAULT_SHAPE, seenUnlocks: [] });

export function sanitizeSettings(raw) {
  const s = defaultSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return s;
  if (typeof raw.sound === 'boolean') s.sound = raw.sound;
  if (typeof raw.volume === 'number' && Number.isFinite(raw.volume)) s.volume = Math.round(Math.min(1, Math.max(0, raw.volume)) * 100) / 100;
  if (typeof raw.shape === 'string' && Object.hasOwn(SHAPES, raw.shape)) s.shape = raw.shape;
  if (Array.isArray(raw.seenUnlocks)) s.seenUnlocks = SHAPE_ORDER.filter(id => raw.seenUnlocks.includes(id));
  return s;
}

export function loadSettings(storage) {
  try { return sanitizeSettings(JSON.parse(storage.getItem(SETTINGS_KEY) || 'null')); } catch { return defaultSettings(); }
}

export function saveSettings(storage, settings) {
  try { storage.setItem(SETTINGS_KEY, JSON.stringify(sanitizeSettings(settings))); return true; } catch { return false; }
}
