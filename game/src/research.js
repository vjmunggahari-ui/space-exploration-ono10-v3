// Lander lab research: combine catalogued samples into upgrades.
// Each sample catalogued earns one research credit; an unlock costs two and
// changes what the rover can do next — shielding, cells, or a longer scanner.

export const RESEARCH_ITEMS = [
  { id: 'storm-shield', key: '1', name: 'STORM SHIELDING', cost: 2, blurb: 'Dust-storm battery drain halved.' },
  { id: 'ext-cells', key: '2', name: 'EXTENDED CELLS', cost: 2, blurb: 'Battery capacity +25, cells topped up.' },
  { id: 'long-scanner', key: '3', name: 'LONG-RANGE SCANNER', cost: 2, blurb: 'Scan range +200m.' },
];

/** A fresh research ledger: no credits, nothing unlocked. */
export function createResearch() {
  return { credits: 0, unlocked: [] };
}

/** Is this unlock bought already? */
export function researchOwned(state, id) {
  return state.research.unlocked.includes(id);
}

/** Can the rover afford this unlock right now? */
export function canResearch(state, item) {
  return !researchOwned(state, item.id) && state.research.credits >= item.cost;
}

/** The next unlock the rover can afford, in lab order, or null. */
export function nextAffordableResearch(state) {
  for (const item of RESEARCH_ITEMS) {
    if (canResearch(state, item)) return item;
  }
  return null;
}

/**
 * Buy an unlock: spend the credits, apply the upgrade, add to the score.
 * Returns the item bought, or null when it cannot be bought.
 */
export function applyResearch(state, item) {
  if (!canResearch(state, item)) return null;
  state.research.credits -= item.cost;
  state.research.unlocked.push(item.id);
  if (item.id === 'storm-shield') state.stormShielded = true;
  if (item.id === 'ext-cells') {
    state.rover.batteryMax = (state.rover.batteryMax || 100) + 25;
    state.rover.battery = Math.min(state.rover.batteryMax, state.rover.battery + 25);
  }
  if (item.id === 'long-scanner') state.scanBonus = (state.scanBonus || 0) + 200;
  state.score += 50;
  return item;
}
