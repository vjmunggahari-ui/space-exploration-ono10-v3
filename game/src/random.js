// Seeded random numbers — one fixed seed drives the whole world, so the same
// seed always builds the same Emberfall and the screenshots reproduce exactly.

/** Mulberry32: a small, fast, deterministic PRNG. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A seeded RNG bundle: the only source of randomness in world generation. */
export function createSeededRandom(seed) {
  const next = mulberry32(seed);
  return {
    next,
    /** Float in [min, max). */
    range(min, max) {
      return min + next() * (max - min);
    },
    /** Integer in [min, max]. */
    int(min, max) {
      return Math.floor(min + next() * (max - min + 1));
    },
    /** Pick one element of an array. */
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
    /** True with probability p. */
    chance(p) {
      return next() < p;
    },
  };
}

/** Deterministic 1D value noise: smooth hills from a seeded control lattice. */
export function makeValueNoise(seed, spacing, amplitude) {
  const rng = createSeededRandom(seed);
  // Control values extend past both ends so interpolation never runs dry.
  const controls = [];
  const count = 64;
  for (let i = 0; i < count; i++) controls.push(rng.range(-1, 1));
  const smooth = (t) => t * t * (3 - 2 * t);
  return function noiseAt(x) {
    const pos = x / spacing;
    const i = Math.floor(pos);
    const f = smooth(pos - i);
    const a = controls[((i % count) + count) % count];
    const b = controls[(((i + 1) % count) + count) % count];
    return (a + (b - a) * f) * amplitude;
  };
}
