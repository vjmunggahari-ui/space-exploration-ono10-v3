// Deterministic screenshot scenes: each ?shot= plays the real rules forward
// from a fresh world for a fixed number of steps, steered by a simple autopilot,
// so every frame is what a short game really looks like and the same seed always
// gives the same frame.

import { CONFIG } from './config.js';
import { nearestRecharge } from './world.js';
import { stepRover } from './physics.js';
import { drillSite, deployBeacon, scanForSite, expeditionComplete } from './scan.js';
import { formatClock } from './render.js';

/** Parse ?shot= and ?seed= from a query string. */
export function parseShotQuery(query) {
  const params = new URLSearchParams(query.startsWith('?') ? query : `?${query}`);
  const shot = params.get('shot');
  const seed = Number(params.get('seed') || CONFIG.seed) || CONFIG.seed;
  return { shot: shot === 'start' || shot === 'play' || shot === 'end' ? shot : null, seed };
}

/**
 * One autopilot step: decide throttle + drill for the current state.
 * The rover heads for the nearest undrilled site, drills it, plants a beacon,
 * and detours to the nearest recharge point when battery or oxygen runs low.
 * When every site is done it drives home to the lander.
 */
export function autopilotDrive(state, world) {
  const rover = state.rover;
  const input = { left: false, right: false, drill: false, beacon: false };
  const lowBattery = rover.battery < 38;
  const lowOxygen = rover.oxygen < 28;

  let targetX = null;
  if (lowBattery || lowOxygen) {
    const recharge = nearestRecharge(world, rover.x);
    targetX = recharge.point.x;
    // Sit still inside the recharge radius so the charge actually lands.
    if (recharge.distance < 40) return input;
  } else {
    // Nearest undrilled site, else home.
    let best = null;
    let bestD = Infinity;
    for (const site of world.sites) {
      if (site.done) continue;
      const d = Math.abs(site.x - rover.x);
      if (d < bestD) {
        bestD = d;
        best = site;
      }
    }
    if (best) {
      targetX = best.x;
      if (bestD < CONFIG.drillRange * 0.8) {
        input.drill = true;
        return input; // stop to drill
      }
    } else {
      targetX = world.lander.x;
    }
  }

  if (targetX === null) return input;
  const dx = targetX - rover.x;
  // Ease off near the target so the rover does not overshoot and oscillate.
  if (Math.abs(dx) > 26) {
    if (dx > 0) input.right = true;
    else input.left = true;
  } else if (Math.abs(rover.vx) > 12) {
    if (rover.vx > 0) input.left = true;
    else input.right = true;
  }
  return input;
}

/**
 * Run one fixed simulation step under the autopilot: drive, drill, beacon,
 * scan, clock, banners and the win/lose checks — the same code the live game runs.
 */
export function autopilotStep(state, world, dt) {
  const input = autopilotDrive(state, world);
  const events = stepRover(state.rover, input, world, dt);
  state.clock += dt;

  if (input.drill) {
    const result = drillSite(state, world);
    if (result && result.site) {
      deployBeacon(state);
    }
  }
  state.scan = scanForSite(state, world);

  if (state.scanRing) {
    state.scanRing.t += dt;
    if (state.scanRing.t >= state.scanRing.max) state.scanRing = null;
  }
  if (state.banner) {
    state.banner.t += dt;
    if (state.banner.t >= state.banner.max) state.banner = null;
  }

  // Warnings go to the log once, when they first appear.
  if (events.includes('low-battery') && !state.warnedLowBattery) {
    state.warnedLowBattery = true;
    state.log.push({ time: formatClock(state.clock), text: 'WARNING — battery low, returning to recharge.', kind: 'warn' });
  }
  if (events.includes('low-oxygen') && !state.warnedLowOxygen) {
    state.warnedLowOxygen = true;
    state.log.push({ time: formatClock(state.clock), text: 'WARNING — oxygen low, heading for the lander.', kind: 'warn' });
  }
  if (events.includes('recharging') && !state.recharging) {
    state.recharging = true;
    state.log.push({ time: formatClock(state.clock), text: 'Recharging at a station — battery + oxygen rising.', kind: 'info' });
  } else if (!events.includes('recharging')) {
    state.recharging = false;
  }

  if (state.rover.stranded) {
    state.screen = 'end';
    state.outcome = 'lost';
    state.loseReason = state.rover.battery <= 0
      ? 'Battery flat, far from any charger — the rover went silent.'
      : 'Oxygen ran out beyond the lander’s safe radius.';
  } else if (expeditionComplete(state, world)) {
    state.screen = 'end';
    state.outcome = 'complete';
    const bonus = Math.max(0, CONFIG.mission.parSeconds - Math.floor(state.clock)) * CONFIG.mission.timeBonusPerSecondLeft;
    state.score += bonus;
    state.timeBonus = bonus;
  }
  return events;
}

/**
 * Play a shot scene to its frame: start = title over the lander,
 * play = mid-drive with two sites drilled, end = expedition complete.
 * Returns the number of steps simulated.
 */
export function simulateShot(state, world, shot) {
  const dt = 1 / 60;
  if (shot === 'start') {
    state.screen = 'title';
    state.clock = 0;
    return 0;
  }
  state.screen = 'play';
  if (shot === 'play') {
    let steps = 0;
    while (steps < 60 * 90) {
      autopilotStep(state, world, dt);
      steps++;
      const done = world.sites.filter((s) => s.done).length;
      if (done >= 2 && Math.abs(state.rover.vx) > 40) break;
      if (state.screen === 'end') break;
    }
    // One more breath of driving so the frame reads as mid-drive, not parked.
    for (let i = 0; i < 45; i++) autopilotStep(state, world, dt);
    return steps + 45;
  }
  // end: play until the expedition completes (or the rover is lost), capped.
  let steps = 0;
  while (steps < 60 * 400 && state.screen !== 'end') {
    autopilotStep(state, world, dt);
    steps++;
  }
  return steps;
}
