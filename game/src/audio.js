// Tiny WebAudio bleeps: every sound is a short oscillator envelope, no assets, no network.
// The context is created lazily on the first user gesture so autoplay policies are honoured.
// Everything is guarded: if audio is unavailable the game is silent but unaffected.

let ctx = null;
let master = null;
let muted = false;

function ensure() {
  if (ctx || typeof window === 'undefined' || !window.AudioContext) return ctx;
  try {
    ctx = new window.AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.12;
    master.connect(ctx.destination);
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Call from any user gesture to unlock audio. */
export function unlockAudio() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

function tone(freq, dur, type = 'sine', slide = 0, delay = 0) {
  const c = ensure();
  if (!c || muted) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide !== 0) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(0.9, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export const sfx = {
  scan() {
    tone(240, 0.5, 'sine', 900);
    tone(480, 0.35, 'triangle', 600, 0.05);
  },
  pickup() {
    tone(660, 0.12, 'square');
    tone(990, 0.18, 'square', 0, 0.09);
  },
  shard() {
    tone(523, 0.1, 'triangle');
    tone(659, 0.1, 'triangle', 0, 0.08);
    tone(784, 0.22, 'triangle', 0, 0.16);
  },
  damage() {
    tone(140, 0.25, 'sawtooth', -60);
  },
  dock() {
    tone(330, 0.15, 'sine');
    tone(495, 0.3, 'sine', 0, 0.12);
  },
  warp() {
    tone(180, 0.6, 'sine', 1400);
  },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0, i * 0.14));
  },
  lose() {
    [392, 330, 262, 196].forEach((f, i) => tone(f, 0.35, 'sawtooth', -20, i * 0.16));
  },
  beep() {
    tone(880, 0.08, 'square');
  },
};
