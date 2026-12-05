// Deterministic screenshot scenes: each ?shot= plays the real rules forward
// from a fresh world for a fixed number of steps, steered by a simple autopilot,
// so every frame is what a short game really looks like and the same seed always
// gives the same frame.

import { CONFIG } from './config.js';
import { nearestRecharge } from './world.js';
import { performHop } from './worlds.js';
import { stormAt, stormDrainFactor } from './storms.js';
import { solarPhase, nightDrainFactor } from './cycles.js';
import { nextAffordableResearch, applyResearch } from './research.js';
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
 * When one world is surveyed it shuttles to the other; when both are done it
 * drives home to the Emberfall lander. At the lander it spends research credits.
 */
export function autopilotDrive(state, world) {
  const rover = state.rover;
  const input = { left: false, right: false, drill: false, beacon: false, hop: false, research: null };
  const lowBattery = rover.battery < 45;
  const lowOxygen = rover.oxygen < 28;
  const solar = solarPhase(state.clock);
  const emberDone = world.sites && state.worlds.emberfall.sites.every((s) => s.done);
  const ashenDone = state.worlds.ashen.sites.every((s) => s.done);
  const distLander = Math.abs(rover.x - world.lander.x);

  // Research at the lander: spend credits as soon as they are earned.
  if (distLander < 40) {
    const item = nextAffordableResearch(state);
    if (item) {
      input.research = item;
      return input;
    }
  }

  // Hop between worlds: Emberfall surveyed → shuttle to Ashen; Ashen surveyed
  // → shuttle back, then drive home to the Emberfall lander.
  if (state.zone === 'emberfall' && emberDone && !ashenDone) {
    if (distLander < 100) {
      input.hop = true;
      return input;
    }
    return steerTo(state, world.lander.x, input);
  }
  if (state.zone === 'ashen' && ashenDone) {
    if (distLander < 100) {
      input.hop = true;
      return input;
    }
    return steerTo(state, world.lander.x, input);
  }

  let targetX = null;
  if (lowOxygen) {
    // Oxygen refills only at the lander — never detour to a solar array for it.
    targetX = world.lander.x;
    if (distLander < 40) return input;
  } else if (lowBattery) {
    const recharge = nearestRecharge(world, rover.x);
    // A solar array is dark at night: drive to the lander instead of waiting.
    if (recharge.point.kind === 'solar' && solar.daylight <= 0) {
      targetX = world.lander.x;
    } else {
      targetX = recharge.point.x;
    }
    if (recharge.distance < 40 && recharge.point.kind !== 'solar') return input;
    if (recharge.distance < 40 && solar.daylight > 0) return input;
  } else {
    // Nearest undrilled site on this world, else home.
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

  return steerTo(state, targetX, input);
}

/** Steer toward a target x: throttle, brake, and ease off near the target. */
function steerTo(state, targetX, input) {
  const rover = state.rover;
  if (targetX === null || targetX === undefined) return input;
  const dx = targetX - rover.x;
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
  const storm = stormAt(world, state.clock, state.rover.x);
  const solar = solarPhase(state.clock);
  const env = {
    stormFactor: stormDrainFactor(storm, state.stormShielded),
    nightFactor: nightDrainFactor(solar),
    daylight: solar.daylight,
  };
  const events = stepRover(state.rover, input, world, dt, env);
  state.clock += dt;

  if (input.hop) {
    if (performHop(state)) {
      const nowOn = state.zone === 'ashen' ? CONFIG.moon.name : CONFIG.worldName;
      state.log.push({ time: formatClock(state.clock), text: `Shuttle hop — rover down on ${nowOn}. Oxygen refilled.`, kind: 'find' });
    }
  }
  if (input.research) {
    const bought = applyResearch(state, input.research);
    if (bought) {
      state.log.push({ time: formatClock(state.clock), text: `RESEARCH — ${bought.name} unlocked. ${bought.blurb}`, kind: 'find' });
    }
  }

  if (input.drill) {
    const result = drillSite(state, world);
    if (result && result.site) {
      if (!result.signal) deployBeacon(state);
    }
  }
  // A storm blinds the scan while the rover is inside the front.
  state.scan = storm && storm.inside ? null : scanForSite(state, world);

  if (state.scanRing) {
    state.scanRing.t += dt;
    if (state.scanRing.t >= state.scanRing.max) state.scanRing = null;
  }
  if (state.banner) {
    state.banner.t += dt;
    if (state.banner.t >= state.banner.max) state.banner = null;
  }
  if (state.drillFlash) {
    state.drillFlash.t += dt;
    if (state.drillFlash.t >= state.drillFlash.max) state.drillFlash = null;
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
  } else if (expeditionComplete(state)) {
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
 * play = mid-catalog on Emberfall in bright daylight, frozen a breath after
 * a drill lands so the scan ring, banner and drill-flash chip all show,
 * end = expedition complete across both worlds.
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
    // Mid-catalog daylight: survey Emberfall until 3 samples + 1 anomaly are
    // catalogued (FERRIC BLOOM, GLASS SPIRE, HALCYON WRECK, BONE GARDEN),
    // then freeze a breath after the BONE GARDEN drill lands. The clock is
    // still well inside the 100-second day, so the frame is bright daylight,
    // and the scan ring (1.6s), banner (4.5s) and drill-flash chip (2.2s)
    // are all mid-display. The solar array at 3350 and the next ?? signal
    // stay in frame, so the route decision reads: push on, or turn home.
    while (steps < 60 * 300) {
      autopilotStep(state, state.world, dt);
      steps++;
      if (state.samples >= 3 && state.anomalies >= 1) break;
      if (state.screen === 'end') break;
    }
    // A breath of driving after the drill so the frame reads as mid-drive,
    // not parked: the rover is already steering for the next site.
    for (let i = 0; i < 48; i++) autopilotStep(state, state.world, dt);
    return steps + 48;
  }
  // end: play until the expedition completes (or the rover is lost), capped.
  let steps = 0;
  while (steps < 60 * 600 && state.screen !== 'end') {
    autopilotStep(state, state.world, dt);
    steps++;
  }
  return steps;
}
