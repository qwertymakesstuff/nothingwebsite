// Every sound in the game, synthesised with WebAudio: no sound files.
//
// The AudioContext is created only on the first user gesture (unlock()), and only if sound is
// on. Without WebAudio (Node, old browsers) every method is a silent no-op.
//
// Two buses feed the master volume: `game` (everything the world makes) and `ui` (menu clicks).
// setPaused(true) fades the game bus out, refuses new world sounds and stops the spin whoosh, so
// a paused game is silent (menu clicks and the result jingles still play on the ui bus);
// setHidden(true) suspends the whole context while the tab is hidden.
//
// Sounds (play(name, arg)):
//   crouch, takeoff                    the start of a flip
//   boing                              a take-off from a trampoline bed (World 2)
//   land { impact, grade }             a thud scaled by impact speed, plus a chime (Perfect),
//                                      a two-note ping (Good) or a scuff (Sloppy)
//   impact { speed, crate }            body parts and crates hitting things (rate-limited)
//   wipeout                            a failed landing or a crash
//   splash / fall                      into the water (harbour) / any other pit
//   short                              "Not enough spin"
//   miss                               landed outside the zone
//   complete                           objective complete
//   stars <n>                          level complete jingle: one rising note per star
//   failed                             out of lives
//   shatter { speed }                  a pane breaking (Phase 8): a bright crack and a burst of
//                                      noise, then a tinkle tail of small glassy notes (the
//                                      pieces landing), on the game bus like every world sound
//   move, select                       menu focus moved, button pressed
// spin(rate): the whoosh that follows the torso's angular speed (rad/s) while flying; 0 stops it.
// hum(level): the low motor drone of moving platforms, 0-1 (their speed near the camera); 0 stops
// it. Like the whoosh it is on the game bus and stops while paused or hidden.

const UI_SOUNDS = new Set(['stars', 'failed', 'move', 'select']);   // on the ui bus: heard over menus
const IMPACT_GAP = 0.06;      // s between two impact sounds at least
const IMPACT_MAX = 8;         // impact sounds per second at most

export function createAudio({ AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext } = {}) {
  let ctx = null, master = null, gameBus = null, uiBus = null, noiseBuf = null;
  let enabled = true, volume = 0.6, paused = false, hidden = false;
  let whoosh = null;                 // { src, filter, gain } while the spin sound runs
  let motor = null;                  // { osc, sub, filter, gain } while the platform hum runs
  let lastImpact = -1, impactWindow = [];
  let live = 0, made = 0;            // source nodes playing now / ever started (for the soak test)

  const level = v => v * v * 0.8;    // perceptual volume curve

  function ensure() {
    if (!enabled || !AudioContextClass) return false;
    if (!ctx) {
      try { ctx = new AudioContextClass(); } catch { ctx = null; return false; }
      master = ctx.createGain(); master.gain.value = level(volume); master.connect(ctx.destination);
      gameBus = ctx.createGain(); gameBus.gain.value = paused ? 0 : 1; gameBus.connect(master);
      uiBus = ctx.createGain(); uiBus.connect(master);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended' && !hidden) { try { ctx.resume(); } catch { /* best effort */ } }
    return true;
  }

  // a source node that cleans up after itself: disconnects its chain once it has ended
  function track(src, chain) {
    live++; made++;
    src.onended = () => { live--; for (const n of chain) { try { n.disconnect(); } catch { /* gone */ } } };
  }

  function tone(bus, type, freq, t, dur, peak, glide = null) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus);
    track(o, [o, g]);
    o.start(t); o.stop(t + dur + 0.03);
  }

  function noise(bus, t, dur, peak, freq, type = 'bandpass', glide = null, q = 1) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (glide) f.frequency.exponentialRampToValueAtTime(glide, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, peak), t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus);
    track(s, [s, f, g]);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.03);
  }

  const note = s => 523.25 * Math.pow(2, s / 12);   // semitones from C5
  const clamp01 = v => Math.max(0, Math.min(1, v));

  const SOUNDS = {
    crouch: t => { noise(gameBus, t, 0.1, 0.12, 420, 'lowpass'); tone(gameBus, 'sine', 150, t, 0.1, 0.06, 110); },
    takeoff: t => { noise(gameBus, t, 0.2, 0.16, 500, 'bandpass', 2400, 0.8); tone(gameBus, 'triangle', 196, t, 0.14, 0.05, 392); },
    land: (t, { impact = 4, grade = 'good' } = {}) => {
      const k = 0.25 + 0.75 * clamp01((impact - 2) / 8);         // ~2 m/s soft .. 10 m/s hard
      tone(gameBus, 'sine', 95, t, 0.2, 0.5 * k, 42);
      noise(gameBus, t, 0.12, 0.35 * k, 320, 'lowpass');
      if (grade === 'perfect') [0, 4, 7, 12].forEach((s, i) => { tone(gameBus, 'sine', note(s + 7), t + 0.03 + i * 0.045, 0.55, 0.09); tone(gameBus, 'triangle', note(s + 19), t + 0.05 + i * 0.045, 0.3, 0.025); });
      else if (grade === 'good') { tone(gameBus, 'triangle', note(7), t + 0.03, 0.22, 0.08); tone(gameBus, 'triangle', note(11), t + 0.1, 0.26, 0.08); }
      else if (grade === 'sloppy') { noise(gameBus, t + 0.02, 0.2, 0.14, 1300, 'bandpass', 600, 1.5); tone(gameBus, 'square', 150, t + 0.02, 0.12, 0.03, 120); }
    },
    impact: (t, { speed = 2, crate = false } = {}) => {
      const k = clamp01((speed - 1) / 7);
      noise(gameBus, t, 0.05 + 0.07 * k, 0.05 + 0.3 * k, crate ? 900 : 260 + 260 * k, crate ? 'bandpass' : 'lowpass', null, crate ? 3 : 1);
      if (crate) tone(gameBus, 'square', 210 + Math.random() * 40, t, 0.06, 0.025 + 0.04 * k, 160);
    },
    shatter: (t, { speed = 5 } = {}) => {
      const k = 0.5 + 0.5 * clamp01((speed - 2) / 8);
      noise(gameBus, t, 0.09, 0.42 * k, 5200, 'highpass');                    // the crack
      noise(gameBus, t, 0.32, 0.28 * k, 3200, 'bandpass', 1400, 0.9);          // the burst
      tone(gameBus, 'triangle', 2400, t, 0.05, 0.05 * k, 1800);
      // the tinkle tail: small high notes, scattered over half a second (fixed pattern)
      const TAIL = [[0.09, 3520], [0.15, 4186], [0.2, 3136], [0.27, 4699], [0.33, 3729], [0.42, 4435], [0.5, 3322], [0.61, 3951]];
      TAIL.forEach(([dt, f], i) => tone(gameBus, 'sine', f, t + dt, 0.12, (0.05 - i * 0.004) * k, f * 0.97));
    },
    boing: t => { tone(gameBus, 'sine', 130, t, 0.42, 0.22, 330); tone(gameBus, 'triangle', 260, t + 0.01, 0.3, 0.06, 620); noise(gameBus, t, 0.08, 0.1, 260, 'lowpass'); },
    wipeout: t => { tone(gameBus, 'sawtooth', 190, t, 0.35, 0.05, 80); noise(gameBus, t, 0.18, 0.2, 380, 'lowpass'); },
    splash: t => { noise(gameBus, t, 0.5, 0.3, 2600, 'bandpass', 500, 0.7); noise(gameBus, t + 0.05, 0.3, 0.12, 5000, 'highpass'); [0, 1, 2].forEach(i => tone(gameBus, 'sine', 600 + i * 180, t + 0.08 + i * 0.07, 0.08, 0.04, 1100 + i * 200)); },
    fall: t => { tone(gameBus, 'sine', 950, t, 0.6, 0.06, 240); noise(gameBus, t + 0.5, 0.2, 0.18, 300, 'lowpass'); },
    short: t => { tone(gameBus, 'triangle', note(-5), t, 0.16, 0.09, note(-6)); tone(gameBus, 'triangle', note(-9), t + 0.17, 0.32, 0.09, note(-11)); },
    miss: t => { tone(gameBus, 'triangle', note(-3), t, 0.12, 0.07); tone(gameBus, 'triangle', note(-8), t + 0.12, 0.2, 0.07); },
    complete: t => { tone(gameBus, 'sine', note(12), t, 0.15, 0.07); tone(gameBus, 'sine', note(19), t + 0.08, 0.25, 0.07); },
    stars: (t, n = 1) => {
      const steps = [0, 4, 7, 12];
      for (let i = 0; i < Math.max(1, Math.min(3, n)); i++) { tone(uiBus, 'triangle', note(steps[i]), t + i * 0.16, 0.32, 0.11); tone(uiBus, 'sine', note(steps[i] + 12), t + i * 0.16 + 0.02, 0.25, 0.04); }
      const end = t + Math.max(1, Math.min(3, n)) * 0.16;
      if (n >= 3) [0, 4, 7, 12].forEach((s, i) => tone(uiBus, 'sine', note(s + 12), end + i * 0.05, 0.5, 0.06));
      else tone(uiBus, 'triangle', note(steps[Math.min(3, n)]), end, 0.4, 0.08);
    },
    failed: t => [0, -3, -7].forEach((s, i) => tone(uiBus, 'triangle', note(s - 5), t + i * 0.18, 0.35, 0.08)),
    move: t => tone(uiBus, 'triangle', 880, t, 0.04, 0.05),
    select: t => { tone(uiBus, 'triangle', 660, t, 0.05, 0.08); tone(uiBus, 'triangle', 990, t + 0.04, 0.07, 0.06); },
  };

  function stopWhoosh(fade = 0.08) {
    if (!whoosh) return;
    const w = whoosh; whoosh = null;
    try {
      const t = ctx.currentTime;
      w.gain.gain.cancelScheduledValues(t);
      w.gain.gain.setTargetAtTime(0, t, fade / 3);
      w.src.stop(t + fade + 0.02);
    } catch { /* already stopped */ }
  }

  function stopMotor(fade = 0.15) {
    if (!motor) return;
    const m = motor; motor = null;
    try {
      const t = ctx.currentTime;
      m.gain.gain.cancelScheduledValues(t);
      m.gain.gain.setTargetAtTime(0, t, fade / 3);
      m.osc.stop(t + fade + 0.02); m.sub.stop(t + fade + 0.02);
    } catch { /* already stopped */ }
  }
  return {
    // call from a user gesture (pointerdown, keydown, touchend, click); safe to call every time
    unlock() { return ensure(); },
    get started() { return !!ctx; },

    configure({ sound, volume: v } = {}) {
      if (typeof sound === 'boolean') enabled = sound;
      if (Number.isFinite(v)) volume = Math.max(0, Math.min(1, v));
      if (!enabled) { stopWhoosh(0.03); stopMotor(0.03); }
      if (master) master.gain.setTargetAtTime(enabled ? level(volume) : 0, ctx.currentTime, 0.02);
      if (enabled && ctx) ensure();          // never creates the context: only unlock() does
    },

    play(name, arg) {
      if (!enabled || hidden || !SOUNDS[name] || !ctx) return false;
      if (paused && !UI_SOUNDS.has(name)) return false;
      if (name === 'impact') {
        const now = ctx.currentTime;
        impactWindow = impactWindow.filter(x => now - x < 1);
        if (now - lastImpact < IMPACT_GAP || impactWindow.length >= IMPACT_MAX) return false;
        lastImpact = now; impactWindow.push(now);
      }
      if (name === 'land') lastImpact = ctx.currentTime + 0.1;   // the feet's own contacts are part of the thud
      try { SOUNDS[name](ctx.currentTime + 0.005, arg); return true; } catch { return false; }
    },

    // the flying whoosh: rate = |angular speed| of the torso in rad/s (0 = not flying)
    spin(rate) {
      if (!ctx || !enabled || paused || hidden || !(rate > 1.5)) { stopWhoosh(); return; }
      const k = clamp01((rate - 1.5) / 18);
      const t = ctx.currentTime;
      if (!whoosh) {
        const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
        const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.Q.value = 1.4; filter.frequency.value = 500;
        const gain = ctx.createGain(); gain.gain.value = 0;
        src.connect(filter); filter.connect(gain); gain.connect(gameBus);
        track(src, [src, filter, gain]);
        src.start(t, Math.random() * 0.5);
        whoosh = { src, filter, gain };
      }
      whoosh.filter.frequency.setTargetAtTime(380 + 1500 * k, t, 0.03);
      whoosh.gain.gain.setTargetAtTime(0.03 + 0.2 * k, t, 0.03);
    },

    // the platforms' motor drone: level 0-1 (0 = none moving / none near)
    hum(lvl) {
      if (!ctx || !enabled || paused || hidden || !(lvl > 0.02)) { stopMotor(); return; }
      const k = clamp01(lvl), t = ctx.currentTime;
      if (!motor) {
        const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 55;
        const sub = ctx.createOscillator(); sub.type = 'sine'; sub.frequency.value = 110;
        const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 240; filter.Q.value = 2;
        const gain = ctx.createGain(); gain.gain.value = 0;
        osc.connect(filter); sub.connect(filter); filter.connect(gain); gain.connect(gameBus);
        track(osc, [osc, filter, gain]); track(sub, [sub]);
        osc.start(t); sub.start(t);
        motor = { osc, sub, filter, gain };
      }
      motor.osc.frequency.setTargetAtTime(48 + 14 * k, t, 0.1);
      motor.filter.frequency.setTargetAtTime(180 + 200 * k, t, 0.1);
      motor.gain.gain.setTargetAtTime(0.035 * k, t, 0.1);
    },
    setPaused(on) {
      paused = !!on;
      if (paused) { stopWhoosh(0.05); stopMotor(0.05); }
      if (gameBus) gameBus.gain.setTargetAtTime(paused ? 0 : 1, ctx.currentTime, 0.02);
    },

    setHidden(on) {
      hidden = !!on;
      if (!ctx) return;
      if (hidden) { stopWhoosh(0.01); stopMotor(0.01); try { ctx.suspend(); } catch { /* best effort */ } }
      else if (enabled) { try { ctx.resume(); } catch { /* best effort */ } }
    },

    // for tests and the soak run: playing source nodes now, ever started, whether the whoosh / hum runs
    stats() { return { live, made, whoosh: !!whoosh, hum: !!motor, state: ctx ? ctx.state : 'none' }; },
  };
}
