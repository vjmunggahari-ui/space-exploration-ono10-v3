// Rover drive physics: slope, grip, dust and the battery/oxygen economy.
// The rover sticks to the terrain; steep ground and loose biomes make it slip,
// and every metre driven is a decision about battery and oxygen.

import { CONFIG, biomeAt } from './config.js';
import { terrainHeight, terrainSlope, distanceFromLander, nearestRecharge } from './world.js';
import { mulberry32 } from './random.js';

/** A fresh rover parked at the lander, fully charged. */
export function createRover(world) {
  return {
    x: world.lander.x,
    y: terrainHeight(world, world.lander.x),
    vx: 0,
    angle: 0,
    battery: CONFIG.battery.max,
    batteryMax: CONFIG.battery.max,
    oxygen: CONFIG.oxygen.max,
    throttle: 0,
    dust: [],
    dustTimer: 0,
    stranded: false,
    // Dust is cosmetic but seeded, so a screenshot re-shoot is pixel-identical.
    dustRng: mulberry32(world.seed * 101 + 7),
  };
}

/**
 * One fixed step of driving. `input` is {left, right} booleans.
 * `env` carries the day's conditions: { stormFactor, nightFactor, daylight }.
 * Returns event strings for the log/sound layer: 'low-battery', 'low-oxygen',
 * 'recharging', 'solar-dark'.
 */
export function stepRover(rover, input, world, dt, env) {
  const events = [];
  const tune = CONFIG.rover;
  const biome = biomeAt(rover.x, world.width);
  const grip = tune.grip[biome] ?? 1;
  const slope = terrainSlope(world, rover.x);

  // Throttle: drive with the slope, fight against it.
  let accel = 0;
  if (input.left) accel -= tune.accel * grip;
  if (input.right) accel += tune.accel * grip;
  accel -= slope * 260; // gravity pulls the rover down the slope
  rover.vx += accel * dt;
  // Drag + rolling resistance; loose ground bleeds speed faster.
  const drag = tune.drag + (1 - grip) * 0.9;
  rover.vx -= rover.vx * drag * dt;
  const maxSpeed = tune.maxSpeed * (0.72 + 0.28 * grip);
  if (rover.vx > maxSpeed) rover.vx = maxSpeed;
  if (rover.vx < -maxSpeed) rover.vx = -maxSpeed;
  if (!input.left && !input.right && Math.abs(rover.vx) < 6) rover.vx = 0;

  rover.x += rover.vx * dt;
  if (rover.x < 40) {
    rover.x = 40;
    rover.vx = 0;
  }
  if (rover.x > world.width - 40) {
    rover.x = world.width - 40;
    rover.vx = 0;
  }
  rover.y = terrainHeight(world, rover.x);
  // Tilt follows the slope, eased so the rover never snaps.
  const targetAngle = Math.atan(slope) * 0.85;
  rover.angle += (targetAngle - rover.angle) * Math.min(1, dt * 8);
  rover.throttle = input.left || input.right ? 1 : 0;

  // Battery: driving drains, idling sips; storms and night make it worse.
  const driving = Math.abs(rover.vx) > 8;
  const weatherFactor = (env?.stormFactor ?? 1) * (env?.nightFactor ?? 1);
  const drain = (driving
    ? CONFIG.battery.driveDrainPerSecond * (0.5 + 0.5 * Math.abs(rover.vx) / tune.maxSpeed)
    : CONFIG.battery.idleDrainPerSecond) * weatherFactor;
  rover.battery = Math.max(0, rover.battery - drain * dt);

  // Oxygen: ticks down away from the lander, refills at the lander.
  const away = distanceFromLander(world, rover.x);
  if (away > CONFIG.oxygen.safeRadius) {
    rover.oxygen = Math.max(0, rover.oxygen - CONFIG.oxygen.drainPerSecond * dt);
  }

  // Recharge: battery at lander or solar stations, oxygen at the lander only.
  // Solar arrays sleep at night — a dark array gives no charge at all.
  const recharge = nearestRecharge(world, rover.x);
  const daylight = env?.daylight ?? 1;
  if (recharge.distance < CONFIG.rechargeRadius) {
    if (recharge.point.kind === 'solar' && daylight <= 0) {
      events.push('solar-dark');
    } else {
      const rate = recharge.point.kind === 'solar'
        ? CONFIG.battery.rechargePerSecond * daylight
        : CONFIG.battery.rechargePerSecond;
      const cap = rover.batteryMax || CONFIG.battery.max;
      const before = rover.battery;
      rover.battery = Math.min(cap, rover.battery + rate * dt);
      if (recharge.point.oxygen) {
        rover.oxygen = Math.min(CONFIG.oxygen.max, rover.oxygen + CONFIG.oxygen.refillPerSecond * dt);
      }
      if (rover.battery > before + 0.01) events.push('recharging');
    }
  }

  // Warnings, once per crossing.
  if (rover.battery <= CONFIG.battery.criticalWarn && rover.battery > 0) events.push('low-battery');
  if (rover.oxygen <= CONFIG.oxygen.lowWarn && rover.oxygen > 0) events.push('low-oxygen');
  if (rover.battery <= 0 || rover.oxygen <= 0) rover.stranded = true;

  // Dust kicked up by the wheels while moving.
  rover.dustTimer -= dt;
  if (driving && rover.dustTimer <= 0) {
    rover.dustTimer = 0.05;
    const rnd = rover.dustRng;
    rover.dust.push({
      x: rover.x - Math.sign(rover.vx) * 22,
      y: rover.y + 4,
      vx: -rover.vx * 0.15 + (rnd() - 0.5) * 20,
      vy: -14 - rnd() * 18,
      life: 0.9,
      maxLife: 0.9,
      size: 3 + rnd() * 5,
    });
  }
  for (const p of rover.dust) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 12 * dt;
    p.life -= dt;
  }
  rover.dust = rover.dust.filter((p) => p.life > 0);
  return events;
}

/** Rover speed in km/h-ish display units, for the HUD. */
export function roverSpeedKmh(rover) {
  return Math.abs(rover.vx) * 0.24;
}
