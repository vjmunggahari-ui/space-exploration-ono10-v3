// DUSTBOUND SURVEYOR — game loop, screens and the deterministic shot mode.
// Title → play → end. In shot mode (?shot=start|play|end) the game plays itself
// forward from a fresh world and renders exactly one frame, then stops.

import { CONFIG } from './config.js';
import { buildWorlds, performHop } from './worlds.js';
import { stormAt, stormDrainFactor } from './storms.js';
import { solarPhase, nightDrainFactor } from './cycles.js';
import { createResearch, applyResearch, RESEARCH_ITEMS } from './research.js';
import { createRover, stepRover } from './physics.js';
import { drillSite, deployBeacon, scanForSite, expeditionComplete } from './scan.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { parseShotQuery, simulateShot } from './shots.js';
import {
  cameraFor,
  formatClock,
  drawScene,
  drawHUD,
  drawTitle,
  drawEnd,
} from './render.js';

const DT = 1 / 60;

/** A fresh game: two worlds, one rover, log, score and screen state. */
export function createGame(seed) {
  const worlds = buildWorlds(seed);
  const world = worlds.emberfall;
  const game = {
    seed,
    worlds,
    world,
    zone: 'emberfall',
    rover: createRover(world),
    screen: 'title',
    outcome: null,
    loseReason: '',
    clock: 0,
    score: 0,
    timeBonus: 0,
    samples: 0,
    anomalies: 0,
    scanBonus: 0,
    beacons: [],
    log: [],
    scan: null,
    scanRing: null,
    banner: null,
    drillFlash: null,
    lastDiscovery: null,
    warnedLowBattery: false,
    warnedLowOxygen: false,
    warnedSolarDark: false,
    stormWarnedCycle: -1,
    stormShielded: false,
    research: createResearch(),
    labOpen: false,
    recharging: false,
  };
  logLine(game, `Rover down on ${CONFIG.worldName}. ${world.lander.name} standing by.`);
  logLine(game, 'Survey brief: 6 samples, 3 anomalies, two worlds — then bring it home.');
  return game;
}

/** Append a line to the field log (time + place + what was found). */
export function logLine(game, text, kind) {
  game.log.push({ time: formatClock(game.clock), text, kind: kind || 'info' });
  if (game.log.length > 40) game.log.splice(0, game.log.length - 40);
}

/** One fixed update step of live play: drive, drill, scan, win/lose. */
export function updateGame(game, input, audio, dt) {
  const world = game.world;
  if (game.screen === 'title') {
    game.clock += dt;
    if (input.consume('Enter') || input.consume('NumpadEnter')) {
      game.screen = 'play';
      game.clock = 0;
      logLine(game, 'Rover rolling — wheels on Emberfall.');
      audio.ui();
    }
    return;
  }
  if (game.screen === 'end') {
    game.clock += dt;
    if (input.consume('KeyR') || input.consume('Enter')) {
      restartGame(game);
      audio.ui();
    }
    return;
  }

  // Play screen.
  game.clock += dt;
  // The day's conditions: storm front, sun, and what they do to the battery.
  const storm = stormAt(world, game.clock, game.rover.x);
  const solar = solarPhase(game.clock);
  const env = {
    stormFactor: stormDrainFactor(storm, game.stormShielded),
    nightFactor: nightDrainFactor(solar),
    daylight: solar.daylight,
  };
  const events = stepRover(game.rover, input, world, dt, env);

  // Shuttle hop: board at the lander pad, land on the other world.
  if (input.consume('KeyH')) {
    if (performHop(game)) {
      const nowOn = game.zone === 'ashen' ? CONFIG.moon.name : CONFIG.worldName;
      logLine(game, `Shuttle hop — rover down on ${nowOn}. Oxygen refilled.`, 'find');
      audio.hop();
    } else {
      logLine(game, 'No shuttle here — the hop boards at the lander pad.', 'warn');
      audio.alarm();
    }
  }
  // Lander lab: research only opens beside the lander.
  if (input.consume('KeyL')) {
    const nearLander = Math.abs(game.rover.x - world.lander.x) < 200;
    if (nearLander) {
      game.labOpen = !game.labOpen;
      audio.ui();
    } else {
      logLine(game, 'The lab is at the lander — drive home to research.', 'warn');
    }
  }
  // Buy research while the lab is open: keys 1 / 2 / 3.
  if (game.labOpen) {
    for (const item of RESEARCH_ITEMS) {
      if (input.consume(`Digit${item.key}`)) {
        const bought = applyResearch(game, item);
        if (bought) {
          logLine(game, `RESEARCH — ${item.name} unlocked. ${item.blurb}`, 'find');
          audio.research();
        } else {
          logLine(game, `${item.name} needs ${item.cost} research credits — catalogue more samples.`, 'warn');
          audio.alarm();
        }
      }
    }
  }

  if (input.consume('Space') || input.consumeClick()) {
    const result = drillSite(game, world);
    if (result && result.site) {
      audio.drill();
      audio.discovery();
      if (!result.signal) deployBeacon(game);
      audio.beacon();
    } else if (result && result.error) {
      logLine(game, result.error, 'warn');
      audio.alarm();
    }
  }
  if (input.consume('KeyB')) {
    const beacon = deployBeacon(game);
    if (beacon) {
      logLine(game, `Beacon ${beacon.id} planted at ${Math.round(beacon.x)}m — route home marked.`);
      audio.beacon();
    }
  }
  game.scan = storm && storm.inside ? null : scanForSite(game, world);

  if (game.scanRing) {
    game.scanRing.t += dt;
    if (game.scanRing.t >= game.scanRing.max) game.scanRing = null;
  }
  if (game.banner) {
    game.banner.t += dt;
    if (game.banner.t >= game.banner.max) game.banner = null;
  }
  if (game.drillFlash) {
    game.drillFlash.t += dt;
    if (game.drillFlash.t >= game.drillFlash.max) game.drillFlash = null;
  }
  if (events.includes('low-battery') && !game.warnedLowBattery) {
    game.warnedLowBattery = true;
    logLine(game, 'WARNING — battery low, returning to recharge.', 'warn');
    audio.alarm();
  }
  if (events.includes('low-oxygen') && !game.warnedLowOxygen) {
    game.warnedLowOxygen = true;
    logLine(game, 'WARNING — oxygen low, heading for the lander.', 'warn');
    audio.alarm();
  }
  // One warning per storm front: the scan goes blind inside it.
  const stormCycle = Math.floor(game.clock / 120);
  if (storm && storm.near && game.stormWarnedCycle !== stormCycle) {
    game.stormWarnedCycle = stormCycle;
    logLine(game, 'DUST STORM INBOUND — scan blind, battery draining. Shelter or push through.', 'warn');
    audio.alarm();
  }
  if (events.includes('solar-dark') && !game.warnedSolarDark) {
    game.warnedSolarDark = true;
    logLine(game, 'Solar array dark — no charge at night. The lander still charges.', 'warn');
  } else if (solar.daylight > 0) {
    game.warnedSolarDark = false;
  }
  if (events.includes('recharging') && !game.recharging) {
    game.recharging = true;
    logLine(game, 'Recharging — battery + oxygen rising.');
  } else if (!events.includes('recharging')) {
    game.recharging = false;
  }

  if (game.rover.stranded) {
    game.screen = 'end';
    game.outcome = 'lost';
    game.loseReason = game.rover.battery <= 0
      ? 'Battery flat, far from any charger — the rover went silent.'
      : 'Oxygen ran out beyond the lander’s safe radius.';
    audio.alarm();
  } else if (expeditionComplete(game)) {
    game.screen = 'end';
    game.outcome = 'complete';
    const bonus = Math.max(0, CONFIG.mission.parSeconds - Math.floor(game.clock)) * CONFIG.mission.timeBonusPerSecondLeft;
    game.score += bonus;
    game.timeBonus = bonus;
    logLine(game, `EXPEDITION COMPLETE — survey done in ${formatClock(game.clock)}. Score ${game.score}.`, 'find');
    audio.discovery();
  }
}

/** Restart in place: a fresh world from the same seed, same rover. */
function restartGame(game) {
  const fresh = createGame(game.seed);
  Object.assign(game, fresh);
}

/** Render the current screen. */
export function renderGame(ctx, game) {
  const world = game.world;
  if (game.screen === 'title') {
    drawTitle(ctx, game, game.worlds);
    return;
  }
  if (game.screen === 'end') {
    drawEnd(ctx, game, world);
    return;
  }
  const camX = cameraFor(game, world);
  drawScene(ctx, game, world, camX);
  drawHUD(ctx, game, world);
}

/** Boot the live game in the browser. */
function bootLive() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const params = new URLSearchParams(window.location.search);
  const seed = Number(params.get('seed') || CONFIG.seed) || CONFIG.seed;
  const game = createGame(seed);
  const input = createInput(canvas);
  const audio = createAudio();

  // Shot mode: play the real rules forward, render one frame, stop.
  const shot = parseShotQuery(window.location.search);
  if (shot.shot) {
    simulateShot(game, game.world, shot.shot);
    renderGame(ctx, game);
    window.__dustboundShot = { shot: shot.shot, steps: 0, screen: game.screen, outcome: game.outcome };
    return;
  }

  let last = performance.now();
  let acc = 0;
  function frame(now) {
    const elapsed = Math.min(0.1, (now - last) / 1000);
    last = now;
    acc += elapsed;
    while (acc >= DT) {
      updateGame(game, input, audio, DT);
      acc -= DT;
    }
    renderGame(ctx, game);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// Only boot in a browser; in Node the modules import cleanly for tests.
if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootLive);
  } else {
    bootLive();
  }
}
