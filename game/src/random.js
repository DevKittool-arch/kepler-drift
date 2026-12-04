// A small seeded random number generator (mulberry32) plus deterministic hash helpers, so the
// same seed always builds the same system and the same starfield. Hash functions take integer
// coordinates, which lets renderers generate detail on demand without storing it.

export function createRandom(seed) {
  let a = seed >>> 0;
  const rand = function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rand.range = (lo, hi) => lo + (hi - lo) * rand();
  rand.int = (lo, hi) => Math.floor(rand.range(lo, hi + 1));
  rand.pick = (arr) => arr[Math.floor(rand() * arr.length) % arr.length];
  return rand;
}

/** Deterministic 32-bit hash of two integers (for starfields and decoration). */
export function hash2(x, y, seed = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist2 = (ax, ay, bx, by) => {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
};
