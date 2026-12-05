// Solar cycle: a 150-second day on Emberfall and Ashen.
// Solar arrays recharge only while the sun is up; at night the rover burns
// more battery and the dark hides the ground.

export const SOLAR_PERIOD = 150;
export const SOLAR_DAY_END = 100;
export const SOLAR_DUSK_END = 115;

/** Day / dusk / night for a clock time, with how much sun is left. */
export function solarPhase(clock) {
  const t = ((clock % SOLAR_PERIOD) + SOLAR_PERIOD) % SOLAR_PERIOD;
  if (t < SOLAR_DAY_END) return { phase: 'day', daylight: 1, label: 'DAY' };
  if (t < SOLAR_DUSK_END) return { phase: 'dusk', daylight: 0.5, label: 'DUSK' };
  return { phase: 'night', daylight: 0, label: 'NIGHT' };
}

/** Extra battery drain at night, when the rover runs on its own cells. */
export function nightDrainFactor(phase) {
  return phase.phase === 'night' ? 1.25 : 1;
}
