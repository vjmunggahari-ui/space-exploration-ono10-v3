// Drill, scan and beacons: the discoveries that change the next move.
// A drill answers — it catalogues a site, writes the field log, and applies the
// site's discovery effect (a cache, a shortcut, a hazard dodged, a rare sample).

import { CONFIG } from './config.js';
import { nearestSite, nearestUndrilledSite } from './world.js';
import { mulberry32 } from './random.js';
import { formatClock } from './render.js';

/**
 * Resolve an uncertain signal at drill time: the scan only promised a signal.
 * The outcome is seeded per site, so the same seed always hides the same thing.
 * 40% a rare sample, 35% an empty cache, 25% a hazard that bites the battery
 * (never below 5 — a signal never strands the rover on its own).
 */
export function resolveSignal(state, site) {
  const roll = mulberry32(state.seed * 7919 + site.index * 131 + 17)();
  if (roll < 0.4) {
    state.score += 150;
    return {
      text: `${site.name} — RARE SAMPLE! A vein of star-metal, worth the gamble (+150).`,
      kind: 'rare',
    };
  }
  if (roll < 0.75) {
    state.score += 25;
    return {
      text: `${site.name} — EMPTY CACHE. Picked clean long ago (+25 for the survey).`,
      kind: 'empty',
    };
  }
  state.rover.battery = Math.max(5, state.rover.battery - 8);
  return {
    text: `${site.name} — HAZARD! A charged dust pocket bites the battery (−8).`,
    kind: 'hazard',
  };
}

/** A scan ping: the nearest undiscovered site inside scan range, with distance. */
export function scanForSite(state, world) {
  const range = CONFIG.scanRange + (state.scanBonus || 0);
  const site = nearestUndrilledSite(world, state.rover.x, range);
  if (!site) return null;
  return { site, distance: Math.round(Math.abs(site.x - state.rover.x)) };
}

/**
 * Drill the site under the rover. Returns the discovery, or null when nothing
 * is in range. Applies the site's effect and writes the field log.
 */
export function drillSite(state, world) {
  const rover = state.rover;
  if (rover.battery < CONFIG.battery.drillCost) return { error: 'BATTERY TOO LOW TO DRILL' };
  const site = nearestSite(world, rover.x, CONFIG.drillRange);
  if (!site) return null;
  if (site.done) return { error: `${site.name} ALREADY CATALOGUED` };
  site.done = true;
  rover.battery = Math.max(0, rover.battery - CONFIG.battery.drillCost);

  // Uncertain signals answer with what is really there, not a roster entry.
  if (site.kind === 'signal') {
    const outcome = resolveSignal(state, site);
    site.find = outcome.text;
    state.scanRing = { x: site.x, y: site.y, t: 0, max: 1.6, kind: 'signal' };
    state.banner = { text: outcome.text, t: 0, max: 4.5 };
    // Drill feedback: a HUD chip names the hit while the ring is expanding.
    state.drillFlash = { site: site.name, t: 0, max: 2.2, kind: 'signal' };
    state.lastDiscovery = site;
    state.log.push({ time: formatClock(state.clock), text: outcome.text, kind: outcome.kind === 'hazard' ? 'warn' : 'find' });
    return { site, text: outcome.text, signal: true };
  }

  const effect = site.effect || {};
  if (effect.battery) rover.battery = Math.min(rover.batteryMax || CONFIG.battery.max, rover.battery + effect.battery);
  if (effect.oxygen) rover.oxygen = Math.min(CONFIG.oxygen.max, rover.oxygen + effect.oxygen);
  if (effect.scanRange) state.scanBonus = (state.scanBonus || 0) + effect.scanRange;
  if (effect.score) state.score += effect.score;

  if (site.kind === 'sample') {
    state.samples += 1;
    // Every catalogued sample earns one research credit for the lander lab.
    if (state.research) state.research.credits += 1;
  } else state.anomalies += 1;
  state.score += site.kind === 'sample' ? CONFIG.mission.scorePerSample : CONFIG.mission.scorePerAnomaly;

  state.scanRing = { x: site.x, y: site.y, t: 0, max: 1.6, kind: site.kind };
  state.banner = { text: site.find, t: 0, max: 4.5 };
  // Drill feedback: a HUD chip names the hit while the ring is expanding.
  state.drillFlash = { site: site.name, t: 0, max: 2.2, kind: site.kind };
  state.lastDiscovery = site;
  state.log.push({ time: formatClock(state.clock), text: `${site.name} — ${site.find}`, kind: 'find' });
  return { site, text: site.find };
}

/** Drop a beacon at the rover's position to mark the route home. */
export function deployBeacon(state) {
  const rover = state.rover;
  const x = Math.round(rover.x);
  // One beacon per stretch of ground: don't stack them on the same spot.
  if (state.beacons.some((b) => Math.abs(b.x - x) < 60)) return null;
  const beacon = { x, y: rover.y, id: state.beacons.length + 1 };
  state.beacons.push(beacon);
  state.score += CONFIG.mission.scorePerBeacon;
  return beacon;
}

/** Are all sites catalogued in one zone? The expedition can go home. */
export function allSitesDone(world) {
  return world.sites.every((s) => s.done);
}

/** Are all sites catalogued on BOTH worlds? */
export function allZonesDone(state) {
  return allSitesDone(state.worlds.emberfall) && allSitesDone(state.worlds.ashen);
}

/** Is the rover home at the Emberfall lander with the survey complete? */
export function expeditionComplete(state) {
  return state.zone === 'emberfall'
    && allZonesDone(state)
    && Math.abs(state.rover.x - state.worlds.emberfall.lander.x) < 120;
}
