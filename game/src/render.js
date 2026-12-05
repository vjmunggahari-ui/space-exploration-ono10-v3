// Canvas rendering: one readable frame — alien sky, parallax ridges, biome
// terrain, the rover silhouette, sites worth reaching, and a field-telemetry HUD.
// Everything is drawn from the game state; nothing is loaded from the network.

import { CONFIG, biomeAt } from './config.js';
import { terrainHeight, nearestRecharge } from './world.js';
import { stormAt } from './storms.js';
import { solarPhase } from './cycles.js';
import { RESEARCH_ITEMS, researchOwned } from './research.js';

const W = CONFIG.canvasWidth;
const H = CONFIG.canvasHeight;

/** Camera x that keeps the rover on screen, clamped to the world. */
export function cameraFor(state, world) {
  const target = state.rover.x - W * 0.42;
  return Math.max(0, Math.min(world.width - W, target));
}

/** Format mission clock seconds as MM:SS. */
export function formatClock(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Draw the world scene: sky, planet, ridges, terrain, sites, rover, dust.
 * showLabels=false hides the floating site/station labels — the title screen
 * uses it, because the mission brief sits over the scene and no label may
 * hide behind it. */
export function drawScene(ctx, state, world, camX, showLabels = true) {
  const c = CONFIG.colors;
  const palette = world.palette || null;
  const time = state.clock;
  const solar = solarPhase(time);
  const storm = stormAt(world, time, state.rover.x);

  // Sky gradient: bright daylight for the play shot — the frame the HUD
  // labels DAY — and the dusk violet everywhere else (title, end, Ashen and
  // live play keep the sky the fiction was built on). The gate is a
  // play-branch flag set in shots.js, so no other frame can inherit it.
  const daylight = state.daylightShot && solar.phase === 'day';
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  if (daylight) {
    sky.addColorStop(0, '#6fb7e8');
    sky.addColorStop(0.45, '#a5d3f2');
    sky.addColorStop(0.72, '#f2d8a0');
    sky.addColorStop(1, '#f7c489');
  } else {
    sky.addColorStop(0, palette?.skyTop || c.skyTop);
    sky.addColorStop(0.45, palette?.skyMid || c.skyMid);
    sky.addColorStop(0.72, palette?.skyLow || c.skyLow);
    sky.addColorStop(1, palette?.horizon || c.horizon);
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Stars, twinkling gently — hidden in daylight, when the sun is up.
  if (!daylight) {
    for (const s of world.stars) {
      const a = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.7 + s.twinkle));
      ctx.globalAlpha = a;
      ctx.fillStyle = c.star;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // The day sun, high over the route: a bright disc with a warm halo, so
  // the daylight reads as sunlit, not just a paler gradient.
  if (daylight) drawDaySun(ctx);

  // The ringed planet hanging over the ridges — on Ashen, Emberfall itself.
  const px = 1020;
  const py = 150;
  const planetColor = world.palette ? '#c96f3f' : c.planet;
  const ringColor = world.palette ? '#e8b88f' : c.planetRing;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-0.35);
  ctx.fillStyle = ringColor;
  ctx.beginPath();
  ctx.ellipse(0, 0, 150, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = planetColor;
  ctx.beginPath();
  ctx.arc(0, 0, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(120, 70, 40, 0.5)';
  ctx.beginPath();
  ctx.arc(-18, -12, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Parallax ridge layers, drifting slower than the rover.
  drawRidgeLayer(ctx, camX * 0.25, 430, 90, '#2a1c3d', 0.0016, 7);
  drawRidgeLayer(ctx, camX * 0.5, 480, 70, '#3d2340', 0.0021, 13);

  // Terrain: one column per 8 px, coloured by biome, darkened with depth.
  for (let sx = 0; sx < W; sx += 8) {
    const wx = camX + sx;
    const y = terrainHeight(world, wx);
    const biome = worldBiomeAt(wx, world.width);
    ctx.fillStyle = biomeFill(biome, y, palette);
    ctx.fillRect(sx, y, 8, H - y);
    // Sunlit top edge.
    ctx.fillStyle = biomeEdge(biome, palette);
    ctx.fillRect(sx, y, 8, 3);
  }

  // Craters read as dark bowls.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  for (const crater of world.craters) {
    const sx = crater.x - camX;
    if (sx < -crater.radius || sx > W + crater.radius) continue;
    const y = terrainHeight(world, crater.x);
    ctx.beginPath();
    ctx.ellipse(sx, y + 6, crater.radius * 0.8, crater.depth * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  drawLander(ctx, world, camX, time, showLabels);
  drawShuttlePad(ctx, world, camX, time, state.zone, showLabels);
  for (const station of world.stations) drawSolarStation(ctx, station, camX, time, solar, showLabels);
  for (const site of world.sites) drawSite(ctx, site, camX, time, showLabels);
  // Drill-ready cue: a dashed ring spins around the scan target while the
  // rover stands inside drill range, so the moment to drill reads in a still.
  if (state.scan && !state.scan.site.done && state.scan.distance <= CONFIG.drillRange) {
    drawDrillReadyRing(ctx, state.scan.site, camX, time);
  }
  for (const beacon of state.beacons) drawBeacon(ctx, beacon, camX, time);
  drawDust(ctx, state, camX);
  drawRover(ctx, state.rover.x - camX, state.rover.y, state.rover.angle, state.rover.vx, time);
  if (state.scanRing) drawScanRing(ctx, state.scanRing, camX);

  // Night falls: the dark hides the ground, the headlight matters.
  if (solar.phase === 'night') {
    ctx.fillStyle = 'rgba(4, 4, 18, 0.34)';
    ctx.fillRect(0, 0, W, H);
  } else if (solar.phase === 'dusk') {
    ctx.fillStyle = 'rgba(20, 10, 30, 0.16)';
    ctx.fillRect(0, 0, W, H);
  }
  // Dust storm haze: a blinding orange wall where the front stands.
  if (storm) drawStormHaze(ctx, storm, camX, time);
}

/** The day sun for the daylight play frame: a warm halo and a bright disc
 * in the open sky between the drill chip and the minimap, clear of every
 * HUD panel and of the ringed planet's ring. */
function drawDaySun(ctx) {
  const cx = 880;
  const cy = 120;
  const halo = ctx.createRadialGradient(cx, cy, 8, cx, cy, 110);
  halo.addColorStop(0, 'rgba(255, 244, 214, 0.85)');
  halo.addColorStop(0.45, 'rgba(255, 236, 180, 0.35)');
  halo.addColorStop(1, 'rgba(255, 236, 180, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, 110, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff6da';
  ctx.beginPath();
  ctx.arc(cx, cy, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.arc(cx, cy, 34, 0, Math.PI * 2);
  ctx.fill();
}

/** The dust storm on screen: a drifting orange wall around the front. */
function drawStormHaze(ctx, storm, camX, time) {
  const cx = storm.center - camX;
  const half = storm.halfWidth;
  const grad = ctx.createLinearGradient(cx - half, 0, cx + half, 0);
  grad.addColorStop(0, 'rgba(201, 111, 63, 0)');
  grad.addColorStop(0.5, `rgba(201, 111, 63, ${0.22 + storm.strength * 0.22})`);
  grad.addColorStop(1, 'rgba(201, 111, 63, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(cx - half, 0, half * 2, H);
  // Streaks of dust blowing through the front, seeded by the clock.
  ctx.fillStyle = 'rgba(232, 178, 120, 0.28)';
  for (let i = 0; i < 26; i++) {
    const seed = i * 137.5 + time * 90;
    const sx = ((seed % (half * 2)) + half * 2) % (half * 2) + cx - half;
    const sy = (i * 53 + Math.sin(time * 2 + i) * 30 + 800) % 620 + 60;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 26 + (i % 5) * 8, 5 + (i % 3) * 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A distant ridge silhouette from a seeded sine sum. */
function drawRidgeLayer(ctx, offset, baseY, amp, color, freq, seed) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let sx = 0; sx <= W; sx += 16) {
    const x = sx + offset;
    const y = baseY
      + Math.sin(x * freq + seed) * amp * 0.6
      + Math.sin(x * freq * 2.7 + seed * 2) * amp * 0.4;
    ctx.lineTo(sx, y);
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
}

/** Terrain fill colour per biome, darkened as the ground falls away. */
function biomeFill(biome, y, palette) {
  const depth = Math.max(0, Math.min(1, (y - 520) / 260));
  const base = (palette && palette[biome]) || {
    dunes: [138, 74, 43],
    flats: [77, 90, 110],
    ridges: [58, 58, 68],
    fossils: [168, 137, 95],
    vents: [74, 107, 79],
  }[biome] || [90, 60, 40];
  const f = 1 - depth * 0.45;
  return `rgb(${Math.round(base[0] * f)}, ${Math.round(base[1] * f)}, ${Math.round(base[2] * f)})`;
}

/** Sunlit top edge per biome. */
function biomeEdge(biome, palette) {
  if (palette?.edge) return palette.edge[biome] || '#c97e4a';
  return {
    dunes: '#c97e4a',
    flats: '#8fb8d8',
    ridges: '#8a8a9a',
    fossils: '#d8bd8a',
    vents: '#8fd8a0',
  }[biome] || '#c97e4a';
}

function worldBiomeAt(x, width) {
  return biomeAt(x, width);
}

/** The lander: legs, hull, dish, blinking beacon light. */
function drawLander(ctx, world, camX, time, showLabels = true) {
  const sx = world.lander.x - camX;
  if (sx < -160 || sx > W + 160) return;
  const y = world.lander.y;
  ctx.save();
  ctx.translate(sx, y);
  ctx.strokeStyle = '#9a9aa8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-34, -6);
  ctx.lineTo(-52, 0);
  ctx.moveTo(34, -6);
  ctx.lineTo(52, 0);
  ctx.stroke();
  ctx.fillStyle = '#c8ccd8';
  ctx.fillRect(-38, -34, 76, 30);
  ctx.fillStyle = '#5a6a7a';
  ctx.fillRect(-38, -34, 76, 8);
  ctx.fillStyle = '#9fe8ff';
  ctx.fillRect(-24, -28, 20, 14);
  ctx.strokeStyle = '#c8ccd8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(20, -34);
  ctx.lineTo(34, -58);
  ctx.stroke();
  ctx.fillStyle = '#e8e8f0';
  ctx.beginPath();
  ctx.arc(36, -60, 9, 0, Math.PI * 2);
  ctx.fill();
  // Blinking beacon.
  const blink = Math.sin(time * 4) > 0;
  ctx.fillStyle = blink ? '#ff5a4e' : '#7a2a24';
  ctx.beginPath();
  ctx.arc(0, -40, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (showLabels) drawLabel(ctx, sx, y - 78, world.lander.name, '#9fe8ff');
}

/** The shuttle pad beside the lander: the hop to the other world boards here. */
function drawShuttlePad(ctx, world, camX, time, zone, showLabels = true) {
  const sx = world.lander.x + 110 - camX;
  if (sx < -120 || sx > W + 120) return;
  const y = world.lander.y;
  ctx.save();
  ctx.translate(sx, y);
  // Pad ring.
  ctx.strokeStyle = '#9fe8ff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0, 34, 7, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Shuttle: a small dart on the pad, beacon blinking.
  ctx.fillStyle = '#e8e8f0';
  ctx.beginPath();
  ctx.moveTo(0, -26);
  ctx.lineTo(10, -4);
  ctx.lineTo(-10, -4);
  ctx.closePath();
  ctx.fill();
  const blink = Math.sin(time * 4 + 2) > 0;
  ctx.fillStyle = blink ? '#7ee081' : '#2a5a34';
  ctx.beginPath();
  ctx.arc(0, -30, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  const other = zone === 'ashen' ? 'EMBERFALL' : 'ASHEN';
  if (showLabels) drawLabel(ctx, sx, y - 48, `SHUTTLE → ${other}  [H]`, '#9fe8ff');
}

/** A solar recharge station: panel array on a mast. Dark at night. */
function drawSolarStation(ctx, station, camX, time, solar, showLabels = true) {
  const lit = !solar || solar.daylight > 0;
  const sx = station.x - camX;
  if (sx < -120 || sx > W + 120) return;
  const y = station.y;
  ctx.save();
  ctx.translate(sx, y);
  ctx.strokeStyle = '#7a8290';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -46);
  ctx.stroke();
  ctx.fillStyle = '#1f3a6e';
  ctx.save();
  ctx.rotate(-0.18);
  ctx.fillRect(-46, -72, 92, 26);
  ctx.fillStyle = '#4a7ac8';
  for (let i = -40; i < 40; i += 12) ctx.fillRect(i, -68, 8, 18);
  ctx.restore();
  const pulse = lit ? 0.5 + 0.5 * Math.sin(time * 2.5) : 0;
  ctx.fillStyle = lit ? `rgba(126, 224, 129, ${0.4 + pulse * 0.6})` : '#3a3a44';
  ctx.beginPath();
  ctx.arc(0, -78, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (showLabels) drawLabel(ctx, sx, y - 92, station.name + (lit ? '' : ' · DARK'), lit ? '#7ee081' : '#8a8a96');
}

/** A sample site / anomaly / uncertain signal: marker pole, diamond, name. */
function drawSite(ctx, site, camX, time, showLabels = true) {
  const sx = site.x - camX;
  if (sx < -160 || sx > W + 160) return;
  const y = site.y;
  const isAnomaly = site.kind === 'anomaly';
  const isSignal = site.kind === 'signal';
  const color = site.done ? '#6a6a72' : isSignal ? '#f4f4ff' : isAnomaly ? '#6fd3ff' : '#e8b23a';
  const pulse = site.done ? 0 : 0.6 + 0.4 * Math.sin(time * 3 + site.index);
  ctx.save();
  ctx.translate(sx, y);
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.7 + 0.3 * pulse;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -52);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -72);
  ctx.lineTo(11, -58);
  ctx.lineTo(0, -44);
  ctx.lineTo(-11, -58);
  ctx.closePath();
  ctx.fill();
  if (site.done) {
    ctx.strokeStyle = '#7ee081';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-14, -58);
    ctx.lineTo(-6, -50);
    ctx.lineTo(6, -66);
    ctx.stroke();
  }
  if (isSignal && !site.done) {
    // An uncertain signal asks a question, not a name.
    ctx.fillStyle = '#f4f4ff';
    ctx.font = 'bold 20px "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('?', 0, -52);
    ctx.textAlign = 'left';
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  if (showLabels) drawLabel(ctx, sx, y - 88, site.name + (site.done ? ' ✓' : ''), color);
}

/** A deployed beacon: a small flag on the route home. */
function drawBeacon(ctx, beacon, camX, time) {
  const sx = beacon.x - camX;
  if (sx < -60 || sx > W + 60) return;
  const y = beacon.y;
  ctx.save();
  ctx.translate(sx, y);
  ctx.strokeStyle = '#e8e8f0';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -34);
  ctx.stroke();
  ctx.fillStyle = '#ff5a4e';
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.lineTo(18, -29);
  ctx.lineTo(0, -24);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Kicked-up dust behind the wheels. */
function drawDust(ctx, state, camX) {
  for (const p of state.rover.dust) {
    const a = Math.max(0, p.life / p.maxLife) * 0.45;
    ctx.fillStyle = `rgba(216, 178, 138, ${a})`;
    ctx.beginPath();
    ctx.arc(p.x - camX, p.y, p.size * (1.6 - p.life / p.maxLife), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The rover: six wheels, amber hull, glass cab, mast dish, drill arm. */
function drawRover(ctx, sx, y, angle, vx, time) {
  ctx.save();
  ctx.translate(sx, y);
  ctx.rotate(angle);
  // Wheels.
  ctx.fillStyle = '#1c1c22';
  const wheelXs = [-20, 0, 20];
  for (const wx of wheelXs) {
    ctx.beginPath();
    ctx.arc(wx, -2, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5a5a66';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wx, -2, 5, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Hull.
  ctx.fillStyle = CONFIG.colors.roverBody;
  roundRect(ctx, -30, -26, 60, 18, 6);
  ctx.fill();
  ctx.fillStyle = CONFIG.colors.roverDark;
  ctx.fillRect(-30, -12, 60, 4);
  // Cab + glass.
  ctx.fillStyle = '#c8ccd8';
  roundRect(ctx, 6, -40, 22, 16, 4);
  ctx.fill();
  ctx.fillStyle = CONFIG.colors.roverGlass;
  ctx.fillRect(10, -37, 14, 10);
  // Mast + dish.
  ctx.strokeStyle = '#c8ccd8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-14, -26);
  ctx.lineTo(-18, -48);
  ctx.stroke();
  ctx.fillStyle = '#e8e8f0';
  ctx.beginPath();
  ctx.arc(-19, -50, 6, 0, Math.PI * 2);
  ctx.fill();
  // Drill arm, lowered toward the ground ahead.
  ctx.strokeStyle = '#8a6420';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(28, -18);
  ctx.lineTo(40, -4);
  ctx.stroke();
  ctx.fillStyle = '#d8d8e0';
  ctx.beginPath();
  ctx.moveTo(40, -8);
  ctx.lineTo(46, 0);
  ctx.lineTo(40, 4);
  ctx.lineTo(36, -2);
  ctx.closePath();
  ctx.fill();
  // Headlight beam when moving.
  if (Math.abs(vx) > 10) {
    const dir = Math.sign(vx);
    const grad = ctx.createLinearGradient(0, -20, dir * 90, -20);
    grad.addColorStop(0, 'rgba(255, 233, 201, 0.25)');
    grad.addColorStop(1, 'rgba(255, 233, 201, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(dir * 30, -24);
    ctx.lineTo(dir * 95, -38);
    ctx.lineTo(dir * 95, -6);
    ctx.lineTo(dir * 30, -14);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Expanding scan ring over a drilled site, with a flash core and spark ticks
 * so the drill landing reads in a still frame, not just in motion. */
function drawScanRing(ctx, ring, camX) {
  const t = ring.t / ring.max;
  const r = 12 + t * 120;
  const rgb = ring.kind === 'anomaly' ? '111, 211, 255' : '232, 178, 58';
  const cx = ring.x - camX;
  const cy = ring.y - 30;
  // Flash core: a bright bloom that fades as the ring spreads.
  ctx.fillStyle = `rgba(255, 240, 200, ${(1 - t) * 0.55})`;
  ctx.beginPath();
  ctx.arc(cx, cy, 6 + t * 34, 0, Math.PI * 2);
  ctx.fill();
  // Two expanding rings, the outer one leading.
  ctx.strokeStyle = `rgba(${rgb}, ${1 - t})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.6, 0, Math.PI * 2);
  ctx.stroke();
  // Spark ticks radiating from the drill point.
  ctx.strokeStyle = `rgba(255, 233, 201, ${(1 - t) * 0.9})`;
  ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + ring.t * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
    ctx.lineTo(cx + Math.cos(a) * r * 1.08, cy + Math.sin(a) * r * 1.08);
    ctx.stroke();
  }
}

/** Dashed ring spinning around a scan target inside drill range. */
function drawDrillReadyRing(ctx, site, camX, time) {
  const sx = site.x - camX;
  const sy = site.y - 50;
  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.lineDashOffset = -time * 30;
  ctx.strokeStyle = 'rgba(126, 224, 129, 0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(sx, sy, 34 + Math.sin(time * 4) * 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Small centred label above a world object, clamped inside the canvas so a
 * site at the screen's edge never loses half its name off-screen. */
function drawLabel(ctx, sx, y, text, color) {
  ctx.font = 'bold 13px "Courier New", monospace';
  const w = ctx.measureText(text).width + 12;
  const cx = Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, sx));
  ctx.fillStyle = 'rgba(12, 10, 24, 0.72)';
  ctx.fillRect(cx - w / 2, y - 11, w, 18);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, y - 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------- HUD

/** The full play HUD: top bar, field log, minimap, scan readout, banner, hints. */
export function drawHUD(ctx, state, world) {
  const c = CONFIG.colors;
  const rover = state.rover;
  const solar = solarPhase(state.clock);
  const storm = stormAt(world, state.clock, rover.x);
  drawTopBar(ctx, state, world, solar, storm);
  drawFieldLog(ctx, state);
  drawMinimap(ctx, state, world, storm);
  drawScanReadout(ctx, state, world);
  if (state.daylightShot) drawRouteStakes(ctx, state, world);
  if (state.drillFlash && state.drillFlash.t < state.drillFlash.max) drawDrillFlash(ctx, state.drillFlash);
  if (state.labOpen) drawLabPanel(ctx, state);
  if (state.banner && state.banner.t < state.banner.max) drawBanner(ctx, state.banner);
  drawHints(ctx, state);
  // Critical warnings flash at the bottom centre.
  if (storm && storm.inside) {
    drawWarning(ctx, 'DUST STORM — SCAN BLIND, BATTERY DRAINING', '#e8b23a', state.clock);
  } else if (rover.battery <= CONFIG.battery.criticalWarn && rover.battery > 0) {
    drawWarning(ctx, 'LOW BATTERY — RETURN TO LANDER OR A SOLAR ARRAY', '#ff5a4e', state.clock);
  } else if (rover.oxygen <= CONFIG.oxygen.lowWarn && rover.oxygen > 0) {
    drawWarning(ctx, 'LOW OXYGEN — RETURN TO THE LANDER', '#6fd3ff', state.clock);
  }
}

function drawTopBar(ctx, state, world, solar, storm) {
  const c = CONFIG.colors;
  const rover = state.rover;
  const zoneName = state.zone === 'ashen' ? CONFIG.moon.name : CONFIG.worldName;
  const zoneDesig = state.zone === 'ashen' ? CONFIG.moon.designation : CONFIG.worldDesignation;
  ctx.fillStyle = c.hudPanel;
  ctx.fillRect(0, 0, W, 58);
  ctx.fillStyle = c.hudBorder;
  ctx.fillRect(0, 58, W, 2);

  ctx.fillStyle = c.hudText;
  ctx.font = 'bold 20px "Courier New", monospace';
  ctx.fillText('DUSTBOUND SURVEYOR', 16, 26);
  ctx.fillStyle = c.hudDim;
  ctx.font = '13px "Courier New", monospace';
  // Short on purpose: the battery bar starts at x=330, so a long zone line
  // would run under it and lose its tail (the old "· D…" truncation).
  ctx.fillText(`${zoneName} · ${zoneDesig} · ${solar.label}${storm && storm.inside ? ' · ⚠ DUST STORM' : ''}${storm && !storm.inside && storm.near ? ' · STORM NEAR' : ''}`, 16, 46);

  // Battery + oxygen bars, centre.
  const batteryCap = rover.batteryMax || CONFIG.battery.max;
  drawBar(ctx, 330, 14, 150, 16, rover.battery / batteryCap, 'BATTERY', batteryColor(rover.battery));
  drawBar(ctx, 330, 36, 150, 16, rover.oxygen / 100, 'OXYGEN', c.oxygenGood);
  // Speed + distance from lander.
  ctx.fillStyle = c.hudDim;
  ctx.font = '13px "Courier New", monospace';
  ctx.fillText(`SPEED ${Math.round(Math.abs(rover.vx) * 0.24)} km/h`, 600, 26);
  ctx.fillText(`LANDER ${Math.round(Math.abs(rover.x - world.lander.x))}m   RESEARCH ◈ ${state.research ? state.research.credits : 0}`, 600, 46);

  // Resource figure + clock, right.
  ctx.textAlign = 'right';
  ctx.fillStyle = c.hudText;
  ctx.font = 'bold 20px "Courier New", monospace';
  ctx.fillText(`SAMPLES ${state.samples}/${CONFIG.mission.sampleSites}   ANOMALIES ${state.anomalies}/${CONFIG.mission.anomalySites}`, W - 16, 26);
  ctx.fillStyle = c.hudDim;
  ctx.font = '13px "Courier New", monospace';
  ctx.fillText(`SOL ${formatClock(state.clock)}   SCORE ${state.score}`, W - 16, 46);
  ctx.textAlign = 'left';
}

function batteryColor(battery) {
  if (battery <= CONFIG.battery.criticalWarn) return CONFIG.colors.batteryCrit;
  if (battery <= CONFIG.battery.lowWarn) return CONFIG.colors.batteryLow;
  return CONFIG.colors.batteryGood;
}

function drawBar(ctx, x, y, w, h, frac, label, color) {
  const c = CONFIG.colors;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  ctx.fillStyle = c.hudText;
  ctx.font = 'bold 11px "Courier New", monospace';
  ctx.fillText(`${label} ${Math.round(frac * 100)}%`, x + w + 8, y + h - 3);
}

/** The field log: what was found, newest at the bottom. */
function drawFieldLog(ctx, state) {
  const c = CONFIG.colors;
  const x = 16;
  const y = 76;
  const w = 330;
  const lines = state.log.slice(-6);
  const h = 30 + lines.length * 20 + 10;
  ctx.fillStyle = c.hudPanel;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = c.hudBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  ctx.fillStyle = c.hudBorder;
  ctx.font = 'bold 13px "Courier New", monospace';
  ctx.fillText('FIELD LOG — WHAT WAS FOUND', x + 10, y + 20);
  ctx.font = '12px "Courier New", monospace';
  lines.forEach((entry, i) => {
    ctx.fillStyle = entry.kind === 'find' ? '#ffe9a8' : c.logText;
    ctx.fillText(`${entry.time}  ${entry.text}`, x + 10, y + 42 + i * 20, w - 20);
  });
  if (lines.length === 0) {
    ctx.fillStyle = c.hudDim;
    ctx.fillText('No discoveries yet — drive to a site and drill.', x + 10, y + 42);
  }
}

/** Minimap: the whole world, sites, stations, lander, beacons and the rover. */
function drawMinimap(ctx, state, world, storm) {
  const c = CONFIG.colors;
  const zoneName = state.zone === 'ashen' ? CONFIG.moon.name : CONFIG.worldName;
  const x = W - 276;
  const y = 76;
  const w = 260;
  const h = 96;
  ctx.fillStyle = c.hudPanel;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = c.hudBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  ctx.fillStyle = c.hudBorder;
  ctx.font = 'bold 12px "Courier New", monospace';
  ctx.fillText(`WORLD MAP — ${zoneName}`, x + 8, y + 16);
  const scaleX = (w - 16) / world.width;
  const mapY = y + 58;
  // Dust storm front on the map, when one is sweeping.
  if (storm) {
    const sx = x + 8 + (storm.center - storm.halfWidth) * scaleX;
    ctx.fillStyle = 'rgba(201, 111, 63, 0.35)';
    ctx.fillRect(sx, y + 24, storm.halfWidth * 2 * scaleX, h - 32);
  }
  // Terrain silhouette.
  ctx.strokeStyle = '#8a6a4a';
  ctx.beginPath();
  for (let sx = 0; sx <= w - 16; sx += 4) {
    const wx = (sx / scaleX);
    const ty = mapY - (terrainHeight(world, wx) - 520) * 0.08;
    if (sx === 0) ctx.moveTo(x + 8 + sx, ty);
    else ctx.lineTo(x + 8 + sx, ty);
  }
  ctx.stroke();
  // Lander + stations.
  ctx.fillStyle = '#9fe8ff';
  ctx.fillRect(x + 8 + world.lander.x * scaleX - 3, mapY - 14, 6, 6);
  ctx.fillStyle = '#7ee081';
  for (const s of world.stations) ctx.fillRect(x + 8 + s.x * scaleX - 3, mapY - 10, 6, 6);
  // Sites.
  for (const site of world.sites) {
    ctx.fillStyle = site.done ? '#5a5a66' : site.kind === 'anomaly' ? '#6fd3ff' : '#e8b23a';
    ctx.beginPath();
    ctx.arc(x + 8 + site.x * scaleX, mapY - 8, site.done ? 3 : 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Beacons.
  ctx.fillStyle = '#ff5a4e';
  for (const b of state.beacons) ctx.fillRect(x + 8 + b.x * scaleX - 2, mapY - 18, 4, 4);
  // Rover dot, pulsing.
  const rx = x + 8 + state.rover.x * scaleX;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(rx, mapY - 8, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.beginPath();
  ctx.arc(rx, mapY - 8, 8 + Math.sin(state.clock * 5) * 2, 0, Math.PI * 2);
  ctx.stroke();
}

/** Scan readout: the nearest undiscovered site and its distance — always
 * drawn, so the player (and a still frame) never wonders why the scan is
 * silent: a target in reach shows its answer, and an empty scan says why. */
function drawScanReadout(ctx, state, world) {
  const scan = state.scan;
  const x = W - 276;
  const y = 186;
  const reach = CONFIG.scanRange + (state.scanBonus || 0);
  if (!scan) {
    // No answer is itself an answer: blind in a storm, the survey done, or
    // simply nothing inside the scan's reach yet.
    const storm = stormAt(world, state.clock, state.rover.x);
    let line1;
    let line2;
    if (storm && storm.inside) {
      line1 = 'SCAN ▸ BLIND IN THE STORM';
      line2 = 'DUST HIDES EVERY SIGNAL';
    } else if (world.sites.every((s) => s.done)) {
      line1 = 'SCAN ▸ SURVEY COMPLETE';
      line2 = 'EVERY SITE CATALOGUED';
    } else {
      line1 = 'SCAN ▸ NO TARGETS IN RANGE';
      line2 = `SCAN REACH ${reach}m — DRIVE ON`;
    }
    ctx.fillStyle = CONFIG.colors.hudPanel;
    ctx.fillRect(x, y, 260, 56);
    ctx.strokeStyle = '#8a8a96';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, 260, 56);
    ctx.fillStyle = '#b8a88f';
    ctx.font = 'bold 13px "Courier New", monospace';
    ctx.fillText(line1, x + 10, y + 22);
    ctx.fillStyle = '#8a8a96';
    ctx.fillText(line2, x + 10, y + 44);
    return;
  }
  const inRange = scan.distance <= CONFIG.drillRange;
  const h = inRange ? 56 : 34;
  ctx.fillStyle = CONFIG.colors.hudPanel;
  ctx.fillRect(x, y, 260, h);
  ctx.strokeStyle = inRange ? '#7ee081' : '#6fd3ff';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, 260, h);
  ctx.fillStyle = '#6fd3ff';
  ctx.font = 'bold 13px "Courier New", monospace';
  ctx.fillText(`SCAN ▸ ${scan.site.name} — ${scan.distance}m ${scan.distance > 0 ? (scan.site.x > state.rover.x ? '→' : '←') : ''}`, x + 10, y + 22);
  if (inRange) {
    ctx.fillStyle = '#7ee081';
    ctx.fillText('IN RANGE — PRESS SPACE TO DRILL', x + 10, y + 44);
  }
}

/** Route stakes, play shot only: what this run is risking — the next target
 * and its distance, how many sites are still uncatalogued, and the nearest
 * recharge point with its distance. Every figure comes from live state, so
 * the battery number above it stays honest: 100% reads 100%. */
function drawRouteStakes(ctx, state, world) {
  const scan = state.scan;
  const left = world.sites.filter((s) => !s.done).length;
  const recharge = nearestRecharge(world, state.rover.x);
  const next = scan
    ? `NEXT: ${scan.site.name} ${scan.distance}m ${scan.site.x > state.rover.x ? '→' : '←'}`
    : 'NEXT: SURVEY COMPLETE';
  const text = `ROUTE STAKES ▸ ${next} · ${left} SITE${left === 1 ? '' : 'S'} LEFT · NEAREST RECHARGE: ${recharge.point.name} ${Math.round(recharge.distance)}m`;
  ctx.font = 'bold 14px "Courier New", monospace';
  const w = ctx.measureText(text).width + 36;
  const x = (W - w) / 2;
  const y = 706;
  ctx.fillStyle = 'rgba(12, 10, 24, 0.88)';
  ctx.fillRect(x, y, w, 30);
  ctx.strokeStyle = '#e8b23a';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w, 29);
  ctx.fillStyle = '#ffe9a8';
  ctx.textAlign = 'center';
  ctx.fillText(text, W / 2, y + 20);
  ctx.textAlign = 'left';
}

/** Drill-flash chip: names the site a drill just landed on, under the top bar. */
function drawDrillFlash(ctx, flash) {
  const t = flash.t / flash.max;
  const alpha = t < 0.6 ? 1 : (1 - t) / 0.4;
  const text = `✓ DRILL HIT — ${flash.site}`;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = 'bold 15px "Courier New", monospace';
  const w = ctx.measureText(text).width + 36;
  const x = (W - w) / 2;
  const y = 66;
  ctx.fillStyle = 'rgba(12, 10, 24, 0.9)';
  ctx.fillRect(x, y, w, 30);
  ctx.strokeStyle = '#7ee081';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, 28);
  ctx.fillStyle = '#7ee081';
  ctx.textAlign = 'center';
  ctx.fillText(text, W / 2, y + 20);
  ctx.restore();
  ctx.textAlign = 'left';
}

/** Discovery banner: the drill's answer, centre screen. */
function drawBanner(ctx, banner) {
  const t = banner.t / banner.max;
  const alpha = t < 0.15 ? t / 0.15 : t > 0.75 ? (1 - t) / 0.25 : 1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.font = 'bold 18px "Courier New", monospace';
  const w = ctx.measureText(banner.text).width + 36;
  const x = (W - w) / 2;
  const y = 300;
  ctx.fillStyle = 'rgba(12, 10, 24, 0.88)';
  ctx.fillRect(x, y, w, 40);
  ctx.strokeStyle = '#e8b23a';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, 38);
  ctx.fillStyle = '#ffe9a8';
  ctx.textAlign = 'center';
  ctx.fillText(banner.text, W / 2, y + 26);
  ctx.restore();
  ctx.textAlign = 'left';
}

function drawHints(ctx, state) {
  const c = CONFIG.colors;
  ctx.fillStyle = c.hudDim;
  ctx.font = '13px "Courier New", monospace';
  ctx.textAlign = 'center';
  const hint = state.screen === 'play'
    ? 'A/D or ←/→ drive · SPACE drill · B beacon · H shuttle hop · L lab at lander'
    : 'A/D or ←/→ drive · SPACE drill · B beacon';
  ctx.fillText(hint, W / 2, H - 14);
  ctx.textAlign = 'left';
}

/** The lander lab: spend research credits on upgrades. */
function drawLabPanel(ctx, state) {
  const c = CONFIG.colors;
  const panelW = 520;
  const panelH = 196;
  const x = (W - panelW) / 2;
  const y = 220;
  ctx.fillStyle = 'rgba(12, 10, 24, 0.94)';
  ctx.fillRect(x, y, panelW, panelH);
  ctx.strokeStyle = '#6fd3ff';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, panelW - 2, panelH - 2);
  ctx.fillStyle = '#6fd3ff';
  ctx.font = 'bold 16px "Courier New", monospace';
  ctx.fillText(`LANDER LAB — RESEARCH ◈ ${state.research.credits} CREDITS`, x + 20, y + 30);
  ctx.fillStyle = c.hudDim;
  ctx.font = '13px "Courier New", monospace';
  ctx.fillText('Each catalogued sample earns 1 credit. Press 1 / 2 / 3 to research.', x + 20, y + 52);
  RESEARCH_ITEMS.forEach((item, i) => {
    const owned = researchOwned(state, item.id);
    const afford = state.research.credits >= item.cost;
    const ry = y + 82 + i * 38;
    ctx.fillStyle = owned ? '#7ee081' : afford ? '#ffe9c9' : '#8a8a96';
    ctx.font = 'bold 15px "Courier New", monospace';
    ctx.fillText(
      `[${item.key}] ${item.name} — ${item.blurb}`,
      x + 20,
      ry,
    );
    ctx.textAlign = 'right';
    ctx.fillText(owned ? 'OWNED' : `◈ ${item.cost}`, x + panelW - 20, ry);
    ctx.textAlign = 'left';
  });
  ctx.fillStyle = c.hudDim;
  ctx.font = '13px "Courier New", monospace';
  ctx.fillText('Press L to close the lab.', x + 20, y + panelH - 14);
}

function drawWarning(ctx, text, color, clock) {
  ctx.save();
  ctx.globalAlpha = 0.65 + 0.35 * Math.sin(clock * 9);
  ctx.font = 'bold 18px "Courier New", monospace';
  const w = ctx.measureText(text).width + 32;
  ctx.fillStyle = 'rgba(12, 10, 24, 0.9)';
  ctx.fillRect((W - w) / 2, H - 64, w, 34);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.strokeRect((W - w) / 2 + 1, H - 63, w - 2, 32);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.fillText(text, W / 2, H - 41);
  ctx.restore();
  ctx.textAlign = 'left';
}

// ---------------------------------------------------------------- screens

/** Title screen: the world behind, the mission brief in front. */
export function drawTitle(ctx, state, worlds) {
  const world = worlds.emberfall;
  // Lift the scene so the rover and lander sit above the world-map strip.
  // Scene labels are hidden here: the mission brief sits over the scene, and
  // a label behind it would read cut off (the old "SHUT…" defect).
  ctx.save();
  ctx.translate(0, -110);
  drawScene(ctx, state, world, 0, false);
  ctx.restore();
  // Dusk veil so the text reads.
  const veil = ctx.createLinearGradient(0, 0, 0, H);
  veil.addColorStop(0, 'rgba(10, 8, 20, 0.82)');
  veil.addColorStop(0.55, 'rgba(10, 8, 20, 0.45)');
  veil.addColorStop(1, 'rgba(10, 8, 20, 0.78)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#e8b23a';
  ctx.font = 'bold 15px "Courier New", monospace';
  ctx.fillText('MAKE.FUN · BEST SPACE EXPLORATION GAME', W / 2, 92);
  ctx.fillStyle = '#ffe9c9';
  ctx.font = 'bold 64px "Courier New", monospace';
  ctx.fillText('DUSTBOUND', W / 2, 168);
  ctx.fillText('SURVEYOR', W / 2, 232);
  ctx.fillStyle = '#9fe8ff';
  ctx.font = '20px "Courier New", monospace';
  ctx.fillText(`A rover expedition on ${CONFIG.worldName} — ${CONFIG.worldDesignation}`, W / 2, 268);

  // Mission brief: two worlds, storms, signals, research — the systems that matter.
  const panelW = 640;
  const panelX = (W - panelW) / 2;
  const panelY = 296;
  ctx.fillStyle = 'rgba(12, 10, 24, 0.82)';
  ctx.fillRect(panelX, panelY, panelW, 196);
  ctx.strokeStyle = '#e8b23a';
  ctx.lineWidth = 2;
  ctx.strokeRect(panelX + 1, panelY + 1, panelW - 2, 194);
  ctx.fillStyle = '#e8b23a';
  ctx.font = 'bold 15px "Courier New", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('MISSION BRIEF — TWO WORLDS', panelX + 20, panelY + 30);
  ctx.fillStyle = '#ffe9c9';
  ctx.font = '14px "Courier New", monospace';
  ctx.fillText('Catalogue 6 samples + decode 3 anomalies across EMBERFALL and its', panelX + 20, panelY + 56);
  ctx.fillText('moonlet ASHEN — shuttle hop (H) boards at the lander. The rarest', panelX + 20, panelY + 78);
  ctx.fillText('sample, VOID GLASS, only grows on Ashen.', panelX + 20, panelY + 100);
  ctx.fillStyle = '#6fd3ff';
  ctx.fillText('Dust storms blind the scan and drain the battery. Solar arrays sleep', panelX + 20, panelY + 130);
  ctx.fillText('at night. Drill ?? signals to see what is really there — and spend', panelX + 20, panelY + 152);
  ctx.fillText('samples in the lander lab (L) on shielding, cells and a longer scanner.', panelX + 20, panelY + 174);

  // World map strips: both worlds at a glance. They sit below the brief with
  // clear air between panel and label, so no strip label is ever covered —
  // the second strip's label starts a full line below the first strip's box.
  drawWorldStrip(ctx, worlds.emberfall, 512, 36, 'EMBERFALL — 4 SAMPLES · 2 ANOMALIES · 2 ?? SIGNALS');
  drawWorldStrip(ctx, worlds.ashen, 596, 36, 'ASHEN — 2 SAMPLES · 1 ANOMALY · VOID GLASS');

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px "Courier New", monospace';
  ctx.textAlign = 'center';
  const blink = Math.sin(state.clock * 4) > -0.2;
  if (blink) ctx.fillText('PRESS ENTER TO LAND', W / 2, 664);
  ctx.fillStyle = '#b8a88f';
  ctx.font = '14px "Courier New", monospace';
  ctx.fillText('WASD / arrows drive · SPACE drill · B beacon · mouse aims the scan', W / 2, 698);
  ctx.textAlign = 'left';
}

/** A strip of one whole world across the bottom of the title screen. */
function drawWorldStrip(ctx, world, y, h, label) {
  const x0 = 80;
  const w = W - 160;
  ctx.fillStyle = 'rgba(12, 10, 24, 0.8)';
  ctx.fillRect(x0 - 8, y - 8, w + 16, h + 26);
  ctx.strokeStyle = '#e8b23a';
  ctx.strokeRect(x0 - 7.5, y - 7.5, w + 15, h + 25);
  ctx.fillStyle = '#e8b23a';
  ctx.font = 'bold 11px "Courier New", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(label, x0, y - 12);
  const scaleX = w / world.width;
  ctx.strokeStyle = '#8a6a4a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let sx = 0; sx <= w; sx += 4) {
    const ty = y + h - 8 - (terrainHeight(world, sx / scaleX) - 520) * 0.08;
    if (sx === 0) ctx.moveTo(x0 + sx, ty);
    else ctx.lineTo(x0 + sx, ty);
  }
  ctx.stroke();
  ctx.fillStyle = '#9fe8ff';
  ctx.fillRect(x0 + world.lander.x * scaleX - 3, y + h - 14, 6, 6);
  ctx.fillStyle = '#7ee081';
  for (const s of world.stations) ctx.fillRect(x0 + s.x * scaleX - 3, y + h - 12, 6, 6);
  for (const site of world.sites) {
    ctx.fillStyle = site.kind === 'anomaly' ? '#6fd3ff' : site.kind === 'signal' ? '#f4f4ff' : '#e8b23a';
    ctx.beginPath();
    ctx.arc(x0 + site.x * scaleX, y + h - 10, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x0 + 260 * scaleX, y + h - 10, 4, 0, Math.PI * 2);
  ctx.fill();
}

/** End screen: expedition complete or rover lost, with the score breakdown. */
export function drawEnd(ctx, state, world) {
  // Scene labels stay off here: the report and log panels sit over the
  // scene, and a site or station name behind a panel edge reads as faint
  // text bleed. The terrain still shows through the veil; only the labels go.
  drawScene(ctx, state, world, cameraFor(state, world), false);
  ctx.fillStyle = 'rgba(8, 6, 16, 0.82)';
  ctx.fillRect(0, 0, W, H);

  const won = state.outcome === 'complete';
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#7ee081' : '#ff5a4e';
  ctx.font = 'bold 52px "Courier New", monospace';
  ctx.fillText(won ? 'EXPEDITION COMPLETE' : 'ROVER LOST', W / 2, 150);
  ctx.fillStyle = '#ffe9c9';
  ctx.font = '20px "Courier New", monospace';
  ctx.fillText(
    won
      ? `Every site catalogued on Emberfall AND Ashen — the rover is home.`
      : state.loseReason || 'The rover went silent on Emberfall.',
    W / 2,
    190,
  );

  // Score breakdown.
  const panelW = 560;
  const panelX = (W - panelW) / 2;
  const panelY = 230;
  ctx.fillStyle = 'rgba(12, 10, 24, 0.9)';
  ctx.fillRect(panelX, panelY, panelW, 250);
  ctx.strokeStyle = '#e8b23a';
  ctx.lineWidth = 2;
  ctx.strokeRect(panelX + 1, panelY + 1, panelW - 2, 248);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e8b23a';
  ctx.font = 'bold 16px "Courier New", monospace';
  ctx.fillText('EXPEDITION REPORT', panelX + 24, panelY + 34);
  const rows = [
    [`Samples catalogued`, `${state.samples} / ${CONFIG.mission.sampleSites}`, state.samples * CONFIG.mission.scorePerSample],
    [`Anomalies decoded`, `${state.anomalies} / ${CONFIG.mission.anomalySites}`, state.anomalies * CONFIG.mission.scorePerAnomaly],
    [`Research unlocks`, `${state.research.unlocked.length} / 3`, state.research.unlocked.length * CONFIG.mission.scorePerResearch],
    [`Beacons deployed`, `${state.beacons.length}`, state.beacons.length * CONFIG.mission.scorePerBeacon],
    [`Mission time`, formatClock(state.clock), won ? Math.max(0, CONFIG.mission.parSeconds - Math.floor(state.clock)) * CONFIG.mission.timeBonusPerSecondLeft : 0],
  ];
  ctx.font = '16px "Courier New", monospace';
  rows.forEach(([label, value, pts], i) => {
    const ry = panelY + 66 + i * 28;
    ctx.fillStyle = '#ffe9c9';
    ctx.fillText(label, panelX + 24, ry);
    ctx.fillStyle = '#9fe8ff';
    ctx.fillText(String(value), panelX + 300, ry);
    ctx.fillStyle = '#7ee081';
    ctx.textAlign = 'right';
    ctx.fillText(`+${pts}`, panelX + panelW - 24, ry);
    ctx.textAlign = 'left';
  });
  ctx.fillStyle = '#e8b23a';
  ctx.fillRect(panelX + 24, panelY + 196, panelW - 48, 2);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px "Courier New", monospace';
  ctx.fillText(`FINAL SCORE   ${state.score}`, panelX + 24, panelY + 232);

  // The log, full: what was found — on its own opaque panel, so no terrain
  // label from the scene behind can show through the lines.
  const logPanelX = 150;
  const logPanelY = 512;
  const logPanelW = W - 300;
  const logPanelH = 144;
  ctx.fillStyle = 'rgba(12, 10, 24, 0.94)';
  ctx.fillRect(logPanelX, logPanelY, logPanelW, logPanelH);
  ctx.strokeStyle = '#e8b23a';
  ctx.lineWidth = 1;
  ctx.strokeRect(logPanelX + 0.5, logPanelY + 0.5, logPanelW, logPanelH);
  ctx.fillStyle = '#b8a88f';
  ctx.font = '14px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('— FIELD LOG —', W / 2, 530);
  const last = state.log.slice(-5);
  last.forEach((entry, i) => {
    ctx.fillStyle = entry.kind === 'find' ? '#ffe9a8' : '#d8f4ff';
    ctx.fillText(`${entry.time}  ${entry.text}`, W / 2, 556 + i * 20);
  });
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px "Courier New", monospace';
  const blink = Math.sin(state.clock * 4) > -0.2;
  if (blink) ctx.fillText('PRESS R TO SURVEY AGAIN', W / 2, 700);
  ctx.textAlign = 'left';
}
