// Drill, scan and beacons: the discoveries that change the next move.
// A drill answers — it catalogues a site, writes the field log, and applies the
// site's discovery effect (a cache, a shortcut, a hazard dodged, a rare sample).

import { CONFIG } from './config.js';
import { nearestSite, nearestUndrilledSite } from './world.js';
import { formatClock } from './render.js';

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

  const effect = site.effect || {};
  if (effect.battery) rover.battery = Math.min(CONFIG.battery.max, rover.battery + effect.battery);
  if (effect.oxygen) rover.oxygen = Math.min(CONFIG.oxygen.max, rover.oxygen + effect.oxygen);
  if (effect.scanRange) state.scanBonus = (state.scanBonus || 0) + effect.scanRange;
  if (effect.score) state.score += effect.score;

  if (site.kind === 'sample') state.samples += 1;
  else state.anomalies += 1;
  state.score += site.kind === 'sample' ? CONFIG.mission.scorePerSample : CONFIG.mission.scorePerAnomaly;

  state.scanRing = { x: site.x, y: site.y, t: 0, max: 0.9, kind: site.kind };
  state.banner = { text: site.find, t: 0, max: 4.5 };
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

/** Are all sites catalogued? The expedition can go home. */
export function allSitesDone(world) {
  return world.sites.every((s) => s.done);
}

/** Is the rover home at the lander with the survey complete? */
export function expeditionComplete(state, world) {
  return allSitesDone(world) && Math.abs(state.rover.x - world.lander.x) < 120;
}
