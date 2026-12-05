// Two expedition worlds: Emberfall and its moonlet Ashen.
// The shuttle hop swaps the active zone; both zones are generated from the
// same fixed seed, so the same seed always builds the same two worlds.

import { CONFIG } from './config.js';
import { generateWorld } from './world.js';

/** Build both zones of the expedition from one seed. */
export function buildWorlds(seed) {
  return {
    emberfall: generateWorld(seed),
    ashen: generateWorld(seed + 1000, CONFIG.moon),
  };
}

/** The zone object the rover is standing on right now. */
export function activeZone(state) {
  return state.zone === 'ashen' ? state.worlds.ashen : state.worlds.emberfall;
}

/** Human name of the active zone, for the HUD and the log. */
export function activeZoneName(state) {
  return state.zone === 'ashen' ? CONFIG.moon.name : CONFIG.worldName;
}

/** Is the rover close enough to its lander to board the shuttle? */
export function canHop(state) {
  const world = activeZone(state);
  return Math.abs(state.rover.x - world.lander.x) < CONFIG.hop.radius;
}

/**
 * Shuttle hop to the other world: swap the active zone, land the rover on the
 * far pad, refill oxygen from the shuttle's life support, pay 5 battery.
 * Returns true when the hop happened.
 */
export function performHop(state) {
  if (!canHop(state)) return false;
  const goingAshen = state.zone !== 'ashen';
  state.zone = goingAshen ? 'ashen' : 'emberfall';
  state.world = activeZone(state);
  const pad = state.world.lander;
  state.rover.x = pad.x;
  state.rover.y = pad.y;
  state.rover.vx = 0;
  state.rover.oxygen = CONFIG.oxygen.max;
  state.rover.battery = Math.max(0, state.rover.battery - CONFIG.hop.batteryCost);
  state.rover.dust = [];
  return true;
}

/** Are every required site in both zones catalogued? */
export function allZonesDone(worlds) {
  return worlds.emberfall.sites.every((s) => s.done)
    && worlds.ashen.sites.every((s) => s.done);
}
