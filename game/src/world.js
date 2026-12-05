// World generation: one procedurally built alien world from a fixed seed.
// Terrain heightmap, craters, biomes, named sites, solar stations and the lander.
// A zone definition selects the roster, so the same generator builds Emberfall
// and its moonlet Ashen from different seeds.

import { CONFIG, biomeAt } from './config.js';
import { createSeededRandom, makeValueNoise } from './random.js';

const SAMPLE_STEP = 8;

/** The Emberfall zone definition, built from the base tuning. */
export function emberfallDef() {
  return {
    name: CONFIG.worldName,
    designation: CONFIG.worldDesignation,
    width: CONFIG.worldWidth,
    groundBase: CONFIG.groundBase,
    terrainRelief: CONFIG.terrainRelief,
    sites: CONFIG.sites,
    stations: CONFIG.stations,
    lander: CONFIG.lander,
    palette: null,
  };
}

/** Build the whole world for a seed: heights, craters, sites, stations, stars. */
export function generateWorld(seed, def) {
  const zone = def || emberfallDef();
  const rng = createSeededRandom(seed);
  const width = zone.width;
  const hills = makeValueNoise(seed * 7 + 11, 340, zone.terrainRelief * 0.62);
  const bumps = makeValueNoise(seed * 13 + 5, 130, zone.terrainRelief * 0.28);
  const fine = makeValueNoise(seed * 29 + 3, 55, zone.terrainRelief * 0.12);

  // Craters: seeded dips carved into the heightmap.
  const craters = [];
  for (let i = 0; i < 9; i++) {
    craters.push({
      x: rng.range(300, width - 300),
      radius: rng.range(55, 130),
      depth: rng.range(14, 34),
    });
  }

  // Sample the terrain every 8 px so height lookups are a cheap interpolation.
  const samples = Math.floor(width / SAMPLE_STEP) + 1;
  const heights = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = i * SAMPLE_STEP;
    let y = zone.groundBase + hills(x) + bumps(x) + fine(x);
    // Flatten a pad under the lander so the start is always drivable.
    const dLander = Math.abs(x - zone.lander.x);
    if (dLander < 220) {
      const t = dLander / 220;
      y = y * (t * t) + (zone.groundBase - 18) * (1 - t * t);
    }
    heights[i] = y;
  }

  // Sites jitter around their roster positions so each seed feels surveyed, not placed.
  const sites = zone.sites.map((def, i) => ({
    ...def,
    x: def.x + rng.range(-40, 40),
    y: 0, // filled below once heights exist
    done: false,
    index: i,
  }));
  for (const site of sites) site.y = terrainHeightRaw(heights, site.x);

  const stations = zone.stations.map((def) => ({
    ...def,
    y: terrainHeightRaw(heights, def.x),
  }));
  const lander = {
    ...zone.lander,
    y: terrainHeightRaw(heights, zone.lander.x),
  };

  // Fixed star field for the sky, seeded so it never moves between runs.
  const stars = [];
  for (let i = 0; i < 170; i++) {
    stars.push({
      x: rng.range(0, CONFIG.canvasWidth),
      y: rng.range(0, 380),
      r: rng.range(0.6, 2.1),
      twinkle: rng.range(0, Math.PI * 2),
    });
  }

  return {
    seed,
    name: zone.name,
    designation: zone.designation,
    width,
    groundBase: zone.groundBase,
    heights,
    craters,
    sites,
    stations,
    lander,
    stars,
    palette: zone.palette || null,
  };
}

/** Raw height lookup on the sampled array, before crater carving. */
function terrainHeightRaw(heights, x) {
  const maxX = (heights.length - 1) * SAMPLE_STEP;
  const clamped = Math.max(0, Math.min(maxX, x));
  const pos = clamped / SAMPLE_STEP;
  const i = Math.floor(pos);
  const f = pos - i;
  const a = heights[i] ?? heights[heights.length - 1];
  const b = heights[Math.min(i + 1, heights.length - 1)] ?? a;
  return a + (b - a) * f;
}

/** Crater dip at x: a smooth cosine bowl, 0 outside the rim. */
export function craterDip(world, x) {
  let dip = 0;
  for (const c of world.craters) {
    const d = Math.abs(x - c.x);
    if (d < c.radius) {
      const t = d / c.radius;
      dip += c.depth * (0.5 + 0.5 * Math.cos(t * Math.PI));
    }
  }
  return dip;
}

/** Ground height at x, craters included. */
export function terrainHeight(world, x) {
  return terrainHeightRaw(world.heights, x) + craterDip(world, x);
}

/** Ground slope at x (rise over run), for the rover's tilt and grip. */
export function terrainSlope(world, x) {
  const h1 = terrainHeight(world, x - 6);
  const h2 = terrainHeight(world, x + 6);
  return (h2 - h1) / 12;
}

/** The biome under x in this world. */
export function worldBiomeAt(x, width) {
  return biomeAt(x, width);
}

/** Nearest undrilled site within range of x, or null. */
export function nearestUndrilledSite(world, x, maxDist) {
  let best = null;
  let bestD = maxDist;
  for (const site of world.sites) {
    if (site.done) continue;
    const d = Math.abs(site.x - x);
    if (d < bestD) {
      bestD = d;
      best = site;
    }
  }
  return best;
}

/** Nearest site of any state within range of x, or null. */
export function nearestSite(world, x, maxDist) {
  let best = null;
  let bestD = maxDist;
  for (const site of world.sites) {
    const d = Math.abs(site.x - x);
    if (d < bestD) {
      bestD = d;
      best = site;
    }
  }
  return best;
}

/** Nearest recharge point (lander or solar station) to x. */
export function nearestRecharge(world, x) {
  const points = [
    { kind: 'lander', name: world.lander.name, x: world.lander.x, y: world.lander.y, oxygen: true },
    ...world.stations.map((s) => ({ kind: 'solar', name: s.name, x: s.x, y: s.y, oxygen: false })),
  ];
  let best = points[0];
  let bestD = Infinity;
  for (const p of points) {
    const d = Math.abs(p.x - x);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return { point: best, distance: bestD };
}

/** Distance from the lander, for the oxygen rule. */
export function distanceFromLander(world, x) {
  return Math.abs(x - world.lander.x);
}
