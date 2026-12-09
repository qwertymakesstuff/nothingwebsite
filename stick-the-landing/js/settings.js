// Sound settings, saved under their own key (SETTINGS_KEY), never inside the progress save:
//   stick-the-landing.settings = { sound: true, volume: 0.6 }
// Anything missing, out of range or unreadable falls back to the defaults.

import { SETTINGS_KEY } from './config.js';

export const defaultSettings = () => ({ sound: true, volume: 0.6 });

export function sanitizeSettings(raw) {
  const s = defaultSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return s;
  if (typeof raw.sound === 'boolean') s.sound = raw.sound;
  if (typeof raw.volume === 'number' && Number.isFinite(raw.volume)) s.volume = Math.round(Math.min(1, Math.max(0, raw.volume)) * 100) / 100;
  return s;
}

export function loadSettings(storage) {
  try { return sanitizeSettings(JSON.parse(storage.getItem(SETTINGS_KEY) || 'null')); } catch { return defaultSettings(); }
}

export function saveSettings(storage, settings) {
  try { storage.setItem(SETTINGS_KEY, JSON.stringify(sanitizeSettings(settings))); return true; } catch { return false; }
}
