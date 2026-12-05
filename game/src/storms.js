// Dust storms: a clock-driven weather front that sweeps each world.
// Inside the storm the scan is blind, the battery drains faster and the dust
// hides the terrain — the rover must decide: push through or shelter.

export const STORM_CYCLE = 120; // seconds between storm fronts
export const STORM_START = 55; // storm begins this far into the cycle
export const STORM_END = 95; // storm clears this far into the cycle
export const STORM_HALF_WIDTH = 360; // metres of blinding dust either side

/** The storm front for a zone at a clock time, or null when the sky is clear. */
export function stormState(zone, clock) {
  const t = ((clock % STORM_CYCLE) + STORM_CYCLE) % STORM_CYCLE;
  if (t < STORM_START || t >= STORM_END) return null;
  const progress = (t - STORM_START) / (STORM_END - STORM_START);
  const center = -420 + progress * (zone.width + 840);
  return { center, progress, halfWidth: STORM_HALF_WIDTH };
}

/** Storm effect at the rover's position: null when clear, else inside / near. */
export function stormAt(zone, clock, x) {
  const storm = stormState(zone, clock);
  if (!storm) return null;
  const distance = Math.abs(x - storm.center);
  return {
    ...storm,
    distance,
    inside: distance < storm.halfWidth,
    near: distance < storm.halfWidth + 420,
    strength: Math.max(0, 1 - distance / storm.halfWidth),
  };
}

/** Battery drain multiplier inside a storm (research shielding halves the bite). */
export function stormDrainFactor(storm, shielded) {
  if (!storm || !storm.inside) return 1;
  return shielded ? 1.4 : 1.8;
}
