// Every sound in Dig, synthesised with WebAudio: no sound files.
//
// The AudioContext is created only by unlock(), which main.js calls from a user gesture (a click
// or key press), and only while sound is on. Before that, and without WebAudio (Node, old
// browsers), every method is a silent no-op that returns false.
// Mute is saved in localStorage under MUTE_KEY ('1' muted, '0' on) and read at start-up.
//
// Sounds:
//   strike            the pick hitting the block (at FX_TIMING.impactMs)
//   reveal <tier>     per-tier notes from TIERS[].sfx: pitch and brightness rise with the tier
//   diamond           a fanfare chord and high pings, after the reveal
//   painite           a low swelling drone, then inharmonic bells: nothing else sounds like it
//   caveIn            a low rumble with clattering stones
//   ambiguous         a two-note "uh-uh" over a dry crumble
//   timeout           the lantern fizzing out and the pick clanking down
//   tick              the last seconds of the timer
// playResult(result) plays the right sequence for any result, timed to the scene.

import { TIERS, FX_TIMING, MUTE_KEY } from './config.js';

export function loadMuted(storage) {
  try { return storage?.getItem(MUTE_KEY) === '1'; } catch { return false; }
}

export function saveMuted(storage, muted) {
  try { storage?.setItem(MUTE_KEY, muted ? '1' : '0'); return true; } catch { return false; }
}

export function createSound({
  AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext,
  storage = globalThis.localStorage,
} = {}) {
  let ctx = null, master = null, noiseBuf = null;
  let muted = loadMuted(storage);
  let live = 0, made = 0;

  function ensure() {
    if (muted || !AudioContextClass) return false;
    if (!ctx) {
      try { ctx = new AudioContextClass(); } catch { ctx = null; return false; }
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch { /* best effort */ } }
    return true;
  }

  // Only plays once a gesture has unlocked the context.
  const ready = () => !!ctx && !muted;

  function track(src, chain) {
    live++; made++;
    src.onended = () => { live--; for (const n of chain) { try { n.disconnect(); } catch { /* gone */ } } };
  }

  function env(g, t, peak, attack, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  function tone(type, freq, t, dur, peak, { glide = null, attack = 0.008, filter = null } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur);
    env(g, t, peak, attack, dur);
    const chain = [o, g];
    if (filter) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.setValueAtTime(filter[0], t);
      if (filter[1]) f.frequency.exponentialRampToValueAtTime(filter[1], t + dur);
      o.connect(f); f.connect(g); chain.push(f);
    } else o.connect(g);
    g.connect(master);
    track(o, chain);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise(t, dur, peak, freq, { type = 'bandpass', glide = null, q = 1, attack = 0.004 } = {}) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (glide) f.frequency.exponentialRampToValueAtTime(glide, t + dur);
    const g = ctx.createGain();
    env(g, t, peak, attack, dur);
    s.connect(f); f.connect(g); g.connect(master);
    track(s, [s, f, g]);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }

  const semis = (root, n) => root * 2 ** (n / 12);

  const SOUNDS = {
    strike(t) {
      noise(t, 0.07, 0.5, 2600, { type: 'highpass' });
      tone('square', 1900, t, 0.06, 0.05, { glide: 1300 });
      tone('sine', 140, t, 0.14, 0.35, { glide: 55 });
    },
    reveal(t, tierId) {
      const tier = TIERS.find(x => x.id === tierId);
      if (!tier) return false;
      const { root, notes, wave, gap, shimmer } = tier.sfx;
      // the block giving way: duller and lower for common ore
      noise(t, 0.18, 0.25, 500 + 150 * TIERS.indexOf(tier), { type: 'lowpass' });
      notes.forEach((n, i) => {
        const f = semis(root, n);
        tone(wave, f, t + i * gap, 0.35 + 0.05 * i, wave === 'square' ? 0.05 : 0.14, { filter: wave === 'square' ? [2400] : null });
        if (shimmer > 0) tone('sine', f * 2, t + i * gap + 0.01, 0.4, 0.05 * shimmer);
        if (shimmer > 0.5) tone('sine', f * 3, t + i * gap + 0.02, 0.45, 0.03 * shimmer);
      });
      return true;
    },
    diamond(t) {
      for (const n of [0, 4, 7, 12]) tone('triangle', semis(392, n), t, 0.9, 0.09, { attack: 0.03 });
      for (let i = 0; i < 6; i++) tone('sine', 2200 + Math.random() * 2400, t + 0.1 + i * 0.09, 0.18, 0.05);
    },
    painite(t) {
      // a rising, filtered drone and a reversed-sounding swell...
      tone('sawtooth', 73.4, t, 1.5, 0.12, { attack: 0.5, filter: [160, 1400] });
      tone('sawtooth', 110, t, 1.5, 0.07, { attack: 0.6, filter: [200, 1800] });
      noise(t, 0.75, 0.22, 400, { glide: 5000, attack: 0.7, q: 2 });
      // ...then bells with inharmonic partials, in a minor-ninth shimmer
      [0, 3, 7, 10, 14].forEach((n, i) => {
        const f = semis(293.7, n), at = t + 0.75 + i * 0.12;
        tone('sine', f, at, 1.6, 0.12);
        tone('sine', f * 2.76, at, 0.9, 0.04);
        tone('sine', f * 5.4, at, 0.5, 0.02);
      });
    },
    caveIn(t) {
      noise(t, 0.8, 0.6, 900, { type: 'lowpass', glide: 120, attack: 0.02 });
      tone('sine', 70, t, 0.6, 0.3, { glide: 40 });
      for (let i = 0; i < 6; i++) noise(t + 0.1 + i * 0.08 + Math.random() * 0.05, 0.05, 0.3, 1200 + Math.random() * 1500, { q: 4 });
    },
    ambiguous(t) {
      tone('triangle', 440, t, 0.16, 0.13);
      tone('triangle', 330, t + 0.18, 0.28, 0.13);
      noise(t + 0.05, 0.4, 0.15, 3000, { type: 'highpass', attack: 0.05 });
    },
    timeout(t) {
      noise(t, 0.5, 0.2, 4000, { type: 'highpass', glide: 1500 });
      tone('sine', 520, t, 0.45, 0.08, { glide: 180 });
      tone('square', 880, t + 0.32, 0.25, 0.04, { filter: [3000] });
      tone('square', 1320, t + 0.32, 0.2, 0.025, { filter: [3000] });
      tone('sine', 110, t + 0.34, 0.18, 0.25, { glide: 60 });
    },
    tick(t, secondsLeft = 5) {
      tone('sine', secondsLeft <= 2 ? 1320 : 1000, t, 0.05, 0.08);
    },
  };

  return {
    // Call from a user gesture. Creates the context (once) if sound is on.
    unlock() { return ensure(); },

    isMuted() { return muted; },

    setMuted(m) {
      muted = !!m;
      saveMuted(storage, muted);
      if (ctx) {
        try { if (muted) ctx.suspend(); else ctx.resume(); } catch { /* best effort */ }
      }
      return muted;
    },

    play(name, arg) {
      if (!ready() || !SOUNDS[name]) return false;
      const r = SOUNDS[name](ctx.currentTime + 0.01, arg);
      return r !== false;
    },

    // The full sequence for a result, timed to the scene (see FX_TIMING).
    playResult(result) {
      if (!ready()) return false;
      const t = ctx.currentTime + 0.01;
      const impact = FX_TIMING.impactMs / 1000, reveal = FX_TIMING.revealMs / 1000;
      if (result.status === 'timeout') { SOUNDS.timeout(t); return true; }
      SOUNDS.strike(t + impact);
      if (result.status === 'miss') SOUNDS.caveIn(t + reveal);
      else if (result.status === 'ambiguous') SOUNDS.ambiguous(t + reveal);
      else {
        const tier = TIERS.find(x => x.id === result.tier);
        if (tier?.fx.celebrate === 'painite') SOUNDS.painite(t + reveal);
        else {
          SOUNDS.reveal(t + reveal, result.tier);
          if (tier?.fx.celebrate === 'diamond') SOUNDS.diamond(t + reveal + 0.4);
        }
      }
      return true;
    },

    stats() { return { live, made, state: ctx ? ctx.state : 'none' }; },
  };
}
