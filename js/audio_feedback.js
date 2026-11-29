// Touchless Kitchen Interface — synthesised audio feedback (browser).
//
// Web Audio API tones only (no audio files). Every frequency stays inside
// 260–660 Hz: older adults lose high-frequency hearing first, so cues sit in
// the mid-low band and use soft attack/release envelopes (no clicks).
//
// Usage:
//   const audio = createAudioFeedback();
//   button.addEventListener('pointerdown', () => audio.unlock(), { once: true });
//   audio.play('confirm');
//
// The AudioContext is created lazily in unlock() because browsers only allow
// audio to start after a user gesture. play() before unlock() tries to unlock
// (works if called inside a gesture handler) and is otherwise silent.

export const FREQ_MIN = 260;
export const FREQ_MAX = 660;

// Each note: f = Hz, at = start offset (s), dur = length (s), gain = peak 0..1,
// wave = OscillatorType. Pure data — imported by Node tests to check the band.
export const SOUND_SPECS = Object.freeze({
  // short rising two-note dyad (G4 -> C5)
  confirm: [
    { f: 392.0, at: 0.0, dur: 0.12, gain: 0.16, wave: 'sine' },
    { f: 523.25, at: 0.1, dur: 0.16, gain: 0.16, wave: 'sine' },
  ],
  // low falling two-note (E4 -> C4), triangle for a slightly "duller" timbre
  error: [
    { f: 329.63, at: 0.0, dur: 0.16, gain: 0.18, wave: 'triangle' },
    { f: 261.63, at: 0.15, dur: 0.24, gain: 0.18, wave: 'triangle' },
  ],
  // soft single tick
  nav: [{ f: 440.0, at: 0.0, dur: 0.06, gain: 0.07, wave: 'sine' }],
  // three warm repeating notes over ~1.5 s, louder; each note = C5 + C4 under it
  timerDone: [0, 0.5, 1.0].flatMap((at) => [
    { f: 523.25, at, dur: 0.38, gain: 0.3, wave: 'sine' },
    { f: 261.63, at, dur: 0.38, gain: 0.14, wave: 'triangle' },
  ]),
  // very soft cue when voice listening wakes
  listen: [{ f: 493.88, at: 0.0, dur: 0.09, gain: 0.045, wave: 'sine' }],
});

const ATTACK = 0.015; // s — long enough to avoid a click
const RELEASE_TAIL = 0.05; // s after the envelope reaches silence before stop()
const SILENT = 0.0001; // exponential ramps cannot reach 0

export function createAudioFeedback() {
  let ctx = null;
  let master = null;
  let muted = false;

  function unlock() {
    if (typeof window === 'undefined') return false;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return false;
    try {
      if (!ctx) {
        ctx = new Ctor();
        master = ctx.createGain();
        master.gain.value = 0.9;
        master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  function note({ f, at, dur, gain, wave }, t0) {
    const freq = Math.min(FREQ_MAX, Math.max(FREQ_MIN, f));
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = wave || 'sine';
    osc.frequency.setValueAtTime(freq, t0 + at);
    const start = t0 + at;
    const end = start + dur;
    env.gain.setValueAtTime(SILENT, start);
    env.gain.exponentialRampToValueAtTime(Math.max(SILENT, gain), start + ATTACK);
    env.gain.exponentialRampToValueAtTime(SILENT, end);
    osc.connect(env);
    env.connect(master);
    osc.start(start);
    osc.stop(end + RELEASE_TAIL);
    osc.onended = () => {
      try { osc.disconnect(); env.disconnect(); } catch { /* already gone */ }
    };
  }

  function play(name) {
    if (muted) return false;
    const spec = SOUND_SPECS[name];
    if (!spec) return false;
    if (!ctx && !unlock()) return false;
    if (!ctx || ctx.state === 'closed') return false;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t0 = ctx.currentTime + 0.01;
    try {
      for (const n of spec) note(n, t0);
      return true;
    } catch {
      return false;
    }
  }

  function setMuted(b) {
    muted = Boolean(b);
  }

  return {
    unlock,
    play,
    setMuted,
    get muted() { return muted; },
    get unlocked() { return Boolean(ctx); },
  };
}
