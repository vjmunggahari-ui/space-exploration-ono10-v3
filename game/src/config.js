// DUSTBOUND SURVEYOR — tuning and world constants.
// Two worlds, one rover, one expedition: battery and oxygen are the route decision.
// Emberfall holds 4 samples + 2 anomalies + 2 uncertain signals; its moonlet
// Ashen holds 2 samples + 1 anomaly, reachable by shuttle hop from the lander.

export const CONFIG = {
  seed: 1,
  worldName: 'EMBERFALL',
  worldDesignation: 'KEPLER-442b',
  canvasWidth: 1280,
  canvasHeight: 800,
  worldWidth: 4800,
  // Terrain baseline: ground sits around this y in screen space.
  groundBase: 600,
  terrainRelief: 150,
  // Rover drive tuning.
  rover: {
    accel: 300,
    maxSpeed: 165,
    brake: 420,
    drag: 0.55,
    // Grip per biome: dunes slip, ridges bite, flats roll easy.
    grip: { dunes: 0.62, flats: 1.0, ridges: 1.15, fossils: 0.9, vents: 0.8 },
    wheelRadius: 11,
    bodyHalf: 26,
  },
  // Battery: driving drains, drilling costs, recharge only at lander / solar stations.
  battery: {
    max: 100,
    driveDrainPerSecond: 0.85,
    idleDrainPerSecond: 0.05,
    drillCost: 3,
    scanCost: 0.5,
    rechargePerSecond: 34,
    lowWarn: 30,
    criticalWarn: 15,
  },
  // Oxygen: ticks down away from the lander, refills only at the lander.
  oxygen: {
    max: 100,
    drainPerSecond: 0.4,
    refillPerSecond: 45,
    safeRadius: 320,
    lowWarn: 30,
  },
  // Mission clock: every detour costs time; score rewards a fast return.
  mission: {
    sampleSites: 6,
    anomalySites: 3,
    scorePerSample: 100,
    scorePerAnomaly: 150,
    scorePerBeacon: 25,
    scorePerResearch: 50,
    timeBonusPerSecondLeft: 2,
    parSeconds: 600,
  },
  // How far the drill reaches, and how far a scan pings.
  drillRange: 78,
  scanRange: 300,
  rechargeRadius: 110,
  // Site roster: name, kind, x position, discovery text, effect.
  sites: [
    {
      id: 'ferric-bloom',
      name: 'FERRIC BLOOM',
      kind: 'sample',
      x: 720,
      blurb: 'Iron-rich bloom field',
      find: 'Iron bloom sampled — a battery cache is buried here (+15 battery).',
      effect: { battery: 15 },
    },
    {
      id: 'glass-spire',
      name: 'GLASS SPIRE',
      kind: 'sample',
      x: 1580,
      blurb: 'Resonant crystal spire',
      find: 'Crystal spire decoded — its hum tunes the scanner (+scan range).',
      effect: { scanRange: 120 },
    },
    {
      id: 'halcyon-wreck',
      name: 'WRECK OF THE HALCYON',
      kind: 'anomaly',
      x: 2320,
      blurb: 'Lost surveyor wreck',
      find: 'HALCYON black box recovered — old survey data marks a shortcut home.',
      effect: { oxygen: 20 },
    },
    {
      id: 'bone-garden',
      name: 'BONE GARDEN',
      kind: 'sample',
      x: 3120,
      blurb: 'Ancient fossil bed',
      find: 'Fossil bed catalogued — a seabed older than Earth’s oceans.',
      effect: { score: 50 },
    },
    {
      id: 'singing-vent',
      name: 'SINGING VENT',
      kind: 'anomaly',
      x: 3920,
      blurb: 'Geothermal vent choir',
      find: 'Vent decoded — it sings at 432 Hz; its heat tops the battery (+10).',
      effect: { battery: 10 },
    },
    {
      id: 'obsidian-heart',
      name: 'OBSIDIAN HEART',
      kind: 'sample',
      x: 4520,
      blurb: 'The prize sample',
      find: 'OBSIDIAN HEART secured — the rarest sample on Emberfall (+150).',
      effect: { score: 150 },
    },
    // Uncertain signals: the scan only promises a signal. Drilling reveals
    // what is really there — a rare sample, an empty cache, or a hazard.
    {
      id: 'ghost-signal',
      name: '?? GHOST SIGNAL',
      kind: 'signal',
      x: 1350,
      blurb: 'Uncharted signal',
      find: '',
      effect: {},
    },
    {
      id: 'deep-signal',
      name: '?? DEEP SIGNAL',
      kind: 'signal',
      x: 2700,
      blurb: 'Deep signal',
      find: '',
      effect: {},
    },
  ],
  // Solar recharge stations between the far sites.
  stations: [
    { id: 'solar-meridian', name: 'SOLAR ARRAY MERIDIAN', x: 1150 },
    { id: 'solar-zenith', name: 'SOLAR ARRAY ZENITH', x: 3350 },
  ],
  lander: { name: 'LANDER KESTREL', x: 260 },
  // Shuttle hop: board at the lander pad, land on the far pad, oxygen refilled.
  hop: { batteryCost: 5, radius: 140 },
  // Second expedition world: the moonlet ASHEN, reached by shuttle hop.
  // Its own terrain, biomes, sites and palette — a genuine reason to go further:
  // the full catalogue needs samples from both worlds, and Ashen holds the
  // rarest sample in the system.
  moon: {
    name: 'ASHEN',
    designation: 'KEPLER-442b I',
    width: 3600,
    groundBase: 600,
    terrainRelief: 130,
    lander: { name: 'SHUTTLE PAD ASHEN', x: 260 },
    stations: [
      { id: 'solar-ashen', name: 'SOLAR ARRAY ASHEN', x: 1900 },
    ],
    sites: [
      {
        id: 'ashen-bloom',
        name: 'ASHEN BLOOM',
        kind: 'sample',
        x: 900,
        blurb: 'Pale crystal bloom',
        find: 'Ashen bloom sampled — a crystal that only grows off-world (+150).',
        effect: { score: 150 },
      },
      {
        id: 'crater-choir',
        name: 'CRATER CHOIR',
        kind: 'anomaly',
        x: 2100,
        blurb: 'Singing crater',
        find: 'Crater choir decoded — the crater hums the lander’s own beacon code.',
        effect: { oxygen: 20 },
      },
      {
        id: 'void-glass',
        name: 'VOID GLASS',
        kind: 'sample',
        x: 3200,
        blurb: 'The prize of Ashen',
        find: 'VOID GLASS secured — the rarest sample in the system (+200).',
        effect: { score: 200 },
      },
    ],
    // Ash-grey palette: a dead moon under a black sky.
    palette: {
      skyTop: '#060510',
      skyMid: '#191325',
      skyLow: '#3d2a24',
      horizon: '#7a5238',
      dunes: [104, 96, 90],
      flats: [88, 92, 100],
      ridges: [64, 62, 70],
      fossils: [120, 108, 92],
      vents: [70, 84, 78],
      edge: {
        dunes: '#a89a8a',
        flats: '#a8b8c8',
        ridges: '#8a8a96',
        fossils: '#c8ac7a',
        vents: '#8fb89a',
      },
    },
  },
  // Field-telemetry palette: amber + cyan on rust dusk.
  colors: {
    skyTop: '#1a1033',
    skyMid: '#3b1f4d',
    skyLow: '#7a3b2e',
    horizon: '#c96f3f',
    star: '#ffe9c9',
    planet: '#d8a05a',
    planetRing: '#e8c88f',
    dunes: '#8a4a2b',
    dunesDark: '#5f3018',
    flats: '#4d5a6e',
    flatsDark: '#33404f',
    ridges: '#3a3a44',
    ridgesDark: '#23232b',
    fossils: '#a8895f',
    fossilsDark: '#7a6242',
    vents: '#4a6b4f',
    ventsDark: '#2f4636',
    roverBody: '#e8b23a',
    roverDark: '#8a6420',
    roverGlass: '#9fe8ff',
    hudPanel: 'rgba(12, 10, 24, 0.78)',
    hudBorder: '#e8b23a',
    hudText: '#ffe9c9',
    hudDim: '#b8a88f',
    batteryGood: '#7ee081',
    batteryLow: '#e8b23a',
    batteryCrit: '#ff5a4e',
    oxygenGood: '#6fd3ff',
    logText: '#d8f4ff',
  },
};

/** Biome bands across a world, by x. Bands scale with the world's width. */
export function biomeAt(x, width) {
  const w = width || CONFIG.worldWidth;
  if (x < w * 0.198) return 'dunes';
  if (x < w * 0.406) return 'flats';
  if (x < w * 0.615) return 'ridges';
  if (x < w * 0.823) return 'fossils';
  return 'vents';
}

/** Human-readable biome name for the log and HUD. */
export function biomeName(biome) {
  return {
    dunes: 'Rust Dunes',
    flats: 'Crystal Flats',
    ridges: 'Basalt Ridges',
    fossils: 'Fossil Bed',
    vents: 'Vent Fields',
  }[biome] ?? 'Unknown';
}
