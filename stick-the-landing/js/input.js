// One-button input: Space, mouse or touch anywhere (except on buttons and menus) holds the button.
// R restarts the objective, Esc / P pauses (or goes back in menus), M mutes / unmutes (anywhere),
// F1 toggles the debug overlay. Q / E cycle the shape (tuck, pike, layout) and 1 / 2 / 3 pick one;
// the game only lets it change while the player stands at a spawn.
// The bindings are the KEYS table below, so they are easy to change. While a menu is open
// (`enabled` false) Space and R are left alone, so Space presses the focused button as usual.

export const KEYS = {
  action: ['Space'],
  restart: ['KeyR'],
  pause: ['Escape', 'KeyP'],
  debug: ['F1'],
  mute: ['KeyM'],
  shapePrev: ['KeyQ'],
  shapeNext: ['KeyE'],
  shape: [['Digit1', 'Numpad1'], ['Digit2', 'Numpad2'], ['Digit3', 'Numpad3']],
};

// Pointer presses on these never hold the button (the shape chip is a button, so tapping it never
// starts a flip). Pure, so it can be tested without a DOM: anything with closest() is checked.
export const UI_SELECTOR = 'button, a, .screen, input, label';
export const isUiTarget = target => !!(target && typeof target.closest === 'function' && target.closest(UI_SELECTOR));

// The shape key a code stands for: { step: -1 | 1 } or { index }, or null.
export function shapeKey(code) {
  if (KEYS.shapePrev.includes(code)) return { step: -1 };
  if (KEYS.shapeNext.includes(code)) return { step: 1 };
  const index = KEYS.shape.findIndex(list => list.includes(code));
  return index >= 0 ? { index } : null;
}

export class Input {
  constructor(target = window) {
    this.keys = new Set();
    this.pointers = new Set();
    this.handlers = {};
    this.enabled = true;
    const has = (list, code) => list.includes(code);
    target.addEventListener('keydown', e => {
      if (has(KEYS.action, e.code)) {
        if (!this.enabled) return;
        e.preventDefault();
        if (!e.repeat) this.keys.add(e.code);
        return;
      }
      if (e.repeat) return;
      if (has(KEYS.restart, e.code)) { if (this.enabled) { e.preventDefault(); this.fire('restart'); } }
      else if (has(KEYS.pause, e.code)) { e.preventDefault(); this.fire('pause'); }
      else if (has(KEYS.debug, e.code)) { e.preventDefault(); this.fire('debug'); }
      else if (has(KEYS.mute, e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) this.fire('mute');
      else if (this.enabled && !e.ctrlKey && !e.metaKey && !e.altKey) { const k = shapeKey(e.code); if (k) this.fire('shape', k); }
    });
    target.addEventListener('keyup', e => {
      if (!has(KEYS.action, e.code)) return;
      this.keys.delete(e.code);
      if (this.enabled) e.preventDefault(); // in a menu, Space keyup is what presses the focused button
    });
    const ignore = e => isUiTarget(e.target);
    target.addEventListener('pointerdown', e => {
      if (!this.enabled || ignore(e) || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      this.pointers.add(e.pointerId);
    });
    const up = e => this.pointers.delete(e.pointerId);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
    target.addEventListener('blur', () => this.releaseAll());
    target.addEventListener('contextmenu', e => { if (!ignore(e)) e.preventDefault(); });
  }

  get held() { return this.keys.size > 0 || this.pointers.size > 0; }
  releaseAll() { this.keys.clear(); this.pointers.clear(); }
  setEnabled(on) { this.enabled = on; this.releaseAll(); }
  on(name, fn) { this.handlers[name] = fn; }
  fire(name, arg) { this.handlers[name]?.(arg); }
}
